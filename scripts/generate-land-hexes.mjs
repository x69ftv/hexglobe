#!/usr/bin/env node
/**
 * Precomputes the playable land grid.
 *
 * 1. Enumerates every H3 resolution-3 cell (122 base cells -> 41,162 cells).
 * 2. Tests each cell centroid against the world-atlas 110m land polygons
 *    (bbox prefilter + @turf/boolean-point-in-polygon).
 * 3. Tags each land cell with a coarse continent/region id (for quests).
 * 4. Writes a compact static JSON file to public/data/land-hexes.json.
 *
 * Run: node scripts/generate-land-hexes.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRes0Cells, cellToChildren, cellToLatLng } from 'h3-js';
import { feature } from 'topojson-client';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';

const RES = 3;
const MIN_EXPECTED = 10_000;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const topoPath = resolve(root, 'node_modules/world-atlas/countries-110m.json');
const outPath = resolve(root, 'public/data/land-hexes.json');

export const REGION_NAMES = [
  'North America',
  'South America',
  'Europe',
  'Africa',
  'Asia',
  'Oceania',
  'Antarctica',
];

/** Coarse, deterministic continent classifier from a centroid. Good enough for quests. */
function regionOf(lat, lng) {
  if (lat < -56) return 6; // Antarctica
  if (lng < -25 || (lat > 67.5 && lng < -10)) {
    // Americas + Greenland. Central America belongs to the north.
    if (lat > 13 || (lat > 7 && lng < -77)) return 0;
    return 1;
  }
  if ((lng > 110 && lat < -9) || (lng > 140 && lat < 0) || ((lng > 150 || lng < -150) && lat < 30)) return 5;
  if (lat > 36 && lng < 60) {
    if (lng > 26 && lat < 42) return 4; // Anatolia
    if (lng > 45 && lat < 50) return 4; // Caucasus / Caspian east shore
    return 2;
  }
  if (lat > 34.8 && lng > 23 && lng < 26.5) return 2; // Crete
  if (lat < 37.5 && lng < 52) {
    // East of the Red Sea / Sinai line is Asia.
    const redSeaLng = 43.3 - 0.624 * (lat - 12.6);
    if (lat > 12 && lng > redSeaLng) return 4;
    if (lat > 29.5 && lng > 34.2) return 4;
    return 3;
  }
  return 4;
}

function loadLandPolygons() {
  const topo = JSON.parse(readFileSync(topoPath, 'utf8'));
  const land = feature(topo, topo.objects.land);
  const features = land.type === 'FeatureCollection' ? land.features : [land];
  const polygons = [];
  const push = (coordinates) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of coordinates[0]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    polygons.push({ bbox: [minX, minY, maxX, maxY], geom: { type: 'Polygon', coordinates } });
  };
  for (const f of features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'Polygon') push(g.coordinates);
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(push);
  }
  return polygons;
}

function main() {
  const t0 = performance.now();
  const polygons = loadLandPolygons();
  const all = getRes0Cells().flatMap((c) => cellToChildren(c, RES));
  const land = [];

  for (const cell of all) {
    const [lat, lng] = cellToLatLng(cell);
    for (const p of polygons) {
      const [x0, y0, x1, y1] = p.bbox;
      if (lng < x0 || lng > x1 || lat < y0 || lat > y1) continue;
      if (booleanPointInPolygon([lng, lat], p.geom)) {
        land.push({ cell, region: regionOf(lat, lng) });
        break;
      }
    }
  }

  land.sort((a, b) => (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0));
  const out = {
    version: 1,
    res: RES,
    source: 'world-atlas/countries-110m.json#land (centroid test)',
    totalCells: all.length,
    count: land.length,
    regionNames: REGION_NAMES,
    cells: land.map((l) => l.cell),
    regions: land.map((l) => l.region).join(''),
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(out));

  const perRegion = REGION_NAMES.map((n, i) => `${n}: ${land.filter((l) => l.region === i).length}`);
  const ms = (performance.now() - t0).toFixed(0);
  console.log(`H3 res ${RES}: ${all.length} cells scanned, ${land.length} land cells (${ms} ms)`);
  console.log(`  ${perRegion.join(' | ')}`);
  console.log(`  -> ${outPath}`);

  if (all.length !== 41162) {
    console.error(`Unexpected global cell count ${all.length} (expected 41162)`);
    process.exit(1);
  }
  if (land.length < MIN_EXPECTED) {
    console.error(`Land cell count ${land.length} is below the expected minimum of ${MIN_EXPECTED}`);
    process.exit(1);
  }
}

main();
