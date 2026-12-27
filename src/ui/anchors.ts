/** Onglet « Ancrages » de l'atelier : pose d'un accessoire et réglage des points d'attache. */
import { ArrowUp, Copy, Crosshair, FolderOpen, Link, Library, Move, Plus, RotateCcw, Store, User, FileText, Rotate3d, Search, Target, Trash2, X } from 'lucide';
import { loadModel, type LoadedModel } from '../core/model.ts';
import { refName, type FileRef } from '../core/provider.ts';
import { composeMatrix, fromStore, IDENTITY, invert, matrixAngles, matrixPosition, multiply, qcLine, storeOffsets, type EditedAttachment, type Triple } from '../editing/attachments.ts';
import type { StoreEntry } from '../editing/itemsFile.ts';
import { storeBlock } from '../editing/storeConfig.ts';
import { Accessory } from '../render/accessory.ts';
import type { SurfaceHit } from '../render/viewer.ts';
import { MaterialLibrary, type MaterialEntry } from '../textures/materials.ts';
import type { AppContext, OpenDocument } from './context.ts';
import { quickOpen } from './dialogs.ts';
import { debounce, h, icon, int, matches, plural, section, select, slider, toggle } from './dom.ts';
import { call, provider } from './ipc.ts';

/** Accessoire en place, pour l'essai dans le jeu. */
export interface HatInfo { name: string; path: string; model: LoadedModel; materials: MaterialEntry[]; anchor: number; offset: number[]; }

type TargetKind = 'ancrage' | 'accessoire';

export class AnchorTools {
  /** Le prochain clic sur le modèle place l'élément sélectionné. */
  placing = false;
  private selected = -1; private query = '';
  private target: TargetKind = 'ancrage'; private mode: 'translate' | 'rotate' = 'translate'; private world = true; private snap = false;
  private source: { model: LoadedModel; materials: MaterialEntry[] } | null = null;
  /** Appelé quand l'accessoire ou son ancrage bouge. */
  onMoved: () => void = () => {};
  private accessory: Accessory | null = null; private accessoryPath = ''; /** Chemin exact du fichier, pour la configuration du serveur. */ private serverPath = ''; /** Objet d'items.txt en cours d'essai. */ private entry: StoreEntry | null = null; private missing = ''; private visible = true; private opacity = 1;
  private offset: number[] = [...IDENTITY];
  /** Le joueur modifié sera envoyé sur le serveur : les réglages du plugin partent alors du nouvel ancrage. */
  private sendsPlayer = true;
  private doc: OpenDocument | null = null; private active = false; private shownBefore = false;
  private refresh = (): void => {}; private drag = 0; private loading = 0;

  constructor(private readonly app: AppContext, private readonly redraw: () => void, private readonly silently: (f: () => void) => void) {
    app.viewer.onGizmo = (local, done) => { if (done) { this.drag++; this.redraw(); } else this.apply(local, `glisser-${this.drag}`); };
  }

  get hat(): HatInfo | null { return this.accessory && this.source ? { name: this.accessory.name, path: this.accessoryPath, ...this.source, anchor: this.selected, offset: this.offset } : null; }
  /** Choisit un ancrage cliqué dans la vue. */
  pick(index: number): void { this.selected = index; this.target = 'ancrage'; this.sync(); this.redraw(); }

  private get list(): EditedAttachment[] { return this.doc!.edit.attachments; }

