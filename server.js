'use strict';
/* HotBoxTV On Demand - account + sync server. Zero dependencies (Node 18+).
   - Accounts (scrypt-hashed passwords, signed tokens)
   - Profiles per account; each profile stores its addons, library, watch progress
   - Real-Debrid link per account (validated against Real-Debrid, used to configure Torrentio)
   - /api/proxy: fetches addon JSON on the app's behalf (removes browser CORS limits)
   - Serves the web app from ./public */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const dns = require('dns').promises, net = require('net');

// When packaged as an .exe, settings and data live next to the exe (the inside of the exe is read-only).
const IS_EXE = !!process.pkg, HOME_DIR = IS_EXE ? path.dirname(process.execPath) : __dirname;
let CFG = {}; try { CFG = JSON.parse(fs.readFileSync(path.join(HOME_DIR, 'config.json'), 'utf8')); } catch { } // optional: {"port":7878,"allowRegister":true,"allowPrivate":false}
const PORT = +process.env.PORT || +CFG.port || 7878;
const DATA = process.env.DATA_DIR || path.join(HOME_DIR, 'data');
const ALLOW_REGISTER = process.env.ALLOW_REGISTER !== undefined ? process.env.ALLOW_REGISTER !== '0' : CFG.allowRegister !== false;
const ALLOW_PRIVATE = process.env.ALLOW_PRIVATE !== undefined ? process.env.ALLOW_PRIVATE === '1' : CFG.allowPrivate === true; // let addons live on your LAN
// Optional built-in Trakt app: when set, users just "Log in with Trakt" and never see the Client ID/Secret
const TRAKT_ID = String(process.env.TRAKT_CLIENT_ID || CFG.traktClientId || '').trim(), TRAKT_SECRET = String(process.env.TRAKT_CLIENT_SECRET || CFG.traktClientSecret || '').trim();
const TRAKT_BUILTIN = !!(TRAKT_ID && TRAKT_SECRET);
const PUB = path.join(__dirname, 'public');
fs.mkdirSync(DATA, { recursive: true });

const USERS_F = path.join(DATA, 'users.json'), KEY_F = path.join(DATA, 'secret.key');
let secret; try { secret = fs.readFileSync(KEY_F); } catch { secret = crypto.randomBytes(32); fs.writeFileSync(KEY_F, secret, { mode: 0o600 }); }
let users = {}; try { users = JSON.parse(fs.readFileSync(USERS_F, 'utf8')); } catch { }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(flush, 250);
}
function flush() {
  clearTimeout(saveT); saveT = null;
  const tmp = USERS_F + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(users)); fs.renameSync(tmp, USERS_F);
}
process.on('SIGINT', () => { if (saveT) flush(); process.exit(0); });
process.on('SIGTERM', () => { if (saveT) flush(); process.exit(0); });

const b64 = b => Buffer.from(b).toString('base64url');
const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
const makeToken = uid => { const p = b64(JSON.stringify({ u: uid, e: Date.now() + 90 * 864e5 })); return p + '.' + sign(p); };
function readToken(t) {
  if (!t) return null; const [p, s] = String(t).split('.');
  if (!p || !s || s.length !== sign(p).length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(sign(p)))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url')); return o.e > Date.now() ? o.u : null; } catch { return null; }
}
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const rid = () => crypto.randomBytes(6).toString('hex');

const fails = new Map(); // ip -> [timestamps]
function tooMany(ip) { const n = Date.now(), a = (fails.get(ip) || []).filter(t => n - t < 6e5); fails.set(ip, a); return a.length >= 10; }
const noteFail = ip => { const a = fails.get(ip) || []; a.push(Date.now()); fails.set(ip, a); };

const json = (res, code, obj, extra) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(b); };
function body(req, max = 2e6) {
  return new Promise((ok, no) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { no(new Error('Body too large')); req.destroy(); } else ch.push(c); });
    req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch)) : {}); } catch { no(new Error('Bad JSON')); } });
    req.on('error', no);
  });
}

