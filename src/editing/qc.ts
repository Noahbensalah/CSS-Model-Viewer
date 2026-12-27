/**
 * Texte QC d'un modèle déjà compilé. Un .mdl ne garde pas son .qc : le texte est reconstruit avec les commandes
 * qui peuvent être réappliquées sans recompiler ; le reste (formes, os, animations) demande studiomdl.
 */
import type { Hitbox, MdlFile } from '../core/mdl.ts';
import { composeMatrix, qcLine, type EditedAttachment, type Triple } from './attachments.ts';

export interface HeaderEdit { surfaceProp: string; cdMaterials: string[]; eye: Triple; illum: Triple; boxes: Hitbox[]; }
export interface QcSequence { name: string; fps: number; loop: boolean; activity: string; frames: number; }
export interface QcModel { mdl: MdlFile; attachments: readonly EditedAttachment[]; header: HeaderEdit; scale: number; /** Vide si l'échelle est modifiable. */ scaleBlocker: string; sequences: QcSequence[]; }
export interface QcResult { attachments: EditedAttachment[]; header: HeaderEdit; scale: number; sequences: { fps: number; loop: boolean }[]; }
export interface QcProblem { line: number; text: string; /** Un avertissement n'empêche pas d'appliquer. */ warning: boolean; }

const num = (v: number, d = 4): string => { const s = String(Number(v.toFixed(d))); return s === '-0' ? '0' : s; };
/** $eyeposition et $illumposition tournent le modèle d'un quart de tour : x du fichier QC = y du modèle. */
const toQc = (p: Triple): string => [p[1], -p[0], p[2]].map((v) => num(v)).join(' ');
const fromQc = ([a, b, c]: Triple): Triple => [-b || 0, a, c];
const boxLine = (b: Hitbox, bone: string): string => `$hbox ${b.group} "${bone}" ${[...b.min, ...b.max].map((v) => num(v)).join(' ')}${b.name ? ` "${b.name}"` : ''}`;

export function originalHeader(mdl: MdlFile): HeaderEdit {
  return { surfaceProp: mdl.surfaceProp, cdMaterials: mdl.textureDirs.slice(), eye: [...mdl.eyePosition] as Triple, illum: [...mdl.reader.vec3(92)] as Triple, boxes: mdl.hitboxSets[0]?.boxes.slice() ?? [] };
}

export function writeQc(m: QcModel): string {
  const { mdl, header } = m, bone = (i: number): string => mdl.bones[i]?.name ?? '', out: string[] = [];
  const block = (title: string, lines: string[]): void => { if (lines.length) out.push(`// ${title}`, ...lines, ''); };
  out.push('// QC reconstruit depuis le modèle compilé.', '// Modifiez une ligne, puis cliquez sur « Appliquer ».', '');
  block(`Modèle : ${mdl.name}`, m.scaleBlocker ? [] : [`$scale ${num(m.scale)}`]);
  block('Matière (sons et impacts)', [`$surfaceprop "${header.surfaceProp}"`]);
  block('Dossiers des matériaux', header.cdMaterials.map((d) => `$cdmaterials "${d.replace(/\/$/, '')}"`));
  block('Hauteur des yeux et point d’éclairage', [`$eyeposition ${toQc(header.eye)}`, `$illumposition ${toQc(header.illum)}`]);
  block('Ancrages : nom, os, position, rotation', m.attachments.map((a) => qcLine(a, bone(a.bone))));
  block('Zones de touche : groupe, os, coin minimum, coin maximum', header.boxes.map((b) => boxLine(b, bone(b.bone))));
  block('Animations contenues dans ce modèle', m.sequences.map((s) => `$sequence "${s.name}" { fps ${num(s.fps, 3)}${s.loop ? ' loop' : ''} } // ${s.frames} image${s.frames > 1 ? 's' : ''}${s.activity ? `, ${s.activity}` : ''}`));
  const parts = mdl.bodyParts.flatMap((b) => (b.models.length > 1 ? [`//   $bodygroup "${b.name}" : ${b.models.map((x) => x.name || 'vide').join(', ')}`] : []));
  block('Pour information (demande une recompilation) :', [`//   $modelname "${mdl.name}"`, ...parts, ...mdl.includeModels.map((i) => `//   $includemodel "${i.replace(/^models\//, '')}"`)]);
  return `${out.join('\n').trimEnd()}\n`;
}

