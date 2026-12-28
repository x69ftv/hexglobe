export type FactionId = string;

export interface Faction {
  id: FactionId;
  name: string;
  motto: string;
  color: string;
}

export type ClaimSource = 'player' | 'bot' | 'remote';

export interface ClaimEvent {
  tileIndex: number;
  cell: string;
  factionId: FactionId;
  previous: FactionId | null;
  source: ClaimSource;
  at: number;
}

export interface LandData {
  res: number;
  cells: string[];
  /** Region id per tile (index into regionNames). */
  regions: Uint8Array;
  regionNames: string[];
  /** H3 index -> tile index, for O(1) picking. */
  index: Map<string, number>;
}
