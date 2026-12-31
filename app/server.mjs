// Rosace server: Node's built-in HTTP and SQLite, no dependencies.
// Used as is by the desktop app (desktop/main.cjs) and by "npm start".
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { networkInterfaces, hostname } from 'node:os';
import { join } from 'node:path';
import { cardPages, commanderPage } from './edhrec.mjs';
import { lanAddresses } from './network.mjs';
import { cardCombos, findCombos } from './spellbook.mjs';

const HERE = import.meta.dirname;
const MAX_BODY = 30 * 1024 * 1024;
const COLUMNS = {
  locations: ['id', 'name', 'src', 'note', 'ord'],
  items: [
    'id',
    'loc',
    'sid',
    'mbid',
    'name',
    'setc',
    'setn',
    'num',
    'foil',
    'rarity',
    'qty',
    'price',
    'cur',
    'cond',
    'lang',
    'misprint',
    'altered',
    'signed',
    'proxy',
    'added',
    'lent',
    'lentat',
    'home',
  ],
  wishes: ['id', 'k', 'n', 'q', 'price', 'added'],
  decks: ['id', 'name', 'format', 'loc', 'note', 'cards', 'created'],
};
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://*.scryfall.io; connect-src 'self' https://api.scryfall.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const STATIC_FILES = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/colors.js': ['colors.js', 'text/javascript'],
  '/collection.js': ['collection.js', 'text/javascript'],
  '/decklist.js': ['decklist.js', 'text/javascript'],
  '/decks.js': ['decks.js', 'text/javascript'],
  '/glass.js': ['glass.js', 'text/javascript'],
  '/i18n.js': ['i18n.js', 'text/javascript'],
  '/importers.js': ['importers.js', 'text/javascript'],
  '/insight.js': ['insight.js', 'text/javascript'],
  '/lang/en.js': ['lang/en.js', 'text/javascript'],
  '/qr.js': ['qr.js', 'text/javascript'],
  '/search.js': ['search.js', 'text/javascript'],
  '/suggest.js': ['suggest.js', 'text/javascript'],
  '/store.js': ['store.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
};
const safeEqual = (a, b) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/* ---------- Database ---------- */
const refuse = (code, message) => Object.assign(new Error(message), { code });
const isText = v => typeof v === 'string' && v.trim() !== '',
  isCount = v => Number.isInteger(v) && v > 0;
