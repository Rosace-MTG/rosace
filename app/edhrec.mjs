// EDHREC: which cards are played with a given commander, or with a given card. It has no official API: this
// reads the data files of its website, and the app must keep working when they change or cannot be reached.
const BASE = 'https://json.edhrec.com/pages',
  DAY = 864e5,
  cache = new Map(); // path → { at, page }

/* "Sythis, Harvest's Hand" → "sythis-harvests-hand" */
export const slugOf = name =>
  String(name)
    .split(' // ')[0]
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');

/* Keeps what suggestions need. rate: share of the decks playing the card; syn: how much more than in other
   decks (commanders); lift: how many times more often than by chance (cards). */
export function readPage(json, slug) {
  const dict = json?.container?.json_dict;
  if (!Array.isArray(dict?.cardlists)) return null;
  const cards = new Map();
  let decks = Number(dict.card?.num_decks) || 0;
  for (const l of dict.cardlists) {
    if (/commanders$/.test(l?.tag)) continue;
    for (const c of l?.cardviews ?? []) {
      const rate = c.num_decks / c.potential_decks;
      if (typeof c.name !== 'string' || !(rate >= 0 && rate <= 1)) continue;
      decks = Math.max(decks, c.potential_decks);
      cards.set(c.name, { n: c.name, rate, syn: Number(c.synergy) || 0, lift: Number(c.lift) || 0 });
    }
  }
  return { slug, decks, cards: [...cards.values()] };
}

async function fetchPage(kind, slug, redirected = false) {
  const r = await fetch(`${BASE}/${kind}/${slug}.json`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (r.status === 403 || r.status === 404) return null; // No such page
  if (!r.ok) throw new Error('EDHREC answered ' + r.status);
  const json = await r.json(),
    target = new RegExp(`^/${kind}/([a-z0-9-]+)$`).exec(json?.redirect ?? '')?.[1];
  if (target && !redirected) return fetchPage(kind, target, true);
  return readPage(json, slug);
}
async function cached(key, load) {
  const known = cache.get(key);
  if (known && Date.now() - known.at < DAY) return known.page;
  const page = await load();
  cache.set(key, { at: Date.now(), page });
  return page;
}

/** @param names one commander, or two that lead the deck together. Resolves to null when EDHREC has no page. */
export async function commanderPage(names) {
  const slugs = names.map(slugOf).filter(Boolean).sort();
  if (!slugs.length || slugs.length > 2) return null;
  const either = slugs.join('-'),
    other = slugs[1] && slugs.toReversed().join('-');
  return cached('commanders/' + either, async () => {
    return (await fetchPage('commanders', either)) ?? (other ? await fetchPage('commanders', other) : null);
  });
}

/** What is played with each of these cards, at most ten: one page per name, null when EDHREC has none. */
export async function cardPages(names) {
  const todo = names.slice(0, 10).map((name, i) => [slugOf(name), i]),
    out = todo.map(() => null);
  let error = null,
    answered = 0;
  const work = async () => {
    for (let job; (job = todo.shift());) {
      const [slug, i] = job;
      try {
        if (slug) out[i] = await cached('cards/' + slug, () => fetchPage('cards', slug));
        answered++;
      } catch (e) {
        error = e;
      }
    }
  };
  await Promise.all([work(), work(), work()]);
  if (error && !answered) throw error;
  return out;
}
