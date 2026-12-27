/** Modifications en cours sur le modèle ouvert : historique et application à l'aperçu. */
import type { EditedAttachment } from '../editing/attachments.ts';
import type { AnimDesc } from '../core/mdl.ts';
import { SEQ_LOOPING } from '../animation/virtualModel.ts';
import { scaleBlocker } from '../editing/binaryEdit.ts';
import { originalHeader, type HeaderEdit, type QcModel, type QcResult } from '../editing/qc.ts';
import { buildCopy, type OutputFile } from '../editing/export.ts';
import { applyMaterialEdit, EMPTY_EDIT, isNeutral } from '../editing/materialEdit.ts';
import { SculptMesh, type Brush } from '../editing/sculpt.ts';
import { History, INITIAL, type EditState, type MaterialEdit, type SequenceEdit } from '../editing/state.ts';
import type { SurfaceHit, Viewer } from '../render/viewer.ts';
import type { MaterialEntry } from '../textures/materials.ts';
import type { OpenDocument } from './context.ts';
import { provider } from './ipc.ts';

const PREVIEW_SIZE = 512;

export class EditSession {
  private readonly history = new History();
  private applied: EditState = INITIAL;
  private originals: MaterialEntry[] | null = null;
  private sculptMesh: SculptMesh | null = null;
  private readonly fps: number[]; private readonly flags: number[];
  private readonly anchors: EditedAttachment[]; private readonly header: HeaderEdit;
  private sharpen = 0; private readonly blurred = new Set<number>();
  /** Raison qui empêche la mise à l'échelle, ou chaîne vide. */
  readonly scaleBlocker: string;
  readonly brush = { kind: 'tirer' as Brush, size: 0.12, strength: 0.4 };

  constructor(private readonly doc: OpenDocument, private readonly viewer: Viewer, private readonly changed: () => void) {
    const { mdl } = doc.model;
    this.header = originalHeader(mdl);
    this.anchors = mdl.attachments.map((a, source) => ({ ...a, source }));
    this.scaleBlocker = scaleBlocker(mdl);
    this.fps = mdl.animations.map((a) => a.fps); this.flags = mdl.sequences.map((s) => s.flags);
  }

  get state(): EditState { return this.history.state; }
  get dirty(): boolean { return this.history.dirty; }
  get canUndo(): boolean { return this.history.canUndo; }
  get canRedo(): boolean { return this.history.canRedo; }
  get canSculpt(): boolean { return !!this.doc.model.vvd && !!this.doc.model.vtx; }
  original(index: number): MaterialEntry { return this.originals![index]!; }
  material(index: number): MaterialEdit { return this.state.materials.get(index) ?? EMPTY_EDIT; }

  materialsLoaded(materials: MaterialEntry[]): void { this.originals = materials.slice(); this.applied = { ...this.applied, materials: new Map() }; this.sync(false); }

  private update(patch: Partial<EditState>, tag = ''): void { this.history.push({ ...this.state, ...patch }, tag); this.sync(tag !== ''); this.changed(); }
  undo(): void { if (this.history.undo()) { this.sync(false); this.changed(); } }
  redo(): void { if (this.history.redo()) { this.sync(false); this.changed(); } }
  reset(): void { if (this.state !== INITIAL) this.update(INITIAL); }

  get attachments(): EditedAttachment[] { return (this.state.attachments ?? this.anchors) as EditedAttachment[]; }
  /** « ajouté », « modifié » ou vide. */
  attachmentStatus(i: number): string { const a = this.attachments[i]; return !a ? '' : a.source < 0 ? 'ajouté' : a !== this.anchors[a.source] ? 'modifié' : ''; }
  /** Ancrage tel qu'il est dans le fichier d'origine, ou nul s'il a été ajouté. */
  originalAttachment(i: number): EditedAttachment | null { const a = this.attachments[i]; return a && a.source >= 0 ? this.anchors[a.source]! : null; }
  setAttachment(i: number, local: number[], tag: string): void { this.setAttachments(this.attachments.map((a, k) => (k === i ? { ...a, local } : a)), tag && `ancrage-${i}-${tag}`); }
  resetAttachment(i: number): void { this.setAttachments(this.attachments.map((a, k) => (k === i && a.source >= 0 ? this.anchors[a.source]! : a))); }
  addAttachment(a: EditedAttachment): void { this.setAttachments([...this.attachments, a]); }
  removeAttachment(i: number): void { this.setAttachments(this.attachments.filter((_, k) => k !== i)); }
  private setAttachments(list: EditedAttachment[], tag = ''): void { this.update({ attachments: list.length === this.anchors.length && list.every((a, i) => a === this.anchors[i]) ? null : list }, tag); }

