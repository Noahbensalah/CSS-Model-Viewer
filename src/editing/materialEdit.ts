/** Application des retouches d'un matériau : le résultat passe par les mêmes lecteurs que les fichiers du jeu. */
import { mergePatch, parseVmt, type Vmt } from '../core/vmt.ts';
import { decodeVtf, parseVtfInfo, type DecodedImage } from '../core/vtf.ts';
import { encodeVtf } from '../core/vtfWrite.ts';
import type { MaterialEntry, TextureEntry } from '../textures/materials.ts';
import { NEUTRAL, type Adjust, type MaterialEdit } from './state.ts';

export const EMPTY_EDIT: MaterialEdit = { vmt: null, image: null, adjust: NEUTRAL };
export const isNeutral = (a: Adjust): boolean => a.tint.toLowerCase() === '#ffffff' && a.brightness === 1 && a.contrast === 1 && a.saturation === 1;

export function adjustImage(img: DecodedImage, a: Adjust): void {
  const n = parseInt(a.tint.slice(1), 16), t = [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const grey = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    for (let c = 0; c < 3; c++) d[i + c] = ((grey + (d[i + c]! - grey) * a.saturation - 128) * a.contrast + 128) * a.brightness * t[c]!;
  }
}

/** Texte VMT autonome : un matériau « patch » est aplati avec son parent. */
export function editableVmt(entry: MaterialEntry): string {
  if (!entry.vmt) return `"VertexLitGeneric"\n{\n\t"$basetexture" "${entry.name}"\n\t"$model" "1"\n}\n`;
  if (!/^\s*(\/\/[^\n]*\n\s*)*"?patch"?\s*\{/i.test(entry.vmt.text)) return entry.vmt.text;
  return `"${entry.vmt.shader}"\n{\n${[...entry.vmt.params].map(([k, v]) => `\t"${k}" "${v}"`).join('\n')}\n}\n`;
}

/** Remplace ou ajoute un paramètre sans toucher au reste du texte. */
export function setVmtParam(text: string, key: string, value: string): string {
  const line = new RegExp(`(^|[\\s{])"?\\${key}"?[ \\t]+("[^"\\n]*"|[^\\s"{}]+)`, 'im');
  if (line.test(text)) return text.replace(line, (_m, before: string) => `${before}"${key}" "${value}"`);
  return text.replace('{', () => `{\n\t"${key}" "${value}"`);
}

export function readVmt(text: string): Vmt | null { return parseVmt(new TextEncoder().encode(text)); }

export interface EditedMaterial { entry: MaterialEntry; vmtText: string; vtf: Uint8Array | null; }

export function applyMaterialEdit(original: MaterialEntry, edit: MaterialEdit, maxSize = Infinity): EditedMaterial {
  const base = original.textures.find((t) => t.param === '$basetexture')?.texture;
  const source = edit.image ?? base?.data ?? null;
  let vtf = edit.image;
  if (source && !isNeutral(edit.adjust)) {
    const img = decodeVtf(source, original.name, 0, maxSize);
    adjustImage(img, edit.adjust);
    vtf = encodeVtf(img, img.info.flags);
  }
  const vmtText = edit.vmt ?? editableVmt(original);
  let vmt = readVmt(vmtText);
  if (vmt && original.vmt && vmt.include) vmt = mergePatch(vmt, original.vmt);
  const texture: TextureEntry | undefined = vtf ? { path: base?.path ?? original.name, status: 'ok', error: '', source: 'Modifiée', data: vtf, info: parseVtfInfo(vtf, original.name) } : base;
  const textures = original.textures.filter((t) => t.param !== '$basetexture');
  if (texture) textures.unshift({ role: 'Couleur', param: '$basetexture', texture });
  return { entry: { ...original, status: vmt ? 'ok' : 'invalide', error: vmt ? '' : 'Le texte VMT n’est pas valide.', vmt: vmt && { ...vmt, text: vmtText }, textures }, vmtText, vtf };
}
