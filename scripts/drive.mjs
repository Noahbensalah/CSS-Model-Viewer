// Pilote l'application réelle par le protocole DevTools. Usage : node scripts/drive.mjs <scénario.mjs> [exe]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [scenario, exe = 'node_modules/electron/dist/electron.exe'] = process.argv.slice(2);
const out = process.env.OUT ?? '.', port = Number(process.env.PORT ?? 9333), profile = process.env.PROFILE ?? path.join(out, `profil-${port}`);
mkdirSync(out, { recursive: true });
const args = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...(process.env.ARGS ? [process.env.ARGS] : [])];
const child = spawn(exe, exe.endsWith('electron.exe') ? [process.env.MAIN ?? '.', ...args] : args, { stdio: ['ignore', 'inherit', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let page;
  for (let i = 0; i < 100 && !page; i++) { await sleep(150); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page' && t.url.startsWith('file:'))).catch(() => null); }
  if (!page) throw new Error('application injoignable');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pending.get(d.id)(d); pending.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) errors.push(d.params.args.map((a) => a.value ?? a.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r, j) => { const n = ++id; pending.set(n, (d) => (d.error ? j(new Error(d.error.message)) : r(d.result))); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (e, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(e)) return; await sleep(80); } throw new Error(`délai dépassé : ${e}`); };
  const shot = async (name) => { await sleep(350); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.data, 'base64')); };
  const click = (text, scope = 'body') => ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope)}+' button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)})||b.title.startsWith(${JSON.stringify(text)}));if(!b)throw Error('bouton absent : '+${JSON.stringify(text)});b.click()})()`);
  const key = async (k, code, modifiers = 0, vk = k.toUpperCase().charCodeAt(0)) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, modifiers, windowsVirtualKeyCode: vk }); };
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const type = (text) => send('Input.insertText', { text });
  const openGame = async (name) => { await key('p', 'KeyP', 2); await until(`!!document.querySelector('dialog.quick')`); await type(name); await until(`document.querySelector('dialog.quick .row .path')?.textContent.includes(${JSON.stringify(name.split(' ')[0])})`); await sleep(150); await key('Enter', 'Enter', 0, 13); await until(`document.querySelector('.loading').hidden && !document.querySelector('.home:not([hidden])')`, 20000); };
  const test = await import(pathToFileURL(path.resolve(scenario)).href);
  await test.default({ ev, until, shot, click, key, mouse, type, sleep, send, openGame, log: console.log });
  if (errors.length) { console.log('ERREURS CONSOLE :\n' + [...new Set(errors)].join('\n')); code = 1; }
  void send('Browser.close').catch(() => {});
} catch (e) { console.error('ÉCHEC', e.message); code = 1; }
await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)]);
child.kill();
process.exit(code);
