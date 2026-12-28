import { gridDisk } from 'h3-js';
import type { LandData } from './types';

/** Approximate angular radius (radians) of an H3 Resolution-4 hex on a unit sphere. */
const DEFAULT_TILE_RADIUS = 0.0072;
const MAX_ASPECT = 2.25;

/**
 * Tracks connected same-country tile clusters on the sphere using H3 gridDisk BFS.
 * For every cluster of 2+ connected tiles, computes its azimuthal-equidistant
 * tangent-plane bounding box and writes each tile's normalized UV transform
 * `[offsetX, offsetY, scaleX, scaleY]` into a DataTexture backing array so the
 * fragment shader can smoothly cross-fade individual flags into one continuous
 * territory flag when zooming out.
 *
 * Isolated (size 1) or unclaimed tiles get `(0, 0, 0, 0)` so they always render
 * their crisp per-tile flag.
 */
export class ClusterManager {
  private readonly visitedMark: Uint32Array;
  private stamp = 1;
  private readonly queue: number[] = [];
  private readonly component: number[] = [];
  private readonly projX: number[] = [];
  private readonly projY: number[] = [];

  constructor(
    private readonly land: LandData,
    private readonly centers: Float32Array,
    private readonly tileRadius = DEFAULT_TILE_RADIUS,
  ) {
    this.visitedMark = new Uint32Array(land.cells.length);
  }

  /** Rebuilds cluster UV transforms for the entire globe (on snapshot load). */
  rebuildAll(countryIdOfTile: (i: number) => number, outClusterData: Float32Array): void {
    const n = this.land.cells.length;
    outClusterData.fill(0);
    const mark = this.nextStamp();

    for (let i = 0; i < n; i++) {
      if (this.visitedMark[i] === mark) continue;
      const cid = countryIdOfTile(i);
      if (cid === 0) {
        this.visitedMark[i] = mark;
        continue;
      }
      this.bfsAndWrite(i, cid, mark, countryIdOfTile, outClusterData);
    }
  }

  /**
   * Incrementally updates affected clusters after a tile changes ownership from
   * `prevCountryId` to `nextCountryId`. Only touches the tile's own new cluster
   * and any neighboring fragments of the old owner.
   */
  updateTile(
    tileIndex: number,
    prevCountryId: number,
    nextCountryId: number,
    countryIdOfTile: (i: number) => number,
    outClusterData: Float32Array,
  ): boolean {
    if (prevCountryId === nextCountryId) return false;

    const { cells, index } = this.land;
    // Update the new owner's connected cluster containing `tileIndex`.
    if (nextCountryId > 0) {
      const mark = this.nextStamp();
      this.bfsAndWrite(tileIndex, nextCountryId, mark, countryIdOfTile, outClusterData);
    } else {
      const o = tileIndex * 4;
      outClusterData[o] = 0;
      outClusterData[o + 1] = 0;
      outClusterData[o + 2] = 0;
      outClusterData[o + 3] = 0;
    }

    // Recompute any adjacent fragments of the previous owner (handles splits cleanly).
    if (prevCountryId > 0) {
      const mark = this.nextStamp();
      for (const cell of gridDisk(cells[tileIndex], 1)) {
        const nb = index.get(cell);
        if (nb === undefined || nb === tileIndex || this.visitedMark[nb] === mark) continue;
        if (countryIdOfTile(nb) === prevCountryId) {
          this.bfsAndWrite(nb, prevCountryId, mark, countryIdOfTile, outClusterData);
        }
      }
    }
    return true;
  }

  private nextStamp(): number {
    this.stamp++;
    if (this.stamp >= 0xfffffff0) {
      this.visitedMark.fill(0);
      this.stamp = 1;
    }
    return this.stamp;
  }

