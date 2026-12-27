/** Atelier de modification : forme, textures, animations et enregistrement d'une copie. */
import { ArrowUpFromLine, ArrowDownToLine, Check, ChevronRight, Gamepad2, CircleDotDashed, FolderOpen, Hand, Image as ImageIcon, Redo2, RotateCcw, Save, Search, Store, Undo2, Waves, ZoomIn, type IconNode } from 'lucide';
import { vmtFlag } from '../core/vmt.ts';
import { refName } from '../core/provider.ts';
import { editableVmt, readVmt, setVmtParam } from '../editing/materialEdit.ts';
import type { Brush } from '../editing/sculpt.ts';
import { NEUTRAL, type Adjust } from '../editing/state.ts';
import type { AppContext } from './context.ts';
import { modal, textureDialog, textureSearchDialog } from './dialogs.ts';
import { dec, h, icon, matches, debounce, plural, section, slider, toggle } from './dom.ts';
import { AnchorTools } from './anchors.ts';
import { QcPanel } from './qcPanel.ts';
import { importImage } from './images.ts';
import { call } from './ipc.ts';

type Tab = 'forme' | 'ancrages' | 'textures' | 'animations' | 'qc';
const TABS: [Tab, string][] = [['forme', 'Forme'], ['textures', 'Textures'], ['ancrages', 'Ancrages'], ['animations', 'Animations'], ['qc', 'QC']];
const BRUSHES: [Brush, string, IconNode, string][] = [
  ['tirer', 'Tirer', ArrowUpFromLine, 'Fait ressortir la surface vers vous'], ['creuser', 'Creuser', ArrowDownToLine, 'Enfonce la surface'], ['gonfler', 'Gonfler', CircleDotDashed, 'Épaissit dans toutes les directions'],
  ['lisser', 'Lisser', Waves, 'Adoucit les reliefs'], ['deplacer', 'Déplacer', Hand, 'Attrape une zone et la fait glisser'],
];
const OPTIONS: [string, string, string][] = [
  ['$no_draw', 'Masquer cette partie', 'La surface n’est plus dessinée'], ['$translucent', 'Transparence progressive', 'Utilise le canal alpha de l’image, comme pour du verre'], ['$alphatest', 'Découpe nette', 'Les zones transparentes de l’image sont retirées, comme pour un grillage'],
  ['$nocull', 'Visible des deux côtés', 'Affiche aussi l’envers de la surface'], ['$selfillum', 'Lumineux', 'Les zones claires du canal alpha brillent dans le noir'],
];
const pct = (v: number): string => `${Math.round(v * 100)} %`;

export class Editor {
  readonly el = h('div.editor', { hidden: true });
  active = false; sculpting = false;
  get currentTab(): Tab { return this.tab; }
  private tab: Tab = 'forme'; private openMaterial = 0; private query = '';
  private readonly body = h('div.panel-body');
  private readonly tabs: HTMLElement; private readonly undo: HTMLButtonElement; private readonly redo: HTMLButtonElement; private readonly saveButton: HTMLButtonElement; private readonly status = h('small');
  private quiet = false; readonly anchors: AnchorTools; onPending: () => void = () => {}; readonly qc: QcPanel; private readonly testButton = h('button', { title: 'Lancer une partie locale avec ce modèle', onclick: () => this.onTest() }, icon(Gamepad2, 16), 'Tester dans le jeu');
  onTest: () => void = () => {}; onExport: () => void = () => {};
  private readonly exportButton = h('button.primary', { title: 'Créer les fichiers du serveur et mettre items.txt à jour', onclick: () => this.onExport() }, icon(Store, 16), 'Exporter vers items.txt');

