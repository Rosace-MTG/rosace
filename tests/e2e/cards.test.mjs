import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closeBrowser, eventually, openApp, own } from '../helpers/app.mjs';

after(closeBrowser);

const CSV = `Binder Name,Binder Type,Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,Scryfall ID,Purchase price,Condition,Language
Rouge,binder,Shock,TST,Test,Shock,normal,common,3,s-Shock,0.1,near_mint,en
Bleu,binder,Opt,TST,Test,Opt,normal,common,1,s-Opt,0.2,near_mint,en`;
const file = (text, name = 'collection.csv') => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const select = async (page, ...names) => {
  await page.act('selmode').click();
  for (const n of names) await page.locator('.card', { hasText: n }).locator('.face').click();
};

describe('import', () => {
  test('should fill an empty collection, one location per binder', async t => {
    const { page, holds } = await openApp(t, { locations: [] });

    await page.setInputFiles('#file', file(CSV));
    await page.act('imp-go').click();

    await holds(['3 Shock@Rouge', '1 Opt@Bleu']);
    assert.equal(await page.locator('#list .card').count(), 2);
  });

  test('should have nothing to add when the same file comes back', async t => {
    const { page, holds } = await openApp(t, { locations: [] });
    await page.setInputFiles('#file', file(CSV));
    await page.act('imp-go').click();
    await holds(['3 Shock@Rouge', '1 Opt@Bleu']);

    await page.setInputFiles('#file', file(CSV));
    for (const mode of ['missing', 'sync', 'all']) {
      await page.check(`[name=mode][value=${mode}]`);
      assert.equal(await page.act('imp-go').isDisabled(), true, mode);
    }
    await page.check('[name=mode][value=add]');
    assert.equal(await page.act('imp-go').isDisabled(), false);
  });

  test('should undo an import in one step', async t => {
    const { page, holds } = await openApp(t, { items: [own('a', 'Shock', 'box', 1)] });
    await page.setInputFiles('#file', file(CSV));
    await page.check('[name=mode][value=add]');
    await page.act('imp-go').click();
    await holds(['1 Shock@Boîte', '3 Shock@Rouge', '1 Opt@Bleu']);

    await page.act('undo').click();

    await holds(['1 Shock@Boîte']);
  });

  test('should explain that a file is not a collection and change nothing', async t => {
    const { page, holds } = await openApp(t, { items: [own('a', 'Shock', 'box', 1)] });

    await page.setInputFiles('#file', file('a,b\n1,2'));

    await eventually(async () => assert.match(await page.toast(), /format non reconnu/));
    await holds(['1 Shock@Boîte']);
  });
});

describe('add a card', () => {
  test('should add each click to the same row, and look it up in the chosen language', async t => {
    const { page, holds, state } = await openApp(t);

    await page.click('#b-add');
    await page.fill('#find-q', 'Shock');
    await page.fill('#a-qty', '2');
    await page.act('add-it').click();
    await page.act('add-it').click();

    await holds(['4 Shock@Boîte']);
    assert.equal((await state()).items[0].lang, 'fr');
    await page.keyboard.press('Escape');
    await page.locator('.card .nm', { hasText: 'Choc' }).waitFor();
  });

  test('should complete a card added while others are still being looked up', async t => {
    const { page, site, holds } = await openApp(t);
    let release;
    site.wait = { path: /Shock\/fr$/, until: new Promise(done => (release = done)) };
    await page.click('#b-add');
    await page.fill('#find-q', 'Shock');
    await page.act('add-it').click();
    await eventually(() => assert.ok(site.calls.some(x => site.wait.path.test(x))));

    await page.fill('#find-q', 'Island');
    await page.locator('[data-act=add-it][aria-label*=Island]').first().click();
    await holds(['1 Shock@Boîte', '1 Island@Boîte']);
    release();
    await page.keyboard.press('Escape');

    await page.locator('.card .nm', { hasText: 'Île' }).waitFor();
  });
});

describe('selected cards', () => {
  const items = [own('a', 'Shock', 'box', 4), own('b', 'Shock', 'binder', 1), own('c', 'Opt', 'box', 1)];

  test('should move only the number asked for', async t => {
    const { page, holds } = await openApp(t, { items });

    await select(page, 'Shock');
    await page.act('b-move').click();
    await page.selectOption('#ask [name=loc]', 'binder');
    await page.fill('#ask [name=n]', '2');
    await page.ok();

    await holds(['2 Shock@Boîte', '3 Shock@Classeur', '1 Opt@Boîte']);
  });

  test('should delete them, then bring them back with Ctrl+Z', async t => {
    const { page, holds } = await openApp(t, { items });

    await select(page, 'Shock', 'Opt');
    await page.act('b-del').click();
    await page.ok();
    await holds([]);
    await page.keyboard.press('Control+z');

    await holds(['4 Shock@Boîte', '1 Shock@Classeur', '1 Opt@Boîte']);
  });

  test('should not create cards when Ctrl+Z is pressed while choosing where they go', async t => {
    const { page, holds } = await openApp(t, { items: [own('a', 'Shock', 'box', 3)] });
    await page.locator('.card .face').first().click();
    await page.act('dec').click();
    await holds(['2 Shock@Boîte']);
    await page.keyboard.press('Escape');

    await select(page, 'Shock');
    await page.act('b-move').click();
    await page.selectOption('#ask [name=loc]', 'binder');
    await page.keyboard.press('Control+z');
    await page.ok();

    await holds(['2 Shock@Classeur']);
  });

  test('should merge copies that become identical', async t => {
    const { page, holds } = await openApp(t, {
      items: [own('a', 'Shock', 'box', 2), own('b', 'Shock', 'box', 1, { cond: 'played' })],
    });

    await select(page, 'Shock');
    await page.act('b-edit').click();
    await page.selectOption('#ask [name=cond]', 'mint');
    await page.ok();

    await holds(['3 Shock@Boîte']);
  });
});

