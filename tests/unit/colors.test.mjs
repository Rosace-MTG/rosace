import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { colorMode, colorQuery, colorTest } from '../../app/public/colors.js';
import { compileSearch } from '../../app/public/search.js';

const CARDS = {
  shock: { c: 'R' }, opt: { c: 'U' }, izzet: { c: 'UR' }, temur: { c: 'URG' }, gruul: { c: 'RG' }, ring: { c: '' },
  signet: { c: '', ci: 'UR' }, hybrid: { c: 'U', ci: 'UR' },
  mountain: { c: '', ci: 'R', land: true }, vents: { c: '', ci: 'UR', land: true }, ketria: { c: '', ci: 'URG', land: true },
  wastes: { c: '', ci: '', land: true },
}; // prettier-ignore
const cards = Object.entries(CARDS).map(([n, x]) => ({ n, land: !!x.land, c: [...x.c], ci: [...(x.ci ?? x.c)] })),
  found = (on, mode) => {
    const ok = colorTest([...on], mode);
    return cards.filter(x => ok(x, x.land)).map(x => x.n).join(' '); // prettier-ignore
  };

describe('colors pressed', () => {
  test('should give one or the other when nothing combines them', () => {
    assert.equal(found('UR'), 'shock opt hybrid');
    assert.equal(found('M'), 'izzet temur gruul');
    assert.equal(found('RL'), 'shock mountain vents ketria wastes');
    assert.equal(found('').split(' ').length, cards.length);
  });
  test('should combine the colors pressed with multicolor', () => {
    assert.equal(found('MR'), 'izzet temur gruul');
    assert.equal(found('MUR'), 'izzet temur');
    assert.equal(found('MUR', 'only'), 'izzet');
    assert.equal(found('MURG'), 'temur');
  });
  test('should combine them without multicolor too', () => {
    assert.equal(found('R', 'all'), 'shock izzet temur gruul');
    assert.equal(found('UR', 'all'), 'izzet temur');
    assert.equal(found('UR', 'only'), 'izzet');
  });
  test('should give what a deck of these colors can play, lands and colorless included', () => {
    assert.equal(found('UR', 'deck'), 'shock opt izzet ring signet hybrid mountain vents wastes');
    assert.equal(found('R', 'deck'), 'shock ring mountain wastes');
    assert.equal(found('MUR', 'deck'), 'izzet');
  });
  test('should add the lands of these colors, and colorless cards, when they are pressed', () => {
    assert.equal(found('URL', 'only'), 'izzet vents');
    assert.equal(found('URL', 'all'), 'izzet temur vents ketria');
    assert.equal(found('URC', 'only'), 'izzet ring signet');
  });
  test('should not ask for exactly one color among multicolor cards', () => {
    assert.equal(colorMode(['M', 'R'], 'only'), 'all');
    assert.equal(colorMode(['M'], 'only'), '');
  });
});

test('should ask Scryfall for the very same cards', () => {
  for (let bits = 0; bits < 256; bits++)
    for (const mode of ['', 'all', 'only', 'deck']) {
      const on = [...'WUBRGMCL'].filter((_, i) => bits & (1 << i)),
        query = colorQuery(on, mode),
        search = compileSearch(query);
      if (!on.length) assert.equal(query, '');
      else
        assert.equal(
          cards.filter(x => search.test({ c: { ...x, t: x.land ? 'Land' : 'Instant' }, names: [x.n], types: [x.land ? 'Land' : 'Instant'], texts: [] })).map(x => x.n).join(' '),
          found(on, mode),
          query,
        ); // prettier-ignore
    }
});
