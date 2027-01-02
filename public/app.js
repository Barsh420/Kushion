(() => {
'use strict';
/* Kushion - front end. Stremio-compatible addon client with synced accounts/profiles and a Real-Debrid link per account. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } }
};
const S = { rd: null, settings: {}, token: ls.get('htv.token', null), username: '', profiles: [], pid: ls.get('htv.pid', null), view: 'home', registration: true };
const setUser = r => { S.username = r.username; S.profiles = r.profiles; S.rd = r.rd || null; S.settings = r.settings || {}; applyTheme(S.settings.theme); };
const prof = () => S.profiles.find(p => p.id === S.pid);
const EMOJI = ['🎯', '💨', '🌿', '🍿', '👽', '🛸', '🎮', '🚀', '🦊', '💀'];
const CINEMETA = 'https://v3-cinemeta.strem.io/manifest.json';

let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 2600); }

/* ---------- server API ---------- */
async function api(path, opt = {}) {
  const r = await fetch(path, {
    method: opt.method || 'GET', keepalive: !!opt.keepalive,
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { }
  if (r.status === 401 && S.token && !(j && j.noauth)) { signOut(true); throw new Error('Session expired, please sign in again'); }
  if (!r.ok) throw new Error((j && j.error) || 'Server error ' + r.status);
  return j;
}
const proxied = u => api('/api/proxy?url=' + enc(u));

/* ---------- saving to the account (debounced) ---------- */
const pend = new Set(); let saveTimer;
function savePart(k) { pend.add(k); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700); }
async function flush(keepalive) {
  clearTimeout(saveTimer); const p = prof(); if (!p || !pend.size) return;
  const body = {}; pend.forEach(k => body[k] = p[k]); pend.clear();
  try { await api('/api/profiles/' + p.id, { method: 'PUT', body, keepalive: keepalive === true }); }
  catch (e) { toast('Could not sync to your account: ' + e.message); Object.keys(body).forEach(k => pend.add(k)); }
}
addEventListener('pagehide', () => flush(true));
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.token || pend.size) return;
  try { const me = await api('/api/me'); S.profiles = me.profiles; S.rd = me.rd || null; S.settings = me.settings || {}; if (!$('#player') && !$('.modal') && S.pid) { if (S.view === 'addons' || S.view === 'library' || S.view === 'home') render(); } } catch { }
});

/* ---------- addon helpers ---------- */
const baseOf = a => a.url.replace(/\/manifest\.json(\?.*)?$/i, '');
const addons = () => (prof() && prof().addons) || [];
function resOf(m) { return (m.resources || []).map(r => typeof r === 'string' ? { name: r, types: m.types || [], idPrefixes: m.idPrefixes } : { name: r.name, types: r.types || m.types || [], idPrefixes: r.idPrefixes || m.idPrefixes }); }
function supports(a, name, type, id) {
  return resOf(a.manifest).some(r => r.name === name && (!r.types.length || r.types.includes(type)) && (!r.idPrefixes || !r.idPrefixes.length || r.idPrefixes.some(p => String(id).startsWith(p))));
}
const extraNames = c => [...(c.extra || []).map(e => e.name), ...(c.extraSupported || [])];
const extraReq = c => [...(c.extra || []).filter(e => e.isRequired).map(e => e.name), ...(c.extraRequired || [])];
const maskUrl = u => u.replace(/(realdebrid|alldebrid|premiumize|debridlink|torbox|orionoid|putio)=[^|/]+/gi, '$1=••••••');
const cache = new Map();
function catalogFetch(a, type, id, extra) {
  const path = '/catalog/' + enc(type) + '/' + enc(id) + (extra ? '/' + extra : '') + '.json';
  const k = baseOf(a) + path; if (cache.has(k)) return cache.get(k);
  const p = proxied(baseOf(a) + path); cache.set(k, p); p.catch(() => cache.delete(k)); return p;
}
const ITEMS = new Map(); const ikey = m => m.type + ':' + m.id;
function remember(m) { if (m && m.id && m.type) ITEMS.set(ikey(m), m); return m; }

