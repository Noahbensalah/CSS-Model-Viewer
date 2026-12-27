/** Compilation d'un .qc avec le studiomdl du jeu, dans un dossier temporaire : rien n'est écrit dans Counter-Strike: Source. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { ModelError } from '../core/errors.ts';

async function find(dir: string, test: RegExp): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
  return entries.filter((e) => e.isFile() && test.test(e.name)).map((e) => path.join(e.parentPath, e.name));
}

export async function compileQc(gameDir: string, qc: string, temp: string): Promise<{ log: string; model: string }> {
  const exe = path.join(gameDir, 'bin', 'studiomdl.exe');
  if (!gameDir) throw new ModelError('Jeu non relié', 'Indiquez d’abord le dossier de Counter-Strike: Source dans les réglages.');
  if (!existsSync(exe)) throw new ModelError('Compilateur introuvable', `${exe} n’existe pas.`, 'Dans Steam, vérifiez les fichiers de Counter-Strike: Source.');
  if (!/\.qc$/i.test(qc) || !existsSync(qc)) throw new ModelError('Fichier introuvable', `${qc} n’existe plus.`);
  const work = await fs.mkdtemp(path.join(temp, 'cssmv-qc-')), mount = (p: string): string => `   game "${path.join(gameDir, p).replace(/\\/g, '/')}"\n`;
  try {
    await fs.writeFile(path.join(work, 'gameinfo.txt'), `"GameInfo"\n{\n game "Compilation"\n FileSystem\n {\n  SteamAppId 240\n  SearchPaths\n  {\n   game+mod+mod_write+default_write_path |gameinfo_path|.\n${['cstrike/cstrike_pak.vpk', 'hl2/hl2_misc.vpk', 'cstrike/download', 'cstrike', 'hl2'].map(mount).join('')}   platform "${path.join(gameDir, 'platform').replace(/\\/g, '/')}"\n  }\n }\n}\n`);
    let log = '';
    await new Promise<void>((resolve, reject) => {
      const p = spawn(exe, ['-game', work, '-nop4', '-nox360', qc], { cwd: path.dirname(qc), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const add = (b: Buffer): void => { if (log.length < 400000) log += b.toString('latin1'); };
      p.stdout.on('data', add); p.stderr.on('data', add);
      const limit = setTimeout(() => { p.kill(); log += '\nArrêt : la compilation dure depuis plus de cinq minutes.'; }, 300000);
      p.once('error', (e) => { clearTimeout(limit); reject(new ModelError('Le compilateur n’a pas démarré', e.message)); });
      p.once('close', () => { clearTimeout(limit); resolve(); });
    });
    const built = path.join(work, 'models'), models = await find(built, /\.mdl$/i);
    log = log.replaceAll(work, '…').replace(/\r\n?/g, '\n').trim();
    // studiomdl peut laisser un .mdl incomplet quand il s'arrête sur une erreur.
    if (!models.length || /^\s*(ERROR|.*\.qci?\(\d+\)\s*:\s*-?\s*(bad|unknown|error))/im.test(log) || !(await find(built, /\.vvd$/i)).length && !/\$includemodel|animation/i.test(log)) return { log, model: '' };
    const out = path.join(path.dirname(qc), 'compile', 'models');
    await fs.cp(built, out, { recursive: true });
    return { log, model: path.join(out, path.relative(built, models[0]!)) };
  } finally { await fs.rm(work, { recursive: true, force: true }).catch(() => {}); }
}
