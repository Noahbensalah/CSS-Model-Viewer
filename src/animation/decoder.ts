/** Décompression des pistes d'animation (mstudioanim_t). Transcription de bone_setup.cpp. */
import type { AnimDesc, Bone, MdlFile } from '../core/mdl.ts';
import { eulerToQuat, quatAlign, quatBlend, quatNormalize } from '../core/math.ts';
import { half } from '../core/vtf.ts';

const RAWPOS = 0x01, RAWROT = 0x02, ANIMPOS = 0x04, ANIMROT = 0x08, DELTA = 0x10, RAWROT2 = 0x20;
const BONE_FIXED_ALIGNMENT = 0x00100000;

export interface BoneTrack { bone: number; pos: Float64Array; quat: Float64Array; }

/** Localise les données d'une image (gestion des sections et du fichier .ani). */
function locate(mdl: MdlFile, ani: Uint8Array | null, anim: AnimDesc, frame: number): { view: DataView; offset: number; frame: number } | null {
  if (anim.disabled) return null;
  let block = anim.animBlock, index = anim.animIndex, local = frame;
  const r = mdl.reader;
  if (anim.sectionFrames > 0) {
    let section: number;
    if (anim.numFrames > anim.sectionFrames && frame === anim.numFrames - 1) {
      local = 0;
      section = Math.floor(anim.numFrames / anim.sectionFrames) + 1;
    } else {
      section = Math.floor(frame / anim.sectionFrames);
      local = frame - section * anim.sectionFrames;
    }
    const o = anim.offset + anim.sectionIndex + section * 8;
    block = r.i32(o); index = r.i32(o + 4);
  }
  if (block === -1) return null;
  if (block === 0) return { view: r.view, offset: anim.offset + index, frame: local };
  const b = mdl.animBlocks[block];
  if (!ani || !b) return null;
  return { view: new DataView(ani.buffer, ani.byteOffset, ani.byteLength), offset: b.start + index, frame: local };
}

const pair = new Float64Array(2);

/** Extrait la valeur de l'image et celle de la suivante d'un flux compressé par plages. */
function extract(v: DataView, start: number, frame: number, scale: number): void {
  let p = start, k = frame;
  for (;;) {
    const total = v.getUint8(p + 1);
    if (total === 0) { pair[0] = pair[1] = 0; return; }
    if (total > k) break;
    k -= total;
    p += (v.getUint8(p) + 1) * 2;
  }
  const valid = v.getUint8(p), total = v.getUint8(p + 1);
  const value = (i: number): number => { const o = p + i * 2; return o + 2 <= v.byteLength ? v.getInt16(o, true) * scale : 0; };
  const first = value(valid > k ? k + 1 : valid);
  pair[0] = first;
  pair[1] = valid > k + 1 ? value(k + 2) : total > k + 1 || (valid === 1 && total === 1) ? first : value(valid + 2);
}

const q1 = new Float64Array(4), q2 = new Float64Array(4), a1 = new Float64Array(3), a2 = new Float64Array(3);
const trackPos = new Float64Array(3), trackQuat = new Float64Array(4);

/**
 * Parcourt chaque os animé à l'instant demandé. Les tableaux transmis sont réutilisés : copiez-les.
 * Renvoie false si les données de l'animation ne sont pas disponibles.
 */
export function forEachTrack(mdl: MdlFile, ani: Uint8Array | null, anim: AnimDesc, cycle: number, visit: (bone: number, pos: Float64Array, quat: Float64Array) => void): boolean {
  const exact = Math.max(0, Math.min(1, cycle)) * (anim.numFrames - 1);
  const whole = Math.floor(exact), s = exact - whole;
  const at = locate(mdl, ani, anim, whole);
  if (!at) return false;
  const { view: v, frame } = at;
  let o = at.offset;
  for (let guard = 0; guard < 512; guard++) {
    if (o < 0 || o + 4 > v.byteLength) return false;
    const index = v.getUint8(o), flags = v.getUint8(o + 1), next = v.getInt16(o + 2, true);
    const bone = mdl.bones[index];
    if (index === 255 || !bone) break;
    decodeRotation(v, o + 4, flags, bone, frame, s);
    decodePosition(v, o + 4, flags, bone, frame, s);
    visit(index, trackPos, trackQuat);
    if (next === 0) break;
    o += next;
  }
  return true;
}

function decodeRotation(v: DataView, data: number, flags: number, bone: Bone, frame: number, s: number): void {
  const q = trackQuat;
  if (flags & RAWROT) {
    const z = v.getUint16(data + 4, true);
    q[0] = (v.getUint16(data, true) - 32768) / 32768;
    q[1] = (v.getUint16(data + 2, true) - 32768) / 32768;
    q[2] = ((z & 0x7fff) - 16384) / 16384;
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (z & 0x8000 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (flags & RAWROT2) {
    const lo = v.getUint32(data, true), hi = v.getUint32(data + 4, true);
    const unpack = (x: number): number => (x - 1048576) / 1048576.5;
    q[0] = unpack(lo & 0x1fffff);
    q[1] = unpack(((lo >>> 21) | (hi << 11)) & 0x1fffff);
    q[2] = unpack((hi >>> 10) & 0x1fffff);
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (hi >>> 31 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (!(flags & ANIMROT)) {
    if (flags & DELTA) { q[0] = q[1] = q[2] = 0; q[3] = 1; } else q.set(bone.quat);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(data + i * 2, true);
    if (rel > 0) extract(v, data + rel, frame, bone.rotScale[i]!); else pair.fill(0);
    const base = flags & DELTA ? 0 : bone.rot[i]!;
    a1[i] = pair[0]! + base; a2[i] = pair[1]! + base;
  }
  eulerToQuat(a1[0]!, a1[1]!, a1[2]!, q1, 0);
  if (s > 0.001 && (a1[0] !== a2[0] || a1[1] !== a2[1] || a1[2] !== a2[2])) {
    eulerToQuat(a2[0]!, a2[1]!, a2[2]!, q2, 0);
    quatBlend(q1, 0, q2, 0, s, q, 0);
  } else q.set(q1);
  if (!(flags & DELTA) && bone.flags & BONE_FIXED_ALIGNMENT) quatAlign(bone.alignment, 0, q, 0);
}

function decodePosition(v: DataView, data: number, flags: number, bone: Bone, frame: number, s: number): void {
  const p = trackPos;
  if (flags & RAWPOS) {
    const o = data + (flags & RAWROT ? 6 : 0) + (flags & RAWROT2 ? 8 : 0);
    for (let i = 0; i < 3; i++) p[i] = half(v.getUint16(o + i * 2, true));
    return;
  }
  if (!(flags & ANIMPOS)) {
    if (flags & DELTA) p.fill(0); else p.set(bone.pos);
    return;
  }
  const o = data + (flags & ANIMROT ? 6 : 0);
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(o + i * 2, true);
    if (rel > 0) extract(v, o + rel, frame, bone.posScale[i]!); else pair.fill(0);
    p[i] = pair[0]! * (1 - s) + pair[1]! * s + (flags & DELTA ? 0 : bone.pos[i]!);
  }
}
