/** Contrat entre l'interface et le processus principal. */
import type { FileHit, FileRef } from '../core/provider.ts';
import type { GameModel } from './gameFiles.ts';

export interface SavedModel { ref: FileRef; name: string; }
export interface Settings {
  gameDir: string; folders: string[]; favorites: SavedModel[]; recents: SavedModel[];
  tutorialDone: boolean;
  /** Préférences d'affichage et disposition, gérées par l'interface. */
  view: Record<string, unknown>;
}
export interface GameStatus { dir: string; connected: boolean; warnings: string[]; }
export interface FolderListing { path: string; parent: string; folders: string[]; models: string[]; }
export interface TextureMatch { path: string; ref: FileRef; origin: string; }
export interface Failure { title: string; message: string; hint: string; }
export type Result<T> = { ok: true; value: T } | { ok: false; error: Failure };

/** « documents » et « jeu » sont des dossiers connus ; sinon, le chemin choisi. */
export type CopyPlace = 'documents' | 'jeu' | { folder: string };

export interface DiscordOptions { enabled: boolean; /** Identifiant d'application Discord. */ appId: string; /** Nom du modèle à montrer, ou vide. */ model: string; /** Version personnelle : phrase choisie. */ status?: 'logiciel' | 'modele'; }
/** « ready » : téléchargée et vérifiée, elle s'installera à la fermeture. */
export interface UpdateState { step: 'none' | 'downloading' | 'ready'; version: string; }
export type DiscordState = 'off' | 'no-id' | 'waiting' | 'connected' | 'bad-id';

export interface TestRequest { files: { path: string; data: Uint8Array }[]; map: string; windowed: boolean; script: string; live: string; }

export interface Methods {
  gameMaps(): string[];
  setDiscord(options: Omit<DiscordOptions, 'appId'>): void;
  discordState(): DiscordState;
  updateState(): UpdateState;
  /** Redémarre pour installer la mise à jour ; refusé tant que des modifications ne sont pas enregistrées. */
  installUpdate(): void;
  startTest(request: TestRequest): void;
  updateTest(live: string): void;
  start(): { settings: Settings; game: GameStatus; version: string; openFile: string | null };
  saveSettings(patch: Partial<Settings>): void;
  chooseModel(): string | null;
  chooseFolder(title: string): string | null;
  setGameDir(dir: string | null): GameStatus;
  drives(): string[];
  listFolder(path: string): FolderListing;
  searchFolder(path: string): string[];
  gameModels(): GameModel[];
  searchTextures(query: string): TextureMatch[];
  read(ref: FileRef): FileHit;
  sibling(ref: FileRef, name: string): FileHit | null;
  resolve(path: string, context: FileRef): FileHit | null;
  reveal(ref: FileRef): void;
  copyText(text: string): void;
  chooseImage(): FileHit | null;
  /** Fichier texte de configuration (items.txt). */
  chooseText(): FileHit | null;
  chooseQc(): FileHit | null;
  /** Compile un .qc ; `model` est vide en cas d'échec. */
  compileQc(path: string): { log: string; model: string };
  /** Remplace un fichier de configuration existant ; l'original est gardé en .bak. */
  replaceText(path: string, data: Uint8Array): void;
  /** Écrit une copie dans un nouveau sous-dossier et renvoie son chemin. */
  writeCopy(place: CopyPlace, name: string, files: { path: string; data: Uint8Array }[]): string;
  /** Signale des modifications non enregistrées, pour avertir avant de fermer la fenêtre. */
  setDirty(dirty: boolean): void;
  save(name: string, data: string | Uint8Array): string | null;
}
export type MethodName = keyof Methods;
export interface Bridge {
  invoke(method: MethodName, ...args: unknown[]): Promise<Result<unknown>>;
  pathForFile(file: File): string;
  onOpenFile(callback: (path: string) => void): void;
  onTestEnd(callback: () => void): void;
  onUpdate(callback: (state: UpdateState) => void): void;
}
