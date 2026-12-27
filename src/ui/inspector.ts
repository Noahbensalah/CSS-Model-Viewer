/** Panneau de droite : informations, textures, animations, squelette et affichage. */
import { ChevronRight, Copy, FileJson, FileText, Search, TriangleAlert } from 'lucide';
import { SEQ_DELTA, SEQ_LOOPING } from '../animation/virtualModel.ts';
import { refPath } from '../core/provider.ts';
import type { Background, Lighting, Overlays } from '../render/viewer.ts';
import type { MaterialEntry } from '../textures/materials.ts';
import type { AppContext } from './context.ts';
import { bytes, debounce, dec, h, icon, int, matches, plural, section, select, slider, toggle } from './dom.ts';
import { paintTexture, textureDialog, textureSearchDialog } from './dialogs.ts';
import { call } from './ipc.ts';
import { modelFacts, reportJson, reportText } from './report.ts';

export type InspectorTab = 'infos' | 'textures' | 'animations' | 'squelette' | 'affichage';
const TABS: [InspectorTab, string][] = [['infos', 'Infos'], ['textures', 'Textures'], ['animations', 'Animations'], ['squelette', 'Squelette'], ['affichage', 'Affichage']];
const SHADERS: Record<string, string> = { vertexlitgeneric: 'Surface éclairée', unlitgeneric: 'Surface sans éclairage', unlittwotexture: 'Effet animé', eyes: 'Œil', eyerefract: 'Œil', eyeball: 'Œil', teeth: 'Dents', refract: 'Verre', sprite: 'Effet lumineux' };
export const BACKGROUNDS: [string, Background][] = [
  ['Atelier', { kind: 'degrade', top: '#4a5052', bottom: '#202325' }], ['Nuit', { kind: 'uni', top: '#101213', bottom: '#101213' }], ['Gris moyen', { kind: 'uni', top: '#808080', bottom: '#808080' }],
  ['Clair', { kind: 'degrade', top: '#f1f2ef', bottom: '#c3c7c2' }], ['Dust', { kind: 'degrade', top: '#9db4c0', bottom: '#b99c6b' }], ['Fond vert', { kind: 'uni', top: '#00b140', bottom: '#00b140' }],
];

export class Inspector {
  readonly el = h('aside.inspector');
  tab: InspectorTab = 'infos';
  private readonly body = h('div.panel-body');
  private readonly tabs: HTMLElement;
  private sequenceQuery = ''; private boneQuery = ''; private openMaterial = -1;
  background: Background;

