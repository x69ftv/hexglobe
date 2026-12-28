#!/usr/bin/env node
/**
 * Generates a 3x denser (~248,000–255,000 land tiles) Goldberg icosahedral hex globe
 * mapped to 251 countries (250 ISO + accurate 4-part Kurdistan `KUR`) and 2,150+ provinces.
 *
 * Outputs compact binary/JSON datasets:
 *   - public/data/world-meta.json       (version 6: countries, provinces, avgHexRadius)
 *   - public/data/world-grid.bin        (HXGB header + latInt16, lngInt16, countryU16, provU16, valU8, regU8)
 *   - public/data/country-borders.bin   (HXBD header + Int16 countrySegments & provinceSegments)
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature } from 'topojson-client';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { KURDISTAN_CODE, KURDISTAN_ID } from '../shared/formables.js';

// Goldberg(292, 0) = 10*292^2 + 2 = 852,642 global hexes -> ~248k-258k land tiles (fits 512x512 = 262,144 DataTexture!)
const FREQ = 294;
const D2R = Math.PI / 180;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const topoPath = resolve(root, 'node_modules/world-atlas/countries-50m.json');
const atlasJsonPath = resolve(root, 'public/data/flag-atlas.json');
const outMetaPath = resolve(root, 'public/data/world-meta.json');
const outGridPath = resolve(root, 'public/data/world-grid.bin');
const outBordersPath = resolve(root, 'public/data/country-borders.bin');

export const REGION_NAMES = [
  'North America', 'South America', 'Europe', 'Africa', 'Asia', 'Oceania', 'Antarctica',
];

const NAME_TO_ISO = {
  'united states of america': 'us', 'usa': 'us', 'united states': 'us',
  'dem rep congo': 'cd', 'democratic republic of the congo': 'cd',
  'congo': 'cg', 'republic of the congo': 'cg',
  'central african rep': 'cf', 's sudan': 'ss', 'south sudan': 'ss',
  'bosnia and herz': 'ba', 'dominican rep': 'do', 'eq guinea': 'gq',
  'falkland is': 'fk', 'fr s antarctic lands': 'tf', 'macedonia': 'mk',
  'north macedonia': 'mk', 'n cyprus': 'cy', 'palestine': 'ps',
  'solomon is': 'sb', 'somaliland': 'so', 'eswatini': 'sz', 'swaziland': 'sz',
  'w sahara': 'eh', 'western sahara': 'eh', 'cote d ivoire': 'ci',
  'czechia': 'cz', 'czech republic': 'cz', 'taiwan': 'tw',
  'south korea': 'kr', 'north korea': 'kp', 'russia': 'ru', 'iran': 'ir',
  'syria': 'sy', 'venezuela': 've', 'bolivia': 'bo', 'tanzania': 'tz',
  'vietnam': 'vn', 'laos': 'la', 'brunei': 'bn', 'moldova': 'md',
  'micronesia': 'fm', 'marshall is': 'mh', 'st vin and gren': 'vc',
  'saint vincent and the grenadines': 'vc', 'antigua and barb': 'ag',
  'st kitts and nevis': 'kn', 'sao tome and principe': 'st',
  'cabo verde': 'cv', 'cape verde': 'cv', 'vatican': 'va', 'holy see': 'va',
  'cayman is': 'ky', 'british virgin is': 'vg', 'u s virgin is': 'vi',
  'us virgin is': 'vi', 'turks and caicos is': 'tc', 'cook is': 'ck',
  'faeroe is': 'fo', 'faroe islands': 'fo', 'aland': 'ax',
  'heard i and mcdonald is': 'hm', 's geo and the is': 'gs',
  'south georgia and the south sandwich islands': 'gs',
  'indian ocean ter': 'io', 'br indian ocean ter': 'io',
  'st barthelemy': 'bl', 'st martin': 'mf', 'sint maarten': 'sx',
  'curacao': 'cw', 'fr polynesia': 'pf', 'n mariana is': 'mp',
  'wallis and futuna is': 'wf', 'wallis and futuna': 'wf',
  'saint helena': 'sh', 'pitcairn is': 'pn', 'st pierre and miquelon': 'pm',
  'kosovo': 'xk', 'antarctica': 'aq', 'myanmar': 'mm', 'burma': 'mm',
  'timor leste': 'tl', 'east timor': 'tl', 'turkmenistan': 'tm',
  'gambia': 'gm', 'bahamas': 'bs', 'ashmore and cartier is': 'au',
  'siachen glacier': 'in', 's africa': 'za', 'u k': 'gb', 'united kingdom': 'gb',
  'n z': 'nz', 'new zealand': 'nz', 'new caledonia': 'nc', 'puerto rico': 'pr',
  'greenland': 'gl', 'guam': 'gu', 'american samoa': 'as', 'isle of man': 'im',
  'jersey': 'je', 'guernsey': 'gg', 'gibraltar': 'gi', 'bermuda': 'bm',
  'aruba': 'aw', 'anguilla': 'ai', 'montserrat': 'ms', 'niue': 'nu',
  'norfolk island': 'nf', 'hong kong': 'hk', 'macao': 'mo', 'macau': 'mo',
  'turkmen': 'tm', 'turkiye': 'tr', 'turkey': 'tr', 'coral sea is': 'au',
  'spratly is': 'ph', 'paracel is': 'vn', 'usnb guantanamo bay': 'cu',
  'akrotiri': 'cy', 'dhekelia': 'cy', 'scarborough reef': 'ph',
  'serranilla bank': 'co', 'bajo nuevo bank': 'co', 'clipperton i': 'fr',
  'cypriot u n buffer zone': 'cy', 'bir tawil': 'eg', 'baikonur': 'kz',
};

const FALLBACK_COORDS = {
  bq: [12.2, -68.26], bv: [-54.42, 3.36], cc: [-12.16, 96.87], cx: [-10.45, 105.69],
  gf: [3.93, -53.12], gi: [36.14, -5.35], gp: [16.26, -61.55], mq: [14.64, -61.02],
  re: [-21.11, 55.54], sj: [78.22, 15.65], tk: [-9.2, -171.85], tv: [-7.11, 177.65],
  um: [19.28, 166.65], yt: [-12.83, 45.17], kur: [37.7, 43.2],
};

const REGION_CENTER = [[39, -98], [-15, -58], [50, 14], [6, 20], [34, 92], [-22, 134], [-82, 0]];

/**
 * Accurate multi-vertex geographic polygons for all 4 parts of Kurdistan:
 * - Bashur (Southern): Duhok, Erbil, Sulaymaniyah, Halabja, Kirkuk, Sinjar, Makhmour, Khanaqin
 * - Bakur (Northern): Diyarbakır, Van, Hakkâri, Şırnak, Mardin, Batman, Siirt, Bitlis, Muş, Ağrı, Iğdır, Kars, Ardahan, Bingöl, Tunceli, Elazığ, Şanlıurfa, Adıyaman, Malatya
 * - Rojhelat (Eastern): West Azerbaijan (Urmia, Mahabad, Bukan, Piranshahr, Sardasht, Salmas, Khoy, Maku), Kurdistan Prov, Kermanshah Prov, Ilam Prov
 * - Rojava (Western): Al-Hasakah (Qamishli, Hasakah, Derik, Ras al-Ayn), northern Raqqa (Tell Abyad), northern Aleppo (Kobani, Afrin)
 */
