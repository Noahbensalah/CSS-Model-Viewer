/** Modification binaire des fichiers de modèle. Les tables existantes sont corrigées sur place ; les nouvelles chaînes sont ajoutées en fin de fichier. */
import type { MdlFile } from '../core/mdl.ts';
import type { VvdFile } from '../core/vvd.ts';
import { half } from '../core/vtf.ts';
import type { EditedAttachment } from './attachments.ts';
import type { HeaderEdit } from './qc.ts';
import type { SequenceEdit } from './state.ts';

export function encodeHalf(f: number): number {
  const s = f < 0 ? 0x8000 : 0, a = Math.min(65504, Math.abs(f));
  if (a < 2 ** -24) return s;
  let e = Math.max(-14, Math.floor(Math.log2(a)));
  let m = Math.round((a / 2 ** e) * 1024);
  if (m >= 2048) { m = 1024; e++; }
  return m < 1024 ? s | m : s | ((e + 15) << 10) | (m - 1024);
}

/** Raison pour laquelle l'échelle ne peut pas être changée sans recompilation, ou chaîne vide. */
export function scaleBlocker(mdl: MdlFile): string {
  if (mdl.includeModels.length) return 'Ce modèle emprunte ses animations à d’autres fichiers, partagés avec d’autres modèles. Son squelette garderait sa taille d’origine.';
  if (mdl.animBlocks.length > 1) return 'Les animations de ce modèle sont dans un fichier .ani séparé, qui ne peut pas être redimensionné de façon sûre.';
  if (mdl.bodyParts.some((b) => b.models.some((m) => m.meshes.some((h) => h.numFlexes > 0)))) return 'Ce modèle contient des expressions du visage, qui ne peuvent pas être redimensionnées sans recompilation.';
  return '';
}

const USED_BY_HITBOX = 0x100, USED_BY_ATTACHMENT = 0x200;

export interface MdlChanges { header: HeaderEdit | null; attachments: readonly EditedAttachment[] | null; scale: number; name: string; materialDir: string | null; sequences: ReadonlyMap<number, SequenceEdit>; bounds: { min: number[]; max: number[] } | null; aniName: string; }

