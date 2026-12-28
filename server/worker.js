/**
 * Hexglobe — Cloudflare Workers + SQLite Durable Object Entry Point
 *
 * - Runs on the $0 Workers Free tier (`new_sqlite_classes = ["HexglobeRoom"]`).
 * - Loads compact binary world dataset (`world-meta.json` + `world-grid.bin`, ~2.36 MB)
 *   into `Uint16Array` / `Uint8Array` views (~4 MB RAM, well under Cloudflare's 128 MB cap).
 * - Uses WebSocket Hibernation API (`ctx.acceptWebSocket` / `ctx.getWebSockets` / `serializeAttachment`)
 *   so the 1-browser-per-IP lock (with IPv6 `/64` prefix + optional `?ipv4=` dual-stack linking)
 *   survives Durable Object hibernation and blocks Chrome + Brave on the same router.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  BADGE_BY_ID,
  FOUNDER_USERNAMES,
  TESTER_WINDOW_OPEN,
} from '../shared/badges.js';
import {
  COLLAPSE_COOLDOWN_MS,
  FORMABLES,
  FORMABLE_BY_ID,
  buildFormableTileSets,
  evaluateFormableProgress,
  isAllowedStart,
} from '../shared/formables.js';

const SAVE_SHIELD_INTERVAL_MS = 20_000;
const MAX_TILE_SHIELDS = 8;
const PROVINCE_COOLDOWN_MS = 300_000;
const ACTION_MIN_INTERVAL_MS = 300;
const TILE_TICK_LOCK_MS = 150;
const RATE_LIMIT_MAX = 35;
const RATE_LIMIT_WINDOW_MS = 1000;
const CHAT_COOLDOWN_MS = 2000;
const CHAT_MAX_HISTORY = 100;
const GUEST_MAX_TROOPS = 40;
const AUTH_MAX_TROOPS = 120;
const VPN_CACHE_TTL_MS = 15 * 60_000;
const ABILITY_POOL = ['bomb', 'fill', 'shield', 'shield', 'spear', 'overcharge'];
const DUP_IP_MSG = 'Duplicate Session Blocked: Only 1 browser per IP is allowed.';

function parseJsonArray(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

function parseJsonObject(raw) {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

function grantBadge(list, id) {
  if (!BADGE_BY_ID.has(id) || list.includes(id)) return false;
  list.push(id);
  return true;
}

function defaultActiveBadge(badges, current) {
  if (current && badges.includes(current)) return current;
  if (badges.includes('FOUNDER')) return 'FOUNDER';
  if (badges.includes('TESTER')) return 'TESTER';
  return badges[0] || '';
}

const DATACENTER_ASN_RE =
  /\b(amazon|aws|google\s*cloud|microsoft|azure|digitalocean|linode|akamai\s*connected|vultr|ovh|hetzner|choopa|m247|nordvpn|expressvpn|surfshark|mullvad|proton|private\s*internet|oracle\s*cloud|contabo|leaseweb|datacamp|tzulo|hosting|datacenter|vpn|proxy)\b/i;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// ---------------------------------------------------------------------------
// Helpers: Compact RLE, IPv6 /64 Subnet Normalization & Web Crypto Auth
// ---------------------------------------------------------------------------
function encodeUint16Rle(arr) {
  const n = arr.length;
  if (n === 0) return '';
  const parts = [];
  let cur = arr[0];
  let run = 1;
  for (let i = 1; i < n; i++) {
    const v = arr[i];
    if (v === cur) run++;
    else {
      parts.push(run > 1 ? `${cur}:${run}` : String(cur));
      cur = v;
      run = 1;
    }
  }
  parts.push(run > 1 ? `${cur}:${run}` : String(cur));
  return parts.join(',');
}

function decodeUint16RleInto(rle, target) {
  if (!rle || typeof rle !== 'string') return;
  let pos = 0;
  const max = target.length;
  const parts = rle.split(',');
  for (let i = 0; i < parts.length && pos < max; i++) {
    const p = parts[i];
    if (!p) continue;
    const colon = p.indexOf(':');
    if (colon === -1) {
      target[pos++] = Number(p) || 0;
    } else {
      const val = Number(p.slice(0, colon)) || 0;
      const run = Number(p.slice(colon + 1)) || 0;
      const end = Math.min(max, pos + run);
      while (pos < end) target[pos++] = val;
    }
  }
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function hexToBytes(hex) {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  return out;
}

function randomHex(byteLen) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: 100_000, hash: 'SHA-256' },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

async function verifyPassword(password, saltHex, expectedHex) {
  const actualHex = await hashPassword(password, saltHex);
  const a = hexToBytes(actualHex);
  const b = hexToBytes(expectedHex);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function normalizeIp(raw) {
  if (!raw) return '';
  let ip = String(raw).split(',')[0].trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

function isValidIpv4(ip) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
}

/** Expands an IPv6 address and returns its `/64` prefix (first 4 hextets). */
function getIpSubnet(ip) {
  if (!ip) return '';
  if (!ip.includes(':')) return ip;
  const parts = ip.split('::');
  const left = parts[0] ? parts[0].split(':').filter(Boolean) : [];
  const right = parts[1] ? parts[1].split(':').filter(Boolean) : [];
  const missing = Math.max(0, 8 - (left.length + right.length));
  const full = [...left, ...Array(missing).fill('0'), ...right].slice(0, 8).map((h) => h.padStart(4, '0'));
  return `${full[0]}:${full[1]}:${full[2]}:${full[3]}::/64`;
}

function extractClientIdentity(request) {
  const url = new URL(request.url);
  const rawIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('CF-Connecting-IPv6') ||
    request.headers.get('x-forwarded-for') ||
    request.headers.get('x-real-ip') ||
    '127.0.0.1';
  const ip = normalizeIp(rawIp) || '127.0.0.1';
  const subnet = getIpSubnet(ip);
  const rawV4 = normalizeIp(url.searchParams.get('ipv4') || '');
  const ipv4 = isValidIpv4(rawV4) ? rawV4 : (isValidIpv4(ip) ? ip : '');
  return { ip, subnet, ipv4 };
}

function isLocalIp(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '0000:0000:0000:0000::/64' || ip === 'localhost' || ip === '';
}

function hasProxyHeaders(request) {
  return Boolean(
    request.headers.get('via') ||
    request.headers.get('x-proxy-id') ||
    request.headers.get('forwarded'),
  );
}

