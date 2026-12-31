/* The list of a deck: [{ k: name key, n: name, q: quantity, z: zone }], at most one entry per card and zone.
   Every function returns a new list and leaves the one it is given untouched. */

export const norm = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .trim();
/* What identifies a card whatever its printing: the name of its front face. */
export const frontKey = n => norm(String(n).split(' // ')[0]);

const ZONES = ['cmd', 'main', 'side', 'maybe'];
export const entryId = c => c.z + '|' + c.k;

/* Adds entries, merged with those already there. Also repairs a list: no entry without copies, none twice. */
export function addEntries(cards, more) {
  const out = new Map();
  for (const c of [...cards, ...more]) {
    const q = Math.floor(+c?.q) || 0;
    if (!c?.k || !c.n || q < 1) continue;
    const z = ZONES.includes(c.z) ? c.z : 'main',
      id = z + '|' + c.k,
      o = out.get(id);
    out.set(id, o ? { ...o, q: o.q + q } : { ...c, q, z });
  }
  return [...out.values()];
}
export const repair = cards => addEntries(Array.isArray(cards) ? cards : [], []);

/* A new commander takes the place of the current one, unless they can lead the deck together. */
function makeRoom(cards, k, canShare) {
  const lead = cards.filter(c => c.z === 'cmd' && c.k !== k);
  if (!lead.length || (lead.length === 1 && canShare(k, lead[0].k))) return cards;
  return addEntries(
    cards.filter(c => !lead.includes(c)),
    lead.map(c => ({ ...c, z: 'main' })),
  );
}

/**
 * Moves copies of a card between zones. Without "from" they are added, without "to" they are removed.
 * A card leads a deck in one copy only. canShare: (key, key) → whether both can be commanders of the same deck
 */
export function moveCard(cards, { k, n }, from, to, { q = 1, canShare = () => false } = {}) {
  if (from === to) return cards;
  const at = z => cards.find(c => c.k === k && c.z === z);
  if (to === 'cmd') {
    if (at('cmd')) return cards;
    q = 1;
  }
  if (from) {
    q = Math.min(q, at(from)?.q ?? 0);
    if (q < 1) return cards;
    n = at(from).n;
  }
  let out = cards.map(c => (from && c === at(from) ? { ...c, q: c.q - q } : c)).filter(c => c.q > 0);
  if (to) {
    if (to === 'cmd') out = makeRoom(out, k, canShare);
    out = addEntries(out, [{ k, n, q, z: to }]);
  }
  return out;
}
/* Moves whole entries, given by entryId, to a zone. */
export function setZone(cards, ids, z, canShare) {
  return cards
    .filter(c => ids.has(entryId(c)))
    .reduce((out, c) => moveCard(out, c, c.z, z, { q: c.q, canShare }), cards);
}

/* ---------- Text ---------- */
const HEADERS = [
  [/^(commanders?|commandants?)$/, 'cmd'],
  [/^(deck|main|mainboard|main deck)$/, 'main'],
  [/^(sideboard|side|reserve|companion)$/, 'side'],
  [/^(maybeboard|maybe|considering|a l'essai|envisagees?)$/, 'maybe'],
];
/* Titles that only sort the cards by type, as many sites write them. */
const TITLE =
  /^(creatures?|lands?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|spells?|terrains?|ephemeres?|rituels?|artefacts?|enchantements?|batailles?|sorts?)$/;
const LINE =
  /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+[([]([A-Za-z0-9_]{2,6})[)\]](?:\s+([\w★†-]+))?)?((?:\s+\*[A-Z]+\*)*)(?:\s+[#^].*)?$/;

/* Reads a decklist (Moxfield, Arena, MTGO…): [{ q, n, z }], in the order of the text.
   set, num and foil tell the printing, when the line has them. */
export function parseDecklist(text) {
  let zone = 'main';
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const comment = /^\s*\/\//.test(line);
    let s = line.trim().replace(/^\/\/\s*/, '');
    const title = norm(s)
      .replace(/[:\s]+$/, '')
      .replace(/\s*\(\d+\)$/, '');
    // The commander comes first, apart from the deck: what follows is the deck, even without a title
    if (zone === 'cmd' && out.at(-1)?.z === 'cmd' && (!s || TITLE.test(title))) zone = 'main';
    if (!s) continue;
    const header = HEADERS.find(([re]) => re.test(title));
    if (header) {
      zone = header[1];
      continue;
    }
    if (comment || TITLE.test(title)) continue;
    let z = zone;
    if (/^SB:/i.test(s)) {
      z = 'side';
      s = s.slice(3).trim();
    }
    const m = LINE.exec(s);
    if (!m || (!m[1] && !out.length && /^(about|name)\b/i.test(s))) continue;
    if (m[1] && !+m[1]) continue;
    out.push({
      q: +(m[1] || 1),
      n: m[2].trim(),
      z,
      ...(m[3] && { set: m[3] }),
      ...(m[4] && { num: m[4] }),
      ...(/\*F\*/.test(m[5]) ? { foil: 'foil' } : /\*E\*/.test(m[5]) && { foil: 'etched' }),
    });
  }
  return out;
}
/* Entries for the lines that are recognised, and names of the others. known: key → English name */
export function matchDecklist(lines, known) {
  const entries = [],
    lost = new Set();
  for (const { q, n, z } of lines) {
    // MTGO writes "Fire/Ice"
    const name = known.get(frontKey(n)) ?? known.get(frontKey(n.split('/')[0]));
    if (name) entries.push({ k: frontKey(name), n: name, q, z });
    else lost.add(n);
  }
  return { entries, lost: [...lost] };
}
export const deckText = (cards, compare) =>
  [
    ['cmd', 'Commander'],
    ['main', 'Deck'],
    ['side', 'Sideboard'],
    ['maybe', 'Maybeboard'],
  ]
    .map(([z, title]) => [title, cards.filter(c => c.z === z).sort((a, b) => compare(a.n, b.n))])
    .filter(([, l]) => l.length)
    .map(([title, l]) => `${title}\n${l.map(c => `${c.q} ${c.n}`).join('\n')}`)
    .join('\n\n');