  /** Affiche les poignées seulement quand l'onglet est ouvert. */
  setActive(on: boolean): void {
    const { viewer, doc } = this.app;
    if (doc !== this.doc) {
      const name = this.doc && this.selected >= 0 ? this.lastName : 'forward';
      this.doc = doc; this.placing = false;
      this.selected = doc ? Math.max(doc.edit.attachments.findIndex((a) => a.name.toLowerCase() === name.toLowerCase()), doc.edit.attachments.length ? 0 : -1) : -1;
      // Le chapeau du Store se replace tout seul sur le nouveau joueur.
      if (doc) this.follow();
    }
    if (on !== this.active) {
      this.active = on;
      // Les valeurs dépendent de la pose : on la fige.
      if (on && this.doc) { this.doc.player.playing = false; viewer.onFrame(); }
      if (on) { this.shownBefore = viewer.overlays.attachments; viewer.overlays.attachments = true; } else { viewer.overlays.attachments = this.shownBefore; this.placing = false; }
      viewer.updateHelpers();
    }
    this.sync();
  }
  private lastName = 'forward';
  private sync(): void {
    const { viewer } = this.app;
    if (this.doc && this.selected >= this.list.length) this.selected = this.list.length - 1;
    if (this.target === 'accessoire' && !this.accessory) this.target = 'ancrage';
    if (this.doc && this.selected >= 0) this.lastName = this.list[this.selected]!.name;
    viewer.setAnchor(this.doc ? this.selected : -1, this.offset);
    this.onMoved();
    viewer.setGizmo(this.active && this.selected >= 0 ? this.target : null, this.mode, this.world, this.snap);
  }

  /** Matrice réglée par les champs et les poignées : l'ancrage dans son os, ou l'accessoire dans l'ancrage. */
  private get local(): number[] { return this.target === 'ancrage' ? this.list[this.selected]!.local : this.offset; }
  private apply(local: number[], tag = ''): void {
    if (this.target === 'accessoire') { this.offset = local; this.sync(); }
    else this.silently(() => this.doc!.edit.setAttachment(this.selected, local, tag));
    this.refresh();
    this.onMoved();
  }
  private commit(local: number[]): void { this.apply(local); this.redraw(); }
  /** Repère dans lequel la matrice réglée est exprimée. */
  private get parent(): number[] {
    const a = this.list[this.selected]!, bone = this.app.viewer.boneMatrix(a.bone);
    return this.target === 'ancrage' ? bone : multiply(bone, a.local);
  }

  /** Renvoie vrai si le clic a servi à placer l'élément. */
  place(hit: SurfaceHit): boolean {
    if (!this.placing || this.selected < 0) return false;
    this.placing = false;
    const p = matrixPosition(multiply(invert(this.parent), composeMatrix(hit.point, [0, 0, 0]))), m = [...this.local];
    m[3] = p[0]; m[7] = p[1]; m[11] = p[2];
    this.commit(m);
    return true;
  }

  private async load(ref: FileRef): Promise<boolean> {
    const mine = ++this.loading;
    try {
      const model = await loadModel(provider, ref);
      if (!model.vvd) { this.app.toast('Ce fichier ne contient pas de forme à afficher'); return false; }
      const materials = await new MaterialLibrary(provider, ref).loadAll(model.mdl);
      if (mine !== this.loading) return false;
      this.accessory?.dispose();
      this.accessory = new Accessory(refName(ref), model, materials);
      this.accessoryPath = `models/${model.mdl.name.replace(/\\/g, '/').replace(/^models\//i, '').toLowerCase()}`;
      // Le nom interne d'un modèle renommé n'est pas celui du fichier, et un serveur Linux distingue les majuscules.
      const full = ref.path.replace(/\\/g, '/'), at = full.toLowerCase().lastIndexOf('/models/');
      this.serverPath = at >= 0 ? full.slice(at + 1) : /^models\//i.test(full) ? full : this.accessoryPath; this.entry = null; this.missing = '';
      this.source = { model, materials };
      this.offset = [...IDENTITY]; this.visible = true; this.opacity = 1;
      this.app.viewer.setAccessory(this.accessory);
      this.redraw();
      return true;
    } catch (e) { this.app.fail(e); return false; }
  }

