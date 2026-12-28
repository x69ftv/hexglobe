import { setGlobeScaleForTileCount } from '../globe/geo';
import { initFactions } from './factions';
import { buildTileSpatialHash } from './hexGrid';
import type { AtlasMeta, Country, FormableAtlasEntry, LandData, Province } from './types';

const D2R = Math.PI / 180;

interface WorldMetaFile {
  version: number;
  count: number;
  avgSpacing: number;
  avgHexRadius: number;
  regionNames: string[];
  countries: Country[];
  provinces: Province[];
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

/** Loads the compact binary ~250k-tile Goldberg world, dual-hex borders, and flag atlas. */
export async function loadLand(base = `${import.meta.env.BASE_URL}data/`): Promise<LandData> {
  const [metaRes, gridRes, bordersRes, atlasRes] = await Promise.all([
    fetch(`${base}world-meta.json`),
    fetch(`${base}world-grid.bin`),
    fetch(`${base}country-borders.bin`),
    fetch(`${base}flag-atlas.json`),
  ]);
  if (!metaRes.ok || !gridRes.ok) throw new Error('Failed to load world dataset. Run "npm run generate:land".');
  if (!bordersRes.ok) throw new Error('Failed to load borders dataset. Run "npm run generate:land".');
  if (!atlasRes.ok) throw new Error('Failed to load flag atlas metadata. Run "npm run generate:flags".');

  const [meta, gridBuf, borderBuf, atlasJson] = (await Promise.all([
    metaRes.json(),
    gridRes.arrayBuffer(),
    bordersRes.arrayBuffer(),
    atlasRes.json(),
  ])) as [WorldMetaFile, ArrayBuffer, ArrayBuffer, AtlasFile];

  const dv = new DataView(gridBuf);
  const count = dv.getUint32(8, true);
  setGlobeScaleForTileCount(count);
  let off = 16;

  const latI16 = new Int16Array(gridBuf, off, count); off += count * 2;
  const lngI16 = new Int16Array(gridBuf, off, count); off += count * 2;
  const countryIndices = new Uint16Array(gridBuf, off, count); off += count * 2;
  const provinceIndices = new Uint16Array(gridBuf, off, count); off += count * 2;
  const landValues = new Uint8Array(gridBuf, off, count); off += count;
  const regions = new Uint8Array(gridBuf, off, count);

  const lats = new Float32Array(count);
  const lngs = new Float32Array(count);
  const centers = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const la = latI16[i] / 100;
    const ln = lngI16[i] / 100;
    lats[i] = la;
    lngs[i] = ln;
    const lr = la * D2R, lnr = ln * D2R, cl = Math.cos(lr);
    centers[i * 3] = cl * Math.cos(lnr);
    centers[i * 3 + 1] = Math.sin(lr);
    centers[i * 3 + 2] = -cl * Math.sin(lnr);
  }

  // Decode binary dual-hex borders (HXBD header + Int16 * 100 deg)
  const bdv = new DataView(borderBuf);
  const cSegCount = bdv.getUint32(8, true);
  const pSegCount = bdv.getUint32(12, true);
  const cI16 = new Int16Array(borderBuf, 16, cSegCount * 4);
  const pI16 = new Int16Array(borderBuf, 16 + cSegCount * 8, pSegCount * 4);
  const borderSegments = new Float32Array(cI16.length);
  const provinceBorderSegments = new Float32Array(pI16.length);
  for (let i = 0; i < cI16.length; i++) borderSegments[i] = cI16[i] / 100;
  for (let i = 0; i < pI16.length; i++) provinceBorderSegments[i] = pI16[i] / 100;

  const { gridHeads, gridNext } = buildTileSpatialHash(lats, lngs);
  initFactions(meta.countries);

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
    tileCount: count,
    avgSpacing: meta.avgSpacing,
    avgHexRadius: meta.avgHexRadius,
    lats,
    lngs,
    centers,
    regions,
    regionNames: meta.regionNames,
    countries: meta.countries,
    provinces: meta.provinces ?? [],
    countryIndices,
    provinceIndices,
    landValues,
    borderSegments,
    provinceBorderSegments,
    atlasMeta,
    formables,
    formableAtlasMap,
    gridHeads,
    gridNext,
  };
}
