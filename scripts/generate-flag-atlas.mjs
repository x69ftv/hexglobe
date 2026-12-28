#!/usr/bin/env node
/**
 * Builds a single 2048x2048 WebGL Flag Texture Atlas (16x21 grid, 128x96 per 4:3 flag):
 *   - All 250 official ISO countries from `flag-icons` (MIT)
 *   - Kurdistan (`id: 'KUR'`, `code: 'kur'`) from `public/flags/kur.svg`
 *   - All 41 Formable Empires & Unions from `shared/formables.js` (also emitted as `public/flags/emblems/<id>.svg`)
 *
 * Outputs:
 *   - public/data/flag-atlas.png
 *   - public/data/flag-atlas.json
 *   - public/flags/emblems/<id>.svg
 *
 * Run: node scripts/generate-flag-atlas.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { FORMABLES, KURDISTAN_CODE, KURDISTAN_ID } from '../shared/formables.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fiDir = resolve(root, 'node_modules/flag-icons');
const countryJsonPath = resolve(fiDir, 'country.json');
const kurSvgPath = resolve(root, 'public/flags/kur.svg');
const emblemsDir = resolve(root, 'public/flags/emblems');
const outPngPath = resolve(root, 'public/data/flag-atlas.png');
const outJsonPath = resolve(root, 'public/data/flag-atlas.json');

const ATLAS_W = 2048;
const ATLAS_H = 2048;
const COLS = 16;
const ROWS = 21;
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
      const weight = s < 0.12 || l > 0.92 || l < 0.08 ? 0.08 : 0.4 + s * 1.4;
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      let bin = bins.get(key);
      if (!bin) bins.set(key, (bin = { w: 0, r: 0, g: 0, b: 0 }));
      bin.w += weight; bin.r += r * weight; bin.g += g * weight; bin.b += b * weight;
    }
  }
  if (!count) return '#94a3b8';
  let best = null;
  for (const bin of bins.values()) if (!best || bin.w > best.w) best = bin;
  let r = best ? best.r / best.w : sumR / count;
  let g = best ? best.g / best.w : sumG / count;
  let b = best ? best.b / best.w : sumB / count;
  const [hh, ss, ll] = rgbToHsl(r, g, b);
  [r, g, b] = hslToRgb(hh, ss < 0.15 ? ss : Math.max(0.55, Math.min(0.9, ss)), Math.max(0.36, Math.min(0.68, ll)));
  return rgbToHex(r, g, b);
}

function motifSvg(motif, accent) {
  switch (motif) {
    case 'sun':
      return `<g transform="translate(320 240)">
        <circle r="76" fill="${accent}" opacity="0.22"/>
        <polygon fill="${accent}" points="0,-106 13,-48 52,-93 36,-36 90,-57 49,-14 106,-2 51,14 96,52 38,37 61,91 17,49 2,106 -14,50 -52,95 -36,38 -91,60 -49,16 -106,1 -50,-14 -95,-53 -37,-37 -59,-91 -16,-49"/>
        <circle r="44" fill="${accent}"/>
      </g>`;
    case 'crescent':
      return `<g transform="translate(320 240)">
        <circle cx="-12" r="88" fill="${accent}"/>
        <circle cx="20" r="70" fill="var(--bg,#000)" opacity="0.01"/>
        <path fill="${accent}" d="M-12-88a88 88 0 1 0 0 176 74 74 0 1 1 0-176z"/>
        <polygon fill="${accent}" points="58,-28 66,-6 90,-6 70,8 78,30 58,16 38,30 46,8 26,-6 50,-6"/>
      </g>`;
    case 'eagle':
      return `<g transform="translate(320 240)" fill="${accent}">
        <path d="M0-92c-16 0-28 10-32 22l12-4-4 18c-38-18-92-54-118-32 20 34 52 54 90 66-26 6-52 2-74-8 14 26 42 42 74 44-16 14-36 24-56 26 24 14 54 14 82 2l-18 46 44-22 44 22-18-46c28 12 58 12 82-2-20-2-40-12-56-26 32-2 60-18 74-44-22 10-48 14-74 8 38-12 70-32 90-66-26-22-80 14-118 32l-4-18 12 4C28-82 16-92 0-92z"/>
        <circle cy="-68" r="7" fill="#1e1b4b" opacity="0.5"/>
      </g>`;
    case 'crown':
      return `<g transform="translate(320 245)" fill="${accent}">
        <path d="M-112 56L-128-44l60 36L0-86l68 78 60-36L112 56z"/>
        <rect x="-112" y="68" width="224" height="24" rx="8"/>
        <circle cx="-128" cy="-52" r="14"/><circle cx="0" cy="-94" r="16"/><circle cx="128" cy="-52" r="14"/>
      </g>`;
    case 'lion':
      return `<g transform="translate(320 240)" fill="${accent}">
        <circle r="86" fill="none" stroke="${accent}" stroke-width="14" stroke-dasharray="18 10"/>
        <path d="M-48 56c0-48 16-92 48-92s48 44 48 92l-24-12-24 20-24-20z"/>
        <circle cy="-48" r="32"/>
        <path d="M-18-56l-14-18 18 4zM18-56l14-18-18 4z"/>
      </g>`;
    case 'dragon':
      return `<g transform="translate(320 240)" fill="none" stroke="${accent}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-86 58c-22-46 6-104 60-112 46-6 78 24 68 62-8 32-44 42-68 24-16-12-16-36 2-46 14-8 32 0 36 14"/>
        <circle cx="-62" cy="-52" r="14" fill="${accent}" stroke="none"/>
        <path d="M56 36l44-22M70 60l36 2" stroke-width="10"/>
      </g>`;
    case 'laurel':
      return `<g transform="translate(320 240)">
        <path fill="none" stroke="${accent}" stroke-width="16" stroke-linecap="round" d="M-86 64C-126-10-96-96-30-108M86 64C126-10 96-96 30-108"/>
        <text x="0" y="20" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="76" fill="${accent}" letter-spacing="4">SPQR</text>
      </g>`;
    case 'cross':
      return `<g fill="${accent}">
        <rect x="200" y="0" width="68" height="480"/>
        <rect x="0" y="206" width="640" height="68"/>
      </g>`;
    case 'condor':
      return `<g transform="translate(320 240)" fill="${accent}">
        <path d="M0-50l-140-44 36 48 64 16-24 60L0 68l64-38-24-60 64-16 36-48L0-50z"/>
        <circle cy="-72" r="18"/>
      </g>`;
    case 'trident':
      return `<g transform="translate(320 240)" fill="none" stroke="${accent}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 98V-88M-64-12v-48c0-20 0-20 0 0 0 60 64 60 64 60s64 0 64-60"/>
        <path d="M0-108l-16 28h32zM-64-78l-14 24h28zM64-78l-14 24h28z" fill="${accent}" stroke="none"/>
      </g>`;
    default: // star
      return `<g transform="translate(320 240)">
        <polygon fill="${accent}" points="0,-96 24,-30 92,-30 37,11 58,78 0,37 -58,78 -37,11 -92,-30 -24,-30"/>
        <circle r="110" fill="none" stroke="${accent}" stroke-width="10" opacity="0.6"/>
      </g>`;
  }
}

function buildFormableSvg(f) {
  const isCross = f.emblemMotif === 'cross';
  const isCrescent = f.emblemMotif === 'crescent';
  const bg = isCross
    ? `<rect width="640" height="480" fill="${f.color}"/>`
    : `<rect width="640" height="480" fill="${f.color}"/>
       <rect y="0" width="640" height="82" fill="${f.secondaryColor}"/>
       <rect y="398" width="640" height="82" fill="${f.secondaryColor}"/>
       <rect y="78" width="640" height="10" fill="${f.accentColor}"/>
       <rect y="392" width="640" height="10" fill="${f.accentColor}"/>`;

  const crest = isCrescent
    ? `<g transform="translate(320 240)">
        <circle cx="-16" r="84" fill="${f.accentColor}"/>
        <circle cx="14" r="68" fill="${f.color}"/>
        <polygon fill="${f.accentColor}" points="66,-28 74,-4 99,-4 79,11 87,35 66,20 45,35 53,11 33,-4 58,-4"/>
      </g>`
    : motifSvg(f.emblemMotif, f.accentColor);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
  ${bg}
  <rect x="14" y="14" width="612" height="452" fill="none" stroke="${f.accentColor}" stroke-width="6" opacity="0.35"/>
  ${crest}
</svg>
`;
}

async function main() {
  const t0 = performance.now();
  const raw = JSON.parse(readFileSync(countryJsonPath, 'utf8'));
  const entries = raw
    .filter((c) => c.iso === true || c.code === 'xk')
    .sort((a, b) => a.code.localeCompare(b.code));

  const totalNeeded = entries.length + 1 + FORMABLES.length;
  if (totalNeeded > COLS * ROWS) {
    throw new Error(`Too many flags (${totalNeeded}) for ${COLS}x${ROWS} atlas!`);
  }

  const composites = [];
  const countries = [];
  const formablesMeta = [];

  // 1. All 250 ISO countries
  for (let i = 0; i < entries.length; i++) {
    const c = entries[i];
    const code = String(c.code).toLowerCase();
    const svgPath = resolve(fiDir, `flags/4x3/${code}.svg`);
    if (!existsSync(svgPath)) throw new Error(`Missing flag SVG for ${code}: ${svgPath}`);
    const svgBuf = readFileSync(svgPath);
    const { data, info } = await sharp(svgBuf, { density: 192 })
      .resize(CELL_W, CELL_H, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pngBuf = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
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

  // 2. Playable Kurdistan (`id: 'KUR'`, `code: 'kur'`)
  const kurIndex = entries.length;
  const kurSvgBuf = readFileSync(kurSvgPath);
  const { data: kurData, info: kurInfo } = await sharp(kurSvgBuf, { density: 192 })
    .resize(CELL_W, CELL_H, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const kurPng = await sharp(kurData, { raw: { width: kurInfo.width, height: kurInfo.height, channels: 4 } }).png().toBuffer();
  composites.push({ input: kurPng, left: (kurIndex % COLS) * CELL_W, top: Math.floor(kurIndex / COLS) * CELL_H });
  countries.push({
    countryId: kurIndex + 1,
    atlasIndex: kurIndex,
    id: KURDISTAN_ID,
    code: KURDISTAN_CODE,
    name: 'Kurdistan',
    continent: 'Asia',
    region: 4,
    color: '#e5a910',
  });

  // 3. All 41 Formable Empires & Unions (atlas slots + crisp public/flags/emblems/*.svg)
  mkdirSync(emblemsDir, { recursive: true });
  let slot = kurIndex + 1;
  for (const f of FORMABLES) {
    const svg = buildFormableSvg(f);
    writeFileSync(resolve(emblemsDir, `${f.id}.svg`), svg);
    const { data, info } = await sharp(Buffer.from(svg), { density: 192 })
      .resize(CELL_W, CELL_H, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pngBuf = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
    composites.push({ input: pngBuf, left: (slot % COLS) * CELL_W, top: Math.floor(slot / COLS) * CELL_H });
    formablesMeta.push({ id: f.id, name: f.name, atlasIndex: slot, color: f.color });
    slot++;
  }

  mkdirSync(dirname(outPngPath), { recursive: true });
  await sharp({
    create: { width: ATLAS_W, height: ATLAS_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outPngPath);

  writeFileSync(
    outJsonPath,
    JSON.stringify({
      version: 2,
      width: ATLAS_W,
      height: ATLAS_H,
      cols: COLS,
      rows: ROWS,
      cellW: CELL_W,
      cellH: CELL_H,
      count: countries.length,
      formableCount: formablesMeta.length,
      regionNames: REGION_NAMES,
      countries,
      formables: formablesMeta,
    }),
  );

  const ms = (performance.now() - t0).toFixed(0);
  console.log(`Flag atlas generated: ${countries.length} countries (incl. KUR) + ${formablesMeta.length} formables in ${COLS}x${ROWS} (${ATLAS_W}x${ATLAS_H}) in ${ms} ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