const KURDISTAN_PART_POLYS = [
  {
    part: 'bakur',
    geom: {
      type: 'Polygon',
      coordinates: [[
        [37.45, 38.55], // Malatya west
        [37.85, 39.05],
        [38.75, 39.38], // Tunceli / Dersim north
        [39.85, 39.65], // Bingol north
        [41.05, 39.95], // Mus/Erzurum border
        [42.15, 40.82], // Kars / Ardahan west
        [42.72, 41.32], // Ardahan north
        [43.45, 41.12], // Ardahan / Kars east
        [43.78, 40.25], // Kars east
        [44.62, 39.92], // Igdir east
        [44.82, 39.68], // Agri / Ararat
        [44.45, 39.12], // Agri south
        [44.52, 38.35], // Van east
        [44.82, 37.38], // Hakkari east
        [44.28, 37.05], // Hakkari south
        [43.45, 37.22], // Sirnak / Duhok border
        [42.38, 37.14], // Cizre / Sirnak
        [41.22, 37.06], // Mardin / Nusaybin
        [39.92, 36.84], // Sanliurfa / Viransehir
        [38.45, 36.85], // Sanliurfa south
        [37.72, 37.15], // Adiyaman south-west
        [37.35, 37.78], // Adiyaman / Malatya west
        [37.45, 38.55],
      ]],
    },
  },
  {
    part: 'bashur',
    geom: {
      type: 'Polygon',
      coordinates: [[
        [41.52, 36.38], // Sinjar west
        [42.08, 36.22], // Sinjar south
        [42.82, 36.65], // Duhok / Mosul corridor
        [43.38, 36.02], // Makhmour west
        [43.62, 35.42], // Kirkuk west
        [44.32, 34.72], // Tuz Khurmatu / Kirkuk south
        [45.12, 34.25], // Khanaqin / N. Diyala south
        [45.68, 34.48], // Khanaqin east
        [46.08, 35.12], // Halabja east
        [46.15, 35.88], // Sulaymaniyah east
        [45.32, 36.68], // Erbil / Soran east
        [44.78, 37.18], // Barzan / Hakkari border
        [43.45, 37.24], // Amadiya / Duhok north
        [42.38, 37.16], // Zakho north
        [42.18, 36.75], // Sinjar/Duhok border
        [41.52, 36.38],
      ]],
    },
  },
  {
    part: 'rojava',
    geom: {
      type: 'Polygon',
      coordinates: [[
        [36.52, 36.42], // Afrin south-west
        [36.98, 36.48], // Afrin east
        [37.15, 36.82], // Afrin north
        [37.98, 36.88], // Kobani west
        [38.58, 36.62], // Kobani south
        [39.02, 36.56], // Tell Abyad (N. Raqqa)
        [39.58, 36.66], // Tell Abyad east
        [40.15, 36.46], // Ras al-Ayn south
        [40.52, 36.18], // Al-Hasakah south-west
        [41.32, 36.32], // Al-Hasakah / Sinjar east
        [41.92, 36.68], // Al-Malikiyah / Derik south
        [42.38, 37.10], // Derik / Tigris tri-point
        [41.22, 37.06], // Qamishli north
        [39.92, 36.84], // Ras al-Ayn north
        [38.45, 36.88], // Kobani north
        [37.38, 36.85],
        [36.52, 36.78], // Afrin north-west
        [36.52, 36.42],
      ]],
    },
  },
  {
    part: 'rojhelat',
    geom: {
      type: 'Polygon',
      coordinates: [[
        [44.18, 39.42], // Maku north-west
        [44.82, 39.42], // Maku east
        [45.18, 38.68], // Khoy east
        [45.12, 37.92], // Salmas / Urmia east
        [45.65, 37.18], // Urmia / Mahabad east
        [46.32, 36.68], // Bukan / Miandoab east
        [47.55, 36.22], // Bijar north-east
        [48.18, 35.58], // Qorveh east
        [47.92, 34.48], // Kermanshah east (Kangavar)
        [47.62, 33.48], // Ilam east
        [47.18, 32.58], // Ilam south-east
        [46.12, 33.18], // Ilam south-west (Mehran)
        [45.62, 34.28], // Kermanshah west (Qasr-e Shirin)
        [46.08, 35.12], // Marivan / Halabja border
        [45.62, 35.92], // Baneh / Sardasht
        [45.02, 36.68], // Piranshahr
        [44.78, 37.28], // Oshnavieh
        [44.52, 38.35], // Urmia west
        [44.18, 39.42],
      ]],
    },
  },
];

