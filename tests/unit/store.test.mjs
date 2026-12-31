import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, createStore } from '../../app/public/store.js';
import { row } from '../helpers/builders.mjs';

/* Stands for the server: keeps what it accepts, and answers when told to. */
function fake(items = []) {
  const db = { rev: 1, locations: [], items: [...items], decks: [] },
    sent = [];
  let gate = Promise.resolve();
  const server = {
    db,
    sent,
    refuse: null, // Error to answer with, once
    hold() {
      let release;
      gate = new Promise(done => (release = done));
      return release;
    },
    read: async () => structuredClone(db),
    async write(patch) {
      sent.push(patch);
      await gate;
      if (server.refuse) {
        const e = server.refuse;
        server.refuse = null;
        throw e;
      }
      if (patch.base !== db.rev) throw Object.assign(new Error('stale'), { status: 409 });
      const ids = new Set([...(patch.items?.put ?? []).map(r => r.id), ...(patch.items?.del ?? [])]);
      db.items = [...db.items.filter(r => !ids.has(r.id)), ...(patch.items?.put ?? [])];
      return { rev: ++db.rev };
    },
  };
  return server;
}
async function open(items, options) {
  const server = fake(items),
    refused = [],
    store = createStore({ read: server.read, write: server.write, onRefuse: e => refused.push(e.message), ...options });
  await store.load();
  return { server, store, refused, shown: () => [...store.state.items.values()].map(r => [r.id, r.qty]) };
}
const put = (...rows) => ({ items: { put: rows } });

describe('applyPatch', () => {
  const state = (...rows) => ({ items: new Map(rows.map(r => [r.id, r])), locations: new Map(), decks: new Map() });

  test('should give back a patch that restores the previous state', () => {
    const s = state(row('a', 'Shock', 'box', 2), row('b', 'Opt', 'box')),
      before = new Map(s.items);

    const inverse = applyPatch(s, {
      items: { put: [row('a', 'Shock', 'box', 5), row('c', 'Elf', 'box')], del: ['b'] },
    });
    assert.deepEqual([...s.items.keys()], ['a', 'c']);
    applyPatch(s, inverse);

    assert.deepEqual(Object.fromEntries(s.items), Object.fromEntries(before));
  });
  test('should restore the first value of a row changed several times by the same patch', () => {
    const s = state(row('a', 'Shock', 'box', 1));

    const inverse = applyPatch(s, {
      items: { put: [row('a', 'Shock', 'box', 2), row('a', 'Shock', 'box', 3)], del: ['a'] },
    });
    applyPatch(s, inverse);

    assert.equal(s.items.get('a').qty, 1);
  });
  test('should ignore the removal of an unknown row', () => {
    assert.deepEqual(applyPatch(state(), { items: { del: ['x'] } }), { items: { put: [], del: ['x'] } });
  });
});

