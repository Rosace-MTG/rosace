/* Scryfall search syntax (https://scryfall.com/docs/syntax), evaluated on the cards already known to the app.
   To support a new keyword, add it to FIELDS. Keywords that need Scryfall's own data go in REMOTE. */

const plain = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .trim();

/* ---------- Values ---------- */
const COLOR_NAMES = {
  white: 'w', blanc: 'w', blue: 'u', bleu: 'u', black: 'b', noir: 'b', red: 'r', rouge: 'r', green: 'g', vert: 'g',
  colorless: 'c', incolore: 'c', multicolor: 'm', multicolore: 'm',
  azorius: 'wu', dimir: 'ub', rakdos: 'br', gruul: 'rg', selesnya: 'gw',
  orzhov: 'wb', izzet: 'ur', golgari: 'bg', boros: 'rw', simic: 'gu',
  silverquill: 'wb', prismari: 'ur', witherbloom: 'bg', lorehold: 'rw', quandrix: 'gu',
  bant: 'gwu', esper: 'wub', grixis: 'ubr', jund: 'brg', naya: 'rgw',
  abzan: 'wbg', jeskai: 'urw', sultai: 'bgu', mardu: 'rwb', temur: 'gur',
  chaos: 'ubrg', aggression: 'wbrg', altruism: 'wurg', growth: 'wubg', artifice: 'wubr',
}; // prettier-ignore
const RARITIES = ['common', 'uncommon', 'rare', 'special', 'mythic', 'bonus'],
  RARITY_LETTERS = { c: 'common', u: 'uncommon', r: 'rare', s: 'special', m: 'mythic', b: 'bonus' };
const LANGUAGES = {
  english: 'en', anglais: 'en', french: 'fr', francais: 'fr', german: 'de', allemand: 'de', spanish: 'es',
  espagnol: 'es', italian: 'it', italien: 'it', portuguese: 'pt', portugais: 'pt', japanese: 'ja', japonais: 'ja',
  korean: 'ko', coreen: 'ko', russian: 'ru', russe: 'ru', cs: 'zhs', ct: 'zht',
}; // prettier-ignore

const front = v => (v.c.t || '').split(' // ')[0],
  frontIs = re => v => re.test(front(v)),
  layout =
    (...l) =>
    v =>
      l.includes(v.c.lay),
  power = v => (v.c.pt ? parseFloat(v.c.pt.split('/')[0]) || 0 : null),
  toughness = v => (v.c.pt ? parseFloat(v.c.pt.split('/')[1]) || 0 : null);
