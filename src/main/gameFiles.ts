/** Système de fichiers du jeu : archives VPK et dossiers, dans l'ordre de recherche de gameinfo.txt. */
import * as fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { decodeText } from '../core/binary.ts';
import { ModelError } from '../core/errors.ts';
import { parseKeyValues, type KeyValues } from '../core/keyvalues.ts';
import type { FileHit, FileProvider, FileRef } from '../core/provider.ts';
import { parseVpkIndex, VPK_IN_DIR, type VpkIndex } from '../core/vpk.ts';

import type { TextureMatch } from './api.ts';

export interface GameModel { path: string; origin: string; ref: FileRef; }

const child = (kv: KeyValues, key: string): KeyValues => (kv.find((e) => e[0].toLowerCase() === key.toLowerCase() && typeof e[1] !== 'string')?.[1] as KeyValues) ?? [];
const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
const toGame = (p: string): string => p.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '');

export class VpkArchive {
  private constructor(readonly file: string, private readonly index: VpkIndex, private readonly dir: Uint8Array) {}

  static async open(file: string): Promise<VpkArchive> {
    const dir = await fs.readFile(file);
    return new VpkArchive(file, parseVpkIndex(dir, path.basename(file)), dir);
  }
  has(p: string): boolean { return this.index.entries.has(p); }
  paths(): Iterable<string> { return this.index.entries.keys(); }

  async read(p: string): Promise<Uint8Array | null> {
    const e = this.index.entries.get(p);
    if (!e) return null;
    const out = new Uint8Array(e.preloadLength + e.length);
    out.set(this.dir.subarray(e.preloadOffset, e.preloadOffset + e.preloadLength));
    if (e.length === 0) return out;
    if (e.archive === VPK_IN_DIR) {
      const at = this.index.dataOffset + e.offset;
      out.set(this.dir.subarray(at, at + e.length), e.preloadLength);
      return out;
    }
    const part = this.file.replace(/_dir\.vpk$/i, `_${String(e.archive).padStart(3, '0')}.vpk`);
    const h = await fs.open(part, 'r');
    try {
      const { bytesRead } = await h.read(out, e.preloadLength, e.length, e.offset);
      if (bytesRead !== e.length) throw new ModelError('Archive du jeu incomplète', `${path.basename(part)} est tronquée.`, 'Vérifiez l’intégrité des fichiers du jeu dans Steam.');
    } finally { await h.close(); }
    return out;
  }
}

type Mount = { kind: 'vpk'; archive: VpkArchive } | { kind: 'dir'; root: string };

export class GameFiles implements FileProvider {
  private mounts: Mount[] = [];
  private userRoots: string[] = [];
  /** Problèmes rencontrés en ouvrant les archives du jeu. */
  warnings: string[] = [];
  gameDir = '';

  /** Dossiers supplémentaires de l'utilisateur, fouillés comme des contenus de jeu. */
  setUserRoots(roots: string[]): void { this.looseTextures = null; this.userRoots = roots.filter((r) => isDir(path.join(r, 'materials')) || isDir(path.join(r, 'models'))); }

  /** Accepte le dossier d'installation ou son sous-dossier « cstrike ». Renvoie le dossier normalisé, ou null. */
  static normalizeGameDir(dir: string): string | null {
    for (const d of [dir, path.dirname(dir)]) if (existsSync(path.join(d, 'cstrike', 'gameinfo.txt'))) return d;
    return null;
  }

