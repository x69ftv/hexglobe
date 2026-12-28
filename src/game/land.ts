import { initFactions } from './factions';
import type { AtlasMeta, Country, FormableAtlasEntry, LandData, Province } from './types';

interface LandFile {
  version: number;
  res: number;
  count: number;
  regionNames: string[];
  countries: Country[];
  provinces: Province[];
  cells: string[];
  countryIndices: number[];
  provinceIndices: number[];
  regions: string;
  landValues: string;
}

interface BordersFile {
  version: number;
  countrySegments: number[];
  provinceSegments: number[];
}

interface AtlasFile {
  version: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  formables?: FormableAtlasEntry[];
}

/** Loads the precomputed res-4 land grid (250 ISO + Kurdistan), high-density provinces, land values, flag atlas, and exact hex borders. */
export async function loadLand(base = `${import.meta.env.BASE_URL}data/`): Promise<LandData> {
  const [landRes, bordersRes, atlasRes] = await Promise.all([
    fetch(`${base}land-hexes.json`),
    fetch(`${base}country-borders.json`),
    fetch(`${base}flag-atlas.json`),
  ]);
  if (!landRes.ok) throw new Error(`Failed to load land dataset (${landRes.status}). Run "npm run generate:land".`);
  if (!bordersRes.ok) throw new Error(`Failed to load borders (${bordersRes.status}). Run "npm run generate:land".`);
  if (!atlasRes.ok) throw new Error(`Failed to load flag atlas metadata (${atlasRes.status}). Run "npm run generate:flags".`);

  const [json, bordersJson, atlasJson] = (await Promise.all([
    landRes.json(),
    bordersRes.json(),
    atlasRes.json(),
  ])) as [LandFile, BordersFile, AtlasFile];

  const n = json.cells.length;
  const regions = new Uint8Array(n);
  const landValues = new Uint8Array(n);
  const countryIndices = Uint16Array.from(json.countryIndices);
  const provinceIndices = Uint16Array.from(json.provinceIndices);
  const index = new Map<string, number>();

  const hasVal = typeof json.landValues === 'string' && json.landValues.length === n;
  for (let i = 0; i < n; i++) {
    regions[i] = json.regions.charCodeAt(i) - 48;
    landValues[i] = hasVal ? json.landValues.charCodeAt(i) - 65 + 10 : 10;
    index.set(json.cells[i], i);
  }

  initFactions(json.countries);

  const atlasMeta: AtlasMeta = {
    width: atlasJson.width,
    height: atlasJson.height,
    cols: atlasJson.cols,
    rows: atlasJson.rows,
    cellW: atlasJson.cellW,
    cellH: atlasJson.cellH,
  };

  const formables = atlasJson.formables ?? [];
  const formableAtlasMap = new Map<string, FormableAtlasEntry>();
  for (const fm of formables) formableAtlasMap.set(fm.id, fm);

  return {
    res: json.res,
    cells: json.cells,
    regions,
    regionNames: json.regionNames,
    countries: json.countries,
    provinces: json.provinces ?? [],
    countryIndices,
    provinceIndices,
    landValues,
    borderSegments: new Float32Array(bordersJson.countrySegments ?? []),
    provinceBorderSegments: new Float32Array(bordersJson.provinceSegments ?? []),
    atlasMeta,
    formables,
    formableAtlasMap,
    index,
  };
}
