/** Conversion des matériaux Source vers des matériaux Three.js. */
import * as THREE from 'three';
import { decodeVtf, VTF_CLAMPS, VTF_CLAMPT, type DecodedImage } from '../core/vtf.ts';
import { vmtColor, vmtFlag, vmtNumber } from '../core/vmt.ts';
import type { MaterialEntry, TextureEntry } from '../textures/materials.ts';

type Pixels = Uint8ClampedArray<ArrayBuffer>;

function toTexture(img: { width: number; height: number; data: Pixels }, srgb: boolean, flags = 0): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(img.data.buffer), img.width, img.height, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = flags & VTF_CLAMPS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = flags & VTF_CLAMPT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Damier violet et noir : la convention du moteur Source pour une texture absente. */
function missingTexture(): THREE.DataTexture {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 256; i++) { const on = ((i >> 2) ^ (i >> 6)) & 1; data.set(on ? [220, 0, 220, 255] : [12, 12, 12, 255], i * 4); }
  const t = toTexture({ width: 16, height: 16, data }, true);
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** Décor de studio neutre : remplace les « cubemaps » qui n'existent que dans les cartes du jeu. */
function studioEnvironment(): THREE.DataTexture {
  const w = 128, h = 64, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const up = 1 - y / (h - 1), u = x / w;
    let v = up > 0.5 ? 70 + (up - 0.5) * 150 : 28 + up * 50;
    for (const [cu, cv, su, sv, k] of [[0.2, 0.72, 0.07, 0.12, 190], [0.7, 0.68, 0.1, 0.07, 140], [0.45, 0.9, 0.16, 0.05, 120]] as const) {
      const d = Math.max(Math.abs(u - cu) / su, Math.abs(up - cv) / sv);
      v += k * Math.max(0, Math.min(1, (1.3 - d) * 3));
    }
    data.set([v, v, v * 1.02, 255], (y * w + x) * 4);
  }
  const t = toTexture({ width: w, height: h, data }, true);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}

let sharedMissing: THREE.DataTexture | null = null, sharedEnvironment: THREE.DataTexture | null = null;

export class MaterialBuilder {
  private readonly owned: { dispose(): void }[] = [];
  private get missing(): THREE.DataTexture { return (sharedMissing ??= missingTexture()); }
  private get environment(): THREE.DataTexture { return (sharedEnvironment ??= studioEnvironment()); }

  private own<T extends { dispose(): void }>(t: T): T { this.owned.push(t); return t; }
  private static decode(t: TextureEntry | undefined): DecodedImage | null {
    if (!t?.data) return null;
    try { return decodeVtf(t.data, t.path); } catch { return null; }
  }

