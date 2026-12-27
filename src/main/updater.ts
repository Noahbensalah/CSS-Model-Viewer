/**
 * Mises à jour à distance (absentes de la version personnelle).
 * Le fichier latest.yml publié en ligne est signé avec cles/cle-privee.pem : sans cette clé, personne ne peut
 * faire installer un fichier aux utilisateurs, même en prenant le contrôle du dépôt GitHub.
 */
import { NsisUpdater } from 'electron-updater';
import type { UpdateState } from './api.ts';
import { trusted } from './updateSignature.ts';

const FIRST_CHECK = 5000, EVERY = 3600000;

export class Updates {
  state: UpdateState = { step: 'none', version: '' };
  private updater: NsisUpdater | null = null;
  constructor(private readonly changed: (state: UpdateState) => void) {}

  start(): void {
    const u = this.updater = new NsisUpdater();
    u.autoDownload = false;
    // Installation silencieuse après la fermeture normale du logiciel, jamais pendant le travail.
    u.autoInstallOnAppQuit = true;
    u.disableWebInstaller = true;
    u.disableDifferentialDownload = true;
    u.logger = null;
    // Sans connexion, on réessaie simplement plus tard.
    u.on('error', (e) => { console.error('Mise à jour :', e.message); if (this.state.step === 'downloading') this.set('none', ''); });
    u.on('update-available', (info) => {
      if (this.state.step === 'ready' && this.state.version === info.version) return;
      if (!trusted(info, __UPDATE_KEY__)) { console.error('Mise à jour refusée : signature invalide'); return; }
      if (this.state.step === 'none') this.set('downloading', info.version);
      u.downloadUpdate().catch(() => {});
    });
    u.on('update-downloaded', (info) => this.set('ready', info.version));
    const check = (): void => { if (this.state.step !== 'downloading') void u.checkForUpdates().catch(() => {}); };
    setTimeout(check, FIRST_CHECK).unref();
    setInterval(check, EVERY).unref();
  }
  /** Ferme le logiciel, installe la version téléchargée, puis le relance. */
  install(): void { if (this.state.step === 'ready') this.updater?.quitAndInstall(true, true); }
  private set(step: UpdateState['step'], version: string): void { this.state = { step, version }; this.changed(this.state); }
}
