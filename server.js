// Saathi server: static files + a small JSON API. No npm dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const tutor = require('./src/tutor');
const store = require('./src/store');
const llm = require('./src/llm');
const tts = require('./src/tts');
const report = require('./src/report');
const { TOPICS } = require('./src/knowledge');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const LANGS = ['hi', 'mr', 'ta', 'bn', 'en'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': isBuf ? 'application/octet-stream' : typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  if (rel === '/parent') rel = '/parent.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(data);
  });
}

const routes = {
  'GET /healthz': async () => ({ ok: true }),

  'GET /api/status': async () => ({
    ai: llm.available() ? 'ready' : 'key-not-set',
    voice: tts.available() ? 'elevenlabs' : 'browser',
    topics: TOPICS.map((t) => ({ id: t.id, title: t.title, titleHi: t.titleHi, emoji: t.emoji, subject: t.subject })),
    languages: LANGS,
  }),

  'POST /api/turn': async (body) => {
    let s = body.sessionId && store.get(body.sessionId);
    if (!s) s = tutor.newSession({ id: crypto.randomUUID(), lang: LANGS.includes(body.lang) ? body.lang : 'hi' });
    if (body.lang && LANGS.includes(body.lang)) s.lang = body.lang;
    const input = {
      text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
      confidence: typeof body.confidence === 'number' ? body.confidence : undefined,
      card: typeof body.card === 'string' ? body.card.slice(0, 64) : null,
      action: typeof body.action === 'string' ? body.action : null,
    };
    const out = await tutor.turn(s, input, { llm });
    store.put(s);
    return { sessionId: s.id, ...out };
  },

  'GET /api/report': async (_body, url) => {
    const name = url.searchParams.get('name');
    const sessions = store.all();
    return name ? report.childReport(sessions, name) : { children: report.overview(sessions) };
  },

  'POST /api/tts': async (body) => {
    if (!tts.available()) return { status: 503, body: { error: 'key-not-set', message: 'ElevenLabs key not set. Using the browser voice.' } };
    const audio = await tts.synthesize(String(body.text || ''), body.mood);
    if (!audio) return { status: 502, body: { error: 'tts-failed' } };
    return { status: 200, raw: audio, headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=3600' } };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) {
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url.pathname);
    return send(res, 404, { error: 'not-found' });
  }
  try {
    const body = req.method === 'POST' ? await readJson(req) : {};
    const result = await handler(body, url);
    if (result && result.raw) return send(res, result.status, result.raw, result.headers);
    if (result && result.status) return send(res, result.status, result.body);
    send(res, 200, result);
  } catch (err) {
    console.error('[server]', err);
    send(res, err.status || 500, { error: err.status ? err.message : 'Server error' });
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Saathi is running on http://localhost:${PORT}`);
    console.log(`  AI tutor:  ${llm.available() ? 'Claude ready' : 'key not set (offline lessons only)'}`);
    console.log(`  Voice:     ${tts.available() ? 'ElevenLabs eleven_v4' : 'browser speech voice'}`);
  });
}

module.exports = server;
