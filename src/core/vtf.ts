/** Lecture des textures .vtf (7.0 à 7.5) et décompression vers RGBA 8 bits. */
import { BinaryReader } from './binary.ts';
import { ModelError } from './errors.ts';

export const FORMAT_NAMES = [
  'RGBA8888', 'ABGR8888', 'RGB888', 'BGR888', 'RGB565', 'I8', 'IA88', 'P8', 'A8', 'RGB888_BLUESCREEN', 'BGR888_BLUESCREEN',
  'ARGB8888', 'BGRA8888', 'DXT1', 'DXT3', 'DXT5', 'BGRX8888', 'BGR565', 'BGRX5551', 'BGRA4444', 'DXT1_ONEBITALPHA', 'BGRA5551',
  'UV88', 'UVWQ8888', 'RGBA16161616F', 'RGBA16161616', 'UVLX8888',
] as const;
const BYTES_PER_PIXEL: Record<number, number> = { 0: 4, 1: 4, 2: 3, 3: 3, 4: 2, 5: 1, 6: 2, 8: 1, 9: 3, 10: 3, 11: 4, 12: 4, 16: 4, 17: 2, 18: 2, 19: 2, 21: 2, 22: 2, 23: 4, 24: 8, 25: 8, 26: 4 };
const DXT1 = 13, DXT3 = 14, DXT5 = 15, DXT1A = 20;

export interface VtfInfo {
  version: string; width: number; height: number; depth: number; frames: number; faces: number; mips: number;
  flags: number; format: number; formatName: string; hasAlpha: boolean; imageOffset: number;
}
export interface DecodedImage { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer>; }

export const VTF_CLAMPS = 0x4, VTF_CLAMPT = 0x8;

export function imageSize(format: number, w: number, h: number): number {
  if (format === DXT1 || format === DXT1A) return Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 8;
  if (format === DXT3 || format === DXT5) return Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 16;
  const bpp = BYTES_PER_PIXEL[format];
  if (!bpp) throw new ModelError('Format de texture non pris en charge', `Format d’image VTF n° ${format} inconnu.`);
  return w * h * bpp;
}

export function parseVtfInfo(bytes: Uint8Array, label: string): VtfInfo {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== 'VTF') throw new ModelError('Texture illisible', `${label} n’est pas une texture VTF valide.`);
  const major = r.u32(4), minor = r.u32(8), headerSize = r.u32(12);
  if (major !== 7 || minor > 5) throw new ModelError('Version VTF incompatible', `${label} utilise la version ${major}.${minor} du format VTF.`);
  const flags = r.u32(20), format = r.i32(52), startFrame = r.u16(26);
  const lowFormat = r.i32(57), lowW = r.u8(61), lowH = r.u8(62);
  let imageOffset = headerSize + (lowFormat >= 0 && lowW && lowH ? imageSize(lowFormat, lowW, lowH) : 0);
  if (minor >= 3) {
    const n = r.u32(68);
    for (let i = 0; i < Math.min(n, 32); i++) if ((r.u32(80 + i * 8) & 0xffffff) === 0x30) imageOffset = r.u32(84 + i * 8);
  }
  return {
    version: `${major}.${minor}`, width: r.u16(16), height: r.u16(18), depth: minor >= 2 ? Math.max(1, r.u16(63)) : 1,
    frames: Math.max(1, r.u16(24)), faces: flags & 0x4000 ? (minor < 5 && startFrame !== 0xffff ? 7 : 6) : 1, mips: Math.max(1, r.u8(56)),
    flags, format, formatName: FORMAT_NAMES[format] ?? `inconnu (${format})`, hasAlpha: (flags & 0x3000) !== 0, imageOffset,
  };
}

/** Décode une image. `maxSize` permet de choisir un niveau de mip plus petit (vignettes). */
export function decodeVtf(bytes: Uint8Array, label: string, frame = 0, maxSize = Infinity): DecodedImage & { info: VtfInfo } {
  const info = parseVtfInfo(bytes, label);
  let mip = 0;
  while (mip < info.mips - 1 && Math.max(info.width >> mip, info.height >> mip) > maxSize) mip++;
  let offset = info.imageOffset;
  const dim = (v: number, m: number): number => Math.max(1, v >> m);
  // Les mips sont stockés du plus petit au plus grand.
  for (let m = info.mips - 1; m > mip; m--) offset += imageSize(info.format, dim(info.width, m), dim(info.height, m)) * dim(info.depth, m) * info.frames * info.faces;
  const width = dim(info.width, mip), height = dim(info.height, mip), size = imageSize(info.format, width, height);
  offset += Math.min(frame, info.frames - 1) * info.faces * size * dim(info.depth, mip);
  if (offset + size > bytes.length) throw new ModelError('Texture incomplète', `${label} est tronquée : des données d’image manquent.`, 'Récupérez une nouvelle copie de la texture.');
  return { info, width, height, data: decodePixels(bytes.subarray(offset, offset + size), info.format, width, height) };
}

