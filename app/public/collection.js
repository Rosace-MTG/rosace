/* What happens to the cards of the collection: merging, moving, importing, finding those of a deck.
   Nothing here knows about the page or the network. A row is a stack of identical cards at one location, and every
   action returns a patch: { items: { put: [rows], del: [ids] }, … }. Except when cards are added or removed on
   purpose, an action never changes how many there are.
   lent: who has these copies for now. They keep their location: it is where they go back.
   home: where copies stored with a deck come from, to put them back there. Only a hint: stacks are merged without it. */

import { findMissing, printingKey } from './importers.js';

export const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
export const groupBy = (a, f) => {
  const m = new Map();
  for (const x of a) {
    const k = f(x);
    (m.get(k) ?? m.set(k, []).get(k)).push(x);
  }
  return m;
};
export const uid = () =>
  [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

/* Cards that can be stacked together: same printing, same state. */
export const same = i =>
  [printingKey(i), i.foil, i.cond, i.lang, +!!i.misprint, +!!i.altered, +!!i.signed, +!!i.proxy, i.lent || ''].join(
    '|',
  );
const stack = i => i.loc + '|' + same(i);
const whole = n => Math.max(0, Math.floor(+n) || 0);

/* Prepares a change to the collection. Copies are always merged with identical ones at the same location. */
export function merger(items, newId = uid) {
  const rows = new Map(items.map(i => [i.id, i])),
    changed = new Set(),
    index = new Map();
  for (const i of items) if (!index.has(stack(i))) index.set(stack(i), i.id);
  const known = new Set(rows.keys());
  const put = row => {
      rows.set(row.id, row);
      changed.add(row.id);
    },
    drop = row => {
      rows.delete(row.id);
      changed.add(row.id);
      if (index.get(stack(row)) === row.id) index.delete(stack(row));
    };
  const m = {
    add(row, qty) {
      const n = whole(qty);
      if (!n) return 0;
      const o = rows.get(index.get(stack(row)));
      if (o) put({ ...o, qty: o.qty + n, ...(!o.home && row.home && { home: row.home }) });
      else {
        const id = newId();
        put({ ...row, id, qty: n });
        index.set(stack(row), id);
      }
      return n;
    },
    /* Returns how many were really there to be taken. */
    take(id, qty) {
      const o = rows.get(id),
        n = Math.min(o?.qty ?? 0, whole(qty));
      if (!n) return 0;
      if (o.qty > n) put({ ...o, qty: o.qty - n });
      else drop(o);
      return n;
    },
    /* Moves or changes copies: only those that exist, hence none can appear or be lost. */
    move(id, qty, fields) {
      const o = rows.get(id);
      if (!o) return 0;
      const to = { ...o, ...fields };
      if (stack(to) === stack(o)) return 0;
      const n = m.take(id, qty);
      if (n === o.qty && !index.has(stack(to))) {
        put(to); // The whole stack: it stays the same row
        index.set(stack(to), id);
      } else m.add(to, n);
      return n;
    },
    get patch() {
      return {
        items: {
          put: [...changed].filter(id => rows.has(id)).map(id => rows.get(id)),
          del: [...changed].filter(id => !rows.has(id) && known.has(id)),
        },
      };
    },
  };
  return m;
}

/* What changes in a row stored somewhere else. boxes: locations of the decks, the only ones it can come back from. */
export const storeAt = (row, loc, boxes) =>
  boxes.has(loc)
    ? { loc, home: (row.home !== loc && row.home) || (row.loc !== loc ? row.loc : null) }
    : { loc, home: null };

/* Copies an action is about, as [row, quantity]. rule: 'all', 'n' (n of each card) or 'keep' (what exceeds k). */
export function byRule(list, { rule = 'all', n, k }, nameKey) {
  if (rule === 'all') return list.map(i => [i, i.qty]);
  const out = [];
  for (const g of groupBy(list, rule === 'n' ? i => printingKey(i) + '|' + i.foil : nameKey).values()) {
    let left = rule === 'n' ? whole(n) : Math.max(0, sum(g, i => i.qty) - whole(k));
    for (const i of g) {
      const q = Math.min(i.qty, left);
      if (q) out.push([i, q]);
      left -= q;
    }
  }
  return out;
}

/* ---------- Decks and the cards they use ---------- */
/* Copies needed by a deck, by name. Cards being considered do not count. */
const needs = d => {
  const m = new Map();
  for (const c of d.cards) if (c.z !== 'maybe') m.set(c.k, (m.get(c.k) || 0) + c.q);
  return m;
};
const older = (a, b) => (a.created || '').localeCompare(b.created || '') || (a.id < b.id ? -1 : 1);

/**
 * For each card of a deck, the copies [row, quantity] already in it (here), to pick from a box (pick), used by
 * another deck (busy) or lent (lent), and how many are missing (miss). n: needed, inn: already in it.
 * A copy serves one deck only. A deck keeps what it needs at its location: the rest of the box can be picked. Decks
 * stored at the same location are served in the order they were created.
 * owned: name → rows, price: row → price, the cheapest copies being used first
 */
const presentFirst = rows => [...rows].sort((a, b) => !!a.lent - !!b.lent);
export function allocate(deck, decks, owned, price) {
  const out = new Map(),
    others = decks.filter(x => x.id !== deck.id && x.loc).map(x => ({ x, needs: needs(x) }));
  const kept = (k, loc) =>
    sum(
      others.filter(({ x }) => x.loc === loc && (loc !== deck.loc || older(x, deck) < 0)),
      o => o.needs.get(k) || 0,
    );
  for (const [k, n] of needs(deck)) {
    const a = { n, inn: 0, here: [], pick: [], busy: [], lent: [], miss: 0 },
      free = [],
      used = [],
      away = [],
      own = [];
    for (const [loc, rows] of groupBy(
      [...owned(k)].sort((x, y) => price(x) - price(y)),
      i => i.loc,
    )) {
      let left = kept(k, loc);
      const mine = !!deck.loc && loc === deck.loc;
      for (const i of presentFirst(rows)) {
        const q = Math.min(i.qty, left);
        left -= q;
        if (q && !mine && !i.lent) used.push([i, q]);
        if (i.qty > q) (i.lent ? away : mine ? own : free).push([i, i.qty - q]);
      }
    }
    let left = n;
    const serve = (from, to) => {
      for (const [i, max] of from.sort((x, y) => price(x[0]) - price(y[0]))) {
        const q = Math.min(max, left);
        if (q) to.push([i, q]);
        left -= q;
      }
    };
    serve(own, a.here);
    a.inn = n - left;
    serve(free, a.pick);
    serve(used, a.busy);
    serve(away, a.lent);
    a.miss = left;
    out.set(k, a);
  }
  return out;
}

/* The deck whose list explains why a copy is busy. */
export const busyDeck = (decks, loc, k, but) => {
  const l = decks.filter(x => x.loc && x.loc === loc && x.id !== but?.id);
  return l.find(x => needs(x).has(k)) ?? null;
};

/* Moves the owned cards of a deck to its location. Cards already there do not move, and each one remembers where it
   comes from. */
export function gather(allocation, m, loc, fromDecks) {
  let n = 0;
  for (const a of allocation.values())
    for (const [i, q] of [...a.pick, ...(fromDecks ? a.busy : [])])
      n += m.move(i.id, q, storeAt(i, loc, new Set([loc])));
  return n;
}

/* Copies used by the decks they are stored with: row id → [{ deck, q }]. The rest of a row is free. */
export function usedBy(decks, items, nameKey, price) {
  const out = new Map(),
    boxes = groupBy(
      decks.filter(d => d.loc),
      d => d.loc,
    );
  for (const [loc, stored] of boxes) {
    const by = groupBy(
      items.filter(i => i.loc === loc),
      nameKey,
    );
    for (const deck of stored.sort(older))
      for (const [k, n] of needs(deck)) {
        let left = n;
        for (const i of presentFirst((by.get(k) ?? []).sort((a, b) => price(a) - price(b)))) {
          const uses = out.get(i.id) ?? [],
            q = Math.min(left, i.qty - sum(uses, u => u.q));
          if (q <= 0) continue;
          out.set(i.id, [...uses, { deck, q }]);
          left -= q;
        }
      }
  }
  return out;
}

/* Copies [row, quantity] stored with a deck that no deck of this location lists any more. Cards being considered may
   stay. Nothing when most of the location is made of other cards: it is then a box that also holds a deck. */
export function leftovers(deck, decks, items, nameKey) {
  if (!deck.loc) return [];
  const here = items.filter(i => i.loc === deck.loc && !i.lent),
    keep = new Map(),
    out = [];
  for (const d of decks) if (d.loc === deck.loc) for (const c of d.cards) keep.set(c.k, (keep.get(c.k) || 0) + c.q);
  for (const i of here) {
    const k = nameKey(i),
      q = Math.min(i.qty, keep.get(k) || 0);
    keep.set(k, (keep.get(k) || 0) - q);
    if (i.qty > q) out.push([i, i.qty - q]);
  }
  return sum(out, x => x[1]) * 2 > sum(here, i => i.qty) ? [] : out;
}

/* The location that already holds a virtual deck, most likely imported with its box: { loc, n } or null.
   Most of the deck has to be there, and little else. */
export function likelyBox(deck, decks, items, nameKey) {
  const want = needs(deck),
    size = sum([...want.values()], n => n),
    taken = new Set(decks.map(d => d.loc));
  let best = null;
  if (deck.loc || size < 10) return null;
  for (const [loc, rows] of groupBy(items, i => i.loc)) {
    if (taken.has(loc)) continue;
    const have = new Map();
    for (const i of rows) have.set(nameKey(i), (have.get(nameKey(i)) || 0) + i.qty);
    const n = sum([...want], ([k, q]) => Math.min(q, have.get(k) || 0));
    if (n * 5 >= size * 3 && n * 2 >= sum(rows, i => i.qty) && n > (best?.n ?? 0)) best = { loc, n };
  }
  return best;
}

/* Puts copies [row, quantity] away: where each one comes from when "back" is asked and it is known, else at loc.
   places: the locations that exist. Without a loc, those from an unknown place stay. */
export function putAway(pairs, m, { back, loc, boxes, places }) {
  let n = 0;
  for (const [i, q] of pairs) {
    const to = back && i.home !== i.loc && places.has(i.home) ? i.home : loc;
    if (to) n += m.move(i.id, q, storeAt({ ...i, home: null }, to, boxes));
  }
  return n;
}

/* ---------- Shopping ---------- */
/**
 * What to buy: [{ k, n, q, decks: [{ deck, q }], wish }], q being the number of copies.
 * apart: each deck has its own copies, to keep them all assembled. Otherwise the same copy can serve them in turn.
 * chosen: the decks to buy for. The others only keep the copies they are assembled with.
 */
export function shopping({ chosen, decks, owned, price, wishes = [], apart = false }) {
  const out = new Map(),
    line = (k, n) => out.get(k) ?? out.set(k, { k, n, q: 0, decks: [], wish: null }).get(k),
    ids = new Set(chosen.map(d => d.id));
  for (const deck of chosen)
    for (const [k, a] of allocate(deck, decks, owned, price)) {
      if (!a.miss) continue;
      const x = line(k, deck.cards.find(c => c.k === k).n);
      x.decks.push({ deck, q: a.miss });
      x.q = Math.max(x.q, a.miss);
    }
  if (apart) {
    const want = new Map(),
      names = new Map();
    for (const deck of chosen)
      for (const [k, q] of needs(deck)) {
        want.set(k, [...(want.get(k) ?? []), { deck, q }]);
        names.set(k, deck.cards.find(c => c.k === k).n);
      }
    for (const [k, l] of want) {
      const rows = owned(k),
        kept = usedBy(
          decks.filter(d => !ids.has(d.id)),
          rows,
          () => k,
          price,
        ),
        have = sum(rows, i => i.qty) - sum([...kept.values()].flat(), u => u.q),
        q = sum(l, x => x.q) - Math.max(0, have);
      if (q > 0 && q >= (out.get(k)?.q ?? 0)) Object.assign(line(k, names.get(k)), { q, decks: l });
    }
  }
  for (const wish of wishes) {
    const x = line(wish.k, wish.n);
    x.wish = wish;
    x.q = Math.max(x.q, wish.q);
  }
  return [...out.values()];
}

/* The wishes left once these cards came in, as a patch. got: [{ k, q }] */
export function granted(wishes, got) {
  const left = new Map(wishes.map(w => [w.k, w])),
    put = new Map(),
    del = new Set();
  for (const { k, q } of got) {
    const w = left.get(k);
    if (!w) continue;
    const rest = { ...w, q: w.q - q };
    if (rest.q > 0) {
      left.set(k, rest);
      put.set(w.id, rest);
    } else {
      left.delete(k);
      put.delete(w.id);
      del.add(w.id);
    }
  }
  return put.size || del.size ? { put: [...put.values()], del: [...del] } : null;
}

/* Copies [row, quantity] of the entries chosen in a deck, no more than what these entries hold. */
export function copiesOf(allocation, chosen) {
  const want = needs({ cards: chosen });
  return [...want].flatMap(([k, n]) => {
    const a = allocation.get(k),
      out = [];
    for (const [i, max] of a ? [...a.here, ...a.pick, ...a.busy] : []) {
      const q = Math.min(max, n);
      if (q) out.push([i, q]);
      n -= q;
    }
    return out;
  });
}

/* ---------- Import ---------- */
export const rowItem = ({ bin, btype, ...r }, loc, newId = uid) => ({
  mbid: null,
  sid: '',
  cur: 'EUR',
  added: new Date().toISOString(),
  ...r,
  id: newId(),
  loc,
});
/* Location that already stands for a binder of the file. Its origin tells more than its name. */
export const binLocation = (src, locations) =>
  (locations.find(l => l.src === src) ?? locations.find(l => l.name === src))?.id ?? '+';

/**
 * What an import would change.
 * bins: parts of the file, { src, name, rows, on, to }, to being a location or '+' for a new one
 * mode: 'add', 'missing' (only what is not owned yet), 'sync' (the locations of the file become the file)
 *       or 'all' (the whole collection becomes the file)
 * newLoc: (name, src, rank) → location
 */
export function planImport({ bins, mode }, items, newLoc, newId = uid) {
  const created = [],
    added = [],
    on = bins.filter(b => b.on);
  let plus = 0,
    minus = 0,
    absent = 0;
  /* Locations are only created when a card goes there. */
  const destination = b => {
    if (b.to !== '+') return b.to;
    let l = created.find(l => l.src === b.src);
    if (!l) created.push((l = newLoc(b.name, b.src, created.length)));
    return l.id;
  };
  if (mode === 'add' || mode === 'missing') {
    const m = merger(items, newId);
    let rows = on.flatMap(b => b.rows.map(r => ({ ...r, dest: b })));
    if (mode === 'missing') ({ missing: rows, absent } = findMissing(rows, items));
    for (const { dest, ...r } of rows) {
      plus += m.add(rowItem(r, destination(dest), newId), r.qty);
      added.push(r);
    }
    return { patch: { locations: { put: created }, ...m.patch }, plus, minus, added, absent };
  }
  // The file does not know which copies are lent, nor where those of a deck come from.
  const want = new Map(),
    there = i => stack({ ...i, lent: null });
  for (const b of on)
    for (const r of b.rows) {
      const n = rowItem(r, destination(b), newId),
        o = want.get(stack(n));
      o ? (o.qty += r.qty) : want.set(stack(n), n);
    }
  const touched = new Set(on.map(destination)),
    put = [],
    del = [];
  // Copies that are lent are part of those of the file
  for (const i of items)
    if (i.lent && (mode === 'all' || touched.has(i.loc))) {
      const w = want.get(there(i)),
        q = Math.min(i.qty, w?.qty ?? 0);
      if (q) {
        w.qty -= q;
        if (q < i.qty) put.push({ ...i, qty: q });
      } else del.push(i.id);
      minus += i.qty - q;
      if (w && !w.qty) want.delete(there(i));
    }
  for (const i of items)
    if (!i.lent && (mode === 'all' || touched.has(i.loc))) {
      const w = want.get(stack(i));
      if (w) {
        want.delete(stack(i));
        plus += Math.max(0, w.qty - i.qty);
        minus += Math.max(0, i.qty - w.qty);
        const price = w.price ?? i.price; // Not every file has prices
        if (w.qty !== i.qty || price !== i.price) put.push({ ...i, qty: w.qty, price });
      } else {
        del.push(i.id);
        minus += i.qty;
      }
    }
  for (const w of want.values()) {
    put.push(w);
    plus += w.qty;
    added.push(w);
  }
  return { patch: { locations: { put: created }, items: { put, del } }, plus, minus, added, absent };
}

/* Updating locations adds back the cards that were moved to a location the file does not know: how many. */
export function importedTwice(bins, items) {
  const on = bins.filter(b => b.on),
    touched = new Set(on.map(b => b.to)),
    key = i => printingKey(i) + '|' + i.foil,
    count = l => {
      const m = new Map();
      for (const i of l) m.set(key(i), (m.get(key(i)) || 0) + i.qty);
      return m;
    },
    now = count(items),
    kept = count(items.filter(i => !touched.has(i.loc)));
  return sum([...count(on.flatMap(b => b.rows))], ([k, n]) =>
    Math.max(0, n + (kept.get(k) || 0) - Math.max(n, now.get(k) || 0)),
  );
}
