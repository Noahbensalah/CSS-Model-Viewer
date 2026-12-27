/** Référence vers un fichier : sur le disque, ou à l'intérieur d'une archive VPK du jeu. */
export type FileRef = { kind: 'disk'; path: string } | { kind: 'vpk'; archive: string; path: string };
export interface FileHit { ref: FileRef; data: Uint8Array; }

/** Accès aux fichiers, fourni par le processus principal (ou par Node dans les tests). */
export interface FileProvider {
  read(ref: FileRef): Promise<FileHit>;
  /** Fichier voisin du modèle (même dossier). */
  sibling(ref: FileRef, name: string): Promise<FileHit | null>;
  /** Fichier par chemin de jeu (« materials/… »), cherché près du modèle puis dans le jeu. */
  resolve(gamePath: string, context: FileRef): Promise<FileHit | null>;
}

export const refPath = (r: FileRef): string => (r.kind === 'disk' ? r.path : `${r.archive}\\${r.path.replace(/\//g, '\\')}`);
export const refKey = (r: FileRef): string => refPath(r).toLowerCase();
export const refName = (r: FileRef): string => r.path.split(/[\\/]/).pop() ?? r.path;