const PERMANENT = /Artifact|Battle|Creature|Enchantment|Land|Planeswalker/;
/* "is:" values. Finishes describe the copy that is owned, not every finish the printing exists in. */
const IS = {
  foil: v => v.foil !== 'normal',
  nonfoil: v => v.foil === 'normal',
  etched: v => v.foil === 'etched',
  permanent: frontIs(PERMANENT),
  spell: v => !!front(v) && !/Land/.test(front(v)),
  historic: frontIs(/Legendary|Artifact|Saga/),
  legendary: frontIs(/Legendary/),
  party: frontIs(/Cleric|Rogue|Warrior|Wizard/),
  outlaw: frontIs(/Assassin|Mercenary|Pirate|Rogue|Warlock/),
  commander: v =>
    (/Legendary/.test(front(v)) && (/Creature/.test(front(v)) || (/Vehicle|Spacecraft/.test(front(v)) && !!v.c.pt))) ||
    /can be your commander/i.test(v.c.x || ''),
  vanilla: v => /Creature/.test(front(v)) && !v.c.x,
  bear: v => /Creature/.test(front(v)) && v.c.cmc === 2 && power(v) === 2 && toughness(v) === 2,
  hybrid: v => /\{[WUBRGC2]\/[WUBRG]/.test(v.c.mc || ''),
  phyrexian: v => /\/P\}/.test((v.c.mc || '') + (v.c.x || '')),
  fetchland: v => /Land/.test(front(v)) && /pay 1 life, sacrifice .*search your library/i.test(v.c.x || ''),
  shockland: v => /Land/.test(front(v)) && /you may pay 2 life\. If you don't/i.test(v.c.x || ''),
  token: v => v.token,
  split: layout('split'),
  flip: layout('flip'),
  transform: layout('transform'),
  meld: layout('meld'),
  leveler: layout('leveler'),
  adventure: layout('adventure'),
  saga: layout('saga'),
  mdfc: layout('modal_dfc'),
  dfc: layout('transform', 'modal_dfc', 'double_faced_token', 'reversible_card'),
};
/* "is:" values stored as such with the card, see flags(). */
const FLAGS = new Set(
  (
    'reserved promo reprint digital booster textless spotlight oversized gamechanger fullart borderless ' +
    'showcase extendedart inverted boosterfun prerelease datestamped buyabox universesbeyond'
  ).split(' '),
);
/* Everything "is:" can test, read from a Scryfall card. */
export const flags = c => [
  ...['reserved', 'promo', 'reprint', 'digital', 'booster', 'textless', 'oversized'].filter(k => c[k]),
  ...(c.story_spotlight ? ['spotlight'] : []),
  ...(c.game_changer ? ['gamechanger'] : []),
  ...(c.full_art ? ['fullart'] : []),
  ...(c.border_color === 'borderless' ? ['borderless'] : []),
  ...[...(c.frame_effects || []), ...(c.promo_types || [])].filter(k => FLAGS.has(k)),
];

/* ---------- Comparisons ---------- */
const compare = (a, op, b) =>
  a == null || b == null
    ? false
    : op === ':' || op === '='
      ? a === b
      : op === '!='
        ? a !== b
        : op === '<'
          ? a < b
          : op === '<='
            ? a <= b
            : op === '>'
              ? a > b
              : a >= b;
/* Compares two sets, described by whether a contains b and b contains a. */
const inclusion = (op, aHasB, bHasA) =>
  ({
    '=': aHasB && bHasA,
    '!=': !(aHasB && bHasA),
    '<': bHasA && !aHasB,
    '<=': bHasA,
    '>': aHasB && !bHasA,
    '>=': aHasB,
  })[op];

const NUMBERS = {
  mv: v => v.c.cmc,
  pow: power,
  tou: toughness,
  pt: v => (v.c.pt ? power(v) + toughness(v) : null),
  loy: v => (v.c.loy == null ? null : parseFloat(v.c.loy) || 0),
  eur: v => v.eur,
  usd: v => (v.foil === 'normal' ? v.c.usd : v.c.usdf),
  year: v => (v.c.rel ? +v.c.rel.slice(0, 4) : null),
};
const number = name => (op, value) => {
  const read = NUMBERS[name];
  if (name === 'mv' && /^(even|odd)$/i.test(value))
    return v => read(v) != null && read(v) % 2 === (/odd/i.test(value) ? 1 : 0);
  const other = NUMBERS[ALIASES[value.toLowerCase()] ?? value.toLowerCase()];
  if (other) return v => compare(read(v), op, other(v));
  const n = Number(value.replace(',', '.'));
  return Number.isFinite(n) ? v => compare(read(v), op, n) : null;
};
/* Text, matched in English and in the language of the card. "~" stands for the name of the card. */
const text = read => (op, value, regex) => {
  if (regex) {
    let re;
    try {
      re = new RegExp(value, 'i');
    } catch {
      return null;
    }
    return v => read(v).some(s => s && re.test(s));
  }
  const want = plain(value),
    tilde = want.includes('~');
  return v =>
    read(v).some((s, k) => {
      if (!s) return false;
      s = plain(s);
      const names = tilde ? [plain(v.names[k]).split(' // ')[0], plain(v.names[k]).split(',')[0]].filter(Boolean) : [];
      for (const n of names) s = s.replaceAll(n, '~');
      return s.includes(want);
    });
};
const noReminder = s => s && s.replace(/\([^)]*\)/g, '');
const colors =
  (key, loose = '>=') =>
  (op, value) => {
    const count = v => v.c[key]?.length;
    if (/^\d$/.test(value)) return v => compare(count(v), op, +value);
    const w = COLOR_NAMES[plain(value)] ?? value.toLowerCase();
    if (w === 'm') return v => count(v) != null && count(v) > 1 === (op !== '!=');
    if (w !== 'c' && !/^[wubrg]+$/.test(w)) return null;
    const want = w === 'c' ? [] : [...new Set(w.toUpperCase())],
      o = op !== ':' ? op : w === 'c' ? '=' : loose;
    return v => {
      const have = v.c[key];
      if (!have) return false;
      return inclusion(
        o,
        want.every(x => have.includes(x)),
        have.every(x => want.includes(x)),
      );
    };
  };