describe('backup', () => {
  const items = [own('a', 'Shock', 'box', 4), own('c', 'Opt', 'binder', 1)];

  test('should restore exactly what was saved', async t => {
    const wishes = [{ id: 'w', k: 'elf', n: 'Elf', q: 2, price: 1, added: '2026-01-01' }],
      { page, state, holds, server } = await openApp(t, { items, wishes }),
      before = await state();
    await server.api('/api/history', [{ day: '2026-01-02', worth: 12, copies: 5 }]);
    await page.click('#b-more');
    const [download] = await Promise.all([page.waitForEvent('download'), page.act('backup').click()]),
      backup = readFileSync(await download.path(), 'utf8');
    await page.act('wipe').click();
    await page.ok();
    await holds([]);

    await page.click('#b-more');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.act('restore').click()]);
    await chooser.setFiles(file(backup, 'backup.json'));
    await page.ok();

    await holds(['4 Shock@Boîte', '1 Opt@Classeur']);
    const { rev, ...now } = await state(),
      { rev: earlier, ...was } = before;
    assert.deepEqual(now, was);
    assert.match(backup, /"day":"2026-01-02"/);
  });

  for (const [what, text] of [
    ['is not JSON', '{'],
    ['comes from another app', '{"items":[]}'],
    ['is incomplete', '{"app":"collection-magic","items":[]}'],
  ])
    test(`should refuse a file that ${what} and change nothing`, async t => {
      const { page, holds } = await openApp(t, { items });

      await page.click('#b-more');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.act('restore').click()]);
      await chooser.setFiles(file(text, 'backup.json'));

      await eventually(async () => assert.match(await page.toast(), /Impossible de restaurer/));
      await holds(['4 Shock@Boîte', '1 Opt@Classeur']);
    });
});

test('should pour the cards of a location into another one and delete it', async t => {
  const { page, holds, state } = await openApp(t, {
    items: [own('a', 'Shock', 'box', 4), own('b', 'Shock', 'binder', 1)],
    hash: '#locations',
  });

  await page.locator('[data-act=edit-loc][data-id=box]').click();
  await page.selectOption('#ask [name=do]', 'mbinder');
  await page.ok();

  await holds(['5 Shock@Classeur']);
  assert.equal((await state()).locations.length, 1);
});

test('should find the cards of two colors at once, then of exactly these', async t => {
  const names = ['Duo', 'Trio', 'Ember', 'Shock', 'Island'],
    { page } = await openApp(t, { items: names.map(n => own(n, n, 'box', 1, { sid: 's-' + n })) }),
    shows = expected =>
      eventually(async () => assert.deepEqual((await page.locator('#list .nm').allTextContents()).sort(), expected)),
    press = k => page.click(`.mana [data-k=${k}]`),
    mode = m => page.selectOption('.cmode', m);
  await shows(['Duo', 'Ember', 'Island', 'Shock', 'Trio']);

  await press('U');
  await press('R');
  await shows(['Ember', 'Shock']);
  await press('M');
  await shows(['Duo', 'Trio']);
  await mode('only');
  await shows(['Duo']);
  await press('M');
  await mode('deck');
  await shows(['Duo', 'Ember', 'Island', 'Shock']);

  await page.act('clear-all').click();
  await shows(['Duo', 'Ember', 'Island', 'Shock', 'Trio']);
});

test('should send the colors wanted to Scryfall', async t => {
  const { page, site } = await openApp(t, {
    decks: [{ id: 'd', name: 'D', format: 'casual', loc: null, note: null, cards: [], created: '2026-01-01' }],
    hash: '#deck-d',
  });
  await page.locator('#dtabs [data-k=build]').click();
  await page.click('[data-act=b-src][data-k=all]');

  for (const k of ['U', 'R', 'M']) await page.click(`.mana [data-k=${k}]`);

  await eventually(() =>
    assert.ok(
      site.asked.some(q => q.includes('(c:m c>=ur -t:land)')),
      String(site.asked),
    ),
  );
});
