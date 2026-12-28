export type FactionId = string;

export interface AtlasMeta {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
}

export interface FormableAtlasEntry {
  id: string;
  name: string;
  atlasIndex: number;
  color: string;
}

export interface Province {
  id: number;
  countryIdx: number;
  name: string;
  tiles: number;
  avgValue: number;
  lat?: number;
  lng?: number;
  centerTile?: number;
  part?: 'bakur' | 'bashur' | 'rojava' | 'rojhelat';
}

export interface Country {
  /** Slug/ISO code used as FactionId (e.g. 'fr', 'jp', 'us', or 'KUR'). */
  id: FactionId;
  /** Numeric id (1..N; 0 = unclaimed). */
  countryId: number;
  /** Index inside the 16x21 flag texture atlas (0..N-1). */
  atlasIndex: number;
  /** Lowercase code for flag-icons (`fi-${code}`) or 'kur' for Kurdistan SVG. */
  code: string;
  iso: string;
  name: string;
  continent: string;
  region: number;
  /** Dominant hex color derived from the country's flag. */
  color: string;
  tiles: number;
  lat: number;
  lng: number;
}

export interface Faction {
  id: FactionId;
  countryId: number;
  atlasIndex: number;
  code: string;
  name: string;
  continent: string;
  motto?: string;
  color: string;
  region: number;
  tiles: number;
  lat: number;
  lng: number;
  iso: string;
}

export interface ActiveFormation {
  formableId: string;
  name: string;
  color: string;
  atlasIndex: number;
  formedAt: number;
  controlledKeys: string[];
}

export type ClaimSource = 'player' | 'bot' | 'remote';

export interface ClaimEvent {
  tileIndex: number;
  cell: string;
  factionId: FactionId;
  countryId: number;
  previous: FactionId | null;
  previousCountryId: number;
  source: ClaimSource;
  at: number;
}

export interface ProvinceConqueredEvent {
  provinceId: number;
  provinceName: string;
  countryId: number;
  bonusTokens: number;
  tiles: number[];
}

export interface LandData {
  res: number;
  cells: string[];
  regions: Uint8Array;
  regionNames: string[];
  countries: Country[];
  provinces: Province[];
  countryIndices: Uint16Array;
  provinceIndices: Uint16Array;
  landValues: Uint8Array;
  borderSegments: Float32Array;
  provinceBorderSegments: Float32Array;
  atlasMeta: AtlasMeta;
  formables: FormableAtlasEntry[];
  formableAtlasMap: Map<string, FormableAtlasEntry>;
  index: Map<string, number>;
}
