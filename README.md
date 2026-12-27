# CSS Model Viewer

Logiciel Windows pour ouvrir, examiner et modifier les modèles 3D de Counter-Strike: Source.

- Version publique (Discord toujours affiché, mises à jour automatiques) : `npm run dist`, créée dans `release`
- Version personnelle (choix du statut Discord, jamais mise à jour ni remplacée par la publique) : `npm run dist:perso`, créée dans `release-perso`. Ne pas la partager.
- Publier une mise à jour : augmenter `version` dans `package.json`, puis `npm run publier`. Les deux fichiers signés sont dans `publication`, à envoyer dans une Release du dépôt public `css-model-viewer-releases`.
- `cles/cle-privee.pem` signe les mises à jour : ne jamais l'envoyer sur GitHub, et en garder une copie. Sans elle, plus aucune mise à jour n'est possible.
- Essai complet de la mise à jour sous Windows : `.github/workflows/windows.yml`, à chaque envoi sur `main`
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