function manaCount(s) {
  const m = new Map(),
    add = (k, n) => n && m.set(k, (m.get(k) || 0) + n);
  for (const [, braced, bare] of s.toUpperCase().matchAll(/\{([^}]+)\}|(\d+|[A-Z])/g)) {
    const x = braced ?? bare;
    /^\d+$/.test(x) ? add('generic', +x) : add([...x.split('/')].sort().join('/'), 1);
  }
  return m;
}
const mana = (op, value) => {
  if (!/^(\{[^{}]+\}|\d+|[wubrgcxyzs])+$/i.test(value)) return null;
  const want = manaCount(value),
    holds = (a, b) => [...b].every(([k, n]) => (a.get(k) || 0) >= n);
  return v => {
    if (!v.c.mc) return false;
    const have = manaCount(v.c.mc.split(' // ')[0]);
    return inclusion(op === ':' ? '>=' : op, holds(have, want), holds(want, have));
  };
};
const format = key => (op, value) => {
  const f = { edh: 'commander', cmdr: 'commander' }[plain(value)] ?? plain(value);
  return v => !!v.c[key]?.includes(f);
};
const equals = read => (op, value) => {
  const want = plain(value);
  return v => read(v).some(s => s && plain(s) === want) === (op !== '!=');
};
const is = (op, value) => {
  const k = plain(value).replace(/[\s-]/g, '');
  return Object.hasOwn(IS, k) ? IS[k] : FLAGS.has(k) ? v => !!v.c.fl?.includes(k) : null;
};

/* ---------- Keywords ----------
   Each one turns an operator and a value into a test, or returns null when the value makes no sense. */
