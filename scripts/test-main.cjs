// Lance l'application avec des boîtes de dialogue simulées : elles répondent par les chemins de REPONSES (séparés par |).
const { app, dialog } = require('electron');
const answers = (process.env.REPONSES ?? '').split('|');
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [answers.shift()].filter(Boolean) });
dialog.showSaveDialog = async (_w, o) => { console.log('ENREGISTRER', o.defaultPath); return { canceled: false, filePath: answers.shift() }; };
dialog.showMessageBoxSync = () => { console.log('CONFIRMATION DE FERMETURE'); return 1; };
// Un titre « FERMER » simule un clic sur la croix de la fenêtre.
app.on('browser-window-created', (_e, w) => { w.on('close', (e) => setImmediate(() => console.log('close, empêché :', e.defaultPrevented))); w.on('page-title-updated', (_t, title) => { if (title === 'FERMER') w.close(); }); });
require('../dist/main.js');
