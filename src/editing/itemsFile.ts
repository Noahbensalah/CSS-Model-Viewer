/** Fichier items.txt du plugin Store : liste des objets et correction sur place, sans toucher au reste (commentaires, ordre, accents). */
import { triple, type Triple } from './attachments.ts';

export interface StoreEntry {
  name: string; category: string; type: string; model: string;
  position: Triple; angles: Triple; attachment: string;
  /** Position de l'accolade ouvrante, et de chaque valeur entre guillemets, dans le texte brut. */
  open: number; close: number; /** Début du nom de l'objet. */ start: number; values: Map<string, { from: number; to: number; line: number }>;
}
interface Token { text: string; from: number; to: number; at: number; quoted: boolean; }

/** Un caractère par octet : le texte se réécrit à l'identique quel que soit l'encodage. */
export function bytesToRaw(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; }
export const rawToBytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const readable = (raw: string): string => { const b = rawToBytes(raw); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } };
/** Comme KvGetVector : une valeur absente ou illisible vaut zéro. */
const vector = (s: string | undefined): Triple => { const n = (s ?? '').trim().split(/\s+/).map(Number); return [0, 1, 2].map((i) => (Number.isFinite(n[i]) ? n[i]! : 0)) as Triple; };

function* tokens(s: string): Generator<Token> {
  const re = /\/\/[^\n]*|"([^"]*)"|[{}]|[^\s{}"]+/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m[0].startsWith('//')) continue;
    const quoted = m[1] !== undefined;
    yield quoted ? { text: m[1]!, from: m.index + 1, to: m.index + m[0].length - 1, at: m.index, quoted } : { text: m[0], from: m.index, to: m.index + m[0].length, at: m.index, quoted };
  }
}

export function parseItems(raw: string): StoreEntry[] {
  const out: StoreEntry[] = [], stack: { name: string; start: number; open: number; values: StoreEntry['values']; texts: Map<string, string> }[] = [];
  let key: Token | null = null;
  for (const t of tokens(raw)) {
    if (!t.quoted && t.text === '{') { stack.push({ name: readable(key?.text ?? ''), start: key?.at ?? t.at, open: t.at, values: new Map(), texts: new Map() }); key = null; continue; }
    if (!t.quoted && t.text === '}') {
      const b = stack.pop();
      key = null;
      const type = b?.texts.get('type')?.toLowerCase();
      if (b && type) out.push({ name: b.name, category: stack.slice(1).map((x) => x.name).join(' / '), type, model: b.texts.get('model') ?? '', position: vector(b.texts.get('position')), angles: vector(b.texts.get('angles')), attachment: b.texts.get('attachment') || 'forward', open: b.open, close: t.at, start: b.start, values: b.values });
      continue;
    }
    if (!key) { key = t; continue; }
    const top = stack.at(-1), k = key.text.toLowerCase();
    if (top && !top.texts.has(k)) { top.texts.set(k, t.text); top.values.set(k, { from: t.from, to: t.to, line: key.at }); }
    key = null;
  }
  return out;
}

const eolOf = (raw: string): string => (raw.includes('\r\n') ? '\r\n' : '\n');
const indentAt = (raw: string, at: number): string => /^[ \t]*/.exec(raw.slice(raw.lastIndexOf('\n', at - 1) + 1, at))![0];

/** Change des valeurs d'un objet dans le texte brut. Une ligne absente est ajoutée avant « model ». */
export function editEntry(raw: string, e: StoreEntry, changes: Record<string, string>): string {
  const edits: { from: number; to: number; text: string }[] = [], added: [string, string][] = [];
  for (const [key, text] of Object.entries(changes)) { const at = e.values.get(key); if (at) edits.push({ from: at.from, to: at.to, text }); else added.push([key, text]); }
  if (added.length) {
    const line = (e.values.get('model') ?? [...e.values.values()][0])!.line;
    edits.push({ from: line, to: line, text: added.map(([k, x]) => `"${k}" "${x}"${eolOf(raw)}${indentAt(raw, line)}`).join('') });
  }
  return edits.sort((a, b) => b.from - a.from).reduce((s, x) => s.slice(0, x.from) + x.text + s.slice(x.to), raw);
}
export function updateEntry(raw: string, e: StoreEntry, v: { position: Triple; angles: Triple; attachment: string }): string {
  return editEntry(raw, e, { position: triple(v.position, 2), angles: triple(v.angles, 2), ...(v.attachment !== 'forward' || e.values.has('attachment') ? { attachment: v.attachment } : {}) });
}
/** Ajoute un objet juste après un autre, dans la même catégorie et avec le même décalage. */
export function addAfter(raw: string, sibling: StoreEntry, name: string, keys: [string, string][]): string {
  const eol = eolOf(raw), tab = indentAt(raw, sibling.start), text = bytesToRaw(new TextEncoder().encode(name));
  return `${raw.slice(0, sibling.close + 1)}${eol}${eol}${tab}"${text}"${eol}${tab}{${eol}${keys.map(([k, v]) => `${tab}\t"${k}" "${v}"${eol}`).join('')}${tab}}${raw.slice(sibling.close + 1)}`;
}
