/** Détection de l'installation de Counter-Strike: Source via Steam. */
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { parseKeyValues } from '../core/keyvalues.ts';
import { GameFiles } from './gameFiles.ts';

const regQuery = (key: string, value: string): Promise<string> => new Promise((resolve) => {
  execFile('reg', ['query', key, '/v', value], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? '' : (/REG_SZ\s+(.+)/.exec(out)?.[1]?.trim() ?? '')));
});

export async function detectGame(): Promise<string> {
  const steamDirs = await Promise.all([regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath'), regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath')]);
  const libraries = new Set<string>();
  for (const steam of [...steamDirs, 'C:\\Program Files (x86)\\Steam']) {
    if (!steam) continue;
    libraries.add(path.normalize(steam));
    try {
      const root = parseKeyValues(await fs.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8'))[0]?.[1];
      if (Array.isArray(root)) for (const [, lib] of root) {
        const p = Array.isArray(lib) ? lib.find((e) => e[0] === 'path')?.[1] : lib;
        if (typeof p === 'string') libraries.add(path.normalize(p.replace(/\\\\/g, '\\')));
      }
    } catch { /* bibliothèque absente */ }
  }
  for (const lib of libraries) {
    const found = GameFiles.normalizeGameDir(path.join(lib, 'steamapps', 'common', 'Counter-Strike Source'));
    if (found) return found;
  }
  return '';
}
