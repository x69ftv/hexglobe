import { getHexDisk, getHexNeighbors } from './hexGrid';
import type { FactionId, LandData } from './types';

export type AbilityId = 'bomb' | 'fill' | 'shield' | 'spear' | 'overcharge';

export interface AbilityDef {
  id: AbilityId;
  name: string;
  shortDesc: string;
  cost: number;
  cooldownSec: number;
  targeted: boolean;
  previewMode: 0 | 1 | 2 | 3;
}

export const MAX_TILE_SHIELDS = 8;
export const MAX_PLAYER_SHIELDS = 80;
export const OVERCHARGE_DURATION_MS = 20_000;

export const ABILITIES: AbilityDef[] = [
  { id: 'bomb', name: 'Bomb', shortDesc: 'Deals 1 hit across a 20-tile blast.', cost: 220, cooldownSec: 15, targeted: true, previewMode: 1 },
  { id: 'fill', name: 'Fill', shortDesc: 'Instantly refills troops to max capacity.', cost: 130, cooldownSec: 12, targeted: false, previewMode: 0 },
  { id: 'shield', name: 'Shield', shortDesc: 'Adds +1 numbered shield layer (max 8/tile, 80 stock).', cost: 25, cooldownSec: 0.2, targeted: true, previewMode: 2 },
  { id: 'spear', name: 'Spear', shortDesc: 'Strikes a straight 6-tile line.', cost: 85, cooldownSec: 8, targeted: true, previewMode: 3 },
  { id: 'overcharge', name: 'Overcharge', shortDesc: 'Doubles troop regen (2x) for 20s.', cost: 95, cooldownSec: 25, targeted: false, previewMode: 0 },
];

export const ABILITY_BY_ID = new Map<AbilityId, AbilityDef>(ABILITIES.map((a) => [a.id, a]));
export const ABILITY_IDS: AbilityId[] = ABILITIES.map((a) => a.id);

export function getBombTiles(land: LandData, centers: Float32Array, targetIdx: number): number[] {
  if (targetIdx < 0 || targetIdx >= land.tileCount) return [];
  const ring2 = getHexDisk(land, targetIdx, 2);
  if (ring2.length >= 20) return ring2.slice(0, 20);
  const seen = new Set<number>(ring2);
  const tx = centers[targetIdx * 3], ty = centers[targetIdx * 3 + 1], tz = centers[targetIdx * 3 + 2];
  const extras = getHexDisk(land, targetIdx, 3)
    .filter((i) => !seen.has(i))
    .map((idx) => {
      const dx = centers[idx * 3] - tx, dy = centers[idx * 3 + 1] - ty, dz = centers[idx * 3 + 2] - tz;
      return { idx, dist: dx * dx + dy * dy + dz * dz };
    })
    .sort((a, b) => a.dist - b.dist);
  const out = [...ring2];
  for (let i = 0; i < extras.length && out.length < 20; i++) out.push(extras[i].idx);
  return out;
}

export function getShieldPreviewTiles(_land: LandData, targetIdx: number): number[] {
  return targetIdx >= 0 ? [targetIdx] : [];
}

export function getSpearTiles(
  land: LandData,
  centers: Float32Array,
  targetIdx: number,
  aimDir: [number, number, number] | null,
  ownerOf: (i: number) => FactionId | null,
  myFaction: FactionId,
): number[] {
  if (targetIdx < 0 || targetIdx >= land.tileCount) return [];
  const sx = centers[targetIdx * 3], sy = centers[targetIdx * 3 + 1], sz = centers[targetIdx * 3 + 2];
  let dx = 0, dy = 0, dz = 0, hasDir = false;

  if (aimDir) {
    const len = Math.hypot(aimDir[0], aimDir[1], aimDir[2]);
    if (len > 1e-4) { dx = aimDir[0] / len; dy = aimDir[1] / len; dz = aimDir[2] / len; hasDir = true; }
  }
  if (!hasDir) {
    let bestD = Infinity;
    for (const idx of getHexDisk(land, targetIdx, 4)) {
      if (idx === targetIdx) continue;
      const o = ownerOf(idx);
      if (o && o !== myFaction) {
        const vx = centers[idx * 3] - sx, vy = centers[idx * 3 + 1] - sy, vz = centers[idx * 3 + 2] - sz;
        const d2 = vx * vx + vy * vy + vz * vz;
        if (d2 < bestD) {
          bestD = d2;
          const l = Math.sqrt(d2) || 1;
          dx = vx / l; dy = vy / l; dz = vz / l; hasDir = true;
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
    let bestIdx = -1, bestScore = -Infinity;
    for (const nb of getHexNeighbors(land, cur)) {
      if (seen.has(nb)) continue;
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
