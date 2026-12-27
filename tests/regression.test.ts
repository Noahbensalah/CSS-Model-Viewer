import assert from 'node:assert/strict';
import { test } from 'node:test';
import { half } from '../src/core/vtf.ts';
import { decodeVtf, type DecodedImage } from '../src/core/vtf.ts';
import { encodeVtf, resize } from '../src/core/vtfWrite.ts';
import { parseMdl } from '../src/core/mdl.ts';
import { ModelError } from '../src/core/errors.ts';
import { encodeHalf } from '../src/editing/binaryEdit.ts';
import { adjustImage, readVmt, setVmtParam } from '../src/editing/materialEdit.ts';
import { History, INITIAL, NEUTRAL } from '../src/editing/state.ts';
import { composeMatrix, invert, matrixAngles, matrixPosition, multiply, storeOffsets, type Triple } from '../src/editing/attachments.ts';
import { liveScript, testKind, weaponOf } from '../src/editing/gameTest.ts';
import { addAfter, bytesToRaw, editEntry, parseItems, rawToBytes, updateEntry } from '../src/editing/itemsFile.ts';
import { storeBlock } from '../src/editing/storeConfig.ts';
import { nextName } from '../src/ui/storeExport.ts';
import { createServer } from 'node:net';
import { generateKeyPairSync, sign } from 'node:crypto';
import { signedText, trusted } from '../src/main/updateSignature.ts';
import { DiscordPresence, encodeFrame } from '../src/main/discord.ts';
import { decodeTga } from '../src/ui/images.ts';

const image = (w: number, h: number): DecodedImage => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i++) data[i] = (i * 37) % 256; return { width: w, height: h, data } as DecodedImage; };