/* What a row must hold for the rest of the app to rely on it. SQLite alone accepts 1.5 copies, or "abc". */
const VALID = {
  locations: r => isText(r.id) && isText(r.name),
  items: r => isText(r.id) && isText(r.loc) && isText(r.name) && isCount(r.qty),
  wishes: r => isText(r.id) && isText(r.k) && isText(r.n) && isCount(r.q),
  decks: r =>
    isText(r.id) &&
    isText(r.name) &&
    Array.isArray(r.cards) &&
    r.cards.every(c => isText(c?.k) && isText(c.n) && isCount(c.q) && ['cmd', 'main', 'side', 'maybe'].includes(c.z)),
};
function checkPatch(patch) {
  for (const [t, valid] of Object.entries(VALID)) {
    const { put = [], del = [] } = patch?.[t] ?? {};
    if (!Array.isArray(put) || !Array.isArray(del)) throw refuse(400, `Invalid ${t}`);
    const bad = put.find(r => !r || !valid(r));
    if (bad !== undefined) throw refuse(400, `Invalid ${t}: ${JSON.stringify(bad)?.slice(0, 200)}`);
  }
}
function openDatabase(dataDir) {
  const backupDir = join(dataDir, 'backups');
  mkdirSync(backupDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'collection.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, src TEXT, note TEXT, ord REAL
    );
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      loc TEXT NOT NULL REFERENCES locations(id) DEFERRABLE INITIALLY DEFERRED,
      sid TEXT, mbid TEXT, name TEXT NOT NULL, setc TEXT, setn TEXT, num TEXT,
      foil TEXT, rarity TEXT, qty INTEGER NOT NULL CHECK (qty > 0),
      price REAL, cur TEXT, cond TEXT, lang TEXT,
      misprint INTEGER, altered INTEGER, signed INTEGER, proxy INTEGER, added TEXT
    );
    CREATE INDEX IF NOT EXISTS items_loc ON items(loc);
    CREATE INDEX IF NOT EXISTS items_name ON items(name);
    CREATE TABLE IF NOT EXISTS decks (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, format TEXT, loc TEXT, note TEXT,
      cards TEXT NOT NULL, created TEXT
    );
    CREATE TABLE IF NOT EXISTS wishes (
      id TEXT PRIMARY KEY, k TEXT NOT NULL, n TEXT NOT NULL, q INTEGER NOT NULL CHECK (q > 0), price REAL, added TEXT
    );
    CREATE TABLE IF NOT EXISTS history (day TEXT PRIMARY KEY, worth REAL NOT NULL, copies INTEGER NOT NULL, prices TEXT);
    CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER);
    INSERT OR IGNORE INTO meta VALUES ('rev', 0);
    UPDATE decks SET format = 'casual' WHERE format = 'libre'; -- key used by early versions
  `);
  // Columns that databases created by earlier versions do not have
  const has = new Set(db.prepare('PRAGMA table_info(items)').all().map(c => c.name)); // prettier-ignore
  for (const c of ['lent', 'lentat', 'home']) if (!has.has(c)) db.exec(`ALTER TABLE items ADD COLUMN ${c} TEXT`);
  const PUT = {},
    DEL = {};
  for (const [t, c] of Object.entries(COLUMNS)) {
    PUT[t] = db.prepare(
      `INSERT INTO ${t} (${c}) VALUES (${c.map(() => '?')}) ON CONFLICT(id) DO UPDATE SET ${c.slice(1).map(k => `${k}=excluded.${k}`)}`,
    );
    DEL[t] = db.prepare(`DELETE FROM ${t} WHERE id = ?`);
  }
  const PUT_CARD = db.prepare('INSERT INTO cards VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');
  const REV = db.prepare("SELECT v FROM meta WHERE k = 'rev'"),
    INC = db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'rev'");
  const rev = () => REV.get().v;
  const sql = v => (v == null ? null : typeof v === 'boolean' ? +v : typeof v === 'object' ? JSON.stringify(v) : v);

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw e;
    }
  }
  // Copies the database before the first change of each day and keeps the last 14 copies.
  function dailyBackup() {
    const d = new Date(),
      z = n => String(n).padStart(2, '0');
    const f = join(backupDir, `collection-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.db`);
    if (existsSync(f) || !db.prepare('SELECT 1 FROM items LIMIT 1').get()) return;
    db.prepare('VACUUM INTO ?').run(f);
    readdirSync(backupDir)
      .filter(n => /^collection-.*\.db$/.test(n))
      .sort()
      .slice(0, -14)
      .forEach(n => unlinkSync(join(backupDir, n)));
  }
  return {
    rev,
    state: () => ({
      rev: rev(),
      locations: db.prepare('SELECT * FROM locations').all(),
      items: db.prepare('SELECT * FROM items').all(),
      decks: db
        .prepare('SELECT * FROM decks')
        .all()
        .map(d => ({ ...d, cards: JSON.parse(d.cards) })),
      wishes: db.prepare('SELECT * FROM wishes').all(),
    }),
    /* Value of the collection day by day, and the prices of about a month ago to compare them with those of today. */
    history(today) {
      const old = db
        .prepare(
          `SELECT day, prices FROM history WHERE prices IS NOT NULL AND day < ?1
           ORDER BY day > date(?1, '-30 days'), abs(julianday(day) - julianday(?1, '-30 days')) LIMIT 1`,
        )
        .get(today);
      return {
        days: db.prepare('SELECT day, worth, copies FROM history ORDER BY day').all(),
        past: old ? { day: old.day, prices: JSON.parse(old.prices) } : null,
      };
    },
    /* Prices are kept for 40 days: the curve does not need them. A day that is already known is only replaced by one
       that has prices, hence restoring a backup adds what is missing. */
    recordDays(days) {
      for (const d of days)
        if (!/^\d{4}-\d\d-\d\d$/.test(d?.day) || !Number.isFinite(d.worth) || !Number.isInteger(d.copies))
          throw refuse(400, 'Invalid history');
      transaction(() => {
        const add = db.prepare(
          `INSERT INTO history VALUES (?, ?, ?, ?) ON CONFLICT(day) DO UPDATE
           SET worth = excluded.worth, copies = excluded.copies, prices = excluded.prices
           WHERE excluded.prices IS NOT NULL`,
        );
        for (const d of days) add.run(d.day, d.worth, d.copies, d.prices ? JSON.stringify(d.prices) : null);
        db.exec(`UPDATE history SET prices = NULL
                 WHERE day < (SELECT date(max(day), '-40 days') FROM history)`);
      });
    },
    cards: () =>
      db
        .prepare('SELECT data FROM cards')
        .all()
        .map(r => JSON.parse(r.data)),
    saveCards: list => transaction(() => list.forEach(c => PUT_CARD.run(String(c.id), JSON.stringify(c)))),
    /* patch.base: revision the change was made from. An older one would overwrite what another device just did. */
    apply(patch) {
      checkPatch(patch);
      dailyBackup();
      return transaction(() => {
        if (patch.base != null && patch.base !== rev()) throw refuse(409, 'The collection has changed since');
        for (const t of Object.keys(COLUMNS))
          for (const r of patch[t]?.put ?? []) PUT[t].run(...COLUMNS[t].map(k => sql(r[k])));
        for (const t of ['items', 'decks', 'locations', 'wishes'])
          for (const id of patch[t]?.del ?? []) DEL[t].run(String(id));
        INC.run();
        return rev();
      });
    },
    close: () => db.close(),
  };
}

/* ---------- Server ---------- */
/**
 * @param dataDir     folder holding the database and its backups
 * @param ports       ports to try, in order
 * @param lan         also open local network access from the start
 * @param requireKey  require the access key even from this computer (desktop app)
 * @param updater     update module provided by the desktop app, null otherwise
 */
export async function startServer({
  dataDir,
  ports = [4321],
  lan = false,
  requireKey = false,
  updater = null,
  version = 'dev',
}) {
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataDir);
  const keyFile = join(dataDir, 'access-key.txt');
  if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(18).toString('base64url'), { mode: 0o600 });
  const key = readFileSync(keyFile, 'utf8').trim();
  const addresses = () => lanAddresses(networkInterfaces());
  const devices = new Set(); // Those that came with the key since the access was opened
  let port = 0,
    lanServer = null;
  const machineNames = () => {
    const name = hostname().toLowerCase();
    return [name, name.replace(/(\.local)?$/, '.local')];
  };
  const isKnownHost = host =>
    ['localhost', '127.0.0.1'].includes(host) || (lanServer && [...addresses(), ...machineNames()].includes(host));
  const lanLinks = () => (lanServer ? addresses().map(a => `http://${a}:${lanServer.address().port}/?key=${key}`) : []);

  function send(res, code, body, type = 'application/json') {
    res.writeHead(code, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': CSP,
    });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  }
  /* Answers with what another site says, or with an error if it cannot be reached. */
  const relay = (res, answer) =>
    answer.then(
      data => send(res, 200, data),
      e => send(res, 502, { error: e.message }),
    );
  async function readBody(req) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      if ((size += chunk.length) > MAX_BODY) throw Object.assign(new Error('Request body too large'), { code: 413 });
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const appInfo = local => ({
    version,
    desktop: !!updater,
    local,
    dataDir: local ? dataDir : null,
    update: local && updater ? updater.status() : null,
    network: local ? { active: !!lanServer, links: lanLinks(), devices: devices.size } : null,
  });

  async function handle(req, res) {
    try {
      const host = (req.headers.host || '').toLowerCase();
      if (!isKnownHost(host.replace(/:\d+$/, ''))) return send(res, 403, 'Unknown host', 'text/plain');
      const url = new URL(req.url, 'http://' + host),
        path = url.pathname;
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (!local || requireKey) {
        const given = url.searchParams.get('key');
        if (given && safeEqual(given, key)) {
          // Lax, not Strict: the link may be opened from a webmail or a scanner page. Writes check the origin anyway.
          res.writeHead(302, {
            Location: '/',
            'Set-Cookie': `key=${key}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
          });
          return res.end();
        }
        const cookie = /(?:^|;\s*)key=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '';
        if (!safeEqual(cookie, key))
          return send(res, 401, 'Access denied: open the full link, including its key.', 'text/plain');
        if (!local) devices.add(req.socket.remoteAddress);
      }
      if (req.method === 'GET') {
        if (STATIC_FILES[path])
          return send(res, 200, readFileSync(join(HERE, 'public', STATIC_FILES[path][0])), STATIC_FILES[path][1]);
        if (path === '/api/rev') return send(res, 200, { rev: db.rev() });
        if (path === '/api/state') return send(res, 200, db.state());
        if (path === '/api/cards') return send(res, 200, db.cards());
        if (path === '/api/history') return send(res, 200, db.history(url.searchParams.get('today') ?? ''));
        if (path === '/api/app') return send(res, 200, appInfo(local));
        if (path === '/api/combos') return relay(res, cardCombos(url.searchParams.get('card') ?? ''));
        if (path === '/api/edhrec') {
          const names = url.searchParams.getAll('card');
          return relay(res, names.length ? cardPages(names) : commanderPage(url.searchParams.getAll('commander')));
        }
      }
      if (req.method === 'POST') {
        if (req.headers.origin !== 'http://' + host || !/^application\/json/.test(req.headers['content-type'] || ''))
          return send(res, 403, { error: 'Origin not allowed' });
        const body = await readBody(req);
        if (path === '/api/patch') return send(res, 200, { rev: db.apply(body) });
        if (path === '/api/combos') return relay(res, findCombos(body));
        if (path === '/api/history') {
          db.recordDays(body);
          return send(res, 200, { ok: true });
        }
        if (path === '/api/cards') {
          db.saveCards(body);
          return send(res, 200, { ok: true });
        }
        // Anything that touches the app itself is only allowed from this computer.
        if (['/api/ready', '/api/update', '/api/network'].includes(path) && !local)
          return send(res, 403, { error: 'Only allowed from the host computer' });
        if (path === '/api/ready')
          return send(res, 200, { justUpdated: updater?.confirm() ?? false, ...appInfo(local) });
        if (path === '/api/update' && updater) {
          if (body.action === 'install') await updater.install();
          else await updater.check();
          return send(res, 200, appInfo(local));
        }
        if (path === '/api/network') {
          if (body.active) await openLan();
          else closeLan();
          return send(res, 200, appInfo(local));
        }
      }
      send(res, 404, { error: 'Not found' });
    } catch (e) {
      if (!res.headersSent) send(res, [409, 413].includes(e.code) ? e.code : 400, { error: e.message });
      else res.end();
    }
  }
  const listen = (address, candidates) =>
    new Promise((resolve, reject) => {
      const server = createServer(handle);
      let i = 0;
      server.on('error', e =>
        e.code === 'EADDRINUSE' && ++i < candidates.length ? server.listen(candidates[i], address) : reject(e),
      );
      server.on('listening', () => resolve(server));
      server.listen(candidates[0], address);
    });
  async function openLan() {
    lanServer ??= await listen(
      '0.0.0.0',
      Array.from({ length: 10 }, (_, i) => port + 100 + i),
    );
  }
  function closeLan() {
    lanServer?.close();
    lanServer?.closeAllConnections();
    lanServer = null;
    devices.clear();
  }

  let mainServer;
  try {
    mainServer = await listen('127.0.0.1', ports);
    port = mainServer.address().port;
    if (lan) await openLan();
  } catch (e) {
    mainServer?.close();
    db.close();
    throw e;
  }
  return {
    port,
    key,
    url: `http://127.0.0.1:${port}`,
    lanLinks,
    async close() {
      closeLan();
      await new Promise(done => {
        mainServer.close(done);
        mainServer.closeAllConnections();
      });
      db.close();
    },
  };
}
