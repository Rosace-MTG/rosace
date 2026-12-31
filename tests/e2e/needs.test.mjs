/* Shopping, lending, prices over time, finding anything: what a player does between two games. */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deck, entry } from '../helpers/builders.mjs';
import { BOXES, closeBrowser, eventually, openApp, own } from '../helpers/app.mjs';

after(closeBrowser);

const MINE = { id: 'mine', name: 'Deck', src: null, note: null, ord: 3 },
  locations = [...BOXES, MINE],
  mounted = cards => deck('d', cards, { format: 'casual', loc: 'mine', name: 'Burn' }),
  text = l => eventually(async () => assert.ok(await l.count())).then(() => l.first().textContent());
const wishes = (app, expected) =>
  eventually(async () => assert.deepEqual((await app.state()).wishes.map(w => `${w.q} ${w.n}`), expected)); // prettier-ignore

describe('shopping', () => {
  const setup = (t, more) =>
    openApp(t, {
      items: [own('a', 'Shock', 'box', 1)],
      decks: [
        mounted([entry('Shock', 3), entry('Island', 5)]),
        deck('e', [entry('Shock', 2), entry('Opt')], { format: 'casual', name: 'Autre' }),
      ],
      locations,
      hash: '#shop',
      ...more,
    });
  const shown = page => page.locator('#list .card').evaluateAll(l => l.map(x => x.querySelector('.nm').textContent + (x.querySelector('.q')?.textContent ?? ''))); // prettier-ignore

  test('should add up what the decks are missing, basic lands apart', async t => {
    const { page } = await setup(t);
    await eventually(async () => assert.deepEqual((await shown(page)).sort(), ['Opt', 'Shock×2']));

    await page.act('shop-apart').click();
    await eventually(async () => assert.deepEqual((await shown(page)).sort(), ['Opt', 'Shock×4']));
    await page.locator('[data-act=shop-deck][data-id=d]').click();

    await eventually(async () => assert.ok(!(await shown(page)).includes('Shock×4')));
    assert.match(await page.locator('#main').textContent(), /Autre/);
  });

  test('should store what arrived with the deck waiting for it, and the rest elsewhere', async t => {
    const { page, holds } = await setup(t);
    await page.locator('[data-shop=shock]').check();
    await page.locator('[data-shop=opt]').check();

    await page.act('shop-got').click();
    await page.selectOption('#ask [name=loc]', 'binder');
    await page.ok();

    await holds(['1 Shock@Boîte', '2 Shock@Deck', '1 Opt@Classeur']);
    await eventually(async () => assert.deepEqual(await shown(page), []));
  });

  test('should keep a wish until the card is added to the collection', async t => {
    const app = await setup(t, { decks: [], items: [] }),
      { page, holds } = app;
    await page.act('shop-add').click();
    await page.fill('#find input', 'ponder');
    await page.keyboard.press('Enter');
    await page.act('add-it').click();
    await wishes(app, ['1 Ponder']);
    await holds([]);
    await page.keyboard.press('Escape');
    await eventually(async () => assert.deepEqual(await shown(page), ['Ponder']));

    await page.click('#b-add');
    await page.fill('#find input', 'ponder');
    await page.keyboard.press('Enter');
    await page.act('add-it').click();

    await holds(['1 Ponder@Boîte']);
    await wishes(app, []);
  });

  test('should wish for a card from its details, and change its mind', async t => {
    const app = await setup(t, { hash: '#cards' }),
      { page } = app;
    await page.locator('#list .face').first().click();

    await page.act('w-inc').click();
    await wishes(app, ['1 Shock']);
    await page.act('w-inc').click();
    await wishes(app, ['2 Shock']);
    await page.act('w-dec').click();
    await wishes(app, ['1 Shock']);
    await page.act('w-dec').click();

    await wishes(app, []);
  });
});

