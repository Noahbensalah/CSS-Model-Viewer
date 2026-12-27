/** Calcul de la pose du squelette : mélange des animations, calques et os procéduraux. */
import type { MdlFile } from '../core/mdl.ts';
import { concat, invertRigid, matToQuat, quatAlign, quatBlend, quatMul, quatNormalize, quatPosToMat, quatScale, quatSlerp } from '../core/math.ts';
import { forEachTrack } from './decoder.ts';
import { SEQ_CYCLEPOSE, SEQ_AUTOPLAY, SEQ_DELTA, SEQ_LOCAL, SEQ_LOOPING, SEQ_POST, SEQ_REALTIME, sequenceAnims, type VirtualModel, type VirtualSequence } from './virtualModel.ts';

const AL_SPLINE = 0x40, AL_XFADE = 0x80, AL_NOBLEND = 0x200, AL_LOCAL = 0x1000, AL_POSE = 0x4000;
const PROC_AXISINTERP = 1, PROC_QUATINTERP = 2;

class Pose {
  readonly pos: Float64Array; readonly quat: Float64Array;
  constructor(n: number) { this.pos = new Float64Array(n * 3); this.quat = new Float64Array(n * 4); }
}

export class PoseEvaluator {
  /** Matrices 3x4 os → modèle, une par os. */
  readonly boneToModel: Float64Array;
  /** Valeurs des paramètres de pose, dans leurs unités d'origine (degrés, vitesse…). */
  readonly poseValues: Float64Array;
  private readonly count: number;

  constructor(readonly model: VirtualModel) {
    this.count = model.bones.length;
    this.boneToModel = new Float64Array(this.count * 12);
    this.poseValues = Float64Array.from(model.poseParameters, (p) => (/^move_x$/i.test(p.name) ? p.end : p.start <= 0 && p.end >= 0 ? 0 : p.start));
    this.evaluate(null, 0, 0);
  }

  /** Durée d'une séquence en secondes, pondérée par le mélange courant. */
  timing(seq: VirtualSequence): { frames: number; fps: number; duration: number } {
    const anims = sequenceAnims(seq);
    if (!anims.length) return { frames: 1, fps: 30, duration: 0 };
    let cps = 0, frames = 0, fps = 0;
    for (const [index, w] of this.blendWeights(seq)) {
      const a = seq.group.source.mdl.animations[index];
      if (!a) continue;
      if (a.numFrames > 1) cps += (w * a.fps) / (a.numFrames - 1);
      if (a.numFrames > frames) { frames = a.numFrames; fps = a.fps; }
    }
    return { frames: Math.max(1, frames), fps: fps || 30, duration: cps > 0 ? 1 / cps : 0 };
  }

  private autoplayCache: VirtualSequence[] | null = null;
  private get autoplay(): VirtualSequence[] { return (this.autoplayCache ??= this.model.sequences.filter((x) => x.desc.flags & SEQ_AUTOPLAY)); }

  /** Calcule `boneToModel`. Une séquence nulle donne la pose de référence. */
  evaluate(seq: VirtualSequence | null, cycle: number, time: number): void {
    const pose = this.bindPose();
    if (seq) {
      this.accumulate(pose, seq, cycle, 1, time, 0);
      // CalcAutoplaySequences : couches toujours actives. Beaucoup de personnages ajoutés s'en servent (« proportions ») pour adapter le squelette du jeu.
      for (const auto of this.autoplay) {
        if (auto === seq) continue;
        const { duration } = this.timing(auto);
        this.accumulate(pose, auto, duration > 0 ? (time / duration) % 1 : 0, 1, time, 0);
      }
    }
    this.toModelSpace(pose);
  }

  private bindPose(): Pose {
    const p = new Pose(this.count);
    for (const b of this.model.bones) { p.pos.set(b.pos, b.index * 3); p.quat.set(b.quat, b.index * 4); }
    return p;
  }

