import type { LandData } from './types';

const GRID_COLS = 360;
const GRID_ROWS = 180;
const D2R = Math.PI / 180;

/** Builds an O(1) 360x180 spatial linked-list hash over all ~250k tiles (~12ms startup). */
export function buildTileSpatialHash(lats: Float32Array, lngs: Float32Array): { gridHeads: Int32Array; gridNext: Int32Array } {
  const n = lats.length;
  const gridHeads = new Int32Array(GRID_COLS * GRID_ROWS).fill(-1);
  const gridNext = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(lngs[i] + 180)));
    const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(lats[i] + 90)));
    const b = row * GRID_COLS + col;
    gridNext[i] = gridHeads[b];
    gridHeads[b] = i;
  }
  return { gridHeads, gridNext };
}

/** O(1) exact nearest land-tile picker on the unit sphere (returns -1 over open ocean). */
export function pickTileAt(land: LandData, lat: number, lng: number): number {
  const la = lat * D2R, ln = lng * D2R, c = Math.cos(la);
  const qx = c * Math.cos(ln), qy = Math.sin(la), qz = -c * Math.sin(ln);
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(lat + 90)));
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(lng + 180)));
  const maxD2 = (land.avgHexRadius * 1.38) ** 2;
  const spanCol = Math.abs(lat) > 72 ? 6 : 2;
  const { gridHeads, gridNext, centers } = land;

  let bestIdx = -1;
  let bestD2 = maxD2;

  for (let dr = -1; dr <= 1; dr++) {
    const rr = row + dr;
    if (rr < 0 || rr >= GRID_ROWS) continue;
    for (let dc = -spanCol; dc <= spanCol; dc++) {
      const cc = (col + dc + GRID_COLS) % GRID_COLS;
      let i = gridHeads[rr * GRID_COLS + cc];
      while (i !== -1) {
        const o = i * 3;
        const dx = centers[o] - qx, dy = centers[o + 1] - qy, dz = centers[o + 2] - qz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
        i = gridNext[i];
      }
    }
  }
  return bestIdx;
}

/** Returns immediate ~6 neighboring land tile indices in O(1) using the spatial hash. */
export function getHexNeighbors(land: LandData, tileIdx: number): number[] {
  const { lats, lngs, centers, gridHeads, gridNext, avgSpacing } = land;
  const lat = lats[tileIdx], lng = lngs[tileIdx];
  const o0 = tileIdx * 3;
  const xi = centers[o0], yi = centers[o0 + 1], zi = centers[o0 + 2];
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(lat + 90)));
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(lng + 180)));
  const maxD2 = (avgSpacing * 1.5) ** 2;
  const spanCol = Math.abs(lat) > 72 ? 6 : 2;
  const out: number[] = [];

  for (let dr = -1; dr <= 1; dr++) {
    const rr = row + dr;
    if (rr < 0 || rr >= GRID_ROWS) continue;
    for (let dc = -spanCol; dc <= spanCol; dc++) {
      const cc = (col + dc + GRID_COLS) % GRID_COLS;
      let j = gridHeads[rr * GRID_COLS + cc];
      while (j !== -1) {
        if (j !== tileIdx) {
          const oj = j * 3;
          const dx = centers[oj] - xi, dy = centers[oj + 1] - yi, dz = centers[oj + 2] - zi;
          if (dx * dx + dy * dy + dz * dz <= maxD2) out.push(j);
        }
        j = gridNext[j];
      }
    }
  }
  return out;
}

/** BFS disk of connected land tiles up to `radius` steps (replaces `h3.gridDisk`). */
export function getHexDisk(land: LandData, centerIdx: number, radius: number): number[] {
  const visited = new Set<number>([centerIdx]);
  const result: number[] = [centerIdx];
  let frontier: number[] = [centerIdx];
  for (let r = 0; r < radius && frontier.length; r++) {
    const nextFrontier: number[] = [];
    for (let k = 0; k < frontier.length; k++) {
      const nbs = getHexNeighbors(land, frontier[k]);
      for (let i = 0; i < nbs.length; i++) {
        const nb = nbs[i];
        if (!visited.has(nb)) {
          visited.add(nb);
          result.push(nb);
          nextFrontier.push(nb);
        }
      }
    }
    frontier = nextFrontier;
  }
  return result;
}
