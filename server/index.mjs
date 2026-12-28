#!/usr/bin/env node
/**
 * Hexglobe — Single-Lobby Global Multiplayer WebSocket Server
 *
 * - Authoritative Uint16Array board (countryId: 0..N) -> server/world-snapshot.bin
 * - Authoritative hit-based Uint8Array shields (0..8/tile, NO timers) -> server/shields-snapshot.bin
 * - Exact Province Conquest tracker (awards Tokens + auto +1 Shield per tile, 5-min anti-farm CD)
 * - Global Lobby Chat (last 100 messages in memory, 1 msg / 2s rate limit, 200-char max)
 * - Bomb (20 tiles, 1 dmg/tile), Shield (+1 layer), Spear (6 tiles, 1 dmg/tile)
 * - Server-Wide 5-Question Mega Quiz engine (3x clear winner / 2x tied 1st place)
 */
import http from 'node:http';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, statSync, createReadStream } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const serverDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(serverDir, '..');
const landPath = resolve(root, 'public/data/land-hexes.json');
const quizPath = resolve(root, 'public/data/quiz-questions.json');
const distDir = resolve(root, 'dist');
const snapshotPath = resolve(serverDir, 'world-snapshot.bin');
const shieldSnapPath = resolve(serverDir, 'shields-snapshot.bin');
const PORT = Number(process.env.PORT) || 3001;
const IS_PROD = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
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
const SAVE_INTERVAL_MS = 15_000;
const MAX_TILE_SHIELDS = 8;
const PROVINCE_COOLDOWN_MS = 300_000;
const RATE_LIMIT_MAX = 35;
const RATE_LIMIT_WINDOW_MS = 1000;
const CHAT_COOLDOWN_MS = 2000;
const CHAT_MAX_HISTORY = 100;
const ABILITY_POOL = ['bomb', 'fill', 'shield', 'spear', 'overcharge'];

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

const landData = JSON.parse(readFileSync(landPath, 'utf8'));
const quizBank = existsSync(quizPath) ? JSON.parse(readFileSync(quizPath, 'utf8')) : [];
const tileCount = landData.cells.length;
const countryCount = landData.countries.length;
const provinces = landData.provinces ?? [];
const provinceIndices = landData.provinceIndices ?? [];

const board = new Uint16Array(tileCount);
const shields = new Uint8Array(tileCount);
const counts = new Int32Array(countryCount + 1);
const provTiles = Array.from({ length: provinces.length }, () => []);
const provCounts = Array.from({ length: provinces.length }, () => new Map());
const provOwner = new Int32Array(provinces.length);
const provCooldownUntil = new Float64Array(provinces.length);
const contributors = new Map();
const chatHistory = [];
let chatSeq = 1;
let totalClaimed = 0;
let dirty = false;

for (let i = 0; i < tileCount; i++) {
  const pi = provinceIndices[i];
  if (pi !== undefined && pi < provTiles.length) provTiles[pi].push(i);
}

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
            for (const ti of tiles) {
              if (board[ti] === c && shields[ti] < MAX_TILE_SHIELDS) shields[ti]++;
            }
            broadcast({ t: 'province_conquered', provId: pi, name: pDef?.name ?? 'Province', c, bonusTokens, tiles });
          }
        }
      } else if (provOwner[pi] === prev && prev !== c) {
        provOwner[pi] = 0;
      }
    }
  }
  recordContrib(c, 1);
  return { kind: 'claimed' };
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
  if (Math.random() < 0.72) {
    return { kind: 'ability', ability: ABILITY_POOL[(Math.random() * ABILITY_POOL.length) | 0] };
  }
  return { kind: 'tokens', amount: 55 };
}

loadSnapshot();

