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
  id: FactionId;
  countryId: number;
  atlasIndex: number;
  code: string;
  iso: string;
  name: string;
  continent: string;
  region: number;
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
  tileCount: number;
  avgSpacing: number;
  avgHexRadius: number;
  /** Per-tile latitude & longitude in degrees (Float32Array length = tileCount). */
  lats: Float32Array;
  lngs: Float32Array;
  /** Per-tile unit-sphere xyz centroid (Float32Array length = tileCount * 3). */
  centers: Float32Array;
  /** Region id per tile (0..6). */
  regions: Uint8Array;
  regionNames: string[];
  countries: Country[];
  provinces: Province[];
  /** 0-based index into countries per tile. */
  countryIndices: Uint16Array;
  /** 0-based index into provinces per tile. */
  provinceIndices: Uint16Array;
  /** Land Value per tile encoded as 10..20 (1.0x–2.0x). */
  landValues: Uint8Array;
  /** Dual-hex border segments: [lat1, lng1, lat2, lng2, ...] in degrees. */
  borderSegments: Float32Array;
  provinceBorderSegments: Float32Array;
  atlasMeta: AtlasMeta;
  formables: FormableAtlasEntry[];
  formableAtlasMap: Map<string, FormableAtlasEntry>;
  /** Spatial hash grid buckets for O(1) picking & neighbor lookup. */
  gridHeads: Int32Array;
  gridNext: Int32Array;
}
