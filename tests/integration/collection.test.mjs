/* A collection handled as the page does it: store → HTTP → server → SQLite, then read again from scratch. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, copiesOf, gather, groupBy, merger, planImport, uid } from '../../app/public/collection.js';
import { addEntries, matchDecklist, moveCard, parseDecklist } from '../../app/public/decklist.js';
import { readCollection, toManaBoxCSV } from '../../app/public/importers.js';
import { createStore } from '../../app/public/store.js';
import { copies, deck, entry, listed, random, row } from '../helpers/builders.mjs';
import { launch } from '../helpers/server.mjs';

const LOCATIONS = ['box', 'binder'].map((id, n) => ({ id, name: id, src: null, note: null, ord: n + 1 }));
const places = rows => [...rows].map(r => `${r.qty} ${r.name}@${r.loc}`).sort();
const newLoc = (name, src, rank) => ({ id: 'loc-' + src, name, src, note: null, ord: rank });

/* A device showing the collection of a server. */
async function device({ api }) {
  const refused = [],
    store = createStore({
      read: () => api('/api/state'),
      write: patch => api('/api/patch', patch),
      onRefuse: e => refused.push(e.status),
    });
  await store.load();
  const items = () => [...store.state.items.values()],
    decks = () => [...store.state.decks.values()];
  return {
    store,
    refused,
    items,
    decks,
    act(change) {
      const m = merger(items()),
        more = change(m);
      store.apply({ ...m.patch, ...more });
    },
    allocate: d => allocate(d, decks(), k => groupBy(items(), i => i.name.toLowerCase()).get(k) ?? [], i => i.price), // prettier-ignore
  };
}
async function setup(t, { items = [], decks = [] } = {}) {
  const server = await launch(t);
  await server.api('/api/patch', { locations: { put: LOCATIONS }, items: { put: items }, decks: { put: decks } });
  return { server, a: await device(server), saved: () => server.api('/api/state') };
}

describe('collection', () => {
  test('should save what is shown after moves, removals and undos', async t => {
    const { a, saved } = await setup(t, { items: [row('a', 'Shock', 'box', 4), row('b', 'Shock', 'binder', 1)] });

    a.act(m => void m.move('a', 3, { loc: 'binder' }));
    a.act(m => void m.take('b', 2));
    a.store.undo();
    await a.store.saved();

    assert.deepEqual(places((await saved()).items), ['1 Shock@box', '4 Shock@binder']);
    assert.deepEqual(places(a.items()), ['1 Shock@box', '4 Shock@binder']);
    assert.deepEqual(a.refused, []);
  });

  test('should not duplicate a card moved from two devices', async t => {
    const { server, a, saved } = await setup(t, { items: [row('a', 'Shock', 'box', 1)] }),
      b = await device(server);

    a.act(m => void m.move('a', 1, { loc: 'binder' }));
    await a.store.saved();
    b.act(m => void m.take('a', 1));
    b.act(m => void m.add(row('', 'Opt', 'box'), 1));
    await b.store.saved();

    assert.deepEqual(places((await saved()).items), ['1 Shock@binder']);
    assert.deepEqual(places(b.items()), ['1 Shock@binder']);
    assert.deepEqual(b.refused, [409]);
  });

  test('should stay identical to what is saved through a long random session', async t => {
    const { upTo, pick } = random(7),
      names = ['Shock', 'Opt', 'Island'],
      { a, saved } = await setup(t, { items: names.map((n, k) => row('r' + k, n, 'box', 5)) });

    for (let step = 0; step < 150; step++) {
      const total = copies(a.items());
      if (upTo(5)) {
        a.act(m => void m.move(pick(a.items()).id, 1 + upTo(4), pick([{ loc: 'box' }, { loc: 'binder' }, { lang: 'fr' }]))); // prettier-ignore
        assert.equal(copies(a.items()), total, `step ${step}`);
      } else a.store.undo();
    }
    await a.store.saved();

    assert.deepEqual(a.refused, []);
    assert.equal(copies(a.items()), 15);
    assert.deepEqual(places((await saved()).items), places(a.items()));
  });
});

