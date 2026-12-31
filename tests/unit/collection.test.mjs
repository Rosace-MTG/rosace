import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocate,
  binLocation,
  busyDeck,
  byRule,
  copiesOf,
  gather,
  groupBy,
  importedTwice,
  merger,
  planImport,
  same,
} from '../../app/public/collection.js';
import { after, copies, deck, entry, ids, random, row } from '../helpers/builders.mjs';

const places = rows => rows.map(r => `${r.qty} ${r.name}@${r.loc}`).sort();
const key = r => r.name.toLowerCase();
const change = (rows, act) => {
  const m = merger(rows, ids());
  const result = act(m);
  return { result, patch: m.patch, rows: after(rows, m.patch) };
};

describe('merger', () => {
  test('should merge added copies with identical ones at the same location', () => {
    const { rows } = change([row('a', 'Shock', 'box', 2)], m => m.add(row('x', 'Shock', 'box'), 3));

    assert.deepEqual(places(rows), ['5 Shock@box']);
  });

  for (const [what, fields] of [
    ['location', { loc: 'binder' }],
    ['finish', { foil: 'foil' }],
    ['language', { lang: 'fr' }],
    ['condition', { cond: 'played' }],
    ['printing', { num: '2' }],
    ['signature', { signed: 1 }],
  ])
    test(`should keep apart copies of another ${what}`, () => {
      const { rows } = change([row('a', 'Shock', 'box', 2)], m => m.add(row('x', 'Shock', 'box', 1, fields), 1));

      assert.equal(rows.length, 2);
    });

  test('should split a stack when only a part of it is moved', () => {
    const { result, rows } = change([row('a', 'Shock', 'box', 5)], m => m.move('a', 2, { loc: 'binder' }));

    assert.equal(result, 2);
    assert.deepEqual(places(rows), ['2 Shock@binder', '3 Shock@box']);
  });

  test('should keep the same row when the whole stack is moved', () => {
    const { patch } = change([row('a', 'Shock', 'box', 5)], m => m.move('a', 5, { loc: 'binder' }));

    assert.deepEqual(patch.items.del, []);
    assert.deepEqual(
      patch.items.put.map(r => [r.id, r.loc, r.qty]),
      [['a', 'binder', 5]],
    );
  });

  test('should merge a moved stack with the one already there', () => {
    const rows = [row('a', 'Shock', 'box', 5), row('b', 'Shock', 'binder', 1)];

    const { patch, rows: now } = change(rows, m => m.move('a', 5, { loc: 'binder' }));

    assert.deepEqual(patch.items.del, ['a']);
    assert.deepEqual(places(now), ['6 Shock@binder']);
  });

  test('should never move more copies than there are', () => {
    const { result, rows } = change([row('a', 'Shock', 'box', 2)], m => m.move('a', 9, { loc: 'binder' }));

    assert.equal(result, 2);
    assert.deepEqual(places(rows), ['2 Shock@binder']);
  });

  test('should not create cards when moving a row that no longer exists', () => {
    const { result, patch } = change([], m => m.move('gone', 3, { loc: 'binder' }));

    assert.equal(result, 0);
    assert.deepEqual(patch.items, { put: [], del: [] });
  });

  test('should not bring a card back when it is taken twice', () => {
    const { result, rows } = change([row('a', 'Shock', 'box', 2)], m => [m.take('a', 2), m.take('a', 1)]);

    assert.deepEqual(result, [2, 0]);
    assert.deepEqual(rows, []);
  });

  for (const qty of [0, -1, NaN, undefined, '', 0.5])
    test(`should change nothing for a quantity of ${JSON.stringify(qty) ?? qty}`, () => {
      const { patch } = change([row('a', 'Shock', 'box', 2)], m => {
        m.take('a', qty);
        m.move('a', qty, { loc: 'binder' });
        m.add(row('x', 'Opt', 'box'), qty);
      });

      assert.deepEqual(patch.items, { put: [], del: [] });
    });

  test('should change nothing when a card is moved to where it is', () => {
    const { result, patch } = change([row('a', 'Shock', 'box', 2)], m => m.move('a', 2, { loc: 'box' }));

    assert.equal(result, 0);
    assert.deepEqual(patch.items, { put: [], del: [] });
  });

  test('should bring together stacks that become identical', () => {
    const rows = [row('a', 'Shock', 'box', 2, { lang: 'fr' }), row('b', 'Shock', 'box', 1, { lang: 'de' })];

    const { rows: now } = change(rows, m => rows.forEach(r => m.move(r.id, r.qty, { lang: 'en' })));

    assert.deepEqual(places(now), ['3 Shock@box']);
  });

  test('should not ask to delete a row that was never saved', () => {
    const { patch } = change([], m => {
      m.add(row('x', 'Shock', 'box'), 1);
      m.take('new1', 1);
    });

    assert.deepEqual(patch.items, { put: [], del: [] });
  });

  test('should keep every copy through any sequence of moves and changes', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { upTo, pick } = random(seed),
        newId = ids();
      let rows = Array.from({ length: 12 }, (_, n) =>
        row('r' + n, pick(['Shock', 'Opt', 'Island']), pick(['a', 'b', 'c']), 1 + upTo(4), {
          lang: pick(['en', 'fr']),
        }),
      );
      const before = copies(rows);

      for (let step = 0; step < 8; step++) {
        const m = merger(rows, newId);
        for (let n = 0; n < 5; n++)
          m.move(pick(rows).id, upTo(6), pick([{ loc: pick(['a', 'b', 'c']) }, { lang: pick(['en', 'fr']) }]));
        rows = after(rows, m.patch);
      }

      assert.equal(copies(rows), before, `seed ${seed}`);
      assert.ok(
        rows.every(r => Number.isInteger(r.qty) && r.qty > 0),
        `seed ${seed}`,
      );
      assert.equal(new Set(rows.map(r => r.id)).size, rows.length, `seed ${seed}`);
    }
  });
});

