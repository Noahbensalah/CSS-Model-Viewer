/** Panneau de gauche : modèles du jeu, dossiers Windows, favoris et historique. */
import { ArrowUp, Box, ChevronRight, Folder, FileText, FolderPlus, HardDrive, HardHat, User, Search, Star, X } from 'lucide';
import { refKey, refPath, type FileRef } from '../core/provider.ts';
import type { GameModel } from '../main/gameFiles.ts';
import type { SavedModel } from '../main/api.ts';
import type { StoreEntry } from '../editing/itemsFile.ts';
import type { AppContext } from './context.ts';
import { debounce, h, icon, int, matches, plural } from './dom.ts';
import { call } from './ipc.ts';

export type LibraryTab = 'jeu' | 'dossiers' | 'favoris' | 'recents' | 'store';
const TITLES: Record<LibraryTab, string> = { jeu: 'Modèles du jeu', dossiers: 'Dossiers', favoris: 'Favoris', recents: 'Récents', store: 'Mon Store' };
const MAX_RESULTS = 400;

export class LibraryPanel {
  readonly el = h('aside.library');
  tab: LibraryTab = 'jeu';
  private gameQuery = ''; private storeQuery = '';
  /** Chapeau actuellement posé. */
  worn = '';
  private readonly expanded = new Set<string>(['models']);
  private cwd = '';
  private ticket = 0;

  constructor(private readonly app: AppContext) {}

  show(tab: LibraryTab): void { this.tab = tab; this.render(); }

  render(): void {
    const mine = ++this.ticket, body = h('div.panel-body');
    this.el.replaceChildren(h('header.panel-head', null, h('h2', null, TITLES[this.tab])), body);
    if (this.tab === 'jeu') void this.game(body, mine);
    else if (this.tab === 'store') void this.store(body, mine);
    else if (this.tab === 'dossiers') void this.folders(body, mine);
    else this.saved(body, this.tab === 'favoris' ? this.app.settings.favorites : this.app.settings.recents);
  }

