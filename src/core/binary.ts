import { ModelError } from './errors.ts';

const ascii = new TextDecoder('windows-1252');

/** Lecteur binaire petit-boutiste à accès absolu, avec contrôle des limites. */
export class BinaryReader {
  readonly view: DataView;
  readonly length: number;

  constructor(
    readonly bytes: Uint8Array,
    readonly label: string,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.length = bytes.byteLength;
  }

  /** Vérifie qu'un bloc est entièrement contenu dans le fichier. */
  need(offset: number, size: number): void {
    if (!(offset >= 0 && size >= 0 && offset + size <= this.length)) {
      throw new ModelError(
        'Fichier endommagé ou incomplet',
        `Le fichier ${this.label} s'arrête avant la fin attendue de ses données.`,
        'Récupérez une nouvelle copie du fichier : celle-ci est probablement tronquée.',
      );
    }
  }

  /** Vérifie un tableau et renvoie son nombre d'éléments. */
  table(offset: number, count: number, stride: number): number {
    if (count === 0) return 0;
    this.need(offset, count * stride);
    return count;
  }

  u8(o: number): number { this.need(o, 1); return this.view.getUint8(o); }
  u16(o: number): number { this.need(o, 2); return this.view.getUint16(o, true); }
  i16(o: number): number { this.need(o, 2); return this.view.getInt16(o, true); }
  u32(o: number): number { this.need(o, 4); return this.view.getUint32(o, true); }
  i32(o: number): number { this.need(o, 4); return this.view.getInt32(o, true); }
  f32(o: number): number { this.need(o, 4); return this.view.getFloat32(o, true); }

  floats(o: number, n: number): number[] {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getFloat32(o + i * 4, true));
  }
  ints(o: number, n: number): number[] {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getInt32(o + i * 4, true));
  }
  vec3(o: number): Vec3 { return this.floats(o, 3) as Vec3; }
  quat(o: number): Quat { return this.floats(o, 4) as Quat; }

  /** Chaîne terminée par un octet nul. */
  cstr(o: number, max = 1024): string {
    if (o < 0 || o >= this.length) return '';
    let end = o;
    const limit = Math.min(this.length, o + max);
    while (end < limit && this.bytes[end] !== 0) end++;
    return ascii.decode(this.bytes.subarray(o, end));
  }
}

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export const decodeText = (bytes: Uint8Array): string =>
  bytes[0] === 0xff && bytes[1] === 0xfe
    ? new TextDecoder('utf-16le').decode(bytes)
    : new TextDecoder('utf-8').decode(bytes);
