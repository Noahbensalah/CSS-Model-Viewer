/** Lecture de l'index des archives VPK (versions 1 et 2). */
import { BinaryReader } from './binary.ts';
import { ModelError } from './errors.ts';

export interface VpkEntry { archive: number; offset: number; length: number; preloadOffset: number; preloadLength: number; }
export interface VpkIndex { entries: Map<string, VpkEntry>; dataOffset: number; }
export const VPK_IN_DIR = 0x7fff;

/** Extensions utiles à l'affichage d'un modèle ; le reste (sons…) est ignoré pour économiser la mémoire. */
const USEFUL = new Set(['mdl', 'vvd', 'vtx', 'phy', 'ani', 'vmt', 'vtf']);

export function parseVpkIndex(bytes: Uint8Array, label: string): VpkIndex {
  const r = new BinaryReader(bytes, label);
  if (r.length < 12 || r.u32(0) !== 0x55aa1234) throw new ModelError('Archive VPK illisible', `${label} n’est pas une archive VPK valide.`);
  const version = r.u32(4), treeSize = r.u32(8);
  if (version !== 1 && version !== 2) throw new ModelError('Archive VPK incompatible', `${label} utilise la version ${version} du format VPK.`);
  let p = version === 1 ? 12 : 28;
  const dataOffset = p + treeSize;
  const entries = new Map<string, VpkEntry>();
  const str = (): string => { const s = r.cstr(p, 4096); p += s.length + 1; return s; };
  for (let ext = str(); ext; ext = str()) {
    const keep = USEFUL.has(ext.toLowerCase());
    for (let dir = str(); dir; dir = str()) {
      const prefix = dir === ' ' ? '' : `${dir}/`;
      for (let name = str(); name; name = str()) {
        r.need(p, 18);
        const preloadLength = r.u16(p + 4);
        if (keep) entries.set(`${prefix}${name}.${ext}`.toLowerCase(), { archive: r.u16(p + 6), offset: r.u32(p + 8), length: r.u32(p + 12), preloadOffset: p + 18, preloadLength });
        p += 18 + preloadLength;
      }
    }
  }
  return { entries, dataOffset };
}