interface Token { text: string; line: number; quoted: boolean; }
interface Statement { command: string; line: number; args: Token[]; }

function statements(text: string): Statement[] {
  const tokens: Token[] = [], re = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"([^"\n]*)"?|[{}]|[^\s{}"]+|\n/g;
  let line = 1;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0] === '\n') { line++; continue; }
    if (m[0].startsWith('//')) continue;
    if (m[0].startsWith('/*')) { line += m[0].split('\n').length - 1; continue; }
    tokens.push({ text: m[1] ?? m[0], line, quoted: m[0].startsWith('"') });
  }
  const out: Statement[] = [];
  let depth = 0, current: Statement | null = null, last = 0;
  for (const t of tokens) {
    const open = !t.quoted && t.text === '{', close = !t.quoted && t.text === '}';
    // Une commande se termine avec sa ligne, sauf si un bloc { } est ouvert ou commence à la ligne suivante.
    if (depth === 0 && !open && !close && t.line !== last) { current = { command: t.quoted ? '' : t.text.toLowerCase(), line: t.line, args: [] }; out.push(current); if (t.quoted) current.args.push(t); }
    else current?.args.push(t);
    if (open) depth++; else if (close) depth = Math.max(0, depth - 1);
    last = t.line;
  }
  return out;
}

/** Commandes utiles à studiomdl, sans effet possible sur un modèle déjà compilé. */
const NEEDS_COMPILE = 'Cette commande demande une recompilation. Mettez-la dans un vrai fichier .qc.';

