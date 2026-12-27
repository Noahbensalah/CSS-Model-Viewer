/**
 * Mathématiques du moteur Source.
 * Matrices 3x4 « ligne d'abord » (comme matrix3x4_t) et quaternions (x, y, z, w),
 * stockés à plat dans des tableaux typés pour éviter les allocations par image.
 */
export type Mat34 = Float32Array | Float64Array | number[];
type NumArray = { [i: number]: number; readonly length: number };

/** out = A * B (ConcatTransforms) */
export function concat(a: NumArray, ao: number, b: NumArray, bo: number, out: NumArray, oo: number): void {
  for (let r = 0; r < 3; r++) {
    const a0 = a[ao + r * 4]!, a1 = a[ao + r * 4 + 1]!, a2 = a[ao + r * 4 + 2]!, a3 = a[ao + r * 4 + 3]!;
    out[oo + r * 4] = a0 * b[bo]! + a1 * b[bo + 4]! + a2 * b[bo + 8]!;
    out[oo + r * 4 + 1] = a0 * b[bo + 1]! + a1 * b[bo + 5]! + a2 * b[bo + 9]!;
    out[oo + r * 4 + 2] = a0 * b[bo + 2]! + a1 * b[bo + 6]! + a2 * b[bo + 10]!;
    out[oo + r * 4 + 3] = a0 * b[bo + 3]! + a1 * b[bo + 7]! + a2 * b[bo + 11]! + a3;
  }
}

/** Inverse d'une transformation rigide (MatrixInvert). */
export function invertRigid(m: NumArray, mo: number, out: NumArray, oo: number): void {
  const x = m[mo + 3]!, y = m[mo + 7]!, z = m[mo + 11]!;
  for (let r = 0; r < 3; r++) {
    const c0 = m[mo + r]!, c1 = m[mo + 4 + r]!, c2 = m[mo + 8 + r]!;
    out[oo + r * 4] = c0; out[oo + r * 4 + 1] = c1; out[oo + r * 4 + 2] = c2;
    out[oo + r * 4 + 3] = -(c0 * x + c1 * y + c2 * z);
  }
}

/** QuaternionMatrix */
export function quatPosToMat(q: NumArray, qo: number, p: NumArray, po: number, out: NumArray, oo: number): void {
  const x = q[qo]!, y = q[qo + 1]!, z = q[qo + 2]!, w = q[qo + 3]!;
  out[oo] = 1 - 2 * y * y - 2 * z * z;
  out[oo + 4] = 2 * x * y + 2 * w * z;
  out[oo + 8] = 2 * x * z - 2 * w * y;
  out[oo + 1] = 2 * x * y - 2 * w * z;
  out[oo + 5] = 1 - 2 * x * x - 2 * z * z;
  out[oo + 9] = 2 * y * z + 2 * w * x;
  out[oo + 2] = 2 * x * z + 2 * w * y;
  out[oo + 6] = 2 * y * z - 2 * w * x;
  out[oo + 10] = 1 - 2 * x * x - 2 * y * y;
  out[oo + 3] = p[po]!; out[oo + 7] = p[po + 1]!; out[oo + 11] = p[po + 2]!;
}

/** Rotation d'une matrice 3x4 vers un quaternion. */
export function matToQuat(m: NumArray, o: number): [number, number, number, number] {
  const m00 = m[o]!, m01 = m[o + 1]!, m02 = m[o + 2]!;
  const m10 = m[o + 4]!, m11 = m[o + 5]!, m12 = m[o + 6]!;
  const m20 = m[o + 8]!, m21 = m[o + 9]!, m22 = m[o + 10]!;
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}

/** AngleQuaternion(RadianEuler) : x = roulis, y = tangage, z = lacet. */
export function eulerToQuat(x: number, y: number, z: number, out: NumArray, o: number): void {
  const sr = Math.sin(x / 2), cr = Math.cos(x / 2);
  const sp = Math.sin(y / 2), cp = Math.cos(y / 2);
  const sy = Math.sin(z / 2), cy = Math.cos(z / 2);
  out[o] = sr * cp * cy - cr * sp * sy;
  out[o + 1] = cr * sp * cy + sr * cp * sy;
  out[o + 2] = cr * cp * sy - sr * sp * cy;
  out[o + 3] = cr * cp * cy + sr * sp * sy;
}

export function quatNormalize(q: NumArray, o: number): void {
  const l = Math.hypot(q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!);
  if (l > 0) for (let i = 0; i < 4; i++) q[o + i] = q[o + i]! / l;
}

/** Aligne q sur p : change le signe si cela rapproche les deux quaternions. */
export function quatAlign(p: NumArray, po: number, q: NumArray, qo: number): void {
  let a = 0, b = 0;
  for (let i = 0; i < 4; i++) {
    a += (p[po + i]! - q[qo + i]!) ** 2;
    b += (p[po + i]! + q[qo + i]!) ** 2;
  }
  if (a > b) for (let i = 0; i < 4; i++) q[qo + i] = -q[qo + i]!;
}

/** Interpolation linéaire normalisée (QuaternionBlend). */
export function quatBlend(p: NumArray, po: number, q: NumArray, qo: number, t: number, out: NumArray, oo: number): void {
  const dot = p[po]! * q[qo]! + p[po + 1]! * q[qo + 1]! + p[po + 2]! * q[qo + 2]! + p[po + 3]! * q[qo + 3]!;
  const sign = dot < 0 ? -1 : 1;
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i]! * (1 - t) + sign * q[qo + i]! * t;
  quatNormalize(out, oo);
}

/** QuaternionSlerp */
export function quatSlerp(p: NumArray, po: number, q: NumArray, qo: number, t: number, out: NumArray, oo: number): void {
  let dot = p[po]! * q[qo]! + p[po + 1]! * q[qo + 1]! + p[po + 2]! * q[qo + 2]! + p[po + 3]! * q[qo + 3]!;
  const sign = dot < 0 ? -1 : 1;
  dot = Math.abs(dot);
  let a = 1 - t, b = t;
  if (dot < 0.9999) {
    const omega = Math.acos(dot), s = Math.sin(omega);
    a = Math.sin((1 - t) * omega) / s;
    b = Math.sin(t * omega) / s;
  }
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i]! * a + sign * q[qo + i]! * b;
  quatNormalize(out, oo);
}

/** out = p * q */
export function quatMul(p: ArrayLike<number>, q: ArrayLike<number>): [number, number, number, number] {
  const px = p[0]!, py = p[1]!, pz = p[2]!, pw = p[3]!;
  let qx = q[0]!, qy = q[1]!, qz = q[2]!, qw = q[3]!;
  if (px * qx + py * qy + pz * qz + pw * qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
  return [
    px * qw + py * qz - pz * qy + pw * qx,
    -px * qz + py * qw + pz * qx + pw * qy,
    px * qy - py * qx + pz * qw + pw * qz,
    -px * qx - py * qy - pz * qz + pw * qw,
  ];
}

/** Réduit l'angle d'une rotation d'un facteur t (QuaternionScale). */
export function quatScale(p: ArrayLike<number>, t: number): [number, number, number, number] {
  const len = Math.min(Math.hypot(p[0]!, p[1]!, p[2]!), 1);
  const sinsom = Math.sin(Math.asin(len) * t);
  const k = sinsom / (len + 1e-10);
  const w = Math.sqrt(Math.max(0, 1 - sinsom * sinsom));
  return [p[0]! * k, p[1]! * k, p[2]! * k, p[3]! < 0 ? -w : w];
}
