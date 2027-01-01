'use strict';
// Optional posters, plots, genres and cast from TMDB, using the owner's own free API key.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR, ensureDir, JsonDoc } = require('./store');
const config = require('./config');

const API = process.env.KUSHION_TMDB_API || process.env.HOMEREEL_TMDB_API || 'https://api.themoviedb.org/3';
const IMG = process.env.KUSHION_TMDB_IMG || process.env.HOMEREEL_TMDB_IMG || 'https://image.tmdb.org/t/p';
const IMG_DIR = ensureDir(path.join(DATA_DIR, 'images'));

const cache = new JsonDoc('tmdb-cache.json', { search: {}, details: {}, seasons: {} }, config.get().cacheDir || DATA_DIR);

function hasKey() { return !!config.get().tmdbApiKey; }

async function tmdb(urlPath, params = {},key=config.get().tmdbApiKey) {
  const qs = new URLSearchParams(Object.assign({ language: config.get().tmdbLanguage || 'en-US' }, params));
  const headers = { accept: 'application/json' };
  // A long key (v4 "read access token") goes in a header; a short one (v3 key) in the address.
  if (key.length > 60) headers.authorization = 'Bearer ' + key; else qs.set('api_key', key);
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(API + urlPath + '?' + qs, { headers, signal: AbortSignal.timeout(20000) });
    if (res.status === 429) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); continue; }
    if (res.status === 401) throw new Error('TMDB rejected the API key');
    if (!res.ok) throw new Error('TMDB ' + res.status);
    return res.json();
  }
  throw new Error('TMDB is busy, try again later');
}

async function saveImage(tmdbPath, size) {
  if (!tmdbPath) return null;
  const name = size + '_' + crypto.createHash('sha1').update(tmdbPath).digest('hex').slice(0, 16) + path.extname(tmdbPath);
  const file = path.join(IMG_DIR, name);
  if (globalThis.kushionPicture) { globalThis.kushionPicture(size, tmdbPath); return name; } // phone and TV apps link the picture instead
  if (fs.existsSync(file)) return name;
  try {
    const res = await fetch(IMG + '/' + size + tmdbPath, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(file, buf);
    return name;
  } catch (e) { return null; }
}

function pickTrailer(videos) {
  const list = (videos && videos.results) || [];
  const t = list.find(v => v.site === 'YouTube' && v.type === 'Trailer' && v.official) || list.find(v => v.site === 'YouTube' && v.type === 'Trailer');
  return t ? t.key : null;
}

async function details(kind, id) {
  const ck = kind + ':' + id;
  const hit=cache.data.details[ck];
  if (hit && (kind!=='tv' || (hit.seasonsInfo||[]).every(s=>s.count!=null))) return hit;
  const d = await tmdb('/' + kind + '/' + id, { append_to_response: 'credits,videos,release_dates,content_ratings' });
  let cert = '';
  if (kind === 'movie') {
    const all = (d.release_dates && d.release_dates.results) || [];
    const pref = all.find(r => r.iso_3166_1 === (config.get().region||'NZ')) || all.find(r => r.iso_3166_1 === 'US');
    cert = pref ? ((pref.release_dates || []).find(x => x.certification) || {}).certification || '' : '';
  } else {
    const all = (d.content_ratings && d.content_ratings.results) || [];
    const pref = all.find(r => r.iso_3166_1 === (config.get().region||'NZ')) || all.find(r => r.iso_3166_1 === 'US');
    cert = pref ? pref.rating : '';
  }
  const meta = {
    tmdbId: d.id,
    kind,
    title: d.title || d.name,
    year: parseInt((d.release_date || d.first_air_date || '').slice(0, 4), 10) || null,
    overview: d.overview || '',
    tagline: d.tagline || '',
    genres: (d.genres || []).map(g => g.name),
    rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
    runtime: d.runtime || (d.episode_run_time && d.episode_run_time[0]) || null,
    certification: cert || '',
    cast: ((d.credits && d.credits.cast) || []).slice(0, 12).map(c => ({ name: c.name, character: c.character })),
    director: (((d.credits && d.credits.crew) || []).find(c => c.job === 'Director') || {}).name || '',
    trailer: pickTrailer(d.videos),
    poster: await saveImage(d.poster_path, 'w500'),
    backdrop: await saveImage(d.backdrop_path, 'w1280'),
    seasonsInfo: (d.seasons || []).map(s => ({ n: s.season_number, name: s.name, count: s.episode_count || 0 }))
  };
  cache.data.details[ck] = meta;
  cache.save();
  return meta;
}

async function externalIds(kind, id) {
  if (!hasKey()) return {};
  const d = await tmdb('/' + kind + '/' + id + '/external_ids');
  return d || {};
}

async function searchChoices(kind, query, year) {
  if (!hasKey()) return [];
  const params = { query, include_adult: 'false' };
  if (year) params[kind === 'movie' ? 'year' : 'first_air_date_year'] = String(year);
  const r = await tmdb('/search/' + kind, params);
  return (r.results || []).slice(0, 10).map(x => ({
    tmdbId: x.id, title: x.title || x.name,
    year: parseInt((x.release_date || x.first_air_date || '').slice(0, 4), 10) || null,
    overview: (x.overview || '').slice(0, 200),
    poster: x.poster_path ? IMG + '/w185' + x.poster_path : null
  }));
}

async function testKey(key) {
  await tmdb('/configuration',{},key);
  return true;
}

function clearCache(){cache.data={search:{},details:{},seasons:{}};cache.flush();}
module.exports = {tmdb,details,externalIds,hasKey,searchChoices,testKey,IMG_DIR,clearCache};
