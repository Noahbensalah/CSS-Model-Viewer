/** Essai local dans Counter-Strike: Source : dossier temporaire dans « custom », lancement et nettoyage. */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { ModelError } from '../core/errors.ts';
import type { TestRequest } from './api.ts';

const FOLDER = 'css_model_viewer_test', MARK = 'css-model-viewer.txt', VIDEO_KEY = 'HKCU\\Software\\Valve\\Source\\cstrike\\Settings';
const run = (exe: string, args: string[]): Promise<string | null> => new Promise((resolve) => { execFile(exe, args, { windowsHide: true, timeout: 8000 }, (err, out) => resolve(err ? null : out)); });
const processes = async (): Promise<string> => ((await run('tasklist', ['/FO', 'CSV', '/NH'])) ?? '').toLowerCase();

export class GameTester {
  running = false;
  constructor(private readonly videoBackup: string, private readonly ended: () => void) {}

  private static root(gameDir: string): string { return path.join(gameDir, 'cstrike', 'custom', FOLDER); }

  static async maps(gameDir: string): Promise<string[]> {
    const lists = await Promise.all(['maps', path.join('download', 'maps')].map((d) => fs.readdir(path.join(gameDir, 'cstrike', d)).catch(() => [] as string[])));
    return [...new Set(lists.flat().filter((f) => /^[\w-]+\.bsp$/i.test(f) && !/^test_/i.test(f)).map((f) => f.slice(0, -4).toLowerCase()))].sort();
  }

  /** Efface le dossier d'essai (seulement s'il porte notre marque) et remet les réglages vidéo. */
  async clean(gameDir: string): Promise<void> {
    if (this.running) return;
    const root = GameTester.root(gameDir), leftover = gameDir !== '' && existsSync(path.join(root, MARK));
    if (!leftover && !existsSync(this.videoBackup)) return;
    if (/"(cstrike_win64|cstrike|hl2)\.exe"/.test(await processes())) return;
    if (leftover) await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    if (existsSync(this.videoBackup)) { await run('reg', ['import', this.videoBackup]); await fs.rm(this.videoBackup, { force: true }); }
  }

  async start(gameDir: string, r: TestRequest): Promise<void> {
    if (!gameDir) throw new ModelError('Jeu non relié', 'Indiquez d’abord le dossier de Counter-Strike: Source dans les réglages.');
    if (!/^[\w-]+$/.test(r.map)) throw new ModelError('Carte invalide', r.map);
    const list = await processes();
    if (/"(cstrike_win64|cstrike|hl2)\.exe"/.test(list)) throw new ModelError('Le jeu est déjà ouvert', 'L’essai a besoin de démarrer Counter-Strike: Source lui-même.', 'Fermez le jeu, puis relancez l’essai.');
    if (!list.includes('"steam.exe"')) throw new ModelError('Steam n’est pas ouvert', 'Counter-Strike: Source ne démarre pas sans Steam.', 'Ouvrez Steam, puis relancez l’essai.');
    const exe = ['cstrike_win64.exe', 'cstrike.exe', 'hl2.exe'].map((f) => path.join(gameDir, f)).find(existsSync);
    if (!exe) throw new ModelError('Programme du jeu introuvable', `${gameDir} ne contient pas le programme de Counter-Strike: Source.`);
    const root = GameTester.root(gameDir);
    try {
      if (existsSync(root)) {
        if (!existsSync(path.join(root, MARK))) throw new Error(`le dossier ${root} existe déjà et n’a pas été créé par ce logiciel`);
        await fs.rm(root, { recursive: true, force: true });
      }
      await fs.mkdir(root, { recursive: true });
      await fs.writeFile(path.join(root, MARK), 'Essai local de CSS Model Viewer. Ce dossier est effacé automatiquement.\r\n');
      for (const f of r.files) {
        const target = path.resolve(root, f.path);
        if (!target.startsWith(root + path.sep)) throw new Error(`chemin refusé : ${f.path}`);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, f.data);
      }
      await fs.mkdir(path.join(root, 'scripts', 'vscripts'), { recursive: true });
      await fs.writeFile(path.join(root, 'scripts', 'vscripts', 'mapspawn.nut'), r.script);
      await this.update(gameDir, r.live);
    } catch (e) { throw new ModelError('Essai impossible', `Les fichiers d’essai n’ont pas pu être préparés : ${e instanceof Error ? e.message : String(e)}`); }
    const args = ['-game', 'cstrike', '-steam', '-insecure', '-novid'];
    if (r.windowed) {
      // Le jeu retient la taille de fenêtre : on garde les réglages d'avant pour les remettre à la fin.
      if (!existsSync(this.videoBackup)) await run('reg', ['export', VIDEO_KEY, this.videoBackup, '/y']);
      args.push('-windowed', '-w', '1280', '-h', '720');
    }
    args.push('+sv_lan', '1', '+sv_cheats', '1', '+map', r.map);
    const child = spawn(exe, args, { cwd: gameDir, detached: true, stdio: 'ignore' });
    await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', (e) => reject(new ModelError('Le jeu n’a pas démarré', e.message))); });
    this.running = true;
    child.once('exit', () => { this.running = false; this.ended(); void this.clean(gameDir); });
    child.unref();
  }

  /** Écrit la partie relue en direct par le jeu. Le renommage évite une lecture à moitié écrite. */
  async update(gameDir: string, live: string): Promise<void> {
    const file = path.join(GameTester.root(gameDir), 'scripts', 'vscripts', 'cssmv_live.nut');
    await fs.writeFile(`${file}.tmp`, live);
    await fs.rename(`${file}.tmp`, file);
  }
}
