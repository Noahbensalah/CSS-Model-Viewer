/** Onglet « QC » de l'atelier : texte du modèle à appliquer, ou vrai fichier .qc à compiler. */
import { Check, Copy, FileCode2, FolderOpen, Hammer, RotateCcw, Save, TriangleAlert } from 'lucide';
import { refName } from '../core/provider.ts';
import { readQc, writeQc, type QcProblem } from '../editing/qc.ts';
import type { AppContext, OpenDocument } from './context.ts';
import { modal } from './dialogs.ts';
import { debounce, h, icon, plural } from './dom.ts';
import { call } from './ipc.ts';

const decode = (b: Uint8Array): { text: string; latin: boolean } => { try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), latin: false }; } catch { return { text: new TextDecoder('windows-1252').decode(b), latin: true }; } };

export class QcPanel {
  private mode: 'modele' | 'fichier' = 'modele';
  private doc: OpenDocument | null = null; private draft: string | null = null; private base = '';
  private file: { path: string; text: string; saved: string; latin: boolean; crlf: boolean } | null = null;
  private log = ''; private compiled = ''; private busy = false;

  constructor(private readonly app: AppContext, private readonly redraw: () => void, private readonly changed: () => void) {}
  /** Fichier .qc modifié mais pas encore enregistré. */
  get pending(): boolean { return this.file !== null && this.file.text !== this.file.saved; }

  render(body: HTMLElement): void {
    const doc = this.app.doc!;
    if (doc !== this.doc) { this.doc = doc; this.draft = null; }
    const tab = (m: typeof this.mode, label: string): HTMLElement => h('button', { 'aria-pressed': String(this.mode === m), onclick: () => { this.mode = m; this.redraw(); } }, label);
    body.append(h('div.segmented.wide', { role: 'group', 'aria-label': 'Texte à modifier' }, tab('modele', 'Ce modèle'), tab('fichier', 'Fichier .qc')));
    if (this.mode === 'modele') this.model(body, doc); else this.disk(body);
  }

