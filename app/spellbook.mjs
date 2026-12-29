// Commander Spellbook: the combos that a list of cards contains, those it is one card short of, and those of a card.
const API = 'https://backend.commanderspellbook.com',
  HOUR = 36e5,
  cache = new Map(); // deck or card → { at, combos }

/* Keeps what suggestions need from a combo. */
const brief = v => ({
  id: String(v.id),
  cards: v.uses.map(u => u.card.name),
  leads: v.uses.filter(u => u.mustBeCommander).map(u => u.card.name),
  also: (v.requires ?? []).map(r => r.template.name),
  gives: (v.produces ?? []).map(p => p.feature.name),
  pop: v.popularity ?? 0,
});
export function readCombos(results) {
  const list = (...names) => [
    ...new Map(names.flatMap(n => results?.[n] ?? []).map(v => [String(v.id), brief(v)])).values(),
  ];
  return {
    have: list('included'),
    near: list(
      'almostIncluded',
      'almostIncludedByAddingColors',
      'almostIncludedByChangingCommanders',
      'almostIncludedByAddingColorsAndChangingCommanders',
    ),
  };
}

async function cached(key, load) {
  const known = cache.get(key);
  if (known && Date.now() - known.at < HOUR) return known.combos;
  const combos = await load();
  if (cache.size > 200) cache.clear();
  cache.set(key, { at: Date.now(), combos });
  return combos;
}
async function ask(path, options) {
  const r = await fetch(API + path, { ...options, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error('Commander Spellbook answered ' + r.status);
  return (await r.json()).results;
}

export async function findCombos({ commanders = [], cards = [] }) {
  const list = names => [...new Set(names.map(String))].sort().slice(0, 300),
    deck = { commanders: list(commanders), main: list(cards) },
    entries = names => names.map(card => ({ card, quantity: 1 }));
  return cached(JSON.stringify(deck), async () =>
    readCombos(
      await ask('/find-my-combos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ commanders: entries(deck.commanders), main: entries(deck.main) }),
      }),
    ),
  );
}

/** The most popular combos using a card. */
export async function cardCombos(name) {
  const query = new URLSearchParams({
    q: `card="${String(name).replace(/["\\]/g, '')}"`,
    ordering: '-popularity',
    limit: '40',
  });
  return cached('card ' + query, async () => {
    const list = await ask('/variants/?' + query, { headers: { Accept: 'application/json' } });
    return (list ?? []).map(brief);
  });
}
