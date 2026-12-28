import { hexToRgb, type RGB } from '../lib/color';
import type { Faction, FactionId } from './types';

/** Curated high-contrast palette, tuned to read clearly against charcoal land and a navy ocean. */
export const FACTIONS: Faction[] = [
  { id: 'crimson', name: 'Crimson Dominion', motto: 'Hold the line.', color: '#ff4757' },
  { id: 'cobalt', name: 'Cobalt Union', motto: 'Together, outward.', color: '#3b82f6' },
  { id: 'verdant', name: 'Verdant Pact', motto: 'Grow without end.', color: '#22c55e' },
  { id: 'solar', name: 'Solar Concord', motto: 'First light wins.', color: '#fbbf24' },
  { id: 'glacier', name: 'Glacier Accord', motto: 'Patient as ice.', color: '#5eead4' },
  { id: 'ember', name: 'Ember Collective', motto: 'Spread the spark.', color: '#fb7a3c' },
  { id: 'ivory', name: 'Ivory League', motto: 'Order in all things.', color: '#ece6d8' },
  { id: 'rose', name: 'Rose Syndicate', motto: 'Bloom and conquer.', color: '#f472b6' },
];

const byId = new Map(FACTIONS.map((f, i) => [f.id, { f, i, rgb: hexToRgb(f.color) }]));

export const factionById = (id: FactionId | null | undefined): Faction | undefined =>
  id ? byId.get(id)?.f : undefined;
export const factionIndex = (id: FactionId): number => byId.get(id)?.i ?? -1;
export const factionRgb = (id: FactionId): RGB => byId.get(id)?.rgb ?? [1, 1, 1];
