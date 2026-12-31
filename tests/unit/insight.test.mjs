import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { bracketOf, dayOf, findByName, priceMoves, shuffle, tokensOf } from '../../app/public/insight.js';
import { entry, listed, row } from '../helpers/builders.mjs';

const price = i => i.price;

describe('priceMoves', () => {
  const moves = (rows, past) => priceMoves(rows, price, past);

  test('should tell what went up and down, the largest change first', () => {
    const { total, moves: l } = moves(
      [row('a', 'Shock', 'box', 2, { price: 3 }), row('b', 'Opt', 'box', 1, { price: 10 })],
      { 's-Shock': { normal: 2 }, 's-Opt': { normal: 15 } },
    );

    assert.equal(total, -3);
    assert.deepEqual(l.map(m => [m.item.name, m.qty, m.from, m.to]), [['Opt', 1, 15, 10], ['Shock', 2, 2, 3]]); // prettier-ignore
  });
  test('should leave out small changes, but count them in the total', () => {
    const rows = [row('a', 'Shock', 'box', 10, { price: 0.3 }), row('b', 'Opt', 'box', 1, { price: 101 })],
      { total, moves: l } = moves(rows, { 's-Shock': { normal: 0.1 }, 's-Opt': { normal: 100 } });

    assert.deepEqual(l, []);
    assert.ok(Math.abs(total - 3) < 1e-9);
  });
  test('should not take a new card or an unknown price for a rise', () => {
    const rows = [row('a', 'Shock', 'box', 1, { price: 9 }), row('b', 'Opt', 'box', 1, { price: 0 })];

    assert.deepEqual(moves(rows, { 's-Opt': { normal: 5 } }), { total: 0, moves: [] });
    assert.deepEqual(moves(rows, null), { total: 0, moves: [] });
  });
  test('should follow each finish on its own', () => {
    const rows = [row('a', 'Shock', 'box', 1, { price: 1 }), row('b', 'Shock', 'box', 1, { price: 9, foil: 'foil' })];

    const { moves: l } = moves(rows, dayOf([rows[0], { ...rows[1], price: 4 }], price, '2026-01-01').prices);

    assert.deepEqual(l.map(m => [m.item.id, m.from, m.to]), [['b', 4, 9]]); // prettier-ignore
  });
});

test('dayOf should count every copy', () => {
  const d = dayOf([row('a', 'Shock', 'box', 3, { price: 0.1 }), row('b', 'Opt', 'box')], price, '2026-01-01');

  assert.deepEqual([d.worth, d.copies], [1.3, 4]);
});

describe('findByName', () => {
  const entries = ['Counterspell', 'Mana Drain', 'The Countess', 'Remand', 'Drain Life', 'Lim-Dûl'].map(n => ({
      names: [n],
    })),
    find = (q, max = 9) => findByName(q, entries, max).map(e => e.names[0]);

  test('should give the closest names first', () => {
    assert.deepEqual(find('count'), ['Counterspell', 'The Countess']);
    assert.deepEqual(find('drain'), ['Drain Life', 'Mana Drain']);
    assert.deepEqual(find('man'), ['Mana Drain', 'Remand']);
  });
  test('should accept words in any order, without accents', () => {
    assert.deepEqual(find('drain mana'), ['Mana Drain']);
    assert.deepEqual(find('DUL'), ['Lim-Dûl']);
  });
  test('should look at every name of a card and skip those it does not have', () => {
    assert.equal(findByName('choc', [{ names: ['Shock', undefined, 'Choc'] }], 5).length, 1);
  });
  test('should give nothing for nothing, and no more than asked', () => {
    assert.deepEqual(find('  '), []);
    assert.deepEqual(find('zzz'), []);
    assert.equal(find('n', 2).length, 2);
  });
});

test('bracketOf should follow the number of Game Changers', () => {
  assert.deepEqual([0, 1, 3, 4, 12].map(bracketOf), [1, 3, 3, 4, 4]);
});

describe('shuffle', () => {
  const cards = [entry('Island', 5), entry('Shock', 2), entry('Opt')];

  test('should keep every copy', () => {
    const out = shuffle(cards, () => 0.5);

    assert.equal(out.length, 8);
    for (const c of cards) assert.equal(out.filter(x => x === c).length, c.q);
  });
  test('should reach the first and the last card at the ends of the random range', () => {
    assert.equal(shuffle(cards, () => 0).length, 8);
    assert.ok(shuffle(cards, () => 0.999999).every(Boolean));
    assert.equal(listed(cards), '5 Island[main], 2 Shock[main], 1 Opt[main]');
  });
  test('should give nothing for an empty deck', () =>
    assert.deepEqual(
      shuffle([], () => 0),
      [],
    ));
});

test('tokensOf should list each token once, with the cards that make it', () => {
  const human = { n: 'Human', t: 'Token Creature — Human' },
    treasure = { n: 'Treasure', t: 'Token Artifact — Treasure' };

  const l = tokensOf([
    { card: 'A', tokens: [human, treasure] },
    { card: 'B', tokens: [treasure, treasure] },
    { card: 'C', tokens: undefined },
  ]);

  assert.deepEqual(l.map(x => [x.n, x.by]), [['Treasure', ['A', 'B']], ['Human', ['A']]]); // prettier-ignore
});
