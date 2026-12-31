import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deck, entry } from '../helpers/builders.mjs';
import { closeBrowser, eventually, openApp, own } from '../helpers/app.mjs';

after(closeBrowser);

const casual = (cards, fields) => deck('d', cards, { format: 'casual', ...fields });
const menu = async (page, action) => {
  await page.click('.dhead details summary');
  await page.act(action).click();
};
const asList = page => page.click('[data-act=dview][data-k=list]');
const line = (page, k, z = 'main') => page.locator(`.dl[data-k=${k}][data-z=${z}]`);

describe('decklist', () => {
  test('should create a deck from a pasted list and tell what is unknown', async t => {
    const { page, holdsDecks } = await openApp(t, { items: [own('a', 'Shock', 'box', 1)], hash: '#decks' });

    await page.act('new-deck').click();
    await page.fill('#ask [name=name]', 'Mon deck');
    await page.fill(
      '#ask [name=list]',
      'Commander\n1 Adeliz\n\nInstants (3)\n2 Shock\n0 Duress\n1 Nope\n//Sideboard\n1 Opt',
    );
    await page.ok();

    await holdsDecks(['1 Adeliz[cmd], 2 Shock[main], 1 Opt[side]']);
    await eventually(async () => assert.match(await page.toast(), /Introuvables : Nope/));
  });

  test('should add up the copies when a list is pasted into a deck', async t => {
    const { page, holdsDecks } = await openApp(t, { decks: [casual([entry('Shock', 2)])], hash: '#deck-d' });

    await menu(page, 'd-paste');
    await page.fill('#ask textarea', '1 Shock\n1 Opt');
    await page.ok();

    await holdsDecks(['3 Shock[main], 1 Opt[main]']);
  });

  test('should keep what is changed while the pasted cards are looked up', async t => {
    const { page, site, holdsDecks } = await openApp(t, { decks: [casual([entry('Shock')])], hash: '#deck-d' });
    await asList(page);
    await eventually(() => assert.ok(site.calls.includes('/sets')));
    let release;
    site.wait = { path: /collection$/, until: new Promise(done => (release = done)) };

    await menu(page, 'd-paste');
    await page.fill('#ask textarea', '1 Duress');
    await page.ok();
    await line(page, 'shock').locator('[data-act=d-inc]').click();
    await holdsDecks(['2 Shock[main]']);
    release();

    await holdsDecks(['2 Shock[main], 1 Duress[main]']);
  });

  test('should go back to the decks when the creation of the one shown is undone', async t => {
    const { page, holdsDecks } = await openApp(t, { hash: '#decks' });
    await page.act('new-deck').click();
    await page.fill('#ask [name=name]', 'Essai');
    await page.ok();
    await page.locator('h1', { hasText: 'Essai' }).waitFor();
    await holdsDecks(['']);

    await page.act('undo').click();

    await page.locator('.blank h2', { hasText: 'Ton premier deck commence ici' }).waitFor();
    await holdsDecks([]);
  });

  test('should fill a deck with the cards of a location', async t => {
    const { page, holdsDecks, holds } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 2), own('b', 'Shock', 'box', 1, { foil: 'foil' }), own('c', 'Opt', 'binder', 1)],
      hash: '#location-box',
    });

    await page.act('deck-from').click();
    await page.ok();

    await holdsDecks(['3 Shock[main]']);
    await holds(['2 Shock@Boîte', '1 Shock@Boîte', '1 Opt@Classeur']);
  });

  test('should add selected cards to the main deck, not to the command zone', async t => {
    const { page, holdsDecks } = await openApp(t, {
      items: [own('a', 'Adeliz', 'box', 1), own('b', 'Shock', 'box', 2)],
      decks: [deck('d', [entry('Adeliz', 1, 'cmd'), entry('Shock', 1, 'side')])],
    });

    await page.act('selmode').click();
    await page.act('sel-all').click();
    await page.act('b-deck').click();
    await page.ok();

    await holdsDecks(['1 Adeliz[cmd], 1 Shock[side], 1 Adeliz[main], 1 Shock[main]']);
  });
});