  /** Zone de texte avec numéros de ligne, tabulation et liste de problèmes cliquable. */
  private editor(value: string, change: (text: string) => void, save: () => void): { el: HTMLElement; area: HTMLTextAreaElement; show: (p: QcProblem[]) => void } {
    const area = h('textarea.code', { spellcheck: false, wrap: 'off', 'aria-label': 'Texte QC' }), lines = h('div.gutter', { 'aria-hidden': 'true' }), list = h('ul.problems');
    area.value = value;
    const number = (): void => { const n = area.value.split('\n').length; if (lines.childElementCount !== n) lines.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', null, i + 1))); lines.scrollTop = area.scrollTop; };
    area.addEventListener('scroll', () => { lines.scrollTop = area.scrollTop; });
    area.addEventListener('input', () => { number(); change(area.value); });
    area.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); document.execCommand('insertText', false, '\t'); }
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); save(); }
    });
    number();
    const show = (p: QcProblem[]): void => {
      const bad = new Set(p.filter((x) => !x.warning).map((x) => x.line));
      [...lines.children].forEach((s, i) => s.classList.toggle('bad', bad.has(i + 1)));
      list.replaceChildren(...p.slice(0, 30).map((x) => h('li', { class: x.warning ? '' : 'bad' }, h('button.quiet', { disabled: !x.line, onclick: () => {
        const at = area.value.split('\n').slice(0, x.line - 1).reduce((n, l) => n + l.length + 1, 0), end = area.value.indexOf('\n', at);
        area.focus(); area.setSelectionRange(at, end < 0 ? area.value.length : end); area.scrollTop = Math.max(0, (x.line - 4) * 18);
      } }, x.line ? `Ligne ${x.line}` : 'Note'), h('span', null, x.text))));
    };
    return { el: h('div.stack.tight.qc', null, h('div.qc-text', null, lines, area), list), area, show };
  }

  // ───────────── Modèle ouvert ─────────────

  private model(body: HTMLElement, doc: OpenDocument): void {
    const { edit } = doc, fresh = writeQc(edit.qcModel()), stale = this.draft !== null && this.base !== fresh;
    if (this.draft === null) this.base = fresh;
    const apply = h('button.primary', { onclick: () => run() }, icon(Check, 16), 'Appliquer'), undo = h('button', { onclick: () => { this.draft = null; this.redraw(); } }, icon(RotateCcw, 16), 'Annuler mes changements');
    const check = (): QcProblem[] => { const p = readQc(ed.area.value, edit.qcModel()).problems; ed.show(p); apply.disabled = this.draft === null || p.some((x) => !x.warning); undo.disabled = this.draft === null; return p; };
    const later = debounce(250, check);
    const ed = this.editor(this.draft ?? fresh, (t) => { this.draft = t === this.base ? null : t; later(); }, () => run());
    const run = (): void => {
      if (this.draft === null || check().some((x) => !x.warning)) return;
      const { result } = readQc(ed.area.value, edit.qcModel());
      this.draft = null;
      edit.applyQc(result);
      this.app.toast('Texte appliqué au modèle');
    };
    body.append(h('p.hint', null, 'Un .mdl ne contient pas son .qc d’origine. Ce texte est reconstruit avec tout ce qui peut changer sans recompiler.'),
      stale ? h('p.notice.avertissement', null, 'Le modèle a changé depuis que vous avez commencé ce texte. L’appliquer remplacera ces changements.') : '',
      ed.el, h('div.actions', null, apply, undo, h('button', { onclick: () => { void call('copyText', ed.area.value.replace(/\n/g, '\r\n')); this.app.toast('Texte copié'); } }, icon(Copy, 16), 'Copier')));
    check();
  }

  // ───────────── Fichier .qc ─────────────

  private async open(): Promise<void> {
    if (this.file && this.file.text !== this.file.saved && !(await this.confirm())) return;
    try {
      const f = await call('chooseQc');
      if (!f || f.ref.kind !== 'disk') return;
      const { text, latin } = decode(f.data), clean = text.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
      this.file = { path: f.ref.path, text: clean, saved: clean, latin, crlf: text.includes('\r\n') }; this.log = ''; this.compiled = '';
      this.redraw();
    } catch (e) { this.app.fail(e); }
  }
  private confirm(): Promise<boolean> {
    return new Promise((resolve) => { let ok = false; const d = modal('Abandonner vos changements ?', h('p', null, `${this.file!.path.split(/[\\/]/).pop()} n’est pas enregistré.`), { footer: [h('button', { onclick: () => d.close() }, 'Revenir au texte'), h('button.primary', { onclick: () => { ok = true; d.close(); } }, 'Abandonner')] }); d.addEventListener('close', () => resolve(ok)); });
  }
  private async save(): Promise<boolean> {
    const f = this.file!;
    if (f.text === f.saved) return true;
    try {
      const text = f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text;
      await call('replaceText', f.path, f.latin ? Uint8Array.from(text, (c) => { const n = c.charCodeAt(0); return n < 256 ? n : 63; }) : new TextEncoder().encode(text));
      f.saved = f.text;
      return true;
    } catch (e) { this.app.fail(e); return false; }
  }
  private async compile(): Promise<void> {
    if (this.busy || !(await this.save())) return;
    this.busy = true; this.log = ''; this.compiled = ''; this.redraw();
    try {
      const r = await call('compileQc', this.file!.path);
      this.log = r.log; this.compiled = r.model;
      this.app.toast(r.model ? 'Modèle compilé' : 'La compilation a échoué. Lisez le journal');
    } catch (e) { this.app.fail(e); }
    this.busy = false; this.redraw();
  }

  private disk(body: HTMLElement): void {
    const f = this.file, pick = h('button', { class: f ? '' : 'primary', onclick: () => void this.open() }, icon(FolderOpen, 16), f ? 'Autre fichier…' : 'Ouvrir un fichier .qc…');
    if (!f) {
      body.append(h('div.empty', null, icon(FileCode2, 24), h('p', null, 'Ouvrez le .qc d’un modèle dont vous avez les sources (fichiers .smd ou .dmx). Vous pourrez le modifier, puis le compiler avec studiomdl, fourni avec le jeu.'), pick,
        h('small', null, 'Vous n’avez que le .mdl ? Le logiciel gratuit Crowbar peut le décompiler en .qc et .smd.')));
      return;
    }
    const name = f.path.split(/[\\/]/).pop()!, state = h('small', null), save = h('button', { onclick: () => void this.save().then((ok) => { if (ok) { mark(); this.app.toast('Fichier enregistré'); } }) }, icon(Save, 16), 'Enregistrer');
    const mark = (): void => { const dirty = f.text !== f.saved; save.disabled = !dirty; state.textContent = dirty ? 'non enregistré' : ''; this.changed(); };
    const ed = this.editor(f.text, (t) => { f.text = t; mark(); }, () => save.click());
    mark();
    // studiomdl indique la ligne fautive : « fichier.qc(12) : message ».
    ed.show([...this.log.matchAll(/^.*?\.qci?\((\d+)\)\s*:?\s*(.*)$/gim)].map((m) => ({ line: Number(m[1]), text: m[2]!.replace(/^-\s*/, '') || 'Erreur signalée par studiomdl', warning: false })));
    const build = h('button.primary', { disabled: this.busy, onclick: () => void this.compile() }, icon(Hammer, 16), this.busy ? 'Compilation…' : 'Compiler');
    body.append(h('div.line', null, h('span.mono', { title: f.path }, name), state), ed.el, h('div.actions', null, build, save, pick));
    if (this.compiled) body.append(h('div.notice', null, icon(Check, 16), h('div', null, h('strong', null, 'Modèle compilé'), h('p.mono', null, this.compiled), h('div.actions', null, h('button.primary', { onclick: () => void this.app.open({ kind: 'disk', path: this.compiled }) }, `Ouvrir ${refName({ kind: 'disk', path: this.compiled })}`), h('button', { onclick: () => void call('reveal', { kind: 'disk', path: this.compiled }).catch(this.app.fail) }, 'Montrer les fichiers')))));
    else if (this.log) body.append(h('div.notice.avertissement', null, icon(TriangleAlert, 16), h('div', null, h('strong', null, 'La compilation a échoué'), h('p', null, 'Le journal ci-dessous indique la cause.'))));
    if (this.log) body.append(h('details', { open: !this.compiled }, h('summary', null, `Journal de studiomdl (${plural(this.log.split('\n').length, 'ligne')})`), h('pre', null, this.log)));
  }
}
