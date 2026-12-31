import test from 'node:test';
import assert from 'node:assert/strict';
import { canBeCommander, canPair, cardProblems, checkDeck, legality } from '../../app/public/decks.js';

const ALL = ['commander', 'modern', 'vintage'];
const make = (n, t, ci = '', x = '', o = {}) => ({ n, t, ci: [...ci], x, leg: ALL, ban: [], rst: [], ...o });
const CARDS = Object.fromEntries(
  [
    make('Adeliz', 'Legendary Creature — Human Wizard', 'UR'),
    make('Shock', 'Instant', 'R'),
    make('Elves', 'Creature — Elf', 'G'),
    make('Island', 'Basic Land — Island', 'U'),
    make('Rats', 'Creature — Rat', 'R', 'A deck can have any number of cards named Rats.'),
    make('Dwarves', 'Creature — Dwarf', 'R', 'A deck can have up to seven cards named Dwarves.'),
    make('Lotus', 'Artifact', '', '', { leg: ['vintage'], ban: ['commander'], rst: ['vintage'] }),
    make('Joke', 'Creature — Clown', 'U', '', { leg: [] }),
    make('Tymna', 'Legendary Creature — Human', 'WB', 'Lifelink\nPartner (You can have two commanders.)'),
    make('Thrasios', 'Legendary Creature — Merfolk', 'GU', 'Partner (You can have two commanders.)'),
    make('Pir', 'Legendary Creature — Human', 'G', 'Partner with Toothy (When this enters…)'),
    make('Toothy', 'Legendary Creature — Illusion', 'U', 'Partner with Pir (When this enters…)'),
    make('Wilson', 'Legendary Creature — Bear', 'G', 'Choose a Background (You can have a Background.)'),
    make('Raised', 'Legendary Enchantment — Background', 'R'),
    make('Clara', 'Legendary Creature — Human', 'W', "Doctor's companion (You can have two commanders.)"),
    make('Tenth', 'Legendary Creature — Time Lord Doctor', 'UR'),
    make('Sam', 'Legendary Creature — Human', 'G', 'Partner—Survivors (You can have two commanders.)'),
    make('Ellie', 'Legendary Creature — Human', 'R', 'Partner—Survivors (You can have two commanders.)'),
  ].map(c => [c.n, c]),
);
const check = (format, ...list) => {
  const cards = list.map(([k, q = 1, z = 'main']) => ({ k, q, z })),
    r = checkDeck({ format, cards }, k => CARDS[k] ?? null, 'Format');
  return { ...r, by: Object.fromEntries([...r.problems].map(([c, p]) => [c.k, p])) };
};

test('a legal Commander deck has no problem', () => {
  const r = check('commander', ['Adeliz', 1, 'cmd'], ['Shock'], ['Rats', 40], ['Dwarves', 7], ['Island', 51]);
  assert.deepEqual([r.notes, r.by, r.unknown], [[], {}, []]);
});
test('points at each illegal card', () => {
  const r = check('commander', ['Adeliz', 1, 'cmd'], ['Shock', 2], ['Elves'], ['Lotus'], ['Joke'], ['Dwarves', 8]);
  assert.deepEqual(r.by, {
    Shock: ['Plus d’un exemplaire'],
    Elves: ['Hors identité de couleur'],
    Lotus: ['Bannie en Format'],
    Joke: ['Pas légale en Format'],
    Dwarves: ['Plus de 7 exemplaires'],
  });
  assert.deepEqual(r.notes, ['Il manque 86 cartes pour arriver à 100.']);
});
test('cards being considered are not checked', () => {
  assert.deepEqual(check('commander', ['Adeliz', 1, 'cmd'], ['Elves', 1, 'maybe']).by, {});
});
test('an unknown commander does not make the whole deck illegal', () => {
  const r = check('commander', ['?', 1, 'cmd'], ['Shock'], ['Elves']);
  assert.deepEqual([r.by, r.unknown.map(c => c.k)], [{}, ['?']]);
});
test('checks commanders and pairs', () => {
  const pair = (a, b) => canPair(CARDS[a], CARDS[b]);
  for (const [a, b] of [['Tymna', 'Thrasios'], ['Pir', 'Toothy'], ['Wilson', 'Raised'], ['Clara', 'Tenth'], ['Sam', 'Ellie']]) assert.ok(pair(a, b) && pair(b, a), a); // prettier-ignore
  for (const [a, b] of [['Tymna', 'Pir'], ['Tymna', 'Sam'], ['Adeliz', 'Raised'], ['Adeliz', 'Tenth']]) assert.ok(!pair(a, b), a); // prettier-ignore
  assert.deepEqual(check('commander', ['Shock', 1, 'cmd']).by, { Shock: ['Ne peut pas être commandant'] });
  assert.deepEqual(check('commander', ['Raised', 1, 'cmd']).by, { Raised: ['Ne peut pas être commandant'] });
  assert.deepEqual(check('commander', ['Wilson', 1, 'cmd'], ['Raised', 1, 'cmd'], ['Shock']).by, {});
  assert.equal(Object.keys(check('commander', ['Adeliz', 1, 'cmd'], ['Tenth', 1, 'cmd']).by).length, 2);
  assert.ok(canBeCommander(make('Ship', 'Legendary Artifact — Vehicle', '', '', { pt: '3/3' })));
  assert.ok(!canBeCommander(CARDS.Elves));
});
test('other formats count the sideboard and restricted cards', () => {
  const r = check('modern', ['Shock', 3], ['Shock', 2, 'side'], ['Island', 57], ['Rats', 14, 'side']);
  assert.deepEqual(r.by, { Shock: ['Plus de 4 exemplaires'] });
  assert.deepEqual(r.notes, ['La réserve a 1 carte de trop, sur 15 au maximum.']);
  assert.deepEqual(check('vintage', ['Lotus', 2], ['Island', 58]).by, { Lotus: ['Plus d’un exemplaire'] });
  assert.deepEqual(check('casual', ['Lotus', 9]).by, {});
});
test('checks a card before it is added', () => {
  assert.deepEqual(cardProblems(CARDS.Elves, 'commander', 'Commander', ['U']), ['Hors identité de couleur']);
  assert.deepEqual(cardProblems(CARDS.Elves, 'commander', 'Commander'), []);
  assert.deepEqual(cardProblems(null, 'commander', 'Commander', []), []);
});
test('tells what a format says of a card', () => {
  const says = f => legality(CARDS.Lotus, f);
  assert.deepEqual(['vintage', 'commander', 'modern'].map(says), ['limited', 'banned', 'no']);
  assert.equal(legality(CARDS.Shock, 'modern'), 'legal');
  assert.equal(legality({ n: 'Unknown' }, 'modern'), null);
  assert.equal(legality(null, 'modern'), null);
});
