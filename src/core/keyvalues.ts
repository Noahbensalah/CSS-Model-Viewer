/** Analyseur du format texte KeyValues de Valve (VMT, gameinfo.txt, PHY, libraryfolders.vdf…). */
export type KeyValues = [string, string | KeyValues][];

export function parseKeyValues(text: string): KeyValues {
  let i = 0;
  const n = text.length;

  function token(): { text: string; quoted: boolean } | null {
    for (;;) {
      while (i < n && (text.charCodeAt(i) <= 32 || text[i] === '\ufeff')) i++;
      if (text[i] === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
      if (text[i] === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i); i = e < 0 ? n : e + 2; continue; }
      break;
    }
    if (i >= n) return null;
    const c = text[i]!;
    if (c === '{' || c === '}') { i++; return { text: c, quoted: false }; }
    if (c === '"') {
      const end = text.indexOf('"', i + 1), stop = end < 0 ? n : end;
      const s = text.slice(i + 1, stop);
      i = stop + 1;
      return { text: s, quoted: true };
    }
    const from = i;
    while (i < n && text.charCodeAt(i) > 32 && !'{}"'.includes(text[i]!)) i++;
    return { text: text.slice(from, i), quoted: false };
  }

  function block(depth: number): KeyValues {
    const out: KeyValues = [];
    for (;;) {
      const key = token();
      if (!key || (key.text === '}' && !key.quoted)) return out;
      if (key.text === '{' && !key.quoted) { if (depth < 64) out.push(['', block(depth + 1)]); continue; }
      let save = i;
      let value = token();
      // Conditions de plateforme : "clé" [$WIN32] { … }
      if (value && !value.quoted && /^\[.*\]$/.test(value.text)) { save = i; value = token(); }
      if (!value) { out.push([key.text, '']); return out; }
      if (!value.quoted && value.text === '{') out.push([key.text, depth < 64 ? block(depth + 1) : []]);
      else if (!value.quoted && value.text === '}') { i = save; out.push([key.text, '']); }
      else {
        out.push([key.text, value.text]);
        const back = i, cond = token();
        if (!cond || cond.quoted || !/^\[.*\]$/.test(cond.text)) i = back;
      }
    }
  }
  return block(0);
}
