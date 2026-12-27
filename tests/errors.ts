/** Messages d'erreur sur des fichiers cassés. Usage : node dist-tests/errors.mjs <dossier> */
import { GameFiles } from '../src/main/gameFiles.ts';
import { loadModel } from '../src/core/model.ts';
import { ModelError } from '../src/core/errors.ts';
import { MaterialLibrary } from '../src/textures/materials.ts';
const f = new GameFiles();
for (const x of ['manque/afro', 'tronque/afro', 'texte', 'cs16', 'vvdcoupe/afro', 'absent', 'plat/afro']) {
  const ref = { kind: 'disk' as const, path: `${process.argv[2]}/${x}.mdl` };
  try { const m = await loadModel(f, ref); const mats = await new MaterialLibrary(f, ref).loadAll(m.mdl); console.log(x, 'OK', m.mdl.name, mats.map((k) => `${k.name}:${k.status}`)); }
  catch (e) { console.log(x, '→', e instanceof ModelError ? `${e.title} | ${e.message} | ${e.hint}` : `NON GÉRÉ ${(e as Error).stack}`); }
}