describe('byRule', () => {
  const rows = [row('a', 'Shock', 'box', 3), row('b', 'Shock', 'binder', 3), row('c', 'Opt', 'box', 1)];
  const taken = rule => byRule(rows, rule, key).map(([r, q]) => [r.id, q]);

  test('should take every copy by default', () => {
    assert.deepEqual(taken({ rule: 'all' }), [['a', 3], ['b', 3], ['c', 1]]); // prettier-ignore
  });
  test('should take n copies of each card, across locations', () => {
    assert.deepEqual(taken({ rule: 'n', n: '4' }), [['a', 3], ['b', 1], ['c', 1]]); // prettier-ignore
  });
  test('should take what exceeds the number to keep', () => {
    assert.deepEqual(taken({ rule: 'keep', k: '4' }), [['a', 2]]);
    assert.deepEqual(copies(byRule(rows, { rule: 'keep', k: '0' }, key).map(([, qty]) => ({ qty }))), 7);
  });
  test('should take whole copies only, and none when the number is missing', () => {
    assert.deepEqual(taken({ rule: 'n', n: '1.5' }), [['a', 1], ['c', 1]]); // prettier-ignore
    assert.deepEqual(taken({ rule: 'n', n: '' }), []);
    assert.deepEqual(taken({ rule: 'n', n: '-3' }), []);
  });
});

/* What a deck gets, as "row×quantity" lists. */
function served(rows, decks, d = decks[0]) {
  const own = groupBy(rows, key),
    al = allocate(d, decks, k => own.get(k) ?? [], r => r.price); // prettier-ignore
  const text = l => l.map(([r, q]) => `${r.id}×${q}`).join(' ');
  return {
    al,
    of: k => {
      const a = al.get(k);
      return { here: text(a.here), pick: text(a.pick), busy: text(a.busy), miss: a.miss };
    },
  };
}

