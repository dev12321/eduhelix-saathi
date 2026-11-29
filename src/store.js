// Session store: in memory, mirrored to a JSON file so the parent screen survives
// restarts. Only the child's first name and lesson results are kept.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'sessions.json');
const sessions = new Map();
let saveTimer = null;

function load() {
  try {
    const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const s of list) sessions.set(s.id, s);
  } catch { /* first run, or unreadable file: start empty */ }
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const list = [...sessions.values()].slice(-500);
      fs.writeFileSync(FILE + '.tmp', JSON.stringify(list));
      fs.renameSync(FILE + '.tmp', FILE);
    } catch (err) {
      console.warn('[store] could not save:', err.message);
    }
  }, 300);
}

const get = (id) => sessions.get(id);
const put = (s) => { sessions.set(s.id, s); save(); };
const all = () => [...sessions.values()];
const remove = (id) => { sessions.delete(id); save(); };

load();
module.exports = { get, put, all, remove };