export function writeMdl(mdl: MdlFile, c: MdlChanges): Uint8Array {
  const strings: Uint8Array[] = [], enc = new TextEncoder();
  let end = (mdl.reader.length + 3) & ~3;
  const append = (b: Uint8Array): number => { const at = end; strings.push(b); end += b.length; return at; };
  const text = (s: string): number => append(enc.encode(`${s}\0`));
  const head = new Uint8Array((mdl.reader.length + 3) & ~3);
  head.set(mdl.reader.bytes);
  const v = new DataView(head.buffer), i32 = (o: number): number => v.getInt32(o, true), set = (o: number, x: number): void => v.setInt32(o, x, true);
  if (c.scale !== 1) scaleMdl(mdl, v, c.scale);

  head.fill(0, 12, 76); head.set(enc.encode(c.name).subarray(0, 63), 12);
  /** Le moteur ne calcule que les os déclarés utiles : il faut signaler l'os et tous ses parents. */
  const use = (bone: number, flag: number): void => {
    for (let b = bone; b >= 0; b = mdl.bones[b]!.parent) {
      const f = i32(160) + b * 216 + 160, lin = h2 > 0 && i32(h2 + 16) ? h2 + i32(h2 + 16) : 0;
      set(f, i32(f) | flag);
      if (lin && b < i32(lin)) { const g = lin + i32(lin + 4) + b * 4; set(g, i32(g) | flag); }
    }
  };
  const h2 = i32(400), original = new DataView(mdl.reader.bytes.buffer, mdl.reader.bytes.byteOffset);
  if (h2 > 0 && i32(h2 + 20) > 0) set(h2 + 20, text(c.name) - h2);
  if (c.aniName) set(348, text(c.aniName));
  if (c.bounds) for (const [o, side, f] of [[104, 'min', Math.min], [116, 'max', Math.max], [128, 'min', Math.min], [140, 'max', Math.max]] as const) {
    // Une boîte de découpe nulle signifie « utiliser l'autre » : on la laisse telle quelle.
    if (o >= 128 && [0, 1, 2, 3, 4, 5].every((k) => v.getFloat32(128 + k * 4, true) === 0)) continue;
    for (let k = 0; k < 3; k++) v.setFloat32(o + k * 4, f(v.getFloat32(o + k * 4, true), c.bounds[side][k]!), true);
  }
  for (const [i, e] of c.sequences) {
    const seq = i32(192) + i * 212, desc = mdl.sequences[i];
    if (!desc) continue;
    const flag = (o: number): void => set(o, e.loop ? i32(o) | 1 : i32(o) & ~1);
    flag(seq + 12);
    // La cadence se lit dans le fichier d'origine : l'aperçu modifie les valeurs en mémoire.
    for (const a of new Set(desc.blends)) { const anim = mdl.animations[a]; if (anim) { v.setFloat32(anim.offset + 8, original.getFloat32(anim.offset + 8, true) * e.speed, true); flag(anim.offset + 12); } }
  }
  if (c.header) {
    const hd = c.header;
    for (let k = 0; k < 3; k++) { v.setFloat32(80 + k * 4, hd.eye[k]! * c.scale, true); v.setFloat32(92 + k * 4, hd.illum[k]! * c.scale, true); }
    const old = mdl.reader.cstr(mdl.reader.i32(308));
    if (hd.surfaceProp !== old) {
      const at = text(hd.surfaceProp);
      set(308, at);
      // Les os sans matière particulière portent celle du modèle.
      for (const b of mdl.bones) if (b.surfaceProp === old) { const o = i32(160) + b.index * 216; set(o + 176, at - o); }
    }
    if (i32(172) > 0) {
      const o = i32(176), names = hd.boxes.map((b) => (b.name ? text(b.name) : 0));
      append(new Uint8Array((4 - (end % 4)) % 4));
      const at = end, table = new Uint8Array(hd.boxes.length * 68), t = new DataView(table.buffer);
      hd.boxes.forEach((b, i) => {
        const p = i * 68;
        t.setInt32(p, b.bone, true); t.setInt32(p + 4, b.group, true);
        for (let k = 0; k < 3; k++) { t.setFloat32(p + 8 + k * 4, b.min[k]! * c.scale, true); t.setFloat32(p + 20 + k * 4, b.max[k]! * c.scale, true); }
        if (names[i]) t.setInt32(p + 32, names[i]! - (at + p), true);
        use(b.bone, USED_BY_HITBOX);
      });
      append(table);
      set(o + 4, hd.boxes.length); set(o + 8, at - o);
    }
  }
  if (c.materialDir || c.header) {
    // Le nouveau dossier passe en premier : les matériaux non modifiés restent trouvés dans ceux d'origine.
    const n = i32(212), old = i32(216), folder = (d: string): number => text(d ? `${d.replace(/\/+$/, '').replace(/\//g, '\\')}\\` : '');
    const dirs = [...(c.materialDir ? [folder(c.materialDir)] : []), ...(c.header ? c.header.cdMaterials.map(folder) : Array.from({ length: n }, (_, k) => i32(old + k * 4)))];
    const pad = (4 - (end % 4)) % 4;
    append(new Uint8Array(pad));
    set(212, dirs.length); set(216, append(new Uint8Array(Int32Array.from(dirs).buffer)));
  }
  if (c.attachments) {
    const old = i32(244), names = c.attachments.map((a) => { const o = old + a.source * 92; return a.source >= 0 ? o + i32(o) : text(a.name); });
    append(new Uint8Array((4 - (end % 4)) % 4));
    const at = end, table = new Uint8Array(c.attachments.length * 92), t = new DataView(table.buffer);
    c.attachments.forEach((a, i) => {
      const o = i * 92;
      if (a.source >= 0) table.set(head.subarray(old + a.source * 92, old + a.source * 92 + 92), o);
      t.setInt32(o, names[i]! - (at + o), true); t.setInt32(o + 8, a.bone, true);
      a.local.forEach((x, k) => t.setFloat32(o + 12 + k * 4, k % 4 === 3 ? x * c.scale : x, true));
      use(a.bone, USED_BY_ATTACHMENT);
    });
    append(table);
    set(240, c.attachments.length); set(244, at);
  }
  set(76, end);
  const out = new Uint8Array(end);
  out.set(head);
  let at = head.length;
  for (const s of strings) { out.set(s, at); at += s.length; }
  return out;
}