  private localParameter(seq: VirtualSequence, axis: 0 | 1): [index: number, blend: number] {
    const d = seq.desc, size = d.groupSize[axis], global = seq.group.poseMap[d.paramIndex[axis]];
    if (size <= 1 || global === undefined) return [0, 0];
    const p = this.model.poseParameters[global]!;
    let value = this.poseValues[global]!;
    if (p.loop) {
      const wrap = (p.start + p.end) / 2 + p.loop / 2, shift = p.loop - wrap;
      value -= p.loop * Math.floor((value + shift) / p.loop);
    }
    if (d.poseKeys) {
      const key = (i: number): number => d.poseKeys![axis * d.groupSize[0] + i] ?? 0;
      // Les clés peuvent être croissantes ou décroissantes.
      let i = 0;
      const rising = key(size - 1) >= key(0);
      while (i < size - 2 && (rising ? value > key(i + 1) : value < key(i + 1))) i++;
      const span = key(i + 1) - key(i);
      return [i, span ? Math.max(0, Math.min(1, (value - key(i)) / span)) : 0];
    }
    const span = d.paramEnd[axis] - d.paramStart[axis];
    const s = (span ? Math.max(0, Math.min(1, (value - d.paramStart[axis]) / span)) : 0) * (size - 1);
    const i = Math.min(size - 2, Math.floor(s));
    return [i, s - i];
  }

  /** Animations à mélanger et leurs poids (interpolation bilinéaire sur la grille). */
  private blendWeights(seq: VirtualSequence): [anim: number, weight: number][] {
    const [i0, s0] = this.localParameter(seq, 0), [i1, s1] = this.localParameter(seq, 1);
    const { groupSize: [w, h], blends } = seq.desc;
    const at = (x: number, y: number): number => blends[Math.min(y, h - 1) * w + Math.min(x, w - 1)]!;
    return ([[at(i0, i1), (1 - s0) * (1 - s1)], [at(i0 + 1, i1), s0 * (1 - s1)], [at(i0, i1 + 1), (1 - s0) * s1], [at(i0 + 1, i1 + 1), s0 * s1]] as [number, number][]).filter((e) => e[1] > 0.001);
  }

  private single(seq: VirtualSequence, cycle: number, time: number): Pose {
    const f = seq.desc.flags;
    if (f & SEQ_REALTIME) { const { duration } = this.timing(seq); cycle = duration ? (time / duration) % 1 : 0; }
    else if (f & SEQ_CYCLEPOSE) {
      const g = seq.group.poseMap[seq.desc.cyclePoseIndex], p = g === undefined ? undefined : this.model.poseParameters[g];
      cycle = p && p.end !== p.start ? (this.poseValues[g!]! - p.start) / (p.end - p.start) : 0;
    }
    if (cycle < 0 || cycle > 1) cycle = f & SEQ_LOOPING ? cycle - Math.floor(cycle) : Math.max(0, Math.min(1, cycle));
    let result: Pose | null = null, total = 0;
    for (const [anim, weight] of this.blendWeights(seq)) {
      const p = this.animation(seq, anim, cycle);
      total += weight;
      if (!result) { result = p; continue; }
      const t = weight / total;
      for (let i = 0; i < this.count; i++) {
        quatBlend(result.quat, i * 4, p.quat, i * 4, t, result.quat, i * 4);
        for (let k = i * 3; k < i * 3 + 3; k++) result.pos[k] = result.pos[k]! * (1 - t) + p.pos[k]! * t;
      }
    }
    return result ?? this.bindPose();
  }

