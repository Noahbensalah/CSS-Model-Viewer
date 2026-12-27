/** Lecture des images choisies par l'utilisateur et conversion en texture VTF. */
import { ModelError } from '../core/errors.ts';
import { decodeVtf, parseVtfInfo, type DecodedImage } from '../core/vtf.ts';
import { encodeVtf, resize } from '../core/vtfWrite.ts';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp' };
type Pixels = Pick<DecodedImage, 'width' | 'height' | 'data'>;

/** TGA 24 ou 32 bits, avec ou sans compression : le format habituel des outils Source. */
export function decodeTga(b: Uint8Array): Pixels {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), type = b[2]!, width = v.getUint16(12, true), height = v.getUint16(14, true), bpp = b[16]! / 8;
  if (b.length < 18 || (type !== 2 && type !== 10) || (bpp !== 3 && bpp !== 4) || !width || !height || width > 8192 || height > 8192) throw new Error('TGA non pris en charge');
  const data = new Uint8ClampedArray(width * height * 4), topDown = (b[17]! & 0x20) !== 0;
  let at = 18 + b[0]!, n = 0;
  const put = (o: number): void => { if (o + bpp > b.length) throw new Error('TGA incomplet'); const y = Math.floor(n / width), i = ((topDown ? y : height - 1 - y) * width + (n % width)) * 4; data[i] = b[o + 2]!; data[i + 1] = b[o + 1]!; data[i + 2] = b[o]!; data[i + 3] = bpp === 4 ? b[o + 3]! : 255; n++; };
  while (n < width * height) {
    if (type === 2) { put(at); at += bpp; continue; }
    const head = b[at++]!, run = (head & 127) + 1;
    if (head === undefined) throw new Error('TGA incomplet');
    for (let i = 0; i < run && n < width * height; i++) { put(at); if (!(head & 128)) at += bpp; }
    if (head & 128) at += bpp;
  }
  return { width, height, data };
}

async function decode(bytes: Uint8Array, ext: string): Promise<Pixels> {
  if (ext === 'tga') return decodeTga(bytes);
  // Sans prémultiplication : la couleur reste intacte là où l'alpha sert de masque.
  const decoder = new ImageDecoder({ data: bytes as Uint8Array<ArrayBuffer>, type: TYPES[ext] ?? 'image/png', premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as ImageDecoderInit);
  const { image } = await decoder.decode(), width = image.displayWidth, height = image.displayHeight, data = new Uint8ClampedArray(width * height * 4);
  await image.copyTo(data, { format: 'RGBA' });
  image.close(); decoder.close();
  return { width, height, data };
}

const opaque = (d: Uint8ClampedArray): boolean => { for (let i = 3; i < d.length; i += 4) if (d[i]! < 255) return false; return true; };

/** Convertit l'image en VTF. Une image opaque garde le masque (canal alpha) de la texture qu'elle remplace. */
export async function importImage(bytes: Uint8Array, name: string, original: Uint8Array | null): Promise<{ vtf: Uint8Array; keptAlpha: boolean }> {
  const ext = name.split('.').pop()!.toLowerCase();
  try {
    if (ext === 'vtf') { parseVtfInfo(bytes, name); return { vtf: bytes, keptAlpha: false }; }
    const img = await decode(bytes, ext);
    let flags = 0, keptAlpha = false;
    if (original) {
      const old = decodeVtf(original, name);
      flags = old.info.flags;
      if (opaque(img.data) && !opaque(old.data)) {
        const mask = resize(old, img.width, img.height).data;
        for (let i = 3; i < mask.length; i += 4) img.data[i] = mask[i]!;
        keptAlpha = true;
      }
    }
    return { vtf: encodeVtf(img as DecodedImage, flags), keptAlpha };
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new ModelError('Image illisible', `${name} n’a pas pu être lue.`, 'Utilisez une image PNG, JPG, BMP, WebP, TGA (24 ou 32 bits) ou VTF.');
  }
}