  /** Charge un chapeau d'items.txt et le place comme le fera le serveur. */
  async wear(entry: StoreEntry): Promise<boolean> {
    if (!this.doc) return false;
    const ref = await this.app.store.locate(entry.model, this.doc.model.ref);
    if (!ref) { this.app.toast(`${entry.model} n’est pas sur cet ordinateur`); return false; }
    if (!(await this.load(ref))) return false;
    this.serverPath = entry.model; this.entry = entry;
    this.follow();
    this.redraw();
    return true;
  }
  /** Remet le chapeau à la place prévue par items.txt, sur l'ancrage demandé. */
  private follow(): void {
    const e = this.entry;
    if (!e || !this.doc) return;
    const index = this.list.findIndex((a) => a.name.toLowerCase() === e.attachment.toLowerCase());
    this.missing = index < 0 ? e.attachment : '';
    if (index >= 0) this.selected = index;
    this.target = 'accessoire'; this.sendsPlayer = true; this.offset = fromStore(e.position, e.angles);
    this.sync();
  }
  /** Le chapeau n'est plus là où items.txt le met. */
  private get moved(): boolean {
    const e = this.entry, now = this.list[this.selected];
    if (!e || !now) return false;
    const c = fromStore(e.position, e.angles);
    return now.name.toLowerCase() !== e.attachment.toLowerCase() || this.offset.some((v, i) => Math.abs(v - c[i]!) > 0.02);
  }
  /** Garde le chapeau en place et déplace l'ancrage : items.txt reste valable pour les autres joueurs. */
  private fixPlayer(quiet = false): void {
    const e = this.entry!, index = this.list.findIndex((a) => a.name.toLowerCase() === e.attachment.toLowerCase());
    if (index < 0) return;
    const { viewer } = this.app, chosen = this.list[this.selected]!, place = multiply(multiply(viewer.boneMatrix(chosen.bone), chosen.local), this.offset), server = fromStore(e.position, e.angles);
    this.selected = index; this.offset = server;
    this.doc!.edit.setAttachment(index, multiply(multiply(invert(viewer.boneMatrix(this.list[index]!.bone)), place), invert(server)), '');
    this.sync(); this.redraw();
    if (!quiet) this.app.toast('Joueur corrigé. Exportez-le vers items.txt pour l’envoyer sur le serveur');
  }
  /** Avant l'export : si le chapeau du Store a bougé, reporte le déplacement sur l'ancrage. Renvoie vrai si c'était le cas. */
  settle(): boolean { if (!this.moved || this.missing) return false; this.fixPlayer(true); return true; }
  /** Accessoire posé qui n'est pas encore dans items.txt. */
  looseHat(): { path: string; model: LoadedModel; materials: MaterialEntry[]; position: Triple; angles: Triple; attachment: string } | null {
    const now = this.list[this.selected];
    return this.accessory && this.source && !this.entry && now ? { path: this.accessoryPath, ...this.source, ...storeOffsets(this.offset), attachment: now.name } : null;
  }
  private async fixItems(): Promise<void> {
    const e = this.entry!, now = this.list[this.selected]!;
    try {
      if (!(await this.app.store.save(e, { ...storeOffsets(this.offset), attachment: now.name }))) return;
      this.entry = this.app.store.entries.find((x) => x.name === e.name && x.model === e.model && x.category === e.category) ?? null;
      this.redraw();
      this.app.toast(`${this.app.store.name} enregistré avec la nouvelle place`);
    } catch (err) { this.app.fail(err); }
  }

