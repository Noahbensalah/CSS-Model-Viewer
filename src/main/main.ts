import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell } from 'electron';
import type { Dirent } from 'node:fs';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ModelError } from '../core/errors.ts';
import type { GameStatus, MethodName, Methods, Result } from './api.ts';
import { compileQc } from './compile.ts';
import { DiscordPresence } from './discord.ts';
import { DISCORD_APP_ID } from './discordId.ts';
import { watchGames } from './gameWatch.ts';
import { GameTester } from './gameTest.ts';
import { findModels, GameFiles } from './gameFiles.ts';
import { SettingsStore } from './settings.ts';
import { detectGame } from './steam.ts';
import { Updates } from './updater.ts';

let window: BrowserWindow | null = null;
let settings: SettingsStore;
const files = new GameFiles();
let gameReady: Promise<GameStatus>;
let unsaved = false;
let tester: GameTester;
const discord = new DiscordPresence();
const updates = new Updates((state) => window?.webContents.send('update', state));
const COPY_MARK = 'css-model-viewer.txt';

const modelArg = (argv: string[]): string | null => argv.slice(1).find((a) => /\.mdl$/i.test(a) && !a.startsWith('--')) ?? null;

async function connectGame(dir: string): Promise<GameStatus> {
  try {
    await files.mountGame(dir);
    return { dir, connected: dir !== '', warnings: files.warnings };
  } catch (e) {
    await files.mountGame('');
    return { dir, connected: false, warnings: [e instanceof Error ? e.message : String(e)] };
  }
}

type Handlers = { [K in MethodName]: (...args: Parameters<Methods[K]>) => ReturnType<Methods[K]> | Promise<ReturnType<Methods[K]>> };

