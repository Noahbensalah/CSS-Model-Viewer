import { Download, Search, X } from 'lucide';
import { ModelError } from '../core/errors.ts';
import { decodeVtf, parseVtfInfo } from '../core/vtf.ts';
import type { FileRef } from '../core/provider.ts';
import type { TextureEntry } from '../textures/materials.ts';
import type { DiscordState } from '../main/api.ts';
import type { AppContext } from './context.ts';
import { bytes, debounce, h, icon, int, matches, plural, select, toggle } from './dom.ts';
import { call, provider } from './ipc.ts';

export function modal(title: string, body: HTMLElement, options: { wide?: boolean; footer?: HTMLElement[]; class?: string } = {}): HTMLDialogElement {
  const d = h('dialog', { class: `${options.wide ? 'wide' : ''} ${options.class ?? ''}` },
    h('header', null, h('h2', null, title), h('button.icon', { 'aria-label': 'Fermer', onclick: () => d.close() }, icon(X))),
    h('div.dialog-body', null, body), options.footer && h('footer', null, options.footer));
  d.addEventListener('close', () => d.remove());
  d.addEventListener('mousedown', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}

export function errorDialog(app: AppContext, error: unknown, opening = false): void {
  const e = error instanceof ModelError ? error : new ModelError('Erreur inattendue', error instanceof Error ? error.message : String(error), 'Si le problème persiste avec ce fichier, il est probablement endommagé.');
  const d = modal(e.title, h('div.stack', null, h('p', null, e.message), e.hint && h('p.hint', null, e.hint)), {
    footer: [...(opening ? [h('button', { onclick: () => { d.close(); void app.openDialog(); } }, 'Ouvrir un autre modèle')] : []), h('button.primary', { onclick: () => d.close() }, 'Compris')],
  });
}

/** Demande quoi faire des modifications avant de quitter le modèle. Renvoie vrai si l'on peut continuer. */
export function confirmLeave(save: () => Promise<boolean>): Promise<boolean> {
  return new Promise((resolve) => {
    let result = false;
    const d = modal('Garder vos modifications ?', h('p', null, 'Elles seront perdues si vous quittez ce modèle sans enregistrer une copie.'), {
      footer: [h('button', { onclick: () => d.close() }, 'Annuler'), h('button', { onclick: () => { result = true; d.close(); } }, 'Ne pas enregistrer'), h('button.primary', { onclick: async () => { if (await save()) { result = true; d.close(); } } }, 'Enregistrer une copie…')],
    });
    d.addEventListener('close', () => resolve(result));
  });
}

/** Propose d'installer tout de suite la mise à jour déjà téléchargée. */
export function updateDialog(version: string, install: () => void): void {
  const d = modal('Mise à jour en attente', h('div.stack', null, h('p', null, `La version ${version} est prête. Elle s’installera toute seule quand vous fermerez le logiciel.`), h('p.hint', null, 'Vous pouvez finir votre modèle tranquillement.')), {
    footer: [h('button', { onclick: () => d.close() }, 'Plus tard'), h('button.primary', { onclick: () => { d.close(); install(); } }, 'Installer et redémarrer')],
  });
}

// ───────────── Textures ─────────────

export type Channel = 'image' | 'couleur' | 'alpha';

export function paintTexture(canvas: HTMLCanvasElement, data: Uint8Array, name: string, channel: Channel, maxSize = Infinity): void {
  const img = decodeVtf(data, name, 0, maxSize), px = img.data;
  if (channel !== 'image') for (let i = 0; i < px.length; i += 4) { if (channel === 'alpha') px[i] = px[i + 1] = px[i + 2] = px[i + 3]!; px[i + 3] = 255; }
  canvas.width = img.width; canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(new ImageData(px, img.width, img.height), 0, 0);
}

export function textureDialog(app: AppContext, t: TextureEntry): void {
  if (!t.data || !t.info) return;
  const canvas = h('canvas'), i = t.info;
  const show = (c: Channel): void => { paintTexture(canvas, t.data!, t.path, c); tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset['c'] === c))); };
  const tabs = h('div.segmented', null, ([['couleur', 'Couleur'], ['alpha', 'Canal alpha'], ['image', 'Avec transparence']] as const).map(([c, l]) => h('button', { 'data-c': c, onclick: () => show(c) }, l)));
  modal(t.path.split('/').pop()!, h('div.texture-view', null, h('div.checker', null, canvas),
    h('dl.facts', null, ([['Taille', `${i.width} × ${i.height} px`], ['Format', i.formatName], ['Version VTF', i.version], ['Mipmaps', int(i.mips)], ['Images', int(i.frames)], ['Poids', bytes(t.data.length)], ['Emplacement', t.source]] as const).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))))), {
    wide: true,
    footer: [tabs, h('button', { onclick: () => canvas.toBlob((b) => { void b?.arrayBuffer().then((a) => call('save', `${t.path.split('/').pop()}.png`, new Uint8Array(a))).then((p) => { if (p) app.toast('Texture enregistrée'); }, app.fail); }) }, icon(Download, 16), 'Enregistrer en PNG')],
  });
  show('couleur');
}

