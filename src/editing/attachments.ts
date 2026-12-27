/** Ancrages (« attachments ») : angles et matrices de Source, ligne QC et décalages du plugin Store. */
import type { Attachment } from '../core/mdl.ts';
import { concat, invertRigid } from '../core/math.ts';

/** `source` : position dans le fichier d'origine, ou -1 pour un ancrage ajouté. */
export interface EditedAttachment extends Attachment { source: number; }
export type Triple = [number, number, number];
export const IDENTITY: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const RAD = Math.PI / 180;

/** AngleMatrix : angles en degrés, dans l'ordre tangage, lacet, roulis. */
export function composeMatrix(position: Triple, [pitch, yaw, roll]: Triple): number[] {
  const sp = Math.sin(pitch * RAD), cp = Math.cos(pitch * RAD), sy = Math.sin(yaw * RAD), cy = Math.cos(yaw * RAD), sr = Math.sin(roll * RAD), cr = Math.cos(roll * RAD);
  return [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy, position[0], cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy, position[1], -sp, sr * cp, cr * cp, position[2]];
}
export const matrixPosition = (m: ArrayLike<number>): Triple => [m[3]!, m[7]!, m[11]!];
/** MatrixAngles */
export function matrixAngles(m: ArrayLike<number>): Triple {
  const flat = Math.hypot(m[0]!, m[4]!), pitch = Math.atan2(-m[8]!, flat) / RAD;
  return flat > 0.001 ? [pitch, Math.atan2(m[4]!, m[0]!) / RAD, Math.atan2(m[9]!, m[10]!) / RAD] : [pitch, Math.atan2(-m[1]!, m[5]!) / RAD, 0];
}
export function multiply(a: ArrayLike<number>, b: ArrayLike<number>): number[] { const out = new Array<number>(12); concat(a as number[], 0, b as number[], 0, out, 0); return out; }
export function invert(m: ArrayLike<number>): number[] { const out = new Array<number>(12); invertRigid(m as number[], 0, out, 0); return out; }

const trim = (v: number, digits: number): string => { const s = String(Number(v.toFixed(digits))); return s === '-0' ? '0' : s; };
export const triple = (t: Triple, digits = 3): string => t.map((v) => trim(v, digits)).join(' ');

export function qcLine(a: Attachment, bone: string): string {
  return `$attachment "${a.name}" "${bone}" ${triple(matrixPosition(a.local))} rotate ${triple(matrixAngles(a.local))}`;
}

/**
 * Valeurs « position » et « angles » du plugin Store, pour un accessoire placé par `local` dans son ancrage.
 * Le plugin compte la position sur les axes droite, avant et haut du chapeau déjà tourné. Il la calcule depuis le joueur, mais
 * SetParentAttachmentMaintainOffset la reporte telle quelle dans l'ancrage : vérifié dans Counter-Strike: Source (version 11345315).
 */
export function storeOffsets(local: ArrayLike<number>): { position: Triple; angles: Triple } {
  const p = matrixPosition(local), along = (c: number): number => local[c]! * p[0] + local[4 + c]! * p[1] + local[8 + c]! * p[2];
  return { position: [-along(1), along(0), along(2)], angles: matrixAngles(local) };
}

/** Inverse de storeOffsets : place réelle de l'accessoire dans l'ancrage pour une configuration du plugin. */
export function fromStore(position: Triple, angles: Triple): number[] {
  const m = composeMatrix([0, 0, 0], angles), [x, y, z] = position;
  for (let r = 0; r < 3; r++) m[r * 4 + 3] = -m[r * 4 + 1]! * x + m[r * 4]! * y + m[r * 4 + 2]! * z;
  return m;
}
