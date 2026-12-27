import { createPublicKey, verify } from 'node:crypto';
import type { UpdateInfo } from 'electron-updater';

/** Texte signé : la version et l'empreinte de l'installateur. Le même est construit dans scripts/publier.mjs. */
export const signedText = (version: string, sha512: string): Buffer => Buffer.from(`css-model-viewer\n${version}\n${sha512}`);

export function trusted(info: Pick<UpdateInfo, 'version' | 'files'>, publicKey: string): boolean {
  const { signature } = info as { signature?: unknown }, file = info.files?.[0];
  if (typeof signature !== 'string' || info.files.length !== 1 || !file?.sha512) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    return verify(null, signedText(info.version, file.sha512), key, Buffer.from(signature, 'base64'));
  } catch { return false; }
}
