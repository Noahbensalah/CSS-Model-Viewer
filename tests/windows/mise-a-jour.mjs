/**
 * Essai complet sous Windows, avec une clé jetable : installe la version A, lui propose une mise à jour mal signée
 * (refusée), puis la version B bien signée (en attente, installée à la fermeture seulement). Vérifie aussi que la
 * version personnelle s'installe à côté (« --perso » : seulement cette partie). Attention : installe et désinstalle le logiciel ; réservé à une machine d'essai.
 */
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

if (process.env.CI !== 'true') { console.error('Réservé à une machine d’essai (CI=true).'); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 90000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('OK  ', what); return; } await sleep(500); } throw new Error(`délai dépassé : ${what}`); };
const check = (what, ok) => { if (!ok) throw new Error(what); console.log('OK  ', what); };
const sh = (command, env = {}) => execFileSync(command, { shell: true, stdio: 'inherit', env: { ...process.env, ...env } });

const PORT = 8123, A = '1.0.0', B = '1.0.1', original = readFileSync('package.json', 'utf8');
const pem = (k) => k.export({ type: 'pkcs8', format: 'pem' }), pub = (k) => k.export({ type: 'spki', format: 'der' }).toString('base64');
const good = generateKeyPairSync('ed25519'), bad = generateKeyPairSync('ed25519');
rmSync('essai', { recursive: true, force: true }); mkdirSync('essai');
writeFileSync('essai/bonne.pem', pem(good.privateKey)); writeFileSync('essai/mauvaise.pem', pem(bad.privateKey));

const build = (version) => {
  const p = JSON.parse(original); p.version = version; p.build.publish.url = `http://127.0.0.1:${PORT}`; p.build.compression = 'store';
  writeFileSync('package.json', JSON.stringify(p, null, 2));
  sh('npm run dist', { CLE_ESSAI: pub(good.publicKey) });
};
const publish = (key, folder) => { sh(`node scripts/publier.mjs --cle essai/${key}.pem --cle-publique ${pub((key === 'bonne' ? good : bad).publicKey)} --sans-ouvrir`); renameSync('publication', `essai/${folder}`); };
const perso = process.argv.includes('--perso');
try {
  build(A); cpSync(`release/CSS-Model-Viewer-Installation-${A}.exe`, 'essai/A.exe');
  if (!perso) { build(B); publish('mauvaise', 'refusee'); publish('bonne', 'acceptee'); }
} finally { writeFileSync('package.json', original); }

let served = 'refusee'; const hits = [];
createServer((q, r) => { const f = path.join('essai', served, path.basename(q.url.split('?')[0])); hits.push(`${served}/${path.basename(f)}`); if (!existsSync(f)) { r.writeHead(404).end(); return; } r.end(readFileSync(f)); }).listen(PORT, '127.0.0.1').unref();

const dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'CSS Model Viewer'), exe = path.join(dir, 'CSS Model Viewer.exe');
const version = (f) => { try { return execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${f}').VersionInfo.ProductVersion`]).toString().trim(); } catch { return ''; } };
const running = (name) => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${name}`]).toString().includes(name.slice(0, 20));

async function open(file, port) {
  const child = spawn(file, [`--remote-debugging-port=${port}`, '--enable-unsafe-swiftshader'], { stdio: 'inherit' });
  let page; await until(`ouverture de ${path.basename(file)}`, async () => { page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page' && t.url.startsWith('file:'))).catch(() => null); return page; });
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pending.get(d.id)(d.result); pending.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await until('interface prête', () => ev(`!!document.querySelector('.rail button')`));
  const exited = new Promise((r) => child.once('exit', r));
  return {
    ev, exited, shot: async (n) => writeFileSync(`essai/${n}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')),
    close: async () => { /* Comme un clic sur la croix. */ execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Name '${path.basename(file, '.exe')}' | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$_.CloseMainWindow() }`]); await Promise.race([exited, sleep(30000).then(() => { throw new Error('le logiciel ne se ferme pas'); })]); },
    settings: () => ev(`(()=>{document.querySelector('.tour')?.remove();[...document.querySelectorAll('.rail button')].find(b=>b.textContent==='Réglages').click();const d=document.querySelector('dialog'),t=d.textContent;d.close();return t})()`),
  };
}

let failed = false;
async function publicVersion() {
  execFileSync('essai/A.exe', ['/S']);
  await until(`version ${A} installée`, () => version(exe).startsWith(A));

  let app = await open(exe, 9401);
  check('version publique : aucun réglage Discord', !(await app.settings()).includes('Discord'));
  await until('latest.yml mal signé consulté', () => hits.includes('refusee/latest.yml')); await sleep(4000);
  check('mise à jour mal signée : rien n’est téléchargé', !hits.some((h) => h.startsWith('refusee/') && h.endsWith('.exe')));
  check('mise à jour mal signée : rien n’est proposé', await app.ev(`document.querySelector('.update-button').hidden`));
  await app.close(); await sleep(5000);
  check(`toujours en ${A}`, version(exe).startsWith(A));

  served = 'acceptee'; app = await open(exe, 9402);
  await until('« Mise à jour en attente » affiché', () => app.ev(`document.querySelector('.update-button:not([hidden])')?.textContent === 'Mise à jour en attente'`));
  await app.shot('en-attente');
  await app.ev(`window.bridge.invoke('setDirty', true)`);
  const refused = await app.ev(`window.bridge.invoke('installUpdate')`);
  check('refusée tant que le modèle n’est pas enregistré', refused.ok === false); await sleep(5000);
  check(`pendant le travail, toujours en ${A}`, version(exe).startsWith(A) && await app.ev('true'));
  await app.ev(`window.bridge.invoke('setDirty', false)`);
  await app.close();
  await until(`après la fermeture : version ${B}`, () => version(exe).startsWith(B));
  await sleep(5000);

  app = await open(exe, 9403); await sleep(9000);
  check('à jour : plus rien en attente', await app.ev(`document.querySelector('.update-button').hidden`));
  await app.close(); await sleep(3000);

  // Le bouton « Installer et redémarrer ».
  execFileSync('essai/A.exe', ['/S']); await until(`retour en ${A}`, () => version(exe).startsWith(A)); await sleep(3000);
  app = await open(exe, 9404);
  await until('en attente de nouveau', () => app.ev(`document.querySelector('.update-button').textContent === 'Mise à jour en attente'`));
  await app.ev(`document.querySelector('.tour')?.remove();document.querySelector('.update-button').click();[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Installer et redémarrer').click()`);
  await until(`bouton : version ${B}`, () => version(exe).startsWith(B));
  await until('bouton : logiciel relancé', () => running('CSS Model Viewer.exe'));
  execFileSync('taskkill', ['/F', '/IM', 'CSS Model Viewer.exe']);
}
async function personalVersion() {
  execFileSync('essai/A.exe', ['/S']);
  await until('version publique installée', () => version(exe).startsWith(A));
  let app = await open(exe, 9405); await app.close();
  const profile = path.join(process.env.APPDATA, 'CSS Model Viewer', 'reglages.json');
  const saved = JSON.parse(readFileSync(profile, 'utf8')); saved.tutorialDone = true; saved.folders = ['C:\\Windows']; writeFileSync(profile, JSON.stringify(saved));
  sh('npm run dist:perso');
  const { version: v } = JSON.parse(original);
  execFileSync(`release-perso/CSS-Model-Viewer-Perso-Installation-${v}-perso.exe`, ['/S']);
  const own = path.join(process.env.LOCALAPPDATA, 'Programs', 'CSS Model Viewer Perso', 'CSS Model Viewer Perso.exe');
  await until('version perso installée', () => existsSync(own));
  check('la version publique est toujours là', version(exe).startsWith(A));
  const before = hits.length; app = await open(own, 9406);
  const text = await app.settings();
  check('perso : choix « Je suis en train de » présent', text.includes('Je suis en train de') && text.includes('Développer le logiciel'));
  check('perso : anciens réglages repris', text.includes('C:\\Windows'));
  await sleep(9000);
  check('perso : aucune recherche de mise à jour', hits.length === before);
  await app.close();
}
try { await (perso ? personalVersion() : publicVersion()); console.log('\nTOUT EST BON'); }
catch (e) { failed = true; console.error('ÉCHEC', e, '\nRequêtes :', hits); console.log(`::error::${String(e.message).replace(/\n/g, ' ')}`); }
process.exit(failed ? 1 : 0);