const KURDISTAN_PART_LABELS = {
  bakur: [
    ['Amed (Diyarbakir)', 37.92, 40.23],
    ['Van', 38.49, 43.38],
    ['Hakkari', 37.57, 43.74],
    ['Sirnak', 37.52, 42.46],
    ['Mardin', 37.31, 40.73],
    ['Batman & Siirt', 37.92, 41.45],
    ['Bitlis & Mus', 38.68, 41.78],
    ['Agri & Igdir', 39.72, 43.35],
    ['Kars & Ardahan', 40.75, 42.95],
    ['Bingol', 38.89, 40.50],
    ['Dersim (Tunceli)', 39.11, 39.55],
    ['Elazig', 38.67, 39.22],
    ['Sanliurfa', 37.16, 38.79],
    ['Adiyaman', 37.76, 38.28],
    ['Malatya', 38.35, 38.31],
  ],
  bashur: [
    ['Duhok', 36.87, 42.99],
    ['Erbil', 36.19, 44.01],
    ['Sulaymaniyah', 35.56, 45.44],
    ['Halabja', 35.18, 45.99],
    ['Kirkuk', 35.47, 44.39],
    ['Sinjar', 36.32, 41.88],
    ['Makhmour', 35.78, 43.58],
    ['Khanaqin', 34.35, 45.39],
  ],
  rojava: [
    ['Qamishli', 37.05, 41.22],
    ['Al-Hasakah', 36.50, 40.75],
    ['Derik (Al-Malikiyah)', 37.18, 42.14],
    ['Ras al-Ayn', 36.85, 40.07],
    ['Tell Abyad', 36.70, 38.96],
    ['Kobani', 36.89, 38.35],
    ['Afrin', 36.51, 36.87],
  ],
  rojhelat: [
    ['Urmia', 37.55, 45.08],
    ['Mahabad & Bukan', 36.64, 45.95],
    ['Piranshahr & Sardasht', 36.45, 45.28],
    ['Salmas & Khoy', 38.45, 44.90],
    ['Maku', 39.29, 44.51],
    ['Sanandaj', 35.31, 46.99],
    ['Saqqez & Baneh', 36.12, 46.08],
    ['Marivan', 35.52, 46.18],
    ['Qorveh & Bijar', 35.65, 47.68],
    ['Kermanshah', 34.32, 47.07],
    ['Ilam', 33.64, 46.42],
  ],
};

const VALUE_HOTSPOTS = [
  [50.8, 4.4, 9.0, 0.92], [48.5, 10.5, 8.5, 0.85], [52.5, 13.4, 7.0, 0.72], [41.9, 12.5, 7.5, 0.62],
  [40.4, -3.7, 7.0, 0.56], [55.7, 12.6, 6.5, 0.55], [48.2, 16.4, 6.5, 0.6],
  [40.7, -74.0, 9.0, 0.95], [34.0, -118.2, 8.5, 0.86], [41.9, -87.6, 8.5, 0.72],
  [29.8, -95.4, 7.0, 0.6], [25.8, -80.2, 5.5, 0.6], [45.5, -73.6, 6.0, 0.58],
  [35.7, 139.7, 7.5, 0.98], [37.5, 127.0, 5.0, 0.92], [31.2, 121.5, 8.5, 0.92],
  [22.3, 114.2, 7.5, 0.9], [39.9, 116.4, 7.5, 0.8], [25.0, 121.5, 4.0, 0.85], [1.35, 103.8, 5.5, 0.85],
  [28.6, 77.2, 8.5, 0.68], [19.1, 72.9, 7.0, 0.65], [13.7, 100.5, 7.5, 0.5],
  [-6.2, 106.8, 6.5, 0.52], [14.6, 121.0, 5.5, 0.45],
  [30.0, 31.2, 5.5, 0.55], [41.0, 29.0, 7.0, 0.56], [25.2, 55.3, 5.5, 0.58], [37.0, 44.0, 5.5, 0.54],
  [6.5, 3.4, 6.0, 0.48], [-26.2, 28.0, 6.0, 0.45], [55.7, 37.6, 7.5, 0.58], [50.4, 30.5, 6.5, 0.4],
  [-23.5, -46.6, 7.5, 0.65], [-34.6, -58.4, 6.5, 0.55], [19.4, -99.1, 6.5, 0.55], [-33.9, 151.2, 6.0, 0.62],
];

const VALUE_DAMPENERS = [
  [23.5, 11.0, 18.0, 0.55], [64.0, 108.0, 26.0, 0.65], [73.0, -40.0, 16.0, 0.7],
  [66.0, -108.0, 18.0, 0.6], [-25.0, 133.0, 14.0, 0.55], [-80.0, 0.0, 25.0, 0.8],
  [33.0, 88.0, 10.0, 0.5], [-3.5, -62.0, 12.0, 0.4], [21.0, 48.0, 8.5, 0.45],
];

function computeLandValue(lat, lng) {
  let score = 1.02;
  const absLat = Math.abs(lat);
  if (absLat > 62) score -= 0.15;
  else if (absLat >= 22 && absLat <= 56) score += 0.12;
  let boost = 0;
  for (let i = 0; i < VALUE_HOTSPOTS.length; i++) {
    const [hl, hg, rad, b] = VALUE_HOTSPOTS[i];
    const dLat = lat - hl;
    let dLng = Math.abs(lng - hg);
    if (dLng > 180) dLng = 360 - dLng;
    const d2 = dLat * dLat + dLng * dLng;
    const r2 = rad * rad;
    if (d2 < r2 * 4) {
      const v = b * Math.exp(-d2 / (r2 * 0.72));
      if (v > boost) boost = v + boost * 0.15;
    }
  }
  score += Math.min(0.95, boost);
  for (let i = 0; i < VALUE_DAMPENERS.length; i++) {
    const [dl, dg, rad, pen] = VALUE_DAMPENERS[i];
    const dLat = lat - dl;
    let dLng = Math.abs(lng - dg);
    if (dLng > 180) dLng = 360 - dLng;
    const d2 = dLat * dLat + dLng * dLng;
    const r2 = rad * rad;
    if (d2 < r2 * 2.2) score -= pen * Math.exp(-d2 / r2);
  }
  return Math.max(10, Math.min(20, Math.round(score * 10)));
}