  constructor(private readonly app: AppContext, private readonly activated: () => void, private readonly canvas: HTMLCanvasElement) {
    this.tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([id, label]) => h('button', { role: 'tab', 'data-tab': id, onclick: () => { this.tab = id; if (id !== 'forme') this.setSculpting(false); this.body.scrollTop = 0; this.render(); this.activated(); } }, label)));
    this.undo = h('button.icon', { title: 'Annuler (Ctrl + Z)', 'aria-label': 'Annuler', onclick: () => app.doc?.edit.undo() }, icon(Undo2));
    this.redo = h('button.icon', { title: 'Rétablir (Ctrl + Y)', 'aria-label': 'Rétablir', onclick: () => app.doc?.edit.redo() }, icon(Redo2));
    this.saveButton = h('button', { title: 'Enregistrer une copie (Ctrl + S)', onclick: () => void this.save() }, icon(Save, 16), 'Enregistrer une copie…');
    this.el.append(h('div.editor-head', null, h('div', null, h('h2', null, 'Modifier'), this.status), this.undo, this.redo, h('button', { onclick: () => this.setActive(false) }, icon(Check, 16), 'Terminer')), this.tabs, this.body, h('div.editor-foot', null, this.testButton, this.exportButton, this.saveButton));
    this.qc = new QcPanel(app, () => this.render(), () => this.onPending());
    this.anchors = new AnchorTools(app, () => this.render(), (f) => this.silently(f));
    this.bindCanvas();
  }

  setActive(on: boolean): void {
    this.active = on && this.app.doc !== null;
    this.el.hidden = !this.active;
    if (!this.active) this.setSculpting(false);
    this.anchors.setActive(this.active && this.tab === 'ancrages');
    this.activated(); this.render();
  }

  /** Ouvre l'atelier directement sur un onglet. */
  openTab(tab: Tab, material = -1): void { this.tab = tab; if (material >= 0) this.openMaterial = material; if (tab !== 'forme') this.setSculpting(false); this.body.scrollTop = 0; this.setActive(true); }

  /** Un point d'ancrage a été cliqué dans la vue 3D. */
  pickAnchor(index: number): void { if (!this.active || this.tab !== 'ancrages') this.openTab('ancrages'); this.anchors.pick(index); }

  /** Appelé après chaque modification, annulation ou rétablissement. */
  changed(): void { if (this.quiet) this.refreshHead(); else this.render(); }
  /** Modifie sans reconstruire le panneau, pour ne pas interrompre le curseur en cours de glissement. */
  private silently(f: () => void): void { this.quiet = true; try { f(); } finally { this.quiet = false; } }

  private refreshHead(): void {
    const e = this.app.doc?.edit;
    this.undo.disabled = !e?.canUndo; this.redo.disabled = !e?.canRedo;
    this.status.textContent = e?.dirty ? 'Non enregistré' : 'Originaux intacts';
    this.status.classList.toggle('pending', !!e?.dirty);
  }

  render(): void {
    this.anchors.setActive(this.active && this.tab === 'ancrages');
    // Les lignes QC sont longues : le panneau s'élargit pour cet onglet.
    this.el.closest('.shell')?.classList.toggle('wide-editor', this.active && this.tab === 'qc');
    if (!this.active || !this.app.doc) return;
    const top = this.body.scrollTop;
    this.refreshHead();
    this.tabs.querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset['tab'] === this.tab)));
    this.body.replaceChildren();
    if (this.tab === 'forme') this.shape(); else if (this.tab === 'textures') this.textures(); else if (this.tab === 'ancrages') this.anchors.render(this.body); else if (this.tab === 'qc') this.qc.render(this.body); else this.animations();
    this.body.scrollTop = top;
  }

  // ───────────── Forme ─────────────

  private shape(): void {
    const { edit } = this.app.doc!, { viewer } = this.app;
    const size = h('p.hint'), measure = (): void => { const [x, y, z] = viewer.dimensions(); size.textContent = `${dec(x)} × ${dec(y)} × ${dec(z)} unités, soit ${dec(z * 2.54)} cm de haut`; };
    measure();
    this.body.append(section('Taille', edit.scaleBlocker
      ? h('p.hint', null, edit.scaleBlocker, ' La sculpture et les textures restent modifiables.')
      : [slider('Échelle', { min: 0.1, max: 4, step: 0.05, value: edit.state.scale, format: pct, oninput: (v) => { this.silently(() => edit.setScale(v)); measure(); } }), size,
        h('div.actions', null, [0.5, 1, 1.5, 2].map((v) => h('button', { 'aria-pressed': String(edit.state.scale === v), onclick: () => edit.setScale(v) }, pct(v))))]));
    if (!edit.canSculpt) return;
    const b = edit.brush;
    this.body.append(section('Sculpture',
      toggle('Sculpter à la souris', this.sculpting, (on) => { this.setSculpting(on); this.render(); this.activated(); }),
      this.sculpting
        ? [h('div.brushes', { role: 'group', 'aria-label': 'Pinceau' }, BRUSHES.map(([k, label, i, hint]) => h('button', { title: hint, 'aria-pressed': String(b.kind === k), onclick: () => { b.kind = k; this.render(); this.activated(); } }, icon(i), label))),
          h('p.hint', null, `${BRUSHES.find((x) => x[0] === b.kind)![3]}. Maintenez le clic gauche sur le modèle ; à côté du modèle, il fait tourner la vue.`),
          slider('Taille du pinceau', { min: 0.01, max: 0.5, step: 0.01, value: b.size, format: pct, oninput: (v) => { b.size = v; } }),
          b.kind !== 'deplacer' && slider('Force', { min: 0.05, max: 1, step: 0.05, value: b.strength, format: pct, oninput: (v) => { b.strength = v; } })]
        : h('p.hint', null, 'Poussez, creusez ou lissez la surface directement sur le modèle.'),
      h('div.actions', null, h('button', { disabled: !edit.state.positions, onclick: () => edit.resetShape() }, icon(RotateCcw, 16), 'Rétablir la forme d’origine'))));
    this.body.append(h('p.hint', null, 'La sculpture déplace les points existants. Pour ajouter des pièces ou des os, il faut un logiciel 3D comme Blender, puis recompiler le modèle avec studiomdl, fourni avec le jeu.'));
  }

  setSculpting(on: boolean): void {
    if (on === this.sculpting) return;
    this.sculpting = on;
    this.canvas.classList.toggle('sculpting', on);
    this.app.viewer.showBrush(null, 1);
    if (on && this.app.doc) { this.app.doc.player.playing = false; this.app.viewer.onFrame(); }
  }

  private bindCanvas(): void {
    const { canvas, app } = this;
    let x = 0, y = 0, id = -1, last = 0;
    const tick = (now: number): void => {
      if (id < 0 || !app.doc) return;
      app.doc.edit.continueStroke(x, y, Math.min(0.05, (now - last) / 1000)); last = now;
      requestAnimationFrame(tick);
    };
    const end = (): void => { if (id < 0) return; id = -1; app.doc?.edit.endStroke(); };
    // En phase de capture : le pinceau passe avant la rotation de la caméra.
    canvas.parentElement!.addEventListener('pointerdown', (e) => {
      if (this.anchors.placing && e.target === canvas && e.button === 0) { const hit = app.viewer.pick(e.clientX, e.clientY); if (hit && this.anchors.place(hit)) { e.stopPropagation(); e.preventDefault(); } return; }
      if (!this.sculpting || e.target !== canvas || e.button !== 0 || !app.doc || id >= 0) return;
      const hit = app.viewer.pick(e.clientX, e.clientY);
      if (!hit) return;
      e.stopPropagation(); e.preventDefault(); canvas.focus();
      app.doc.player.playing = false; app.viewer.onFrame();
      canvas.setPointerCapture(e.pointerId);
      id = e.pointerId; x = e.clientX; y = e.clientY; last = performance.now() - 16;
      app.doc.edit.beginStroke(hit);
      requestAnimationFrame(tick);
    }, true);
    canvas.addEventListener('pointermove', (e) => {
      if (!this.sculpting || !app.doc) return;
      x = e.clientX; y = e.clientY;
      if (id < 0) app.viewer.showBrush(e.buttons ? null : app.viewer.pick(x, y), app.doc.edit.radius);
    });
    canvas.addEventListener('pointerup', end); canvas.addEventListener('lostpointercapture', end);
    canvas.addEventListener('pointerleave', () => { if (this.sculpting && id < 0) app.viewer.showBrush(null, 1); });
  }

  // ───────────── Textures ─────────────

  private textures(): void {
    const { app } = this, { materials, edit } = app.doc!;
    if (!materials) { this.body.append(h('p.empty', null, 'Chargement des textures…')); return; }
    if (!materials.length) { this.body.append(h('p.empty', null, 'Ce modèle n’a pas de matériau.')); return; }
    this.body.append(h('div.materials', null, materials.map((m) => {
      const open = this.openMaterial === m.index, thumb = h('canvas.thumb', { width: 96, height: 96 });
      app.viewer.paintMaterial(m.index, thumb);
      const head = h('button.material-head', { 'aria-expanded': String(open), onclick: () => { this.openMaterial = open ? -1 : m.index; this.render(); } }, thumb, h('span', null, h('strong', null, m.name.split('/').pop()!), h('small', null, edit.state.materials.has(m.index) ? 'Modifié' : 'D’origine')), icon(ChevronRight, 16));
      return h('article.material', null, head, open && this.materialTools(m.index, () => { app.viewer.paintMaterial(m.index, thumb); const on = edit.state.materials.has(m.index); head.querySelector('small')!.textContent = on ? 'Modifié' : 'D’origine'; head.parentElement!.querySelector<HTMLButtonElement>('.restore')!.disabled = !on; }));
    })));
  }

  private materialTools(index: number, repaint: () => void): HTMLElement {
    const { app } = this, { edit, materials } = app.doc!, original = edit.original(index), e = edit.material(index), entry = materials![index]!;
    const base = entry.textures.find((t) => t.param === '$basetexture')?.texture, repaintSoon = debounce(420, repaint);
    const adjust = (patch: Partial<Adjust>): void => { this.silently(() => edit.setMaterial(index, { adjust: { ...edit.material(index).adjust, ...patch } }, 'adjust')); repaint(); repaintSoon(); };
    const text = e.vmt ?? editableVmt(original), vmt = readVmt(text), area = h('textarea.code', { spellcheck: false, rows: 10, 'aria-label': 'Texte du matériau' });
    area.value = text;
    const canColor = !!base?.data;
    return h('div.material-body', null,
      h('div.actions', null,
        h('button', { title: 'Utiliser une image de votre ordinateur (PNG, JPG, TGA, VTF…)', onclick: () => void this.replaceImage(index) }, icon(ImageIcon, 16), 'Remplacer…'),
        h('button', { title: 'Utiliser une texture du jeu', onclick: () => textureSearchDialog(app, '', index, () => this.render()) }, icon(Search, 16), 'Du jeu…'),
        base?.data && h('button', { title: 'Agrandir l’image ou l’enregistrer en PNG pour la retoucher ailleurs', onclick: () => textureDialog(app, base) }, icon(ZoomIn, 16), 'Voir')),
      canColor && [h('label.color', null, h('span', null, 'Teinte'), h('input', { type: 'color', value: e.adjust.tint, oninput: (ev: Event) => adjust({ tint: (ev.target as HTMLInputElement).value }) })),
        slider('Luminosité', { min: 0, max: 2, step: 0.02, value: e.adjust.brightness, format: pct, oninput: (v) => adjust({ brightness: v }) }),
        slider('Contraste', { min: 0, max: 2, step: 0.02, value: e.adjust.contrast, format: pct, oninput: (v) => adjust({ contrast: v }) }),
        slider('Saturation', { min: 0, max: 2, step: 0.02, value: e.adjust.saturation, format: pct, oninput: (v) => adjust({ saturation: v }) })],
      vmt && OPTIONS.map(([k, label, hint]) => toggle(label, vmtFlag(vmt, k), (on) => edit.setMaterial(index, { vmt: setVmtParam(text, k, on ? '1' : '0') }), hint)),
      h('details', null, h('summary', null, 'Texte du matériau (avancé)'), area, h('div.actions', null, h('button', { onclick: () => {
        if (!readVmt(area.value)) { app.toast('Ce texte n’est pas un matériau valide'); return; }
        edit.setMaterial(index, { vmt: area.value });
      } }, 'Appliquer le texte'))),
      h('div.actions', null, h('button.restore', { disabled: !edit.state.materials.has(index), onclick: () => edit.setMaterial(index, { vmt: null, image: null, adjust: NEUTRAL }) }, icon(RotateCcw, 16), 'Rétablir ce matériau')));
  }

  private async replaceImage(index: number): Promise<void> {
    const { app } = this, doc = app.doc!;
    try {
      const file = await call('chooseImage');
      if (!file) return;
      const r = await importImage(file.data, refName(file.ref), doc.edit.original(index).textures.find((t) => t.param === '$basetexture')?.texture.data ?? null);
      if (app.doc !== doc) return;
      doc.edit.setMaterial(index, { image: r.vtf });
      app.toast(r.keptAlpha ? 'Image remplacée, masque d’origine conservé' : 'Image remplacée');
    } catch (e) { app.fail(e); }
  }

  // ───────────── Animations ─────────────

  private animations(): void {
    const { app } = this, { virtual, player, edit, model } = app.doc!, own = virtual.sequences.filter((s) => s.group.source === model.animSources[0]);
    if (!own.length) { this.body.append(h('p.empty', null, 'Ce modèle n’a pas d’animation.')); return; }
    const current = own.find((s) => s === player.sequence), local = current ? model.mdl.sequences.indexOf(current.desc) : -1;
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${plural(own.length, 'séquence')}`, value: this.query, 'aria-label': 'Rechercher une séquence' }), list = h('div.list.sequences');
    const draw = (): void => { this.query = input.value.trim(); list.replaceChildren(...own.filter((s) => matches(s.desc.name, this.query)).map((s) => h('button.row', { 'aria-current': s === player.sequence ? 'true' : null, onclick: () => app.selectSequence(s.index) }, h('span.path', null, s.desc.name), h('small', null, edit.state.sequences.has(model.mdl.sequences.indexOf(s.desc)) ? 'modifiée' : '')))); };
    input.addEventListener('input', debounce(120, draw)); draw();
    this.body.append(h('div.search', null, icon(Search, 16), input), list);
    if (virtual.groups.length > 1) this.body.append(h('p.hint', null, 'Seules les animations contenues dans ce modèle sont listées. Les autres viennent de fichiers partagés avec d’autres modèles.'));
    if (!current) { this.body.append(h('p.hint', null, 'Choisissez une séquence pour la modifier.')); return; }
    const e = edit.sequence(local), t = player.info, duration = h('p.hint'), show = (): void => { duration.textContent = `Durée : ${dec(player.info.duration)} s`; };
    show();
    const shares = own.filter((s) => s !== current && s.desc.blends.some((a) => current.desc.blends.includes(a)));
    this.body.append(section(current.desc.name, t.frames > 1
      ? [slider('Vitesse', { min: 0.1, max: 4, step: 0.05, value: e.speed, format: pct, oninput: (v) => { this.silently(() => edit.setSequence(local, { speed: v })); show(); } }), duration]
      : h('p.hint', null, 'Cette séquence est une pose fixe : sa vitesse n’a pas d’effet.'),
    toggle('En boucle dans le jeu', e.loop, (on) => edit.setSequence(local, { loop: on })),
    shares.length > 0 && h('p.hint', null, `La même animation sert aussi à : ${shares.slice(0, 4).map((s) => s.desc.name).join(', ')}${shares.length > 4 ? '…' : ''}.`)));
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  // ───────────── Enregistrement ─────────────

  /** Renvoie vrai si une copie a été écrite. */
  save(): Promise<boolean> {
    const { app } = this, doc = app.doc;
    if (!doc) return Promise.resolve(false);
    if (!doc.materials) { app.toast('Attendez la fin du chargement des textures'); return Promise.resolve(false); }
    const base = doc.model.mdl.name.replace(/\\/g, '/').split('/').pop()!.replace(/\.mdl$/i, '').toLowerCase();
    return new Promise((resolve) => {
      let saved = false, folder = typeof app.settings.view['exportDir'] === 'string' ? app.settings.view['exportDir'] : '';
      const name = h('input.text', { value: `${base.replace(/[^a-z0-9_-]/g, '_')}_modif`, maxLength: 40, spellcheck: false, 'aria-label': 'Nom de la copie' }), where = h('p.mono'), problem = h('p.bad', { role: 'alert' });
      const keep = h('input', { type: 'radio', name: 'mode' }), fresh = h('input', { type: 'radio', name: 'mode', checked: true });
      const go = h('button.primary', { onclick: () => void write() }, icon(Save, 16), 'Enregistrer');
      const check = (): void => {
        problem.textContent = /^[a-z0-9_-]+$/.test(name.value) ? '' : 'Utilisez seulement des lettres minuscules sans accent, des chiffres, - et _.';
        where.textContent = folder || 'Aucun dossier choisi'; go.disabled = !folder || problem.textContent !== '';
      };
      name.addEventListener('input', () => { const at = name.selectionStart; name.value = name.value.toLowerCase().replace(/ /g, '_'); name.setSelectionRange(at, at); check(); });
      const write = async (): Promise<void> => {
        go.disabled = true;
        try {
          const { files, mdlPath } = await doc.edit.build(name.value, keep.checked), dir = await call('writeCopy', { folder }, name.value, files);
          app.saveView({ exportDir: folder });
          doc.edit.markSaved(); saved = true;
          d.close();
          done(dir, `${dir}\\${mdlPath.replace(/\//g, '\\')}`, files.length);
        } catch (e) { check(); app.fail(e); }
      };
      const done = (dir: string, mdl: string, n: number): void => {
        const m = modal('Copie enregistrée', h('div.stack', null, h('p', null, `${plural(n, 'fichier')} dans :`), h('p.mono', null, dir), h('p', null, 'Pour l’utiliser dans le jeu, placez ce dossier dans « cstrike\\custom », puis relancez le jeu.'),
          h('p.hint', null, 'Les serveurs qui contrôlent les fichiers (sv_pure) affichent les modèles d’origine.')), {
          footer: [h('button', { onclick: () => void call('reveal', { kind: 'disk', path: mdl }).catch(app.fail) }, icon(FolderOpen, 16), 'Montrer les fichiers'), h('button', { onclick: () => { m.close(); void app.open({ kind: 'disk', path: mdl }); } }, 'Ouvrir la copie'), h('button.primary', { onclick: () => m.close() }, 'Continuer')],
        });
      };
      const d = modal('Enregistrer une copie', h('div.stack', null,
        h('label.stack.tight', null, h('strong', null, 'Nom de la copie'), name), problem,
        h('div.stack.tight', null, h('strong', null, 'Dossier'), h('div.line', null, where, h('button', { onclick: async () => { const p = await call('chooseFolder', 'Où enregistrer la copie ?'); if (p) { folder = p; check(); } } }, 'Choisir…')), h('p.hint', null, 'Un nouveau sous-dossier y sera créé. Rien n’est remplacé.')),
        h('div.stack.tight', null, h('strong', null, 'Dans le jeu'),
          h('label.radio', null, fresh, h('span', null, 'Nouveau modèle', h('small', null, 'Il s’ajoute aux autres, sous son propre nom.'))),
          h('label.radio', null, keep, h('span', null, 'Remplacer l’apparence de l’original', h('small', null, 'Le jeu affichera votre version à la place, tant que le dossier est dans « custom ».'))))),
      { footer: [h('button', { onclick: () => d.close() }, 'Annuler'), go] });
      d.addEventListener('close', () => resolve(saved));
      check(); name.select();
    });
  }
}