export function readQc(text: string, m: QcModel): { result: QcResult; problems: QcProblem[] } {
  const { mdl } = m, problems: QcProblem[] = [], attachments: EditedAttachment[] = [], boxes: Hitbox[] = [], dirs: string[] = [], seen = new Set<number>();
  const header: HeaderEdit = { ...m.header, cdMaterials: dirs, boxes }, sequences = m.sequences.map(({ fps, loop }) => ({ fps, loop }));
  let scale = m.scale, hasDirs = false;
  const bones = new Map(mdl.bones.map((b) => [b.name.toLowerCase(), b.index]));
  for (const { command, line, args } of statements(text)) {
    const fail = (t: string): void => { problems.push({ line, text: t, warning: false }); }, warn = (t: string): void => { problems.push({ line, text: t, warning: true }); };
    const words = args.map((a) => a.text), numbers = (from: number, count: number): number[] | null => { const n = words.slice(from, from + count).map((w) => (w.trim() === '' ? NaN : Number(w))); if (n.length < count || n.some((v) => !Number.isFinite(v))) { fail(`Il faut ${count} nombre${count > 1 ? 's' : ''} ici.`); return null; } return n; };
    const boneOf = (name: string | undefined): number | null => { const b = bones.get((name ?? '').toLowerCase()); if (b === undefined) { fail(`L’os « ${name ?? ''} » n’existe pas dans ce modèle.`); return null; } return b; };
    if (command === '$scale') {
      const n = numbers(0, 1);
      if (n && (n[0]! < 0.01 || n[0]! > 100)) fail('L’échelle doit être comprise entre 0,01 et 100.');
      else if (n && m.scaleBlocker && n[0] !== 1) fail(m.scaleBlocker);
      else if (n && !m.scaleBlocker) scale = n[0]!;
    } else if (command === '$surfaceprop') { if (/^[\x20-\x7e]*$/.test(words[0] ?? '')) header.surfaceProp = words[0] ?? ''; else fail('Nom de matière invalide.'); }
    else if (command === '$cdmaterials') {
      hasDirs = true;
      for (const w of words) { const d = w.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^materials\//i, '').replace(/\/*$/, ''); if (d.includes('..') || /[^\x20-\x7e]/.test(d)) fail('Chemin de matériaux invalide.'); else dirs.push(d ? `${d}/` : ''); }
      if (!words.length) dirs.push('');
    } else if (command === '$eyeposition' || command === '$illumposition') {
      const n = numbers(0, 3), key = command === '$eyeposition' ? 'eye' : 'illum';
      // Une valeur inchangée garde sa précision d'origine.
      if (n && n.map((v) => num(v)).join(' ') !== toQc(m.header[key])) header[key] = fromQc(n as Triple);
    } else if (command === '$attachment') {
      const name = words[0] ?? '', bone = boneOf(words[1]), p = bone === null ? null : numbers(2, 3);
      if (!/^[\x20-\x7e]+$/.test(name)) { fail('Il manque le nom de l’ancrage.'); continue; }
      if (bone === null || !p) continue;
      if (attachments.some((a) => a.name.toLowerCase() === name.toLowerCase())) { fail(`L’ancrage « ${name} » est écrit deux fois.`); continue; }
      let angles: Triple = [0, 0, 0], ok = true;
      for (let i = 5; i < words.length && ok; i++) {
        const w = words[i]!.toLowerCase();
        if (w === 'rotate') { const r = numbers(i + 1, 3); if (r) angles = r as Triple; else ok = false; i += 3; } else if (w !== 'rigid') { fail(`« ${words[i]} » n’est pas pris en charge ici. Utilisez « rotate x y z ».`); ok = false; }
      }
      if (!ok) continue;
      const old = m.attachments.find((a) => a.name.toLowerCase() === name.toLowerCase()), next: EditedAttachment = { name, bone, local: composeMatrix(p as Triple, angles), source: old?.source ?? -1 };
      attachments.push(old && old.name === name && qcLine(old, mdl.bones[old.bone]!.name) === qcLine(next, mdl.bones[bone]!.name) ? old : { ...next, source: old && old.name === name ? old.source : -1 });
    } else if (command === '$hbox') {
      const group = numbers(0, 1), bone = group && boneOf(words[1]), n = bone === null || bone === undefined ? null : numbers(2, 6);
      if (!group || bone === null || !n) continue;
      if (!Number.isInteger(group[0]!) || group[0]! < 0 || group[0]! > 255) { fail('Le groupe est un nombre entier, de 0 à 7 dans le jeu.'); continue; }
      if (n[0]! > n[3]! || n[1]! > n[4]! || n[2]! > n[5]!) { fail('Le coin minimum doit être plus petit que le coin maximum.'); continue; }
      const box: Hitbox = { bone: bone as number, group: group[0]!, min: n.slice(0, 3) as Triple, max: n.slice(3, 6) as Triple, name: words[8] ?? '' };
      boxes.push(m.header.boxes.find((b) => boxLine(b, mdl.bones[b.bone]?.name ?? '') === boxLine(box, mdl.bones[box.bone]!.name)) ?? box);
    } else if (command === '$sequence') {
      const i = m.sequences.findIndex((s, k) => !seen.has(k) && s.name.toLowerCase() === (words[0] ?? '').toLowerCase());
      if (i < 0) { fail(`Aucune animation « ${words[0] ?? ''} » dans ce modèle. En ajouter une demande une recompilation.`); continue; }
      seen.add(i);
      const now = sequences[i]!, s = m.sequences[i]!;
      now.loop = false;
      for (let k = 1; k < words.length; k++) {
        const w = words[k]!.toLowerCase();
        if (w === '{' || w === '}') continue;
        if (w === 'loop') now.loop = true;
        else if (w === 'fps') { const n = numbers(k + 1, 1); if (n && !(n[0]! > 0 && n[0]! <= 1000)) fail('La cadence doit être comprise entre 0 et 1000.'); else if (n && num(n[0]!, 3) !== num(s.fps, 3)) now.fps = n[0]!; k++; }
        else { warn(`« ${words[k]} » est ignoré : seuls « fps » et « loop » peuvent changer sans recompiler.`); break; }
      }
    } else if (command.startsWith('$')) fail(NEEDS_COMPILE);
    else fail(`« ${command || words[0] || ''} » n’est pas une commande QC.`);
  }
  if (!hasDirs) { dirs.push(...m.header.cdMaterials); if (dirs.length) problems.push({ line: 0, text: 'Aucun $cdmaterials : les dossiers d’origine sont gardés.', warning: true }); }
  m.sequences.forEach((s, i) => { if (!seen.has(i)) problems.push({ line: 0, text: `L’animation « ${s.name} » n’est plus dans le texte, mais elle reste dans le modèle.`, warning: true }); });
  return { result: { attachments, header, scale, sequences }, problems };
}
