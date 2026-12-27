// Version personnelle : un logiciel distinct, qui ne reçoit jamais les mises à jour publiques et n'est jamais publié.
const { build, version } = require('./package.json');
const name = 'CSS Model Viewer Perso';
module.exports = {
  ...build,
  appId: 'fr.cssmodelviewer.perso',
  productName: name,
  publish: null,
  extraMetadata: { version: `${version}-perso`, productName: name, name: 'css-model-viewer-perso' },
  directories: { ...build.directories, output: 'release-perso' },
  fileAssociations: build.fileAssociations.map((a) => ({ ...a, name: 'CSSModelViewerPerso.mdl' })),
  nsis: { ...build.nsis, shortcutName: name, artifactName: 'CSS-Model-Viewer-Perso-Installation-${version}.${ext}', include: 'build/installer-perso.nsh' },
};