const MAJOR_PROVINCES = {
  de: [['Bavaria', 48.8, 11.4], ['North Rhine', 51.4, 7.5], ['Brandenburg', 52.5, 13.4], ['Lower Saxony', 52.8, 9.6], ['Baden', 48.6, 9.0], ['Saxony', 51.0, 13.6], ['Hesse', 50.6, 9.0], ['Holstein', 54.2, 9.8], ['Mecklenburg', 53.6, 12.2], ['Thuringia', 50.9, 11.0], ['Rhineland', 49.9, 7.4], ['Swabia', 48.4, 10.4]],
  fr: [['Île-de-France', 48.8, 2.3], ['Brittany', 48.2, -2.9], ['Normandy', 49.2, 0.2], ['Aquitaine', 44.8, -0.5], ['Provence', 43.9, 5.8], ['Auvergne', 45.7, 3.1], ['Burgundy', 47.3, 4.8], ['Grand Est', 48.7, 6.2], ['Occitanie', 43.6, 1.5], ['Loire', 47.3, -0.5], ['Picardy', 49.9, 2.5], ['Champagne', 48.9, 4.3], ['Savoy', 45.6, 6.4]],
  us: [['California', 36.7, -119.4], ['Pacific NW', 46.2, -121.0], ['Alaska', 64.2, -152.0], ['Southwest', 34.0, -111.5], ['Mountain West', 43.0, -110.5], ['Great Plains', 41.5, -100.0], ['Texas', 31.2, -98.5], ['Midwest', 41.8, -88.5], ['Great Lakes', 44.5, -84.5], ['Southeast', 33.2, -84.0], ['Florida', 27.8, -81.6], ['Appalachia', 38.0, -81.0], ['Mid-Atlantic', 40.3, -75.5], ['New England', 43.8, -71.0], ['Gulf Coast', 30.8, -91.5], ['Dakotas', 46.8, -100.8]],
  tr: [['Marmara', 40.8, 28.5], ['Thrace', 41.3, 27.0], ['Aegean', 38.4, 28.0], ['Cappadocia', 38.6, 34.8], ['Ankara', 39.9, 32.8], ['Konya', 37.8, 32.5], ['Mediterranean', 37.0, 31.2], ['Cilicia', 37.0, 35.4], ['West Black Sea', 41.4, 32.5], ['Pontus', 41.0, 38.0], ['Erzurum', 40.0, 41.2], ['Sivas', 39.7, 37.0]],
  iq: [['Baghdad', 33.3, 44.4], ['Anbar', 33.2, 41.5], ['Nineveh', 36.0, 42.3], ['Diyala', 33.6, 44.8], ['Babylon', 32.5, 44.4], ['Najaf', 31.5, 44.0], ['Muthanna', 30.2, 44.8], ['Dhi Qar', 31.1, 46.2], ['Basra', 30.4, 47.7], ['Wasit', 32.5, 45.8], ['Maysan', 31.8, 47.2], ['Salah ad-Din', 34.5, 43.6]],
  ir: [['Tehran', 35.7, 51.4], ['Tabriz', 38.1, 46.8], ['Gilan', 37.2, 49.6], ['Mazandaran', 36.5, 52.8], ['Khorasan', 36.2, 59.0], ['Isfahan', 32.6, 51.6], ['Yazd', 31.9, 54.4], ['Khuzestan', 31.3, 48.7], ['Fars', 29.6, 52.5], ['Kerman', 30.3, 57.0], ['Sistan', 28.5, 60.8], ['Hormozgan', 27.2, 56.3], ['Bushehr', 28.9, 50.8], ['Loristan', 33.4, 48.4], ['Semnan', 35.6, 54.2], ['Qom', 34.6, 50.9]],
  sy: [['Damascus', 33.5, 36.3], ['Aleppo', 36.0, 37.1], ['Homs', 34.7, 37.6], ['Hama', 35.2, 36.8], ['Latakia', 35.5, 35.8], ['Idlib', 35.9, 36.6], ['Deir ez-Zor', 35.1, 40.2], ['Raqqa', 35.9, 39.0], ['Daraa', 32.6, 36.1], ['Palmyra', 34.6, 38.4]],
  gb: [['Scotland', 56.8, -4.2], ['Northern England', 54.6, -2.0], ['Midlands', 52.6, -1.6], ['Wales', 52.3, -3.7], ['London & SE', 51.4, -0.1], ['Southwest', 50.8, -3.8], ['Ulster', 54.6, -6.6]],
  it: [['Lombardy', 45.6, 9.5], ['Piedmont', 45.0, 7.8], ['Veneto', 45.6, 11.9], ['Tuscany', 43.4, 11.1], ['Lazio', 41.9, 12.6], ['Campania', 40.8, 14.8], ['Sicily', 37.6, 14.0], ['Sardinia', 40.0, 9.0], ['Apulia', 41.1, 16.5], ['Emilia', 44.5, 11.0]],
  es: [['Catalonia', 41.6, 1.8], ['Andalusia', 37.4, -4.6], ['Castile', 41.4, -4.0], ['Madrid', 40.4, -3.7], ['Galicia', 42.8, -8.0], ['Valencia', 39.5, -0.6], ['Aragon', 41.5, -0.9], ['Extremadura', 39.1, -6.2], ['Basque', 43.0, -2.6]],
  jp: [['Hokkaido', 43.2, 142.8], ['Tohoku', 39.0, 140.8], ['Kanto', 35.8, 139.6], ['Chubu', 36.2, 137.5], ['Kansai', 34.7, 135.5], ['Chugoku', 35.0, 132.8], ['Kyushu', 32.8, 130.8]],
  cn: [['Manchuria', 45.5, 126.0], ['North China', 39.5, 116.5], ['Shandong', 36.5, 118.5], ['Yangtze', 31.2, 120.5], ['Guangdong', 23.2, 113.5], ['Sichuan', 30.6, 103.5], ['Yunnan', 25.0, 101.5], ['Tibet', 31.5, 88.5], ['Xinjiang', 41.5, 84.5], ['Inner Mongolia', 42.5, 112.0]],
  ru: [['Moscow', 55.8, 37.6], ['St. Petersburg', 59.9, 31.0], ['Volga', 53.2, 48.0], ['Caucasus', 44.5, 43.0], ['Urals', 58.0, 60.5], ['W. Siberia', 60.5, 76.0], ['Central Siberia', 63.0, 96.0], ['Yakutia', 64.5, 129.0], ['Far East', 50.0, 136.0], ['Kamchatka', 57.0, 159.0]],
};

function normName(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function regionOf(lat, lng) {
  if (lat < -56) return 6;
  if (lng < -25 || (lat > 67.5 && lng < -10)) return lat > 13 || (lat > 7 && lng < -77) ? 0 : 1;
  if ((lng > 110 && lat < -9) || (lng > 140 && lat < 0) || ((lng > 150 || lng < -150) && lat < 30)) return 5;
  if (lat > 36 && lng < 60) {
    if (lng > 26 && lat < 42) return 4;
    if (lng > 45 && lat < 50) return 4;
    return 2;
  }
  if (lat > 34.8 && lng > 23 && lng < 26.5) return 2;
  if (lat < 37.5 && lng < 52) {
    const redSeaLng = 43.3 - 0.624 * (lat - 12.6);
    if (lat > 12 && lng > redSeaLng) return 4;
    if (lat > 29.5 && lng > 34.2) return 4;
    return 3;
  }
  return 4;
}

function ringBBox(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

function ringAbsArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(area) * 0.5;
}

function ringCentroid(ring) {
  let x = 0, y = 0, n = ring.length;
  if (n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]) n--;
  if (n === 0) return [0, 0];
  for (let i = 0; i < n; i++) { x += ring[i][0]; y += ring[i][1]; }
  return [y / n, x / n];
}

