import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const { creer, comparer, empreinte } = createRequire(import.meta.url)('../bureau/maj.cjs');

const { publicKey, privateKey } = generateKeyPairSync('ed25519'), autre = generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'pem' }), b64 = s => Buffer.from(s).toString('base64'), API = 'http://essai';
const paquet = (version, plus = {}) => Buffer.from(JSON.stringify({ nom: 'collection-magic', version, socle: 'S1', fichiers: { 'serveur.mjs': b64('// ' + version), 'public/app.js': b64('x') }, ...plus }));
/* Une fausse release GitHub. */
function github({ tag, donnees, cle = privateKey, sig }) {
  return async url => {
    const rep = (b, status = 200) => ({ ok: status < 400, status, json: async () => JSON.parse(b), arrayBuffer: async () => Buffer.from(b) });
    if (!tag) return rep('{}', 404);
    if (url.endsWith('/releases/latest')) return rep(JSON.stringify({ tag_name: tag, body: 'Notes', assets: ['application.json', 'application.sig'].map(name => ({ name, browser_download_url: `${API}/${name}` })) }));
    if (url.endsWith('.json')) return rep(donnees);
    return rep(sig ?? sign(null, donnees, cle).toString('base64'));
  };
}
function appli(fetch, dossier = mkdtempSync(join(tmpdir(), 'maj-')), plus = {}) {
  const m = creer({ dossier, embarquee: '1.0.0', dossierEmbarque: '/embarque', socle: 'S1', depot: 'moi/depot', clePublique: pub, api: API, fetch, redemarrer() { }, ...plus }); m.dossier = dossier; return m;
}

test('compare les versions', () => { assert.ok(comparer('1.10.0', '1.9.9') > 0); assert.equal(comparer('1.0.0', '1.0.0'), 0); assert.ok(comparer('1.0.9', '1.1.0') < 0); });

test('installe une version signée puis la confirme', async () => {
  const d = paquet('1.1.0'), m = appli(github({ tag: 'v1.1.0', donnees: d })); m.choisir();
  assert.equal((await m.chercher()).statut, 'dispo'); await m.installer();
  assert.equal(readFileSync(join(m.dossier, '1.1.0/serveur.mjs'), 'utf8'), '// 1.1.0');
  const n = appli(github({ tag: 'v1.1.0', donnees: d }), m.dossier), c = n.choisir();
  assert.deepEqual([c.version, c.aConfirmer], ['1.1.0', true]); assert.equal(n.pret(), true); assert.equal(n.pret(), false);
  assert.equal((await n.chercher()).statut, 'a-jour'); assert.equal(appli(null, m.dossier).choisir().aConfirmer, false);
});

test('refuse une signature étrangère, un fichier modifié, un chemin dangereux', async () => {
  const d = paquet('1.1.0'), cas = [
    github({ tag: 'v1.1.0', donnees: d, cle: autre.privateKey }),
    github({ tag: 'v1.1.0', donnees: Buffer.concat([d, Buffer.from(' ')]), sig: sign(null, d, privateKey).toString('base64') }),
    github({ tag: 'v1.1.0', donnees: d, sig: '' }),
    github({ tag: 'v1.1.0', donnees: paquet('1.1.0', { fichiers: { 'serveur.mjs': '', '../../piege.js': '' } }) }),
    github({ tag: 'v1.1.0', donnees: paquet('1.1.0', { fichiers: { 'serveur.mjs': '', 'C:\\piege.js': '' } }) }),
  ];
  for (const f of cas) { const m = appli(f); m.choisir(); const e = await m.chercher(); assert.equal(e.statut, 'erreur', e.message); await assert.rejects(m.installer()); assert.ok(!existsSync(join(m.dossier, '1.1.0'))); }
});

test('refuse une ancienne version republiée sous un nouveau numéro', async () => { const m = appli(github({ tag: 'v9.0.0', donnees: paquet('1.1.0') })); m.choisir(); assert.equal((await m.chercher()).statut, 'erreur'); });
test('ignore une version plus ancienne ou une absence de release', async () => { for (const o of [{ tag: 'v0.9.0', donnees: paquet('0.9.0') }, {}]) { const m = appli(github(o)); m.choisir(); assert.equal((await m.chercher()).statut, 'a-jour'); } });
test('renvoie vers l’installeur si le socle a changé', async () => { const m = appli(github({ tag: 'v2.0.0', donnees: paquet('2.0.0', { socle: 'S2' }) })); m.choisir(); assert.equal((await m.chercher()).statut, 'installeur'); await assert.rejects(m.installer()); });

test('revient en arrière si la nouvelle version ne confirme pas son démarrage', async () => {
  const f = github({ tag: 'v1.1.0', donnees: paquet('1.1.0') }), m = appli(f); m.choisir(); await m.chercher(); await m.installer();
  assert.equal(appli(f, m.dossier).choisir().version, '1.1.0');
  const n = appli(f, m.dossier); assert.equal(n.choisir().version, '1.0.0'); assert.equal((await n.chercher()).statut, 'refusee');
  const g = appli(github({ tag: 'v1.1.1', donnees: paquet('1.1.1') }), m.dossier); g.choisir(); assert.equal((await g.chercher()).statut, 'dispo');
});

test('un installeur plus récent l’emporte sur une mise à jour déjà posée', async () => {
  const f = github({ tag: 'v1.1.0', donnees: paquet('1.1.0') }), m = appli(f); m.choisir(); await m.chercher(); await m.installer();
  assert.equal(appli(f, m.dossier, { embarquee: '1.2.0' }).choisir().version, '1.2.0');
  assert.ok(!existsSync(join(m.dossier, '1.1.0')));
});

test('l’empreinte ne dépend pas des fins de ligne', () => {
  const [a, b] = ['x\ny\n', 'x\r\ny\r\n'].map(t => { const d = mkdtempSync(join(tmpdir(), 'emp-')); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'a.cjs'), t); return empreinte(d, '1'); });
  assert.equal(a, b); 
});
