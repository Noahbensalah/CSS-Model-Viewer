/** Assemble un modèle complet à partir du .mdl et de ses fichiers associés. */
import { ModelError, type Diagnostic } from './errors.ts';
import { parseMdl, type MdlFile } from './mdl.ts';
import { parseVvd, type VvdFile } from './vvd.ts';
import { parseVtx, type VtxFile } from './vtx.ts';
import { parsePhy, type PhyFile } from './phy.ts';
import { refName, refPath, type FileHit, type FileProvider, type FileRef } from './provider.ts';

export interface AssociatedFile { kind: 'MDL' | 'VVD' | 'VTX' | 'PHY' | 'ANI'; name: string; path: string; size: number; status: 'ok' | 'absent' | 'invalide'; optional: boolean; note: string; }
export interface AnimSource { mdl: MdlFile; ani: Uint8Array | null; label: string; }

export interface LoadedModel {
  ref: FileRef; mdl: MdlFile;
  /** Absents pour un MDL qui ne contient que des animations. */
  vvd: VvdFile | null; vtx: VtxFile | null; phy: PhyFile | null;
  /** Le modèle lui-même puis les modèles d'animations inclus. */
  animSources: AnimSource[];
  files: AssociatedFile[]; diagnostics: Diagnostic[];
}

const VTX_SUFFIXES = ['.dx90.vtx', '.dx80.vtx', '.sw.vtx', '.vtx'];

const asError = (e: unknown): { title: string; message: string } =>
  e instanceof ModelError ? e : { title: 'Erreur de lecture', message: e instanceof Error ? e.message : String(e) };

