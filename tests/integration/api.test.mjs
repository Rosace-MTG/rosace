/* What the server accepts, refuses and keeps: HTTP → server → SQLite. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { deck, entry, row } from '../helpers/builders.mjs';
import { launch } from '../helpers/server.mjs';

const BOX = { id: 'box', name: 'Box', src: null, note: null, ord: 1 };
const status = code => e => e.status === code;

describe('POST /api/patch', () => {
  test('should give back exactly what was saved', async t => {
    const { api } = await launch(t),
      item = row('a', "Lim-Dûl's Vault", 'box', 2, { price: 0.18, altered: 1 }),
      d = deck('d', [entry('Shock', 4), entry('Opt', 1, 'side')], { loc: 'box' }),
      wish = { id: 'w', k: 'opt', n: 'Opt', q: 2, price: 0.5, added: '2026-01-01' };

    await api('/api/patch', {
      locations: { put: [BOX] },
      items: { put: [item] },
      decks: { put: [d] },
      wishes: { put: [wish] },
    });

    const { rev, ...saved } = await api('/api/state');
    assert.equal(rev, 1);
    assert.deepEqual(saved, { locations: [BOX], items: [item], decks: [d], wishes: [wish] });
  });

  for (const [what, patch] of [
    ['half a card', { items: { put: [row('a', 'Shock', 'box', 1.5)] } }],
    ['no copy', { items: { put: [row('a', 'Shock', 'box', 0)] } }],
    ['a negative number of copies', { items: { put: [row('a', 'Shock', 'box', -1)] } }],
    ['a quantity that is a text', { items: { put: [row('a', 'Shock', 'box', 'abc')] } }],
    ['a card without a name', { items: { put: [row('a', '', 'box')] } }],
    ['a card at an unknown location', { items: { put: [row('a', 'Shock', 'nowhere')] } }],
    ['a location without a name', { locations: { put: [{ id: 'x', name: ' ' }] } }],
    ['a deck that is not a list', { decks: { put: [deck('d', { a: 1 })] } }],
    ['a deck with no copy of a card', { decks: { put: [deck('d', [entry('Shock', 0)])] } }],
    ['a deck with an unknown zone', { decks: { put: [deck('d', [entry('Shock', 1, 'attic')])] } }],
    ['a wish for no copy', { wishes: { put: [{ id: 'w', k: 'opt', n: 'Opt', q: 0 }] } }],
    ['an empty row', { items: { put: [null] } }],
    ['rows that are not a list', { items: { put: 'abc' } }],
  ])
    test(`should refuse ${what} and save nothing of the batch`, async t => {
      const { api } = await launch(t);

      await assert.rejects(
        api('/api/patch', { ...patch, locations: { put: [BOX, ...(patch.locations?.put ?? [])] } }),
        status(400),
      );

      assert.deepEqual(await api('/api/state'), { rev: 0, locations: [], items: [], decks: [], wishes: [] });
    });

  test('should refuse to delete a location that still holds cards', async t => {
    const { api } = await launch(t);
    await api('/api/patch', { locations: { put: [BOX] }, items: { put: [row('a', 'Shock', 'box')] } });

    await assert.rejects(api('/api/patch', { locations: { del: ['box'] } }), status(400));

    assert.equal((await api('/api/state')).locations.length, 1);
  });

  test('should refuse a change made from an outdated state', async t => {
    const { api } = await launch(t);
    await api('/api/patch', { base: 0, locations: { put: [BOX] } });

    await assert.rejects(api('/api/patch', { base: 0, locations: { put: [{ ...BOX, name: 'Old' }] } }), status(409));

    const { rev, locations } = await api('/api/state');
    assert.deepEqual([rev, locations[0].name], [1, 'Box']);
  });

  test('should accept only one of two changes sent at the same time from the same state', async t => {
    const { api } = await launch(t);

    const results = await Promise.allSettled(
      ['a', 'b'].map(id => api('/api/patch', { base: 0, locations: { put: [{ ...BOX, id }] } })),
    );

    assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
    assert.equal((await api('/api/state')).locations.length, 1);
  });

  test('should answer 400 to a body that is not JSON', async t => {
    const { api } = await launch(t);

    await assert.rejects(api('/api/patch', '{"items":'), status(400));
  });
});

describe('data folder', () => {
  test('should find everything again after a restart', async t => {
    const first = await launch(t);
    await first.api('/api/patch', { locations: { put: [BOX] }, items: { put: [row('a', 'Shock', 'box', 3)] } });
    await first.api('/api/cards', [{ id: 's-Shock', n: 'Shock' }]);
    const before = await first.api('/api/state');
    await first.close();

    const { api } = await launch(t, { dataDir: first.dataDir });

    assert.deepEqual(await api('/api/state'), before);
    assert.deepEqual(await api('/api/cards'), [{ id: 's-Shock', n: 'Shock' }]);
  });

  test('should keep a daily backup that holds the cards as they were', async t => {
    const { api, dataDir } = await launch(t);
    await api('/api/patch', { locations: { put: [BOX] }, items: { put: [row('a', 'Shock', 'box', 3)] } });

    await api('/api/patch', { items: { del: ['a'] } });

    const [file] = readdirSync(join(dataDir, 'backups')),
      backup = new DatabaseSync(join(dataDir, 'backups', file), { readOnly: true });
    const { qty } = backup.prepare('SELECT qty FROM items').get();
    backup.close();
    assert.equal(qty, 3);
  });

  test('should rename the format key used by early versions', async t => {
    const first = await launch(t);
    await first.api('/api/patch', { decks: { put: [deck('d', [], { format: 'libre' })] } });
    await first.close();

    const { api } = await launch(t, { dataDir: first.dataDir });

    assert.equal((await api('/api/state')).decks[0].format, 'casual');
  });
});

describe('other sites', () => {
  /* Only what is outside of the app is replaced: requests to the server itself go through. */
  const outside = (t, answer) => {
    const real = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', (url, options) =>
      String(url).startsWith('http://127.0.0.1') ? real(url, options) : answer(String(url), options),
    );
  };

  for (const [site, path, body] of [
    ['EDHREC', '/api/edhrec?commander=Adeliz', undefined],
    ['Commander Spellbook', '/api/combos', { commanders: ['Adeliz'], cards: ['Shock'] }],
  ]) {
    test(`should answer 502 when ${site} cannot be reached`, async t => {
      const { api } = await launch(t);
      outside(t, async () => {
        throw new TypeError('fetch failed');
      });

      await assert.rejects(api(path, body), status(502));
    });
    test(`should answer 502 when ${site} has a failure`, async t => {
      const { api } = await launch(t);
      outside(t, async () => new Response('Oops', { status: 500 }));

      await assert.rejects(api(path, body), status(502));
    });
  }
});