describe('lending', () => {
  test('should lend some copies and take them back', async t => {
    const { page, state, holds } = await openApp(t, { items: [own('a', 'Shock', 'box', 3)] });
    await page.locator('#list .face').first().click();

    await page.act('lend').click();
    await page.fill('#ask [name=who]', 'Léa');
    await page.locator('#ask [name=rule][value=n]').check();
    await page.fill('#ask [name=n]', '2');
    await page.ok();
    await holds(['1 Shock@Boîte', '2 Shock@Boîte']);
    assert.equal((await state()).items.find(i => i.lent === 'Léa').qty, 2);

    await page.keyboard.press('Escape');
    await page.click('#nav a[href="#locations"]');
    await page.act('lent-all').click();

    await holds(['3 Shock@Boîte']);
    assert.equal((await state()).items[0].lent, null);
  });

  test('should not count a lent card as missing nor offer it as free', async t => {
    const { page } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 1, { lent: 'Léa' }), own('b', 'Opt', 'mine', 1), own('c', 'Elf', 'box', 1)],
      decks: [mounted([entry('Shock'), entry('Opt')])],
      locations,
      hash: '#deck-d',
    });
    assert.match(await text(page.locator('#tab')), /Prêtée à Léa/);
    assert.doesNotMatch(await text(page.locator('#dtabs')), /Manquantes\s*\d/);

    await page.goto(page.url().replace(/#.*/, '#cards'));
    await page.fill('#q', 'is:free');

    await eventually(async () => assert.deepEqual(await page.locator('#list .nm').allTextContents(), ['Elf']));
  });
});

describe('a deck that changes', () => {
  test('should put the removed cards back where they came from', async t => {
    const { page, holds, holdsDecks } = await openApp(t, {
      items: [own('a', 'Shock', 'binder', 2), own('b', 'Opt', 'box', 1)],
      decks: [deck('d', [entry('Shock', 2), entry('Opt')], { format: 'casual' })],
      hash: '#deck-d',
    });
    await page.act('d-mount').click();
    await page.ok();
    await holds(['2 Shock@d', '1 Opt@d']);

    await page.click('[data-act=dview][data-k=list]');
    await page.locator('.dl[data-k=shock] [data-act=d-dec]').click();
    await holdsDecks(['1 Shock[main], 1 Opt[main]']);
    await page.locator('#dtabs [data-k=pick]').click();
    await page.act('d-tidy').click();
    await page.ok();
    await holds(['1 Shock@d', '1 Shock@Classeur', '1 Opt@d']);

    await page.act('d-unmount').click();
    await page.ok();

    await holds(['2 Shock@Classeur', '1 Opt@Boîte']);
  });

  test('should recognize the box in which an imported deck already is', async t => {
    const names = ['Adeliz', 'Boss', 'Elf', 'Shock', 'Opt', 'Ponder', 'Duress'],
      { page, state, holds } = await openApp(t, {
        items: names.map(n => own(n, n, 'mine', 2)),
        decks: [deck('d', names.map(n => entry(n, 2)), { format: 'casual' })], // prettier-ignore
        locations,
        hash: '#deck-d',
      });

    await page.act('d-isbox').click();

    await eventually(async () => assert.equal((await state()).decks[0].loc, 'mine'));
    await holds(names.map(n => `2 ${n}@Deck`));
  });
});

describe('entering cards', () => {
  test('should add a pasted list with its finishes, and tell what is unknown', async t => {
    const { page, holds, state } = await openApp(t, { items: [own('a', 'Shock', 'box', 1, { sid: 's-Shock', setc: 'TST', setn: 'Test' })] }); // prettier-ignore
    await page.click('#b-add');
    await page.act('add-list').click();

    await page.fill('#ask textarea', '2 Shock (TST) Shock *F*\n1 Opt\n1 Nope');
    await page.selectOption('#ask [name=loc]', 'binder');
    await page.ok();

    await holds(['1 Shock@Boîte', '2 Shock@Classeur', '1 Opt@Classeur']);
    assert.equal((await state()).items.find(i => i.qty === 2).foil, 'foil');
    await eventually(async () => assert.match(await page.toast(), /Introuvables : Nope/));
  });

  test('should add nothing when Scryfall cannot be reached', async t => {
    const { page, site, holds } = await openApp(t, { items: [own('a', 'Shock', 'box', 1)] });
    await page.click('#b-add');
    await page.act('add-list').click();
    site.down = true;

    await page.fill('#ask textarea', '1 Opt');
    await page.ok();

    await eventually(async () => assert.match(await page.toast(), /Rien n’a été ajouté/));
    await holds(['1 Shock@Boîte']);
  });

  test('should create a deck that was just bought together with its cards', async t => {
    const { page, holds, holdsDecks, state } = await openApp(t, { hash: '#decks' });
    await page.act('new-deck').first().click();
    await page.fill('#ask [name=name]', 'Précon');
    await page.locator('#ask [name=kind][value=stored]').check();
    await page.fill('#ask [name=list]', 'Commander\n1 Boss\n\nDeck\n3 Island');
    await page.locator('#ask [name=have]').check();
    await page.ok();

    await holds(['1 Boss@Précon', '3 Island@Précon']);
    await holdsDecks(['1 Boss[cmd], 3 Island[main]']);
    assert.ok((await state()).decks[0].loc);
  });

  test('should correct the printing of a card', async t => {
    const { page, holds, state } = await openApp(t, { items: [own('a', 'Shock', 'box', 2)] });
    await page.locator('#list .face').first().click();
    await page.locator('dialog [role=tab]', { hasText: 'Impressions' }).click();
    await page.locator('[data-act=prints][data-all]').click();
    await page.locator('[data-act=print][data-sid=s2-Shock]').click();

    await page.act('is-print').click();

    await eventually(async () => assert.equal((await state()).items[0].sid, 's2-Shock'));
    await holds(['2 Shock@Boîte']);
  });
});