const handlers: Handlers = {
  // Version publique : l'activité est toujours affichée, même si un ancien réglage la coupait.
  setDiscord: (options) => discord.set({ ...options, ...(__PERSO__ ? {} : { enabled: true }), appId: DISCORD_APP_ID }),
  discordState: () => discord.state,
  updateState: () => updates.state,
  installUpdate() {
    if (unsaved) throw new ModelError('Modifications non enregistrées', 'Enregistrez d’abord votre travail.', 'La mise à jour s’installera ensuite, à la fermeture du logiciel.');
    setImmediate(() => updates.install());
  },
  gameMaps: () => GameTester.maps(settings.data.gameDir),
  startTest: (request) => tester.start(settings.data.gameDir, request),
  updateTest: (live) => tester.update(settings.data.gameDir, live),
  async start() {
    return { settings: settings.data, game: await gameReady, version: app.getVersion(), openFile: modelArg(process.argv) };
  },
  saveSettings(patch) {
    settings.save(patch);
    if (patch.folders) files.setUserRoots(patch.folders);
  },
  async chooseModel() {
    const r = await dialog.showOpenDialog(window!, { title: 'Ouvrir un modèle', buttonLabel: 'Ouvrir', properties: ['openFile'], filters: [{ name: 'Modèles Source (*.mdl)', extensions: ['mdl'] }] });
    return r.filePaths[0] ?? null;
  },
  async chooseFolder(title) {
    const r = await dialog.showOpenDialog(window!, { title, buttonLabel: 'Choisir ce dossier', properties: ['openDirectory'] });
    return r.filePaths[0] ?? null;
  },
  async setGameDir(dir) {
    const found = dir === null ? await detectGame() : GameFiles.normalizeGameDir(dir);
    if (!found) {
      throw dir === null
        ? new ModelError('Jeu non trouvé', 'Counter-Strike: Source n’a pas été trouvé dans vos bibliothèques Steam.', 'Sélectionnez son dossier vous-même s’il est installé ailleurs.')
        : new ModelError('Ce n’est pas le dossier du jeu', `${dir} ne contient pas Counter-Strike: Source.`, 'Choisissez le dossier « Counter-Strike Source », celui qui contient le sous-dossier « cstrike ».');
    }
    gameReady = connectGame(found);
    settings.save({ gameDir: found });
    return gameReady;
  },
  async drives() {
    const letters = Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(65 + i)}:\\`);
    const ok = await Promise.all(letters.map((d) => fs.access(d).then(() => true, () => false)));
    return letters.filter((_, i) => ok[i]);
  },
  async listFolder(dir) {
    let entries: Dirent[];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); }
    catch { throw new ModelError('Dossier inaccessible', `Impossible de lire ${dir}.`, 'Il a peut-être été supprimé, ou Windows en refuse l’accès.'); }
    const names = (f: (e: (typeof entries)[number]) => boolean): string[] => entries.filter(f).map((e) => path.join(dir, e.name)).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    const parent = path.dirname(dir);
    return { path: dir, parent: parent === dir ? '' : parent, folders: names((e) => e.isDirectory() && !e.name.startsWith('$')), models: names((e) => e.isFile() && /\.mdl$/i.test(e.name)) };
  },
  searchFolder: (dir) => findModels(dir, 20000),
  async gameModels() { await gameReady; return files.listModels(); },
  async searchTextures(query) { await gameReady; return files.searchTextures(query, 200); },
  async read(ref) { await gameReady; return files.read(ref); },
  sibling: (ref, name) => files.sibling(ref, name),
  resolve: (p, context) => files.resolve(p, context),
  reveal(ref) { shell.showItemInFolder(path.normalize(ref.kind === 'disk' ? ref.path : ref.archive)); },
  copyText(text) { clipboard.writeText(text); },
  async replaceText(file, data) {
    if (!/\.(txt|cfg|qci?)$/i.test(file)) throw new ModelError('Fichier refusé', `${file} n’est pas un fichier de configuration.`);
    // La première sauvegarde est conservée : c'est la version d'avant tous les exports.
    try { if (!(await fs.access(`${file}.bak`).then(() => true, () => false))) await fs.copyFile(file, `${file}.bak`); await fs.writeFile(file, data); }
    catch (e) { throw new ModelError('Mise à jour impossible', `Windows n’a pas pu modifier ${file}.`, e instanceof Error ? e.message : ''); }
  },
  async chooseQc() {
    const r = await dialog.showOpenDialog(window!, { title: 'Ouvrir un fichier QC', buttonLabel: 'Ouvrir', properties: ['openFile'], filters: [{ name: 'Sources de modèle (*.qc, *.qci)', extensions: ['qc', 'qci'] }] });
    return r.filePaths[0] ? files.read({ kind: 'disk', path: r.filePaths[0] }) : null;
  },
  compileQc: (file) => compileQc(settings.data.gameDir, file, app.getPath('temp')),
  async chooseText() {
    const r = await dialog.showOpenDialog(window!, { title: 'Choisir le fichier items.txt du Store', buttonLabel: 'Charger', properties: ['openFile'], filters: [{ name: 'Configuration du Store (*.txt, *.cfg)', extensions: ['txt', 'cfg'] }] });
    return r.filePaths[0] ? files.read({ kind: 'disk', path: r.filePaths[0] }) : null;
  },
  async chooseImage() {
    const r = await dialog.showOpenDialog(window!, { title: 'Choisir une image', buttonLabel: 'Utiliser cette image', properties: ['openFile'], filters: [{ name: 'Images et textures', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'tga', 'vtf'] }] });
    return r.filePaths[0] ? files.read({ kind: 'disk', path: r.filePaths[0] }) : null;
  },
  async writeCopy(place, name, copy) {
    if (!/^[a-z0-9_-]+$/.test(name)) throw new ModelError('Nom invalide', `« ${name} » ne peut pas servir de nom de dossier.`);
    const inGame = place === 'jeu', folder = inGame ? path.join(settings.data.gameDir, 'cstrike', 'custom') : place === 'documents' ? path.join(app.getPath('documents'), 'CSS Model Viewer') : (place as { folder: string }).folder;
    if (inGame && !settings.data.gameDir) throw new ModelError('Jeu non relié', 'Indiquez d’abord le dossier de Counter-Strike: Source dans les réglages.');
    let root = '';
    try {
      if (typeof place === 'string') await fs.mkdir(folder, { recursive: true });
      // Dans le jeu, l'ancienne version de cette copie part à la corbeille : sinon, c'est elle qui resterait affichée.
      if (inGame && (await fs.access(path.join(folder, name, COPY_MARK)).then(() => true, () => false))) await shell.trashItem(path.join(folder, name));
      for (let n = 1; !root; n++) {
        const dir = path.join(folder, n === 1 ? name : `${name}_${n}`);
        // La création échoue si le dossier existe : rien ne peut être écrasé.
        try { await fs.mkdir(dir); root = dir; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || n > 999) throw e; }
      }
      for (const f of copy) {
        const target = path.resolve(root, f.path);
        if (!target.startsWith(root + path.sep)) throw new Error(`Chemin refusé : ${f.path}`);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, f.data, { flag: 'wx' });
      }
      await fs.writeFile(path.join(root, COPY_MARK), 'Copie créée par CSS Model Viewer. Supprimez ce dossier pour revenir au modèle d’origine.\r\n');
      return root;
    } catch (e) {
      if (root) await fs.rm(root, { recursive: true, force: true });
      const code = (e as NodeJS.ErrnoException).code;
      throw new ModelError('Enregistrement impossible', code === 'ENOSPC' ? 'Le disque est plein.' : code === 'EACCES' || code === 'EPERM' ? `Windows refuse l’écriture dans ${folder}.` : code === 'ENOENT' ? `Le dossier ${folder} n’existe plus.` : String((e as Error).message), 'Choisissez un autre dossier.');
    }
  },
  setDirty(dirty) { unsaved = dirty; },
  async save(name, data) {
    const ext = path.extname(name).slice(1);
    const labels: Record<string, string> = { png: 'Image PNG', txt: 'Texte', json: 'Données JSON' };
    const r = await dialog.showSaveDialog(window!, { title: 'Enregistrer', defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: labels[ext] ?? ext, extensions: [ext] }] });
    if (!r.filePath) return null;
    await fs.writeFile(r.filePath, data);
    return r.filePath;
  },
};

function createWindow(): void {
  const saved = settings.data.view['window'] as { width?: number; height?: number; maximized?: boolean } | undefined;
  window = new BrowserWindow({
    width: Math.max(1000, saved?.width ?? 1440), height: Math.max(640, saved?.height ?? 900), minWidth: 1000, minHeight: 640,
    title: 'CSS Model Viewer', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#16181a', show: false,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#16181a', symbolColor: '#b9bdb8', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (saved?.maximized) window.maximize();
  const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
  window.webContents.on('will-navigate', (e, url) => { if (url !== page) e.preventDefault(); });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return;
    dialog.showErrorBox('L’affichage s’est arrêté', 'Le moteur d’affichage a rencontré un problème et va redémarrer. Si cela se reproduit, mettez à jour le pilote de votre carte graphique.');
    window?.reload();
  });
  window.once('ready-to-show', () => window?.show());
  window.on('close', (e) => {
    if (!window) return;
    if (unsaved && dialog.showMessageBoxSync(window, { type: 'warning', title: 'CSS Model Viewer', message: 'Quitter sans enregistrer ?', detail: 'Vos modifications seront perdues.', buttons: ['Quitter sans enregistrer', 'Continuer'], defaultId: 1, cancelId: 1, noLink: true }) === 1) { e.preventDefault(); return; }
    const { width, height } = window.getNormalBounds();
    try { settings.save({ view: { ...settings.data.view, window: { width, height, maximized: window.isMaximized() } } }); } catch { /* disque plein : on ferme quand même */ }
  });
  window.on('closed', () => { window = null; });
  void window.loadURL(page);
}

// Première ouverture de la version personnelle : elle reprend les réglages de l'ancienne version.
if (__PERSO__) {
  const own = path.join(app.getPath('userData'), 'reglages.json'), old = path.join(app.getPath('appData'), 'CSS Model Viewer', 'reglages.json');
  try { if (!existsSync(own) && existsSync(old)) { mkdirSync(path.dirname(own), { recursive: true }); copyFileSync(old, own); } } catch { /* réglages par défaut */ }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
    const file = modelArg(argv);
    if (file) window.webContents.send('open-file', file);
  });
  app.on('will-quit', () => discord.stop());
  watchGames(() => discord.bump(), () => discord.state === 'connected');
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
    settings = new SettingsStore(app.getPath('userData'));
    files.setUserRoots(settings.data.folders);
    tester = new GameTester(path.join(app.getPath('userData'), 'video-avant-essai.reg'), () => window?.webContents.send('test-end'));
    gameReady = (async () => {
      // Avant de lire le jeu : un essai interrompu a pu laisser son dossier.
      await tester.clean(settings.data.gameDir).catch(() => {});
      const dir = GameFiles.normalizeGameDir(settings.data.gameDir || '-') ?? (await detectGame());
      if (dir && dir !== settings.data.gameDir) settings.save({ gameDir: dir });
      return connectGame(dir);
    })();
    ipcMain.handle('api', async (event, method: MethodName, args: unknown[]): Promise<Result<unknown>> => {
      if (event.sender !== window?.webContents || !Object.hasOwn(handlers, method)) return { ok: false, error: { title: 'Appel refusé', message: String(method), hint: '' } };
      try {
        return { ok: true, value: await (handlers[method] as (...a: unknown[]) => unknown)(...args) };
      } catch (e) {
        if (e instanceof ModelError) return { ok: false, error: { title: e.title, message: e.message, hint: e.hint } };
        console.error(method, e);
        return { ok: false, error: { title: 'Erreur inattendue', message: e instanceof Error ? e.message : String(e), hint: '' } };
      }
    });
    createWindow();
    if (!__PERSO__ && app.isPackaged) updates.start();
  });
}