function decodePixels(s: Uint8Array, format: number, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  if (format === DXT1 || format === DXT1A || format === DXT3 || format === DXT5) { decodeDxt(s, format, w, h, out); return out; }
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength), n = w * h;
  const put = (i: number, r: number, g: number, b: number, a: number): void => { out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = a; };
  const swizzle = (stride: number, ro: number, go: number, bo: number, ao: number): void => { for (let i = 0; i < n; i++) put(i, s[i * stride + ro]!, s[i * stride + go]!, s[i * stride + bo]!, ao < 0 ? 255 : s[i * stride + ao]!); };
  const five = (x: number): number => (x * 255) / 31, six = (x: number): number => (x * 255) / 63;
  switch (format) {
    case 0: swizzle(4, 0, 1, 2, 3); break;
    case 1: swizzle(4, 3, 2, 1, 0); break;
    case 2: case 9: swizzle(3, 0, 1, 2, -1); break;
    case 3: case 10: swizzle(3, 2, 1, 0, -1); break;
    case 5: swizzle(1, 0, 0, 0, -1); break;
    case 6: swizzle(2, 0, 0, 0, 1); break;
    case 8: for (let i = 0; i < n; i++) put(i, 255, 255, 255, s[i]!); break;
    case 11: swizzle(4, 1, 2, 3, 0); break;
    case 12: swizzle(4, 2, 1, 0, 3); break;
    case 16: swizzle(4, 2, 1, 0, -1); break;
    case 4: for (let i = 0; i < n; i++) { const c = v.getUint16(i * 2, true); put(i, five(c & 31), six((c >> 5) & 63), five(c >> 11), 255); } break;
    case 17: for (let i = 0; i < n; i++) { const c = v.getUint16(i * 2, true); put(i, five(c >> 11), six((c >> 5) & 63), five(c & 31), 255); } break;
    case 18: case 21: for (let i = 0; i < n; i++) { const c = v.getUint16(i * 2, true); put(i, five((c >> 10) & 31), five((c >> 5) & 31), five(c & 31), format === 18 || c >> 15 ? 255 : 0); } break;
    case 19: for (let i = 0; i < n; i++) { const c = v.getUint16(i * 2, true); put(i, ((c >> 8) & 15) * 17, ((c >> 4) & 15) * 17, (c & 15) * 17, (c >> 12) * 17); } break;
    case 22: for (let i = 0; i < n; i++) put(i, v.getInt8(i * 2) + 128, v.getInt8(i * 2 + 1) + 128, 255, 255); break;
    case 23: case 26: for (let i = 0; i < n; i++) put(i, v.getInt8(i * 4) + 128, v.getInt8(i * 4 + 1) + 128, v.getInt8(i * 4 + 2) + 128, 255); break;
    case 25: for (let i = 0; i < n; i++) put(i, s[i * 8 + 1]!, s[i * 8 + 3]!, s[i * 8 + 5]!, s[i * 8 + 7]!); break;
    case 24: for (let i = 0; i < n; i++) { const c = (k: number): number => 255 * Math.min(1, half(v.getUint16(i * 8 + k * 2, true))) ** (1 / 2.2); put(i, c(0), c(1), c(2), 255); } break;
    default: throw new ModelError('Format de texture non pris en charge', `Le format ${FORMAT_NAMES[format] ?? format} ne peut pas être affiché.`);
  }
  return out;
}

/** Flottant 16 bits de Source. */
export function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  if (e === 0) return (s * m) / 1024 / 16384;
  if (e === 31) return m ? 0 : s * 65504;
  return s * 2 ** (e - 15) * (1 + m / 1024);
}

function decodeDxt(s: Uint8Array, format: number, w: number, h: number, out: Uint8ClampedArray): void {
  const isDxt1 = format === DXT1 || format === DXT1A;
  const palette = new Uint8Array(16), alpha = new Uint8Array(16), table = new Uint8Array(8);
  let p = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      alpha.fill(255);
      if (format === DXT3) {
        for (let i = 0; i < 8; i++) { alpha[i * 2] = (s[p + i]! & 15) * 17; alpha[i * 2 + 1] = (s[p + i]! >> 4) * 17; }
        p += 8;
      } else if (format === DXT5) {
        const a0 = s[p]!, a1 = s[p + 1]!;
        table[0] = a0; table[1] = a1;
        if (a0 > a1) for (let i = 1; i < 7; i++) table[i + 1] = ((7 - i) * a0 + i * a1) / 7;
        else { for (let i = 1; i < 5; i++) table[i + 1] = ((5 - i) * a0 + i * a1) / 5; table[6] = 0; table[7] = 255; }
        for (let half8 = 0; half8 < 2; half8++) {
          let bits = s[p + 2 + half8 * 3]! | (s[p + 3 + half8 * 3]! << 8) | (s[p + 4 + half8 * 3]! << 16);
          for (let i = 0; i < 8; i++) { alpha[half8 * 8 + i] = table[bits & 7]!; bits >>= 3; }
        }
        p += 8;
      }
      const c0 = s[p]! | (s[p + 1]! << 8), c1 = s[p + 2]! | (s[p + 3]! << 8);
      for (let k = 0; k < 2; k++) {
        const c = k ? c1 : c0, r5 = c >> 11, g6 = (c >> 5) & 63, b5 = c & 31;
        palette[k * 4] = (r5 << 3) | (r5 >> 2); palette[k * 4 + 1] = (g6 << 2) | (g6 >> 4); palette[k * 4 + 2] = (b5 << 3) | (b5 >> 2); palette[k * 4 + 3] = 255;
      }
      const four = !isDxt1 || c0 > c1;
      for (let k = 0; k < 3; k++) {
        const a = palette[k]!, b = palette[4 + k]!;
        palette[8 + k] = four ? (2 * a + b) / 3 : (a + b) / 2;
        palette[12 + k] = four ? (a + 2 * b) / 3 : 0;
      }
      palette[11] = 255; palette[15] = four ? 255 : 0;
      for (let y = 0; y < 4; y++) {
        const row = s[p + 4 + y]!;
        if (by + y >= h) continue;
        for (let x = 0; x < 4 && bx + x < w; x++) {
          const q = ((row >> (x * 2)) & 3) * 4, o = ((by + y) * w + bx + x) * 4;
          out[o] = palette[q]!; out[o + 1] = palette[q + 1]!; out[o + 2] = palette[q + 2]!;
          out[o + 3] = isDxt1 ? palette[q + 3]! : alpha[y * 4 + x]!;
        }
      }
      p += 8;
    }
  }
}
