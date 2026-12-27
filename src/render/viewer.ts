/** Moteur de visualisation 3D. Repère Source conservé : X avant, Y gauche, Z haut. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { AnimationPlayer } from '../animation/player.ts';
import { concat } from '../core/math.ts';
import type { LoadedModel } from '../core/model.ts';
import { invert, multiply } from '../editing/attachments.ts';
import type { MaterialEntry } from '../textures/materials.ts';
import type { Accessory } from './accessory.ts';
import { MaterialBuilder } from './materialBuilder.ts';

export type DisplayMode = 'textures' | 'textures-fil' | 'uni' | 'filaire' | 'normales';
export type ViewName = 'perspective' | 'face' | 'dos' | 'gauche' | 'droite' | 'dessus' | 'dessous' | 'joueur';
export interface Lighting { ambient: number; key: number; azimuth: number; elevation: number; color: string; followCamera: boolean; }
export interface Background { kind: 'uni' | 'degrade'; top: string; bottom: string; }
export interface Overlays { skeleton: boolean; boneNames: boolean; normals: boolean; hitboxes: boolean; collision: boolean; attachments: boolean; grid: boolean; axes: boolean; }

const VIEW_DIRECTIONS: Record<Exclude<ViewName, 'joueur'>, [number, number, number]> = {
  perspective: [1, 0.62, 0.42], face: [1, 0, 0], dos: [-1, 0, 0], gauche: [0, 1, 0], droite: [0, -1, 0], dessus: [-0.0001, 0, 1], dessous: [-0.0001, 0, -1],
};
const HITGROUP_COLORS = [0xd8d8d0, 0xff5a4f, 0x6fc36f, 0xe8c53a, 0x4f9dff, 0xc77bff, 0x3fd0c9, 0xff9a3d];

/** Point de la surface sous le curseur, dans le repère du modèle affiché. */
export interface SurfaceHit { point: [number, number, number]; normal: [number, number, number]; }
/** Point touché, avec un sommet du triangle et son matériau. */
export interface PickHit extends SurfaceHit { vertex: number; material: number; }

interface Part { bodyPart: number; model: number; lod: number; material: number; mesh: THREE.SkinnedMesh; wire: THREE.SkinnedMesh; }

