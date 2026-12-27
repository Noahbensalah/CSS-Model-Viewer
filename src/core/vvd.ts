/** Lecture des sommets (.vvd, « IDSV »), avec reconstruction par la table de correctifs de LOD. */
import { BinaryReader } from './binary.ts';
import { ModelError } from './errors.ts';

export interface VvdFile {
  version: number; checksum: number; numLods: number; lodVertexCounts: number[]; count: number;
  positions: Float32Array; normals: Float32Array; uvs: Float32Array; tangents: Float32Array | null;
  boneIndices: Uint8Array; boneWeights: Float32Array;
  /** Position de chaque sommet dans le fichier (avant correctifs), pour pouvoir le réécrire. */
  sourceIndex: Uint32Array; vertexStart: number;
}

export function parseVvd(bytes: Uint8Array, label: string): VvdFile {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== 'IDSV') {
    throw new ModelError('Fichier de sommets illisible', `${label} n’est pas un fichier VVD valide.`, 'Récupérez une nouvelle copie du modèle avec tous ses fichiers.');
  }
  const version = r.i32(4);
  if (version !== 4) throw new ModelError('Version VVD incompatible', `${label} utilise la version ${version} du format VVD (version attendue : 4).`);
  const numLods = r.i32(12);
  const lodVertexCounts = r.ints(16, 8).slice(0, Math.max(1, numLods));
  const numFixups = r.i32(48), fixupAt = r.i32(52), vertexAt = r.i32(56), tangentAt = r.i32(60);

  // Plages source à recopier, dans l'ordre attendu par le MDL pour le LOD 0.
  const runs: [number, number][] = [];
  if (numFixups > 0) {
    r.table(fixupAt, numFixups, 12);
    for (let i = 0; i < numFixups; i++) runs.push([r.i32(fixupAt + i * 12 + 4), r.i32(fixupAt + i * 12 + 8)]);
  } else runs.push([0, lodVertexCounts[0]!]);
  const count = runs.reduce((n, run) => n + run[1], 0);

  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), uvs = new Float32Array(count * 2);
  const boneIndices = new Uint8Array(count * 4), boneWeights = new Float32Array(count * 4);
  const hasTangents = tangentAt > 0 && tangentAt < r.length;
  const tangents = hasTangents ? new Float32Array(count * 4) : null;
  const sourceIndex = new Uint32Array(count);
  let v = 0;
  for (const [source, n] of runs) {
    r.need(vertexAt + source * 48, n * 48);
    if (hasTangents) r.need(tangentAt + source * 16, n * 16);
    for (let i = 0; i < n; i++, v++) {
      const o = vertexAt + (source + i) * 48;
      sourceIndex[v] = source + i;
      const influences = Math.min(3, r.view.getUint8(o + 15));
      let total = 0;
      for (let k = 0; k < influences; k++) {
        const w = r.view.getFloat32(o + k * 4, true);
        boneWeights[v * 4 + k] = w;
        boneIndices[v * 4 + k] = r.view.getUint8(o + 12 + k);
        total += w;
      }
      if (total > 0) for (let k = 0; k < influences; k++) boneWeights[v * 4 + k]! /= total;
      else boneWeights[v * 4] = 1;
      for (let k = 0; k < 3; k++) {
        positions[v * 3 + k] = r.view.getFloat32(o + 16 + k * 4, true);
        normals[v * 3 + k] = r.view.getFloat32(o + 28 + k * 4, true);
      }
      uvs[v * 2] = r.view.getFloat32(o + 40, true);
      uvs[v * 2 + 1] = r.view.getFloat32(o + 44, true);
      if (tangents) for (let k = 0; k < 4; k++) tangents[v * 4 + k] = r.view.getFloat32(tangentAt + (source + i) * 16 + k * 4, true);
    }
  }
  return { version, checksum: r.u32(8), numLods, lodVertexCounts, count, positions, normals, uvs, tangents, boneIndices, boneWeights, sourceIndex, vertexStart: vertexAt };
}
