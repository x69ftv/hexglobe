#!/usr/bin/env node
/**
 * Precomputes the playable H3 Resolution-4 land grid, mapped onto the unified
 * country registry (250 ISO countries + Kurdistan `KUR`), with:
 *   - Kurdistan spanning all 4 parts (Bakur, Bashur, Rojava, Rojhelat)
 *   - High-density balanced Provinces worldwide (2,000+ provinces, granular Zagros/Middle East)
 *   - Real-world balanced Land Value (1.0x–2.0x, encoded 10..20 as 'A'..'K')
 *   - Province centroid (lat, lng, centerTile) for numbered shield & quiz beacons
 *   - 100% exact hex-aligned Country & Province borders (shared H3 hex edges)
 *
 * Outputs:
 *   - public/data/land-hexes.json       (version 5)
 *   - public/data/country-borders.json  (version 2)
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRes0Cells, cellToChildren, cellToLatLng, latLngToCell, cellToBoundary, gridDisk } from 'h3-js';
import { feature } from 'topojson-client';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { KURDISTAN_CODE, KURDISTAN_ID } from '../shared/formables.js';

const RES = 4;
const EXPECTED_TOTAL = 288_122;
const MIN_EXPECTED = 70_000;
const D2R = Math.PI / 180;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const topoPath = resolve(root, 'node_modules/world-atlas/countries-50m.json');
const atlasJsonPath = resolve(root, 'public/data/flag-atlas.json');
const outLandPath = resolve(root, 'public/data/land-hexes.json');
const outBordersPath = resolve(root, 'public/data/country-borders.json');

export const REGION_NAMES = [
  'North America',
  'South America',
  'Europe',
  'Africa',
  'Asia',
  'Oceania',
  'Antarctica',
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
  um: [19.28, 166.65], yt: [-12.83, 45.17], kur: [37.5, 43.2],
};

const REGION_CENTER = [[39, -98], [-15, -58], [50, 14], [6, 20], [34, 92], [-22, 134], [-82, 0]];

/** Geographic polygons spanning all 4 parts of Kurdistan (Bakur, Bashur, Rojava, Rojhelat). */
const KURDISTAN_PART_POLYS = [
  {
    part: 'bakur',
    geom: {
      type: 'Polygon',
      coordinates: [[[37.8, 37.0], [38.9, 36.8], [41.5, 37.0], [44.6, 37.1], [44.8, 38.6], [44.2, 39.6], [42.6, 39.7], [40.2, 39.6], [38.7, 38.8], [37.8, 37.8], [37.8, 37.0]]],
    },
  },
  {
    part: 'bashur',
    geom: {
      type: 'Polygon',
      coordinates: [[[42.2, 36.5], [43.2, 35.1], [44.5, 34.1], [45.6, 34.1], [46.2, 35.3], [45.4, 36.5], [44.6, 37.3], [42.3, 37.3], [42.2, 36.5]]],
    },
  },
  {
    part: 'rojava',
    geom: {
      type: 'Polygon',
      coordinates: [[[36.5, 36.3], [37.8, 36.2], [40.4, 36.1], [42.3, 36.4], [42.3, 37.2], [40.1, 37.1], [37.8, 36.9], [36.5, 36.8], [36.5, 36.3]]],
    },
  },
  {
    part: 'rojhelat',
    geom: {
      type: 'Polygon',
      coordinates: [[[44.5, 37.6], [44.9, 36.0], [45.6, 34.2], [46.1, 32.8], [47.8, 33.0], [48.1, 34.8], [47.5, 36.3], [46.0, 38.0], [44.5, 38.8], [44.5, 37.6]]],
    },
  },
];

