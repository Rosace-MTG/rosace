// Serveur de Collection Magic : HTTP + SQLite intégrés à Node, sans dépendance.
// Utilisé tel quel par l'application de bureau (bureau/principal.cjs) et par « npm start ».
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { networkInterfaces, hostname } from 'node:os';
import { join } from 'node:path';

const ICI = import.meta.dirname;
const LIMITE = 30 * 1024 * 1024;
const COLS = {
  locations: ['id', 'name', 'src', 'note', 'ord'],
  items: ['id', 'loc', 'sid', 'mbid', 'name', 'setc', 'setn', 'num', 'foil', 'rarity', 'qty', 'price', 'cur', 'cond', 'lang', 'misprint', 'altered', 'signed', 'proxy', 'added'],
  decks: ['id', 'name', 'format', 'loc', 'note', 'cards', 'created'],
};
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://*.scryfall.io; connect-src 'self' https://api.scryfall.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const FICHIERS = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const egal = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/* ---------- Base de données ---------- */
function ouvrirBase(donnees) {
  const dossier = join(donnees, 'sauvegardes'); mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(join(donnees, 'collection.db'));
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
    CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER);
    INSERT OR IGNORE INTO meta VALUES ('rev', 0);
  `);
  const PUT = {}, DEL = {};
  for (const [t, c] of Object.entries(COLS)) {
    PUT[t] = db.prepare(`INSERT INTO ${t} (${c}) VALUES (${c.map(() => '?')}) ON CONFLICT(id) DO UPDATE SET ${c.slice(1).map(k => `${k}=excluded.${k}`)}`);
    DEL[t] = db.prepare(`DELETE FROM ${t} WHERE id = ?`);
  }
  const PUT_CARD = db.prepare('INSERT INTO cards VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');
  const REV = db.prepare("SELECT v FROM meta WHERE k = 'rev'"), INC = db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'rev'");
  const rev = () => REV.get().v;
  const sql = v => v == null ? null : typeof v === 'boolean' ? +v : typeof v === 'object' ? JSON.stringify(v) : v;

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { try { db.exec('ROLLBACK'); } catch { } throw e; }
  }
  // Avant la première modification de chaque journée, une copie de la base ; les 14 dernières sont gardées.
  function copieDuJour() {
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const f = join(dossier, `collection-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.db`);
    if (existsSync(f) || !db.prepare('SELECT 1 FROM items LIMIT 1').get()) return;
    db.prepare('VACUUM INTO ?').run(f);
    readdirSync(dossier).filter(n => /^collection-.*\.db$/.test(n)).sort().slice(0, -14).forEach(n => unlinkSync(join(dossier, n)));
  }
  return {
    rev,
    etat: () => ({
      rev: rev(),
      locations: db.prepare('SELECT * FROM locations').all(),
      items: db.prepare('SELECT * FROM items').all(),
      decks: db.prepare('SELECT * FROM decks').all().map(d => ({ ...d, cards: JSON.parse(d.cards) })),
    }),
    cartes: () => db.prepare('SELECT data FROM cards').all().map(r => JSON.parse(r.data)),
    garderCartes: l => transaction(() => l.forEach(c => PUT_CARD.run(String(c.id), JSON.stringify(c)))),
    appliquer(patch) {
      copieDuJour();
      return transaction(() => {
        for (const t of Object.keys(COLS)) for (const r of patch[t]?.put ?? []) PUT[t].run(...COLS[t].map(k => sql(r[k])));
        for (const t of ['items', 'decks', 'locations']) for (const id of patch[t]?.del ?? []) DEL[t].run(String(id));
        INC.run();
        return rev();
      });
    },
    fermer: () => db.close(),
  };
}

/* ---------- Serveur ---------- */
/**
 * @param donnees        dossier de la base et des sauvegardes
 * @param ports          ports à essayer, dans l'ordre
 * @param reseau         ouvre aussi l'accès wifi dès le départ
 * @param cleObligatoire exige la clé même depuis cet ordinateur (application de bureau)
 * @param maj            module de mise à jour fourni par l'application de bureau, sinon null
 */
export async function demarrer({ donnees, ports = [4321], reseau = false, cleObligatoire = false, maj = null, version = 'dev' }) {
  mkdirSync(donnees, { recursive: true });
  const base = ouvrirBase(donnees);
  const fCle = join(donnees, 'cle.txt');
  if (!existsSync(fCle)) writeFileSync(fCle, randomBytes(18).toString('base64url'), { mode: 0o600 });
  const cle = readFileSync(fCle, 'utf8').trim();
  const adresses = () => Object.values(networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address);
  let port = 0, wifi = null;
  const hoteConnu = h => ['localhost', '127.0.0.1'].includes(h) || (wifi && (adresses().includes(h) || [hostname().toLowerCase(), hostname().toLowerCase().replace(/(\.local)?$/, '.local')].includes(h)));
  const liens = () => wifi ? adresses().map(a => `http://${a}:${wifi.address().port}/?cle=${cle}`) : [];

  function envoyer(res, code, corps, type = 'application/json') {
    res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': CSP });
    res.end(type === 'application/json' ? JSON.stringify(corps) : corps);
  }
  async function lire(req) {
    let n = 0; const p = [];
    for await (const c of req) { if ((n += c.length) > LIMITE) throw Object.assign(new Error('Envoi trop volumineux'), { code: 413 }); p.push(c); }
    return JSON.parse(Buffer.concat(p).toString('utf8'));
  }
  const infos = local => ({ version, bureau: !!maj, local, donnees: local ? donnees : null, maj: local && maj ? maj.etat() : null, reseau: local ? { actif: !!wifi, liens: liens() } : null });

  async function traiter(req, res) {
    try {
      const hote = (req.headers.host || '').toLowerCase();
      if (!hoteConnu(hote.replace(/:\d+$/, ''))) return envoyer(res, 403, 'Hôte refusé', 'text/plain');
      const url = new URL(req.url, 'http://' + hote), p = url.pathname;
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (!local || cleObligatoire) {
        const q = url.searchParams.get('cle');
        if (q && egal(q, cle)) { res.writeHead(302, { Location: '/', 'Set-Cookie': `cle=${cle}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` }); return res.end(); }
        const c = /(?:^|;\s*)cle=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '';
        if (!egal(c, cle)) return envoyer(res, 401, 'Accès refusé : ouvre le lien complet, avec sa clé.', 'text/plain');
      }
      if (req.method === 'GET') {
        if (FICHIERS[p]) return envoyer(res, 200, readFileSync(join(ICI, 'public', FICHIERS[p][0])), FICHIERS[p][1]);
        if (p === '/api/rev') return envoyer(res, 200, { rev: base.rev() });
        if (p === '/api/etat') return envoyer(res, 200, base.etat());
        if (p === '/api/cartes') return envoyer(res, 200, base.cartes());
        if (p === '/api/app') return envoyer(res, 200, infos(local));
      }
      if (req.method === 'POST') {
        if (req.headers.origin !== 'http://' + hote || !/^application\/json/.test(req.headers['content-type'] || '')) return envoyer(res, 403, { erreur: 'Origine refusée' });
        const corps = await lire(req);
        if (p === '/api/patch') return envoyer(res, 200, { rev: base.appliquer(corps) });
        if (p === '/api/cartes') { base.garderCartes(corps); return envoyer(res, 200, { ok: true }); }
        // Ce qui touche au logiciel lui-même n'est permis que depuis cet ordinateur.
        if (['/api/pret', '/api/maj', '/api/reseau'].includes(p) && !local) return envoyer(res, 403, { erreur: 'Possible seulement depuis l’ordinateur' });
        if (p === '/api/pret') return envoyer(res, 200, { nouvelle: maj?.pret() ?? false, ...infos(local) });
        if (p === '/api/maj' && maj) { if (corps.action === 'installer') await maj.installer(); else await maj.chercher(); return envoyer(res, 200, infos(local)); }
        if (p === '/api/reseau') { if (corps.actif) await ouvrirWifi(); else fermerWifi(); return envoyer(res, 200, infos(local)); }
      }
      envoyer(res, 404, { erreur: 'Introuvable' });
    } catch (e) {
      if (!res.headersSent) envoyer(res, e.code === 413 ? 413 : 400, { erreur: e.message }); else res.end();
    }
  }
  const ecouter = (hote, essais) => new Promise((ok, non) => {
    const s = createServer(traiter); let i = 0;
    s.on('error', e => e.code === 'EADDRINUSE' && ++i < essais.length ? s.listen(essais[i], hote) : non(e));
    s.on('listening', () => ok(s)); s.listen(essais[0], hote);
  });
  async function ouvrirWifi() { wifi ??= await ecouter('0.0.0.0', Array.from({ length: 10 }, (_, i) => port + 100 + i)); }
  function fermerWifi() { wifi?.close(); wifi?.closeAllConnections(); wifi = null; }

  let principal;
  try { principal = await ecouter('127.0.0.1', ports); port = principal.address().port; if (reseau) await ouvrirWifi(); }
  catch (e) { principal?.close(); base.fermer(); throw e; }
  return {
    port, cle, url: `http://127.0.0.1:${port}`, liens,
    async fermer() { fermerWifi(); await new Promise(r => { principal.close(r); principal.closeAllConnections(); }); base.fermer(); },
  };
}