  /** Tout ce que le texte QC montre du modèle, avec les modifications en cours. */
  qcModel(): QcModel {
    const { mdl } = this.doc.model;
    return { mdl, attachments: this.attachments, header: this.state.header ?? this.header, scale: this.state.scale, scaleBlocker: this.scaleBlocker,
      sequences: mdl.sequences.map((s, i) => { const e = this.sequence(i), a = s.blends[0] ?? 0; return { name: s.name, activity: s.activity, fps: (this.fps[a] ?? 30) * e.speed, loop: e.loop, frames: mdl.animations[a]?.numFrames ?? 1 }; }) };
  }
  /** Applique le texte QC en une seule étape d'historique. */
  applyQc(r: QcResult): void {
    const { mdl } = this.doc.model, sequences = new Map(this.state.sequences);
    r.sequences.forEach((s, i) => {
      const now = this.sequence(i), fps = this.fps[mdl.sequences[i]!.blends[0] ?? 0] || 30, speed = Math.abs(s.fps - fps * now.speed) < 1e-6 ? now.speed : s.fps / fps, original = (this.flags[i]! & SEQ_LOOPING) !== 0;
      if (speed === 1 && s.loop === original) sequences.delete(i); else sequences.set(i, { speed, loop: s.loop });
    });
    const same = JSON.stringify(r.header) === JSON.stringify(this.header), kept = r.attachments.length === this.anchors.length && r.attachments.every((a, i) => a === this.anchors[i]);
    this.update({ sequences, scale: r.scale, header: same ? null : r.header, attachments: kept ? null : r.attachments });
  }

  setScale(scale: number): void { if (!this.scaleBlocker) this.update({ scale }, 'scale'); }
  resetShape(): void { if (this.state.positions) this.update({ positions: null }); }
  setMaterial(index: number, patch: Partial<MaterialEdit>, tag = ''): void {
    const next = { ...this.material(index), ...patch }, materials = new Map(this.state.materials);
    if (next.vmt === null && next.image === null && isNeutral(next.adjust)) materials.delete(index); else materials.set(index, next);
    this.update({ materials }, tag && `${tag}-${index}`);
  }
  setSequence(index: number, patch: Partial<SequenceEdit>): void {
    const original = (this.flags[index]! & SEQ_LOOPING) !== 0, next = { ...this.sequence(index), ...patch }, sequences = new Map(this.state.sequences);
    if (next.speed === 1 && next.loop === original) sequences.delete(index); else sequences.set(index, next);
    this.update({ sequences }, `seq-${index}`);
  }
  sequence(index: number): SequenceEdit { return this.state.sequences.get(index) ?? { speed: 1, loop: (this.flags[index]! & SEQ_LOOPING) !== 0 }; }

  /** Reporte l'état courant sur l'aperçu, en ne refaisant que ce qui a changé. */
  private sync(sliding: boolean): void {
    const now = this.state, was = this.applied, { doc, viewer } = this;
    this.applied = now;
    if (now.scale !== was.scale) viewer.setScale(now.scale);
    if (now.header !== was.header) {
      const { mdl } = doc.model, h = now.header ?? this.header, dirs = JSON.stringify(mdl.textureDirs) !== JSON.stringify(h.cdMaterials);
      mdl.surfaceProp = h.surfaceProp; mdl.eyePosition = h.eye; mdl.textureDirs = h.cdMaterials;
      if (mdl.hitboxSets[0]) { mdl.hitboxSets[0] = { ...mdl.hitboxSets[0], boxes: h.boxes }; viewer.hitboxesChanged(); }
      // Autres dossiers de matériaux : les textures sont recherchées de nouveau.
      if (dirs && this.originals) void doc.library.loadAll(mdl).then((m) => { if (mdl.textureDirs !== h.cdMaterials) return; doc.materials = m.slice(); viewer.setMaterials(m); this.materialsLoaded(m); this.changed(); });
    }
    if (now.attachments !== was.attachments) { doc.model.mdl.attachments = this.attachments; viewer.attachmentsChanged(); }
    if (now.positions !== was.positions) { const s = this.mesh(); s.load(now.positions ?? doc.model.vvd!.positions); viewer.setVertices(s.positions, s.normals); viewer.boundsChanged(); }
    if (now.materials !== was.materials && this.originals && doc.materials) {
      for (const i of new Set([...was.materials.keys(), ...now.materials.keys()])) {
        if (was.materials.get(i) === now.materials.get(i)) continue;
        this.showMaterial(i, sliding ? PREVIEW_SIZE : Infinity);
        if (sliding) this.blurred.add(i);
      }
      // Pendant le glissement d'un curseur, l'aperçu est allégé ; il reprend toute sa finesse juste après.
      clearTimeout(this.sharpen);
      if (this.blurred.size) this.sharpen = window.setTimeout(() => { for (const i of this.blurred) this.showMaterial(i, Infinity); this.blurred.clear(); }, 350);
    }
    if (now.sequences !== was.sequences) {
      const { mdl } = doc.model;
      mdl.animations.forEach((a: AnimDesc, i) => { a.fps = this.fps[i]!; });
      mdl.sequences.forEach((s, i) => {
        const e = now.sequences.get(i);
        s.flags = e ? (e.loop ? this.flags[i]! | SEQ_LOOPING : this.flags[i]! & ~SEQ_LOOPING) : this.flags[i]!;
        if (e) for (const a of new Set(s.blends)) if (mdl.animations[a]) mdl.animations[a].fps = this.fps[a]! * e.speed;
      });
    }
  }
  private showMaterial(i: number, maxSize: number): void {
    if (this.doc.materials === null) return;
    const edit = this.state.materials.get(i), entry = edit ? applyMaterialEdit(this.original(i), edit, maxSize).entry : this.original(i);
    this.doc.materials[i] = entry;
    this.viewer.updateMaterial(entry);
  }
  /** Abandonne les traitements en attente quand le modèle est fermé. */
  dispose(): void { clearTimeout(this.sharpen); }

