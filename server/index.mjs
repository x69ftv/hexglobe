#!/usr/bin/env node
/**
 * Hexglobe — Single-Port Production HTTP + WebSocket Server
 *
 * - Single port (`process.env.PORT || 3001`) on `0.0.0.0` with WS at `/ws`
 * - Authoritative Uint16Array board + hit-based Uint8Array shields (0..8/tile)
 * - Higher Shield spawn rate (+2/tile on conquest + 20s periodic supply drops)
 * - 41 Formable Empires & Unions (incl. Kurdistan-exclusive Median Empire) + Collapse mechanic
 * - IP Anti-Cheat: 1 browser/session per IP + VPN/proxy blocker (127.0.0.1 / ::1 exempt)
 * - Accounts: Register/Login (scryptSync + server/data/accounts.json), guest_<5 digits> capped at 40 troops & no chat
 * - Global Lobby Chat + 5-Question Mega Quiz with quizProvince beacon
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, statSync, createReadStream } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { BADGE_BY_ID, FOUNDER_USERNAMES, TESTER_WINDOW_OPEN } from '../shared/badges.js';
import {
  COLLAPSE_COOLDOWN_MS,
  FORMABLES,
  FORMABLE_BY_ID,
  buildFormableTileSets,
  evaluateFormableProgress,
  isAllowedStart,
} from '../shared/formables.js';

const serverDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(serverDir, '..');
const metaPath = resolve(root, 'public/data/world-meta.json');
const gridPath = resolve(root, 'public/data/world-grid.bin');
const atlasPath = resolve(root, 'public/data/flag-atlas.json');
const quizPath = resolve(root, 'public/data/quiz-questions.json');
const distDir = resolve(root, 'dist');
const snapshotPath = resolve(serverDir, 'world-snapshot.bin');
const shieldSnapPath = resolve(serverDir, 'shields-snapshot.bin');
const accountsPath = resolve(serverDir, 'data/accounts.json');

const PORT = Number(process.env.PORT) || 3001;
const IS_PROD = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
const SAVE_INTERVAL_MS = 15_000;
const SHIELD_DROP_INTERVAL_MS = 20_000;
const MAX_TILE_SHIELDS = 8;
const PROVINCE_COOLDOWN_MS = 300_000;
const RATE_LIMIT_MAX = 35;
const RATE_LIMIT_WINDOW_MS = 1000;
const CHAT_COOLDOWN_MS = 2000;
const CHAT_MAX_HISTORY = 100;
const GUEST_MAX_TROOPS = 40;
const AUTH_MAX_TROOPS = 120;
const VPN_CACHE_TTL_MS = 15 * 60_000;
const ABILITY_POOL = ['bomb', 'fill', 'shield', 'shield', 'spear', 'overcharge'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
};

function encodeUint16Rle(arr) {
  const n = arr.length;
  if (n === 0) return '';
  const parts = [];
  let cur = arr[0];
  let run = 1;
  for (let i = 1; i < n; i++) {
    const v = arr[i];
    if (v === cur) run++;
    else { parts.push(run > 1 ? `${cur}:${run}` : String(cur)); cur = v; run = 1; }
  }
  parts.push(run > 1 ? `${cur}:${run}` : String(cur));
  return parts.join(',');
}

// ---------------------------------------------------------------------------
// Load Static Binary World Data & Formable Tile Sets
// ---------------------------------------------------------------------------
const worldMeta = JSON.parse(readFileSync(metaPath, 'utf8'));
const gridRaw = readFileSync(gridPath);
const gridBuf = gridRaw.buffer.slice(gridRaw.byteOffset, gridRaw.byteOffset + gridRaw.byteLength);
const gridDv = new DataView(gridBuf);
const tileCount = gridDv.getUint32(8, true);
let gridOff = 16 + tileCount * 4;
const countryIndices = new Uint16Array(gridBuf, gridOff, tileCount); gridOff += tileCount * 2;
const provinceIndices = new Uint16Array(gridBuf, gridOff, tileCount);

const atlasData = existsSync(atlasPath) ? JSON.parse(readFileSync(atlasPath, 'utf8')) : { formables: [] };
const quizBank = existsSync(quizPath) ? JSON.parse(readFileSync(quizPath, 'utf8')) : [];
const formableAtlasById = new Map((atlasData.formables ?? []).map((f) => [f.id, f]));

const countries = worldMeta.countries;
const countryCount = countries.length;
const provinces = worldMeta.provinces ?? [];
const formableTileSets = buildFormableTileSets({
  tileCount,
  countries,
  provinces,
  countryIndices,
  provinceIndices,
});

const board = new Uint16Array(tileCount);
const shields = new Uint8Array(tileCount);
const counts = new Int32Array(countryCount + 1);
const provTiles = Array.from({ length: provinces.length }, () => []);
const provCounts = Array.from({ length: provinces.length }, () => new Map());
const provOwner = new Int32Array(provinces.length);
const provCooldownUntil = new Float64Array(provinces.length);
const activeFormations = new Map(); // countryId -> { formableId, name, color, atlasIndex, formedAt, controlledKeys }
const formationCooldowns = new Map(); // `${countryId}:${formableId}` -> expiresAt
const contributors = new Map();
const chatHistory = [];
let chatSeq = 1;
let totalClaimed = 0;
let dirty = false;

for (let i = 0; i < tileCount; i++) {
  const pi = provinceIndices[i];
  if (pi !== undefined && pi < provTiles.length) provTiles[pi].push(i);
}

// ---------------------------------------------------------------------------
// Accounts Store (scryptSync + persistent server/data/accounts.json)
// ---------------------------------------------------------------------------
let accountsDb = { users: {}, sessions: {} }; // users[lower] = { username, salt, hash, createdAt }; sessions[token] = lower

function loadAccounts() {
  if (!existsSync(accountsPath)) return;
  try {
    const parsed = JSON.parse(readFileSync(accountsPath, 'utf8'));
    accountsDb = {
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    };
  } catch (err) { console.warn('[auth] Failed to load accounts.json:', err.message); }
}

function saveAccounts() {
  try {
    mkdirSync(dirname(accountsPath), { recursive: true });
    writeFileSync(`${accountsPath}.tmp`, JSON.stringify(accountsDb, null, 2));
    renameSync(`${accountsPath}.tmp`, accountsPath);
  } catch (err) { console.error('[auth] Failed to save accounts.json:', err.message); }
}

function hashPassword(password, saltHex) {
  return crypto.scryptSync(String(password), saltHex, 64).toString('hex');
}

function verifyPassword(password, saltHex, expectedHex) {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function getUserByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const key = accountsDb.sessions[token];
  if (!key) return null;
  return accountsDb.users[key] ?? null;
}

function createSessionToken(userKey) {
  const token = crypto.randomBytes(24).toString('hex');
  accountsDb.sessions[token] = userKey;
  saveAccounts();
  return token;
}

loadAccounts();

// ---------------------------------------------------------------------------
// IP Anti-Cheat: Single-session IP lock + VPN/Proxy blocker
// ---------------------------------------------------------------------------
const activeIpSessions = new Map(); // ip -> socket
const vpnCache = new Map(); // ip -> { blocked: boolean, reason: string | null, expiresAt: number }

function normalizeIp(raw) {
  if (!raw) return 'unknown';
  let ip = String(raw).split(',')[0].trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return normalizeIp(xff);
  const realIp = req.headers['x-real-ip'];
  if (realIp) return normalizeIp(realIp);
  return normalizeIp(req.socket?.remoteAddress || '');
}

function isLocalIp(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost' || ip === '';
}

function hasProxyHeaders(req) {
  const h = req.headers || {};
  return Boolean(h['via'] || h['x-proxy-id'] || h['forwarded']);
}

async function checkVpnOrProxy(req, ip) {
  if (isLocalIp(ip)) return { blocked: false };
  if (hasProxyHeaders(req)) {
    return { blocked: true, reason: 'VPNs and proxies are not allowed' };
  }
  const now = Date.now();
  const cached = vpnCache.get(ip);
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
      const entry = { blocked, reason: blocked ? 'VPNs and proxies are not allowed' : null, expiresAt: now + VPN_CACHE_TTL_MS };
      vpnCache.set(ip, entry);
      if (blocked) return { blocked: true, reason: entry.reason };
    }
  } catch {
    // Fail open on external API timeout/rate-limit so legitimate players are never locked out.
  }
  return { blocked: false };
}

// ---------------------------------------------------------------------------
// World Board & Snapshots
// ---------------------------------------------------------------------------
function rebuildCounts() {
  counts.fill(0);
  provOwner.fill(0);
  for (const m of provCounts) m.clear();
  totalClaimed = 0;
  for (let i = 0; i < tileCount; i++) {
    const c = board[i];
    if (c > 0 && c <= countryCount) {
      counts[c]++;
      totalClaimed++;
      const pi = provinceIndices[i];
      if (pi !== undefined && pi < provCounts.length) {
        const m = provCounts[pi];
        m.set(c, (m.get(c) ?? 0) + 1);
      }
    } else {
      board[i] = 0;
      shields[i] = 0;
    }
  }
  for (let p = 0; p < provCounts.length; p++) {
    const m = provCounts[p];
    if (m.size === 1) {
      const [cid, cnt] = m.entries().next().value;
      if (cnt === provTiles[p].length) provOwner[p] = cid;
    }
  }
}

function loadSnapshot() {
  if (existsSync(snapshotPath)) {
    try {
      const buf = readFileSync(snapshotPath);
      if (buf.byteLength === board.byteLength) {
        board.set(new Uint16Array(buf.buffer, buf.byteOffset, tileCount));
      }
    } catch (err) { console.warn('[ws] Failed to load world snapshot:', err.message); }
  }
  if (existsSync(shieldSnapPath)) {
    try {
      const buf = readFileSync(shieldSnapPath);
      if (buf.byteLength === shields.byteLength) {
        shields.set(new Uint8Array(buf.buffer, buf.byteOffset, tileCount));
      }
    } catch (err) { console.warn('[ws] Failed to load shield snapshot:', err.message); }
  }
  rebuildCounts();
  console.log(`[ws] Loaded snapshot: ${totalClaimed}/${tileCount} tiles claimed`);
}

function saveSnapshot() {
  if (!dirty) return;
  try {
    mkdirSync(dirname(snapshotPath), { recursive: true });
    writeFileSync(`${snapshotPath}.tmp`, Buffer.from(board.buffer, board.byteOffset, board.byteLength));
    renameSync(`${snapshotPath}.tmp`, snapshotPath);
    writeFileSync(`${shieldSnapPath}.tmp`, Buffer.from(shields.buffer, shields.byteOffset, shields.byteLength));
    renameSync(`${shieldSnapPath}.tmp`, shieldSnapPath);
    dirty = false;
  } catch (err) { console.error('[ws] Failed to save snapshot:', err.message); }
}

function topContributors(limit = 8) {
  return Array.from(contributors.values()).sort((a, b) => b.clicks - a.clicks).slice(0, limit);
}

function recordContrib(c, n = 1) {
  const prev = contributors.get(c);
  if (prev) prev.clicks += n;
  else contributors.set(c, { countryId: c, clicks: n });
}

function checkCollapseForCountry(cid) {
  const active = activeFormations.get(cid);
  if (!active) return;
  const def = FORMABLE_BY_ID.get(active.formableId);
  if (!def) return;
  const ev = evaluateFormableProgress(def, formableTileSets.get(def.id), cid, board, active.controlledKeys);
  active.controlledKeys = ev.controlledKeys;
  if (ev.shouldCollapse) {
    activeFormations.delete(cid);
    const cdUntil = Date.now() + COLLAPSE_COOLDOWN_MS;
    formationCooldowns.set(`${cid}:${def.id}`, cdUntil);
    const orig = countries[cid - 1];
    broadcast({
      t: 'formation_collapsed',
      countryId: cid,
      formableId: def.id,
      empireName: def.name,
      originalName: orig?.name ?? 'Homeland',
      cooldownUntil: cdUntil,
    });
  }
}

function hitOrClaimTile(i, c) {
  if (i < 0 || i >= tileCount || c < 1 || c > countryCount) return { kind: 'invalid' };
  const prev = board[i];
  if (prev > 0 && prev !== c && shields[i] > 0) {
    shields[i]--;
    dirty = true;
    return { kind: 'shield_hit', remaining: shields[i] };
  }
  if (prev !== c) {
    if (prev > 0) counts[prev]--;
    else totalClaimed++;
    counts[c]++;
    board[i] = c;
    dirty = true;

    const pi = provinceIndices[i];
    if (pi !== undefined && pi < provCounts.length) {
      const m = provCounts[pi];
      if (prev > 0) {
        const pc = (m.get(prev) ?? 1) - 1;
        if (pc <= 0) m.delete(prev);
        else m.set(prev, pc);
      }
      const nc = (m.get(c) ?? 0) + 1;
      m.set(c, nc);
      const tiles = provTiles[pi];
      if (tiles.length > 0 && nc === tiles.length) {
        if (provOwner[pi] !== c) {
          provOwner[pi] = c;
          const now = Date.now();
          if (now >= provCooldownUntil[pi]) {
            provCooldownUntil[pi] = now + PROVINCE_COOLDOWN_MS;
            const pDef = provinces[pi];
            const bonusTokens = Math.max(8, Math.min(45, Math.round(tiles.length * (pDef?.avgValue ?? 1) * 0.65)));
            // Higher shield spawn rate: +2 shield layers per tile on province conquest (capped at 8).
            for (const ti of tiles) {
              if (board[ti] === c && shields[ti] < MAX_TILE_SHIELDS) {
                shields[ti] = Math.min(MAX_TILE_SHIELDS, shields[ti] + 2);
              }
            }
            broadcast({ t: 'province_conquered', provId: pi, name: pDef?.name ?? 'Province', c, bonusTokens, tiles });
          }
        }
      } else if (provOwner[pi] === prev && prev !== c) {
        provOwner[pi] = 0;
      }
    }

    if (prev > 0) checkCollapseForCountry(prev);
  }
  recordContrib(c, 1);
  return { kind: 'claimed' };
}

/** Periodic shield supply drop so numbered shield icons spawn noticeably across the map. */
function runShieldSupplyDrop() {
  if (totalClaimed < 5) return;
  const claimedProvs = [];
  for (let p = 0; p < provTiles.length; p++) {
    const tiles = provTiles[p];
    for (let k = 0; k < tiles.length; k++) {
      const ti = tiles[k];
      if (board[ti] > 0 && shields[ti] < MAX_TILE_SHIELDS) {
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
    shields[ti] = Math.min(MAX_TILE_SHIELDS, shields[ti] + add);
    updates.push([ti, shields[ti]]);
    dirty = true;
  }
  if (updates.length) broadcast({ t: 'shield_spawn', updates });
}

function topLeaderboard(limit = 5) {
  const list = [];
  for (let c = 1; c <= countryCount; c++) {
    if (counts[c] > 0) list.push({ countryId: c, count: counts[c] });
  }
  list.sort((a, b) => b.count - a.count);
  return list.slice(0, limit);
}

function pickRandomQuizReward() {
  if (Math.random() < 0.78) {
    return { kind: 'ability', ability: ABILITY_POOL[(Math.random() * ABILITY_POOL.length) | 0] };
  }
  return { kind: 'tokens', amount: 55 };
}

function pickRandomQuizProvince() {
  if (!provinces.length) return null;
  const p = provinces[(Math.random() * provinces.length) | 0];
  return { id: p.id, name: p.name, lat: p.lat ?? 30, lng: p.lng ?? 15 };
}

function readJsonBody(req) {
  return new Promise((resolveBody) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8192) req.destroy();
    });
    req.on('end', () => {
      try { resolveBody(body ? JSON.parse(body) : {}); } catch { resolveBody({}); }
    });
    req.on('error', () => resolveBody({}));
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end('Bad request'); return; }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  let fullPath = resolve(distDir, rel);
  if (fullPath !== distDir && !fullPath.startsWith(distDir + sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  let stat = existsSync(fullPath) ? statSync(fullPath) : null;
  if (!stat || stat.isDirectory()) {
    if (!extname(decoded)) {
      const indexPath = resolve(distDir, 'index.html');
      if (existsSync(indexPath)) { fullPath = indexPath; stat = statSync(indexPath); }
      else stat = null;
    } else stat = null;
  }
  if (!stat) { res.writeHead(404); res.end('Not found'); return; }
  const ext = extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const cacheControl = ext === '.html'
    ? 'no-cache'
    : decoded.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600';
  res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': stat.size, 'Cache-Control': cacheControl });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(fullPath).pipe(res);
}

loadSnapshot();

// ---------------------------------------------------------------------------
// HTTP Server (Auth API, Status, Mega Quiz, Production Static Serving)
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const pathname = (req.url || '/').split('?')[0];
  const ip = getClientIp(req);

  if (pathname === '/api/ip-probe') {
    sendJson(res, 200, { ok: true, ip });
    return;
  }

  if (pathname === '/status' || pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      online: wss.clients.size,
      totalClaimed,
      tileCount,
      countries: countryCount,
      provinces: provinces.length,
      formables: FORMABLES.length,
      activeFormations: activeFormations.size,
      chatCount: chatHistory.length,
      top: topLeaderboard(5),
      contributors: topContributors(8),
      megaActive: !!activeMega,
    });
    return;
  }

  // Auth endpoints (with VPN/proxy gate)
  if (pathname.startsWith('/api/auth/')) {
    const vpn = await checkVpnOrProxy(req, ip);
    if (vpn.blocked) { sendJson(res, 403, { ok: false, error: vpn.reason }); return; }

    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      if (!/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
        sendJson(res, 400, { ok: false, error: 'Username must be 3–20 letters, numbers, _ or -.' });
        return;
      }
      if (password.length < 6) {
        sendJson(res, 400, { ok: false, error: 'Password must be at least 6 characters.' });
        return;
      }
      const key = username.toLowerCase();
      if (accountsDb.users[key]) {
        sendJson(res, 409, { ok: false, error: 'Username is already taken.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(password, salt);
      const badges = [];
      if (TESTER_WINDOW_OPEN) badges.push('TESTER');
      if (FOUNDER_USERNAMES.includes(key)) badges.push('FOUNDER');
      const activeBadge = badges.includes('FOUNDER') ? 'FOUNDER' : badges[0] || '';
      accountsDb.users[key] = { username, salt, hash, createdAt: Date.now(), badges, activeBadge };
      const token = createSessionToken(key);
      sendJson(res, 201, { ok: true, token, username, badges, activeBadge });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      const key = username.toLowerCase();
      const user = accountsDb.users[key];
      if (!user || !verifyPassword(password, user.salt, user.hash)) {
        sendJson(res, 401, { ok: false, error: 'Invalid username or password.' });
        return;
      }
      if (!Array.isArray(user.badges)) user.badges = [];
      if (TESTER_WINDOW_OPEN && !user.badges.includes('TESTER')) user.badges.push('TESTER');
      if (FOUNDER_USERNAMES.includes(key) && !user.badges.includes('FOUNDER')) user.badges.push('FOUNDER');
      if (!user.activeBadge || !user.badges.includes(user.activeBadge)) {
        user.activeBadge = user.badges.includes('FOUNDER') ? 'FOUNDER' : user.badges[0] || '';
      }
      saveAccounts();
      const token = createSessionToken(key);
      sendJson(res, 200, { ok: true, token, username: user.username, badges: user.badges, activeBadge: user.activeBadge });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/auth/me') {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const user = getUserByToken(token);
      if (!user) { sendJson(res, 401, { ok: false, error: 'Not signed in.' }); return; }
      const badges = Array.isArray(user.badges) ? user.badges : [];
      const activeBadge = user.activeBadge || '';
      sendJson(res, 200, { ok: true, username: user.username, badges, activeBadge });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/badge') {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const user = getUserByToken(token);
      if (!user) { sendJson(res, 401, { ok: false, error: 'Not signed in.' }); return; }
      const body = await readJsonBody(req);
      const badgeId = String(body.badgeId ?? '').trim().toUpperCase();
      const badges = Array.isArray(user.badges) ? user.badges : [];
      if (badgeId !== '' && (!BADGE_BY_ID.has(badgeId) || !badges.includes(badgeId))) {
        sendJson(res, 403, { ok: false, error: 'You have not unlocked this badge.' });
        return;
      }
      user.activeBadge = badgeId;
      saveAccounts();
      sendJson(res, 200, { ok: true, badges, activeBadge: badgeId });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (token && accountsDb.sessions[token]) {
        delete accountsDb.sessions[token];
        saveAccounts();
      }
      sendJson(res, 200, { ok: true });
      return;
    }
  }

  if (req.method === 'POST' && pathname === '/trigger-mega-quiz') {
    const opts = await readJsonBody(req);
    const started = startMegaQuiz(opts.countdownMs, opts.questionMs);
    sendJson(res, 200, { started, eventId: activeMega?.eventId ?? null });
    return;
  }

  if (IS_PROD && (req.method === 'GET' || req.method === 'HEAD')) {
    serveStatic(req, res, pathname);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server, path: '/ws' });
let nextClientId = 1;
const clientMeta = new Map();

function broadcast(payload, exclude) {
  const raw = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client !== exclude && client.readyState === WebSocket.OPEN) client.send(raw);
  }
}

