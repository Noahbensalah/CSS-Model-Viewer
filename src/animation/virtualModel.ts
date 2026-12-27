/**
 * « Modèle virtuel » : fusionne les séquences du modèle et celles des modèles inclus
 * (équivalent de virtualmodel_t dans le moteur). Les os sont mis en correspondance par nom.
 */
import type { AnimSource } from '../core/model.ts';
import type { AnimDesc, Bone, MdlFile, PoseParameter, SequenceDesc } from '../core/mdl.ts';

export const SEQ_LOOPING = 0x1, SEQ_DELTA = 0x4, SEQ_AUTOPLAY = 0x8, SEQ_POST = 0x10, SEQ_CYCLEPOSE = 0x80,
  SEQ_REALTIME = 0x100, SEQ_LOCAL = 0x200, SEQ_HIDDEN = 0x400, SEQ_OVERRIDE = 0x800, SEQ_WORLD = 0x4000;

export interface AnimGroup {
  source: AnimSource;
  /** os local → os du modèle affiché (-1 si absent) */
  toMaster: Int16Array;
  /** os du modèle affiché → os local (-1 si absent) */
  fromMaster: Int16Array;
  /** séquence locale → séquence globale */
  sequenceMap: number[];
  /** paramètre de pose local → global */
  poseMap: number[];
}
export interface VirtualSequence { index: number; desc: SequenceDesc; group: AnimGroup; }

export interface VirtualModel { mdl: MdlFile; bones: Bone[]; groups: AnimGroup[]; sequences: VirtualSequence[]; poseParameters: PoseParameter[]; }

export function buildVirtualModel(sources: AnimSource[]): VirtualModel {
  const main = sources[0]!.mdl, bones = main.bones;
  const byName = new Map(bones.map((b) => [b.name.toLowerCase(), b.index]));
  const sequences: VirtualSequence[] = [], poseParameters: PoseParameter[] = [];
  const seqByName = new Map<string, number>(), poseByName = new Map<string, number>();

  const groups = sources.map((source, g): AnimGroup => {
    const toMaster = Int16Array.from(source.mdl.bones, (b) => (g === 0 ? b.index : (byName.get(b.name.toLowerCase()) ?? -1)));
    const fromMaster = new Int16Array(bones.length).fill(-1);
    toMaster.forEach((m, local) => { if (m >= 0) fromMaster[m] = local; });
    const poseMap = source.mdl.poseParameters.map((p) => {
      const key = p.name.toLowerCase();
      let i = poseByName.get(key);
      if (i === undefined) { i = poseParameters.push(p) - 1; poseByName.set(key, i); }
      return i;
    });
    const group: AnimGroup = { source, toMaster, fromMaster, poseMap, sequenceMap: [] };
    group.sequenceMap = source.mdl.sequences.map((desc) => {
      const key = desc.name.toLowerCase(), existing = seqByName.get(key);
      if (existing !== undefined) {
        // Une séquence « déclarée » vide est remplacée par sa vraie version dans un modèle inclus.
        if (sequences[existing]!.desc.flags & SEQ_OVERRIDE) sequences[existing] = { index: existing, desc, group };
        return existing;
      }
      const index = sequences.length;
      sequences.push({ index, desc, group });
      seqByName.set(key, index);
      return index;
    });
    return group;
  });
  return { mdl: main, bones, groups, sequences, poseParameters };
}

export function sequenceAnims(seq: VirtualSequence): AnimDesc[] {
  return seq.desc.blends.map((i) => seq.group.source.mdl.animations[i]).filter((a): a is AnimDesc => !!a);
}