  build(entry: MaterialEntry): THREE.Material {
    const vmt = entry.vmt;
    const tex = (param: string): TextureEntry | undefined => entry.textures.find((t) => t.param === param)?.texture;
    const baseEntry = tex('$basetexture');
    const base = MaterialBuilder.decode(baseEntry);
    if (!vmt || (baseEntry && !base)) {
      const map = base ? this.own(toTexture(base, true, baseEntry!.info!.flags)) : this.missing;
      return this.own(new THREE.MeshPhongMaterial({ map, specular: 0x000000 }));
    }
    const shader = vmt.shader.toLowerCase();
    if (vmtFlag(vmt, '$no_draw')) return this.own(new THREE.MeshBasicMaterial({ visible: false }));
    const on = (k: string): boolean => vmtFlag(vmt, k), num = (k: string, d: number): number => vmtNumber(vmt, k, d);

    const transparent = on('$translucent') || on('$additive') || num('$alpha', 1) < 1;
    const common: THREE.MaterialParameters = {
      side: on('$nocull') ? THREE.DoubleSide : THREE.FrontSide,
      transparent, depthWrite: !transparent, opacity: Math.max(0, Math.min(1, num('$alpha', 1))),
      blending: on('$additive') ? THREE.AdditiveBlending : THREE.NormalBlending,
      alphaTest: on('$alphatest') && !transparent ? num('$alphatestreference', 0.5) : 0,
    };
    const tint = vmtColor(vmt, '$color2') ?? vmtColor(vmt, '$color') ?? [1, 1, 1];
    const color = new THREE.Color().setRGB(tint[0], tint[1], tint[2], THREE.SRGBColorSpace);

    if (shader === 'refract' || shader === 'water') {
      return this.own(new THREE.MeshPhongMaterial({ ...common, color: 0xbfd4dc, transparent: true, opacity: 0.28, depthWrite: false, specular: 0x888888, shininess: 60, envMap: this.environment, envMapRotation: Z_UP, combine: THREE.AddOperation, reflectivity: 0.25 }));
    }

    const unlit = /^(unlit|sprite|modulate|monitorscreen|wireframe)/.test(shader) || on('$additive');
    // Le canal alpha n'est une transparence que si le matériau le demande : sinon il sert de masque.
    let emissive: Pixels | null = null, baseAlpha: Uint8Array | null = null;
    if (base) {
      const d = base.data;
      baseAlpha = new Uint8Array(base.width * base.height);
      for (let i = 0; i < baseAlpha.length; i++) baseAlpha[i] = d[i * 4 + 3]!;
      if (on('$selfillum') && !unlit) {
        const mask = MaterialBuilder.decode(tex('$selfillummask'));
        emissive = new Uint8ClampedArray(d.length);
        for (let y = 0; y < base.height; y++) for (let x = 0; x < base.width; x++) {
          const i = (y * base.width + x) * 4;
          const k = mask ? mask.data[(Math.floor((y * mask.height) / base.height) * mask.width + Math.floor((x * mask.width) / base.width)) * 4]! : d[i + 3]!;
          for (let c = 0; c < 3; c++) emissive[i + c] = d[i + c]! * (k / 255);
          emissive[i + 3] = 255;
        }
      }
      if (!transparent && !on('$alphatest')) for (let i = 3; i < d.length; i += 4) d[i] = 255;
    }
    const flags = baseEntry?.info?.flags ?? 0;
    const map = base ? this.own(toTexture(base, true, flags)) : null;
    if (unlit) return this.own(new THREE.MeshBasicMaterial({ ...common, map, color }));

    const m = this.own(new THREE.MeshPhongMaterial({ ...common, map, color: map ? color : new THREE.Color(0x3a3d40).multiply(color), specular: 0x000000, shininess: 20 }));
    if (emissive) { m.emissive.set(0xffffff); m.emissiveMap = this.own(toTexture({ width: base!.width, height: base!.height, data: emissive }, true, flags)); }

    const bumpEntry = tex('$bumpmap') ?? tex('$normalmap'), bump = on('$ssbump') || (bumpEntry?.info && bumpEntry.info.flags & 0x08000000) ? null : MaterialBuilder.decode(bumpEntry);
    if (bump) m.normalMap = this.own(toTexture(bump, false, bumpEntry!.info!.flags));

    // Masque commun aux reflets et à la brillance.
    const phong = on('$phong'), env = vmt.params.has('$envmap');
    let mask: { width: number; height: number; data: Pixels } | null = null;
    const fromAlpha = (w: number, h: number, get: (i: number) => number): typeof mask => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) { const v = get(i); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
      return { width: w, height: h, data };
    };
    const useBaseAlpha = on('$basealphaenvmapmask') || on('$basemapalphaphongmask');
    if (env || phong) {
      const envMask = MaterialBuilder.decode(tex('$envmapmask'));
      if (envMask) mask = fromAlpha(envMask.width, envMask.height, (i) => envMask.data[i * 4]!);
      else if (useBaseAlpha && base && baseAlpha) mask = fromAlpha(base.width, base.height, (i) => (on('$basealphaenvmapmask') ? 255 - baseAlpha[i]! : baseAlpha[i]!));
      else if (bump && (phong || on('$normalmapalphaenvmapmask'))) mask = fromAlpha(bump.width, bump.height, (i) => bump.data[i * 4 + 3]!);
      if (mask) m.specularMap = this.own(toTexture(mask, false, flags));
    }
    if (phong) {
      m.shininess = Math.max(4, num('$phongexponent', 20));
      const k = Math.min(1, num('$phongboost', 1) * 0.18);
      m.specular.setRGB(k, k, k);
    }
    if (env) {
      const t = vmtColor(vmt, '$envmaptint') ?? [1, 1, 1];
      m.envMap = this.environment; m.envMapRotation.copy(Z_UP);
      m.combine = THREE.AddOperation;
      m.reflectivity = Math.min(0.6, ((t[0] + t[1] + t[2]) / 3) * 0.6);
    }
    const iris = shader.startsWith('eye') ? MaterialBuilder.decode(tex('$iris')) : null;
    if (iris) this.addIris(m, this.own(toTexture(iris, true, VTF_CLAMPS | VTF_CLAMPT)));
    return m;
  }

  /** Projette l'iris sur le globe oculaire (coordonnées précalculées dans l'attribut `irisUv`). */
  private addIris(m: THREE.MeshPhongMaterial, iris: THREE.Texture): void {
    m.onBeforeCompile = (s) => {
      s.uniforms['irisMap'] = { value: iris };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 irisUv;\nvarying vec2 vIrisUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvIrisUv = irisUv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D irisMap;\nvarying vec2 vIrisUv;').replace('#include <map_fragment>', '#include <map_fragment>\nvec4 irisColor = texture2D(irisMap, vIrisUv);\ndiffuseColor.rgb = mix(diffuseColor.rgb, irisColor.rgb, irisColor.a);');
    };
    m.customProgramCacheKey = () => 'iris';
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }
}

/** Les scènes Source ont l'axe Z vers le haut, les décors Three.js l'axe Y. */
const Z_UP = new THREE.Euler(Math.PI / 2, 0, 0);
