/** Fiche d'informations du modèle, partagée par le panneau et l'export. */
import { HDR_STATIC_PROP } from '../core/mdl.ts';
import { modelStats } from '../core/model.ts';
import { refPath } from '../core/provider.ts';
import type { AppContext, OpenDocument } from './context.ts';
import { dec, int } from './dom.ts';

export type Fact = [label: string, value: string];
export interface FactGroup { title: string; facts: Fact[]; }

const CM_PER_UNIT = 2.54;
const cm = (u: number): string => { const v = u * CM_PER_UNIT; return v >= 100 ? `${dec(v / 100)} m` : `${dec(v)} cm`; };

export function modelFacts(app: AppContext, doc: OpenDocument): FactGroup[] {
  const { mdl, vtx, vvd, phy, ref } = doc.model, { viewer } = app;
  const s = modelStats(doc.model, viewer.lod, viewer.bodyGroups), [x, y, z] = viewer.dimensions();
  const textures = new Set(doc.materials?.flatMap((m) => m.textures.map((t) => t.texture.path)) ?? []);
  const missing = doc.materials ? doc.materials.filter((m) => m.status !== 'ok').length + new Set(doc.materials.flatMap((m) => m.textures.filter((t) => t.texture.status !== 'ok').map((t) => t.texture.path))).size : 0;
  return [
    { title: 'Modèle', facts: [
      ['Nom interne', mdl.name], ['Emplacement', refPath(ref)],
      ['Type', !vvd ? 'Animations seules' : mdl.flags & HDR_STATIC_PROP ? 'Décor statique' : mdl.sequences.length > 1 || doc.virtual.sequences.length > 1 ? 'Modèle animé' : 'Objet'],
    ] },
    { title: 'Géométrie affichée', facts: [
      ['Triangles', int(s.triangles)], ['Sommets', int(s.vertices)], ['Meshes', int(s.meshes)],
      ['Niveaux de détail', int(vtx?.numLods ?? 0)], ['Parties interchangeables', int(mdl.bodyParts.filter((b) => b.models.length > 1).length)],
    ] },
    { title: 'Contenu', facts: [
      ['Matériaux', int(mdl.textures.length)], ['Textures', doc.materials ? `${int(textures.size)}${missing ? ` (${int(missing)} introuvable${missing > 1 ? 's' : ''})` : ''}` : 'chargement…'],
      ['Habillages (skins)', int(mdl.skins.length)], ['Os', int(mdl.bones.length)], ['Séquences d’animation', int(doc.virtual.sequences.length)],
      ['Zones de touche (hitbox)', int(mdl.hitboxSets[0]?.boxes.length ?? 0)], ['Points d’attache', int(mdl.attachments.length)],
    ] },
    { title: 'Dimensions', facts: [
      ['Longueur (X)', `${dec(x)} unités, ${cm(x)}`], ['Largeur (Y)', `${dec(y)} unités, ${cm(y)}`], ['Hauteur (Z)', `${dec(z)} unités, ${cm(z)}`],
    ] },
    { title: 'Physique', facts: [
      ['Masse', phy?.totalMass || mdl.mass ? `${dec(phy?.totalMass || mdl.mass)} kg` : 'non définie'], ['Matière', mdl.surfaceProp || 'non définie'],
      ['Volumes de collision', int(phy?.solids.length ?? 0)], ['Articulations', int(phy?.numConstraints ?? 0)],
    ] },
    { title: 'Format technique', facts: [
      ['Version MDL', String(mdl.version)], ['Version VVD', vvd ? String(vvd.version) : '–'], ['Version VTX', vtx ? String(vtx.version) : '–'],
      ['Somme de contrôle', mdl.checksum.toString(16).toUpperCase().padStart(8, '0')], ['Drapeaux', `0x${(mdl.flags >>> 0).toString(16).toUpperCase()}`],
      ['Animations internes', int(mdl.animations.length)], ['Paramètres de pose', int(doc.virtual.poseParameters.length)],
      ['Contrôleurs du visage', int(mdl.numFlexControllers)], ['Chaînes IK', int(mdl.numIkChains)],
    ] },
  ];
}

export function reportText(app: AppContext, doc: OpenDocument): string {
  const lines = [`Fiche du modèle ${doc.model.mdl.name}`, `Générée par CSS Model Viewer ${app.version}`, ''];
  const add = (title: string, rows: string[]): void => { if (rows.length) lines.push(title.toUpperCase(), ...rows.map((r) => `  ${r}`), ''); };
  for (const g of modelFacts(app, doc)) add(g.title, g.facts.map(([k, v]) => `${k} : ${v}`));
  add('Fichiers', doc.model.files.map((f) => `${f.kind}  ${f.name}  ${f.status === 'ok' ? `${int(f.size)} octets` : f.status}`));
  add('Matériaux', (doc.materials ?? []).map((m) => `${m.name}  [${m.vmt?.shader ?? m.status}]  ${m.textures.map((t) => `${t.role} = ${t.texture.path}${t.texture.status === 'ok' ? '' : ` (${t.texture.status})`}`).join(', ')}`));
  add('Séquences', doc.virtual.sequences.map((s) => { const t = doc.player.evaluator.timing(s); return `${s.desc.name}  ${t.frames} images à ${dec(t.fps)} i/s  ${s.desc.activity}`; }));
  add('Os', doc.virtual.bones.map((b) => `${b.index}  ${b.name}  (parent : ${b.parent < 0 ? 'aucun' : doc.virtual.bones[b.parent]!.name})`));
  add('Remarques', doc.model.diagnostics.map((d) => `${d.title} : ${d.detail}`));
  return lines.join('\r\n');
}

export function reportJson(app: AppContext, doc: OpenDocument): string {
  const { mdl, files, diagnostics, ref } = doc.model;
  return JSON.stringify({
    nom: mdl.name, emplacement: refPath(ref), versionMdl: mdl.version, sommeDeControle: mdl.checksum,
    geometrie: modelStats(doc.model, app.viewer.lod, app.viewer.bodyGroups), dimensions: app.viewer.dimensions(),
    fichiers: files.map(({ kind, name, path, size, status }) => ({ type: kind, nom: name, chemin: path, taille: size, etat: status })),
    materiaux: (doc.materials ?? []).map((m) => ({ nom: m.name, shader: m.vmt?.shader ?? null, etat: m.status, textures: m.textures.map((t) => ({ parametre: t.param, chemin: t.texture.path, etat: t.texture.status, largeur: t.texture.info?.width, hauteur: t.texture.info?.height, format: t.texture.info?.formatName })) })),
    os: mdl.bones.map((b) => ({ nom: b.name, parent: b.parent, position: b.pos })),
    sequences: doc.virtual.sequences.map((s) => ({ nom: s.desc.name, activite: s.desc.activity, ...doc.player.evaluator.timing(s) })),
    pointsAttache: mdl.attachments.map((a) => ({ nom: a.name, os: mdl.bones[a.bone]?.name })), remarques: diagnostics,
  }, null, 2);
}