const VALUE_HOTSPOTS = [
  [50.8, 4.4, 9.0, 0.92], [48.5, 10.5, 8.5, 0.85], [52.5, 13.4, 7.0, 0.72], [41.9, 12.5, 7.5, 0.62],
  [40.4, -3.7, 7.0, 0.56], [55.7, 12.6, 6.5, 0.55], [48.2, 16.4, 6.5, 0.6],
  [40.7, -74.0, 9.0, 0.95], [34.0, -118.2, 8.5, 0.86], [41.9, -87.6, 8.5, 0.72],
  [29.8, -95.4, 7.0, 0.6], [25.8, -80.2, 5.5, 0.6], [45.5, -73.6, 6.0, 0.58],
  [35.7, 139.7, 7.5, 0.98], [37.5, 127.0, 5.0, 0.92], [31.2, 121.5, 8.5, 0.92],
  [22.3, 114.2, 7.5, 0.9], [39.9, 116.4, 7.5, 0.8], [25.0, 121.5, 4.0, 0.85], [1.35, 103.8, 5.5, 0.85],
  [28.6, 77.2, 8.5, 0.68], [19.1, 72.9, 7.0, 0.65], [13.7, 100.5, 7.5, 0.5],
  [-6.2, 106.8, 6.5, 0.52], [14.6, 121.0, 5.5, 0.45],
  [30.0, 31.2, 5.5, 0.55], [41.0, 29.0, 7.0, 0.56], [25.2, 55.3, 5.5, 0.58], [37.0, 44.0, 5.5, 0.52],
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
  gb: [['Scotland', 56.8, -4.2], ['Northern England', 54.6, -2.0], ['Midlands', 52.6, -1.6], ['Wales', 52.3, -3.7], ['London & SE', 51.4, -0.1], ['Southwest', 50.8, -3.8], ['Ulster', 54.6, -6.6]],
  it: [['Lombardy', 45.6, 9.5], ['Piedmont', 45.0, 7.8], ['Veneto', 45.6, 11.9], ['Tuscany', 43.4, 11.1], ['Lazio', 41.9, 12.6], ['Campania', 40.8, 14.8], ['Sicily', 37.6, 14.0], ['Sardinia', 40.0, 9.0], ['Apulia', 41.1, 16.5], ['Emilia', 44.5, 11.0]],
  es: [['Catalonia', 41.6, 1.8], ['Andalusia', 37.4, -4.6], ['Castile', 41.4, -4.0], ['Madrid', 40.4, -3.7], ['Galicia', 42.8, -8.0], ['Valencia', 39.5, -0.6], ['Aragon', 41.5, -0.9], ['Extremadura', 39.1, -6.2], ['Basque', 43.0, -2.6]],
  jp: [['Hokkaido', 43.2, 142.8], ['Tohoku', 39.0, 140.8], ['Kanto', 35.8, 139.6], ['Chubu', 36.2, 137.5], ['Kansai', 34.7, 135.5], ['Chugoku', 35.0, 132.8], ['Kyushu', 32.8, 130.8]],
  cn: [['Manchuria', 45.5, 126.0], ['North China', 39.5, 116.5], ['Shandong', 36.5, 118.5], ['Yangtze', 31.2, 120.5], ['Guangdong', 23.2, 113.5], ['Sichuan', 30.6, 103.5], ['Yunnan', 25.0, 101.5], ['Tibet', 31.5, 88.5], ['Xinjiang', 41.5, 84.5], ['Inner Mongolia', 42.5, 112.0], ['Hunan', 27.6, 111.7], ['Fujian', 26.0, 118.0]],
  ru: [['Moscow', 55.8, 37.6], ['St. Petersburg', 59.9, 31.0], ['Volga', 53.2, 48.0], ['Caucasus', 44.5, 43.0], ['Urals', 58.0, 60.5], ['W. Siberia', 60.5, 76.0], ['Central Siberia', 63.0, 96.0], ['Yakutia', 64.5, 129.0], ['Far East', 50.0, 136.0], ['Kamchatka', 57.0, 159.0], ['Murmansk', 67.8, 36.0]],
  br: [['Amazonas', -3.5, -63.0], ['Pará', -3.8, -52.5], ['Bahia', -12.5, -41.5], ['Minas Gerais', -18.5, -44.5], ['São Paulo', -22.5, -47.5], ['Rio Grande', -29.5, -52.5], ['Mato Grosso', -13.0, -56.0], ['Nordeste', -7.2, -37.5]],
  ca: [['British Columbia', 54.0, -125.0], ['Alberta', 54.5, -114.5], ['Saskatchewan', 53.5, -106.0], ['Manitoba', 55.0, -98.0], ['Ontario', 49.5, -85.0], ['Quebec', 51.5, -72.0], ['Atlantic', 46.5, -63.0], ['Yukon', 64.0, -135.0], ['Nunavut', 66.5, -94.0]],
  in: [['Punjab', 30.8, 75.5], ['Rajasthan', 26.5, 73.5], ['Gujarat', 22.3, 71.5], ['Maharashtra', 19.5, 75.5], ['Karnataka', 14.5, 75.8], ['Tamil Nadu', 11.0, 78.6], ['Uttar Pradesh', 26.8, 80.9], ['Bengal', 23.0, 88.0], ['Assam', 26.2, 92.8], ['Madhya', 23.0, 78.5], ['Kashmir', 34.0, 76.0]],
  au: [['Western Australia', -25.0, 121.0], ['Northern Territory', -19.5, 133.5], ['South Australia', -30.0, 135.5], ['Queensland', -21.0, 144.0], ['New South Wales', -32.5, 147.0], ['Victoria', -37.0, 144.5], ['Tasmania', -42.0, 146.5]],
  mx: [['Baja', 28.0, -113.5], ['Sonora', 29.5, -110.5], ['Chihuahua', 28.5, -106.0], ['Nuevo León', 25.5, -100.0], ['Jalisco', 20.5, -103.5], ['Central Mexico', 19.5, -99.0], ['Veracruz', 19.2, -96.5], ['Yucatán', 20.5, -89.0]],
  // Granular Middle East & Zagros
  tr: [['Marmara', 40.8, 28.5], ['Thrace', 41.3, 27.0], ['Aegean', 38.4, 28.0], ['Cappadocia', 38.6, 34.8], ['Ankara', 39.9, 32.8], ['Konya', 37.8, 32.5], ['Mediterranean', 37.0, 31.2], ['Cilicia', 37.0, 35.4], ['West Black Sea', 41.4, 32.5], ['Pontus', 41.0, 38.0], ['Erzurum', 40.0, 41.2], ['Sivas', 39.7, 37.0]],
  iq: [['Baghdad', 33.3, 44.4], ['Anbar', 33.2, 41.5], ['Nineveh', 36.2, 42.6], ['Diyala', 33.9, 44.8], ['Babylon', 32.5, 44.4], ['Najaf', 31.5, 44.0], ['Muthanna', 30.2, 44.8], ['Dhi Qar', 31.1, 46.2], ['Basra', 30.4, 47.7], ['Wasit', 32.5, 45.8], ['Maysan', 31.8, 47.2], ['Salah ad-Din', 34.5, 43.6]],
  ir: [['Tehran', 35.7, 51.4], ['Tabriz', 38.1, 46.3], ['Gilan', 37.2, 49.6], ['Mazandaran', 36.5, 52.8], ['Khorasan', 36.2, 59.0], ['Isfahan', 32.6, 51.6], ['Yazd', 31.9, 54.4], ['Khuzestan', 31.3, 48.7], ['Fars', 29.6, 52.5], ['Kerman', 30.3, 57.0], ['Sistan', 28.5, 60.8], ['Hormozgan', 27.2, 56.3], ['Bushehr', 28.9, 50.8], ['Loristan', 33.4, 48.4], ['Semnan', 35.6, 54.2], ['Qom', 34.6, 50.9]],
  sy: [['Damascus', 33.5, 36.3], ['Aleppo', 36.1, 37.1], ['Homs', 34.7, 37.6], ['Hama', 35.2, 36.8], ['Latakia', 35.5, 35.8], ['Idlib', 35.9, 36.6], ['Deir ez-Zor', 35.3, 40.2], ['Raqqa', 35.9, 39.0], ['Daraa', 32.6, 36.1], ['Palmyra', 34.6, 38.4]],
  sa: [['Riyadh', 24.7, 46.7], ['Hejaz', 24.4, 39.6], ['Jeddah', 21.5, 39.2], ['Eastern', 25.4, 49.6], ['Asir', 18.2, 42.5], ['Tabuk', 28.4, 36.6], ['Hail', 27.5, 41.7], ['Qassim', 26.3, 43.9], ['Najran', 17.5, 44.2], ['Rub al-Khali', 20.5, 51.5]],
  eg: [['Delta', 30.8, 31.0], ['Cairo', 30.0, 31.3], ['Alexandria', 31.2, 29.9], ['Sinai', 29.5, 33.8], ['Western Desert', 27.5, 27.5], ['Upper Egypt', 25.5, 32.5], ['Red Sea', 26.8, 33.5], ['Aswan', 24.0, 32.9]],
  jo: [['Amman', 31.9, 35.9], ['Irbid', 32.5, 35.9], ['Karak', 31.2, 35.7], ['Ma’an', 30.2, 36.2]],
  il: [['Galilee', 32.9, 35.4], ['Central', 32.0, 34.9], ['Negev', 30.8, 34.8]],
  af: [['Kabul', 34.5, 69.2], ['Herat', 34.3, 62.2], ['Kandahar', 31.6, 65.7], ['Balkh', 36.7, 67.1], ['Badakhshan', 36.8, 70.8], ['Helmand', 31.2, 64.0], ['Nangarhar', 34.3, 70.4]],
  pk: [['Punjab', 31.5, 73.2], ['Sindh', 25.9, 68.5], ['Balochistan', 28.5, 65.0], ['Khyber', 34.0, 71.5], ['Gilgit', 35.9, 74.3], ['Makran', 25.9, 63.0]],
  pl: [['Masovia', 52.2, 21.0], ['Greater Poland', 52.4, 16.9], ['Silesia', 50.4, 18.8], ['Lesser Poland', 50.0, 20.0], ['Pomerania', 54.0, 17.5], ['Podlasie', 53.1, 23.0], ['Lublin', 51.2, 22.6], ['Warmia', 53.8, 20.5]],
  kr: [['Gyeonggi', 37.5, 127.0], ['Gangwon', 37.8, 128.4], ['Chungcheong', 36.5, 127.2], ['Yeongnam', 35.8, 128.8], ['Honam', 35.4, 127.0]],
  ar: [['Buenos Aires', -36.5, -60.0], ['Patagonia', -45.0, -68.5], ['Córdoba', -32.0, -64.0], ['Cuyo', -33.0, -68.5], ['Norte', -25.0, -63.0]],
};

