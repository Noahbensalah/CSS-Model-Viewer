/** Outils posés sur la vue 3D : choisir une pièce, la transformer, sculpter, poser un accessoire. */
import { ArrowDownToLine, ArrowUpFromLine, CircleDotDashed, HardHat, Hand, MousePointer2, Move, Paintbrush, Redo2, Rotate3d, Save, Scaling, Trash2, Undo2, Waves, X, type IconNode } from 'lucide';
import type { Brush } from '../editing/sculpt.ts';
import type { AppContext } from './context.ts';
import { h, icon, plural } from './dom.ts';
import type { Editor } from './editor.ts';

type Mode = 'translate' | 'rotate' | 'scale';
const MODES: [Mode, string, IconNode, string][] = [['translate', 'Déplacer', Move, 'G'], ['rotate', 'Tourner', Rotate3d, 'R'], ['scale', 'Taille', Scaling, 'S']];
const BRUSHES: [Brush, string, IconNode][] = [['tirer', 'Tirer', ArrowUpFromLine], ['creuser', 'Creuser', ArrowDownToLine], ['gonfler', 'Gonfler', CircleDotDashed], ['lisser', 'Lisser', Waves], ['deplacer', 'Déplacer', Hand]];

export class ViewTools {
  readonly tools = h('div.view-tools', { role: 'toolbar', 'aria-label': 'Outils de modification', hidden: true });
  readonly bar = h('div.view-context', { hidden: true });
  private pieces = new Set<number>(); private material = -1; private mode: Mode = 'translate';
  private doc: unknown = null; private advised = false;