function hasAntimeridianJump(ring) {
  for (let i = 1; i < ring.length; i++) if (Math.abs(ring[i][0] - ring[i - 1][0]) > 120) return true;
  return false;
}

function round2(n) { return Math.round(n * 100) / 100; }

function loadPolygons(topo, countries) {
  const codeToIdx = new Map();
  const nameToIdx = new Map();
  for (let i = 0; i < countries.length; i++) {
    codeToIdx.set(countries[i].code, i);
    nameToIdx.set(normName(countries[i].name), i);
  }
  const resolveCountryIdx = (rawName) => {
    const n = normName(rawName);
    if (NAME_TO_ISO[n] && codeToIdx.has(NAME_TO_ISO[n])) return codeToIdx.get(NAME_TO_ISO[n]);
    if (nameToIdx.has(n)) return nameToIdx.get(n);
    for (const [k, idx] of nameToIdx.entries()) {
      if (k.length > 4 && (n.startsWith(k) || k.startsWith(n))) return idx;
    }
    return -1;
  };

  const fc = feature(topo, topo.objects.countries);
  const features = fc.type === 'FeatureCollection' ? fc.features : [fc];
  const polygons = [];
  const bestArea = new Float64Array(countries.length).fill(-1);
  const hasCoords = new Uint8Array(countries.length);

  for (const f of features) {
    const g = f.geometry;
    if (!g) continue;
    const rawPolys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const countryIdx = resolveCountryIdx(String(f.properties?.name || '').trim());
    if (countryIdx < 0) continue;

    for (const coords of rawPolys) {
      if (!coords || !coords[0] || coords[0].length < 3) continue;
      const outer = coords[0];
      const b = ringBBox(outer);
      if (coords.length > 1 && Math.abs(b[3] - b[1]) < 0.05 && b[1] < -89) {
        const coast = coords[1];
        const cb = ringBBox(coast);
        const area = ringAbsArea(coast);
        if (area > bestArea[countryIdx]) {
          bestArea[countryIdx] = area;
          const [rawLat, rawLng] = ringCentroid(coast);
          countries[countryIdx].lat = round2(rawLat);
          countries[countryIdx].lng = round2(rawLng);
          hasCoords[countryIdx] = 1;
        }
        const openCoast = coast.slice(0, -1);
        const lastPt = openCoast[openCoast.length - 1];
        const closedCoast = [...openCoast, [180, lastPt[1]], [180, -90], [-180, -90], openCoast[0]];
        polygons.push({ countryIdx, bbox: [-180, -90, 180, cb[3]], geom: { type: 'Polygon', coordinates: [closedCoast] } });
        continue;
      }
      if (hasAntimeridianJump(outer)) {
        const shiftedCoords = coords.map((ring) => ring.map(([x, y]) => [x < 0 ? x + 360 : x, y]));
        const shiftedOuter = shiftedCoords[0];
        const area = ringAbsArea(shiftedOuter);
        if (area > bestArea[countryIdx]) {
          bestArea[countryIdx] = area;
          const [rawLat, rawLng] = ringCentroid(outer);
          countries[countryIdx].lat = round2(rawLat);
          countries[countryIdx].lng = round2(rawLng);
          hasCoords[countryIdx] = 1;
        }
        polygons.push({ countryIdx, bbox: ringBBox(shiftedOuter), geom: { type: 'Polygon', coordinates: shiftedCoords }, shifted360: true });
        continue;
      }
      const area = ringAbsArea(outer);
      if (area > bestArea[countryIdx]) {
        bestArea[countryIdx] = area;
        const [rawLat, rawLng] = ringCentroid(outer);
        countries[countryIdx].lat = round2(rawLat);
        countries[countryIdx].lng = round2(rawLng);
        hasCoords[countryIdx] = 1;
      }
      polygons.push({ countryIdx, bbox: b, geom: { type: 'Polygon', coordinates: coords } });
    }
  }

  for (let i = 0; i < countries.length; i++) {
    if (!hasCoords[i]) {
      const fb = FALLBACK_COORDS[countries[i].code] ?? REGION_CENTER[countries[i].region] ?? [0, 0];
      countries[i].lat = fb[0];
      countries[i].lng = fb[1];
    }
  }
  return polygons;
}

function buildSpatialGrid(polygons) {
  const cellSize = 4;
  const cols = Math.ceil(360 / cellSize);
  const rows = Math.ceil(180 / cellSize);
  const buckets = Array.from({ length: cols * rows }, () => []);
  const add = (p, x0, x1, y0, y1) => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((x0 + 180) / cellSize)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((x1 + 180) / cellSize)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((y0 + 90) / cellSize)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((y1 + 90) / cellSize)));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) buckets[r * cols + c].push(p);
  };
  for (const p of polygons) {
    const [x0, y0, x1, y1] = p.bbox;
    if (p.shifted360) {
      if (x0 < 180) add(p, x0, Math.min(180, x1), y0, y1);
      if (x1 > 180) add(p, Math.max(-180, x0 - 360), x1 - 360, y0, y1);
    } else add(p, x0, x1, y0, y1);
  }
  return (lat, lng) => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor((lng + 180) / cellSize)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor((lat + 90) / cellSize)));
    return buckets[r * cols + c];
  };
}

function findKurdistanPart(lat, lng, baseCode) {
  if (baseCode !== 'tr' && baseCode !== 'iq' && baseCode !== 'sy' && baseCode !== 'ir') return null;
  if (lat < 32.4 || lat > 41.5 || lng < 36.4 || lng > 48.3) return null;
  const part = baseCode === 'tr' ? 'bakur' : baseCode === 'iq' ? 'bashur' : baseCode === 'sy' ? 'rojava' : 'rojhelat';
  const poly = KURDISTAN_PART_POLYS.find((p) => p.part === part);
  return poly && booleanPointInPolygon([lng, lat], poly.geom) ? part : null;
}