const KURDISTAN_PART_LABELS = {
  bakur: [['Amed', 37.9, 40.2], ['Van & Hakkari', 38.2, 43.4], ['Mardin & Urfa', 37.2, 39.2], ['Dersim & Elazig', 38.9, 39.4], ['Bitlis & Agri', 39.1, 42.6]],
  bashur: [['Erbil', 36.2, 44.0], ['Sulaymaniyah & Halabja', 35.5, 45.6], ['Duhok & Kirkuk', 36.5, 43.1]],
  rojava: [['Qamishli & Jazira', 36.9, 41.2], ['Kobani & Afrin', 36.8, 38.2]],
  rojhelat: [['Mahabad & Urmia', 37.1, 45.5], ['Sanandaj & Kermanshah', 34.8, 46.9], ['Ilam & Zagros', 33.6, 46.7]],
};

function compassName(lat, lng, avgLat, avgLng, countryName, idx, total) {
  if (total === 1) return countryName;
  const dy = lat - avgLat;
  const dx = lng - avgLng;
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
function round3(n) { return Math.round(n * 1000) / 1000; }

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
  const unmatched = [];

  for (const f of features) {
    const g = f.geometry;
    if (!g) continue;
    const rawPolys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    if (!rawPolys.length) continue;
    const rawName = String(f.properties?.name || '').trim();
    const countryIdx = resolveCountryIdx(rawName);
    if (countryIdx < 0) { unmatched.push(`${rawName} (id=${f.id})`); continue; }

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
  return { polygons, unmatched };
}

function buildSpatialGrid(polygons) {
  const cellSize = 5;
  const cols = Math.ceil(360 / cellSize);
  const rows = Math.ceil(180 / cellSize);
  const buckets = new Array(cols * rows);
  for (let i = 0; i < buckets.length; i++) buckets[i] = [];
  const bucketRange = (p, x0, x1, y0, y1) => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((x0 + 180) / cellSize)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((x1 + 180) / cellSize)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((y0 + 90) / cellSize)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((y1 + 90) / cellSize)));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) buckets[r * cols + c].push(p);
  };
  for (const p of polygons) {
    const [x0, y0, x1, y1] = p.bbox;
    if (p.shifted360) {
      if (x0 < 180) bucketRange(p, x0, Math.min(180, x1), y0, y1);
      if (x1 > 180) bucketRange(p, Math.max(-180, x0 - 360), x1 - 360, y0, y1);
    } else bucketRange(p, x0, x1, y0, y1);
  }
  return (lat, lng) => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor((lng + 180) / cellSize)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor((lat + 90) / cellSize)));
    return buckets[r * cols + c];
  };
}

