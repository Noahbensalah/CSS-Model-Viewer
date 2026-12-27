/** Assemblage de l'interface et cycle de vie d'un modèle ouvert. */
import { Bone, Box, Camera, CircleHelp, Clock, Copy, Crosshair, Download, FolderOpen, FolderSearch, Folders, Gamepad2, HardHat, Library, Pause, Pencil, Play, Repeat, RotateCcw, Search, Settings2, SkipBack, SkipForward, Star, Store, Upload, type IconNode } from 'lucide';
import { AnimationPlayer } from '../animation/player.ts';
import { PoseEvaluator } from '../animation/pose.ts';
import { buildVirtualModel, SEQ_DELTA } from '../animation/virtualModel.ts';
import { ModelError } from '../core/errors.ts';
import { loadModel, modelStats } from '../core/model.ts';
import { refKey, refName, refPath } from '../core/provider.ts';
import type { GameModel } from '../main/gameFiles.ts';
import type { SavedModel, UpdateState } from '../main/api.ts';
import { Viewer, type Background, type DisplayMode, type Lighting, type Overlays, type ViewName } from '../render/viewer.ts';
import { MaterialLibrary } from '../textures/materials.ts';
import type { AppContext, OpenDocument } from './context.ts';
import { Editor } from './editor.ts';
import { EditSession } from './editSession.ts';
import { confirmLeave, discordSettings, errorDialog, helpDialog, MOUSE_HELP, quickOpen, settingsDialog, tutorial, updateDialog } from './dialogs.ts';
import { h, icon, int, plural } from './dom.ts';
import { css, Inspector } from './inspector.ts';
import { call, provider } from './ipc.ts';
import { GameTest } from './gameTest.ts';
import { exportToStore } from './storeExport.ts';
import { ViewTools } from './viewTools.ts';
import { StoreFile } from './storeFile.ts';
import { LibraryPanel, type LibraryTab } from './library.ts';

const MODES: [DisplayMode, string][] = [['textures', 'Texturé'], ['textures-fil', 'Texturé + fil'], ['uni', 'Sans texture'], ['filaire', 'Filaire'], ['normales', 'Normales']];
const VIEWS: [ViewName, string][] = [['perspective', 'Perspective'], ['face', 'Face'], ['dos', 'Dos'], ['gauche', 'Côté gauche'], ['droite', 'Côté droit'], ['dessus', 'Dessus'], ['dessous', 'Dessous'], ['joueur', 'Vue du joueur (armes v_)']];
const SUGGESTIONS: [string, string][] = [['AK-47', 'models/weapons/w_rif_ak47.mdl'], ['Antiterroriste', 'models/player/ct_urban.mdl'], ['Terroriste', 'models/player/t_leet.mdl'], ['Couteau en main', 'models/weapons/v_knife_t.mdl']];

