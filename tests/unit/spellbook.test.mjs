import test from 'node:test';
import assert from 'node:assert/strict';
import { cardCombos, findCombos, readCombos } from '../../app/spellbook.mjs';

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
test('looks for the combos of a card', async () => {
  const real = globalThis.fetch,
    asked = [];
  globalThis.fetch = async url => {
    asked.push(new URL(url));
    return asked.length > 1 ? new Response('', { status: 500 }) : Response.json({ results: [combo('1', 'A', 'B')] });
  };
  try {
    assert.deepEqual((await cardCombos('Say "A"'))[0].cards, ['A', 'B']);
    await cardCombos('Say "A"');
    await assert.rejects(cardCombos('Other'));
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(asked.length, 2);
  assert.equal(asked[0].searchParams.get('q'), 'card="Say A"');
});
