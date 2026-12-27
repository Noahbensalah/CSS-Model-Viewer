/** Résolution des matériaux d'un modèle : .vmt → héritage → .vtf. */
import { ModelError } from '../core/errors.ts';
import type { MdlFile } from '../core/mdl.ts';
import { refPath, type FileProvider, type FileRef } from '../core/provider.ts';
import { mergePatch, normalizeMaterialPath, parseVmt, type Vmt } from '../core/vmt.ts';
import { parseVtfInfo, type VtfInfo } from '../core/vtf.ts';

export interface TextureEntry {
  /** Chemin de jeu sans extension, ex. « models/player/ct_urban/ct_urban ». */
  path: string; status: 'ok' | 'absente' | 'invalide'; error: string;
  source: string; data: Uint8Array | null; info: VtfInfo | null;
}
export interface MaterialTexture { role: string; param: string; texture: TextureEntry; }
export interface MaterialEntry {
  index: number; name: string; status: 'ok' | 'absent' | 'invalide'; error: string;
  source: string; vmt: Vmt | null; textures: MaterialTexture[];
  /** Emplacements essayés quand le matériau est introuvable. */
  tried: string[];
}

const TEXTURE_PARAMS: [param: string, role: string][] = [
  ['$basetexture', 'Couleur'], ['$bumpmap', 'Relief (normales)'], ['$normalmap', 'Relief (normales)'], ['$envmapmask', 'Masque de reflets'],
  ['$phongexponenttexture', 'Brillance'], ['$selfillummask', 'Masque lumineux'], ['$detail', 'Détail'], ['$iris', 'Iris'], ['$lightwarptexture', 'Dégradé d’éclairage'],
];

export class MaterialLibrary {
  private readonly textures = new Map<string, Promise<TextureEntry>>();
  constructor(private readonly provider: FileProvider, private readonly context: FileRef) {}

  loadAll(mdl: MdlFile): Promise<MaterialEntry[]> {
    return Promise.all(mdl.textures.map((t, i) => this.loadMaterial(i, t.name, mdl.textureDirs)));
  }

  private async loadMaterial(index: number, name: string, dirs: string[]): Promise<MaterialEntry> {
    const clean = normalizeMaterialPath(name), tried: string[] = [];
    const entry: MaterialEntry = { index, name, status: 'absent', error: '', source: '', vmt: null, textures: [], tried };
    const candidates = [...new Set([...dirs.map((d) => normalizeMaterialPath(`${d}/${clean}`)), clean])];
    for (const c of candidates) {
      const path = `materials/${c}.vmt`;
      tried.push(path);
      const hit = await this.provider.resolve(path, this.context);
      if (!hit) continue;
      entry.source = refPath(hit.ref);
      let vmt = parseVmt(hit.data);
      if (!vmt) return { ...entry, status: 'invalide', error: 'Le fichier VMT ne contient pas de matériau lisible.' };
      const text = vmt.text;
      for (let depth = 0; vmt.include && depth < 8; depth++) {
        const parentPath = `materials/${normalizeMaterialPath(vmt.include)}.vmt`;
        const parentHit = await this.provider.resolve(parentPath, this.context), parent = parentHit && parseVmt(parentHit.data);
        if (!parent) { entry.error = `Le matériau parent ${parentPath} est introuvable.`; break; }
        vmt = mergePatch(vmt, parent);
      }
      entry.vmt = { ...vmt, text };
      entry.status = 'ok';
      for (const [param, role] of TEXTURE_PARAMS) {
        const value = vmt.params.get(param);
        if (value && !value.startsWith('_rt_')) entry.textures.push({ param, role, texture: await this.loadTexture(value) });
      }
      return entry;
    }
    return entry;
  }

  loadTexture(rawPath: string): Promise<TextureEntry> {
    const path = normalizeMaterialPath(rawPath);
    let pending = this.textures.get(path);
    if (!pending) this.textures.set(path, (pending = this.readTexture(path)));
    return pending;
  }

  private async readTexture(path: string): Promise<TextureEntry> {
    const file = `materials/${path}.vtf`, hit = await this.provider.resolve(file, this.context);
    const entry: TextureEntry = { path, status: 'absente', error: '', source: '', data: null, info: null };
    if (!hit) return entry;
    entry.source = refPath(hit.ref);
    try {
      return { ...entry, info: parseVtfInfo(hit.data, file), data: hit.data, status: 'ok' };
    } catch (e) {
      return { ...entry, status: 'invalide', error: e instanceof ModelError ? e.message : String(e) };
    }
  }
}