test('une texture VTF écrite est relue à l’identique', () => { const a = image(64, 32), b = decodeVtf(encodeVtf(a), 't'); assert.deepEqual([b.width, b.height], [64, 32]); assert.deepEqual(b.data, a.data); });
test('une image de taille quelconque est ramenée à une puissance de deux', () => { const b = decodeVtf(encodeVtf(image(300, 200)), 't'); assert.deepEqual([b.width, b.height], [256, 256]); });
test('redimensionner une image unie ne change pas sa couleur', () => { const a = image(8, 8); a.data.fill(90); for (const n of [3, 16]) assert.ok(resize(a, n, n).data.every((x) => x === 90)); });
test('demi-flottants : aller-retour', () => { for (let i = 0; i < 0x7c00; i += 7) for (const s of [0, 0x8000]) assert.equal(half(encodeHalf(half(i | s))) + 0, half(i | s) + 0); });
test('modifier un paramètre VMT conserve le reste', () => {
  const vmt = '"VertexLitGeneric"\n{\n\t"$baseTexture" "a/b"\n\t$nocull 1 // note\n}\n';
  const out = setVmtParam(setVmtParam(setVmtParam(vmt, '$basetexture', 'c/d'), '$nocull', '0'), '$alpha', '0.5'), p = readVmt(out)!.params;
  assert.equal(p.get('$basetexture'), 'c/d'); assert.equal(p.get('$nocull'), '0'); assert.equal(p.get('$alpha'), '0.5'); assert.ok(out.includes('// note'));
  assert.equal(readVmt(setVmtParam('"X" { "$basetexturetransform" "z" }', '$basetexture', 'q'))!.params.get('$basetexturetransform'), 'z');
});
test('les réglages neutres ne changent pas l’image', () => { const a = image(4, 4), b = a.data.slice(); adjustImage(a, NEUTRAL); assert.deepEqual(a.data, b); });
test('historique : annuler, rétablir et état enregistré', () => {
  const h = new History(); h.push({ ...INITIAL, scale: 2 }); assert.ok(h.dirty); h.markSaved(); h.push({ ...INITIAL, scale: 3 }); h.undo(); assert.equal(h.state.scale, 2); assert.ok(!h.dirty); h.redo(); assert.equal(h.state.scale, 3); assert.ok(!h.canRedo);
});
test('TGA compressé, origine en bas', () => {
  const t = new Uint8Array(18 + 4 + 7); t[2] = 10; t[12] = 2; t[14] = 2; t[16] = 24; t.set([0x81, 1, 2, 3, 0x01, 4, 5, 6, 7, 8, 9], 18);
  assert.deepEqual([...decodeTga(t).data], [6, 5, 4, 255, 9, 8, 7, 255, 3, 2, 1, 255, 3, 2, 1, 255]);
});
test('un fichier quelconque donne une erreur compréhensible', () => { assert.throws(() => parseMdl(new TextEncoder().encode('bonjour tout le monde'), 'x.mdl'), ModelError); });
test('angles et matrices : aller-retour', () => {
  for (const a of [[0, -83, 90], [30, 170, -45], [-89, 10, 20]] as Triple[]) matrixAngles(composeMatrix([1, 2, 3], a)).forEach((x, i) => assert.ok(Math.abs(x - a[i]!) < 1e-6));
  const m = composeMatrix([13, -1, 0], [10, -83, 90]), i = multiply(m, invert(m)); [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].forEach((x, k) => assert.ok(Math.abs(x - i[k]!) < 1e-9));
});
test('les valeurs du plugin Store replacent le chapeau au même endroit', () => {
  // Même calcul que hats.sp : origine + droite*x + avant*y + haut*z, sur les axes du chapeau tourné.
  const world = composeMatrix([4, -2.5, 71], [12, 35, 170]), { position: o, angles } = storeOffsets(world), m = composeMatrix([0, 0, 0], angles), p = matrixPosition(world);
  for (let r = 0; r < 3; r++) assert.ok(Math.abs(-m[r * 4 + 1]! * o[0] + m[r * 4]! * o[1] + m[r * 4 + 2]! * o[2] - p[r]!) < 1e-6);
});
test('essai : arme reconnue d’après le modèle', () => {
  const cases: Record<string, string> = { 'weapons/w_rif_ak47.mdl': 'weapon_ak47', 'weapons/v_knife_t.mdl': 'weapon_knife', 'weapons/v_smg_mp5.mdl': 'weapon_mp5navy', 'weapons/v_mach_m249para.mdl': 'weapon_m249', 'weapons/w_rif_m4a1_silencer.mdl': 'weapon_m4a1', 'weapons/v_eq_fraggrenade.mdl': 'weapon_hegrenade', 'weapons/w_eq_flashbang_thrown.mdl': 'weapon_flashbang', 'player/ct_urban.mdl': '' };
  for (const [m, w] of Object.entries(cases)) assert.equal(weaponOf(m), w);
  assert.equal(testKind('player/x.mdl', ['ValveBiped.Bip01_Pelvis', 'ValveBiped.Bip01_Head1']), 'joueur'); assert.equal(testKind('props/x.mdl', ['a']), 'objet');
  assert.ok(!liveScript({ kind: 'joueur', model: 'm', weapon: '', hat: { model: 'a"b', anchor: 'f', method: 'store', position: [NaN, 1, 2], angles: [0, 0, 0] } }, 1).includes('NaN'));
});
test('items.txt : lecture, et correction d’un seul objet sans toucher au reste', () => {
  const text = '"Store"\r\n{ // début\r\n\t"Accessoires"\r\n\t{\r\n\t\t"Été"\r\n\t\t{\r\n\t\t\t"model" "models/a.mdl" // garder\r\n\t\t\t"position" "0.0 -1.0 6.0"\r\n\t\t\t"type" "hat"\r\n\t\t\t"Plans" { "jour" { "price" "5" } }\r\n\t\t}\r\n\t\t"Masque" { "model" "models/b.mdl" "attachment" "facemask" "type" "hat" }\r\n\t}\r\n}\r\n';
  const raw = bytesToRaw(new TextEncoder().encode(text)), items = parseItems(raw);
  assert.deepEqual(items.map((e) => [e.name, e.category, e.attachment]), [['Été', 'Accessoires', 'forward'], ['Masque', 'Accessoires', 'facemask']]);
  assert.deepEqual(items[0]!.position, [0, -1, 6]);
  const next = updateEntry(raw, items[0]!, { position: [1, 2, 3.5], angles: [0, 90, 0], attachment: 'forward' }), again = parseItems(next);
  assert.deepEqual([again[0]!.position, again[0]!.angles, again[1]!.attachment], [[1, 2, 3.5], [0, 90, 0], 'facemask']);
  assert.equal(new TextDecoder().decode(rawToBytes(next)), text.replace('0.0 -1.0 6.0', '1 2 3.5').replace('"model" "models/a.mdl"', '"angles" "0 90 0"\r\n\t\t\t"model" "models/a.mdl"'));
  const block = parseItems(`"Store" { ${storeBlock({ model: 'models/x/top_hat.mdl', position: [0, 0, 1], angles: [0, 0, 0], attachment: 'forward' })} }`)[0]!;
  assert.deepEqual([block.name, block.type, block.position], ['Top hat', 'hat', [0, 0, 1]]);
});
test('items.txt : changer le modèle et ajouter un objet', () => {
  const raw = '"Store"\n{\n\t"CT"\n\t{\n\t\t"Scooby" // chien\n\t\t{\n\t\t\t"model" "models/a/scooby.mdl"\n\t\t\t"type" "playerskin"\n\t\t}\n\t}\n}\n', e = parseItems(raw)[0]!;
  const one = editEntry(raw, e, { model: 'models/a/scooby2.mdl', unique_id: 'x' });
  assert.equal(one, raw.replace('"model" "models/a/scooby.mdl"', '"unique_id" "x"\n\t\t\t"model" "models/a/scooby2.mdl"'));
  const two = parseItems(addAfter(one, parseItems(one)[0]!, 'Été', [['model', 'm.mdl'], ['type', 'playerskin']]));
  assert.deepEqual(two.map((x) => [x.name, x.category, x.model]), [['Scooby', 'CT', 'models/a/scooby2.mdl'], ['Été', 'CT', 'm.mdl']]);
  assert.deepEqual(['scooby_doo', 'scooby_doo2', 'a9'].map(nextName), ['scooby_doo2', 'scooby_doo3', 'a10']);
});
test('Discord : poignée de main, activité envoyée, identifiant refusé', async () => {
  const pipe = `\\\\?\\pipe\\cssmv-essai-${process.pid}-`, got: { op: number; body: any }[] = [];
  let refuse = false;
  const server = createServer((s) => s.on('data', (d: Buffer) => { for (let o = 0; o < d.length;) { const n = d.readInt32LE(o + 4), body = JSON.parse(d.toString('utf8', o + 8, o + 8 + n)); got.push({ op: d.readInt32LE(o), body }); o += 8 + n; if (got.at(-1)!.op === 0) { const f = refuse ? encodeFrame(2, { code: 4000, message: 'Invalid Client ID' }) : encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY' }); s.write(f.subarray(0, 5)); setTimeout(() => s.write(f.subarray(5)), 10); } } }).on('error', () => {}));
  await new Promise<void>((r) => server.listen(`${pipe}1`, r));
  const wait = async (f: () => boolean): Promise<void> => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f()); };
  const d = new DiscordPresence(pipe);
  d.set({ enabled: true, appId: 'abc', model: '' }); assert.equal(d.state, 'no-id');
  d.set({ enabled: true, appId: '123456789012345678', model: 'scooby doo' });
  await wait(() => got.length === 2);
  assert.equal(d.state, 'connected'); assert.equal(got[0]!.body.client_id, '123456789012345678');
  assert.equal(got[1]!.body.cmd, 'SET_ACTIVITY'); assert.match(got[1]!.body.args.activity.details, /skins pour Counter-Strike: Source/); assert.equal(got[1]!.body.args.activity.state, 'Modèle : scooby doo');
  d.bump(); await new Promise((r) => setTimeout(r, 1800)); assert.equal(got[2]!.body.args.activity, null); assert.match(got[3]!.body.args.activity.details, /skins/);
  refuse = true; d.set({ enabled: true, appId: '123456789012345679', model: '' }); await wait(() => d.state === 'bad-id');
  d.set({ enabled: false, appId: '', model: '' }); assert.equal(d.state, 'off'); server.close();
});
test('mise à jour : seule une version signée avec la bonne clé est acceptée', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519'), other = generateKeyPairSync('ed25519').publicKey;
  const b64 = (k: typeof publicKey): string => k.export({ type: 'spki', format: 'der' }).toString('base64'), key = b64(publicKey);
  const file = { url: 'a.exe', sha512: 'abc' }, info = { version: '1.9.1', files: [file], signature: sign(null, signedText('1.9.1', 'abc'), privateKey).toString('base64') };
  assert.ok(trusted(info, key));
  assert.ok(!trusted(info, b64(other)));
  assert.ok(!trusted({ ...info, version: '1.9.2' }, key));
  assert.ok(!trusted({ ...info, files: [{ ...file, sha512: 'abd' }] }, key));
  assert.ok(!trusted({ ...info, files: [file, file] }, key));
  assert.ok(!trusted({ version: '1.9.1', files: [file] }, key));
});
