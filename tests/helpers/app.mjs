/* The app as someone uses it: the real page in Chrome, on the real server. Only the other sites are replaced. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { copies, listed, row } from './builders.mjs';
import { launch } from './server.mjs';

const TYPES = {
  Adeliz: 'Legendary Creature — Human Wizard',
  Boss: 'Legendary Creature — Elf',
  Island: 'Basic Land — Island',
  Elf: 'Creature — Elf',
};
const FRENCH = { Shock: 'Choc', Island: 'Île' };
const NAMES = ['Adeliz', 'Boss', 'Island', 'Elf', 'Shock', 'Opt', 'Ponder', 'Duress', 'Duo', 'Trio', 'Ember'];
const PAINT = { Duo: ['U', 'R'], Trio: ['U', 'R', 'G'], Ember: ['R'] }; // The others are blue
/* A card as Scryfall gives it. */
const scryfall = (name, lang = 'en') => ({
  id: 's-' + name,
  oracle_id: 'o-' + name,
  name,
  lang,
  ...(lang === 'fr' && FRENCH[name] && { printed_name: FRENCH[name] }),
  type_line: TYPES[name] ?? 'Instant',
  oracle_text: `Text of ${name}.`,
  mana_cost: TYPES[name]?.includes('Land') ? '' : '{U}',
  cmc: TYPES[name]?.includes('Land') ? 0 : 1,
  colors: TYPES[name]?.includes('Land') ? [] : (PAINT[name] ?? ['U']),
  color_identity: PAINT[name] ?? ['U'],
  set: 'tst',
  set_name: 'Test',
  collector_number: name,
  rarity: 'common',
  prices: { eur: '1.00', eur_foil: '2.00' },
  legalities: { commander: 'legal', modern: 'legal' },
  released_at: '2026-01-01',
  layout: 'normal',
  ...(name === 'Boss' && { game_changer: true }),
  ...(name === 'Elf' && {
    all_parts: [{ id: 't', component: 'token', name: 'Saproling', type_line: 'Token Creature — Saproling' }],
  }),
});
/* The same card in another set. */
const reprint = name => ({ ...scryfall(name), id: 's2-' + name, set: 'alt', set_name: 'Autre édition' });
function answer(url, body) {
  if (url.pathname === '/cards/collection') {
    const ask = id =>
      NAMES.find(n => 's-' + n === id.id || n.toLowerCase() === (id.name ?? id.collector_number)?.toLowerCase());
    return { data: body.identifiers.map(ask).filter(Boolean).map(n => scryfall(n)) }; // prettier-ignore
  }
  if (url.pathname === '/cards/search') {
    const q = url.searchParams.get('q').toLowerCase(),
      data = NAMES.filter(n => q.includes(n.toLowerCase())).flatMap(n =>
        url.searchParams.get('unique') === 'prints' ? [scryfall(n), reprint(n)] : [scryfall(n)],
      );
    return data.length ? { data, total_cards: data.length } : null;
  }
  if (url.pathname === '/sets') return { data: [{ code: 'tst', name: 'Test', card_count: 9 }] };
  const [, , , name, lang] = url.pathname.split('/');
  return lang && NAMES.includes(name) ? scryfall(name, lang) : null;
}

let browser;
export const closeBrowser = () => browser?.close();
const chrome = async () =>
  (browser ??= await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  ));

export const BOXES = [
  { id: 'box', name: 'Boîte', src: null, note: null, ord: 1 },
  { id: 'binder', name: 'Classeur', src: null, note: null, ord: 2 },
];
export const own = (id, name, loc, qty, fields) => row(id, name, loc, qty, { num: name, ...fields });

/* Tries again until it holds: nothing waits for a fixed time. */
export async function eventually(check, ms = 6000) {
  for (const end = Date.now() + ms; ;) {
    try {
      return await check();
    } catch (e) {
      if (Date.now() > end) throw e;
      await new Promise(r => setTimeout(r, 25));
    }
  }
}

/**
 * site.down: Scryfall cannot be reached; site.wait = { path, until }: it answers these requests later
 * Opens the app with some cards and decks. The test fails if the page has an error, whatever else it checks.
 * holds(items) / holdsDecks(texts): the server ends up with exactly this
 */
export async function openApp(
  t,
  { items = [], decks = [], wishes = [], locations = BOXES, locale = 'fr-FR', hash = '', updater } = {},
) {
  const server = await launch(t, { updater });
  await server.api('/api/patch', {
    locations: { put: locations },
    items: { put: items },
    decks: { put: decks },
    wishes: { put: wishes },
  });
  const site = { down: false, wait: null, calls: [], asked: [] };
  async function device() {
    const context = await (await chrome()).newContext({ locale, viewport: { width: 1300, height: 900 } }),
      page = await context.newPage(),
      errors = [];
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => errors.push(e.stack ?? String(e)));
    t.after(async () => {
      await context.close();
      assert.deepEqual(errors, [], 'errors in the page');
    });
    await context.route(
      url => url.origin !== server.url,
      async route => {
        const url = new URL(route.request().url());
        if (url.host !== 'api.scryfall.com' || site.down) return route.abort();
        site.calls.push(url.pathname);
        if (url.searchParams.has('q')) site.asked.push(url.searchParams.get('q'));
        if (site.wait?.path.test(url.pathname)) await site.wait.until;
        const json = answer(url, route.request().postDataJSON());
        await route.fulfill(json ? { json } : { status: 404, json: {} }).catch(() => {});
      },
    );
    await context.route(/\/api\/(edhrec|combos)/, route => {
      const cards = new URL(route.request().url()).searchParams.getAll('card');
      return route.fulfill({
        json: route.request().url().includes('combos') ? [] : cards.length ? cards.map(() => null) : null,
      });
    });
    await page.goto(server.url + '/' + hash);
    await page.waitForSelector('#main > *');
    return Object.assign(page, {
      /* A button of the page, or of the dialog in front of it. */
      act: name =>
        page
          .locator(
            `dialog[open] [data-act="${name}"]:visible, body:not(:has(dialog[open])) [data-act="${name}"]:visible`,
          )
          .first(),
      ok: () => page.click('#ask .hot'),
      toast: () => page.locator('#toast').textContent(),
    });
  }
  const page = await device(),
    state = () => server.api('/api/state');
  return {
    server,
    site,
    page,
    device,
    state,
    holds: expected =>
      eventually(async () => {
        const { items, locations } = await state(),
          name = id => locations.find(l => l.id === id).name;
        assert.deepEqual(items.map(i => `${i.qty} ${i.name}@${name(i.loc)}`).sort(), [...expected].sort());
      }),
    holdsDecks: expected =>
      eventually(async () => {
        assert.deepEqual((await state()).decks.map(d => listed(d.cards)), expected); // prettier-ignore
      }),
    total: async () => copies((await state()).items),
  };
}
