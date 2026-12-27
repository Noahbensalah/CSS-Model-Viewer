/** « Tester dans le jeu » : prépare les fichiers, lance une partie locale et la tient à jour. */
import { Gamepad2 } from 'lucide';
import { invert, multiply, storeOffsets } from '../editing/attachments.ts';
import { buildCopy } from '../editing/export.ts';
import { liveScript, mapScript, placement, testKind, weaponOf, type HatPlacement, type TestPlan } from '../editing/gameTest.ts';
import { INITIAL } from '../editing/state.ts';
import type { HatInfo } from './anchors.ts';
import type { AppContext, OpenDocument } from './context.ts';
import { modal } from './dialogs.ts';
import { h, icon, select, toggle } from './dom.ts';
import type { Editor } from './editor.ts';
import { call, provider } from './ipc.ts';

interface Running { doc: OpenDocument; plan: TestPlan; hat: HatInfo | null; anchors: Map<string, { bone: number; local: number[] }>; stamp: number; last: string; }

export class GameTest {
  private session: Running | null = null; private timer = 0; private warned = false;
  constructor(private readonly app: AppContext, private readonly editor: Editor, private readonly changed: () => void) {
    window.bridge.onTestEnd(() => { this.session = null; this.changed(); app.toast('Essai terminé, fichiers temporaires effacés'); });
  }
  get running(): boolean { return this.session !== null; }

  private hatPlan(doc: OpenDocument, method: HatPlacement['method'], hat: HatInfo, loaded: Running['anchors'] | null): HatPlacement | null {
    const a = doc.edit.attachments[hat.anchor];
    if (!a) return null;
    // En cours d'essai, le jeu garde l'ancrage chargé au départ : son déplacement est reporté sur l'accessoire.
    const start = loaded?.get(a.name);
    if (loaded && (!start || start.bone !== a.bone)) return null;
    const local = start ? multiply(multiply(invert(start.local), a.local), hat.offset) : hat.offset;
    return { model: hat.path, anchor: a.name, method, ...(method === 'store' ? storeOffsets(local) : placement(local)) };
  }

  /** Envoie au jeu la nouvelle place de l'accessoire, s'il est ouvert. */
  sync(): void {
    clearTimeout(this.timer);
    if (!this.session) return;
    this.timer = window.setTimeout(() => {
      const s = this.session, hat = this.editor.anchors.hat;
      if (!s?.plan.hat || !hat || this.app.doc !== s.doc || hat.path !== s.hat?.path) return;
      const next = this.hatPlan(s.doc, s.plan.hat.method, hat, s.anchors);
      if (!next) { if (!this.warned) { this.warned = true; this.app.toast('Ce nouvel ancrage sera visible au prochain essai'); } return; }
      const key = JSON.stringify(next);
      if (key === s.last) return;
      s.last = key; s.plan = { ...s.plan, hat: next };
      void call('updateTest', liveScript(s.plan, ++s.stamp)).catch(() => {});
    }, 250);
  }

  async open(): Promise<void> {
    const { app } = this, doc = app.doc;
    if (!doc) return;
    if (!doc.materials) { app.toast('Attendez la fin du chargement des textures'); return; }
    if (!app.game.connected) { app.toast('Reliez d’abord le jeu dans les réglages'); return; }
    let maps: string[];
    try { maps = await call('gameMaps'); } catch (e) { app.fail(e); return; }
    if (!maps.length) { app.toast('Aucune carte trouvée dans le jeu'); return; }
    const saved = app.settings.view['test'] as { map?: string; method?: HatPlacement['method']; windowed?: boolean } | undefined;
    let map = maps.includes(saved?.map ?? '') ? saved!.map! : maps.includes('de_dust2') ? 'de_dust2' : maps[0]!, method: HatPlacement['method'] = 'store', windowed = saved?.windowed ?? true;
    const { mdl } = doc.model, name = mdl.name.toLowerCase().replace(/\\/g, '/'), kind = testKind(name, mdl.bones.map((b) => b.name)), hat = this.editor.anchors.hat, usable = hat && doc.edit.attachments[hat.anchor] ? hat : null;
    const what = kind === 'joueur' ? 'Vous jouerez avec ce personnage, et un exemplaire sera posé devant vous.' : kind === 'arme' ? 'L’arme vous sera donnée au début de la partie.' : 'L’objet sera posé devant vous.';
    const note = h('p.hint'), explain = (): void => { note.textContent = method === 'store' ? 'Même méthode que hats.sp : pour vérifier les valeurs « position » et « angles » avant de les mettre sur le serveur.' : 'Le chapeau est collé au point d’attache, comme dans l’aperçu.'; };
    explain();
    const go = h('button.primary', { onclick: async () => {
      go.disabled = true; go.lastChild!.textContent = 'Préparation…';
      try {
        const copy = await doc.edit.build('essai', true), files = [...copy.files];
        if (usable) for (const f of (await buildCopy(provider, usable.model, usable.materials, INITIAL, null, 'essai', true)).files) if (!files.some((x) => x.path === f.path)) files.push(f);
        const plan: TestPlan = { kind, model: copy.mdlPath, weapon: weaponOf(name), hat: usable && this.hatPlan(doc, method, usable, null) }, stamp = Math.floor(Date.now() / 1000) % 1e9;
        await call('startTest', { files, map, windowed, script: mapScript(plan), live: liveScript(plan, stamp) });
        app.saveView({ test: { map, method, windowed } });
        this.warned = false;
        this.session = { doc, plan, hat: usable, anchors: new Map(doc.edit.attachments.map((a) => [a.name, { bone: a.bone, local: [...a.local] }])), stamp, last: JSON.stringify(plan.hat) };
        d.close(); this.changed();
        app.toast(usable ? 'Le jeu démarre. Déplacez le chapeau ici : il bouge aussi dans le jeu' : 'Le jeu démarre');
      } catch (e) { go.disabled = false; go.lastChild!.textContent = 'Lancer l’essai'; app.fail(e); }
    } }, icon(Gamepad2, 16), h('span', null, 'Lancer l’essai'));
    const d = modal('Tester dans le jeu', h('div.stack', null, h('p', null, what),
      usable ? h('p', null, h('strong', null, usable.name), ` sera accroché à l’ancrage « ${doc.edit.attachments[usable.anchor]!.name} ».`) : kind === 'joueur' && h('p.hint', null, 'Pour essayer un chapeau, ajoutez-le d’abord dans l’onglet Ancrages.'),
      select('Carte', maps.map((m) => [m, m]), map, (v) => { map = v; }),
      usable && h('div.stack.tight', null, select<HatPlacement['method']>('Placement', [['store', 'Comme le plugin Store'], ['ancrage', 'Sur l’ancrage']], method, (v) => { method = v; explain(); }), note),
      toggle('Dans une fenêtre', windowed, (on) => { windowed = on; }, 'Pratique pour garder ce logiciel à côté'),
      h('p.hint', null, 'Partie locale, sans serveur ni autre joueur. Les fichiers d’essai sont effacés quand vous quittez le jeu.')), { footer: [h('button', { onclick: () => d.close() }, 'Annuler'), go] });
  }
}
