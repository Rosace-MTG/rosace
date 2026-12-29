import { $t } from './i18n.js';
import { cardProblems } from './decks.js';

/* What a deck lacks, and how to look for cards that would help. No network access here.
   A card is described by its rules, as in decks.js: { n: name, t: type line, x: Oracle text, rk: popularity }. */

/* Usual targets for a deck of 100 cards. Roles come from the tags that Scryfall's community puts on cards. */
export const ROLES = [
  { k: 'land', name: $t('Terrains'), goal: 37, q: 't:land -t:basic' },
  { k: 'ramp', name: $t('Accélération de mana'), goal: 10, q: 'otag:ramp -t:land' },
  { k: 'draw', name: $t('Pioche et avantage de cartes'), goal: 10, q: 'otag:card-advantage -t:land' },
  { k: 'removal', name: $t('Gestion ciblée'), goal: 10, q: 'otag:removal -otag:boardwipe -t:land' },
  { k: 'wipe', name: $t('Gestion de masse'), goal: 3, q: 'otag:boardwipe -t:land' },
];

/* These expressions run here on the cards of the deck, and on Scryfall to find more: keep to what both accept. */
const MECHANICS = [
  [$t('Marqueurs +1/+1'), String.raw`\+1\/\+1 counter`],
  [$t('Jetons de créature'), String.raw`creates? .*creature tokens?|tokens? you control`],
  [$t('Cimetière'), String.raw`from (your|a) graveyard`],
  [$t('Sacrifice'), String.raw`whenever .*creature.* dies|sacrifice (a|another) creature`],
  [$t('Éphémères et rituels'), String.raw`instant (or|and) sorcery|noncreature spell`],
  [$t('Artefacts'), String.raw`artifacts? you control|artifact spell|whenever .*artifact.* enters`],
  [$t('Enchantements'), String.raw`enchantments? you control|enchantment spell|whenever .*enchantment.* enters`],
  [$t('Équipements'), String.raw`equipped creature|equipment you control`],
  [$t('Gain de points de vie'), String.raw`you gain .*life`],
  [$t('Arrivée de terrains'), String.raw`whenever a land .*enters|additional land`],
  [$t('Exil et retour'), String.raw`exile .*return (it|that card|them|those cards) to the battlefield`],
  [$t('Meule'), String.raw`\bmills?\b`],
  [$t('Poison et prolifération'), String.raw`\bproliferate\b|\btoxic\b|\binfect\b|poison counter`],
];
const TYPES_FR = {
  Angel: $t('Anges'),
  Bird: $t('Oiseaux'),
  Cat: $t('Chats'),
  Cleric: $t('Clercs'),
  Demon: $t('Démons'),
  Dinosaur: $t('Dinosaures'),
  Dog: $t('Chiens'),
  Dragon: $t('Dragons'),
  Druid: $t('Druides'),
  Dwarf: $t('Nains'),
  Eldrazi: $t('Eldrazi'),
  Elemental: $t('Élémentaux'),
  Elf: $t('Elfes'),
  Faerie: $t('Peuple fée'),
  Goblin: $t('Gobelins'),
  Horror: $t('Horreurs'),
  Human: $t('Humains'),
  Insect: $t('Insectes'),
  Knight: $t('Chevaliers'),
  Merfolk: $t('Ondins'),
  Ninja: $t('Ninjas'),
  Pirate: $t('Pirates'),
  Rat: $t('Rats'),
  Rogue: $t('Gredins'),
  Shaman: $t('Shamans'),
  Skeleton: $t('Squelettes'),
  Sliver: $t('Slivoïdes'),
  Soldier: $t('Soldats'),
  Spider: $t('Araignées'),
  Spirit: $t('Esprits'),
  Squirrel: $t('Écureuils'),
  Vampire: $t('Vampires'),
  Warrior: $t('Guerriers'),
  Wizard: $t('Sorciers'),
  Wolf: $t('Loups'),
  Zombie: $t('Zombies'),
};
const front = c => (c.t || '').split(' // ')[0];
const typesOf = c =>
  /Creature|Kindred|Tribal/.test(front(c)) ? (front(c).split('—')[1] ?? '').trim().split(/\s+/).filter(Boolean) : [];
const plural = t =>
  /(f|fe)$/.test(t) && !/ff$/.test(t)
    ? t.replace(/fe?$/, 'ves')
    : /[^aeiou]y$/.test(t)
      ? t.replace(/y$/, 'ies')
      : /(s|x|ch|sh)$/.test(t)
        ? t + 'es'
        : /mouse$/i.test(t)
          ? t.replace(/ouse$/, 'ice')
          : t + 's';
const words = t => String.raw`\b(${t}|${plural(t)})\b`.toLowerCase();

/**
 * What the deck is about: a creature type or a mechanic that keeps coming back, or that the commander asks for.
 * cards, commanders: rules of the cards. Resolves to at most four { k, name, n: cards concerned, q, test }.
 */