function scaleMdl(mdl: MdlFile, v: DataView, k: number): void {
  const i32 = (o: number): number => v.getInt32(o, true), done = new Set<number>();
  // Certaines tables sont partagées entre plusieurs éléments : chaque valeur n'est modifiée qu'une fois.
  const mul = (o: number, n = 1, stride = 4): void => { for (let i = 0; i < n; i++) { const at = o + i * stride; if (!done.has(at)) { done.add(at); v.setFloat32(at, v.getFloat32(at, true) * k, true); } } };
  const each = (count: number, at: number, stride: number, f: (o: number) => void): void => { for (let i = 0; i < i32(count); i++) f(i32(at) + i * stride); };
  mul(80, 18);
  each(156, 160, 216, (o) => { mul(o + 32, 3); mul(o + 72, 3); mul(o + 108, 3, 16); });
  for (const b of mdl.bones) {
    const p = b.procOffset;
    if (!p) continue;
    if (b.procType === 1) mul(p + 8, 18);
    else if (b.procType === 2) for (let i = 0; i < i32(p + 4); i++) mul(p + i32(p + 8) + i * 48 + 20, 3);
    else if (b.procType === 3 || b.procType === 4) mul(p + 32, 3);
    else if (b.procType === 5) for (const f of [1, 21, 22, 24, 25, 27, 28]) mul(p + f * 4);
  }
  each(172, 176, 12, (o) => { for (let i = 0; i < i32(o + 4); i++) mul(o + i32(o + 8) + i * 68 + 8, 6); });
  each(240, 244, 92, (o) => mul(o + 24, 3, 16));
  each(188, 192, 212, (o) => mul(o + 32, 6));
  each(232, 236, 16, (part) => {
    for (let m = 0; m < i32(part + 4); m++) {
      const o = part + i32(part + 12) + m * 148;
      mul(o + 68);
      for (let h = 0; h < i32(o + 72); h++) mul(o + i32(o + 76) + h * 116 + 36, 3);
      for (let e = 0; e < i32(o + 100); e++) { const y = o + i32(o + 104) + e * 172; mul(y + 8, 3); mul(y + 20, 2); v.setFloat32(y + 60, v.getFloat32(y + 60, true) / k, true); }
    }
  });
  for (const a of mdl.animations) {
    const o = a.offset;
    for (let i = 0; i < i32(o + 20); i++) { const m = o + i32(o + 24) + i * 44; mul(m + 8, 2); mul(m + 32, 3); }
    for (let i = 0; i32(o + 64) && i < i32(o + 60); i++) {
      const r = o + i32(o + 64) + i * 152;
      mul(r + 20, 6);
      if (i32(r + 60)) mul(r + i32(r + 60), 3);
    }
    if (a.disabled) continue;
    const starts = a.sectionFrames > 0 ? Array.from({ length: Math.floor(a.numFrames / a.sectionFrames) + 2 }, (_, s) => o + a.sectionIndex + s * 8).map((s) => (i32(s) === 0 ? o + i32(s + 4) : -1)) : [a.animBlock === 0 ? o + a.animIndex : -1];
    for (let t of starts) for (let guard = 0; t >= 0 && guard < 512 && t + 4 <= v.byteLength; guard++) {
      const flags = v.getUint8(t + 1), next = v.getInt16(t + 2, true);
      if (v.getUint8(t) === 255) break;
      if (flags & 1) for (let c = 0, p = t + 4 + (flags & 2 ? 6 : 0) + (flags & 0x20 ? 8 : 0); c < 3; c++, p += 2) if (!done.has(p)) { done.add(p); v.setUint16(p, encodeHalf(half(v.getUint16(p, true)) * k), true); }
      if (!next) break;
      t += next;
    }
  }
  const h2 = i32(400), lin = h2 > 0 ? i32(h2 + 16) : 0;
  if (lin) { const l = h2 + lin, n = i32(l); mul(l + i32(l + 12), n * 3); mul(l + i32(l + 28), n * 3); for (let b = 0; b < n; b++) mul(l + i32(l + 24) + b * 48 + 12, 3, 16); }
}

