/* Small rows for the tests: only what matters to a test is written in it. */
export const row = (id, name, loc, qty = 1, fields = {}) => ({
  id,
  loc,
  sid: 's-' + name,
  mbid: null,
  name,
  setc: 'TST',
  setn: 'Test',
  num: name,
  foil: 'normal',
  rarity: 'common',
  qty,
  price: 1,
  cur: 'EUR',
  cond: 'near_mint',
  lang: 'en',
  misprint: 0,
  altered: 0,
  signed: 0,
  proxy: 0,
  added: '2026-01-01T00:00:00.000Z',
  lent: null,
  lentat: null,
  home: null,
  ...fields,
});
export const entry = (n, q = 1, z = 'main') => ({ k: n.toLowerCase(), n, q, z });
export const deck = (id, cards, fields = {}) => ({
  id,
  name: id,
  format: 'commander',
  loc: null,
  note: null,
  cards,
  created: '2026-01-01T00:00:00.000Z',
  ...fields,
});
export const ids = (prefix = 'new') => {
  let n = 0;
  return () => prefix + ++n;
};
export const copies = rows => rows.reduce((n, r) => n + r.qty, 0);
/* "2 Shock[main], 1 Island[side]" */
export const listed = cards => cards.map(c => `${c.q} ${c.n}[${c.z}]`).join(', ');
/* The rows once a patch is applied. */
export const after = (rows, { items: { put = [], del = [] } = {} }) => {
  const m = new Map(rows.map(r => [r.id, r]));
  for (const r of put) m.set(r.id, r);
  for (const id of del) m.delete(id);
  return [...m.values()];
};
/* Random numbers that are the same at every run (mulberry32). */
export function random(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = n => Math.floor(next() * n);
  return { upTo, pick: list => list[upTo(list.length)] };
}
