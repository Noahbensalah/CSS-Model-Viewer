/** Sculpture des sommets existants. Les sommets superposés (coutures) bougent ensemble : la surface ne se déchire pas. */
import type { LoadedModel } from '../core/model.ts';

export type Brush = 'tirer' | 'creuser' | 'gonfler' | 'lisser' | 'deplacer';
type V3 = [number, number, number];

export class SculptMesh {
  readonly positions: Float32Array; readonly normals: Float32Array;
  private readonly group: Int32Array; private readonly groupCount: number;
  private readonly triangles: Uint32Array;
  private readonly baseSmooth: Float32Array; private readonly baseNormals: Float32Array;
  private readonly neighbours: Set<number>[];
  /** Voisin servant à mesurer la rotation de la surface en chaque point, et sa direction d'origine. */
  private readonly guide: Int32Array; private readonly baseGuide: Float32Array; private readonly first: Int32Array;

  constructor(private readonly model: LoadedModel) {
    const vvd = model.vvd!;
    this.positions = vvd.positions.slice(); this.normals = vvd.normals.slice(); this.baseNormals = vvd.normals;
    this.group = new Int32Array(vvd.count);
    const map = new Map<string, number>(), tris: number[] = [], owner = new Int32Array(vvd.count).fill(-1);
    let id = 0;
    model.mdl.bodyParts.forEach((b, p) => b.models.forEach((m, k) => {
      owner.fill(id++, m.vertexStart, m.vertexStart + m.numVertices);
      model.vtx!.bodyParts[p]?.[k]?.forEach((l) => l.meshes.forEach((idx, h) => { const o = m.vertexStart + (m.meshes[h]?.vertexOffset ?? 0); for (let i = 0; i < idx.length; i += 3) tris.push(o + idx[i]!, o + idx[i + 2]!, o + idx[i + 1]!); }));
    }));
    const P = this.positions;
    for (let v = 0; v < vvd.count; v++) {
      const key = `${owner[v]}|${P[v * 3]!.toFixed(4)}|${P[v * 3 + 1]!.toFixed(4)}|${P[v * 3 + 2]!.toFixed(4)}`;
      let g = map.get(key);
      if (g === undefined) map.set(key, (g = map.size));
      this.group[v] = g;
    }
    this.groupCount = map.size;
    this.triangles = Uint32Array.from(tris);
    this.neighbours = Array.from({ length: map.size }, () => new Set<number>());
    for (let i = 0; i < tris.length; i += 3) for (let e = 0; e < 3; e++) { const a = this.group[tris[i + e]!]!, b = this.group[tris[i + ((e + 1) % 3)]!]!; if (a !== b) { this.neighbours[a]!.add(b); this.neighbours[b]!.add(a); } }
    this.baseSmooth = this.smoothNormals();
    this.first = new Int32Array(map.size).fill(-1);
    this.group.forEach((g, v) => { if (this.first[g]! < 0) this.first[g] = v; });
    this.guide = new Int32Array(map.size).fill(-1);
    for (let g = 0; g < map.size; g++) {
      let best = 0;
      for (const n of this.neighbours[g]!) { const l = this.edge(g, n, this.baseSmooth, null); if (l > best) { best = l; this.guide[g] = n; } }
    }
    this.baseGuide = this.guides(this.baseSmooth);
  }