function broadcastPresence() {
  broadcast({ t: 'presence', online: wss.clients.size, top: topLeaderboard(5), contributors: topContributors(8) });
}

// ---------------------------------------------------------------------------
// Mega Quiz Engine
// ---------------------------------------------------------------------------
let activeMega = null;
let megaSeq = 1;
let megaScheduleTimer = null;

function scheduleNextMegaQuiz() {
  clearTimeout(megaScheduleTimer);
  const delay = (12 + Math.random() * 3) * 60_000;
  megaScheduleTimer = setTimeout(() => {
    if (wss.clients.size > 0 && !activeMega) startMegaQuiz();
    else scheduleNextMegaQuiz();
  }, delay);
}

function pickFiveQuestions() {
  if (quizBank.length <= 5) return quizBank.slice();
  const copy = quizBank.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 5);
}

function startMegaQuiz(countdownMs = 15_000, questionMs = 10_000) {
  if (activeMega || quizBank.length === 0) return false;
  const cd = Math.max(500, Math.min(30_000, Number(countdownMs) || 15_000));
  const qd = Math.max(800, Math.min(20_000, Number(questionMs) || 10_000));
  const eventId = `mega-${megaSeq++}`;
  const questions = pickFiveQuestions();
  const quizProvince = pickRandomQuizProvince();
  const startsAt = Date.now() + cd;
  activeMega = { eventId, questions, quizProvince, qIdx: -1, questionMs: qd, startsAt, participants: new Map(), timers: [] };
  broadcast({ t: 'mega_countdown', eventId, startsAt, countdownMs: cd, total: questions.length, province: quizProvince });
  activeMega.timers.push(setTimeout(() => advanceMegaQuestion(), cd));
  return true;
}

