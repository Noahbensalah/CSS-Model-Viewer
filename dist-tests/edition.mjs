// src/core/math.ts
function concat(a, ao, b, bo, out, oo) {
  for (let r = 0; r < 3; r++) {
    const a0 = a[ao + r * 4], a12 = a[ao + r * 4 + 1], a22 = a[ao + r * 4 + 2], a3 = a[ao + r * 4 + 3];
    out[oo + r * 4] = a0 * b[bo] + a12 * b[bo + 4] + a22 * b[bo + 8];
    out[oo + r * 4 + 1] = a0 * b[bo + 1] + a12 * b[bo + 5] + a22 * b[bo + 9];
    out[oo + r * 4 + 2] = a0 * b[bo + 2] + a12 * b[bo + 6] + a22 * b[bo + 10];
    out[oo + r * 4 + 3] = a0 * b[bo + 3] + a12 * b[bo + 7] + a22 * b[bo + 11] + a3;
  }
}
function invertRigid(m, mo, out, oo) {
  const x = m[mo + 3], y = m[mo + 7], z = m[mo + 11];
  for (let r = 0; r < 3; r++) {
    const c0 = m[mo + r], c1 = m[mo + 4 + r], c2 = m[mo + 8 + r];
    out[oo + r * 4] = c0;
    out[oo + r * 4 + 1] = c1;
    out[oo + r * 4 + 2] = c2;
    out[oo + r * 4 + 3] = -(c0 * x + c1 * y + c2 * z);
  }
}
function quatPosToMat(q, qo, p, po, out, oo) {
  const x = q[qo], y = q[qo + 1], z = q[qo + 2], w = q[qo + 3];
  out[oo] = 1 - 2 * y * y - 2 * z * z;
  out[oo + 4] = 2 * x * y + 2 * w * z;
  out[oo + 8] = 2 * x * z - 2 * w * y;
  out[oo + 1] = 2 * x * y - 2 * w * z;
  out[oo + 5] = 1 - 2 * x * x - 2 * z * z;
  out[oo + 9] = 2 * y * z + 2 * w * x;
  out[oo + 2] = 2 * x * z + 2 * w * y;
  out[oo + 6] = 2 * y * z - 2 * w * x;
  out[oo + 10] = 1 - 2 * x * x - 2 * y * y;
  out[oo + 3] = p[po];
  out[oo + 7] = p[po + 1];
  out[oo + 11] = p[po + 2];
}
function matToQuat(m, o) {
  const m00 = m[o], m01 = m[o + 1], m02 = m[o + 2];
  const m10 = m[o + 4], m11 = m[o + 5], m12 = m[o + 6];
  const m20 = m[o + 8], m21 = m[o + 9], m22 = m[o + 10];
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s2 = Math.sqrt(t + 1) * 2;
    return [(m21 - m12) / s2, (m02 - m20) / s2, (m10 - m01) / s2, s2 / 4];
  }
  if (m00 > m11 && m00 > m22) {
    const s2 = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [s2 / 4, (m01 + m10) / s2, (m02 + m20) / s2, (m21 - m12) / s2];
  }
  if (m11 > m22) {
    const s2 = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s2, s2 / 4, (m12 + m21) / s2, (m02 - m20) / s2];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}
function eulerToQuat(x, y, z, out, o) {
  const sr = Math.sin(x / 2), cr = Math.cos(x / 2);
  const sp = Math.sin(y / 2), cp = Math.cos(y / 2);
  const sy = Math.sin(z / 2), cy = Math.cos(z / 2);
  out[o] = sr * cp * cy - cr * sp * sy;
  out[o + 1] = cr * sp * cy + sr * cp * sy;
  out[o + 2] = cr * cp * sy - sr * sp * cy;
  out[o + 3] = cr * cp * cy + sr * sp * sy;
}
function quatNormalize(q, o) {
  const l = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]);
  if (l > 0) for (let i = 0; i < 4; i++) q[o + i] = q[o + i] / l;
}
function quatAlign(p, po, q, qo) {
  let a = 0, b = 0;
  for (let i = 0; i < 4; i++) {
    a += (p[po + i] - q[qo + i]) ** 2;
    b += (p[po + i] + q[qo + i]) ** 2;
  }
  if (a > b) for (let i = 0; i < 4; i++) q[qo + i] = -q[qo + i];
}
function quatBlend(p, po, q, qo, t, out, oo) {
  const dot = p[po] * q[qo] + p[po + 1] * q[qo + 1] + p[po + 2] * q[qo + 2] + p[po + 3] * q[qo + 3];
  const sign = dot < 0 ? -1 : 1;
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i] * (1 - t) + sign * q[qo + i] * t;
  quatNormalize(out, oo);
}
function quatSlerp(p, po, q, qo, t, out, oo) {
  let dot = p[po] * q[qo] + p[po + 1] * q[qo + 1] + p[po + 2] * q[qo + 2] + p[po + 3] * q[qo + 3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.abs(dot);
  let a = 1 - t, b = t;
  if (dot < 0.9999) {
    const omega = Math.acos(dot), s = Math.sin(omega);
    a = Math.sin((1 - t) * omega) / s;
    b = Math.sin(t * omega) / s;
  }
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i] * a + sign * q[qo + i] * b;
  quatNormalize(out, oo);
}
function quatMul(p, q) {
  const px = p[0], py = p[1], pz = p[2], pw = p[3];
  let qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  if (px * qx + py * qy + pz * qz + pw * qw < 0) {
    qx = -qx;
    qy = -qy;
    qz = -qz;
    qw = -qw;
  }
  return [
    px * qw + py * qz - pz * qy + pw * qx,
    -px * qz + py * qw + pz * qx + pw * qy,
    px * qy - py * qx + pz * qw + pw * qz,
    -px * qx - py * qy - pz * qz + pw * qw
  ];
}
function quatScale(p, t) {
  const len = Math.min(Math.hypot(p[0], p[1], p[2]), 1);
  const sinsom = Math.sin(Math.asin(len) * t);
  const k = sinsom / (len + 1e-10);
  const w = Math.sqrt(Math.max(0, 1 - sinsom * sinsom));
  return [p[0] * k, p[1] * k, p[2] * k, p[3] < 0 ? -w : w];
}

// src/core/errors.ts
var ModelError = class extends Error {
  constructor(title, message, hint = "") {
    super(message);
    this.title = title;
    this.hint = hint;
    this.name = "ModelError";
  }
  title;
  hint;
};

// src/core/binary.ts
var ascii = new TextDecoder("windows-1252");
var BinaryReader = class {
  constructor(bytes, label) {
    this.bytes = bytes;
    this.label = label;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.length = bytes.byteLength;
  }
  bytes;
  label;
  view;
  length;
  /** Vérifie qu'un bloc est entièrement contenu dans le fichier. */
  need(offset, size) {
    if (!(offset >= 0 && size >= 0 && offset + size <= this.length)) {
      throw new ModelError(
        "Fichier endommag\xE9 ou incomplet",
        `Le fichier ${this.label} s'arr\xEAte avant la fin attendue de ses donn\xE9es.`,
        "R\xE9cup\xE9rez une nouvelle copie du fichier : celle-ci est probablement tronqu\xE9e."
      );
    }
  }
  /** Vérifie un tableau et renvoie son nombre d'éléments. */
  table(offset, count2, stride) {
    if (count2 === 0) return 0;
    this.need(offset, count2 * stride);
    return count2;
  }
  u8(o) {
    this.need(o, 1);
    return this.view.getUint8(o);
  }
  u16(o) {
    this.need(o, 2);
    return this.view.getUint16(o, true);
  }
  i16(o) {
    this.need(o, 2);
    return this.view.getInt16(o, true);
  }
  u32(o) {
    this.need(o, 4);
    return this.view.getUint32(o, true);
  }
  i32(o) {
    this.need(o, 4);
    return this.view.getInt32(o, true);
  }
  f32(o) {
    this.need(o, 4);
    return this.view.getFloat32(o, true);
  }
  floats(o, n) {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getFloat32(o + i * 4, true));
  }
  ints(o, n) {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getInt32(o + i * 4, true));
  }
  vec3(o) {
    return this.floats(o, 3);
  }
  quat(o) {
    return this.floats(o, 4);
  }
  /** Chaîne terminée par un octet nul. */
  cstr(o, max = 1024) {
    if (o < 0 || o >= this.length) return "";
    let end = o;
    const limit = Math.min(this.length, o + max);
    while (end < limit && this.bytes[end] !== 0) end++;
    return ascii.decode(this.bytes.subarray(o, end));
  }
};
var decodeText = (bytes) => bytes[0] === 255 && bytes[1] === 254 ? new TextDecoder("utf-16le").decode(bytes) : new TextDecoder("utf-8").decode(bytes);

// src/core/vtf.ts
var FORMAT_NAMES = [
  "RGBA8888",
  "ABGR8888",
  "RGB888",
  "BGR888",
  "RGB565",
  "I8",
  "IA88",
  "P8",
  "A8",
  "RGB888_BLUESCREEN",
  "BGR888_BLUESCREEN",
  "ARGB8888",
  "BGRA8888",
  "DXT1",
  "DXT3",
  "DXT5",
  "BGRX8888",
  "BGR565",
  "BGRX5551",
  "BGRA4444",
  "DXT1_ONEBITALPHA",
  "BGRA5551",
  "UV88",
  "UVWQ8888",
  "RGBA16161616F",
  "RGBA16161616",
  "UVLX8888"
];
var BYTES_PER_PIXEL = { 0: 4, 1: 4, 2: 3, 3: 3, 4: 2, 5: 1, 6: 2, 8: 1, 9: 3, 10: 3, 11: 4, 12: 4, 16: 4, 17: 2, 18: 2, 19: 2, 21: 2, 22: 2, 23: 4, 24: 8, 25: 8, 26: 4 };
var DXT1 = 13;
var DXT3 = 14;
var DXT5 = 15;
var DXT1A = 20;
function imageSize(format, w, h) {
  if (format === DXT1 || format === DXT1A) return Math.max(1, w + 3 >> 2) * Math.max(1, h + 3 >> 2) * 8;
  if (format === DXT3 || format === DXT5) return Math.max(1, w + 3 >> 2) * Math.max(1, h + 3 >> 2) * 16;
  const bpp = BYTES_PER_PIXEL[format];
  if (!bpp) throw new ModelError("Format de texture non pris en charge", `Format d\u2019image VTF n\xB0 ${format} inconnu.`);
  return w * h * bpp;
}
function parseVtfInfo(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== "VTF") throw new ModelError("Texture illisible", `${label} n\u2019est pas une texture VTF valide.`);
  const major = r.u32(4), minor = r.u32(8), headerSize = r.u32(12);
  if (major !== 7 || minor > 5) throw new ModelError("Version VTF incompatible", `${label} utilise la version ${major}.${minor} du format VTF.`);
  const flags = r.u32(20), format = r.i32(52), startFrame = r.u16(26);
  const lowFormat = r.i32(57), lowW = r.u8(61), lowH = r.u8(62);
  let imageOffset = headerSize + (lowFormat >= 0 && lowW && lowH ? imageSize(lowFormat, lowW, lowH) : 0);
  if (minor >= 3) {
    const n = r.u32(68);
    for (let i = 0; i < Math.min(n, 32); i++) if ((r.u32(80 + i * 8) & 16777215) === 48) imageOffset = r.u32(84 + i * 8);
  }
  return {
    version: `${major}.${minor}`,
    width: r.u16(16),
    height: r.u16(18),
    depth: minor >= 2 ? Math.max(1, r.u16(63)) : 1,
    frames: Math.max(1, r.u16(24)),
    faces: flags & 16384 ? minor < 5 && startFrame !== 65535 ? 7 : 6 : 1,
    mips: Math.max(1, r.u8(56)),
    flags,
    format,
    formatName: FORMAT_NAMES[format] ?? `inconnu (${format})`,
    hasAlpha: (flags & 12288) !== 0,
    imageOffset
  };
}
function decodeVtf(bytes, label, frame = 0, maxSize = Infinity) {
  const info = parseVtfInfo(bytes, label);
  let mip = 0;
  while (mip < info.mips - 1 && Math.max(info.width >> mip, info.height >> mip) > maxSize) mip++;
  let offset = info.imageOffset;
  const dim = (v, m) => Math.max(1, v >> m);
  for (let m = info.mips - 1; m > mip; m--) offset += imageSize(info.format, dim(info.width, m), dim(info.height, m)) * dim(info.depth, m) * info.frames * info.faces;
  const width = dim(info.width, mip), height = dim(info.height, mip), size = imageSize(info.format, width, height);
  offset += Math.min(frame, info.frames - 1) * info.faces * size * dim(info.depth, mip);
  if (offset + size > bytes.length) throw new ModelError("Texture incompl\xE8te", `${label} est tronqu\xE9e : des donn\xE9es d\u2019image manquent.`, "R\xE9cup\xE9rez une nouvelle copie de la texture.");
  return { info, width, height, data: decodePixels(bytes.subarray(offset, offset + size), info.format, width, height) };
}
function decodePixels(s, format, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  if (format === DXT1 || format === DXT1A || format === DXT3 || format === DXT5) {
    decodeDxt(s, format, w, h, out);
    return out;
  }
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength), n = w * h;
  const put = (i, r, g, b, a) => {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = a;
  };
  const swizzle = (stride, ro, go, bo, ao) => {
    for (let i = 0; i < n; i++) put(i, s[i * stride + ro], s[i * stride + go], s[i * stride + bo], ao < 0 ? 255 : s[i * stride + ao]);
  };
  const five = (x) => x * 255 / 31, six = (x) => x * 255 / 63;
  switch (format) {
    case 0:
      swizzle(4, 0, 1, 2, 3);
      break;
    case 1:
      swizzle(4, 3, 2, 1, 0);
      break;
    case 2:
    case 9:
      swizzle(3, 0, 1, 2, -1);
      break;
    case 3:
    case 10:
      swizzle(3, 2, 1, 0, -1);
      break;
    case 5:
      swizzle(1, 0, 0, 0, -1);
      break;
    case 6:
      swizzle(2, 0, 0, 0, 1);
      break;
    case 8:
      for (let i = 0; i < n; i++) put(i, 255, 255, 255, s[i]);
      break;
    case 11:
      swizzle(4, 1, 2, 3, 0);
      break;
    case 12:
      swizzle(4, 2, 1, 0, 3);
      break;
    case 16:
      swizzle(4, 2, 1, 0, -1);
      break;
    case 4:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c & 31), six(c >> 5 & 63), five(c >> 11), 255);
      }
      break;
    case 17:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c >> 11), six(c >> 5 & 63), five(c & 31), 255);
      }
      break;
    case 18:
    case 21:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c >> 10 & 31), five(c >> 5 & 31), five(c & 31), format === 18 || c >> 15 ? 255 : 0);
      }
      break;
    case 19:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, (c >> 8 & 15) * 17, (c >> 4 & 15) * 17, (c & 15) * 17, (c >> 12) * 17);
      }
      break;
    case 22:
      for (let i = 0; i < n; i++) put(i, v.getInt8(i * 2) + 128, v.getInt8(i * 2 + 1) + 128, 255, 255);
      break;
    case 23:
    case 26:
      for (let i = 0; i < n; i++) put(i, v.getInt8(i * 4) + 128, v.getInt8(i * 4 + 1) + 128, v.getInt8(i * 4 + 2) + 128, 255);
      break;
    case 25:
      for (let i = 0; i < n; i++) put(i, s[i * 8 + 1], s[i * 8 + 3], s[i * 8 + 5], s[i * 8 + 7]);
      break;
    case 24:
      for (let i = 0; i < n; i++) {
        const c = (k) => 255 * Math.min(1, half(v.getUint16(i * 8 + k * 2, true))) ** (1 / 2.2);
        put(i, c(0), c(1), c(2), 255);
      }
      break;
    default:
      throw new ModelError("Format de texture non pris en charge", `Le format ${FORMAT_NAMES[format] ?? format} ne peut pas \xEAtre affich\xE9.`);
  }
  return out;
}
function half(h) {
  const s = h & 32768 ? -1 : 1, e = h >> 10 & 31, m = h & 1023;
  if (e === 0) return s * m / 1024 / 16384;
  if (e === 31) return m ? 0 : s * 65504;
  return s * 2 ** (e - 15) * (1 + m / 1024);
}
function decodeDxt(s, format, w, h, out) {
  const isDxt1 = format === DXT1 || format === DXT1A;
  const palette = new Uint8Array(16), alpha = new Uint8Array(16), table = new Uint8Array(8);
  let p = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      alpha.fill(255);
      if (format === DXT3) {
        for (let i = 0; i < 8; i++) {
          alpha[i * 2] = (s[p + i] & 15) * 17;
          alpha[i * 2 + 1] = (s[p + i] >> 4) * 17;
        }
        p += 8;
      } else if (format === DXT5) {
        const a0 = s[p], a12 = s[p + 1];
        table[0] = a0;
        table[1] = a12;
        if (a0 > a12) for (let i = 1; i < 7; i++) table[i + 1] = ((7 - i) * a0 + i * a12) / 7;
        else {
          for (let i = 1; i < 5; i++) table[i + 1] = ((5 - i) * a0 + i * a12) / 5;
          table[6] = 0;
          table[7] = 255;
        }
        for (let half8 = 0; half8 < 2; half8++) {
          let bits = s[p + 2 + half8 * 3] | s[p + 3 + half8 * 3] << 8 | s[p + 4 + half8 * 3] << 16;
          for (let i = 0; i < 8; i++) {
            alpha[half8 * 8 + i] = table[bits & 7];
            bits >>= 3;
          }
        }
        p += 8;
      }
      const c0 = s[p] | s[p + 1] << 8, c1 = s[p + 2] | s[p + 3] << 8;
      for (let k = 0; k < 2; k++) {
        const c = k ? c1 : c0, r5 = c >> 11, g6 = c >> 5 & 63, b5 = c & 31;
        palette[k * 4] = r5 << 3 | r5 >> 2;
        palette[k * 4 + 1] = g6 << 2 | g6 >> 4;
        palette[k * 4 + 2] = b5 << 3 | b5 >> 2;
        palette[k * 4 + 3] = 255;
      }
      const four = !isDxt1 || c0 > c1;
      for (let k = 0; k < 3; k++) {
        const a = palette[k], b = palette[4 + k];
        palette[8 + k] = four ? (2 * a + b) / 3 : (a + b) / 2;
        palette[12 + k] = four ? (a + 2 * b) / 3 : 0;
      }
      palette[11] = 255;
      palette[15] = four ? 255 : 0;
      for (let y = 0; y < 4; y++) {
        const row = s[p + 4 + y];
        if (by + y >= h) continue;
        for (let x = 0; x < 4 && bx + x < w; x++) {
          const q = (row >> x * 2 & 3) * 4, o = ((by + y) * w + bx + x) * 4;
          out[o] = palette[q];
          out[o + 1] = palette[q + 1];
          out[o + 2] = palette[q + 2];
          out[o + 3] = isDxt1 ? palette[q + 3] : alpha[y * 4 + x];
        }
      }
      p += 8;
    }
  }
}

// src/animation/decoder.ts
var RAWPOS = 1;
var RAWROT = 2;
var ANIMPOS = 4;
var ANIMROT = 8;
var DELTA = 16;
var RAWROT2 = 32;
var BONE_FIXED_ALIGNMENT = 1048576;
function locate(mdl, ani, anim, frame) {
  if (anim.disabled) return null;
  let block = anim.animBlock, index = anim.animIndex, local = frame;
  const r = mdl.reader;
  if (anim.sectionFrames > 0) {
    let section;
    if (anim.numFrames > anim.sectionFrames && frame === anim.numFrames - 1) {
      local = 0;
      section = Math.floor(anim.numFrames / anim.sectionFrames) + 1;
    } else {
      section = Math.floor(frame / anim.sectionFrames);
      local = frame - section * anim.sectionFrames;
    }
    const o = anim.offset + anim.sectionIndex + section * 8;
    block = r.i32(o);
    index = r.i32(o + 4);
  }
  if (block === -1) return null;
  if (block === 0) return { view: r.view, offset: anim.offset + index, frame: local };
  const b = mdl.animBlocks[block];
  if (!ani || !b) return null;
  return { view: new DataView(ani.buffer, ani.byteOffset, ani.byteLength), offset: b.start + index, frame: local };
}
var pair = new Float64Array(2);
function extract(v, start, frame, scale) {
  let p = start, k = frame;
  for (; ; ) {
    const total3 = v.getUint8(p + 1);
    if (total3 === 0) {
      pair[0] = pair[1] = 0;
      return;
    }
    if (total3 > k) break;
    k -= total3;
    p += (v.getUint8(p) + 1) * 2;
  }
  const valid = v.getUint8(p), total2 = v.getUint8(p + 1);
  const value = (i) => {
    const o = p + i * 2;
    return o + 2 <= v.byteLength ? v.getInt16(o, true) * scale : 0;
  };
  const first = value(valid > k ? k + 1 : valid);
  pair[0] = first;
  pair[1] = valid > k + 1 ? value(k + 2) : total2 > k + 1 || valid === 1 && total2 === 1 ? first : value(valid + 2);
}
var q1 = new Float64Array(4);
var q2 = new Float64Array(4);
var a1 = new Float64Array(3);
var a2 = new Float64Array(3);
var trackPos = new Float64Array(3);
var trackQuat = new Float64Array(4);
function forEachTrack(mdl, ani, anim, cycle, visit) {
  const exact = Math.max(0, Math.min(1, cycle)) * (anim.numFrames - 1);
  const whole = Math.floor(exact), s = exact - whole;
  const at = locate(mdl, ani, anim, whole);
  if (!at) return false;
  const { view: v, frame } = at;
  let o = at.offset;
  for (let guard = 0; guard < 512; guard++) {
    if (o < 0 || o + 4 > v.byteLength) return false;
    const index = v.getUint8(o), flags = v.getUint8(o + 1), next = v.getInt16(o + 2, true);
    const bone = mdl.bones[index];
    if (index === 255 || !bone) break;
    decodeRotation(v, o + 4, flags, bone, frame, s);
    decodePosition(v, o + 4, flags, bone, frame, s);
    visit(index, trackPos, trackQuat);
    if (next === 0) break;
    o += next;
  }
  return true;
}
function decodeRotation(v, data, flags, bone, frame, s) {
  const q = trackQuat;
  if (flags & RAWROT) {
    const z = v.getUint16(data + 4, true);
    q[0] = (v.getUint16(data, true) - 32768) / 32768;
    q[1] = (v.getUint16(data + 2, true) - 32768) / 32768;
    q[2] = ((z & 32767) - 16384) / 16384;
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (z & 32768 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (flags & RAWROT2) {
    const lo = v.getUint32(data, true), hi = v.getUint32(data + 4, true);
    const unpack = (x) => (x - 1048576) / 10485765e-1;
    q[0] = unpack(lo & 2097151);
    q[1] = unpack((lo >>> 21 | hi << 11) & 2097151);
    q[2] = unpack(hi >>> 10 & 2097151);
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (hi >>> 31 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (!(flags & ANIMROT)) {
    if (flags & DELTA) {
      q[0] = q[1] = q[2] = 0;
      q[3] = 1;
    } else q.set(bone.quat);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(data + i * 2, true);
    if (rel > 0) extract(v, data + rel, frame, bone.rotScale[i]);
    else pair.fill(0);
    const base = flags & DELTA ? 0 : bone.rot[i];
    a1[i] = pair[0] + base;
    a2[i] = pair[1] + base;
  }
  eulerToQuat(a1[0], a1[1], a1[2], q1, 0);
  if (s > 1e-3 && (a1[0] !== a2[0] || a1[1] !== a2[1] || a1[2] !== a2[2])) {
    eulerToQuat(a2[0], a2[1], a2[2], q2, 0);
    quatBlend(q1, 0, q2, 0, s, q, 0);
  } else q.set(q1);
  if (!(flags & DELTA) && bone.flags & BONE_FIXED_ALIGNMENT) quatAlign(bone.alignment, 0, q, 0);
}
function decodePosition(v, data, flags, bone, frame, s) {
  const p = trackPos;
  if (flags & RAWPOS) {
    const o2 = data + (flags & RAWROT ? 6 : 0) + (flags & RAWROT2 ? 8 : 0);
    for (let i = 0; i < 3; i++) p[i] = half(v.getUint16(o2 + i * 2, true));
    return;
  }
  if (!(flags & ANIMPOS)) {
    if (flags & DELTA) p.fill(0);
    else p.set(bone.pos);
    return;
  }
  const o = data + (flags & ANIMROT ? 6 : 0);
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(o + i * 2, true);
    if (rel > 0) extract(v, o + rel, frame, bone.posScale[i]);
    else pair.fill(0);
    p[i] = pair[0] * (1 - s) + pair[1] * s + (flags & DELTA ? 0 : bone.pos[i]);
  }
}

// src/animation/virtualModel.ts
var SEQ_LOOPING = 1;
var SEQ_DELTA = 4;
var SEQ_AUTOPLAY = 8;
var SEQ_POST = 16;
var SEQ_CYCLEPOSE = 128;
var SEQ_REALTIME = 256;
var SEQ_LOCAL = 512;
var SEQ_OVERRIDE = 2048;
function buildVirtualModel(sources) {
  const main = sources[0].mdl, bones = main.bones;
  const byName = new Map(bones.map((b) => [b.name.toLowerCase(), b.index]));
  const sequences = [], poseParameters = [];
  const seqByName = /* @__PURE__ */ new Map(), poseByName = /* @__PURE__ */ new Map();
  const groups = sources.map((source, g) => {
    const toMaster = Int16Array.from(source.mdl.bones, (b) => g === 0 ? b.index : byName.get(b.name.toLowerCase()) ?? -1);
    const fromMaster = new Int16Array(bones.length).fill(-1);
    toMaster.forEach((m, local) => {
      if (m >= 0) fromMaster[m] = local;
    });
    const poseMap = source.mdl.poseParameters.map((p) => {
      const key = p.name.toLowerCase();
      let i = poseByName.get(key);
      if (i === void 0) {
        i = poseParameters.push(p) - 1;
        poseByName.set(key, i);
      }
      return i;
    });
    const group = { source, toMaster, fromMaster, poseMap, sequenceMap: [] };
    group.sequenceMap = source.mdl.sequences.map((desc) => {
      const key = desc.name.toLowerCase(), existing = seqByName.get(key);
      if (existing !== void 0) {
        if (sequences[existing].desc.flags & SEQ_OVERRIDE) sequences[existing] = { index: existing, desc, group };
        return existing;
      }
      const index = sequences.length;
      sequences.push({ index, desc, group });
      seqByName.set(key, index);
      return index;
    });
    return group;
  });
  return { mdl: main, bones, groups, sequences, poseParameters };
}
function sequenceAnims(seq) {
  return seq.desc.blends.map((i) => seq.group.source.mdl.animations[i]).filter((a) => !!a);
}

// src/animation/pose.ts
var AL_SPLINE = 64;
var AL_XFADE = 128;
var AL_NOBLEND = 512;
var AL_LOCAL = 4096;
var AL_POSE = 16384;
var PROC_AXISINTERP = 1;
var PROC_QUATINTERP = 2;
var Pose = class {
  pos;
  quat;
  constructor(n) {
    this.pos = new Float64Array(n * 3);
    this.quat = new Float64Array(n * 4);
  }
};
var PoseEvaluator = class {
  constructor(model) {
    this.model = model;
    this.count = model.bones.length;
    this.boneToModel = new Float64Array(this.count * 12);
    this.poseValues = Float64Array.from(model.poseParameters, (p) => /^move_x$/i.test(p.name) ? p.end : p.start <= 0 && p.end >= 0 ? 0 : p.start);
    this.evaluate(null, 0, 0);
  }
  model;
  /** Matrices 3x4 os → modèle, une par os. */
  boneToModel;
  /** Valeurs des paramètres de pose, dans leurs unités d'origine (degrés, vitesse…). */
  poseValues;
  count;
  /** Durée d'une séquence en secondes, pondérée par le mélange courant. */
  timing(seq) {
    const anims = sequenceAnims(seq);
    if (!anims.length) return { frames: 1, fps: 30, duration: 0 };
    let cps = 0, frames = 0, fps = 0;
    for (const [index, w] of this.blendWeights(seq)) {
      const a = seq.group.source.mdl.animations[index];
      if (!a) continue;
      if (a.numFrames > 1) cps += w * a.fps / (a.numFrames - 1);
      if (a.numFrames > frames) {
        frames = a.numFrames;
        fps = a.fps;
      }
    }
    return { frames: Math.max(1, frames), fps: fps || 30, duration: cps > 0 ? 1 / cps : 0 };
  }
  autoplayCache = null;
  get autoplay() {
    return this.autoplayCache ??= this.model.sequences.filter((x) => x.desc.flags & SEQ_AUTOPLAY);
  }
  /** Calcule `boneToModel`. Une séquence nulle donne la pose de référence. */
  evaluate(seq, cycle, time) {
    const pose = this.bindPose();
    if (seq) {
      this.accumulate(pose, seq, cycle, 1, time, 0);
      for (const auto of this.autoplay) {
        if (auto === seq) continue;
        const { duration } = this.timing(auto);
        this.accumulate(pose, auto, duration > 0 ? time / duration % 1 : 0, 1, time, 0);
      }
    }
    this.toModelSpace(pose);
  }
  bindPose() {
    const p = new Pose(this.count);
    for (const b of this.model.bones) {
      p.pos.set(b.pos, b.index * 3);
      p.quat.set(b.quat, b.index * 4);
    }
    return p;
  }
  localParameter(seq, axis) {
    const d = seq.desc, size = d.groupSize[axis], global = seq.group.poseMap[d.paramIndex[axis]];
    if (size <= 1 || global === void 0) return [0, 0];
    const p = this.model.poseParameters[global];
    let value = this.poseValues[global];
    if (p.loop) {
      const wrap = (p.start + p.end) / 2 + p.loop / 2, shift = p.loop - wrap;
      value -= p.loop * Math.floor((value + shift) / p.loop);
    }
    if (d.poseKeys) {
      const key = (i3) => d.poseKeys[axis * d.groupSize[0] + i3] ?? 0;
      let i2 = 0;
      const rising = key(size - 1) >= key(0);
      while (i2 < size - 2 && (rising ? value > key(i2 + 1) : value < key(i2 + 1))) i2++;
      const span3 = key(i2 + 1) - key(i2);
      return [i2, span3 ? Math.max(0, Math.min(1, (value - key(i2)) / span3)) : 0];
    }
    const span2 = d.paramEnd[axis] - d.paramStart[axis];
    const s = (span2 ? Math.max(0, Math.min(1, (value - d.paramStart[axis]) / span2)) : 0) * (size - 1);
    const i = Math.min(size - 2, Math.floor(s));
    return [i, s - i];
  }
  /** Animations à mélanger et leurs poids (interpolation bilinéaire sur la grille). */
  blendWeights(seq) {
    const [i0, s0] = this.localParameter(seq, 0), [i1, s1] = this.localParameter(seq, 1);
    const { groupSize: [w, h], blends } = seq.desc;
    const at = (x, y) => blends[Math.min(y, h - 1) * w + Math.min(x, w - 1)];
    return [[at(i0, i1), (1 - s0) * (1 - s1)], [at(i0 + 1, i1), s0 * (1 - s1)], [at(i0, i1 + 1), (1 - s0) * s1], [at(i0 + 1, i1 + 1), s0 * s1]].filter((e) => e[1] > 1e-3);
  }
  single(seq, cycle, time) {
    const f = seq.desc.flags;
    if (f & SEQ_REALTIME) {
      const { duration } = this.timing(seq);
      cycle = duration ? time / duration % 1 : 0;
    } else if (f & SEQ_CYCLEPOSE) {
      const g = seq.group.poseMap[seq.desc.cyclePoseIndex], p = g === void 0 ? void 0 : this.model.poseParameters[g];
      cycle = p && p.end !== p.start ? (this.poseValues[g] - p.start) / (p.end - p.start) : 0;
    }
    if (cycle < 0 || cycle > 1) cycle = f & SEQ_LOOPING ? cycle - Math.floor(cycle) : Math.max(0, Math.min(1, cycle));
    let result = null, total2 = 0;
    for (const [anim, weight] of this.blendWeights(seq)) {
      const p = this.animation(seq, anim, cycle);
      total2 += weight;
      if (!result) {
        result = p;
        continue;
      }
      const t = weight / total2;
      for (let i = 0; i < this.count; i++) {
        quatBlend(result.quat, i * 4, p.quat, i * 4, t, result.quat, i * 4);
        for (let k = i * 3; k < i * 3 + 3; k++) result.pos[k] = result.pos[k] * (1 - t) + p.pos[k] * t;
      }
    }
    return result ?? this.bindPose();
  }
  animation(seq, index, cycle) {
    const { group, desc } = seq, mdl = group.source.mdl, anim = mdl.animations[index];
    const out = this.bindPose();
    if (!anim) return out;
    const delta = (anim.flags & SEQ_DELTA) !== 0;
    for (let i = 0; i < this.count; i++) {
      const j = group.fromMaster[i];
      if (j < 0 || !(desc.weights[j] > 0)) continue;
      if (delta) {
        out.pos.fill(0, i * 3, i * 3 + 3);
        out.quat.set([0, 0, 0, 1], i * 4);
      } else {
        out.pos.set(mdl.bones[j].pos, i * 3);
        out.quat.set(mdl.bones[j].quat, i * 4);
      }
    }
    forEachTrack(mdl, group.source.ani, anim, cycle, (bone, pos, quat) => {
      const i = group.toMaster[bone];
      if (i < 0 || !(desc.weights[bone] > 0)) return;
      out.pos.set(pos, i * 3);
      out.quat.set(quat, i * 4);
    });
    return out;
  }
  accumulate(target, seq, cycle, weight, time, depth) {
    if (depth > 8 || weight <= 0) return;
    const layer = this.single(seq, cycle, time);
    if (seq.desc.flags & SEQ_LOCAL) this.layers(layer, seq, cycle, 1, time, depth, true);
    this.combine(target, layer, seq, Math.min(1, weight));
    this.layers(target, seq, cycle, weight, time, depth, false);
  }
  layers(target, seq, cycle, weight, time, depth, local) {
    for (const l of seq.desc.autoLayers) {
      if ((l.flags & AL_LOCAL) !== 0 !== local) continue;
      const index = seq.group.sequenceMap[l.sequence], other = index === void 0 ? void 0 : this.model.sequences[index];
      if (!other) continue;
      let layerCycle = cycle, layerWeight = weight;
      if (l.start !== l.end) {
        const byPose = !local && (l.flags & AL_POSE) !== 0;
        const x = byPose ? this.poseValues[other.group.poseMap[l.pose] ?? -1] ?? 0 : cycle;
        if (x < l.start || x >= l.end) continue;
        let s = 1;
        if (x < l.peak && l.start !== l.peak) s = (x - l.start) / (l.peak - l.start);
        else if (x > l.tail && l.end !== l.tail) s = (l.end - x) / (l.end - l.tail);
        if (l.flags & AL_SPLINE) s = 3 * s * s - 2 * s * s * s;
        if (l.flags & AL_XFADE && x > l.tail) layerWeight = s * weight / (1 - weight + s * weight);
        else layerWeight = l.flags & AL_NOBLEND ? s : weight * s;
        if (!byPose) layerCycle = (cycle - l.start) / (l.end - l.start);
      }
      this.accumulate(target, other, layerCycle, layerWeight, time, depth + 1);
    }
  }
  /** SlerpBones : applique une couche (absolue ou additive) avec le poids de chaque os. */
  combine(a, b, seq, s) {
    const { flags, weights } = seq.desc, { fromMaster } = seq.group;
    for (let i = 0; i < this.count; i++) {
      const j = fromMaster[i], w = j >= 0 ? s * weights[j] : 0;
      if (w <= 0) continue;
      const q = i * 4, p = i * 3;
      if (flags & SEQ_DELTA) {
        const cur = a.quat.subarray(q, q + 4), add = quatScale(b.quat.subarray(q, q + 4), w);
        a.quat.set(flags & SEQ_POST ? quatMul(cur, add) : quatMul(add, cur), q);
        quatNormalize(a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k] += b.pos[p + k] * w;
      } else {
        quatSlerp(a.quat, q, b.quat, q, Math.min(1, w), a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k] = a.pos[p + k] * (1 - w) + b.pos[p + k] * w;
      }
    }
  }
  toModelSpace(pose) {
    const local = new Float64Array(12), out = this.boneToModel;
    for (const b of this.model.bones) {
      const i = b.index;
      if (b.procType === PROC_AXISINTERP && b.procOffset) axisInterp(this.model.mdl, i, out, local);
      else if (b.procType === PROC_QUATINTERP && b.procOffset) quatInterp(this.model.mdl, i, out, local);
      else quatPosToMat(pose.quat, i * 4, pose.pos, i * 3, local, 0);
      if (b.parent < 0) out.set(local, i * 12);
      else concat(out, b.parent * 12, local, 0, out, i * 12);
    }
  }
};
function axisInterp(mdl, index, world, out) {
  const r = mdl.reader, o = mdl.bones[index].procOffset, control = r.i32(o), axis = r.i32(o + 4), parent = mdl.bones[control]?.parent ?? -1;
  const c = [0, 1, 2].map((k) => world[control * 12 + k * 4 + axis]);
  const dir = parent < 0 ? c : [0, 1, 2].map((k) => c[0] * world[parent * 12 + k] + c[1] * world[parent * 12 + 4 + k] + c[2] * world[parent * 12 + 8 + k]);
  const pick = dir.map((v, k) => v >= 0 ? k * 2 : k * 2 + 1), w = dir.map(Math.abs);
  const pos = pick.map((k) => r.vec3(o + 8 + k * 12)), quat = pick.map((k) => r.quat(o + 80 + k * 16));
  const q = new Float64Array(4), p = new Float64Array(3);
  if (w[0] + w[1] > 0) {
    const t = 1 / (w[0] + w[1] + w[2]);
    quatSlerp(quat[1], 0, quat[0], 0, w[0] / (w[0] + w[1]), q, 0);
    quatSlerp(q, 0, quat[2], 0, w[2] * t, q, 0);
    for (let k = 0; k < 3; k++) p[k] = (pos[0][k] * w[0] + pos[1][k] * w[1] + pos[2][k] * w[2]) * t;
  } else {
    q.set(quat[2]);
    p.set(pos[2]);
  }
  quatPosToMat(q, 0, p, 0, out, 0);
}
function quatInterp(mdl, index, world, out) {
  const r = mdl.reader, o = mdl.bones[index].procOffset, control = r.i32(o), n = Math.min(32, r.i32(o + 4)), at = o + r.i32(o + 8);
  const parent = mdl.bones[control]?.parent ?? -1, local = new Float64Array(12);
  if (parent >= 0) {
    invertRigid(world, parent * 12, local, 0);
    concat(local.slice(), 0, world, control * 12, local, 0);
  } else local.set(world.subarray(control * 12, control * 12 + 12));
  const src = matToQuat(local, 0);
  const triggers = Array.from({ length: n }, (_, i) => {
    const t = at + i * 48, trigger = r.quat(t + 4);
    const dot = Math.min(1, Math.abs(trigger.reduce((sum, v, k) => sum + v * src[k], 0)));
    return { weight: Math.max(0, 1 - 2 * Math.acos(dot) * r.f32(t)), pos: r.vec3(t + 20), quat: r.quat(t + 32) };
  });
  const total2 = triggers.reduce((s, t) => s + t.weight, 0);
  const q = new Float64Array(4), p = new Float64Array(3);
  if (total2 <= 1e-3 && triggers[0]) {
    q.set(triggers[0].quat);
    p.set(triggers[0].pos);
  } else for (const t of triggers) {
    if (!t.weight) continue;
    const s = t.weight / total2;
    quatAlign(t.quat, 0, q, 0);
    for (let k = 0; k < 4; k++) q[k] += s * t.quat[k];
    for (let k = 0; k < 3; k++) p[k] += s * t.pos[k];
  }
  quatNormalize(q, 0);
  quatPosToMat(q, 0, p, 0, out, 0);
}

// src/core/mdl.ts
var MIN_VERSION = 44;
var MAX_VERSION = 49;
var gamePath = (s) => s.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
function range(n, f) {
  return Array.from({ length: n }, (_, i) => f(i));
}
function parseMdl(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 8 || r.cstr(0, 4) !== "IDST") {
    const magic = r.length >= 4 ? r.cstr(0, 4) : "";
    if (magic === "IDSQ" || magic === "IDPO") {
      throw new ModelError("Mod\xE8le d\u2019un autre moteur", `${label} est un mod\xE8le d\u2019un ancien moteur (GoldSrc ou Quake), pas du moteur Source.`, "Choisissez un mod\xE8le provenant de Counter-Strike: Source.");
    }
    throw new ModelError("Ce fichier n\u2019est pas un mod\xE8le Source", `${label} porte l\u2019extension .mdl mais son contenu n\u2019est pas un mod\xE8le 3D du moteur Source.`, "V\xE9rifiez que le fichier a \xE9t\xE9 t\xE9l\xE9charg\xE9 correctement.");
  }
  const version = r.i32(4);
  if (version < MIN_VERSION || version > MAX_VERSION) {
    const from = version === 10 ? "Counter-Strike 1.6 / Half-Life (GoldSrc)" : version > MAX_VERSION ? "un jeu plus r\xE9cent que Counter-Strike: Source" : "une version pr\xE9liminaire du moteur Source";
    throw new ModelError("Version de mod\xE8le incompatible", `${label} utilise la version ${version} du format MDL, qui correspond \xE0 ${from}.`, `Ce logiciel lit les versions ${MIN_VERSION} \xE0 ${MAX_VERSION}, utilis\xE9es par Counter-Strike: Source.`);
  }
  r.need(0, 408);
  const pair2 = (o) => [r.i32(o), r.i32(o + 4)];
  const list2 = (o, stride, f) => {
    const [n, at] = pair2(o);
    r.table(at, n, stride);
    return range(n, (i) => f(at + i * stride, i));
  };
  const bones = list2(156, 216, (o, index) => ({
    index,
    name: r.cstr(o + r.i32(o)),
    parent: r.i32(o + 4),
    pos: r.vec3(o + 32),
    quat: r.quat(o + 44),
    rot: r.vec3(o + 60),
    posScale: r.vec3(o + 72),
    rotScale: r.vec3(o + 84),
    poseToBone: r.floats(o + 96, 12),
    alignment: r.quat(o + 144),
    flags: r.i32(o + 160),
    procType: r.i32(o + 164),
    procOffset: r.i32(o + 168) ? o + r.i32(o + 168) : 0,
    physicsBone: r.i32(o + 172),
    surfaceProp: r.i32(o + 176) ? r.cstr(o + r.i32(o + 176)) : ""
  }));
  for (const b of bones) {
    if (b.parent >= b.index) throw new ModelError("Squelette invalide", `L\u2019os \xAB\xA0${b.name}\xA0\xBB de ${label} est rattach\xE9 \xE0 un os plac\xE9 apr\xE8s lui.`, "Le fichier est probablement endommag\xE9.");
  }
  const hitboxSets = list2(172, 12, (o) => {
    const at = o + r.i32(o + 8), n = r.i32(o + 4);
    r.table(at, n, 68);
    return {
      name: r.cstr(o + r.i32(o)),
      boxes: range(n, (i) => {
        const h = at + i * 68, nameAt = r.i32(h + 32);
        return { bone: r.i32(h), group: r.i32(h + 4), min: r.vec3(h + 8), max: r.vec3(h + 20), name: nameAt ? r.cstr(h + nameAt) : "" };
      })
    };
  });
  const animations = list2(180, 100, (o) => ({
    offset: o,
    name: r.cstr(o + r.i32(o + 4)),
    fps: r.f32(o + 8),
    flags: r.i32(o + 12),
    numFrames: r.i32(o + 16),
    animBlock: r.i32(o + 52),
    animIndex: r.i32(o + 56),
    numLocalHierarchy: r.i32(o + 72),
    sectionIndex: r.i32(o + 80),
    sectionFrames: r.i32(o + 84),
    // Les sections de la version 45 sont incompatibles : le moteur les désactive aussi.
    disabled: version < 46 && r.i32(o + 84) !== 0
  }));
  const sequences = list2(188, 212, (o) => {
    const groupSize = pair2(o + 68);
    const nBlends = Math.max(1, groupSize[0]) * Math.max(1, groupSize[1]);
    const blendAt = o + r.i32(o + 60), weightAt = o + r.i32(o + 156), keyAt = r.i32(o + 160);
    r.table(blendAt, nBlends, 2);
    const evAt = o + r.i32(o + 28), layerAt = o + r.i32(o + 152);
    return {
      name: r.cstr(o + r.i32(o + 4)),
      activity: r.cstr(o + r.i32(o + 8)),
      flags: r.i32(o + 12),
      events: range(r.table(evAt, r.i32(o + 24), 80), (i) => {
        const e = evAt + i * 80, n = r.i32(e + 76);
        return { cycle: r.f32(e), event: r.i32(e + 4), options: r.cstr(e + 12, 64), name: n ? r.cstr(e + n) : "" };
      }),
      groupSize,
      blends: range(nBlends, (i) => r.i16(blendAt + i * 2)),
      paramIndex: pair2(o + 76),
      paramStart: r.floats(o + 84, 2),
      paramEnd: r.floats(o + 92, 2),
      fadeIn: r.f32(o + 104),
      fadeOut: r.f32(o + 108),
      autoLayers: range(r.table(layerAt, r.i32(o + 148), 24), (i) => {
        const l = layerAt + i * 24;
        return { sequence: r.i16(l), pose: r.i16(l + 2), flags: r.i32(l + 4), start: r.f32(l + 8), peak: r.f32(l + 12), tail: r.f32(l + 16), end: r.f32(l + 20) };
      }),
      weights: bones.length ? r.floats(weightAt, bones.length) : [],
      poseKeys: keyAt ? r.floats(o + keyAt, groupSize[0] + groupSize[1]) : null,
      cyclePoseIndex: r.i32(o + 180),
      numIkRules: r.i32(o + 144),
      numIkLocks: r.i32(o + 164)
    };
  });
  const textures = list2(204, 64, (o) => ({ name: gamePath(r.cstr(o + r.i32(o))) }));
  const textureDirs = list2(212, 4, (o) => gamePath(r.cstr(r.i32(o))));
  const numRef = r.i32(220), numFam = r.i32(224), skinAt = r.i32(228);
  r.table(skinAt, numRef * numFam, 2);
  const skins = range(numFam, (f) => range(numRef, (i) => r.i16(skinAt + (f * numRef + i) * 2)));
  const bodyParts = list2(232, 16, (o) => {
    const n = r.i32(o + 4), at = o + r.i32(o + 12);
    r.table(at, n, 148);
    return {
      name: r.cstr(o + r.i32(o)),
      base: r.i32(o + 8),
      models: range(n, (i) => {
        const m = at + i * 148, meshAt = m + r.i32(m + 76), nm = r.i32(m + 72);
        r.table(meshAt, nm, 116);
        return {
          name: r.cstr(m, 64),
          numVertices: r.i32(m + 80),
          vertexStart: r.i32(m + 84) / 48,
          tangentStart: r.i32(m + 88) / 16,
          eyeballs: range(r.table(m + r.i32(m + 104), r.i32(m + 100), 172), (k) => {
            const e = m + r.i32(m + 104) + k * 172;
            return { bone: r.i32(e + 4), origin: r.vec3(e + 8), radius: r.f32(e + 24), up: r.vec3(e + 28), forward: r.vec3(e + 40), irisScale: r.f32(e + 60) };
          }),
          meshes: range(nm, (k) => {
            const h = meshAt + k * 116;
            return { material: r.i32(h), numVertices: r.i32(h + 8), vertexOffset: r.i32(h + 12), numFlexes: r.i32(h + 16), materialType: r.i32(h + 24), materialParam: r.i32(h + 28), center: r.vec3(h + 36) };
          })
        };
      })
    };
  });
  const attachments = list2(240, 92, (o) => ({ name: r.cstr(o + r.i32(o)), bone: r.i32(o + 8), local: r.floats(o + 12, 12) }));
  const poseParameters = list2(300, 20, (o) => ({ name: r.cstr(o + r.i32(o)), start: r.f32(o + 8), end: r.f32(o + 12), loop: r.f32(o + 16) }));
  const includeModels = list2(336, 8, (o) => gamePath(r.cstr(o + r.i32(o + 4))));
  const [numBlocks, blockAt] = pair2(352);
  r.table(blockAt, numBlocks, 8);
  const kvSize = r.i32(316);
  return {
    reader: r,
    version,
    checksum: r.i32(8) >>> 0,
    name: gamePath(r.cstr(12, 64)),
    length: r.i32(76),
    eyePosition: r.vec3(80),
    hullMin: r.vec3(104),
    hullMax: r.vec3(116),
    viewMin: r.vec3(128),
    viewMax: r.vec3(140),
    flags: r.i32(152),
    mass: r.f32(328),
    contents: r.i32(332),
    surfaceProp: r.i32(308) ? r.cstr(r.i32(308)) : "",
    keyValues: kvSize > 0 ? r.cstr(r.i32(312), kvSize) : "",
    bones,
    hitboxSets,
    attachments,
    animations,
    sequences,
    poseParameters,
    textures,
    textureDirs,
    skins,
    bodyParts,
    includeModels,
    animBlockName: numBlocks > 0 ? gamePath(r.cstr(r.i32(348))) : "",
    animBlocks: range(numBlocks, (i) => ({ start: r.i32(blockAt + i * 8), end: r.i32(blockAt + i * 8 + 4) })),
    numBoneControllers: r.i32(164),
    numFlexDescs: r.i32(260),
    numFlexControllers: r.i32(268),
    numIkChains: r.i32(284)
  };
}

// src/core/vvd.ts
function parseVvd(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== "IDSV") {
    throw new ModelError("Fichier de sommets illisible", `${label} n\u2019est pas un fichier VVD valide.`, "R\xE9cup\xE9rez une nouvelle copie du mod\xE8le avec tous ses fichiers.");
  }
  const version = r.i32(4);
  if (version !== 4) throw new ModelError("Version VVD incompatible", `${label} utilise la version ${version} du format VVD (version attendue : 4).`);
  const numLods = r.i32(12);
  const lodVertexCounts = r.ints(16, 8).slice(0, Math.max(1, numLods));
  const numFixups = r.i32(48), fixupAt = r.i32(52), vertexAt = r.i32(56), tangentAt = r.i32(60);
  const runs = [];
  if (numFixups > 0) {
    r.table(fixupAt, numFixups, 12);
    for (let i = 0; i < numFixups; i++) runs.push([r.i32(fixupAt + i * 12 + 4), r.i32(fixupAt + i * 12 + 8)]);
  } else runs.push([0, lodVertexCounts[0]]);
  const count2 = runs.reduce((n, run) => n + run[1], 0);
  const positions = new Float32Array(count2 * 3), normals = new Float32Array(count2 * 3), uvs = new Float32Array(count2 * 2);
  const boneIndices = new Uint8Array(count2 * 4), boneWeights = new Float32Array(count2 * 4);
  const hasTangents = tangentAt > 0 && tangentAt < r.length;
  const tangents = hasTangents ? new Float32Array(count2 * 4) : null;
  const sourceIndex = new Uint32Array(count2);
  let v = 0;
  for (const [source, n] of runs) {
    r.need(vertexAt + source * 48, n * 48);
    if (hasTangents) r.need(tangentAt + source * 16, n * 16);
    for (let i = 0; i < n; i++, v++) {
      const o = vertexAt + (source + i) * 48;
      sourceIndex[v] = source + i;
      const influences = Math.min(3, r.view.getUint8(o + 15));
      let total2 = 0;
      for (let k = 0; k < influences; k++) {
        const w = r.view.getFloat32(o + k * 4, true);
        boneWeights[v * 4 + k] = w;
        boneIndices[v * 4 + k] = r.view.getUint8(o + 12 + k);
        total2 += w;
      }
      if (total2 > 0) for (let k = 0; k < influences; k++) boneWeights[v * 4 + k] /= total2;
      else boneWeights[v * 4] = 1;
      for (let k = 0; k < 3; k++) {
        positions[v * 3 + k] = r.view.getFloat32(o + 16 + k * 4, true);
        normals[v * 3 + k] = r.view.getFloat32(o + 28 + k * 4, true);
      }
      uvs[v * 2] = r.view.getFloat32(o + 40, true);
      uvs[v * 2 + 1] = r.view.getFloat32(o + 44, true);
      if (tangents) for (let k = 0; k < 4; k++) tangents[v * 4 + k] = r.view.getFloat32(tangentAt + (source + i) * 16 + k * 4, true);
    }
  }
  return { version, checksum: r.u32(8), numLods, lodVertexCounts, count: count2, positions, normals, uvs, tangents, boneIndices, boneWeights, sourceIndex, vertexStart: vertexAt };
}

// src/core/vtx.ts
var STRIP_IS_TRISTRIP = 2;
function parseVtx(bytes, label, mdlVersion) {
  const r = new BinaryReader(bytes, label);
  r.need(0, 36);
  const version = r.i32(0);
  if (version !== 7) throw new ModelError("Version VTX incompatible", `${label} utilise la version ${version} du format VTX (version attendue : 7).`, "Ce mod\xE8le a \xE9t\xE9 compil\xE9 pour un autre jeu.");
  try {
    return read(r, 25, 27);
  } catch (e) {
    if (mdlVersion < 49) throw e;
    return read(r, 33, 35);
  }
}
function read(r, groupSize, stripSize) {
  const numLods = r.i32(20), numParts = r.i32(28), partAt = r.i32(32);
  r.table(partAt, numParts, 8);
  const bodyParts = [];
  for (let p = 0; p < numParts; p++) {
    const po = partAt + p * 8, nModels = r.i32(po), modelAt = po + r.i32(po + 4);
    r.table(modelAt, nModels, 8);
    const models = [];
    for (let m = 0; m < nModels; m++) {
      const mo = modelAt + m * 8, nLods = r.i32(mo), lodAt = mo + r.i32(mo + 4);
      r.table(lodAt, nLods, 12);
      const lods = [];
      for (let l = 0; l < nLods; l++) {
        const lo = lodAt + l * 12, nMeshes = r.i32(lo), meshAt = lo + r.i32(lo + 4);
        r.table(meshAt, nMeshes, 9);
        const meshes = [];
        for (let k = 0; k < nMeshes; k++) {
          const o = meshAt + k * 9;
          meshes.push(readMesh(r, o + r.i32(o + 4), r.i32(o), groupSize, stripSize));
        }
        lods.push({ switchPoint: r.f32(lo + 8), meshes });
      }
      models.push(lods);
    }
    bodyParts.push(models);
  }
  return { version: r.i32(0), checksum: r.u32(16), numLods, bodyParts };
}
function readMesh(r, at, count2, groupSize, stripSize) {
  r.table(at, count2, groupSize);
  const out = [];
  for (let g = 0; g < count2; g++) {
    const o = at + g * groupSize;
    const nVerts = r.i32(o), vertAt = o + r.i32(o + 4), nIdx = r.i32(o + 8), idxAt = o + r.i32(o + 12), nStrips = r.i32(o + 16), stripAt = o + r.i32(o + 20);
    r.table(vertAt, nVerts, 9);
    r.table(idxAt, nIdx, 2);
    r.table(stripAt, nStrips, stripSize);
    const vertex = (i) => {
      const local = r.u16(idxAt + i * 2);
      if (local >= nVerts) throw new ModelError("G\xE9om\xE9trie invalide", `${r.label} contient un triangle qui utilise un sommet inexistant.`, "Le fichier est probablement endommag\xE9.");
      return r.u16(vertAt + local * 9 + 4);
    };
    for (let s = 0; s < nStrips; s++) {
      const so = stripAt + s * stripSize, n = r.i32(so), first = r.i32(so + 4), flags = r.u8(so + 18);
      if (flags & STRIP_IS_TRISTRIP) {
        for (let i = 0; i + 2 < n; i++) {
          const a = vertex(first + i), b = vertex(first + i + 1), c = vertex(first + i + 2);
          if (a !== b && b !== c && a !== c) out.push(...i & 1 ? [b, a, c] : [a, b, c]);
        }
      } else for (let i = 0; i < n; i++) out.push(vertex(first + i));
    }
  }
  return Uint32Array.from(out);
}

// src/core/keyvalues.ts
function parseKeyValues(text) {
  let i = 0;
  const n = text.length;
  function token() {
    for (; ; ) {
      while (i < n && (text.charCodeAt(i) <= 32 || text[i] === "\uFEFF")) i++;
      if (text[i] === "/" && text[i + 1] === "/") {
        while (i < n && text[i] !== "\n") i++;
        continue;
      }
      if (text[i] === "/" && text[i + 1] === "*") {
        const e = text.indexOf("*/", i);
        i = e < 0 ? n : e + 2;
        continue;
      }
      break;
    }
    if (i >= n) return null;
    const c = text[i];
    if (c === "{" || c === "}") {
      i++;
      return { text: c, quoted: false };
    }
    if (c === '"') {
      const end = text.indexOf('"', i + 1), stop = end < 0 ? n : end;
      const s = text.slice(i + 1, stop);
      i = stop + 1;
      return { text: s, quoted: true };
    }
    const from = i;
    while (i < n && text.charCodeAt(i) > 32 && !'{}"'.includes(text[i])) i++;
    return { text: text.slice(from, i), quoted: false };
  }
  function block(depth) {
    const out = [];
    for (; ; ) {
      const key = token();
      if (!key || key.text === "}" && !key.quoted) return out;
      if (key.text === "{" && !key.quoted) {
        if (depth < 64) out.push(["", block(depth + 1)]);
        continue;
      }
      let save = i;
      let value = token();
      if (value && !value.quoted && /^\[.*\]$/.test(value.text)) {
        save = i;
        value = token();
      }
      if (!value) {
        out.push([key.text, ""]);
        return out;
      }
      if (!value.quoted && value.text === "{") out.push([key.text, depth < 64 ? block(depth + 1) : []]);
      else if (!value.quoted && value.text === "}") {
        i = save;
        out.push([key.text, ""]);
      } else {
        out.push([key.text, value.text]);
        const back = i, cond = token();
        if (!cond || cond.quoted || !/^\[.*\]$/.test(cond.text)) i = back;
      }
    }
  }
  return block(0);
}

// src/core/phy.ts
var INCHES_PER_METER = 39.3700787;
function parsePhy(bytes, label) {
  const r = new BinaryReader(bytes, label);
  const headerSize = r.i32(0), count2 = r.i32(8);
  if (headerSize !== 16 || count2 < 0 || count2 > 4096) throw new ModelError("Fichier physique illisible", `${label} n\u2019est pas un fichier PHY valide.`);
  const solids = [];
  let at = headerSize;
  for (let i = 0; i < count2; i++) {
    const size = r.i32(at), start = at + 4;
    r.need(start, size);
    solids.push({ index: i, name: "", parent: "", mass: 0, surfaceProp: "", ...readSurface(r, start, size) });
    at = start + size;
  }
  let numConstraints = 0, totalMass = 0;
  const text = at < r.length ? r.cstr(at, r.length - at) : "";
  for (const [key, value] of parseKeyValues(text)) {
    if (typeof value === "string") continue;
    const get = (k) => {
      const v = value.find((e) => e[0].toLowerCase() === k)?.[1];
      return typeof v === "string" ? v : "";
    };
    if (key === "solid") {
      const s = solids[Number(get("index"))];
      if (s) Object.assign(s, { name: get("name"), parent: get("parent"), mass: Number(get("mass")) || 0, surfaceProp: get("surfaceprop") });
    } else if (key === "ragdollconstraint") numConstraints++;
    else if (key === "editparams") totalMass = Number(get("totalmass")) || 0;
  }
  return { checksum: r.u32(12), solids, numConstraints, totalMass: totalMass || solids.reduce((m, s) => m + s.mass, 0) };
}
function readSurface(r, start, size) {
  const isVphy = size >= 8 && r.cstr(start, 4) === "VPHY";
  if (isVphy && r.i16(start + 6) !== 0) return { triangles: new Float32Array(0), numConvex: 0 };
  const surface = start + (isVphy ? 28 : 0);
  if (surface + 48 > start + size) return { triangles: new Float32Array(0), numConvex: 0 };
  const out = [];
  let numConvex = 0;
  const stack = [surface + r.i32(surface + 32)];
  let guard = 0;
  while (stack.length && guard++ < 1e5) {
    const node = stack.pop();
    const right = r.i32(node), ledgeOffset = r.i32(node + 4);
    if (right !== 0) {
      stack.push(node + right, node + 28);
      continue;
    }
    const ledge = node + ledgeOffset, points = ledge + r.i32(ledge), n = r.i16(ledge + 12);
    r.table(ledge + 16, n, 16);
    numConvex++;
    for (let t = 0; t < n; t++) {
      for (let e = 0; e < 3; e++) {
        const p = points + (r.u32(ledge + 16 + t * 16 + 4 + e * 4) & 65535) * 16;
        const x = r.f32(p), y = r.f32(p + 4), z = r.f32(p + 8);
        out.push(x * INCHES_PER_METER, z * INCHES_PER_METER, -y * INCHES_PER_METER);
      }
    }
  }
  return { triangles: Float32Array.from(out), numConvex };
}

// src/core/provider.ts
var refPath = (r) => r.kind === "disk" ? r.path : `${r.archive}\\${r.path.replace(/\//g, "\\")}`;
var refName = (r) => r.path.split(/[\\/]/).pop() ?? r.path;

// src/core/model.ts
var VTX_SUFFIXES = [".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx"];
var asError = (e) => e instanceof ModelError ? e : { title: "Erreur de lecture", message: e instanceof Error ? e.message : String(e) };
async function loadModel(provider, ref) {
  const hit = await provider.read(ref);
  const label = refName(ref), base = label.replace(/\.mdl$/i, "");
  const mdl = parseMdl(hit.data, label);
  const files = [], diagnostics = [];
  const record = (kind, h, name, optional, note = "", status = h ? "ok" : "absent") => {
    files.push({ kind, name: h ? refName(h.ref) : name, path: h ? refPath(h.ref) : "", size: h?.data.length ?? 0, status, optional, note });
  };
  record("MDL", hit, label, false);
  const gameBase = `models/${mdl.name.toLowerCase().replace(/^models\//, "").replace(/\.mdl$/, "")}`;
  const find = async (suffix) => await provider.sibling(ref, base + suffix) ?? await provider.resolve(gameBase + suffix, ref);
  const hasMeshes = mdl.bodyParts.some((b) => b.models.some((m) => m.meshes.length > 0));
  let vvd = null, vtx = null, phy = null;
  if (hasMeshes) {
    const vvdHit = await find(".vvd");
    let vtxHit = null;
    for (const s of VTX_SUFFIXES) if (vtxHit = await find(s)) break;
    const missing = [!vvdHit && `${base}.vvd (sommets)`, !vtxHit && `${base}.dx90.vtx (triangles)`].filter(Boolean);
    if (missing.length) {
      throw new ModelError(
        missing.length > 1 ? "Fichiers associ\xE9s manquants" : "Fichier associ\xE9 manquant",
        `Le fichier .mdl ne contient pas la forme du mod\xE8le \xE0 lui seul. Il manque : ${missing.join(" et ")}.`,
        `Placez ${missing.length > 1 ? "ces fichiers" : "ce fichier"} dans le m\xEAme dossier que ${label}, puis rouvrez le mod\xE8le.`
      );
    }
    vvd = parseVvd(vvdHit.data, refName(vvdHit.ref));
    vtx = parseVtx(vtxHit.data, refName(vtxHit.ref), mdl.version);
    record("VVD", vvdHit, "", false);
    record("VTX", vtxHit, "", false);
    for (const [f, h] of [[vvd, vvdHit], [vtx, vtxHit]]) {
      if (f.checksum !== mdl.checksum) {
        diagnostics.push({ severity: "avertissement", title: "Fichiers de versions diff\xE9rentes", detail: `${refName(h.ref)} n\u2019a pas \xE9t\xE9 compil\xE9 en m\xEAme temps que ${label}. L\u2019affichage peut \xEAtre d\xE9form\xE9.` });
      }
    }
  } else {
    diagnostics.push({ severity: "info", title: "Mod\xE8le sans g\xE9om\xE9trie", detail: "Ce fichier ne contient que des animations : seul le squelette peut \xEAtre affich\xE9." });
  }
  const phyHit = await find(".phy");
  if (phyHit) {
    try {
      phy = parsePhy(phyHit.data, refName(phyHit.ref));
      record("PHY", phyHit, "", true);
    } catch (e) {
      record("PHY", phyHit, "", true, asError(e).message, "invalide");
      diagnostics.push({ severity: "avertissement", title: "Donn\xE9es physiques illisibles", detail: asError(e).message });
    }
  } else record("PHY", null, `${base}.phy`, true, "Facultatif : ce mod\xE8le n\u2019a pas de collisions propres.");
  const animSources = [];
  const seen = /* @__PURE__ */ new Set();
  const addSource = async (m, sourceRef, sourceLabel, isMain) => {
    let ani = null;
    if (m.animBlocks.length > 1) {
      const aniHit = (isMain ? await provider.sibling(sourceRef, `${base}.ani`) : null) ?? await provider.resolve(m.animBlockName, ref);
      ani = aniHit?.data ?? null;
      record("ANI", aniHit, m.animBlockName.split("/").pop() ?? "", false);
      if (!aniHit) diagnostics.push({ severity: "avertissement", title: "Animations externes manquantes", detail: `Le fichier ${m.animBlockName} est introuvable : certaines animations resteront fig\xE9es.` });
    }
    animSources.push({ mdl: m, ani, label: sourceLabel });
    for (const include of m.includeModels) {
      const key = include.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const inc = await provider.resolve(key, ref);
      if (!inc) {
        record("MDL", null, include, false, "Animations partag\xE9es");
        diagnostics.push({ severity: "avertissement", title: "Animations partag\xE9es introuvables", detail: `Ce mod\xE8le emprunte ses animations \xE0 ${include}. Indiquez le dossier de Counter-Strike: Source dans les param\xE8tres pour les retrouver.` });
        continue;
      }
      try {
        const parsed = parseMdl(inc.data, refName(inc.ref));
        record("MDL", inc, "", false, "Animations partag\xE9es");
        await addSource(parsed, inc.ref, include, false);
      } catch (e) {
        record("MDL", inc, "", false, asError(e).message, "invalide");
        diagnostics.push({ severity: "avertissement", title: "Animations partag\xE9es illisibles", detail: asError(e).message });
      }
    }
  };
  await addSource(mdl, ref, label, true);
  return { ref, mdl, vvd, vtx, phy, animSources, files, diagnostics };
}

// src/editing/binaryEdit.ts
function encodeHalf(f) {
  const s = f < 0 ? 32768 : 0, a = Math.min(65504, Math.abs(f));
  if (a < 2 ** -24) return s;
  let e = Math.max(-14, Math.floor(Math.log2(a)));
  let m = Math.round(a / 2 ** e * 1024);
  if (m >= 2048) {
    m = 1024;
    e++;
  }
  return m < 1024 ? s | m : s | e + 15 << 10 | m - 1024;
}
function scaleBlocker(mdl) {
  if (mdl.includeModels.length) return "Ce mod\xE8le emprunte ses animations \xE0 d\u2019autres fichiers, partag\xE9s avec d\u2019autres mod\xE8les. Son squelette garderait sa taille d\u2019origine.";
  if (mdl.animBlocks.length > 1) return "Les animations de ce mod\xE8le sont dans un fichier .ani s\xE9par\xE9, qui ne peut pas \xEAtre redimensionn\xE9 de fa\xE7on s\xFBre.";
  if (mdl.bodyParts.some((b) => b.models.some((m) => m.meshes.some((h) => h.numFlexes > 0)))) return "Ce mod\xE8le contient des expressions du visage, qui ne peuvent pas \xEAtre redimensionn\xE9es sans recompilation.";
  return "";
}
var USED_BY_HITBOX = 256;
var USED_BY_ATTACHMENT = 512;
function writeMdl(mdl, c) {
  const strings = [], enc = new TextEncoder();
  let end = mdl.reader.length + 3 & ~3;
  const append = (b) => {
    const at2 = end;
    strings.push(b);
    end += b.length;
    return at2;
  };
  const text = (s) => append(enc.encode(`${s}\0`));
  const head = new Uint8Array(mdl.reader.length + 3 & ~3);
  head.set(mdl.reader.bytes);
  const v = new DataView(head.buffer), i32 = (o) => v.getInt32(o, true), set = (o, x) => v.setInt32(o, x, true);
  if (c.scale !== 1) scaleMdl(mdl, v, c.scale);
  head.fill(0, 12, 76);
  head.set(enc.encode(c.name).subarray(0, 63), 12);
  const use = (bone, flag) => {
    for (let b = bone; b >= 0; b = mdl.bones[b].parent) {
      const f = i32(160) + b * 216 + 160, lin = h2 > 0 && i32(h2 + 16) ? h2 + i32(h2 + 16) : 0;
      set(f, i32(f) | flag);
      if (lin && b < i32(lin)) {
        const g = lin + i32(lin + 4) + b * 4;
        set(g, i32(g) | flag);
      }
    }
  };
  const h2 = i32(400), original = new DataView(mdl.reader.bytes.buffer, mdl.reader.bytes.byteOffset);
  if (h2 > 0 && i32(h2 + 20) > 0) set(h2 + 20, text(c.name) - h2);
  if (c.aniName) set(348, text(c.aniName));
  if (c.bounds) for (const [o, side, f] of [[104, "min", Math.min], [116, "max", Math.max], [128, "min", Math.min], [140, "max", Math.max]]) {
    if (o >= 128 && [0, 1, 2, 3, 4, 5].every((k) => v.getFloat32(128 + k * 4, true) === 0)) continue;
    for (let k = 0; k < 3; k++) v.setFloat32(o + k * 4, f(v.getFloat32(o + k * 4, true), c.bounds[side][k]), true);
  }
  for (const [i, e] of c.sequences) {
    const seq = i32(192) + i * 212, desc = mdl.sequences[i];
    if (!desc) continue;
    const flag = (o) => set(o, e.loop ? i32(o) | 1 : i32(o) & ~1);
    flag(seq + 12);
    for (const a of new Set(desc.blends)) {
      const anim = mdl.animations[a];
      if (anim) {
        v.setFloat32(anim.offset + 8, original.getFloat32(anim.offset + 8, true) * e.speed, true);
        flag(anim.offset + 12);
      }
    }
  }
  if (c.header) {
    const hd = c.header;
    for (let k = 0; k < 3; k++) {
      v.setFloat32(80 + k * 4, hd.eye[k] * c.scale, true);
      v.setFloat32(92 + k * 4, hd.illum[k] * c.scale, true);
    }
    const old = mdl.reader.cstr(mdl.reader.i32(308));
    if (hd.surfaceProp !== old) {
      const at2 = text(hd.surfaceProp);
      set(308, at2);
      for (const b of mdl.bones) if (b.surfaceProp === old) {
        const o = i32(160) + b.index * 216;
        set(o + 176, at2 - o);
      }
    }
    if (i32(172) > 0) {
      const o = i32(176), names = hd.boxes.map((b) => b.name ? text(b.name) : 0);
      append(new Uint8Array((4 - end % 4) % 4));
      const at2 = end, table = new Uint8Array(hd.boxes.length * 68), t = new DataView(table.buffer);
      hd.boxes.forEach((b, i) => {
        const p = i * 68;
        t.setInt32(p, b.bone, true);
        t.setInt32(p + 4, b.group, true);
        for (let k = 0; k < 3; k++) {
          t.setFloat32(p + 8 + k * 4, b.min[k] * c.scale, true);
          t.setFloat32(p + 20 + k * 4, b.max[k] * c.scale, true);
        }
        if (names[i]) t.setInt32(p + 32, names[i] - (at2 + p), true);
        use(b.bone, USED_BY_HITBOX);
      });
      append(table);
      set(o + 4, hd.boxes.length);
      set(o + 8, at2 - o);
    }
  }
  if (c.materialDir || c.header) {
    const n = i32(212), old = i32(216), folder = (d) => text(d ? `${d.replace(/\/+$/, "").replace(/\//g, "\\")}\\` : "");
    const dirs = [...c.materialDir ? [folder(c.materialDir)] : [], ...c.header ? c.header.cdMaterials.map(folder) : Array.from({ length: n }, (_, k) => i32(old + k * 4))];
    const pad = (4 - end % 4) % 4;
    append(new Uint8Array(pad));
    set(212, dirs.length);
    set(216, append(new Uint8Array(Int32Array.from(dirs).buffer)));
  }
  if (c.attachments) {
    const old = i32(244), names = c.attachments.map((a) => {
      const o = old + a.source * 92;
      return a.source >= 0 ? o + i32(o) : text(a.name);
    });
    append(new Uint8Array((4 - end % 4) % 4));
    const at2 = end, table = new Uint8Array(c.attachments.length * 92), t = new DataView(table.buffer);
    c.attachments.forEach((a, i) => {
      const o = i * 92;
      if (a.source >= 0) table.set(head.subarray(old + a.source * 92, old + a.source * 92 + 92), o);
      t.setInt32(o, names[i] - (at2 + o), true);
      t.setInt32(o + 8, a.bone, true);
      a.local.forEach((x, k) => t.setFloat32(o + 12 + k * 4, k % 4 === 3 ? x * c.scale : x, true));
      use(a.bone, USED_BY_ATTACHMENT);
    });
    append(table);
    set(240, c.attachments.length);
    set(244, at2);
  }
  set(76, end);
  const out = new Uint8Array(end);
  out.set(head);
  let at = head.length;
  for (const s of strings) {
    out.set(s, at);
    at += s.length;
  }
  return out;
}
function scaleMdl(mdl, v, k) {
  const i32 = (o) => v.getInt32(o, true), done = /* @__PURE__ */ new Set();
  const mul = (o, n = 1, stride = 4) => {
    for (let i = 0; i < n; i++) {
      const at = o + i * stride;
      if (!done.has(at)) {
        done.add(at);
        v.setFloat32(at, v.getFloat32(at, true) * k, true);
      }
    }
  };
  const each = (count2, at, stride, f) => {
    for (let i = 0; i < i32(count2); i++) f(i32(at) + i * stride);
  };
  mul(80, 18);
  each(156, 160, 216, (o) => {
    mul(o + 32, 3);
    mul(o + 72, 3);
    mul(o + 108, 3, 16);
  });
  for (const b of mdl.bones) {
    const p = b.procOffset;
    if (!p) continue;
    if (b.procType === 1) mul(p + 8, 18);
    else if (b.procType === 2) for (let i = 0; i < i32(p + 4); i++) mul(p + i32(p + 8) + i * 48 + 20, 3);
    else if (b.procType === 3 || b.procType === 4) mul(p + 32, 3);
    else if (b.procType === 5) for (const f of [1, 21, 22, 24, 25, 27, 28]) mul(p + f * 4);
  }
  each(172, 176, 12, (o) => {
    for (let i = 0; i < i32(o + 4); i++) mul(o + i32(o + 8) + i * 68 + 8, 6);
  });
  each(240, 244, 92, (o) => mul(o + 24, 3, 16));
  each(188, 192, 212, (o) => mul(o + 32, 6));
  each(232, 236, 16, (part2) => {
    for (let m = 0; m < i32(part2 + 4); m++) {
      const o = part2 + i32(part2 + 12) + m * 148;
      mul(o + 68);
      for (let h = 0; h < i32(o + 72); h++) mul(o + i32(o + 76) + h * 116 + 36, 3);
      for (let e = 0; e < i32(o + 100); e++) {
        const y = o + i32(o + 104) + e * 172;
        mul(y + 8, 3);
        mul(y + 20, 2);
        v.setFloat32(y + 60, v.getFloat32(y + 60, true) / k, true);
      }
    }
  });
  for (const a of mdl.animations) {
    const o = a.offset;
    for (let i = 0; i < i32(o + 20); i++) {
      const m = o + i32(o + 24) + i * 44;
      mul(m + 8, 2);
      mul(m + 32, 3);
    }
    for (let i = 0; i32(o + 64) && i < i32(o + 60); i++) {
      const r = o + i32(o + 64) + i * 152;
      mul(r + 20, 6);
      if (i32(r + 60)) mul(r + i32(r + 60), 3);
    }
    if (a.disabled) continue;
    const starts = a.sectionFrames > 0 ? Array.from({ length: Math.floor(a.numFrames / a.sectionFrames) + 2 }, (_, s) => o + a.sectionIndex + s * 8).map((s) => i32(s) === 0 ? o + i32(s + 4) : -1) : [a.animBlock === 0 ? o + a.animIndex : -1];
    for (let t of starts) for (let guard = 0; t >= 0 && guard < 512 && t + 4 <= v.byteLength; guard++) {
      const flags = v.getUint8(t + 1), next = v.getInt16(t + 2, true);
      if (v.getUint8(t) === 255) break;
      if (flags & 1) {
        for (let c = 0, p = t + 4 + (flags & 2 ? 6 : 0) + (flags & 32 ? 8 : 0); c < 3; c++, p += 2) if (!done.has(p)) {
          done.add(p);
          v.setUint16(p, encodeHalf(half(v.getUint16(p, true)) * k), true);
        }
      }
      if (!next) break;
      t += next;
    }
  }
  const h2 = i32(400), lin = h2 > 0 ? i32(h2 + 16) : 0;
  if (lin) {
    const l = h2 + lin, n = i32(l);
    mul(l + i32(l + 12), n * 3);
    mul(l + i32(l + 28), n * 3);
    for (let b = 0; b < n; b++) mul(l + i32(l + 24) + b * 48 + 12, 3, 16);
  }
}
function writeVvd(original, vvd, positions, normals, scale) {
  const out = original.slice(), v = new DataView(out.buffer);
  for (let i = 0; i < vvd.count; i++) for (let k = 0; k < 3; k++) {
    v.setFloat32(vvd.vertexStart + vvd.sourceIndex[i] * 48 + 16 + k * 4, positions[i * 3 + k] * scale, true);
    v.setFloat32(vvd.vertexStart + vvd.sourceIndex[i] * 48 + 28 + k * 4, normals[i * 3 + k], true);
  }
  return out;
}
function renameSurface(original, from, to) {
  const v = new DataView(original.buffer, original.byteOffset, original.byteLength);
  let at = v.getInt32(0, true);
  for (let s = v.getInt32(8, true); s > 0; s--) at += 4 + v.getInt32(at, true);
  let t = "";
  for (const b of original.subarray(at)) t += String.fromCharCode(b);
  const next = t.replace(/("surfaceprop"\s+")([^"]*)(")/gi, (m, a, name, z) => name.toLowerCase() === from.toLowerCase() ? a + to + z : m);
  const out = new Uint8Array(at + next.length);
  out.set(original.subarray(0, at));
  for (let i = 0; i < next.length; i++) out[at + i] = next.charCodeAt(i);
  return out;
}
function scalePhy(original, k) {
  const out = original.slice(), v = new DataView(out.buffer), i32 = (o) => v.getInt32(o, true), done = /* @__PURE__ */ new Set();
  const mul = (o, f = k) => {
    if (!done.has(o)) {
      done.add(o);
      v.setFloat32(o, v.getFloat32(o, true) * f, true);
    }
  };
  let at = i32(0);
  for (let s = 0; s < i32(8); s++) {
    const size = i32(at), start = at + 4, vphy = v.getUint32(start, true) === 1497911382;
    at = start + size;
    if (vphy && v.getInt16(start + 6, true) !== 0) throw new Error("Volumes de collision d\u2019un type non modifiable.");
    if (vphy) for (let c = 0; c < 3; c++) mul(start + 12 + c * 4, 1);
    const surface = start + (vphy ? 28 : 0), stack = [surface + i32(surface + 32)];
    for (let c = 0; c < 3; c++) {
      mul(surface + c * 4);
      mul(surface + 12 + c * 4, k * k);
    }
    mul(surface + 24);
    while (stack.length) {
      const node = stack.pop(), right = i32(node);
      for (let c = 0; c < 4; c++) mul(node + 8 + c * 4);
      if (right) stack.push(node + right, node + 28);
      if (!i32(node + 4)) continue;
      const ledge = node + i32(node + 4), points = ledge + i32(ledge);
      for (let t = 0; t < v.getInt16(ledge + 12, true); t++) for (let e = 0; e < 3; e++) {
        const p = points + (v.getUint32(ledge + 20 + t * 16 + e * 4, true) & 65535) * 16;
        for (let c = 0; c < 3; c++) mul(p + c * 4);
      }
    }
  }
  return out;
}

// src/core/vmt.ts
var normalizeMaterialPath = (p) => p.toLowerCase().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "").replace(/^materials\//, "").replace(/\.(vmt|vtf)$/, "");
function parseVmt(bytes) {
  const text = decodeText(bytes);
  const root = parseKeyValues(text).find((e) => typeof e[1] !== "string");
  if (!root) return null;
  const params = /* @__PURE__ */ new Map(), proxies = [];
  let include;
  const collect = (kv) => {
    for (const [rawKey, value] of kv) {
      const key = rawKey.toLowerCase();
      if (typeof value === "string") {
        if (key === "include") include = value;
        else params.set(key.replace(/^\??/, ""), value);
      } else if (key === "insert" || key === "replace") collect(value);
      else if (key === "proxies") for (const p of value) proxies.push(p[0]);
      else if (/^(>=?dx90|.*_dx9|.*_hdr_dx9)$/.test(key)) {
        for (const [k, v] of value) if (typeof v === "string" && !params.has(k.toLowerCase())) params.set(k.toLowerCase(), v);
      }
    }
  };
  collect(root[1]);
  return { shader: root[0], params, proxies, text, ...include !== void 0 && { include } };
}
function mergePatch(patch, parent) {
  return { shader: parent.shader, params: new Map([...parent.params, ...patch.params]), proxies: [...parent.proxies, ...patch.proxies], text: patch.text, ...parent.include !== void 0 && { include: parent.include } };
}

// src/core/vtfWrite.ts
var pow2 = (n) => Math.min(4096, 2 ** Math.round(Math.log2(Math.max(1, n))));
function resize(img, w, h) {
  if (img.width === w && img.height === h) return img;
  const out = new Uint8ClampedArray(w * h * 4), sx = img.width / w, sy = img.height / h;
  const span2 = (i, s, max) => {
    if (s > 1) {
      const a3 = Math.floor(i * s);
      return [a3, Math.max(a3 + 1, Math.min(max, Math.ceil((i + 1) * s))), -1];
    }
    const c = Math.max(0, Math.min(max - 1, (i + 0.5) * s - 0.5)), a = Math.floor(c);
    return [a, Math.min(max, a + 2), c - a];
  };
  for (let y = 0; y < h; y++) {
    const [y0, y1, fy] = span2(y, sy, img.height);
    for (let x = 0; x < w; x++) {
      const [x0, x1, fx] = span2(x, sx, img.width), sum = [0, 0, 0, 0];
      let total2 = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        const k = (fx < 0 ? 1 : x1 - x0 < 2 ? 1 : u === x0 ? 1 - fx : fx) * (fy < 0 ? 1 : y1 - y0 < 2 ? 1 : v === y0 ? 1 - fy : fy), o = (v * img.width + u) * 4;
        total2 += k;
        for (let c = 0; c < 4; c++) sum[c] += img.data[o + c] * k;
      }
      for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = sum[c] / (total2 || 1);
    }
  }
  return { width: w, height: h, data: out };
}
function encodeVtf(source, flags = 0) {
  let img = resize(source, pow2(source.width), pow2(source.height));
  const mips = [img];
  while (img.width > 1 || img.height > 1) mips.push(img = resize(img, Math.max(1, img.width >> 1), Math.max(1, img.height >> 1)));
  const header = 80, out = new Uint8Array(header + mips.reduce((n, m) => n + m.data.length, 0)), v = new DataView(out.buffer);
  out.set([86, 84, 70, 0]);
  v.setUint32(4, 7, true);
  v.setUint32(8, 2, true);
  v.setUint32(12, header, true);
  v.setUint16(16, mips[0].width, true);
  v.setUint16(18, mips[0].height, true);
  let alpha = false;
  const base = mips[0].data, avg = [0, 0, 0];
  for (let i = 0; i < base.length; i += 4) {
    if (base[i + 3] < 255) alpha = true;
    for (let c = 0; c < 3; c++) avg[c] += (base[i + c] / 255) ** 2.2;
  }
  v.setUint32(20, flags & 12 | 16 | (alpha ? 8192 : 0), true);
  v.setUint16(24, 1, true);
  avg.forEach((a, c) => v.setFloat32(32 + c * 4, a / (base.length / 4), true));
  v.setFloat32(48, 1, true);
  v.setInt32(52, 12, true);
  out[56] = mips.length;
  v.setInt32(57, -1, true);
  v.setUint16(63, 1, true);
  let at = header;
  for (const m of mips.reverse()) for (let i = 0; i < m.data.length; i += 4, at += 4) {
    out[at] = m.data[i + 2];
    out[at + 1] = m.data[i + 1];
    out[at + 2] = m.data[i];
    out[at + 3] = m.data[i + 3];
  }
  return out;
}

// src/editing/state.ts
var INITIAL = { attachments: null, header: null, scale: 1, positions: null, materials: /* @__PURE__ */ new Map(), sequences: /* @__PURE__ */ new Map() };

// src/editing/materialEdit.ts
var isNeutral = (a) => a.tint.toLowerCase() === "#ffffff" && a.brightness === 1 && a.contrast === 1 && a.saturation === 1;
function adjustImage(img, a) {
  const n = parseInt(a.tint.slice(1), 16), t = [n >> 16, n >> 8 & 255, n & 255].map((c) => c / 255), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const grey = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let c = 0; c < 3; c++) d[i + c] = ((grey + (d[i + c] - grey) * a.saturation - 128) * a.contrast + 128) * a.brightness * t[c];
  }
}
function editableVmt(entry) {
  if (!entry.vmt) return `"VertexLitGeneric"
{
	"$basetexture" "${entry.name}"
	"$model" "1"
}
`;
  if (!/^\s*(\/\/[^\n]*\n\s*)*"?patch"?\s*\{/i.test(entry.vmt.text)) return entry.vmt.text;
  return `"${entry.vmt.shader}"
{
${[...entry.vmt.params].map(([k, v]) => `	"${k}" "${v}"`).join("\n")}
}
`;
}
function setVmtParam(text, key, value) {
  const line = new RegExp(`(^|[\\s{])"?\\${key}"?[ \\t]+("[^"\\n]*"|[^\\s"{}]+)`, "im");
  if (line.test(text)) return text.replace(line, (_m, before) => `${before}"${key}" "${value}"`);
  return text.replace("{", () => `{
	"${key}" "${value}"`);
}
function readVmt(text) {
  return parseVmt(new TextEncoder().encode(text));
}
function applyMaterialEdit(original, edit, maxSize = Infinity) {
  const base = original.textures.find((t) => t.param === "$basetexture")?.texture;
  const source = edit.image ?? base?.data ?? null;
  let vtf = edit.image;
  if (source && !isNeutral(edit.adjust)) {
    const img = decodeVtf(source, original.name, 0, maxSize);
    adjustImage(img, edit.adjust);
    vtf = encodeVtf(img, img.info.flags);
  }
  const vmtText = edit.vmt ?? editableVmt(original);
  let vmt = readVmt(vmtText);
  if (vmt && original.vmt && vmt.include) vmt = mergePatch(vmt, original.vmt);
  const texture = vtf ? { path: base?.path ?? original.name, status: "ok", error: "", source: "Modifi\xE9e", data: vtf, info: parseVtfInfo(vtf, original.name) } : base;
  const textures = original.textures.filter((t) => t.param !== "$basetexture");
  if (texture) textures.unshift({ role: "Couleur", param: "$basetexture", texture });
  return { entry: { ...original, status: vmt ? "ok" : "invalide", error: vmt ? "" : "Le texte VMT n\u2019est pas valide.", vmt: vmt && { ...vmt, text: vmtText }, textures }, vmtText, vtf };
}

// src/editing/export.ts
var clean = (p) => p.toLowerCase().replace(/\\/g, "/").replace(/^models\//, "").replace(/\.mdl$/, "");
async function buildCopy(provider, model, materials, state, normals, name, keepName) {
  const { mdl, vvd, ref } = model, original = clean(mdl.name), base = refName(ref).replace(/\.mdl$/i, "");
  const target = keepName ? original : [...original.split("/").slice(0, -1), name].join("/");
  if (target.length > 58 || !/^[a-z0-9_\-./ ]+$/.test(target) || target.includes("..")) throw new ModelError("Nom trop long ou invalide", `Le chemin \xAB\xA0${target}.mdl\xA0\xBB n\u2019est pas accept\xE9 par le moteur Source.`, "Choisissez un nom plus court, sans accent.");
  const files = [], put = (path2, data) => {
    if (!files.some((f) => f.path === path2)) files.push({ path: path2, data });
  };
  const find = async (suffix) => (await provider.sibling(ref, base + suffix) ?? await provider.resolve(`models/${original}${suffix}`, ref))?.data ?? null;
  const materialDir = `models/${target}_tex`, encoder = new TextEncoder();
  for (const [index, edit] of state.materials) {
    const entry = materials[index];
    if (!entry) continue;
    const r = applyMaterialEdit(entry, edit);
    if (!r.entry.vmt) throw new ModelError("Mat\xE9riau invalide", `Le texte du mat\xE9riau \xAB\xA0${entry.name}\xA0\xBB n\u2019est pas valide.`, "Corrigez-le avant d\u2019enregistrer.");
    const path2 = `${materialDir}/${entry.name.toLowerCase()}`;
    if (r.vtf) put(`materials/${path2}.vtf`, r.vtf);
    put(`materials/${path2}.vmt`, encoder.encode(r.vtf ? setVmtParam(r.vmtText, "$basetexture", path2) : r.vmtText));
  }
  for (const m of materials) {
    const disk = (s) => s !== "" && !/\.vpk\\/i.test(s);
    const found = disk(m.source) ? await provider.resolve(m.tried.at(-1), ref) : null;
    if (found) put(m.tried.at(-1), found.data);
    for (const t of m.textures) if (t.texture.data && disk(t.texture.source)) put(`materials/${t.texture.path}.vtf`, t.texture.data);
  }
  let bounds = null;
  if (vvd) {
    const source = await find(".vvd");
    if (!source) throw new ModelError("Fichier associ\xE9 manquant", `${base}.vvd est introuvable.`);
    const positions = state.positions ?? vvd.positions;
    put(`models/${target}.vvd`, state.positions || state.scale !== 1 ? writeVvd(source, vvd, positions, normals ?? vvd.normals, state.scale) : source);
    if (state.positions) {
      bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < positions.length; i++) {
        const x = positions[i] * state.scale, k = i % 3;
        bounds.min[k] = Math.min(bounds.min[k], x);
        bounds.max[k] = Math.max(bounds.max[k], x);
      }
    }
    for (const s of [".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx"]) {
      const d = await find(s);
      if (d) put(`models/${target}${s}`, d);
    }
  }
  const phy = await find(".phy");
  if (phy) {
    const scaled = state.scale === 1 ? phy : scalePhy(phy, state.scale);
    put(`models/${target}.phy`, state.header && state.header.surfaceProp !== mdl.reader.cstr(mdl.reader.i32(308)) ? renameSurface(scaled, mdl.reader.cstr(mdl.reader.i32(308)), state.header.surfaceProp) : scaled);
  }
  const ani = mdl.animBlocks.length > 1 ? model.animSources[0].ani : null;
  if (ani) put(`models/${target}.ani`, ani);
  const mdlPath = `models/${target}.mdl`;
  put(mdlPath, writeMdl(mdl, { scale: state.scale, name: `${target}.mdl`, materialDir: state.materials.size ? materialDir : null, sequences: state.sequences, attachments: state.attachments, header: state.header, bounds, aniName: ani ? `models/${target}.ani` : "" }));
  return { files, mdlPath };
}

// src/editing/sculpt.ts
var SculptMesh = class {
  constructor(model) {
    this.model = model;
    const vvd = model.vvd;
    this.positions = vvd.positions.slice();
    this.normals = vvd.normals.slice();
    this.baseNormals = vvd.normals;
    this.group = new Int32Array(vvd.count);
    const map = /* @__PURE__ */ new Map(), tris = [], owner = new Int32Array(vvd.count).fill(-1);
    let id = 0;
    model.mdl.bodyParts.forEach((b, p) => b.models.forEach((m, k) => {
      owner.fill(id++, m.vertexStart, m.vertexStart + m.numVertices);
      model.vtx.bodyParts[p]?.[k]?.forEach((l) => l.meshes.forEach((idx, h) => {
        const o = m.vertexStart + (m.meshes[h]?.vertexOffset ?? 0);
        for (let i = 0; i < idx.length; i += 3) tris.push(o + idx[i], o + idx[i + 2], o + idx[i + 1]);
      }));
    }));
    const P = this.positions;
    for (let v = 0; v < vvd.count; v++) {
      const key = `${owner[v]}|${P[v * 3].toFixed(4)}|${P[v * 3 + 1].toFixed(4)}|${P[v * 3 + 2].toFixed(4)}`;
      let g = map.get(key);
      if (g === void 0) map.set(key, g = map.size);
      this.group[v] = g;
    }
    this.groupCount = map.size;
    this.triangles = Uint32Array.from(tris);
    this.neighbours = Array.from({ length: map.size }, () => /* @__PURE__ */ new Set());
    for (let i = 0; i < tris.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = this.group[tris[i + e]], b = this.group[tris[i + (e + 1) % 3]];
      if (a !== b) {
        this.neighbours[a].add(b);
        this.neighbours[b].add(a);
      }
    }
    this.baseSmooth = this.smoothNormals();
    this.first = new Int32Array(map.size).fill(-1);
    this.group.forEach((g, v) => {
      if (this.first[g] < 0) this.first[g] = v;
    });
    this.guide = new Int32Array(map.size).fill(-1);
    for (let g = 0; g < map.size; g++) {
      let best = 0;
      for (const n of this.neighbours[g]) {
        const l = this.edge(g, n, this.baseSmooth, null);
        if (l > best) {
          best = l;
          this.guide[g] = n;
        }
      }
    }
    this.baseGuide = this.guides(this.baseSmooth);
  }
  model;
  positions;
  normals;
  group;
  groupCount;
  triangles;
  baseSmooth;
  baseNormals;
  neighbours;
  /** Voisin servant à mesurer la rotation de la surface en chaque point, et sa direction d'origine. */
  guide;
  baseGuide;
  first;
  /** Arête g → n projetée sur le plan de la surface ; renvoie sa longueur et écrit sa direction. */
  edge(g, n, normals, out) {
    const P = this.positions, a = this.first[g] * 3, b = this.first[n] * 3, o = g * 3, d = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const k = d[0] * normals[o] + d[1] * normals[o + 1] + d[2] * normals[o + 2], x = d[0] - k * normals[o], y = d[1] - k * normals[o + 1], z = d[2] - k * normals[o + 2], l = Math.hypot(x, y, z);
    if (out && l > 1e-9) {
      out[o] = x / l;
      out[o + 1] = y / l;
      out[o + 2] = z / l;
    }
    return l;
  }
  guides(normals) {
    const out = new Float32Array(this.groupCount * 3);
    this.guide.forEach((n, g) => {
      if (n >= 0) this.edge(g, n, normals, out);
    });
    return out;
  }
  // ───────────── Pièces ─────────────
  pieceOf = null;
  /** Numéro de la pièce (surface d'un seul tenant) à laquelle appartient chaque groupe de sommets. */
  pieces() {
    if (this.pieceOf) return this.pieceOf;
    const { mdl, vtx } = this.model, piece = new Int32Array(this.groupCount).fill(-1), P = this.positions, links = /* @__PURE__ */ new Map();
    const link = (a, b) => {
      const l = links.get(a);
      if (l) l.push(b);
      else links.set(a, [b]);
    };
    let id = 0;
    mdl.bodyParts.forEach((b, p) => b.models.forEach((m, k) => {
      const seeds = /* @__PURE__ */ new Set();
      vtx.bodyParts[p]?.[k]?.[0]?.meshes.forEach((idx, h) => {
        const o = m.vertexStart + (m.meshes[h]?.vertexOffset ?? 0);
        for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) {
          const x = this.group[o + idx[i + e]], y = this.group[o + idx[i + (e + 1) % 3]];
          seeds.add(x);
          link(x, y);
          link(y, x);
        }
      });
      for (const s of seeds) {
        if (piece[s] >= 0) continue;
        const stack = [s];
        piece[s] = id;
        while (stack.length) for (const n of links.get(stack.pop()) ?? []) if (piece[n] < 0) {
          piece[n] = id;
          stack.push(n);
        }
        id++;
      }
      const known = [...seeds];
      for (let v = m.vertexStart; v < m.vertexStart + m.numVertices; v++) {
        const g = this.group[v];
        if (piece[g] >= 0 || !known.length) continue;
        let best = Infinity;
        for (const n of known) {
          const o = this.first[n] * 3, d = (P[o] - P[v * 3]) ** 2 + (P[o + 1] - P[v * 3 + 1]) ** 2 + (P[o + 2] - P[v * 3 + 2]) ** 2;
          if (d < best) {
            best = d;
            piece[g] = piece[n];
          }
        }
      }
    }));
    return this.pieceOf = piece;
  }
  pieceAt(vertex) {
    return this.pieces()[this.group[vertex]];
  }
  pieceVertices(selected) {
    const piece = this.pieces(), out = /* @__PURE__ */ new Set();
    this.group.forEach((g, v) => {
      if (selected.has(piece[g])) out.add(v);
    });
    return out;
  }
  /** Applique une transformation (3 × 4, dans l'espace affiché) à des pièces, à partir des positions `start`. */
  transform(selected, t, start, skin) {
    const piece = this.pieces(), moved = /* @__PURE__ */ new Map(), P = this.positions;
    this.group.forEach((g, v) => {
      if (!selected.has(piece[g])) return;
      let to = moved.get(g);
      if (!to) {
        const m = this.blend(v, skin), at = (a3, x2, y2, z2) => [a3[0] * x2 + a3[1] * y2 + a3[2] * z2 + a3[3], a3[4] * x2 + a3[5] * y2 + a3[6] * z2 + a3[7], a3[8] * x2 + a3[9] * y2 + a3[10] * z2 + a3[11]];
        const shown = at(m, start[v * 3], start[v * 3 + 1], start[v * 3 + 2]), goal = at(t, ...shown);
        const [x, y, z] = [goal[0] - m[3], goal[1] - m[7], goal[2] - m[11]], [a, b, c, , d, e, f, , i, j, k] = m;
        const A = e * k - f * j, B = f * i - d * k, C = d * j - e * i, det = a * A + b * B + c * C;
        to = Math.abs(det) < 1e-9 ? [start[v * 3], start[v * 3 + 1], start[v * 3 + 2]] : [(A * x + (c * j - b * k) * y + (b * f - c * e) * z) / det, (B * x + (a * k - c * i) * y + (c * d - a * f) * z) / det, (C * x + (b * i - a * j) * y + (a * e - b * d) * z) / det];
        moved.set(g, to);
      }
      P.set(to, v * 3);
    });
    this.updateNormals();
  }
  /** Retire des pièces en réduisant leurs triangles à un point. */
  collapse(selected) {
    const piece = this.pieces(), centers = /* @__PURE__ */ new Map(), P = this.positions;
    this.group.forEach((g, v) => {
      const p = piece[g];
      if (!selected.has(p)) return;
      let c = centers.get(p);
      if (!c) centers.set(p, c = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]);
      P.set(c, v * 3);
    });
    this.updateNormals();
  }
  blend(v, skin) {
    const vvd = this.model.vvd, m = new Array(12).fill(0);
    for (let k = 0; k < 3; k++) {
      const w = vvd.boneWeights[v * 4 + k];
      if (w) {
        const o = vvd.boneIndices[v * 4 + k] * 12;
        for (let i = 0; i < 12; i++) m[i] += skin[o + i] * w;
      }
    }
    return m;
  }
  load(positions) {
    this.positions.set(positions);
    this.updateNormals();
  }
  smoothNormals() {
    const n = new Float32Array(this.groupCount * 3), P = this.positions, T = this.triangles;
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) {
        const g = this.group[T[i + k]] * 3;
        n[g] += x;
        n[g + 1] += y;
        n[g + 2] += z;
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]);
      if (l > 1e-12) for (let k = 0; k < 3; k++) n[i + k] /= l;
    }
    return n;
  }
  /** Fait tourner chaque normale d'origine comme la surface a tourné : les arêtes vives sont conservées. */
  updateNormals() {
    const now = this.smoothNormals(), guide = this.guides(now), G = this.baseGuide;
    for (let v = 0; v < this.group.length; v++) {
      const g = this.group[v] * 3, o = v * 3;
      const [ax, ay, az] = [this.baseSmooth[g], this.baseSmooth[g + 1], this.baseSmooth[g + 2]], [bx, by, bz] = [now[g], now[g + 1], now[g + 2]];
      const d = ax * bx + ay * by + az * bz, x = this.baseNormals[o], y = this.baseNormals[o + 1], z = this.baseNormals[o + 2];
      const [ex, ey, ez] = [G[g], G[g + 1], G[g + 2]], [fx, fy, fz] = [guide[g], guide[g + 1], guide[g + 2]], same = d > 0.999999 && ex * fx + ey * fy + ez * fz > 0.999999;
      if (!same && (ex || ey || ez) && (fx || fy || fz) && (ax || ay || az) && (bx || by || bz)) {
        const n = ax * x + ay * y + az * z, e = ex * x + ey * y + ez * z, c = (ay * ez - az * ey) * x + (az * ex - ax * ez) * y + (ax * ey - ay * ex) * z;
        this.normals.set([bx * n + fx * e + (by * fz - bz * fy) * c, by * n + fy * e + (bz * fx - bx * fz) * c, bz * n + fz * e + (bx * fy - by * fx) * c], o);
        continue;
      }
      if (d > 0.999999 || d < -0.99 || !(ax || ay || az) || !(bx || by || bz)) {
        this.normals.set([x, y, z], o);
        continue;
      }
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, k = (cx * x + cy * y + cz * z) / (1 + d);
      this.normals.set([x * d + (cy * z - cz * y) + cx * k, y * d + (cz * x - cx * z) + cy * k, z * d + (cx * y - cy * x) + cz * k], o);
    }
  }
  /**
   * Applique un coup de pinceau. `skin` : matrices 3x4 (pose → modèle affiché) par os ; `active` : plages de sommets visibles.
   * `direction` est exprimée dans l'espace affiché.
   */
  stroke(brush, center, direction, radius, amount, skin, active, selection) {
    const P = this.positions, weights = selection ?? /* @__PURE__ */ new Map(), rep = /* @__PURE__ */ new Map();
    const matrix = (v) => this.blend(v, skin);
    for (const [from, to] of active) for (let v = from; v < to; v++) {
      const g = this.group[v];
      if (rep.has(g)) continue;
      if (selection && !selection.has(g)) continue;
      const m = matrix(v), x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      if (!selection) {
        const d = Math.hypot(m[0] * x + m[1] * y + m[2] * z + m[3] - center[0], m[4] * x + m[5] * y + m[6] * z + m[7] - center[1], m[8] * x + m[9] * y + m[10] * z + m[11] - center[2]) / radius;
        if (d >= 1) {
          rep.set(g, -1);
          continue;
        }
        weights.set(g, (1 - d * d) ** 2);
      }
      rep.set(g, v);
    }
    const smooth = brush === "gonfler" ? this.smoothNormals() : null, moves = /* @__PURE__ */ new Map();
    const at = /* @__PURE__ */ new Map();
    if (brush === "lisser") this.group.forEach((g, v) => {
      if (!at.has(g)) at.set(g, v);
    });
    for (const [g, w] of weights) {
      const v = rep.get(g);
      if (v === void 0 || v < 0) continue;
      if (brush === "lisser") {
        const near = this.neighbours[g];
        if (!near.size) continue;
        const avg = [0, 0, 0];
        for (const n of near) for (let k = 0; k < 3; k++) avg[k] += P[at.get(n) * 3 + k] / near.size;
        moves.set(g, [0, 1, 2].map((k) => (avg[k] - P[v * 3 + k]) * w * Math.min(1, amount)));
      } else if (smooth) moves.set(g, [0, 1, 2].map((k) => smooth[g * 3 + k] * w * amount));
      else {
        const m = matrix(v);
        moves.set(g, [0, 1, 2].map((k) => (m[k] * direction[0] + m[4 + k] * direction[1] + m[8 + k] * direction[2]) * w * amount));
      }
    }
    this.group.forEach((g, v) => {
      const d = moves.get(g);
      if (d) for (let k = 0; k < 3; k++) P[v * 3 + k] += d[k];
    });
    this.updateNormals();
    return weights;
  }
};

// src/editing/attachments.ts
var RAD = Math.PI / 180;
function composeMatrix(position, [pitch, yaw, roll]) {
  const sp = Math.sin(pitch * RAD), cp = Math.cos(pitch * RAD), sy = Math.sin(yaw * RAD), cy = Math.cos(yaw * RAD), sr = Math.sin(roll * RAD), cr = Math.cos(roll * RAD);
  return [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy, position[0], cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy, position[1], -sp, sr * cp, cr * cp, position[2]];
}
var matrixPosition = (m) => [m[3], m[7], m[11]];
function matrixAngles(m) {
  const flat = Math.hypot(m[0], m[4]), pitch = Math.atan2(-m[8], flat) / RAD;
  return flat > 1e-3 ? [pitch, Math.atan2(m[4], m[0]) / RAD, Math.atan2(m[9], m[10]) / RAD] : [pitch, Math.atan2(-m[1], m[5]) / RAD, 0];
}
var trim = (v, digits) => {
  const s = String(Number(v.toFixed(digits)));
  return s === "-0" ? "0" : s;
};
var triple = (t, digits = 3) => t.map((v) => trim(v, digits)).join(" ");
function qcLine(a, bone) {
  return `$attachment "${a.name}" "${bone}" ${triple(matrixPosition(a.local))} rotate ${triple(matrixAngles(a.local))}`;
}

// src/editing/qc.ts
var num = (v, d = 4) => {
  const s = String(Number(v.toFixed(d)));
  return s === "-0" ? "0" : s;
};
var toQc = (p) => [p[1], -p[0], p[2]].map((v) => num(v)).join(" ");
var fromQc = ([a, b, c]) => [-b || 0, a, c];
var boxLine = (b, bone) => `$hbox ${b.group} "${bone}" ${[...b.min, ...b.max].map((v) => num(v)).join(" ")}${b.name ? ` "${b.name}"` : ""}`;
function originalHeader(mdl) {
  return { surfaceProp: mdl.surfaceProp, cdMaterials: mdl.textureDirs.slice(), eye: [...mdl.eyePosition], illum: [...mdl.reader.vec3(92)], boxes: mdl.hitboxSets[0]?.boxes.slice() ?? [] };
}
function writeQc(m) {
  const { mdl, header } = m, bone = (i) => mdl.bones[i]?.name ?? "", out = [];
  const block = (title, lines) => {
    if (lines.length) out.push(`// ${title}`, ...lines, "");
  };
  out.push("// QC reconstruit depuis le mod\xE8le compil\xE9.", "// Modifiez une ligne, puis cliquez sur \xAB Appliquer \xBB.", "");
  block(`Mod\xE8le : ${mdl.name}`, m.scaleBlocker ? [] : [`$scale ${num(m.scale)}`]);
  block("Mati\xE8re (sons et impacts)", [`$surfaceprop "${header.surfaceProp}"`]);
  block("Dossiers des mat\xE9riaux", header.cdMaterials.map((d) => `$cdmaterials "${d.replace(/\/$/, "")}"`));
  block("Hauteur des yeux et point d\u2019\xE9clairage", [`$eyeposition ${toQc(header.eye)}`, `$illumposition ${toQc(header.illum)}`]);
  block("Ancrages : nom, os, position, rotation", m.attachments.map((a) => qcLine(a, bone(a.bone))));
  block("Zones de touche : groupe, os, coin minimum, coin maximum", header.boxes.map((b) => boxLine(b, bone(b.bone))));
  block("Animations contenues dans ce mod\xE8le", m.sequences.map((s) => `$sequence "${s.name}" { fps ${num(s.fps, 3)}${s.loop ? " loop" : ""} } // ${s.frames} image${s.frames > 1 ? "s" : ""}${s.activity ? `, ${s.activity}` : ""}`));
  const parts = mdl.bodyParts.flatMap((b) => b.models.length > 1 ? [`//   $bodygroup "${b.name}" : ${b.models.map((x) => x.name || "vide").join(", ")}`] : []);
  block("Pour information (demande une recompilation) :", [`//   $modelname "${mdl.name}"`, ...parts, ...mdl.includeModels.map((i) => `//   $includemodel "${i.replace(/^models\//, "")}"`)]);
  return `${out.join("\n").trimEnd()}
`;
}
function statements(text) {
  const tokens = [], re = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"([^"\n]*)"?|[{}]|[^\s{}"]+|\n/g;
  let line = 1;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0] === "\n") {
      line++;
      continue;
    }
    if (m[0].startsWith("//")) continue;
    if (m[0].startsWith("/*")) {
      line += m[0].split("\n").length - 1;
      continue;
    }
    tokens.push({ text: m[1] ?? m[0], line, quoted: m[0].startsWith('"') });
  }
  const out = [];
  let depth = 0, current = null, last = 0;
  for (const t of tokens) {
    const open2 = !t.quoted && t.text === "{", close = !t.quoted && t.text === "}";
    if (depth === 0 && !open2 && !close && t.line !== last) {
      current = { command: t.quoted ? "" : t.text.toLowerCase(), line: t.line, args: [] };
      out.push(current);
      if (t.quoted) current.args.push(t);
    } else current?.args.push(t);
    if (open2) depth++;
    else if (close) depth = Math.max(0, depth - 1);
    last = t.line;
  }
  return out;
}
var NEEDS_COMPILE = "Cette commande demande une recompilation. Mettez-la dans un vrai fichier .qc.";
function readQc(text, m) {
  const { mdl } = m, problems = [], attachments = [], boxes = [], dirs = [], seen = /* @__PURE__ */ new Set();
  const header = { ...m.header, cdMaterials: dirs, boxes }, sequences = m.sequences.map(({ fps, loop }) => ({ fps, loop }));
  let scale = m.scale, hasDirs = false;
  const bones = new Map(mdl.bones.map((b) => [b.name.toLowerCase(), b.index]));
  for (const { command, line, args } of statements(text)) {
    const fail = (t) => {
      problems.push({ line, text: t, warning: false });
    }, warn = (t) => {
      problems.push({ line, text: t, warning: true });
    };
    const words = args.map((a) => a.text), numbers = (from, count2) => {
      const n = words.slice(from, from + count2).map((w) => w.trim() === "" ? NaN : Number(w));
      if (n.length < count2 || n.some((v) => !Number.isFinite(v))) {
        fail(`Il faut ${count2} nombre${count2 > 1 ? "s" : ""} ici.`);
        return null;
      }
      return n;
    };
    const boneOf = (name) => {
      const b = bones.get((name ?? "").toLowerCase());
      if (b === void 0) {
        fail(`L\u2019os \xAB ${name ?? ""} \xBB n\u2019existe pas dans ce mod\xE8le.`);
        return null;
      }
      return b;
    };
    if (command === "$scale") {
      const n = numbers(0, 1);
      if (n && (n[0] < 0.01 || n[0] > 100)) fail("L\u2019\xE9chelle doit \xEAtre comprise entre 0,01 et 100.");
      else if (n && m.scaleBlocker && n[0] !== 1) fail(m.scaleBlocker);
      else if (n && !m.scaleBlocker) scale = n[0];
    } else if (command === "$surfaceprop") {
      if (/^[\x20-\x7e]*$/.test(words[0] ?? "")) header.surfaceProp = words[0] ?? "";
      else fail("Nom de mati\xE8re invalide.");
    } else if (command === "$cdmaterials") {
      hasDirs = true;
      for (const w of words) {
        const d = w.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^materials\//i, "").replace(/\/*$/, "");
        if (d.includes("..") || /[^\x20-\x7e]/.test(d)) fail("Chemin de mat\xE9riaux invalide.");
        else dirs.push(d ? `${d}/` : "");
      }
      if (!words.length) dirs.push("");
    } else if (command === "$eyeposition" || command === "$illumposition") {
      const n = numbers(0, 3), key = command === "$eyeposition" ? "eye" : "illum";
      if (n && n.map((v) => num(v)).join(" ") !== toQc(m.header[key])) header[key] = fromQc(n);
    } else if (command === "$attachment") {
      const name = words[0] ?? "", bone = boneOf(words[1]), p = bone === null ? null : numbers(2, 3);
      if (!/^[\x20-\x7e]+$/.test(name)) {
        fail("Il manque le nom de l\u2019ancrage.");
        continue;
      }
      if (bone === null || !p) continue;
      if (attachments.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
        fail(`L\u2019ancrage \xAB ${name} \xBB est \xE9crit deux fois.`);
        continue;
      }
      let angles = [0, 0, 0], ok = true;
      for (let i = 5; i < words.length && ok; i++) {
        const w = words[i].toLowerCase();
        if (w === "rotate") {
          const r = numbers(i + 1, 3);
          if (r) angles = r;
          else ok = false;
          i += 3;
        } else if (w !== "rigid") {
          fail(`\xAB ${words[i]} \xBB n\u2019est pas pris en charge ici. Utilisez \xAB rotate x y z \xBB.`);
          ok = false;
        }
      }
      if (!ok) continue;
      const old = m.attachments.find((a) => a.name.toLowerCase() === name.toLowerCase()), next = { name, bone, local: composeMatrix(p, angles), source: old?.source ?? -1 };
      attachments.push(old && old.name === name && qcLine(old, mdl.bones[old.bone].name) === qcLine(next, mdl.bones[bone].name) ? old : { ...next, source: old && old.name === name ? old.source : -1 });
    } else if (command === "$hbox") {
      const group = numbers(0, 1), bone = group && boneOf(words[1]), n = bone === null || bone === void 0 ? null : numbers(2, 6);
      if (!group || bone === null || !n) continue;
      if (!Number.isInteger(group[0]) || group[0] < 0 || group[0] > 255) {
        fail("Le groupe est un nombre entier, de 0 \xE0 7 dans le jeu.");
        continue;
      }
      if (n[0] > n[3] || n[1] > n[4] || n[2] > n[5]) {
        fail("Le coin minimum doit \xEAtre plus petit que le coin maximum.");
        continue;
      }
      const box = { bone, group: group[0], min: n.slice(0, 3), max: n.slice(3, 6), name: words[8] ?? "" };
      boxes.push(m.header.boxes.find((b) => boxLine(b, mdl.bones[b.bone]?.name ?? "") === boxLine(box, mdl.bones[box.bone].name)) ?? box);
    } else if (command === "$sequence") {
      const i = m.sequences.findIndex((s2, k) => !seen.has(k) && s2.name.toLowerCase() === (words[0] ?? "").toLowerCase());
      if (i < 0) {
        fail(`Aucune animation \xAB ${words[0] ?? ""} \xBB dans ce mod\xE8le. En ajouter une demande une recompilation.`);
        continue;
      }
      seen.add(i);
      const now = sequences[i], s = m.sequences[i];
      now.loop = false;
      for (let k = 1; k < words.length; k++) {
        const w = words[k].toLowerCase();
        if (w === "{" || w === "}") continue;
        if (w === "loop") now.loop = true;
        else if (w === "fps") {
          const n = numbers(k + 1, 1);
          if (n && !(n[0] > 0 && n[0] <= 1e3)) fail("La cadence doit \xEAtre comprise entre 0 et 1000.");
          else if (n && num(n[0], 3) !== num(s.fps, 3)) now.fps = n[0];
          k++;
        } else {
          warn(`\xAB ${words[k]} \xBB est ignor\xE9 : seuls \xAB fps \xBB et \xAB loop \xBB peuvent changer sans recompiler.`);
          break;
        }
      }
    } else if (command.startsWith("$")) fail(NEEDS_COMPILE);
    else fail(`\xAB ${command || words[0] || ""} \xBB n\u2019est pas une commande QC.`);
  }
  if (!hasDirs) {
    dirs.push(...m.header.cdMaterials);
    if (dirs.length) problems.push({ line: 0, text: "Aucun $cdmaterials : les dossiers d\u2019origine sont gard\xE9s.", warning: true });
  }
  m.sequences.forEach((s, i) => {
    if (!seen.has(i)) problems.push({ line: 0, text: `L\u2019animation \xAB ${s.name} \xBB n\u2019est plus dans le texte, mais elle reste dans le mod\xE8le.`, warning: true });
  });
  return { result: { attachments, header, scale, sequences }, problems };
}

// src/main/gameFiles.ts
import * as fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import * as path from "node:path";

// src/core/vpk.ts
var VPK_IN_DIR = 32767;
var USEFUL = /* @__PURE__ */ new Set(["mdl", "vvd", "vtx", "phy", "ani", "vmt", "vtf"]);
function parseVpkIndex(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 12 || r.u32(0) !== 1437209140) throw new ModelError("Archive VPK illisible", `${label} n\u2019est pas une archive VPK valide.`);
  const version = r.u32(4), treeSize = r.u32(8);
  if (version !== 1 && version !== 2) throw new ModelError("Archive VPK incompatible", `${label} utilise la version ${version} du format VPK.`);
  let p = version === 1 ? 12 : 28;
  const dataOffset = p + treeSize;
  const entries = /* @__PURE__ */ new Map();
  const str = () => {
    const s = r.cstr(p, 4096);
    p += s.length + 1;
    return s;
  };
  for (let ext = str(); ext; ext = str()) {
    const keep = USEFUL.has(ext.toLowerCase());
    for (let dir = str(); dir; dir = str()) {
      const prefix = dir === " " ? "" : `${dir}/`;
      for (let name = str(); name; name = str()) {
        r.need(p, 18);
        const preloadLength = r.u16(p + 4);
        if (keep) entries.set(`${prefix}${name}.${ext}`.toLowerCase(), { archive: r.u16(p + 6), offset: r.u32(p + 8), length: r.u32(p + 12), preloadOffset: p + 18, preloadLength });
        p += 18 + preloadLength;
      }
    }
  }
  return { entries, dataOffset };
}

// src/main/gameFiles.ts
var child = (kv, key) => kv.find((e) => e[0].toLowerCase() === key.toLowerCase() && typeof e[1] !== "string")?.[1] ?? [];
var isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
var toGame = (p) => p.toLowerCase().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
var VpkArchive = class _VpkArchive {
  constructor(file, index, dir) {
    this.file = file;
    this.index = index;
    this.dir = dir;
  }
  file;
  index;
  dir;
  static async open(file) {
    const dir = await fs.readFile(file);
    return new _VpkArchive(file, parseVpkIndex(dir, path.basename(file)), dir);
  }
  has(p) {
    return this.index.entries.has(p);
  }
  paths() {
    return this.index.entries.keys();
  }
  async read(p) {
    const e = this.index.entries.get(p);
    if (!e) return null;
    const out = new Uint8Array(e.preloadLength + e.length);
    out.set(this.dir.subarray(e.preloadOffset, e.preloadOffset + e.preloadLength));
    if (e.length === 0) return out;
    if (e.archive === VPK_IN_DIR) {
      const at = this.index.dataOffset + e.offset;
      out.set(this.dir.subarray(at, at + e.length), e.preloadLength);
      return out;
    }
    const part2 = this.file.replace(/_dir\.vpk$/i, `_${String(e.archive).padStart(3, "0")}.vpk`);
    const h = await fs.open(part2, "r");
    try {
      const { bytesRead } = await h.read(out, e.preloadLength, e.length, e.offset);
      if (bytesRead !== e.length) throw new ModelError("Archive du jeu incompl\xE8te", `${path.basename(part2)} est tronqu\xE9e.`, "V\xE9rifiez l\u2019int\xE9grit\xE9 des fichiers du jeu dans Steam.");
    } finally {
      await h.close();
    }
    return out;
  }
};
var GameFiles = class _GameFiles {
  mounts = [];
  userRoots = [];
  /** Problèmes rencontrés en ouvrant les archives du jeu. */
  warnings = [];
  gameDir = "";
  /** Dossiers supplémentaires de l'utilisateur, fouillés comme des contenus de jeu. */
  setUserRoots(roots) {
    this.looseTextures = null;
    this.userRoots = roots.filter((r) => isDir(path.join(r, "materials")) || isDir(path.join(r, "models")));
  }
  /** Accepte le dossier d'installation ou son sous-dossier « cstrike ». Renvoie le dossier normalisé, ou null. */
  static normalizeGameDir(dir) {
    for (const d of [dir, path.dirname(dir)]) if (existsSync(path.join(d, "cstrike", "gameinfo.txt"))) return d;
    return null;
  }
  async mountGame(dir) {
    this.mounts = [];
    this.warnings = [];
    this.looseTextures = null;
    this.gameDir = dir;
    if (!dir) return;
    const mod = path.join(dir, "cstrike");
    const info = parseKeyValues(decodeText(await fs.readFile(path.join(mod, "gameinfo.txt"))));
    const searchPaths = child(child(child(info, "GameInfo"), "FileSystem"), "SearchPaths");
    const seen = /* @__PURE__ */ new Set();
    const mountDir = (root) => {
      if (!seen.has(root.toLowerCase()) && isDir(root)) {
        seen.add(root.toLowerCase());
        this.mounts.push({ kind: "dir", root });
      }
    };
    const mountVpk = async (file) => {
      const real = existsSync(file) ? file : file.replace(/\.vpk$/i, "_dir.vpk");
      if (seen.has(real.toLowerCase()) || !existsSync(real)) return;
      seen.add(real.toLowerCase());
      try {
        this.mounts.push({ kind: "vpk", archive: await VpkArchive.open(real) });
      } catch (e) {
        this.warnings.push(`${path.basename(real)} : ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    for (const [, value] of searchPaths) {
      if (typeof value !== "string") continue;
      const p = value.includes("|gameinfo_path|") ? path.join(mod, value.replace("|gameinfo_path|", "")) : path.join(dir, value.replace("|all_source_engine_paths|", ""));
      if (p.endsWith("*")) {
        const parent = path.dirname(p);
        if (!isDir(parent)) continue;
        for (const e of (await fs.readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.isDirectory()) mountDir(path.join(parent, e.name));
          else if (/\.vpk$/i.test(e.name) && !/_\d{3}\.vpk$/i.test(e.name)) await mountVpk(path.join(parent, e.name));
        }
      } else if (/\.vpk$/i.test(p)) await mountVpk(p);
      else mountDir(path.resolve(p));
    }
  }
  async read(ref) {
    if (ref.kind === "disk") {
      try {
        return { ref, data: await fs.readFile(ref.path) };
      } catch (e) {
        const code = e.code;
        if (code === "ENOENT") throw new ModelError("Fichier introuvable", `${ref.path} n\u2019existe plus \xE0 cet emplacement.`, "Il a peut-\xEAtre \xE9t\xE9 d\xE9plac\xE9, renomm\xE9 ou supprim\xE9.");
        if (code === "EACCES" || code === "EPERM" || code === "EBUSY") throw new ModelError("Fichier inaccessible", `Windows refuse la lecture de ${ref.path}.`, "Fermez le programme qui l\u2019utilise ou v\xE9rifiez vos droits d\u2019acc\xE8s.");
        throw e;
      }
    }
    const m = this.mounts.find((x) => x.kind === "vpk" && x.archive.file.toLowerCase() === ref.archive.toLowerCase());
    const archive = m?.kind === "vpk" ? m.archive : existsSync(ref.archive) ? await VpkArchive.open(ref.archive) : null;
    const data = await archive?.read(toGame(ref.path));
    if (!data) throw new ModelError("Fichier introuvable", `${ref.path} n\u2019est plus pr\xE9sent dans les archives du jeu.`, "V\xE9rifiez le dossier de Counter-Strike: Source dans les param\xE8tres.");
    return { ref, data };
  }
  async sibling(ref, name) {
    const next = ref.kind === "disk" ? { kind: "disk", path: path.join(path.dirname(ref.path), name) } : { kind: "vpk", archive: ref.archive, path: toGame(path.posix.join(path.posix.dirname(ref.path), name)) };
    return this.tryRead(next);
  }
  async tryRead(ref) {
    if (ref.kind === "disk") {
      try {
        return { ref, data: await fs.readFile(ref.path) };
      } catch {
        return null;
      }
    }
    const m = this.mounts.find((x) => x.kind === "vpk" && x.archive.file === ref.archive);
    if (m?.kind !== "vpk" || !m.archive.has(ref.path)) return null;
    return this.read(ref);
  }
  /** Racines de contenu déduites de l'emplacement du modèle (dossiers contenant models/ ou materials/). */
  static contextRoots(ref) {
    if (ref.kind !== "disk") return [];
    const roots = [];
    let dir = path.dirname(ref.path);
    for (let i = 0; i < 12; i++) {
      const parent = path.dirname(dir);
      if (path.basename(dir).toLowerCase() === "models") roots.push(parent);
      else if (isDir(path.join(dir, "materials"))) roots.push(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return [...new Set(roots)];
  }
  async resolve(gamePath2, context) {
    const p = toGame(gamePath2);
    if (p.split("/").includes("..")) return null;
    for (const root of [..._GameFiles.contextRoots(context), ...this.userRoots]) {
      const hit = await this.tryRead({ kind: "disk", path: path.join(root, p) });
      if (hit) return hit;
    }
    for (const m of this.mounts) {
      if (m.kind === "vpk") {
        if (m.archive.has(p)) return this.read({ kind: "vpk", archive: m.archive.file, path: p });
      } else {
        const hit = await this.tryRead({ kind: "disk", path: path.join(m.root, p) });
        if (hit) return hit;
      }
    }
    if (context.kind === "disk" && /\.(vmt|vtf)$/.test(p)) return this.sibling(context, path.posix.basename(p));
    return null;
  }
  looseTextures = null;
  /** Recherche des textures par nom dans le jeu et les dossiers ajoutés. */
  async searchTextures(query, limit) {
    const words = toGame(query).split(/\s+/).filter(Boolean), out = [];
    if (!words.length) return out;
    const add = (t) => {
      if (out.length < limit && words.every((w) => t.path.includes(w))) out.push(t);
    };
    this.looseTextures ??= (async () => {
      const roots = [...this.userRoots, ...this.mounts.flatMap((m) => m.kind === "dir" ? [m.root] : [])];
      const lists = await Promise.all(roots.map(async (root) => (await findFiles(path.join(root, "materials"), /\.vtf$/i, 5e4)).map((f) => ({ path: toGame(path.relative(root, f)), ref: { kind: "disk", path: f }, origin: root }))));
      return lists.flat();
    })();
    (await this.looseTextures).forEach(add);
    for (const m of this.mounts) if (m.kind === "vpk") {
      for (const p of m.archive.paths()) if (p.endsWith(".vtf")) add({ path: p, ref: { kind: "vpk", archive: m.archive.file, path: p }, origin: path.basename(m.archive.file) });
    }
    return out;
  }
  /** Tous les modèles du jeu (archives et dossiers), sans doublons. */
  async listModels() {
    const out = /* @__PURE__ */ new Map();
    for (const m of this.mounts) {
      if (m.kind === "vpk") {
        const origin = path.basename(m.archive.file).replace(/_dir\.vpk$/i, ".vpk");
        for (const p of m.archive.paths()) if (p.endsWith(".mdl") && !out.has(p)) out.set(p, { path: p, origin, ref: { kind: "vpk", archive: m.archive.file, path: p } });
      } else for (const file of await findModels(path.join(m.root, "models"), 5e4)) {
        const p = toGame(path.relative(m.root, file));
        if (!out.has(p)) out.set(p, { path: p, origin: path.relative(this.gameDir, m.root).replace(/\\/g, "/"), ref: { kind: "disk", path: file } });
      }
    }
    return [...out.values()].sort((a, b) => a.path < b.path ? -1 : 1);
  }
};
var findModels = (root, limit) => findFiles(root, /\.mdl$/i, limit);
async function findFiles(root, pattern, limit) {
  const out = [], queue = [root];
  while (queue.length && out.length < limit) {
    const batch = queue.splice(0, 32);
    const lists = await Promise.all(batch.map((d) => fs.readdir(d, { withFileTypes: true }).then((l) => ({ d, l }), () => ({ d, l: [] }))));
    for (const { d, l } of lists) for (const e of l) {
      if (e.isDirectory()) {
        if (!/^(node_modules|\$recycle\.bin|system volume information)$/i.test(e.name)) queue.push(path.join(d, e.name));
      } else if (pattern.test(e.name)) out.push(path.join(d, e.name));
    }
  }
  return out;
}

// src/textures/materials.ts
var TEXTURE_PARAMS = [
  ["$basetexture", "Couleur"],
  ["$bumpmap", "Relief (normales)"],
  ["$normalmap", "Relief (normales)"],
  ["$envmapmask", "Masque de reflets"],
  ["$phongexponenttexture", "Brillance"],
  ["$selfillummask", "Masque lumineux"],
  ["$detail", "D\xE9tail"],
  ["$iris", "Iris"],
  ["$lightwarptexture", "D\xE9grad\xE9 d\u2019\xE9clairage"]
];
var MaterialLibrary = class {
  constructor(provider, context) {
    this.provider = provider;
    this.context = context;
  }
  provider;
  context;
  textures = /* @__PURE__ */ new Map();
  loadAll(mdl) {
    return Promise.all(mdl.textures.map((t, i) => this.loadMaterial(i, t.name, mdl.textureDirs)));
  }
  async loadMaterial(index, name, dirs) {
    const clean2 = normalizeMaterialPath(name), tried = [];
    const entry = { index, name, status: "absent", error: "", source: "", vmt: null, textures: [], tried };
    const candidates = [.../* @__PURE__ */ new Set([...dirs.map((d) => normalizeMaterialPath(`${d}/${clean2}`)), clean2])];
    for (const c of candidates) {
      const path2 = `materials/${c}.vmt`;
      tried.push(path2);
      const hit = await this.provider.resolve(path2, this.context);
      if (!hit) continue;
      entry.source = refPath(hit.ref);
      let vmt = parseVmt(hit.data);
      if (!vmt) return { ...entry, status: "invalide", error: "Le fichier VMT ne contient pas de mat\xE9riau lisible." };
      const text = vmt.text;
      for (let depth = 0; vmt.include && depth < 8; depth++) {
        const parentPath = `materials/${normalizeMaterialPath(vmt.include)}.vmt`;
        const parentHit = await this.provider.resolve(parentPath, this.context), parent = parentHit && parseVmt(parentHit.data);
        if (!parent) {
          entry.error = `Le mat\xE9riau parent ${parentPath} est introuvable.`;
          break;
        }
        vmt = mergePatch(vmt, parent);
      }
      entry.vmt = { ...vmt, text };
      entry.status = "ok";
      for (const [param, role] of TEXTURE_PARAMS) {
        const value = vmt.params.get(param);
        if (value && !value.startsWith("_rt_")) entry.textures.push({ param, role, texture: await this.loadTexture(value) });
      }
      return entry;
    }
    return entry;
  }
  loadTexture(rawPath) {
    const path2 = normalizeMaterialPath(rawPath);
    let pending = this.textures.get(path2);
    if (!pending) this.textures.set(path2, pending = this.readTexture(path2));
    return pending;
  }
  async readTexture(path2) {
    const file = `materials/${path2}.vtf`, hit = await this.provider.resolve(file, this.context);
    const entry = { path: path2, status: "absente", error: "", source: "", data: null, info: null };
    if (!hit) return entry;
    entry.source = refPath(hit.ref);
    try {
      return { ...entry, info: parseVtfInfo(hit.data, file), data: hit.data, status: "ok" };
    } catch (e) {
      return { ...entry, status: "invalide", error: e instanceof ModelError ? e.message : String(e) };
    }
  }
};

// tests/edition.ts
var [part, total] = (process.argv[2] ?? "0/1").split("/").map(Number);
var step = Number(process.argv[3] ?? 1);
var game = new GameFiles();
await game.mountGame(process.env["CSS_DIR"] ?? "D:/SteamLibrary/steamapps/common/Counter-Strike Source");
var list = (await game.listModels()).filter((_, i) => i % step === 0).filter((_, i) => i % total === part);
var tally = /* @__PURE__ */ new Map();
var samples = /* @__PURE__ */ new Map();
var count = (k, sample = "") => {
  tally.set(k, (tally.get(k) ?? 0) + 1);
  if (sample && !samples.has(k)) samples.set(k, sample);
};
function memory(files) {
  const map = new Map(files.map((f) => [f.path, f.data])), get = (p) => {
    const data = map.get(p);
    return data ? { ref: { kind: "disk", path: p }, data } : null;
  };
  return { read: async (r) => get(r.path), sibling: async (r, n) => get(r.path.replace(/[^/]*$/, n)), resolve: async (p, c) => get(p) ?? game.resolve(p, c) };
}
function skinned(m) {
  const vm = buildVirtualModel(m.animSources), pose = new PoseEvaluator(vm), v = m.vvd, out = [], skin = new Float64Array(vm.bones.length * 12);
  for (const s of [null, vm.sequences[0], vm.sequences[Math.floor(vm.sequences.length / 2)], vm.sequences.at(-1)]) {
    if (s === void 0) continue;
    pose.evaluate(s, 0.4, 0.4);
    vm.bones.forEach((b, i) => concat(pose.boneToModel, i * 12, b.poseToBone, 0, skin, i * 12));
    const p = new Float64Array(v.count * 3);
    for (let i = 0; i < v.count; i++) for (let k = 0; k < 3; k++) {
      const w = v.boneWeights[i * 4 + k];
      if (w) {
        const o = v.boneIndices[i * 4 + k] * 12;
        for (let a = 0; a < 3; a++) p[i * 3 + a] += w * (skin[o + a * 4] * v.positions[i * 3] + skin[o + a * 4 + 1] * v.positions[i * 3 + 1] + skin[o + a * 4 + 2] * v.positions[i * 3 + 2] + skin[o + a * 4 + 3]);
      }
    }
    out.push(p);
  }
  return out;
}
var span = (p) => {
  let m = 1;
  for (const x of p) m = Math.max(m, Math.abs(x));
  return m;
};
for (const m of list) {
  try {
    const model = await loadModel(game, m.ref);
    if (!model.vvd) {
      count("animations seules");
      continue;
    }
    const materials = await new MaterialLibrary(game, m.ref).loadAll(model.mdl), before = skinned(model);
    const reload = async (state, normals) => {
      const c = await buildCopy(game, model, materials, state, normals, "essai_copie", false);
      return loadModel(memory(c.files), { kind: "disk", path: c.mdlPath });
    };
    const compare = (label, after, k) => before.forEach((p, i) => {
      let worst = 0;
      for (let j = 0; j < p.length; j++) worst = Math.max(worst, Math.abs(p[j] * k - after[i][j]));
      if (!(worst < span(p) * 4e-3)) count(`!! ${label} pose ${i}`, `${m.path} \xE9cart ${worst.toFixed(3)} sur ${span(p).toFixed(0)}`);
    });
    const same = await reload(INITIAL, null);
    count("copie simple");
    if (same.diagnostics.length > model.diagnostics.length) count("!! nouveau diagnostic", `${m.path} ${same.diagnostics.map((d) => d.title)}`);
    if (refName(same.ref) !== "essai_copie.mdl" || !same.mdl.name.endsWith("essai_copie.mdl") || same.mdl.length !== same.mdl.reader.length) count("!! nom ou longueur", m.path);
    compare("copie", skinned(same), 1);
    if (model.vtx && model.vvd.count < 2e4) {
      const s = new SculptMesh(model), n = s.normals.slice();
      let turned = 0;
      s.load(model.vvd.positions);
      s.normals.forEach((x, i) => {
        turned = Math.max(turned, Math.abs(x - n[i]));
      });
      if (turned > 1e-6) count("!! normales modifi\xE9es sans sculpture", m.path);
      const identity = new Float64Array(model.mdl.bones.length * 12);
      for (let b = 0; b < model.mdl.bones.length; b++) identity[b * 12] = identity[b * 12 + 5] = identity[b * 12 + 10] = 1;
      {
        const all = /* @__PURE__ */ new Set();
        for (let v = 0; v < model.vvd.count; v++) all.add(s.pieceAt(v));
        const id = new Float64Array(model.mdl.bones.length * 12);
        for (let b = 0; b < model.mdl.bones.length; b++) id[b * 12] = id[b * 12 + 5] = id[b * 12 + 10] = 1;
        s.transform(all, [0, -1, 0, 5, 1, 0, 0, 0, 0, 0, 1, 0], model.vvd.positions, id);
        let bad = 0, off = 0;
        for (let v = 0; v < model.vvd.count; v++) {
          const q = model.vvd.positions, m2 = model.vvd.normals;
          off = Math.max(off, Math.abs(s.positions[v * 3] + q[v * 3 + 1] - 5), Math.abs(s.positions[v * 3 + 1] - q[v * 3]));
          if (Math.abs(s.normals[v * 3] + m2[v * 3 + 1]) > 0.02 || Math.abs(s.normals[v * 3 + 1] - m2[v * 3]) > 0.02) bad++;
        }
        count(off < 0.01 ? "pi\xE8ces tourn\xE9es" : "!! pi\xE8ces positions", m.path);
        if (bad > model.vvd.count * 0.01) count("!! normales apr\xE8s rotation", `${m.path} ${bad}/${model.vvd.count}`);
        s.load(model.vvd.positions);
      }
      const P = s.positions, c = [P[0], P[1], P[2]];
      s.stroke("tirer", c, [0, 0, 1], 5, 2, identity, [[0, model.vvd.count]], null);
      s.stroke("gonfler", c, [0, 0, 1], 5, 0.5, identity, [[0, model.vvd.count]], null);
      s.stroke("lisser", c, [0, 0, 1], 5, 0.5, identity, [[0, model.vvd.count]], null);
      const r = await reload({ ...INITIAL, positions: s.positions.slice() }, s.normals);
      let worst = 0;
      for (let i = 0; i < P.length; i++) worst = Math.max(worst, Math.abs(P[i] - r.vvd.positions[i]), Math.abs(s.normals[i] - r.vvd.normals[i]));
      if (!(worst < 1e-5)) count("!! sculpture", `${m.path} ${worst}`);
      else count("sculpture relue");
    }
    const own = model.mdl.sequences.length ? /* @__PURE__ */ new Map([[0, { speed: 2, loop: true }]]) : /* @__PURE__ */ new Map();
    if (own.size) {
      const r = await reload({ ...INITIAL, sequences: own }, null), a = model.mdl.sequences[0].blends[0];
      if (Math.abs(r.mdl.animations[a].fps - 2 * model.mdl.animations[a].fps) > 0.01 || !(r.mdl.sequences[0].flags & 1)) count("!! vitesse", m.path);
    }
    if (model.mdl.bones.length) {
      const list2 = model.mdl.attachments.map((a, source) => ({ ...a, source })), last = model.mdl.bones.length - 1, local = composeMatrix([1, 2, 3], [10, 20, 30]);
      if (list2[0]) list2[0] = { ...list2[0], local };
      const r = (await reload({ ...INITIAL, attachments: [...list2, { name: "nouveau", bone: last, local, source: -1 }] }, null)).mdl.attachments;
      const ok = r.length === list2.length + 1 && r.at(-1).name === "nouveau" && r.at(-1).bone === last && r.at(-1).local.every((x, i) => Math.abs(x - local[i]) < 1e-5) && list2.every((a, i) => r[i].name === a.name && r[i].bone === a.bone && a.local.every((x, k) => Math.abs(x - r[i].local[k]) < 1e-5));
      count(ok ? "ancrages relus" : "!! ancrages", m.path);
    }
    {
      const { mdl } = model, qm = { mdl, attachments: mdl.attachments.map((a, source) => ({ ...a, source })), header: originalHeader(mdl), scale: 1, scaleBlocker: scaleBlocker(mdl), sequences: mdl.sequences.map((s) => ({ name: s.name, activity: s.activity, fps: mdl.animations[s.blends[0] ?? 0]?.fps ?? 30, loop: (s.flags & 1) !== 0, frames: 1 })) };
      const text = writeQc(qm), same2 = readQc(text, qm);
      if (same2.problems.length) count("!! QC relu avec probl\xE8mes", `${m.path} ${same2.problems[0].line} ${same2.problems[0].text}`);
      else if (JSON.stringify(same2.result.header) !== JSON.stringify(qm.header) || same2.result.attachments.some((a, i) => a !== qm.attachments[i]) || same2.result.sequences.some((s, i) => s.fps !== qm.sequences[i].fps || s.loop !== qm.sequences[i].loop)) count("!! QC non neutre", m.path);
      else count("QC neutre");
      const bone = mdl.bones.at(-1).name, edited = readQc(`${text}
$cdmaterials "models/essai qc"
$surfaceprop "metal"
$eyeposition 1 2 3
$hbox 1 "${bone}" -1 -2 -3 4 5 6
$attachment "qc" "${bone}" 1 2 3 rotate 0 90 0
`, qm);
      if (edited.problems.length) count("!! QC modifi\xE9 refus\xE9", `${m.path} ${edited.problems[0].text}`);
      const r = await reload({ ...INITIAL, header: edited.result.header, attachments: edited.result.attachments }, null), b = r.mdl.hitboxSets[0]?.boxes;
      const ok = r.mdl.surfaceProp === "metal" && r.mdl.textureDirs.at(-1) === "models/essai qc/" && r.mdl.textureDirs.length === mdl.textureDirs.length + 1 && r.mdl.eyePosition.join() === "-2,1,3" && r.mdl.attachments.at(-1).name === "qc" && (!mdl.hitboxSets.length || b.length === mdl.hitboxSets[0].boxes.length + 1 && b.at(-1).max.join() === "4,5,6" && mdl.hitboxSets[0].boxes.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i])));
      count(ok ? "QC modifi\xE9 relu" : "!! QC perdu", m.path);
      if (model.phy && r.phy?.solids.length !== model.phy.solids.length) count("!! QC phy", m.path);
      if (model.phy && model.phy.solids[0]?.surfaceProp.toLowerCase() === mdl.surfaceProp.toLowerCase() && r.phy?.solids[0]?.surfaceProp !== "metal") count("!! QC mati\xE8re phy", m.path);
    }
    if (scaleBlocker(model.mdl)) {
      count("\xE9chelle refus\xE9e");
      continue;
    }
    const big = await reload({ ...INITIAL, scale: 1.5 }, null);
    count("\xE9chelle 1,5");
    compare("\xE9chelle", skinned(big), 1.5);
    model.phy?.solids.forEach((s, i) => {
      const t = big.phy?.solids[i]?.triangles;
      let worst = 0;
      s.triangles.forEach((x, j) => {
        worst = Math.max(worst, Math.abs(x * 1.5 - (t?.[j] ?? NaN)));
      });
      if (!(worst < 0.01) && s.triangles.length) count("!! collision", `${m.path} ${worst}`);
    });
    if (model.phy && !big.phy) count("!! phy perdu", m.path);
    if (Math.abs(big.mdl.hullMax[2] - model.mdl.hullMax[2] * 1.5) > 0.01) count("!! bo\xEEte", m.path);
  } catch (e) {
    count(`!! exception ${e.message.slice(0, 80)}`, m.path);
  }
}
for (const [k, v] of [...tally].sort()) console.log(`${String(v).padStart(6)}  ${k}${samples.has(k) ? `   ex. ${samples.get(k)}` : ""}`);
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL2NvcmUvbWF0aC50cyIsICIuLi9zcmMvY29yZS9lcnJvcnMudHMiLCAiLi4vc3JjL2NvcmUvYmluYXJ5LnRzIiwgIi4uL3NyYy9jb3JlL3Z0Zi50cyIsICIuLi9zcmMvYW5pbWF0aW9uL2RlY29kZXIudHMiLCAiLi4vc3JjL2FuaW1hdGlvbi92aXJ0dWFsTW9kZWwudHMiLCAiLi4vc3JjL2FuaW1hdGlvbi9wb3NlLnRzIiwgIi4uL3NyYy9jb3JlL21kbC50cyIsICIuLi9zcmMvY29yZS92dmQudHMiLCAiLi4vc3JjL2NvcmUvdnR4LnRzIiwgIi4uL3NyYy9jb3JlL2tleXZhbHVlcy50cyIsICIuLi9zcmMvY29yZS9waHkudHMiLCAiLi4vc3JjL2NvcmUvcHJvdmlkZXIudHMiLCAiLi4vc3JjL2NvcmUvbW9kZWwudHMiLCAiLi4vc3JjL2VkaXRpbmcvYmluYXJ5RWRpdC50cyIsICIuLi9zcmMvY29yZS92bXQudHMiLCAiLi4vc3JjL2NvcmUvdnRmV3JpdGUudHMiLCAiLi4vc3JjL2VkaXRpbmcvc3RhdGUudHMiLCAiLi4vc3JjL2VkaXRpbmcvbWF0ZXJpYWxFZGl0LnRzIiwgIi4uL3NyYy9lZGl0aW5nL2V4cG9ydC50cyIsICIuLi9zcmMvZWRpdGluZy9zY3VscHQudHMiLCAiLi4vc3JjL2VkaXRpbmcvYXR0YWNobWVudHMudHMiLCAiLi4vc3JjL2VkaXRpbmcvcWMudHMiLCAiLi4vc3JjL21haW4vZ2FtZUZpbGVzLnRzIiwgIi4uL3NyYy9jb3JlL3Zway50cyIsICIuLi9zcmMvdGV4dHVyZXMvbWF0ZXJpYWxzLnRzIiwgIi4uL3Rlc3RzL2VkaXRpb24udHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbIi8qKlxuICogTWF0aFx1MDBFOW1hdGlxdWVzIGR1IG1vdGV1ciBTb3VyY2UuXG4gKiBNYXRyaWNlcyAzeDQgXHUwMEFCIGxpZ25lIGQnYWJvcmQgXHUwMEJCIChjb21tZSBtYXRyaXgzeDRfdCkgZXQgcXVhdGVybmlvbnMgKHgsIHksIHosIHcpLFxuICogc3RvY2tcdTAwRTlzIFx1MDBFMCBwbGF0IGRhbnMgZGVzIHRhYmxlYXV4IHR5cFx1MDBFOXMgcG91ciBcdTAwRTl2aXRlciBsZXMgYWxsb2NhdGlvbnMgcGFyIGltYWdlLlxuICovXG5leHBvcnQgdHlwZSBNYXQzNCA9IEZsb2F0MzJBcnJheSB8IEZsb2F0NjRBcnJheSB8IG51bWJlcltdO1xudHlwZSBOdW1BcnJheSA9IHsgW2k6IG51bWJlcl06IG51bWJlcjsgcmVhZG9ubHkgbGVuZ3RoOiBudW1iZXIgfTtcblxuLyoqIG91dCA9IEEgKiBCIChDb25jYXRUcmFuc2Zvcm1zKSAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNvbmNhdChhOiBOdW1BcnJheSwgYW86IG51bWJlciwgYjogTnVtQXJyYXksIGJvOiBudW1iZXIsIG91dDogTnVtQXJyYXksIG9vOiBudW1iZXIpOiB2b2lkIHtcbiAgZm9yIChsZXQgciA9IDA7IHIgPCAzOyByKyspIHtcbiAgICBjb25zdCBhMCA9IGFbYW8gKyByICogNF0hLCBhMSA9IGFbYW8gKyByICogNCArIDFdISwgYTIgPSBhW2FvICsgciAqIDQgKyAyXSEsIGEzID0gYVthbyArIHIgKiA0ICsgM10hO1xuICAgIG91dFtvbyArIHIgKiA0XSA9IGEwICogYltib10hICsgYTEgKiBiW2JvICsgNF0hICsgYTIgKiBiW2JvICsgOF0hO1xuICAgIG91dFtvbyArIHIgKiA0ICsgMV0gPSBhMCAqIGJbYm8gKyAxXSEgKyBhMSAqIGJbYm8gKyA1XSEgKyBhMiAqIGJbYm8gKyA5XSE7XG4gICAgb3V0W29vICsgciAqIDQgKyAyXSA9IGEwICogYltibyArIDJdISArIGExICogYltibyArIDZdISArIGEyICogYltibyArIDEwXSE7XG4gICAgb3V0W29vICsgciAqIDQgKyAzXSA9IGEwICogYltibyArIDNdISArIGExICogYltibyArIDddISArIGEyICogYltibyArIDExXSEgKyBhMztcbiAgfVxufVxuXG4vKiogSW52ZXJzZSBkJ3VuZSB0cmFuc2Zvcm1hdGlvbiByaWdpZGUgKE1hdHJpeEludmVydCkuICovXG5leHBvcnQgZnVuY3Rpb24gaW52ZXJ0UmlnaWQobTogTnVtQXJyYXksIG1vOiBudW1iZXIsIG91dDogTnVtQXJyYXksIG9vOiBudW1iZXIpOiB2b2lkIHtcbiAgY29uc3QgeCA9IG1bbW8gKyAzXSEsIHkgPSBtW21vICsgN10hLCB6ID0gbVttbyArIDExXSE7XG4gIGZvciAobGV0IHIgPSAwOyByIDwgMzsgcisrKSB7XG4gICAgY29uc3QgYzAgPSBtW21vICsgcl0hLCBjMSA9IG1bbW8gKyA0ICsgcl0hLCBjMiA9IG1bbW8gKyA4ICsgcl0hO1xuICAgIG91dFtvbyArIHIgKiA0XSA9IGMwOyBvdXRbb28gKyByICogNCArIDFdID0gYzE7IG91dFtvbyArIHIgKiA0ICsgMl0gPSBjMjtcbiAgICBvdXRbb28gKyByICogNCArIDNdID0gLShjMCAqIHggKyBjMSAqIHkgKyBjMiAqIHopO1xuICB9XG59XG5cbi8qKiBRdWF0ZXJuaW9uTWF0cml4ICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdFBvc1RvTWF0KHE6IE51bUFycmF5LCBxbzogbnVtYmVyLCBwOiBOdW1BcnJheSwgcG86IG51bWJlciwgb3V0OiBOdW1BcnJheSwgb286IG51bWJlcik6IHZvaWQge1xuICBjb25zdCB4ID0gcVtxb10hLCB5ID0gcVtxbyArIDFdISwgeiA9IHFbcW8gKyAyXSEsIHcgPSBxW3FvICsgM10hO1xuICBvdXRbb29dID0gMSAtIDIgKiB5ICogeSAtIDIgKiB6ICogejtcbiAgb3V0W29vICsgNF0gPSAyICogeCAqIHkgKyAyICogdyAqIHo7XG4gIG91dFtvbyArIDhdID0gMiAqIHggKiB6IC0gMiAqIHcgKiB5O1xuICBvdXRbb28gKyAxXSA9IDIgKiB4ICogeSAtIDIgKiB3ICogejtcbiAgb3V0W29vICsgNV0gPSAxIC0gMiAqIHggKiB4IC0gMiAqIHogKiB6O1xuICBvdXRbb28gKyA5XSA9IDIgKiB5ICogeiArIDIgKiB3ICogeDtcbiAgb3V0W29vICsgMl0gPSAyICogeCAqIHogKyAyICogdyAqIHk7XG4gIG91dFtvbyArIDZdID0gMiAqIHkgKiB6IC0gMiAqIHcgKiB4O1xuICBvdXRbb28gKyAxMF0gPSAxIC0gMiAqIHggKiB4IC0gMiAqIHkgKiB5O1xuICBvdXRbb28gKyAzXSA9IHBbcG9dITsgb3V0W29vICsgN10gPSBwW3BvICsgMV0hOyBvdXRbb28gKyAxMV0gPSBwW3BvICsgMl0hO1xufVxuXG4vKiogUm90YXRpb24gZCd1bmUgbWF0cmljZSAzeDQgdmVycyB1biBxdWF0ZXJuaW9uLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1hdFRvUXVhdChtOiBOdW1BcnJheSwgbzogbnVtYmVyKTogW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl0ge1xuICBjb25zdCBtMDAgPSBtW29dISwgbTAxID0gbVtvICsgMV0hLCBtMDIgPSBtW28gKyAyXSE7XG4gIGNvbnN0IG0xMCA9IG1bbyArIDRdISwgbTExID0gbVtvICsgNV0hLCBtMTIgPSBtW28gKyA2XSE7XG4gIGNvbnN0IG0yMCA9IG1bbyArIDhdISwgbTIxID0gbVtvICsgOV0hLCBtMjIgPSBtW28gKyAxMF0hO1xuICBjb25zdCB0ID0gbTAwICsgbTExICsgbTIyO1xuICBpZiAodCA+IDApIHtcbiAgICBjb25zdCBzID0gTWF0aC5zcXJ0KHQgKyAxKSAqIDI7XG4gICAgcmV0dXJuIFsobTIxIC0gbTEyKSAvIHMsIChtMDIgLSBtMjApIC8gcywgKG0xMCAtIG0wMSkgLyBzLCBzIC8gNF07XG4gIH1cbiAgaWYgKG0wMCA+IG0xMSAmJiBtMDAgPiBtMjIpIHtcbiAgICBjb25zdCBzID0gTWF0aC5zcXJ0KDEgKyBtMDAgLSBtMTEgLSBtMjIpICogMjtcbiAgICByZXR1cm4gW3MgLyA0LCAobTAxICsgbTEwKSAvIHMsIChtMDIgKyBtMjApIC8gcywgKG0yMSAtIG0xMikgLyBzXTtcbiAgfVxuICBpZiAobTExID4gbTIyKSB7XG4gICAgY29uc3QgcyA9IE1hdGguc3FydCgxICsgbTExIC0gbTAwIC0gbTIyKSAqIDI7XG4gICAgcmV0dXJuIFsobTAxICsgbTEwKSAvIHMsIHMgLyA0LCAobTEyICsgbTIxKSAvIHMsIChtMDIgLSBtMjApIC8gc107XG4gIH1cbiAgY29uc3QgcyA9IE1hdGguc3FydCgxICsgbTIyIC0gbTAwIC0gbTExKSAqIDI7XG4gIHJldHVybiBbKG0wMiArIG0yMCkgLyBzLCAobTEyICsgbTIxKSAvIHMsIHMgLyA0LCAobTEwIC0gbTAxKSAvIHNdO1xufVxuXG4vKiogQW5nbGVRdWF0ZXJuaW9uKFJhZGlhbkV1bGVyKSA6IHggPSByb3VsaXMsIHkgPSB0YW5nYWdlLCB6ID0gbGFjZXQuICovXG5leHBvcnQgZnVuY3Rpb24gZXVsZXJUb1F1YXQoeDogbnVtYmVyLCB5OiBudW1iZXIsIHo6IG51bWJlciwgb3V0OiBOdW1BcnJheSwgbzogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IHNyID0gTWF0aC5zaW4oeCAvIDIpLCBjciA9IE1hdGguY29zKHggLyAyKTtcbiAgY29uc3Qgc3AgPSBNYXRoLnNpbih5IC8gMiksIGNwID0gTWF0aC5jb3MoeSAvIDIpO1xuICBjb25zdCBzeSA9IE1hdGguc2luKHogLyAyKSwgY3kgPSBNYXRoLmNvcyh6IC8gMik7XG4gIG91dFtvXSA9IHNyICogY3AgKiBjeSAtIGNyICogc3AgKiBzeTtcbiAgb3V0W28gKyAxXSA9IGNyICogc3AgKiBjeSArIHNyICogY3AgKiBzeTtcbiAgb3V0W28gKyAyXSA9IGNyICogY3AgKiBzeSAtIHNyICogc3AgKiBjeTtcbiAgb3V0W28gKyAzXSA9IGNyICogY3AgKiBjeSArIHNyICogc3AgKiBzeTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHF1YXROb3JtYWxpemUocTogTnVtQXJyYXksIG86IG51bWJlcik6IHZvaWQge1xuICBjb25zdCBsID0gTWF0aC5oeXBvdChxW29dISwgcVtvICsgMV0hLCBxW28gKyAyXSEsIHFbbyArIDNdISk7XG4gIGlmIChsID4gMCkgZm9yIChsZXQgaSA9IDA7IGkgPCA0OyBpKyspIHFbbyArIGldID0gcVtvICsgaV0hIC8gbDtcbn1cblxuLyoqIEFsaWduZSBxIHN1ciBwIDogY2hhbmdlIGxlIHNpZ25lIHNpIGNlbGEgcmFwcHJvY2hlIGxlcyBkZXV4IHF1YXRlcm5pb25zLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHF1YXRBbGlnbihwOiBOdW1BcnJheSwgcG86IG51bWJlciwgcTogTnVtQXJyYXksIHFvOiBudW1iZXIpOiB2b2lkIHtcbiAgbGV0IGEgPSAwLCBiID0gMDtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCA0OyBpKyspIHtcbiAgICBhICs9IChwW3BvICsgaV0hIC0gcVtxbyArIGldISkgKiogMjtcbiAgICBiICs9IChwW3BvICsgaV0hICsgcVtxbyArIGldISkgKiogMjtcbiAgfVxuICBpZiAoYSA+IGIpIGZvciAobGV0IGkgPSAwOyBpIDwgNDsgaSsrKSBxW3FvICsgaV0gPSAtcVtxbyArIGldITtcbn1cblxuLyoqIEludGVycG9sYXRpb24gbGluXHUwMEU5YWlyZSBub3JtYWxpc1x1MDBFOWUgKFF1YXRlcm5pb25CbGVuZCkuICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdEJsZW5kKHA6IE51bUFycmF5LCBwbzogbnVtYmVyLCBxOiBOdW1BcnJheSwgcW86IG51bWJlciwgdDogbnVtYmVyLCBvdXQ6IE51bUFycmF5LCBvbzogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IGRvdCA9IHBbcG9dISAqIHFbcW9dISArIHBbcG8gKyAxXSEgKiBxW3FvICsgMV0hICsgcFtwbyArIDJdISAqIHFbcW8gKyAyXSEgKyBwW3BvICsgM10hICogcVtxbyArIDNdITtcbiAgY29uc3Qgc2lnbiA9IGRvdCA8IDAgPyAtMSA6IDE7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgNDsgaSsrKSBvdXRbb28gKyBpXSA9IHBbcG8gKyBpXSEgKiAoMSAtIHQpICsgc2lnbiAqIHFbcW8gKyBpXSEgKiB0O1xuICBxdWF0Tm9ybWFsaXplKG91dCwgb28pO1xufVxuXG4vKiogUXVhdGVybmlvblNsZXJwICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdFNsZXJwKHA6IE51bUFycmF5LCBwbzogbnVtYmVyLCBxOiBOdW1BcnJheSwgcW86IG51bWJlciwgdDogbnVtYmVyLCBvdXQ6IE51bUFycmF5LCBvbzogbnVtYmVyKTogdm9pZCB7XG4gIGxldCBkb3QgPSBwW3BvXSEgKiBxW3FvXSEgKyBwW3BvICsgMV0hICogcVtxbyArIDFdISArIHBbcG8gKyAyXSEgKiBxW3FvICsgMl0hICsgcFtwbyArIDNdISAqIHFbcW8gKyAzXSE7XG4gIGNvbnN0IHNpZ24gPSBkb3QgPCAwID8gLTEgOiAxO1xuICBkb3QgPSBNYXRoLmFicyhkb3QpO1xuICBsZXQgYSA9IDEgLSB0LCBiID0gdDtcbiAgaWYgKGRvdCA8IDAuOTk5OSkge1xuICAgIGNvbnN0IG9tZWdhID0gTWF0aC5hY29zKGRvdCksIHMgPSBNYXRoLnNpbihvbWVnYSk7XG4gICAgYSA9IE1hdGguc2luKCgxIC0gdCkgKiBvbWVnYSkgLyBzO1xuICAgIGIgPSBNYXRoLnNpbih0ICogb21lZ2EpIC8gcztcbiAgfVxuICBmb3IgKGxldCBpID0gMDsgaSA8IDQ7IGkrKykgb3V0W29vICsgaV0gPSBwW3BvICsgaV0hICogYSArIHNpZ24gKiBxW3FvICsgaV0hICogYjtcbiAgcXVhdE5vcm1hbGl6ZShvdXQsIG9vKTtcbn1cblxuLyoqIG91dCA9IHAgKiBxICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdE11bChwOiBBcnJheUxpa2U8bnVtYmVyPiwgcTogQXJyYXlMaWtlPG51bWJlcj4pOiBbbnVtYmVyLCBudW1iZXIsIG51bWJlciwgbnVtYmVyXSB7XG4gIGNvbnN0IHB4ID0gcFswXSEsIHB5ID0gcFsxXSEsIHB6ID0gcFsyXSEsIHB3ID0gcFszXSE7XG4gIGxldCBxeCA9IHFbMF0hLCBxeSA9IHFbMV0hLCBxeiA9IHFbMl0hLCBxdyA9IHFbM10hO1xuICBpZiAocHggKiBxeCArIHB5ICogcXkgKyBweiAqIHF6ICsgcHcgKiBxdyA8IDApIHsgcXggPSAtcXg7IHF5ID0gLXF5OyBxeiA9IC1xejsgcXcgPSAtcXc7IH1cbiAgcmV0dXJuIFtcbiAgICBweCAqIHF3ICsgcHkgKiBxeiAtIHB6ICogcXkgKyBwdyAqIHF4LFxuICAgIC1weCAqIHF6ICsgcHkgKiBxdyArIHB6ICogcXggKyBwdyAqIHF5LFxuICAgIHB4ICogcXkgLSBweSAqIHF4ICsgcHogKiBxdyArIHB3ICogcXosXG4gICAgLXB4ICogcXggLSBweSAqIHF5IC0gcHogKiBxeiArIHB3ICogcXcsXG4gIF07XG59XG5cbi8qKiBSXHUwMEU5ZHVpdCBsJ2FuZ2xlIGQndW5lIHJvdGF0aW9uIGQndW4gZmFjdGV1ciB0IChRdWF0ZXJuaW9uU2NhbGUpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHF1YXRTY2FsZShwOiBBcnJheUxpa2U8bnVtYmVyPiwgdDogbnVtYmVyKTogW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl0ge1xuICBjb25zdCBsZW4gPSBNYXRoLm1pbihNYXRoLmh5cG90KHBbMF0hLCBwWzFdISwgcFsyXSEpLCAxKTtcbiAgY29uc3Qgc2luc29tID0gTWF0aC5zaW4oTWF0aC5hc2luKGxlbikgKiB0KTtcbiAgY29uc3QgayA9IHNpbnNvbSAvIChsZW4gKyAxZS0xMCk7XG4gIGNvbnN0IHcgPSBNYXRoLnNxcnQoTWF0aC5tYXgoMCwgMSAtIHNpbnNvbSAqIHNpbnNvbSkpO1xuICByZXR1cm4gW3BbMF0hICogaywgcFsxXSEgKiBrLCBwWzJdISAqIGssIHBbM10hIDwgMCA/IC13IDogd107XG59XG4iLCAiLyoqIEVycmV1ciBkZXN0aW5cdTAwRTllIFx1MDBFMCBsJ3V0aWxpc2F0ZXVyIDogdW4gdGl0cmUgc2ltcGxlLCB1bmUgZXhwbGljYXRpb24gZXQgdW5lIHBpc3RlIGRlIHNvbHV0aW9uLiAqL1xuZXhwb3J0IGNsYXNzIE1vZGVsRXJyb3IgZXh0ZW5kcyBFcnJvciB7XG4gIGNvbnN0cnVjdG9yKFxuICAgIHJlYWRvbmx5IHRpdGxlOiBzdHJpbmcsXG4gICAgbWVzc2FnZTogc3RyaW5nLFxuICAgIHJlYWRvbmx5IGhpbnQgPSAnJyxcbiAgKSB7XG4gICAgc3VwZXIobWVzc2FnZSk7XG4gICAgdGhpcy5uYW1lID0gJ01vZGVsRXJyb3InO1xuICB9XG59XG5cbmV4cG9ydCB0eXBlIFNldmVyaXR5ID0gJ2VycmV1cicgfCAnYXZlcnRpc3NlbWVudCcgfCAnaW5mbyc7XG5cbi8qKiBQcm9ibFx1MDBFOG1lIG5vbiBibG9xdWFudCByZW5jb250clx1MDBFOSBwZW5kYW50IGxlIGNoYXJnZW1lbnQuICovXG5leHBvcnQgaW50ZXJmYWNlIERpYWdub3N0aWMge1xuICBzZXZlcml0eTogU2V2ZXJpdHk7XG4gIHRpdGxlOiBzdHJpbmc7XG4gIGRldGFpbDogc3RyaW5nO1xufVxuIiwgImltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmNvbnN0IGFzY2lpID0gbmV3IFRleHREZWNvZGVyKCd3aW5kb3dzLTEyNTInKTtcblxuLyoqIExlY3RldXIgYmluYWlyZSBwZXRpdC1ib3V0aXN0ZSBcdTAwRTAgYWNjXHUwMEU4cyBhYnNvbHUsIGF2ZWMgY29udHJcdTAwRjRsZSBkZXMgbGltaXRlcy4gKi9cbmV4cG9ydCBjbGFzcyBCaW5hcnlSZWFkZXIge1xuICByZWFkb25seSB2aWV3OiBEYXRhVmlldztcbiAgcmVhZG9ubHkgbGVuZ3RoOiBudW1iZXI7XG5cbiAgY29uc3RydWN0b3IoXG4gICAgcmVhZG9ubHkgYnl0ZXM6IFVpbnQ4QXJyYXksXG4gICAgcmVhZG9ubHkgbGFiZWw6IHN0cmluZyxcbiAgKSB7XG4gICAgdGhpcy52aWV3ID0gbmV3IERhdGFWaWV3KGJ5dGVzLmJ1ZmZlciwgYnl0ZXMuYnl0ZU9mZnNldCwgYnl0ZXMuYnl0ZUxlbmd0aCk7XG4gICAgdGhpcy5sZW5ndGggPSBieXRlcy5ieXRlTGVuZ3RoO1xuICB9XG5cbiAgLyoqIFZcdTAwRTlyaWZpZSBxdSd1biBibG9jIGVzdCBlbnRpXHUwMEU4cmVtZW50IGNvbnRlbnUgZGFucyBsZSBmaWNoaWVyLiAqL1xuICBuZWVkKG9mZnNldDogbnVtYmVyLCBzaXplOiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAoIShvZmZzZXQgPj0gMCAmJiBzaXplID49IDAgJiYgb2Zmc2V0ICsgc2l6ZSA8PSB0aGlzLmxlbmd0aCkpIHtcbiAgICAgIHRocm93IG5ldyBNb2RlbEVycm9yKFxuICAgICAgICAnRmljaGllciBlbmRvbW1hZ1x1MDBFOSBvdSBpbmNvbXBsZXQnLFxuICAgICAgICBgTGUgZmljaGllciAke3RoaXMubGFiZWx9IHMnYXJyXHUwMEVBdGUgYXZhbnQgbGEgZmluIGF0dGVuZHVlIGRlIHNlcyBkb25uXHUwMEU5ZXMuYCxcbiAgICAgICAgJ1JcdTAwRTljdXBcdTAwRTlyZXogdW5lIG5vdXZlbGxlIGNvcGllIGR1IGZpY2hpZXIgOiBjZWxsZS1jaSBlc3QgcHJvYmFibGVtZW50IHRyb25xdVx1MDBFOWUuJyxcbiAgICAgICk7XG4gICAgfVxuICB9XG5cbiAgLyoqIFZcdTAwRTlyaWZpZSB1biB0YWJsZWF1IGV0IHJlbnZvaWUgc29uIG5vbWJyZSBkJ1x1MDBFOWxcdTAwRTltZW50cy4gKi9cbiAgdGFibGUob2Zmc2V0OiBudW1iZXIsIGNvdW50OiBudW1iZXIsIHN0cmlkZTogbnVtYmVyKTogbnVtYmVyIHtcbiAgICBpZiAoY291bnQgPT09IDApIHJldHVybiAwO1xuICAgIHRoaXMubmVlZChvZmZzZXQsIGNvdW50ICogc3RyaWRlKTtcbiAgICByZXR1cm4gY291bnQ7XG4gIH1cblxuICB1OChvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgMSk7IHJldHVybiB0aGlzLnZpZXcuZ2V0VWludDgobyk7IH1cbiAgdTE2KG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCAyKTsgcmV0dXJuIHRoaXMudmlldy5nZXRVaW50MTYobywgdHJ1ZSk7IH1cbiAgaTE2KG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCAyKTsgcmV0dXJuIHRoaXMudmlldy5nZXRJbnQxNihvLCB0cnVlKTsgfVxuICB1MzIobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDQpOyByZXR1cm4gdGhpcy52aWV3LmdldFVpbnQzMihvLCB0cnVlKTsgfVxuICBpMzIobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDQpOyByZXR1cm4gdGhpcy52aWV3LmdldEludDMyKG8sIHRydWUpOyB9XG4gIGYzMihvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgNCk7IHJldHVybiB0aGlzLnZpZXcuZ2V0RmxvYXQzMihvLCB0cnVlKTsgfVxuXG4gIGZsb2F0cyhvOiBudW1iZXIsIG46IG51bWJlcik6IG51bWJlcltdIHtcbiAgICB0aGlzLm5lZWQobywgbiAqIDQpO1xuICAgIHJldHVybiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBpKSA9PiB0aGlzLnZpZXcuZ2V0RmxvYXQzMihvICsgaSAqIDQsIHRydWUpKTtcbiAgfVxuICBpbnRzKG86IG51bWJlciwgbjogbnVtYmVyKTogbnVtYmVyW10ge1xuICAgIHRoaXMubmVlZChvLCBuICogNCk7XG4gICAgcmV0dXJuIEFycmF5LmZyb20oeyBsZW5ndGg6IG4gfSwgKF8sIGkpID0+IHRoaXMudmlldy5nZXRJbnQzMihvICsgaSAqIDQsIHRydWUpKTtcbiAgfVxuICB2ZWMzKG86IG51bWJlcik6IFZlYzMgeyByZXR1cm4gdGhpcy5mbG9hdHMobywgMykgYXMgVmVjMzsgfVxuICBxdWF0KG86IG51bWJlcik6IFF1YXQgeyByZXR1cm4gdGhpcy5mbG9hdHMobywgNCkgYXMgUXVhdDsgfVxuXG4gIC8qKiBDaGFcdTAwRUVuZSB0ZXJtaW5cdTAwRTllIHBhciB1biBvY3RldCBudWwuICovXG4gIGNzdHIobzogbnVtYmVyLCBtYXggPSAxMDI0KTogc3RyaW5nIHtcbiAgICBpZiAobyA8IDAgfHwgbyA+PSB0aGlzLmxlbmd0aCkgcmV0dXJuICcnO1xuICAgIGxldCBlbmQgPSBvO1xuICAgIGNvbnN0IGxpbWl0ID0gTWF0aC5taW4odGhpcy5sZW5ndGgsIG8gKyBtYXgpO1xuICAgIHdoaWxlIChlbmQgPCBsaW1pdCAmJiB0aGlzLmJ5dGVzW2VuZF0gIT09IDApIGVuZCsrO1xuICAgIHJldHVybiBhc2NpaS5kZWNvZGUodGhpcy5ieXRlcy5zdWJhcnJheShvLCBlbmQpKTtcbiAgfVxufVxuXG5leHBvcnQgdHlwZSBWZWMzID0gW251bWJlciwgbnVtYmVyLCBudW1iZXJdO1xuZXhwb3J0IHR5cGUgUXVhdCA9IFtudW1iZXIsIG51bWJlciwgbnVtYmVyLCBudW1iZXJdO1xuXG5leHBvcnQgY29uc3QgZGVjb2RlVGV4dCA9IChieXRlczogVWludDhBcnJheSk6IHN0cmluZyA9PlxuICBieXRlc1swXSA9PT0gMHhmZiAmJiBieXRlc1sxXSA9PT0gMHhmZVxuICAgID8gbmV3IFRleHREZWNvZGVyKCd1dGYtMTZsZScpLmRlY29kZShieXRlcylcbiAgICA6IG5ldyBUZXh0RGVjb2RlcigndXRmLTgnKS5kZWNvZGUoYnl0ZXMpO1xuIiwgIi8qKiBMZWN0dXJlIGRlcyB0ZXh0dXJlcyAudnRmICg3LjAgXHUwMEUwIDcuNSkgZXQgZFx1MDBFOWNvbXByZXNzaW9uIHZlcnMgUkdCQSA4IGJpdHMuICovXG5pbXBvcnQgeyBCaW5hcnlSZWFkZXIgfSBmcm9tICcuL2JpbmFyeS50cyc7XG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi9lcnJvcnMudHMnO1xuXG5leHBvcnQgY29uc3QgRk9STUFUX05BTUVTID0gW1xuICAnUkdCQTg4ODgnLCAnQUJHUjg4ODgnLCAnUkdCODg4JywgJ0JHUjg4OCcsICdSR0I1NjUnLCAnSTgnLCAnSUE4OCcsICdQOCcsICdBOCcsICdSR0I4ODhfQkxVRVNDUkVFTicsICdCR1I4ODhfQkxVRVNDUkVFTicsXG4gICdBUkdCODg4OCcsICdCR1JBODg4OCcsICdEWFQxJywgJ0RYVDMnLCAnRFhUNScsICdCR1JYODg4OCcsICdCR1I1NjUnLCAnQkdSWDU1NTEnLCAnQkdSQTQ0NDQnLCAnRFhUMV9PTkVCSVRBTFBIQScsICdCR1JBNTU1MScsXG4gICdVVjg4JywgJ1VWV1E4ODg4JywgJ1JHQkExNjE2MTYxNkYnLCAnUkdCQTE2MTYxNjE2JywgJ1VWTFg4ODg4Jyxcbl0gYXMgY29uc3Q7XG5jb25zdCBCWVRFU19QRVJfUElYRUw6IFJlY29yZDxudW1iZXIsIG51bWJlcj4gPSB7IDA6IDQsIDE6IDQsIDI6IDMsIDM6IDMsIDQ6IDIsIDU6IDEsIDY6IDIsIDg6IDEsIDk6IDMsIDEwOiAzLCAxMTogNCwgMTI6IDQsIDE2OiA0LCAxNzogMiwgMTg6IDIsIDE5OiAyLCAyMTogMiwgMjI6IDIsIDIzOiA0LCAyNDogOCwgMjU6IDgsIDI2OiA0IH07XG5jb25zdCBEWFQxID0gMTMsIERYVDMgPSAxNCwgRFhUNSA9IDE1LCBEWFQxQSA9IDIwO1xuXG5leHBvcnQgaW50ZXJmYWNlIFZ0ZkluZm8ge1xuICB2ZXJzaW9uOiBzdHJpbmc7IHdpZHRoOiBudW1iZXI7IGhlaWdodDogbnVtYmVyOyBkZXB0aDogbnVtYmVyOyBmcmFtZXM6IG51bWJlcjsgZmFjZXM6IG51bWJlcjsgbWlwczogbnVtYmVyO1xuICBmbGFnczogbnVtYmVyOyBmb3JtYXQ6IG51bWJlcjsgZm9ybWF0TmFtZTogc3RyaW5nOyBoYXNBbHBoYTogYm9vbGVhbjsgaW1hZ2VPZmZzZXQ6IG51bWJlcjtcbn1cbmV4cG9ydCBpbnRlcmZhY2UgRGVjb2RlZEltYWdlIHsgd2lkdGg6IG51bWJlcjsgaGVpZ2h0OiBudW1iZXI7IGRhdGE6IFVpbnQ4Q2xhbXBlZEFycmF5PEFycmF5QnVmZmVyPjsgfVxuXG5leHBvcnQgY29uc3QgVlRGX0NMQU1QUyA9IDB4NCwgVlRGX0NMQU1QVCA9IDB4ODtcblxuZXhwb3J0IGZ1bmN0aW9uIGltYWdlU2l6ZShmb3JtYXQ6IG51bWJlciwgdzogbnVtYmVyLCBoOiBudW1iZXIpOiBudW1iZXIge1xuICBpZiAoZm9ybWF0ID09PSBEWFQxIHx8IGZvcm1hdCA9PT0gRFhUMUEpIHJldHVybiBNYXRoLm1heCgxLCAodyArIDMpID4+IDIpICogTWF0aC5tYXgoMSwgKGggKyAzKSA+PiAyKSAqIDg7XG4gIGlmIChmb3JtYXQgPT09IERYVDMgfHwgZm9ybWF0ID09PSBEWFQ1KSByZXR1cm4gTWF0aC5tYXgoMSwgKHcgKyAzKSA+PiAyKSAqIE1hdGgubWF4KDEsIChoICsgMykgPj4gMikgKiAxNjtcbiAgY29uc3QgYnBwID0gQllURVNfUEVSX1BJWEVMW2Zvcm1hdF07XG4gIGlmICghYnBwKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignRm9ybWF0IGRlIHRleHR1cmUgbm9uIHByaXMgZW4gY2hhcmdlJywgYEZvcm1hdCBkXHUyMDE5aW1hZ2UgVlRGIG5cdTAwQjAgJHtmb3JtYXR9IGluY29ubnUuYCk7XG4gIHJldHVybiB3ICogaCAqIGJwcDtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlVnRmSW5mbyhieXRlczogVWludDhBcnJheSwgbGFiZWw6IHN0cmluZyk6IFZ0ZkluZm8ge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICBpZiAoci5sZW5ndGggPCA2NCB8fCByLmNzdHIoMCwgNCkgIT09ICdWVEYnKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVGV4dHVyZSBpbGxpc2libGUnLCBgJHtsYWJlbH0gblx1MjAxOWVzdCBwYXMgdW5lIHRleHR1cmUgVlRGIHZhbGlkZS5gKTtcbiAgY29uc3QgbWFqb3IgPSByLnUzMig0KSwgbWlub3IgPSByLnUzMig4KSwgaGVhZGVyU2l6ZSA9IHIudTMyKDEyKTtcbiAgaWYgKG1ham9yICE9PSA3IHx8IG1pbm9yID4gNSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ1ZlcnNpb24gVlRGIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHttYWpvcn0uJHttaW5vcn0gZHUgZm9ybWF0IFZURi5gKTtcbiAgY29uc3QgZmxhZ3MgPSByLnUzMigyMCksIGZvcm1hdCA9IHIuaTMyKDUyKSwgc3RhcnRGcmFtZSA9IHIudTE2KDI2KTtcbiAgY29uc3QgbG93Rm9ybWF0ID0gci5pMzIoNTcpLCBsb3dXID0gci51OCg2MSksIGxvd0ggPSByLnU4KDYyKTtcbiAgbGV0IGltYWdlT2Zmc2V0ID0gaGVhZGVyU2l6ZSArIChsb3dGb3JtYXQgPj0gMCAmJiBsb3dXICYmIGxvd0ggPyBpbWFnZVNpemUobG93Rm9ybWF0LCBsb3dXLCBsb3dIKSA6IDApO1xuICBpZiAobWlub3IgPj0gMykge1xuICAgIGNvbnN0IG4gPSByLnUzMig2OCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBNYXRoLm1pbihuLCAzMik7IGkrKykgaWYgKChyLnUzMig4MCArIGkgKiA4KSAmIDB4ZmZmZmZmKSA9PT0gMHgzMCkgaW1hZ2VPZmZzZXQgPSByLnUzMig4NCArIGkgKiA4KTtcbiAgfVxuICByZXR1cm4ge1xuICAgIHZlcnNpb246IGAke21ham9yfS4ke21pbm9yfWAsIHdpZHRoOiByLnUxNigxNiksIGhlaWdodDogci51MTYoMTgpLCBkZXB0aDogbWlub3IgPj0gMiA/IE1hdGgubWF4KDEsIHIudTE2KDYzKSkgOiAxLFxuICAgIGZyYW1lczogTWF0aC5tYXgoMSwgci51MTYoMjQpKSwgZmFjZXM6IGZsYWdzICYgMHg0MDAwID8gKG1pbm9yIDwgNSAmJiBzdGFydEZyYW1lICE9PSAweGZmZmYgPyA3IDogNikgOiAxLCBtaXBzOiBNYXRoLm1heCgxLCByLnU4KDU2KSksXG4gICAgZmxhZ3MsIGZvcm1hdCwgZm9ybWF0TmFtZTogRk9STUFUX05BTUVTW2Zvcm1hdF0gPz8gYGluY29ubnUgKCR7Zm9ybWF0fSlgLCBoYXNBbHBoYTogKGZsYWdzICYgMHgzMDAwKSAhPT0gMCwgaW1hZ2VPZmZzZXQsXG4gIH07XG59XG5cbi8qKiBEXHUwMEU5Y29kZSB1bmUgaW1hZ2UuIGBtYXhTaXplYCBwZXJtZXQgZGUgY2hvaXNpciB1biBuaXZlYXUgZGUgbWlwIHBsdXMgcGV0aXQgKHZpZ25ldHRlcykuICovXG5leHBvcnQgZnVuY3Rpb24gZGVjb2RlVnRmKGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nLCBmcmFtZSA9IDAsIG1heFNpemUgPSBJbmZpbml0eSk6IERlY29kZWRJbWFnZSAmIHsgaW5mbzogVnRmSW5mbyB9IHtcbiAgY29uc3QgaW5mbyA9IHBhcnNlVnRmSW5mbyhieXRlcywgbGFiZWwpO1xuICBsZXQgbWlwID0gMDtcbiAgd2hpbGUgKG1pcCA8IGluZm8ubWlwcyAtIDEgJiYgTWF0aC5tYXgoaW5mby53aWR0aCA+PiBtaXAsIGluZm8uaGVpZ2h0ID4+IG1pcCkgPiBtYXhTaXplKSBtaXArKztcbiAgbGV0IG9mZnNldCA9IGluZm8uaW1hZ2VPZmZzZXQ7XG4gIGNvbnN0IGRpbSA9ICh2OiBudW1iZXIsIG06IG51bWJlcik6IG51bWJlciA9PiBNYXRoLm1heCgxLCB2ID4+IG0pO1xuICAvLyBMZXMgbWlwcyBzb250IHN0b2NrXHUwMEU5cyBkdSBwbHVzIHBldGl0IGF1IHBsdXMgZ3JhbmQuXG4gIGZvciAobGV0IG0gPSBpbmZvLm1pcHMgLSAxOyBtID4gbWlwOyBtLS0pIG9mZnNldCArPSBpbWFnZVNpemUoaW5mby5mb3JtYXQsIGRpbShpbmZvLndpZHRoLCBtKSwgZGltKGluZm8uaGVpZ2h0LCBtKSkgKiBkaW0oaW5mby5kZXB0aCwgbSkgKiBpbmZvLmZyYW1lcyAqIGluZm8uZmFjZXM7XG4gIGNvbnN0IHdpZHRoID0gZGltKGluZm8ud2lkdGgsIG1pcCksIGhlaWdodCA9IGRpbShpbmZvLmhlaWdodCwgbWlwKSwgc2l6ZSA9IGltYWdlU2l6ZShpbmZvLmZvcm1hdCwgd2lkdGgsIGhlaWdodCk7XG4gIG9mZnNldCArPSBNYXRoLm1pbihmcmFtZSwgaW5mby5mcmFtZXMgLSAxKSAqIGluZm8uZmFjZXMgKiBzaXplICogZGltKGluZm8uZGVwdGgsIG1pcCk7XG4gIGlmIChvZmZzZXQgKyBzaXplID4gYnl0ZXMubGVuZ3RoKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVGV4dHVyZSBpbmNvbXBsXHUwMEU4dGUnLCBgJHtsYWJlbH0gZXN0IHRyb25xdVx1MDBFOWUgOiBkZXMgZG9ublx1MDBFOWVzIGRcdTIwMTlpbWFnZSBtYW5xdWVudC5gLCAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZGUgbGEgdGV4dHVyZS4nKTtcbiAgcmV0dXJuIHsgaW5mbywgd2lkdGgsIGhlaWdodCwgZGF0YTogZGVjb2RlUGl4ZWxzKGJ5dGVzLnN1YmFycmF5KG9mZnNldCwgb2Zmc2V0ICsgc2l6ZSksIGluZm8uZm9ybWF0LCB3aWR0aCwgaGVpZ2h0KSB9O1xufVxuXG5mdW5jdGlvbiBkZWNvZGVQaXhlbHMoczogVWludDhBcnJheSwgZm9ybWF0OiBudW1iZXIsIHc6IG51bWJlciwgaDogbnVtYmVyKTogVWludDhDbGFtcGVkQXJyYXk8QXJyYXlCdWZmZXI+IHtcbiAgY29uc3Qgb3V0ID0gbmV3IFVpbnQ4Q2xhbXBlZEFycmF5KHcgKiBoICogNCk7XG4gIGlmIChmb3JtYXQgPT09IERYVDEgfHwgZm9ybWF0ID09PSBEWFQxQSB8fCBmb3JtYXQgPT09IERYVDMgfHwgZm9ybWF0ID09PSBEWFQ1KSB7IGRlY29kZUR4dChzLCBmb3JtYXQsIHcsIGgsIG91dCk7IHJldHVybiBvdXQ7IH1cbiAgY29uc3QgdiA9IG5ldyBEYXRhVmlldyhzLmJ1ZmZlciwgcy5ieXRlT2Zmc2V0LCBzLmJ5dGVMZW5ndGgpLCBuID0gdyAqIGg7XG4gIGNvbnN0IHB1dCA9IChpOiBudW1iZXIsIHI6IG51bWJlciwgZzogbnVtYmVyLCBiOiBudW1iZXIsIGE6IG51bWJlcik6IHZvaWQgPT4geyBvdXRbaSAqIDRdID0gcjsgb3V0W2kgKiA0ICsgMV0gPSBnOyBvdXRbaSAqIDQgKyAyXSA9IGI7IG91dFtpICogNCArIDNdID0gYTsgfTtcbiAgY29uc3Qgc3dpenpsZSA9IChzdHJpZGU6IG51bWJlciwgcm86IG51bWJlciwgZ286IG51bWJlciwgYm86IG51bWJlciwgYW86IG51bWJlcik6IHZvaWQgPT4geyBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgcHV0KGksIHNbaSAqIHN0cmlkZSArIHJvXSEsIHNbaSAqIHN0cmlkZSArIGdvXSEsIHNbaSAqIHN0cmlkZSArIGJvXSEsIGFvIDwgMCA/IDI1NSA6IHNbaSAqIHN0cmlkZSArIGFvXSEpOyB9O1xuICBjb25zdCBmaXZlID0gKHg6IG51bWJlcik6IG51bWJlciA9PiAoeCAqIDI1NSkgLyAzMSwgc2l4ID0gKHg6IG51bWJlcik6IG51bWJlciA9PiAoeCAqIDI1NSkgLyA2MztcbiAgc3dpdGNoIChmb3JtYXQpIHtcbiAgICBjYXNlIDA6IHN3aXp6bGUoNCwgMCwgMSwgMiwgMyk7IGJyZWFrO1xuICAgIGNhc2UgMTogc3dpenpsZSg0LCAzLCAyLCAxLCAwKTsgYnJlYWs7XG4gICAgY2FzZSAyOiBjYXNlIDk6IHN3aXp6bGUoMywgMCwgMSwgMiwgLTEpOyBicmVhaztcbiAgICBjYXNlIDM6IGNhc2UgMTA6IHN3aXp6bGUoMywgMiwgMSwgMCwgLTEpOyBicmVhaztcbiAgICBjYXNlIDU6IHN3aXp6bGUoMSwgMCwgMCwgMCwgLTEpOyBicmVhaztcbiAgICBjYXNlIDY6IHN3aXp6bGUoMiwgMCwgMCwgMCwgMSk7IGJyZWFrO1xuICAgIGNhc2UgODogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHB1dChpLCAyNTUsIDI1NSwgMjU1LCBzW2ldISk7IGJyZWFrO1xuICAgIGNhc2UgMTE6IHN3aXp6bGUoNCwgMSwgMiwgMywgMCk7IGJyZWFrO1xuICAgIGNhc2UgMTI6IHN3aXp6bGUoNCwgMiwgMSwgMCwgMyk7IGJyZWFrO1xuICAgIGNhc2UgMTY6IHN3aXp6bGUoNCwgMiwgMSwgMCwgLTEpOyBicmVhaztcbiAgICBjYXNlIDQ6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSB7IGNvbnN0IGMgPSB2LmdldFVpbnQxNihpICogMiwgdHJ1ZSk7IHB1dChpLCBmaXZlKGMgJiAzMSksIHNpeCgoYyA+PiA1KSAmIDYzKSwgZml2ZShjID4+IDExKSwgMjU1KTsgfSBicmVhaztcbiAgICBjYXNlIDE3OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgeyBjb25zdCBjID0gdi5nZXRVaW50MTYoaSAqIDIsIHRydWUpOyBwdXQoaSwgZml2ZShjID4+IDExKSwgc2l4KChjID4+IDUpICYgNjMpLCBmaXZlKGMgJiAzMSksIDI1NSk7IH0gYnJlYWs7XG4gICAgY2FzZSAxODogY2FzZSAyMTogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYyA9IHYuZ2V0VWludDE2KGkgKiAyLCB0cnVlKTsgcHV0KGksIGZpdmUoKGMgPj4gMTApICYgMzEpLCBmaXZlKChjID4+IDUpICYgMzEpLCBmaXZlKGMgJiAzMSksIGZvcm1hdCA9PT0gMTggfHwgYyA+PiAxNSA/IDI1NSA6IDApOyB9IGJyZWFrO1xuICAgIGNhc2UgMTk6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSB7IGNvbnN0IGMgPSB2LmdldFVpbnQxNihpICogMiwgdHJ1ZSk7IHB1dChpLCAoKGMgPj4gOCkgJiAxNSkgKiAxNywgKChjID4+IDQpICYgMTUpICogMTcsIChjICYgMTUpICogMTcsIChjID4+IDEyKSAqIDE3KTsgfSBicmVhaztcbiAgICBjYXNlIDIyOiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgcHV0KGksIHYuZ2V0SW50OChpICogMikgKyAxMjgsIHYuZ2V0SW50OChpICogMiArIDEpICsgMTI4LCAyNTUsIDI1NSk7IGJyZWFrO1xuICAgIGNhc2UgMjM6IGNhc2UgMjY6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBwdXQoaSwgdi5nZXRJbnQ4KGkgKiA0KSArIDEyOCwgdi5nZXRJbnQ4KGkgKiA0ICsgMSkgKyAxMjgsIHYuZ2V0SW50OChpICogNCArIDIpICsgMTI4LCAyNTUpOyBicmVhaztcbiAgICBjYXNlIDI1OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgcHV0KGksIHNbaSAqIDggKyAxXSEsIHNbaSAqIDggKyAzXSEsIHNbaSAqIDggKyA1XSEsIHNbaSAqIDggKyA3XSEpOyBicmVhaztcbiAgICBjYXNlIDI0OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgeyBjb25zdCBjID0gKGs6IG51bWJlcik6IG51bWJlciA9PiAyNTUgKiBNYXRoLm1pbigxLCBoYWxmKHYuZ2V0VWludDE2KGkgKiA4ICsgayAqIDIsIHRydWUpKSkgKiogKDEgLyAyLjIpOyBwdXQoaSwgYygwKSwgYygxKSwgYygyKSwgMjU1KTsgfSBicmVhaztcbiAgICBkZWZhdWx0OiB0aHJvdyBuZXcgTW9kZWxFcnJvcignRm9ybWF0IGRlIHRleHR1cmUgbm9uIHByaXMgZW4gY2hhcmdlJywgYExlIGZvcm1hdCAke0ZPUk1BVF9OQU1FU1tmb3JtYXRdID8/IGZvcm1hdH0gbmUgcGV1dCBwYXMgXHUwMEVBdHJlIGFmZmljaFx1MDBFOS5gKTtcbiAgfVxuICByZXR1cm4gb3V0O1xufVxuXG4vKiogRmxvdHRhbnQgMTYgYml0cyBkZSBTb3VyY2UuICovXG5leHBvcnQgZnVuY3Rpb24gaGFsZihoOiBudW1iZXIpOiBudW1iZXIge1xuICBjb25zdCBzID0gaCAmIDB4ODAwMCA/IC0xIDogMSwgZSA9IChoID4+IDEwKSAmIDMxLCBtID0gaCAmIDEwMjM7XG4gIGlmIChlID09PSAwKSByZXR1cm4gKHMgKiBtKSAvIDEwMjQgLyAxNjM4NDtcbiAgaWYgKGUgPT09IDMxKSByZXR1cm4gbSA/IDAgOiBzICogNjU1MDQ7XG4gIHJldHVybiBzICogMiAqKiAoZSAtIDE1KSAqICgxICsgbSAvIDEwMjQpO1xufVxuXG5mdW5jdGlvbiBkZWNvZGVEeHQoczogVWludDhBcnJheSwgZm9ybWF0OiBudW1iZXIsIHc6IG51bWJlciwgaDogbnVtYmVyLCBvdXQ6IFVpbnQ4Q2xhbXBlZEFycmF5KTogdm9pZCB7XG4gIGNvbnN0IGlzRHh0MSA9IGZvcm1hdCA9PT0gRFhUMSB8fCBmb3JtYXQgPT09IERYVDFBO1xuICBjb25zdCBwYWxldHRlID0gbmV3IFVpbnQ4QXJyYXkoMTYpLCBhbHBoYSA9IG5ldyBVaW50OEFycmF5KDE2KSwgdGFibGUgPSBuZXcgVWludDhBcnJheSg4KTtcbiAgbGV0IHAgPSAwO1xuICBmb3IgKGxldCBieSA9IDA7IGJ5IDwgaDsgYnkgKz0gNCkge1xuICAgIGZvciAobGV0IGJ4ID0gMDsgYnggPCB3OyBieCArPSA0KSB7XG4gICAgICBhbHBoYS5maWxsKDI1NSk7XG4gICAgICBpZiAoZm9ybWF0ID09PSBEWFQzKSB7XG4gICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgODsgaSsrKSB7IGFscGhhW2kgKiAyXSA9IChzW3AgKyBpXSEgJiAxNSkgKiAxNzsgYWxwaGFbaSAqIDIgKyAxXSA9IChzW3AgKyBpXSEgPj4gNCkgKiAxNzsgfVxuICAgICAgICBwICs9IDg7XG4gICAgICB9IGVsc2UgaWYgKGZvcm1hdCA9PT0gRFhUNSkge1xuICAgICAgICBjb25zdCBhMCA9IHNbcF0hLCBhMSA9IHNbcCArIDFdITtcbiAgICAgICAgdGFibGVbMF0gPSBhMDsgdGFibGVbMV0gPSBhMTtcbiAgICAgICAgaWYgKGEwID4gYTEpIGZvciAobGV0IGkgPSAxOyBpIDwgNzsgaSsrKSB0YWJsZVtpICsgMV0gPSAoKDcgLSBpKSAqIGEwICsgaSAqIGExKSAvIDc7XG4gICAgICAgIGVsc2UgeyBmb3IgKGxldCBpID0gMTsgaSA8IDU7IGkrKykgdGFibGVbaSArIDFdID0gKCg1IC0gaSkgKiBhMCArIGkgKiBhMSkgLyA1OyB0YWJsZVs2XSA9IDA7IHRhYmxlWzddID0gMjU1OyB9XG4gICAgICAgIGZvciAobGV0IGhhbGY4ID0gMDsgaGFsZjggPCAyOyBoYWxmOCsrKSB7XG4gICAgICAgICAgbGV0IGJpdHMgPSBzW3AgKyAyICsgaGFsZjggKiAzXSEgfCAoc1twICsgMyArIGhhbGY4ICogM10hIDw8IDgpIHwgKHNbcCArIDQgKyBoYWxmOCAqIDNdISA8PCAxNik7XG4gICAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCA4OyBpKyspIHsgYWxwaGFbaGFsZjggKiA4ICsgaV0gPSB0YWJsZVtiaXRzICYgN10hOyBiaXRzID4+PSAzOyB9XG4gICAgICAgIH1cbiAgICAgICAgcCArPSA4O1xuICAgICAgfVxuICAgICAgY29uc3QgYzAgPSBzW3BdISB8IChzW3AgKyAxXSEgPDwgOCksIGMxID0gc1twICsgMl0hIHwgKHNbcCArIDNdISA8PCA4KTtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMjsgaysrKSB7XG4gICAgICAgIGNvbnN0IGMgPSBrID8gYzEgOiBjMCwgcjUgPSBjID4+IDExLCBnNiA9IChjID4+IDUpICYgNjMsIGI1ID0gYyAmIDMxO1xuICAgICAgICBwYWxldHRlW2sgKiA0XSA9IChyNSA8PCAzKSB8IChyNSA+PiAyKTsgcGFsZXR0ZVtrICogNCArIDFdID0gKGc2IDw8IDIpIHwgKGc2ID4+IDQpOyBwYWxldHRlW2sgKiA0ICsgMl0gPSAoYjUgPDwgMykgfCAoYjUgPj4gMik7IHBhbGV0dGVbayAqIDQgKyAzXSA9IDI1NTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGZvdXIgPSAhaXNEeHQxIHx8IGMwID4gYzE7XG4gICAgICBmb3IgKGxldCBrID0gMDsgayA8IDM7IGsrKykge1xuICAgICAgICBjb25zdCBhID0gcGFsZXR0ZVtrXSEsIGIgPSBwYWxldHRlWzQgKyBrXSE7XG4gICAgICAgIHBhbGV0dGVbOCArIGtdID0gZm91ciA/ICgyICogYSArIGIpIC8gMyA6IChhICsgYikgLyAyO1xuICAgICAgICBwYWxldHRlWzEyICsga10gPSBmb3VyID8gKGEgKyAyICogYikgLyAzIDogMDtcbiAgICAgIH1cbiAgICAgIHBhbGV0dGVbMTFdID0gMjU1OyBwYWxldHRlWzE1XSA9IGZvdXIgPyAyNTUgOiAwO1xuICAgICAgZm9yIChsZXQgeSA9IDA7IHkgPCA0OyB5KyspIHtcbiAgICAgICAgY29uc3Qgcm93ID0gc1twICsgNCArIHldITtcbiAgICAgICAgaWYgKGJ5ICsgeSA+PSBoKSBjb250aW51ZTtcbiAgICAgICAgZm9yIChsZXQgeCA9IDA7IHggPCA0ICYmIGJ4ICsgeCA8IHc7IHgrKykge1xuICAgICAgICAgIGNvbnN0IHEgPSAoKHJvdyA+PiAoeCAqIDIpKSAmIDMpICogNCwgbyA9ICgoYnkgKyB5KSAqIHcgKyBieCArIHgpICogNDtcbiAgICAgICAgICBvdXRbb10gPSBwYWxldHRlW3FdITsgb3V0W28gKyAxXSA9IHBhbGV0dGVbcSArIDFdITsgb3V0W28gKyAyXSA9IHBhbGV0dGVbcSArIDJdITtcbiAgICAgICAgICBvdXRbbyArIDNdID0gaXNEeHQxID8gcGFsZXR0ZVtxICsgM10hIDogYWxwaGFbeSAqIDQgKyB4XSE7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIHAgKz0gODtcbiAgICB9XG4gIH1cbn1cbiIsICIvKiogRFx1MDBFOWNvbXByZXNzaW9uIGRlcyBwaXN0ZXMgZCdhbmltYXRpb24gKG1zdHVkaW9hbmltX3QpLiBUcmFuc2NyaXB0aW9uIGRlIGJvbmVfc2V0dXAuY3BwLiAqL1xuaW1wb3J0IHR5cGUgeyBBbmltRGVzYywgQm9uZSwgTWRsRmlsZSB9IGZyb20gJy4uL2NvcmUvbWRsLnRzJztcbmltcG9ydCB7IGV1bGVyVG9RdWF0LCBxdWF0QWxpZ24sIHF1YXRCbGVuZCwgcXVhdE5vcm1hbGl6ZSB9IGZyb20gJy4uL2NvcmUvbWF0aC50cyc7XG5pbXBvcnQgeyBoYWxmIH0gZnJvbSAnLi4vY29yZS92dGYudHMnO1xuXG5jb25zdCBSQVdQT1MgPSAweDAxLCBSQVdST1QgPSAweDAyLCBBTklNUE9TID0gMHgwNCwgQU5JTVJPVCA9IDB4MDgsIERFTFRBID0gMHgxMCwgUkFXUk9UMiA9IDB4MjA7XG5jb25zdCBCT05FX0ZJWEVEX0FMSUdOTUVOVCA9IDB4MDAxMDAwMDA7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQm9uZVRyYWNrIHsgYm9uZTogbnVtYmVyOyBwb3M6IEZsb2F0NjRBcnJheTsgcXVhdDogRmxvYXQ2NEFycmF5OyB9XG5cbi8qKiBMb2NhbGlzZSBsZXMgZG9ublx1MDBFOWVzIGQndW5lIGltYWdlIChnZXN0aW9uIGRlcyBzZWN0aW9ucyBldCBkdSBmaWNoaWVyIC5hbmkpLiAqL1xuZnVuY3Rpb24gbG9jYXRlKG1kbDogTWRsRmlsZSwgYW5pOiBVaW50OEFycmF5IHwgbnVsbCwgYW5pbTogQW5pbURlc2MsIGZyYW1lOiBudW1iZXIpOiB7IHZpZXc6IERhdGFWaWV3OyBvZmZzZXQ6IG51bWJlcjsgZnJhbWU6IG51bWJlciB9IHwgbnVsbCB7XG4gIGlmIChhbmltLmRpc2FibGVkKSByZXR1cm4gbnVsbDtcbiAgbGV0IGJsb2NrID0gYW5pbS5hbmltQmxvY2ssIGluZGV4ID0gYW5pbS5hbmltSW5kZXgsIGxvY2FsID0gZnJhbWU7XG4gIGNvbnN0IHIgPSBtZGwucmVhZGVyO1xuICBpZiAoYW5pbS5zZWN0aW9uRnJhbWVzID4gMCkge1xuICAgIGxldCBzZWN0aW9uOiBudW1iZXI7XG4gICAgaWYgKGFuaW0ubnVtRnJhbWVzID4gYW5pbS5zZWN0aW9uRnJhbWVzICYmIGZyYW1lID09PSBhbmltLm51bUZyYW1lcyAtIDEpIHtcbiAgICAgIGxvY2FsID0gMDtcbiAgICAgIHNlY3Rpb24gPSBNYXRoLmZsb29yKGFuaW0ubnVtRnJhbWVzIC8gYW5pbS5zZWN0aW9uRnJhbWVzKSArIDE7XG4gICAgfSBlbHNlIHtcbiAgICAgIHNlY3Rpb24gPSBNYXRoLmZsb29yKGZyYW1lIC8gYW5pbS5zZWN0aW9uRnJhbWVzKTtcbiAgICAgIGxvY2FsID0gZnJhbWUgLSBzZWN0aW9uICogYW5pbS5zZWN0aW9uRnJhbWVzO1xuICAgIH1cbiAgICBjb25zdCBvID0gYW5pbS5vZmZzZXQgKyBhbmltLnNlY3Rpb25JbmRleCArIHNlY3Rpb24gKiA4O1xuICAgIGJsb2NrID0gci5pMzIobyk7IGluZGV4ID0gci5pMzIobyArIDQpO1xuICB9XG4gIGlmIChibG9jayA9PT0gLTEpIHJldHVybiBudWxsO1xuICBpZiAoYmxvY2sgPT09IDApIHJldHVybiB7IHZpZXc6IHIudmlldywgb2Zmc2V0OiBhbmltLm9mZnNldCArIGluZGV4LCBmcmFtZTogbG9jYWwgfTtcbiAgY29uc3QgYiA9IG1kbC5hbmltQmxvY2tzW2Jsb2NrXTtcbiAgaWYgKCFhbmkgfHwgIWIpIHJldHVybiBudWxsO1xuICByZXR1cm4geyB2aWV3OiBuZXcgRGF0YVZpZXcoYW5pLmJ1ZmZlciwgYW5pLmJ5dGVPZmZzZXQsIGFuaS5ieXRlTGVuZ3RoKSwgb2Zmc2V0OiBiLnN0YXJ0ICsgaW5kZXgsIGZyYW1lOiBsb2NhbCB9O1xufVxuXG5jb25zdCBwYWlyID0gbmV3IEZsb2F0NjRBcnJheSgyKTtcblxuLyoqIEV4dHJhaXQgbGEgdmFsZXVyIGRlIGwnaW1hZ2UgZXQgY2VsbGUgZGUgbGEgc3VpdmFudGUgZCd1biBmbHV4IGNvbXByZXNzXHUwMEU5IHBhciBwbGFnZXMuICovXG5mdW5jdGlvbiBleHRyYWN0KHY6IERhdGFWaWV3LCBzdGFydDogbnVtYmVyLCBmcmFtZTogbnVtYmVyLCBzY2FsZTogbnVtYmVyKTogdm9pZCB7XG4gIGxldCBwID0gc3RhcnQsIGsgPSBmcmFtZTtcbiAgZm9yICg7Oykge1xuICAgIGNvbnN0IHRvdGFsID0gdi5nZXRVaW50OChwICsgMSk7XG4gICAgaWYgKHRvdGFsID09PSAwKSB7IHBhaXJbMF0gPSBwYWlyWzFdID0gMDsgcmV0dXJuOyB9XG4gICAgaWYgKHRvdGFsID4gaykgYnJlYWs7XG4gICAgayAtPSB0b3RhbDtcbiAgICBwICs9ICh2LmdldFVpbnQ4KHApICsgMSkgKiAyO1xuICB9XG4gIGNvbnN0IHZhbGlkID0gdi5nZXRVaW50OChwKSwgdG90YWwgPSB2LmdldFVpbnQ4KHAgKyAxKTtcbiAgY29uc3QgdmFsdWUgPSAoaTogbnVtYmVyKTogbnVtYmVyID0+IHsgY29uc3QgbyA9IHAgKyBpICogMjsgcmV0dXJuIG8gKyAyIDw9IHYuYnl0ZUxlbmd0aCA/IHYuZ2V0SW50MTYobywgdHJ1ZSkgKiBzY2FsZSA6IDA7IH07XG4gIGNvbnN0IGZpcnN0ID0gdmFsdWUodmFsaWQgPiBrID8gayArIDEgOiB2YWxpZCk7XG4gIHBhaXJbMF0gPSBmaXJzdDtcbiAgcGFpclsxXSA9IHZhbGlkID4gayArIDEgPyB2YWx1ZShrICsgMikgOiB0b3RhbCA+IGsgKyAxIHx8ICh2YWxpZCA9PT0gMSAmJiB0b3RhbCA9PT0gMSkgPyBmaXJzdCA6IHZhbHVlKHZhbGlkICsgMik7XG59XG5cbmNvbnN0IHExID0gbmV3IEZsb2F0NjRBcnJheSg0KSwgcTIgPSBuZXcgRmxvYXQ2NEFycmF5KDQpLCBhMSA9IG5ldyBGbG9hdDY0QXJyYXkoMyksIGEyID0gbmV3IEZsb2F0NjRBcnJheSgzKTtcbmNvbnN0IHRyYWNrUG9zID0gbmV3IEZsb2F0NjRBcnJheSgzKSwgdHJhY2tRdWF0ID0gbmV3IEZsb2F0NjRBcnJheSg0KTtcblxuLyoqXG4gKiBQYXJjb3VydCBjaGFxdWUgb3MgYW5pbVx1MDBFOSBcdTAwRTAgbCdpbnN0YW50IGRlbWFuZFx1MDBFOS4gTGVzIHRhYmxlYXV4IHRyYW5zbWlzIHNvbnQgclx1MDBFOXV0aWxpc1x1MDBFOXMgOiBjb3BpZXotbGVzLlxuICogUmVudm9pZSBmYWxzZSBzaSBsZXMgZG9ublx1MDBFOWVzIGRlIGwnYW5pbWF0aW9uIG5lIHNvbnQgcGFzIGRpc3BvbmlibGVzLlxuICovXG5leHBvcnQgZnVuY3Rpb24gZm9yRWFjaFRyYWNrKG1kbDogTWRsRmlsZSwgYW5pOiBVaW50OEFycmF5IHwgbnVsbCwgYW5pbTogQW5pbURlc2MsIGN5Y2xlOiBudW1iZXIsIHZpc2l0OiAoYm9uZTogbnVtYmVyLCBwb3M6IEZsb2F0NjRBcnJheSwgcXVhdDogRmxvYXQ2NEFycmF5KSA9PiB2b2lkKTogYm9vbGVhbiB7XG4gIGNvbnN0IGV4YWN0ID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgY3ljbGUpKSAqIChhbmltLm51bUZyYW1lcyAtIDEpO1xuICBjb25zdCB3aG9sZSA9IE1hdGguZmxvb3IoZXhhY3QpLCBzID0gZXhhY3QgLSB3aG9sZTtcbiAgY29uc3QgYXQgPSBsb2NhdGUobWRsLCBhbmksIGFuaW0sIHdob2xlKTtcbiAgaWYgKCFhdCkgcmV0dXJuIGZhbHNlO1xuICBjb25zdCB7IHZpZXc6IHYsIGZyYW1lIH0gPSBhdDtcbiAgbGV0IG8gPSBhdC5vZmZzZXQ7XG4gIGZvciAobGV0IGd1YXJkID0gMDsgZ3VhcmQgPCA1MTI7IGd1YXJkKyspIHtcbiAgICBpZiAobyA8IDAgfHwgbyArIDQgPiB2LmJ5dGVMZW5ndGgpIHJldHVybiBmYWxzZTtcbiAgICBjb25zdCBpbmRleCA9IHYuZ2V0VWludDgobyksIGZsYWdzID0gdi5nZXRVaW50OChvICsgMSksIG5leHQgPSB2LmdldEludDE2KG8gKyAyLCB0cnVlKTtcbiAgICBjb25zdCBib25lID0gbWRsLmJvbmVzW2luZGV4XTtcbiAgICBpZiAoaW5kZXggPT09IDI1NSB8fCAhYm9uZSkgYnJlYWs7XG4gICAgZGVjb2RlUm90YXRpb24odiwgbyArIDQsIGZsYWdzLCBib25lLCBmcmFtZSwgcyk7XG4gICAgZGVjb2RlUG9zaXRpb24odiwgbyArIDQsIGZsYWdzLCBib25lLCBmcmFtZSwgcyk7XG4gICAgdmlzaXQoaW5kZXgsIHRyYWNrUG9zLCB0cmFja1F1YXQpO1xuICAgIGlmIChuZXh0ID09PSAwKSBicmVhaztcbiAgICBvICs9IG5leHQ7XG4gIH1cbiAgcmV0dXJuIHRydWU7XG59XG5cbmZ1bmN0aW9uIGRlY29kZVJvdGF0aW9uKHY6IERhdGFWaWV3LCBkYXRhOiBudW1iZXIsIGZsYWdzOiBudW1iZXIsIGJvbmU6IEJvbmUsIGZyYW1lOiBudW1iZXIsIHM6IG51bWJlcik6IHZvaWQge1xuICBjb25zdCBxID0gdHJhY2tRdWF0O1xuICBpZiAoZmxhZ3MgJiBSQVdST1QpIHtcbiAgICBjb25zdCB6ID0gdi5nZXRVaW50MTYoZGF0YSArIDQsIHRydWUpO1xuICAgIHFbMF0gPSAodi5nZXRVaW50MTYoZGF0YSwgdHJ1ZSkgLSAzMjc2OCkgLyAzMjc2ODtcbiAgICBxWzFdID0gKHYuZ2V0VWludDE2KGRhdGEgKyAyLCB0cnVlKSAtIDMyNzY4KSAvIDMyNzY4O1xuICAgIHFbMl0gPSAoKHogJiAweDdmZmYpIC0gMTYzODQpIC8gMTYzODQ7XG4gICAgcVszXSA9IE1hdGguc3FydChNYXRoLm1heCgwLCAxIC0gcVswXSAqKiAyIC0gcVsxXSAqKiAyIC0gcVsyXSAqKiAyKSkgKiAoeiAmIDB4ODAwMCA/IC0xIDogMSk7XG4gICAgcXVhdE5vcm1hbGl6ZShxLCAwKTtcbiAgICByZXR1cm47XG4gIH1cbiAgaWYgKGZsYWdzICYgUkFXUk9UMikge1xuICAgIGNvbnN0IGxvID0gdi5nZXRVaW50MzIoZGF0YSwgdHJ1ZSksIGhpID0gdi5nZXRVaW50MzIoZGF0YSArIDQsIHRydWUpO1xuICAgIGNvbnN0IHVucGFjayA9ICh4OiBudW1iZXIpOiBudW1iZXIgPT4gKHggLSAxMDQ4NTc2KSAvIDEwNDg1NzYuNTtcbiAgICBxWzBdID0gdW5wYWNrKGxvICYgMHgxZmZmZmYpO1xuICAgIHFbMV0gPSB1bnBhY2soKChsbyA+Pj4gMjEpIHwgKGhpIDw8IDExKSkgJiAweDFmZmZmZik7XG4gICAgcVsyXSA9IHVucGFjaygoaGkgPj4+IDEwKSAmIDB4MWZmZmZmKTtcbiAgICBxWzNdID0gTWF0aC5zcXJ0KE1hdGgubWF4KDAsIDEgLSBxWzBdICoqIDIgLSBxWzFdICoqIDIgLSBxWzJdICoqIDIpKSAqIChoaSA+Pj4gMzEgPyAtMSA6IDEpO1xuICAgIHF1YXROb3JtYWxpemUocSwgMCk7XG4gICAgcmV0dXJuO1xuICB9XG4gIGlmICghKGZsYWdzICYgQU5JTVJPVCkpIHtcbiAgICBpZiAoZmxhZ3MgJiBERUxUQSkgeyBxWzBdID0gcVsxXSA9IHFbMl0gPSAwOyBxWzNdID0gMTsgfSBlbHNlIHEuc2V0KGJvbmUucXVhdCk7XG4gICAgcmV0dXJuO1xuICB9XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgY29uc3QgcmVsID0gdi5nZXRJbnQxNihkYXRhICsgaSAqIDIsIHRydWUpO1xuICAgIGlmIChyZWwgPiAwKSBleHRyYWN0KHYsIGRhdGEgKyByZWwsIGZyYW1lLCBib25lLnJvdFNjYWxlW2ldISk7IGVsc2UgcGFpci5maWxsKDApO1xuICAgIGNvbnN0IGJhc2UgPSBmbGFncyAmIERFTFRBID8gMCA6IGJvbmUucm90W2ldITtcbiAgICBhMVtpXSA9IHBhaXJbMF0hICsgYmFzZTsgYTJbaV0gPSBwYWlyWzFdISArIGJhc2U7XG4gIH1cbiAgZXVsZXJUb1F1YXQoYTFbMF0hLCBhMVsxXSEsIGExWzJdISwgcTEsIDApO1xuICBpZiAocyA+IDAuMDAxICYmIChhMVswXSAhPT0gYTJbMF0gfHwgYTFbMV0gIT09IGEyWzFdIHx8IGExWzJdICE9PSBhMlsyXSkpIHtcbiAgICBldWxlclRvUXVhdChhMlswXSEsIGEyWzFdISwgYTJbMl0hLCBxMiwgMCk7XG4gICAgcXVhdEJsZW5kKHExLCAwLCBxMiwgMCwgcywgcSwgMCk7XG4gIH0gZWxzZSBxLnNldChxMSk7XG4gIGlmICghKGZsYWdzICYgREVMVEEpICYmIGJvbmUuZmxhZ3MgJiBCT05FX0ZJWEVEX0FMSUdOTUVOVCkgcXVhdEFsaWduKGJvbmUuYWxpZ25tZW50LCAwLCBxLCAwKTtcbn1cblxuZnVuY3Rpb24gZGVjb2RlUG9zaXRpb24odjogRGF0YVZpZXcsIGRhdGE6IG51bWJlciwgZmxhZ3M6IG51bWJlciwgYm9uZTogQm9uZSwgZnJhbWU6IG51bWJlciwgczogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IHAgPSB0cmFja1BvcztcbiAgaWYgKGZsYWdzICYgUkFXUE9TKSB7XG4gICAgY29uc3QgbyA9IGRhdGEgKyAoZmxhZ3MgJiBSQVdST1QgPyA2IDogMCkgKyAoZmxhZ3MgJiBSQVdST1QyID8gOCA6IDApO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSBwW2ldID0gaGFsZih2LmdldFVpbnQxNihvICsgaSAqIDIsIHRydWUpKTtcbiAgICByZXR1cm47XG4gIH1cbiAgaWYgKCEoZmxhZ3MgJiBBTklNUE9TKSkge1xuICAgIGlmIChmbGFncyAmIERFTFRBKSBwLmZpbGwoMCk7IGVsc2UgcC5zZXQoYm9uZS5wb3MpO1xuICAgIHJldHVybjtcbiAgfVxuICBjb25zdCBvID0gZGF0YSArIChmbGFncyAmIEFOSU1ST1QgPyA2IDogMCk7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgY29uc3QgcmVsID0gdi5nZXRJbnQxNihvICsgaSAqIDIsIHRydWUpO1xuICAgIGlmIChyZWwgPiAwKSBleHRyYWN0KHYsIG8gKyByZWwsIGZyYW1lLCBib25lLnBvc1NjYWxlW2ldISk7IGVsc2UgcGFpci5maWxsKDApO1xuICAgIHBbaV0gPSBwYWlyWzBdISAqICgxIC0gcykgKyBwYWlyWzFdISAqIHMgKyAoZmxhZ3MgJiBERUxUQSA/IDAgOiBib25lLnBvc1tpXSEpO1xuICB9XG59XG4iLCAiLyoqXG4gKiBcdTAwQUIgTW9kXHUwMEU4bGUgdmlydHVlbCBcdTAwQkIgOiBmdXNpb25uZSBsZXMgc1x1MDBFOXF1ZW5jZXMgZHUgbW9kXHUwMEU4bGUgZXQgY2VsbGVzIGRlcyBtb2RcdTAwRThsZXMgaW5jbHVzXG4gKiAoXHUwMEU5cXVpdmFsZW50IGRlIHZpcnR1YWxtb2RlbF90IGRhbnMgbGUgbW90ZXVyKS4gTGVzIG9zIHNvbnQgbWlzIGVuIGNvcnJlc3BvbmRhbmNlIHBhciBub20uXG4gKi9cbmltcG9ydCB0eXBlIHsgQW5pbVNvdXJjZSB9IGZyb20gJy4uL2NvcmUvbW9kZWwudHMnO1xuaW1wb3J0IHR5cGUgeyBBbmltRGVzYywgQm9uZSwgTWRsRmlsZSwgUG9zZVBhcmFtZXRlciwgU2VxdWVuY2VEZXNjIH0gZnJvbSAnLi4vY29yZS9tZGwudHMnO1xuXG5leHBvcnQgY29uc3QgU0VRX0xPT1BJTkcgPSAweDEsIFNFUV9ERUxUQSA9IDB4NCwgU0VRX0FVVE9QTEFZID0gMHg4LCBTRVFfUE9TVCA9IDB4MTAsIFNFUV9DWUNMRVBPU0UgPSAweDgwLFxuICBTRVFfUkVBTFRJTUUgPSAweDEwMCwgU0VRX0xPQ0FMID0gMHgyMDAsIFNFUV9ISURERU4gPSAweDQwMCwgU0VRX09WRVJSSURFID0gMHg4MDAsIFNFUV9XT1JMRCA9IDB4NDAwMDtcblxuZXhwb3J0IGludGVyZmFjZSBBbmltR3JvdXAge1xuICBzb3VyY2U6IEFuaW1Tb3VyY2U7XG4gIC8qKiBvcyBsb2NhbCBcdTIxOTIgb3MgZHUgbW9kXHUwMEU4bGUgYWZmaWNoXHUwMEU5ICgtMSBzaSBhYnNlbnQpICovXG4gIHRvTWFzdGVyOiBJbnQxNkFycmF5O1xuICAvKiogb3MgZHUgbW9kXHUwMEU4bGUgYWZmaWNoXHUwMEU5IFx1MjE5MiBvcyBsb2NhbCAoLTEgc2kgYWJzZW50KSAqL1xuICBmcm9tTWFzdGVyOiBJbnQxNkFycmF5O1xuICAvKiogc1x1MDBFOXF1ZW5jZSBsb2NhbGUgXHUyMTkyIHNcdTAwRTlxdWVuY2UgZ2xvYmFsZSAqL1xuICBzZXF1ZW5jZU1hcDogbnVtYmVyW107XG4gIC8qKiBwYXJhbVx1MDBFOHRyZSBkZSBwb3NlIGxvY2FsIFx1MjE5MiBnbG9iYWwgKi9cbiAgcG9zZU1hcDogbnVtYmVyW107XG59XG5leHBvcnQgaW50ZXJmYWNlIFZpcnR1YWxTZXF1ZW5jZSB7IGluZGV4OiBudW1iZXI7IGRlc2M6IFNlcXVlbmNlRGVzYzsgZ3JvdXA6IEFuaW1Hcm91cDsgfVxuXG5leHBvcnQgaW50ZXJmYWNlIFZpcnR1YWxNb2RlbCB7IG1kbDogTWRsRmlsZTsgYm9uZXM6IEJvbmVbXTsgZ3JvdXBzOiBBbmltR3JvdXBbXTsgc2VxdWVuY2VzOiBWaXJ0dWFsU2VxdWVuY2VbXTsgcG9zZVBhcmFtZXRlcnM6IFBvc2VQYXJhbWV0ZXJbXTsgfVxuXG5leHBvcnQgZnVuY3Rpb24gYnVpbGRWaXJ0dWFsTW9kZWwoc291cmNlczogQW5pbVNvdXJjZVtdKTogVmlydHVhbE1vZGVsIHtcbiAgY29uc3QgbWFpbiA9IHNvdXJjZXNbMF0hLm1kbCwgYm9uZXMgPSBtYWluLmJvbmVzO1xuICBjb25zdCBieU5hbWUgPSBuZXcgTWFwKGJvbmVzLm1hcCgoYikgPT4gW2IubmFtZS50b0xvd2VyQ2FzZSgpLCBiLmluZGV4XSkpO1xuICBjb25zdCBzZXF1ZW5jZXM6IFZpcnR1YWxTZXF1ZW5jZVtdID0gW10sIHBvc2VQYXJhbWV0ZXJzOiBQb3NlUGFyYW1ldGVyW10gPSBbXTtcbiAgY29uc3Qgc2VxQnlOYW1lID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKSwgcG9zZUJ5TmFtZSA9IG5ldyBNYXA8c3RyaW5nLCBudW1iZXI+KCk7XG5cbiAgY29uc3QgZ3JvdXBzID0gc291cmNlcy5tYXAoKHNvdXJjZSwgZyk6IEFuaW1Hcm91cCA9PiB7XG4gICAgY29uc3QgdG9NYXN0ZXIgPSBJbnQxNkFycmF5LmZyb20oc291cmNlLm1kbC5ib25lcywgKGIpID0+IChnID09PSAwID8gYi5pbmRleCA6IChieU5hbWUuZ2V0KGIubmFtZS50b0xvd2VyQ2FzZSgpKSA/PyAtMSkpKTtcbiAgICBjb25zdCBmcm9tTWFzdGVyID0gbmV3IEludDE2QXJyYXkoYm9uZXMubGVuZ3RoKS5maWxsKC0xKTtcbiAgICB0b01hc3Rlci5mb3JFYWNoKChtLCBsb2NhbCkgPT4geyBpZiAobSA+PSAwKSBmcm9tTWFzdGVyW21dID0gbG9jYWw7IH0pO1xuICAgIGNvbnN0IHBvc2VNYXAgPSBzb3VyY2UubWRsLnBvc2VQYXJhbWV0ZXJzLm1hcCgocCkgPT4ge1xuICAgICAgY29uc3Qga2V5ID0gcC5uYW1lLnRvTG93ZXJDYXNlKCk7XG4gICAgICBsZXQgaSA9IHBvc2VCeU5hbWUuZ2V0KGtleSk7XG4gICAgICBpZiAoaSA9PT0gdW5kZWZpbmVkKSB7IGkgPSBwb3NlUGFyYW1ldGVycy5wdXNoKHApIC0gMTsgcG9zZUJ5TmFtZS5zZXQoa2V5LCBpKTsgfVxuICAgICAgcmV0dXJuIGk7XG4gICAgfSk7XG4gICAgY29uc3QgZ3JvdXA6IEFuaW1Hcm91cCA9IHsgc291cmNlLCB0b01hc3RlciwgZnJvbU1hc3RlciwgcG9zZU1hcCwgc2VxdWVuY2VNYXA6IFtdIH07XG4gICAgZ3JvdXAuc2VxdWVuY2VNYXAgPSBzb3VyY2UubWRsLnNlcXVlbmNlcy5tYXAoKGRlc2MpID0+IHtcbiAgICAgIGNvbnN0IGtleSA9IGRlc2MubmFtZS50b0xvd2VyQ2FzZSgpLCBleGlzdGluZyA9IHNlcUJ5TmFtZS5nZXQoa2V5KTtcbiAgICAgIGlmIChleGlzdGluZyAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICAgIC8vIFVuZSBzXHUwMEU5cXVlbmNlIFx1MDBBQiBkXHUwMEU5Y2xhclx1MDBFOWUgXHUwMEJCIHZpZGUgZXN0IHJlbXBsYWNcdTAwRTllIHBhciBzYSB2cmFpZSB2ZXJzaW9uIGRhbnMgdW4gbW9kXHUwMEU4bGUgaW5jbHVzLlxuICAgICAgICBpZiAoc2VxdWVuY2VzW2V4aXN0aW5nXSEuZGVzYy5mbGFncyAmIFNFUV9PVkVSUklERSkgc2VxdWVuY2VzW2V4aXN0aW5nXSA9IHsgaW5kZXg6IGV4aXN0aW5nLCBkZXNjLCBncm91cCB9O1xuICAgICAgICByZXR1cm4gZXhpc3Rpbmc7XG4gICAgICB9XG4gICAgICBjb25zdCBpbmRleCA9IHNlcXVlbmNlcy5sZW5ndGg7XG4gICAgICBzZXF1ZW5jZXMucHVzaCh7IGluZGV4LCBkZXNjLCBncm91cCB9KTtcbiAgICAgIHNlcUJ5TmFtZS5zZXQoa2V5LCBpbmRleCk7XG4gICAgICByZXR1cm4gaW5kZXg7XG4gICAgfSk7XG4gICAgcmV0dXJuIGdyb3VwO1xuICB9KTtcbiAgcmV0dXJuIHsgbWRsOiBtYWluLCBib25lcywgZ3JvdXBzLCBzZXF1ZW5jZXMsIHBvc2VQYXJhbWV0ZXJzIH07XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBzZXF1ZW5jZUFuaW1zKHNlcTogVmlydHVhbFNlcXVlbmNlKTogQW5pbURlc2NbXSB7XG4gIHJldHVybiBzZXEuZGVzYy5ibGVuZHMubWFwKChpKSA9PiBzZXEuZ3JvdXAuc291cmNlLm1kbC5hbmltYXRpb25zW2ldKS5maWx0ZXIoKGEpOiBhIGlzIEFuaW1EZXNjID0+ICEhYSk7XG59XG4iLCAiLyoqIENhbGN1bCBkZSBsYSBwb3NlIGR1IHNxdWVsZXR0ZSA6IG1cdTAwRTlsYW5nZSBkZXMgYW5pbWF0aW9ucywgY2FscXVlcyBldCBvcyBwcm9jXHUwMEU5ZHVyYXV4LiAqL1xuaW1wb3J0IHR5cGUgeyBNZGxGaWxlIH0gZnJvbSAnLi4vY29yZS9tZGwudHMnO1xuaW1wb3J0IHsgY29uY2F0LCBpbnZlcnRSaWdpZCwgbWF0VG9RdWF0LCBxdWF0QWxpZ24sIHF1YXRCbGVuZCwgcXVhdE11bCwgcXVhdE5vcm1hbGl6ZSwgcXVhdFBvc1RvTWF0LCBxdWF0U2NhbGUsIHF1YXRTbGVycCB9IGZyb20gJy4uL2NvcmUvbWF0aC50cyc7XG5pbXBvcnQgeyBmb3JFYWNoVHJhY2sgfSBmcm9tICcuL2RlY29kZXIudHMnO1xuaW1wb3J0IHsgU0VRX0NZQ0xFUE9TRSwgU0VRX0FVVE9QTEFZLCBTRVFfREVMVEEsIFNFUV9MT0NBTCwgU0VRX0xPT1BJTkcsIFNFUV9QT1NULCBTRVFfUkVBTFRJTUUsIHNlcXVlbmNlQW5pbXMsIHR5cGUgVmlydHVhbE1vZGVsLCB0eXBlIFZpcnR1YWxTZXF1ZW5jZSB9IGZyb20gJy4vdmlydHVhbE1vZGVsLnRzJztcblxuY29uc3QgQUxfU1BMSU5FID0gMHg0MCwgQUxfWEZBREUgPSAweDgwLCBBTF9OT0JMRU5EID0gMHgyMDAsIEFMX0xPQ0FMID0gMHgxMDAwLCBBTF9QT1NFID0gMHg0MDAwO1xuY29uc3QgUFJPQ19BWElTSU5URVJQID0gMSwgUFJPQ19RVUFUSU5URVJQID0gMjtcblxuY2xhc3MgUG9zZSB7XG4gIHJlYWRvbmx5IHBvczogRmxvYXQ2NEFycmF5OyByZWFkb25seSBxdWF0OiBGbG9hdDY0QXJyYXk7XG4gIGNvbnN0cnVjdG9yKG46IG51bWJlcikgeyB0aGlzLnBvcyA9IG5ldyBGbG9hdDY0QXJyYXkobiAqIDMpOyB0aGlzLnF1YXQgPSBuZXcgRmxvYXQ2NEFycmF5KG4gKiA0KTsgfVxufVxuXG5leHBvcnQgY2xhc3MgUG9zZUV2YWx1YXRvciB7XG4gIC8qKiBNYXRyaWNlcyAzeDQgb3MgXHUyMTkyIG1vZFx1MDBFOGxlLCB1bmUgcGFyIG9zLiAqL1xuICByZWFkb25seSBib25lVG9Nb2RlbDogRmxvYXQ2NEFycmF5O1xuICAvKiogVmFsZXVycyBkZXMgcGFyYW1cdTAwRTh0cmVzIGRlIHBvc2UsIGRhbnMgbGV1cnMgdW5pdFx1MDBFOXMgZCdvcmlnaW5lIChkZWdyXHUwMEU5cywgdml0ZXNzZVx1MjAyNikuICovXG4gIHJlYWRvbmx5IHBvc2VWYWx1ZXM6IEZsb2F0NjRBcnJheTtcbiAgcHJpdmF0ZSByZWFkb25seSBjb3VudDogbnVtYmVyO1xuXG4gIGNvbnN0cnVjdG9yKHJlYWRvbmx5IG1vZGVsOiBWaXJ0dWFsTW9kZWwpIHtcbiAgICB0aGlzLmNvdW50ID0gbW9kZWwuYm9uZXMubGVuZ3RoO1xuICAgIHRoaXMuYm9uZVRvTW9kZWwgPSBuZXcgRmxvYXQ2NEFycmF5KHRoaXMuY291bnQgKiAxMik7XG4gICAgdGhpcy5wb3NlVmFsdWVzID0gRmxvYXQ2NEFycmF5LmZyb20obW9kZWwucG9zZVBhcmFtZXRlcnMsIChwKSA9PiAoL15tb3ZlX3gkL2kudGVzdChwLm5hbWUpID8gcC5lbmQgOiBwLnN0YXJ0IDw9IDAgJiYgcC5lbmQgPj0gMCA/IDAgOiBwLnN0YXJ0KSk7XG4gICAgdGhpcy5ldmFsdWF0ZShudWxsLCAwLCAwKTtcbiAgfVxuXG4gIC8qKiBEdXJcdTAwRTllIGQndW5lIHNcdTAwRTlxdWVuY2UgZW4gc2Vjb25kZXMsIHBvbmRcdTAwRTlyXHUwMEU5ZSBwYXIgbGUgbVx1MDBFOWxhbmdlIGNvdXJhbnQuICovXG4gIHRpbWluZyhzZXE6IFZpcnR1YWxTZXF1ZW5jZSk6IHsgZnJhbWVzOiBudW1iZXI7IGZwczogbnVtYmVyOyBkdXJhdGlvbjogbnVtYmVyIH0ge1xuICAgIGNvbnN0IGFuaW1zID0gc2VxdWVuY2VBbmltcyhzZXEpO1xuICAgIGlmICghYW5pbXMubGVuZ3RoKSByZXR1cm4geyBmcmFtZXM6IDEsIGZwczogMzAsIGR1cmF0aW9uOiAwIH07XG4gICAgbGV0IGNwcyA9IDAsIGZyYW1lcyA9IDAsIGZwcyA9IDA7XG4gICAgZm9yIChjb25zdCBbaW5kZXgsIHddIG9mIHRoaXMuYmxlbmRXZWlnaHRzKHNlcSkpIHtcbiAgICAgIGNvbnN0IGEgPSBzZXEuZ3JvdXAuc291cmNlLm1kbC5hbmltYXRpb25zW2luZGV4XTtcbiAgICAgIGlmICghYSkgY29udGludWU7XG4gICAgICBpZiAoYS5udW1GcmFtZXMgPiAxKSBjcHMgKz0gKHcgKiBhLmZwcykgLyAoYS5udW1GcmFtZXMgLSAxKTtcbiAgICAgIGlmIChhLm51bUZyYW1lcyA+IGZyYW1lcykgeyBmcmFtZXMgPSBhLm51bUZyYW1lczsgZnBzID0gYS5mcHM7IH1cbiAgICB9XG4gICAgcmV0dXJuIHsgZnJhbWVzOiBNYXRoLm1heCgxLCBmcmFtZXMpLCBmcHM6IGZwcyB8fCAzMCwgZHVyYXRpb246IGNwcyA+IDAgPyAxIC8gY3BzIDogMCB9O1xuICB9XG5cbiAgcHJpdmF0ZSBhdXRvcGxheUNhY2hlOiBWaXJ0dWFsU2VxdWVuY2VbXSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGdldCBhdXRvcGxheSgpOiBWaXJ0dWFsU2VxdWVuY2VbXSB7IHJldHVybiAodGhpcy5hdXRvcGxheUNhY2hlID8/PSB0aGlzLm1vZGVsLnNlcXVlbmNlcy5maWx0ZXIoKHgpID0+IHguZGVzYy5mbGFncyAmIFNFUV9BVVRPUExBWSkpOyB9XG5cbiAgLyoqIENhbGN1bGUgYGJvbmVUb01vZGVsYC4gVW5lIHNcdTAwRTlxdWVuY2UgbnVsbGUgZG9ubmUgbGEgcG9zZSBkZSByXHUwMEU5Zlx1MDBFOXJlbmNlLiAqL1xuICBldmFsdWF0ZShzZXE6IFZpcnR1YWxTZXF1ZW5jZSB8IG51bGwsIGN5Y2xlOiBudW1iZXIsIHRpbWU6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHBvc2UgPSB0aGlzLmJpbmRQb3NlKCk7XG4gICAgaWYgKHNlcSkge1xuICAgICAgdGhpcy5hY2N1bXVsYXRlKHBvc2UsIHNlcSwgY3ljbGUsIDEsIHRpbWUsIDApO1xuICAgICAgLy8gQ2FsY0F1dG9wbGF5U2VxdWVuY2VzIDogY291Y2hlcyB0b3Vqb3VycyBhY3RpdmVzLiBCZWF1Y291cCBkZSBwZXJzb25uYWdlcyBham91dFx1MDBFOXMgcydlbiBzZXJ2ZW50IChcdTAwQUIgcHJvcG9ydGlvbnMgXHUwMEJCKSBwb3VyIGFkYXB0ZXIgbGUgc3F1ZWxldHRlIGR1IGpldS5cbiAgICAgIGZvciAoY29uc3QgYXV0byBvZiB0aGlzLmF1dG9wbGF5KSB7XG4gICAgICAgIGlmIChhdXRvID09PSBzZXEpIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCB7IGR1cmF0aW9uIH0gPSB0aGlzLnRpbWluZyhhdXRvKTtcbiAgICAgICAgdGhpcy5hY2N1bXVsYXRlKHBvc2UsIGF1dG8sIGR1cmF0aW9uID4gMCA/ICh0aW1lIC8gZHVyYXRpb24pICUgMSA6IDAsIDEsIHRpbWUsIDApO1xuICAgICAgfVxuICAgIH1cbiAgICB0aGlzLnRvTW9kZWxTcGFjZShwb3NlKTtcbiAgfVxuXG4gIHByaXZhdGUgYmluZFBvc2UoKTogUG9zZSB7XG4gICAgY29uc3QgcCA9IG5ldyBQb3NlKHRoaXMuY291bnQpO1xuICAgIGZvciAoY29uc3QgYiBvZiB0aGlzLm1vZGVsLmJvbmVzKSB7IHAucG9zLnNldChiLnBvcywgYi5pbmRleCAqIDMpOyBwLnF1YXQuc2V0KGIucXVhdCwgYi5pbmRleCAqIDQpOyB9XG4gICAgcmV0dXJuIHA7XG4gIH1cblxuICBwcml2YXRlIGxvY2FsUGFyYW1ldGVyKHNlcTogVmlydHVhbFNlcXVlbmNlLCBheGlzOiAwIHwgMSk6IFtpbmRleDogbnVtYmVyLCBibGVuZDogbnVtYmVyXSB7XG4gICAgY29uc3QgZCA9IHNlcS5kZXNjLCBzaXplID0gZC5ncm91cFNpemVbYXhpc10sIGdsb2JhbCA9IHNlcS5ncm91cC5wb3NlTWFwW2QucGFyYW1JbmRleFtheGlzXV07XG4gICAgaWYgKHNpemUgPD0gMSB8fCBnbG9iYWwgPT09IHVuZGVmaW5lZCkgcmV0dXJuIFswLCAwXTtcbiAgICBjb25zdCBwID0gdGhpcy5tb2RlbC5wb3NlUGFyYW1ldGVyc1tnbG9iYWxdITtcbiAgICBsZXQgdmFsdWUgPSB0aGlzLnBvc2VWYWx1ZXNbZ2xvYmFsXSE7XG4gICAgaWYgKHAubG9vcCkge1xuICAgICAgY29uc3Qgd3JhcCA9IChwLnN0YXJ0ICsgcC5lbmQpIC8gMiArIHAubG9vcCAvIDIsIHNoaWZ0ID0gcC5sb29wIC0gd3JhcDtcbiAgICAgIHZhbHVlIC09IHAubG9vcCAqIE1hdGguZmxvb3IoKHZhbHVlICsgc2hpZnQpIC8gcC5sb29wKTtcbiAgICB9XG4gICAgaWYgKGQucG9zZUtleXMpIHtcbiAgICAgIGNvbnN0IGtleSA9IChpOiBudW1iZXIpOiBudW1iZXIgPT4gZC5wb3NlS2V5cyFbYXhpcyAqIGQuZ3JvdXBTaXplWzBdICsgaV0gPz8gMDtcbiAgICAgIC8vIExlcyBjbFx1MDBFOXMgcGV1dmVudCBcdTAwRUF0cmUgY3JvaXNzYW50ZXMgb3UgZFx1MDBFOWNyb2lzc2FudGVzLlxuICAgICAgbGV0IGkgPSAwO1xuICAgICAgY29uc3QgcmlzaW5nID0ga2V5KHNpemUgLSAxKSA+PSBrZXkoMCk7XG4gICAgICB3aGlsZSAoaSA8IHNpemUgLSAyICYmIChyaXNpbmcgPyB2YWx1ZSA+IGtleShpICsgMSkgOiB2YWx1ZSA8IGtleShpICsgMSkpKSBpKys7XG4gICAgICBjb25zdCBzcGFuID0ga2V5KGkgKyAxKSAtIGtleShpKTtcbiAgICAgIHJldHVybiBbaSwgc3BhbiA/IE1hdGgubWF4KDAsIE1hdGgubWluKDEsICh2YWx1ZSAtIGtleShpKSkgLyBzcGFuKSkgOiAwXTtcbiAgICB9XG4gICAgY29uc3Qgc3BhbiA9IGQucGFyYW1FbmRbYXhpc10gLSBkLnBhcmFtU3RhcnRbYXhpc107XG4gICAgY29uc3QgcyA9IChzcGFuID8gTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgKHZhbHVlIC0gZC5wYXJhbVN0YXJ0W2F4aXNdKSAvIHNwYW4pKSA6IDApICogKHNpemUgLSAxKTtcbiAgICBjb25zdCBpID0gTWF0aC5taW4oc2l6ZSAtIDIsIE1hdGguZmxvb3IocykpO1xuICAgIHJldHVybiBbaSwgcyAtIGldO1xuICB9XG5cbiAgLyoqIEFuaW1hdGlvbnMgXHUwMEUwIG1cdTAwRTlsYW5nZXIgZXQgbGV1cnMgcG9pZHMgKGludGVycG9sYXRpb24gYmlsaW5cdTAwRTlhaXJlIHN1ciBsYSBncmlsbGUpLiAqL1xuICBwcml2YXRlIGJsZW5kV2VpZ2h0cyhzZXE6IFZpcnR1YWxTZXF1ZW5jZSk6IFthbmltOiBudW1iZXIsIHdlaWdodDogbnVtYmVyXVtdIHtcbiAgICBjb25zdCBbaTAsIHMwXSA9IHRoaXMubG9jYWxQYXJhbWV0ZXIoc2VxLCAwKSwgW2kxLCBzMV0gPSB0aGlzLmxvY2FsUGFyYW1ldGVyKHNlcSwgMSk7XG4gICAgY29uc3QgeyBncm91cFNpemU6IFt3LCBoXSwgYmxlbmRzIH0gPSBzZXEuZGVzYztcbiAgICBjb25zdCBhdCA9ICh4OiBudW1iZXIsIHk6IG51bWJlcik6IG51bWJlciA9PiBibGVuZHNbTWF0aC5taW4oeSwgaCAtIDEpICogdyArIE1hdGgubWluKHgsIHcgLSAxKV0hO1xuICAgIHJldHVybiAoW1thdChpMCwgaTEpLCAoMSAtIHMwKSAqICgxIC0gczEpXSwgW2F0KGkwICsgMSwgaTEpLCBzMCAqICgxIC0gczEpXSwgW2F0KGkwLCBpMSArIDEpLCAoMSAtIHMwKSAqIHMxXSwgW2F0KGkwICsgMSwgaTEgKyAxKSwgczAgKiBzMV1dIGFzIFtudW1iZXIsIG51bWJlcl1bXSkuZmlsdGVyKChlKSA9PiBlWzFdID4gMC4wMDEpO1xuICB9XG5cbiAgcHJpdmF0ZSBzaW5nbGUoc2VxOiBWaXJ0dWFsU2VxdWVuY2UsIGN5Y2xlOiBudW1iZXIsIHRpbWU6IG51bWJlcik6IFBvc2Uge1xuICAgIGNvbnN0IGYgPSBzZXEuZGVzYy5mbGFncztcbiAgICBpZiAoZiAmIFNFUV9SRUFMVElNRSkgeyBjb25zdCB7IGR1cmF0aW9uIH0gPSB0aGlzLnRpbWluZyhzZXEpOyBjeWNsZSA9IGR1cmF0aW9uID8gKHRpbWUgLyBkdXJhdGlvbikgJSAxIDogMDsgfVxuICAgIGVsc2UgaWYgKGYgJiBTRVFfQ1lDTEVQT1NFKSB7XG4gICAgICBjb25zdCBnID0gc2VxLmdyb3VwLnBvc2VNYXBbc2VxLmRlc2MuY3ljbGVQb3NlSW5kZXhdLCBwID0gZyA9PT0gdW5kZWZpbmVkID8gdW5kZWZpbmVkIDogdGhpcy5tb2RlbC5wb3NlUGFyYW1ldGVyc1tnXTtcbiAgICAgIGN5Y2xlID0gcCAmJiBwLmVuZCAhPT0gcC5zdGFydCA/ICh0aGlzLnBvc2VWYWx1ZXNbZyFdISAtIHAuc3RhcnQpIC8gKHAuZW5kIC0gcC5zdGFydCkgOiAwO1xuICAgIH1cbiAgICBpZiAoY3ljbGUgPCAwIHx8IGN5Y2xlID4gMSkgY3ljbGUgPSBmICYgU0VRX0xPT1BJTkcgPyBjeWNsZSAtIE1hdGguZmxvb3IoY3ljbGUpIDogTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgY3ljbGUpKTtcbiAgICBsZXQgcmVzdWx0OiBQb3NlIHwgbnVsbCA9IG51bGwsIHRvdGFsID0gMDtcbiAgICBmb3IgKGNvbnN0IFthbmltLCB3ZWlnaHRdIG9mIHRoaXMuYmxlbmRXZWlnaHRzKHNlcSkpIHtcbiAgICAgIGNvbnN0IHAgPSB0aGlzLmFuaW1hdGlvbihzZXEsIGFuaW0sIGN5Y2xlKTtcbiAgICAgIHRvdGFsICs9IHdlaWdodDtcbiAgICAgIGlmICghcmVzdWx0KSB7IHJlc3VsdCA9IHA7IGNvbnRpbnVlOyB9XG4gICAgICBjb25zdCB0ID0gd2VpZ2h0IC8gdG90YWw7XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY291bnQ7IGkrKykge1xuICAgICAgICBxdWF0QmxlbmQocmVzdWx0LnF1YXQsIGkgKiA0LCBwLnF1YXQsIGkgKiA0LCB0LCByZXN1bHQucXVhdCwgaSAqIDQpO1xuICAgICAgICBmb3IgKGxldCBrID0gaSAqIDM7IGsgPCBpICogMyArIDM7IGsrKykgcmVzdWx0LnBvc1trXSA9IHJlc3VsdC5wb3Nba10hICogKDEgLSB0KSArIHAucG9zW2tdISAqIHQ7XG4gICAgICB9XG4gICAgfVxuICAgIHJldHVybiByZXN1bHQgPz8gdGhpcy5iaW5kUG9zZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBhbmltYXRpb24oc2VxOiBWaXJ0dWFsU2VxdWVuY2UsIGluZGV4OiBudW1iZXIsIGN5Y2xlOiBudW1iZXIpOiBQb3NlIHtcbiAgICBjb25zdCB7IGdyb3VwLCBkZXNjIH0gPSBzZXEsIG1kbCA9IGdyb3VwLnNvdXJjZS5tZGwsIGFuaW0gPSBtZGwuYW5pbWF0aW9uc1tpbmRleF07XG4gICAgY29uc3Qgb3V0ID0gdGhpcy5iaW5kUG9zZSgpO1xuICAgIGlmICghYW5pbSkgcmV0dXJuIG91dDtcbiAgICBjb25zdCBkZWx0YSA9IChhbmltLmZsYWdzICYgU0VRX0RFTFRBKSAhPT0gMDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY291bnQ7IGkrKykge1xuICAgICAgY29uc3QgaiA9IGdyb3VwLmZyb21NYXN0ZXJbaV0hO1xuICAgICAgaWYgKGogPCAwIHx8ICEoZGVzYy53ZWlnaHRzW2pdISA+IDApKSBjb250aW51ZTtcbiAgICAgIGlmIChkZWx0YSkgeyBvdXQucG9zLmZpbGwoMCwgaSAqIDMsIGkgKiAzICsgMyk7IG91dC5xdWF0LnNldChbMCwgMCwgMCwgMV0sIGkgKiA0KTsgfVxuICAgICAgZWxzZSB7IG91dC5wb3Muc2V0KG1kbC5ib25lc1tqXSEucG9zLCBpICogMyk7IG91dC5xdWF0LnNldChtZGwuYm9uZXNbal0hLnF1YXQsIGkgKiA0KTsgfVxuICAgIH1cbiAgICBmb3JFYWNoVHJhY2sobWRsLCBncm91cC5zb3VyY2UuYW5pLCBhbmltLCBjeWNsZSwgKGJvbmUsIHBvcywgcXVhdCkgPT4ge1xuICAgICAgY29uc3QgaSA9IGdyb3VwLnRvTWFzdGVyW2JvbmVdITtcbiAgICAgIGlmIChpIDwgMCB8fCAhKGRlc2Mud2VpZ2h0c1tib25lXSEgPiAwKSkgcmV0dXJuO1xuICAgICAgb3V0LnBvcy5zZXQocG9zLCBpICogMyk7XG4gICAgICBvdXQucXVhdC5zZXQocXVhdCwgaSAqIDQpO1xuICAgIH0pO1xuICAgIHJldHVybiBvdXQ7XG4gIH1cblxuICBwcml2YXRlIGFjY3VtdWxhdGUodGFyZ2V0OiBQb3NlLCBzZXE6IFZpcnR1YWxTZXF1ZW5jZSwgY3ljbGU6IG51bWJlciwgd2VpZ2h0OiBudW1iZXIsIHRpbWU6IG51bWJlciwgZGVwdGg6IG51bWJlcik6IHZvaWQge1xuICAgIGlmIChkZXB0aCA+IDggfHwgd2VpZ2h0IDw9IDApIHJldHVybjtcbiAgICBjb25zdCBsYXllciA9IHRoaXMuc2luZ2xlKHNlcSwgY3ljbGUsIHRpbWUpO1xuICAgIGlmIChzZXEuZGVzYy5mbGFncyAmIFNFUV9MT0NBTCkgdGhpcy5sYXllcnMobGF5ZXIsIHNlcSwgY3ljbGUsIDEsIHRpbWUsIGRlcHRoLCB0cnVlKTtcbiAgICB0aGlzLmNvbWJpbmUodGFyZ2V0LCBsYXllciwgc2VxLCBNYXRoLm1pbigxLCB3ZWlnaHQpKTtcbiAgICB0aGlzLmxheWVycyh0YXJnZXQsIHNlcSwgY3ljbGUsIHdlaWdodCwgdGltZSwgZGVwdGgsIGZhbHNlKTtcbiAgfVxuXG4gIHByaXZhdGUgbGF5ZXJzKHRhcmdldDogUG9zZSwgc2VxOiBWaXJ0dWFsU2VxdWVuY2UsIGN5Y2xlOiBudW1iZXIsIHdlaWdodDogbnVtYmVyLCB0aW1lOiBudW1iZXIsIGRlcHRoOiBudW1iZXIsIGxvY2FsOiBib29sZWFuKTogdm9pZCB7XG4gICAgZm9yIChjb25zdCBsIG9mIHNlcS5kZXNjLmF1dG9MYXllcnMpIHtcbiAgICAgIGlmICgoKGwuZmxhZ3MgJiBBTF9MT0NBTCkgIT09IDApICE9PSBsb2NhbCkgY29udGludWU7XG4gICAgICBjb25zdCBpbmRleCA9IHNlcS5ncm91cC5zZXF1ZW5jZU1hcFtsLnNlcXVlbmNlXSwgb3RoZXIgPSBpbmRleCA9PT0gdW5kZWZpbmVkID8gdW5kZWZpbmVkIDogdGhpcy5tb2RlbC5zZXF1ZW5jZXNbaW5kZXhdO1xuICAgICAgaWYgKCFvdGhlcikgY29udGludWU7XG4gICAgICBsZXQgbGF5ZXJDeWNsZSA9IGN5Y2xlLCBsYXllcldlaWdodCA9IHdlaWdodDtcbiAgICAgIGlmIChsLnN0YXJ0ICE9PSBsLmVuZCkge1xuICAgICAgICBjb25zdCBieVBvc2UgPSAhbG9jYWwgJiYgKGwuZmxhZ3MgJiBBTF9QT1NFKSAhPT0gMDtcbiAgICAgICAgY29uc3QgeCA9IGJ5UG9zZSA/ICh0aGlzLnBvc2VWYWx1ZXNbb3RoZXIuZ3JvdXAucG9zZU1hcFtsLnBvc2VdID8/IC0xXSA/PyAwKSA6IGN5Y2xlO1xuICAgICAgICBpZiAoeCA8IGwuc3RhcnQgfHwgeCA+PSBsLmVuZCkgY29udGludWU7XG4gICAgICAgIGxldCBzID0gMTtcbiAgICAgICAgaWYgKHggPCBsLnBlYWsgJiYgbC5zdGFydCAhPT0gbC5wZWFrKSBzID0gKHggLSBsLnN0YXJ0KSAvIChsLnBlYWsgLSBsLnN0YXJ0KTtcbiAgICAgICAgZWxzZSBpZiAoeCA+IGwudGFpbCAmJiBsLmVuZCAhPT0gbC50YWlsKSBzID0gKGwuZW5kIC0geCkgLyAobC5lbmQgLSBsLnRhaWwpO1xuICAgICAgICBpZiAobC5mbGFncyAmIEFMX1NQTElORSkgcyA9IDMgKiBzICogcyAtIDIgKiBzICogcyAqIHM7XG4gICAgICAgIGlmIChsLmZsYWdzICYgQUxfWEZBREUgJiYgeCA+IGwudGFpbCkgbGF5ZXJXZWlnaHQgPSAocyAqIHdlaWdodCkgLyAoMSAtIHdlaWdodCArIHMgKiB3ZWlnaHQpO1xuICAgICAgICBlbHNlIGxheWVyV2VpZ2h0ID0gbC5mbGFncyAmIEFMX05PQkxFTkQgPyBzIDogd2VpZ2h0ICogcztcbiAgICAgICAgaWYgKCFieVBvc2UpIGxheWVyQ3ljbGUgPSAoY3ljbGUgLSBsLnN0YXJ0KSAvIChsLmVuZCAtIGwuc3RhcnQpO1xuICAgICAgfVxuICAgICAgdGhpcy5hY2N1bXVsYXRlKHRhcmdldCwgb3RoZXIsIGxheWVyQ3ljbGUsIGxheWVyV2VpZ2h0LCB0aW1lLCBkZXB0aCArIDEpO1xuICAgIH1cbiAgfVxuXG4gIC8qKiBTbGVycEJvbmVzIDogYXBwbGlxdWUgdW5lIGNvdWNoZSAoYWJzb2x1ZSBvdSBhZGRpdGl2ZSkgYXZlYyBsZSBwb2lkcyBkZSBjaGFxdWUgb3MuICovXG4gIHByaXZhdGUgY29tYmluZShhOiBQb3NlLCBiOiBQb3NlLCBzZXE6IFZpcnR1YWxTZXF1ZW5jZSwgczogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgeyBmbGFncywgd2VpZ2h0cyB9ID0gc2VxLmRlc2MsIHsgZnJvbU1hc3RlciB9ID0gc2VxLmdyb3VwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5jb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBqID0gZnJvbU1hc3RlcltpXSEsIHcgPSBqID49IDAgPyBzICogd2VpZ2h0c1tqXSEgOiAwO1xuICAgICAgaWYgKHcgPD0gMCkgY29udGludWU7XG4gICAgICBjb25zdCBxID0gaSAqIDQsIHAgPSBpICogMztcbiAgICAgIGlmIChmbGFncyAmIFNFUV9ERUxUQSkge1xuICAgICAgICBjb25zdCBjdXIgPSBhLnF1YXQuc3ViYXJyYXkocSwgcSArIDQpLCBhZGQgPSBxdWF0U2NhbGUoYi5xdWF0LnN1YmFycmF5KHEsIHEgKyA0KSwgdyk7XG4gICAgICAgIGEucXVhdC5zZXQoZmxhZ3MgJiBTRVFfUE9TVCA/IHF1YXRNdWwoY3VyLCBhZGQpIDogcXVhdE11bChhZGQsIGN1ciksIHEpO1xuICAgICAgICBxdWF0Tm9ybWFsaXplKGEucXVhdCwgcSk7XG4gICAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSBhLnBvc1twICsga10hICs9IGIucG9zW3AgKyBrXSEgKiB3O1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgcXVhdFNsZXJwKGEucXVhdCwgcSwgYi5xdWF0LCBxLCBNYXRoLm1pbigxLCB3KSwgYS5xdWF0LCBxKTtcbiAgICAgICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIGEucG9zW3AgKyBrXSA9IGEucG9zW3AgKyBrXSEgKiAoMSAtIHcpICsgYi5wb3NbcCArIGtdISAqIHc7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB0b01vZGVsU3BhY2UocG9zZTogUG9zZSk6IHZvaWQge1xuICAgIGNvbnN0IGxvY2FsID0gbmV3IEZsb2F0NjRBcnJheSgxMiksIG91dCA9IHRoaXMuYm9uZVRvTW9kZWw7XG4gICAgZm9yIChjb25zdCBiIG9mIHRoaXMubW9kZWwuYm9uZXMpIHtcbiAgICAgIGNvbnN0IGkgPSBiLmluZGV4O1xuICAgICAgaWYgKGIucHJvY1R5cGUgPT09IFBST0NfQVhJU0lOVEVSUCAmJiBiLnByb2NPZmZzZXQpIGF4aXNJbnRlcnAodGhpcy5tb2RlbC5tZGwsIGksIG91dCwgbG9jYWwpO1xuICAgICAgZWxzZSBpZiAoYi5wcm9jVHlwZSA9PT0gUFJPQ19RVUFUSU5URVJQICYmIGIucHJvY09mZnNldCkgcXVhdEludGVycCh0aGlzLm1vZGVsLm1kbCwgaSwgb3V0LCBsb2NhbCk7XG4gICAgICBlbHNlIHF1YXRQb3NUb01hdChwb3NlLnF1YXQsIGkgKiA0LCBwb3NlLnBvcywgaSAqIDMsIGxvY2FsLCAwKTtcbiAgICAgIGlmIChiLnBhcmVudCA8IDApIG91dC5zZXQobG9jYWwsIGkgKiAxMik7XG4gICAgICBlbHNlIGNvbmNhdChvdXQsIGIucGFyZW50ICogMTIsIGxvY2FsLCAwLCBvdXQsIGkgKiAxMik7XG4gICAgfVxuICB9XG59XG5cbi8qKiBPcyBkJ2FwcG9pbnQgb3JpZW50XHUwMEU5cyBzZWxvbiBsJ2F4ZSBkJ3VuIG9zIGRlIGNvbnRyXHUwMEY0bGUgKERvQXhpc0ludGVycEJvbmUpLiAqL1xuZnVuY3Rpb24gYXhpc0ludGVycChtZGw6IE1kbEZpbGUsIGluZGV4OiBudW1iZXIsIHdvcmxkOiBGbG9hdDY0QXJyYXksIG91dDogRmxvYXQ2NEFycmF5KTogdm9pZCB7XG4gIGNvbnN0IHIgPSBtZGwucmVhZGVyLCBvID0gbWRsLmJvbmVzW2luZGV4XSEucHJvY09mZnNldCwgY29udHJvbCA9IHIuaTMyKG8pLCBheGlzID0gci5pMzIobyArIDQpLCBwYXJlbnQgPSBtZGwuYm9uZXNbY29udHJvbF0/LnBhcmVudCA/PyAtMTtcbiAgY29uc3QgYyA9IFswLCAxLCAyXS5tYXAoKGspID0+IHdvcmxkW2NvbnRyb2wgKiAxMiArIGsgKiA0ICsgYXhpc10hKTtcbiAgY29uc3QgZGlyID0gcGFyZW50IDwgMCA/IGMgOiBbMCwgMSwgMl0ubWFwKChrKSA9PiBjWzBdISAqIHdvcmxkW3BhcmVudCAqIDEyICsga10hICsgY1sxXSEgKiB3b3JsZFtwYXJlbnQgKiAxMiArIDQgKyBrXSEgKyBjWzJdISAqIHdvcmxkW3BhcmVudCAqIDEyICsgOCArIGtdISk7XG4gIGNvbnN0IHBpY2sgPSBkaXIubWFwKCh2LCBrKSA9PiAodiA+PSAwID8gayAqIDIgOiBrICogMiArIDEpKSwgdyA9IGRpci5tYXAoTWF0aC5hYnMpIGFzIFtudW1iZXIsIG51bWJlciwgbnVtYmVyXTtcbiAgY29uc3QgcG9zID0gcGljay5tYXAoKGspID0+IHIudmVjMyhvICsgOCArIGsgKiAxMikpLCBxdWF0ID0gcGljay5tYXAoKGspID0+IHIucXVhdChvICsgODAgKyBrICogMTYpKTtcbiAgY29uc3QgcSA9IG5ldyBGbG9hdDY0QXJyYXkoNCksIHAgPSBuZXcgRmxvYXQ2NEFycmF5KDMpO1xuICBpZiAod1swXSArIHdbMV0gPiAwKSB7XG4gICAgY29uc3QgdCA9IDEgLyAod1swXSArIHdbMV0gKyB3WzJdKTtcbiAgICBxdWF0U2xlcnAocXVhdFsxXSEsIDAsIHF1YXRbMF0hLCAwLCB3WzBdIC8gKHdbMF0gKyB3WzFdKSwgcSwgMCk7XG4gICAgcXVhdFNsZXJwKHEsIDAsIHF1YXRbMl0hLCAwLCB3WzJdICogdCwgcSwgMCk7XG4gICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHBba10gPSAocG9zWzBdIVtrXSEgKiB3WzBdICsgcG9zWzFdIVtrXSEgKiB3WzFdICsgcG9zWzJdIVtrXSEgKiB3WzJdKSAqIHQ7XG4gIH0gZWxzZSB7IHEuc2V0KHF1YXRbMl0hKTsgcC5zZXQocG9zWzJdISk7IH1cbiAgcXVhdFBvc1RvTWF0KHEsIDAsIHAsIDAsIG91dCwgMCk7XG59XG5cbi8qKiBPcyBkJ2FwcG9pbnQgZFx1MDBFOWNsZW5jaFx1MDBFOXMgcGFyIGxhIHJvdGF0aW9uIGQndW4gb3MgZGUgY29udHJcdTAwRjRsZSAoRG9RdWF0SW50ZXJwQm9uZSkuICovXG5mdW5jdGlvbiBxdWF0SW50ZXJwKG1kbDogTWRsRmlsZSwgaW5kZXg6IG51bWJlciwgd29ybGQ6IEZsb2F0NjRBcnJheSwgb3V0OiBGbG9hdDY0QXJyYXkpOiB2b2lkIHtcbiAgY29uc3QgciA9IG1kbC5yZWFkZXIsIG8gPSBtZGwuYm9uZXNbaW5kZXhdIS5wcm9jT2Zmc2V0LCBjb250cm9sID0gci5pMzIobyksIG4gPSBNYXRoLm1pbigzMiwgci5pMzIobyArIDQpKSwgYXQgPSBvICsgci5pMzIobyArIDgpO1xuICBjb25zdCBwYXJlbnQgPSBtZGwuYm9uZXNbY29udHJvbF0/LnBhcmVudCA/PyAtMSwgbG9jYWwgPSBuZXcgRmxvYXQ2NEFycmF5KDEyKTtcbiAgaWYgKHBhcmVudCA+PSAwKSB7IGludmVydFJpZ2lkKHdvcmxkLCBwYXJlbnQgKiAxMiwgbG9jYWwsIDApOyBjb25jYXQobG9jYWwuc2xpY2UoKSwgMCwgd29ybGQsIGNvbnRyb2wgKiAxMiwgbG9jYWwsIDApOyB9XG4gIGVsc2UgbG9jYWwuc2V0KHdvcmxkLnN1YmFycmF5KGNvbnRyb2wgKiAxMiwgY29udHJvbCAqIDEyICsgMTIpKTtcbiAgY29uc3Qgc3JjID0gbWF0VG9RdWF0KGxvY2FsLCAwKTtcbiAgY29uc3QgdHJpZ2dlcnMgPSBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBpKSA9PiB7XG4gICAgY29uc3QgdCA9IGF0ICsgaSAqIDQ4LCB0cmlnZ2VyID0gci5xdWF0KHQgKyA0KTtcbiAgICBjb25zdCBkb3QgPSBNYXRoLm1pbigxLCBNYXRoLmFicyh0cmlnZ2VyLnJlZHVjZSgoc3VtLCB2LCBrKSA9PiBzdW0gKyB2ICogc3JjW2tdISwgMCkpKTtcbiAgICByZXR1cm4geyB3ZWlnaHQ6IE1hdGgubWF4KDAsIDEgLSAyICogTWF0aC5hY29zKGRvdCkgKiByLmYzMih0KSksIHBvczogci52ZWMzKHQgKyAyMCksIHF1YXQ6IHIucXVhdCh0ICsgMzIpIH07XG4gIH0pO1xuICBjb25zdCB0b3RhbCA9IHRyaWdnZXJzLnJlZHVjZSgocywgdCkgPT4gcyArIHQud2VpZ2h0LCAwKTtcbiAgY29uc3QgcSA9IG5ldyBGbG9hdDY0QXJyYXkoNCksIHAgPSBuZXcgRmxvYXQ2NEFycmF5KDMpO1xuICBpZiAodG90YWwgPD0gMC4wMDEgJiYgdHJpZ2dlcnNbMF0pIHsgcS5zZXQodHJpZ2dlcnNbMF0ucXVhdCk7IHAuc2V0KHRyaWdnZXJzWzBdLnBvcyk7IH1cbiAgZWxzZSBmb3IgKGNvbnN0IHQgb2YgdHJpZ2dlcnMpIHtcbiAgICBpZiAoIXQud2VpZ2h0KSBjb250aW51ZTtcbiAgICBjb25zdCBzID0gdC53ZWlnaHQgLyB0b3RhbDtcbiAgICBxdWF0QWxpZ24odC5xdWF0LCAwLCBxLCAwKTtcbiAgICBmb3IgKGxldCBrID0gMDsgayA8IDQ7IGsrKykgcVtrXSEgKz0gcyAqIHQucXVhdFtrXSE7XG4gICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHBba10hICs9IHMgKiB0LnBvc1trXSE7XG4gIH1cbiAgcXVhdE5vcm1hbGl6ZShxLCAwKTtcbiAgcXVhdFBvc1RvTWF0KHEsIDAsIHAsIDAsIG91dCwgMCk7XG59XG4iLCAiLyoqXG4gKiBMZWN0dXJlIGRlIGwnZW4tdFx1MDBFQXRlIGV0IGRlcyB0YWJsZXMgZCd1biBmaWNoaWVyIC5tZGwgKFN0dWRpb01ETCwgXHUwMEFCIElEU1QgXHUwMEJCKS5cbiAqIERcdTAwRTljYWxhZ2VzIGlzc3VzIGRlIHB1YmxpYy9zdHVkaW8uaCAoU291cmNlIFNESyAyMDEzKS5cbiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyLCB0eXBlIFF1YXQsIHR5cGUgVmVjMyB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBjb25zdCBNSU5fVkVSU0lPTiA9IDQ0O1xuZXhwb3J0IGNvbnN0IE1BWF9WRVJTSU9OID0gNDk7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQm9uZSB7XG4gIGluZGV4OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgcGFyZW50OiBudW1iZXI7XG4gIHBvczogVmVjMzsgcXVhdDogUXVhdDsgcm90OiBWZWMzOyBwb3NTY2FsZTogVmVjMzsgcm90U2NhbGU6IFZlYzM7XG4gIHBvc2VUb0JvbmU6IG51bWJlcltdOyBhbGlnbm1lbnQ6IFF1YXQ7XG4gIGZsYWdzOiBudW1iZXI7IHByb2NUeXBlOiBudW1iZXI7IHByb2NPZmZzZXQ6IG51bWJlcjtcbiAgcGh5c2ljc0JvbmU6IG51bWJlcjsgc3VyZmFjZVByb3A6IHN0cmluZztcbn1cbmV4cG9ydCBpbnRlcmZhY2UgTWRsVGV4dHVyZSB7IG5hbWU6IHN0cmluZzsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxNZXNoIHtcbiAgbWF0ZXJpYWw6IG51bWJlcjsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4T2Zmc2V0OiBudW1iZXI7IG51bUZsZXhlczogbnVtYmVyO1xuICAvKiogMSA9IGdsb2JlIG9jdWxhaXJlIDsgYG1hdGVyaWFsUGFyYW1gIGRcdTAwRTlzaWduZSBhbG9ycyBsJ1x1MDE1M2lsLiAqL1xuICBtYXRlcmlhbFR5cGU6IG51bWJlcjsgbWF0ZXJpYWxQYXJhbTogbnVtYmVyOyBjZW50ZXI6IFZlYzM7XG59XG5leHBvcnQgaW50ZXJmYWNlIEV5ZWJhbGwgeyBib25lOiBudW1iZXI7IG9yaWdpbjogVmVjMzsgcmFkaXVzOiBudW1iZXI7IHVwOiBWZWMzOyBmb3J3YXJkOiBWZWMzOyBpcmlzU2NhbGU6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxTdWJNb2RlbCB7IG5hbWU6IHN0cmluZzsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4U3RhcnQ6IG51bWJlcjsgdGFuZ2VudFN0YXJ0OiBudW1iZXI7IG1lc2hlczogTWRsTWVzaFtdOyBleWViYWxsczogRXllYmFsbFtdOyB9XG5leHBvcnQgaW50ZXJmYWNlIEJvZHlQYXJ0IHsgbmFtZTogc3RyaW5nOyBiYXNlOiBudW1iZXI7IG1vZGVsczogTWRsU3ViTW9kZWxbXTsgfVxuZXhwb3J0IGludGVyZmFjZSBIaXRib3ggeyBib25lOiBudW1iZXI7IGdyb3VwOiBudW1iZXI7IG1pbjogVmVjMzsgbWF4OiBWZWMzOyBuYW1lOiBzdHJpbmc7IH1cbmV4cG9ydCBpbnRlcmZhY2UgSGl0Ym94U2V0IHsgbmFtZTogc3RyaW5nOyBib3hlczogSGl0Ym94W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgQXR0YWNobWVudCB7IG5hbWU6IHN0cmluZzsgYm9uZTogbnVtYmVyOyBsb2NhbDogbnVtYmVyW107IH1cbmV4cG9ydCBpbnRlcmZhY2UgUG9zZVBhcmFtZXRlciB7IG5hbWU6IHN0cmluZzsgc3RhcnQ6IG51bWJlcjsgZW5kOiBudW1iZXI7IGxvb3A6IG51bWJlcjsgfVxuXG5leHBvcnQgaW50ZXJmYWNlIEFuaW1EZXNjIHtcbiAgb2Zmc2V0OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgZnBzOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IG51bUZyYW1lczogbnVtYmVyO1xuICBhbmltQmxvY2s6IG51bWJlcjsgYW5pbUluZGV4OiBudW1iZXI7IHNlY3Rpb25JbmRleDogbnVtYmVyOyBzZWN0aW9uRnJhbWVzOiBudW1iZXI7XG4gIG51bUxvY2FsSGllcmFyY2h5OiBudW1iZXI7IGRpc2FibGVkOiBib29sZWFuO1xufVxuZXhwb3J0IGludGVyZmFjZSBBdXRvTGF5ZXIgeyBzZXF1ZW5jZTogbnVtYmVyOyBwb3NlOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IHN0YXJ0OiBudW1iZXI7IHBlYWs6IG51bWJlcjsgdGFpbDogbnVtYmVyOyBlbmQ6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBTZXFFdmVudCB7IGN5Y2xlOiBudW1iZXI7IGV2ZW50OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgb3B0aW9uczogc3RyaW5nOyB9XG5leHBvcnQgaW50ZXJmYWNlIFNlcXVlbmNlRGVzYyB7XG4gIG5hbWU6IHN0cmluZzsgYWN0aXZpdHk6IHN0cmluZzsgZmxhZ3M6IG51bWJlcjsgZXZlbnRzOiBTZXFFdmVudFtdO1xuICBncm91cFNpemU6IFtudW1iZXIsIG51bWJlcl07IGJsZW5kczogbnVtYmVyW107XG4gIHBhcmFtSW5kZXg6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtU3RhcnQ6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtRW5kOiBbbnVtYmVyLCBudW1iZXJdO1xuICBjeWNsZVBvc2VJbmRleDogbnVtYmVyOyBmYWRlSW46IG51bWJlcjsgZmFkZU91dDogbnVtYmVyO1xuICB3ZWlnaHRzOiBudW1iZXJbXTsgcG9zZUtleXM6IG51bWJlcltdIHwgbnVsbDsgYXV0b0xheWVyczogQXV0b0xheWVyW107IG51bUlrUnVsZXM6IG51bWJlcjsgbnVtSWtMb2NrczogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIE1kbEZpbGUge1xuICByZWFkZXI6IEJpbmFyeVJlYWRlcjtcbiAgdmVyc2lvbjogbnVtYmVyOyBjaGVja3N1bTogbnVtYmVyOyBuYW1lOiBzdHJpbmc7IGxlbmd0aDogbnVtYmVyO1xuICBleWVQb3NpdGlvbjogVmVjMzsgaHVsbE1pbjogVmVjMzsgaHVsbE1heDogVmVjMzsgdmlld01pbjogVmVjMzsgdmlld01heDogVmVjMztcbiAgZmxhZ3M6IG51bWJlcjsgbWFzczogbnVtYmVyOyBjb250ZW50czogbnVtYmVyOyBzdXJmYWNlUHJvcDogc3RyaW5nOyBrZXlWYWx1ZXM6IHN0cmluZztcbiAgYm9uZXM6IEJvbmVbXTsgaGl0Ym94U2V0czogSGl0Ym94U2V0W107IGF0dGFjaG1lbnRzOiBBdHRhY2htZW50W107XG4gIGFuaW1hdGlvbnM6IEFuaW1EZXNjW107IHNlcXVlbmNlczogU2VxdWVuY2VEZXNjW107IHBvc2VQYXJhbWV0ZXJzOiBQb3NlUGFyYW1ldGVyW107XG4gIHRleHR1cmVzOiBNZGxUZXh0dXJlW107IHRleHR1cmVEaXJzOiBzdHJpbmdbXTsgc2tpbnM6IG51bWJlcltdW107XG4gIGJvZHlQYXJ0czogQm9keVBhcnRbXTsgaW5jbHVkZU1vZGVsczogc3RyaW5nW107XG4gIGFuaW1CbG9ja05hbWU6IHN0cmluZzsgYW5pbUJsb2NrczogeyBzdGFydDogbnVtYmVyOyBlbmQ6IG51bWJlciB9W107XG4gIG51bUZsZXhDb250cm9sbGVyczogbnVtYmVyOyBudW1GbGV4RGVzY3M6IG51bWJlcjsgbnVtSWtDaGFpbnM6IG51bWJlcjsgbnVtQm9uZUNvbnRyb2xsZXJzOiBudW1iZXI7XG59XG5cbmV4cG9ydCBjb25zdCBIRFJfU1RBVElDX1BST1AgPSAweDEwO1xuXG5jb25zdCBnYW1lUGF0aCA9IChzOiBzdHJpbmcpOiBzdHJpbmcgPT4gcy5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmZ1bmN0aW9uIHJhbmdlPFQ+KG46IG51bWJlciwgZjogKGk6IG51bWJlcikgPT4gVCk6IFRbXSB7XG4gIHJldHVybiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBpKSA9PiBmKGkpKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlTWRsKGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogTWRsRmlsZSB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDggfHwgci5jc3RyKDAsIDQpICE9PSAnSURTVCcpIHtcbiAgICBjb25zdCBtYWdpYyA9IHIubGVuZ3RoID49IDQgPyByLmNzdHIoMCwgNCkgOiAnJztcbiAgICBpZiAobWFnaWMgPT09ICdJRFNRJyB8fCBtYWdpYyA9PT0gJ0lEUE8nKSB7XG4gICAgICB0aHJvdyBuZXcgTW9kZWxFcnJvcignTW9kXHUwMEU4bGUgZFx1MjAxOXVuIGF1dHJlIG1vdGV1cicsIGAke2xhYmVsfSBlc3QgdW4gbW9kXHUwMEU4bGUgZFx1MjAxOXVuIGFuY2llbiBtb3RldXIgKEdvbGRTcmMgb3UgUXVha2UpLCBwYXMgZHUgbW90ZXVyIFNvdXJjZS5gLCAnQ2hvaXNpc3NleiB1biBtb2RcdTAwRThsZSBwcm92ZW5hbnQgZGUgQ291bnRlci1TdHJpa2U6IFNvdXJjZS4nKTtcbiAgICB9XG4gICAgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0NlIGZpY2hpZXIgblx1MjAxOWVzdCBwYXMgdW4gbW9kXHUwMEU4bGUgU291cmNlJywgYCR7bGFiZWx9IHBvcnRlIGxcdTIwMTlleHRlbnNpb24gLm1kbCBtYWlzIHNvbiBjb250ZW51IG5cdTIwMTllc3QgcGFzIHVuIG1vZFx1MDBFOGxlIDNEIGR1IG1vdGV1ciBTb3VyY2UuYCwgJ1ZcdTAwRTlyaWZpZXogcXVlIGxlIGZpY2hpZXIgYSBcdTAwRTl0XHUwMEU5IHRcdTAwRTlsXHUwMEU5Y2hhcmdcdTAwRTkgY29ycmVjdGVtZW50LicpO1xuICB9XG4gIGNvbnN0IHZlcnNpb24gPSByLmkzMig0KTtcbiAgaWYgKHZlcnNpb24gPCBNSU5fVkVSU0lPTiB8fCB2ZXJzaW9uID4gTUFYX1ZFUlNJT04pIHtcbiAgICBjb25zdCBmcm9tID0gdmVyc2lvbiA9PT0gMTAgPyAnQ291bnRlci1TdHJpa2UgMS42IC8gSGFsZi1MaWZlIChHb2xkU3JjKScgOiB2ZXJzaW9uID4gTUFYX1ZFUlNJT04gPyAndW4gamV1IHBsdXMgclx1MDBFOWNlbnQgcXVlIENvdW50ZXItU3RyaWtlOiBTb3VyY2UnIDogJ3VuZSB2ZXJzaW9uIHByXHUwMEU5bGltaW5haXJlIGR1IG1vdGV1ciBTb3VyY2UnO1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdWZXJzaW9uIGRlIG1vZFx1MDBFOGxlIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHt2ZXJzaW9ufSBkdSBmb3JtYXQgTURMLCBxdWkgY29ycmVzcG9uZCBcdTAwRTAgJHtmcm9tfS5gLCBgQ2UgbG9naWNpZWwgbGl0IGxlcyB2ZXJzaW9ucyAke01JTl9WRVJTSU9OfSBcdTAwRTAgJHtNQVhfVkVSU0lPTn0sIHV0aWxpc1x1MDBFOWVzIHBhciBDb3VudGVyLVN0cmlrZTogU291cmNlLmApO1xuICB9XG4gIHIubmVlZCgwLCA0MDgpO1xuICBjb25zdCBwYWlyID0gKG86IG51bWJlcik6IFtudW1iZXIsIG51bWJlcl0gPT4gW3IuaTMyKG8pLCByLmkzMihvICsgNCldO1xuICBjb25zdCBsaXN0ID0gPFQ+KG86IG51bWJlciwgc3RyaWRlOiBudW1iZXIsIGY6IChhdDogbnVtYmVyLCBpOiBudW1iZXIpID0+IFQpOiBUW10gPT4ge1xuICAgIGNvbnN0IFtuLCBhdF0gPSBwYWlyKG8pO1xuICAgIHIudGFibGUoYXQsIG4sIHN0cmlkZSk7XG4gICAgcmV0dXJuIHJhbmdlKG4sIChpKSA9PiBmKGF0ICsgaSAqIHN0cmlkZSwgaSkpO1xuICB9O1xuXG4gIGNvbnN0IGJvbmVzID0gbGlzdCgxNTYsIDIxNiwgKG8sIGluZGV4KTogQm9uZSA9PiAoe1xuICAgIGluZGV4LCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgcGFyZW50OiByLmkzMihvICsgNCksXG4gICAgcG9zOiByLnZlYzMobyArIDMyKSwgcXVhdDogci5xdWF0KG8gKyA0NCksIHJvdDogci52ZWMzKG8gKyA2MCksXG4gICAgcG9zU2NhbGU6IHIudmVjMyhvICsgNzIpLCByb3RTY2FsZTogci52ZWMzKG8gKyA4NCksXG4gICAgcG9zZVRvQm9uZTogci5mbG9hdHMobyArIDk2LCAxMiksIGFsaWdubWVudDogci5xdWF0KG8gKyAxNDQpLFxuICAgIGZsYWdzOiByLmkzMihvICsgMTYwKSwgcHJvY1R5cGU6IHIuaTMyKG8gKyAxNjQpLFxuICAgIHByb2NPZmZzZXQ6IHIuaTMyKG8gKyAxNjgpID8gbyArIHIuaTMyKG8gKyAxNjgpIDogMCxcbiAgICBwaHlzaWNzQm9uZTogci5pMzIobyArIDE3MiksIHN1cmZhY2VQcm9wOiByLmkzMihvICsgMTc2KSA/IHIuY3N0cihvICsgci5pMzIobyArIDE3NikpIDogJycsXG4gIH0pKTtcbiAgZm9yIChjb25zdCBiIG9mIGJvbmVzKSB7XG4gICAgaWYgKGIucGFyZW50ID49IGIuaW5kZXgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdTcXVlbGV0dGUgaW52YWxpZGUnLCBgTFx1MjAxOW9zIFx1MDBBQlx1MDBBMCR7Yi5uYW1lfVx1MDBBMFx1MDBCQiBkZSAke2xhYmVsfSBlc3QgcmF0dGFjaFx1MDBFOSBcdTAwRTAgdW4gb3MgcGxhY1x1MDBFOSBhcHJcdTAwRThzIGx1aS5gLCAnTGUgZmljaGllciBlc3QgcHJvYmFibGVtZW50IGVuZG9tbWFnXHUwMEU5LicpO1xuICB9XG5cbiAgY29uc3QgaGl0Ym94U2V0cyA9IGxpc3QoMTcyLCAxMiwgKG8pOiBIaXRib3hTZXQgPT4ge1xuICAgIGNvbnN0IGF0ID0gbyArIHIuaTMyKG8gKyA4KSwgbiA9IHIuaTMyKG8gKyA0KTtcbiAgICByLnRhYmxlKGF0LCBuLCA2OCk7XG4gICAgcmV0dXJuIHtcbiAgICAgIG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLFxuICAgICAgYm94ZXM6IHJhbmdlKG4sIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGggPSBhdCArIGkgKiA2OCwgbmFtZUF0ID0gci5pMzIoaCArIDMyKTtcbiAgICAgICAgcmV0dXJuIHsgYm9uZTogci5pMzIoaCksIGdyb3VwOiByLmkzMihoICsgNCksIG1pbjogci52ZWMzKGggKyA4KSwgbWF4OiByLnZlYzMoaCArIDIwKSwgbmFtZTogbmFtZUF0ID8gci5jc3RyKGggKyBuYW1lQXQpIDogJycgfTtcbiAgICAgIH0pLFxuICAgIH07XG4gIH0pO1xuXG4gIGNvbnN0IGFuaW1hdGlvbnMgPSBsaXN0KDE4MCwgMTAwLCAobyk6IEFuaW1EZXNjID0+ICh7XG4gICAgb2Zmc2V0OiBvLCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGZwczogci5mMzIobyArIDgpLCBmbGFnczogci5pMzIobyArIDEyKSwgbnVtRnJhbWVzOiByLmkzMihvICsgMTYpLFxuICAgIGFuaW1CbG9jazogci5pMzIobyArIDUyKSwgYW5pbUluZGV4OiByLmkzMihvICsgNTYpLCBudW1Mb2NhbEhpZXJhcmNoeTogci5pMzIobyArIDcyKSxcbiAgICBzZWN0aW9uSW5kZXg6IHIuaTMyKG8gKyA4MCksIHNlY3Rpb25GcmFtZXM6IHIuaTMyKG8gKyA4NCksXG4gICAgLy8gTGVzIHNlY3Rpb25zIGRlIGxhIHZlcnNpb24gNDUgc29udCBpbmNvbXBhdGlibGVzIDogbGUgbW90ZXVyIGxlcyBkXHUwMEU5c2FjdGl2ZSBhdXNzaS5cbiAgICBkaXNhYmxlZDogdmVyc2lvbiA8IDQ2ICYmIHIuaTMyKG8gKyA4NCkgIT09IDAsXG4gIH0pKTtcblxuICBjb25zdCBzZXF1ZW5jZXMgPSBsaXN0KDE4OCwgMjEyLCAobyk6IFNlcXVlbmNlRGVzYyA9PiB7XG4gICAgY29uc3QgZ3JvdXBTaXplID0gcGFpcihvICsgNjgpO1xuICAgIGNvbnN0IG5CbGVuZHMgPSBNYXRoLm1heCgxLCBncm91cFNpemVbMF0pICogTWF0aC5tYXgoMSwgZ3JvdXBTaXplWzFdKTtcbiAgICBjb25zdCBibGVuZEF0ID0gbyArIHIuaTMyKG8gKyA2MCksIHdlaWdodEF0ID0gbyArIHIuaTMyKG8gKyAxNTYpLCBrZXlBdCA9IHIuaTMyKG8gKyAxNjApO1xuICAgIHIudGFibGUoYmxlbmRBdCwgbkJsZW5kcywgMik7XG4gICAgY29uc3QgZXZBdCA9IG8gKyByLmkzMihvICsgMjgpLCBsYXllckF0ID0gbyArIHIuaTMyKG8gKyAxNTIpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGFjdGl2aXR5OiByLmNzdHIobyArIHIuaTMyKG8gKyA4KSksIGZsYWdzOiByLmkzMihvICsgMTIpLFxuICAgICAgZXZlbnRzOiByYW5nZShyLnRhYmxlKGV2QXQsIHIuaTMyKG8gKyAyNCksIDgwKSwgKGkpID0+IHtcbiAgICAgICAgY29uc3QgZSA9IGV2QXQgKyBpICogODAsIG4gPSByLmkzMihlICsgNzYpO1xuICAgICAgICByZXR1cm4geyBjeWNsZTogci5mMzIoZSksIGV2ZW50OiByLmkzMihlICsgNCksIG9wdGlvbnM6IHIuY3N0cihlICsgMTIsIDY0KSwgbmFtZTogbiA/IHIuY3N0cihlICsgbikgOiAnJyB9O1xuICAgICAgfSksXG4gICAgICBncm91cFNpemUsIGJsZW5kczogcmFuZ2UobkJsZW5kcywgKGkpID0+IHIuaTE2KGJsZW5kQXQgKyBpICogMikpLFxuICAgICAgcGFyYW1JbmRleDogcGFpcihvICsgNzYpLFxuICAgICAgcGFyYW1TdGFydDogci5mbG9hdHMobyArIDg0LCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLCBwYXJhbUVuZDogci5mbG9hdHMobyArIDkyLCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLFxuICAgICAgZmFkZUluOiByLmYzMihvICsgMTA0KSwgZmFkZU91dDogci5mMzIobyArIDEwOCksXG4gICAgICBhdXRvTGF5ZXJzOiByYW5nZShyLnRhYmxlKGxheWVyQXQsIHIuaTMyKG8gKyAxNDgpLCAyNCksIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGwgPSBsYXllckF0ICsgaSAqIDI0O1xuICAgICAgICByZXR1cm4geyBzZXF1ZW5jZTogci5pMTYobCksIHBvc2U6IHIuaTE2KGwgKyAyKSwgZmxhZ3M6IHIuaTMyKGwgKyA0KSwgc3RhcnQ6IHIuZjMyKGwgKyA4KSwgcGVhazogci5mMzIobCArIDEyKSwgdGFpbDogci5mMzIobCArIDE2KSwgZW5kOiByLmYzMihsICsgMjApIH07XG4gICAgICB9KSxcbiAgICAgIHdlaWdodHM6IGJvbmVzLmxlbmd0aCA/IHIuZmxvYXRzKHdlaWdodEF0LCBib25lcy5sZW5ndGgpIDogW10sXG4gICAgICBwb3NlS2V5czoga2V5QXQgPyByLmZsb2F0cyhvICsga2V5QXQsIGdyb3VwU2l6ZVswXSArIGdyb3VwU2l6ZVsxXSkgOiBudWxsLFxuICAgICAgY3ljbGVQb3NlSW5kZXg6IHIuaTMyKG8gKyAxODApLCBudW1Ja1J1bGVzOiByLmkzMihvICsgMTQ0KSwgbnVtSWtMb2Nrczogci5pMzIobyArIDE2NCksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgdGV4dHVyZXMgPSBsaXN0KDIwNCwgNjQsIChvKTogTWRsVGV4dHVyZSA9PiAoeyBuYW1lOiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8pKSkgfSkpO1xuICBjb25zdCB0ZXh0dXJlRGlycyA9IGxpc3QoMjEyLCA0LCAobykgPT4gZ2FtZVBhdGgoci5jc3RyKHIuaTMyKG8pKSkpO1xuXG4gIGNvbnN0IG51bVJlZiA9IHIuaTMyKDIyMCksIG51bUZhbSA9IHIuaTMyKDIyNCksIHNraW5BdCA9IHIuaTMyKDIyOCk7XG4gIHIudGFibGUoc2tpbkF0LCBudW1SZWYgKiBudW1GYW0sIDIpO1xuICBjb25zdCBza2lucyA9IHJhbmdlKG51bUZhbSwgKGYpID0+IHJhbmdlKG51bVJlZiwgKGkpID0+IHIuaTE2KHNraW5BdCArIChmICogbnVtUmVmICsgaSkgKiAyKSkpO1xuXG4gIGNvbnN0IGJvZHlQYXJ0cyA9IGxpc3QoMjMyLCAxNiwgKG8pOiBCb2R5UGFydCA9PiB7XG4gICAgY29uc3QgbiA9IHIuaTMyKG8gKyA0KSwgYXQgPSBvICsgci5pMzIobyArIDEyKTtcbiAgICByLnRhYmxlKGF0LCBuLCAxNDgpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYmFzZTogci5pMzIobyArIDgpLFxuICAgICAgbW9kZWxzOiByYW5nZShuLCAoaSkgPT4ge1xuICAgICAgICBjb25zdCBtID0gYXQgKyBpICogMTQ4LCBtZXNoQXQgPSBtICsgci5pMzIobSArIDc2KSwgbm0gPSByLmkzMihtICsgNzIpO1xuICAgICAgICByLnRhYmxlKG1lc2hBdCwgbm0sIDExNik7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgbmFtZTogci5jc3RyKG0sIDY0KSwgbnVtVmVydGljZXM6IHIuaTMyKG0gKyA4MCksIHZlcnRleFN0YXJ0OiByLmkzMihtICsgODQpIC8gNDgsIHRhbmdlbnRTdGFydDogci5pMzIobSArIDg4KSAvIDE2LFxuICAgICAgICAgIGV5ZWJhbGxzOiByYW5nZShyLnRhYmxlKG0gKyByLmkzMihtICsgMTA0KSwgci5pMzIobSArIDEwMCksIDE3MiksIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBlID0gbSArIHIuaTMyKG0gKyAxMDQpICsgayAqIDE3MjtcbiAgICAgICAgICAgIHJldHVybiB7IGJvbmU6IHIuaTMyKGUgKyA0KSwgb3JpZ2luOiByLnZlYzMoZSArIDgpLCByYWRpdXM6IHIuZjMyKGUgKyAyNCksIHVwOiByLnZlYzMoZSArIDI4KSwgZm9yd2FyZDogci52ZWMzKGUgKyA0MCksIGlyaXNTY2FsZTogci5mMzIoZSArIDYwKSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICAgIG1lc2hlczogcmFuZ2Uobm0sIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBoID0gbWVzaEF0ICsgayAqIDExNjtcbiAgICAgICAgICAgIHJldHVybiB7IG1hdGVyaWFsOiByLmkzMihoKSwgbnVtVmVydGljZXM6IHIuaTMyKGggKyA4KSwgdmVydGV4T2Zmc2V0OiByLmkzMihoICsgMTIpLCBudW1GbGV4ZXM6IHIuaTMyKGggKyAxNiksIG1hdGVyaWFsVHlwZTogci5pMzIoaCArIDI0KSwgbWF0ZXJpYWxQYXJhbTogci5pMzIoaCArIDI4KSwgY2VudGVyOiByLnZlYzMoaCArIDM2KSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICB9O1xuICAgICAgfSksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgYXR0YWNobWVudHMgPSBsaXN0KDI0MCwgOTIsIChvKTogQXR0YWNobWVudCA9PiAoeyBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYm9uZTogci5pMzIobyArIDgpLCBsb2NhbDogci5mbG9hdHMobyArIDEyLCAxMikgfSkpO1xuICBjb25zdCBwb3NlUGFyYW1ldGVycyA9IGxpc3QoMzAwLCAyMCwgKG8pOiBQb3NlUGFyYW1ldGVyID0+ICh7IG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLCBzdGFydDogci5mMzIobyArIDgpLCBlbmQ6IHIuZjMyKG8gKyAxMiksIGxvb3A6IHIuZjMyKG8gKyAxNikgfSkpO1xuICBjb25zdCBpbmNsdWRlTW9kZWxzID0gbGlzdCgzMzYsIDgsIChvKSA9PiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8gKyA0KSkpKTtcbiAgY29uc3QgW251bUJsb2NrcywgYmxvY2tBdF0gPSBwYWlyKDM1Mik7XG4gIHIudGFibGUoYmxvY2tBdCwgbnVtQmxvY2tzLCA4KTtcbiAgY29uc3Qga3ZTaXplID0gci5pMzIoMzE2KTtcblxuICByZXR1cm4ge1xuICAgIHJlYWRlcjogciwgdmVyc2lvbiwgY2hlY2tzdW06IHIuaTMyKDgpID4+PiAwLCBuYW1lOiBnYW1lUGF0aChyLmNzdHIoMTIsIDY0KSksIGxlbmd0aDogci5pMzIoNzYpLFxuICAgIGV5ZVBvc2l0aW9uOiByLnZlYzMoODApLCBodWxsTWluOiByLnZlYzMoMTA0KSwgaHVsbE1heDogci52ZWMzKDExNiksIHZpZXdNaW46IHIudmVjMygxMjgpLCB2aWV3TWF4OiByLnZlYzMoMTQwKSxcbiAgICBmbGFnczogci5pMzIoMTUyKSwgbWFzczogci5mMzIoMzI4KSwgY29udGVudHM6IHIuaTMyKDMzMiksXG4gICAgc3VyZmFjZVByb3A6IHIuaTMyKDMwOCkgPyByLmNzdHIoci5pMzIoMzA4KSkgOiAnJyxcbiAgICBrZXlWYWx1ZXM6IGt2U2l6ZSA+IDAgPyByLmNzdHIoci5pMzIoMzEyKSwga3ZTaXplKSA6ICcnLFxuICAgIGJvbmVzLCBoaXRib3hTZXRzLCBhdHRhY2htZW50cywgYW5pbWF0aW9ucywgc2VxdWVuY2VzLCBwb3NlUGFyYW1ldGVycywgdGV4dHVyZXMsIHRleHR1cmVEaXJzLCBza2lucywgYm9keVBhcnRzLCBpbmNsdWRlTW9kZWxzLFxuICAgIGFuaW1CbG9ja05hbWU6IG51bUJsb2NrcyA+IDAgPyBnYW1lUGF0aChyLmNzdHIoci5pMzIoMzQ4KSkpIDogJycsXG4gICAgYW5pbUJsb2NrczogcmFuZ2UobnVtQmxvY2tzLCAoaSkgPT4gKHsgc3RhcnQ6IHIuaTMyKGJsb2NrQXQgKyBpICogOCksIGVuZDogci5pMzIoYmxvY2tBdCArIGkgKiA4ICsgNCkgfSkpLFxuICAgIG51bUJvbmVDb250cm9sbGVyczogci5pMzIoMTY0KSwgbnVtRmxleERlc2NzOiByLmkzMigyNjApLCBudW1GbGV4Q29udHJvbGxlcnM6IHIuaTMyKDI2OCksIG51bUlrQ2hhaW5zOiByLmkzMigyODQpLFxuICB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyBzb21tZXRzICgudnZkLCBcdTAwQUIgSURTViBcdTAwQkIpLCBhdmVjIHJlY29uc3RydWN0aW9uIHBhciBsYSB0YWJsZSBkZSBjb3JyZWN0aWZzIGRlIExPRC4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnZkRmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyOyBsb2RWZXJ0ZXhDb3VudHM6IG51bWJlcltdOyBjb3VudDogbnVtYmVyO1xuICBwb3NpdGlvbnM6IEZsb2F0MzJBcnJheTsgbm9ybWFsczogRmxvYXQzMkFycmF5OyB1dnM6IEZsb2F0MzJBcnJheTsgdGFuZ2VudHM6IEZsb2F0MzJBcnJheSB8IG51bGw7XG4gIGJvbmVJbmRpY2VzOiBVaW50OEFycmF5OyBib25lV2VpZ2h0czogRmxvYXQzMkFycmF5O1xuICAvKiogUG9zaXRpb24gZGUgY2hhcXVlIHNvbW1ldCBkYW5zIGxlIGZpY2hpZXIgKGF2YW50IGNvcnJlY3RpZnMpLCBwb3VyIHBvdXZvaXIgbGUgclx1MDBFOVx1MDBFOWNyaXJlLiAqL1xuICBzb3VyY2VJbmRleDogVWludDMyQXJyYXk7IHZlcnRleFN0YXJ0OiBudW1iZXI7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZVZ2ZChieXRlczogVWludDhBcnJheSwgbGFiZWw6IHN0cmluZyk6IFZ2ZEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICBpZiAoci5sZW5ndGggPCA2NCB8fCByLmNzdHIoMCwgNCkgIT09ICdJRFNWJykge1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGRlIHNvbW1ldHMgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuIGZpY2hpZXIgVlZEIHZhbGlkZS5gLCAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZHUgbW9kXHUwMEU4bGUgYXZlYyB0b3VzIHNlcyBmaWNoaWVycy4nKTtcbiAgfVxuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoNCk7XG4gIGlmICh2ZXJzaW9uICE9PSA0KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVkQgaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVkQgKHZlcnNpb24gYXR0ZW5kdWUgOiA0KS5gKTtcbiAgY29uc3QgbnVtTG9kcyA9IHIuaTMyKDEyKTtcbiAgY29uc3QgbG9kVmVydGV4Q291bnRzID0gci5pbnRzKDE2LCA4KS5zbGljZSgwLCBNYXRoLm1heCgxLCBudW1Mb2RzKSk7XG4gIGNvbnN0IG51bUZpeHVwcyA9IHIuaTMyKDQ4KSwgZml4dXBBdCA9IHIuaTMyKDUyKSwgdmVydGV4QXQgPSByLmkzMig1NiksIHRhbmdlbnRBdCA9IHIuaTMyKDYwKTtcblxuICAvLyBQbGFnZXMgc291cmNlIFx1MDBFMCByZWNvcGllciwgZGFucyBsJ29yZHJlIGF0dGVuZHUgcGFyIGxlIE1ETCBwb3VyIGxlIExPRCAwLlxuICBjb25zdCBydW5zOiBbbnVtYmVyLCBudW1iZXJdW10gPSBbXTtcbiAgaWYgKG51bUZpeHVwcyA+IDApIHtcbiAgICByLnRhYmxlKGZpeHVwQXQsIG51bUZpeHVwcywgMTIpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbnVtRml4dXBzOyBpKyspIHJ1bnMucHVzaChbci5pMzIoZml4dXBBdCArIGkgKiAxMiArIDQpLCByLmkzMihmaXh1cEF0ICsgaSAqIDEyICsgOCldKTtcbiAgfSBlbHNlIHJ1bnMucHVzaChbMCwgbG9kVmVydGV4Q291bnRzWzBdIV0pO1xuICBjb25zdCBjb3VudCA9IHJ1bnMucmVkdWNlKChuLCBydW4pID0+IG4gKyBydW5bMV0sIDApO1xuXG4gIGNvbnN0IHBvc2l0aW9ucyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgbm9ybWFscyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgdXZzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDIpO1xuICBjb25zdCBib25lSW5kaWNlcyA9IG5ldyBVaW50OEFycmF5KGNvdW50ICogNCksIGJvbmVXZWlnaHRzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDQpO1xuICBjb25zdCBoYXNUYW5nZW50cyA9IHRhbmdlbnRBdCA+IDAgJiYgdGFuZ2VudEF0IDwgci5sZW5ndGg7XG4gIGNvbnN0IHRhbmdlbnRzID0gaGFzVGFuZ2VudHMgPyBuZXcgRmxvYXQzMkFycmF5KGNvdW50ICogNCkgOiBudWxsO1xuICBjb25zdCBzb3VyY2VJbmRleCA9IG5ldyBVaW50MzJBcnJheShjb3VudCk7XG4gIGxldCB2ID0gMDtcbiAgZm9yIChjb25zdCBbc291cmNlLCBuXSBvZiBydW5zKSB7XG4gICAgci5uZWVkKHZlcnRleEF0ICsgc291cmNlICogNDgsIG4gKiA0OCk7XG4gICAgaWYgKGhhc1RhbmdlbnRzKSByLm5lZWQodGFuZ2VudEF0ICsgc291cmNlICogMTYsIG4gKiAxNik7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyssIHYrKykge1xuICAgICAgY29uc3QgbyA9IHZlcnRleEF0ICsgKHNvdXJjZSArIGkpICogNDg7XG4gICAgICBzb3VyY2VJbmRleFt2XSA9IHNvdXJjZSArIGk7XG4gICAgICBjb25zdCBpbmZsdWVuY2VzID0gTWF0aC5taW4oMywgci52aWV3LmdldFVpbnQ4KG8gKyAxNSkpO1xuICAgICAgbGV0IHRvdGFsID0gMDtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSB7XG4gICAgICAgIGNvbnN0IHcgPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgayAqIDQsIHRydWUpO1xuICAgICAgICBib25lV2VpZ2h0c1t2ICogNCArIGtdID0gdztcbiAgICAgICAgYm9uZUluZGljZXNbdiAqIDQgKyBrXSA9IHIudmlldy5nZXRVaW50OChvICsgMTIgKyBrKTtcbiAgICAgICAgdG90YWwgKz0gdztcbiAgICAgIH1cbiAgICAgIGlmICh0b3RhbCA+IDApIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSBib25lV2VpZ2h0c1t2ICogNCArIGtdISAvPSB0b3RhbDtcbiAgICAgIGVsc2UgYm9uZVdlaWdodHNbdiAqIDRdID0gMTtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7XG4gICAgICAgIHBvc2l0aW9uc1t2ICogMyArIGtdID0gci52aWV3LmdldEZsb2F0MzIobyArIDE2ICsgayAqIDQsIHRydWUpO1xuICAgICAgICBub3JtYWxzW3YgKiAzICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgMjggKyBrICogNCwgdHJ1ZSk7XG4gICAgICB9XG4gICAgICB1dnNbdiAqIDJdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQwLCB0cnVlKTtcbiAgICAgIHV2c1t2ICogMiArIDFdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQ0LCB0cnVlKTtcbiAgICAgIGlmICh0YW5nZW50cykgZm9yIChsZXQgayA9IDA7IGsgPCA0OyBrKyspIHRhbmdlbnRzW3YgKiA0ICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMih0YW5nZW50QXQgKyAoc291cmNlICsgaSkgKiAxNiArIGsgKiA0LCB0cnVlKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgdmVyc2lvbiwgY2hlY2tzdW06IHIudTMyKDgpLCBudW1Mb2RzLCBsb2RWZXJ0ZXhDb3VudHMsIGNvdW50LCBwb3NpdGlvbnMsIG5vcm1hbHMsIHV2cywgdGFuZ2VudHMsIGJvbmVJbmRpY2VzLCBib25lV2VpZ2h0cywgc291cmNlSW5kZXgsIHZlcnRleFN0YXJ0OiB2ZXJ0ZXhBdCB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyB0cmlhbmdsZXMgb3B0aW1pc1x1MDBFOXMgKC52dHgpLiBTdHJ1Y3R1cmVzIGNvbXBhY3RcdTAwRTllcyBcdTAwRTAgbCdvY3RldCBwclx1MDBFOHMgKG9wdGltaXplLmgpLiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBWdHhMb2QgeyBzd2l0Y2hQb2ludDogbnVtYmVyOyAvKiogUGFyIG1lc2ggOiBpbmRpY2VzIGRlIHNvbW1ldHMgcmVsYXRpZnMgYXUgbWVzaCwgZW4gbGlzdGUgZGUgdHJpYW5nbGVzLiAqLyBtZXNoZXM6IFVpbnQzMkFycmF5W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgVnR4RmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyO1xuICAvKiogW2JvZHlwYXJ0XVttb2RcdTAwRThsZV1bbG9kXSAqL1xuICBib2R5UGFydHM6IFZ0eExvZFtdW11bXTtcbn1cblxuY29uc3QgU1RSSVBfSVNfVFJJU1RSSVAgPSAweDAyO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VWdHgoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcsIG1kbFZlcnNpb246IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICByLm5lZWQoMCwgMzYpO1xuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoMCk7XG4gIGlmICh2ZXJzaW9uICE9PSA3KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVFggaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVFggKHZlcnNpb24gYXR0ZW5kdWUgOiA3KS5gLCAnQ2UgbW9kXHUwMEU4bGUgYSBcdTAwRTl0XHUwMEU5IGNvbXBpbFx1MDBFOSBwb3VyIHVuIGF1dHJlIGpldS4nKTtcbiAgLy8gTGEgdmVyc2lvbiA0OSBleGlzdGUgYXZlYyBkZXV4IGFnZW5jZW1lbnRzICh0b3BvbG9naWUgZW4gcGx1cykgOiBvbiBlc3NhaWUgbGUgZm9ybWF0IENTUyBkJ2Fib3JkLlxuICB0cnkge1xuICAgIHJldHVybiByZWFkKHIsIDI1LCAyNyk7XG4gIH0gY2F0Y2ggKGUpIHtcbiAgICBpZiAobWRsVmVyc2lvbiA8IDQ5KSB0aHJvdyBlO1xuICAgIHJldHVybiByZWFkKHIsIDMzLCAzNSk7XG4gIH1cbn1cblxuZnVuY3Rpb24gcmVhZChyOiBCaW5hcnlSZWFkZXIsIGdyb3VwU2l6ZTogbnVtYmVyLCBzdHJpcFNpemU6IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCBudW1Mb2RzID0gci5pMzIoMjApLCBudW1QYXJ0cyA9IHIuaTMyKDI4KSwgcGFydEF0ID0gci5pMzIoMzIpO1xuICByLnRhYmxlKHBhcnRBdCwgbnVtUGFydHMsIDgpO1xuICBjb25zdCBib2R5UGFydHM6IFZ0eExvZFtdW11bXSA9IFtdO1xuICBmb3IgKGxldCBwID0gMDsgcCA8IG51bVBhcnRzOyBwKyspIHtcbiAgICBjb25zdCBwbyA9IHBhcnRBdCArIHAgKiA4LCBuTW9kZWxzID0gci5pMzIocG8pLCBtb2RlbEF0ID0gcG8gKyByLmkzMihwbyArIDQpO1xuICAgIHIudGFibGUobW9kZWxBdCwgbk1vZGVscywgOCk7XG4gICAgY29uc3QgbW9kZWxzOiBWdHhMb2RbXVtdID0gW107XG4gICAgZm9yIChsZXQgbSA9IDA7IG0gPCBuTW9kZWxzOyBtKyspIHtcbiAgICAgIGNvbnN0IG1vID0gbW9kZWxBdCArIG0gKiA4LCBuTG9kcyA9IHIuaTMyKG1vKSwgbG9kQXQgPSBtbyArIHIuaTMyKG1vICsgNCk7XG4gICAgICByLnRhYmxlKGxvZEF0LCBuTG9kcywgMTIpO1xuICAgICAgY29uc3QgbG9kczogVnR4TG9kW10gPSBbXTtcbiAgICAgIGZvciAobGV0IGwgPSAwOyBsIDwgbkxvZHM7IGwrKykge1xuICAgICAgICBjb25zdCBsbyA9IGxvZEF0ICsgbCAqIDEyLCBuTWVzaGVzID0gci5pMzIobG8pLCBtZXNoQXQgPSBsbyArIHIuaTMyKGxvICsgNCk7XG4gICAgICAgIHIudGFibGUobWVzaEF0LCBuTWVzaGVzLCA5KTtcbiAgICAgICAgY29uc3QgbWVzaGVzOiBVaW50MzJBcnJheVtdID0gW107XG4gICAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgbk1lc2hlczsgaysrKSB7XG4gICAgICAgICAgY29uc3QgbyA9IG1lc2hBdCArIGsgKiA5O1xuICAgICAgICAgIG1lc2hlcy5wdXNoKHJlYWRNZXNoKHIsIG8gKyByLmkzMihvICsgNCksIHIuaTMyKG8pLCBncm91cFNpemUsIHN0cmlwU2l6ZSkpO1xuICAgICAgICB9XG4gICAgICAgIGxvZHMucHVzaCh7IHN3aXRjaFBvaW50OiByLmYzMihsbyArIDgpLCBtZXNoZXMgfSk7XG4gICAgICB9XG4gICAgICBtb2RlbHMucHVzaChsb2RzKTtcbiAgICB9XG4gICAgYm9keVBhcnRzLnB1c2gobW9kZWxzKTtcbiAgfVxuICByZXR1cm4geyB2ZXJzaW9uOiByLmkzMigwKSwgY2hlY2tzdW06IHIudTMyKDE2KSwgbnVtTG9kcywgYm9keVBhcnRzIH07XG59XG5cbmZ1bmN0aW9uIHJlYWRNZXNoKHI6IEJpbmFyeVJlYWRlciwgYXQ6IG51bWJlciwgY291bnQ6IG51bWJlciwgZ3JvdXBTaXplOiBudW1iZXIsIHN0cmlwU2l6ZTogbnVtYmVyKTogVWludDMyQXJyYXkge1xuICByLnRhYmxlKGF0LCBjb3VudCwgZ3JvdXBTaXplKTtcbiAgY29uc3Qgb3V0OiBudW1iZXJbXSA9IFtdO1xuICBmb3IgKGxldCBnID0gMDsgZyA8IGNvdW50OyBnKyspIHtcbiAgICBjb25zdCBvID0gYXQgKyBnICogZ3JvdXBTaXplO1xuICAgIGNvbnN0IG5WZXJ0cyA9IHIuaTMyKG8pLCB2ZXJ0QXQgPSBvICsgci5pMzIobyArIDQpLCBuSWR4ID0gci5pMzIobyArIDgpLCBpZHhBdCA9IG8gKyByLmkzMihvICsgMTIpLCBuU3RyaXBzID0gci5pMzIobyArIDE2KSwgc3RyaXBBdCA9IG8gKyByLmkzMihvICsgMjApO1xuICAgIHIudGFibGUodmVydEF0LCBuVmVydHMsIDkpO1xuICAgIHIudGFibGUoaWR4QXQsIG5JZHgsIDIpO1xuICAgIHIudGFibGUoc3RyaXBBdCwgblN0cmlwcywgc3RyaXBTaXplKTtcbiAgICBjb25zdCB2ZXJ0ZXggPSAoaTogbnVtYmVyKTogbnVtYmVyID0+IHtcbiAgICAgIGNvbnN0IGxvY2FsID0gci51MTYoaWR4QXQgKyBpICogMik7XG4gICAgICBpZiAobG9jYWwgPj0gblZlcnRzKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignR1x1MDBFOW9tXHUwMEU5dHJpZSBpbnZhbGlkZScsIGAke3IubGFiZWx9IGNvbnRpZW50IHVuIHRyaWFuZ2xlIHF1aSB1dGlsaXNlIHVuIHNvbW1ldCBpbmV4aXN0YW50LmAsICdMZSBmaWNoaWVyIGVzdCBwcm9iYWJsZW1lbnQgZW5kb21tYWdcdTAwRTkuJyk7XG4gICAgICByZXR1cm4gci51MTYodmVydEF0ICsgbG9jYWwgKiA5ICsgNCk7XG4gICAgfTtcbiAgICBmb3IgKGxldCBzID0gMDsgcyA8IG5TdHJpcHM7IHMrKykge1xuICAgICAgY29uc3Qgc28gPSBzdHJpcEF0ICsgcyAqIHN0cmlwU2l6ZSwgbiA9IHIuaTMyKHNvKSwgZmlyc3QgPSByLmkzMihzbyArIDQpLCBmbGFncyA9IHIudTgoc28gKyAxOCk7XG4gICAgICBpZiAoZmxhZ3MgJiBTVFJJUF9JU19UUklTVFJJUCkge1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSArIDIgPCBuOyBpKyspIHtcbiAgICAgICAgICBjb25zdCBhID0gdmVydGV4KGZpcnN0ICsgaSksIGIgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMSksIGMgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMik7XG4gICAgICAgICAgaWYgKGEgIT09IGIgJiYgYiAhPT0gYyAmJiBhICE9PSBjKSBvdXQucHVzaCguLi4oaSAmIDEgPyBbYiwgYSwgY10gOiBbYSwgYiwgY10pKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBvdXQucHVzaCh2ZXJ0ZXgoZmlyc3QgKyBpKSk7XG4gICAgfVxuICB9XG4gIHJldHVybiBVaW50MzJBcnJheS5mcm9tKG91dCk7XG59XG4iLCAiLyoqIEFuYWx5c2V1ciBkdSBmb3JtYXQgdGV4dGUgS2V5VmFsdWVzIGRlIFZhbHZlIChWTVQsIGdhbWVpbmZvLnR4dCwgUEhZLCBsaWJyYXJ5Zm9sZGVycy52ZGZcdTIwMjYpLiAqL1xuZXhwb3J0IHR5cGUgS2V5VmFsdWVzID0gW3N0cmluZywgc3RyaW5nIHwgS2V5VmFsdWVzXVtdO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VLZXlWYWx1ZXModGV4dDogc3RyaW5nKTogS2V5VmFsdWVzIHtcbiAgbGV0IGkgPSAwO1xuICBjb25zdCBuID0gdGV4dC5sZW5ndGg7XG5cbiAgZnVuY3Rpb24gdG9rZW4oKTogeyB0ZXh0OiBzdHJpbmc7IHF1b3RlZDogYm9vbGVhbiB9IHwgbnVsbCB7XG4gICAgZm9yICg7Oykge1xuICAgICAgd2hpbGUgKGkgPCBuICYmICh0ZXh0LmNoYXJDb2RlQXQoaSkgPD0gMzIgfHwgdGV4dFtpXSA9PT0gJ1xcdWZlZmYnKSkgaSsrO1xuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJy8nKSB7IHdoaWxlIChpIDwgbiAmJiB0ZXh0W2ldICE9PSAnXFxuJykgaSsrOyBjb250aW51ZTsgfVxuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJyonKSB7IGNvbnN0IGUgPSB0ZXh0LmluZGV4T2YoJyovJywgaSk7IGkgPSBlIDwgMCA/IG4gOiBlICsgMjsgY29udGludWU7IH1cbiAgICAgIGJyZWFrO1xuICAgIH1cbiAgICBpZiAoaSA+PSBuKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjID0gdGV4dFtpXSE7XG4gICAgaWYgKGMgPT09ICd7JyB8fCBjID09PSAnfScpIHsgaSsrOyByZXR1cm4geyB0ZXh0OiBjLCBxdW90ZWQ6IGZhbHNlIH07IH1cbiAgICBpZiAoYyA9PT0gJ1wiJykge1xuICAgICAgY29uc3QgZW5kID0gdGV4dC5pbmRleE9mKCdcIicsIGkgKyAxKSwgc3RvcCA9IGVuZCA8IDAgPyBuIDogZW5kO1xuICAgICAgY29uc3QgcyA9IHRleHQuc2xpY2UoaSArIDEsIHN0b3ApO1xuICAgICAgaSA9IHN0b3AgKyAxO1xuICAgICAgcmV0dXJuIHsgdGV4dDogcywgcXVvdGVkOiB0cnVlIH07XG4gICAgfVxuICAgIGNvbnN0IGZyb20gPSBpO1xuICAgIHdoaWxlIChpIDwgbiAmJiB0ZXh0LmNoYXJDb2RlQXQoaSkgPiAzMiAmJiAhJ3t9XCInLmluY2x1ZGVzKHRleHRbaV0hKSkgaSsrO1xuICAgIHJldHVybiB7IHRleHQ6IHRleHQuc2xpY2UoZnJvbSwgaSksIHF1b3RlZDogZmFsc2UgfTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGJsb2NrKGRlcHRoOiBudW1iZXIpOiBLZXlWYWx1ZXMge1xuICAgIGNvbnN0IG91dDogS2V5VmFsdWVzID0gW107XG4gICAgZm9yICg7Oykge1xuICAgICAgY29uc3Qga2V5ID0gdG9rZW4oKTtcbiAgICAgIGlmICgha2V5IHx8IChrZXkudGV4dCA9PT0gJ30nICYmICFrZXkucXVvdGVkKSkgcmV0dXJuIG91dDtcbiAgICAgIGlmIChrZXkudGV4dCA9PT0gJ3snICYmICFrZXkucXVvdGVkKSB7IGlmIChkZXB0aCA8IDY0KSBvdXQucHVzaChbJycsIGJsb2NrKGRlcHRoICsgMSldKTsgY29udGludWU7IH1cbiAgICAgIGxldCBzYXZlID0gaTtcbiAgICAgIGxldCB2YWx1ZSA9IHRva2VuKCk7XG4gICAgICAvLyBDb25kaXRpb25zIGRlIHBsYXRlZm9ybWUgOiBcImNsXHUwMEU5XCIgWyRXSU4zMl0geyBcdTIwMjYgfVxuICAgICAgaWYgKHZhbHVlICYmICF2YWx1ZS5xdW90ZWQgJiYgL15cXFsuKlxcXSQvLnRlc3QodmFsdWUudGV4dCkpIHsgc2F2ZSA9IGk7IHZhbHVlID0gdG9rZW4oKTsgfVxuICAgICAgaWYgKCF2YWx1ZSkgeyBvdXQucHVzaChba2V5LnRleHQsICcnXSk7IHJldHVybiBvdXQ7IH1cbiAgICAgIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd7Jykgb3V0LnB1c2goW2tleS50ZXh0LCBkZXB0aCA8IDY0ID8gYmxvY2soZGVwdGggKyAxKSA6IFtdXSk7XG4gICAgICBlbHNlIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd9JykgeyBpID0gc2F2ZTsgb3V0LnB1c2goW2tleS50ZXh0LCAnJ10pOyB9XG4gICAgICBlbHNlIHtcbiAgICAgICAgb3V0LnB1c2goW2tleS50ZXh0LCB2YWx1ZS50ZXh0XSk7XG4gICAgICAgIGNvbnN0IGJhY2sgPSBpLCBjb25kID0gdG9rZW4oKTtcbiAgICAgICAgaWYgKCFjb25kIHx8IGNvbmQucXVvdGVkIHx8ICEvXlxcWy4qXFxdJC8udGVzdChjb25kLnRleHQpKSBpID0gYmFjaztcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIGJsb2NrKDApO1xufVxuIiwgIi8qKlxuICogTGVjdHVyZSBkZXMgdm9sdW1lcyBkZSBjb2xsaXNpb24gKC5waHkpLlxuICogTGUgZm9ybWF0IGRlcyBzdXJmYWNlcyBjb21wYWN0ZXMgZXN0IGNlbHVpIGQnSVZQL0hhdm9rIDsgaWwgbidlc3QgcGFzIGRcdTAwRTljcml0IGRhbnMgbGUgU0RLIHB1YmxpYyxcbiAqIGwnYWdlbmNlbWVudCBzdWl2aSBpY2kgZXN0IGNlbHVpIGRvY3VtZW50XHUwMEU5IHBhciBsZXMgb3V0aWxzIGxpYnJlcyAoQ3Jvd2JhciwgVlBoeXNpY3MtSm9sdCkuXG4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5pbXBvcnQgeyBwYXJzZUtleVZhbHVlcyB9IGZyb20gJy4va2V5dmFsdWVzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBQaHlTb2xpZCB7XG4gIGluZGV4OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgcGFyZW50OiBzdHJpbmc7IG1hc3M6IG51bWJlcjsgc3VyZmFjZVByb3A6IHN0cmluZztcbiAgLyoqIFRyaWFuZ2xlcyBjb252ZXhlcywgMyBzb21tZXRzIGRlIDMgY29vcmRvbm5cdTAwRTllcyBjaGFjdW4sIGVuIHVuaXRcdTAwRTlzIFNvdXJjZS4gKi9cbiAgdHJpYW5nbGVzOiBGbG9hdDMyQXJyYXk7IG51bUNvbnZleDogbnVtYmVyO1xufVxuZXhwb3J0IGludGVyZmFjZSBQaHlGaWxlIHsgY2hlY2tzdW06IG51bWJlcjsgc29saWRzOiBQaHlTb2xpZFtdOyBudW1Db25zdHJhaW50czogbnVtYmVyOyB0b3RhbE1hc3M6IG51bWJlcjsgfVxuXG5jb25zdCBJTkNIRVNfUEVSX01FVEVSID0gMzkuMzcwMDc4NztcblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlUGh5KGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogUGh5RmlsZSB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGNvbnN0IGhlYWRlclNpemUgPSByLmkzMigwKSwgY291bnQgPSByLmkzMig4KTtcbiAgaWYgKGhlYWRlclNpemUgIT09IDE2IHx8IGNvdW50IDwgMCB8fCBjb3VudCA+IDQwOTYpIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIHBoeXNpcXVlIGlsbGlzaWJsZScsIGAke2xhYmVsfSBuXHUyMDE5ZXN0IHBhcyB1biBmaWNoaWVyIFBIWSB2YWxpZGUuYCk7XG4gIGNvbnN0IHNvbGlkczogUGh5U29saWRbXSA9IFtdO1xuICBsZXQgYXQgPSBoZWFkZXJTaXplO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICBjb25zdCBzaXplID0gci5pMzIoYXQpLCBzdGFydCA9IGF0ICsgNDtcbiAgICByLm5lZWQoc3RhcnQsIHNpemUpO1xuICAgIHNvbGlkcy5wdXNoKHsgaW5kZXg6IGksIG5hbWU6ICcnLCBwYXJlbnQ6ICcnLCBtYXNzOiAwLCBzdXJmYWNlUHJvcDogJycsIC4uLnJlYWRTdXJmYWNlKHIsIHN0YXJ0LCBzaXplKSB9KTtcbiAgICBhdCA9IHN0YXJ0ICsgc2l6ZTtcbiAgfVxuICBsZXQgbnVtQ29uc3RyYWludHMgPSAwLCB0b3RhbE1hc3MgPSAwO1xuICBjb25zdCB0ZXh0ID0gYXQgPCByLmxlbmd0aCA/IHIuY3N0cihhdCwgci5sZW5ndGggLSBhdCkgOiAnJztcbiAgZm9yIChjb25zdCBba2V5LCB2YWx1ZV0gb2YgcGFyc2VLZXlWYWx1ZXModGV4dCkpIHtcbiAgICBpZiAodHlwZW9mIHZhbHVlID09PSAnc3RyaW5nJykgY29udGludWU7XG4gICAgY29uc3QgZ2V0ID0gKGs6IHN0cmluZyk6IHN0cmluZyA9PiB7IGNvbnN0IHYgPSB2YWx1ZS5maW5kKChlKSA9PiBlWzBdLnRvTG93ZXJDYXNlKCkgPT09IGspPy5bMV07IHJldHVybiB0eXBlb2YgdiA9PT0gJ3N0cmluZycgPyB2IDogJyc7IH07XG4gICAgaWYgKGtleSA9PT0gJ3NvbGlkJykge1xuICAgICAgY29uc3QgcyA9IHNvbGlkc1tOdW1iZXIoZ2V0KCdpbmRleCcpKV07XG4gICAgICBpZiAocykgT2JqZWN0LmFzc2lnbihzLCB7IG5hbWU6IGdldCgnbmFtZScpLCBwYXJlbnQ6IGdldCgncGFyZW50JyksIG1hc3M6IE51bWJlcihnZXQoJ21hc3MnKSkgfHwgMCwgc3VyZmFjZVByb3A6IGdldCgnc3VyZmFjZXByb3AnKSB9KTtcbiAgICB9IGVsc2UgaWYgKGtleSA9PT0gJ3JhZ2RvbGxjb25zdHJhaW50JykgbnVtQ29uc3RyYWludHMrKztcbiAgICBlbHNlIGlmIChrZXkgPT09ICdlZGl0cGFyYW1zJykgdG90YWxNYXNzID0gTnVtYmVyKGdldCgndG90YWxtYXNzJykpIHx8IDA7XG4gIH1cbiAgcmV0dXJuIHsgY2hlY2tzdW06IHIudTMyKDEyKSwgc29saWRzLCBudW1Db25zdHJhaW50cywgdG90YWxNYXNzOiB0b3RhbE1hc3MgfHwgc29saWRzLnJlZHVjZSgobSwgcykgPT4gbSArIHMubWFzcywgMCkgfTtcbn1cblxuZnVuY3Rpb24gcmVhZFN1cmZhY2UocjogQmluYXJ5UmVhZGVyLCBzdGFydDogbnVtYmVyLCBzaXplOiBudW1iZXIpOiB7IHRyaWFuZ2xlczogRmxvYXQzMkFycmF5OyBudW1Db252ZXg6IG51bWJlciB9IHtcbiAgLy8gRW4tdFx1MDBFQXRlIFx1MDBBQiBWUEhZIFx1MDBCQiAoMjggb2N0ZXRzKSBzdXIgbGVzIGZpY2hpZXJzIHJcdTAwRTljZW50cywgYWJzZW50IHN1ciBsZXMgcGx1cyBhbmNpZW5zLlxuICBjb25zdCBpc1ZwaHkgPSBzaXplID49IDggJiYgci5jc3RyKHN0YXJ0LCA0KSA9PT0gJ1ZQSFknO1xuICBpZiAoaXNWcGh5ICYmIHIuaTE2KHN0YXJ0ICsgNikgIT09IDApIHJldHVybiB7IHRyaWFuZ2xlczogbmV3IEZsb2F0MzJBcnJheSgwKSwgbnVtQ29udmV4OiAwIH07IC8vIE1PUFAgOiBwYXMgZGUgaHVsbHMgc2ltcGxlc1xuICBjb25zdCBzdXJmYWNlID0gc3RhcnQgKyAoaXNWcGh5ID8gMjggOiAwKTtcbiAgaWYgKHN1cmZhY2UgKyA0OCA+IHN0YXJ0ICsgc2l6ZSkgcmV0dXJuIHsgdHJpYW5nbGVzOiBuZXcgRmxvYXQzMkFycmF5KDApLCBudW1Db252ZXg6IDAgfTtcbiAgY29uc3Qgb3V0OiBudW1iZXJbXSA9IFtdO1xuICBsZXQgbnVtQ29udmV4ID0gMDtcbiAgY29uc3Qgc3RhY2sgPSBbc3VyZmFjZSArIHIuaTMyKHN1cmZhY2UgKyAzMildO1xuICBsZXQgZ3VhcmQgPSAwO1xuICB3aGlsZSAoc3RhY2subGVuZ3RoICYmIGd1YXJkKysgPCAxMDAwMDApIHtcbiAgICBjb25zdCBub2RlID0gc3RhY2sucG9wKCkhO1xuICAgIGNvbnN0IHJpZ2h0ID0gci5pMzIobm9kZSksIGxlZGdlT2Zmc2V0ID0gci5pMzIobm9kZSArIDQpO1xuICAgIGlmIChyaWdodCAhPT0gMCkgeyBzdGFjay5wdXNoKG5vZGUgKyByaWdodCwgbm9kZSArIDI4KTsgY29udGludWU7IH1cbiAgICBjb25zdCBsZWRnZSA9IG5vZGUgKyBsZWRnZU9mZnNldCwgcG9pbnRzID0gbGVkZ2UgKyByLmkzMihsZWRnZSksIG4gPSByLmkxNihsZWRnZSArIDEyKTtcbiAgICByLnRhYmxlKGxlZGdlICsgMTYsIG4sIDE2KTtcbiAgICBudW1Db252ZXgrKztcbiAgICBmb3IgKGxldCB0ID0gMDsgdCA8IG47IHQrKykge1xuICAgICAgZm9yIChsZXQgZSA9IDA7IGUgPCAzOyBlKyspIHtcbiAgICAgICAgY29uc3QgcCA9IHBvaW50cyArIChyLnUzMihsZWRnZSArIDE2ICsgdCAqIDE2ICsgNCArIGUgKiA0KSAmIDB4ZmZmZikgKiAxNjtcbiAgICAgICAgY29uc3QgeCA9IHIuZjMyKHApLCB5ID0gci5mMzIocCArIDQpLCB6ID0gci5mMzIocCArIDgpO1xuICAgICAgICBvdXQucHVzaCh4ICogSU5DSEVTX1BFUl9NRVRFUiwgeiAqIElOQ0hFU19QRVJfTUVURVIsIC15ICogSU5DSEVTX1BFUl9NRVRFUik7XG4gICAgICB9XG4gICAgfVxuICB9XG4gIHJldHVybiB7IHRyaWFuZ2xlczogRmxvYXQzMkFycmF5LmZyb20ob3V0KSwgbnVtQ29udmV4IH07XG59XG4iLCAiLyoqIFJcdTAwRTlmXHUwMEU5cmVuY2UgdmVycyB1biBmaWNoaWVyIDogc3VyIGxlIGRpc3F1ZSwgb3UgXHUwMEUwIGwnaW50XHUwMEU5cmlldXIgZCd1bmUgYXJjaGl2ZSBWUEsgZHUgamV1LiAqL1xuZXhwb3J0IHR5cGUgRmlsZVJlZiA9IHsga2luZDogJ2Rpc2snOyBwYXRoOiBzdHJpbmcgfSB8IHsga2luZDogJ3Zwayc7IGFyY2hpdmU6IHN0cmluZzsgcGF0aDogc3RyaW5nIH07XG5leHBvcnQgaW50ZXJmYWNlIEZpbGVIaXQgeyByZWY6IEZpbGVSZWY7IGRhdGE6IFVpbnQ4QXJyYXk7IH1cblxuLyoqIEFjY1x1MDBFOHMgYXV4IGZpY2hpZXJzLCBmb3VybmkgcGFyIGxlIHByb2Nlc3N1cyBwcmluY2lwYWwgKG91IHBhciBOb2RlIGRhbnMgbGVzIHRlc3RzKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgRmlsZVByb3ZpZGVyIHtcbiAgcmVhZChyZWY6IEZpbGVSZWYpOiBQcm9taXNlPEZpbGVIaXQ+O1xuICAvKiogRmljaGllciB2b2lzaW4gZHUgbW9kXHUwMEU4bGUgKG1cdTAwRUFtZSBkb3NzaWVyKS4gKi9cbiAgc2libGluZyhyZWY6IEZpbGVSZWYsIG5hbWU6IHN0cmluZyk6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+O1xuICAvKiogRmljaGllciBwYXIgY2hlbWluIGRlIGpldSAoXHUwMEFCIG1hdGVyaWFscy9cdTIwMjYgXHUwMEJCKSwgY2hlcmNoXHUwMEU5IHByXHUwMEU4cyBkdSBtb2RcdTAwRThsZSBwdWlzIGRhbnMgbGUgamV1LiAqL1xuICByZXNvbHZlKGdhbWVQYXRoOiBzdHJpbmcsIGNvbnRleHQ6IEZpbGVSZWYpOiBQcm9taXNlPEZpbGVIaXQgfCBudWxsPjtcbn1cblxuZXhwb3J0IGNvbnN0IHJlZlBhdGggPSAocjogRmlsZVJlZik6IHN0cmluZyA9PiAoci5raW5kID09PSAnZGlzaycgPyByLnBhdGggOiBgJHtyLmFyY2hpdmV9XFxcXCR7ci5wYXRoLnJlcGxhY2UoL1xcLy9nLCAnXFxcXCcpfWApO1xuZXhwb3J0IGNvbnN0IHJlZktleSA9IChyOiBGaWxlUmVmKTogc3RyaW5nID0+IHJlZlBhdGgocikudG9Mb3dlckNhc2UoKTtcbmV4cG9ydCBjb25zdCByZWZOYW1lID0gKHI6IEZpbGVSZWYpOiBzdHJpbmcgPT4gci5wYXRoLnNwbGl0KC9bXFxcXC9dLykucG9wKCkgPz8gci5wYXRoO1xuIiwgIi8qKiBBc3NlbWJsZSB1biBtb2RcdTAwRThsZSBjb21wbGV0IFx1MDBFMCBwYXJ0aXIgZHUgLm1kbCBldCBkZSBzZXMgZmljaGllcnMgYXNzb2NpXHUwMEU5cy4gKi9cbmltcG9ydCB7IE1vZGVsRXJyb3IsIHR5cGUgRGlhZ25vc3RpYyB9IGZyb20gJy4vZXJyb3JzLnRzJztcbmltcG9ydCB7IHBhcnNlTWRsLCB0eXBlIE1kbEZpbGUgfSBmcm9tICcuL21kbC50cyc7XG5pbXBvcnQgeyBwYXJzZVZ2ZCwgdHlwZSBWdmRGaWxlIH0gZnJvbSAnLi92dmQudHMnO1xuaW1wb3J0IHsgcGFyc2VWdHgsIHR5cGUgVnR4RmlsZSB9IGZyb20gJy4vdnR4LnRzJztcbmltcG9ydCB7IHBhcnNlUGh5LCB0eXBlIFBoeUZpbGUgfSBmcm9tICcuL3BoeS50cyc7XG5pbXBvcnQgeyByZWZOYW1lLCByZWZQYXRoLCB0eXBlIEZpbGVIaXQsIHR5cGUgRmlsZVByb3ZpZGVyLCB0eXBlIEZpbGVSZWYgfSBmcm9tICcuL3Byb3ZpZGVyLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBBc3NvY2lhdGVkRmlsZSB7IGtpbmQ6ICdNREwnIHwgJ1ZWRCcgfCAnVlRYJyB8ICdQSFknIHwgJ0FOSSc7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyBzaXplOiBudW1iZXI7IHN0YXR1czogJ29rJyB8ICdhYnNlbnQnIHwgJ2ludmFsaWRlJzsgb3B0aW9uYWw6IGJvb2xlYW47IG5vdGU6IHN0cmluZzsgfVxuZXhwb3J0IGludGVyZmFjZSBBbmltU291cmNlIHsgbWRsOiBNZGxGaWxlOyBhbmk6IFVpbnQ4QXJyYXkgfCBudWxsOyBsYWJlbDogc3RyaW5nOyB9XG5cbmV4cG9ydCBpbnRlcmZhY2UgTG9hZGVkTW9kZWwge1xuICByZWY6IEZpbGVSZWY7IG1kbDogTWRsRmlsZTtcbiAgLyoqIEFic2VudHMgcG91ciB1biBNREwgcXVpIG5lIGNvbnRpZW50IHF1ZSBkZXMgYW5pbWF0aW9ucy4gKi9cbiAgdnZkOiBWdmRGaWxlIHwgbnVsbDsgdnR4OiBWdHhGaWxlIHwgbnVsbDsgcGh5OiBQaHlGaWxlIHwgbnVsbDtcbiAgLyoqIExlIG1vZFx1MDBFOGxlIGx1aS1tXHUwMEVBbWUgcHVpcyBsZXMgbW9kXHUwMEU4bGVzIGQnYW5pbWF0aW9ucyBpbmNsdXMuICovXG4gIGFuaW1Tb3VyY2VzOiBBbmltU291cmNlW107XG4gIGZpbGVzOiBBc3NvY2lhdGVkRmlsZVtdOyBkaWFnbm9zdGljczogRGlhZ25vc3RpY1tdO1xufVxuXG5jb25zdCBWVFhfU1VGRklYRVMgPSBbJy5keDkwLnZ0eCcsICcuZHg4MC52dHgnLCAnLnN3LnZ0eCcsICcudnR4J107XG5cbmNvbnN0IGFzRXJyb3IgPSAoZTogdW5rbm93bik6IHsgdGl0bGU6IHN0cmluZzsgbWVzc2FnZTogc3RyaW5nIH0gPT5cbiAgZSBpbnN0YW5jZW9mIE1vZGVsRXJyb3IgPyBlIDogeyB0aXRsZTogJ0VycmV1ciBkZSBsZWN0dXJlJywgbWVzc2FnZTogZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpIH07XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkTW9kZWwocHJvdmlkZXI6IEZpbGVQcm92aWRlciwgcmVmOiBGaWxlUmVmKTogUHJvbWlzZTxMb2FkZWRNb2RlbD4ge1xuICBjb25zdCBoaXQgPSBhd2FpdCBwcm92aWRlci5yZWFkKHJlZik7XG4gIGNvbnN0IGxhYmVsID0gcmVmTmFtZShyZWYpLCBiYXNlID0gbGFiZWwucmVwbGFjZSgvXFwubWRsJC9pLCAnJyk7XG4gIGNvbnN0IG1kbCA9IHBhcnNlTWRsKGhpdC5kYXRhLCBsYWJlbCk7XG4gIGNvbnN0IGZpbGVzOiBBc3NvY2lhdGVkRmlsZVtdID0gW10sIGRpYWdub3N0aWNzOiBEaWFnbm9zdGljW10gPSBbXTtcbiAgY29uc3QgcmVjb3JkID0gKGtpbmQ6IEFzc29jaWF0ZWRGaWxlWydraW5kJ10sIGg6IEZpbGVIaXQgfCBudWxsLCBuYW1lOiBzdHJpbmcsIG9wdGlvbmFsOiBib29sZWFuLCBub3RlID0gJycsIHN0YXR1czogQXNzb2NpYXRlZEZpbGVbJ3N0YXR1cyddID0gaCA/ICdvaycgOiAnYWJzZW50Jyk6IHZvaWQgPT4ge1xuICAgIGZpbGVzLnB1c2goeyBraW5kLCBuYW1lOiBoID8gcmVmTmFtZShoLnJlZikgOiBuYW1lLCBwYXRoOiBoID8gcmVmUGF0aChoLnJlZikgOiAnJywgc2l6ZTogaD8uZGF0YS5sZW5ndGggPz8gMCwgc3RhdHVzLCBvcHRpb25hbCwgbm90ZSB9KTtcbiAgfTtcbiAgcmVjb3JkKCdNREwnLCBoaXQsIGxhYmVsLCBmYWxzZSk7XG5cbiAgY29uc3QgZ2FtZUJhc2UgPSBgbW9kZWxzLyR7bWRsLm5hbWUudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9ebW9kZWxzXFwvLywgJycpLnJlcGxhY2UoL1xcLm1kbCQvLCAnJyl9YDtcbiAgY29uc3QgZmluZCA9IGFzeW5jIChzdWZmaXg6IHN0cmluZyk6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+ID0+XG4gICAgKGF3YWl0IHByb3ZpZGVyLnNpYmxpbmcocmVmLCBiYXNlICsgc3VmZml4KSkgPz8gKGF3YWl0IHByb3ZpZGVyLnJlc29sdmUoZ2FtZUJhc2UgKyBzdWZmaXgsIHJlZikpO1xuXG4gIGNvbnN0IGhhc01lc2hlcyA9IG1kbC5ib2R5UGFydHMuc29tZSgoYikgPT4gYi5tb2RlbHMuc29tZSgobSkgPT4gbS5tZXNoZXMubGVuZ3RoID4gMCkpO1xuICBsZXQgdnZkOiBWdmRGaWxlIHwgbnVsbCA9IG51bGwsIHZ0eDogVnR4RmlsZSB8IG51bGwgPSBudWxsLCBwaHk6IFBoeUZpbGUgfCBudWxsID0gbnVsbDtcblxuICBpZiAoaGFzTWVzaGVzKSB7XG4gICAgY29uc3QgdnZkSGl0ID0gYXdhaXQgZmluZCgnLnZ2ZCcpO1xuICAgIGxldCB2dHhIaXQ6IEZpbGVIaXQgfCBudWxsID0gbnVsbDtcbiAgICBmb3IgKGNvbnN0IHMgb2YgVlRYX1NVRkZJWEVTKSBpZiAoKHZ0eEhpdCA9IGF3YWl0IGZpbmQocykpKSBicmVhaztcbiAgICBjb25zdCBtaXNzaW5nID0gWyF2dmRIaXQgJiYgYCR7YmFzZX0udnZkIChzb21tZXRzKWAsICF2dHhIaXQgJiYgYCR7YmFzZX0uZHg5MC52dHggKHRyaWFuZ2xlcylgXS5maWx0ZXIoQm9vbGVhbik7XG4gICAgaWYgKG1pc3NpbmcubGVuZ3RoKSB7XG4gICAgICB0aHJvdyBuZXcgTW9kZWxFcnJvcihcbiAgICAgICAgbWlzc2luZy5sZW5ndGggPiAxID8gJ0ZpY2hpZXJzIGFzc29jaVx1MDBFOXMgbWFucXVhbnRzJyA6ICdGaWNoaWVyIGFzc29jaVx1MDBFOSBtYW5xdWFudCcsXG4gICAgICAgIGBMZSBmaWNoaWVyIC5tZGwgbmUgY29udGllbnQgcGFzIGxhIGZvcm1lIGR1IG1vZFx1MDBFOGxlIFx1MDBFMCBsdWkgc2V1bC4gSWwgbWFucXVlIDogJHttaXNzaW5nLmpvaW4oJyBldCAnKX0uYCxcbiAgICAgICAgYFBsYWNleiAke21pc3NpbmcubGVuZ3RoID4gMSA/ICdjZXMgZmljaGllcnMnIDogJ2NlIGZpY2hpZXInfSBkYW5zIGxlIG1cdTAwRUFtZSBkb3NzaWVyIHF1ZSAke2xhYmVsfSwgcHVpcyByb3V2cmV6IGxlIG1vZFx1MDBFOGxlLmAsXG4gICAgICApO1xuICAgIH1cbiAgICB2dmQgPSBwYXJzZVZ2ZCh2dmRIaXQhLmRhdGEsIHJlZk5hbWUodnZkSGl0IS5yZWYpKTtcbiAgICB2dHggPSBwYXJzZVZ0eCh2dHhIaXQhLmRhdGEsIHJlZk5hbWUodnR4SGl0IS5yZWYpLCBtZGwudmVyc2lvbik7XG4gICAgcmVjb3JkKCdWVkQnLCB2dmRIaXQsICcnLCBmYWxzZSk7XG4gICAgcmVjb3JkKCdWVFgnLCB2dHhIaXQsICcnLCBmYWxzZSk7XG4gICAgZm9yIChjb25zdCBbZiwgaF0gb2YgW1t2dmQsIHZ2ZEhpdCFdLCBbdnR4LCB2dHhIaXQhXV0gYXMgY29uc3QpIHtcbiAgICAgIGlmIChmLmNoZWNrc3VtICE9PSBtZGwuY2hlY2tzdW0pIHtcbiAgICAgICAgZGlhZ25vc3RpY3MucHVzaCh7IHNldmVyaXR5OiAnYXZlcnRpc3NlbWVudCcsIHRpdGxlOiAnRmljaGllcnMgZGUgdmVyc2lvbnMgZGlmZlx1MDBFOXJlbnRlcycsIGRldGFpbDogYCR7cmVmTmFtZShoLnJlZil9IG5cdTIwMTlhIHBhcyBcdTAwRTl0XHUwMEU5IGNvbXBpbFx1MDBFOSBlbiBtXHUwMEVBbWUgdGVtcHMgcXVlICR7bGFiZWx9LiBMXHUyMDE5YWZmaWNoYWdlIHBldXQgXHUwMEVBdHJlIGRcdTAwRTlmb3JtXHUwMEU5LmAgfSk7XG4gICAgICB9XG4gICAgfVxuICB9IGVsc2Uge1xuICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2luZm8nLCB0aXRsZTogJ01vZFx1MDBFOGxlIHNhbnMgZ1x1MDBFOW9tXHUwMEU5dHJpZScsIGRldGFpbDogJ0NlIGZpY2hpZXIgbmUgY29udGllbnQgcXVlIGRlcyBhbmltYXRpb25zIDogc2V1bCBsZSBzcXVlbGV0dGUgcGV1dCBcdTAwRUF0cmUgYWZmaWNoXHUwMEU5LicgfSk7XG4gIH1cblxuICBjb25zdCBwaHlIaXQgPSBhd2FpdCBmaW5kKCcucGh5Jyk7XG4gIGlmIChwaHlIaXQpIHtcbiAgICB0cnkge1xuICAgICAgcGh5ID0gcGFyc2VQaHkocGh5SGl0LmRhdGEsIHJlZk5hbWUocGh5SGl0LnJlZikpO1xuICAgICAgcmVjb3JkKCdQSFknLCBwaHlIaXQsICcnLCB0cnVlKTtcbiAgICB9IGNhdGNoIChlKSB7XG4gICAgICByZWNvcmQoJ1BIWScsIHBoeUhpdCwgJycsIHRydWUsIGFzRXJyb3IoZSkubWVzc2FnZSwgJ2ludmFsaWRlJyk7XG4gICAgICBkaWFnbm9zdGljcy5wdXNoKHsgc2V2ZXJpdHk6ICdhdmVydGlzc2VtZW50JywgdGl0bGU6ICdEb25uXHUwMEU5ZXMgcGh5c2lxdWVzIGlsbGlzaWJsZXMnLCBkZXRhaWw6IGFzRXJyb3IoZSkubWVzc2FnZSB9KTtcbiAgICB9XG4gIH0gZWxzZSByZWNvcmQoJ1BIWScsIG51bGwsIGAke2Jhc2V9LnBoeWAsIHRydWUsICdGYWN1bHRhdGlmIDogY2UgbW9kXHUwMEU4bGUgblx1MjAxOWEgcGFzIGRlIGNvbGxpc2lvbnMgcHJvcHJlcy4nKTtcblxuICBjb25zdCBhbmltU291cmNlczogQW5pbVNvdXJjZVtdID0gW107XG4gIGNvbnN0IHNlZW4gPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgY29uc3QgYWRkU291cmNlID0gYXN5bmMgKG06IE1kbEZpbGUsIHNvdXJjZVJlZjogRmlsZVJlZiwgc291cmNlTGFiZWw6IHN0cmluZywgaXNNYWluOiBib29sZWFuKTogUHJvbWlzZTx2b2lkPiA9PiB7XG4gICAgbGV0IGFuaTogVWludDhBcnJheSB8IG51bGwgPSBudWxsO1xuICAgIGlmIChtLmFuaW1CbG9ja3MubGVuZ3RoID4gMSkge1xuICAgICAgY29uc3QgYW5pSGl0ID0gKGlzTWFpbiA/IGF3YWl0IHByb3ZpZGVyLnNpYmxpbmcoc291cmNlUmVmLCBgJHtiYXNlfS5hbmlgKSA6IG51bGwpID8/IChhd2FpdCBwcm92aWRlci5yZXNvbHZlKG0uYW5pbUJsb2NrTmFtZSwgcmVmKSk7XG4gICAgICBhbmkgPSBhbmlIaXQ/LmRhdGEgPz8gbnVsbDtcbiAgICAgIHJlY29yZCgnQU5JJywgYW5pSGl0LCBtLmFuaW1CbG9ja05hbWUuc3BsaXQoJy8nKS5wb3AoKSA/PyAnJywgZmFsc2UpO1xuICAgICAgaWYgKCFhbmlIaXQpIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0FuaW1hdGlvbnMgZXh0ZXJuZXMgbWFucXVhbnRlcycsIGRldGFpbDogYExlIGZpY2hpZXIgJHttLmFuaW1CbG9ja05hbWV9IGVzdCBpbnRyb3V2YWJsZSA6IGNlcnRhaW5lcyBhbmltYXRpb25zIHJlc3Rlcm9udCBmaWdcdTAwRTllcy5gIH0pO1xuICAgIH1cbiAgICBhbmltU291cmNlcy5wdXNoKHsgbWRsOiBtLCBhbmksIGxhYmVsOiBzb3VyY2VMYWJlbCB9KTtcbiAgICBmb3IgKGNvbnN0IGluY2x1ZGUgb2YgbS5pbmNsdWRlTW9kZWxzKSB7XG4gICAgICBjb25zdCBrZXkgPSBpbmNsdWRlLnRvTG93ZXJDYXNlKCk7XG4gICAgICBpZiAoc2Vlbi5oYXMoa2V5KSkgY29udGludWU7XG4gICAgICBzZWVuLmFkZChrZXkpO1xuICAgICAgY29uc3QgaW5jID0gYXdhaXQgcHJvdmlkZXIucmVzb2x2ZShrZXksIHJlZik7XG4gICAgICBpZiAoIWluYykge1xuICAgICAgICByZWNvcmQoJ01ETCcsIG51bGwsIGluY2x1ZGUsIGZhbHNlLCAnQW5pbWF0aW9ucyBwYXJ0YWdcdTAwRTllcycpO1xuICAgICAgICBkaWFnbm9zdGljcy5wdXNoKHsgc2V2ZXJpdHk6ICdhdmVydGlzc2VtZW50JywgdGl0bGU6ICdBbmltYXRpb25zIHBhcnRhZ1x1MDBFOWVzIGludHJvdXZhYmxlcycsIGRldGFpbDogYENlIG1vZFx1MDBFOGxlIGVtcHJ1bnRlIHNlcyBhbmltYXRpb25zIFx1MDBFMCAke2luY2x1ZGV9LiBJbmRpcXVleiBsZSBkb3NzaWVyIGRlIENvdW50ZXItU3RyaWtlOiBTb3VyY2UgZGFucyBsZXMgcGFyYW1cdTAwRTh0cmVzIHBvdXIgbGVzIHJldHJvdXZlci5gIH0pO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IHBhcnNlZCA9IHBhcnNlTWRsKGluYy5kYXRhLCByZWZOYW1lKGluYy5yZWYpKTtcbiAgICAgICAgcmVjb3JkKCdNREwnLCBpbmMsICcnLCBmYWxzZSwgJ0FuaW1hdGlvbnMgcGFydGFnXHUwMEU5ZXMnKTtcbiAgICAgICAgYXdhaXQgYWRkU291cmNlKHBhcnNlZCwgaW5jLnJlZiwgaW5jbHVkZSwgZmFsc2UpO1xuICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICByZWNvcmQoJ01ETCcsIGluYywgJycsIGZhbHNlLCBhc0Vycm9yKGUpLm1lc3NhZ2UsICdpbnZhbGlkZScpO1xuICAgICAgICBkaWFnbm9zdGljcy5wdXNoKHsgc2V2ZXJpdHk6ICdhdmVydGlzc2VtZW50JywgdGl0bGU6ICdBbmltYXRpb25zIHBhcnRhZ1x1MDBFOWVzIGlsbGlzaWJsZXMnLCBkZXRhaWw6IGFzRXJyb3IoZSkubWVzc2FnZSB9KTtcbiAgICAgIH1cbiAgICB9XG4gIH07XG4gIGF3YWl0IGFkZFNvdXJjZShtZGwsIHJlZiwgbGFiZWwsIHRydWUpO1xuICByZXR1cm4geyByZWYsIG1kbCwgdnZkLCB2dHgsIHBoeSwgYW5pbVNvdXJjZXMsIGZpbGVzLCBkaWFnbm9zdGljcyB9O1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIE1vZGVsU3RhdHMgeyB0cmlhbmdsZXM6IG51bWJlcjsgdmVydGljZXM6IG51bWJlcjsgbWVzaGVzOiBudW1iZXI7IH1cblxuLyoqIENvbXB0ZSBjZSBxdWkgZXN0IGFmZmljaFx1MDBFOSBwb3VyIHVuIExPRCBldCB1biBjaG9peCBkZSB2YXJpYW50ZXMuICovXG5leHBvcnQgZnVuY3Rpb24gbW9kZWxTdGF0cyhtb2RlbDogTG9hZGVkTW9kZWwsIGxvZDogbnVtYmVyLCBib2R5R3JvdXBzOiBudW1iZXJbXSk6IE1vZGVsU3RhdHMge1xuICBjb25zdCBzID0geyB0cmlhbmdsZXM6IDAsIHZlcnRpY2VzOiAwLCBtZXNoZXM6IDAgfTtcbiAgbW9kZWwubWRsLmJvZHlQYXJ0cy5mb3JFYWNoKChwYXJ0LCBwKSA9PiB7XG4gICAgY29uc3QgbSA9IGJvZHlHcm91cHNbcF0gPz8gMCwgc3ViID0gcGFydC5tb2RlbHNbbV0sIGxvZHMgPSBtb2RlbC52dHg/LmJvZHlQYXJ0c1twXT8uW21dO1xuICAgIGlmICghc3ViIHx8ICFsb2RzPy5sZW5ndGgpIHJldHVybjtcbiAgICBsb2RzW01hdGgubWluKGxvZCwgbG9kcy5sZW5ndGggLSAxKV0hLm1lc2hlcy5mb3JFYWNoKChpZHgpID0+IHtcbiAgICAgIGlmICghaWR4Lmxlbmd0aCkgcmV0dXJuO1xuICAgICAgcy5tZXNoZXMrKzsgcy50cmlhbmdsZXMgKz0gaWR4Lmxlbmd0aCAvIDM7IHMudmVydGljZXMgKz0gbmV3IFNldChpZHgpLnNpemU7XG4gICAgfSk7XG4gIH0pO1xuICByZXR1cm4gcztcbn1cbiIsICIvKiogTW9kaWZpY2F0aW9uIGJpbmFpcmUgZGVzIGZpY2hpZXJzIGRlIG1vZFx1MDBFOGxlLiBMZXMgdGFibGVzIGV4aXN0YW50ZXMgc29udCBjb3JyaWdcdTAwRTllcyBzdXIgcGxhY2UgOyBsZXMgbm91dmVsbGVzIGNoYVx1MDBFRW5lcyBzb250IGFqb3V0XHUwMEU5ZXMgZW4gZmluIGRlIGZpY2hpZXIuICovXG5pbXBvcnQgdHlwZSB7IE1kbEZpbGUgfSBmcm9tICcuLi9jb3JlL21kbC50cyc7XG5pbXBvcnQgdHlwZSB7IFZ2ZEZpbGUgfSBmcm9tICcuLi9jb3JlL3Z2ZC50cyc7XG5pbXBvcnQgeyBoYWxmIH0gZnJvbSAnLi4vY29yZS92dGYudHMnO1xuaW1wb3J0IHR5cGUgeyBFZGl0ZWRBdHRhY2htZW50IH0gZnJvbSAnLi9hdHRhY2htZW50cy50cyc7XG5pbXBvcnQgdHlwZSB7IEhlYWRlckVkaXQgfSBmcm9tICcuL3FjLnRzJztcbmltcG9ydCB0eXBlIHsgU2VxdWVuY2VFZGl0IH0gZnJvbSAnLi9zdGF0ZS50cyc7XG5cbmV4cG9ydCBmdW5jdGlvbiBlbmNvZGVIYWxmKGY6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IHMgPSBmIDwgMCA/IDB4ODAwMCA6IDAsIGEgPSBNYXRoLm1pbig2NTUwNCwgTWF0aC5hYnMoZikpO1xuICBpZiAoYSA8IDIgKiogLTI0KSByZXR1cm4gcztcbiAgbGV0IGUgPSBNYXRoLm1heCgtMTQsIE1hdGguZmxvb3IoTWF0aC5sb2cyKGEpKSk7XG4gIGxldCBtID0gTWF0aC5yb3VuZCgoYSAvIDIgKiogZSkgKiAxMDI0KTtcbiAgaWYgKG0gPj0gMjA0OCkgeyBtID0gMTAyNDsgZSsrOyB9XG4gIHJldHVybiBtIDwgMTAyNCA/IHMgfCBtIDogcyB8ICgoZSArIDE1KSA8PCAxMCkgfCAobSAtIDEwMjQpO1xufVxuXG4vKiogUmFpc29uIHBvdXIgbGFxdWVsbGUgbCdcdTAwRTljaGVsbGUgbmUgcGV1dCBwYXMgXHUwMEVBdHJlIGNoYW5nXHUwMEU5ZSBzYW5zIHJlY29tcGlsYXRpb24sIG91IGNoYVx1MDBFRW5lIHZpZGUuICovXG5leHBvcnQgZnVuY3Rpb24gc2NhbGVCbG9ja2VyKG1kbDogTWRsRmlsZSk6IHN0cmluZyB7XG4gIGlmIChtZGwuaW5jbHVkZU1vZGVscy5sZW5ndGgpIHJldHVybiAnQ2UgbW9kXHUwMEU4bGUgZW1wcnVudGUgc2VzIGFuaW1hdGlvbnMgXHUwMEUwIGRcdTIwMTlhdXRyZXMgZmljaGllcnMsIHBhcnRhZ1x1MDBFOXMgYXZlYyBkXHUyMDE5YXV0cmVzIG1vZFx1MDBFOGxlcy4gU29uIHNxdWVsZXR0ZSBnYXJkZXJhaXQgc2EgdGFpbGxlIGRcdTIwMTlvcmlnaW5lLic7XG4gIGlmIChtZGwuYW5pbUJsb2Nrcy5sZW5ndGggPiAxKSByZXR1cm4gJ0xlcyBhbmltYXRpb25zIGRlIGNlIG1vZFx1MDBFOGxlIHNvbnQgZGFucyB1biBmaWNoaWVyIC5hbmkgc1x1MDBFOXBhclx1MDBFOSwgcXVpIG5lIHBldXQgcGFzIFx1MDBFQXRyZSByZWRpbWVuc2lvbm5cdTAwRTkgZGUgZmFcdTAwRTdvbiBzXHUwMEZCcmUuJztcbiAgaWYgKG1kbC5ib2R5UGFydHMuc29tZSgoYikgPT4gYi5tb2RlbHMuc29tZSgobSkgPT4gbS5tZXNoZXMuc29tZSgoaCkgPT4gaC5udW1GbGV4ZXMgPiAwKSkpKSByZXR1cm4gJ0NlIG1vZFx1MDBFOGxlIGNvbnRpZW50IGRlcyBleHByZXNzaW9ucyBkdSB2aXNhZ2UsIHF1aSBuZSBwZXV2ZW50IHBhcyBcdTAwRUF0cmUgcmVkaW1lbnNpb25uXHUwMEU5ZXMgc2FucyByZWNvbXBpbGF0aW9uLic7XG4gIHJldHVybiAnJztcbn1cblxuY29uc3QgVVNFRF9CWV9ISVRCT1ggPSAweDEwMCwgVVNFRF9CWV9BVFRBQ0hNRU5UID0gMHgyMDA7XG5cbmV4cG9ydCBpbnRlcmZhY2UgTWRsQ2hhbmdlcyB7IGhlYWRlcjogSGVhZGVyRWRpdCB8IG51bGw7IGF0dGFjaG1lbnRzOiByZWFkb25seSBFZGl0ZWRBdHRhY2htZW50W10gfCBudWxsOyBzY2FsZTogbnVtYmVyOyBuYW1lOiBzdHJpbmc7IG1hdGVyaWFsRGlyOiBzdHJpbmcgfCBudWxsOyBzZXF1ZW5jZXM6IFJlYWRvbmx5TWFwPG51bWJlciwgU2VxdWVuY2VFZGl0PjsgYm91bmRzOiB7IG1pbjogbnVtYmVyW107IG1heDogbnVtYmVyW10gfSB8IG51bGw7IGFuaU5hbWU6IHN0cmluZzsgfVxuXG5leHBvcnQgZnVuY3Rpb24gd3JpdGVNZGwobWRsOiBNZGxGaWxlLCBjOiBNZGxDaGFuZ2VzKTogVWludDhBcnJheSB7XG4gIGNvbnN0IHN0cmluZ3M6IFVpbnQ4QXJyYXlbXSA9IFtdLCBlbmMgPSBuZXcgVGV4dEVuY29kZXIoKTtcbiAgbGV0IGVuZCA9IChtZGwucmVhZGVyLmxlbmd0aCArIDMpICYgfjM7XG4gIGNvbnN0IGFwcGVuZCA9IChiOiBVaW50OEFycmF5KTogbnVtYmVyID0+IHsgY29uc3QgYXQgPSBlbmQ7IHN0cmluZ3MucHVzaChiKTsgZW5kICs9IGIubGVuZ3RoOyByZXR1cm4gYXQ7IH07XG4gIGNvbnN0IHRleHQgPSAoczogc3RyaW5nKTogbnVtYmVyID0+IGFwcGVuZChlbmMuZW5jb2RlKGAke3N9XFwwYCkpO1xuICBjb25zdCBoZWFkID0gbmV3IFVpbnQ4QXJyYXkoKG1kbC5yZWFkZXIubGVuZ3RoICsgMykgJiB+Myk7XG4gIGhlYWQuc2V0KG1kbC5yZWFkZXIuYnl0ZXMpO1xuICBjb25zdCB2ID0gbmV3IERhdGFWaWV3KGhlYWQuYnVmZmVyKSwgaTMyID0gKG86IG51bWJlcik6IG51bWJlciA9PiB2LmdldEludDMyKG8sIHRydWUpLCBzZXQgPSAobzogbnVtYmVyLCB4OiBudW1iZXIpOiB2b2lkID0+IHYuc2V0SW50MzIobywgeCwgdHJ1ZSk7XG4gIGlmIChjLnNjYWxlICE9PSAxKSBzY2FsZU1kbChtZGwsIHYsIGMuc2NhbGUpO1xuXG4gIGhlYWQuZmlsbCgwLCAxMiwgNzYpOyBoZWFkLnNldChlbmMuZW5jb2RlKGMubmFtZSkuc3ViYXJyYXkoMCwgNjMpLCAxMik7XG4gIC8qKiBMZSBtb3RldXIgbmUgY2FsY3VsZSBxdWUgbGVzIG9zIGRcdTAwRTljbGFyXHUwMEU5cyB1dGlsZXMgOiBpbCBmYXV0IHNpZ25hbGVyIGwnb3MgZXQgdG91cyBzZXMgcGFyZW50cy4gKi9cbiAgY29uc3QgdXNlID0gKGJvbmU6IG51bWJlciwgZmxhZzogbnVtYmVyKTogdm9pZCA9PiB7XG4gICAgZm9yIChsZXQgYiA9IGJvbmU7IGIgPj0gMDsgYiA9IG1kbC5ib25lc1tiXSEucGFyZW50KSB7XG4gICAgICBjb25zdCBmID0gaTMyKDE2MCkgKyBiICogMjE2ICsgMTYwLCBsaW4gPSBoMiA+IDAgJiYgaTMyKGgyICsgMTYpID8gaDIgKyBpMzIoaDIgKyAxNikgOiAwO1xuICAgICAgc2V0KGYsIGkzMihmKSB8IGZsYWcpO1xuICAgICAgaWYgKGxpbiAmJiBiIDwgaTMyKGxpbikpIHsgY29uc3QgZyA9IGxpbiArIGkzMihsaW4gKyA0KSArIGIgKiA0OyBzZXQoZywgaTMyKGcpIHwgZmxhZyk7IH1cbiAgICB9XG4gIH07XG4gIGNvbnN0IGgyID0gaTMyKDQwMCksIG9yaWdpbmFsID0gbmV3IERhdGFWaWV3KG1kbC5yZWFkZXIuYnl0ZXMuYnVmZmVyLCBtZGwucmVhZGVyLmJ5dGVzLmJ5dGVPZmZzZXQpO1xuICBpZiAoaDIgPiAwICYmIGkzMihoMiArIDIwKSA+IDApIHNldChoMiArIDIwLCB0ZXh0KGMubmFtZSkgLSBoMik7XG4gIGlmIChjLmFuaU5hbWUpIHNldCgzNDgsIHRleHQoYy5hbmlOYW1lKSk7XG4gIGlmIChjLmJvdW5kcykgZm9yIChjb25zdCBbbywgc2lkZSwgZl0gb2YgW1sxMDQsICdtaW4nLCBNYXRoLm1pbl0sIFsxMTYsICdtYXgnLCBNYXRoLm1heF0sIFsxMjgsICdtaW4nLCBNYXRoLm1pbl0sIFsxNDAsICdtYXgnLCBNYXRoLm1heF1dIGFzIGNvbnN0KSB7XG4gICAgLy8gVW5lIGJvXHUwMEVFdGUgZGUgZFx1MDBFOWNvdXBlIG51bGxlIHNpZ25pZmllIFx1MDBBQiB1dGlsaXNlciBsJ2F1dHJlIFx1MDBCQiA6IG9uIGxhIGxhaXNzZSB0ZWxsZSBxdWVsbGUuXG4gICAgaWYgKG8gPj0gMTI4ICYmIFswLCAxLCAyLCAzLCA0LCA1XS5ldmVyeSgoaykgPT4gdi5nZXRGbG9hdDMyKDEyOCArIGsgKiA0LCB0cnVlKSA9PT0gMCkpIGNvbnRpbnVlO1xuICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB2LnNldEZsb2F0MzIobyArIGsgKiA0LCBmKHYuZ2V0RmxvYXQzMihvICsgayAqIDQsIHRydWUpLCBjLmJvdW5kc1tzaWRlXVtrXSEpLCB0cnVlKTtcbiAgfVxuICBmb3IgKGNvbnN0IFtpLCBlXSBvZiBjLnNlcXVlbmNlcykge1xuICAgIGNvbnN0IHNlcSA9IGkzMigxOTIpICsgaSAqIDIxMiwgZGVzYyA9IG1kbC5zZXF1ZW5jZXNbaV07XG4gICAgaWYgKCFkZXNjKSBjb250aW51ZTtcbiAgICBjb25zdCBmbGFnID0gKG86IG51bWJlcik6IHZvaWQgPT4gc2V0KG8sIGUubG9vcCA/IGkzMihvKSB8IDEgOiBpMzIobykgJiB+MSk7XG4gICAgZmxhZyhzZXEgKyAxMik7XG4gICAgLy8gTGEgY2FkZW5jZSBzZSBsaXQgZGFucyBsZSBmaWNoaWVyIGQnb3JpZ2luZSA6IGwnYXBlclx1MDBFN3UgbW9kaWZpZSBsZXMgdmFsZXVycyBlbiBtXHUwMEU5bW9pcmUuXG4gICAgZm9yIChjb25zdCBhIG9mIG5ldyBTZXQoZGVzYy5ibGVuZHMpKSB7IGNvbnN0IGFuaW0gPSBtZGwuYW5pbWF0aW9uc1thXTsgaWYgKGFuaW0pIHsgdi5zZXRGbG9hdDMyKGFuaW0ub2Zmc2V0ICsgOCwgb3JpZ2luYWwuZ2V0RmxvYXQzMihhbmltLm9mZnNldCArIDgsIHRydWUpICogZS5zcGVlZCwgdHJ1ZSk7IGZsYWcoYW5pbS5vZmZzZXQgKyAxMik7IH0gfVxuICB9XG4gIGlmIChjLmhlYWRlcikge1xuICAgIGNvbnN0IGhkID0gYy5oZWFkZXI7XG4gICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHsgdi5zZXRGbG9hdDMyKDgwICsgayAqIDQsIGhkLmV5ZVtrXSEgKiBjLnNjYWxlLCB0cnVlKTsgdi5zZXRGbG9hdDMyKDkyICsgayAqIDQsIGhkLmlsbHVtW2tdISAqIGMuc2NhbGUsIHRydWUpOyB9XG4gICAgY29uc3Qgb2xkID0gbWRsLnJlYWRlci5jc3RyKG1kbC5yZWFkZXIuaTMyKDMwOCkpO1xuICAgIGlmIChoZC5zdXJmYWNlUHJvcCAhPT0gb2xkKSB7XG4gICAgICBjb25zdCBhdCA9IHRleHQoaGQuc3VyZmFjZVByb3ApO1xuICAgICAgc2V0KDMwOCwgYXQpO1xuICAgICAgLy8gTGVzIG9zIHNhbnMgbWF0aVx1MDBFOHJlIHBhcnRpY3VsaVx1MDBFOHJlIHBvcnRlbnQgY2VsbGUgZHUgbW9kXHUwMEU4bGUuXG4gICAgICBmb3IgKGNvbnN0IGIgb2YgbWRsLmJvbmVzKSBpZiAoYi5zdXJmYWNlUHJvcCA9PT0gb2xkKSB7IGNvbnN0IG8gPSBpMzIoMTYwKSArIGIuaW5kZXggKiAyMTY7IHNldChvICsgMTc2LCBhdCAtIG8pOyB9XG4gICAgfVxuICAgIGlmIChpMzIoMTcyKSA+IDApIHtcbiAgICAgIGNvbnN0IG8gPSBpMzIoMTc2KSwgbmFtZXMgPSBoZC5ib3hlcy5tYXAoKGIpID0+IChiLm5hbWUgPyB0ZXh0KGIubmFtZSkgOiAwKSk7XG4gICAgICBhcHBlbmQobmV3IFVpbnQ4QXJyYXkoKDQgLSAoZW5kICUgNCkpICUgNCkpO1xuICAgICAgY29uc3QgYXQgPSBlbmQsIHRhYmxlID0gbmV3IFVpbnQ4QXJyYXkoaGQuYm94ZXMubGVuZ3RoICogNjgpLCB0ID0gbmV3IERhdGFWaWV3KHRhYmxlLmJ1ZmZlcik7XG4gICAgICBoZC5ib3hlcy5mb3JFYWNoKChiLCBpKSA9PiB7XG4gICAgICAgIGNvbnN0IHAgPSBpICogNjg7XG4gICAgICAgIHQuc2V0SW50MzIocCwgYi5ib25lLCB0cnVlKTsgdC5zZXRJbnQzMihwICsgNCwgYi5ncm91cCwgdHJ1ZSk7XG4gICAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7IHQuc2V0RmxvYXQzMihwICsgOCArIGsgKiA0LCBiLm1pbltrXSEgKiBjLnNjYWxlLCB0cnVlKTsgdC5zZXRGbG9hdDMyKHAgKyAyMCArIGsgKiA0LCBiLm1heFtrXSEgKiBjLnNjYWxlLCB0cnVlKTsgfVxuICAgICAgICBpZiAobmFtZXNbaV0pIHQuc2V0SW50MzIocCArIDMyLCBuYW1lc1tpXSEgLSAoYXQgKyBwKSwgdHJ1ZSk7XG4gICAgICAgIHVzZShiLmJvbmUsIFVTRURfQllfSElUQk9YKTtcbiAgICAgIH0pO1xuICAgICAgYXBwZW5kKHRhYmxlKTtcbiAgICAgIHNldChvICsgNCwgaGQuYm94ZXMubGVuZ3RoKTsgc2V0KG8gKyA4LCBhdCAtIG8pO1xuICAgIH1cbiAgfVxuICBpZiAoYy5tYXRlcmlhbERpciB8fCBjLmhlYWRlcikge1xuICAgIC8vIExlIG5vdXZlYXUgZG9zc2llciBwYXNzZSBlbiBwcmVtaWVyIDogbGVzIG1hdFx1MDBFOXJpYXV4IG5vbiBtb2RpZmlcdTAwRTlzIHJlc3RlbnQgdHJvdXZcdTAwRTlzIGRhbnMgY2V1eCBkJ29yaWdpbmUuXG4gICAgY29uc3QgbiA9IGkzMigyMTIpLCBvbGQgPSBpMzIoMjE2KSwgZm9sZGVyID0gKGQ6IHN0cmluZyk6IG51bWJlciA9PiB0ZXh0KGQgPyBgJHtkLnJlcGxhY2UoL1xcLyskLywgJycpLnJlcGxhY2UoL1xcLy9nLCAnXFxcXCcpfVxcXFxgIDogJycpO1xuICAgIGNvbnN0IGRpcnMgPSBbLi4uKGMubWF0ZXJpYWxEaXIgPyBbZm9sZGVyKGMubWF0ZXJpYWxEaXIpXSA6IFtdKSwgLi4uKGMuaGVhZGVyID8gYy5oZWFkZXIuY2RNYXRlcmlhbHMubWFwKGZvbGRlcikgOiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBrKSA9PiBpMzIob2xkICsgayAqIDQpKSldO1xuICAgIGNvbnN0IHBhZCA9ICg0IC0gKGVuZCAlIDQpKSAlIDQ7XG4gICAgYXBwZW5kKG5ldyBVaW50OEFycmF5KHBhZCkpO1xuICAgIHNldCgyMTIsIGRpcnMubGVuZ3RoKTsgc2V0KDIxNiwgYXBwZW5kKG5ldyBVaW50OEFycmF5KEludDMyQXJyYXkuZnJvbShkaXJzKS5idWZmZXIpKSk7XG4gIH1cbiAgaWYgKGMuYXR0YWNobWVudHMpIHtcbiAgICBjb25zdCBvbGQgPSBpMzIoMjQ0KSwgbmFtZXMgPSBjLmF0dGFjaG1lbnRzLm1hcCgoYSkgPT4geyBjb25zdCBvID0gb2xkICsgYS5zb3VyY2UgKiA5MjsgcmV0dXJuIGEuc291cmNlID49IDAgPyBvICsgaTMyKG8pIDogdGV4dChhLm5hbWUpOyB9KTtcbiAgICBhcHBlbmQobmV3IFVpbnQ4QXJyYXkoKDQgLSAoZW5kICUgNCkpICUgNCkpO1xuICAgIGNvbnN0IGF0ID0gZW5kLCB0YWJsZSA9IG5ldyBVaW50OEFycmF5KGMuYXR0YWNobWVudHMubGVuZ3RoICogOTIpLCB0ID0gbmV3IERhdGFWaWV3KHRhYmxlLmJ1ZmZlcik7XG4gICAgYy5hdHRhY2htZW50cy5mb3JFYWNoKChhLCBpKSA9PiB7XG4gICAgICBjb25zdCBvID0gaSAqIDkyO1xuICAgICAgaWYgKGEuc291cmNlID49IDApIHRhYmxlLnNldChoZWFkLnN1YmFycmF5KG9sZCArIGEuc291cmNlICogOTIsIG9sZCArIGEuc291cmNlICogOTIgKyA5MiksIG8pO1xuICAgICAgdC5zZXRJbnQzMihvLCBuYW1lc1tpXSEgLSAoYXQgKyBvKSwgdHJ1ZSk7IHQuc2V0SW50MzIobyArIDgsIGEuYm9uZSwgdHJ1ZSk7XG4gICAgICBhLmxvY2FsLmZvckVhY2goKHgsIGspID0+IHQuc2V0RmxvYXQzMihvICsgMTIgKyBrICogNCwgayAlIDQgPT09IDMgPyB4ICogYy5zY2FsZSA6IHgsIHRydWUpKTtcbiAgICAgIHVzZShhLmJvbmUsIFVTRURfQllfQVRUQUNITUVOVCk7XG4gICAgfSk7XG4gICAgYXBwZW5kKHRhYmxlKTtcbiAgICBzZXQoMjQwLCBjLmF0dGFjaG1lbnRzLmxlbmd0aCk7IHNldCgyNDQsIGF0KTtcbiAgfVxuICBzZXQoNzYsIGVuZCk7XG4gIGNvbnN0IG91dCA9IG5ldyBVaW50OEFycmF5KGVuZCk7XG4gIG91dC5zZXQoaGVhZCk7XG4gIGxldCBhdCA9IGhlYWQubGVuZ3RoO1xuICBmb3IgKGNvbnN0IHMgb2Ygc3RyaW5ncykgeyBvdXQuc2V0KHMsIGF0KTsgYXQgKz0gcy5sZW5ndGg7IH1cbiAgcmV0dXJuIG91dDtcbn1cblxuZnVuY3Rpb24gc2NhbGVNZGwobWRsOiBNZGxGaWxlLCB2OiBEYXRhVmlldywgazogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IGkzMiA9IChvOiBudW1iZXIpOiBudW1iZXIgPT4gdi5nZXRJbnQzMihvLCB0cnVlKSwgZG9uZSA9IG5ldyBTZXQ8bnVtYmVyPigpO1xuICAvLyBDZXJ0YWluZXMgdGFibGVzIHNvbnQgcGFydGFnXHUwMEU5ZXMgZW50cmUgcGx1c2lldXJzIFx1MDBFOWxcdTAwRTltZW50cyA6IGNoYXF1ZSB2YWxldXIgbidlc3QgbW9kaWZpXHUwMEU5ZSBxdSd1bmUgZm9pcy5cbiAgY29uc3QgbXVsID0gKG86IG51bWJlciwgbiA9IDEsIHN0cmlkZSA9IDQpOiB2b2lkID0+IHsgZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYXQgPSBvICsgaSAqIHN0cmlkZTsgaWYgKCFkb25lLmhhcyhhdCkpIHsgZG9uZS5hZGQoYXQpOyB2LnNldEZsb2F0MzIoYXQsIHYuZ2V0RmxvYXQzMihhdCwgdHJ1ZSkgKiBrLCB0cnVlKTsgfSB9IH07XG4gIGNvbnN0IGVhY2ggPSAoY291bnQ6IG51bWJlciwgYXQ6IG51bWJlciwgc3RyaWRlOiBudW1iZXIsIGY6IChvOiBudW1iZXIpID0+IHZvaWQpOiB2b2lkID0+IHsgZm9yIChsZXQgaSA9IDA7IGkgPCBpMzIoY291bnQpOyBpKyspIGYoaTMyKGF0KSArIGkgKiBzdHJpZGUpOyB9O1xuICBtdWwoODAsIDE4KTtcbiAgZWFjaCgxNTYsIDE2MCwgMjE2LCAobykgPT4geyBtdWwobyArIDMyLCAzKTsgbXVsKG8gKyA3MiwgMyk7IG11bChvICsgMTA4LCAzLCAxNik7IH0pO1xuICBmb3IgKGNvbnN0IGIgb2YgbWRsLmJvbmVzKSB7XG4gICAgY29uc3QgcCA9IGIucHJvY09mZnNldDtcbiAgICBpZiAoIXApIGNvbnRpbnVlO1xuICAgIGlmIChiLnByb2NUeXBlID09PSAxKSBtdWwocCArIDgsIDE4KTtcbiAgICBlbHNlIGlmIChiLnByb2NUeXBlID09PSAyKSBmb3IgKGxldCBpID0gMDsgaSA8IGkzMihwICsgNCk7IGkrKykgbXVsKHAgKyBpMzIocCArIDgpICsgaSAqIDQ4ICsgMjAsIDMpO1xuICAgIGVsc2UgaWYgKGIucHJvY1R5cGUgPT09IDMgfHwgYi5wcm9jVHlwZSA9PT0gNCkgbXVsKHAgKyAzMiwgMyk7XG4gICAgZWxzZSBpZiAoYi5wcm9jVHlwZSA9PT0gNSkgZm9yIChjb25zdCBmIG9mIFsxLCAyMSwgMjIsIDI0LCAyNSwgMjcsIDI4XSkgbXVsKHAgKyBmICogNCk7XG4gIH1cbiAgZWFjaCgxNzIsIDE3NiwgMTIsIChvKSA9PiB7IGZvciAobGV0IGkgPSAwOyBpIDwgaTMyKG8gKyA0KTsgaSsrKSBtdWwobyArIGkzMihvICsgOCkgKyBpICogNjggKyA4LCA2KTsgfSk7XG4gIGVhY2goMjQwLCAyNDQsIDkyLCAobykgPT4gbXVsKG8gKyAyNCwgMywgMTYpKTtcbiAgZWFjaCgxODgsIDE5MiwgMjEyLCAobykgPT4gbXVsKG8gKyAzMiwgNikpO1xuICBlYWNoKDIzMiwgMjM2LCAxNiwgKHBhcnQpID0+IHtcbiAgICBmb3IgKGxldCBtID0gMDsgbSA8IGkzMihwYXJ0ICsgNCk7IG0rKykge1xuICAgICAgY29uc3QgbyA9IHBhcnQgKyBpMzIocGFydCArIDEyKSArIG0gKiAxNDg7XG4gICAgICBtdWwobyArIDY4KTtcbiAgICAgIGZvciAobGV0IGggPSAwOyBoIDwgaTMyKG8gKyA3Mik7IGgrKykgbXVsKG8gKyBpMzIobyArIDc2KSArIGggKiAxMTYgKyAzNiwgMyk7XG4gICAgICBmb3IgKGxldCBlID0gMDsgZSA8IGkzMihvICsgMTAwKTsgZSsrKSB7IGNvbnN0IHkgPSBvICsgaTMyKG8gKyAxMDQpICsgZSAqIDE3MjsgbXVsKHkgKyA4LCAzKTsgbXVsKHkgKyAyMCwgMik7IHYuc2V0RmxvYXQzMih5ICsgNjAsIHYuZ2V0RmxvYXQzMih5ICsgNjAsIHRydWUpIC8gaywgdHJ1ZSk7IH1cbiAgICB9XG4gIH0pO1xuICBmb3IgKGNvbnN0IGEgb2YgbWRsLmFuaW1hdGlvbnMpIHtcbiAgICBjb25zdCBvID0gYS5vZmZzZXQ7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBpMzIobyArIDIwKTsgaSsrKSB7IGNvbnN0IG0gPSBvICsgaTMyKG8gKyAyNCkgKyBpICogNDQ7IG11bChtICsgOCwgMik7IG11bChtICsgMzIsIDMpOyB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkzMihvICsgNjQpICYmIGkgPCBpMzIobyArIDYwKTsgaSsrKSB7XG4gICAgICBjb25zdCByID0gbyArIGkzMihvICsgNjQpICsgaSAqIDE1MjtcbiAgICAgIG11bChyICsgMjAsIDYpO1xuICAgICAgaWYgKGkzMihyICsgNjApKSBtdWwociArIGkzMihyICsgNjApLCAzKTtcbiAgICB9XG4gICAgaWYgKGEuZGlzYWJsZWQpIGNvbnRpbnVlO1xuICAgIGNvbnN0IHN0YXJ0cyA9IGEuc2VjdGlvbkZyYW1lcyA+IDAgPyBBcnJheS5mcm9tKHsgbGVuZ3RoOiBNYXRoLmZsb29yKGEubnVtRnJhbWVzIC8gYS5zZWN0aW9uRnJhbWVzKSArIDIgfSwgKF8sIHMpID0+IG8gKyBhLnNlY3Rpb25JbmRleCArIHMgKiA4KS5tYXAoKHMpID0+IChpMzIocykgPT09IDAgPyBvICsgaTMyKHMgKyA0KSA6IC0xKSkgOiBbYS5hbmltQmxvY2sgPT09IDAgPyBvICsgYS5hbmltSW5kZXggOiAtMV07XG4gICAgZm9yIChsZXQgdCBvZiBzdGFydHMpIGZvciAobGV0IGd1YXJkID0gMDsgdCA+PSAwICYmIGd1YXJkIDwgNTEyICYmIHQgKyA0IDw9IHYuYnl0ZUxlbmd0aDsgZ3VhcmQrKykge1xuICAgICAgY29uc3QgZmxhZ3MgPSB2LmdldFVpbnQ4KHQgKyAxKSwgbmV4dCA9IHYuZ2V0SW50MTYodCArIDIsIHRydWUpO1xuICAgICAgaWYgKHYuZ2V0VWludDgodCkgPT09IDI1NSkgYnJlYWs7XG4gICAgICBpZiAoZmxhZ3MgJiAxKSBmb3IgKGxldCBjID0gMCwgcCA9IHQgKyA0ICsgKGZsYWdzICYgMiA/IDYgOiAwKSArIChmbGFncyAmIDB4MjAgPyA4IDogMCk7IGMgPCAzOyBjKyssIHAgKz0gMikgaWYgKCFkb25lLmhhcyhwKSkgeyBkb25lLmFkZChwKTsgdi5zZXRVaW50MTYocCwgZW5jb2RlSGFsZihoYWxmKHYuZ2V0VWludDE2KHAsIHRydWUpKSAqIGspLCB0cnVlKTsgfVxuICAgICAgaWYgKCFuZXh0KSBicmVhaztcbiAgICAgIHQgKz0gbmV4dDtcbiAgICB9XG4gIH1cbiAgY29uc3QgaDIgPSBpMzIoNDAwKSwgbGluID0gaDIgPiAwID8gaTMyKGgyICsgMTYpIDogMDtcbiAgaWYgKGxpbikgeyBjb25zdCBsID0gaDIgKyBsaW4sIG4gPSBpMzIobCk7IG11bChsICsgaTMyKGwgKyAxMiksIG4gKiAzKTsgbXVsKGwgKyBpMzIobCArIDI4KSwgbiAqIDMpOyBmb3IgKGxldCBiID0gMDsgYiA8IG47IGIrKykgbXVsKGwgKyBpMzIobCArIDI0KSArIGIgKiA0OCArIDEyLCAzLCAxNik7IH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHdyaXRlVnZkKG9yaWdpbmFsOiBVaW50OEFycmF5LCB2dmQ6IFZ2ZEZpbGUsIHBvc2l0aW9uczogRmxvYXQzMkFycmF5LCBub3JtYWxzOiBGbG9hdDMyQXJyYXksIHNjYWxlOiBudW1iZXIpOiBVaW50OEFycmF5IHtcbiAgY29uc3Qgb3V0ID0gb3JpZ2luYWwuc2xpY2UoKSwgdiA9IG5ldyBEYXRhVmlldyhvdXQuYnVmZmVyKTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCB2dmQuY291bnQ7IGkrKykgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHtcbiAgICB2LnNldEZsb2F0MzIodnZkLnZlcnRleFN0YXJ0ICsgdnZkLnNvdXJjZUluZGV4W2ldISAqIDQ4ICsgMTYgKyBrICogNCwgcG9zaXRpb25zW2kgKiAzICsga10hICogc2NhbGUsIHRydWUpO1xuICAgIHYuc2V0RmxvYXQzMih2dmQudmVydGV4U3RhcnQgKyB2dmQuc291cmNlSW5kZXhbaV0hICogNDggKyAyOCArIGsgKiA0LCBub3JtYWxzW2kgKiAzICsga10hLCB0cnVlKTtcbiAgfVxuICByZXR1cm4gb3V0O1xufVxuXG4vKiogUmVtcGxhY2UgbGEgbWF0aVx1MDBFOHJlIGRhbnMgbGUgdGV4dGUgcGxhY1x1MDBFOSBcdTAwRTAgbGEgZmluIGR1IC5waHkuICovXG5leHBvcnQgZnVuY3Rpb24gcmVuYW1lU3VyZmFjZShvcmlnaW5hbDogVWludDhBcnJheSwgZnJvbTogc3RyaW5nLCB0bzogc3RyaW5nKTogVWludDhBcnJheSB7XG4gIGNvbnN0IHYgPSBuZXcgRGF0YVZpZXcob3JpZ2luYWwuYnVmZmVyLCBvcmlnaW5hbC5ieXRlT2Zmc2V0LCBvcmlnaW5hbC5ieXRlTGVuZ3RoKTtcbiAgbGV0IGF0ID0gdi5nZXRJbnQzMigwLCB0cnVlKTtcbiAgZm9yIChsZXQgcyA9IHYuZ2V0SW50MzIoOCwgdHJ1ZSk7IHMgPiAwOyBzLS0pIGF0ICs9IDQgKyB2LmdldEludDMyKGF0LCB0cnVlKTtcbiAgbGV0IHQgPSAnJztcbiAgZm9yIChjb25zdCBiIG9mIG9yaWdpbmFsLnN1YmFycmF5KGF0KSkgdCArPSBTdHJpbmcuZnJvbUNoYXJDb2RlKGIpO1xuICBjb25zdCBuZXh0ID0gdC5yZXBsYWNlKC8oXCJzdXJmYWNlcHJvcFwiXFxzK1wiKShbXlwiXSopKFwiKS9naSwgKG0sIGE6IHN0cmluZywgbmFtZTogc3RyaW5nLCB6OiBzdHJpbmcpID0+IChuYW1lLnRvTG93ZXJDYXNlKCkgPT09IGZyb20udG9Mb3dlckNhc2UoKSA/IGEgKyB0byArIHogOiBtKSk7XG4gIGNvbnN0IG91dCA9IG5ldyBVaW50OEFycmF5KGF0ICsgbmV4dC5sZW5ndGgpO1xuICBvdXQuc2V0KG9yaWdpbmFsLnN1YmFycmF5KDAsIGF0KSk7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgbmV4dC5sZW5ndGg7IGkrKykgb3V0W2F0ICsgaV0gPSBuZXh0LmNoYXJDb2RlQXQoaSk7XG4gIHJldHVybiBvdXQ7XG59XG5cbi8qKiBNZXQgXHUwMEUwIGwnXHUwMEU5Y2hlbGxlIGxlcyB2b2x1bWVzIGRlIGNvbGxpc2lvbiAocG9pbnRzLCBzcGhcdTAwRThyZXMgZW5nbG9iYW50ZXMgZXQgaW5lcnRpZSkuICovXG5leHBvcnQgZnVuY3Rpb24gc2NhbGVQaHkob3JpZ2luYWw6IFVpbnQ4QXJyYXksIGs6IG51bWJlcik6IFVpbnQ4QXJyYXkge1xuICBjb25zdCBvdXQgPSBvcmlnaW5hbC5zbGljZSgpLCB2ID0gbmV3IERhdGFWaWV3KG91dC5idWZmZXIpLCBpMzIgPSAobzogbnVtYmVyKTogbnVtYmVyID0+IHYuZ2V0SW50MzIobywgdHJ1ZSksIGRvbmUgPSBuZXcgU2V0PG51bWJlcj4oKTtcbiAgY29uc3QgbXVsID0gKG86IG51bWJlciwgZiA9IGspOiB2b2lkID0+IHsgaWYgKCFkb25lLmhhcyhvKSkgeyBkb25lLmFkZChvKTsgdi5zZXRGbG9hdDMyKG8sIHYuZ2V0RmxvYXQzMihvLCB0cnVlKSAqIGYsIHRydWUpOyB9IH07XG4gIGxldCBhdCA9IGkzMigwKTtcbiAgZm9yIChsZXQgcyA9IDA7IHMgPCBpMzIoOCk7IHMrKykge1xuICAgIGNvbnN0IHNpemUgPSBpMzIoYXQpLCBzdGFydCA9IGF0ICsgNCwgdnBoeSA9IHYuZ2V0VWludDMyKHN0YXJ0LCB0cnVlKSA9PT0gMHg1OTQ4NTA1NjtcbiAgICBhdCA9IHN0YXJ0ICsgc2l6ZTtcbiAgICBpZiAodnBoeSAmJiB2LmdldEludDE2KHN0YXJ0ICsgNiwgdHJ1ZSkgIT09IDApIHRocm93IG5ldyBFcnJvcignVm9sdW1lcyBkZSBjb2xsaXNpb24gZFx1MjAxOXVuIHR5cGUgbm9uIG1vZGlmaWFibGUuJyk7XG4gICAgaWYgKHZwaHkpIGZvciAobGV0IGMgPSAwOyBjIDwgMzsgYysrKSBtdWwoc3RhcnQgKyAxMiArIGMgKiA0LCAxKTtcbiAgICBjb25zdCBzdXJmYWNlID0gc3RhcnQgKyAodnBoeSA/IDI4IDogMCksIHN0YWNrID0gW3N1cmZhY2UgKyBpMzIoc3VyZmFjZSArIDMyKV07XG4gICAgZm9yIChsZXQgYyA9IDA7IGMgPCAzOyBjKyspIHsgbXVsKHN1cmZhY2UgKyBjICogNCk7IG11bChzdXJmYWNlICsgMTIgKyBjICogNCwgayAqIGspOyB9XG4gICAgbXVsKHN1cmZhY2UgKyAyNCk7XG4gICAgd2hpbGUgKHN0YWNrLmxlbmd0aCkge1xuICAgICAgY29uc3Qgbm9kZSA9IHN0YWNrLnBvcCgpISwgcmlnaHQgPSBpMzIobm9kZSk7XG4gICAgICBmb3IgKGxldCBjID0gMDsgYyA8IDQ7IGMrKykgbXVsKG5vZGUgKyA4ICsgYyAqIDQpO1xuICAgICAgaWYgKHJpZ2h0KSBzdGFjay5wdXNoKG5vZGUgKyByaWdodCwgbm9kZSArIDI4KTtcbiAgICAgIGlmICghaTMyKG5vZGUgKyA0KSkgY29udGludWU7XG4gICAgICBjb25zdCBsZWRnZSA9IG5vZGUgKyBpMzIobm9kZSArIDQpLCBwb2ludHMgPSBsZWRnZSArIGkzMihsZWRnZSk7XG4gICAgICBmb3IgKGxldCB0ID0gMDsgdCA8IHYuZ2V0SW50MTYobGVkZ2UgKyAxMiwgdHJ1ZSk7IHQrKykgZm9yIChsZXQgZSA9IDA7IGUgPCAzOyBlKyspIHsgY29uc3QgcCA9IHBvaW50cyArICh2LmdldFVpbnQzMihsZWRnZSArIDIwICsgdCAqIDE2ICsgZSAqIDQsIHRydWUpICYgMHhmZmZmKSAqIDE2OyBmb3IgKGxldCBjID0gMDsgYyA8IDM7IGMrKykgbXVsKHAgKyBjICogNCk7IH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cbiIsICIvKiogTGVjdHVyZSBkZXMgbWF0XHUwMEU5cmlhdXggLnZtdCwgeSBjb21wcmlzIGwnaFx1MDBFOXJpdGFnZSBcdTAwQUIgcGF0Y2ggXHUwMEJCLiAqL1xuaW1wb3J0IHsgZGVjb2RlVGV4dCB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IHBhcnNlS2V5VmFsdWVzLCB0eXBlIEtleVZhbHVlcyB9IGZyb20gJy4va2V5dmFsdWVzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBWbXQgeyBzaGFkZXI6IHN0cmluZzsgcGFyYW1zOiBNYXA8c3RyaW5nLCBzdHJpbmc+OyAvKiogTWF0XHUwMEU5cmlhdSBwYXJlbnQgZCd1biBcdTAwQUJcdTAwQTBwYXRjaFx1MDBBMFx1MDBCQi4gKi8gaW5jbHVkZT86IHN0cmluZzsgcHJveGllczogc3RyaW5nW107IHRleHQ6IHN0cmluZzsgfVxuXG5leHBvcnQgY29uc3Qgbm9ybWFsaXplTWF0ZXJpYWxQYXRoID0gKHA6IHN0cmluZyk6IHN0cmluZyA9PlxuICBwLnRvTG93ZXJDYXNlKCkucmVwbGFjZSgvXFxcXC9nLCAnLycpLnJlcGxhY2UoL1xcLysvZywgJy8nKS5yZXBsYWNlKC9eXFwvLywgJycpLnJlcGxhY2UoL15tYXRlcmlhbHNcXC8vLCAnJykucmVwbGFjZSgvXFwuKHZtdHx2dGYpJC8sICcnKTtcblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlVm10KGJ5dGVzOiBVaW50OEFycmF5KTogVm10IHwgbnVsbCB7XG4gIGNvbnN0IHRleHQgPSBkZWNvZGVUZXh0KGJ5dGVzKTtcbiAgY29uc3Qgcm9vdCA9IHBhcnNlS2V5VmFsdWVzKHRleHQpLmZpbmQoKGUpID0+IHR5cGVvZiBlWzFdICE9PSAnc3RyaW5nJyk7XG4gIGlmICghcm9vdCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHBhcmFtcyA9IG5ldyBNYXA8c3RyaW5nLCBzdHJpbmc+KCksIHByb3hpZXM6IHN0cmluZ1tdID0gW107XG4gIGxldCBpbmNsdWRlOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGNvbnN0IGNvbGxlY3QgPSAoa3Y6IEtleVZhbHVlcyk6IHZvaWQgPT4ge1xuICAgIGZvciAoY29uc3QgW3Jhd0tleSwgdmFsdWVdIG9mIGt2KSB7XG4gICAgICBjb25zdCBrZXkgPSByYXdLZXkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmICh0eXBlb2YgdmFsdWUgPT09ICdzdHJpbmcnKSB7XG4gICAgICAgIGlmIChrZXkgPT09ICdpbmNsdWRlJykgaW5jbHVkZSA9IHZhbHVlO1xuICAgICAgICBlbHNlIHBhcmFtcy5zZXQoa2V5LnJlcGxhY2UoL15cXD8/LywgJycpLCB2YWx1ZSk7XG4gICAgICB9IGVsc2UgaWYgKGtleSA9PT0gJ2luc2VydCcgfHwga2V5ID09PSAncmVwbGFjZScpIGNvbGxlY3QodmFsdWUpO1xuICAgICAgZWxzZSBpZiAoa2V5ID09PSAncHJveGllcycpIGZvciAoY29uc3QgcCBvZiB2YWx1ZSkgcHJveGllcy5wdXNoKHBbMF0pO1xuICAgICAgLy8gQmxvY3MgZGUgcmVwbGkgcGFyIG5pdmVhdSBEaXJlY3RYIDogb24gZ2FyZGUgbGEgdmFyaWFudGUgRFg5IChjZWxsZSBkZSBDU1MgYXVqb3VyZCdodWkpLlxuICAgICAgZWxzZSBpZiAoL14oPj0/ZHg5MHwuKl9keDl8LipfaGRyX2R4OSkkLy50ZXN0KGtleSkpIGZvciAoY29uc3QgW2ssIHZdIG9mIHZhbHVlKSBpZiAodHlwZW9mIHYgPT09ICdzdHJpbmcnICYmICFwYXJhbXMuaGFzKGsudG9Mb3dlckNhc2UoKSkpIHBhcmFtcy5zZXQoay50b0xvd2VyQ2FzZSgpLCB2KTtcbiAgICB9XG4gIH07XG4gIGNvbGxlY3Qocm9vdFsxXSBhcyBLZXlWYWx1ZXMpO1xuICByZXR1cm4geyBzaGFkZXI6IHJvb3RbMF0sIHBhcmFtcywgcHJveGllcywgdGV4dCwgLi4uKGluY2x1ZGUgIT09IHVuZGVmaW5lZCAmJiB7IGluY2x1ZGUgfSkgfTtcbn1cblxuLyoqIEZ1c2lvbm5lIHVuIHBhdGNoIGF2ZWMgc29uIHBhcmVudCA6IGxlcyB2YWxldXJzIGR1IHBhdGNoIGwnZW1wb3J0ZW50LiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1lcmdlUGF0Y2gocGF0Y2g6IFZtdCwgcGFyZW50OiBWbXQpOiBWbXQge1xuICByZXR1cm4geyBzaGFkZXI6IHBhcmVudC5zaGFkZXIsIHBhcmFtczogbmV3IE1hcChbLi4ucGFyZW50LnBhcmFtcywgLi4ucGF0Y2gucGFyYW1zXSksIHByb3hpZXM6IFsuLi5wYXJlbnQucHJveGllcywgLi4ucGF0Y2gucHJveGllc10sIHRleHQ6IHBhdGNoLnRleHQsIC4uLihwYXJlbnQuaW5jbHVkZSAhPT0gdW5kZWZpbmVkICYmIHsgaW5jbHVkZTogcGFyZW50LmluY2x1ZGUgfSkgfTtcbn1cblxuZXhwb3J0IGNvbnN0IHZtdEZsYWcgPSAodjogVm10LCBrZXk6IHN0cmluZyk6IGJvb2xlYW4gPT4gKHBhcnNlRmxvYXQodi5wYXJhbXMuZ2V0KGtleSkgPz8gJzAnKSB8fCAwKSAhPT0gMDtcbmV4cG9ydCBmdW5jdGlvbiB2bXROdW1iZXIodjogVm10LCBrZXk6IHN0cmluZywgZmFsbGJhY2s6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IG4gPSBwYXJzZUZsb2F0KCh2LnBhcmFtcy5nZXQoa2V5KSA/PyAnJykucmVwbGFjZSgvXltbe1xcc10rLywgJycpKTtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZShuKSA/IG4gOiBmYWxsYmFjaztcbn1cbi8qKiBDb3VsZXVyIFx1MDBBQiBbciBnIGJdIFx1MDBCQiAoMC0xKSBvdSBcdTAwQUIge3IgZyBifSBcdTAwQkIgKDAtMjU1KS4gKi9cbmV4cG9ydCBmdW5jdGlvbiB2bXRDb2xvcih2OiBWbXQsIGtleTogc3RyaW5nKTogW251bWJlciwgbnVtYmVyLCBudW1iZXJdIHwgbnVsbCB7XG4gIGNvbnN0IHMgPSB2LnBhcmFtcy5nZXQoa2V5KTtcbiAgaWYgKCFzKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgbiA9IChzLm1hdGNoKC8tP1xcZCpcXC4/XFxkKyg/OmUtP1xcZCspPy9naSkgPz8gW10pLm1hcChOdW1iZXIpO1xuICBpZiAoIW4ubGVuZ3RoKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgayA9IHMuaW5jbHVkZXMoJ3snKSA/IDEgLyAyNTUgOiAxO1xuICByZXR1cm4gW25bMF0hICogaywgKG5bMV0gPz8gblswXSEpICogaywgKG5bMl0gPz8gblswXSEpICoga107XG59XG4iLCAiLyoqIFx1MDBDOWNyaXR1cmUgZGUgdGV4dHVyZXMgVlRGIDcuMiBlbiBCR1JBODg4OCAoc2FucyBwZXJ0ZSksIGF2ZWMgdG91cyBsZXMgbWlwbWFwcy4gKi9cbmltcG9ydCB0eXBlIHsgRGVjb2RlZEltYWdlIH0gZnJvbSAnLi92dGYudHMnO1xuXG5jb25zdCBwb3cyID0gKG46IG51bWJlcik6IG51bWJlciA9PiBNYXRoLm1pbig0MDk2LCAyICoqIE1hdGgucm91bmQoTWF0aC5sb2cyKE1hdGgubWF4KDEsIG4pKSkpO1xuXG4vKiogUmVkaW1lbnNpb25uZSBwYXIgbW95ZW5uZSBkZSB6b25lIChyXHUwMEU5ZHVjdGlvbikgb3UgaW50ZXJwb2xhdGlvbiBiaWxpblx1MDBFOWFpcmUgKGFncmFuZGlzc2VtZW50KS4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXNpemUoaW1nOiBEZWNvZGVkSW1hZ2UsIHc6IG51bWJlciwgaDogbnVtYmVyKTogRGVjb2RlZEltYWdlIHtcbiAgaWYgKGltZy53aWR0aCA9PT0gdyAmJiBpbWcuaGVpZ2h0ID09PSBoKSByZXR1cm4gaW1nO1xuICBjb25zdCBvdXQgPSBuZXcgVWludDhDbGFtcGVkQXJyYXkodyAqIGggKiA0KSwgc3ggPSBpbWcud2lkdGggLyB3LCBzeSA9IGltZy5oZWlnaHQgLyBoO1xuICBjb25zdCBzcGFuID0gKGk6IG51bWJlciwgczogbnVtYmVyLCBtYXg6IG51bWJlcik6IFtudW1iZXIsIG51bWJlciwgbnVtYmVyXSA9PiB7XG4gICAgaWYgKHMgPiAxKSB7IGNvbnN0IGEgPSBNYXRoLmZsb29yKGkgKiBzKTsgcmV0dXJuIFthLCBNYXRoLm1heChhICsgMSwgTWF0aC5taW4obWF4LCBNYXRoLmNlaWwoKGkgKyAxKSAqIHMpKSksIC0xXTsgfVxuICAgIGNvbnN0IGMgPSBNYXRoLm1heCgwLCBNYXRoLm1pbihtYXggLSAxLCAoaSArIDAuNSkgKiBzIC0gMC41KSksIGEgPSBNYXRoLmZsb29yKGMpO1xuICAgIHJldHVybiBbYSwgTWF0aC5taW4obWF4LCBhICsgMiksIGMgLSBhXTtcbiAgfTtcbiAgZm9yIChsZXQgeSA9IDA7IHkgPCBoOyB5KyspIHtcbiAgICBjb25zdCBbeTAsIHkxLCBmeV0gPSBzcGFuKHksIHN5LCBpbWcuaGVpZ2h0KTtcbiAgICBmb3IgKGxldCB4ID0gMDsgeCA8IHc7IHgrKykge1xuICAgICAgY29uc3QgW3gwLCB4MSwgZnhdID0gc3Bhbih4LCBzeCwgaW1nLndpZHRoKSwgc3VtID0gWzAsIDAsIDAsIDBdO1xuICAgICAgbGV0IHRvdGFsID0gMDtcbiAgICAgIGZvciAobGV0IHYgPSB5MDsgdiA8IHkxOyB2KyspIGZvciAobGV0IHUgPSB4MDsgdSA8IHgxOyB1KyspIHtcbiAgICAgICAgY29uc3QgayA9IChmeCA8IDAgPyAxIDogeDEgLSB4MCA8IDIgPyAxIDogdSA9PT0geDAgPyAxIC0gZnggOiBmeCkgKiAoZnkgPCAwID8gMSA6IHkxIC0geTAgPCAyID8gMSA6IHYgPT09IHkwID8gMSAtIGZ5IDogZnkpLCBvID0gKHYgKiBpbWcud2lkdGggKyB1KSAqIDQ7XG4gICAgICAgIHRvdGFsICs9IGs7XG4gICAgICAgIGZvciAobGV0IGMgPSAwOyBjIDwgNDsgYysrKSBzdW1bY10hICs9IGltZy5kYXRhW28gKyBjXSEgKiBrO1xuICAgICAgfVxuICAgICAgZm9yIChsZXQgYyA9IDA7IGMgPCA0OyBjKyspIG91dFsoeSAqIHcgKyB4KSAqIDQgKyBjXSA9IHN1bVtjXSEgLyAodG90YWwgfHwgMSk7XG4gICAgfVxuICB9XG4gIHJldHVybiB7IHdpZHRoOiB3LCBoZWlnaHQ6IGgsIGRhdGE6IG91dCB9O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZW5jb2RlVnRmKHNvdXJjZTogRGVjb2RlZEltYWdlLCBmbGFncyA9IDApOiBVaW50OEFycmF5IHtcbiAgbGV0IGltZyA9IHJlc2l6ZShzb3VyY2UsIHBvdzIoc291cmNlLndpZHRoKSwgcG93Mihzb3VyY2UuaGVpZ2h0KSk7XG4gIGNvbnN0IG1pcHMgPSBbaW1nXTtcbiAgd2hpbGUgKGltZy53aWR0aCA+IDEgfHwgaW1nLmhlaWdodCA+IDEpIG1pcHMucHVzaCgoaW1nID0gcmVzaXplKGltZywgTWF0aC5tYXgoMSwgaW1nLndpZHRoID4+IDEpLCBNYXRoLm1heCgxLCBpbWcuaGVpZ2h0ID4+IDEpKSkpO1xuICBjb25zdCBoZWFkZXIgPSA4MCwgb3V0ID0gbmV3IFVpbnQ4QXJyYXkoaGVhZGVyICsgbWlwcy5yZWR1Y2UoKG4sIG0pID0+IG4gKyBtLmRhdGEubGVuZ3RoLCAwKSksIHYgPSBuZXcgRGF0YVZpZXcob3V0LmJ1ZmZlcik7XG4gIG91dC5zZXQoWzB4NTYsIDB4NTQsIDB4NDYsIDBdKTtcbiAgdi5zZXRVaW50MzIoNCwgNywgdHJ1ZSk7IHYuc2V0VWludDMyKDgsIDIsIHRydWUpOyB2LnNldFVpbnQzMigxMiwgaGVhZGVyLCB0cnVlKTtcbiAgdi5zZXRVaW50MTYoMTYsIG1pcHNbMF0hLndpZHRoLCB0cnVlKTsgdi5zZXRVaW50MTYoMTgsIG1pcHNbMF0hLmhlaWdodCwgdHJ1ZSk7XG4gIGxldCBhbHBoYSA9IGZhbHNlO1xuICBjb25zdCBiYXNlID0gbWlwc1swXSEuZGF0YSwgYXZnID0gWzAsIDAsIDBdO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IGJhc2UubGVuZ3RoOyBpICs9IDQpIHsgaWYgKGJhc2VbaSArIDNdISA8IDI1NSkgYWxwaGEgPSB0cnVlOyBmb3IgKGxldCBjID0gMDsgYyA8IDM7IGMrKykgYXZnW2NdISArPSAoYmFzZVtpICsgY10hIC8gMjU1KSAqKiAyLjI7IH1cbiAgdi5zZXRVaW50MzIoMjAsIChmbGFncyAmIDB4YykgfCAweDEwIHwgKGFscGhhID8gMHgyMDAwIDogMCksIHRydWUpO1xuICB2LnNldFVpbnQxNigyNCwgMSwgdHJ1ZSk7XG4gIGF2Zy5mb3JFYWNoKChhLCBjKSA9PiB2LnNldEZsb2F0MzIoMzIgKyBjICogNCwgYSAvIChiYXNlLmxlbmd0aCAvIDQpLCB0cnVlKSk7XG4gIHYuc2V0RmxvYXQzMig0OCwgMSwgdHJ1ZSk7IHYuc2V0SW50MzIoNTIsIDEyLCB0cnVlKTsgb3V0WzU2XSA9IG1pcHMubGVuZ3RoO1xuICB2LnNldEludDMyKDU3LCAtMSwgdHJ1ZSk7IHYuc2V0VWludDE2KDYzLCAxLCB0cnVlKTtcbiAgbGV0IGF0ID0gaGVhZGVyO1xuICBmb3IgKGNvbnN0IG0gb2YgbWlwcy5yZXZlcnNlKCkpIGZvciAobGV0IGkgPSAwOyBpIDwgbS5kYXRhLmxlbmd0aDsgaSArPSA0LCBhdCArPSA0KSB7IG91dFthdF0gPSBtLmRhdGFbaSArIDJdITsgb3V0W2F0ICsgMV0gPSBtLmRhdGFbaSArIDFdITsgb3V0W2F0ICsgMl0gPSBtLmRhdGFbaV0hOyBvdXRbYXQgKyAzXSA9IG0uZGF0YVtpICsgM10hOyB9XG4gIHJldHVybiBvdXQ7XG59XG4iLCAiLyoqIFx1MDBDOXRhdCBkZXMgbW9kaWZpY2F0aW9ucy4gQ2hhcXVlIHZhbGV1ciBlc3QgaW1tdWFibGUgOiBsJ2hpc3RvcmlxdWUgZ2FyZGUgc2ltcGxlbWVudCBsZXMgXHUwMEU5dGF0cyBzdWNjZXNzaWZzLiAqL1xuaW1wb3J0IHR5cGUgeyBFZGl0ZWRBdHRhY2htZW50IH0gZnJvbSAnLi9hdHRhY2htZW50cy50cyc7XG5pbXBvcnQgdHlwZSB7IEhlYWRlckVkaXQgfSBmcm9tICcuL3FjLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBBZGp1c3QgeyB0aW50OiBzdHJpbmc7IGJyaWdodG5lc3M6IG51bWJlcjsgY29udHJhc3Q6IG51bWJlcjsgc2F0dXJhdGlvbjogbnVtYmVyOyB9XG5leHBvcnQgY29uc3QgTkVVVFJBTDogQWRqdXN0ID0geyB0aW50OiAnI2ZmZmZmZicsIGJyaWdodG5lc3M6IDEsIGNvbnRyYXN0OiAxLCBzYXR1cmF0aW9uOiAxIH07XG5leHBvcnQgaW50ZXJmYWNlIE1hdGVyaWFsRWRpdCB7IC8qKiBUZXh0ZSBWTVQgbW9kaWZpXHUwMEU5LiAqLyB2bXQ6IHN0cmluZyB8IG51bGw7IC8qKiBJbWFnZSBkZSByZW1wbGFjZW1lbnQsIGF1IGZvcm1hdCBWVEYuICovIGltYWdlOiBVaW50OEFycmF5IHwgbnVsbDsgYWRqdXN0OiBBZGp1c3Q7IH1cbmV4cG9ydCBpbnRlcmZhY2UgU2VxdWVuY2VFZGl0IHsgc3BlZWQ6IG51bWJlcjsgbG9vcDogYm9vbGVhbjsgfVxuZXhwb3J0IGludGVyZmFjZSBFZGl0U3RhdGUge1xuICAvKiogTGlzdGUgY29tcGxcdTAwRTh0ZSBkZXMgYW5jcmFnZXMgOyBudWwgPSBkJ29yaWdpbmUuICovXG4gIGF0dGFjaG1lbnRzOiByZWFkb25seSBFZGl0ZWRBdHRhY2htZW50W10gfCBudWxsO1xuICAvKiogUlx1MDBFOWdsYWdlcyBjaGFuZ1x1MDBFOXMgcGFyIGxlIHRleHRlIFFDIDsgbnVsID0gZCdvcmlnaW5lLiAqL1xuICBoZWFkZXI6IEhlYWRlckVkaXQgfCBudWxsO1xuICBzY2FsZTogbnVtYmVyO1xuICAvKiogUG9zaXRpb25zIGRlcyBzb21tZXRzIGVuIHBvc2UgZGUgclx1MDBFOWZcdTAwRTlyZW5jZSA7IG51bCA9IGQnb3JpZ2luZS4gKi9cbiAgcG9zaXRpb25zOiBGbG9hdDMyQXJyYXkgfCBudWxsO1xuICBtYXRlcmlhbHM6IFJlYWRvbmx5TWFwPG51bWJlciwgTWF0ZXJpYWxFZGl0PjtcbiAgLyoqIFNcdTAwRTlxdWVuY2VzIGR1IG1vZFx1MDBFOGxlIGx1aS1tXHUwMEVBbWUsIHBhciBpbmRpY2UgbG9jYWwuICovXG4gIHNlcXVlbmNlczogUmVhZG9ubHlNYXA8bnVtYmVyLCBTZXF1ZW5jZUVkaXQ+O1xufVxuZXhwb3J0IGNvbnN0IElOSVRJQUw6IEVkaXRTdGF0ZSA9IHsgYXR0YWNobWVudHM6IG51bGwsIGhlYWRlcjogbnVsbCwgc2NhbGU6IDEsIHBvc2l0aW9uczogbnVsbCwgbWF0ZXJpYWxzOiBuZXcgTWFwKCksIHNlcXVlbmNlczogbmV3IE1hcCgpIH07XG5cbmV4cG9ydCBjbGFzcyBIaXN0b3J5IHtcbiAgcHJpdmF0ZSBwYXN0OiBFZGl0U3RhdGVbXSA9IFtdOyBwcml2YXRlIGZ1dHVyZTogRWRpdFN0YXRlW10gPSBbXTtcbiAgcHJpdmF0ZSBzYXZlZDogRWRpdFN0YXRlID0gSU5JVElBTDtcbiAgcHJpdmF0ZSBsYXN0VGFnID0gJyc7IHByaXZhdGUgbGFzdFRpbWUgPSAwO1xuICBzdGF0ZTogRWRpdFN0YXRlID0gSU5JVElBTDtcblxuICAvKiogYHRhZ2AgcmVncm91cGUgbGVzIHBldGl0cyBjaGFuZ2VtZW50cyBzdWNjZXNzaWZzIGQndW4gbVx1MDBFQW1lIGN1cnNldXIgZW4gdW5lIHNldWxlIFx1MDBFOXRhcGUuICovXG4gIHB1c2gobmV4dDogRWRpdFN0YXRlLCB0YWcgPSAnJyk6IHZvaWQge1xuICAgIGNvbnN0IG5vdyA9IERhdGUubm93KCk7XG4gICAgaWYgKCF0YWcgfHwgdGFnICE9PSB0aGlzLmxhc3RUYWcgfHwgbm93IC0gdGhpcy5sYXN0VGltZSA+IDEyMDApIHsgdGhpcy5wYXN0LnB1c2godGhpcy5zdGF0ZSk7IGlmICh0aGlzLnBhc3QubGVuZ3RoID4gMTAwKSB0aGlzLnBhc3Quc2hpZnQoKTsgfVxuICAgIHRoaXMubGFzdFRhZyA9IHRhZzsgdGhpcy5sYXN0VGltZSA9IG5vdztcbiAgICB0aGlzLnN0YXRlID0gbmV4dDsgdGhpcy5mdXR1cmUgPSBbXTtcbiAgfVxuICBnZXQgY2FuVW5kbygpOiBib29sZWFuIHsgcmV0dXJuIHRoaXMucGFzdC5sZW5ndGggPiAwOyB9XG4gIGdldCBjYW5SZWRvKCk6IGJvb2xlYW4geyByZXR1cm4gdGhpcy5mdXR1cmUubGVuZ3RoID4gMDsgfVxuICB1bmRvKCk6IGJvb2xlYW4geyBjb25zdCBzID0gdGhpcy5wYXN0LnBvcCgpOyBpZiAoIXMpIHJldHVybiBmYWxzZTsgdGhpcy5mdXR1cmUucHVzaCh0aGlzLnN0YXRlKTsgdGhpcy5zdGF0ZSA9IHM7IHRoaXMubGFzdFRhZyA9ICcnOyByZXR1cm4gdHJ1ZTsgfVxuICByZWRvKCk6IGJvb2xlYW4geyBjb25zdCBzID0gdGhpcy5mdXR1cmUucG9wKCk7IGlmICghcykgcmV0dXJuIGZhbHNlOyB0aGlzLnBhc3QucHVzaCh0aGlzLnN0YXRlKTsgdGhpcy5zdGF0ZSA9IHM7IHRoaXMubGFzdFRhZyA9ICcnOyByZXR1cm4gdHJ1ZTsgfVxuICBnZXQgZGlydHkoKTogYm9vbGVhbiB7IHJldHVybiB0aGlzLnN0YXRlICE9PSB0aGlzLnNhdmVkOyB9XG4gIG1hcmtTYXZlZCgpOiB2b2lkIHsgdGhpcy5zYXZlZCA9IHRoaXMuc3RhdGU7IHRoaXMubGFzdFRhZyA9ICcnOyB9XG59XG4iLCAiLyoqIEFwcGxpY2F0aW9uIGRlcyByZXRvdWNoZXMgZCd1biBtYXRcdTAwRTlyaWF1IDogbGUgclx1MDBFOXN1bHRhdCBwYXNzZSBwYXIgbGVzIG1cdTAwRUFtZXMgbGVjdGV1cnMgcXVlIGxlcyBmaWNoaWVycyBkdSBqZXUuICovXG5pbXBvcnQgeyBtZXJnZVBhdGNoLCBwYXJzZVZtdCwgdHlwZSBWbXQgfSBmcm9tICcuLi9jb3JlL3ZtdC50cyc7XG5pbXBvcnQgeyBkZWNvZGVWdGYsIHBhcnNlVnRmSW5mbywgdHlwZSBEZWNvZGVkSW1hZ2UgfSBmcm9tICcuLi9jb3JlL3Z0Zi50cyc7XG5pbXBvcnQgeyBlbmNvZGVWdGYgfSBmcm9tICcuLi9jb3JlL3Z0ZldyaXRlLnRzJztcbmltcG9ydCB0eXBlIHsgTWF0ZXJpYWxFbnRyeSwgVGV4dHVyZUVudHJ5IH0gZnJvbSAnLi4vdGV4dHVyZXMvbWF0ZXJpYWxzLnRzJztcbmltcG9ydCB7IE5FVVRSQUwsIHR5cGUgQWRqdXN0LCB0eXBlIE1hdGVyaWFsRWRpdCB9IGZyb20gJy4vc3RhdGUudHMnO1xuXG5leHBvcnQgY29uc3QgRU1QVFlfRURJVDogTWF0ZXJpYWxFZGl0ID0geyB2bXQ6IG51bGwsIGltYWdlOiBudWxsLCBhZGp1c3Q6IE5FVVRSQUwgfTtcbmV4cG9ydCBjb25zdCBpc05ldXRyYWwgPSAoYTogQWRqdXN0KTogYm9vbGVhbiA9PiBhLnRpbnQudG9Mb3dlckNhc2UoKSA9PT0gJyNmZmZmZmYnICYmIGEuYnJpZ2h0bmVzcyA9PT0gMSAmJiBhLmNvbnRyYXN0ID09PSAxICYmIGEuc2F0dXJhdGlvbiA9PT0gMTtcblxuZXhwb3J0IGZ1bmN0aW9uIGFkanVzdEltYWdlKGltZzogRGVjb2RlZEltYWdlLCBhOiBBZGp1c3QpOiB2b2lkIHtcbiAgY29uc3QgbiA9IHBhcnNlSW50KGEudGludC5zbGljZSgxKSwgMTYpLCB0ID0gW24gPj4gMTYsIChuID4+IDgpICYgMjU1LCBuICYgMjU1XS5tYXAoKGMpID0+IGMgLyAyNTUpLCBkID0gaW1nLmRhdGE7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgZC5sZW5ndGg7IGkgKz0gNCkge1xuICAgIGNvbnN0IGdyZXkgPSAwLjI5OSAqIGRbaV0hICsgMC41ODcgKiBkW2kgKyAxXSEgKyAwLjExNCAqIGRbaSArIDJdITtcbiAgICBmb3IgKGxldCBjID0gMDsgYyA8IDM7IGMrKykgZFtpICsgY10gPSAoKGdyZXkgKyAoZFtpICsgY10hIC0gZ3JleSkgKiBhLnNhdHVyYXRpb24gLSAxMjgpICogYS5jb250cmFzdCArIDEyOCkgKiBhLmJyaWdodG5lc3MgKiB0W2NdITtcbiAgfVxufVxuXG4vKiogVGV4dGUgVk1UIGF1dG9ub21lIDogdW4gbWF0XHUwMEU5cmlhdSBcdTAwQUIgcGF0Y2ggXHUwMEJCIGVzdCBhcGxhdGkgYXZlYyBzb24gcGFyZW50LiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGVkaXRhYmxlVm10KGVudHJ5OiBNYXRlcmlhbEVudHJ5KTogc3RyaW5nIHtcbiAgaWYgKCFlbnRyeS52bXQpIHJldHVybiBgXCJWZXJ0ZXhMaXRHZW5lcmljXCJcXG57XFxuXFx0XCIkYmFzZXRleHR1cmVcIiBcIiR7ZW50cnkubmFtZX1cIlxcblxcdFwiJG1vZGVsXCIgXCIxXCJcXG59XFxuYDtcbiAgaWYgKCEvXlxccyooXFwvXFwvW15cXG5dKlxcblxccyopKlwiP3BhdGNoXCI/XFxzKlxcey9pLnRlc3QoZW50cnkudm10LnRleHQpKSByZXR1cm4gZW50cnkudm10LnRleHQ7XG4gIHJldHVybiBgXCIke2VudHJ5LnZtdC5zaGFkZXJ9XCJcXG57XFxuJHtbLi4uZW50cnkudm10LnBhcmFtc10ubWFwKChbaywgdl0pID0+IGBcXHRcIiR7a31cIiBcIiR7dn1cImApLmpvaW4oJ1xcbicpfVxcbn1cXG5gO1xufVxuXG4vKiogUmVtcGxhY2Ugb3UgYWpvdXRlIHVuIHBhcmFtXHUwMEU4dHJlIHNhbnMgdG91Y2hlciBhdSByZXN0ZSBkdSB0ZXh0ZS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzZXRWbXRQYXJhbSh0ZXh0OiBzdHJpbmcsIGtleTogc3RyaW5nLCB2YWx1ZTogc3RyaW5nKTogc3RyaW5nIHtcbiAgY29uc3QgbGluZSA9IG5ldyBSZWdFeHAoYChefFtcXFxcc3tdKVwiP1xcXFwke2tleX1cIj9bIFxcXFx0XSsoXCJbXlwiXFxcXG5dKlwifFteXFxcXHNcInt9XSspYCwgJ2ltJyk7XG4gIGlmIChsaW5lLnRlc3QodGV4dCkpIHJldHVybiB0ZXh0LnJlcGxhY2UobGluZSwgKF9tLCBiZWZvcmU6IHN0cmluZykgPT4gYCR7YmVmb3JlfVwiJHtrZXl9XCIgXCIke3ZhbHVlfVwiYCk7XG4gIHJldHVybiB0ZXh0LnJlcGxhY2UoJ3snLCAoKSA9PiBge1xcblxcdFwiJHtrZXl9XCIgXCIke3ZhbHVlfVwiYCk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiByZWFkVm10KHRleHQ6IHN0cmluZyk6IFZtdCB8IG51bGwgeyByZXR1cm4gcGFyc2VWbXQobmV3IFRleHRFbmNvZGVyKCkuZW5jb2RlKHRleHQpKTsgfVxuXG5leHBvcnQgaW50ZXJmYWNlIEVkaXRlZE1hdGVyaWFsIHsgZW50cnk6IE1hdGVyaWFsRW50cnk7IHZtdFRleHQ6IHN0cmluZzsgdnRmOiBVaW50OEFycmF5IHwgbnVsbDsgfVxuXG5leHBvcnQgZnVuY3Rpb24gYXBwbHlNYXRlcmlhbEVkaXQob3JpZ2luYWw6IE1hdGVyaWFsRW50cnksIGVkaXQ6IE1hdGVyaWFsRWRpdCwgbWF4U2l6ZSA9IEluZmluaXR5KTogRWRpdGVkTWF0ZXJpYWwge1xuICBjb25zdCBiYXNlID0gb3JpZ2luYWwudGV4dHVyZXMuZmluZCgodCkgPT4gdC5wYXJhbSA9PT0gJyRiYXNldGV4dHVyZScpPy50ZXh0dXJlO1xuICBjb25zdCBzb3VyY2UgPSBlZGl0LmltYWdlID8/IGJhc2U/LmRhdGEgPz8gbnVsbDtcbiAgbGV0IHZ0ZiA9IGVkaXQuaW1hZ2U7XG4gIGlmIChzb3VyY2UgJiYgIWlzTmV1dHJhbChlZGl0LmFkanVzdCkpIHtcbiAgICBjb25zdCBpbWcgPSBkZWNvZGVWdGYoc291cmNlLCBvcmlnaW5hbC5uYW1lLCAwLCBtYXhTaXplKTtcbiAgICBhZGp1c3RJbWFnZShpbWcsIGVkaXQuYWRqdXN0KTtcbiAgICB2dGYgPSBlbmNvZGVWdGYoaW1nLCBpbWcuaW5mby5mbGFncyk7XG4gIH1cbiAgY29uc3Qgdm10VGV4dCA9IGVkaXQudm10ID8/IGVkaXRhYmxlVm10KG9yaWdpbmFsKTtcbiAgbGV0IHZtdCA9IHJlYWRWbXQodm10VGV4dCk7XG4gIGlmICh2bXQgJiYgb3JpZ2luYWwudm10ICYmIHZtdC5pbmNsdWRlKSB2bXQgPSBtZXJnZVBhdGNoKHZtdCwgb3JpZ2luYWwudm10KTtcbiAgY29uc3QgdGV4dHVyZTogVGV4dHVyZUVudHJ5IHwgdW5kZWZpbmVkID0gdnRmID8geyBwYXRoOiBiYXNlPy5wYXRoID8/IG9yaWdpbmFsLm5hbWUsIHN0YXR1czogJ29rJywgZXJyb3I6ICcnLCBzb3VyY2U6ICdNb2RpZmlcdTAwRTllJywgZGF0YTogdnRmLCBpbmZvOiBwYXJzZVZ0ZkluZm8odnRmLCBvcmlnaW5hbC5uYW1lKSB9IDogYmFzZTtcbiAgY29uc3QgdGV4dHVyZXMgPSBvcmlnaW5hbC50ZXh0dXJlcy5maWx0ZXIoKHQpID0+IHQucGFyYW0gIT09ICckYmFzZXRleHR1cmUnKTtcbiAgaWYgKHRleHR1cmUpIHRleHR1cmVzLnVuc2hpZnQoeyByb2xlOiAnQ291bGV1cicsIHBhcmFtOiAnJGJhc2V0ZXh0dXJlJywgdGV4dHVyZSB9KTtcbiAgcmV0dXJuIHsgZW50cnk6IHsgLi4ub3JpZ2luYWwsIHN0YXR1czogdm10ID8gJ29rJyA6ICdpbnZhbGlkZScsIGVycm9yOiB2bXQgPyAnJyA6ICdMZSB0ZXh0ZSBWTVQgblx1MjAxOWVzdCBwYXMgdmFsaWRlLicsIHZtdDogdm10ICYmIHsgLi4udm10LCB0ZXh0OiB2bXRUZXh0IH0sIHRleHR1cmVzIH0sIHZtdFRleHQsIHZ0ZiB9O1xufVxuIiwgIi8qKiBBc3NlbWJsZSBsYSBjb3BpZSBtb2RpZmlcdTAwRTllIDogdW5lIGFyYm9yZXNjZW5jZSBtb2RlbHMvICsgbWF0ZXJpYWxzLyBwclx1MDBFQXRlIHBvdXIgY3N0cmlrZS9jdXN0b20uICovXG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi4vY29yZS9lcnJvcnMudHMnO1xuaW1wb3J0IHR5cGUgeyBMb2FkZWRNb2RlbCB9IGZyb20gJy4uL2NvcmUvbW9kZWwudHMnO1xuaW1wb3J0IHR5cGUgeyBGaWxlUHJvdmlkZXIgfSBmcm9tICcuLi9jb3JlL3Byb3ZpZGVyLnRzJztcbmltcG9ydCB7IHJlZk5hbWUgfSBmcm9tICcuLi9jb3JlL3Byb3ZpZGVyLnRzJztcbmltcG9ydCB0eXBlIHsgTWF0ZXJpYWxFbnRyeSB9IGZyb20gJy4uL3RleHR1cmVzL21hdGVyaWFscy50cyc7XG5pbXBvcnQgeyByZW5hbWVTdXJmYWNlLCBzY2FsZVBoeSwgd3JpdGVNZGwsIHdyaXRlVnZkIH0gZnJvbSAnLi9iaW5hcnlFZGl0LnRzJztcbmltcG9ydCB7IGFwcGx5TWF0ZXJpYWxFZGl0LCBzZXRWbXRQYXJhbSB9IGZyb20gJy4vbWF0ZXJpYWxFZGl0LnRzJztcbmltcG9ydCB0eXBlIHsgRWRpdFN0YXRlIH0gZnJvbSAnLi9zdGF0ZS50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgT3V0cHV0RmlsZSB7IHBhdGg6IHN0cmluZzsgZGF0YTogVWludDhBcnJheTsgfVxuY29uc3QgY2xlYW4gPSAocDogc3RyaW5nKTogc3RyaW5nID0+IHAudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXm1vZGVsc1xcLy8sICcnKS5yZXBsYWNlKC9cXC5tZGwkLywgJycpO1xuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gYnVpbGRDb3B5KHByb3ZpZGVyOiBGaWxlUHJvdmlkZXIsIG1vZGVsOiBMb2FkZWRNb2RlbCwgbWF0ZXJpYWxzOiBNYXRlcmlhbEVudHJ5W10sIHN0YXRlOiBFZGl0U3RhdGUsIG5vcm1hbHM6IEZsb2F0MzJBcnJheSB8IG51bGwsIG5hbWU6IHN0cmluZywga2VlcE5hbWU6IGJvb2xlYW4pOiBQcm9taXNlPHsgZmlsZXM6IE91dHB1dEZpbGVbXTsgbWRsUGF0aDogc3RyaW5nIH0+IHtcbiAgY29uc3QgeyBtZGwsIHZ2ZCwgcmVmIH0gPSBtb2RlbCwgb3JpZ2luYWwgPSBjbGVhbihtZGwubmFtZSksIGJhc2UgPSByZWZOYW1lKHJlZikucmVwbGFjZSgvXFwubWRsJC9pLCAnJyk7XG4gIGNvbnN0IHRhcmdldCA9IGtlZXBOYW1lID8gb3JpZ2luYWwgOiBbLi4ub3JpZ2luYWwuc3BsaXQoJy8nKS5zbGljZSgwLCAtMSksIG5hbWVdLmpvaW4oJy8nKTtcbiAgaWYgKHRhcmdldC5sZW5ndGggPiA1OCB8fCAhL15bYS16MC05X1xcLS4vIF0rJC8udGVzdCh0YXJnZXQpIHx8IHRhcmdldC5pbmNsdWRlcygnLi4nKSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ05vbSB0cm9wIGxvbmcgb3UgaW52YWxpZGUnLCBgTGUgY2hlbWluIFx1MDBBQlx1MDBBMCR7dGFyZ2V0fS5tZGxcdTAwQTBcdTAwQkIgblx1MjAxOWVzdCBwYXMgYWNjZXB0XHUwMEU5IHBhciBsZSBtb3RldXIgU291cmNlLmAsICdDaG9pc2lzc2V6IHVuIG5vbSBwbHVzIGNvdXJ0LCBzYW5zIGFjY2VudC4nKTtcbiAgY29uc3QgZmlsZXM6IE91dHB1dEZpbGVbXSA9IFtdLCBwdXQgPSAocGF0aDogc3RyaW5nLCBkYXRhOiBVaW50OEFycmF5KTogdm9pZCA9PiB7IGlmICghZmlsZXMuc29tZSgoZikgPT4gZi5wYXRoID09PSBwYXRoKSkgZmlsZXMucHVzaCh7IHBhdGgsIGRhdGEgfSk7IH07XG4gIGNvbnN0IGZpbmQgPSBhc3luYyAoc3VmZml4OiBzdHJpbmcpOiBQcm9taXNlPFVpbnQ4QXJyYXkgfCBudWxsPiA9PiAoKGF3YWl0IHByb3ZpZGVyLnNpYmxpbmcocmVmLCBiYXNlICsgc3VmZml4KSkgPz8gKGF3YWl0IHByb3ZpZGVyLnJlc29sdmUoYG1vZGVscy8ke29yaWdpbmFsfSR7c3VmZml4fWAsIHJlZikpKT8uZGF0YSA/PyBudWxsO1xuXG4gIGNvbnN0IG1hdGVyaWFsRGlyID0gYG1vZGVscy8ke3RhcmdldH1fdGV4YCwgZW5jb2RlciA9IG5ldyBUZXh0RW5jb2RlcigpO1xuICBmb3IgKGNvbnN0IFtpbmRleCwgZWRpdF0gb2Ygc3RhdGUubWF0ZXJpYWxzKSB7XG4gICAgY29uc3QgZW50cnkgPSBtYXRlcmlhbHNbaW5kZXhdO1xuICAgIGlmICghZW50cnkpIGNvbnRpbnVlO1xuICAgIGNvbnN0IHIgPSBhcHBseU1hdGVyaWFsRWRpdChlbnRyeSwgZWRpdCk7XG4gICAgaWYgKCFyLmVudHJ5LnZtdCkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ01hdFx1MDBFOXJpYXUgaW52YWxpZGUnLCBgTGUgdGV4dGUgZHUgbWF0XHUwMEU5cmlhdSBcdTAwQUJcdTAwQTAke2VudHJ5Lm5hbWV9XHUwMEEwXHUwMEJCIG5cdTIwMTllc3QgcGFzIHZhbGlkZS5gLCAnQ29ycmlnZXotbGUgYXZhbnQgZFx1MjAxOWVucmVnaXN0cmVyLicpO1xuICAgIGNvbnN0IHBhdGggPSBgJHttYXRlcmlhbERpcn0vJHtlbnRyeS5uYW1lLnRvTG93ZXJDYXNlKCl9YDtcbiAgICBpZiAoci52dGYpIHB1dChgbWF0ZXJpYWxzLyR7cGF0aH0udnRmYCwgci52dGYpO1xuICAgIHB1dChgbWF0ZXJpYWxzLyR7cGF0aH0udm10YCwgZW5jb2Rlci5lbmNvZGUoci52dGYgPyBzZXRWbXRQYXJhbShyLnZtdFRleHQsICckYmFzZXRleHR1cmUnLCBwYXRoKSA6IHIudm10VGV4dCkpO1xuICB9XG4gIC8vIFVuIG1vZFx1MDBFOGxlIHBlcnNvbm5hbGlzXHUwMEU5IGVtcG9ydGUgc2VzIHRleHR1cmVzIDsgY2VsbGVzIGRlcyBhcmNoaXZlcyBkdSBqZXUgeSBzb250IGRcdTAwRTlqXHUwMEUwLlxuICBmb3IgKGNvbnN0IG0gb2YgbWF0ZXJpYWxzKSB7XG4gICAgY29uc3QgZGlzayA9IChzOiBzdHJpbmcpOiBib29sZWFuID0+IHMgIT09ICcnICYmICEvXFwudnBrXFxcXC9pLnRlc3Qocyk7XG4gICAgY29uc3QgZm91bmQgPSBkaXNrKG0uc291cmNlKSA/IGF3YWl0IHByb3ZpZGVyLnJlc29sdmUobS50cmllZC5hdCgtMSkhLCByZWYpIDogbnVsbDtcbiAgICBpZiAoZm91bmQpIHB1dChtLnRyaWVkLmF0KC0xKSEsIGZvdW5kLmRhdGEpO1xuICAgIGZvciAoY29uc3QgdCBvZiBtLnRleHR1cmVzKSBpZiAodC50ZXh0dXJlLmRhdGEgJiYgZGlzayh0LnRleHR1cmUuc291cmNlKSkgcHV0KGBtYXRlcmlhbHMvJHt0LnRleHR1cmUucGF0aH0udnRmYCwgdC50ZXh0dXJlLmRhdGEpO1xuICB9XG5cbiAgbGV0IGJvdW5kczogeyBtaW46IG51bWJlcltdOyBtYXg6IG51bWJlcltdIH0gfCBudWxsID0gbnVsbDtcbiAgaWYgKHZ2ZCkge1xuICAgIGNvbnN0IHNvdXJjZSA9IGF3YWl0IGZpbmQoJy52dmQnKTtcbiAgICBpZiAoIXNvdXJjZSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgYXNzb2NpXHUwMEU5IG1hbnF1YW50JywgYCR7YmFzZX0udnZkIGVzdCBpbnRyb3V2YWJsZS5gKTtcbiAgICBjb25zdCBwb3NpdGlvbnMgPSBzdGF0ZS5wb3NpdGlvbnMgPz8gdnZkLnBvc2l0aW9ucztcbiAgICBwdXQoYG1vZGVscy8ke3RhcmdldH0udnZkYCwgc3RhdGUucG9zaXRpb25zIHx8IHN0YXRlLnNjYWxlICE9PSAxID8gd3JpdGVWdmQoc291cmNlLCB2dmQsIHBvc2l0aW9ucywgbm9ybWFscyA/PyB2dmQubm9ybWFscywgc3RhdGUuc2NhbGUpIDogc291cmNlKTtcbiAgICBpZiAoc3RhdGUucG9zaXRpb25zKSB7XG4gICAgICBib3VuZHMgPSB7IG1pbjogW0luZmluaXR5LCBJbmZpbml0eSwgSW5maW5pdHldLCBtYXg6IFstSW5maW5pdHksIC1JbmZpbml0eSwgLUluZmluaXR5XSB9O1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBwb3NpdGlvbnMubGVuZ3RoOyBpKyspIHsgY29uc3QgeCA9IHBvc2l0aW9uc1tpXSEgKiBzdGF0ZS5zY2FsZSwgayA9IGkgJSAzOyBib3VuZHMubWluW2tdID0gTWF0aC5taW4oYm91bmRzLm1pbltrXSEsIHgpOyBib3VuZHMubWF4W2tdID0gTWF0aC5tYXgoYm91bmRzLm1heFtrXSEsIHgpOyB9XG4gICAgfVxuICAgIGZvciAoY29uc3QgcyBvZiBbJy5keDkwLnZ0eCcsICcuZHg4MC52dHgnLCAnLnN3LnZ0eCcsICcudnR4J10pIHsgY29uc3QgZCA9IGF3YWl0IGZpbmQocyk7IGlmIChkKSBwdXQoYG1vZGVscy8ke3RhcmdldH0ke3N9YCwgZCk7IH1cbiAgfVxuICBjb25zdCBwaHkgPSBhd2FpdCBmaW5kKCcucGh5Jyk7XG4gIGlmIChwaHkpIHsgY29uc3Qgc2NhbGVkID0gc3RhdGUuc2NhbGUgPT09IDEgPyBwaHkgOiBzY2FsZVBoeShwaHksIHN0YXRlLnNjYWxlKTsgcHV0KGBtb2RlbHMvJHt0YXJnZXR9LnBoeWAsIHN0YXRlLmhlYWRlciAmJiBzdGF0ZS5oZWFkZXIuc3VyZmFjZVByb3AgIT09IG1kbC5yZWFkZXIuY3N0cihtZGwucmVhZGVyLmkzMigzMDgpKSA/IHJlbmFtZVN1cmZhY2Uoc2NhbGVkLCBtZGwucmVhZGVyLmNzdHIobWRsLnJlYWRlci5pMzIoMzA4KSksIHN0YXRlLmhlYWRlci5zdXJmYWNlUHJvcCkgOiBzY2FsZWQpOyB9XG4gIGNvbnN0IGFuaSA9IG1kbC5hbmltQmxvY2tzLmxlbmd0aCA+IDEgPyBtb2RlbC5hbmltU291cmNlc1swXSEuYW5pIDogbnVsbDtcbiAgaWYgKGFuaSkgcHV0KGBtb2RlbHMvJHt0YXJnZXR9LmFuaWAsIGFuaSk7XG4gIGNvbnN0IG1kbFBhdGggPSBgbW9kZWxzLyR7dGFyZ2V0fS5tZGxgO1xuICBwdXQobWRsUGF0aCwgd3JpdGVNZGwobWRsLCB7IHNjYWxlOiBzdGF0ZS5zY2FsZSwgbmFtZTogYCR7dGFyZ2V0fS5tZGxgLCBtYXRlcmlhbERpcjogc3RhdGUubWF0ZXJpYWxzLnNpemUgPyBtYXRlcmlhbERpciA6IG51bGwsIHNlcXVlbmNlczogc3RhdGUuc2VxdWVuY2VzLCBhdHRhY2htZW50czogc3RhdGUuYXR0YWNobWVudHMsIGhlYWRlcjogc3RhdGUuaGVhZGVyLCBib3VuZHMsIGFuaU5hbWU6IGFuaSA/IGBtb2RlbHMvJHt0YXJnZXR9LmFuaWAgOiAnJyB9KSk7XG4gIHJldHVybiB7IGZpbGVzLCBtZGxQYXRoIH07XG59XG4iLCAiLyoqIFNjdWxwdHVyZSBkZXMgc29tbWV0cyBleGlzdGFudHMuIExlcyBzb21tZXRzIHN1cGVycG9zXHUwMEU5cyAoY291dHVyZXMpIGJvdWdlbnQgZW5zZW1ibGUgOiBsYSBzdXJmYWNlIG5lIHNlIGRcdTAwRTljaGlyZSBwYXMuICovXG5pbXBvcnQgdHlwZSB7IExvYWRlZE1vZGVsIH0gZnJvbSAnLi4vY29yZS9tb2RlbC50cyc7XG5cbmV4cG9ydCB0eXBlIEJydXNoID0gJ3RpcmVyJyB8ICdjcmV1c2VyJyB8ICdnb25mbGVyJyB8ICdsaXNzZXInIHwgJ2RlcGxhY2VyJztcbnR5cGUgVjMgPSBbbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG5cbmV4cG9ydCBjbGFzcyBTY3VscHRNZXNoIHtcbiAgcmVhZG9ubHkgcG9zaXRpb25zOiBGbG9hdDMyQXJyYXk7IHJlYWRvbmx5IG5vcm1hbHM6IEZsb2F0MzJBcnJheTtcbiAgcHJpdmF0ZSByZWFkb25seSBncm91cDogSW50MzJBcnJheTsgcHJpdmF0ZSByZWFkb25seSBncm91cENvdW50OiBudW1iZXI7XG4gIHByaXZhdGUgcmVhZG9ubHkgdHJpYW5nbGVzOiBVaW50MzJBcnJheTtcbiAgcHJpdmF0ZSByZWFkb25seSBiYXNlU21vb3RoOiBGbG9hdDMyQXJyYXk7IHByaXZhdGUgcmVhZG9ubHkgYmFzZU5vcm1hbHM6IEZsb2F0MzJBcnJheTtcbiAgcHJpdmF0ZSByZWFkb25seSBuZWlnaGJvdXJzOiBTZXQ8bnVtYmVyPltdO1xuICAvKiogVm9pc2luIHNlcnZhbnQgXHUwMEUwIG1lc3VyZXIgbGEgcm90YXRpb24gZGUgbGEgc3VyZmFjZSBlbiBjaGFxdWUgcG9pbnQsIGV0IHNhIGRpcmVjdGlvbiBkJ29yaWdpbmUuICovXG4gIHByaXZhdGUgcmVhZG9ubHkgZ3VpZGU6IEludDMyQXJyYXk7IHByaXZhdGUgcmVhZG9ubHkgYmFzZUd1aWRlOiBGbG9hdDMyQXJyYXk7IHByaXZhdGUgcmVhZG9ubHkgZmlyc3Q6IEludDMyQXJyYXk7XG5cbiAgY29uc3RydWN0b3IocHJpdmF0ZSByZWFkb25seSBtb2RlbDogTG9hZGVkTW9kZWwpIHtcbiAgICBjb25zdCB2dmQgPSBtb2RlbC52dmQhO1xuICAgIHRoaXMucG9zaXRpb25zID0gdnZkLnBvc2l0aW9ucy5zbGljZSgpOyB0aGlzLm5vcm1hbHMgPSB2dmQubm9ybWFscy5zbGljZSgpOyB0aGlzLmJhc2VOb3JtYWxzID0gdnZkLm5vcm1hbHM7XG4gICAgdGhpcy5ncm91cCA9IG5ldyBJbnQzMkFycmF5KHZ2ZC5jb3VudCk7XG4gICAgY29uc3QgbWFwID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKSwgdHJpczogbnVtYmVyW10gPSBbXSwgb3duZXIgPSBuZXcgSW50MzJBcnJheSh2dmQuY291bnQpLmZpbGwoLTEpO1xuICAgIGxldCBpZCA9IDA7XG4gICAgbW9kZWwubWRsLmJvZHlQYXJ0cy5mb3JFYWNoKChiLCBwKSA9PiBiLm1vZGVscy5mb3JFYWNoKChtLCBrKSA9PiB7XG4gICAgICBvd25lci5maWxsKGlkKyssIG0udmVydGV4U3RhcnQsIG0udmVydGV4U3RhcnQgKyBtLm51bVZlcnRpY2VzKTtcbiAgICAgIG1vZGVsLnZ0eCEuYm9keVBhcnRzW3BdPy5ba10/LmZvckVhY2goKGwpID0+IGwubWVzaGVzLmZvckVhY2goKGlkeCwgaCkgPT4geyBjb25zdCBvID0gbS52ZXJ0ZXhTdGFydCArIChtLm1lc2hlc1toXT8udmVydGV4T2Zmc2V0ID8/IDApOyBmb3IgKGxldCBpID0gMDsgaSA8IGlkeC5sZW5ndGg7IGkgKz0gMykgdHJpcy5wdXNoKG8gKyBpZHhbaV0hLCBvICsgaWR4W2kgKyAyXSEsIG8gKyBpZHhbaSArIDFdISk7IH0pKTtcbiAgICB9KSk7XG4gICAgY29uc3QgUCA9IHRoaXMucG9zaXRpb25zO1xuICAgIGZvciAobGV0IHYgPSAwOyB2IDwgdnZkLmNvdW50OyB2KyspIHtcbiAgICAgIGNvbnN0IGtleSA9IGAke293bmVyW3ZdfXwke1BbdiAqIDNdIS50b0ZpeGVkKDQpfXwke1BbdiAqIDMgKyAxXSEudG9GaXhlZCg0KX18JHtQW3YgKiAzICsgMl0hLnRvRml4ZWQoNCl9YDtcbiAgICAgIGxldCBnID0gbWFwLmdldChrZXkpO1xuICAgICAgaWYgKGcgPT09IHVuZGVmaW5lZCkgbWFwLnNldChrZXksIChnID0gbWFwLnNpemUpKTtcbiAgICAgIHRoaXMuZ3JvdXBbdl0gPSBnO1xuICAgIH1cbiAgICB0aGlzLmdyb3VwQ291bnQgPSBtYXAuc2l6ZTtcbiAgICB0aGlzLnRyaWFuZ2xlcyA9IFVpbnQzMkFycmF5LmZyb20odHJpcyk7XG4gICAgdGhpcy5uZWlnaGJvdXJzID0gQXJyYXkuZnJvbSh7IGxlbmd0aDogbWFwLnNpemUgfSwgKCkgPT4gbmV3IFNldDxudW1iZXI+KCkpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdHJpcy5sZW5ndGg7IGkgKz0gMykgZm9yIChsZXQgZSA9IDA7IGUgPCAzOyBlKyspIHsgY29uc3QgYSA9IHRoaXMuZ3JvdXBbdHJpc1tpICsgZV0hXSEsIGIgPSB0aGlzLmdyb3VwW3RyaXNbaSArICgoZSArIDEpICUgMyldIV0hOyBpZiAoYSAhPT0gYikgeyB0aGlzLm5laWdoYm91cnNbYV0hLmFkZChiKTsgdGhpcy5uZWlnaGJvdXJzW2JdIS5hZGQoYSk7IH0gfVxuICAgIHRoaXMuYmFzZVNtb290aCA9IHRoaXMuc21vb3RoTm9ybWFscygpO1xuICAgIHRoaXMuZmlyc3QgPSBuZXcgSW50MzJBcnJheShtYXAuc2l6ZSkuZmlsbCgtMSk7XG4gICAgdGhpcy5ncm91cC5mb3JFYWNoKChnLCB2KSA9PiB7IGlmICh0aGlzLmZpcnN0W2ddISA8IDApIHRoaXMuZmlyc3RbZ10gPSB2OyB9KTtcbiAgICB0aGlzLmd1aWRlID0gbmV3IEludDMyQXJyYXkobWFwLnNpemUpLmZpbGwoLTEpO1xuICAgIGZvciAobGV0IGcgPSAwOyBnIDwgbWFwLnNpemU7IGcrKykge1xuICAgICAgbGV0IGJlc3QgPSAwO1xuICAgICAgZm9yIChjb25zdCBuIG9mIHRoaXMubmVpZ2hib3Vyc1tnXSEpIHsgY29uc3QgbCA9IHRoaXMuZWRnZShnLCBuLCB0aGlzLmJhc2VTbW9vdGgsIG51bGwpOyBpZiAobCA+IGJlc3QpIHsgYmVzdCA9IGw7IHRoaXMuZ3VpZGVbZ10gPSBuOyB9IH1cbiAgICB9XG4gICAgdGhpcy5iYXNlR3VpZGUgPSB0aGlzLmd1aWRlcyh0aGlzLmJhc2VTbW9vdGgpO1xuICB9XG5cbiAgLyoqIEFyXHUwMEVBdGUgZyBcdTIxOTIgbiBwcm9qZXRcdTAwRTllIHN1ciBsZSBwbGFuIGRlIGxhIHN1cmZhY2UgOyByZW52b2llIHNhIGxvbmd1ZXVyIGV0IFx1MDBFOWNyaXQgc2EgZGlyZWN0aW9uLiAqL1xuICBwcml2YXRlIGVkZ2UoZzogbnVtYmVyLCBuOiBudW1iZXIsIG5vcm1hbHM6IEZsb2F0MzJBcnJheSwgb3V0OiBGbG9hdDMyQXJyYXkgfCBudWxsKTogbnVtYmVyIHtcbiAgICBjb25zdCBQID0gdGhpcy5wb3NpdGlvbnMsIGEgPSB0aGlzLmZpcnN0W2ddISAqIDMsIGIgPSB0aGlzLmZpcnN0W25dISAqIDMsIG8gPSBnICogMywgZCA9IFtQW2JdISAtIFBbYV0hLCBQW2IgKyAxXSEgLSBQW2EgKyAxXSEsIFBbYiArIDJdISAtIFBbYSArIDJdIV0gYXMgY29uc3Q7XG4gICAgY29uc3QgayA9IGRbMF0gKiBub3JtYWxzW29dISArIGRbMV0gKiBub3JtYWxzW28gKyAxXSEgKyBkWzJdICogbm9ybWFsc1tvICsgMl0hLCB4ID0gZFswXSAtIGsgKiBub3JtYWxzW29dISwgeSA9IGRbMV0gLSBrICogbm9ybWFsc1tvICsgMV0hLCB6ID0gZFsyXSAtIGsgKiBub3JtYWxzW28gKyAyXSEsIGwgPSBNYXRoLmh5cG90KHgsIHksIHopO1xuICAgIGlmIChvdXQgJiYgbCA+IDFlLTkpIHsgb3V0W29dID0geCAvIGw7IG91dFtvICsgMV0gPSB5IC8gbDsgb3V0W28gKyAyXSA9IHogLyBsOyB9XG4gICAgcmV0dXJuIGw7XG4gIH1cbiAgcHJpdmF0ZSBndWlkZXMobm9ybWFsczogRmxvYXQzMkFycmF5KTogRmxvYXQzMkFycmF5IHsgY29uc3Qgb3V0ID0gbmV3IEZsb2F0MzJBcnJheSh0aGlzLmdyb3VwQ291bnQgKiAzKTsgdGhpcy5ndWlkZS5mb3JFYWNoKChuLCBnKSA9PiB7IGlmIChuID49IDApIHRoaXMuZWRnZShnLCBuLCBub3JtYWxzLCBvdXQpOyB9KTsgcmV0dXJuIG91dDsgfVxuXG4gIC8vIFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMFx1MjUwMCBQaVx1MDBFOGNlcyBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcdTI1MDBcblxuICBwcml2YXRlIHBpZWNlT2Y6IEludDMyQXJyYXkgfCBudWxsID0gbnVsbDtcbiAgLyoqIE51bVx1MDBFOXJvIGRlIGxhIHBpXHUwMEU4Y2UgKHN1cmZhY2UgZCd1biBzZXVsIHRlbmFudCkgXHUwMEUwIGxhcXVlbGxlIGFwcGFydGllbnQgY2hhcXVlIGdyb3VwZSBkZSBzb21tZXRzLiAqL1xuICBwcml2YXRlIHBpZWNlcygpOiBJbnQzMkFycmF5IHtcbiAgICBpZiAodGhpcy5waWVjZU9mKSByZXR1cm4gdGhpcy5waWVjZU9mO1xuICAgIGNvbnN0IHsgbWRsLCB2dHggfSA9IHRoaXMubW9kZWwsIHBpZWNlID0gbmV3IEludDMyQXJyYXkodGhpcy5ncm91cENvdW50KS5maWxsKC0xKSwgUCA9IHRoaXMucG9zaXRpb25zLCBsaW5rcyA9IG5ldyBNYXA8bnVtYmVyLCBudW1iZXJbXT4oKTtcbiAgICBjb25zdCBsaW5rID0gKGE6IG51bWJlciwgYjogbnVtYmVyKTogdm9pZCA9PiB7IGNvbnN0IGwgPSBsaW5rcy5nZXQoYSk7IGlmIChsKSBsLnB1c2goYik7IGVsc2UgbGlua3Muc2V0KGEsIFtiXSk7IH07XG4gICAgbGV0IGlkID0gMDtcbiAgICBtZGwuYm9keVBhcnRzLmZvckVhY2goKGIsIHApID0+IGIubW9kZWxzLmZvckVhY2goKG0sIGspID0+IHtcbiAgICAgIGNvbnN0IHNlZWRzID0gbmV3IFNldDxudW1iZXI+KCk7XG4gICAgICB2dHghLmJvZHlQYXJ0c1twXT8uW2tdPy5bMF0/Lm1lc2hlcy5mb3JFYWNoKChpZHgsIGgpID0+IHsgY29uc3QgbyA9IG0udmVydGV4U3RhcnQgKyAobS5tZXNoZXNbaF0/LnZlcnRleE9mZnNldCA/PyAwKTsgZm9yIChsZXQgaSA9IDA7IGkgPCBpZHgubGVuZ3RoOyBpICs9IDMpIGZvciAobGV0IGUgPSAwOyBlIDwgMzsgZSsrKSB7IGNvbnN0IHggPSB0aGlzLmdyb3VwW28gKyBpZHhbaSArIGVdIV0hLCB5ID0gdGhpcy5ncm91cFtvICsgaWR4W2kgKyAoKGUgKyAxKSAlIDMpXSFdITsgc2VlZHMuYWRkKHgpOyBsaW5rKHgsIHkpOyBsaW5rKHksIHgpOyB9IH0pO1xuICAgICAgZm9yIChjb25zdCBzIG9mIHNlZWRzKSB7XG4gICAgICAgIGlmIChwaWVjZVtzXSEgPj0gMCkgY29udGludWU7XG4gICAgICAgIGNvbnN0IHN0YWNrID0gW3NdOyBwaWVjZVtzXSA9IGlkO1xuICAgICAgICB3aGlsZSAoc3RhY2subGVuZ3RoKSBmb3IgKGNvbnN0IG4gb2YgbGlua3MuZ2V0KHN0YWNrLnBvcCgpISkgPz8gW10pIGlmIChwaWVjZVtuXSEgPCAwKSB7IHBpZWNlW25dID0gaWQ7IHN0YWNrLnB1c2gobik7IH1cbiAgICAgICAgaWQrKztcbiAgICAgIH1cbiAgICAgIC8vIExlcyBuaXZlYXV4IGRlIGRcdTAwRTl0YWlsIHNpbXBsaWZpXHUwMEU5cyBvbnQgbGV1cnMgcHJvcHJlcyBzb21tZXRzIDogaWxzIHN1aXZlbnQgbGEgcGlcdTAwRThjZSBsYSBwbHVzIHByb2NoZS5cbiAgICAgIGNvbnN0IGtub3duID0gWy4uLnNlZWRzXTtcbiAgICAgIGZvciAobGV0IHYgPSBtLnZlcnRleFN0YXJ0OyB2IDwgbS52ZXJ0ZXhTdGFydCArIG0ubnVtVmVydGljZXM7IHYrKykge1xuICAgICAgICBjb25zdCBnID0gdGhpcy5ncm91cFt2XSE7XG4gICAgICAgIGlmIChwaWVjZVtnXSEgPj0gMCB8fCAha25vd24ubGVuZ3RoKSBjb250aW51ZTtcbiAgICAgICAgbGV0IGJlc3QgPSBJbmZpbml0eTtcbiAgICAgICAgZm9yIChjb25zdCBuIG9mIGtub3duKSB7IGNvbnN0IG8gPSB0aGlzLmZpcnN0W25dISAqIDMsIGQgPSAoUFtvXSEgLSBQW3YgKiAzXSEpICoqIDIgKyAoUFtvICsgMV0hIC0gUFt2ICogMyArIDFdISkgKiogMiArIChQW28gKyAyXSEgLSBQW3YgKiAzICsgMl0hKSAqKiAyOyBpZiAoZCA8IGJlc3QpIHsgYmVzdCA9IGQ7IHBpZWNlW2ddID0gcGllY2Vbbl0hOyB9IH1cbiAgICAgIH1cbiAgICB9KSk7XG4gICAgcmV0dXJuICh0aGlzLnBpZWNlT2YgPSBwaWVjZSk7XG4gIH1cbiAgcGllY2VBdCh2ZXJ0ZXg6IG51bWJlcik6IG51bWJlciB7IHJldHVybiB0aGlzLnBpZWNlcygpW3RoaXMuZ3JvdXBbdmVydGV4XSFdITsgfVxuICBwaWVjZVZlcnRpY2VzKHNlbGVjdGVkOiBSZWFkb25seVNldDxudW1iZXI+KTogU2V0PG51bWJlcj4geyBjb25zdCBwaWVjZSA9IHRoaXMucGllY2VzKCksIG91dCA9IG5ldyBTZXQ8bnVtYmVyPigpOyB0aGlzLmdyb3VwLmZvckVhY2goKGcsIHYpID0+IHsgaWYgKHNlbGVjdGVkLmhhcyhwaWVjZVtnXSEpKSBvdXQuYWRkKHYpOyB9KTsgcmV0dXJuIG91dDsgfVxuXG4gIC8qKiBBcHBsaXF1ZSB1bmUgdHJhbnNmb3JtYXRpb24gKDMgXHUwMEQ3IDQsIGRhbnMgbCdlc3BhY2UgYWZmaWNoXHUwMEU5KSBcdTAwRTAgZGVzIHBpXHUwMEU4Y2VzLCBcdTAwRTAgcGFydGlyIGRlcyBwb3NpdGlvbnMgYHN0YXJ0YC4gKi9cbiAgdHJhbnNmb3JtKHNlbGVjdGVkOiBSZWFkb25seVNldDxudW1iZXI+LCB0OiBBcnJheUxpa2U8bnVtYmVyPiwgc3RhcnQ6IEZsb2F0MzJBcnJheSwgc2tpbjogRmxvYXQ2NEFycmF5KTogdm9pZCB7XG4gICAgY29uc3QgcGllY2UgPSB0aGlzLnBpZWNlcygpLCBtb3ZlZCA9IG5ldyBNYXA8bnVtYmVyLCBWMz4oKSwgUCA9IHRoaXMucG9zaXRpb25zO1xuICAgIHRoaXMuZ3JvdXAuZm9yRWFjaCgoZywgdikgPT4ge1xuICAgICAgaWYgKCFzZWxlY3RlZC5oYXMocGllY2VbZ10hKSkgcmV0dXJuO1xuICAgICAgbGV0IHRvID0gbW92ZWQuZ2V0KGcpO1xuICAgICAgaWYgKCF0bykge1xuICAgICAgICBjb25zdCBtID0gdGhpcy5ibGVuZCh2LCBza2luKSwgYXQgPSAoYTogQXJyYXlMaWtlPG51bWJlcj4sIHg6IG51bWJlciwgeTogbnVtYmVyLCB6OiBudW1iZXIpOiBWMyA9PiBbYVswXSEgKiB4ICsgYVsxXSEgKiB5ICsgYVsyXSEgKiB6ICsgYVszXSEsIGFbNF0hICogeCArIGFbNV0hICogeSArIGFbNl0hICogeiArIGFbN10hLCBhWzhdISAqIHggKyBhWzldISAqIHkgKyBhWzEwXSEgKiB6ICsgYVsxMV0hXTtcbiAgICAgICAgY29uc3Qgc2hvd24gPSBhdChtLCBzdGFydFt2ICogM10hLCBzdGFydFt2ICogMyArIDFdISwgc3RhcnRbdiAqIDMgKyAyXSEpLCBnb2FsID0gYXQodCwgLi4uc2hvd24pO1xuICAgICAgICAvLyBMZSBtXHUwMEU5bGFuZ2UgZGUgcGx1c2lldXJzIG9zIG4nZXN0IHBhcyB1bmUgc2ltcGxlIHJvdGF0aW9uIDogaW52ZXJzaW9uIGNvbXBsXHUwMEU4dGUuXG4gICAgICAgIGNvbnN0IFt4LCB5LCB6XSA9IFtnb2FsWzBdIC0gbVszXSEsIGdvYWxbMV0gLSBtWzddISwgZ29hbFsyXSAtIG1bMTFdIV0sIFthLCBiLCBjLCAsIGQsIGUsIGYsICwgaSwgaiwga10gPSBtIGFzIFtudW1iZXIsIG51bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlciwgbnVtYmVyXTtcbiAgICAgICAgY29uc3QgQSA9IGUgKiBrIC0gZiAqIGosIEIgPSBmICogaSAtIGQgKiBrLCBDID0gZCAqIGogLSBlICogaSwgZGV0ID0gYSAqIEEgKyBiICogQiArIGMgKiBDO1xuICAgICAgICB0byA9IE1hdGguYWJzKGRldCkgPCAxZS05ID8gW3N0YXJ0W3YgKiAzXSEsIHN0YXJ0W3YgKiAzICsgMV0hLCBzdGFydFt2ICogMyArIDJdIV0gOiBbKEEgKiB4ICsgKGMgKiBqIC0gYiAqIGspICogeSArIChiICogZiAtIGMgKiBlKSAqIHopIC8gZGV0LCAoQiAqIHggKyAoYSAqIGsgLSBjICogaSkgKiB5ICsgKGMgKiBkIC0gYSAqIGYpICogeikgLyBkZXQsIChDICogeCArIChiICogaSAtIGEgKiBqKSAqIHkgKyAoYSAqIGUgLSBiICogZCkgKiB6KSAvIGRldF07XG4gICAgICAgIG1vdmVkLnNldChnLCB0byk7XG4gICAgICB9XG4gICAgICBQLnNldCh0bywgdiAqIDMpO1xuICAgIH0pO1xuICAgIHRoaXMudXBkYXRlTm9ybWFscygpO1xuICB9XG4gIC8qKiBSZXRpcmUgZGVzIHBpXHUwMEU4Y2VzIGVuIHJcdTAwRTlkdWlzYW50IGxldXJzIHRyaWFuZ2xlcyBcdTAwRTAgdW4gcG9pbnQuICovXG4gIGNvbGxhcHNlKHNlbGVjdGVkOiBSZWFkb25seVNldDxudW1iZXI+KTogdm9pZCB7XG4gICAgY29uc3QgcGllY2UgPSB0aGlzLnBpZWNlcygpLCBjZW50ZXJzID0gbmV3IE1hcDxudW1iZXIsIFYzPigpLCBQID0gdGhpcy5wb3NpdGlvbnM7XG4gICAgdGhpcy5ncm91cC5mb3JFYWNoKChnLCB2KSA9PiB7IGNvbnN0IHAgPSBwaWVjZVtnXSE7IGlmICghc2VsZWN0ZWQuaGFzKHApKSByZXR1cm47IGxldCBjID0gY2VudGVycy5nZXQocCk7IGlmICghYykgY2VudGVycy5zZXQocCwgKGMgPSBbUFt2ICogM10hLCBQW3YgKiAzICsgMV0hLCBQW3YgKiAzICsgMl0hXSkpOyBQLnNldChjLCB2ICogMyk7IH0pO1xuICAgIHRoaXMudXBkYXRlTm9ybWFscygpO1xuICB9XG4gIHByaXZhdGUgYmxlbmQodjogbnVtYmVyLCBza2luOiBGbG9hdDY0QXJyYXkpOiBudW1iZXJbXSB7XG4gICAgY29uc3QgdnZkID0gdGhpcy5tb2RlbC52dmQhLCBtID0gbmV3IEFycmF5PG51bWJlcj4oMTIpLmZpbGwoMCk7XG4gICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHsgY29uc3QgdyA9IHZ2ZC5ib25lV2VpZ2h0c1t2ICogNCArIGtdITsgaWYgKHcpIHsgY29uc3QgbyA9IHZ2ZC5ib25lSW5kaWNlc1t2ICogNCArIGtdISAqIDEyOyBmb3IgKGxldCBpID0gMDsgaSA8IDEyOyBpKyspIG1baV0hICs9IHNraW5bbyArIGldISAqIHc7IH0gfVxuICAgIHJldHVybiBtO1xuICB9XG5cbiAgbG9hZChwb3NpdGlvbnM6IEZsb2F0MzJBcnJheSk6IHZvaWQgeyB0aGlzLnBvc2l0aW9ucy5zZXQocG9zaXRpb25zKTsgdGhpcy51cGRhdGVOb3JtYWxzKCk7IH1cblxuICBwcml2YXRlIHNtb290aE5vcm1hbHMoKTogRmxvYXQzMkFycmF5IHtcbiAgICBjb25zdCBuID0gbmV3IEZsb2F0MzJBcnJheSh0aGlzLmdyb3VwQ291bnQgKiAzKSwgUCA9IHRoaXMucG9zaXRpb25zLCBUID0gdGhpcy50cmlhbmdsZXM7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBULmxlbmd0aDsgaSArPSAzKSB7XG4gICAgICBjb25zdCBhID0gVFtpXSEgKiAzLCBiID0gVFtpICsgMV0hICogMywgYyA9IFRbaSArIDJdISAqIDM7XG4gICAgICBjb25zdCB1eCA9IFBbYl0hIC0gUFthXSEsIHV5ID0gUFtiICsgMV0hIC0gUFthICsgMV0hLCB1eiA9IFBbYiArIDJdISAtIFBbYSArIDJdISwgdnggPSBQW2NdISAtIFBbYV0hLCB2eSA9IFBbYyArIDFdISAtIFBbYSArIDFdISwgdnogPSBQW2MgKyAyXSEgLSBQW2EgKyAyXSE7XG4gICAgICBjb25zdCB4ID0gdXkgKiB2eiAtIHV6ICogdnksIHkgPSB1eiAqIHZ4IC0gdXggKiB2eiwgeiA9IHV4ICogdnkgLSB1eSAqIHZ4O1xuICAgICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHsgY29uc3QgZyA9IHRoaXMuZ3JvdXBbVFtpICsga10hXSEgKiAzOyBuW2ddISArPSB4OyBuW2cgKyAxXSEgKz0geTsgbltnICsgMl0hICs9IHo7IH1cbiAgICB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBuLmxlbmd0aDsgaSArPSAzKSB7IGNvbnN0IGwgPSBNYXRoLmh5cG90KG5baV0hLCBuW2kgKyAxXSEsIG5baSArIDJdISk7IGlmIChsID4gMWUtMTIpIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSBuW2kgKyBrXSEgLz0gbDsgfVxuICAgIHJldHVybiBuO1xuICB9XG5cbiAgLyoqIEZhaXQgdG91cm5lciBjaGFxdWUgbm9ybWFsZSBkJ29yaWdpbmUgY29tbWUgbGEgc3VyZmFjZSBhIHRvdXJuXHUwMEU5IDogbGVzIGFyXHUwMEVBdGVzIHZpdmVzIHNvbnQgY29uc2Vydlx1MDBFOWVzLiAqL1xuICBwcml2YXRlIHVwZGF0ZU5vcm1hbHMoKTogdm9pZCB7XG4gICAgY29uc3Qgbm93ID0gdGhpcy5zbW9vdGhOb3JtYWxzKCksIGd1aWRlID0gdGhpcy5ndWlkZXMobm93KSwgRyA9IHRoaXMuYmFzZUd1aWRlO1xuICAgIGZvciAobGV0IHYgPSAwOyB2IDwgdGhpcy5ncm91cC5sZW5ndGg7IHYrKykge1xuICAgICAgY29uc3QgZyA9IHRoaXMuZ3JvdXBbdl0hICogMywgbyA9IHYgKiAzO1xuICAgICAgY29uc3QgW2F4LCBheSwgYXpdID0gW3RoaXMuYmFzZVNtb290aFtnXSEsIHRoaXMuYmFzZVNtb290aFtnICsgMV0hLCB0aGlzLmJhc2VTbW9vdGhbZyArIDJdIV0sIFtieCwgYnksIGJ6XSA9IFtub3dbZ10hLCBub3dbZyArIDFdISwgbm93W2cgKyAyXSFdO1xuICAgICAgY29uc3QgZCA9IGF4ICogYnggKyBheSAqIGJ5ICsgYXogKiBieiwgeCA9IHRoaXMuYmFzZU5vcm1hbHNbb10hLCB5ID0gdGhpcy5iYXNlTm9ybWFsc1tvICsgMV0hLCB6ID0gdGhpcy5iYXNlTm9ybWFsc1tvICsgMl0hO1xuICAgICAgY29uc3QgW2V4LCBleSwgZXpdID0gW0dbZ10hLCBHW2cgKyAxXSEsIEdbZyArIDJdIV0sIFtmeCwgZnksIGZ6XSA9IFtndWlkZVtnXSEsIGd1aWRlW2cgKyAxXSEsIGd1aWRlW2cgKyAyXSFdLCBzYW1lID0gZCA+IDAuOTk5OTk5ICYmIGV4ICogZnggKyBleSAqIGZ5ICsgZXogKiBmeiA+IDAuOTk5OTk5O1xuICAgICAgaWYgKCFzYW1lICYmIChleCB8fCBleSB8fCBleikgJiYgKGZ4IHx8IGZ5IHx8IGZ6KSAmJiAoYXggfHwgYXkgfHwgYXopICYmIChieCB8fCBieSB8fCBieikpIHtcbiAgICAgICAgLy8gUmVwXHUwMEU4cmUgY29tcGxldCAobm9ybWFsZSwgYXJcdTAwRUF0ZSwgcGVycGVuZGljdWxhaXJlKSBhdmFudCBldCBhcHJcdTAwRThzIDogZXhhY3QgcG91ciB1bmUgcGlcdTAwRThjZSB0b3Vyblx1MDBFOWUuXG4gICAgICAgIGNvbnN0IG4gPSBheCAqIHggKyBheSAqIHkgKyBheiAqIHosIGUgPSBleCAqIHggKyBleSAqIHkgKyBleiAqIHosIGMgPSAoYXkgKiBleiAtIGF6ICogZXkpICogeCArIChheiAqIGV4IC0gYXggKiBleikgKiB5ICsgKGF4ICogZXkgLSBheSAqIGV4KSAqIHo7XG4gICAgICAgIHRoaXMubm9ybWFscy5zZXQoW2J4ICogbiArIGZ4ICogZSArIChieSAqIGZ6IC0gYnogKiBmeSkgKiBjLCBieSAqIG4gKyBmeSAqIGUgKyAoYnogKiBmeCAtIGJ4ICogZnopICogYywgYnogKiBuICsgZnogKiBlICsgKGJ4ICogZnkgLSBieSAqIGZ4KSAqIGNdLCBvKTtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICBpZiAoZCA+IDAuOTk5OTk5IHx8IGQgPCAtMC45OSB8fCAhKGF4IHx8IGF5IHx8IGF6KSB8fCAhKGJ4IHx8IGJ5IHx8IGJ6KSkgeyB0aGlzLm5vcm1hbHMuc2V0KFt4LCB5LCB6XSwgbyk7IGNvbnRpbnVlOyB9XG4gICAgICBjb25zdCBjeCA9IGF5ICogYnogLSBheiAqIGJ5LCBjeSA9IGF6ICogYnggLSBheCAqIGJ6LCBjeiA9IGF4ICogYnkgLSBheSAqIGJ4LCBrID0gKGN4ICogeCArIGN5ICogeSArIGN6ICogeikgLyAoMSArIGQpO1xuICAgICAgdGhpcy5ub3JtYWxzLnNldChbeCAqIGQgKyAoY3kgKiB6IC0gY3ogKiB5KSArIGN4ICogaywgeSAqIGQgKyAoY3ogKiB4IC0gY3ggKiB6KSArIGN5ICogaywgeiAqIGQgKyAoY3ggKiB5IC0gY3kgKiB4KSArIGN6ICoga10sIG8pO1xuICAgIH1cbiAgfVxuXG4gIC8qKlxuICAgKiBBcHBsaXF1ZSB1biBjb3VwIGRlIHBpbmNlYXUuIGBza2luYCA6IG1hdHJpY2VzIDN4NCAocG9zZSBcdTIxOTIgbW9kXHUwMEU4bGUgYWZmaWNoXHUwMEU5KSBwYXIgb3MgOyBgYWN0aXZlYCA6IHBsYWdlcyBkZSBzb21tZXRzIHZpc2libGVzLlxuICAgKiBgZGlyZWN0aW9uYCBlc3QgZXhwcmltXHUwMEU5ZSBkYW5zIGwnZXNwYWNlIGFmZmljaFx1MDBFOS5cbiAgICovXG4gIHN0cm9rZShicnVzaDogQnJ1c2gsIGNlbnRlcjogVjMsIGRpcmVjdGlvbjogVjMsIHJhZGl1czogbnVtYmVyLCBhbW91bnQ6IG51bWJlciwgc2tpbjogRmxvYXQ2NEFycmF5LCBhY3RpdmU6IFtudW1iZXIsIG51bWJlcl1bXSwgc2VsZWN0aW9uOiBNYXA8bnVtYmVyLCBudW1iZXI+IHwgbnVsbCk6IE1hcDxudW1iZXIsIG51bWJlcj4ge1xuICAgIGNvbnN0IFAgPSB0aGlzLnBvc2l0aW9ucywgd2VpZ2h0cyA9IHNlbGVjdGlvbiA/PyBuZXcgTWFwPG51bWJlciwgbnVtYmVyPigpLCByZXAgPSBuZXcgTWFwPG51bWJlciwgbnVtYmVyPigpO1xuICAgIGNvbnN0IG1hdHJpeCA9ICh2OiBudW1iZXIpOiBudW1iZXJbXSA9PiB0aGlzLmJsZW5kKHYsIHNraW4pO1xuICAgIGZvciAoY29uc3QgW2Zyb20sIHRvXSBvZiBhY3RpdmUpIGZvciAobGV0IHYgPSBmcm9tOyB2IDwgdG87IHYrKykge1xuICAgICAgY29uc3QgZyA9IHRoaXMuZ3JvdXBbdl0hO1xuICAgICAgaWYgKHJlcC5oYXMoZykpIGNvbnRpbnVlO1xuICAgICAgaWYgKHNlbGVjdGlvbiAmJiAhc2VsZWN0aW9uLmhhcyhnKSkgY29udGludWU7XG4gICAgICBjb25zdCBtID0gbWF0cml4KHYpLCB4ID0gUFt2ICogM10hLCB5ID0gUFt2ICogMyArIDFdISwgeiA9IFBbdiAqIDMgKyAyXSE7XG4gICAgICBpZiAoIXNlbGVjdGlvbikge1xuICAgICAgICBjb25zdCBkID0gTWF0aC5oeXBvdChtWzBdISAqIHggKyBtWzFdISAqIHkgKyBtWzJdISAqIHogKyBtWzNdISAtIGNlbnRlclswXSwgbVs0XSEgKiB4ICsgbVs1XSEgKiB5ICsgbVs2XSEgKiB6ICsgbVs3XSEgLSBjZW50ZXJbMV0sIG1bOF0hICogeCArIG1bOV0hICogeSArIG1bMTBdISAqIHogKyBtWzExXSEgLSBjZW50ZXJbMl0pIC8gcmFkaXVzO1xuICAgICAgICBpZiAoZCA+PSAxKSB7IHJlcC5zZXQoZywgLTEpOyBjb250aW51ZTsgfVxuICAgICAgICB3ZWlnaHRzLnNldChnLCAoMSAtIGQgKiBkKSAqKiAyKTtcbiAgICAgIH1cbiAgICAgIHJlcC5zZXQoZywgdik7XG4gICAgfVxuICAgIGNvbnN0IHNtb290aCA9IGJydXNoID09PSAnZ29uZmxlcicgPyB0aGlzLnNtb290aE5vcm1hbHMoKSA6IG51bGwsIG1vdmVzID0gbmV3IE1hcDxudW1iZXIsIFYzPigpO1xuICAgIGNvbnN0IGF0ID0gbmV3IE1hcDxudW1iZXIsIG51bWJlcj4oKTtcbiAgICBpZiAoYnJ1c2ggPT09ICdsaXNzZXInKSB0aGlzLmdyb3VwLmZvckVhY2goKGcsIHYpID0+IHsgaWYgKCFhdC5oYXMoZykpIGF0LnNldChnLCB2KTsgfSk7XG4gICAgZm9yIChjb25zdCBbZywgd10gb2Ygd2VpZ2h0cykge1xuICAgICAgY29uc3QgdiA9IHJlcC5nZXQoZyk7XG4gICAgICBpZiAodiA9PT0gdW5kZWZpbmVkIHx8IHYgPCAwKSBjb250aW51ZTtcbiAgICAgIGlmIChicnVzaCA9PT0gJ2xpc3NlcicpIHtcbiAgICAgICAgY29uc3QgbmVhciA9IHRoaXMubmVpZ2hib3Vyc1tnXSE7XG4gICAgICAgIGlmICghbmVhci5zaXplKSBjb250aW51ZTtcbiAgICAgICAgY29uc3QgYXZnOiBWMyA9IFswLCAwLCAwXTtcbiAgICAgICAgZm9yIChjb25zdCBuIG9mIG5lYXIpIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSBhdmdba10hICs9IFBbYXQuZ2V0KG4pISAqIDMgKyBrXSEgLyBuZWFyLnNpemU7XG4gICAgICAgIG1vdmVzLnNldChnLCBbMCwgMSwgMl0ubWFwKChrKSA9PiAoYXZnW2tdISAtIFBbdiAqIDMgKyBrXSEpICogdyAqIE1hdGgubWluKDEsIGFtb3VudCkpIGFzIFYzKTtcbiAgICAgIH0gZWxzZSBpZiAoc21vb3RoKSBtb3Zlcy5zZXQoZywgWzAsIDEsIDJdLm1hcCgoaykgPT4gc21vb3RoW2cgKiAzICsga10hICogdyAqIGFtb3VudCkgYXMgVjMpO1xuICAgICAgZWxzZSB7IGNvbnN0IG0gPSBtYXRyaXgodik7IG1vdmVzLnNldChnLCBbMCwgMSwgMl0ubWFwKChrKSA9PiAobVtrXSEgKiBkaXJlY3Rpb25bMF0gKyBtWzQgKyBrXSEgKiBkaXJlY3Rpb25bMV0gKyBtWzggKyBrXSEgKiBkaXJlY3Rpb25bMl0pICogdyAqIGFtb3VudCkgYXMgVjMpOyB9XG4gICAgfVxuICAgIHRoaXMuZ3JvdXAuZm9yRWFjaCgoZywgdikgPT4geyBjb25zdCBkID0gbW92ZXMuZ2V0KGcpOyBpZiAoZCkgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIFBbdiAqIDMgKyBrXSEgKz0gZFtrXSE7IH0pO1xuICAgIHRoaXMudXBkYXRlTm9ybWFscygpO1xuICAgIHJldHVybiB3ZWlnaHRzO1xuICB9XG59XG4iLCAiLyoqIEFuY3JhZ2VzIChcdTAwQUIgYXR0YWNobWVudHMgXHUwMEJCKSA6IGFuZ2xlcyBldCBtYXRyaWNlcyBkZSBTb3VyY2UsIGxpZ25lIFFDIGV0IGRcdTAwRTljYWxhZ2VzIGR1IHBsdWdpbiBTdG9yZS4gKi9cbmltcG9ydCB0eXBlIHsgQXR0YWNobWVudCB9IGZyb20gJy4uL2NvcmUvbWRsLnRzJztcbmltcG9ydCB7IGNvbmNhdCwgaW52ZXJ0UmlnaWQgfSBmcm9tICcuLi9jb3JlL21hdGgudHMnO1xuXG4vKiogYHNvdXJjZWAgOiBwb3NpdGlvbiBkYW5zIGxlIGZpY2hpZXIgZCdvcmlnaW5lLCBvdSAtMSBwb3VyIHVuIGFuY3JhZ2UgYWpvdXRcdTAwRTkuICovXG5leHBvcnQgaW50ZXJmYWNlIEVkaXRlZEF0dGFjaG1lbnQgZXh0ZW5kcyBBdHRhY2htZW50IHsgc291cmNlOiBudW1iZXI7IH1cbmV4cG9ydCB0eXBlIFRyaXBsZSA9IFtudW1iZXIsIG51bWJlciwgbnVtYmVyXTtcbmV4cG9ydCBjb25zdCBJREVOVElUWTogcmVhZG9ubHkgbnVtYmVyW10gPSBbMSwgMCwgMCwgMCwgMCwgMSwgMCwgMCwgMCwgMCwgMSwgMF07XG5jb25zdCBSQUQgPSBNYXRoLlBJIC8gMTgwO1xuXG4vKiogQW5nbGVNYXRyaXggOiBhbmdsZXMgZW4gZGVnclx1MDBFOXMsIGRhbnMgbCdvcmRyZSB0YW5nYWdlLCBsYWNldCwgcm91bGlzLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNvbXBvc2VNYXRyaXgocG9zaXRpb246IFRyaXBsZSwgW3BpdGNoLCB5YXcsIHJvbGxdOiBUcmlwbGUpOiBudW1iZXJbXSB7XG4gIGNvbnN0IHNwID0gTWF0aC5zaW4ocGl0Y2ggKiBSQUQpLCBjcCA9IE1hdGguY29zKHBpdGNoICogUkFEKSwgc3kgPSBNYXRoLnNpbih5YXcgKiBSQUQpLCBjeSA9IE1hdGguY29zKHlhdyAqIFJBRCksIHNyID0gTWF0aC5zaW4ocm9sbCAqIFJBRCksIGNyID0gTWF0aC5jb3Mocm9sbCAqIFJBRCk7XG4gIHJldHVybiBbY3AgKiBjeSwgc3IgKiBzcCAqIGN5IC0gY3IgKiBzeSwgY3IgKiBzcCAqIGN5ICsgc3IgKiBzeSwgcG9zaXRpb25bMF0sIGNwICogc3ksIHNyICogc3AgKiBzeSArIGNyICogY3ksIGNyICogc3AgKiBzeSAtIHNyICogY3ksIHBvc2l0aW9uWzFdLCAtc3AsIHNyICogY3AsIGNyICogY3AsIHBvc2l0aW9uWzJdXTtcbn1cbmV4cG9ydCBjb25zdCBtYXRyaXhQb3NpdGlvbiA9IChtOiBBcnJheUxpa2U8bnVtYmVyPik6IFRyaXBsZSA9PiBbbVszXSEsIG1bN10hLCBtWzExXSFdO1xuLyoqIE1hdHJpeEFuZ2xlcyAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1hdHJpeEFuZ2xlcyhtOiBBcnJheUxpa2U8bnVtYmVyPik6IFRyaXBsZSB7XG4gIGNvbnN0IGZsYXQgPSBNYXRoLmh5cG90KG1bMF0hLCBtWzRdISksIHBpdGNoID0gTWF0aC5hdGFuMigtbVs4XSEsIGZsYXQpIC8gUkFEO1xuICByZXR1cm4gZmxhdCA+IDAuMDAxID8gW3BpdGNoLCBNYXRoLmF0YW4yKG1bNF0hLCBtWzBdISkgLyBSQUQsIE1hdGguYXRhbjIobVs5XSEsIG1bMTBdISkgLyBSQURdIDogW3BpdGNoLCBNYXRoLmF0YW4yKC1tWzFdISwgbVs1XSEpIC8gUkFELCAwXTtcbn1cbmV4cG9ydCBmdW5jdGlvbiBtdWx0aXBseShhOiBBcnJheUxpa2U8bnVtYmVyPiwgYjogQXJyYXlMaWtlPG51bWJlcj4pOiBudW1iZXJbXSB7IGNvbnN0IG91dCA9IG5ldyBBcnJheTxudW1iZXI+KDEyKTsgY29uY2F0KGEgYXMgbnVtYmVyW10sIDAsIGIgYXMgbnVtYmVyW10sIDAsIG91dCwgMCk7IHJldHVybiBvdXQ7IH1cbmV4cG9ydCBmdW5jdGlvbiBpbnZlcnQobTogQXJyYXlMaWtlPG51bWJlcj4pOiBudW1iZXJbXSB7IGNvbnN0IG91dCA9IG5ldyBBcnJheTxudW1iZXI+KDEyKTsgaW52ZXJ0UmlnaWQobSBhcyBudW1iZXJbXSwgMCwgb3V0LCAwKTsgcmV0dXJuIG91dDsgfVxuXG5jb25zdCB0cmltID0gKHY6IG51bWJlciwgZGlnaXRzOiBudW1iZXIpOiBzdHJpbmcgPT4geyBjb25zdCBzID0gU3RyaW5nKE51bWJlcih2LnRvRml4ZWQoZGlnaXRzKSkpOyByZXR1cm4gcyA9PT0gJy0wJyA/ICcwJyA6IHM7IH07XG5leHBvcnQgY29uc3QgdHJpcGxlID0gKHQ6IFRyaXBsZSwgZGlnaXRzID0gMyk6IHN0cmluZyA9PiB0Lm1hcCgodikgPT4gdHJpbSh2LCBkaWdpdHMpKS5qb2luKCcgJyk7XG5cbmV4cG9ydCBmdW5jdGlvbiBxY0xpbmUoYTogQXR0YWNobWVudCwgYm9uZTogc3RyaW5nKTogc3RyaW5nIHtcbiAgcmV0dXJuIGAkYXR0YWNobWVudCBcIiR7YS5uYW1lfVwiIFwiJHtib25lfVwiICR7dHJpcGxlKG1hdHJpeFBvc2l0aW9uKGEubG9jYWwpKX0gcm90YXRlICR7dHJpcGxlKG1hdHJpeEFuZ2xlcyhhLmxvY2FsKSl9YDtcbn1cblxuLyoqXG4gKiBWYWxldXJzIFx1MDBBQiBwb3NpdGlvbiBcdTAwQkIgZXQgXHUwMEFCIGFuZ2xlcyBcdTAwQkIgZHUgcGx1Z2luIFN0b3JlLCBwb3VyIHVuIGFjY2Vzc29pcmUgcGxhY1x1MDBFOSBwYXIgYGxvY2FsYCBkYW5zIHNvbiBhbmNyYWdlLlxuICogTGUgcGx1Z2luIGNvbXB0ZSBsYSBwb3NpdGlvbiBzdXIgbGVzIGF4ZXMgZHJvaXRlLCBhdmFudCBldCBoYXV0IGR1IGNoYXBlYXUgZFx1MDBFOWpcdTAwRTAgdG91cm5cdTAwRTkuIElsIGxhIGNhbGN1bGUgZGVwdWlzIGxlIGpvdWV1ciwgbWFpc1xuICogU2V0UGFyZW50QXR0YWNobWVudE1haW50YWluT2Zmc2V0IGxhIHJlcG9ydGUgdGVsbGUgcXVlbGxlIGRhbnMgbCdhbmNyYWdlIDogdlx1MDBFOXJpZmlcdTAwRTkgZGFucyBDb3VudGVyLVN0cmlrZTogU291cmNlICh2ZXJzaW9uIDExMzQ1MzE1KS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHN0b3JlT2Zmc2V0cyhsb2NhbDogQXJyYXlMaWtlPG51bWJlcj4pOiB7IHBvc2l0aW9uOiBUcmlwbGU7IGFuZ2xlczogVHJpcGxlIH0ge1xuICBjb25zdCBwID0gbWF0cml4UG9zaXRpb24obG9jYWwpLCBhbG9uZyA9IChjOiBudW1iZXIpOiBudW1iZXIgPT4gbG9jYWxbY10hICogcFswXSArIGxvY2FsWzQgKyBjXSEgKiBwWzFdICsgbG9jYWxbOCArIGNdISAqIHBbMl07XG4gIHJldHVybiB7IHBvc2l0aW9uOiBbLWFsb25nKDEpLCBhbG9uZygwKSwgYWxvbmcoMildLCBhbmdsZXM6IG1hdHJpeEFuZ2xlcyhsb2NhbCkgfTtcbn1cblxuLyoqIEludmVyc2UgZGUgc3RvcmVPZmZzZXRzIDogcGxhY2Ugclx1MDBFOWVsbGUgZGUgbCdhY2Nlc3NvaXJlIGRhbnMgbCdhbmNyYWdlIHBvdXIgdW5lIGNvbmZpZ3VyYXRpb24gZHUgcGx1Z2luLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGZyb21TdG9yZShwb3NpdGlvbjogVHJpcGxlLCBhbmdsZXM6IFRyaXBsZSk6IG51bWJlcltdIHtcbiAgY29uc3QgbSA9IGNvbXBvc2VNYXRyaXgoWzAsIDAsIDBdLCBhbmdsZXMpLCBbeCwgeSwgel0gPSBwb3NpdGlvbjtcbiAgZm9yIChsZXQgciA9IDA7IHIgPCAzOyByKyspIG1bciAqIDQgKyAzXSA9IC1tW3IgKiA0ICsgMV0hICogeCArIG1bciAqIDRdISAqIHkgKyBtW3IgKiA0ICsgMl0hICogejtcbiAgcmV0dXJuIG07XG59XG4iLCAiLyoqXG4gKiBUZXh0ZSBRQyBkJ3VuIG1vZFx1MDBFOGxlIGRcdTAwRTlqXHUwMEUwIGNvbXBpbFx1MDBFOS4gVW4gLm1kbCBuZSBnYXJkZSBwYXMgc29uIC5xYyA6IGxlIHRleHRlIGVzdCByZWNvbnN0cnVpdCBhdmVjIGxlcyBjb21tYW5kZXNcbiAqIHF1aSBwZXV2ZW50IFx1MDBFQXRyZSByXHUwMEU5YXBwbGlxdVx1MDBFOWVzIHNhbnMgcmVjb21waWxlciA7IGxlIHJlc3RlIChmb3JtZXMsIG9zLCBhbmltYXRpb25zKSBkZW1hbmRlIHN0dWRpb21kbC5cbiAqL1xuaW1wb3J0IHR5cGUgeyBIaXRib3gsIE1kbEZpbGUgfSBmcm9tICcuLi9jb3JlL21kbC50cyc7XG5pbXBvcnQgeyBjb21wb3NlTWF0cml4LCBxY0xpbmUsIHR5cGUgRWRpdGVkQXR0YWNobWVudCwgdHlwZSBUcmlwbGUgfSBmcm9tICcuL2F0dGFjaG1lbnRzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBIZWFkZXJFZGl0IHsgc3VyZmFjZVByb3A6IHN0cmluZzsgY2RNYXRlcmlhbHM6IHN0cmluZ1tdOyBleWU6IFRyaXBsZTsgaWxsdW06IFRyaXBsZTsgYm94ZXM6IEhpdGJveFtdOyB9XG5leHBvcnQgaW50ZXJmYWNlIFFjU2VxdWVuY2UgeyBuYW1lOiBzdHJpbmc7IGZwczogbnVtYmVyOyBsb29wOiBib29sZWFuOyBhY3Rpdml0eTogc3RyaW5nOyBmcmFtZXM6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBRY01vZGVsIHsgbWRsOiBNZGxGaWxlOyBhdHRhY2htZW50czogcmVhZG9ubHkgRWRpdGVkQXR0YWNobWVudFtdOyBoZWFkZXI6IEhlYWRlckVkaXQ7IHNjYWxlOiBudW1iZXI7IC8qKiBWaWRlIHNpIGwnXHUwMEU5Y2hlbGxlIGVzdCBtb2RpZmlhYmxlLiAqLyBzY2FsZUJsb2NrZXI6IHN0cmluZzsgc2VxdWVuY2VzOiBRY1NlcXVlbmNlW107IH1cbmV4cG9ydCBpbnRlcmZhY2UgUWNSZXN1bHQgeyBhdHRhY2htZW50czogRWRpdGVkQXR0YWNobWVudFtdOyBoZWFkZXI6IEhlYWRlckVkaXQ7IHNjYWxlOiBudW1iZXI7IHNlcXVlbmNlczogeyBmcHM6IG51bWJlcjsgbG9vcDogYm9vbGVhbiB9W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgUWNQcm9ibGVtIHsgbGluZTogbnVtYmVyOyB0ZXh0OiBzdHJpbmc7IC8qKiBVbiBhdmVydGlzc2VtZW50IG4nZW1wXHUwMEVBY2hlIHBhcyBkJ2FwcGxpcXVlci4gKi8gd2FybmluZzogYm9vbGVhbjsgfVxuXG5jb25zdCBudW0gPSAodjogbnVtYmVyLCBkID0gNCk6IHN0cmluZyA9PiB7IGNvbnN0IHMgPSBTdHJpbmcoTnVtYmVyKHYudG9GaXhlZChkKSkpOyByZXR1cm4gcyA9PT0gJy0wJyA/ICcwJyA6IHM7IH07XG4vKiogJGV5ZXBvc2l0aW9uIGV0ICRpbGx1bXBvc2l0aW9uIHRvdXJuZW50IGxlIG1vZFx1MDBFOGxlIGQndW4gcXVhcnQgZGUgdG91ciA6IHggZHUgZmljaGllciBRQyA9IHkgZHUgbW9kXHUwMEU4bGUuICovXG5jb25zdCB0b1FjID0gKHA6IFRyaXBsZSk6IHN0cmluZyA9PiBbcFsxXSwgLXBbMF0sIHBbMl1dLm1hcCgodikgPT4gbnVtKHYpKS5qb2luKCcgJyk7XG5jb25zdCBmcm9tUWMgPSAoW2EsIGIsIGNdOiBUcmlwbGUpOiBUcmlwbGUgPT4gWy1iIHx8IDAsIGEsIGNdO1xuY29uc3QgYm94TGluZSA9IChiOiBIaXRib3gsIGJvbmU6IHN0cmluZyk6IHN0cmluZyA9PiBgJGhib3ggJHtiLmdyb3VwfSBcIiR7Ym9uZX1cIiAke1suLi5iLm1pbiwgLi4uYi5tYXhdLm1hcCgodikgPT4gbnVtKHYpKS5qb2luKCcgJyl9JHtiLm5hbWUgPyBgIFwiJHtiLm5hbWV9XCJgIDogJyd9YDtcblxuZXhwb3J0IGZ1bmN0aW9uIG9yaWdpbmFsSGVhZGVyKG1kbDogTWRsRmlsZSk6IEhlYWRlckVkaXQge1xuICByZXR1cm4geyBzdXJmYWNlUHJvcDogbWRsLnN1cmZhY2VQcm9wLCBjZE1hdGVyaWFsczogbWRsLnRleHR1cmVEaXJzLnNsaWNlKCksIGV5ZTogWy4uLm1kbC5leWVQb3NpdGlvbl0gYXMgVHJpcGxlLCBpbGx1bTogWy4uLm1kbC5yZWFkZXIudmVjMyg5MildIGFzIFRyaXBsZSwgYm94ZXM6IG1kbC5oaXRib3hTZXRzWzBdPy5ib3hlcy5zbGljZSgpID8/IFtdIH07XG59XG5cbmV4cG9ydCBmdW5jdGlvbiB3cml0ZVFjKG06IFFjTW9kZWwpOiBzdHJpbmcge1xuICBjb25zdCB7IG1kbCwgaGVhZGVyIH0gPSBtLCBib25lID0gKGk6IG51bWJlcik6IHN0cmluZyA9PiBtZGwuYm9uZXNbaV0/Lm5hbWUgPz8gJycsIG91dDogc3RyaW5nW10gPSBbXTtcbiAgY29uc3QgYmxvY2sgPSAodGl0bGU6IHN0cmluZywgbGluZXM6IHN0cmluZ1tdKTogdm9pZCA9PiB7IGlmIChsaW5lcy5sZW5ndGgpIG91dC5wdXNoKGAvLyAke3RpdGxlfWAsIC4uLmxpbmVzLCAnJyk7IH07XG4gIG91dC5wdXNoKCcvLyBRQyByZWNvbnN0cnVpdCBkZXB1aXMgbGUgbW9kXHUwMEU4bGUgY29tcGlsXHUwMEU5LicsICcvLyBNb2RpZmlleiB1bmUgbGlnbmUsIHB1aXMgY2xpcXVleiBzdXIgXHUwMEFCIEFwcGxpcXVlciBcdTAwQkIuJywgJycpO1xuICBibG9jayhgTW9kXHUwMEU4bGUgOiAke21kbC5uYW1lfWAsIG0uc2NhbGVCbG9ja2VyID8gW10gOiBbYCRzY2FsZSAke251bShtLnNjYWxlKX1gXSk7XG4gIGJsb2NrKCdNYXRpXHUwMEU4cmUgKHNvbnMgZXQgaW1wYWN0cyknLCBbYCRzdXJmYWNlcHJvcCBcIiR7aGVhZGVyLnN1cmZhY2VQcm9wfVwiYF0pO1xuICBibG9jaygnRG9zc2llcnMgZGVzIG1hdFx1MDBFOXJpYXV4JywgaGVhZGVyLmNkTWF0ZXJpYWxzLm1hcCgoZCkgPT4gYCRjZG1hdGVyaWFscyBcIiR7ZC5yZXBsYWNlKC9cXC8kLywgJycpfVwiYCkpO1xuICBibG9jaygnSGF1dGV1ciBkZXMgeWV1eCBldCBwb2ludCBkXHUyMDE5XHUwMEU5Y2xhaXJhZ2UnLCBbYCRleWVwb3NpdGlvbiAke3RvUWMoaGVhZGVyLmV5ZSl9YCwgYCRpbGx1bXBvc2l0aW9uICR7dG9RYyhoZWFkZXIuaWxsdW0pfWBdKTtcbiAgYmxvY2soJ0FuY3JhZ2VzIDogbm9tLCBvcywgcG9zaXRpb24sIHJvdGF0aW9uJywgbS5hdHRhY2htZW50cy5tYXAoKGEpID0+IHFjTGluZShhLCBib25lKGEuYm9uZSkpKSk7XG4gIGJsb2NrKCdab25lcyBkZSB0b3VjaGUgOiBncm91cGUsIG9zLCBjb2luIG1pbmltdW0sIGNvaW4gbWF4aW11bScsIGhlYWRlci5ib3hlcy5tYXAoKGIpID0+IGJveExpbmUoYiwgYm9uZShiLmJvbmUpKSkpO1xuICBibG9jaygnQW5pbWF0aW9ucyBjb250ZW51ZXMgZGFucyBjZSBtb2RcdTAwRThsZScsIG0uc2VxdWVuY2VzLm1hcCgocykgPT4gYCRzZXF1ZW5jZSBcIiR7cy5uYW1lfVwiIHsgZnBzICR7bnVtKHMuZnBzLCAzKX0ke3MubG9vcCA/ICcgbG9vcCcgOiAnJ30gfSAvLyAke3MuZnJhbWVzfSBpbWFnZSR7cy5mcmFtZXMgPiAxID8gJ3MnIDogJyd9JHtzLmFjdGl2aXR5ID8gYCwgJHtzLmFjdGl2aXR5fWAgOiAnJ31gKSk7XG4gIGNvbnN0IHBhcnRzID0gbWRsLmJvZHlQYXJ0cy5mbGF0TWFwKChiKSA9PiAoYi5tb2RlbHMubGVuZ3RoID4gMSA/IFtgLy8gICAkYm9keWdyb3VwIFwiJHtiLm5hbWV9XCIgOiAke2IubW9kZWxzLm1hcCgoeCkgPT4geC5uYW1lIHx8ICd2aWRlJykuam9pbignLCAnKX1gXSA6IFtdKSk7XG4gIGJsb2NrKCdQb3VyIGluZm9ybWF0aW9uIChkZW1hbmRlIHVuZSByZWNvbXBpbGF0aW9uKSA6JywgW2AvLyAgICRtb2RlbG5hbWUgXCIke21kbC5uYW1lfVwiYCwgLi4ucGFydHMsIC4uLm1kbC5pbmNsdWRlTW9kZWxzLm1hcCgoaSkgPT4gYC8vICAgJGluY2x1ZGVtb2RlbCBcIiR7aS5yZXBsYWNlKC9ebW9kZWxzXFwvLywgJycpfVwiYCldKTtcbiAgcmV0dXJuIGAke291dC5qb2luKCdcXG4nKS50cmltRW5kKCl9XFxuYDtcbn1cblxuaW50ZXJmYWNlIFRva2VuIHsgdGV4dDogc3RyaW5nOyBsaW5lOiBudW1iZXI7IHF1b3RlZDogYm9vbGVhbjsgfVxuaW50ZXJmYWNlIFN0YXRlbWVudCB7IGNvbW1hbmQ6IHN0cmluZzsgbGluZTogbnVtYmVyOyBhcmdzOiBUb2tlbltdOyB9XG5cbmZ1bmN0aW9uIHN0YXRlbWVudHModGV4dDogc3RyaW5nKTogU3RhdGVtZW50W10ge1xuICBjb25zdCB0b2tlbnM6IFRva2VuW10gPSBbXSwgcmUgPSAvXFwvXFwvW15cXG5dKnxcXC9cXCpbXFxzXFxTXSo/KD86XFwqXFwvfCQpfFwiKFteXCJcXG5dKilcIj98W3t9XXxbXlxcc3t9XCJdK3xcXG4vZztcbiAgbGV0IGxpbmUgPSAxO1xuICBmb3IgKGxldCBtID0gcmUuZXhlYyh0ZXh0KTsgbTsgbSA9IHJlLmV4ZWModGV4dCkpIHtcbiAgICBpZiAobVswXSA9PT0gJ1xcbicpIHsgbGluZSsrOyBjb250aW51ZTsgfVxuICAgIGlmIChtWzBdLnN0YXJ0c1dpdGgoJy8vJykpIGNvbnRpbnVlO1xuICAgIGlmIChtWzBdLnN0YXJ0c1dpdGgoJy8qJykpIHsgbGluZSArPSBtWzBdLnNwbGl0KCdcXG4nKS5sZW5ndGggLSAxOyBjb250aW51ZTsgfVxuICAgIHRva2Vucy5wdXNoKHsgdGV4dDogbVsxXSA/PyBtWzBdLCBsaW5lLCBxdW90ZWQ6IG1bMF0uc3RhcnRzV2l0aCgnXCInKSB9KTtcbiAgfVxuICBjb25zdCBvdXQ6IFN0YXRlbWVudFtdID0gW107XG4gIGxldCBkZXB0aCA9IDAsIGN1cnJlbnQ6IFN0YXRlbWVudCB8IG51bGwgPSBudWxsLCBsYXN0ID0gMDtcbiAgZm9yIChjb25zdCB0IG9mIHRva2Vucykge1xuICAgIGNvbnN0IG9wZW4gPSAhdC5xdW90ZWQgJiYgdC50ZXh0ID09PSAneycsIGNsb3NlID0gIXQucXVvdGVkICYmIHQudGV4dCA9PT0gJ30nO1xuICAgIC8vIFVuZSBjb21tYW5kZSBzZSB0ZXJtaW5lIGF2ZWMgc2EgbGlnbmUsIHNhdWYgc2kgdW4gYmxvYyB7IH0gZXN0IG91dmVydCBvdSBjb21tZW5jZSBcdTAwRTAgbGEgbGlnbmUgc3VpdmFudGUuXG4gICAgaWYgKGRlcHRoID09PSAwICYmICFvcGVuICYmICFjbG9zZSAmJiB0LmxpbmUgIT09IGxhc3QpIHsgY3VycmVudCA9IHsgY29tbWFuZDogdC5xdW90ZWQgPyAnJyA6IHQudGV4dC50b0xvd2VyQ2FzZSgpLCBsaW5lOiB0LmxpbmUsIGFyZ3M6IFtdIH07IG91dC5wdXNoKGN1cnJlbnQpOyBpZiAodC5xdW90ZWQpIGN1cnJlbnQuYXJncy5wdXNoKHQpOyB9XG4gICAgZWxzZSBjdXJyZW50Py5hcmdzLnB1c2godCk7XG4gICAgaWYgKG9wZW4pIGRlcHRoKys7IGVsc2UgaWYgKGNsb3NlKSBkZXB0aCA9IE1hdGgubWF4KDAsIGRlcHRoIC0gMSk7XG4gICAgbGFzdCA9IHQubGluZTtcbiAgfVxuICByZXR1cm4gb3V0O1xufVxuXG4vKiogQ29tbWFuZGVzIHV0aWxlcyBcdTAwRTAgc3R1ZGlvbWRsLCBzYW5zIGVmZmV0IHBvc3NpYmxlIHN1ciB1biBtb2RcdTAwRThsZSBkXHUwMEU5alx1MDBFMCBjb21waWxcdTAwRTkuICovXG5jb25zdCBORUVEU19DT01QSUxFID0gJ0NldHRlIGNvbW1hbmRlIGRlbWFuZGUgdW5lIHJlY29tcGlsYXRpb24uIE1ldHRlei1sYSBkYW5zIHVuIHZyYWkgZmljaGllciAucWMuJztcblxuZXhwb3J0IGZ1bmN0aW9uIHJlYWRRYyh0ZXh0OiBzdHJpbmcsIG06IFFjTW9kZWwpOiB7IHJlc3VsdDogUWNSZXN1bHQ7IHByb2JsZW1zOiBRY1Byb2JsZW1bXSB9IHtcbiAgY29uc3QgeyBtZGwgfSA9IG0sIHByb2JsZW1zOiBRY1Byb2JsZW1bXSA9IFtdLCBhdHRhY2htZW50czogRWRpdGVkQXR0YWNobWVudFtdID0gW10sIGJveGVzOiBIaXRib3hbXSA9IFtdLCBkaXJzOiBzdHJpbmdbXSA9IFtdLCBzZWVuID0gbmV3IFNldDxudW1iZXI+KCk7XG4gIGNvbnN0IGhlYWRlcjogSGVhZGVyRWRpdCA9IHsgLi4ubS5oZWFkZXIsIGNkTWF0ZXJpYWxzOiBkaXJzLCBib3hlcyB9LCBzZXF1ZW5jZXMgPSBtLnNlcXVlbmNlcy5tYXAoKHsgZnBzLCBsb29wIH0pID0+ICh7IGZwcywgbG9vcCB9KSk7XG4gIGxldCBzY2FsZSA9IG0uc2NhbGUsIGhhc0RpcnMgPSBmYWxzZTtcbiAgY29uc3QgYm9uZXMgPSBuZXcgTWFwKG1kbC5ib25lcy5tYXAoKGIpID0+IFtiLm5hbWUudG9Mb3dlckNhc2UoKSwgYi5pbmRleF0pKTtcbiAgZm9yIChjb25zdCB7IGNvbW1hbmQsIGxpbmUsIGFyZ3MgfSBvZiBzdGF0ZW1lbnRzKHRleHQpKSB7XG4gICAgY29uc3QgZmFpbCA9ICh0OiBzdHJpbmcpOiB2b2lkID0+IHsgcHJvYmxlbXMucHVzaCh7IGxpbmUsIHRleHQ6IHQsIHdhcm5pbmc6IGZhbHNlIH0pOyB9LCB3YXJuID0gKHQ6IHN0cmluZyk6IHZvaWQgPT4geyBwcm9ibGVtcy5wdXNoKHsgbGluZSwgdGV4dDogdCwgd2FybmluZzogdHJ1ZSB9KTsgfTtcbiAgICBjb25zdCB3b3JkcyA9IGFyZ3MubWFwKChhKSA9PiBhLnRleHQpLCBudW1iZXJzID0gKGZyb206IG51bWJlciwgY291bnQ6IG51bWJlcik6IG51bWJlcltdIHwgbnVsbCA9PiB7IGNvbnN0IG4gPSB3b3Jkcy5zbGljZShmcm9tLCBmcm9tICsgY291bnQpLm1hcCgodykgPT4gKHcudHJpbSgpID09PSAnJyA/IE5hTiA6IE51bWJlcih3KSkpOyBpZiAobi5sZW5ndGggPCBjb3VudCB8fCBuLnNvbWUoKHYpID0+ICFOdW1iZXIuaXNGaW5pdGUodikpKSB7IGZhaWwoYElsIGZhdXQgJHtjb3VudH0gbm9tYnJlJHtjb3VudCA+IDEgPyAncycgOiAnJ30gaWNpLmApOyByZXR1cm4gbnVsbDsgfSByZXR1cm4gbjsgfTtcbiAgICBjb25zdCBib25lT2YgPSAobmFtZTogc3RyaW5nIHwgdW5kZWZpbmVkKTogbnVtYmVyIHwgbnVsbCA9PiB7IGNvbnN0IGIgPSBib25lcy5nZXQoKG5hbWUgPz8gJycpLnRvTG93ZXJDYXNlKCkpOyBpZiAoYiA9PT0gdW5kZWZpbmVkKSB7IGZhaWwoYExcdTIwMTlvcyBcdTAwQUIgJHtuYW1lID8/ICcnfSBcdTAwQkIgblx1MjAxOWV4aXN0ZSBwYXMgZGFucyBjZSBtb2RcdTAwRThsZS5gKTsgcmV0dXJuIG51bGw7IH0gcmV0dXJuIGI7IH07XG4gICAgaWYgKGNvbW1hbmQgPT09ICckc2NhbGUnKSB7XG4gICAgICBjb25zdCBuID0gbnVtYmVycygwLCAxKTtcbiAgICAgIGlmIChuICYmIChuWzBdISA8IDAuMDEgfHwgblswXSEgPiAxMDApKSBmYWlsKCdMXHUyMDE5XHUwMEU5Y2hlbGxlIGRvaXQgXHUwMEVBdHJlIGNvbXByaXNlIGVudHJlIDAsMDEgZXQgMTAwLicpO1xuICAgICAgZWxzZSBpZiAobiAmJiBtLnNjYWxlQmxvY2tlciAmJiBuWzBdICE9PSAxKSBmYWlsKG0uc2NhbGVCbG9ja2VyKTtcbiAgICAgIGVsc2UgaWYgKG4gJiYgIW0uc2NhbGVCbG9ja2VyKSBzY2FsZSA9IG5bMF0hO1xuICAgIH0gZWxzZSBpZiAoY29tbWFuZCA9PT0gJyRzdXJmYWNlcHJvcCcpIHsgaWYgKC9eW1xceDIwLVxceDdlXSokLy50ZXN0KHdvcmRzWzBdID8/ICcnKSkgaGVhZGVyLnN1cmZhY2VQcm9wID0gd29yZHNbMF0gPz8gJyc7IGVsc2UgZmFpbCgnTm9tIGRlIG1hdGlcdTAwRThyZSBpbnZhbGlkZS4nKTsgfVxuICAgIGVsc2UgaWYgKGNvbW1hbmQgPT09ICckY2RtYXRlcmlhbHMnKSB7XG4gICAgICBoYXNEaXJzID0gdHJ1ZTtcbiAgICAgIGZvciAoY29uc3QgdyBvZiB3b3JkcykgeyBjb25zdCBkID0gdy5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXlxcLysvLCAnJykucmVwbGFjZSgvXm1hdGVyaWFsc1xcLy9pLCAnJykucmVwbGFjZSgvXFwvKiQvLCAnJyk7IGlmIChkLmluY2x1ZGVzKCcuLicpIHx8IC9bXlxceDIwLVxceDdlXS8udGVzdChkKSkgZmFpbCgnQ2hlbWluIGRlIG1hdFx1MDBFOXJpYXV4IGludmFsaWRlLicpOyBlbHNlIGRpcnMucHVzaChkID8gYCR7ZH0vYCA6ICcnKTsgfVxuICAgICAgaWYgKCF3b3Jkcy5sZW5ndGgpIGRpcnMucHVzaCgnJyk7XG4gICAgfSBlbHNlIGlmIChjb21tYW5kID09PSAnJGV5ZXBvc2l0aW9uJyB8fCBjb21tYW5kID09PSAnJGlsbHVtcG9zaXRpb24nKSB7XG4gICAgICBjb25zdCBuID0gbnVtYmVycygwLCAzKSwga2V5ID0gY29tbWFuZCA9PT0gJyRleWVwb3NpdGlvbicgPyAnZXllJyA6ICdpbGx1bSc7XG4gICAgICAvLyBVbmUgdmFsZXVyIGluY2hhbmdcdTAwRTllIGdhcmRlIHNhIHByXHUwMEU5Y2lzaW9uIGQnb3JpZ2luZS5cbiAgICAgIGlmIChuICYmIG4ubWFwKCh2KSA9PiBudW0odikpLmpvaW4oJyAnKSAhPT0gdG9RYyhtLmhlYWRlcltrZXldKSkgaGVhZGVyW2tleV0gPSBmcm9tUWMobiBhcyBUcmlwbGUpO1xuICAgIH0gZWxzZSBpZiAoY29tbWFuZCA9PT0gJyRhdHRhY2htZW50Jykge1xuICAgICAgY29uc3QgbmFtZSA9IHdvcmRzWzBdID8/ICcnLCBib25lID0gYm9uZU9mKHdvcmRzWzFdKSwgcCA9IGJvbmUgPT09IG51bGwgPyBudWxsIDogbnVtYmVycygyLCAzKTtcbiAgICAgIGlmICghL15bXFx4MjAtXFx4N2VdKyQvLnRlc3QobmFtZSkpIHsgZmFpbCgnSWwgbWFucXVlIGxlIG5vbSBkZSBsXHUyMDE5YW5jcmFnZS4nKTsgY29udGludWU7IH1cbiAgICAgIGlmIChib25lID09PSBudWxsIHx8ICFwKSBjb250aW51ZTtcbiAgICAgIGlmIChhdHRhY2htZW50cy5zb21lKChhKSA9PiBhLm5hbWUudG9Mb3dlckNhc2UoKSA9PT0gbmFtZS50b0xvd2VyQ2FzZSgpKSkgeyBmYWlsKGBMXHUyMDE5YW5jcmFnZSBcdTAwQUIgJHtuYW1lfSBcdTAwQkIgZXN0IFx1MDBFOWNyaXQgZGV1eCBmb2lzLmApOyBjb250aW51ZTsgfVxuICAgICAgbGV0IGFuZ2xlczogVHJpcGxlID0gWzAsIDAsIDBdLCBvayA9IHRydWU7XG4gICAgICBmb3IgKGxldCBpID0gNTsgaSA8IHdvcmRzLmxlbmd0aCAmJiBvazsgaSsrKSB7XG4gICAgICAgIGNvbnN0IHcgPSB3b3Jkc1tpXSEudG9Mb3dlckNhc2UoKTtcbiAgICAgICAgaWYgKHcgPT09ICdyb3RhdGUnKSB7IGNvbnN0IHIgPSBudW1iZXJzKGkgKyAxLCAzKTsgaWYgKHIpIGFuZ2xlcyA9IHIgYXMgVHJpcGxlOyBlbHNlIG9rID0gZmFsc2U7IGkgKz0gMzsgfSBlbHNlIGlmICh3ICE9PSAncmlnaWQnKSB7IGZhaWwoYFx1MDBBQiAke3dvcmRzW2ldfSBcdTAwQkIgblx1MjAxOWVzdCBwYXMgcHJpcyBlbiBjaGFyZ2UgaWNpLiBVdGlsaXNleiBcdTAwQUIgcm90YXRlIHggeSB6IFx1MDBCQi5gKTsgb2sgPSBmYWxzZTsgfVxuICAgICAgfVxuICAgICAgaWYgKCFvaykgY29udGludWU7XG4gICAgICBjb25zdCBvbGQgPSBtLmF0dGFjaG1lbnRzLmZpbmQoKGEpID0+IGEubmFtZS50b0xvd2VyQ2FzZSgpID09PSBuYW1lLnRvTG93ZXJDYXNlKCkpLCBuZXh0OiBFZGl0ZWRBdHRhY2htZW50ID0geyBuYW1lLCBib25lLCBsb2NhbDogY29tcG9zZU1hdHJpeChwIGFzIFRyaXBsZSwgYW5nbGVzKSwgc291cmNlOiBvbGQ/LnNvdXJjZSA/PyAtMSB9O1xuICAgICAgYXR0YWNobWVudHMucHVzaChvbGQgJiYgb2xkLm5hbWUgPT09IG5hbWUgJiYgcWNMaW5lKG9sZCwgbWRsLmJvbmVzW29sZC5ib25lXSEubmFtZSkgPT09IHFjTGluZShuZXh0LCBtZGwuYm9uZXNbYm9uZV0hLm5hbWUpID8gb2xkIDogeyAuLi5uZXh0LCBzb3VyY2U6IG9sZCAmJiBvbGQubmFtZSA9PT0gbmFtZSA/IG9sZC5zb3VyY2UgOiAtMSB9KTtcbiAgICB9IGVsc2UgaWYgKGNvbW1hbmQgPT09ICckaGJveCcpIHtcbiAgICAgIGNvbnN0IGdyb3VwID0gbnVtYmVycygwLCAxKSwgYm9uZSA9IGdyb3VwICYmIGJvbmVPZih3b3Jkc1sxXSksIG4gPSBib25lID09PSBudWxsIHx8IGJvbmUgPT09IHVuZGVmaW5lZCA/IG51bGwgOiBudW1iZXJzKDIsIDYpO1xuICAgICAgaWYgKCFncm91cCB8fCBib25lID09PSBudWxsIHx8ICFuKSBjb250aW51ZTtcbiAgICAgIGlmICghTnVtYmVyLmlzSW50ZWdlcihncm91cFswXSEpIHx8IGdyb3VwWzBdISA8IDAgfHwgZ3JvdXBbMF0hID4gMjU1KSB7IGZhaWwoJ0xlIGdyb3VwZSBlc3QgdW4gbm9tYnJlIGVudGllciwgZGUgMCBcdTAwRTAgNyBkYW5zIGxlIGpldS4nKTsgY29udGludWU7IH1cbiAgICAgIGlmIChuWzBdISA+IG5bM10hIHx8IG5bMV0hID4gbls0XSEgfHwgblsyXSEgPiBuWzVdISkgeyBmYWlsKCdMZSBjb2luIG1pbmltdW0gZG9pdCBcdTAwRUF0cmUgcGx1cyBwZXRpdCBxdWUgbGUgY29pbiBtYXhpbXVtLicpOyBjb250aW51ZTsgfVxuICAgICAgY29uc3QgYm94OiBIaXRib3ggPSB7IGJvbmU6IGJvbmUgYXMgbnVtYmVyLCBncm91cDogZ3JvdXBbMF0hLCBtaW46IG4uc2xpY2UoMCwgMykgYXMgVHJpcGxlLCBtYXg6IG4uc2xpY2UoMywgNikgYXMgVHJpcGxlLCBuYW1lOiB3b3Jkc1s4XSA/PyAnJyB9O1xuICAgICAgYm94ZXMucHVzaChtLmhlYWRlci5ib3hlcy5maW5kKChiKSA9PiBib3hMaW5lKGIsIG1kbC5ib25lc1tiLmJvbmVdPy5uYW1lID8/ICcnKSA9PT0gYm94TGluZShib3gsIG1kbC5ib25lc1tib3guYm9uZV0hLm5hbWUpKSA/PyBib3gpO1xuICAgIH0gZWxzZSBpZiAoY29tbWFuZCA9PT0gJyRzZXF1ZW5jZScpIHtcbiAgICAgIGNvbnN0IGkgPSBtLnNlcXVlbmNlcy5maW5kSW5kZXgoKHMsIGspID0+ICFzZWVuLmhhcyhrKSAmJiBzLm5hbWUudG9Mb3dlckNhc2UoKSA9PT0gKHdvcmRzWzBdID8/ICcnKS50b0xvd2VyQ2FzZSgpKTtcbiAgICAgIGlmIChpIDwgMCkgeyBmYWlsKGBBdWN1bmUgYW5pbWF0aW9uIFx1MDBBQiAke3dvcmRzWzBdID8/ICcnfSBcdTAwQkIgZGFucyBjZSBtb2RcdTAwRThsZS4gRW4gYWpvdXRlciB1bmUgZGVtYW5kZSB1bmUgcmVjb21waWxhdGlvbi5gKTsgY29udGludWU7IH1cbiAgICAgIHNlZW4uYWRkKGkpO1xuICAgICAgY29uc3Qgbm93ID0gc2VxdWVuY2VzW2ldISwgcyA9IG0uc2VxdWVuY2VzW2ldITtcbiAgICAgIG5vdy5sb29wID0gZmFsc2U7XG4gICAgICBmb3IgKGxldCBrID0gMTsgayA8IHdvcmRzLmxlbmd0aDsgaysrKSB7XG4gICAgICAgIGNvbnN0IHcgPSB3b3Jkc1trXSEudG9Mb3dlckNhc2UoKTtcbiAgICAgICAgaWYgKHcgPT09ICd7JyB8fCB3ID09PSAnfScpIGNvbnRpbnVlO1xuICAgICAgICBpZiAodyA9PT0gJ2xvb3AnKSBub3cubG9vcCA9IHRydWU7XG4gICAgICAgIGVsc2UgaWYgKHcgPT09ICdmcHMnKSB7IGNvbnN0IG4gPSBudW1iZXJzKGsgKyAxLCAxKTsgaWYgKG4gJiYgIShuWzBdISA+IDAgJiYgblswXSEgPD0gMTAwMCkpIGZhaWwoJ0xhIGNhZGVuY2UgZG9pdCBcdTAwRUF0cmUgY29tcHJpc2UgZW50cmUgMCBldCAxMDAwLicpOyBlbHNlIGlmIChuICYmIG51bShuWzBdISwgMykgIT09IG51bShzLmZwcywgMykpIG5vdy5mcHMgPSBuWzBdITsgaysrOyB9XG4gICAgICAgIGVsc2UgeyB3YXJuKGBcdTAwQUIgJHt3b3Jkc1trXX0gXHUwMEJCIGVzdCBpZ25vclx1MDBFOSA6IHNldWxzIFx1MDBBQiBmcHMgXHUwMEJCIGV0IFx1MDBBQiBsb29wIFx1MDBCQiBwZXV2ZW50IGNoYW5nZXIgc2FucyByZWNvbXBpbGVyLmApOyBicmVhazsgfVxuICAgICAgfVxuICAgIH0gZWxzZSBpZiAoY29tbWFuZC5zdGFydHNXaXRoKCckJykpIGZhaWwoTkVFRFNfQ09NUElMRSk7XG4gICAgZWxzZSBmYWlsKGBcdTAwQUIgJHtjb21tYW5kIHx8IHdvcmRzWzBdIHx8ICcnfSBcdTAwQkIgblx1MjAxOWVzdCBwYXMgdW5lIGNvbW1hbmRlIFFDLmApO1xuICB9XG4gIGlmICghaGFzRGlycykgeyBkaXJzLnB1c2goLi4ubS5oZWFkZXIuY2RNYXRlcmlhbHMpOyBpZiAoZGlycy5sZW5ndGgpIHByb2JsZW1zLnB1c2goeyBsaW5lOiAwLCB0ZXh0OiAnQXVjdW4gJGNkbWF0ZXJpYWxzIDogbGVzIGRvc3NpZXJzIGRcdTIwMTlvcmlnaW5lIHNvbnQgZ2FyZFx1MDBFOXMuJywgd2FybmluZzogdHJ1ZSB9KTsgfVxuICBtLnNlcXVlbmNlcy5mb3JFYWNoKChzLCBpKSA9PiB7IGlmICghc2Vlbi5oYXMoaSkpIHByb2JsZW1zLnB1c2goeyBsaW5lOiAwLCB0ZXh0OiBgTFx1MjAxOWFuaW1hdGlvbiBcdTAwQUIgJHtzLm5hbWV9IFx1MDBCQiBuXHUyMDE5ZXN0IHBsdXMgZGFucyBsZSB0ZXh0ZSwgbWFpcyBlbGxlIHJlc3RlIGRhbnMgbGUgbW9kXHUwMEU4bGUuYCwgd2FybmluZzogdHJ1ZSB9KTsgfSk7XG4gIHJldHVybiB7IHJlc3VsdDogeyBhdHRhY2htZW50cywgaGVhZGVyLCBzY2FsZSwgc2VxdWVuY2VzIH0sIHByb2JsZW1zIH07XG59XG4iLCAiLyoqIFN5c3RcdTAwRThtZSBkZSBmaWNoaWVycyBkdSBqZXUgOiBhcmNoaXZlcyBWUEsgZXQgZG9zc2llcnMsIGRhbnMgbCdvcmRyZSBkZSByZWNoZXJjaGUgZGUgZ2FtZWluZm8udHh0LiAqL1xuaW1wb3J0ICogYXMgZnMgZnJvbSAnbm9kZTpmcy9wcm9taXNlcyc7XG5pbXBvcnQgeyBleGlzdHNTeW5jLCBzdGF0U3luYyB9IGZyb20gJ25vZGU6ZnMnO1xuaW1wb3J0ICogYXMgcGF0aCBmcm9tICdub2RlOnBhdGgnO1xuaW1wb3J0IHsgZGVjb2RlVGV4dCB9IGZyb20gJy4uL2NvcmUvYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuLi9jb3JlL2Vycm9ycy50cyc7XG5pbXBvcnQgeyBwYXJzZUtleVZhbHVlcywgdHlwZSBLZXlWYWx1ZXMgfSBmcm9tICcuLi9jb3JlL2tleXZhbHVlcy50cyc7XG5pbXBvcnQgdHlwZSB7IEZpbGVIaXQsIEZpbGVQcm92aWRlciwgRmlsZVJlZiB9IGZyb20gJy4uL2NvcmUvcHJvdmlkZXIudHMnO1xuaW1wb3J0IHsgcGFyc2VWcGtJbmRleCwgVlBLX0lOX0RJUiwgdHlwZSBWcGtJbmRleCB9IGZyb20gJy4uL2NvcmUvdnBrLnRzJztcblxuaW1wb3J0IHR5cGUgeyBUZXh0dXJlTWF0Y2ggfSBmcm9tICcuL2FwaS50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZU1vZGVsIHsgcGF0aDogc3RyaW5nOyBvcmlnaW46IHN0cmluZzsgcmVmOiBGaWxlUmVmOyB9XG5cbmNvbnN0IGNoaWxkID0gKGt2OiBLZXlWYWx1ZXMsIGtleTogc3RyaW5nKTogS2V5VmFsdWVzID0+IChrdi5maW5kKChlKSA9PiBlWzBdLnRvTG93ZXJDYXNlKCkgPT09IGtleS50b0xvd2VyQ2FzZSgpICYmIHR5cGVvZiBlWzFdICE9PSAnc3RyaW5nJyk/LlsxXSBhcyBLZXlWYWx1ZXMpID8/IFtdO1xuY29uc3QgaXNEaXIgPSAocDogc3RyaW5nKTogYm9vbGVhbiA9PiB7IHRyeSB7IHJldHVybiBzdGF0U3luYyhwKS5pc0RpcmVjdG9yeSgpOyB9IGNhdGNoIHsgcmV0dXJuIGZhbHNlOyB9IH07XG5jb25zdCB0b0dhbWUgPSAocDogc3RyaW5nKTogc3RyaW5nID0+IHAudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmV4cG9ydCBjbGFzcyBWcGtBcmNoaXZlIHtcbiAgcHJpdmF0ZSBjb25zdHJ1Y3RvcihyZWFkb25seSBmaWxlOiBzdHJpbmcsIHByaXZhdGUgcmVhZG9ubHkgaW5kZXg6IFZwa0luZGV4LCBwcml2YXRlIHJlYWRvbmx5IGRpcjogVWludDhBcnJheSkge31cblxuICBzdGF0aWMgYXN5bmMgb3BlbihmaWxlOiBzdHJpbmcpOiBQcm9taXNlPFZwa0FyY2hpdmU+IHtcbiAgICBjb25zdCBkaXIgPSBhd2FpdCBmcy5yZWFkRmlsZShmaWxlKTtcbiAgICByZXR1cm4gbmV3IFZwa0FyY2hpdmUoZmlsZSwgcGFyc2VWcGtJbmRleChkaXIsIHBhdGguYmFzZW5hbWUoZmlsZSkpLCBkaXIpO1xuICB9XG4gIGhhcyhwOiBzdHJpbmcpOiBib29sZWFuIHsgcmV0dXJuIHRoaXMuaW5kZXguZW50cmllcy5oYXMocCk7IH1cbiAgcGF0aHMoKTogSXRlcmFibGU8c3RyaW5nPiB7IHJldHVybiB0aGlzLmluZGV4LmVudHJpZXMua2V5cygpOyB9XG5cbiAgYXN5bmMgcmVhZChwOiBzdHJpbmcpOiBQcm9taXNlPFVpbnQ4QXJyYXkgfCBudWxsPiB7XG4gICAgY29uc3QgZSA9IHRoaXMuaW5kZXguZW50cmllcy5nZXQocCk7XG4gICAgaWYgKCFlKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBvdXQgPSBuZXcgVWludDhBcnJheShlLnByZWxvYWRMZW5ndGggKyBlLmxlbmd0aCk7XG4gICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShlLnByZWxvYWRPZmZzZXQsIGUucHJlbG9hZE9mZnNldCArIGUucHJlbG9hZExlbmd0aCkpO1xuICAgIGlmIChlLmxlbmd0aCA9PT0gMCkgcmV0dXJuIG91dDtcbiAgICBpZiAoZS5hcmNoaXZlID09PSBWUEtfSU5fRElSKSB7XG4gICAgICBjb25zdCBhdCA9IHRoaXMuaW5kZXguZGF0YU9mZnNldCArIGUub2Zmc2V0O1xuICAgICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShhdCwgYXQgKyBlLmxlbmd0aCksIGUucHJlbG9hZExlbmd0aCk7XG4gICAgICByZXR1cm4gb3V0O1xuICAgIH1cbiAgICBjb25zdCBwYXJ0ID0gdGhpcy5maWxlLnJlcGxhY2UoL19kaXJcXC52cGskL2ksIGBfJHtTdHJpbmcoZS5hcmNoaXZlKS5wYWRTdGFydCgzLCAnMCcpfS52cGtgKTtcbiAgICBjb25zdCBoID0gYXdhaXQgZnMub3BlbihwYXJ0LCAncicpO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB7IGJ5dGVzUmVhZCB9ID0gYXdhaXQgaC5yZWFkKG91dCwgZS5wcmVsb2FkTGVuZ3RoLCBlLmxlbmd0aCwgZS5vZmZzZXQpO1xuICAgICAgaWYgKGJ5dGVzUmVhZCAhPT0gZS5sZW5ndGgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdBcmNoaXZlIGR1IGpldSBpbmNvbXBsXHUwMEU4dGUnLCBgJHtwYXRoLmJhc2VuYW1lKHBhcnQpfSBlc3QgdHJvbnF1XHUwMEU5ZS5gLCAnVlx1MDBFOXJpZmlleiBsXHUyMDE5aW50XHUwMEU5Z3JpdFx1MDBFOSBkZXMgZmljaGllcnMgZHUgamV1IGRhbnMgU3RlYW0uJyk7XG4gICAgfSBmaW5hbGx5IHsgYXdhaXQgaC5jbG9zZSgpOyB9XG4gICAgcmV0dXJuIG91dDtcbiAgfVxufVxuXG50eXBlIE1vdW50ID0geyBraW5kOiAndnBrJzsgYXJjaGl2ZTogVnBrQXJjaGl2ZSB9IHwgeyBraW5kOiAnZGlyJzsgcm9vdDogc3RyaW5nIH07XG5cbmV4cG9ydCBjbGFzcyBHYW1lRmlsZXMgaW1wbGVtZW50cyBGaWxlUHJvdmlkZXIge1xuICBwcml2YXRlIG1vdW50czogTW91bnRbXSA9IFtdO1xuICBwcml2YXRlIHVzZXJSb290czogc3RyaW5nW10gPSBbXTtcbiAgLyoqIFByb2JsXHUwMEU4bWVzIHJlbmNvbnRyXHUwMEU5cyBlbiBvdXZyYW50IGxlcyBhcmNoaXZlcyBkdSBqZXUuICovXG4gIHdhcm5pbmdzOiBzdHJpbmdbXSA9IFtdO1xuICBnYW1lRGlyID0gJyc7XG5cbiAgLyoqIERvc3NpZXJzIHN1cHBsXHUwMEU5bWVudGFpcmVzIGRlIGwndXRpbGlzYXRldXIsIGZvdWlsbFx1MDBFOXMgY29tbWUgZGVzIGNvbnRlbnVzIGRlIGpldS4gKi9cbiAgc2V0VXNlclJvb3RzKHJvb3RzOiBzdHJpbmdbXSk6IHZvaWQgeyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLnVzZXJSb290cyA9IHJvb3RzLmZpbHRlcigocikgPT4gaXNEaXIocGF0aC5qb2luKHIsICdtYXRlcmlhbHMnKSkgfHwgaXNEaXIocGF0aC5qb2luKHIsICdtb2RlbHMnKSkpOyB9XG5cbiAgLyoqIEFjY2VwdGUgbGUgZG9zc2llciBkJ2luc3RhbGxhdGlvbiBvdSBzb24gc291cy1kb3NzaWVyIFx1MDBBQiBjc3RyaWtlIFx1MDBCQi4gUmVudm9pZSBsZSBkb3NzaWVyIG5vcm1hbGlzXHUwMEU5LCBvdSBudWxsLiAqL1xuICBzdGF0aWMgbm9ybWFsaXplR2FtZURpcihkaXI6IHN0cmluZyk6IHN0cmluZyB8IG51bGwge1xuICAgIGZvciAoY29uc3QgZCBvZiBbZGlyLCBwYXRoLmRpcm5hbWUoZGlyKV0pIGlmIChleGlzdHNTeW5jKHBhdGguam9pbihkLCAnY3N0cmlrZScsICdnYW1laW5mby50eHQnKSkpIHJldHVybiBkO1xuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgYXN5bmMgbW91bnRHYW1lKGRpcjogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5tb3VudHMgPSBbXTsgdGhpcy53YXJuaW5ncyA9IFtdOyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLmdhbWVEaXIgPSBkaXI7XG4gICAgaWYgKCFkaXIpIHJldHVybjtcbiAgICBjb25zdCBtb2QgPSBwYXRoLmpvaW4oZGlyLCAnY3N0cmlrZScpO1xuICAgIGNvbnN0IGluZm8gPSBwYXJzZUtleVZhbHVlcyhkZWNvZGVUZXh0KGF3YWl0IGZzLnJlYWRGaWxlKHBhdGguam9pbihtb2QsICdnYW1laW5mby50eHQnKSkpKTtcbiAgICBjb25zdCBzZWFyY2hQYXRocyA9IGNoaWxkKGNoaWxkKGNoaWxkKGluZm8sICdHYW1lSW5mbycpLCAnRmlsZVN5c3RlbScpLCAnU2VhcmNoUGF0aHMnKTtcbiAgICBjb25zdCBzZWVuID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gICAgY29uc3QgbW91bnREaXIgPSAocm9vdDogc3RyaW5nKTogdm9pZCA9PiB7IGlmICghc2Vlbi5oYXMocm9vdC50b0xvd2VyQ2FzZSgpKSAmJiBpc0Rpcihyb290KSkgeyBzZWVuLmFkZChyb290LnRvTG93ZXJDYXNlKCkpOyB0aGlzLm1vdW50cy5wdXNoKHsga2luZDogJ2RpcicsIHJvb3QgfSk7IH0gfTtcbiAgICBjb25zdCBtb3VudFZwayA9IGFzeW5jIChmaWxlOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICAgIGNvbnN0IHJlYWwgPSBleGlzdHNTeW5jKGZpbGUpID8gZmlsZSA6IGZpbGUucmVwbGFjZSgvXFwudnBrJC9pLCAnX2Rpci52cGsnKTtcbiAgICAgIGlmIChzZWVuLmhhcyhyZWFsLnRvTG93ZXJDYXNlKCkpIHx8ICFleGlzdHNTeW5jKHJlYWwpKSByZXR1cm47XG4gICAgICBzZWVuLmFkZChyZWFsLnRvTG93ZXJDYXNlKCkpO1xuICAgICAgdHJ5IHsgdGhpcy5tb3VudHMucHVzaCh7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiBhd2FpdCBWcGtBcmNoaXZlLm9wZW4ocmVhbCkgfSk7IH1cbiAgICAgIGNhdGNoIChlKSB7IHRoaXMud2FybmluZ3MucHVzaChgJHtwYXRoLmJhc2VuYW1lKHJlYWwpfSA6ICR7ZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpfWApOyB9XG4gICAgfTtcbiAgICBmb3IgKGNvbnN0IFssIHZhbHVlXSBvZiBzZWFyY2hQYXRocykge1xuICAgICAgaWYgKHR5cGVvZiB2YWx1ZSAhPT0gJ3N0cmluZycpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgcCA9IHZhbHVlLmluY2x1ZGVzKCd8Z2FtZWluZm9fcGF0aHwnKSA/IHBhdGguam9pbihtb2QsIHZhbHVlLnJlcGxhY2UoJ3xnYW1laW5mb19wYXRofCcsICcnKSkgOiBwYXRoLmpvaW4oZGlyLCB2YWx1ZS5yZXBsYWNlKCd8YWxsX3NvdXJjZV9lbmdpbmVfcGF0aHN8JywgJycpKTtcbiAgICAgIGlmIChwLmVuZHNXaXRoKCcqJykpIHtcbiAgICAgICAgY29uc3QgcGFyZW50ID0gcGF0aC5kaXJuYW1lKHApO1xuICAgICAgICBpZiAoIWlzRGlyKHBhcmVudCkpIGNvbnRpbnVlO1xuICAgICAgICBmb3IgKGNvbnN0IGUgb2YgKGF3YWl0IGZzLnJlYWRkaXIocGFyZW50LCB7IHdpdGhGaWxlVHlwZXM6IHRydWUgfSkpLnNvcnQoKGEsIGIpID0+IGEubmFtZS5sb2NhbGVDb21wYXJlKGIubmFtZSkpKSB7XG4gICAgICAgICAgaWYgKGUuaXNEaXJlY3RvcnkoKSkgbW91bnREaXIocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgICAgZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KGUubmFtZSkgJiYgIS9fXFxkezN9XFwudnBrJC9pLnRlc3QoZS5uYW1lKSkgYXdhaXQgbW91bnRWcGsocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KHApKSBhd2FpdCBtb3VudFZwayhwKTtcbiAgICAgIGVsc2UgbW91bnREaXIocGF0aC5yZXNvbHZlKHApKTtcbiAgICB9XG4gIH1cblxuICBhc3luYyByZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdD4ge1xuICAgIGlmIChyZWYua2luZCA9PT0gJ2Rpc2snKSB7XG4gICAgICB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9XG4gICAgICBjYXRjaCAoZSkge1xuICAgICAgICBjb25zdCBjb2RlID0gKGUgYXMgTm9kZUpTLkVycm5vRXhjZXB0aW9uKS5jb2RlO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VOT0VOVCcpIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGludHJvdXZhYmxlJywgYCR7cmVmLnBhdGh9IG5cdTIwMTlleGlzdGUgcGx1cyBcdTAwRTAgY2V0IGVtcGxhY2VtZW50LmAsICdJbCBhIHBldXQtXHUwMEVBdHJlIFx1MDBFOXRcdTAwRTkgZFx1MDBFOXBsYWNcdTAwRTksIHJlbm9tbVx1MDBFOSBvdSBzdXBwcmltXHUwMEU5LicpO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VBQ0NFUycgfHwgY29kZSA9PT0gJ0VQRVJNJyB8fCBjb2RlID09PSAnRUJVU1knKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignRmljaGllciBpbmFjY2Vzc2libGUnLCBgV2luZG93cyByZWZ1c2UgbGEgbGVjdHVyZSBkZSAke3JlZi5wYXRofS5gLCAnRmVybWV6IGxlIHByb2dyYW1tZSBxdWkgbFx1MjAxOXV0aWxpc2Ugb3Ugdlx1MDBFOXJpZmlleiB2b3MgZHJvaXRzIGRcdTIwMTlhY2NcdTAwRThzLicpO1xuICAgICAgICB0aHJvdyBlO1xuICAgICAgfVxuICAgIH1cbiAgICBjb25zdCBtID0gdGhpcy5tb3VudHMuZmluZCgoeCkgPT4geC5raW5kID09PSAndnBrJyAmJiB4LmFyY2hpdmUuZmlsZS50b0xvd2VyQ2FzZSgpID09PSByZWYuYXJjaGl2ZS50b0xvd2VyQ2FzZSgpKTtcbiAgICBjb25zdCBhcmNoaXZlID0gbT8ua2luZCA9PT0gJ3ZwaycgPyBtLmFyY2hpdmUgOiBleGlzdHNTeW5jKHJlZi5hcmNoaXZlKSA/IGF3YWl0IFZwa0FyY2hpdmUub3BlbihyZWYuYXJjaGl2ZSkgOiBudWxsO1xuICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBhcmNoaXZlPy5yZWFkKHRvR2FtZShyZWYucGF0aCkpO1xuICAgIGlmICghZGF0YSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgaW50cm91dmFibGUnLCBgJHtyZWYucGF0aH0gblx1MjAxOWVzdCBwbHVzIHByXHUwMEU5c2VudCBkYW5zIGxlcyBhcmNoaXZlcyBkdSBqZXUuYCwgJ1ZcdTAwRTlyaWZpZXogbGUgZG9zc2llciBkZSBDb3VudGVyLVN0cmlrZTogU291cmNlIGRhbnMgbGVzIHBhcmFtXHUwMEU4dHJlcy4nKTtcbiAgICByZXR1cm4geyByZWYsIGRhdGEgfTtcbiAgfVxuXG4gIGFzeW5jIHNpYmxpbmcocmVmOiBGaWxlUmVmLCBuYW1lOiBzdHJpbmcpOiBQcm9taXNlPEZpbGVIaXQgfCBudWxsPiB7XG4gICAgY29uc3QgbmV4dDogRmlsZVJlZiA9IHJlZi5raW5kID09PSAnZGlzaycgPyB7IGtpbmQ6ICdkaXNrJywgcGF0aDogcGF0aC5qb2luKHBhdGguZGlybmFtZShyZWYucGF0aCksIG5hbWUpIH0gOiB7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiByZWYuYXJjaGl2ZSwgcGF0aDogdG9HYW1lKHBhdGgucG9zaXguam9pbihwYXRoLnBvc2l4LmRpcm5hbWUocmVmLnBhdGgpLCBuYW1lKSkgfTtcbiAgICByZXR1cm4gdGhpcy50cnlSZWFkKG5leHQpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyB0cnlSZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+IHtcbiAgICBpZiAocmVmLmtpbmQgPT09ICdkaXNrJykgeyB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9IGNhdGNoIHsgcmV0dXJuIG51bGw7IH0gfVxuICAgIGNvbnN0IG0gPSB0aGlzLm1vdW50cy5maW5kKCh4KSA9PiB4LmtpbmQgPT09ICd2cGsnICYmIHguYXJjaGl2ZS5maWxlID09PSByZWYuYXJjaGl2ZSk7XG4gICAgaWYgKG0/LmtpbmQgIT09ICd2cGsnIHx8ICFtLmFyY2hpdmUuaGFzKHJlZi5wYXRoKSkgcmV0dXJuIG51bGw7XG4gICAgcmV0dXJuIHRoaXMucmVhZChyZWYpO1xuICB9XG5cbiAgLyoqIFJhY2luZXMgZGUgY29udGVudSBkXHUwMEU5ZHVpdGVzIGRlIGwnZW1wbGFjZW1lbnQgZHUgbW9kXHUwMEU4bGUgKGRvc3NpZXJzIGNvbnRlbmFudCBtb2RlbHMvIG91IG1hdGVyaWFscy8pLiAqL1xuICBwcml2YXRlIHN0YXRpYyBjb250ZXh0Um9vdHMocmVmOiBGaWxlUmVmKTogc3RyaW5nW10ge1xuICAgIGlmIChyZWYua2luZCAhPT0gJ2Rpc2snKSByZXR1cm4gW107XG4gICAgY29uc3Qgcm9vdHM6IHN0cmluZ1tdID0gW107XG4gICAgbGV0IGRpciA9IHBhdGguZGlybmFtZShyZWYucGF0aCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAxMjsgaSsrKSB7XG4gICAgICBjb25zdCBwYXJlbnQgPSBwYXRoLmRpcm5hbWUoZGlyKTtcbiAgICAgIGlmIChwYXRoLmJhc2VuYW1lKGRpcikudG9Mb3dlckNhc2UoKSA9PT0gJ21vZGVscycpIHJvb3RzLnB1c2gocGFyZW50KTtcbiAgICAgIGVsc2UgaWYgKGlzRGlyKHBhdGguam9pbihkaXIsICdtYXRlcmlhbHMnKSkpIHJvb3RzLnB1c2goZGlyKTtcbiAgICAgIGlmIChwYXJlbnQgPT09IGRpcikgYnJlYWs7XG4gICAgICBkaXIgPSBwYXJlbnQ7XG4gICAgfVxuICAgIHJldHVybiBbLi4ubmV3IFNldChyb290cyldO1xuICB9XG5cbiAgYXN5bmMgcmVzb2x2ZShnYW1lUGF0aDogc3RyaW5nLCBjb250ZXh0OiBGaWxlUmVmKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD4ge1xuICAgIGNvbnN0IHAgPSB0b0dhbWUoZ2FtZVBhdGgpO1xuICAgIGlmIChwLnNwbGl0KCcvJykuaW5jbHVkZXMoJy4uJykpIHJldHVybiBudWxsO1xuICAgIGZvciAoY29uc3Qgcm9vdCBvZiBbLi4uR2FtZUZpbGVzLmNvbnRleHRSb290cyhjb250ZXh0KSwgLi4udGhpcy51c2VyUm9vdHNdKSB7XG4gICAgICBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihyb290LCBwKSB9KTtcbiAgICAgIGlmIChoaXQpIHJldHVybiBoaXQ7XG4gICAgfVxuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLm1vdW50cykge1xuICAgICAgaWYgKG0ua2luZCA9PT0gJ3ZwaycpIHsgaWYgKG0uYXJjaGl2ZS5oYXMocCkpIHJldHVybiB0aGlzLnJlYWQoeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSk7IH1cbiAgICAgIGVsc2UgeyBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihtLnJvb3QsIHApIH0pOyBpZiAoaGl0KSByZXR1cm4gaGl0OyB9XG4gICAgfVxuICAgIC8vIERlcm5pZXIgcmVjb3VycyBwb3VyIGxlcyBhcmNoaXZlcyBkXHUwMEU5Y29tcHJlc3NcdTAwRTllcyBcdTAwQUIgXHUwMEUwIHBsYXQgXHUwMEJCIDogdGV4dHVyZXMgcG9zXHUwMEU5ZXMgXHUwMEUwIGNcdTAwRjR0XHUwMEU5IGR1IG1vZFx1MDBFOGxlLlxuICAgIGlmIChjb250ZXh0LmtpbmQgPT09ICdkaXNrJyAmJiAvXFwuKHZtdHx2dGYpJC8udGVzdChwKSkgcmV0dXJuIHRoaXMuc2libGluZyhjb250ZXh0LCBwYXRoLnBvc2l4LmJhc2VuYW1lKHApKTtcbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIHByaXZhdGUgbG9vc2VUZXh0dXJlczogUHJvbWlzZTxUZXh0dXJlTWF0Y2hbXT4gfCBudWxsID0gbnVsbDtcblxuICAvKiogUmVjaGVyY2hlIGRlcyB0ZXh0dXJlcyBwYXIgbm9tIGRhbnMgbGUgamV1IGV0IGxlcyBkb3NzaWVycyBham91dFx1MDBFOXMuICovXG4gIGFzeW5jIHNlYXJjaFRleHR1cmVzKHF1ZXJ5OiBzdHJpbmcsIGxpbWl0OiBudW1iZXIpOiBQcm9taXNlPFRleHR1cmVNYXRjaFtdPiB7XG4gICAgY29uc3Qgd29yZHMgPSB0b0dhbWUocXVlcnkpLnNwbGl0KC9cXHMrLykuZmlsdGVyKEJvb2xlYW4pLCBvdXQ6IFRleHR1cmVNYXRjaFtdID0gW107XG4gICAgaWYgKCF3b3Jkcy5sZW5ndGgpIHJldHVybiBvdXQ7XG4gICAgY29uc3QgYWRkID0gKHQ6IFRleHR1cmVNYXRjaCk6IHZvaWQgPT4geyBpZiAob3V0Lmxlbmd0aCA8IGxpbWl0ICYmIHdvcmRzLmV2ZXJ5KCh3KSA9PiB0LnBhdGguaW5jbHVkZXModykpKSBvdXQucHVzaCh0KTsgfTtcbiAgICB0aGlzLmxvb3NlVGV4dHVyZXMgPz89IChhc3luYyAoKSA9PiB7XG4gICAgICBjb25zdCByb290cyA9IFsuLi50aGlzLnVzZXJSb290cywgLi4udGhpcy5tb3VudHMuZmxhdE1hcCgobSkgPT4gKG0ua2luZCA9PT0gJ2RpcicgPyBbbS5yb290XSA6IFtdKSldO1xuICAgICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChyb290cy5tYXAoYXN5bmMgKHJvb3QpID0+IChhd2FpdCBmaW5kRmlsZXMocGF0aC5qb2luKHJvb3QsICdtYXRlcmlhbHMnKSwgL1xcLnZ0ZiQvaSwgNTAwMDApKS5tYXAoKGYpOiBUZXh0dXJlTWF0Y2ggPT4gKHsgcGF0aDogdG9HYW1lKHBhdGgucmVsYXRpdmUocm9vdCwgZikpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmIH0sIG9yaWdpbjogcm9vdCB9KSkpKTtcbiAgICAgIHJldHVybiBsaXN0cy5mbGF0KCk7XG4gICAgfSkoKTtcbiAgICAoYXdhaXQgdGhpcy5sb29zZVRleHR1cmVzKS5mb3JFYWNoKGFkZCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSBpZiAobS5raW5kID09PSAndnBrJykgZm9yIChjb25zdCBwIG9mIG0uYXJjaGl2ZS5wYXRocygpKSBpZiAocC5lbmRzV2l0aCgnLnZ0ZicpKSBhZGQoeyBwYXRoOiBwLCByZWY6IHsga2luZDogJ3ZwaycsIGFyY2hpdmU6IG0uYXJjaGl2ZS5maWxlLCBwYXRoOiBwIH0sIG9yaWdpbjogcGF0aC5iYXNlbmFtZShtLmFyY2hpdmUuZmlsZSkgfSk7XG4gICAgcmV0dXJuIG91dDtcbiAgfVxuXG4gIC8qKiBUb3VzIGxlcyBtb2RcdTAwRThsZXMgZHUgamV1IChhcmNoaXZlcyBldCBkb3NzaWVycyksIHNhbnMgZG91YmxvbnMuICovXG4gIGFzeW5jIGxpc3RNb2RlbHMoKTogUHJvbWlzZTxHYW1lTW9kZWxbXT4ge1xuICAgIGNvbnN0IG91dCA9IG5ldyBNYXA8c3RyaW5nLCBHYW1lTW9kZWw+KCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSB7XG4gICAgICBpZiAobS5raW5kID09PSAndnBrJykge1xuICAgICAgICBjb25zdCBvcmlnaW4gPSBwYXRoLmJhc2VuYW1lKG0uYXJjaGl2ZS5maWxlKS5yZXBsYWNlKC9fZGlyXFwudnBrJC9pLCAnLnZwaycpO1xuICAgICAgICBmb3IgKGNvbnN0IHAgb2YgbS5hcmNoaXZlLnBhdGhzKCkpIGlmIChwLmVuZHNXaXRoKCcubWRsJykgJiYgIW91dC5oYXMocCkpIG91dC5zZXQocCwgeyBwYXRoOiBwLCBvcmlnaW4sIHJlZjogeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSB9KTtcbiAgICAgIH0gZWxzZSBmb3IgKGNvbnN0IGZpbGUgb2YgYXdhaXQgZmluZE1vZGVscyhwYXRoLmpvaW4obS5yb290LCAnbW9kZWxzJyksIDUwMDAwKSkge1xuICAgICAgICBjb25zdCBwID0gdG9HYW1lKHBhdGgucmVsYXRpdmUobS5yb290LCBmaWxlKSk7XG4gICAgICAgIGlmICghb3V0LmhhcyhwKSkgb3V0LnNldChwLCB7IHBhdGg6IHAsIG9yaWdpbjogcGF0aC5yZWxhdGl2ZSh0aGlzLmdhbWVEaXIsIG0ucm9vdCkucmVwbGFjZSgvXFxcXC9nLCAnLycpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmaWxlIH0gfSk7XG4gICAgICB9XG4gICAgfVxuICAgIHJldHVybiBbLi4ub3V0LnZhbHVlcygpXS5zb3J0KChhLCBiKSA9PiAoYS5wYXRoIDwgYi5wYXRoID8gLTEgOiAxKSk7XG4gIH1cbn1cblxuLyoqIFJlY2hlcmNoZSByXHUwMEU5Y3Vyc2l2ZSBkZSBmaWNoaWVycyAubWRsLCBsaW1pdFx1MDBFOWUgcG91ciByZXN0ZXIgclx1MDBFOWFjdGl2ZS4gKi9cbmV4cG9ydCBjb25zdCBmaW5kTW9kZWxzID0gKHJvb3Q6IHN0cmluZywgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+ID0+IGZpbmRGaWxlcyhyb290LCAvXFwubWRsJC9pLCBsaW1pdCk7XG5cbmFzeW5jIGZ1bmN0aW9uIGZpbmRGaWxlcyhyb290OiBzdHJpbmcsIHBhdHRlcm46IFJlZ0V4cCwgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+IHtcbiAgY29uc3Qgb3V0OiBzdHJpbmdbXSA9IFtdLCBxdWV1ZSA9IFtyb290XTtcbiAgd2hpbGUgKHF1ZXVlLmxlbmd0aCAmJiBvdXQubGVuZ3RoIDwgbGltaXQpIHtcbiAgICBjb25zdCBiYXRjaCA9IHF1ZXVlLnNwbGljZSgwLCAzMik7XG4gICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChiYXRjaC5tYXAoKGQpID0+IGZzLnJlYWRkaXIoZCwgeyB3aXRoRmlsZVR5cGVzOiB0cnVlIH0pLnRoZW4oKGwpID0+ICh7IGQsIGwgfSksICgpID0+ICh7IGQsIGw6IFtdIH0pKSkpO1xuICAgIGZvciAoY29uc3QgeyBkLCBsIH0gb2YgbGlzdHMpIGZvciAoY29uc3QgZSBvZiBsKSB7XG4gICAgICBpZiAoZS5pc0RpcmVjdG9yeSgpKSB7IGlmICghL14obm9kZV9tb2R1bGVzfFxcJHJlY3ljbGVcXC5iaW58c3lzdGVtIHZvbHVtZSBpbmZvcm1hdGlvbikkL2kudGVzdChlLm5hbWUpKSBxdWV1ZS5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTsgfVxuICAgICAgZWxzZSBpZiAocGF0dGVybi50ZXN0KGUubmFtZSkpIG91dC5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cbiIsICIvKiogTGVjdHVyZSBkZSBsJ2luZGV4IGRlcyBhcmNoaXZlcyBWUEsgKHZlcnNpb25zIDEgZXQgMikuICovXG5pbXBvcnQgeyBCaW5hcnlSZWFkZXIgfSBmcm9tICcuL2JpbmFyeS50cyc7XG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi9lcnJvcnMudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFZwa0VudHJ5IHsgYXJjaGl2ZTogbnVtYmVyOyBvZmZzZXQ6IG51bWJlcjsgbGVuZ3RoOiBudW1iZXI7IHByZWxvYWRPZmZzZXQ6IG51bWJlcjsgcHJlbG9hZExlbmd0aDogbnVtYmVyOyB9XG5leHBvcnQgaW50ZXJmYWNlIFZwa0luZGV4IHsgZW50cmllczogTWFwPHN0cmluZywgVnBrRW50cnk+OyBkYXRhT2Zmc2V0OiBudW1iZXI7IH1cbmV4cG9ydCBjb25zdCBWUEtfSU5fRElSID0gMHg3ZmZmO1xuXG4vKiogRXh0ZW5zaW9ucyB1dGlsZXMgXHUwMEUwIGwnYWZmaWNoYWdlIGQndW4gbW9kXHUwMEU4bGUgOyBsZSByZXN0ZSAoc29uc1x1MjAyNikgZXN0IGlnbm9yXHUwMEU5IHBvdXIgXHUwMEU5Y29ub21pc2VyIGxhIG1cdTAwRTltb2lyZS4gKi9cbmNvbnN0IFVTRUZVTCA9IG5ldyBTZXQoWydtZGwnLCAndnZkJywgJ3Z0eCcsICdwaHknLCAnYW5pJywgJ3ZtdCcsICd2dGYnXSk7XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZVZwa0luZGV4KGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogVnBrSW5kZXgge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICBpZiAoci5sZW5ndGggPCAxMiB8fCByLnUzMigwKSAhPT0gMHg1NWFhMTIzNCkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0FyY2hpdmUgVlBLIGlsbGlzaWJsZScsIGAke2xhYmVsfSBuXHUyMDE5ZXN0IHBhcyB1bmUgYXJjaGl2ZSBWUEsgdmFsaWRlLmApO1xuICBjb25zdCB2ZXJzaW9uID0gci51MzIoNCksIHRyZWVTaXplID0gci51MzIoOCk7XG4gIGlmICh2ZXJzaW9uICE9PSAxICYmIHZlcnNpb24gIT09IDIpIHRocm93IG5ldyBNb2RlbEVycm9yKCdBcmNoaXZlIFZQSyBpbmNvbXBhdGlibGUnLCBgJHtsYWJlbH0gdXRpbGlzZSBsYSB2ZXJzaW9uICR7dmVyc2lvbn0gZHUgZm9ybWF0IFZQSy5gKTtcbiAgbGV0IHAgPSB2ZXJzaW9uID09PSAxID8gMTIgOiAyODtcbiAgY29uc3QgZGF0YU9mZnNldCA9IHAgKyB0cmVlU2l6ZTtcbiAgY29uc3QgZW50cmllcyA9IG5ldyBNYXA8c3RyaW5nLCBWcGtFbnRyeT4oKTtcbiAgY29uc3Qgc3RyID0gKCk6IHN0cmluZyA9PiB7IGNvbnN0IHMgPSByLmNzdHIocCwgNDA5Nik7IHAgKz0gcy5sZW5ndGggKyAxOyByZXR1cm4gczsgfTtcbiAgZm9yIChsZXQgZXh0ID0gc3RyKCk7IGV4dDsgZXh0ID0gc3RyKCkpIHtcbiAgICBjb25zdCBrZWVwID0gVVNFRlVMLmhhcyhleHQudG9Mb3dlckNhc2UoKSk7XG4gICAgZm9yIChsZXQgZGlyID0gc3RyKCk7IGRpcjsgZGlyID0gc3RyKCkpIHtcbiAgICAgIGNvbnN0IHByZWZpeCA9IGRpciA9PT0gJyAnID8gJycgOiBgJHtkaXJ9L2A7XG4gICAgICBmb3IgKGxldCBuYW1lID0gc3RyKCk7IG5hbWU7IG5hbWUgPSBzdHIoKSkge1xuICAgICAgICByLm5lZWQocCwgMTgpO1xuICAgICAgICBjb25zdCBwcmVsb2FkTGVuZ3RoID0gci51MTYocCArIDQpO1xuICAgICAgICBpZiAoa2VlcCkgZW50cmllcy5zZXQoYCR7cHJlZml4fSR7bmFtZX0uJHtleHR9YC50b0xvd2VyQ2FzZSgpLCB7IGFyY2hpdmU6IHIudTE2KHAgKyA2KSwgb2Zmc2V0OiByLnUzMihwICsgOCksIGxlbmd0aDogci51MzIocCArIDEyKSwgcHJlbG9hZE9mZnNldDogcCArIDE4LCBwcmVsb2FkTGVuZ3RoIH0pO1xuICAgICAgICBwICs9IDE4ICsgcHJlbG9hZExlbmd0aDtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgZW50cmllcywgZGF0YU9mZnNldCB9O1xufVxuIiwgIi8qKiBSXHUwMEU5c29sdXRpb24gZGVzIG1hdFx1MDBFOXJpYXV4IGQndW4gbW9kXHUwMEU4bGUgOiAudm10IFx1MjE5MiBoXHUwMEU5cml0YWdlIFx1MjE5MiAudnRmLiAqL1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4uL2NvcmUvZXJyb3JzLnRzJztcbmltcG9ydCB0eXBlIHsgTWRsRmlsZSB9IGZyb20gJy4uL2NvcmUvbWRsLnRzJztcbmltcG9ydCB7IHJlZlBhdGgsIHR5cGUgRmlsZVByb3ZpZGVyLCB0eXBlIEZpbGVSZWYgfSBmcm9tICcuLi9jb3JlL3Byb3ZpZGVyLnRzJztcbmltcG9ydCB7IG1lcmdlUGF0Y2gsIG5vcm1hbGl6ZU1hdGVyaWFsUGF0aCwgcGFyc2VWbXQsIHR5cGUgVm10IH0gZnJvbSAnLi4vY29yZS92bXQudHMnO1xuaW1wb3J0IHsgcGFyc2VWdGZJbmZvLCB0eXBlIFZ0ZkluZm8gfSBmcm9tICcuLi9jb3JlL3Z0Zi50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVGV4dHVyZUVudHJ5IHtcbiAgLyoqIENoZW1pbiBkZSBqZXUgc2FucyBleHRlbnNpb24sIGV4LiBcdTAwQUIgbW9kZWxzL3BsYXllci9jdF91cmJhbi9jdF91cmJhbiBcdTAwQkIuICovXG4gIHBhdGg6IHN0cmluZzsgc3RhdHVzOiAnb2snIHwgJ2Fic2VudGUnIHwgJ2ludmFsaWRlJzsgZXJyb3I6IHN0cmluZztcbiAgc291cmNlOiBzdHJpbmc7IGRhdGE6IFVpbnQ4QXJyYXkgfCBudWxsOyBpbmZvOiBWdGZJbmZvIHwgbnVsbDtcbn1cbmV4cG9ydCBpbnRlcmZhY2UgTWF0ZXJpYWxUZXh0dXJlIHsgcm9sZTogc3RyaW5nOyBwYXJhbTogc3RyaW5nOyB0ZXh0dXJlOiBUZXh0dXJlRW50cnk7IH1cbmV4cG9ydCBpbnRlcmZhY2UgTWF0ZXJpYWxFbnRyeSB7XG4gIGluZGV4OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgc3RhdHVzOiAnb2snIHwgJ2Fic2VudCcgfCAnaW52YWxpZGUnOyBlcnJvcjogc3RyaW5nO1xuICBzb3VyY2U6IHN0cmluZzsgdm10OiBWbXQgfCBudWxsOyB0ZXh0dXJlczogTWF0ZXJpYWxUZXh0dXJlW107XG4gIC8qKiBFbXBsYWNlbWVudHMgZXNzYXlcdTAwRTlzIHF1YW5kIGxlIG1hdFx1MDBFOXJpYXUgZXN0IGludHJvdXZhYmxlLiAqL1xuICB0cmllZDogc3RyaW5nW107XG59XG5cbmNvbnN0IFRFWFRVUkVfUEFSQU1TOiBbcGFyYW06IHN0cmluZywgcm9sZTogc3RyaW5nXVtdID0gW1xuICBbJyRiYXNldGV4dHVyZScsICdDb3VsZXVyJ10sIFsnJGJ1bXBtYXAnLCAnUmVsaWVmIChub3JtYWxlcyknXSwgWyckbm9ybWFsbWFwJywgJ1JlbGllZiAobm9ybWFsZXMpJ10sIFsnJGVudm1hcG1hc2snLCAnTWFzcXVlIGRlIHJlZmxldHMnXSxcbiAgWyckcGhvbmdleHBvbmVudHRleHR1cmUnLCAnQnJpbGxhbmNlJ10sIFsnJHNlbGZpbGx1bW1hc2snLCAnTWFzcXVlIGx1bWluZXV4J10sIFsnJGRldGFpbCcsICdEXHUwMEU5dGFpbCddLCBbJyRpcmlzJywgJ0lyaXMnXSwgWyckbGlnaHR3YXJwdGV4dHVyZScsICdEXHUwMEU5Z3JhZFx1MDBFOSBkXHUyMDE5XHUwMEU5Y2xhaXJhZ2UnXSxcbl07XG5cbmV4cG9ydCBjbGFzcyBNYXRlcmlhbExpYnJhcnkge1xuICBwcml2YXRlIHJlYWRvbmx5IHRleHR1cmVzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8VGV4dHVyZUVudHJ5Pj4oKTtcbiAgY29uc3RydWN0b3IocHJpdmF0ZSByZWFkb25seSBwcm92aWRlcjogRmlsZVByb3ZpZGVyLCBwcml2YXRlIHJlYWRvbmx5IGNvbnRleHQ6IEZpbGVSZWYpIHt9XG5cbiAgbG9hZEFsbChtZGw6IE1kbEZpbGUpOiBQcm9taXNlPE1hdGVyaWFsRW50cnlbXT4ge1xuICAgIHJldHVybiBQcm9taXNlLmFsbChtZGwudGV4dHVyZXMubWFwKCh0LCBpKSA9PiB0aGlzLmxvYWRNYXRlcmlhbChpLCB0Lm5hbWUsIG1kbC50ZXh0dXJlRGlycykpKTtcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgbG9hZE1hdGVyaWFsKGluZGV4OiBudW1iZXIsIG5hbWU6IHN0cmluZywgZGlyczogc3RyaW5nW10pOiBQcm9taXNlPE1hdGVyaWFsRW50cnk+IHtcbiAgICBjb25zdCBjbGVhbiA9IG5vcm1hbGl6ZU1hdGVyaWFsUGF0aChuYW1lKSwgdHJpZWQ6IHN0cmluZ1tdID0gW107XG4gICAgY29uc3QgZW50cnk6IE1hdGVyaWFsRW50cnkgPSB7IGluZGV4LCBuYW1lLCBzdGF0dXM6ICdhYnNlbnQnLCBlcnJvcjogJycsIHNvdXJjZTogJycsIHZtdDogbnVsbCwgdGV4dHVyZXM6IFtdLCB0cmllZCB9O1xuICAgIGNvbnN0IGNhbmRpZGF0ZXMgPSBbLi4ubmV3IFNldChbLi4uZGlycy5tYXAoKGQpID0+IG5vcm1hbGl6ZU1hdGVyaWFsUGF0aChgJHtkfS8ke2NsZWFufWApKSwgY2xlYW5dKV07XG4gICAgZm9yIChjb25zdCBjIG9mIGNhbmRpZGF0ZXMpIHtcbiAgICAgIGNvbnN0IHBhdGggPSBgbWF0ZXJpYWxzLyR7Y30udm10YDtcbiAgICAgIHRyaWVkLnB1c2gocGF0aCk7XG4gICAgICBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnByb3ZpZGVyLnJlc29sdmUocGF0aCwgdGhpcy5jb250ZXh0KTtcbiAgICAgIGlmICghaGl0KSBjb250aW51ZTtcbiAgICAgIGVudHJ5LnNvdXJjZSA9IHJlZlBhdGgoaGl0LnJlZik7XG4gICAgICBsZXQgdm10ID0gcGFyc2VWbXQoaGl0LmRhdGEpO1xuICAgICAgaWYgKCF2bXQpIHJldHVybiB7IC4uLmVudHJ5LCBzdGF0dXM6ICdpbnZhbGlkZScsIGVycm9yOiAnTGUgZmljaGllciBWTVQgbmUgY29udGllbnQgcGFzIGRlIG1hdFx1MDBFOXJpYXUgbGlzaWJsZS4nIH07XG4gICAgICBjb25zdCB0ZXh0ID0gdm10LnRleHQ7XG4gICAgICBmb3IgKGxldCBkZXB0aCA9IDA7IHZtdC5pbmNsdWRlICYmIGRlcHRoIDwgODsgZGVwdGgrKykge1xuICAgICAgICBjb25zdCBwYXJlbnRQYXRoID0gYG1hdGVyaWFscy8ke25vcm1hbGl6ZU1hdGVyaWFsUGF0aCh2bXQuaW5jbHVkZSl9LnZtdGA7XG4gICAgICAgIGNvbnN0IHBhcmVudEhpdCA9IGF3YWl0IHRoaXMucHJvdmlkZXIucmVzb2x2ZShwYXJlbnRQYXRoLCB0aGlzLmNvbnRleHQpLCBwYXJlbnQgPSBwYXJlbnRIaXQgJiYgcGFyc2VWbXQocGFyZW50SGl0LmRhdGEpO1xuICAgICAgICBpZiAoIXBhcmVudCkgeyBlbnRyeS5lcnJvciA9IGBMZSBtYXRcdTAwRTlyaWF1IHBhcmVudCAke3BhcmVudFBhdGh9IGVzdCBpbnRyb3V2YWJsZS5gOyBicmVhazsgfVxuICAgICAgICB2bXQgPSBtZXJnZVBhdGNoKHZtdCwgcGFyZW50KTtcbiAgICAgIH1cbiAgICAgIGVudHJ5LnZtdCA9IHsgLi4udm10LCB0ZXh0IH07XG4gICAgICBlbnRyeS5zdGF0dXMgPSAnb2snO1xuICAgICAgZm9yIChjb25zdCBbcGFyYW0sIHJvbGVdIG9mIFRFWFRVUkVfUEFSQU1TKSB7XG4gICAgICAgIGNvbnN0IHZhbHVlID0gdm10LnBhcmFtcy5nZXQocGFyYW0pO1xuICAgICAgICBpZiAodmFsdWUgJiYgIXZhbHVlLnN0YXJ0c1dpdGgoJ19ydF8nKSkgZW50cnkudGV4dHVyZXMucHVzaCh7IHBhcmFtLCByb2xlLCB0ZXh0dXJlOiBhd2FpdCB0aGlzLmxvYWRUZXh0dXJlKHZhbHVlKSB9KTtcbiAgICAgIH1cbiAgICAgIHJldHVybiBlbnRyeTtcbiAgICB9XG4gICAgcmV0dXJuIGVudHJ5O1xuICB9XG5cbiAgbG9hZFRleHR1cmUocmF3UGF0aDogc3RyaW5nKTogUHJvbWlzZTxUZXh0dXJlRW50cnk+IHtcbiAgICBjb25zdCBwYXRoID0gbm9ybWFsaXplTWF0ZXJpYWxQYXRoKHJhd1BhdGgpO1xuICAgIGxldCBwZW5kaW5nID0gdGhpcy50ZXh0dXJlcy5nZXQocGF0aCk7XG4gICAgaWYgKCFwZW5kaW5nKSB0aGlzLnRleHR1cmVzLnNldChwYXRoLCAocGVuZGluZyA9IHRoaXMucmVhZFRleHR1cmUocGF0aCkpKTtcbiAgICByZXR1cm4gcGVuZGluZztcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgcmVhZFRleHR1cmUocGF0aDogc3RyaW5nKTogUHJvbWlzZTxUZXh0dXJlRW50cnk+IHtcbiAgICBjb25zdCBmaWxlID0gYG1hdGVyaWFscy8ke3BhdGh9LnZ0ZmAsIGhpdCA9IGF3YWl0IHRoaXMucHJvdmlkZXIucmVzb2x2ZShmaWxlLCB0aGlzLmNvbnRleHQpO1xuICAgIGNvbnN0IGVudHJ5OiBUZXh0dXJlRW50cnkgPSB7IHBhdGgsIHN0YXR1czogJ2Fic2VudGUnLCBlcnJvcjogJycsIHNvdXJjZTogJycsIGRhdGE6IG51bGwsIGluZm86IG51bGwgfTtcbiAgICBpZiAoIWhpdCkgcmV0dXJuIGVudHJ5O1xuICAgIGVudHJ5LnNvdXJjZSA9IHJlZlBhdGgoaGl0LnJlZik7XG4gICAgdHJ5IHtcbiAgICAgIHJldHVybiB7IC4uLmVudHJ5LCBpbmZvOiBwYXJzZVZ0ZkluZm8oaGl0LmRhdGEsIGZpbGUpLCBkYXRhOiBoaXQuZGF0YSwgc3RhdHVzOiAnb2snIH07XG4gICAgfSBjYXRjaCAoZSkge1xuICAgICAgcmV0dXJuIHsgLi4uZW50cnksIHN0YXR1czogJ2ludmFsaWRlJywgZXJyb3I6IGUgaW5zdGFuY2VvZiBNb2RlbEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpIH07XG4gICAgfVxuICB9XG59XG4iLCAiLyoqIEF1ZGl0IGRlcyBjb3BpZXMgbW9kaWZpXHUwMEU5ZXMgOiBleHBvcnRlIGNoYXF1ZSBtb2RcdTAwRThsZSBkdSBqZXUgXHUwMEUwIGwnXHUwMEU5Y2hlbGxlIDEsNSwgbGUgcmVsaXQgZXQgY29tcGFyZS4gVXNhZ2UgOiBub2RlIGRpc3QtdGVzdHMvZWRpdGlvbi5tanMgW3BhcnQvdG90YWxdIFtwYXNdICovXG5pbXBvcnQgeyBQb3NlRXZhbHVhdG9yIH0gZnJvbSAnLi4vc3JjL2FuaW1hdGlvbi9wb3NlLnRzJztcbmltcG9ydCB7IGJ1aWxkVmlydHVhbE1vZGVsIH0gZnJvbSAnLi4vc3JjL2FuaW1hdGlvbi92aXJ0dWFsTW9kZWwudHMnO1xuaW1wb3J0IHsgY29uY2F0IH0gZnJvbSAnLi4vc3JjL2NvcmUvbWF0aC50cyc7XG5pbXBvcnQgeyBsb2FkTW9kZWwsIHR5cGUgTG9hZGVkTW9kZWwgfSBmcm9tICcuLi9zcmMvY29yZS9tb2RlbC50cyc7XG5pbXBvcnQgeyByZWZOYW1lLCB0eXBlIEZpbGVQcm92aWRlciB9IGZyb20gJy4uL3NyYy9jb3JlL3Byb3ZpZGVyLnRzJztcbmltcG9ydCB7IHNjYWxlQmxvY2tlciB9IGZyb20gJy4uL3NyYy9lZGl0aW5nL2JpbmFyeUVkaXQudHMnO1xuaW1wb3J0IHsgYnVpbGRDb3B5IH0gZnJvbSAnLi4vc3JjL2VkaXRpbmcvZXhwb3J0LnRzJztcbmltcG9ydCB7IFNjdWxwdE1lc2ggfSBmcm9tICcuLi9zcmMvZWRpdGluZy9zY3VscHQudHMnO1xuaW1wb3J0IHsgY29tcG9zZU1hdHJpeCB9IGZyb20gJy4uL3NyYy9lZGl0aW5nL2F0dGFjaG1lbnRzLnRzJztcbmltcG9ydCB7IG9yaWdpbmFsSGVhZGVyLCByZWFkUWMsIHdyaXRlUWMsIHR5cGUgUWNNb2RlbCB9IGZyb20gJy4uL3NyYy9lZGl0aW5nL3FjLnRzJztcbmltcG9ydCB7IElOSVRJQUwsIHR5cGUgRWRpdFN0YXRlIH0gZnJvbSAnLi4vc3JjL2VkaXRpbmcvc3RhdGUudHMnO1xuaW1wb3J0IHsgR2FtZUZpbGVzIH0gZnJvbSAnLi4vc3JjL21haW4vZ2FtZUZpbGVzLnRzJztcbmltcG9ydCB7IE1hdGVyaWFsTGlicmFyeSB9IGZyb20gJy4uL3NyYy90ZXh0dXJlcy9tYXRlcmlhbHMudHMnO1xuXG5jb25zdCBbcGFydCwgdG90YWxdID0gKHByb2Nlc3MuYXJndlsyXSA/PyAnMC8xJykuc3BsaXQoJy8nKS5tYXAoTnVtYmVyKSBhcyBbbnVtYmVyLCBudW1iZXJdLCBzdGVwID0gTnVtYmVyKHByb2Nlc3MuYXJndlszXSA/PyAxKTtcbmNvbnN0IGdhbWUgPSBuZXcgR2FtZUZpbGVzKCk7XG5hd2FpdCBnYW1lLm1vdW50R2FtZShwcm9jZXNzLmVudlsnQ1NTX0RJUiddID8/ICdEOi9TdGVhbUxpYnJhcnkvc3RlYW1hcHBzL2NvbW1vbi9Db3VudGVyLVN0cmlrZSBTb3VyY2UnKTtcbmNvbnN0IGxpc3QgPSAoYXdhaXQgZ2FtZS5saXN0TW9kZWxzKCkpLmZpbHRlcigoXywgaSkgPT4gaSAlIHN0ZXAgPT09IDApLmZpbHRlcigoXywgaSkgPT4gaSAlIHRvdGFsID09PSBwYXJ0KTtcbmNvbnN0IHRhbGx5ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKSwgc2FtcGxlcyA9IG5ldyBNYXA8c3RyaW5nLCBzdHJpbmc+KCk7XG5jb25zdCBjb3VudCA9IChrOiBzdHJpbmcsIHNhbXBsZSA9ICcnKTogdm9pZCA9PiB7IHRhbGx5LnNldChrLCAodGFsbHkuZ2V0KGspID8/IDApICsgMSk7IGlmIChzYW1wbGUgJiYgIXNhbXBsZXMuaGFzKGspKSBzYW1wbGVzLnNldChrLCBzYW1wbGUpOyB9O1xuXG5mdW5jdGlvbiBtZW1vcnkoZmlsZXM6IHsgcGF0aDogc3RyaW5nOyBkYXRhOiBVaW50OEFycmF5IH1bXSk6IEZpbGVQcm92aWRlciB7XG4gIGNvbnN0IG1hcCA9IG5ldyBNYXAoZmlsZXMubWFwKChmKSA9PiBbZi5wYXRoLCBmLmRhdGFdKSksIGdldCA9IChwOiBzdHJpbmcpID0+IHsgY29uc3QgZGF0YSA9IG1hcC5nZXQocCk7IHJldHVybiBkYXRhID8geyByZWY6IHsga2luZDogJ2Rpc2snIGFzIGNvbnN0LCBwYXRoOiBwIH0sIGRhdGEgfSA6IG51bGw7IH07XG4gIHJldHVybiB7IHJlYWQ6IGFzeW5jIChyKSA9PiBnZXQoci5wYXRoKSEsIHNpYmxpbmc6IGFzeW5jIChyLCBuKSA9PiBnZXQoci5wYXRoLnJlcGxhY2UoL1teL10qJC8sIG4pKSwgcmVzb2x2ZTogYXN5bmMgKHAsIGMpID0+IGdldChwKSA/PyBnYW1lLnJlc29sdmUocCwgYykgfTtcbn1cbi8qKiBTb21tZXRzIGRcdTAwRTlmb3JtXHUwMEU5cywgXHUwMEUwIHBsdXNpZXVycyBpbnN0YW50cyBkZSBwbHVzaWV1cnMgc1x1MDBFOXF1ZW5jZXMuICovXG5mdW5jdGlvbiBza2lubmVkKG06IExvYWRlZE1vZGVsKTogRmxvYXQ2NEFycmF5W10ge1xuICBjb25zdCB2bSA9IGJ1aWxkVmlydHVhbE1vZGVsKG0uYW5pbVNvdXJjZXMpLCBwb3NlID0gbmV3IFBvc2VFdmFsdWF0b3Iodm0pLCB2ID0gbS52dmQhLCBvdXQ6IEZsb2F0NjRBcnJheVtdID0gW10sIHNraW4gPSBuZXcgRmxvYXQ2NEFycmF5KHZtLmJvbmVzLmxlbmd0aCAqIDEyKTtcbiAgZm9yIChjb25zdCBzIG9mIFtudWxsLCB2bS5zZXF1ZW5jZXNbMF0sIHZtLnNlcXVlbmNlc1tNYXRoLmZsb29yKHZtLnNlcXVlbmNlcy5sZW5ndGggLyAyKV0sIHZtLnNlcXVlbmNlcy5hdCgtMSldKSB7XG4gICAgaWYgKHMgPT09IHVuZGVmaW5lZCkgY29udGludWU7XG4gICAgcG9zZS5ldmFsdWF0ZShzLCAwLjQsIDAuNCk7XG4gICAgdm0uYm9uZXMuZm9yRWFjaCgoYiwgaSkgPT4gY29uY2F0KHBvc2UuYm9uZVRvTW9kZWwsIGkgKiAxMiwgYi5wb3NlVG9Cb25lLCAwLCBza2luLCBpICogMTIpKTtcbiAgICBjb25zdCBwID0gbmV3IEZsb2F0NjRBcnJheSh2LmNvdW50ICogMyk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB2LmNvdW50OyBpKyspIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7IGNvbnN0IHcgPSB2LmJvbmVXZWlnaHRzW2kgKiA0ICsga10hOyBpZiAodykgeyBjb25zdCBvID0gdi5ib25lSW5kaWNlc1tpICogNCArIGtdISAqIDEyOyBmb3IgKGxldCBhID0gMDsgYSA8IDM7IGErKykgcFtpICogMyArIGFdISArPSB3ICogKHNraW5bbyArIGEgKiA0XSEgKiB2LnBvc2l0aW9uc1tpICogM10hICsgc2tpbltvICsgYSAqIDQgKyAxXSEgKiB2LnBvc2l0aW9uc1tpICogMyArIDFdISArIHNraW5bbyArIGEgKiA0ICsgMl0hICogdi5wb3NpdGlvbnNbaSAqIDMgKyAyXSEgKyBza2luW28gKyBhICogNCArIDNdISk7IH0gfVxuICAgIG91dC5wdXNoKHApO1xuICB9XG4gIHJldHVybiBvdXQ7XG59XG5jb25zdCBzcGFuID0gKHA6IEZsb2F0NjRBcnJheSk6IG51bWJlciA9PiB7IGxldCBtID0gMTsgZm9yIChjb25zdCB4IG9mIHApIG0gPSBNYXRoLm1heChtLCBNYXRoLmFicyh4KSk7IHJldHVybiBtOyB9O1xuXG5mb3IgKGNvbnN0IG0gb2YgbGlzdCkge1xuICB0cnkge1xuICAgIGNvbnN0IG1vZGVsID0gYXdhaXQgbG9hZE1vZGVsKGdhbWUsIG0ucmVmKTtcbiAgICBpZiAoIW1vZGVsLnZ2ZCkgeyBjb3VudCgnYW5pbWF0aW9ucyBzZXVsZXMnKTsgY29udGludWU7IH1cbiAgICBjb25zdCBtYXRlcmlhbHMgPSBhd2FpdCBuZXcgTWF0ZXJpYWxMaWJyYXJ5KGdhbWUsIG0ucmVmKS5sb2FkQWxsKG1vZGVsLm1kbCksIGJlZm9yZSA9IHNraW5uZWQobW9kZWwpO1xuICAgIGNvbnN0IHJlbG9hZCA9IGFzeW5jIChzdGF0ZTogRWRpdFN0YXRlLCBub3JtYWxzOiBGbG9hdDMyQXJyYXkgfCBudWxsKSA9PiB7IGNvbnN0IGMgPSBhd2FpdCBidWlsZENvcHkoZ2FtZSwgbW9kZWwsIG1hdGVyaWFscywgc3RhdGUsIG5vcm1hbHMsICdlc3NhaV9jb3BpZScsIGZhbHNlKTsgcmV0dXJuIGxvYWRNb2RlbChtZW1vcnkoYy5maWxlcyksIHsga2luZDogJ2Rpc2snLCBwYXRoOiBjLm1kbFBhdGggfSk7IH07XG4gICAgY29uc3QgY29tcGFyZSA9IChsYWJlbDogc3RyaW5nLCBhZnRlcjogRmxvYXQ2NEFycmF5W10sIGs6IG51bWJlcik6IHZvaWQgPT4gYmVmb3JlLmZvckVhY2goKHAsIGkpID0+IHsgbGV0IHdvcnN0ID0gMDsgZm9yIChsZXQgaiA9IDA7IGogPCBwLmxlbmd0aDsgaisrKSB3b3JzdCA9IE1hdGgubWF4KHdvcnN0LCBNYXRoLmFicyhwW2pdISAqIGsgLSBhZnRlcltpXSFbal0hKSk7IGlmICghKHdvcnN0IDwgc3BhbihwKSAqIDAuMDA0KSkgY291bnQoYCEhICR7bGFiZWx9IHBvc2UgJHtpfWAsIGAke20ucGF0aH0gXHUwMEU5Y2FydCAke3dvcnN0LnRvRml4ZWQoMyl9IHN1ciAke3NwYW4ocCkudG9GaXhlZCgwKX1gKTsgfSk7XG4gICAgY29uc3Qgc2FtZSA9IGF3YWl0IHJlbG9hZChJTklUSUFMLCBudWxsKTtcbiAgICBjb3VudCgnY29waWUgc2ltcGxlJyk7XG4gICAgaWYgKHNhbWUuZGlhZ25vc3RpY3MubGVuZ3RoID4gbW9kZWwuZGlhZ25vc3RpY3MubGVuZ3RoKSBjb3VudCgnISEgbm91dmVhdSBkaWFnbm9zdGljJywgYCR7bS5wYXRofSAke3NhbWUuZGlhZ25vc3RpY3MubWFwKChkKSA9PiBkLnRpdGxlKX1gKTtcbiAgICBpZiAocmVmTmFtZShzYW1lLnJlZikgIT09ICdlc3NhaV9jb3BpZS5tZGwnIHx8ICFzYW1lLm1kbC5uYW1lLmVuZHNXaXRoKCdlc3NhaV9jb3BpZS5tZGwnKSB8fCBzYW1lLm1kbC5sZW5ndGggIT09IHNhbWUubWRsLnJlYWRlci5sZW5ndGgpIGNvdW50KCchISBub20gb3UgbG9uZ3VldXInLCBtLnBhdGgpO1xuICAgIGNvbXBhcmUoJ2NvcGllJywgc2tpbm5lZChzYW1lKSwgMSk7XG4gICAgLy8gU2N1bHB0dXJlIDogbGUgZ29uZmxlbWVudCBkb2l0IHN1cnZpdnJlIFx1MDBFMCBsJ2FsbGVyLXJldG91ci5cbiAgICBpZiAobW9kZWwudnR4ICYmIG1vZGVsLnZ2ZC5jb3VudCA8IDIwMDAwKSB7XG4gICAgICBjb25zdCBzID0gbmV3IFNjdWxwdE1lc2gobW9kZWwpLCBuID0gcy5ub3JtYWxzLnNsaWNlKCk7XG4gICAgICBsZXQgdHVybmVkID0gMDsgcy5sb2FkKG1vZGVsLnZ2ZC5wb3NpdGlvbnMpOyBzLm5vcm1hbHMuZm9yRWFjaCgoeCwgaSkgPT4geyB0dXJuZWQgPSBNYXRoLm1heCh0dXJuZWQsIE1hdGguYWJzKHggLSBuW2ldISkpOyB9KTtcbiAgICAgIGlmICh0dXJuZWQgPiAxZS02KSBjb3VudCgnISEgbm9ybWFsZXMgbW9kaWZpXHUwMEU5ZXMgc2FucyBzY3VscHR1cmUnLCBtLnBhdGgpO1xuICAgICAgY29uc3QgaWRlbnRpdHkgPSBuZXcgRmxvYXQ2NEFycmF5KG1vZGVsLm1kbC5ib25lcy5sZW5ndGggKiAxMik7IGZvciAobGV0IGIgPSAwOyBiIDwgbW9kZWwubWRsLmJvbmVzLmxlbmd0aDsgYisrKSBpZGVudGl0eVtiICogMTJdID0gaWRlbnRpdHlbYiAqIDEyICsgNV0gPSBpZGVudGl0eVtiICogMTIgKyAxMF0gPSAxO1xuICAgICAgeyAvLyBUb3VybmVyIHRvdXRlcyBsZXMgcGlcdTAwRThjZXMgZGUgOTBcdTAwQjAgZG9pdCB0b3VybmVyIGV4YWN0ZW1lbnQgcG9zaXRpb25zIGV0IG5vcm1hbGVzLlxuICAgICAgICBjb25zdCBhbGwgPSBuZXcgU2V0PG51bWJlcj4oKTsgZm9yIChsZXQgdiA9IDA7IHYgPCBtb2RlbC52dmQuY291bnQ7IHYrKykgYWxsLmFkZChzLnBpZWNlQXQodikpO1xuICAgICAgICBjb25zdCBpZCA9IG5ldyBGbG9hdDY0QXJyYXkobW9kZWwubWRsLmJvbmVzLmxlbmd0aCAqIDEyKTsgZm9yIChsZXQgYiA9IDA7IGIgPCBtb2RlbC5tZGwuYm9uZXMubGVuZ3RoOyBiKyspIGlkW2IgKiAxMl0gPSBpZFtiICogMTIgKyA1XSA9IGlkW2IgKiAxMiArIDEwXSA9IDE7XG4gICAgICAgIHMudHJhbnNmb3JtKGFsbCwgWzAsIC0xLCAwLCA1LCAxLCAwLCAwLCAwLCAwLCAwLCAxLCAwXSwgbW9kZWwudnZkLnBvc2l0aW9ucywgaWQpO1xuICAgICAgICBsZXQgYmFkID0gMCwgb2ZmID0gMDsgZm9yIChsZXQgdiA9IDA7IHYgPCBtb2RlbC52dmQuY291bnQ7IHYrKykgeyBjb25zdCBxID0gbW9kZWwudnZkLnBvc2l0aW9ucywgbSA9IG1vZGVsLnZ2ZC5ub3JtYWxzOyBvZmYgPSBNYXRoLm1heChvZmYsIE1hdGguYWJzKHMucG9zaXRpb25zW3YgKiAzXSEgKyBxW3YgKiAzICsgMV0hIC0gNSksIE1hdGguYWJzKHMucG9zaXRpb25zW3YgKiAzICsgMV0hIC0gcVt2ICogM10hKSk7IGlmIChNYXRoLmFicyhzLm5vcm1hbHNbdiAqIDNdISArIG1bdiAqIDMgKyAxXSEpID4gMC4wMiB8fCBNYXRoLmFicyhzLm5vcm1hbHNbdiAqIDMgKyAxXSEgLSBtW3YgKiAzXSEpID4gMC4wMikgYmFkKys7IH1cbiAgICAgICAgY291bnQob2ZmIDwgMC4wMSA/ICdwaVx1MDBFOGNlcyB0b3Vyblx1MDBFOWVzJyA6ICchISBwaVx1MDBFOGNlcyBwb3NpdGlvbnMnLCBtLnBhdGgpOyBpZiAoYmFkID4gbW9kZWwudnZkLmNvdW50ICogMC4wMSkgY291bnQoJyEhIG5vcm1hbGVzIGFwclx1MDBFOHMgcm90YXRpb24nLCBgJHttLnBhdGh9ICR7YmFkfS8ke21vZGVsLnZ2ZC5jb3VudH1gKTtcbiAgICAgICAgcy5sb2FkKG1vZGVsLnZ2ZC5wb3NpdGlvbnMpO1xuICAgICAgfVxuICAgICAgY29uc3QgUCA9IHMucG9zaXRpb25zLCBjOiBbbnVtYmVyLCBudW1iZXIsIG51bWJlcl0gPSBbUFswXSEsIFBbMV0hLCBQWzJdIV07XG4gICAgICBzLnN0cm9rZSgndGlyZXInLCBjLCBbMCwgMCwgMV0sIDUsIDIsIGlkZW50aXR5LCBbWzAsIG1vZGVsLnZ2ZC5jb3VudF1dLCBudWxsKTtcbiAgICAgIHMuc3Ryb2tlKCdnb25mbGVyJywgYywgWzAsIDAsIDFdLCA1LCAwLjUsIGlkZW50aXR5LCBbWzAsIG1vZGVsLnZ2ZC5jb3VudF1dLCBudWxsKTtcbiAgICAgIHMuc3Ryb2tlKCdsaXNzZXInLCBjLCBbMCwgMCwgMV0sIDUsIDAuNSwgaWRlbnRpdHksIFtbMCwgbW9kZWwudnZkLmNvdW50XV0sIG51bGwpO1xuICAgICAgY29uc3QgciA9IGF3YWl0IHJlbG9hZCh7IC4uLklOSVRJQUwsIHBvc2l0aW9uczogcy5wb3NpdGlvbnMuc2xpY2UoKSB9LCBzLm5vcm1hbHMpO1xuICAgICAgbGV0IHdvcnN0ID0gMDsgZm9yIChsZXQgaSA9IDA7IGkgPCBQLmxlbmd0aDsgaSsrKSB3b3JzdCA9IE1hdGgubWF4KHdvcnN0LCBNYXRoLmFicyhQW2ldISAtIHIudnZkIS5wb3NpdGlvbnNbaV0hKSwgTWF0aC5hYnMocy5ub3JtYWxzW2ldISAtIHIudnZkIS5ub3JtYWxzW2ldISkpO1xuICAgICAgaWYgKCEod29yc3QgPCAxZS01KSkgY291bnQoJyEhIHNjdWxwdHVyZScsIGAke20ucGF0aH0gJHt3b3JzdH1gKTsgZWxzZSBjb3VudCgnc2N1bHB0dXJlIHJlbHVlJyk7XG4gICAgfVxuICAgIGNvbnN0IG93biA9IG1vZGVsLm1kbC5zZXF1ZW5jZXMubGVuZ3RoID8gbmV3IE1hcChbWzAsIHsgc3BlZWQ6IDIsIGxvb3A6IHRydWUgfV1dKSA6IG5ldyBNYXAoKTtcbiAgICBpZiAob3duLnNpemUpIHsgY29uc3QgciA9IGF3YWl0IHJlbG9hZCh7IC4uLklOSVRJQUwsIHNlcXVlbmNlczogb3duIH0sIG51bGwpLCBhID0gbW9kZWwubWRsLnNlcXVlbmNlc1swXSEuYmxlbmRzWzBdITsgaWYgKE1hdGguYWJzKHIubWRsLmFuaW1hdGlvbnNbYV0hLmZwcyAtIDIgKiBtb2RlbC5tZGwuYW5pbWF0aW9uc1thXSEuZnBzKSA+IDAuMDEgfHwgIShyLm1kbC5zZXF1ZW5jZXNbMF0hLmZsYWdzICYgMSkpIGNvdW50KCchISB2aXRlc3NlJywgbS5wYXRoKTsgfVxuICAgIGlmIChtb2RlbC5tZGwuYm9uZXMubGVuZ3RoKSB7XG4gICAgICBjb25zdCBsaXN0ID0gbW9kZWwubWRsLmF0dGFjaG1lbnRzLm1hcCgoYSwgc291cmNlKSA9PiAoeyAuLi5hLCBzb3VyY2UgfSkpLCBsYXN0ID0gbW9kZWwubWRsLmJvbmVzLmxlbmd0aCAtIDEsIGxvY2FsID0gY29tcG9zZU1hdHJpeChbMSwgMiwgM10sIFsxMCwgMjAsIDMwXSk7XG4gICAgICBpZiAobGlzdFswXSkgbGlzdFswXSA9IHsgLi4ubGlzdFswXSwgbG9jYWwgfTtcbiAgICAgIGNvbnN0IHIgPSAoYXdhaXQgcmVsb2FkKHsgLi4uSU5JVElBTCwgYXR0YWNobWVudHM6IFsuLi5saXN0LCB7IG5hbWU6ICdub3V2ZWF1JywgYm9uZTogbGFzdCwgbG9jYWwsIHNvdXJjZTogLTEgfV0gfSwgbnVsbCkpLm1kbC5hdHRhY2htZW50cztcbiAgICAgIGNvbnN0IG9rID0gci5sZW5ndGggPT09IGxpc3QubGVuZ3RoICsgMSAmJiByLmF0KC0xKSEubmFtZSA9PT0gJ25vdXZlYXUnICYmIHIuYXQoLTEpIS5ib25lID09PSBsYXN0ICYmIHIuYXQoLTEpIS5sb2NhbC5ldmVyeSgoeCwgaSkgPT4gTWF0aC5hYnMoeCAtIGxvY2FsW2ldISkgPCAxZS01KSAmJiBsaXN0LmV2ZXJ5KChhLCBpKSA9PiByW2ldIS5uYW1lID09PSBhLm5hbWUgJiYgcltpXSEuYm9uZSA9PT0gYS5ib25lICYmIGEubG9jYWwuZXZlcnkoKHgsIGspID0+IE1hdGguYWJzKHggLSByW2ldIS5sb2NhbFtrXSEpIDwgMWUtNSkpO1xuICAgICAgY291bnQob2sgPyAnYW5jcmFnZXMgcmVsdXMnIDogJyEhIGFuY3JhZ2VzJywgbS5wYXRoKTtcbiAgICB9XG4gICAgeyAvLyBMZSB0ZXh0ZSBRQyByZWx1IHNhbnMgY2hhbmdlbWVudCBuZSBkb2l0IHJpZW4gbW9kaWZpZXIgOyBjaGFuZ1x1MDBFOSwgaWwgZG9pdCBzdXJ2aXZyZSBcdTAwRTAgbCdhbGxlci1yZXRvdXIuXG4gICAgICBjb25zdCB7IG1kbCB9ID0gbW9kZWwsIHFtOiBRY01vZGVsID0geyBtZGwsIGF0dGFjaG1lbnRzOiBtZGwuYXR0YWNobWVudHMubWFwKChhLCBzb3VyY2UpID0+ICh7IC4uLmEsIHNvdXJjZSB9KSksIGhlYWRlcjogb3JpZ2luYWxIZWFkZXIobWRsKSwgc2NhbGU6IDEsIHNjYWxlQmxvY2tlcjogc2NhbGVCbG9ja2VyKG1kbCksIHNlcXVlbmNlczogbWRsLnNlcXVlbmNlcy5tYXAoKHMpID0+ICh7IG5hbWU6IHMubmFtZSwgYWN0aXZpdHk6IHMuYWN0aXZpdHksIGZwczogbWRsLmFuaW1hdGlvbnNbcy5ibGVuZHNbMF0gPz8gMF0/LmZwcyA/PyAzMCwgbG9vcDogKHMuZmxhZ3MgJiAxKSAhPT0gMCwgZnJhbWVzOiAxIH0pKSB9O1xuICAgICAgY29uc3QgdGV4dCA9IHdyaXRlUWMocW0pLCBzYW1lID0gcmVhZFFjKHRleHQsIHFtKTtcbiAgICAgIGlmIChzYW1lLnByb2JsZW1zLmxlbmd0aCkgY291bnQoJyEhIFFDIHJlbHUgYXZlYyBwcm9ibFx1MDBFOG1lcycsIGAke20ucGF0aH0gJHtzYW1lLnByb2JsZW1zWzBdIS5saW5lfSAke3NhbWUucHJvYmxlbXNbMF0hLnRleHR9YCk7XG4gICAgICBlbHNlIGlmIChKU09OLnN0cmluZ2lmeShzYW1lLnJlc3VsdC5oZWFkZXIpICE9PSBKU09OLnN0cmluZ2lmeShxbS5oZWFkZXIpIHx8IHNhbWUucmVzdWx0LmF0dGFjaG1lbnRzLnNvbWUoKGEsIGkpID0+IGEgIT09IHFtLmF0dGFjaG1lbnRzW2ldKSB8fCBzYW1lLnJlc3VsdC5zZXF1ZW5jZXMuc29tZSgocywgaSkgPT4gcy5mcHMgIT09IHFtLnNlcXVlbmNlc1tpXSEuZnBzIHx8IHMubG9vcCAhPT0gcW0uc2VxdWVuY2VzW2ldIS5sb29wKSkgY291bnQoJyEhIFFDIG5vbiBuZXV0cmUnLCBtLnBhdGgpO1xuICAgICAgZWxzZSBjb3VudCgnUUMgbmV1dHJlJyk7XG4gICAgICBjb25zdCBib25lID0gbWRsLmJvbmVzLmF0KC0xKSEubmFtZSwgZWRpdGVkID0gcmVhZFFjKGAke3RleHR9XFxuJGNkbWF0ZXJpYWxzIFwibW9kZWxzL2Vzc2FpIHFjXCJcXG4kc3VyZmFjZXByb3AgXCJtZXRhbFwiXFxuJGV5ZXBvc2l0aW9uIDEgMiAzXFxuJGhib3ggMSBcIiR7Ym9uZX1cIiAtMSAtMiAtMyA0IDUgNlxcbiRhdHRhY2htZW50IFwicWNcIiBcIiR7Ym9uZX1cIiAxIDIgMyByb3RhdGUgMCA5MCAwXFxuYCwgcW0pO1xuICAgICAgaWYgKGVkaXRlZC5wcm9ibGVtcy5sZW5ndGgpIGNvdW50KCchISBRQyBtb2RpZmlcdTAwRTkgcmVmdXNcdTAwRTknLCBgJHttLnBhdGh9ICR7ZWRpdGVkLnByb2JsZW1zWzBdIS50ZXh0fWApO1xuICAgICAgY29uc3QgciA9IGF3YWl0IHJlbG9hZCh7IC4uLklOSVRJQUwsIGhlYWRlcjogZWRpdGVkLnJlc3VsdC5oZWFkZXIsIGF0dGFjaG1lbnRzOiBlZGl0ZWQucmVzdWx0LmF0dGFjaG1lbnRzIH0sIG51bGwpLCBiID0gci5tZGwuaGl0Ym94U2V0c1swXT8uYm94ZXM7XG4gICAgICBjb25zdCBvayA9IHIubWRsLnN1cmZhY2VQcm9wID09PSAnbWV0YWwnICYmIHIubWRsLnRleHR1cmVEaXJzLmF0KC0xKSA9PT0gJ21vZGVscy9lc3NhaSBxYy8nICYmIHIubWRsLnRleHR1cmVEaXJzLmxlbmd0aCA9PT0gbWRsLnRleHR1cmVEaXJzLmxlbmd0aCArIDEgJiYgci5tZGwuZXllUG9zaXRpb24uam9pbigpID09PSAnLTIsMSwzJyAmJiByLm1kbC5hdHRhY2htZW50cy5hdCgtMSkhLm5hbWUgPT09ICdxYycgJiYgKCFtZGwuaGl0Ym94U2V0cy5sZW5ndGggfHwgKGIhLmxlbmd0aCA9PT0gbWRsLmhpdGJveFNldHNbMF0hLmJveGVzLmxlbmd0aCArIDEgJiYgYiEuYXQoLTEpIS5tYXguam9pbigpID09PSAnNCw1LDYnICYmIG1kbC5oaXRib3hTZXRzWzBdIS5ib3hlcy5ldmVyeSgoeCwgaSkgPT4gSlNPTi5zdHJpbmdpZnkoeCkgPT09IEpTT04uc3RyaW5naWZ5KGIhW2ldKSkpKTtcbiAgICAgIGNvdW50KG9rID8gJ1FDIG1vZGlmaVx1MDBFOSByZWx1JyA6ICchISBRQyBwZXJkdScsIG0ucGF0aCk7XG4gICAgICBpZiAobW9kZWwucGh5ICYmIHIucGh5Py5zb2xpZHMubGVuZ3RoICE9PSBtb2RlbC5waHkuc29saWRzLmxlbmd0aCkgY291bnQoJyEhIFFDIHBoeScsIG0ucGF0aCk7XG4gICAgICBpZiAobW9kZWwucGh5ICYmIG1vZGVsLnBoeS5zb2xpZHNbMF0/LnN1cmZhY2VQcm9wLnRvTG93ZXJDYXNlKCkgPT09IG1kbC5zdXJmYWNlUHJvcC50b0xvd2VyQ2FzZSgpICYmIHIucGh5Py5zb2xpZHNbMF0/LnN1cmZhY2VQcm9wICE9PSAnbWV0YWwnKSBjb3VudCgnISEgUUMgbWF0aVx1MDBFOHJlIHBoeScsIG0ucGF0aCk7XG4gICAgfVxuICAgIGlmIChzY2FsZUJsb2NrZXIobW9kZWwubWRsKSkgeyBjb3VudCgnXHUwMEU5Y2hlbGxlIHJlZnVzXHUwMEU5ZScpOyBjb250aW51ZTsgfVxuICAgIGNvbnN0IGJpZyA9IGF3YWl0IHJlbG9hZCh7IC4uLklOSVRJQUwsIHNjYWxlOiAxLjUgfSwgbnVsbCk7XG4gICAgY291bnQoJ1x1MDBFOWNoZWxsZSAxLDUnKTtcbiAgICBjb21wYXJlKCdcdTAwRTljaGVsbGUnLCBza2lubmVkKGJpZyksIDEuNSk7XG4gICAgbW9kZWwucGh5Py5zb2xpZHMuZm9yRWFjaCgocywgaSkgPT4geyBjb25zdCB0ID0gYmlnLnBoeT8uc29saWRzW2ldPy50cmlhbmdsZXM7IGxldCB3b3JzdCA9IDA7IHMudHJpYW5nbGVzLmZvckVhY2goKHgsIGopID0+IHsgd29yc3QgPSBNYXRoLm1heCh3b3JzdCwgTWF0aC5hYnMoeCAqIDEuNSAtICh0Py5bal0gPz8gTmFOKSkpOyB9KTsgaWYgKCEod29yc3QgPCAwLjAxKSAmJiBzLnRyaWFuZ2xlcy5sZW5ndGgpIGNvdW50KCchISBjb2xsaXNpb24nLCBgJHttLnBhdGh9ICR7d29yc3R9YCk7IH0pO1xuICAgIGlmIChtb2RlbC5waHkgJiYgIWJpZy5waHkpIGNvdW50KCchISBwaHkgcGVyZHUnLCBtLnBhdGgpO1xuICAgIGlmIChNYXRoLmFicyhiaWcubWRsLmh1bGxNYXhbMl0gLSBtb2RlbC5tZGwuaHVsbE1heFsyXSAqIDEuNSkgPiAwLjAxKSBjb3VudCgnISEgYm9cdTAwRUV0ZScsIG0ucGF0aCk7XG4gIH0gY2F0Y2ggKGUpIHsgY291bnQoYCEhIGV4Y2VwdGlvbiAkeyhlIGFzIEVycm9yKS5tZXNzYWdlLnNsaWNlKDAsIDgwKX1gLCBtLnBhdGgpOyB9XG59XG5mb3IgKGNvbnN0IFtrLCB2XSBvZiBbLi4udGFsbHldLnNvcnQoKSkgY29uc29sZS5sb2coYCR7U3RyaW5nKHYpLnBhZFN0YXJ0KDYpfSAgJHtrfSR7c2FtcGxlcy5oYXMoaykgPyBgICAgZXguICR7c2FtcGxlcy5nZXQoayl9YCA6ICcnfWApO1xuIl0sCiAgIm1hcHBpbmdzIjogIjtBQVNPLFNBQVMsT0FBTyxHQUFhLElBQVksR0FBYSxJQUFZLEtBQWUsSUFBa0I7QUFDeEcsV0FBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFDMUIsVUFBTSxLQUFLLEVBQUUsS0FBSyxJQUFJLENBQUMsR0FBSUEsTUFBSyxFQUFFLEtBQUssSUFBSSxJQUFJLENBQUMsR0FBSUMsTUFBSyxFQUFFLEtBQUssSUFBSSxJQUFJLENBQUMsR0FBSSxLQUFLLEVBQUUsS0FBSyxJQUFJLElBQUksQ0FBQztBQUNsRyxRQUFJLEtBQUssSUFBSSxDQUFDLElBQUksS0FBSyxFQUFFLEVBQUUsSUFBS0QsTUFBSyxFQUFFLEtBQUssQ0FBQyxJQUFLQyxNQUFLLEVBQUUsS0FBSyxDQUFDO0FBQy9ELFFBQUksS0FBSyxJQUFJLElBQUksQ0FBQyxJQUFJLEtBQUssRUFBRSxLQUFLLENBQUMsSUFBS0QsTUFBSyxFQUFFLEtBQUssQ0FBQyxJQUFLQyxNQUFLLEVBQUUsS0FBSyxDQUFDO0FBQ3ZFLFFBQUksS0FBSyxJQUFJLElBQUksQ0FBQyxJQUFJLEtBQUssRUFBRSxLQUFLLENBQUMsSUFBS0QsTUFBSyxFQUFFLEtBQUssQ0FBQyxJQUFLQyxNQUFLLEVBQUUsS0FBSyxFQUFFO0FBQ3hFLFFBQUksS0FBSyxJQUFJLElBQUksQ0FBQyxJQUFJLEtBQUssRUFBRSxLQUFLLENBQUMsSUFBS0QsTUFBSyxFQUFFLEtBQUssQ0FBQyxJQUFLQyxNQUFLLEVBQUUsS0FBSyxFQUFFLElBQUs7QUFBQSxFQUMvRTtBQUNGO0FBR08sU0FBUyxZQUFZLEdBQWEsSUFBWSxLQUFlLElBQWtCO0FBQ3BGLFFBQU0sSUFBSSxFQUFFLEtBQUssQ0FBQyxHQUFJLElBQUksRUFBRSxLQUFLLENBQUMsR0FBSSxJQUFJLEVBQUUsS0FBSyxFQUFFO0FBQ25ELFdBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLFVBQU0sS0FBSyxFQUFFLEtBQUssQ0FBQyxHQUFJLEtBQUssRUFBRSxLQUFLLElBQUksQ0FBQyxHQUFJLEtBQUssRUFBRSxLQUFLLElBQUksQ0FBQztBQUM3RCxRQUFJLEtBQUssSUFBSSxDQUFDLElBQUk7QUFBSSxRQUFJLEtBQUssSUFBSSxJQUFJLENBQUMsSUFBSTtBQUFJLFFBQUksS0FBSyxJQUFJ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QUFHLEdBQUcsQ0FBQztBQUFHO0FBQUEsSUFDakMsS0FBSztBQUFJLGNBQVEsR0FBRyxHQUFHLEdBQUcsR0FBRyxDQUFDO0FBQUc7QUFBQSxJQUNqQyxLQUFLO0FBQUksY0FBUSxHQUFHLEdBQUcsR0FBRyxHQUFHLEVBQUU7QUFBRztBQUFBLElBQ2xDLEtBQUs7QUFBRyxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUFFLGNBQU0sSUFBSSxFQUFFLFVBQVUsSUFBSSxHQUFHLElBQUk7QUFBRyxZQUFJLEdBQUcsS0FBSyxJQUFJLEVBQUUsR0FBRyxJQUFLLEtBQUssSUFBSyxFQUFFLEdBQUcsS0FBSyxLQUFLLEVBQUUsR0FBRyxHQUFHO0FBQUEsTUFBRztBQUFFO0FBQUEsSUFDMUksS0FBSztBQUFJLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQUUsY0FBTSxJQUFJLEVBQUUsVUFBVSxJQUFJLEdBQUcsSUFBSTtBQUFHLFlBQUksR0FBRyxLQUFLLEtBQUssRUFBRSxHQUFHLElBQUssS0FBSyxJQUFLLEVBQUUsR0FBRyxLQUFLLElBQUksRUFBRSxHQUFHLEdBQUc7QUFBQSxNQUFHO0FBQUU7QUFBQSxJQUMzSSxLQUFLO0FBQUEsSUFBSSxLQUFLO0FBQUksZUFBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFBRSxjQUFNLElBQUksRUFBRSxVQUFVLElBQUksR0FBRyxJQUFJO0FBQUcsWUFBSSxHQUFHLEtBQU0sS0FBSyxLQUFNLEVBQUUsR0FBRyxLQUFNLEtBQUssSUFBSyxFQUFFLEdBQUcsS0FBSyxJQUFJLEVBQUUsR0FBRyxXQUFXLE1BQU0sS0FBSyxLQUFLLE1BQU0sQ0FBQztBQUFBLE1BQUc7QUFBRTtBQUFBLElBQzNMLEtBQUs7QUFBSSxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUFFLGNBQU0sSUFBSSxFQUFFLFVBQVUsSUFBSSxHQUFHLElBQUk7QUFBRyxZQUFJLElBQUssS0FBSyxJQUFLLE1BQU0sS0FBTSxLQUFLLElBQUssTUFBTSxLQUFLLElBQUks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O0FBQUUsY0FBTSxJQUFJLEtBQUssTUFBTSxFQUFFLElBQUksQ0FBQyxDQUFFLElBQUs7QUFBRyxVQUFFLENBQUMsS0FBTTtBQUFHLFVBQUUsSUFBSSxDQUFDLEtBQU07QUFBRyxVQUFFLElBQUksQ0FBQyxLQUFNO0FBQUEsTUFBRztBQUFBLElBQ2xIO0FBQ0EsYUFBUyxJQUFJLEdBQUcsSUFBSSxFQUFFLFFBQVEsS0FBSyxHQUFHO0FBQUUsWUFBTSxJQUFJLEtBQUssTUFBTSxFQUFFLENBQUMsR0FBSSxFQUFFLElBQUksQ0FBQyxHQUFJLEVBQUUsSUFBSSxDQUFDLENBQUU7QUFBRyxVQUFJLElBQUksTUFBTyxVQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsSUFBSyxHQUFFLElBQUksQ0FBQyxLQUFNO0FBQUEsSUFBRztBQUN0SixXQUFPO0FBQUEsRUFDVDtBQUFBO0FBQUEsRUFHUSxnQkFBc0I7QUFDNUIsVUFBTSxNQUFNLEtBQUssY0FBYyxHQUFHLFFBQVEsS0FBSyxPQUFPLEdBQUcsR0FBRyxJQUFJLEtBQUs7QUFDckUsYUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLE1BQU0sUUFBUSxLQUFLO0FBQzFDLFlBQU0sSUFBSSxLQUFLLE1BQU0sQ0FBQyxJQUFLLEdBQUcsSUFBSSxJQUFJO0FBQ3RDLFlBQU0sQ0FBQyxJQUFJLElBQUksRUFBRSxJQUFJLENBQUMsS0FBSyxXQUFXLENBQUMsR0FBSSxLQUFLLFdBQVcsSUFBSSxDQUFDLEdBQUksS0FBSyxXQUFXLElBQUksQ0FBQyxDQUFFLEdBQUcsQ0FBQyxJQUFJLElBQUksRUFBRSxJQUFJLENBQUMsSUFBSSxDQUFDLEdBQUksSUFBSSxJQUFJLENBQUMsR0FBSSxJQUFJLElBQUksQ0FBQyxDQUFFO0FBQy9JLFlBQU0sSUFBSSxLQUFLLEtBQUssS0FBSyxLQUFLLEtBQUssSUFBSSxJQUFJLEtBQUssWUFBWSxDQUFDLEdBQUksSUFBSSxLQUFLLFlBQVksSUFBSSxDQUFDLEdBQUksSUFBSSxLQUFLLFlBQVksSUFBSSxDQUFDO0FBQ3pILFlBQU0sQ0FBQyxJQUFJLElBQUksRUFBRSxJQUFJLENBQUMsRUFBRSxDQUFDLEdBQUksRUFBRSxJQUFJLENBQUMsR0FBSSxFQUFFLElBQUksQ0FBQyxDQUFFLEdBQUcsQ0FBQyxJQUFJLElBQUksRUFBRSxJQUFJLENBQUMsTUFBTSxDQUFDLEdBQUksTUFBTSxJQUFJLENBQUMsR0FBSSxNQUFNLElBQUksQ0FBQyxDQUFFLEdBQUcsT0FBTyxJQUFJLFlBQVksS0FBSyxLQUFLLEtBQUssS0FBSyxLQUFLLEtBQUs7QUFDbkssVUFBSSxDQUFDLFNBQVMsTUFBTSxNQUFNLFFBQVEsTUFBTSxNQUFNLFFBQVEsTUFBTSxNQUFNLFFBQVEsTUFBTSxNQUFNLEtBQUs7QUFFekYsY0FBTSxJQUFJLEtBQUssSUFBSSxLQUFLLElBQUksS0FBSyxHQUFHLElBQUksS0FBSyxJQUFJLEtBQUssSUFBSSxLQUFLLEdBQUcsS0FBSyxLQUFLLEtBQUssS0FBSyxNQUFNLEtBQUssS0FBSyxLQUFLLEtBQUssTUFBTSxLQUFLLEtBQUssS0FBSyxLQUFLLE1BQU07QUFDaEosYUFBSyxRQUFRLElBQUksQ0FBQyxLQUFLLElBQUksS0FBSyxLQUFLLEtBQUssS0FBSyxLQUFLLE1BQU0sR0FBRyxLQUFLLElBQUksS0FBSyxLQUFLLEtBQUssS0FBSyxLQUFLLE1BQU0sR0FBRyxLQUFLLElBQUksS0FBSyxLQUFLLEtBQUssS0FBSyxLQUFLLE1BQU0sQ0FBQyxHQUFHLENBQUM7QUFDcko7QUFBQSxNQUNGO0FBQ0EsVUFBSSxJQUFJLFlBQVksSUFBSSxTQUFTLEVBQUUsTUFBTSxNQUFNLE9BQU8sRUFBRSxNQUFNLE1BQU0sS0FBSztBQUFFLGFBQUssUUFBUSxJQUFJLENBQUMsR0FBRyxHQUFHLENBQUMsR0FBRyxDQUFDO0FBQUc7QUFBQSxNQUFVO0FBQ3JILFlBQU0sS0FBSyxLQUFLLEtBQUssS0FBSyxJQUFJLEtBQUssS0FBSyxLQUFLLEtBQUssSUFBSSxLQUFLLEtBQUssS0FBSyxLQUFLLElBQUksS0FBSyxLQUFLLElBQUksS0FBSyxJQUFJLEtBQUssTUFBTSxJQUFJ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QUFBRSxZQUFNLHVCQUFpQjtBQUFHO0FBQUEsSUFBVTtBQUNuRSxVQUFNLE1BQU0sTUFBTSxPQUFPLEVBQUUsR0FBRyxTQUFTLE9BQU8sSUFBSSxHQUFHLElBQUk7QUFDekQsVUFBTSxnQkFBYTtBQUNuQixZQUFRLGNBQVcsUUFBUSxHQUFHLEdBQUcsR0FBRztBQUNwQyxVQUFNLEtBQUssT0FBTyxRQUFRLENBQUMsR0FBRyxNQUFNO0FBQUUsWUFBTSxJQUFJLElBQUksS0FBSyxPQUFPLENBQUMsR0FBRztBQUFXLFVBQUksUUFBUTtBQUFHLFFBQUUsVUFBVSxRQUFRLENBQUMsR0FBRyxNQUFNO0FBQUUsZ0JBQVEsS0FBSyxJQUFJLE9BQU8sS0FBSyxJQUFJLElBQUksT0FBTyxJQUFJLENBQUMsS0FBSyxJQUFJLENBQUM7QUFBQSxNQUFHLENBQUM7QUFBRyxVQUFJLEVBQUUsUUFBUSxTQUFTLEVBQUUsVUFBVSxPQUFRLE9BQU0sZ0JBQWdCLEdBQUcsRUFBRSxJQUFJLElBQUksS0FBSyxFQUFFO0FBQUEsSUFBRyxDQUFDO0FBQ3pSLFFBQUksTUFBTSxPQUFPLENBQUMsSUFBSSxJQUFLLE9BQU0sZ0JBQWdCLEVBQUUsSUFBSTtBQUN2RCxRQUFJLEtBQUssSUFBSSxJQUFJLElBQUksUUFBUSxDQUFDLElBQUksTUFBTSxJQUFJLFFBQVEsQ0FBQyxJQUFJLEdBQUcsSUFBSSxLQUFNLE9BQU0sZUFBWSxFQUFFLElBQUk7QUFBQSxFQUNoRyxTQUFTLEdBQUc7QUFBRSxVQUFNLGdCQUFpQixFQUFZLFFBQVEsTUFBTSxHQUFHLEVBQUUsQ0FBQyxJQUFJLEVBQUUsSUFBSTtBQUFBLEVBQUc7QUFDcEY7QUFDQSxXQUFXLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxHQUFHLEtBQUssRUFBRSxLQUFLLEVBQUcsU0FBUSxJQUFJLEdBQUcsT0FBTyxDQUFDLEVBQUUsU0FBUyxDQUFDLENBQUMsS0FBSyxDQUFDLEdBQUcsUUFBUSxJQUFJLENBQUMsSUFBSSxVQUFVLFFBQVEsSUFBSSxDQUFDLENBQUMsS0FBSyxFQUFFLEVBQUU7IiwKICAibmFtZXMiOiBbImExIiwgImEyIiwgInMiLCAiY291bnQiLCAiYTEiLCAidG90YWwiLCAibyIsICJpIiwgInNwYW4iLCAidG90YWwiLCAicGFpciIsICJsaXN0IiwgImNvdW50IiwgInRvdGFsIiwgImNvdW50IiwgImNvdW50IiwgImF0IiwgImNvdW50IiwgInBhcnQiLCAic3BhbiIsICJhIiwgInRvdGFsIiwgInBhdGgiLCAiYSIsICJ4IiwgInkiLCAieiIsICJvcGVuIiwgImNvdW50IiwgInMiLCAicGFydCIsICJnYW1lUGF0aCIsICJjbGVhbiIsICJwYXRoIiwgIm0iLCAibGlzdCIsICJzYW1lIl0KfQo=