test('should reach a card, a deck or an action from the keyboard', async t => {
  const { page } = await openApp(t, { items: [own('a', 'Shock', 'box', 1, { sid: 's-Shock', lang: 'fr' })], decks: [mounted([])], locations, hash: '#stats' }); // prettier-ignore

  await page.keyboard.press('/');
  await page.fill('#go-q', 'shock');
  await eventually(async () => assert.match(await page.locator('#go-l [aria-selected=true]').textContent(), /Boîte/));
  await page.keyboard.press('Enter');
  await eventually(async () => assert.match(await page.locator('#dlg h2').first().textContent(), /Choc/));

  await page.keyboard.press('Control+k');
  await page.fill('#go-q', 'burn');
  await page.keyboard.press('Enter');
  await eventually(() => assert.match(page.url(), /#deck-d$/));

  await page.keyboard.press('Control+k');
  await page.fill('#go-q', 'x');
  await page.keyboard.press('Escape');
  await eventually(async () => assert.equal(await page.locator('dialog[open]').count(), 0));
});

test('should note what the collection is worth and show which prices moved', async t => {
  const { page, server } = await openApp(t, { items: [own('a', 'Shock', 'box', 2, { sid: 's-Shock' })] }),
    ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  await eventually(async () => assert.equal((await server.api('/api/history')).days.length, 1));
  assert.deepEqual((await server.api('/api/history')).days.map(d => [d.worth, d.copies]), [[2, 2]]); // prettier-ignore
  await server.api('/api/history', [{ day: ago(30), worth: 10, copies: 2, prices: { 's-Shock': { normal: 5 } } }]);

  await page.click('#nav a[href="#stats"]');

  await eventually(async () => assert.match(await page.locator('.moves').textContent(), /En baisse.*Shock.*▼ 80/s));
  await page.locator('.plot').hover();
  assert.match(await page.locator('.tip').textContent(), /€/);
});

test('should tell what a deck needs at the table', async t => {
  const { page } = await openApp(t, {
    items: [own('a', 'Boss', 'box', 1), own('b', 'Elf', 'box', 1)],
    decks: [deck('d', [entry('Boss', 1, 'cmd'), entry('Elf'), entry('Island', 9)])],
    hash: '#deck-d',
  });
  await page.locator('#dtabs [data-k=stats]').click();

  await eventually(async () => assert.match(await page.locator('#tab').textContent(), /Bracket 3 au minimum.*Boss.*Saproling/s)); // prettier-ignore
  assert.equal(await page.locator('.hand .card').count(), 7);
  await page.act('hand-draw').click();
  assert.equal(await page.locator('.hand .card').count(), 8);
  await page.act('hand-new').click();
  assert.equal(await page.locator('.hand .card').count(), 7);
});

test('should start quietly offline when only the prices are old', async t => {
  const { page, site, server } = await openApp(t, { items: [own('a', 'Shock', 'box', 2, { sid: 's-Shock' })] });
  await eventually(async () => assert.equal((await server.api('/api/history')).days.length, 1));
  const cards = await server.api('/api/cards');
  await server.api('/api/cards', cards.filter(c => c.id === 's-Shock').map(c => ({ ...c, at: Date.now() - 3 * 864e5 }))); // prettier-ignore
  site.down = true;
  const tried = page.waitForEvent('requestfailed');

  await page.reload();
  await tried;

  await eventually(async () => assert.equal(await page.locator('#list .card').count(), 1));
  await eventually(async () => assert.ok(await page.locator('#sync').isHidden()));
});
