/**
 * Lecture de l'en-tête et des tables d'un fichier .mdl (StudioMDL, « IDST »).
 * Décalages issus de public/studio.h (Source SDK 2013).
 */
import { BinaryReader, type Quat, type Vec3 } from './binary.ts';
import { ModelError } from './errors.ts';

export const MIN_VERSION = 44;
export const MAX_VERSION = 49;

export interface Bone {
  index: number; name: string; parent: number;
  pos: Vec3; quat: Quat; rot: Vec3; posScale: Vec3; rotScale: Vec3;
  poseToBone: number[]; alignment: Quat;
  flags: number; procType: number; procOffset: number;
  physicsBone: number; surfaceProp: string;
}
export interface MdlTexture { name: string; }
export interface MdlMesh {
  material: number; numVertices: number; vertexOffset: number; numFlexes: number;
  /** 1 = globe oculaire ; `materialParam` désigne alors l'œil. */
  materialType: number; materialParam: number; center: Vec3;
}
export interface Eyeball { bone: number; origin: Vec3; radius: number; up: Vec3; forward: Vec3; irisScale: number; }
export interface MdlSubModel { name: string; numVertices: number; vertexStart: number; tangentStart: number; meshes: MdlMesh[]; eyeballs: Eyeball[]; }
export interface BodyPart { name: string; base: number; models: MdlSubModel[]; }
export interface Hitbox { bone: number; group: number; min: Vec3; max: Vec3; name: string; }
export interface HitboxSet { name: string; boxes: Hitbox[]; }
export interface Attachment { name: string; bone: number; local: number[]; }
export interface PoseParameter { name: string; start: number; end: number; loop: number; }

export interface AnimDesc {
  offset: number; name: string; fps: number; flags: number; numFrames: number;
  animBlock: number; animIndex: number; sectionIndex: number; sectionFrames: number;
  numLocalHierarchy: number; disabled: boolean;
}
export interface AutoLayer { sequence: number; pose: number; flags: number; start: number; peak: number; tail: number; end: number; }
export interface SeqEvent { cycle: number; event: number; name: string; options: string; }
export interface SequenceDesc {
  name: string; activity: string; flags: number; events: SeqEvent[];
  groupSize: [number, number]; blends: number[];
  paramIndex: [number, number]; paramStart: [number, number]; paramEnd: [number, number];
  cyclePoseIndex: number; fadeIn: number; fadeOut: number;
  weights: number[]; poseKeys: number[] | null; autoLayers: AutoLayer[]; numIkRules: number; numIkLocks: number;
}

export interface MdlFile {
  reader: BinaryReader;
  version: number; checksum: number; name: string; length: number;
  eyePosition: Vec3; hullMin: Vec3; hullMax: Vec3; viewMin: Vec3; viewMax: Vec3;
  flags: number; mass: number; contents: number; surfaceProp: string; keyValues: string;
  bones: Bone[]; hitboxSets: HitboxSet[]; attachments: Attachment[];
  animations: AnimDesc[]; sequences: SequenceDesc[]; poseParameters: PoseParameter[];
  textures: MdlTexture[]; textureDirs: string[]; skins: number[][];
  bodyParts: BodyPart[]; includeModels: string[];
  animBlockName: string; animBlocks: { start: number; end: number }[];
  numFlexControllers: number; numFlexDescs: number; numIkChains: number; numBoneControllers: number;
}

export const HDR_STATIC_PROP = 0x10;

const gamePath = (s: string): string => s.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '');

function range<T>(n: number, f: (i: number) => T): T[] {
  return Array.from({ length: n }, (_, i) => f(i));
}