  // ───────────── Sculpture ─────────────

  private mesh(): SculptMesh { return (this.sculptMesh ??= new SculptMesh(this.doc.model)); }
  private stroke: { hit: SurfaceHit; selection: Map<number, number> | null; last: [number, number, number]; moved: boolean } | null = null;
  get radius(): number { return this.viewer.modelSize * this.brush.size; }

  beginStroke(hit: SurfaceHit): void { this.mesh(); this.stroke = { hit, selection: null, last: hit.point, moved: false }; }
  /** Applique le pinceau pendant `dt` secondes à la position du curseur. */
  continueStroke(clientX: number, clientY: number, dt: number): void {
    const s = this.stroke, { viewer, brush, radius } = this;
    if (!s) return;
    const mesh = this.mesh(), run = (hit: SurfaceHit, direction: [number, number, number], amount: number): Map<number, number> => mesh.stroke(brush.kind, hit.point, direction, radius, amount, viewer.skinMatrices(), viewer.visibleRanges(), s.selection);
    if (brush.kind === 'deplacer') {
      const p = viewer.dragPoint(s.hit, clientX, clientY), d: [number, number, number] = [p[0] - s.last[0], p[1] - s.last[1], p[2] - s.last[2]];
      if (!s.selection) s.selection = run(s.hit, [0, 0, 0], 0);
      if (!Math.hypot(...d)) return;
      s.last = p;
      run(s.hit, d, 1);
      viewer.showBrush({ point: p, normal: s.hit.normal }, radius);
    } else {
      const hit = viewer.pick(clientX, clientY);
      viewer.showBrush(hit, radius);
      if (!hit) return;
      const step = brush.strength * dt * (brush.kind === 'lisser' ? 12 : radius * 1.6), sign = brush.kind === 'creuser' ? -1 : 1;
      run(hit, [hit.normal[0] * sign, hit.normal[1] * sign, hit.normal[2] * sign], step);
    }
    s.moved = true;
    viewer.setVertices(mesh.positions, mesh.normals);
  }
  endStroke(): void {
    const moved = this.stroke?.moved;
    this.stroke = null;
    if (moved) this.commitShape();
  }
  private commitShape(): void {
    const positions = this.mesh().positions.slice();
    this.applied = { ...this.state, positions };
    this.history.push(this.applied);
    this.viewer.boundsChanged();
    this.changed();
  }

  // ───────────── Pièces ─────────────

  private grabbed: { start: Float32Array; moved: boolean } | null = null;
  pieceAt(vertex: number): number { return this.mesh().pieceAt(vertex); }
  pieceVertices(pieces: ReadonlySet<number>): Set<number> { return this.mesh().pieceVertices(pieces); }
  movePieces(pieces: ReadonlySet<number>, transform: number[]): void {
    const mesh = this.mesh(), g = (this.grabbed ??= { start: mesh.positions.slice(), moved: false });
    mesh.transform(pieces, transform, g.start, this.viewer.skinMatrices());
    g.moved = true;
    this.viewer.setVertices(mesh.positions, mesh.normals);
  }
  endPieces(): void { const moved = this.grabbed?.moved; this.grabbed = null; if (moved) this.commitShape(); }
  removePieces(pieces: ReadonlySet<number>): void { const mesh = this.mesh(); mesh.collapse(pieces); this.viewer.setVertices(mesh.positions, mesh.normals); this.commitShape(); }

  // ───────────── Enregistrement ─────────────

  async build(name: string, keepName: boolean): Promise<{ files: OutputFile[]; mdlPath: string }> {
    return buildCopy(provider, this.doc.model, this.originals ?? [], this.state, this.state.positions ? this.mesh().normals : null, name, keepName);
  }
  markSaved(): void { this.history.markSaved(); this.changed(); }
}
