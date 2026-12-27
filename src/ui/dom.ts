import { createElement, type IconNode } from 'lucide';

type Child = Node | string | number | null | undefined | false;
type Props = { [k: string]: unknown };

/** Crée un élément : h('button.primary', { onclick }, 'Texte'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props?: Props | null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name!) as HTMLElementTagNameMap[K];
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className += ` ${v as string}`;
    else if (k === 'style') el.setAttribute('style', v as string);
    else if (k in el && !k.startsWith('aria')) (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.flat().filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'number' ? String(c) : c)));
  return el;
}

export const icon = (node: IconNode, size = 18): SVGElement => {
  const s = createElement(node, { width: size, height: size, 'stroke-width': 1.75 }) as SVGElement;
  s.setAttribute('aria-hidden', 'true');
  return s;
};

const nf = new Intl.NumberFormat('fr-FR'), nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export const int = (n: number): string => nf.format(Math.round(n));
export const dec = (n: number): string => nf1.format(n);
export const plural = (n: number, one: string, many = `${one}s`): string => `${int(n)} ${Math.abs(n) < 2 ? one : many}`;
export const bytes = (n: number): string => (n < 1024 ? `${n} o` : n < 1048576 ? `${dec(n / 1024)} Ko` : `${dec(n / 1048576)} Mo`);

export function toggle(label: string, on: boolean, change: (on: boolean) => void, hint = ''): HTMLLabelElement {
  return h('label.toggle', { title: hint }, h('span', null, label), h('input', { type: 'checkbox', checked: on, role: 'switch', onchange: (e: Event) => change((e.target as HTMLInputElement).checked) }));
}

export function slider(label: string, o: { min: number; max: number; step: number; value: number; format?: (v: number) => string; oninput: (v: number) => void }): HTMLLabelElement {
  const fmt = o.format ?? dec, out = h('output', null, fmt(o.value));
  const input = h('input', { type: 'range', min: o.min, max: o.max, step: o.step });
  input.value = String(o.value);
  input.addEventListener('input', () => { const v = Number(input.value); out.textContent = fmt(v); o.oninput(v); });
  return h('label.slider', null, h('span', null, label), out, input);
}

export function select<T extends string | number>(label: string, options: [T, string][], value: T, change: (v: T) => void): HTMLLabelElement {
  const s = h('select', null, options.map(([v, text]) => h('option', { value: String(v), selected: v === value }, text)));
  s.addEventListener('change', () => change(options[s.selectedIndex]![0]));
  return h('label.field', null, h('span', null, label), s);
}

export const section = (title: string, ...children: (Child | Child[])[]): HTMLElement => h('section.block', null, h('h3', null, title), ...children);

/** Texte mis en évidence autour des mots recherchés. */
export const matches = (text: string, query: string): boolean => { const t = text.toLowerCase(); return query.toLowerCase().split(/\s+/).every((w) => t.includes(w)); };
export function debounce(ms: number, f: () => void): () => void { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(f, ms); }; }
