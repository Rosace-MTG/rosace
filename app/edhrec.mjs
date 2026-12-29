// EDHREC: how often each card is played with a given commander. It has no official API: this reads the
// data files of its website, and the app must keep working when they change or cannot be reached.
const BASE = 'https://json.edhrec.com/pages',
  DAY = 864e5,
  cache = new Map(); // slug → { at, page }

/* "Sythis, Harvest's Hand" → "sythis-harvests-hand" */
export const slugOf = name =>
  String(name)
    .split(' // ')[0]
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');

/* Keeps what suggestions need: share of the decks playing the card, and how much more than in other decks. */
export function readPage(json, slug) {
  const dict = json?.container?.json_dict;
  if (!Array.isArray(dict?.cardlists)) return null;
  const cards = new Map();
  let decks = Number(dict.card?.num_decks) || 0;
  for (const c of dict.cardlists.flatMap(l => l?.cardviews ?? [])) {
    const rate = c.num_decks / c.potential_decks;
    if (typeof c.name !== 'string' || !(rate >= 0 && rate <= 1)) continue;
    decks = Math.max(decks, c.potential_decks);
    cards.set(c.name, { n: c.name, rate, syn: Number(c.synergy) || 0 });
  }
  return { slug, decks, cards: [...cards.values()] };
}

async function fetchPage(slug, redirected = false) {
  const r = await fetch(`${BASE}/commanders/${slug}.json`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (r.status === 403 || r.status === 404) return null; // No such page
  if (!r.ok) throw new Error('EDHREC answered ' + r.status);
  const json = await r.json(),
    target = /^\/commanders\/([a-z0-9-]+)$/.exec(json?.redirect ?? '')?.[1];
  if (target && !redirected) return fetchPage(target, true);
  return readPage(json, slug);
}

/** @param names one commander, or two that lead the deck together. Resolves to null when EDHREC has no page. */
export async function commanderPage(names) {
  const slugs = names.map(slugOf).filter(Boolean).sort();
  if (!slugs.length || slugs.length > 2) return null;
  const key = slugs.join('-'),
    known = cache.get(key);
  if (known && Date.now() - known.at < DAY) return known.page;
  const page = (await fetchPage(key)) ?? (slugs[1] ? await fetchPage(slugs.reverse().join('-')) : null);
  cache.set(key, { at: Date.now(), page });
  return page;
}