export function findThemes(cards, commanders = []) {
  const text = c => (c.x || '').replace(/\([^)]*\)/g, ''),
    all = [...cards, ...commanders],
    asks = re => commanders.some(c => re.test(text(c))),
    creatures = cards.filter(c => /Creature/.test(front(c))).length,
    out = [];
  const keep = (n, wanted, share = 0) => n >= (wanted ? 3 : 8) && (wanted || n >= share * creatures);
  for (const type of new Set(all.flatMap(typesOf))) {
    const re = new RegExp(words(type), 'i'),
      test = c => typesOf(c).includes(type) || re.test(text(c)),
      wanted = asks(re),
      n = cards.filter(c => typesOf(c).includes(type)).length;
    // Many cards are Humans by chance.
    if (keep(n, wanted, 0.3) && (wanted || type !== 'Human'))
      out.push({
        k: type,
        name: TYPES_FR[type] ?? type,
        n,
        wanted,
        q: `(t:${type.toLowerCase()} or o:/${words(type)}/)`,
        test,
      });
  }
  for (const [name, source] of MECHANICS) {
    const re = new RegExp(source, 'i'),
      n = cards.filter(c => re.test(text(c))).length,
      wanted = asks(re);
    if (keep(n, wanted)) out.push({ k: name, name, n, wanted, q: `o:/${source}/`, test: c => re.test(text(c)) });
  }
  return out.sort((a, b) => b.wanted - a.wanted || b.n - a.n).slice(0, 4);
}

/* Searches limited to given cards, each short enough for Scryfall (1000 characters). */
export function nameQueries(q, names, max = 1000) {
  const out = [];
  let list = [];
  const query = l => `${q} (${l.join(' or ')})`;
  for (const n of names) {
    const one = `!"${n.split(' // ')[0].replace(/["\\]/g, '')}"`;
    if (list.length && query([...list, one]).length > max) {
      out.push(query(list));
      list = [];
    }
    list.push(one);
  }
  if (list.length) out.push(query(list));
  return out;
}

/* Fetch lands have no color identity: leaves out those that look for lands the deck does not play. */
const BASICS = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const landFits = (c, identity) =>
  !/Land/.test(front(c)) ||
  !identity ||
  Object.entries(BASICS).every(([t, color]) => identity.includes(color) || !new RegExp(`\\b${t}\\b`).test(c.x || ''));

/* Whether a card may be proposed for a deck that plays these colors (null: any). legal: only what the rules allow,
   so not a card whose legality is unknown. */
export function suggestible(c, format, colors, legal = true) {
  if (!c?.t || /\bBasic\b/.test(front(c))) return false;
  if (!legal || format === 'casual') return true;
  if (!c.leg?.includes(format) || (colors && !c.ci)) return false;
  return !cardProblems(c, format, '', colors).length && landFits(c, colors);
}

/* The cards that say most about a deck, to look for what goes with them: those of its themes first, then the most
   played ones, whose figures are safer, but not the staples that go in every deck. */
export function pickSeeds(cards, themes, max = 10) {
  const fits = c => themes.filter(t => t.test(c)).length,
    own = cards.filter(c => (c.rk ?? 1e9) > 150);
  return [...(own.length ? own : cards)]
    .map(c => [c, fits(c)])
    .sort((a, b) => b[1] - a[1] || (a[0].rk ?? 1e9) - (b[0].rk ?? 1e9))
    .slice(0, max)
    .map(x => x[0]);
}
/* Cards often played with those of the deck, and more than by chance.
   pages: [{ seed, cards: [{ n, rate, lift }] }] → Map name → { value, seeds: closest first } */
export function linkCards(pages) {
  const out = new Map();
  for (const { seed, cards } of pages)
    for (const c of cards) {
      const s = c.rate * Math.min(1, Math.max(0, Math.log2(c.lift || 1) / 3));
      if (s < 0.02) continue;
      const e = out.get(c.n) ?? out.set(c.n, { value: 0, seeds: [] }).get(c.n);
      e.value += s / pages.length;
      e.seeds.push([seed, s]);
    }
  for (const e of out.values()) e.seeds = e.seeds.sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return out;
}

/* Combos that lack exactly one card. has: name → whether the deck holds it. → Map missing card → combos, best first */
export function missingPieces(combos, has, commanders) {
  const out = new Map();
  for (const c of combos) {
    const lack = c.cards.filter(n => !has(n));
    if (lack.length !== 1) continue;
    // Some pieces only work as the commander.
    if (commanders.length && c.leads.some(n => !commanders.includes(n))) continue;
    (out.get(lack[0]) ?? out.set(lack[0], []).get(lack[0])).push(c);
  }
  for (const l of out.values()) l.sort((a, b) => b.pop - a.pop);
  return out;
}

/* Higher is better. played: what EDHREC says of this card with this commander, link: with the cards of the deck. */
export const score = (c, played, link = 0) =>
  2 * link +
  (played ? 0.4 + played.rate + Math.max(0, played.syn) : c.rk ? Math.max(0, 0.35 * (1 - Math.log10(c.rk) / 4.5)) : 0);

/* Where to start: what goes with the cards already chosen while the deck is taking shape, then what it lacks most.
   usual, together: whether EDHREC knows the commander, the cards. spells: cards chosen, lands aside. */
export function firstView({ roles, themes, usual, together, size, spells }) {
  const known = (together && spells >= 5 && 'together') || (usual && 'usual') || (together && 'together');
  if (known && size < 40) return known;
  const lack = r => (r.goal ? (r.goal - r.n) / r.goal : 0),
    worst = [...roles].sort((a, b) => lack(b) - lack(a))[0];
  if (worst && lack(worst) > 0) return worst.k;
  return known || (themes[0] ? 'theme:' + themes[0].k : (roles[0]?.k ?? null));
}