  constructor(private readonly app: AppContext, private readonly editor: Editor, canvas: HTMLCanvasElement) {
    const { viewer } = app;
    viewer.onPiece = (transform) => { if (transform) app.doc?.edit.movePieces(this.pieces, transform); else app.doc?.edit.endPieces(); };
    viewer.onPose = () => this.recenter();
    let down: { x: number; y: number; t: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => { down = e.button === 0 && !viewer.gizmoBusy ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    canvas.addEventListener('pointerup', (e) => {
      const d = down; down = null;
      // Un clic bref choisit ; un glissement tourne la caméra.
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && performance.now() - d.t < 500) this.click(e);
    });
  }

  private get anchoring(): boolean { return this.editor.active && this.editor.currentTab === 'ancrages'; }
  get hasSelection(): boolean { return this.pieces.size > 0; }

  private click(e: PointerEvent): void {
    const { app } = this, doc = app.doc;
    if (!doc || this.editor.sculpting) return;
    if (app.viewer.pickAccessory(e.clientX, e.clientY)) { this.clear(); this.editor.openTab('ancrages'); return; }
    if (this.anchoring || !doc.edit.canSculpt) return;
    const hit = app.viewer.pick(e.clientX, e.clientY);
    if (!hit) { this.clear(); return; }
    const piece = doc.edit.pieceAt(hit.vertex);
    if (!e.shiftKey) this.pieces = new Set([piece]);
    else if (!this.pieces.delete(piece)) this.pieces.add(piece);
    this.material = hit.material;
    if (this.pieces.size) { doc.player.playing = false; app.viewer.onFrame(); }
    this.update();
    const vvd = doc.model.vvd!;
    if (!this.advised && doc.edit.pieceVertices(this.pieces).size > vvd.count * 0.5 && doc.model.mdl.bones.length > 4) { this.advised = true; app.toast('Cette pièce est d’un seul tenant. Pour tirer juste une zone, choisissez « Sculpter »'); }
  }

  /** Met à jour surbrillance et poignées après un changement de sélection ou de forme. */
  private update(): void {
    const { app } = this;
    app.viewer.selectPieces(this.pieces.size && app.doc ? app.doc.edit.pieceVertices(this.pieces) : null, this.mode);
    this.draw();
  }
  private recenter(): void { if (this.pieces.size && !this.app.viewer.gizmoBusy) this.app.viewer.centerPieces(); }
  clear(): void { if (!this.pieces.size) return; this.pieces.clear(); this.update(); }

  /** Appelé quand le modèle, l'atelier ou les modifications ont changé. */
  changed(): void {
    if (this.doc !== this.app.doc) { this.doc = this.app.doc; this.pieces.clear(); this.app.viewer.selectPieces(null, this.mode); }
    if (this.pieces.size && (this.editor.sculpting || this.anchoring)) { this.pieces.clear(); this.app.viewer.selectPieces(null, this.mode); }
    this.recenter();
    this.draw();
  }

  private setMode(m: Mode): void { this.mode = m; this.update(); }
  private remove(): void { this.app.doc?.edit.removePieces(this.pieces); this.clear(); this.app.toast('Pièce supprimée. Ctrl + Z pour la remettre'); }
  private select(): void { if (this.editor.sculpting) this.editor.setSculpting(false); if (this.anchoring) this.editor.setActive(false); this.changed(); }
  private sculpt(): void { if (this.anchoring) this.editor.setActive(false); this.editor.setSculpting(!this.editor.sculpting); this.editor.render(); this.changed(); }

  draw(): void {
    const { app, editor } = this, doc = app.doc;
    const dirty = doc?.edit.dirty ?? false, undoable = doc && (doc.edit.canUndo || doc.edit.canRedo);
    this.tools.hidden = !doc;
    this.bar.hidden = !doc || (!this.pieces.size && !editor.sculpting && !dirty && !undoable);
    if (!doc) return;
    const button = (label: string, node: IconNode, title: string, on: boolean, f: () => void, off = false): HTMLElement => h('button', { title, 'aria-pressed': String(on), disabled: off, onclick: f }, icon(node, 18), h('span', null, label));
    const still = !doc.edit.canSculpt;
    this.tools.replaceChildren(
      button('Choisir', MousePointer2, 'Cliquez sur une pièce du modèle pour la modifier', !editor.sculpting && !this.anchoring, () => this.select(), still),
      button('Sculpter', Hand, 'Pousser et creuser la surface à la souris', editor.sculpting, () => this.sculpt(), still),
      button('Couleur', Paintbrush, 'Changer les couleurs et les images', editor.active && editor.currentTab === 'textures', () => { this.clear(); editor.setSculpting(false); editor.openTab('textures'); }),
      button('Chapeau', HardHat, 'Poser un accessoire et régler son ancrage', this.anchoring, () => { this.clear(); editor.setSculpting(false); editor.openTab('ancrages'); }));
    if (this.bar.hidden) return;
    const chip = (label: string, node: IconNode, title: string, on: boolean, f: () => void): HTMLElement => h('button', { title, 'aria-pressed': String(on), onclick: f }, icon(node, 16), label);
    const parts: HTMLElement[] = [];
    if (this.pieces.size) parts.push(h('div.set', null, h('small', null, plural(this.pieces.size, 'pièce')), ...MODES.map(([m, l, i, k]) => chip(l, i, `${l} (${k})`, this.mode === m, () => this.setMode(m))),
      chip('Couleur', Paintbrush, 'Changer la couleur ou l’image de cette surface', false, () => { const m = this.material; this.clear(); editor.openTab('textures', m); }),
      chip('Supprimer', Trash2, 'Supprimer la pièce (Suppr)', false, () => this.remove()), h('button.icon', { title: 'Désélectionner (Échap)', 'aria-label': 'Désélectionner', onclick: () => this.clear() }, icon(X, 16))));
    if (editor.sculpting) {
      const b = doc.edit.brush, range = (label: string, min: number, max: number, value: number, f: (v: number) => void): HTMLElement => { const i = h('input', { type: 'range', min, max, step: 0.01 }); i.value = String(value); i.addEventListener('input', () => f(Number(i.value))); return h('label', null, label, i); };
      parts.push(h('div.set', null, ...BRUSHES.map(([k, l, i]) => chip(l, i, l, b.kind === k, () => { b.kind = k; editor.render(); this.draw(); })), range('Taille', 0.01, 0.5, b.size, (v) => { b.size = v; }), range('Force', 0.05, 1, b.strength, (v) => { b.strength = v; })));
    }
    if (dirty || undoable) parts.push(h('div.set', null, h('button.icon', { title: 'Annuler (Ctrl + Z)', 'aria-label': 'Annuler', disabled: !doc.edit.canUndo, onclick: () => doc.edit.undo() }, icon(Undo2)), h('button.icon', { title: 'Rétablir (Ctrl + Y)', 'aria-label': 'Rétablir', disabled: !doc.edit.canRedo, onclick: () => doc.edit.redo() }, icon(Redo2)), h('button.primary', { disabled: !dirty, title: 'Enregistrer une copie (Ctrl + S)', onclick: () => void editor.save() }, icon(Save, 16), 'Enregistrer')));
    this.bar.replaceChildren(...parts);
  }

  /** Raccourcis actifs tant qu'une pièce est choisie. Renvoie vrai si la touche a servi. */
  key(k: string): boolean {
    if (k === 'escape' && this.editor.sculpting) { this.select(); return true; }
    if (!this.pieces.size) return false;
    const m = MODES.find((x) => x[3].toLowerCase() === k);
    if (m) this.setMode(m[0]); else if (k === 'delete' || k === 'backspace') this.remove(); else if (k === 'escape') this.clear(); else return false;
    return true;
  }
}
