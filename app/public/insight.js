/* What the app can tell about prices and decks. Nothing here knows about the page or the network. */

import { groupBy, sum } from './collection.js';
import { norm } from './decklist.js';

/* ---------- Prices over time ---------- */
const FINISHES = ['normal', 'foil', 'etched'];
/* Today's page of the history: what the collection is worth, and the price of each printing in each finish. */
export function dayOf(items, price, day) {
  const prices = {};
  for (const i of items) if (i.sid) (prices[i.sid] ??= {})[i.foil] = price(i);
  return {
    day,
    worth: Math.round(sum(items, i => i.qty * price(i)) * 100) / 100,
    copies: sum(items, i => i.qty),
    prices,
  };
}
/**
 * What changed since a past page of the history, for the cards owned today.
 * total: difference in value due to prices alone
 * moves: [{ item, qty, from, to }], the largest first. Changes below 10 % or 50 cents are noise.
 */
export function priceMoves(items, price, past) {
  const all = [...groupBy(items.filter(i => i.sid && FINISHES.includes(i.foil)), i => i.sid + '|' + i.foil).values()] // prettier-ignore
    .map(l => ({ item: l[0], qty: sum(l, i => i.qty), from: past?.[l[0].sid]?.[l[0].foil], to: price(l[0]) }))
    .filter(m => m.from > 0 && m.to > 0);
  return {
    total: sum(all, m => m.qty * (m.to - m.from)),
    moves: all
      .filter(m => Math.abs(m.to - m.from) >= 0.5 && Math.abs(m.to - m.from) >= m.from * 0.1)
      .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from)),
  };
}

/* ---------- Finding anything by its name ---------- */
/* entries: [{ names, … }]. The best first: the exact name, its beginning, the beginning of a word, then anywhere. */
export function findByName(query, entries, max) {
  const words = norm(query).split(/\s+/).filter(Boolean),
    want = words.join(' ');
  if (!want) return [];
  const rank = name => {
    const n = norm(name);
    if (!words.every(w => n.includes(w))) return 9;
    return n === want ? 0 : n.startsWith(want) ? 1 : (' ' + n).includes(' ' + want) ? 2 : 3;
  };
  return entries
    .map(e => [Math.min(...e.names.filter(Boolean).map(rank)), e])
    .filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0])
    .slice(0, max)
    .map(([, e]) => e);
}

/* ---------- Getting ready to play ---------- */
/* Commander brackets, as far as Game Changers go: none up to 2, three at most in 3, any number from 4. */
export const bracketOf = changers => (!changers ? 1 : changers <= 3 ? 3 : 4);

/* The cards of a deck in random order. random: () → number from 0 to 1, excluded */
export function shuffle(entries, random) {
  const out = entries.flatMap(c => Array(c.q).fill(c));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* Tokens a deck makes: [{ n, t: type, by: [cards] }]. cards: [{ card, tokens: [{ n, t }] }] */
export function tokensOf(cards) {
  const out = new Map();
  for (const { card, tokens } of cards)
    for (const { n, t } of tokens ?? []) {
      const x = out.get(n + '|' + t) ?? out.set(n + '|' + t, { n, t, by: [] }).get(n + '|' + t);
      if (!x.by.includes(card)) x.by.push(card);
    }
  return [...out.values()].sort((a, b) => b.by.length - a.by.length || a.n.localeCompare(b.n));
}