/** Builds a clean Goldberg icosahedron point cloud (FREQ subdivisions per face) with deduped land tiles. */
function generateIcosahedronLand(freq, countries, getCandidates, kurCountryIdx) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const rawVerts = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });

  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  // Quantized xyz key dedups shared icosahedron edges/corners cleanly.
  const seen = new Set();
  const lats = [];
  const lngs = [];
  const countryIdxs = [];
  const kurParts = [];
  const values = [];
  const regions = [];
  const countryTileCounts = new Int32Array(countries.length);
  const kurPartCounts = { bakur: 0, bashur: 0, rojava: 0, rojhelat: 0 };

  for (let f = 0; f < 20; f++) {
    const [ia, ib, ic] = faces[f];
    const A = rawVerts[ia], B = rawVerts[ib], C = rawVerts[ic];
    for (let i = 0; i <= freq; i++) {
      // Skip duplicated edges on subsequent faces via fast quantized hash
      const u = i / freq;
      for (let j = 0; j <= freq - i; j++) {
        const v = j / freq;
        const w = 1 - u - v;
        let x = A[0] * w + B[0] * u + C[0] * v;
        let y = A[1] * w + B[1] * u + C[1] * v;
        let z = A[2] * w + B[2] * u + C[2] * v;
        const len = Math.hypot(x, y, z) || 1;
        x /= len; y /= len; z /= len;

        // Only edge/corner vertices (i==0 || j==0 || i+j==freq) can ever duplicate across faces
        if (i === 0 || j === 0 || i + j === freq) {
          const qk = `${Math.round(x * 16000)},${Math.round(y * 16000)},${Math.round(z * 16000)}`;
          if (seen.has(qk)) continue;
          seen.add(qk);
        }

        const lat = Math.asin(Math.max(-1, Math.min(1, y))) / D2R;
        const lng = Math.atan2(-z, x) / D2R;
        const cands = getCandidates(lat, lng);
        if (!cands.length) continue;

        for (let k = 0; k < cands.length; k++) {
          const p = cands[k];
          const [x0, y0, x1, y1] = p.bbox;
          const testLng = p.shifted360 && lng < 0 ? lng + 360 : lng;
          if (testLng < x0 || testLng > x1 || lat < y0 || lat > y1) continue;
          if (booleanPointInPolygon([testLng, lat], p.geom)) {
            const baseCode = countries[p.countryIdx].code;
            const kp = findKurdistanPart(lat, lng, baseCode);
            const finalCi = kp ? kurCountryIdx : p.countryIdx;
            if (kp) kurPartCounts[kp]++;
            lats.push(lat);
            lngs.push(lng);
            countryIdxs.push(finalCi);
            kurParts.push(kp || '');
            values.push(computeLandValue(lat, lng));
            regions.push(regionOf(lat, lng));
            countryTileCounts[finalCi]++;
            break;
          }
        }
      }
    }
  }

  // Guarantee at least 1 tile for every microstate
  for (let ci = 0; ci < countries.length; ci++) {
    if (countryTileCounts[ci] > 0) continue;
    const c = countries[ci];
    if (c.lat === 0 && c.lng === 0) continue;
    lats.push(c.lat);
    lngs.push(c.lng);
    countryIdxs.push(ci);
    kurParts.push('');
    values.push(computeLandValue(c.lat, c.lng));
    regions.push(c.region);
    countryTileCounts[ci]++;
  }

  return { lats, lngs, countryIdxs, kurParts, values, regions, countryTileCounts, kurPartCounts };
}

function compassName(lat, lng, avgLat, avgLng, countryName, idx, total) {
  if (total === 1) return countryName;
  const dy = lat - avgLat, dx = lng - avgLng;
  const ang = Math.atan2(dy, dx) / D2R;
  if (Math.hypot(dy, dx) < 0.7) return `Central ${countryName}`;
  let dir = 'Central';
  if (ang >= -22.5 && ang < 22.5) dir = 'Eastern';
  else if (ang >= 22.5 && ang < 67.5) dir = 'Northeastern';
  else if (ang >= 67.5 && ang < 112.5) dir = 'Northern';
  else if (ang >= 112.5 && ang < 157.5) dir = 'Northwestern';
  else if (ang >= -67.5 && ang < -22.5) dir = 'Southeastern';
  else if (ang >= -112.5 && ang < -67.5) dir = 'Southern';
  else if (ang >= -157.5 && ang < -112.5) dir = 'Southwestern';
  else dir = 'Western';
  return total > 8 ? `${dir} ${countryName} ${idx + 1}` : `${dir} ${countryName}`;
}

/** Keeps province counts clean (~2,200 worldwide) proportionally scaled to 250k tiles. */
function targetProvinceCount(k) {
  if (k <= 8) return 1;
  if (k <= 24) return 2;
  if (k <= 65) return Math.min(4, Math.ceil(k / 16));
  if (k <= 210) return Math.min(9, Math.ceil(k / 24));
  if (k <= 900) return Math.min(20, Math.ceil(k / 45));
  if (k <= 4500) return Math.min(38, Math.ceil(k / 110));
  return Math.min(62, Math.ceil(k / 290));
}