export function parseMdl(bytes: Uint8Array, label: string): MdlFile {
  const r = new BinaryReader(bytes, label);
  if (r.length < 8 || r.cstr(0, 4) !== 'IDST') {
    const magic = r.length >= 4 ? r.cstr(0, 4) : '';
    if (magic === 'IDSQ' || magic === 'IDPO') {
      throw new ModelError('Modèle d’un autre moteur', `${label} est un modèle d’un ancien moteur (GoldSrc ou Quake), pas du moteur Source.`, 'Choisissez un modèle provenant de Counter-Strike: Source.');
    }
    throw new ModelError('Ce fichier n’est pas un modèle Source', `${label} porte l’extension .mdl mais son contenu n’est pas un modèle 3D du moteur Source.`, 'Vérifiez que le fichier a été téléchargé correctement.');
  }
  const version = r.i32(4);
  if (version < MIN_VERSION || version > MAX_VERSION) {
    const from = version === 10 ? 'Counter-Strike 1.6 / Half-Life (GoldSrc)' : version > MAX_VERSION ? 'un jeu plus récent que Counter-Strike: Source' : 'une version préliminaire du moteur Source';
    throw new ModelError('Version de modèle incompatible', `${label} utilise la version ${version} du format MDL, qui correspond à ${from}.`, `Ce logiciel lit les versions ${MIN_VERSION} à ${MAX_VERSION}, utilisées par Counter-Strike: Source.`);
  }
  r.need(0, 408);
  const pair = (o: number): [number, number] => [r.i32(o), r.i32(o + 4)];
  const list = <T>(o: number, stride: number, f: (at: number, i: number) => T): T[] => {
    const [n, at] = pair(o);
    r.table(at, n, stride);
    return range(n, (i) => f(at + i * stride, i));
  };

  const bones = list(156, 216, (o, index): Bone => ({
    index, name: r.cstr(o + r.i32(o)), parent: r.i32(o + 4),
    pos: r.vec3(o + 32), quat: r.quat(o + 44), rot: r.vec3(o + 60),
    posScale: r.vec3(o + 72), rotScale: r.vec3(o + 84),
    poseToBone: r.floats(o + 96, 12), alignment: r.quat(o + 144),
    flags: r.i32(o + 160), procType: r.i32(o + 164),
    procOffset: r.i32(o + 168) ? o + r.i32(o + 168) : 0,
    physicsBone: r.i32(o + 172), surfaceProp: r.i32(o + 176) ? r.cstr(o + r.i32(o + 176)) : '',
  }));
  for (const b of bones) {
    if (b.parent >= b.index) throw new ModelError('Squelette invalide', `L’os « ${b.name} » de ${label} est rattaché à un os placé après lui.`, 'Le fichier est probablement endommagé.');
  }

  const hitboxSets = list(172, 12, (o): HitboxSet => {
    const at = o + r.i32(o + 8), n = r.i32(o + 4);
    r.table(at, n, 68);
    return {
      name: r.cstr(o + r.i32(o)),
      boxes: range(n, (i) => {
        const h = at + i * 68, nameAt = r.i32(h + 32);
        return { bone: r.i32(h), group: r.i32(h + 4), min: r.vec3(h + 8), max: r.vec3(h + 20), name: nameAt ? r.cstr(h + nameAt) : '' };
      }),
    };
  });

  const animations = list(180, 100, (o): AnimDesc => ({
    offset: o, name: r.cstr(o + r.i32(o + 4)), fps: r.f32(o + 8), flags: r.i32(o + 12), numFrames: r.i32(o + 16),
    animBlock: r.i32(o + 52), animIndex: r.i32(o + 56), numLocalHierarchy: r.i32(o + 72),
    sectionIndex: r.i32(o + 80), sectionFrames: r.i32(o + 84),
    // Les sections de la version 45 sont incompatibles : le moteur les désactive aussi.
    disabled: version < 46 && r.i32(o + 84) !== 0,
  }));

  const sequences = list(188, 212, (o): SequenceDesc => {
    const groupSize = pair(o + 68);
    const nBlends = Math.max(1, groupSize[0]) * Math.max(1, groupSize[1]);
    const blendAt = o + r.i32(o + 60), weightAt = o + r.i32(o + 156), keyAt = r.i32(o + 160);
    r.table(blendAt, nBlends, 2);
    const evAt = o + r.i32(o + 28), layerAt = o + r.i32(o + 152);
    return {
      name: r.cstr(o + r.i32(o + 4)), activity: r.cstr(o + r.i32(o + 8)), flags: r.i32(o + 12),
      events: range(r.table(evAt, r.i32(o + 24), 80), (i) => {
        const e = evAt + i * 80, n = r.i32(e + 76);
        return { cycle: r.f32(e), event: r.i32(e + 4), options: r.cstr(e + 12, 64), name: n ? r.cstr(e + n) : '' };
      }),
      groupSize, blends: range(nBlends, (i) => r.i16(blendAt + i * 2)),
      paramIndex: pair(o + 76),
      paramStart: r.floats(o + 84, 2) as [number, number], paramEnd: r.floats(o + 92, 2) as [number, number],
      fadeIn: r.f32(o + 104), fadeOut: r.f32(o + 108),
      autoLayers: range(r.table(layerAt, r.i32(o + 148), 24), (i) => {
        const l = layerAt + i * 24;
        return { sequence: r.i16(l), pose: r.i16(l + 2), flags: r.i32(l + 4), start: r.f32(l + 8), peak: r.f32(l + 12), tail: r.f32(l + 16), end: r.f32(l + 20) };
      }),
      weights: bones.length ? r.floats(weightAt, bones.length) : [],
      poseKeys: keyAt ? r.floats(o + keyAt, groupSize[0] + groupSize[1]) : null,
      cyclePoseIndex: r.i32(o + 180), numIkRules: r.i32(o + 144), numIkLocks: r.i32(o + 164),
    };
  });

  const textures = list(204, 64, (o): MdlTexture => ({ name: gamePath(r.cstr(o + r.i32(o))) }));
  const textureDirs = list(212, 4, (o) => gamePath(r.cstr(r.i32(o))));

  const numRef = r.i32(220), numFam = r.i32(224), skinAt = r.i32(228);
  r.table(skinAt, numRef * numFam, 2);
  const skins = range(numFam, (f) => range(numRef, (i) => r.i16(skinAt + (f * numRef + i) * 2)));

  const bodyParts = list(232, 16, (o): BodyPart => {
    const n = r.i32(o + 4), at = o + r.i32(o + 12);
    r.table(at, n, 148);
    return {
      name: r.cstr(o + r.i32(o)), base: r.i32(o + 8),
      models: range(n, (i) => {
        const m = at + i * 148, meshAt = m + r.i32(m + 76), nm = r.i32(m + 72);
        r.table(meshAt, nm, 116);
        return {
          name: r.cstr(m, 64), numVertices: r.i32(m + 80), vertexStart: r.i32(m + 84) / 48, tangentStart: r.i32(m + 88) / 16,
          eyeballs: range(r.table(m + r.i32(m + 104), r.i32(m + 100), 172), (k) => {
            const e = m + r.i32(m + 104) + k * 172;
            return { bone: r.i32(e + 4), origin: r.vec3(e + 8), radius: r.f32(e + 24), up: r.vec3(e + 28), forward: r.vec3(e + 40), irisScale: r.f32(e + 60) };
          }),
          meshes: range(nm, (k) => {
            const h = meshAt + k * 116;
            return { material: r.i32(h), numVertices: r.i32(h + 8), vertexOffset: r.i32(h + 12), numFlexes: r.i32(h + 16), materialType: r.i32(h + 24), materialParam: r.i32(h + 28), center: r.vec3(h + 36) };
          }),
        };
      }),
    };
  });

  const attachments = list(240, 92, (o): Attachment => ({ name: r.cstr(o + r.i32(o)), bone: r.i32(o + 8), local: r.floats(o + 12, 12) }));
  const poseParameters = list(300, 20, (o): PoseParameter => ({ name: r.cstr(o + r.i32(o)), start: r.f32(o + 8), end: r.f32(o + 12), loop: r.f32(o + 16) }));
  const includeModels = list(336, 8, (o) => gamePath(r.cstr(o + r.i32(o + 4))));
  const [numBlocks, blockAt] = pair(352);
  r.table(blockAt, numBlocks, 8);
  const kvSize = r.i32(316);

  return {
    reader: r, version, checksum: r.i32(8) >>> 0, name: gamePath(r.cstr(12, 64)), length: r.i32(76),
    eyePosition: r.vec3(80), hullMin: r.vec3(104), hullMax: r.vec3(116), viewMin: r.vec3(128), viewMax: r.vec3(140),
    flags: r.i32(152), mass: r.f32(328), contents: r.i32(332),
    surfaceProp: r.i32(308) ? r.cstr(r.i32(308)) : '',
    keyValues: kvSize > 0 ? r.cstr(r.i32(312), kvSize) : '',
    bones, hitboxSets, attachments, animations, sequences, poseParameters, textures, textureDirs, skins, bodyParts, includeModels,
    animBlockName: numBlocks > 0 ? gamePath(r.cstr(r.i32(348))) : '',
    animBlocks: range(numBlocks, (i) => ({ start: r.i32(blockAt + i * 8), end: r.i32(blockAt + i * 8 + 4) })),
    numBoneControllers: r.i32(164), numFlexDescs: r.i32(260), numFlexControllers: r.i32(268), numIkChains: r.i32(284),
  };
}