  /** Met à jour la ligne du modèle ouvert sans tout redessiner. */
  highlight(): void {
    const key = this.app.doc ? refKey(this.app.doc.model.ref) : '';
    this.el.querySelectorAll<HTMLElement>('[data-key]').forEach((r) => { if (r.dataset['key'] === key) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); });
    this.markWorn();
  }

  private row(ref: FileRef, name: string, detail: string, depth = 0, remove?: () => void): HTMLElement {
    const fav = this.app.isFavorite(ref);
    return h('div.item', { 'data-key': refKey(ref), style: `--depth:${depth}` },
      h('button.row', { title: refPath(ref), onclick: () => void this.app.open(ref) }, icon(Box, 15), h('span.path', null, name), detail && h('small', null, detail)),
      h('button.icon.star', { 'aria-pressed': String(fav), 'aria-label': fav ? 'Retirer des favoris' : 'Ajouter aux favoris', title: fav ? 'Retirer des favoris' : 'Ajouter aux favoris', onclick: () => this.app.toggleFavorite(ref) }, icon(Star, 14)),
      remove && h('button.icon', { 'aria-label': 'Retirer de l’historique', title: 'Retirer de l’historique', onclick: remove }, icon(X, 14)));
  }

  private saved(body: HTMLElement, list: SavedModel[]): void {
    const recents = this.tab === 'recents';
    if (!list.length) { body.append(h('p.empty', null, recents ? 'Les modèles que vous ouvrez apparaîtront ici.' : 'Cliquez sur l’étoile d’un modèle pour le retrouver ici.')); return; }
    body.append(h('div.list', null, list.map((m) => this.row(m.ref, m.name.split('/').pop()!, m.name.split('/').slice(0, -1).pop() ?? '', 0, recents ? () => { this.app.save({ recents: this.app.settings.recents.filter((r) => r !== m) }); this.render(); } : undefined))));
    this.highlight();
  }

  // ───────────── Jeu ─────────────

  private async game(body: HTMLElement, mine: number): Promise<void> {
    if (!this.app.game.connected) {
      body.append(h('div.empty', null, h('p', null, 'Reliez Counter-Strike: Source pour parcourir tous ses modèles et afficher leurs textures.'),
        h('button.primary', { onclick: async () => { const d = await call('chooseFolder', 'Dossier de Counter-Strike: Source'); if (d) await this.app.connectGame(d); } }, 'Choisir le dossier du jeu…'),
        h('button', { onclick: () => void this.app.connectGame(null) }, 'Détecter automatiquement')));
      return;
    }
    body.append(h('p.empty', null, 'Lecture des archives du jeu…'));
    let models: GameModel[];
    try { models = await this.app.gameModels(); } catch (e) { if (mine === this.ticket) body.replaceChildren(h('p.empty', null, e instanceof Error ? e.message : 'Lecture impossible.')); return; }
    if (mine !== this.ticket) return;
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${int(models.length)} modèles`, value: this.gameQuery, 'aria-label': 'Rechercher un modèle du jeu' }), list = h('div.list');
    const draw = (): void => {
      this.gameQuery = input.value.trim();
      if (this.gameQuery) {
        const found = models.filter((m) => matches(m.path, this.gameQuery));
        list.replaceChildren(h('p.count', null, plural(found.length, 'résultat')), ...found.slice(0, MAX_RESULTS).map((m) => this.row(m.ref, m.path.split('/').pop()!, m.path.split('/').slice(1, -1).join('/'))));
        if (found.length > MAX_RESULTS) list.append(h('p.empty', null, `Les ${MAX_RESULTS} premiers sont affichés. Précisez la recherche.`));
      } else list.replaceChildren(...this.tree(models, 'models', 0, draw));
      this.highlight();
    };
    input.addEventListener('input', debounce(120, draw));
    body.replaceChildren(h('div.search', null, icon(Search, 16), input), list);
    draw();
  }

  private tree(models: GameModel[], prefix: string, depth: number, redraw: () => void): HTMLElement[] {
    const folders = new Map<string, number>(), files: GameModel[] = [];
    for (const m of models) {
      if (!m.path.startsWith(`${prefix}/`)) continue;
      const rest = m.path.slice(prefix.length + 1), cut = rest.indexOf('/');
      if (cut < 0) files.push(m); else { const f = rest.slice(0, cut); folders.set(f, (folders.get(f) ?? 0) + 1); }
    }
    const out: HTMLElement[] = [];
    for (const [name, count] of [...folders].sort((a, b) => a[0].localeCompare(b[0]))) {
      const path = `${prefix}/${name}`, open = this.expanded.has(path);
      out.push(h('button.row.folder', { 'aria-expanded': String(open), style: `--depth:${depth}`, onclick: () => { if (open) this.expanded.delete(path); else this.expanded.add(path); redraw(); } }, icon(ChevronRight, 14), icon(Folder, 15), h('span.path', null, name), h('small', null, int(count))));
      if (open) out.push(...this.tree(models, path, depth + 1, redraw));
    }
    out.push(...files.map((m) => this.row(m.ref, m.path.split('/').pop()!, '', depth)));
    return out;
  }

  // ───────────── Store ─────────────

  private async store(body: HTMLElement, mine: number): Promise<void> {
    const { app } = this, { store } = app, choose = async (): Promise<void> => { try { if (await store.choose()) this.render(); } catch (e) { app.fail(e); } };
    if (store.path) try { await store.reload(); } catch (e) { if (mine !== this.ticket) return; store.entries = []; body.append(h('p.notice.avertissement', null, e instanceof Error ? e.message : 'Lecture impossible.')); }
    if (mine !== this.ticket) return;
    if (!store.entries.length) {
      body.append(h('div.empty', null, h('p', null, 'Chargez le fichier items.txt de votre serveur. Vos joueurs et vos chapeaux apparaîtront ici, et chaque chapeau se placera tout seul.'),
        h('button.primary', { onclick: () => void choose() }, icon(FileText, 16), 'Charger items.txt…'), h('small', null, 'Sur le serveur : addons/sourcemod/configs/store/items.txt')));
      return;
    }
    const players = store.entries.filter((e) => e.type === 'playerskin' && e.model), hats = store.entries.filter((e) => e.type === 'hat' && e.model);
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${plural(players.length + hats.length, 'objet')}`, value: this.storeQuery, 'aria-label': 'Rechercher un objet du Store' }), list = h('div.stack.tight');
    const row = (e: StoreEntry, node: typeof User, action: () => void): HTMLElement => h('button.row', { title: e.model, 'data-store': e.model.toLowerCase(), onclick: action }, icon(node, 15), h('span.path', null, e.name), h('small', null, e.category.split(' / ').pop() ?? ''));
    const draw = (): void => {
      this.storeQuery = input.value.trim();
      const keep = (e: StoreEntry): boolean => matches(`${e.name} ${e.category} ${e.model}`, this.storeQuery), p = players.filter(keep), c = hats.filter(keep);
      list.replaceChildren(h('h3', null, '1. Le joueur'), h('div.list', null, p.map((e) => row(e, User, () => void this.openPlayer(e))), !p.length && h('p.empty', null, 'Aucun joueur.')),
        h('h3', null, '2. Le chapeau'), h('div.list', null, c.map((e) => row(e, HardHat, () => void app.wear(e))), !c.length && h('p.empty', null, 'Aucun chapeau.')));
      this.markWorn();
    };
    input.addEventListener('input', debounce(120, draw));
    body.append(h('div.line', null, h('span.mono', { title: store.path }, store.name), h('button.quiet', { onclick: () => void choose() }, 'Changer…')), h('div.search', null, icon(Search, 16), input), list);
    draw();
  }
  private async openPlayer(e: StoreEntry): Promise<void> {
    const ref = await this.app.store.locate(e.model, { kind: 'disk', path: this.app.store.path });
    if (ref) await this.app.open(ref); else this.app.toast(`${e.model} n’est pas sur cet ordinateur`);
    this.markWorn();
  }
  /** Repère le joueur ouvert et le chapeau posé. */
  markWorn(): void {
    const open = this.app.doc ? this.app.doc.model.ref.path.replace(/\\/g, '/').toLowerCase() : '';
    this.el.querySelectorAll<HTMLElement>('[data-store]').forEach((r) => { const m = r.dataset['store']!; if (open.endsWith(m) || m === this.worn) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); });
  }

  // ───────────── Dossiers Windows ─────────────

  private async folders(body: HTMLElement, mine: number): Promise<void> {
    const go = (p: string): void => { this.cwd = p; this.render(); };
    const link = (p: string, name: string, drive = false): HTMLElement => h('button.row.folder', { title: p, onclick: () => go(p) }, icon(drive ? HardDrive : Folder, 15), h('span.path', null, name));
    if (!this.cwd) {
      const drives = await call('drives').catch(() => []);
      if (mine !== this.ticket) return;
      body.append(h('h3', null, 'Mes dossiers'), h('div.list', null, this.app.settings.folders.map((f) => link(f, f.split('\\').filter(Boolean).pop() ?? f)), !this.app.settings.folders.length && h('p.empty', null, 'Ajoutez les dossiers où vous rangez vos modèles.')),
        h('button', { onclick: () => void this.app.addFolder() }, icon(FolderPlus, 16), 'Ajouter un dossier'),
        h('h3', null, 'Cet ordinateur'), h('div.list', null, drives.map((d) => link(d, `Disque ${d.slice(0, 2)}`, true))));
      return;
    }
    const input = h('input', { type: 'search', placeholder: 'Rechercher dans ce dossier', 'aria-label': 'Rechercher dans ce dossier' }), list = h('div.list', null, h('p.empty', null, 'Lecture du dossier…'));
    const bar = h('div.crumb', null, h('button.icon', { 'aria-label': 'Dossier parent', title: 'Dossier parent', onclick: () => go(parent) }, icon(ArrowUp, 16)), h('span.mono', { title: this.cwd }, `\u200e${this.cwd}`),
      !this.app.settings.folders.includes(this.cwd) && h('button.icon', { 'aria-label': 'Ajouter à mes dossiers', title: 'Ajouter à mes dossiers', onclick: () => { this.app.save({ folders: [...this.app.settings.folders, this.cwd] }); this.app.toast('Dossier ajouté'); this.render(); } }, icon(FolderPlus, 16)));
    let parent = '';
    body.append(bar, h('div.search', null, icon(Search, 16), input), list);
    try {
      const l = await call('listFolder', this.cwd);
      if (mine !== this.ticket) return;
      parent = l.parent;
      const base = (p: string): string => p.split('\\').pop()!;
      const browse = (): void => { list.replaceChildren(...l.folders.map((f) => link(f, base(f))), ...l.models.map((m) => this.row({ kind: 'disk', path: m }, base(m), ''))); if (!list.children.length) list.append(h('p.empty', null, 'Ce dossier est vide.')); this.highlight(); };
      browse();
      let all: Promise<string[]> | null = null;
      input.addEventListener('input', debounce(200, () => {
        const q = input.value.trim();
        if (!q) { browse(); return; }
        if (!all) list.replaceChildren(h('p.empty', null, 'Recherche en cours…'));
        all ??= call('searchFolder', this.cwd);
        void all.then((files) => {
          if (mine !== this.ticket || input.value.trim() !== q) return;
          const found = files.filter((f) => matches(f.slice(this.cwd.length), q));
          list.replaceChildren(h('p.count', null, plural(found.length, 'résultat')), ...found.slice(0, MAX_RESULTS).map((f) => this.row({ kind: 'disk', path: f }, base(f), f.slice(this.cwd.length).split('\\').filter(Boolean).slice(0, -1).join('/'))));
          this.highlight();
        }, this.app.fail);
      }));
    } catch (e) {
      if (mine !== this.ticket) return;
      parent = this.cwd.replace(/[^\\]+\\?$/, '').replace(/(?<!:)\\$/, '');
      list.replaceChildren(h('p.empty', null, e instanceof Error ? e.message : 'Lecture impossible.'));
    }
  }
}
