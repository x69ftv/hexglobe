import { hexToRgb, type RGB } from '../lib/color';
import type { Country, Faction, FactionId } from './types';

/** Populated dynamically from flag-icons + countries-50m via initFactions(). */
export const FACTIONS: Faction[] = [];

const byId = new Map<FactionId, { f: Faction; i: number; rgb: RGB }>();
const byCountryId = new Map<number, Faction>();

export function initFactions(countries: Country[]): void {
  FACTIONS.length = 0;
  byId.clear();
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
    FACTIONS.push(f);
    byId.set(f.id, { f, i, rgb: hexToRgb(f.color) });
    byCountryId.set(f.countryId, f);
  }
}

export const factionById = (id: FactionId | null | undefined): Faction | undefined =>
  id ? byId.get(id)?.f : undefined;
export const factionByCountryId = (cid: number): Faction | undefined =>
  cid > 0 ? byCountryId.get(cid) : undefined;
export const factionIndex = (id: FactionId): number => byId.get(id)?.i ?? -1;
export const countryIdOf = (id: FactionId | null | undefined): number =>
  id ? byId.get(id)?.f.countryId ?? 0 : 0;
export const factionRgb = (id: FactionId): RGB => byId.get(id)?.rgb ?? [1, 1, 1];
export const factionRgbByCountryId = (cid: number): RGB => {
  const f = byCountryId.get(cid);
  return f ? byId.get(f.id)?.rgb ?? [1, 1, 1] : [0.15, 0.17, 0.2];
};
