/* When things go wrong: failures, two devices, another language. */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deck, entry } from '../helpers/builders.mjs';
import { closeBrowser, eventually, openApp, own } from '../helpers/app.mjs';

after(closeBrowser);

const items = [own('a', 'Shock', 'box', 3)];

test('should show again what is saved when a change is refused', async t => {
  const { page, holds } = await openApp(t, { items });
  await page.locator('.card .face').first().click();
  let release, refused = 0; // prettier-ignore
  const gate = new Promise(done => (release = done));
  await page.route('**/api/patch', async route => {
    if (refused++) return route.continue();
    await gate;
    await route.abort();
  });

  await page.locator('[data-e=loc]').selectOption('binder');
  await page.act('inc').click();
  release();

  await eventually(async () => assert.match(await page.toast(), /Non enregistré/));
  assert.equal(await page.locator('.copy .stp b').textContent(), '3');
  assert.equal(await page.locator('[data-e=loc]').inputValue(), 'box');
  await holds(['3 Shock@Boîte']);
});

test('should not overwrite what another device just did', async t => {
  const { page, device, holds } = await openApp(t, { items }),
    phone = await device();
  await phone.locator('.card .face').first().click();
  await phone.locator('[data-e=loc]').selectOption('binder');
  await holds(['3 Shock@Classeur']);

  await page.locator('.card .face').first().click();
  await page.act('inc').click();

  await eventually(async () => assert.match(await page.toast(), /changé sur un autre appareil/));
  assert.equal(await page.locator('[data-e=loc]').inputValue(), 'binder');
  await holds(['3 Shock@Classeur']);
});

test('should keep the message on screen when the details of the card are drawn again', async t => {
  const { page } = await openApp(t, { items });
  await page.locator('.card .face').first().click();

  await page.locator('[data-e=loc]').selectOption('binder');
  await eventually(async () => assert.match(await page.toast(), /Carte modifiée/));
  await page.locator('#ctabs [data-k=prints]').click();

  assert.match(await page.toast(), /Carte modifiée/);
  await page.act('undo').click();
  await eventually(async () => assert.equal(await page.locator('[data-e=loc]').inputValue(), 'box'));
});

test('should stay usable when Scryfall is down', async t => {
  const { page, site, holds } = await openApp(t, { items, decks: [deck('d', [entry('Shock')])] });
  site.down = true;

  await page.reload();
  await eventually(async () => assert.match(await page.locator('#sync').textContent(), /Scryfall est injoignable/));
  await page.locator('.card .face').first().click();
  await page.act('inc').click();

  await holds(['4 Shock@Boîte']);
});

test('should merge entries saved twice in a deck by an earlier version', async t => {
  const { page } = await openApp(t, {
    decks: [deck('d', [entry('Shock'), entry('Shock', 2)], { format: 'casual' })],
    hash: '#deck-d',
  });

  assert.equal(await page.locator('#main .card[data-k=shock][data-z]').count(), 1);
  assert.equal(await page.locator('#main .q').textContent(), '×3');
});

for (const [locale, home, name] of [
  ['fr-FR', 'Ma collection', 'Choc'],
  ['en-US', 'My collection', 'Shock'],
])
  describe(`in ${locale}`, () => {
    const data = {
      locale,
      items: [own('a', 'Shock', 'box', 3, { lang: locale.slice(0, 2) }), own('b', 'Adeliz', 'box', 1)],
      decks: [deck('d', [entry('Adeliz', 1, 'cmd'), entry('Shock'), entry('Duress')])],
    };

    test('should open every page and every tab of a deck without an error', async t => {
      const { page } = await openApp(t, data);
      assert.equal(await page.locator('h1').textContent(), home);
      await page.locator('.card .nm', { hasText: name }).waitFor();

      for (const h of ['#locations', '#location-box', '#decks', '#stats', '#deck-d', '#deck-gone', '#%E0%A4%A']) {
        await page.evaluate(x => (location.hash = x), h);
        await page.waitForSelector('#main > *');
      }
      await page.evaluate(() => (location.hash = '#deck-d'));
      for (const k of ['build', 'pick', 'missing', 'stats', 'deck']) {
        await page.click(`#dtabs [data-k=${k}]`);
        await page.waitForSelector('#tab > *');
      }
    });

    test('should show the commander once', async t => {
      const { page } = await openApp(t, { ...data, hash: '#deck-d' });

      assert.equal(await page.locator('#main [data-k=adeliz]').count(), 1);
    });
  });