export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly perspective = new THREE.PerspectiveCamera(40, 1, 0.1, 50000);
  private readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.perspective;
  private controls: OrbitControls;
  private readonly hemisphere = new THREE.HemisphereLight(0xffffff, 0x6d675d, 1);
  private readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly rim = new THREE.DirectionalLight(0xffffff, 0.35);
  private readonly root = new THREE.Group();
  private readonly helpers = new THREE.Group();
  private readonly solid = new THREE.MeshPhongMaterial({ color: 0xa9ada6, specular: 0x222222, shininess: 25, side: THREE.DoubleSide });
  private readonly wireOnly = new THREE.MeshBasicMaterial({ color: 0xd9dcd4, wireframe: true });
  private readonly wireOver = new THREE.MeshBasicMaterial({ color: 0x0c0d0e, wireframe: true, transparent: true, opacity: 0.45 });
  private readonly normalColors = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });

  private model: LoadedModel | null = null;
  private player: AnimationPlayer | null = null;
  private builders: MaterialBuilder[] = [];
  private built: THREE.Material[] = [];
  private parts: Part[] = [];
  private bones: THREE.Bone[] = [];
  private skeleton: THREE.Skeleton | null = null;
  private bounds = new THREE.Box3();
  /** Copie modifiable des sommets ; les données du fichier restent intactes. */
  private positions = new Float32Array(0); private normals = new Float32Array(0);
  private surface: { positions: Float32Array; index: Uint32Array; ends: { end: number; material: number }[] } | null = null;
  private readonly brush = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 64 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 32), Math.sin((i * Math.PI) / 32), 0))), new THREE.LineBasicMaterial({ color: 0xf2a93b, depthTest: false, transparent: true }));
  /** Repère de l'ancrage choisi ; l'accessoire y est accroché. */
  private readonly anchor = new THREE.Group(); private readonly holder = new THREE.Group();
  private anchorIndex = -1; private accessory: Accessory | null = null;
  private readonly gizmo: TransformControls;
  /** Matrice locale réglée par les poignées ; `done` à la fin du geste. */
  onGizmo: (local: number[], done: boolean) => void = () => {};
  private insets = { top: 96, bottom: 36 };
  private dirty = true;
  private lastTime = 0;
  private lines: Partial<Record<keyof Overlays | 'bone', THREE.LineSegments>> = {};
  private grid: THREE.GridHelper | null = null;
  private axes: THREE.AxesHelper | null = null;
  private labels: { el: HTMLElement; bone: number }[] = [];
  private flight: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number } | null = null;

  mode: DisplayMode = 'textures'; lod = 0; skin = 0; bodyGroups: number[] = [];
  /** Inverse gauche et droite, comme le jeu le fait pour la plupart des armes tenues en main. */
  mirror = false;
  /** Échelle appliquée par l'utilisateur. */
  scale = 1;
  selectedBone = -1; autoRotate = false;
  overlays: Overlays = { skeleton: false, boneNames: false, normals: false, hitboxes: false, collision: false, attachments: false, grid: true, axes: false };
  lighting: Lighting = { ambient: 2.2, key: 2.8, azimuth: 35, elevation: 45, color: '#ffffff', followCamera: true };
  /** Appelé après chaque image où l'animation a avancé. */
  onFrame: () => void = () => {};
  onViewNamed: (view: ViewName) => void = () => {};
  onViewChange: (orthographic: boolean) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement, private readonly labelLayer: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setClearColor(0x000000, 0);
    this.perspective.up.set(0, 0, 1); this.ortho.up.set(0, 0, 1);
    this.perspective.position.set(120, 75, 50);
    this.hemisphere.position.set(0, 0, 1);
    this.scene.add(this.root, this.helpers, this.hemisphere, this.key, this.key.target, this.rim, this.rim.target);
    this.brush.visible = false; this.brush.renderOrder = 20; this.brush.frustumCulled = false;
    this.controls = this.createControls();
    this.dots.className = 'anchor-dots'; canvas.parentElement!.append(this.dots);
    this.anchor.add(this.holder);
    this.gizmo = new TransformControls(this.camera, canvas);
    this.gizmo.setSize(0.8);
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('change', () => this.invalidate());
    this.gizmo.addEventListener('dragging-changed', (e) => {
      const on = Boolean(e.value);
      this.controls.enabled = !on;
      if (on && this.player) { this.player.playing = false; this.onFrame(); }
      if (on) return;
      if (this.gizmo.object === this.pivot) this.onPiece(null); else this.onGizmo([], true);
    });
    this.gizmo.addEventListener('objectChange', () => {
      const o = this.gizmo.object;
      if (!o) return;
      if (o === this.pivot) {
        o.scale.set(Math.max(0.05, o.scale.x), Math.max(0.05, o.scale.y), Math.max(0.05, o.scale.z));
        o.updateMatrix();
        const e = o.matrix.clone().multiply(this.selected!.start).elements;
        this.onPiece([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]);
        return;
      }
      o.updateMatrix();
      const e = o.matrix.elements, m = [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
      this.onGizmo(o === this.holder ? m : multiply(invert(this.boneMatrix(this.model!.mdl.attachments[this.anchorIndex]!.bone)), m), false);
    });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    this.resize();
    requestAnimationFrame(this.loop);
  }

  private createControls(): OrbitControls {
    const c = new OrbitControls(this.camera, this.canvas);
    c.enableDamping = true; c.dampingFactor = 0.12; c.zoomToCursor = true; c.screenSpacePanning = true;
    c.rotateSpeed = 0.9; c.zoomSpeed = 1.3;
    c.addEventListener('change', () => this.invalidate());
    c.addEventListener('start', () => { this.flight = null; });
    return c;
  }

  invalidate(): void { this.dirty = true; }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.fitProjection(w / h);
    this.invalidate();
  }
  private fitProjection(aspect: number, offset = true): void {
    this.perspective.aspect = aspect;
    const half = (this.ortho.top - this.ortho.bottom) / 2, { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    this.ortho.left = -half * aspect; this.ortho.right = half * aspect;
    // L'image est décalée pour que le modèle soit centré dans la zone laissée libre par la barre d'outils.
    const shift = this.insets.top - this.insets.bottom;
    if (offset && this.perspective.fov === 40 && w && h) { this.perspective.setViewOffset(w, h, 0, -shift / 2, w, h); this.ortho.setViewOffset(w, h, 0, -shift / 2, w, h); }
    else { this.perspective.clearViewOffset(); this.ortho.clearViewOffset(); }
    this.perspective.updateProjectionMatrix(); this.ortho.updateProjectionMatrix();
  }
  /** Hauteur occupée par la barre d'outils au-dessus de la vue. */
  setTopInset(px: number): void { if (px && px + 12 !== this.insets.top) { this.insets.top = px + 12; this.resize(); } }

  // ───────────── Modèle ─────────────

  clear(): void {
    for (const p of this.parts) { p.mesh.geometry.dispose(); }
    this.parts = [];
    this.selectPieces(null, 'translate'); this.gizmo.detach(); this.anchorIndex = -1; this.anchor.visible = false;
    this.root.clear();
    for (const l of Object.values(this.lines)) { l.geometry.dispose(); (l.material as THREE.Material).dispose(); }
    this.lines = {};
    if (this.grid) { this.scene.remove(this.grid); this.grid.dispose(); this.grid = null; }
    this.axes?.dispose(); this.axes = null;
    this.helpers.clear();
    this.surface = null; this.brush.visible = false; this.scale = 1; this.applyTransform();
    this.skeleton?.dispose(); this.skeleton = null;
    for (const b of this.builders) b.dispose();
    this.builders = []; this.built = [];
    this.labelLayer.replaceChildren(); this.labels = [];
    this.model = null; this.player = null; this.selectedBone = -1;
    this.invalidate();
  }

  setModel(model: LoadedModel, player: AnimationPlayer): void {
    this.clear();
    this.model = model; this.player = player; this.lod = 0; this.skin = 0;
    this.bodyGroups = model.mdl.bodyParts.map(() => 0);
    this.positions = model.vvd?.positions.slice() ?? new Float32Array(0); this.normals = model.vvd?.normals.slice() ?? new Float32Array(0);
    this.bones = model.mdl.bones.map(() => new THREE.Bone());
    this.skeleton = new THREE.Skeleton(this.bones, model.mdl.bones.map((b) => {
      const m = b.poseToBone;
      return new THREE.Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!, m[8]!, m[9]!, m[10]!, m[11]!, 0, 0, 0, 1);
    }));
    this.root.add(this.anchor);
    this.updateBones();
    this.buildGeometry();
    this.refresh();
    this.bounds = this.computeBounds();
    this.buildHelpers();
    const viewModel = /(^|\/)v_[^/]*$/i.test(model.mdl.name);
    this.setView(viewModel ? 'joueur' : 'perspective', false);
    this.onViewNamed(viewModel ? 'joueur' : 'perspective');
  }

  setMirror(on: boolean): void {
    this.mirror = on;
    this.applyTransform();
    this.bounds = this.computeBounds();
    this.invalidate();
  }
  setScale(scale: number): void {
    this.scale = scale;
    this.accessory?.object.scale.setScalar(1 / scale);
    this.applyTransform();
    this.boundsChanged();
  }
  private applyTransform(): void { for (const g of [this.root, this.helpers]) g.scale.set(this.scale, this.mirror ? -this.scale : this.scale, this.scale); }
  /** Recalcule l'encombrement après une modification de la forme ; la grille reste sous le modèle. */
  boundsChanged(): void {
    this.bounds = this.computeBounds();
    if (this.grid) this.grid.position.z = this.bounds.min.z - this.extent() * 0.001;
    this.updateHelpers();
  }
  private extent(): number { return Math.max(...this.bounds.getSize(new THREE.Vector3()).toArray(), 1); }

  // ───────────── Pièces ─────────────

  /** Pose changée : la pièce choisie a bougé. */
  onPose: () => void = () => {};
  /** Transformation 3 × 4 depuis le début du geste, ou nul quand il se termine. */
  onPiece: (transform: number[] | null) => void = () => {};
  private readonly pivot = new THREE.Group();
  private selected: { vertices: Set<number>; mesh: THREE.SkinnedMesh; start: THREE.Matrix4 } | null = null;
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0xf2a93b, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  /** Vrai si le curseur est sur une poignée ou la déplace. */
  get gizmoBusy(): boolean { return this.gizmo.dragging || (this.gizmo.object !== undefined && this.gizmo.axis !== null); }

  selectPieces(vertices: Set<number> | null, mode: 'translate' | 'rotate' | 'scale'): void {
    if (this.selected) { this.root.remove(this.selected.mesh); this.selected.mesh.geometry.dispose(); this.selected = null; }
    if (this.gizmo.object === this.pivot) this.gizmo.detach();
    const source = this.parts[0]?.mesh.geometry;
    if (vertices?.size && source) {
      const index: number[] = [];
      for (const p of this.parts) if (p.mesh.visible) { const a = p.mesh.geometry.index!.array; for (let i = 0; i < a.length; i += 3) if (vertices.has(a[i]!)) index.push(a[i]!, a[i + 1]!, a[i + 2]!); }
      const g = new THREE.BufferGeometry();
      g.setIndex(index);
      for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, source.getAttribute(k));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
      const mesh = new THREE.SkinnedMesh(g, this.glow);
      mesh.bindMode = THREE.DetachedBindMode; mesh.bind(this.skeleton!, new THREE.Matrix4());
      mesh.frustumCulled = false; mesh.boundingSphere = g.boundingSphere; mesh.renderOrder = 4;
      this.root.add(mesh, this.pivot);
      this.selected = { vertices, mesh, start: new THREE.Matrix4() };
      this.centerPieces();
      this.gizmo.setMode(mode); this.gizmo.setSpace(mode === 'scale' ? 'local' : 'world'); this.gizmo.setTranslationSnap(null); this.gizmo.setRotationSnap(null);
      this.gizmo.attach(this.pivot);
    }
    this.invalidate();
  }
  get pieceCenter(): [number, number, number] { return this.pivot.position.toArray(); }
  /** Replace les poignées au centre de la sélection. */
  centerPieces(): void {
    if (!this.selected) return;
    const box = new THREE.Box3(), p = new THREE.Vector3(), { vertices } = this.selected;
    this.forEachVisibleVertex((x, y, z, _a, _b, _c, v) => { if (vertices.has(v)) box.expandByPoint(p.set(x, y, z)); });
    if (box.isEmpty()) return;
    box.getCenter(this.pivot.position); this.pivot.quaternion.identity(); this.pivot.scale.setScalar(1);
    this.pivot.updateMatrix();
    this.selected.start.copy(this.pivot.matrix).invert();
    this.invalidate();
  }
  pickAccessory(clientX: number, clientY: number): boolean {
    if (!this.accessory?.object.visible || !this.anchor.visible) return false;
    const r = this.canvas.getBoundingClientRect(), caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    this.root.updateMatrixWorld();
    const first = caster.intersectObject(this.accessory.object, true)[0], body = first && this.pick(clientX, clientY);
    // Le corps du modèle peut cacher l'accessoire.
    return !!first && (!body || first.distance <= new THREE.Vector3(...body.point).applyMatrix4(this.root.matrixWorld).distanceTo(caster.ray.origin));
  }

  // ───────────── Ancrages ─────────────

  /** Un point d'ancrage a été cliqué. */
  onAnchor: (index: number) => void = () => {};
  private readonly dots = document.createElement('div');
  private updateDots(): void {
    const list = this.model && this.overlays.attachments ? this.model.mdl.attachments : [], pool = this.dots.children;
    while (pool.length > list.length) this.dots.lastChild!.remove();
    while (pool.length < list.length) { const b = document.createElement('button'), i = pool.length; b.append(document.createElement('span')); b.addEventListener('click', () => this.onAnchor(i)); this.dots.append(b); }
    if (!list.length) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, p = new THREE.Vector3();
    list.forEach((a, i) => {
      const b = pool[i] as HTMLElement, m = multiply(this.boneMatrix(a.bone), a.local);
      p.set(m[3]!, m[7]!, m[11]!).multiply(this.root.scale).project(this.camera);
      // Le point choisi laisse la place aux poignées.
      b.hidden = Math.abs(p.z) > 1 || (i === this.anchorIndex && this.gizmo.object !== undefined);
      b.title = a.name; b.firstChild!.textContent = a.name; b.setAttribute('aria-label', `Ancrage ${a.name}`);
      b.style.transform = `translate(${((p.x + 1) / 2) * w - 9}px, ${((1 - p.y) / 2) * h - 9}px)`;
    });
  }

  boneMatrix(bone: number): number[] { return [...this.player!.evaluator.boneToModel.slice(bone * 12, bone * 12 + 12)]; }
  setAccessory(accessory: Accessory | null): void {
    this.accessory = accessory;
    if (accessory) { this.holder.add(accessory.object); accessory.object.scale.setScalar(1 / this.scale); }
    this.invalidate();
  }
  /** Choisit l'ancrage suivi par l'accessoire, et la place de l'accessoire dans cet ancrage. */
  setAnchor(index: number, offset: readonly number[]): void {
    this.anchorIndex = index;
    setTransform(this.holder, offset);
    this.updateAnchor();
  }
  setGizmo(target: 'ancrage' | 'accessoire' | null, mode: 'translate' | 'rotate', world: boolean, snap: boolean): void {
    const object = target === null ? null : target === 'ancrage' ? this.anchor : this.holder;
    // Les poignées appartiennent peut-être à une pièce choisie dans la vue.
    if (!object && this.gizmo.object === this.pivot) return;
    if (object !== (this.gizmo.object ?? null)) { this.gizmo.detach(); if (object) this.gizmo.attach(object); }
    this.gizmo.setMode(mode); this.gizmo.setSpace(world ? 'world' : 'local');
    this.gizmo.setTranslationSnap(snap ? 0.5 : null); this.gizmo.setRotationSnap(snap ? THREE.MathUtils.degToRad(5) : null);
    this.invalidate();
  }
  private updateAnchor(): void {
    const a = this.model?.mdl.attachments[this.anchorIndex];
    this.anchor.visible = a !== undefined;
    if (a) setTransform(this.anchor, multiply(this.boneMatrix(a.bone), a.local));
    this.invalidate();
  }
  /** La liste ou la place des ancrages a changé. */
  attachmentsChanged(): void {
    const old = this.lines.attachments;
    if (old) { this.helpers.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); }
    this.line('attachments', this.model!.mdl.attachments.length * 6, 0xffffff, true);
    this.updateHelpers();
  }
  /** Rapproche la caméra de l'ancrage choisi. */
  focusAnchor(): void {
    if (!this.anchor.visible) return;
    this.anchor.updateWorldMatrix(true, false);
    const at = new THREE.Vector3().setFromMatrixPosition(this.anchor.matrixWorld), dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (this.orthographic) { this.ortho.zoom = Math.max(1, (this.ortho.top * 2) / (this.extent() * 0.6)); this.ortho.updateProjectionMatrix(); }
    this.flight = { from: this.camera.position.clone(), to: at.clone().addScaledVector(dir, this.extent() * 0.9), tFrom: this.controls.target.clone(), tTo: at, start: performance.now() };
    this.invalidate();
  }

  // ───────────── Sculpture ─────────────

  /** Taille du modèle dans son propre repère, avant mise à l'échelle. */
  get modelSize(): number { return this.extent() / this.scale; }

  setVertices(positions: Float32Array, normals: Float32Array): void {
    this.positions.set(positions); this.normals.set(normals); this.surface = null;
    const g = this.parts[0]?.mesh.geometry;
    if (g) { g.getAttribute('position').needsUpdate = true; g.getAttribute('normal').needsUpdate = true; }
    this.updateNormals();
    this.invalidate();
  }
  /** Plages de sommets des variantes affichées. */
  visibleRanges(): [number, number][] {
    return this.model!.mdl.bodyParts.flatMap((b, p): [number, number][] => { const m = b.models[this.bodyGroups[p] ?? 0]; return m?.numVertices ? [[m.vertexStart, m.vertexStart + m.numVertices]] : []; });
  }
  /** Matrices de déformation 3 × 4 de chaque os, dans la pose courante. */
  skinMatrices(): Float64Array {
    const bones = this.model!.mdl.bones, pose = this.player!.evaluator.boneToModel, skin = new Float64Array(bones.length * 12);
    bones.forEach((b, i) => concat(pose, i * 12, b.poseToBone, 0, skin, i * 12));
    return skin;
  }
  private localRay(clientX: number, clientY: number): THREE.Ray {
    const r = this.canvas.getBoundingClientRect(), caster = new THREE.Raycaster();
    this.camera.updateMatrixWorld();
    caster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    this.root.updateMatrixWorld();
    return caster.ray.applyMatrix4(this.root.matrixWorld.clone().invert());
  }
  pick(clientX: number, clientY: number): PickHit | null {
    if (!this.model?.vvd) return null;
    if (!this.surface) {
      const positions = new Float32Array(this.positions.length), index: number[] = [], ends: { end: number; material: number }[] = [];
      this.forEachVisibleVertex((x, y, z, _nx, _ny, _nz, v) => positions.set([x, y, z], v * 3));
      for (const p of this.parts) if (p.mesh.visible) { for (const v of p.mesh.geometry.index!.array) index.push(v); ends.push({ end: index.length, material: this.model.mdl.skins[this.skin]?.[p.material] ?? p.material }); }
      this.surface = { positions, index: Uint32Array.from(index), ends };
    }
    const { positions: P, index: I } = this.surface, { origin: o, direction: d } = this.localRay(clientX, clientY);
    let best = Infinity, at = -1;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3, ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!;
      const ux = P[b]! - ax, uy = P[b + 1]! - ay, uz = P[b + 2]! - az, vx = P[c]! - ax, vy = P[c + 1]! - ay, vz = P[c + 2]! - az;
      const px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-12) continue;
      const tx = o.x - ax, ty = o.y - ay, tz = o.z - az, u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, w = (d.x * qx + d.y * qy + d.z * qz) / det;
      if (w < 0 || u + w > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (t > 0 && t < best) { best = t; at = i; }
    }
    if (at < 0) return null;
    const v = (k: number): THREE.Vector3 => new THREE.Vector3().fromArray(P, I[at + k]! * 3), a = v(0);
    const normal = v(1).sub(a).cross(v(2).sub(a)).normalize();
    if (normal.dot(d) > 0) normal.negate();
    const point = o.clone().addScaledVector(d, best);
    return { point: point.toArray(), normal: normal.toArray(), vertex: I[at]!, material: this.surface.ends.find((e) => at < e.end)?.material ?? 0 };
  }
  /** Projette le curseur sur le plan parallèle à l'écran qui passe par `from`. */
  dragPoint(from: SurfaceHit, clientX: number, clientY: number): [number, number, number] {
    const inverse = this.root.matrixWorld.clone().invert(), facing = this.camera.getWorldDirection(new THREE.Vector3()).transformDirection(inverse);
    const p = new THREE.Vector3(...from.point);
    return (this.localRay(clientX, clientY).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(facing, p), new THREE.Vector3()) ?? p).toArray();
  }
  showBrush(hit: SurfaceHit | null, radius: number): void {
    this.brush.visible = hit !== null;
    if (hit) {
      this.helpers.add(this.brush);
      this.brush.position.set(...hit.point); this.brush.scale.setScalar(radius);
      this.brush.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...hit.normal));
    }
    this.invalidate();
  }

  setMaterials(materials: MaterialEntry[]): void {
    for (const b of this.builders) b.dispose();
    this.builders = materials.map(() => new MaterialBuilder());
    this.built = materials.map((m, i) => this.builders[i]!.build(m));
    this.refresh();
  }
  /** Reconstruit un seul matériau après une retouche. */
  updateMaterial(entry: MaterialEntry): void {
    this.builders[entry.index]?.dispose();
    this.built[entry.index] = (this.builders[entry.index] = new MaterialBuilder()).build(entry);
    this.refresh();
  }

  /** Dessine un aperçu du matériau sur une sphère, avec le même rendu que le modèle. */
  paintMaterial(index: number, out: HTMLCanvasElement): void {
    const source = this.built[index];
    if (!source) return;
    const size = out.width, target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20), geometry = new THREE.SphereGeometry(1, 48, 32);
    const ball = new THREE.Mesh(geometry, source), light = new THREE.DirectionalLight(0xffffff, 2.2);
    ball.rotation.x = Math.PI / 2;
    geometry.setAttribute('irisUv', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2).fill(-1), 2));
    camera.up.set(0, 0, 1); camera.position.set(4.1, 0, 0); camera.lookAt(0, 0, 0);
    light.position.set(2, 1.5, 2);
    const sky = new THREE.HemisphereLight(0xffffff, 0x6d675d, 1.6); sky.position.set(0, 0, 1);
    scene.add(ball, light, sky);
    this.renderer.setRenderTarget(target); this.renderer.clear(); this.renderer.render(scene, camera);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, size, size, px);
    this.renderer.setRenderTarget(null);
    const image = new ImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = ((size - 1 - y) * size + x) * 4, o = (y * size + x) * 4, a = px[i + 3]!;
      // La cible de rendu est linéaire et prémultipliée par l'alpha.
      for (let c = 0; c < 3; c++) image.data[o + c] = 255 * Math.min(1, a ? px[i + c]! / a : 0) ** (1 / 2.2);
      image.data[o + 3] = a;
    }
    out.getContext('2d')!.putImageData(image, 0, 0);
    target.dispose(); geometry.dispose(); light.dispose(); sky.dispose();
  }

  private buildGeometry(): void {
    const { mdl, vvd, vtx } = this.model!;
    if (!vvd || !vtx || !this.skeleton) return;
    const position = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage), normal = new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage), uv = new THREE.BufferAttribute(vvd.uvs, 2);
    const tangent = vvd.tangents ? new THREE.BufferAttribute(vvd.tangents, 4) : null;
    const skinIndex = new THREE.BufferAttribute(vvd.boneIndices, 4), skinWeight = new THREE.BufferAttribute(vvd.boneWeights, 4);
    let irisUv: THREE.BufferAttribute | null = null;
    mdl.bodyParts.forEach((part, bodyPart) => part.models.forEach((sub, modelIndex) => vtx.bodyParts[bodyPart]?.[modelIndex]?.forEach((lod, lodIndex) => lod.meshes.forEach((triangles, k) => {
      const info = sub.meshes[k];
      if (!info || !triangles.length) return;
      const first = sub.vertexStart + info.vertexOffset, index = new Uint32Array(triangles.length);
      // Direct3D oriente les faces dans le sens horaire, OpenGL dans l'autre.
      for (let i = 0; i < triangles.length; i += 3) { index[i] = first + triangles[i]!; index[i + 1] = first + triangles[i + 2]!; index[i + 2] = first + triangles[i + 1]!; }
      const g = new THREE.BufferGeometry();
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', uv);
      if (tangent) g.setAttribute('tangent', tangent);
      g.setAttribute('skinIndex', skinIndex); g.setAttribute('skinWeight', skinWeight);
      const eye = info.materialType === 1 ? sub.eyeballs[info.materialParam] : undefined;
      irisUv ??= sub.eyeballs.length ? new THREE.BufferAttribute(new Float32Array(vvd.count * 2).fill(-1), 2) : null;
      if (irisUv) g.setAttribute('irisUv', irisUv);
      if (eye && irisUv) this.projectIris(eye, first, info.numVertices, vvd.positions, irisUv.array as Float32Array);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
      const make = (): THREE.SkinnedMesh => {
        const m = new THREE.SkinnedMesh(g, this.solid);
        m.bindMode = THREE.DetachedBindMode; m.bind(this.skeleton!, new THREE.Matrix4());
        m.frustumCulled = false; m.boundingSphere = g.boundingSphere;
        this.root.add(m);
        return m;
      };
      const wire = make();
      wire.material = this.wireOver; wire.renderOrder = 2;
      this.parts.push({ bodyPart, model: modelIndex, lod: lodIndex, material: info.material, mesh: make(), wire });
    }))));
  }

  /** Reproduit la projection plane de l'iris du moteur, regard droit devant. */
  private projectIris(eye: import('../core/mdl.ts').Eyeball, first: number, count: number, positions: Float32Array, out: Float32Array): void {
    const inverse = this.skeleton!.boneInverses[eye.bone];
    if (!inverse || !eye.irisScale) return;
    const toModel = inverse.clone().invert();
    const origin = new THREE.Vector3(...eye.origin).applyMatrix4(toModel);
    const up = new THREE.Vector3(...eye.up).transformDirection(toModel), forward = new THREE.Vector3(...eye.forward).transformDirection(toModel);
    const p = new THREE.Vector3();
    // Selon l'outil qui a créé le modèle, l'axe enregistré pointe vers l'avant ou vers l'arrière de l'œil.
    let side = 0;
    for (let v = first; v < first + count; v++) side += p.fromArray(positions, v * 3).sub(origin).dot(forward);
    if (side < 0) forward.negate();
    const right = new THREE.Vector3().crossVectors(forward, up).normalize();
    up.crossVectors(right, forward).normalize();
    for (let v = first; v < first + count; v++) {
      p.fromArray(positions, v * 3).sub(origin);
      // Seule la moitié avant du globe reçoit l'iris.
      const front = p.dot(forward) > 0;
      out[v * 2] = front ? p.dot(right) * eye.irisScale + 0.5 : -1;
      out[v * 2 + 1] = front ? -p.dot(up) * eye.irisScale + 0.5 : -1;
    }
  }

  /** Applique variantes, niveau de détail, habillage et mode d'affichage. */
  refresh(): void {
    const skins = this.model?.mdl.skins;
    for (const p of this.parts) {
      const lods = this.model!.vtx!.bodyParts[p.bodyPart]![p.model]!.length;
      const visible = (this.bodyGroups[p.bodyPart] ?? 0) === p.model && Math.min(this.lod, lods - 1) === p.lod;
      p.mesh.visible = visible; p.wire.visible = visible && this.mode === 'textures-fil';
      const material = skins?.[this.skin]?.[p.material] ?? p.material;
      const textured = this.built[material];
      p.mesh.material = this.mode === 'uni' ? this.solid : this.mode === 'filaire' ? this.wireOnly : this.mode === 'normales' ? this.normalColors : (textured ?? this.solid);
      p.mesh.renderOrder = !Array.isArray(p.mesh.material) && p.mesh.material.transparent ? 1 : 0;
    }
    this.surface = null;
    this.updateNormals();
    this.invalidate();
  }

  // ───────────── Pose ─────────────

  private updateBones(): void {
    const m = this.player!.evaluator.boneToModel;
    this.bones.forEach((b, i) => {
      const o = i * 12;
      b.matrixWorld.set(m[o]!, m[o + 1]!, m[o + 2]!, m[o + 3]!, m[o + 4]!, m[o + 5]!, m[o + 6]!, m[o + 7]!, m[o + 8]!, m[o + 9]!, m[o + 10]!, m[o + 11]!, 0, 0, 0, 1);
    });
  }

  /** À appeler quand la pose du lecteur a changé. */
  poseChanged(): void {
    if (!this.player) return;
    this.surface = null;
    this.updateBones();
    this.updateHelpers();
    this.onPose();
    this.invalidate();
  }

  /** Sommets et normales déformés par le squelette, pour la configuration visible. */
  private forEachVisibleVertex(visit: (x: number, y: number, z: number, nx: number, ny: number, nz: number, vertex: number) => void): void {
    const vvd = this.model?.vvd;
    if (!vvd || !this.player) return;
    const skin = this.skinMatrices(), P = this.positions, N = this.normals;
    const seen = new Uint8Array(vvd.count);
    for (const p of this.parts) {
      if (!p.mesh.visible) continue;
      for (const v of p.mesh.geometry.index!.array) {
        if (seen[v]) continue;
        seen[v] = 1;
        const r = [0, 0, 0, 0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const w = vvd.boneWeights[v * 4 + k]!;
          if (!w) continue;
          const o = vvd.boneIndices[v * 4 + k]! * 12;
          for (let a = 0; a < 3; a++) {
            const m0 = skin[o + a * 4]!, m1 = skin[o + a * 4 + 1]!, m2 = skin[o + a * 4 + 2]!;
            r[a]! += w * (m0 * P[v * 3]! + m1 * P[v * 3 + 1]! + m2 * P[v * 3 + 2]! + skin[o + a * 4 + 3]!);
            r[a + 3]! += w * (m0 * N[v * 3]! + m1 * N[v * 3 + 1]! + m2 * N[v * 3 + 2]!);
          }
        }
        visit(r[0]!, r[1]!, r[2]!, r[3]!, r[4]!, r[5]!, v);
      }
    }
  }

  private computeBounds(): THREE.Box3 {
    const box = new THREE.Box3(), p = new THREE.Vector3(), k = this.scale;
    this.forEachVisibleVertex((x, y, z) => box.expandByPoint(p.set(x * k, (this.mirror ? -y : y) * k, z * k)));
    if (box.isEmpty()) for (const b of this.bones) box.expandByPoint(p.setFromMatrixPosition(b.matrixWorld).multiply(this.root.scale));
    if (box.isEmpty()) box.set(new THREE.Vector3(-16, -16, -16), new THREE.Vector3(16, 16, 16));
    return box;
  }
  /** Dimensions (longueur X, largeur Y, hauteur Z) dans la pose courante. */
  dimensions(): [number, number, number] { const s = this.computeBounds().getSize(new THREE.Vector3()); return [s.x, s.y, s.z]; }

  // ───────────── Aides visuelles ─────────────

  private line(name: keyof Overlays | 'bone', count: number, color: number, onTop: boolean): THREE.LineSegments {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, vertexColors: true, depthTest: !onTop, transparent: true }));
    l.frustumCulled = false; l.renderOrder = onTop ? 10 : 3;
    this.helpers.add(l);
    this.lines[name] = l;
    return l;
  }

  private buildHelpers(): void {
    const { mdl, phy } = this.model!, size = Math.max(...this.bounds.getSize(new THREE.Vector3()).toArray(), 1);
    const step = size > 600 ? 64 : size > 60 ? 16 : size > 12 ? 4 : 1, cells = Math.min(60, Math.max(8, Math.ceil((size * 2.4) / step / 2) * 2));
    this.grid = new THREE.GridHelper(cells * step, cells, 0x777a72, 0x777a72);
    this.grid.rotation.x = Math.PI / 2; this.grid.position.z = this.bounds.min.z - size * 0.001;
    const gm = this.grid.material; gm.transparent = true; gm.opacity = 0.28; gm.depthWrite = false;
    this.axes = new THREE.AxesHelper(size * 0.4);
    this.scene.add(this.grid);
    this.helpers.add(this.axes);
    this.line('skeleton', mdl.bones.length * 2, 0xffb02e, true);
    this.line('bone', 6, 0xffffff, true);
    this.line('attachments', mdl.attachments.length * 6, 0xffffff, true);
    this.buildHitboxes();
    this.line('collision', (phy?.solids.reduce((n, s) => n + s.triangles.length / 9, 0) ?? 0) * 6, 0x46c8ff, false);
    mdl.bones.forEach((b) => { const el = document.createElement('span'); el.textContent = b.name; this.labelLayer.append(el); this.labels.push({ el, bone: b.index }); });
    this.updateHelpers();
  }

  private buildHitboxes(): void {
    const { mdl } = this.model!;
    const boxes = mdl.hitboxSets[0]?.boxes ?? [];
    const hit = this.line('hitboxes', boxes.length * 24, 0xffffff, true), hc = hit.geometry.getAttribute('color'), c = new THREE.Color();
    boxes.forEach((b, i) => { c.setHex(HITGROUP_COLORS[b.group] ?? 0xd8d8d0); for (let k = 0; k < 24; k++) hc.setXYZ(i * 24 + k, c.r, c.g, c.b); });
  }
  /** La liste des zones de touche a changé. */
  hitboxesChanged(): void {
    const old = this.lines.hitboxes;
    if (old) { this.helpers.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); }
    this.buildHitboxes(); this.updateHelpers();
  }

  updateHelpers(): void {
    if (!this.model || !this.player) return;
    const { mdl, phy } = this.model, pose = this.player.evaluator.boneToModel, o = this.overlays;
    const size = this.modelSize;
    const at = (bone: number, p: ArrayLike<number>, k: number, out: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): void => {
      const m = bone * 12, x = p[k]!, y = p[k + 1]!, z = p[k + 2]!;
      if (bone < 0) out.setXYZ(i, x, y, z);
      else out.setXYZ(i, pose[m]! * x + pose[m + 1]! * y + pose[m + 2]! * z + pose[m + 3]!, pose[m + 4]! * x + pose[m + 5]! * y + pose[m + 6]! * z + pose[m + 7]!, pose[m + 8]! * x + pose[m + 9]! * y + pose[m + 10]! * z + pose[m + 11]!);
    };
    const fill = (name: keyof Overlays | 'bone', visible: boolean, f: (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => void): void => {
      const l = this.lines[name];
      if (!l) return;
      l.visible = visible;
      if (visible) { const a = l.geometry.getAttribute('position'); f(a); a.needsUpdate = true; }
    };
    const zero = [0, 0, 0];
    fill('skeleton', o.skeleton, (a) => mdl.bones.forEach((b, i) => { at(i, zero, 0, a, i * 2); at(b.parent >= 0 ? b.parent : i, zero, 0, a, i * 2 + 1); }));
    const cross = (bone: number, m: ArrayLike<number>, len: number, a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): void => {
      for (let axis = 0; axis < 3; axis++) {
        at(bone, [m[3]!, m[7]!, m[11]!], 0, a, i + axis * 2);
        at(bone, [m[3]! + m[axis]! * len, m[7]! + m[4 + axis]! * len, m[11]! + m[8 + axis]! * len], 0, a, i + axis * 2 + 1);
      }
    };
    fill('bone', this.selectedBone >= 0, (a) => cross(this.selectedBone, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], size * 0.07, a, 0));
    fill('attachments', o.attachments, (a) => mdl.attachments.forEach((t, i) => cross(t.bone, t.local, size * 0.04, a, i * 6)));
    fill('hitboxes', o.hitboxes, (a) => mdl.hitboxSets[0]?.boxes.forEach((b, i) => {
      const corner = (k: number): number[] => [k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]];
      BOX_EDGES.forEach((k, e) => at(b.bone, corner(k), 0, a, i * 24 + e));
    }));
    fill('collision', o.collision && !!phy, (a) => {
      let i = 0;
      for (const s of phy!.solids) {
        // Un volume unique est exprimé dans le repère du modèle ; ceux d'un ragdoll suivent leur os.
        const bone = phy!.solids.length > 1 ? mdl.bones.findIndex((b) => b.name.toLowerCase() === s.name.toLowerCase()) : -1;
        for (let t = 0; t < s.triangles.length; t += 9) for (const [p, q] of [[0, 3], [3, 6], [6, 0]] as const) { at(bone, s.triangles, t + p, a, i++); at(bone, s.triangles, t + q, a, i++); }
      }
    });
    for (const [name, axisColors] of [['bone', 1], ['attachments', mdl.attachments.length]] as const) {
      const c = this.lines[name]?.geometry.getAttribute('color');
      if (c) { for (let i = 0; i < axisColors * 6; i++) { const axis = (i >> 1) % 3; c.setXYZ(i, axis === 0 ? 1 : 0.2, axis === 1 ? 1 : 0.3, axis === 2 ? 1 : 0.2); } c.needsUpdate = true; }
    }
    if (this.grid) this.grid.visible = o.grid;
    if (this.axes) this.axes.visible = o.axes;
    this.updateAnchor();
    this.updateNormals();
    this.invalidate();
  }

  private updateNormals(): void {
    const old = this.lines.normals;
    if (!this.overlays.normals) { if (old) old.visible = false; return; }
    const len = this.modelSize * 0.015, data: number[] = [];
    this.forEachVisibleVertex((x, y, z, nx, ny, nz) => data.push(x, y, z, x + nx * len, y + ny * len, z + nz * len));
    let l = old;
    if (!l || l.geometry.getAttribute('position').count !== data.length / 3) {
      if (l) { this.helpers.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); }
      l = this.line('normals', data.length / 3, 0x7be0b0, false);
    }
    const a = l.geometry.getAttribute('position') as THREE.BufferAttribute;
    (a.array as Float32Array).set(data); a.needsUpdate = true; l.visible = true;
  }

  private updateLabels(): void {
    const show = this.model !== null && (this.overlays.boneNames || this.selectedBone >= 0);
    this.labelLayer.hidden = !show;
    if (!show) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, p = new THREE.Vector3();
    for (const { el, bone } of this.labels) {
      const selected = bone === this.selectedBone;
      p.setFromMatrixPosition(this.bones[bone]!.matrixWorld).multiply(this.root.scale);
      p.project(this.camera);
      el.hidden = !(selected || this.overlays.boneNames) || Math.abs(p.z) > 1;
      if (el.hidden) continue;
      el.classList.toggle('selected', selected);
      el.style.transform = `translate(${((p.x + 1) / 2) * w + 6}px, ${((1 - p.y) / 2) * h - 8}px)`;
    }
  }

  // ───────────── Caméra ─────────────

  get orthographic(): boolean { return this.camera === this.ortho; }

  setProjection(orthographic: boolean): void {
    if (orthographic === this.orthographic) return;
    const target = this.controls.target.clone(), from = this.camera, to = orthographic ? this.ortho : this.perspective;
    const offset = from.position.clone().sub(target), dir = offset.clone().normalize(), tan = Math.tan(THREE.MathUtils.degToRad(this.perspective.fov / 2));
    if (orthographic) {
      const half = offset.length() * tan, aspect = this.perspective.aspect;
      this.ortho.top = half; this.ortho.bottom = -half; this.ortho.left = -half * aspect; this.ortho.right = half * aspect;
      this.ortho.zoom = 1; this.ortho.position.copy(from.position);
    } else this.perspective.position.copy(target).addScaledVector(dir, this.ortho.top / this.ortho.zoom / tan);
    this.controls.dispose();
    this.camera = to; this.gizmo.camera = to;
    to.updateProjectionMatrix();
    this.controls = this.createControls();
    this.controls.target.copy(target);
    this.controls.update();
    this.onViewChange(orthographic);
    this.invalidate();
  }

  setView(view: ViewName, animate = true): void {
    if (view === 'joueur') {
      // Les armes « v_ » sont modélisées autour de l'œil du joueur, placé à l'origine.
      this.setProjection(false);
      this.flight = null;
      this.perspective.fov = 54;
      this.fitProjection(this.perspective.aspect);
      this.perspective.position.set(0, 0, 0);
      const reach = Math.max(8, this.bounds.getCenter(new THREE.Vector3()).x);
      this.controls.target.set(reach, 0, 0);
      this.controls.update();
      this.setClip(reach);
      this.invalidate();
      return;
    }
    if (this.perspective.fov !== 40) { this.perspective.fov = 40; this.fitProjection(this.perspective.aspect); }
    this.setProjection(view !== 'perspective');
    this.frame(new THREE.Vector3(...VIEW_DIRECTIONS[view]).normalize(), animate);
  }

  /** Recentre le modèle sans changer l'angle de vue. */
  center(): void {
    this.bounds = this.computeBounds();
    const dir = this.camera.position.clone().sub(this.controls.target);
    this.frame(dir.lengthSq() ? dir.normalize() : new THREE.Vector3(1, 0, 0), true);
  }
  resetCamera(): void { this.bounds = this.computeBounds(); this.setView('perspective'); }

  private setClip(distance: number): void {
    const size = this.bounds.getSize(new THREE.Vector3()).length();
    this.perspective.near = Math.max(0.05, Math.min(distance, size) / 500); this.perspective.far = Math.max(2000, (distance + size) * 40);
    this.perspective.updateProjectionMatrix();
    this.controls.minDistance = size * 0.01; this.controls.maxDistance = size * 25 + 100;
  }

  private frame(dir: THREE.Vector3, animate: boolean): void {
    const center = this.bounds.getCenter(new THREE.Vector3()), size = this.bounds.getSize(new THREE.Vector3());
    // Étendue projetée sur les axes de l'écran, pour remplir la vue quel que soit l'angle.
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), dir);
    if (right.lengthSq() < 1e-6) right.set(0, 1, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const extent = (a: THREE.Vector3): number => (Math.abs(a.x) * size.x + Math.abs(a.y) * size.y + Math.abs(a.z) * size.z) / 2;
    const h = this.canvas.clientHeight || 1, usable = Math.max(0.4, 1 - (this.insets.top + this.insets.bottom) / h);
    const half = Math.max(extent(up) / usable, extent(right) / this.perspective.aspect, 0.5) * 1.1;
    const distance = half / Math.tan(THREE.MathUtils.degToRad(this.perspective.fov / 2)) + extent(dir);
    if (this.orthographic) { this.ortho.top = half; this.ortho.bottom = -half; this.ortho.zoom = 1; this.fitProjection(this.perspective.aspect); }
    this.setClip(distance);
    const to = center.clone().addScaledVector(dir, distance);
    if (animate) this.flight = { from: this.camera.position.clone(), to, tFrom: this.controls.target.clone(), tTo: center, start: performance.now() };
    else { this.flight = null; this.camera.position.copy(to); this.controls.target.copy(center); this.controls.update(); }
    this.invalidate();
  }

  // ───────────── Rendu ─────────────

  private applyLighting(): void {
    const l = this.lighting, target = this.controls.target;
    this.hemisphere.intensity = l.ambient; this.key.intensity = l.key; this.key.color.set(l.color);
    const az = THREE.MathUtils.degToRad(l.azimuth), el = THREE.MathUtils.degToRad(l.elevation);
    let base = 0;
    if (l.followCamera) { const d = this.camera.position.clone().sub(target); base = Math.atan2(d.y, d.x); }
    const dir = new THREE.Vector3(Math.cos(base + az) * Math.cos(el), Math.sin(base + az) * Math.cos(el), Math.sin(el));
    this.key.target.position.copy(target); this.key.position.copy(target).add(dir);
    this.rim.intensity = l.key * 0.25;
    this.rim.target.position.copy(target); this.rim.position.copy(target).add(dir.set(-dir.x, -dir.y, dir.z * 0.4));
  }

  private readonly loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.flight) {
      const f = this.flight, t = Math.min(1, (now - f.start) / 260), k = 1 - (1 - t) ** 3;
      // Trajectoire sphérique autour de la cible, pour ne jamais traverser le modèle.
      this.controls.target.lerpVectors(f.tFrom, f.tTo, k);
      const a = f.from.clone().sub(f.tFrom), b = f.to.clone().sub(f.tTo), len = a.length() * (1 - k) + b.length() * k;
      const dir = a.normalize().lerp(b.clone().normalize(), k);
      if (dir.lengthSq() < 1e-4) dir.copy(b).normalize();
      this.camera.position.copy(this.controls.target).addScaledVector(dir.normalize(), len);
      if (t >= 1) { this.camera.position.copy(f.to); this.flight = null; }
      this.dirty = true;
    }
    this.controls.autoRotate = this.autoRotate; this.controls.autoRotateSpeed = 3;
    this.controls.update(dt);
    if (this.player?.tick(dt)) { this.poseChanged(); this.onFrame(); }
    if (!this.dirty) return;
    this.dirty = false;
    this.render();
    this.updateLabels(); this.updateDots();
  };

  private render(): void { this.applyLighting(); this.renderer.render(this.scene, this.camera); }

  /** Capture PNG à la résolution demandée ; fond transparent si `background` est nul. */
  async capture(width: number, height: number, background: Background | null): Promise<Uint8Array> {
    const ratio = this.renderer.getPixelRatio(), aspect = this.perspective.aspect;
    this.renderer.setPixelRatio(1); this.renderer.setSize(width, height, false); this.fitProjection(width / height, false);
    const glow = this.selected?.mesh.visible ?? false;
    if (this.selected) this.selected.mesh.visible = false;
    const ring = this.brush.visible, handles = this.gizmo.getHelper(), shown = handles.visible; this.brush.visible = false; handles.visible = false;
    this.render();
    const out = new OffscreenCanvas(width, height), ctx = out.getContext('2d')!;
    if (background) {
      const g = ctx.createLinearGradient(0, 0, 0, height);
      g.addColorStop(0, background.top); g.addColorStop(1, background.kind === 'uni' ? background.top : background.bottom);
      ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(this.canvas, 0, 0);
    if (this.selected) this.selected.mesh.visible = glow;
    this.brush.visible = ring; handles.visible = shown; this.renderer.setPixelRatio(ratio); this.fitProjection(aspect); this.resize();
    return new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer());
  }
}

/** Applique une matrice 3 × 4 rigide à un objet. */
function setTransform(o: THREE.Object3D, m: readonly number[]): void {
  new THREE.Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!, m[8]!, m[9]!, m[10]!, m[11]!, 0, 0, 0, 1).decompose(o.position, o.quaternion, new THREE.Vector3());
}

const BOX_EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
