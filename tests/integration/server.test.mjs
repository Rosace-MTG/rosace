import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../app/server.mjs';

const start = options => startServer({ dataDir: mkdtempSync(join(tmpdir(), 'server-')), ports: [0], ...options });
const call = (server, path, { body, ...headers } = {}) =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: server.port,
        path,
        method: body ? 'POST' : 'GET',
        headers: { ...(body && { 'Content-Type': 'application/json', Origin: server.url }), ...headers },
      },
      res => {
        let text = '';
        res.on('data', chunk => {
          text += chunk;
        });
        res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, json: () => JSON.parse(text) }));
      },
    );
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
const LOCATION = { id: 'l1', name: 'Box', ord: 1 },
  ITEM = { id: 'i1', loc: 'l1', name: "Akroma's Will", qty: 2, price: 1.5, foil: 'normal' };

test('saves, reads back and deletes', async () => {
  const server = await start();
  try {
    assert.equal(
      (await call(server, '/api/patch', { body: { locations: { put: [LOCATION] }, items: { put: [ITEM] } } })).json()
        .rev,
      1,
    );
    const [item] = (await call(server, '/api/state')).json().items;
    assert.deepEqual([item.name, item.qty], ["Akroma's Will", 2]);
    await call(server, '/api/patch', { body: { items: { del: ['i1'] } } });
    assert.equal((await call(server, '/api/state')).json().items.length, 0);
  } finally {
    await server.close();
  }
});
test('never applies half of an invalid batch', async () => {
  const server = await start();
  try {
    assert.equal(
      (
        await call(server, '/api/patch', {
          body: { locations: { put: [LOCATION] }, items: { put: [{ ...ITEM, qty: 0 }] } },
        })
      ).code,
      400,
    );
    assert.equal((await call(server, '/api/state')).json().locations.length, 0);
    assert.equal(
      (await call(server, '/api/patch', { body: { items: { put: [{ ...ITEM, loc: 'unknown' }] } } })).code,
      400,
    );
  } finally {
    await server.close();
  }
});
test('backs up before the first change of the day', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'server-')),
    server = await start({ dataDir }),
    backups = () => readdirSync(join(dataDir, 'backups')).length;
  try {
    await call(server, '/api/patch', { body: { locations: { put: [LOCATION] }, items: { put: [ITEM] } } });
    assert.equal(backups(), 0);
    await call(server, '/api/patch', { body: { items: { del: ['i1'] } } });
    assert.equal(backups(), 1);
  } finally {
    await server.close();
  }
});
test('refuses foreign hosts and origins', async () => {
  const server = await start();
  try {
    assert.equal((await call(server, '/api/state', { Host: 'evil.example' })).code, 403);
    assert.equal((await call(server, '/api/patch', { body: {}, Origin: 'http://evil.example' })).code, 403);
    assert.equal((await call(server, '/api/patch', { body: {}, 'Content-Type': 'text/plain' })).code, 403);
    assert.equal((await call(server, '/../package.json')).code, 404);
  } finally {
    await server.close();
  }
});
test('requires the key when asked to', async () => {
  const server = await start({ requireKey: true });
  try {
    assert.equal((await call(server, '/api/state')).code, 401);
    assert.equal((await call(server, '/?key=wrong')).code, 401);
    const res = await call(server, '/?key=' + server.key);
    assert.equal(res.code, 302);
    assert.equal((await call(server, '/api/state', { Cookie: res.headers['set-cookie'][0].split(';')[0] })).code, 200);
  } finally {
    await server.close();
  }
});
test('opens and closes local network access', async () => {
  const server = await start();
  try {
    assert.equal((await call(server, '/api/network', { body: { active: true } })).json().network.active, true);
    assert.equal((await call(server, '/api/network', { body: { active: false } })).json().network.active, false);
    assert.deepEqual(server.lanLinks(), []);
  } finally {
    await server.close();
  }
});
test('tells only the host computer which links open the app', async () => {
  const server = await start();
  try {
    const network = (await call(server, '/api/network', { body: { active: true } })).json().network;
    assert.equal(network.devices, 0);
    for (const link of network.links) assert.match(link, new RegExp(`^http://[\\d.]+:\\d+/\\?key=${server.key}$`));
  } finally {
    await server.close();
  }
});
