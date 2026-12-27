// Génère build/icon.png et build/icon.ico à partir de build/icon.svg. Usage : electron scripts/icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('about:blank');
  const svg = 'data:image/svg+xml;base64,' + fs.readFileSync('build/icon.svg').toString('base64');
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = await w.webContents.executeJavaScript(`(async()=>{const i=new Image();i.src=${JSON.stringify(svg)};await i.decode();return ${JSON.stringify(sizes)}.map(s=>{const c=document.createElement('canvas');c.width=c.height=s;c.getContext('2d').drawImage(i,0,0,s,s);return c.toDataURL().split(',')[1]})})()`);
  const data = pngs.map((p) => Buffer.from(p, 'base64')), head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((s, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(data[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += data[i].length; });
  fs.writeFileSync('build/icon.ico', Buffer.concat([head, ...data]));
  fs.writeFileSync('build/icon.png', data.at(-1));
  app.quit();
});
