/** Lecture des triangles optimisés (.vtx). Structures compactées à l'octet près (optimize.h). */
import { BinaryReader } from './binary.ts';
import { ModelError } from './errors.ts';

export interface VtxLod { switchPoint: number; /** Par mesh : indices de sommets relatifs au mesh, en liste de triangles. */ meshes: Uint32Array[]; }
export interface VtxFile {
  version: number; checksum: number; numLods: number;
  /** [bodypart][modèle][lod] */
  bodyParts: VtxLod[][][];
}

const STRIP_IS_TRISTRIP = 0x02;

export function parseVtx(bytes: Uint8Array, label: string, mdlVersion: number): VtxFile {
  const r = new BinaryReader(bytes, label);
  r.need(0, 36);
  const version = r.i32(0);
  if (version !== 7) throw new ModelError('Version VTX incompatible', `${label} utilise la version ${version} du format VTX (version attendue : 7).`, 'Ce modèle a été compilé pour un autre jeu.');
  // La version 49 existe avec deux agencements (topologie en plus) : on essaie le format CSS d'abord.
  try {
    return read(r, 25, 27);
  } catch (e) {
    if (mdlVersion < 49) throw e;
    return read(r, 33, 35);
  }
}

function read(r: BinaryReader, groupSize: number, stripSize: number): VtxFile {
  const numLods = r.i32(20), numParts = r.i32(28), partAt = r.i32(32);
  r.table(partAt, numParts, 8);
  const bodyParts: VtxLod[][][] = [];
  for (let p = 0; p < numParts; p++) {
    const po = partAt + p * 8, nModels = r.i32(po), modelAt = po + r.i32(po + 4);
    r.table(modelAt, nModels, 8);
    const models: VtxLod[][] = [];
    for (let m = 0; m < nModels; m++) {
      const mo = modelAt + m * 8, nLods = r.i32(mo), lodAt = mo + r.i32(mo + 4);
      r.table(lodAt, nLods, 12);
      const lods: VtxLod[] = [];
      for (let l = 0; l < nLods; l++) {
        const lo = lodAt + l * 12, nMeshes = r.i32(lo), meshAt = lo + r.i32(lo + 4);
        r.table(meshAt, nMeshes, 9);
        const meshes: Uint32Array[] = [];
        for (let k = 0; k < nMeshes; k++) {
          const o = meshAt + k * 9;
          meshes.push(readMesh(r, o + r.i32(o + 4), r.i32(o), groupSize, stripSize));
        }
        lods.push({ switchPoint: r.f32(lo + 8), meshes });
      }
      models.push(lods);
    }
    bodyParts.push(models);
  }
  return { version: r.i32(0), checksum: r.u32(16), numLods, bodyParts };
}

function readMesh(r: BinaryReader, at: number, count: number, groupSize: number, stripSize: number): Uint32Array {
  r.table(at, count, groupSize);
  const out: number[] = [];
  for (let g = 0; g < count; g++) {
    const o = at + g * groupSize;
    const nVerts = r.i32(o), vertAt = o + r.i32(o + 4), nIdx = r.i32(o + 8), idxAt = o + r.i32(o + 12), nStrips = r.i32(o + 16), stripAt = o + r.i32(o + 20);
    r.table(vertAt, nVerts, 9);
    r.table(idxAt, nIdx, 2);
    r.table(stripAt, nStrips, stripSize);
    const vertex = (i: number): number => {
      const local = r.u16(idxAt + i * 2);
      if (local >= nVerts) throw new ModelError('Géométrie invalide', `${r.label} contient un triangle qui utilise un sommet inexistant.`, 'Le fichier est probablement endommagé.');
      return r.u16(vertAt + local * 9 + 4);
    };
    for (let s = 0; s < nStrips; s++) {
      const so = stripAt + s * stripSize, n = r.i32(so), first = r.i32(so + 4), flags = r.u8(so + 18);
      if (flags & STRIP_IS_TRISTRIP) {
        for (let i = 0; i + 2 < n; i++) {
          const a = vertex(first + i), b = vertex(first + i + 1), c = vertex(first + i + 2);
          if (a !== b && b !== c && a !== c) out.push(...(i & 1 ? [b, a, c] : [a, b, c]));
        }
      } else for (let i = 0; i < n; i++) out.push(vertex(first + i));
    }
  }
  return Uint32Array.from(out);
}