/** Significantly higher province density worldwide (~2.3x–2.5x baseline). */
function targetProvinceCount(k) {
  if (k <= 3) return 1;
  if (k <= 8) return 2;
  if (k <= 20) return Math.min(4, Math.ceil(k / 5));
  if (k <= 70) return Math.min(9, Math.ceil(k / 8));
  if (k <= 300) return Math.min(20, Math.ceil(k / 15));
  if (k <= 1500) return Math.min(38, Math.ceil(k / 36));
  return Math.min(62, Math.ceil(k / 95));
}

function buildProvincesForGroup(tiles, ci, country, desired, land, cellToTile, provinceIndices, provinces, partOverride, namedPresets) {
  if (!tiles.length) return;
  const count = Math.min(desired, tiles.length);

  if (count <= 1) {
    const pid = provinces.length;
    let valSum = 0, latSum = 0, lngSum = 0;
    for (const ti of tiles) {
      provinceIndices[ti] = pid;
      valSum += land[ti].value;
      latSum += land[ti].lat;
      lngSum += land[ti].lng;
    }
    const pLat = latSum / tiles.length;
    const pLng = lngSum / tiles.length;
    let centerTile = tiles[0], bestD = Infinity;
    for (const ti of tiles) {
      const d = Math.hypot(land[ti].lat - pLat, land[ti].lng - pLng);
      if (d < bestD) { bestD = d; centerTile = ti; }
    }
    const baseName = namedPresets?.[0]?.[0] ?? country.name;
    const prov = {
      id: pid,
      countryIdx: ci,
      name: partOverride ? `${baseName} (${partOverride[0].toUpperCase()}${partOverride.slice(1)})` : baseName,
      tiles: tiles.length,
      avgValue: round2(valSum / tiles.length / 10),
      lat: round2(pLat),
      lng: round2(pLng),
      centerTile,
    };
    if (partOverride) prov.part = partOverride;
    provinces.push(prov);
    return;
  }

  const seeds = [tiles[0]];
  const chosen = new Set(seeds);
  const xyz = (ti) => {
    const la = land[ti].lat * D2R, ln = land[ti].lng * D2R, c = Math.cos(la);
    return [c * Math.cos(ln), Math.sin(la), -c * Math.sin(ln)];
  };
  const coords = new Map();
  for (const ti of tiles) coords.set(ti, xyz(ti));

  while (seeds.length < count) {
    let bestTile = -1, bestDist = -1;
    for (let i = 0; i < tiles.length; i++) {
      const ti = tiles[i];
      if (chosen.has(ti)) continue;
      const p = coords.get(ti);
      let minD = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const q = coords.get(seeds[s]);
        const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) { bestDist = minD; bestTile = ti; }
    }
    if (bestTile < 0) break;
    seeds.push(bestTile);
    chosen.add(bestTile);
  }

  const localProv = new Map();
  const queue = [];
  for (let s = 0; s < seeds.length; s++) {
    localProv.set(seeds[s], s);
    queue.push(seeds[s]);
  }
  const tileSet = new Set(tiles);
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const lp = localProv.get(cur);
    for (const c of gridDisk(land[cur].cell, 1)) {
      const nb = cellToTile.get(c);
      if (nb === undefined || !tileSet.has(nb) || localProv.has(nb)) continue;
      localProv.set(nb, lp);
      queue.push(nb);
    }
  }
  for (const ti of tiles) {
    if (localProv.has(ti)) continue;
    const p = coords.get(ti);
    let bestS = 0, bestD = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const q = coords.get(seeds[s]);
      const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; bestS = s; }
    }
    localProv.set(ti, bestS);
  }

  const basePid = provinces.length;
  const pTiles = Array.from({ length: seeds.length }, () => []);
  for (const ti of tiles) {
    const lp = localProv.get(ti);
    provinceIndices[ti] = basePid + lp;
    pTiles[lp].push(ti);
  }

  const avgLat = tiles.reduce((a, ti) => a + land[ti].lat, 0) / tiles.length;
  const avgLng = tiles.reduce((a, ti) => a + land[ti].lng, 0) / tiles.length;
  const presets = namedPresets ?? MAJOR_PROVINCES[country.code] ?? [];
  const usedNames = new Set();

  for (let lp = 0; lp < seeds.length; lp++) {
    const list = pTiles[lp];
    if (!list.length) continue;
    const pLat = list.reduce((a, ti) => a + land[ti].lat, 0) / list.length;
    const pLng = list.reduce((a, ti) => a + land[ti].lng, 0) / list.length;
    const valSum = list.reduce((a, ti) => a + land[ti].value, 0);
    let centerTile = list[0], bestCd = Infinity;
    for (const ti of list) {
      const d = Math.hypot(land[ti].lat - pLat, land[ti].lng - pLng);
      if (d < bestCd) { bestCd = d; centerTile = ti; }
    }

    let name = null;
    if (presets.length) {
      let bestN = null, bestD = Infinity;
      for (const [pn, pl, pg] of presets) {
        if (usedNames.has(pn)) continue;
        const dLat = pLat - pl;
        let dLng = Math.abs(pLng - pg);
        if (dLng > 180) dLng = 360 - dLng;
        const d = dLat * dLat + dLng * dLng;
        if (d < bestD) { bestD = d; bestN = pn; }
      }
      if (bestN) name = bestN;
    }
    if (!name) name = compassName(pLat, pLng, avgLat, avgLng, country.name, lp, seeds.length);
    if (partOverride && !name.includes('(')) name = `${name} (${partOverride[0].toUpperCase()}${partOverride.slice(1)})`;
    let unique = name;
    let k = 2;
    while (usedNames.has(unique)) unique = `${name} ${k++}`;
    usedNames.add(unique);

    const prov = {
      id: basePid + lp,
      countryIdx: ci,
      name: unique,
      tiles: list.length,
      avgValue: round2(valSum / list.length / 10),
      lat: round2(pLat),
      lng: round2(pLng),
      centerTile,
    };
    if (partOverride) prov.part = partOverride;
    provinces.push(prov);
  }
}

