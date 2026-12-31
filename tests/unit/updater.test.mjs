import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { createUpdater, compareVersions, shellHash } = createRequire(import.meta.url)('../../desktop/updater.cjs');
const { publicKey, privateKey } = generateKeyPairSync('ed25519'),
  stranger = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' }),
  base64 = s => Buffer.from(s).toString('base64'),
  API = 'http://test';
const payload = (version, overrides = {}) =>
  Buffer.from(
    JSON.stringify({
      name: 'collection-magic',
      version,
      shell: 'S1',
      files: { 'server.mjs': base64('// ' + version), 'public/app.js': base64('x') },
      ...overrides,
    }),
  );

/* A fake GitHub release. */
function github({ tag, data, key = privateKey, signature }) {
  return async url => {
    const respond = (body, status = 200) => ({
      ok: status < 400,
      status,
      json: async () => JSON.parse(body),
      arrayBuffer: async () => Buffer.from(body),
    });
    if (!tag) return respond('{}', 404);
    if (url.endsWith('/releases/latest'))
      return respond(
        JSON.stringify({
          tag_name: tag,
          body: 'Notes',
          assets: ['update.json', 'update.sig'].map(name => ({ name, browser_download_url: `${API}/${name}` })),
        }),
      );
    return respond(url.endsWith('.json') ? data : (signature ?? sign(null, data, key).toString('base64')));
  };
}
function makeUpdater(fetch, versionsDir = mkdtempSync(join(tmpdir(), 'updater-')), overrides = {}) {
  const updater = createUpdater({
    versionsDir,
    bundledVersion: '1.0.0',
    bundledDir: '/bundled',
    shell: 'S1',
    repository: 'me/repo',
    publicKey: pem,
    api: API,
    fetch,
    restart() {},
    ...overrides,
  });
  return Object.assign(updater, { versionsDir });
}
const release = version => github({ tag: 'v' + version, data: payload(version) });

test('compares versions', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.ok(compareVersions('1.0.9', '1.1.0') < 0);
});

test('installs a signed version, then confirms it', async () => {
  const updater = makeUpdater(release('1.1.0'));
  updater.select();
  assert.equal((await updater.check()).status, 'available');
  await updater.install();
  assert.equal(readFileSync(join(updater.versionsDir, '1.1.0/server.mjs'), 'utf8'), '// 1.1.0');
  const next = makeUpdater(release('1.1.0'), updater.versionsDir),
    selected = next.select();
  assert.deepEqual([selected.version, selected.needsConfirmation], ['1.1.0', true]);
  assert.equal(next.confirm(), true);
  assert.equal(next.confirm(), false);
  assert.equal((await next.check()).status, 'up-to-date');
  assert.equal(makeUpdater(null, updater.versionsDir).select().needsConfirmation, false);
});

test('refuses a foreign signature, a modified file and unsafe paths', async () => {
  const data = payload('1.1.0'),
    cases = [
      [github({ tag: 'v1.1.0', data, key: stranger.privateKey }), 'signature'],
      [
        github({
          tag: 'v1.1.0',
          data: Buffer.concat([data, Buffer.from(' ')]),
          signature: sign(null, data, privateKey).toString('base64'),
        }),
        'signature',
      ],
      [github({ tag: 'v1.1.0', data, signature: '' }), 'signature'],
      [
        github({ tag: 'v1.1.0', data: payload('1.1.0', { files: { 'server.mjs': 'eA==', '../../evil.js': '' } }) }),
        'payload',
      ],
      [
        github({ tag: 'v1.1.0', data: payload('1.1.0', { files: { 'server.mjs': 'eA==', 'C:\\evil.js': '' } }) }),
        'payload',
      ],
    ];
  for (const [fetch, code] of cases) {
    const updater = makeUpdater(fetch);
    updater.select();
    const status = await updater.check();
    assert.deepEqual([status.status, status.code], ['error', code]);
    await assert.rejects(updater.install());
    assert.ok(!existsSync(join(updater.versionsDir, '1.1.0')));
  }
});

test('refuses an old payload republished under a new number', async () => {
  const updater = makeUpdater(github({ tag: 'v9.0.0', data: payload('1.1.0') }));
  updater.select();
  assert.equal((await updater.check()).status, 'error');
});
test('ignores an older version or a missing release', async () => {
  for (const fetch of [release('0.9.0'), github({})]) {
    const updater = makeUpdater(fetch);
    updater.select();
    assert.equal((await updater.check()).status, 'up-to-date');
  }
});
test('reports a network failure', async () => {
  const updater = makeUpdater(async () => {
    throw new Error('offline');
  });
  updater.select();
  const status = await updater.check();
  assert.deepEqual([status.status, status.code], ['error', 'network']);
});
test('asks for the installer when the shell changed', async () => {
  const updater = makeUpdater(github({ tag: 'v2.0.0', data: payload('2.0.0', { shell: 'S2' }) }));
  updater.select();
  assert.equal((await updater.check()).status, 'installer-required');
  await assert.rejects(updater.install());
});

test('rolls back when the new version never confirms its startup', async () => {
  const fetch = release('1.1.0'),
    updater = makeUpdater(fetch),
    dir = updater.versionsDir;
  updater.select();
  await updater.check();
  await updater.install();
  assert.equal(makeUpdater(fetch, dir).select().version, '1.1.0');
  const second = makeUpdater(fetch, dir);
  assert.equal(second.select().version, '1.0.0');
  assert.equal((await second.check()).status, 'rejected');
  const third = makeUpdater(release('1.1.1'), dir);
  third.select();
  assert.equal((await third.check()).status, 'available');
});

test('a newer installer wins over a downloaded update', async () => {
  const fetch = release('1.1.0'),
    updater = makeUpdater(fetch);
  updater.select();
  await updater.check();
  await updater.install();
  assert.equal(makeUpdater(fetch, updater.versionsDir, { bundledVersion: '1.2.0' }).select().version, '1.2.0');
  assert.ok(!existsSync(join(updater.versionsDir, '1.1.0')));
});

test('the shell fingerprint ignores line endings', () => {
  const [a, b] = ['x\ny\n', 'x\r\ny\r\n'].map(text => {
    const dir = mkdtempSync(join(tmpdir(), 'hash-'));
    writeFileSync(join(dir, 'a.cjs'), text);
    return shellHash(dir, '1');
  });
  assert.equal(a, b);
});
