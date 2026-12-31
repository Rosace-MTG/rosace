import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findThemes,
  firstView,
  linkCards,
  missingPieces,
  nameQueries,
  pickSeeds,
  score,
  suggestible,
} from '../../app/public/suggest.js';

const creature = (type, x = '') => ({ n: 'x', t: `Creature — ${type}`, x }),
  many = (n, c) => Array.from({ length: n }, () => c),
  names = (...a) => findThemes(...a).map(t => t.name);

test('finds the creature type of a deck', () => {
  assert.deepEqual(names(many(9, creature('Elf Druid'))), ['Elfes', 'Druides']);
  assert.deepEqual(names(many(7, creature('Elf'))), []);
  assert.deepEqual(names(many(12, creature('Human'))), []); // By chance
  assert.deepEqual(names([...many(8, creature('Elf')), ...many(30, creature('Bear'))]), ['Bear']); // Too small a share
});
test('trusts what the commander asks for', () => {
  const adeliz = { n: 'Adeliz', t: 'Legendary Creature — Human Wizard', x: 'Wizards you control get +1/+1.' };
  assert.deepEqual(names(many(3, creature('Wizard')), [adeliz]), ['Sorciers']);
  assert.deepEqual(names(many(3, creature('Human')), [adeliz]), []);
});
test('finds mechanics, reminder text aside', () => {
  const counter = { n: 'x', t: 'Sorcery', x: 'Put a +1/+1 counter on target creature.' };
  assert.deepEqual(names(many(8, counter)), ['Marqueurs +1/+1']);
  assert.deepEqual(names(many(8, { ...counter, x: 'Evolve (Put a +1/+1 counter on this.)' })), []);
});
test('matches whole words only', () => {
  const [elves] = findThemes(many(9, creature('Elf')));
  assert.equal(elves.test({ t: 'Sorcery', x: 'Elves you control get +1/+1.' }), true);
  assert.equal(elves.test({ t: 'Sorcery', x: 'It deals damage to itself.' }), false);
  assert.equal(elves.q, String.raw`(t:elf or o:/\b(elf|elves)\b/)`);
});
test('splits searches by name to fit in a request', () => {
  const list = Array.from({ length: 80 }, (_, i) => `Some Card Number ${i}`),
    queries = nameQueries('otag:ramp', list);
  assert.ok(queries.length > 1 && queries.every(q => q.length <= 1000));
  assert.equal(queries.join(' ').match(/!"/g).length, 80);
  assert.deepEqual(nameQueries('otag:ramp', ['Fire // Ice']), ['otag:ramp (!"Fire")']);
  assert.deepEqual(nameQueries('otag:ramp', []), []);
});
const legal = { t: 'Creature', x: '', ci: [], leg: ['commander', 'modern'] };
test('only proposes cards that the deck may play', () => {
  const ok = (c, format = 'commander', identity = ['U', 'R']) => suggestible({ ...legal, ...c }, format, identity);
  assert.equal(ok({}), true);
  assert.equal(ok({ ci: ['U'] }), true);
  assert.equal(ok({ ci: ['U', 'G'] }), false);
  assert.equal(ok({ leg: ['modern'], ban: ['commander'] }), false);
  assert.equal(ok({ leg: undefined }), false);
  assert.equal(ok({ ci: undefined }), false);
  assert.equal(ok({ ci: ['G'] }, 'commander', []), false); // Colorless commander
  assert.equal(ok({ ci: ['G'] }, 'commander', null), true); // Any color
  assert.equal(ok({ ci: ['G'] }, 'modern', ['U']), false);
  assert.equal(ok({ ci: ['G'], leg: [] }, 'casual', null), true);
  assert.equal(ok({ t: 'Basic Land — Island' }), false);
});
test('proposes the others when asked to', () => {
  assert.equal(suggestible({ ...legal, ci: ['G'], leg: [], ban: ['commander'] }, 'commander', ['U'], false), true);
  assert.equal(suggestible({ ...legal, t: 'Basic Land — Island' }, 'commander', ['U'], false), false);
});
test('picks the cards that say most about a deck', () => {
  const elf = { n: 'Elf', t: 'Creature — Elf', x: '', rk: 4000 },
    list = [{ n: 'Sol Ring', rk: 1 }, { n: 'Rare', rk: 9000 }, { n: 'Known', rk: 500 }, elf],
    themes = [{ test: c => /Elf/.test(c.t) }];
  assert.deepEqual(
    pickSeeds(list, themes).map(c => c.n),
    ['Elf', 'Known', 'Rare'],
  );
  assert.deepEqual(
    pickSeeds([list[0]], []).map(c => c.n),
    ['Sol Ring'],
  );
});
test('links cards played together more than by chance', () => {
  const links = linkCards([
    {
      seed: 'A',
      cards: [
        { n: 'Sol Ring', rate: 0.9, lift: 1 },
        { n: 'Both', rate: 0.4, lift: 4 },
      ],
    },
    {
      seed: 'B',
      cards: [
        { n: 'Both', rate: 0.5, lift: 8 },
        { n: 'One', rate: 0.5, lift: 8 },
      ],
    },
  ]);
  assert.deepEqual([...links.keys()], ['Both', 'One']);
  assert.deepEqual(links.get('Both').seeds, ['B', 'A']);
  assert.ok(links.get('Both').value > links.get('One').value);
});
test('finds the card that completes a combo', () => {
  const combo = (id, cards, pop = 1, leads = []) => ({ id, cards, pop, leads }),
    has = n => ['A', 'B'].includes(n),
    list = [combo(1, ['A', 'X']), combo(2, ['A', 'B', 'X'], 9), combo(3, ['A', 'X', 'Y']), combo(4, ['A', 'B'])];
  const found = missingPieces(list, has, []);
  assert.deepEqual(
    [...found].map(([n, l]) => [n, l.map(c => c.id)]),
    [['X', [2, 1]]],
  );
  const led = [combo(5, ['A', 'Z'], 1, ['Z'])];
  assert.equal(missingPieces(led, has, ['A']).size, 0);
  assert.equal(missingPieces(led, has, []).size, 1);
});
test('leaves out lands that fetch other colors', () => {
  const delta = { ...legal, t: 'Land', x: 'Search your library for an Island or Swamp card.' };
  assert.equal(suggestible(delta, 'commander', ['U', 'B']), true);
  assert.equal(suggestible(delta, 'commander', ['U', 'R']), false);
  assert.equal(suggestible(delta, 'modern', null), true);
  assert.equal(suggestible({ ...legal, x: 'Swampwalk. Swamp' }, 'commander', ['R']), true);
});
test('ranks what is played with the commander first', () => {
  const rare = score({}, { rate: 0.05, syn: 0.02 }),
    staple = score({ rk: 1 });
  assert.ok(rare > staple && staple > score({ rk: 500 }) && score({ rk: 500 }) > score({}));
  assert.ok(score({}, { rate: 0.4, syn: 0.3 }) > score({}, { rate: 0.5, syn: -0.2 }));
});
test('starts with what helps most', () => {
  const roles = [
      { k: 'land', n: 36, goal: 37 },
      { k: 'draw', n: 3, goal: 10 },
    ],
    base = { roles, themes: [], usual: true, together: true, size: 100, spells: 60 };
  assert.equal(firstView(base), 'draw');
  assert.equal(firstView({ ...base, size: 20, spells: 8 }), 'together');
  assert.equal(firstView({ ...base, size: 2, spells: 1 }), 'usual');
  assert.equal(firstView({ ...base, size: 2, spells: 2, usual: false }), 'together');
  const alone = { roles: [], themes: [], usual: false, together: false, size: 60, spells: 20 };
  assert.equal(firstView({ ...alone, themes: [{ k: 'Elf' }] }), 'theme:Elf');
  assert.equal(firstView(alone), null);
});
