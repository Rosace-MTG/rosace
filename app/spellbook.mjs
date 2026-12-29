// Commander Spellbook: the combos that a list of cards contains, and those it is one card short of.
const API = 'https://backend.commanderspellbook.com/find-my-combos',
  HOUR = 36e5,
  cache = new Map(); // deck → { at, combos }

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

export async function findCombos({ commanders = [], cards = [] }) {
  const list = names => [...new Set(names.map(String))].sort().slice(0, 300),
    deck = { commanders: list(commanders), main: list(cards) },
    key = JSON.stringify(deck),
    known = cache.get(key);
  if (known && Date.now() - known.at < HOUR) return known.combos;
  const entries = names => names.map(card => ({ card, quantity: 1 }));
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ commanders: entries(deck.commanders), main: entries(deck.main) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error('Commander Spellbook answered ' + r.status);
  const combos = readCombos((await r.json()).results);
  if (cache.size > 50) cache.clear();
  cache.set(key, { at: Date.now(), combos });
  return combos;
}