async function main(): Promise<void> {
  const start = await call('start');
  const canvas = h('canvas.view', { tabIndex: 0, 'aria-label': 'Vue 3D du modèle' }), labels = h('div.bone-labels'), backdrop = h('div.backdrop');
  const home = h('div.home'), loading = h('div.loading', { hidden: true }, h('div.spinner'), h('p')), stats = h('p.stats'), hint = h('p.mouse-hint', null, MOUSE_HELP.map(([k, v]) => h('span', null, h('b', null, k), ` ${v}`)));
  const stage = h('main.stage', null, backdrop, canvas, labels);

  const viewer = new Viewer(canvas, labels);
  const view = start.settings.view;
  Object.assign(viewer.lighting, view['lighting'] as Partial<Lighting> | undefined);
  Object.assign(viewer.overlays, view['overlays'] as Partial<Overlays> | undefined);

  let syncTimeline = (): void => {};
  let gameList: Promise<GameModel[]> | null = null, ticket = 0, toastTimer = 0;
  const toastEl = h('div.toast', { role: 'status', hidden: true });

  const app: AppContext = {
    settings: start.settings, game: start.game, version: start.version, viewer, doc: null, store: null as never,
    async wear(entry) {
      if (!app.doc) { app.toast('Ouvrez d’abord un joueur'); return; }
      if (editor.sculpting) editor.setSculpting(false);
      tools.clear(); editor.openTab('ancrages');
      // La liste affichée peut dater d'avant un enregistrement : on reprend l'objet à jour.
      const fresh = app.store.entries.find((x) => x.name === entry.name && x.model === entry.model && x.category === entry.category) ?? entry;
      if (await editor.anchors.wear(fresh)) { panel.worn = entry.model.toLowerCase(); panel.markWorn(); }
    },
    updateDiscord() {
      const o = discordSettings(app);
      void call('setDiscord', { ...(__PERSO__ ? { status: o.status } : {}), enabled: o.enabled, model: o.showModel && app.doc ? refName(app.doc.model.ref).replace(/\.mdl$/i, '').replace(/_/g, ' ') : '' }).catch(() => {});
    },
    refreshStore() { if (panel.tab === 'store') panel.render(); },
    showStore() { shell.classList.remove('no-library'); panel.show('store'); drawRail(); },
    async open(ref) {
      if (!(await mayLeave())) return;
      const mine = ++ticket;
      loading.querySelector('p')!.textContent = `Ouverture de ${refName(ref)}…`;
      loading.hidden = false;
      try {
        const model = await loadModel(provider, ref);
        if (mine !== ticket) return;
        const virtual = buildVirtualModel(model.animSources), player = new AnimationPlayer(new PoseEvaluator(virtual));
        player.loop = app.doc?.player.loop ?? true; player.speed = app.doc?.player.speed ?? 1;
        // La première séquence donne la pose « normale » de l'objet ; la pose de référence n'est qu'un repère technique.
        const usable = virtual.sequences.filter((s) => !(s.desc.flags & SEQ_DELTA));
        const first = usable.find((s) => s.index === 0 && /idle/i.test(s.desc.name)) ?? usable.find((s) => /idle/i.test(s.desc.activity) || /(^|_)idle/i.test(s.desc.name)) ?? usable[0];
        player.select(first ?? null, true);
        const library = new MaterialLibrary(provider, ref);
        viewer.setModel(model, player);
        app.doc?.edit.dispose();
        editor.setSculpting(false);
        const doc: OpenDocument = { model, virtual, player, library, materials: null, edit: null as never };
        doc.edit = new EditSession(doc, viewer, editChanged);
        app.doc = doc; editChanged();
        document.title = `${refName(ref)} – CSS Model Viewer`;
        const name = ref.kind === 'vpk' ? ref.path.replace(/^models\//, '') : (/[\\/]models[\\/](.+)$/i.exec(ref.path)?.[1] ?? refName(ref)).replace(/\\/g, '/');
        app.save({ recents: [{ ref, name }, ...app.settings.recents.filter((r) => refKey(r.ref) !== refKey(ref))].slice(0, 30) });
        if (panel.tab === 'recents') panel.render();
        refreshAll();
        const materials = await library.loadAll(model.mdl);
        if (mine !== ticket) return;
        doc.materials = materials;
        viewer.setMaterials(materials);
        doc.edit.materialsLoaded(materials);
        refreshAll();
      } catch (e) {
        if (mine === ticket) errorDialog(app, e, true);
      } finally {
        if (mine === ticket) loading.hidden = true;
      }
    },
    async openDialog() { const path = await call('chooseModel'); if (path) await app.open({ kind: 'disk', path }); },
    save(patch) { Object.assign(app.settings, patch); void call('saveSettings', patch).catch(() => app.toast('Les réglages n’ont pas pu être enregistrés')); },
    saveView(patch) { Object.assign(app.settings.view, patch); saveViewSoon(); },
    isFavorite: (ref) => app.settings.favorites.some((f) => refKey(f.ref) === refKey(ref)),
    toggleFavorite(ref) {
      const list = app.settings.favorites, on = app.isFavorite(ref);
      const entry: SavedModel = { ref, name: app.settings.recents.find((r) => refKey(r.ref) === refKey(ref))?.name ?? (ref.kind === 'vpk' ? ref.path.replace(/^models\//, '') : ref.path.replace(/\\/g, '/').split('/').slice(-2).join('/')) };
      app.save({ favorites: on ? list.filter((f) => refKey(f.ref) !== refKey(ref)) : [entry, ...list] });
      app.toast(on ? 'Retiré des favoris' : 'Ajouté aux favoris');
      const top = panel.el.querySelector('.panel-body')?.scrollTop ?? 0;
      if (panel.tab === 'favoris') panel.render();
      else panel.el.querySelectorAll<HTMLElement>('[data-key]').forEach((r) => { if (r.dataset['key'] === refKey(ref)) r.querySelector('.star')?.setAttribute('aria-pressed', String(!on)); });
      panel.el.querySelector('.panel-body')?.scrollTo(0, top);
      drawBar();
    },
    async addFolder() {
      const dir = await call('chooseFolder', 'Ajouter un dossier de modèles');
      if (dir && !app.settings.folders.includes(dir)) { app.save({ folders: [...app.settings.folders, dir] }); app.toast('Dossier ajouté'); if (panel.tab === 'dossiers') panel.render(); }
    },
    async connectGame(dir) {
      try {
        app.game = await call('setGameDir', dir);
        app.settings.gameDir = app.game.dir; gameList = null;
        panel.render(); drawHome();
        app.toast(app.game.connected ? 'Counter-Strike: Source est relié' : 'Le jeu n’a pas pu être lu');
        if (app.doc) void app.open(app.doc.model.ref);
        return true;
      } catch (e) { app.fail(e); return false; }
    },
    gameModels: () => (gameList ??= call('gameModels').catch((e: unknown) => { gameList = null; throw e; })),
    toast(message) { toastEl.textContent = message; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 2600); },
    fail: (e) => errorDialog(app, e),
    selectSequence(index) {
      const d = app.doc;
      if (!d) return;
      d.player.select(index < 0 ? null : d.virtual.sequences[index]!, true);
      viewer.poseChanged(); drawTimeline(); inspector.render(); editor.render();
    },
    selectBone(index) { viewer.selectedBone = index; if (index >= 0 && !viewer.overlays.skeleton) { viewer.overlays.skeleton = true; overlaysChanged(); } viewer.updateHelpers(); inspector.render(); },
    refreshPanels: () => refreshAll(),
    showTutorial: () => tutorial(() => { if (!app.settings.tutorialDone) app.save({ tutorialDone: true }); }),
  };
  app.store = new StoreFile(app);
  let viewTimer = 0;
  const saveViewSoon = (): void => { clearTimeout(viewTimer); viewTimer = window.setTimeout(() => app.save({ view: app.settings.view }), 400); };

  const applyBackground = (b: Background): void => { backdrop.style.background = css(b); stage.classList.toggle('light', luminance(b.top) > 0.55); };
  const overlaysChanged = (): void => { app.saveView({ overlays: { ...viewer.overlays, normals: false, collision: false, hitboxes: false } }); drawBar(); };
  let dirty = false;
  const markDirty = (): void => { const now = (app.doc?.edit.dirty ?? false) || editor.qc.pending; if (now !== dirty) { dirty = now; void call('setDirty', now); } };
  const editChanged = (): void => {
    markDirty();
    editor.changed(); tools.changed(); syncTimeline();
  };
  const mayLeave = async (): Promise<boolean> => !app.doc?.edit.dirty || confirmLeave(() => editor.save());
  const panel = new LibraryPanel(app), inspector = new Inspector(app, applyBackground, overlaysChanged);
  applyBackground(inspector.background);
  const editor = new Editor(app, () => { inspector.setHidden(editor.active); drawBar(); drawEditStart(); tools.changed(); }, canvas);
  const tools: ViewTools = new ViewTools(app, editor, canvas);
  const test = new GameTest(app, editor, () => drawBar());
  editor.onExport = () => void exportToStore(app, editor);
  editor.onPending = markDirty;
  editor.onTest = () => void test.open(); editor.anchors.onMoved = () => test.sync();
  viewer.onAnchor = (i) => { tools.clear(); editor.setSculpting(false); editor.pickAnchor(i); };
  const editStart = h('div.edit-start', null, h('button.primary', { title: 'Taille, sculpture, textures, ancrages et animations (E)', onclick: () => editor.openTab('forme') }, icon(Pencil, 16), 'Modifier le modèle'), h('button', { title: 'Poser un accessoire et régler son ancrage', onclick: () => editor.openTab('ancrages') }, icon(HardHat, 16), 'Poser un chapeau'));
  const drawEditStart = (): void => { editStart.hidden = !app.doc || editor.active; };
  inspector.el.prepend(editStart);
  inspector.el.append(editor.el);

  // ───────────── Barre d'outils de la vue ─────────────

  const bar = h('div.viewbar');
  const tool = (node: IconNode, label: string, onclick: () => void, pressed?: boolean): HTMLElement => h('button.icon', { title: label, 'aria-label': label, 'aria-pressed': pressed === undefined ? null : String(pressed), onclick }, icon(node));
  let currentView: ViewName | '' = 'perspective';
  const setMode = (m: DisplayMode): void => { viewer.mode = m; viewer.refresh(); drawBar(); };
  const setView = (v: ViewName): void => { viewer.setView(v); currentView = v; drawBar(); };
  const toggleOverlay = (k: keyof Overlays): void => { viewer.overlays[k] = !viewer.overlays[k]; viewer.updateHelpers(); overlaysChanged(); inspector.render(); };
  const screenshot = async (): Promise<void> => {
    if (!app.doc) return;
    try {
      const r = canvas.clientWidth / canvas.clientHeight, w = 2560;
      const saved = await call('save', `${refName(app.doc.model.ref).replace(/\.mdl$/i, '')}.png`, await viewer.capture(w, Math.round(w / r), inspector.background));
      if (saved) app.toast('Image enregistrée');
    } catch (e) { app.fail(e); }
  };
  const drawBar = (): void => {
    bar.hidden = !app.doc;
    if (!app.doc) return;
    const ref = app.doc.model.ref, fav = app.isFavorite(ref);
    const views = h('select', { 'aria-label': 'Angle de vue', title: 'Angle de vue' }, VIEWS.map(([v, l]) => h('option', { value: v, selected: v === currentView }, l)));
    views.addEventListener('change', () => setView(views.value as ViewName));
    bar.replaceChildren(
      h('div.segmented', { role: 'group', 'aria-label': 'Mode d’affichage' }, MODES.map(([m, l], i) => h('button', { 'aria-pressed': String(viewer.mode === m), title: `${l} (${i + 1})`, onclick: () => setMode(m) }, l))),
      h('div.group', null, views, h('button', { title: 'Basculer entre perspective et projection plate', 'aria-pressed': String(viewer.orthographic), onclick: () => { viewer.setProjection(!viewer.orthographic); drawBar(); } }, 'Ortho'),
        tool(Crosshair, 'Centrer le modèle (F)', () => viewer.center()), tool(RotateCcw, 'Réinitialiser la caméra (R)', () => { viewer.resetCamera(); currentView = 'perspective'; drawBar(); }),
        tool(Bone, 'Squelette (B)', () => toggleOverlay('skeleton'), viewer.overlays.skeleton)),
      h('div.group.end', null, h('button.edit-button', { title: 'Modifier le modèle (E)', 'aria-pressed': String(editor.active), onclick: () => editor.setActive(!editor.active) }, icon(Pencil, 16), 'Modifier'), h('button.edit-button', { title: test.running ? 'Le jeu est ouvert' : 'Essayer ce modèle dans une partie locale', 'aria-pressed': String(test.running), onclick: () => { if (test.running) app.toast('L’essai est en cours. Fermez le jeu pour en lancer un autre'); else void test.open(); } }, icon(Gamepad2, 16), test.running ? 'Essai en cours' : 'Tester'), tool(Star, fav ? 'Retirer des favoris' : 'Ajouter aux favoris', () => app.toggleFavorite(ref), fav), tool(Copy, 'Copier le chemin du fichier', () => { void call('copyText', refPath(ref)); app.toast('Chemin copié'); }),
        tool(FolderSearch, 'Montrer dans l’Explorateur Windows', () => void call('reveal', ref).catch(app.fail)), tool(Camera, 'Enregistrer une image (Ctrl + S)', () => void screenshot())));
  };

  // ───────────── Lecteur d'animation ─────────────

  const timeline = h('div.timeline', { hidden: true });
  const drawTimeline = (): void => {
    const player = app.doc?.player, frames = player?.info.frames ?? 1;
    timeline.hidden = !player || !app.doc!.virtual.sequences.length;
    if (!player || timeline.hidden) return;
    const range = h('input', { type: 'range', min: 0, max: Math.max(1, frames - 1), step: 'any', 'aria-label': 'Position dans l’animation' }), counter = h('output'), play = h('button.icon.play'), still = frames <= 1;
    const speed = h('select', { 'aria-label': 'Vitesse de lecture', title: 'Vitesse de lecture' }, [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 4].map((v) => h('option', { value: String(v), selected: v === player.speed }, `${String(v).replace('.', ',')} ×`)));
    speed.addEventListener('change', () => { player.speed = Number(speed.value); });
    const moved = (): void => { viewer.poseChanged(); syncTimeline(); };
    let wasPlaying: boolean | null = null;
    syncTimeline = () => {
      if (document.activeElement !== range || player.playing) range.value = String(player.frame);
      range.style.setProperty('--fill', `${frames > 1 ? player.cycle * 100 : 0}%`);
      counter.textContent = `${int(Math.round(player.frame) + 1)} / ${int(frames)}`;
      if (wasPlaying === player.playing) return;
      wasPlaying = player.playing;
      play.replaceChildren(icon(player.playing ? Pause : Play)); play.title = player.playing ? 'Mettre en pause (Espace)' : 'Lire (Espace)'; play.setAttribute('aria-label', play.title);
    };
    play.addEventListener('click', () => { player.toggle(); syncTimeline(); });
    range.addEventListener('input', () => { player.playing = false; player.seekFrame(Number(range.value)); moved(); });
    const loop = tool(Repeat, 'Lecture en boucle', () => { player.loop = !player.loop; loop.setAttribute('aria-pressed', String(player.loop)); }, player.loop);
    const controls = [tool(SkipBack, 'Image précédente (←)', () => { player.step(-1); moved(); }), play, tool(SkipForward, 'Image suivante (→)', () => { player.step(1); moved(); })];
    for (const c of [...controls, range, speed, loop]) (c as HTMLButtonElement).disabled = still;
    timeline.replaceChildren(h('button.sequence-name', { title: 'Choisir une séquence', onclick: () => { if (editor.active) editor.setActive(false); inspector.show('animations'); } }, h('small', null, 'Séquence'), h('span', null, player.sequence?.desc.name ?? 'Pose de référence')), ...controls, range, counter, speed, loop);
    syncTimeline();
  };
  viewer.onFrame = () => syncTimeline();
  viewer.onViewChange = () => drawBar();
  viewer.onViewNamed = (v) => { currentView = v; };
  canvas.addEventListener('pointerdown', () => { canvas.focus(); if (currentView && currentView !== 'perspective') { currentView = 'perspective'; drawBar(); } });

  // ───────────── Accueil ─────────────

  const drawHome = (): void => {
    home.hidden = app.doc !== null;
    hint.hidden = stats.hidden = !home.hidden;
    if (home.hidden) return;
    const row = (m: SavedModel): HTMLElement => h('button.row', { title: refPath(m.ref), onclick: () => void app.open(m.ref) }, icon(Box, 16), h('span.path', null, m.name));
    const samples = h('div.samples');
    if (app.game.connected) void app.gameModels().then((g) => { const known = new Map(g.map((m) => [m.path, m])); samples.replaceChildren(...SUGGESTIONS.flatMap(([label, p]) => { const m = known.get(p); return m ? [h('button', { onclick: () => void app.open(m.ref) }, label)] : []; })); }, () => {});
    home.replaceChildren(h('div.home-inner', null,
      h('h1', null, 'Quel modèle voulez-vous examiner ?'),
      h('div.drop', null, icon(Upload, 28), h('p', null, 'Déposez un fichier .mdl ici'), h('button.primary.big', { onclick: () => void app.openDialog() }, icon(FolderOpen), 'Ouvrir un modèle'), h('small', null, 'Les fichiers associés (VVD, VTX, textures) sont retrouvés automatiquement.')),
      app.game.connected
        ? h('section', null, h('h2', null, 'Ou commencez par un modèle du jeu'), samples)
        : h('section', null, h('h2', null, 'Counter-Strike: Source n’est pas relié'), h('p', null, 'Indiquez son dossier pour parcourir ses modèles et afficher leurs textures.'), h('div.samples', null, h('button', { onclick: async () => { const d = await call('chooseFolder', 'Dossier de Counter-Strike: Source'); if (d) await app.connectGame(d); } }, 'Choisir le dossier du jeu…'))),
      app.settings.recents.length > 0 && h('section', null, h('h2', null, 'Reprendre'), h('div.list', null, app.settings.recents.slice(0, 5).map(row)))));
  };

  // ───────────── Structure générale ─────────────

  const railButtons: [LibraryTab, IconNode, string][] = [['jeu', Library, 'Jeu'], ['dossiers', Folders, 'Dossiers'], ['store', Store, 'Store'], ['favoris', Star, 'Favoris'], ['recents', Clock, 'Récents']];
  const rail = h('nav.rail', { 'aria-label': 'Bibliothèque' });
  const showTab = (t: LibraryTab): void => {
    const collapsed = !shell.classList.contains('no-library') && panel.tab === t && panel.el.childElementCount > 0;
    shell.classList.toggle('no-library', collapsed);
    if (!collapsed) panel.show(t);
    drawRail();
  };
  const drawRail = (): void => {
    const hidden = shell.classList.contains('no-library');
    rail.replaceChildren(...railButtons.map(([t, i, l]) => h('button', { 'aria-pressed': String(!hidden && panel.tab === t), onclick: () => showTab(t) }, icon(i, 20), h('span', null, l))), h('div.spacer'),
      h('button', { onclick: () => helpDialog(app) }, icon(CircleHelp, 20), h('span', null, 'Aide')), h('button', { onclick: () => settingsDialog(app) }, icon(Settings2, 20), h('span', null, 'Réglages')));
  };
  const splitter = (name: string, property: string, panelEl: () => HTMLElement, sign: 1 | -1, min: number, max: number): HTMLElement => {
    const s = h('div.splitter', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': name, tabIndex: 0 });
    const set = (w: number): void => { const v = Math.round(Math.max(min, Math.min(max, w))); shell.style.setProperty(property, `${v}px`); app.saveView({ [property]: v }); };
    s.addEventListener('pointerdown', (e) => {
      const x = e.clientX, w = panelEl().offsetWidth;
      s.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent): void => set(w + (m.clientX - x) * sign);
      s.addEventListener('pointermove', move);
      s.addEventListener('lostpointercapture', () => s.removeEventListener('pointermove', move), { once: true });
    });
    s.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (d) { e.stopPropagation(); set(panelEl().offsetWidth + d * sign); } });
    return s;
  };
  new ResizeObserver(() => viewer.setTopInset(bar.offsetHeight + 10 > 20 ? bar.offsetHeight + 10 : 0)).observe(bar);
  stage.append(bar, tools.tools, tools.bar, home, h('div.stage-foot', null, stats, hint), loading);
  const updateButton = h('button.update-button', { hidden: true }, icon(Download, 15), h('span'));
  const shell = h('div.shell', null,
    h('header.titlebar', null, h('button.brand', { title: 'Accueil', onclick: () => void closeModel() }, h('img', { src: 'icon.png', alt: '', width: 20, height: 20 }), 'CSS Model Viewer'),
      h('button.primary.open-button', { title: 'Ouvrir un modèle (Ctrl + O)', onclick: () => void app.openDialog() }, icon(FolderOpen, 16), 'Ouvrir un modèle'),
      h('button.quick-button', { onclick: () => quickOpen(app) }, icon(Search, 15), h('span', null, 'Ouverture rapide'), h('kbd', null, 'Ctrl P')), updateButton),
    rail, panel.el, splitter('Largeur de la bibliothèque', '--library', () => panel.el, 1, 200, 520), h('div.center', null, stage, timeline), splitter('Largeur du panneau de détails', '--inspector', () => inspector.el, -1, 280, 640), inspector.el);
  for (const p of ['--library', '--inspector']) if (typeof view[p] === 'number') shell.style.setProperty(p, `${view[p]}px`);
  document.getElementById('app')!.append(shell, toastEl);

  const closeModel = async (): Promise<void> => {
    if (!(await mayLeave())) return;
    ticket++; loading.hidden = true; app.doc?.edit.dispose(); viewer.clear(); app.doc = null; editor.setActive(false); editChanged(); document.title = 'CSS Model Viewer'; refreshAll(); };
  // ───────────── Mise à jour ─────────────

  const installUpdate = async (): Promise<void> => {
    await closeModel();
    // Modèle toujours ouvert : l'utilisateur a préféré continuer.
    if (!app.doc) await call('installUpdate').catch(app.fail);
  };
  const showUpdate = (u: UpdateState): void => {
    updateButton.hidden = u.step === 'none'; updateButton.disabled = u.step !== 'ready';
    updateButton.querySelector('span')!.textContent = u.step === 'ready' ? 'Mise à jour en attente' : 'Téléchargement de la mise à jour…';
    updateButton.title = u.step === 'ready' ? `La version ${u.version} s’installera à la fermeture du logiciel` : `Version ${u.version}`;
    updateButton.onclick = () => updateDialog(u.version, () => void installUpdate());
  };
  if (!__PERSO__) { window.bridge.onUpdate(showUpdate); void call('updateState').then(showUpdate, () => {}); }

  let shown: unknown = undefined;
  const refreshAll = (): void => {
    if (shown !== app.doc) { shown = app.doc; app.updateDiscord(); }
    drawHome(); drawBar(); drawEditStart(); inspector.render(); editor.render(); tools.changed(); panel.highlight();
    if (app.doc) { const s = modelStats(app.doc.model, viewer.lod, viewer.bodyGroups); stats.textContent = `${plural(s.triangles, 'triangle')}, ${plural(s.vertices, 'sommet')}, ${plural(app.doc.model.mdl.bones.length, 'os', 'os')}`; }
    drawTimeline();
  };

  // ───────────── Glisser-déposer ─────────────

  let depth = 0;
  const dragging = (on: boolean): void => { document.body.classList.toggle('dragging', on); };
  addEventListener('dragenter', (e) => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) { depth++; dragging(true); } });
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; dragging(false); } });
  addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; dragging(false);
    const paths = [...(e.dataTransfer?.files ?? [])].map((f) => window.bridge.pathForFile(f)).filter(Boolean);
    const path = paths.find((p) => /\.mdl$/i.test(p)) ?? paths[0];
    if (path) void openPath(path);
  });
  const openPath = async (path: string): Promise<void> => {
    if (/\.mdl$/i.test(path)) return app.open({ kind: 'disk', path });
    // Un fichier associé suffit pour retrouver le modèle qui porte le même nom.
    if (/\.(vvd|vtx|phy|ani)$/i.test(path)) return app.open({ kind: 'disk', path: path.replace(/(\.(dx80|dx90|sw))?\.(vvd|vtx|phy|ani)$/i, '.mdl') });
    errorDialog(app, /\.(vtf|vmt)$/i.test(path)
      ? new ModelError('Ceci est une texture', `${refName({ kind: 'disk', path })} décrit l’apparence d’un modèle, mais n’est pas un modèle.`, 'Ouvrez plutôt le fichier .mdl qui l’utilise.')
      : new ModelError('Type de fichier non reconnu', `${refName({ kind: 'disk', path })} n’est pas un modèle Source.`, 'Déposez un fichier portant l’extension .mdl.'), true);
  };
  window.bridge.onOpenFile((p) => void openPath(p));

  // ───────────── Clavier ─────────────

  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open], .tour')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && !e.altKey && e.shiftKey && k === 'z') { e.preventDefault(); app.doc?.edit.redo(); return; }
    if (e.ctrlKey && !e.altKey && !e.shiftKey) {
      if ((k === 'z' || k === 'y') && (e.target as HTMLElement).matches('textarea, input[type=search]')) return;
      const action = ({ o: () => void app.openDialog(), p: () => quickOpen(app), s: () => void (editor.active || app.doc?.edit.dirty ? editor.save() : screenshot()), z: () => app.doc?.edit.undo(), y: () => app.doc?.edit.redo() } as Record<string, () => void>)[k];
      if (action) { e.preventDefault(); action(); }
      return;
    }
    const t = e.target as HTMLElement, typing = t.matches('input:not([type=checkbox]):not([type=color]), select, textarea');
    if (typing || e.altKey || e.metaKey || !app.doc) return;
    if (tools.key(k)) { e.preventDefault(); return; }
    const player = app.doc.player, mode = MODES[e.code.startsWith('Digit') ? Number(e.code.slice(5)) - 1 : -1];
    if (mode) setMode(mode[0]);
    else if (k === ' ' && !t.matches('button, summary, input')) { player.toggle(); syncTimeline(); }
    else if (k === 'arrowleft' || k === 'arrowright') { player.step(k === 'arrowleft' ? -1 : 1); viewer.poseChanged(); syncTimeline(); }
    else if (k === 'f') viewer.center();
    else if (k === 'r') { viewer.resetCamera(); currentView = 'perspective'; drawBar(); }
    else if (k === 'e') editor.setActive(!editor.active);
    else if (k === 'b') toggleOverlay('skeleton');
    else if (k === 'g') toggleOverlay('grid');
    else return;
    e.preventDefault();
  });

  addEventListener('unhandledrejection', (e) => { console.error(e.reason); app.fail(e.reason); });

  panel.show('jeu');
  drawRail(); refreshAll();
  if (start.game.warnings.length) app.toast(`Jeu relié avec des avertissements : ${start.game.warnings[0]}`);
  if (start.openFile) await openPath(start.openFile);
  else if (!app.settings.tutorialDone) app.showTutorial();
}

function luminance(hex: string): number { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

main().catch((e: unknown) => {
  document.body.replaceChildren(h('div.fatal', null, h('h1', null, 'Le logiciel n’a pas pu démarrer'), h('p', null, e instanceof Error ? e.message : String(e)), h('p', null, 'Mettez à jour le pilote de votre carte graphique, puis relancez le logiciel.')));
});
