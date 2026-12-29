// Rezepte-Server: liefert die App aus und speichert die Daten in einer SQLite-Datei.
// Kommt ohne zusätzliche Pakete aus, braucht nur Node.js ab Version 22.13.
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';

const DATA = resolve(process.env.DATA_DIR ?? './daten');
const APP = resolve(process.env.APP_DIR ?? './app');
const PORT = Number(process.env.PORT ?? 8080);
const DAY = 86_400_000;
const SESSION_DAYS = 180;
const MAX_BODY = 12_000_000;
const PAGE_BYTES = 4_000_000;
const hash = promisify(scrypt);

mkdirSync(DATA, { recursive: true });
const db = new DatabaseSync(join(DATA, 'rezepte.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS account (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, value TEXT, updated INTEGER NOT NULL, seq INTEGER NOT NULL UNIQUE);
`);
db.prepare('INSERT OR IGNORE INTO meta VALUES (?, ?)').run('server', randomUUID());
const SERVER_ID = db.prepare('SELECT value FROM meta WHERE key = ?').get('server').value;
const sql = {
  account: db.prepare('SELECT * FROM account WHERE id = 1'),
  addAccount: db.prepare('INSERT INTO account VALUES (1, ?, ?, ?)'),
  setPassword: db.prepare('UPDATE account SET salt = ?, hash = ? WHERE id = 1'),
  session: db.prepare('SELECT expires FROM sessions WHERE token = ?'),
  addSession: db.prepare('INSERT INTO sessions VALUES (?, ?)'),
  renew: db.prepare('UPDATE sessions SET expires = ? WHERE token = ?'),
  dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  dropOthers: db.prepare('DELETE FROM sessions WHERE token <> ?'),
  dropExpired: db.prepare('DELETE FROM sessions WHERE expires < ?'),
  entry: db.prepare('SELECT * FROM entries WHERE key = ?'),
  put: db.prepare('INSERT INTO entries VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated, seq = excluded.seq'),
  maxSeq: db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM entries'),
  since: db.prepare('SELECT * FROM entries WHERE seq > ? ORDER BY seq'),
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- Konto ----------
const sha = (t) => createHash('sha256').update(t).digest('hex');
const makeHash = async (password, salt) => hash(password.normalize('NFC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });

const failures = new Map();
function clientIp(req) {
  // Hinter dem Reverse Proxy der Synology steht die echte Adresse am Ende von X-Forwarded-For.
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim();
  return forwarded || req.socket.remoteAddress || '';
}
function checkThrottle(ip) {
  const f = failures.get(ip);
  if (f && f.until < Date.now()) failures.delete(ip);
  else if (f && f.count >= 10) throw new HttpError(429, 'Zu viele Versuche. Bitte in 15 Minuten noch einmal.');
}
function noteFailure(ip) {
  if (failures.size > 10_000) failures.clear();
  failures.set(ip, { count: (failures.get(ip)?.count ?? 0) + 1, until: Date.now() + 15 * 60_000 });
}
function readCredentials(body, checkLength) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!name || name.length > 60) throw new HttpError(400, 'Bitte einen Namen eingeben.');
  if (password.length > 200) throw new HttpError(400, 'Das Passwort ist zu lang.');
  if (checkLength && password.length < 10) throw new HttpError(400, 'Das Passwort braucht mindestens 10 Zeichen.');
  return { name, password };
}
const isHttps = (req) => String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
const cookie = (req, token, age) => `rezepte=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${isHttps(req) ? '; Secure' : ''}`;
function startSession(req, res) {
  const token = randomBytes(32).toString('base64url');
  sql.addSession.run(sha(token), Date.now() + SESSION_DAYS * DAY);
  res.setHeader('Set-Cookie', cookie(req, token, SESSION_DAYS * 86_400));
}
const tokenOf = (req) => /(?:^|;\s*)rezepte=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
function requireSession(req, res) {
  const token = tokenOf(req);
  const s = token && sql.session.get(sha(token));
  if (!s || s.expires < Date.now()) throw new HttpError(401, 'Bitte melde dich an.');
  if (s.expires < Date.now() + (SESSION_DAYS - 7) * DAY) {
    sql.renew.run(Date.now() + SESSION_DAYS * DAY, sha(token));
    res.setHeader('Set-Cookie', cookie(req, token, SESSION_DAYS * 86_400));
  }
  return token;
}

// ---------- Abgleich ----------
// Jeder Eintrag (ein Rezept, ein Häkchen, …) hat einen Zeitstempel, der neuere gewinnt. Gelöschtes bleibt als null stehen.
function sync(body) {
  const changes = Array.isArray(body.changes) ? body.changes : [];
  let since = Number.isSafeInteger(body.since) && body.since >= 0 ? body.since : 0;
  const now = Date.now();
  const known = new Set();
  const answer = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    let seq = sql.maxSeq.get().n;
    for (const c of changes) {
      if (!c || typeof c.key !== 'string' || !/^[a-z]+:/.test(c.key) || c.key.length > 400 || !Number.isFinite(c.updated)) throw new HttpError(400, 'Ungültiger Eintrag.');
      const value = c.value === null || c.value === undefined ? null : JSON.stringify(c.value);
      const updated = Math.min(Math.round(c.updated), now);
      const old = sql.entry.get(c.key);
      if (old && (old.updated > updated || (old.updated === updated && old.value !== value))) { answer.push(old); known.add(c.key); continue; }
      if (!old || old.value !== value || old.updated !== updated) sql.put.run(c.key, value, updated, ++seq);
      if (updated === Math.round(c.updated)) known.add(c.key);
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  let size = 0, more = false;
  for (const row of sql.since.iterate(since)) {
    if (size > PAGE_BYTES) { more = true; break; }
    since = row.seq;
    if (known.has(row.key)) continue;
    answer.push(row);
    size += row.value?.length ?? 0;
  }
  return { server: SERVER_ID, since, more, entries: answer.map((r) => ({ key: r.key, updated: r.updated, value: r.value === null ? null : JSON.parse(r.value) })) };
}

// ---------- Schnittstelle ----------
async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Nur JSON.');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Zu viele Daten auf einmal.');
    chunks.push(c);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (body && typeof body === 'object') return body;
  } catch { /* unten */ }
  throw new HttpError(400, 'Ungültige Anfrage.');
}

const routes = {
  'GET /api/status': (req) => {
    const token = tokenOf(req);
    const s = token && sql.session.get(sha(token));
    const account = sql.account.get();
    return { app: 'rezepte', setup: !account, name: s && s.expires > Date.now() ? account?.name ?? null : null };
  },
  // Das erste Konto legt man selbst an, danach ist die Registrierung zu.
  'POST /api/setup': async (req, res) => {
    if (sql.account.get()) throw new HttpError(409, 'Es gibt schon ein Konto. Bitte melde dich an.');
    const { name, password } = readCredentials(await readBody(req), true);
    const salt = randomBytes(16);
    const h = await makeHash(password, salt);
    try { sql.addAccount.run(name, salt, h); } catch { throw new HttpError(409, 'Es gibt schon ein Konto. Bitte melde dich an.'); }
    startSession(req, res);
    return { name };
  },
  'POST /api/login': async (req, res) => {
    const ip = clientIp(req);
    checkThrottle(ip);
    const { name, password } = readCredentials(await readBody(req), false);
    noteFailure(ip); // zählt sofort, damit parallele Versuche die Bremse nicht umgehen
    const a = sql.account.get();
    const h = await makeHash(password, a?.salt ?? Buffer.alloc(16));
    if (!a || !timingSafeEqual(h, Buffer.from(a.hash)) || a.name.toLowerCase() !== name.toLowerCase()) throw new HttpError(403, 'Name oder Passwort stimmt nicht.');
    failures.delete(ip);
    startSession(req, res);
    return { name: a.name };
  },
  'POST /api/logout': (req, res) => {
    const token = tokenOf(req);
    if (token) sql.dropSession.run(sha(token));
    res.setHeader('Set-Cookie', cookie(req, '', 0));
    return {};
  },
  'POST /api/password': async (req, res) => {
    const token = requireSession(req, res);
    const ip = clientIp(req);
    checkThrottle(ip);
    const body = await readBody(req);
    const a = sql.account.get();
    const { password } = readCredentials({ name: a.name, password: body.password }, true);
    noteFailure(ip);
    if (!timingSafeEqual(await makeHash(String(body.current ?? '').slice(0, 200), a.salt), Buffer.from(a.hash))) throw new HttpError(403, 'Das bisherige Passwort stimmt nicht.');
    failures.delete(ip);
    const salt = randomBytes(16);
    sql.setPassword.run(salt, await makeHash(password, salt));
    sql.dropOthers.run(sha(token)); // andere Geräte müssen sich neu anmelden
    return {};
  },
  'POST /api/sync': async (req, res) => { requireSession(req, res); return sync(await readBody(req)); },
};

// ---------- App ausliefern ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.gz': 'application/gzip',
};
const files = new Map();
function serveFile(req, res, pathname) {
  const path = resolve(APP, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!path.startsWith(APP + sep) || !existsSync(path) || !statSync(path).isFile()) throw new HttpError(404, 'Nicht gefunden.');
  const { mtimeMs } = statSync(path);
  let f = files.get(path);
  if (f?.mtimeMs !== mtimeMs) {
    const raw = readFileSync(path);
    const zip = /\.(html|js|css|svg|webmanifest)$/.test(path) ? gzipSync(raw) : null;
    files.set(path, (f = { mtimeMs, raw, zip, etag: `"${createHash('sha256').update(raw).digest('base64url').slice(0, 22)}"` }));
  }
  res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('ETag', f.etag);
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304).end(); return; }
  const zipped = f.zip && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  if (zipped) res.setHeader('Content-Encoding', 'gzip');
  const body = zipped ? f.zip : f.raw;
  res.setHeader('Content-Length', body.length);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname.startsWith('/api/')) {
      const route = routes[`${req.method} ${pathname}`];
      if (!route) throw new HttpError(404, 'Nicht gefunden.');
      const body = JSON.stringify(await route(req, res));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);
    } else if (req.method === 'GET' || req.method === 'HEAD') serveFile(req, res, decodeURIComponent(pathname));
    else throw new HttpError(405, 'Nicht erlaubt.');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e instanceof URIError ? 400 : 500;
    if (status === 500) console.error(e);
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(status === 413 ? { Connection: 'close' } : {}) })
      .end(JSON.stringify({ error: status === 500 ? 'Auf dem Server ist etwas schiefgegangen.' : e.message }));
  }
});

// ---------- Tägliche Sicherung, sieben Tage im Kreis ----------
function backup() {
  try {
    sql.dropExpired.run(Date.now());
    const dir = join(DATA, 'sicherung');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `rezepte-${['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'][new Date().getDay()]}.db`);
    if (existsSync(file) && Date.now() - statSync(file).mtimeMs < DAY / 2) return;
    rmSync(file, { force: true });
    db.prepare('VACUUM INTO ?').run(file);
  } catch (e) { console.error('Sicherung fehlgeschlagen:', e); }
}
backup();
setInterval(backup, DAY / 4).unref();

server.listen(PORT, () => console.log(`Rezepte läuft auf Port ${server.address().port}. Daten: ${DATA}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections(); });