  constructor(private readonly app: AppContext, private readonly setBackground: (b: Background) => void, private readonly overlaysChanged: () => void) {
    this.background = (app.settings.view['background'] as Background | undefined) ?? BACKGROUNDS[0]![1];
    this.tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([id, label]) => h('button', { role: 'tab', 'data-tab': id, onclick: () => this.show(id) }, label)));
    this.tabs.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.stopPropagation();
      const i = (TABS.findIndex((t) => t[0] === this.tab) + d + TABS.length) % TABS.length;
      this.show(TABS[i]![0]); (this.tabs.children[i] as HTMLElement).focus();
    });
    this.el.append(this.tabs, this.body);
  }
  /** Laisse la place à l'atelier de modification. */
  setHidden(on: boolean): void { this.tabs.hidden = this.body.hidden = on; if (!on) this.render(); }

  show(tab: InspectorTab): void { this.tab = tab; this.body.scrollTop = 0; this.render(); }

  render(): void {
    const top = this.body.scrollTop;
    this.tabs.querySelectorAll<HTMLElement>('button').forEach((b) => { const on = b.dataset['tab'] === this.tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    this.body.replaceChildren();
    if (this.tab === 'affichage') this.display();
    else if (!this.app.doc) this.body.append(h('p.empty', null, 'Ouvrez un modèle pour voir ses détails.'));
    else if (this.tab === 'infos') this.infos();
    else if (this.tab === 'textures') this.textures();
    else if (this.tab === 'animations') this.animations();
    else this.skeleton();
    this.body.scrollTop = top;
  }

  // ───────────── Infos ─────────────

  private infos(): void {
    const { app } = this, doc = app.doc!, base = doc.model.mdl.name.split('/').pop()!.replace(/\.mdl$/i, '');
    const save = (ext: string, text: string): void => { void call('save', `${base}.${ext}`, text).then((p) => { if (p) app.toast('Fiche enregistrée'); }, app.fail); };
    this.body.append(
      ...doc.model.diagnostics.map((d) => h('div.notice', { class: d.severity }, icon(TriangleAlert, 16), h('div', null, h('strong', null, d.title), h('p', null, d.detail)))),
      ...modelFacts(app, doc).map((g) => section(g.title, h('dl.facts', null, g.facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))))),
      section('Fichiers associés', h('ul.files', null, doc.model.files.map((f) => h('li', { title: f.path, class: f.status }, h('code', null, f.kind), h('span', null, f.name, f.note && h('small', null, f.note)), h('small', null, f.status === 'ok' ? bytes(f.size) : f.optional && f.status === 'absent' ? 'aucun' : f.status))))),
      section('Exporter la fiche', h('div.actions', null, h('button', { onclick: () => save('txt', reportText(app, doc)) }, icon(FileText, 16), 'Texte'), h('button', { onclick: () => save('json', reportJson(app, doc)) }, icon(FileJson, 16), 'JSON'),
        h('button', { onclick: () => { void call('copyText', refPath(doc.model.ref)); app.toast('Chemin copié'); } }, icon(Copy, 16), 'Copier le chemin'))));
  }

  // ───────────── Textures ─────────────

  private textures(): void {
    const { app } = this, mats = app.doc!.materials;
    if (!mats) { this.body.append(h('p.empty', null, 'Chargement des textures…')); return; }
    const broken = mats.filter((m) => m.status !== 'ok' || m.textures.some((t) => t.param === '$basetexture' && t.texture.status !== 'ok')).length;
    this.body.append(
      broken > 0 && h('div.notice.avertissement', null, icon(TriangleAlert, 16), h('div', null, h('strong', null, plural(broken, 'matériau incomplet', 'matériaux incomplets')),
        h('p', null, app.game.connected ? 'Ils apparaissent en damier violet. Cherchez la texture dans le jeu pour la remplacer.' : 'Reliez Counter-Strike: Source dans les paramètres : les textures s’y trouvent probablement.'))) || '',
      h('div.materials', null, mats.map((m) => this.material(m))),
      h('div.actions', null, h('button', { onclick: () => textureSearchDialog(app, '', null, () => this.render()) }, icon(Search, 16), 'Rechercher une texture…')));
  }

  private material(m: MaterialEntry): HTMLElement {
    const { app } = this, open = this.openMaterial === m.index, bad = m.status !== 'ok' || m.textures.some((t) => t.texture.status !== 'ok');
    const thumb = h('canvas.thumb', { width: 96, height: 96 });
    app.viewer.paintMaterial(m.index, thumb);
    const status = m.status === 'absent' ? 'Matériau introuvable' : m.status === 'invalide' ? 'Matériau illisible' : bad ? 'Texture introuvable' : (SHADERS[m.vmt!.shader.toLowerCase()] ?? m.vmt!.shader);
    const head = h('button.material-head', { 'aria-expanded': String(open), onclick: () => { this.openMaterial = open ? -1 : m.index; this.render(); } }, thumb, h('span', null, h('strong', null, m.name.split('/').pop()!), h('small', { class: bad ? 'bad' : '' }, status)), icon(ChevronRight, 16));
    if (!open) return h('article.material', null, head);
    const search = (name: string): HTMLElement => h('button', { onclick: () => textureSearchDialog(app, name.split('/').pop()!, m.index, () => this.render()) }, icon(Search, 15), 'Chercher dans le jeu');
    return h('article.material', null, head, h('div.material-body', null,
      m.error && h('p.hint', null, m.error),
      m.status === 'absent' && h('p.hint', null, 'Emplacements essayés :', h('br'), m.tried.map((t) => h('code.block', null, t))),
      m.textures.map((t) => {
        if (t.texture.status !== 'ok') return h('div.texture', null, h('span.thumb.none'), h('span', null, h('strong', null, t.role), h('small.bad', null, `${t.texture.path}.vtf : ${t.texture.status}`)), search(t.texture.path));
        const c = h('canvas.thumb');
        try { paintTexture(c, t.texture.data!, t.texture.path, 'couleur', 96); } catch { /* vignette vide */ }
        const i = t.texture.info!;
        return h('button.texture', { title: 'Agrandir', onclick: () => textureDialog(app, t.texture) }, c, h('span', null, h('strong', null, t.role), h('small', null, `${t.texture.path}.vtf`), h('small', null, `${i.width} × ${i.height}, ${i.formatName}`)));
      }),
      m.status !== 'ok' && search(m.name),
      m.vmt && h('details', null, h('summary', null, 'Contenu du fichier VMT'), h('pre', null, m.vmt.text.trim())),
      m.source && h('p.mono', null, m.source)));
  }

  // ───────────── Animations ─────────────

  private animations(): void {
    const { app } = this, { virtual, player } = app.doc!;
    if (!virtual.sequences.length) { this.body.append(h('p.empty', null, 'Ce modèle n’a pas d’animation.')); return; }
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${plural(virtual.sequences.length, 'séquence')}`, value: this.sequenceQuery, 'aria-label': 'Rechercher une séquence' }), list = h('div.list.sequences');
    const draw = (): void => {
      this.sequenceQuery = input.value.trim();
      const current = player.sequence?.index ?? -1;
      list.replaceChildren(
        ...(this.sequenceQuery ? [] : [h('button.row', { 'aria-current': current < 0 ? 'true' : null, onclick: () => app.selectSequence(-1) }, h('span.path', null, 'Pose de référence'), h('small', null, 'sans animation'))]),
        ...virtual.sequences.filter((s) => matches(`${s.desc.name} ${s.desc.activity}`, this.sequenceQuery)).map((s) => {
          const t = player.evaluator.timing(s);
          return h('button.row', { 'data-seq': s.index, 'aria-current': s.index === current ? 'true' : null, title: s.desc.activity, onclick: () => app.selectSequence(s.index) }, h('span.path', null, s.desc.name), h('small', null, t.frames > 1 ? `${dec(t.duration)} s` : 'fixe'));
        }));
      if (!list.children.length) list.append(h('p.empty', null, 'Aucune séquence ne porte ce nom.'));
    };
    input.addEventListener('input', debounce(120, draw));
    draw();
    this.body.append(h('div.search', null, icon(Search, 16), input), list);
    const s = player.sequence;
    if (!s) return;
    const t = player.info, params = [...new Set(s.desc.paramIndex.filter((p, a) => p >= 0 && s.desc.groupSize[a as 0 | 1] > 1).map((p) => s.group.poseMap[p]).concat(s.desc.autoLayers.flatMap((l) => { const o = virtual.sequences[s.group.sequenceMap[l.sequence] ?? -1]; return o ? o.desc.paramIndex.filter((p, a) => p >= 0 && o.desc.groupSize[a as 0 | 1] > 1).map((p) => o.group.poseMap[p]) : []; })))].filter((p): p is number => p !== undefined);
    if (params.length) this.body.append(section('Réglages de la pose', h('p.hint', null, 'Cette séquence mélange plusieurs animations selon ces valeurs, comme le regard ou la direction de marche.'), params.map((i) => {
      const p = virtual.poseParameters[i]!, v = player.evaluator.poseValues;
      return slider(p.name, { min: Math.min(p.start, p.end), max: Math.max(p.start, p.end), step: Math.abs(p.end - p.start) / 200 || 0.01, value: v[i]!, oninput: (x) => { v[i] = x; player.apply(); app.viewer.poseChanged(); } });
    })));
    this.body.append(section('Séquence sélectionnée', h('dl.facts', null, ([
      ['Nom', s.desc.name], ['Usage dans le jeu', s.desc.activity || 'non précisé'], ['Images', int(t.frames)], ['Cadence', `${dec(t.fps)} images/s`], ['Durée', `${dec(t.duration)} s`],
      ['En boucle dans le jeu', s.desc.flags & SEQ_LOOPING ? 'oui' : 'non'], ['Additive', s.desc.flags & SEQ_DELTA ? 'oui, s’ajoute à une autre pose' : 'non'], ['Animations mélangées', int(new Set(s.desc.blends).size)], ['Provenance', s.group.source.label],
    ] as const).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
    s.desc.events.length > 0 && h('div', null, h('h4', null, 'Événements'), h('ul.events', null, s.desc.events.map((e) => h('li', null, h('button.quiet', { title: 'Aller à cet instant', onclick: () => { player.playing = false; player.seekFrame(e.cycle * (t.frames - 1)); app.viewer.poseChanged(); app.viewer.onFrame(); } }, `image ${int(e.cycle * (t.frames - 1))}`), h('span', null, e.name || `n° ${e.event}`, e.options && h('small', null, e.options))))))));
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  // ───────────── Squelette ─────────────

  private overlay(key: keyof Overlays, label: string, hint = ''): HTMLElement {
    const v = this.app.viewer;
    return toggle(label, v.overlays[key], (on) => { v.overlays[key] = on; v.updateHelpers(); this.overlaysChanged(); }, hint);
  }

  private skeleton(): void {
    const { app } = this, { virtual, model } = app.doc!, { bones } = virtual, { mdl, phy } = model;
    this.body.append(section('Montrer sur le modèle', this.overlay('skeleton', 'Squelette'), this.overlay('boneNames', 'Noms des os'),
      (mdl.hitboxSets[0]?.boxes.length ?? 0) > 0 && this.overlay('hitboxes', 'Zones de touche (hitbox)', 'Zones utilisées par le jeu pour savoir où un tir a touché'),
      phy && this.overlay('collision', 'Volumes de collision', 'Forme simplifiée utilisée par la physique'), mdl.attachments.length > 0 && this.overlay('attachments', 'Points d’attache', 'Emplacements où le jeu accroche des effets ou des objets')));
    const input = h('input', { type: 'search', placeholder: `Rechercher parmi ${plural(bones.length, 'os', 'os')}`, value: this.boneQuery, 'aria-label': 'Rechercher un os' }), list = h('div.list.bones');
    const children = bones.map(() => [] as number[]), roots: number[] = [];
    bones.forEach((b) => (b.parent < 0 ? roots : children[b.parent]!).push(b.index));
    const row = (i: number, depth: number): HTMLElement => h('button.row', { style: `--depth:${depth}`, 'aria-current': i === app.viewer.selectedBone ? 'true' : null, onclick: () => app.selectBone(i === app.viewer.selectedBone ? -1 : i) }, h('span.path', null, bones[i]!.name));
    const walk = (i: number, depth: number): HTMLElement[] => [row(i, depth), ...children[i]!.flatMap((c) => walk(c, depth + 1))];
    const draw = (): void => { this.boneQuery = input.value.trim(); list.replaceChildren(...(this.boneQuery ? bones.filter((b) => matches(b.name, this.boneQuery)).map((b) => row(b.index, 0)) : roots.flatMap((r) => walk(r, 0)))); };
    input.addEventListener('input', debounce(120, draw));
    draw();
    this.body.append(h('div.search', null, icon(Search, 16), input), list);
    const b = bones[app.viewer.selectedBone];
    if (b) {
      const m = app.doc!.player.evaluator.boneToModel, o = b.index * 12, v = model.vvd;
      let influenced = 0;
      if (v) for (let i = 0; i < v.count; i++) for (let k = 0; k < 3; k++) if (v.boneWeights[i * 4 + k]! > 0 && v.boneIndices[i * 4 + k] === b.index) { influenced++; break; }
      this.body.append(section('Os sélectionné', h('dl.facts', null, ([
        ['Nom', b.name], ['Numéro', int(b.index)], ['Parent', b.parent < 0 ? 'aucun (racine)' : bones[b.parent]!.name], ['Os rattachés', int(children[b.index]!.length)], ['Sommets influencés', int(influenced)],
        ['Position', [m[o + 3]!, m[o + 7]!, m[o + 11]!].map(dec).join(' ; ')], ['Matière', b.surfaceProp || 'non définie'], ['Calculé par le jeu', b.procType ? 'oui (os d’appoint)' : 'non'],
      ] as const).map(([k, x]) => h('div', null, h('dt', null, k), h('dd', null, x))))));
      list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }
  }

  // ───────────── Affichage ─────────────

  private display(): void {
    const { app } = this, { viewer } = app, doc = app.doc, l = viewer.lighting;
    if (doc) {
      const { mdl, vtx } = doc.model, controls: HTMLElement[] = [];
      const changed = (): void => { viewer.refresh(); app.refreshPanels(); };
      if (mdl.skins.length > 1) controls.push(select('Habillage', mdl.skins.map((s, i) => [i, `${i + 1}. ${mdl.textures[s.find((t, k) => t !== mdl.skins[0]![k]) ?? s[0] ?? 0]?.name.split('/').pop() ?? ''}`]), viewer.skin, (v) => { viewer.skin = v; changed(); }));
      mdl.bodyParts.forEach((b, p) => { if (b.models.length > 1) controls.push(select(b.name, b.models.map((m, i) => [i, m.meshes.length ? m.name.replace(/\.(smd|dmx)$/i, '') || `Variante ${i + 1}` : 'Masqué']), viewer.bodyGroups[p] ?? 0, (v) => { viewer.bodyGroups[p] = v; changed(); })); });
      const lods = vtx?.numLods ?? 1;
      if (lods > 1) controls.push(select('Niveau de détail', Array.from({ length: lods }, (_, i) => [i, i === 0 ? 'Maximal' : i === lods - 1 ? `${i + 1} (le plus simple)` : String(i + 1)]), viewer.lod, (v) => { viewer.lod = v; changed(); }));
      controls.push(toggle('Miroir gauche-droite', viewer.mirror, (on) => viewer.setMirror(on), 'Le jeu retourne la plupart des armes tenues en main pour les afficher à droite'));
      if (controls.length) this.body.append(section('Variantes du modèle', controls));
    }
    const pick = (label: string, key: 'top' | 'bottom'): HTMLElement => h('label.color', null, h('span', null, label), h('input', { type: 'color', value: this.background[key], oninput: (e: Event) => { const b = { ...this.background, [key]: (e.target as HTMLInputElement).value }; b.kind = b.top === b.bottom ? 'uni' : 'degrade'; this.useBackground(b); } }));
    this.body.append(section('Arrière-plan', h('div.swatches', null, BACKGROUNDS.map(([name, b]) => h('button', { title: name, 'aria-label': name, 'aria-pressed': String(JSON.stringify(b) === JSON.stringify(this.background)), style: `background:${css(b)}`, onclick: () => { this.useBackground(b); this.render(); } }))), pick('Haut', 'top'), pick('Bas', 'bottom')));
    const light = (patch: Partial<Lighting>): void => { Object.assign(l, patch); viewer.invalidate(); app.saveView({ lighting: { ...l } }); };
    const deg = (v: number): string => `${Math.round(v)}°`, pct = (max: number) => (v: number): string => `${Math.round((v / max) * 100)} %`;
    this.body.append(section('Éclairage',
      slider('Lumière ambiante', { min: 0, max: 4, step: 0.05, value: l.ambient, format: pct(4), oninput: (v) => light({ ambient: v }) }), slider('Lumière principale', { min: 0, max: 6, step: 0.05, value: l.key, format: pct(6), oninput: (v) => light({ key: v }) }),
      slider('Direction', { min: -180, max: 180, step: 1, value: l.azimuth, format: deg, oninput: (v) => light({ azimuth: v }) }), slider('Hauteur', { min: -90, max: 90, step: 1, value: l.elevation, format: deg, oninput: (v) => light({ elevation: v }) }),
      h('label.color', null, h('span', null, 'Couleur'), h('input', { type: 'color', value: l.color, oninput: (e: Event) => light({ color: (e.target as HTMLInputElement).value }) })), toggle('Suivre la caméra', l.followCamera, (on) => light({ followCamera: on })),
      h('div.actions', null, h('button', { onclick: () => { light({ ambient: 2.2, key: 2.8, azimuth: 35, elevation: 45, color: '#ffffff', followCamera: true }); this.render(); } }, 'Rétablir l’éclairage'))));
    this.body.append(section('Repères', this.overlay('grid', 'Grille au sol'), this.overlay('axes', 'Axes X, Y, Z'), this.overlay('normals', 'Normales des sommets', 'Direction de la surface en chaque point'), toggle('Rotation automatique', viewer.autoRotate, (on) => { viewer.autoRotate = on; viewer.invalidate(); })));
  }
  private useBackground(b: Background): void { this.background = b; this.setBackground(b); this.app.saveView({ background: b }); }
}

export const css = (b: Background): string => (b.kind === 'uni' ? b.top : `linear-gradient(${b.top}, ${b.bottom})`);
