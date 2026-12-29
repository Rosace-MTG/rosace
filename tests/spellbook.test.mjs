import test from 'node:test';
import assert from 'node:assert/strict';
import { findCombos, readCombos } from '../app/spellbook.mjs';

const combo = (id, ...names) => ({
  id,
  uses: names.map(name => ({ card: { name }, mustBeCommander: name === 'Lead' })),
  requires: [{ template: { name: 'A sacrifice outlet' } }],
  produces: [{ feature: { name: 'Infinite mana' } }],
  popularity: 12,
});

test('keeps what matters in a combo', () => {
  const { have, near } = readCombos({ included: [combo('1', 'A', 'Lead')], almostIncluded: [], extra: 1 });
  assert.deepEqual(have, [
    { id: '1', cards: ['A', 'Lead'], leads: ['Lead'], also: ['A sacrifice outlet'], gives: ['Infinite mana'], pop: 12 },
  ]);
  assert.deepEqual(near, []);
});
test('lists a combo once, colors aside', () => {
  const x = combo('1', 'A');
  assert.equal(readCombos({ almostIncluded: [x], almostIncludedByAddingColors: [x, combo('2', 'B')] }).near.length, 2);
  assert.deepEqual(readCombos(undefined), { have: [], near: [] });
});
test('sends the deck, once', async () => {
  const real = globalThis.fetch,
    sent = [];
  globalThis.fetch = async (url, o) => {
    sent.push(JSON.parse(o.body));
    return Response.json({ results: { included: [combo('1', 'A')] } });
  };
  try {
    await findCombos({ commanders: ['L'], cards: ['B', 'A', 'A'] });
    assert.equal((await findCombos({ commanders: ['L'], cards: ['A', 'B'] })).have.length, 1);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(sent, [
    {
      commanders: [{ card: 'L', quantity: 1 }],
      main: [
        { card: 'A', quantity: 1 },
        { card: 'B', quantity: 1 },
      ],
    },
  ]);
});
