/** Écriture de textures VTF 7.2 en BGRA8888 (sans perte), avec tous les mipmaps. */
import type { DecodedImage } from './vtf.ts';

const pow2 = (n: number): number => Math.min(4096, 2 ** Math.round(Math.log2(Math.max(1, n))));

/** Redimensionne par moyenne de zone (réduction) ou interpolation bilinéaire (agrandissement). */
export function resize(img: DecodedImage, w: number, h: number): DecodedImage {
  if (img.width === w && img.height === h) return img;
  const out = new Uint8ClampedArray(w * h * 4), sx = img.width / w, sy = img.height / h;
  const span = (i: number, s: number, max: number): [number, number, number] => {
    if (s > 1) { const a = Math.floor(i * s); return [a, Math.max(a + 1, Math.min(max, Math.ceil((i + 1) * s))), -1]; }
    const c = Math.max(0, Math.min(max - 1, (i + 0.5) * s - 0.5)), a = Math.floor(c);
    return [a, Math.min(max, a + 2), c - a];
  };
  for (let y = 0; y < h; y++) {
    const [y0, y1, fy] = span(y, sy, img.height);
    for (let x = 0; x < w; x++) {
      const [x0, x1, fx] = span(x, sx, img.width), sum = [0, 0, 0, 0];
      let total = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        const k = (fx < 0 ? 1 : x1 - x0 < 2 ? 1 : u === x0 ? 1 - fx : fx) * (fy < 0 ? 1 : y1 - y0 < 2 ? 1 : v === y0 ? 1 - fy : fy), o = (v * img.width + u) * 4;
        total += k;
        for (let c = 0; c < 4; c++) sum[c]! += img.data[o + c]! * k;
      }
      for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = sum[c]! / (total || 1);
    }
  }
  return { width: w, height: h, data: out };
}

export function encodeVtf(source: DecodedImage, flags = 0): Uint8Array {
  let img = resize(source, pow2(source.width), pow2(source.height));
  const mips = [img];
  while (img.width > 1 || img.height > 1) mips.push((img = resize(img, Math.max(1, img.width >> 1), Math.max(1, img.height >> 1))));
  const header = 80, out = new Uint8Array(header + mips.reduce((n, m) => n + m.data.length, 0)), v = new DataView(out.buffer);
  out.set([0x56, 0x54, 0x46, 0]);
  v.setUint32(4, 7, true); v.setUint32(8, 2, true); v.setUint32(12, header, true);
  v.setUint16(16, mips[0]!.width, true); v.setUint16(18, mips[0]!.height, true);
  let alpha = false;
  const base = mips[0]!.data, avg = [0, 0, 0];
  for (let i = 0; i < base.length; i += 4) { if (base[i + 3]! < 255) alpha = true; for (let c = 0; c < 3; c++) avg[c]! += (base[i + c]! / 255) ** 2.2; }
  v.setUint32(20, (flags & 0xc) | 0x10 | (alpha ? 0x2000 : 0), true);
  v.setUint16(24, 1, true);
  avg.forEach((a, c) => v.setFloat32(32 + c * 4, a / (base.length / 4), true));
  v.setFloat32(48, 1, true); v.setInt32(52, 12, true); out[56] = mips.length;
  v.setInt32(57, -1, true); v.setUint16(63, 1, true);
  let at = header;
  for (const m of mips.reverse()) for (let i = 0; i < m.data.length; i += 4, at += 4) { out[at] = m.data[i + 2]!; out[at + 1] = m.data[i + 1]!; out[at + 2] = m.data[i]!; out[at + 3] = m.data[i + 3]!; }
  return out;
}