  private animation(seq: VirtualSequence, index: number, cycle: number): Pose {
    const { group, desc } = seq, mdl = group.source.mdl, anim = mdl.animations[index];
    const out = this.bindPose();
    if (!anim) return out;
    const delta = (anim.flags & SEQ_DELTA) !== 0;
    for (let i = 0; i < this.count; i++) {
      const j = group.fromMaster[i]!;
      if (j < 0 || !(desc.weights[j]! > 0)) continue;
      if (delta) { out.pos.fill(0, i * 3, i * 3 + 3); out.quat.set([0, 0, 0, 1], i * 4); }
      else { out.pos.set(mdl.bones[j]!.pos, i * 3); out.quat.set(mdl.bones[j]!.quat, i * 4); }
    }
    forEachTrack(mdl, group.source.ani, anim, cycle, (bone, pos, quat) => {
      const i = group.toMaster[bone]!;
      if (i < 0 || !(desc.weights[bone]! > 0)) return;
      out.pos.set(pos, i * 3);
      out.quat.set(quat, i * 4);
    });
    return out;
  }

  private accumulate(target: Pose, seq: VirtualSequence, cycle: number, weight: number, time: number, depth: number): void {
    if (depth > 8 || weight <= 0) return;
    const layer = this.single(seq, cycle, time);
    if (seq.desc.flags & SEQ_LOCAL) this.layers(layer, seq, cycle, 1, time, depth, true);
    this.combine(target, layer, seq, Math.min(1, weight));
    this.layers(target, seq, cycle, weight, time, depth, false);
  }

  private layers(target: Pose, seq: VirtualSequence, cycle: number, weight: number, time: number, depth: number, local: boolean): void {
    for (const l of seq.desc.autoLayers) {
      if (((l.flags & AL_LOCAL) !== 0) !== local) continue;
      const index = seq.group.sequenceMap[l.sequence], other = index === undefined ? undefined : this.model.sequences[index];
      if (!other) continue;
      let layerCycle = cycle, layerWeight = weight;
      if (l.start !== l.end) {
        const byPose = !local && (l.flags & AL_POSE) !== 0;
        const x = byPose ? (this.poseValues[other.group.poseMap[l.pose] ?? -1] ?? 0) : cycle;
        if (x < l.start || x >= l.end) continue;
        let s = 1;
        if (x < l.peak && l.start !== l.peak) s = (x - l.start) / (l.peak - l.start);
        else if (x > l.tail && l.end !== l.tail) s = (l.end - x) / (l.end - l.tail);
        if (l.flags & AL_SPLINE) s = 3 * s * s - 2 * s * s * s;
        if (l.flags & AL_XFADE && x > l.tail) layerWeight = (s * weight) / (1 - weight + s * weight);
        else layerWeight = l.flags & AL_NOBLEND ? s : weight * s;
        if (!byPose) layerCycle = (cycle - l.start) / (l.end - l.start);
      }
      this.accumulate(target, other, layerCycle, layerWeight, time, depth + 1);
    }
  }

  /** SlerpBones : applique une couche (absolue ou additive) avec le poids de chaque os. */
  private combine(a: Pose, b: Pose, seq: VirtualSequence, s: number): void {
    const { flags, weights } = seq.desc, { fromMaster } = seq.group;
    for (let i = 0; i < this.count; i++) {
      const j = fromMaster[i]!, w = j >= 0 ? s * weights[j]! : 0;
      if (w <= 0) continue;
      const q = i * 4, p = i * 3;
      if (flags & SEQ_DELTA) {
        const cur = a.quat.subarray(q, q + 4), add = quatScale(b.quat.subarray(q, q + 4), w);
        a.quat.set(flags & SEQ_POST ? quatMul(cur, add) : quatMul(add, cur), q);
        quatNormalize(a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k]! += b.pos[p + k]! * w;
      } else {
        quatSlerp(a.quat, q, b.quat, q, Math.min(1, w), a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k] = a.pos[p + k]! * (1 - w) + b.pos[p + k]! * w;
      }
    }
  }

