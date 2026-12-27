/** Second modèle (chapeau, masque…) affiché sur le modèle principal, figé dans sa pose normale. */
import * as THREE from 'three';
import { PoseEvaluator } from '../animation/pose.ts';
import { buildVirtualModel } from '../animation/virtualModel.ts';
import { concat } from '../core/math.ts';
import type { LoadedModel } from '../core/model.ts';
import type { MaterialEntry } from '../textures/materials.ts';
import { MaterialBuilder } from './materialBuilder.ts';

export class Accessory {
  readonly object = new THREE.Group();
  readonly triangles: number;
  private readonly builders: MaterialBuilder[] = [];
  private readonly looks: { material: THREE.Material; opacity: number; transparent: boolean; depthWrite: boolean }[] = [];

  constructor(readonly name: string, model: LoadedModel, entries: MaterialEntry[]) {
    const { mdl, vvd, vtx } = model;
    let triangles = 0;
    if (vvd && vtx) {
      const virtual = buildVirtualModel(model.animSources), pose = new PoseEvaluator(virtual), skin = new Float64Array(mdl.bones.length * 12);
      pose.evaluate(virtual.sequences[0] ?? null, 0, 0);
      mdl.bones.forEach((b, i) => concat(pose.boneToModel, i * 12, b.poseToBone, 0, skin, i * 12));
      const position = new Float32Array(vvd.count * 3), normal = new Float32Array(vvd.count * 3);
      for (let v = 0; v < vvd.count; v++) for (let k = 0; k < 3; k++) {
        const w = vvd.boneWeights[v * 4 + k]!, o = vvd.boneIndices[v * 4 + k]! * 12;
        if (w) for (let a = 0; a < 3; a++) {
          const r = o + a * 4;
          position[v * 3 + a]! += w * (skin[r]! * vvd.positions[v * 3]! + skin[r + 1]! * vvd.positions[v * 3 + 1]! + skin[r + 2]! * vvd.positions[v * 3 + 2]! + skin[r + 3]!);
          normal[v * 3 + a]! += w * (skin[r]! * vvd.normals[v * 3]! + skin[r + 1]! * vvd.normals[v * 3 + 1]! + skin[r + 2]! * vvd.normals[v * 3 + 2]!);
        }
      }
      const shared = { position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3), uv: new THREE.BufferAttribute(vvd.uvs, 2), irisUv: new THREE.BufferAttribute(new Float32Array(vvd.count * 2).fill(-1), 2) };
      const materials = entries.map((e) => { const b = new MaterialBuilder(); this.builders.push(b); return b.build(e); });
      for (const material of materials) this.looks.push({ material, opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite });
      mdl.bodyParts.forEach((part, p) => vtx.bodyParts[p]?.[0]?.[0]?.meshes.forEach((source, k) => {
        const sub = part.models[0]!, info = sub.meshes[k];
        if (!info || !source.length) return;
        const first = sub.vertexStart + info.vertexOffset, index = new Uint32Array(source.length);
        for (let i = 0; i < source.length; i += 3) { index[i] = first + source[i]!; index[i + 1] = first + source[i + 2]!; index[i + 2] = first + source[i + 1]!; }
        triangles += index.length / 3;
        const g = new THREE.BufferGeometry();
        g.setIndex(new THREE.BufferAttribute(index, 1));
        for (const [key, attribute] of Object.entries(shared)) g.setAttribute(key, attribute);
        if (vvd.tangents) g.setAttribute('tangent', new THREE.BufferAttribute(vvd.tangents, 4));
        const mesh = new THREE.Mesh(g, materials[mdl.skins[0]?.[info.material] ?? info.material]);
        mesh.frustumCulled = false;
        this.object.add(mesh);
      }));
    }
    this.triangles = triangles;
  }
  setOpacity(k: number): void {
    for (const l of this.looks) {
      const transparent = l.transparent || k < 1;
      if (l.material.transparent !== transparent) l.material.needsUpdate = true;
      l.material.transparent = transparent; l.material.opacity = l.opacity * k; l.material.depthWrite = l.depthWrite && k > 0.3;
    }
  }
  dispose(): void {
    this.object.removeFromParent();
    this.object.traverse((o) => { if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose(); });
    for (const b of this.builders) b.dispose();
  }
}
