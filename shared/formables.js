/**
 * Shared Formable Empires & Regional Unions Registry (ES module)
 * Used identically by `server/index.mjs`, `scripts/generate-flag-atlas.mjs`, and `src/`.
 *
 * Includes Kurdistan-exclusive Median Empire + all 40 historical/regional empires & unions
 * across Middle East/Central Asia, Europe, Asia/Eurasia, Africa, and Americas/Oceania.
 */

export const KURDISTAN_ID = 'KUR';
export const KURDISTAN_CODE = 'kur';
export const KURDISTAN_PARTS = ['bakur', 'bashur', 'rojava', 'rojhelat'];

/** Own >= 80% of a requirement's tiles to control it. */
export const CONTROL_THRESHOLD = 0.80;
/** Drop below 50% ownership to lose a previously controlled requirement (hysteresis). */
export const LOSS_THRESHOLD = 0.50;
/** 60-second cooldown after an empire collapses before re-forming. */
export const COLLAPSE_COOLDOWN_MS = 60_000;

/**
 * Helper descriptors for requirements:
 * - string: ISO lowercase country code (e.g. 'fr', 'de', 'kur')
 * - { codes: string[], label: string }: compound territory (e.g. Palestine/Israel)
 * - { code: string, regionFilter: 'north'|'south'|'ne'|'east', label: string }: regional subset
 * - { kurdistanPart: 'bakur'|'bashur'|'rojava'|'rojhelat', label: string }: Kurdistan part
 */
