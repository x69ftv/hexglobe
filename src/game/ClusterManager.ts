import { getHexNeighbors } from './hexGrid';
import type { LandData } from './types';

const MAX_ASPECT = 2.25;

/**
 * Tracks connected same-country tile clusters across ~250k tiles using O(1) spatial hash BFS.
 * Writes normalized cluster UV transforms `[offsetX, offsetY, scaleX, scaleY]` into a DataTexture.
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
    private readonly tileRadius = land.avgHexRadius,
  ) {
    this.visitedMark = new Uint32Array(land.tileCount);
  }

  rebuildAll(countryIdOfTile: (i: number) => number, outClusterData: Float32Array): void {
    const n = this.land.tileCount;
    outClusterData.fill(0);
    const mark = this.nextStamp();
    for (let i = 0; i < n; i++) {
      if (this.visitedMark[i] === mark) continue;
      const cid = countryIdOfTile(i);
      if (cid === 0) { this.visitedMark[i] = mark; continue; }
      this.bfsAndWrite(i, cid, mark, countryIdOfTile, outClusterData);
    }
  }

  updateTile(
    tileIndex: number,
    prevCountryId: number,
    nextCountryId: number,
    countryIdOfTile: (i: number) => number,
    outClusterData: Float32Array,
  ): boolean {
    if (prevCountryId === nextCountryId) return false;

    if (nextCountryId > 0) {
      const mark = this.nextStamp();
      this.bfsAndWrite(tileIndex, nextCountryId, mark, countryIdOfTile, outClusterData);
    } else {
      const o = tileIndex * 4;
      outClusterData[o] = 0; outClusterData[o + 1] = 0; outClusterData[o + 2] = 0; outClusterData[o + 3] = 0;
    }

    if (prevCountryId > 0) {
      const mark = this.nextStamp();
      for (const nb of getHexNeighbors(this.land, tileIndex)) {
        if (this.visitedMark[nb] === mark) continue;
        if (countryIdOfTile(nb) === prevCountryId) {
          this.bfsAndWrite(nb, prevCountryId, mark, countryIdOfTile, outClusterData);
        }
      }
    }
    return true;
  }

  private nextStamp(): number {
    this.stamp++;
    if (this.stamp >= 0xfffffff0) { this.visitedMark.fill(0); this.stamp = 1; }
    return this.stamp;
  }

  private bfsAndWrite(
    start: number,
    cid: number,
    mark: number,
    countryIdOfTile: (i: number) => number,
    out: Float32Array,
  ): void {
    const queue = this.queue;
    const comp = this.component;
    queue.length = 0; comp.length = 0;

    this.visitedMark[start] = mark;
    queue.push(start);
    while (queue.length > 0 && comp.length < 2500) {
      const cur = queue.pop()!;
      comp.push(cur);
      const neighbors = getHexNeighbors(this.land, cur);
      for (let k = 0; k < neighbors.length; k++) {
        const nb = neighbors[k];
        if (this.visitedMark[nb] === mark) continue;
        if (countryIdOfTile(nb) === cid) {
          this.visitedMark[nb] = mark;
          queue.push(nb);
        }
      }
    }

    if (comp.length < 2) {
      const o = start * 4;
      out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0;
      return;
    }

    const c = this.centers;
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < comp.length; k++) {
      const idx = comp[k] * 3;
      mx += c[idx]; my += c[idx + 1]; mz += c[idx + 2];
    }
    let mLen = Math.hypot(mx, my, mz);
    if (mLen < 1e-6) {
      const idx = comp[0] * 3;
      mx = c[idx]; my = c[idx + 1]; mz = c[idx + 2];
      mLen = Math.hypot(mx, my, mz) || 1;
    }
    mx /= mLen; my /= mLen; mz /= mLen;

    const ux = Math.abs(my) > 0.99 ? 1 : 0;
    const uy = Math.abs(my) > 0.99 ? 0 : 1;
    let ex = uy * mz, ey = -ux * mz, ez = ux * my - uy * mx;
    const eLen = Math.hypot(ex, ey, ez) || 1;
    ex /= eLen; ey /= eLen; ez /= eLen;
    const nx = my * ez - mz * ey, ny = mz * ex - mx * ez, nz = mx * ey - my * ex;

    const px = this.projX, py = this.projY;
    px.length = comp.length; py.length = comp.length;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let k = 0; k < comp.length; k++) {
      const idx = comp[k] * 3;
      const cx = c[idx], cy = c[idx + 1], cz = c[idx + 2];
      const dotM = Math.max(-1, Math.min(1, cx * mx + cy * my + cz * mz));
      const ang = Math.acos(dotM);
      const tx = cx - mx * dotM, ty = cy - my * dotM, tz = cz - mz * dotM;
      const tLen = Math.hypot(tx, ty, tz);
      const s = tLen > 1e-6 ? ang / tLen : 0;
      const u = (tx * ex + ty * ey + tz * ez) * s;
      const v = (tx * nx + ty * ny + tz * nz) * s;
      px[k] = u; py[k] = v;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }

    const r = this.tileRadius;
    minU -= r; maxU += r; minV -= r; maxV += r;
    let spanU = Math.max(maxU - minU, 2 * r);
    let spanV = Math.max(maxV - minV, 2 * r);
    const midU = (minU + maxU) * 0.5, midV = (minV + maxV) * 0.5;
    const idealAspect = 4 / 3;
    if (spanU > spanV * idealAspect * MAX_ASPECT) {
      spanV = spanU / (idealAspect * MAX_ASPECT);
      minV = midV - spanV * 0.5;
    } else if (spanV > (spanU / idealAspect) * MAX_ASPECT) {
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
