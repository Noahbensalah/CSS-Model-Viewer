/** Lecture des matériaux .vmt, y compris l'héritage « patch ». */
import { decodeText } from './binary.ts';
import { parseKeyValues, type KeyValues } from './keyvalues.ts';

export interface Vmt { shader: string; params: Map<string, string>; /** Matériau parent d'un « patch ». */ include?: string; proxies: string[]; text: string; }

export const normalizeMaterialPath = (p: string): string =>
  p.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '').replace(/^materials\//, '').replace(/\.(vmt|vtf)$/, '');

export function parseVmt(bytes: Uint8Array): Vmt | null {
  const text = decodeText(bytes);
  const root = parseKeyValues(text).find((e) => typeof e[1] !== 'string');
  if (!root) return null;
  const params = new Map<string, string>(), proxies: string[] = [];
  let include: string | undefined;
  const collect = (kv: KeyValues): void => {
    for (const [rawKey, value] of kv) {
      const key = rawKey.toLowerCase();
      if (typeof value === 'string') {
        if (key === 'include') include = value;
        else params.set(key.replace(/^\??/, ''), value);
      } else if (key === 'insert' || key === 'replace') collect(value);
      else if (key === 'proxies') for (const p of value) proxies.push(p[0]);
      // Blocs de repli par niveau DirectX : on garde la variante DX9 (celle de CSS aujourd'hui).
      else if (/^(>=?dx90|.*_dx9|.*_hdr_dx9)$/.test(key)) for (const [k, v] of value) if (typeof v === 'string' && !params.has(k.toLowerCase())) params.set(k.toLowerCase(), v);
    }
  };
  collect(root[1] as KeyValues);
  return { shader: root[0], params, proxies, text, ...(include !== undefined && { include }) };
}

/** Fusionne un patch avec son parent : les valeurs du patch l'emportent. */
export function mergePatch(patch: Vmt, parent: Vmt): Vmt {
  return { shader: parent.shader, params: new Map([...parent.params, ...patch.params]), proxies: [...parent.proxies, ...patch.proxies], text: patch.text, ...(parent.include !== undefined && { include: parent.include }) };
}

export const vmtFlag = (v: Vmt, key: string): boolean => (parseFloat(v.params.get(key) ?? '0') || 0) !== 0;
export function vmtNumber(v: Vmt, key: string, fallback: number): number {
  const n = parseFloat((v.params.get(key) ?? '').replace(/^[[{\s]+/, ''));
  return Number.isFinite(n) ? n : fallback;
}
/** Couleur « [r g b] » (0-1) ou « {r g b} » (0-255). */
export function vmtColor(v: Vmt, key: string): [number, number, number] | null {
  const s = v.params.get(key);
  if (!s) return null;
  const n = (s.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
  if (!n.length) return null;
  const k = s.includes('{') ? 1 / 255 : 1;
  return [n[0]! * k, (n[1] ?? n[0]!) * k, (n[2] ?? n[0]!) * k];
}