const FIELDS = {
  name: text(v => v.names),
  t: text(v => v.types),
  o: text(v => v.texts.map(noReminder)),
  fo: text(v => v.texts),
  kw: (op, value) => v => !!v.c.kw?.some(k => plain(k) === plain(value)),
  ft: text(v => [v.c.ft]),
  a: text(v => [v.c.art]),
  m: mana,
  c: colors('c'),
  id: colors('ci', '<='),
  produces,
  r: (op, value) => {
    const n = RARITIES.indexOf(RARITY_LETTERS[value.toLowerCase()] ?? value.toLowerCase());
    return n < 0 ? null : v => RARITIES.includes(v.rarity) && compare(RARITIES.indexOf(v.rarity), op, n);
  },
  s: equals(v => v.set),
  cn: (op, value) => {
    if (op === ':' || op === '=' || op === '!=') return equals(v => [v.num])(op, value);
    return /^\d+$/.test(value) ? v => compare(parseInt(v.num, 10) || null, op, +value) : null;
  },
  lang: (op, value) => {
    const l = LANGUAGES[plain(value)] ?? plain(value);
    return l === 'any' ? () => true : v => v.lang === l;
  },
  f: format('leg'),
  banned: format('ban'),
  restricted: format('rst'),
  date: (op, value, regex, { setDate }) => {
    const d = /^\d{4}(-\d\d){0,2}$/.test(value)
      ? value
      : /^(now|today)$/i.test(value)
        ? new Date().toISOString().slice(0, 10)
        : setDate?.(value.toLowerCase());
    return d ? v => compare(v.c.rel?.slice(0, d.length), op, d) : null;
  },
  border: equals(v => [v.c.bd]),
  frame: equals(v => [v.c.fr, ...(v.c.fe || [])]),
  wm: equals(v => [v.c.wm]),
  is,
  not: (op, value) => {
    const test = is(op, value);
    return test && (v => !test(v));
  },
  ...Object.fromEntries(Object.keys(NUMBERS).map(k => [k, number(k)])),
};
function produces(op, value) {
  const w = COLOR_NAMES[plain(value)] ?? value.toLowerCase(),
    want = [...new Set(w.toUpperCase())];
  if (!/^[wubrgc]+$/.test(w)) return null;
  return v =>
    !!v.c.pm?.length &&
    inclusion(
      op === ':' ? '>=' : op,
      want.every(x => v.c.pm.includes(x)),
      v.c.pm.every(x => want.includes(x)),
    );
}
const ALIASES = {
  n: 'name', type: 't', oracle: 'o', fulloracle: 'fo', keyword: 'kw', flavor: 'ft', artist: 'a', mana: 'm',
  color: 'c', colors: 'c', identity: 'id', ci: 'id', commander: 'id', rarity: 'r',
  set: 's', e: 's', edition: 's', number: 'cn', language: 'lang', format: 'f', legal: 'f',
  cmc: 'mv', manavalue: 'mv', power: 'pow', toughness: 'tou', powtou: 'pt', loyalty: 'loy',
  has: 'is', watermark: 'wm',
}; // prettier-ignore
/* Valid on Scryfall, but the app does not have the data to answer. */
const REMOTE = new Set(
  (
    'art atag arttag otag oracletag function b block cube in st game new prints sets paperprints papersets ' +
    'illustrations artists tix cheapest devotion stamp order direction unique display prefer include defense def'
  ).split(' '),
);

