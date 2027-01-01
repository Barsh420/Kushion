'use strict';
// Tiny JSON file store with atomic writes and debounced saving.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.KUSHION_DATA || process.env.HOMEREEL_DATA || path.join(ROOT, 'data');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
ensureDir(DATA_DIR);

function readJSON(file, fallback) {
  try {
    const txt = fs.readFileSync(file, 'utf8');
    return JSON.parse(txt.replace(/^\uFEFF/, ''));
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('[store] could not read', path.basename(file) + ':', e.message);
    return fallback;
  }
}

function writeJSON(file, data) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // Windows can refuse a rename while another process (antivirus) holds the file.
    fs.copyFileSync(tmp, file);
    fs.unlinkSync(tmp);
  }
}

// A JSON document kept in memory and saved shortly after each change.
class JsonDoc {
  constructor(name, fallback, baseDir = DATA_DIR) {
    this.file = path.join(baseDir, name);
    this.data = readJSON(this.file, fallback);
    this._timer = null;
  }
  save(delay = 400) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), delay);
  }
  flush() {
    clearTimeout(this._timer);
    this._timer = null;
    try { writeJSON(this.file, this.data); } catch (e) { console.error('[store] save failed', this.file, e.message); }
  }
}

module.exports = { ROOT, DATA_DIR, ensureDir, readJSON, writeJSON, JsonDoc };
