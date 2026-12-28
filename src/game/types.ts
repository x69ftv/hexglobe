export type FactionId = string;

export interface AtlasMeta {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
}

export interface Province {
  id: number;
  countryIdx: number;
  name: string;
  tiles: number;
  avgValue: number;
}

export interface Country {
  /** Slug/ISO code used as FactionId (e.g. 'fr', 'jp', 'us'). */
  id: FactionId;
  /** Numeric id (1..N; 0 = unclaimed). */
  countryId: number;
  /** Index inside the 16x18 flag texture atlas (0..N-1). */
  atlasIndex: number;
  /** Lowercase ISO alpha-2 code for flag-icons (`fi-${code}`). */
  code: string;
  iso: string;
  name: string;
  continent: string;
  region: number;
  /** Dominant hex color derived from the country's flag (for prism walls & UI accents). */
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
  /** Region id per tile (index into regionNames). */
  regions: Uint8Array;
  regionNames: string[];
  /** All official ISO countries from flag-icons (countryId = 1..N). */
  countries: Country[];
  /** Contiguous geographic provinces across every country. */
  provinces: Province[];
  /** 0-based index into countries per tile (so tile's countryId = countryIndices[i] + 1). */
  countryIndices: Uint16Array;
  /** 0-based index into provinces per tile. */
  provinceIndices: Uint16Array;
  /** Land Value per tile encoded as 10..20 (1.0x–2.0x). */
  landValues: Uint8Array;
  /** Exact H3 hex-edge country border segments: [lat1, lng1, lat2, lng2, ...]. */
  borderSegments: Float32Array;
  /** Exact H3 hex-edge province border segments: [lat1, lng1, lat2, lng2, ...]. */
  provinceBorderSegments: Float32Array;
  /** Flag texture atlas dimensions. */
  atlasMeta: AtlasMeta;
  /** H3 index -> tile index, for O(1) picking. */
  index: Map<string, number>;
}