describe('allocate', () => {
  test('should use the copies stored with the deck, then the cheapest ones in boxes', () => {
    const d = deck('d', [entry('Shock', 4)], { loc: 'deckbox' }),
      rows = [
        row('dear', 'Shock', 'box', 2, { price: 9 }),
        row('cheap', 'Shock', 'binder', 2, { price: 1 }),
        row('in', 'Shock', 'deckbox', 1, { price: 20 }),
      ];

    const { of, al } = served(rows, [d]);

    assert.deepEqual(of('shock'), { here: 'in×1', pick: 'cheap×2 dear×1', busy: '', miss: 0 });
    assert.equal(al.get('shock').inn, 1);
  });

  test('should count together the copies of the main deck and of the sideboard', () => {
    const d = deck('d', [entry('Shock', 3), entry('Shock', 2, 'side'), entry('Shock', 5, 'maybe')]);

    const { of } = served([row('a', 'Shock', 'box', 4)], [d]);

    assert.deepEqual(of('shock'), { here: '', pick: 'a×4', busy: '', miss: 1 });
  });

  test('should tell apart the copies another deck uses', () => {
    const d = deck('d', [entry('Shock', 2)]),
      other = deck('other', [entry('Shock', 2)], { loc: 'deckbox' });

    const { of } = served([row('a', 'Shock', 'deckbox', 2)], [d, other]);

    assert.deepEqual(of('shock'), { here: '', pick: '', busy: 'a×2', miss: 0 });
  });

  test('should let the cards a deck does not need be picked from its box', () => {
    const d = deck('d', [entry('Shock', 3), entry('Opt')]),
      other = deck('other', [entry('Shock', 1)], { loc: 'box' }),
      rows = [row('a', 'Shock', 'box', 3), row('b', 'Opt', 'box', 1)];

    const { of } = served(rows, [d, other]);

    assert.deepEqual(of('shock'), { here: '', pick: 'a×2', busy: 'a×1', miss: 0 });
    assert.deepEqual(of('opt'), { here: '', pick: 'b×1', busy: '', miss: 0 });
  });

  test('should not count one copy for two decks stored together', () => {
    const first = deck('first', [entry('Shock')], { loc: 'box', created: '2026-01-01' }),
      second = deck('second', [entry('Shock')], { loc: 'box', created: '2026-02-01' }),
      rows = [row('a', 'Shock', 'box', 1)];

    const inFirst = served(rows, [first, second], first).of('shock'),
      inSecond = served(rows, [first, second], second).of('shock');

    assert.deepEqual([inFirst.here, inFirst.miss], ['a×1', 0]);
    assert.deepEqual([inSecond.here, inSecond.miss], ['', 1]);
  });

  test('should not reserve anything for a virtual deck', () => {
    const d = deck('d', [entry('Shock')]),
      virtual = deck('virtual', [entry('Shock')]);

    assert.equal(served([row('a', 'Shock', 'box', 1)], [d, virtual]).of('shock').pick, 'a×1');
  });

  test('should report every copy as missing when the card is not owned', () => {
    assert.deepEqual(served([], [deck('d', [entry('Shock', 3)])]).of('shock'), {
      here: '',
      pick: '',
      busy: '',
      miss: 3,
    });
  });

  test('should never promise more copies than there are, whatever the decks', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { upTo, pick } = random(seed),
        names = ['Shock', 'Opt'],
        boxes = ['a', 'b', 'c'],
        rows = Array.from({ length: 6 }, (_, n) =>
          row('r' + n, pick(names), pick(boxes), 1 + upTo(3), { price: upTo(5) }),
        ),
        decks = ['x', 'y', 'z'].map(
          id =>
          deck(id, names.map(n => entry(n, 1 + upTo(4))), { loc: pick([null, ...boxes]) }), // prettier-ignore
        );
      const here = new Map();

      for (const d of decks)
        for (const [k, a] of served(rows, decks, d).al) {
          const parts = [...a.here, ...a.pick, ...a.busy],
            used = groupBy(parts, ([r]) => r.id);
          assert.equal(a.miss + copies(parts.map(([, qty]) => ({ qty }))), a.n, `seed ${seed} ${k}`);
          for (const [id, l] of used)
            assert.ok(copies(l.map(([, qty]) => ({ qty }))) <= rows.find(r => r.id === id).qty, `seed ${seed}`);
          for (const [r, q] of a.here) here.set(r.id, (here.get(r.id) || 0) + q);
        }

      for (const [id, q] of here)
        assert.ok(q <= rows.find(r => r.id === id).qty, `seed ${seed}: ${id} serves two decks`);
    }
  });
});