describe('zones', () => {
  test('should make one copy the commander and send the previous one to the deck', async t => {
    const { page, holdsDecks } = await openApp(t, {
      decks: [deck('d', [entry('Adeliz', 1, 'cmd'), entry('Island', 17)])],
      hash: '#deck-d',
    });
    await asList(page);

    await line(page, 'island').locator('[data-dz]').selectOption('cmd');

    await holdsDecks(['16 Island[main], 1 Adeliz[main], 1 Island[cmd]']);
  });

  test('should merge the entries of a card moved to the same zone', async t => {
    const { page, holdsDecks } = await openApp(t, {
      decks: [casual([entry('Shock', 2), entry('Shock', 1, 'side'), entry('Opt')])],
      hash: '#deck-d',
    });

    await page.act('selmode').click();
    await page.act('sel-all').click();
    await page.act('dk-zone').click();
    await page.selectOption('#ask [name=z]', 'maybe');
    await page.ok();

    await holdsDecks(['3 Shock[maybe], 1 Opt[maybe]']);
  });

  test('should not lead a deck with two copies of the same card', async t => {
    const { page, holdsDecks } = await openApp(t, {
      items: [own('a', 'Adeliz', 'box', 1)],
      decks: [deck('d', [entry('Adeliz', 1, 'cmd'), entry('Opt')])],
      hash: '#deck-d',
    });
    await asList(page);

    await line(page, 'adeliz', 'cmd').locator('[data-act=d-inc]').click();

    await eventually(async () => assert.match(await page.toast(), /mène déjà ce deck/));
    await holdsDecks(['1 Adeliz[cmd], 1 Opt[main]']);
  });

  test('should drag a card from the collection to the sideboard, then out of the deck', async t => {
    const { page, site, holdsDecks } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 1)],
      decks: [casual([entry('Opt')])],
      hash: '#deck-d',
    });
    await page.click('#dtabs [data-k=build]');
    const drag = async (from, to) => {
      const [a, b] = [await from.boundingBox(), await to.boundingBox()];
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10);
      const c = (await to.boundingBox()) ?? b; // The zones only show while dragging
      await page.mouse.move(c.x + c.width / 2, c.y + 20, { steps: 3 });
      await page.mouse.up();
    };

    await eventually(async () => assert.ok(site.calls.includes('/sets') && (await page.locator('#sync').isHidden())));
    await drag(page.locator('[data-b=shock] .face'), page.locator('[data-drop=side]'));
    await holdsDecks(['1 Opt[main], 1 Shock[side]']);
    await drag(page.locator('.sd[data-k=opt] .lnk'), page.locator('.pool'));

    await holdsDecks(['1 Shock[side]']);
  });
});

describe('assembled decks', () => {
  const items = [own('a', 'Shock', 'box', 3), own('b', 'Opt', 'binder', 1)];

  test('should gather the cards of the deck, then put them back', async t => {
    const { page, holds, state } = await openApp(t, {
      items,
      decks: [casual([entry('Shock', 2), entry('Opt')])],
      hash: '#deck-d',
    });

    await page.act('d-mount').click();
    await page.ok();
    await holds(['1 Shock@Boîte', '2 Shock@d', '1 Opt@d']);
    await page.act('d-unmount').click();
    await page.selectOption('#ask [name=loc]', 'box');
    await page.ok();

    await holds(['3 Shock@Boîte', '1 Opt@Boîte']);
    const { decks, locations } = await state();
    assert.equal(decks[0].loc, null);
    assert.equal(locations.length, 2);
  });

  test('should only move the cards that were ticked', async t => {
    const { page, holds } = await openApp(t, {
      items,
      decks: [casual([entry('Shock', 2), entry('Opt')])],
      hash: '#deck-d',
    });

    await page.click('#dtabs [data-k=pick]');
    await page.locator('.card.tick', { hasText: 'Shock' }).click();
    await page.act('d-picked').click();

    await holds(['1 Shock@Boîte', '2 Shock@d', '1 Opt@Classeur']);
  });

  test('should tick apart the copies of a box that another deck uses', async t => {
    const { page, holds } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 3)],
      decks: [casual([entry('Shock', 3)]), deck('other', [entry('Shock')], { format: 'casual', loc: 'box' })],
      hash: '#deck-d',
    });

    await page.click('#dtabs [data-k=pick]');
    assert.equal(await page.locator('[data-pick]').count(), 2);
    await page.act('d-pickall').click();
    await page.act('d-picked').click();

    await holds(['1 Shock@Boîte', '2 Shock@d']);
  });

  test('should not call two decks complete with a single copy', async t => {
    const { page } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 1)],
      decks: ['d', 'e'].map((id, n) =>
        deck(id, [entry('Shock')], { format: 'casual', loc: 'box', created: `2026-0${n + 1}-01` }),
      ),
      hash: '#decks',
    });

    assert.deepEqual(await page.locator('.state').allTextContents(), ['Monté et complet', '1 carte manquante']);
  });

  test('should move only the copies of the chosen entry', async t => {
    const { page, holds } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 5)],
      decks: [casual([entry('Shock', 3), entry('Shock', 2, 'side')])],
      hash: '#deck-d',
    });

    await page.act('selmode').click();
    await page.locator('[data-z=side] .face').click();
    await page.act('dk-move').click();
    await page.selectOption('#ask [name=loc]', 'binder');
    await page.ok();

    await holds(['3 Shock@Boîte', '2 Shock@Classeur']);
  });

  test('should keep the cards when the deck is deleted', async t => {
    const { page, holds, holdsDecks } = await openApp(t, {
      items,
      decks: [casual([entry('Shock', 2)], { loc: 'box' })],
      hash: '#deck-d',
    });

    await menu(page, 'd-del');
    await page.ok();

    await holdsDecks([]);
    await holds(['3 Shock@Boîte', '1 Opt@Classeur']);
  });
});
