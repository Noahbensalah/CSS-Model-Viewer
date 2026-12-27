/** État des modifications. Chaque valeur est immuable : l'historique garde simplement les états successifs. */
import type { EditedAttachment } from './attachments.ts';
import type { HeaderEdit } from './qc.ts';

export interface Adjust { tint: string; brightness: number; contrast: number; saturation: number; }
export const NEUTRAL: Adjust = { tint: '#ffffff', brightness: 1, contrast: 1, saturation: 1 };
export interface MaterialEdit { /** Texte VMT modifié. */ vmt: string | null; /** Image de remplacement, au format VTF. */ image: Uint8Array | null; adjust: Adjust; }
export interface SequenceEdit { speed: number; loop: boolean; }
export interface EditState {
  /** Liste complète des ancrages ; nul = d'origine. */
  attachments: readonly EditedAttachment[] | null;
  /** Réglages changés par le texte QC ; nul = d'origine. */
  header: HeaderEdit | null;
  scale: number;
  /** Positions des sommets en pose de référence ; nul = d'origine. */
  positions: Float32Array | null;
  materials: ReadonlyMap<number, MaterialEdit>;
  /** Séquences du modèle lui-même, par indice local. */
  sequences: ReadonlyMap<number, SequenceEdit>;
}
export const INITIAL: EditState = { attachments: null, header: null, scale: 1, positions: null, materials: new Map(), sequences: new Map() };

export class History {
  private past: EditState[] = []; private future: EditState[] = [];
  private saved: EditState = INITIAL;
  private lastTag = ''; private lastTime = 0;
  state: EditState = INITIAL;

  /** `tag` regroupe les petits changements successifs d'un même curseur en une seule étape. */
  push(next: EditState, tag = ''): void {
    const now = Date.now();
    if (!tag || tag !== this.lastTag || now - this.lastTime > 1200) { this.past.push(this.state); if (this.past.length > 100) this.past.shift(); }
    this.lastTag = tag; this.lastTime = now;
    this.state = next; this.future = [];
  }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  undo(): boolean { const s = this.past.pop(); if (!s) return false; this.future.push(this.state); this.state = s; this.lastTag = ''; return true; }
  redo(): boolean { const s = this.future.pop(); if (!s) return false; this.past.push(this.state); this.state = s; this.lastTag = ''; return true; }
  get dirty(): boolean { return this.state !== this.saved; }
  markSaved(): void { this.saved = this.state; this.lastTag = ''; }
}