const newProfile = (name, emoji, addons) => ({ id: rid(), name: String(name || 'Profile').slice(0, 24), emoji: emoji || '🎯', addons: addons ?? null, favs: [], progress: {}, watchHistory: {} });
const TORRENTIO = 'https://torrentio.strem.fun/';
const torrentioUrl = rd => TORRENTIO + (rd.nocam || rd.no4k ? 'qualityfilter=' + [rd.nocam && 'scr,cam', rd.no4k && '4k'].filter(Boolean).join(',') + '|' : '') + 'realdebrid=' + rd.key + '/manifest.json';
const rdView = rd => rd ? { username: rd.username, premium: !!rd.premium, expires: rd.expires || null, nocam: !!rd.nocam, no4k: !!rd.no4k, url: torrentioUrl(rd) } : null;
const view = u => ({ username: u.username, profiles: u.profiles.map(({ iptv, ...p }) => p), rd: rdView(u.rd), settings: u.settings || {} });
async function checkRd(key) {
  if (!/^[A-Za-z0-9]{20,80}$/.test(key)) throw new Error('That does not look like a Real-Debrid API key');
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch('https://api.real-debrid.com/rest/1.0/user', { headers: { Authorization: 'Bearer ' + key }, signal: ctl.signal });
    if (r.status === 401 || r.status === 403) throw new Error('Real-Debrid rejected that API key');
    if (!r.ok) throw new Error('Real-Debrid answered HTTP ' + r.status);
    const j = await r.json();
    return { username: j.username || '', premium: j.type === 'premium', expires: j.expiration || null };
  } catch (e) { if (e.name === 'AbortError') throw new Error('Real-Debrid did not answer in time'); if (e.cause) throw new Error('Could not reach Real-Debrid'); throw e; }
  finally { clearTimeout(to); }
}
const isTorrentio = a => a && /torrentio/i.test(a.url || '');

// ---------- addon proxy (with SSRF guard) ----------
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127); }
  const l = ip.toLowerCase(); if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}
