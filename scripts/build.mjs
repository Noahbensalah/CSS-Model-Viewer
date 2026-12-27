import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';

const common = { bundle: true, sourcemap: false, logLevel: 'warning', legalComments: 'none', define: {
  __PERSO__: String(process.argv.includes('--perso')),
  // CLE_ESSAI : clé jetable des essais automatiques.
  __UPDATE_KEY__: JSON.stringify(process.env.CLE_ESSAI || readFileSync('cles/cle-publique.txt', 'utf8').trim()),
} };
if (process.argv.includes('--tests')) {
  await build({ ...common, entryPoints: readdirSync('tests').filter((f) => f.endsWith('.ts')).map((f) => `tests/${f}`), outdir: 'dist-tests', platform: 'node', format: 'esm', outExtension: { '.js': '.mjs' }, sourcemap: 'inline' });
} else {
  mkdirSync('dist', { recursive: true });
  await Promise.all([
    build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron'], minify: true }),
    build({ ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
    build({ ...common, entryPoints: ['src/ui/app.ts'], outfile: 'dist/app.js', platform: 'browser', format: 'iife', target: 'chrome140', minify: true }),
    build({ ...common, entryPoints: ['src/ui/style.css'], outfile: 'dist/style.css', minify: true }),
  ]);
  cpSync('src/ui/index.html', 'dist/index.html');
  cpSync('build/icon.png', 'dist/icon.png', { force: true });
}