function identitiesConflict(a, b) {
  if (!a || !b) return false;
  if (a.ip && b.ip && a.ip === b.ip) return true;
  if (a.subnet && b.subnet && a.subnet === b.subnet) return true;
  if (a.ipv4 && b.ipv4 && a.ipv4 === b.ipv4) return true;
  if (a.ipv4 && b.ip && a.ipv4 === b.ip) return true;
  if (b.ipv4 && a.ip && b.ipv4 === a.ip) return true;
  return false;
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function hasFileExtension(pathname) {
  const last = pathname.split('/').pop() || '';
  return last.includes('.');
}

// ---------------------------------------------------------------------------
// Outer Cloudflare Worker Router
// ---------------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    const isDynamic =
      pathname === '/ws' ||
      pathname.startsWith('/api/') ||
      pathname === '/status' ||
      pathname === '/health' ||
      pathname === '/trigger-mega-quiz';

    if (isDynamic) {
      const targetName = pathname.startsWith('/api/auth/') ? 'global-globe' : 'global-globe-v8';
      const id = env.HEXGLOBE_ROOM.idFromName(targetName);
      const stub = env.HEXGLOBE_ROOM.get(id);

      const headers = new Headers(request.headers);
      if (request.cf?.asn) headers.set('x-cf-asn', String(request.cf.asn));
      if (request.cf?.asOrganization) headers.set('x-cf-as-org', String(request.cf.asOrganization));

      const forwarded = new Request(request, { headers });
      return stub.fetch(forwarded);
    }

    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status === 404 && (request.method === 'GET' || request.method === 'HEAD') && !hasFileExtension(pathname)) {
      return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }
    return assetRes;
  },
};