  render(body: HTMLElement): void {
    const { app } = this, { viewer } = app, doc = this.doc!, { bones } = doc.model.mdl, list = this.list, copy = (text: string, message: string): void => { void call('copyText', text); app.toast(message); };
    // ───── Accessoire
    const a = this.accessory;
    body.append(section('Accessoire', a
      ? [h('div.line', null, h('strong', null, a.name), h('small', null, plural(a.triangles, 'triangle')), h('button.icon', { title: 'Retirer l’accessoire', 'aria-label': 'Retirer l’accessoire', onclick: () => { a.dispose(); this.accessory = null; this.entry = null; viewer.setAccessory(null); this.redraw(); } }, icon(X))),
        toggle('Visible', this.visible, (on) => { this.visible = on; a.object.visible = on; viewer.invalidate(); }),
        slider('Opacité', { min: 0.1, max: 1, step: 0.05, value: this.opacity, format: (v) => `${Math.round(v * 100)} %`, oninput: (v) => { this.opacity = v; a.setOpacity(v); viewer.invalidate(); } })]
      : h('p.hint', null, 'Ajoutez un chapeau, un masque ou tout autre modèle pour voir où il se placera.'),
    h('div.actions', null, h('button', { onclick: async () => { const path = await call('chooseModel'); if (path) await this.load({ kind: 'disk', path }); } }, icon(FolderOpen, 16), a ? 'Autre fichier…' : 'Ouvrir un fichier…'),
      h('button', { onclick: () => app.showStore() }, icon(Store, 16), 'De mon Store…'),
      h('button', { onclick: () => quickOpen(app, 'Choisir un accessoire', (ref) => void this.load(ref)) }, icon(Library, 16), 'Du jeu…'))));

    if (this.entry) {
      const e = this.entry, shift = this.moved;
      body.append(h('div.notice', { class: this.missing || shift ? 'avertissement' : '' }, icon(Store, 16), h('div', null, h('strong', null, `${e.name}, selon ${app.store.name}`),
        this.missing ? h('p', null, `Ce joueur n’a pas l’ancrage « ${this.missing} » : ce chapeau ne s’affichera pas sur le serveur.`)
          : shift ? h('p', null, 'Vous avez déplacé le chapeau. Que faut-il corriger ?') : h('p', null, 'Le chapeau est exactement là où il sera sur le serveur. Déplacez-le s’il est mal placé.'),
        this.missing && list.length > 0 && h('div.actions', null, h('button', { onclick: () => { const from = list.find((x) => x.name === 'forward') ?? list[0]!, name = this.missing; doc.edit.addAttachment({ name, bone: from.bone, local: [...from.local], source: -1 }); this.follow(); this.redraw(); } }, icon(Plus, 16), `Ajouter « ${this.missing} »`)),
        !this.missing && shift && h('div.actions', null, h('button.primary', { title: 'Déplace l’ancrage de ce joueur. Tous ses chapeaux sont corrigés, les autres joueurs ne changent pas', onclick: () => this.fixPlayer() }, icon(User, 16), 'Ce joueur'),
          h('button', { title: 'Change la position de ce chapeau pour tous les joueurs', onclick: () => void this.fixItems() }, icon(FileText, 16), 'Ce chapeau, dans items.txt…'), h('button.quiet', { onclick: () => { this.follow(); this.redraw(); } }, 'Annuler')))));
    }

    // ───── Liste
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${plural(list.length, 'ancrage')}`, value: this.query, 'aria-label': 'Rechercher un ancrage' }), rows = h('div.list.sequences.anchors');
    const draw = (): void => {
      this.query = input.value.trim();
      rows.replaceChildren(...list.map((x, i) => ({ x, i })).filter(({ x }) => matches(`${x.name} ${bones[x.bone]?.name ?? ''}`, this.query)).map(({ x, i }) => h('button.row', { 'aria-current': i === this.selected ? 'true' : null, title: `Os : ${bones[x.bone]?.name}`, onclick: () => { this.selected = i; this.sync(); this.redraw(); } }, h('span.path', null, x.name), h('small', null, doc.edit.attachmentStatus(i) || (bones[x.bone]?.name ?? '').replace(/^ValveBiped\.(Bip01_)?/i, '')))));
      if (!rows.children.length) rows.append(h('p.empty', null, list.length ? 'Aucun ancrage ne porte ce nom.' : 'Ce modèle n’a pas d’ancrage. Ajoutez-en un ci-dessous.'));
    };
    input.addEventListener('input', debounce(120, draw)); draw();
    const name = h('input.text', { placeholder: 'Nom, par exemple : hat', maxLength: 40, spellcheck: false, 'aria-label': 'Nom du nouvel ancrage' });
    let bone = Math.max(0, bones.findIndex((b) => /head/i.test(b.name)));
    body.append(section('Ancrages', h('div.search', null, icon(Search, 16), input), rows, h('details', null, h('summary', null, 'Ajouter un ancrage'), h('div.stack.tight', null, name, select('Os', bones.map((b, i) => [i, b.name]), bone, (v) => { bone = v; }),
      h('div.actions', null, h('button', { onclick: () => {
        const n = name.value.trim();
        if (!/^[\w.\- ]+$/.test(n)) { app.toast('Donnez un nom sans accent ni symbole'); return; }
        if (list.some((x) => x.name.toLowerCase() === n.toLowerCase())) { app.toast('Un ancrage porte déjà ce nom'); return; }
        this.selected = list.length; this.target = 'ancrage';
        // Orienté comme le modèle, pour que l'accessoire apparaisse droit.
        const world = viewer.boneMatrix(bone);
        doc.edit.addAttachment({ name: n, bone, local: multiply(invert(world), composeMatrix(matrixPosition(world), [0, 0, 0])), source: -1 });
      } }, icon(Plus, 16), 'Ajouter'))))));
    rows.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    if (this.selected < 0) return;

    // ───── Réglage
    const x = list[this.selected]!, boneName = bones[x.bone]?.name ?? '';
    const press = (on: boolean, i: typeof Move, label: string, title: string, f: () => void): HTMLElement => h('button', { 'aria-pressed': String(on), title, onclick: () => { f(); this.sync(); this.redraw(); } }, icon(i, 16), label);
    const fields = (labels: string[], step: number, set: (v: Triple) => void): { el: HTMLElement; inputs: HTMLInputElement[] } => {
      const inputs = labels.map((l) => h('input.text', { type: 'number', step, 'aria-label': l }));
      for (const i of inputs) i.addEventListener('input', () => { if (inputs.every((n) => n.value !== '' && Number.isFinite(Number(n.value)))) set(inputs.map((n) => Number(n.value)) as Triple); });
      return { el: h('div.triple', null, inputs.map((n, k) => h('label', null, h('span', null, labels[k]!), n))), inputs };
    };
    const p = fields(['X', 'Y', 'Z'], 0.25, (v) => this.apply(composeMatrix(v, matrixAngles(this.local)), 'champ')), r = fields(['Rx', 'Ry', 'Rz'], 1, (v) => this.apply(composeMatrix(matrixPosition(this.local), v), 'champ'));
    const qc = h('pre'), storeText = h('pre'), text = { store: '' };
    // Ancrage de référence côté serveur : le nouveau si la copie du joueur est envoyée, sinon celui d'origine.
    const shift = (): number[] => { const now = this.list[this.selected]!, from = doc.edit.originalAttachment(this.selected); return !this.sendsPlayer && from && from !== now ? multiply(invert(from.local), now.local) : [...IDENTITY]; };
    const storeSet = (): void => { const v = [...sp.inputs, ...sa.inputs].map((n) => Number(n.value)); this.offset = multiply(invert(shift()), fromStore(v.slice(0, 3) as Triple, v.slice(3) as Triple)); this.sync(); this.refresh(); };
    const sp = fields(['X', 'Y', 'Z'], 0.25, storeSet), sa = fields(['P', 'Y', 'R'], 1, storeSet);
    this.refresh = () => {
      const m = this.local, pos = matrixPosition(m), ang = matrixAngles(m);
      p.inputs.forEach((n, k) => { if (document.activeElement !== n) n.value = String(Number(pos[k]!.toFixed(3))); });
      if (!r.inputs.includes(document.activeElement as HTMLInputElement)) r.inputs.forEach((n, k) => { n.value = String(Number(ang[k]!.toFixed(2))); });
      const now = this.list[this.selected];
      if (!now) return;
      const restore = body.querySelector<HTMLButtonElement>('.restore');
      if (restore) restore.disabled = this.target === 'accessoire' ? this.offset.every((v, i) => v === IDENTITY[i]) : !doc.edit.attachmentStatus(this.selected);
      qc.textContent = qcLine(now, boneName);
      const o = storeOffsets(multiply(shift(), this.offset)), own = [...sp.inputs, ...sa.inputs].includes(document.activeElement as HTMLInputElement);
      if (!own) { sp.inputs.forEach((n, k) => { n.value = String(Number(o.position[k]!.toFixed(2))); }); sa.inputs.forEach((n, k) => { n.value = String(Number(o.angles[k]!.toFixed(2))); }); }
      text.store = storeBlock({ model: this.serverPath, ...o, attachment: now.name });
      storeText.textContent = text.store;
    };
    this.refresh();
    const status = doc.edit.attachmentStatus(this.selected), moving = this.target === 'accessoire';
    body.append(section(x.name, h('p.hint', null, `Accroché à l’os ${boneName}`),
      a && h('div.segmented.wide', { role: 'group', 'aria-label': 'Élément à déplacer' }, ([['ancrage', 'L’ancrage'], ['accessoire', 'L’accessoire seul']] as const).map(([k, l]) => h('button', { 'aria-pressed': String(this.target === k), onclick: () => { this.target = k; this.sync(); this.redraw(); } }, l))),
      h('div.actions', null, press(this.mode === 'translate', Move, 'Déplacer', 'Glissez les flèches dans la vue 3D', () => { this.mode = 'translate'; }), press(this.mode === 'rotate', Rotate3d, 'Tourner', 'Glissez les cercles dans la vue 3D', () => { this.mode = 'rotate'; }),
        h('button', { title: 'Rapprocher la vue', onclick: () => viewer.focusAnchor() }, icon(Crosshair, 16), 'Voir de près')),
      toggle('Suivre les axes du modèle', this.world, (on) => { this.world = on; this.sync(); }, 'Sinon, les flèches suivent l’orientation de l’élément'),
      toggle('Avancer par crans', this.snap, (on) => { this.snap = on; this.sync(); }, '0,5 unité ou 5 degrés à la fois'),
      h('h4', null, moving ? 'Position dans l’ancrage' : 'Position dans l’os'), p.el, h('h4', null, 'Rotation, en degrés'), r.el,
      h('div.actions', null,
        h('button', { title: 'Aligne l’élément avec le modèle : droit, tourné vers l’avant', onclick: () => { const at = matrixPosition(multiply(this.parent, this.local)); this.commit(multiply(invert(this.parent), composeMatrix(at, [0, 0, 0]))); } }, icon(ArrowUp, 16), 'Redresser'),
        h('button', { 'aria-pressed': String(this.placing), title: 'Cliquez ensuite sur le modèle', onclick: () => { this.placing = !this.placing; this.redraw(); } }, icon(Target, 16), this.placing ? 'Cliquez sur le modèle…' : 'Poser sur la surface'),
        !moving && x.source < 0
          ? h('button', { onclick: () => doc.edit.removeAttachment(this.selected) }, icon(Trash2, 16), 'Supprimer')
          : h('button.restore', { disabled: moving ? this.offset.every((v, i) => v === IDENTITY[i]) : !status, onclick: () => { if (moving) this.commit([...IDENTITY]); else doc.edit.resetAttachment(this.selected); } }, icon(RotateCcw, 16), 'Rétablir'))));

    // ───── Résultats
    const edited = list.filter((_, i) => doc.edit.attachmentStatus(i));
    body.append(section('Ligne QC', h('p.hint', null, 'Inutile si vous enregistrez une copie : l’ancrage y est déjà. Elle sert à recompiler le modèle vous-même.'), qc,
      h('div.actions', null, h('button', { onclick: () => copy(qc.textContent!, 'Ligne QC copiée') }, icon(Copy, 16), 'Copier la ligne'),
        edited.length > 1 && h('button', { onclick: () => copy(edited.map((e) => qcLine(e, bones[e.bone]?.name ?? '')).join('\r\n'), 'Lignes QC copiées') }, icon(Copy, 16), `Copier les ${int(edited.length)} modifiées`))));
    if (a && !this.entry) body.append(section('Plugin Store (SourceMod)', h('p.hint', null, 'Le serveur doit avoir exactement ces valeurs. Le plugin les ajoute à l’ancrage : si elles diffèrent, le chapeau flotte.'),
      x.source >= 0 && status && toggle('J’envoie aussi le joueur modifié', this.sendsPlayer, (on) => { this.sendsPlayer = on; this.refresh(); }, 'Désactivez si le serveur garde le joueur d’origine'),
      h('h4', null, 'position'), sp.el, h('h4', null, 'angles'), sa.el, storeText,
      h('p.hint', null, 'À placer dans la catégorie des chapeaux de « configs/store/items.txt ». Changez le nom et le prix si besoin.'),
      h('div.actions', null, h('button', { onclick: () => { this.refresh(); copy(text.store.replace(/\n/g, '\r\n'), 'Bloc copié. Collez-le dans items.txt'); } }, icon(Link, 16), 'Copier le bloc')
      )));
  }
}