function advanceMegaQuestion() {
  if (!activeMega) return;
  activeMega.qIdx++;
  if (activeMega.qIdx >= activeMega.questions.length) { finishMegaQuiz(); return; }
  const q = activeMega.questions[activeMega.qIdx];
  const payload = {
    t: 'mega_question',
    eventId: activeMega.eventId,
    qIdx: activeMega.qIdx,
    total: activeMega.questions.length,
    category: q.category,
    prompt: q.prompt,
    flagCode: q.flagCode ?? null,
    options: q.options,
    endsAt: Date.now() + activeMega.questionMs,
    durationMs: activeMega.questionMs,
    province: activeMega.quizProvince,
  };
  for (const p of activeMega.participants.values()) {
    if (p.socket.readyState === WebSocket.OPEN) p.socket.send(JSON.stringify(payload));
  }
  activeMega.timers.push(setTimeout(() => advanceMegaQuestion(), activeMega.questionMs));
}

function finishMegaQuiz() {
  if (!activeMega) return;
  const ev = activeMega;
  ev.timers.forEach((t) => clearTimeout(t));
  const standings = Array.from(ev.participants.values())
    .map((p) => ({ id: p.clientId, name: p.name, countryId: p.countryId, score: p.score }))
    .sort((a, b) => b.score - a.score);
  const maxScore = standings[0]?.score ?? 0;
  const winners = maxScore > 0 ? standings.filter((s) => s.score === maxScore) : [];
  const winMultiplier = winners.length === 1 ? 3 : winners.length >= 2 ? 2 : 0;

  for (const p of ev.participants.values()) {
    if (p.socket.readyState !== WebSocket.OPEN) continue;
    const isWinner = maxScore > 0 && p.score === maxScore;
    const rewardMultiplier = isWinner ? winMultiplier : 0;
    const rewards = [];
    for (let r = 0; r < rewardMultiplier; r++) rewards.push(pickRandomQuizReward());
    p.socket.send(JSON.stringify({
      t: 'mega_results', eventId: ev.eventId, standings: standings.slice(0, 10),
      winnerCount: winners.length, maxScore, myScore: p.score, isTie: winners.length >= 2, rewardMultiplier, rewards,
    }));
  }
  activeMega = null;
  scheduleNextMegaQuiz();
}

