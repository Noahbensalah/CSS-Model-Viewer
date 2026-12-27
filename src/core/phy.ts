/**
 * Lecture des volumes de collision (.phy).
 * Le format des surfaces compactes est celui d'IVP/Havok ; il n'est pas décrit dans le SDK public,
 * l'agencement suivi ici est celui documenté par les outils libres (Crowbar, VPhysics-Jolt).
 */
import { BinaryReader } from './binary.ts';
import { ModelError } from './errors.ts';
import { parseKeyValues } from './keyvalues.ts';

export interface PhySolid {
  index: number; name: string; parent: string; mass: number; surfaceProp: string;
  /** Triangles convexes, 3 sommets de 3 coordonnées chacun, en unités Source. */
  triangles: Float32Array; numConvex: number;
}
export interface PhyFile { checksum: number; solids: PhySolid[]; numConstraints: number; totalMass: number; }

const INCHES_PER_METER = 39.3700787;

export function parsePhy(bytes: Uint8Array, label: string): PhyFile {
  const r = new BinaryReader(bytes, label);
  const headerSize = r.i32(0), count = r.i32(8);
  if (headerSize !== 16 || count < 0 || count > 4096) throw new ModelError('Fichier physique illisible', `${label} n’est pas un fichier PHY valide.`);
  const solids: PhySolid[] = [];
  let at = headerSize;
  for (let i = 0; i < count; i++) {
    const size = r.i32(at), start = at + 4;
    r.need(start, size);
    solids.push({ index: i, name: '', parent: '', mass: 0, surfaceProp: '', ...readSurface(r, start, size) });
    at = start + size;
  }
  let numConstraints = 0, totalMass = 0;
  const text = at < r.length ? r.cstr(at, r.length - at) : '';
  for (const [key, value] of parseKeyValues(text)) {
    if (typeof value === 'string') continue;
    const get = (k: string): string => { const v = value.find((e) => e[0].toLowerCase() === k)?.[1]; return typeof v === 'string' ? v : ''; };
    if (key === 'solid') {
      const s = solids[Number(get('index'))];
      if (s) Object.assign(s, { name: get('name'), parent: get('parent'), mass: Number(get('mass')) || 0, surfaceProp: get('surfaceprop') });
    } else if (key === 'ragdollconstraint') numConstraints++;
    else if (key === 'editparams') totalMass = Number(get('totalmass')) || 0;
  }
  return { checksum: r.u32(12), solids, numConstraints, totalMass: totalMass || solids.reduce((m, s) => m + s.mass, 0) };
}

function readSurface(r: BinaryReader, start: number, size: number): { triangles: Float32Array; numConvex: number } {
  // En-tête « VPHY » (28 octets) sur les fichiers récents, absent sur les plus anciens.
  const isVphy = size >= 8 && r.cstr(start, 4) === 'VPHY';
  if (isVphy && r.i16(start + 6) !== 0) return { triangles: new Float32Array(0), numConvex: 0 }; // MOPP : pas de hulls simples
  const surface = start + (isVphy ? 28 : 0);
  if (surface + 48 > start + size) return { triangles: new Float32Array(0), numConvex: 0 };
  const out: number[] = [];
  let numConvex = 0;
  const stack = [surface + r.i32(surface + 32)];
  let guard = 0;
  while (stack.length && guard++ < 100000) {
    const node = stack.pop()!;
    const right = r.i32(node), ledgeOffset = r.i32(node + 4);
    if (right !== 0) { stack.push(node + right, node + 28); continue; }
    const ledge = node + ledgeOffset, points = ledge + r.i32(ledge), n = r.i16(ledge + 12);
    r.table(ledge + 16, n, 16);
    numConvex++;
    for (let t = 0; t < n; t++) {
      for (let e = 0; e < 3; e++) {
        const p = points + (r.u32(ledge + 16 + t * 16 + 4 + e * 4) & 0xffff) * 16;
        const x = r.f32(p), y = r.f32(p + 4), z = r.f32(p + 8);
        out.push(x * INCHES_PER_METER, z * INCHES_PER_METER, -y * INCHES_PER_METER);
      }
    }
  }
  return { triangles: Float32Array.from(out), numConvex };
}