  private toModelSpace(pose: Pose): void {
    const local = new Float64Array(12), out = this.boneToModel;
    for (const b of this.model.bones) {
      const i = b.index;
      if (b.procType === PROC_AXISINTERP && b.procOffset) axisInterp(this.model.mdl, i, out, local);
      else if (b.procType === PROC_QUATINTERP && b.procOffset) quatInterp(this.model.mdl, i, out, local);
      else quatPosToMat(pose.quat, i * 4, pose.pos, i * 3, local, 0);
      if (b.parent < 0) out.set(local, i * 12);
      else concat(out, b.parent * 12, local, 0, out, i * 12);
    }
  }
}

/** Os d'appoint orientés selon l'axe d'un os de contrôle (DoAxisInterpBone). */
function axisInterp(mdl: MdlFile, index: number, world: Float64Array, out: Float64Array): void {
  const r = mdl.reader, o = mdl.bones[index]!.procOffset, control = r.i32(o), axis = r.i32(o + 4), parent = mdl.bones[control]?.parent ?? -1;
  const c = [0, 1, 2].map((k) => world[control * 12 + k * 4 + axis]!);
  const dir = parent < 0 ? c : [0, 1, 2].map((k) => c[0]! * world[parent * 12 + k]! + c[1]! * world[parent * 12 + 4 + k]! + c[2]! * world[parent * 12 + 8 + k]!);
  const pick = dir.map((v, k) => (v >= 0 ? k * 2 : k * 2 + 1)), w = dir.map(Math.abs) as [number, number, number];
  const pos = pick.map((k) => r.vec3(o + 8 + k * 12)), quat = pick.map((k) => r.quat(o + 80 + k * 16));
  const q = new Float64Array(4), p = new Float64Array(3);
  if (w[0] + w[1] > 0) {
    const t = 1 / (w[0] + w[1] + w[2]);
    quatSlerp(quat[1]!, 0, quat[0]!, 0, w[0] / (w[0] + w[1]), q, 0);
    quatSlerp(q, 0, quat[2]!, 0, w[2] * t, q, 0);
    for (let k = 0; k < 3; k++) p[k] = (pos[0]![k]! * w[0] + pos[1]![k]! * w[1] + pos[2]![k]! * w[2]) * t;
  } else { q.set(quat[2]!); p.set(pos[2]!); }
  quatPosToMat(q, 0, p, 0, out, 0);
}

/** Os d'appoint déclenchés par la rotation d'un os de contrôle (DoQuatInterpBone). */
function quatInterp(mdl: MdlFile, index: number, world: Float64Array, out: Float64Array): void {
  const r = mdl.reader, o = mdl.bones[index]!.procOffset, control = r.i32(o), n = Math.min(32, r.i32(o + 4)), at = o + r.i32(o + 8);
  const parent = mdl.bones[control]?.parent ?? -1, local = new Float64Array(12);
  if (parent >= 0) { invertRigid(world, parent * 12, local, 0); concat(local.slice(), 0, world, control * 12, local, 0); }
  else local.set(world.subarray(control * 12, control * 12 + 12));
  const src = matToQuat(local, 0);
  const triggers = Array.from({ length: n }, (_, i) => {
    const t = at + i * 48, trigger = r.quat(t + 4);
    const dot = Math.min(1, Math.abs(trigger.reduce((sum, v, k) => sum + v * src[k]!, 0)));
    return { weight: Math.max(0, 1 - 2 * Math.acos(dot) * r.f32(t)), pos: r.vec3(t + 20), quat: r.quat(t + 32) };
  });
  const total = triggers.reduce((s, t) => s + t.weight, 0);
  const q = new Float64Array(4), p = new Float64Array(3);
  if (total <= 0.001 && triggers[0]) { q.set(triggers[0].quat); p.set(triggers[0].pos); }
  else for (const t of triggers) {
    if (!t.weight) continue;
    const s = t.weight / total;
    quatAlign(t.quat, 0, q, 0);
    for (let k = 0; k < 4; k++) q[k]! += s * t.quat[k]!;
    for (let k = 0; k < 3; k++) p[k]! += s * t.pos[k]!;
  }
  quatNormalize(q, 0);
  quatPosToMat(q, 0, p, 0, out, 0);
}