scheduleNextMegaQuiz();

// ---------------------------------------------------------------------------
// WebSocket Connections (with IP Anti-Cheat, Auth, Guest 40-Troop Cap)
// ---------------------------------------------------------------------------
wss.on('connection', async (socket, req) => {
  const ip = getClientIp(req);

  // 1. Single-session IP lock
  const existing = activeIpSessions.get(ip);
  if (existing && existing.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({
      t: 'blocked',
      code: 'IP_LIMIT_EXCEEDED',
      message: 'Duplicate Session Blocked: Only 1 browser per IP is allowed.',
    }));
    socket.close(4003, 'IP_LIMIT_EXCEEDED');
    return;
  }

  // Reserve slot immediately before async VPN check to prevent concurrent race.
  activeIpSessions.set(ip, socket);

  // 2. VPN / Proxy blocker (127.0.0.1 / ::1 exempt)
  const vpn = await checkVpnOrProxy(req, ip);
  if (vpn.blocked) {
    if (activeIpSessions.get(ip) === socket) activeIpSessions.delete(ip);
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ t: 'blocked', code: 'vpn_blocked', message: vpn.reason }));
      socket.close(4004, vpn.reason);
    }
    return;
  }

  if (socket.readyState !== WebSocket.OPEN) {
    if (activeIpSessions.get(ip) === socket) activeIpSessions.delete(ip);
    return;
  }

  const clientId = `p${nextClientId++}`;
  const defaultGuest = `guest_${Math.floor(10000 + Math.random() * 90000)}`;
  const meta = {
    id: clientId,
    ip,
    isGuest: true,
    username: defaultGuest,
    maxTroops: GUEST_MAX_TROOPS,
    troops: GUEST_MAX_TROOPS,
    lastTroopAt: Date.now(),
    lastChatAt: 0,
  };
  clientMeta.set(socket, meta);
  const timestamps = [];

  const rechargeTroops = () => {
    const now = Date.now();
    const dt = Math.max(0, (now - meta.lastTroopAt) / 1000);
    meta.lastTroopAt = now;
    meta.troops = Math.min(meta.maxTroops, meta.troops + dt * 1.35);
  };

  // Serialize active formations for snapshot.
  const formationsObj = {};
  for (const [cid, fm] of activeFormations.entries()) formationsObj[cid] = fm;

  socket.send(JSON.stringify({
    t: 'snapshot',
    ownersRle: encodeUint16Rle(board),
    shieldsRle: encodeUint16Rle(shields),
    activeFormations: formationsObj,
    contributors: topContributors(8),
    online: wss.clients.size,
    totalClaimed,
  }));

  socket.send(JSON.stringify({
    t: 'auth_state',
    isGuest: meta.isGuest,
    username: meta.username,
    maxTroops: meta.maxTroops,
  }));

  if (chatHistory.length > 0) socket.send(JSON.stringify({ t: 'chat_history', messages: chatHistory }));

  if (activeMega && activeMega.qIdx === -1) {
    socket.send(JSON.stringify({
      t: 'mega_countdown',
      eventId: activeMega.eventId,
      startsAt: activeMega.startsAt,
      countdownMs: Math.max(500, activeMega.startsAt - Date.now()),
      total: activeMega.questions.length,
      province: activeMega.quizProvince,
    }));
  }

  broadcastPresence();

  const cleanup = () => {
    if (activeIpSessions.get(ip) === socket) activeIpSessions.delete(ip);
    if (activeMega) activeMega.participants.delete(meta.id);
    clientMeta.delete(socket);
    broadcastPresence();
  };

  socket.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(String(data)); } catch { return; }

    if (msg.t === 'auth') {
      const user = getUserByToken(msg.token);
      if (user) {
        meta.isGuest = false;
        meta.username = user.username;
        meta.maxTroops = AUTH_MAX_TROOPS;
        meta.troops = Math.max(meta.troops, 80);
      } else {
        meta.isGuest = true;
        const requested = String(msg.guestName || '');
        if (/^guest_\d{5}$/.test(requested)) meta.username = requested;
        meta.maxTroops = GUEST_MAX_TROOPS;
        meta.troops = Math.min(meta.troops, GUEST_MAX_TROOPS);
      }
      socket.send(JSON.stringify({
        t: 'auth_state',
        isGuest: meta.isGuest,
        username: meta.username,
        maxTroops: meta.maxTroops,
      }));
      return;
    }

    if (msg.t === 'claim' || msg.t === 'CAPTURE' || msg.t === 'ATTACK') {
      const i = msg.i | 0;
      const c = msg.c | 0;
      if (i < 0 || i >= tileCount || c < 1 || c > countryCount) return;
      const now = Date.now();
      if (now - (meta.lastActionAt || 0) < 300) {
        socket.send(JSON.stringify({ t: 'action_throttled', retryAfterMs: 300 - (now - (meta.lastActionAt || 0)) }));
        return;
      }
      meta.lastActionAt = now;
      timestamps.push(now);

      // Server-enforced guest 40-troop energy bucket
      rechargeTroops();
      if (meta.troops < 1) return;
      meta.troops = Math.max(0, meta.troops - 1);

      const res = hitOrClaimTile(i, c);
      if (res.kind === 'claimed') broadcast({ t: 'claim', i, c }, socket);
      else if (res.kind === 'shield_hit') broadcast({ t: 'shield_hit', i, shields: res.remaining, c });
    } else if (msg.t === 'form_empire') {
      const cid = msg.countryId | 0;
      const formableId = String(msg.formableId || '');
      const def = FORMABLE_BY_ID.get(formableId);
      const country = countries[cid - 1];
      if (!def || !country) return;
      if (!isAllowedStart(def, country.id) && !isAllowedStart(def, country.code)) return;
      const cdKey = `${cid}:${def.id}`;
      if ((formationCooldowns.get(cdKey) ?? 0) > Date.now()) {
        socket.send(JSON.stringify({ t: 'formation_error', message: 'Empire is still on collapse cooldown.' }));
        return;
      }
      const ev = evaluateFormableProgress(def, formableTileSets.get(def.id), cid, board);
      if (!ev.eligible) {
        socket.send(JSON.stringify({ t: 'formation_error', message: `Requirements not met (${ev.progressLabel}).` }));
        return;
      }
      const atlasMeta = formableAtlasById.get(def.id);
      const record = {
        formableId: def.id,
        name: def.name,
        color: def.color,
        atlasIndex: atlasMeta?.atlasIndex ?? country.atlasIndex,
        formedAt: Date.now(),
        controlledKeys: ev.controlledKeys,
      };
      activeFormations.set(cid, record);
      broadcast({ t: 'formation_formed', countryId: cid, ...record, byName: meta.username });
    } else if (msg.t === 'ability_bomb') {
      const target = msg.target | 0;
      const c = msg.c | 0;
      const tiles = Array.isArray(msg.tiles) ? msg.tiles.slice(0, 20).map((x) => x | 0) : [];
      if (c < 1 || c > countryCount || target < 0 || target >= tileCount) return;
      const claimed = [];
      const shieldHits = [];
      for (const idx of tiles) {
        const res = hitOrClaimTile(idx, c);
        if (res.kind === 'claimed') claimed.push(idx);
        else if (res.kind === 'shield_hit') shieldHits.push([idx, res.remaining]);
      }
      broadcast({ t: 'ability_bomb', target, claimed, shieldHits, c });
    } else if (msg.t === 'ability_shield') {
      const i = msg.i | 0;
      const c = msg.c | 0;
      if (i < 0 || i >= tileCount || c < 1 || c > countryCount) return;
      if (board[i] === c && shields[i] < MAX_TILE_SHIELDS) {
        shields[i]++;
        dirty = true;
        broadcast({ t: 'ability_shield', i, shields: shields[i], c });
      }
    } else if (msg.t === 'ability_spear') {
      const c = msg.c | 0;
      const tiles = Array.isArray(msg.tiles) ? msg.tiles.slice(0, 6).map((x) => x | 0) : [];
      if (c < 1 || c > countryCount) return;
      const claimed = [];
      const shieldHits = [];
      for (const idx of tiles) {
        const res = hitOrClaimTile(idx, c);
        if (res.kind === 'claimed') claimed.push(idx);
        else if (res.kind === 'shield_hit') shieldHits.push([idx, res.remaining]);
      }
      broadcast({ t: 'ability_spear', claimed, shieldHits, c });
    } else if (msg.t === 'chat_send') {
      if (meta.isGuest) {
        socket.send(JSON.stringify({
          t: 'chat_error',
          message: 'Create a free account to unlock chat & remove the 40-troop limit',
        }));
        return;
      }
      const now = Date.now();
      if (now - meta.lastChatAt < CHAT_COOLDOWN_MS) return;
      const text = String(msg.text ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
      if (!text) return;
      meta.lastChatAt = now;
      const entry = {
        id: `m${chatSeq++}`,
        countryId: Math.max(1, Math.min(countryCount, Number(msg.countryId) || 1)),
        name: meta.username,
        text,
        at: now,
      };
      chatHistory.push(entry);
      if (chatHistory.length > CHAT_MAX_HISTORY) chatHistory.shift();
      broadcast({ t: 'chat_message', ...entry });
    } else if (msg.t === 'trigger_mega_quiz') {
      startMegaQuiz(msg.countdownMs, msg.questionMs);
    } else if (msg.t === 'mega_join' && activeMega && msg.eventId === activeMega.eventId) {
      activeMega.participants.set(meta.id, {
        clientId: meta.id, socket, name: meta.username,
        countryId: Number(msg.countryId) || 1, score: 0, answers: new Set(),
      });
    } else if (msg.t === 'mega_answer' && activeMega && msg.eventId === activeMega.eventId) {
      const p = activeMega.participants.get(meta.id);
      const qIdx = msg.qIdx | 0;
      if (p && qIdx === activeMega.qIdx && !p.answers.has(qIdx)) {
        p.answers.add(qIdx);
        const correct = activeMega.questions[qIdx]?.answer === (msg.choice | 0);
        if (correct) p.score++;
        socket.send(JSON.stringify({
          t: 'mega_answer_ack', eventId: activeMega.eventId, qIdx, correct,
          correctIndex: activeMega.questions[qIdx]?.answer, score: p.score,
        }));
      }
    } else if (msg.t === 'ping') {
      socket.send(JSON.stringify({ t: 'pong', online: wss.clients.size }));
    }
  });

  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

const saveTimer = setInterval(saveSnapshot, SAVE_INTERVAL_MS);
const shieldDropTimer = setInterval(runShieldSupplyDrop, SHIELD_DROP_INTERVAL_MS);
const presenceTimer = setInterval(() => { if (wss.clients.size > 0) broadcastPresence(); }, 5000);

function shutdown() {
  clearInterval(saveTimer);
  clearInterval(shieldDropTimer);
  clearInterval(presenceTimer);
  clearTimeout(megaScheduleTimer);
  saveSnapshot();
  wss.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 2000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[ws] Hexglobe Global Lobby listening on http://0.0.0.0:${PORT} (ws: /ws, prod: ${IS_PROD}, ${tileCount} tiles, ${countryCount} countries, ${provinces.length} provinces, ${FORMABLES.length} formables)`);
});