describe('store', () => {
  test('should show a change at once and save it in the background', async () => {
    const { store, server, shown } = await open();

    store.apply(put(row('a', 'Shock', 'box', 2)));
    assert.deepEqual(shown(), [['a', 2]]);
    assert.deepEqual(server.db.items, []);
    await store.saved();

    assert.equal(server.db.items[0].qty, 2);
  });

  test('should send changes one after the other, each from the revision left by the previous one', async () => {
    const { store, server } = await open();

    for (const qty of [1, 2, 3]) store.apply(put(row('a', 'Shock', 'box', qty)));
    await store.saved();

    assert.deepEqual(server.sent.map(p => p.base), [1, 2, 3]); // prettier-ignore
    assert.equal(server.db.items[0].qty, 3);
  });

  test('should undo changes in reverse order, down to the first', async () => {
    const { store, shown, server } = await open([row('a', 'Shock', 'box', 1)]);
    store.apply(put(row('a', 'Shock', 'box', 2)));
    store.apply({ items: { del: ['a'] } });

    assert.equal(store.undo(), true);
    assert.deepEqual(shown(), [['a', 2]]);
    assert.equal(store.undo(), true);
    assert.deepEqual(shown(), [['a', 1]]);
    assert.equal(store.undo(), false);
    assert.equal(store.canUndo, false);
    await store.saved();

    assert.equal(server.db.items[0].qty, 1);
  });

  test('should forget the oldest changes beyond its history', async () => {
    const { store } = await open([], { history: 2 });

    for (const qty of [1, 2, 3]) store.apply(put(row('a', 'Shock', 'box', qty)));

    assert.deepEqual([store.undo(), store.undo(), store.undo()], [true, true, false]);
    await store.saved();
  });

  test('should take back a refused change and those made on top of it', async () => {
    const { store, server, shown, refused } = await open([row('a', 'Shock', 'box', 1)]);
    const answer = server.hold();
    server.refuse = new Error('disk full');

    store.apply(put(row('a', 'Shock', 'box', 2)));
    store.apply(put(row('a', 'Shock', 'box', 3), row('b', 'Opt', 'box')));
    answer();
    await store.saved();

    assert.deepEqual(shown(), [['a', 1]]);
    assert.deepEqual(server.db.items.map(r => r.qty), [1]); // prettier-ignore
    assert.equal(server.sent.length, 1);
    assert.deepEqual(refused, ['disk full']);
    assert.equal(store.canUndo, false);
  });

  test('should show what was saved even when the server can no longer be read', async () => {
    const server = fake([row('a', 'Shock', 'box', 1)]);
    let online = true;
    const store = createStore({
      read: async () => (online ? server.read() : Promise.reject(new Error('offline'))),
      write: async () => Promise.reject(new Error('offline')),
    });
    await store.load();
    online = false;

    store.apply(put(row('a', 'Shock', 'box', 9)));
    await store.saved();

    assert.equal(store.state.items.get('a').qty, 1);
  });

  test('should only take back what was not saved', async () => {
    const server = fake([row('a', 'Shock', 'box', 1)]);
    let online = true;
    const only = f => async x => (online ? f(x) : Promise.reject(new Error('offline'))),
      store = createStore({ read: only(server.read), write: only(server.write) });
    await store.load();
    store.apply(put(row('a', 'Shock', 'box', 2)));
    await store.saved();
    online = false;

    store.apply(put(row('a', 'Shock', 'box', 3)));
    await store.saved();

    assert.equal(store.state.items.get('a').qty, 2);
  });

  test('should keep working after a refusal', async () => {
    const { store, server } = await open();
    server.refuse = new Error('once');
    store.apply(put(row('a', 'Shock', 'box', 1)));
    await store.saved();

    store.apply(put(row('b', 'Opt', 'box', 1)));
    await store.saved();

    assert.deepEqual(server.db.items.map(r => r.id), ['b']); // prettier-ignore
  });

  test('should show what another device did instead of overwriting it', async () => {
    const { store, server, shown, refused } = await open([row('a', 'Shock', 'box', 3)]);
    await server.write({ ...put(row('a', 'Shock', 'binder', 1)), base: 1 });

    store.apply(put(row('a', 'Shock', 'box', 4)));
    await store.saved();

    assert.deepEqual(shown(), [['a', 1]]);
    assert.equal(server.db.items[0].loc, 'binder');
    assert.deepEqual(refused, ['stale']);
  });

  test('should read again only when something changed elsewhere', async () => {
    const { store, server, shown } = await open([row('a', 'Shock', 'box', 1)]);
    const rev = async () => server.db.rev;

    assert.equal(await store.refresh(rev), false);
    await server.write({ ...put(row('a', 'Shock', 'box', 7)), base: 1 });
    assert.equal(await store.refresh(rev), true);

    assert.deepEqual(shown(), [['a', 7]]);
  });

  test('should not lose a change made while the data is being read again', async () => {
    const { store, server, shown } = await open([row('a', 'Shock', 'box', 1)]);

    const reading = store.load();
    store.apply(put(row('a', 'Shock', 'box', 2)));
    assert.equal(await reading, false);
    await store.saved();

    assert.deepEqual(shown(), [['a', 2]]);
    assert.equal(server.db.items[0].qty, 2);
  });

  test('should keep data completed later when an earlier change is undone', async () => {
    const { store } = await open([row('a', 'Shock', 'box', 1, { sid: '' })]);
    store.apply(put(row('a', 'Shock', 'box', 2, { sid: '' })));

    store.complete([row('a', 'Shock', 'box', 2, { sid: 'found' })]);
    store.undo();
    await store.saved();

    const { qty, sid } = store.state.items.get('a');
    assert.deepEqual([qty, sid], [1, 'found']);
  });

  test('should repair what is read before it is used', async () => {
    const { store } = await open([row('a', 'Shock', 'box', 1)], { repair: s => s.items.clear() });

    assert.equal(store.state.items.size, 0);
  });
});
