/** « Exporter vers items.txt » : copie du modèle prête pour le serveur, et configuration du Store mise à jour. */
import { FileText, FolderOpen, Store } from 'lucide';
import { refPath } from '../core/provider.ts';
import { triple } from '../editing/attachments.ts';
import { buildCopy } from '../editing/export.ts';
import { testKind } from '../editing/gameTest.ts';
import type { StoreEntry } from '../editing/itemsFile.ts';
import { INITIAL } from '../editing/state.ts';
import type { AppContext } from './context.ts';
import { modal } from './dialogs.ts';
import { h, icon, plural, select, toggle } from './dom.ts';
import type { Editor } from './editor.ts';
import { call, provider } from './ipc.ts';

const norm = (p: string): string => p.toLowerCase().replace(/\\/g, '/');
const titleOf = (file: string): string => { const t = file.replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** scooby_doo → scooby_doo2 → scooby_doo3 : un nouveau nom oblige les joueurs à télécharger la nouvelle version. */
export const nextName = (base: string): string => { const m = /^(.*?)(\d*)$/.exec(base)!; return `${m[1]}${m[2] ? Number(m[2]) + 1 : 2}`; };

export async function exportToStore(app: AppContext, editor: Editor): Promise<void> {
  const doc = app.doc, { store } = app;
  if (!doc) return;
  if (!doc.materials) { app.toast('Attendez la fin du chargement des textures'); return; }
  try { if (store.path) await store.reload(); } catch { store.forget(); }
  try { if (!store.entries.length && !(await store.choose())) return; } catch (e) { app.fail(e); return; }

  const { mdl } = doc.model, path = norm(refPath(doc.model.ref)), internal = `models/${norm(mdl.name).replace(/^models\//, '')}`;
  const entry = store.entries.find((e) => e.model && path.endsWith(`/${norm(e.model)}`)) ?? store.entries.find((e) => norm(e.model) === internal) ?? null;
  const kind = entry ? (entry.type === 'hat' ? 'hat' : 'playerskin') : testKind(internal, mdl.bones.map((b) => b.name)) === 'joueur' ? 'playerskin' : 'hat';
  // Un chapeau déplacé sans choix fait : l'ancrage du joueur est corrigé, items.txt reste valable pour les autres.
  const corrected = kind === 'playerskin' && editor.anchors.settle(), loose = kind === 'playerskin' ? editor.anchors.looseHat() : null;
  if (!doc.edit.dirty && entry && !loose) { app.toast('Rien à exporter : ce modèle n’a pas été modifié'); return; }

  const base = internal.split('/').pop()!.replace(/\.mdl$/, '').replace(/[^a-z0-9_-]/g, '_');
  let folder = typeof app.settings.view['exportDir'] === 'string' ? app.settings.view['exportDir'] : '', updateFile = true, addHat = loose !== null, team = '3';
  const name = h('input.text', { value: nextName(base), maxLength: 40, spellcheck: false, 'aria-label': 'Nom du fichier' }), title = h('input.text', { value: titleOf(base), maxLength: 60, 'aria-label': 'Nom dans le Store' }), price = h('input.text', { type: 'number', min: 0, value: '350', 'aria-label': 'Prix' });
  const where = h('p.mono'), problem = h('p.bad', { role: 'alert' }), go = h('button.primary', { onclick: () => void run() }, icon(Store, 16), h('span', null, 'Exporter'));
  const check = (): void => {
    problem.textContent = !/^[a-z0-9_-]+$/.test(name.value) ? 'Le nom du fichier : lettres minuscules sans accent, chiffres, - et _.' : name.value === base ? 'Prenez un autre nom : les joueurs qui ont déjà ce fichier ne téléchargeraient pas la nouvelle version.' : !entry && (!title.value.trim() || /["{}]/.test(title.value)) ? 'Donnez un nom pour le Store, sans guillemets.' : '';
    where.textContent = folder || 'Aucun dossier choisi'; go.disabled = !folder || problem.textContent !== '';
  };
  name.addEventListener('input', () => { const at = name.selectionStart; name.value = name.value.toLowerCase().replace(/ /g, '_'); name.setSelectionRange(at, at); check(); });
  title.addEventListener('input', check);

  const run = async (): Promise<void> => {
    go.disabled = true; go.lastChild!.textContent = 'Export…';
    try {
      const { files, mdlPath } = await doc.edit.build(name.value, false), out = [...files];
      store.begin();
      if (entry) store.replaceModel(entry, mdlPath);
      else store.add(kind, title.value.trim(), kind === 'hat'
        ? [['model', mdlPath], ['position', '0 0 0'], ['angles', '0 0 0'], ['type', 'hat'], ['slot', '0'], ['price', price.value || '0'], ['unique_id', `uid_hat_${name.value}`]]
        : [['model', mdlPath], ['team', team], ['type', 'playerskin'], ['preview', '1'], ['price', price.value || '0'], ['unique_id', `uid_model_${name.value}`]]);
      if (loose && addHat) {
        const file = loose.path.split('/').pop()!.replace(/\.mdl$/i, '');
        store.add('hat', titleOf(file), [['model', loose.path], ['position', triple(loose.position, 2)], ['angles', triple(loose.angles, 2)], ['attachment', loose.attachment], ['type', 'hat'], ['slot', '0'], ['price', price.value || '0'], ['unique_id', `uid_hat_${file.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`]]);
        for (const f of (await buildCopy(provider, loose.model, loose.materials, INITIAL, null, 'copie', true)).files) if (!out.some((x) => x.path === f.path)) out.push(f);
      }
      out.push({ path: 'addons/sourcemod/configs/store/items.txt', data: store.result() });
      const dir = await call('writeCopy', { folder }, name.value, out);
      let updated = false;
      if (updateFile) { await store.commit(); updated = true; }
      app.saveView({ exportDir: folder });
      doc.edit.markSaved();
      const copy = `${dir}\\${mdlPath.replace(/\//g, '\\')}`;
      if (updated) store.remember(mdlPath, copy);
      d.close(); app.refreshStore();
      done(dir, updated);
      // On continue sur la version exportée : le prochain export partira d'elle.
      if (app.doc === doc) await app.open({ kind: 'disk', path: copy });
    } catch (e) { go.lastChild!.textContent = 'Exporter'; check(); app.fail(e); }
  };
  const done = (dir: string, updated: boolean): void => {
    const m = modal('Export terminé', h('div.stack', null, h('p', null, 'Le dossier contient tout ce qu’il faut envoyer sur le serveur :'), h('p.mono', null, dir),
      h('ol.steps', null, h('li', null, 'Copiez «\u00a0models\u00a0», «\u00a0materials\u00a0» et «\u00a0addons\u00a0» dans le dossier «\u00a0cstrike\u00a0» du serveur.'), h('li', null, 'Copiez aussi «\u00a0models\u00a0» et «\u00a0materials\u00a0» sur votre FastDL, si vous en avez un.'), h('li', null, 'Changez de carte.')),
      updated && h('p.hint', null, `${store.name} est à jour sur cet ordinateur. Votre fichier d’origine est gardé dans ${store.name}.bak.`)), {
      footer: [h('button', { onclick: () => void call('reveal', { kind: 'disk', path: `${dir}\\addons` }).catch(app.fail) }, icon(FolderOpen, 16), 'Montrer les fichiers'), h('button.primary', { onclick: () => m.close() }, 'OK')],
    });
  };
  const describe = (e: StoreEntry): HTMLElement => h('p', null, 'L’objet ', h('strong', null, `« ${e.name} »`.replace('« ', '«\u00a0').replace(' »', '\u00a0»')), ' utilisera le modèle modifié. Son prix, son identifiant et les achats ne changent pas.');
  const d = modal('Exporter vers items.txt', h('div.stack', null,
    entry ? describe(entry) : h('p', null, `Ce modèle n’est pas encore dans ${store.name}. Il sera ajouté comme nouveau ${kind === 'hat' ? 'chapeau' : 'joueur'}.`),
    corrected && h('p.hint', null, 'L’ancrage du joueur a été corrigé pour garder le chapeau où vous l’avez posé.'),
    !entry && h('label.stack.tight', null, h('strong', null, 'Nom dans le Store'), title),
    !entry && kind === 'playerskin' && select('Équipe', [['3', 'Antiterroristes'], ['2', 'Terroristes'], ['4', 'Les deux']], team, (v) => { team = v; }),
    (!entry || loose) && h('label.stack.tight', null, h('strong', null, 'Prix'), price),
    loose && toggle(`Ajouter aussi le chapeau «\u00a0${loose.path.split('/').pop()!.replace(/\.mdl$/i, '')}\u00a0»`, addHat, (on) => { addHat = on; }),
    h('label.stack.tight', null, h('strong', null, 'Nouveau nom du fichier'), name), problem,
    h('div.stack.tight', null, h('strong', null, 'Dossier'), h('div.line', null, where, h('button', { onclick: async () => { const p = await call('chooseFolder', 'Où créer le dossier pour le serveur ?'); if (p) { folder = p; check(); } } }, 'Choisir…'))),
    toggle(`Mettre à jour ${store.name} sur cet ordinateur`, updateFile, (on) => { updateFile = on; }, 'Une sauvegarde .bak est créée'),
    h('p.hint', null, icon(FileText, 14), ` ${plural(store.entries.length, 'objet')} dans ${store.name}`)), { footer: [h('button', { onclick: () => d.close() }, 'Annuler'), go] });
  check(); name.select();
}
