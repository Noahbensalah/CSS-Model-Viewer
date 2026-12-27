/** Audit des copies modifiées : exporte chaque modèle du jeu à l'échelle 1,5, le relit et compare. Usage : node dist-tests/edition.mjs [part/total] [pas] */
import { PoseEvaluator } from '../src/animation/pose.ts';
import { buildVirtualModel } from '../src/animation/virtualModel.ts';
import { concat } from '../src/core/math.ts';
import { loadModel, type LoadedModel } from '../src/core/model.ts';
import { refName, type FileProvider } from '../src/core/provider.ts';
import { scaleBlocker } from '../src/editing/binaryEdit.ts';
import { buildCopy } from '../src/editing/export.ts';
import { SculptMesh } from '../src/editing/sculpt.ts';
import { composeMatrix } from '../src/editing/attachments.ts';
import { originalHeader, readQc, writeQc, type QcModel } from '../src/editing/qc.ts';
import { INITIAL, type EditState } from '../src/editing/state.ts';
import { GameFiles } from '../src/main/gameFiles.ts';
import { MaterialLibrary } from '../src/textures/materials.ts';

const [part, total] = (process.argv[2] ?? '0/1').split('/').map(Number) as [number, number], step = Number(process.argv[3] ?? 1);
const game = new GameFiles();
await game.mountGame(process.env['CSS_DIR'] ?? 'D:/SteamLibrary/steamapps/common/Counter-Strike Source');
const list = (await game.listModels()).filter((_, i) => i % step === 0).filter((_, i) => i % total === part);
const tally = new Map<string, number>(), samples = new Map<string, string>();
const count = (k: string, sample = ''): void => { tally.set(k, (tally.get(k) ?? 0) + 1); if (sample && !samples.has(k)) samples.set(k, sample); };

function memory(files: { path: string; data: Uint8Array }[]): FileProvider {
  const map = new Map(files.map((f) => [f.path, f.data])), get = (p: string) => { const data = map.get(p); return data ? { ref: { kind: 'disk' as const, path: p }, data } : null; };
  return { read: async (r) => get(r.path)!, sibling: async (r, n) => get(r.path.replace(/[^/]*$/, n)), resolve: async (p, c) => get(p) ?? game.resolve(p, c) };
}
/** Sommets déformés, à plusieurs instants de plusieurs séquences. */
function skinned(m: LoadedModel): Float64Array[] {
  const vm = buildVirtualModel(m.animSources), pose = new PoseEvaluator(vm), v = m.vvd!, out: Float64Array[] = [], skin = new Float64Array(vm.bones.length * 12);
  for (const s of [null, vm.sequences[0], vm.sequences[Math.floor(vm.sequences.length / 2)], vm.sequences.at(-1)]) {
    if (s === undefined) continue;
    pose.evaluate(s, 0.4, 0.4);
    vm.bones.forEach((b, i) => concat(pose.boneToModel, i * 12, b.poseToBone, 0, skin, i * 12));
    const p = new Float64Array(v.count * 3);
    for (let i = 0; i < v.count; i++) for (let k = 0; k < 3; k++) { const w = v.boneWeights[i * 4 + k]!; if (w) { const o = v.boneIndices[i * 4 + k]! * 12; for (let a = 0; a < 3; a++) p[i * 3 + a]! += w * (skin[o + a * 4]! * v.positions[i * 3]! + skin[o + a * 4 + 1]! * v.positions[i * 3 + 1]! + skin[o + a * 4 + 2]! * v.positions[i * 3 + 2]! + skin[o + a * 4 + 3]!); } }
    out.push(p);
  }
  return out;
}
const span = (p: Float64Array): number => { let m = 1; for (const x of p) m = Math.max(m, Math.abs(x)); return m; };

