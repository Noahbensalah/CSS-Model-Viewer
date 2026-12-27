# CSS Model Viewer

Logiciel Windows pour ouvrir, examiner et modifier les modèles 3D de Counter-Strike: Source.

- Installer : `release/CSS-Model-Viewer-Installation-1.8.0.exe`
- Recompiler l'installateur : `npm install`, puis `npm run dist`
- Version personnelle (choix du statut Discord) : `npm run dist:perso`, créée dans `release-perso`. `npm run dist` ne contient jamais ce choix.
- Tests rapides : `npm test`
- Audits sur les fichiers du jeu, après `npm test` : `node dist-tests/audit.mjs 0/6` (lecture) et `node dist-tests/edition.mjs 0/6` (copies modifiées). Variable `CSS_DIR` : dossier du jeu.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `src/core` | Lecture des formats MDL, VVD, VTX, PHY, VTF, VMT, VPK et écriture VTF |
| `src/animation` | Séquences, mélange des poses, lecteur |
| `src/textures` | Recherche des matériaux et des textures |
| `src/render` | Affichage 3D (Three.js) |
| `src/editing` | Modifications, historique et export des copies |
| `src/ui` | Interface |
| `src/main` | Processus principal : fichiers, dossier du jeu, réglages |
