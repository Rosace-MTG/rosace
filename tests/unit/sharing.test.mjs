/* Who uses which copy: lending, decks that change, shopping. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocate, gather, granted, groupBy, leftovers, likelyBox, merger, planImport, putAway, shopping, storeAt, usedBy,
} from '../../app/public/collection.js'; // prettier-ignore
import { after, copies, deck, entry, ids, random, row } from '../helpers/builders.mjs';

const key = i => i.name.toLowerCase(),
  price = i => i.price,
  owned = rows => k => rows.filter(i => key(i) === k),
  served = (rows, decks, d = decks[0]) => allocate(d, decks, owned(rows), price),
  pairs = l => l.map(([i, q]) => `${i.id}×${q}`).join(),
  places = rows => rows.map(i => `${i.qty} ${i.name}@${i.loc}${i.lent ? '→' + i.lent : ''}`).sort();
const newId = ids();
const change = (rows, act) => {
  const m = merger(rows, newId);
  act(m);
  return after(rows, m.patch);
};

describe('cards that are lent', () => {
  test('should be neither available nor missing', () => {
    const rows = [row('a', 'Shock', 'box', 2, { lent: 'Léa' }), row('b', 'Shock', 'box', 1)],
      a = served(rows, [deck('d', [entry('Shock', 4)])]).get('shock');

    assert.deepEqual([pairs(a.pick), pairs(a.lent), a.miss], ['b×1', 'a×2', 1]);
  });
  test('should not be taken when assembling a deck', () => {
    const rows = [row('a', 'Shock', 'box', 2, { lent: 'Léa' })];

    const now = change(rows, m => gather(served(rows, [deck('d', [entry('Shock', 2)])]), m, 'mine', true));

    assert.deepEqual(places(now), ['2 Shock@box→Léa']);
  });
  test('should still belong to the deck whose box they left', () => {
    const rows = [row('a', 'Shock', 'theirs', 1, { lent: 'Léa' })],
      decks = [deck('d', [entry('Shock')]), deck('other', [entry('Shock')], { loc: 'theirs' })];

    assert.equal(served(rows, decks).get('shock').miss, 1);
    assert.equal(pairs(served(rows, decks, decks[1]).get('shock').lent), 'a×1');
  });
  test('should stack again with the others once they are back', () => {
    const rows = [row('a', 'Shock', 'box', 3)],
      lent = change(rows, m => m.move('a', 1, { lent: 'Léa', lentat: '2026-01-01' })),
      { id } = lent.find(i => i.lent);

    const back = change(lent, m => m.move(id, 1, { lent: null, lentat: null }));

    assert.deepEqual(places(lent), ['1 Shock@box→Léa', '2 Shock@box']);
    assert.deepEqual(back, rows);
  });
  test('should stay lent when the location is updated from a file', () => {
    const rows = [
        row('a', 'Shock', 'box', 2),
        row('b', 'Shock', 'box', 1, { lent: 'Léa' }),
        row('c', 'Opt', 'box', 1, { lent: 'Léa' }),
      ],
      line = (name, qty) => row('x', name, 'x', qty),
      sync = l => {
        const p = planImport({ mode: 'sync', bins: [{ src: 'Box', name: 'Box', rows: l, on: true, to: 'box' }] }, rows, null, ids()); // prettier-ignore
        return [places(after(rows, p.patch)), p.plus, p.minus];
      };

    assert.deepEqual(sync([line('Shock', 3), line('Opt', 1)]), [places(rows), 0, 0]);
    assert.deepEqual(sync([line('Shock', 4), line('Opt', 1)]), [['1 Opt@box→Léa', '1 Shock@box→Léa', '3 Shock@box'], 1, 0]); // prettier-ignore
    assert.deepEqual(sync([line('Shock', 1)]), [['1 Shock@box→Léa'], 0, 3]);
  });
});

describe('usedBy', () => {
  const uses = (decks, rows) =>
    Object.fromEntries([...usedBy(decks, rows, key, price)].map(([id, l]) => [id, l.map(u => u.deck.id + u.q).join()]));

  test('should reserve only what the decks stored there need', () => {
    const rows = [row('a', 'Shock', 'box', 4), row('b', 'Opt', 'box', 1), row('c', 'Shock', 'away', 1)],
      decks = [
        deck('d', [entry('Shock', 2)], { loc: 'box', created: '2026-01-01' }),
        deck('e', [entry('Shock', 1), entry('Opt', 1, 'maybe')], { loc: 'box', created: '2026-01-02' }),
        deck('virtual', [entry('Shock', 9)]),
      ];

    assert.deepEqual(uses(decks, rows), { a: 'd2,e1' });
  });
  test('should never use more copies than a row has', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { upTo, pick } = random(seed),
        rows = Array.from({ length: 5 }, (_, n) => row('r' + n, pick(['A', 'B']), pick(['x', 'y']), 1 + upTo(3), { price: upTo(4), lent: pick([null, 'Léa']) })), // prettier-ignore
        decks = ['1', '2', '3'].map(id => deck(id, [entry('A', 1 + upTo(4)), entry('B', 1 + upTo(4))], { loc: pick(['x', 'y']) })); // prettier-ignore

      for (const [id, l] of usedBy(decks, rows, key, price))
        assert.ok(l.reduce((n, u) => n + u.q, 0) <= rows.find(r => r.id === id).qty, `seed ${seed}`);
    }
  });
});

describe('a deck that changes', () => {
  const d = deck('d', [entry('Shock', 2), entry('Elf'), entry('Boss'), entry('Opt', 1, 'maybe')], { loc: 'mine' });

  test('should tell which cards of its box left the list', () => {
    const rows = [
      row('a', 'Shock', 'mine', 3), row('b', 'Opt', 'mine'), row('c', 'Duress', 'mine'),
      row('e', 'Elf', 'mine'), row('f', 'Boss', 'mine'), row('g', 'Duress', 'box'),
    ]; // prettier-ignore

    assert.equal(pairs(leftovers(d, [d], rows, key)), 'a×1,c×1');
  });
  test('should not count the cards of another deck stored there', () => {
    const other = deck('other', [entry('Duress')], { loc: 'mine' });

    assert.deepEqual(leftovers(d, [d, other], [row('c', 'Duress', 'mine'), row('a', 'Shock', 'mine', 2)], key), []);
  });
  test('should not ask to empty a box that mostly holds something else', () => {
    assert.deepEqual(leftovers(d, [d], [row('a', 'Shock', 'mine', 2), row('c', 'Duress', 'mine', 30)], key), []);
    assert.deepEqual(leftovers({ ...d, loc: null }, [d], [row('a', 'Duress', 'mine')], key), []);
  });

  const boxes = new Set(['mine', 'theirs']),
    places3 = new Set(['mine', 'theirs', 'box', 'binder']);
  test('should give each card back to where it came from', () => {
    const rows = [row('a', 'Shock', 'box', 2), row('b', 'Elf', 'binder', 1), row('c', 'Boss', 'mine', 1)],
      built = change(rows, m => gather(served(rows, [{ ...d, loc: 'mine' }]), m, 'mine', false));

    const undone = change(built, m => putAway(built.map(i => [i, i.qty]), m, { back: true, loc: 'theirs', boxes, places: places3 })); // prettier-ignore

    assert.deepEqual(places(built), ['1 Boss@mine', '1 Elf@mine', '2 Shock@mine']);
    assert.deepEqual(places(undone), ['1 Boss@theirs', '1 Elf@binder', '2 Shock@box']);
    assert.equal(undone.find(i => i.name === 'Shock').home, null);
  });
  test('should put a card elsewhere when the place it came from is gone', () => {
    const rows = [row('a', 'Shock', 'mine', 1, { home: 'gone' }), row('b', 'Elf', 'mine', 1)],
      put = loc => places(change(rows, m => putAway(rows.map(i => [i, 1]), m, { back: true, loc, boxes, places: places3 }))); // prettier-ignore

    assert.deepEqual(put('box'), ['1 Elf@box', '1 Shock@box']);
    assert.deepEqual(put(''), places(rows));
  });
  test('should remember the first place of a card that goes from deck to deck', () => {
    const a = { ...row('a', 'Shock', 'box'), ...storeAt(row('a', 'Shock', 'box'), 'mine', boxes) },
      b = { ...a, ...storeAt(a, 'theirs', boxes) };

    assert.deepEqual([a.home, b.home], ['box', 'box']);
    assert.equal(storeAt(b, 'binder', boxes).home, null);
    assert.equal(storeAt({ ...b, home: 'mine' }, 'mine', boxes).home, 'theirs');
  });
  test('should not make two stacks of the same card because they came from different places', () => {
    const rows = [row('a', 'Shock', 'box', 1), row('b', 'Shock', 'binder', 1)];

    const now = change(rows, m => gather(served(rows, [deck('d', [entry('Shock', 2)], { loc: 'mine' })]), m, 'mine'));

    assert.deepEqual(places(now), ['2 Shock@mine']);
  });
});

describe('likelyBox', () => {
  const names = 'abcdefghijkl'.split(''),
    list = deck('d', names.map(n => entry(n))), // prettier-ignore
    rows = (n, loc) => names.slice(0, n).map(x => row(loc + x, x, loc));

  test('should find the box imported with the deck, even if a few cards are missing', () => {
    assert.deepEqual(likelyBox(list, [list], [...rows(4, 'other'), ...rows(9, 'box')], key), { loc: 'box', n: 9 });
  });
  test('should not guess from a few cards, from a large box or from the box of another deck', () => {
    const taken = deck('e', [], { loc: 'box' });

    assert.equal(likelyBox(list, [list], rows(5, 'box'), key), null);
    assert.equal(likelyBox(list, [list], [...rows(12, 'box'), row('z', 'zz', 'box', 20)], key), null);
    assert.equal(likelyBox(list, [list, taken], rows(12, 'box'), key), null);
    assert.equal(likelyBox({ ...list, loc: 'x' }, [list], rows(12, 'box'), key), null);
    assert.equal(likelyBox(deck('s', [entry('a')]), [], rows(1, 'box'), key), null);
  });
});

describe('shopping', () => {
  const buy = (decks, rows, more = {}) =>
    Object.fromEntries(
      shopping({ chosen: decks, decks, owned: owned(rows), price, ...more }).map(x => [x.k, `${x.q} for ${x.decks.map(d => d.deck.id)}`]), // prettier-ignore
    );
  const a = deck('a', [entry('Shock', 2), entry('Opt')]),
    b = deck('b', [entry('Shock', 3), entry('Elf', 1, 'maybe')]);

  test('should buy for the most demanding deck when they are played in turn', () => {
    assert.deepEqual(buy([a, b], [row('x', 'Shock', 'box', 1)]), { shock: '2 for a,b', opt: '1 for a' });
  });
  test('should buy a copy for each deck when they stay assembled', () => {
    assert.deepEqual(buy([a, b], [row('x', 'Shock', 'box', 1)], { apart: true }), { shock: '4 for a,b', opt: '1 for a' }); // prettier-ignore
    assert.deepEqual(buy([a, b], [row('x', 'Shock', 'box', 5), row('y', 'Opt', 'box')], { apart: true }), {});
  });
  test('should leave to a deck that is not chosen the copies it is assembled with', () => {
    const other = deck('other', [entry('Opt')], { loc: 'theirs' }),
      l = shopping({ chosen: [a], decks: [a, other], owned: owned([row('y', 'Opt', 'theirs'), row('x', 'Shock', 'box', 2)]), price, apart: true }); // prettier-ignore

    assert.deepEqual(l.map(x => [x.k, x.q]), [['opt', 1]]); // prettier-ignore
  });
  test('should not buy twice a card that is both wished for and needed', () => {
    const wish = (k, q) => ({ id: 'w' + k, k, n: k, q });

    assert.deepEqual(buy([a], [], { wishes: [wish('opt', 1), wish('elf', 2)] }), {
      shock: '2 for a',
      opt: '1 for a',
      elf: '2 for ',
    });
  });
  test('should not buy again a card that is lent', () => {
    assert.deepEqual(buy([a], [row('x', 'Shock', 'box', 2, { lent: 'Léa' }), row('y', 'Opt', 'box')]), {});
  });
});

test('granted should cross out the wishes that came in', () => {
  const wishes = [{ id: '1', k: 'shock', n: 'Shock', q: 3 }, { id: '2', k: 'opt', n: 'Opt', q: 1 }]; // prettier-ignore

  assert.deepEqual(
    granted(wishes, [
      { k: 'shock', q: 1 },
      { k: 'opt', q: 4 },
      { k: 'elf', q: 1 },
    ]),
    {
      put: [{ ...wishes[0], q: 2 }],
      del: ['2'],
    },
  );
  assert.deepEqual(
    granted(wishes, [
      { k: 'shock', q: 1 },
      { k: 'shock', q: 2 },
    ]),
    { put: [], del: ['1'] },
  );
  assert.equal(granted(wishes, [{ k: 'elf', q: 1 }]), null);
});

test('lending, assembling and putting away should never create nor lose a card', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { upTo, pick } = random(seed),
      locs = ['box', 'binder', 'mine', 'theirs'],
      boxes = new Set(['mine', 'theirs']);
    let rows = Array.from({ length: 8 }, (_, n) => row('r' + n, pick(['Shock', 'Opt', 'Elf']), 'box', 1 + upTo(3), { num: 'n' + n })); // prettier-ignore
    const total = copies(rows),
      decks = ['mine', 'theirs'].map(loc => deck(loc, [entry('Shock', 1 + upTo(3)), entry('Elf', 1 + upTo(3))], { loc })); // prettier-ignore

    for (let step = 0; step < 12; step++) {
      const d = pick(decks),
        i = pick(rows);
      rows = change(rows, m =>
        pick([
          () => m.move(i.id, 1 + upTo(3), { lent: pick([null, 'Léa', 'Tom']) }),
          () => gather(served(rows, decks, d), m, d.loc, upTo(2) > 0),
          () => putAway(leftovers(d, decks, rows, key), m, { back: true, loc: pick(['', 'binder']), boxes, places: new Set(locs) }), // prettier-ignore
          () => m.move(i.id, i.qty, storeAt(i, pick(locs), boxes)),
        ])(),
      );
      assert.equal(copies(rows), total, `seed ${seed} step ${step}`);
      assert.equal(groupBy(rows, r => [r.loc, r.num, r.lent].join()).size, rows.length, `seed ${seed}: twice`);
    }
  }
});
