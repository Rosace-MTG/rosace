import { cardProblems } from './decks.js';

/* What a deck lacks, and how to look for cards that would help. No network access here.
   A card is described by its rules, as in decks.js: { n: name, t: type line, x: Oracle text, rk: popularity }. */

/* Usual targets for a deck of 100 cards. Roles come from the tags that Scryfall's community puts on cards. */
export const ROLES = [
  { k: 'land', name: 'Terrains', goal: 37, q: 't:land -t:basic' },
  { k: 'ramp', name: 'Accélération de mana', goal: 10, q: 'otag:ramp -t:land' },
  { k: 'draw', name: 'Pioche et avantage de cartes', goal: 10, q: 'otag:card-advantage -t:land' },
  { k: 'removal', name: 'Gestion ciblée', goal: 10, q: 'otag:removal -otag:boardwipe -t:land' },
  { k: 'wipe', name: 'Gestion de masse', goal: 3, q: 'otag:boardwipe -t:land' },
];

/* These expressions run here on the cards of the deck, and on Scryfall to find more: keep to what both accept. */
const MECHANICS = [
  ['Marqueurs +1/+1', String.raw`\+1\/\+1 counter`],
  ['Jetons de créature', String.raw`creates? .*creature tokens?|tokens? you control`],
  ['Cimetière', String.raw`from (your|a) graveyard`],
  ['Sacrifice', String.raw`whenever .*creature.* dies|sacrifice (a|another) creature`],
  ['Éphémères et rituels', String.raw`instant (or|and) sorcery|noncreature spell`],
  ['Artefacts', String.raw`artifacts? you control|artifact spell|whenever .*artifact.* enters`],
  ['Enchantements', String.raw`enchantments? you control|enchantment spell|whenever .*enchantment.* enters`],
  ['Équipements', String.raw`equipped creature|equipment you control`],
  ['Gain de points de vie', String.raw`you gain .*life`],
  ['Arrivée de terrains', String.raw`whenever a land .*enters|additional land`],
  ['Exil et retour', String.raw`exile .*return (it|that card|them|those cards) to the battlefield`],
  ['Meule', String.raw`\bmills?\b`],
  ['Poison et prolifération', String.raw`\bproliferate\b|\btoxic\b|\binfect\b|poison counter`],
];
const TYPES_FR = {
  Angel: 'Anges',
  Bird: 'Oiseaux',
  Cat: 'Chats',
  Cleric: 'Clercs',
  Demon: 'Démons',
  Dinosaur: 'Dinosaures',
  Dog: 'Chiens',
  Dragon: 'Dragons',
  Druid: 'Druides',
  Dwarf: 'Nains',
  Eldrazi: 'Eldrazi',
  Elemental: 'Élémentaux',
  Elf: 'Elfes',
  Faerie: 'Peuple fée',
  Goblin: 'Gobelins',
  Horror: 'Horreurs',
  Human: 'Humains',
  Insect: 'Insectes',
  Knight: 'Chevaliers',
  Merfolk: 'Ondins',
  Ninja: 'Ninjas',
  Pirate: 'Pirates',
  Rat: 'Rats',
  Rogue: 'Gredins',
  Shaman: 'Shamans',
  Skeleton: 'Squelettes',
  Sliver: 'Slivoïdes',
  Soldier: 'Soldats',
  Spider: 'Araignées',
  Spirit: 'Esprits',
  Squirrel: 'Écureuils',
  Vampire: 'Vampires',
  Warrior: 'Guerriers',
  Wizard: 'Sorciers',
  Wolf: 'Loups',
  Zombie: 'Zombies',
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

/* Whether a card may be proposed for a deck. When its legality or the colors of the commander are unknown, it may not. */
export function suggestible(c, format, identity) {
  if (!c?.t || /\bBasic\b/.test(front(c))) return false;
  if (format === 'casual') return true;
  if (!c.leg?.includes(format) || (format === 'commander' && !(identity && c.ci))) return false;
  const colors = format === 'commander' ? identity : null;
  return !cardProblems(c, format, '', colors).length && landFits(c, colors);
}

/* Higher is better. played: what EDHREC says of this card with this commander, if anything. */
export const score = (c, played) =>
  played ? 0.4 + played.rate + Math.max(0, played.syn) : c.rk ? Math.max(0, 0.35 * (1 - Math.log10(c.rk) / 4.5)) : 0;

/* Where to start: the commander's usual cards while the deck is taking shape, then what it lacks most. */
export function firstView({ roles, themes, usual, size }) {
  if (usual && size < 40) return 'usual';
  const lack = r => (r.goal ? (r.goal - r.n) / r.goal : 0),
    worst = [...roles].sort((a, b) => lack(b) - lack(a))[0];
  if (worst && lack(worst) > 0) return worst.k;
  return usual ? 'usual' : themes[0] ? 'theme:' + themes[0].k : (roles[0]?.k ?? null);
}
