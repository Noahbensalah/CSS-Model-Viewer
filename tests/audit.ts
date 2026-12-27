/** Audit de masse : charge tous les modèles de CSS et vérifie géométrie, animations et textures. Usage : node dist-tests/audit.mjs [part/total] */
import { GameFiles } from '../src/main/gameFiles.ts';
import { loadModel } from '../src/core/model.ts';
import { buildVirtualModel, sequenceAnims } from '../src/animation/virtualModel.ts';
import { PoseEvaluator } from '../src/animation/pose.ts';
import { MaterialLibrary } from '../src/textures/materials.ts';
import { concat } from '../src/core/math.ts';
import { decodeVtf } from '../src/core/vtf.ts';

const GAME = process.env['CSS_DIR'] ?? 'D:/SteamLibrary/steamapps/common/Counter-Strike Source';
const [part, total] = (process.argv[2] ?? '0/1').split('/').map(Number) as [number, number];
const files = new GameFiles();
await files.mountGame(GAME);
const all = await files.listModels();
const list = all.filter((_, i) => i % total === part);
const tally = new Map<string, number>(), samples = new Map<string, string>();
const count = (k: string, sample = ''): void => { tally.set(k, (tally.get(k) ?? 0) + 1); if (sample && !samples.has(k)) samples.set(k, sample); };
const shared = new Set<string>(), tmp = new Float64Array(12);
const formats = new Set<string>(), decoded = new Set<string>();
for (const m of list) {
  try {
    const model = await loadModel(files, m.ref);
    count('ok'); count(`mdl v${model.mdl.version}`);
    for (const d of model.diagnostics) count(`diag: ${d.title}`, m.path);
    const { vvd, vtx, mdl } = model;
    if (vvd && vtx) mdl.bodyParts.forEach((bp, p) => bp.models.forEach((sub, k) => vtx.bodyParts[p]?.[k]?.forEach((lod) => lod.meshes.forEach((idx, h) => {
      const mesh = sub.meshes[h]!;
      let max = -1;
      for (const v of idx) if (v > max) max = v;
      if (max >= mesh.numVertices) count('!! indice > numVertices', m.path);
      if (sub.vertexStart + mesh.vertexOffset + max >= vvd.count) count('!! sommet hors VVD', m.path);
    }))));
    const vm = buildVirtualModel(model.animSources), pose = new PoseEvaluator(vm);
    let worst = 0;
    for (const b of vm.bones) {
      if (b.procType) continue;
      concat(pose.boneToModel, b.index * 12, b.poseToBone, 0, tmp, 0);
      for (let k = 0; k < 12; k++) worst = Math.max(worst, Math.abs(tmp[k]! - (k % 5 === 0 ? 1 : 0)));
    }
    if (worst > 0.05) count('pose de référence ≠ poseToBone', `${m.path} écart ${worst.toFixed(2)}`);
    if (model.phy && vvd && model.phy.solids.length === 1 && model.phy.solids[0]!.triangles.length) {
      const box = (a: Float32Array): number[] => { const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; a.forEach((v, i) => { r[i % 3] = Math.min(r[i % 3]!, v); r[3 + (i % 3)] = Math.max(r[3 + (i % 3)]!, v); }); return r; };
      const a = box(model.phy.solids[0]!.triangles), b = box(vvd.positions);
      const size = Math.max(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!);
      count(Math.max(...a.map((v, i) => Math.abs(v - b[i]!))) < size * 0.25 + 2 ? 'collision alignée' : 'collision décalée', m.path);
    }
    for (const s of vm.sequences) {
      const key = `${s.group.source.label}:${s.desc.name}`;
      if (s.group.source !== model.animSources[0]) { if (shared.has(key)) continue; shared.add(key); }
      if (sequenceAnims(s).some((a) => a.numLocalHierarchy)) count('hiérarchie locale', `${m.path}:${s.desc.name}`);
      if (s.desc.numIkRules || s.desc.numIkLocks) count('séquence avec IK', `${m.path}:${s.desc.name}`);
      for (const c of [0, 0.37, 1]) {
        pose.evaluate(s, c, 0);
        if (pose.boneToModel.some((x) => !Number.isFinite(x) || Math.abs(x) > 20000)) { count('!! pose aberrante', `${m.path}:${s.desc.name}@${c}`); break; }
      }
    }
    for (const b of mdl.bones) if (b.procType) count(`os procédural type ${b.procType}`, m.path);
    if (mdl.numFlexControllers) count('avec flexes', m.path);
    const mats = await new MaterialLibrary(files, m.ref).loadAll(mdl);
    for (const mat of mats) {
      count(`vmt ${mat.status}`, `${m.path} → ${mat.name}`);
      if (mat.vmt) count(`shader ${mat.vmt.shader.toLowerCase()}`, m.path);
      for (const t of mat.textures) {
        count(`vtf ${t.texture.status}`, `${m.path} → ${t.texture.path} ${t.texture.error}`);
        if (t.texture.data && !decoded.has(t.texture.path)) {
          decoded.add(t.texture.path); formats.add(t.texture.info!.formatName);
          try { decodeVtf(t.texture.data, t.texture.path, 0, 64); } catch (e) { count('!! vtf décodage', `${t.texture.path} ${(e as Error).message}`); }
        }
      }
    }
  } catch (e) { count(`ÉCHEC ${(e as { title?: string }).title ?? (e as Error).stack?.slice(0, 200)}`, `${m.path} : ${(e as Error).message}`); }
}
console.log(`Partie ${part}/${total} : ${list.length} sur ${all.length} modèles, ${decoded.size} textures ; formats ${[...formats].join(', ')}`);
for (const [k, v] of [...tally].sort()) console.log(`  ${String(v).padStart(6)}  ${k}${samples.has(k) ? `   ex. ${samples.get(k)}` : ''}`);
