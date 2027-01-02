'use strict';
// Optional household password, viewer profiles, watch progress and My List.
const crypto = require('crypto');
const { JsonDoc } = require('./store');

const auth = new JsonDoc('auth.json', { passwordHash: '', salt: '', sessions: {} });
const profiles = new JsonDoc('profiles.json', {
  list: [{ id: 'p1', name: 'Me', color: '#c44839', kids: false, pin: '' }]
});
const progress = new JsonDoc('progress.json', {});   // { profileId: { itemId: { pos, dur, at, done } } }
const lists = new JsonDoc('mylist.json', {});        // { profileId: [itemId, ...] }

const COLORS = ['#e50914', '#f5a623', '#2d9cdb', '#27ae60', '#9b51e0', '#eb5757', '#00b8a9', '#f2994a'];

// ---- password ------------------------------------------------------------------
function hasPassword() { return !!auth.data.passwordHash; }

function hashPw(pw, salt) {
  return crypto.scryptSync(String(pw), salt, 32).toString('hex');
}

function setPassword(pw) {
  if (!pw) {
    auth.data.passwordHash = ''; auth.data.salt = ''; auth.data.sessions = {};
  } else {
    const salt = crypto.randomBytes(16).toString('hex');
    auth.data.salt = salt;
    auth.data.passwordHash = hashPw(pw, salt);
    auth.data.sessions = {};
  }
  auth.flush();
}

function checkPassword(pw) {
  if (!hasPassword()) return true;
  const a = Buffer.from(hashPw(pw || '', auth.data.salt), 'hex');
  const b = Buffer.from(auth.data.passwordHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const SESSION_DAYS = 60;
function newSession(label) {
  const token = crypto.randomBytes(24).toString('hex');
  auth.data.sessions[token] = { at: Date.now(), label: String(label || '').slice(0, 80) };
  auth.save();
  return token;
}
function validSession(token) {
  if (!token) return false;
  const s = auth.data.sessions[token];
  if (!s) return false;
  if (Date.now() - s.at > SESSION_DAYS * 86400000) { delete auth.data.sessions[token]; auth.save(); return false; }
  return true;
}
function endSession(token) { if (auth.data.sessions[token]) { delete auth.data.sessions[token]; auth.save(); } }

// Simple lockout so the password can't be guessed quickly from the network.
const attempts = new Map();
function allowAttempt(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (a.until > Date.now()) return false;
  return true;
}
function recordFail(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  a.n++;
  if (a.n >= 5) { a.until = Date.now() + 60000 * Math.min(a.n - 4, 15); }
  attempts.set(ip, a);
}
function recordOk(ip) { attempts.delete(ip); }

// ---- profiles ----------------------------------------------------------------
function listProfiles() {
  return profiles.data.list.map(p => ({ id: p.id, name: p.name, color: p.color, kids: !!p.kids, hasPin: !!p.pin }));
}
function getProfile(id) { return profiles.data.list.find(p => p.id === id) || null; }

function getAddons(id) { const p = getProfile(id); return Array.isArray(p?.addons) ? p.addons : []; }
function setAddons(id, addons) { const p = getProfile(id); if (!p) throw new Error('Profile not found'); p.addons = Array.isArray(addons) ? addons : []; profiles.flush(); return p.addons; }


function saveProfile(p) {
  const list = profiles.data.list;
  const name = String(p.name || '').trim().slice(0, 24);
  if (!name) throw new Error('A profile needs a name');
  const pin = p.pin === undefined ? undefined : String(p.pin || '').replace(/\D/g, '').slice(0, 6);
  if (pin && pin.length < 4) throw new Error('A PIN needs 4 to 6 digits');
  let prof = p.id ? list.find(x => x.id === p.id) : null;
  if (!prof) {
    if (list.length >= 8) throw new Error('You can have up to 8 profiles');
    let n = crypto.randomBytes(8).toString('hex');
    prof = { id: 'p' + n, name, color: COLORS[list.length % COLORS.length], kids: false, pin: '' };
    list.push(prof);
  }
  prof.name = name;
  if (p.color && /^#[0-9a-f]{6}$/i.test(p.color)) prof.color = p.color;
  if (p.kids !== undefined) prof.kids = !!p.kids;
  if (pin !== undefined) prof.pin = pin;
  profiles.flush();
  return { id: prof.id, name: prof.name, color: prof.color, kids: prof.kids, hasPin: !!prof.pin };
}

function deleteProfile(id) {
  const list = profiles.data.list;
  if (list.length <= 1) throw new Error('Keep at least one profile');
  profiles.data.list = list.filter(p => p.id !== id);
  delete progress.data[id];
  delete lists.data[id];
  profiles.flush(); progress.save(); lists.save();
}

function checkPin(id, pin) {
  const p = getProfile(id);
  if (!p) return false;
  return !p.pin || String(pin || '') === p.pin;
}

// ---- progress ----------------------------------------------------------------
function getProgress(pid) { return progress.data[pid] || {}; }

function setProgress(pid, itemId, pos, dur, bookmark=false) {
  if (!getProfile(pid)) return null;
  const all = progress.data[pid] = progress.data[pid] || {};
  pos = Math.max(0, Number(pos) || 0);
  dur = Math.max(0, Number(dur) || 0);
  const done = !bookmark && dur > 0 && (pos / dur > 0.92 || dur - pos < 120 && pos / dur > 0.8);
  all[itemId] = { pos: done ? 0 : Math.round(pos), dur: Math.round(dur), at: Date.now(), done: done || !bookmark && !!(all[itemId] && all[itemId].done && pos < 60) };
  progress.save(1500);
  return all[itemId];
}
function markWatched(pid, itemId, watched) {
  const all = progress.data[pid] = progress.data[pid] || {};
  if (watched) all[itemId] = { pos: 0, dur: (all[itemId] && all[itemId].dur) || 0, at: Date.now(), done: true };
  else delete all[itemId];
  progress.save();
}
function hideFromContinue(pid, itemId) {
  const all = progress.data[pid] || {};
  if (all[itemId]) { all[itemId].hidden = true; progress.save(); }
}

// ---- my list -----------------------------------------------------------------
function getList(pid) { return lists.data[pid] || []; }
function toggleList(pid, itemId, on) {
  const l = lists.data[pid] = (lists.data[pid] || []).filter(x => x !== itemId);
  if (on) l.unshift(itemId);
  lists.save();
  return l;
}

function flushAll() { auth.flush(); profiles.flush(); progress.flush(); lists.flush(); }

module.exports = {
  hasPassword, setPassword, checkPassword, newSession, validSession, endSession, allowAttempt, recordFail, recordOk,
  listProfiles, getProfile, getAddons, setAddons, saveProfile, deleteProfile, checkPin,
  getProgress, setProgress, markWatched, hideFromContinue, getList, toggleList, flushAll
};
