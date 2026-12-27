/** Fichier items.txt choisi par l'utilisateur, partagé par l'onglet Store et l'atelier. */
import { ModelError } from '../core/errors.ts';
import { addAfter, bytesToRaw, editEntry, parseItems, rawToBytes, updateEntry, type StoreEntry } from '../editing/itemsFile.ts';
import type { Triple } from '../editing/attachments.ts';
import type { FileRef } from '../core/provider.ts';
import type { AppContext } from './context.ts';
import { call } from './ipc.ts';

export class StoreFile {
  path = ''; entries: StoreEntry[] = [];
  private raw = '';
  constructor(private readonly app: AppContext) { const p = app.settings.view['itemsPath']; if (typeof p === 'string') this.path = p; }
  get name(): string { return this.path.split(/[\\/]/).pop() ?? ''; }

  private read(path: string, data: Uint8Array): void {
    const raw = bytesToRaw(data), entries = parseItems(raw);
    if (!entries.length) throw new ModelError('Ce n’est pas un fichier du Store', `${path.split(/[\\/]/).pop()} ne contient aucun objet.`, 'Choisissez « addons/sourcemod/configs/store/items.txt ».');
    this.raw = raw; this.entries = entries;
    if (path !== this.path || this.app.settings.view['itemsPath'] !== path) { this.path = path; this.app.saveView({ itemsPath: path }); }
  }
  /** Relit le fichier, au cas où il aurait changé. */
  async reload(): Promise<void> { if (this.path) this.read(this.path, (await call('read', { kind: 'disk', path: this.path })).data); }
  async choose(): Promise<boolean> {
    const f = await call('chooseText');
    if (!f) return false;
    this.read(f.ref.path, f.data);
    return true;
  }
  forget(): void { this.path = ''; this.entries = []; this.raw = ''; this.app.saveView({ itemsPath: '' }); }

  /** Trouve le fichier d'un objet : d'abord parmi les versions exportées ici, puis dans le jeu. */
  async locate(model: string, context: FileRef): Promise<FileRef | null> {
    const key = model.replace(/\\/g, '/').toLowerCase(), own = this.exports[key];
    if (own) { const ref: FileRef = { kind: 'disk', path: own }; if (await call('read', ref).then(() => true, () => false)) return ref; }
    return (await call('resolve', key, context).catch(() => null))?.ref ?? null;
  }
  private get exports(): Record<string, string> { return (this.app.settings.view['exports'] as Record<string, string> | undefined) ?? {}; }
  remember(model: string, path: string): void { this.app.saveView({ exports: { ...this.exports, [model.toLowerCase()]: path } }); }

  // ───── Export : les changements sont préparés, puis écrits d'un coup.
  private draft = '';
  begin(): void { this.draft = this.raw; }
  replaceModel(entry: StoreEntry, model: string): void {
    // Sans « unique_id », le Store identifie les achats par le chemin du modèle : on garde l'ancien comme identifiant.
    this.draft = editEntry(this.draft, entry, { model, ...(entry.values.has('unique_id') ? {} : { unique_id: entry.model }) });
  }
  add(type: string, name: string, keys: [string, string][]): void {
    const sibling = parseItems(this.draft).filter((e) => e.type === type).at(-1);
    if (!sibling) throw new ModelError('Aucune catégorie pour cet objet', `${this.name} ne contient encore aucun objet de type « ${type} ».`, 'Ajoutez-en un premier à la main pour indiquer où les ranger.');
    this.draft = addAfter(this.draft, sibling, name, keys);
  }
  result(): Uint8Array { return rawToBytes(this.draft); }
  /** Remplace le fichier chargé, après en avoir gardé une sauvegarde. */
  async commit(): Promise<void> { const bytes = this.result(); await call('replaceText', this.path, bytes); this.read(this.path, bytes); }

  /** Enregistre la nouvelle place d'un objet ; l'utilisateur choisit où. Renvoie faux s'il annule. */
  async save(entry: StoreEntry, v: { position: Triple; angles: Triple; attachment: string }): Promise<boolean> {
    const bytes = rawToBytes(updateEntry(this.raw, entry, v)), path = await call('save', this.name || 'items.txt', bytes);
    if (!path) return false;
    this.read(path, bytes);
    return true;
  }
}
