import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addEntries,
  deckText,
  entryId,
  frontKey,
  matchDecklist,
  moveCard,
  parseDecklist,
  repair,
  setZone,
} from '../../app/public/decklist.js';
import { entry, listed, random } from '../helpers/builders.mjs';

const read = text => parseDecklist(text).map(c => `${c.q} ${c.n}[${c.z}]`);
const total = cards => cards.reduce((n, c) => n + c.q, 0);

describe('addEntries', () => {
  test('should add up the copies of a card already in the same zone', () => {
    const cards = addEntries([entry('Shock', 2)], [entry('Shock'), entry('Opt')]);

    assert.equal(listed(cards), '3 Shock[main], 1 Opt[main]');
  });
  test('should keep the zones apart', () => {
    assert.equal(listed(addEntries([entry('Shock', 1, 'cmd')], [entry('Shock')])), '1 Shock[cmd], 1 Shock[main]');
  });
  test('should leave the list it is given untouched', () => {
    const cards = [entry('Shock', 2)];

    addEntries(cards, [entry('Shock')]);

    assert.equal(listed(cards), '2 Shock[main]');
  });
});

describe('repair', () => {
  test('should merge entries saved twice and drop those without copies', () => {
    const broken = [entry('Shock'), entry('Shock', 2), entry('Opt', 0), entry('Island', -1), { q: 1 }, null];

    assert.equal(listed(repair(broken)), '3 Shock[main]');
  });
  test('should put a card of an unknown zone in the main deck', () => {
    assert.equal(listed(repair([entry('Shock', 1, 'attic')])), '1 Shock[main]');
  });
  test('should give an empty list for anything that is not one', () => {
    for (const x of [undefined, null, 'Shock', {}]) assert.deepEqual(repair(x), []);
  });
});

describe('moveCard', () => {
  const shock = { k: 'shock', n: 'Shock' },
    share = { canShare: () => true };

  test('should add a card to a zone', () => {
    assert.equal(listed(moveCard([], shock, null, 'side')), '1 Shock[side]');
  });
  test('should remove one copy, then the entry with the last one', () => {
    const one = moveCard([entry('Shock', 2)], shock, 'main', null);

    assert.equal(listed(one), '1 Shock[main]');
    assert.deepEqual(moveCard(one, shock, 'main', null), []);
  });
  test('should move one copy and merge it with those of the other zone', () => {
    const cards = moveCard([entry('Shock', 3), entry('Shock', 1, 'side')], shock, 'main', 'side');

    assert.equal(listed(cards), '2 Shock[main], 2 Shock[side]');
  });
  test('should change nothing when the card is not where it is taken from', () => {
    const cards = [entry('Opt')];

    assert.equal(moveCard(cards, shock, 'main', 'side'), cards);
    assert.equal(moveCard(cards, shock, 'main', 'main'), cards);
  });
  test('should make a single copy the commander, whatever the quantity', () => {
    const cards = moveCard([entry('Island', 17)], { k: 'island' }, 'main', 'cmd', { q: 17 });

    assert.equal(listed(cards), '16 Island[main], 1 Island[cmd]');
  });
  test('should never put a second copy of a card in the command zone', () => {
    const cards = [entry('Shock', 1, 'cmd'), entry('Shock')];

    assert.equal(moveCard(cards, shock, 'main', 'cmd'), cards);
    assert.equal(moveCard(cards, shock, null, 'cmd'), cards);
  });
  test('should send the previous commander back to the main deck', () => {
    const cards = moveCard([entry('Opt', 1, 'cmd'), entry('Opt')], shock, null, 'cmd');

    assert.equal(listed(cards), '2 Opt[main], 1 Shock[cmd]');
  });
  test('should keep both commanders when they can lead together', () => {
    assert.equal(listed(moveCard([entry('Opt', 1, 'cmd')], shock, null, 'cmd', share)), '1 Opt[cmd], 1 Shock[cmd]');
  });
  test('should replace both commanders with a third one', () => {
    const cards = moveCard([entry('Opt', 1, 'cmd'), entry('Elf', 1, 'cmd')], shock, null, 'cmd', share);

    assert.equal(listed(cards), '1 Opt[main], 1 Elf[main], 1 Shock[cmd]');
  });
});

describe('setZone', () => {
  const all = cards => new Set(cards.map(entryId));

  test('should move whole entries and merge them', () => {
    const cards = [entry('Shock', 3), entry('Shock', 2, 'maybe'), entry('Opt')];

    assert.equal(listed(setZone(cards, all(cards), 'side')), '5 Shock[side], 1 Opt[side]');
  });
  test('should leave the entries that are not chosen', () => {
    const cards = [entry('Shock', 3), entry('Opt')];

    assert.equal(listed(setZone(cards, new Set(['main|opt']), 'side')), '3 Shock[main], 1 Opt[side]');
  });
  test('should keep one commander when several cards are chosen that cannot share', () => {
    const cards = [entry('Shock'), entry('Opt'), entry('Elf')];

    const now = setZone(cards, all(cards), 'cmd');

    assert.equal(now.filter(c => c.z === 'cmd').length, 1);
    assert.equal(total(now), 3);
  });
  test('should keep every copy through any sequence of changes', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { upTo, pick } = random(seed),
        zones = ['cmd', 'main', 'side', 'maybe'],
        canShare = () => seed % 2 === 0;
      let cards = repair(Array.from({ length: 8 }, () => entry(pick(['A', 'B', 'C', 'D']), 1 + upTo(4), pick(zones))));
      const before = total(cards);

      for (let step = 0; step < 10; step++) {
        const c = pick(cards);
        cards = upTo(2)
          ? moveCard(cards, c, c.z, pick(zones), { q: 1 + upTo(4), canShare })
          : setZone(cards, new Set([entryId(c), entryId(pick(cards))]), pick(zones), canShare);
      }

      assert.equal(total(cards), before, `seed ${seed}`);
      assert.equal(new Set(cards.map(entryId)).size, cards.length, `seed ${seed}: an entry is there twice`);
      assert.ok(
        cards.every(c => c.q > 0),
        `seed ${seed}`,
      );
    }
  });
});