  private bfsAndWrite(
    start: number,
    cid: number,
    mark: number,
    countryIdOfTile: (i: number) => number,
    out: Float32Array,
  ): void {
    const { cells, index } = this.land;
    const queue = this.queue;
    const comp = this.component;
    queue.length = 0;
    comp.length = 0;

    this.visitedMark[start] = mark;
    queue.push(start);

    while (queue.length > 0) {
      const cur = queue.pop()!;
      comp.push(cur);
      const neighbors = gridDisk(cells[cur], 1);
      for (let k = 0; k < neighbors.length; k++) {
        const nb = index.get(neighbors[k]);
        if (nb === undefined || this.visitedMark[nb] === mark) continue;
        if (countryIdOfTile(nb) === cid) {
          this.visitedMark[nb] = mark;
          queue.push(nb);
        }
      }
    }

    if (comp.length < 2) {
      const o = start * 4;
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
      return;
    }

    // Compute mean unit-sphere direction (tangent origin).
    const c = this.centers;
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < comp.length; k++) {
      const idx = comp[k] * 3;
      mx += c[idx];
      my += c[idx + 1];
      mz += c[idx + 2];
    }
    let mLen = Math.hypot(mx, my, mz);
    if (mLen < 1e-6) {
      const idx = comp[0] * 3;
      mx = c[idx];
      my = c[idx + 1];
      mz = c[idx + 2];
      mLen = Math.hypot(mx, my, mz) || 1;
    }
    mx /= mLen;
    my /= mLen;
    mz /= mLen;

    // Local East / North orthonormal tangent frame at M.
    // East = normalize(cross(up, M)), North = cross(M, East) -> right-handed on outside of sphere.
    const ux = Math.abs(my) > 0.99 ? 1 : 0;
    const uy = Math.abs(my) > 0.99 ? 0 : 1;
    const uz = 0;
    let ex = uy * mz - uz * my;
    let ey = uz * mx - ux * mz;
    let ez = ux * my - uy * mx;
    const eLen = Math.hypot(ex, ey, ez) || 1;
    ex /= eLen;
    ey /= eLen;
    ez /= eLen;

    const nx = my * ez - mz * ey;
    const ny = mz * ex - mx * ez;
    const nz = mx * ey - my * ex;

    // Azimuthal-equidistant tangent projection preserves distances and shape across large territories.
    const px = this.projX;
    const py = this.projY;
    px.length = comp.length;
    py.length = comp.length;

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let k = 0; k < comp.length; k++) {
      const idx = comp[k] * 3;
      const cx = c[idx], cy = c[idx + 1], cz = c[idx + 2];
      const dotM = Math.max(-1, Math.min(1, cx * mx + cy * my + cz * mz));
      const ang = Math.acos(dotM);
      const tx = cx - mx * dotM;
      const ty = cy - my * dotM;
      const tz = cz - mz * dotM;
      const tLen = Math.hypot(tx, ty, tz);
      const s = tLen > 1e-6 ? ang / tLen : 0;
      const u = (tx * ex + ty * ey + tz * ez) * s;
      const v = (tx * nx + ty * ny + tz * nz) * s;
      px[k] = u;
      py[k] = v;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    // Pad bounding box by one tile radius so the outermost tiles fit cleanly.
    const r = this.tileRadius;
    minU -= r;
    maxU += r;
    minV -= r;
    maxV += r;

    let spanU = Math.max(maxU - minU, 2 * r);
    let spanV = Math.max(maxV - minV, 2 * r);

    // Clamp extreme aspect ratios so thin coastal strips still display recognizable flags.
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const idealAspect = 4 / 3;
    const maxSpanU = spanV * idealAspect * MAX_ASPECT;
    const maxSpanV = (spanU / idealAspect) * MAX_ASPECT;
    if (spanU > maxSpanU) {
      spanV = spanU / (idealAspect * MAX_ASPECT);
      minV = midV - spanV * 0.5;
    } else if (spanV > maxSpanV) {
      spanU = (spanV * idealAspect) / MAX_ASPECT;
      minU = midU - spanU * 0.5;
    }

    const scaleX = (2 * r) / spanU;
    const scaleY = (2 * r * 0.75) / spanV;

    for (let k = 0; k < comp.length; k++) {
      const o = comp[k] * 4;
      out[o] = (px[k] - minU) / spanU;
      out[o + 1] = (py[k] - minV) / spanV;
      out[o + 2] = scaleX;
      out[o + 3] = scaleY;
    }
  }
}
