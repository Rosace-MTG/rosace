import test from 'node:test';
import assert from 'node:assert/strict';
import { findThemes, firstView, nameQueries, score, suggestible } from '../app/public/suggest.js';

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
  assert.equal(ok({}, 'commander', null), false); // Colors not known yet
  assert.equal(ok({ ci: ['G'] }, 'modern', null), true);
  assert.equal(ok({ ci: ['G'], leg: [] }, 'casual', null), true);
  assert.equal(ok({ t: 'Basic Land — Island' }), false);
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
test('starts with what the deck lacks most', () => {
  const roles = [
    { k: 'land', n: 36, goal: 37 },
    { k: 'draw', n: 3, goal: 10 },
  ];
  assert.equal(firstView({ roles, themes: [], usual: true, size: 100 }), 'draw');
  assert.equal(firstView({ roles, themes: [], usual: true, size: 5 }), 'usual');
  assert.equal(firstView({ roles: [], themes: [{ k: 'Elf' }], usual: false, size: 60 }), 'theme:Elf');
  assert.equal(firstView({ roles: [], themes: [], usual: false, size: 60 }), null);
});
