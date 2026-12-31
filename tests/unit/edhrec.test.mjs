import test from 'node:test';
import assert from 'node:assert/strict';
import { cardPages, commanderPage, readPage, slugOf } from '../../app/edhrec.mjs';

const card = (name, num_decks, potential_decks, synergy) => ({ name, num_decks, potential_decks, synergy });
const page = (...cardviews) => ({
  container: { json_dict: { card: { num_decks: 200 }, cardlists: [{ tag: 'topcards', cardviews }] } },
});
/* Replaces the network with the given pages, and lists the requests. */
async function withPages(pages, run) {
  const real = globalThis.fetch,
    asked = [];
  globalThis.fetch = async url => {
    const slug = /(?:commanders|cards)\/(.+)\.json$/.exec(url)[1];
    asked.push(slug);
    const p = pages[slug] ?? 403;
    return typeof p === 'number' ? new Response('', { status: p }) : Response.json(p);
  };
  try {
    return [await run(), asked];
  } finally {
    globalThis.fetch = real;
  }
}

test('writes names the way EDHREC does', () => {
  assert.equal(slugOf("Sythis, Harvest's Hand"), 'sythis-harvests-hand');
  assert.equal(slugOf('Lim-Dûl the Necromancer'), 'lim-dul-the-necromancer');
  assert.equal(slugOf('Esika, God of the Tree // The Prismatic Bridge'), 'esika-god-of-the-tree');
  assert.equal(slugOf('../../x?y'), 'xy');
});
test('keeps the share of decks and the synergy, and skips broken entries', () => {
  const p = readPage(page(card('Opt', 50, 200, 0.1), card('Bad', 1, 0, 0), {}), 'x');
  assert.deepEqual(p, { slug: 'x', decks: 200, cards: [{ n: 'Opt', rate: 0.25, syn: 0.1, lift: 0 }] });
  assert.equal(readPage({ something: 'else' }, 'x'), null);
});
test('finds partners in either order, and asks only once', async () => {
  const [p, asked] = await withPages({ 'tymna-b-thrasios-a': page(card('Opt', 1, 2, 0)) }, async () => {
    await commanderPage(['Tymna B', 'Thrasios A']);
    return commanderPage(['Thrasios A', 'Tymna B']);
  });
  assert.equal(p.cards.length, 1);
  assert.deepEqual(asked, ['thrasios-a-tymna-b', 'tymna-b-thrasios-a']);
});
test('follows a redirect once, to a commander only', async () => {
  const [p] = await withPages({ old: { redirect: '/commanders/new' }, new: page(card('Opt', 1, 2, 0)) }, () =>
    commanderPage(['Old']),
  );
  assert.equal(p.slug, 'new');
  const [none, asked] = await withPages({ odd: { redirect: 'https://example.com/' } }, () => commanderPage(['Odd']));
  assert.equal(none, null);
  assert.deepEqual(asked, ['odd']);
});
test('tells an unknown commander from an outage', async () => {
  assert.equal((await withPages({}, () => commanderPage(['Nobody'])))[0], null);
  await assert.rejects(withPages({ down: 500 }, () => commanderPage(['Down'])));
});
test('reads the pages of cards, whatever happens to some of them', async () => {
  const known = page(card('Opt', 1, 2, 0));
  known.container.json_dict.cardlists.unshift({ tag: 'topcommanders', cardviews: [card('Some Commander', 1, 2, 0)] });
  const [pages, asked] = await withPages({ shock: known, broken: 500 }, () =>
    cardPages(['Shock', 'Nothing', 'Broken']),
  );
  assert.deepEqual(
    pages[0].cards.map(c => c.n),
    ['Opt'],
  );
  assert.deepEqual([pages[1], pages[2]], [null, null]);
  assert.equal(asked.length, 3);
  await assert.rejects(withPages({ broken: 500 }, () => cardPages(['Broken'])));
});
