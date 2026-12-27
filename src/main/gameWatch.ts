/** Surveille le lancement d'un jeu Steam, pour repasser devant lui sur Discord. */
import { execFile } from 'node:child_process';

const runningGame = (): Promise<string> => new Promise((resolve) => {
  execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID'], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? '' : (/0x([0-9a-f]+)/i.exec(out)?.[1] ?? '')));
});

/** Appelle `started` après le démarrage d'un jeu. Discord met quelques secondes à le détecter : on attend, puis on insiste une fois. */
export function watchGames(started: () => void, active: () => boolean): void {
  let last = '0';
  const again = (ms: number): void => { setTimeout(() => { if (active()) started(); }, ms).unref(); };
  setInterval(() => {
    if (!active()) return;
    void runningGame().then((id) => { if (id === last) return; last = id; if (id && id !== '0') { again(12000); again(45000); } });
  }, 10000).unref();
  // Les jeux lancés hors de Steam ne sont pas visibles ici : un rappel régulier les couvre.
  setInterval(() => { if (active()) started(); }, 300000).unref();
}
