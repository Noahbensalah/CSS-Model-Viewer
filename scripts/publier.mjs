/**
 * Prépare une mise à jour pour tous les utilisateurs : « npm run publier ».
 * Signe l'installateur de release/ avec cles/cle-privee.pem et place les deux fichiers à envoyer dans publication/.
 * Rien n'est envoyé par ce script. Options pour les essais : --cle <fichier.pem> --cle-publique <base64> --sans-ouvrir
 */
import { spawn } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const option = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const stop = (text) => { console.error(`\nARRÊT : ${text}`); process.exit(1); };
const { version, build } = JSON.parse(readFileSync('package.json', 'utf8'));

const keyFile = option('--cle') ?? ['cles/cle-privee.pem', '../vss/cles/cle-privee.pem'].find((f) => existsSync(f));
if (!keyFile) stop('cles/cle-privee.pem est introuvable. Copiez votre clé privée dans le dossier « cles ».');
const key = createPrivateKey(readFileSync(keyFile)), expected = option('--cle-publique') ?? readFileSync('cles/cle-publique.txt', 'utf8').trim();
if (createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64') !== expected) stop('cette clé privée ne correspond pas à cles/cle-publique.txt. Les utilisateurs refuseraient la mise à jour.');

const info = yaml.load(readFileSync('release/latest.yml', 'utf8'));
if (info.version !== version || info.version.includes('perso') || info.files.length !== 1) stop('release/latest.yml ne correspond pas à cette version. Relancez « npm run publier ».');
const file = info.files[0], exe = path.join('release', file.url);
if (createHash('sha512').update(readFileSync(exe)).digest('base64') !== file.sha512) stop(`${exe} a changé depuis sa création.`);

info.signature = sign(null, Buffer.from(`css-model-viewer\n${version}\n${file.sha512}`), key).toString('base64');
rmSync('publication', { recursive: true, force: true });
mkdirSync('publication');
copyFileSync(exe, path.join('publication', file.url));
writeFileSync('publication/latest.yml', yaml.dump(info, { lineWidth: -1 }));

const page = `${build.publish.url.replace(/\/latest\/download$/, '')}/new?tag=v${version}&title=${encodeURIComponent(`CSS Model Viewer ${version}`)}`;
console.log(`\nVersion ${version} signée. Envoyez les DEUX fichiers du dossier « publication » sur cette page, puis « Publish release » :\n${page}`);
if (process.platform === 'win32' && !process.argv.includes('--sans-ouvrir')) {
  spawn('explorer', ['publication'], { detached: true, stdio: 'ignore' }).unref();
  spawn('explorer', [page], { detached: true, stdio: 'ignore' }).unref();
}