function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end('Bad request'); return; }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  let fullPath = resolve(distDir, rel);
  if (fullPath !== distDir && !fullPath.startsWith(distDir + sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let stat = existsSync(fullPath) ? statSync(fullPath) : null;
  if (!stat || stat.isDirectory()) {
    if (!extname(decoded)) {
      const indexPath = resolve(distDir, 'index.html');
      if (existsSync(indexPath)) {
        fullPath = indexPath;
        stat = statSync(indexPath);
      } else {
        stat = null;
      }
    } else {
      stat = null;
    }
  }
  if (!stat) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const cacheControl = ext === '.html'
    ? 'no-cache'
    : decoded.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(fullPath).pipe(res);
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const pathname = (req.url || '/').split('?')[0];

  if (pathname === '/status' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      online: wss.clients.size,
      totalClaimed,
      tileCount,
      provinces: provinces.length,
      chatCount: chatHistory.length,
      top: topLeaderboard(5),
      contributors: topContributors(8),
      megaActive: !!activeMega,
    }));
    return;
  }

  if (req.method === 'POST' && pathname === '/trigger-mega-quiz') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let opts = {};
      try { if (body) opts = JSON.parse(body); } catch { /* ignore */ }
      const started = startMegaQuiz(opts.countdownMs, opts.questionMs);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ started, eventId: activeMega?.eventId ?? null }));
    });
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
  const startsAt = Date.now() + cd;
  activeMega = { eventId, questions, qIdx: -1, questionMs: qd, startsAt, participants: new Map(), timers: [] };
  broadcast({ t: 'mega_countdown', eventId, startsAt, countdownMs: cd, total: questions.length });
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
// WebSocket Connections
// ---------------------------------------------------------------------------
wss.on('connection', (socket) => {
  const clientId = `p${nextClientId++}`;
  const meta = { id: clientId, lastChatAt: 0 };
  clientMeta.set(socket, meta);
  const timestamps = [];

  socket.send(JSON.stringify({
    t: 'snapshot',
    ownersRle: encodeUint16Rle(board),
    shieldsRle: encodeUint16Rle(shields),
    contributors: topContributors(8),
    online: wss.clients.size,
    totalClaimed,
  }));

  if (chatHistory.length > 0) {
    socket.send(JSON.stringify({ t: 'chat_history', messages: chatHistory }));
  }

  if (activeMega && activeMega.qIdx === -1) {
    socket.send(JSON.stringify({
      t: 'mega_countdown', eventId: activeMega.eventId, startsAt: activeMega.startsAt,
      countdownMs: Math.max(500, activeMega.startsAt - Date.now()), total: activeMega.questions.length,
    }));
  }

  broadcastPresence();

  socket.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(String(data)); } catch { return; }

    if (msg.t === 'claim') {
      const i = msg.i | 0;
      const c = msg.c | 0;
      if (i < 0 || i >= tileCount || c < 1 || c > countryCount) return;
      const now = Date.now();
      while (timestamps.length && now - timestamps[0] > RATE_LIMIT_WINDOW_MS) timestamps.shift();
      if (timestamps.length >= RATE_LIMIT_MAX) return;
      timestamps.push(now);

      const res = hitOrClaimTile(i, c);
      if (res.kind === 'claimed') broadcast({ t: 'claim', i, c }, socket);
      else if (res.kind === 'shield_hit') broadcast({ t: 'shield_hit', i, shields: res.remaining, c });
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
      const now = Date.now();
      if (now - meta.lastChatAt < CHAT_COOLDOWN_MS) return;
      const text = String(msg.text ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
      if (!text) return;
      meta.lastChatAt = now;
      const entry = {
        id: `m${chatSeq++}`,
        countryId: Math.max(1, Math.min(countryCount, Number(msg.countryId) || 1)),
        name: String(msg.name || `Commander ${meta.id.slice(1)}`).replace(/[\u0000-\u001F]/g, '').slice(0, 24),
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
        clientId: meta.id, socket, name: String(msg.playerName || `Commander ${meta.id.slice(1)}`).slice(0, 24),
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

  socket.on('close', () => {
    if (meta && activeMega) activeMega.participants.delete(meta.id);
    clientMeta.delete(socket);
    broadcastPresence();
  });
  socket.on('error', () => { clientMeta.delete(socket); broadcastPresence(); });
});

const saveTimer = setInterval(saveSnapshot, SAVE_INTERVAL_MS);
const presenceTimer = setInterval(() => { if (wss.clients.size > 0) broadcastPresence(); }, 5000);

function shutdown() {
  clearInterval(saveTimer);
  clearInterval(presenceTimer);
  clearTimeout(megaScheduleTimer);
  saveSnapshot();
  wss.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 2000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[ws] Hexglobe Global Lobby listening on http://0.0.0.0:${PORT} (ws: /ws, prod: ${IS_PROD}, ${tileCount} tiles, ${countryCount} countries, ${provinces.length} provinces)`);
});