describe('gather', () => {
  const rows = [row('a', 'Shock', 'box', 3), row('b', 'Opt', 'theirs', 1)],
    d = deck('d', [entry('Shock', 2), entry('Opt')], { loc: 'mine' }),
    other = deck('other', [entry('Opt')], { loc: 'theirs' });

  test('should bring the needed copies, leaving those of other decks', () => {
    const { result, rows: now } = change(rows, m => gather(served(rows, [d, other]).al, m, 'mine', false));

    assert.equal(result, 2);
    assert.deepEqual(places(now), ['1 Opt@theirs', '1 Shock@box', '2 Shock@mine']);
  });
  test('should also take those of other decks when asked to', () => {
    const { result, rows: now } = change(rows, m => gather(served(rows, [d, other]).al, m, 'mine', true));

    assert.equal(result, 3);
    assert.deepEqual(places(now), ['1 Opt@mine', '1 Shock@box', '2 Shock@mine']);
  });
  test('should do nothing more the second time', () => {
    const { rows: now } = change(rows, m => gather(served(rows, [d, other]).al, m, 'mine', true));

    const again = change(now, m => gather(served(now, [d, other]).al, m, 'mine', true));

    assert.equal(again.result, 0);
    assert.deepEqual(places(again.rows), places(now));
  });
});

test('copiesOf should take no more copies than the chosen entries hold', () => {
  const side = entry('Shock', 2, 'side'),
    d = deck('d', [entry('Shock', 3), side, entry('Opt', 1, 'maybe')]),
    { al } = served([row('a', 'Shock', 'box', 5)], [d]);

  assert.deepEqual(copiesOf(al, [side]).map(([r, q]) => [r.id, q]), [['a', 2]]); // prettier-ignore
  assert.equal(copies(copiesOf(al, d.cards).map(([, qty]) => ({ qty }))), 5);
  assert.deepEqual(copiesOf(al, [d.cards[2]]), []);
});

test('copiesOf should share the number wanted between the rows it finds', () => {
  const d = deck('d', [entry('Shock', 4)]),
    { al } = served([row('a', 'Shock', 'box', 2), row('b', 'Shock', 'binder', 2)], [d]);

  assert.equal(copies(copiesOf(al, [entry('Shock', 3)]).map(([, qty]) => ({ qty }))), 3);
});

test('busyDeck should name the deck that needs the card, not another one of the same box', () => {
  const decks = [deck('burn', [entry('Shock')], { loc: 'box' }), deck('blue', [entry('Opt')], { loc: 'box' })];

  assert.equal(busyDeck(decks, 'box', 'opt').id, 'blue');
  assert.equal(busyDeck(decks, 'box', 'opt', decks[1]), null);
  assert.equal(busyDeck(decks, 'binder', 'opt'), null);
});