/* ---------- Parser ---------- */
function tokenize(q) {
  const out = [];
  let k = 0;
  const quoted = () => {
    const end = q.indexOf('"', k + 1),
      s = q.slice(k + 1, end < 0 ? q.length : end);
    k = end < 0 ? q.length : end + 1;
    return s.trim();
  };
  while (k < q.length) {
    const c = q[k],
      rest = q.slice(k);
    if (/\s/.test(c) || /^-(\s|$)/.test(rest)) k++;
    else if (c === '(' || c === ')') {
      out.push({ op: c });
      k++;
    } else if (/^-(?=[\p{L}"(!])/u.test(rest)) {
      out.push({ op: '-' });
      k++;
    } else if (/^!(?=[^\s=])/.test(rest)) {
      k++;
      if (q[k] === '"') out.push({ exact: quoted() });
      else {
        const s = /^[^\s()]+/.exec(q.slice(k))?.[0] ?? '';
        k += s.length;
        out.push({ exact: s });
      }
    } else if (c === '"') out.push({ word: quoted(), quoted: true });
    else {
      const m = /^([a-z]+)(:|!=|<=|>=|=|<|>)/i.exec(rest),
        name = m && m[1].toLowerCase(),
        key = name && (Object.hasOwn(ALIASES, name) ? ALIASES[name] : name);
      if (key && (Object.hasOwn(FIELDS, key) || REMOTE.has(key))) {
        k += m[0].length;
        const t = { key, name, cmp: m[2] },
          re = /^\/((?:\\.|[^/\\])+)\//.exec(q.slice(k));
        if (q[k] === '"') t.value = quoted();
        else if (re) {
          t.value = re[1];
          t.regex = true;
          k += re[0].length;
        } else {
          t.value = /^[^\s()]*/.exec(q.slice(k))[0];
          k += t.value.length;
        }
        out.push(t);
      } else {
        const w = /^[^\s()]+/.exec(rest)[0];
        k += w.length;
        out.push(/^(or|and)$/i.test(w) ? { op: w.toLowerCase(), word: w } : { word: w });
      }
    }
  }
  return out;
}

/**
 * Compiles a search. Cards are given as views: { c: Scryfall data, names, types, texts, set, num, lang, foil,
 * rarity, eur, token, nameText, words }, where words() is the text searched by terms without a keyword.
 * test:     whether a card matches
 * inName:   whether the plain words are all in the name, to show these cards first
 * advanced: whether the search uses the syntax, rather than plain words only
 * notes:    parts of the search that were ignored, as { kind: 'remote' | 'value', term }
 */
export function compileSearch(query, context = {}) {
  const tokens = tokenize(String(query ?? '').replace(/[“”«»]/g, '"')),
    notes = [],
    words = [];
  let k = 0,
    advanced = false;
  const endsTerm = t => !t || t.op === ')' || t.op === 'or' || t.op === 'and';

  // Parts that cannot be evaluated are null, and do not take part in the result.
  const every = l => ((l = l.filter(Boolean)), l.length > 1 ? v => l.every(f => f(v)) : l[0]) ?? null,
    some = l => ((l = l.filter(Boolean)), l.length > 1 ? v => l.some(f => f(v)) : l[0]) ?? null;
  function leaf(t, negated) {
    if (t.key) {
      advanced = true;
      if (!t.value) return null;
      const term = t.name + t.cmp + (t.regex ? `/${t.value}/` : t.value);
      if (REMOTE.has(t.key)) {
        notes.push({ kind: 'remote', term });
        return null;
      }
      const test = FIELDS[t.key](t.cmp, t.value, t.regex, context);
      if (!test) notes.push({ kind: 'value', term });
      return test;
    }
    if (t.exact !== undefined) {
      advanced = true;
      const want = plain(t.exact);
      return want ? v => v.names.some(n => n && [plain(n), plain(n).split(' // ')[0]].includes(want)) : null;
    }
    const want = plain(t.word);
    if (t.quoted) advanced = true;
    if (!want) return null;
    if (!negated) words.push(want);
    return v => v.words().includes(want);
  }
  function term(negated = false) {
    const t = tokens[k++];
    if (t.op === '-') {
      advanced = true;
      if (k >= tokens.length) return null;
      const f = term(!negated);
      return f && (v => !f(v));
    }
    if (t.op === '(') {
      const f = any(negated);
      if (tokens[k]?.op === ')') k++;
      return f;
    }
    return t.op === ')' ? null : leaf(t, negated);
  }
  function all(negated) {
    const l = [];
    while (k < tokens.length && tokens[k].op !== ')') {
      const { op } = tokens[k];
      // "or" and "and" are operators between two terms, and plain words anywhere else.
      if ((op === 'or' || op === 'and') && l.length && !endsTerm(tokens[k + 1])) {
        if (op === 'or') break;
        advanced = true;
        k++;
      } else if (op === 'or' && advanced && k === tokens.length - 1)
        k++; // Still typing the next term.
      else l.push(term(negated));
    }
    return every(l);
  }
  function any(negated = false) {
    const l = [all(negated)];
    while (tokens[k]?.op === 'or') {
      advanced = true;
      k++;
      l.push(all(negated));
    }
    return some(l);
  }
  const parts = [];
  while (k < tokens.length) {
    parts.push(any());
    if (tokens[k]?.op === ')') k++;
  }
  const test = every(parts) ?? (() => true);
  return { test, inName: v => words.every(w => v.nameText().includes(w)), advanced, notes };
}
