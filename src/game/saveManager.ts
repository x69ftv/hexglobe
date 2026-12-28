import { decodeUint16Rle, encodeUint16Rle } from './rle';
import type { FactionId } from './types';

export type Difficulty = 'chill' | 'normal' | 'aggressive';
export type SaveSlotId = 1 | 2 | 3;

export interface SaveSlotMeta {
  slot: SaveSlotId;
  playerCountryId: FactionId;
  difficulty: Difficulty;
  aiCount: number;
  playerTiles: number;
  worldPercent: number;
  totalClaimed: number;
  lastPlayed: number;
}

const META_KEY = 'hexglobe.sp.meta.v1';
const slotDataKey = (slot: SaveSlotId) => `hexglobe.sp.slot.${slot}.v1`;
const slotShieldKey = (slot: SaveSlotId) => `hexglobe.sp.shields.${slot}.v1`;

function readMetaMap(): Partial<Record<SaveSlotId, SaveSlotMeta>> {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as Partial<Record<SaveSlotId, SaveSlotMeta>>) : {};
  } catch {
    return {};
  }
}

function writeMetaMap(map: Partial<Record<SaveSlotId, SaveSlotMeta>>): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(map));
  } catch { /* quota */ }
}

export function listSaveSlots(): (SaveSlotMeta | null)[] {
  const map = readMetaMap();
  return ([1, 2, 3] as SaveSlotId[]).map((slot) => map[slot] ?? null);
}

export function saveSinglePlayerSlot(meta: SaveSlotMeta, owners: Uint16Array, shields?: Uint8Array): boolean {
  try {
    localStorage.setItem(slotDataKey(meta.slot), encodeUint16Rle(owners));
    if (shields) {
      localStorage.setItem(slotShieldKey(meta.slot), encodeUint16Rle(Uint16Array.from(shields)));
    }
    const map = readMetaMap();
    map[meta.slot] = meta;
    writeMetaMap(map);
    return true;
  } catch {
    return false;
  }
}

export function loadSinglePlayerSlot(
  slot: SaveSlotId,
  expectedLen: number,
): { meta: SaveSlotMeta; owners: Uint16Array; shields: Uint8Array } | null {
  try {
    const map = readMetaMap();
    const meta = map[slot];
    if (!meta) return null;
    const raw = localStorage.getItem(slotDataKey(slot));
    if (!raw) return null;
    const owners = decodeUint16Rle(raw, expectedLen);
    if (!owners) return null;
    const rawShields = localStorage.getItem(slotShieldKey(slot));
    const decodedShields = rawShields ? decodeUint16Rle(rawShields, expectedLen) : null;
    const shields = decodedShields ? Uint8Array.from(decodedShields) : new Uint8Array(expectedLen);
    return { meta, owners, shields };
  } catch {
    return null;
  }
}

export function deleteSinglePlayerSlot(slot: SaveSlotId): void {
  try {
    localStorage.removeItem(slotDataKey(slot));
    localStorage.removeItem(slotShieldKey(slot));
    const map = readMetaMap();
    delete map[slot];
    writeMetaMap(map);
  } catch { /* ignore */ }
}
