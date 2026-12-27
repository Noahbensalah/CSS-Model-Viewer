/** Activité affichée sur le profil Discord, par le canal local de l'application Discord (Rich Presence). */
import { connect, type Socket } from 'node:net';
import type { DiscordOptions, DiscordState } from './api.ts';

const HANDSHAKE = 0, FRAME = 1, CLOSE = 2, PING = 3, PONG = 4, RETRY = 20000;

export function encodeFrame(op: number, body: unknown): Buffer {
  const text = Buffer.from(JSON.stringify(body)), out = Buffer.alloc(8 + text.length);
  out.writeInt32LE(op, 0); out.writeInt32LE(text.length, 4); text.copy(out, 8);
  return out;
}
export function activity(model: string, since: number, status?: DiscordOptions['status']): Record<string, unknown> {
  if (__PERSO__ && status) return { type: 0, status_display_type: 2, details: status === 'logiciel' ? 'Développe le logiciel CSS Model Viewer' : 'Modifie un modèle pour Counter-Strike: Source', ...(model && status === 'modele' ? { state: `Modèle : ${model}`.slice(0, 128) } : {}), timestamps: { start: since } };
  // status_display_type 2 : la liste des membres montre la phrase plutôt que le nom du logiciel.
  return { type: 0, status_display_type: 2, details: 'Développe des skins pour Counter-Strike: Source', ...(model ? { state: `Modèle : ${model}`.slice(0, 128) } : {}), timestamps: { start: since } };
}

export class DiscordPresence {
  state: DiscordState = 'off';
  private options: DiscordOptions = { enabled: false, appId: '', model: '' };
  private socket: Socket | null = null; private ready = false; private timer: NodeJS.Timeout | null = null;
  private buffer = Buffer.alloc(0); private last = 0; private pending: NodeJS.Timeout | null = null;
  private readonly since = Date.now();

  constructor(private readonly pipe = '\\\\?\\pipe\\discord-ipc-') {}

  set(options: DiscordOptions): void {
    const restart = options.enabled !== this.options.enabled || options.appId !== this.options.appId;
    this.options = options;
    if (!options.enabled || !/^\d{15,21}$/.test(options.appId)) { this.stop(); this.state = options.enabled ? 'no-id' : 'off'; return; }
    if (restart || !this.socket && !this.timer) { this.stop(); this.open(0); } else this.publish();
  }
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.pending) clearTimeout(this.pending);
    this.timer = this.pending = null; this.ready = false; this.buffer = Buffer.alloc(0);
    const s = this.socket; this.socket = null;
    // Fermer le canal efface l'activité du profil.
    s?.destroy();
  }

  /** Discord ouvre un canal numéroté de 0 à 9 ; s'il est fermé, on réessaie plus tard. */
  private open(n: number): void {
    this.state = 'waiting';
    if (n > 9) { this.retry(); return; }
    const s = connect(`${this.pipe}${n}`);
    this.socket = s;
    let joined = false;
    s.on('connect', () => { joined = true; s.write(encodeFrame(HANDSHAKE, { v: 1, client_id: this.options.appId })); });
    s.on('data', (d: Buffer) => { if (this.socket === s) this.receive(d); });
    s.on('error', () => {});
    s.on('close', () => { if (this.socket !== s) return; this.socket = null; this.ready = false; this.buffer = Buffer.alloc(0); if (this.state === 'bad-id') return; if (joined) { this.state = 'waiting'; this.retry(); } else this.open(n + 1); });
  }
  private retry(): void { this.timer = setTimeout(() => { this.timer = null; this.open(0); }, RETRY); this.timer.unref(); }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readInt32LE(0), size = this.buffer.readInt32LE(4);
      if (size < 0 || size > 1 << 20) { this.socket?.destroy(); return; }
      if (this.buffer.length < 8 + size) return;
      let body: { evt?: string; code?: number } = {};
      try { body = JSON.parse(this.buffer.toString('utf8', 8, 8 + size)) as typeof body; } catch { /* message ignoré */ }
      this.buffer = this.buffer.subarray(8 + size);
      if (op === PING) this.socket?.write(encodeFrame(PONG, body));
      else if (op === CLOSE) { if (body.code === 4000) this.state = 'bad-id'; this.socket?.destroy(); return; }
      else if (body.evt === 'READY') { this.ready = true; this.state = 'connected'; this.last = 0; this.publish(); }
    }
  }
  /**
   * Retire puis renvoie l'activité, pour qu'elle redevienne la plus récente. Discord décide seul de l'ordre
   * d'affichage : aucune commande ne permet d'imposer une priorité sur un jeu détecté.
   */
  bump(): void {
    if (!this.ready) return;
    this.write(null);
    this.last = Date.now() - 2500;
    if (this.pending) { clearTimeout(this.pending); this.pending = null; }
    this.publish();
  }
  private write(content: Record<string, unknown> | null): void { this.socket?.write(encodeFrame(FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: content }, nonce: String(Date.now()) })); }

  /** Discord limite les mises à jour : au plus une toutes les quatre secondes. */
  private publish(): void {
    if (!this.ready || this.pending) return;
    const wait = Math.max(0, this.last + 4000 - Date.now());
    this.pending = setTimeout(() => {
      this.pending = null; this.last = Date.now();
      this.write(activity(this.options.model, this.since, this.options.status));
    }, wait);
  }
}