describe('parseDecklist', () => {
  test('should read quantities, editions, finishes and tags', () => {
    const text =
      '1 Sol Ring (C21) 263 *F*\n4x Shock [AER] 98\nOpt\n12 Island (TST) 5★ #lands\r\n1 Fire // Ice (MH2) 290';

    assert.deepEqual(read(text), [
      '1 Sol Ring[main]',
      '4 Shock[main]',
      '1 Opt[main]',
      '12 Island[main]',
      '1 Fire // Ice[main]',
    ]);
  });
  test('should follow the titles of zones, in English and in French', () => {
    const text =
      'Commander\n1 Adeliz\n\nDeck (2):\n2 Shock\nSIDEBOARD:\n1 Opt\nMaybeboard\n1 Elf\nCommandant\n1 Boss\nRéserve\n1 Duress\nEnvisagées\n1 Ponder';

    assert.deepEqual(read(text), [
      '1 Adeliz[cmd]',
      '2 Shock[main]',
      '1 Opt[side]',
      '1 Elf[maybe]',
      '1 Boss[cmd]',
      '1 Duress[side]',
      '1 Ponder[maybe]',
    ]);
  });
  test('should read MTGO sideboard lines and commented titles', () => {
    assert.deepEqual(read('// My deck\n2 Shock\nSB: 3 Opt\n//Sideboard\n1 Elf'), [
      '2 Shock[main]',
      '3 Opt[side]',
      '1 Elf[side]',
    ]);
  });
  test('should skip the titles of card types instead of looking for such cards', () => {
    assert.deepEqual(read('Creatures (12)\n1 Elf\nInstants:\n1 Opt\nTerrains\n1 Island'), [
      '1 Elf[main]',
      '1 Opt[main]',
      '1 Island[main]',
    ]);
  });
  test('should put in the deck what follows the commander after an empty line or a card type', () => {
    for (const between of ['\n', 'Creatures (2)\n'])
      assert.deepEqual(read(`Commander\n1 Adeliz\n1 Boss\n${between}1 Elf`), [
        '1 Adeliz[cmd]',
        '1 Boss[cmd]',
        '1 Elf[main]',
      ]);
    assert.deepEqual(read('Commander\n\n1 Adeliz'), ['1 Adeliz[cmd]']);
  });
  test('should skip the heading of an Arena export', () => {
    assert.deepEqual(read('About\nName My deck\n\nDeck\n1 Opt'), ['1 Opt[main]']);
  });
  test('should skip lines without copies', () => {
    assert.deepEqual(read('0 Shock\n1 Opt'), ['1 Opt[main]']);
  });
  test('should give nothing for an empty text', () => {
    for (const text of ['', '\n \n', '\r\n']) assert.deepEqual(read(text), []);
  });
});

describe('matchDecklist', () => {
  const known = new Map([
    ['choc', 'Shock'],
    ['shock', 'Shock'],
    ['fire', 'Fire // Ice'],
    ["lim-dul's vault", "Lim-Dûl's Vault"],
  ]);
  const match = text => matchDecklist(parseDecklist(text), known);

  test('should recognise names in any language, without accents, or by their front face', () => {
    const { entries, lost } = match('1 Choc\n1 Lim-Dul’s Vault\n1 Fire/Ice\n1 FIRE');

    assert.deepEqual(
      entries.map(c => c.n),
      ['Shock', "Lim-Dûl's Vault", 'Fire // Ice', 'Fire // Ice'],
    );
    assert.deepEqual(lost, []);
  });
  test('should list each unknown name once', () => {
    assert.deepEqual(match('1 Nope\n2 Nope\n1 Shock').lost, ['Nope']);
  });
});

test('deckText should give back the same deck once read again', () => {
  const cards = [entry('Adeliz', 1, 'cmd'), entry('Shock', 3), entry('Opt', 2, 'side'), entry('Elf', 1, 'maybe')],
    known = new Map(cards.map(c => [c.k, c.n]));

  const text = deckText(cards, (a, b) => a.localeCompare(b)),
    again = addEntries([], matchDecklist(parseDecklist(text), known).entries);

  assert.equal(listed(again), listed(cards));
});

test('frontKey should be the same for every way of writing a name', () => {
  assert.equal(frontKey('Ætherize'), 'aetherize');
  assert.equal(frontKey(' Fire // Ice '), 'fire');
  assert.equal(frontKey('Séance'), frontKey('SEANCE'));
});
