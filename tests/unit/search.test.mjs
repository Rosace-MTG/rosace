import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSearch, flags } from '../../app/public/search.js';

const view = (c, o = {}) => {
  const names = [c.n, o.fr?.n],
    types = [c.t, o.fr?.t],
    texts = [c.x, o.fr?.x],
    low = l => l.join(' ').toLowerCase();
  return {
    c, names, types, texts, set: [c.set, o.setn], num: c.num, lang: 'en', foil: 'normal', rarity: c.r, eur: 1,
    token: false, nameText: () => low(names), words: () => low([...names, ...types, ...texts]), ...o,
  }; // prettier-ignore
};
const CARDS = [
  view(
    {
      n: 'Llanowar Elves', t: 'Creature — Elf Druid', x: '{T}: Add {G}.', mc: '{G}', cmc: 1, c: ['G'], ci: ['G'],
      pt: '1/1', r: 'common', set: 'dom', num: '168', rel: '2018-04-27', leg: ['commander', 'modern'], pm: ['G'], kw: [],
    }, // prettier-ignore
    {
      lang: 'fr',
      foil: 'foil',
      fr: { n: 'Elfes de Llanowar', t: 'Créature : elfe et druide', x: '{T} : Ajoutez {G}.' },
    },
  ),
  view({
    n: 'Adeliz, the Cinder Wind', t: 'Legendary Creature — Human Wizard', x: 'Flying, haste\nWhenever you cast an instant or sorcery spell, Wizards you control get +1/+1 until end of turn.',
    mc: '{1}{U}{R}', cmc: 3, c: ['R', 'U'], ci: ['R', 'U'], pt: '2/2', r: 'uncommon', set: 'dom', num: '190',
    rel: '2018-04-27', leg: ['commander'], kw: ['Flying', 'Haste'], art: 'Zezhou Chen',
  }), // prettier-ignore
  view(
    { n: 'Sol Ring', t: 'Artifact', x: '{T}: Add {C}{C}.', mc: '{1}', cmc: 1, c: [], ci: [], r: 'uncommon', set: 'cmm', num: '396',
      rel: '2023-08-04', leg: ['commander'], ban: ['legacy'], pm: ['C'], fl: ['reprint', 'gamechanger'] }, // prettier-ignore
    { eur: 1.5 },
  ),
  view({ n: 'Forest', t: 'Basic Land — Forest', x: '({T}: Add {G}.)', mc: '', cmc: 0, c: [], ci: ['G'], r: 'common', set: 'dom', num: '266', rel: '2018-04-27', leg: ['commander', 'modern'], pm: ['G'] }), // prettier-ignore
  view({ n: 'Fire // Ice', t: 'Instant // Instant', x: 'Fire deals 2 damage.\n//\nTap target permanent.', mc: '{1}{R} // {1}{U}', cmc: 4, c: ['R', 'U'], ci: ['R', 'U'], r: 'rare', set: 'mh2', num: '290', rel: '2021-06-18', leg: ['commander', 'modern'], lay: 'split' }), // prettier-ignore
];
const [ELVES, ADELIZ, RING, FOREST, FIRE] = CARDS.map(v => v.c.n);
const find = (q, ctx) => CARDS.filter(compileSearch(q, ctx).test).map(v => v.c.n);
const check = (cases, ctx) => {
  for (const [q, ...want] of cases) assert.deepEqual(find(q, ctx), want, q);
};