  async mountGame(dir: string): Promise<void> {
    this.mounts = []; this.warnings = []; this.looseTextures = null; this.gameDir = dir;
    if (!dir) return;
    const mod = path.join(dir, 'cstrike');
    const info = parseKeyValues(decodeText(await fs.readFile(path.join(mod, 'gameinfo.txt'))));
    const searchPaths = child(child(child(info, 'GameInfo'), 'FileSystem'), 'SearchPaths');
    const seen = new Set<string>();
    const mountDir = (root: string): void => { if (!seen.has(root.toLowerCase()) && isDir(root)) { seen.add(root.toLowerCase()); this.mounts.push({ kind: 'dir', root }); } };
    const mountVpk = async (file: string): Promise<void> => {
      const real = existsSync(file) ? file : file.replace(/\.vpk$/i, '_dir.vpk');
      if (seen.has(real.toLowerCase()) || !existsSync(real)) return;
      seen.add(real.toLowerCase());
      try { this.mounts.push({ kind: 'vpk', archive: await VpkArchive.open(real) }); }
      catch (e) { this.warnings.push(`${path.basename(real)} : ${e instanceof Error ? e.message : String(e)}`); }
    };
    for (const [, value] of searchPaths) {
      if (typeof value !== 'string') continue;
      const p = value.includes('|gameinfo_path|') ? path.join(mod, value.replace('|gameinfo_path|', '')) : path.join(dir, value.replace('|all_source_engine_paths|', ''));
      if (p.endsWith('*')) {
        const parent = path.dirname(p);
        if (!isDir(parent)) continue;
        for (const e of (await fs.readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.isDirectory()) mountDir(path.join(parent, e.name));
          else if (/\.vpk$/i.test(e.name) && !/_\d{3}\.vpk$/i.test(e.name)) await mountVpk(path.join(parent, e.name));
        }
      } else if (/\.vpk$/i.test(p)) await mountVpk(p);
      else mountDir(path.resolve(p));
    }
  }

