/** Assemble la copie modifiée : une arborescence models/ + materials/ prête pour cstrike/custom. */
import { ModelError } from '../core/errors.ts';
import type { LoadedModel } from '../core/model.ts';
import type { FileProvider } from '../core/provider.ts';
import { refName } from '../core/provider.ts';
import type { MaterialEntry } from '../textures/materials.ts';
import { renameSurface, scalePhy, writeMdl, writeVvd } from './binaryEdit.ts';
import { applyMaterialEdit, setVmtParam } from './materialEdit.ts';
import type { EditState } from './state.ts';

export interface OutputFile { path: string; data: Uint8Array; }
const clean = (p: string): string => p.toLowerCase().replace(/\\/g, '/').replace(/^models\//, '').replace(/\.mdl$/, '');

export async function buildCopy(provider: FileProvider, model: LoadedModel, materials: MaterialEntry[], state: EditState, normals: Float32Array | null, name: string, keepName: boolean): Promise<{ files: OutputFile[]; mdlPath: string }> {
  const { mdl, vvd, ref } = model, original = clean(mdl.name), base = refName(ref).replace(/\.mdl$/i, '');
  const target = keepName ? original : [...original.split('/').slice(0, -1), name].join('/');
  if (target.length > 58 || !/^[a-z0-9_\-./ ]+$/.test(target) || target.includes('..')) throw new ModelError('Nom trop long ou invalide', `Le chemin « ${target}.mdl » n’est pas accepté par le moteur Source.`, 'Choisissez un nom plus court, sans accent.');
  const files: OutputFile[] = [], put = (path: string, data: Uint8Array): void => { if (!files.some((f) => f.path === path)) files.push({ path, data }); };
  const find = async (suffix: string): Promise<Uint8Array | null> => ((await provider.sibling(ref, base + suffix)) ?? (await provider.resolve(`models/${original}${suffix}`, ref)))?.data ?? null;

  const materialDir = `models/${target}_tex`, encoder = new TextEncoder();
  for (const [index, edit] of state.materials) {
    const entry = materials[index];
    if (!entry) continue;
    const r = applyMaterialEdit(entry, edit);
    if (!r.entry.vmt) throw new ModelError('Matériau invalide', `Le texte du matériau « ${entry.name} » n’est pas valide.`, 'Corrigez-le avant d’enregistrer.');
    const path = `${materialDir}/${entry.name.toLowerCase()}`;
    if (r.vtf) put(`materials/${path}.vtf`, r.vtf);
    put(`materials/${path}.vmt`, encoder.encode(r.vtf ? setVmtParam(r.vmtText, '$basetexture', path) : r.vmtText));
  }
  // Un modèle personnalisé emporte ses textures ; celles des archives du jeu y sont déjà.
  for (const m of materials) {
    const disk = (s: string): boolean => s !== '' && !/\.vpk\\/i.test(s);
    const found = disk(m.source) ? await provider.resolve(m.tried.at(-1)!, ref) : null;
    if (found) put(m.tried.at(-1)!, found.data);
    for (const t of m.textures) if (t.texture.data && disk(t.texture.source)) put(`materials/${t.texture.path}.vtf`, t.texture.data);
  }

  let bounds: { min: number[]; max: number[] } | null = null;
  if (vvd) {
    const source = await find('.vvd');
    if (!source) throw new ModelError('Fichier associé manquant', `${base}.vvd est introuvable.`);
    const positions = state.positions ?? vvd.positions;
    put(`models/${target}.vvd`, state.positions || state.scale !== 1 ? writeVvd(source, vvd, positions, normals ?? vvd.normals, state.scale) : source);
    if (state.positions) {
      bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < positions.length; i++) { const x = positions[i]! * state.scale, k = i % 3; bounds.min[k] = Math.min(bounds.min[k]!, x); bounds.max[k] = Math.max(bounds.max[k]!, x); }
    }
    for (const s of ['.dx90.vtx', '.dx80.vtx', '.sw.vtx', '.vtx']) { const d = await find(s); if (d) put(`models/${target}${s}`, d); }
  }
  const phy = await find('.phy');
  if (phy) { const scaled = state.scale === 1 ? phy : scalePhy(phy, state.scale); put(`models/${target}.phy`, state.header && state.header.surfaceProp !== mdl.reader.cstr(mdl.reader.i32(308)) ? renameSurface(scaled, mdl.reader.cstr(mdl.reader.i32(308)), state.header.surfaceProp) : scaled); }
  const ani = mdl.animBlocks.length > 1 ? model.animSources[0]!.ani : null;
  if (ani) put(`models/${target}.ani`, ani);
  const mdlPath = `models/${target}.mdl`;
  put(mdlPath, writeMdl(mdl, { scale: state.scale, name: `${target}.mdl`, materialDir: state.materials.size ? materialDir : null, sequences: state.sequences, attachments: state.attachments, header: state.header, bounds, aniName: ani ? `models/${target}.ani` : '' }));
  return { files, mdlPath };
}
