'use strict';

const crypto = require('node:crypto');

const TORRENTIO = 'https://torrentio.strem.fun';

const TIO_PROVIDERS = ['yts','eztv','rarbg','1337x','ext','thepiratebay','kickasstorrents','torrentgalaxy','uindex','knaben','magnetdl','horriblesubs','nyaasi','animetosho','tokyotosho','anidex','nekobt','rutor','rutracker','comando','bludv','micoleaodublado','torrent9','ilcorsaronero','mejortorrent','wolfmax4k','cinecalidad','besttorrents'];

function normalizeUrl(raw) {
  let u = String(raw || '').trim().replace(/^stremio:\/\//i, 'https://');
  u = u.replace(/\/configure\/?$/i, '/manifest.json');
  if (!/^https?:\/\//i.test(u)) throw new Error('That is not an addon link.');
  if (!/\/manifest\.json(?:[?#].*)?$/i.test(u)) u = u.replace(/\/+$/, '') + '/manifest.json';
  const parsed = new URL(u);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Unsupported addon URL.');
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|::1)$/i.test(parsed.hostname)) throw new Error('Local addon URLs are not allowed.');
  return u;
}

function normalizeFetchUrl(raw) {
  const u = new URL(String(raw || '').trim());
  if (!['https:','http:'].includes(u.protocol)) throw new Error('Only HTTP(S) addon/catalog URLs are allowed.');
  if (/^(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|::1)$/i.test(u.hostname)) throw new Error('Local URLs are not allowed.');
  return u.toString();
}

async function fetchJson(url, timeout = 15000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Kushion/2 Stremio addon client' }, signal: ctl.signal });
    const text = await r.text();
    if (!r.ok) throw new Error('Addon server returned HTTP ' + r.status);
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('Addon returned invalid JSON.'); }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Addon server timed out.');
    throw e;
  } finally { clearTimeout(timer); }
}

function validateManifest(m) {
  if (!m || typeof m !== 'object' || !m.id || !m.name || !m.resources) throw new Error('That link is not a valid Stremio addon manifest.');
  return m;
}

function getAddons(profile) {
  return Array.isArray(profile?.addons) ? profile.addons : [];
}

async function install(profile, raw, replaceTorrentio = false) {
  const url = normalizeUrl(raw);
  const manifest = validateManifest(await fetchJson(url));
  let list = getAddons(profile).filter(a => a && a.url !== url && a.manifest?.id !== manifest.id);
  if (replaceTorrentio) list = list.filter(a => !/torrentio/i.test(a.url || ''));
  list.push({ url, manifest });
  profile.addons = list.slice(-100);
  return { url, manifest };
}

function remove(profile, url) {
  const target = normalizeUrl(url);
  const before = getAddons(profile).length;
  profile.addons = getAddons(profile).filter(a => a.url !== target);
  return before !== profile.addons.length;
}

function torrentioAddon(profile) {
  return getAddons(profile).find(a => /torrentio\.strem\.fun/i.test(a.url || '') || /torrentio/i.test(a.manifest?.name || '')) || null;
}

function torrentioConfig(addon) {
  const cfg = { provider: 'none', providers: [], exclude: ['scr','cam'], languages: [], sort: 'qualityseeders', limit: 0, minseeders: 0, sizelimit: '' };
  if (!addon?.url) return cfg;
  try {
    const u = new URL(addon.url);
    const seg = u.pathname.match(/^\/([^/]+)\/manifest\.json$/i)?.[1] || '';
    for (const part of seg.split('|')) {
      if (!part) continue;
      const i = part.indexOf('='), k = i < 0 ? part : part.slice(0, i), v = i < 0 ? '' : decodeURIComponent(part.slice(i + 1));
      if (k === 'providers') cfg.providers = v.split(',').filter(Boolean);
      else if (k === 'sort') cfg.sort = v;
      else if (k === 'limit') cfg.limit = Number(v) || 0;
      else if (k === 'minseeders') cfg.minseeders = Number(v) || 0;
      else if (k === 'language') cfg.languages = v.split(',').filter(Boolean);
      else if (k === 'qualityfilter') cfg.exclude = v.split(',').filter(Boolean);
      else if (k === 'size') cfg.sizelimit = v;
      else if (['realdebrid','premiumize','alldebrid','debridlink','easydebrid','offcloud','torbox','putio','highway'].includes(k)) cfg.provider = k;
    }
  } catch {}
  return cfg;
}

function isDebrid(cfg) { return !!cfg && cfg.provider && cfg.provider !== 'none'; }

function torrentioSegment(cfg) {
  const c = cfg || {};
  const parts = [];
  if (Array.isArray(c.providers) && c.providers.length && c.providers.length < TIO_PROVIDERS.length) parts.push('providers=' + c.providers.join(','));
  parts.push('sort=' + (c.sort || 'qualityseeders'));
  if (c.limit) parts.push('limit=' + Math.max(0, Math.min(50, Number(c.limit) || 0)));
  if (c.minseeders) parts.push('minseeders=' + Math.max(0, Math.min(1000, Number(c.minseeders) || 0)));
  if (Array.isArray(c.languages) && c.languages.length) parts.push('language=' + c.languages.join(','));
  if (Array.isArray(c.exclude) && c.exclude.length) parts.push('qualityfilter=' + c.exclude.join(','));
  if (c.sizelimit) parts.push('size=' + encodeURIComponent(String(c.sizelimit)));
  if (c.provider && c.provider !== 'none') {
    if (c.provider === 'putio' && c.clientid && c.token) parts.push('putio=' + encodeURIComponent(c.clientid + ':' + c.token));
    else if (c.key) parts.push(c.provider + '=' + encodeURIComponent(c.key));
  }
  return parts.join('|');
}

async function externalId(metadata, kind, id) {
  if (!metadata?.externalIds) return null;
  try {
    const r = await metadata.externalIds(kind === 'tv' ? 'tv' : 'movie', id);
    return r?.imdb_id || null;
  } catch { return null; }
}

async function streams(profile, metadata, kind, tmdbId, season, episode) {
  const addon = torrentioAddon(profile);
  if (!addon) return { streams: [], reason: 'TorrentIO is not installed.' };
  const cfg = torrentioConfig(addon);
  const imdb = await externalId(metadata, kind, tmdbId);
  if (!imdb) return { streams: [], reason: 'Kushion could not resolve this title to an IMDb ID. Add a TMDB API key in Settings, then try again.' };
  const id = kind === 'tv' || kind === 'series' ? imdb + ':' + Number(season || 1) + ':' + Number(episode || 1) : imdb;
  const type = kind === 'tv' || kind === 'series' ? 'series' : 'movie';
  const base = addon.url.replace(/\/manifest\.json(?:[?#].*)?$/i, '');
  const url = base + '/stream/' + type + '/' + encodeURIComponent(id) + '.json';
  const data = await fetchJson(url, 20000);
  return { streams: Array.isArray(data.streams) ? data.streams : [], reason: data.streams?.length ? null : 'TorrentIO returned no streams.' };
}

module.exports = { normalizeUrl, normalizeFetchUrl, fetchJson, validateManifest, getAddons, install, remove, torrentioAddon, torrentioConfig, isDebrid, torrentioSegment, streams, TIO_PROVIDERS };
