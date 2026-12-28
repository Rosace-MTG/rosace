import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demarrer } from '../app/serveur.mjs';

const lancer = o => demarrer({ donnees: mkdtempSync(join(tmpdir(), 'cm-')), ports: [0], ...o });
const appel = (s, chemin, { corps, ...h } = {}) => new Promise((ok, non) => {
  const r = request({ host: '127.0.0.1', port: s.port, path: chemin, method: corps ? 'POST' : 'GET', headers: { ...(corps && { 'Content-Type': 'application/json', Origin: s.url }), ...h } }, x => { let t = ''; x.on('data', d => { t += d; }); x.on('end', () => ok({ code: x.statusCode, entetes: x.headers, texte: t, json: () => JSON.parse(t) })); });
  r.on('error', non); r.end(corps && JSON.stringify(corps));
});
const L = { id: 'l1', name: 'Boîte', ord: 1 }, I = { id: 'i1', loc: 'l1', name: "Akroma's Will", qty: 2, price: 1.5, foil: 'normal' };

test('enregistre, relit et supprime', async () => {
  const s = await lancer(); try {
    assert.equal((await appel(s, '/api/patch', { corps: { locations: { put: [L] }, items: { put: [I] } } })).json().rev, 1);
    const e = (await appel(s, '/api/etat')).json(); assert.equal(e.items[0].name, "Akroma's Will"); assert.equal(e.items[0].qty, 2);
    await appel(s, '/api/patch', { corps: { items: { del: ['i1'] } } }); assert.equal((await appel(s, '/api/etat')).json().items.length, 0);
  } finally { await s.fermer(); }
});
test('un lot invalide n’est pas appliqué à moitié', async () => {
  const s = await lancer(); try {
    assert.equal((await appel(s, '/api/patch', { corps: { locations: { put: [L] }, items: { put: [{ ...I, qty: 0 }] } } })).code, 400);
    assert.equal((await appel(s, '/api/etat')).json().locations.length, 0);
    assert.equal((await appel(s, '/api/patch', { corps: { items: { put: [{ ...I, loc: 'inconnu' }] } } })).code, 400);
  } finally { await s.fermer(); }
});
test('garde une copie avant la première modification du jour', async () => {
  const donnees = mkdtempSync(join(tmpdir(), 'cm-')), s = await demarrer({ donnees, ports: [0] }); try {
    await appel(s, '/api/patch', { corps: { locations: { put: [L] }, items: { put: [I] } } }); assert.equal(readdirSync(join(donnees, 'sauvegardes')).length, 0);
    await appel(s, '/api/patch', { corps: { items: { del: ['i1'] } } }); assert.equal(readdirSync(join(donnees, 'sauvegardes')).length, 1);
  } finally { await s.fermer(); }
});
test('refuse un hôte ou une origine étrangers', async () => {
  const s = await lancer(); try {
    assert.equal((await appel(s, '/api/etat', { Host: 'evil.example' })).code, 403);
    assert.equal((await appel(s, '/api/patch', { corps: {}, Origin: 'http://evil.example' })).code, 403);
    assert.equal((await appel(s, '/api/patch', { corps: {}, 'Content-Type': 'text/plain' })).code, 403);
    assert.equal((await appel(s, '/../package.json')).code, 404);
  } finally { await s.fermer(); }
});
test('exige la clé quand elle est obligatoire', async () => {
  const s = await lancer({ cleObligatoire: true }); try {
    assert.equal((await appel(s, '/api/etat')).code, 401); assert.equal((await appel(s, '/?cle=faux')).code, 401);
    const r = await appel(s, '/?cle=' + s.cle); assert.equal(r.code, 302);
    assert.equal((await appel(s, '/api/etat', { Cookie: r.entetes['set-cookie'][0].split(';')[0] })).code, 200);
  } finally { await s.fermer(); }
});
test('ouvre et coupe l’accès wifi', async () => {
  const s = await lancer(); try {
    assert.equal((await appel(s, '/api/reseau', { corps: { actif: true } })).json().reseau.actif, true);
    assert.equal((await appel(s, '/api/reseau', { corps: { actif: false } })).json().reseau.actif, false); assert.deepEqual(s.liens(), []);
  } finally { await s.fermer(); }
});
