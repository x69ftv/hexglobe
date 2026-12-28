import { hexToRgb, type RGB } from '../lib/color';
import type { ActiveFormation, Country, Faction, FactionId } from './types';

/** Populated dynamically from flag-icons + Kurdistan (`KUR`) via initFactions(). */
export const FACTIONS: Faction[] = [];

const byId = new Map<FactionId, { f: Faction; i: number; rgb: RGB }>();
const byLower = new Map<string, { f: Faction; i: number; rgb: RGB }>();
const byCountryId = new Map<number, Faction>();

export function initFactions(countries: Country[]): void {
  FACTIONS.length = 0;
  byId.clear();
  byLower.clear();
  byCountryId.clear();
  for (let i = 0; i < countries.length; i++) {
    const c = countries[i];
    const f: Faction = {
      id: c.id,
      countryId: c.countryId,
      atlasIndex: c.atlasIndex,
      code: c.code,
      iso: c.iso,
      name: c.name,
      continent: c.continent,
      color: c.color,
      region: c.region,
      tiles: c.tiles,
      lat: c.lat,
      lng: c.lng,
    };
    const rec = { f, i, rgb: hexToRgb(f.color) };
    FACTIONS.push(f);
    byId.set(f.id, rec);
    byLower.set(f.id.toLowerCase(), rec);
    byLower.set(f.code.toLowerCase(), rec);
    byCountryId.set(f.countryId, f);
  }
}

function lookup(id: FactionId | null | undefined) {
  if (!id) return undefined;
  return byId.get(id) ?? byLower.get(id.toLowerCase());
}

export const factionById = (id: FactionId | null | undefined): Faction | undefined => lookup(id)?.f;
export const factionByCountryId = (cid: number): Faction | undefined => (cid > 0 ? byCountryId.get(cid) : undefined);
export const factionIndex = (id: FactionId): number => lookup(id)?.i ?? -1;
export const countryIdOf = (id: FactionId | null | undefined): number => lookup(id)?.f.countryId ?? 0;
export const factionRgb = (id: FactionId): RGB => lookup(id)?.rgb ?? [1, 1, 1];
export const factionRgbByCountryId = (cid: number): RGB => {
  const f = byCountryId.get(cid);
  return f ? byId.get(f.id)?.rgb ?? [1, 1, 1] : [0.15, 0.17, 0.2];
};

export interface DisplayCountry {
  name: string;
  color: string;
  rgb: RGB;
  code: string;
  atlasIndex: number;
  formableId: string | null;
}

/** Returns the active formed empire identity if formed, otherwise the base nation. */
export function getDisplayCountry(
  countryId: number,
  activeFormations?: Record<number, ActiveFormation>,
): DisplayCountry {
  const fm = activeFormations?.[countryId];
  const base = byCountryId.get(countryId);
  if (fm) {
    return {
      name: fm.name,
      color: fm.color,
      rgb: hexToRgb(fm.color),
      code: base?.code ?? '',
      atlasIndex: fm.atlasIndex,
      formableId: fm.formableId,
    };
  }
  return {
    name: base?.name ?? 'Unknown',
    color: base?.color ?? '#64748b',
    rgb: base ? byId.get(base.id)?.rgb ?? [0.4, 0.45, 0.55] : [0.15, 0.17, 0.2],
    code: base?.code ?? '',
    atlasIndex: base?.atlasIndex ?? 0,
    formableId: null,
  };
}