function buildProvinces(land, countries) {
  const n = land.length;
  const cellToTile = new Map();
  const byCountry = new Array(countries.length);
  for (let i = 0; i < countries.length; i++) byCountry[i] = [];
  for (let i = 0; i < n; i++) {
    cellToTile.set(land[i].cell, i);
    byCountry[land[i].countryIdx].push(i);
  }

  const provinceIndices = new Uint16Array(n);
  const provinces = [];

  for (let ci = 0; ci < countries.length; ci++) {
    const tiles = byCountry[ci];
    if (!tiles.length) continue;
    const country = countries[ci];

    // Kurdistan: subdivide explicitly by its 4 historical parts (Bakur, Bashur, Rojava, Rojhelat).
    if (country.code === KURDISTAN_CODE) {
      const partBuckets = new Map();
      for (const ti of tiles) {
        const part = land[ti].kurPart || 'bashur';
        if (!partBuckets.has(part)) partBuckets.set(part, []);
        partBuckets.get(part).push(ti);
      }
      for (const [part, list] of partBuckets.entries()) {
        const presets = KURDISTAN_PART_LABELS[part] ?? [];
        const desired = Math.max(2, Math.min(presets.length || 3, Math.ceil(list.length / 8)));
        buildProvincesForGroup(list, ci, country, desired, land, cellToTile, provinceIndices, provinces, part, presets);
      }
      continue;
    }

    const desired = targetProvinceCount(tiles.length);
    buildProvincesForGroup(tiles, ci, country, desired, land, cellToTile, provinceIndices, provinces, null, null);
  }

  return { provinces, provinceIndices };
}

