// src/main/gameFiles.ts
import * as fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import * as path from "node:path";

// src/core/errors.ts
var ModelError = class extends Error {
  constructor(title, message, hint = "") {
    super(message);
    this.title = title;
    this.hint = hint;
    this.name = "ModelError";
  }
  title;
  hint;
};

// src/core/binary.ts
var ascii = new TextDecoder("windows-1252");
var BinaryReader = class {
  constructor(bytes, label) {
    this.bytes = bytes;
    this.label = label;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.length = bytes.byteLength;
  }
  bytes;
  label;
  view;
  length;
  /** Vérifie qu'un bloc est entièrement contenu dans le fichier. */
  need(offset, size) {
    if (!(offset >= 0 && size >= 0 && offset + size <= this.length)) {
      throw new ModelError(
        "Fichier endommag\xE9 ou incomplet",
        `Le fichier ${this.label} s'arr\xEAte avant la fin attendue de ses donn\xE9es.`,
        "R\xE9cup\xE9rez une nouvelle copie du fichier : celle-ci est probablement tronqu\xE9e."
      );
    }
  }
  /** Vérifie un tableau et renvoie son nombre d'éléments. */
  table(offset, count2, stride) {
    if (count2 === 0) return 0;
    this.need(offset, count2 * stride);
    return count2;
  }
  u8(o) {
    this.need(o, 1);
    return this.view.getUint8(o);
  }
  u16(o) {
    this.need(o, 2);
    return this.view.getUint16(o, true);
  }
  i16(o) {
    this.need(o, 2);
    return this.view.getInt16(o, true);
  }
  u32(o) {
    this.need(o, 4);
    return this.view.getUint32(o, true);
  }
  i32(o) {
    this.need(o, 4);
    return this.view.getInt32(o, true);
  }
  f32(o) {
    this.need(o, 4);
    return this.view.getFloat32(o, true);
  }
  floats(o, n) {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getFloat32(o + i * 4, true));
  }
  ints(o, n) {
    this.need(o, n * 4);
    return Array.from({ length: n }, (_, i) => this.view.getInt32(o + i * 4, true));
  }
  vec3(o) {
    return this.floats(o, 3);
  }
  quat(o) {
    return this.floats(o, 4);
  }
  /** Chaîne terminée par un octet nul. */
  cstr(o, max = 1024) {
    if (o < 0 || o >= this.length) return "";
    let end = o;
    const limit = Math.min(this.length, o + max);
    while (end < limit && this.bytes[end] !== 0) end++;
    return ascii.decode(this.bytes.subarray(o, end));
  }
};
var decodeText = (bytes) => bytes[0] === 255 && bytes[1] === 254 ? new TextDecoder("utf-16le").decode(bytes) : new TextDecoder("utf-8").decode(bytes);

// src/core/keyvalues.ts
function parseKeyValues(text) {
  let i = 0;
  const n = text.length;
  function token() {
    for (; ; ) {
      while (i < n && (text.charCodeAt(i) <= 32 || text[i] === "\uFEFF")) i++;
      if (text[i] === "/" && text[i + 1] === "/") {
        while (i < n && text[i] !== "\n") i++;
        continue;
      }
      if (text[i] === "/" && text[i + 1] === "*") {
        const e = text.indexOf("*/", i);
        i = e < 0 ? n : e + 2;
        continue;
      }
      break;
    }
    if (i >= n) return null;
    const c = text[i];
    if (c === "{" || c === "}") {
      i++;
      return { text: c, quoted: false };
    }
    if (c === '"') {
      const end = text.indexOf('"', i + 1), stop = end < 0 ? n : end;
      const s = text.slice(i + 1, stop);
      i = stop + 1;
      return { text: s, quoted: true };
    }
    const from = i;
    while (i < n && text.charCodeAt(i) > 32 && !'{}"'.includes(text[i])) i++;
    return { text: text.slice(from, i), quoted: false };
  }
  function block(depth) {
    const out = [];
    for (; ; ) {
      const key = token();
      if (!key || key.text === "}" && !key.quoted) return out;
      if (key.text === "{" && !key.quoted) {
        if (depth < 64) out.push(["", block(depth + 1)]);
        continue;
      }
      let save = i;
      let value = token();
      if (value && !value.quoted && /^\[.*\]$/.test(value.text)) {
        save = i;
        value = token();
      }
      if (!value) {
        out.push([key.text, ""]);
        return out;
      }
      if (!value.quoted && value.text === "{") out.push([key.text, depth < 64 ? block(depth + 1) : []]);
      else if (!value.quoted && value.text === "}") {
        i = save;
        out.push([key.text, ""]);
      } else {
        out.push([key.text, value.text]);
        const back = i, cond = token();
        if (!cond || cond.quoted || !/^\[.*\]$/.test(cond.text)) i = back;
      }
    }
  }
  return block(0);
}

// src/core/vpk.ts
var VPK_IN_DIR = 32767;
var USEFUL = /* @__PURE__ */ new Set(["mdl", "vvd", "vtx", "phy", "ani", "vmt", "vtf"]);
function parseVpkIndex(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 12 || r.u32(0) !== 1437209140) throw new ModelError("Archive VPK illisible", `${label} n\u2019est pas une archive VPK valide.`);
  const version = r.u32(4), treeSize = r.u32(8);
  if (version !== 1 && version !== 2) throw new ModelError("Archive VPK incompatible", `${label} utilise la version ${version} du format VPK.`);
  let p = version === 1 ? 12 : 28;
  const dataOffset = p + treeSize;
  const entries = /* @__PURE__ */ new Map();
  const str = () => {
    const s = r.cstr(p, 4096);
    p += s.length + 1;
    return s;
  };
  for (let ext = str(); ext; ext = str()) {
    const keep = USEFUL.has(ext.toLowerCase());
    for (let dir = str(); dir; dir = str()) {
      const prefix = dir === " " ? "" : `${dir}/`;
      for (let name = str(); name; name = str()) {
        r.need(p, 18);
        const preloadLength = r.u16(p + 4);
        if (keep) entries.set(`${prefix}${name}.${ext}`.toLowerCase(), { archive: r.u16(p + 6), offset: r.u32(p + 8), length: r.u32(p + 12), preloadOffset: p + 18, preloadLength });
        p += 18 + preloadLength;
      }
    }
  }
  return { entries, dataOffset };
}

// src/main/gameFiles.ts
var child = (kv, key) => kv.find((e) => e[0].toLowerCase() === key.toLowerCase() && typeof e[1] !== "string")?.[1] ?? [];
var isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
var toGame = (p) => p.toLowerCase().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
var VpkArchive = class _VpkArchive {
  constructor(file, index, dir) {
    this.file = file;
    this.index = index;
    this.dir = dir;
  }
  file;
  index;
  dir;
  static async open(file) {
    const dir = await fs.readFile(file);
    return new _VpkArchive(file, parseVpkIndex(dir, path.basename(file)), dir);
  }
  has(p) {
    return this.index.entries.has(p);
  }
  paths() {
    return this.index.entries.keys();
  }
  async read(p) {
    const e = this.index.entries.get(p);
    if (!e) return null;
    const out = new Uint8Array(e.preloadLength + e.length);
    out.set(this.dir.subarray(e.preloadOffset, e.preloadOffset + e.preloadLength));
    if (e.length === 0) return out;
    if (e.archive === VPK_IN_DIR) {
      const at = this.index.dataOffset + e.offset;
      out.set(this.dir.subarray(at, at + e.length), e.preloadLength);
      return out;
    }
    const part2 = this.file.replace(/_dir\.vpk$/i, `_${String(e.archive).padStart(3, "0")}.vpk`);
    const h = await fs.open(part2, "r");
    try {
      const { bytesRead } = await h.read(out, e.preloadLength, e.length, e.offset);
      if (bytesRead !== e.length) throw new ModelError("Archive du jeu incompl\xE8te", `${path.basename(part2)} est tronqu\xE9e.`, "V\xE9rifiez l\u2019int\xE9grit\xE9 des fichiers du jeu dans Steam.");
    } finally {
      await h.close();
    }
    return out;
  }
};
var GameFiles = class _GameFiles {
  mounts = [];
  userRoots = [];
  /** Problèmes rencontrés en ouvrant les archives du jeu. */
  warnings = [];
  gameDir = "";
  /** Dossiers supplémentaires de l'utilisateur, fouillés comme des contenus de jeu. */
  setUserRoots(roots) {
    this.looseTextures = null;
    this.userRoots = roots.filter((r) => isDir(path.join(r, "materials")) || isDir(path.join(r, "models")));
  }
  /** Accepte le dossier d'installation ou son sous-dossier « cstrike ». Renvoie le dossier normalisé, ou null. */
  static normalizeGameDir(dir) {
    for (const d of [dir, path.dirname(dir)]) if (existsSync(path.join(d, "cstrike", "gameinfo.txt"))) return d;
    return null;
  }
  async mountGame(dir) {
    this.mounts = [];
    this.warnings = [];
    this.looseTextures = null;
    this.gameDir = dir;
    if (!dir) return;
    const mod = path.join(dir, "cstrike");
    const info = parseKeyValues(decodeText(await fs.readFile(path.join(mod, "gameinfo.txt"))));
    const searchPaths = child(child(child(info, "GameInfo"), "FileSystem"), "SearchPaths");
    const seen = /* @__PURE__ */ new Set();
    const mountDir = (root) => {
      if (!seen.has(root.toLowerCase()) && isDir(root)) {
        seen.add(root.toLowerCase());
        this.mounts.push({ kind: "dir", root });
      }
    };
    const mountVpk = async (file) => {
      const real = existsSync(file) ? file : file.replace(/\.vpk$/i, "_dir.vpk");
      if (seen.has(real.toLowerCase()) || !existsSync(real)) return;
      seen.add(real.toLowerCase());
      try {
        this.mounts.push({ kind: "vpk", archive: await VpkArchive.open(real) });
      } catch (e) {
        this.warnings.push(`${path.basename(real)} : ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    for (const [, value] of searchPaths) {
      if (typeof value !== "string") continue;
      const p = value.includes("|gameinfo_path|") ? path.join(mod, value.replace("|gameinfo_path|", "")) : path.join(dir, value.replace("|all_source_engine_paths|", ""));
      if (p.endsWith("*")) {
        const parent = path.dirname(p);
        if (!isDir(parent)) continue;
        for (const e of (await fs.readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.isDirectory()) mountDir(path.join(parent, e.name));
          else if (/\.vpk$/i.test(e.name) && !/_\d{3}\.vpk$/i.test(e.name)) await mountVpk(path.join(parent, e.name));
        }
      } else if (/\.vpk$/i.test(p)) await mountVpk(p);
      else mountDir(path.resolve(p));
    }
  }
  async read(ref) {
    if (ref.kind === "disk") {
      try {
        return { ref, data: await fs.readFile(ref.path) };
      } catch (e) {
        const code = e.code;
        if (code === "ENOENT") throw new ModelError("Fichier introuvable", `${ref.path} n\u2019existe plus \xE0 cet emplacement.`, "Il a peut-\xEAtre \xE9t\xE9 d\xE9plac\xE9, renomm\xE9 ou supprim\xE9.");
        if (code === "EACCES" || code === "EPERM" || code === "EBUSY") throw new ModelError("Fichier inaccessible", `Windows refuse la lecture de ${ref.path}.`, "Fermez le programme qui l\u2019utilise ou v\xE9rifiez vos droits d\u2019acc\xE8s.");
        throw e;
      }
    }
    const m = this.mounts.find((x) => x.kind === "vpk" && x.archive.file.toLowerCase() === ref.archive.toLowerCase());
    const archive = m?.kind === "vpk" ? m.archive : existsSync(ref.archive) ? await VpkArchive.open(ref.archive) : null;
    const data = await archive?.read(toGame(ref.path));
    if (!data) throw new ModelError("Fichier introuvable", `${ref.path} n\u2019est plus pr\xE9sent dans les archives du jeu.`, "V\xE9rifiez le dossier de Counter-Strike: Source dans les param\xE8tres.");
    return { ref, data };
  }
  async sibling(ref, name) {
    const next = ref.kind === "disk" ? { kind: "disk", path: path.join(path.dirname(ref.path), name) } : { kind: "vpk", archive: ref.archive, path: toGame(path.posix.join(path.posix.dirname(ref.path), name)) };
    return this.tryRead(next);
  }
  async tryRead(ref) {
    if (ref.kind === "disk") {
      try {
        return { ref, data: await fs.readFile(ref.path) };
      } catch {
        return null;
      }
    }
    const m = this.mounts.find((x) => x.kind === "vpk" && x.archive.file === ref.archive);
    if (m?.kind !== "vpk" || !m.archive.has(ref.path)) return null;
    return this.read(ref);
  }
  /** Racines de contenu déduites de l'emplacement du modèle (dossiers contenant models/ ou materials/). */
  static contextRoots(ref) {
    if (ref.kind !== "disk") return [];
    const roots = [];
    let dir = path.dirname(ref.path);
    for (let i = 0; i < 12; i++) {
      const parent = path.dirname(dir);
      if (path.basename(dir).toLowerCase() === "models") roots.push(parent);
      else if (isDir(path.join(dir, "materials"))) roots.push(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return [...new Set(roots)];
  }
  async resolve(gamePath2, context) {
    const p = toGame(gamePath2);
    if (p.split("/").includes("..")) return null;
    for (const root of [..._GameFiles.contextRoots(context), ...this.userRoots]) {
      const hit = await this.tryRead({ kind: "disk", path: path.join(root, p) });
      if (hit) return hit;
    }
    for (const m of this.mounts) {
      if (m.kind === "vpk") {
        if (m.archive.has(p)) return this.read({ kind: "vpk", archive: m.archive.file, path: p });
      } else {
        const hit = await this.tryRead({ kind: "disk", path: path.join(m.root, p) });
        if (hit) return hit;
      }
    }
    if (context.kind === "disk" && /\.(vmt|vtf)$/.test(p)) return this.sibling(context, path.posix.basename(p));
    return null;
  }
  looseTextures = null;
  /** Recherche des textures par nom dans le jeu et les dossiers ajoutés. */
  async searchTextures(query, limit) {
    const words = toGame(query).split(/\s+/).filter(Boolean), out = [];
    if (!words.length) return out;
    const add = (t) => {
      if (out.length < limit && words.every((w) => t.path.includes(w))) out.push(t);
    };
    this.looseTextures ??= (async () => {
      const roots = [...this.userRoots, ...this.mounts.flatMap((m) => m.kind === "dir" ? [m.root] : [])];
      const lists = await Promise.all(roots.map(async (root) => (await findFiles(path.join(root, "materials"), /\.vtf$/i, 5e4)).map((f) => ({ path: toGame(path.relative(root, f)), ref: { kind: "disk", path: f }, origin: root }))));
      return lists.flat();
    })();
    (await this.looseTextures).forEach(add);
    for (const m of this.mounts) if (m.kind === "vpk") {
      for (const p of m.archive.paths()) if (p.endsWith(".vtf")) add({ path: p, ref: { kind: "vpk", archive: m.archive.file, path: p }, origin: path.basename(m.archive.file) });
    }
    return out;
  }
  /** Tous les modèles du jeu (archives et dossiers), sans doublons. */
  async listModels() {
    const out = /* @__PURE__ */ new Map();
    for (const m of this.mounts) {
      if (m.kind === "vpk") {
        const origin = path.basename(m.archive.file).replace(/_dir\.vpk$/i, ".vpk");
        for (const p of m.archive.paths()) if (p.endsWith(".mdl") && !out.has(p)) out.set(p, { path: p, origin, ref: { kind: "vpk", archive: m.archive.file, path: p } });
      } else for (const file of await findModels(path.join(m.root, "models"), 5e4)) {
        const p = toGame(path.relative(m.root, file));
        if (!out.has(p)) out.set(p, { path: p, origin: path.relative(this.gameDir, m.root).replace(/\\/g, "/"), ref: { kind: "disk", path: file } });
      }
    }
    return [...out.values()].sort((a, b) => a.path < b.path ? -1 : 1);
  }
};
var findModels = (root, limit) => findFiles(root, /\.mdl$/i, limit);
async function findFiles(root, pattern, limit) {
  const out = [], queue = [root];
  while (queue.length && out.length < limit) {
    const batch = queue.splice(0, 32);
    const lists = await Promise.all(batch.map((d) => fs.readdir(d, { withFileTypes: true }).then((l) => ({ d, l }), () => ({ d, l: [] }))));
    for (const { d, l } of lists) for (const e of l) {
      if (e.isDirectory()) {
        if (!/^(node_modules|\$recycle\.bin|system volume information)$/i.test(e.name)) queue.push(path.join(d, e.name));
      } else if (pattern.test(e.name)) out.push(path.join(d, e.name));
    }
  }
  return out;
}

// src/core/mdl.ts
var MIN_VERSION = 44;
var MAX_VERSION = 49;
var gamePath = (s) => s.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
function range(n, f) {
  return Array.from({ length: n }, (_, i) => f(i));
}
function parseMdl(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 8 || r.cstr(0, 4) !== "IDST") {
    const magic = r.length >= 4 ? r.cstr(0, 4) : "";
    if (magic === "IDSQ" || magic === "IDPO") {
      throw new ModelError("Mod\xE8le d\u2019un autre moteur", `${label} est un mod\xE8le d\u2019un ancien moteur (GoldSrc ou Quake), pas du moteur Source.`, "Choisissez un mod\xE8le provenant de Counter-Strike: Source.");
    }
    throw new ModelError("Ce fichier n\u2019est pas un mod\xE8le Source", `${label} porte l\u2019extension .mdl mais son contenu n\u2019est pas un mod\xE8le 3D du moteur Source.`, "V\xE9rifiez que le fichier a \xE9t\xE9 t\xE9l\xE9charg\xE9 correctement.");
  }
  const version = r.i32(4);
  if (version < MIN_VERSION || version > MAX_VERSION) {
    const from = version === 10 ? "Counter-Strike 1.6 / Half-Life (GoldSrc)" : version > MAX_VERSION ? "un jeu plus r\xE9cent que Counter-Strike: Source" : "une version pr\xE9liminaire du moteur Source";
    throw new ModelError("Version de mod\xE8le incompatible", `${label} utilise la version ${version} du format MDL, qui correspond \xE0 ${from}.`, `Ce logiciel lit les versions ${MIN_VERSION} \xE0 ${MAX_VERSION}, utilis\xE9es par Counter-Strike: Source.`);
  }
  r.need(0, 408);
  const pair2 = (o) => [r.i32(o), r.i32(o + 4)];
  const list2 = (o, stride, f) => {
    const [n, at] = pair2(o);
    r.table(at, n, stride);
    return range(n, (i) => f(at + i * stride, i));
  };
  const bones = list2(156, 216, (o, index) => ({
    index,
    name: r.cstr(o + r.i32(o)),
    parent: r.i32(o + 4),
    pos: r.vec3(o + 32),
    quat: r.quat(o + 44),
    rot: r.vec3(o + 60),
    posScale: r.vec3(o + 72),
    rotScale: r.vec3(o + 84),
    poseToBone: r.floats(o + 96, 12),
    alignment: r.quat(o + 144),
    flags: r.i32(o + 160),
    procType: r.i32(o + 164),
    procOffset: r.i32(o + 168) ? o + r.i32(o + 168) : 0,
    physicsBone: r.i32(o + 172),
    surfaceProp: r.i32(o + 176) ? r.cstr(o + r.i32(o + 176)) : ""
  }));
  for (const b of bones) {
    if (b.parent >= b.index) throw new ModelError("Squelette invalide", `L\u2019os \xAB\xA0${b.name}\xA0\xBB de ${label} est rattach\xE9 \xE0 un os plac\xE9 apr\xE8s lui.`, "Le fichier est probablement endommag\xE9.");
  }
  const hitboxSets = list2(172, 12, (o) => {
    const at = o + r.i32(o + 8), n = r.i32(o + 4);
    r.table(at, n, 68);
    return {
      name: r.cstr(o + r.i32(o)),
      boxes: range(n, (i) => {
        const h = at + i * 68, nameAt = r.i32(h + 32);
        return { bone: r.i32(h), group: r.i32(h + 4), min: r.vec3(h + 8), max: r.vec3(h + 20), name: nameAt ? r.cstr(h + nameAt) : "" };
      })
    };
  });
  const animations = list2(180, 100, (o) => ({
    offset: o,
    name: r.cstr(o + r.i32(o + 4)),
    fps: r.f32(o + 8),
    flags: r.i32(o + 12),
    numFrames: r.i32(o + 16),
    animBlock: r.i32(o + 52),
    animIndex: r.i32(o + 56),
    numLocalHierarchy: r.i32(o + 72),
    sectionIndex: r.i32(o + 80),
    sectionFrames: r.i32(o + 84),
    // Les sections de la version 45 sont incompatibles : le moteur les désactive aussi.
    disabled: version < 46 && r.i32(o + 84) !== 0
  }));
  const sequences = list2(188, 212, (o) => {
    const groupSize = pair2(o + 68);
    const nBlends = Math.max(1, groupSize[0]) * Math.max(1, groupSize[1]);
    const blendAt = o + r.i32(o + 60), weightAt = o + r.i32(o + 156), keyAt = r.i32(o + 160);
    r.table(blendAt, nBlends, 2);
    const evAt = o + r.i32(o + 28), layerAt = o + r.i32(o + 152);
    return {
      name: r.cstr(o + r.i32(o + 4)),
      activity: r.cstr(o + r.i32(o + 8)),
      flags: r.i32(o + 12),
      events: range(r.table(evAt, r.i32(o + 24), 80), (i) => {
        const e = evAt + i * 80, n = r.i32(e + 76);
        return { cycle: r.f32(e), event: r.i32(e + 4), options: r.cstr(e + 12, 64), name: n ? r.cstr(e + n) : "" };
      }),
      groupSize,
      blends: range(nBlends, (i) => r.i16(blendAt + i * 2)),
      paramIndex: pair2(o + 76),
      paramStart: r.floats(o + 84, 2),
      paramEnd: r.floats(o + 92, 2),
      fadeIn: r.f32(o + 104),
      fadeOut: r.f32(o + 108),
      autoLayers: range(r.table(layerAt, r.i32(o + 148), 24), (i) => {
        const l = layerAt + i * 24;
        return { sequence: r.i16(l), pose: r.i16(l + 2), flags: r.i32(l + 4), start: r.f32(l + 8), peak: r.f32(l + 12), tail: r.f32(l + 16), end: r.f32(l + 20) };
      }),
      weights: bones.length ? r.floats(weightAt, bones.length) : [],
      poseKeys: keyAt ? r.floats(o + keyAt, groupSize[0] + groupSize[1]) : null,
      cyclePoseIndex: r.i32(o + 180),
      numIkRules: r.i32(o + 144),
      numIkLocks: r.i32(o + 164)
    };
  });
  const textures = list2(204, 64, (o) => ({ name: gamePath(r.cstr(o + r.i32(o))) }));
  const textureDirs = list2(212, 4, (o) => gamePath(r.cstr(r.i32(o))));
  const numRef = r.i32(220), numFam = r.i32(224), skinAt = r.i32(228);
  r.table(skinAt, numRef * numFam, 2);
  const skins = range(numFam, (f) => range(numRef, (i) => r.i16(skinAt + (f * numRef + i) * 2)));
  const bodyParts = list2(232, 16, (o) => {
    const n = r.i32(o + 4), at = o + r.i32(o + 12);
    r.table(at, n, 148);
    return {
      name: r.cstr(o + r.i32(o)),
      base: r.i32(o + 8),
      models: range(n, (i) => {
        const m = at + i * 148, meshAt = m + r.i32(m + 76), nm = r.i32(m + 72);
        r.table(meshAt, nm, 116);
        return {
          name: r.cstr(m, 64),
          numVertices: r.i32(m + 80),
          vertexStart: r.i32(m + 84) / 48,
          tangentStart: r.i32(m + 88) / 16,
          eyeballs: range(r.table(m + r.i32(m + 104), r.i32(m + 100), 172), (k) => {
            const e = m + r.i32(m + 104) + k * 172;
            return { bone: r.i32(e + 4), origin: r.vec3(e + 8), radius: r.f32(e + 24), up: r.vec3(e + 28), forward: r.vec3(e + 40), irisScale: r.f32(e + 60) };
          }),
          meshes: range(nm, (k) => {
            const h = meshAt + k * 116;
            return { material: r.i32(h), numVertices: r.i32(h + 8), vertexOffset: r.i32(h + 12), numFlexes: r.i32(h + 16), materialType: r.i32(h + 24), materialParam: r.i32(h + 28), center: r.vec3(h + 36) };
          })
        };
      })
    };
  });
  const attachments = list2(240, 92, (o) => ({ name: r.cstr(o + r.i32(o)), bone: r.i32(o + 8), local: r.floats(o + 12, 12) }));
  const poseParameters = list2(300, 20, (o) => ({ name: r.cstr(o + r.i32(o)), start: r.f32(o + 8), end: r.f32(o + 12), loop: r.f32(o + 16) }));
  const includeModels = list2(336, 8, (o) => gamePath(r.cstr(o + r.i32(o + 4))));
  const [numBlocks, blockAt] = pair2(352);
  r.table(blockAt, numBlocks, 8);
  const kvSize = r.i32(316);
  return {
    reader: r,
    version,
    checksum: r.i32(8) >>> 0,
    name: gamePath(r.cstr(12, 64)),
    length: r.i32(76),
    eyePosition: r.vec3(80),
    hullMin: r.vec3(104),
    hullMax: r.vec3(116),
    viewMin: r.vec3(128),
    viewMax: r.vec3(140),
    flags: r.i32(152),
    mass: r.f32(328),
    contents: r.i32(332),
    surfaceProp: r.i32(308) ? r.cstr(r.i32(308)) : "",
    keyValues: kvSize > 0 ? r.cstr(r.i32(312), kvSize) : "",
    bones,
    hitboxSets,
    attachments,
    animations,
    sequences,
    poseParameters,
    textures,
    textureDirs,
    skins,
    bodyParts,
    includeModels,
    animBlockName: numBlocks > 0 ? gamePath(r.cstr(r.i32(348))) : "",
    animBlocks: range(numBlocks, (i) => ({ start: r.i32(blockAt + i * 8), end: r.i32(blockAt + i * 8 + 4) })),
    numBoneControllers: r.i32(164),
    numFlexDescs: r.i32(260),
    numFlexControllers: r.i32(268),
    numIkChains: r.i32(284)
  };
}

// src/core/vvd.ts
function parseVvd(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== "IDSV") {
    throw new ModelError("Fichier de sommets illisible", `${label} n\u2019est pas un fichier VVD valide.`, "R\xE9cup\xE9rez une nouvelle copie du mod\xE8le avec tous ses fichiers.");
  }
  const version = r.i32(4);
  if (version !== 4) throw new ModelError("Version VVD incompatible", `${label} utilise la version ${version} du format VVD (version attendue : 4).`);
  const numLods = r.i32(12);
  const lodVertexCounts = r.ints(16, 8).slice(0, Math.max(1, numLods));
  const numFixups = r.i32(48), fixupAt = r.i32(52), vertexAt = r.i32(56), tangentAt = r.i32(60);
  const runs = [];
  if (numFixups > 0) {
    r.table(fixupAt, numFixups, 12);
    for (let i = 0; i < numFixups; i++) runs.push([r.i32(fixupAt + i * 12 + 4), r.i32(fixupAt + i * 12 + 8)]);
  } else runs.push([0, lodVertexCounts[0]]);
  const count2 = runs.reduce((n, run) => n + run[1], 0);
  const positions = new Float32Array(count2 * 3), normals = new Float32Array(count2 * 3), uvs = new Float32Array(count2 * 2);
  const boneIndices = new Uint8Array(count2 * 4), boneWeights = new Float32Array(count2 * 4);
  const hasTangents = tangentAt > 0 && tangentAt < r.length;
  const tangents = hasTangents ? new Float32Array(count2 * 4) : null;
  const sourceIndex = new Uint32Array(count2);
  let v = 0;
  for (const [source, n] of runs) {
    r.need(vertexAt + source * 48, n * 48);
    if (hasTangents) r.need(tangentAt + source * 16, n * 16);
    for (let i = 0; i < n; i++, v++) {
      const o = vertexAt + (source + i) * 48;
      sourceIndex[v] = source + i;
      const influences = Math.min(3, r.view.getUint8(o + 15));
      let total2 = 0;
      for (let k = 0; k < influences; k++) {
        const w = r.view.getFloat32(o + k * 4, true);
        boneWeights[v * 4 + k] = w;
        boneIndices[v * 4 + k] = r.view.getUint8(o + 12 + k);
        total2 += w;
      }
      if (total2 > 0) for (let k = 0; k < influences; k++) boneWeights[v * 4 + k] /= total2;
      else boneWeights[v * 4] = 1;
      for (let k = 0; k < 3; k++) {
        positions[v * 3 + k] = r.view.getFloat32(o + 16 + k * 4, true);
        normals[v * 3 + k] = r.view.getFloat32(o + 28 + k * 4, true);
      }
      uvs[v * 2] = r.view.getFloat32(o + 40, true);
      uvs[v * 2 + 1] = r.view.getFloat32(o + 44, true);
      if (tangents) for (let k = 0; k < 4; k++) tangents[v * 4 + k] = r.view.getFloat32(tangentAt + (source + i) * 16 + k * 4, true);
    }
  }
  return { version, checksum: r.u32(8), numLods, lodVertexCounts, count: count2, positions, normals, uvs, tangents, boneIndices, boneWeights, sourceIndex, vertexStart: vertexAt };
}

// src/core/vtx.ts
var STRIP_IS_TRISTRIP = 2;
function parseVtx(bytes, label, mdlVersion) {
  const r = new BinaryReader(bytes, label);
  r.need(0, 36);
  const version = r.i32(0);
  if (version !== 7) throw new ModelError("Version VTX incompatible", `${label} utilise la version ${version} du format VTX (version attendue : 7).`, "Ce mod\xE8le a \xE9t\xE9 compil\xE9 pour un autre jeu.");
  try {
    return read(r, 25, 27);
  } catch (e) {
    if (mdlVersion < 49) throw e;
    return read(r, 33, 35);
  }
}
function read(r, groupSize, stripSize) {
  const numLods = r.i32(20), numParts = r.i32(28), partAt = r.i32(32);
  r.table(partAt, numParts, 8);
  const bodyParts = [];
  for (let p = 0; p < numParts; p++) {
    const po = partAt + p * 8, nModels = r.i32(po), modelAt = po + r.i32(po + 4);
    r.table(modelAt, nModels, 8);
    const models = [];
    for (let m = 0; m < nModels; m++) {
      const mo = modelAt + m * 8, nLods = r.i32(mo), lodAt = mo + r.i32(mo + 4);
      r.table(lodAt, nLods, 12);
      const lods = [];
      for (let l = 0; l < nLods; l++) {
        const lo = lodAt + l * 12, nMeshes = r.i32(lo), meshAt = lo + r.i32(lo + 4);
        r.table(meshAt, nMeshes, 9);
        const meshes = [];
        for (let k = 0; k < nMeshes; k++) {
          const o = meshAt + k * 9;
          meshes.push(readMesh(r, o + r.i32(o + 4), r.i32(o), groupSize, stripSize));
        }
        lods.push({ switchPoint: r.f32(lo + 8), meshes });
      }
      models.push(lods);
    }
    bodyParts.push(models);
  }
  return { version: r.i32(0), checksum: r.u32(16), numLods, bodyParts };
}
function readMesh(r, at, count2, groupSize, stripSize) {
  r.table(at, count2, groupSize);
  const out = [];
  for (let g = 0; g < count2; g++) {
    const o = at + g * groupSize;
    const nVerts = r.i32(o), vertAt = o + r.i32(o + 4), nIdx = r.i32(o + 8), idxAt = o + r.i32(o + 12), nStrips = r.i32(o + 16), stripAt = o + r.i32(o + 20);
    r.table(vertAt, nVerts, 9);
    r.table(idxAt, nIdx, 2);
    r.table(stripAt, nStrips, stripSize);
    const vertex = (i) => {
      const local = r.u16(idxAt + i * 2);
      if (local >= nVerts) throw new ModelError("G\xE9om\xE9trie invalide", `${r.label} contient un triangle qui utilise un sommet inexistant.`, "Le fichier est probablement endommag\xE9.");
      return r.u16(vertAt + local * 9 + 4);
    };
    for (let s = 0; s < nStrips; s++) {
      const so = stripAt + s * stripSize, n = r.i32(so), first = r.i32(so + 4), flags = r.u8(so + 18);
      if (flags & STRIP_IS_TRISTRIP) {
        for (let i = 0; i + 2 < n; i++) {
          const a = vertex(first + i), b = vertex(first + i + 1), c = vertex(first + i + 2);
          if (a !== b && b !== c && a !== c) out.push(...i & 1 ? [b, a, c] : [a, b, c]);
        }
      } else for (let i = 0; i < n; i++) out.push(vertex(first + i));
    }
  }
  return Uint32Array.from(out);
}

// src/core/phy.ts
var INCHES_PER_METER = 39.3700787;
function parsePhy(bytes, label) {
  const r = new BinaryReader(bytes, label);
  const headerSize = r.i32(0), count2 = r.i32(8);
  if (headerSize !== 16 || count2 < 0 || count2 > 4096) throw new ModelError("Fichier physique illisible", `${label} n\u2019est pas un fichier PHY valide.`);
  const solids = [];
  let at = headerSize;
  for (let i = 0; i < count2; i++) {
    const size = r.i32(at), start = at + 4;
    r.need(start, size);
    solids.push({ index: i, name: "", parent: "", mass: 0, surfaceProp: "", ...readSurface(r, start, size) });
    at = start + size;
  }
  let numConstraints = 0, totalMass = 0;
  const text = at < r.length ? r.cstr(at, r.length - at) : "";
  for (const [key, value] of parseKeyValues(text)) {
    if (typeof value === "string") continue;
    const get = (k) => {
      const v = value.find((e) => e[0].toLowerCase() === k)?.[1];
      return typeof v === "string" ? v : "";
    };
    if (key === "solid") {
      const s = solids[Number(get("index"))];
      if (s) Object.assign(s, { name: get("name"), parent: get("parent"), mass: Number(get("mass")) || 0, surfaceProp: get("surfaceprop") });
    } else if (key === "ragdollconstraint") numConstraints++;
    else if (key === "editparams") totalMass = Number(get("totalmass")) || 0;
  }
  return { checksum: r.u32(12), solids, numConstraints, totalMass: totalMass || solids.reduce((m, s) => m + s.mass, 0) };
}
function readSurface(r, start, size) {
  const isVphy = size >= 8 && r.cstr(start, 4) === "VPHY";
  if (isVphy && r.i16(start + 6) !== 0) return { triangles: new Float32Array(0), numConvex: 0 };
  const surface = start + (isVphy ? 28 : 0);
  if (surface + 48 > start + size) return { triangles: new Float32Array(0), numConvex: 0 };
  const out = [];
  let numConvex = 0;
  const stack = [surface + r.i32(surface + 32)];
  let guard = 0;
  while (stack.length && guard++ < 1e5) {
    const node = stack.pop();
    const right = r.i32(node), ledgeOffset = r.i32(node + 4);
    if (right !== 0) {
      stack.push(node + right, node + 28);
      continue;
    }
    const ledge = node + ledgeOffset, points = ledge + r.i32(ledge), n = r.i16(ledge + 12);
    r.table(ledge + 16, n, 16);
    numConvex++;
    for (let t = 0; t < n; t++) {
      for (let e = 0; e < 3; e++) {
        const p = points + (r.u32(ledge + 16 + t * 16 + 4 + e * 4) & 65535) * 16;
        const x = r.f32(p), y = r.f32(p + 4), z = r.f32(p + 8);
        out.push(x * INCHES_PER_METER, z * INCHES_PER_METER, -y * INCHES_PER_METER);
      }
    }
  }
  return { triangles: Float32Array.from(out), numConvex };
}

// src/core/provider.ts
var refPath = (r) => r.kind === "disk" ? r.path : `${r.archive}\\${r.path.replace(/\//g, "\\")}`;
var refName = (r) => r.path.split(/[\\/]/).pop() ?? r.path;

// src/core/model.ts
var VTX_SUFFIXES = [".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx"];
var asError = (e) => e instanceof ModelError ? e : { title: "Erreur de lecture", message: e instanceof Error ? e.message : String(e) };
async function loadModel(provider, ref) {
  const hit = await provider.read(ref);
  const label = refName(ref), base = label.replace(/\.mdl$/i, "");
  const mdl = parseMdl(hit.data, label);
  const files2 = [], diagnostics = [];
  const record = (kind, h, name, optional, note = "", status = h ? "ok" : "absent") => {
    files2.push({ kind, name: h ? refName(h.ref) : name, path: h ? refPath(h.ref) : "", size: h?.data.length ?? 0, status, optional, note });
  };
  record("MDL", hit, label, false);
  const gameBase = `models/${mdl.name.toLowerCase().replace(/^models\//, "").replace(/\.mdl$/, "")}`;
  const find = async (suffix) => await provider.sibling(ref, base + suffix) ?? await provider.resolve(gameBase + suffix, ref);
  const hasMeshes = mdl.bodyParts.some((b) => b.models.some((m) => m.meshes.length > 0));
  let vvd = null, vtx = null, phy = null;
  if (hasMeshes) {
    const vvdHit = await find(".vvd");
    let vtxHit = null;
    for (const s of VTX_SUFFIXES) if (vtxHit = await find(s)) break;
    const missing = [!vvdHit && `${base}.vvd (sommets)`, !vtxHit && `${base}.dx90.vtx (triangles)`].filter(Boolean);
    if (missing.length) {
      throw new ModelError(
        missing.length > 1 ? "Fichiers associ\xE9s manquants" : "Fichier associ\xE9 manquant",
        `Le fichier .mdl ne contient pas la forme du mod\xE8le \xE0 lui seul. Il manque : ${missing.join(" et ")}.`,
        `Placez ${missing.length > 1 ? "ces fichiers" : "ce fichier"} dans le m\xEAme dossier que ${label}, puis rouvrez le mod\xE8le.`
      );
    }
    vvd = parseVvd(vvdHit.data, refName(vvdHit.ref));
    vtx = parseVtx(vtxHit.data, refName(vtxHit.ref), mdl.version);
    record("VVD", vvdHit, "", false);
    record("VTX", vtxHit, "", false);
    for (const [f, h] of [[vvd, vvdHit], [vtx, vtxHit]]) {
      if (f.checksum !== mdl.checksum) {
        diagnostics.push({ severity: "avertissement", title: "Fichiers de versions diff\xE9rentes", detail: `${refName(h.ref)} n\u2019a pas \xE9t\xE9 compil\xE9 en m\xEAme temps que ${label}. L\u2019affichage peut \xEAtre d\xE9form\xE9.` });
      }
    }
  } else {
    diagnostics.push({ severity: "info", title: "Mod\xE8le sans g\xE9om\xE9trie", detail: "Ce fichier ne contient que des animations : seul le squelette peut \xEAtre affich\xE9." });
  }
  const phyHit = await find(".phy");
  if (phyHit) {
    try {
      phy = parsePhy(phyHit.data, refName(phyHit.ref));
      record("PHY", phyHit, "", true);
    } catch (e) {
      record("PHY", phyHit, "", true, asError(e).message, "invalide");
      diagnostics.push({ severity: "avertissement", title: "Donn\xE9es physiques illisibles", detail: asError(e).message });
    }
  } else record("PHY", null, `${base}.phy`, true, "Facultatif : ce mod\xE8le n\u2019a pas de collisions propres.");
  const animSources = [];
  const seen = /* @__PURE__ */ new Set();
  const addSource = async (m, sourceRef, sourceLabel, isMain) => {
    let ani = null;
    if (m.animBlocks.length > 1) {
      const aniHit = (isMain ? await provider.sibling(sourceRef, `${base}.ani`) : null) ?? await provider.resolve(m.animBlockName, ref);
      ani = aniHit?.data ?? null;
      record("ANI", aniHit, m.animBlockName.split("/").pop() ?? "", false);
      if (!aniHit) diagnostics.push({ severity: "avertissement", title: "Animations externes manquantes", detail: `Le fichier ${m.animBlockName} est introuvable : certaines animations resteront fig\xE9es.` });
    }
    animSources.push({ mdl: m, ani, label: sourceLabel });
    for (const include of m.includeModels) {
      const key = include.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const inc = await provider.resolve(key, ref);
      if (!inc) {
        record("MDL", null, include, false, "Animations partag\xE9es");
        diagnostics.push({ severity: "avertissement", title: "Animations partag\xE9es introuvables", detail: `Ce mod\xE8le emprunte ses animations \xE0 ${include}. Indiquez le dossier de Counter-Strike: Source dans les param\xE8tres pour les retrouver.` });
        continue;
      }
      try {
        const parsed = parseMdl(inc.data, refName(inc.ref));
        record("MDL", inc, "", false, "Animations partag\xE9es");
        await addSource(parsed, inc.ref, include, false);
      } catch (e) {
        record("MDL", inc, "", false, asError(e).message, "invalide");
        diagnostics.push({ severity: "avertissement", title: "Animations partag\xE9es illisibles", detail: asError(e).message });
      }
    }
  };
  await addSource(mdl, ref, label, true);
  return { ref, mdl, vvd, vtx, phy, animSources, files: files2, diagnostics };
}

// src/animation/virtualModel.ts
var SEQ_LOOPING = 1;
var SEQ_DELTA = 4;
var SEQ_AUTOPLAY = 8;
var SEQ_POST = 16;
var SEQ_CYCLEPOSE = 128;
var SEQ_REALTIME = 256;
var SEQ_LOCAL = 512;
var SEQ_OVERRIDE = 2048;
function buildVirtualModel(sources) {
  const main = sources[0].mdl, bones = main.bones;
  const byName = new Map(bones.map((b) => [b.name.toLowerCase(), b.index]));
  const sequences = [], poseParameters = [];
  const seqByName = /* @__PURE__ */ new Map(), poseByName = /* @__PURE__ */ new Map();
  const groups = sources.map((source, g) => {
    const toMaster = Int16Array.from(source.mdl.bones, (b) => g === 0 ? b.index : byName.get(b.name.toLowerCase()) ?? -1);
    const fromMaster = new Int16Array(bones.length).fill(-1);
    toMaster.forEach((m, local) => {
      if (m >= 0) fromMaster[m] = local;
    });
    const poseMap = source.mdl.poseParameters.map((p) => {
      const key = p.name.toLowerCase();
      let i = poseByName.get(key);
      if (i === void 0) {
        i = poseParameters.push(p) - 1;
        poseByName.set(key, i);
      }
      return i;
    });
    const group = { source, toMaster, fromMaster, poseMap, sequenceMap: [] };
    group.sequenceMap = source.mdl.sequences.map((desc) => {
      const key = desc.name.toLowerCase(), existing = seqByName.get(key);
      if (existing !== void 0) {
        if (sequences[existing].desc.flags & SEQ_OVERRIDE) sequences[existing] = { index: existing, desc, group };
        return existing;
      }
      const index = sequences.length;
      sequences.push({ index, desc, group });
      seqByName.set(key, index);
      return index;
    });
    return group;
  });
  return { mdl: main, bones, groups, sequences, poseParameters };
}
function sequenceAnims(seq) {
  return seq.desc.blends.map((i) => seq.group.source.mdl.animations[i]).filter((a) => !!a);
}

// src/core/math.ts
function concat(a, ao, b, bo, out, oo) {
  for (let r = 0; r < 3; r++) {
    const a0 = a[ao + r * 4], a12 = a[ao + r * 4 + 1], a22 = a[ao + r * 4 + 2], a3 = a[ao + r * 4 + 3];
    out[oo + r * 4] = a0 * b[bo] + a12 * b[bo + 4] + a22 * b[bo + 8];
    out[oo + r * 4 + 1] = a0 * b[bo + 1] + a12 * b[bo + 5] + a22 * b[bo + 9];
    out[oo + r * 4 + 2] = a0 * b[bo + 2] + a12 * b[bo + 6] + a22 * b[bo + 10];
    out[oo + r * 4 + 3] = a0 * b[bo + 3] + a12 * b[bo + 7] + a22 * b[bo + 11] + a3;
  }
}
function invertRigid(m, mo, out, oo) {
  const x = m[mo + 3], y = m[mo + 7], z = m[mo + 11];
  for (let r = 0; r < 3; r++) {
    const c0 = m[mo + r], c1 = m[mo + 4 + r], c2 = m[mo + 8 + r];
    out[oo + r * 4] = c0;
    out[oo + r * 4 + 1] = c1;
    out[oo + r * 4 + 2] = c2;
    out[oo + r * 4 + 3] = -(c0 * x + c1 * y + c2 * z);
  }
}
function quatPosToMat(q, qo, p, po, out, oo) {
  const x = q[qo], y = q[qo + 1], z = q[qo + 2], w = q[qo + 3];
  out[oo] = 1 - 2 * y * y - 2 * z * z;
  out[oo + 4] = 2 * x * y + 2 * w * z;
  out[oo + 8] = 2 * x * z - 2 * w * y;
  out[oo + 1] = 2 * x * y - 2 * w * z;
  out[oo + 5] = 1 - 2 * x * x - 2 * z * z;
  out[oo + 9] = 2 * y * z + 2 * w * x;
  out[oo + 2] = 2 * x * z + 2 * w * y;
  out[oo + 6] = 2 * y * z - 2 * w * x;
  out[oo + 10] = 1 - 2 * x * x - 2 * y * y;
  out[oo + 3] = p[po];
  out[oo + 7] = p[po + 1];
  out[oo + 11] = p[po + 2];
}
function matToQuat(m, o) {
  const m00 = m[o], m01 = m[o + 1], m02 = m[o + 2];
  const m10 = m[o + 4], m11 = m[o + 5], m12 = m[o + 6];
  const m20 = m[o + 8], m21 = m[o + 9], m22 = m[o + 10];
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s2 = Math.sqrt(t + 1) * 2;
    return [(m21 - m12) / s2, (m02 - m20) / s2, (m10 - m01) / s2, s2 / 4];
  }
  if (m00 > m11 && m00 > m22) {
    const s2 = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [s2 / 4, (m01 + m10) / s2, (m02 + m20) / s2, (m21 - m12) / s2];
  }
  if (m11 > m22) {
    const s2 = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s2, s2 / 4, (m12 + m21) / s2, (m02 - m20) / s2];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}
function eulerToQuat(x, y, z, out, o) {
  const sr = Math.sin(x / 2), cr = Math.cos(x / 2);
  const sp = Math.sin(y / 2), cp = Math.cos(y / 2);
  const sy = Math.sin(z / 2), cy = Math.cos(z / 2);
  out[o] = sr * cp * cy - cr * sp * sy;
  out[o + 1] = cr * sp * cy + sr * cp * sy;
  out[o + 2] = cr * cp * sy - sr * sp * cy;
  out[o + 3] = cr * cp * cy + sr * sp * sy;
}
function quatNormalize(q, o) {
  const l = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]);
  if (l > 0) for (let i = 0; i < 4; i++) q[o + i] = q[o + i] / l;
}
function quatAlign(p, po, q, qo) {
  let a = 0, b = 0;
  for (let i = 0; i < 4; i++) {
    a += (p[po + i] - q[qo + i]) ** 2;
    b += (p[po + i] + q[qo + i]) ** 2;
  }
  if (a > b) for (let i = 0; i < 4; i++) q[qo + i] = -q[qo + i];
}
function quatBlend(p, po, q, qo, t, out, oo) {
  const dot = p[po] * q[qo] + p[po + 1] * q[qo + 1] + p[po + 2] * q[qo + 2] + p[po + 3] * q[qo + 3];
  const sign = dot < 0 ? -1 : 1;
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i] * (1 - t) + sign * q[qo + i] * t;
  quatNormalize(out, oo);
}
function quatSlerp(p, po, q, qo, t, out, oo) {
  let dot = p[po] * q[qo] + p[po + 1] * q[qo + 1] + p[po + 2] * q[qo + 2] + p[po + 3] * q[qo + 3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.abs(dot);
  let a = 1 - t, b = t;
  if (dot < 0.9999) {
    const omega = Math.acos(dot), s = Math.sin(omega);
    a = Math.sin((1 - t) * omega) / s;
    b = Math.sin(t * omega) / s;
  }
  for (let i = 0; i < 4; i++) out[oo + i] = p[po + i] * a + sign * q[qo + i] * b;
  quatNormalize(out, oo);
}
function quatMul(p, q) {
  const px = p[0], py = p[1], pz = p[2], pw = p[3];
  let qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  if (px * qx + py * qy + pz * qz + pw * qw < 0) {
    qx = -qx;
    qy = -qy;
    qz = -qz;
    qw = -qw;
  }
  return [
    px * qw + py * qz - pz * qy + pw * qx,
    -px * qz + py * qw + pz * qx + pw * qy,
    px * qy - py * qx + pz * qw + pw * qz,
    -px * qx - py * qy - pz * qz + pw * qw
  ];
}
function quatScale(p, t) {
  const len = Math.min(Math.hypot(p[0], p[1], p[2]), 1);
  const sinsom = Math.sin(Math.asin(len) * t);
  const k = sinsom / (len + 1e-10);
  const w = Math.sqrt(Math.max(0, 1 - sinsom * sinsom));
  return [p[0] * k, p[1] * k, p[2] * k, p[3] < 0 ? -w : w];
}

// src/core/vtf.ts
var FORMAT_NAMES = [
  "RGBA8888",
  "ABGR8888",
  "RGB888",
  "BGR888",
  "RGB565",
  "I8",
  "IA88",
  "P8",
  "A8",
  "RGB888_BLUESCREEN",
  "BGR888_BLUESCREEN",
  "ARGB8888",
  "BGRA8888",
  "DXT1",
  "DXT3",
  "DXT5",
  "BGRX8888",
  "BGR565",
  "BGRX5551",
  "BGRA4444",
  "DXT1_ONEBITALPHA",
  "BGRA5551",
  "UV88",
  "UVWQ8888",
  "RGBA16161616F",
  "RGBA16161616",
  "UVLX8888"
];
var BYTES_PER_PIXEL = { 0: 4, 1: 4, 2: 3, 3: 3, 4: 2, 5: 1, 6: 2, 8: 1, 9: 3, 10: 3, 11: 4, 12: 4, 16: 4, 17: 2, 18: 2, 19: 2, 21: 2, 22: 2, 23: 4, 24: 8, 25: 8, 26: 4 };
var DXT1 = 13;
var DXT3 = 14;
var DXT5 = 15;
var DXT1A = 20;
function imageSize(format, w, h) {
  if (format === DXT1 || format === DXT1A) return Math.max(1, w + 3 >> 2) * Math.max(1, h + 3 >> 2) * 8;
  if (format === DXT3 || format === DXT5) return Math.max(1, w + 3 >> 2) * Math.max(1, h + 3 >> 2) * 16;
  const bpp = BYTES_PER_PIXEL[format];
  if (!bpp) throw new ModelError("Format de texture non pris en charge", `Format d\u2019image VTF n\xB0 ${format} inconnu.`);
  return w * h * bpp;
}
function parseVtfInfo(bytes, label) {
  const r = new BinaryReader(bytes, label);
  if (r.length < 64 || r.cstr(0, 4) !== "VTF") throw new ModelError("Texture illisible", `${label} n\u2019est pas une texture VTF valide.`);
  const major = r.u32(4), minor = r.u32(8), headerSize = r.u32(12);
  if (major !== 7 || minor > 5) throw new ModelError("Version VTF incompatible", `${label} utilise la version ${major}.${minor} du format VTF.`);
  const flags = r.u32(20), format = r.i32(52), startFrame = r.u16(26);
  const lowFormat = r.i32(57), lowW = r.u8(61), lowH = r.u8(62);
  let imageOffset = headerSize + (lowFormat >= 0 && lowW && lowH ? imageSize(lowFormat, lowW, lowH) : 0);
  if (minor >= 3) {
    const n = r.u32(68);
    for (let i = 0; i < Math.min(n, 32); i++) if ((r.u32(80 + i * 8) & 16777215) === 48) imageOffset = r.u32(84 + i * 8);
  }
  return {
    version: `${major}.${minor}`,
    width: r.u16(16),
    height: r.u16(18),
    depth: minor >= 2 ? Math.max(1, r.u16(63)) : 1,
    frames: Math.max(1, r.u16(24)),
    faces: flags & 16384 ? minor < 5 && startFrame !== 65535 ? 7 : 6 : 1,
    mips: Math.max(1, r.u8(56)),
    flags,
    format,
    formatName: FORMAT_NAMES[format] ?? `inconnu (${format})`,
    hasAlpha: (flags & 12288) !== 0,
    imageOffset
  };
}
function decodeVtf(bytes, label, frame = 0, maxSize = Infinity) {
  const info = parseVtfInfo(bytes, label);
  let mip = 0;
  while (mip < info.mips - 1 && Math.max(info.width >> mip, info.height >> mip) > maxSize) mip++;
  let offset = info.imageOffset;
  const dim = (v, m) => Math.max(1, v >> m);
  for (let m = info.mips - 1; m > mip; m--) offset += imageSize(info.format, dim(info.width, m), dim(info.height, m)) * dim(info.depth, m) * info.frames * info.faces;
  const width = dim(info.width, mip), height = dim(info.height, mip), size = imageSize(info.format, width, height);
  offset += Math.min(frame, info.frames - 1) * info.faces * size * dim(info.depth, mip);
  if (offset + size > bytes.length) throw new ModelError("Texture incompl\xE8te", `${label} est tronqu\xE9e : des donn\xE9es d\u2019image manquent.`, "R\xE9cup\xE9rez une nouvelle copie de la texture.");
  return { info, width, height, data: decodePixels(bytes.subarray(offset, offset + size), info.format, width, height) };
}
function decodePixels(s, format, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  if (format === DXT1 || format === DXT1A || format === DXT3 || format === DXT5) {
    decodeDxt(s, format, w, h, out);
    return out;
  }
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength), n = w * h;
  const put = (i, r, g, b, a) => {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = a;
  };
  const swizzle = (stride, ro, go, bo, ao) => {
    for (let i = 0; i < n; i++) put(i, s[i * stride + ro], s[i * stride + go], s[i * stride + bo], ao < 0 ? 255 : s[i * stride + ao]);
  };
  const five = (x) => x * 255 / 31, six = (x) => x * 255 / 63;
  switch (format) {
    case 0:
      swizzle(4, 0, 1, 2, 3);
      break;
    case 1:
      swizzle(4, 3, 2, 1, 0);
      break;
    case 2:
    case 9:
      swizzle(3, 0, 1, 2, -1);
      break;
    case 3:
    case 10:
      swizzle(3, 2, 1, 0, -1);
      break;
    case 5:
      swizzle(1, 0, 0, 0, -1);
      break;
    case 6:
      swizzle(2, 0, 0, 0, 1);
      break;
    case 8:
      for (let i = 0; i < n; i++) put(i, 255, 255, 255, s[i]);
      break;
    case 11:
      swizzle(4, 1, 2, 3, 0);
      break;
    case 12:
      swizzle(4, 2, 1, 0, 3);
      break;
    case 16:
      swizzle(4, 2, 1, 0, -1);
      break;
    case 4:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c & 31), six(c >> 5 & 63), five(c >> 11), 255);
      }
      break;
    case 17:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c >> 11), six(c >> 5 & 63), five(c & 31), 255);
      }
      break;
    case 18:
    case 21:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, five(c >> 10 & 31), five(c >> 5 & 31), five(c & 31), format === 18 || c >> 15 ? 255 : 0);
      }
      break;
    case 19:
      for (let i = 0; i < n; i++) {
        const c = v.getUint16(i * 2, true);
        put(i, (c >> 8 & 15) * 17, (c >> 4 & 15) * 17, (c & 15) * 17, (c >> 12) * 17);
      }
      break;
    case 22:
      for (let i = 0; i < n; i++) put(i, v.getInt8(i * 2) + 128, v.getInt8(i * 2 + 1) + 128, 255, 255);
      break;
    case 23:
    case 26:
      for (let i = 0; i < n; i++) put(i, v.getInt8(i * 4) + 128, v.getInt8(i * 4 + 1) + 128, v.getInt8(i * 4 + 2) + 128, 255);
      break;
    case 25:
      for (let i = 0; i < n; i++) put(i, s[i * 8 + 1], s[i * 8 + 3], s[i * 8 + 5], s[i * 8 + 7]);
      break;
    case 24:
      for (let i = 0; i < n; i++) {
        const c = (k) => 255 * Math.min(1, half(v.getUint16(i * 8 + k * 2, true))) ** (1 / 2.2);
        put(i, c(0), c(1), c(2), 255);
      }
      break;
    default:
      throw new ModelError("Format de texture non pris en charge", `Le format ${FORMAT_NAMES[format] ?? format} ne peut pas \xEAtre affich\xE9.`);
  }
  return out;
}
function half(h) {
  const s = h & 32768 ? -1 : 1, e = h >> 10 & 31, m = h & 1023;
  if (e === 0) return s * m / 1024 / 16384;
  if (e === 31) return m ? 0 : s * 65504;
  return s * 2 ** (e - 15) * (1 + m / 1024);
}
function decodeDxt(s, format, w, h, out) {
  const isDxt1 = format === DXT1 || format === DXT1A;
  const palette = new Uint8Array(16), alpha = new Uint8Array(16), table = new Uint8Array(8);
  let p = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      alpha.fill(255);
      if (format === DXT3) {
        for (let i = 0; i < 8; i++) {
          alpha[i * 2] = (s[p + i] & 15) * 17;
          alpha[i * 2 + 1] = (s[p + i] >> 4) * 17;
        }
        p += 8;
      } else if (format === DXT5) {
        const a0 = s[p], a12 = s[p + 1];
        table[0] = a0;
        table[1] = a12;
        if (a0 > a12) for (let i = 1; i < 7; i++) table[i + 1] = ((7 - i) * a0 + i * a12) / 7;
        else {
          for (let i = 1; i < 5; i++) table[i + 1] = ((5 - i) * a0 + i * a12) / 5;
          table[6] = 0;
          table[7] = 255;
        }
        for (let half8 = 0; half8 < 2; half8++) {
          let bits = s[p + 2 + half8 * 3] | s[p + 3 + half8 * 3] << 8 | s[p + 4 + half8 * 3] << 16;
          for (let i = 0; i < 8; i++) {
            alpha[half8 * 8 + i] = table[bits & 7];
            bits >>= 3;
          }
        }
        p += 8;
      }
      const c0 = s[p] | s[p + 1] << 8, c1 = s[p + 2] | s[p + 3] << 8;
      for (let k = 0; k < 2; k++) {
        const c = k ? c1 : c0, r5 = c >> 11, g6 = c >> 5 & 63, b5 = c & 31;
        palette[k * 4] = r5 << 3 | r5 >> 2;
        palette[k * 4 + 1] = g6 << 2 | g6 >> 4;
        palette[k * 4 + 2] = b5 << 3 | b5 >> 2;
        palette[k * 4 + 3] = 255;
      }
      const four = !isDxt1 || c0 > c1;
      for (let k = 0; k < 3; k++) {
        const a = palette[k], b = palette[4 + k];
        palette[8 + k] = four ? (2 * a + b) / 3 : (a + b) / 2;
        palette[12 + k] = four ? (a + 2 * b) / 3 : 0;
      }
      palette[11] = 255;
      palette[15] = four ? 255 : 0;
      for (let y = 0; y < 4; y++) {
        const row = s[p + 4 + y];
        if (by + y >= h) continue;
        for (let x = 0; x < 4 && bx + x < w; x++) {
          const q = (row >> x * 2 & 3) * 4, o = ((by + y) * w + bx + x) * 4;
          out[o] = palette[q];
          out[o + 1] = palette[q + 1];
          out[o + 2] = palette[q + 2];
          out[o + 3] = isDxt1 ? palette[q + 3] : alpha[y * 4 + x];
        }
      }
      p += 8;
    }
  }
}

// src/animation/decoder.ts
var RAWPOS = 1;
var RAWROT = 2;
var ANIMPOS = 4;
var ANIMROT = 8;
var DELTA = 16;
var RAWROT2 = 32;
var BONE_FIXED_ALIGNMENT = 1048576;
function locate(mdl, ani, anim, frame) {
  if (anim.disabled) return null;
  let block = anim.animBlock, index = anim.animIndex, local = frame;
  const r = mdl.reader;
  if (anim.sectionFrames > 0) {
    let section;
    if (anim.numFrames > anim.sectionFrames && frame === anim.numFrames - 1) {
      local = 0;
      section = Math.floor(anim.numFrames / anim.sectionFrames) + 1;
    } else {
      section = Math.floor(frame / anim.sectionFrames);
      local = frame - section * anim.sectionFrames;
    }
    const o = anim.offset + anim.sectionIndex + section * 8;
    block = r.i32(o);
    index = r.i32(o + 4);
  }
  if (block === -1) return null;
  if (block === 0) return { view: r.view, offset: anim.offset + index, frame: local };
  const b = mdl.animBlocks[block];
  if (!ani || !b) return null;
  return { view: new DataView(ani.buffer, ani.byteOffset, ani.byteLength), offset: b.start + index, frame: local };
}
var pair = new Float64Array(2);
function extract(v, start, frame, scale) {
  let p = start, k = frame;
  for (; ; ) {
    const total3 = v.getUint8(p + 1);
    if (total3 === 0) {
      pair[0] = pair[1] = 0;
      return;
    }
    if (total3 > k) break;
    k -= total3;
    p += (v.getUint8(p) + 1) * 2;
  }
  const valid = v.getUint8(p), total2 = v.getUint8(p + 1);
  const value = (i) => {
    const o = p + i * 2;
    return o + 2 <= v.byteLength ? v.getInt16(o, true) * scale : 0;
  };
  const first = value(valid > k ? k + 1 : valid);
  pair[0] = first;
  pair[1] = valid > k + 1 ? value(k + 2) : total2 > k + 1 || valid === 1 && total2 === 1 ? first : value(valid + 2);
}
var q1 = new Float64Array(4);
var q2 = new Float64Array(4);
var a1 = new Float64Array(3);
var a2 = new Float64Array(3);
var trackPos = new Float64Array(3);
var trackQuat = new Float64Array(4);
function forEachTrack(mdl, ani, anim, cycle, visit) {
  const exact = Math.max(0, Math.min(1, cycle)) * (anim.numFrames - 1);
  const whole = Math.floor(exact), s = exact - whole;
  const at = locate(mdl, ani, anim, whole);
  if (!at) return false;
  const { view: v, frame } = at;
  let o = at.offset;
  for (let guard = 0; guard < 512; guard++) {
    if (o < 0 || o + 4 > v.byteLength) return false;
    const index = v.getUint8(o), flags = v.getUint8(o + 1), next = v.getInt16(o + 2, true);
    const bone = mdl.bones[index];
    if (index === 255 || !bone) break;
    decodeRotation(v, o + 4, flags, bone, frame, s);
    decodePosition(v, o + 4, flags, bone, frame, s);
    visit(index, trackPos, trackQuat);
    if (next === 0) break;
    o += next;
  }
  return true;
}
function decodeRotation(v, data, flags, bone, frame, s) {
  const q = trackQuat;
  if (flags & RAWROT) {
    const z = v.getUint16(data + 4, true);
    q[0] = (v.getUint16(data, true) - 32768) / 32768;
    q[1] = (v.getUint16(data + 2, true) - 32768) / 32768;
    q[2] = ((z & 32767) - 16384) / 16384;
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (z & 32768 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (flags & RAWROT2) {
    const lo = v.getUint32(data, true), hi = v.getUint32(data + 4, true);
    const unpack = (x) => (x - 1048576) / 10485765e-1;
    q[0] = unpack(lo & 2097151);
    q[1] = unpack((lo >>> 21 | hi << 11) & 2097151);
    q[2] = unpack(hi >>> 10 & 2097151);
    q[3] = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)) * (hi >>> 31 ? -1 : 1);
    quatNormalize(q, 0);
    return;
  }
  if (!(flags & ANIMROT)) {
    if (flags & DELTA) {
      q[0] = q[1] = q[2] = 0;
      q[3] = 1;
    } else q.set(bone.quat);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(data + i * 2, true);
    if (rel > 0) extract(v, data + rel, frame, bone.rotScale[i]);
    else pair.fill(0);
    const base = flags & DELTA ? 0 : bone.rot[i];
    a1[i] = pair[0] + base;
    a2[i] = pair[1] + base;
  }
  eulerToQuat(a1[0], a1[1], a1[2], q1, 0);
  if (s > 1e-3 && (a1[0] !== a2[0] || a1[1] !== a2[1] || a1[2] !== a2[2])) {
    eulerToQuat(a2[0], a2[1], a2[2], q2, 0);
    quatBlend(q1, 0, q2, 0, s, q, 0);
  } else q.set(q1);
  if (!(flags & DELTA) && bone.flags & BONE_FIXED_ALIGNMENT) quatAlign(bone.alignment, 0, q, 0);
}
function decodePosition(v, data, flags, bone, frame, s) {
  const p = trackPos;
  if (flags & RAWPOS) {
    const o2 = data + (flags & RAWROT ? 6 : 0) + (flags & RAWROT2 ? 8 : 0);
    for (let i = 0; i < 3; i++) p[i] = half(v.getUint16(o2 + i * 2, true));
    return;
  }
  if (!(flags & ANIMPOS)) {
    if (flags & DELTA) p.fill(0);
    else p.set(bone.pos);
    return;
  }
  const o = data + (flags & ANIMROT ? 6 : 0);
  for (let i = 0; i < 3; i++) {
    const rel = v.getInt16(o + i * 2, true);
    if (rel > 0) extract(v, o + rel, frame, bone.posScale[i]);
    else pair.fill(0);
    p[i] = pair[0] * (1 - s) + pair[1] * s + (flags & DELTA ? 0 : bone.pos[i]);
  }
}

// src/animation/pose.ts
var AL_SPLINE = 64;
var AL_XFADE = 128;
var AL_NOBLEND = 512;
var AL_LOCAL = 4096;
var AL_POSE = 16384;
var PROC_AXISINTERP = 1;
var PROC_QUATINTERP = 2;
var Pose = class {
  pos;
  quat;
  constructor(n) {
    this.pos = new Float64Array(n * 3);
    this.quat = new Float64Array(n * 4);
  }
};
var PoseEvaluator = class {
  constructor(model) {
    this.model = model;
    this.count = model.bones.length;
    this.boneToModel = new Float64Array(this.count * 12);
    this.poseValues = Float64Array.from(model.poseParameters, (p) => /^move_x$/i.test(p.name) ? p.end : p.start <= 0 && p.end >= 0 ? 0 : p.start);
    this.evaluate(null, 0, 0);
  }
  model;
  /** Matrices 3x4 os → modèle, une par os. */
  boneToModel;
  /** Valeurs des paramètres de pose, dans leurs unités d'origine (degrés, vitesse…). */
  poseValues;
  count;
  /** Durée d'une séquence en secondes, pondérée par le mélange courant. */
  timing(seq) {
    const anims = sequenceAnims(seq);
    if (!anims.length) return { frames: 1, fps: 30, duration: 0 };
    let cps = 0, frames = 0, fps = 0;
    for (const [index, w] of this.blendWeights(seq)) {
      const a = seq.group.source.mdl.animations[index];
      if (!a) continue;
      if (a.numFrames > 1) cps += w * a.fps / (a.numFrames - 1);
      if (a.numFrames > frames) {
        frames = a.numFrames;
        fps = a.fps;
      }
    }
    return { frames: Math.max(1, frames), fps: fps || 30, duration: cps > 0 ? 1 / cps : 0 };
  }
  autoplayCache = null;
  get autoplay() {
    return this.autoplayCache ??= this.model.sequences.filter((x) => x.desc.flags & SEQ_AUTOPLAY);
  }
  /** Calcule `boneToModel`. Une séquence nulle donne la pose de référence. */
  evaluate(seq, cycle, time) {
    const pose = this.bindPose();
    if (seq) {
      this.accumulate(pose, seq, cycle, 1, time, 0);
      for (const auto of this.autoplay) {
        if (auto === seq) continue;
        const { duration } = this.timing(auto);
        this.accumulate(pose, auto, duration > 0 ? time / duration % 1 : 0, 1, time, 0);
      }
    }
    this.toModelSpace(pose);
  }
  bindPose() {
    const p = new Pose(this.count);
    for (const b of this.model.bones) {
      p.pos.set(b.pos, b.index * 3);
      p.quat.set(b.quat, b.index * 4);
    }
    return p;
  }
  localParameter(seq, axis) {
    const d = seq.desc, size = d.groupSize[axis], global = seq.group.poseMap[d.paramIndex[axis]];
    if (size <= 1 || global === void 0) return [0, 0];
    const p = this.model.poseParameters[global];
    let value = this.poseValues[global];
    if (p.loop) {
      const wrap = (p.start + p.end) / 2 + p.loop / 2, shift = p.loop - wrap;
      value -= p.loop * Math.floor((value + shift) / p.loop);
    }
    if (d.poseKeys) {
      const key = (i3) => d.poseKeys[axis * d.groupSize[0] + i3] ?? 0;
      let i2 = 0;
      const rising = key(size - 1) >= key(0);
      while (i2 < size - 2 && (rising ? value > key(i2 + 1) : value < key(i2 + 1))) i2++;
      const span2 = key(i2 + 1) - key(i2);
      return [i2, span2 ? Math.max(0, Math.min(1, (value - key(i2)) / span2)) : 0];
    }
    const span = d.paramEnd[axis] - d.paramStart[axis];
    const s = (span ? Math.max(0, Math.min(1, (value - d.paramStart[axis]) / span)) : 0) * (size - 1);
    const i = Math.min(size - 2, Math.floor(s));
    return [i, s - i];
  }
  /** Animations à mélanger et leurs poids (interpolation bilinéaire sur la grille). */
  blendWeights(seq) {
    const [i0, s0] = this.localParameter(seq, 0), [i1, s1] = this.localParameter(seq, 1);
    const { groupSize: [w, h], blends } = seq.desc;
    const at = (x, y) => blends[Math.min(y, h - 1) * w + Math.min(x, w - 1)];
    return [[at(i0, i1), (1 - s0) * (1 - s1)], [at(i0 + 1, i1), s0 * (1 - s1)], [at(i0, i1 + 1), (1 - s0) * s1], [at(i0 + 1, i1 + 1), s0 * s1]].filter((e) => e[1] > 1e-3);
  }
  single(seq, cycle, time) {
    const f = seq.desc.flags;
    if (f & SEQ_REALTIME) {
      const { duration } = this.timing(seq);
      cycle = duration ? time / duration % 1 : 0;
    } else if (f & SEQ_CYCLEPOSE) {
      const g = seq.group.poseMap[seq.desc.cyclePoseIndex], p = g === void 0 ? void 0 : this.model.poseParameters[g];
      cycle = p && p.end !== p.start ? (this.poseValues[g] - p.start) / (p.end - p.start) : 0;
    }
    if (cycle < 0 || cycle > 1) cycle = f & SEQ_LOOPING ? cycle - Math.floor(cycle) : Math.max(0, Math.min(1, cycle));
    let result = null, total2 = 0;
    for (const [anim, weight] of this.blendWeights(seq)) {
      const p = this.animation(seq, anim, cycle);
      total2 += weight;
      if (!result) {
        result = p;
        continue;
      }
      const t = weight / total2;
      for (let i = 0; i < this.count; i++) {
        quatBlend(result.quat, i * 4, p.quat, i * 4, t, result.quat, i * 4);
        for (let k = i * 3; k < i * 3 + 3; k++) result.pos[k] = result.pos[k] * (1 - t) + p.pos[k] * t;
      }
    }
    return result ?? this.bindPose();
  }
  animation(seq, index, cycle) {
    const { group, desc } = seq, mdl = group.source.mdl, anim = mdl.animations[index];
    const out = this.bindPose();
    if (!anim) return out;
    const delta = (anim.flags & SEQ_DELTA) !== 0;
    for (let i = 0; i < this.count; i++) {
      const j = group.fromMaster[i];
      if (j < 0 || !(desc.weights[j] > 0)) continue;
      if (delta) {
        out.pos.fill(0, i * 3, i * 3 + 3);
        out.quat.set([0, 0, 0, 1], i * 4);
      } else {
        out.pos.set(mdl.bones[j].pos, i * 3);
        out.quat.set(mdl.bones[j].quat, i * 4);
      }
    }
    forEachTrack(mdl, group.source.ani, anim, cycle, (bone, pos, quat) => {
      const i = group.toMaster[bone];
      if (i < 0 || !(desc.weights[bone] > 0)) return;
      out.pos.set(pos, i * 3);
      out.quat.set(quat, i * 4);
    });
    return out;
  }
  accumulate(target, seq, cycle, weight, time, depth) {
    if (depth > 8 || weight <= 0) return;
    const layer = this.single(seq, cycle, time);
    if (seq.desc.flags & SEQ_LOCAL) this.layers(layer, seq, cycle, 1, time, depth, true);
    this.combine(target, layer, seq, Math.min(1, weight));
    this.layers(target, seq, cycle, weight, time, depth, false);
  }
  layers(target, seq, cycle, weight, time, depth, local) {
    for (const l of seq.desc.autoLayers) {
      if ((l.flags & AL_LOCAL) !== 0 !== local) continue;
      const index = seq.group.sequenceMap[l.sequence], other = index === void 0 ? void 0 : this.model.sequences[index];
      if (!other) continue;
      let layerCycle = cycle, layerWeight = weight;
      if (l.start !== l.end) {
        const byPose = !local && (l.flags & AL_POSE) !== 0;
        const x = byPose ? this.poseValues[other.group.poseMap[l.pose] ?? -1] ?? 0 : cycle;
        if (x < l.start || x >= l.end) continue;
        let s = 1;
        if (x < l.peak && l.start !== l.peak) s = (x - l.start) / (l.peak - l.start);
        else if (x > l.tail && l.end !== l.tail) s = (l.end - x) / (l.end - l.tail);
        if (l.flags & AL_SPLINE) s = 3 * s * s - 2 * s * s * s;
        if (l.flags & AL_XFADE && x > l.tail) layerWeight = s * weight / (1 - weight + s * weight);
        else layerWeight = l.flags & AL_NOBLEND ? s : weight * s;
        if (!byPose) layerCycle = (cycle - l.start) / (l.end - l.start);
      }
      this.accumulate(target, other, layerCycle, layerWeight, time, depth + 1);
    }
  }
  /** SlerpBones : applique une couche (absolue ou additive) avec le poids de chaque os. */
  combine(a, b, seq, s) {
    const { flags, weights } = seq.desc, { fromMaster } = seq.group;
    for (let i = 0; i < this.count; i++) {
      const j = fromMaster[i], w = j >= 0 ? s * weights[j] : 0;
      if (w <= 0) continue;
      const q = i * 4, p = i * 3;
      if (flags & SEQ_DELTA) {
        const cur = a.quat.subarray(q, q + 4), add = quatScale(b.quat.subarray(q, q + 4), w);
        a.quat.set(flags & SEQ_POST ? quatMul(cur, add) : quatMul(add, cur), q);
        quatNormalize(a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k] += b.pos[p + k] * w;
      } else {
        quatSlerp(a.quat, q, b.quat, q, Math.min(1, w), a.quat, q);
        for (let k = 0; k < 3; k++) a.pos[p + k] = a.pos[p + k] * (1 - w) + b.pos[p + k] * w;
      }
    }
  }
  toModelSpace(pose) {
    const local = new Float64Array(12), out = this.boneToModel;
    for (const b of this.model.bones) {
      const i = b.index;
      if (b.procType === PROC_AXISINTERP && b.procOffset) axisInterp(this.model.mdl, i, out, local);
      else if (b.procType === PROC_QUATINTERP && b.procOffset) quatInterp(this.model.mdl, i, out, local);
      else quatPosToMat(pose.quat, i * 4, pose.pos, i * 3, local, 0);
      if (b.parent < 0) out.set(local, i * 12);
      else concat(out, b.parent * 12, local, 0, out, i * 12);
    }
  }
};
function axisInterp(mdl, index, world, out) {
  const r = mdl.reader, o = mdl.bones[index].procOffset, control = r.i32(o), axis = r.i32(o + 4), parent = mdl.bones[control]?.parent ?? -1;
  const c = [0, 1, 2].map((k) => world[control * 12 + k * 4 + axis]);
  const dir = parent < 0 ? c : [0, 1, 2].map((k) => c[0] * world[parent * 12 + k] + c[1] * world[parent * 12 + 4 + k] + c[2] * world[parent * 12 + 8 + k]);
  const pick = dir.map((v, k) => v >= 0 ? k * 2 : k * 2 + 1), w = dir.map(Math.abs);
  const pos = pick.map((k) => r.vec3(o + 8 + k * 12)), quat = pick.map((k) => r.quat(o + 80 + k * 16));
  const q = new Float64Array(4), p = new Float64Array(3);
  if (w[0] + w[1] > 0) {
    const t = 1 / (w[0] + w[1] + w[2]);
    quatSlerp(quat[1], 0, quat[0], 0, w[0] / (w[0] + w[1]), q, 0);
    quatSlerp(q, 0, quat[2], 0, w[2] * t, q, 0);
    for (let k = 0; k < 3; k++) p[k] = (pos[0][k] * w[0] + pos[1][k] * w[1] + pos[2][k] * w[2]) * t;
  } else {
    q.set(quat[2]);
    p.set(pos[2]);
  }
  quatPosToMat(q, 0, p, 0, out, 0);
}
function quatInterp(mdl, index, world, out) {
  const r = mdl.reader, o = mdl.bones[index].procOffset, control = r.i32(o), n = Math.min(32, r.i32(o + 4)), at = o + r.i32(o + 8);
  const parent = mdl.bones[control]?.parent ?? -1, local = new Float64Array(12);
  if (parent >= 0) {
    invertRigid(world, parent * 12, local, 0);
    concat(local.slice(), 0, world, control * 12, local, 0);
  } else local.set(world.subarray(control * 12, control * 12 + 12));
  const src = matToQuat(local, 0);
  const triggers = Array.from({ length: n }, (_, i) => {
    const t = at + i * 48, trigger = r.quat(t + 4);
    const dot = Math.min(1, Math.abs(trigger.reduce((sum, v, k) => sum + v * src[k], 0)));
    return { weight: Math.max(0, 1 - 2 * Math.acos(dot) * r.f32(t)), pos: r.vec3(t + 20), quat: r.quat(t + 32) };
  });
  const total2 = triggers.reduce((s, t) => s + t.weight, 0);
  const q = new Float64Array(4), p = new Float64Array(3);
  if (total2 <= 1e-3 && triggers[0]) {
    q.set(triggers[0].quat);
    p.set(triggers[0].pos);
  } else for (const t of triggers) {
    if (!t.weight) continue;
    const s = t.weight / total2;
    quatAlign(t.quat, 0, q, 0);
    for (let k = 0; k < 4; k++) q[k] += s * t.quat[k];
    for (let k = 0; k < 3; k++) p[k] += s * t.pos[k];
  }
  quatNormalize(q, 0);
  quatPosToMat(q, 0, p, 0, out, 0);
}

// src/core/vmt.ts
var normalizeMaterialPath = (p) => p.toLowerCase().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "").replace(/^materials\//, "").replace(/\.(vmt|vtf)$/, "");
function parseVmt(bytes) {
  const text = decodeText(bytes);
  const root = parseKeyValues(text).find((e) => typeof e[1] !== "string");
  if (!root) return null;
  const params = /* @__PURE__ */ new Map(), proxies = [];
  let include;
  const collect = (kv) => {
    for (const [rawKey, value] of kv) {
      const key = rawKey.toLowerCase();
      if (typeof value === "string") {
        if (key === "include") include = value;
        else params.set(key.replace(/^\??/, ""), value);
      } else if (key === "insert" || key === "replace") collect(value);
      else if (key === "proxies") for (const p of value) proxies.push(p[0]);
      else if (/^(>=?dx90|.*_dx9|.*_hdr_dx9)$/.test(key)) {
        for (const [k, v] of value) if (typeof v === "string" && !params.has(k.toLowerCase())) params.set(k.toLowerCase(), v);
      }
    }
  };
  collect(root[1]);
  return { shader: root[0], params, proxies, text, ...include !== void 0 && { include } };
}
function mergePatch(patch, parent) {
  return { shader: parent.shader, params: new Map([...parent.params, ...patch.params]), proxies: [...parent.proxies, ...patch.proxies], text: patch.text, ...parent.include !== void 0 && { include: parent.include } };
}

// src/textures/materials.ts
var TEXTURE_PARAMS = [
  ["$basetexture", "Couleur"],
  ["$bumpmap", "Relief (normales)"],
  ["$normalmap", "Relief (normales)"],
  ["$envmapmask", "Masque de reflets"],
  ["$phongexponenttexture", "Brillance"],
  ["$selfillummask", "Masque lumineux"],
  ["$detail", "D\xE9tail"],
  ["$iris", "Iris"],
  ["$lightwarptexture", "D\xE9grad\xE9 d\u2019\xE9clairage"]
];
var MaterialLibrary = class {
  constructor(provider, context) {
    this.provider = provider;
    this.context = context;
  }
  provider;
  context;
  textures = /* @__PURE__ */ new Map();
  loadAll(mdl) {
    return Promise.all(mdl.textures.map((t, i) => this.loadMaterial(i, t.name, mdl.textureDirs)));
  }
  async loadMaterial(index, name, dirs) {
    const clean = normalizeMaterialPath(name), tried = [];
    const entry = { index, name, status: "absent", error: "", source: "", vmt: null, textures: [], tried };
    const candidates = [.../* @__PURE__ */ new Set([...dirs.map((d) => normalizeMaterialPath(`${d}/${clean}`)), clean])];
    for (const c of candidates) {
      const path2 = `materials/${c}.vmt`;
      tried.push(path2);
      const hit = await this.provider.resolve(path2, this.context);
      if (!hit) continue;
      entry.source = refPath(hit.ref);
      let vmt = parseVmt(hit.data);
      if (!vmt) return { ...entry, status: "invalide", error: "Le fichier VMT ne contient pas de mat\xE9riau lisible." };
      const text = vmt.text;
      for (let depth = 0; vmt.include && depth < 8; depth++) {
        const parentPath = `materials/${normalizeMaterialPath(vmt.include)}.vmt`;
        const parentHit = await this.provider.resolve(parentPath, this.context), parent = parentHit && parseVmt(parentHit.data);
        if (!parent) {
          entry.error = `Le mat\xE9riau parent ${parentPath} est introuvable.`;
          break;
        }
        vmt = mergePatch(vmt, parent);
      }
      entry.vmt = { ...vmt, text };
      entry.status = "ok";
      for (const [param, role] of TEXTURE_PARAMS) {
        const value = vmt.params.get(param);
        if (value && !value.startsWith("_rt_")) entry.textures.push({ param, role, texture: await this.loadTexture(value) });
      }
      return entry;
    }
    return entry;
  }
  loadTexture(rawPath) {
    const path2 = normalizeMaterialPath(rawPath);
    let pending = this.textures.get(path2);
    if (!pending) this.textures.set(path2, pending = this.readTexture(path2));
    return pending;
  }
  async readTexture(path2) {
    const file = `materials/${path2}.vtf`, hit = await this.provider.resolve(file, this.context);
    const entry = { path: path2, status: "absente", error: "", source: "", data: null, info: null };
    if (!hit) return entry;
    entry.source = refPath(hit.ref);
    try {
      return { ...entry, info: parseVtfInfo(hit.data, file), data: hit.data, status: "ok" };
    } catch (e) {
      return { ...entry, status: "invalide", error: e instanceof ModelError ? e.message : String(e) };
    }
  }
};

// tests/audit.ts
var GAME = process.env["CSS_DIR"] ?? "D:/SteamLibrary/steamapps/common/Counter-Strike Source";
var [part, total] = (process.argv[2] ?? "0/1").split("/").map(Number);
var files = new GameFiles();
await files.mountGame(GAME);
var all = await files.listModels();
var list = all.filter((_, i) => i % total === part);
var tally = /* @__PURE__ */ new Map();
var samples = /* @__PURE__ */ new Map();
var count = (k, sample = "") => {
  tally.set(k, (tally.get(k) ?? 0) + 1);
  if (sample && !samples.has(k)) samples.set(k, sample);
};
var shared = /* @__PURE__ */ new Set();
var tmp = new Float64Array(12);
var formats = /* @__PURE__ */ new Set();
var decoded = /* @__PURE__ */ new Set();
for (const m of list) {
  try {
    const model = await loadModel(files, m.ref);
    count("ok");
    count(`mdl v${model.mdl.version}`);
    for (const d of model.diagnostics) count(`diag: ${d.title}`, m.path);
    const { vvd, vtx, mdl } = model;
    if (vvd && vtx) mdl.bodyParts.forEach((bp, p) => bp.models.forEach((sub, k) => vtx.bodyParts[p]?.[k]?.forEach((lod) => lod.meshes.forEach((idx, h) => {
      const mesh = sub.meshes[h];
      let max = -1;
      for (const v of idx) if (v > max) max = v;
      if (max >= mesh.numVertices) count("!! indice > numVertices", m.path);
      if (sub.vertexStart + mesh.vertexOffset + max >= vvd.count) count("!! sommet hors VVD", m.path);
    }))));
    const vm = buildVirtualModel(model.animSources), pose = new PoseEvaluator(vm);
    let worst = 0;
    for (const b of vm.bones) {
      if (b.procType) continue;
      concat(pose.boneToModel, b.index * 12, b.poseToBone, 0, tmp, 0);
      for (let k = 0; k < 12; k++) worst = Math.max(worst, Math.abs(tmp[k] - (k % 5 === 0 ? 1 : 0)));
    }
    if (worst > 0.05) count("pose de r\xE9f\xE9rence \u2260 poseToBone", `${m.path} \xE9cart ${worst.toFixed(2)}`);
    if (model.phy && vvd && model.phy.solids.length === 1 && model.phy.solids[0].triangles.length) {
      const box = (a3) => {
        const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        a3.forEach((v, i) => {
          r[i % 3] = Math.min(r[i % 3], v);
          r[3 + i % 3] = Math.max(r[3 + i % 3], v);
        });
        return r;
      };
      const a = box(model.phy.solids[0].triangles), b = box(vvd.positions);
      const size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
      count(Math.max(...a.map((v, i) => Math.abs(v - b[i]))) < size * 0.25 + 2 ? "collision align\xE9e" : "collision d\xE9cal\xE9e", m.path);
    }
    for (const s of vm.sequences) {
      const key = `${s.group.source.label}:${s.desc.name}`;
      if (s.group.source !== model.animSources[0]) {
        if (shared.has(key)) continue;
        shared.add(key);
      }
      if (sequenceAnims(s).some((a) => a.numLocalHierarchy)) count("hi\xE9rarchie locale", `${m.path}:${s.desc.name}`);
      if (s.desc.numIkRules || s.desc.numIkLocks) count("s\xE9quence avec IK", `${m.path}:${s.desc.name}`);
      for (const c of [0, 0.37, 1]) {
        pose.evaluate(s, c, 0);
        if (pose.boneToModel.some((x) => !Number.isFinite(x) || Math.abs(x) > 2e4)) {
          count("!! pose aberrante", `${m.path}:${s.desc.name}@${c}`);
          break;
        }
      }
    }
    for (const b of mdl.bones) if (b.procType) count(`os proc\xE9dural type ${b.procType}`, m.path);
    if (mdl.numFlexControllers) count("avec flexes", m.path);
    const mats = await new MaterialLibrary(files, m.ref).loadAll(mdl);
    for (const mat of mats) {
      count(`vmt ${mat.status}`, `${m.path} \u2192 ${mat.name}`);
      if (mat.vmt) count(`shader ${mat.vmt.shader.toLowerCase()}`, m.path);
      for (const t of mat.textures) {
        count(`vtf ${t.texture.status}`, `${m.path} \u2192 ${t.texture.path} ${t.texture.error}`);
        if (t.texture.data && !decoded.has(t.texture.path)) {
          decoded.add(t.texture.path);
          formats.add(t.texture.info.formatName);
          try {
            decodeVtf(t.texture.data, t.texture.path, 0, 64);
          } catch (e) {
            count("!! vtf d\xE9codage", `${t.texture.path} ${e.message}`);
          }
        }
      }
    }
  } catch (e) {
    count(`\xC9CHEC ${e.title ?? e.stack?.slice(0, 200)}`, `${m.path} : ${e.message}`);
  }
}
console.log(`Partie ${part}/${total} : ${list.length} sur ${all.length} mod\xE8les, ${decoded.size} textures ; formats ${[...formats].join(", ")}`);
for (const [k, v] of [...tally].sort()) console.log(`  ${String(v).padStart(6)}  ${k}${samples.has(k) ? `   ex. ${samples.get(k)}` : ""}`);
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL21haW4vZ2FtZUZpbGVzLnRzIiwgIi4uL3NyYy9jb3JlL2Vycm9ycy50cyIsICIuLi9zcmMvY29yZS9iaW5hcnkudHMiLCAiLi4vc3JjL2NvcmUva2V5dmFsdWVzLnRzIiwgIi4uL3NyYy9jb3JlL3Zway50cyIsICIuLi9zcmMvY29yZS9tZGwudHMiLCAiLi4vc3JjL2NvcmUvdnZkLnRzIiwgIi4uL3NyYy9jb3JlL3Z0eC50cyIsICIuLi9zcmMvY29yZS9waHkudHMiLCAiLi4vc3JjL2NvcmUvcHJvdmlkZXIudHMiLCAiLi4vc3JjL2NvcmUvbW9kZWwudHMiLCAiLi4vc3JjL2FuaW1hdGlvbi92aXJ0dWFsTW9kZWwudHMiLCAiLi4vc3JjL2NvcmUvbWF0aC50cyIsICIuLi9zcmMvY29yZS92dGYudHMiLCAiLi4vc3JjL2FuaW1hdGlvbi9kZWNvZGVyLnRzIiwgIi4uL3NyYy9hbmltYXRpb24vcG9zZS50cyIsICIuLi9zcmMvY29yZS92bXQudHMiLCAiLi4vc3JjL3RleHR1cmVzL21hdGVyaWFscy50cyIsICIuLi90ZXN0cy9hdWRpdC50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiLyoqIFN5c3RcdTAwRThtZSBkZSBmaWNoaWVycyBkdSBqZXUgOiBhcmNoaXZlcyBWUEsgZXQgZG9zc2llcnMsIGRhbnMgbCdvcmRyZSBkZSByZWNoZXJjaGUgZGUgZ2FtZWluZm8udHh0LiAqL1xuaW1wb3J0ICogYXMgZnMgZnJvbSAnbm9kZTpmcy9wcm9taXNlcyc7XG5pbXBvcnQgeyBleGlzdHNTeW5jLCBzdGF0U3luYyB9IGZyb20gJ25vZGU6ZnMnO1xuaW1wb3J0ICogYXMgcGF0aCBmcm9tICdub2RlOnBhdGgnO1xuaW1wb3J0IHsgZGVjb2RlVGV4dCB9IGZyb20gJy4uL2NvcmUvYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuLi9jb3JlL2Vycm9ycy50cyc7XG5pbXBvcnQgeyBwYXJzZUtleVZhbHVlcywgdHlwZSBLZXlWYWx1ZXMgfSBmcm9tICcuLi9jb3JlL2tleXZhbHVlcy50cyc7XG5pbXBvcnQgdHlwZSB7IEZpbGVIaXQsIEZpbGVQcm92aWRlciwgRmlsZVJlZiB9IGZyb20gJy4uL2NvcmUvcHJvdmlkZXIudHMnO1xuaW1wb3J0IHsgcGFyc2VWcGtJbmRleCwgVlBLX0lOX0RJUiwgdHlwZSBWcGtJbmRleCB9IGZyb20gJy4uL2NvcmUvdnBrLnRzJztcblxuaW1wb3J0IHR5cGUgeyBUZXh0dXJlTWF0Y2ggfSBmcm9tICcuL2FwaS50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZU1vZGVsIHsgcGF0aDogc3RyaW5nOyBvcmlnaW46IHN0cmluZzsgcmVmOiBGaWxlUmVmOyB9XG5cbmNvbnN0IGNoaWxkID0gKGt2OiBLZXlWYWx1ZXMsIGtleTogc3RyaW5nKTogS2V5VmFsdWVzID0+IChrdi5maW5kKChlKSA9PiBlWzBdLnRvTG93ZXJDYXNlKCkgPT09IGtleS50b0xvd2VyQ2FzZSgpICYmIHR5cGVvZiBlWzFdICE9PSAnc3RyaW5nJyk/LlsxXSBhcyBLZXlWYWx1ZXMpID8/IFtdO1xuY29uc3QgaXNEaXIgPSAocDogc3RyaW5nKTogYm9vbGVhbiA9PiB7IHRyeSB7IHJldHVybiBzdGF0U3luYyhwKS5pc0RpcmVjdG9yeSgpOyB9IGNhdGNoIHsgcmV0dXJuIGZhbHNlOyB9IH07XG5jb25zdCB0b0dhbWUgPSAocDogc3RyaW5nKTogc3RyaW5nID0+IHAudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmV4cG9ydCBjbGFzcyBWcGtBcmNoaXZlIHtcbiAgcHJpdmF0ZSBjb25zdHJ1Y3RvcihyZWFkb25seSBmaWxlOiBzdHJpbmcsIHByaXZhdGUgcmVhZG9ubHkgaW5kZXg6IFZwa0luZGV4LCBwcml2YXRlIHJlYWRvbmx5IGRpcjogVWludDhBcnJheSkge31cblxuICBzdGF0aWMgYXN5bmMgb3BlbihmaWxlOiBzdHJpbmcpOiBQcm9taXNlPFZwa0FyY2hpdmU+IHtcbiAgICBjb25zdCBkaXIgPSBhd2FpdCBmcy5yZWFkRmlsZShmaWxlKTtcbiAgICByZXR1cm4gbmV3IFZwa0FyY2hpdmUoZmlsZSwgcGFyc2VWcGtJbmRleChkaXIsIHBhdGguYmFzZW5hbWUoZmlsZSkpLCBkaXIpO1xuICB9XG4gIGhhcyhwOiBzdHJpbmcpOiBib29sZWFuIHsgcmV0dXJuIHRoaXMuaW5kZXguZW50cmllcy5oYXMocCk7IH1cbiAgcGF0aHMoKTogSXRlcmFibGU8c3RyaW5nPiB7IHJldHVybiB0aGlzLmluZGV4LmVudHJpZXMua2V5cygpOyB9XG5cbiAgYXN5bmMgcmVhZChwOiBzdHJpbmcpOiBQcm9taXNlPFVpbnQ4QXJyYXkgfCBudWxsPiB7XG4gICAgY29uc3QgZSA9IHRoaXMuaW5kZXguZW50cmllcy5nZXQocCk7XG4gICAgaWYgKCFlKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBvdXQgPSBuZXcgVWludDhBcnJheShlLnByZWxvYWRMZW5ndGggKyBlLmxlbmd0aCk7XG4gICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShlLnByZWxvYWRPZmZzZXQsIGUucHJlbG9hZE9mZnNldCArIGUucHJlbG9hZExlbmd0aCkpO1xuICAgIGlmIChlLmxlbmd0aCA9PT0gMCkgcmV0dXJuIG91dDtcbiAgICBpZiAoZS5hcmNoaXZlID09PSBWUEtfSU5fRElSKSB7XG4gICAgICBjb25zdCBhdCA9IHRoaXMuaW5kZXguZGF0YU9mZnNldCArIGUub2Zmc2V0O1xuICAgICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShhdCwgYXQgKyBlLmxlbmd0aCksIGUucHJlbG9hZExlbmd0aCk7XG4gICAgICByZXR1cm4gb3V0O1xuICAgIH1cbiAgICBjb25zdCBwYXJ0ID0gdGhpcy5maWxlLnJlcGxhY2UoL19kaXJcXC52cGskL2ksIGBfJHtTdHJpbmcoZS5hcmNoaXZlKS5wYWRTdGFydCgzLCAnMCcpfS52cGtgKTtcbiAgICBjb25zdCBoID0gYXdhaXQgZnMub3BlbihwYXJ0LCAncicpO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB7IGJ5dGVzUmVhZCB9ID0gYXdhaXQgaC5yZWFkKG91dCwgZS5wcmVsb2FkTGVuZ3RoLCBlLmxlbmd0aCwgZS5vZmZzZXQpO1xuICAgICAgaWYgKGJ5dGVzUmVhZCAhPT0gZS5sZW5ndGgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdBcmNoaXZlIGR1IGpldSBpbmNvbXBsXHUwMEU4dGUnLCBgJHtwYXRoLmJhc2VuYW1lKHBhcnQpfSBlc3QgdHJvbnF1XHUwMEU5ZS5gLCAnVlx1MDBFOXJpZmlleiBsXHUyMDE5aW50XHUwMEU5Z3JpdFx1MDBFOSBkZXMgZmljaGllcnMgZHUgamV1IGRhbnMgU3RlYW0uJyk7XG4gICAgfSBmaW5hbGx5IHsgYXdhaXQgaC5jbG9zZSgpOyB9XG4gICAgcmV0dXJuIG91dDtcbiAgfVxufVxuXG50eXBlIE1vdW50ID0geyBraW5kOiAndnBrJzsgYXJjaGl2ZTogVnBrQXJjaGl2ZSB9IHwgeyBraW5kOiAnZGlyJzsgcm9vdDogc3RyaW5nIH07XG5cbmV4cG9ydCBjbGFzcyBHYW1lRmlsZXMgaW1wbGVtZW50cyBGaWxlUHJvdmlkZXIge1xuICBwcml2YXRlIG1vdW50czogTW91bnRbXSA9IFtdO1xuICBwcml2YXRlIHVzZXJSb290czogc3RyaW5nW10gPSBbXTtcbiAgLyoqIFByb2JsXHUwMEU4bWVzIHJlbmNvbnRyXHUwMEU5cyBlbiBvdXZyYW50IGxlcyBhcmNoaXZlcyBkdSBqZXUuICovXG4gIHdhcm5pbmdzOiBzdHJpbmdbXSA9IFtdO1xuICBnYW1lRGlyID0gJyc7XG5cbiAgLyoqIERvc3NpZXJzIHN1cHBsXHUwMEU5bWVudGFpcmVzIGRlIGwndXRpbGlzYXRldXIsIGZvdWlsbFx1MDBFOXMgY29tbWUgZGVzIGNvbnRlbnVzIGRlIGpldS4gKi9cbiAgc2V0VXNlclJvb3RzKHJvb3RzOiBzdHJpbmdbXSk6IHZvaWQgeyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLnVzZXJSb290cyA9IHJvb3RzLmZpbHRlcigocikgPT4gaXNEaXIocGF0aC5qb2luKHIsICdtYXRlcmlhbHMnKSkgfHwgaXNEaXIocGF0aC5qb2luKHIsICdtb2RlbHMnKSkpOyB9XG5cbiAgLyoqIEFjY2VwdGUgbGUgZG9zc2llciBkJ2luc3RhbGxhdGlvbiBvdSBzb24gc291cy1kb3NzaWVyIFx1MDBBQiBjc3RyaWtlIFx1MDBCQi4gUmVudm9pZSBsZSBkb3NzaWVyIG5vcm1hbGlzXHUwMEU5LCBvdSBudWxsLiAqL1xuICBzdGF0aWMgbm9ybWFsaXplR2FtZURpcihkaXI6IHN0cmluZyk6IHN0cmluZyB8IG51bGwge1xuICAgIGZvciAoY29uc3QgZCBvZiBbZGlyLCBwYXRoLmRpcm5hbWUoZGlyKV0pIGlmIChleGlzdHNTeW5jKHBhdGguam9pbihkLCAnY3N0cmlrZScsICdnYW1laW5mby50eHQnKSkpIHJldHVybiBkO1xuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgYXN5bmMgbW91bnRHYW1lKGRpcjogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5tb3VudHMgPSBbXTsgdGhpcy53YXJuaW5ncyA9IFtdOyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLmdhbWVEaXIgPSBkaXI7XG4gICAgaWYgKCFkaXIpIHJldHVybjtcbiAgICBjb25zdCBtb2QgPSBwYXRoLmpvaW4oZGlyLCAnY3N0cmlrZScpO1xuICAgIGNvbnN0IGluZm8gPSBwYXJzZUtleVZhbHVlcyhkZWNvZGVUZXh0KGF3YWl0IGZzLnJlYWRGaWxlKHBhdGguam9pbihtb2QsICdnYW1laW5mby50eHQnKSkpKTtcbiAgICBjb25zdCBzZWFyY2hQYXRocyA9IGNoaWxkKGNoaWxkKGNoaWxkKGluZm8sICdHYW1lSW5mbycpLCAnRmlsZVN5c3RlbScpLCAnU2VhcmNoUGF0aHMnKTtcbiAgICBjb25zdCBzZWVuID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gICAgY29uc3QgbW91bnREaXIgPSAocm9vdDogc3RyaW5nKTogdm9pZCA9PiB7IGlmICghc2Vlbi5oYXMocm9vdC50b0xvd2VyQ2FzZSgpKSAmJiBpc0Rpcihyb290KSkgeyBzZWVuLmFkZChyb290LnRvTG93ZXJDYXNlKCkpOyB0aGlzLm1vdW50cy5wdXNoKHsga2luZDogJ2RpcicsIHJvb3QgfSk7IH0gfTtcbiAgICBjb25zdCBtb3VudFZwayA9IGFzeW5jIChmaWxlOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICAgIGNvbnN0IHJlYWwgPSBleGlzdHNTeW5jKGZpbGUpID8gZmlsZSA6IGZpbGUucmVwbGFjZSgvXFwudnBrJC9pLCAnX2Rpci52cGsnKTtcbiAgICAgIGlmIChzZWVuLmhhcyhyZWFsLnRvTG93ZXJDYXNlKCkpIHx8ICFleGlzdHNTeW5jKHJlYWwpKSByZXR1cm47XG4gICAgICBzZWVuLmFkZChyZWFsLnRvTG93ZXJDYXNlKCkpO1xuICAgICAgdHJ5IHsgdGhpcy5tb3VudHMucHVzaCh7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiBhd2FpdCBWcGtBcmNoaXZlLm9wZW4ocmVhbCkgfSk7IH1cbiAgICAgIGNhdGNoIChlKSB7IHRoaXMud2FybmluZ3MucHVzaChgJHtwYXRoLmJhc2VuYW1lKHJlYWwpfSA6ICR7ZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpfWApOyB9XG4gICAgfTtcbiAgICBmb3IgKGNvbnN0IFssIHZhbHVlXSBvZiBzZWFyY2hQYXRocykge1xuICAgICAgaWYgKHR5cGVvZiB2YWx1ZSAhPT0gJ3N0cmluZycpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgcCA9IHZhbHVlLmluY2x1ZGVzKCd8Z2FtZWluZm9fcGF0aHwnKSA/IHBhdGguam9pbihtb2QsIHZhbHVlLnJlcGxhY2UoJ3xnYW1laW5mb19wYXRofCcsICcnKSkgOiBwYXRoLmpvaW4oZGlyLCB2YWx1ZS5yZXBsYWNlKCd8YWxsX3NvdXJjZV9lbmdpbmVfcGF0aHN8JywgJycpKTtcbiAgICAgIGlmIChwLmVuZHNXaXRoKCcqJykpIHtcbiAgICAgICAgY29uc3QgcGFyZW50ID0gcGF0aC5kaXJuYW1lKHApO1xuICAgICAgICBpZiAoIWlzRGlyKHBhcmVudCkpIGNvbnRpbnVlO1xuICAgICAgICBmb3IgKGNvbnN0IGUgb2YgKGF3YWl0IGZzLnJlYWRkaXIocGFyZW50LCB7IHdpdGhGaWxlVHlwZXM6IHRydWUgfSkpLnNvcnQoKGEsIGIpID0+IGEubmFtZS5sb2NhbGVDb21wYXJlKGIubmFtZSkpKSB7XG4gICAgICAgICAgaWYgKGUuaXNEaXJlY3RvcnkoKSkgbW91bnREaXIocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgICAgZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KGUubmFtZSkgJiYgIS9fXFxkezN9XFwudnBrJC9pLnRlc3QoZS5uYW1lKSkgYXdhaXQgbW91bnRWcGsocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KHApKSBhd2FpdCBtb3VudFZwayhwKTtcbiAgICAgIGVsc2UgbW91bnREaXIocGF0aC5yZXNvbHZlKHApKTtcbiAgICB9XG4gIH1cblxuICBhc3luYyByZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdD4ge1xuICAgIGlmIChyZWYua2luZCA9PT0gJ2Rpc2snKSB7XG4gICAgICB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9XG4gICAgICBjYXRjaCAoZSkge1xuICAgICAgICBjb25zdCBjb2RlID0gKGUgYXMgTm9kZUpTLkVycm5vRXhjZXB0aW9uKS5jb2RlO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VOT0VOVCcpIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGludHJvdXZhYmxlJywgYCR7cmVmLnBhdGh9IG5cdTIwMTlleGlzdGUgcGx1cyBcdTAwRTAgY2V0IGVtcGxhY2VtZW50LmAsICdJbCBhIHBldXQtXHUwMEVBdHJlIFx1MDBFOXRcdTAwRTkgZFx1MDBFOXBsYWNcdTAwRTksIHJlbm9tbVx1MDBFOSBvdSBzdXBwcmltXHUwMEU5LicpO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VBQ0NFUycgfHwgY29kZSA9PT0gJ0VQRVJNJyB8fCBjb2RlID09PSAnRUJVU1knKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignRmljaGllciBpbmFjY2Vzc2libGUnLCBgV2luZG93cyByZWZ1c2UgbGEgbGVjdHVyZSBkZSAke3JlZi5wYXRofS5gLCAnRmVybWV6IGxlIHByb2dyYW1tZSBxdWkgbFx1MjAxOXV0aWxpc2Ugb3Ugdlx1MDBFOXJpZmlleiB2b3MgZHJvaXRzIGRcdTIwMTlhY2NcdTAwRThzLicpO1xuICAgICAgICB0aHJvdyBlO1xuICAgICAgfVxuICAgIH1cbiAgICBjb25zdCBtID0gdGhpcy5tb3VudHMuZmluZCgoeCkgPT4geC5raW5kID09PSAndnBrJyAmJiB4LmFyY2hpdmUuZmlsZS50b0xvd2VyQ2FzZSgpID09PSByZWYuYXJjaGl2ZS50b0xvd2VyQ2FzZSgpKTtcbiAgICBjb25zdCBhcmNoaXZlID0gbT8ua2luZCA9PT0gJ3ZwaycgPyBtLmFyY2hpdmUgOiBleGlzdHNTeW5jKHJlZi5hcmNoaXZlKSA/IGF3YWl0IFZwa0FyY2hpdmUub3BlbihyZWYuYXJjaGl2ZSkgOiBudWxsO1xuICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBhcmNoaXZlPy5yZWFkKHRvR2FtZShyZWYucGF0aCkpO1xuICAgIGlmICghZGF0YSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgaW50cm91dmFibGUnLCBgJHtyZWYucGF0aH0gblx1MjAxOWVzdCBwbHVzIHByXHUwMEU5c2VudCBkYW5zIGxlcyBhcmNoaXZlcyBkdSBqZXUuYCwgJ1ZcdTAwRTlyaWZpZXogbGUgZG9zc2llciBkZSBDb3VudGVyLVN0cmlrZTogU291cmNlIGRhbnMgbGVzIHBhcmFtXHUwMEU4dHJlcy4nKTtcbiAgICByZXR1cm4geyByZWYsIGRhdGEgfTtcbiAgfVxuXG4gIGFzeW5jIHNpYmxpbmcocmVmOiBGaWxlUmVmLCBuYW1lOiBzdHJpbmcpOiBQcm9taXNlPEZpbGVIaXQgfCBudWxsPiB7XG4gICAgY29uc3QgbmV4dDogRmlsZVJlZiA9IHJlZi5raW5kID09PSAnZGlzaycgPyB7IGtpbmQ6ICdkaXNrJywgcGF0aDogcGF0aC5qb2luKHBhdGguZGlybmFtZShyZWYucGF0aCksIG5hbWUpIH0gOiB7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiByZWYuYXJjaGl2ZSwgcGF0aDogdG9HYW1lKHBhdGgucG9zaXguam9pbihwYXRoLnBvc2l4LmRpcm5hbWUocmVmLnBhdGgpLCBuYW1lKSkgfTtcbiAgICByZXR1cm4gdGhpcy50cnlSZWFkKG5leHQpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyB0cnlSZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+IHtcbiAgICBpZiAocmVmLmtpbmQgPT09ICdkaXNrJykgeyB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9IGNhdGNoIHsgcmV0dXJuIG51bGw7IH0gfVxuICAgIGNvbnN0IG0gPSB0aGlzLm1vdW50cy5maW5kKCh4KSA9PiB4LmtpbmQgPT09ICd2cGsnICYmIHguYXJjaGl2ZS5maWxlID09PSByZWYuYXJjaGl2ZSk7XG4gICAgaWYgKG0/LmtpbmQgIT09ICd2cGsnIHx8ICFtLmFyY2hpdmUuaGFzKHJlZi5wYXRoKSkgcmV0dXJuIG51bGw7XG4gICAgcmV0dXJuIHRoaXMucmVhZChyZWYpO1xuICB9XG5cbiAgLyoqIFJhY2luZXMgZGUgY29udGVudSBkXHUwMEU5ZHVpdGVzIGRlIGwnZW1wbGFjZW1lbnQgZHUgbW9kXHUwMEU4bGUgKGRvc3NpZXJzIGNvbnRlbmFudCBtb2RlbHMvIG91IG1hdGVyaWFscy8pLiAqL1xuICBwcml2YXRlIHN0YXRpYyBjb250ZXh0Um9vdHMocmVmOiBGaWxlUmVmKTogc3RyaW5nW10ge1xuICAgIGlmIChyZWYua2luZCAhPT0gJ2Rpc2snKSByZXR1cm4gW107XG4gICAgY29uc3Qgcm9vdHM6IHN0cmluZ1tdID0gW107XG4gICAgbGV0IGRpciA9IHBhdGguZGlybmFtZShyZWYucGF0aCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAxMjsgaSsrKSB7XG4gICAgICBjb25zdCBwYXJlbnQgPSBwYXRoLmRpcm5hbWUoZGlyKTtcbiAgICAgIGlmIChwYXRoLmJhc2VuYW1lKGRpcikudG9Mb3dlckNhc2UoKSA9PT0gJ21vZGVscycpIHJvb3RzLnB1c2gocGFyZW50KTtcbiAgICAgIGVsc2UgaWYgKGlzRGlyKHBhdGguam9pbihkaXIsICdtYXRlcmlhbHMnKSkpIHJvb3RzLnB1c2goZGlyKTtcbiAgICAgIGlmIChwYXJlbnQgPT09IGRpcikgYnJlYWs7XG4gICAgICBkaXIgPSBwYXJlbnQ7XG4gICAgfVxuICAgIHJldHVybiBbLi4ubmV3IFNldChyb290cyldO1xuICB9XG5cbiAgYXN5bmMgcmVzb2x2ZShnYW1lUGF0aDogc3RyaW5nLCBjb250ZXh0OiBGaWxlUmVmKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD4ge1xuICAgIGNvbnN0IHAgPSB0b0dhbWUoZ2FtZVBhdGgpO1xuICAgIGlmIChwLnNwbGl0KCcvJykuaW5jbHVkZXMoJy4uJykpIHJldHVybiBudWxsO1xuICAgIGZvciAoY29uc3Qgcm9vdCBvZiBbLi4uR2FtZUZpbGVzLmNvbnRleHRSb290cyhjb250ZXh0KSwgLi4udGhpcy51c2VyUm9vdHNdKSB7XG4gICAgICBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihyb290LCBwKSB9KTtcbiAgICAgIGlmIChoaXQpIHJldHVybiBoaXQ7XG4gICAgfVxuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLm1vdW50cykge1xuICAgICAgaWYgKG0ua2luZCA9PT0gJ3ZwaycpIHsgaWYgKG0uYXJjaGl2ZS5oYXMocCkpIHJldHVybiB0aGlzLnJlYWQoeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSk7IH1cbiAgICAgIGVsc2UgeyBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihtLnJvb3QsIHApIH0pOyBpZiAoaGl0KSByZXR1cm4gaGl0OyB9XG4gICAgfVxuICAgIC8vIERlcm5pZXIgcmVjb3VycyBwb3VyIGxlcyBhcmNoaXZlcyBkXHUwMEU5Y29tcHJlc3NcdTAwRTllcyBcdTAwQUIgXHUwMEUwIHBsYXQgXHUwMEJCIDogdGV4dHVyZXMgcG9zXHUwMEU5ZXMgXHUwMEUwIGNcdTAwRjR0XHUwMEU5IGR1IG1vZFx1MDBFOGxlLlxuICAgIGlmIChjb250ZXh0LmtpbmQgPT09ICdkaXNrJyAmJiAvXFwuKHZtdHx2dGYpJC8udGVzdChwKSkgcmV0dXJuIHRoaXMuc2libGluZyhjb250ZXh0LCBwYXRoLnBvc2l4LmJhc2VuYW1lKHApKTtcbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIHByaXZhdGUgbG9vc2VUZXh0dXJlczogUHJvbWlzZTxUZXh0dXJlTWF0Y2hbXT4gfCBudWxsID0gbnVsbDtcblxuICAvKiogUmVjaGVyY2hlIGRlcyB0ZXh0dXJlcyBwYXIgbm9tIGRhbnMgbGUgamV1IGV0IGxlcyBkb3NzaWVycyBham91dFx1MDBFOXMuICovXG4gIGFzeW5jIHNlYXJjaFRleHR1cmVzKHF1ZXJ5OiBzdHJpbmcsIGxpbWl0OiBudW1iZXIpOiBQcm9taXNlPFRleHR1cmVNYXRjaFtdPiB7XG4gICAgY29uc3Qgd29yZHMgPSB0b0dhbWUocXVlcnkpLnNwbGl0KC9cXHMrLykuZmlsdGVyKEJvb2xlYW4pLCBvdXQ6IFRleHR1cmVNYXRjaFtdID0gW107XG4gICAgaWYgKCF3b3Jkcy5sZW5ndGgpIHJldHVybiBvdXQ7XG4gICAgY29uc3QgYWRkID0gKHQ6IFRleHR1cmVNYXRjaCk6IHZvaWQgPT4geyBpZiAob3V0Lmxlbmd0aCA8IGxpbWl0ICYmIHdvcmRzLmV2ZXJ5KCh3KSA9PiB0LnBhdGguaW5jbHVkZXModykpKSBvdXQucHVzaCh0KTsgfTtcbiAgICB0aGlzLmxvb3NlVGV4dHVyZXMgPz89IChhc3luYyAoKSA9PiB7XG4gICAgICBjb25zdCByb290cyA9IFsuLi50aGlzLnVzZXJSb290cywgLi4udGhpcy5tb3VudHMuZmxhdE1hcCgobSkgPT4gKG0ua2luZCA9PT0gJ2RpcicgPyBbbS5yb290XSA6IFtdKSldO1xuICAgICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChyb290cy5tYXAoYXN5bmMgKHJvb3QpID0+IChhd2FpdCBmaW5kRmlsZXMocGF0aC5qb2luKHJvb3QsICdtYXRlcmlhbHMnKSwgL1xcLnZ0ZiQvaSwgNTAwMDApKS5tYXAoKGYpOiBUZXh0dXJlTWF0Y2ggPT4gKHsgcGF0aDogdG9HYW1lKHBhdGgucmVsYXRpdmUocm9vdCwgZikpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmIH0sIG9yaWdpbjogcm9vdCB9KSkpKTtcbiAgICAgIHJldHVybiBsaXN0cy5mbGF0KCk7XG4gICAgfSkoKTtcbiAgICAoYXdhaXQgdGhpcy5sb29zZVRleHR1cmVzKS5mb3JFYWNoKGFkZCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSBpZiAobS5raW5kID09PSAndnBrJykgZm9yIChjb25zdCBwIG9mIG0uYXJjaGl2ZS5wYXRocygpKSBpZiAocC5lbmRzV2l0aCgnLnZ0ZicpKSBhZGQoeyBwYXRoOiBwLCByZWY6IHsga2luZDogJ3ZwaycsIGFyY2hpdmU6IG0uYXJjaGl2ZS5maWxlLCBwYXRoOiBwIH0sIG9yaWdpbjogcGF0aC5iYXNlbmFtZShtLmFyY2hpdmUuZmlsZSkgfSk7XG4gICAgcmV0dXJuIG91dDtcbiAgfVxuXG4gIC8qKiBUb3VzIGxlcyBtb2RcdTAwRThsZXMgZHUgamV1IChhcmNoaXZlcyBldCBkb3NzaWVycyksIHNhbnMgZG91YmxvbnMuICovXG4gIGFzeW5jIGxpc3RNb2RlbHMoKTogUHJvbWlzZTxHYW1lTW9kZWxbXT4ge1xuICAgIGNvbnN0IG91dCA9IG5ldyBNYXA8c3RyaW5nLCBHYW1lTW9kZWw+KCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSB7XG4gICAgICBpZiAobS5raW5kID09PSAndnBrJykge1xuICAgICAgICBjb25zdCBvcmlnaW4gPSBwYXRoLmJhc2VuYW1lKG0uYXJjaGl2ZS5maWxlKS5yZXBsYWNlKC9fZGlyXFwudnBrJC9pLCAnLnZwaycpO1xuICAgICAgICBmb3IgKGNvbnN0IHAgb2YgbS5hcmNoaXZlLnBhdGhzKCkpIGlmIChwLmVuZHNXaXRoKCcubWRsJykgJiYgIW91dC5oYXMocCkpIG91dC5zZXQocCwgeyBwYXRoOiBwLCBvcmlnaW4sIHJlZjogeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSB9KTtcbiAgICAgIH0gZWxzZSBmb3IgKGNvbnN0IGZpbGUgb2YgYXdhaXQgZmluZE1vZGVscyhwYXRoLmpvaW4obS5yb290LCAnbW9kZWxzJyksIDUwMDAwKSkge1xuICAgICAgICBjb25zdCBwID0gdG9HYW1lKHBhdGgucmVsYXRpdmUobS5yb290LCBmaWxlKSk7XG4gICAgICAgIGlmICghb3V0LmhhcyhwKSkgb3V0LnNldChwLCB7IHBhdGg6IHAsIG9yaWdpbjogcGF0aC5yZWxhdGl2ZSh0aGlzLmdhbWVEaXIsIG0ucm9vdCkucmVwbGFjZSgvXFxcXC9nLCAnLycpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmaWxlIH0gfSk7XG4gICAgICB9XG4gICAgfVxuICAgIHJldHVybiBbLi4ub3V0LnZhbHVlcygpXS5zb3J0KChhLCBiKSA9PiAoYS5wYXRoIDwgYi5wYXRoID8gLTEgOiAxKSk7XG4gIH1cbn1cblxuLyoqIFJlY2hlcmNoZSByXHUwMEU5Y3Vyc2l2ZSBkZSBmaWNoaWVycyAubWRsLCBsaW1pdFx1MDBFOWUgcG91ciByZXN0ZXIgclx1MDBFOWFjdGl2ZS4gKi9cbmV4cG9ydCBjb25zdCBmaW5kTW9kZWxzID0gKHJvb3Q6IHN0cmluZywgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+ID0+IGZpbmRGaWxlcyhyb290LCAvXFwubWRsJC9pLCBsaW1pdCk7XG5cbmFzeW5jIGZ1bmN0aW9uIGZpbmRGaWxlcyhyb290OiBzdHJpbmcsIHBhdHRlcm46IFJlZ0V4cCwgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+IHtcbiAgY29uc3Qgb3V0OiBzdHJpbmdbXSA9IFtdLCBxdWV1ZSA9IFtyb290XTtcbiAgd2hpbGUgKHF1ZXVlLmxlbmd0aCAmJiBvdXQubGVuZ3RoIDwgbGltaXQpIHtcbiAgICBjb25zdCBiYXRjaCA9IHF1ZXVlLnNwbGljZSgwLCAzMik7XG4gICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChiYXRjaC5tYXAoKGQpID0+IGZzLnJlYWRkaXIoZCwgeyB3aXRoRmlsZVR5cGVzOiB0cnVlIH0pLnRoZW4oKGwpID0+ICh7IGQsIGwgfSksICgpID0+ICh7IGQsIGw6IFtdIH0pKSkpO1xuICAgIGZvciAoY29uc3QgeyBkLCBsIH0gb2YgbGlzdHMpIGZvciAoY29uc3QgZSBvZiBsKSB7XG4gICAgICBpZiAoZS5pc0RpcmVjdG9yeSgpKSB7IGlmICghL14obm9kZV9tb2R1bGVzfFxcJHJlY3ljbGVcXC5iaW58c3lzdGVtIHZvbHVtZSBpbmZvcm1hdGlvbikkL2kudGVzdChlLm5hbWUpKSBxdWV1ZS5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTsgfVxuICAgICAgZWxzZSBpZiAocGF0dGVybi50ZXN0KGUubmFtZSkpIG91dC5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cbiIsICIvKiogRXJyZXVyIGRlc3Rpblx1MDBFOWUgXHUwMEUwIGwndXRpbGlzYXRldXIgOiB1biB0aXRyZSBzaW1wbGUsIHVuZSBleHBsaWNhdGlvbiBldCB1bmUgcGlzdGUgZGUgc29sdXRpb24uICovXG5leHBvcnQgY2xhc3MgTW9kZWxFcnJvciBleHRlbmRzIEVycm9yIHtcbiAgY29uc3RydWN0b3IoXG4gICAgcmVhZG9ubHkgdGl0bGU6IHN0cmluZyxcbiAgICBtZXNzYWdlOiBzdHJpbmcsXG4gICAgcmVhZG9ubHkgaGludCA9ICcnLFxuICApIHtcbiAgICBzdXBlcihtZXNzYWdlKTtcbiAgICB0aGlzLm5hbWUgPSAnTW9kZWxFcnJvcic7XG4gIH1cbn1cblxuZXhwb3J0IHR5cGUgU2V2ZXJpdHkgPSAnZXJyZXVyJyB8ICdhdmVydGlzc2VtZW50JyB8ICdpbmZvJztcblxuLyoqIFByb2JsXHUwMEU4bWUgbm9uIGJsb3F1YW50IHJlbmNvbnRyXHUwMEU5IHBlbmRhbnQgbGUgY2hhcmdlbWVudC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgRGlhZ25vc3RpYyB7XG4gIHNldmVyaXR5OiBTZXZlcml0eTtcbiAgdGl0bGU6IHN0cmluZztcbiAgZGV0YWlsOiBzdHJpbmc7XG59XG4iLCAiaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuY29uc3QgYXNjaWkgPSBuZXcgVGV4dERlY29kZXIoJ3dpbmRvd3MtMTI1MicpO1xuXG4vKiogTGVjdGV1ciBiaW5haXJlIHBldGl0LWJvdXRpc3RlIFx1MDBFMCBhY2NcdTAwRThzIGFic29sdSwgYXZlYyBjb250clx1MDBGNGxlIGRlcyBsaW1pdGVzLiAqL1xuZXhwb3J0IGNsYXNzIEJpbmFyeVJlYWRlciB7XG4gIHJlYWRvbmx5IHZpZXc6IERhdGFWaWV3O1xuICByZWFkb25seSBsZW5ndGg6IG51bWJlcjtcblxuICBjb25zdHJ1Y3RvcihcbiAgICByZWFkb25seSBieXRlczogVWludDhBcnJheSxcbiAgICByZWFkb25seSBsYWJlbDogc3RyaW5nLFxuICApIHtcbiAgICB0aGlzLnZpZXcgPSBuZXcgRGF0YVZpZXcoYnl0ZXMuYnVmZmVyLCBieXRlcy5ieXRlT2Zmc2V0LCBieXRlcy5ieXRlTGVuZ3RoKTtcbiAgICB0aGlzLmxlbmd0aCA9IGJ5dGVzLmJ5dGVMZW5ndGg7XG4gIH1cblxuICAvKiogVlx1MDBFOXJpZmllIHF1J3VuIGJsb2MgZXN0IGVudGlcdTAwRThyZW1lbnQgY29udGVudSBkYW5zIGxlIGZpY2hpZXIuICovXG4gIG5lZWQob2Zmc2V0OiBudW1iZXIsIHNpemU6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICghKG9mZnNldCA+PSAwICYmIHNpemUgPj0gMCAmJiBvZmZzZXQgKyBzaXplIDw9IHRoaXMubGVuZ3RoKSkge1xuICAgICAgdGhyb3cgbmV3IE1vZGVsRXJyb3IoXG4gICAgICAgICdGaWNoaWVyIGVuZG9tbWFnXHUwMEU5IG91IGluY29tcGxldCcsXG4gICAgICAgIGBMZSBmaWNoaWVyICR7dGhpcy5sYWJlbH0gcydhcnJcdTAwRUF0ZSBhdmFudCBsYSBmaW4gYXR0ZW5kdWUgZGUgc2VzIGRvbm5cdTAwRTllcy5gLFxuICAgICAgICAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZHUgZmljaGllciA6IGNlbGxlLWNpIGVzdCBwcm9iYWJsZW1lbnQgdHJvbnF1XHUwMEU5ZS4nLFxuICAgICAgKTtcbiAgICB9XG4gIH1cblxuICAvKiogVlx1MDBFOXJpZmllIHVuIHRhYmxlYXUgZXQgcmVudm9pZSBzb24gbm9tYnJlIGQnXHUwMEU5bFx1MDBFOW1lbnRzLiAqL1xuICB0YWJsZShvZmZzZXQ6IG51bWJlciwgY291bnQ6IG51bWJlciwgc3RyaWRlOiBudW1iZXIpOiBudW1iZXIge1xuICAgIGlmIChjb3VudCA9PT0gMCkgcmV0dXJuIDA7XG4gICAgdGhpcy5uZWVkKG9mZnNldCwgY291bnQgKiBzdHJpZGUpO1xuICAgIHJldHVybiBjb3VudDtcbiAgfVxuXG4gIHU4KG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCAxKTsgcmV0dXJuIHRoaXMudmlldy5nZXRVaW50OChvKTsgfVxuICB1MTYobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDIpOyByZXR1cm4gdGhpcy52aWV3LmdldFVpbnQxNihvLCB0cnVlKTsgfVxuICBpMTYobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDIpOyByZXR1cm4gdGhpcy52aWV3LmdldEludDE2KG8sIHRydWUpOyB9XG4gIHUzMihvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgNCk7IHJldHVybiB0aGlzLnZpZXcuZ2V0VWludDMyKG8sIHRydWUpOyB9XG4gIGkzMihvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgNCk7IHJldHVybiB0aGlzLnZpZXcuZ2V0SW50MzIobywgdHJ1ZSk7IH1cbiAgZjMyKG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCA0KTsgcmV0dXJuIHRoaXMudmlldy5nZXRGbG9hdDMyKG8sIHRydWUpOyB9XG5cbiAgZmxvYXRzKG86IG51bWJlciwgbjogbnVtYmVyKTogbnVtYmVyW10ge1xuICAgIHRoaXMubmVlZChvLCBuICogNCk7XG4gICAgcmV0dXJuIEFycmF5LmZyb20oeyBsZW5ndGg6IG4gfSwgKF8sIGkpID0+IHRoaXMudmlldy5nZXRGbG9hdDMyKG8gKyBpICogNCwgdHJ1ZSkpO1xuICB9XG4gIGludHMobzogbnVtYmVyLCBuOiBudW1iZXIpOiBudW1iZXJbXSB7XG4gICAgdGhpcy5uZWVkKG8sIG4gKiA0KTtcbiAgICByZXR1cm4gQXJyYXkuZnJvbSh7IGxlbmd0aDogbiB9LCAoXywgaSkgPT4gdGhpcy52aWV3LmdldEludDMyKG8gKyBpICogNCwgdHJ1ZSkpO1xuICB9XG4gIHZlYzMobzogbnVtYmVyKTogVmVjMyB7IHJldHVybiB0aGlzLmZsb2F0cyhvLCAzKSBhcyBWZWMzOyB9XG4gIHF1YXQobzogbnVtYmVyKTogUXVhdCB7IHJldHVybiB0aGlzLmZsb2F0cyhvLCA0KSBhcyBRdWF0OyB9XG5cbiAgLyoqIENoYVx1MDBFRW5lIHRlcm1pblx1MDBFOWUgcGFyIHVuIG9jdGV0IG51bC4gKi9cbiAgY3N0cihvOiBudW1iZXIsIG1heCA9IDEwMjQpOiBzdHJpbmcge1xuICAgIGlmIChvIDwgMCB8fCBvID49IHRoaXMubGVuZ3RoKSByZXR1cm4gJyc7XG4gICAgbGV0IGVuZCA9IG87XG4gICAgY29uc3QgbGltaXQgPSBNYXRoLm1pbih0aGlzLmxlbmd0aCwgbyArIG1heCk7XG4gICAgd2hpbGUgKGVuZCA8IGxpbWl0ICYmIHRoaXMuYnl0ZXNbZW5kXSAhPT0gMCkgZW5kKys7XG4gICAgcmV0dXJuIGFzY2lpLmRlY29kZSh0aGlzLmJ5dGVzLnN1YmFycmF5KG8sIGVuZCkpO1xuICB9XG59XG5cbmV4cG9ydCB0eXBlIFZlYzMgPSBbbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG5leHBvcnQgdHlwZSBRdWF0ID0gW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG5cbmV4cG9ydCBjb25zdCBkZWNvZGVUZXh0ID0gKGJ5dGVzOiBVaW50OEFycmF5KTogc3RyaW5nID0+XG4gIGJ5dGVzWzBdID09PSAweGZmICYmIGJ5dGVzWzFdID09PSAweGZlXG4gICAgPyBuZXcgVGV4dERlY29kZXIoJ3V0Zi0xNmxlJykuZGVjb2RlKGJ5dGVzKVxuICAgIDogbmV3IFRleHREZWNvZGVyKCd1dGYtOCcpLmRlY29kZShieXRlcyk7XG4iLCAiLyoqIEFuYWx5c2V1ciBkdSBmb3JtYXQgdGV4dGUgS2V5VmFsdWVzIGRlIFZhbHZlIChWTVQsIGdhbWVpbmZvLnR4dCwgUEhZLCBsaWJyYXJ5Zm9sZGVycy52ZGZcdTIwMjYpLiAqL1xuZXhwb3J0IHR5cGUgS2V5VmFsdWVzID0gW3N0cmluZywgc3RyaW5nIHwgS2V5VmFsdWVzXVtdO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VLZXlWYWx1ZXModGV4dDogc3RyaW5nKTogS2V5VmFsdWVzIHtcbiAgbGV0IGkgPSAwO1xuICBjb25zdCBuID0gdGV4dC5sZW5ndGg7XG5cbiAgZnVuY3Rpb24gdG9rZW4oKTogeyB0ZXh0OiBzdHJpbmc7IHF1b3RlZDogYm9vbGVhbiB9IHwgbnVsbCB7XG4gICAgZm9yICg7Oykge1xuICAgICAgd2hpbGUgKGkgPCBuICYmICh0ZXh0LmNoYXJDb2RlQXQoaSkgPD0gMzIgfHwgdGV4dFtpXSA9PT0gJ1xcdWZlZmYnKSkgaSsrO1xuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJy8nKSB7IHdoaWxlIChpIDwgbiAmJiB0ZXh0W2ldICE9PSAnXFxuJykgaSsrOyBjb250aW51ZTsgfVxuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJyonKSB7IGNvbnN0IGUgPSB0ZXh0LmluZGV4T2YoJyovJywgaSk7IGkgPSBlIDwgMCA/IG4gOiBlICsgMjsgY29udGludWU7IH1cbiAgICAgIGJyZWFrO1xuICAgIH1cbiAgICBpZiAoaSA+PSBuKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjID0gdGV4dFtpXSE7XG4gICAgaWYgKGMgPT09ICd7JyB8fCBjID09PSAnfScpIHsgaSsrOyByZXR1cm4geyB0ZXh0OiBjLCBxdW90ZWQ6IGZhbHNlIH07IH1cbiAgICBpZiAoYyA9PT0gJ1wiJykge1xuICAgICAgY29uc3QgZW5kID0gdGV4dC5pbmRleE9mKCdcIicsIGkgKyAxKSwgc3RvcCA9IGVuZCA8IDAgPyBuIDogZW5kO1xuICAgICAgY29uc3QgcyA9IHRleHQuc2xpY2UoaSArIDEsIHN0b3ApO1xuICAgICAgaSA9IHN0b3AgKyAxO1xuICAgICAgcmV0dXJuIHsgdGV4dDogcywgcXVvdGVkOiB0cnVlIH07XG4gICAgfVxuICAgIGNvbnN0IGZyb20gPSBpO1xuICAgIHdoaWxlIChpIDwgbiAmJiB0ZXh0LmNoYXJDb2RlQXQoaSkgPiAzMiAmJiAhJ3t9XCInLmluY2x1ZGVzKHRleHRbaV0hKSkgaSsrO1xuICAgIHJldHVybiB7IHRleHQ6IHRleHQuc2xpY2UoZnJvbSwgaSksIHF1b3RlZDogZmFsc2UgfTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGJsb2NrKGRlcHRoOiBudW1iZXIpOiBLZXlWYWx1ZXMge1xuICAgIGNvbnN0IG91dDogS2V5VmFsdWVzID0gW107XG4gICAgZm9yICg7Oykge1xuICAgICAgY29uc3Qga2V5ID0gdG9rZW4oKTtcbiAgICAgIGlmICgha2V5IHx8IChrZXkudGV4dCA9PT0gJ30nICYmICFrZXkucXVvdGVkKSkgcmV0dXJuIG91dDtcbiAgICAgIGlmIChrZXkudGV4dCA9PT0gJ3snICYmICFrZXkucXVvdGVkKSB7IGlmIChkZXB0aCA8IDY0KSBvdXQucHVzaChbJycsIGJsb2NrKGRlcHRoICsgMSldKTsgY29udGludWU7IH1cbiAgICAgIGxldCBzYXZlID0gaTtcbiAgICAgIGxldCB2YWx1ZSA9IHRva2VuKCk7XG4gICAgICAvLyBDb25kaXRpb25zIGRlIHBsYXRlZm9ybWUgOiBcImNsXHUwMEU5XCIgWyRXSU4zMl0geyBcdTIwMjYgfVxuICAgICAgaWYgKHZhbHVlICYmICF2YWx1ZS5xdW90ZWQgJiYgL15cXFsuKlxcXSQvLnRlc3QodmFsdWUudGV4dCkpIHsgc2F2ZSA9IGk7IHZhbHVlID0gdG9rZW4oKTsgfVxuICAgICAgaWYgKCF2YWx1ZSkgeyBvdXQucHVzaChba2V5LnRleHQsICcnXSk7IHJldHVybiBvdXQ7IH1cbiAgICAgIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd7Jykgb3V0LnB1c2goW2tleS50ZXh0LCBkZXB0aCA8IDY0ID8gYmxvY2soZGVwdGggKyAxKSA6IFtdXSk7XG4gICAgICBlbHNlIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd9JykgeyBpID0gc2F2ZTsgb3V0LnB1c2goW2tleS50ZXh0LCAnJ10pOyB9XG4gICAgICBlbHNlIHtcbiAgICAgICAgb3V0LnB1c2goW2tleS50ZXh0LCB2YWx1ZS50ZXh0XSk7XG4gICAgICAgIGNvbnN0IGJhY2sgPSBpLCBjb25kID0gdG9rZW4oKTtcbiAgICAgICAgaWYgKCFjb25kIHx8IGNvbmQucXVvdGVkIHx8ICEvXlxcWy4qXFxdJC8udGVzdChjb25kLnRleHQpKSBpID0gYmFjaztcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIGJsb2NrKDApO1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlIGwnaW5kZXggZGVzIGFyY2hpdmVzIFZQSyAodmVyc2lvbnMgMSBldCAyKS4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnBrRW50cnkgeyBhcmNoaXZlOiBudW1iZXI7IG9mZnNldDogbnVtYmVyOyBsZW5ndGg6IG51bWJlcjsgcHJlbG9hZE9mZnNldDogbnVtYmVyOyBwcmVsb2FkTGVuZ3RoOiBudW1iZXI7IH1cbmV4cG9ydCBpbnRlcmZhY2UgVnBrSW5kZXggeyBlbnRyaWVzOiBNYXA8c3RyaW5nLCBWcGtFbnRyeT47IGRhdGFPZmZzZXQ6IG51bWJlcjsgfVxuZXhwb3J0IGNvbnN0IFZQS19JTl9ESVIgPSAweDdmZmY7XG5cbi8qKiBFeHRlbnNpb25zIHV0aWxlcyBcdTAwRTAgbCdhZmZpY2hhZ2UgZCd1biBtb2RcdTAwRThsZSA7IGxlIHJlc3RlIChzb25zXHUyMDI2KSBlc3QgaWdub3JcdTAwRTkgcG91ciBcdTAwRTljb25vbWlzZXIgbGEgbVx1MDBFOW1vaXJlLiAqL1xuY29uc3QgVVNFRlVMID0gbmV3IFNldChbJ21kbCcsICd2dmQnLCAndnR4JywgJ3BoeScsICdhbmknLCAndm10JywgJ3Z0ZiddKTtcblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlVnBrSW5kZXgoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcpOiBWcGtJbmRleCB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDEyIHx8IHIudTMyKDApICE9PSAweDU1YWExMjM0KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignQXJjaGl2ZSBWUEsgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuZSBhcmNoaXZlIFZQSyB2YWxpZGUuYCk7XG4gIGNvbnN0IHZlcnNpb24gPSByLnUzMig0KSwgdHJlZVNpemUgPSByLnUzMig4KTtcbiAgaWYgKHZlcnNpb24gIT09IDEgJiYgdmVyc2lvbiAhPT0gMikgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0FyY2hpdmUgVlBLIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHt2ZXJzaW9ufSBkdSBmb3JtYXQgVlBLLmApO1xuICBsZXQgcCA9IHZlcnNpb24gPT09IDEgPyAxMiA6IDI4O1xuICBjb25zdCBkYXRhT2Zmc2V0ID0gcCArIHRyZWVTaXplO1xuICBjb25zdCBlbnRyaWVzID0gbmV3IE1hcDxzdHJpbmcsIFZwa0VudHJ5PigpO1xuICBjb25zdCBzdHIgPSAoKTogc3RyaW5nID0+IHsgY29uc3QgcyA9IHIuY3N0cihwLCA0MDk2KTsgcCArPSBzLmxlbmd0aCArIDE7IHJldHVybiBzOyB9O1xuICBmb3IgKGxldCBleHQgPSBzdHIoKTsgZXh0OyBleHQgPSBzdHIoKSkge1xuICAgIGNvbnN0IGtlZXAgPSBVU0VGVUwuaGFzKGV4dC50b0xvd2VyQ2FzZSgpKTtcbiAgICBmb3IgKGxldCBkaXIgPSBzdHIoKTsgZGlyOyBkaXIgPSBzdHIoKSkge1xuICAgICAgY29uc3QgcHJlZml4ID0gZGlyID09PSAnICcgPyAnJyA6IGAke2Rpcn0vYDtcbiAgICAgIGZvciAobGV0IG5hbWUgPSBzdHIoKTsgbmFtZTsgbmFtZSA9IHN0cigpKSB7XG4gICAgICAgIHIubmVlZChwLCAxOCk7XG4gICAgICAgIGNvbnN0IHByZWxvYWRMZW5ndGggPSByLnUxNihwICsgNCk7XG4gICAgICAgIGlmIChrZWVwKSBlbnRyaWVzLnNldChgJHtwcmVmaXh9JHtuYW1lfS4ke2V4dH1gLnRvTG93ZXJDYXNlKCksIHsgYXJjaGl2ZTogci51MTYocCArIDYpLCBvZmZzZXQ6IHIudTMyKHAgKyA4KSwgbGVuZ3RoOiByLnUzMihwICsgMTIpLCBwcmVsb2FkT2Zmc2V0OiBwICsgMTgsIHByZWxvYWRMZW5ndGggfSk7XG4gICAgICAgIHAgKz0gMTggKyBwcmVsb2FkTGVuZ3RoO1xuICAgICAgfVxuICAgIH1cbiAgfVxuICByZXR1cm4geyBlbnRyaWVzLCBkYXRhT2Zmc2V0IH07XG59XG4iLCAiLyoqXG4gKiBMZWN0dXJlIGRlIGwnZW4tdFx1MDBFQXRlIGV0IGRlcyB0YWJsZXMgZCd1biBmaWNoaWVyIC5tZGwgKFN0dWRpb01ETCwgXHUwMEFCIElEU1QgXHUwMEJCKS5cbiAqIERcdTAwRTljYWxhZ2VzIGlzc3VzIGRlIHB1YmxpYy9zdHVkaW8uaCAoU291cmNlIFNESyAyMDEzKS5cbiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyLCB0eXBlIFF1YXQsIHR5cGUgVmVjMyB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBjb25zdCBNSU5fVkVSU0lPTiA9IDQ0O1xuZXhwb3J0IGNvbnN0IE1BWF9WRVJTSU9OID0gNDk7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQm9uZSB7XG4gIGluZGV4OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgcGFyZW50OiBudW1iZXI7XG4gIHBvczogVmVjMzsgcXVhdDogUXVhdDsgcm90OiBWZWMzOyBwb3NTY2FsZTogVmVjMzsgcm90U2NhbGU6IFZlYzM7XG4gIHBvc2VUb0JvbmU6IG51bWJlcltdOyBhbGlnbm1lbnQ6IFF1YXQ7XG4gIGZsYWdzOiBudW1iZXI7IHByb2NUeXBlOiBudW1iZXI7IHByb2NPZmZzZXQ6IG51bWJlcjtcbiAgcGh5c2ljc0JvbmU6IG51bWJlcjsgc3VyZmFjZVByb3A6IHN0cmluZztcbn1cbmV4cG9ydCBpbnRlcmZhY2UgTWRsVGV4dHVyZSB7IG5hbWU6IHN0cmluZzsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxNZXNoIHtcbiAgbWF0ZXJpYWw6IG51bWJlcjsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4T2Zmc2V0OiBudW1iZXI7IG51bUZsZXhlczogbnVtYmVyO1xuICAvKiogMSA9IGdsb2JlIG9jdWxhaXJlIDsgYG1hdGVyaWFsUGFyYW1gIGRcdTAwRTlzaWduZSBhbG9ycyBsJ1x1MDE1M2lsLiAqL1xuICBtYXRlcmlhbFR5cGU6IG51bWJlcjsgbWF0ZXJpYWxQYXJhbTogbnVtYmVyOyBjZW50ZXI6IFZlYzM7XG59XG5leHBvcnQgaW50ZXJmYWNlIEV5ZWJhbGwgeyBib25lOiBudW1iZXI7IG9yaWdpbjogVmVjMzsgcmFkaXVzOiBudW1iZXI7IHVwOiBWZWMzOyBmb3J3YXJkOiBWZWMzOyBpcmlzU2NhbGU6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxTdWJNb2RlbCB7IG5hbWU6IHN0cmluZzsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4U3RhcnQ6IG51bWJlcjsgdGFuZ2VudFN0YXJ0OiBudW1iZXI7IG1lc2hlczogTWRsTWVzaFtdOyBleWViYWxsczogRXllYmFsbFtdOyB9XG5leHBvcnQgaW50ZXJmYWNlIEJvZHlQYXJ0IHsgbmFtZTogc3RyaW5nOyBiYXNlOiBudW1iZXI7IG1vZGVsczogTWRsU3ViTW9kZWxbXTsgfVxuZXhwb3J0IGludGVyZmFjZSBIaXRib3ggeyBib25lOiBudW1iZXI7IGdyb3VwOiBudW1iZXI7IG1pbjogVmVjMzsgbWF4OiBWZWMzOyBuYW1lOiBzdHJpbmc7IH1cbmV4cG9ydCBpbnRlcmZhY2UgSGl0Ym94U2V0IHsgbmFtZTogc3RyaW5nOyBib3hlczogSGl0Ym94W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgQXR0YWNobWVudCB7IG5hbWU6IHN0cmluZzsgYm9uZTogbnVtYmVyOyBsb2NhbDogbnVtYmVyW107IH1cbmV4cG9ydCBpbnRlcmZhY2UgUG9zZVBhcmFtZXRlciB7IG5hbWU6IHN0cmluZzsgc3RhcnQ6IG51bWJlcjsgZW5kOiBudW1iZXI7IGxvb3A6IG51bWJlcjsgfVxuXG5leHBvcnQgaW50ZXJmYWNlIEFuaW1EZXNjIHtcbiAgb2Zmc2V0OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgZnBzOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IG51bUZyYW1lczogbnVtYmVyO1xuICBhbmltQmxvY2s6IG51bWJlcjsgYW5pbUluZGV4OiBudW1iZXI7IHNlY3Rpb25JbmRleDogbnVtYmVyOyBzZWN0aW9uRnJhbWVzOiBudW1iZXI7XG4gIG51bUxvY2FsSGllcmFyY2h5OiBudW1iZXI7IGRpc2FibGVkOiBib29sZWFuO1xufVxuZXhwb3J0IGludGVyZmFjZSBBdXRvTGF5ZXIgeyBzZXF1ZW5jZTogbnVtYmVyOyBwb3NlOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IHN0YXJ0OiBudW1iZXI7IHBlYWs6IG51bWJlcjsgdGFpbDogbnVtYmVyOyBlbmQ6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBTZXFFdmVudCB7IGN5Y2xlOiBudW1iZXI7IGV2ZW50OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgb3B0aW9uczogc3RyaW5nOyB9XG5leHBvcnQgaW50ZXJmYWNlIFNlcXVlbmNlRGVzYyB7XG4gIG5hbWU6IHN0cmluZzsgYWN0aXZpdHk6IHN0cmluZzsgZmxhZ3M6IG51bWJlcjsgZXZlbnRzOiBTZXFFdmVudFtdO1xuICBncm91cFNpemU6IFtudW1iZXIsIG51bWJlcl07IGJsZW5kczogbnVtYmVyW107XG4gIHBhcmFtSW5kZXg6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtU3RhcnQ6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtRW5kOiBbbnVtYmVyLCBudW1iZXJdO1xuICBjeWNsZVBvc2VJbmRleDogbnVtYmVyOyBmYWRlSW46IG51bWJlcjsgZmFkZU91dDogbnVtYmVyO1xuICB3ZWlnaHRzOiBudW1iZXJbXTsgcG9zZUtleXM6IG51bWJlcltdIHwgbnVsbDsgYXV0b0xheWVyczogQXV0b0xheWVyW107IG51bUlrUnVsZXM6IG51bWJlcjsgbnVtSWtMb2NrczogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIE1kbEZpbGUge1xuICByZWFkZXI6IEJpbmFyeVJlYWRlcjtcbiAgdmVyc2lvbjogbnVtYmVyOyBjaGVja3N1bTogbnVtYmVyOyBuYW1lOiBzdHJpbmc7IGxlbmd0aDogbnVtYmVyO1xuICBleWVQb3NpdGlvbjogVmVjMzsgaHVsbE1pbjogVmVjMzsgaHVsbE1heDogVmVjMzsgdmlld01pbjogVmVjMzsgdmlld01heDogVmVjMztcbiAgZmxhZ3M6IG51bWJlcjsgbWFzczogbnVtYmVyOyBjb250ZW50czogbnVtYmVyOyBzdXJmYWNlUHJvcDogc3RyaW5nOyBrZXlWYWx1ZXM6IHN0cmluZztcbiAgYm9uZXM6IEJvbmVbXTsgaGl0Ym94U2V0czogSGl0Ym94U2V0W107IGF0dGFjaG1lbnRzOiBBdHRhY2htZW50W107XG4gIGFuaW1hdGlvbnM6IEFuaW1EZXNjW107IHNlcXVlbmNlczogU2VxdWVuY2VEZXNjW107IHBvc2VQYXJhbWV0ZXJzOiBQb3NlUGFyYW1ldGVyW107XG4gIHRleHR1cmVzOiBNZGxUZXh0dXJlW107IHRleHR1cmVEaXJzOiBzdHJpbmdbXTsgc2tpbnM6IG51bWJlcltdW107XG4gIGJvZHlQYXJ0czogQm9keVBhcnRbXTsgaW5jbHVkZU1vZGVsczogc3RyaW5nW107XG4gIGFuaW1CbG9ja05hbWU6IHN0cmluZzsgYW5pbUJsb2NrczogeyBzdGFydDogbnVtYmVyOyBlbmQ6IG51bWJlciB9W107XG4gIG51bUZsZXhDb250cm9sbGVyczogbnVtYmVyOyBudW1GbGV4RGVzY3M6IG51bWJlcjsgbnVtSWtDaGFpbnM6IG51bWJlcjsgbnVtQm9uZUNvbnRyb2xsZXJzOiBudW1iZXI7XG59XG5cbmV4cG9ydCBjb25zdCBIRFJfU1RBVElDX1BST1AgPSAweDEwO1xuXG5jb25zdCBnYW1lUGF0aCA9IChzOiBzdHJpbmcpOiBzdHJpbmcgPT4gcy5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmZ1bmN0aW9uIHJhbmdlPFQ+KG46IG51bWJlciwgZjogKGk6IG51bWJlcikgPT4gVCk6IFRbXSB7XG4gIHJldHVybiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBpKSA9PiBmKGkpKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlTWRsKGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogTWRsRmlsZSB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDggfHwgci5jc3RyKDAsIDQpICE9PSAnSURTVCcpIHtcbiAgICBjb25zdCBtYWdpYyA9IHIubGVuZ3RoID49IDQgPyByLmNzdHIoMCwgNCkgOiAnJztcbiAgICBpZiAobWFnaWMgPT09ICdJRFNRJyB8fCBtYWdpYyA9PT0gJ0lEUE8nKSB7XG4gICAgICB0aHJvdyBuZXcgTW9kZWxFcnJvcignTW9kXHUwMEU4bGUgZFx1MjAxOXVuIGF1dHJlIG1vdGV1cicsIGAke2xhYmVsfSBlc3QgdW4gbW9kXHUwMEU4bGUgZFx1MjAxOXVuIGFuY2llbiBtb3RldXIgKEdvbGRTcmMgb3UgUXVha2UpLCBwYXMgZHUgbW90ZXVyIFNvdXJjZS5gLCAnQ2hvaXNpc3NleiB1biBtb2RcdTAwRThsZSBwcm92ZW5hbnQgZGUgQ291bnRlci1TdHJpa2U6IFNvdXJjZS4nKTtcbiAgICB9XG4gICAgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0NlIGZpY2hpZXIgblx1MjAxOWVzdCBwYXMgdW4gbW9kXHUwMEU4bGUgU291cmNlJywgYCR7bGFiZWx9IHBvcnRlIGxcdTIwMTlleHRlbnNpb24gLm1kbCBtYWlzIHNvbiBjb250ZW51IG5cdTIwMTllc3QgcGFzIHVuIG1vZFx1MDBFOGxlIDNEIGR1IG1vdGV1ciBTb3VyY2UuYCwgJ1ZcdTAwRTlyaWZpZXogcXVlIGxlIGZpY2hpZXIgYSBcdTAwRTl0XHUwMEU5IHRcdTAwRTlsXHUwMEU5Y2hhcmdcdTAwRTkgY29ycmVjdGVtZW50LicpO1xuICB9XG4gIGNvbnN0IHZlcnNpb24gPSByLmkzMig0KTtcbiAgaWYgKHZlcnNpb24gPCBNSU5fVkVSU0lPTiB8fCB2ZXJzaW9uID4gTUFYX1ZFUlNJT04pIHtcbiAgICBjb25zdCBmcm9tID0gdmVyc2lvbiA9PT0gMTAgPyAnQ291bnRlci1TdHJpa2UgMS42IC8gSGFsZi1MaWZlIChHb2xkU3JjKScgOiB2ZXJzaW9uID4gTUFYX1ZFUlNJT04gPyAndW4gamV1IHBsdXMgclx1MDBFOWNlbnQgcXVlIENvdW50ZXItU3RyaWtlOiBTb3VyY2UnIDogJ3VuZSB2ZXJzaW9uIHByXHUwMEU5bGltaW5haXJlIGR1IG1vdGV1ciBTb3VyY2UnO1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdWZXJzaW9uIGRlIG1vZFx1MDBFOGxlIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHt2ZXJzaW9ufSBkdSBmb3JtYXQgTURMLCBxdWkgY29ycmVzcG9uZCBcdTAwRTAgJHtmcm9tfS5gLCBgQ2UgbG9naWNpZWwgbGl0IGxlcyB2ZXJzaW9ucyAke01JTl9WRVJTSU9OfSBcdTAwRTAgJHtNQVhfVkVSU0lPTn0sIHV0aWxpc1x1MDBFOWVzIHBhciBDb3VudGVyLVN0cmlrZTogU291cmNlLmApO1xuICB9XG4gIHIubmVlZCgwLCA0MDgpO1xuICBjb25zdCBwYWlyID0gKG86IG51bWJlcik6IFtudW1iZXIsIG51bWJlcl0gPT4gW3IuaTMyKG8pLCByLmkzMihvICsgNCldO1xuICBjb25zdCBsaXN0ID0gPFQ+KG86IG51bWJlciwgc3RyaWRlOiBudW1iZXIsIGY6IChhdDogbnVtYmVyLCBpOiBudW1iZXIpID0+IFQpOiBUW10gPT4ge1xuICAgIGNvbnN0IFtuLCBhdF0gPSBwYWlyKG8pO1xuICAgIHIudGFibGUoYXQsIG4sIHN0cmlkZSk7XG4gICAgcmV0dXJuIHJhbmdlKG4sIChpKSA9PiBmKGF0ICsgaSAqIHN0cmlkZSwgaSkpO1xuICB9O1xuXG4gIGNvbnN0IGJvbmVzID0gbGlzdCgxNTYsIDIxNiwgKG8sIGluZGV4KTogQm9uZSA9PiAoe1xuICAgIGluZGV4LCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgcGFyZW50OiByLmkzMihvICsgNCksXG4gICAgcG9zOiByLnZlYzMobyArIDMyKSwgcXVhdDogci5xdWF0KG8gKyA0NCksIHJvdDogci52ZWMzKG8gKyA2MCksXG4gICAgcG9zU2NhbGU6IHIudmVjMyhvICsgNzIpLCByb3RTY2FsZTogci52ZWMzKG8gKyA4NCksXG4gICAgcG9zZVRvQm9uZTogci5mbG9hdHMobyArIDk2LCAxMiksIGFsaWdubWVudDogci5xdWF0KG8gKyAxNDQpLFxuICAgIGZsYWdzOiByLmkzMihvICsgMTYwKSwgcHJvY1R5cGU6IHIuaTMyKG8gKyAxNjQpLFxuICAgIHByb2NPZmZzZXQ6IHIuaTMyKG8gKyAxNjgpID8gbyArIHIuaTMyKG8gKyAxNjgpIDogMCxcbiAgICBwaHlzaWNzQm9uZTogci5pMzIobyArIDE3MiksIHN1cmZhY2VQcm9wOiByLmkzMihvICsgMTc2KSA/IHIuY3N0cihvICsgci5pMzIobyArIDE3NikpIDogJycsXG4gIH0pKTtcbiAgZm9yIChjb25zdCBiIG9mIGJvbmVzKSB7XG4gICAgaWYgKGIucGFyZW50ID49IGIuaW5kZXgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdTcXVlbGV0dGUgaW52YWxpZGUnLCBgTFx1MjAxOW9zIFx1MDBBQlx1MDBBMCR7Yi5uYW1lfVx1MDBBMFx1MDBCQiBkZSAke2xhYmVsfSBlc3QgcmF0dGFjaFx1MDBFOSBcdTAwRTAgdW4gb3MgcGxhY1x1MDBFOSBhcHJcdTAwRThzIGx1aS5gLCAnTGUgZmljaGllciBlc3QgcHJvYmFibGVtZW50IGVuZG9tbWFnXHUwMEU5LicpO1xuICB9XG5cbiAgY29uc3QgaGl0Ym94U2V0cyA9IGxpc3QoMTcyLCAxMiwgKG8pOiBIaXRib3hTZXQgPT4ge1xuICAgIGNvbnN0IGF0ID0gbyArIHIuaTMyKG8gKyA4KSwgbiA9IHIuaTMyKG8gKyA0KTtcbiAgICByLnRhYmxlKGF0LCBuLCA2OCk7XG4gICAgcmV0dXJuIHtcbiAgICAgIG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLFxuICAgICAgYm94ZXM6IHJhbmdlKG4sIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGggPSBhdCArIGkgKiA2OCwgbmFtZUF0ID0gci5pMzIoaCArIDMyKTtcbiAgICAgICAgcmV0dXJuIHsgYm9uZTogci5pMzIoaCksIGdyb3VwOiByLmkzMihoICsgNCksIG1pbjogci52ZWMzKGggKyA4KSwgbWF4OiByLnZlYzMoaCArIDIwKSwgbmFtZTogbmFtZUF0ID8gci5jc3RyKGggKyBuYW1lQXQpIDogJycgfTtcbiAgICAgIH0pLFxuICAgIH07XG4gIH0pO1xuXG4gIGNvbnN0IGFuaW1hdGlvbnMgPSBsaXN0KDE4MCwgMTAwLCAobyk6IEFuaW1EZXNjID0+ICh7XG4gICAgb2Zmc2V0OiBvLCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGZwczogci5mMzIobyArIDgpLCBmbGFnczogci5pMzIobyArIDEyKSwgbnVtRnJhbWVzOiByLmkzMihvICsgMTYpLFxuICAgIGFuaW1CbG9jazogci5pMzIobyArIDUyKSwgYW5pbUluZGV4OiByLmkzMihvICsgNTYpLCBudW1Mb2NhbEhpZXJhcmNoeTogci5pMzIobyArIDcyKSxcbiAgICBzZWN0aW9uSW5kZXg6IHIuaTMyKG8gKyA4MCksIHNlY3Rpb25GcmFtZXM6IHIuaTMyKG8gKyA4NCksXG4gICAgLy8gTGVzIHNlY3Rpb25zIGRlIGxhIHZlcnNpb24gNDUgc29udCBpbmNvbXBhdGlibGVzIDogbGUgbW90ZXVyIGxlcyBkXHUwMEU5c2FjdGl2ZSBhdXNzaS5cbiAgICBkaXNhYmxlZDogdmVyc2lvbiA8IDQ2ICYmIHIuaTMyKG8gKyA4NCkgIT09IDAsXG4gIH0pKTtcblxuICBjb25zdCBzZXF1ZW5jZXMgPSBsaXN0KDE4OCwgMjEyLCAobyk6IFNlcXVlbmNlRGVzYyA9PiB7XG4gICAgY29uc3QgZ3JvdXBTaXplID0gcGFpcihvICsgNjgpO1xuICAgIGNvbnN0IG5CbGVuZHMgPSBNYXRoLm1heCgxLCBncm91cFNpemVbMF0pICogTWF0aC5tYXgoMSwgZ3JvdXBTaXplWzFdKTtcbiAgICBjb25zdCBibGVuZEF0ID0gbyArIHIuaTMyKG8gKyA2MCksIHdlaWdodEF0ID0gbyArIHIuaTMyKG8gKyAxNTYpLCBrZXlBdCA9IHIuaTMyKG8gKyAxNjApO1xuICAgIHIudGFibGUoYmxlbmRBdCwgbkJsZW5kcywgMik7XG4gICAgY29uc3QgZXZBdCA9IG8gKyByLmkzMihvICsgMjgpLCBsYXllckF0ID0gbyArIHIuaTMyKG8gKyAxNTIpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGFjdGl2aXR5OiByLmNzdHIobyArIHIuaTMyKG8gKyA4KSksIGZsYWdzOiByLmkzMihvICsgMTIpLFxuICAgICAgZXZlbnRzOiByYW5nZShyLnRhYmxlKGV2QXQsIHIuaTMyKG8gKyAyNCksIDgwKSwgKGkpID0+IHtcbiAgICAgICAgY29uc3QgZSA9IGV2QXQgKyBpICogODAsIG4gPSByLmkzMihlICsgNzYpO1xuICAgICAgICByZXR1cm4geyBjeWNsZTogci5mMzIoZSksIGV2ZW50OiByLmkzMihlICsgNCksIG9wdGlvbnM6IHIuY3N0cihlICsgMTIsIDY0KSwgbmFtZTogbiA/IHIuY3N0cihlICsgbikgOiAnJyB9O1xuICAgICAgfSksXG4gICAgICBncm91cFNpemUsIGJsZW5kczogcmFuZ2UobkJsZW5kcywgKGkpID0+IHIuaTE2KGJsZW5kQXQgKyBpICogMikpLFxuICAgICAgcGFyYW1JbmRleDogcGFpcihvICsgNzYpLFxuICAgICAgcGFyYW1TdGFydDogci5mbG9hdHMobyArIDg0LCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLCBwYXJhbUVuZDogci5mbG9hdHMobyArIDkyLCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLFxuICAgICAgZmFkZUluOiByLmYzMihvICsgMTA0KSwgZmFkZU91dDogci5mMzIobyArIDEwOCksXG4gICAgICBhdXRvTGF5ZXJzOiByYW5nZShyLnRhYmxlKGxheWVyQXQsIHIuaTMyKG8gKyAxNDgpLCAyNCksIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGwgPSBsYXllckF0ICsgaSAqIDI0O1xuICAgICAgICByZXR1cm4geyBzZXF1ZW5jZTogci5pMTYobCksIHBvc2U6IHIuaTE2KGwgKyAyKSwgZmxhZ3M6IHIuaTMyKGwgKyA0KSwgc3RhcnQ6IHIuZjMyKGwgKyA4KSwgcGVhazogci5mMzIobCArIDEyKSwgdGFpbDogci5mMzIobCArIDE2KSwgZW5kOiByLmYzMihsICsgMjApIH07XG4gICAgICB9KSxcbiAgICAgIHdlaWdodHM6IGJvbmVzLmxlbmd0aCA/IHIuZmxvYXRzKHdlaWdodEF0LCBib25lcy5sZW5ndGgpIDogW10sXG4gICAgICBwb3NlS2V5czoga2V5QXQgPyByLmZsb2F0cyhvICsga2V5QXQsIGdyb3VwU2l6ZVswXSArIGdyb3VwU2l6ZVsxXSkgOiBudWxsLFxuICAgICAgY3ljbGVQb3NlSW5kZXg6IHIuaTMyKG8gKyAxODApLCBudW1Ja1J1bGVzOiByLmkzMihvICsgMTQ0KSwgbnVtSWtMb2Nrczogci5pMzIobyArIDE2NCksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgdGV4dHVyZXMgPSBsaXN0KDIwNCwgNjQsIChvKTogTWRsVGV4dHVyZSA9PiAoeyBuYW1lOiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8pKSkgfSkpO1xuICBjb25zdCB0ZXh0dXJlRGlycyA9IGxpc3QoMjEyLCA0LCAobykgPT4gZ2FtZVBhdGgoci5jc3RyKHIuaTMyKG8pKSkpO1xuXG4gIGNvbnN0IG51bVJlZiA9IHIuaTMyKDIyMCksIG51bUZhbSA9IHIuaTMyKDIyNCksIHNraW5BdCA9IHIuaTMyKDIyOCk7XG4gIHIudGFibGUoc2tpbkF0LCBudW1SZWYgKiBudW1GYW0sIDIpO1xuICBjb25zdCBza2lucyA9IHJhbmdlKG51bUZhbSwgKGYpID0+IHJhbmdlKG51bVJlZiwgKGkpID0+IHIuaTE2KHNraW5BdCArIChmICogbnVtUmVmICsgaSkgKiAyKSkpO1xuXG4gIGNvbnN0IGJvZHlQYXJ0cyA9IGxpc3QoMjMyLCAxNiwgKG8pOiBCb2R5UGFydCA9PiB7XG4gICAgY29uc3QgbiA9IHIuaTMyKG8gKyA0KSwgYXQgPSBvICsgci5pMzIobyArIDEyKTtcbiAgICByLnRhYmxlKGF0LCBuLCAxNDgpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYmFzZTogci5pMzIobyArIDgpLFxuICAgICAgbW9kZWxzOiByYW5nZShuLCAoaSkgPT4ge1xuICAgICAgICBjb25zdCBtID0gYXQgKyBpICogMTQ4LCBtZXNoQXQgPSBtICsgci5pMzIobSArIDc2KSwgbm0gPSByLmkzMihtICsgNzIpO1xuICAgICAgICByLnRhYmxlKG1lc2hBdCwgbm0sIDExNik7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgbmFtZTogci5jc3RyKG0sIDY0KSwgbnVtVmVydGljZXM6IHIuaTMyKG0gKyA4MCksIHZlcnRleFN0YXJ0OiByLmkzMihtICsgODQpIC8gNDgsIHRhbmdlbnRTdGFydDogci5pMzIobSArIDg4KSAvIDE2LFxuICAgICAgICAgIGV5ZWJhbGxzOiByYW5nZShyLnRhYmxlKG0gKyByLmkzMihtICsgMTA0KSwgci5pMzIobSArIDEwMCksIDE3MiksIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBlID0gbSArIHIuaTMyKG0gKyAxMDQpICsgayAqIDE3MjtcbiAgICAgICAgICAgIHJldHVybiB7IGJvbmU6IHIuaTMyKGUgKyA0KSwgb3JpZ2luOiByLnZlYzMoZSArIDgpLCByYWRpdXM6IHIuZjMyKGUgKyAyNCksIHVwOiByLnZlYzMoZSArIDI4KSwgZm9yd2FyZDogci52ZWMzKGUgKyA0MCksIGlyaXNTY2FsZTogci5mMzIoZSArIDYwKSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICAgIG1lc2hlczogcmFuZ2Uobm0sIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBoID0gbWVzaEF0ICsgayAqIDExNjtcbiAgICAgICAgICAgIHJldHVybiB7IG1hdGVyaWFsOiByLmkzMihoKSwgbnVtVmVydGljZXM6IHIuaTMyKGggKyA4KSwgdmVydGV4T2Zmc2V0OiByLmkzMihoICsgMTIpLCBudW1GbGV4ZXM6IHIuaTMyKGggKyAxNiksIG1hdGVyaWFsVHlwZTogci5pMzIoaCArIDI0KSwgbWF0ZXJpYWxQYXJhbTogci5pMzIoaCArIDI4KSwgY2VudGVyOiByLnZlYzMoaCArIDM2KSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICB9O1xuICAgICAgfSksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgYXR0YWNobWVudHMgPSBsaXN0KDI0MCwgOTIsIChvKTogQXR0YWNobWVudCA9PiAoeyBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYm9uZTogci5pMzIobyArIDgpLCBsb2NhbDogci5mbG9hdHMobyArIDEyLCAxMikgfSkpO1xuICBjb25zdCBwb3NlUGFyYW1ldGVycyA9IGxpc3QoMzAwLCAyMCwgKG8pOiBQb3NlUGFyYW1ldGVyID0+ICh7IG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLCBzdGFydDogci5mMzIobyArIDgpLCBlbmQ6IHIuZjMyKG8gKyAxMiksIGxvb3A6IHIuZjMyKG8gKyAxNikgfSkpO1xuICBjb25zdCBpbmNsdWRlTW9kZWxzID0gbGlzdCgzMzYsIDgsIChvKSA9PiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8gKyA0KSkpKTtcbiAgY29uc3QgW251bUJsb2NrcywgYmxvY2tBdF0gPSBwYWlyKDM1Mik7XG4gIHIudGFibGUoYmxvY2tBdCwgbnVtQmxvY2tzLCA4KTtcbiAgY29uc3Qga3ZTaXplID0gci5pMzIoMzE2KTtcblxuICByZXR1cm4ge1xuICAgIHJlYWRlcjogciwgdmVyc2lvbiwgY2hlY2tzdW06IHIuaTMyKDgpID4+PiAwLCBuYW1lOiBnYW1lUGF0aChyLmNzdHIoMTIsIDY0KSksIGxlbmd0aDogci5pMzIoNzYpLFxuICAgIGV5ZVBvc2l0aW9uOiByLnZlYzMoODApLCBodWxsTWluOiByLnZlYzMoMTA0KSwgaHVsbE1heDogci52ZWMzKDExNiksIHZpZXdNaW46IHIudmVjMygxMjgpLCB2aWV3TWF4OiByLnZlYzMoMTQwKSxcbiAgICBmbGFnczogci5pMzIoMTUyKSwgbWFzczogci5mMzIoMzI4KSwgY29udGVudHM6IHIuaTMyKDMzMiksXG4gICAgc3VyZmFjZVByb3A6IHIuaTMyKDMwOCkgPyByLmNzdHIoci5pMzIoMzA4KSkgOiAnJyxcbiAgICBrZXlWYWx1ZXM6IGt2U2l6ZSA+IDAgPyByLmNzdHIoci5pMzIoMzEyKSwga3ZTaXplKSA6ICcnLFxuICAgIGJvbmVzLCBoaXRib3hTZXRzLCBhdHRhY2htZW50cywgYW5pbWF0aW9ucywgc2VxdWVuY2VzLCBwb3NlUGFyYW1ldGVycywgdGV4dHVyZXMsIHRleHR1cmVEaXJzLCBza2lucywgYm9keVBhcnRzLCBpbmNsdWRlTW9kZWxzLFxuICAgIGFuaW1CbG9ja05hbWU6IG51bUJsb2NrcyA+IDAgPyBnYW1lUGF0aChyLmNzdHIoci5pMzIoMzQ4KSkpIDogJycsXG4gICAgYW5pbUJsb2NrczogcmFuZ2UobnVtQmxvY2tzLCAoaSkgPT4gKHsgc3RhcnQ6IHIuaTMyKGJsb2NrQXQgKyBpICogOCksIGVuZDogci5pMzIoYmxvY2tBdCArIGkgKiA4ICsgNCkgfSkpLFxuICAgIG51bUJvbmVDb250cm9sbGVyczogci5pMzIoMTY0KSwgbnVtRmxleERlc2NzOiByLmkzMigyNjApLCBudW1GbGV4Q29udHJvbGxlcnM6IHIuaTMyKDI2OCksIG51bUlrQ2hhaW5zOiByLmkzMigyODQpLFxuICB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyBzb21tZXRzICgudnZkLCBcdTAwQUIgSURTViBcdTAwQkIpLCBhdmVjIHJlY29uc3RydWN0aW9uIHBhciBsYSB0YWJsZSBkZSBjb3JyZWN0aWZzIGRlIExPRC4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnZkRmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyOyBsb2RWZXJ0ZXhDb3VudHM6IG51bWJlcltdOyBjb3VudDogbnVtYmVyO1xuICBwb3NpdGlvbnM6IEZsb2F0MzJBcnJheTsgbm9ybWFsczogRmxvYXQzMkFycmF5OyB1dnM6IEZsb2F0MzJBcnJheTsgdGFuZ2VudHM6IEZsb2F0MzJBcnJheSB8IG51bGw7XG4gIGJvbmVJbmRpY2VzOiBVaW50OEFycmF5OyBib25lV2VpZ2h0czogRmxvYXQzMkFycmF5O1xuICAvKiogUG9zaXRpb24gZGUgY2hhcXVlIHNvbW1ldCBkYW5zIGxlIGZpY2hpZXIgKGF2YW50IGNvcnJlY3RpZnMpLCBwb3VyIHBvdXZvaXIgbGUgclx1MDBFOVx1MDBFOWNyaXJlLiAqL1xuICBzb3VyY2VJbmRleDogVWludDMyQXJyYXk7IHZlcnRleFN0YXJ0OiBudW1iZXI7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZVZ2ZChieXRlczogVWludDhBcnJheSwgbGFiZWw6IHN0cmluZyk6IFZ2ZEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICBpZiAoci5sZW5ndGggPCA2NCB8fCByLmNzdHIoMCwgNCkgIT09ICdJRFNWJykge1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGRlIHNvbW1ldHMgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuIGZpY2hpZXIgVlZEIHZhbGlkZS5gLCAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZHUgbW9kXHUwMEU4bGUgYXZlYyB0b3VzIHNlcyBmaWNoaWVycy4nKTtcbiAgfVxuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoNCk7XG4gIGlmICh2ZXJzaW9uICE9PSA0KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVkQgaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVkQgKHZlcnNpb24gYXR0ZW5kdWUgOiA0KS5gKTtcbiAgY29uc3QgbnVtTG9kcyA9IHIuaTMyKDEyKTtcbiAgY29uc3QgbG9kVmVydGV4Q291bnRzID0gci5pbnRzKDE2LCA4KS5zbGljZSgwLCBNYXRoLm1heCgxLCBudW1Mb2RzKSk7XG4gIGNvbnN0IG51bUZpeHVwcyA9IHIuaTMyKDQ4KSwgZml4dXBBdCA9IHIuaTMyKDUyKSwgdmVydGV4QXQgPSByLmkzMig1NiksIHRhbmdlbnRBdCA9IHIuaTMyKDYwKTtcblxuICAvLyBQbGFnZXMgc291cmNlIFx1MDBFMCByZWNvcGllciwgZGFucyBsJ29yZHJlIGF0dGVuZHUgcGFyIGxlIE1ETCBwb3VyIGxlIExPRCAwLlxuICBjb25zdCBydW5zOiBbbnVtYmVyLCBudW1iZXJdW10gPSBbXTtcbiAgaWYgKG51bUZpeHVwcyA+IDApIHtcbiAgICByLnRhYmxlKGZpeHVwQXQsIG51bUZpeHVwcywgMTIpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbnVtRml4dXBzOyBpKyspIHJ1bnMucHVzaChbci5pMzIoZml4dXBBdCArIGkgKiAxMiArIDQpLCByLmkzMihmaXh1cEF0ICsgaSAqIDEyICsgOCldKTtcbiAgfSBlbHNlIHJ1bnMucHVzaChbMCwgbG9kVmVydGV4Q291bnRzWzBdIV0pO1xuICBjb25zdCBjb3VudCA9IHJ1bnMucmVkdWNlKChuLCBydW4pID0+IG4gKyBydW5bMV0sIDApO1xuXG4gIGNvbnN0IHBvc2l0aW9ucyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgbm9ybWFscyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgdXZzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDIpO1xuICBjb25zdCBib25lSW5kaWNlcyA9IG5ldyBVaW50OEFycmF5KGNvdW50ICogNCksIGJvbmVXZWlnaHRzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDQpO1xuICBjb25zdCBoYXNUYW5nZW50cyA9IHRhbmdlbnRBdCA+IDAgJiYgdGFuZ2VudEF0IDwgci5sZW5ndGg7XG4gIGNvbnN0IHRhbmdlbnRzID0gaGFzVGFuZ2VudHMgPyBuZXcgRmxvYXQzMkFycmF5KGNvdW50ICogNCkgOiBudWxsO1xuICBjb25zdCBzb3VyY2VJbmRleCA9IG5ldyBVaW50MzJBcnJheShjb3VudCk7XG4gIGxldCB2ID0gMDtcbiAgZm9yIChjb25zdCBbc291cmNlLCBuXSBvZiBydW5zKSB7XG4gICAgci5uZWVkKHZlcnRleEF0ICsgc291cmNlICogNDgsIG4gKiA0OCk7XG4gICAgaWYgKGhhc1RhbmdlbnRzKSByLm5lZWQodGFuZ2VudEF0ICsgc291cmNlICogMTYsIG4gKiAxNik7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyssIHYrKykge1xuICAgICAgY29uc3QgbyA9IHZlcnRleEF0ICsgKHNvdXJjZSArIGkpICogNDg7XG4gICAgICBzb3VyY2VJbmRleFt2XSA9IHNvdXJjZSArIGk7XG4gICAgICBjb25zdCBpbmZsdWVuY2VzID0gTWF0aC5taW4oMywgci52aWV3LmdldFVpbnQ4KG8gKyAxNSkpO1xuICAgICAgbGV0IHRvdGFsID0gMDtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSB7XG4gICAgICAgIGNvbnN0IHcgPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgayAqIDQsIHRydWUpO1xuICAgICAgICBib25lV2VpZ2h0c1t2ICogNCArIGtdID0gdztcbiAgICAgICAgYm9uZUluZGljZXNbdiAqIDQgKyBrXSA9IHIudmlldy5nZXRVaW50OChvICsgMTIgKyBrKTtcbiAgICAgICAgdG90YWwgKz0gdztcbiAgICAgIH1cbiAgICAgIGlmICh0b3RhbCA+IDApIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSBib25lV2VpZ2h0c1t2ICogNCArIGtdISAvPSB0b3RhbDtcbiAgICAgIGVsc2UgYm9uZVdlaWdodHNbdiAqIDRdID0gMTtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7XG4gICAgICAgIHBvc2l0aW9uc1t2ICogMyArIGtdID0gci52aWV3LmdldEZsb2F0MzIobyArIDE2ICsgayAqIDQsIHRydWUpO1xuICAgICAgICBub3JtYWxzW3YgKiAzICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgMjggKyBrICogNCwgdHJ1ZSk7XG4gICAgICB9XG4gICAgICB1dnNbdiAqIDJdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQwLCB0cnVlKTtcbiAgICAgIHV2c1t2ICogMiArIDFdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQ0LCB0cnVlKTtcbiAgICAgIGlmICh0YW5nZW50cykgZm9yIChsZXQgayA9IDA7IGsgPCA0OyBrKyspIHRhbmdlbnRzW3YgKiA0ICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMih0YW5nZW50QXQgKyAoc291cmNlICsgaSkgKiAxNiArIGsgKiA0LCB0cnVlKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgdmVyc2lvbiwgY2hlY2tzdW06IHIudTMyKDgpLCBudW1Mb2RzLCBsb2RWZXJ0ZXhDb3VudHMsIGNvdW50LCBwb3NpdGlvbnMsIG5vcm1hbHMsIHV2cywgdGFuZ2VudHMsIGJvbmVJbmRpY2VzLCBib25lV2VpZ2h0cywgc291cmNlSW5kZXgsIHZlcnRleFN0YXJ0OiB2ZXJ0ZXhBdCB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyB0cmlhbmdsZXMgb3B0aW1pc1x1MDBFOXMgKC52dHgpLiBTdHJ1Y3R1cmVzIGNvbXBhY3RcdTAwRTllcyBcdTAwRTAgbCdvY3RldCBwclx1MDBFOHMgKG9wdGltaXplLmgpLiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBWdHhMb2QgeyBzd2l0Y2hQb2ludDogbnVtYmVyOyAvKiogUGFyIG1lc2ggOiBpbmRpY2VzIGRlIHNvbW1ldHMgcmVsYXRpZnMgYXUgbWVzaCwgZW4gbGlzdGUgZGUgdHJpYW5nbGVzLiAqLyBtZXNoZXM6IFVpbnQzMkFycmF5W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgVnR4RmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyO1xuICAvKiogW2JvZHlwYXJ0XVttb2RcdTAwRThsZV1bbG9kXSAqL1xuICBib2R5UGFydHM6IFZ0eExvZFtdW11bXTtcbn1cblxuY29uc3QgU1RSSVBfSVNfVFJJU1RSSVAgPSAweDAyO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VWdHgoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcsIG1kbFZlcnNpb246IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICByLm5lZWQoMCwgMzYpO1xuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoMCk7XG4gIGlmICh2ZXJzaW9uICE9PSA3KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVFggaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVFggKHZlcnNpb24gYXR0ZW5kdWUgOiA3KS5gLCAnQ2UgbW9kXHUwMEU4bGUgYSBcdTAwRTl0XHUwMEU5IGNvbXBpbFx1MDBFOSBwb3VyIHVuIGF1dHJlIGpldS4nKTtcbiAgLy8gTGEgdmVyc2lvbiA0OSBleGlzdGUgYXZlYyBkZXV4IGFnZW5jZW1lbnRzICh0b3BvbG9naWUgZW4gcGx1cykgOiBvbiBlc3NhaWUgbGUgZm9ybWF0IENTUyBkJ2Fib3JkLlxuICB0cnkge1xuICAgIHJldHVybiByZWFkKHIsIDI1LCAyNyk7XG4gIH0gY2F0Y2ggKGUpIHtcbiAgICBpZiAobWRsVmVyc2lvbiA8IDQ5KSB0aHJvdyBlO1xuICAgIHJldHVybiByZWFkKHIsIDMzLCAzNSk7XG4gIH1cbn1cblxuZnVuY3Rpb24gcmVhZChyOiBCaW5hcnlSZWFkZXIsIGdyb3VwU2l6ZTogbnVtYmVyLCBzdHJpcFNpemU6IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCBudW1Mb2RzID0gci5pMzIoMjApLCBudW1QYXJ0cyA9IHIuaTMyKDI4KSwgcGFydEF0ID0gci5pMzIoMzIpO1xuICByLnRhYmxlKHBhcnRBdCwgbnVtUGFydHMsIDgpO1xuICBjb25zdCBib2R5UGFydHM6IFZ0eExvZFtdW11bXSA9IFtdO1xuICBmb3IgKGxldCBwID0gMDsgcCA8IG51bVBhcnRzOyBwKyspIHtcbiAgICBjb25zdCBwbyA9IHBhcnRBdCArIHAgKiA4LCBuTW9kZWxzID0gci5pMzIocG8pLCBtb2RlbEF0ID0gcG8gKyByLmkzMihwbyArIDQpO1xuICAgIHIudGFibGUobW9kZWxBdCwgbk1vZGVscywgOCk7XG4gICAgY29uc3QgbW9kZWxzOiBWdHhMb2RbXVtdID0gW107XG4gICAgZm9yIChsZXQgbSA9IDA7IG0gPCBuTW9kZWxzOyBtKyspIHtcbiAgICAgIGNvbnN0IG1vID0gbW9kZWxBdCArIG0gKiA4LCBuTG9kcyA9IHIuaTMyKG1vKSwgbG9kQXQgPSBtbyArIHIuaTMyKG1vICsgNCk7XG4gICAgICByLnRhYmxlKGxvZEF0LCBuTG9kcywgMTIpO1xuICAgICAgY29uc3QgbG9kczogVnR4TG9kW10gPSBbXTtcbiAgICAgIGZvciAobGV0IGwgPSAwOyBsIDwgbkxvZHM7IGwrKykge1xuICAgICAgICBjb25zdCBsbyA9IGxvZEF0ICsgbCAqIDEyLCBuTWVzaGVzID0gci5pMzIobG8pLCBtZXNoQXQgPSBsbyArIHIuaTMyKGxvICsgNCk7XG4gICAgICAgIHIudGFibGUobWVzaEF0LCBuTWVzaGVzLCA5KTtcbiAgICAgICAgY29uc3QgbWVzaGVzOiBVaW50MzJBcnJheVtdID0gW107XG4gICAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgbk1lc2hlczsgaysrKSB7XG4gICAgICAgICAgY29uc3QgbyA9IG1lc2hBdCArIGsgKiA5O1xuICAgICAgICAgIG1lc2hlcy5wdXNoKHJlYWRNZXNoKHIsIG8gKyByLmkzMihvICsgNCksIHIuaTMyKG8pLCBncm91cFNpemUsIHN0cmlwU2l6ZSkpO1xuICAgICAgICB9XG4gICAgICAgIGxvZHMucHVzaCh7IHN3aXRjaFBvaW50OiByLmYzMihsbyArIDgpLCBtZXNoZXMgfSk7XG4gICAgICB9XG4gICAgICBtb2RlbHMucHVzaChsb2RzKTtcbiAgICB9XG4gICAgYm9keVBhcnRzLnB1c2gobW9kZWxzKTtcbiAgfVxuICByZXR1cm4geyB2ZXJzaW9uOiByLmkzMigwKSwgY2hlY2tzdW06IHIudTMyKDE2KSwgbnVtTG9kcywgYm9keVBhcnRzIH07XG59XG5cbmZ1bmN0aW9uIHJlYWRNZXNoKHI6IEJpbmFyeVJlYWRlciwgYXQ6IG51bWJlciwgY291bnQ6IG51bWJlciwgZ3JvdXBTaXplOiBudW1iZXIsIHN0cmlwU2l6ZTogbnVtYmVyKTogVWludDMyQXJyYXkge1xuICByLnRhYmxlKGF0LCBjb3VudCwgZ3JvdXBTaXplKTtcbiAgY29uc3Qgb3V0OiBudW1iZXJbXSA9IFtdO1xuICBmb3IgKGxldCBnID0gMDsgZyA8IGNvdW50OyBnKyspIHtcbiAgICBjb25zdCBvID0gYXQgKyBnICogZ3JvdXBTaXplO1xuICAgIGNvbnN0IG5WZXJ0cyA9IHIuaTMyKG8pLCB2ZXJ0QXQgPSBvICsgci5pMzIobyArIDQpLCBuSWR4ID0gci5pMzIobyArIDgpLCBpZHhBdCA9IG8gKyByLmkzMihvICsgMTIpLCBuU3RyaXBzID0gci5pMzIobyArIDE2KSwgc3RyaXBBdCA9IG8gKyByLmkzMihvICsgMjApO1xuICAgIHIudGFibGUodmVydEF0LCBuVmVydHMsIDkpO1xuICAgIHIudGFibGUoaWR4QXQsIG5JZHgsIDIpO1xuICAgIHIudGFibGUoc3RyaXBBdCwgblN0cmlwcywgc3RyaXBTaXplKTtcbiAgICBjb25zdCB2ZXJ0ZXggPSAoaTogbnVtYmVyKTogbnVtYmVyID0+IHtcbiAgICAgIGNvbnN0IGxvY2FsID0gci51MTYoaWR4QXQgKyBpICogMik7XG4gICAgICBpZiAobG9jYWwgPj0gblZlcnRzKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignR1x1MDBFOW9tXHUwMEU5dHJpZSBpbnZhbGlkZScsIGAke3IubGFiZWx9IGNvbnRpZW50IHVuIHRyaWFuZ2xlIHF1aSB1dGlsaXNlIHVuIHNvbW1ldCBpbmV4aXN0YW50LmAsICdMZSBmaWNoaWVyIGVzdCBwcm9iYWJsZW1lbnQgZW5kb21tYWdcdTAwRTkuJyk7XG4gICAgICByZXR1cm4gci51MTYodmVydEF0ICsgbG9jYWwgKiA5ICsgNCk7XG4gICAgfTtcbiAgICBmb3IgKGxldCBzID0gMDsgcyA8IG5TdHJpcHM7IHMrKykge1xuICAgICAgY29uc3Qgc28gPSBzdHJpcEF0ICsgcyAqIHN0cmlwU2l6ZSwgbiA9IHIuaTMyKHNvKSwgZmlyc3QgPSByLmkzMihzbyArIDQpLCBmbGFncyA9IHIudTgoc28gKyAxOCk7XG4gICAgICBpZiAoZmxhZ3MgJiBTVFJJUF9JU19UUklTVFJJUCkge1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSArIDIgPCBuOyBpKyspIHtcbiAgICAgICAgICBjb25zdCBhID0gdmVydGV4KGZpcnN0ICsgaSksIGIgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMSksIGMgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMik7XG4gICAgICAgICAgaWYgKGEgIT09IGIgJiYgYiAhPT0gYyAmJiBhICE9PSBjKSBvdXQucHVzaCguLi4oaSAmIDEgPyBbYiwgYSwgY10gOiBbYSwgYiwgY10pKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBvdXQucHVzaCh2ZXJ0ZXgoZmlyc3QgKyBpKSk7XG4gICAgfVxuICB9XG4gIHJldHVybiBVaW50MzJBcnJheS5mcm9tKG91dCk7XG59XG4iLCAiLyoqXG4gKiBMZWN0dXJlIGRlcyB2b2x1bWVzIGRlIGNvbGxpc2lvbiAoLnBoeSkuXG4gKiBMZSBmb3JtYXQgZGVzIHN1cmZhY2VzIGNvbXBhY3RlcyBlc3QgY2VsdWkgZCdJVlAvSGF2b2sgOyBpbCBuJ2VzdCBwYXMgZFx1MDBFOWNyaXQgZGFucyBsZSBTREsgcHVibGljLFxuICogbCdhZ2VuY2VtZW50IHN1aXZpIGljaSBlc3QgY2VsdWkgZG9jdW1lbnRcdTAwRTkgcGFyIGxlcyBvdXRpbHMgbGlicmVzIChDcm93YmFyLCBWUGh5c2ljcy1Kb2x0KS5cbiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcbmltcG9ydCB7IHBhcnNlS2V5VmFsdWVzIH0gZnJvbSAnLi9rZXl2YWx1ZXMudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFBoeVNvbGlkIHtcbiAgaW5kZXg6IG51bWJlcjsgbmFtZTogc3RyaW5nOyBwYXJlbnQ6IHN0cmluZzsgbWFzczogbnVtYmVyOyBzdXJmYWNlUHJvcDogc3RyaW5nO1xuICAvKiogVHJpYW5nbGVzIGNvbnZleGVzLCAzIHNvbW1ldHMgZGUgMyBjb29yZG9ublx1MDBFOWVzIGNoYWN1biwgZW4gdW5pdFx1MDBFOXMgU291cmNlLiAqL1xuICB0cmlhbmdsZXM6IEZsb2F0MzJBcnJheTsgbnVtQ29udmV4OiBudW1iZXI7XG59XG5leHBvcnQgaW50ZXJmYWNlIFBoeUZpbGUgeyBjaGVja3N1bTogbnVtYmVyOyBzb2xpZHM6IFBoeVNvbGlkW107IG51bUNvbnN0cmFpbnRzOiBudW1iZXI7IHRvdGFsTWFzczogbnVtYmVyOyB9XG5cbmNvbnN0IElOQ0hFU19QRVJfTUVURVIgPSAzOS4zNzAwNzg3O1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VQaHkoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcpOiBQaHlGaWxlIHtcbiAgY29uc3QgciA9IG5ldyBCaW5hcnlSZWFkZXIoYnl0ZXMsIGxhYmVsKTtcbiAgY29uc3QgaGVhZGVyU2l6ZSA9IHIuaTMyKDApLCBjb3VudCA9IHIuaTMyKDgpO1xuICBpZiAoaGVhZGVyU2l6ZSAhPT0gMTYgfHwgY291bnQgPCAwIHx8IGNvdW50ID4gNDA5NikgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgcGh5c2lxdWUgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuIGZpY2hpZXIgUEhZIHZhbGlkZS5gKTtcbiAgY29uc3Qgc29saWRzOiBQaHlTb2xpZFtdID0gW107XG4gIGxldCBhdCA9IGhlYWRlclNpemU7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgY291bnQ7IGkrKykge1xuICAgIGNvbnN0IHNpemUgPSByLmkzMihhdCksIHN0YXJ0ID0gYXQgKyA0O1xuICAgIHIubmVlZChzdGFydCwgc2l6ZSk7XG4gICAgc29saWRzLnB1c2goeyBpbmRleDogaSwgbmFtZTogJycsIHBhcmVudDogJycsIG1hc3M6IDAsIHN1cmZhY2VQcm9wOiAnJywgLi4ucmVhZFN1cmZhY2Uociwgc3RhcnQsIHNpemUpIH0pO1xuICAgIGF0ID0gc3RhcnQgKyBzaXplO1xuICB9XG4gIGxldCBudW1Db25zdHJhaW50cyA9IDAsIHRvdGFsTWFzcyA9IDA7XG4gIGNvbnN0IHRleHQgPSBhdCA8IHIubGVuZ3RoID8gci5jc3RyKGF0LCByLmxlbmd0aCAtIGF0KSA6ICcnO1xuICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBwYXJzZUtleVZhbHVlcyh0ZXh0KSkge1xuICAgIGlmICh0eXBlb2YgdmFsdWUgPT09ICdzdHJpbmcnKSBjb250aW51ZTtcbiAgICBjb25zdCBnZXQgPSAoazogc3RyaW5nKTogc3RyaW5nID0+IHsgY29uc3QgdiA9IHZhbHVlLmZpbmQoKGUpID0+IGVbMF0udG9Mb3dlckNhc2UoKSA9PT0gayk/LlsxXTsgcmV0dXJuIHR5cGVvZiB2ID09PSAnc3RyaW5nJyA/IHYgOiAnJzsgfTtcbiAgICBpZiAoa2V5ID09PSAnc29saWQnKSB7XG4gICAgICBjb25zdCBzID0gc29saWRzW051bWJlcihnZXQoJ2luZGV4JykpXTtcbiAgICAgIGlmIChzKSBPYmplY3QuYXNzaWduKHMsIHsgbmFtZTogZ2V0KCduYW1lJyksIHBhcmVudDogZ2V0KCdwYXJlbnQnKSwgbWFzczogTnVtYmVyKGdldCgnbWFzcycpKSB8fCAwLCBzdXJmYWNlUHJvcDogZ2V0KCdzdXJmYWNlcHJvcCcpIH0pO1xuICAgIH0gZWxzZSBpZiAoa2V5ID09PSAncmFnZG9sbGNvbnN0cmFpbnQnKSBudW1Db25zdHJhaW50cysrO1xuICAgIGVsc2UgaWYgKGtleSA9PT0gJ2VkaXRwYXJhbXMnKSB0b3RhbE1hc3MgPSBOdW1iZXIoZ2V0KCd0b3RhbG1hc3MnKSkgfHwgMDtcbiAgfVxuICByZXR1cm4geyBjaGVja3N1bTogci51MzIoMTIpLCBzb2xpZHMsIG51bUNvbnN0cmFpbnRzLCB0b3RhbE1hc3M6IHRvdGFsTWFzcyB8fCBzb2xpZHMucmVkdWNlKChtLCBzKSA9PiBtICsgcy5tYXNzLCAwKSB9O1xufVxuXG5mdW5jdGlvbiByZWFkU3VyZmFjZShyOiBCaW5hcnlSZWFkZXIsIHN0YXJ0OiBudW1iZXIsIHNpemU6IG51bWJlcik6IHsgdHJpYW5nbGVzOiBGbG9hdDMyQXJyYXk7IG51bUNvbnZleDogbnVtYmVyIH0ge1xuICAvLyBFbi10XHUwMEVBdGUgXHUwMEFCIFZQSFkgXHUwMEJCICgyOCBvY3RldHMpIHN1ciBsZXMgZmljaGllcnMgclx1MDBFOWNlbnRzLCBhYnNlbnQgc3VyIGxlcyBwbHVzIGFuY2llbnMuXG4gIGNvbnN0IGlzVnBoeSA9IHNpemUgPj0gOCAmJiByLmNzdHIoc3RhcnQsIDQpID09PSAnVlBIWSc7XG4gIGlmIChpc1ZwaHkgJiYgci5pMTYoc3RhcnQgKyA2KSAhPT0gMCkgcmV0dXJuIHsgdHJpYW5nbGVzOiBuZXcgRmxvYXQzMkFycmF5KDApLCBudW1Db252ZXg6IDAgfTsgLy8gTU9QUCA6IHBhcyBkZSBodWxscyBzaW1wbGVzXG4gIGNvbnN0IHN1cmZhY2UgPSBzdGFydCArIChpc1ZwaHkgPyAyOCA6IDApO1xuICBpZiAoc3VyZmFjZSArIDQ4ID4gc3RhcnQgKyBzaXplKSByZXR1cm4geyB0cmlhbmdsZXM6IG5ldyBGbG9hdDMyQXJyYXkoMCksIG51bUNvbnZleDogMCB9O1xuICBjb25zdCBvdXQ6IG51bWJlcltdID0gW107XG4gIGxldCBudW1Db252ZXggPSAwO1xuICBjb25zdCBzdGFjayA9IFtzdXJmYWNlICsgci5pMzIoc3VyZmFjZSArIDMyKV07XG4gIGxldCBndWFyZCA9IDA7XG4gIHdoaWxlIChzdGFjay5sZW5ndGggJiYgZ3VhcmQrKyA8IDEwMDAwMCkge1xuICAgIGNvbnN0IG5vZGUgPSBzdGFjay5wb3AoKSE7XG4gICAgY29uc3QgcmlnaHQgPSByLmkzMihub2RlKSwgbGVkZ2VPZmZzZXQgPSByLmkzMihub2RlICsgNCk7XG4gICAgaWYgKHJpZ2h0ICE9PSAwKSB7IHN0YWNrLnB1c2gobm9kZSArIHJpZ2h0LCBub2RlICsgMjgpOyBjb250aW51ZTsgfVxuICAgIGNvbnN0IGxlZGdlID0gbm9kZSArIGxlZGdlT2Zmc2V0LCBwb2ludHMgPSBsZWRnZSArIHIuaTMyKGxlZGdlKSwgbiA9IHIuaTE2KGxlZGdlICsgMTIpO1xuICAgIHIudGFibGUobGVkZ2UgKyAxNiwgbiwgMTYpO1xuICAgIG51bUNvbnZleCsrO1xuICAgIGZvciAobGV0IHQgPSAwOyB0IDwgbjsgdCsrKSB7XG4gICAgICBmb3IgKGxldCBlID0gMDsgZSA8IDM7IGUrKykge1xuICAgICAgICBjb25zdCBwID0gcG9pbnRzICsgKHIudTMyKGxlZGdlICsgMTYgKyB0ICogMTYgKyA0ICsgZSAqIDQpICYgMHhmZmZmKSAqIDE2O1xuICAgICAgICBjb25zdCB4ID0gci5mMzIocCksIHkgPSByLmYzMihwICsgNCksIHogPSByLmYzMihwICsgOCk7XG4gICAgICAgIG91dC5wdXNoKHggKiBJTkNIRVNfUEVSX01FVEVSLCB6ICogSU5DSEVTX1BFUl9NRVRFUiwgLXkgKiBJTkNIRVNfUEVSX01FVEVSKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgdHJpYW5nbGVzOiBGbG9hdDMyQXJyYXkuZnJvbShvdXQpLCBudW1Db252ZXggfTtcbn1cbiIsICIvKiogUlx1MDBFOWZcdTAwRTlyZW5jZSB2ZXJzIHVuIGZpY2hpZXIgOiBzdXIgbGUgZGlzcXVlLCBvdSBcdTAwRTAgbCdpbnRcdTAwRTlyaWV1ciBkJ3VuZSBhcmNoaXZlIFZQSyBkdSBqZXUuICovXG5leHBvcnQgdHlwZSBGaWxlUmVmID0geyBraW5kOiAnZGlzayc7IHBhdGg6IHN0cmluZyB9IHwgeyBraW5kOiAndnBrJzsgYXJjaGl2ZTogc3RyaW5nOyBwYXRoOiBzdHJpbmcgfTtcbmV4cG9ydCBpbnRlcmZhY2UgRmlsZUhpdCB7IHJlZjogRmlsZVJlZjsgZGF0YTogVWludDhBcnJheTsgfVxuXG4vKiogQWNjXHUwMEU4cyBhdXggZmljaGllcnMsIGZvdXJuaSBwYXIgbGUgcHJvY2Vzc3VzIHByaW5jaXBhbCAob3UgcGFyIE5vZGUgZGFucyBsZXMgdGVzdHMpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBGaWxlUHJvdmlkZXIge1xuICByZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdD47XG4gIC8qKiBGaWNoaWVyIHZvaXNpbiBkdSBtb2RcdTAwRThsZSAobVx1MDBFQW1lIGRvc3NpZXIpLiAqL1xuICBzaWJsaW5nKHJlZjogRmlsZVJlZiwgbmFtZTogc3RyaW5nKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD47XG4gIC8qKiBGaWNoaWVyIHBhciBjaGVtaW4gZGUgamV1IChcdTAwQUIgbWF0ZXJpYWxzL1x1MjAyNiBcdTAwQkIpLCBjaGVyY2hcdTAwRTkgcHJcdTAwRThzIGR1IG1vZFx1MDBFOGxlIHB1aXMgZGFucyBsZSBqZXUuICovXG4gIHJlc29sdmUoZ2FtZVBhdGg6IHN0cmluZywgY29udGV4dDogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+O1xufVxuXG5leHBvcnQgY29uc3QgcmVmUGF0aCA9IChyOiBGaWxlUmVmKTogc3RyaW5nID0+IChyLmtpbmQgPT09ICdkaXNrJyA/IHIucGF0aCA6IGAke3IuYXJjaGl2ZX1cXFxcJHtyLnBhdGgucmVwbGFjZSgvXFwvL2csICdcXFxcJyl9YCk7XG5leHBvcnQgY29uc3QgcmVmS2V5ID0gKHI6IEZpbGVSZWYpOiBzdHJpbmcgPT4gcmVmUGF0aChyKS50b0xvd2VyQ2FzZSgpO1xuZXhwb3J0IGNvbnN0IHJlZk5hbWUgPSAocjogRmlsZVJlZik6IHN0cmluZyA9PiByLnBhdGguc3BsaXQoL1tcXFxcL10vKS5wb3AoKSA/PyByLnBhdGg7XG4iLCAiLyoqIEFzc2VtYmxlIHVuIG1vZFx1MDBFOGxlIGNvbXBsZXQgXHUwMEUwIHBhcnRpciBkdSAubWRsIGV0IGRlIHNlcyBmaWNoaWVycyBhc3NvY2lcdTAwRTlzLiAqL1xuaW1wb3J0IHsgTW9kZWxFcnJvciwgdHlwZSBEaWFnbm9zdGljIH0gZnJvbSAnLi9lcnJvcnMudHMnO1xuaW1wb3J0IHsgcGFyc2VNZGwsIHR5cGUgTWRsRmlsZSB9IGZyb20gJy4vbWRsLnRzJztcbmltcG9ydCB7IHBhcnNlVnZkLCB0eXBlIFZ2ZEZpbGUgfSBmcm9tICcuL3Z2ZC50cyc7XG5pbXBvcnQgeyBwYXJzZVZ0eCwgdHlwZSBWdHhGaWxlIH0gZnJvbSAnLi92dHgudHMnO1xuaW1wb3J0IHsgcGFyc2VQaHksIHR5cGUgUGh5RmlsZSB9IGZyb20gJy4vcGh5LnRzJztcbmltcG9ydCB7IHJlZk5hbWUsIHJlZlBhdGgsIHR5cGUgRmlsZUhpdCwgdHlwZSBGaWxlUHJvdmlkZXIsIHR5cGUgRmlsZVJlZiB9IGZyb20gJy4vcHJvdmlkZXIudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEFzc29jaWF0ZWRGaWxlIHsga2luZDogJ01ETCcgfCAnVlZEJyB8ICdWVFgnIHwgJ1BIWScgfCAnQU5JJzsgbmFtZTogc3RyaW5nOyBwYXRoOiBzdHJpbmc7IHNpemU6IG51bWJlcjsgc3RhdHVzOiAnb2snIHwgJ2Fic2VudCcgfCAnaW52YWxpZGUnOyBvcHRpb25hbDogYm9vbGVhbjsgbm90ZTogc3RyaW5nOyB9XG5leHBvcnQgaW50ZXJmYWNlIEFuaW1Tb3VyY2UgeyBtZGw6IE1kbEZpbGU7IGFuaTogVWludDhBcnJheSB8IG51bGw7IGxhYmVsOiBzdHJpbmc7IH1cblxuZXhwb3J0IGludGVyZmFjZSBMb2FkZWRNb2RlbCB7XG4gIHJlZjogRmlsZVJlZjsgbWRsOiBNZGxGaWxlO1xuICAvKiogQWJzZW50cyBwb3VyIHVuIE1ETCBxdWkgbmUgY29udGllbnQgcXVlIGRlcyBhbmltYXRpb25zLiAqL1xuICB2dmQ6IFZ2ZEZpbGUgfCBudWxsOyB2dHg6IFZ0eEZpbGUgfCBudWxsOyBwaHk6IFBoeUZpbGUgfCBudWxsO1xuICAvKiogTGUgbW9kXHUwMEU4bGUgbHVpLW1cdTAwRUFtZSBwdWlzIGxlcyBtb2RcdTAwRThsZXMgZCdhbmltYXRpb25zIGluY2x1cy4gKi9cbiAgYW5pbVNvdXJjZXM6IEFuaW1Tb3VyY2VbXTtcbiAgZmlsZXM6IEFzc29jaWF0ZWRGaWxlW107IGRpYWdub3N0aWNzOiBEaWFnbm9zdGljW107XG59XG5cbmNvbnN0IFZUWF9TVUZGSVhFUyA9IFsnLmR4OTAudnR4JywgJy5keDgwLnZ0eCcsICcuc3cudnR4JywgJy52dHgnXTtcblxuY29uc3QgYXNFcnJvciA9IChlOiB1bmtub3duKTogeyB0aXRsZTogc3RyaW5nOyBtZXNzYWdlOiBzdHJpbmcgfSA9PlxuICBlIGluc3RhbmNlb2YgTW9kZWxFcnJvciA/IGUgOiB7IHRpdGxlOiAnRXJyZXVyIGRlIGxlY3R1cmUnLCBtZXNzYWdlOiBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSkgfTtcblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRNb2RlbChwcm92aWRlcjogRmlsZVByb3ZpZGVyLCByZWY6IEZpbGVSZWYpOiBQcm9taXNlPExvYWRlZE1vZGVsPiB7XG4gIGNvbnN0IGhpdCA9IGF3YWl0IHByb3ZpZGVyLnJlYWQocmVmKTtcbiAgY29uc3QgbGFiZWwgPSByZWZOYW1lKHJlZiksIGJhc2UgPSBsYWJlbC5yZXBsYWNlKC9cXC5tZGwkL2ksICcnKTtcbiAgY29uc3QgbWRsID0gcGFyc2VNZGwoaGl0LmRhdGEsIGxhYmVsKTtcbiAgY29uc3QgZmlsZXM6IEFzc29jaWF0ZWRGaWxlW10gPSBbXSwgZGlhZ25vc3RpY3M6IERpYWdub3N0aWNbXSA9IFtdO1xuICBjb25zdCByZWNvcmQgPSAoa2luZDogQXNzb2NpYXRlZEZpbGVbJ2tpbmQnXSwgaDogRmlsZUhpdCB8IG51bGwsIG5hbWU6IHN0cmluZywgb3B0aW9uYWw6IGJvb2xlYW4sIG5vdGUgPSAnJywgc3RhdHVzOiBBc3NvY2lhdGVkRmlsZVsnc3RhdHVzJ10gPSBoID8gJ29rJyA6ICdhYnNlbnQnKTogdm9pZCA9PiB7XG4gICAgZmlsZXMucHVzaCh7IGtpbmQsIG5hbWU6IGggPyByZWZOYW1lKGgucmVmKSA6IG5hbWUsIHBhdGg6IGggPyByZWZQYXRoKGgucmVmKSA6ICcnLCBzaXplOiBoPy5kYXRhLmxlbmd0aCA/PyAwLCBzdGF0dXMsIG9wdGlvbmFsLCBub3RlIH0pO1xuICB9O1xuICByZWNvcmQoJ01ETCcsIGhpdCwgbGFiZWwsIGZhbHNlKTtcblxuICBjb25zdCBnYW1lQmFzZSA9IGBtb2RlbHMvJHttZGwubmFtZS50b0xvd2VyQ2FzZSgpLnJlcGxhY2UoL15tb2RlbHNcXC8vLCAnJykucmVwbGFjZSgvXFwubWRsJC8sICcnKX1gO1xuICBjb25zdCBmaW5kID0gYXN5bmMgKHN1ZmZpeDogc3RyaW5nKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD4gPT5cbiAgICAoYXdhaXQgcHJvdmlkZXIuc2libGluZyhyZWYsIGJhc2UgKyBzdWZmaXgpKSA/PyAoYXdhaXQgcHJvdmlkZXIucmVzb2x2ZShnYW1lQmFzZSArIHN1ZmZpeCwgcmVmKSk7XG5cbiAgY29uc3QgaGFzTWVzaGVzID0gbWRsLmJvZHlQYXJ0cy5zb21lKChiKSA9PiBiLm1vZGVscy5zb21lKChtKSA9PiBtLm1lc2hlcy5sZW5ndGggPiAwKSk7XG4gIGxldCB2dmQ6IFZ2ZEZpbGUgfCBudWxsID0gbnVsbCwgdnR4OiBWdHhGaWxlIHwgbnVsbCA9IG51bGwsIHBoeTogUGh5RmlsZSB8IG51bGwgPSBudWxsO1xuXG4gIGlmIChoYXNNZXNoZXMpIHtcbiAgICBjb25zdCB2dmRIaXQgPSBhd2FpdCBmaW5kKCcudnZkJyk7XG4gICAgbGV0IHZ0eEhpdDogRmlsZUhpdCB8IG51bGwgPSBudWxsO1xuICAgIGZvciAoY29uc3QgcyBvZiBWVFhfU1VGRklYRVMpIGlmICgodnR4SGl0ID0gYXdhaXQgZmluZChzKSkpIGJyZWFrO1xuICAgIGNvbnN0IG1pc3NpbmcgPSBbIXZ2ZEhpdCAmJiBgJHtiYXNlfS52dmQgKHNvbW1ldHMpYCwgIXZ0eEhpdCAmJiBgJHtiYXNlfS5keDkwLnZ0eCAodHJpYW5nbGVzKWBdLmZpbHRlcihCb29sZWFuKTtcbiAgICBpZiAobWlzc2luZy5sZW5ndGgpIHtcbiAgICAgIHRocm93IG5ldyBNb2RlbEVycm9yKFxuICAgICAgICBtaXNzaW5nLmxlbmd0aCA+IDEgPyAnRmljaGllcnMgYXNzb2NpXHUwMEU5cyBtYW5xdWFudHMnIDogJ0ZpY2hpZXIgYXNzb2NpXHUwMEU5IG1hbnF1YW50JyxcbiAgICAgICAgYExlIGZpY2hpZXIgLm1kbCBuZSBjb250aWVudCBwYXMgbGEgZm9ybWUgZHUgbW9kXHUwMEU4bGUgXHUwMEUwIGx1aSBzZXVsLiBJbCBtYW5xdWUgOiAke21pc3Npbmcuam9pbignIGV0ICcpfS5gLFxuICAgICAgICBgUGxhY2V6ICR7bWlzc2luZy5sZW5ndGggPiAxID8gJ2NlcyBmaWNoaWVycycgOiAnY2UgZmljaGllcid9IGRhbnMgbGUgbVx1MDBFQW1lIGRvc3NpZXIgcXVlICR7bGFiZWx9LCBwdWlzIHJvdXZyZXogbGUgbW9kXHUwMEU4bGUuYCxcbiAgICAgICk7XG4gICAgfVxuICAgIHZ2ZCA9IHBhcnNlVnZkKHZ2ZEhpdCEuZGF0YSwgcmVmTmFtZSh2dmRIaXQhLnJlZikpO1xuICAgIHZ0eCA9IHBhcnNlVnR4KHZ0eEhpdCEuZGF0YSwgcmVmTmFtZSh2dHhIaXQhLnJlZiksIG1kbC52ZXJzaW9uKTtcbiAgICByZWNvcmQoJ1ZWRCcsIHZ2ZEhpdCwgJycsIGZhbHNlKTtcbiAgICByZWNvcmQoJ1ZUWCcsIHZ0eEhpdCwgJycsIGZhbHNlKTtcbiAgICBmb3IgKGNvbnN0IFtmLCBoXSBvZiBbW3Z2ZCwgdnZkSGl0IV0sIFt2dHgsIHZ0eEhpdCFdXSBhcyBjb25zdCkge1xuICAgICAgaWYgKGYuY2hlY2tzdW0gIT09IG1kbC5jaGVja3N1bSkge1xuICAgICAgICBkaWFnbm9zdGljcy5wdXNoKHsgc2V2ZXJpdHk6ICdhdmVydGlzc2VtZW50JywgdGl0bGU6ICdGaWNoaWVycyBkZSB2ZXJzaW9ucyBkaWZmXHUwMEU5cmVudGVzJywgZGV0YWlsOiBgJHtyZWZOYW1lKGgucmVmKX0gblx1MjAxOWEgcGFzIFx1MDBFOXRcdTAwRTkgY29tcGlsXHUwMEU5IGVuIG1cdTAwRUFtZSB0ZW1wcyBxdWUgJHtsYWJlbH0uIExcdTIwMTlhZmZpY2hhZ2UgcGV1dCBcdTAwRUF0cmUgZFx1MDBFOWZvcm1cdTAwRTkuYCB9KTtcbiAgICAgIH1cbiAgICB9XG4gIH0gZWxzZSB7XG4gICAgZGlhZ25vc3RpY3MucHVzaCh7IHNldmVyaXR5OiAnaW5mbycsIHRpdGxlOiAnTW9kXHUwMEU4bGUgc2FucyBnXHUwMEU5b21cdTAwRTl0cmllJywgZGV0YWlsOiAnQ2UgZmljaGllciBuZSBjb250aWVudCBxdWUgZGVzIGFuaW1hdGlvbnMgOiBzZXVsIGxlIHNxdWVsZXR0ZSBwZXV0IFx1MDBFQXRyZSBhZmZpY2hcdTAwRTkuJyB9KTtcbiAgfVxuXG4gIGNvbnN0IHBoeUhpdCA9IGF3YWl0IGZpbmQoJy5waHknKTtcbiAgaWYgKHBoeUhpdCkge1xuICAgIHRyeSB7XG4gICAgICBwaHkgPSBwYXJzZVBoeShwaHlIaXQuZGF0YSwgcmVmTmFtZShwaHlIaXQucmVmKSk7XG4gICAgICByZWNvcmQoJ1BIWScsIHBoeUhpdCwgJycsIHRydWUpO1xuICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgIHJlY29yZCgnUEhZJywgcGh5SGl0LCAnJywgdHJ1ZSwgYXNFcnJvcihlKS5tZXNzYWdlLCAnaW52YWxpZGUnKTtcbiAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0Rvbm5cdTAwRTllcyBwaHlzaXF1ZXMgaWxsaXNpYmxlcycsIGRldGFpbDogYXNFcnJvcihlKS5tZXNzYWdlIH0pO1xuICAgIH1cbiAgfSBlbHNlIHJlY29yZCgnUEhZJywgbnVsbCwgYCR7YmFzZX0ucGh5YCwgdHJ1ZSwgJ0ZhY3VsdGF0aWYgOiBjZSBtb2RcdTAwRThsZSBuXHUyMDE5YSBwYXMgZGUgY29sbGlzaW9ucyBwcm9wcmVzLicpO1xuXG4gIGNvbnN0IGFuaW1Tb3VyY2VzOiBBbmltU291cmNlW10gPSBbXTtcbiAgY29uc3Qgc2VlbiA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBhZGRTb3VyY2UgPSBhc3luYyAobTogTWRsRmlsZSwgc291cmNlUmVmOiBGaWxlUmVmLCBzb3VyY2VMYWJlbDogc3RyaW5nLCBpc01haW46IGJvb2xlYW4pOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICBsZXQgYW5pOiBVaW50OEFycmF5IHwgbnVsbCA9IG51bGw7XG4gICAgaWYgKG0uYW5pbUJsb2Nrcy5sZW5ndGggPiAxKSB7XG4gICAgICBjb25zdCBhbmlIaXQgPSAoaXNNYWluID8gYXdhaXQgcHJvdmlkZXIuc2libGluZyhzb3VyY2VSZWYsIGAke2Jhc2V9LmFuaWApIDogbnVsbCkgPz8gKGF3YWl0IHByb3ZpZGVyLnJlc29sdmUobS5hbmltQmxvY2tOYW1lLCByZWYpKTtcbiAgICAgIGFuaSA9IGFuaUhpdD8uZGF0YSA/PyBudWxsO1xuICAgICAgcmVjb3JkKCdBTkknLCBhbmlIaXQsIG0uYW5pbUJsb2NrTmFtZS5zcGxpdCgnLycpLnBvcCgpID8/ICcnLCBmYWxzZSk7XG4gICAgICBpZiAoIWFuaUhpdCkgZGlhZ25vc3RpY3MucHVzaCh7IHNldmVyaXR5OiAnYXZlcnRpc3NlbWVudCcsIHRpdGxlOiAnQW5pbWF0aW9ucyBleHRlcm5lcyBtYW5xdWFudGVzJywgZGV0YWlsOiBgTGUgZmljaGllciAke20uYW5pbUJsb2NrTmFtZX0gZXN0IGludHJvdXZhYmxlIDogY2VydGFpbmVzIGFuaW1hdGlvbnMgcmVzdGVyb250IGZpZ1x1MDBFOWVzLmAgfSk7XG4gICAgfVxuICAgIGFuaW1Tb3VyY2VzLnB1c2goeyBtZGw6IG0sIGFuaSwgbGFiZWw6IHNvdXJjZUxhYmVsIH0pO1xuICAgIGZvciAoY29uc3QgaW5jbHVkZSBvZiBtLmluY2x1ZGVNb2RlbHMpIHtcbiAgICAgIGNvbnN0IGtleSA9IGluY2x1ZGUudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmIChzZWVuLmhhcyhrZXkpKSBjb250aW51ZTtcbiAgICAgIHNlZW4uYWRkKGtleSk7XG4gICAgICBjb25zdCBpbmMgPSBhd2FpdCBwcm92aWRlci5yZXNvbHZlKGtleSwgcmVmKTtcbiAgICAgIGlmICghaW5jKSB7XG4gICAgICAgIHJlY29yZCgnTURMJywgbnVsbCwgaW5jbHVkZSwgZmFsc2UsICdBbmltYXRpb25zIHBhcnRhZ1x1MDBFOWVzJyk7XG4gICAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0FuaW1hdGlvbnMgcGFydGFnXHUwMEU5ZXMgaW50cm91dmFibGVzJywgZGV0YWlsOiBgQ2UgbW9kXHUwMEU4bGUgZW1wcnVudGUgc2VzIGFuaW1hdGlvbnMgXHUwMEUwICR7aW5jbHVkZX0uIEluZGlxdWV6IGxlIGRvc3NpZXIgZGUgQ291bnRlci1TdHJpa2U6IFNvdXJjZSBkYW5zIGxlcyBwYXJhbVx1MDBFOHRyZXMgcG91ciBsZXMgcmV0cm91dmVyLmAgfSk7XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGFyc2VkID0gcGFyc2VNZGwoaW5jLmRhdGEsIHJlZk5hbWUoaW5jLnJlZikpO1xuICAgICAgICByZWNvcmQoJ01ETCcsIGluYywgJycsIGZhbHNlLCAnQW5pbWF0aW9ucyBwYXJ0YWdcdTAwRTllcycpO1xuICAgICAgICBhd2FpdCBhZGRTb3VyY2UocGFyc2VkLCBpbmMucmVmLCBpbmNsdWRlLCBmYWxzZSk7XG4gICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgIHJlY29yZCgnTURMJywgaW5jLCAnJywgZmFsc2UsIGFzRXJyb3IoZSkubWVzc2FnZSwgJ2ludmFsaWRlJyk7XG4gICAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0FuaW1hdGlvbnMgcGFydGFnXHUwMEU5ZXMgaWxsaXNpYmxlcycsIGRldGFpbDogYXNFcnJvcihlKS5tZXNzYWdlIH0pO1xuICAgICAgfVxuICAgIH1cbiAgfTtcbiAgYXdhaXQgYWRkU291cmNlKG1kbCwgcmVmLCBsYWJlbCwgdHJ1ZSk7XG4gIHJldHVybiB7IHJlZiwgbWRsLCB2dmQsIHZ0eCwgcGh5LCBhbmltU291cmNlcywgZmlsZXMsIGRpYWdub3N0aWNzIH07XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgTW9kZWxTdGF0cyB7IHRyaWFuZ2xlczogbnVtYmVyOyB2ZXJ0aWNlczogbnVtYmVyOyBtZXNoZXM6IG51bWJlcjsgfVxuXG4vKiogQ29tcHRlIGNlIHF1aSBlc3QgYWZmaWNoXHUwMEU5IHBvdXIgdW4gTE9EIGV0IHVuIGNob2l4IGRlIHZhcmlhbnRlcy4gKi9cbmV4cG9ydCBmdW5jdGlvbiBtb2RlbFN0YXRzKG1vZGVsOiBMb2FkZWRNb2RlbCwgbG9kOiBudW1iZXIsIGJvZHlHcm91cHM6IG51bWJlcltdKTogTW9kZWxTdGF0cyB7XG4gIGNvbnN0IHMgPSB7IHRyaWFuZ2xlczogMCwgdmVydGljZXM6IDAsIG1lc2hlczogMCB9O1xuICBtb2RlbC5tZGwuYm9keVBhcnRzLmZvckVhY2goKHBhcnQsIHApID0+IHtcbiAgICBjb25zdCBtID0gYm9keUdyb3Vwc1twXSA/PyAwLCBzdWIgPSBwYXJ0Lm1vZGVsc1ttXSwgbG9kcyA9IG1vZGVsLnZ0eD8uYm9keVBhcnRzW3BdPy5bbV07XG4gICAgaWYgKCFzdWIgfHwgIWxvZHM/Lmxlbmd0aCkgcmV0dXJuO1xuICAgIGxvZHNbTWF0aC5taW4obG9kLCBsb2RzLmxlbmd0aCAtIDEpXSEubWVzaGVzLmZvckVhY2goKGlkeCkgPT4ge1xuICAgICAgaWYgKCFpZHgubGVuZ3RoKSByZXR1cm47XG4gICAgICBzLm1lc2hlcysrOyBzLnRyaWFuZ2xlcyArPSBpZHgubGVuZ3RoIC8gMzsgcy52ZXJ0aWNlcyArPSBuZXcgU2V0KGlkeCkuc2l6ZTtcbiAgICB9KTtcbiAgfSk7XG4gIHJldHVybiBzO1xufVxuIiwgIi8qKlxuICogXHUwMEFCIE1vZFx1MDBFOGxlIHZpcnR1ZWwgXHUwMEJCIDogZnVzaW9ubmUgbGVzIHNcdTAwRTlxdWVuY2VzIGR1IG1vZFx1MDBFOGxlIGV0IGNlbGxlcyBkZXMgbW9kXHUwMEU4bGVzIGluY2x1c1xuICogKFx1MDBFOXF1aXZhbGVudCBkZSB2aXJ0dWFsbW9kZWxfdCBkYW5zIGxlIG1vdGV1cikuIExlcyBvcyBzb250IG1pcyBlbiBjb3JyZXNwb25kYW5jZSBwYXIgbm9tLlxuICovXG5pbXBvcnQgdHlwZSB7IEFuaW1Tb3VyY2UgfSBmcm9tICcuLi9jb3JlL21vZGVsLnRzJztcbmltcG9ydCB0eXBlIHsgQW5pbURlc2MsIEJvbmUsIE1kbEZpbGUsIFBvc2VQYXJhbWV0ZXIsIFNlcXVlbmNlRGVzYyB9IGZyb20gJy4uL2NvcmUvbWRsLnRzJztcblxuZXhwb3J0IGNvbnN0IFNFUV9MT09QSU5HID0gMHgxLCBTRVFfREVMVEEgPSAweDQsIFNFUV9BVVRPUExBWSA9IDB4OCwgU0VRX1BPU1QgPSAweDEwLCBTRVFfQ1lDTEVQT1NFID0gMHg4MCxcbiAgU0VRX1JFQUxUSU1FID0gMHgxMDAsIFNFUV9MT0NBTCA9IDB4MjAwLCBTRVFfSElEREVOID0gMHg0MDAsIFNFUV9PVkVSUklERSA9IDB4ODAwLCBTRVFfV09STEQgPSAweDQwMDA7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQW5pbUdyb3VwIHtcbiAgc291cmNlOiBBbmltU291cmNlO1xuICAvKiogb3MgbG9jYWwgXHUyMTkyIG9zIGR1IG1vZFx1MDBFOGxlIGFmZmljaFx1MDBFOSAoLTEgc2kgYWJzZW50KSAqL1xuICB0b01hc3RlcjogSW50MTZBcnJheTtcbiAgLyoqIG9zIGR1IG1vZFx1MDBFOGxlIGFmZmljaFx1MDBFOSBcdTIxOTIgb3MgbG9jYWwgKC0xIHNpIGFic2VudCkgKi9cbiAgZnJvbU1hc3RlcjogSW50MTZBcnJheTtcbiAgLyoqIHNcdTAwRTlxdWVuY2UgbG9jYWxlIFx1MjE5MiBzXHUwMEU5cXVlbmNlIGdsb2JhbGUgKi9cbiAgc2VxdWVuY2VNYXA6IG51bWJlcltdO1xuICAvKiogcGFyYW1cdTAwRTh0cmUgZGUgcG9zZSBsb2NhbCBcdTIxOTIgZ2xvYmFsICovXG4gIHBvc2VNYXA6IG51bWJlcltdO1xufVxuZXhwb3J0IGludGVyZmFjZSBWaXJ0dWFsU2VxdWVuY2UgeyBpbmRleDogbnVtYmVyOyBkZXNjOiBTZXF1ZW5jZURlc2M7IGdyb3VwOiBBbmltR3JvdXA7IH1cblxuZXhwb3J0IGludGVyZmFjZSBWaXJ0dWFsTW9kZWwgeyBtZGw6IE1kbEZpbGU7IGJvbmVzOiBCb25lW107IGdyb3VwczogQW5pbUdyb3VwW107IHNlcXVlbmNlczogVmlydHVhbFNlcXVlbmNlW107IHBvc2VQYXJhbWV0ZXJzOiBQb3NlUGFyYW1ldGVyW107IH1cblxuZXhwb3J0IGZ1bmN0aW9uIGJ1aWxkVmlydHVhbE1vZGVsKHNvdXJjZXM6IEFuaW1Tb3VyY2VbXSk6IFZpcnR1YWxNb2RlbCB7XG4gIGNvbnN0IG1haW4gPSBzb3VyY2VzWzBdIS5tZGwsIGJvbmVzID0gbWFpbi5ib25lcztcbiAgY29uc3QgYnlOYW1lID0gbmV3IE1hcChib25lcy5tYXAoKGIpID0+IFtiLm5hbWUudG9Mb3dlckNhc2UoKSwgYi5pbmRleF0pKTtcbiAgY29uc3Qgc2VxdWVuY2VzOiBWaXJ0dWFsU2VxdWVuY2VbXSA9IFtdLCBwb3NlUGFyYW1ldGVyczogUG9zZVBhcmFtZXRlcltdID0gW107XG4gIGNvbnN0IHNlcUJ5TmFtZSA9IG5ldyBNYXA8c3RyaW5nLCBudW1iZXI+KCksIHBvc2VCeU5hbWUgPSBuZXcgTWFwPHN0cmluZywgbnVtYmVyPigpO1xuXG4gIGNvbnN0IGdyb3VwcyA9IHNvdXJjZXMubWFwKChzb3VyY2UsIGcpOiBBbmltR3JvdXAgPT4ge1xuICAgIGNvbnN0IHRvTWFzdGVyID0gSW50MTZBcnJheS5mcm9tKHNvdXJjZS5tZGwuYm9uZXMsIChiKSA9PiAoZyA9PT0gMCA/IGIuaW5kZXggOiAoYnlOYW1lLmdldChiLm5hbWUudG9Mb3dlckNhc2UoKSkgPz8gLTEpKSk7XG4gICAgY29uc3QgZnJvbU1hc3RlciA9IG5ldyBJbnQxNkFycmF5KGJvbmVzLmxlbmd0aCkuZmlsbCgtMSk7XG4gICAgdG9NYXN0ZXIuZm9yRWFjaCgobSwgbG9jYWwpID0+IHsgaWYgKG0gPj0gMCkgZnJvbU1hc3RlclttXSA9IGxvY2FsOyB9KTtcbiAgICBjb25zdCBwb3NlTWFwID0gc291cmNlLm1kbC5wb3NlUGFyYW1ldGVycy5tYXAoKHApID0+IHtcbiAgICAgIGNvbnN0IGtleSA9IHAubmFtZS50b0xvd2VyQ2FzZSgpO1xuICAgICAgbGV0IGkgPSBwb3NlQnlOYW1lLmdldChrZXkpO1xuICAgICAgaWYgKGkgPT09IHVuZGVmaW5lZCkgeyBpID0gcG9zZVBhcmFtZXRlcnMucHVzaChwKSAtIDE7IHBvc2VCeU5hbWUuc2V0KGtleSwgaSk7IH1cbiAgICAgIHJldHVybiBpO1xuICAgIH0pO1xuICAgIGNvbnN0IGdyb3VwOiBBbmltR3JvdXAgPSB7IHNvdXJjZSwgdG9NYXN0ZXIsIGZyb21NYXN0ZXIsIHBvc2VNYXAsIHNlcXVlbmNlTWFwOiBbXSB9O1xuICAgIGdyb3VwLnNlcXVlbmNlTWFwID0gc291cmNlLm1kbC5zZXF1ZW5jZXMubWFwKChkZXNjKSA9PiB7XG4gICAgICBjb25zdCBrZXkgPSBkZXNjLm5hbWUudG9Mb3dlckNhc2UoKSwgZXhpc3RpbmcgPSBzZXFCeU5hbWUuZ2V0KGtleSk7XG4gICAgICBpZiAoZXhpc3RpbmcgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAvLyBVbmUgc1x1MDBFOXF1ZW5jZSBcdTAwQUIgZFx1MDBFOWNsYXJcdTAwRTllIFx1MDBCQiB2aWRlIGVzdCByZW1wbGFjXHUwMEU5ZSBwYXIgc2EgdnJhaWUgdmVyc2lvbiBkYW5zIHVuIG1vZFx1MDBFOGxlIGluY2x1cy5cbiAgICAgICAgaWYgKHNlcXVlbmNlc1tleGlzdGluZ10hLmRlc2MuZmxhZ3MgJiBTRVFfT1ZFUlJJREUpIHNlcXVlbmNlc1tleGlzdGluZ10gPSB7IGluZGV4OiBleGlzdGluZywgZGVzYywgZ3JvdXAgfTtcbiAgICAgICAgcmV0dXJuIGV4aXN0aW5nO1xuICAgICAgfVxuICAgICAgY29uc3QgaW5kZXggPSBzZXF1ZW5jZXMubGVuZ3RoO1xuICAgICAgc2VxdWVuY2VzLnB1c2goeyBpbmRleCwgZGVzYywgZ3JvdXAgfSk7XG4gICAgICBzZXFCeU5hbWUuc2V0KGtleSwgaW5kZXgpO1xuICAgICAgcmV0dXJuIGluZGV4O1xuICAgIH0pO1xuICAgIHJldHVybiBncm91cDtcbiAgfSk7XG4gIHJldHVybiB7IG1kbDogbWFpbiwgYm9uZXMsIGdyb3Vwcywgc2VxdWVuY2VzLCBwb3NlUGFyYW1ldGVycyB9O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc2VxdWVuY2VBbmltcyhzZXE6IFZpcnR1YWxTZXF1ZW5jZSk6IEFuaW1EZXNjW10ge1xuICByZXR1cm4gc2VxLmRlc2MuYmxlbmRzLm1hcCgoaSkgPT4gc2VxLmdyb3VwLnNvdXJjZS5tZGwuYW5pbWF0aW9uc1tpXSkuZmlsdGVyKChhKTogYSBpcyBBbmltRGVzYyA9PiAhIWEpO1xufVxuIiwgIi8qKlxuICogTWF0aFx1MDBFOW1hdGlxdWVzIGR1IG1vdGV1ciBTb3VyY2UuXG4gKiBNYXRyaWNlcyAzeDQgXHUwMEFCIGxpZ25lIGQnYWJvcmQgXHUwMEJCIChjb21tZSBtYXRyaXgzeDRfdCkgZXQgcXVhdGVybmlvbnMgKHgsIHksIHosIHcpLFxuICogc3RvY2tcdTAwRTlzIFx1MDBFMCBwbGF0IGRhbnMgZGVzIHRhYmxlYXV4IHR5cFx1MDBFOXMgcG91ciBcdTAwRTl2aXRlciBsZXMgYWxsb2NhdGlvbnMgcGFyIGltYWdlLlxuICovXG5leHBvcnQgdHlwZSBNYXQzNCA9IEZsb2F0MzJBcnJheSB8IEZsb2F0NjRBcnJheSB8IG51bWJlcltdO1xudHlwZSBOdW1BcnJheSA9IHsgW2k6IG51bWJlcl06IG51bWJlcjsgcmVhZG9ubHkgbGVuZ3RoOiBudW1iZXIgfTtcblxuLyoqIG91dCA9IEEgKiBCIChDb25jYXRUcmFuc2Zvcm1zKSAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNvbmNhdChhOiBOdW1BcnJheSwgYW86IG51bWJlciwgYjogTnVtQXJyYXksIGJvOiBudW1iZXIsIG91dDogTnVtQXJyYXksIG9vOiBudW1iZXIpOiB2b2lkIHtcbiAgZm9yIChsZXQgciA9IDA7IHIgPCAzOyByKyspIHtcbiAgICBjb25zdCBhMCA9IGFbYW8gKyByICogNF0hLCBhMSA9IGFbYW8gKyByICogNCArIDFdISwgYTIgPSBhW2FvICsgciAqIDQgKyAyXSEsIGEzID0gYVthbyArIHIgKiA0ICsgM10hO1xuICAgIG91dFtvbyArIHIgKiA0XSA9IGEwICogYltib10hICsgYTEgKiBiW2JvICsgNF0hICsgYTIgKiBiW2JvICsgOF0hO1xuICAgIG91dFtvbyArIHIgKiA0ICsgMV0gPSBhMCAqIGJbYm8gKyAxXSEgKyBhMSAqIGJbYm8gKyA1XSEgKyBhMiAqIGJbYm8gKyA5XSE7XG4gICAgb3V0W29vICsgciAqIDQgKyAyXSA9IGEwICogYltibyArIDJdISArIGExICogYltibyArIDZdISArIGEyICogYltibyArIDEwXSE7XG4gICAgb3V0W29vICsgciAqIDQgKyAzXSA9IGEwICogYltibyArIDNdISArIGExICogYltibyArIDddISArIGEyICogYltibyArIDExXSEgKyBhMztcbiAgfVxufVxuXG4vKiogSW52ZXJzZSBkJ3VuZSB0cmFuc2Zvcm1hdGlvbiByaWdpZGUgKE1hdHJpeEludmVydCkuICovXG5leHBvcnQgZnVuY3Rpb24gaW52ZXJ0UmlnaWQobTogTnVtQXJyYXksIG1vOiBudW1iZXIsIG91dDogTnVtQXJyYXksIG9vOiBudW1iZXIpOiB2b2lkIHtcbiAgY29uc3QgeCA9IG1bbW8gKyAzXSEsIHkgPSBtW21vICsgN10hLCB6ID0gbVttbyArIDExXSE7XG4gIGZvciAobGV0IHIgPSAwOyByIDwgMzsgcisrKSB7XG4gICAgY29uc3QgYzAgPSBtW21vICsgcl0hLCBjMSA9IG1bbW8gKyA0ICsgcl0hLCBjMiA9IG1bbW8gKyA4ICsgcl0hO1xuICAgIG91dFtvbyArIHIgKiA0XSA9IGMwOyBvdXRbb28gKyByICogNCArIDFdID0gYzE7IG91dFtvbyArIHIgKiA0ICsgMl0gPSBjMjtcbiAgICBvdXRbb28gKyByICogNCArIDNdID0gLShjMCAqIHggKyBjMSAqIHkgKyBjMiAqIHopO1xuICB9XG59XG5cbi8qKiBRdWF0ZXJuaW9uTWF0cml4ICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdFBvc1RvTWF0KHE6IE51bUFycmF5LCBxbzogbnVtYmVyLCBwOiBOdW1BcnJheSwgcG86IG51bWJlciwgb3V0OiBOdW1BcnJheSwgb286IG51bWJlcik6IHZvaWQge1xuICBjb25zdCB4ID0gcVtxb10hLCB5ID0gcVtxbyArIDFdISwgeiA9IHFbcW8gKyAyXSEsIHcgPSBxW3FvICsgM10hO1xuICBvdXRbb29dID0gMSAtIDIgKiB5ICogeSAtIDIgKiB6ICogejtcbiAgb3V0W29vICsgNF0gPSAyICogeCAqIHkgKyAyICogdyAqIHo7XG4gIG91dFtvbyArIDhdID0gMiAqIHggKiB6IC0gMiAqIHcgKiB5O1xuICBvdXRbb28gKyAxXSA9IDIgKiB4ICogeSAtIDIgKiB3ICogejtcbiAgb3V0W29vICsgNV0gPSAxIC0gMiAqIHggKiB4IC0gMiAqIHogKiB6O1xuICBvdXRbb28gKyA5XSA9IDIgKiB5ICogeiArIDIgKiB3ICogeDtcbiAgb3V0W29vICsgMl0gPSAyICogeCAqIHogKyAyICogdyAqIHk7XG4gIG91dFtvbyArIDZdID0gMiAqIHkgKiB6IC0gMiAqIHcgKiB4O1xuICBvdXRbb28gKyAxMF0gPSAxIC0gMiAqIHggKiB4IC0gMiAqIHkgKiB5O1xuICBvdXRbb28gKyAzXSA9IHBbcG9dITsgb3V0W29vICsgN10gPSBwW3BvICsgMV0hOyBvdXRbb28gKyAxMV0gPSBwW3BvICsgMl0hO1xufVxuXG4vKiogUm90YXRpb24gZCd1bmUgbWF0cmljZSAzeDQgdmVycyB1biBxdWF0ZXJuaW9uLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1hdFRvUXVhdChtOiBOdW1BcnJheSwgbzogbnVtYmVyKTogW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl0ge1xuICBjb25zdCBtMDAgPSBtW29dISwgbTAxID0gbVtvICsgMV0hLCBtMDIgPSBtW28gKyAyXSE7XG4gIGNvbnN0IG0xMCA9IG1bbyArIDRdISwgbTExID0gbVtvICsgNV0hLCBtMTIgPSBtW28gKyA2XSE7XG4gIGNvbnN0IG0yMCA9IG1bbyArIDhdISwgbTIxID0gbVtvICsgOV0hLCBtMjIgPSBtW28gKyAxMF0hO1xuICBjb25zdCB0ID0gbTAwICsgbTExICsgbTIyO1xuICBpZiAodCA+IDApIHtcbiAgICBjb25zdCBzID0gTWF0aC5zcXJ0KHQgKyAxKSAqIDI7XG4gICAgcmV0dXJuIFsobTIxIC0gbTEyKSAvIHMsIChtMDIgLSBtMjApIC8gcywgKG0xMCAtIG0wMSkgLyBzLCBzIC8gNF07XG4gIH1cbiAgaWYgKG0wMCA+IG0xMSAmJiBtMDAgPiBtMjIpIHtcbiAgICBjb25zdCBzID0gTWF0aC5zcXJ0KDEgKyBtMDAgLSBtMTEgLSBtMjIpICogMjtcbiAgICByZXR1cm4gW3MgLyA0LCAobTAxICsgbTEwKSAvIHMsIChtMDIgKyBtMjApIC8gcywgKG0yMSAtIG0xMikgLyBzXTtcbiAgfVxuICBpZiAobTExID4gbTIyKSB7XG4gICAgY29uc3QgcyA9IE1hdGguc3FydCgxICsgbTExIC0gbTAwIC0gbTIyKSAqIDI7XG4gICAgcmV0dXJuIFsobTAxICsgbTEwKSAvIHMsIHMgLyA0LCAobTEyICsgbTIxKSAvIHMsIChtMDIgLSBtMjApIC8gc107XG4gIH1cbiAgY29uc3QgcyA9IE1hdGguc3FydCgxICsgbTIyIC0gbTAwIC0gbTExKSAqIDI7XG4gIHJldHVybiBbKG0wMiArIG0yMCkgLyBzLCAobTEyICsgbTIxKSAvIHMsIHMgLyA0LCAobTEwIC0gbTAxKSAvIHNdO1xufVxuXG4vKiogQW5nbGVRdWF0ZXJuaW9uKFJhZGlhbkV1bGVyKSA6IHggPSByb3VsaXMsIHkgPSB0YW5nYWdlLCB6ID0gbGFjZXQuICovXG5leHBvcnQgZnVuY3Rpb24gZXVsZXJUb1F1YXQoeDogbnVtYmVyLCB5OiBudW1iZXIsIHo6IG51bWJlciwgb3V0OiBOdW1BcnJheSwgbzogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IHNyID0gTWF0aC5zaW4oeCAvIDIpLCBjciA9IE1hdGguY29zKHggLyAyKTtcbiAgY29uc3Qgc3AgPSBNYXRoLnNpbih5IC8gMiksIGNwID0gTWF0aC5jb3MoeSAvIDIpO1xuICBjb25zdCBzeSA9IE1hdGguc2luKHogLyAyKSwgY3kgPSBNYXRoLmNvcyh6IC8gMik7XG4gIG91dFtvXSA9IHNyICogY3AgKiBjeSAtIGNyICogc3AgKiBzeTtcbiAgb3V0W28gKyAxXSA9IGNyICogc3AgKiBjeSArIHNyICogY3AgKiBzeTtcbiAgb3V0W28gKyAyXSA9IGNyICogY3AgKiBzeSAtIHNyICogc3AgKiBjeTtcbiAgb3V0W28gKyAzXSA9IGNyICogY3AgKiBjeSArIHNyICogc3AgKiBzeTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHF1YXROb3JtYWxpemUocTogTnVtQXJyYXksIG86IG51bWJlcik6IHZvaWQge1xuICBjb25zdCBsID0gTWF0aC5oeXBvdChxW29dISwgcVtvICsgMV0hLCBxW28gKyAyXSEsIHFbbyArIDNdISk7XG4gIGlmIChsID4gMCkgZm9yIChsZXQgaSA9IDA7IGkgPCA0OyBpKyspIHFbbyArIGldID0gcVtvICsgaV0hIC8gbDtcbn1cblxuLyoqIEFsaWduZSBxIHN1ciBwIDogY2hhbmdlIGxlIHNpZ25lIHNpIGNlbGEgcmFwcHJvY2hlIGxlcyBkZXV4IHF1YXRlcm5pb25zLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHF1YXRBbGlnbihwOiBOdW1BcnJheSwgcG86IG51bWJlciwgcTogTnVtQXJyYXksIHFvOiBudW1iZXIpOiB2b2lkIHtcbiAgbGV0IGEgPSAwLCBiID0gMDtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCA0OyBpKyspIHtcbiAgICBhICs9IChwW3BvICsgaV0hIC0gcVtxbyArIGldISkgKiogMjtcbiAgICBiICs9IChwW3BvICsgaV0hICsgcVtxbyArIGldISkgKiogMjtcbiAgfVxuICBpZiAoYSA+IGIpIGZvciAobGV0IGkgPSAwOyBpIDwgNDsgaSsrKSBxW3FvICsgaV0gPSAtcVtxbyArIGldITtcbn1cblxuLyoqIEludGVycG9sYXRpb24gbGluXHUwMEU5YWlyZSBub3JtYWxpc1x1MDBFOWUgKFF1YXRlcm5pb25CbGVuZCkuICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdEJsZW5kKHA6IE51bUFycmF5LCBwbzogbnVtYmVyLCBxOiBOdW1BcnJheSwgcW86IG51bWJlciwgdDogbnVtYmVyLCBvdXQ6IE51bUFycmF5LCBvbzogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IGRvdCA9IHBbcG9dISAqIHFbcW9dISArIHBbcG8gKyAxXSEgKiBxW3FvICsgMV0hICsgcFtwbyArIDJdISAqIHFbcW8gKyAyXSEgKyBwW3BvICsgM10hICogcVtxbyArIDNdITtcbiAgY29uc3Qgc2lnbiA9IGRvdCA8IDAgPyAtMSA6IDE7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgNDsgaSsrKSBvdXRbb28gKyBpXSA9IHBbcG8gKyBpXSEgKiAoMSAtIHQpICsgc2lnbiAqIHFbcW8gKyBpXSEgKiB0O1xuICBxdWF0Tm9ybWFsaXplKG91dCwgb28pO1xufVxuXG4vKiogUXVhdGVybmlvblNsZXJwICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdFNsZXJwKHA6IE51bUFycmF5LCBwbzogbnVtYmVyLCBxOiBOdW1BcnJheSwgcW86IG51bWJlciwgdDogbnVtYmVyLCBvdXQ6IE51bUFycmF5LCBvbzogbnVtYmVyKTogdm9pZCB7XG4gIGxldCBkb3QgPSBwW3BvXSEgKiBxW3FvXSEgKyBwW3BvICsgMV0hICogcVtxbyArIDFdISArIHBbcG8gKyAyXSEgKiBxW3FvICsgMl0hICsgcFtwbyArIDNdISAqIHFbcW8gKyAzXSE7XG4gIGNvbnN0IHNpZ24gPSBkb3QgPCAwID8gLTEgOiAxO1xuICBkb3QgPSBNYXRoLmFicyhkb3QpO1xuICBsZXQgYSA9IDEgLSB0LCBiID0gdDtcbiAgaWYgKGRvdCA8IDAuOTk5OSkge1xuICAgIGNvbnN0IG9tZWdhID0gTWF0aC5hY29zKGRvdCksIHMgPSBNYXRoLnNpbihvbWVnYSk7XG4gICAgYSA9IE1hdGguc2luKCgxIC0gdCkgKiBvbWVnYSkgLyBzO1xuICAgIGIgPSBNYXRoLnNpbih0ICogb21lZ2EpIC8gcztcbiAgfVxuICBmb3IgKGxldCBpID0gMDsgaSA8IDQ7IGkrKykgb3V0W29vICsgaV0gPSBwW3BvICsgaV0hICogYSArIHNpZ24gKiBxW3FvICsgaV0hICogYjtcbiAgcXVhdE5vcm1hbGl6ZShvdXQsIG9vKTtcbn1cblxuLyoqIG91dCA9IHAgKiBxICovXG5leHBvcnQgZnVuY3Rpb24gcXVhdE11bChwOiBBcnJheUxpa2U8bnVtYmVyPiwgcTogQXJyYXlMaWtlPG51bWJlcj4pOiBbbnVtYmVyLCBudW1iZXIsIG51bWJlciwgbnVtYmVyXSB7XG4gIGNvbnN0IHB4ID0gcFswXSEsIHB5ID0gcFsxXSEsIHB6ID0gcFsyXSEsIHB3ID0gcFszXSE7XG4gIGxldCBxeCA9IHFbMF0hLCBxeSA9IHFbMV0hLCBxeiA9IHFbMl0hLCBxdyA9IHFbM10hO1xuICBpZiAocHggKiBxeCArIHB5ICogcXkgKyBweiAqIHF6ICsgcHcgKiBxdyA8IDApIHsgcXggPSAtcXg7IHF5ID0gLXF5OyBxeiA9IC1xejsgcXcgPSAtcXc7IH1cbiAgcmV0dXJuIFtcbiAgICBweCAqIHF3ICsgcHkgKiBxeiAtIHB6ICogcXkgKyBwdyAqIHF4LFxuICAgIC1weCAqIHF6ICsgcHkgKiBxdyArIHB6ICogcXggKyBwdyAqIHF5LFxuICAgIHB4ICogcXkgLSBweSAqIHF4ICsgcHogKiBxdyArIHB3ICogcXosXG4gICAgLXB4ICogcXggLSBweSAqIHF5IC0gcHogKiBxeiArIHB3ICogcXcsXG4gIF07XG59XG5cbi8qKiBSXHUwMEU5ZHVpdCBsJ2FuZ2xlIGQndW5lIHJvdGF0aW9uIGQndW4gZmFjdGV1ciB0IChRdWF0ZXJuaW9uU2NhbGUpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHF1YXRTY2FsZShwOiBBcnJheUxpa2U8bnVtYmVyPiwgdDogbnVtYmVyKTogW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl0ge1xuICBjb25zdCBsZW4gPSBNYXRoLm1pbihNYXRoLmh5cG90KHBbMF0hLCBwWzFdISwgcFsyXSEpLCAxKTtcbiAgY29uc3Qgc2luc29tID0gTWF0aC5zaW4oTWF0aC5hc2luKGxlbikgKiB0KTtcbiAgY29uc3QgayA9IHNpbnNvbSAvIChsZW4gKyAxZS0xMCk7XG4gIGNvbnN0IHcgPSBNYXRoLnNxcnQoTWF0aC5tYXgoMCwgMSAtIHNpbnNvbSAqIHNpbnNvbSkpO1xuICByZXR1cm4gW3BbMF0hICogaywgcFsxXSEgKiBrLCBwWzJdISAqIGssIHBbM10hIDwgMCA/IC13IDogd107XG59XG4iLCAiLyoqIExlY3R1cmUgZGVzIHRleHR1cmVzIC52dGYgKDcuMCBcdTAwRTAgNy41KSBldCBkXHUwMEU5Y29tcHJlc3Npb24gdmVycyBSR0JBIDggYml0cy4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBjb25zdCBGT1JNQVRfTkFNRVMgPSBbXG4gICdSR0JBODg4OCcsICdBQkdSODg4OCcsICdSR0I4ODgnLCAnQkdSODg4JywgJ1JHQjU2NScsICdJOCcsICdJQTg4JywgJ1A4JywgJ0E4JywgJ1JHQjg4OF9CTFVFU0NSRUVOJywgJ0JHUjg4OF9CTFVFU0NSRUVOJyxcbiAgJ0FSR0I4ODg4JywgJ0JHUkE4ODg4JywgJ0RYVDEnLCAnRFhUMycsICdEWFQ1JywgJ0JHUlg4ODg4JywgJ0JHUjU2NScsICdCR1JYNTU1MScsICdCR1JBNDQ0NCcsICdEWFQxX09ORUJJVEFMUEhBJywgJ0JHUkE1NTUxJyxcbiAgJ1VWODgnLCAnVVZXUTg4ODgnLCAnUkdCQTE2MTYxNjE2RicsICdSR0JBMTYxNjE2MTYnLCAnVVZMWDg4ODgnLFxuXSBhcyBjb25zdDtcbmNvbnN0IEJZVEVTX1BFUl9QSVhFTDogUmVjb3JkPG51bWJlciwgbnVtYmVyPiA9IHsgMDogNCwgMTogNCwgMjogMywgMzogMywgNDogMiwgNTogMSwgNjogMiwgODogMSwgOTogMywgMTA6IDMsIDExOiA0LCAxMjogNCwgMTY6IDQsIDE3OiAyLCAxODogMiwgMTk6IDIsIDIxOiAyLCAyMjogMiwgMjM6IDQsIDI0OiA4LCAyNTogOCwgMjY6IDQgfTtcbmNvbnN0IERYVDEgPSAxMywgRFhUMyA9IDE0LCBEWFQ1ID0gMTUsIERYVDFBID0gMjA7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnRmSW5mbyB7XG4gIHZlcnNpb246IHN0cmluZzsgd2lkdGg6IG51bWJlcjsgaGVpZ2h0OiBudW1iZXI7IGRlcHRoOiBudW1iZXI7IGZyYW1lczogbnVtYmVyOyBmYWNlczogbnVtYmVyOyBtaXBzOiBudW1iZXI7XG4gIGZsYWdzOiBudW1iZXI7IGZvcm1hdDogbnVtYmVyOyBmb3JtYXROYW1lOiBzdHJpbmc7IGhhc0FscGhhOiBib29sZWFuOyBpbWFnZU9mZnNldDogbnVtYmVyO1xufVxuZXhwb3J0IGludGVyZmFjZSBEZWNvZGVkSW1hZ2UgeyB3aWR0aDogbnVtYmVyOyBoZWlnaHQ6IG51bWJlcjsgZGF0YTogVWludDhDbGFtcGVkQXJyYXk8QXJyYXlCdWZmZXI+OyB9XG5cbmV4cG9ydCBjb25zdCBWVEZfQ0xBTVBTID0gMHg0LCBWVEZfQ0xBTVBUID0gMHg4O1xuXG5leHBvcnQgZnVuY3Rpb24gaW1hZ2VTaXplKGZvcm1hdDogbnVtYmVyLCB3OiBudW1iZXIsIGg6IG51bWJlcik6IG51bWJlciB7XG4gIGlmIChmb3JtYXQgPT09IERYVDEgfHwgZm9ybWF0ID09PSBEWFQxQSkgcmV0dXJuIE1hdGgubWF4KDEsICh3ICsgMykgPj4gMikgKiBNYXRoLm1heCgxLCAoaCArIDMpID4+IDIpICogODtcbiAgaWYgKGZvcm1hdCA9PT0gRFhUMyB8fCBmb3JtYXQgPT09IERYVDUpIHJldHVybiBNYXRoLm1heCgxLCAodyArIDMpID4+IDIpICogTWF0aC5tYXgoMSwgKGggKyAzKSA+PiAyKSAqIDE2O1xuICBjb25zdCBicHAgPSBCWVRFU19QRVJfUElYRUxbZm9ybWF0XTtcbiAgaWYgKCFicHApIHRocm93IG5ldyBNb2RlbEVycm9yKCdGb3JtYXQgZGUgdGV4dHVyZSBub24gcHJpcyBlbiBjaGFyZ2UnLCBgRm9ybWF0IGRcdTIwMTlpbWFnZSBWVEYgblx1MDBCMCAke2Zvcm1hdH0gaW5jb25udS5gKTtcbiAgcmV0dXJuIHcgKiBoICogYnBwO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VWdGZJbmZvKGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogVnRmSW5mbyB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDY0IHx8IHIuY3N0cigwLCA0KSAhPT0gJ1ZURicpIHRocm93IG5ldyBNb2RlbEVycm9yKCdUZXh0dXJlIGlsbGlzaWJsZScsIGAke2xhYmVsfSBuXHUyMDE5ZXN0IHBhcyB1bmUgdGV4dHVyZSBWVEYgdmFsaWRlLmApO1xuICBjb25zdCBtYWpvciA9IHIudTMyKDQpLCBtaW5vciA9IHIudTMyKDgpLCBoZWFkZXJTaXplID0gci51MzIoMTIpO1xuICBpZiAobWFqb3IgIT09IDcgfHwgbWlub3IgPiA1KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVEYgaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke21ham9yfS4ke21pbm9yfSBkdSBmb3JtYXQgVlRGLmApO1xuICBjb25zdCBmbGFncyA9IHIudTMyKDIwKSwgZm9ybWF0ID0gci5pMzIoNTIpLCBzdGFydEZyYW1lID0gci51MTYoMjYpO1xuICBjb25zdCBsb3dGb3JtYXQgPSByLmkzMig1NyksIGxvd1cgPSByLnU4KDYxKSwgbG93SCA9IHIudTgoNjIpO1xuICBsZXQgaW1hZ2VPZmZzZXQgPSBoZWFkZXJTaXplICsgKGxvd0Zvcm1hdCA+PSAwICYmIGxvd1cgJiYgbG93SCA/IGltYWdlU2l6ZShsb3dGb3JtYXQsIGxvd1csIGxvd0gpIDogMCk7XG4gIGlmIChtaW5vciA+PSAzKSB7XG4gICAgY29uc3QgbiA9IHIudTMyKDY4KTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IE1hdGgubWluKG4sIDMyKTsgaSsrKSBpZiAoKHIudTMyKDgwICsgaSAqIDgpICYgMHhmZmZmZmYpID09PSAweDMwKSBpbWFnZU9mZnNldCA9IHIudTMyKDg0ICsgaSAqIDgpO1xuICB9XG4gIHJldHVybiB7XG4gICAgdmVyc2lvbjogYCR7bWFqb3J9LiR7bWlub3J9YCwgd2lkdGg6IHIudTE2KDE2KSwgaGVpZ2h0OiByLnUxNigxOCksIGRlcHRoOiBtaW5vciA+PSAyID8gTWF0aC5tYXgoMSwgci51MTYoNjMpKSA6IDEsXG4gICAgZnJhbWVzOiBNYXRoLm1heCgxLCByLnUxNigyNCkpLCBmYWNlczogZmxhZ3MgJiAweDQwMDAgPyAobWlub3IgPCA1ICYmIHN0YXJ0RnJhbWUgIT09IDB4ZmZmZiA/IDcgOiA2KSA6IDEsIG1pcHM6IE1hdGgubWF4KDEsIHIudTgoNTYpKSxcbiAgICBmbGFncywgZm9ybWF0LCBmb3JtYXROYW1lOiBGT1JNQVRfTkFNRVNbZm9ybWF0XSA/PyBgaW5jb25udSAoJHtmb3JtYXR9KWAsIGhhc0FscGhhOiAoZmxhZ3MgJiAweDMwMDApICE9PSAwLCBpbWFnZU9mZnNldCxcbiAgfTtcbn1cblxuLyoqIERcdTAwRTljb2RlIHVuZSBpbWFnZS4gYG1heFNpemVgIHBlcm1ldCBkZSBjaG9pc2lyIHVuIG5pdmVhdSBkZSBtaXAgcGx1cyBwZXRpdCAodmlnbmV0dGVzKS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkZWNvZGVWdGYoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcsIGZyYW1lID0gMCwgbWF4U2l6ZSA9IEluZmluaXR5KTogRGVjb2RlZEltYWdlICYgeyBpbmZvOiBWdGZJbmZvIH0ge1xuICBjb25zdCBpbmZvID0gcGFyc2VWdGZJbmZvKGJ5dGVzLCBsYWJlbCk7XG4gIGxldCBtaXAgPSAwO1xuICB3aGlsZSAobWlwIDwgaW5mby5taXBzIC0gMSAmJiBNYXRoLm1heChpbmZvLndpZHRoID4+IG1pcCwgaW5mby5oZWlnaHQgPj4gbWlwKSA+IG1heFNpemUpIG1pcCsrO1xuICBsZXQgb2Zmc2V0ID0gaW5mby5pbWFnZU9mZnNldDtcbiAgY29uc3QgZGltID0gKHY6IG51bWJlciwgbTogbnVtYmVyKTogbnVtYmVyID0+IE1hdGgubWF4KDEsIHYgPj4gbSk7XG4gIC8vIExlcyBtaXBzIHNvbnQgc3RvY2tcdTAwRTlzIGR1IHBsdXMgcGV0aXQgYXUgcGx1cyBncmFuZC5cbiAgZm9yIChsZXQgbSA9IGluZm8ubWlwcyAtIDE7IG0gPiBtaXA7IG0tLSkgb2Zmc2V0ICs9IGltYWdlU2l6ZShpbmZvLmZvcm1hdCwgZGltKGluZm8ud2lkdGgsIG0pLCBkaW0oaW5mby5oZWlnaHQsIG0pKSAqIGRpbShpbmZvLmRlcHRoLCBtKSAqIGluZm8uZnJhbWVzICogaW5mby5mYWNlcztcbiAgY29uc3Qgd2lkdGggPSBkaW0oaW5mby53aWR0aCwgbWlwKSwgaGVpZ2h0ID0gZGltKGluZm8uaGVpZ2h0LCBtaXApLCBzaXplID0gaW1hZ2VTaXplKGluZm8uZm9ybWF0LCB3aWR0aCwgaGVpZ2h0KTtcbiAgb2Zmc2V0ICs9IE1hdGgubWluKGZyYW1lLCBpbmZvLmZyYW1lcyAtIDEpICogaW5mby5mYWNlcyAqIHNpemUgKiBkaW0oaW5mby5kZXB0aCwgbWlwKTtcbiAgaWYgKG9mZnNldCArIHNpemUgPiBieXRlcy5sZW5ndGgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdUZXh0dXJlIGluY29tcGxcdTAwRTh0ZScsIGAke2xhYmVsfSBlc3QgdHJvbnF1XHUwMEU5ZSA6IGRlcyBkb25uXHUwMEU5ZXMgZFx1MjAxOWltYWdlIG1hbnF1ZW50LmAsICdSXHUwMEU5Y3VwXHUwMEU5cmV6IHVuZSBub3V2ZWxsZSBjb3BpZSBkZSBsYSB0ZXh0dXJlLicpO1xuICByZXR1cm4geyBpbmZvLCB3aWR0aCwgaGVpZ2h0LCBkYXRhOiBkZWNvZGVQaXhlbHMoYnl0ZXMuc3ViYXJyYXkob2Zmc2V0LCBvZmZzZXQgKyBzaXplKSwgaW5mby5mb3JtYXQsIHdpZHRoLCBoZWlnaHQpIH07XG59XG5cbmZ1bmN0aW9uIGRlY29kZVBpeGVscyhzOiBVaW50OEFycmF5LCBmb3JtYXQ6IG51bWJlciwgdzogbnVtYmVyLCBoOiBudW1iZXIpOiBVaW50OENsYW1wZWRBcnJheTxBcnJheUJ1ZmZlcj4ge1xuICBjb25zdCBvdXQgPSBuZXcgVWludDhDbGFtcGVkQXJyYXkodyAqIGggKiA0KTtcbiAgaWYgKGZvcm1hdCA9PT0gRFhUMSB8fCBmb3JtYXQgPT09IERYVDFBIHx8IGZvcm1hdCA9PT0gRFhUMyB8fCBmb3JtYXQgPT09IERYVDUpIHsgZGVjb2RlRHh0KHMsIGZvcm1hdCwgdywgaCwgb3V0KTsgcmV0dXJuIG91dDsgfVxuICBjb25zdCB2ID0gbmV3IERhdGFWaWV3KHMuYnVmZmVyLCBzLmJ5dGVPZmZzZXQsIHMuYnl0ZUxlbmd0aCksIG4gPSB3ICogaDtcbiAgY29uc3QgcHV0ID0gKGk6IG51bWJlciwgcjogbnVtYmVyLCBnOiBudW1iZXIsIGI6IG51bWJlciwgYTogbnVtYmVyKTogdm9pZCA9PiB7IG91dFtpICogNF0gPSByOyBvdXRbaSAqIDQgKyAxXSA9IGc7IG91dFtpICogNCArIDJdID0gYjsgb3V0W2kgKiA0ICsgM10gPSBhOyB9O1xuICBjb25zdCBzd2l6emxlID0gKHN0cmlkZTogbnVtYmVyLCBybzogbnVtYmVyLCBnbzogbnVtYmVyLCBibzogbnVtYmVyLCBhbzogbnVtYmVyKTogdm9pZCA9PiB7IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBwdXQoaSwgc1tpICogc3RyaWRlICsgcm9dISwgc1tpICogc3RyaWRlICsgZ29dISwgc1tpICogc3RyaWRlICsgYm9dISwgYW8gPCAwID8gMjU1IDogc1tpICogc3RyaWRlICsgYW9dISk7IH07XG4gIGNvbnN0IGZpdmUgPSAoeDogbnVtYmVyKTogbnVtYmVyID0+ICh4ICogMjU1KSAvIDMxLCBzaXggPSAoeDogbnVtYmVyKTogbnVtYmVyID0+ICh4ICogMjU1KSAvIDYzO1xuICBzd2l0Y2ggKGZvcm1hdCkge1xuICAgIGNhc2UgMDogc3dpenpsZSg0LCAwLCAxLCAyLCAzKTsgYnJlYWs7XG4gICAgY2FzZSAxOiBzd2l6emxlKDQsIDMsIDIsIDEsIDApOyBicmVhaztcbiAgICBjYXNlIDI6IGNhc2UgOTogc3dpenpsZSgzLCAwLCAxLCAyLCAtMSk7IGJyZWFrO1xuICAgIGNhc2UgMzogY2FzZSAxMDogc3dpenpsZSgzLCAyLCAxLCAwLCAtMSk7IGJyZWFrO1xuICAgIGNhc2UgNTogc3dpenpsZSgxLCAwLCAwLCAwLCAtMSk7IGJyZWFrO1xuICAgIGNhc2UgNjogc3dpenpsZSgyLCAwLCAwLCAwLCAxKTsgYnJlYWs7XG4gICAgY2FzZSA4OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgcHV0KGksIDI1NSwgMjU1LCAyNTUsIHNbaV0hKTsgYnJlYWs7XG4gICAgY2FzZSAxMTogc3dpenpsZSg0LCAxLCAyLCAzLCAwKTsgYnJlYWs7XG4gICAgY2FzZSAxMjogc3dpenpsZSg0LCAyLCAxLCAwLCAzKTsgYnJlYWs7XG4gICAgY2FzZSAxNjogc3dpenpsZSg0LCAyLCAxLCAwLCAtMSk7IGJyZWFrO1xuICAgIGNhc2UgNDogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYyA9IHYuZ2V0VWludDE2KGkgKiAyLCB0cnVlKTsgcHV0KGksIGZpdmUoYyAmIDMxKSwgc2l4KChjID4+IDUpICYgNjMpLCBmaXZlKGMgPj4gMTEpLCAyNTUpOyB9IGJyZWFrO1xuICAgIGNhc2UgMTc6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSB7IGNvbnN0IGMgPSB2LmdldFVpbnQxNihpICogMiwgdHJ1ZSk7IHB1dChpLCBmaXZlKGMgPj4gMTEpLCBzaXgoKGMgPj4gNSkgJiA2MyksIGZpdmUoYyAmIDMxKSwgMjU1KTsgfSBicmVhaztcbiAgICBjYXNlIDE4OiBjYXNlIDIxOiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgeyBjb25zdCBjID0gdi5nZXRVaW50MTYoaSAqIDIsIHRydWUpOyBwdXQoaSwgZml2ZSgoYyA+PiAxMCkgJiAzMSksIGZpdmUoKGMgPj4gNSkgJiAzMSksIGZpdmUoYyAmIDMxKSwgZm9ybWF0ID09PSAxOCB8fCBjID4+IDE1ID8gMjU1IDogMCk7IH0gYnJlYWs7XG4gICAgY2FzZSAxOTogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYyA9IHYuZ2V0VWludDE2KGkgKiAyLCB0cnVlKTsgcHV0KGksICgoYyA+PiA4KSAmIDE1KSAqIDE3LCAoKGMgPj4gNCkgJiAxNSkgKiAxNywgKGMgJiAxNSkgKiAxNywgKGMgPj4gMTIpICogMTcpOyB9IGJyZWFrO1xuICAgIGNhc2UgMjI6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBwdXQoaSwgdi5nZXRJbnQ4KGkgKiAyKSArIDEyOCwgdi5nZXRJbnQ4KGkgKiAyICsgMSkgKyAxMjgsIDI1NSwgMjU1KTsgYnJlYWs7XG4gICAgY2FzZSAyMzogY2FzZSAyNjogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHB1dChpLCB2LmdldEludDgoaSAqIDQpICsgMTI4LCB2LmdldEludDgoaSAqIDQgKyAxKSArIDEyOCwgdi5nZXRJbnQ4KGkgKiA0ICsgMikgKyAxMjgsIDI1NSk7IGJyZWFrO1xuICAgIGNhc2UgMjU6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBwdXQoaSwgc1tpICogOCArIDFdISwgc1tpICogOCArIDNdISwgc1tpICogOCArIDVdISwgc1tpICogOCArIDddISk7IGJyZWFrO1xuICAgIGNhc2UgMjQ6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSB7IGNvbnN0IGMgPSAoazogbnVtYmVyKTogbnVtYmVyID0+IDI1NSAqIE1hdGgubWluKDEsIGhhbGYodi5nZXRVaW50MTYoaSAqIDggKyBrICogMiwgdHJ1ZSkpKSAqKiAoMSAvIDIuMik7IHB1dChpLCBjKDApLCBjKDEpLCBjKDIpLCAyNTUpOyB9IGJyZWFrO1xuICAgIGRlZmF1bHQ6IHRocm93IG5ldyBNb2RlbEVycm9yKCdGb3JtYXQgZGUgdGV4dHVyZSBub24gcHJpcyBlbiBjaGFyZ2UnLCBgTGUgZm9ybWF0ICR7Rk9STUFUX05BTUVTW2Zvcm1hdF0gPz8gZm9ybWF0fSBuZSBwZXV0IHBhcyBcdTAwRUF0cmUgYWZmaWNoXHUwMEU5LmApO1xuICB9XG4gIHJldHVybiBvdXQ7XG59XG5cbi8qKiBGbG90dGFudCAxNiBiaXRzIGRlIFNvdXJjZS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBoYWxmKGg6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IHMgPSBoICYgMHg4MDAwID8gLTEgOiAxLCBlID0gKGggPj4gMTApICYgMzEsIG0gPSBoICYgMTAyMztcbiAgaWYgKGUgPT09IDApIHJldHVybiAocyAqIG0pIC8gMTAyNCAvIDE2Mzg0O1xuICBpZiAoZSA9PT0gMzEpIHJldHVybiBtID8gMCA6IHMgKiA2NTUwNDtcbiAgcmV0dXJuIHMgKiAyICoqIChlIC0gMTUpICogKDEgKyBtIC8gMTAyNCk7XG59XG5cbmZ1bmN0aW9uIGRlY29kZUR4dChzOiBVaW50OEFycmF5LCBmb3JtYXQ6IG51bWJlciwgdzogbnVtYmVyLCBoOiBudW1iZXIsIG91dDogVWludDhDbGFtcGVkQXJyYXkpOiB2b2lkIHtcbiAgY29uc3QgaXNEeHQxID0gZm9ybWF0ID09PSBEWFQxIHx8IGZvcm1hdCA9PT0gRFhUMUE7XG4gIGNvbnN0IHBhbGV0dGUgPSBuZXcgVWludDhBcnJheSgxNiksIGFscGhhID0gbmV3IFVpbnQ4QXJyYXkoMTYpLCB0YWJsZSA9IG5ldyBVaW50OEFycmF5KDgpO1xuICBsZXQgcCA9IDA7XG4gIGZvciAobGV0IGJ5ID0gMDsgYnkgPCBoOyBieSArPSA0KSB7XG4gICAgZm9yIChsZXQgYnggPSAwOyBieCA8IHc7IGJ4ICs9IDQpIHtcbiAgICAgIGFscGhhLmZpbGwoMjU1KTtcbiAgICAgIGlmIChmb3JtYXQgPT09IERYVDMpIHtcbiAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCA4OyBpKyspIHsgYWxwaGFbaSAqIDJdID0gKHNbcCArIGldISAmIDE1KSAqIDE3OyBhbHBoYVtpICogMiArIDFdID0gKHNbcCArIGldISA+PiA0KSAqIDE3OyB9XG4gICAgICAgIHAgKz0gODtcbiAgICAgIH0gZWxzZSBpZiAoZm9ybWF0ID09PSBEWFQ1KSB7XG4gICAgICAgIGNvbnN0IGEwID0gc1twXSEsIGExID0gc1twICsgMV0hO1xuICAgICAgICB0YWJsZVswXSA9IGEwOyB0YWJsZVsxXSA9IGExO1xuICAgICAgICBpZiAoYTAgPiBhMSkgZm9yIChsZXQgaSA9IDE7IGkgPCA3OyBpKyspIHRhYmxlW2kgKyAxXSA9ICgoNyAtIGkpICogYTAgKyBpICogYTEpIC8gNztcbiAgICAgICAgZWxzZSB7IGZvciAobGV0IGkgPSAxOyBpIDwgNTsgaSsrKSB0YWJsZVtpICsgMV0gPSAoKDUgLSBpKSAqIGEwICsgaSAqIGExKSAvIDU7IHRhYmxlWzZdID0gMDsgdGFibGVbN10gPSAyNTU7IH1cbiAgICAgICAgZm9yIChsZXQgaGFsZjggPSAwOyBoYWxmOCA8IDI7IGhhbGY4KyspIHtcbiAgICAgICAgICBsZXQgYml0cyA9IHNbcCArIDIgKyBoYWxmOCAqIDNdISB8IChzW3AgKyAzICsgaGFsZjggKiAzXSEgPDwgOCkgfCAoc1twICsgNCArIGhhbGY4ICogM10hIDw8IDE2KTtcbiAgICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDg7IGkrKykgeyBhbHBoYVtoYWxmOCAqIDggKyBpXSA9IHRhYmxlW2JpdHMgJiA3XSE7IGJpdHMgPj49IDM7IH1cbiAgICAgICAgfVxuICAgICAgICBwICs9IDg7XG4gICAgICB9XG4gICAgICBjb25zdCBjMCA9IHNbcF0hIHwgKHNbcCArIDFdISA8PCA4KSwgYzEgPSBzW3AgKyAyXSEgfCAoc1twICsgM10hIDw8IDgpO1xuICAgICAgZm9yIChsZXQgayA9IDA7IGsgPCAyOyBrKyspIHtcbiAgICAgICAgY29uc3QgYyA9IGsgPyBjMSA6IGMwLCByNSA9IGMgPj4gMTEsIGc2ID0gKGMgPj4gNSkgJiA2MywgYjUgPSBjICYgMzE7XG4gICAgICAgIHBhbGV0dGVbayAqIDRdID0gKHI1IDw8IDMpIHwgKHI1ID4+IDIpOyBwYWxldHRlW2sgKiA0ICsgMV0gPSAoZzYgPDwgMikgfCAoZzYgPj4gNCk7IHBhbGV0dGVbayAqIDQgKyAyXSA9IChiNSA8PCAzKSB8IChiNSA+PiAyKTsgcGFsZXR0ZVtrICogNCArIDNdID0gMjU1O1xuICAgICAgfVxuICAgICAgY29uc3QgZm91ciA9ICFpc0R4dDEgfHwgYzAgPiBjMTtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7XG4gICAgICAgIGNvbnN0IGEgPSBwYWxldHRlW2tdISwgYiA9IHBhbGV0dGVbNCArIGtdITtcbiAgICAgICAgcGFsZXR0ZVs4ICsga10gPSBmb3VyID8gKDIgKiBhICsgYikgLyAzIDogKGEgKyBiKSAvIDI7XG4gICAgICAgIHBhbGV0dGVbMTIgKyBrXSA9IGZvdXIgPyAoYSArIDIgKiBiKSAvIDMgOiAwO1xuICAgICAgfVxuICAgICAgcGFsZXR0ZVsxMV0gPSAyNTU7IHBhbGV0dGVbMTVdID0gZm91ciA/IDI1NSA6IDA7XG4gICAgICBmb3IgKGxldCB5ID0gMDsgeSA8IDQ7IHkrKykge1xuICAgICAgICBjb25zdCByb3cgPSBzW3AgKyA0ICsgeV0hO1xuICAgICAgICBpZiAoYnkgKyB5ID49IGgpIGNvbnRpbnVlO1xuICAgICAgICBmb3IgKGxldCB4ID0gMDsgeCA8IDQgJiYgYnggKyB4IDwgdzsgeCsrKSB7XG4gICAgICAgICAgY29uc3QgcSA9ICgocm93ID4+ICh4ICogMikpICYgMykgKiA0LCBvID0gKChieSArIHkpICogdyArIGJ4ICsgeCkgKiA0O1xuICAgICAgICAgIG91dFtvXSA9IHBhbGV0dGVbcV0hOyBvdXRbbyArIDFdID0gcGFsZXR0ZVtxICsgMV0hOyBvdXRbbyArIDJdID0gcGFsZXR0ZVtxICsgMl0hO1xuICAgICAgICAgIG91dFtvICsgM10gPSBpc0R4dDEgPyBwYWxldHRlW3EgKyAzXSEgOiBhbHBoYVt5ICogNCArIHhdITtcbiAgICAgICAgfVxuICAgICAgfVxuICAgICAgcCArPSA4O1xuICAgIH1cbiAgfVxufVxuIiwgIi8qKiBEXHUwMEU5Y29tcHJlc3Npb24gZGVzIHBpc3RlcyBkJ2FuaW1hdGlvbiAobXN0dWRpb2FuaW1fdCkuIFRyYW5zY3JpcHRpb24gZGUgYm9uZV9zZXR1cC5jcHAuICovXG5pbXBvcnQgdHlwZSB7IEFuaW1EZXNjLCBCb25lLCBNZGxGaWxlIH0gZnJvbSAnLi4vY29yZS9tZGwudHMnO1xuaW1wb3J0IHsgZXVsZXJUb1F1YXQsIHF1YXRBbGlnbiwgcXVhdEJsZW5kLCBxdWF0Tm9ybWFsaXplIH0gZnJvbSAnLi4vY29yZS9tYXRoLnRzJztcbmltcG9ydCB7IGhhbGYgfSBmcm9tICcuLi9jb3JlL3Z0Zi50cyc7XG5cbmNvbnN0IFJBV1BPUyA9IDB4MDEsIFJBV1JPVCA9IDB4MDIsIEFOSU1QT1MgPSAweDA0LCBBTklNUk9UID0gMHgwOCwgREVMVEEgPSAweDEwLCBSQVdST1QyID0gMHgyMDtcbmNvbnN0IEJPTkVfRklYRURfQUxJR05NRU5UID0gMHgwMDEwMDAwMDtcblxuZXhwb3J0IGludGVyZmFjZSBCb25lVHJhY2sgeyBib25lOiBudW1iZXI7IHBvczogRmxvYXQ2NEFycmF5OyBxdWF0OiBGbG9hdDY0QXJyYXk7IH1cblxuLyoqIExvY2FsaXNlIGxlcyBkb25uXHUwMEU5ZXMgZCd1bmUgaW1hZ2UgKGdlc3Rpb24gZGVzIHNlY3Rpb25zIGV0IGR1IGZpY2hpZXIgLmFuaSkuICovXG5mdW5jdGlvbiBsb2NhdGUobWRsOiBNZGxGaWxlLCBhbmk6IFVpbnQ4QXJyYXkgfCBudWxsLCBhbmltOiBBbmltRGVzYywgZnJhbWU6IG51bWJlcik6IHsgdmlldzogRGF0YVZpZXc7IG9mZnNldDogbnVtYmVyOyBmcmFtZTogbnVtYmVyIH0gfCBudWxsIHtcbiAgaWYgKGFuaW0uZGlzYWJsZWQpIHJldHVybiBudWxsO1xuICBsZXQgYmxvY2sgPSBhbmltLmFuaW1CbG9jaywgaW5kZXggPSBhbmltLmFuaW1JbmRleCwgbG9jYWwgPSBmcmFtZTtcbiAgY29uc3QgciA9IG1kbC5yZWFkZXI7XG4gIGlmIChhbmltLnNlY3Rpb25GcmFtZXMgPiAwKSB7XG4gICAgbGV0IHNlY3Rpb246IG51bWJlcjtcbiAgICBpZiAoYW5pbS5udW1GcmFtZXMgPiBhbmltLnNlY3Rpb25GcmFtZXMgJiYgZnJhbWUgPT09IGFuaW0ubnVtRnJhbWVzIC0gMSkge1xuICAgICAgbG9jYWwgPSAwO1xuICAgICAgc2VjdGlvbiA9IE1hdGguZmxvb3IoYW5pbS5udW1GcmFtZXMgLyBhbmltLnNlY3Rpb25GcmFtZXMpICsgMTtcbiAgICB9IGVsc2Uge1xuICAgICAgc2VjdGlvbiA9IE1hdGguZmxvb3IoZnJhbWUgLyBhbmltLnNlY3Rpb25GcmFtZXMpO1xuICAgICAgbG9jYWwgPSBmcmFtZSAtIHNlY3Rpb24gKiBhbmltLnNlY3Rpb25GcmFtZXM7XG4gICAgfVxuICAgIGNvbnN0IG8gPSBhbmltLm9mZnNldCArIGFuaW0uc2VjdGlvbkluZGV4ICsgc2VjdGlvbiAqIDg7XG4gICAgYmxvY2sgPSByLmkzMihvKTsgaW5kZXggPSByLmkzMihvICsgNCk7XG4gIH1cbiAgaWYgKGJsb2NrID09PSAtMSkgcmV0dXJuIG51bGw7XG4gIGlmIChibG9jayA9PT0gMCkgcmV0dXJuIHsgdmlldzogci52aWV3LCBvZmZzZXQ6IGFuaW0ub2Zmc2V0ICsgaW5kZXgsIGZyYW1lOiBsb2NhbCB9O1xuICBjb25zdCBiID0gbWRsLmFuaW1CbG9ja3NbYmxvY2tdO1xuICBpZiAoIWFuaSB8fCAhYikgcmV0dXJuIG51bGw7XG4gIHJldHVybiB7IHZpZXc6IG5ldyBEYXRhVmlldyhhbmkuYnVmZmVyLCBhbmkuYnl0ZU9mZnNldCwgYW5pLmJ5dGVMZW5ndGgpLCBvZmZzZXQ6IGIuc3RhcnQgKyBpbmRleCwgZnJhbWU6IGxvY2FsIH07XG59XG5cbmNvbnN0IHBhaXIgPSBuZXcgRmxvYXQ2NEFycmF5KDIpO1xuXG4vKiogRXh0cmFpdCBsYSB2YWxldXIgZGUgbCdpbWFnZSBldCBjZWxsZSBkZSBsYSBzdWl2YW50ZSBkJ3VuIGZsdXggY29tcHJlc3NcdTAwRTkgcGFyIHBsYWdlcy4gKi9cbmZ1bmN0aW9uIGV4dHJhY3QodjogRGF0YVZpZXcsIHN0YXJ0OiBudW1iZXIsIGZyYW1lOiBudW1iZXIsIHNjYWxlOiBudW1iZXIpOiB2b2lkIHtcbiAgbGV0IHAgPSBzdGFydCwgayA9IGZyYW1lO1xuICBmb3IgKDs7KSB7XG4gICAgY29uc3QgdG90YWwgPSB2LmdldFVpbnQ4KHAgKyAxKTtcbiAgICBpZiAodG90YWwgPT09IDApIHsgcGFpclswXSA9IHBhaXJbMV0gPSAwOyByZXR1cm47IH1cbiAgICBpZiAodG90YWwgPiBrKSBicmVhaztcbiAgICBrIC09IHRvdGFsO1xuICAgIHAgKz0gKHYuZ2V0VWludDgocCkgKyAxKSAqIDI7XG4gIH1cbiAgY29uc3QgdmFsaWQgPSB2LmdldFVpbnQ4KHApLCB0b3RhbCA9IHYuZ2V0VWludDgocCArIDEpO1xuICBjb25zdCB2YWx1ZSA9IChpOiBudW1iZXIpOiBudW1iZXIgPT4geyBjb25zdCBvID0gcCArIGkgKiAyOyByZXR1cm4gbyArIDIgPD0gdi5ieXRlTGVuZ3RoID8gdi5nZXRJbnQxNihvLCB0cnVlKSAqIHNjYWxlIDogMDsgfTtcbiAgY29uc3QgZmlyc3QgPSB2YWx1ZSh2YWxpZCA+IGsgPyBrICsgMSA6IHZhbGlkKTtcbiAgcGFpclswXSA9IGZpcnN0O1xuICBwYWlyWzFdID0gdmFsaWQgPiBrICsgMSA/IHZhbHVlKGsgKyAyKSA6IHRvdGFsID4gayArIDEgfHwgKHZhbGlkID09PSAxICYmIHRvdGFsID09PSAxKSA/IGZpcnN0IDogdmFsdWUodmFsaWQgKyAyKTtcbn1cblxuY29uc3QgcTEgPSBuZXcgRmxvYXQ2NEFycmF5KDQpLCBxMiA9IG5ldyBGbG9hdDY0QXJyYXkoNCksIGExID0gbmV3IEZsb2F0NjRBcnJheSgzKSwgYTIgPSBuZXcgRmxvYXQ2NEFycmF5KDMpO1xuY29uc3QgdHJhY2tQb3MgPSBuZXcgRmxvYXQ2NEFycmF5KDMpLCB0cmFja1F1YXQgPSBuZXcgRmxvYXQ2NEFycmF5KDQpO1xuXG4vKipcbiAqIFBhcmNvdXJ0IGNoYXF1ZSBvcyBhbmltXHUwMEU5IFx1MDBFMCBsJ2luc3RhbnQgZGVtYW5kXHUwMEU5LiBMZXMgdGFibGVhdXggdHJhbnNtaXMgc29udCByXHUwMEU5dXRpbGlzXHUwMEU5cyA6IGNvcGllei1sZXMuXG4gKiBSZW52b2llIGZhbHNlIHNpIGxlcyBkb25uXHUwMEU5ZXMgZGUgbCdhbmltYXRpb24gbmUgc29udCBwYXMgZGlzcG9uaWJsZXMuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBmb3JFYWNoVHJhY2sobWRsOiBNZGxGaWxlLCBhbmk6IFVpbnQ4QXJyYXkgfCBudWxsLCBhbmltOiBBbmltRGVzYywgY3ljbGU6IG51bWJlciwgdmlzaXQ6IChib25lOiBudW1iZXIsIHBvczogRmxvYXQ2NEFycmF5LCBxdWF0OiBGbG9hdDY0QXJyYXkpID0+IHZvaWQpOiBib29sZWFuIHtcbiAgY29uc3QgZXhhY3QgPSBNYXRoLm1heCgwLCBNYXRoLm1pbigxLCBjeWNsZSkpICogKGFuaW0ubnVtRnJhbWVzIC0gMSk7XG4gIGNvbnN0IHdob2xlID0gTWF0aC5mbG9vcihleGFjdCksIHMgPSBleGFjdCAtIHdob2xlO1xuICBjb25zdCBhdCA9IGxvY2F0ZShtZGwsIGFuaSwgYW5pbSwgd2hvbGUpO1xuICBpZiAoIWF0KSByZXR1cm4gZmFsc2U7XG4gIGNvbnN0IHsgdmlldzogdiwgZnJhbWUgfSA9IGF0O1xuICBsZXQgbyA9IGF0Lm9mZnNldDtcbiAgZm9yIChsZXQgZ3VhcmQgPSAwOyBndWFyZCA8IDUxMjsgZ3VhcmQrKykge1xuICAgIGlmIChvIDwgMCB8fCBvICsgNCA+IHYuYnl0ZUxlbmd0aCkgcmV0dXJuIGZhbHNlO1xuICAgIGNvbnN0IGluZGV4ID0gdi5nZXRVaW50OChvKSwgZmxhZ3MgPSB2LmdldFVpbnQ4KG8gKyAxKSwgbmV4dCA9IHYuZ2V0SW50MTYobyArIDIsIHRydWUpO1xuICAgIGNvbnN0IGJvbmUgPSBtZGwuYm9uZXNbaW5kZXhdO1xuICAgIGlmIChpbmRleCA9PT0gMjU1IHx8ICFib25lKSBicmVhaztcbiAgICBkZWNvZGVSb3RhdGlvbih2LCBvICsgNCwgZmxhZ3MsIGJvbmUsIGZyYW1lLCBzKTtcbiAgICBkZWNvZGVQb3NpdGlvbih2LCBvICsgNCwgZmxhZ3MsIGJvbmUsIGZyYW1lLCBzKTtcbiAgICB2aXNpdChpbmRleCwgdHJhY2tQb3MsIHRyYWNrUXVhdCk7XG4gICAgaWYgKG5leHQgPT09IDApIGJyZWFrO1xuICAgIG8gKz0gbmV4dDtcbiAgfVxuICByZXR1cm4gdHJ1ZTtcbn1cblxuZnVuY3Rpb24gZGVjb2RlUm90YXRpb24odjogRGF0YVZpZXcsIGRhdGE6IG51bWJlciwgZmxhZ3M6IG51bWJlciwgYm9uZTogQm9uZSwgZnJhbWU6IG51bWJlciwgczogbnVtYmVyKTogdm9pZCB7XG4gIGNvbnN0IHEgPSB0cmFja1F1YXQ7XG4gIGlmIChmbGFncyAmIFJBV1JPVCkge1xuICAgIGNvbnN0IHogPSB2LmdldFVpbnQxNihkYXRhICsgNCwgdHJ1ZSk7XG4gICAgcVswXSA9ICh2LmdldFVpbnQxNihkYXRhLCB0cnVlKSAtIDMyNzY4KSAvIDMyNzY4O1xuICAgIHFbMV0gPSAodi5nZXRVaW50MTYoZGF0YSArIDIsIHRydWUpIC0gMzI3NjgpIC8gMzI3Njg7XG4gICAgcVsyXSA9ICgoeiAmIDB4N2ZmZikgLSAxNjM4NCkgLyAxNjM4NDtcbiAgICBxWzNdID0gTWF0aC5zcXJ0KE1hdGgubWF4KDAsIDEgLSBxWzBdICoqIDIgLSBxWzFdICoqIDIgLSBxWzJdICoqIDIpKSAqICh6ICYgMHg4MDAwID8gLTEgOiAxKTtcbiAgICBxdWF0Tm9ybWFsaXplKHEsIDApO1xuICAgIHJldHVybjtcbiAgfVxuICBpZiAoZmxhZ3MgJiBSQVdST1QyKSB7XG4gICAgY29uc3QgbG8gPSB2LmdldFVpbnQzMihkYXRhLCB0cnVlKSwgaGkgPSB2LmdldFVpbnQzMihkYXRhICsgNCwgdHJ1ZSk7XG4gICAgY29uc3QgdW5wYWNrID0gKHg6IG51bWJlcik6IG51bWJlciA9PiAoeCAtIDEwNDg1NzYpIC8gMTA0ODU3Ni41O1xuICAgIHFbMF0gPSB1bnBhY2sobG8gJiAweDFmZmZmZik7XG4gICAgcVsxXSA9IHVucGFjaygoKGxvID4+PiAyMSkgfCAoaGkgPDwgMTEpKSAmIDB4MWZmZmZmKTtcbiAgICBxWzJdID0gdW5wYWNrKChoaSA+Pj4gMTApICYgMHgxZmZmZmYpO1xuICAgIHFbM10gPSBNYXRoLnNxcnQoTWF0aC5tYXgoMCwgMSAtIHFbMF0gKiogMiAtIHFbMV0gKiogMiAtIHFbMl0gKiogMikpICogKGhpID4+PiAzMSA/IC0xIDogMSk7XG4gICAgcXVhdE5vcm1hbGl6ZShxLCAwKTtcbiAgICByZXR1cm47XG4gIH1cbiAgaWYgKCEoZmxhZ3MgJiBBTklNUk9UKSkge1xuICAgIGlmIChmbGFncyAmIERFTFRBKSB7IHFbMF0gPSBxWzFdID0gcVsyXSA9IDA7IHFbM10gPSAxOyB9IGVsc2UgcS5zZXQoYm9uZS5xdWF0KTtcbiAgICByZXR1cm47XG4gIH1cbiAgZm9yIChsZXQgaSA9IDA7IGkgPCAzOyBpKyspIHtcbiAgICBjb25zdCByZWwgPSB2LmdldEludDE2KGRhdGEgKyBpICogMiwgdHJ1ZSk7XG4gICAgaWYgKHJlbCA+IDApIGV4dHJhY3QodiwgZGF0YSArIHJlbCwgZnJhbWUsIGJvbmUucm90U2NhbGVbaV0hKTsgZWxzZSBwYWlyLmZpbGwoMCk7XG4gICAgY29uc3QgYmFzZSA9IGZsYWdzICYgREVMVEEgPyAwIDogYm9uZS5yb3RbaV0hO1xuICAgIGExW2ldID0gcGFpclswXSEgKyBiYXNlOyBhMltpXSA9IHBhaXJbMV0hICsgYmFzZTtcbiAgfVxuICBldWxlclRvUXVhdChhMVswXSEsIGExWzFdISwgYTFbMl0hLCBxMSwgMCk7XG4gIGlmIChzID4gMC4wMDEgJiYgKGExWzBdICE9PSBhMlswXSB8fCBhMVsxXSAhPT0gYTJbMV0gfHwgYTFbMl0gIT09IGEyWzJdKSkge1xuICAgIGV1bGVyVG9RdWF0KGEyWzBdISwgYTJbMV0hLCBhMlsyXSEsIHEyLCAwKTtcbiAgICBxdWF0QmxlbmQocTEsIDAsIHEyLCAwLCBzLCBxLCAwKTtcbiAgfSBlbHNlIHEuc2V0KHExKTtcbiAgaWYgKCEoZmxhZ3MgJiBERUxUQSkgJiYgYm9uZS5mbGFncyAmIEJPTkVfRklYRURfQUxJR05NRU5UKSBxdWF0QWxpZ24oYm9uZS5hbGlnbm1lbnQsIDAsIHEsIDApO1xufVxuXG5mdW5jdGlvbiBkZWNvZGVQb3NpdGlvbih2OiBEYXRhVmlldywgZGF0YTogbnVtYmVyLCBmbGFnczogbnVtYmVyLCBib25lOiBCb25lLCBmcmFtZTogbnVtYmVyLCBzOiBudW1iZXIpOiB2b2lkIHtcbiAgY29uc3QgcCA9IHRyYWNrUG9zO1xuICBpZiAoZmxhZ3MgJiBSQVdQT1MpIHtcbiAgICBjb25zdCBvID0gZGF0YSArIChmbGFncyAmIFJBV1JPVCA/IDYgOiAwKSArIChmbGFncyAmIFJBV1JPVDIgPyA4IDogMCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAzOyBpKyspIHBbaV0gPSBoYWxmKHYuZ2V0VWludDE2KG8gKyBpICogMiwgdHJ1ZSkpO1xuICAgIHJldHVybjtcbiAgfVxuICBpZiAoIShmbGFncyAmIEFOSU1QT1MpKSB7XG4gICAgaWYgKGZsYWdzICYgREVMVEEpIHAuZmlsbCgwKTsgZWxzZSBwLnNldChib25lLnBvcyk7XG4gICAgcmV0dXJuO1xuICB9XG4gIGNvbnN0IG8gPSBkYXRhICsgKGZsYWdzICYgQU5JTVJPVCA/IDYgOiAwKTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCAzOyBpKyspIHtcbiAgICBjb25zdCByZWwgPSB2LmdldEludDE2KG8gKyBpICogMiwgdHJ1ZSk7XG4gICAgaWYgKHJlbCA+IDApIGV4dHJhY3QodiwgbyArIHJlbCwgZnJhbWUsIGJvbmUucG9zU2NhbGVbaV0hKTsgZWxzZSBwYWlyLmZpbGwoMCk7XG4gICAgcFtpXSA9IHBhaXJbMF0hICogKDEgLSBzKSArIHBhaXJbMV0hICogcyArIChmbGFncyAmIERFTFRBID8gMCA6IGJvbmUucG9zW2ldISk7XG4gIH1cbn1cbiIsICIvKiogQ2FsY3VsIGRlIGxhIHBvc2UgZHUgc3F1ZWxldHRlIDogbVx1MDBFOWxhbmdlIGRlcyBhbmltYXRpb25zLCBjYWxxdWVzIGV0IG9zIHByb2NcdTAwRTlkdXJhdXguICovXG5pbXBvcnQgdHlwZSB7IE1kbEZpbGUgfSBmcm9tICcuLi9jb3JlL21kbC50cyc7XG5pbXBvcnQgeyBjb25jYXQsIGludmVydFJpZ2lkLCBtYXRUb1F1YXQsIHF1YXRBbGlnbiwgcXVhdEJsZW5kLCBxdWF0TXVsLCBxdWF0Tm9ybWFsaXplLCBxdWF0UG9zVG9NYXQsIHF1YXRTY2FsZSwgcXVhdFNsZXJwIH0gZnJvbSAnLi4vY29yZS9tYXRoLnRzJztcbmltcG9ydCB7IGZvckVhY2hUcmFjayB9IGZyb20gJy4vZGVjb2Rlci50cyc7XG5pbXBvcnQgeyBTRVFfQ1lDTEVQT1NFLCBTRVFfQVVUT1BMQVksIFNFUV9ERUxUQSwgU0VRX0xPQ0FMLCBTRVFfTE9PUElORywgU0VRX1BPU1QsIFNFUV9SRUFMVElNRSwgc2VxdWVuY2VBbmltcywgdHlwZSBWaXJ0dWFsTW9kZWwsIHR5cGUgVmlydHVhbFNlcXVlbmNlIH0gZnJvbSAnLi92aXJ0dWFsTW9kZWwudHMnO1xuXG5jb25zdCBBTF9TUExJTkUgPSAweDQwLCBBTF9YRkFERSA9IDB4ODAsIEFMX05PQkxFTkQgPSAweDIwMCwgQUxfTE9DQUwgPSAweDEwMDAsIEFMX1BPU0UgPSAweDQwMDA7XG5jb25zdCBQUk9DX0FYSVNJTlRFUlAgPSAxLCBQUk9DX1FVQVRJTlRFUlAgPSAyO1xuXG5jbGFzcyBQb3NlIHtcbiAgcmVhZG9ubHkgcG9zOiBGbG9hdDY0QXJyYXk7IHJlYWRvbmx5IHF1YXQ6IEZsb2F0NjRBcnJheTtcbiAgY29uc3RydWN0b3IobjogbnVtYmVyKSB7IHRoaXMucG9zID0gbmV3IEZsb2F0NjRBcnJheShuICogMyk7IHRoaXMucXVhdCA9IG5ldyBGbG9hdDY0QXJyYXkobiAqIDQpOyB9XG59XG5cbmV4cG9ydCBjbGFzcyBQb3NlRXZhbHVhdG9yIHtcbiAgLyoqIE1hdHJpY2VzIDN4NCBvcyBcdTIxOTIgbW9kXHUwMEU4bGUsIHVuZSBwYXIgb3MuICovXG4gIHJlYWRvbmx5IGJvbmVUb01vZGVsOiBGbG9hdDY0QXJyYXk7XG4gIC8qKiBWYWxldXJzIGRlcyBwYXJhbVx1MDBFOHRyZXMgZGUgcG9zZSwgZGFucyBsZXVycyB1bml0XHUwMEU5cyBkJ29yaWdpbmUgKGRlZ3JcdTAwRTlzLCB2aXRlc3NlXHUyMDI2KS4gKi9cbiAgcmVhZG9ubHkgcG9zZVZhbHVlczogRmxvYXQ2NEFycmF5O1xuICBwcml2YXRlIHJlYWRvbmx5IGNvdW50OiBudW1iZXI7XG5cbiAgY29uc3RydWN0b3IocmVhZG9ubHkgbW9kZWw6IFZpcnR1YWxNb2RlbCkge1xuICAgIHRoaXMuY291bnQgPSBtb2RlbC5ib25lcy5sZW5ndGg7XG4gICAgdGhpcy5ib25lVG9Nb2RlbCA9IG5ldyBGbG9hdDY0QXJyYXkodGhpcy5jb3VudCAqIDEyKTtcbiAgICB0aGlzLnBvc2VWYWx1ZXMgPSBGbG9hdDY0QXJyYXkuZnJvbShtb2RlbC5wb3NlUGFyYW1ldGVycywgKHApID0+ICgvXm1vdmVfeCQvaS50ZXN0KHAubmFtZSkgPyBwLmVuZCA6IHAuc3RhcnQgPD0gMCAmJiBwLmVuZCA+PSAwID8gMCA6IHAuc3RhcnQpKTtcbiAgICB0aGlzLmV2YWx1YXRlKG51bGwsIDAsIDApO1xuICB9XG5cbiAgLyoqIER1clx1MDBFOWUgZCd1bmUgc1x1MDBFOXF1ZW5jZSBlbiBzZWNvbmRlcywgcG9uZFx1MDBFOXJcdTAwRTllIHBhciBsZSBtXHUwMEU5bGFuZ2UgY291cmFudC4gKi9cbiAgdGltaW5nKHNlcTogVmlydHVhbFNlcXVlbmNlKTogeyBmcmFtZXM6IG51bWJlcjsgZnBzOiBudW1iZXI7IGR1cmF0aW9uOiBudW1iZXIgfSB7XG4gICAgY29uc3QgYW5pbXMgPSBzZXF1ZW5jZUFuaW1zKHNlcSk7XG4gICAgaWYgKCFhbmltcy5sZW5ndGgpIHJldHVybiB7IGZyYW1lczogMSwgZnBzOiAzMCwgZHVyYXRpb246IDAgfTtcbiAgICBsZXQgY3BzID0gMCwgZnJhbWVzID0gMCwgZnBzID0gMDtcbiAgICBmb3IgKGNvbnN0IFtpbmRleCwgd10gb2YgdGhpcy5ibGVuZFdlaWdodHMoc2VxKSkge1xuICAgICAgY29uc3QgYSA9IHNlcS5ncm91cC5zb3VyY2UubWRsLmFuaW1hdGlvbnNbaW5kZXhdO1xuICAgICAgaWYgKCFhKSBjb250aW51ZTtcbiAgICAgIGlmIChhLm51bUZyYW1lcyA+IDEpIGNwcyArPSAodyAqIGEuZnBzKSAvIChhLm51bUZyYW1lcyAtIDEpO1xuICAgICAgaWYgKGEubnVtRnJhbWVzID4gZnJhbWVzKSB7IGZyYW1lcyA9IGEubnVtRnJhbWVzOyBmcHMgPSBhLmZwczsgfVxuICAgIH1cbiAgICByZXR1cm4geyBmcmFtZXM6IE1hdGgubWF4KDEsIGZyYW1lcyksIGZwczogZnBzIHx8IDMwLCBkdXJhdGlvbjogY3BzID4gMCA/IDEgLyBjcHMgOiAwIH07XG4gIH1cblxuICBwcml2YXRlIGF1dG9wbGF5Q2FjaGU6IFZpcnR1YWxTZXF1ZW5jZVtdIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgZ2V0IGF1dG9wbGF5KCk6IFZpcnR1YWxTZXF1ZW5jZVtdIHsgcmV0dXJuICh0aGlzLmF1dG9wbGF5Q2FjaGUgPz89IHRoaXMubW9kZWwuc2VxdWVuY2VzLmZpbHRlcigoeCkgPT4geC5kZXNjLmZsYWdzICYgU0VRX0FVVE9QTEFZKSk7IH1cblxuICAvKiogQ2FsY3VsZSBgYm9uZVRvTW9kZWxgLiBVbmUgc1x1MDBFOXF1ZW5jZSBudWxsZSBkb25uZSBsYSBwb3NlIGRlIHJcdTAwRTlmXHUwMEU5cmVuY2UuICovXG4gIGV2YWx1YXRlKHNlcTogVmlydHVhbFNlcXVlbmNlIHwgbnVsbCwgY3ljbGU6IG51bWJlciwgdGltZTogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcG9zZSA9IHRoaXMuYmluZFBvc2UoKTtcbiAgICBpZiAoc2VxKSB7XG4gICAgICB0aGlzLmFjY3VtdWxhdGUocG9zZSwgc2VxLCBjeWNsZSwgMSwgdGltZSwgMCk7XG4gICAgICAvLyBDYWxjQXV0b3BsYXlTZXF1ZW5jZXMgOiBjb3VjaGVzIHRvdWpvdXJzIGFjdGl2ZXMuIEJlYXVjb3VwIGRlIHBlcnNvbm5hZ2VzIGFqb3V0XHUwMEU5cyBzJ2VuIHNlcnZlbnQgKFx1MDBBQiBwcm9wb3J0aW9ucyBcdTAwQkIpIHBvdXIgYWRhcHRlciBsZSBzcXVlbGV0dGUgZHUgamV1LlxuICAgICAgZm9yIChjb25zdCBhdXRvIG9mIHRoaXMuYXV0b3BsYXkpIHtcbiAgICAgICAgaWYgKGF1dG8gPT09IHNlcSkgY29udGludWU7XG4gICAgICAgIGNvbnN0IHsgZHVyYXRpb24gfSA9IHRoaXMudGltaW5nKGF1dG8pO1xuICAgICAgICB0aGlzLmFjY3VtdWxhdGUocG9zZSwgYXV0bywgZHVyYXRpb24gPiAwID8gKHRpbWUgLyBkdXJhdGlvbikgJSAxIDogMCwgMSwgdGltZSwgMCk7XG4gICAgICB9XG4gICAgfVxuICAgIHRoaXMudG9Nb2RlbFNwYWNlKHBvc2UpO1xuICB9XG5cbiAgcHJpdmF0ZSBiaW5kUG9zZSgpOiBQb3NlIHtcbiAgICBjb25zdCBwID0gbmV3IFBvc2UodGhpcy5jb3VudCk7XG4gICAgZm9yIChjb25zdCBiIG9mIHRoaXMubW9kZWwuYm9uZXMpIHsgcC5wb3Muc2V0KGIucG9zLCBiLmluZGV4ICogMyk7IHAucXVhdC5zZXQoYi5xdWF0LCBiLmluZGV4ICogNCk7IH1cbiAgICByZXR1cm4gcDtcbiAgfVxuXG4gIHByaXZhdGUgbG9jYWxQYXJhbWV0ZXIoc2VxOiBWaXJ0dWFsU2VxdWVuY2UsIGF4aXM6IDAgfCAxKTogW2luZGV4OiBudW1iZXIsIGJsZW5kOiBudW1iZXJdIHtcbiAgICBjb25zdCBkID0gc2VxLmRlc2MsIHNpemUgPSBkLmdyb3VwU2l6ZVtheGlzXSwgZ2xvYmFsID0gc2VxLmdyb3VwLnBvc2VNYXBbZC5wYXJhbUluZGV4W2F4aXNdXTtcbiAgICBpZiAoc2l6ZSA8PSAxIHx8IGdsb2JhbCA9PT0gdW5kZWZpbmVkKSByZXR1cm4gWzAsIDBdO1xuICAgIGNvbnN0IHAgPSB0aGlzLm1vZGVsLnBvc2VQYXJhbWV0ZXJzW2dsb2JhbF0hO1xuICAgIGxldCB2YWx1ZSA9IHRoaXMucG9zZVZhbHVlc1tnbG9iYWxdITtcbiAgICBpZiAocC5sb29wKSB7XG4gICAgICBjb25zdCB3cmFwID0gKHAuc3RhcnQgKyBwLmVuZCkgLyAyICsgcC5sb29wIC8gMiwgc2hpZnQgPSBwLmxvb3AgLSB3cmFwO1xuICAgICAgdmFsdWUgLT0gcC5sb29wICogTWF0aC5mbG9vcigodmFsdWUgKyBzaGlmdCkgLyBwLmxvb3ApO1xuICAgIH1cbiAgICBpZiAoZC5wb3NlS2V5cykge1xuICAgICAgY29uc3Qga2V5ID0gKGk6IG51bWJlcik6IG51bWJlciA9PiBkLnBvc2VLZXlzIVtheGlzICogZC5ncm91cFNpemVbMF0gKyBpXSA/PyAwO1xuICAgICAgLy8gTGVzIGNsXHUwMEU5cyBwZXV2ZW50IFx1MDBFQXRyZSBjcm9pc3NhbnRlcyBvdSBkXHUwMEU5Y3JvaXNzYW50ZXMuXG4gICAgICBsZXQgaSA9IDA7XG4gICAgICBjb25zdCByaXNpbmcgPSBrZXkoc2l6ZSAtIDEpID49IGtleSgwKTtcbiAgICAgIHdoaWxlIChpIDwgc2l6ZSAtIDIgJiYgKHJpc2luZyA/IHZhbHVlID4ga2V5KGkgKyAxKSA6IHZhbHVlIDwga2V5KGkgKyAxKSkpIGkrKztcbiAgICAgIGNvbnN0IHNwYW4gPSBrZXkoaSArIDEpIC0ga2V5KGkpO1xuICAgICAgcmV0dXJuIFtpLCBzcGFuID8gTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgKHZhbHVlIC0ga2V5KGkpKSAvIHNwYW4pKSA6IDBdO1xuICAgIH1cbiAgICBjb25zdCBzcGFuID0gZC5wYXJhbUVuZFtheGlzXSAtIGQucGFyYW1TdGFydFtheGlzXTtcbiAgICBjb25zdCBzID0gKHNwYW4gPyBNYXRoLm1heCgwLCBNYXRoLm1pbigxLCAodmFsdWUgLSBkLnBhcmFtU3RhcnRbYXhpc10pIC8gc3BhbikpIDogMCkgKiAoc2l6ZSAtIDEpO1xuICAgIGNvbnN0IGkgPSBNYXRoLm1pbihzaXplIC0gMiwgTWF0aC5mbG9vcihzKSk7XG4gICAgcmV0dXJuIFtpLCBzIC0gaV07XG4gIH1cblxuICAvKiogQW5pbWF0aW9ucyBcdTAwRTAgbVx1MDBFOWxhbmdlciBldCBsZXVycyBwb2lkcyAoaW50ZXJwb2xhdGlvbiBiaWxpblx1MDBFOWFpcmUgc3VyIGxhIGdyaWxsZSkuICovXG4gIHByaXZhdGUgYmxlbmRXZWlnaHRzKHNlcTogVmlydHVhbFNlcXVlbmNlKTogW2FuaW06IG51bWJlciwgd2VpZ2h0OiBudW1iZXJdW10ge1xuICAgIGNvbnN0IFtpMCwgczBdID0gdGhpcy5sb2NhbFBhcmFtZXRlcihzZXEsIDApLCBbaTEsIHMxXSA9IHRoaXMubG9jYWxQYXJhbWV0ZXIoc2VxLCAxKTtcbiAgICBjb25zdCB7IGdyb3VwU2l6ZTogW3csIGhdLCBibGVuZHMgfSA9IHNlcS5kZXNjO1xuICAgIGNvbnN0IGF0ID0gKHg6IG51bWJlciwgeTogbnVtYmVyKTogbnVtYmVyID0+IGJsZW5kc1tNYXRoLm1pbih5LCBoIC0gMSkgKiB3ICsgTWF0aC5taW4oeCwgdyAtIDEpXSE7XG4gICAgcmV0dXJuIChbW2F0KGkwLCBpMSksICgxIC0gczApICogKDEgLSBzMSldLCBbYXQoaTAgKyAxLCBpMSksIHMwICogKDEgLSBzMSldLCBbYXQoaTAsIGkxICsgMSksICgxIC0gczApICogczFdLCBbYXQoaTAgKyAxLCBpMSArIDEpLCBzMCAqIHMxXV0gYXMgW251bWJlciwgbnVtYmVyXVtdKS5maWx0ZXIoKGUpID0+IGVbMV0gPiAwLjAwMSk7XG4gIH1cblxuICBwcml2YXRlIHNpbmdsZShzZXE6IFZpcnR1YWxTZXF1ZW5jZSwgY3ljbGU6IG51bWJlciwgdGltZTogbnVtYmVyKTogUG9zZSB7XG4gICAgY29uc3QgZiA9IHNlcS5kZXNjLmZsYWdzO1xuICAgIGlmIChmICYgU0VRX1JFQUxUSU1FKSB7IGNvbnN0IHsgZHVyYXRpb24gfSA9IHRoaXMudGltaW5nKHNlcSk7IGN5Y2xlID0gZHVyYXRpb24gPyAodGltZSAvIGR1cmF0aW9uKSAlIDEgOiAwOyB9XG4gICAgZWxzZSBpZiAoZiAmIFNFUV9DWUNMRVBPU0UpIHtcbiAgICAgIGNvbnN0IGcgPSBzZXEuZ3JvdXAucG9zZU1hcFtzZXEuZGVzYy5jeWNsZVBvc2VJbmRleF0sIHAgPSBnID09PSB1bmRlZmluZWQgPyB1bmRlZmluZWQgOiB0aGlzLm1vZGVsLnBvc2VQYXJhbWV0ZXJzW2ddO1xuICAgICAgY3ljbGUgPSBwICYmIHAuZW5kICE9PSBwLnN0YXJ0ID8gKHRoaXMucG9zZVZhbHVlc1tnIV0hIC0gcC5zdGFydCkgLyAocC5lbmQgLSBwLnN0YXJ0KSA6IDA7XG4gICAgfVxuICAgIGlmIChjeWNsZSA8IDAgfHwgY3ljbGUgPiAxKSBjeWNsZSA9IGYgJiBTRVFfTE9PUElORyA/IGN5Y2xlIC0gTWF0aC5mbG9vcihjeWNsZSkgOiBNYXRoLm1heCgwLCBNYXRoLm1pbigxLCBjeWNsZSkpO1xuICAgIGxldCByZXN1bHQ6IFBvc2UgfCBudWxsID0gbnVsbCwgdG90YWwgPSAwO1xuICAgIGZvciAoY29uc3QgW2FuaW0sIHdlaWdodF0gb2YgdGhpcy5ibGVuZFdlaWdodHMoc2VxKSkge1xuICAgICAgY29uc3QgcCA9IHRoaXMuYW5pbWF0aW9uKHNlcSwgYW5pbSwgY3ljbGUpO1xuICAgICAgdG90YWwgKz0gd2VpZ2h0O1xuICAgICAgaWYgKCFyZXN1bHQpIHsgcmVzdWx0ID0gcDsgY29udGludWU7IH1cbiAgICAgIGNvbnN0IHQgPSB3ZWlnaHQgLyB0b3RhbDtcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5jb3VudDsgaSsrKSB7XG4gICAgICAgIHF1YXRCbGVuZChyZXN1bHQucXVhdCwgaSAqIDQsIHAucXVhdCwgaSAqIDQsIHQsIHJlc3VsdC5xdWF0LCBpICogNCk7XG4gICAgICAgIGZvciAobGV0IGsgPSBpICogMzsgayA8IGkgKiAzICsgMzsgaysrKSByZXN1bHQucG9zW2tdID0gcmVzdWx0LnBvc1trXSEgKiAoMSAtIHQpICsgcC5wb3Nba10hICogdDtcbiAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIHJlc3VsdCA/PyB0aGlzLmJpbmRQb3NlKCk7XG4gIH1cblxuICBwcml2YXRlIGFuaW1hdGlvbihzZXE6IFZpcnR1YWxTZXF1ZW5jZSwgaW5kZXg6IG51bWJlciwgY3ljbGU6IG51bWJlcik6IFBvc2Uge1xuICAgIGNvbnN0IHsgZ3JvdXAsIGRlc2MgfSA9IHNlcSwgbWRsID0gZ3JvdXAuc291cmNlLm1kbCwgYW5pbSA9IG1kbC5hbmltYXRpb25zW2luZGV4XTtcbiAgICBjb25zdCBvdXQgPSB0aGlzLmJpbmRQb3NlKCk7XG4gICAgaWYgKCFhbmltKSByZXR1cm4gb3V0O1xuICAgIGNvbnN0IGRlbHRhID0gKGFuaW0uZmxhZ3MgJiBTRVFfREVMVEEpICE9PSAwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5jb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBqID0gZ3JvdXAuZnJvbU1hc3RlcltpXSE7XG4gICAgICBpZiAoaiA8IDAgfHwgIShkZXNjLndlaWdodHNbal0hID4gMCkpIGNvbnRpbnVlO1xuICAgICAgaWYgKGRlbHRhKSB7IG91dC5wb3MuZmlsbCgwLCBpICogMywgaSAqIDMgKyAzKTsgb3V0LnF1YXQuc2V0KFswLCAwLCAwLCAxXSwgaSAqIDQpOyB9XG4gICAgICBlbHNlIHsgb3V0LnBvcy5zZXQobWRsLmJvbmVzW2pdIS5wb3MsIGkgKiAzKTsgb3V0LnF1YXQuc2V0KG1kbC5ib25lc1tqXSEucXVhdCwgaSAqIDQpOyB9XG4gICAgfVxuICAgIGZvckVhY2hUcmFjayhtZGwsIGdyb3VwLnNvdXJjZS5hbmksIGFuaW0sIGN5Y2xlLCAoYm9uZSwgcG9zLCBxdWF0KSA9PiB7XG4gICAgICBjb25zdCBpID0gZ3JvdXAudG9NYXN0ZXJbYm9uZV0hO1xuICAgICAgaWYgKGkgPCAwIHx8ICEoZGVzYy53ZWlnaHRzW2JvbmVdISA+IDApKSByZXR1cm47XG4gICAgICBvdXQucG9zLnNldChwb3MsIGkgKiAzKTtcbiAgICAgIG91dC5xdWF0LnNldChxdWF0LCBpICogNCk7XG4gICAgfSk7XG4gICAgcmV0dXJuIG91dDtcbiAgfVxuXG4gIHByaXZhdGUgYWNjdW11bGF0ZSh0YXJnZXQ6IFBvc2UsIHNlcTogVmlydHVhbFNlcXVlbmNlLCBjeWNsZTogbnVtYmVyLCB3ZWlnaHQ6IG51bWJlciwgdGltZTogbnVtYmVyLCBkZXB0aDogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKGRlcHRoID4gOCB8fCB3ZWlnaHQgPD0gMCkgcmV0dXJuO1xuICAgIGNvbnN0IGxheWVyID0gdGhpcy5zaW5nbGUoc2VxLCBjeWNsZSwgdGltZSk7XG4gICAgaWYgKHNlcS5kZXNjLmZsYWdzICYgU0VRX0xPQ0FMKSB0aGlzLmxheWVycyhsYXllciwgc2VxLCBjeWNsZSwgMSwgdGltZSwgZGVwdGgsIHRydWUpO1xuICAgIHRoaXMuY29tYmluZSh0YXJnZXQsIGxheWVyLCBzZXEsIE1hdGgubWluKDEsIHdlaWdodCkpO1xuICAgIHRoaXMubGF5ZXJzKHRhcmdldCwgc2VxLCBjeWNsZSwgd2VpZ2h0LCB0aW1lLCBkZXB0aCwgZmFsc2UpO1xuICB9XG5cbiAgcHJpdmF0ZSBsYXllcnModGFyZ2V0OiBQb3NlLCBzZXE6IFZpcnR1YWxTZXF1ZW5jZSwgY3ljbGU6IG51bWJlciwgd2VpZ2h0OiBudW1iZXIsIHRpbWU6IG51bWJlciwgZGVwdGg6IG51bWJlciwgbG9jYWw6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBmb3IgKGNvbnN0IGwgb2Ygc2VxLmRlc2MuYXV0b0xheWVycykge1xuICAgICAgaWYgKCgobC5mbGFncyAmIEFMX0xPQ0FMKSAhPT0gMCkgIT09IGxvY2FsKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGluZGV4ID0gc2VxLmdyb3VwLnNlcXVlbmNlTWFwW2wuc2VxdWVuY2VdLCBvdGhlciA9IGluZGV4ID09PSB1bmRlZmluZWQgPyB1bmRlZmluZWQgOiB0aGlzLm1vZGVsLnNlcXVlbmNlc1tpbmRleF07XG4gICAgICBpZiAoIW90aGVyKSBjb250aW51ZTtcbiAgICAgIGxldCBsYXllckN5Y2xlID0gY3ljbGUsIGxheWVyV2VpZ2h0ID0gd2VpZ2h0O1xuICAgICAgaWYgKGwuc3RhcnQgIT09IGwuZW5kKSB7XG4gICAgICAgIGNvbnN0IGJ5UG9zZSA9ICFsb2NhbCAmJiAobC5mbGFncyAmIEFMX1BPU0UpICE9PSAwO1xuICAgICAgICBjb25zdCB4ID0gYnlQb3NlID8gKHRoaXMucG9zZVZhbHVlc1tvdGhlci5ncm91cC5wb3NlTWFwW2wucG9zZV0gPz8gLTFdID8/IDApIDogY3ljbGU7XG4gICAgICAgIGlmICh4IDwgbC5zdGFydCB8fCB4ID49IGwuZW5kKSBjb250aW51ZTtcbiAgICAgICAgbGV0IHMgPSAxO1xuICAgICAgICBpZiAoeCA8IGwucGVhayAmJiBsLnN0YXJ0ICE9PSBsLnBlYWspIHMgPSAoeCAtIGwuc3RhcnQpIC8gKGwucGVhayAtIGwuc3RhcnQpO1xuICAgICAgICBlbHNlIGlmICh4ID4gbC50YWlsICYmIGwuZW5kICE9PSBsLnRhaWwpIHMgPSAobC5lbmQgLSB4KSAvIChsLmVuZCAtIGwudGFpbCk7XG4gICAgICAgIGlmIChsLmZsYWdzICYgQUxfU1BMSU5FKSBzID0gMyAqIHMgKiBzIC0gMiAqIHMgKiBzICogcztcbiAgICAgICAgaWYgKGwuZmxhZ3MgJiBBTF9YRkFERSAmJiB4ID4gbC50YWlsKSBsYXllcldlaWdodCA9IChzICogd2VpZ2h0KSAvICgxIC0gd2VpZ2h0ICsgcyAqIHdlaWdodCk7XG4gICAgICAgIGVsc2UgbGF5ZXJXZWlnaHQgPSBsLmZsYWdzICYgQUxfTk9CTEVORCA/IHMgOiB3ZWlnaHQgKiBzO1xuICAgICAgICBpZiAoIWJ5UG9zZSkgbGF5ZXJDeWNsZSA9IChjeWNsZSAtIGwuc3RhcnQpIC8gKGwuZW5kIC0gbC5zdGFydCk7XG4gICAgICB9XG4gICAgICB0aGlzLmFjY3VtdWxhdGUodGFyZ2V0LCBvdGhlciwgbGF5ZXJDeWNsZSwgbGF5ZXJXZWlnaHQsIHRpbWUsIGRlcHRoICsgMSk7XG4gICAgfVxuICB9XG5cbiAgLyoqIFNsZXJwQm9uZXMgOiBhcHBsaXF1ZSB1bmUgY291Y2hlIChhYnNvbHVlIG91IGFkZGl0aXZlKSBhdmVjIGxlIHBvaWRzIGRlIGNoYXF1ZSBvcy4gKi9cbiAgcHJpdmF0ZSBjb21iaW5lKGE6IFBvc2UsIGI6IFBvc2UsIHNlcTogVmlydHVhbFNlcXVlbmNlLCBzOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB7IGZsYWdzLCB3ZWlnaHRzIH0gPSBzZXEuZGVzYywgeyBmcm9tTWFzdGVyIH0gPSBzZXEuZ3JvdXA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IGogPSBmcm9tTWFzdGVyW2ldISwgdyA9IGogPj0gMCA/IHMgKiB3ZWlnaHRzW2pdISA6IDA7XG4gICAgICBpZiAodyA8PSAwKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IHEgPSBpICogNCwgcCA9IGkgKiAzO1xuICAgICAgaWYgKGZsYWdzICYgU0VRX0RFTFRBKSB7XG4gICAgICAgIGNvbnN0IGN1ciA9IGEucXVhdC5zdWJhcnJheShxLCBxICsgNCksIGFkZCA9IHF1YXRTY2FsZShiLnF1YXQuc3ViYXJyYXkocSwgcSArIDQpLCB3KTtcbiAgICAgICAgYS5xdWF0LnNldChmbGFncyAmIFNFUV9QT1NUID8gcXVhdE11bChjdXIsIGFkZCkgOiBxdWF0TXVsKGFkZCwgY3VyKSwgcSk7XG4gICAgICAgIHF1YXROb3JtYWxpemUoYS5xdWF0LCBxKTtcbiAgICAgICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIGEucG9zW3AgKyBrXSEgKz0gYi5wb3NbcCArIGtdISAqIHc7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBxdWF0U2xlcnAoYS5xdWF0LCBxLCBiLnF1YXQsIHEsIE1hdGgubWluKDEsIHcpLCBhLnF1YXQsIHEpO1xuICAgICAgICBmb3IgKGxldCBrID0gMDsgayA8IDM7IGsrKykgYS5wb3NbcCArIGtdID0gYS5wb3NbcCArIGtdISAqICgxIC0gdykgKyBiLnBvc1twICsga10hICogdztcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHRvTW9kZWxTcGFjZShwb3NlOiBQb3NlKTogdm9pZCB7XG4gICAgY29uc3QgbG9jYWwgPSBuZXcgRmxvYXQ2NEFycmF5KDEyKSwgb3V0ID0gdGhpcy5ib25lVG9Nb2RlbDtcbiAgICBmb3IgKGNvbnN0IGIgb2YgdGhpcy5tb2RlbC5ib25lcykge1xuICAgICAgY29uc3QgaSA9IGIuaW5kZXg7XG4gICAgICBpZiAoYi5wcm9jVHlwZSA9PT0gUFJPQ19BWElTSU5URVJQICYmIGIucHJvY09mZnNldCkgYXhpc0ludGVycCh0aGlzLm1vZGVsLm1kbCwgaSwgb3V0LCBsb2NhbCk7XG4gICAgICBlbHNlIGlmIChiLnByb2NUeXBlID09PSBQUk9DX1FVQVRJTlRFUlAgJiYgYi5wcm9jT2Zmc2V0KSBxdWF0SW50ZXJwKHRoaXMubW9kZWwubWRsLCBpLCBvdXQsIGxvY2FsKTtcbiAgICAgIGVsc2UgcXVhdFBvc1RvTWF0KHBvc2UucXVhdCwgaSAqIDQsIHBvc2UucG9zLCBpICogMywgbG9jYWwsIDApO1xuICAgICAgaWYgKGIucGFyZW50IDwgMCkgb3V0LnNldChsb2NhbCwgaSAqIDEyKTtcbiAgICAgIGVsc2UgY29uY2F0KG91dCwgYi5wYXJlbnQgKiAxMiwgbG9jYWwsIDAsIG91dCwgaSAqIDEyKTtcbiAgICB9XG4gIH1cbn1cblxuLyoqIE9zIGQnYXBwb2ludCBvcmllbnRcdTAwRTlzIHNlbG9uIGwnYXhlIGQndW4gb3MgZGUgY29udHJcdTAwRjRsZSAoRG9BeGlzSW50ZXJwQm9uZSkuICovXG5mdW5jdGlvbiBheGlzSW50ZXJwKG1kbDogTWRsRmlsZSwgaW5kZXg6IG51bWJlciwgd29ybGQ6IEZsb2F0NjRBcnJheSwgb3V0OiBGbG9hdDY0QXJyYXkpOiB2b2lkIHtcbiAgY29uc3QgciA9IG1kbC5yZWFkZXIsIG8gPSBtZGwuYm9uZXNbaW5kZXhdIS5wcm9jT2Zmc2V0LCBjb250cm9sID0gci5pMzIobyksIGF4aXMgPSByLmkzMihvICsgNCksIHBhcmVudCA9IG1kbC5ib25lc1tjb250cm9sXT8ucGFyZW50ID8/IC0xO1xuICBjb25zdCBjID0gWzAsIDEsIDJdLm1hcCgoaykgPT4gd29ybGRbY29udHJvbCAqIDEyICsgayAqIDQgKyBheGlzXSEpO1xuICBjb25zdCBkaXIgPSBwYXJlbnQgPCAwID8gYyA6IFswLCAxLCAyXS5tYXAoKGspID0+IGNbMF0hICogd29ybGRbcGFyZW50ICogMTIgKyBrXSEgKyBjWzFdISAqIHdvcmxkW3BhcmVudCAqIDEyICsgNCArIGtdISArIGNbMl0hICogd29ybGRbcGFyZW50ICogMTIgKyA4ICsga10hKTtcbiAgY29uc3QgcGljayA9IGRpci5tYXAoKHYsIGspID0+ICh2ID49IDAgPyBrICogMiA6IGsgKiAyICsgMSkpLCB3ID0gZGlyLm1hcChNYXRoLmFicykgYXMgW251bWJlciwgbnVtYmVyLCBudW1iZXJdO1xuICBjb25zdCBwb3MgPSBwaWNrLm1hcCgoaykgPT4gci52ZWMzKG8gKyA4ICsgayAqIDEyKSksIHF1YXQgPSBwaWNrLm1hcCgoaykgPT4gci5xdWF0KG8gKyA4MCArIGsgKiAxNikpO1xuICBjb25zdCBxID0gbmV3IEZsb2F0NjRBcnJheSg0KSwgcCA9IG5ldyBGbG9hdDY0QXJyYXkoMyk7XG4gIGlmICh3WzBdICsgd1sxXSA+IDApIHtcbiAgICBjb25zdCB0ID0gMSAvICh3WzBdICsgd1sxXSArIHdbMl0pO1xuICAgIHF1YXRTbGVycChxdWF0WzFdISwgMCwgcXVhdFswXSEsIDAsIHdbMF0gLyAod1swXSArIHdbMV0pLCBxLCAwKTtcbiAgICBxdWF0U2xlcnAocSwgMCwgcXVhdFsyXSEsIDAsIHdbMl0gKiB0LCBxLCAwKTtcbiAgICBmb3IgKGxldCBrID0gMDsgayA8IDM7IGsrKykgcFtrXSA9IChwb3NbMF0hW2tdISAqIHdbMF0gKyBwb3NbMV0hW2tdISAqIHdbMV0gKyBwb3NbMl0hW2tdISAqIHdbMl0pICogdDtcbiAgfSBlbHNlIHsgcS5zZXQocXVhdFsyXSEpOyBwLnNldChwb3NbMl0hKTsgfVxuICBxdWF0UG9zVG9NYXQocSwgMCwgcCwgMCwgb3V0LCAwKTtcbn1cblxuLyoqIE9zIGQnYXBwb2ludCBkXHUwMEU5Y2xlbmNoXHUwMEU5cyBwYXIgbGEgcm90YXRpb24gZCd1biBvcyBkZSBjb250clx1MDBGNGxlIChEb1F1YXRJbnRlcnBCb25lKS4gKi9cbmZ1bmN0aW9uIHF1YXRJbnRlcnAobWRsOiBNZGxGaWxlLCBpbmRleDogbnVtYmVyLCB3b3JsZDogRmxvYXQ2NEFycmF5LCBvdXQ6IEZsb2F0NjRBcnJheSk6IHZvaWQge1xuICBjb25zdCByID0gbWRsLnJlYWRlciwgbyA9IG1kbC5ib25lc1tpbmRleF0hLnByb2NPZmZzZXQsIGNvbnRyb2wgPSByLmkzMihvKSwgbiA9IE1hdGgubWluKDMyLCByLmkzMihvICsgNCkpLCBhdCA9IG8gKyByLmkzMihvICsgOCk7XG4gIGNvbnN0IHBhcmVudCA9IG1kbC5ib25lc1tjb250cm9sXT8ucGFyZW50ID8/IC0xLCBsb2NhbCA9IG5ldyBGbG9hdDY0QXJyYXkoMTIpO1xuICBpZiAocGFyZW50ID49IDApIHsgaW52ZXJ0UmlnaWQod29ybGQsIHBhcmVudCAqIDEyLCBsb2NhbCwgMCk7IGNvbmNhdChsb2NhbC5zbGljZSgpLCAwLCB3b3JsZCwgY29udHJvbCAqIDEyLCBsb2NhbCwgMCk7IH1cbiAgZWxzZSBsb2NhbC5zZXQod29ybGQuc3ViYXJyYXkoY29udHJvbCAqIDEyLCBjb250cm9sICogMTIgKyAxMikpO1xuICBjb25zdCBzcmMgPSBtYXRUb1F1YXQobG9jYWwsIDApO1xuICBjb25zdCB0cmlnZ2VycyA9IEFycmF5LmZyb20oeyBsZW5ndGg6IG4gfSwgKF8sIGkpID0+IHtcbiAgICBjb25zdCB0ID0gYXQgKyBpICogNDgsIHRyaWdnZXIgPSByLnF1YXQodCArIDQpO1xuICAgIGNvbnN0IGRvdCA9IE1hdGgubWluKDEsIE1hdGguYWJzKHRyaWdnZXIucmVkdWNlKChzdW0sIHYsIGspID0+IHN1bSArIHYgKiBzcmNba10hLCAwKSkpO1xuICAgIHJldHVybiB7IHdlaWdodDogTWF0aC5tYXgoMCwgMSAtIDIgKiBNYXRoLmFjb3MoZG90KSAqIHIuZjMyKHQpKSwgcG9zOiByLnZlYzModCArIDIwKSwgcXVhdDogci5xdWF0KHQgKyAzMikgfTtcbiAgfSk7XG4gIGNvbnN0IHRvdGFsID0gdHJpZ2dlcnMucmVkdWNlKChzLCB0KSA9PiBzICsgdC53ZWlnaHQsIDApO1xuICBjb25zdCBxID0gbmV3IEZsb2F0NjRBcnJheSg0KSwgcCA9IG5ldyBGbG9hdDY0QXJyYXkoMyk7XG4gIGlmICh0b3RhbCA8PSAwLjAwMSAmJiB0cmlnZ2Vyc1swXSkgeyBxLnNldCh0cmlnZ2Vyc1swXS5xdWF0KTsgcC5zZXQodHJpZ2dlcnNbMF0ucG9zKTsgfVxuICBlbHNlIGZvciAoY29uc3QgdCBvZiB0cmlnZ2Vycykge1xuICAgIGlmICghdC53ZWlnaHQpIGNvbnRpbnVlO1xuICAgIGNvbnN0IHMgPSB0LndlaWdodCAvIHRvdGFsO1xuICAgIHF1YXRBbGlnbih0LnF1YXQsIDAsIHEsIDApO1xuICAgIGZvciAobGV0IGsgPSAwOyBrIDwgNDsgaysrKSBxW2tdISArPSBzICogdC5xdWF0W2tdITtcbiAgICBmb3IgKGxldCBrID0gMDsgayA8IDM7IGsrKykgcFtrXSEgKz0gcyAqIHQucG9zW2tdITtcbiAgfVxuICBxdWF0Tm9ybWFsaXplKHEsIDApO1xuICBxdWF0UG9zVG9NYXQocSwgMCwgcCwgMCwgb3V0LCAwKTtcbn1cbiIsICIvKiogTGVjdHVyZSBkZXMgbWF0XHUwMEU5cmlhdXggLnZtdCwgeSBjb21wcmlzIGwnaFx1MDBFOXJpdGFnZSBcdTAwQUIgcGF0Y2ggXHUwMEJCLiAqL1xuaW1wb3J0IHsgZGVjb2RlVGV4dCB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IHBhcnNlS2V5VmFsdWVzLCB0eXBlIEtleVZhbHVlcyB9IGZyb20gJy4va2V5dmFsdWVzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBWbXQgeyBzaGFkZXI6IHN0cmluZzsgcGFyYW1zOiBNYXA8c3RyaW5nLCBzdHJpbmc+OyAvKiogTWF0XHUwMEU5cmlhdSBwYXJlbnQgZCd1biBcdTAwQUJcdTAwQTBwYXRjaFx1MDBBMFx1MDBCQi4gKi8gaW5jbHVkZT86IHN0cmluZzsgcHJveGllczogc3RyaW5nW107IHRleHQ6IHN0cmluZzsgfVxuXG5leHBvcnQgY29uc3Qgbm9ybWFsaXplTWF0ZXJpYWxQYXRoID0gKHA6IHN0cmluZyk6IHN0cmluZyA9PlxuICBwLnRvTG93ZXJDYXNlKCkucmVwbGFjZSgvXFxcXC9nLCAnLycpLnJlcGxhY2UoL1xcLysvZywgJy8nKS5yZXBsYWNlKC9eXFwvLywgJycpLnJlcGxhY2UoL15tYXRlcmlhbHNcXC8vLCAnJykucmVwbGFjZSgvXFwuKHZtdHx2dGYpJC8sICcnKTtcblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlVm10KGJ5dGVzOiBVaW50OEFycmF5KTogVm10IHwgbnVsbCB7XG4gIGNvbnN0IHRleHQgPSBkZWNvZGVUZXh0KGJ5dGVzKTtcbiAgY29uc3Qgcm9vdCA9IHBhcnNlS2V5VmFsdWVzKHRleHQpLmZpbmQoKGUpID0+IHR5cGVvZiBlWzFdICE9PSAnc3RyaW5nJyk7XG4gIGlmICghcm9vdCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHBhcmFtcyA9IG5ldyBNYXA8c3RyaW5nLCBzdHJpbmc+KCksIHByb3hpZXM6IHN0cmluZ1tdID0gW107XG4gIGxldCBpbmNsdWRlOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGNvbnN0IGNvbGxlY3QgPSAoa3Y6IEtleVZhbHVlcyk6IHZvaWQgPT4ge1xuICAgIGZvciAoY29uc3QgW3Jhd0tleSwgdmFsdWVdIG9mIGt2KSB7XG4gICAgICBjb25zdCBrZXkgPSByYXdLZXkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmICh0eXBlb2YgdmFsdWUgPT09ICdzdHJpbmcnKSB7XG4gICAgICAgIGlmIChrZXkgPT09ICdpbmNsdWRlJykgaW5jbHVkZSA9IHZhbHVlO1xuICAgICAgICBlbHNlIHBhcmFtcy5zZXQoa2V5LnJlcGxhY2UoL15cXD8/LywgJycpLCB2YWx1ZSk7XG4gICAgICB9IGVsc2UgaWYgKGtleSA9PT0gJ2luc2VydCcgfHwga2V5ID09PSAncmVwbGFjZScpIGNvbGxlY3QodmFsdWUpO1xuICAgICAgZWxzZSBpZiAoa2V5ID09PSAncHJveGllcycpIGZvciAoY29uc3QgcCBvZiB2YWx1ZSkgcHJveGllcy5wdXNoKHBbMF0pO1xuICAgICAgLy8gQmxvY3MgZGUgcmVwbGkgcGFyIG5pdmVhdSBEaXJlY3RYIDogb24gZ2FyZGUgbGEgdmFyaWFudGUgRFg5IChjZWxsZSBkZSBDU1MgYXVqb3VyZCdodWkpLlxuICAgICAgZWxzZSBpZiAoL14oPj0/ZHg5MHwuKl9keDl8LipfaGRyX2R4OSkkLy50ZXN0KGtleSkpIGZvciAoY29uc3QgW2ssIHZdIG9mIHZhbHVlKSBpZiAodHlwZW9mIHYgPT09ICdzdHJpbmcnICYmICFwYXJhbXMuaGFzKGsudG9Mb3dlckNhc2UoKSkpIHBhcmFtcy5zZXQoay50b0xvd2VyQ2FzZSgpLCB2KTtcbiAgICB9XG4gIH07XG4gIGNvbGxlY3Qocm9vdFsxXSBhcyBLZXlWYWx1ZXMpO1xuICByZXR1cm4geyBzaGFkZXI6IHJvb3RbMF0sIHBhcmFtcywgcHJveGllcywgdGV4dCwgLi4uKGluY2x1ZGUgIT09IHVuZGVmaW5lZCAmJiB7IGluY2x1ZGUgfSkgfTtcbn1cblxuLyoqIEZ1c2lvbm5lIHVuIHBhdGNoIGF2ZWMgc29uIHBhcmVudCA6IGxlcyB2YWxldXJzIGR1IHBhdGNoIGwnZW1wb3J0ZW50LiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1lcmdlUGF0Y2gocGF0Y2g6IFZtdCwgcGFyZW50OiBWbXQpOiBWbXQge1xuICByZXR1cm4geyBzaGFkZXI6IHBhcmVudC5zaGFkZXIsIHBhcmFtczogbmV3IE1hcChbLi4ucGFyZW50LnBhcmFtcywgLi4ucGF0Y2gucGFyYW1zXSksIHByb3hpZXM6IFsuLi5wYXJlbnQucHJveGllcywgLi4ucGF0Y2gucHJveGllc10sIHRleHQ6IHBhdGNoLnRleHQsIC4uLihwYXJlbnQuaW5jbHVkZSAhPT0gdW5kZWZpbmVkICYmIHsgaW5jbHVkZTogcGFyZW50LmluY2x1ZGUgfSkgfTtcbn1cblxuZXhwb3J0IGNvbnN0IHZtdEZsYWcgPSAodjogVm10LCBrZXk6IHN0cmluZyk6IGJvb2xlYW4gPT4gKHBhcnNlRmxvYXQodi5wYXJhbXMuZ2V0KGtleSkgPz8gJzAnKSB8fCAwKSAhPT0gMDtcbmV4cG9ydCBmdW5jdGlvbiB2bXROdW1iZXIodjogVm10LCBrZXk6IHN0cmluZywgZmFsbGJhY2s6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IG4gPSBwYXJzZUZsb2F0KCh2LnBhcmFtcy5nZXQoa2V5KSA/PyAnJykucmVwbGFjZSgvXltbe1xcc10rLywgJycpKTtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZShuKSA/IG4gOiBmYWxsYmFjaztcbn1cbi8qKiBDb3VsZXVyIFx1MDBBQiBbciBnIGJdIFx1MDBCQiAoMC0xKSBvdSBcdTAwQUIge3IgZyBifSBcdTAwQkIgKDAtMjU1KS4gKi9cbmV4cG9ydCBmdW5jdGlvbiB2bXRDb2xvcih2OiBWbXQsIGtleTogc3RyaW5nKTogW251bWJlciwgbnVtYmVyLCBudW1iZXJdIHwgbnVsbCB7XG4gIGNvbnN0IHMgPSB2LnBhcmFtcy5nZXQoa2V5KTtcbiAgaWYgKCFzKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgbiA9IChzLm1hdGNoKC8tP1xcZCpcXC4/XFxkKyg/OmUtP1xcZCspPy9naSkgPz8gW10pLm1hcChOdW1iZXIpO1xuICBpZiAoIW4ubGVuZ3RoKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgayA9IHMuaW5jbHVkZXMoJ3snKSA/IDEgLyAyNTUgOiAxO1xuICByZXR1cm4gW25bMF0hICogaywgKG5bMV0gPz8gblswXSEpICogaywgKG5bMl0gPz8gblswXSEpICoga107XG59XG4iLCAiLyoqIFJcdTAwRTlzb2x1dGlvbiBkZXMgbWF0XHUwMEU5cmlhdXggZCd1biBtb2RcdTAwRThsZSA6IC52bXQgXHUyMTkyIGhcdTAwRTlyaXRhZ2UgXHUyMTkyIC52dGYuICovXG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi4vY29yZS9lcnJvcnMudHMnO1xuaW1wb3J0IHR5cGUgeyBNZGxGaWxlIH0gZnJvbSAnLi4vY29yZS9tZGwudHMnO1xuaW1wb3J0IHsgcmVmUGF0aCwgdHlwZSBGaWxlUHJvdmlkZXIsIHR5cGUgRmlsZVJlZiB9IGZyb20gJy4uL2NvcmUvcHJvdmlkZXIudHMnO1xuaW1wb3J0IHsgbWVyZ2VQYXRjaCwgbm9ybWFsaXplTWF0ZXJpYWxQYXRoLCBwYXJzZVZtdCwgdHlwZSBWbXQgfSBmcm9tICcuLi9jb3JlL3ZtdC50cyc7XG5pbXBvcnQgeyBwYXJzZVZ0ZkluZm8sIHR5cGUgVnRmSW5mbyB9IGZyb20gJy4uL2NvcmUvdnRmLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBUZXh0dXJlRW50cnkge1xuICAvKiogQ2hlbWluIGRlIGpldSBzYW5zIGV4dGVuc2lvbiwgZXguIFx1MDBBQiBtb2RlbHMvcGxheWVyL2N0X3VyYmFuL2N0X3VyYmFuIFx1MDBCQi4gKi9cbiAgcGF0aDogc3RyaW5nOyBzdGF0dXM6ICdvaycgfCAnYWJzZW50ZScgfCAnaW52YWxpZGUnOyBlcnJvcjogc3RyaW5nO1xuICBzb3VyY2U6IHN0cmluZzsgZGF0YTogVWludDhBcnJheSB8IG51bGw7IGluZm86IFZ0ZkluZm8gfCBudWxsO1xufVxuZXhwb3J0IGludGVyZmFjZSBNYXRlcmlhbFRleHR1cmUgeyByb2xlOiBzdHJpbmc7IHBhcmFtOiBzdHJpbmc7IHRleHR1cmU6IFRleHR1cmVFbnRyeTsgfVxuZXhwb3J0IGludGVyZmFjZSBNYXRlcmlhbEVudHJ5IHtcbiAgaW5kZXg6IG51bWJlcjsgbmFtZTogc3RyaW5nOyBzdGF0dXM6ICdvaycgfCAnYWJzZW50JyB8ICdpbnZhbGlkZSc7IGVycm9yOiBzdHJpbmc7XG4gIHNvdXJjZTogc3RyaW5nOyB2bXQ6IFZtdCB8IG51bGw7IHRleHR1cmVzOiBNYXRlcmlhbFRleHR1cmVbXTtcbiAgLyoqIEVtcGxhY2VtZW50cyBlc3NheVx1MDBFOXMgcXVhbmQgbGUgbWF0XHUwMEU5cmlhdSBlc3QgaW50cm91dmFibGUuICovXG4gIHRyaWVkOiBzdHJpbmdbXTtcbn1cblxuY29uc3QgVEVYVFVSRV9QQVJBTVM6IFtwYXJhbTogc3RyaW5nLCByb2xlOiBzdHJpbmddW10gPSBbXG4gIFsnJGJhc2V0ZXh0dXJlJywgJ0NvdWxldXInXSwgWyckYnVtcG1hcCcsICdSZWxpZWYgKG5vcm1hbGVzKSddLCBbJyRub3JtYWxtYXAnLCAnUmVsaWVmIChub3JtYWxlcyknXSwgWyckZW52bWFwbWFzaycsICdNYXNxdWUgZGUgcmVmbGV0cyddLFxuICBbJyRwaG9uZ2V4cG9uZW50dGV4dHVyZScsICdCcmlsbGFuY2UnXSwgWyckc2VsZmlsbHVtbWFzaycsICdNYXNxdWUgbHVtaW5ldXgnXSwgWyckZGV0YWlsJywgJ0RcdTAwRTl0YWlsJ10sIFsnJGlyaXMnLCAnSXJpcyddLCBbJyRsaWdodHdhcnB0ZXh0dXJlJywgJ0RcdTAwRTlncmFkXHUwMEU5IGRcdTIwMTlcdTAwRTljbGFpcmFnZSddLFxuXTtcblxuZXhwb3J0IGNsYXNzIE1hdGVyaWFsTGlicmFyeSB7XG4gIHByaXZhdGUgcmVhZG9ubHkgdGV4dHVyZXMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTxUZXh0dXJlRW50cnk+PigpO1xuICBjb25zdHJ1Y3Rvcihwcml2YXRlIHJlYWRvbmx5IHByb3ZpZGVyOiBGaWxlUHJvdmlkZXIsIHByaXZhdGUgcmVhZG9ubHkgY29udGV4dDogRmlsZVJlZikge31cblxuICBsb2FkQWxsKG1kbDogTWRsRmlsZSk6IFByb21pc2U8TWF0ZXJpYWxFbnRyeVtdPiB7XG4gICAgcmV0dXJuIFByb21pc2UuYWxsKG1kbC50ZXh0dXJlcy5tYXAoKHQsIGkpID0+IHRoaXMubG9hZE1hdGVyaWFsKGksIHQubmFtZSwgbWRsLnRleHR1cmVEaXJzKSkpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyBsb2FkTWF0ZXJpYWwoaW5kZXg6IG51bWJlciwgbmFtZTogc3RyaW5nLCBkaXJzOiBzdHJpbmdbXSk6IFByb21pc2U8TWF0ZXJpYWxFbnRyeT4ge1xuICAgIGNvbnN0IGNsZWFuID0gbm9ybWFsaXplTWF0ZXJpYWxQYXRoKG5hbWUpLCB0cmllZDogc3RyaW5nW10gPSBbXTtcbiAgICBjb25zdCBlbnRyeTogTWF0ZXJpYWxFbnRyeSA9IHsgaW5kZXgsIG5hbWUsIHN0YXR1czogJ2Fic2VudCcsIGVycm9yOiAnJywgc291cmNlOiAnJywgdm10OiBudWxsLCB0ZXh0dXJlczogW10sIHRyaWVkIH07XG4gICAgY29uc3QgY2FuZGlkYXRlcyA9IFsuLi5uZXcgU2V0KFsuLi5kaXJzLm1hcCgoZCkgPT4gbm9ybWFsaXplTWF0ZXJpYWxQYXRoKGAke2R9LyR7Y2xlYW59YCkpLCBjbGVhbl0pXTtcbiAgICBmb3IgKGNvbnN0IGMgb2YgY2FuZGlkYXRlcykge1xuICAgICAgY29uc3QgcGF0aCA9IGBtYXRlcmlhbHMvJHtjfS52bXRgO1xuICAgICAgdHJpZWQucHVzaChwYXRoKTtcbiAgICAgIGNvbnN0IGhpdCA9IGF3YWl0IHRoaXMucHJvdmlkZXIucmVzb2x2ZShwYXRoLCB0aGlzLmNvbnRleHQpO1xuICAgICAgaWYgKCFoaXQpIGNvbnRpbnVlO1xuICAgICAgZW50cnkuc291cmNlID0gcmVmUGF0aChoaXQucmVmKTtcbiAgICAgIGxldCB2bXQgPSBwYXJzZVZtdChoaXQuZGF0YSk7XG4gICAgICBpZiAoIXZtdCkgcmV0dXJuIHsgLi4uZW50cnksIHN0YXR1czogJ2ludmFsaWRlJywgZXJyb3I6ICdMZSBmaWNoaWVyIFZNVCBuZSBjb250aWVudCBwYXMgZGUgbWF0XHUwMEU5cmlhdSBsaXNpYmxlLicgfTtcbiAgICAgIGNvbnN0IHRleHQgPSB2bXQudGV4dDtcbiAgICAgIGZvciAobGV0IGRlcHRoID0gMDsgdm10LmluY2x1ZGUgJiYgZGVwdGggPCA4OyBkZXB0aCsrKSB7XG4gICAgICAgIGNvbnN0IHBhcmVudFBhdGggPSBgbWF0ZXJpYWxzLyR7bm9ybWFsaXplTWF0ZXJpYWxQYXRoKHZtdC5pbmNsdWRlKX0udm10YDtcbiAgICAgICAgY29uc3QgcGFyZW50SGl0ID0gYXdhaXQgdGhpcy5wcm92aWRlci5yZXNvbHZlKHBhcmVudFBhdGgsIHRoaXMuY29udGV4dCksIHBhcmVudCA9IHBhcmVudEhpdCAmJiBwYXJzZVZtdChwYXJlbnRIaXQuZGF0YSk7XG4gICAgICAgIGlmICghcGFyZW50KSB7IGVudHJ5LmVycm9yID0gYExlIG1hdFx1MDBFOXJpYXUgcGFyZW50ICR7cGFyZW50UGF0aH0gZXN0IGludHJvdXZhYmxlLmA7IGJyZWFrOyB9XG4gICAgICAgIHZtdCA9IG1lcmdlUGF0Y2godm10LCBwYXJlbnQpO1xuICAgICAgfVxuICAgICAgZW50cnkudm10ID0geyAuLi52bXQsIHRleHQgfTtcbiAgICAgIGVudHJ5LnN0YXR1cyA9ICdvayc7XG4gICAgICBmb3IgKGNvbnN0IFtwYXJhbSwgcm9sZV0gb2YgVEVYVFVSRV9QQVJBTVMpIHtcbiAgICAgICAgY29uc3QgdmFsdWUgPSB2bXQucGFyYW1zLmdldChwYXJhbSk7XG4gICAgICAgIGlmICh2YWx1ZSAmJiAhdmFsdWUuc3RhcnRzV2l0aCgnX3J0XycpKSBlbnRyeS50ZXh0dXJlcy5wdXNoKHsgcGFyYW0sIHJvbGUsIHRleHR1cmU6IGF3YWl0IHRoaXMubG9hZFRleHR1cmUodmFsdWUpIH0pO1xuICAgICAgfVxuICAgICAgcmV0dXJuIGVudHJ5O1xuICAgIH1cbiAgICByZXR1cm4gZW50cnk7XG4gIH1cblxuICBsb2FkVGV4dHVyZShyYXdQYXRoOiBzdHJpbmcpOiBQcm9taXNlPFRleHR1cmVFbnRyeT4ge1xuICAgIGNvbnN0IHBhdGggPSBub3JtYWxpemVNYXRlcmlhbFBhdGgocmF3UGF0aCk7XG4gICAgbGV0IHBlbmRpbmcgPSB0aGlzLnRleHR1cmVzLmdldChwYXRoKTtcbiAgICBpZiAoIXBlbmRpbmcpIHRoaXMudGV4dHVyZXMuc2V0KHBhdGgsIChwZW5kaW5nID0gdGhpcy5yZWFkVGV4dHVyZShwYXRoKSkpO1xuICAgIHJldHVybiBwZW5kaW5nO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyByZWFkVGV4dHVyZShwYXRoOiBzdHJpbmcpOiBQcm9taXNlPFRleHR1cmVFbnRyeT4ge1xuICAgIGNvbnN0IGZpbGUgPSBgbWF0ZXJpYWxzLyR7cGF0aH0udnRmYCwgaGl0ID0gYXdhaXQgdGhpcy5wcm92aWRlci5yZXNvbHZlKGZpbGUsIHRoaXMuY29udGV4dCk7XG4gICAgY29uc3QgZW50cnk6IFRleHR1cmVFbnRyeSA9IHsgcGF0aCwgc3RhdHVzOiAnYWJzZW50ZScsIGVycm9yOiAnJywgc291cmNlOiAnJywgZGF0YTogbnVsbCwgaW5mbzogbnVsbCB9O1xuICAgIGlmICghaGl0KSByZXR1cm4gZW50cnk7XG4gICAgZW50cnkuc291cmNlID0gcmVmUGF0aChoaXQucmVmKTtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIHsgLi4uZW50cnksIGluZm86IHBhcnNlVnRmSW5mbyhoaXQuZGF0YSwgZmlsZSksIGRhdGE6IGhpdC5kYXRhLCBzdGF0dXM6ICdvaycgfTtcbiAgICB9IGNhdGNoIChlKSB7XG4gICAgICByZXR1cm4geyAuLi5lbnRyeSwgc3RhdHVzOiAnaW52YWxpZGUnLCBlcnJvcjogZSBpbnN0YW5jZW9mIE1vZGVsRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSkgfTtcbiAgICB9XG4gIH1cbn1cbiIsICIvKiogQXVkaXQgZGUgbWFzc2UgOiBjaGFyZ2UgdG91cyBsZXMgbW9kXHUwMEU4bGVzIGRlIENTUyBldCB2XHUwMEU5cmlmaWUgZ1x1MDBFOW9tXHUwMEU5dHJpZSwgYW5pbWF0aW9ucyBldCB0ZXh0dXJlcy4gVXNhZ2UgOiBub2RlIGRpc3QtdGVzdHMvYXVkaXQubWpzIFtwYXJ0L3RvdGFsXSAqL1xuaW1wb3J0IHsgR2FtZUZpbGVzIH0gZnJvbSAnLi4vc3JjL21haW4vZ2FtZUZpbGVzLnRzJztcbmltcG9ydCB7IGxvYWRNb2RlbCB9IGZyb20gJy4uL3NyYy9jb3JlL21vZGVsLnRzJztcbmltcG9ydCB7IGJ1aWxkVmlydHVhbE1vZGVsLCBzZXF1ZW5jZUFuaW1zIH0gZnJvbSAnLi4vc3JjL2FuaW1hdGlvbi92aXJ0dWFsTW9kZWwudHMnO1xuaW1wb3J0IHsgUG9zZUV2YWx1YXRvciB9IGZyb20gJy4uL3NyYy9hbmltYXRpb24vcG9zZS50cyc7XG5pbXBvcnQgeyBNYXRlcmlhbExpYnJhcnkgfSBmcm9tICcuLi9zcmMvdGV4dHVyZXMvbWF0ZXJpYWxzLnRzJztcbmltcG9ydCB7IGNvbmNhdCB9IGZyb20gJy4uL3NyYy9jb3JlL21hdGgudHMnO1xuaW1wb3J0IHsgZGVjb2RlVnRmIH0gZnJvbSAnLi4vc3JjL2NvcmUvdnRmLnRzJztcblxuY29uc3QgR0FNRSA9IHByb2Nlc3MuZW52WydDU1NfRElSJ10gPz8gJ0Q6L1N0ZWFtTGlicmFyeS9zdGVhbWFwcHMvY29tbW9uL0NvdW50ZXItU3RyaWtlIFNvdXJjZSc7XG5jb25zdCBbcGFydCwgdG90YWxdID0gKHByb2Nlc3MuYXJndlsyXSA/PyAnMC8xJykuc3BsaXQoJy8nKS5tYXAoTnVtYmVyKSBhcyBbbnVtYmVyLCBudW1iZXJdO1xuY29uc3QgZmlsZXMgPSBuZXcgR2FtZUZpbGVzKCk7XG5hd2FpdCBmaWxlcy5tb3VudEdhbWUoR0FNRSk7XG5jb25zdCBhbGwgPSBhd2FpdCBmaWxlcy5saXN0TW9kZWxzKCk7XG5jb25zdCBsaXN0ID0gYWxsLmZpbHRlcigoXywgaSkgPT4gaSAlIHRvdGFsID09PSBwYXJ0KTtcbmNvbnN0IHRhbGx5ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKSwgc2FtcGxlcyA9IG5ldyBNYXA8c3RyaW5nLCBzdHJpbmc+KCk7XG5jb25zdCBjb3VudCA9IChrOiBzdHJpbmcsIHNhbXBsZSA9ICcnKTogdm9pZCA9PiB7IHRhbGx5LnNldChrLCAodGFsbHkuZ2V0KGspID8/IDApICsgMSk7IGlmIChzYW1wbGUgJiYgIXNhbXBsZXMuaGFzKGspKSBzYW1wbGVzLnNldChrLCBzYW1wbGUpOyB9O1xuY29uc3Qgc2hhcmVkID0gbmV3IFNldDxzdHJpbmc+KCksIHRtcCA9IG5ldyBGbG9hdDY0QXJyYXkoMTIpO1xuY29uc3QgZm9ybWF0cyA9IG5ldyBTZXQ8c3RyaW5nPigpLCBkZWNvZGVkID0gbmV3IFNldDxzdHJpbmc+KCk7XG5mb3IgKGNvbnN0IG0gb2YgbGlzdCkge1xuICB0cnkge1xuICAgIGNvbnN0IG1vZGVsID0gYXdhaXQgbG9hZE1vZGVsKGZpbGVzLCBtLnJlZik7XG4gICAgY291bnQoJ29rJyk7IGNvdW50KGBtZGwgdiR7bW9kZWwubWRsLnZlcnNpb259YCk7XG4gICAgZm9yIChjb25zdCBkIG9mIG1vZGVsLmRpYWdub3N0aWNzKSBjb3VudChgZGlhZzogJHtkLnRpdGxlfWAsIG0ucGF0aCk7XG4gICAgY29uc3QgeyB2dmQsIHZ0eCwgbWRsIH0gPSBtb2RlbDtcbiAgICBpZiAodnZkICYmIHZ0eCkgbWRsLmJvZHlQYXJ0cy5mb3JFYWNoKChicCwgcCkgPT4gYnAubW9kZWxzLmZvckVhY2goKHN1YiwgaykgPT4gdnR4LmJvZHlQYXJ0c1twXT8uW2tdPy5mb3JFYWNoKChsb2QpID0+IGxvZC5tZXNoZXMuZm9yRWFjaCgoaWR4LCBoKSA9PiB7XG4gICAgICBjb25zdCBtZXNoID0gc3ViLm1lc2hlc1toXSE7XG4gICAgICBsZXQgbWF4ID0gLTE7XG4gICAgICBmb3IgKGNvbnN0IHYgb2YgaWR4KSBpZiAodiA+IG1heCkgbWF4ID0gdjtcbiAgICAgIGlmIChtYXggPj0gbWVzaC5udW1WZXJ0aWNlcykgY291bnQoJyEhIGluZGljZSA+IG51bVZlcnRpY2VzJywgbS5wYXRoKTtcbiAgICAgIGlmIChzdWIudmVydGV4U3RhcnQgKyBtZXNoLnZlcnRleE9mZnNldCArIG1heCA+PSB2dmQuY291bnQpIGNvdW50KCchISBzb21tZXQgaG9ycyBWVkQnLCBtLnBhdGgpO1xuICAgIH0pKSkpO1xuICAgIGNvbnN0IHZtID0gYnVpbGRWaXJ0dWFsTW9kZWwobW9kZWwuYW5pbVNvdXJjZXMpLCBwb3NlID0gbmV3IFBvc2VFdmFsdWF0b3Iodm0pO1xuICAgIGxldCB3b3JzdCA9IDA7XG4gICAgZm9yIChjb25zdCBiIG9mIHZtLmJvbmVzKSB7XG4gICAgICBpZiAoYi5wcm9jVHlwZSkgY29udGludWU7XG4gICAgICBjb25jYXQocG9zZS5ib25lVG9Nb2RlbCwgYi5pbmRleCAqIDEyLCBiLnBvc2VUb0JvbmUsIDAsIHRtcCwgMCk7XG4gICAgICBmb3IgKGxldCBrID0gMDsgayA8IDEyOyBrKyspIHdvcnN0ID0gTWF0aC5tYXgod29yc3QsIE1hdGguYWJzKHRtcFtrXSEgLSAoayAlIDUgPT09IDAgPyAxIDogMCkpKTtcbiAgICB9XG4gICAgaWYgKHdvcnN0ID4gMC4wNSkgY291bnQoJ3Bvc2UgZGUgclx1MDBFOWZcdTAwRTlyZW5jZSBcdTIyNjAgcG9zZVRvQm9uZScsIGAke20ucGF0aH0gXHUwMEU5Y2FydCAke3dvcnN0LnRvRml4ZWQoMil9YCk7XG4gICAgaWYgKG1vZGVsLnBoeSAmJiB2dmQgJiYgbW9kZWwucGh5LnNvbGlkcy5sZW5ndGggPT09IDEgJiYgbW9kZWwucGh5LnNvbGlkc1swXSEudHJpYW5nbGVzLmxlbmd0aCkge1xuICAgICAgY29uc3QgYm94ID0gKGE6IEZsb2F0MzJBcnJheSk6IG51bWJlcltdID0+IHsgY29uc3QgciA9IFsxZTksIDFlOSwgMWU5LCAtMWU5LCAtMWU5LCAtMWU5XTsgYS5mb3JFYWNoKCh2LCBpKSA9PiB7IHJbaSAlIDNdID0gTWF0aC5taW4ocltpICUgM10hLCB2KTsgclszICsgKGkgJSAzKV0gPSBNYXRoLm1heChyWzMgKyAoaSAlIDMpXSEsIHYpOyB9KTsgcmV0dXJuIHI7IH07XG4gICAgICBjb25zdCBhID0gYm94KG1vZGVsLnBoeS5zb2xpZHNbMF0hLnRyaWFuZ2xlcyksIGIgPSBib3godnZkLnBvc2l0aW9ucyk7XG4gICAgICBjb25zdCBzaXplID0gTWF0aC5tYXgoYlszXSEgLSBiWzBdISwgYls0XSEgLSBiWzFdISwgYls1XSEgLSBiWzJdISk7XG4gICAgICBjb3VudChNYXRoLm1heCguLi5hLm1hcCgodiwgaSkgPT4gTWF0aC5hYnModiAtIGJbaV0hKSkpIDwgc2l6ZSAqIDAuMjUgKyAyID8gJ2NvbGxpc2lvbiBhbGlnblx1MDBFOWUnIDogJ2NvbGxpc2lvbiBkXHUwMEU5Y2FsXHUwMEU5ZScsIG0ucGF0aCk7XG4gICAgfVxuICAgIGZvciAoY29uc3QgcyBvZiB2bS5zZXF1ZW5jZXMpIHtcbiAgICAgIGNvbnN0IGtleSA9IGAke3MuZ3JvdXAuc291cmNlLmxhYmVsfToke3MuZGVzYy5uYW1lfWA7XG4gICAgICBpZiAocy5ncm91cC5zb3VyY2UgIT09IG1vZGVsLmFuaW1Tb3VyY2VzWzBdKSB7IGlmIChzaGFyZWQuaGFzKGtleSkpIGNvbnRpbnVlOyBzaGFyZWQuYWRkKGtleSk7IH1cbiAgICAgIGlmIChzZXF1ZW5jZUFuaW1zKHMpLnNvbWUoKGEpID0+IGEubnVtTG9jYWxIaWVyYXJjaHkpKSBjb3VudCgnaGlcdTAwRTlyYXJjaGllIGxvY2FsZScsIGAke20ucGF0aH06JHtzLmRlc2MubmFtZX1gKTtcbiAgICAgIGlmIChzLmRlc2MubnVtSWtSdWxlcyB8fCBzLmRlc2MubnVtSWtMb2NrcykgY291bnQoJ3NcdTAwRTlxdWVuY2UgYXZlYyBJSycsIGAke20ucGF0aH06JHtzLmRlc2MubmFtZX1gKTtcbiAgICAgIGZvciAoY29uc3QgYyBvZiBbMCwgMC4zNywgMV0pIHtcbiAgICAgICAgcG9zZS5ldmFsdWF0ZShzLCBjLCAwKTtcbiAgICAgICAgaWYgKHBvc2UuYm9uZVRvTW9kZWwuc29tZSgoeCkgPT4gIU51bWJlci5pc0Zpbml0ZSh4KSB8fCBNYXRoLmFicyh4KSA+IDIwMDAwKSkgeyBjb3VudCgnISEgcG9zZSBhYmVycmFudGUnLCBgJHttLnBhdGh9OiR7cy5kZXNjLm5hbWV9QCR7Y31gKTsgYnJlYWs7IH1cbiAgICAgIH1cbiAgICB9XG4gICAgZm9yIChjb25zdCBiIG9mIG1kbC5ib25lcykgaWYgKGIucHJvY1R5cGUpIGNvdW50KGBvcyBwcm9jXHUwMEU5ZHVyYWwgdHlwZSAke2IucHJvY1R5cGV9YCwgbS5wYXRoKTtcbiAgICBpZiAobWRsLm51bUZsZXhDb250cm9sbGVycykgY291bnQoJ2F2ZWMgZmxleGVzJywgbS5wYXRoKTtcbiAgICBjb25zdCBtYXRzID0gYXdhaXQgbmV3IE1hdGVyaWFsTGlicmFyeShmaWxlcywgbS5yZWYpLmxvYWRBbGwobWRsKTtcbiAgICBmb3IgKGNvbnN0IG1hdCBvZiBtYXRzKSB7XG4gICAgICBjb3VudChgdm10ICR7bWF0LnN0YXR1c31gLCBgJHttLnBhdGh9IFx1MjE5MiAke21hdC5uYW1lfWApO1xuICAgICAgaWYgKG1hdC52bXQpIGNvdW50KGBzaGFkZXIgJHttYXQudm10LnNoYWRlci50b0xvd2VyQ2FzZSgpfWAsIG0ucGF0aCk7XG4gICAgICBmb3IgKGNvbnN0IHQgb2YgbWF0LnRleHR1cmVzKSB7XG4gICAgICAgIGNvdW50KGB2dGYgJHt0LnRleHR1cmUuc3RhdHVzfWAsIGAke20ucGF0aH0gXHUyMTkyICR7dC50ZXh0dXJlLnBhdGh9ICR7dC50ZXh0dXJlLmVycm9yfWApO1xuICAgICAgICBpZiAodC50ZXh0dXJlLmRhdGEgJiYgIWRlY29kZWQuaGFzKHQudGV4dHVyZS5wYXRoKSkge1xuICAgICAgICAgIGRlY29kZWQuYWRkKHQudGV4dHVyZS5wYXRoKTsgZm9ybWF0cy5hZGQodC50ZXh0dXJlLmluZm8hLmZvcm1hdE5hbWUpO1xuICAgICAgICAgIHRyeSB7IGRlY29kZVZ0Zih0LnRleHR1cmUuZGF0YSwgdC50ZXh0dXJlLnBhdGgsIDAsIDY0KTsgfSBjYXRjaCAoZSkgeyBjb3VudCgnISEgdnRmIGRcdTAwRTljb2RhZ2UnLCBgJHt0LnRleHR1cmUucGF0aH0gJHsoZSBhcyBFcnJvcikubWVzc2FnZX1gKTsgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuICB9IGNhdGNoIChlKSB7IGNvdW50KGBcdTAwQzlDSEVDICR7KGUgYXMgeyB0aXRsZT86IHN0cmluZyB9KS50aXRsZSA/PyAoZSBhcyBFcnJvcikuc3RhY2s/LnNsaWNlKDAsIDIwMCl9YCwgYCR7bS5wYXRofSA6ICR7KGUgYXMgRXJyb3IpLm1lc3NhZ2V9YCk7IH1cbn1cbmNvbnNvbGUubG9nKGBQYXJ0aWUgJHtwYXJ0fS8ke3RvdGFsfSA6ICR7bGlzdC5sZW5ndGh9IHN1ciAke2FsbC5sZW5ndGh9IG1vZFx1MDBFOGxlcywgJHtkZWNvZGVkLnNpemV9IHRleHR1cmVzIDsgZm9ybWF0cyAke1suLi5mb3JtYXRzXS5qb2luKCcsICcpfWApO1xuZm9yIChjb25zdCBbaywgdl0gb2YgWy4uLnRhbGx5XS5zb3J0KCkpIGNvbnNvbGUubG9nKGAgICR7U3RyaW5nKHYpLnBhZFN0YXJ0KDYpfSAgJHtrfSR7c2FtcGxlcy5oYXMoaykgPyBgICAgZXguICR7c2FtcGxlcy5nZXQoayl9YCA6ICcnfWApO1xuIl0sCiAgIm1hcHBpbmdzIjogIjtBQUNBLFlBQVksUUFBUTtBQUNwQixTQUFTLFlBQVksZ0JBQWdCO0FBQ3JDLFlBQVksVUFBVTs7O0FDRmYsSUFBTSxhQUFOLGNBQXlCLE1BQU07QUFBQSxFQUNwQyxZQUNXLE9BQ1QsU0FDUyxPQUFPLElBQ2hCO0FBQ0EsVUFBTSxPQUFPO0FBSko7QUFFQTtBQUdULFNBQUssT0FBTztBQUFBLEVBQ2Q7QUFBQSxFQU5XO0FBQUEsRUFFQTtBQUtiOzs7QUNSQSxJQUFNLFFBQVEsSUFBSSxZQUFZLGNBQWM7QUFHckMsSUFBTSxlQUFOLE1BQW1CO0FBQUEsRUFJeEIsWUFDVyxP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QUFJLElBQUksSUFBSSxJQUFJLElBQUksSUFBSTtBQUNsQyxNQUFJLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJO0FBQ3RDLE1BQUksS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJO0FBQ2xDLE1BQUksS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJO0FBQ2xDLE1BQUksS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJO0FBQ2xDLE1BQUksS0FBSyxFQUFFLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJLElBQUk7QUFDdkMsTUFBSSxLQUFLLENBQUMsSUFBSSxFQUFFLEVBQUU7QUFBSSxNQUFJLEtBQUssQ0FBQyxJQUFJLEVBQUUsS0FBSyxDQUFDO0FBQUksTUFBSSxLQUFLLEVBQUUsSUFBSSxFQUFFLEtBQUssQ0FBQztBQUN6RTtBQUdPLFNBQVMsVUFBVSxHQUFhLEdBQTZDO0FBQ2xGLFFBQU0sTUFBTSxFQUFFLENBQUMsR0FBSSxNQUFNLEVBQUUsSUFBSSxDQUFDLEdBQUksTUFBTSxFQUFFLElBQUksQ0FBQztBQUNqRCxRQUFNLE1BQU0sRUFBRSxJQUFJLENBQUMsR0FBSSxNQUFNLEVBQUUsSUFBSSxDQUFDLEdBQUksTUFBTSxFQUFFLElBQUksQ0FBQztBQUNyRCxRQUFNLE1BQU0sRUFBRSxJQUFJLENBQUMsR0FBSSxNQUFNLEVBQUUsSUFBSSxDQUFDLEdBQUksTUFBTSxFQUFFLElBQUksRUFBRTtBQUN0RCxRQUFNLElBQUksTUFBTSxNQUFNO0FBQ3RCLE1BQUksSUFBSSxHQUFHO0FBQ1QsVUFBTUMsS0FBSSxLQUFLLEtBQUssSUFBSSxDQUFDLElBQUk7QUFDN0IsV0FBTyxFQUFFLE1BQU0sT0FBT0EsS0FBSSxNQUFNLE9BQU9BLEtBQUksTUFBTSxPQUFPQSxJQUFHQSxLQUFJLENBQUM7QUFBQSxFQUNsRTtBQUNBLE1BQUksTUFBTSxPQUFPLE1BQU0sS0FBSztBQUMxQixVQUFNQSxLQUFJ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SUFDMUMsS0FBSztBQUFHLGNBQVEsR0FBRyxHQUFHLEdBQUcsR0FBRyxFQUFFO0FBQUc7QUFBQSxJQUNqQyxLQUFLO0FBQUcsY0FBUSxHQUFHLEdBQUcsR0FBRyxHQUFHLENBQUM7QUFBRztBQUFBLElBQ2hDLEtBQUs7QUFBRyxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsSUFBSyxLQUFJLEdBQUcsS0FBSyxLQUFLLEtBQUssRUFBRSxDQUFDLENBQUU7QUFBRztBQUFBLElBQ2xFLEtBQUs7QUFBSSxjQUFRLEdBQUcsR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUFHO0FBQUEsSUFDakMsS0FBSztBQUFJLGNBQVEsR0FBRyxHQUFHLEdBQUcsR0FBRyxDQUFDO0FBQUc7QUFBQSxJQUNqQyxLQUFLO0FBQUksY0FBUSxHQUFHLEdBQUcsR0FBRyxHQUFHLEVBQUU7QUFBRztBQUFBLElBQ2xDLEtBQUs7QUFBRyxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUFFLGNBQU0sSUFBSSxFQUFFLFVBQVUsSUFBSSxHQUFHLElBQUk7QUFBRyxZQUFJLEdBQUcsS0FBSyxJQUFJLEVBQUUsR0FBRyxJQUFLLEtBQUssSUFBSyxFQUFFLEdBQUcsS0FBSyxLQUFLLEVBQUUsR0FBRyxHQUFHO0FBQUEsTUFBRztBQUFFO0FBQUEsSUFDMUksS0FBSztBQUFJLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQUUsY0FBTSxJQUFJLEVBQUUsVUFBVSxJQUFJLEdBQUcsSUFBSTtBQUFHLFlBQUksR0FBRyxLQUFLLEtBQUssRUFBRSxHQUFHLElBQUssS0FBSyxJQUFLLEVBQUUsR0FBRyxLQUFLLElBQUksRUFBRSxHQUFHLEdBQUc7QUFBQSxNQUFHO0FBQUU7QUFBQSxJQUMzSSxLQUFLO0FBQUEsSUFBSSxLQUFLO0FBQUksZUFBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFBRSxjQUFNLElBQUksRUFBRSxVQUFVLElBQUksR0FBRyxJQUFJO0FBQUcsWUFBSSxHQUFHLEtBQU0sS0FBSyxLQUFNLEVBQUUsR0FBRyxLQUFNLEtBQUssSUFBSyxFQUFFLEdBQUcsS0FBSyxJQUFJLEVBQUUsR0FBRyxXQUFXLE1BQU0sS0FBSyxLQUFLLE1BQU0sQ0FBQztBQUFBLE1BQUc7QUFBRTtBQUFBLElBQzNMLEtBQUs7QUFBSSxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUFFLGNBQU0sSUFBSSxFQUFFLFVBQVUsSUFBSSxHQUFHLElBQUk7QUFBRyxZQUFJLElBQUssS0FBSyxJQUFLLE1BQU0sS0FBTSxLQUFLLElBQUssTUFBTSxLQUFLLElBQUksTUFBTSxLQUFLLEtBQUssTUFBTSxFQUFFO0FBQUEsTUFBRztBQUFFO0FBQUEsSUFDaEssS0FBSztBQUFJLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxJQUFLLEtBQUksR0FBRyxFQUFFLFFBQVEsSUFBSSxDQUFDLElBQUksS0FBSyxFQUFFLFFBQVEsSUFBSSxJQUFJLENBQUMsSUFBSSxLQUFLLEtBQUssR0FBRztBQUFHO0FBQUEsSUFDM0csS0FBSztBQUFBLElBQUksS0FBSztBQUFJLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxJQUFLLEtBQUksR0FBRyxFQUFFLFFBQVEsSUFBSSxDQUFDLElBQUksS0FBSyxFQUFFLFFBQVEsSUFBSSxJQUFJLENBQUMsSUFBSSxLQUFLLEVBQUUsUUFBUSxJQUFJLElBQUksQ0FBQyxJQUFJLEtBQUssR0FBRztBQUFHO0FBQUEsSUFDM0ksS0FBSztBQUFJLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxJQUFLLEtBQUksR0FBRyxFQUFFLElBQUksSUFBSSxDQUFDLEdBQUksRUFBRSxJQUFJLElBQUksQ0FBQyxHQUFJLEVBQUUsSUFBSSxJQUFJLENBQUMsR0FBSSxFQUFFLElBQUksSUFBSSxDQUFDLENBQUU7QUFBRztBQUFBLElBQ3pHLEtBQUs7QUFBSSxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUFFLGNBQU0sSUFBSSxDQUFDLE1BQXNCLE1BQU0sS0FBSyxJQUFJLEdBQUcsS0FBSyxFQUFFLFVBQVUsSUFBSSxJQUFJLElBQUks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LEVBQVksT0FBTyxNQUFNLEdBQUcsR0FBRyxDQUFDLElBQUksR0FBRyxFQUFFLElBQUksTUFBTyxFQUFZLE9BQU8sRUFBRTtBQUFBLEVBQUc7QUFDL0k7QUFDQSxRQUFRLElBQUksVUFBVSxJQUFJLElBQUksS0FBSyxNQUFNLEtBQUssTUFBTSxRQUFRLElBQUksTUFBTSxnQkFBYSxRQUFRLElBQUksdUJBQXVCLENBQUMsR0FBRyxPQUFPLEVBQUUsS0FBSyxJQUFJLENBQUMsRUFBRTtBQUMvSSxXQUFXLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxHQUFHLEtBQUssRUFBRSxLQUFLLEVBQUcsU0FBUSxJQUFJLEtBQUssT0FBTyxDQUFDLEVBQUUsU0FBUyxDQUFDLENBQUMsS0FBSyxDQUFDLEdBQUcsUUFBUSxJQUFJLENBQUMsSUFBSSxVQUFVLFFBQVEsSUFBSSxDQUFDLENBQUMsS0FBSyxFQUFFLEVBQUU7IiwKICAibmFtZXMiOiBbImNvdW50IiwgInBhcnQiLCAiZ2FtZVBhdGgiLCAicGFpciIsICJsaXN0IiwgImNvdW50IiwgInRvdGFsIiwgImNvdW50IiwgImNvdW50IiwgImZpbGVzIiwgImExIiwgImEyIiwgInMiLCAiYTEiLCAidG90YWwiLCAibyIsICJpIiwgInNwYW4iLCAidG90YWwiLCAicGF0aCIsICJhIl0KfQo=
