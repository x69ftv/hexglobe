#!/usr/bin/env node
/**
 * Builds a single 2048x2048 WebGL Flag Texture Atlas (16x18 grid, 128x96 per 4:3 flag)
 * from `flag-icons` (MIT), plus metadata + dominant fallback hex color per country.
 *
 * Outputs:
 *   - public/data/flag-atlas.png
 *   - public/data/flag-atlas.json
 *
 * Run: node scripts/generate-flag-atlas.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fiDir = resolve(root, 'node_modules/flag-icons');
const countryJsonPath = resolve(fiDir, 'country.json');
const outPngPath = resolve(root, 'public/data/flag-atlas.png');
const outJsonPath = resolve(root, 'public/data/flag-atlas.json');

const ATLAS_W = 2048;
const ATLAS_H = 2048;
const COLS = 16;
const ROWS = 18;
const CELL_W = 128;
const CELL_H = 96;

export const REGION_NAMES = [
  'North America',
  'South America',
  'Europe',
  'Africa',
  'Asia',
  'Oceania',
  'Antarctica',
];

function continentToRegion(continent, code) {
  if (code === 'aq' || continent === 'Antarctica') return 6;
  if (code === 'xk') return 2;
  switch (continent) {
    case 'North America': return 0;
    case 'South America': return 1;
    case 'Europe': return 2;
    case 'Africa': return 3;
    case 'Asia': return 4;
    case 'Oceania': return 5;
    default: return 4;
  }
}

function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * Picks a crisp, readable dominant color from raw RGBA flag pixels.
 * Prefers saturated chromatic hues over pure white/black backgrounds so
 * prism side walls and UI dots always pop on a dark theme.
 */
function dominantColor(rgba, w, h) {
  const bins = new Map();
  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  const stride = 2;
  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      const o = (y * w + x) * 4;
      const a = rgba[o + 3];
      if (a < 128) continue;
      const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
      sumR += r; sumG += g; sumB += b; count++;

      const [, s, l] = rgbToHsl(r, g, b);
      // Weight chromatic mid-tone pixels highest; heavily downweight near-white/black.
      const weight = s < 0.12 || l > 0.92 || l < 0.08 ? 0.08 : 0.4 + s * 1.4;
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      let bin = bins.get(key);
      if (!bin) bins.set(key, (bin = { w: 0, r: 0, g: 0, b: 0 }));
      bin.w += weight;
      bin.r += r * weight;
      bin.g += g * weight;
      bin.b += b * weight;
    }
  }
  if (!count) return '#94a3b8';

  let best = null;
  for (const bin of bins.values()) {
    if (!best || bin.w > best.w) best = bin;
  }
  let r = best ? best.r / best.w : sumR / count;
  let g = best ? best.g / best.w : sumG / count;
  let b = best ? best.b / best.w : sumB / count;

  const [hh, ss, ll] = rgbToHsl(r, g, b);
  const tunedL = Math.max(0.36, Math.min(0.68, ll));
  const tunedS = ss < 0.15 ? ss : Math.max(0.55, Math.min(0.9, ss));
  [r, g, b] = hslToRgb(hh, tunedS, tunedL);
  return rgbToHex(r, g, b);
}

async function main() {
  const t0 = performance.now();
  const raw = JSON.parse(readFileSync(countryJsonPath, 'utf8'));
  const entries = raw
    .filter((c) => c.iso === true || c.code === 'xk')
    .sort((a, b) => a.code.localeCompare(b.code));

  if (entries.length > COLS * ROWS) {
    throw new Error(`Too many flags (${entries.length}) for ${COLS}x${ROWS} atlas!`);
  }

  const composites = [];
  const countries = [];

  for (let i = 0; i < entries.length; i++) {
    const c = entries[i];
    const code = String(c.code).toLowerCase();
    const svgPath = resolve(fiDir, `flags/4x3/${code}.svg`);
    if (!existsSync(svgPath)) {
      throw new Error(`Missing flag SVG for ${code}: ${svgPath}`);
    }
    const svgBuf = readFileSync(svgPath);
    const { data, info } = await sharp(svgBuf, { density: 192 })
      .resize(CELL_W, CELL_H, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pngBuf = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer();

    const col = i % COLS;
    const row = Math.floor(i / COLS);
    composites.push({ input: pngBuf, left: col * CELL_W, top: row * CELL_H });

    const continent = c.continent || (code === 'xk' ? 'Europe' : code === 'aq' ? 'Antarctica' : 'Asia');
    countries.push({
      countryId: i + 1,
      atlasIndex: i,
      code,
      name: String(c.name).trim(),
      continent,
      region: continentToRegion(continent, code),
      color: dominantColor(data, info.width, info.height),
    });
  }

  mkdirSync(dirname(outPngPath), { recursive: true });
  await sharp({
    create: {
      width: ATLAS_W,
      height: ATLAS_H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outPngPath);

  writeFileSync(
    outJsonPath,
    JSON.stringify({
      version: 1,
      width: ATLAS_W,
      height: ATLAS_H,
      cols: COLS,
      rows: ROWS,
      cellW: CELL_W,
      cellH: CELL_H,
      count: countries.length,
      regionNames: REGION_NAMES,
      countries,
    }),
  );

  const ms = (performance.now() - t0).toFixed(0);
  console.log(`Flag atlas generated: ${countries.length} flags in ${COLS}x${ROWS} (${ATLAS_W}x${ATLAS_H}) in ${ms} ms`);
  console.log(`  -> ${outPngPath}`);
  console.log(`  -> ${outJsonPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