function extractHexEdgeBorders(land, provinceIndices) {
  const edgeMap = new Map();
  const countrySegments = [];
  const provinceSegments = [];
  const qKey = (lat, lng) => {
    const la = lat * D2R, ln = lng * D2R, c = Math.cos(la);
    return `${Math.round(c * Math.cos(ln) * 20000)},${Math.round(Math.sin(la) * 20000)},${Math.round(-c * Math.sin(ln) * 20000)}`;
  };
  for (let i = 0; i < land.length; i++) {
    const b = cellToBoundary(land[i].cell, true);
    let k = b.length;
    if (k > 1 && b[0][0] === b[k - 1][0] && b[0][1] === b[k - 1][1]) k--;
    const keys = new Array(k);
    for (let j = 0; j < k; j++) keys[j] = qKey(b[j][1], b[j][0]);
    for (let j = 0; j < k; j++) {
      const j2 = (j + 1) % k;
      const eKey = keys[j] < keys[j2] ? `${keys[j]}|${keys[j2]}` : `${keys[j2]}|${keys[j]}`;
      const prev = edgeMap.get(eKey);
      if (prev === undefined) edgeMap.set(eKey, i);
      else if (prev !== -1) {
        if (land[prev].countryIdx !== land[i].countryIdx) {
          countrySegments.push(round3(b[j][1]), round3(b[j][0]), round3(b[j2][1]), round3(b[j2][0]));
        } else if (provinceIndices[prev] !== provinceIndices[i]) {
          provinceSegments.push(round3(b[j][1]), round3(b[j][0]), round3(b[j2][1]), round3(b[j2][0]));
        }
        edgeMap.set(eKey, -1);
      }
    }
  }
  return { countrySegments, provinceSegments };
}