function assignProvincesFast(lats, lngs, countryIdxs, kurParts, values, countries) {
  const n = lats.length;
  const provinceIndices = new Uint16Array(n);
  const provinces = [];
  const byCountry = Array.from({ length: countries.length }, () => []);
  for (let i = 0; i < n; i++) byCountry[countryIdxs[i]].push(i);

  const assignGroup = (tiles, ci, country, presets, desired, partOverride) => {
    if (!tiles.length) return;
    const count = Math.min(desired, tiles.length);
    if (count <= 1) {
      const pid = provinces.length;
      let latS = 0, lngS = 0, valS = 0;
      for (const ti of tiles) { provinceIndices[ti] = pid; latS += lats[ti]; lngS += lngs[ti]; valS += values[ti]; }
      const pLat = latS / tiles.length, pLng = lngS / tiles.length;
      const pv = { id: pid, countryIdx: ci, name: presets?.[0]?.[0] ?? country.name, tiles: tiles.length, avgValue: round2(valS / tiles.length / 10), lat: round2(pLat), lng: round2(pLng), centerTile: tiles[0] };
      if (partOverride) pv.part = partOverride;
      provinces.push(pv);
      return;
    }

    // Build deterministic seed coordinates (named presets first, then farthest-point sampling)
    const seeds = [];
    if (presets && presets.length) {
      for (let p = 0; p < Math.min(count, presets.length); p++) {
        seeds.push({ name: presets[p][0], lat: presets[p][1], lng: presets[p][2] });
      }
    }
    if (seeds.length < count) {
      const step = Math.max(1, Math.floor(tiles.length / (count - seeds.length + 1)));
      for (let s = seeds.length; s < count; s++) {
        const ti = tiles[(s * step) % tiles.length];
        seeds.push({ name: null, lat: lats[ti], lng: lngs[ti] });
      }
    }

    const basePid = provinces.length;
    const pSums = seeds.map(() => ({ count: 0, lat: 0, lng: 0, val: 0, first: -1 }));
    for (let k = 0; k < tiles.length; k++) {
      const ti = tiles[k];
      const tLat = lats[ti], tLng = lngs[ti];
      let bestS = 0, bestD = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const dLat = tLat - seeds[s].lat;
        let dLng = Math.abs(tLng - seeds[s].lng);
        if (dLng > 180) dLng = 360 - dLng;
        const d = dLat * dLat + dLng * dLng * 0.65;
        if (d < bestD) { bestD = d; bestS = s; }
      }
      provinceIndices[ti] = basePid + bestS;
      const ps = pSums[bestS];
      ps.count++; ps.lat += tLat; ps.lng += tLng; ps.val += values[ti];
      if (ps.first < 0) ps.first = ti;
    }

    const avgLat = tiles.reduce((a, ti) => a + lats[ti], 0) / tiles.length;
    const avgLng = tiles.reduce((a, ti) => a + lngs[ti], 0) / tiles.length;
    const used = new Set();
    let localId = basePid;
    const remap = new Int32Array(seeds.length).fill(-1);

    for (let s = 0; s < seeds.length; s++) {
      const ps = pSums[s];
      if (ps.count === 0) continue;
      remap[s] = localId++;
      const pLat = ps.lat / ps.count, pLng = ps.lng / ps.count;
      let nm = seeds[s].name || compassName(pLat, pLng, avgLat, avgLng, country.name, s, seeds.length);
      if (partOverride && !nm.includes('(')) nm = `${nm} (${partOverride[0].toUpperCase()}${partOverride.slice(1)})`;
      let uniq = nm, dup = 2;
      while (used.has(uniq)) uniq = `${nm} ${dup++}`;
      used.add(uniq);
      const pv = { id: remap[s], countryIdx: ci, name: uniq, tiles: ps.count, avgValue: round2(ps.val / ps.count / 10), lat: round2(pLat), lng: round2(pLng), centerTile: ps.first };
      if (partOverride) pv.part = partOverride;
      provinces.push(pv);
    }

    // Compact any empty seed IDs
    for (let k = 0; k < tiles.length; k++) {
      const ti = tiles[k];
      const oldS = provinceIndices[ti] - basePid;
      provinceIndices[ti] = remap[oldS];
    }
  };

  for (let ci = 0; ci < countries.length; ci++) {
    const tiles = byCountry[ci];
    if (!tiles.length) continue;
    const country = countries[ci];
    if (country.code === KURDISTAN_CODE) {
      const buckets = new Map();
      for (const ti of tiles) {
        const part = kurParts[ti] || 'bashur';
        if (!buckets.has(part)) buckets.set(part, []);
        buckets.get(part).push(ti);
      }
      for (const [part, list] of buckets.entries()) {
        const presets = KURDISTAN_PART_LABELS[part] ?? [];
        assignGroup(list, ci, country, presets, presets.length || 4, part);
      }
      continue;
    }
    const presets = MAJOR_PROVINCES[country.code] ?? null;
    const desired = presets ? Math.max(presets.length, targetProvinceCount(tiles.length)) : targetProvinceCount(tiles.length);
    assignGroup(tiles, ci, country, presets, desired, null);
  }
  return { provinces, provinceIndices };
}

/**
 * Extracts crisp dual-hex border segments between neighboring tiles of different countries/provinces
 * using a fast spatial hash grid + perpendicular Voronoi bisector segments.
 */
function extractDualBorders(lats, lngs, countryIdxs, provinceIndices, avgSpacing) {
  const n = lats.length;
  const xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n);
  const cols = 360, rows = 180;
  const heads = new Int32Array(cols * rows).fill(-1);
  const next = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    const la = lats[i] * D2R, ln = lngs[i] * D2R, c = Math.cos(la);
    xs[i] = c * Math.cos(ln); ys[i] = Math.sin(la); zs[i] = -c * Math.sin(ln);
    const col = Math.max(0, Math.min(cols - 1, Math.floor(lngs[i] + 180)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor(lats[i] + 90)));
    const b = row * cols + col;
    next[i] = heads[b];
    heads[b] = i;
  }

  const maxD2 = (avgSpacing * 1.24) ** 2;
  const countrySegs = [];
  const provSegs = [];
  const seenEdges = new Set();

  for (let i = 0; i < n; i++) {
    const ci = countryIdxs[i], pi = provinceIndices[i];
    const xi = xs[i], yi = ys[i], zi = zs[i];
    const row = Math.max(0, Math.min(rows - 1, Math.floor(lats[i] + 90)));
    const col = Math.max(0, Math.min(cols - 1, Math.floor(lngs[i] + 180)));
    const spanCol = Math.abs(lats[i]) > 70 ? 6 : 2;

    for (let dr = -1; dr <= 1; dr++) {
      const rr = row + dr;
      if (rr < 0 || rr >= rows) continue;
      for (let dc = -spanCol; dc <= spanCol; dc++) {
        const cc = (col + dc + cols) % cols;
        let j = heads[rr * cols + cc];
        while (j !== -1) {
          if (j > i) {
            const cj = countryIdxs[j], pj = provinceIndices[j];
            if (cj !== ci || pj !== pi) {
              const dx = xs[j] - xi, dy = ys[j] - yi, dz = zs[j] - zi;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 <= maxD2 && d2 > 1e-10) {
                const d = Math.sqrt(d2);
                const halfEdge = (d / (2 * Math.sqrt(3))) * 1.01;
                // Midpoint & perpendicular tangent vector -> exact shared hex edge!
                let mx = (xi + xs[j]) * 0.5, my = (yi + ys[j]) * 0.5, mz = (zi + zs[j]) * 0.5;
                const ml = Math.hypot(mx, my, mz) || 1;
                mx /= ml; my /= ml; mz /= ml;
                let tx = my * dz - mz * dy;
                let ty = mz * dx - mx * dz;
                let tz = mx * dy - my * dx;
                const tl = Math.hypot(tx, ty, tz) || 1;
                tx = (tx / tl) * halfEdge; ty = (ty / tl) * halfEdge; tz = (tz / tl) * halfEdge;

                const p1x = mx + tx, p1y = my + ty, p1z = mz + tz;
                const p2x = mx - tx, p2y = my - ty, p2z = mz - tz;
                const lat1 = Math.round(Math.asin(Math.max(-1, Math.min(1, p1y / (Math.hypot(p1x, p1y, p1z) || 1)))) / D2R * 100);
                const lng1 = Math.round(Math.atan2(-p1z, p1x) / D2R * 100);
                const lat2 = Math.round(Math.asin(Math.max(-1, Math.min(1, p2y / (Math.hypot(p2x, p2y, p2z) || 1)))) / D2R * 100);
                const lng2 = Math.round(Math.atan2(-p2z, p2x) / D2R * 100);

                // Canonical deduplication key
                const k1 = `${lat1},${lng1}`;
                const k2 = `${lat2},${lng2}`;
                const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
                if (seenEdges.has(key)) { j = next[j]; continue; }
                seenEdges.add(key);

                if (cj !== ci) countrySegs.push(lat1, lng1, lat2, lng2);
                else provSegs.push(lat1, lng1, lat2, lng2);
              }
            }
          }
          j = next[j];
        }
      }
    }
  }

  return {
    countrySegs: Int16Array.from(countrySegs),
    provSegs: Int16Array.from(provSegs),
  };
}

