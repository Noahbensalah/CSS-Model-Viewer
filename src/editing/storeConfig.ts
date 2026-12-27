/** Bloc d'un nouveau chapeau pour configs/store/items.txt, avec les lignes que store.sp exige. */
import { triple, type Triple } from './attachments.ts';

export function storeBlock(v: { model: string; position: Triple; angles: Triple; attachment: string }): string {
  const file = v.model.split(/[\\/]/).pop()!.replace(/\.mdl$/i, ''), title = file.replace(/[_-]+/g, ' ').trim();
  const keys: [string, string][] = [['model', v.model], ['position', triple(v.position, 2)], ['angles', triple(v.angles, 2)], ['attachment', v.attachment], ['type', 'hat'], ['slot', '0'], ['price', '1000'], ['unique_id', `uid_hat_${file.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`]];
  return `"${title.charAt(0).toUpperCase() + title.slice(1)}"\n{\n${keys.map(([k, x]) => `\t"${k}" "${x}"\n`).join('')}}\n`;
}