/** Recherche d'une texture dans tout le jeu, avec aperçu et application à un matériau. */
export function textureSearchDialog(app: AppContext, query: string, material: number | null, applied: () => void): void {
  const input = h('input', { type: 'search', placeholder: 'Nom de la texture, par exemple : ak47', value: query, 'aria-label': 'Nom de la texture' });
  const list = h('div.list'), canvas = h('canvas'), caption = h('p.hint', null, 'Choisissez une texture pour la voir.');
  let current: { path: string; ref: FileRef } | null = null;
  const names = app.doc?.model.mdl.textures ?? [];
  const target = h('select', { 'aria-label': 'Matériau à habiller' }, names.map((t, i) => h('option', { value: String(i), selected: i === material }, t.name)));
  const apply = h('button.primary', { disabled: true, onclick: async () => {
    if (!current || !app.doc) return;
    try {
      const { data } = await provider.read(current.ref);
      app.doc.edit.setMaterial(Number(target.value), { image: data });
      app.toast(`Texture appliquée à ${names[Number(target.value)]?.name}`);
      d.close(); applied();
    } catch (e) { app.fail(e); }
  } }, 'Utiliser cette texture');
  let ticket = 0;
  const run = async (): Promise<void> => {
    const mine = ++ticket, q = input.value.trim();
    if (q.length < 2) { list.replaceChildren(h('p.empty', null, 'Saisissez au moins deux lettres.')); return; }
    const found = await call('searchTextures', q).catch(() => []);
    if (mine !== ticket) return;
    list.replaceChildren(...found.map((t) => h('button.row', { title: t.origin, onclick: async (e: Event) => {
      const row = e.currentTarget as HTMLElement;
      try {
        const { data } = await provider.read(t.ref);
        paintTexture(canvas, data, t.path, 'couleur', 512);
        list.querySelector('[aria-current]')?.removeAttribute('aria-current');
        row.setAttribute('aria-current', 'true');
        const i = parseVtfInfo(data, t.path);
        caption.textContent = `${i.width} × ${i.height} px, ${i.formatName}`;
        current = t; apply.disabled = names.length === 0;
      } catch (err) { caption.textContent = err instanceof Error ? err.message : 'Lecture impossible.'; apply.disabled = true; }
    } }, h('span.path', null, t.path.replace(/^materials\//, '')))));
    if (!found.length) list.replaceChildren(h('p.empty', null, app.game.connected ? 'Aucune texture ne porte ce nom.' : 'Le jeu n’est pas relié : indiquez son dossier dans les paramètres.'));
    else if (found.length >= 200) list.append(h('p.empty', null, 'Seuls les 200 premiers résultats sont affichés. Précisez la recherche.'));
  };
  input.addEventListener('input', debounce(180, () => void run()));
  const d = modal('Rechercher une texture', h('div.texture-search', null, h('div', null, h('div.search', null, icon(Search, 16), input), list), h('div.preview', null, h('div.checker', null, canvas), caption)), {
    wide: true, footer: names.length ? [h('label.field.inline', null, h('span', null, 'Appliquer à'), target), apply] : [],
  });
  input.focus();
  void run();
}

// ───────────── Ouverture rapide ─────────────

export function quickOpen(app: AppContext, title = 'Ouverture rapide', choose: (ref: FileRef) => void = (ref) => void app.open(ref)): void {
  if (document.querySelector('dialog.quick')) return;
  const input = h('input', { type: 'search', placeholder: 'Nom du modèle : ak47, ct_urban, barrel…', 'aria-label': 'Rechercher un modèle' }), list = h('div.list');
  type Item = { label: string; origin: string; ref: FileRef };
  let items: Item[] = [], shown: Item[] = [], active = 0;
  const d = modal(title, h('div.stack', null, h('div.search', null, icon(Search, 16), input), list), { class: 'quick' });
  const pick = (i: Item | undefined): void => { if (i) { d.close(); choose(i.ref); } };
  const draw = (): void => {
    const q = input.value.trim();
    shown = (q ? items.filter((i) => matches(i.label, q)).sort((a, b) => a.label.length - b.label.length) : items).slice(0, 60);
    active = 0;
    list.replaceChildren(...shown.map((i, n) => h('button.row', { 'aria-current': n === 0 ? 'true' : null, onclick: () => pick(i) }, h('span.path', null, i.label), h('small', null, i.origin))));
    if (!shown.length) list.append(h('p.empty', null, q ? 'Aucun modèle trouvé.' : 'Aucun modèle récent.'));
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); pick(shown[active]); }
    const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!move || !shown.length) return;
    e.preventDefault();
    list.children[active]?.removeAttribute('aria-current');
    active = (active + move + shown.length) % shown.length;
    list.children[active]?.setAttribute('aria-current', 'true');
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  });
  const known = (origin: string, l: { ref: FileRef; name: string }[]): Item[] => l.map((m) => ({ label: m.name, origin, ref: m.ref }));
  items = [...known('Récent', app.settings.recents), ...known('Favori', app.settings.favorites)];
  draw();
  input.focus();
  void app.gameModels().then((g) => { items.push(...g.map((m) => ({ label: m.path.replace(/^models\//, ''), origin: m.origin, ref: m.ref }))); draw(); }, () => {});
}

// ───────────── Aide et première utilisation ─────────────

const FILE_HELP: [string, string, string][] = [
  ['.mdl', 'Le modèle', 'La fiche d’identité : squelette, animations, liste des matériaux. C’est lui que vous ouvrez, mais il ne contient pas la forme 3D.'],
  ['.vvd', 'Les sommets', 'La position de chaque point de la surface. Indispensable.'],
  ['.vtx', 'Les triangles', 'La façon de relier ces points entre eux. Indispensable.'],
  ['.phy', 'Les collisions', 'La forme simplifiée utilisée pour les chocs et les chutes. Facultatif.'],
  ['.vmt', 'Le matériau', 'Un petit texte qui décrit une surface : quelle image utiliser, si elle brille, si elle est transparente.'],
  ['.vtf', 'La texture', 'L’image elle-même, dans le format propre au moteur Source.'],
  ['.vpk', 'L’archive du jeu', 'Un gros paquet où Counter-Strike: Source range ses fichiers. Le logiciel l’ouvre tout seul.'],
];
const SHORTCUTS: [string, string][] = [
  ['Ctrl + O', 'Ouvrir un modèle'], ['Ctrl + P', 'Ouverture rapide par le nom'], ['Espace', 'Lire ou mettre en pause'], ['← →', 'Image précédente ou suivante'],
  ['F', 'Centrer le modèle'], ['R', 'Réinitialiser la caméra'], ['1 à 5', 'Changer de mode d’affichage'], ['B', 'Afficher le squelette'], ['G', 'Afficher la grille'], ['Ctrl + S', 'Enregistrer une image, ou une copie en mode modification'],
  ['Clic', 'Choisir une pièce (Maj : plusieurs)'], ['G, R, S', 'Pièce choisie : déplacer, tourner, redimensionner'], ['Suppr', 'Supprimer la pièce choisie'], ['Échap', 'Désélectionner'], ['E', 'Modifier le modèle'], ['Ctrl + Z', 'Annuler une modification'], ['Ctrl + Y', 'Rétablir'],
];
export const MOUSE_HELP: [string, string][] = [['Clic gauche', 'tourner'], ['Clic droit', 'déplacer'], ['Molette', 'zoomer']];

export function helpDialog(app: AppContext): void {
  const d = modal('Aide', h('div.help', null,
    h('section', null, h('h3', null, 'Se déplacer autour du modèle'), h('dl.keys', null, MOUSE_HELP.map(([k, v]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, v))))),
    h('section', null, h('h3', null, 'À quoi servent ces fichiers ?'), h('p.hint', null, 'Un modèle Source est réparti dans plusieurs fichiers portant le même nom. Gardez-les ensemble dans le même dossier.'),
      h('dl.files', null, FILE_HELP.map(([ext, name, text]) => h('div', null, h('dt', null, h('code', null, ext)), h('dd', null, h('strong', null, name), h('span', null, text)))))),
    h('section', null, h('h3', null, 'Modifier un modèle'), h('p.hint', null, 'Cliquez sur une pièce du modèle : des poignées permettent de la déplacer, de la tourner, de la redimensionner ou de la supprimer. Les outils sont à gauche de la vue. Le bouton « Modifier » permet aussi de changer la taille, de sculpter la surface, de remplacer ou recolorer les textures, de placer un chapeau sur un joueur en réglant ses ancrages, de changer le texte QC à la main et de régler la vitesse des animations. Le résultat s’enregistre toujours dans une copie complète : les fichiers du jeu ne sont jamais touchés.')),
    h('section', null, h('h3', null, 'Raccourcis clavier'), h('dl.keys', null, SHORTCUTS.map(([k, v]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, v))))),
    h('section', null, h('h3', null, 'Discord'), h('p.hint', null, 'Tant que le logiciel est ouvert, votre profil Discord montre que vous développez des skins, avec le nom du modèle ouvert.')),
    h('section', null, h('h3', null, 'Limites connues'), h('ul', null,
      h('li', null, 'Les reflets utilisent un décor de studio neutre : dans le jeu, ils dépendent de la carte.'),
      h('li', null, 'Ajouter de nouvelles pièces, de nouveaux os ou de nouvelles animations demande un logiciel 3D et une recompilation avec studiomdl.'),
      h('li', null, 'Les expressions du visage, la simulation physique et les corrections de pieds (IK) ne sont pas reproduites.')))),
    { wide: true, footer: [h('span.spacer', null, `Version ${app.version}`), h('button', { onclick: () => { d.close(); app.showTutorial(); } }, 'Revoir la visite guidée')] });
}

const STEPS: { target: string; title: string; text: string }[] = [
  { target: '.open-button', title: 'Ouvrez un modèle', text: 'Cliquez ici, ou déposez un fichier .mdl n’importe où dans la fenêtre. Les fichiers associés sont trouvés automatiquement.' },
  { target: '.rail', title: 'Parcourez vos modèles', text: 'Tous les modèles du jeu sont déjà là, prêts à ouvrir. Vous y trouverez aussi vos dossiers, vos favoris et vos fichiers récents.' },
  { target: '.stage', title: 'Tournez autour', text: 'Clic gauche pour tourner, clic droit pour déplacer, molette pour zoomer. La touche F recentre le modèle. Un simple clic sur une pièce permet de la modifier.' },
  { target: '.inspector', title: 'Examinez les détails', text: 'Informations, textures, animations et squelette du modèle ouvert se trouvent dans ce panneau. En haut, « Modifier le modèle » ouvre l’atelier.' },
];

export function tutorial(done: () => void): void {
  document.querySelector('.tour')?.remove();
  let n = 0;
  const ring = h('div.tour-ring'), card = h('div.tour-card', { role: 'dialog', 'aria-label': 'Visite guidée' }), layer = h('div.tour', null, ring, card);
  const end = (): void => { layer.remove(); removeEventListener('resize', draw); removeEventListener('keydown', key, true); done(); };
  const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); end(); } };
  const draw = (): void => {
    const s = STEPS[n]!, r = document.querySelector(s.target)!.getBoundingClientRect(), pad = 4;
    ring.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    card.replaceChildren(h('h2', null, s.title), h('p', null, s.text), h('footer', null, h('span.spacer', null, `${n + 1} sur ${STEPS.length}`),
      n < STEPS.length - 1 && h('button.quiet', { onclick: end }, 'Passer'),
      h('button.primary', { onclick: () => { if (++n >= STEPS.length) end(); else draw(); } }, n < STEPS.length - 1 ? 'Suivant' : 'Commencer')));
    const w = 320, ch = card.offsetHeight || 180;
    let x = r.right + 16, y = r.top;
    if (x + w > innerWidth - 12) x = r.left - w - 16;
    if (r.width > innerWidth * 0.4) { x = r.left + (r.width - w) / 2; y = r.top + (r.height - ch) / 2; }
    else if (r.height < 60) { x = r.left; y = r.bottom + 14; }
    card.style.cssText = `left:${Math.max(12, Math.min(x, innerWidth - w - 12))}px;top:${Math.max(12, Math.min(y, innerHeight - ch - 12))}px`;
    card.querySelector<HTMLElement>('.primary')?.focus();
  };
  document.body.append(layer);
  addEventListener('resize', draw); addEventListener('keydown', key, true);
  draw();
}

// ───────────── Discord ─────────────

export function discordSettings(app: AppContext): { enabled: boolean; showModel: boolean; status: 'logiciel' | 'modele' } {
  // Version publique : aucun réglage, l'activité et le nom du modèle sont toujours affichés.
  if (!__PERSO__) return { enabled: true, showModel: true, status: 'modele' };
  const saved = app.settings.view['discord'] as { enabled?: boolean; hideModel?: boolean; status?: 'logiciel' | 'modele' } | undefined;
  return { enabled: saved?.enabled ?? true, showModel: !saved?.hideModel, status: saved?.status ?? 'logiciel' };
}
const DISCORD_STATE: Record<DiscordState, string> = { off: 'Désactivé.', 'no-id': 'L’activité Discord n’est pas encore configurée dans cette version.', waiting: 'En attente de Discord. Ouvrez l’application Discord sur cet ordinateur.', connected: 'Relié à Discord. L’activité est envoyée.', 'bad-id': 'Discord ne reconnaît pas ce logiciel.' };

function discordSection(app: AppContext): HTMLElement {
  const o = discordSettings(app), state = h('p.hint');
  const save = (): void => { app.saveView({ discord: { enabled: o.enabled, hideModel: !o.showModel, status: o.status } }); app.updateDiscord(); void poll(); };
  let turn = 0;
  const poll = async (): Promise<void> => { const mine = ++turn; for (let i = 0; i < 60 && mine === turn && (i === 0 || state.isConnected); i++) { state.textContent = DISCORD_STATE[await call('discordState').catch(() => 'off' as const)]; await new Promise((r) => setTimeout(r, 1000)); } };
  void poll();
  return h('section.block', null, h('h3', null, 'Discord'),
    toggle('Afficher mon activité sur Discord', o.enabled, (on) => { o.enabled = on; save(); }),
    select('Je suis en train de', [['logiciel', 'Développer le logiciel'], ['modele', 'Modifier un modèle']], o.status, (v) => { o.status = v; save(); }),
    toggle('Montrer aussi le nom du modèle', o.showModel, (on) => { o.showModel = on; save(); }),
    state);
}

// ───────────── Paramètres ─────────────

export function settingsDialog(app: AppContext): void {
  const body = h('div.stack');
  const draw = (): void => {
    const g = app.game;
    body.replaceChildren(
      h('section.block', null, h('h3', null, 'Dossier de Counter-Strike: Source'),
        h('p', null, g.connected ? 'Le jeu est relié. Ses modèles et ses textures sont disponibles.' : 'Le jeu n’est pas relié. Sans lui, beaucoup de modèles s’affichent sans textures.'),
        g.dir && h('p.mono', null, g.dir),
        g.warnings.map((w) => h('p.notice', null, w)),
        h('div.actions', null, h('button', { onclick: async () => { const dir = await call('chooseFolder', 'Dossier de Counter-Strike: Source'); if (dir && await app.connectGame(dir)) draw(); } }, 'Choisir le dossier…'),
          h('button', { onclick: async () => { if (await app.connectGame(null)) draw(); } }, 'Détecter automatiquement'))),
      h('section.block', null, h('h3', null, 'Mes dossiers de modèles'),
        h('p.hint', null, 'Leurs textures sont aussi utilisées pour afficher les modèles, s’ils contiennent un dossier « materials ».'),
        app.settings.folders.map((f) => h('div.line', null, h('span.mono', null, f), h('button.quiet', { onclick: () => { app.save({ folders: app.settings.folders.filter((x) => x !== f) }); app.refreshPanels(); draw(); } }, 'Retirer'))),
        h('div.actions', null, h('button', { onclick: () => void app.addFolder().then(draw) }, 'Ajouter un dossier…'))),
      ...(__PERSO__ ? [discordSection(app)] : []),
      h('section.block', null, h('h3', null, 'Historique'), h('div.line', null, h('span', null, plural(app.settings.recents.length, 'modèle récent', 'modèles récents')),
        h('button.quiet', { disabled: !app.settings.recents.length, onclick: () => { app.save({ recents: [] }); app.refreshPanels(); draw(); } }, 'Effacer l’historique'))));
  };
  draw();
  modal('Paramètres', body);
}
