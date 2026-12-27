/** Lecteur d'animation : temps, vitesse, boucle et navigation image par image. */
import type { PoseEvaluator } from './pose.ts';
import type { VirtualSequence } from './virtualModel.ts';

export class AnimationPlayer {
  sequence: VirtualSequence | null = null;
  playing = false; loop = true; speed = 1;
  /** Position dans la séquence, de 0 à 1. */
  cycle = 0;
  private clock = 0;

  constructor(readonly evaluator: PoseEvaluator) {}

  select(sequence: VirtualSequence | null, play: boolean): void {
    this.sequence = sequence; this.cycle = 0; this.clock = 0;
    this.playing = play && this.info.frames > 1;
    this.apply();
  }
  get info(): { frames: number; fps: number; duration: number } {
    return this.sequence ? this.evaluator.timing(this.sequence) : { frames: 1, fps: 30, duration: 0 };
  }
  get frame(): number { return this.cycle * (this.info.frames - 1); }

  toggle(): void {
    if (this.info.frames <= 1) return;
    if (!this.playing && this.cycle >= 1) this.cycle = 0;
    this.playing = !this.playing;
  }
  seekFrame(frame: number): void {
    const last = this.info.frames - 1;
    this.cycle = last > 0 ? Math.max(0, Math.min(1, frame / last)) : 0;
    this.apply();
  }
  step(delta: number): void { this.playing = false; this.seekFrame(Math.round(this.frame) + delta); }

  /** Avance de `dt` secondes ; renvoie vrai si la pose a changé. */
  tick(dt: number): boolean {
    if (!this.playing || !this.sequence) return false;
    const { duration } = this.info;
    if (duration <= 0) return false;
    this.clock += dt * this.speed;
    this.cycle += (dt * this.speed) / duration;
    if (this.cycle >= 1) {
      if (this.loop) this.cycle %= 1;
      else { this.cycle = 1; this.playing = false; }
    }
    this.apply();
    return true;
  }
  apply(): void { this.evaluator.evaluate(this.sequence, this.cycle, this.clock); }
}