export function writeVvd(original: Uint8Array, vvd: VvdFile, positions: Float32Array, normals: Float32Array, scale: number): Uint8Array {
  const out = original.slice(), v = new DataView(out.buffer);
  for (let i = 0; i < vvd.count; i++) for (let k = 0; k < 3; k++) {
    v.setFloat32(vvd.vertexStart + vvd.sourceIndex[i]! * 48 + 16 + k * 4, positions[i * 3 + k]! * scale, true);
    v.setFloat32(vvd.vertexStart + vvd.sourceIndex[i]! * 48 + 28 + k * 4, normals[i * 3 + k]!, true);
  }
  return out;
}

/** Remplace la matière dans le texte placé à la fin du .phy. */
export function renameSurface(original: Uint8Array, from: string, to: string): Uint8Array {
  const v = new DataView(original.buffer, original.byteOffset, original.byteLength);
  let at = v.getInt32(0, true);
  for (let s = v.getInt32(8, true); s > 0; s--) at += 4 + v.getInt32(at, true);
  let t = '';
  for (const b of original.subarray(at)) t += String.fromCharCode(b);
  const next = t.replace(/("surfaceprop"\s+")([^"]*)(")/gi, (m, a: string, name: string, z: string) => (name.toLowerCase() === from.toLowerCase() ? a + to + z : m));
  const out = new Uint8Array(at + next.length);
  out.set(original.subarray(0, at));
  for (let i = 0; i < next.length; i++) out[at + i] = next.charCodeAt(i);
  return out;
}

/** Met à l'échelle les volumes de collision (points, sphères englobantes et inertie). */
export function scalePhy(original: Uint8Array, k: number): Uint8Array {
  const out = original.slice(), v = new DataView(out.buffer), i32 = (o: number): number => v.getInt32(o, true), done = new Set<number>();
  const mul = (o: number, f = k): void => { if (!done.has(o)) { done.add(o); v.setFloat32(o, v.getFloat32(o, true) * f, true); } };
  let at = i32(0);
  for (let s = 0; s < i32(8); s++) {
    const size = i32(at), start = at + 4, vphy = v.getUint32(start, true) === 0x59485056;
    at = start + size;
    if (vphy && v.getInt16(start + 6, true) !== 0) throw new Error('Volumes de collision d’un type non modifiable.');
    if (vphy) for (let c = 0; c < 3; c++) mul(start + 12 + c * 4, 1);
    const surface = start + (vphy ? 28 : 0), stack = [surface + i32(surface + 32)];
    for (let c = 0; c < 3; c++) { mul(surface + c * 4); mul(surface + 12 + c * 4, k * k); }
    mul(surface + 24);
    while (stack.length) {
      const node = stack.pop()!, right = i32(node);
      for (let c = 0; c < 4; c++) mul(node + 8 + c * 4);
      if (right) stack.push(node + right, node + 28);
      if (!i32(node + 4)) continue;
      const ledge = node + i32(node + 4), points = ledge + i32(ledge);
      for (let t = 0; t < v.getInt16(ledge + 12, true); t++) for (let e = 0; e < 3; e++) { const p = points + (v.getUint32(ledge + 20 + t * 16 + e * 4, true) & 0xffff) * 16; for (let c = 0; c < 3; c++) mul(p + c * 4); }
    }
  }
  return out;
}