function main() {
  const t0 = performance.now();
  const atlas = JSON.parse(readFileSync(atlasJsonPath, 'utf8'));
  const countries = atlas.countries.map((c) => ({
    id: c.id || (c.code === KURDISTAN_CODE ? KURDISTAN_ID : c.code),
    countryId: c.countryId,
    atlasIndex: c.atlasIndex,
    code: c.code,
    iso: c.id === KURDISTAN_ID ? 'KUR' : c.code.toUpperCase(),
    name: c.name,
    continent: c.continent,
    region: c.region,
    color: c.color,
    tiles: 0,
    lat: 0,
    lng: 0,
  }));
  const kurCountryIdx = countries.findIndex((c) => c.code === KURDISTAN_CODE);
  if (kurCountryIdx < 0) throw new Error('Kurdistan missing from flag-atlas.json');

  const topo = JSON.parse(readFileSync(topoPath, 'utf8'));
  const polygons = loadPolygons(topo, countries);
  const getCandidates = buildSpatialGrid(polygons);

  const { lats, lngs, countryIdxs, kurParts, values, regions, countryTileCounts, kurPartCounts } =
    generateIcosahedronLand(FREQ, countries, getCandidates, kurCountryIdx);

  const count = lats.length;
  for (let i = 0; i < countries.length; i++) countries[i].tiles = countryTileCounts[i];

  const { provinces, provinceIndices } = assignProvincesFast(lats, lngs, countryIdxs, kurParts, values, countries);

  // Average unit-sphere spacing between adjacent Goldberg(FREQ,0) centers: ~sqrt(4*pi / (10*f^2))
  const totalGlobal = 10 * FREQ * FREQ + 2;
  const avgSpacing = Math.sqrt((4 * Math.PI) / totalGlobal) * 1.074;
  const avgHexRadius = avgSpacing * 0.577;

  const { countrySegs, provSegs } = extractDualBorders(lats, lngs, countryIdxs, provinceIndices, avgSpacing);

  // Write compact binary world-grid.bin (HXGB header + typed arrays)
  const gridBuf = Buffer.alloc(16 + count * 10);
  gridBuf.write('HXGB', 0, 'ascii');
  gridBuf.writeUInt32LE(6, 4);      // version
  gridBuf.writeUInt32LE(count, 8);  // tileCount
  gridBuf.writeUInt32LE(provinces.length, 12);

  let off = 16;
  const latI16 = new Int16Array(count);
  const lngI16 = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    latI16[i] = Math.round(lats[i] * 100);
    lngI16[i] = Math.round(lngs[i] * 100);
  }
  Buffer.from(latI16.buffer).copy(gridBuf, off); off += count * 2;
  Buffer.from(lngI16.buffer).copy(gridBuf, off); off += count * 2;
  Buffer.from(Uint16Array.from(countryIdxs).buffer).copy(gridBuf, off); off += count * 2;
  Buffer.from(provinceIndices.buffer).copy(gridBuf, off); off += count * 2;
  Buffer.from(Uint8Array.from(values).buffer).copy(gridBuf, off); off += count;
  Buffer.from(Uint8Array.from(regions).buffer).copy(gridBuf, off);

  // Write compact binary country-borders.bin (HXBD header + Int16 countrySegs & provSegs)
  const cCount = countrySegs.length / 4;
  const pCount = provSegs.length / 4;
  const borderBuf = Buffer.alloc(16 + (countrySegs.length + provSegs.length) * 2);
  borderBuf.write('HXBD', 0, 'ascii');
  borderBuf.writeUInt32LE(3, 4);
  borderBuf.writeUInt32LE(cCount, 8);
  borderBuf.writeUInt32LE(pCount, 12);
  Buffer.from(countrySegs.buffer).copy(borderBuf, 16);
  Buffer.from(provSegs.buffer).copy(borderBuf, 16 + countrySegs.length * 2);

  mkdirSync(dirname(outMetaPath), { recursive: true });
  writeFileSync(outGridPath, gridBuf);
  writeFileSync(outBordersPath, borderBuf);
  writeFileSync(
    outMetaPath,
    JSON.stringify({
      version: 6,
      freq: FREQ,
      totalGlobal,
      count,
      avgSpacing: Number(avgSpacing.toFixed(6)),
      avgHexRadius: Number(avgHexRadius.toFixed(6)),
      regionNames: REGION_NAMES,
      countries,
      provinces,
    }),
  );

  const ms = (performance.now() - t0).toFixed(0);
  console.log(`Goldberg(${FREQ},0): ${totalGlobal} scanned -> ${count} land tiles, ${provinces.length} provinces (${ms} ms)`);
  console.log(`  Kurdistan (KUR): ${countryTileCounts[kurCountryIdx]} tiles -> Bakur: ${kurPartCounts.bakur}, Bashur: ${kurPartCounts.bashur}, Rojava: ${kurPartCounts.rojava}, Rojhelat: ${kurPartCounts.rojhelat}`);
  console.log(`  Dual borders: ${cCount} country segs, ${pCount} province segs | world-grid.bin: ${(gridBuf.byteLength / 1024 / 1024).toFixed(2)} MB | borders.bin: ${(borderBuf.byteLength / 1024).toFixed(0)} KB`);

  if (count > 262_144) {
    console.warn(`WARNING: tile count ${count} exceeds 512x512 DataTexture (262,144)! Reduce FREQ.`);
    process.exit(1);
  }
  if (count < 235_000) {
    console.warn(`WARNING: tile count ${count} is below target 245,000!`);
  }
}

main();
