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

test('should open on a phone from the code shown, and say so', async t => {
  const { page, server } = await openApp(t, { items: [own('a', 'Shock', 'box', 2)] });
  await page.click('#b-more');
  await page.act('phone').click();
  await page.locator('.qr').waitFor();
  const { active, links } = (await server.api('/api/app')).network;
  assert.ok(active);
  if (!links.length) return t.skip('this computer has no network');
  assert.match(await page.locator('.linked').textContent(), /En attente/);

  const phone = await page.context().browser().newContext();
  t.after(() => phone.close());
  await phone.route(/scryfall/, route => route.abort());
  await phone.route('https://mail.example/**', route =>
    route.fulfill({ contentType: 'text/html', body: `<a href="${links[0]}">My collection</a>` }),
  );
  const screen = await phone.newPage();
  await screen.goto('https://mail.example/'); // The link was sent rather than scanned
  await screen.click('a');

  await eventually(async () => assert.match(await screen.locator('#main').textContent(), /2 cards/));
  await eventually(async () => assert.match(await page.locator('.linked').textContent(), /1 appareil connecté/));
  await page.act('network-off').click();
  await eventually(async () => assert.equal(await page.locator('.qr').count(), 0));
  await assert.rejects(screen.goto(links[0]));
});

test('should not move the page while cards are being looked up', async t => {
  const { page, site } = await openApp(t, { items: [own('a', 'Shock', 'box', 2, { sid: 's-Shock' })] });
  await eventually(async () => assert.ok(site.calls.includes('/sets') && (await page.locator('#sync').isHidden())));
  const top = () => page.locator('#main').evaluate(x => x.getBoundingClientRect().top),
    before = await top();
  let release;
  site.wait = { path: /collection$/, until: new Promise(done => (release = done)) };

  await page.evaluate(() => fetch('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ id: 's-Shock', at: 0 }]) })); // prettier-ignore
  await page.reload();
  await page.locator('#sync').waitFor();

  assert.equal(await top(), before);
  release();
});