function findKurdistanPart(lat, lng, baseCode) {
  // Only carve Kurdistan tiles from the 4 countries spanning Bakur/Bashur/Rojava/Rojhelat.
  if (baseCode !== 'tr' && baseCode !== 'iq' && baseCode !== 'sy' && baseCode !== 'ir') return null;
  if (lat < 32.5 || lat > 40.0 || lng < 36.2 || lng > 48.5) return null;
  const preferredPart = baseCode === 'tr' ? 'bakur' : baseCode === 'iq' ? 'bashur' : baseCode === 'sy' ? 'rojava' : 'rojhelat';
  const poly = KURDISTAN_PART_POLYS.find((p) => p.part === preferredPart);
  if (poly && booleanPointInPolygon([lng, lat], poly.geom)) return preferredPart;
  return null;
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
  if (kurCountryIdx < 0) throw new Error('Kurdistan missing from flag-atlas.json! Run generate-flag-atlas.mjs first.');

  const topo = JSON.parse(readFileSync(topoPath, 'utf8'));
  const { polygons, unmatched } = loadPolygons(topo, countries);
  const getCandidates = buildSpatialGrid(polygons);

  const all = getRes0Cells().flatMap((c) => cellToChildren(c, RES));
  const landMap = new Map();
  const countryTileCounts = new Int32Array(countries.length);
  const kurPartCounts = { bakur: 0, bashur: 0, rojava: 0, rojhelat: 0 };

  for (const cell of all) {
    const [lat, lng] = cellToLatLng(cell);
    const candidates = getCandidates(lat, lng);
    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i];
      const [x0, y0, x1, y1] = p.bbox;
      const testLng = p.shifted360 && lng < 0 ? lng + 360 : lng;
      if (testLng < x0 || testLng > x1 || lat < y0 || lat > y1) continue;
      if (booleanPointInPolygon([testLng, lat], p.geom)) {
        const baseCode = countries[p.countryIdx].code;
        const kurPart = findKurdistanPart(lat, lng, baseCode);
        const finalCi = kurPart ? kurCountryIdx : p.countryIdx;
        if (kurPart) kurPartCounts[kurPart]++;
        landMap.set(cell, { countryIdx: finalCi, kurPart, region: regionOf(lat, lng), lat, lng, value: computeLandValue(lat, lng) });
        countryTileCounts[finalCi]++;
        break;
      }
    }
  }

  let microstatesAdded = 0;
  for (let ci = 0; ci < countries.length; ci++) {
    if (countryTileCounts[ci] > 0) continue;
    const c = countries[ci];
    if (c.lat === 0 && c.lng === 0) continue;
    const cell = latLngToCell(c.lat, c.lng, RES);
    if (!landMap.has(cell)) {
      landMap.set(cell, { countryIdx: ci, kurPart: null, region: c.region, lat: c.lat, lng: c.lng, value: computeLandValue(c.lat, c.lng) });
      countryTileCounts[ci]++;
      microstatesAdded++;
    } else {
      const existing = landMap.get(cell);
      if (countryTileCounts[existing.countryIdx] > 5) {
        countryTileCounts[existing.countryIdx]--;
        landMap.set(cell, { countryIdx: ci, kurPart: null, region: c.region, lat: c.lat, lng: c.lng, value: computeLandValue(c.lat, c.lng) });
        countryTileCounts[ci]++;
        microstatesAdded++;
      }
    }
  }

  const land = Array.from(landMap.entries(), ([cell, info]) => ({
    cell, countryIdx: info.countryIdx, kurPart: info.kurPart, region: info.region, lat: info.lat, lng: info.lng, value: info.value,
  }));
  land.sort((a, b) => (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0));

  for (let i = 0; i < countries.length; i++) countries[i].tiles = countryTileCounts[i];

  const { provinces, provinceIndices } = buildProvinces(land, countries);
  const { countrySegments, provinceSegments } = extractHexEdgeBorders(land, provinceIndices);
  const landValuesStr = land.map((l) => String.fromCharCode(65 + l.value - 10)).join('');

  mkdirSync(dirname(outLandPath), { recursive: true });
  writeFileSync(
    outLandPath,
    JSON.stringify({
      version: 5,
      res: RES,
      source: 'world-atlas/countries-50m.json + flag-icons + Kurdistan (4 parts) + high-density provinces',
      totalCells: all.length,
      count: land.length,
      regionNames: REGION_NAMES,
      countries,
      provinces,
      cells: land.map((l) => l.cell),
      countryIndices: land.map((l) => l.countryIdx),
      provinceIndices: Array.from(provinceIndices),
      regions: land.map((l) => l.region).join(''),
      landValues: landValuesStr,
    }),
  );

  writeFileSync(
    outBordersPath,
    JSON.stringify({
      version: 2,
      source: 'exact shared H3 res-4 hex edges',
      countrySegmentCount: countrySegments.length / 4,
      provinceSegmentCount: provinceSegments.length / 4,
      countrySegments,
      provinceSegments,
    }),
  );

  const ms = (performance.now() - t0).toFixed(0);
  console.log(`H3 res ${RES}: ${all.length} scanned -> ${land.length} land cells, ${provinces.length} provinces (${ms} ms)`);
  console.log(`  Countries: ${countries.length} (${countries.filter((c) => c.tiles > 0).length} with >=1 tile, ${microstatesAdded} microstate overrides)`);
  console.log(`  Kurdistan (KUR) tiles: ${countryTileCounts[kurCountryIdx]} -> Bakur: ${kurPartCounts.bakur}, Bashur: ${kurPartCounts.bashur}, Rojava: ${kurPartCounts.rojava}, Rojhelat: ${kurPartCounts.rojhelat}`);
  console.log(`  Unmatched: ${unmatched.length} | Hex-edge borders: ${countrySegments.length / 4} country, ${provinceSegments.length / 4} province`);

  if (all.length !== EXPECTED_TOTAL || land.length < MIN_EXPECTED) process.exit(1);
  if (Object.values(kurPartCounts).some((c) => c === 0)) {
    throw new Error(`One or more Kurdistan parts have 0 tiles: ${JSON.stringify(kurPartCounts)}`);
  }
}

main();
