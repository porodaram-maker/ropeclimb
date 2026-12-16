'use strict';
// 로프 클라임 3D 서버
// - /peerjs        : 접속 연결(시그널링). 게임 데이터 자체는 플레이어끼리 직접(P2P) 오가요.
// - /api/rooms     : 공개 방 목록 (방장이 4초마다 갱신, 15초 동안 소식이 없으면 사라짐)
// - /api/turn      : TURN 서버 인증(짧게 쓰는 비밀번호) 발급. 비밀 키는 이 서버에만 있어요.
// - /              : 게임 웹페이지 (public 폴더가 있으면)
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { ExpressPeerServer } = require('peer');

const env = process.env;
const PORT = +env.PORT || 9000;
const PREFIX = env.PEER_PREFIX || 'ropeclimb3d-kr26-';
const ROOM_TTL = 15000;
const STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'];

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
const server = http.createServer(app);

app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', env.CORS_ORIGIN || '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use('/api', express.json({ limit: '4kb' }));

// ---------- 접속 연결 (PeerJS) ----------
const online = new Set();
const rooms = new Map();
const peerServer = ExpressPeerServer(server, { path: '/', proxied: true, allow_discovery: false });
peerServer.on('connection', c => online.add(c.getId()));
peerServer.on('disconnect', c => {
  const id = c.getId();
  online.delete(id);
  if (id.startsWith(PREFIX)) rooms.delete(id.slice(PREFIX.length)); // 방장이 끊기면 방 목록에서 바로 지움
});
app.use('/peerjs', peerServer);

// ---------- 간단한 요청 제한 (IP당 10초에 40번) ----------
const hits = new Map();
function limited(req) {
  const now = Date.now(), ip = req.ip || 'x';
  const h = hits.get(ip) || { n: 0, t: now };
  if (now - h.t > 10000) { h.n = 0; h.t = now; }
  h.n++; hits.set(ip, h);
  return h.n > 40;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (now - h.t > 60000) hits.delete(k);
  for (const [c, r] of rooms) if (now - r.t > ROOM_TTL) rooms.delete(c);
}, 30000).unref();

// ---------- 공개 방 목록 ----------
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const MODES = new Set(['easy', 'normal', 'lava', 'battle']);

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'ropeclimb', rooms: rooms.size, online: online.size }));

app.get('/api/rooms', (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'too many requests' });
  const now = Date.now(), v = clean(req.query.v, 12), list = [];
  for (const [code, r] of rooms) {
    if (now - r.t > ROOM_TTL) { rooms.delete(code); continue; }
    if (v && r.v !== v) continue;
    list.push({ code, title: r.title, host: r.host, mode: r.mode, n: r.n, bots: r.bots, max: 4, started: r.started });
  }
  list.sort((a, b) => (a.started - b.started) || ((a.n >= 4) - (b.n >= 4)) || (b.n - a.n));
  res.set('Cache-Control', 'no-store');
  res.json({ rooms: list.slice(0, 100) });
});

app.post('/api/rooms', (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'too many requests' });
  const b = req.body || {};
  const code = clean(b.code, 4).toUpperCase();
  const token = clean(b.token, 64);
  if (!/^[A-Z2-9]{4}$/.test(code)) return res.status(400).json({ error: 'bad code' });
  if (token.length < 16) return res.status(400).json({ error: 'bad token' });
  if (!online.has(PREFIX + code)) return res.status(409).json({ error: 'host not connected' });
  const ex = rooms.get(code);
  if (ex && ex.token !== token) return res.status(403).json({ error: 'not your room' });
  if (!ex && rooms.size >= 500) return res.status(503).json({ error: 'too many rooms' });
  rooms.set(code, {
    token,
    title: clean(b.title, 24) || '이름 없는 방',
    host: clean(b.host, 8),
    mode: MODES.has(b.mode) ? b.mode : 'normal',
    n: Math.max(1, Math.min(4, b.n | 0)),
    bots: Math.max(0, Math.min(3, b.bots | 0)),
    started: !!b.started,
    v: clean(b.v, 12),
    t: Date.now(),
  });
  res.json({ ok: true });
});

app.post('/api/rooms/close', (req, res) => {
  const b = req.body || {};
  const code = clean(b.code, 4).toUpperCase(), ex = rooms.get(code);
  if (ex && ex.token === clean(b.token, 64)) rooms.delete(code);
  res.json({ ok: true });
});

// ---------- TURN 인증 발급 ----------
// 아래 셋 중 하나를 환경변수로 설정하세요. 아무것도 없으면 STUN만 돌려줘요.
//  1) Cloudflare:  CF_TURN_KEY_ID, CF_TURN_KEY_TOKEN
//  2) Metered:     METERED_DOMAIN (예: myapp.metered.live), METERED_API_KEY
//  3) coturn 직접: TURN_URLS (쉼표로 구분, 예: turn:turn.example.com:3478,turns:turn.example.com:5349), TURN_SECRET
let iceCache = null;
async function getIceServers() {
  if (iceCache && iceCache.exp > Date.now()) return iceCache.list;
  let list = null, keep = 60 * 60 * 1000;
  if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_TOKEN) {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (!r.ok) throw new Error('cloudflare ' + r.status);
    list = (await r.json()).iceServers;
  } else if (env.METERED_DOMAIN && env.METERED_API_KEY) {
    const r = await fetch(`https://${env.METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(env.METERED_API_KEY)}`);
    if (!r.ok) throw new Error('metered ' + r.status);
    list = await r.json();
  } else if (env.TURN_URLS && env.TURN_SECRET) {
    const username = `${Math.floor(Date.now() / 1000) + 86400}:rc`;
    const credential = crypto.createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
    list = [{ urls: STUN }, { urls: env.TURN_URLS.split(',').map(s => s.trim()).filter(Boolean), username, credential }];
  } else {
    list = [{ urls: STUN }];
    keep = 10 * 60 * 1000;
  }
  iceCache = { list, exp: Date.now() + keep };
  return list;
}
app.get('/api/turn', async (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'too many requests' });
  res.set('Cache-Control', 'no-store');
  try { res.json({ iceServers: await getIceServers() }); }
  catch (e) { console.error('[turn]', e.message); res.json({ iceServers: [{ urls: STUN }], warning: 'turn unavailable' }); }
});

// ---------- 게임 웹페이지 ----------
const WEB = env.WEB_DIR || path.join(__dirname, 'public');
if (fs.existsSync(WEB)) app.use(express.static(WEB, { maxAge: '10m' }));

server.listen(PORT, () => {
  const turn = env.CF_TURN_KEY_ID ? 'Cloudflare' : env.METERED_DOMAIN ? 'Metered' : env.TURN_URLS ? 'coturn' : '없음(STUN만)';
  console.log(`ropeclimb server :${PORT} · TURN: ${turn} · web: ${fs.existsSync(WEB) ? WEB : '없음'}`);
});