/* ---------- cards ---------- */
function cardHtml(m, extra = {}) {
  remember(m);
  const yr = m.releaseInfo || m.year || '';
  return `<button class="card" data-open="${esc(ikey(m))}" title="${esc(m.name)}">
   <div class="poster">${m.poster ? `<img loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(m.poster)}" onerror="this.remove()">` : ''}<div class="ph">${esc((m.name || '?')[0])}</div>
   ${m.imdbRating ? `<span class="rate">★ ${esc(m.imdbRating)}</span>` : ''}${extra.pct ? `<div class="bar"><i style="width:${extra.pct}%"></i></div>` : ''}</div>
   <div class="cname">${esc(m.name)}</div><div class="cyear">${esc(extra.sub || yr)}</div></button>`;
}
const rowHtml = (title, items, sub) => `<section class="rowsec"><div class="rowhead"><h2>${esc(title)}</h2><span class="muted">${esc(sub || '')}</span></div><div class="scroller">${items.map(m => cardHtml(m)).join('')}</div></section>`;

/* ---------- views ---------- */
const app = $('#app');
function shell(inner) {
  const p = prof();
  app.innerHTML = `<header class="top"><img class="brand" src="/icon.svg" alt="Kushion" data-nav="home">
  <nav class="nav">${[['home', 'Home'], ['discover', 'Discover'], ['library', 'Library'], ['mymedia', 'My Media'], ['addons', 'Addons']].map(([k, n]) => `<button data-nav="${k}" class="${S.view === k ? 'on' : ''}">${n}</button>`).join('')}</nav>
  <form class="sbox" id="sform"><input id="q" type="search" placeholder="Search movies & series…" autocomplete="off" value="${esc(S.q || '')}"></form>
  <span id="ab-badge" class="ab-badge" title="Ad blockers"></span>
  <button class="gear" id="setBtn" title="Settings">⚙</button>
  <button class="me" id="meBtn" title="Profiles & account"><span class="e">${esc(p.emoji)}</span><span class="n">${esc(p.name)}</span></button></header>
  <main id="main">${inner}</main>`;
  refreshAdblockBadge();
}
function render() {
  if (!S.token) return authView();
  if (!prof()) return pickerView();
  ({ home: homeView, discover: discoverView, library: libraryView, mymedia: myMediaView, addons: addonsView, search: searchView }[S.view] || homeView)();
}
function go(v) { S.view = v; if (v !== 'search') S.q = ''; render(); scrollTo(0, 0); }

/* ----- auth ----- */
function authView(mode = 'in') {
  app.innerHTML = `<div class="auth"><div class="authcard"><img class="logo" src="/icon.svg" alt="Kushion">
   <div class="tabs"><button class="${mode === 'in' ? 'on' : ''}" data-m="in">Sign in</button>${S.registration ? `<button class="${mode === 'up' ? 'on' : ''}" data-m="up">Create account</button>` : ''}</div>
   <form class="stack" id="af"><input id="au" placeholder="Username" autocomplete="username" required><input id="ap" type="password" placeholder="Password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" required>
   ${mode === 'up' ? '<input id="ap2" type="password" placeholder="Repeat password" autocomplete="new-password" required><input id="ark" type="password" placeholder="Real-Debrid API key (optional, can add later)" autocomplete="off">' : ''}
   <div class="err" id="ae"></div><button class="btn pri">${mode === 'in' ? 'Sign in' : 'Create account'}</button>
   <div class="muted" style="font-size:13px">Your Real-Debrid link, addons, library and watch progress are saved to your account, so signing in on another device gives you the same setup.</div></form>
   <div class="row" style="justify-content:center;flex-wrap:wrap;gap:8px;margin-top:6px"><button type="button" class="btn sm" id="impc">Import from PC</button><button type="button" class="btn sm" id="allowdev">Allow another device</button></div></div></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => authView(b.dataset.m));
  $('#impc') && ($('#impc').onclick = importFromPcDialog);
  $('#allowdev') && ($('#allowdev').onclick = allowImportDialog);
  $('#af').onsubmit = async e => {
    e.preventDefault(); const ae = $('#ae'); ae.textContent = '';
    if (mode === 'up' && $('#ap').value !== $('#ap2').value) { ae.textContent = 'Passwords do not match'; return; }
    try {
      const r = await api(mode === 'in' ? '/api/login' : '/api/register', { method: 'POST', body: { username: $('#au').value, password: $('#ap').value, ...(mode === 'up' && $('#ark').value.trim() ? { rdKey: $('#ark').value.trim() } : {}) } });
      S.token = r.token; ls.set('htv.token', r.token); setUser(r);
      if (S.profiles.length === 1) choose(S.profiles[0].id); else { S.pid = null; render(); }
    } catch (x) { ae.textContent = x.message; }
  };
}
function importFromPcDialog() {
  const m = modal(`<h3>Import from PC / another device</h3>
   <p class="muted" style="margin-top:0">Copy your logins, Real-Debrid link and addons from another device running HotBoxTV on the same Wi-Fi. No internet needed. On that device, choose <b>Allow another device</b> (on the PC: the tray icon → <b>Show import code</b>) to get a 6-digit code.</p>
   <div class="stack">
     <div id="pcfound" class="muted">Searching your network…</div>
     <input id="pcaddr" placeholder="PC address, e.g. 192.168.1.50:7878" autocomplete="off" inputmode="url">
     <input id="pccode" placeholder="6-digit code" inputmode="numeric" maxlength="6" autocomplete="off">
     <div class="err" id="pcerr"></div>
     <button class="btn pri" id="pcgo">Import</button>
   </div>`, 'narrow');
  (async () => {
    const box = $('#pcfound', m);
    try {
      const r = await api('/api/pair/discover');
      const d = (r && r.devices) || [];
      if (!d.length) { box.textContent = 'No HotBoxTV devices found automatically — type the PC address below.'; return; }
      box.innerHTML = '<div style="margin-bottom:4px">Found on your network — tap to use:</div>';
      d.forEach(dev => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.style.cssText = 'margin:0 6px 6px 0';
        b.textContent = dev.address.replace(/^https?:\/\//, '');
        b.onclick = () => { $('#pcaddr', m).value = dev.address; $('#pccode', m).focus(); };
        box.append(b);
      });
    } catch (e) { box.textContent = 'Type the PC address below.'; }
  })();
  $('#pcgo', m).onclick = async () => {
    const err = $('#pcerr', m); err.textContent = '';
    let addr = $('#pcaddr', m).value.trim(); const code = $('#pccode', m).value.trim();
    if (addr && !/^https?:\/\//i.test(addr)) addr = 'http://' + addr;
    if (!addr) { err.textContent = 'Pick a device or type the PC address.'; return; }
    if (!/^\d{6}$/.test(code)) { err.textContent = 'Enter the 6-digit code shown on the PC.'; return; }
    const btn = $('#pcgo', m); btn.disabled = true;
    try {
      const r = await api('/api/pair/import', { method: 'POST', body: { address: addr, code } });
      const imp = r.imported || [], sk = r.skipped || [];
      if (!imp.length && !sk.length) { err.textContent = 'Nothing to import from that device.'; btn.disabled = false; return; }
      m.close();
      if (imp.length) { toast('Imported ' + imp.length + ' account' + (imp.length > 1 ? 's' : '') + ' — sign in as ' + imp[0]); if ($('#au')) $('#au').value = imp[0]; }
      else toast('Those accounts are already on this device' + (sk.length ? ': ' + sk.join(', ') : ''));
      authView('in');
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  };
}
async function allowImportDialog() {
  const m = modal(`<h3>Allow another device to import</h3><div id="codebox" class="stack"><div class="muted">Getting a code…</div></div>`, 'narrow');
  try {
    const r = await api('/api/pair/code', { method: 'POST' });
    const mins = Math.max(1, Math.round((r.ttl || 600) / 60));
    $('#codebox', m).innerHTML = `<p class="muted" style="margin-top:0">On the other device, open HotBoxTV, choose <b>Import from PC</b>, then enter this code:</p>
      <div style="font-size:34px;font-weight:800;letter-spacing:6px;text-align:center;margin:6px 0">${esc(r.code)}</div>
      ${r.address ? `<div class="muted" style="text-align:center">This device: <b>${esc(r.address.replace(/^https?:\/\//, ''))}</b></div>` : ''}
      <div class="muted" style="text-align:center;margin-top:4px">Valid for about ${mins} minutes.</div>`;
  } catch (e) { $('#codebox', m).innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function signOut(silent) {
  S.token = null; S.pid = null; S.profiles = []; S.rd = null; S.settings = {}; ls.del('htv.token'); ls.del('htv.pid'); cache.clear(); $('#player')?.remove(); $$('.modal').forEach(m => m.remove());
  authView(); if (silent) toast('Signed out');
}
function pickerView() {
  app.innerHTML = `<div class="auth"><div class="authcard" style="width:min(640px,100%)"><img class="logo" src="/icon.svg" alt=""><h2 style="text-align:center">Who's watching?</h2>
  <div class="who">${S.profiles.map(p => `<button class="pcard" data-p="${p.id}"><div class="av">${esc(p.emoji)}</div>${esc(p.name)}</button>`).join('')}
  ${S.profiles.length < 10 ? `<button class="pcard add" id="addp"><div class="av">+</div>Add profile</button>` : ''}</div>
  <div class="row" style="justify-content:center"><span class="muted">Signed in as ${esc(S.username || 'your account')}</span><button class="btn sm" id="so">Sign out</button></div></div></div>`;
  $$('[data-p]').forEach(b => b.onclick = () => choose(b.dataset.p));
  $('#addp') && ($('#addp').onclick = () => newProfileDialog(true));
  $('#so').onclick = () => signOut();
}
async function choose(id) {
  S.pid = id; ls.set('htv.pid', id); S.view = 'home';
  const p = prof();
  if (p.addons === null) { // first run for this profile: seed the catalogue addon
    try { const m = await proxied(CINEMETA); p.addons = [{ url: CINEMETA, manifest: m }]; savePart('addons'); } catch (e) { p.addons = []; toast('Could not reach Cinemeta: ' + e.message); }
  }
  await syncRd(p);
  render();
}
function modal(html, cls = '') {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="sheet ${cls}"><button class="x" aria-label="Close">✕</button>${html}</div>`;
  const close = () => { m.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape' && !$('#player') && m === [...$$('.modal')].pop()) close(); };
  document.addEventListener('keydown', esc_);
  m.onclick = e => { if (e.target === m) close(); }; $('.x', m).onclick = close; m.close = close;
  document.body.append(m); return m;
}
function newProfileDialog(fromPicker) {
  const m = modal(`<h3>New profile</h3><div class="stack"><input id="np" placeholder="Name" maxlength="24"><div class="row">${EMOJI.map((e, i) => `<label style="cursor:pointer"><input type="radio" name="em" value="${e}" ${i ? '' : 'checked'} style="display:none"><span class="pcard"><span class="av" style="width:44px;height:44px;font-size:22px;margin:0">${e}</span></span></label>`).join('')}</div>
   ${prof() ? '<label class="chk"><input type="checkbox" id="cp" checked> Copy addons from the current profile</label>' : ''}<button class="btn pri" id="npok">Create</button></div>`, 'narrow');
  $$('input[name=em]', m).forEach(r => r.onchange = () => $$('.av', m).forEach(a => a.style.borderColor = '')); // simple visual reset
  m.onchange = e => { if (e.target.name === 'em') { $$('.av', m).forEach(a => a.style.borderColor = ''); e.target.nextElementSibling.querySelector('.av').style.borderColor = 'var(--g)'; } };
  $('.av', m).style.borderColor = 'var(--g)';
  $('#npok', m).onclick = async () => {
    const name = $('#np', m).value.trim(); if (!name) return;
    try {
      const copy = prof() && $('#cp', m) && $('#cp', m).checked ? prof().addons : null;
      const pr = await api('/api/profiles', { method: 'POST', body: { name, emoji: $('input[name=em]:checked', m).value, addons: copy } });
      S.profiles.push(pr); m.close(); if (fromPicker) pickerView(); else { choose(pr.id); }
    } catch (e) { toast(e.message); }
  };
}

/* ----- home ----- */
let homeToken = 0;
async function homeView() {
  shell('<div id="rows"></div>'); const tok = ++homeToken, rows = $('#rows'), p = prof();
  const cont = Object.values(p.progress || {}).sort((a, b) => b.ts - a.ts).slice(0, 20);
  if (cont.length) {
    rows.insertAdjacentHTML('beforeend', `<section class="rowsec"><div class="rowhead"><h2>Continue watching</h2></div><div class="scroller">${cont.map(c => cardHtml({ id: c.id, type: c.type, name: c.name, poster: c.poster }, { pct: Math.min(100, c.d ? c.t / c.d * 100 : 0), sub: c.season ? `S${c.season} · E${c.episode}` : 'Resume' })).join('')}</div></section>`);
  }
  const history = Object.values(p.watchHistory || {}).sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,20);
  if (history.length) {
    rows.insertAdjacentHTML('beforeend', `<section class="rowsec"><div class="rowhead"><h2>Watch history</h2><span class="muted">Provider + episode</span></div><div class="scroller">${history.map(h => cardHtml({ id:h.id, type:h.type, name:h.name, poster:h.poster }, { sub:(h.season ? `S${h.season} · E${h.episode}` : 'Movie') + ' · ' + (h.provider || 'Kushion Server') })).join('')}</div></section>`);
  }
  if (p.favs.length) rows.insertAdjacentHTML('beforeend', rowHtml('My library', p.favs.slice().reverse().slice(0, 30)));
  const cats = [];
  addons().forEach(a => (a.manifest.catalogs || []).forEach(c => { if (!extraReq(c).length) cats.push({ a, c }); }));
  if (!addons().length) rows.insertAdjacentHTML('beforeend', `<div class="empty">No addons installed yet.<br><br><button class="btn pri" data-nav="addons">Open Addons</button></div>`);
  else if (!cats.length && !cont.length) rows.insertAdjacentHTML('beforeend', `<div class="empty">Your addons don't offer any browsable catalogs. Install Cinemeta from the Addons page.</div>`);
  const hasStream = addons().some(a => (a.manifest.resources || []).some(r => (r.name || r) === 'stream'));
  if (addons().length && !hasStream) rows.insertAdjacentHTML('afterbegin', `<div class="panel hl"><b>One more step:</b> you can browse titles, but nothing can play until you connect Real-Debrid. <button class="btn pri sm" data-nav="addons">Connect Real-Debrid</button></div>`);
  for (let i = 0; i < cats.length; i += 4) {
    await Promise.all(cats.slice(i, i + 4).map(async ({ a, c }) => {
      try {
        const r = await catalogFetch(a, c.type, c.id); if (tok !== homeToken || !$('#rows')) return;
        const metas = (r.metas || []).slice(0, 30); if (!metas.length) return;
        const html = rowHtml((c.name || c.id) + ' · ' + (c.type === 'movie' ? 'Movies' : c.type === 'series' ? 'Series' : c.type), metas, a.manifest.name);
        rows.insertAdjacentHTML('beforeend', html);
      } catch (e) { /* a failing catalog just doesn't show */ }
    }));
    if (tok !== homeToken) return;
  }
}

/* ----- discover ----- */
const COMMON = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Rom-Com', 'Sci-Fi', 'Thriller', 'War', 'Western'];
const D = { type: 'movie', sel: '', items: [], more: true, page: 0 };
const lc = x => String(x).toLowerCase();
async function discoverView() {
  shell('<div class="controls" id="dc"></div><div id="dg"></div><div class="row" style="justify-content:center;margin-top:16px"><button class="btn hide" id="dm">Load more</button></div>');
  const all = []; addons().forEach((a, ai) => (a.manifest.catalogs || []).forEach(c => { if (extraReq(c).filter(n => n !== 'genre').length === 0 && !(extraReq(c).includes('genre') && !(c.extra || []).find(e => e.name === 'genre')?.options)) all.push({ a, ai, c }); }));
  const types = [...new Set(all.map(x => x.c.type))];
  if (!types.length) { $('#dg').innerHTML = '<div class="empty">Install an addon with catalogs (Cinemeta) to browse.</div>'; return; }
  if (!types.includes(D.type)) { D.type = types[0]; D.sel = ''; D.items = []; }
  const cats = all.filter(x => x.c.type === D.type);
  const optsOf = x => (x.c.extra || []).find(e => e.name === 'genre')?.options || [];
  const gcats = cats.filter(x => optsOf(x).length);
  const gsrc = g => { const m = gcats.filter(x => optsOf(x).some(o => lc(o) === lc(g))); return m.find(x => x.c.id === 'top') || m[0]; };
  const gname = (x, g) => optsOf(x).find(o => lc(o) === lc(g));
  const common = COMMON.filter(g => g === 'Rom-Com' ? gsrc('Comedy') && gsrc('Romance') : gsrc(g));
  const more = [...new Set(gcats.flatMap(optsOf))].filter(o => !COMMON.some(c => lc(c) === lc(o))).sort((a, b) => a.localeCompare(b));
  const ck = x => 'c:' + x.a.url + '|' + x.c.id;
  const ok = D.sel && (cats.some(x => ck(x) === D.sel) || (D.sel.startsWith('g:') && (common.includes(D.sel.slice(2)) || more.includes(D.sel.slice(2)))));
  if (!ok) { D.sel = ck(cats[0]); D.items = []; D.page = 0; }
  const byAddon = new Map(); cats.forEach(x => { const n = x.a.manifest.name; if (!byAddon.has(n)) byAddon.set(n, []); byAddon.get(n).push(x); });
  const opt = (v, t) => `<option value="${esc(v)}" ${v === D.sel ? 'selected' : ''}>${esc(t)}</option>`;
  $('#dc').innerHTML = `<select id="dt">${types.map(t => `<option value="${esc(t)}" ${t === D.type ? 'selected' : ''}>${t === 'movie' ? 'Movies' : t === 'series' ? 'Series' : esc(t)}</option>`).join('')}</select>
   <select id="dsel" title="Categories">
    ${common.length ? `<optgroup label="Popular genres">${common.map(g => opt('g:' + g, g)).join('')}</optgroup>` : ''}
    ${more.length ? `<optgroup label="More genres (from your addons)">${more.map(g => opt('g:' + g, g)).join('')}</optgroup>` : ''}
    ${[...byAddon].map(([n, xs]) => `<optgroup label="${esc(n)}">${xs.map(x => opt(ck(x), x.c.name || x.c.id)).join('')}</optgroup>`).join('')}
   </select>`;
  $('#dt').onchange = e => { D.type = e.target.value; D.sel = ''; D.items = []; D.page = 0; discoverView(); };
  $('#dsel').onchange = e => { D.sel = e.target.value; D.items = []; D.page = 0; discoverView(); };
  D.sig = D.type + D.sel;
  const paint = () => { $('#dg').innerHTML = D.items.length ? `<div class="grid">${D.items.map(m => cardHtml(m)).join('')}</div>` : (D.more ? '' : '<div class="empty">Nothing found.</div>'); $('#dm').classList.toggle('hide', !D.more); $('#dm').disabled = false; };
  const add = metas => { const seen = new Set(D.items.map(x => x.id)); metas.forEach(m => { if (m && m.id && !seen.has(m.id)) { seen.add(m.id); D.items.push(m); } }); };
  const load = async () => {
    const sig = D.sig; $('#dm').disabled = true;
    try {
      if (D.sel.startsWith('c:')) {
        const x = cats.find(y => ck(y) === D.sel);
        const r = await catalogFetch(x.a, x.c.type, x.c.id, D.items.length ? 'skip=' + D.items.length : ''); if (sig !== D.sig) return;
        const n = D.items.length; add(r.metas || []); D.more = D.items.length > n && extraNames(x.c).includes('skip');
      } else if (D.sel === 'g:Rom-Com') { // romance titles that are also comedies: intersect the two genre lists
        const cx = gsrc('Comedy'), rx = gsrc('Romance'), paged = extraNames(cx.c).includes('skip') && extraNames(rx.c).includes('skip');
        const pull = (x, g, n) => Promise.all([...Array(paged ? 3 : 1).keys()].map(i => { const sk = (n + i) * 100; return catalogFetch(x.a, x.c.type, x.c.id, 'genre=' + enc(gname(x, g)) + (sk ? '&skip=' + sk : '')).then(r => r.metas || []).catch(() => []); }));
        let guard = 0;
        do {
          const [cl, rl] = await Promise.all([pull(cx, 'Comedy', D.page), pull(rx, 'Romance', D.page)]); if (sig !== D.sig) return;
          const cs = new Set(cl.flat().map(m => m.id)); add(rl.flat().filter(m => cs.has(m.id)));
          D.page += paged ? 3 : 1; D.more = paged && D.page < 18 && cl.flat().length > 0;
        } while (D.more && D.items.length < 24 && ++guard < 3);
      } else {
        const g = D.sel.slice(2), x = gsrc(g);
        const extra = ['genre=' + enc(gname(x, g)), D.items.length && 'skip=' + D.items.length].filter(Boolean).join('&');
        const r = await catalogFetch(x.a, x.c.type, x.c.id, extra); if (sig !== D.sig) return;
        const n = D.items.length; add(r.metas || []); D.more = D.items.length > n && extraNames(x.c).includes('skip');
      }
      paint();
    } catch (e) { if (sig === D.sig) { $('#dg').innerHTML = `<div class="empty err">${esc(e.message)}</div>`; $('#dm').classList.add('hide'); } }
  };
  $('#dm').onclick = load;
  if (D.items.length) paint(); else { $('#dg').innerHTML = '<div class="empty"><span class="spin"></span>Loading…</div>'; load(); }
}

/* ----- library ----- */
function libraryView() {
  const f = prof().favs;
  shell(`<h2>My library</h2>${f.length ? `<div class="grid">${f.slice().reverse().map(m => cardHtml(m)).join('')}</div>` : '<div class="empty">Nothing saved yet. Open a title and press “Add to library”.</div>'}`);
}

/* ----- search ----- */
async function searchView() {
  const q = S.q; shell(`<h2>Results for “${esc(q)}”</h2><div id="sr"><div class="empty"><span class="spin"></span>Searching your addons…</div></div>`);
  const seen = new Set(), jobs = [];
  addons().forEach(a => (a.manifest.catalogs || []).forEach(c => {
    const k = a.url + c.type; if (seen.has(k) || !extraNames(c).includes('search') || extraReq(c).filter(n => n !== 'search').length) return; seen.add(k); jobs.push({ a, c });
  }));
  if (!jobs.length) { $('#sr').innerHTML = '<div class="empty">None of your addons support search. Cinemeta does, so install it from Addons.</div>'; return; }
  const out = []; const tok = q;
  await Promise.all(jobs.map(async ({ a, c }) => { try { const r = await catalogFetch(a, c.type, c.id, 'search=' + enc(q)); if (r.metas && r.metas.length) out.push({ a, c, metas: r.metas }); } catch { } }));
  if (S.q !== tok || !$('#sr')) return;
  $('#sr').innerHTML = out.length ? out.map(o => rowHtml(o.c.type === 'movie' ? 'Movies' : o.c.type === 'series' ? 'Series' : o.c.type, o.metas, o.a.manifest.name)).join('') : '<div class="empty">No results.</div>';
}

/* ----- addons ----- */
/* Torrentio options — codes match torrentio.strem.fun/configure exactly */
const TIO_SORTS = [['qualityseeders', 'By quality then seeders'], ['qualitysize', 'By quality then size'], ['seeders', 'By seeders'], ['size', 'By size']];
const TIO_EXCLUDE = [['brremux', 'BluRay REMUX'], ['hdrall', 'HDR/HDR10+/Dolby Vision'], ['dolbyvision', 'Dolby Vision'], ['dolbyvisionwithhdr', 'Dolby Vision + HDR'], ['threed', '3D'], ['nonthreed', 'Non 3D'], ['4k', '4k'], ['1080p', '1080p'], ['720p', '720p'], ['480p', '480p'], ['other', 'Other (DVDRip/HDRip/BDRip…)'], ['scr', 'Screener'], ['cam', 'Cam'], ['unknown', 'Unknown']];
const TIO_PROVIDERS = [['yts', 'YTS', ''], ['eztv', 'EZTV', ''], ['rarbg', 'RARBG', ''], ['1337x', '1337x', ''], ['ext', 'EXT', ''], ['thepiratebay', 'ThePirateBay', ''], ['kickasstorrents', 'KickassTorrents', ''], ['torrentgalaxy', 'TorrentGalaxy', ''], ['uindex', 'UIndex', ''], ['knaben', 'Knaben', ''], ['magnetdl', 'MagnetDL', ''], ['horriblesubs', 'HorribleSubs', ''], ['nyaasi', 'NyaaSi', ''], ['animetosho', 'AnimeTosho', ''], ['tokyotosho', 'TokyoTosho', ''], ['anidex', 'AniDex', ''], ['nekobt', 'nekoBT', ''], ['rutor', 'Rutor', '🇷🇺'], ['rutracker', 'Rutracker', '🇷🇺'], ['comando', 'Comando', '🇵🇹'], ['bludv', 'BluDV', '🇵🇹'], ['micoleaodublado', 'MicoLeaoDublado', '🇵🇹'], ['torrent9', 'Torrent9', '🇫🇷'], ['ilcorsaronero', 'ilCorSaRoNeRo', '🇮🇹'], ['mejortorrent', 'MejorTorrent', '🇪🇸'], ['wolfmax4k', 'Wolfmax4k', '🇪🇸'], ['cinecalidad', 'Cinecalidad', '🇲🇽'], ['besttorrents', 'BestTorrents', '🇵🇱']];
const TIO_LANGS = [['japanese', 'Japanese', '🇯🇵'], ['russian', 'Russian', '🇷🇺'], ['italian', 'Italian', '🇮🇹'], ['portuguese', 'Portuguese', '🇵🇹'], ['spanish', 'Spanish', '🇪🇸'], ['latino', 'Latino', '🇲🇽'], ['korean', 'Korean', '🇰🇷'], ['chinese', 'Chinese', '🇨🇳'], ['taiwanese', 'Taiwanese', '🇹🇼'], ['french', 'French', '🇫🇷'], ['german', 'German', '🇩🇪'], ['dutch', 'Dutch', '🇳🇱'], ['hindi', 'Hindi', '🇮🇳'], ['telugu', 'Telugu', '🇮🇳'], ['tamil', 'Tamil', '🇮🇳'], ['polish', 'Polish', '🇵🇱'], ['lithuanian', 'Lithuanian', '🇱🇹'], ['latvian', 'Latvian', '🇱🇻'], ['estonian', 'Estonian', '🇪🇪'], ['czech', 'Czech', '🇨🇿'], ['slovakian', 'Slovakian', '🇸🇰'], ['slovenian', 'Slovenian', '🇸🇮'], ['hungarian', 'Hungarian', '🇭🇺'], ['romanian', 'Romanian', '🇷🇴'], ['bulgarian', 'Bulgarian', '🇧🇬'], ['serbian', 'Serbian', '🇷🇸'], ['croatian', 'Croatian', '🇭🇷'], ['ukrainian', 'Ukrainian', '🇺🇦'], ['greek', 'Greek', '🇬🇷'], ['danish', 'Danish', '🇩🇰'], ['finnish', 'Finnish', '🇫🇮'], ['swedish', 'Swedish', '🇸🇪'], ['norwegian', 'Norwegian', '🇳🇴'], ['turkish', 'Turkish', '🇹🇷'], ['arabic', 'Arabic', '🇸🇦'], ['persian', 'Persian', '🇮🇷'], ['hebrew', 'Hebrew', '🇮🇱'], ['vietnamese', 'Vietnamese', '🇻🇳'], ['indonesian', 'Indonesian', '🇮🇩'], ['malay', 'Malay', '🇲🇾'], ['thai', 'Thai', '🇹🇭']];

/* Debrid providers — code is the Torrentio URL param; link is where to get the key */
const TIO_DEBRID = [['none', 'None', ''], ['realdebrid', 'RealDebrid', 'https://real-debrid.com/apitoken'], ['premiumize', 'Premiumize', 'https://www.premiumize.me/account'], ['alldebrid', 'AllDebrid', 'https://alldebrid.com/apikeys'], ['debridlink', 'DebridLink', 'https://debrid-link.fr/webapp/apikey'], ['easydebrid', 'EasyDebrid', ''], ['offcloud', 'Offcloud', 'https://offcloud.com/#/account'], ['torbox', 'TorBox', 'https://torbox.app/settings'], ['putio', 'Put.io', ''], ['highway', 'HighWay', 'https://cloud.high-way.me/#sessions']];

function debridKeyArea(provider, connected) {
  const d = TIO_DEBRID.find(x => x[0] === provider) || TIO_DEBRID[1];
  if (provider === 'none') return '<p class="muted" style="margin:0">No debrid — Torrentio returns direct torrents (Minimum seeders applies). Playback works best with a debrid provider.</p>';
  const find = d[2] ? ` · <a href="${esc(d[2])}" target="_blank" rel="noopener noreferrer">Find API key →</a>` : '';
  if (provider === 'putio') {
    return `<div class="tsec-h"><span>${esc(d[1])} Client ID &amp; Token</span></div><div class="stack">
      <input id="dcid" placeholder="${connected ? 'Replace Client ID' : 'Client ID'}" autocomplete="off">
      <input id="dtok" type="password" placeholder="${connected ? 'Replace Token' : 'Token'}" autocomplete="off"></div>`;
  }
  return `<div class="tsec-h"><span>${esc(d[1])} API key${find}</span></div>
    <input id="dk" type="password" placeholder="${connected ? 'Paste a new API key to replace it' : esc(d[1]) + ' API key'}" autocomplete="off">`;
}

function torrentioPanel() {
  const real = S.rd;
  const rd = real || { provider: 'realdebrid', exclude: ['scr', 'cam'], providers: [], languages: [], sort: 'qualityseeders', limit: 0, minseeders: 0, sizelimit: '' };
  const provider = rd.provider || 'realdebrid';
  const connected = !!real && provider !== 'none' && !!real.username;
  const sel = new Set(rd.providers || []), allOn = sel.size === 0;
  const ex = new Set(rd.exclude || []), langs = new Set(rd.languages || []);
  const provChips = TIO_PROVIDERS.map(([c, n, f]) => `<button type="button" class="tchip${allOn || sel.has(c) ? ' on' : ''}" data-p="${esc(c)}">${f ? f + ' ' : ''}${esc(n)}</button>`).join('');
  const exChips = TIO_EXCLUDE.map(([c, n]) => `<button type="button" class="tchip${ex.has(c) ? ' on' : ''}" data-x="${esc(c)}">${esc(n)}</button>`).join('');
  const langList = TIO_LANGS.map(([c, n, f]) => `<label class="chk"><input type="checkbox" data-l="${esc(c)}"${langs.has(c) ? ' checked' : ''}> ${f} ${esc(n)}</label>`).join('');
  const sorts = TIO_SORTS.map(([c, n]) => `<option value="${c}"${(rd.sort || 'qualityseeders') === c ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const debridOpts = TIO_DEBRID.map(([c, n]) => `<option value="${c}"${provider === c ? ' selected' : ''}>${esc(n)}</option>`).join('');
  let status;
  if (real && provider === 'realdebrid' && real.username) status = `<b style="color:var(--g)">Connected</b> as <b>${esc(real.username)}</b>${real.premium ? ' · Premium' + (real.expires ? ' until ' + esc(new Date(real.expires).toLocaleDateString()) : '') : ' · <span class="err">not premium</span>'}. <span class="muted">Torrentio installs on every profile and device.</span>`;
  else if (connected) status = `<b style="color:var(--g)">${esc(real.username)}</b> connected. <span class="muted">Torrentio installs on every profile and device.</span>`;
  else if (real && provider === 'none') status = `Torrentio active with <b>no debrid</b> (direct torrents).`;
  else status = `<span class="muted">Pick a debrid provider, enter your API key, set your options, then Connect. Torrentio installs on every profile and device automatically.</span>`;
  return `<div class="panel hl" id="tio"><h3>Torrentio</h3>
   <p style="margin-top:0">${status}</p>
   <div class="tgrid"><label class="tfield"><span>Debrid provider</span><select id="dprov">${debridOpts}</select></label></div>
   <div id="dkeywrap" style="margin-top:12px">${debridKeyArea(provider, connected)}</div>
   <div class="tgrid" style="margin-top:16px">
     <label class="tfield"><span>Sorting</span><select id="tsort">${sorts}</select></label>
     <label class="tfield"><span>Max results per quality</span><input id="tlimit" type="number" min="0" max="50" placeholder="All results" value="${rd.limit ? rd.limit : ''}"></label>
   </div>
   <div class="tgrid">
     <label class="tfield"><span>Minimum seeders</span><input id="tseed" type="number" min="0" max="1000" placeholder="0 (show all)" value="${rd.minseeders ? rd.minseeders : ''}"></label>
     <label class="tfield"><span>Video size limit</span><input id="tsize" type="text" placeholder="e.g. 2GB or 2GB,500MB" value="${esc(rd.sizelimit || '')}"></label>
   </div>
   <div class="tsec"><div class="tsec-h"><span>Providers</span><button type="button" class="tlink" id="tall">${allOn ? 'Clear all' : 'Select all'}</button></div><div class="tchips" id="tprov">${provChips}</div></div>
   <div class="tsec"><div class="tsec-h"><span>Priority language</span></div><div class="tlang" id="tlang">${langList}</div></div>
   <div class="tsec"><div class="tsec-h"><span>Exclude resolutions</span></div><div class="tchips" id="texcl">${exChips}</div></div>
   <div class="row" style="margin-top:16px"><button class="btn pri" id="tsave">${real ? 'Save Torrentio settings' : 'Connect & install Torrentio'}</button>${real ? '<button type="button" class="btn dng" id="rdoff">Disconnect</button>' : ''}</div>
   <p class="muted" style="margin:10px 0 0;font-size:13px">Your key is stored in your account on <i>your</i> server. Use content you have the right to watch.</p></div>`;
}

function wireTorrentio() {
  if (!$('#tio')) return;
  $('#dprov').onchange = () => { $('#dkeywrap').innerHTML = debridKeyArea($('#dprov').value, false); };
  const updAll = () => { const on = $$('#tprov .tchip.on').length, all = $$('#tprov .tchip').length; $('#tall').textContent = on === all ? 'Clear all' : 'Select all'; };
  $$('#tprov .tchip').forEach(b => b.onclick = () => { b.classList.toggle('on'); updAll(); });
  $$('#texcl .tchip').forEach(b => b.onclick = () => b.classList.toggle('on'));
  $('#tall').onclick = () => { const turnOn = $$('#tprov .tchip.on').length !== $$('#tprov .tchip').length; $$('#tprov .tchip').forEach(b => b.classList.toggle('on', turnOn)); updAll(); };
  $('#tsave').onclick = async () => {
    const provider = $('#dprov').value;
    const body = { provider };
    if (provider === 'putio') {
      const cid = ($('#dcid') && $('#dcid').value || '').trim(), tok = ($('#dtok') && $('#dtok').value || '').trim();
      if (cid || tok) { body.clientid = cid; body.token = tok; }
    } else if (provider !== 'none') {
      const k = ($('#dk') && $('#dk').value || '').trim(); if (k) body.key = k;
    }
    body.sort = $('#tsort').value;
    body.limit = Math.max(0, Math.min(50, parseInt($('#tlimit').value, 10) || 0));
    body.minseeders = Math.max(0, Math.min(1000, parseInt($('#tseed').value, 10) || 0));
    body.sizelimit = $('#tsize').value.trim();
    body.languages = $$('#tlang input[data-l]').filter(i => i.checked).map(i => i.dataset.l);
    body.exclude = $$('#texcl .tchip.on').map(b => b.dataset.x);
    const provAll = $$('#tprov .tchip'), onProv = provAll.filter(b => b.classList.contains('on')).map(b => b.dataset.p);
    body.providers = (onProv.length === 0 || onProv.length === provAll.length) ? [] : onProv;
    const btn = $('#tsave'); btn.disabled = true; toast('Saving…');
    try {
      const r = await api('/api/realdebrid', { method: 'PUT', body });
      S.rd = r.rd; await syncRd(prof(), true); cache.clear(); toast('Torrentio saved'); addonsView();
    } catch (x) { toast(x.message); btn.disabled = false; }
  };
  $('#rdoff') && ($('#rdoff').onclick = async () => {
    if (!confirm('Disconnect debrid from this account? Torrentio will be removed from all profiles.')) return;
    try { const r = await api('/api/realdebrid', { method: 'DELETE' }); S.profiles = r.profiles; S.rd = null; cache.clear(); toast('Disconnected'); addonsView(); } catch (x) { toast(x.message); }
  });
}

function addonsView() {
  const list = addons(), rd = S.rd;
  shell(`<h2>Addons</h2>
  ${torrentioPanel()}
  <div class="panel"><h3>Find addons</h3><p class="muted" style="margin-top:0">Browse Stremio's official addons and the community addon list, then add them with one click.</p><button class="btn pri" id="dirbtn">Browse official &amp; community addons</button></div>
  <div class="panel"><h3>Install any Stremio addon</h3><form class="row" id="af2"><input id="aurl" style="flex:1;min-width:240px" placeholder="Paste addon link (…/manifest.json or stremio://…)" required><button class="btn">Install</button></form></div>
  <div class="panel"><h3>Installed on “${esc(prof().name)}” <span class="muted" style="font-weight:400">(${list.length})</span></h3>${list.length ? list.map((a, i) => `<div class="addon">${a.manifest.logo ? `<img src="${esc(a.manifest.logo)}" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility='hidden'">` : '<img alt="">'}
   <div class="info"><div class="nm">${esc(a.manifest.name)} <span class="muted" style="font-weight:400">v${esc(a.manifest.version || '')}</span></div><div class="ds">${esc((a.manifest.description || '').slice(0, 220))}</div>
   <div>${[...new Set(resOf(a.manifest).map(r => r.name))].map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div><div class="muted" style="font-size:12px;word-break:break-all;margin-top:4px">${esc(maskUrl(a.url))}</div></div>
   <div class="stack"><button class="btn sm" data-rf="${i}">Refresh</button>${rd && /torrentio/i.test(a.url) ? '' : `<button class="btn sm dng" data-rm="${i}">Remove</button>`}</div></div>`).join('') : '<div class="muted">No addons yet.</div>'}</div>`);
  wireTorrentio();
  $('#af2').onsubmit = async e => { e.preventDefault(); await install($('#aurl').value); };
  $('#dirbtn').onclick = dirDialog;
  $$('[data-rm]').forEach(b => b.onclick = () => { const a = list[+b.dataset.rm]; if (!confirm('Remove ' + a.manifest.name + '?')) return; prof().addons.splice(+b.dataset.rm, 1); savePart('addons'); cache.clear(); addonsView(); });
  $$('[data-rf]').forEach(b => b.onclick = async () => { const a = list[+b.dataset.rf]; try { a.manifest = await proxied(a.url); savePart('addons'); cache.clear(); toast('Refreshed'); addonsView(); } catch (e) { toast(e.message); } });
}
async function addAddon(raw, replaceIf) {
  let u = raw.trim().replace(/^stremio:\/\//i, 'https://').replace(/\/configure\/?$/i, '/manifest.json');
  if (!/^https?:\/\//i.test(u)) throw new Error('That is not an addon link');
  if (!/manifest\.json/i.test(u)) u = u.replace(/\/+$/, '') + '/manifest.json';
  const m = await proxied(u); if (!m || !m.id || !m.name || !m.resources) throw new Error('That link is not a valid Stremio addon');
  const p = prof(); p.addons = (p.addons || []).filter(a => a.url !== u && a.manifest.id !== m.id && !(replaceIf && replaceIf(a)));
  p.addons.push({ url: u, manifest: m }); savePart('addons'); cache.clear(); return m;
}
async function install(raw, replaceIf) {
  toast('Checking addon…');
  try { const m = await addAddon(raw, replaceIf); toast('Installed ' + m.name); addonsView(); } catch (e) { toast(e.message); }
}
/* keep Torrentio on this profile in step with the account's Real-Debrid link */
async function syncRd(p, force) {
  if (!S.rd || !p) return;
  const have = (p.addons || []).find(a => /torrentio/i.test(a.url));
  if (have && have.url === S.rd.url && !force) return;
  try { await addAddon(S.rd.url, a => /torrentio/i.test(a.url)); } catch (e) { toast('Could not add Torrentio: ' + e.message); }
}

/* ---------- addon directory (official + community) ---------- */
const DIR = {};
const OFFICIAL_FALLBACK = [
  { name: 'Cinemeta', desc: 'Movie and series catalogs and metadata.', url: 'https://v3-cinemeta.strem.io/manifest.json' },
  { name: 'WatchHub', desc: 'Find where to stream your favorite movies and shows amongst Netflix, iTunes, Hulu, Amazon, HBO GO and many others.', url: 'https://watchhub.strem.io/manifest.json' },
  { name: 'Public Domain Movies', desc: 'Free public domain movies.', url: 'https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json' },
  { name: 'OpenSubtitles v3', desc: 'OpenSubtitles v3 Addon for Stremio', url: 'https://opensubtitles-v3.strem.io/manifest.json' }
];
const ADULT_RE = /(\bporn\w*|\bxxx\b|\bnsfw\b|\bhentai\b|\berotic\w*|18\s?\+|\badult (content|only|videos?|movies?))/i;
function normAddon(e, official) {
  const m = e.manifest || {}, url = e.transportUrl || e.url || '', bh = m.behaviorHints || {};
  if (!/^https?:\/\//i.test(url) || /\/\/(127\.0\.0\.1|localhost)/i.test(url)) return null;
  const adult = !!bh.adult || ADULT_RE.test((m.name || '') + ' ' + (m.description || ''));
  return { adult, name: m.name || e.name || url, desc: m.description || e.desc || '', logo: m.logo || '', url, ver: m.version || '', res: [...new Set(resOf(m).map(r => r.name))], cfg: !!bh.configurationRequired, official };
}
async function loadDir(kind) {
  if (DIR[kind]) return DIR[kind];
  let list = [];
  if (kind === 'official') {
    try { const r = await proxied('https://api.strem.io/addonsofficialcollection.json'); list = (Array.isArray(r) ? r : r.addons || []).map(e => normAddon(e, true)).filter(Boolean); } catch { }
    if (!list.length) list = OFFICIAL_FALLBACK.map(e => normAddon(e, true));
  } else if (kind === 'archive') {
    // the archived community list on GitHub (each addon is an issue with its manifest link); includes addons Stremio's own list leaves out
    for (let pg = 1; pg <= 8; pg += 4) {
      const rs = await Promise.all([0, 1, 2, 3].map(i => proxied(`https://api.github.com/repos/danamag/stremio-addons-list/issues?state=open&per_page=100&page=${pg + i}`).catch(() => null)));
      if (pg === 1 && rs[0] === null) throw new Error('Could not load the community archive (GitHub may be limiting requests, try again later)');
      let any = false;
      rs.forEach(r => { if (!Array.isArray(r)) return; if (r.length) any = true; r.forEach(it => { if (it.pull_request) return; const body = it.body || '', mm = body.match(/Addon Manifest URL[\s\S]{0,40}?(https?:\/\/[^\s)<>"']+)/i); if (!mm) return; const dm = body.match(/Addon Description\s*([\s\S]*?)(?:\n###|$)/i); const e = normAddon({ transportUrl: mm[1], manifest: { name: it.title, description: dm ? dm[1].trim() : '' } }, false); if (e) list.push(e); }); });
      if (!any) break;
    }
    const seen = new Set(); list = list.filter(x => !seen.has(x.url) && seen.add(x.url));
    if (!list.length) throw new Error('The community archive had no addons to show');
  } else {
    try { const r = await proxied('https://v3-cinemeta.strem.io/addon_catalog/all/community.json'); list = (r.addons || []).map(e => normAddon(e, false)).filter(Boolean); } catch (e) { throw new Error('Could not load the community list: ' + e.message); }
    const seen = new Set(); list = list.filter(x => !seen.has(x.url) && seen.add(x.url));
  }
  return DIR[kind] = list;
}
function dirDialog() {
  let kind = 'official', q = '', limit = 40;
  const m = modal(`<div style="padding:18px"><h3 style="margin-top:0">Find addons</h3>
   <div class="seasons"><button class="btn sm pri" data-k="official">Official</button><button class="btn sm" data-k="community">Community</button><button class="btn sm" data-k="archive" title="Older community list from GitHub, includes addons Stremio leaves out">Community archive</button></div>
   <input id="dq" type="search" placeholder="Search addons…" style="width:100%;margin:6px 0 8px" autocomplete="off">
   <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="dadult" ${S.settings.showAdult ? 'checked' : ''}> Show 18+ addons (adults only)</label>
   <div id="dl"><span class="spin"></span>Loading…</div>
   <p class="muted" style="font-size:12px;margin-bottom:0">Lists come from Stremio's official collection and its community addon catalog. Addons are made by third parties; only add ones you trust and use content you have the right to watch. Addons that need setup open their own configure page: finish there, then paste the link into “Install any Stremio addon”.</p></div>`);
  const have = u => addons().some(a => a.url === u);
  const paint = async () => {
    const box = $('#dl', m); let list;
    try { list = await loadDir(kind); } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const f = list.filter(x => (S.settings.showAdult || !x.adult) && (!q || lc(x.name + ' ' + x.desc).includes(q))), shown = f.slice(0, limit);
    box.innerHTML = f.length ? shown.map((x, i) => `<div class="addon">${x.logo ? `<img src="${esc(x.logo)}" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility='hidden'">` : '<img alt="">'}
      <div class="info"><div class="nm">${esc(x.name)} ${x.ver ? `<span class="muted" style="font-weight:400">v${esc(x.ver)}</span>` : ''}</div><div class="ds">${esc(x.desc.slice(0, 200))}</div><div>${x.adult ? '<span class="chip" style="color:var(--danger);border-color:var(--danger)">18+</span>' : ''}${x.res.map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div></div>
      <div class="stack">${have(x.url) ? '<button class="btn sm" disabled>✓ Installed</button>' : x.cfg ? `<button class="btn sm" data-cfg="${i}">Configure ↗</button>` : `<button class="btn sm pri" data-add="${i}">Add</button>`}</div></div>`).join('') + (f.length > limit ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm" id="dmore">Show more (${f.length - limit})</button></div>` : '')
      : '<div class="muted">No addons match.</div>';
    $$('[data-add]', box).forEach(b => b.onclick = async () => { const x = shown[+b.dataset.add]; b.disabled = true; b.textContent = 'Adding…'; try { await addAddon(x.url); toast('Installed ' + x.name); b.textContent = '✓ Installed'; } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Add'; } });
    $$('[data-cfg]', box).forEach(b => b.onclick = () => { const x = shown[+b.dataset.cfg]; window.open(x.url.replace(/\/manifest\.json(\?.*)?$/i, '/configure'), '_blank', 'noopener'); });
    $('#dmore', box) && ($('#dmore', box).onclick = () => { limit += 40; paint(); });
  };
  $$('[data-k]', m).forEach(b => b.onclick = () => { kind = b.dataset.k; limit = 40; $$('[data-k]', m).forEach(x => x.classList.toggle('pri', x === b)); $('#dl', m).innerHTML = '<span class="spin"></span>Loading…'; paint(); });
  $('#dadult', m).onchange = async e => { S.settings.showAdult = e.target.checked; limit = 40; paint(); await saveSettings(); };
  $('#dq', m).oninput = e => { q = lc(e.target.value.trim()); limit = 40; paint(); };
  const oc = m.close; m.close = () => { oc(); if (S.view === 'addons') addonsView(); };
  $('.x', m).onclick = m.close; m.onclick = e => { if (e.target === m) m.close(); };
  paint();
}

/* ---------- detail ---------- */
async function openDetail(key, startVideo) {
  const seed = ITEMS.get(key) || {}; const [type, ...r] = key.split(':'); const id = r.join(':');
  const m = modal(`<div class="dhero"><div class="bgimg"></div><img class="dposter" alt=""><div class="dtext"><h1></h1><div class="muted" id="dmeta"></div><p id="ddesc"></p><div class="row"><button class="btn" id="dfav"></button></div></div></div><div class="dbody" id="dbody"></div>`);
  const fill = x => {
    $('h1', m).textContent = x.name || seed.name || id;
    $('.dposter', m).src = x.poster || seed.poster || ''; if (!x.poster && !seed.poster) $('.dposter', m).style.display = 'none';
    if (x.background) $('.bgimg', m).style.backgroundImage = `url("${String(x.background).replace(/["\\]/g, '')}")`;
    $('#dmeta', m).textContent = [x.releaseInfo || x.year, x.runtime, x.imdbRating && '★ ' + x.imdbRating, (x.genres || []).join(', ')].filter(Boolean).join('  ·  ');
    $('#ddesc', m).textContent = x.description || '';
  };
  fill(seed);
  const fav = $('#dfav', m), isFav = () => prof().favs.some(f => ikey(f) === key);
  const paintFav = () => fav.textContent = isFav() ? '✓ In library' : '+ Add to library';
  paintFav(); fav.onclick = () => { const p = prof(); if (isFav()) p.favs = p.favs.filter(f => ikey(f) !== key); else p.favs.push({ id, type, name: $('h1', m).textContent, poster: $('.dposter', m).getAttribute('src') || '', releaseInfo: seed.releaseInfo || '', imdbRating: seed.imdbRating || '' }); savePart('favs'); paintFav(); };
  let meta = seed;
  const ma = addons().find(a => supports(a, 'meta', type, id));
  if (ma) { try { const r2 = await proxied(baseOf(ma) + '/meta/' + enc(type) + '/' + enc(id) + '.json'); if (r2.meta) { meta = { ...seed, ...r2.meta }; fill(meta); } } catch { } }
  const body = $('#dbody', m); const title = meta.name || seed.name || id;
  const ctxBase = { type, id, title, poster: meta.poster || seed.poster || '' };
  const vids = (meta.videos || []).filter(v => v.id);
  if (type === 'series' || (vids.length > 1 && type !== 'movie')) {
    const seasons = [...new Set(vids.map(v => v.season ?? 0))].sort((a, b) => a - b); const first = seasons.find(s => s > 0) ?? seasons[0];
    const cont = prof().progress && Object.values(prof().progress).filter(c => c.id === id).sort((a, b) => b.ts - a.ts)[0];
    let cur = cont ? (cont.season ?? first) : first;
    const paint = () => {
      const eps = vids.filter(v => (v.season ?? 0) === cur).sort((a, b) => (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0));
      body.innerHTML = `<div class="seasons">${seasons.map(s => `<button class="btn sm ${s === cur ? 'pri' : ''}" data-s="${s}">${s === 0 ? 'Specials' : 'Season ' + s}</button>`).join('')}</div>
       <div class="eps">${eps.map(v => { const prog = prof().progress[v.id]; return `<button class="ep" data-v="${esc(v.id)}"><b>${esc(v.episode ?? v.number ?? '')}</b><span>${esc(v.title || v.name || 'Episode')}</span><small>${prog ? Math.round(prog.t / 60) + ' min in' : (v.released ? new Date(v.released).toLocaleDateString() : '')}</small></button>`; }).join('')}</div><div id="sbox"></div>`;
      $$('[data-s]', body).forEach(b => b.onclick = () => { cur = +b.dataset.s; paint(); });
      $$('.ep', body).forEach(b => b.onclick = () => { $$('.ep', body).forEach(x => x.classList.remove('on')); b.classList.add('on'); const v = vids.find(x => x.id === b.dataset.v); streamsFor({ ...ctxBase, videoId: v.id, season: v.season, episode: v.episode ?? v.number, epTitle: v.title || v.name, vids }, $('#sbox', body)); $('#sbox', body).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    };
    paint(); if (!seasons.length) body.innerHTML = '<div class="muted">No episode list available from your addons.</div>';
  } else { body.innerHTML = '<div id="sbox"></div>'; streamsFor({ ...ctxBase, videoId: id }, $('#sbox', body)); }
}

const NATIVE_PROVIDERS=[
{id:'vidy',name:'Vidy',movie:id=>'https://vidy.st/movie/'+id,tv:(id,s,e)=>'https://vidy.st/tv/'+id+'/'+s+'/'+e},
{id:'vidup',name:'VidUp',movie:id=>'https://vidup.to/movie/'+id,tv:(id,s,e)=>'https://vidup.to/tv/'+id+'/'+s+'/'+e},
{id:'vsembed',name:'VSEmbed',movie:id=>'https://vsembed.ru/embed/movie/'+id,tv:(id,s,e)=>'https://vsembed.ru/embed/tv/'+id+'/'+s+'/'+e},
{id:'vidfast',name:'VidFast',movie:id=>'https://player.vidfast.vc/movie/'+id,tv:(id,s,e)=>'https://player.vidfast.vc/tv/'+id+'/'+s+'/'+e},
{id:'vidcore',name:'VidCore',movie:id=>'https://vidcore.io/embed/movie/'+id,tv:(id,s,e)=>'https://vidcore.io/embed/tv/'+id+'/'+s+'/'+e},
{id:'vidnext',name:'VidNext',movie:id=>'https://vidnext.pro/movie/'+id,tv:(id,s,e)=>'https://vidnext.pro/tv/'+id+'/'+s+'/'+e},
{id:'vidnest',name:'VidNest',movie:id=>'https://vidnest.fun/movie/'+id,tv:(id,s,e)=>'https://vidnest.fun/tv/'+id+'/'+s+'/'+e},
{id:'vidrock',name:'VidRock',movie:id=>'https://vidrock.to/movie/'+id,tv:(id,s,e)=>'https://vidrock.to/tv/'+id+'/'+s+'/'+e}
];
function nativeUrl(id,ctx){
  const p=NATIVE_PROVIDERS.find(x=>x.id===id); if(!p)throw Error('Unknown provider');
  const base=ctx.type==='series'||ctx.type==='tv'?p.tv(ctx.id,ctx.season||1,ctx.episode||1):p.movie(ctx.id);
  const q=[];
  if(ctx.type==='series'||ctx.type==='tv'){
    if(id==='vidy') q.push('nextEpisode=true','episodeSelector=true','autoplayNextEpisode=true','autoplay=true');
    else if(id==='vidfast') q.push('autoPlay=true');
    else if(id==='vidnest') q.push('nextepisode=true');
  }
  return q.length ? base+(base.includes('?')?'&':'?')+q.join('&') : base;
}
function qualityRank(s){
  const t=String(s.name||'')+' '+String(s.title||s.description||'');
  const m=t.match(/(?:^|\\s)(2160p|4k|1440p|1080p|720p|576p|480p|360p)(?:\\s|$)/i);
  if(!m)return 0;
  return ({'2160p':600,'4k':600,'1440p':500,'1080p':400,'720p':300,'576p':250,'480p':200,'360p':100})[m[1].toLowerCase()]||0;
}
function nativeResults(ctx,box){
  const rows=NATIVE_PROVIDERS.map(p=>{
    const u=nativeUrl(p.id,ctx);
    const i=box._streams.push({native:true,url:u,name:p.name,providerId:p.id})-1;
    return `<button class="stream native-stream" data-si="${i}"><span class="sn">▶ ${esc(p.name)}</span><span class="st">Kushion Server · Direct playback</span><span class="go">Play</span></button>`;
  }).join('');
  return `<div class="sg">Kushion Servers</div><div class="streams native-streams">${rows}</div>`;
}
async function streamsFor(ctx, box) {
  const as = addons().filter(a => supports(a, 'stream', ctx.type, ctx.videoId));
  const groups = as.map(a => ({ a, state: 'load', streams: [] })); const tok = box._t = Math.random();
  const paint = () => {
    if (box._t !== tok) return;
    const loading = groups.filter(g => g.state === 'load').length, total = groups.reduce((n, g) => n + g.streams.length, 0);
    box._streams = [];
    const rdGroups = groups.map(g => {
      const sorted = g.streams.slice().sort((x,y) => qualityRank(y)-qualityRank(x));
      return `<div class="sg">${esc(g.a.manifest.name)}</div>${g.state === 'err' ? `<div class="err" style="font-size:13px">${esc(g.err)}</div>` : ''}${sorted.map(s => {
        const i = box._streams.push({ s, a: g.a }) - 1, playable = /^https?:\/\//i.test(s.url || ''), ext = s.externalUrl || s.ytId;
        return `<button class="stream ${playable || ext ? '' : 'no'}" data-si="${i}"><span class="sn">${esc(s.name || g.a.manifest.name)}</span><span class="st">${esc(s.title || s.description || '')}</span><span class="go">${playable ? '▶ Play' : ext ? 'Open' : s.infoHash ? 'Needs debrid' : 'N/A'}</span></button>`;
      }).join('')}`;
    }).join('');
    box.innerHTML = `<h3>${esc(ctx.season ? `S${ctx.season}·E${ctx.episode} ${ctx.epTitle || ''}` : 'Streams')}</h3>${loading ? `<div class="muted"><span class="spin"></span>Searching ${loading} addon${loading > 1 ? 's' : ''}…</div>` : (!total ? '<div class="muted">No Real-Debrid / TorrentIO streams found yet.</div>' : '')}<div class="streams">${rdGroups}</div>${nativeResults(ctx,box)}`;
    $$('[data-si]', box).forEach(b => b.onclick = () => {
      const item=box._streams[+b.dataset.si];
      if(item.native) return openProviderPlayer(ctx, item.url, item.name, item.providerId);
      startStream({...ctx,srcUrl:item.a.url},item.s);
    });
  };
  paint();
  await Promise.all(groups.map(async g => {
    try { const r = await proxied(baseOf(g.a) + '/stream/' + enc(ctx.type) + '/' + enc(ctx.videoId) + '.json'); g.streams = (r.streams || []).slice(0, 80); g.state = 'ok'; }
    catch (e) { g.state = 'err'; g.err = e.message; }
    paint();
  }));
}
function startStream(ctx, s) {
  if (/^https?:\/\//i.test(s.url || '')) return openPlayer(ctx, s);
  if (/^https?:\/\//i.test(s.externalUrl || '')) return void window.open(s.externalUrl, '_blank', 'noopener');
  if (s.ytId) return void window.open('https://www.youtube.com/watch?v=' + enc(s.ytId), '_blank', 'noopener');
  toast(s.infoHash ? 'This is a raw torrent. Connect your Real-Debrid account (Addons) to get playable links.' : 'This result is not playable here');
}

/* ---------- playback settings ---------- */
const PDEF = { escExit: true, arrowSeek: true, autoNext: true, nextNotice: true, noticeSecs: 15, basicPlayer: false };
const PS = () => ({ ...PDEF, ...((S.settings && S.settings.player) || {}) });
function setPS(k, val) { S.settings.player = { ...PS(), [k]: val }; saveSettings(); }
const fmtBytes = n => n < 0 ? 'unknown' : n >= 1e12 ? (n / 1e12).toFixed(1) + ' TB' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB';
function paintAdblockBadge(info) {
  const b = $('#ab-badge'); if (!b) return;
  const items = Array.isArray(info?.items) ? info.items : [];
  const active = items.filter(x => x.on && x.works !== false);
  b.textContent = active.length ? '🛡 ' + active.map(x => x.name.replace(/\s*\+ filters/i, '')).join(' • ') : '🛡 Ad blockers off';
  b.title = active.length ? active.map(x => x.name).join(', ') + ' enabled' : 'No ad blockers enabled';
  b.classList.toggle('on', active.length > 0);
  b.classList.toggle('off', active.length === 0);
  b.style.display = 'inline-flex';
}
async function refreshAdblockBadge() {
  const desktopAB = window.kushionDesktop?.blockers;
  if (!desktopAB) return;
  try { paintAdblockBadge(await desktopAB()); } catch { }
}
async function settingsDialog() {
  const ps = PS(), chk = (k, t) => `<label class="chk"><input type="checkbox" data-p="${k}" ${ps[k] ? 'checked' : ''}> ${t}</label>`;
  const m = modal(`<div style="padding:18px"><h3 style="margin-top:0">Settings</h3>
   <div class="sgrp" style="margin-top:6px">Appearance</div><div id="thbox"></div>
   <div class="sgrp">Player</div>
   <div class="stack">${chk('escExit', 'Esc key exits fullscreen')}${chk('arrowSeek', 'Left / right arrow keys skip 10 seconds back / forward')}${chk('autoNext', 'Auto-play the next episode')}${chk('nextNotice', 'Show an “Up next” notification near the end of an episode')}${SHELL === 'win' ? chk('basicPlayer', 'Use the basic built-in player instead of the HotBoxTV player (the HotBoxTV player plays Dolby/DTS surround, HEVC and MKV)') : ''}
    <label class="row" style="gap:8px">Show the notification for <select data-p="noticeSecs">${[5, 10, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${ps.noticeSecs === n ? 'selected' : ''}>${n}</option>`).join('')}</select> seconds</label></div>
   <div class="sgrp">Ad blockers</div><div id="abbox"><span class="spin"></span>Loading…</div>
   <div class="sgrp">Streaming cache</div><div id="cbox"><span class="spin"></span>Loading…</div>
   <div class="sgrp">My media folders</div><div id="mfbox" class="row"><button class="btn sm" id="mfb">Manage media folders</button><button class="btn sm" data-nav="mymedia" data-close="1">Open My Media</button></div>
   <div class="sgrp">Accounts &amp; links</div><div class="row"><button class="btn sm" data-nav="addons" data-close="1">Real-Debrid &amp; addons</button><button class="btn sm" id="stk">${TR() && TR().access ? 'Trakt: connected ✓' : 'Log in with Trakt'}</button><button class="btn sm" id="scl">Clear local data</button></div></div>`);
  themePicker($('#thbox', m));  const abbox = $('#abbox', m);
  const desktopAB = window.kushionDesktop?.blockers;
  const paintAB = info => {
    paintAdblockBadge(info);
    if (!info || !info.items) { abbox.innerHTML = '<div class="muted">Ad-blocker controls are available in the Kushion desktop app.</div>'; return; }
    abbox.innerHTML = '<div class="stack">' + info.items.map(b => `
      <label class="chk" style="align-items:flex-start;gap:10px">
        <input type="checkbox" data-ab="${esc(b.id)}" ${b.on ? 'checked' : ''}>
        <span><b>${esc(b.name)}</b> <span class="ab-status ${b.works ? 'working' : 'not-working'}">${esc(b.status)}</span><br><span class="muted" style="font-size:13px">${esc(b.about)}</span></span>
      </label>`).join('') + '</div>';
    $$('[data-ab]', abbox).forEach(i => i.onchange = async () => {
      const selected = $$('[data-ab]:checked', abbox).map(x => x.dataset.ab);
      try { paintAB(await desktopAB(selected)); toast('Ad-blocker settings saved'); }
      catch (e) { i.checked = !i.checked; toast('Could not change ad blockers: ' + e.message); }
    });
  };
  if (desktopAB) {
    try { paintAB(await desktopAB()); } catch (e) { abbox.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    window.kushionDesktop.onBlockers?.(paintAB);
  } else paintAB(null);
  refreshAdblockBadge();
 $('#mfb', m).onclick = () => foldersDialog(); $('#stk', m).onclick = () => { m.close(); traktDialog(); }; $('#scl', m).onclick = clearLocal;
  $$('[data-p]', m).forEach(i => i.onchange = () => setPS(i.dataset.p, i.type === 'checkbox' ? i.checked : +i.value));
  const box = $('#cbox', m);
  const paint = c => {
    box.innerHTML = `<div class="stack"><label class="chk"><input type="checkbox" id="con" ${c.enabled ? 'checked' : ''}> Use the streaming cache (keeps video on disk while you watch, so seeking and replays are faster)</label>
     <div class="row" style="gap:14px"><label>Size limit <select id="clim">${[1, 2, 5, 10].map(n => `<option value="${n}" ${c.limitGB === n ? 'selected' : ''}>${n} GB</option>`).join('')}</select></label>
     <label>Store it on <select id="cdrv">${c.drives.map(d => `<option value="${esc(d.id)}" ${c.drive === d.id ? 'selected' : ''}>${esc(d.label)}${d.free >= 0 ? ' · ' + fmtBytes(d.free) + ' free' : ''}</option>`).join('')}</select></label></div>
     <div class="muted" style="font-size:13px">Folder: <code>${esc(c.dir)}</code><br>In use: ${fmtBytes(c.usedBytes)} of ${c.limitGB} GB. The oldest pieces are removed first. Changing the drive clears the old cache.</div>
     <div><button class="btn sm dng" id="cclr">Clear cache</button></div></div>`;
    const save = async () => { try { const r = await api('/api/cache', { method: 'PUT', body: { enabled: $('#con', box).checked, limitGB: +$('#clim', box).value, drive: $('#cdrv', box).value } }); S.cacheOn = r.enabled; paint(r); toast('Cache settings saved'); } catch (e) { toast(e.message); } };
    ['#con', '#clim', '#cdrv'].forEach(q => $(q, box).onchange = save);
    $('#cclr', box).onclick = async () => { try { paint(await api('/api/cache', { method: 'DELETE' })); toast('Cache cleared'); } catch (e) { toast(e.message); } };
  };
  try { paint(await api('/api/cache')); } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
/* choose a playable stream for the next episode: same addon and same quality as the current one when possible */
async function pickNextStream(ctx, cur, srcUrl) {
  const as = addons().filter(a => supports(a, 'stream', ctx.type, ctx.videoId)); if (!as.length) return null;
  const res = await Promise.all(as.map(async a => { try { const r = await proxied(baseOf(a) + '/stream/' + enc(ctx.type) + '/' + enc(ctx.videoId) + '.json'); return (r.streams || []).filter(s => /^https?:\/\//i.test(s.url || '')).map(s => ({ s, a })); } catch { return []; } }));
  const all = res.flat(); if (!all.length) return null;
  const q = x => { const m = (String(x.name || '') + ' ' + String(x.title || x.description || '')).match(/2160p|4k|1440p|1080p|720p|480p/i); return m ? m[0].toLowerCase().replace('4k', '2160p') : ''; };
  const want = q(cur), score = x => (x.a.url === srcUrl ? 2 : 0) + (want && q(x.s) === want ? 3 : 0);
  return all.map((x, i) => ({ x, sc: score(x), i })).sort((a, b) => b.sc - a.sc || a.i - b.i)[0].x;
}

/* ---------- themes ---------- */
const THEMES = { hotbox: { name: 'HotBox', accent: '#5ef08f', hue: 272, sat: 100 }, ocean: { name: 'Ocean', accent: '#4cc9f0', hue: 214, sat: 100 }, crimson: { name: 'Crimson', accent: '#ff6b81', hue: 345, sat: 100 }, sunset: { name: 'Sunset', accent: '#ffb347', hue: 22, sat: 100 }, forest: { name: 'Forest', accent: '#8be28b', hue: 140, sat: 100 }, mono: { name: 'Mono', accent: '#e8e8e8', hue: 0, sat: 0 } };
function applyTheme(t) {
  const th = { ...THEMES.hotbox, ...(t || {}) }, h = +th.hue, k = (+th.sat) / 100, st = document.documentElement.style;
  const hsl = (sa, l, a) => `hsl(${h} ${Math.round(sa * k)}% ${l}%${a != null ? ' / ' + a : ''})`;
  st.setProperty('--bg', hsl(70, 6)); st.setProperty('--bg2', hsl(62, 10)); st.setProperty('--panel', hsl(58, 13)); st.setProperty('--line', hsl(45, 25));
  st.setProperty('--g', th.accent); st.setProperty('--glow1', hsl(75, 40, 0.33)); st.setProperty('--glow2', `color-mix(in srgb, ${th.accent} 20%, transparent)`);
  st.setProperty('--hue', (h - 272) + 'deg'); st.setProperty('--satf', k);
  ls.set('htv.theme', t || null);
}
applyTheme(ls.get('htv.theme', null));
function themePicker(box) {
  let timer = null;
  const cur = () => ({ ...THEMES.hotbox, ...(S.settings.theme || {}) });
  const paint = () => {
    const c = cur();
    box.innerHTML = `<div class="swatches">${Object.entries(THEMES).map(([k, t]) => `<button class="sw ${t.accent === c.accent && t.hue === +c.hue && t.sat === +c.sat ? 'on' : ''}" data-th="${k}"><i style="background:${t.accent}"></i>${t.name}</button>`).join('')}</div>
     <div class="row" style="margin-top:10px;gap:14px"><label>Accent <input type="color" id="tacc" value="${esc(c.accent)}"></label>
      <label>Background tint <input type="range" id="thue" min="0" max="360" value="${+c.hue}"></label>
      <label>Intensity <input type="range" id="tsat" min="0" max="100" value="${+c.sat}"></label></div>`;
    $$('[data-th]', box).forEach(b => b.onclick = () => set({ ...THEMES[b.dataset.th] }, true));
    $('#tacc', box).oninput = e => set({ ...cur(), accent: e.target.value });
    $('#thue', box).oninput = e => set({ ...cur(), hue: +e.target.value });
    $('#tsat', box).oninput = e => set({ ...cur(), sat: +e.target.value });
  };
  const set = (t, repaint) => { S.settings.theme = t; applyTheme(t); if (repaint) paint(); clearTimeout(timer); timer = setTimeout(saveSettings, 500); };
  paint();
}

/* ---------- my media: folders, links, magnets ---------- */
const VIDEO_RE = /\.(mp4|m4v|mkv|webm|mov|avi|wmv|mpg|mpeg|ts|m2ts)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function foldersDialog(after) {
  const m = modal('<div style="padding:18px"><h3 style="margin-top:0">My media folders</h3><div id="fl"><span class="spin"></span>Loading…</div></div>');
  const paint = async lib => {
    const box = $('#fl', m);
    box.innerHTML = `<p class="muted" style="margin-top:0">Video and audio files inside these folders on the PC running HotBoxTV show up in <b>My Media</b>. Browsers play MP4 and WebM best.</p>
      <div class="ml">${lib.folders.length ? lib.folders.map((f, i) => `<div class="mi"><span class="nm" title="${esc(f)}">${esc(f)}</span>${lib.canEdit ? `<button class="btn sm dng" data-rm="${i}">Remove</button>` : ''}</div>`).join('') : '<div class="muted">No folders yet.</div>'}</div>
      ${lib.canEdit ? '<form class="row" id="ff" style="margin-top:12px"><input id="fp" placeholder="Folder path, e.g. D:\\Movies" style="flex:1" autocomplete="off" required><button class="btn pri">Add folder</button></form>' : '<p class="muted" style="margin-top:12px">To add or remove folders, open HotBoxTV on the PC that runs it (this protects your files from other devices on the network).</p>'}`;
    const save = async list => { try { const r = await api('/api/library', { method: 'PUT', body: { folders: list } }); paint(r); after && after(); } catch (e) { toast(e.message); } };
    $$('[data-rm]', box).forEach(b => b.onclick = () => save(lib.folders.filter((_, i) => i !== +b.dataset.rm)));
    $('#ff', box) && ($('#ff', box).onsubmit = e => { e.preventDefault(); save([...lib.folders, $('#fp', box).value.trim().replace(/^"|"$/g, '')]); });
  };
  try { paint(await api('/api/library')); } catch (e) { $('#fl', m).innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function playLink(raw) {
  raw = String(raw).trim();
  if (/^magnet:\?/i.test(raw)) return playMagnet(raw);
  if (!/^https?:\/\//i.test(raw)) return toast('Paste an http(s) video link or a magnet link');
  let name = 'Video'; try { name = decodeURIComponent(raw.split('?')[0].split('/').pop() || '') || new URL(raw).hostname; } catch { }
  openPlayer({ type: 'movie', id: 'link', videoId: 'link:' + raw, title: name.slice(0, 90), noProgress: true }, { url: raw, name });
}
async function playMagnet(magnet) {
  if (!S.rd) { toast('Connect Real-Debrid first'); return go('addons'); }
  let alive = true, torrentId = null, finished = false;
  const m = modal('<div style="padding:18px"><h3 style="margin-top:0">Magnet link</h3><div id="mg"><span class="spin"></span>Starting…</div><div class="row" style="margin-top:14px"><button class="btn sm" id="mx">Cancel</button></div></div>');
  const say = h => { if (alive) $('#mg', m).innerHTML = h; };
  const stop = async () => { alive = false; if (torrentId && !finished) { try { await api('/api/rd', { method: 'POST', body: { method: 'DELETE', path: '/torrents/delete/' + torrentId } }); } catch { } } m.close(); };
  $('#mx', m).onclick = stop;
  const rd = (method, path, form) => api('/api/rd', { method: 'POST', body: { method, path, form } });
  const fail = r => { throw new Error((r.body && (r.body.error || r.body.error_code)) ? 'Real-Debrid: ' + (r.body.error || r.body.error_code) : 'Real-Debrid answered HTTP ' + r.status); };
  try {
    say('<span class="spin"></span>Sending the magnet link to Real-Debrid…');
    const add = await rd('POST', '/torrents/addMagnet', { magnet }); if (add.status >= 300 || !add.body || !add.body.id) fail(add);
    torrentId = add.body.id;
    const info = async () => { const r = await rd('GET', '/torrents/info/' + torrentId); if (r.status !== 200 || !r.body) fail(r); return r.body; };
    let inf = await info();
    for (let i = 0; i < 30 && alive && inf.status === 'magnet_conversion'; i++) { await sleep(1500); inf = await info(); }
    if (!alive) return;
    if (inf.status === 'waiting_files_selection') {
      const vids = (inf.files || []).filter(f => VIDEO_RE.test(f.path));
      let pick = vids.length ? [vids.slice().sort((a, b) => b.bytes - a.bytes)[0]] : (inf.files || []);
      if (vids.length > 1) {
        pick = await new Promise(res => { say(`<p style="margin-top:0">This torrent has several videos. Pick one:</p><div class="ml" style="max-height:50vh;overflow:auto">${vids.map((f, i) => `<button class="mi" data-f="${i}" style="text-align:left;cursor:pointer;color:inherit"><span class="nm">${esc(f.path.replace(/^\//, ''))}</span><span class="muted">${fmtBytes(f.bytes)}</span></button>`).join('')}</div>`); $$('[data-f]', m).forEach(b => b.onclick = () => res([vids[+b.dataset.f]])); });
      }
      if (!alive) return;
      const sel = await rd('POST', '/torrents/selectFiles/' + torrentId, { files: pick.map(f => f.id).join(',') }); if (sel.status >= 300) fail(sel);
    }
    const t0 = Date.now();
    for (;;) {
      inf = await info(); if (!alive) return;
      if (inf.status === 'downloaded') break;
      if (['error', 'magnet_error', 'virus', 'dead'].includes(inf.status)) throw new Error('Real-Debrid reports: ' + inf.status);
      if (Date.now() - t0 > 30 * 60 * 1000) throw new Error('Real-Debrid is taking too long. Check your Real-Debrid account.');
      say(`<span class="spin"></span>Real-Debrid is fetching it… <b>${inf.progress || 0}%</b>${inf.speed ? ' · ' + fmtBytes(inf.speed) + '/s' : ''}<div class="muted" style="margin-top:6px">${esc(inf.filename || '')} (${esc(inf.status)})</div>`);
      await sleep(2500);
    }
    finished = true;
    const un = await rd('POST', '/unrestrict/link', { link: (inf.links || [])[0] }); if (un.status !== 200 || !un.body || !un.body.download) fail(un);
    alive = false; m.close();
    const name = un.body.filename || inf.filename || 'Video';
    openPlayer({ type: 'movie', id: 'link', videoId: 'mag:' + inf.hash, title: name.slice(0, 90), noProgress: true }, { url: un.body.download, name });
  } catch (e) { say(`<div class="err">${esc(e.message)}</div>`); }
}
async function myMediaView() {
  shell(`<h2>My Media</h2>
   <div class="panel hl"><h3>Play from a link</h3><p class="muted" style="margin-top:0">Paste a direct video link (http/https: .mp4, .webm, .m3u8) or a magnet link. Magnet links are fetched through your Real-Debrid account. Use content you have the right to watch.</p>
    <form class="row" id="lf"><input id="lurl" placeholder="https://…/video.mp4   or   magnet:?xt=urn:btih:…" style="flex:1" autocomplete="off" required><button class="btn pri">Play</button></form></div>
   <div class="panel"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Your files</h3><div class="row"><input id="lq" type="search" placeholder="Filter…" autocomplete="off"><button class="btn sm" id="mf">Manage folders</button></div></div><div id="lib" style="margin-top:12px"><span class="spin"></span>Loading…</div></div>`);
  $('#lf').onsubmit = e => { e.preventDefault(); playLink($('#lurl').value); };
  let lib = null;
  const paint = () => {
    const q = lc($('#lq').value.trim()), box = $('#lib');
    const items = lib.items.filter(i => !q || lc(i.name + ' ' + i.folder).includes(q));
    if (!lib.folders.length) { box.innerHTML = `<div class="muted">No media folders yet. ${lib.canEdit ? 'Click <b>Manage folders</b> and add a folder on this PC.' : 'Add folders from the PC that runs HotBoxTV.'}</div>`; return; }
    if (!items.length) { box.innerHTML = '<div class="muted">No video or audio files found.</div>'; return; }
    let last = ''; box.innerHTML = '<div class="ml">' + items.slice(0, 400).map(i => { const h = i.folder !== last ? `<div class="sgrp" style="margin:10px 0 2px">${esc(i.folder)}</div>` : ''; last = i.folder; return `${h}<div class="mi"><span class="nm" title="${esc(i.rel)}">${esc(i.name)}</span><span class="chip">${esc(i.ext)}</span><span class="muted">${fmtBytes(i.size)}</span><button class="btn sm pri" data-play="${esc(i.id)}">Play</button></div>`; }).join('') + (items.length > 400 ? `<div class="muted">Showing 400 of ${items.length}. Use the filter.</div>` : '') + '</div>';
    $$('[data-play]', box).forEach(b => b.onclick = () => { const it = lib.items.find(x => x.id === b.dataset.play); openPlayer({ type: 'movie', id: 'local', videoId: 'local:' + it.id, title: it.name, noProgress: true }, { url: '/api/localmedia?id=' + enc(it.id) + '&t=' + enc(S.token), name: it.name }); });
  };
  const load = async () => { try { lib = await api('/api/library'); paint(); } catch (e) { $('#lib').innerHTML = `<div class="err">${esc(e.message)}</div>`; } };
  $('#lq').oninput = () => lib && paint(); $('#mf').onclick = () => foldersDialog(load); load();
}

/* ---------- Trakt (optional) ---------- */
const TR = () => (S.settings && S.settings.trakt) || null;
async function saveSettings() { try { await api('/api/settings', { method: 'PUT', body: S.settings }); } catch (e) { toast('Could not save settings: ' + e.message); } }
const traktCall = (method, path, body, tk) => { const t = tk || TR(); if (!t || (!t.clientId && !S.traktApp)) return Promise.reject(new Error('Trakt is not set up')); return api('/api/trakt', { method: 'POST', body: { method, path, clientId: t.clientId, token: t.access || undefined, body } }); };
const tokenFields = b => ({ access: b.access_token, refresh: b.refresh_token, expires: (b.created_at + b.expires_in) * 1000 });
let refreshing = null;
async function traktFresh() {
  let t = TR(); if (!t || !t.access) return null;
  if (t.refresh && t.expires && t.expires - Date.now() < 86400000) {
    refreshing = refreshing || (async () => {
      try {
        const r = await traktCall('POST', '/oauth/token', { refresh_token: t.refresh, client_id: t.clientId, client_secret: t.clientSecret, redirect_uri: 'urn:ietf:wg:oauth:2.0:oob', grant_type: 'refresh_token' }, { clientId: t.clientId });
        if (r.status === 200 && r.body && r.body.access_token) { Object.assign(t, tokenFields(r.body)); await saveSettings(); }
        else if (r.status === 400 || r.status === 401) { t.access = ''; t.refresh = ''; await saveSettings(); toast('Trakt sign-in expired. Reconnect it from your profile menu.'); }
      } catch { } finally { refreshing = null; }
    })();
    await refreshing; t = TR();
  }
  return t && t.access ? t : null;
}
function traktBody(ctx, pct) {
  if (!/^tt\d+$/.test(String(ctx.id))) return null;
  const progress = Math.max(0, Math.min(100, Math.round(pct * 100) / 100));
  if (ctx.type === 'movie') return { movie: { ids: { imdb: ctx.id } }, progress };
  if (ctx.type === 'series' && ctx.season != null && ctx.episode != null) return { show: { ids: { imdb: ctx.id } }, episode: { season: +ctx.season, number: +ctx.episode }, progress };
  return null;
}
async function scrobble(action, ctx, v) {
  const t0 = TR(); if (!t0 || !t0.access || t0.scrobble === false) return;
  const body = traktBody(ctx, v.duration ? v.currentTime / v.duration * 100 : 0); if (!body) return; // read the position now, before the player closes
  try {
    const t = await traktFresh(); if (!t) return;
    const r = await traktCall('POST', '/scrobble/' + action, body);
    if (action === 'stop' && r.status === 201 && r.body && r.body.action === 'scrobble') toast('Added to your Trakt history');
  } catch { }
}
async function traktLogin(m, creds, btn) {
  const box = $('#tcode', m), manual = !!creds.clientId;
  btn.disabled = true; box.innerHTML = '<span class="spin"></span>Asking Trakt for a code…';
  try {
    const r = await traktCall('POST', '/oauth/device/code', manual ? { client_id: creds.clientId } : {}, manual ? { clientId: creds.clientId } : {});
    if (r.status !== 200 || !r.body || !r.body.user_code) throw new Error(manual ? 'Trakt rejected that Client ID (HTTP ' + r.status + ')' : 'Trakt would not start a login (HTTP ' + r.status + '). Check the server\'s Trakt app settings.');
    const d = r.body; box.innerHTML = `<div class="panel hl" style="margin:0"><p style="margin-top:0">1. Open <a href="${esc(d.verification_url)}" target="_blank" rel="noopener noreferrer"><b>${esc(d.verification_url)}</b></a> and log in to Trakt<br>2. Enter this code: <b style="font-size:22px;letter-spacing:3px;color:var(--g)">${esc(d.user_code)}</b></p><div class="muted"><span class="spin"></span>Waiting for you to approve it…</div></div>`;
    let wait = (d.interval || 5) * 1000; const until = Date.now() + (d.expires_in || 600) * 1000, alive = () => document.body.contains(m);
    while (alive() && Date.now() < until) {
      await new Promise(res => setTimeout(res, wait)); if (!alive()) return;
      const p = await traktCall('POST', '/oauth/device/token', { code: d.device_code, client_id: creds.clientId, client_secret: creds.clientSecret }, manual ? { clientId: creds.clientId } : {});
      if (p.status === 200 && p.body && p.body.access_token) {
        S.settings.trakt = { ...(manual ? { clientId: creds.clientId, clientSecret: creds.clientSecret } : {}), scrobble: true, ...tokenFields(p.body) };
        try { const u = await traktCall('GET', '/users/settings'); if (u.status === 200 && u.body && u.body.user) S.settings.trakt.username = u.body.user.username; } catch { }
        await saveSettings(); toast('Trakt connected'); m.close(); return;
      }
      if (p.status === 400) continue; if (p.status === 429) { wait += 1000; continue; }
      throw new Error({ 404: 'Trakt did not recognise that code', 409: 'That code was already used', 410: 'The code expired. Try again.', 418: 'You denied the request on Trakt' }[p.status] || 'Trakt answered HTTP ' + p.status + (manual ? ' (check the Client Secret)' : ''));
    }
    throw new Error('The code expired. Try again.');
  } catch (x) { box.innerHTML = `<div class="err">${esc(x.message)}</div>`; btn.disabled = false; }
}
function traktDialog() {
  const t = TR(), on = t && t.access;
  const m = modal(on ? `<h3>Trakt</h3><p style="margin-top:0"><b style="color:var(--g)">Connected</b>${t.username ? ' as <b>' + esc(t.username) + '</b>' : ''}. Titles you play are reported to Trakt, so your progress and watched history stay up to date there.</p>
    <div class="stack"><label class="chk"><input type="checkbox" id="tsc" ${t.scrobble === false ? '' : 'checked'}> Send what I watch to Trakt (scrobble)</label><button class="btn dng" id="toff">Log out of Trakt</button></div>
    <p class="muted" style="font-size:12.5px">Only titles with an IMDb id are tracked. A title counts as watched on Trakt once you pass about 80%.</p>`
    : S.traktApp ? `<h3>Log in with Trakt <span class="muted" style="font-weight:400">(optional)</span></h3><p class="muted" style="margin-top:0">Track your movie and show progress and watched history on Trakt. You'll get a short code to approve on trakt.tv, no keys to copy.</p>
    <button class="btn pri" id="tlogin">Log in with Trakt</button><div id="tcode" style="margin-top:12px"></div>`
    : `<h3>Trakt <span class="muted" style="font-weight:400">(optional)</span></h3><p class="muted" style="margin-top:0">Trakt needs an app Client ID and Secret for every login. The person running this server can set one once (see the README, “Trakt login”) so everyone just clicks <b>Log in with Trakt</b>. Until then, you can paste your own app's keys from <a href="https://trakt.tv/oauth/applications" target="_blank" rel="noopener noreferrer">trakt.tv/oauth/applications</a> (Redirect URI <code>urn:ietf:wg:oauth:2.0:oob</code>).</p>
    <form class="stack" id="tf2"><input id="tci" placeholder="Client ID" autocomplete="off" required><input id="tcs" type="password" placeholder="Client Secret" autocomplete="off" required><button class="btn pri">Log in with Trakt</button></form><div id="tcode" style="margin-top:12px"></div>`, 'narrow');
  if (on) {
    $('#tsc', m).onchange = async e => { TR().scrobble = e.target.checked; await saveSettings(); };
    $('#toff', m).onclick = async () => {
      if (!confirm('Log out of Trakt on this account?')) return;
      try { await traktCall('POST', '/oauth/revoke', { token: t.access, client_id: t.clientId, client_secret: t.clientSecret }); } catch { }
      delete S.settings.trakt; await saveSettings(); toast('Logged out of Trakt'); m.close();
    };
  } else if (S.traktApp) $('#tlogin', m).onclick = e => traktLogin(m, {}, e.target);
  else $('#tf2', m).onsubmit = e => { e.preventDefault(); traktLogin(m, { clientId: $('#tci', m).value.trim(), clientSecret: $('#tcs', m).value.trim() }, $('#tf2 button', m)); };
}

/* ---------- sound the built-in player can't decode (Dolby Digital AC3/E-AC3, DTS, TrueHD...) ----------
   The picture keeps playing in the <video> as usual (seeking, resume, Trakt, up-next unchanged). If it decodes
   picture but no sound, the server converts just the sound with FFmpeg (/api/audio) and it plays here in sync. */
function soundFix(v, el, srcForServer, hold) {
  const canTell = typeof v.webkitAudioDecodedByteCount === 'number';
  const ui = $('.pvol', el), note = $('#pnote', el), mb = $('#pvm', el), rng = $('#pvr', el);
  let state = 'watch', a = null, base = 0, gen = 0, played = 0, starting = false, seekT = null, startT = null, failCount = 0;
  let vol = +ls.get('htv.vol', 1), muted = false;
  const paint = () => { mb.textContent = muted || vol === 0 ? '🔇' : vol < .5 ? '🔉' : '🔊'; rng.value = vol; if (a) { a.volume = vol; a.muted = muted; } };
  mb.onclick = () => { muted = !muted; paint(); };
  rng.oninput = () => { vol = +rng.value; muted = false; ls.set('htv.vol', vol); paint(); };
  paint();
  const hideNote = () => note.classList.add('hide');
  const showNote = (html, btns) => {
    note.innerHTML = html + (btns.length ? '<div class="row" style="margin-top:10px">' + btns.map((b, i) => `<button class="btn sm ${b[2] || ''}" data-nb="${i}">${esc(b[0])}</button>`).join('') + '</div>' : '');
    btns.forEach((b, i) => $(`[data-nb="${i}"]`, note).onclick = b[1]);
    note.classList.remove('hide');
  };
  const stopAudio = () => { if (a) { a.pause(); a.removeAttribute('src'); a.load(); a = null; } };
  const resumeVideo = () => { clearTimeout(startT); starting = false; if (hold.resume) { hold.resume = false; v.play().catch(() => { }); } setTimeout(() => { hold.quiet = false; }, 300); };

  const watchT = setInterval(() => { // is the sound being decoded?
    if (!canTell || state !== 'watch' || v.paused || v.seeking || v.readyState < 3) return;
    if (v.webkitAudioDecodedByteCount > 0) { state = 'ok'; clearInterval(watchT); return; }
    played += .5;
    if (played >= 2.5 && v.webkitVideoDecodedByteCount > 0) { state = 'asking'; clearInterval(watchT); begin(); }
  }, 500);

  async function begin() {
    let st; try { st = await api('/api/audio/status'); } catch { state = 'watch'; return; }
    if (st.available) return start(v.currentTime);
    if (!st.canDownload) return showNote(`<b>No sound?</b><p class="muted" style="margin:6px 0 0">This video's sound is in a format this player can't play (usually Dolby Digital or DTS). Go back and pick a stream labelled <b>AAC</b>, or copy the link into VLC. If HotBoxTV's server runs on a computer, installing FFmpeg there fixes this.</p>`, [['OK', hideNote]]);
    showNote(`<b>Fix this video's sound?</b><p class="muted" style="margin:6px 0 0">Its sound is in a format the built-in player can't play (usually Dolby Digital or DTS). HotBoxTV can convert it with FFmpeg, a free tool, as it plays. It's a one-time download (about 100 MB) from FFmpeg's official builds.</p>`,
      [['Download and fix sound', install, 'pri'], ['Not now', () => { hideNote(); state = 'declined'; }]]);
  }

  async function install() {
    try { await api('/api/audio/install', { method: 'POST' }); } catch (e) { return showNote(`<b class="err">${esc(e.message)}</b>`, [['Close', hideNote]]); }
    const my = gen;
    for (;;) {
      if (my !== gen) return; // the player was closed
      let st; try { st = await api('/api/audio/status'); } catch { st = null; }
      if (st && st.available) { hideNote(); return start(v.currentTime); }
      if (st && !st.downloading && st.error) return showNote(`<b class="err">${esc(st.error)}</b>`, [['Try again', install, 'pri'], ['Close', hideNote]]);
      showNote(`<span class="spin"></span>Downloading FFmpeg… <b>${st ? st.pct : 0}%</b><p class="muted" style="margin:6px 0 0">One time only. The video keeps playing.</p>`, []);
      await new Promise(r => setTimeout(r, 700));
    }
  }

  function start(t) { // (re)start the converted sound at video time t
    const my = ++gen; clearTimeout(seekT); stopAudio(); state = 'fixed'; ui.classList.remove('hide'); hideNote();
    base = Math.max(0, t); starting = true;
    if (!v.paused) { hold.quiet = true; hold.resume = true; v.pause(); } // wait for the sound, then play both
    a = new Audio(); a.preload = 'auto'; a.volume = vol; a.muted = muted;
    a.src = '/api/audio?t=' + enc(S.token) + '&src=' + enc(srcForServer) + '&start=' + base.toFixed(2);
    a.addEventListener('playing', () => {
      if (my !== gen || !starting) return; failCount = 0;
      if (!hold.resume && v.paused) a.pause(); // the video is paused: the sound waits for it
      if (Math.abs(v.currentTime - base) > .3) v.currentTime = base;
      resumeVideo();
    });
    a.addEventListener('error', () => { if (my === gen) failed(a.src); });
    a.play().catch(() => { });
    clearTimeout(startT); startT = setTimeout(() => { if (my === gen && starting) failed(null); }, 30000);
  }

  async function failed(url) {
    const my = gen; stopAudio(); resumeVideo();
    if (++failCount <= 1 && url) return start(v.currentTime); // one quiet retry (e.g. a network hiccup)
    let msg = "The sound couldn't be converted for this video.";
    if (url) { try { const ac = new AbortController(); const r = await fetch(url, { signal: ac.signal }); if (!r.ok) { const j = await r.json().catch(() => null); if (j && j.error) msg = j.error + '.'; } ac.abort(); } catch { } }
    if (my !== gen) return;
    state = 'watch-off'; ui.classList.add('hide');
    showNote(`<b class="err">${esc(msg)}</b><p class="muted" style="margin:6px 0 0">Go back and pick another stream (one labelled <b>AAC</b> plays everywhere), or copy the link into VLC.</p>`, [['Try again', () => { failCount = 0; start(v.currentTime); }], ['Close', hideNote]]);
  }

  const syncT = setInterval(() => { // keep the sound on the picture
    if (state !== 'fixed' || !a || starting) return;
    if (v.paused || v.seeking || v.readyState < 3) { if (!a.paused) a.pause(); return; }
    if (a.paused) { a.play().catch(() => { }); return; }
    const d = (base + a.currentTime) - v.currentTime;
    if (Math.abs(d) > 1.2) return start(v.currentTime);
    a.playbackRate = v.playbackRate * (Math.abs(d) < .04 ? 1 : 1 - Math.max(-.06, Math.min(.06, d * .4)));
  }, 300);
  v.addEventListener('seeking', () => { if (state !== 'fixed') return; if (a) a.pause(); clearTimeout(seekT); seekT = setTimeout(() => start(v.currentTime), 250); });
  v.addEventListener('pause', () => { if (a && !hold.quiet) a.pause(); });
  v.addEventListener('waiting', () => { if (a && !starting) a.pause(); });
  v.addEventListener('volumechange', () => { if (v.muted !== muted && state === 'fixed') { muted = v.muted; paint(); } }); // the M key
  el.soundInfo = () => ({ state, base, audio: a && { t: a.currentTime, paused: a.paused, rate: a.playbackRate } }); // for diagnostics
  return {
    setSrc(s) { srcForServer = s; if (state === 'fixed') start(v.currentTime); },
    close() { gen++; clearInterval(watchT); clearInterval(syncT); clearTimeout(seekT); clearTimeout(startT); stopAudio(); },
  };
}

/* ---------- HotBoxTV player (Windows app): mpv, the engine Stremio's desktop app uses, inside the window ----------
   Plays what browsers can't (Dolby/DTS/TrueHD surround, HEVC/HDR, MKV, embedded subtitles). The server runs it;
   this page keeps doing resume, progress, Trakt, up-next and next episode by polling /api/player/state. */
const SHELL = (() => { try { const q = new URLSearchParams(location.search).get('shell'); if (q) sessionStorage.setItem('htv.shell', q); return sessionStorage.getItem('htv.shell') || ''; } catch { return ''; } })();
async function nativeReady() {
  if (SHELL !== 'win' || PS().basicPlayer) return false;
  let st; try { st = await api('/api/player/status'); } catch { return false; }
  if (!st.supported) return false;
  if (st.available) return true;
  if (!st.canDownload) return false;
  return installPlayer(st);
}
function installPlayer(st0) {
  return new Promise(resolve => {
    const m = modal(`<h3>Get the HotBoxTV player</h3><div id="ipbox"></div>`, 'narrow');
    const box = $('#ipbox', m); let done = false;
    const finish = ok => { if (done) return; done = true; m.remove(); resolve(ok); };
    const ask = (err) => {
      box.innerHTML = `${err ? `<p class="err" style="margin-top:0">${esc(err)}</p>` : ''}<p style="margin-top:0">Plays everything Stremio plays: <b>Dolby Digital, DTS and TrueHD surround sound</b>, 4K HEVC and HDR, MKV files and built-in subtitles.</p>
        <p class="muted">It's mpv, the free open-source player Stremio's desktop app uses, in HotBoxTV colours. One-time download, about 35 MB, from mpv's official Windows builds (checked against their published checksums).</p>
        <div class="row" style="margin-top:12px"><button class="btn pri" id="ipgo">Download the player</button><button class="btn" id="ipbasic">Use the basic player</button></div>`;
      $('#ipgo', box).onclick = go; $('#ipbasic', box).onclick = () => finish(false);
    };
    const go = async () => {
      try { await api('/api/player/install', { method: 'POST' }); } catch (e) { return ask(e.message); }
      for (;;) {
        if (done) return;
        let st; try { st = await api('/api/player/status'); } catch { st = null; }
        if (st && st.available) return finish(true);
        if (st && !st.downloading && st.error) return ask(st.error);
        box.innerHTML = `<p style="margin-top:0"><span class="spin"></span>Downloading the HotBoxTV player… <b>${st ? st.pct : 0}%</b></p><p class="muted">One time only.</p>`;
        await new Promise(r => setTimeout(r, 600));
      }
    };
    m.addEventListener('click', e => { if (e.target === m) finish(false); });
    if (st0 && st0.downloading) go(); else ask(st0 && st0.error);
  });
}

let nativeSession = null;
function openNativePlayer(ctx, stream) {
  if (nativeSession) nativeSession.close(false);
  $('#player')?.remove();
  const el = document.createElement('div'); el.id = 'player'; el.className = 'player native';
  const sub = ctx.season ? ` · S${ctx.season}E${ctx.episode}` : '', title = ctx.title + sub;
  const nextVid = ctx.vids && (() => { const sorted = ctx.vids.slice().sort((a, b) => ((a.season ?? 0) - (b.season ?? 0)) || ((a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0))); const i = sorted.findIndex(v => v.id === ctx.videoId); return sorted[i + 1]; })();
  el.innerHTML = `<div class="ptop"><button class="btn sm" id="pb">← Back</button><div class="t">${esc(title)}</div></div>
    <div class="nwait" id="nw"><span class="spin"></span> Starting the HotBoxTV player…<div class="muted" style="margin-top:10px;font-size:13px">Esc: back · F or double-click: fullscreen · Space: pause · ← →: skip 10 s · ↑ ↓: volume · S: subtitles · A: audio track${nextVid ? ' · N: next episode' : ''}</div></div>
    <div class="perr hide" id="pe"></div>`;
  document.body.append(el);
  const isLocalUrl = String(stream.url).startsWith('/'), url = isLocalUrl ? new URL(stream.url, location.href).href : stream.url;
  const cached = S.cacheOn && !isLocalUrl && !/\.m3u8(\?|$)/i.test(url);
  const src = isLocalUrl ? stream.url : cached ? '/api/media?t=' + enc(S.token) + '&url=' + enc(url) : url;
  const saved = prof().progress[ctx.videoId];
  const ps = PS(), v = { currentTime: 0, duration: 0, paused: false, ended: false };
  let gen = 0, timer = null, closed = false, lastSave = 0, sc = 'idle', dismissed = false, going = false, prefetched = null, upText = '', started = false;
  const session = { close }; nativeSession = session;
  const cmd = body => api('/api/player/cmd', { method: 'POST', body }).catch(() => { });
  const persist = (force) => {
    if (ctx.noProgress || !v.duration || v.currentTime < 5) return; const now = Date.now(); if (!force && now - lastSave < 15000) return; lastSave = now;
    const p = prof(); if (v.currentTime / v.duration > .95) delete p.progress[ctx.videoId];
    else { p.progress[ctx.videoId] = { id: ctx.id, type: ctx.type, name: ctx.title, poster: ctx.poster, t: Math.floor(v.currentTime), d: Math.floor(v.duration), ts: now, season: ctx.season, episode: ctx.episode }; const k = Object.keys(p.progress); if (k.length > 60) k.sort((a, b) => p.progress[a].ts - p.progress[b].ts).slice(0, k.length - 60).forEach(x => delete p.progress[x]); }
    savePart('progress');
  };
  const nextCtx = nextVid && { ...ctx, videoId: nextVid.id, season: nextVid.season, episode: nextVid.episode ?? nextVid.number, epTitle: nextVid.title || nextVid.name || '' };
  const nextLabel = nextVid ? (nextVid.season != null ? `S${nextVid.season}E${nextVid.episode ?? nextVid.number} ` : '') + (nextVid.title || nextVid.name || 'Next episode') : '';
  const warm = () => prefetched || (prefetched = pickNextStream(nextCtx, stream, ctx.srcUrl));
  const setUp = t => { if (t !== upText) { upText = t; cmd({ cmd: 'upnext', text: t }); } };
  async function goNext() {
    if (!nextVid || going) return; going = true; setUp(''); await cmd({ cmd: 'osd', text: 'Loading the next episode…' });
    const pick = await warm().catch(() => null);
    if (closed) return;
    if (pick) { close(false); openNativePlayer({ ...nextCtx, srcUrl: pick.a.url }, pick.s); }
    else { close(true); toast('No playable stream found for the next episode. Pick one manually.'); $$('.modal').forEach(m => m.remove()); openDetail(ctx.type + ':' + ctx.id); }
  }
  function fail(msg) {
    clearInterval(timer); setUp(''); cmd({ cmd: 'stop' }); // close mpv so this message isn't hidden behind its window
    const e = $('#pe', el); $('#nw', el).classList.add('hide'); e.classList.remove('hide');
    e.innerHTML = `<b class="err">This stream couldn't be played.</b><p class="muted">${esc(msg || '')}</p><div class="row"><button class="btn sm" id="pe2">Back to streams</button><button class="btn sm" id="pe3">Try the basic player</button></div>`;
    $('#pe2', el).onclick = () => close(true); $('#pe3', el).onclick = () => { close(true); openPlayer(ctx, stream, { basic: true }); };
  }
  function close(stop = true) {
    if (closed) return; closed = true; clearInterval(timer); persist(true);
    if (sc === 'start' || sc === 'pause') { sc = 'stop'; scrobble('stop', ctx, v); }
    if (stop) { setUp(''); cmd({ cmd: 'stop' }); }
    if (nativeSession === session) nativeSession = null;
    el.remove();
  }
  $('#pb', el).onclick = () => close(true);
  async function poll() {
    let st; try { st = await api('/api/player/state'); } catch { return; }
    if (closed) return;
    if (st.gen !== gen) { if (st.gen > gen) close(false); return; } // a newer video took over the player
    v.currentTime = st.t || 0; v.duration = st.d || 0; v.paused = !!st.paused; v.ended = !!st.eof;
    if (typeof st.volume === 'number') ls.set('htv.mpvvol', Math.round(st.volume));
    if (st.started && !started) { started = true; $('#nw', el).classList.add('hide'); if (saved && saved.t > 30 && !ctx.noProgress) cmd({ cmd: 'osd', text: 'Resumed at ' + Math.floor(saved.t / 60) + ' min' }); }
    if (started && !v.ended) { if (!v.paused && sc !== 'start') { sc = 'start'; scrobble('start', ctx, v); } else if (v.paused && sc === 'start') { sc = 'pause'; scrobble('pause', ctx, v); persist(true); } }
    persist(false);
    if (nextVid && v.duration && !v.ended) {
      const rem = v.duration - v.currentTime;
      if ((ps.autoNext || ps.nextNotice) && rem <= Math.max(ps.noticeSecs, 15) + 45) warm();
      const show = ps.nextNotice && !dismissed && rem > 0 && rem <= ps.noticeSecs;
      setUp(show ? nextLabel + '\t' + (ps.autoNext ? 'Starting in ' + Math.ceil(rem) + 's' : 'Press N to play it now') : '');
    }
    for (const e of st.events || []) {
      if (e === 'back') return close(true);
      if (e === 'next') return goNext();
      if (e === 'dismiss') { dismissed = true; setUp(''); }
      if (e === 'error') return fail(st.error);
      if (e === 'closed') { if (!closed) { close(false); } return; }
      if (e === 'ended') {
        persist(true); if (sc !== 'stop' && sc !== 'idle') { sc = 'stop'; scrobble('stop', ctx, v); }
        if (nextVid && ps.autoNext && !dismissed) return goNext();
        if (nextVid) { setUp(nextLabel + '\tPress N to play it now'); }
        else setTimeout(() => !closed && v.ended && close(true), 2500);
      }
    }
    if (!st.active && !closed) close(false);
  }
  (async () => {
    try {
      const r = await api('/api/player/play', { method: 'POST', body: { src, title, start: (!ctx.noProgress && saved && saved.t > 30 && (!saved.d || saved.t < saved.d * .95)) ? saved.t : 0, lang: (navigator.language || 'en').slice(0, 2), volume: ls.get('htv.mpvvol', 100), escExit: ps.escExit, hasNext: !!nextVid } });
      if (closed) return cmd({ cmd: 'stop' });
      gen = r.gen; timer = setInterval(poll, 500);
    } catch (e) { return fail(e.message); }
    // subtitles from the profile's subtitle addons (OpenSubtitles etc.); built-in ones are already there
    if (ctx.type && ctx.videoId && !ctx.noProgress) {
      const as = addons().filter(a => supports(a, 'subtitles', ctx.type, ctx.videoId));
      const lists = await Promise.all(as.map(a => proxied(baseOf(a) + '/subtitles/' + enc(ctx.type) + '/' + enc(ctx.videoId) + '.json').then(r => r.subtitles || [], () => [])));
      const subs = lists.flat().filter(s => /^https?:\/\//i.test(s.url || '')).map(s => ({ url: s.url, lang: s.lang || '' }));
      if (subs.length && !closed) cmd({ cmd: 'subs', subs: subs.slice(0, 40) });
    }
  })();
}

/* ---------- player ---------- */
let hls = null;
function openProviderPlayer(ctx, url, name, providerId) {
  $('#provider-player')?.remove();
  const el = document.createElement('div');
  el.id = 'provider-player';
  el.className = 'player provider-player';
  const sub = ctx.season ? ` · S${ctx.season}E${ctx.episode}` : '';
  const sorted = ctx.vids && ctx.vids.slice().sort((a,b)=>((a.season??0)-(b.season??0))||((a.episode??a.number??0)-(b.episode??b.number??0)));
  const nextVid = sorted && sorted[sorted.findIndex(v=>v.id===ctx.videoId)+1];
  const nextCtx = nextVid && { ...ctx, videoId: nextVid.id, season: nextVid.season, episode: nextVid.episode ?? nextVid.number, epTitle: nextVid.title || nextVid.name || '' };
  const nextUrl = nextVid && nativeUrl(providerId,nextCtx);
  const historyKey = `${providerId||name}:${ctx.type}:${ctx.id}:${ctx.videoId}`;
  const saved = prof().watchHistory?.[historyKey];
  el.innerHTML = `<div class="ptop provider-top"><button class="btn sm" id="provider-back">← Back</button><div class="t">${esc(ctx.title + sub)} · ${esc(name || 'Kushion Server')}</div>${nextVid ? '<button class="btn sm" id="provider-next"><span class="provider-next-icon" aria-hidden="true">▶</span> Next episode</button>' : ''}</div>
    <div class="provider-loading"><span class="spin"></span> Loading ${esc(name || 'provider')}…</div>
    <webview id="provider-webview" src="${esc(url)}" partition="persist:kushion-provider" allowpopups></webview>
    <div class="provider-controls" id="provider-controls">
      <span class="provider-time" id="provider-time">0:00 / 0:00</span>
      <input class="provider-seek" id="provider-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Seek">
      <button class="btn sm" id="provider-play">▶</button>
      <input class="provider-vol" id="provider-vol" type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume">
      <button class="btn sm" id="provider-full">⛶</button>
    </div>`;
  document.body.append(el);
  const view = $('#provider-webview', el), loading = $('.provider-loading', el);
  const seek=$('#provider-seek',el), vol=$('#provider-vol',el), play=$('#provider-play',el), time=$('#provider-time',el);
  let poll=0, lastState=null, going=false, lastSave=0, closed=false;
  const fmt=s=>{s=Math.max(0,Math.floor(s||0));const m=Math.floor(s/60),x=s%60;return m+':'+String(x).padStart(2,'0')};
  const guest=code=>view.executeJavaScript(code,true).catch(()=>null);
  const saveHistory=(state={},completed=false,force=false)=>{
    if(!prof()||!ctx.videoId)return;
    const now=Date.now(); if(!force&&!completed&&now-lastSave<5000)return; lastSave=now;
    const p=prof(); p.watchHistory=p.watchHistory||{};
    p.watchHistory[historyKey]={id:ctx.id,type:ctx.type,name:ctx.title,poster:ctx.poster||'',videoId:ctx.videoId,season:ctx.season,episode:ctx.episode,episodeTitle:ctx.epTitle||'',providerId:providerId||'',provider:name||'',pos:Math.floor(state.currentTime||0),dur:Math.floor(state.duration||0),ts:now,completed:!!completed};
    const keys=Object.keys(p.watchHistory); if(keys.length>120) keys.sort((a,b)=>(p.watchHistory[a].ts||0)-(p.watchHistory[b].ts||0)).slice(0,keys.length-120).forEach(k=>delete p.watchHistory[k]);
    savePart('watchHistory');
  };
  const syncGuest=()=>guest(`(()=>{const v=document.querySelector('video');if(!v)return null;v.controls=false;return {currentTime:v.currentTime||0,duration:Number.isFinite(v.duration)?v.duration:0,paused:v.paused,ended:v.ended,volume:v.muted?0:v.volume||0.0,muted:v.muted}})()`);
  const inject=()=>guest(`(()=>{const v=document.querySelector('video');if(!v)return false;v.controls=false;let s=document.getElementById('kushion-video-style');if(!s){s=document.createElement('style');s.id='kushion-video-style';s.textContent='video::-webkit-media-controls{display:none!important}video::-webkit-media-controls-enclosure{display:none!important}';document.head.appendChild(s)}return true})()`).then(ok=>{if(ok&&saved?.pos) guest(`(()=>{const v=document.querySelector('video');if(!v)return false;try{v.currentTime=${Math.max(0,saved.pos)}}catch{};return true})()`);});
  const setRange=(input,active=false)=>{if(!input)return;const max=+input.max||1,val=Math.max(0,Math.min(max,+input.value||0));input.style.setProperty('--pct',(val/max*100)+'%');input.classList.toggle('held',active)};
  const close=()=>{if(closed)return;closed=true;clearInterval(poll);el.remove();};
  const goNext=async()=>{if(!nextVid||going)return;going=true;saveHistory(lastState,true,true);toast('Loading the next episode…');close();openProviderPlayer(nextCtx,nextUrl,name,providerId)};
  $('#provider-back',el).onclick=close;
  $('#provider-next',el)?.addEventListener('click',goNext);
  $('#provider-play',el).onclick=()=>guest(`(()=>{const v=document.querySelector('video');if(!v)return false;return v.paused?v.play().then(()=>true): (v.pause(),true)})()`);
  seek.oninput=()=>{setRange(seek,true);guest(`(()=>{const v=document.querySelector('video');if(!v||!v.duration)return false;v.currentTime=(${+seek.value}/1000)*v.duration;return true})()`)};
  vol.oninput=()=>{setRange(vol,true);guest(`(()=>{const v=document.querySelector('video');if(!v)return false;v.muted=false;v.volume=${Math.max(0,Math.min(1,+vol.value))};return true})()`)};
  $('#provider-full',el).onclick=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else el.requestFullscreen?.().catch(()=>{})};
  view.addEventListener('did-start-loading',()=>loading.classList.remove('hide'));
  view.addEventListener('did-stop-loading',()=>{loading.classList.add('hide');inject();});
  view.addEventListener('did-finish-load',inject);
  view.addEventListener('did-fail-load',e=>{
    if(e.errorCode===-3)return;
    loading.classList.remove('hide');
    loading.innerHTML=`<b>Provider failed to load.</b><br><button class="btn sm" id="provider-retry">Retry</button>`;
    $('#provider-retry',loading).onclick=()=>view.reload();
  });
  poll=setInterval(async()=>{
    if(closed)return;
    const st=await syncGuest(); if(!st)return;
    lastState=st; time.textContent=`${fmt(st.currentTime)} / ${fmt(st.duration)}`;
    seek.value=st.duration?Math.round(st.currentTime/st.duration*1000):0; setRange(seek);
    vol.value=st.volume; setRange(vol);
    play.textContent=st.paused?'▶':'⏸';
    saveHistory(st,false,false);
    if(st.ended&&!going&&nextVid){saveHistory(st,true,true);if(PS().autoNext)goNext();}
  },700);
  const onKey=e=>{if(e.key==='Escape'){close();removeEventListener('keydown',onKey)}};
  addEventListener('keydown',onKey);
  el.addEventListener('remove',()=>removeEventListener('keydown',onKey),{once:true});
  if(saved?.pos) toast(`Resuming ${name} at ${fmt(saved.pos)}`);
}

function openPlayer(ctx, stream, opt = {}) {
  if (!opt.basic && SHELL === 'win') { nativeReady().then(ok => ok ? openNativePlayer(ctx, stream) : openPlayer(ctx, stream, { basic: true })); return; }
  $('#player')?.remove();
  const el = document.createElement('div'); el.id = 'player'; el.className = 'player';
  const sub = ctx.season ? ` · S${ctx.season}E${ctx.episode}` : '';
  const nextVid = ctx.vids && (() => { const sorted = ctx.vids.slice().sort((a, b) => ((a.season ?? 0) - (b.season ?? 0)) || ((a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0))); const i = sorted.findIndex(v => v.id === ctx.videoId); return sorted[i + 1]; })();
  el.innerHTML = `<div class="ptop"><button class="btn sm" id="pb">← Back</button><div class="t">${esc(ctx.title + sub)}</div>${nextVid ? '<button class="btn sm" id="pn">Next episode ⏭</button>' : ''}<span class="pvol hide" title="Sound (converted from Dolby/DTS)"><button class="btn sm" id="pvm">🔊</button><input type="range" id="pvr" min="0" max="1" step="0.05" aria-label="Volume"></span><button class="btn sm" id="pf" title="Fullscreen (F)">⛶ Fullscreen</button><button class="btn sm" id="pc" title="Copy the direct link to open in VLC">Copy link</button></div>
   <video id="pv" controls controlslist="nofullscreen" autoplay playsinline></video><div class="perr hide" id="pe"></div><div class="pnote hide" id="pnote"></div>${nextVid ? '<div class="unext hide" id="un"><div><b>Up next</b> · <span class="un"></span></div><div class="cd muted"></div><div class="row"><button class="btn sm pri" id="unp">Play now</button><button class="btn sm" id="und">Dismiss</button></div></div>' : ''}`;
  document.body.append(el); const v = $('#pv', el), top = $('.ptop', el);
  const saved = prof().progress[ctx.videoId]; let resumed = false;
  v.addEventListener('loadedmetadata', () => { if (!resumed && saved && saved.t > 30 && v.duration && saved.t < v.duration * .95) { v.currentTime = saved.t; toast('Resumed at ' + Math.floor(saved.t / 60) + ' min'); } resumed = true; });
  const isLocalUrl = String(stream.url).startsWith('/'), url = isLocalUrl ? new URL(stream.url, location.href).href : stream.url, isHls = /\.m3u8(\?|$)/i.test(url), cached = S.cacheOn && !isHls && !isLocalUrl, src = cached ? '/api/media?t=' + enc(S.token) + '&url=' + enc(url) : url; let fell = false;
  if (isHls && window.Hls && Hls.isSupported()) { hls = new Hls(); hls.loadSource(url); hls.attachMedia(v); } else v.src = src;
  const hold = { quiet: false, resume: false }; // set while the converted sound starts, so a short internal pause isn't a "pause"
  const sound = isHls ? null : soundFix(v, el, isLocalUrl ? stream.url : src, hold);
  v.addEventListener('error', () => { if (cached && !fell) { fell = true; v.src = url; sound && sound.setSrc(url); return; } const e = $('#pe', el); e.classList.remove('hide'); e.innerHTML = `<b class="err">This file can't play in the built-in player.</b><p class="muted">Usually the video uses a format the browser doesn't support (for example some MKV/HEVC/Dolby audio files). Go back and pick another stream, ideally one labelled <b>1080p / 720p</b> with <b>x264/H.264</b> or <b>MP4</b>, or copy the link into VLC.</p><button class="btn sm" id="pe2">Back to streams</button>`; $('#pe2', el).onclick = close; });
  let lastSave = 0;
  const persist = (force) => {
    if (ctx.noProgress || !v.duration || isNaN(v.duration) || v.currentTime < 5) return; const now = Date.now(); if (!force && now - lastSave < 15000) return; lastSave = now;
    const p = prof(); if (v.currentTime / v.duration > .95) delete p.progress[ctx.videoId];
    else { p.progress[ctx.videoId] = { id: ctx.id, type: ctx.type, name: ctx.title, poster: ctx.poster, t: Math.floor(v.currentTime), d: Math.floor(v.duration), ts: now, season: ctx.season, episode: ctx.episode }; const k = Object.keys(p.progress); if (k.length > 60) k.sort((a, b) => p.progress[a].ts - p.progress[b].ts).slice(0, k.length - 60).forEach(x => delete p.progress[x]); }
    savePart('progress');
  };
  const ps = PS(); let dismissed = false, going = false, prefetched = null; const un = $('#un', el);
  const nextCtx = nextVid && { ...ctx, videoId: nextVid.id, season: nextVid.season, episode: nextVid.episode ?? nextVid.number, epTitle: nextVid.title || nextVid.name || '' };
  if (un) { $('.un', un).textContent = (nextVid.season != null ? `S${nextVid.season}E${nextVid.episode ?? nextVid.number} ` : '') + (nextVid.title || nextVid.name || 'Next episode'); $('#unp', un).onclick = () => goNext(); $('#und', un).onclick = () => { dismissed = true; un.classList.add('hide'); }; }
  const warm = () => prefetched || (prefetched = pickNextStream(nextCtx, stream, ctx.srcUrl));
  const tick = () => {
    if (!nextVid || !v.duration || isNaN(v.duration)) return;
    const rem = v.duration - v.currentTime;
    if ((ps.autoNext || ps.nextNotice) && rem <= Math.max(ps.noticeSecs, 15) + 45) warm();
    const show = ps.nextNotice && !dismissed && rem > 0 && rem <= ps.noticeSecs;
    un.classList.toggle('hide', !show);
    if (show) $('.cd', un).textContent = ps.autoNext ? 'Starting in ' + Math.ceil(rem) + 's' : 'Up next';
  };
  async function goNext() {
    if (!nextVid || going) return; going = true; toast('Loading the next episode…');
    const pick = await warm().catch(() => null);
    if (pick) { close(); openPlayer({ ...nextCtx, srcUrl: pick.a.url }, pick.s); }
    else { toast('No playable stream found for the next episode. Pick one manually.'); close(); $$('.modal').forEach(m => m.remove()); openDetail(ctx.type + ':' + ctx.id); }
  }
  const onFs = () => { if (document.fullscreenElement) { if (!ps.escExit) { navigator.keyboard?.lock?.(['Escape']).catch(() => { }); toast('Esc is disabled here. Press F to leave fullscreen.'); } } else navigator.keyboard?.unlock?.(); };
  document.addEventListener('fullscreenchange', onFs);
  let sc = 'idle'; // Trakt scrobble state
  v.addEventListener('playing', () => { if (sc !== 'start') { sc = 'start'; scrobble('start', ctx, v); } });
  v.addEventListener('pause', () => { if (sc === 'start' && !v.ended && !hold.quiet) { sc = 'pause'; scrobble('pause', ctx, v); } });
  v.addEventListener('timeupdate', () => { persist(false); tick(); }); v.addEventListener('pause', () => persist(true));
  v.addEventListener('ended', () => { persist(true); if (sc !== 'stop' && sc !== 'idle') { sc = 'stop'; scrobble('stop', ctx, v); } if (nextVid) { if (ps.autoNext && !dismissed) goNext(); else if (ps.nextNotice) { un.classList.remove('hide'); $('.cd', un).textContent = 'Up next'; } } });
  function close() { sound && sound.close(); persist(true); if (sc !== 'stop' && sc !== 'idle') { sc = 'stop'; scrobble('stop', ctx, v); } document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', onFs); navigator.keyboard?.unlock?.(); if (hls) { hls.destroy(); hls = null; } v.pause(); v.removeAttribute('src'); v.load(); el.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); }
  $('#pb', el).onclick = close; $('#pn', el) && ($('#pn', el).onclick = goNext);
  const toggleFs = () => { document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.(); };
  $('#pf', el).onclick = toggleFs; v.addEventListener('dblclick', toggleFs);
  $('#pc', el).onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Link copied. Paste it into VLC → Open Network Stream.'), () => prompt('Copy this link:', url)); };
  let idle; const wake = () => { top.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => !v.paused && !top.matches(':hover') && top.classList.add('idle'), 3000); }; el.addEventListener('mousemove', wake); el.addEventListener('touchstart', wake); wake();
  function key(e) {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    if (e.key === 'Escape') { if (!document.fullscreenElement) close(); else if (!ps.escExit) e.preventDefault(); } else if (e.key === ' ') { e.preventDefault(); v.paused ? v.play() : v.pause(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); if (ps.arrowSeek) v.currentTime += e.key === 'ArrowRight' ? 10 : -10; }
    else if (e.key === 'f' || e.key === 'F') toggleFs(); else if (e.key === 'm' || e.key === 'M') v.muted = !v.muted;
  }
  document.addEventListener('keydown', key);
}

/* ---------- global events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-nav],[data-open],#meBtn,#setBtn'); if (!t) return;
  if (t.dataset.close) $$('.modal').forEach(m => m.remove());
  if (t.dataset.nav) return go(t.dataset.nav);
  if (t.dataset.open) return openDetail(t.dataset.open);
  if (t.id === 'meBtn') accountMenu();
  if (t.id === 'setBtn') settingsDialog();
});
document.addEventListener('submit', e => {
  if (e.target.id === 'sform') { e.preventDefault(); const q = $('#q').value.trim(); if (!q) return; S.q = q; S.view = 'search'; render(); }
});
function accountMenu() {
  const p = prof();
  const m = modal(`<h3>${esc(p.emoji)} ${esc(p.name)}</h3><p class="muted" style="margin-top:0">Signed in as <b>${esc(S.username || 'your account')}</b>. Your Real-Debrid link, addons, library and progress sync to every device you sign in on.</p>
   <div class="stack"><button class="btn" id="sw">Switch profile</button><button class="btn" id="np2">Add profile</button><button class="btn" id="rn">Rename this profile</button><button class="btn" id="pw">Change password</button>
   <button class="btn" id="st">Settings</button><button class="btn" id="tk">${TR() && TR().access ? 'Trakt: connected ✓' : 'Log in with Trakt (optional)'}</button><button class="btn" id="cl">Clear local data</button>
   <button class="btn dng" id="dp">Delete this profile</button><button class="btn" id="so2">Sign out</button></div>`, 'narrow');
  $('#sw', m).onclick = () => { m.close(); S.pid = null; ls.del('htv.pid'); pickerView(); };
  $('#np2', m).onclick = () => { m.close(); newProfileDialog(false); };
  $('#rn', m).onclick = async () => { const n = prompt('Profile name', p.name); if (n && n.trim()) { p.name = n.trim().slice(0, 24); pend.add('name'); await flush(); m.close(); render(); } };
  $('#pw', m).onclick = async () => { const o = prompt('Current password'); if (!o) return; const n = prompt('New password (6+ characters)'); if (!n) return; try { await api('/api/password', { method: 'POST', body: { old: o, password: n } }); toast('Password changed'); } catch (e) { toast(e.message); } };
  $('#dp', m).onclick = async () => { if (!confirm('Delete profile “' + p.name + '” and everything saved in it?')) return; try { await api('/api/profiles/' + p.id, { method: 'DELETE' }); S.profiles = S.profiles.filter(x => x !== p); S.pid = null; m.close(); pickerView(); } catch (e) { toast(e.message); } };
  $('#so2', m).onclick = () => { m.close(); signOut(); };
  $('#tk', m).onclick = () => { m.close(); traktDialog(); };
  $('#st', m).onclick = () => { m.close(); settingsDialog(); };
  $('#cl', m).onclick = clearLocal;
}
async function clearLocal() {
  if (!confirm('Clear all data this app stored in this browser (saved sign-in, cached lists, offline cache)?\n\nYou will be signed out on this device. Your account, profiles, addons, library and Trakt link stay safe on the server.')) return;
  try { await flush(); } catch { }
  try { localStorage.clear(); sessionStorage.clear(); } catch { }
  try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch { }
  try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { }
  try { if (indexedDB.databases) for (const d of await indexedDB.databases()) if (d.name) indexedDB.deleteDatabase(d.name); } catch { }
  cache.clear(); ITEMS.clear(); toast('Local data cleared'); setTimeout(() => location.reload(), 600);
}

/* ---------- boot ---------- */
(async function boot() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => { });
  try { const inf = await api('/api/info'); S.registration = inf.registration; S.traktApp = !!inf.trakt; S.cacheOn = !!inf.cache; } catch { }
  if (!S.token) return authView();
  try {
    const me = await api('/api/me'); setUser(me);
    if (S.pid && prof()) await choose(S.pid); else if (S.profiles.length === 1) await choose(S.profiles[0].id); else pickerView();
  } catch (e) { if (S.token) { app.innerHTML = `<div class="auth"><div class="authcard"><p class="err">Can't reach the server: ${esc(e.message)}</p><button class="btn pri" onclick="location.reload()">Retry</button></div></div>`; } }
})();
})();
