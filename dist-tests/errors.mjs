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
  table(offset, count, stride) {
    if (count === 0) return 0;
    this.need(offset, count * stride);
    return count;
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
    const part = this.file.replace(/_dir\.vpk$/i, `_${String(e.archive).padStart(3, "0")}.vpk`);
    const h = await fs.open(part, "r");
    try {
      const { bytesRead } = await h.read(out, e.preloadLength, e.length, e.offset);
      if (bytesRead !== e.length) throw new ModelError("Archive du jeu incompl\xE8te", `${path.basename(part)} est tronqu\xE9e.`, "V\xE9rifiez l\u2019int\xE9grit\xE9 des fichiers du jeu dans Steam.");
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
      const lists = await Promise.all(roots.map(async (root) => (await findFiles(path.join(root, "materials"), /\.vtf$/i, 5e4)).map((f2) => ({ path: toGame(path.relative(root, f2)), ref: { kind: "disk", path: f2 }, origin: root }))));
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
function range(n, f2) {
  return Array.from({ length: n }, (_, i) => f2(i));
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
  const pair = (o) => [r.i32(o), r.i32(o + 4)];
  const list = (o, stride, f2) => {
    const [n, at] = pair(o);
    r.table(at, n, stride);
    return range(n, (i) => f2(at + i * stride, i));
  };
  const bones = list(156, 216, (o, index) => ({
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
  const hitboxSets = list(172, 12, (o) => {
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
  const animations = list(180, 100, (o) => ({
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
  const sequences = list(188, 212, (o) => {
    const groupSize = pair(o + 68);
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
      paramIndex: pair(o + 76),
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
  const textures = list(204, 64, (o) => ({ name: gamePath(r.cstr(o + r.i32(o))) }));
  const textureDirs = list(212, 4, (o) => gamePath(r.cstr(r.i32(o))));
  const numRef = r.i32(220), numFam = r.i32(224), skinAt = r.i32(228);
  r.table(skinAt, numRef * numFam, 2);
  const skins = range(numFam, (f2) => range(numRef, (i) => r.i16(skinAt + (f2 * numRef + i) * 2)));
  const bodyParts = list(232, 16, (o) => {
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
  const attachments = list(240, 92, (o) => ({ name: r.cstr(o + r.i32(o)), bone: r.i32(o + 8), local: r.floats(o + 12, 12) }));
  const poseParameters = list(300, 20, (o) => ({ name: r.cstr(o + r.i32(o)), start: r.f32(o + 8), end: r.f32(o + 12), loop: r.f32(o + 16) }));
  const includeModels = list(336, 8, (o) => gamePath(r.cstr(o + r.i32(o + 4))));
  const [numBlocks, blockAt] = pair(352);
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
  const count = runs.reduce((n, run) => n + run[1], 0);
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), uvs = new Float32Array(count * 2);
  const boneIndices = new Uint8Array(count * 4), boneWeights = new Float32Array(count * 4);
  const hasTangents = tangentAt > 0 && tangentAt < r.length;
  const tangents = hasTangents ? new Float32Array(count * 4) : null;
  const sourceIndex = new Uint32Array(count);
  let v = 0;
  for (const [source, n] of runs) {
    r.need(vertexAt + source * 48, n * 48);
    if (hasTangents) r.need(tangentAt + source * 16, n * 16);
    for (let i = 0; i < n; i++, v++) {
      const o = vertexAt + (source + i) * 48;
      sourceIndex[v] = source + i;
      const influences = Math.min(3, r.view.getUint8(o + 15));
      let total = 0;
      for (let k = 0; k < influences; k++) {
        const w = r.view.getFloat32(o + k * 4, true);
        boneWeights[v * 4 + k] = w;
        boneIndices[v * 4 + k] = r.view.getUint8(o + 12 + k);
        total += w;
      }
      if (total > 0) for (let k = 0; k < influences; k++) boneWeights[v * 4 + k] /= total;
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
  return { version, checksum: r.u32(8), numLods, lodVertexCounts, count, positions, normals, uvs, tangents, boneIndices, boneWeights, sourceIndex, vertexStart: vertexAt };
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
function readMesh(r, at, count, groupSize, stripSize) {
  r.table(at, count, groupSize);
  const out = [];
  for (let g = 0; g < count; g++) {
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
  const headerSize = r.i32(0), count = r.i32(8);
  if (headerSize !== 16 || count < 0 || count > 4096) throw new ModelError("Fichier physique illisible", `${label} n\u2019est pas un fichier PHY valide.`);
  const solids = [];
  let at = headerSize;
  for (let i = 0; i < count; i++) {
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
  const files = [], diagnostics = [];
  const record = (kind, h, name, optional, note = "", status = h ? "ok" : "absent") => {
    files.push({ kind, name: h ? refName(h.ref) : name, path: h ? refPath(h.ref) : "", size: h?.data.length ?? 0, status, optional, note });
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
    for (const [f2, h] of [[vvd, vvdHit], [vtx, vtxHit]]) {
      if (f2.checksum !== mdl.checksum) {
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
  return { ref, mdl, vvd, vtx, phy, animSources, files, diagnostics };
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

// tests/errors.ts
var f = new GameFiles();
for (const x of ["manque/afro", "tronque/afro", "texte", "cs16", "vvdcoupe/afro", "absent", "plat/afro"]) {
  const ref = { kind: "disk", path: `${process.argv[2]}/${x}.mdl` };
  try {
    const m = await loadModel(f, ref);
    const mats = await new MaterialLibrary(f, ref).loadAll(m.mdl);
    console.log(x, "OK", m.mdl.name, mats.map((k) => `${k.name}:${k.status}`));
  } catch (e) {
    console.log(x, "\u2192", e instanceof ModelError ? `${e.title} | ${e.message} | ${e.hint}` : `NON G\xC9R\xC9 ${e.stack}`);
  }
}
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL21haW4vZ2FtZUZpbGVzLnRzIiwgIi4uL3NyYy9jb3JlL2Vycm9ycy50cyIsICIuLi9zcmMvY29yZS9iaW5hcnkudHMiLCAiLi4vc3JjL2NvcmUva2V5dmFsdWVzLnRzIiwgIi4uL3NyYy9jb3JlL3Zway50cyIsICIuLi9zcmMvY29yZS9tZGwudHMiLCAiLi4vc3JjL2NvcmUvdnZkLnRzIiwgIi4uL3NyYy9jb3JlL3Z0eC50cyIsICIuLi9zcmMvY29yZS9waHkudHMiLCAiLi4vc3JjL2NvcmUvcHJvdmlkZXIudHMiLCAiLi4vc3JjL2NvcmUvbW9kZWwudHMiLCAiLi4vc3JjL2NvcmUvdm10LnRzIiwgIi4uL3NyYy9jb3JlL3Z0Zi50cyIsICIuLi9zcmMvdGV4dHVyZXMvbWF0ZXJpYWxzLnRzIiwgIi4uL3Rlc3RzL2Vycm9ycy50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiLyoqIFN5c3RcdTAwRThtZSBkZSBmaWNoaWVycyBkdSBqZXUgOiBhcmNoaXZlcyBWUEsgZXQgZG9zc2llcnMsIGRhbnMgbCdvcmRyZSBkZSByZWNoZXJjaGUgZGUgZ2FtZWluZm8udHh0LiAqL1xuaW1wb3J0ICogYXMgZnMgZnJvbSAnbm9kZTpmcy9wcm9taXNlcyc7XG5pbXBvcnQgeyBleGlzdHNTeW5jLCBzdGF0U3luYyB9IGZyb20gJ25vZGU6ZnMnO1xuaW1wb3J0ICogYXMgcGF0aCBmcm9tICdub2RlOnBhdGgnO1xuaW1wb3J0IHsgZGVjb2RlVGV4dCB9IGZyb20gJy4uL2NvcmUvYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuLi9jb3JlL2Vycm9ycy50cyc7XG5pbXBvcnQgeyBwYXJzZUtleVZhbHVlcywgdHlwZSBLZXlWYWx1ZXMgfSBmcm9tICcuLi9jb3JlL2tleXZhbHVlcy50cyc7XG5pbXBvcnQgdHlwZSB7IEZpbGVIaXQsIEZpbGVQcm92aWRlciwgRmlsZVJlZiB9IGZyb20gJy4uL2NvcmUvcHJvdmlkZXIudHMnO1xuaW1wb3J0IHsgcGFyc2VWcGtJbmRleCwgVlBLX0lOX0RJUiwgdHlwZSBWcGtJbmRleCB9IGZyb20gJy4uL2NvcmUvdnBrLnRzJztcblxuaW1wb3J0IHR5cGUgeyBUZXh0dXJlTWF0Y2ggfSBmcm9tICcuL2FwaS50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZU1vZGVsIHsgcGF0aDogc3RyaW5nOyBvcmlnaW46IHN0cmluZzsgcmVmOiBGaWxlUmVmOyB9XG5cbmNvbnN0IGNoaWxkID0gKGt2OiBLZXlWYWx1ZXMsIGtleTogc3RyaW5nKTogS2V5VmFsdWVzID0+IChrdi5maW5kKChlKSA9PiBlWzBdLnRvTG93ZXJDYXNlKCkgPT09IGtleS50b0xvd2VyQ2FzZSgpICYmIHR5cGVvZiBlWzFdICE9PSAnc3RyaW5nJyk/LlsxXSBhcyBLZXlWYWx1ZXMpID8/IFtdO1xuY29uc3QgaXNEaXIgPSAocDogc3RyaW5nKTogYm9vbGVhbiA9PiB7IHRyeSB7IHJldHVybiBzdGF0U3luYyhwKS5pc0RpcmVjdG9yeSgpOyB9IGNhdGNoIHsgcmV0dXJuIGZhbHNlOyB9IH07XG5jb25zdCB0b0dhbWUgPSAocDogc3RyaW5nKTogc3RyaW5nID0+IHAudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmV4cG9ydCBjbGFzcyBWcGtBcmNoaXZlIHtcbiAgcHJpdmF0ZSBjb25zdHJ1Y3RvcihyZWFkb25seSBmaWxlOiBzdHJpbmcsIHByaXZhdGUgcmVhZG9ubHkgaW5kZXg6IFZwa0luZGV4LCBwcml2YXRlIHJlYWRvbmx5IGRpcjogVWludDhBcnJheSkge31cblxuICBzdGF0aWMgYXN5bmMgb3BlbihmaWxlOiBzdHJpbmcpOiBQcm9taXNlPFZwa0FyY2hpdmU+IHtcbiAgICBjb25zdCBkaXIgPSBhd2FpdCBmcy5yZWFkRmlsZShmaWxlKTtcbiAgICByZXR1cm4gbmV3IFZwa0FyY2hpdmUoZmlsZSwgcGFyc2VWcGtJbmRleChkaXIsIHBhdGguYmFzZW5hbWUoZmlsZSkpLCBkaXIpO1xuICB9XG4gIGhhcyhwOiBzdHJpbmcpOiBib29sZWFuIHsgcmV0dXJuIHRoaXMuaW5kZXguZW50cmllcy5oYXMocCk7IH1cbiAgcGF0aHMoKTogSXRlcmFibGU8c3RyaW5nPiB7IHJldHVybiB0aGlzLmluZGV4LmVudHJpZXMua2V5cygpOyB9XG5cbiAgYXN5bmMgcmVhZChwOiBzdHJpbmcpOiBQcm9taXNlPFVpbnQ4QXJyYXkgfCBudWxsPiB7XG4gICAgY29uc3QgZSA9IHRoaXMuaW5kZXguZW50cmllcy5nZXQocCk7XG4gICAgaWYgKCFlKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBvdXQgPSBuZXcgVWludDhBcnJheShlLnByZWxvYWRMZW5ndGggKyBlLmxlbmd0aCk7XG4gICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShlLnByZWxvYWRPZmZzZXQsIGUucHJlbG9hZE9mZnNldCArIGUucHJlbG9hZExlbmd0aCkpO1xuICAgIGlmIChlLmxlbmd0aCA9PT0gMCkgcmV0dXJuIG91dDtcbiAgICBpZiAoZS5hcmNoaXZlID09PSBWUEtfSU5fRElSKSB7XG4gICAgICBjb25zdCBhdCA9IHRoaXMuaW5kZXguZGF0YU9mZnNldCArIGUub2Zmc2V0O1xuICAgICAgb3V0LnNldCh0aGlzLmRpci5zdWJhcnJheShhdCwgYXQgKyBlLmxlbmd0aCksIGUucHJlbG9hZExlbmd0aCk7XG4gICAgICByZXR1cm4gb3V0O1xuICAgIH1cbiAgICBjb25zdCBwYXJ0ID0gdGhpcy5maWxlLnJlcGxhY2UoL19kaXJcXC52cGskL2ksIGBfJHtTdHJpbmcoZS5hcmNoaXZlKS5wYWRTdGFydCgzLCAnMCcpfS52cGtgKTtcbiAgICBjb25zdCBoID0gYXdhaXQgZnMub3BlbihwYXJ0LCAncicpO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB7IGJ5dGVzUmVhZCB9ID0gYXdhaXQgaC5yZWFkKG91dCwgZS5wcmVsb2FkTGVuZ3RoLCBlLmxlbmd0aCwgZS5vZmZzZXQpO1xuICAgICAgaWYgKGJ5dGVzUmVhZCAhPT0gZS5sZW5ndGgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdBcmNoaXZlIGR1IGpldSBpbmNvbXBsXHUwMEU4dGUnLCBgJHtwYXRoLmJhc2VuYW1lKHBhcnQpfSBlc3QgdHJvbnF1XHUwMEU5ZS5gLCAnVlx1MDBFOXJpZmlleiBsXHUyMDE5aW50XHUwMEU5Z3JpdFx1MDBFOSBkZXMgZmljaGllcnMgZHUgamV1IGRhbnMgU3RlYW0uJyk7XG4gICAgfSBmaW5hbGx5IHsgYXdhaXQgaC5jbG9zZSgpOyB9XG4gICAgcmV0dXJuIG91dDtcbiAgfVxufVxuXG50eXBlIE1vdW50ID0geyBraW5kOiAndnBrJzsgYXJjaGl2ZTogVnBrQXJjaGl2ZSB9IHwgeyBraW5kOiAnZGlyJzsgcm9vdDogc3RyaW5nIH07XG5cbmV4cG9ydCBjbGFzcyBHYW1lRmlsZXMgaW1wbGVtZW50cyBGaWxlUHJvdmlkZXIge1xuICBwcml2YXRlIG1vdW50czogTW91bnRbXSA9IFtdO1xuICBwcml2YXRlIHVzZXJSb290czogc3RyaW5nW10gPSBbXTtcbiAgLyoqIFByb2JsXHUwMEU4bWVzIHJlbmNvbnRyXHUwMEU5cyBlbiBvdXZyYW50IGxlcyBhcmNoaXZlcyBkdSBqZXUuICovXG4gIHdhcm5pbmdzOiBzdHJpbmdbXSA9IFtdO1xuICBnYW1lRGlyID0gJyc7XG5cbiAgLyoqIERvc3NpZXJzIHN1cHBsXHUwMEU5bWVudGFpcmVzIGRlIGwndXRpbGlzYXRldXIsIGZvdWlsbFx1MDBFOXMgY29tbWUgZGVzIGNvbnRlbnVzIGRlIGpldS4gKi9cbiAgc2V0VXNlclJvb3RzKHJvb3RzOiBzdHJpbmdbXSk6IHZvaWQgeyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLnVzZXJSb290cyA9IHJvb3RzLmZpbHRlcigocikgPT4gaXNEaXIocGF0aC5qb2luKHIsICdtYXRlcmlhbHMnKSkgfHwgaXNEaXIocGF0aC5qb2luKHIsICdtb2RlbHMnKSkpOyB9XG5cbiAgLyoqIEFjY2VwdGUgbGUgZG9zc2llciBkJ2luc3RhbGxhdGlvbiBvdSBzb24gc291cy1kb3NzaWVyIFx1MDBBQiBjc3RyaWtlIFx1MDBCQi4gUmVudm9pZSBsZSBkb3NzaWVyIG5vcm1hbGlzXHUwMEU5LCBvdSBudWxsLiAqL1xuICBzdGF0aWMgbm9ybWFsaXplR2FtZURpcihkaXI6IHN0cmluZyk6IHN0cmluZyB8IG51bGwge1xuICAgIGZvciAoY29uc3QgZCBvZiBbZGlyLCBwYXRoLmRpcm5hbWUoZGlyKV0pIGlmIChleGlzdHNTeW5jKHBhdGguam9pbihkLCAnY3N0cmlrZScsICdnYW1laW5mby50eHQnKSkpIHJldHVybiBkO1xuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgYXN5bmMgbW91bnRHYW1lKGRpcjogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5tb3VudHMgPSBbXTsgdGhpcy53YXJuaW5ncyA9IFtdOyB0aGlzLmxvb3NlVGV4dHVyZXMgPSBudWxsOyB0aGlzLmdhbWVEaXIgPSBkaXI7XG4gICAgaWYgKCFkaXIpIHJldHVybjtcbiAgICBjb25zdCBtb2QgPSBwYXRoLmpvaW4oZGlyLCAnY3N0cmlrZScpO1xuICAgIGNvbnN0IGluZm8gPSBwYXJzZUtleVZhbHVlcyhkZWNvZGVUZXh0KGF3YWl0IGZzLnJlYWRGaWxlKHBhdGguam9pbihtb2QsICdnYW1laW5mby50eHQnKSkpKTtcbiAgICBjb25zdCBzZWFyY2hQYXRocyA9IGNoaWxkKGNoaWxkKGNoaWxkKGluZm8sICdHYW1lSW5mbycpLCAnRmlsZVN5c3RlbScpLCAnU2VhcmNoUGF0aHMnKTtcbiAgICBjb25zdCBzZWVuID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gICAgY29uc3QgbW91bnREaXIgPSAocm9vdDogc3RyaW5nKTogdm9pZCA9PiB7IGlmICghc2Vlbi5oYXMocm9vdC50b0xvd2VyQ2FzZSgpKSAmJiBpc0Rpcihyb290KSkgeyBzZWVuLmFkZChyb290LnRvTG93ZXJDYXNlKCkpOyB0aGlzLm1vdW50cy5wdXNoKHsga2luZDogJ2RpcicsIHJvb3QgfSk7IH0gfTtcbiAgICBjb25zdCBtb3VudFZwayA9IGFzeW5jIChmaWxlOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICAgIGNvbnN0IHJlYWwgPSBleGlzdHNTeW5jKGZpbGUpID8gZmlsZSA6IGZpbGUucmVwbGFjZSgvXFwudnBrJC9pLCAnX2Rpci52cGsnKTtcbiAgICAgIGlmIChzZWVuLmhhcyhyZWFsLnRvTG93ZXJDYXNlKCkpIHx8ICFleGlzdHNTeW5jKHJlYWwpKSByZXR1cm47XG4gICAgICBzZWVuLmFkZChyZWFsLnRvTG93ZXJDYXNlKCkpO1xuICAgICAgdHJ5IHsgdGhpcy5tb3VudHMucHVzaCh7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiBhd2FpdCBWcGtBcmNoaXZlLm9wZW4ocmVhbCkgfSk7IH1cbiAgICAgIGNhdGNoIChlKSB7IHRoaXMud2FybmluZ3MucHVzaChgJHtwYXRoLmJhc2VuYW1lKHJlYWwpfSA6ICR7ZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpfWApOyB9XG4gICAgfTtcbiAgICBmb3IgKGNvbnN0IFssIHZhbHVlXSBvZiBzZWFyY2hQYXRocykge1xuICAgICAgaWYgKHR5cGVvZiB2YWx1ZSAhPT0gJ3N0cmluZycpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgcCA9IHZhbHVlLmluY2x1ZGVzKCd8Z2FtZWluZm9fcGF0aHwnKSA/IHBhdGguam9pbihtb2QsIHZhbHVlLnJlcGxhY2UoJ3xnYW1laW5mb19wYXRofCcsICcnKSkgOiBwYXRoLmpvaW4oZGlyLCB2YWx1ZS5yZXBsYWNlKCd8YWxsX3NvdXJjZV9lbmdpbmVfcGF0aHN8JywgJycpKTtcbiAgICAgIGlmIChwLmVuZHNXaXRoKCcqJykpIHtcbiAgICAgICAgY29uc3QgcGFyZW50ID0gcGF0aC5kaXJuYW1lKHApO1xuICAgICAgICBpZiAoIWlzRGlyKHBhcmVudCkpIGNvbnRpbnVlO1xuICAgICAgICBmb3IgKGNvbnN0IGUgb2YgKGF3YWl0IGZzLnJlYWRkaXIocGFyZW50LCB7IHdpdGhGaWxlVHlwZXM6IHRydWUgfSkpLnNvcnQoKGEsIGIpID0+IGEubmFtZS5sb2NhbGVDb21wYXJlKGIubmFtZSkpKSB7XG4gICAgICAgICAgaWYgKGUuaXNEaXJlY3RvcnkoKSkgbW91bnREaXIocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgICAgZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KGUubmFtZSkgJiYgIS9fXFxkezN9XFwudnBrJC9pLnRlc3QoZS5uYW1lKSkgYXdhaXQgbW91bnRWcGsocGF0aC5qb2luKHBhcmVudCwgZS5uYW1lKSk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSBpZiAoL1xcLnZwayQvaS50ZXN0KHApKSBhd2FpdCBtb3VudFZwayhwKTtcbiAgICAgIGVsc2UgbW91bnREaXIocGF0aC5yZXNvbHZlKHApKTtcbiAgICB9XG4gIH1cblxuICBhc3luYyByZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdD4ge1xuICAgIGlmIChyZWYua2luZCA9PT0gJ2Rpc2snKSB7XG4gICAgICB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9XG4gICAgICBjYXRjaCAoZSkge1xuICAgICAgICBjb25zdCBjb2RlID0gKGUgYXMgTm9kZUpTLkVycm5vRXhjZXB0aW9uKS5jb2RlO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VOT0VOVCcpIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGludHJvdXZhYmxlJywgYCR7cmVmLnBhdGh9IG5cdTIwMTlleGlzdGUgcGx1cyBcdTAwRTAgY2V0IGVtcGxhY2VtZW50LmAsICdJbCBhIHBldXQtXHUwMEVBdHJlIFx1MDBFOXRcdTAwRTkgZFx1MDBFOXBsYWNcdTAwRTksIHJlbm9tbVx1MDBFOSBvdSBzdXBwcmltXHUwMEU5LicpO1xuICAgICAgICBpZiAoY29kZSA9PT0gJ0VBQ0NFUycgfHwgY29kZSA9PT0gJ0VQRVJNJyB8fCBjb2RlID09PSAnRUJVU1knKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignRmljaGllciBpbmFjY2Vzc2libGUnLCBgV2luZG93cyByZWZ1c2UgbGEgbGVjdHVyZSBkZSAke3JlZi5wYXRofS5gLCAnRmVybWV6IGxlIHByb2dyYW1tZSBxdWkgbFx1MjAxOXV0aWxpc2Ugb3Ugdlx1MDBFOXJpZmlleiB2b3MgZHJvaXRzIGRcdTIwMTlhY2NcdTAwRThzLicpO1xuICAgICAgICB0aHJvdyBlO1xuICAgICAgfVxuICAgIH1cbiAgICBjb25zdCBtID0gdGhpcy5tb3VudHMuZmluZCgoeCkgPT4geC5raW5kID09PSAndnBrJyAmJiB4LmFyY2hpdmUuZmlsZS50b0xvd2VyQ2FzZSgpID09PSByZWYuYXJjaGl2ZS50b0xvd2VyQ2FzZSgpKTtcbiAgICBjb25zdCBhcmNoaXZlID0gbT8ua2luZCA9PT0gJ3ZwaycgPyBtLmFyY2hpdmUgOiBleGlzdHNTeW5jKHJlZi5hcmNoaXZlKSA/IGF3YWl0IFZwa0FyY2hpdmUub3BlbihyZWYuYXJjaGl2ZSkgOiBudWxsO1xuICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBhcmNoaXZlPy5yZWFkKHRvR2FtZShyZWYucGF0aCkpO1xuICAgIGlmICghZGF0YSkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgaW50cm91dmFibGUnLCBgJHtyZWYucGF0aH0gblx1MjAxOWVzdCBwbHVzIHByXHUwMEU5c2VudCBkYW5zIGxlcyBhcmNoaXZlcyBkdSBqZXUuYCwgJ1ZcdTAwRTlyaWZpZXogbGUgZG9zc2llciBkZSBDb3VudGVyLVN0cmlrZTogU291cmNlIGRhbnMgbGVzIHBhcmFtXHUwMEU4dHJlcy4nKTtcbiAgICByZXR1cm4geyByZWYsIGRhdGEgfTtcbiAgfVxuXG4gIGFzeW5jIHNpYmxpbmcocmVmOiBGaWxlUmVmLCBuYW1lOiBzdHJpbmcpOiBQcm9taXNlPEZpbGVIaXQgfCBudWxsPiB7XG4gICAgY29uc3QgbmV4dDogRmlsZVJlZiA9IHJlZi5raW5kID09PSAnZGlzaycgPyB7IGtpbmQ6ICdkaXNrJywgcGF0aDogcGF0aC5qb2luKHBhdGguZGlybmFtZShyZWYucGF0aCksIG5hbWUpIH0gOiB7IGtpbmQ6ICd2cGsnLCBhcmNoaXZlOiByZWYuYXJjaGl2ZSwgcGF0aDogdG9HYW1lKHBhdGgucG9zaXguam9pbihwYXRoLnBvc2l4LmRpcm5hbWUocmVmLnBhdGgpLCBuYW1lKSkgfTtcbiAgICByZXR1cm4gdGhpcy50cnlSZWFkKG5leHQpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyB0cnlSZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+IHtcbiAgICBpZiAocmVmLmtpbmQgPT09ICdkaXNrJykgeyB0cnkgeyByZXR1cm4geyByZWYsIGRhdGE6IGF3YWl0IGZzLnJlYWRGaWxlKHJlZi5wYXRoKSB9OyB9IGNhdGNoIHsgcmV0dXJuIG51bGw7IH0gfVxuICAgIGNvbnN0IG0gPSB0aGlzLm1vdW50cy5maW5kKCh4KSA9PiB4LmtpbmQgPT09ICd2cGsnICYmIHguYXJjaGl2ZS5maWxlID09PSByZWYuYXJjaGl2ZSk7XG4gICAgaWYgKG0/LmtpbmQgIT09ICd2cGsnIHx8ICFtLmFyY2hpdmUuaGFzKHJlZi5wYXRoKSkgcmV0dXJuIG51bGw7XG4gICAgcmV0dXJuIHRoaXMucmVhZChyZWYpO1xuICB9XG5cbiAgLyoqIFJhY2luZXMgZGUgY29udGVudSBkXHUwMEU5ZHVpdGVzIGRlIGwnZW1wbGFjZW1lbnQgZHUgbW9kXHUwMEU4bGUgKGRvc3NpZXJzIGNvbnRlbmFudCBtb2RlbHMvIG91IG1hdGVyaWFscy8pLiAqL1xuICBwcml2YXRlIHN0YXRpYyBjb250ZXh0Um9vdHMocmVmOiBGaWxlUmVmKTogc3RyaW5nW10ge1xuICAgIGlmIChyZWYua2luZCAhPT0gJ2Rpc2snKSByZXR1cm4gW107XG4gICAgY29uc3Qgcm9vdHM6IHN0cmluZ1tdID0gW107XG4gICAgbGV0IGRpciA9IHBhdGguZGlybmFtZShyZWYucGF0aCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAxMjsgaSsrKSB7XG4gICAgICBjb25zdCBwYXJlbnQgPSBwYXRoLmRpcm5hbWUoZGlyKTtcbiAgICAgIGlmIChwYXRoLmJhc2VuYW1lKGRpcikudG9Mb3dlckNhc2UoKSA9PT0gJ21vZGVscycpIHJvb3RzLnB1c2gocGFyZW50KTtcbiAgICAgIGVsc2UgaWYgKGlzRGlyKHBhdGguam9pbihkaXIsICdtYXRlcmlhbHMnKSkpIHJvb3RzLnB1c2goZGlyKTtcbiAgICAgIGlmIChwYXJlbnQgPT09IGRpcikgYnJlYWs7XG4gICAgICBkaXIgPSBwYXJlbnQ7XG4gICAgfVxuICAgIHJldHVybiBbLi4ubmV3IFNldChyb290cyldO1xuICB9XG5cbiAgYXN5bmMgcmVzb2x2ZShnYW1lUGF0aDogc3RyaW5nLCBjb250ZXh0OiBGaWxlUmVmKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD4ge1xuICAgIGNvbnN0IHAgPSB0b0dhbWUoZ2FtZVBhdGgpO1xuICAgIGlmIChwLnNwbGl0KCcvJykuaW5jbHVkZXMoJy4uJykpIHJldHVybiBudWxsO1xuICAgIGZvciAoY29uc3Qgcm9vdCBvZiBbLi4uR2FtZUZpbGVzLmNvbnRleHRSb290cyhjb250ZXh0KSwgLi4udGhpcy51c2VyUm9vdHNdKSB7XG4gICAgICBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihyb290LCBwKSB9KTtcbiAgICAgIGlmIChoaXQpIHJldHVybiBoaXQ7XG4gICAgfVxuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLm1vdW50cykge1xuICAgICAgaWYgKG0ua2luZCA9PT0gJ3ZwaycpIHsgaWYgKG0uYXJjaGl2ZS5oYXMocCkpIHJldHVybiB0aGlzLnJlYWQoeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSk7IH1cbiAgICAgIGVsc2UgeyBjb25zdCBoaXQgPSBhd2FpdCB0aGlzLnRyeVJlYWQoeyBraW5kOiAnZGlzaycsIHBhdGg6IHBhdGguam9pbihtLnJvb3QsIHApIH0pOyBpZiAoaGl0KSByZXR1cm4gaGl0OyB9XG4gICAgfVxuICAgIC8vIERlcm5pZXIgcmVjb3VycyBwb3VyIGxlcyBhcmNoaXZlcyBkXHUwMEU5Y29tcHJlc3NcdTAwRTllcyBcdTAwQUIgXHUwMEUwIHBsYXQgXHUwMEJCIDogdGV4dHVyZXMgcG9zXHUwMEU5ZXMgXHUwMEUwIGNcdTAwRjR0XHUwMEU5IGR1IG1vZFx1MDBFOGxlLlxuICAgIGlmIChjb250ZXh0LmtpbmQgPT09ICdkaXNrJyAmJiAvXFwuKHZtdHx2dGYpJC8udGVzdChwKSkgcmV0dXJuIHRoaXMuc2libGluZyhjb250ZXh0LCBwYXRoLnBvc2l4LmJhc2VuYW1lKHApKTtcbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIHByaXZhdGUgbG9vc2VUZXh0dXJlczogUHJvbWlzZTxUZXh0dXJlTWF0Y2hbXT4gfCBudWxsID0gbnVsbDtcblxuICAvKiogUmVjaGVyY2hlIGRlcyB0ZXh0dXJlcyBwYXIgbm9tIGRhbnMgbGUgamV1IGV0IGxlcyBkb3NzaWVycyBham91dFx1MDBFOXMuICovXG4gIGFzeW5jIHNlYXJjaFRleHR1cmVzKHF1ZXJ5OiBzdHJpbmcsIGxpbWl0OiBudW1iZXIpOiBQcm9taXNlPFRleHR1cmVNYXRjaFtdPiB7XG4gICAgY29uc3Qgd29yZHMgPSB0b0dhbWUocXVlcnkpLnNwbGl0KC9cXHMrLykuZmlsdGVyKEJvb2xlYW4pLCBvdXQ6IFRleHR1cmVNYXRjaFtdID0gW107XG4gICAgaWYgKCF3b3Jkcy5sZW5ndGgpIHJldHVybiBvdXQ7XG4gICAgY29uc3QgYWRkID0gKHQ6IFRleHR1cmVNYXRjaCk6IHZvaWQgPT4geyBpZiAob3V0Lmxlbmd0aCA8IGxpbWl0ICYmIHdvcmRzLmV2ZXJ5KCh3KSA9PiB0LnBhdGguaW5jbHVkZXModykpKSBvdXQucHVzaCh0KTsgfTtcbiAgICB0aGlzLmxvb3NlVGV4dHVyZXMgPz89IChhc3luYyAoKSA9PiB7XG4gICAgICBjb25zdCByb290cyA9IFsuLi50aGlzLnVzZXJSb290cywgLi4udGhpcy5tb3VudHMuZmxhdE1hcCgobSkgPT4gKG0ua2luZCA9PT0gJ2RpcicgPyBbbS5yb290XSA6IFtdKSldO1xuICAgICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChyb290cy5tYXAoYXN5bmMgKHJvb3QpID0+IChhd2FpdCBmaW5kRmlsZXMocGF0aC5qb2luKHJvb3QsICdtYXRlcmlhbHMnKSwgL1xcLnZ0ZiQvaSwgNTAwMDApKS5tYXAoKGYpOiBUZXh0dXJlTWF0Y2ggPT4gKHsgcGF0aDogdG9HYW1lKHBhdGgucmVsYXRpdmUocm9vdCwgZikpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmIH0sIG9yaWdpbjogcm9vdCB9KSkpKTtcbiAgICAgIHJldHVybiBsaXN0cy5mbGF0KCk7XG4gICAgfSkoKTtcbiAgICAoYXdhaXQgdGhpcy5sb29zZVRleHR1cmVzKS5mb3JFYWNoKGFkZCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSBpZiAobS5raW5kID09PSAndnBrJykgZm9yIChjb25zdCBwIG9mIG0uYXJjaGl2ZS5wYXRocygpKSBpZiAocC5lbmRzV2l0aCgnLnZ0ZicpKSBhZGQoeyBwYXRoOiBwLCByZWY6IHsga2luZDogJ3ZwaycsIGFyY2hpdmU6IG0uYXJjaGl2ZS5maWxlLCBwYXRoOiBwIH0sIG9yaWdpbjogcGF0aC5iYXNlbmFtZShtLmFyY2hpdmUuZmlsZSkgfSk7XG4gICAgcmV0dXJuIG91dDtcbiAgfVxuXG4gIC8qKiBUb3VzIGxlcyBtb2RcdTAwRThsZXMgZHUgamV1IChhcmNoaXZlcyBldCBkb3NzaWVycyksIHNhbnMgZG91YmxvbnMuICovXG4gIGFzeW5jIGxpc3RNb2RlbHMoKTogUHJvbWlzZTxHYW1lTW9kZWxbXT4ge1xuICAgIGNvbnN0IG91dCA9IG5ldyBNYXA8c3RyaW5nLCBHYW1lTW9kZWw+KCk7XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW91bnRzKSB7XG4gICAgICBpZiAobS5raW5kID09PSAndnBrJykge1xuICAgICAgICBjb25zdCBvcmlnaW4gPSBwYXRoLmJhc2VuYW1lKG0uYXJjaGl2ZS5maWxlKS5yZXBsYWNlKC9fZGlyXFwudnBrJC9pLCAnLnZwaycpO1xuICAgICAgICBmb3IgKGNvbnN0IHAgb2YgbS5hcmNoaXZlLnBhdGhzKCkpIGlmIChwLmVuZHNXaXRoKCcubWRsJykgJiYgIW91dC5oYXMocCkpIG91dC5zZXQocCwgeyBwYXRoOiBwLCBvcmlnaW4sIHJlZjogeyBraW5kOiAndnBrJywgYXJjaGl2ZTogbS5hcmNoaXZlLmZpbGUsIHBhdGg6IHAgfSB9KTtcbiAgICAgIH0gZWxzZSBmb3IgKGNvbnN0IGZpbGUgb2YgYXdhaXQgZmluZE1vZGVscyhwYXRoLmpvaW4obS5yb290LCAnbW9kZWxzJyksIDUwMDAwKSkge1xuICAgICAgICBjb25zdCBwID0gdG9HYW1lKHBhdGgucmVsYXRpdmUobS5yb290LCBmaWxlKSk7XG4gICAgICAgIGlmICghb3V0LmhhcyhwKSkgb3V0LnNldChwLCB7IHBhdGg6IHAsIG9yaWdpbjogcGF0aC5yZWxhdGl2ZSh0aGlzLmdhbWVEaXIsIG0ucm9vdCkucmVwbGFjZSgvXFxcXC9nLCAnLycpLCByZWY6IHsga2luZDogJ2Rpc2snLCBwYXRoOiBmaWxlIH0gfSk7XG4gICAgICB9XG4gICAgfVxuICAgIHJldHVybiBbLi4ub3V0LnZhbHVlcygpXS5zb3J0KChhLCBiKSA9PiAoYS5wYXRoIDwgYi5wYXRoID8gLTEgOiAxKSk7XG4gIH1cbn1cblxuLyoqIFJlY2hlcmNoZSByXHUwMEU5Y3Vyc2l2ZSBkZSBmaWNoaWVycyAubWRsLCBsaW1pdFx1MDBFOWUgcG91ciByZXN0ZXIgclx1MDBFOWFjdGl2ZS4gKi9cbmV4cG9ydCBjb25zdCBmaW5kTW9kZWxzID0gKHJvb3Q6IHN0cmluZywgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+ID0+IGZpbmRGaWxlcyhyb290LCAvXFwubWRsJC9pLCBsaW1pdCk7XG5cbmFzeW5jIGZ1bmN0aW9uIGZpbmRGaWxlcyhyb290OiBzdHJpbmcsIHBhdHRlcm46IFJlZ0V4cCwgbGltaXQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nW10+IHtcbiAgY29uc3Qgb3V0OiBzdHJpbmdbXSA9IFtdLCBxdWV1ZSA9IFtyb290XTtcbiAgd2hpbGUgKHF1ZXVlLmxlbmd0aCAmJiBvdXQubGVuZ3RoIDwgbGltaXQpIHtcbiAgICBjb25zdCBiYXRjaCA9IHF1ZXVlLnNwbGljZSgwLCAzMik7XG4gICAgY29uc3QgbGlzdHMgPSBhd2FpdCBQcm9taXNlLmFsbChiYXRjaC5tYXAoKGQpID0+IGZzLnJlYWRkaXIoZCwgeyB3aXRoRmlsZVR5cGVzOiB0cnVlIH0pLnRoZW4oKGwpID0+ICh7IGQsIGwgfSksICgpID0+ICh7IGQsIGw6IFtdIH0pKSkpO1xuICAgIGZvciAoY29uc3QgeyBkLCBsIH0gb2YgbGlzdHMpIGZvciAoY29uc3QgZSBvZiBsKSB7XG4gICAgICBpZiAoZS5pc0RpcmVjdG9yeSgpKSB7IGlmICghL14obm9kZV9tb2R1bGVzfFxcJHJlY3ljbGVcXC5iaW58c3lzdGVtIHZvbHVtZSBpbmZvcm1hdGlvbikkL2kudGVzdChlLm5hbWUpKSBxdWV1ZS5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTsgfVxuICAgICAgZWxzZSBpZiAocGF0dGVybi50ZXN0KGUubmFtZSkpIG91dC5wdXNoKHBhdGguam9pbihkLCBlLm5hbWUpKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cbiIsICIvKiogRXJyZXVyIGRlc3Rpblx1MDBFOWUgXHUwMEUwIGwndXRpbGlzYXRldXIgOiB1biB0aXRyZSBzaW1wbGUsIHVuZSBleHBsaWNhdGlvbiBldCB1bmUgcGlzdGUgZGUgc29sdXRpb24uICovXG5leHBvcnQgY2xhc3MgTW9kZWxFcnJvciBleHRlbmRzIEVycm9yIHtcbiAgY29uc3RydWN0b3IoXG4gICAgcmVhZG9ubHkgdGl0bGU6IHN0cmluZyxcbiAgICBtZXNzYWdlOiBzdHJpbmcsXG4gICAgcmVhZG9ubHkgaGludCA9ICcnLFxuICApIHtcbiAgICBzdXBlcihtZXNzYWdlKTtcbiAgICB0aGlzLm5hbWUgPSAnTW9kZWxFcnJvcic7XG4gIH1cbn1cblxuZXhwb3J0IHR5cGUgU2V2ZXJpdHkgPSAnZXJyZXVyJyB8ICdhdmVydGlzc2VtZW50JyB8ICdpbmZvJztcblxuLyoqIFByb2JsXHUwMEU4bWUgbm9uIGJsb3F1YW50IHJlbmNvbnRyXHUwMEU5IHBlbmRhbnQgbGUgY2hhcmdlbWVudC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgRGlhZ25vc3RpYyB7XG4gIHNldmVyaXR5OiBTZXZlcml0eTtcbiAgdGl0bGU6IHN0cmluZztcbiAgZGV0YWlsOiBzdHJpbmc7XG59XG4iLCAiaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuY29uc3QgYXNjaWkgPSBuZXcgVGV4dERlY29kZXIoJ3dpbmRvd3MtMTI1MicpO1xuXG4vKiogTGVjdGV1ciBiaW5haXJlIHBldGl0LWJvdXRpc3RlIFx1MDBFMCBhY2NcdTAwRThzIGFic29sdSwgYXZlYyBjb250clx1MDBGNGxlIGRlcyBsaW1pdGVzLiAqL1xuZXhwb3J0IGNsYXNzIEJpbmFyeVJlYWRlciB7XG4gIHJlYWRvbmx5IHZpZXc6IERhdGFWaWV3O1xuICByZWFkb25seSBsZW5ndGg6IG51bWJlcjtcblxuICBjb25zdHJ1Y3RvcihcbiAgICByZWFkb25seSBieXRlczogVWludDhBcnJheSxcbiAgICByZWFkb25seSBsYWJlbDogc3RyaW5nLFxuICApIHtcbiAgICB0aGlzLnZpZXcgPSBuZXcgRGF0YVZpZXcoYnl0ZXMuYnVmZmVyLCBieXRlcy5ieXRlT2Zmc2V0LCBieXRlcy5ieXRlTGVuZ3RoKTtcbiAgICB0aGlzLmxlbmd0aCA9IGJ5dGVzLmJ5dGVMZW5ndGg7XG4gIH1cblxuICAvKiogVlx1MDBFOXJpZmllIHF1J3VuIGJsb2MgZXN0IGVudGlcdTAwRThyZW1lbnQgY29udGVudSBkYW5zIGxlIGZpY2hpZXIuICovXG4gIG5lZWQob2Zmc2V0OiBudW1iZXIsIHNpemU6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICghKG9mZnNldCA+PSAwICYmIHNpemUgPj0gMCAmJiBvZmZzZXQgKyBzaXplIDw9IHRoaXMubGVuZ3RoKSkge1xuICAgICAgdGhyb3cgbmV3IE1vZGVsRXJyb3IoXG4gICAgICAgICdGaWNoaWVyIGVuZG9tbWFnXHUwMEU5IG91IGluY29tcGxldCcsXG4gICAgICAgIGBMZSBmaWNoaWVyICR7dGhpcy5sYWJlbH0gcydhcnJcdTAwRUF0ZSBhdmFudCBsYSBmaW4gYXR0ZW5kdWUgZGUgc2VzIGRvbm5cdTAwRTllcy5gLFxuICAgICAgICAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZHUgZmljaGllciA6IGNlbGxlLWNpIGVzdCBwcm9iYWJsZW1lbnQgdHJvbnF1XHUwMEU5ZS4nLFxuICAgICAgKTtcbiAgICB9XG4gIH1cblxuICAvKiogVlx1MDBFOXJpZmllIHVuIHRhYmxlYXUgZXQgcmVudm9pZSBzb24gbm9tYnJlIGQnXHUwMEU5bFx1MDBFOW1lbnRzLiAqL1xuICB0YWJsZShvZmZzZXQ6IG51bWJlciwgY291bnQ6IG51bWJlciwgc3RyaWRlOiBudW1iZXIpOiBudW1iZXIge1xuICAgIGlmIChjb3VudCA9PT0gMCkgcmV0dXJuIDA7XG4gICAgdGhpcy5uZWVkKG9mZnNldCwgY291bnQgKiBzdHJpZGUpO1xuICAgIHJldHVybiBjb3VudDtcbiAgfVxuXG4gIHU4KG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCAxKTsgcmV0dXJuIHRoaXMudmlldy5nZXRVaW50OChvKTsgfVxuICB1MTYobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDIpOyByZXR1cm4gdGhpcy52aWV3LmdldFVpbnQxNihvLCB0cnVlKTsgfVxuICBpMTYobzogbnVtYmVyKTogbnVtYmVyIHsgdGhpcy5uZWVkKG8sIDIpOyByZXR1cm4gdGhpcy52aWV3LmdldEludDE2KG8sIHRydWUpOyB9XG4gIHUzMihvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgNCk7IHJldHVybiB0aGlzLnZpZXcuZ2V0VWludDMyKG8sIHRydWUpOyB9XG4gIGkzMihvOiBudW1iZXIpOiBudW1iZXIgeyB0aGlzLm5lZWQobywgNCk7IHJldHVybiB0aGlzLnZpZXcuZ2V0SW50MzIobywgdHJ1ZSk7IH1cbiAgZjMyKG86IG51bWJlcik6IG51bWJlciB7IHRoaXMubmVlZChvLCA0KTsgcmV0dXJuIHRoaXMudmlldy5nZXRGbG9hdDMyKG8sIHRydWUpOyB9XG5cbiAgZmxvYXRzKG86IG51bWJlciwgbjogbnVtYmVyKTogbnVtYmVyW10ge1xuICAgIHRoaXMubmVlZChvLCBuICogNCk7XG4gICAgcmV0dXJuIEFycmF5LmZyb20oeyBsZW5ndGg6IG4gfSwgKF8sIGkpID0+IHRoaXMudmlldy5nZXRGbG9hdDMyKG8gKyBpICogNCwgdHJ1ZSkpO1xuICB9XG4gIGludHMobzogbnVtYmVyLCBuOiBudW1iZXIpOiBudW1iZXJbXSB7XG4gICAgdGhpcy5uZWVkKG8sIG4gKiA0KTtcbiAgICByZXR1cm4gQXJyYXkuZnJvbSh7IGxlbmd0aDogbiB9LCAoXywgaSkgPT4gdGhpcy52aWV3LmdldEludDMyKG8gKyBpICogNCwgdHJ1ZSkpO1xuICB9XG4gIHZlYzMobzogbnVtYmVyKTogVmVjMyB7IHJldHVybiB0aGlzLmZsb2F0cyhvLCAzKSBhcyBWZWMzOyB9XG4gIHF1YXQobzogbnVtYmVyKTogUXVhdCB7IHJldHVybiB0aGlzLmZsb2F0cyhvLCA0KSBhcyBRdWF0OyB9XG5cbiAgLyoqIENoYVx1MDBFRW5lIHRlcm1pblx1MDBFOWUgcGFyIHVuIG9jdGV0IG51bC4gKi9cbiAgY3N0cihvOiBudW1iZXIsIG1heCA9IDEwMjQpOiBzdHJpbmcge1xuICAgIGlmIChvIDwgMCB8fCBvID49IHRoaXMubGVuZ3RoKSByZXR1cm4gJyc7XG4gICAgbGV0IGVuZCA9IG87XG4gICAgY29uc3QgbGltaXQgPSBNYXRoLm1pbih0aGlzLmxlbmd0aCwgbyArIG1heCk7XG4gICAgd2hpbGUgKGVuZCA8IGxpbWl0ICYmIHRoaXMuYnl0ZXNbZW5kXSAhPT0gMCkgZW5kKys7XG4gICAgcmV0dXJuIGFzY2lpLmRlY29kZSh0aGlzLmJ5dGVzLnN1YmFycmF5KG8sIGVuZCkpO1xuICB9XG59XG5cbmV4cG9ydCB0eXBlIFZlYzMgPSBbbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG5leHBvcnQgdHlwZSBRdWF0ID0gW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG5cbmV4cG9ydCBjb25zdCBkZWNvZGVUZXh0ID0gKGJ5dGVzOiBVaW50OEFycmF5KTogc3RyaW5nID0+XG4gIGJ5dGVzWzBdID09PSAweGZmICYmIGJ5dGVzWzFdID09PSAweGZlXG4gICAgPyBuZXcgVGV4dERlY29kZXIoJ3V0Zi0xNmxlJykuZGVjb2RlKGJ5dGVzKVxuICAgIDogbmV3IFRleHREZWNvZGVyKCd1dGYtOCcpLmRlY29kZShieXRlcyk7XG4iLCAiLyoqIEFuYWx5c2V1ciBkdSBmb3JtYXQgdGV4dGUgS2V5VmFsdWVzIGRlIFZhbHZlIChWTVQsIGdhbWVpbmZvLnR4dCwgUEhZLCBsaWJyYXJ5Zm9sZGVycy52ZGZcdTIwMjYpLiAqL1xuZXhwb3J0IHR5cGUgS2V5VmFsdWVzID0gW3N0cmluZywgc3RyaW5nIHwgS2V5VmFsdWVzXVtdO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VLZXlWYWx1ZXModGV4dDogc3RyaW5nKTogS2V5VmFsdWVzIHtcbiAgbGV0IGkgPSAwO1xuICBjb25zdCBuID0gdGV4dC5sZW5ndGg7XG5cbiAgZnVuY3Rpb24gdG9rZW4oKTogeyB0ZXh0OiBzdHJpbmc7IHF1b3RlZDogYm9vbGVhbiB9IHwgbnVsbCB7XG4gICAgZm9yICg7Oykge1xuICAgICAgd2hpbGUgKGkgPCBuICYmICh0ZXh0LmNoYXJDb2RlQXQoaSkgPD0gMzIgfHwgdGV4dFtpXSA9PT0gJ1xcdWZlZmYnKSkgaSsrO1xuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJy8nKSB7IHdoaWxlIChpIDwgbiAmJiB0ZXh0W2ldICE9PSAnXFxuJykgaSsrOyBjb250aW51ZTsgfVxuICAgICAgaWYgKHRleHRbaV0gPT09ICcvJyAmJiB0ZXh0W2kgKyAxXSA9PT0gJyonKSB7IGNvbnN0IGUgPSB0ZXh0LmluZGV4T2YoJyovJywgaSk7IGkgPSBlIDwgMCA/IG4gOiBlICsgMjsgY29udGludWU7IH1cbiAgICAgIGJyZWFrO1xuICAgIH1cbiAgICBpZiAoaSA+PSBuKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjID0gdGV4dFtpXSE7XG4gICAgaWYgKGMgPT09ICd7JyB8fCBjID09PSAnfScpIHsgaSsrOyByZXR1cm4geyB0ZXh0OiBjLCBxdW90ZWQ6IGZhbHNlIH07IH1cbiAgICBpZiAoYyA9PT0gJ1wiJykge1xuICAgICAgY29uc3QgZW5kID0gdGV4dC5pbmRleE9mKCdcIicsIGkgKyAxKSwgc3RvcCA9IGVuZCA8IDAgPyBuIDogZW5kO1xuICAgICAgY29uc3QgcyA9IHRleHQuc2xpY2UoaSArIDEsIHN0b3ApO1xuICAgICAgaSA9IHN0b3AgKyAxO1xuICAgICAgcmV0dXJuIHsgdGV4dDogcywgcXVvdGVkOiB0cnVlIH07XG4gICAgfVxuICAgIGNvbnN0IGZyb20gPSBpO1xuICAgIHdoaWxlIChpIDwgbiAmJiB0ZXh0LmNoYXJDb2RlQXQoaSkgPiAzMiAmJiAhJ3t9XCInLmluY2x1ZGVzKHRleHRbaV0hKSkgaSsrO1xuICAgIHJldHVybiB7IHRleHQ6IHRleHQuc2xpY2UoZnJvbSwgaSksIHF1b3RlZDogZmFsc2UgfTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGJsb2NrKGRlcHRoOiBudW1iZXIpOiBLZXlWYWx1ZXMge1xuICAgIGNvbnN0IG91dDogS2V5VmFsdWVzID0gW107XG4gICAgZm9yICg7Oykge1xuICAgICAgY29uc3Qga2V5ID0gdG9rZW4oKTtcbiAgICAgIGlmICgha2V5IHx8IChrZXkudGV4dCA9PT0gJ30nICYmICFrZXkucXVvdGVkKSkgcmV0dXJuIG91dDtcbiAgICAgIGlmIChrZXkudGV4dCA9PT0gJ3snICYmICFrZXkucXVvdGVkKSB7IGlmIChkZXB0aCA8IDY0KSBvdXQucHVzaChbJycsIGJsb2NrKGRlcHRoICsgMSldKTsgY29udGludWU7IH1cbiAgICAgIGxldCBzYXZlID0gaTtcbiAgICAgIGxldCB2YWx1ZSA9IHRva2VuKCk7XG4gICAgICAvLyBDb25kaXRpb25zIGRlIHBsYXRlZm9ybWUgOiBcImNsXHUwMEU5XCIgWyRXSU4zMl0geyBcdTIwMjYgfVxuICAgICAgaWYgKHZhbHVlICYmICF2YWx1ZS5xdW90ZWQgJiYgL15cXFsuKlxcXSQvLnRlc3QodmFsdWUudGV4dCkpIHsgc2F2ZSA9IGk7IHZhbHVlID0gdG9rZW4oKTsgfVxuICAgICAgaWYgKCF2YWx1ZSkgeyBvdXQucHVzaChba2V5LnRleHQsICcnXSk7IHJldHVybiBvdXQ7IH1cbiAgICAgIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd7Jykgb3V0LnB1c2goW2tleS50ZXh0LCBkZXB0aCA8IDY0ID8gYmxvY2soZGVwdGggKyAxKSA6IFtdXSk7XG4gICAgICBlbHNlIGlmICghdmFsdWUucXVvdGVkICYmIHZhbHVlLnRleHQgPT09ICd9JykgeyBpID0gc2F2ZTsgb3V0LnB1c2goW2tleS50ZXh0LCAnJ10pOyB9XG4gICAgICBlbHNlIHtcbiAgICAgICAgb3V0LnB1c2goW2tleS50ZXh0LCB2YWx1ZS50ZXh0XSk7XG4gICAgICAgIGNvbnN0IGJhY2sgPSBpLCBjb25kID0gdG9rZW4oKTtcbiAgICAgICAgaWYgKCFjb25kIHx8IGNvbmQucXVvdGVkIHx8ICEvXlxcWy4qXFxdJC8udGVzdChjb25kLnRleHQpKSBpID0gYmFjaztcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIGJsb2NrKDApO1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlIGwnaW5kZXggZGVzIGFyY2hpdmVzIFZQSyAodmVyc2lvbnMgMSBldCAyKS4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnBrRW50cnkgeyBhcmNoaXZlOiBudW1iZXI7IG9mZnNldDogbnVtYmVyOyBsZW5ndGg6IG51bWJlcjsgcHJlbG9hZE9mZnNldDogbnVtYmVyOyBwcmVsb2FkTGVuZ3RoOiBudW1iZXI7IH1cbmV4cG9ydCBpbnRlcmZhY2UgVnBrSW5kZXggeyBlbnRyaWVzOiBNYXA8c3RyaW5nLCBWcGtFbnRyeT47IGRhdGFPZmZzZXQ6IG51bWJlcjsgfVxuZXhwb3J0IGNvbnN0IFZQS19JTl9ESVIgPSAweDdmZmY7XG5cbi8qKiBFeHRlbnNpb25zIHV0aWxlcyBcdTAwRTAgbCdhZmZpY2hhZ2UgZCd1biBtb2RcdTAwRThsZSA7IGxlIHJlc3RlIChzb25zXHUyMDI2KSBlc3QgaWdub3JcdTAwRTkgcG91ciBcdTAwRTljb25vbWlzZXIgbGEgbVx1MDBFOW1vaXJlLiAqL1xuY29uc3QgVVNFRlVMID0gbmV3IFNldChbJ21kbCcsICd2dmQnLCAndnR4JywgJ3BoeScsICdhbmknLCAndm10JywgJ3Z0ZiddKTtcblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlVnBrSW5kZXgoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcpOiBWcGtJbmRleCB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDEyIHx8IHIudTMyKDApICE9PSAweDU1YWExMjM0KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignQXJjaGl2ZSBWUEsgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuZSBhcmNoaXZlIFZQSyB2YWxpZGUuYCk7XG4gIGNvbnN0IHZlcnNpb24gPSByLnUzMig0KSwgdHJlZVNpemUgPSByLnUzMig4KTtcbiAgaWYgKHZlcnNpb24gIT09IDEgJiYgdmVyc2lvbiAhPT0gMikgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0FyY2hpdmUgVlBLIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHt2ZXJzaW9ufSBkdSBmb3JtYXQgVlBLLmApO1xuICBsZXQgcCA9IHZlcnNpb24gPT09IDEgPyAxMiA6IDI4O1xuICBjb25zdCBkYXRhT2Zmc2V0ID0gcCArIHRyZWVTaXplO1xuICBjb25zdCBlbnRyaWVzID0gbmV3IE1hcDxzdHJpbmcsIFZwa0VudHJ5PigpO1xuICBjb25zdCBzdHIgPSAoKTogc3RyaW5nID0+IHsgY29uc3QgcyA9IHIuY3N0cihwLCA0MDk2KTsgcCArPSBzLmxlbmd0aCArIDE7IHJldHVybiBzOyB9O1xuICBmb3IgKGxldCBleHQgPSBzdHIoKTsgZXh0OyBleHQgPSBzdHIoKSkge1xuICAgIGNvbnN0IGtlZXAgPSBVU0VGVUwuaGFzKGV4dC50b0xvd2VyQ2FzZSgpKTtcbiAgICBmb3IgKGxldCBkaXIgPSBzdHIoKTsgZGlyOyBkaXIgPSBzdHIoKSkge1xuICAgICAgY29uc3QgcHJlZml4ID0gZGlyID09PSAnICcgPyAnJyA6IGAke2Rpcn0vYDtcbiAgICAgIGZvciAobGV0IG5hbWUgPSBzdHIoKTsgbmFtZTsgbmFtZSA9IHN0cigpKSB7XG4gICAgICAgIHIubmVlZChwLCAxOCk7XG4gICAgICAgIGNvbnN0IHByZWxvYWRMZW5ndGggPSByLnUxNihwICsgNCk7XG4gICAgICAgIGlmIChrZWVwKSBlbnRyaWVzLnNldChgJHtwcmVmaXh9JHtuYW1lfS4ke2V4dH1gLnRvTG93ZXJDYXNlKCksIHsgYXJjaGl2ZTogci51MTYocCArIDYpLCBvZmZzZXQ6IHIudTMyKHAgKyA4KSwgbGVuZ3RoOiByLnUzMihwICsgMTIpLCBwcmVsb2FkT2Zmc2V0OiBwICsgMTgsIHByZWxvYWRMZW5ndGggfSk7XG4gICAgICAgIHAgKz0gMTggKyBwcmVsb2FkTGVuZ3RoO1xuICAgICAgfVxuICAgIH1cbiAgfVxuICByZXR1cm4geyBlbnRyaWVzLCBkYXRhT2Zmc2V0IH07XG59XG4iLCAiLyoqXG4gKiBMZWN0dXJlIGRlIGwnZW4tdFx1MDBFQXRlIGV0IGRlcyB0YWJsZXMgZCd1biBmaWNoaWVyIC5tZGwgKFN0dWRpb01ETCwgXHUwMEFCIElEU1QgXHUwMEJCKS5cbiAqIERcdTAwRTljYWxhZ2VzIGlzc3VzIGRlIHB1YmxpYy9zdHVkaW8uaCAoU291cmNlIFNESyAyMDEzKS5cbiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyLCB0eXBlIFF1YXQsIHR5cGUgVmVjMyB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBjb25zdCBNSU5fVkVSU0lPTiA9IDQ0O1xuZXhwb3J0IGNvbnN0IE1BWF9WRVJTSU9OID0gNDk7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQm9uZSB7XG4gIGluZGV4OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgcGFyZW50OiBudW1iZXI7XG4gIHBvczogVmVjMzsgcXVhdDogUXVhdDsgcm90OiBWZWMzOyBwb3NTY2FsZTogVmVjMzsgcm90U2NhbGU6IFZlYzM7XG4gIHBvc2VUb0JvbmU6IG51bWJlcltdOyBhbGlnbm1lbnQ6IFF1YXQ7XG4gIGZsYWdzOiBudW1iZXI7IHByb2NUeXBlOiBudW1iZXI7IHByb2NPZmZzZXQ6IG51bWJlcjtcbiAgcGh5c2ljc0JvbmU6IG51bWJlcjsgc3VyZmFjZVByb3A6IHN0cmluZztcbn1cbmV4cG9ydCBpbnRlcmZhY2UgTWRsVGV4dHVyZSB7IG5hbWU6IHN0cmluZzsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxNZXNoIHtcbiAgbWF0ZXJpYWw6IG51bWJlcjsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4T2Zmc2V0OiBudW1iZXI7IG51bUZsZXhlczogbnVtYmVyO1xuICAvKiogMSA9IGdsb2JlIG9jdWxhaXJlIDsgYG1hdGVyaWFsUGFyYW1gIGRcdTAwRTlzaWduZSBhbG9ycyBsJ1x1MDE1M2lsLiAqL1xuICBtYXRlcmlhbFR5cGU6IG51bWJlcjsgbWF0ZXJpYWxQYXJhbTogbnVtYmVyOyBjZW50ZXI6IFZlYzM7XG59XG5leHBvcnQgaW50ZXJmYWNlIEV5ZWJhbGwgeyBib25lOiBudW1iZXI7IG9yaWdpbjogVmVjMzsgcmFkaXVzOiBudW1iZXI7IHVwOiBWZWMzOyBmb3J3YXJkOiBWZWMzOyBpcmlzU2NhbGU6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBNZGxTdWJNb2RlbCB7IG5hbWU6IHN0cmluZzsgbnVtVmVydGljZXM6IG51bWJlcjsgdmVydGV4U3RhcnQ6IG51bWJlcjsgdGFuZ2VudFN0YXJ0OiBudW1iZXI7IG1lc2hlczogTWRsTWVzaFtdOyBleWViYWxsczogRXllYmFsbFtdOyB9XG5leHBvcnQgaW50ZXJmYWNlIEJvZHlQYXJ0IHsgbmFtZTogc3RyaW5nOyBiYXNlOiBudW1iZXI7IG1vZGVsczogTWRsU3ViTW9kZWxbXTsgfVxuZXhwb3J0IGludGVyZmFjZSBIaXRib3ggeyBib25lOiBudW1iZXI7IGdyb3VwOiBudW1iZXI7IG1pbjogVmVjMzsgbWF4OiBWZWMzOyBuYW1lOiBzdHJpbmc7IH1cbmV4cG9ydCBpbnRlcmZhY2UgSGl0Ym94U2V0IHsgbmFtZTogc3RyaW5nOyBib3hlczogSGl0Ym94W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgQXR0YWNobWVudCB7IG5hbWU6IHN0cmluZzsgYm9uZTogbnVtYmVyOyBsb2NhbDogbnVtYmVyW107IH1cbmV4cG9ydCBpbnRlcmZhY2UgUG9zZVBhcmFtZXRlciB7IG5hbWU6IHN0cmluZzsgc3RhcnQ6IG51bWJlcjsgZW5kOiBudW1iZXI7IGxvb3A6IG51bWJlcjsgfVxuXG5leHBvcnQgaW50ZXJmYWNlIEFuaW1EZXNjIHtcbiAgb2Zmc2V0OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgZnBzOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IG51bUZyYW1lczogbnVtYmVyO1xuICBhbmltQmxvY2s6IG51bWJlcjsgYW5pbUluZGV4OiBudW1iZXI7IHNlY3Rpb25JbmRleDogbnVtYmVyOyBzZWN0aW9uRnJhbWVzOiBudW1iZXI7XG4gIG51bUxvY2FsSGllcmFyY2h5OiBudW1iZXI7IGRpc2FibGVkOiBib29sZWFuO1xufVxuZXhwb3J0IGludGVyZmFjZSBBdXRvTGF5ZXIgeyBzZXF1ZW5jZTogbnVtYmVyOyBwb3NlOiBudW1iZXI7IGZsYWdzOiBudW1iZXI7IHN0YXJ0OiBudW1iZXI7IHBlYWs6IG51bWJlcjsgdGFpbDogbnVtYmVyOyBlbmQ6IG51bWJlcjsgfVxuZXhwb3J0IGludGVyZmFjZSBTZXFFdmVudCB7IGN5Y2xlOiBudW1iZXI7IGV2ZW50OiBudW1iZXI7IG5hbWU6IHN0cmluZzsgb3B0aW9uczogc3RyaW5nOyB9XG5leHBvcnQgaW50ZXJmYWNlIFNlcXVlbmNlRGVzYyB7XG4gIG5hbWU6IHN0cmluZzsgYWN0aXZpdHk6IHN0cmluZzsgZmxhZ3M6IG51bWJlcjsgZXZlbnRzOiBTZXFFdmVudFtdO1xuICBncm91cFNpemU6IFtudW1iZXIsIG51bWJlcl07IGJsZW5kczogbnVtYmVyW107XG4gIHBhcmFtSW5kZXg6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtU3RhcnQ6IFtudW1iZXIsIG51bWJlcl07IHBhcmFtRW5kOiBbbnVtYmVyLCBudW1iZXJdO1xuICBjeWNsZVBvc2VJbmRleDogbnVtYmVyOyBmYWRlSW46IG51bWJlcjsgZmFkZU91dDogbnVtYmVyO1xuICB3ZWlnaHRzOiBudW1iZXJbXTsgcG9zZUtleXM6IG51bWJlcltdIHwgbnVsbDsgYXV0b0xheWVyczogQXV0b0xheWVyW107IG51bUlrUnVsZXM6IG51bWJlcjsgbnVtSWtMb2NrczogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIE1kbEZpbGUge1xuICByZWFkZXI6IEJpbmFyeVJlYWRlcjtcbiAgdmVyc2lvbjogbnVtYmVyOyBjaGVja3N1bTogbnVtYmVyOyBuYW1lOiBzdHJpbmc7IGxlbmd0aDogbnVtYmVyO1xuICBleWVQb3NpdGlvbjogVmVjMzsgaHVsbE1pbjogVmVjMzsgaHVsbE1heDogVmVjMzsgdmlld01pbjogVmVjMzsgdmlld01heDogVmVjMztcbiAgZmxhZ3M6IG51bWJlcjsgbWFzczogbnVtYmVyOyBjb250ZW50czogbnVtYmVyOyBzdXJmYWNlUHJvcDogc3RyaW5nOyBrZXlWYWx1ZXM6IHN0cmluZztcbiAgYm9uZXM6IEJvbmVbXTsgaGl0Ym94U2V0czogSGl0Ym94U2V0W107IGF0dGFjaG1lbnRzOiBBdHRhY2htZW50W107XG4gIGFuaW1hdGlvbnM6IEFuaW1EZXNjW107IHNlcXVlbmNlczogU2VxdWVuY2VEZXNjW107IHBvc2VQYXJhbWV0ZXJzOiBQb3NlUGFyYW1ldGVyW107XG4gIHRleHR1cmVzOiBNZGxUZXh0dXJlW107IHRleHR1cmVEaXJzOiBzdHJpbmdbXTsgc2tpbnM6IG51bWJlcltdW107XG4gIGJvZHlQYXJ0czogQm9keVBhcnRbXTsgaW5jbHVkZU1vZGVsczogc3RyaW5nW107XG4gIGFuaW1CbG9ja05hbWU6IHN0cmluZzsgYW5pbUJsb2NrczogeyBzdGFydDogbnVtYmVyOyBlbmQ6IG51bWJlciB9W107XG4gIG51bUZsZXhDb250cm9sbGVyczogbnVtYmVyOyBudW1GbGV4RGVzY3M6IG51bWJlcjsgbnVtSWtDaGFpbnM6IG51bWJlcjsgbnVtQm9uZUNvbnRyb2xsZXJzOiBudW1iZXI7XG59XG5cbmV4cG9ydCBjb25zdCBIRFJfU1RBVElDX1BST1AgPSAweDEwO1xuXG5jb25zdCBnYW1lUGF0aCA9IChzOiBzdHJpbmcpOiBzdHJpbmcgPT4gcy5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJyk7XG5cbmZ1bmN0aW9uIHJhbmdlPFQ+KG46IG51bWJlciwgZjogKGk6IG51bWJlcikgPT4gVCk6IFRbXSB7XG4gIHJldHVybiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBuIH0sIChfLCBpKSA9PiBmKGkpKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlTWRsKGJ5dGVzOiBVaW50OEFycmF5LCBsYWJlbDogc3RyaW5nKTogTWRsRmlsZSB7XG4gIGNvbnN0IHIgPSBuZXcgQmluYXJ5UmVhZGVyKGJ5dGVzLCBsYWJlbCk7XG4gIGlmIChyLmxlbmd0aCA8IDggfHwgci5jc3RyKDAsIDQpICE9PSAnSURTVCcpIHtcbiAgICBjb25zdCBtYWdpYyA9IHIubGVuZ3RoID49IDQgPyByLmNzdHIoMCwgNCkgOiAnJztcbiAgICBpZiAobWFnaWMgPT09ICdJRFNRJyB8fCBtYWdpYyA9PT0gJ0lEUE8nKSB7XG4gICAgICB0aHJvdyBuZXcgTW9kZWxFcnJvcignTW9kXHUwMEU4bGUgZFx1MjAxOXVuIGF1dHJlIG1vdGV1cicsIGAke2xhYmVsfSBlc3QgdW4gbW9kXHUwMEU4bGUgZFx1MjAxOXVuIGFuY2llbiBtb3RldXIgKEdvbGRTcmMgb3UgUXVha2UpLCBwYXMgZHUgbW90ZXVyIFNvdXJjZS5gLCAnQ2hvaXNpc3NleiB1biBtb2RcdTAwRThsZSBwcm92ZW5hbnQgZGUgQ291bnRlci1TdHJpa2U6IFNvdXJjZS4nKTtcbiAgICB9XG4gICAgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0NlIGZpY2hpZXIgblx1MjAxOWVzdCBwYXMgdW4gbW9kXHUwMEU4bGUgU291cmNlJywgYCR7bGFiZWx9IHBvcnRlIGxcdTIwMTlleHRlbnNpb24gLm1kbCBtYWlzIHNvbiBjb250ZW51IG5cdTIwMTllc3QgcGFzIHVuIG1vZFx1MDBFOGxlIDNEIGR1IG1vdGV1ciBTb3VyY2UuYCwgJ1ZcdTAwRTlyaWZpZXogcXVlIGxlIGZpY2hpZXIgYSBcdTAwRTl0XHUwMEU5IHRcdTAwRTlsXHUwMEU5Y2hhcmdcdTAwRTkgY29ycmVjdGVtZW50LicpO1xuICB9XG4gIGNvbnN0IHZlcnNpb24gPSByLmkzMig0KTtcbiAgaWYgKHZlcnNpb24gPCBNSU5fVkVSU0lPTiB8fCB2ZXJzaW9uID4gTUFYX1ZFUlNJT04pIHtcbiAgICBjb25zdCBmcm9tID0gdmVyc2lvbiA9PT0gMTAgPyAnQ291bnRlci1TdHJpa2UgMS42IC8gSGFsZi1MaWZlIChHb2xkU3JjKScgOiB2ZXJzaW9uID4gTUFYX1ZFUlNJT04gPyAndW4gamV1IHBsdXMgclx1MDBFOWNlbnQgcXVlIENvdW50ZXItU3RyaWtlOiBTb3VyY2UnIDogJ3VuZSB2ZXJzaW9uIHByXHUwMEU5bGltaW5haXJlIGR1IG1vdGV1ciBTb3VyY2UnO1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdWZXJzaW9uIGRlIG1vZFx1MDBFOGxlIGluY29tcGF0aWJsZScsIGAke2xhYmVsfSB1dGlsaXNlIGxhIHZlcnNpb24gJHt2ZXJzaW9ufSBkdSBmb3JtYXQgTURMLCBxdWkgY29ycmVzcG9uZCBcdTAwRTAgJHtmcm9tfS5gLCBgQ2UgbG9naWNpZWwgbGl0IGxlcyB2ZXJzaW9ucyAke01JTl9WRVJTSU9OfSBcdTAwRTAgJHtNQVhfVkVSU0lPTn0sIHV0aWxpc1x1MDBFOWVzIHBhciBDb3VudGVyLVN0cmlrZTogU291cmNlLmApO1xuICB9XG4gIHIubmVlZCgwLCA0MDgpO1xuICBjb25zdCBwYWlyID0gKG86IG51bWJlcik6IFtudW1iZXIsIG51bWJlcl0gPT4gW3IuaTMyKG8pLCByLmkzMihvICsgNCldO1xuICBjb25zdCBsaXN0ID0gPFQ+KG86IG51bWJlciwgc3RyaWRlOiBudW1iZXIsIGY6IChhdDogbnVtYmVyLCBpOiBudW1iZXIpID0+IFQpOiBUW10gPT4ge1xuICAgIGNvbnN0IFtuLCBhdF0gPSBwYWlyKG8pO1xuICAgIHIudGFibGUoYXQsIG4sIHN0cmlkZSk7XG4gICAgcmV0dXJuIHJhbmdlKG4sIChpKSA9PiBmKGF0ICsgaSAqIHN0cmlkZSwgaSkpO1xuICB9O1xuXG4gIGNvbnN0IGJvbmVzID0gbGlzdCgxNTYsIDIxNiwgKG8sIGluZGV4KTogQm9uZSA9PiAoe1xuICAgIGluZGV4LCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgcGFyZW50OiByLmkzMihvICsgNCksXG4gICAgcG9zOiByLnZlYzMobyArIDMyKSwgcXVhdDogci5xdWF0KG8gKyA0NCksIHJvdDogci52ZWMzKG8gKyA2MCksXG4gICAgcG9zU2NhbGU6IHIudmVjMyhvICsgNzIpLCByb3RTY2FsZTogci52ZWMzKG8gKyA4NCksXG4gICAgcG9zZVRvQm9uZTogci5mbG9hdHMobyArIDk2LCAxMiksIGFsaWdubWVudDogci5xdWF0KG8gKyAxNDQpLFxuICAgIGZsYWdzOiByLmkzMihvICsgMTYwKSwgcHJvY1R5cGU6IHIuaTMyKG8gKyAxNjQpLFxuICAgIHByb2NPZmZzZXQ6IHIuaTMyKG8gKyAxNjgpID8gbyArIHIuaTMyKG8gKyAxNjgpIDogMCxcbiAgICBwaHlzaWNzQm9uZTogci5pMzIobyArIDE3MiksIHN1cmZhY2VQcm9wOiByLmkzMihvICsgMTc2KSA/IHIuY3N0cihvICsgci5pMzIobyArIDE3NikpIDogJycsXG4gIH0pKTtcbiAgZm9yIChjb25zdCBiIG9mIGJvbmVzKSB7XG4gICAgaWYgKGIucGFyZW50ID49IGIuaW5kZXgpIHRocm93IG5ldyBNb2RlbEVycm9yKCdTcXVlbGV0dGUgaW52YWxpZGUnLCBgTFx1MjAxOW9zIFx1MDBBQlx1MDBBMCR7Yi5uYW1lfVx1MDBBMFx1MDBCQiBkZSAke2xhYmVsfSBlc3QgcmF0dGFjaFx1MDBFOSBcdTAwRTAgdW4gb3MgcGxhY1x1MDBFOSBhcHJcdTAwRThzIGx1aS5gLCAnTGUgZmljaGllciBlc3QgcHJvYmFibGVtZW50IGVuZG9tbWFnXHUwMEU5LicpO1xuICB9XG5cbiAgY29uc3QgaGl0Ym94U2V0cyA9IGxpc3QoMTcyLCAxMiwgKG8pOiBIaXRib3hTZXQgPT4ge1xuICAgIGNvbnN0IGF0ID0gbyArIHIuaTMyKG8gKyA4KSwgbiA9IHIuaTMyKG8gKyA0KTtcbiAgICByLnRhYmxlKGF0LCBuLCA2OCk7XG4gICAgcmV0dXJuIHtcbiAgICAgIG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLFxuICAgICAgYm94ZXM6IHJhbmdlKG4sIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGggPSBhdCArIGkgKiA2OCwgbmFtZUF0ID0gci5pMzIoaCArIDMyKTtcbiAgICAgICAgcmV0dXJuIHsgYm9uZTogci5pMzIoaCksIGdyb3VwOiByLmkzMihoICsgNCksIG1pbjogci52ZWMzKGggKyA4KSwgbWF4OiByLnZlYzMoaCArIDIwKSwgbmFtZTogbmFtZUF0ID8gci5jc3RyKGggKyBuYW1lQXQpIDogJycgfTtcbiAgICAgIH0pLFxuICAgIH07XG4gIH0pO1xuXG4gIGNvbnN0IGFuaW1hdGlvbnMgPSBsaXN0KDE4MCwgMTAwLCAobyk6IEFuaW1EZXNjID0+ICh7XG4gICAgb2Zmc2V0OiBvLCBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGZwczogci5mMzIobyArIDgpLCBmbGFnczogci5pMzIobyArIDEyKSwgbnVtRnJhbWVzOiByLmkzMihvICsgMTYpLFxuICAgIGFuaW1CbG9jazogci5pMzIobyArIDUyKSwgYW5pbUluZGV4OiByLmkzMihvICsgNTYpLCBudW1Mb2NhbEhpZXJhcmNoeTogci5pMzIobyArIDcyKSxcbiAgICBzZWN0aW9uSW5kZXg6IHIuaTMyKG8gKyA4MCksIHNlY3Rpb25GcmFtZXM6IHIuaTMyKG8gKyA4NCksXG4gICAgLy8gTGVzIHNlY3Rpb25zIGRlIGxhIHZlcnNpb24gNDUgc29udCBpbmNvbXBhdGlibGVzIDogbGUgbW90ZXVyIGxlcyBkXHUwMEU5c2FjdGl2ZSBhdXNzaS5cbiAgICBkaXNhYmxlZDogdmVyc2lvbiA8IDQ2ICYmIHIuaTMyKG8gKyA4NCkgIT09IDAsXG4gIH0pKTtcblxuICBjb25zdCBzZXF1ZW5jZXMgPSBsaXN0KDE4OCwgMjEyLCAobyk6IFNlcXVlbmNlRGVzYyA9PiB7XG4gICAgY29uc3QgZ3JvdXBTaXplID0gcGFpcihvICsgNjgpO1xuICAgIGNvbnN0IG5CbGVuZHMgPSBNYXRoLm1heCgxLCBncm91cFNpemVbMF0pICogTWF0aC5tYXgoMSwgZ3JvdXBTaXplWzFdKTtcbiAgICBjb25zdCBibGVuZEF0ID0gbyArIHIuaTMyKG8gKyA2MCksIHdlaWdodEF0ID0gbyArIHIuaTMyKG8gKyAxNTYpLCBrZXlBdCA9IHIuaTMyKG8gKyAxNjApO1xuICAgIHIudGFibGUoYmxlbmRBdCwgbkJsZW5kcywgMik7XG4gICAgY29uc3QgZXZBdCA9IG8gKyByLmkzMihvICsgMjgpLCBsYXllckF0ID0gbyArIHIuaTMyKG8gKyAxNTIpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8gKyA0KSksIGFjdGl2aXR5OiByLmNzdHIobyArIHIuaTMyKG8gKyA4KSksIGZsYWdzOiByLmkzMihvICsgMTIpLFxuICAgICAgZXZlbnRzOiByYW5nZShyLnRhYmxlKGV2QXQsIHIuaTMyKG8gKyAyNCksIDgwKSwgKGkpID0+IHtcbiAgICAgICAgY29uc3QgZSA9IGV2QXQgKyBpICogODAsIG4gPSByLmkzMihlICsgNzYpO1xuICAgICAgICByZXR1cm4geyBjeWNsZTogci5mMzIoZSksIGV2ZW50OiByLmkzMihlICsgNCksIG9wdGlvbnM6IHIuY3N0cihlICsgMTIsIDY0KSwgbmFtZTogbiA/IHIuY3N0cihlICsgbikgOiAnJyB9O1xuICAgICAgfSksXG4gICAgICBncm91cFNpemUsIGJsZW5kczogcmFuZ2UobkJsZW5kcywgKGkpID0+IHIuaTE2KGJsZW5kQXQgKyBpICogMikpLFxuICAgICAgcGFyYW1JbmRleDogcGFpcihvICsgNzYpLFxuICAgICAgcGFyYW1TdGFydDogci5mbG9hdHMobyArIDg0LCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLCBwYXJhbUVuZDogci5mbG9hdHMobyArIDkyLCAyKSBhcyBbbnVtYmVyLCBudW1iZXJdLFxuICAgICAgZmFkZUluOiByLmYzMihvICsgMTA0KSwgZmFkZU91dDogci5mMzIobyArIDEwOCksXG4gICAgICBhdXRvTGF5ZXJzOiByYW5nZShyLnRhYmxlKGxheWVyQXQsIHIuaTMyKG8gKyAxNDgpLCAyNCksIChpKSA9PiB7XG4gICAgICAgIGNvbnN0IGwgPSBsYXllckF0ICsgaSAqIDI0O1xuICAgICAgICByZXR1cm4geyBzZXF1ZW5jZTogci5pMTYobCksIHBvc2U6IHIuaTE2KGwgKyAyKSwgZmxhZ3M6IHIuaTMyKGwgKyA0KSwgc3RhcnQ6IHIuZjMyKGwgKyA4KSwgcGVhazogci5mMzIobCArIDEyKSwgdGFpbDogci5mMzIobCArIDE2KSwgZW5kOiByLmYzMihsICsgMjApIH07XG4gICAgICB9KSxcbiAgICAgIHdlaWdodHM6IGJvbmVzLmxlbmd0aCA/IHIuZmxvYXRzKHdlaWdodEF0LCBib25lcy5sZW5ndGgpIDogW10sXG4gICAgICBwb3NlS2V5czoga2V5QXQgPyByLmZsb2F0cyhvICsga2V5QXQsIGdyb3VwU2l6ZVswXSArIGdyb3VwU2l6ZVsxXSkgOiBudWxsLFxuICAgICAgY3ljbGVQb3NlSW5kZXg6IHIuaTMyKG8gKyAxODApLCBudW1Ja1J1bGVzOiByLmkzMihvICsgMTQ0KSwgbnVtSWtMb2Nrczogci5pMzIobyArIDE2NCksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgdGV4dHVyZXMgPSBsaXN0KDIwNCwgNjQsIChvKTogTWRsVGV4dHVyZSA9PiAoeyBuYW1lOiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8pKSkgfSkpO1xuICBjb25zdCB0ZXh0dXJlRGlycyA9IGxpc3QoMjEyLCA0LCAobykgPT4gZ2FtZVBhdGgoci5jc3RyKHIuaTMyKG8pKSkpO1xuXG4gIGNvbnN0IG51bVJlZiA9IHIuaTMyKDIyMCksIG51bUZhbSA9IHIuaTMyKDIyNCksIHNraW5BdCA9IHIuaTMyKDIyOCk7XG4gIHIudGFibGUoc2tpbkF0LCBudW1SZWYgKiBudW1GYW0sIDIpO1xuICBjb25zdCBza2lucyA9IHJhbmdlKG51bUZhbSwgKGYpID0+IHJhbmdlKG51bVJlZiwgKGkpID0+IHIuaTE2KHNraW5BdCArIChmICogbnVtUmVmICsgaSkgKiAyKSkpO1xuXG4gIGNvbnN0IGJvZHlQYXJ0cyA9IGxpc3QoMjMyLCAxNiwgKG8pOiBCb2R5UGFydCA9PiB7XG4gICAgY29uc3QgbiA9IHIuaTMyKG8gKyA0KSwgYXQgPSBvICsgci5pMzIobyArIDEyKTtcbiAgICByLnRhYmxlKGF0LCBuLCAxNDgpO1xuICAgIHJldHVybiB7XG4gICAgICBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYmFzZTogci5pMzIobyArIDgpLFxuICAgICAgbW9kZWxzOiByYW5nZShuLCAoaSkgPT4ge1xuICAgICAgICBjb25zdCBtID0gYXQgKyBpICogMTQ4LCBtZXNoQXQgPSBtICsgci5pMzIobSArIDc2KSwgbm0gPSByLmkzMihtICsgNzIpO1xuICAgICAgICByLnRhYmxlKG1lc2hBdCwgbm0sIDExNik7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgbmFtZTogci5jc3RyKG0sIDY0KSwgbnVtVmVydGljZXM6IHIuaTMyKG0gKyA4MCksIHZlcnRleFN0YXJ0OiByLmkzMihtICsgODQpIC8gNDgsIHRhbmdlbnRTdGFydDogci5pMzIobSArIDg4KSAvIDE2LFxuICAgICAgICAgIGV5ZWJhbGxzOiByYW5nZShyLnRhYmxlKG0gKyByLmkzMihtICsgMTA0KSwgci5pMzIobSArIDEwMCksIDE3MiksIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBlID0gbSArIHIuaTMyKG0gKyAxMDQpICsgayAqIDE3MjtcbiAgICAgICAgICAgIHJldHVybiB7IGJvbmU6IHIuaTMyKGUgKyA0KSwgb3JpZ2luOiByLnZlYzMoZSArIDgpLCByYWRpdXM6IHIuZjMyKGUgKyAyNCksIHVwOiByLnZlYzMoZSArIDI4KSwgZm9yd2FyZDogci52ZWMzKGUgKyA0MCksIGlyaXNTY2FsZTogci5mMzIoZSArIDYwKSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICAgIG1lc2hlczogcmFuZ2Uobm0sIChrKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBoID0gbWVzaEF0ICsgayAqIDExNjtcbiAgICAgICAgICAgIHJldHVybiB7IG1hdGVyaWFsOiByLmkzMihoKSwgbnVtVmVydGljZXM6IHIuaTMyKGggKyA4KSwgdmVydGV4T2Zmc2V0OiByLmkzMihoICsgMTIpLCBudW1GbGV4ZXM6IHIuaTMyKGggKyAxNiksIG1hdGVyaWFsVHlwZTogci5pMzIoaCArIDI0KSwgbWF0ZXJpYWxQYXJhbTogci5pMzIoaCArIDI4KSwgY2VudGVyOiByLnZlYzMoaCArIDM2KSB9O1xuICAgICAgICAgIH0pLFxuICAgICAgICB9O1xuICAgICAgfSksXG4gICAgfTtcbiAgfSk7XG5cbiAgY29uc3QgYXR0YWNobWVudHMgPSBsaXN0KDI0MCwgOTIsIChvKTogQXR0YWNobWVudCA9PiAoeyBuYW1lOiByLmNzdHIobyArIHIuaTMyKG8pKSwgYm9uZTogci5pMzIobyArIDgpLCBsb2NhbDogci5mbG9hdHMobyArIDEyLCAxMikgfSkpO1xuICBjb25zdCBwb3NlUGFyYW1ldGVycyA9IGxpc3QoMzAwLCAyMCwgKG8pOiBQb3NlUGFyYW1ldGVyID0+ICh7IG5hbWU6IHIuY3N0cihvICsgci5pMzIobykpLCBzdGFydDogci5mMzIobyArIDgpLCBlbmQ6IHIuZjMyKG8gKyAxMiksIGxvb3A6IHIuZjMyKG8gKyAxNikgfSkpO1xuICBjb25zdCBpbmNsdWRlTW9kZWxzID0gbGlzdCgzMzYsIDgsIChvKSA9PiBnYW1lUGF0aChyLmNzdHIobyArIHIuaTMyKG8gKyA0KSkpKTtcbiAgY29uc3QgW251bUJsb2NrcywgYmxvY2tBdF0gPSBwYWlyKDM1Mik7XG4gIHIudGFibGUoYmxvY2tBdCwgbnVtQmxvY2tzLCA4KTtcbiAgY29uc3Qga3ZTaXplID0gci5pMzIoMzE2KTtcblxuICByZXR1cm4ge1xuICAgIHJlYWRlcjogciwgdmVyc2lvbiwgY2hlY2tzdW06IHIuaTMyKDgpID4+PiAwLCBuYW1lOiBnYW1lUGF0aChyLmNzdHIoMTIsIDY0KSksIGxlbmd0aDogci5pMzIoNzYpLFxuICAgIGV5ZVBvc2l0aW9uOiByLnZlYzMoODApLCBodWxsTWluOiByLnZlYzMoMTA0KSwgaHVsbE1heDogci52ZWMzKDExNiksIHZpZXdNaW46IHIudmVjMygxMjgpLCB2aWV3TWF4OiByLnZlYzMoMTQwKSxcbiAgICBmbGFnczogci5pMzIoMTUyKSwgbWFzczogci5mMzIoMzI4KSwgY29udGVudHM6IHIuaTMyKDMzMiksXG4gICAgc3VyZmFjZVByb3A6IHIuaTMyKDMwOCkgPyByLmNzdHIoci5pMzIoMzA4KSkgOiAnJyxcbiAgICBrZXlWYWx1ZXM6IGt2U2l6ZSA+IDAgPyByLmNzdHIoci5pMzIoMzEyKSwga3ZTaXplKSA6ICcnLFxuICAgIGJvbmVzLCBoaXRib3hTZXRzLCBhdHRhY2htZW50cywgYW5pbWF0aW9ucywgc2VxdWVuY2VzLCBwb3NlUGFyYW1ldGVycywgdGV4dHVyZXMsIHRleHR1cmVEaXJzLCBza2lucywgYm9keVBhcnRzLCBpbmNsdWRlTW9kZWxzLFxuICAgIGFuaW1CbG9ja05hbWU6IG51bUJsb2NrcyA+IDAgPyBnYW1lUGF0aChyLmNzdHIoci5pMzIoMzQ4KSkpIDogJycsXG4gICAgYW5pbUJsb2NrczogcmFuZ2UobnVtQmxvY2tzLCAoaSkgPT4gKHsgc3RhcnQ6IHIuaTMyKGJsb2NrQXQgKyBpICogOCksIGVuZDogci5pMzIoYmxvY2tBdCArIGkgKiA4ICsgNCkgfSkpLFxuICAgIG51bUJvbmVDb250cm9sbGVyczogci5pMzIoMTY0KSwgbnVtRmxleERlc2NzOiByLmkzMigyNjApLCBudW1GbGV4Q29udHJvbGxlcnM6IHIuaTMyKDI2OCksIG51bUlrQ2hhaW5zOiByLmkzMigyODQpLFxuICB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyBzb21tZXRzICgudnZkLCBcdTAwQUIgSURTViBcdTAwQkIpLCBhdmVjIHJlY29uc3RydWN0aW9uIHBhciBsYSB0YWJsZSBkZSBjb3JyZWN0aWZzIGRlIExPRC4gKi9cbmltcG9ydCB7IEJpbmFyeVJlYWRlciB9IGZyb20gJy4vYmluYXJ5LnRzJztcbmltcG9ydCB7IE1vZGVsRXJyb3IgfSBmcm9tICcuL2Vycm9ycy50cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVnZkRmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyOyBsb2RWZXJ0ZXhDb3VudHM6IG51bWJlcltdOyBjb3VudDogbnVtYmVyO1xuICBwb3NpdGlvbnM6IEZsb2F0MzJBcnJheTsgbm9ybWFsczogRmxvYXQzMkFycmF5OyB1dnM6IEZsb2F0MzJBcnJheTsgdGFuZ2VudHM6IEZsb2F0MzJBcnJheSB8IG51bGw7XG4gIGJvbmVJbmRpY2VzOiBVaW50OEFycmF5OyBib25lV2VpZ2h0czogRmxvYXQzMkFycmF5O1xuICAvKiogUG9zaXRpb24gZGUgY2hhcXVlIHNvbW1ldCBkYW5zIGxlIGZpY2hpZXIgKGF2YW50IGNvcnJlY3RpZnMpLCBwb3VyIHBvdXZvaXIgbGUgclx1MDBFOVx1MDBFOWNyaXJlLiAqL1xuICBzb3VyY2VJbmRleDogVWludDMyQXJyYXk7IHZlcnRleFN0YXJ0OiBudW1iZXI7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZVZ2ZChieXRlczogVWludDhBcnJheSwgbGFiZWw6IHN0cmluZyk6IFZ2ZEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICBpZiAoci5sZW5ndGggPCA2NCB8fCByLmNzdHIoMCwgNCkgIT09ICdJRFNWJykge1xuICAgIHRocm93IG5ldyBNb2RlbEVycm9yKCdGaWNoaWVyIGRlIHNvbW1ldHMgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuIGZpY2hpZXIgVlZEIHZhbGlkZS5gLCAnUlx1MDBFOWN1cFx1MDBFOXJleiB1bmUgbm91dmVsbGUgY29waWUgZHUgbW9kXHUwMEU4bGUgYXZlYyB0b3VzIHNlcyBmaWNoaWVycy4nKTtcbiAgfVxuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoNCk7XG4gIGlmICh2ZXJzaW9uICE9PSA0KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVkQgaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVkQgKHZlcnNpb24gYXR0ZW5kdWUgOiA0KS5gKTtcbiAgY29uc3QgbnVtTG9kcyA9IHIuaTMyKDEyKTtcbiAgY29uc3QgbG9kVmVydGV4Q291bnRzID0gci5pbnRzKDE2LCA4KS5zbGljZSgwLCBNYXRoLm1heCgxLCBudW1Mb2RzKSk7XG4gIGNvbnN0IG51bUZpeHVwcyA9IHIuaTMyKDQ4KSwgZml4dXBBdCA9IHIuaTMyKDUyKSwgdmVydGV4QXQgPSByLmkzMig1NiksIHRhbmdlbnRBdCA9IHIuaTMyKDYwKTtcblxuICAvLyBQbGFnZXMgc291cmNlIFx1MDBFMCByZWNvcGllciwgZGFucyBsJ29yZHJlIGF0dGVuZHUgcGFyIGxlIE1ETCBwb3VyIGxlIExPRCAwLlxuICBjb25zdCBydW5zOiBbbnVtYmVyLCBudW1iZXJdW10gPSBbXTtcbiAgaWYgKG51bUZpeHVwcyA+IDApIHtcbiAgICByLnRhYmxlKGZpeHVwQXQsIG51bUZpeHVwcywgMTIpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbnVtRml4dXBzOyBpKyspIHJ1bnMucHVzaChbci5pMzIoZml4dXBBdCArIGkgKiAxMiArIDQpLCByLmkzMihmaXh1cEF0ICsgaSAqIDEyICsgOCldKTtcbiAgfSBlbHNlIHJ1bnMucHVzaChbMCwgbG9kVmVydGV4Q291bnRzWzBdIV0pO1xuICBjb25zdCBjb3VudCA9IHJ1bnMucmVkdWNlKChuLCBydW4pID0+IG4gKyBydW5bMV0sIDApO1xuXG4gIGNvbnN0IHBvc2l0aW9ucyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgbm9ybWFscyA9IG5ldyBGbG9hdDMyQXJyYXkoY291bnQgKiAzKSwgdXZzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDIpO1xuICBjb25zdCBib25lSW5kaWNlcyA9IG5ldyBVaW50OEFycmF5KGNvdW50ICogNCksIGJvbmVXZWlnaHRzID0gbmV3IEZsb2F0MzJBcnJheShjb3VudCAqIDQpO1xuICBjb25zdCBoYXNUYW5nZW50cyA9IHRhbmdlbnRBdCA+IDAgJiYgdGFuZ2VudEF0IDwgci5sZW5ndGg7XG4gIGNvbnN0IHRhbmdlbnRzID0gaGFzVGFuZ2VudHMgPyBuZXcgRmxvYXQzMkFycmF5KGNvdW50ICogNCkgOiBudWxsO1xuICBjb25zdCBzb3VyY2VJbmRleCA9IG5ldyBVaW50MzJBcnJheShjb3VudCk7XG4gIGxldCB2ID0gMDtcbiAgZm9yIChjb25zdCBbc291cmNlLCBuXSBvZiBydW5zKSB7XG4gICAgci5uZWVkKHZlcnRleEF0ICsgc291cmNlICogNDgsIG4gKiA0OCk7XG4gICAgaWYgKGhhc1RhbmdlbnRzKSByLm5lZWQodGFuZ2VudEF0ICsgc291cmNlICogMTYsIG4gKiAxNik7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyssIHYrKykge1xuICAgICAgY29uc3QgbyA9IHZlcnRleEF0ICsgKHNvdXJjZSArIGkpICogNDg7XG4gICAgICBzb3VyY2VJbmRleFt2XSA9IHNvdXJjZSArIGk7XG4gICAgICBjb25zdCBpbmZsdWVuY2VzID0gTWF0aC5taW4oMywgci52aWV3LmdldFVpbnQ4KG8gKyAxNSkpO1xuICAgICAgbGV0IHRvdGFsID0gMDtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSB7XG4gICAgICAgIGNvbnN0IHcgPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgayAqIDQsIHRydWUpO1xuICAgICAgICBib25lV2VpZ2h0c1t2ICogNCArIGtdID0gdztcbiAgICAgICAgYm9uZUluZGljZXNbdiAqIDQgKyBrXSA9IHIudmlldy5nZXRVaW50OChvICsgMTIgKyBrKTtcbiAgICAgICAgdG90YWwgKz0gdztcbiAgICAgIH1cbiAgICAgIGlmICh0b3RhbCA+IDApIGZvciAobGV0IGsgPSAwOyBrIDwgaW5mbHVlbmNlczsgaysrKSBib25lV2VpZ2h0c1t2ICogNCArIGtdISAvPSB0b3RhbDtcbiAgICAgIGVsc2UgYm9uZVdlaWdodHNbdiAqIDRdID0gMTtcbiAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgMzsgaysrKSB7XG4gICAgICAgIHBvc2l0aW9uc1t2ICogMyArIGtdID0gci52aWV3LmdldEZsb2F0MzIobyArIDE2ICsgayAqIDQsIHRydWUpO1xuICAgICAgICBub3JtYWxzW3YgKiAzICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMihvICsgMjggKyBrICogNCwgdHJ1ZSk7XG4gICAgICB9XG4gICAgICB1dnNbdiAqIDJdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQwLCB0cnVlKTtcbiAgICAgIHV2c1t2ICogMiArIDFdID0gci52aWV3LmdldEZsb2F0MzIobyArIDQ0LCB0cnVlKTtcbiAgICAgIGlmICh0YW5nZW50cykgZm9yIChsZXQgayA9IDA7IGsgPCA0OyBrKyspIHRhbmdlbnRzW3YgKiA0ICsga10gPSByLnZpZXcuZ2V0RmxvYXQzMih0YW5nZW50QXQgKyAoc291cmNlICsgaSkgKiAxNiArIGsgKiA0LCB0cnVlKTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgdmVyc2lvbiwgY2hlY2tzdW06IHIudTMyKDgpLCBudW1Mb2RzLCBsb2RWZXJ0ZXhDb3VudHMsIGNvdW50LCBwb3NpdGlvbnMsIG5vcm1hbHMsIHV2cywgdGFuZ2VudHMsIGJvbmVJbmRpY2VzLCBib25lV2VpZ2h0cywgc291cmNlSW5kZXgsIHZlcnRleFN0YXJ0OiB2ZXJ0ZXhBdCB9O1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyB0cmlhbmdsZXMgb3B0aW1pc1x1MDBFOXMgKC52dHgpLiBTdHJ1Y3R1cmVzIGNvbXBhY3RcdTAwRTllcyBcdTAwRTAgbCdvY3RldCBwclx1MDBFOHMgKG9wdGltaXplLmgpLiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBWdHhMb2QgeyBzd2l0Y2hQb2ludDogbnVtYmVyOyAvKiogUGFyIG1lc2ggOiBpbmRpY2VzIGRlIHNvbW1ldHMgcmVsYXRpZnMgYXUgbWVzaCwgZW4gbGlzdGUgZGUgdHJpYW5nbGVzLiAqLyBtZXNoZXM6IFVpbnQzMkFycmF5W107IH1cbmV4cG9ydCBpbnRlcmZhY2UgVnR4RmlsZSB7XG4gIHZlcnNpb246IG51bWJlcjsgY2hlY2tzdW06IG51bWJlcjsgbnVtTG9kczogbnVtYmVyO1xuICAvKiogW2JvZHlwYXJ0XVttb2RcdTAwRThsZV1bbG9kXSAqL1xuICBib2R5UGFydHM6IFZ0eExvZFtdW11bXTtcbn1cblxuY29uc3QgU1RSSVBfSVNfVFJJU1RSSVAgPSAweDAyO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VWdHgoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcsIG1kbFZlcnNpb246IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCByID0gbmV3IEJpbmFyeVJlYWRlcihieXRlcywgbGFiZWwpO1xuICByLm5lZWQoMCwgMzYpO1xuICBjb25zdCB2ZXJzaW9uID0gci5pMzIoMCk7XG4gIGlmICh2ZXJzaW9uICE9PSA3KSB0aHJvdyBuZXcgTW9kZWxFcnJvcignVmVyc2lvbiBWVFggaW5jb21wYXRpYmxlJywgYCR7bGFiZWx9IHV0aWxpc2UgbGEgdmVyc2lvbiAke3ZlcnNpb259IGR1IGZvcm1hdCBWVFggKHZlcnNpb24gYXR0ZW5kdWUgOiA3KS5gLCAnQ2UgbW9kXHUwMEU4bGUgYSBcdTAwRTl0XHUwMEU5IGNvbXBpbFx1MDBFOSBwb3VyIHVuIGF1dHJlIGpldS4nKTtcbiAgLy8gTGEgdmVyc2lvbiA0OSBleGlzdGUgYXZlYyBkZXV4IGFnZW5jZW1lbnRzICh0b3BvbG9naWUgZW4gcGx1cykgOiBvbiBlc3NhaWUgbGUgZm9ybWF0IENTUyBkJ2Fib3JkLlxuICB0cnkge1xuICAgIHJldHVybiByZWFkKHIsIDI1LCAyNyk7XG4gIH0gY2F0Y2ggKGUpIHtcbiAgICBpZiAobWRsVmVyc2lvbiA8IDQ5KSB0aHJvdyBlO1xuICAgIHJldHVybiByZWFkKHIsIDMzLCAzNSk7XG4gIH1cbn1cblxuZnVuY3Rpb24gcmVhZChyOiBCaW5hcnlSZWFkZXIsIGdyb3VwU2l6ZTogbnVtYmVyLCBzdHJpcFNpemU6IG51bWJlcik6IFZ0eEZpbGUge1xuICBjb25zdCBudW1Mb2RzID0gci5pMzIoMjApLCBudW1QYXJ0cyA9IHIuaTMyKDI4KSwgcGFydEF0ID0gci5pMzIoMzIpO1xuICByLnRhYmxlKHBhcnRBdCwgbnVtUGFydHMsIDgpO1xuICBjb25zdCBib2R5UGFydHM6IFZ0eExvZFtdW11bXSA9IFtdO1xuICBmb3IgKGxldCBwID0gMDsgcCA8IG51bVBhcnRzOyBwKyspIHtcbiAgICBjb25zdCBwbyA9IHBhcnRBdCArIHAgKiA4LCBuTW9kZWxzID0gci5pMzIocG8pLCBtb2RlbEF0ID0gcG8gKyByLmkzMihwbyArIDQpO1xuICAgIHIudGFibGUobW9kZWxBdCwgbk1vZGVscywgOCk7XG4gICAgY29uc3QgbW9kZWxzOiBWdHhMb2RbXVtdID0gW107XG4gICAgZm9yIChsZXQgbSA9IDA7IG0gPCBuTW9kZWxzOyBtKyspIHtcbiAgICAgIGNvbnN0IG1vID0gbW9kZWxBdCArIG0gKiA4LCBuTG9kcyA9IHIuaTMyKG1vKSwgbG9kQXQgPSBtbyArIHIuaTMyKG1vICsgNCk7XG4gICAgICByLnRhYmxlKGxvZEF0LCBuTG9kcywgMTIpO1xuICAgICAgY29uc3QgbG9kczogVnR4TG9kW10gPSBbXTtcbiAgICAgIGZvciAobGV0IGwgPSAwOyBsIDwgbkxvZHM7IGwrKykge1xuICAgICAgICBjb25zdCBsbyA9IGxvZEF0ICsgbCAqIDEyLCBuTWVzaGVzID0gci5pMzIobG8pLCBtZXNoQXQgPSBsbyArIHIuaTMyKGxvICsgNCk7XG4gICAgICAgIHIudGFibGUobWVzaEF0LCBuTWVzaGVzLCA5KTtcbiAgICAgICAgY29uc3QgbWVzaGVzOiBVaW50MzJBcnJheVtdID0gW107XG4gICAgICAgIGZvciAobGV0IGsgPSAwOyBrIDwgbk1lc2hlczsgaysrKSB7XG4gICAgICAgICAgY29uc3QgbyA9IG1lc2hBdCArIGsgKiA5O1xuICAgICAgICAgIG1lc2hlcy5wdXNoKHJlYWRNZXNoKHIsIG8gKyByLmkzMihvICsgNCksIHIuaTMyKG8pLCBncm91cFNpemUsIHN0cmlwU2l6ZSkpO1xuICAgICAgICB9XG4gICAgICAgIGxvZHMucHVzaCh7IHN3aXRjaFBvaW50OiByLmYzMihsbyArIDgpLCBtZXNoZXMgfSk7XG4gICAgICB9XG4gICAgICBtb2RlbHMucHVzaChsb2RzKTtcbiAgICB9XG4gICAgYm9keVBhcnRzLnB1c2gobW9kZWxzKTtcbiAgfVxuICByZXR1cm4geyB2ZXJzaW9uOiByLmkzMigwKSwgY2hlY2tzdW06IHIudTMyKDE2KSwgbnVtTG9kcywgYm9keVBhcnRzIH07XG59XG5cbmZ1bmN0aW9uIHJlYWRNZXNoKHI6IEJpbmFyeVJlYWRlciwgYXQ6IG51bWJlciwgY291bnQ6IG51bWJlciwgZ3JvdXBTaXplOiBudW1iZXIsIHN0cmlwU2l6ZTogbnVtYmVyKTogVWludDMyQXJyYXkge1xuICByLnRhYmxlKGF0LCBjb3VudCwgZ3JvdXBTaXplKTtcbiAgY29uc3Qgb3V0OiBudW1iZXJbXSA9IFtdO1xuICBmb3IgKGxldCBnID0gMDsgZyA8IGNvdW50OyBnKyspIHtcbiAgICBjb25zdCBvID0gYXQgKyBnICogZ3JvdXBTaXplO1xuICAgIGNvbnN0IG5WZXJ0cyA9IHIuaTMyKG8pLCB2ZXJ0QXQgPSBvICsgci5pMzIobyArIDQpLCBuSWR4ID0gci5pMzIobyArIDgpLCBpZHhBdCA9IG8gKyByLmkzMihvICsgMTIpLCBuU3RyaXBzID0gci5pMzIobyArIDE2KSwgc3RyaXBBdCA9IG8gKyByLmkzMihvICsgMjApO1xuICAgIHIudGFibGUodmVydEF0LCBuVmVydHMsIDkpO1xuICAgIHIudGFibGUoaWR4QXQsIG5JZHgsIDIpO1xuICAgIHIudGFibGUoc3RyaXBBdCwgblN0cmlwcywgc3RyaXBTaXplKTtcbiAgICBjb25zdCB2ZXJ0ZXggPSAoaTogbnVtYmVyKTogbnVtYmVyID0+IHtcbiAgICAgIGNvbnN0IGxvY2FsID0gci51MTYoaWR4QXQgKyBpICogMik7XG4gICAgICBpZiAobG9jYWwgPj0gblZlcnRzKSB0aHJvdyBuZXcgTW9kZWxFcnJvcignR1x1MDBFOW9tXHUwMEU5dHJpZSBpbnZhbGlkZScsIGAke3IubGFiZWx9IGNvbnRpZW50IHVuIHRyaWFuZ2xlIHF1aSB1dGlsaXNlIHVuIHNvbW1ldCBpbmV4aXN0YW50LmAsICdMZSBmaWNoaWVyIGVzdCBwcm9iYWJsZW1lbnQgZW5kb21tYWdcdTAwRTkuJyk7XG4gICAgICByZXR1cm4gci51MTYodmVydEF0ICsgbG9jYWwgKiA5ICsgNCk7XG4gICAgfTtcbiAgICBmb3IgKGxldCBzID0gMDsgcyA8IG5TdHJpcHM7IHMrKykge1xuICAgICAgY29uc3Qgc28gPSBzdHJpcEF0ICsgcyAqIHN0cmlwU2l6ZSwgbiA9IHIuaTMyKHNvKSwgZmlyc3QgPSByLmkzMihzbyArIDQpLCBmbGFncyA9IHIudTgoc28gKyAxOCk7XG4gICAgICBpZiAoZmxhZ3MgJiBTVFJJUF9JU19UUklTVFJJUCkge1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSArIDIgPCBuOyBpKyspIHtcbiAgICAgICAgICBjb25zdCBhID0gdmVydGV4KGZpcnN0ICsgaSksIGIgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMSksIGMgPSB2ZXJ0ZXgoZmlyc3QgKyBpICsgMik7XG4gICAgICAgICAgaWYgKGEgIT09IGIgJiYgYiAhPT0gYyAmJiBhICE9PSBjKSBvdXQucHVzaCguLi4oaSAmIDEgPyBbYiwgYSwgY10gOiBbYSwgYiwgY10pKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBvdXQucHVzaCh2ZXJ0ZXgoZmlyc3QgKyBpKSk7XG4gICAgfVxuICB9XG4gIHJldHVybiBVaW50MzJBcnJheS5mcm9tKG91dCk7XG59XG4iLCAiLyoqXG4gKiBMZWN0dXJlIGRlcyB2b2x1bWVzIGRlIGNvbGxpc2lvbiAoLnBoeSkuXG4gKiBMZSBmb3JtYXQgZGVzIHN1cmZhY2VzIGNvbXBhY3RlcyBlc3QgY2VsdWkgZCdJVlAvSGF2b2sgOyBpbCBuJ2VzdCBwYXMgZFx1MDBFOWNyaXQgZGFucyBsZSBTREsgcHVibGljLFxuICogbCdhZ2VuY2VtZW50IHN1aXZpIGljaSBlc3QgY2VsdWkgZG9jdW1lbnRcdTAwRTkgcGFyIGxlcyBvdXRpbHMgbGlicmVzIChDcm93YmFyLCBWUGh5c2ljcy1Kb2x0KS5cbiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcbmltcG9ydCB7IHBhcnNlS2V5VmFsdWVzIH0gZnJvbSAnLi9rZXl2YWx1ZXMudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFBoeVNvbGlkIHtcbiAgaW5kZXg6IG51bWJlcjsgbmFtZTogc3RyaW5nOyBwYXJlbnQ6IHN0cmluZzsgbWFzczogbnVtYmVyOyBzdXJmYWNlUHJvcDogc3RyaW5nO1xuICAvKiogVHJpYW5nbGVzIGNvbnZleGVzLCAzIHNvbW1ldHMgZGUgMyBjb29yZG9ublx1MDBFOWVzIGNoYWN1biwgZW4gdW5pdFx1MDBFOXMgU291cmNlLiAqL1xuICB0cmlhbmdsZXM6IEZsb2F0MzJBcnJheTsgbnVtQ29udmV4OiBudW1iZXI7XG59XG5leHBvcnQgaW50ZXJmYWNlIFBoeUZpbGUgeyBjaGVja3N1bTogbnVtYmVyOyBzb2xpZHM6IFBoeVNvbGlkW107IG51bUNvbnN0cmFpbnRzOiBudW1iZXI7IHRvdGFsTWFzczogbnVtYmVyOyB9XG5cbmNvbnN0IElOQ0hFU19QRVJfTUVURVIgPSAzOS4zNzAwNzg3O1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VQaHkoYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcpOiBQaHlGaWxlIHtcbiAgY29uc3QgciA9IG5ldyBCaW5hcnlSZWFkZXIoYnl0ZXMsIGxhYmVsKTtcbiAgY29uc3QgaGVhZGVyU2l6ZSA9IHIuaTMyKDApLCBjb3VudCA9IHIuaTMyKDgpO1xuICBpZiAoaGVhZGVyU2l6ZSAhPT0gMTYgfHwgY291bnQgPCAwIHx8IGNvdW50ID4gNDA5NikgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0ZpY2hpZXIgcGh5c2lxdWUgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuIGZpY2hpZXIgUEhZIHZhbGlkZS5gKTtcbiAgY29uc3Qgc29saWRzOiBQaHlTb2xpZFtdID0gW107XG4gIGxldCBhdCA9IGhlYWRlclNpemU7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgY291bnQ7IGkrKykge1xuICAgIGNvbnN0IHNpemUgPSByLmkzMihhdCksIHN0YXJ0ID0gYXQgKyA0O1xuICAgIHIubmVlZChzdGFydCwgc2l6ZSk7XG4gICAgc29saWRzLnB1c2goeyBpbmRleDogaSwgbmFtZTogJycsIHBhcmVudDogJycsIG1hc3M6IDAsIHN1cmZhY2VQcm9wOiAnJywgLi4ucmVhZFN1cmZhY2Uociwgc3RhcnQsIHNpemUpIH0pO1xuICAgIGF0ID0gc3RhcnQgKyBzaXplO1xuICB9XG4gIGxldCBudW1Db25zdHJhaW50cyA9IDAsIHRvdGFsTWFzcyA9IDA7XG4gIGNvbnN0IHRleHQgPSBhdCA8IHIubGVuZ3RoID8gci5jc3RyKGF0LCByLmxlbmd0aCAtIGF0KSA6ICcnO1xuICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBwYXJzZUtleVZhbHVlcyh0ZXh0KSkge1xuICAgIGlmICh0eXBlb2YgdmFsdWUgPT09ICdzdHJpbmcnKSBjb250aW51ZTtcbiAgICBjb25zdCBnZXQgPSAoazogc3RyaW5nKTogc3RyaW5nID0+IHsgY29uc3QgdiA9IHZhbHVlLmZpbmQoKGUpID0+IGVbMF0udG9Mb3dlckNhc2UoKSA9PT0gayk/LlsxXTsgcmV0dXJuIHR5cGVvZiB2ID09PSAnc3RyaW5nJyA/IHYgOiAnJzsgfTtcbiAgICBpZiAoa2V5ID09PSAnc29saWQnKSB7XG4gICAgICBjb25zdCBzID0gc29saWRzW051bWJlcihnZXQoJ2luZGV4JykpXTtcbiAgICAgIGlmIChzKSBPYmplY3QuYXNzaWduKHMsIHsgbmFtZTogZ2V0KCduYW1lJyksIHBhcmVudDogZ2V0KCdwYXJlbnQnKSwgbWFzczogTnVtYmVyKGdldCgnbWFzcycpKSB8fCAwLCBzdXJmYWNlUHJvcDogZ2V0KCdzdXJmYWNlcHJvcCcpIH0pO1xuICAgIH0gZWxzZSBpZiAoa2V5ID09PSAncmFnZG9sbGNvbnN0cmFpbnQnKSBudW1Db25zdHJhaW50cysrO1xuICAgIGVsc2UgaWYgKGtleSA9PT0gJ2VkaXRwYXJhbXMnKSB0b3RhbE1hc3MgPSBOdW1iZXIoZ2V0KCd0b3RhbG1hc3MnKSkgfHwgMDtcbiAgfVxuICByZXR1cm4geyBjaGVja3N1bTogci51MzIoMTIpLCBzb2xpZHMsIG51bUNvbnN0cmFpbnRzLCB0b3RhbE1hc3M6IHRvdGFsTWFzcyB8fCBzb2xpZHMucmVkdWNlKChtLCBzKSA9PiBtICsgcy5tYXNzLCAwKSB9O1xufVxuXG5mdW5jdGlvbiByZWFkU3VyZmFjZShyOiBCaW5hcnlSZWFkZXIsIHN0YXJ0OiBudW1iZXIsIHNpemU6IG51bWJlcik6IHsgdHJpYW5nbGVzOiBGbG9hdDMyQXJyYXk7IG51bUNvbnZleDogbnVtYmVyIH0ge1xuICAvLyBFbi10XHUwMEVBdGUgXHUwMEFCIFZQSFkgXHUwMEJCICgyOCBvY3RldHMpIHN1ciBsZXMgZmljaGllcnMgclx1MDBFOWNlbnRzLCBhYnNlbnQgc3VyIGxlcyBwbHVzIGFuY2llbnMuXG4gIGNvbnN0IGlzVnBoeSA9IHNpemUgPj0gOCAmJiByLmNzdHIoc3RhcnQsIDQpID09PSAnVlBIWSc7XG4gIGlmIChpc1ZwaHkgJiYgci5pMTYoc3RhcnQgKyA2KSAhPT0gMCkgcmV0dXJuIHsgdHJpYW5nbGVzOiBuZXcgRmxvYXQzMkFycmF5KDApLCBudW1Db252ZXg6IDAgfTsgLy8gTU9QUCA6IHBhcyBkZSBodWxscyBzaW1wbGVzXG4gIGNvbnN0IHN1cmZhY2UgPSBzdGFydCArIChpc1ZwaHkgPyAyOCA6IDApO1xuICBpZiAoc3VyZmFjZSArIDQ4ID4gc3RhcnQgKyBzaXplKSByZXR1cm4geyB0cmlhbmdsZXM6IG5ldyBGbG9hdDMyQXJyYXkoMCksIG51bUNvbnZleDogMCB9O1xuICBjb25zdCBvdXQ6IG51bWJlcltdID0gW107XG4gIGxldCBudW1Db252ZXggPSAwO1xuICBjb25zdCBzdGFjayA9IFtzdXJmYWNlICsgci5pMzIoc3VyZmFjZSArIDMyKV07XG4gIGxldCBndWFyZCA9IDA7XG4gIHdoaWxlIChzdGFjay5sZW5ndGggJiYgZ3VhcmQrKyA8IDEwMDAwMCkge1xuICAgIGNvbnN0IG5vZGUgPSBzdGFjay5wb3AoKSE7XG4gICAgY29uc3QgcmlnaHQgPSByLmkzMihub2RlKSwgbGVkZ2VPZmZzZXQgPSByLmkzMihub2RlICsgNCk7XG4gICAgaWYgKHJpZ2h0ICE9PSAwKSB7IHN0YWNrLnB1c2gobm9kZSArIHJpZ2h0LCBub2RlICsgMjgpOyBjb250aW51ZTsgfVxuICAgIGNvbnN0IGxlZGdlID0gbm9kZSArIGxlZGdlT2Zmc2V0LCBwb2ludHMgPSBsZWRnZSArIHIuaTMyKGxlZGdlKSwgbiA9IHIuaTE2KGxlZGdlICsgMTIpO1xuICAgIHIudGFibGUobGVkZ2UgKyAxNiwgbiwgMTYpO1xuICAgIG51bUNvbnZleCsrO1xuICAgIGZvciAobGV0IHQgPSAwOyB0IDwgbjsgdCsrKSB7XG4gICAgICBmb3IgKGxldCBlID0gMDsgZSA8IDM7IGUrKykge1xuICAgICAgICBjb25zdCBwID0gcG9pbnRzICsgKHIudTMyKGxlZGdlICsgMTYgKyB0ICogMTYgKyA0ICsgZSAqIDQpICYgMHhmZmZmKSAqIDE2O1xuICAgICAgICBjb25zdCB4ID0gci5mMzIocCksIHkgPSByLmYzMihwICsgNCksIHogPSByLmYzMihwICsgOCk7XG4gICAgICAgIG91dC5wdXNoKHggKiBJTkNIRVNfUEVSX01FVEVSLCB6ICogSU5DSEVTX1BFUl9NRVRFUiwgLXkgKiBJTkNIRVNfUEVSX01FVEVSKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIHsgdHJpYW5nbGVzOiBGbG9hdDMyQXJyYXkuZnJvbShvdXQpLCBudW1Db252ZXggfTtcbn1cbiIsICIvKiogUlx1MDBFOWZcdTAwRTlyZW5jZSB2ZXJzIHVuIGZpY2hpZXIgOiBzdXIgbGUgZGlzcXVlLCBvdSBcdTAwRTAgbCdpbnRcdTAwRTlyaWV1ciBkJ3VuZSBhcmNoaXZlIFZQSyBkdSBqZXUuICovXG5leHBvcnQgdHlwZSBGaWxlUmVmID0geyBraW5kOiAnZGlzayc7IHBhdGg6IHN0cmluZyB9IHwgeyBraW5kOiAndnBrJzsgYXJjaGl2ZTogc3RyaW5nOyBwYXRoOiBzdHJpbmcgfTtcbmV4cG9ydCBpbnRlcmZhY2UgRmlsZUhpdCB7IHJlZjogRmlsZVJlZjsgZGF0YTogVWludDhBcnJheTsgfVxuXG4vKiogQWNjXHUwMEU4cyBhdXggZmljaGllcnMsIGZvdXJuaSBwYXIgbGUgcHJvY2Vzc3VzIHByaW5jaXBhbCAob3UgcGFyIE5vZGUgZGFucyBsZXMgdGVzdHMpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBGaWxlUHJvdmlkZXIge1xuICByZWFkKHJlZjogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdD47XG4gIC8qKiBGaWNoaWVyIHZvaXNpbiBkdSBtb2RcdTAwRThsZSAobVx1MDBFQW1lIGRvc3NpZXIpLiAqL1xuICBzaWJsaW5nKHJlZjogRmlsZVJlZiwgbmFtZTogc3RyaW5nKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD47XG4gIC8qKiBGaWNoaWVyIHBhciBjaGVtaW4gZGUgamV1IChcdTAwQUIgbWF0ZXJpYWxzL1x1MjAyNiBcdTAwQkIpLCBjaGVyY2hcdTAwRTkgcHJcdTAwRThzIGR1IG1vZFx1MDBFOGxlIHB1aXMgZGFucyBsZSBqZXUuICovXG4gIHJlc29sdmUoZ2FtZVBhdGg6IHN0cmluZywgY29udGV4dDogRmlsZVJlZik6IFByb21pc2U8RmlsZUhpdCB8IG51bGw+O1xufVxuXG5leHBvcnQgY29uc3QgcmVmUGF0aCA9IChyOiBGaWxlUmVmKTogc3RyaW5nID0+IChyLmtpbmQgPT09ICdkaXNrJyA/IHIucGF0aCA6IGAke3IuYXJjaGl2ZX1cXFxcJHtyLnBhdGgucmVwbGFjZSgvXFwvL2csICdcXFxcJyl9YCk7XG5leHBvcnQgY29uc3QgcmVmS2V5ID0gKHI6IEZpbGVSZWYpOiBzdHJpbmcgPT4gcmVmUGF0aChyKS50b0xvd2VyQ2FzZSgpO1xuZXhwb3J0IGNvbnN0IHJlZk5hbWUgPSAocjogRmlsZVJlZik6IHN0cmluZyA9PiByLnBhdGguc3BsaXQoL1tcXFxcL10vKS5wb3AoKSA/PyByLnBhdGg7XG4iLCAiLyoqIEFzc2VtYmxlIHVuIG1vZFx1MDBFOGxlIGNvbXBsZXQgXHUwMEUwIHBhcnRpciBkdSAubWRsIGV0IGRlIHNlcyBmaWNoaWVycyBhc3NvY2lcdTAwRTlzLiAqL1xuaW1wb3J0IHsgTW9kZWxFcnJvciwgdHlwZSBEaWFnbm9zdGljIH0gZnJvbSAnLi9lcnJvcnMudHMnO1xuaW1wb3J0IHsgcGFyc2VNZGwsIHR5cGUgTWRsRmlsZSB9IGZyb20gJy4vbWRsLnRzJztcbmltcG9ydCB7IHBhcnNlVnZkLCB0eXBlIFZ2ZEZpbGUgfSBmcm9tICcuL3Z2ZC50cyc7XG5pbXBvcnQgeyBwYXJzZVZ0eCwgdHlwZSBWdHhGaWxlIH0gZnJvbSAnLi92dHgudHMnO1xuaW1wb3J0IHsgcGFyc2VQaHksIHR5cGUgUGh5RmlsZSB9IGZyb20gJy4vcGh5LnRzJztcbmltcG9ydCB7IHJlZk5hbWUsIHJlZlBhdGgsIHR5cGUgRmlsZUhpdCwgdHlwZSBGaWxlUHJvdmlkZXIsIHR5cGUgRmlsZVJlZiB9IGZyb20gJy4vcHJvdmlkZXIudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEFzc29jaWF0ZWRGaWxlIHsga2luZDogJ01ETCcgfCAnVlZEJyB8ICdWVFgnIHwgJ1BIWScgfCAnQU5JJzsgbmFtZTogc3RyaW5nOyBwYXRoOiBzdHJpbmc7IHNpemU6IG51bWJlcjsgc3RhdHVzOiAnb2snIHwgJ2Fic2VudCcgfCAnaW52YWxpZGUnOyBvcHRpb25hbDogYm9vbGVhbjsgbm90ZTogc3RyaW5nOyB9XG5leHBvcnQgaW50ZXJmYWNlIEFuaW1Tb3VyY2UgeyBtZGw6IE1kbEZpbGU7IGFuaTogVWludDhBcnJheSB8IG51bGw7IGxhYmVsOiBzdHJpbmc7IH1cblxuZXhwb3J0IGludGVyZmFjZSBMb2FkZWRNb2RlbCB7XG4gIHJlZjogRmlsZVJlZjsgbWRsOiBNZGxGaWxlO1xuICAvKiogQWJzZW50cyBwb3VyIHVuIE1ETCBxdWkgbmUgY29udGllbnQgcXVlIGRlcyBhbmltYXRpb25zLiAqL1xuICB2dmQ6IFZ2ZEZpbGUgfCBudWxsOyB2dHg6IFZ0eEZpbGUgfCBudWxsOyBwaHk6IFBoeUZpbGUgfCBudWxsO1xuICAvKiogTGUgbW9kXHUwMEU4bGUgbHVpLW1cdTAwRUFtZSBwdWlzIGxlcyBtb2RcdTAwRThsZXMgZCdhbmltYXRpb25zIGluY2x1cy4gKi9cbiAgYW5pbVNvdXJjZXM6IEFuaW1Tb3VyY2VbXTtcbiAgZmlsZXM6IEFzc29jaWF0ZWRGaWxlW107IGRpYWdub3N0aWNzOiBEaWFnbm9zdGljW107XG59XG5cbmNvbnN0IFZUWF9TVUZGSVhFUyA9IFsnLmR4OTAudnR4JywgJy5keDgwLnZ0eCcsICcuc3cudnR4JywgJy52dHgnXTtcblxuY29uc3QgYXNFcnJvciA9IChlOiB1bmtub3duKTogeyB0aXRsZTogc3RyaW5nOyBtZXNzYWdlOiBzdHJpbmcgfSA9PlxuICBlIGluc3RhbmNlb2YgTW9kZWxFcnJvciA/IGUgOiB7IHRpdGxlOiAnRXJyZXVyIGRlIGxlY3R1cmUnLCBtZXNzYWdlOiBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSkgfTtcblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRNb2RlbChwcm92aWRlcjogRmlsZVByb3ZpZGVyLCByZWY6IEZpbGVSZWYpOiBQcm9taXNlPExvYWRlZE1vZGVsPiB7XG4gIGNvbnN0IGhpdCA9IGF3YWl0IHByb3ZpZGVyLnJlYWQocmVmKTtcbiAgY29uc3QgbGFiZWwgPSByZWZOYW1lKHJlZiksIGJhc2UgPSBsYWJlbC5yZXBsYWNlKC9cXC5tZGwkL2ksICcnKTtcbiAgY29uc3QgbWRsID0gcGFyc2VNZGwoaGl0LmRhdGEsIGxhYmVsKTtcbiAgY29uc3QgZmlsZXM6IEFzc29jaWF0ZWRGaWxlW10gPSBbXSwgZGlhZ25vc3RpY3M6IERpYWdub3N0aWNbXSA9IFtdO1xuICBjb25zdCByZWNvcmQgPSAoa2luZDogQXNzb2NpYXRlZEZpbGVbJ2tpbmQnXSwgaDogRmlsZUhpdCB8IG51bGwsIG5hbWU6IHN0cmluZywgb3B0aW9uYWw6IGJvb2xlYW4sIG5vdGUgPSAnJywgc3RhdHVzOiBBc3NvY2lhdGVkRmlsZVsnc3RhdHVzJ10gPSBoID8gJ29rJyA6ICdhYnNlbnQnKTogdm9pZCA9PiB7XG4gICAgZmlsZXMucHVzaCh7IGtpbmQsIG5hbWU6IGggPyByZWZOYW1lKGgucmVmKSA6IG5hbWUsIHBhdGg6IGggPyByZWZQYXRoKGgucmVmKSA6ICcnLCBzaXplOiBoPy5kYXRhLmxlbmd0aCA/PyAwLCBzdGF0dXMsIG9wdGlvbmFsLCBub3RlIH0pO1xuICB9O1xuICByZWNvcmQoJ01ETCcsIGhpdCwgbGFiZWwsIGZhbHNlKTtcblxuICBjb25zdCBnYW1lQmFzZSA9IGBtb2RlbHMvJHttZGwubmFtZS50b0xvd2VyQ2FzZSgpLnJlcGxhY2UoL15tb2RlbHNcXC8vLCAnJykucmVwbGFjZSgvXFwubWRsJC8sICcnKX1gO1xuICBjb25zdCBmaW5kID0gYXN5bmMgKHN1ZmZpeDogc3RyaW5nKTogUHJvbWlzZTxGaWxlSGl0IHwgbnVsbD4gPT5cbiAgICAoYXdhaXQgcHJvdmlkZXIuc2libGluZyhyZWYsIGJhc2UgKyBzdWZmaXgpKSA/PyAoYXdhaXQgcHJvdmlkZXIucmVzb2x2ZShnYW1lQmFzZSArIHN1ZmZpeCwgcmVmKSk7XG5cbiAgY29uc3QgaGFzTWVzaGVzID0gbWRsLmJvZHlQYXJ0cy5zb21lKChiKSA9PiBiLm1vZGVscy5zb21lKChtKSA9PiBtLm1lc2hlcy5sZW5ndGggPiAwKSk7XG4gIGxldCB2dmQ6IFZ2ZEZpbGUgfCBudWxsID0gbnVsbCwgdnR4OiBWdHhGaWxlIHwgbnVsbCA9IG51bGwsIHBoeTogUGh5RmlsZSB8IG51bGwgPSBudWxsO1xuXG4gIGlmIChoYXNNZXNoZXMpIHtcbiAgICBjb25zdCB2dmRIaXQgPSBhd2FpdCBmaW5kKCcudnZkJyk7XG4gICAgbGV0IHZ0eEhpdDogRmlsZUhpdCB8IG51bGwgPSBudWxsO1xuICAgIGZvciAoY29uc3QgcyBvZiBWVFhfU1VGRklYRVMpIGlmICgodnR4SGl0ID0gYXdhaXQgZmluZChzKSkpIGJyZWFrO1xuICAgIGNvbnN0IG1pc3NpbmcgPSBbIXZ2ZEhpdCAmJiBgJHtiYXNlfS52dmQgKHNvbW1ldHMpYCwgIXZ0eEhpdCAmJiBgJHtiYXNlfS5keDkwLnZ0eCAodHJpYW5nbGVzKWBdLmZpbHRlcihCb29sZWFuKTtcbiAgICBpZiAobWlzc2luZy5sZW5ndGgpIHtcbiAgICAgIHRocm93IG5ldyBNb2RlbEVycm9yKFxuICAgICAgICBtaXNzaW5nLmxlbmd0aCA+IDEgPyAnRmljaGllcnMgYXNzb2NpXHUwMEU5cyBtYW5xdWFudHMnIDogJ0ZpY2hpZXIgYXNzb2NpXHUwMEU5IG1hbnF1YW50JyxcbiAgICAgICAgYExlIGZpY2hpZXIgLm1kbCBuZSBjb250aWVudCBwYXMgbGEgZm9ybWUgZHUgbW9kXHUwMEU4bGUgXHUwMEUwIGx1aSBzZXVsLiBJbCBtYW5xdWUgOiAke21pc3Npbmcuam9pbignIGV0ICcpfS5gLFxuICAgICAgICBgUGxhY2V6ICR7bWlzc2luZy5sZW5ndGggPiAxID8gJ2NlcyBmaWNoaWVycycgOiAnY2UgZmljaGllcid9IGRhbnMgbGUgbVx1MDBFQW1lIGRvc3NpZXIgcXVlICR7bGFiZWx9LCBwdWlzIHJvdXZyZXogbGUgbW9kXHUwMEU4bGUuYCxcbiAgICAgICk7XG4gICAgfVxuICAgIHZ2ZCA9IHBhcnNlVnZkKHZ2ZEhpdCEuZGF0YSwgcmVmTmFtZSh2dmRIaXQhLnJlZikpO1xuICAgIHZ0eCA9IHBhcnNlVnR4KHZ0eEhpdCEuZGF0YSwgcmVmTmFtZSh2dHhIaXQhLnJlZiksIG1kbC52ZXJzaW9uKTtcbiAgICByZWNvcmQoJ1ZWRCcsIHZ2ZEhpdCwgJycsIGZhbHNlKTtcbiAgICByZWNvcmQoJ1ZUWCcsIHZ0eEhpdCwgJycsIGZhbHNlKTtcbiAgICBmb3IgKGNvbnN0IFtmLCBoXSBvZiBbW3Z2ZCwgdnZkSGl0IV0sIFt2dHgsIHZ0eEhpdCFdXSBhcyBjb25zdCkge1xuICAgICAgaWYgKGYuY2hlY2tzdW0gIT09IG1kbC5jaGVja3N1bSkge1xuICAgICAgICBkaWFnbm9zdGljcy5wdXNoKHsgc2V2ZXJpdHk6ICdhdmVydGlzc2VtZW50JywgdGl0bGU6ICdGaWNoaWVycyBkZSB2ZXJzaW9ucyBkaWZmXHUwMEU5cmVudGVzJywgZGV0YWlsOiBgJHtyZWZOYW1lKGgucmVmKX0gblx1MjAxOWEgcGFzIFx1MDBFOXRcdTAwRTkgY29tcGlsXHUwMEU5IGVuIG1cdTAwRUFtZSB0ZW1wcyBxdWUgJHtsYWJlbH0uIExcdTIwMTlhZmZpY2hhZ2UgcGV1dCBcdTAwRUF0cmUgZFx1MDBFOWZvcm1cdTAwRTkuYCB9KTtcbiAgICAgIH1cbiAgICB9XG4gIH0gZWxzZSB7XG4gICAgZGlhZ25vc3RpY3MucHVzaCh7IHNldmVyaXR5OiAnaW5mbycsIHRpdGxlOiAnTW9kXHUwMEU4bGUgc2FucyBnXHUwMEU5b21cdTAwRTl0cmllJywgZGV0YWlsOiAnQ2UgZmljaGllciBuZSBjb250aWVudCBxdWUgZGVzIGFuaW1hdGlvbnMgOiBzZXVsIGxlIHNxdWVsZXR0ZSBwZXV0IFx1MDBFQXRyZSBhZmZpY2hcdTAwRTkuJyB9KTtcbiAgfVxuXG4gIGNvbnN0IHBoeUhpdCA9IGF3YWl0IGZpbmQoJy5waHknKTtcbiAgaWYgKHBoeUhpdCkge1xuICAgIHRyeSB7XG4gICAgICBwaHkgPSBwYXJzZVBoeShwaHlIaXQuZGF0YSwgcmVmTmFtZShwaHlIaXQucmVmKSk7XG4gICAgICByZWNvcmQoJ1BIWScsIHBoeUhpdCwgJycsIHRydWUpO1xuICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgIHJlY29yZCgnUEhZJywgcGh5SGl0LCAnJywgdHJ1ZSwgYXNFcnJvcihlKS5tZXNzYWdlLCAnaW52YWxpZGUnKTtcbiAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0Rvbm5cdTAwRTllcyBwaHlzaXF1ZXMgaWxsaXNpYmxlcycsIGRldGFpbDogYXNFcnJvcihlKS5tZXNzYWdlIH0pO1xuICAgIH1cbiAgfSBlbHNlIHJlY29yZCgnUEhZJywgbnVsbCwgYCR7YmFzZX0ucGh5YCwgdHJ1ZSwgJ0ZhY3VsdGF0aWYgOiBjZSBtb2RcdTAwRThsZSBuXHUyMDE5YSBwYXMgZGUgY29sbGlzaW9ucyBwcm9wcmVzLicpO1xuXG4gIGNvbnN0IGFuaW1Tb3VyY2VzOiBBbmltU291cmNlW10gPSBbXTtcbiAgY29uc3Qgc2VlbiA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBhZGRTb3VyY2UgPSBhc3luYyAobTogTWRsRmlsZSwgc291cmNlUmVmOiBGaWxlUmVmLCBzb3VyY2VMYWJlbDogc3RyaW5nLCBpc01haW46IGJvb2xlYW4pOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICBsZXQgYW5pOiBVaW50OEFycmF5IHwgbnVsbCA9IG51bGw7XG4gICAgaWYgKG0uYW5pbUJsb2Nrcy5sZW5ndGggPiAxKSB7XG4gICAgICBjb25zdCBhbmlIaXQgPSAoaXNNYWluID8gYXdhaXQgcHJvdmlkZXIuc2libGluZyhzb3VyY2VSZWYsIGAke2Jhc2V9LmFuaWApIDogbnVsbCkgPz8gKGF3YWl0IHByb3ZpZGVyLnJlc29sdmUobS5hbmltQmxvY2tOYW1lLCByZWYpKTtcbiAgICAgIGFuaSA9IGFuaUhpdD8uZGF0YSA/PyBudWxsO1xuICAgICAgcmVjb3JkKCdBTkknLCBhbmlIaXQsIG0uYW5pbUJsb2NrTmFtZS5zcGxpdCgnLycpLnBvcCgpID8/ICcnLCBmYWxzZSk7XG4gICAgICBpZiAoIWFuaUhpdCkgZGlhZ25vc3RpY3MucHVzaCh7IHNldmVyaXR5OiAnYXZlcnRpc3NlbWVudCcsIHRpdGxlOiAnQW5pbWF0aW9ucyBleHRlcm5lcyBtYW5xdWFudGVzJywgZGV0YWlsOiBgTGUgZmljaGllciAke20uYW5pbUJsb2NrTmFtZX0gZXN0IGludHJvdXZhYmxlIDogY2VydGFpbmVzIGFuaW1hdGlvbnMgcmVzdGVyb250IGZpZ1x1MDBFOWVzLmAgfSk7XG4gICAgfVxuICAgIGFuaW1Tb3VyY2VzLnB1c2goeyBtZGw6IG0sIGFuaSwgbGFiZWw6IHNvdXJjZUxhYmVsIH0pO1xuICAgIGZvciAoY29uc3QgaW5jbHVkZSBvZiBtLmluY2x1ZGVNb2RlbHMpIHtcbiAgICAgIGNvbnN0IGtleSA9IGluY2x1ZGUudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmIChzZWVuLmhhcyhrZXkpKSBjb250aW51ZTtcbiAgICAgIHNlZW4uYWRkKGtleSk7XG4gICAgICBjb25zdCBpbmMgPSBhd2FpdCBwcm92aWRlci5yZXNvbHZlKGtleSwgcmVmKTtcbiAgICAgIGlmICghaW5jKSB7XG4gICAgICAgIHJlY29yZCgnTURMJywgbnVsbCwgaW5jbHVkZSwgZmFsc2UsICdBbmltYXRpb25zIHBhcnRhZ1x1MDBFOWVzJyk7XG4gICAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0FuaW1hdGlvbnMgcGFydGFnXHUwMEU5ZXMgaW50cm91dmFibGVzJywgZGV0YWlsOiBgQ2UgbW9kXHUwMEU4bGUgZW1wcnVudGUgc2VzIGFuaW1hdGlvbnMgXHUwMEUwICR7aW5jbHVkZX0uIEluZGlxdWV6IGxlIGRvc3NpZXIgZGUgQ291bnRlci1TdHJpa2U6IFNvdXJjZSBkYW5zIGxlcyBwYXJhbVx1MDBFOHRyZXMgcG91ciBsZXMgcmV0cm91dmVyLmAgfSk7XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGFyc2VkID0gcGFyc2VNZGwoaW5jLmRhdGEsIHJlZk5hbWUoaW5jLnJlZikpO1xuICAgICAgICByZWNvcmQoJ01ETCcsIGluYywgJycsIGZhbHNlLCAnQW5pbWF0aW9ucyBwYXJ0YWdcdTAwRTllcycpO1xuICAgICAgICBhd2FpdCBhZGRTb3VyY2UocGFyc2VkLCBpbmMucmVmLCBpbmNsdWRlLCBmYWxzZSk7XG4gICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgIHJlY29yZCgnTURMJywgaW5jLCAnJywgZmFsc2UsIGFzRXJyb3IoZSkubWVzc2FnZSwgJ2ludmFsaWRlJyk7XG4gICAgICAgIGRpYWdub3N0aWNzLnB1c2goeyBzZXZlcml0eTogJ2F2ZXJ0aXNzZW1lbnQnLCB0aXRsZTogJ0FuaW1hdGlvbnMgcGFydGFnXHUwMEU5ZXMgaWxsaXNpYmxlcycsIGRldGFpbDogYXNFcnJvcihlKS5tZXNzYWdlIH0pO1xuICAgICAgfVxuICAgIH1cbiAgfTtcbiAgYXdhaXQgYWRkU291cmNlKG1kbCwgcmVmLCBsYWJlbCwgdHJ1ZSk7XG4gIHJldHVybiB7IHJlZiwgbWRsLCB2dmQsIHZ0eCwgcGh5LCBhbmltU291cmNlcywgZmlsZXMsIGRpYWdub3N0aWNzIH07XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgTW9kZWxTdGF0cyB7IHRyaWFuZ2xlczogbnVtYmVyOyB2ZXJ0aWNlczogbnVtYmVyOyBtZXNoZXM6IG51bWJlcjsgfVxuXG4vKiogQ29tcHRlIGNlIHF1aSBlc3QgYWZmaWNoXHUwMEU5IHBvdXIgdW4gTE9EIGV0IHVuIGNob2l4IGRlIHZhcmlhbnRlcy4gKi9cbmV4cG9ydCBmdW5jdGlvbiBtb2RlbFN0YXRzKG1vZGVsOiBMb2FkZWRNb2RlbCwgbG9kOiBudW1iZXIsIGJvZHlHcm91cHM6IG51bWJlcltdKTogTW9kZWxTdGF0cyB7XG4gIGNvbnN0IHMgPSB7IHRyaWFuZ2xlczogMCwgdmVydGljZXM6IDAsIG1lc2hlczogMCB9O1xuICBtb2RlbC5tZGwuYm9keVBhcnRzLmZvckVhY2goKHBhcnQsIHApID0+IHtcbiAgICBjb25zdCBtID0gYm9keUdyb3Vwc1twXSA/PyAwLCBzdWIgPSBwYXJ0Lm1vZGVsc1ttXSwgbG9kcyA9IG1vZGVsLnZ0eD8uYm9keVBhcnRzW3BdPy5bbV07XG4gICAgaWYgKCFzdWIgfHwgIWxvZHM/Lmxlbmd0aCkgcmV0dXJuO1xuICAgIGxvZHNbTWF0aC5taW4obG9kLCBsb2RzLmxlbmd0aCAtIDEpXSEubWVzaGVzLmZvckVhY2goKGlkeCkgPT4ge1xuICAgICAgaWYgKCFpZHgubGVuZ3RoKSByZXR1cm47XG4gICAgICBzLm1lc2hlcysrOyBzLnRyaWFuZ2xlcyArPSBpZHgubGVuZ3RoIC8gMzsgcy52ZXJ0aWNlcyArPSBuZXcgU2V0KGlkeCkuc2l6ZTtcbiAgICB9KTtcbiAgfSk7XG4gIHJldHVybiBzO1xufVxuIiwgIi8qKiBMZWN0dXJlIGRlcyBtYXRcdTAwRTlyaWF1eCAudm10LCB5IGNvbXByaXMgbCdoXHUwMEU5cml0YWdlIFx1MDBBQiBwYXRjaCBcdTAwQkIuICovXG5pbXBvcnQgeyBkZWNvZGVUZXh0IH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgcGFyc2VLZXlWYWx1ZXMsIHR5cGUgS2V5VmFsdWVzIH0gZnJvbSAnLi9rZXl2YWx1ZXMudHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFZtdCB7IHNoYWRlcjogc3RyaW5nOyBwYXJhbXM6IE1hcDxzdHJpbmcsIHN0cmluZz47IC8qKiBNYXRcdTAwRTlyaWF1IHBhcmVudCBkJ3VuIFx1MDBBQlx1MDBBMHBhdGNoXHUwMEEwXHUwMEJCLiAqLyBpbmNsdWRlPzogc3RyaW5nOyBwcm94aWVzOiBzdHJpbmdbXTsgdGV4dDogc3RyaW5nOyB9XG5cbmV4cG9ydCBjb25zdCBub3JtYWxpemVNYXRlcmlhbFBhdGggPSAocDogc3RyaW5nKTogc3RyaW5nID0+XG4gIHAudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9cXFxcL2csICcvJykucmVwbGFjZSgvXFwvKy9nLCAnLycpLnJlcGxhY2UoL15cXC8vLCAnJykucmVwbGFjZSgvXm1hdGVyaWFsc1xcLy8sICcnKS5yZXBsYWNlKC9cXC4odm10fHZ0ZikkLywgJycpO1xuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VWbXQoYnl0ZXM6IFVpbnQ4QXJyYXkpOiBWbXQgfCBudWxsIHtcbiAgY29uc3QgdGV4dCA9IGRlY29kZVRleHQoYnl0ZXMpO1xuICBjb25zdCByb290ID0gcGFyc2VLZXlWYWx1ZXModGV4dCkuZmluZCgoZSkgPT4gdHlwZW9mIGVbMV0gIT09ICdzdHJpbmcnKTtcbiAgaWYgKCFyb290KSByZXR1cm4gbnVsbDtcbiAgY29uc3QgcGFyYW1zID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZz4oKSwgcHJveGllczogc3RyaW5nW10gPSBbXTtcbiAgbGV0IGluY2x1ZGU6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgY29uc3QgY29sbGVjdCA9IChrdjogS2V5VmFsdWVzKTogdm9pZCA9PiB7XG4gICAgZm9yIChjb25zdCBbcmF3S2V5LCB2YWx1ZV0gb2Yga3YpIHtcbiAgICAgIGNvbnN0IGtleSA9IHJhd0tleS50b0xvd2VyQ2FzZSgpO1xuICAgICAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gJ3N0cmluZycpIHtcbiAgICAgICAgaWYgKGtleSA9PT0gJ2luY2x1ZGUnKSBpbmNsdWRlID0gdmFsdWU7XG4gICAgICAgIGVsc2UgcGFyYW1zLnNldChrZXkucmVwbGFjZSgvXlxcPz8vLCAnJyksIHZhbHVlKTtcbiAgICAgIH0gZWxzZSBpZiAoa2V5ID09PSAnaW5zZXJ0JyB8fCBrZXkgPT09ICdyZXBsYWNlJykgY29sbGVjdCh2YWx1ZSk7XG4gICAgICBlbHNlIGlmIChrZXkgPT09ICdwcm94aWVzJykgZm9yIChjb25zdCBwIG9mIHZhbHVlKSBwcm94aWVzLnB1c2gocFswXSk7XG4gICAgICAvLyBCbG9jcyBkZSByZXBsaSBwYXIgbml2ZWF1IERpcmVjdFggOiBvbiBnYXJkZSBsYSB2YXJpYW50ZSBEWDkgKGNlbGxlIGRlIENTUyBhdWpvdXJkJ2h1aSkuXG4gICAgICBlbHNlIGlmICgvXig+PT9keDkwfC4qX2R4OXwuKl9oZHJfZHg5KSQvLnRlc3Qoa2V5KSkgZm9yIChjb25zdCBbaywgdl0gb2YgdmFsdWUpIGlmICh0eXBlb2YgdiA9PT0gJ3N0cmluZycgJiYgIXBhcmFtcy5oYXMoay50b0xvd2VyQ2FzZSgpKSkgcGFyYW1zLnNldChrLnRvTG93ZXJDYXNlKCksIHYpO1xuICAgIH1cbiAgfTtcbiAgY29sbGVjdChyb290WzFdIGFzIEtleVZhbHVlcyk7XG4gIHJldHVybiB7IHNoYWRlcjogcm9vdFswXSwgcGFyYW1zLCBwcm94aWVzLCB0ZXh0LCAuLi4oaW5jbHVkZSAhPT0gdW5kZWZpbmVkICYmIHsgaW5jbHVkZSB9KSB9O1xufVxuXG4vKiogRnVzaW9ubmUgdW4gcGF0Y2ggYXZlYyBzb24gcGFyZW50IDogbGVzIHZhbGV1cnMgZHUgcGF0Y2ggbCdlbXBvcnRlbnQuICovXG5leHBvcnQgZnVuY3Rpb24gbWVyZ2VQYXRjaChwYXRjaDogVm10LCBwYXJlbnQ6IFZtdCk6IFZtdCB7XG4gIHJldHVybiB7IHNoYWRlcjogcGFyZW50LnNoYWRlciwgcGFyYW1zOiBuZXcgTWFwKFsuLi5wYXJlbnQucGFyYW1zLCAuLi5wYXRjaC5wYXJhbXNdKSwgcHJveGllczogWy4uLnBhcmVudC5wcm94aWVzLCAuLi5wYXRjaC5wcm94aWVzXSwgdGV4dDogcGF0Y2gudGV4dCwgLi4uKHBhcmVudC5pbmNsdWRlICE9PSB1bmRlZmluZWQgJiYgeyBpbmNsdWRlOiBwYXJlbnQuaW5jbHVkZSB9KSB9O1xufVxuXG5leHBvcnQgY29uc3Qgdm10RmxhZyA9ICh2OiBWbXQsIGtleTogc3RyaW5nKTogYm9vbGVhbiA9PiAocGFyc2VGbG9hdCh2LnBhcmFtcy5nZXQoa2V5KSA/PyAnMCcpIHx8IDApICE9PSAwO1xuZXhwb3J0IGZ1bmN0aW9uIHZtdE51bWJlcih2OiBWbXQsIGtleTogc3RyaW5nLCBmYWxsYmFjazogbnVtYmVyKTogbnVtYmVyIHtcbiAgY29uc3QgbiA9IHBhcnNlRmxvYXQoKHYucGFyYW1zLmdldChrZXkpID8/ICcnKS5yZXBsYWNlKC9eW1t7XFxzXSsvLCAnJykpO1xuICByZXR1cm4gTnVtYmVyLmlzRmluaXRlKG4pID8gbiA6IGZhbGxiYWNrO1xufVxuLyoqIENvdWxldXIgXHUwMEFCIFtyIGcgYl0gXHUwMEJCICgwLTEpIG91IFx1MDBBQiB7ciBnIGJ9IFx1MDBCQiAoMC0yNTUpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHZtdENvbG9yKHY6IFZtdCwga2V5OiBzdHJpbmcpOiBbbnVtYmVyLCBudW1iZXIsIG51bWJlcl0gfCBudWxsIHtcbiAgY29uc3QgcyA9IHYucGFyYW1zLmdldChrZXkpO1xuICBpZiAoIXMpIHJldHVybiBudWxsO1xuICBjb25zdCBuID0gKHMubWF0Y2goLy0/XFxkKlxcLj9cXGQrKD86ZS0/XFxkKyk/L2dpKSA/PyBbXSkubWFwKE51bWJlcik7XG4gIGlmICghbi5sZW5ndGgpIHJldHVybiBudWxsO1xuICBjb25zdCBrID0gcy5pbmNsdWRlcygneycpID8gMSAvIDI1NSA6IDE7XG4gIHJldHVybiBbblswXSEgKiBrLCAoblsxXSA/PyBuWzBdISkgKiBrLCAoblsyXSA/PyBuWzBdISkgKiBrXTtcbn1cbiIsICIvKiogTGVjdHVyZSBkZXMgdGV4dHVyZXMgLnZ0ZiAoNy4wIFx1MDBFMCA3LjUpIGV0IGRcdTAwRTljb21wcmVzc2lvbiB2ZXJzIFJHQkEgOCBiaXRzLiAqL1xuaW1wb3J0IHsgQmluYXJ5UmVhZGVyIH0gZnJvbSAnLi9iaW5hcnkudHMnO1xuaW1wb3J0IHsgTW9kZWxFcnJvciB9IGZyb20gJy4vZXJyb3JzLnRzJztcblxuZXhwb3J0IGNvbnN0IEZPUk1BVF9OQU1FUyA9IFtcbiAgJ1JHQkE4ODg4JywgJ0FCR1I4ODg4JywgJ1JHQjg4OCcsICdCR1I4ODgnLCAnUkdCNTY1JywgJ0k4JywgJ0lBODgnLCAnUDgnLCAnQTgnLCAnUkdCODg4X0JMVUVTQ1JFRU4nLCAnQkdSODg4X0JMVUVTQ1JFRU4nLFxuICAnQVJHQjg4ODgnLCAnQkdSQTg4ODgnLCAnRFhUMScsICdEWFQzJywgJ0RYVDUnLCAnQkdSWDg4ODgnLCAnQkdSNTY1JywgJ0JHUlg1NTUxJywgJ0JHUkE0NDQ0JywgJ0RYVDFfT05FQklUQUxQSEEnLCAnQkdSQTU1NTEnLFxuICAnVVY4OCcsICdVVldRODg4OCcsICdSR0JBMTYxNjE2MTZGJywgJ1JHQkExNjE2MTYxNicsICdVVkxYODg4OCcsXG5dIGFzIGNvbnN0O1xuY29uc3QgQllURVNfUEVSX1BJWEVMOiBSZWNvcmQ8bnVtYmVyLCBudW1iZXI+ID0geyAwOiA0LCAxOiA0LCAyOiAzLCAzOiAzLCA0OiAyLCA1OiAxLCA2OiAyLCA4OiAxLCA5OiAzLCAxMDogMywgMTE6IDQsIDEyOiA0LCAxNjogNCwgMTc6IDIsIDE4OiAyLCAxOTogMiwgMjE6IDIsIDIyOiAyLCAyMzogNCwgMjQ6IDgsIDI1OiA4LCAyNjogNCB9O1xuY29uc3QgRFhUMSA9IDEzLCBEWFQzID0gMTQsIERYVDUgPSAxNSwgRFhUMUEgPSAyMDtcblxuZXhwb3J0IGludGVyZmFjZSBWdGZJbmZvIHtcbiAgdmVyc2lvbjogc3RyaW5nOyB3aWR0aDogbnVtYmVyOyBoZWlnaHQ6IG51bWJlcjsgZGVwdGg6IG51bWJlcjsgZnJhbWVzOiBudW1iZXI7IGZhY2VzOiBudW1iZXI7IG1pcHM6IG51bWJlcjtcbiAgZmxhZ3M6IG51bWJlcjsgZm9ybWF0OiBudW1iZXI7IGZvcm1hdE5hbWU6IHN0cmluZzsgaGFzQWxwaGE6IGJvb2xlYW47IGltYWdlT2Zmc2V0OiBudW1iZXI7XG59XG5leHBvcnQgaW50ZXJmYWNlIERlY29kZWRJbWFnZSB7IHdpZHRoOiBudW1iZXI7IGhlaWdodDogbnVtYmVyOyBkYXRhOiBVaW50OENsYW1wZWRBcnJheTxBcnJheUJ1ZmZlcj47IH1cblxuZXhwb3J0IGNvbnN0IFZURl9DTEFNUFMgPSAweDQsIFZURl9DTEFNUFQgPSAweDg7XG5cbmV4cG9ydCBmdW5jdGlvbiBpbWFnZVNpemUoZm9ybWF0OiBudW1iZXIsIHc6IG51bWJlciwgaDogbnVtYmVyKTogbnVtYmVyIHtcbiAgaWYgKGZvcm1hdCA9PT0gRFhUMSB8fCBmb3JtYXQgPT09IERYVDFBKSByZXR1cm4gTWF0aC5tYXgoMSwgKHcgKyAzKSA+PiAyKSAqIE1hdGgubWF4KDEsIChoICsgMykgPj4gMikgKiA4O1xuICBpZiAoZm9ybWF0ID09PSBEWFQzIHx8IGZvcm1hdCA9PT0gRFhUNSkgcmV0dXJuIE1hdGgubWF4KDEsICh3ICsgMykgPj4gMikgKiBNYXRoLm1heCgxLCAoaCArIDMpID4+IDIpICogMTY7XG4gIGNvbnN0IGJwcCA9IEJZVEVTX1BFUl9QSVhFTFtmb3JtYXRdO1xuICBpZiAoIWJwcCkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0Zvcm1hdCBkZSB0ZXh0dXJlIG5vbiBwcmlzIGVuIGNoYXJnZScsIGBGb3JtYXQgZFx1MjAxOWltYWdlIFZURiBuXHUwMEIwICR7Zm9ybWF0fSBpbmNvbm51LmApO1xuICByZXR1cm4gdyAqIGggKiBicHA7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZVZ0ZkluZm8oYnl0ZXM6IFVpbnQ4QXJyYXksIGxhYmVsOiBzdHJpbmcpOiBWdGZJbmZvIHtcbiAgY29uc3QgciA9IG5ldyBCaW5hcnlSZWFkZXIoYnl0ZXMsIGxhYmVsKTtcbiAgaWYgKHIubGVuZ3RoIDwgNjQgfHwgci5jc3RyKDAsIDQpICE9PSAnVlRGJykgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ1RleHR1cmUgaWxsaXNpYmxlJywgYCR7bGFiZWx9IG5cdTIwMTllc3QgcGFzIHVuZSB0ZXh0dXJlIFZURiB2YWxpZGUuYCk7XG4gIGNvbnN0IG1ham9yID0gci51MzIoNCksIG1pbm9yID0gci51MzIoOCksIGhlYWRlclNpemUgPSByLnUzMigxMik7XG4gIGlmIChtYWpvciAhPT0gNyB8fCBtaW5vciA+IDUpIHRocm93IG5ldyBNb2RlbEVycm9yKCdWZXJzaW9uIFZURiBpbmNvbXBhdGlibGUnLCBgJHtsYWJlbH0gdXRpbGlzZSBsYSB2ZXJzaW9uICR7bWFqb3J9LiR7bWlub3J9IGR1IGZvcm1hdCBWVEYuYCk7XG4gIGNvbnN0IGZsYWdzID0gci51MzIoMjApLCBmb3JtYXQgPSByLmkzMig1MiksIHN0YXJ0RnJhbWUgPSByLnUxNigyNik7XG4gIGNvbnN0IGxvd0Zvcm1hdCA9IHIuaTMyKDU3KSwgbG93VyA9IHIudTgoNjEpLCBsb3dIID0gci51OCg2Mik7XG4gIGxldCBpbWFnZU9mZnNldCA9IGhlYWRlclNpemUgKyAobG93Rm9ybWF0ID49IDAgJiYgbG93VyAmJiBsb3dIID8gaW1hZ2VTaXplKGxvd0Zvcm1hdCwgbG93VywgbG93SCkgOiAwKTtcbiAgaWYgKG1pbm9yID49IDMpIHtcbiAgICBjb25zdCBuID0gci51MzIoNjgpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgTWF0aC5taW4obiwgMzIpOyBpKyspIGlmICgoci51MzIoODAgKyBpICogOCkgJiAweGZmZmZmZikgPT09IDB4MzApIGltYWdlT2Zmc2V0ID0gci51MzIoODQgKyBpICogOCk7XG4gIH1cbiAgcmV0dXJuIHtcbiAgICB2ZXJzaW9uOiBgJHttYWpvcn0uJHttaW5vcn1gLCB3aWR0aDogci51MTYoMTYpLCBoZWlnaHQ6IHIudTE2KDE4KSwgZGVwdGg6IG1pbm9yID49IDIgPyBNYXRoLm1heCgxLCByLnUxNig2MykpIDogMSxcbiAgICBmcmFtZXM6IE1hdGgubWF4KDEsIHIudTE2KDI0KSksIGZhY2VzOiBmbGFncyAmIDB4NDAwMCA/IChtaW5vciA8IDUgJiYgc3RhcnRGcmFtZSAhPT0gMHhmZmZmID8gNyA6IDYpIDogMSwgbWlwczogTWF0aC5tYXgoMSwgci51OCg1NikpLFxuICAgIGZsYWdzLCBmb3JtYXQsIGZvcm1hdE5hbWU6IEZPUk1BVF9OQU1FU1tmb3JtYXRdID8/IGBpbmNvbm51ICgke2Zvcm1hdH0pYCwgaGFzQWxwaGE6IChmbGFncyAmIDB4MzAwMCkgIT09IDAsIGltYWdlT2Zmc2V0LFxuICB9O1xufVxuXG4vKiogRFx1MDBFOWNvZGUgdW5lIGltYWdlLiBgbWF4U2l6ZWAgcGVybWV0IGRlIGNob2lzaXIgdW4gbml2ZWF1IGRlIG1pcCBwbHVzIHBldGl0ICh2aWduZXR0ZXMpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGRlY29kZVZ0ZihieXRlczogVWludDhBcnJheSwgbGFiZWw6IHN0cmluZywgZnJhbWUgPSAwLCBtYXhTaXplID0gSW5maW5pdHkpOiBEZWNvZGVkSW1hZ2UgJiB7IGluZm86IFZ0ZkluZm8gfSB7XG4gIGNvbnN0IGluZm8gPSBwYXJzZVZ0ZkluZm8oYnl0ZXMsIGxhYmVsKTtcbiAgbGV0IG1pcCA9IDA7XG4gIHdoaWxlIChtaXAgPCBpbmZvLm1pcHMgLSAxICYmIE1hdGgubWF4KGluZm8ud2lkdGggPj4gbWlwLCBpbmZvLmhlaWdodCA+PiBtaXApID4gbWF4U2l6ZSkgbWlwKys7XG4gIGxldCBvZmZzZXQgPSBpbmZvLmltYWdlT2Zmc2V0O1xuICBjb25zdCBkaW0gPSAodjogbnVtYmVyLCBtOiBudW1iZXIpOiBudW1iZXIgPT4gTWF0aC5tYXgoMSwgdiA+PiBtKTtcbiAgLy8gTGVzIG1pcHMgc29udCBzdG9ja1x1MDBFOXMgZHUgcGx1cyBwZXRpdCBhdSBwbHVzIGdyYW5kLlxuICBmb3IgKGxldCBtID0gaW5mby5taXBzIC0gMTsgbSA+IG1pcDsgbS0tKSBvZmZzZXQgKz0gaW1hZ2VTaXplKGluZm8uZm9ybWF0LCBkaW0oaW5mby53aWR0aCwgbSksIGRpbShpbmZvLmhlaWdodCwgbSkpICogZGltKGluZm8uZGVwdGgsIG0pICogaW5mby5mcmFtZXMgKiBpbmZvLmZhY2VzO1xuICBjb25zdCB3aWR0aCA9IGRpbShpbmZvLndpZHRoLCBtaXApLCBoZWlnaHQgPSBkaW0oaW5mby5oZWlnaHQsIG1pcCksIHNpemUgPSBpbWFnZVNpemUoaW5mby5mb3JtYXQsIHdpZHRoLCBoZWlnaHQpO1xuICBvZmZzZXQgKz0gTWF0aC5taW4oZnJhbWUsIGluZm8uZnJhbWVzIC0gMSkgKiBpbmZvLmZhY2VzICogc2l6ZSAqIGRpbShpbmZvLmRlcHRoLCBtaXApO1xuICBpZiAob2Zmc2V0ICsgc2l6ZSA+IGJ5dGVzLmxlbmd0aCkgdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ1RleHR1cmUgaW5jb21wbFx1MDBFOHRlJywgYCR7bGFiZWx9IGVzdCB0cm9ucXVcdTAwRTllIDogZGVzIGRvbm5cdTAwRTllcyBkXHUyMDE5aW1hZ2UgbWFucXVlbnQuYCwgJ1JcdTAwRTljdXBcdTAwRTlyZXogdW5lIG5vdXZlbGxlIGNvcGllIGRlIGxhIHRleHR1cmUuJyk7XG4gIHJldHVybiB7IGluZm8sIHdpZHRoLCBoZWlnaHQsIGRhdGE6IGRlY29kZVBpeGVscyhieXRlcy5zdWJhcnJheShvZmZzZXQsIG9mZnNldCArIHNpemUpLCBpbmZvLmZvcm1hdCwgd2lkdGgsIGhlaWdodCkgfTtcbn1cblxuZnVuY3Rpb24gZGVjb2RlUGl4ZWxzKHM6IFVpbnQ4QXJyYXksIGZvcm1hdDogbnVtYmVyLCB3OiBudW1iZXIsIGg6IG51bWJlcik6IFVpbnQ4Q2xhbXBlZEFycmF5PEFycmF5QnVmZmVyPiB7XG4gIGNvbnN0IG91dCA9IG5ldyBVaW50OENsYW1wZWRBcnJheSh3ICogaCAqIDQpO1xuICBpZiAoZm9ybWF0ID09PSBEWFQxIHx8IGZvcm1hdCA9PT0gRFhUMUEgfHwgZm9ybWF0ID09PSBEWFQzIHx8IGZvcm1hdCA9PT0gRFhUNSkgeyBkZWNvZGVEeHQocywgZm9ybWF0LCB3LCBoLCBvdXQpOyByZXR1cm4gb3V0OyB9XG4gIGNvbnN0IHYgPSBuZXcgRGF0YVZpZXcocy5idWZmZXIsIHMuYnl0ZU9mZnNldCwgcy5ieXRlTGVuZ3RoKSwgbiA9IHcgKiBoO1xuICBjb25zdCBwdXQgPSAoaTogbnVtYmVyLCByOiBudW1iZXIsIGc6IG51bWJlciwgYjogbnVtYmVyLCBhOiBudW1iZXIpOiB2b2lkID0+IHsgb3V0W2kgKiA0XSA9IHI7IG91dFtpICogNCArIDFdID0gZzsgb3V0W2kgKiA0ICsgMl0gPSBiOyBvdXRbaSAqIDQgKyAzXSA9IGE7IH07XG4gIGNvbnN0IHN3aXp6bGUgPSAoc3RyaWRlOiBudW1iZXIsIHJvOiBudW1iZXIsIGdvOiBudW1iZXIsIGJvOiBudW1iZXIsIGFvOiBudW1iZXIpOiB2b2lkID0+IHsgZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHB1dChpLCBzW2kgKiBzdHJpZGUgKyByb10hLCBzW2kgKiBzdHJpZGUgKyBnb10hLCBzW2kgKiBzdHJpZGUgKyBib10hLCBhbyA8IDAgPyAyNTUgOiBzW2kgKiBzdHJpZGUgKyBhb10hKTsgfTtcbiAgY29uc3QgZml2ZSA9ICh4OiBudW1iZXIpOiBudW1iZXIgPT4gKHggKiAyNTUpIC8gMzEsIHNpeCA9ICh4OiBudW1iZXIpOiBudW1iZXIgPT4gKHggKiAyNTUpIC8gNjM7XG4gIHN3aXRjaCAoZm9ybWF0KSB7XG4gICAgY2FzZSAwOiBzd2l6emxlKDQsIDAsIDEsIDIsIDMpOyBicmVhaztcbiAgICBjYXNlIDE6IHN3aXp6bGUoNCwgMywgMiwgMSwgMCk7IGJyZWFrO1xuICAgIGNhc2UgMjogY2FzZSA5OiBzd2l6emxlKDMsIDAsIDEsIDIsIC0xKTsgYnJlYWs7XG4gICAgY2FzZSAzOiBjYXNlIDEwOiBzd2l6emxlKDMsIDIsIDEsIDAsIC0xKTsgYnJlYWs7XG4gICAgY2FzZSA1OiBzd2l6emxlKDEsIDAsIDAsIDAsIC0xKTsgYnJlYWs7XG4gICAgY2FzZSA2OiBzd2l6emxlKDIsIDAsIDAsIDAsIDEpOyBicmVhaztcbiAgICBjYXNlIDg6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSBwdXQoaSwgMjU1LCAyNTUsIDI1NSwgc1tpXSEpOyBicmVhaztcbiAgICBjYXNlIDExOiBzd2l6emxlKDQsIDEsIDIsIDMsIDApOyBicmVhaztcbiAgICBjYXNlIDEyOiBzd2l6emxlKDQsIDIsIDEsIDAsIDMpOyBicmVhaztcbiAgICBjYXNlIDE2OiBzd2l6emxlKDQsIDIsIDEsIDAsIC0xKTsgYnJlYWs7XG4gICAgY2FzZSA0OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgeyBjb25zdCBjID0gdi5nZXRVaW50MTYoaSAqIDIsIHRydWUpOyBwdXQoaSwgZml2ZShjICYgMzEpLCBzaXgoKGMgPj4gNSkgJiA2MyksIGZpdmUoYyA+PiAxMSksIDI1NSk7IH0gYnJlYWs7XG4gICAgY2FzZSAxNzogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYyA9IHYuZ2V0VWludDE2KGkgKiAyLCB0cnVlKTsgcHV0KGksIGZpdmUoYyA+PiAxMSksIHNpeCgoYyA+PiA1KSAmIDYzKSwgZml2ZShjICYgMzEpLCAyNTUpOyB9IGJyZWFrO1xuICAgIGNhc2UgMTg6IGNhc2UgMjE6IGZvciAobGV0IGkgPSAwOyBpIDwgbjsgaSsrKSB7IGNvbnN0IGMgPSB2LmdldFVpbnQxNihpICogMiwgdHJ1ZSk7IHB1dChpLCBmaXZlKChjID4+IDEwKSAmIDMxKSwgZml2ZSgoYyA+PiA1KSAmIDMxKSwgZml2ZShjICYgMzEpLCBmb3JtYXQgPT09IDE4IHx8IGMgPj4gMTUgPyAyNTUgOiAwKTsgfSBicmVhaztcbiAgICBjYXNlIDE5OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgeyBjb25zdCBjID0gdi5nZXRVaW50MTYoaSAqIDIsIHRydWUpOyBwdXQoaSwgKChjID4+IDgpICYgMTUpICogMTcsICgoYyA+PiA0KSAmIDE1KSAqIDE3LCAoYyAmIDE1KSAqIDE3LCAoYyA+PiAxMikgKiAxNyk7IH0gYnJlYWs7XG4gICAgY2FzZSAyMjogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHB1dChpLCB2LmdldEludDgoaSAqIDIpICsgMTI4LCB2LmdldEludDgoaSAqIDIgKyAxKSArIDEyOCwgMjU1LCAyNTUpOyBicmVhaztcbiAgICBjYXNlIDIzOiBjYXNlIDI2OiBmb3IgKGxldCBpID0gMDsgaSA8IG47IGkrKykgcHV0KGksIHYuZ2V0SW50OChpICogNCkgKyAxMjgsIHYuZ2V0SW50OChpICogNCArIDEpICsgMTI4LCB2LmdldEludDgoaSAqIDQgKyAyKSArIDEyOCwgMjU1KTsgYnJlYWs7XG4gICAgY2FzZSAyNTogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHB1dChpLCBzW2kgKiA4ICsgMV0hLCBzW2kgKiA4ICsgM10hLCBzW2kgKiA4ICsgNV0hLCBzW2kgKiA4ICsgN10hKTsgYnJlYWs7XG4gICAgY2FzZSAyNDogZm9yIChsZXQgaSA9IDA7IGkgPCBuOyBpKyspIHsgY29uc3QgYyA9IChrOiBudW1iZXIpOiBudW1iZXIgPT4gMjU1ICogTWF0aC5taW4oMSwgaGFsZih2LmdldFVpbnQxNihpICogOCArIGsgKiAyLCB0cnVlKSkpICoqICgxIC8gMi4yKTsgcHV0KGksIGMoMCksIGMoMSksIGMoMiksIDI1NSk7IH0gYnJlYWs7XG4gICAgZGVmYXVsdDogdGhyb3cgbmV3IE1vZGVsRXJyb3IoJ0Zvcm1hdCBkZSB0ZXh0dXJlIG5vbiBwcmlzIGVuIGNoYXJnZScsIGBMZSBmb3JtYXQgJHtGT1JNQVRfTkFNRVNbZm9ybWF0XSA/PyBmb3JtYXR9IG5lIHBldXQgcGFzIFx1MDBFQXRyZSBhZmZpY2hcdTAwRTkuYCk7XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cblxuLyoqIEZsb3R0YW50IDE2IGJpdHMgZGUgU291cmNlLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGhhbGYoaDogbnVtYmVyKTogbnVtYmVyIHtcbiAgY29uc3QgcyA9IGggJiAweDgwMDAgPyAtMSA6IDEsIGUgPSAoaCA+PiAxMCkgJiAzMSwgbSA9IGggJiAxMDIzO1xuICBpZiAoZSA9PT0gMCkgcmV0dXJuIChzICogbSkgLyAxMDI0IC8gMTYzODQ7XG4gIGlmIChlID09PSAzMSkgcmV0dXJuIG0gPyAwIDogcyAqIDY1NTA0O1xuICByZXR1cm4gcyAqIDIgKiogKGUgLSAxNSkgKiAoMSArIG0gLyAxMDI0KTtcbn1cblxuZnVuY3Rpb24gZGVjb2RlRHh0KHM6IFVpbnQ4QXJyYXksIGZvcm1hdDogbnVtYmVyLCB3OiBudW1iZXIsIGg6IG51bWJlciwgb3V0OiBVaW50OENsYW1wZWRBcnJheSk6IHZvaWQge1xuICBjb25zdCBpc0R4dDEgPSBmb3JtYXQgPT09IERYVDEgfHwgZm9ybWF0ID09PSBEWFQxQTtcbiAgY29uc3QgcGFsZXR0ZSA9IG5ldyBVaW50OEFycmF5KDE2KSwgYWxwaGEgPSBuZXcgVWludDhBcnJheSgxNiksIHRhYmxlID0gbmV3IFVpbnQ4QXJyYXkoOCk7XG4gIGxldCBwID0gMDtcbiAgZm9yIChsZXQgYnkgPSAwOyBieSA8IGg7IGJ5ICs9IDQpIHtcbiAgICBmb3IgKGxldCBieCA9IDA7IGJ4IDwgdzsgYnggKz0gNCkge1xuICAgICAgYWxwaGEuZmlsbCgyNTUpO1xuICAgICAgaWYgKGZvcm1hdCA9PT0gRFhUMykge1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDg7IGkrKykgeyBhbHBoYVtpICogMl0gPSAoc1twICsgaV0hICYgMTUpICogMTc7IGFscGhhW2kgKiAyICsgMV0gPSAoc1twICsgaV0hID4+IDQpICogMTc7IH1cbiAgICAgICAgcCArPSA4O1xuICAgICAgfSBlbHNlIGlmIChmb3JtYXQgPT09IERYVDUpIHtcbiAgICAgICAgY29uc3QgYTAgPSBzW3BdISwgYTEgPSBzW3AgKyAxXSE7XG4gICAgICAgIHRhYmxlWzBdID0gYTA7IHRhYmxlWzFdID0gYTE7XG4gICAgICAgIGlmIChhMCA+IGExKSBmb3IgKGxldCBpID0gMTsgaSA8IDc7IGkrKykgdGFibGVbaSArIDFdID0gKCg3IC0gaSkgKiBhMCArIGkgKiBhMSkgLyA3O1xuICAgICAgICBlbHNlIHsgZm9yIChsZXQgaSA9IDE7IGkgPCA1OyBpKyspIHRhYmxlW2kgKyAxXSA9ICgoNSAtIGkpICogYTAgKyBpICogYTEpIC8gNTsgdGFibGVbNl0gPSAwOyB0YWJsZVs3XSA9IDI1NTsgfVxuICAgICAgICBmb3IgKGxldCBoYWxmOCA9IDA7IGhhbGY4IDwgMjsgaGFsZjgrKykge1xuICAgICAgICAgIGxldCBiaXRzID0gc1twICsgMiArIGhhbGY4ICogM10hIHwgKHNbcCArIDMgKyBoYWxmOCAqIDNdISA8PCA4KSB8IChzW3AgKyA0ICsgaGFsZjggKiAzXSEgPDwgMTYpO1xuICAgICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgODsgaSsrKSB7IGFscGhhW2hhbGY4ICogOCArIGldID0gdGFibGVbYml0cyAmIDddITsgYml0cyA+Pj0gMzsgfVxuICAgICAgICB9XG4gICAgICAgIHAgKz0gODtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGMwID0gc1twXSEgfCAoc1twICsgMV0hIDw8IDgpLCBjMSA9IHNbcCArIDJdISB8IChzW3AgKyAzXSEgPDwgOCk7XG4gICAgICBmb3IgKGxldCBrID0gMDsgayA8IDI7IGsrKykge1xuICAgICAgICBjb25zdCBjID0gayA/IGMxIDogYzAsIHI1ID0gYyA+PiAxMSwgZzYgPSAoYyA+PiA1KSAmIDYzLCBiNSA9IGMgJiAzMTtcbiAgICAgICAgcGFsZXR0ZVtrICogNF0gPSAocjUgPDwgMykgfCAocjUgPj4gMik7IHBhbGV0dGVbayAqIDQgKyAxXSA9IChnNiA8PCAyKSB8IChnNiA+PiA0KTsgcGFsZXR0ZVtrICogNCArIDJdID0gKGI1IDw8IDMpIHwgKGI1ID4+IDIpOyBwYWxldHRlW2sgKiA0ICsgM10gPSAyNTU7XG4gICAgICB9XG4gICAgICBjb25zdCBmb3VyID0gIWlzRHh0MSB8fCBjMCA+IGMxO1xuICAgICAgZm9yIChsZXQgayA9IDA7IGsgPCAzOyBrKyspIHtcbiAgICAgICAgY29uc3QgYSA9IHBhbGV0dGVba10hLCBiID0gcGFsZXR0ZVs0ICsga10hO1xuICAgICAgICBwYWxldHRlWzggKyBrXSA9IGZvdXIgPyAoMiAqIGEgKyBiKSAvIDMgOiAoYSArIGIpIC8gMjtcbiAgICAgICAgcGFsZXR0ZVsxMiArIGtdID0gZm91ciA/IChhICsgMiAqIGIpIC8gMyA6IDA7XG4gICAgICB9XG4gICAgICBwYWxldHRlWzExXSA9IDI1NTsgcGFsZXR0ZVsxNV0gPSBmb3VyID8gMjU1IDogMDtcbiAgICAgIGZvciAobGV0IHkgPSAwOyB5IDwgNDsgeSsrKSB7XG4gICAgICAgIGNvbnN0IHJvdyA9IHNbcCArIDQgKyB5XSE7XG4gICAgICAgIGlmIChieSArIHkgPj0gaCkgY29udGludWU7XG4gICAgICAgIGZvciAobGV0IHggPSAwOyB4IDwgNCAmJiBieCArIHggPCB3OyB4KyspIHtcbiAgICAgICAgICBjb25zdCBxID0gKChyb3cgPj4gKHggKiAyKSkgJiAzKSAqIDQsIG8gPSAoKGJ5ICsgeSkgKiB3ICsgYnggKyB4KSAqIDQ7XG4gICAgICAgICAgb3V0W29dID0gcGFsZXR0ZVtxXSE7IG91dFtvICsgMV0gPSBwYWxldHRlW3EgKyAxXSE7IG91dFtvICsgMl0gPSBwYWxldHRlW3EgKyAyXSE7XG4gICAgICAgICAgb3V0W28gKyAzXSA9IGlzRHh0MSA/IHBhbGV0dGVbcSArIDNdISA6IGFscGhhW3kgKiA0ICsgeF0hO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBwICs9IDg7XG4gICAgfVxuICB9XG59XG4iLCAiLyoqIFJcdTAwRTlzb2x1dGlvbiBkZXMgbWF0XHUwMEU5cmlhdXggZCd1biBtb2RcdTAwRThsZSA6IC52bXQgXHUyMTkyIGhcdTAwRTlyaXRhZ2UgXHUyMTkyIC52dGYuICovXG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi4vY29yZS9lcnJvcnMudHMnO1xuaW1wb3J0IHR5cGUgeyBNZGxGaWxlIH0gZnJvbSAnLi4vY29yZS9tZGwudHMnO1xuaW1wb3J0IHsgcmVmUGF0aCwgdHlwZSBGaWxlUHJvdmlkZXIsIHR5cGUgRmlsZVJlZiB9IGZyb20gJy4uL2NvcmUvcHJvdmlkZXIudHMnO1xuaW1wb3J0IHsgbWVyZ2VQYXRjaCwgbm9ybWFsaXplTWF0ZXJpYWxQYXRoLCBwYXJzZVZtdCwgdHlwZSBWbXQgfSBmcm9tICcuLi9jb3JlL3ZtdC50cyc7XG5pbXBvcnQgeyBwYXJzZVZ0ZkluZm8sIHR5cGUgVnRmSW5mbyB9IGZyb20gJy4uL2NvcmUvdnRmLnRzJztcblxuZXhwb3J0IGludGVyZmFjZSBUZXh0dXJlRW50cnkge1xuICAvKiogQ2hlbWluIGRlIGpldSBzYW5zIGV4dGVuc2lvbiwgZXguIFx1MDBBQiBtb2RlbHMvcGxheWVyL2N0X3VyYmFuL2N0X3VyYmFuIFx1MDBCQi4gKi9cbiAgcGF0aDogc3RyaW5nOyBzdGF0dXM6ICdvaycgfCAnYWJzZW50ZScgfCAnaW52YWxpZGUnOyBlcnJvcjogc3RyaW5nO1xuICBzb3VyY2U6IHN0cmluZzsgZGF0YTogVWludDhBcnJheSB8IG51bGw7IGluZm86IFZ0ZkluZm8gfCBudWxsO1xufVxuZXhwb3J0IGludGVyZmFjZSBNYXRlcmlhbFRleHR1cmUgeyByb2xlOiBzdHJpbmc7IHBhcmFtOiBzdHJpbmc7IHRleHR1cmU6IFRleHR1cmVFbnRyeTsgfVxuZXhwb3J0IGludGVyZmFjZSBNYXRlcmlhbEVudHJ5IHtcbiAgaW5kZXg6IG51bWJlcjsgbmFtZTogc3RyaW5nOyBzdGF0dXM6ICdvaycgfCAnYWJzZW50JyB8ICdpbnZhbGlkZSc7IGVycm9yOiBzdHJpbmc7XG4gIHNvdXJjZTogc3RyaW5nOyB2bXQ6IFZtdCB8IG51bGw7IHRleHR1cmVzOiBNYXRlcmlhbFRleHR1cmVbXTtcbiAgLyoqIEVtcGxhY2VtZW50cyBlc3NheVx1MDBFOXMgcXVhbmQgbGUgbWF0XHUwMEU5cmlhdSBlc3QgaW50cm91dmFibGUuICovXG4gIHRyaWVkOiBzdHJpbmdbXTtcbn1cblxuY29uc3QgVEVYVFVSRV9QQVJBTVM6IFtwYXJhbTogc3RyaW5nLCByb2xlOiBzdHJpbmddW10gPSBbXG4gIFsnJGJhc2V0ZXh0dXJlJywgJ0NvdWxldXInXSwgWyckYnVtcG1hcCcsICdSZWxpZWYgKG5vcm1hbGVzKSddLCBbJyRub3JtYWxtYXAnLCAnUmVsaWVmIChub3JtYWxlcyknXSwgWyckZW52bWFwbWFzaycsICdNYXNxdWUgZGUgcmVmbGV0cyddLFxuICBbJyRwaG9uZ2V4cG9uZW50dGV4dHVyZScsICdCcmlsbGFuY2UnXSwgWyckc2VsZmlsbHVtbWFzaycsICdNYXNxdWUgbHVtaW5ldXgnXSwgWyckZGV0YWlsJywgJ0RcdTAwRTl0YWlsJ10sIFsnJGlyaXMnLCAnSXJpcyddLCBbJyRsaWdodHdhcnB0ZXh0dXJlJywgJ0RcdTAwRTlncmFkXHUwMEU5IGRcdTIwMTlcdTAwRTljbGFpcmFnZSddLFxuXTtcblxuZXhwb3J0IGNsYXNzIE1hdGVyaWFsTGlicmFyeSB7XG4gIHByaXZhdGUgcmVhZG9ubHkgdGV4dHVyZXMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTxUZXh0dXJlRW50cnk+PigpO1xuICBjb25zdHJ1Y3Rvcihwcml2YXRlIHJlYWRvbmx5IHByb3ZpZGVyOiBGaWxlUHJvdmlkZXIsIHByaXZhdGUgcmVhZG9ubHkgY29udGV4dDogRmlsZVJlZikge31cblxuICBsb2FkQWxsKG1kbDogTWRsRmlsZSk6IFByb21pc2U8TWF0ZXJpYWxFbnRyeVtdPiB7XG4gICAgcmV0dXJuIFByb21pc2UuYWxsKG1kbC50ZXh0dXJlcy5tYXAoKHQsIGkpID0+IHRoaXMubG9hZE1hdGVyaWFsKGksIHQubmFtZSwgbWRsLnRleHR1cmVEaXJzKSkpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyBsb2FkTWF0ZXJpYWwoaW5kZXg6IG51bWJlciwgbmFtZTogc3RyaW5nLCBkaXJzOiBzdHJpbmdbXSk6IFByb21pc2U8TWF0ZXJpYWxFbnRyeT4ge1xuICAgIGNvbnN0IGNsZWFuID0gbm9ybWFsaXplTWF0ZXJpYWxQYXRoKG5hbWUpLCB0cmllZDogc3RyaW5nW10gPSBbXTtcbiAgICBjb25zdCBlbnRyeTogTWF0ZXJpYWxFbnRyeSA9IHsgaW5kZXgsIG5hbWUsIHN0YXR1czogJ2Fic2VudCcsIGVycm9yOiAnJywgc291cmNlOiAnJywgdm10OiBudWxsLCB0ZXh0dXJlczogW10sIHRyaWVkIH07XG4gICAgY29uc3QgY2FuZGlkYXRlcyA9IFsuLi5uZXcgU2V0KFsuLi5kaXJzLm1hcCgoZCkgPT4gbm9ybWFsaXplTWF0ZXJpYWxQYXRoKGAke2R9LyR7Y2xlYW59YCkpLCBjbGVhbl0pXTtcbiAgICBmb3IgKGNvbnN0IGMgb2YgY2FuZGlkYXRlcykge1xuICAgICAgY29uc3QgcGF0aCA9IGBtYXRlcmlhbHMvJHtjfS52bXRgO1xuICAgICAgdHJpZWQucHVzaChwYXRoKTtcbiAgICAgIGNvbnN0IGhpdCA9IGF3YWl0IHRoaXMucHJvdmlkZXIucmVzb2x2ZShwYXRoLCB0aGlzLmNvbnRleHQpO1xuICAgICAgaWYgKCFoaXQpIGNvbnRpbnVlO1xuICAgICAgZW50cnkuc291cmNlID0gcmVmUGF0aChoaXQucmVmKTtcbiAgICAgIGxldCB2bXQgPSBwYXJzZVZtdChoaXQuZGF0YSk7XG4gICAgICBpZiAoIXZtdCkgcmV0dXJuIHsgLi4uZW50cnksIHN0YXR1czogJ2ludmFsaWRlJywgZXJyb3I6ICdMZSBmaWNoaWVyIFZNVCBuZSBjb250aWVudCBwYXMgZGUgbWF0XHUwMEU5cmlhdSBsaXNpYmxlLicgfTtcbiAgICAgIGNvbnN0IHRleHQgPSB2bXQudGV4dDtcbiAgICAgIGZvciAobGV0IGRlcHRoID0gMDsgdm10LmluY2x1ZGUgJiYgZGVwdGggPCA4OyBkZXB0aCsrKSB7XG4gICAgICAgIGNvbnN0IHBhcmVudFBhdGggPSBgbWF0ZXJpYWxzLyR7bm9ybWFsaXplTWF0ZXJpYWxQYXRoKHZtdC5pbmNsdWRlKX0udm10YDtcbiAgICAgICAgY29uc3QgcGFyZW50SGl0ID0gYXdhaXQgdGhpcy5wcm92aWRlci5yZXNvbHZlKHBhcmVudFBhdGgsIHRoaXMuY29udGV4dCksIHBhcmVudCA9IHBhcmVudEhpdCAmJiBwYXJzZVZtdChwYXJlbnRIaXQuZGF0YSk7XG4gICAgICAgIGlmICghcGFyZW50KSB7IGVudHJ5LmVycm9yID0gYExlIG1hdFx1MDBFOXJpYXUgcGFyZW50ICR7cGFyZW50UGF0aH0gZXN0IGludHJvdXZhYmxlLmA7IGJyZWFrOyB9XG4gICAgICAgIHZtdCA9IG1lcmdlUGF0Y2godm10LCBwYXJlbnQpO1xuICAgICAgfVxuICAgICAgZW50cnkudm10ID0geyAuLi52bXQsIHRleHQgfTtcbiAgICAgIGVudHJ5LnN0YXR1cyA9ICdvayc7XG4gICAgICBmb3IgKGNvbnN0IFtwYXJhbSwgcm9sZV0gb2YgVEVYVFVSRV9QQVJBTVMpIHtcbiAgICAgICAgY29uc3QgdmFsdWUgPSB2bXQucGFyYW1zLmdldChwYXJhbSk7XG4gICAgICAgIGlmICh2YWx1ZSAmJiAhdmFsdWUuc3RhcnRzV2l0aCgnX3J0XycpKSBlbnRyeS50ZXh0dXJlcy5wdXNoKHsgcGFyYW0sIHJvbGUsIHRleHR1cmU6IGF3YWl0IHRoaXMubG9hZFRleHR1cmUodmFsdWUpIH0pO1xuICAgICAgfVxuICAgICAgcmV0dXJuIGVudHJ5O1xuICAgIH1cbiAgICByZXR1cm4gZW50cnk7XG4gIH1cblxuICBsb2FkVGV4dHVyZShyYXdQYXRoOiBzdHJpbmcpOiBQcm9taXNlPFRleHR1cmVFbnRyeT4ge1xuICAgIGNvbnN0IHBhdGggPSBub3JtYWxpemVNYXRlcmlhbFBhdGgocmF3UGF0aCk7XG4gICAgbGV0IHBlbmRpbmcgPSB0aGlzLnRleHR1cmVzLmdldChwYXRoKTtcbiAgICBpZiAoIXBlbmRpbmcpIHRoaXMudGV4dHVyZXMuc2V0KHBhdGgsIChwZW5kaW5nID0gdGhpcy5yZWFkVGV4dHVyZShwYXRoKSkpO1xuICAgIHJldHVybiBwZW5kaW5nO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyByZWFkVGV4dHVyZShwYXRoOiBzdHJpbmcpOiBQcm9taXNlPFRleHR1cmVFbnRyeT4ge1xuICAgIGNvbnN0IGZpbGUgPSBgbWF0ZXJpYWxzLyR7cGF0aH0udnRmYCwgaGl0ID0gYXdhaXQgdGhpcy5wcm92aWRlci5yZXNvbHZlKGZpbGUsIHRoaXMuY29udGV4dCk7XG4gICAgY29uc3QgZW50cnk6IFRleHR1cmVFbnRyeSA9IHsgcGF0aCwgc3RhdHVzOiAnYWJzZW50ZScsIGVycm9yOiAnJywgc291cmNlOiAnJywgZGF0YTogbnVsbCwgaW5mbzogbnVsbCB9O1xuICAgIGlmICghaGl0KSByZXR1cm4gZW50cnk7XG4gICAgZW50cnkuc291cmNlID0gcmVmUGF0aChoaXQucmVmKTtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIHsgLi4uZW50cnksIGluZm86IHBhcnNlVnRmSW5mbyhoaXQuZGF0YSwgZmlsZSksIGRhdGE6IGhpdC5kYXRhLCBzdGF0dXM6ICdvaycgfTtcbiAgICB9IGNhdGNoIChlKSB7XG4gICAgICByZXR1cm4geyAuLi5lbnRyeSwgc3RhdHVzOiAnaW52YWxpZGUnLCBlcnJvcjogZSBpbnN0YW5jZW9mIE1vZGVsRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSkgfTtcbiAgICB9XG4gIH1cbn1cbiIsICIvKiogTWVzc2FnZXMgZCdlcnJldXIgc3VyIGRlcyBmaWNoaWVycyBjYXNzXHUwMEU5cy4gVXNhZ2UgOiBub2RlIGRpc3QtdGVzdHMvZXJyb3JzLm1qcyA8ZG9zc2llcj4gKi9cbmltcG9ydCB7IEdhbWVGaWxlcyB9IGZyb20gJy4uL3NyYy9tYWluL2dhbWVGaWxlcy50cyc7XG5pbXBvcnQgeyBsb2FkTW9kZWwgfSBmcm9tICcuLi9zcmMvY29yZS9tb2RlbC50cyc7XG5pbXBvcnQgeyBNb2RlbEVycm9yIH0gZnJvbSAnLi4vc3JjL2NvcmUvZXJyb3JzLnRzJztcbmltcG9ydCB7IE1hdGVyaWFsTGlicmFyeSB9IGZyb20gJy4uL3NyYy90ZXh0dXJlcy9tYXRlcmlhbHMudHMnO1xuY29uc3QgZiA9IG5ldyBHYW1lRmlsZXMoKTtcbmZvciAoY29uc3QgeCBvZiBbJ21hbnF1ZS9hZnJvJywgJ3Ryb25xdWUvYWZybycsICd0ZXh0ZScsICdjczE2JywgJ3Z2ZGNvdXBlL2Fmcm8nLCAnYWJzZW50JywgJ3BsYXQvYWZybyddKSB7XG4gIGNvbnN0IHJlZiA9IHsga2luZDogJ2Rpc2snIGFzIGNvbnN0LCBwYXRoOiBgJHtwcm9jZXNzLmFyZ3ZbMl19LyR7eH0ubWRsYCB9O1xuICB0cnkgeyBjb25zdCBtID0gYXdhaXQgbG9hZE1vZGVsKGYsIHJlZik7IGNvbnN0IG1hdHMgPSBhd2FpdCBuZXcgTWF0ZXJpYWxMaWJyYXJ5KGYsIHJlZikubG9hZEFsbChtLm1kbCk7IGNvbnNvbGUubG9nKHgsICdPSycsIG0ubWRsLm5hbWUsIG1hdHMubWFwKChrKSA9PiBgJHtrLm5hbWV9OiR7ay5zdGF0dXN9YCkpOyB9XG4gIGNhdGNoIChlKSB7IGNvbnNvbGUubG9nKHgsICdcdTIxOTInLCBlIGluc3RhbmNlb2YgTW9kZWxFcnJvciA/IGAke2UudGl0bGV9IHwgJHtlLm1lc3NhZ2V9IHwgJHtlLmhpbnR9YCA6IGBOT04gR1x1MDBDOVJcdTAwQzkgJHsoZSBhcyBFcnJvcikuc3RhY2t9YCk7IH1cbn1cbiJdLAogICJtYXBwaW5ncyI6ICI7QUFDQSxZQUFZLFFBQVE7QUFDcEIsU0FBUyxZQUFZLGdCQUFnQjtBQUNyQyxZQUFZLFVBQVU7OztBQ0ZmLElBQU0sYUFBTixjQUF5QixNQUFNO0FBQUEsRUFDcEMsWUFDVyxPQUNULFNBQ1MsT0FBTyxJQUNoQjtBQUNBLFVBQU0sT0FBTztBQUpKO0FBRUE7QUFHVCxTQUFLLE9BQU87QUFBQSxFQUNkO0FBQUEsRUFOVztBQUFBLEVBRUE7QUFLYjs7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QzVFQSxJQUFNLElBQUksSUFBSSxVQUFVO0FBQ3hCLFdBQVcsS0FBSyxDQUFDLGVBQWUsZ0JBQWdCLFNBQVMsUUFBUSxpQkFBaUIsVUFBVSxXQUFXLEdBQUc7QUFDeEcsUUFBTSxNQUFNLEVBQUUsTUFBTSxRQUFpQixNQUFNLEdBQUcsUUFBUSxLQUFLLENBQUMsQ0FBQyxJQUFJLENBQUMsT0FBTztBQUN6RSxNQUFJO0FBQUUsVUFBTSxJQUFJLE1BQU0sVUFBVSxHQUFHLEdBQUc7QUFBRyxVQUFNLE9BQU8sTUFBTSxJQUFJLGdCQUFnQixHQUFHLEdBQUcsRUFBRSxRQUFRLEVBQUUsR0FBRztBQUFHLFlBQVEsSUFBSSxHQUFHLE1BQU0sRUFBRSxJQUFJLE1BQU0sS0FBSyxJQUFJLENBQUMsTUFBTSxHQUFHLEVBQUUsSUFBSSxJQUFJLEVBQUUsTUFBTSxFQUFFLENBQUM7QUFBQSxFQUFHLFNBQzdLLEdBQUc7QUFBRSxZQUFRLElBQUksR0FBRyxVQUFLLGFBQWEsYUFBYSxHQUFHLEVBQUUsS0FBSyxNQUFNLEVBQUUsT0FBTyxNQUFNLEVBQUUsSUFBSSxLQUFLLGtCQUFhLEVBQVksS0FBSyxFQUFFO0FBQUEsRUFBRztBQUN6STsiLAogICJuYW1lcyI6IFsiZ2FtZVBhdGgiLCAiZiIsICJmIiwgImYiLCAicGF0aCJdCn0K
