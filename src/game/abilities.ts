import { gridDisk } from 'h3-js';
import type { FactionId, LandData } from './types';

export type AbilityId = 'bomb' | 'fill' | 'shield' | 'spear' | 'overcharge';

export interface AbilityDef {
  id: AbilityId;
  name: string;
  shortDesc: string;
  cost: number;
  cooldownSec: number;
  targeted: boolean;
  /** Preview shader mode: 1 = Bomb, 2 = Shield, 3 = Spear. */
  previewMode: 0 | 1 | 2 | 3;
}

export const MAX_TILE_SHIELDS = 8;
export const MAX_PLAYER_SHIELDS = 80;
export const OVERCHARGE_DURATION_MS = 20_000;

export const ABILITIES: AbilityDef[] = [
  {
    id: 'bomb',
    name: 'Bomb',
    shortDesc: 'Deals 1 hit across a 20-tile blast (chips 1 shield or captures land).',
    cost: 220,
    cooldownSec: 15,
    targeted: true,
    previewMode: 1,
  },
  {
    id: 'fill',
    name: 'Fill',
    shortDesc: 'Instantly refills your clicks back to maximum capacity.',
    cost: 130,
    cooldownSec: 12,
    targeted: false,
    previewMode: 0,
  },
  {
    id: 'shield',
    name: 'Shield',
    shortDesc: 'Adds +1 hit-based shield layer to a friendly tile (max 8/tile, 80 stock).',
    cost: 45,
    cooldownSec: 0.25,
    targeted: true,
    previewMode: 2,
  },
  {
    id: 'spear',
    name: 'Spear',
    shortDesc: 'Strikes a straight 6-tile line from the clicked hex.',
    cost: 85,
    cooldownSec: 8,
    targeted: true,
    previewMode: 3,
  },
  {
    id: 'overcharge',
    name: 'Overcharge',
    shortDesc: 'Doubles your click regeneration rate (2x) for 20 seconds.',
    cost: 95,
    cooldownSec: 25,
    targeted: false,
    previewMode: 0,
  },
];

export const ABILITY_BY_ID = new Map<AbilityId, AbilityDef>(ABILITIES.map((a) => [a.id, a]));
export const ABILITY_IDS: AbilityId[] = ABILITIES.map((a) => a.id);

/** Bomb blast zone: H3 gridDisk(target, 2) + nearest ring-3 land tile(s) up to 20 tiles. */
export function getBombTiles(land: LandData, centers: Float32Array, targetIdx: number): number[] {
  const { cells, index } = land;
  const centerCell = cells[targetIdx];
  if (!centerCell) return [];

  const result: number[] = [];
  const seen = new Set<number>();
  for (const c of gridDisk(centerCell, 2)) {
    const idx = index.get(c);
    if (idx !== undefined && !seen.has(idx)) {
      seen.add(idx);
      result.push(idx);
    }
  }
  if (result.length < 20) {
    const tx = centers[targetIdx * 3], ty = centers[targetIdx * 3 + 1], tz = centers[targetIdx * 3 + 2];
    const extras: { idx: number; dist: number }[] = [];
    for (const c of gridDisk(centerCell, 3)) {
      const idx = index.get(c);
      if (idx === undefined || seen.has(idx)) continue;
      const dx = centers[idx * 3] - tx, dy = centers[idx * 3 + 1] - ty, dz = centers[idx * 3 + 2] - tz;
      extras.push({ idx, dist: dx * dx + dy * dy + dz * dz });
    }
    extras.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < extras.length && result.length < 20; i++) result.push(extras[i].idx);
  }
  return result.slice(0, 20);
}

/** Hit-based Shield targets the single hovered tile so players stack 1..8 layers precisely. */
export function getShieldPreviewTiles(_land: LandData, targetIdx: number): number[] {
  return targetIdx >= 0 ? [targetIdx] : [];
}

/** Spear: straight line of 6 connected land tiles along cursor aim direction or nearest enemy front. */
export function getSpearTiles(
  land: LandData,
  centers: Float32Array,
  targetIdx: number,
  aimDir: [number, number, number] | null,
  ownerOf: (i: number) => FactionId | null,
  myFaction: FactionId,
): number[] {
  const { cells, index } = land;
  const startCell = cells[targetIdx];
  if (!startCell) return [];

  const sx = centers[targetIdx * 3], sy = centers[targetIdx * 3 + 1], sz = centers[targetIdx * 3 + 2];
  let dx = 0, dy = 0, dz = 0;
  let hasDir = false;

  if (aimDir) {
    const len = Math.hypot(aimDir[0], aimDir[1], aimDir[2]);
    if (len > 1e-4) { dx = aimDir[0] / len; dy = aimDir[1] / len; dz = aimDir[2] / len; hasDir = true; }
  }
  if (!hasDir) {
    let bestD = Infinity;
    for (const c of gridDisk(startCell, 4)) {
      const idx = index.get(c);
      if (idx === undefined || idx === targetIdx) continue;
      const o = ownerOf(idx);
      if (o && o !== myFaction) {
        const vx = centers[idx * 3] - sx, vy = centers[idx * 3 + 1] - sy, vz = centers[idx * 3 + 2] - sz;
        const d2 = vx * vx + vy * vy + vz * vz;
        if (d2 < bestD) {
          bestD = d2;
          const l = Math.sqrt(d2) || 1;
          dx = vx / l; dy = vy / l; dz = vz / l;
          hasDir = true;
        }
      }
    }
  }
  if (!hasDir) {
    dx = -sz; dy = 0; dz = sx;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dz /= l;
  }

  const line: number[] = [targetIdx];
  const seen = new Set<number>([targetIdx]);
  let cur = targetIdx;

  while (line.length < 6) {
    const cx = centers[cur * 3], cy = centers[cur * 3 + 1], cz = centers[cur * 3 + 2];
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (const c of gridDisk(cells[cur], 1)) {
      const nb = index.get(c);
      if (nb === undefined || seen.has(nb)) continue;
      const vx = centers[nb * 3] - cx, vy = centers[nb * 3 + 1] - cy, vz = centers[nb * 3 + 2] - cz;
      const l = Math.hypot(vx, vy, vz) || 1;
      const dot = (vx * dx + vy * dy + vz * dz) / l;
      if (dot > bestScore) { bestScore = dot; bestIdx = nb; }
    }
    if (bestIdx < 0) break;
    seen.add(bestIdx);
    line.push(bestIdx);
    cur = bestIdx;
  }
  return line;
}