test('should open the database of an earlier version and keep its cards', async t => {
  const { api, dataDir, close } = await launch(t);
  await api('/api/patch', { locations: { put: [BOX] }, items: { put: [row('a', 'Shock', 'box', 2)] } });
  await close();
  const db = new DatabaseSync(join(dataDir, 'collection.db'));
  db.exec(
    'ALTER TABLE items DROP COLUMN lent; ALTER TABLE items DROP COLUMN lentat; ALTER TABLE items DROP COLUMN home',
  );
  db.exec('DROP TABLE wishes; DROP TABLE history');
  db.close();

  const again = await launch(t, { dataDir });

  assert.deepEqual((await again.api('/api/state')).items, [row('a', 'Shock', 'box', 2)]);
  await again.api('/api/patch', { items: { put: [row('a', 'Shock', 'box', 2, { lent: 'Léa' })] } });
  assert.equal((await again.api('/api/state')).items[0].lent, 'Léa');
});

describe('/api/history', () => {
  const day = (d, worth, prices) => ({ day: d, worth, copies: 1, ...(prices && { prices }) }),
    at = (api, today) => api('/api/history?today=' + today);

  test('should compare with the prices of a month ago', async t => {
    const { api } = await launch(t);
    await api('/api/history', [
      day('2026-01-01', 1, { a: 1 }),
      day('2026-01-20', 2, { a: 2 }),
      day('2026-02-05', 3, { a: 3 }),
    ]);

    const { days, past } = await at(api, '2026-02-05');

    assert.deepEqual(days.map(d => d.worth), [1, 2, 3]); // prettier-ignore
    assert.deepEqual(past, { day: '2026-01-01', prices: { a: 1 } });
  });
  test('should compare with the oldest prices when there is less than a month of them', async t => {
    const { api } = await launch(t);
    await api('/api/history', [day('2026-01-20', 2, { a: 2 }), day('2026-01-25', 3, { a: 3 })]);

    assert.equal((await at(api, '2026-01-25')).past.day, '2026-01-20');
    assert.equal((await at(api, '2026-01-20')).past, null);
  });
  test('should forget the prices after 40 days, but not what the collection was worth', async t => {
    const { api } = await launch(t);
    await api('/api/history', [day('2026-01-01', 1, { a: 1 })]);
    await api('/api/history', [day('2026-03-01', 3, { a: 3 })]);

    const { days, past } = await at(api, '2026-03-01');

    assert.equal(days.length, 2);
    assert.equal(past, null);
  });
  test('should only fill the days that are missing when they come without prices', async t => {
    const { api } = await launch(t);
    await api('/api/history', [day('2026-01-02', 5, { a: 5 })]);

    await api('/api/history', [day('2026-01-01', 1), day('2026-01-02', 99)]);

    assert.deepEqual((await at(api, '2026-01-02')).days.map(d => d.worth), [1, 5]); // prettier-ignore
  });
  test('should refuse days that make no sense', async t => {
    const { api } = await launch(t);

    for (const bad of [{ day: 'x', worth: 1, copies: 1 }, { day: '2026-01-01', worth: 'x', copies: 1 }, null])
      await assert.rejects(api('/api/history', [bad]), status(400));
  });
});
