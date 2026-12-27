import type { AnimationPlayer } from '../animation/player.ts';
import type { VirtualModel } from '../animation/virtualModel.ts';
import type { LoadedModel } from '../core/model.ts';
import type { FileRef } from '../core/provider.ts';
import type { GameModel } from '../main/gameFiles.ts';
import type { GameStatus, Settings } from '../main/api.ts';
import type { StoreEntry } from '../editing/itemsFile.ts';
import type { StoreFile } from './storeFile.ts';
import type { Viewer } from '../render/viewer.ts';
import type { EditSession } from './editSession.ts';
import type { MaterialEntry, MaterialLibrary } from '../textures/materials.ts';

/** Modèle ouvert et tout ce qui en découle. */
export interface OpenDocument { model: LoadedModel; virtual: VirtualModel; player: AnimationPlayer; library: MaterialLibrary; /** Modifications en cours. */ edit: EditSession; /** Nul tant que les textures se chargent. */ materials: MaterialEntry[] | null; }

/** Services partagés par les panneaux. */
export interface AppContext {
  settings: Settings; game: GameStatus; version: string;
  viewer: Viewer; doc: OpenDocument | null; store: StoreFile;
  /** Pose un chapeau du Store sur le joueur ouvert, à la place prévue par items.txt. */
  wear(entry: StoreEntry): Promise<void>;
  /** Transmet les réglages Discord et le modèle ouvert. */
  updateDiscord(): void;
  /** Redessine l'onglet Store après un changement du fichier. */
  refreshStore(): void;
  /** Affiche l'onglet Store. */
  showStore(): void;
  open(ref: FileRef): Promise<void>;
  openDialog(): Promise<void>;
  save(patch: Partial<Settings>): void;
  saveView(patch: Record<string, unknown>): void;
  isFavorite(ref: FileRef): boolean;
  toggleFavorite(ref: FileRef): void;
  addFolder(): Promise<void>;
  connectGame(dir: string | null): Promise<boolean>;
  gameModels(): Promise<GameModel[]>;
  toast(message: string): void;
  fail(error: unknown): void;
  selectSequence(index: number): void;
  selectBone(index: number): void;
  refreshPanels(): void;
  showTutorial(): void;
}