  async read(ref: FileRef): Promise<FileHit> {
    if (ref.kind === 'disk') {
      try { return { ref, data: await fs.readFile(ref.path) }; }
      catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') throw new ModelError('Fichier introuvable', `${ref.path} n’existe plus à cet emplacement.`, 'Il a peut-être été déplacé, renommé ou supprimé.');
        if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY') throw new ModelError('Fichier inaccessible', `Windows refuse la lecture de ${ref.path}.`, 'Fermez le programme qui l’utilise ou vérifiez vos droits d’accès.');
        throw e;
      }
    }
    const m = this.mounts.find((x) => x.kind === 'vpk' && x.archive.file.toLowerCase() === ref.archive.toLowerCase());
    const archive = m?.kind === 'vpk' ? m.archive : existsSync(ref.archive) ? await VpkArchive.open(ref.archive) : null;
    const data = await archive?.read(toGame(ref.path));
    if (!data) throw new ModelError('Fichier introuvable', `${ref.path} n’est plus présent dans les archives du jeu.`, 'Vérifiez le dossier de Counter-Strike: Source dans les paramètres.');
    return { ref, data };
  }

  async sibling(ref: FileRef, name: string): Promise<FileHit | null> {
    const next: FileRef = ref.kind === 'disk' ? { kind: 'disk', path: path.join(path.dirname(ref.path), name) } : { kind: 'vpk', archive: ref.archive, path: toGame(path.posix.join(path.posix.dirname(ref.path), name)) };
    return this.tryRead(next);
  }

  private async tryRead(ref: FileRef): Promise<FileHit | null> {
    if (ref.kind === 'disk') { try { return { ref, data: await fs.readFile(ref.path) }; } catch { return null; } }
    const m = this.mounts.find((x) => x.kind === 'vpk' && x.archive.file === ref.archive);
    if (m?.kind !== 'vpk' || !m.archive.has(ref.path)) return null;
    return this.read(ref);
  }

  /** Racines de contenu déduites de l'emplacement du modèle (dossiers contenant models/ ou materials/). */
  private static contextRoots(ref: FileRef): string[] {
    if (ref.kind !== 'disk') return [];
    const roots: string[] = [];
    let dir = path.dirname(ref.path);
    for (let i = 0; i < 12; i++) {
      const parent = path.dirname(dir);
      if (path.basename(dir).toLowerCase() === 'models') roots.push(parent);
      else if (isDir(path.join(dir, 'materials'))) roots.push(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return [...new Set(roots)];
  }

  async resolve(gamePath: string, context: FileRef): Promise<FileHit | null> {
    const p = toGame(gamePath);
    if (p.split('/').includes('..')) return null;
    for (const root of [...GameFiles.contextRoots(context), ...this.userRoots]) {
      const hit = await this.tryRead({ kind: 'disk', path: path.join(root, p) });
      if (hit) return hit;
    }
    for (const m of this.mounts) {
      if (m.kind === 'vpk') { if (m.archive.has(p)) return this.read({ kind: 'vpk', archive: m.archive.file, path: p }); }
      else { const hit = await this.tryRead({ kind: 'disk', path: path.join(m.root, p) }); if (hit) return hit; }
    }
    // Dernier recours pour les archives décompressées « à plat » : textures posées à côté du modèle.
    if (context.kind === 'disk' && /\.(vmt|vtf)$/.test(p)) return this.sibling(context, path.posix.basename(p));
    return null;
  }

  private looseTextures: Promise<TextureMatch[]> | null = null;

  /** Recherche des textures par nom dans le jeu et les dossiers ajoutés. */
  async searchTextures(query: string, limit: number): Promise<TextureMatch[]> {
    const words = toGame(query).split(/\s+/).filter(Boolean), out: TextureMatch[] = [];
    if (!words.length) return out;
    const add = (t: TextureMatch): void => { if (out.length < limit && words.every((w) => t.path.includes(w))) out.push(t); };
    this.looseTextures ??= (async () => {
      const roots = [...this.userRoots, ...this.mounts.flatMap((m) => (m.kind === 'dir' ? [m.root] : []))];
      const lists = await Promise.all(roots.map(async (root) => (await findFiles(path.join(root, 'materials'), /\.vtf$/i, 50000)).map((f): TextureMatch => ({ path: toGame(path.relative(root, f)), ref: { kind: 'disk', path: f }, origin: root }))));
      return lists.flat();
    })();
    (await this.looseTextures).forEach(add);
    for (const m of this.mounts) if (m.kind === 'vpk') for (const p of m.archive.paths()) if (p.endsWith('.vtf')) add({ path: p, ref: { kind: 'vpk', archive: m.archive.file, path: p }, origin: path.basename(m.archive.file) });
    return out;
  }

  /** Tous les modèles du jeu (archives et dossiers), sans doublons. */
  async listModels(): Promise<GameModel[]> {
    const out = new Map<string, GameModel>();
    for (const m of this.mounts) {
      if (m.kind === 'vpk') {
        const origin = path.basename(m.archive.file).replace(/_dir\.vpk$/i, '.vpk');
        for (const p of m.archive.paths()) if (p.endsWith('.mdl') && !out.has(p)) out.set(p, { path: p, origin, ref: { kind: 'vpk', archive: m.archive.file, path: p } });
      } else for (const file of await findModels(path.join(m.root, 'models'), 50000)) {
        const p = toGame(path.relative(m.root, file));
        if (!out.has(p)) out.set(p, { path: p, origin: path.relative(this.gameDir, m.root).replace(/\\/g, '/'), ref: { kind: 'disk', path: file } });
      }
    }
    return [...out.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  }
}

/** Recherche récursive de fichiers .mdl, limitée pour rester réactive. */
export const findModels = (root: string, limit: number): Promise<string[]> => findFiles(root, /\.mdl$/i, limit);

async function findFiles(root: string, pattern: RegExp, limit: number): Promise<string[]> {
  const out: string[] = [], queue = [root];
  while (queue.length && out.length < limit) {
    const batch = queue.splice(0, 32);
    const lists = await Promise.all(batch.map((d) => fs.readdir(d, { withFileTypes: true }).then((l) => ({ d, l }), () => ({ d, l: [] }))));
    for (const { d, l } of lists) for (const e of l) {
      if (e.isDirectory()) { if (!/^(node_modules|\$recycle\.bin|system volume information)$/i.test(e.name)) queue.push(path.join(d, e.name)); }
      else if (pattern.test(e.name)) out.push(path.join(d, e.name));
    }
  }
  return out;
}