async function assertPublic(host) {
  if (ALLOW_PRIVATE) return;
  if (host === 'localhost' || host.endsWith('.local')) throw new Error('Private addresses are blocked (set ALLOW_PRIVATE=1 to allow)');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('Private addresses are blocked (set ALLOW_PRIVATE=1 to allow)');
}
async function proxy(res, raw) {
  let u; try { u = new URL(raw); } catch { return json(res, 400, { error: 'Bad URL' }); }
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(u.protocol)) return json(res, 400, { error: 'Only http(s) URLs' });
    try { await assertPublic(u.hostname.replace(/^\[|\]$/g, '')); } catch (e) { return json(res, 403, { error: e.message }); }
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
    let r;
    try { r = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': 'HotBoxTV-OnDemand/1.0', Accept: 'application/json,*/*' } }); }
    catch (e) { clearTimeout(to); return json(res, 502, { error: e.name === 'AbortError' ? 'Addon timed out' : 'Could not reach addon: ' + (e.cause && e.cause.code || e.message) }); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { clearTimeout(to); u = new URL(r.headers.get('location'), u); continue; }
    try {
      const rd = r.body.getReader(); const parts = []; let n = 0;
      for (; ;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 8e6) { ctl.abort(); clearTimeout(to); return json(res, 502, { error: 'Addon response too large' }); } parts.push(value); }
      clearTimeout(to);
      const buf = Buffer.concat(parts);
      let parsed; try { parsed = JSON.parse(buf.toString('utf8')); } catch { return json(res, 502, { error: 'Addon did not return JSON (HTTP ' + r.status + ')' }); }
      if (!r.ok) return json(res, 502, { error: (parsed && (parsed.err || parsed.error)) || 'Addon answered HTTP ' + r.status });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Final-Url': u.href });
      return res.end(buf);
    } catch (e) { clearTimeout(to); return json(res, 502, { error: 'Addon read failed: ' + e.message }); }
  }
  json(res, 502, { error: 'Too many redirects' });
}

// ---------- streaming cache (optional) ----------
// /api/media?url=...&t=token serves a video through the server, keeping 4 MB pieces on disk (size-limited, oldest removed first).
const CACHE_F = path.join(DATA, 'cache.json'), CH = 4 * 1024 * 1024;
let cacheCfg = { enabled: false, limitGB: 2, drive: 'default' };
try { Object.assign(cacheCfg, JSON.parse(fs.readFileSync(CACHE_F, 'utf8'))); } catch { }
const freeOf = p => { try { const s = fs.statfsSync(p); return Number(s.bavail) * Number(s.bsize); } catch { return -1; } };
function listDrives() {
  const out = [{ id: 'default', label: process.platform === 'win32' ? 'App folder (data\\cache)' : 'Server data folder', free: freeOf(DATA) }];
  if (process.platform === 'win32') for (let c = 67; c <= 90; c++) { const L = String.fromCharCode(c) + ':\\'; try { if (fs.existsSync(L)) out.push({ id: L, label: L, free: freeOf(L) }); } catch { } }
  return out;
}
const cacheDirOf = cfg => (cfg.drive === 'default' || !/^[A-Z]:\\$/.test(cfg.drive)) ? path.join(DATA, 'cache') : path.join(cfg.drive, 'HotBoxTV-Cache');
const cacheDir = () => cacheDirOf(cacheCfg);
function scanCache(root) {
  const files = [];
  try { for (const d of fs.readdirSync(root)) { const dp = path.join(root, d); let st; try { st = fs.statSync(dp); } catch { continue; } if (!st.isDirectory()) continue; for (const f of fs.readdirSync(dp)) { if (!/^\d+$/.test(f)) continue; const fp = path.join(dp, f); try { const s = fs.statSync(fp); files.push({ fp, size: s.size, t: s.mtimeMs }); } catch { } } } } catch { }
  return files;
}
function evict() {
  const limit = cacheCfg.limitGB * 1024 ** 3, files = scanCache(cacheDir()); let total = files.reduce((n, f) => n + f.size, 0);
  if (total <= limit) return;
  files.sort((a, b) => a.t - b.t);
  for (const f of files) { if (total <= limit * 0.9) break; try { fs.unlinkSync(f.fp); total -= f.size; } catch { } }
}
const cacheState = () => { const files = scanCache(cacheDir()); return { enabled: cacheCfg.enabled, limitGB: cacheCfg.limitGB, drive: cacheCfg.drive, dir: cacheDir(), drives: listDrives(), usedBytes: files.reduce((n, f) => n + f.size, 0) }; };
const wipeDir = d => { if (/(^|[\\/])(cache|HotBoxTV-Cache)$/.test(d)) try { fs.rmSync(d, { recursive: true, force: true }); } catch { } }; // only ever removes our own cache folders
let written = 0; const inflight = new Map(), metas = new Map();
const fetchT = async (u, headers, ms) => { const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms); try { return await fetch(u, { headers: { 'User-Agent': 'HotBoxTV-OnDemand/1.0', ...headers }, signal: ctl.signal, redirect: 'follow' }); } finally { clearTimeout(to); } };
async function mediaMeta(key, raw) {
  if (metas.has(key)) return metas.get(key);
  const r = await fetchT(raw, { Range: 'bytes=0-0' }, 20000);
  try { await assertPublic(new URL(r.url).hostname.replace(/^\[|\]$/g, '')); } catch (e) { throw e; }
  const m = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || '');
  if (r.status !== 206 || !m) throw new Error('This stream does not support ranged downloads');
  const meta = { size: +m[1], type: (r.headers.get('content-type') || 'video/mp4').split(';')[0] };
  try { await r.arrayBuffer(); } catch { }
  metas.set(key, meta); if (metas.size > 200) metas.delete(metas.keys().next().value);
  return meta;
}
function getChunk(key, raw, idx, cs, ce) {
  const fp = path.join(cacheDir(), key, String(idx));
  try { const b = fs.readFileSync(fp); if (b.length === ce - cs + 1) { const now = new Date(); try { fs.utimesSync(fp, now, now); } catch { } return Promise.resolve(b); } } catch { }
  if (inflight.has(fp)) return inflight.get(fp);
  const p = (async () => {
    const r = await fetchT(raw, { Range: `bytes=${cs}-${ce}` }, 45000);
    if (r.status !== 206) throw new Error('Upstream refused the range request');
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length !== ce - cs + 1) throw new Error('Short read from upstream');
    try { fs.mkdirSync(path.dirname(fp), { recursive: true }); const tmp = fp + '.tmp'; fs.writeFileSync(tmp, b); fs.renameSync(tmp, fp); written += b.length; if (written > 256 * 1024 * 1024) { written = 0; evict(); } } catch { }
    return b;
  })().finally(() => inflight.delete(fp));
  inflight.set(fp, p); return p;
}
async function media(req, res, url) {
  const uid = readToken(url.searchParams.get('t') || ''); if (!uid || !users[uid]) return json(res, 401, { error: 'Please sign in' });
  if (!cacheCfg.enabled) return json(res, 403, { error: 'The streaming cache is turned off' });
  const raw = url.searchParams.get('url') || ''; let u; try { u = new URL(raw); } catch { return json(res, 400, { error: 'Bad URL' }); }
  if (!/^https?:$/.test(u.protocol)) return json(res, 400, { error: 'Only http(s) URLs' });
  try { await assertPublic(u.hostname.replace(/^\[|\]$/g, '')); } catch (e) { return json(res, 403, { error: e.message }); }
  const key = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
  let meta; try { meta = await mediaMeta(key, raw); } catch (e) { return json(res, 502, { error: e.message }); }
  const size = meta.size; let start = 0, end = size - 1, status = 200;
  const rg = /^bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (rg) {
    if (rg[1] === '' && rg[2] !== '') start = Math.max(0, size - +rg[2]); else { start = +rg[1] || 0; if (rg[2] !== '') end = Math.min(size - 1, +rg[2]); }
    if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); }
    status = 206;
  }
  const h = { 'Content-Type': meta.type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' };
  if (status === 206) h['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(status, h);
  let gone = false; res.on('close', () => { gone = true; });
  const ahead = idx => { for (let i = 1; i <= 2; i++) { const n = idx + i, cs = n * CH; if (cs >= size) break; const fp = path.join(cacheDir(), key, String(n)); if (!fs.existsSync(fp)) getChunk(key, raw, n, cs, Math.min(size - 1, cs + CH - 1)).catch(() => { }); } };
  try {
    for (let pos = start; pos <= end && !gone;) {
      const idx = Math.floor(pos / CH), cs = idx * CH, ce = Math.min(size - 1, cs + CH - 1);
      const b = await getChunk(key, raw, idx, cs, ce); if (gone) break;
      const part = b.subarray(pos - cs, Math.min(end, ce) - cs + 1);
      if (!res.write(part)) await new Promise(r => { res.once('drain', r); res.once('close', r); });
      pos += part.length; ahead(idx);
    }
  } catch { res.destroy(); return; }
  res.end();
}

// ---------- my media (folders on this PC) ----------
const LIB_F = path.join(DATA, 'library.json'), VEXT = /\.(mp4|m4v|mkv|webm|mov|avi|wmv|mpg|mpeg|ts|m2ts|mp3|m4a|flac|ogg|opus|wav)$/i;
let lib = { folders: [] }; try { lib = { folders: [], ...JSON.parse(fs.readFileSync(LIB_F, 'utf8')) }; } catch { }
const MIMES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg', ts: 'video/mp2t', m2ts: 'video/mp2t', mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
function scanLib() {
  const items = [];
  lib.folders.forEach((root, fi) => {
    const walk = (dir, depth) => {
      if (items.length >= 5000 || depth > 8) return; let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        const fp = path.join(dir, e.name);
        if (e.isDirectory()) walk(fp, depth + 1);
        else if (e.isFile() && VEXT.test(e.name)) { let st; try { st = fs.statSync(fp); } catch { continue; } const rel = path.relative(root, fp).split(path.sep).join('/'); items.push({ id: fi + ':' + Buffer.from(rel).toString('base64url'), name: e.name.replace(/\.[^.]+$/, ''), rel, folder: path.basename(root) || root, size: st.size, ext: path.extname(e.name).slice(1).toLowerCase() }); }
      }
    };
    walk(root, 0);
  });
  return items.sort((a, b) => (a.folder + a.rel).localeCompare(b.folder + b.rel));
}
function localMedia(req, res, url) {
  const uid = readToken(url.searchParams.get('t') || ''); if (!uid || !users[uid]) return json(res, 401, { error: 'Please sign in' });
  const [fi, enc] = String(url.searchParams.get('id') || '').split(':'), root = lib.folders[+fi];
  if (!root || !enc) return json(res, 404, { error: 'Not found' });
  let full; try { const rel = Buffer.from(enc, 'base64url').toString(); full = path.resolve(root, ...rel.split('/')); if (!full.startsWith(path.resolve(root) + path.sep) || !VEXT.test(full)) throw 0; } catch { return json(res, 404, { error: 'Not found' }); }
  let st; try { st = fs.statSync(full); if (!st.isFile()) throw 0; } catch { return json(res, 404, { error: 'Not found' }); }
  let start = 0, end = st.size - 1, status = 200; const rg = /^bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (rg) { if (rg[1] === '' && rg[2] !== '') start = Math.max(0, st.size - +rg[2]); else { start = +rg[1] || 0; if (rg[2] !== '') end = Math.min(st.size - 1, +rg[2]); } if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); } status = 206; }
  const h = { 'Content-Type': MIMES[path.extname(full).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' };
  if (status === 206) h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  res.writeHead(status, h); if (req.method === 'HEAD') return res.end();
  fs.createReadStream(full, { start, end }).on('error', () => res.destroy()).pipe(res);
}

// ---------- API ----------
async function api(req, res, url) {
  const ip = req.socket.remoteAddress, m = req.method, p = url.pathname;
  try {
    if (p === '/api/register' && m === 'POST') {
      if (!ALLOW_REGISTER) return json(res, 403, { error: 'Registration is closed on this server' });
      const b = await body(req), name = String(b.username || '').trim().toLowerCase(), pw = String(b.password || '');
      if (!/^[a-z0-9_.-]{3,32}$/.test(name)) return json(res, 400, { error: 'Username: 3-32 letters, numbers, . _ -' });
      if (pw.length < 6) return json(res, 400, { error: 'Password must be at least 6 characters' });
      if (Object.values(users).some(u => u.username === name)) return json(res, 409, { error: 'That username is taken' });
      const rdKey = String(b.rdKey || '').replace(/[^A-Za-z0-9]/g, ''); let rd = null;
      if (rdKey) rd = { key: rdKey, nocam: true, no4k: false, ...await checkRd(rdKey) };
      const id = rid(), salt = crypto.randomBytes(16).toString('hex');
      users[id] = { id, username: name, salt, hash: hashPw(pw, salt), profiles: [newProfile('Main', '🎯')], rd }; save();
      return json(res, 200, { token: makeToken(id), ...view(users[id]) });
    }
    if (p === '/api/login' && m === 'POST') {
      if (tooMany(ip)) return json(res, 429, { error: 'Too many attempts, try again in a few minutes' });
      const b = await body(req), name = String(b.username || '').trim().toLowerCase();
      const u = Object.values(users).find(x => x.username === name);
      const good = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password || ''), u.salt)), Buffer.from(u.hash));
      if (!good) { noteFail(ip); return json(res, 401, { error: 'Wrong username or password', noauth: true }); }
      return json(res, 200, { token: makeToken(u.id), ...view(u) });
    }
    if (p === '/api/info') return json(res, 200, { name: 'Kushion', version: '2.1.29', registration: ALLOW_REGISTER, trakt: TRAKT_BUILTIN, cache: cacheCfg.enabled });
    if (p === '/api/media' && (m === 'GET' || m === 'HEAD')) return media(req, res, url);
    if (p === '/api/localmedia' && (m === 'GET' || m === 'HEAD')) return localMedia(req, res, url);

    const uid = readToken((req.headers.authorization || '').replace(/^Bearer /, '')), u = uid && users[uid];
    if (!u) return json(res, 401, { error: 'Please sign in' });

    if (p === '/api/me' && m === 'GET') return json(res, 200, view(u));
    if (p === '/api/proxy' && m === 'GET') return proxy(res, url.searchParams.get('url') || '');
    if (p === '/api/realdebrid' && m === 'PUT') {
      const b = await body(req), key = String(b.key || '').replace(/[^A-Za-z0-9]/g, '');
      const info = await checkRd(key);
      u.rd = { key, nocam: !!b.nocam, no4k: !!b.no4k, ...info }; save();
      return json(res, 200, { rd: rdView(u.rd) });
    }
    if (p === '/api/realdebrid' && m === 'DELETE') {
      u.rd = null; u.profiles.forEach(pr => { if (Array.isArray(pr.addons)) pr.addons = pr.addons.filter(a => !isTorrentio(a)); }); save();
      return json(res, 200, view(u));
    }
    if (p === '/api/library' && m === 'GET') return json(res, 200, { folders: lib.folders, items: scanLib(), canEdit: isLocal(req) });
    if (p === '/api/library' && m === 'PUT') { // only from the PC itself, so nobody on the network can expose folders
      if (!isLocal(req)) return json(res, 403, { error: 'Folders can only be changed from the PC that runs HotBoxTV' });
      const b = await body(req), list = Array.isArray(b.folders) ? b.folders.map(x => String(x).trim()).filter(Boolean).slice(0, 20) : [];
      for (const f of list) { try { if (!path.isAbsolute(f) || !fs.statSync(f).isDirectory()) throw 0; } catch { return json(res, 400, { error: 'Not a folder on this PC: ' + f }); } }
      lib = { folders: [...new Set(list.map(f => path.resolve(f)))] }; fs.writeFileSync(LIB_F, JSON.stringify(lib));
      return json(res, 200, { folders: lib.folders, items: scanLib(), canEdit: true });
    }
    if (p === '/api/rd' && m === 'POST') { // Real-Debrid relay (magnet links); the key never leaves the server
      const b = await body(req), method = ['GET', 'POST', 'DELETE'].includes(b.method) ? b.method : 'GET', rp = String(b.path || '');
      if (!u.rd || !u.rd.key) return json(res, 400, { error: 'Connect Real-Debrid first (Addons page)' });
      const ok = (method === 'POST' && /^\/(torrents\/addMagnet|torrents\/selectFiles\/[A-Za-z0-9]+|unrestrict\/link)$/.test(rp)) || (method === 'GET' && /^\/torrents\/info\/[A-Za-z0-9]+$/.test(rp)) || (method === 'DELETE' && /^\/torrents\/delete\/[A-Za-z0-9]+$/.test(rp));
      if (!ok) return json(res, 400, { error: 'Not allowed' });
      const form = new URLSearchParams(); Object.entries(b.form || {}).forEach(([k, val]) => form.set(String(k), String(val)));
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch('https://api.real-debrid.com/rest/1.0' + rp, { method, headers: { Authorization: 'Bearer ' + u.rd.key, 'Content-Type': 'application/x-www-form-urlencoded' }, body: method === 'POST' ? form.toString() : undefined, signal: ctl.signal });
        const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { }
        return json(res, 200, { status: r.status, body: j });
      } catch (e) { return json(res, 502, { error: e.name === 'AbortError' ? 'Real-Debrid did not answer in time' : 'Could not reach Real-Debrid' }); }
      finally { clearTimeout(to); }
    }
    if (p === '/api/cache' && m === 'GET') return json(res, 200, cacheState());
    if (p === '/api/cache' && m === 'PUT') {
      const b = await body(req), old = cacheDir(), drives = listDrives();
      const limit = [1, 2, 5, 10].includes(+b.limitGB) ? +b.limitGB : cacheCfg.limitGB, drive = drives.some(d => d.id === b.drive) ? b.drive : cacheCfg.drive;
      cacheCfg = { enabled: !!b.enabled, limitGB: limit, drive }; fs.writeFileSync(CACHE_F, JSON.stringify(cacheCfg));
      if (cacheDir() !== old) wipeDir(old); else evict();
      return json(res, 200, cacheState());
    }
    if (p === '/api/cache' && m === 'DELETE') { wipeDir(cacheDir()); metas.clear(); return json(res, 200, cacheState()); }
    if (p === '/api/settings' && m === 'PUT') { // small per-account settings blob (Trakt link etc.)
      const b = await body(req);
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 16000) return json(res, 400, { error: 'Bad settings' });
      u.settings = b; save(); return json(res, 200, { ok: true });
    }
    if (p === '/api/trakt' && m === 'POST') { // relay to api.trakt.tv only (the browser can't call it directly)
      const b = await body(req), method = b.method === 'GET' ? 'GET' : 'POST', tp = String(b.path || '');
      const useBuiltin = TRAKT_BUILTIN && !b.clientId, cid = useBuiltin ? TRAKT_ID : String(b.clientId || '');
      if (!/^\/[A-Za-z0-9_\/\-?=&.%]*$/.test(tp) || tp.includes('..') || !/^[A-Za-z0-9]{20,100}$/.test(cid)) return json(res, 400, { error: 'Bad Trakt request' });
      let payload = b.body && typeof b.body === 'object' ? b.body : {};
      if (useBuiltin && tp.startsWith('/oauth/')) { payload = { ...payload, client_id: TRAKT_ID }; if (tp !== '/oauth/device/code') payload.client_secret = TRAKT_SECRET; }
      const headers = { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': cid, 'User-Agent': 'HotBoxTV-OnDemand/1.0' };
      if (b.token) headers.Authorization = 'Bearer ' + String(b.token).replace(/[^A-Za-z0-9._-]/g, '');
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      try {
        const r = await fetch('https://api.trakt.tv' + tp, { method, headers, body: method === 'POST' ? JSON.stringify(payload) : undefined, signal: ctl.signal });
        const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { }
        return json(res, 200, { status: r.status, body: j });
      } catch (e) { return json(res, 502, { error: e.name === 'AbortError' ? 'Trakt did not answer in time' : 'Could not reach Trakt' }); }
      finally { clearTimeout(to); }
    }
    if (p === '/api/password' && m === 'POST') {
      const b = await body(req);
      if (!crypto.timingSafeEqual(Buffer.from(hashPw(String(b.old || ''), u.salt)), Buffer.from(u.hash))) return json(res, 403, { error: 'Current password is wrong' });
      if (String(b.password || '').length < 6) return json(res, 400, { error: 'New password must be at least 6 characters' });
      u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(String(b.password), u.salt); save(); return json(res, 200, { ok: true });
    }
    if (p === '/api/profiles' && m === 'POST') {
      if (u.profiles.length >= 10) return json(res, 400, { error: 'Up to 10 profiles per account' });
      const b = await body(req), pr = newProfile(b.name, b.emoji, Array.isArray(b.addons) ? b.addons : null);
      u.profiles.push(pr); save(); return json(res, 200, pr);
    }
    const mm = /^\/api\/profiles\/([a-f0-9]+)$/.exec(p);
    if (mm) {
      const pr = u.profiles.find(x => x.id === mm[1]); if (!pr) return json(res, 404, { error: 'No such profile' });
      if (m === 'PUT') {
        const b = await body(req);
        if (typeof b.name === 'string') pr.name = b.name.slice(0, 24) || pr.name;
        if (typeof b.emoji === 'string') pr.emoji = b.emoji.slice(0, 8);
        if (Array.isArray(b.addons)) pr.addons = b.addons.slice(0, 60);
        if (Array.isArray(b.favs)) pr.favs = b.favs.slice(0, 2000);
        if (b.progress && typeof b.progress === 'object' && !Array.isArray(b.progress)) pr.progress = b.progress;
        if (b.watchHistory && typeof b.watchHistory === 'object' && !Array.isArray(b.watchHistory)) pr.watchHistory = b.watchHistory;
        save(); return json(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        if (u.profiles.length <= 1) return json(res, 400, { error: 'You need at least one profile' });
        u.profiles = u.profiles.filter(x => x !== pr); save(); return json(res, 200, { ok: true });
      }
    }
    json(res, 404, { error: 'Not found' });
  } catch (e) { json(res, 400, { error: e.message }); }
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
function serve(req, res, url) {
  let f = decodeURIComponent(url.pathname); if (f === '/') f = '/index.html';
  const full = path.normalize(path.join(PUB, f));
  if (!full.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, d) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(full);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(d);
  });
}

const openApp = () => { // the exe opens its own app window, like the .bat launcher does
  if (!IS_EXE || process.platform !== 'win32') return;
  const u = 'http://localhost:' + PORT, cp = require('child_process');
  cp.exec('start "" msedge --app=' + u, e => { if (e) cp.exec('start "" chrome --app=' + u, e2 => { if (e2) cp.exec('start "" ' + u); }); });
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  serve(req, res, url);
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log('\n  HotBoxTV is already running on port ' + PORT + ' - opening it.'); openApp(); setTimeout(() => process.exit(0), 800); }
  else { console.error(e); process.exit(1); }
});
server.listen(PORT, '0.0.0.0', () => {
  const ifs = Object.values(require('os').networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  HOTBOXTV ON DEMAND is running');
  console.log('  This PC:      http://localhost:' + PORT);
  ifs.forEach(a => console.log('  Other devices: http://' + a + ':' + PORT));
  console.log('  Data folder:  ' + DATA + '\n  Close this window to stop the app.\n');
  openApp();
});