test('plain words still search names, types and texts', () => {
  check([['', ELVES, ADELIZ, RING, FOREST, FIRE], ['elfes', ELVES], ['wizard cinder', ADELIZ], ['+1/+1', ADELIZ], ['fire // ice', FIRE]]); // prettier-ignore
  for (const q of ['elfes', 'sol ring', '-1/-1', 'or', 'Circle of Protection: Red', 'B.F.M. (Big Furry Monster)'])
    assert.equal(compileSearch(q).advanced, false, q);
});
test('text keywords, in both languages', () => {
  check([
    ['t:elf', ELVES], ['t:DRUIDE', ELVES], ['type:"legendary creature"', ADELIZ], ['o:"instant or sorcery"', ADELIZ],
    ['o:ajoutez', ELVES], ['o:"~ deals"', FIRE], ['o:/add \\{[gc]\\}/', ELVES, RING], ['fo:"add {g}"', ELVES, FOREST],
    ['kw:flying', ADELIZ], ['a:chen', ADELIZ], ['name:sol', RING], ['!"sol ring"', RING], ['!Fire', FIRE], ['!sol'],
  ]); // prettier-ignore
});
test('colors and mana', () => {
  check([
    ['c:u', ADELIZ, FIRE], ['c:izzet', ADELIZ, FIRE], ['c=u'], ['c:c', RING, FOREST], ['c:m', ADELIZ, FIRE], ['c=2', ADELIZ, FIRE],
    ['id:g', ELVES, RING, FOREST], ['id=g', ELVES, FOREST], ['c<=g', ELVES, RING, FOREST], ['m:u', ADELIZ], ['m={1}{R}', FIRE],
    ['m>=1r', ADELIZ, FIRE], ['produces:g', ELVES, FOREST], ['produces:c', RING],
  ]); // prettier-ignore
});
test('numbers, rarity, printing and legality', () => {
  check([
    ['mv<=1', ELVES, RING, FOREST], ['cmc:3', ADELIZ], ['mv:odd', ELVES, ADELIZ, RING], ['pow>=2', ADELIZ], ['pow=tou', ELVES, ADELIZ],
    ['eur>1', RING], ['r>=uncommon', ADELIZ, RING, FIRE], ['r:c', ELVES, FOREST], ['s:dom cn:190', ADELIZ], ['cn>300', RING],
    ['year>2020', RING, FIRE], ['date>=2021-06-18', RING, FIRE], ['f:modern', ELVES, FOREST, FIRE], ['banned:legacy', RING], ['lang:french', ELVES],
  ]); // prettier-ignore
  check([['date>mh2', RING]], { setDate: s => ({ mh2: '2021-06-18' })[s] });
});
test('is and not', () => {
  check([
    ['is:commander', ADELIZ], ['is:foil', ELVES], ['not:foil t:creature', ADELIZ], ['is:split', FIRE], ['is:gamechanger', RING],
    ['-is:permanent', FIRE], ['is:spell', ELVES, ADELIZ, RING, FIRE],
  ]); // prettier-ignore
  assert.deepEqual(flags({ reserved: true, full_art: true, frame_effects: ['legendary', 'showcase'] }), ['reserved', 'fullart', 'showcase']); // prettier-ignore
});
test('combines terms', () => {
  check([
    ['t:elf or t:land', ELVES, FOREST], ['(t:elf OR t:wizard) mv>1', ADELIZ], ['t:creature -t:elf', ADELIZ],
    ['-(t:creature or t:land)', RING, FIRE], ['mv=1 and t:artifact', RING], ['t:elf or t:artifact is:gamechanger', ELVES, RING],
  ]); // prettier-ignore
});
test('unfinished or unsupported parts are ignored and reported', () => {
  check([['t:elf otag:ramp', ELVES], ['t:elf c:', ELVES], ['t:elf or', ELVES], ['(t:elf', ELVES], ['t:elf)', ELVES], ['t:"elf dr', ELVES], ['t:elf -', ELVES], ['!fire c:r', FIRE]]); // prettier-ignore
  assert.deepEqual(compileSearch('otag:ramp c:xyz is:nope o:/(/').notes, [
    { kind: 'remote', term: 'otag:ramp' },
    { kind: 'value', term: 'c:xyz' },
    { kind: 'value', term: 'is:nope' },
    { kind: 'value', term: 'o:/(/' },
  ]);
});