  /** Arête g → n projetée sur le plan de la surface ; renvoie sa longueur et écrit sa direction. */
  private edge(g: number, n: number, normals: Float32Array, out: Float32Array | null): number {
    const P = this.positions, a = this.first[g]! * 3, b = this.first[n]! * 3, o = g * 3, d = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!] as const;
    const k = d[0] * normals[o]! + d[1] * normals[o + 1]! + d[2] * normals[o + 2]!, x = d[0] - k * normals[o]!, y = d[1] - k * normals[o + 1]!, z = d[2] - k * normals[o + 2]!, l = Math.hypot(x, y, z);
    if (out && l > 1e-9) { out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l; }
    return l;
  }
  private guides(normals: Float32Array): Float32Array { const out = new Float32Array(this.groupCount * 3); this.guide.forEach((n, g) => { if (n >= 0) this.edge(g, n, normals, out); }); return out; }

  // ───────────── Pièces ─────────────

  private pieceOf: Int32Array | null = null;
  /** Numéro de la pièce (surface d'un seul tenant) à laquelle appartient chaque groupe de sommets. */
  private pieces(): Int32Array {
    if (this.pieceOf) return this.pieceOf;
    const { mdl, vtx } = this.model, piece = new Int32Array(this.groupCount).fill(-1), P = this.positions, links = new Map<number, number[]>();
    const link = (a: number, b: number): void => { const l = links.get(a); if (l) l.push(b); else links.set(a, [b]); };
    let id = 0;
    mdl.bodyParts.forEach((b, p) => b.models.forEach((m, k) => {
      const seeds = new Set<number>();
      vtx!.bodyParts[p]?.[k]?.[0]?.meshes.forEach((idx, h) => { const o = m.vertexStart + (m.meshes[h]?.vertexOffset ?? 0); for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const x = this.group[o + idx[i + e]!]!, y = this.group[o + idx[i + ((e + 1) % 3)]!]!; seeds.add(x); link(x, y); link(y, x); } });
      for (const s of seeds) {
        if (piece[s]! >= 0) continue;
        const stack = [s]; piece[s] = id;
        while (stack.length) for (const n of links.get(stack.pop()!) ?? []) if (piece[n]! < 0) { piece[n] = id; stack.push(n); }
        id++;
      }
      // Les niveaux de détail simplifiés ont leurs propres sommets : ils suivent la pièce la plus proche.
      const known = [...seeds];
      for (let v = m.vertexStart; v < m.vertexStart + m.numVertices; v++) {
        const g = this.group[v]!;
        if (piece[g]! >= 0 || !known.length) continue;
        let best = Infinity;
        for (const n of known) { const o = this.first[n]! * 3, d = (P[o]! - P[v * 3]!) ** 2 + (P[o + 1]! - P[v * 3 + 1]!) ** 2 + (P[o + 2]! - P[v * 3 + 2]!) ** 2; if (d < best) { best = d; piece[g] = piece[n]!; } }
      }
    }));
    return (this.pieceOf = piece);
  }
  pieceAt(vertex: number): number { return this.pieces()[this.group[vertex]!]!; }
  pieceVertices(selected: ReadonlySet<number>): Set<number> { const piece = this.pieces(), out = new Set<number>(); this.group.forEach((g, v) => { if (selected.has(piece[g]!)) out.add(v); }); return out; }

  /** Applique une transformation (3 × 4, dans l'espace affiché) à des pièces, à partir des positions `start`. */
  transform(selected: ReadonlySet<number>, t: ArrayLike<number>, start: Float32Array, skin: Float64Array): void {
    const piece = this.pieces(), moved = new Map<number, V3>(), P = this.positions;
    this.group.forEach((g, v) => {
      if (!selected.has(piece[g]!)) return;
      let to = moved.get(g);
      if (!to) {
        const m = this.blend(v, skin), at = (a: ArrayLike<number>, x: number, y: number, z: number): V3 => [a[0]! * x + a[1]! * y + a[2]! * z + a[3]!, a[4]! * x + a[5]! * y + a[6]! * z + a[7]!, a[8]! * x + a[9]! * y + a[10]! * z + a[11]!];
        const shown = at(m, start[v * 3]!, start[v * 3 + 1]!, start[v * 3 + 2]!), goal = at(t, ...shown);
        // Le mélange de plusieurs os n'est pas une simple rotation : inversion complète.
        const [x, y, z] = [goal[0] - m[3]!, goal[1] - m[7]!, goal[2] - m[11]!], [a, b, c, , d, e, f, , i, j, k] = m as [number, number, number, number, number, number, number, number, number, number, number, number];
        const A = e * k - f * j, B = f * i - d * k, C = d * j - e * i, det = a * A + b * B + c * C;
        to = Math.abs(det) < 1e-9 ? [start[v * 3]!, start[v * 3 + 1]!, start[v * 3 + 2]!] : [(A * x + (c * j - b * k) * y + (b * f - c * e) * z) / det, (B * x + (a * k - c * i) * y + (c * d - a * f) * z) / det, (C * x + (b * i - a * j) * y + (a * e - b * d) * z) / det];
        moved.set(g, to);
      }
      P.set(to, v * 3);
    });
    this.updateNormals();
  }
  /** Retire des pièces en réduisant leurs triangles à un point. */
  collapse(selected: ReadonlySet<number>): void {
    const piece = this.pieces(), centers = new Map<number, V3>(), P = this.positions;
    this.group.forEach((g, v) => { const p = piece[g]!; if (!selected.has(p)) return; let c = centers.get(p); if (!c) centers.set(p, (c = [P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!])); P.set(c, v * 3); });
    this.updateNormals();
  }
  private blend(v: number, skin: Float64Array): number[] {
    const vvd = this.model.vvd!, m = new Array<number>(12).fill(0);
    for (let k = 0; k < 3; k++) { const w = vvd.boneWeights[v * 4 + k]!; if (w) { const o = vvd.boneIndices[v * 4 + k]! * 12; for (let i = 0; i < 12; i++) m[i]! += skin[o + i]! * w; } }
    return m;
  }

  load(positions: Float32Array): void { this.positions.set(positions); this.updateNormals(); }

  private smoothNormals(): Float32Array {
    const n = new Float32Array(this.groupCount * 3), P = this.positions, T = this.triangles;
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i]! * 3, b = T[i + 1]! * 3, c = T[i + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) { const g = this.group[T[i + k]!]! * 3; n[g]! += x; n[g + 1]! += y; n[g + 2]! += z; }
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!); if (l > 1e-12) for (let k = 0; k < 3; k++) n[i + k]! /= l; }
    return n;
  }

  /** Fait tourner chaque normale d'origine comme la surface a tourné : les arêtes vives sont conservées. */
  private updateNormals(): void {
    const now = this.smoothNormals(), guide = this.guides(now), G = this.baseGuide;
    for (let v = 0; v < this.group.length; v++) {
      const g = this.group[v]! * 3, o = v * 3;
      const [ax, ay, az] = [this.baseSmooth[g]!, this.baseSmooth[g + 1]!, this.baseSmooth[g + 2]!], [bx, by, bz] = [now[g]!, now[g + 1]!, now[g + 2]!];
      const d = ax * bx + ay * by + az * bz, x = this.baseNormals[o]!, y = this.baseNormals[o + 1]!, z = this.baseNormals[o + 2]!;
      const [ex, ey, ez] = [G[g]!, G[g + 1]!, G[g + 2]!], [fx, fy, fz] = [guide[g]!, guide[g + 1]!, guide[g + 2]!], same = d > 0.999999 && ex * fx + ey * fy + ez * fz > 0.999999;
      if (!same && (ex || ey || ez) && (fx || fy || fz) && (ax || ay || az) && (bx || by || bz)) {
        // Repère complet (normale, arête, perpendiculaire) avant et après : exact pour une pièce tournée.
        const n = ax * x + ay * y + az * z, e = ex * x + ey * y + ez * z, c = (ay * ez - az * ey) * x + (az * ex - ax * ez) * y + (ax * ey - ay * ex) * z;
        this.normals.set([bx * n + fx * e + (by * fz - bz * fy) * c, by * n + fy * e + (bz * fx - bx * fz) * c, bz * n + fz * e + (bx * fy - by * fx) * c], o);
        continue;
      }
      if (d > 0.999999 || d < -0.99 || !(ax || ay || az) || !(bx || by || bz)) { this.normals.set([x, y, z], o); continue; }
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, k = (cx * x + cy * y + cz * z) / (1 + d);
      this.normals.set([x * d + (cy * z - cz * y) + cx * k, y * d + (cz * x - cx * z) + cy * k, z * d + (cx * y - cy * x) + cz * k], o);
    }
  }

  /**
   * Applique un coup de pinceau. `skin` : matrices 3x4 (pose → modèle affiché) par os ; `active` : plages de sommets visibles.
   * `direction` est exprimée dans l'espace affiché.
   */
  stroke(brush: Brush, center: V3, direction: V3, radius: number, amount: number, skin: Float64Array, active: [number, number][], selection: Map<number, number> | null): Map<number, number> {
    const P = this.positions, weights = selection ?? new Map<number, number>(), rep = new Map<number, number>();
    const matrix = (v: number): number[] => this.blend(v, skin);
    for (const [from, to] of active) for (let v = from; v < to; v++) {
      const g = this.group[v]!;
      if (rep.has(g)) continue;
      if (selection && !selection.has(g)) continue;
      const m = matrix(v), x = P[v * 3]!, y = P[v * 3 + 1]!, z = P[v * 3 + 2]!;
      if (!selection) {
        const d = Math.hypot(m[0]! * x + m[1]! * y + m[2]! * z + m[3]! - center[0], m[4]! * x + m[5]! * y + m[6]! * z + m[7]! - center[1], m[8]! * x + m[9]! * y + m[10]! * z + m[11]! - center[2]) / radius;
        if (d >= 1) { rep.set(g, -1); continue; }
        weights.set(g, (1 - d * d) ** 2);
      }
      rep.set(g, v);
    }
    const smooth = brush === 'gonfler' ? this.smoothNormals() : null, moves = new Map<number, V3>();
    const at = new Map<number, number>();
    if (brush === 'lisser') this.group.forEach((g, v) => { if (!at.has(g)) at.set(g, v); });
    for (const [g, w] of weights) {
      const v = rep.get(g);
      if (v === undefined || v < 0) continue;
      if (brush === 'lisser') {
        const near = this.neighbours[g]!;
        if (!near.size) continue;
        const avg: V3 = [0, 0, 0];
        for (const n of near) for (let k = 0; k < 3; k++) avg[k]! += P[at.get(n)! * 3 + k]! / near.size;
        moves.set(g, [0, 1, 2].map((k) => (avg[k]! - P[v * 3 + k]!) * w * Math.min(1, amount)) as V3);
      } else if (smooth) moves.set(g, [0, 1, 2].map((k) => smooth[g * 3 + k]! * w * amount) as V3);
      else { const m = matrix(v); moves.set(g, [0, 1, 2].map((k) => (m[k]! * direction[0] + m[4 + k]! * direction[1] + m[8 + k]! * direction[2]) * w * amount) as V3); }
    }
    this.group.forEach((g, v) => { const d = moves.get(g); if (d) for (let k = 0; k < 3; k++) P[v * 3 + k]! += d[k]!; });
    this.updateNormals();
    return weights;
  }
}