// ---------------------------------------------------------------------------
// Single Global SQLite-Backed Durable Object (WebSocket Hibernation Enabled)
// ---------------------------------------------------------------------------
export class HexglobeRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;

    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        username_lower TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        username_lower TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS world_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    // Safe SQLite migrations preserving all existing accounts
    try { this.sql.exec("ALTER TABLE accounts ADD COLUMN badges TEXT DEFAULT '[]'"); } catch { /* exists */ }
    try { this.sql.exec("ALTER TABLE accounts ADD COLUMN active_badge TEXT DEFAULT ''"); } catch { /* exists */ }
    try { this.sql.exec("ALTER TABLE accounts ADD COLUMN stats TEXT DEFAULT '{}'"); } catch { /* exists */ }

    // Backfill TESTER & FOUNDER badges on existing SQLite accounts
    try {
      const existingRows = this.sql.exec('SELECT username_lower, badges, active_badge FROM accounts').toArray();
      for (const row of existingRows) {
        const badges = parseJsonArray(row.badges);
        let changed = false;
        if (TESTER_WINDOW_OPEN && grantBadge(badges, 'TESTER')) changed = true;
        if (FOUNDER_USERNAMES.includes(row.username_lower) && grantBadge(badges, 'FOUNDER')) changed = true;
        const active = defaultActiveBadge(badges, row.active_badge || '');
        if (active !== (row.active_badge || '')) changed = true;
        if (changed) {
          this.sql.exec(
            'UPDATE accounts SET badges = ?, active_badge = ? WHERE username_lower = ?',
            JSON.stringify(badges),
            active,
            row.username_lower,
          );
        }
      }
    } catch { /* ignore on empty table */ }

    this.initPromise = null;
    this.initialized = false;
    this.tileCount = 0;
    this.countryCount = 0;
    this.countries = [];
    this.provinces = [];
    this.provinceIndices = new Uint16Array(0);
    this.quizBank = [];
    this.formableAtlasById = new Map();
    this.formableTileSets = new Map();

    // Compact binary buffers (~4 MB total for 247k+ tiles)
    this.board = new Uint16Array(0);
    this.shields = new Uint8Array(0);
    this.counts = new Int32Array(0);
    this.provTiles = [];
    this.provCounts = [];
    this.provOwner = new Int32Array(0);
    this.provCooldownUntil = new Float64Array(0);
    this.activeFormations = new Map();
    this.formationCooldowns = new Map();
    this.contributors = new Map();
    this.chatHistory = [];
    this.chatSeq = 1;
    this.totalClaimed = 0;
    this.dirty = false;

    // Rate limiting, anti-spam tick locks & VPN cache
    this.rateWindows = new Map(); // clientId -> number[]
    this.lastActionByClient = new Map(); // clientId -> timestamp ms
    this.tileTickLocks = new Map(); // tileIdx -> timestamp ms
    this.tileOwners = new Map(); // tileIdx -> username (registered players for DEFENDER progress)
    this.vpnCache = new Map(); // ip -> { blocked, reason, expiresAt }
    this.nextClientId = 1;

    // Mega Quiz state
    this.activeMega = null;
    this.megaSeq = 1;
  }

  async ensureInitialized() {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = this._loadWorldData().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  async _fetchAssetJson(path, fallback) {
    try {
      const res = await this.env.ASSETS.fetch(new Request(`https://assets.local${path}`));
      if (res.ok) return await res.json();
    } catch { /* ignore */ }
    return fallback;
  }

  async _fetchAssetBuffer(path) {
    const res = await this.env.ASSETS.fetch(new Request(`https://assets.local${path}`));
    if (!res.ok) throw new Error(`Failed to fetch ${path}: HTTP ${res.status}`);
    return await res.arrayBuffer();
  }

  async _loadWorldData() {
    const [meta, gridBuf, atlasData, quizBank] = await Promise.all([
      this._fetchAssetJson('/data/world-meta.json', null),
      this._fetchAssetBuffer('/data/world-grid.bin'),
      this._fetchAssetJson('/data/flag-atlas.json', { formables: [] }),
      this._fetchAssetJson('/data/quiz-questions.json', []),
    ]);
    if (!meta || !gridBuf) {
      throw new Error('Failed to load world-meta.json / world-grid.bin from ASSETS binding');
    }

    const dv = new DataView(gridBuf);
    const count = dv.getUint32(8, true);
    let off = 16;
    off += count * 2; // skip latI16
    off += count * 2; // skip lngI16
    const countryIndices = new Uint16Array(gridBuf, off, count); off += count * 2;
    const provinceIndices = new Uint16Array(gridBuf, off, count); off += count * 2;

    this.countries = meta.countries || [];
    this.provinces = meta.provinces || [];
    // Copy compact typed arrays out of gridBuf so gridBuf can be GC'd immediately
    const cIdxCopy = new Uint16Array(countryIndices);
    const pIdxCopy = new Uint16Array(provinceIndices);
    this.provinceIndices = pIdxCopy;
    this.tileCount = count;
    this.countryCount = this.countries.length;
    this.quizBank = Array.isArray(quizBank) ? quizBank : [];
    this.formableAtlasById = new Map((atlasData?.formables ?? []).map((f) => [f.id, f]));
    this.formableTileSets = buildFormableTileSets({
      tileCount: count,
      countries: this.countries,
      provinces: this.provinces,
      countryIndices: cIdxCopy,
      provinceIndices: pIdxCopy,
    });

    this.board = new Uint16Array(count);
    this.shields = new Uint8Array(count);
    this.counts = new Int32Array(this.countryCount + 1);
    this.provTiles = Array.from({ length: this.provinces.length }, () => []);
    this.provCounts = Array.from({ length: this.provinces.length }, () => new Map());
    this.provOwner = new Int32Array(this.provinces.length);
    this.provCooldownUntil = new Float64Array(this.provinces.length);

    for (let i = 0; i < count; i++) {
      const pi = pIdxCopy[i];
      if (pi < this.provTiles.length) this.provTiles[pi].push(i);
    }

    this._loadStateFromSql();
    this._rebuildCounts();
    this.initialized = true;
  }

  _loadStateFromSql() {
    try {
      const rows = this.sql.exec('SELECT key, value FROM world_state').toArray();
      const map = new Map(rows.map((r) => [r.key, r.value]));
      if (Number(map.get('grid_tile_count')) !== this.tileCount) return;
      if (map.has('owners_rle_v6')) decodeUint16RleInto(map.get('owners_rle_v6'), this.board);
      if (map.has('shields_rle_v6')) decodeUint16RleInto(map.get('shields_rle_v6'), this.shields);
      if (map.has('formations_v6')) {
        const parsed = JSON.parse(map.get('formations_v6'));
        this.activeFormations.clear();
        for (const [k, v] of Object.entries(parsed || {})) {
          this.activeFormations.set(Number(k), v);
        }
      }
    } catch { /* fresh DB */ }
  }

  _saveStateToSql(force = false) {
    if (!this.initialized || (!this.dirty && !force)) return;
    try {
      const ownersRle = encodeUint16Rle(this.board);
      const shieldsRle = encodeUint16Rle(this.shields);
      const formationsObj = {};
      for (const [cid, fm] of this.activeFormations.entries()) formationsObj[cid] = fm;
      const formationsJson = JSON.stringify(formationsObj);

      this.sql.exec(
        'INSERT INTO world_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'grid_tile_count',
        String(this.tileCount),
      );
      this.sql.exec(
        'INSERT INTO world_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'owners_rle_v6',
        ownersRle,
      );
      this.sql.exec(
        'INSERT INTO world_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'shields_rle_v6',
        shieldsRle,
      );
      this.sql.exec(
        'INSERT INTO world_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'formations_v6',
        formationsJson,
      );
      this.dirty = false;
    } catch { /* ignore transient write error */ }
  }

  _rebuildCounts() {
    this.counts.fill(0);
    this.provOwner.fill(0);
    for (const m of this.provCounts) m.clear();
    this.totalClaimed = 0;
    for (let i = 0; i < this.tileCount; i++) {
      const c = this.board[i];
      if (c > 0 && c <= this.countryCount) {
        this.counts[c]++;
        this.totalClaimed++;
        const pi = this.provinceIndices[i];
        if (pi < this.provCounts.length) {
          const m = this.provCounts[pi];
          m.set(c, (m.get(c) ?? 0) + 1);
        }
      } else {
        this.board[i] = 0;
        this.shields[i] = 0;
      }
    }
    for (let p = 0; p < this.provCounts.length; p++) {
      const m = this.provCounts[p];
      if (m.size === 1) {
        const [cid, cnt] = m.entries().next().value;
        if (cnt === this.provTiles[p].length) this.provOwner[p] = cid;
      }
    }
  }

  _openSockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1);
  }

  _hasDuplicateSession(identity, excludeWs = null) {
    for (const ws of this._openSockets()) {
      if (ws === excludeWs) continue;
      let att = null;
      try { att = ws.deserializeAttachment(); } catch { att = null; }
      if (!att || att.rejected) continue;
      if (identitiesConflict(att, identity)) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Anti-Cheat: Proxy headers, Cloudflare ASN org, cached ip-api.com
  // -------------------------------------------------------------------------
  async _checkVpnOrProxy(request, ip) {
    if (isLocalIp(ip)) return { blocked: false };
    if (hasProxyHeaders(request)) {
      return { blocked: true, reason: 'VPNs and proxies are not allowed' };
    }
    const asOrg = request.headers.get('x-cf-as-org') || '';
    if (asOrg && DATACENTER_ASN_RE.test(asOrg)) {
      return { blocked: true, reason: 'VPNs and proxies are not allowed' };
    }

    const now = Date.now();
    const cached = this.vpnCache.get(ip);
    if (cached && cached.expiresAt > now) {
      return cached.blocked ? { blocked: true, reason: cached.reason } : { blocked: false };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,proxy,hosting`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const blocked = data.status === 'success' && Boolean(data.proxy || data.hosting);
        const entry = {
          blocked,
          reason: blocked ? 'VPNs and proxies are not allowed' : null,
          expiresAt: now + VPN_CACHE_TTL_MS,
        };
        this.vpnCache.set(ip, entry);
        if (blocked) return { blocked: true, reason: entry.reason };
      }
    } catch {
      // Fail open on external API timeout or rate-limit.
    }
    return { blocked: false };
  }

  // -------------------------------------------------------------------------
  // SQLite Account & Badge Helpers
  // -------------------------------------------------------------------------
  _getUserByToken(token) {
    if (!token || typeof token !== 'string') return null;
    const rows = this.sql
      .exec(
        'SELECT a.username, a.username_lower, a.badges, a.active_badge, a.stats FROM sessions s JOIN accounts a ON s.username_lower = a.username_lower WHERE s.token = ? LIMIT 1',
        token,
      )
      .toArray();
    const row = rows[0];
    if (!row) return null;
    const badges = parseJsonArray(row.badges);
    const activeBadge = defaultActiveBadge(badges, row.active_badge || '');
    return { username: row.username, username_lower: row.username_lower, badges, activeBadge, stats: parseJsonObject(row.stats) };
  }

  _applyLocalBadgeProgress(username, eventType, extra = {}) {
    if (!username) return null;
    const key = String(username).toLowerCase();
    const rows = this.sql
      .exec('SELECT username, badges, active_badge, stats FROM accounts WHERE username_lower = ? LIMIT 1', key)
      .toArray();
    const row = rows[0];
    if (!row) return null;

    const badges = parseJsonArray(row.badges);
    const stats = parseJsonObject(row.stats);
    const newlyUnlocked = [];
    const unlock = (id) => { if (grantBadge(badges, id)) newlyUnlocked.push(id); };

    if (eventType === 'formed_empire') {
      stats.xp = (stats.xp || 0) + 120;
      unlock('EMPEROR');
      if (extra.formableId === 'median_empire') unlock('MEDIAN');
    } else if (eventType === 'province_captured') {
      stats.provinces = (stats.provinces || 0) + 1;
      stats.xp = (stats.xp || 0) + 25;
      if (stats.provinces >= 50) unlock('CONQUEROR');
    } else if (eventType === 'quiz_correct') {
      stats.quizzes = (stats.quizzes || 0) + 1;
      stats.xp = (stats.xp || 0) + 20;
      if (stats.quizzes >= 10) unlock('SCHOLAR');
    } else if (eventType === 'shield_block') {
      stats.blocks = (stats.blocks || 0) + 1;
      stats.xp = (stats.xp || 0) + 10;
      if (stats.blocks >= 25) unlock('DEFENDER');
    }

    const level = 1 + Math.floor((stats.xp || 0) / 100);
    if (level >= 10) unlock('VETERAN');

    const activeBadge = defaultActiveBadge(badges, row.active_badge || '');
    this.sql.exec(
      'UPDATE accounts SET badges = ?, active_badge = ?, stats = ? WHERE username_lower = ?',
      JSON.stringify(badges),
      activeBadge,
      JSON.stringify(stats),
      key,
    );
    return { badges, activeBadge, newlyUnlocked, level };
  }

  async _recordBadgeProgress(username, eventType, extra = {}, notifySocket = null) {
    if (!username || /^guest_\d{5}$/.test(username)) return null;
    try {
      const authStub = this.env.HEXGLOBE_ROOM.get(this.env.HEXGLOBE_ROOM.idFromName('global-globe'));
      const res = await authStub.fetch('https://auth.local/api/auth/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, eventType, extra }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.newlyUnlocked?.length > 0 && notifySocket) {
          try {
            notifySocket.send(JSON.stringify({
              t: 'badges_updated',
              badges: data.badges,
              activeBadge: data.activeBadge,
              newlyUnlocked: data.newlyUnlocked,
            }));
          } catch { /* ignore */ }
        }
        return data;
      }
    } catch { /* ignore */ }
    return null;
  }

  async _verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const local = this._getUserByToken(token);
    if (local) return local;
    try {
      const authStub = this.env.HEXGLOBE_ROOM.get(this.env.HEXGLOBE_ROOM.idFromName('global-globe'));
      const res = await authStub.fetch('https://auth.local/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok && data.username) {
          return {
            username: data.username,
            badges: Array.isArray(data.badges) ? data.badges : [],
            activeBadge: typeof data.activeBadge === 'string' ? data.activeBadge : '',
          };
        }
      }
    } catch { /* ignore */ }
    return null;
  }

  _checkActionThrottle(socket, meta, tileIdx = -1) {
    const now = Date.now();
    const lastAt = this.lastActionByClient.get(meta.id) || 0;
    if (now - lastAt < ACTION_MIN_INTERVAL_MS) {
      try {
        socket.send(JSON.stringify({
          t: 'action_throttled',
          retryAfterMs: ACTION_MIN_INTERVAL_MS - (now - lastAt),
        }));
      } catch { /* ignore */ }
      return false;
    }
    if (tileIdx >= 0) {
      const lockedAt = this.tileTickLocks.get(tileIdx) || 0;
      if (now - lockedAt < TILE_TICK_LOCK_MS) {
        try {
          socket.send(JSON.stringify({
            t: 'action_throttled',
            retryAfterMs: TILE_TICK_LOCK_MS - (now - lockedAt),
            tile: tileIdx,
          }));
        } catch { /* ignore */ }
        return false;
      }
      this.tileTickLocks.set(tileIdx, now);
      if (this.tileTickLocks.size > 4000) {
        for (const [k, v] of this.tileTickLocks.entries()) {
          if (now - v > 2000) this.tileTickLocks.delete(k);
        }
      }
    }
    this.lastActionByClient.set(meta.id, now);
    return true;
  }

  _createSessionToken(userLower) {
    const token = randomHex(24);
    this.sql.exec(
      'INSERT INTO sessions (token, username_lower, created_at) VALUES (?, ?, ?)',
      token,
      userLower,
      Date.now(),
    );
    return token;
  }

  // -------------------------------------------------------------------------
  // Broadcast & Leaderboard Helpers (Hibernation-safe)
  // -------------------------------------------------------------------------
  _broadcast(payload, exclude = null) {
    const raw = JSON.stringify(payload);
    for (const ws of this._openSockets()) {
      if (ws === exclude) continue;
      let att = null;
      try { att = ws.deserializeAttachment(); } catch { /* ignore */ }
      if (att?.rejected) continue;
      try { ws.send(raw); } catch { /* closed */ }
    }
  }

  _onlineCount() {
    let count = 0;
    for (const ws of this._openSockets()) {
      try {
        const att = ws.deserializeAttachment();
        if (att && !att.rejected) count++;
      } catch { /* ignore */ }
    }
    return count;
  }

  _topLeaderboard(limit = 5) {
    const list = [];
    for (let c = 1; c <= this.countryCount; c++) {
      if (this.counts[c] > 0) list.push({ countryId: c, count: this.counts[c] });
    }
    list.sort((a, b) => b.count - a.count);
    return list.slice(0, limit);
  }

  _topContributors(limit = 8) {
    return Array.from(this.contributors.values()).sort((a, b) => b.clicks - a.clicks).slice(0, limit);
  }

  _recordContrib(c, n = 1, badge = '') {
    const prev = this.contributors.get(c);
    if (prev) {
      prev.clicks += n;
      if (badge) prev.badge = badge;
    } else {
      this.contributors.set(c, { countryId: c, clicks: n, badge });
    }
  }

  _broadcastPresence() {
    this._broadcast({
      t: 'presence',
      online: this._onlineCount(),
      top: this._topLeaderboard(5),
      contributors: this._topContributors(8),
    });
  }

  // -------------------------------------------------------------------------
  // Gameplay: Tile Claims, Hit-Based Shields, Formables & Collapse
  // -------------------------------------------------------------------------
  _checkCollapseForCountry(cid) {
    const active = this.activeFormations.get(cid);
    if (!active) return;
    const def = FORMABLE_BY_ID.get(active.formableId);
    if (!def) return;
    const ev = evaluateFormableProgress(def, this.formableTileSets.get(def.id), cid, this.board, active.controlledKeys);
    active.controlledKeys = ev.controlledKeys;
    if (ev.shouldCollapse) {
      this.activeFormations.delete(cid);
      this.dirty = true;
      const cdUntil = Date.now() + COLLAPSE_COOLDOWN_MS;
      this.formationCooldowns.set(`${cid}:${def.id}`, cdUntil);
      const orig = this.countries[cid - 1];
      this._broadcast({
        t: 'formation_collapsed',
        countryId: cid,
        formableId: def.id,
        empireName: def.name,
        originalName: orig?.name ?? 'Homeland',
        cooldownUntil: cdUntil,
      });
    }
  }

  _hitOrClaimTile(i, c, actorMeta = null) {
    if (i < 0 || i >= this.tileCount || c < 1 || c > this.countryCount) return { kind: 'invalid' };
    const prev = this.board[i];
    if (prev > 0 && prev !== c && this.shields[i] > 0) {
      this.shields[i]--;
      this.dirty = true;
      const defender = this.tileOwners.get(i);
      if (defender && defender !== actorMeta?.username) {
        void this._recordBadgeProgress(defender, 'shield_block');
      }
      return { kind: 'shield_hit', remaining: this.shields[i] };
    }
    let conqueredProvince = false;
    if (prev !== c) {
      if (prev > 0) this.counts[prev]--;
      else this.totalClaimed++;
      this.counts[c]++;
      this.board[i] = c;
      if (actorMeta && !actorMeta.isGuest) this.tileOwners.set(i, actorMeta.username);
      this.dirty = true;

      const pi = this.provinceIndices[i];
      if (pi < this.provCounts.length) {
        const m = this.provCounts[pi];
        if (prev > 0) {
          const pc = (m.get(prev) ?? 1) - 1;
          if (pc <= 0) m.delete(prev);
          else m.set(prev, pc);
        }
        const nc = (m.get(c) ?? 0) + 1;
        m.set(c, nc);
        const tiles = this.provTiles[pi];
        if (tiles.length > 0 && nc === tiles.length) {
          if (this.provOwner[pi] !== c) {
            this.provOwner[pi] = c;
            const now = Date.now();
            if (now >= this.provCooldownUntil[pi]) {
              this.provCooldownUntil[pi] = now + PROVINCE_COOLDOWN_MS;
              const pDef = this.provinces[pi];
              const bonusTokens = Math.max(8, Math.min(45, Math.round(tiles.length * (pDef?.avgValue ?? 1) * 0.45)));
              for (const ti of tiles) {
                if (this.board[ti] === c && this.shields[ti] < MAX_TILE_SHIELDS) {
                  this.shields[ti] = Math.min(MAX_TILE_SHIELDS, this.shields[ti] + 2);
                }
              }
              conqueredProvince = true;
              this._broadcast({ t: 'province_conquered', provId: pi, name: pDef?.name ?? 'Province', c, bonusTokens, tiles });
            }
          }
        } else if (this.provOwner[pi] === prev && prev !== c) {
          this.provOwner[pi] = 0;
        }
      }

      if (prev > 0) this._checkCollapseForCountry(prev);
    }
    this._recordContrib(c, 1, actorMeta?.activeBadge || '');
    return { kind: 'claimed', conqueredProvince };
  }

  _runShieldSupplyDrop() {
    if (this.totalClaimed < 5) return;
    const claimedProvs = [];
    for (let p = 0; p < this.provTiles.length; p++) {
      const tiles = this.provTiles[p];
      for (let k = 0; k < tiles.length; k++) {
        const ti = tiles[k];
        if (this.board[ti] > 0 && this.shields[ti] < MAX_TILE_SHIELDS) {
          claimedProvs.push(ti);
          break;
        }
      }
    }
    if (!claimedProvs.length) return;
    const drops = Math.min(claimedProvs.length, 2 + ((Math.random() * 3) | 0));
    const updates = [];
    for (let d = 0; d < drops; d++) {
      const pick = (Math.random() * claimedProvs.length) | 0;
      const ti = claimedProvs.splice(pick, 1)[0];
      const add = 1 + (Math.random() < 0.45 ? 1 : 0);
      this.shields[ti] = Math.min(MAX_TILE_SHIELDS, this.shields[ti] + add);
      updates.push([ti, this.shields[ti]]);
      this.dirty = true;
    }
    if (updates.length) this._broadcast({ t: 'shield_spawn', updates });
  }

  // -------------------------------------------------------------------------
  // Alarm
  // -------------------------------------------------------------------------
  async alarm() {
    await this.ensureInitialized();
    this._runShieldSupplyDrop();
    this._saveStateToSql(false);
    if (this._onlineCount() > 0) {
      this._broadcastPresence();
      await this.ctx.storage.setAlarm(Date.now() + SAVE_SHIELD_INTERVAL_MS);
    }
  }

  async _ensureAlarmScheduled() {
    const existing = await this.ctx.storage.getAlarm();
    if (!existing) await this.ctx.storage.setAlarm(Date.now() + SAVE_SHIELD_INTERVAL_MS);
  }

  // -------------------------------------------------------------------------
  // Mega Quiz Engine
  // -------------------------------------------------------------------------
  _pickRandomQuizReward() {
    if (Math.random() < 0.78) {
      return { kind: 'ability', ability: ABILITY_POOL[(Math.random() * ABILITY_POOL.length) | 0] };
    }
    return { kind: 'tokens', amount: 55 };
  }

  _pickRandomQuizProvince() {
    if (!this.provinces.length) return null;
    const p = this.provinces[(Math.random() * this.provinces.length) | 0];
    return { id: p.id, name: p.name, lat: p.lat ?? 30, lng: p.lng ?? 15 };
  }

  _pickFiveQuestions() {
    if (this.quizBank.length <= 5) return this.quizBank.slice();
    const copy = this.quizBank.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, 5);
  }

  _startMegaQuiz(countdownMs = 15_000, questionMs = 10_000) {
    if (this.activeMega || this.quizBank.length === 0) return false;
    const cd = Math.max(500, Math.min(30_000, Number(countdownMs) || 15_000));
    const qd = Math.max(800, Math.min(20_000, Number(questionMs) || 10_000));
    const eventId = `mega-${this.megaSeq++}`;
    const questions = this._pickFiveQuestions();
    const quizProvince = this._pickRandomQuizProvince();
    const startsAt = Date.now() + cd;
    this.activeMega = {
      eventId,
      questions,
      quizProvince,
      qIdx: -1,
      questionMs: qd,
      startsAt,
      participants: new Map(),
      timer: null,
    };
    this._broadcast({ t: 'mega_countdown', eventId, startsAt, countdownMs: cd, total: questions.length, province: quizProvince });
    this.activeMega.timer = setTimeout(() => this._advanceMegaQuestion(), cd);
    return true;
  }

  _advanceMegaQuestion() {
    if (!this.activeMega) return;
    this.activeMega.qIdx++;
    if (this.activeMega.qIdx >= this.activeMega.questions.length) {
      this._finishMegaQuiz();
      return;
    }
    const q = this.activeMega.questions[this.activeMega.qIdx];
    const payload = JSON.stringify({
      t: 'mega_question',
      eventId: this.activeMega.eventId,
      qIdx: this.activeMega.qIdx,
      total: this.activeMega.questions.length,
      category: q.category,
      prompt: q.prompt,
      flagCode: q.flagCode ?? null,
      options: q.options,
      endsAt: Date.now() + this.activeMega.questionMs,
      durationMs: this.activeMega.questionMs,
      province: this.activeMega.quizProvince,
    });
    for (const p of this.activeMega.participants.values()) {
      try { p.socket.send(payload); } catch { /* closed */ }
    }
    this.activeMega.timer = setTimeout(() => this._advanceMegaQuestion(), this.activeMega.questionMs);
  }

  _finishMegaQuiz() {
    if (!this.activeMega) return;
    const ev = this.activeMega;
    if (ev.timer) clearTimeout(ev.timer);
    const standings = Array.from(ev.participants.values())
      .map((p) => ({ id: p.clientId, name: p.name, countryId: p.countryId, score: p.score }))
      .sort((a, b) => b.score - a.score);
    const maxScore = standings[0]?.score ?? 0;
    const winners = maxScore > 0 ? standings.filter((s) => s.score === maxScore) : [];
    const winMultiplier = winners.length === 1 ? 3 : winners.length >= 2 ? 2 : 0;

    for (const p of ev.participants.values()) {
      const isWinner = maxScore > 0 && p.score === maxScore;
      const rewardMultiplier = isWinner ? winMultiplier : 0;
      const rewards = [];
      for (let r = 0; r < rewardMultiplier; r++) rewards.push(this._pickRandomQuizReward());
      try {
        p.socket.send(JSON.stringify({
          t: 'mega_results',
          eventId: ev.eventId,
          standings: standings.slice(0, 10),
          winnerCount: winners.length,
          maxScore,
          myScore: p.score,
          isTie: winners.length >= 2,
          rewardMultiplier,
          rewards,
        }));
      } catch { /* closed */ }
    }
    this.activeMega = null;
  }

  // -------------------------------------------------------------------------
  // HTTP & WebSocket Upgrade Fetch Handler
  // -------------------------------------------------------------------------
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

    await this.ensureInitialized();
    const url = new URL(request.url);
    const { pathname } = url;
    const identity = extractClientIdentity(request);

    if (pathname === '/api/ip-probe') {
      return jsonResponse({ ok: true, ip: identity.ip, subnet: identity.subnet, ipv4: identity.ipv4 });
    }

    if (pathname === '/status' || pathname === '/health') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-worker',
        online: this._onlineCount(),
        totalClaimed: this.totalClaimed,
        tileCount: this.tileCount,
        countries: this.countryCount,
        provinces: this.provinces.length,
        formables: FORMABLES.length,
        activeFormations: this.activeFormations.size,
        chatCount: this.chatHistory.length,
        top: this._topLeaderboard(5),
        contributors: this._topContributors(8),
        megaActive: !!this.activeMega,
      });
    }

    if (pathname.startsWith('/api/auth/')) {
      // Internal DO-to-DO progress hook (never exposed to public internet)
      if (request.method === 'POST' && pathname === '/api/auth/progress' && url.hostname === 'auth.local') {
        const body = await request.json().catch(() => ({}));
        const res = this._applyLocalBadgeProgress(body.username, body.eventType, body.extra || {});
        if (!res) return jsonResponse({ ok: false }, 404);
        return jsonResponse({ ok: true, ...res });
      }

      if (url.hostname !== 'auth.local') {
        const vpn = await this._checkVpnOrProxy(request, identity.ip);
        if (vpn.blocked) return jsonResponse({ ok: false, error: vpn.reason }, 403);
      }

      if (request.method === 'POST' && pathname === '/api/auth/register') {
        const body = await request.json().catch(() => ({}));
        const username = String(body.username ?? '').trim();
        const password = String(body.password ?? '');
        if (!/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
          return jsonResponse({ ok: false, error: 'Username must be 3–20 letters, numbers, _ or -.' }, 400);
        }
        if (password.length < 6) {
          return jsonResponse({ ok: false, error: 'Password must be at least 6 characters.' }, 400);
        }
        const key = username.toLowerCase();
        const existing = this.sql.exec('SELECT 1 FROM accounts WHERE username_lower = ? LIMIT 1', key).toArray();
        if (existing.length > 0) return jsonResponse({ ok: false, error: 'Username is already taken.' }, 409);

        const badges = [];
        if (TESTER_WINDOW_OPEN) grantBadge(badges, 'TESTER');
        if (FOUNDER_USERNAMES.includes(key)) grantBadge(badges, 'FOUNDER');
        const activeBadge = defaultActiveBadge(badges, '');

        const salt = randomHex(16);
        const hash = await hashPassword(password, salt);
        this.sql.exec(
          'INSERT INTO accounts (username_lower, username, salt, hash, created_at, badges, active_badge, stats) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          key,
          username,
          salt,
          hash,
          Date.now(),
          JSON.stringify(badges),
          activeBadge,
          '{}',
        );
        const token = this._createSessionToken(key);
        return jsonResponse({ ok: true, token, username, badges, activeBadge }, 201);
      }

      if (request.method === 'POST' && pathname === '/api/auth/login') {
        const body = await request.json().catch(() => ({}));
        const username = String(body.username ?? '').trim();
        const password = String(body.password ?? '');
        const key = username.toLowerCase();
        const rows = this.sql
          .exec('SELECT username, salt, hash, badges, active_badge FROM accounts WHERE username_lower = ? LIMIT 1', key)
          .toArray();
        const user = rows[0];
        if (!user || !(await verifyPassword(password, user.salt, user.hash))) {
          return jsonResponse({ ok: false, error: 'Invalid username or password.' }, 401);
        }
        const badges = parseJsonArray(user.badges);
        let changed = false;
        if (TESTER_WINDOW_OPEN && grantBadge(badges, 'TESTER')) changed = true;
        if (FOUNDER_USERNAMES.includes(key) && grantBadge(badges, 'FOUNDER')) changed = true;
        const activeBadge = defaultActiveBadge(badges, user.active_badge || '');
        if (activeBadge !== (user.active_badge || '')) changed = true;
        if (changed) {
          this.sql.exec('UPDATE accounts SET badges = ?, active_badge = ? WHERE username_lower = ?', JSON.stringify(badges), activeBadge, key);
        }
        const token = this._createSessionToken(key);
        return jsonResponse({ ok: true, token, username: user.username, badges, activeBadge });
      }

      if (request.method === 'GET' && pathname === '/api/auth/me') {
        const auth = request.headers.get('authorization') || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        const user = this._getUserByToken(token);
        if (!user) return jsonResponse({ ok: false, error: 'Not signed in.' }, 401);
        return jsonResponse({ ok: true, username: user.username, badges: user.badges, activeBadge: user.activeBadge });
      }

      if (request.method === 'POST' && pathname === '/api/auth/badge') {
        const auth = request.headers.get('authorization') || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        const user = this._getUserByToken(token);
        if (!user) return jsonResponse({ ok: false, error: 'Not signed in.' }, 401);
        const body = await request.json().catch(() => ({}));
        const badgeId = String(body.badgeId ?? '').trim().toUpperCase();
        if (badgeId !== '' && !user.badges.includes(badgeId)) {
          return jsonResponse({ ok: false, error: 'You have not unlocked this badge.' }, 403);
        }
        this.sql.exec('UPDATE accounts SET active_badge = ? WHERE username_lower = ?', badgeId, user.username_lower);
        return jsonResponse({ ok: true, badges: user.badges, activeBadge: badgeId });
      }

      if (request.method === 'POST' && pathname === '/api/auth/logout') {
        const auth = request.headers.get('authorization') || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (token) this.sql.exec('DELETE FROM sessions WHERE token = ?', token);
        return jsonResponse({ ok: true });
      }
    }

    if (request.method === 'POST' && pathname === '/trigger-mega-quiz') {
      const opts = await request.json().catch(() => ({}));
      const started = this._startMegaQuiz(opts.countdownMs, opts.questionMs);
      return jsonResponse({ started, eventId: this.activeMega?.eventId ?? null });
    }

    if (pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      return this._handleWebSocket(request, identity);
    }

    return new Response('Not found', { status: 404 });
  }

  async _handleWebSocket(request, identity) {
    // 1. Check active sockets from Hibernation runtime BEFORE accepting a new session
    const duplicate = this._hasDuplicateSession(identity);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    if (duplicate) {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ rejected: true, connectedAt: Date.now() });
      try {
        server.send(JSON.stringify({ t: 'blocked', code: 'IP_LIMIT_EXCEEDED', message: DUP_IP_MSG }));
        server.close(4003, 'IP_LIMIT_EXCEEDED');
      } catch { /* ignore */ }
      return new Response(null, { status: 101, webSocket: client });
    }

    // 2. VPN / Proxy / Datacenter ASN check (127.0.0.1 / ::1 exempt)
    const vpn = await this._checkVpnOrProxy(request, identity.ip);
    if (vpn.blocked) {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ rejected: true, connectedAt: Date.now() });
      try {
        server.send(JSON.stringify({ t: 'blocked', code: 'vpn_blocked', message: vpn.reason }));
        server.close(4004, vpn.reason);
      } catch { /* ignore */ }
      return new Response(null, { status: 101, webSocket: client });
    }

    // Re-check after async VPN fetch to close any race window between simultaneous tabs
    if (this._hasDuplicateSession(identity)) {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ rejected: true, connectedAt: Date.now() });
      try {
        server.send(JSON.stringify({ t: 'blocked', code: 'IP_LIMIT_EXCEEDED', message: DUP_IP_MSG }));
        server.close(4003, 'IP_LIMIT_EXCEEDED');
      } catch { /* ignore */ }
      return new Response(null, { status: 101, webSocket: client });
    }

    const clientId = `p${this.nextClientId++}_${Math.floor(Math.random() * 1000)}`;
    const defaultGuest = `guest_${Math.floor(10000 + Math.random() * 90000)}`;
    const meta = {
      id: clientId,
      ip: identity.ip,
      subnet: identity.subnet,
      ipv4: identity.ipv4,
      connectedAt: Date.now(),
      isGuest: true,
      username: defaultGuest,
      badges: [],
      activeBadge: '',
      maxTroops: GUEST_MAX_TROOPS,
      troops: GUEST_MAX_TROOPS,
      lastTroopAt: Date.now(),
      lastChatAt: 0,
      rejected: false,
    };

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(meta);

    const formationsObj = {};
    for (const [cid, fm] of this.activeFormations.entries()) formationsObj[cid] = fm;

    server.send(JSON.stringify({
      t: 'snapshot',
      ownersRle: encodeUint16Rle(this.board),
      shieldsRle: encodeUint16Rle(this.shields),
      activeFormations: formationsObj,
      contributors: this._topContributors(8),
      online: this._onlineCount(),
      totalClaimed: this.totalClaimed,
    }));

    server.send(JSON.stringify({
      t: 'auth_state',
      isGuest: meta.isGuest,
      username: meta.username,
      maxTroops: meta.maxTroops,
    }));

    if (this.chatHistory.length > 0) {
      server.send(JSON.stringify({ t: 'chat_history', messages: this.chatHistory }));
    }

    if (this.activeMega && this.activeMega.qIdx === -1) {
      server.send(JSON.stringify({
        t: 'mega_countdown',
        eventId: this.activeMega.eventId,
        startsAt: this.activeMega.startsAt,
        countdownMs: Math.max(500, this.activeMega.startsAt - Date.now()),
        total: this.activeMega.questions.length,
        province: this.activeMega.quizProvince,
      }));
    }

    this._broadcastPresence();
    void this._ensureAlarmScheduled();

    return new Response(null, { status: 101, webSocket: client });
  }

  // -------------------------------------------------------------------------
  // WebSocket Hibernation Handlers (Survive DO Sleep!)
  // -------------------------------------------------------------------------
  async webSocketMessage(socket, message) {
    await this.ensureInitialized();
    const meta = socket.deserializeAttachment();
    if (!meta || meta.rejected) return;

    let msg;
    try { msg = JSON.parse(String(message)); } catch { return; }

    let metaDirty = false;
    const rechargeTroops = () => {
      const now = Date.now();
      const dt = Math.max(0, (now - meta.lastTroopAt) / 1000);
      meta.lastTroopAt = now;
      meta.troops = Math.min(meta.maxTroops, meta.troops + dt * 1.35);
      metaDirty = true;
    };

    if (msg.t === 'auth') {
      const user = await this._verifyToken(msg.token);
      if (user) {
        meta.isGuest = false;
        meta.username = user.username;
        meta.badges = user.badges || [];
        meta.activeBadge = user.activeBadge || '';
        meta.maxTroops = AUTH_MAX_TROOPS;
        meta.troops = Math.max(meta.troops, 80);
      } else {
        meta.isGuest = true;
        const requested = String(msg.guestName || '');
        if (/^guest_\d{5}$/.test(requested)) meta.username = requested;
        meta.badges = [];
        meta.activeBadge = '';
        meta.maxTroops = GUEST_MAX_TROOPS;
        meta.troops = Math.min(meta.troops, GUEST_MAX_TROOPS);
      }
      metaDirty = true;
      socket.send(JSON.stringify({
        t: 'auth_state',
        isGuest: meta.isGuest,
        username: meta.username,
        badges: meta.badges,
        activeBadge: meta.activeBadge,
        maxTroops: meta.maxTroops,
      }));
    } else if (msg.t === 'set_badge') {
      const badgeId = String(msg.badgeId || '').trim().toUpperCase();
      if (!meta.isGuest && (badgeId === '' || (meta.badges || []).includes(badgeId))) {
        meta.activeBadge = badgeId;
        metaDirty = true;
      }
    } else if (msg.t === 'claim' || msg.t === 'CAPTURE' || msg.t === 'ATTACK') {
      const i = msg.i | 0;
      const c = msg.c | 0;
      if (i >= 0 && i < this.tileCount && c >= 1 && c <= this.countryCount) {
        if (this._checkActionThrottle(socket, meta, i)) {
          rechargeTroops();
          if (meta.troops >= 1) {
            // Deduct troop cost atomically BEFORE mutating tile state
            meta.troops = Math.max(0, meta.troops - 1);
            const res = this._hitOrClaimTile(i, c, meta);
            if (res.kind === 'claimed') {
              this._broadcast({ t: 'claim', i, c }, socket);
              if (res.conqueredProvince && !meta.isGuest) {
                void this._recordBadgeProgress(meta.username, 'province_captured', {}, socket);
              }
            } else if (res.kind === 'shield_hit') {
              this._broadcast({ t: 'shield_hit', i, shields: res.remaining, c });
            }
          }
        }
      }
    } else if (msg.t === 'form_empire') {
      const cid = msg.countryId | 0;
      const formableId = String(msg.formableId || '');
      const def = FORMABLE_BY_ID.get(formableId);
      const country = this.countries[cid - 1];
      if (def && country && (isAllowedStart(def, country.id) || isAllowedStart(def, country.code))) {
        const cdKey = `${cid}:${def.id}`;
        if ((this.formationCooldowns.get(cdKey) ?? 0) > Date.now()) {
          socket.send(JSON.stringify({ t: 'formation_error', message: 'Empire is still on collapse cooldown.' }));
        } else {
          const ev = evaluateFormableProgress(def, this.formableTileSets.get(def.id), cid, this.board);
          if (!ev.eligible) {
            socket.send(JSON.stringify({ t: 'formation_error', message: `Requirements not met (${ev.progressLabel}).` }));
          } else {
            const atlasMeta = this.formableAtlasById.get(def.id);
            const record = {
              formableId: def.id,
              name: def.name,
              color: def.color,
              atlasIndex: atlasMeta?.atlasIndex ?? country.atlasIndex,
              formedAt: Date.now(),
              controlledKeys: ev.controlledKeys,
            };
            this.activeFormations.set(cid, record);
            this.dirty = true;
            this._saveStateToSql(true);
            this._broadcast({ t: 'formation_formed', countryId: cid, ...record, byName: meta.username });
            if (!meta.isGuest) {
              void this._recordBadgeProgress(meta.username, 'formed_empire', { formableId: def.id }, socket);
            }
          }
        }
      }
    } else if (msg.t === 'ability_bomb') {
      const target = msg.target | 0;
      const c = msg.c | 0;
      const tiles = Array.isArray(msg.tiles) ? msg.tiles.slice(0, 20).map((x) => x | 0) : [];
      if (c >= 1 && c <= this.countryCount && target >= 0 && target < this.tileCount) {
        if (this._checkActionThrottle(socket, meta, target)) {
          const claimed = [];
          const shieldHits = [];
          for (const idx of tiles) {
            const res = this._hitOrClaimTile(idx, c, meta);
            if (res.kind === 'claimed') {
              claimed.push(idx);
              if (res.conqueredProvince && !meta.isGuest) {
                void this._recordBadgeProgress(meta.username, 'province_captured', {}, socket);
              }
            } else if (res.kind === 'shield_hit') {
              shieldHits.push([idx, res.remaining]);
            }
          }
          this._broadcast({ t: 'ability_bomb', target, claimed, shieldHits, c });
        }
      }
    } else if (msg.t === 'ability_shield' || msg.t === 'REINFORCE') {
      const i = msg.i | 0;
      const c = msg.c | 0;
      if (i >= 0 && i < this.tileCount && c >= 1 && c <= this.countryCount) {
        if (this._checkActionThrottle(socket, meta, i)) {
          rechargeTroops();
          if (this.board[i] === c && this.shields[i] < MAX_TILE_SHIELDS && meta.troops >= 1) {
            meta.troops = Math.max(0, meta.troops - 1);
            this.shields[i]++;
            if (!meta.isGuest) this.tileOwners.set(i, meta.username);
            this.dirty = true;
            this._broadcast({ t: 'ability_shield', i, shields: this.shields[i], c });
          }
        }
      }
    } else if (msg.t === 'ability_spear') {
      const c = msg.c | 0;
      const tiles = Array.isArray(msg.tiles) ? msg.tiles.slice(0, 6).map((x) => x | 0) : [];
      if (c >= 1 && c <= this.countryCount && tiles.length > 0) {
        if (this._checkActionThrottle(socket, meta, tiles[0])) {
          const claimed = [];
          const shieldHits = [];
          for (const idx of tiles) {
            const res = this._hitOrClaimTile(idx, c, meta);
            if (res.kind === 'claimed') {
              claimed.push(idx);
              if (res.conqueredProvince && !meta.isGuest) {
                void this._recordBadgeProgress(meta.username, 'province_captured', {}, socket);
              }
            } else if (res.kind === 'shield_hit') {
              shieldHits.push([idx, res.remaining]);
            }
          }
          this._broadcast({ t: 'ability_spear', claimed, shieldHits, c });
        }
      }
    } else if (msg.t === 'chat_send') {
      if (meta.isGuest) {
        socket.send(JSON.stringify({
          t: 'chat_error',
          message: 'Create a free account to unlock chat & remove the 40-troop limit',
        }));
      } else {
        const now = Date.now();
        if (now - meta.lastChatAt >= CHAT_COOLDOWN_MS) {
          const text = String(msg.text ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
          if (text) {
            meta.lastChatAt = now;
            metaDirty = true;
            const entry = {
              id: `m${this.chatSeq++}`,
              countryId: Math.max(1, Math.min(this.countryCount, Number(msg.countryId) || 1)),
              name: meta.username,
              badge: meta.activeBadge || '',
              text,
              at: now,
            };
            this.chatHistory.push(entry);
            if (this.chatHistory.length > CHAT_MAX_HISTORY) this.chatHistory.shift();
            this._broadcast({ t: 'chat_message', ...entry });
          }
        }
      }
    } else if (msg.t === 'trigger_mega_quiz') {
      this._startMegaQuiz(msg.countdownMs, msg.questionMs);
    } else if (msg.t === 'mega_join' && this.activeMega && msg.eventId === this.activeMega.eventId) {
      this.activeMega.participants.set(meta.id, {
        clientId: meta.id,
        socket,
        name: meta.username,
        countryId: Number(msg.countryId) || 1,
        score: 0,
        answers: new Set(),
      });
    } else if (msg.t === 'mega_answer' && this.activeMega && msg.eventId === this.activeMega.eventId) {
      const p = this.activeMega.participants.get(meta.id);
      const qIdx = msg.qIdx | 0;
      if (p && qIdx === this.activeMega.qIdx && !p.answers.has(qIdx)) {
        p.answers.add(qIdx);
        const correct = this.activeMega.questions[qIdx]?.answer === (msg.choice | 0);
        if (correct) {
          p.score++;
          if (!meta.isGuest) void this._recordBadgeProgress(meta.username, 'quiz_correct', {}, socket);
        }
        socket.send(JSON.stringify({
          t: 'mega_answer_ack',
          eventId: this.activeMega.eventId,
          qIdx,
          correct,
          correctIndex: this.activeMega.questions[qIdx]?.answer,
          score: p.score,
        }));
      }
    } else if (msg.t === 'ping') {
      socket.send(JSON.stringify({ t: 'pong', online: this._onlineCount() }));
    }

    if (metaDirty) {
      try { socket.serializeAttachment(meta); } catch { /* ignore */ }
    }
  }

  async webSocketClose(socket) {
    await this.ensureInitialized();
    const meta = socket.deserializeAttachment();
    if (meta && !meta.rejected) {
      this.rateWindows.delete(meta.id);
      this.lastActionByClient.delete(meta.id);
      if (this.activeMega) this.activeMega.participants.delete(meta.id);
      this._saveStateToSql(false);
      this._broadcastPresence();
    }
  }

  async webSocketError(socket) {
    await this.webSocketClose(socket);
  }
}
