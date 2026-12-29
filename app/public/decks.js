/* Deck construction rules. A card is described by its rules: { n: name, t: type line, x: Oracle text,
   ci: color identity, pt, leg, ban, rst: formats where it is legal, banned, restricted }. */

import { pl, $t } from './i18n.js';

const front = c => (c.t || '').split(' // ')[0];
const NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export const canBeCommander = c =>
  (/Legendary/.test(front(c)) && (/Creature/.test(front(c)) || (/Vehicle|Spacecraft/.test(front(c)) && !!c.pt))) ||
  /can be your commander|isn't on the battlefield, it's a [^.]*creature/i.test(c.x || '');

const isBackground = c => /Legendary/.test(front(c)) && /Background/.test(front(c));
/* What lets a commander share the command zone: "Partner", "Partner with X", "Partner—Survivors"… */
function partner(c) {
  const m = /^(?:partner(?: with ([^\n(]+)|\s*[—-]\s*([^\n(]+))?|(friends forever))/im.exec(c.x || '');
  if (!m) return null;
  return m[1] ? { with: m[1].trim().toLowerCase() } : { kind: (m[2] || m[3] || 'partner').trim().toLowerCase() };
}
export function canPair(a, b) {
  const pa = partner(a),
    pb = partner(b),
    named = (p, c) => p?.with === c.n.split(' // ')[0].toLowerCase(),
    one = (x, y) =>
      (/choose a background/i.test(x.x || '') && isBackground(y)) ||
      (/^doctor's companion/im.test(x.x || '') && /Time Lord Doctor/.test(front(y)));
  return (!!pa?.kind && pa.kind === pb?.kind) || (named(pa, b) && named(pb, a)) || one(a, b) || one(b, a);
}

/* How many copies of a card a deck may hold. */
function copyLimit(c, format) {
  if (/\bBasic\b/.test(front(c)) || /any number of cards named/i.test(c.x || '')) return Infinity;
  const upTo = /up to (\w+) cards named/i.exec(c.x || '');
  if (upTo) return NUMBERS[upTo[1].toLowerCase()] ?? Infinity;
  return format === 'commander' || c.rst?.includes(format) ? 1 : 4;
}

/* What a format says of a card: 'legal', 'limited' (allowed with a restriction), 'banned' or 'no'. null: unknown. */
export function legality(c, format) {
  if (!c?.leg) return null;
  if (c.ban?.includes(format)) return 'banned';
  if (c.rst?.includes(format)) return 'limited';
  return c.leg.includes(format) ? 'legal' : 'no';
}

/* Problems of a card on its own. identity: colors allowed by the commander, null when there is none. */
export function cardProblems(c, format, formatName, identity = null) {
  if (!c || format === 'casual') return [];
  const out = [];
  if (c.ban?.includes(format)) out.push($t('Bannie en {0}', formatName));
  else if (c.leg && !c.leg.includes(format)) out.push($t('Pas légale en {0}', formatName));
  if (identity && (c.ci || []).some(x => !identity.includes(x))) out.push($t('Hors identité de couleur'));
  return out;
}

/**
 * Checks a deck. cards: [{ k: card, q: quantity, z: zone }], rules: k → rules of the card, or null when unknown.
 * notes:    problems of the deck as a whole
 * problems: entry of the deck → problems of this card
 * unknown:  entries that could not be checked
 */
export function checkDeck({ format, cards }, rules, formatName) {
  const notes = [],
    problems = new Map(),
    known = new Map(cards.map(c => [c.k, rules(c.k)])),
    add = (c, text) => problems.set(c, [...(problems.get(c) || []), text]),
    count = l => l.reduce((n, c) => n + c.q, 0);
  if (format === 'casual') return { notes, problems, unknown: [] };
  const commander = format === 'commander',
    lead = cards.filter(c => c.z === 'cmd'),
    main = cards.filter(c => c.z === 'cmd' || c.z === 'main'),
    side = cards.filter(c => c.z === 'side'),
    size = count(main);

  let identity = null;
  if (commander) {
    const infos = lead.map(c => known.get(c.k));
    if (!lead.length) notes.push($t('Aucun commandant désigné.'));
    if (size !== 100)
      notes.push(
        size > 100
          ? $t('{0} de trop pour un deck de 100.', pl(size - 100, 'carte'))
          : $t('Il manque {0} pour arriver à 100.', pl(100 - size, 'carte')),
      );
    if (count(lead) > 2) notes.push($t('Il y a plus de deux commandants.'));
    // The identity is only certain once every commander is known.
    if (lead.length && infos.every(Boolean)) {
      identity = [...new Set(infos.flatMap(c => c.ci || []))];
      const paired = lead.length === 2 && canPair(...infos);
      lead.forEach((c, i) => {
        if (!canBeCommander(infos[i]) && !(paired && isBackground(infos[i]))) add(c, $t('Ne peut pas être commandant'));
        else if (lead.length === 2 && !paired) add(c, $t('Ne peut pas partager la place de commandant'));
      });
    }
  } else {
    if (size < 60) notes.push($t('Il manque {0} pour arriver à 60.', pl(60 - size, 'carte')));
    if (count(side) > 15) notes.push($t('La réserve a {0} de trop, sur 15 au maximum.', pl(count(side) - 15, 'carte')));
  }

  const checked = [...main, ...side],
    copies = new Map();
  for (const c of commander ? main : checked) copies.set(c.k, (copies.get(c.k) || 0) + c.q);
  for (const c of checked) {
    const info = known.get(c.k);
    if (!info) continue;
    for (const p of cardProblems(info, format, formatName, identity)) add(c, p);
    const limit = copyLimit(info, format);
    if (copies.get(c.k) > limit) add(c, limit > 1 ? $t('Plus de {0} exemplaires', limit) : $t('Plus d’un exemplaire'));
  }
  return { notes, problems, unknown: checked.filter(c => !known.get(c.k)) };
}