export async function loadModel(provider: FileProvider, ref: FileRef): Promise<LoadedModel> {
  const hit = await provider.read(ref);
  const label = refName(ref), base = label.replace(/\.mdl$/i, '');
  const mdl = parseMdl(hit.data, label);
  const files: AssociatedFile[] = [], diagnostics: Diagnostic[] = [];
  const record = (kind: AssociatedFile['kind'], h: FileHit | null, name: string, optional: boolean, note = '', status: AssociatedFile['status'] = h ? 'ok' : 'absent'): void => {
    files.push({ kind, name: h ? refName(h.ref) : name, path: h ? refPath(h.ref) : '', size: h?.data.length ?? 0, status, optional, note });
  };
  record('MDL', hit, label, false);

  const gameBase = `models/${mdl.name.toLowerCase().replace(/^models\//, '').replace(/\.mdl$/, '')}`;
  const find = async (suffix: string): Promise<FileHit | null> =>
    (await provider.sibling(ref, base + suffix)) ?? (await provider.resolve(gameBase + suffix, ref));

  const hasMeshes = mdl.bodyParts.some((b) => b.models.some((m) => m.meshes.length > 0));
  let vvd: VvdFile | null = null, vtx: VtxFile | null = null, phy: PhyFile | null = null;

  if (hasMeshes) {
    const vvdHit = await find('.vvd');
    let vtxHit: FileHit | null = null;
    for (const s of VTX_SUFFIXES) if ((vtxHit = await find(s))) break;
    const missing = [!vvdHit && `${base}.vvd (sommets)`, !vtxHit && `${base}.dx90.vtx (triangles)`].filter(Boolean);
    if (missing.length) {
      throw new ModelError(
        missing.length > 1 ? 'Fichiers associés manquants' : 'Fichier associé manquant',
        `Le fichier .mdl ne contient pas la forme du modèle à lui seul. Il manque : ${missing.join(' et ')}.`,
        `Placez ${missing.length > 1 ? 'ces fichiers' : 'ce fichier'} dans le même dossier que ${label}, puis rouvrez le modèle.`,
      );
    }
    vvd = parseVvd(vvdHit!.data, refName(vvdHit!.ref));
    vtx = parseVtx(vtxHit!.data, refName(vtxHit!.ref), mdl.version);
    record('VVD', vvdHit, '', false);
    record('VTX', vtxHit, '', false);
    for (const [f, h] of [[vvd, vvdHit!], [vtx, vtxHit!]] as const) {
      if (f.checksum !== mdl.checksum) {
        diagnostics.push({ severity: 'avertissement', title: 'Fichiers de versions différentes', detail: `${refName(h.ref)} n’a pas été compilé en même temps que ${label}. L’affichage peut être déformé.` });
      }
    }
  } else {
    diagnostics.push({ severity: 'info', title: 'Modèle sans géométrie', detail: 'Ce fichier ne contient que des animations : seul le squelette peut être affiché.' });
  }

  const phyHit = await find('.phy');
  if (phyHit) {
    try {
      phy = parsePhy(phyHit.data, refName(phyHit.ref));
      record('PHY', phyHit, '', true);
    } catch (e) {
      record('PHY', phyHit, '', true, asError(e).message, 'invalide');
      diagnostics.push({ severity: 'avertissement', title: 'Données physiques illisibles', detail: asError(e).message });
    }
  } else record('PHY', null, `${base}.phy`, true, 'Facultatif : ce modèle n’a pas de collisions propres.');

  const animSources: AnimSource[] = [];
  const seen = new Set<string>();
  const addSource = async (m: MdlFile, sourceRef: FileRef, sourceLabel: string, isMain: boolean): Promise<void> => {
    let ani: Uint8Array | null = null;
    if (m.animBlocks.length > 1) {
      const aniHit = (isMain ? await provider.sibling(sourceRef, `${base}.ani`) : null) ?? (await provider.resolve(m.animBlockName, ref));
      ani = aniHit?.data ?? null;
      record('ANI', aniHit, m.animBlockName.split('/').pop() ?? '', false);
      if (!aniHit) diagnostics.push({ severity: 'avertissement', title: 'Animations externes manquantes', detail: `Le fichier ${m.animBlockName} est introuvable : certaines animations resteront figées.` });
    }
    animSources.push({ mdl: m, ani, label: sourceLabel });
    for (const include of m.includeModels) {
      const key = include.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const inc = await provider.resolve(key, ref);
      if (!inc) {
        record('MDL', null, include, false, 'Animations partagées');
        diagnostics.push({ severity: 'avertissement', title: 'Animations partagées introuvables', detail: `Ce modèle emprunte ses animations à ${include}. Indiquez le dossier de Counter-Strike: Source dans les paramètres pour les retrouver.` });
        continue;
      }
      try {
        const parsed = parseMdl(inc.data, refName(inc.ref));
        record('MDL', inc, '', false, 'Animations partagées');
        await addSource(parsed, inc.ref, include, false);
      } catch (e) {
        record('MDL', inc, '', false, asError(e).message, 'invalide');
        diagnostics.push({ severity: 'avertissement', title: 'Animations partagées illisibles', detail: asError(e).message });
      }
    }
  };
  await addSource(mdl, ref, label, true);
  return { ref, mdl, vvd, vtx, phy, animSources, files, diagnostics };
}

export interface ModelStats { triangles: number; vertices: number; meshes: number; }

/** Compte ce qui est affiché pour un LOD et un choix de variantes. */
export function modelStats(model: LoadedModel, lod: number, bodyGroups: number[]): ModelStats {
  const s = { triangles: 0, vertices: 0, meshes: 0 };
  model.mdl.bodyParts.forEach((part, p) => {
    const m = bodyGroups[p] ?? 0, sub = part.models[m], lods = model.vtx?.bodyParts[p]?.[m];
    if (!sub || !lods?.length) return;
    lods[Math.min(lod, lods.length - 1)]!.meshes.forEach((idx) => {
      if (!idx.length) return;
      s.meshes++; s.triangles += idx.length / 3; s.vertices += new Set(idx).size;
    });
  });
  return s;
}