export const FORMABLES = [
  // --- Kurdistan Exclusive ---
  {
    id: 'median_empire',
    code: 'MEDIAN',
    name: 'Median Empire',
    category: 'Kurdistan Exclusive',
    color: '#d97706',
    secondaryColor: '#166534',
    accentColor: '#fde047',
    emblemMotif: 'sun',
    allowedStartCountries: ['KUR'],
    requirements: [
      { kurdistanPart: 'bakur', label: 'Bakur (Northern)' },
      { kurdistanPart: 'bashur', label: 'Bashur (Southern)' },
      { kurdistanPart: 'rojava', label: 'Rojava (Western)' },
      { kurdistanPart: 'rojhelat', label: 'Rojhelat (Eastern)' },
    ],
    collapse: { type: 'provinces', ratio: 0.25 },
  },

  // --- Middle East & Central Asia ---
  {
    id: 'achaemenid_empire',
    name: 'Achaemenid Empire',
    category: 'Middle East & Central Asia',
    color: '#b45309',
    secondaryColor: '#7f1d1d',
    accentColor: '#fbbf24',
    emblemMotif: 'lion',
    allowedStartCountries: ['ir', 'KUR'],
    requirements: ['ir', 'iq', 'tr', 'sy', 'eg', 'af', 'pk'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'ottoman_empire',
    name: 'Ottoman Empire',
    category: 'Middle East & Central Asia',
    color: '#b91c1c',
    secondaryColor: '#991b1b',
    accentColor: '#fef3c7',
    emblemMotif: 'crescent',
    allowedStartCountries: ['tr'],
    requirements: [
      'tr', 'gr', 'bg', 'rs', 'ba', 'sy', 'iq', 'lb',
      { codes: ['ps', 'il'], label: 'Palestine / Israel' },
      'eg', 'sa',
    ],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'abbasid_caliphate',
    name: 'Abbasid Caliphate',
    category: 'Middle East & Central Asia',
    color: '#1e293b',
    secondaryColor: '#065f46',
    accentColor: '#fbbf24',
    emblemMotif: 'crescent',
    allowedStartCountries: ['iq', 'sa'],
    requirements: ['iq', 'sa', 'sy', 'jo', 'eg', 'ly', 'tn', 'dz', 'ma', 'ir'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'united_arab_republic',
    name: 'United Arab Republic',
    category: 'Middle East & Central Asia',
    color: '#15803d',
    secondaryColor: '#991b1b',
    accentColor: '#f8fafc',
    emblemMotif: 'eagle',
    allowedStartCountries: [
      'eg', 'sy', 'iq', 'jo', 'lb', 'sa', 'ae', 'ye', 'om', 'kw', 'qa', 'bh', 'ly', 'tn', 'dz', 'ma', 'ps', 'sd',
    ],
    requirements: ['eg', 'sy', 'iq', 'jo', 'lb', 'sa', 'ae', 'ye', 'om', 'kw', 'qa', 'bh', 'ly', 'tn', 'dz', 'ma'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'turan',
    name: 'Turan / Turkic Union',
    category: 'Middle East & Central Asia',
    color: '#0284c7',
    secondaryColor: '#0c4a6e',
    accentColor: '#e0f2fe',
    emblemMotif: 'crescent',
    allowedStartCountries: ['tr', 'az', 'kz', 'uz', 'tm', 'kg'],
    requirements: ['tr', 'az', 'kz', 'uz', 'tm', 'kg'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'timurid_empire',
    name: 'Timurid Empire',
    category: 'Middle East & Central Asia',
    color: '#0f766e',
    secondaryColor: '#1e3a8a',
    accentColor: '#fbbf24',
    emblemMotif: 'star',
    allowedStartCountries: ['uz', 'ir'],
    requirements: ['uz', 'ir', 'af', 'tm', 'tj', 'iq', 'az'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'mesopotamia',
    name: 'Mesopotamia',
    category: 'Middle East & Central Asia',
    color: '#1d4ed8',
    secondaryColor: '#b45309',
    accentColor: '#fde68a',
    emblemMotif: 'star',
    allowedStartCountries: ['iq', 'KUR', 'sy', 'kw'],
    requirements: [
      'iq',
      'kw',
      { code: 'sy', regionFilter: 'east', label: 'Eastern Syria' },
    ],
    collapse: { type: 'provinces', ratio: 0.25 },
  },

  // --- Europe ---
  {
    id: 'roman_empire',
    name: 'Roman Empire',
    category: 'Europe',
    color: '#991b1b',
    secondaryColor: '#7f1d1d',
    accentColor: '#facc15',
    emblemMotif: 'laurel',
    allowedStartCountries: ['it'],
    requirements: ['it', 'fr', 'es', 'pt', 'gb', 'be', 'ch', 'at', 'gr', 'tr', 'sy', 'eg', 'tn', 'dz', 'ma'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'byzantine_empire',
    name: 'Byzantine Empire',
    category: 'Europe',
    color: '#6b21a8',
    secondaryColor: '#86198f',
    accentColor: '#facc15',
    emblemMotif: 'eagle',
    allowedStartCountries: ['gr', 'tr'],
    requirements: ['gr', 'tr', 'bg', 'mk', 'al', 'cy', 'sy', 'eg'],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'holy_roman_empire',
    name: 'Holy Roman Empire',
    category: 'Europe',
    color: '#ca8a04',
    secondaryColor: '#1f2937',
    accentColor: '#fef08a',
    emblemMotif: 'eagle',
    allowedStartCountries: ['de', 'at'],
    requirements: [
      'de', 'at', 'cz', 'ch', 'nl', 'be',
      { code: 'it', regionFilter: 'north', label: 'Northern Italy' },
    ],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'german_empire',
    name: 'German Empire',
    category: 'Europe',
    color: '#374151',
    secondaryColor: '#991b1b',
    accentColor: '#f3f4f6',
    emblemMotif: 'eagle',
    allowedStartCountries: ['de'],
    requirements: ['de', 'pl', 'cz', 'at', 'dk'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'austria_hungary',
    name: 'Austria-Hungary',
    category: 'Europe',
    color: '#b91c1c',
    secondaryColor: '#15803d',
    accentColor: '#fde047',
    emblemMotif: 'crown',
    allowedStartCountries: ['at', 'hu'],
    requirements: ['at', 'hu', 'cz', 'sk', 'hr', 'si', 'ba', 'ro'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'polish_lithuanian',
    name: 'Polish-Lithuanian Commonwealth',
    category: 'Europe',
    color: '#be123c',
    secondaryColor: '#9f1239',
    accentColor: '#ffffff',
    emblemMotif: 'eagle',
    allowedStartCountries: ['pl', 'lt'],
    requirements: ['pl', 'lt', 'by', 'ua', 'lv'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'kalmar_union',
    name: 'Kalmar Union',
    category: 'Europe',
    color: '#eab308',
    secondaryColor: '#b91c1c',
    accentColor: '#dc2626',
    emblemMotif: 'cross',
    allowedStartCountries: ['se', 'no', 'dk', 'fi', 'is'],
    requirements: ['se', 'no', 'dk', 'fi', 'is'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'benelux',
    name: 'Benelux',
    category: 'Europe',
    color: '#ea580c',
    secondaryColor: '#1d4ed8',
    accentColor: '#fde047',
    emblemMotif: 'lion',
    allowedStartCountries: ['be', 'nl', 'lu'],
    requirements: ['be', 'nl', 'lu'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'iberian_union',
    name: 'Iberian Union',
    category: 'Europe',
    color: '#c2410c',
    secondaryColor: '#991b1b',
    accentColor: '#facc15',
    emblemMotif: 'crown',
    allowedStartCountries: ['es', 'pt'],
    requirements: ['es', 'pt'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'yugoslavia',
    name: 'Yugoslavia',
    category: 'Europe',
    color: '#1d4ed8',
    secondaryColor: '#b91c1c',
    accentColor: '#fde047',
    emblemMotif: 'star',
    allowedStartCountries: ['rs', 'hr', 'ba', 'si', 'me', 'mk'],
    requirements: ['rs', 'hr', 'ba', 'si', 'me', 'mk'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'celtic_union',
    name: 'Celtic Union',
    category: 'Europe',
    color: '#15803d',
    secondaryColor: '#064e3b',
    accentColor: '#facc15',
    emblemMotif: 'trident',
    allowedStartCountries: ['ie', 'gb', 'fr'],
    requirements: ['ie', 'gb', 'fr'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'baltic_union',
    name: 'Baltic Union',
    category: 'Europe',
    color: '#0369a1',
    secondaryColor: '#166534',
    accentColor: '#f8fafc',
    emblemMotif: 'cross',
    allowedStartCountries: ['ee', 'lv', 'lt'],
    requirements: ['ee', 'lv', 'lt'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'european_federation',
    name: 'European Federation',
    category: 'Europe',
    color: '#1e40af',
    secondaryColor: '#1e3a8a',
    accentColor: '#facc15',
    emblemMotif: 'star',
    allowedStartCountries: ['fr', 'de', 'it', 'es', 'pl', 'be', 'nl', 'se'],
    requirements: ['fr', 'de', 'it', 'es', 'pl', 'be', 'nl', 'se'],
    collapse: { type: 'countries', count: 4 },
  },

  // --- Asia & Eurasia ---
  {
    id: 'mongol_empire',
    name: 'Mongol Empire',
    category: 'Asia & Eurasia',
    color: '#0284c7',
    secondaryColor: '#1e3a8a',
    accentColor: '#facc15',
    emblemMotif: 'sun',
    allowedStartCountries: ['mn'],
    requirements: ['mn', 'cn', 'ru', 'kz', 'uz', 'ir', 'ua', 'kr', 'kp'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'soviet_union',
    name: 'Soviet Union / USSR',
    category: 'Asia & Eurasia',
    color: '#b91c1c',
    secondaryColor: '#7f1d1d',
    accentColor: '#facc15',
    emblemMotif: 'star',
    allowedStartCountries: ['ru'],
    requirements: ['ru', 'ua', 'by', 'kz', 'uz', 'tm', 'kg', 'tj', 'ge', 'am', 'az', 'ee', 'lv', 'lt'],
    collapse: { type: 'countries', count: 4 },
  },
  {
    id: 'qing_empire',
    name: 'Imperial China / Qing',
    category: 'Asia & Eurasia',
    color: '#eab308',
    secondaryColor: '#991b1b',
    accentColor: '#1d4ed8',
    emblemMotif: 'dragon',
    allowedStartCountries: ['cn'],
    requirements: ['cn', 'mn', 'tw', 'kp', 'kr'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'empire_of_japan',
    name: 'Empire of Japan',
    category: 'Asia & Eurasia',
    color: '#dc2626',
    secondaryColor: '#f8fafc',
    accentColor: '#b91c1c',
    emblemMotif: 'sun',
    allowedStartCountries: ['jp'],
    requirements: [
      'jp', 'kr', 'kp', 'tw', 'ph',
      { code: 'cn', regionFilter: 'ne', label: 'NE China' },
    ],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'majapahit_empire',
    name: 'Majapahit Empire',
    category: 'Asia & Eurasia',
    color: '#be123c',
    secondaryColor: '#f8fafc',
    accentColor: '#fbbf24',
    emblemMotif: 'sun',
    allowedStartCountries: ['id'],
    requirements: ['id', 'my', 'sg', 'bn', 'tl'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'maurya_empire',
    name: 'Maurya Empire',
    category: 'Asia & Eurasia',
    color: '#ea580c',
    secondaryColor: '#9a3412',
    accentColor: '#fef08a',
    emblemMotif: 'lion',
    allowedStartCountries: ['in'],
    requirements: ['in', 'pk', 'bd', 'np', 'lk', 'af'],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'indochinese_union',
    name: 'Indochinese Union',
    category: 'Asia & Eurasia',
    color: '#0d9488',
    secondaryColor: '#115e59',
    accentColor: '#fde047',
    emblemMotif: 'sun',
    allowedStartCountries: ['vn', 'th', 'kh', 'la'],
    requirements: ['vn', 'th', 'kh', 'la'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },

  // --- Africa ---
  {
    id: 'carthaginian_empire',
    name: 'Carthaginian Empire',
    category: 'Africa',
    color: '#7c2d12',
    secondaryColor: '#7e22ce',
    accentColor: '#facc15',
    emblemMotif: 'crescent',
    allowedStartCountries: ['tn'],
    requirements: [
      'tn', 'dz', 'ma', 'ly',
      { code: 'es', regionFilter: 'south', label: 'Southern Spain' },
    ],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'mali_empire',
    name: 'Mali Empire',
    category: 'Africa',
    color: '#d97706',
    secondaryColor: '#15803d',
    accentColor: '#fef08a',
    emblemMotif: 'crown',
    allowedStartCountries: ['ml'],
    requirements: ['ml', 'sn', 'mr', 'gn', 'ne', 'bf', 'ci'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'ayyubid_sultanate',
    name: 'Ayyubid Sultanate',
    category: 'Africa',
    color: '#ca8a04',
    secondaryColor: '#713f12',
    accentColor: '#fef9c3',
    emblemMotif: 'eagle',
    allowedStartCountries: ['eg', 'KUR'],
    requirements: [
      'eg', 'sd', 'ly',
      { codes: ['ps', 'il'], label: 'Palestine / Israel' },
      'jo', 'sy', 'sa',
    ],
    collapse: { type: 'countries', count: 3 },
  },
  {
    id: 'horn_of_africa',
    name: 'Horn of Africa Union',
    category: 'Africa',
    color: '#16a34a',
    secondaryColor: '#0284c7',
    accentColor: '#facc15',
    emblemMotif: 'star',
    allowedStartCountries: ['et', 'er', 'so', 'dj'],
    requirements: ['et', 'er', 'so', 'dj'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'east_african_federation',
    name: 'East African Federation',
    category: 'Africa',
    color: '#0284c7',
    secondaryColor: '#15803d',
    accentColor: '#facc15',
    emblemMotif: 'sun',
    allowedStartCountries: ['ke', 'tz', 'ug', 'rw', 'bi', 'ss'],
    requirements: ['ke', 'tz', 'ug', 'rw', 'bi', 'ss'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'southern_african_union',
    name: 'Southern African Union',
    category: 'Africa',
    color: '#047857',
    secondaryColor: '#1e3a8a',
    accentColor: '#facc15',
    emblemMotif: 'star',
    allowedStartCountries: ['za', 'na', 'bw', 'zw', 'mz', 'sz', 'ls'],
    requirements: ['za', 'na', 'bw', 'zw', 'mz', 'sz', 'ls'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },

  // --- Americas & Oceania ---
  {
    id: 'north_american_union',
    name: 'North American Union',
    category: 'Americas & Oceania',
    color: '#1d4ed8',
    secondaryColor: '#b91c1c',
    accentColor: '#f8fafc',
    emblemMotif: 'eagle',
    allowedStartCountries: ['us', 'ca', 'mx'],
    requirements: ['us', 'ca', 'mx'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'gran_colombia',
    name: 'Gran Colombia',
    category: 'Americas & Oceania',
    color: '#eab308',
    secondaryColor: '#1d4ed8',
    accentColor: '#dc2626',
    emblemMotif: 'condor',
    allowedStartCountries: ['co', 've', 'ec', 'pa'],
    requirements: ['co', 've', 'ec', 'pa'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'inca_empire',
    name: 'Inca Empire',
    category: 'Americas & Oceania',
    color: '#c2410c',
    secondaryColor: '#7e22ce',
    accentColor: '#facc15',
    emblemMotif: 'sun',
    allowedStartCountries: ['pe'],
    requirements: [
      'pe', 'bo', 'ec', 'cl',
      { code: 'ar', regionFilter: 'north', label: 'Northern Argentina' },
    ],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'aztec_empire',
    name: 'Aztec Empire',
    category: 'Americas & Oceania',
    color: '#047857',
    secondaryColor: '#b91c1c',
    accentColor: '#facc15',
    emblemMotif: 'eagle',
    allowedStartCountries: ['mx'],
    requirements: ['mx', 'gt', 'bz', 'hn', 'sv'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'empire_of_brazil',
    name: 'Empire of Brazil / Mercosur',
    category: 'Americas & Oceania',
    color: '#16a34a',
    secondaryColor: '#0284c7',
    accentColor: '#facc15',
    emblemMotif: 'crown',
    allowedStartCountries: ['br'],
    requirements: ['br', 'ar', 'uy', 'py'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'central_american_republic',
    name: 'Central American Republic',
    category: 'Americas & Oceania',
    color: '#0284c7',
    secondaryColor: '#f8fafc',
    accentColor: '#facc15',
    emblemMotif: 'sun',
    allowedStartCountries: ['gt', 'hn', 'sv', 'ni', 'cr'],
    requirements: ['gt', 'hn', 'sv', 'ni', 'cr'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
  {
    id: 'oceania_union',
    name: 'Oceania Union',
    category: 'Americas & Oceania',
    color: '#0369a1',
    secondaryColor: '#0f172a',
    accentColor: '#38bdf8',
    emblemMotif: 'star',
    allowedStartCountries: ['au', 'nz', 'pg', 'fj'],
    requirements: ['au', 'nz', 'pg', 'fj'],
    collapse: { type: 'provinces', ratio: 0.25 },
  },
];

export const FORMABLE_BY_ID = new Map(FORMABLES.map((f) => [f.id, f]));

export const FORMABLE_CATEGORIES = [
  'All',
  'Kurdistan Exclusive',
  'Middle East & Central Asia',
  'Europe',
  'Asia & Eurasia',
  'Africa',
  'Americas & Oceania',
];

export function isAllowedStart(formable, countryIdOrCode) {
  const norm = String(countryIdOrCode || '').trim();
  const lower = norm.toLowerCase();
  const upper = norm.toUpperCase();
  return formable.allowedStartCountries.some(
    (c) => c === norm || c.toLowerCase() === lower || c.toUpperCase() === upper,
  );
}

/**
 * Normalizes a requirement entry into a unique key & display label.
 */
function reqKeyAndLabel(req, nameByCode) {
  if (typeof req === 'string') {
    return { key: req, label: nameByCode.get(req.toLowerCase()) || req.toUpperCase() };
  }
  if (req.kurdistanPart) {
    return { key: `kur:${req.kurdistanPart}`, label: req.label || req.kurdistanPart };
  }
  if (req.codes) {
    return { key: `multi:${req.codes.join('+')}`, label: req.label || req.codes.join('/') };
  }
  return { key: `reg:${req.code}:${req.regionFilter}`, label: req.label || `${req.regionFilter} ${req.code}` };
}

/**
 * Precomputes tile index arrays and province index arrays for every formable requirement.
 * Works on both the browser `LandData` object and the raw JSON loaded by `server/index.mjs`.
 */
export function buildFormableTileSets(land) {
  const countries = land.countries || [];
  const provinces = land.provinces || [];
  const countryIndices = land.countryIndices;
  const provinceIndices = land.provinceIndices;
  const n = land.tileCount ?? (land.cells ? land.cells.length : countryIndices.length);

  const codeToIdx = new Map();
  const nameByCode = new Map();
  for (let i = 0; i < countries.length; i++) {
    const c = countries[i];
    const lc = String(c.code || c.id || '').toLowerCase();
    codeToIdx.set(lc, i);
    if (c.id) codeToIdx.set(String(c.id).toLowerCase(), i);
    nameByCode.set(lc, c.name);
  }

  // Group tiles by countryIdx & compute bounding boxes for regional filters.
  const tilesByCountry = Array.from({ length: countries.length }, () => []);
  const provTiles = Array.from({ length: provinces.length }, () => []);
  for (let i = 0; i < n; i++) {
    const ci = countryIndices[i];
    if (ci < tilesByCountry.length) tilesByCountry[ci].push(i);
    const pi = provinceIndices[i];
    if (pi < provTiles.length) provTiles[pi].push(i);
  }

  const provsByCountry = Array.from({ length: countries.length }, () => []);
  const provsByKurPart = new Map();
  for (let p = 0; p < provinces.length; p++) {
    const pv = provinces[p];
    if (pv.countryIdx < provsByCountry.length) provsByCountry[pv.countryIdx].push(p);
    if (pv.part) {
      if (!provsByKurPart.has(pv.part)) provsByKurPart.set(pv.part, []);
      provsByKurPart.get(pv.part).push(p);
    }
  }

  function filterCountryProvinces(code, regionFilter) {
    const ci = codeToIdx.get(code.toLowerCase());
    if (ci === undefined) return [];
    const pList = provsByCountry[ci] || [];
    if (!pList.length) return [];
    if (pList.length <= 2) return pList;

    const lats = pList.map((pi) => provinces[pi].lat ?? 0).sort((a, b) => a - b);
    const lngs = pList.map((pi) => provinces[pi].lng ?? 0).sort((a, b) => a - b);
    const latMid = lats[Math.floor(lats.length * 0.5)];
    const latHigh = lats[Math.floor(lats.length * 0.62)];
    const latLow = lats[Math.floor(lats.length * 0.38)];
    const lngEast = lngs[Math.floor(lngs.length * 0.55)];
    const lngNe = lngs[Math.floor(lngs.length * 0.58)];

    let filtered = [];
    if (regionFilter === 'north') {
      filtered = pList.filter((pi) => (provinces[pi].lat ?? 0) >= latHigh);
    } else if (regionFilter === 'south') {
      filtered = pList.filter((pi) => (provinces[pi].lat ?? 0) <= latLow);
    } else if (regionFilter === 'east') {
      filtered = pList.filter((pi) => (provinces[pi].lng ?? 0) >= lngEast);
    } else if (regionFilter === 'ne') {
      filtered = pList.filter((pi) => (provinces[pi].lat ?? 0) >= latMid && (provinces[pi].lng ?? 0) >= lngNe);
    }
    return filtered.length > 0 ? filtered : pList.slice(0, Math.max(1, Math.ceil(pList.length * 0.35)));
  }

  const byFormable = new Map();

  for (const formable of FORMABLES) {
    const reqEntries = [];
    const coreProvinceSet = new Set();

    for (const req of formable.requirements) {
      const { key, label } = reqKeyAndLabel(req, nameByCode);
      let reqProvs = [];

      if (typeof req === 'string') {
        const ci = codeToIdx.get(req.toLowerCase());
        reqProvs = ci !== undefined ? provsByCountry[ci] || [] : [];
      } else if (req.kurdistanPart) {
        reqProvs = provsByKurPart.get(req.kurdistanPart) || [];
      } else if (req.codes) {
        for (const cd of req.codes) {
          const ci = codeToIdx.get(cd.toLowerCase());
          if (ci !== undefined) reqProvs.push(...(provsByCountry[ci] || []));
        }
      } else if (req.code && req.regionFilter) {
        reqProvs = filterCountryProvinces(req.code, req.regionFilter);
      }

      const tileIdxs = [];
      for (const pi of reqProvs) {
        coreProvinceSet.add(pi);
        const list = provTiles[pi];
        if (list) for (let k = 0; k < list.length; k++) tileIdxs.push(list[k]);
      }

      reqEntries.push({
        key,
        label,
        tileIdxs: Int32Array.from(tileIdxs),
        provIdxs: Int32Array.from(reqProvs),
      });
    }

    const coreProvArr = Array.from(coreProvinceSet);
    const coreProvTiles = coreProvArr.map((pi) => Int32Array.from(provTiles[pi] || []));
    byFormable.set(formable.id, {
      formableId: formable.id,
      requirements: reqEntries,
      coreProvIdxs: Int32Array.from(coreProvArr),
      coreProvTiles,
    });
  }

  return byFormable;
}

/**
 * Evaluates live formation eligibility, progress, and collapse condition using
 * 80% control / 50% loss hysteresis.
 */
export function evaluateFormableProgress(formable, tileSet, countryId, owners, prevControlled) {
  if (!tileSet) {
    return {
      controlledCount: 0,
      totalRequirements: formable.requirements.length,
      controlledKeys: [],
      ownedCoreProvinces: 0,
      totalCoreProvinces: 0,
      coreProvincePct: 0,
      eligible: false,
      shouldCollapse: false,
      progressLabel: '0/0',
      progressRatio: 0,
      requirementStatuses: [],
    };
  }

  const prevSet = prevControlled instanceof Set ? prevControlled : new Set(prevControlled || []);
  const controlledKeys = [];
  const requirementStatuses = [];

  for (let i = 0; i < tileSet.requirements.length; i++) {
    const req = tileSet.requirements[i];
    const tiles = req.tileIdxs;
    let owned = 0;
    for (let k = 0; k < tiles.length; k++) {
      if (owners[tiles[k]] === countryId) owned++;
    }
    const ratio = tiles.length > 0 ? owned / tiles.length : 0;
    const wasControlled = prevSet.has(req.key);
    const controlled = tiles.length > 0 && (wasControlled ? ratio >= LOSS_THRESHOLD : ratio >= CONTROL_THRESHOLD);
    if (controlled) controlledKeys.push(req.key);
    requirementStatuses.push({ key: req.key, label: req.label, ratio, controlled, totalTiles: tiles.length, ownedTiles: owned });
  }

  const totalCoreProvinces = tileSet.coreProvTiles.length;
  let ownedCoreProvinces = 0;
  for (let p = 0; p < totalCoreProvinces; p++) {
    const tiles = tileSet.coreProvTiles[p];
    if (tiles.length === 0) continue;
    let owned = 0;
    for (let k = 0; k < tiles.length; k++) {
      if (owners[tiles[k]] === countryId) owned++;
    }
    if (owned / tiles.length >= LOSS_THRESHOLD) ownedCoreProvinces++;
  }

  const totalRequirements = tileSet.requirements.length;
  const controlledCount = controlledKeys.length;
  const coreProvincePct = totalCoreProvinces > 0 ? ownedCoreProvinces / totalCoreProvinces : 0;
  const eligible = totalRequirements > 0 && controlledCount === totalRequirements;

  let shouldCollapse = false;
  if (formable.collapse.type === 'countries') {
    const lostCount = Math.max(0, totalRequirements - controlledCount);
    shouldCollapse = lostCount >= formable.collapse.count;
  } else {
    const lostRatio = totalCoreProvinces > 0 ? 1 - coreProvincePct : 0;
    shouldCollapse = lostRatio >= formable.collapse.ratio;
  }

  const isProvinceMode = formable.collapse.type === 'provinces';
  const progressRatio = isProvinceMode
    ? coreProvincePct
    : totalRequirements > 0
      ? controlledCount / totalRequirements
      : 0;
  const progressLabel = `${controlledCount}/${totalRequirements} ${formable.id === 'median_empire' ? 'Parts' : 'Core'}`;

  return {
    controlledCount,
    totalRequirements,
    controlledKeys,
    ownedCoreProvinces,
    totalCoreProvinces,
    coreProvincePct,
    eligible,
    shouldCollapse,
    progressLabel,
    progressRatio,
    requirementStatuses,
  };
}