for (const m of list) {
  try {
    const model = await loadModel(game, m.ref);
    if (!model.vvd) { count('animations seules'); continue; }
    const materials = await new MaterialLibrary(game, m.ref).loadAll(model.mdl), before = skinned(model);
    const reload = async (state: EditState, normals: Float32Array | null) => { const c = await buildCopy(game, model, materials, state, normals, 'essai_copie', false); return loadModel(memory(c.files), { kind: 'disk', path: c.mdlPath }); };
    const compare = (label: string, after: Float64Array[], k: number): void => before.forEach((p, i) => { let worst = 0; for (let j = 0; j < p.length; j++) worst = Math.max(worst, Math.abs(p[j]! * k - after[i]![j]!)); if (!(worst < span(p) * 0.004)) count(`!! ${label} pose ${i}`, `${m.path} écart ${worst.toFixed(3)} sur ${span(p).toFixed(0)}`); });
    const same = await reload(INITIAL, null);
    count('copie simple');
    if (same.diagnostics.length > model.diagnostics.length) count('!! nouveau diagnostic', `${m.path} ${same.diagnostics.map((d) => d.title)}`);
    if (refName(same.ref) !== 'essai_copie.mdl' || !same.mdl.name.endsWith('essai_copie.mdl') || same.mdl.length !== same.mdl.reader.length) count('!! nom ou longueur', m.path);
    compare('copie', skinned(same), 1);
    // Sculpture : le gonflement doit survivre à l'aller-retour.
    if (model.vtx && model.vvd.count < 20000) {
      const s = new SculptMesh(model), n = s.normals.slice();
      let turned = 0; s.load(model.vvd.positions); s.normals.forEach((x, i) => { turned = Math.max(turned, Math.abs(x - n[i]!)); });
      if (turned > 1e-6) count('!! normales modifiées sans sculpture', m.path);
      const identity = new Float64Array(model.mdl.bones.length * 12); for (let b = 0; b < model.mdl.bones.length; b++) identity[b * 12] = identity[b * 12 + 5] = identity[b * 12 + 10] = 1;
      { // Tourner toutes les pièces de 90° doit tourner exactement positions et normales.
        const all = new Set<number>(); for (let v = 0; v < model.vvd.count; v++) all.add(s.pieceAt(v));
        const id = new Float64Array(model.mdl.bones.length * 12); for (let b = 0; b < model.mdl.bones.length; b++) id[b * 12] = id[b * 12 + 5] = id[b * 12 + 10] = 1;
        s.transform(all, [0, -1, 0, 5, 1, 0, 0, 0, 0, 0, 1, 0], model.vvd.positions, id);
        let bad = 0, off = 0; for (let v = 0; v < model.vvd.count; v++) { const q = model.vvd.positions, m = model.vvd.normals; off = Math.max(off, Math.abs(s.positions[v * 3]! + q[v * 3 + 1]! - 5), Math.abs(s.positions[v * 3 + 1]! - q[v * 3]!)); if (Math.abs(s.normals[v * 3]! + m[v * 3 + 1]!) > 0.02 || Math.abs(s.normals[v * 3 + 1]! - m[v * 3]!) > 0.02) bad++; }
        count(off < 0.01 ? 'pièces tournées' : '!! pièces positions', m.path); if (bad > model.vvd.count * 0.01) count('!! normales après rotation', `${m.path} ${bad}/${model.vvd.count}`);
        s.load(model.vvd.positions);
      }
      const P = s.positions, c: [number, number, number] = [P[0]!, P[1]!, P[2]!];
      s.stroke('tirer', c, [0, 0, 1], 5, 2, identity, [[0, model.vvd.count]], null);
      s.stroke('gonfler', c, [0, 0, 1], 5, 0.5, identity, [[0, model.vvd.count]], null);
      s.stroke('lisser', c, [0, 0, 1], 5, 0.5, identity, [[0, model.vvd.count]], null);
      const r = await reload({ ...INITIAL, positions: s.positions.slice() }, s.normals);
      let worst = 0; for (let i = 0; i < P.length; i++) worst = Math.max(worst, Math.abs(P[i]! - r.vvd!.positions[i]!), Math.abs(s.normals[i]! - r.vvd!.normals[i]!));
      if (!(worst < 1e-5)) count('!! sculpture', `${m.path} ${worst}`); else count('sculpture relue');
    }
    const own = model.mdl.sequences.length ? new Map([[0, { speed: 2, loop: true }]]) : new Map();
    if (own.size) { const r = await reload({ ...INITIAL, sequences: own }, null), a = model.mdl.sequences[0]!.blends[0]!; if (Math.abs(r.mdl.animations[a]!.fps - 2 * model.mdl.animations[a]!.fps) > 0.01 || !(r.mdl.sequences[0]!.flags & 1)) count('!! vitesse', m.path); }
    if (model.mdl.bones.length) {
      const list = model.mdl.attachments.map((a, source) => ({ ...a, source })), last = model.mdl.bones.length - 1, local = composeMatrix([1, 2, 3], [10, 20, 30]);
      if (list[0]) list[0] = { ...list[0], local };
      const r = (await reload({ ...INITIAL, attachments: [...list, { name: 'nouveau', bone: last, local, source: -1 }] }, null)).mdl.attachments;
      const ok = r.length === list.length + 1 && r.at(-1)!.name === 'nouveau' && r.at(-1)!.bone === last && r.at(-1)!.local.every((x, i) => Math.abs(x - local[i]!) < 1e-5) && list.every((a, i) => r[i]!.name === a.name && r[i]!.bone === a.bone && a.local.every((x, k) => Math.abs(x - r[i]!.local[k]!) < 1e-5));
      count(ok ? 'ancrages relus' : '!! ancrages', m.path);
    }
    { // Le texte QC relu sans changement ne doit rien modifier ; changé, il doit survivre à l'aller-retour.
      const { mdl } = model, qm: QcModel = { mdl, attachments: mdl.attachments.map((a, source) => ({ ...a, source })), header: originalHeader(mdl), scale: 1, scaleBlocker: scaleBlocker(mdl), sequences: mdl.sequences.map((s) => ({ name: s.name, activity: s.activity, fps: mdl.animations[s.blends[0] ?? 0]?.fps ?? 30, loop: (s.flags & 1) !== 0, frames: 1 })) };
      const text = writeQc(qm), same = readQc(text, qm);
      if (same.problems.length) count('!! QC relu avec problèmes', `${m.path} ${same.problems[0]!.line} ${same.problems[0]!.text}`);
      else if (JSON.stringify(same.result.header) !== JSON.stringify(qm.header) || same.result.attachments.some((a, i) => a !== qm.attachments[i]) || same.result.sequences.some((s, i) => s.fps !== qm.sequences[i]!.fps || s.loop !== qm.sequences[i]!.loop)) count('!! QC non neutre', m.path);
      else count('QC neutre');
      const bone = mdl.bones.at(-1)!.name, edited = readQc(`${text}\n$cdmaterials "models/essai qc"\n$surfaceprop "metal"\n$eyeposition 1 2 3\n$hbox 1 "${bone}" -1 -2 -3 4 5 6\n$attachment "qc" "${bone}" 1 2 3 rotate 0 90 0\n`, qm);
      if (edited.problems.length) count('!! QC modifié refusé', `${m.path} ${edited.problems[0]!.text}`);
      const r = await reload({ ...INITIAL, header: edited.result.header, attachments: edited.result.attachments }, null), b = r.mdl.hitboxSets[0]?.boxes;
      const ok = r.mdl.surfaceProp === 'metal' && r.mdl.textureDirs.at(-1) === 'models/essai qc/' && r.mdl.textureDirs.length === mdl.textureDirs.length + 1 && r.mdl.eyePosition.join() === '-2,1,3' && r.mdl.attachments.at(-1)!.name === 'qc' && (!mdl.hitboxSets.length || (b!.length === mdl.hitboxSets[0]!.boxes.length + 1 && b!.at(-1)!.max.join() === '4,5,6' && mdl.hitboxSets[0]!.boxes.every((x, i) => JSON.stringify(x) === JSON.stringify(b![i]))));
      count(ok ? 'QC modifié relu' : '!! QC perdu', m.path);
      if (model.phy && r.phy?.solids.length !== model.phy.solids.length) count('!! QC phy', m.path);
      if (model.phy && model.phy.solids[0]?.surfaceProp.toLowerCase() === mdl.surfaceProp.toLowerCase() && r.phy?.solids[0]?.surfaceProp !== 'metal') count('!! QC matière phy', m.path);
    }
    if (scaleBlocker(model.mdl)) { count('échelle refusée'); continue; }
    const big = await reload({ ...INITIAL, scale: 1.5 }, null);
    count('échelle 1,5');
    compare('échelle', skinned(big), 1.5);
    model.phy?.solids.forEach((s, i) => { const t = big.phy?.solids[i]?.triangles; let worst = 0; s.triangles.forEach((x, j) => { worst = Math.max(worst, Math.abs(x * 1.5 - (t?.[j] ?? NaN))); }); if (!(worst < 0.01) && s.triangles.length) count('!! collision', `${m.path} ${worst}`); });
    if (model.phy && !big.phy) count('!! phy perdu', m.path);
    if (Math.abs(big.mdl.hullMax[2] - model.mdl.hullMax[2] * 1.5) > 0.01) count('!! boîte', m.path);
  } catch (e) { count(`!! exception ${(e as Error).message.slice(0, 80)}`, m.path); }
}
for (const [k, v] of [...tally].sort()) console.log(`${String(v).padStart(6)}  ${k}${samples.has(k) ? `   ex. ${samples.get(k)}` : ''}`);