describe('import', () => {
  const CSV = `Binder Name,Binder Type,Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,Scryfall ID,Purchase price,Condition,Language
Red,binder,Shock,TST,Test,1,normal,common,3,s1,0.1,near_mint,en
Red,binder,Shock,TST,Test,1,normal,common,1,s1,0.1,near_mint,en
Blue,binder,"Adeliz, the Cinder Wind",TST,Test,2,foil,uncommon,1,s2,0.2,near_mint,fr`;
  const bins = (text, items, locations = []) =>
    [...groupBy(readCollection(text).rows, r => r.bin)].map(([src, rows]) => ({
      src,
      name: src,
      rows,
      on: true,
      to: locations.find(l => l.src === src)?.id ?? '+',
    }));
  const run = async (d, mode, text = CSV) => {
    const { patch, ...plan } = planImport(
      { mode, bins: bins(text, d.items(), [...d.store.state.locations.values()]) },
      d.items(),
      newLoc,
    );
    d.store.apply(patch);
    await d.store.saved();
    return plan;
  };

  test('should store a ManaBox file with one location per binder', async t => {
    const { a, saved } = await setup(t);

    const { plus } = await run(a, 'add');

    const { items, locations } = await saved();
    assert.equal(plus, 5);
    assert.deepEqual(places(items), ['1 Adeliz, the Cinder Wind@loc-Blue', '4 Shock@loc-Red']);
    assert.ok(['Red', 'Blue'].every(name => locations.some(l => l.name === name)));
  });

  for (const mode of ['missing', 'sync', 'all'])
    test(`should not duplicate anything when the same file is imported twice (${mode})`, async t => {
      const { a, saved } = await setup(t);
      await run(a, 'add');

      const again = await run(a, mode);

      assert.deepEqual([again.plus, again.minus], [0, 0]);
      assert.equal(copies((await saved()).items), 5);
    });

  test('should give back the same collection from its own export', async t => {
    const { a, saved } = await setup(t);
    await run(a, 'add');
    const before = places((await saved()).items),
      name = i => a.store.state.locations.get(i.loc).name;

    const { plus, minus } = await run(a, 'all', toManaBoxCSV(a.items(), name));

    assert.deepEqual([plus, minus], [0, 0]);
    assert.deepEqual(places((await saved()).items), before);
  });
});

describe('decks', () => {
  test('should assemble a pasted deck, then take it apart, without losing or creating a card', async t => {
    const items = [row('a', 'Shock', 'box', 3), row('b', 'Opt', 'binder', 1)],
      { a, saved } = await setup(t, { items });
    const { entries, lost } = matchDecklist(
        parseDecklist('Commander\n1 Opt\nDeck\n2 Shock\nSideboard\n1 Shock\n1 Nope'),
        new Map(items.map(i => [i.name.toLowerCase(), i.name])),
      ),
      d = deck('d', addEntries([], entries)),
      place = { id: 'deckbox', name: 'Deck', src: null, note: null, ord: 3 };
    a.store.apply({ decks: { put: [d] } });

    const mounted = { ...d, loc: place.id };
    a.act(m => {
      gather(a.allocate(mounted), m, place.id, false);
      return { locations: { put: [place] }, decks: { put: [mounted] } };
    });
    await a.store.saved();
    const assembled = await saved();
    a.act(m => {
      for (const i of a.items().filter(i => i.loc === place.id)) m.move(i.id, i.qty, { loc: 'box' });
      return { locations: { del: [place.id] }, decks: { put: [d] } };
    });
    await a.store.saved();

    assert.deepEqual(lost, ['Nope']);
    assert.deepEqual(places(assembled.items), ['1 Opt@deckbox', '3 Shock@deckbox']);
    assert.equal(assembled.decks[0].loc, 'deckbox');
    const apart = await saved();
    assert.deepEqual(places(apart.items), ['1 Opt@box', '3 Shock@box']);
    assert.deepEqual(apart.decks, [d]);
    assert.deepEqual(a.refused, []);
  });

  test('should undo the assembly of a deck in one step', async t => {
    const items = [row('a', 'Shock', 'box', 3)],
      d = deck('d', [entry('Shock', 2)]),
      { a, saved } = await setup(t, { items, decks: [d] }),
      before = await saved();

    a.act(m => {
      gather(a.allocate({ ...d, loc: 'binder' }), m, 'binder', false);
      return { decks: { put: [{ ...d, loc: 'binder' }] } };
    });
    a.store.undo();
    await a.store.saved();

    const { rev, ...now } = await saved();
    assert.deepEqual(now, { locations: before.locations, items: before.items, decks: before.decks });
  });

  test('should move only the copies of the chosen entries', async t => {
    const side = entry('Shock', 2, 'side'),
      { a, saved } = await setup(t, {
        items: [row('a', 'Shock', 'box', 5)],
        decks: [deck('d', [entry('Shock', 3), side])],
      });

    a.act(m => {
      for (const [i, q] of copiesOf(a.allocate(a.decks()[0]), [side])) m.move(i.id, q, { loc: 'binder' });
    });
    await a.store.saved();

    assert.deepEqual(places((await saved()).items), ['2 Shock@binder', '3 Shock@box']);
  });

  test('should save a list the server accepts after any change of zone', async t => {
    const { upTo, pick } = random(11),
      zones = [null, 'cmd', 'main', 'side', 'maybe'],
      { a, saved } = await setup(t, { decks: [deck('d', [entry('A', 3), entry('B', 1, 'cmd'), entry('C')])] });

    for (let step = 0; step < 100; step++) {
      const d = a.decks()[0],
        n = pick(['A', 'B', 'C']);
      a.store.apply({
        decks: {
          put: [
            {
              ...d,
              cards: moveCard(d.cards, { k: n.toLowerCase(), n }, pick(zones), pick(zones), { q: 1 + upTo(3) }),
            },
          ],
        },
      });
    }
    await a.store.saved();

    assert.deepEqual(a.refused, []);
    assert.equal(listed((await saved()).decks[0].cards), listed(a.decks()[0].cards));
  });
});

test('uid should never give the same identifier twice', () => {
  assert.equal(new Set(Array.from({ length: 1000 }, uid)).size, 1000);
});
