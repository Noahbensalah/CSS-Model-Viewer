import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Settings } from './api.ts';

const DEFAULTS: Settings = { gameDir: '', folders: [], favorites: [], recents: [], tutorialDone: false, view: {} };

export class SettingsStore {
  data: Settings;
  private readonly file: string;
  constructor(dir: string) {
    this.file = path.join(dir, 'reglages.json');
    this.data = { ...DEFAULTS };
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<Settings>;
      for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
        const v = raw[k];
        if (typeof v === typeof DEFAULTS[k] && Array.isArray(v) === Array.isArray(DEFAULTS[k])) Object.assign(this.data, { [k]: v });
      }
    } catch (e) {
      // Premier lancement, ou fichier abîmé : on garde une copie de ce dernier avant de repartir à zéro.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') try { fs.copyFileSync(this.file, `${this.file}.abime`); } catch { /* sans gravité */ }
    }
  }
  save(patch: Partial<Settings>): void {
    Object.assign(this.data, patch);
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}