describe('planImport', () => {
  const NEW = (name, src, rank) => ({ id: 'loc-' + src, name, src, ord: rank });
  const fromFile = (name, qty, fields = {}) => {
    const { id, loc, ...r } = row('', name, '', qty, fields);
    return r;
  };
  const bin = (src, rows, to = '+', on = true) => ({ src, name: src, rows, on, to });
  const plan = (mode, bins, rows) => {
    const p = planImport({ mode, bins }, rows, NEW, ids());
    return { ...p, rows: after(rows, p.patch) };
  };
  const owned = [row('a', 'Shock', 'box', 2), row('b', 'Opt', 'binder', 1)];

  test('add: should add the cards of the file to those already there', () => {
    const p = plan('add', [bin('Box', [fromFile('Shock', 3)], 'box')], owned);

    assert.deepEqual([p.plus, p.minus], [3, 0]);
    assert.deepEqual(places(p.rows), ['1 Opt@binder', '5 Shock@box']);
  });

  test('missing: should add nothing when everything is owned, wherever it is stored', () => {
    const p = plan('missing', [bin('Box', [fromFile('Shock', 2), fromFile('Opt', 1)])], owned);

    assert.deepEqual([p.plus, p.minus, p.patch.locations.put], [0, 0, []]);
    assert.deepEqual(p.rows, owned);
  });

  test('missing: should add only the copies that are missing', () => {
    const p = plan('missing', [bin('Box', [fromFile('Shock', 5)], 'box')], owned);

    assert.equal(p.plus, 3);
    assert.equal(p.absent, 1);
    assert.deepEqual(places(p.rows), ['1 Opt@binder', '5 Shock@box']);
  });

  test('sync: should make the locations of the file identical to it and leave the others', () => {
    const p = plan('sync', [bin('Box', [fromFile('Shock', 1), fromFile('Island', 4)], 'box')], owned);

    assert.deepEqual([p.plus, p.minus], [4, 1]);
    assert.deepEqual(places(p.rows), ['1 Opt@binder', '1 Shock@box', '4 Island@box']);
  });

  test('all: should replace the whole collection', () => {
    const p = plan('all', [bin('Box', [fromFile('Shock', 1)], 'box')], owned);

    assert.deepEqual([p.plus, p.minus], [0, 2]);
    assert.deepEqual(places(p.rows), ['1 Shock@box']);
  });

  for (const mode of ['missing', 'sync', 'all'])
    test(`${mode}: should change nothing when the same file is imported again`, () => {
      const file = [bin('Box', [fromFile('Shock', 2), fromFile('Shock', 1), fromFile('Opt', 1)], 'box')],
        first = plan(mode, file, []);

      const again = plan(mode, file, first.rows);

      assert.deepEqual([again.plus, again.minus], [0, 0]);
      assert.deepEqual(places(again.rows), places(first.rows));
    });

  for (const mode of ['add', 'missing', 'sync', 'all'])
    test(`${mode}: should store as one row a card listed on several lines`, () => {
      const p = plan(mode, [bin('Box', [fromFile('Shock', 1), fromFile('Shock', 2)], 'box')], []);

      assert.deepEqual(places(p.rows), ['3 Shock@box']);
      assert.equal(p.rows.length, 1);
    });

  test('sync: should merge rows that were saved twice instead of keeping both', () => {
    const twice = [row('a', 'Shock', 'box', 2), row('a2', 'Shock', 'box', 2)];

    const p = plan('sync', [bin('Box', [fromFile('Shock', 2)], 'box')], twice);

    assert.deepEqual(places(p.rows), ['2 Shock@box']);
  });

  test('sync: should keep the known price when the file has none', () => {
    const p = plan('sync', [bin('Box', [fromFile('Shock', 2, { price: null })], 'box')], owned);

    assert.equal(p.rows.find(r => r.id === 'a').price, 1);
    assert.deepEqual(p.patch.items.put, []);
  });

  test('should create one location per binder, and none for binders left out or already known', () => {
    const p = plan(
      'add',
      [bin('A', [fromFile('Shock', 1)]), bin('B', [fromFile('Opt', 1)]), bin('C', [fromFile('Opt', 1)], '+', false)],
      owned,
    );

    assert.deepEqual(p.patch.locations.put.map(l => [l.id, l.ord]), [['loc-A', 0], ['loc-B', 1]]); // prettier-ignore
    assert.equal(p.plus, 2);
  });

  test('should announce exactly what the patch does', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { upTo, pick } = random(seed),
        names = ['Shock', 'Opt', 'Island'],
        rows = Array.from({ length: 5 }, (_, n) => row('r' + n, pick(names), pick(['box', 'binder']), 1 + upTo(3))),
        bins = ['A', 'B'].map(src =>
          bin(
            src,
            Array.from({ length: 3 }, () => fromFile(pick(names), 1 + upTo(3))),
            pick(['+', 'box']),
          ),
        );
      for (const mode of ['add', 'missing', 'sync', 'all']) {
        const p = plan(mode, bins, rows);

        assert.equal(copies(p.rows), copies(rows) + p.plus - p.minus, `seed ${seed} ${mode}`);
      }
    }
  });
});

test('importedTwice should count the cards of the file that were moved elsewhere since', () => {
  const file = [{ on: true, to: 'box', rows: [row('', 'Shock', '', 2)] }];

  assert.equal(importedTwice(file, [row('a', 'Shock', 'box', 2)]), 0);
  assert.equal(importedTwice(file, [row('a', 'Shock', 'box', 1), row('b', 'Shock', 'deckbox', 1)]), 1);
});

test('binLocation should prefer the binder a location comes from to one with the same name', () => {
  const locations = [
    { id: 'namesake', name: 'Red' },
    { id: 'renamed', name: 'Red box', src: 'Red' },
  ];

  assert.equal(binLocation('Red', locations), 'renamed');
  assert.equal(binLocation('Red box', locations), 'renamed');
  assert.equal(binLocation('Blue', locations), '+');
});

test('same should ignore how a flag is written', () => {
  assert.equal(same(row('a', 'Shock', 'x', 1, { signed: 0 })), same(row('b', 'Shock', 'y', 3, { signed: false })));
});
