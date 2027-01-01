/* Rosace UI. Data lives in SQLite behind server.mjs; Scryfall provides images and card details. */

import {
  allocate as allocateCards,
  binLocation,
  busyDeck as deckUsing,
  byRule as pickCopies,
  copiesOf,
  gather,
  granted,
  groupBy,
  importedTwice,
  leftovers as leftoversOf,
  likelyBox,
  merger as mergerOf,
  planImport,
  putAway,
  shopping,
  storeAt,
  sum,
  uid,
  usedBy,
} from './collection.js';
import {
  addEntries,
  deckText,
  entryId as cid,
  frontKey,
  matchDecklist,
  moveCard,
  norm,
  parseDecklist,
  repair,
  setZone,
} from './decklist.js';
import { canBeCommander, canPair, cardProblems, legality, checkDeck } from './decks.js';
import { band, colorShares, gift, hue, rose, strip } from './glass.js';
import { FORMATS as FILE_FORMATS, printingKey, readCollection, toManaBoxCSV } from './importers.js';
import { bracketOf, dayOf, findByName, priceMoves, shuffle, tokensOf } from './insight.js';
import { colorMode, colorQuery, colorsOf, colorTest } from './colors.js';
import { qrSvg } from './qr.js';
import { cmp, D, E, LANG, N, N2, pl, $t, UI_LANGS } from './i18n.js';
import { compileSearch, flags } from './search.js';
import { createStore } from './store.js';
import {
  findThemes,
  firstView,
  linkCards,
  missingPieces,
  nameQueries,
  pickSeeds,
  ROLES,
  score,
  suggestible,
} from './suggest.js';

/* ---------- Helpers ---------- */
const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ico = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
/* Rare or destructive actions, one click away instead of always on screen. */
const menu = (text, body, { icon = 'more', bare = true, cls = '' } = {}) =>
  `<details class="menu ${cls}"><summary${bare ? ` aria-label="${esc(text)}" title="${esc(text)}"` : ''}>${ico(icon)}${bare ? '' : `<span>${esc(text)}</span>`}</summary><div>${body}</div></details>`;
/* A setting that is on or off: the switch tells its state without relying on color. */
const tgl = (act, on, text, attrs = '') =>
  `<button class="tgl" data-act="${act}" aria-pressed="${!!on}"${attrs}>${text}</button>`;
const seg = (act, list, on, name) =>
  `<div class="seg" role="group" aria-label="${esc(name)}">${list.map(([k, l, i]) => `<button data-act="${act}" data-k="${k}" aria-pressed="${on === k}"${i ? ` title="${esc(l)}" aria-label="${esc(l)}"` : ''}>${i ? ico(i) : esc(l)}</button>`).join('')}</div>`;
/* The same search field everywhere, with the help on the search syntax at hand. */
const findBox = (id, value, holder, name) =>
  `<div class="find">${ico('search')}<input id="${id}" type="search" placeholder="${esc(holder)}" value="${esc(value)}" aria-label="${esc(name)}" autocomplete="off" spellcheck="false"><button class="ghost" data-act="syntax" title="${$t('Recherche avancée : t:elf, mv<=2…')}" aria-label="${$t('Aide sur la recherche avancée')}">?</button></div>`;
/* Nothing to show: says why, and what to do next. */
const blank = (icon, title, text, acts = '') =>
  `<div class="blank">${ico(icon)}<h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${acts ? `<div class="row">${acts}</div>` : ''}</div>`;
const opt = (list, v) =>
  list.map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');

const LANGS = [
  ['fr', $t('Français')],
  ['en', $t('Anglais')],
  ['de', $t('Allemand')],
  ['es', $t('Espagnol')],
  ['it', $t('Italien')],
  ['pt', $t('Portugais')],
  ['ja', $t('Japonais')],
  ['ko', $t('Coréen')],
  ['ru', $t('Russe')],
  ['zhs', $t('Chinois simplifié')],
  ['zht', $t('Chinois traditionnel')],
];
const CONDS = [
  ['mint', 'Mint'],
  ['near_mint', 'Near Mint'],
  ['excellent', 'Excellent'],
  ['good', 'Good'],
  ['light_played', 'Light Played'],
  ['played', 'Played'],
  ['poor', 'Poor'],
];
const FOILS = [
  ['normal', $t('Normale')],
  ['foil', $t('Foil')],
  ['etched', $t('Gravée')],
];
const RAR = [
  ['common', $t('Commune')],
  ['uncommon', $t('Peu commune')],
  ['rare', $t('Rare')],
  ['mythic', $t('Mythique')],
  ['special', $t('Spéciale')],
  ['bonus', $t('Bonus')],
];
const COLORS = [
  ['W', $t('Blanc')],
  ['U', $t('Bleu')],
  ['B', $t('Noir')],
  ['R', $t('Rouge')],
  ['G', $t('Vert')],
  ['M', $t('Multicolore')],
  ['C', $t('Incolore')],
  ['L', $t('Terrain')],
];
const TYPES = [
  ['Token', $t('Jeton')],
  ['Land', $t('Terrain')],
  ['Creature', $t('Créature')],
  ['Planeswalker', 'Planeswalker'],
  ['Battle', $t('Bataille')],
  ['Instant', $t('Éphémère')],
  ['Sorcery', $t('Rituel')],
  ['Artifact', $t('Artefact')],
  ['Enchantment', $t('Enchantement')],
];
const TYPES_PL = {
  Token: $t('Jetons'),
  Land: $t('Terrains'),
  Creature: $t('Créatures'),
  Planeswalker: 'Planeswalkers',
  Battle: $t('Batailles'),
  Instant: $t('Éphémères'),
  Sorcery: $t('Rituels'),
  Artifact: $t('Artefacts'),
  Enchantment: $t('Enchantements'),
  '': $t('Type inconnu'),
};
const ZONES = [
  ['cmd', $t('Commandant')],
  ['main', $t('Deck')],
  ['side', $t('Réserve')],
  ['maybe', $t('Envisagées')],
];
const FORMATS = [
  ['commander', 'Commander'],
  ['standard', 'Standard'],
  ['pioneer', 'Pioneer'],
  ['modern', 'Modern'],
  ['legacy', 'Legacy'],
  ['vintage', 'Vintage'],
  ['pauper', 'Pauper'],
  ['casual', $t('Libre')],
];
/* The other formats whose legality is shown on the details of a card. Not Old School: it depends on the printing. */
const MORE_FORMATS = [
  ['duel', 'Duel Commander'],
  ['paupercommander', 'Pauper Commander'],
  ['predh', 'PreDH'],
  ['oathbreaker', 'Oathbreaker'],
  ['premodern', 'Premodern'],
  ['penny', 'Penny Dreadful'],
  ['standardbrawl', 'Standard Brawl'],
  ['brawl', 'Brawl'],
  ['alchemy', 'Alchemy'],
  ['historic', 'Historic'],
  ['timeless', 'Timeless'],
  ['gladiator', 'Gladiator'],
];
const label = (list, k) => list.find(x => x[0] === k)?.[1] ?? k ?? '';

/* ---------- State ---------- */
const store = createStore({
  read: () => api('/api/state'),
  write: patch => api('/api/patch', patch),
  /* Lists saved by an earlier version, or whose location is gone. */
  repair(state) {
    for (const [id, d] of state.decks)
      state.decks.set(id, { ...d, cards: repair(d.cards), loc: state.locations.has(d.loc) ? d.loc : null });
    dropGone();
  },
  onRefuse(e) {
    redraw();
    toast(
      e.status === 409
        ? $t('Ta collection a changé sur un autre appareil : la voici à jour. Refais ta dernière action.')
        : $t('Non enregistré : {0}. La dernière version sauvegardée est rechargée.', e.message),
      false,
      9000,
    );
  },
});
const S = store.state;
/* Cards that are gone cannot stay selected. In a deck, entries are selected, not cards. */
const dropGone = () => {
  for (const id of page === 'deck' ? [] : sel) if (!S.items.has(id)) sel.delete(id);
};
const cards = new Map(),
  byKey = new Map(); // Scryfall data, by printing id and by name
let SETS = {};
const pref = (() => {
  try {
    return JSON.parse(localStorage.getItem('prefs')) || {};
  } catch {
    return {};
  }
})();
const savePref = () => {
  try {
    localStorage.setItem('prefs', JSON.stringify(pref));
  } catch {}
};
pref.tilt ??= '1';
pref.view ??= 'grid';
pref.group ??= 'print';
pref.img ??= 'card';
/* Dark, unless another theme was chosen. */
if (!['dark', 'light', 'auto'].includes(pref.theme)) pref.theme = 'dark';
/* The menu keeps its labels when there is room for them, unless told otherwise. */
const roomy = matchMedia('(min-width: 1180px)');
const paintPrefs = () => {
  document.documentElement.style.colorScheme = pref.theme === 'auto' ? 'light dark' : pref.theme;
  document.body.classList.toggle('narrow', pref.rail == null ? !roomy.matches : !!pref.rail);
};
paintPrefs();
roomy.addEventListener('change', paintPrefs);
const F0 = {
  q: '',
  loc: '',
  col: [],
  type: '',
  rar: '',
  set: '',
  foil: '',
  dup: '',
  av: '',
  colm: '',
  last: '',
  sort: 'name',
};
let F = { ...F0, col: [] },
  sel = new Set(),
  selMode = false,
  lastPick = null,
  shown = 0,
  groups = [];

const isToken = i => / Tokens$/.test(i.setn || '') || /token|emblem|art_series/.test(cards.get(i.sid)?.lay || '');
const keyOf = i => (isToken(i) ? 'token:' : '') + frontKey(cards.get(i.sid)?.n || i.name);
const seen = new Map(); // Scryfall results shown but not saved
const card = i => cards.get(i.sid) ?? seen.get(i.sid) ?? {};
/* Lets a card that is not owned be displayed and searched like one that is. */
const asItem = c => ({
  sid: c.id,
  name: c.n,
  setc: c.set || '',
  setn: c.sn || '',
  num: c.num || '',
  rarity: c.r,
  foil: 'normal',
  lang: c.tr?.[LANG] ? LANG : 'en',
  qty: 0,
});
const tr = i => {
  const c = card(i);
  return c.tr?.[i.lang] || null;
};
const title = i => tr(i)?.n || i.name;
const image = i => (pref.img === 'card' && tr(i)?.img) || card(i).img || '';
const mainType = i => {
  if (isToken(i)) return 'Token';
  const t = (card(i).t || '').split(' // ')[0];
  return TYPES.find(x => t.includes(x[0]))?.[0] ?? '';
};
const typeOfCard = c => {
  const t = (c?.t || '').split(' // ')[0];
  return TYPES.find(x => t.includes(x[0]))?.[0] ?? '';
};
const bucketC = c => {
  if (!c?.t) return '';
  if (typeOfCard(c) === 'Land') return 'L';
  const k = c.c || [];
  return k.length > 1 ? 'M' : k[0] || 'C';
};
const bucket = i => bucketC(card(i));
const price = i => {
  const c = card(i);
  return (i.foil === 'foil' ? c.eurf : i.foil === 'etched' ? (c.eure ?? c.eurf) : c.eur) ?? i.price ?? 0;
};
const locName = id => S.locations.get(id)?.name ?? $t('Sans emplacement');
const locs = () => [...S.locations.values()].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0) || cmp(a.name, b.name));
const locOpts = (v, extra = []) => opt([...extra, ...locs().map(l => [l.id, l.name])], v);
const items = () => [...S.items.values()];
/* ---------- Writes: every action is a batch of rows, which makes it undoable ---------- */
async function api(path, body) {
  const r = await fetch(
    path,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status });
  return j;
}
function redraw() {
  render();
  if (dlg.open && dlgRender) dlgRender();
}
function changed(msg, { canUndo = true, quiet = false, ms } = {}) {
  dropGone();
  dropIndex();
  if (!quiet) redraw();
  if (msg) toast(msg, canUndo, ms);
}
function apply(patch, msg, options) {
  store.apply(patch);
  changed(msg, options);
}
function doUndo() {
  F.last = '';
  if (store.undo()) changed($t('Annulé'), { canUndo: false });
}
let tt;
const toastEl = $('#toast');
function toast(msg, canUndo = false, ms = 6000) {
  // A modal dialog makes the rest of the page inert, so the message is shown inside it.
  const t = toastEl;
  ($('#ask[open]') || $('#dlg[open]') || document.body).append(t);
  t.innerHTML = `<span>${esc(msg)}</span>${canUndo ? `<button data-act="undo">${$t('Défaire')}</button>` : ''}`;
  t.hidden = false;
  clearTimeout(tt);
  tt = setTimeout(() => {
    t.hidden = true;
  }, ms);
}
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  try {
    if (await store.refresh(async () => (await api('/api/rev')).rev)) redraw();
  } catch {}
});

const merger = () => mergerOf(items());

/* ---------- Scryfall ---------- */
const API = 'https://api.scryfall.com';
let sfNext = 0,
  stopSync = false;
async function sf(path, body, gap = 550) {
  const w = sfNext - Date.now();
  sfNext = Math.max(Date.now(), sfNext) + gap;
  if (w > 0) await sleep(w);
  const r = await fetch(
    path.startsWith('http') ? path : API + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
        }
      : { headers: { Accept: 'application/json' } },
  );
  if (r.status === 404) return null;
  if (r.status === 429) {
    sfNext = Date.now() + 40000;
    return sf(path, body, gap);
  }
  if (!r.ok) {
    const details = r.status === 400 ? (await r.json().catch(() => null))?.details : null;
    throw Object.assign(new Error($t('Scryfall répond {0}', r.status)), { details });
  }
  return r.json();
}
const num = v => (v == null ? null : +v);
/* Raised when compact() keeps more data: cards saved by an older version are then fetched again. */
const CARD_VERSION = 4;
function compact(c) {
  const f = c.card_faces || [],
    u = c.image_uris || f[0]?.image_uris,
    join = (k, s = ' // ') =>
      c[k] ??
      f
        .map(x => x[k])
        .filter(Boolean)
        .join(s);
  const o = {
    id: c.id,
    oid: c.oracle_id || f[0]?.oracle_id,
    n: c.name,
    lang: c.lang,
    mc:
      c.mana_cost ||
      f
        .map(x => x.mana_cost)
        .filter(Boolean)
        .join(' // '),
    cmc: c.cmc ?? 0,
    t: join('type_line'),
    x: join('oracle_text', '\n//\n'),
    c: c.colors || f[0]?.colors || [],
    ci: c.color_identity || [],
    r: c.rarity,
    set: c.set,
    sn: c.set_name,
    num: c.collector_number,
    rel: c.released_at,
    eur: num(c.prices?.eur),
    eurf: num(c.prices?.eur_foil),
    eure: num(c.prices?.eur_etched),
    usd: num(c.prices?.usd),
    usdf: num(c.prices?.usd_foil ?? c.prices?.usd_etched),
    leg: Object.keys(c.legalities || {}).filter(k => c.legalities[k] === 'legal' || c.legalities[k] === 'restricted'),
    ban: Object.keys(c.legalities || {}).filter(k => c.legalities[k] === 'banned'),
    rst: Object.keys(c.legalities || {}).filter(k => c.legalities[k] === 'restricted'),
    kw: c.keywords || [],
    art: c.artist,
    il: c.illustration_id ?? f[0]?.illustration_id,
    ft: join('flavor_text', '\n//\n'),
    loy: c.loyalty ?? f.find(x => x.loyalty)?.loyalty,
    pm: c.produced_mana,
    fl: flags(c),
    bd: c.border_color,
    fr: c.frame,
    fe: c.frame_effects,
    wm: c.watermark ?? f[0]?.watermark,
    lay: c.layout,
    tk: c.all_parts?.filter(x => x.component === 'token' && x.id !== c.id).map(x => ({ n: x.name, t: x.type_line })),
    rk: c.edhrec_rank,
    pt: c.power != null ? c.power + '/' + c.toughness : f[0]?.power != null ? f[0].power + '/' + f[0].toughness : '',
    img: u?.normal,
    imb: f[1]?.image_uris?.normal,
    url: c.scryfall_uri,
    at: Date.now(),
    v: CARD_VERSION,
  };
  if (c.lang !== 'en') o.tr = { [c.lang]: localized(c) };
  return o;
}
function localized(c) {
  const f = c.card_faces || [],
    g = (k, s = ' // ') =>
      c[k] ??
      f
        .map(x => x[k])
        .filter(Boolean)
        .join(s),
    u = c.image_uris || f[0]?.image_uris;
  const ok = c.image_status === 'highres_scan' || c.image_status === 'lowres';
  return {
    n: g('printed_name') || null,
    t: g('printed_type_line') || null,
    x: g('printed_text', '\n//\n') || null,
    img: ok ? u?.normal : null,
    imb: ok ? f[1]?.image_uris?.normal : null,
  };
}
function remember(c) {
  cards.set(c.id, c);
  if (!c.nf && !/token|emblem|art_series/.test(c.lay || '')) {
    const k = frontKey(c.n);
    if (!byKey.has(k) || (!byKey.get(k).img && c.img)) byKey.set(k, c);
  }
}
async function saveCards(list) {
  if (!list.length) return;
  list.forEach(remember);
  await api('/api/cards', list);
}

/* Some files identify a card by set code and collector number only: finds the matching Scryfall printing. */
const unresolved = new Set();
function linkItems(byPrinting) {
  const put = items()
    .filter(i => !i.sid && byPrinting.has(printingKey(i)))
    .map(i => {
      const c = byPrinting.get(printingKey(i));
      return { ...i, sid: c.id, name: c.n, setn: c.sn, rarity: c.r };
    });
  if (!put.length) return;
  store.complete(put);
  dropIndex();
}
const knownPrintings = () =>
  new Map([...cards.values()].filter(c => c.set && !c.nf).map(c => [printingKey({ setc: c.set, num: c.num }), c]));
async function resolvePrintings(show, refresh) {
  if (items().some(i => !i.sid)) linkItems(knownPrintings());
  const pending = [
    ...new Map(
      items()
        .filter(i => !i.sid && i.setc && !unresolved.has(printingKey(i)))
        .map(i => [printingKey(i), i]),
    ).values(),
  ];
  for (let k = 0; k < pending.length; k += 75) {
    show($t('Identification des nouvelles cartes'), k, pending.length);
    const batch = pending.slice(k, k + 75),
      found = new Map(),
      lookup = async (list, identify, match) => {
        if (!list.length) return;
        const got = ((await sf('/cards/collection', { identifiers: list.map(identify) }))?.data || []).map(compact);
        await saveCards(got.map(c => ({ ...c, tr: { ...cards.get(c.id)?.tr, ...c.tr } })));
        for (const i of list) {
          const c = got.find(c => match(c, i));
          if (c) found.set(printingKey(i), cards.get(c.id));
        }
      };
    await lookup(
      batch.filter(i => i.num),
      i => ({ set: i.setc.toLowerCase(), collector_number: i.num }),
      (c, i) => printingKey({ setc: c.set, num: c.num }) === printingKey(i),
    );
    // Collector numbers sometimes differ between sites: fall back to the name within the same set.
    await lookup(
      batch.filter(i => !found.has(printingKey(i))),
      i => ({ set: i.setc.toLowerCase(), name: i.name.split(' // ')[0] }),
      (c, i) => c.set === i.setc.toLowerCase() && frontKey(c.n) === frontKey(i.name),
    );
    for (const i of batch) if (!found.has(printingKey(i))) unresolved.add(printingKey(i));
    linkItems(found);
    refresh();
  }
}

let syncing = false,
  syncAgain = null; // Asked for while it was running: cards were added since, or prices are wanted
async function sync(prices = false) {
  if (syncing) {
    syncAgain = { prices: prices || (syncAgain?.prices ?? false) };
    return;
  }
  syncing = true;
  stopSync = false;
  const bar = $('#sync'),
    show = (t, a, b) => {
      bar.hidden = false;
      bar.className = 'going';
      bar.innerHTML = `<span>${esc(t)}</span><progress max="${b}" value="${a}"></progress><span>${N(a)} / ${N(b)}</span>`;
    };
  let since = 0;
  const refresh = force => {
    if (force || Date.now() - since > 2500) {
      since = Date.now();
      render(true);
    }
  };
  try {
    await resolvePrintings(show, refresh);
    // Legality changes with bans: cards used in decks are refreshed every week.
    const inDecks = new Set([...S.decks.values()].flatMap(d => d.cards.map(c => infoK(c.k)?.id))),
      maxAge = id => (prices ? (prices === 'daily' ? 20 : 1) * 36e5 : inDecks.has(id) ? 7 * 864e5 : Infinity),
      known = c => c?.v === CARD_VERSION && Date.now() - (c.at || 0) <= maxAge(c.id);
    const need = [
      ...new Set([
        ...items().map(i => i.sid),
        ...inDecks,
        ...[...S.wishes.values()].map(w => infoK(w.k)?.id),
        ...(prices === true ? [...cards.keys()].filter(k => k !== '_sets') : []),
      ]),
    ].filter(s => s && !known(cards.get(s)));
    for (let k = 0; k < need.length; k += 75) {
      show(prices ? $t('Mise à jour des prix') : $t('Images et infos des cartes'), k, need.length);
      const ids = need.slice(k, k + 75),
        r = await sf('/cards/collection', { identifiers: ids.map(id => ({ id })) });
      const got = new Map((r?.data || []).map(c => [c.id, compact(c)]));
      await saveCards(
        ids.map(id => {
          const o = cards.get(id),
            c = got.get(id);
          return c ? { ...c, tr: { ...o?.tr, ...c.tr } } : { ...(o ?? { id, nf: 1 }), at: Date.now(), v: CARD_VERSION };
        }),
      );
      refresh();
    }
    if (!SETS.at || Date.now() - SETS.at > 7 * 864e5) {
      const r = await sf('/sets', undefined, 150);
      if (r) {
        SETS = {
          id: '_sets',
          at: Date.now(),
          d: Object.fromEntries(r.data.map(s => [s.code, [s.printed_size || s.card_count, s.released_at, s.name]])),
        };
        await api('/api/cards', [SETS]);
      }
    }
    refresh(true);
    // Names, texts and images in the card's own language: per set when many are needed, one by one otherwise.
    const want = new Map();
    for (const i of items()) {
      const c = cards.get(i.sid);
      if (c && !c.nf && i.lang && i.lang !== 'en' && c.tr?.[i.lang] === undefined)
        want.set(i.sid + i.lang, { c, lang: i.lang });
    }
    const total = want.size;
    let done = 0;
    for (const list of groupBy([...want.values()], w => w.c.set + '|' + w.lang).values()) {
      const {
          c: { set },
          lang,
        } = list[0],
        out = [],
        put = (c, t) => out.push({ ...c, tr: { ...c.tr, [lang]: t } });
      if (list.length > 8) {
        const by = new Map();
        let page = `/cards/search?q=${encodeURIComponent(`e:${set} lang:${lang}`)}&unique=prints&include_extras=true&include_variations=true`;
        while (page) {
          show($t('Noms et images en langue d’origine'), done, total);
          const r = await sf(page);
          r?.data.forEach(c => by.set(c.collector_number, c));
          page = r?.has_more ? r.next_page : null;
        }
        for (const w of list) {
          const c = by.get(w.c.num);
          put(cards.get(w.c.id), c ? localized(c) : 0);
        }
      } else
        for (const w of list) {
          const c = await sf(
            `/cards/${encodeURIComponent(set)}/${encodeURIComponent(w.c.num)}/${lang}`,
            undefined,
            130,
          );
          put(cards.get(w.c.id), c ? localized(c) : 0);
        }
      await saveCards(out);
      done += list.length;
      show($t('Noms et images en langue d’origine'), done, total);
      refresh();
    }
    bar.hidden = true;
    syncing = false;
    if (need.length || total) refresh(true);
    noteDay();
    if (prices === true)
      toast(need.length ? $t('Prix à jour') : $t('Les prix datent de moins d’une heure, rien à faire'));
  } catch (e) {
    if (prices === 'daily') {
      // Yesterday's prices will do: only complain if something else is missing
      bar.hidden = true;
      syncing = false;
      return sync(syncAgain?.prices ?? false);
    }
    bar.hidden = false;
    bar.className = '';
    bar.innerHTML = `<span>${$t('Scryfall est injoignable, les images et infos manquantes attendront. ({0})', esc(e.message))}</span><button data-act="retry">${$t('Réessayer')}</button>`;
    syncAgain = null; // The "Retry" button does it all
  } finally {
    syncing = false;
  }
  const again = syncAgain;
  syncAgain = null;
  if (again) await sync(again.prices);
}

/* ---------- Files ---------- */
const toCSV = list => toManaBoxCSV(list, i => locName(i.loc));
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
};
async function copy(t) {
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    const a = document.createElement('textarea');
    a.value = t;
    ($('dialog[open]') || document.body).append(a);
    a.select();
    document.execCommand('copy');
    a.remove();
  }
  toast($t('Copié'));
}

/* ---------- Dialogs ---------- */
let dlgRender = null;
const dlg = $('#dlg');
function openDlg(html, cls = '') {
  const told = dlg.contains(toastEl);
  dlg.className = cls;
  dlg.innerHTML = `<button class="x" data-act="close" aria-label="${$t('Fermer')}" title="${$t('Fermer (Échap)')}">${ico('close')}</button>${html}`;
  if (told) dlg.append(toastEl); // Drawing the dialog again must not hide what was just said
  if (!dlg.open) dlg.showModal();
}
function liveDlg(fn, cls) {
  dlgRender = () => {
    const y = dlg.scrollTop,
      h = fn();
    if (h == null) return dlg.close();
    openDlg(h, cls);
    dlg.scrollTop = y;
  };
  dlgRender();
}
dlg.addEventListener('close', () => {
  if (dlg.open) return;
  dlgRender = null;
  trail = [];
  if (dlg.contains(toastEl)) document.body.append(toastEl);
});
for (const d of [dlg, $('#ask')])
  d.addEventListener('click', e => {
    if (e.target === d) d.close();
  });
function ask(title, body, ok = $t('Valider'), danger = false) {
  const d = $('#ask');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}<div class="row end"><button value="" formnovalidate>${$t('Annuler')}</button><button value="ok" class="hot${danger ? ' danger' : ''}">${esc(ok)}</button></div></form>`;
  let answer = null;
  $('form', d).addEventListener('submit', e => {
    if (e.submitter?.value === 'ok') answer = Object.fromEntries(new FormData(e.target));
  });
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(answer), { once: true }));
}
const newLoc = (name, src = null, rank = 0) => ({
  id: uid(),
  name,
  src,
  note: null,
  ord: Math.max(0, ...locs().map(l => l.ord ?? 0)) + 1 + rank,
});
const RULE = `<fieldset><legend>${$t('Combien d’exemplaires')}</legend>
  <label><input type="radio" name="rule" value="all" checked> ${$t('Tous')}</label>
  <label><input type="radio" name="rule" value="n"> ${$t('Seulement')} <input class="n" type="number" name="n" min="1" value="1" aria-label="${$t('Nombre d’exemplaires')}"> ${$t('de chaque carte')}</label>
  <label><input type="radio" name="rule" value="keep"> ${$t('Le surplus au-delà de')} <input class="n" type="number" name="k" min="0" value="4" aria-label="${$t('Nombre à garder')}"> ${$t('(par nom de carte)')}</label></fieldset>`;
const byRule = (list, r) => pickCopies(list, r, keyOf);
/* Rows as they are now: a dialog may have been open for a while. */
const current = list => list.map(i => S.items.get(i.id)).filter(Boolean);

/* ---------- Search ---------- */
/* What the search syntax sees of a card in the collection. */
function searchView(i) {
  const c = card(i),
    t = tr(i);
  let name, words;
  const v = {
    c,
    names: [c.n || i.name, t?.n],
    types: [c.t, t?.t],
    texts: [c.x, t?.x],
    set: [i.setc, i.setn],
    num: i.num,
    lang: i.lang,
    foil: i.foil,
    rarity: i.rarity || c.r,
    eur: price(i),
    token: isToken(i),
    lent: !!i.lent,
    get used() {
      return !!i.id && usesOf(i).length > 0;
    },
    get free() {
      return !!i.id && freeOf(i) > 0;
    },
    nameText: () => (name ??= norm(i.name + ' ' + (t?.n || ''))),
    words: () => (words ??= v.nameText() + ' ' + norm([t?.t, c.t, i.setn, i.setc, t?.x, c.x].join(' '))),
  };
  return v;
}
const compile = q => compileSearch(q, { setDate: code => SETS.d?.[code]?.[1] });
const searchNotes = s =>
  s.notes.length
    ? `<p class="sub notes">${s.notes.map(n => $t('« {0} » est ignoré : {1}.', esc(n.term), n.kind === 'remote' ? $t('ce critère n’existe que sur Scryfall, pas dans ta collection') : $t('valeur non reconnue'))).join('<br>')}</p>`
    : '';
const SYNTAX = [
  ['t:goblin', $t('Type, en anglais ou dans la langue de la carte. Aussi t:"créature légendaire"')],
  ['o:"draw a card"', $t('Texte de la carte. ~ remplace son nom')],
  ['kw:flying', $t('Capacité à mot-clé, en anglais')],
  ['c:rg', $t('Contient ces couleurs. c=rg pour exactement ces couleurs, c:m multicolore, c:c incolore')],
  ['id<=esper', $t('Identité de couleur, pour un commandant')],
  ['mv<=2', $t('Valeur de mana. Même principe avec pow, tou, loy, eur, usd, year')],
  ['m:2ww', $t('Coût de mana')],
  ['r>=rare', $t('Rareté : common, uncommon, rare, mythic')],
  ['s:dom', $t('Édition, par son code. cn:190 pour le numéro')],
  ['f:commander', $t('Autorisée dans un format. Aussi banned:legacy')],
  ['is:commander', $t('Aussi is:foil, is:permanent, is:reserved, is:gamechanger, is:dfc…')],
  ['is:free', $t('Ni dans un deck monté, ni prêtée. Aussi is:used et is:lent')],
  ['a:"rebecca guay"', $t('Artiste. ft: pour le texte d’ambiance')],
  ['lang:fr', $t('Langue')],
  ['!"Lightning Bolt"', $t('Nom exact')],
  ['-t:land', $t('Le signe moins exclut')],
  ['(t:elf or t:goblin) mv<3', $t('or et les parenthèses combinent les critères')],
];
const syntaxTable = () =>
  `<table class="syntax"><tbody>${SYNTAX.map(([k, l]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(l)}</td></tr>`).join('')}</tbody></table>
  <p class="sub">${$t('C’est la {0}. Des mots simples fonctionnent toujours.', `<a href="https://scryfall.com/docs/syntax" target="_blank" rel="noopener noreferrer">${$t('syntaxe de Scryfall')}</a>`)}</p>`;
const SYNTAX_MORE = () => `<details><summary>${$t('Syntaxe de recherche avancée')}</summary>${syntaxTable()}</details>`;

/* ---------- Cards page ---------- */
const available = (i, how) =>
  ({
    free: () => freeOf(i) > 0,
    twice: () =>
      !isToken(i) && !isBasic(keyOf(i), i.name) && freeOf(i) > 0 && sum(ownedK(keyOf(i)), x => freeOf(x)) > 1,
    used: () => usesOf(i).length > 0,
    lent: () => !!i.lent,
  })[how]();
const nameHits = new Set(); // Cards whose name matches the search: they come first
function filtered() {
  const search = compile(F.q),
    colored = inColors(F),
    out = [];
  nameHits.clear();
  for (const i of S.items.values()) {
    if (F.loc && i.loc !== F.loc) continue;
    if (F.last && !F.last.has(i.id)) continue;
    if (F.rar && i.rarity !== F.rar) continue;
    if (F.set && i.setc !== F.set) continue;
    if (F.av && !available(i, F.av)) continue;
    if (F.foil && (F.foil === 'normal') !== (i.foil === 'normal')) continue;
    if (
      F.type &&
      mainType(i) !== F.type &&
      !(F.type !== 'Token' && !isToken(i) && (card(i).t || '').split(' // ')[0].includes(F.type))
    )
      continue;
    if (!colored(i)) continue;
    if (F.q.trim()) {
      const v = searchView(i);
      if (!search.test(v)) continue;
      if (search.inName(v)) nameHits.add(i.id);
    }
    out.push(i);
  }
  return out;
}
const SORTS = {
  name: [$t('Nom'), (a, b) => cmp(title(a.rep), title(b.rep))],
  scan: [$t('Ordre du scan'), (a, b) => (a.rep.added || '').localeCompare(b.rep.added || '')],
  recent: [$t('Ajout récent'), (a, b) => (b.rep.added || '').localeCompare(a.rep.added || '')],
  price: [$t('Prix'), (a, b) => price(b.rep) - price(a.rep)],
  value: [$t('Valeur totale'), (a, b) => b.val - a.val],
  qty: [$t('Nombre d’exemplaires'), (a, b) => b.qty - a.qty],
  cmc: [$t('Coût de mana'), (a, b) => (card(a.rep).cmc ?? 99) - (card(b.rep).cmc ?? 99)],
  set: [$t('Édition et numéro'), (a, b) => cmp(a.rep.setn, b.rep.setn) || cmp(a.rep.num, b.rep.num)],
};
/* The color filter F or B on a copy. */
const inColors = ({ col, colm }) => {
  const ok = colorTest(col, colm);
  return i => ok(card(i), typeOfCard(card(i)) === 'Land');
};
function computeGroups() {
  const list = filtered();
  let g = [...groupBy(list, pref.group === 'name' ? keyOf : i => printingKey(i) + '|' + i.foil)].map(([key, it]) => ({
    key,
    items: it,
    qty: sum(it, i => i.qty),
    rep: it[0],
    val: sum(it, i => i.qty * price(i)),
    hit: it.some(i => nameHits.has(i.id)) ? 0 : 1,
  }));
  if (F.dup) g = g.filter(x => (F.dup === '1' ? x.qty === 1 : F.dup === '2' ? x.qty >= 2 : x.qty > 4));
  const s = SORTS[F.sort][1],
    byName = SORTS.name[1];
  g.sort((a, b) => a.hit - b.hit || s(a, b) || byName(a, b));
  groups = g;
  return list;
}
const where = g => {
  const l = [...new Set(g.items.map(i => i.loc))];
  return l.length > 1 ? $t('{0} emplacements', l.length) : locName(l[0]);
};
const lentTo = i => $t('Prêtée à {0}', i.lent);
/* Under a card: where it is, or who has it. */
const whereNow = g => (g.items.every(i => i.lent) ? [...new Set(g.items.map(lentTo))].join(', ') : where(g));
const picked = g => g.items.every(i => sel.has(i.id));
const fx = i => `<span class="fx${i?.foil === 'etched' ? ' foil etched' : i?.foil === 'foil' ? ' foil' : ''}"></span>`;
const pic = (i, eager) =>
  `<span class="ph" data-c="${bucket(i)}"><b>${esc(title(i))}</b><i>${esc(i.setn)}</i></span>${image(i) ? `<img src="${esc(image(i))}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async">` : ''}${fx(i)}`;
/* Hovering the card shows it large enough to be read: soon on a suggestion, later where cards are only browsed. */
const zoom = (i, late) => (image(i) ? ` data-zoom="${esc(image(i))}"${late ? ' data-late' : ''}` : '');
const hueOf = i => hue(card(i).ci);
function tile(g) {
  const i = g.rep;
  return `<article class="card${picked(g) ? ' on' : ''}" data-g="${esc(g.key)}"><button class="face" data-act="card"${zoom(i, true)} aria-label="${esc(title(i))}">${pic(i)}</button>${hueOf(i)}
  <label class="ck"><input type="checkbox" data-act="pick"${picked(g) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(title(i)))}"></label>
  ${g.qty > 1 ? `<span class="q">×${N(g.qty)}</span>` : ''}<b class="nm">${esc(title(i))}</b><small class="eur">${E(price(i))}${i.foil !== 'normal' ? ` · <span class="shiny">${label(FOILS, i.foil).toLowerCase()}</span>` : ''}</small><small class="at" title="${esc(F.loc && !i.lent ? i.setn : whereNow(g))}">${esc(F.loc && !i.lent ? i.setn : whereNow(g))}</small></article>`;
}
/* A mana symbol: drawn for colors and tapping, written for the rest. */
const pip = k =>
  /^[WUBRGCT]$/.test(k)
    ? `<i class="pip" data-c="${k}" role="img" aria-label="${k === 'T' ? $t('Engagez') : label(COLORS, k)}"><svg aria-hidden="true"><use href="#i-m-${k}"/></svg></i>`
    : `<i class="pip" data-c="${esc(k)}">${esc(k.replace('/P', 'φ').replace('/', ''))}</i>`;
/* Text of a card, with its symbols. */
const symbols = s => esc(s).replace(/\{([^}]{1,5})\}/g, (_, k) => pip(k));
/* How the colors pressed combine, once there is something to combine. */
function colorModes({ col, colm }, act) {
  const n = colorsOf(col).length,
    m = colorMode(col, colm),
    multi = col.includes('M');
  if (!n) return '';
  const l = [
    ...(multi ? [] : [['', n > 1 ? $t('L’une ou l’autre de ces couleurs') : $t('Cette couleur seule')]]),
    ['all', n > 1 ? $t('Toutes ces couleurs à la fois') : $t('Cette couleur, seule ou avec d’autres')],
    ...(n > 1 ? [['only', $t('Exactement ces couleurs')]] : []),
    ['deck', n > 1 ? $t('Jouables dans un deck de ces couleurs') : $t('Jouables dans un deck de cette couleur')],
  ];
  return `<select class="cmode" data-colm="${act}" aria-label="${$t('Comment combiner les couleurs')}">${opt(l, m === 'only' && n < 2 ? '' : m)}</select>`;
}
function pressColor(X, k) {
  X.col = X.col.includes(k) ? X.col.filter(x => x !== k) : [...X.col, k];
  if (!colorsOf(X.col).length) X.colm = '';
}
const manaBar = (act, on) =>
  `<div class="mana" role="group" aria-label="${$t('Couleurs')}">${COLORS.map(([k, n]) => `<button data-act="${act}" data-k="${k}" aria-pressed="${on.includes(k)}" title="${n}" aria-label="${n}"><svg aria-hidden="true"><use href="#i-g-${k}"/></svg></button>`).join('')}</div>`;
/* Top of a page: its title in front of a window tinted by the cards it is about. */
const sharesOf = list => colorShares(list.filter(i => !isToken(i)).map(i => [card(i).ci, i.qty]));
const head = (shares, seed, text, acts = '') =>
  `<section class="head">${band(shares, seed)}<div class="plate">${text}</div>${acts ? `<div class="row">${acts}</div>` : ''}</section>`;
const dots = l => l.map(x => pip(x)).join('');
const pips = s =>
  String(s || '')
    .split(' // ')
    .map(p =>
      (p.match(/\{[^}]+\}/g) || [])
        .map(x => {
          return pip(x.slice(1, -1));
        })
        .join(''),
    )
    .join(' // ');
function rowT(g) {
  const i = g.rep,
    c = card(i);
  return `<tr class="${picked(g) ? 'on' : ''}" data-g="${esc(g.key)}" data-img="${esc(image(i))}"><td class="cc"><input type="checkbox" data-act="pick"${picked(g) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(title(i)))}"></td><td class="nr">${N(g.qty)}</td>
  <td><button class="lnk" data-act="card">${esc(title(i))}</button>${title(i) !== i.name ? `<small>${esc(i.name)}</small>` : ''}</td><td>${pips(c.mc)}</td><td>${esc(tr(i)?.t || c.t || '')}</td><td>${esc(i.setn)} <small>${esc(i.num)}${i.foil !== 'normal' ? ', ' + label(FOILS, i.foil).toLowerCase() : ''}</small></td><td>${esc(where(g))}</td><td class="nr">${E(price(i))}</td></tr>`;
}
const STEP = 120;
let io,
  feed = null,
  units = []; // feed: long list rendered while scrolling; units: what can be selected
function more() {
  const box = $('#list');
  if (!box || !feed) return;
  const part = feed.list.slice(shown, shown + STEP);
  shown += part.length;
  box.insertAdjacentHTML('beforeend', part.map(feed.tpl).join(''));
}
function startFeed(n) {
  shown = 0;
  do more();
  while (shown < Math.min(n, feed.list.length));
  io?.disconnect();
  io = new IntersectionObserver(
    e => {
      if (e[0].isIntersecting && feed && shown < feed.list.length) {
        more();
        io.unobserve(e[0].target);
        io.observe(e[0].target);
      }
    },
    { rootMargin: '900px' },
  );
  if ($('#end')) io.observe($('#end'));
}
const nFilters = () => ['last', 'type', 'rar', 'set', 'foil', 'dup', 'av'].filter(k => F[k]).length + F.col.length;
const FOIL_F = [
    ['', $t('Foil ou non')],
    ['foil', $t('Foil seulement')],
    ['normal', $t('Sans foil')],
  ],
  DUP_F = [
    ['', $t('Tous')],
    ['1', $t('Un seul exemplaire')],
    ['2', $t('Au moins 2')],
    ['5', $t('Plus de 4')],
  ],
  AV_F = [
    ['', $t('Toutes')],
    ['free', $t('Libres')],
    ['twice', $t('En double et libres, à échanger')],
    ['used', $t('Prises par un deck monté')],
    ['lent', $t('Prêtées')],
  ];
/* What narrows the list right now: each reason can be removed on its own. */
function activeFilters(sets) {
  const l = [
    ...(F.last ? [['last', '', $t('Dernier import')]] : []),
    ...F.col.map(k => ['col', k, label(COLORS, k)]),
    ...[
      ['type', TYPES],
      ['rar', RAR],
      ['set', sets],
      ['foil', FOIL_F],
      ['dup', DUP_F],
      ['av', AV_F],
    ]
      .filter(([k]) => F[k])
      .map(([k, L]) => [k, '', label(L, F[k])]),
  ];
  return l.length || F.q.trim()
    ? `<div class="active" role="status"><b>${pl(
        sum(groups, g => g.qty),
        'carte',
      )}${groups.some(g => g.val) ? ` · ${E(sum(groups, g => g.val))}` : ''}</b>${colorModes(F, 'F')}${l.map(([k, v, t]) => `<button data-act="unfilter" data-k="${k}" data-v="${esc(v)}" aria-label="${$t('Retirer le filtre {0}', esc(t))}">${esc(t)}${ico('close')}</button>`).join('')}${l.length > (F.q.trim() ? 0 : 1) ? `<button class="ghost" data-act="clear-all">${$t('Tout effacer')}</button>` : ''}</div>`
    : '';
}
function noCards() {
  const q = F.q.trim(),
    l = S.locations.get(F.loc),
    plain = q && !compile(q).advanced;
  if (l && !q && !nFilters())
    return blank(
      'box',
      $t('Rien ici pour l’instant'),
      $t(
        'Ajoute une carte dans cet emplacement, ou déplaces-y des cartes que tu possèdes déjà : « Sélectionner », puis « Déplacer ».',
      ),
      `<button class="hot" data-act="add-card">${$t('Ajouter une carte')}</button><a class="btn" href="#cards">${$t('Voir toutes les cartes')}</a>`,
    );
  return blank(
    'search',
    q
      ? `${$t('Rien pour « {0} »', esc(q))}${l ? ` ${$t('dans {0}', esc(l.name))}` : ''}`
      : $t('Aucune carte avec ces filtres'),
    nFilters()
      ? $t('Les filtres actifs cachent peut-être ce que tu cherches.')
      : l
        ? $t('Elle est peut-être rangée ailleurs.')
        : plain
          ? $t('Tu ne la possèdes sans doute pas. Le nom français et le nom anglais fonctionnent tous les deux.')
          : $t('Vérifie la syntaxe, ou retire un critère.'),
    `${nFilters() ? `<button class="hot" data-act="clear">${$t('Effacer les filtres')}</button>` : ''}${l ? `<button data-act="everywhere">${$t('Chercher partout')}</button>` : ''}${plain ? `<button data-act="add-card" data-q="${esc(q)}">${$t('La chercher sur Scryfall')}</button>` : ''}`,
  );
}
function pageCards(soft) {
  if (!S.items.size) return empty();
  const keepN = soft ? Math.max(shown, STEP) : STEP;
  const list = computeGroups(),
    l = S.locations.get(F.loc),
    all = l ? items().filter(i => i.loc === l.id) : items();
  const sets = [...new Map(items().map(i => [i.setc, i.setn]))].sort((a, b) => cmp(a[1], b[1])),
    inPanel = nFilters() - F.col.length - (F.last ? 1 : 0), // Filters set in the panel
    open = !!pref.filt,
    field = (text, html) => `<label>${text}${html}</label>`;
  const act = document.activeElement?.id === 'q' ? [$('#q').selectionStart, $('#q').selectionEnd] : null;
  $('#main').innerHTML = `
  ${head(
    sharesOf(all),
    l?.id ?? 'cards',
    `${l ? `<a class="back" href="#locations">${ico('back')}${$t('Emplacements')}</a>` : ''}<h1>${l ? esc(l.name) : $t('Ma collection')}</h1>
    <p>${pl(
      sum(all, i => i.qty),
      'carte',
    )} · <b class="eur">${E(sum(all, i => i.qty * price(i)))}</b>${l?.note ? ` · <span class="note">${esc(l.note)}</span>` : ''}</p>`,
    l &&
      `<button data-act="deck-from" data-id="${esc(l.id)}">${ico('deck')}${$t('En faire un deck')}</button><button data-act="edit-loc" data-id="${esc(l.id)}">${ico('edit')}${$t('Modifier')}</button>`,
  )}
  <section class="bar"><div class="tools">
    ${findBox('q', F.q, l ? $t('Chercher dans {0}', l.name) : $t('Nom, type, texte…'), $t('Rechercher une carte'))}
    ${manaBar('color', F.col)}
    <button data-act="filters" aria-expanded="${open}" aria-controls="filters" class="more" title="${$t('Filtres')}">${ico('filter')}<span>${$t('Filtres')}</span>${inPanel ? `<b class="badge">${inPanel}</b>` : ''}</button>
    <select id="f-sort" data-f="sort" aria-label="${$t('Trier par')}">${opt(
      Object.entries(SORTS).map(([k, x]) => [k, x[0]]),
      F.sort,
    )}</select>
    ${seg(
      'view',
      [
        ['grid', $t('Images'), 'grid'],
        ['table', $t('Tableau'), 'table'],
      ],
      pref.view,
      $t('Affichage'),
    )}
    <button data-act="selmode" aria-pressed="${selMode}" title="${$t('Sélectionner des cartes pour les déplacer, les modifier ou les exporter')}">${ico('select')}<span>${$t('Sélectionner')}</span></button></div>
    <div class="panel" id="filters"${open ? '' : ' hidden'}>
      ${field($t('Emplacement'), `<select id="f-loc" data-f="loc">${locOpts(F.loc, [['', $t('Tous')]])}</select>`)}
      ${field($t('Type'), `<select id="f-type" data-f="type">${opt([['', $t('Tous')], ...TYPES], F.type)}</select>`)}
      ${field($t('Rareté'), `<select id="f-rar" data-f="rar">${opt([['', $t('Toutes')], ...RAR], F.rar)}</select>`)}
      ${field($t('Édition'), `<select id="f-set" data-f="set">${opt([['', $t('Toutes')], ...sets], F.set)}</select>`)}
      ${field($t('Finition'), `<select id="f-foil" data-f="foil">${opt(FOIL_F, F.foil)}</select>`)}
      ${field($t('Exemplaires'), `<select id="f-dup" data-f="dup">${opt(DUP_F, F.dup)}</select>`)}
      ${field($t('Disponibilité'), `<select id="f-av" data-f="av">${opt(AV_F, F.av)}</select>`)}
      ${field(
        $t('Regrouper'),
        `<select id="p-group" data-p="group">${opt(
          [
            ['print', $t('Par édition')],
            ['name', $t('Par nom')],
          ],
          pref.group,
        )}</select>`,
      )}
    </div>${searchNotes(compile(F.q))}${activeFilters(sets)}</section>
  ${!list.length || !groups.length ? noCards() : pref.view === 'grid' ? `<div class="grid${selMode || sel.size ? ' picking' : ''}" id="list"></div>` : `<div class="scroll"><table><thead><tr><th></th><th class="nr">${$t('Qté')}</th><th>${$t('Carte')}</th><th>${$t('Coût')}</th><th>${$t('Type')}</th><th>${$t('Édition')}</th><th>${$t('Emplacement')}</th><th class="nr">${$t('Prix')}</th></tr></thead><tbody id="list"></tbody></table></div>`}
  <div id="end"></div>`;
  feed = { list: groups, tpl: pref.view === 'grid' ? tile : rowT };
  units = groups.map(g => ({ key: g.key, ids: g.items.map(i => i.id), q: g.qty }));
  startFeed(keepN);
  if (act) {
    $('#q').focus();
    $('#q').setSelectionRange(...act);
  }
}
/* First visit: the shortest way to a full collection comes first. */
function empty() {
  $('#main').innerHTML =
    `<section class="empty"><div class="fan">${rose(colorShares([]))}</div><div><h1>${$t('Commençons par tes cartes')}</h1>
  <p>${$t('Tu les as déjà scannées avec ManaBox, ou listées sur Moxfield ? Exporte-les au format CSV et importe le fichier : les images, les prix et les emplacements se remplissent tout seuls.')}</p>
  <div class="row"><button class="hot" data-act="import">${ico('import')}${$t('Importer un fichier CSV')}</button><button data-act="add-card">${ico('plus')}${$t('Ajouter une carte')}</button></div>
  <p class="sub">${$t('Tu as déjà utilisé Rosace ou Collection Magic ?')} <button class="lnk" data-act="restore">${$t('Restaurer une sauvegarde')}</button></p></div></section>`;
}

/* ---------- Bulk actions ---------- */
function drawBulk() {
  const b = $('#bulk'),
    dk = page === 'deck' && deckTab === 'deck',
    on = (selMode || sel.size) && (page === 'cards' || dk);
  b.hidden = !on;
  document.body.classList.toggle('bulk', !!on);
  $('#main').classList.toggle('picking', !!on);
  if (!on) return;
  if (dk) {
    const cs = deckChosen(),
      n = sum(cs, c => c.q);
    b.innerHTML = `<b>${n ? `${pl(n, 'carte')} ${n > 1 ? $t('sélectionnées') : $t('sélectionnée')}` : $t('Touche des cartes pour les sélectionner')}</b><button data-act="sel-all">${$t('Tout prendre ({0})', N(sum(units, u => u.q)))}</button>${n ? `<button data-act="dk-move">${$t('Déplacer')}</button><button data-act="dk-zone">${$t('Changer de zone')}</button><button data-act="dk-copy">${$t('Copier la liste')}</button><button class="danger" data-act="dk-off">${$t('Retirer du deck')}</button>` : ''}<button data-act="sel-none">${$t('Terminer')}</button>`;
    return;
  }
  const l = [...sel].map(id => S.items.get(id)).filter(Boolean);
  b.innerHTML = `<b>${
    l.length
      ? pl(
          sum(l, i => i.qty),
          'carte',
        ) +
        ' ' +
        (sum(l, i => i.qty) > 1 ? $t('sélectionnées') : $t('sélectionnée'))
      : $t('Touche des cartes pour les sélectionner')
  }</b>
  <button data-act="sel-all">${$t('Tout prendre ({0})', N(sum(units, u => u.q)))}</button>${l.length ? `<button data-act="b-move">${$t('Déplacer')}</button><button data-act="b-deck">${$t('Ajouter à un deck')}</button><button data-act="b-lend">${$t('Prêter')}</button><button data-act="b-edit">${$t('Modifier')}</button><button data-act="b-copy">${$t('Copier la liste')}</button><button data-act="b-csv">${$t('Exporter')}</button><button class="danger" data-act="b-del">${$t('Supprimer')}</button>` : ''}<button data-act="sel-none">${$t('Terminer')}</button>`;
}
const chosen = () => [...sel].map(id => S.items.get(id)).filter(Boolean);
async function askLoc(title, body, ok, notHere) {
  const box = notHere && S.decks.get(deckId)?.loc,
    places = locs().filter(x => x.id !== box);
  const r = await ask(
    title,
    `<label>${$t('Emplacement')}<select name="loc">${opt([['+', $t('Nouvel emplacement…')], ...places.map(x => [x.id, x.name])], (places.find(x => x.id === pref.aloc) ?? places[0])?.id ?? '+')}</select></label><label class="newloc">${$t('Nom du nouvel emplacement')}<input name="newName" maxlength="80"></label>${body}`,
    ok,
  );
  if (!r) return null;
  if (r.loc !== '+') return r;
  if (!r.newName.trim()) {
    toast($t('Il faut un nom pour le nouvel emplacement'));
    return null;
  }
  const l = newLoc(r.newName.trim());
  return { ...r, loc: l.id, add: l };
}
async function bulkMove(list) {
  const r = await askLoc(
    $t(
      'Déplacer {0}',
      pl(
        sum(list, i => i.qty),
        'carte',
      ),
    ),
    RULE,
    $t('Déplacer'),
  );
  if (!r) return;
  const m = merger();
  let n = 0;
  for (const [i, q] of byRule(current(list), r)) n += m.move(i.id, q, storeAt(i, r.loc, boxes()));
  if (!n) return toast($t('Rien à déplacer'));
  sel.clear();
  apply(
    { ...(r.add && { locations: { put: [r.add] } }), ...m.patch },
    $t('{0} vers {1}', pl(n, 'carte'), r.add?.name ?? locName(r.loc)),
  );
}
/* Lent cards keep their location: that is where they go back. */
async function lend(list) {
  const mine = list.filter(i => !i.lent),
    total = sum(mine, i => i.qty),
    known = [...new Set(items().map(i => i.lent).filter(Boolean))].sort(cmp); // prettier-ignore
  if (!total) return toast($t('Ces cartes sont déjà prêtées'));
  const r = await ask(
    $t('Prêter {0}', pl(total, 'carte')),
    `<label>${$t('À qui ?')}<input name="who" required maxlength="60" list="who" autocomplete="off"></label><datalist id="who">${known.map(n => `<option value="${esc(n)}">`).join('')}</datalist>${total > 1 ? RULE : ''}<p class="sub">${$t('Elles restent dans ta collection, mais tes decks ne comptent plus dessus. Tu les retrouves dans « Emplacements ».')}</p>`,
    $t('Prêter'),
  );
  const who = r?.who.trim();
  if (!who) return;
  const m = merger(),
    lentat = new Date().toISOString();
  let n = 0;
  for (const [i, q] of byRule(current(mine), { rule: 'all', ...r })) n += m.move(i.id, q, { lent: who, lentat });
  if (!n) return toast($t('Rien à prêter'));
  sel.clear();
  apply(m.patch, $t('{0} chez {1}', pl(n, 'carte'), who));
}
/* One of the rows of a card, asked only when there are several. */
async function whichCopy(title, rows, ok, body = '') {
  const l = rows.map(i => [
    i.id,
    `${i.qty} × ${i.setn} ${i.num}${i.foil === 'normal' ? '' : ' foil'}, ${i.lent ? lentTo(i) : locName(i.loc)}`,
  ]);
  const r =
    l.length > 1 &&
    (await ask(title, `${body}<label>${$t('Exemplaire')}<select name="id">${opt(l, '')}</select></label>`, ok));
  return S.items.get(l.length > 1 ? r?.id : l[0]?.[0]);
}
function giveBack(list) {
  const m = merger(),
    n = sum(current(list), i => m.move(i.id, i.qty, { lent: null, lentat: null }));
  apply(m.patch, $t('{0} de retour', pl(n, 'carte')));
}
async function bulkDel(list) {
  const r = await ask(
    $t(
      'Supprimer {0} ?',
      pl(
        sum(list, i => i.qty),
        'carte',
      ),
    ),
    `<p>${$t('Les cartes sont retirées de la collection. Tu peux annuler juste après.')}</p>${RULE}`,
    $t('Supprimer'),
    true,
  );
  if (!r) return;
  const m = merger();
  let n = 0;
  for (const [i, q] of byRule(current(list), r)) n += m.take(i.id, q);
  if (!n) return toast($t('Rien à supprimer'));
  sel.clear();
  apply(m.patch, `${pl(n, 'carte')} ${n > 1 ? $t('supprimées') : $t('supprimée')}`);
}
async function bulkEdit(list) {
  const k = [['', $t('Ne pas changer')]];
  const r = await ask(
    $t(
      'Modifier {0}',
      pl(
        sum(list, i => i.qty),
        'carte',
      ),
    ),
    `<label>${$t('État')}<select name="cond">${opt([...k, ...CONDS], '')}</select></label><label>${$t('Langue')}<select name="lang">${opt([...k, ...LANGS], '')}</select></label><label>${$t('Finition')}<select name="foil">${opt([...k, ...FOILS], '')}</select></label>`,
    $t('Modifier'),
  );
  if (!r) return;
  const f = Object.fromEntries(Object.entries(r).filter(x => x[1]));
  if (!Object.keys(f).length) return;
  const m = merger(),
    n = sum(current(list), i => i.qty);
  for (const i of current(list)) m.move(i.id, i.qty, f);
  sel.clear();
  apply(m.patch, `${pl(n, 'carte')} ${n > 1 ? $t('modifiées') : $t('modifiée')}`);
  if (f.lang) sync();
}
async function addToDeck(list) {
  const r = await ask(
    $t('Ajouter à un deck'),
    `<label>${$t('Deck')}<select name="d">${opt([...[...S.decks.values()].map(d => [d.id, d.name]), ['+', $t('Nouveau deck…')]], '')}</select></label><label class="newloc" data-for="d">${$t('Nom du nouveau deck')}<input name="newName" maxlength="80"></label><label>${$t('Exemplaires')}<select name="q">${opt(
      [
        ['1', $t('Un de chaque')],
        ['all', $t('Tous les exemplaires sélectionnés')],
      ],
      '1',
    )}</select></label>`,
    $t('Ajouter'),
  );
  if (!r) return;
  let d = S.decks.get(r.d);
  if (!d) {
    if (!r.newName.trim()) return toast($t('Il faut un nom pour le nouveau deck'));
    d = mkDeck(r.newName.trim());
  }
  const more = [
      ...groupBy(
        current(list).filter(i => !isToken(i)),
        keyOf,
      ),
    ].map(([k, g]) => ({ k, n: g[0].name, q: r.q === 'all' ? sum(g, i => i.qty) : 1, z: 'main' })),
    n = sum(more, c => c.q);
  if (!n) return toast($t('Les jetons ne vont pas dans un deck'));
  sel.clear();
  apply(
    { decks: { put: [{ ...d, cards: addEntries(d.cards, more) }] } },
    `${pl(n, 'carte')} ${n > 1 ? $t('ajoutées') : $t('ajoutée')} ${$t('à {0}', d.name)}`,
  );
}

/* ---------- Card details ---------- */
let face = 0;
/* Within a deck, the details of a card come with what can be done with it in this deck. */
let dlgCard = null;
function deckActions() {
  const d = page === 'deck' && dlgCard && S.decks.get(deckId);
  if (!d) return '';
  const { k, c } = dlgCard,
    rules = rulesK(k) ?? c,
    n = z => d.cards.find(x => x.k === k && x.z === z)?.q || 0,
    bad = cardProblems(rules, d.format, label(FORMATS, d.format), deckColors(d)),
    zones = ZONES.filter(
      ([z]) => n(z) || z !== 'cmd' || (d.format === 'commander' && rules?.t && canBeCommander(rules)),
    ),
    into = {
      cmd: $t('En faire le commandant'),
      main: $t('Ajouter au deck'),
      side: $t('Ajouter à la réserve'),
      maybe: $t('Garder dans les envisagées'),
    };
  return `<div class="dacts"><b>${$t('Dans le deck {0}', esc(d.name))}</b>${bad.length ? `<p class="bad">${esc(bad.join(', '))}</p>` : ''}${zones
    .filter(([z]) => n(z))
    .map(
      ([z, l]) =>
        `<div class="row"><div class="stp"><button data-act="z-dec" data-z="${z}" aria-label="${$t('Un de moins, {0}', esc(l))}">−</button><b>${n(z)}</b><button data-act="z-inc" data-z="${z}" aria-label="${$t('Un de plus, {0}', esc(l))}">+</button></div><span>${esc(l)}</span></div>`,
    )
    .join('')}<div class="row">${zones
    .filter(([z]) => !n(z))
    .sort((a, b) => (b[0] === 'main') - (a[0] === 'main'))
    .map(([z]) => `<button data-act="z-inc" data-z="${z}"${z === 'main' ? ' class="hot"' : ''}>${into[z]}</button>`)
    .join('')}</div></div>`;
}
/* Cards of the page behind, to go from one to the next without closing the details. */
let dlgGroup = null;
const browse = step => {
  const n = page === 'cards' && dlgGroup && !trail.length ? groups.findIndex(g => g.key === dlgGroup) : -1;
  return n < 0 ? null : groups[n + step];
};
const browseBtns = () =>
  browse(0)
    ? `<div class="browse"><button data-act="browse" data-n="-1" aria-label="${$t('Carte précédente')}" title="${$t('Carte précédente (←)')}"${browse(-1) ? '' : ' disabled'}>${ico('prev')}</button><button data-act="browse" data-n="1" aria-label="${$t('Carte suivante')}" title="${$t('Carte suivante (→)')}"${browse(1) ? '' : ' disabled'}>${ico('next')}</button></div>`
    : '';
const scryLink = c =>
  /^https:\/\/scryfall\.com\//.test(c?.url || '')
    ? `<a class="btn ghost" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${ico('link')}${$t('Voir sur Scryfall')}</a>`
    : '';
/* Second half of the details: one question at a time. */
const cardTabs = () => [...(hasNear() ? [['near', $t('À jouer avec')]] : []), ['prints', $t('Impressions')]];
const cardTab = () => cardTabs().find(t => t[0] === pref.ctab)?.[0] ?? cardTabs()[0][0];
const moreBox = () =>
  dlgCard
    ? `<div class="tabs" role="tablist" id="ctabs">${cardTabs()
        .map(
          ([k, l]) =>
            `<button role="tab" data-act="ctab" data-k="${k}" aria-selected="${cardTab() === k}">${l}</button>`,
        )
        .join('')}</div>${cardTab() === 'near' ? nearBox() : printBox()}`
    : '';
const flipBtn = c => (c.imb ? `<button data-act="flip">${ico('flip')}${$t('Retourner')}</button>` : '');
const wishOf = k => [...S.wishes.values()].find(w => w.k === k);
/* The card on the shopping list, whatever the decks need. */
function wishBox() {
  if (!dlgCard) return '';
  const w = wishOf(dlgCard.k),
    lendable = ownedK(dlgCard.k).some(i => !i.lent) ? `<button data-act="lend">${$t('Prêter…')}</button>` : '';
  return w
    ? `<div class="row wish"><div class="stp"><button data-act="w-dec" aria-label="${$t('Un de moins')}">−</button><b>${N(w.q)}</b><button data-act="w-inc" aria-label="${$t('Un de plus')}">+</button></div><span>${$t('dans tes achats')}</span>${lendable}</div>`
    : `<div class="row wish"><button data-act="w-inc">${ico('cart')}${$t('Ajouter à mes achats')}</button>${lendable}</div>`;
}
/* Another copy, or one less, on the shopping list. */
function wish({ k, n, c }, by) {
  const w = wishOf(k),
    q = (w?.q ?? 0) + by;
  if (c?.id && !cards.has(c.id)) saveCards([c]).catch(() => {});
  apply(
    q > 0
      ? {
          wishes: {
            put: [
              w
                ? { ...w, q }
                : { id: uid(), k, n, q, price: infoK(k)?.eur ?? c?.eur ?? null, added: new Date().toISOString() },
            ],
          },
        }
      : { wishes: { del: [w.id] } },
    q > 0 ? (w ? '' : $t('{0} ajoutée à tes achats', n)) : $t('{0} retirée de tes achats', n),
  );
}
/* Cards that just came in leave the shopping list. */
const crossOut = got => {
  const wishes = granted([...S.wishes.values()], got);
  return wishes && { wishes };
};
const openCopies = new Set(); // Copies whose language, finish and condition are being edited
function copyRow(i, on) {
  const about = [
    i.foil !== 'normal' && label(FOILS, i.foil),
    i.lang && label(LANGS, i.lang),
    i.cond && label(CONDS, i.cond),
  ].filter(Boolean);
  const uses = usesOf(i),
    free = freeOf(i),
    state = i.lent
      ? `<b>${esc(lentTo(i))}</b> ${i.lentat ? $t('depuis le {0}', D(i.lentat)) : ''} <button data-act="lent-back">${$t('Rendue')}</button>`
      : uses.length
        ? `${uses.map(u => $t('{0} pour le deck {1}', N(u.q), `<a href="#deck-${esc(u.deck.id)}" data-act="close">${esc(u.deck.name)}</a>`)).join(', ')}${free ? ` · ${pl(free, 'libre')}` : ''}`
        : '';
  return `<div class="copy${on ? ' on' : ''}" data-i="${esc(i.id)}">
      <div class="stp"><button data-act="dec" aria-label="${$t('Retirer un exemplaire')}">−</button><b>${N(i.qty)}</b><button data-act="inc" aria-label="${$t('Ajouter un exemplaire')}">+</button></div>
      <select data-e="loc" aria-label="${$t('Emplacement')}">${locOpts(i.loc)}</select>${state ? `<p class="use${i.lent ? ' away' : ''}">${state}</p>` : ''}
      <details data-copy${openCopies.has(i.id) ? ' open' : ''}><summary><span class="ed">${esc(i.setn)} <small>${$t('n° {0}', esc(i.num))}</small><small>${esc(about.join(' · '))}</small></span></summary>
      <div class="row"><select data-e="lang" aria-label="${$t('Langue')}">${opt(LANGS, i.lang)}</select><select data-e="foil" aria-label="${$t('Finition')}">${opt(FOILS, i.foil)}</select><select data-e="cond" aria-label="${$t('État')}">${opt(CONDS, i.cond)}</select>${i.qty > 1 ? `<button data-act="part">${$t('Déplacer une partie…')}</button>` : ''}<button class="danger" data-act="rm">${ico('trash')}${$t('Retirer de la collection')}</button></div></details></div>`;
}
function cardDlg(first, group) {
  face = 0;
  dlgCard = isToken(first) ? null : { k: keyOf(first), n: first.name, c: card(first), id: first.id };
  dlgGroup = group;
  const k = keyOf(first),
    focus = first.id;
  let last = first;
  resetPrints();
  liveDlg(() => {
    const all = items().filter(i => keyOf(i) === k),
      mine = S.items.get(focus) ?? all.find(i => i.sid === last.sid) ?? all[0];
    if (!mine) return null;
    last = mine;
    const cur = shownPrint() ?? mine,
      picked = P.pick && cur.id ? printingKey(cur) : null,
      n = sum(all, i => i.qty);
    const c = card(cur),
      t = tr(cur),
      src = face ? (pref.img === 'card' && t?.imb) || c.imb : image(cur),
      now = c.eur != null || c.eurf != null ? price(cur) : cur.price;
    const used = [...S.decks.values()].filter(d => d.cards.some(x => x.k === k));
    return `${backBtn()}${browseBtns()}<div class="sheet"><div class="big"><div class="face">${face ? '' : pic(cur, true)}${face && src ? `<img src="${esc(src)}" alt="">${fx(cur)}` : ''}</div><div class="row">${flipBtn(c)}${scryLink(c)}</div></div>
    <div class="about"><header><h2>${esc(title(cur))}</h2><span class="mc">${pips(c.mc)}</span></header>${title(cur) !== cur.name ? `<p class="sub">${esc(cur.name)}</p>` : ''}
    <p class="kind">${esc(t?.t || c.t || $t('Infos Scryfall pas encore chargées'))}${c.pt ? ` <b>${esc(c.pt)}</b>` : ''}</p>
    ${t?.x || c.x ? `<p class="txt">${symbols(t?.x || c.x)}</p>` : ''}
    <p class="facts">${now != null ? `<b>${E(now)}</b>` : ''}<span>${$t('{0}, n° {1}', esc(cur.setn), esc(cur.num))} · ${esc(label(RAR, cur.rarity).toLowerCase())}${!cur.id ? `${$t('. Tu n’as pas cette impression.')} <button class="lnk" data-act="is-print">${$t('Si, c’est la mienne')}</button>` : cur.price != null && now != null && Math.abs(cur.price - now) >= 0.01 ? ` ${$t('· {0} à l’ajout', E(cur.price))}` : ''}</span></p>
    ${deckActions()}
    <section class="copies"><h3>${n > 1 ? $t('Tes {0} exemplaires', N(n)) : $t('Ton exemplaire')}</h3>${all
      .sort((a, b) => (printingKey(b) === picked) - (printingKey(a) === picked) || cmp(locName(a.loc), locName(b.loc)))
      .map(i => copyRow(i, printingKey(i) === picked))
      .join(
        '',
      )}${used.length ? `<p class="sub">${$t('Dans {0} {1}', used.length > 1 ? $t('les decks') : $t('le deck'), used.map(d => `<a href="#deck-${esc(d.id)}" data-act="close">${esc(d.name)}</a>`).join(', '))}</p>` : ''}${wishBox()}</section>
    ${legalBox()}</div></div>${moreBox()}`;
  }, 'wide card-dlg');
  loadNear();
  freshen();
}

function infoDlg(first) {
  face = 0;
  dlgCard = { k: frontKey(first.n), n: first.n, c: first };
  dlgGroup = null;
  resetPrints();
  liveDlg(() => {
    const own = shownPrint(),
      i = own ? card(own) : first,
      src = face ? i.imb : i.img;
    return `${backBtn()}<div class="sheet"><div class="big"><div class="face">${src ? `<img src="${esc(src)}" alt="">` : ''}</div><div class="row">${flipBtn(i)}${scryLink(i)}</div></div>
    <div class="about"><header><h2>${esc(i.tr?.[LANG]?.n || i.n)}</h2><span class="mc">${pips(i.mc)}</span></header>
    <p class="kind">${esc(i.t)}${i.pt ? ` <b>${esc(i.pt)}</b>` : ''}</p>${i.x ? `<p class="txt">${symbols(i.x)}</p>` : ''}
    <p class="facts">${i.eur != null ? `<b>${E(i.eur)}</b>` : ''}<span>${i.sn ? `${esc(i.sn)}, n° ${esc(i.num)}` : ''}</span></p>
    ${deckActions()}
    <section class="copies"><h3>${$t('Tu ne la possèdes pas')}</h3><button data-act="add-card" data-q="${esc(i.n.split(' // ')[0])}">${ico('plus')}${$t('L’ajouter à ma collection')}</button>${wishBox()}</section>
    ${legalBox()}</div></div>${moreBox()}`;
  }, 'wide card-dlg');
  loadNear();
  freshen();
}

/* ---------- Printings of a card ---------- */
/* Holds the place of cards on their way: the page does not jump when they arrive. */
const BONES = text =>
  `<p class="sub" role="status">${text}</p><div class="ncs" aria-hidden="true">${'<i class="bone face"></i>'.repeat(6)}</div>`;
const PRINT_KINDS = [
  ['', $t('Toutes les éditions')],
  ['art', $t('Une par illustration')],
  ['full', $t('Pleine illustration')],
  ['borderless', $t('Sans bordure')],
];
const PRINTS = 24; // Shown at once
const printings = new Map(); // card and kind → { list, page, total, busy, failed }
/* all: also those that are not owned; pick: the printing shown, { id: copy } or { c: details }. */
let P = { all: false, kind: '', n: PRINTS, pick: null };
const resetPrints = () => (P = { all: false, kind: '', n: PRINTS, pick: null });
const shownPrint = () => S.items.get(P.pick?.id) ?? (P.pick?.c ? asItem(P.pick.c) : null);
const printsOf = () => printings.get(dlgCard.k + '|' + P.kind);
/* Loads the next page of printings, the most recent first. */
async function loadPrints() {
  const { k, n, c } = dlgCard,
    key = k + '|' + P.kind,
    x = printings.get(key) ?? { list: [], page: 0, total: Infinity };
  if (x.busy || x.page * 175 >= x.total) return;
  printings.set(key, x);
  x.busy = true;
  x.failed = false;
  paintPrints();
  const more = { full: ' is:full', borderless: ' border:borderless' }[P.kind] ?? '',
    name = (c?.n || n).split(' // ')[0].replace(/["\\]/g, '');
  try {
    const r = await searchScryfall(
      `!"${name}" game:paper${more}`,
      P.kind === 'art' ? 'art' : 'prints',
      'released',
      `&page=${x.page + 1}`,
    );
    x.page++;
    x.total = r.total;
    // The name of a second face is found too, but it is another card.
    for (const c of r.list.filter(c => frontKey(c.n) === k)) {
      if (!cards.has(c.id)) seen.set(c.id, c);
      x.list.push(c);
    }
  } catch {
    x.failed = true;
  }
  x.busy = false;
  paintPrints();
}
function paintPrints() {
  const el = $('#prints');
  if (el && dlgCard) el.innerHTML = printHtml();
}
const printBox = () => (dlgCard ? `<section id="prints">${printHtml()}</section>` : '');
function printHtml() {
  const own = [...groupBy(ownedK(dlgCard.k), printingKey).values()].sort(
      (a, b) => cmp(card(b[0]).rel ?? '', card(a[0]).rel ?? '') || cmp(a[0].num, b[0].num),
    ),
    byPrint = new Map(own.map(l => [printingKey(l[0]), l])),
    byArt = groupBy(
      own.flat().filter(i => card(i).il),
      i => card(i).il,
    ),
    x = P.all && printsOf(),
    shown = shownPrint(),
    on = shown && printingKey(shown);
  const list = P.all
    ? (x?.list ?? []).map(c => {
        const key = printingKey({ setc: c.set, num: c.num });
        return { c, items: byPrint.get(key) ?? (P.kind === 'art' ? byArt.get(c.il) : null) ?? [] };
      })
    : own.map(items => ({ items }));
  const tile = ({ c, items }) => {
    const i = items[0] ?? asItem(c),
      kinds = [...new Set(items.map(i => i.foil))].filter(f => f !== 'normal').map(f => label(FOILS, f).toLowerCase());
    return `<button class="nc" data-act="print" ${items.length ? `data-id="${esc(i.id)}"` : `data-sid="${esc(c.id)}"`} aria-pressed="${printingKey(i) === on}"${zoom(i)}><span class="face">${pic(i)}</span><b>${esc(i.setn)}</b><small>${$t('n° {0}', esc(i.num))}${kinds.length ? ', ' + kinds.join(', ') : ''}</small><small>${items.length ? `×${N(sum(items, i => i.qty))}, ${esc(where({ items }))}` : c.eur != null ? E(c.eur) : $t('Pas possédée')}</small></button>`;
  };
  const left = list.length > P.n || (P.all && x && !x.busy && !x.failed && x.page * 175 < x.total);
  return `<div class="row"><div class="seg" role="group" aria-label="${$t('Impressions à montrer')}"><button data-act="prints" aria-pressed="${!P.all}">${$t('Les miennes ({0})', N(own.length))}</button><button data-act="prints" data-all aria-pressed="${P.all}">${$t('Toutes')}</button></div>${P.all ? `<select data-print-kind aria-label="${$t('Genre d’impressions')}">${opt(PRINT_KINDS, P.kind)}</select>` : ''}</div>
  ${
    list.length
      ? `<div class="ncs">${list.slice(0, P.n).map(tile).join('')}</div>`
      : x?.busy || x?.failed
        ? ''
        : `<p class="sub">${P.all ? $t('Aucune impression de ce genre.') : $t('Tu n’en possèdes aucune.')}</p>`
  }
  ${x?.busy ? BONES($t('Recherche des impressions…')) : ''}${x?.failed ? `<p>${$t('Scryfall est injoignable pour le moment.')} <button data-act="prints-more">${$t('Réessayer')}</button></p>` : ''}
  ${left ? `<p><button data-act="prints-more">${$t('Voir plus')}</button></p>` : ''}`;
}

/* ---------- Legality of a card ---------- */
const LEGAL = {
  legal: ['✓', $t('Légale')],
  limited: ['!', $t('Limitée')],
  banned: ['✕', $t('Bannie')],
  no: ['–', $t('Non légale')],
};
const legalBox = () => (dlgCard ? `<section id="legal">${legalHtml()}</section>` : '');
function legalHtml() {
  const c = rulesK(dlgCard.k) ?? dlgCard.c;
  if (!c?.leg)
    return `<h3>${$t('Où la jouer')}</h3><p class="sub">${$t('Légalité pas encore connue : les infos Scryfall de cette carte ne sont pas chargées.')}</p>`;
  const all = [...FORMATS.filter(f => f[0] !== 'casual'), ...MORE_FORMATS].map(([f, name]) => [
      f,
      name,
      legality(c, f),
    ]),
    // Restricted means one copy, but in Duel Commander it is about leading the deck.
    text = (f, s) =>
      s !== 'limited' ? LEGAL[s][1] : f === 'duel' ? $t('Pas comme commandant') : $t('Un seul exemplaire'),
    cell = ([f, name, s]) =>
      `<li class="${s === 'legal' ? 'ok' : s}" title="${esc(name)}${$t(' : ')}${text(f, s).toLowerCase()}"><i aria-hidden="true">${LEGAL[s][0]}</i>${esc(name)}<small${s === 'legal' || s === 'no' ? ' class="hid"' : ''}>${text(f, s)}</small></li>`,
    may = all.filter(x => x[2] !== 'no'),
    no = all.filter(x => x[2] === 'no');
  return `<h3>${$t('Où la jouer')}</h3>${may.length ? `<ul class="legal">${may.map(cell).join('')}</ul>` : `<p class="sub">${$t('Dans aucun format officiel.')}</p>`}${no.length && may.length ? `<ul class="legal none">${no.map(cell).join('')}</ul>` : ''}`;
}
/* Bans change: what is known of the card shown is refreshed when it is more than a week old. */
async function freshen() {
  if (!dlgCard) return;
  const { k } = dlgCard,
    old = [...new Set([...ownedK(k).map(i => i.sid), infoK(k)?.id])]
      .map(id => cards.get(id))
      .filter(c => c && !c.nf && Date.now() - (c.at || 0) > 7 * 864e5)
      .slice(0, 75);
  if (!old.length) return;
  try {
    const r = await sf('/cards/collection', { identifiers: old.map(c => ({ id: c.id })) });
    await saveCards((r?.data || []).map(compact).map(c => ({ ...c, tr: { ...cards.get(c.id)?.tr, ...c.tr } })));
  } catch {
    return; // What was known stays shown.
  }
  const el = $('#legal');
  if (el && dlgCard?.k === k) el.innerHTML = legalHtml();
}

/* ---------- Suggestions around a card ---------- */
const nears = new Map(), // card → { links, combos, info, busy, edhrec, spellbook }: null links or combos when unreachable
  nearOpts = { own: false, cards: false, combos: false };
let trail = []; // Cards seen before this one in the same dialog, to go back: { card, name, y: scroll position }
const backBtn = () =>
  trail.length
    ? `<button class="prev" data-act="near-back">${ico('back')}<span>${$t('Retour à {0}', esc(trail.at(-1).name))}</span></button>`
    : '';
const hasNear = () => dlgCard && !/\bBasic\b/.test(dlgCard.c?.t || '');
const nearDeck = () => (page === 'deck' && S.decks.get(deckId)) || null;
/* What goes well with the card shown. Within a deck, only what this deck may play, unless told otherwise. */
async function loadNear() {
  if (!hasNear() || cardTab() !== 'near') return;
  const { k, n, c } = dlgCard,
    name = c?.n || n,
    edhrec = pref.edhrec !== '0',
    old = nears.get(k);
  if (old && (old.busy || (old.links && old.combos && old.edhrec === edhrec))) return;
  const x = { busy: true, links: [], combos: [], info: new Map(), edhrec };
  nears.set(k, x);
  paintNear();
  const [page, combos] = await Promise.all([
    !edhrec || cardLinks.has(name)
      ? cardLinks.get(name)
      : api('/api/edhrec?' + new URLSearchParams({ card: name })).then(
          ([p]) => (cardLinks.set(name, p), p),
          () => undefined,
        ),
    api('/api/combos?' + new URLSearchParams({ card: name })).catch(() => null),
  ]);
  if (edhrec && page === undefined) x.links = null;
  else if (edhrec && page)
    x.links = [...linkCards([{ seed: name, cards: page.cards }])]
      .sort((a, b) => b[1].value - a[1].value)
      .slice(0, 90)
      .map(([n]) => ({ n, rate: page.cards.find(c => c.n === n).rate }));
  x.combos = combos;
  const names = [...new Set([...(x.links ?? []).map(l => l.n), ...(combos ?? []).flatMap(c => c.cards)])];
  try {
    for (const c of await loadNamed(names)) {
      if (!cards.has(c.id)) seen.set(c.id, c);
      x.info.set(frontKey(c.n), c);
    }
  } catch {
    x.links = null; // Without their details, cards can be neither shown nor checked.
  }
  x.busy = false;
  paintNear();
}
function paintNear() {
  const el = $('#near');
  if (el && dlgCard) el.innerHTML = nearHtml();
}
const nearBox = () => (hasNear() ? `<section id="near">${nearHtml()}</section>` : '');
function nearHtml() {
  const x = nears.get(dlgCard.k),
    d = nearDeck(),
    top = more => `<div class="row">${more}</div>`;
  if (!x || x.busy) return BONES($t('Recherche des cartes et des combos…'));
  const fits = d ? sugFilter(d) : c => suggestible(c, 'casual', null, false),
    info = n => rulesK(frontKey(n)) ?? x.info.get(frontKey(n)),
    owned = n => ownedK(frontKey(n)).length > 0,
    inDeck = n => d?.cards.some(c => c.k === frontKey(n) && c.z !== 'maybe'),
    // The card itself is there, whatever the deck allows.
    self = n => frontKey(n) === dlgCard.k,
    keep = n => self(n) || (fits(info(n)) && (!nearOpts.own || owned(n))),
    links = (x.links ?? []).filter(l => !self(l.n) && keep(l.n)),
    combos = (x.combos ?? []).filter(c => c.cards.every(keep)),
    more = (list, k, n) =>
      list.length > n
        ? `<p><button data-act="near-more" data-k="${k}">${nearOpts[k] ? $t('En montrer moins') : $t('Voir plus ({0})', N(list.length - n))}</button></p>`
        : '',
    cut = (list, k, n) => (nearOpts[k] ? list : list.slice(0, n)),
    none = (all, text) => `<p class="sub">${all.length ? $t('Rien à montrer avec ces filtres.') : text}</p>`,
    down = name => `<p>${$t('{0} est injoignable pour le moment. Rouvre la carte dans un instant.', name)}</p>`,
    state = n =>
      inDeck(n)
        ? $t('Dans le deck')
        : owned(n)
          ? $t('Tu l’as')
          : info(n)?.eur != null
            ? E(info(n).eur)
            : $t('Pas possédée');
  const card1 = l => {
    const i = ownedK(frontKey(l.n))[0] ?? asItem(info(l.n));
    return `<button class="nc" data-act="near" data-k="${esc(frontKey(l.n))}"${zoom(i)}><span class="face">${pic(i)}</span>${hueOf(i)}<b>${esc(title(i))}</b><small>${$t('{0}, dans {1} % de ses decks', state(l.n), N(Math.round(l.rate * 100)))}</small></button>`;
  };
  const piece = n =>
    self(n)
      ? `<b>${esc(n)}</b>`
      : info(n)
        ? `<button class="lnk" data-act="near" data-k="${esc(frontKey(n))}"${zoom(ownedK(frontKey(n))[0] ?? asItem(info(n)))}>${esc(n)}</button> <small>(${state(n).toLowerCase()})</small>`
        : esc(n);
  return `${top(
    `${tgl('near-own', nearOpts.own, $t('Mes cartes seulement'))}${d && d.format !== 'casual' ? tgl('near-id', B.id, $t('Cartes légales seulement'), ` title="${$t('Autorisées dans le format et les couleurs du deck')}"`) : ''}${tgl('near-edhrec', pref.edhrec !== '0', $t('Utiliser EDHREC'), ` title="${$t('Envoie à EDHREC le nom de la carte')}"`)}`,
  )}
  ${
    pref.edhrec === '0'
      ? ''
      : `<h4>${$t('Souvent jouées avec elle')}</h4>${
          !x.links
            ? down('EDHREC')
            : links.length
              ? `<div class="ncs">${cut(links, 'cards', 12).map(card1).join('')}</div>${more(links, 'cards', 12)}`
              : none(
                  x.links,
                  $t('Aucune carte ne lui est particulièrement associée : elle est trop rare, ou jouée partout.'),
                )
        }`
  }
  <h4>${$t('Combos avec elle')}</h4>${
    !x.combos
      ? down('Commander Spellbook')
      : combos.length
        ? `<ul class="have">${cut(combos, 'combos', 5)
            .map(
              c =>
                `<li>${c.cards.map(piece).join(' + ')}${c.also.length ? ` + ${esc(c.also.join(' + '))}` : ''}<br><small>${esc(c.gives.slice(0, 4).join(', '))}. <a href="https://commanderspellbook.com/combo/${esc(c.id)}/" target="_blank" rel="noopener noreferrer">${$t('Voir le combo')}</a></small></li>`,
            )
            .join('')}</ul>${more(combos, 'combos', 5)}`
        : none(x.combos, $t('Aucun combo connu.'))
  }
  <p class="sub">${$t('D’après EDHREC et Commander Spellbook, donc surtout des decks Commander. Seul le nom de la carte leur est envoyé.')}</p>`;
}
/* Shows another card in the same dialog. id: copy to show, c: its details if it is not owned. */
function openCard({ k, id, c }, y = 0) {
  const own = S.items.get(id) ?? ownedK(k)[0],
    info = infoK(k) ?? named.get(k) ?? c;
  if (!own && !info?.n) return false;
  own ? cardDlg(own) : infoDlg(info);
  dlg.scrollTop = y;
  return true;
}

/* ---------- Manual add ---------- */
let found = [];
const FIND_HINT = `<p class="sub">${$t('Tape les premières lettres du nom, puis touche la bonne édition : elle s’ajoute aussitôt.')}</p>`;
/* A copy of a card known from Scryfall. */
const rowOf = (c, { loc, lang, foil = 'normal', cond = 'near_mint' }) => ({
  loc,
  sid: c.id,
  mbid: null,
  name: c.n,
  setc: c.set.toUpperCase(),
  setn: c.sn,
  num: c.num,
  foil,
  rarity: c.r,
  price: { normal: c.eur, foil: c.eurf, etched: c.eure ?? c.eurf }[foil] ?? null,
  cur: 'EUR',
  cond,
  lang,
  misprint: 0,
  altered: 0,
  signed: 0,
  proxy: 0,
  added: new Date().toISOString(),
});
let wishing = false; // The dialog adds to the shopping list rather than to the collection
function addDlg(q = '', forShop = false) {
  wishing = forShop;
  dlgRender = null;
  dlgCard = null;
  found = [];
  const loc = S.locations.has(F.loc) && page === 'cards' ? F.loc : pref.aloc;
  openDlg(
    `<h2>${wishing ? $t('Ajouter à mes achats') : $t('Ajouter une carte')}</h2><form id="find"><div class="find">${ico('search')}<input id="find-q" type="search" placeholder="${$t('Nom français ou anglais')}" value="${esc(q)}" aria-label="${$t('Nom de la carte')}" autocomplete="off" spellcheck="false" required></div></form>
  <div class="panel opts"${wishing ? ' hidden' : ''}><label>${$t('Ranger dans')}<select id="a-loc">${locOpts(loc, locs().length ? [] : [['+', $t('Ma collection')]])}</select></label><label>${$t('Nombre')}<input id="a-qty" type="number" min="1" max="999" value="1"></label><label>${$t('Langue')}<select id="a-lang">${opt(LANGS, pref.alang || LANG)}</select></label><label>${$t('Finition')}<select id="a-foil">${opt(FOILS, 'normal')}</select></label><label>${$t('État')}<select id="a-cond">${opt(CONDS, 'near_mint')}</select></label></div>
  <div id="res">${FIND_HINT}</div>
  <footer class="sub">${wishing ? '' : `<span>${$t('Beaucoup de cartes à ajouter ?')} <button class="lnk" data-act="add-list">${$t('Colle une liste')}</button> ${$t('ou')} <button class="lnk" data-act="import">${$t('importe un fichier CSV')}</button></span>`}${SYNTAX_MORE()}</footer>`,
    'wide',
  );
  const el = $('#find-q');
  el.focus();
  if (q) {
    el.select();
    findNow();
  }
}
let findN = 0;
async function findNow() {
  const box = $('#res'),
    q = $('#find-q').value.trim(),
    n = ++findN;
  if (q.length < 2) return void (box.innerHTML = FIND_HINT);
  if (!found.length) box.innerHTML = BONES($t('Recherche…'));
  box.classList.add('busy');
  let html;
  try {
    const r = compile(q).advanced
      ? await searchScryfall(q, 'prints')
      : { list: await findCards(q), total: 0, warnings: [] };
    if (n !== findN) return; // The name was changed meanwhile
    found = wishing ? [...new Map(r.list.map(c => [frontKey(c.n), c])).values()] : r.list; // Any printing will do
    html = found.length
      ? `${resultNotes(r)}<div class="grid small">${found.map((c, n) => `<article class="card"><button class="face" data-act="add-it" data-n="${n}" aria-label="${$t('Ajouter {0}, {1}', esc(c.n), esc(c.sn))}"><span class="ph" data-c="${bucketC(c)}"><b>${esc(c.n)}</b></span>${c.img ? `<img src="${esc(c.img)}" alt="" loading="lazy">` : ''}<span class="add">${ico('plus')}${$t('Ajouter')}</span></button><b class="nm">${esc(c.sn)}</b><small>${$t('n° {0}', esc(c.num))}${c.eur != null ? ' · ' + E(c.eur) : ''}</small></article>`).join('')}</div>`
      : blank(
          'search',
          $t('Aucune carte pour « {0} »', esc(q)),
          $t('Vérifie l’orthographe, ou essaie le nom anglais.'),
        );
  } catch (e) {
    if (n !== findN) return;
    found = [];
    html = searchError(e);
  }
  if (!box.isConnected) return;
  box.classList.remove('busy');
  box.innerHTML = html;
}
/* Searches all of Magic on Scryfall. The search syntax is passed on as is, so all of it works here. */
async function searchScryfall(q, unique, order = 'released', more = '') {
  const r = await sf(`/cards/search?q=${encodeURIComponent(q)}&unique=${unique}&order=${order}${more}`);
  return { list: (r?.data || []).map(compact), total: r?.total_cards || 0, warnings: r?.warnings || [] };
}
const resultNotes = r =>
  [
    ...r.warnings.map(w => $t('Scryfall : {0}', w)),
    ...(r.total > r.list.length
      ? [$t('{0} premiers résultats sur {1}. Ajoute un critère pour affiner.', N(r.list.length), N(r.total))]
      : []),
  ]
    .map(x => `<p class="sub">${esc(x)}</p>`)
    .join('');
const searchError = e =>
  e.details
    ? `<p>${$t('Scryfall n’a pas compris cette recherche : {0}', esc(e.details))}</p>`
    : `<p>${$t('Scryfall est injoignable pour le moment. Réessaie dans un instant.')}</p>`;
const nameQuery = q =>
  q
    .replace(/["\\]/g, ' ')
    .trim()
    .split(/\s+/)
    .map(w => `name:"${w}"`)
    .join(' ');
async function findCards(q) {
  const clean = q.replace(/["\\]/g, ' ').trim(),
    base = `&unique=prints&order=released&include_extras=true`;
  const r =
    (await sf(`/cards/search?q=${encodeURIComponent(nameQuery(q))}${base}`)) ??
    (await sf(`/cards/search?q=${encodeURIComponent(`lang:any "${clean}"`)}&include_multilingual=true${base}`));
  // The exact name first: "Counterspell" is not "The Countess of Counterspells"
  const exact = c => [c.name, c.printed_name, ...c.name.split(' // ')].some(x => x && norm(x) === norm(clean));
  return [...(r?.data || [])]
    .sort((a, b) => exact(b) - exact(a))
    .slice(0, 60)
    .map(compact);
}

/* ---------- Import ---------- */
let imp = null;
const UNSORTED = $t('À ranger');
async function readFiles(files) {
  const rows = [],
    names = [],
    printings = knownPrintings(),
    owned = new Map(items().map(i => [printingKey(i), i]));
  let skipped = 0,
    located = true;
  for (const f of files) {
    const r = readCollection(await f.text());
    if (!r) {
      toast(
        $t('{0} : format non reconnu. Formats acceptés : {1}.', f.name, FILE_FORMATS.map(x => x.label).join(', ')),
        false,
        9000,
      );
      continue;
    }
    for (const x of r.rows) {
      x.bin ||= r.format.located ? f.name.replace(/\.csv$/i, '') : UNSORTED;
      if (!x.sid) {
        const i = owned.get(printingKey(x)),
          c = printings.get(printingKey(x));
        x.sid = i?.sid || c?.id || '';
        x.setn = i?.setn || c?.sn || SETS.d?.[x.setc.toLowerCase()]?.[2] || x.setc;
        x.rarity = i?.rarity || c?.r || '';
      }
    }
    rows.push(...r.rows);
    skipped += r.skipped;
    located &&= r.format.located;
    names.push(`${f.name} (${r.format.label})`);
  }
  if (!rows.length) return;
  const bins = [...groupBy(rows, r => r.bin)].map(([src, rs]) => ({
    src,
    name: src,
    rows: rs,
    on: true,
    to: binLocation(src, locs()),
  }));
  const refreshes = bins.some(b => b.to !== '+' && items().some(i => i.loc === b.to));
  imp = { names, skipped, located, bins, mode: !located ? 'missing' : refreshes ? 'sync' : 'add' };
  liveDlg(importHtml, 'wide');
}
const importPlan = () => planImport(imp, items(), newLoc);
const MAX_LISTED = 400;
function importHtml() {
  const p = importPlan(),
    now = sum(items(), i => i.qty),
    total = sum(imp.bins, b => sum(b.rows, r => r.qty));
  const modes = [
    [
      'missing',
      $t('Compléter'),
      $t('seules les cartes que tu n’as pas encore sont ajoutées. Celles déjà rangées ne bougent pas.'),
    ],
    ['add', $t('Ajouter'), $t('les cartes du fichier s’additionnent à celles déjà là. Pour un nouveau lot scanné.')],
    ...(imp.located
      ? [
          [
            'sync',
            $t('Mettre à jour les emplacements du fichier'),
            $t(
              'leur contenu devient exactement celui du fichier, les autres ne bougent pas. Pour réimporter un export plus récent.',
            ),
          ],
        ]
      : []),
    [
      'all',
      $t('Tout remplacer'),
      $t(
        'la collection entière devient ce fichier. Tes decks sont gardés{0}.',
        imp.located ? '' : $t(', mais tes rangements actuels sont perdus'),
      ),
    ],
  ];
  const twice = imp.mode === 'sync' ? importedTwice(imp.bins, items()) : 0;
  const note = imp.located
    ? now
      ? ''
      : `<p>${$t('Chaque classeur du fichier devient un emplacement.')}</p>`
    : `<p>${$t('Ce format n’indique pas où les cartes sont rangées. Elles arrivent au même endroit, puis tu les déplaces où tu veux.')}</p>`;
  const row = (
    b,
    n,
  ) => `<tr><td class="cc"><input type="checkbox" data-act="imp-on" data-n="${n}"${b.on ? ' checked' : ''} aria-label="${$t('Importer {0}', esc(b.src))}"></td>
    <td>${imp.located ? esc(b.src) : $t('Toutes les cartes')}</td><td class="nr">${N(sum(b.rows, r => r.qty))}</td>
    <td><select data-imp="${n}" aria-label="${$t('Destination de {0}', esc(b.src))}">${locOpts(b.to, [['+', $t('Nouvel emplacement…')]])}</select>${b.to === '+' ? `<input data-imp-name="${n}" value="${esc(b.name)}" maxlength="80" aria-label="${$t('Nom du nouvel emplacement')}">` : ''}</td></tr>`;
  const list = p.added
    .slice(0, MAX_LISTED)
    .map(
      r =>
        `<li>${r.qty} × ${esc(r.name)} <small>${esc(r.setn || r.setc)} ${esc(r.num)}${r.foil !== 'normal' ? ', ' + label(FOILS, r.foil).toLowerCase() : ''}</small></li>`,
    );
  return `<h2>${$t('Importer {0}', pl(total, 'carte'))}</h2><p class="sub">${esc(imp.names.join(', '))}${imp.skipped ? ` · ${pl(imp.skipped, 'ligne illisible ignorée', 'lignes illisibles ignorées')}` : ''}</p>
  <fieldset><legend>${$t('Que faire de ces cartes')}</legend>${now ? modes.map(([k, a, b]) => `<label class="opt"><input type="radio" name="mode" value="${k}" data-act="imp-mode"${imp.mode === k ? ' checked' : ''}><span><b>${a}</b>${$t(' : ')}${b}</span></label>`).join('') : ''}${note}</fieldset>
  <div class="scroll"><table class="bins"><thead><tr><th></th><th>${$t('Dans le fichier')}</th><th class="nr">${$t('Cartes')}</th><th>${imp.mode === 'missing' ? $t('Ranger les nouvelles dans') : $t('Ranger dans')}</th></tr></thead><tbody>${imp.bins.map(row).join('')}</tbody></table></div>
  <p class="sumup"><b>${$t('{0} → {1} cartes', N(now), N(now + p.plus - p.minus))}</b> ${$t('({0} en plus, {1} en moins)', N(p.plus), N(p.minus))}</p>
  ${twice ? `<p class="warn">${$t('{0} du fichier {1} ailleurs dans ta collection, par exemple avec un deck monté. {2} deux fois.', pl(twice, 'carte'), twice > 1 ? $t('sont déjà rangées') : $t('est déjà rangée'), twice > 1 ? $t('Elles seraient comptées') : $t('Elle serait comptée'))} <button data-act="imp-missing">${$t('Compléter sans doublon')}</button></p>` : ''}
  ${p.absent ? `<p class="sub">${$t('{0} de ta collection {1} dans ce fichier. {2}.', pl(p.absent, 'carte'), p.absent > 1 ? $t('ne sont pas') : $t('n’est pas'), p.absent > 1 ? $t('Elles sont gardées') : $t('Elle est gardée'))}</p>` : ''}
  ${now && list.length ? `<details><summary>${$t('Voir les cartes ajoutées')}</summary><ul class="added">${list.join('')}${p.added.length > MAX_LISTED ? `<li>${$t('et {0} autres lignes', N(p.added.length - MAX_LISTED))}</li>` : ''}</ul></details>` : ''}
  <div class="row end"><button data-act="close">${$t('Annuler')}</button><button class="hot" data-act="imp-go"${p.plus + p.minus ? '' : ' disabled'}>${$t('Importer')}</button></div>`;
}

/* ---------- Locations page ---------- */
/* Who has what, the longest gone first. */
function lentHtml() {
  const by = [...groupBy(items().filter(i => i.lent), i => i.lent)] // prettier-ignore
    .map(([who, l]) => [who, l.sort((a, b) => (a.lentat || '').localeCompare(b.lentat || ''))])
    .sort((a, b) => (a[1][0].lentat || '').localeCompare(b[1][0].lentat || ''));
  return by.length
    ? `<section class="lent"><h2>${$t('Cartes prêtées')}</h2><div class="panels">${by
        .map(
          ([who, l]) =>
            `<section><header><h3>${esc(who)}</h3><small>${pl(
              sum(l, i => i.qty),
              'carte',
            )} · ${E(sum(l, i => i.qty * price(i)))}</small><button data-act="lent-all" data-who="${esc(who)}">${$t('Tout est rendu')}</button></header>${l
              .map(
                i =>
                  `<div class="ml" data-i="${esc(i.id)}" data-img="${esc(image(i))}"><button class="lnk" data-act="card-i">${i.qty > 1 ? i.qty + ' × ' : ''}${esc(title(i))}</button><small>${i.lentat ? $t('depuis le {0}', D(i.lentat)) : ''}</small><button data-act="lent-back">${$t('Rendue')}</button></div>`,
              )
              .join('')}</section>`,
        )
        .join('')}</div></section>`
    : '';
}
function pageLocs() {
  const by = groupBy(items(), i => i.loc),
    worth = l => sum(l, i => i.qty * price(i)),
    create = `<button data-act="new-loc">${ico('plus')}${$t('Nouvel emplacement')}</button>`;
  document.title = $t('Emplacements');
  $('#main').innerHTML =
    `${head(sharesOf(items()), 'locations', `<h1>${$t('Emplacements')}</h1><p>${$t('Où tes cartes sont rangées : classeurs, boîtes, decks montés')}</p>`, S.locations.size && create)}
  ${
    S.locations.size
      ? `<div class="boxes">${locs()
          .map(l => {
            const it = by.get(l.id) || [],
              top = [...it]
                .sort((a, b) => price(b) - price(a))
                .filter(i => mainType(i) !== 'Token')
                .slice(0, 4),
              d = [...S.decks.values()].filter(x => x.loc === l.id);
            return `<article class="box"><div class="peek" aria-hidden="true">${top.map(i => `<span class="face">${pic(i)}</span>`).join('')}</div><div class="front">${strip(sharesOf(it))}<h2><a href="#location-${esc(l.id)}">${esc(l.name)}</a></h2><p>${pl(
              sum(it, i => i.qty),
              'carte',
            )} · ${E(worth(it))}</p>${d.length ? `<p class="tag">${ico('deck')}${d.map(x => esc(x.name)).join(', ')}</p>` : ''}${l.note ? `<p class="note">${esc(l.note)}</p>` : ''}<button class="ghost" data-act="edit-loc" data-id="${esc(l.id)}" aria-label="${$t('Modifier {0}', esc(l.name))}" title="${$t('Modifier')}">${ico('edit')}</button></div></article>`;
          })
          .join('')}</div>`
      : blank(
          'box',
          $t('Aucun emplacement pour l’instant'),
          $t(
            'Un emplacement est un endroit réel : une boîte, un classeur, une étagère. Il te dit où aller chercher une carte. Un import ManaBox les crée tout seul.',
          ),
          `<button class="hot" data-act="new-loc">${ico('plus')}${$t('Créer un emplacement')}</button><button data-act="import">${ico('import')}${$t('Importer un fichier CSV')}</button>`,
        )
  }${lentHtml()}`;
}
async function editLoc(id) {
  const l = S.locations.get(id),
    it = items().filter(i => i.loc === id),
    n = sum(it, i => i.qty),
    others = locs().filter(x => x.id !== id);
  const r = await ask(
    $t('Modifier l’emplacement'),
    `<label>${$t('Nom')}<input name="name" required maxlength="80" value="${esc(l.name)}"></label><label>${$t('Note (étagère, couleur de la boîte…)')}<input name="note" maxlength="200" value="${esc(l.note)}"></label>
  <label>${$t('Et aussi')}<select name="do">${opt([['', $t('Garder l’emplacement')], ...(n && others.length ? others.map(o => ['m' + o.id, $t('Verser ses {0} cartes dans « {1} » et le supprimer', N(n), o.name)]) : []), ['del', n ? $t('Supprimer l’emplacement et ses {0} cartes', N(n)) : $t('Supprimer l’emplacement')]], '')}</select></label>`,
    $t('Enregistrer'),
  );
  if (!r) return;
  if (!r.do)
    return apply(
      { locations: { put: [{ ...l, name: r.name.trim() || l.name, note: r.note.trim() || null }] } },
      $t('Emplacement enregistré'),
    );
  const m = merger(),
    decks = { put: [...S.decks.values()].filter(d => d.loc === id).map(d => ({ ...d, loc: null })) };
  for (const i of items().filter(i => i.loc === id))
    r.do === 'del' ? m.take(i.id, i.qty) : m.move(i.id, i.qty, storeAt(i, r.do.slice(1), boxes()));
  if (F.loc === id) F.loc = '';
  if (location.hash === '#location-' + id) history.replaceState(null, '', '#locations');
  page = route().page;
  apply({ ...m.patch, locations: { del: [id] }, decks }, $t('« {0} » supprimé', l.name));
}

/* ---------- Decks ---------- */
/* A deck without a location is virtual: only a list, whose cards stay wherever they are stored. */
const mkDeck = (name, format = 'commander', cs = [], loc = null) => ({
  id: uid(),
  name,
  format,
  loc,
  note: null,
  cards: cs,
  created: new Date().toISOString(),
});
const infoK = k => {
  const o = ownedK(k)[0];
  return (o && !card(o).nf && card(o).n ? card(o) : null) ?? byKey.get(k) ?? null;
};
let kIdx = null,
  usage = null; // row → the decks using its copies
const dropIndex = () => {
  kIdx = usage = null;
};
const usesOf = i => (usage ??= usedBy([...S.decks.values()], items(), keyOf, price)).get(i.id) ?? [];
/* Copies that no assembled deck uses and that nobody borrowed. forDeck: those of this deck are free for it. */
const freeOf = (i, forDeck) =>
  i.lent
    ? 0
    : i.qty -
      sum(
        usesOf(i).filter(u => u.deck.id !== forDeck?.id),
        u => u.q,
      );
/* Locations where decks are stored: the cards that go there remember where they come from. */
const boxes = () => new Set([...S.decks.values()].map(d => d.loc).filter(Boolean));
const isBasic = (k, n) => {
  const t = infoK(k)?.t;
  return t ? /Basic/.test(t) : /^(plains|island|swamp|mountain|forest|wastes)$/i.test(n);
};
const ownedK = k =>
  (kIdx ??= groupBy(
    items().filter(i => !isToken(i)),
    keyOf,
  )).get(k) || [];
const nameK = c => {
  const o = ownedK(c.k)[0];
  return o ? title(o) : infoK(c.k)?.tr?.[LANG]?.n || c.n;
};
const allocate = d => allocateCards(d, [...S.decks.values()], ownedK, price);
const played = d => d.cards.filter(c => c.z === 'cmd' || c.z === 'main'),
  deckSize = d => sum(played(d), c => c.q);
const identity = d => {
  const s = new Set(d.cards.filter(c => c.z === 'cmd').flatMap(c => infoK(c.k)?.ci || []));
  return [...'WUBRG'].filter(x => s.has(x));
};
const missCost = al => sum([...al], ([k, a]) => a.miss * (infoK(k)?.eur ?? 0));
const missOf = al => sum([...al.values()], a => a.miss);
/* Rules of a card, as checkDeck wants them. Some printings are never legal, so any legal one is enough. */
const rulesK = k => {
  const i = infoK(k);
  if (!i?.t) return null;
  const all = [i, byKey.get(k), ...ownedK(k).map(card)].filter(c => c?.leg);
  return { ...i, leg: all.length ? [...new Set(all.flatMap(c => c.leg))] : undefined };
};
const checkOf = d => {
  const r = checkDeck(d, rulesK, label(FORMATS, d.format));
  return { ...r, by: new Map([...r.problems].map(([c, p]) => [cid(c), p])) };
};
/* The colors a deck may play, or null when nothing restricts them. */
const deckColors = d => {
  const cmd = d.cards.filter(c => c.z === 'cmd');
  return d.format === 'commander' && cmd.length && cmd.every(c => infoK(c.k)?.t) ? identity(d) : null;
};
/* Problems of the deck, each card being a link to its place in the list. */
function deckWarnings(d, chk) {
  const by = new Map();
  for (const [c, l] of chk.problems) for (const t of l) (by.get(t) ?? by.set(t, []).get(t)).push(c);
  const links = l =>
    l
      .slice(0, 8)
      .map(c => `<button class="lnk" data-act="d-find" data-c="${esc(cid(c))}">${esc(nameK(c))}</button>`)
      .join(', ') + (l.length > 8 ? ` ${$t('et {0} de plus', N(l.length - 8))}` : '');
  const rows = [
    ...(deckSize(d) < goalSize(d) ? [] : chk.notes.map(esc)), // The count at the top already tells what is missing
    ...[...by].map(([t, l]) => `<b class="bad">${esc(t)}</b>${$t(' : ')}${links(l)}`),
    ...(chk.unknown.length ? [$t('Légalité pas encore vérifiée : {0}', links(chk.unknown))] : []),
  ];
  return rows.length && d.cards.length
    ? `<ul class="warn${chk.problems.size ? ' hard' : ''}">${rows.map(x => `<li>${x}</li>`).join('')}</ul>`
    : '';
}
const faceK = (c, eager) => {
  const o = ownedK(c.k)[0];
  if (o) return pic(o, eager);
  const i = infoK(c.k);
  return `<span class="ph" data-c="${bucketC(i)}"><b>${esc(nameK(c))}</b></span>${i?.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : ''}`;
};
/* Cards still in the box of the deck although its list no longer has them. */
const leftovers = d =>
  leftoversOf(
    d,
    [...S.decks.values()],
    items().filter(i => i.loc === d.loc && !isToken(i)),
    keyOf,
  );
const countOf = pairs => sum(pairs, x => x[1]);
/* What to do next with a deck, the most pressing first. */
function deckState(d, al, chk) {
  const miss = missOf(al),
    pick = sum([...al.values()], a => countOf([...a.pick, ...a.busy])),
    away = sum([...al.values()], a => countOf(a.lent)),
    out = countOf(leftovers(d)),
    bad = chk.problems.size,
    goal = goalSize(d),
    n = deckSize(d);
  if (!d.cards.length) return ['', 'info', $t('Vide : ajoute des cartes')];
  if (bad) return ['bad', 'alert', pl(bad, 'carte illégale', 'cartes illégales')];
  if (goal && n < goal) return ['', 'edit', $t('Encore {0} à choisir', pl(goal - n, 'carte'))];
  if (miss) return ['', 'info', pl(miss, 'carte manquante', 'cartes manquantes')];
  if (!d.loc) return ['', 'box', $t('Tu as tout pour le monter')];
  if (pick) return ['', 'box', $t('{0} à sortir', pl(pick, 'carte'))];
  if (out) return ['', 'box', $t('{0} à ranger', pl(out, 'carte'))];
  if (away) return ['', 'info', pl(away, 'carte prêtée', 'cartes prêtées')];
  return ['ok', 'check', $t('Monté et complet')];
}
const goalSize = d => (d.format === 'commander' ? 100 : d.format === 'casual' ? 0 : 60);
/* Illustration alone, to dress a deck. */
const artK = c => {
  const o = ownedK(c.k)[0];
  return ((o ? image(o) : infoK(c.k)?.img) || '').replace('/normal/', '/art_crop/');
};
const coverOf = d =>
  d.cards.find(c => c.z === 'cmd') || d.cards.find(c => typeOfCard(infoK(c.k)) !== 'Land') || d.cards[0];
const mixOf = d => d.cards.map(c => [infoK(c.k)?.ci, c.q]);
function pageDecks() {
  const create = `<button class="hot" data-act="new-deck">${ico('plus')}${$t('Nouveau deck')}</button>`;
  document.title = $t('Decks');
  $('#main').innerHTML = `${head(
    colorShares([...S.decks.values()].flatMap(mixOf)),
    'decks',
    `<h1>${$t('Decks')}</h1><p>${S.decks.size ? pl(S.decks.size, 'deck') : $t('Construits avec ce que tu possèdes')}</p>`,
    S.decks.size && create,
  )}
  ${
    S.decks.size
      ? `<div class="decks">${[...S.decks.values()]
          .sort((a, b) => cmp(a.name, b.name))
          .map(d => {
            const al = allocate(d),
              cov = coverOf(d),
              art = cov && artK(cov),
              [tone, icon, text] = deckState(d, al, checkOf(d));
            return `<a class="deck" href="#deck-${esc(d.id)}"><span class="art" data-c="${cov ? bucketC(infoK(cov.k)) : ''}">${art ? `<img src="${esc(art)}" alt="" loading="lazy">` : ''}<span class="ids">${dots(identity(d))}</span></span>${strip(colorShares(mixOf(d)))}<span class="body"><b>${esc(d.name)}</b><small>${label(FORMATS, d.format)} · ${pl(deckSize(d), 'carte')} · ${d.loc ? esc(locName(d.loc)) : $t('virtuel')}</small><span class="state ${tone}">${ico(icon)}${text}</span></span></a>`;
          })
          .join('')}</div>`
      : blank(
          'deck',
          $t('Ton premier deck commence ici'),
          $t(
            'Pars d’une liste copiée de Moxfield, d’une boîte où un deck est déjà rangé, ou d’une page blanche. Tu verras aussitôt ce que tu possèdes et ce qu’il te manque.',
          ),
          `${create}${S.items.size ? `<a class="btn" href="#stats">${$t('Voir mes commandants possibles')}</a>` : ''}`,
        )
  }`;
}
const FROM_DECKS = `<label class="opt"><input type="checkbox" name="busy"><span>${$t('Prendre aussi celles qui sont dans d’autres decks montés')}</span></label>`;
async function mountDeck(id) {
  let d = S.decks.get(id);
  const r = await ask(
    $t('Monter « {0} »', d.name),
    `<p>${$t('Les cartes du deck sont rangées ensemble dans un emplacement.')}</p>
  <label>${$t('Rangé dans')}<select name="loc">${locOpts('+', [NEW_LOC])}</select></label>
  <label class="opt"><input type="checkbox" name="move" checked><span>${$t('Y déplacer les cartes du deck que tu possèdes. Décoche pour les sortir une à une avec l’onglet « À déplacer ».')}</span></label>${FROM_DECKS}`,
    $t('Monter'),
  );
  d = S.decks.get(id);
  if (!r || !d) return;
  const { loc, add } = deckLoc({ kind: 'stored', loc: r.loc }, d.name),
    m = merger(),
    n = r.move ? gather(allocate({ ...d, loc }), m, loc, r.busy) : 0;
  apply(
    { ...(add && { locations: { put: [add] } }), decks: { put: [{ ...d, loc }] }, ...m.patch },
    `${$t('Deck monté')}${n ? `, ${pl(n, 'carte')} ${n > 1 ? $t('déplacées') : $t('déplacée')}` : ''}`,
  );
}
async function unmountDeck(id) {
  let d = S.decks.get(id);
  const l = S.locations.get(d.loc),
    it = items().filter(i => i.loc === d.loc),
    n = sum(it, i => i.qty),
    known = sum(it.filter(homeOf), i => i.qty),
    others = locs().filter(x => x.id !== d.loc);
  const r = await ask(
    $t('Démonter « {0} »', d.name),
    `<p>${$t('Le deck redevient virtuel : sa liste ne change pas.')}</p>${
      n
        ? `<label>${$t('Les {0} de « {1} »', pl(n, 'carte'), esc(l?.name))}<select name="loc">${opt([...(known ? [['home', known < n ? $t('Retournent d’où elles viennent, pour {0} d’entre elles', N(known)) : $t('Retournent d’où elles viennent')]] : []), ['', $t('Restent où elles sont')], ...others.map(o => [o.id, $t('Vont dans « {0} »', o.name)]), ['+', $t('Vont dans un nouvel emplacement…')]], known ? 'home' : '')}</select></label>
  <label class="newloc">${$t('Nom du nouvel emplacement')}<input name="newName" maxlength="80"></label>
  <p class="sub">${$t('Si elles changent d’endroit, l’emplacement « {0} » est vide et disparaît.', esc(l?.name))}</p>`
        : ''
    }`,
    $t('Démonter'),
  );
  d = S.decks.get(id);
  if (!r || !d?.loc) return;
  const P = { decks: { put: [{ ...d, loc: null }] } };
  if (r.loc) {
    if (r.loc === '+' && !r.newName.trim()) return toast($t('Il faut un nom pour le nouvel emplacement'));
    const add = r.loc === '+' ? newLoc(r.newName.trim()) : null,
      back = r.loc === 'home',
      m = merger(),
      here = items().filter(i => i.loc === d.loc),
      left = new Set(boxes());
    left.delete(d.loc);
    putAway(
      here.map(i => [i, i.qty]),
      m,
      { back, loc: back ? '' : (add?.id ?? r.loc), boxes: left, places: S.locations },
    );
    P.locations = { put: add ? [add] : [] };
    if (!back || here.every(homeOf)) {
      P.locations.del = [d.loc];
      P.decks.put = [...S.decks.values()].filter(x => x.loc === d.loc).map(x => ({ ...x, loc: null }));
    }
    Object.assign(P, m.patch);
  }
  apply(P, $t('Deck démonté'));
}
const NEW_LOC = ['+', $t('Nouvel emplacement au nom du deck')];
/* Virtual or stored: the location is only asked for a stored deck. */
const deckKind = (loc, more = '') => `<fieldset><legend>${$t('Ce deck est')}</legend>
  <label class="opt"><input type="radio" name="kind" value="virtual"${loc ? '' : ' checked'}><span><b>${$t('Virtuel')}</b> ${$t(': une liste, par exemple un deck construit sur Moxfield. Tes cartes ne bougent pas.')}</span></label>
  <label class="opt"><input type="radio" name="kind" value="stored"${loc ? ' checked' : ''}><span><b>${$t('Monté en vrai')}</b> ${$t(': ses cartes sont rangées ensemble dans un emplacement.')}</span></label>
  <div class="stored"><label>${$t('Rangé dans')}<select name="loc">${locOpts(loc || '+', [NEW_LOC])}</select></label>${more}</div></fieldset>`;
/* Location chosen with deckKind, and the one to create if needed. */
function deckLoc(r, name) {
  if (r.kind !== 'stored') return { loc: null };
  if (r.loc !== '+') return { loc: r.loc };
  const add = newLoc(name);
  return { loc: add.id, add };
}
async function newDeck(fromLoc = '') {
  const l = S.locations.get(fromLoc);
  const r = await ask(
    $t('Nouveau deck'),
    `<label>${$t('Nom')}<input name="name" required maxlength="80" value="${esc(l?.name || '')}"></label><label>${$t('Format')}<select name="format">${opt(FORMATS, 'commander')}</select></label>
  <label>${$t('Liste des cartes (Moxfield, Arena, MTGO)')}<textarea name="list" rows="6" placeholder="1 Sol Ring&#10;1 Command Tower"></textarea></label>
  ${deckKind(fromLoc, `<label class="opt fill"><input type="checkbox" name="fill" checked><span>${$t('Sans liste collée, remplir avec les cartes de cet emplacement (sans les jetons)')}</span></label><label class="opt"><input type="checkbox" name="have"><span>${$t('Je viens de l’acheter : ajouter aussi les cartes de la liste à ma collection')}</span></label>`)}`,
    $t('Créer'),
  );
  if (!r) return;
  const d = mkDeck(r.name.trim() || $t('Deck sans nom'), r.format),
    P = { decks: { put: [d] } };
  const { loc, add } = deckLoc(r, d.name);
  d.loc = loc;
  if (add) P.locations = { put: [add] };
  if (r.fill && loc && !add && !r.list.trim())
    d.cards = [
      ...groupBy(
        items().filter(i => i.loc === d.loc && !isToken(i)),
        keyOf,
      ),
    ].map(([k, g]) => ({ k, n: g[0].name, q: sum(g, i => i.qty), z: 'main' }));
  let entries, lost;
  if (r.have && loc && r.list.trim()) {
    try {
      const x = await readCards(r.list),
        m = merger();
      for (const g of x.got)
        if (g.z !== 'maybe') m.add(rowOf(g.c, { loc, lang: pref.alang || LANG, foil: g.foil }), g.q);
      Object.assign(P, m.patch, crossOut(x.got.map(g => ({ k: frontKey(g.c.n), q: g.q }))));
      entries = x.got.map(g => ({ k: frontKey(g.c.n), n: g.c.n, q: g.q, z: g.z }));
      lost = x.lost;
    } catch (e) {
      return toast($t('Rien n’a été ajouté : Scryfall est injoignable ({0})', e.message), false, 9000);
    }
  } else ({ entries, lost } = await readList(r.list));
  d.cards = addEntries(d.cards, entries);
  apply(P, lost.length ? $t('Deck créé. Introuvables : {0}', lost.join(', ')) : $t('Deck créé'));
  location.hash = '#deck-' + d.id;
  if (P.items) sync();
}
const LANG_COND = () =>
  `<label>${$t('Langue')}<select name="lang">${opt(LANGS, pref.alang || LANG)}</select></label><label>${$t('État')}<select name="cond">${opt(CONDS, 'near_mint')}</select></label>`;
/* The very printings of a list, to add them to the collection: { got: [{ c, q, z, foil }], lost: names } */
async function readCards(text) {
  const lines = parseDecklist(text),
    byId = new Map();
  const front = n => n.split('/')[0].trim(),
    print = l => l.set && l.num && printingKey({ setc: l.set, num: l.num }),
    find = l => (print(l) && byId.get(print(l))) || byId.get(frontKey(front(l.n)));
  const look = async (list, identify) => {
    for (let k = 0; k < list.length; k += 75) {
      const r = await sf('/cards/collection', { identifiers: list.slice(k, k + 75).map(identify) });
      for (const c of (r?.data ?? []).map(compact)) {
        byId.set(printingKey({ setc: c.set, num: c.num }), c);
        if (!byId.has(frontKey(c.n))) byId.set(frontKey(c.n), c);
      }
    }
  };
  await look(lines.filter(print), l => ({ set: l.set.toLowerCase(), collector_number: l.num }));
  await look(lines.filter(l => !find(l)), l => ({ name: front(l.n) })); // prettier-ignore
  const got = lines.filter(find).map(l => ({ ...l, c: find(l), foil: l.foil ?? 'normal' }));
  await saveCards([...new Set(got.map(x => x.c))].map(c => ({ ...c, tr: { ...cards.get(c.id)?.tr, ...c.tr } })));
  return { got, lost: [...new Set(lines.filter(l => !find(l)).map(l => l.n))] };
}
/* Recognises the cards of a decklist: those owned, those already seen, then the others on Scryfall. */
async function readList(text) {
  const lines = parseDecklist(text),
    known = new Map();
  for (const i of items())
    if (!isToken(i)) {
      known.set(keyOf(i), i.name);
      const t = tr(i)?.n;
      if (t) known.set(frontKey(t), i.name);
    }
  for (const [k, c] of byKey) if (!known.has(k)) known.set(k, c.n);
  const { lost } = matchDecklist(lines, known);
  try {
    for (let k = 0; k < lost.length; k += 75) {
      const names = lost.slice(k, k + 75).map(n => ({ name: n.split('/')[0].trim() })),
        got = ((await sf('/cards/collection', { identifiers: names }))?.data || []).map(compact);
      await saveCards(got);
      got.forEach(c => known.set(frontKey(c.n), c.n));
    }
  } catch {}
  return matchDecklist(lines, known);
}
/* Deck views: same cards, several layouts. */
let deckTab = 'deck',
  ticks = {},
  B = null,
  D0 = { q: '', bad: false }, // search within the deck
  DF = D0;
const B0 = () => ({
  q: '',
  col: [],
  colm: '',
  type: '',
  loc: '',
  id: true,
  free: false,
  sort: 'name',
  src: 'own',
  res: null,
  sug: { view: null, own: false, max: '', list: [], note: '', busy: '' },
});
const DVIEWS = [
  ['grid', $t('Images'), 'grid'],
  ['piles', $t('Piles'), 'piles'],
  ['list', $t('Liste'), 'list'],
  ['table', $t('Tableau'), 'table'],
];
const DGROUPS = [
  ['type', $t('Type')],
  ['cmc', $t('Coût de mana')],
  ['color', $t('Couleur')],
  ['rarity', $t('Rareté')],
  ['place', $t('Endroit')],
  ['none', $t('Rien')],
];
const DSORTS = [
  ['cmc', $t('Coût de mana')],
  ['name', $t('Nom')],
  ['price', $t('Prix')],
];
const SIZES = [
  ['130', $t('Petites')],
  ['180', $t('Moyennes')],
  ['250', $t('Grandes')],
];
pref.dview ??= 'grid';
pref.dgroup ??= 'type';
pref.dsort ??= 'cmc';
pref.dsize ??= '180';
const isPic = () => pref.dview === 'grid' || pref.dview === 'piles';
try {
  ticks = JSON.parse(localStorage.getItem('ticks')) || {};
} catch {}
const saveTicks = () => {
  try {
    localStorage.setItem('ticks', JSON.stringify(ticks));
  } catch {}
};
/* Copy to display: the one in the deck first, then the one to pick, then any other. */
const rep = (al, c) => {
  const a = al.get(c.k);
  return a?.here[0]?.[0] ?? a?.pick[0]?.[0] ?? a?.busy[0]?.[0] ?? a?.lent[0]?.[0] ?? ownedK(c.k)[0] ?? null;
};
const busyDeck = (i, but) => deckUsing([...S.decks.values()], i.loc, keyOf(i), but)?.name;
function place(d, al, c) {
  const a = al.get(c.k);
  if (c.z === 'maybe' || !a) {
    const o = ownedK(c.k)[0];
    return o ? { t: locName(o.loc), s: '' } : { t: $t('Pas possédée'), s: 'miss' };
  }
  const o = [];
  if (a.here.length && (a.pick.length || a.busy.length || a.lent.length || a.miss))
    o.push($t('{0} dans le deck', a.inn));
  if (a.pick.length) o.push([...new Set(a.pick.map(x => locName(x[0].loc)))].join(', '));
  if (a.busy.length) o.push($t('Dans le deck {0}', [...new Set(a.busy.map(x => busyDeck(x[0], d)))].join(', ')));
  if (a.lent.length) o.push([...new Set(a.lent.map(x => lentTo(x[0])))].join(', '));
  if (a.miss) o.push(a.miss < a.n ? pl(a.miss, 'manquante') : $t('Manquante'));
  return { t: o.join(', ') || $t('Dans le deck'), s: a.miss ? 'miss' : a.busy.length || a.lent.length ? 'busy' : '' };
}
/* Price under a card of a deck. Nothing when it is not known, rather than 0 €. */
const priceTag = (al, c) => (cprice(al, c) ? `<small class="eur">${E(cprice(al, c))}</small>` : '');
const cprice = (al, c) => {
  const i = rep(al, c);
  return i ? price(i) : (infoK(c.k)?.eur ?? 0);
};
const cface = (al, c) => {
  const i = rep(al, c);
  return i ? pic(i) : faceK(c);
};
const cimg = (al, c) => {
  const i = rep(al, c);
  return i ? image(i) : infoK(c.k)?.img || '';
};
const ck = (id, n) =>
  `<label class="ck"><input type="checkbox" data-act="pick"${sel.has(id) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(n))}"></label>`;

const soloCmd = d => {
  const c = d.cards.filter(x => x.z === 'cmd');
  return c.length === 1 ? c[0] : null;
};
function deckSections(d, al) {
  const s = (a, b) =>
    (pref.dsort === 'price'
      ? cprice(al, b) - cprice(al, a)
      : pref.dsort === 'cmc'
        ? (infoK(a.k)?.cmc ?? 99) - (infoK(b.k)?.cmc ?? 99)
        : 0) || cmp(nameK(a), nameK(b));
  const G = {
    type: c => typeOfCard(infoK(c.k)),
    cmc: c => {
      const i = infoK(c.k);
      return !i?.t ? '' : typeOfCard(i) === 'Land' ? 'L' : String(Math.min(7, Math.floor(i.cmc)));
    },
    color: c => bucketC(infoK(c.k)),
    rarity: c => rep(al, c)?.rarity ?? infoK(c.k)?.r ?? '',
    place: c => place(d, al, c).t,
    none: () => 'x',
  }[pref.dgroup];
  const zone = z => d.cards.filter(c => c.z === z),
    main = groupBy(zone('main'), G),
    T = {
      type: [
        ...['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', ''].map(
          k => [k, TYPES_PL[k]],
        ),
      ],
      cmc: [...'01234567']
        .map(k => [k, k === '7' ? $t('Coût 7 et plus') : $t('Coût {0}', k)])
        .concat([
          ['L', $t('Terrains')],
          ['', $t('Coût inconnu')],
        ]),
      color: [...COLORS.map(([k, n]) => [k, k === 'L' ? $t('Terrains') : n]), ['', $t('Couleur inconnue')]],
      rarity: [...[...RAR].reverse(), ['', $t('Rareté inconnue')]],
      place: [...main.keys()].sort(cmp).map(k => [k, k]),
      none: [['x', $t('Cartes')]],
    }[pref.dgroup];
  return [
    [$t('Commandant'), zone('cmd'), true],
    ...T.map(([k, n]) => [n, main.get(k) || []]),
    [$t('Réserve'), zone('side')],
    [$t('Envisagées'), zone('maybe')],
  ]
    .filter(x => x[1].length)
    .map(([t, cs, lead]) => [t, cs.sort(s), lead]);
}
const secHead = (t, cs) =>
  `<h3>${esc(t)} <span>${N(sum(cs, c => c.q))}</span><button class="all" data-act="pick-sec">${$t('Sélectionner')}</button></h3>`;
/* What the search of the Deck tab keeps, or null when it is not in use. */
function deckMatch(al, chk) {
  if (!DF.q.trim() && !DF.bad) return null;
  const search = compile(DF.q);
  return c => {
    if (DF.bad && !chk.by.has(cid(c))) return false;
    const v = searchView(rep(al, c) ?? asItem(infoK(c.k) ?? { n: c.n })),
      words = v.words;
    v.words = () => words() + ' ' + norm(nameK(c));
    return search.test(v);
  };
}
function deckCards(d, al, chk) {
  const V = pref.dview,
    match = deckMatch(al, chk),
    all = match
      ? deckSections(d, al)
          .map(([t, cs]) => [t, cs.filter(match)])
          .filter(x => x[1].length)
      : deckSections(d, al),
    secs = isPic() && soloCmd(d) && !match ? all.filter(x => !x[2]) : all;
  if (!all.length)
    return blank(
      'search',
      DF.q.trim() ? $t('« {0} » n’est pas dans ce deck', esc(DF.q.trim())) : $t('Aucune carte illégale'),
      '',
      DF.q.trim() ? `<button data-act="d-tobuild">${$t('La chercher pour l’ajouter')}</button>` : '',
    );
  units = all.flatMap(([, cs]) => cs.map(c => ({ key: cid(c), ids: [cid(c)], q: c.q })));
  const cls = c =>
      (sel.has(cid(c)) ? ' on' : '') +
      (place(d, al, c).s === 'miss' ? ' miss' : '') +
      (chk.by.has(cid(c)) ? ' ill' : ''),
    why = c => (chk.by.get(cid(c)) || []).join(', '),
    data = c => `data-g="${esc(cid(c))}" data-k="${esc(c.k)}" data-z="${c.z}"`;
  const flag = (p, c) =>
    why(c) ? `<span class="flag ill">${esc(why(c))}</span>` : p.s ? `<span class="flag ${p.s}">${esc(p.t)}</span>` : '';
  if (V === 'grid')
    return secs
      .map(
        ([t, cs]) =>
          `<section class="sec wide">${secHead(t, cs)}<div class="grid dg">${cs
            .map(c => {
              const p = place(d, al, c);
              return `<article class="card${cls(c)}" ${data(c)}><button class="face" data-act="d-card" aria-label="${esc(nameK(c))}">${cface(al, c)}${flag(p, c)}</button>${hue(infoK(c.k)?.ci)}${ck(cid(c), nameK(c))}${c.q > 1 ? `<span class="q">×${c.q}</span>` : ''}<b class="nm">${esc(nameK(c))}</b>${priceTag(al, c)}<small>${esc(p.t)}</small></article>`;
            })
            .join('')}</div></section>`,
      )
      .join('');
  if (V === 'piles')
    return `<div class="piles">${secs.map(([t, cs]) => `<section class="sec pile">${secHead(t, cs)}${cs.map(c => `<div class="pc${cls(c)}" ${data(c)}${why(c) ? ` title="${esc(why(c))}"` : ''}><button class="face" data-act="d-card" aria-label="${esc(nameK(c))}${why(c) ? ', ' + esc(why(c)) : ''}">${cface(al, c)}</button>${ck(cid(c), nameK(c))}${why(c) ? '<span class="alert" aria-hidden="true">!</span>' : ''}${c.q > 1 ? `<span class="q">×${c.q}</span>` : ''}</div>`).join('')}</section>`).join('')}</div>`;
  if (V === 'table')
    return `<div class="scroll"><table><thead><tr><th></th><th class="nr">${$t('Qté')}</th><th>${$t('Carte')}</th><th>${$t('Coût')}</th><th>${$t('Type')}</th><th>${$t('Édition')}</th><th>${$t('Où elle est')}</th><th class="nr">${$t('Prix')}</th></tr></thead>${secs
      .map(
        ([t, cs]) =>
          `<tbody class="sec"><tr class="sep"><td colspan="8">${secHead(t, cs)}</td></tr>${cs
            .map(c => {
              const i = rep(al, c),
                f = infoK(c.k),
                p = place(d, al, c);
              return `<tr class="${cls(c)}" ${data(c)} data-img="${esc(cimg(al, c))}"><td class="cc"><input type="checkbox" data-act="pick"${sel.has(cid(c)) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(nameK(c)))}"></td><td class="nr">${c.q}</td><td><button class="lnk" data-act="d-card">${esc(nameK(c))}</button>${nameK(c) !== c.n ? `<small>${esc(c.n)}</small>` : ''}${why(c) ? `<small class="bad">${esc(why(c))}</small>` : ''}</td><td class="nw">${pips(f?.mc)}</td><td>${esc((i && tr(i)?.t) || f?.t || '')}</td><td>${esc(i?.setn || '')}</td><td${p.s === 'miss' ? ' class="bad"' : ''}>${esc(p.t)}</td><td class="nr">${E(cprice(al, c))}</td></tr>`;
            })
            .join('')}</tbody>`,
      )
      .join('')}</table></div>`;
  return `<div class="cols">${secs
    .map(
      ([t, cs]) =>
        `<section class="sec">${secHead(t, cs)}${cs
          .map(c => {
            const p = place(d, al, c);
            return `<div class="dl${cls(c)}" ${data(c)} data-img="${esc(cimg(al, c))}"><input type="checkbox" data-act="pick"${sel.has(cid(c)) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(nameK(c)))}"><div class="stp"><button data-act="d-dec" aria-label="${$t('Retirer un {0}', esc(nameK(c)))}">−</button><b>${c.q}</b><button data-act="d-inc" aria-label="${$t('Ajouter un {0}', esc(nameK(c)))}">+</button></div><button class="lnk" data-act="d-card">${esc(nameK(c))}</button><span class="mc">${pips(infoK(c.k)?.mc)}</span><small${why(c) || p.s === 'miss' ? ' class="bad"' : ''}>${esc([why(c), p.t].filter(Boolean).join(' · '))}</small>${priceTag(al, c)}<select data-dz aria-label="${$t('Zone de {0}', esc(nameK(c)))}">${opt(ZONES, c.z)}</select></div>`;
          })
          .join('')}</section>`,
    )
    .join('')}</div>`;
}

/* Build tab: tick cards from the collection and the decklist follows. */
const inDeck = (d, k) =>
  sum(
    d.cards.filter(c => c.k === k && c.z !== 'maybe'),
    c => c.q,
  );
/* Why none of these copies is available. */
const takenBy = l =>
  [...new Set(l.flatMap(i => (i.lent ? [lentTo(i)] : usesOf(i).map(u => $t('Prise par {0}', u.deck.name)))))].join(
    ', ',
  );
function buildCtl(d, g) {
  const n = inDeck(d, g.key),
    have = g.qty,
    free = g.items.filter(i => freeOf(i, d) > 0),
    nFree = sum(free, i => freeOf(i, d)),
    bad = cardProblems(rulesK(g.key) ?? card(g.rep), d.format, label(FORMATS, d.format), deckColors(d));
  return `<div class="ctl${have && !nFree ? ' held' : ''}"><div class="stp${n ? '' : ' one'}">${n ? `<button data-act="b-dec" aria-label="${$t('Un de moins')}">−</button><b>${n}</b>` : ''}<button data-act="b-inc" aria-label="${n ? $t('Un de plus') : $t('Ajouter {0} au deck', esc(title(g.rep)))}">+</button></div><small class="${n > have ? 'bad' : ''}">${!have ? $t('Pas possédée') : !nFree ? esc(takenBy(g.items)) : n ? $t('sur {0}', N(nFree)) : `${esc(where({ items: free }))}${nFree > 1 ? `, ×${N(nFree)}` : ''}`}</small>${bad.length ? `<small class="bad">${esc(bad.join(', '))}</small>` : ''}${g.why ? `<small class="why">${g.why.map(esc).join('<br>')}</small>${n ? '' : `<button class="lnk" data-act="sug-hide" aria-label="${$t('Ne plus proposer {0}', esc(title(g.rep)))}">${$t('Écarter')}</button>`}` : ''}</div>`;
}
function buildTile(g) {
  const d = S.decks.get(deckId),
    n = inDeck(d, g.key),
    i = g.rep;
  if (!isPic())
    return `<div class="bl card${n ? ' on' : ''}" data-b="${esc(g.key)}" data-img="${esc(image(i))}"${g.why ? zoom(i) : ''}><button class="lnk" data-act="b-see">${esc(title(i))}</button><span class="mc">${pips(card(i).mc)}</span>${buildCtl(d, g)}</div>`;
  return `<article class="card${n ? ' on' : ''}" data-b="${esc(g.key)}"><button class="face" data-act="b-see"${zoom(i, !g.why)} aria-label="${$t('Détails de {0}', esc(title(i)))}">${pic(i)}</button>${hueOf(i)}<button class="lnk nm" data-act="b-see">${esc(title(i))}</button>${buildCtl(d, g)}</article>`;
}
let bGroups = [];
function buildList(d) {
  if (B.src === 'all') return (bGroups = B.res?.list ?? []);
  if (B.src === 'sug') {
    const ok = sugFilter(d);
    return (bGroups = B.sug.list.filter(g => ok(rulesK(g.key) ?? card(g.rep))));
  }
  if (!S.locations.has(B.loc)) B.loc = '';
  const search = compile(B.q),
    colored = inColors(B),
    first = new Set(),
    id = deckColors(d);
  let g = [
    ...groupBy(
      items().filter(i => !isToken(i) && (!B.loc || i.loc === B.loc)),
      keyOf,
    ),
  ].map(([key, it]) => ({ key, items: it, qty: sum(it, i => i.qty), rep: it[0] }));
  g = g.filter(x => {
    if (B.q.trim()) {
      const hit = x.items.map(i => [i, searchView(i)]).find(([, v]) => search.test(v));
      if (!hit) return false;
      x.rep = hit[0];
      if (search.inName(hit[1])) first.add(x);
    }
    const i = x.rep,
      c = card(i);
    if (B.free && !x.items.some(i => freeOf(i, d) > 0)) return false;
    if (B.type && mainType(i) !== B.type) return false;
    if (!colored(i)) return false;
    if (B.id && c.t && cardProblems(rulesK(x.key), d.format, '', id).length) return false;
    return true;
  });
  const s = {
    name: () => 0,
    cmc: (a, b) => (card(a.rep).cmc ?? 99) - (card(b.rep).cmc ?? 99),
    price: (a, b) => price(b.rep) - price(a.rep),
    rank: (a, b) => (card(a.rep).rk ?? 1e9) - (card(b.rep).rk ?? 1e9),
  }[B.sort];
  const hit = x => (first.has(x) ? 0 : 1);
  return (bGroups = g.sort((a, b) => hit(a) - hit(b) || s(a, b) || cmp(title(a.rep), title(b.rep))));
}
const bCount = d => {
  const p = played(d),
    t = groupBy(p, c => typeOfCard(infoK(c.k))),
    goal = goalSize(d);
  return `<b>${$t('{0}{1} cartes', N(deckSize(d)), goal ? ' / ' + goal : '')}</b>${[
    'Creature',
    'Instant',
    'Sorcery',
    'Artifact',
    'Enchantment',
    'Planeswalker',
    'Battle',
    'Land',
  ]
    .filter(k => t.has(k))
    .map(
      k =>
        `<span>${N(sum(t.get(k), c => c.q))} ${(sum(t.get(k), c => c.q) > 1 ? TYPES_PL[k] : label(TYPES, k)).toLowerCase()}</span>`,
    )
    .join('')}`;
};
/* Same filters, sent to Scryfall. */
function buildQuery(d) {
  const adv = compile(B.q).advanced,
    q = B.q.trim(),
    id = deckColors(d),
    col = colorQuery(B.col, B.colm),
    rest = [
      B.type && `t:${B.type.toLowerCase()}`,
      col,
      B.id && d.format !== 'casual' && `f:${d.format}`,
      B.id && id && `id<=${id.join('').toLowerCase() || 'c'}`,
    ]
      .filter(Boolean)
      .join(' ');
  return { q, adv, rest, empty: !q && !B.type && !col };
}
/* Looks for cards to add in all of Magic, owned or not. */
async function searchBuild() {
  const id = deckId,
    d = S.decks.get(id),
    b = B,
    { q, adv, rest, empty } = buildQuery(d),
    key = JSON.stringify([q, rest, b.sort]);
  if (b.src !== 'all' || b.res?.key === key) return;
  const old = b.res?.list ?? [];
  b.res = empty ? null : { key, list: old, loading: true, notes: '' };
  if (!empty) {
    const [order, more] = { name: ['name'], cmc: ['cmc'], price: ['eur', '&dir=desc'], rank: ['edhrec'] }[b.sort],
      run = (x, m = '') => searchScryfall([x, rest].filter(Boolean).join(' '), 'cards', order, (more || '') + m);
    let res;
    try {
      let r = await run(!q ? '' : adv ? (/\bor\b/i.test(q) ? `(${q})` : q) : nameQuery(q));
      if (!r.list.length && q && !adv)
        r = await run(`lang:any "${q.replace(/["\\]/g, ' ')}"`, '&include_multilingual=true');
      const list = [
        ...new Map(
          r.list.map(c => {
            const key = frontKey(c.n),
              own = ownedK(key);
            if (!cards.has(c.id)) seen.set(c.id, c);
            return [key, { key, items: own, qty: sum(own, i => i.qty), rep: own[0] ?? asItem(c) }];
          }),
        ).values(),
      ];
      res = { key, list, notes: resultNotes(r), total: r.total };
    } catch (e) {
      res = { key: '', list: [], notes: searchError(e) };
    }
    if (b.res?.key !== key) return; // A newer search replaced this one.
    b.res = res;
  }
  if (B === b && page === 'deck' && deckId === id && deckTab === 'build') {
    shown = 0;
    render();
  }
}
/* The deck next to the cards to choose from: one line per card, sorted by cost. */
function drawSide(d) {
  const al = allocate(d),
    chk = checkOf(d),
    land = c => typeOfCard(infoK(c.k)) === 'Land',
    zone = z => d.cards.filter(c => c.z === z),
    order = (a, b) => (infoK(a.k)?.cmc ?? 99) - (infoK(b.k)?.cmc ?? 99) || cmp(nameK(a), nameK(b));
  const row = c => {
    const i = infoK(c.k),
      why = (chk.by.get(cid(c)) || []).join(', '),
      p = place(d, al, c),
      art = cimg(al, c).replace('/normal/', '/art_crop/');
    return `<div class="sd${why ? ' ill' : ''}${p.s === 'miss' ? ' miss' : ''}" data-k="${esc(c.k)}" data-z="${c.z}" data-img="${esc(cimg(al, c))}"${why ? ` title="${esc(why)}"` : ''}>${art ? `<img src="${esc(art)}" alt="" loading="lazy">` : ''}<b class="cost">${!i?.t || land(c) ? '' : N(i.cmc)}</b><button class="lnk" data-act="d-card">${esc(nameK(c))}${why ? `<small>${esc(why)}</small>` : ''}</button><button data-act="s-dec" aria-label="${$t('Retirer un {0}', esc(nameK(c)))}">−</button><b class="n">${c.q}</b><button data-act="s-inc" aria-label="${$t('Ajouter un {0}', esc(nameK(c)))}">+</button></div>`;
  };
  const main = zone('main'),
    spells = played(d).filter(c => infoK(c.k)?.t && !land(c));
  const secs = [
    [$t('Commandant'), zone('cmd')],
    [$t('Sorts'), main.filter(c => !land(c))],
    [$t('Terrains'), main.filter(land)],
    [$t('Réserve'), zone('side')],
    [$t('Envisagées'), zone('maybe')],
  ].filter(x => x[1].length);
  $('#side-c').innerHTML = curve(spells.map(c => [infoK(c.k).cmc, c.q]));
  $('#side-b').innerHTML =
    secs
      .map(([t, cs]) => `<h3>${esc(t)} <span>${N(sum(cs, c => c.q))}</span></h3>${cs.sort(order).map(row).join('')}`)
      .join('') || `<p class="sub">${$t('Glisse une carte ici, ou touche + pour l’ajouter.')}</p>`;
}
let sideOpen = null; // Open next to the cards on a wide screen, folded above them on a small one.
function tabBuild(d, display) {
  const g = buildList(d),
    all = B.src === 'all',
    sug = B.src === 'sug',
    id = deckColors(d);
  feed = { list: g, tpl: buildTile };
  if (sug && !B.sug.busy && B.sug.basis != null && B.sug.basis !== sugBasis(d)) queueMicrotask(loadSug);
  sideOpen ??= matchMedia('(min-width: 861px)').matches;
  return `<div class="builder"><aside class="side"><details id="side"${sideOpen ? ' open' : ''}><summary class="bcount" id="bcount" data-more="${$t('Voir le deck')}" data-less="${$t('Replier')}">${bCount(d)}</summary><div id="side-c"></div><div id="side-b"></div></details>
  <div id="drops">${ZONES.filter(([z]) => z !== 'cmd' || d.format === 'commander')
    .map(([z, l]) => `<div data-drop="${z}">${esc(l)}</div>`)
    .join('')}</div></aside><div class="pool">
  <div class="tools">${seg(
    'b-src',
    [
      ['own', $t('Ma collection')],
      ['all', $t('Toutes les cartes')],
      ['sug', $t('Suggestions')],
    ],
    B.src,
    $t('Où chercher'),
  )}<span class="gap"></span>${display}</div>
  ${
    sug
      ? sugPanel(d)
      : `<div class="tools">${findBox('b-q', B.q, all ? $t('Chercher sur Scryfall') : $t('Chercher dans ta collection'), $t('Chercher une carte à ajouter'))}${manaBar('b-col', B.col)}</div>
  <div class="tools small">${colorModes(B, 'B')}<select id="b-type" data-b-f="type" aria-label="${$t('Type')}">${opt([['', $t('Tous les types')], ...TYPES.slice(1)], B.type)}</select>${all ? '' : `<select id="b-loc" data-b-f="loc" aria-label="${$t('Emplacement')}">${locOpts(B.loc, [['', $t('Partout')]])}</select>`}
  <select id="b-sort" data-b-f="sort" aria-label="${$t('Trier')}">${opt(
    [
      ['name', $t('Tri : nom')],
      ['cmc', $t('Tri : coût de mana')],
      ['price', $t('Tri : prix')],
      ['rank', $t('Tri : popularité')],
    ],
    B.sort,
  )}</select>
  ${d.format === 'casual' ? '' : tgl('b-id', B.id, $t('Légales seulement'), ` title="${id ? $t('Autorisées dans le format et dans les couleurs du commandant') : $t('Autorisées dans le format')}"`)}${all ? '' : tgl('b-free', B.free, $t('Libres seulement'), ` title="${$t('Sans celles qu’un autre deck monté utilise, ni celles que tu as prêtées')}"`)}</div>`
  }
  ${
    sug
      ? ''
      : all
        ? !B.res
          ? blank(
              'search',
              $t('Toutes les cartes de Magic'),
              $t('Tape un nom ou choisis un filtre, même pour une carte que tu n’as pas encore.'),
            )
          : B.res.loading
            ? BONES($t('Recherche…'))
            : B.res.notes || ''
        : searchNotes(compile(B.q))
  }${(!all && !sug) || g.length ? `<p class="sub">${sug ? '' : `${pl(g.length, 'carte différente', 'cartes différentes')}. `}${matchMedia('(hover:hover)').matches ? $t('Glisse une carte vers le deck, ou clique sur + pour l’ajouter.') : $t('Touche + pour ajouter une carte.')}</p>` : ''}
  ${g.length ? `<div class="${isPic() ? 'grid dg' : 'lines'} build" id="list"></div>` : sug || (all && (!B.res || B.res.loading || B.res.notes)) ? '' : blank('search', all ? $t('Aucune carte ne correspond') : $t('Rien de tel dans ta collection'), all ? $t('Retire un critère, ou vérifie l’orthographe.') : B.id && d.format !== 'casual' ? $t('Seules les cartes légales dans ce deck sont montrées.') : '', all ? '' : `<button data-act="b-src" data-k="all">${$t('Chercher dans toutes les cartes')}</button>`)}<div id="end"></div></div></div>`;
}
/* Redraws what depends on the decklist, without touching the cards to choose from. */
function refreshBuild(k) {
  const d = S.decks.get(deckId),
    g = bGroups.find(x => x.key === k),
    box = $$('[data-b]').find(x => x.dataset.b === k),
    n = inDeck(d, k);
  if (box && g) {
    box.classList.toggle('on', n > 0);
    $('.ctl', box).outerHTML = buildCtl(d, g);
  }
  $('#bcount').innerHTML = bCount(d);
  if (B.src === 'sug') {
    $('#balance').innerHTML = sugBalance(d);
    loadRoles(d)
      .then(() => $('#balance') && deckId === d.id && ($('#balance').innerHTML = sugBalance(S.decks.get(deckId))))
      .catch(() => {});
  }
  drawSide(d);
  $('#dsum').innerHTML = deckLine(d, allocate(d));
  $('#dwarn').innerHTML = deckWarnings(d, checkOf(d));
  $('#dtabs').innerHTML = deckTabs(d, allocate(d));
}
/* Whether two cards may lead a deck together. */
const canShare = (a, b) => {
  const [x, y] = [rulesK(a), rulesK(b)];
  return !!x?.t && !!y?.t && canPair(x, y);
};
/* Moves one copy of a card between zones of the deck. Without "from" it is added, without "to" it is removed. */
function moveCopy({ k, n, c }, from, to) {
  // A card found on Scryfall is only saved once it is used.
  if (c?.id && !cards.has(c.id)) saveCards([c]).catch(e => toast($t('Non enregistré : {0}', e.message)));
  const d = S.decks.get(deckId),
    cs = moveCard(d.cards, { k, n }, from, to, { canShare });
  if (cs === d.cards) {
    if (to === 'cmd' && from !== to) toast($t('{0} mène déjà ce deck', n));
    return;
  }
  // Another commander changes which cards are legal, hence the whole page.
  const quiet = deckTab === 'build' && from !== 'cmd' && to !== 'cmd';
  apply({ decks: { put: [{ ...d, cards: cs }] } }, cs.some(x => x.k === k) ? '' : $t('{0} retirée du deck', n), {
    quiet,
  });
  if (!quiet) return;
  refreshBuild(k);
  if (dlg.open && dlgRender) dlgRender();
}
/* The card behind an element of the Build tab, and its zone when it comes from the decklist. */
function builderCard(el) {
  const b = el.closest('[data-b]'),
    row = el.closest('.sd');
  if (b) {
    const g = bGroups.find(g => g.key === b.dataset.b);
    return g && { k: g.key, n: card(g.rep).n || g.rep.name, c: card(g.rep), z: null };
  }
  const c = row && S.decks.get(deckId).cards.find(c => c.k === row.dataset.k && c.z === row.dataset.z);
  return c ? { k: c.k, n: c.n, c: infoK(c.k), z: c.z } : null;
}

/* ---------- Suggestions ---------- */
/* Roles of the cards seen in decks, asked to Scryfall once a month. */
let roles = null;
function knownRoles() {
  if (roles) return roles;
  try {
    roles = JSON.parse(localStorage.getItem('roles'));
  } catch {}
  if (!roles?.k || Date.now() - roles.at > 30 * 864e5) roles = { at: Date.now(), k: {} };
  return roles;
}
const usualPages = new Map(), // commanders → EDHREC page, null when there is none
  roleCards = new Map(); // search → cards found
const commandersOf = d => d.cards.filter(c => c.z === 'cmd').map(c => infoK(c.k)?.n ?? c.n),
  usualKey = d => commandersOf(d).sort().join('|'),
  usualOf = d => (d.format === 'commander' && pref.edhrec !== '0' ? usualPages.get(usualKey(d)) : null),
  spellsOf = d => played(d).filter(c => infoK(c.k)?.t && typeOfCard(infoK(c.k)) !== 'Land'),
  goalOf = r => +(pref.goals?.[r.k] ?? r.goal),
  skipped = d => pref.skip?.[d.id] ?? [];
const deckThemes = d =>
  findThemes(
    d.cards.filter(c => c.z === 'main' && infoK(c.k)?.t).map(c => infoK(c.k)),
    d.cards.filter(c => c.z === 'cmd' && infoK(c.k)?.t).map(c => infoK(c.k)),
  );
/* How many cards of the deck fill each role. Only Commander has usual targets. */
function deckRoles(d) {
  if (d.format !== 'commander') return [];
  const { k } = knownRoles(),
    spells = spellsOf(d),
    // Until most of the deck has been looked up, a count would be wrong.
    unsure = spells.filter(c => !k[c.k]).length > spells.length / 4;
  return ROLES.map(r => ({
    ...r,
    goal: goalOf(r),
    unsure: unsure && r.k !== 'land',
    n:
      r.k === 'land'
        ? sum(
            played(d).filter(c => typeOfCard(infoK(c.k)) === 'Land'),
            c => c.q,
          )
        : sum(
            spells.filter(c => k[c.k]?.includes(r.k)),
            c => c.q,
          ),
  }));
}
async function loadRoles(d) {
  if (d.format !== 'commander') return;
  const known = knownRoles(),
    fresh = spellsOf(d).filter(c => !known.k[c.k]?.includes('*'));
  if (!fresh.length) return;
  const found = new Map(fresh.map(c => [c.k, ['*']])); // * : every role has been looked up
  for (const r of ROLES.filter(r => r.k !== 'land'))
    for (const q of nameQueries(
      r.q,
      fresh.map(c => infoK(c.k).n),
    ))
      for (const c of (await searchScryfall(q, 'cards')).list) found.get(frontKey(c.n))?.push(r.k);
  Object.assign(known.k, Object.fromEntries(found));
  try {
    localStorage.setItem('roles', JSON.stringify(known));
  } catch {}
}
async function loadUsual(d) {
  const names = commandersOf(d),
    key = usualKey(d);
  if (d.format !== 'commander' || pref.edhrec === '0' || !names.length || usualPages.has(key)) return;
  usualPages.set(key, await api('/api/edhrec?' + new URLSearchParams(names.map(n => ['commander', n]))));
}
/* The colors to stay in: those of the commander, else those of the cards chosen so far. null: no limit,
   undefined: the commander is not known yet. */
function sugColors(d) {
  if (d.format === 'commander' && commandersOf(d).length) return deckColors(d) ?? undefined;
  const s = new Set(spellsOf(d).flatMap(c => infoK(c.k).ci || []));
  return s.size ? [...'WUBRG'].filter(x => s.has(x)) : null;
}
const onlyLegal = d => B.id && d.format !== 'casual';
function sugFilter(d) {
  const colors = sugColors(d),
    legal = onlyLegal(d);
  return c => (!legal || colors !== undefined) && suggestible(c, d.format, colors, legal);
}
/* EDHREC only knows Commander decks. */
const usesEdhrec = d => pref.edhrec !== '0' && ['commander', 'casual'].includes(d.format),
  cardLinks = new Map(); // card → what EDHREC sees played with it, null when it does not know it
const seedsOf = d => pickSeeds([...new Map(spellsOf(d).map(c => [c.k, infoK(c.k)])).values()], deckThemes(d)),
  linksOf = d =>
    usesEdhrec(d)
      ? linkCards(
          seedsOf(d)
            .filter(c => cardLinks.get(c.n))
            .map(c => ({ seed: c.n, cards: cardLinks.get(c.n).cards })),
        )
      : new Map();
async function loadLinks(d) {
  if (!usesEdhrec(d)) return;
  const names = seedsOf(d)
    .map(c => c.n)
    .filter(n => !cardLinks.has(n));
  if (!names.length) return;
  const pages = await api('/api/edhrec?' + new URLSearchParams(names.map(n => ['card', n])));
  names.forEach((n, i) => cardLinks.set(n, pages[i]));
}
async function loadCombos(d) {
  const names = z =>
    d.cards
      .filter(c => z.includes(c.z) && typeOfCard(infoK(c.k)) !== '' && !/\bBasic\b/.test(infoK(c.k).t))
      .map(c => infoK(c.k).n);
  return api('/api/combos', { commanders: names(['cmd']), cards: names(['main']) });
}
/* The most played cards matching a search, in the format and the colors of the deck unless told otherwise. */
async function loadBest(d, q, pages) {
  const id = sugColors(d),
    query = [q, ...(onlyLegal(d) ? [`f:${d.format}`, id && `id<=${id.join('').toLowerCase() || 'c'}`] : [])]
      .filter(Boolean)
      .join(' ');
  if (!roleCards.has(query)) {
    const list = [];
    for (let n = 1; n <= pages; n++) {
      const r = await searchScryfall(query, 'cards', 'edhrec', `&page=${n}`);
      list.push(...r.list);
      if (list.length >= r.total || !r.list.length) break;
    }
    roleCards.set(query, list);
  }
  return roleCards.get(query);
}
async function loadNamed(names) {
  const missing = names.filter(n => !infoK(frontKey(n)) && !named.has(frontKey(n)));
  for (let k = 0; k < missing.length; k += 75) {
    // Scryfall only knows cards in two parts by the name of the first one.
    const got = await sf('/cards/collection', {
      identifiers: missing.slice(k, k + 75).map(n => ({ name: n.split(' // ')[0] })),
    });
    for (const c of (got?.data || []).map(compact)) named.set(frontKey(c.n), c);
  }
  return names.map(n => infoK(frontKey(n)) ?? named.get(frontKey(n))).filter(Boolean);
}
const named = new Map(); // Cards EDHREC mentions, by name
const LEN = 30; // Suggestions shown, for owned cards and for the others
const shortName = n => n.split(/,| \/\/ /)[0];
/* Ranks the cards worth adding, those already owned first, each with the reasons why. */
function rankCards(d, found, { theme, combos } = {}) {
  const page = usualOf(d),
    stats = new Map((page?.cards ?? []).map(c => [frontKey(c.n), c])),
    lead = commandersOf(d).map(shortName).join($t(' et ')),
    links = new Map([...linksOf(d)].map(([n, l]) => [frontKey(n), l])),
    pieces = new Map([...(combos ?? [])].map(([n, l]) => [frontKey(n), l])),
    ok = sugFilter(d),
    colors = commandersOf(d).length ? null : sugColors(d),
    skip = new Set([...skipped(d), ...d.cards.map(c => c.k)]),
    others = deckThemes(d).filter(t => t.k !== theme?.k),
    out = new Map();
  for (const c of found) {
    const key = frontKey(c.n);
    if (skip.has(key) || out.has(key)) continue;
    const rules = rulesK(key) ?? c;
    if (!ok(rules)) continue;
    const own = ownedK(key),
      e = stats.get(key),
      l = links.get(key),
      cs = pieces.get(key) ?? [],
      why = [];
    for (const x of cs.slice(0, 2))
      why.push(
        $t(
          'Combo avec {0}{1} : {2}',
          x.cards.filter(n => frontKey(n) !== key).join(' + '),
          x.also.length ? ` ${$t('(et {0})', x.also.join(', '))}` : '',
          x.gives.slice(0, 3).join(', '),
        ),
      );
    if (cs.length > 2) why.push($t('Et {0}', pl(cs.length - 2, 'autre combo', 'autres combos')));
    if (l) why.push($t('Souvent jouée avec {0}', l.seeds.slice(0, 2).map(shortName).join($t(' et '))));
    if (e) why.push($t('Dans {0} % des decks avec {1}', N(Math.round(e.rate * 100)), lead));
    if (e?.syn >= 0.1) why.push($t('Synergie +{0} %', N(Math.round(e.syn * 100))));
    if (!e && !l && !cs.length && d.format === 'commander' && c.rk)
      why.push(
        c.rk === 1 ? $t('La carte la plus jouée en Commander') : $t('{0}e carte la plus jouée en Commander', N(c.rk)),
      );
    const fits = others.filter(t => t.test(rules)).slice(0, 2);
    if (fits.length) why.push($t('Va aussi avec : {0}', fits.map(t => t.name).join(', ')));
    if (colors && (rules.ci || []).some(x => !colors.includes(x))) why.push($t('Hors des couleurs de tes cartes'));
    if (!own.length && c.eur != null) why.push(E(c.eur));
    if (!cards.has(c.id)) seen.set(c.id, c);
    out.set(key, {
      key,
      items: own,
      qty: sum(own, i => i.qty),
      rep: own[0] ?? asItem(c),
      why,
      eur: c.eur,
      score: score(c, e, l?.value) + 0.05 * fits.length + (cs.length ? Math.log10(1 + sum(cs, x => x.pop)) : 0),
    });
  }
  const best = [...out.values()].sort((a, b) => b.score - a.score || cmp(title(a.rep), title(b.rep)));
  return { own: best.filter(g => g.qty), rest: best.filter(g => !g.qty) };
}
const sugShown = ({ own, rest }) => [
  ...own.slice(0, LEN),
  ...(B.sug.own ? [] : rest.filter(g => !B.sug.max || (g.eur != null && g.eur <= +B.sug.max)).slice(0, LEN)),
];
let sugRun = 0;
/* What suggestions depend on, besides the cards of the deck: when it changes, they are made again. */
const sugBasis = d => [d.format, usualKey(d), deckColors(d)?.join(''), onlyLegal(d)].join('|');
/* Everything starts from the cards of the deck: fetches those that are not known yet. */
async function loadDeckCards(d) {
  const names = played(d)
    .filter(c => !infoK(c.k)?.t)
    .map(c => c.n);
  if (names.length) await saveCards(await loadNamed(names));
}
/* Fetches what is missing for the selected view, then shows it. The list stays put while cards are added. */
async function loadSug() {
  const b = B,
    id = deckId;
  if (b?.src !== 'sug' || page !== 'deck' || deckTab !== 'build') return;
  const run = ++sugRun,
    x = b.sug,
    deck = () => S.decks.get(id),
    live = () => run === sugRun && B === b && b.src === 'sug' && page === 'deck' && deckId === id && !!deck(),
    draw = () => live() && deckTab === 'build' && render(),
    busy = t => {
      x.busy = t;
      draw();
    };
  x.note = '';
  if (x.basis !== sugBasis(deck())) {
    x.basis = sugBasis(deck());
    x.all = null;
    x.list = [];
  }
  try {
    busy($t('Analyse du deck…'));
    await loadDeckCards(deck());
    if (!live()) return;
    x.basis = sugBasis(deck());
    try {
      await loadUsual(deck());
      await loadLinks(deck());
    } catch {
      x.note = $t('EDHREC est injoignable pour le moment : les suggestions s’appuient seulement sur Scryfall.');
    }
    if (!live()) return;
    await loadRoles(deck());
    if (!live()) return;
    const d = deck(),
      themes = deckThemes(d),
      usual = usualOf(d),
      list = deckRoles(d);
    const links = linksOf(d);
    if (onlyLegal(d) && sugColors(d) === undefined)
      x.note = $t(
        'Les couleurs de ton commandant sont introuvables pour le moment : impossible de savoir quelles cartes sont légales.',
      );
    const exists = v =>
      v === 'usual'
        ? !!usual?.cards.length
        : v === 'together'
          ? !!links.size
          : v === 'combos'
            ? !!spellsOf(d).length
            : v?.startsWith('theme:')
              ? themes.some(t => 'theme:' + t.k === v)
              : list.some(r => r.k === v);
    if (!exists(x.view))
      x.view = firstView({
        roles: list,
        themes,
        usual: !!usual?.cards.length,
        together: !!links.size,
        size: deckSize(d),
        spells: spellsOf(d).length,
      });
    if (!x.view) {
      x.all = null;
      x.list = [];
      return;
    }
    busy($t('Recherche de cartes…'));
    const theme = themes.find(t => 'theme:' + t.k === x.view);
    let found, combos;
    if (x.view === 'combos') {
      let r;
      try {
        r = await loadCombos(d);
      } catch {
        if (!live()) return;
        x.all = null;
        x.list = [];
        x.note = $t('Commander Spellbook est injoignable pour le moment. Réessaie dans un instant.');
        return;
      }
      const have = new Set(played(d).map(c => c.k));
      combos = missingPieces(r.near, n => have.has(frontKey(n)), commandersOf(d));
      x.have = r.have;
      const best = [...combos].sort((a, b) => sum(b[1], c => c.pop) - sum(a[1], c => c.pop));
      found = await loadNamed(best.slice(0, 225).map(([n]) => n));
    } else if (x.view === 'together')
      found = await loadNamed(
        [...links]
          .sort((a, b) => b[1].value - a[1].value)
          .slice(0, 150)
          .map(([n]) => n),
      );
    else if (x.view === 'usual')
      found = await loadNamed(
        [...usual.cards]
          .sort((a, b) => score({}, b) - score({}, a))
          .slice(0, 225)
          .map(c => c.n),
      );
    else if (theme) {
      const mine = [...new Set(items().map(keyOf))]
        .map(infoK)
        .filter(c => c?.t && theme.test(c) && typeOfCard(c) !== 'Land');
      found = [...mine, ...(await loadBest(d, theme.q, 2))];
    } else found = await loadBest(d, ROLES.find(r => r.k === x.view).q, 3);
    if (!live()) return;
    x.all = rankCards(deck(), found, { theme, combos });
    x.list = sugShown(x.all);
  } catch (e) {
    if (live()) {
      x.all = null;
      x.list = [];
      x.view = null;
      x.note = e.details
        ? $t('Scryfall n’a pas compris la recherche : {0}', e.details)
        : $t('Scryfall est injoignable pour le moment. Réessaie dans un instant.');
    }
  } finally {
    if (run === sugRun) x.busy = '';
    shown = 0;
    draw();
  }
}
/* What the deck has and lacks. Each line opens the cards that would help. */
function sugBalance(d) {
  const { view } = B.sug,
    usual = usualOf(d),
    btn = (k, html, cls = '') =>
      `<button data-act="sug-view" data-k="${esc(k)}" aria-pressed="${view === k}"${cls}>${html}</button>`;
  const list = deckRoles(d);
  return `${
    list.length
      ? `<div class="roles">${list
          .map(r =>
            btn(
              r.k,
              `<span>${esc(r.name)}</span><b>${r.unsure ? '?' : N(r.n)} / ${N(r.goal)}</b><progress max="${r.goal || 1}" value="${r.unsure ? 0 : Math.min(r.n, r.goal || 1)}"></progress>`,
              r.n < r.goal && !r.unsure ? ' class="low"' : '',
            ),
          )
          .join('')}</div>`
      : ''
  }<div class="row">${usual?.cards.length ? btn('usual', $t('Souvent jouées avec ce commandant')) : ''}${linksOf(d).size ? btn('together', $t('Souvent jouées avec tes cartes')) : ''}${spellsOf(d).length ? btn('combos', $t('Combos')) : ''}${deckThemes(
    d,
  )
    .map(t => btn('theme:' + t.k, $t('Thème : {0} ({1})', esc(t.name), N(t.n))))
    .join('')}</div>`;
}
function refilterSug() {
  B.sug.list = B.sug.all ? sugShown(B.sug.all) : [];
  shown = 0;
  render();
}
function sugPanel(d) {
  const x = B.sug,
    commander = d.format === 'commander',
    usual = usualOf(d),
    r = deckRoles(d).find(r => r.k === x.view),
    lead = d.cards.some(c => c.z === 'cmd'),
    skip = skipped(d).length,
    may = maybeCommanders(d),
    colors = sugColors(d);
  const text = r
    ? r.n < r.goal
      ? $t('Il manque environ {0} dans ce rôle pour atteindre ton objectif.', pl(r.goal - r.n, 'carte'))
      : $t('Ton objectif est atteint pour ce rôle.')
    : x.view === 'usual'
      ? $t('Les cartes les plus jouées avec ce commandant, et surtout celles qu’on ne voit pas ailleurs.')
      : x.view === 'together'
        ? $t('Les cartes que les autres joueurs associent le plus à celles de ton deck.')
        : x.view === 'combos'
          ? $t('Chacune de ces cartes complète un combo dont tu as déjà toutes les autres pièces.')
          : x.view
            ? $t('Des cartes qui vont dans le sens de ce que ton deck fait déjà.')
            : '';
  const notes = [
    x.note,
    !x.busy &&
      !x.view &&
      !x.note &&
      $t('Pas encore assez de cartes pour repérer un thème : il en faut environ 8 qui vont ensemble.'),
    usual &&
      usual.decks < 100 &&
      $t('Peu fiable : EDHREC ne connaît que {0} avec ce commandant.', pl(usual.decks, 'deck')),
  ].filter(Boolean);
  return `<div id="balance">${sugBalance(d)}</div>
  <div class="row sugopts">${tgl('sug-own', x.own, $t('Mes cartes seulement'))}${d.format === 'casual' ? '' : `<button class="tgl" data-act="b-id" aria-pressed="${B.id}" title="${$t('Autorisées dans le format et dans les couleurs du {0}. Sinon, les autres sont signalées en rouge.', lead && commander ? $t('commandant') : 'deck')}">${$t('Cartes légales seulement')}</button>`}<select id="sug-max" data-sug-max aria-label="${$t('Prix maximum')}">${opt(
    [['', $t('Tous les prix')], ...[1, 2, 5, 10, 20, 50].map(n => [String(n), $t('Jusqu’à {0} €', n)])],
    x.max,
  )}</select>${menu(
    $t('Options des suggestions'),
    `${commander || d.format === 'casual' ? tgl('sug-edhrec', pref.edhrec !== '0', $t('Utiliser EDHREC'), ` title="${$t('Envoie à EDHREC le nom du commandant et de dix cartes du deck au plus')}"`) : ''}${commander ? `<button data-act="sug-goals">${$t('Objectifs par rôle…')}</button>` : ''}${skip ? `<button data-act="sug-back">${$t('Revoir {0}', skip > 1 ? $t('les {0} cartes écartées', N(skip)) : $t('la carte écartée'))}</button>` : ''}`,
  )}</div>
  ${commander && !lead ? `<p class="sub">${$t('Sans commandant, je pars de tes cartes{0}.', colors ? ` ${$t('et de leurs couleurs : {0}', colors.map(c => label(COLORS, c).toLowerCase()).join(', '))}` : '')}${may.length ? $t(' Désigner un commandant :') : ''}</p>${may.length ? `<p class="row">${setCmdButtons(may)}</p>` : ''}` : ''}
  ${notes.map(n => `<p class="sub">${esc(n)}</p>`).join('')}
  ${x.busy ? BONES(esc(x.busy)) : `<p>${x.note && !x.list.length ? '' : esc(text)}${x.view && !x.list.length && !x.note ? $t(' Aucune carte à proposer avec ces filtres.') : ''}</p>`}
  ${
    x.view === 'combos' && !x.busy && x.have?.length
      ? `<details class="have"><summary>${$t('Déjà dans ton deck : {0}', pl(x.have.length, 'combo'))}</summary><ul>${x.have
          .slice(0, 50)
          .map(
            c =>
              `<li><a href="https://commanderspellbook.com/combo/${esc(c.id)}/" target="_blank" rel="noopener noreferrer">${esc(c.cards.join(' + '))}</a>${$t(' : ')}${esc(c.gives.join(', '))}</li>`,
          )
          .join('')}</ul></details>`
      : ''
  }
  ${x.view === 'combos' ? `<p class="sub">${$t('Combos :')} <a href="https://commanderspellbook.com" target="_blank" rel="noopener noreferrer">Commander Spellbook</a>${$t(', à qui la liste du deck est envoyée. Leurs effets sont en anglais.')}</p>` : commander ? `<p class="sub">${$t('Rôles et popularité : Scryfall.')}${usual ? ` ${$t('Decks avec ce commandant :')} <a href="https://edhrec.com/commanders/${esc(usual.slug)}" target="_blank" rel="noopener noreferrer">EDHREC</a>, ${pl(usual.decks, 'deck')}.` : ''}</p>` : ''}`;
}

const BUSY = '*';
/* Pick tab: checklist of the cards to take out of the boxes, as images or as a list. */
function tabPick(d, al, display) {
  // A row can be partly used by another deck: its two parts are ticked apart.
  const pick = [...al.values()].flatMap(a => [
      ...a.pick.map(([i, q]) => [i, q, i.id]),
      ...a.busy.map(([i, q]) => [i, q, i.id + BUSY]),
    ]),
    isBusy = x => x[2].endsWith(BUSY),
    n = sum(pick, x => x[1]),
    T = new Set(ticks[d.id] || []),
    out = outBox(d);
  if (!n && out) return out;
  if (!n)
    return d.loc
      ? blank('check', $t('Rien à déplacer'), $t('Tout ce que tu possèdes pour ce deck est déjà rangé avec lui.'))
      : blank(
          'box',
          $t('Aucune carte à sortir'),
          $t('Tu ne possèdes encore aucune carte de ce deck. L’onglet « Manquantes » en donne la liste d’achat.'),
        );
  const done = sum(pick, ([, q, t]) => (T.has(t) ? q : 0));
  return `${d.loc ? '' : `<p class="sub">${$t('Va de boîte en boîte et coche ce que tu sors. À la fin, les cartes cochées sont rangées dans un emplacement au nom du deck.')}</p>`}<div class="bcount"><b id="tk">${$t('{0} / {1} sorties', N(done), N(n))}</b><progress id="tkp" max="${n}" value="${done}" aria-hidden="true"></progress><button class="hot" data-act="d-picked">${d.loc ? $t('Ranger les cochées avec le deck') : $t('Monter le deck avec les cochées')}</button><button data-act="d-pickall">${$t('Tout cocher')}${pick.some(isBusy) ? $t(' sauf les autres decks') : ''}</button>${display}</div>
  ${[...groupBy(pick, x => x[0].loc + (isBusy(x) ? BUSY : '')).values()]
    .sort((a, b) => isBusy(a[0]) - isBusy(b[0]) || cmp(locName(a[0][0].loc), locName(b[0][0].loc)))
    .map(
      xs =>
        `<section class="sec wide"${isBusy(xs[0]) ? ' data-busy' : ''}><h3>${esc(locName(xs[0][0].loc))} <span>${N(sum(xs, x => x[1]))}</span>${isBusy(xs[0]) ? `<span class="tag">${$t('Utilisées par le deck {0}', esc(busyDeck(xs[0][0], d)))}</span><button class="all" data-act="d-picksec">${$t('Cocher')}</button>` : ''}</h3><div class="${isPic() ? 'grid dg' : 'lines'} picking">${xs
          .sort((a, b) => cmp(title(a[0]), title(b[0])))
          .map(([i, q, t]) =>
            isPic()
              ? `<label class="card tick" data-q="${q}"><span class="face">${pic(i)}</span>${hueOf(i)}<span class="ck"><input type="checkbox" data-pick="${esc(t)}|${q}"${T.has(t) ? ' checked' : ''}></span>${q > 1 ? `<span class="q">×${q}</span>` : ''}<b class="nm">${esc(title(i))}</b><small>${esc(i.setn)} ${esc(i.num)}</small></label>`
              : `<label class="pk" data-img="${esc(image(i))}"><input type="checkbox" data-pick="${esc(t)}|${q}"${T.has(t) ? ' checked' : ''}><span>${q > 1 ? q + ' × ' : ''}${esc(title(i))}</span><small>${esc(i.setn)} ${esc(i.num)}</small></label>`,
          )
          .join('')}</div></section>`,
    )
    .join('')}${out}`;
}
/* The other half of a change to an assembled deck: what must leave its box. */
function outBox(d) {
  const l = leftovers(d);
  if (!l.length) return '';
  return `<section class="sec wide" id="out"><h3>${$t('À ranger ailleurs')} <span>${N(countOf(l))}</span></h3><p class="row">${$t('Ces cartes sont encore avec le deck, mais plus dans sa liste.')}<button class="hot" data-act="d-tidy">${$t('Les ranger…')}</button><button data-act="d-keep">${$t('Les remettre dans la liste')}</button></p><div class="${isPic() ? 'grid dg' : 'lines'}">${l
    .map(([i, q]) =>
      isPic()
        ? `<article class="card" data-i="${esc(i.id)}"><button class="face" data-act="card-i" aria-label="${esc(title(i))}">${pic(i)}</button>${hueOf(i)}${q > 1 ? `<span class="q">×${q}</span>` : ''}<b class="nm">${esc(title(i))}</b><small>${homeText(i)}</small></article>`
        : `<div class="ml" data-i="${esc(i.id)}" data-img="${esc(image(i))}"><button class="lnk" data-act="card-i">${q > 1 ? q + ' × ' : ''}${esc(title(i))}</button><small>${homeText(i)}</small></div>`,
    )
    .join('')}</div></section>`;
}
/* Where a card stored with a deck comes from, if that place still exists. */
const homeOf = i => (i.home !== i.loc && S.locations.get(i.home)) || null,
  homeText = i => (homeOf(i) ? $t('vient de {0}', esc(homeOf(i).name)) : esc(i.setn));
const BACK = (n, total) =>
  n
    ? `<label class="opt"><input type="checkbox" name="back" checked><span>${n < total ? $t('Remettre d’où elles viennent les {0} dont l’app s’en souvient. Les autres vont dans l’emplacement choisi.', pl(n, 'carte')) : $t('Remettre chaque carte d’où elle vient.')}</span></label>`
    : '';
async function tidy() {
  const id = deckId,
    l = leftovers(S.decks.get(id)),
    n = countOf(l);
  const r = await askLoc(
    $t('Ranger {0}', pl(n, 'carte')),
    BACK(countOf(l.filter(([i]) => homeOf(i))), n),
    $t('Ranger'),
    true,
  );
  if (!r || !S.decks.has(id)) return;
  const m = merger(),
    k = putAway(leftovers(S.decks.get(id)), m, { back: r.back, loc: r.loc, boxes: boxes(), places: S.locations });
  apply(
    { ...(r.add && { locations: { put: [r.add] } }), ...m.patch },
    `${pl(k, 'carte')} ${k > 1 ? $t('rangées') : $t('rangée')}`,
  );
}
function tabMiss(d, al, display) {
  const M = [...al].filter(([, a]) => a.miss).map(([k, a]) => [d.cards.find(x => x.k === k), a.miss]);
  const row = (html, img, name, q, sub, act) =>
    isPic()
      ? `<article class="card" ${act}><button class="face" data-act="d-card" aria-label="${esc(name)}">${html}</button>${q > 1 ? `<span class="q">×${q}</span>` : ''}<b class="nm">${esc(name)}</b><small>${esc(sub)}</small></article>`
      : `<div class="ml" ${act} data-img="${esc(img)}"><button class="lnk" data-act="d-card">${q > 1 ? q + ' × ' : ''}${esc(name)}</button><small>${esc(sub)}</small></div>`;
  const cls = isPic() ? 'grid dg' : 'lines';
  return `${M.length ? `<div class="bcount"><b>${$t('{0} à acheter', pl(missOf(al), 'carte'))}</b><span>${$t('environ {0}, au prix du jour quand il est connu', E(missCost(al)))}</span><button class="hot" data-act="d-copymiss">${ico('copy')}${$t('Copier la liste d’achat')}</button>${display}</div><div class="${cls}">${M.map(([c, q]) => row(faceK(c), infoK(c.k)?.img || '', nameK(c), q, infoK(c.k)?.eur != null ? E(infoK(c.k).eur) : $t('Prix inconnu'), `data-k="${esc(c.k)}"`)).join('')}</div>` : blank('check', $t('Il ne te manque rien'), $t('Tu possèdes toutes les cartes de ce deck.'))}`;
}
const deckLine = (d, al) => {
  const n = deckSize(d),
    goal = goalSize(d),
    worth = sum(played(d), c => c.q * cprice(al, c));
  return `<span>${label(FORMATS, d.format)}</span><span${goal && n > goal && d.format === 'commander' ? ' class="bad"' : ''}><b>${N(n)}</b>${goal ? ` / ${goal}` : ''} ${n > 1 || goal ? $t('cartes') : $t('carte')}</span>${worth ? `<span title="${$t('Au prix du jour, cartes manquantes comprises')}">${E(worth)}</span>` : ''}${identity(d).length ? `<span>${dots(identity(d))}</span>` : ''}<span>${d.loc ? `${$t('Rangé dans')} <a href="#location-${esc(d.loc)}">${esc(locName(d.loc))}</a>` : $t('Deck virtuel')}</span>`;
};
function deckTabs(d, al) {
  const nPick = sum([...al.values()], a => countOf([...a.pick, ...a.busy])) + countOf(leftovers(d)),
    n = q => (q ? `<b class="badge">${N(q)}</b>` : '');
  return [
    ['deck', $t('Cartes')],
    ['build', $t('Construire')],
    ['pick', $t('À déplacer{0}', n(nPick))],
    ['missing', $t('Manquantes{0}', n(missOf(al)))],
    ['stats', $t('Analyse')],
  ]
    .map(([k, l]) => `<button role="tab" data-act="tab" data-k="${k}" aria-selected="${deckTab === k}">${l}</button>`)
    .join('');
}
/* Cards that could lead a Commander deck that has no commander yet. */
const maybeCommanders = d =>
    d.format === 'commander' && !d.cards.some(c => c.z === 'cmd')
      ? [...new Map(d.cards.map(c => [c.k, c])).values()].filter(c => infoK(c.k) && canBeCommander(infoK(c.k)))
      : [],
  setCmdButtons = l => l.map(c => `<button data-act="set-cmd" data-k="${esc(c.k)}">${esc(nameK(c))}</button>`).join('');
function pageDeck(id) {
  const d = S.decks.get(id);
  if (!d) {
    // Deleted, or its creation was undone
    $('#main').innerHTML = '';
    location.hash = '#decks';
    return;
  }
  B ??= B0();
  feed = null;
  units = [];
  const al = allocate(d),
    chk = checkOf(d),
    p = played(d);
  const spells = p.filter(c => infoK(c.k)?.t && typeOfCard(infoK(c.k)) !== 'Land'),
    lands = sum(
      p.filter(c => typeOfCard(infoK(c.k)) === 'Land'),
      c => c.q,
    ),
    nS = sum(spells, c => c.q),
    avg = nS ? sum(spells, c => c.q * infoK(c.k).cmc) / nS : 0;
  const leg = maybeCommanders(d),
    box =
      !d.loc && !pref.nobox?.[d.id] && deckTab !== 'build'
        ? likelyBox(d, [...S.decks.values()], items().filter(i => !isToken(i)), keyOf) // prettier-ignore
        : null;
  if (!d.cards.length && deckTab === 'deck') deckTab = 'build';
  if (!chk.problems.size && DF.bad) DF = { ...DF, bad: false };
  const cov = d.cards.find(c => c.z === 'cmd') || d.cards.find(c => typeOfCard(infoK(c.k)) !== 'Land'),
    typing = ['b-q', 'd-q'].includes(document.activeElement?.id) ? document.activeElement : null,
    act = typing && ['#' + typing.id, typing.selectionStart, typing.selectionEnd],
    sideY = $('#side-b')?.scrollTop,
    keep = shown;
  const hero = deckTab === 'deck' && isPic() && cov && cov === soloCmd(d),
    slim = deckTab === 'build', // While building, the room goes to the cards
    art = cov && !slim && artK(cov);

  const display = `${seg(
    'dview',
    deckTab === 'deck'
      ? DVIEWS
      : [
          ['grid', $t('Images'), 'grid'],
          ['list', $t('Liste'), 'list'],
        ],
    deckTab === 'deck' ? pref.dview : isPic() ? 'grid' : 'list',
    $t('Affichage'),
  )}${
    deckTab === 'deck' || isPic()
      ? menu(
          $t('Affichage'),
          `${deckTab === 'deck' ? `<label>${$t('Regrouper par')}<select id="p-dg" data-p="dgroup">${opt(DGROUPS, pref.dgroup)}</select></label><label>${$t('Trier par')}<select id="p-ds" data-p="dsort">${opt(DSORTS, pref.dsort)}</select></label>` : ''}${isPic() ? `<label>${$t('Taille des images')}<select id="p-dz" data-p="dsize">${opt(SIZES, pref.dsize)}</select></label>` : ''}`,
          { icon: 'filter', bare: deckTab !== 'deck', cls: 'form' },
        )
      : ''
  }`;
  const body =
    deckTab === 'build'
      ? tabBuild(d, display)
      : deckTab === 'pick'
        ? tabPick(d, al, display)
        : deckTab === 'missing'
          ? tabMiss(d, al, display)
          : deckTab === 'stats'
            ? nS
              ? `<section class="mini"><div><h3>${$t('Courbe de mana, moyenne {0}', N2(avg))}</h3>${curve(spells.map(c => [infoK(c.k).cmc, c.q]))}</div><div><h3>${$t('Types')}</h3>${bars([...groupBy(p, c => typeOfCard(infoK(c.k)))].map(([t, cs]) => [TYPES_PL[t], sum(cs, c => c.q)]).sort((a, b) => b[1] - a[1]))}<p class="sub">${$t('{0}. Valeur {1}.', pl(lands, 'terrain'), E(sum(p, c => c.q * cprice(al, c))))}</p></div><div><h3>${$t('Couleurs, hors terrains')}</h3>${bars(
                  COLORS.map(([k, n]) => [
                    n,
                    sum(
                      spells.filter(c => bucketC(infoK(c.k)) === k),
                      c => c.q,
                    ),
                    k,
                  ]).filter(x => x[1]),
                  N,
                  true,
                )}</div></section>${readyHtml(d)}`
              : blank(
                  'chart',
                  $t('Rien à analyser pour l’instant'),
                  $t('Ajoute des cartes : la courbe de mana, les types et les couleurs s’affichent ici.'),
                  `<button class="hot" data-act="tab" data-k="build">${$t('Ajouter des cartes')}</button>`,
                )
            : `<div class="tools dfind">${findBox('d-q', DF.q, $t('Chercher dans le deck'), $t('Chercher dans le deck'))}${chk.problems.size ? `<button data-act="d-bad" class="danger" aria-pressed="${DF.bad}">${ico('alert')}${$t('Illégales')}<b class="badge">${N(chk.problems.size)}</b></button>` : ''}${display}<button data-act="selmode" aria-pressed="${selMode}" title="${$t('Sélectionner des cartes pour les déplacer ou les retirer')}">${ico('select')}<span>${$t('Sélectionner')}</span></button></div>${searchNotes(compile(DF.q))}${leg.length ? `<p class="row ask">${ico('spark')}${$t('Qui mène ce deck ? {0}', setCmdButtons(leg))}</p>` : ''}${deckCards(d, al, chk)}`;
  $('#main').innerHTML =
    `<section class="dhead${slim ? ' slim' : ''}${art ? ' lit' : ''}">${art ? `<img class="art" src="${esc(art)}" alt="">` : ''}${cov && !slim ? `<div class="cov card${hero && sel.has(cid(cov)) ? ' on' : ''}${hero && chk.by.has(cid(cov)) ? ' ill' : ''}" ${hero ? `data-g="${esc(cid(cov))}" ` : ''}data-k="${esc(cov.k)}"><button class="face" data-act="d-card" aria-label="${esc(nameK(cov))}">${cface(al, cov)}${hero && chk.by.has(cid(cov)) ? '<span class="alert" aria-hidden="true">!</span>' : ''}</button>${hero ? ck(cid(cov), nameK(cov)) : ''}</div>` : ''}<div class="head"><a class="back" href="#decks">${ico('back')}${$t('Decks')}</a><h1>${esc(d.name)}</h1><p id="dsum">${deckLine(d, al)}</p></div>
  <div class="row">${slim ? '' : `<button class="hot" data-act="tab" data-k="build">${ico('plus')}${$t('Ajouter des cartes')}</button>`}<button data-act="${d.loc ? 'd-unmount' : 'd-mount'}" title="${d.loc ? $t('Rendre le deck virtuel et choisir où vont ses cartes') : $t('Rassembler les cartes du deck dans un emplacement')}">${ico('box')}${d.loc ? $t('Démonter') : $t('Monter le deck')}</button>${menu(
    $t('Autres actions'),
    `<button data-act="d-edit">${ico('edit')}${$t('Nom, format, rangement')}</button><button data-act="d-paste">${ico('paste')}${$t('Coller une liste')}</button><button data-act="d-copy">${ico('copy')}${$t('Copier la liste')}</button><hr><button class="danger" data-act="d-del">${ico('trash')}${$t('Supprimer le deck')}</button>`,
  )}</div>${strip(colorShares(mixOf(d)))}</section>
  <div class="tabs" role="tablist" id="dtabs">${deckTabs(d, al)}</div>${box ? `<p class="row ask">${ico('box')}<span>${$t('{0} de ce deck sont dans « {1} ». Est-ce là qu’il est rangé ?', pl(box.n, 'carte'), esc(locName(box.loc)))}</span><button data-act="d-isbox" data-id="${esc(box.loc)}">${$t('Oui, il est monté')}</button><button class="ghost" data-act="d-notbox">${$t('Non')}</button></p>` : ''}<div id="dwarn">${deckWarnings(d, chk)}</div><div id="tab" style="--w:${+pref.dsize || 180}px">${body}</div>`;
  document.title = d.name;
  if (feed) startFeed(Math.max(keep, STEP));
  if (deckTab === 'build') drawSide(d);
  if (sideY) $('#side-b')?.scrollTo(0, sideY);
  if (act && $(act[0])) {
    $(act[0]).focus();
    $(act[0]).setSelectionRange(act[1], act[2]);
  }
}
/* Physical copies of the cards selected in a deck: those stored with it, then those in boxes. */
const deckChosen = () => (S.decks.get(deckId)?.cards ?? []).filter(c => sel.has(cid(c)));
const deckPairs = () => copiesOf(allocate(S.decks.get(deckId)), deckChosen());
async function deckMove() {
  const p = deckPairs(),
    n = sum(p, x => x[1]);
  if (!n) return toast($t('Aucun exemplaire à déplacer : tu ne possèdes pas ces cartes'));
  const from = [...groupBy(p, x => x[0].loc)]
    .map(
      ([l, xs]) =>
        `${$t('{0} dans {1}', N(sum(xs, x => x[1])), esc(locName(l)))}${busyDeck(xs[0][0], S.decks.get(deckId)) ? ` ${$t('(deck {0})', esc(busyDeck(xs[0][0], S.decks.get(deckId))))}` : ''}`,
    )
    .join(', ');
  const r = await askLoc(
    $t('Déplacer {0}', pl(n, 'carte')),
    `<p>${$t('Actuellement : {0}.', from)}</p><label><input type="checkbox" name="off"> ${$t('Les retirer aussi de la liste du deck')}</label>`,
    $t('Déplacer'),
  );
  if (!r || !S.decks.has(deckId)) return;
  const m = merger(),
    k = sum(deckPairs(), ([i, q]) => m.move(i.id, q, storeAt(i, r.loc, boxes())));
  const d = S.decks.get(deckId),
    P = { ...(r.add && { locations: { put: [r.add] } }), ...m.patch };
  if (r.off) P.decks = { put: [{ ...d, cards: d.cards.filter(c => !sel.has(cid(c))) }] };
  if (!k && !r.off) return toast($t('Ces cartes y sont déjà'));
  sel.clear();
  apply(P, $t('{0} vers {1}', pl(k, 'carte'), r.add?.name ?? locName(r.loc)));
}
async function deckZone() {
  const r = await ask(
    $t('Changer de zone'),
    `<label>${$t('Zone')}<select name="z">${opt(ZONES, 'main')}</select></label>`,
    $t('Changer'),
  );
  if (!r || !S.decks.has(deckId)) return;
  const d = S.decks.get(deckId),
    cs = setZone(d.cards, sel, r.z, canShare);
  sel.clear();
  setDeck(d, cs, $t('Zone changée'));
}
function ticked() {
  const all = $$('[data-pick]'),
    on = all.filter(c => c.checked),
    q = l => sum(l, c => +c.dataset.pick.split('|')[1]);
  ticks[deckId] = on.map(c => c.dataset.pick.split('|')[0]);
  saveTicks();
  $('#tk').textContent = $t('{0} / {1} sorties', N(q(on)), N(q(all)));
  $('#tkp').value = q(on);
}
/* The entry of the deck behind a line of its list. */
const entry = ({ k, z }) => S.decks.get(deckId).cards.find(c => c.k === k && c.z === z);
const setDeck = (d, cs, msg) => apply({ decks: { put: [{ ...d, cards: cs }] } }, msg);
/* ---------- Shopping ---------- */
/* Everything there is to buy, for the decks and by choice. Nothing is saved but the wishes: a card leaves the list as
   soon as it is in the collection. */
let bought = new Set(); // Cards ticked
const SHOP_SORTS = [
  ['cheap', $t('Moins chères d’abord')],
  ['price', $t('Plus chères d’abord')],
  ['decks', $t('Utiles à plusieurs decks')],
  ['name', $t('Nom')],
];
const eurK = k => infoK(k)?.eur ?? null;
function shopList() {
  const all = [...S.decks.values()].sort((a, b) => cmp(a.name, b.name)),
    off = new Set(pref.shopOff),
    chosen = all.filter(d => !off.has(d.id)),
    list = shopping({ chosen, decks: all, owned: ownedK, price, wishes: [...S.wishes.values()], apart: !!pref.apart }),
    by = {
      cheap: (a, b) => (eurK(a.k) ?? 1e9) - (eurK(b.k) ?? 1e9),
      price: (a, b) => (eurK(b.k) ?? -1) - (eurK(a.k) ?? -1),
      decks: (a, b) => b.decks.length - a.decks.length || (eurK(a.k) ?? 1e9) - (eurK(b.k) ?? 1e9),
      name: () => 0,
    }[pref.shopSort ?? 'cheap'];
  return {
    decks: all
      .map(d => ({ d, al: allocate(d), on: !off.has(d.id) }))
      .map(x => ({ ...x, n: missOf(x.al), cost: missCost(x.al) }))
      .filter(x => x.n)
      .sort((a, b) => a.cost - b.cost),
    list: list.filter(x => x.wish || !isBasic(x.k, x.n)).sort((a, b) => by(a, b) || cmp(nameK(a), nameK(b))),
    basics: list.filter(x => !x.wish && isBasic(x.k, x.n)),
  };
}
function pageShop() {
  const { decks, list, basics } = shopList(),
    cost = l => sum(l, x => x.q * (eurK(x.k) ?? 0)),
    n = sum(list, x => x.q),
    keys = new Set(list.map(x => x.k));
  for (const k of bought) if (!keys.has(k)) bought.delete(k);
  const on = list.filter(x => bought.has(x.k)),
    nOn = sum(on, x => x.q),
    why = x =>
      [
        ...x.decks.map(({ deck }) => `<a href="#deck-${esc(deck.id)}">${esc(deck.name)}</a>`),
        ...(x.wish ? [$t('envie')] : []),
      ].join(', '),
    since = x => {
      const now = eurK(x.k),
        was = x.wish?.price;
      return was && now != null && Math.abs(now - was) >= Math.max(0.2, was * 0.1)
        ? ` <span class="${now < was ? 'down' : 'up'}">${now < was ? '▼' : '▲'} ${E(Math.abs(now - was))}</span>`
        : '';
    };
  document.title = $t('Achats');
  $('#main').innerHTML = `${head(
    colorShares(list.map(x => [infoK(x.k)?.ci, x.q])),
    'shop',
    `<h1>${$t('Achats')}</h1><p>${n ? `${pl(n, 'carte')} · <b class="eur">${$t('environ {0}', E(cost(list)))}</b>` : $t('Ce qui manque à tes decks, et ce dont tu as envie')}</p>`,
    `<button data-act="shop-add">${ico('plus')}${$t('Ajouter une envie')}</button>`,
  )}
  ${
    decks.length
      ? `<section class="for"><h2 class="hid">${$t('Pour quels decks ?')}</h2><div class="row">${decks
          .map(
            ({ d, n, cost, on }) =>
              `<button class="tgl" data-act="shop-deck" data-id="${esc(d.id)}" aria-pressed="${on}"><span>${esc(d.name)}<small>${pl(n, 'manquante')} · ${E(cost)}</small></span></button>`,
          )
          .join('')}</div></section>`
      : ''
  }
  ${
    list.length || basics.length || decks.length
      ? `<div class="tools"><select data-p="shopSort" aria-label="${$t('Trier par')}">${opt(SHOP_SORTS, pref.shopSort ?? 'cheap')}</select>${S.decks.size > 1 ? tgl('shop-apart', pref.apart, $t('Un exemplaire par deck'), ` title="${$t('Pour garder tous tes decks montés en même temps. Sinon, une même carte sert à plusieurs decks, à tour de rôle.')}"`) : ''}</div>`
      : ''
  }
  ${
    list.length
      ? `<div class="bcount"><b>${on.length ? $t('{0} : {1}', pl(nOn, 'carte cochée', 'cartes cochées'), E(cost(on))) : $t('Coche ce que tu commandes ou reçois')}</b><button data-act="shop-all">${on.length === list.length ? $t('Tout décocher') : $t('Tout cocher')}</button><button data-act="shop-copy">${ico('copy')}${$t('Copier pour Cardmarket')}</button><button class="hot" data-act="shop-got"${on.length ? '' : ' disabled'}>${ico('check')}${$t('Je les ai reçues')}</button></div>
  <div class="grid picking" id="list">${list
    .map(
      x =>
        `<article class="card${bought.has(x.k) ? ' on' : ''}" data-k="${esc(x.k)}"><button class="face" data-act="d-card" aria-label="${esc(nameK(x))}"${infoK(x.k)?.img ? ` data-zoom="${esc(infoK(x.k).img)}" data-late` : ''}>${faceK(x)}</button>${hue(infoK(x.k)?.ci)}<label class="ck"><input type="checkbox" data-shop="${esc(x.k)}"${bought.has(x.k) ? ' checked' : ''} aria-label="${$t('Sélectionner {0}', esc(nameK(x)))}"></label>${x.q > 1 ? `<span class="q">×${N(x.q)}</span>` : ''}<b class="nm">${esc(nameK(x))}</b><small class="eur">${eurK(x.k) != null ? E(eurK(x.k)) : $t('Prix inconnu')}${since(x)}</small><small>${why(x)}</small></article>`,
    )
    .join('')}</div>`
      : blank(
          'cart',
          decks.length ? $t('Rien à acheter pour ces decks') : $t('Rien à acheter'),
          decks.length
            ? $t('Choisis au moins un deck ci-dessus, ou ajoute une envie.')
            : S.decks.size
              ? $t(
                  'Tes decks ont tout ce qu’il leur faut. Une carte te tente ? Note-la ici : tu verras si son prix baisse.',
                )
              : $t(
                  'Les cartes qui manquent à tes decks apparaissent ici toutes seules. Tu peux aussi noter celles qui te tentent.',
                ),
          `<button class="hot" data-act="shop-add">${ico('plus')}${$t('Ajouter une envie')}</button>${S.decks.size ? '' : `<button data-act="new-deck">${$t('Nouveau deck')}</button>`}`,
        )
  }
  ${basics.length ? `<p class="sub">${$t('Terrains de base à prévoir, non comptés : {0}.', basics.map(x => `${N(x.q)} ${esc(nameK(x))}`).join(', '))}</p>` : ''}`;
}
/* Cards that arrived: each deck that is assembled gets what it was waiting for, the rest goes to one place. */
async function shopGot() {
  // A deck restored or shared may hold cards whose details were never needed so far
  const unknown = shopList().list.filter(x => bought.has(x.k) && !infoK(x.k)?.id);
  if (unknown.length) await readCards(unknown.map(x => `1 ${x.n}`).join('\n')).catch(() => {});
  const chosen = () => shopList().list.filter(x => bought.has(x.k) && infoK(x.k)?.id),
    l = chosen(),
    n = sum(l, x => x.q),
    waiting = l.some(x => x.decks.some(({ deck }) => deck.loc));
  if (!n) return toast($t('Scryfall est injoignable pour le moment. Réessaie dans un instant.'));
  const r = await askLoc(
    $t('Ajouter {0} à ma collection', pl(n, 'carte')),
    `${waiting ? `<label class="opt"><input type="checkbox" name="decks" checked><span>${$t('Ranger directement avec leur deck celles qu’un deck monté attend')}</span></label>` : ''}${LANG_COND()}<p class="sub">${$t('L’édition est celle que propose Scryfall. Si la tienne est différente, corrige-la depuis la fiche de la carte, onglet « Impressions ».')}</p>`,
    $t('Ajouter'),
  );
  if (!r) return;
  const m = merger(),
    got = chosen();
  for (const x of got) {
    let left = x.q;
    const put = (loc, q) => {
      left -= m.add(rowOf(infoK(x.k), { ...r, loc }), Math.min(left, q));
    };
    if (r.decks) for (const { deck, q } of x.decks) if (deck.loc) put(deck.loc, q);
    put(r.loc, left);
  }
  bought = new Set();
  apply(
    {
      ...(r.add && { locations: { put: [r.add] } }),
      ...m.patch,
      ...crossOut(got.map(x => ({ k: x.k, q: x.q }))),
    },
    pl(n, 'carte ajoutée', 'cartes ajoutées'),
  );
  sync();
}

/* ---------- Getting ready to play ---------- */
let hand = null; // { id, of: the list it was drawn from, pile, n: cards drawn }
function newHand(d) {
  const main = d.cards.filter(c => c.z === 'main');
  hand = { id: d.id, of: d.cards, pile: shuffle(main, Math.random), n: 7 };
}
function handHtml(d) {
  if (hand?.id !== d.id || hand.of !== d.cards) newHand(d);
  const l = hand.pile.slice(0, hand.n),
    lands = l.filter(c => typeOfCard(infoK(c.k)) === 'Land').length;
  return `<h2>${$t('Main de départ')}</h2><p class="row"><span>${pl(lands, 'terrain')}, ${pl(l.length - lands, 'sort')}</span><button data-act="hand-new">${ico('flip')}${$t('Nouvelle main')}</button><button data-act="hand-draw"${hand.n < hand.pile.length ? '' : ' disabled'}>${$t('Piocher')}</button></p><div class="hand">${l.map(c => `<article class="card" data-k="${esc(c.k)}"><button class="face" data-act="d-card" aria-label="${esc(nameK(c))}">${faceK(c, true)}</button></article>`).join('')}</div>`;
}
function readyHtml(d) {
  const p = played(d),
    changers = p.filter(c => infoK(c.k)?.fl?.includes('gamechanger')),
    b = bracketOf(changers.length),
    tokens = tokensOf(
      [...new Map(p.map(c => [c.k, c])).values()].map(c => ({ card: nameK(c), tokens: infoK(c.k)?.tk })),
    ),
    mine = groupBy(items().filter(isToken), i => frontKey(i.name)),
    link = c => `<button class="lnk" data-act="d-find" data-c="${esc(cid(c))}">${esc(nameK(c))}</button>`;
  return `${
    d.format === 'commander'
      ? `<section class="ready"><h2>${b === 1 ? $t('Aucun Game Changer') : $t('Bracket {0} au minimum', b)}</h2><p>${
          b === 1
            ? $t('Rien n’empêche ce deck de se jouer en bracket 1 ou 2.')
            : `${pl(changers.length, 'Game Changer', 'Game Changers')}${$t(' : ')}${changers.map(link).join(', ')}.`
        }</p><p class="sub">${$t('L’app ne regarde que la liste officielle des Game Changers. Combos à deux cartes, tours supplémentaires et destruction de terrains comptent aussi : parles-en à ta table.')}</p></section>`
      : ''
  }<section class="ready" id="hand">${handHtml(d)}</section>${
    tokens.length
      ? `<section class="ready"><h2>${$t('Jetons à emporter')}</h2><div class="lines">${tokens
          .map(t => {
            const l = mine.get(frontKey(t.n)) ?? [];
            return `<div class="ml"><span><b>${esc(t.n)}</b> <small>${esc(t.by.slice(0, 3).join(', '))}${t.by.length > 3 ? ` ${$t('et {0} de plus', N(t.by.length - 3))}` : ''}</small></span><small>${l.length ? `×${N(sum(l, i => i.qty))}, ${esc(where({ items: l }))}` : $t('Pas dans ta collection')}</small></div>`;
          })
          .join('')}</div></section>`
      : ''
  }`;
}

/* ---------- Prices over time ---------- */
let past = null; // { days, past }, see /api/history
async function loadHistory() {
  try {
    past = await api('/api/history?today=' + today());
    if (page === 'stats' && $('#worth')) $('#worth').innerHTML = worthHtml();
  } catch {}
}
/* Notes what the collection is worth today, once its prices are those of the day. */
let noted = '';
async function noteDay() {
  const fresh = items().every(
    i => !i.sid || cards.get(i.sid)?.nf || Date.now() - (cards.get(i.sid)?.at ?? 0) < 36 * 36e5,
  );
  if (!S.items.size || !fresh || noted === today() + S.rev) return;
  noted = today() + S.rev;
  await api('/api/history', [dayOf(items(), price, today())]).catch(() => {});
  if (page === 'stats') loadHistory();
}
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + E(Math.abs(v));
const DAY_X = d => Date.parse(d + 'T00:00:00Z') / 864e5;
function worthHtml() {
  if (!past?.days.length) return '';
  const { days } = past,
    { total, moves } = priceMoves(items(), price, past.past?.prices),
    row = m =>
      `<div class="ml" data-i="${esc(m.item.id)}" data-img="${esc(image(m.item))}"><button class="lnk" data-act="card-i">${m.qty > 1 ? m.qty + ' × ' : ''}${esc(title(m.item))}</button><small>${E(m.from)} → ${E(m.to)}</small><b class="${m.to > m.from ? 'up' : 'down'}">${m.to > m.from ? '▲' : '▼'} ${Math.round((Math.abs(m.to - m.from) / m.from) * 100)}${$t(' %')}</b></div>`,
    list = (t, l) => (l.length ? `<section><h2>${t}</h2>${l.slice(0, 6).map(row).join('')}</section>` : '');
  return `<section class="worth"><h2>${$t('Valeur de ta collection')}</h2>${
    days.length < 2
      ? `<p>${$t('Le suivi commence aujourd’hui, à {0}. Rouvre l’app un autre jour : tu verras la courbe et les cartes dont le prix bouge.', E(days[0].worth))}</p>`
      : `${past.past ? `<p>${$t('Depuis le {0}, les prix ont changé la valeur de tes cartes de {1}.', D(past.past.day), `<b class="${total < 0 ? 'down' : 'up'}">${signed(total)}</b>`)}</p>` : ''}${worthChart(days)}`
  }</section>${moves.length ? `<div class="panels moves">${list($t('En hausse'), moves.filter(m => m.to > m.from))}${list($t('En baisse'), moves.filter(m => m.to < m.from))}</div>` : ''}`; // prettier-ignore
}
/* One line: its color is that of prices everywhere in the app, its values are read on hover or in the table. */
function worthChart(days) {
  const W = 900,
    H = 190,
    x0 = DAY_X(days[0].day),
    span = Math.max(1, DAY_X(days.at(-1).day) - x0),
    lo = Math.min(...days.map(d => d.worth)),
    hi = Math.max(...days.map(d => d.worth)),
    pad = Math.max((hi - lo) * 0.15, hi * 0.01, 0.5),
    x = d => ((DAY_X(d.day) - x0) / span) * W,
    y = v => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
  const pts = days.map(d => `${x(d).toFixed(1)},${y(d.worth).toFixed(1)}`);
  return `<figure class="line"><div class="plot" data-days><span class="hi">${E(hi)}</span><span class="lo">${E(lo)}</span><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${$t('Valeur de la collection, de {0} à {1}', E(days[0].worth), E(days.at(-1).worth))}"><path class="ref" d="M0 ${y(hi)}H${W}M0 ${y(lo)}H${W}"/><polyline points="${pts.join(' ')}"/></svg><i class="cur" hidden></i><b class="tip" hidden></b></div><figcaption><span>${D(days[0].day)}</span><span>${D(days.at(-1).day)}</span></figcaption></figure>
  <details><summary>${$t('Voir les valeurs')}</summary><div class="scroll"><table><thead><tr><th>${$t('Jour')}</th><th class="nr">${$t('Valeur')}</th><th class="nr">${$t('Cartes')}</th></tr></thead><tbody>${[...days].reverse().slice(0, 90).map(d => `<tr><td>${D(d.day)}</td><td class="nr">${E(d.worth)}</td><td class="nr">${N(d.copies)}</td></tr>`).join('')}</tbody></table></div></details>`; // prettier-ignore
}
document.addEventListener('pointermove', e => {
  const plot = e.target.closest?.('[data-days]');
  if (!plot) return void $$('.plot :is(.cur, .tip)').forEach(x => (x.hidden = true));
  const { days } = past,
    box = plot.getBoundingClientRect(),
    x0 = DAY_X(days[0].day),
    span = Math.max(1, DAY_X(days.at(-1).day) - x0),
    at = d => (DAY_X(d.day) - x0) / span,
    p = (e.clientX - box.left) / box.width,
    d = days.reduce((a, b) => (Math.abs(at(b) - p) < Math.abs(at(a) - p) ? b : a)),
    [cur, tip] = [$('.cur', plot), $('.tip', plot)];
  cur.hidden = tip.hidden = false;
  cur.style.left = at(d) * 100 + '%';
  tip.textContent = `${D(d.day)} · ${E(d.worth)}`;
  tip.style.left = `clamp(0px, calc(${at(d) * 100}% - ${tip.offsetWidth / 2}px), calc(100% - ${tip.offsetWidth}px))`;
});

/* ---------- Finding anything ---------- */
/* One field for the cards owned, the decks, the locations and what can be done, from any page. */
let goList = [],
  goAll = [],
  goOn = 0;
const spread = l =>
  [...groupBy(l, i => i.loc + '|' + (i.lent || '')).values()]
    .map(
      g =>
        `${sum(g, i => i.qty) > 1 || l.length > 1 ? `${N(sum(g, i => i.qty))} ` : ''}${g[0].lent ? lentTo(g[0]) : locName(g[0].loc)}`,
    ) // prettier-ignore
    .join(', ');
function quickFind() {
  const act = (text, icon, run) => ({ names: [text], text, icon, run }),
    to = h => () => (location.hash = h);
  goAll = [
    ...[...S.decks.values()].map(d => ({
      ...act(d.name, 'deck', to('#deck-' + d.id)),
      sub: `${label(FORMATS, d.format)} · ${d.loc ? locName(d.loc) : $t('virtuel')}`,
    })),
    ...locs().map(l => ({
      ...act(l.name, 'box', to('#location-' + l.id)),
      sub: pl(sum(items().filter(i => i.loc === l.id), i => i.qty), 'carte'), // prettier-ignore
    })),
    act($t('Ajouter une carte'), 'plus', () => addDlg()),
    act($t('Importer un fichier CSV'), 'import', () => ACT.import()),
    act($t('Nouveau deck'), 'deck', () => newDeck()),
    act($t('Nouvel emplacement'), 'box', () => ACT['new-loc']()),
    act($t('Achats'), 'cart', to('#shop')),
    act($t('Statistiques'), 'chart', to('#stats')),
    act($t('Réglages'), 'gear', settings),
    ...(APP.network ? [act($t('Ouvrir sur mon téléphone'), 'phone', phoneDlg)] : []),
    ...[...groupBy(items(), keyOf).values()].map(l => ({
      names: [title(l[0]), l[0].name],
      text: title(l[0]),
      i: l[0],
      l,
      run: () => cardDlg(l[0]),
    })),
  ];
  dlgRender = null;
  dlgCard = null;
  openDlg(
    `<h2 class="hid">${$t('Tout chercher')}</h2><div class="find">${ico('search')}<input id="go-q" type="search" placeholder="${$t('Une carte, un deck, un emplacement, une action…')}" aria-label="${$t('Tout chercher')}" role="combobox" aria-expanded="true" aria-controls="go-l" autocomplete="off" spellcheck="false"></div><div id="go-l" role="listbox" aria-label="${$t('Résultats')}"></div>`,
    'go-dlg',
  );
  drawGo();
  $('#go-q').focus();
}
function drawGo() {
  const q = $('#go-q').value.trim();
  goList = q ? findByName(q, goAll, 9) : goAll.filter(x => !x.i).slice(0, 9);
  if (q.length > 1)
    goList.push({
      text: $t('Chercher « {0} » parmi toutes les cartes de Magic', q),
      icon: 'search',
      run: () => addDlg(q),
    });
  goOn = 0;
  $('#go-l').innerHTML = goList
    .map((x, n) => {
      const free = x.l && sum(x.l, i => freeOf(i)),
        used = x.l && [...new Set(x.l.flatMap(i => usesOf(i).map(u => u.deck.name)))];
      return `<button role="option" id="go-${n}" tabindex="-1" data-act="go" data-n="${n}">${x.i && image(x.i) ? `<img src="${esc(image(x.i).replace('/normal/', '/small/'))}" alt="">` : ico(x.icon ?? 'cards')}<span><b>${esc(x.text)}</b><small>${esc(x.l ? spread(x.l) : (x.sub ?? ''))}</small></span>${used?.length ? `<small class="end">${free ? pl(free, 'libre') : $t('Prise par {0}', esc(used.join(', ')))}</small>` : ''}</button>`;
    })
    .join('');
  markGo();
}
function markGo() {
  $$('#go-l [role=option]').forEach((x, n) => x.setAttribute('aria-selected', n === goOn));
  $('#go-q').setAttribute('aria-activedescendant', 'go-' + goOn);
  $('#go-' + goOn)?.scrollIntoView({ block: 'nearest' });
}
function runGo(n) {
  const x = goList[n];
  if (!x) return;
  dlg.close();
  x.run();
}

/* ---------- Statistics ---------- */
const bars = (rows, f = N, dots) => {
  const max = Math.max(...rows.map(r => r[1]), 1);
  return `<div class="bars">${rows.map(([l, v, k, tip]) => `<div class="b" title="${esc(tip || `${l}${$t(' : ')}${f(v)}`)}"><span>${esc(l)}</span><span class="t"><i${dots ? ` data-c="${k}"` : ''} style="width:${((v / max) * 100).toFixed(2)}%"></i></span><b>${f(v)}</b></div>`).join('')}</div>`;
};
function curve(list) {
  const c = Array(8).fill(0);
  list.forEach(([m, q]) => {
    c[Math.min(7, Math.floor(m))] += q;
  });
  const max = Math.max(...c, 1);
  return `<div class="curve">${c.map((v, i) => `<div title="${$t('Coût {0} : {1}', i === 7 ? $t('7 ou plus') : i, pl(v, 'carte'))}"><b>${v ? N(v) : ''}</b><i style="height:${((v / max) * 100).toFixed(1)}%"></i><span>${i === 7 ? '7+' : i}</span></div>`).join('')}</div>`;
}
function pageStats() {
  if (!S.items.size) return empty();
  const all = items(),
    real = all.filter(i => !isToken(i)),
    Q = l => sum(l, i => i.qty),
    V = l => sum(l, i => i.qty * price(i)),
    total = Q(all),
    val = V(all),
    scan = sum(all, i => i.qty * (i.price ?? 0));
  const known = real.filter(i => card(i).t),
    byVal = [...all].sort((a, b) => price(b) - price(a));
  let acc = 0,
    half = 0;
  for (const i of byVal)
    for (let q = 0; q < i.qty && acc < val / 2; q++) {
      acc += price(i);
      half++;
    }
  const names = groupBy(real, keyOf),
    extra = sum([...names], ([, g]) =>
      /Basic/.test(card(g[0]).t || '') || /^(Plains|Island|Swamp|Mountain|Forest)$/.test(g[0].name)
        ? 0
        : Math.max(0, Q(g) - 4),
    );
  const cnt = (f, L) => {
    const g = groupBy(known, f);
    return L.map(([k, n]) => [n, Q(g.get(k) || []), k]).filter(x => x[1]);
  };
  const sets = [...groupBy(real, i => i.setc)].map(([code, g]) => {
    const s = SETS.d?.[code.toLowerCase()],
      own = new Set(g.filter(i => !s || !/^\d+$/.test(i.num) || +i.num <= s[0]).map(i => i.num)).size;
    return { n: g[0].setn, q: Q(g), own, size: s?.[0], code };
  });
  const comp = sets
      .filter(s => s.size)
      .sort((a, b) => b.own / b.size - a.own / a.size)
      .slice(0, 10),
    bySet = [...sets].sort((a, b) => b.q - a.q).slice(0, 10);
  const spells = [...names]
    .map(([k, g]) => ({ k, c: card(g[0]) }))
    .filter(x => x.c.t && typeOfCard(x.c) !== 'Land' && x.c.leg?.includes('commander'));
  const cmds = [...names]
    .map(([k, g]) => ({ i: g[0], c: card(g[0]), k }))
    .filter(
      x =>
        /Legendary/.test(x.c.t || '') &&
        /Creature/.test((x.c.t || '').split(' // ')[0]) &&
        x.c.leg?.includes('commander'),
    )
    .map(x => ({ ...x, n: spells.filter(s => s.k !== x.k && s.c.ci.every(y => x.c.ci.includes(y))).length }))
    .sort((a, b) => b.n - a.n || cmp(title(a.i), title(b.i)));
  const top = [...groupBy(all, i => printingKey(i) + '|' + i.foil).values()]
      .map(g => g[0])
      .sort((a, b) => price(b) - price(a))
      .slice(0, 12),
    dup = [...names]
      .filter(([, g]) => !/^(Plains|Island|Swamp|Mountain|Forest)$/.test(g[0].name))
      .map(([k, g]) => [title(g[0]), Q(g), k])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  const wait =
    known.length < real.length
      ? `<p class="sub">${$t('Couleurs, coûts et types portent sur {0} : Scryfall n’a pas encore renseigné les autres.', pl(Q(known), 'carte'))}</p>`
      : '';
  const fig = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  document.title = $t('Statistiques');
  $('#main').innerHTML =
    `<section class="lead"><div><h1>${half ? $t('La moitié de la valeur tient dans {0} sur {1}', pl(half, 'carte'), N(total)) : pl(total, 'carte')}</h1>
  <div class="figs">${fig(E(val), $t('valeur actuelle'))}${fig(E(scan), $t('valeur aux prix du scan'))}${fig(N(names.size), $t('noms différents'))}${fig(N(sets.length), $t('éditions, hors jetons'))}${fig(N(extra), $t('copies au-delà de 4, hors terrains de base'))}</div></div>
  ${rose(sharesOf(all), (k, v) => `${label(COLORS, k)}${$t(' : ')}${N(Math.round(v * 100))}${$t(' %')}`)}</section>
  <div id="worth">${worthHtml()}</div>
  <section class="top"><h2>${$t('Tes cartes les plus chères')}</h2><div class="strip">${top.map(i => `<article class="card" data-i="${esc(i.id)}"><button class="face" data-act="card-i" aria-label="${esc(title(i))}">${pic(i)}</button>${hueOf(i)}<b class="nm">${E(price(i))}</b><small>${esc(locName(i.loc))}</small></article>`).join('')}</div></section>
  ${wait}<div class="panels">
  ${
    known.length
      ? `<section><h2>${$t('Couleurs')}</h2>${bars(cnt(bucket, COLORS), N, true)}</section><section><h2>${$t('Courbe de mana, hors terrains')}</h2>${curve(known.filter(i => mainType(i) !== 'Land').map(i => [card(i).cmc, i.qty]))}</section><section><h2>${$t('Types')}</h2>${bars(
          cnt(
            mainType,
            TYPES.map(([k]) => [k, TYPES_PL[k]]),
          ).sort((a, b) => b[1] - a[1]),
        )}</section>`
      : ''
  }
  <section><h2>${$t('Raretés')}</h2>${bars(RAR.map(([k, n]) => [n, Q(real.filter(i => i.rarity === k))]).filter(x => x[1]))}</section>
  <section><h2>${$t('Valeur par emplacement')}</h2>${bars(
    locs()
      .map(l => [l.name, V(all.filter(i => i.loc === l.id))])
      .sort((a, b) => b[1] - a[1]),
    E,
  )}</section>
  <section><h2>${$t('Éditions les plus présentes')}</h2>${bars(bySet.map(s => [s.n, s.q]))}</section>
  ${
    comp.length
      ? `<section><h2>${$t('Éditions les plus complètes')}</h2>${bars(
          comp.map(s => [
            s.n,
            (s.own / s.size) * 100,
            '',
            $t('{0} : {1} cartes différentes sur {2}', s.n, s.own, s.size),
          ]),
          v => Math.round(v) + ' %',
        )}</section>`
      : ''
  }
  <section><h2>${$t('Le plus d’exemplaires')}</h2>${bars(dup)}</section></div>
  ${cmds.length ? `<section class="cmds"><h2>${$t('{0} dans ta collection', pl(cmds.length, 'commandant possible', 'commandants possibles'))}</h2><p>${$t('Classés par nombre de sorts différents que tu possèdes déjà dans leur identité couleur.')}</p><div class="lords">${cmds.map(x => `<article class="lord" data-i="${esc(x.i.id)}"><button class="face" data-act="card-i" aria-label="${esc(title(x.i))}">${pic(x.i)}</button><span><b>${esc(title(x.i))}</b><span class="ids">${dots(x.c.ci) || pip('C')}</span><span>${pl(x.n, 'sort jouable', 'sorts jouables')}</span><button data-act="start" data-id="${esc(x.i.id)}">${$t('Commencer un deck')}</button></span></article>`).join('')}</div></section>` : ''}`;
}

/* ---------- App: version, updates, network access ---------- */
let APP = { version: '', desktop: false, local: false, update: null, network: null },
  dismissed = '', // Version put off until the app opens again
  unwrapped = ''; // Version whose present was opened
const link = (u, t, cls = '') =>
  /^https:\/\/github\.com\//.test(u || '')
    ? `<a class="btn ${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>`
    : '';
/* A new version is a present in the corner: first wrapped, then open on what to do with it. */
function drawUpdate() {
  const u = APP.update,
    box = $('#update'),
    on = u && ['available', 'installer-required', 'installing'].includes(u.status) && dismissed !== u.version,
    look = !on ? '' : u.status === 'installing' ? 'installing' : unwrapped === u.version ? 'open' : 'wrapped',
    drawn = [look, u?.status, u?.version].join();
  box.hidden = !on;
  // Drawn again, it would play its entrance again and lose the focus
  if (box.dataset.drawn === drawn) return;
  box.dataset.drawn = drawn;
  box.className = look;
  if (!on) return box.replaceChildren();
  const ready = u.status === 'available';
  box.innerHTML = {
    wrapped: () =>
      `<button class="present" data-act="update-open">${gift(u.version)}<span><b>${$t('Un cadeau pour toi')}</b><span>${$t('Rosace {0} est arrivée. Ouvre vite !', esc(u.version))}</span></span></button><button class="not-now" data-act="update-dismiss" aria-label="${$t('Plus tard')}" title="${$t('Plus tard')}">${ico('close')}</button>`,
    open: () =>
      `${gift(u.version)}<div class="what"><b>Rosace ${esc(u.version)}</b><span>${ready ? $t('L’application redémarre toute seule, et ta collection ne bouge pas.') : $t('Celle-ci demande de relancer l’installeur. Ta collection est conservée.')}</span><div class="row">${ready ? `<button class="hot" data-act="update-install">${$t('Installer')}</button>${link(u.url, $t('Nouveautés'))}` : link(u.url, $t('Télécharger'), 'hot')}<button data-act="update-dismiss">${$t('Plus tard')}</button></div></div>`,
    installing: () =>
      `${gift(u.version)}<div class="what"><b>${$t('Installation…')}</b><span>${$t('L’application redémarre toute seule.')}</span></div>`,
  }[look]();
}
/* Each time the page opens. The shell looks when it starts, but on macOS it stays there when its window is closed. */
async function lookForUpdate() {
  if (!APP.local || !APP.desktop) return;
  try {
    const found = await api('/api/update', { action: 'check' });
    if (APP.update?.status === 'installing') return;
    APP = found;
  } catch {
    return;
  }
  drawUpdate();
}
async function readApp(first) {
  try {
    APP = first ? await api('/api/ready', {}) : await api('/api/app');
  } catch {
    return;
  }
  drawUpdate();
  if (first && APP.justUpdated) toast($t('Rosace {0} est installée', APP.version));
}
const UPDATE_ERRORS = {
  signature: $t('signature invalide, mise à jour refusée'),
  payload: $t('contenu de la mise à jour invalide'),
  network: $t('GitHub est injoignable'),
};
const updateText = () => {
  const u = APP.update || {};
  return (
    {
      'up-to-date': $t('Tu as la dernière version.'),
      available: $t('La version {0} est prête à installer.', u.version),
      'installer-required': $t('La version {0} demande de relancer l’installeur.', u.version),
      rejected: $t(
        'La version {0} n’a pas réussi à démarrer, la précédente a été remise. La prochaine version sera proposée normalement.',
        u.version,
      ),
      error: $t('Vérification impossible : {0}.', UPDATE_ERRORS[u.code] || u.message || $t('erreur inconnue')),
      disabled: $t('Mise à jour désactivée dans cette version de développement.'),
    }[u.status] || $t('Pas encore vérifié.')
  );
};
setInterval(() => {
  if (!document.hidden && APP.desktop) readApp();
}, 15 * 60e3);

/* ---------- Settings ---------- */
function settings() {
  readApp().then(() => {
    if (dlg.open) dlgRender?.();
  });
  liveDlg(
    () => `<h2>${$t('Réglages')}</h2>
  <section class="set"><h3>${$t('Affichage')}</h3>
  <label>${$t('Langue')}<select data-p="lang">${opt([['', $t('Comme l’appareil')], ...UI_LANGS], pref.lang ?? '')}</select></label><label>${$t('Thème')}<select data-p="theme">${opt(
    [
      ['dark', $t('Sombre')],
      ['light', $t('Clair')],
      ['auto', $t('Comme l’appareil')],
    ],
    pref.theme,
  )}</select></label><label>${$t('Images des cartes')}<select data-p="img">${opt(
    [
      ['card', $t('Dans la langue de la carte')],
      ['en', $t('Toujours en anglais')],
    ],
    pref.img,
  )}</select></label>
  <label>${$t('Relief 3D au survol')}<select data-p="tilt">${opt(
    [
      ['1', $t('Activé')],
      ['', $t('Désactivé')],
    ],
    pref.tilt,
  )}</select></label></section>
  ${APP.network ? `<section class="set"><h3>${$t('Téléphone et tablette')}</h3><p>${APP.network.active ? $t('L’accès par le wifi est ouvert, jusqu’à ce que tu fermes l’application.') : $t('Consulte et modifie ta collection depuis un autre appareil du même wifi. L’accès se coupe quand tu fermes l’application.')}</p><div class="row"><button data-act="phone">${ico('phone')}${APP.network.active ? $t('Afficher le QR code') : $t('Ouvrir sur mon téléphone')}</button>${APP.network.active ? `<button data-act="network-off">${$t('Couper l’accès')}</button>` : ''}</div></section>` : ''}
  <section class="set"><h3>${$t('Sauvegarde')}</h3><p>${$t('Une copie de ta collection est gardée chaque jour où tu la modifies{0}.', APP.dataDir ? `${$t(', dans')} <code>${esc(APP.dataDir)}</code>` : '')}</p><div class="row"><button data-act="backup">${$t('Télécharger une sauvegarde')}</button><button data-act="restore">${$t('Restaurer…')}</button><button data-act="csv">${$t('Exporter en CSV ManaBox')}</button></div></section>
  <section class="set"><h3>${$t('Prix des cartes')}</h3><p>${$t('Ceux de Cardmarket, en euros, fournis par Scryfall.')}</p><label>${$t('Mise à jour')}<select data-p="daily">${opt(
    [
      ['1', $t('Chaque jour, à l’ouverture')],
      ['0', $t('Quand je le demande')],
    ],
    pref.daily ?? '1',
  )}</select></label><div class="row"><button data-act="prices">${$t('Actualiser maintenant')}</button></div></section>
  ${APP.local ? `<section class="set"><h3>${$t('Version {0}', esc(APP.version))}</h3>${APP.desktop ? `<p>${esc(updateText())}</p><div class="row">${APP.update?.status === 'available' ? `<button class="hot" data-act="update-install">${$t('Mettre à jour')}</button>` : APP.update?.status === 'installer-required' ? link(APP.update.url, $t('Télécharger')) : `<button data-act="update-check">${$t('Rechercher une mise à jour')}</button>`}</div>` : `<p>${$t('Lancée depuis le code source : mets-la à jour avec')} <code>git pull</code>.</p>`}</section>` : ''}
  <section class="set"><h3>${$t('Repartir de zéro')}</h3><p>${$t('Efface les cartes et les emplacements. Tes decks restent.')}</p><div class="row"><button class="danger" data-act="wipe">${ico('trash')}${$t('Vider la collection…')}</button></div></section>`,
  );
}
/* ---------- On a phone ---------- */
let phoneLink = 0; // Which address the code opens
const linkedHtml = n =>
  n
    ? `${ico('check')}${$t('{0} à ta collection', pl(n, 'appareil connecté', 'appareils connectés'))}`
    : `${ico('phone')}${$t('En attente d’un appareil…')}`;
function phoneHtml() {
  const net = APP.network;
  if (!net?.active)
    return `<h2>${$t('Ouvrir sur mon téléphone')}</h2><p>${$t('L’accès par le wifi est coupé.')}</p><div class="row end"><button class="hot" data-act="phone">${$t('Ouvrir l’accès')}</button></div>`;
  const link = net.links[phoneLink] ?? net.links[0];
  if (!link)
    return `<h2>${$t('Ouvrir sur mon téléphone')}</h2><p>${$t('Aucun réseau détecté : connecte cet ordinateur au wifi, puis réessaie.')}</p><div class="row end"><button class="hot" data-act="phone">${$t('Réessayer')}</button></div>`;
  return `<h2>${$t('Ouvrir sur mon téléphone')}</h2>
  <div class="scan">${qrSvg(link, $t('QR code du lien vers ta collection'))}<div>
    <p>${$t('Scanne ce code avec l’appareil photo du téléphone. Il doit être sur le même wifi que cet ordinateur.')}</p>
    <p class="linked${net.devices ? ' on' : ''}" role="status" data-n="${net.devices}">${linkedHtml(net.devices)}</p>
    <p class="sub">${$t('Le code contient ta clé d’accès : qui le scanne peut modifier ta collection. Il fonctionne tant que l’application est ouverte.')}</p>
    <div class="row"><button data-act="copy-link" data-l="${esc(link)}">${ico('copy')}${$t('Copier le lien')}</button><button data-act="network-off">${$t('Couper l’accès')}</button></div></div></div>
  <details><summary>${$t('La page ne s’ouvre pas ?')}</summary><ul><li>${$t('Vérifie que le téléphone utilise le wifi, pas la 4G ou la 5G, et que ce n’est pas un réseau « invité ».')}</li><li>${$t('Si Windows ou macOS demande d’autoriser Rosace sur le réseau, accepte.')}</li>${net.links.length > 1 ? `<li>${$t('Cet ordinateur a plusieurs adresses. Essaie le code d’une autre :')}<div class="row">${net.links.map((l, n) => `<button data-act="phone-link" data-n="${n}" aria-pressed="${l === link}">${esc(new URL(l).hostname)}</button>`).join('')}</div></li>` : ''}</ul></details>`;
}
/* Opens the access, shows its code, then tells when a device came in. */
async function phoneDlg() {
  phoneLink = 0;
  try {
    APP = await api('/api/network', { active: true });
  } catch (e) {
    return toast($t('Impossible d’ouvrir l’accès : {0}', e.message));
  }
  dlgCard = null;
  liveDlg(phoneHtml, 'phone-dlg');
  watchPhone();
}
let phoneTimer = 0;
function watchPhone() {
  clearTimeout(phoneTimer);
  phoneTimer = setTimeout(async () => {
    if (!dlg.open || !dlg.classList.contains('phone-dlg')) return;
    const same = () => JSON.stringify({ ...APP.network, devices: 0 }),
      was = same();
    await readApp();
    if (!dlg.classList.contains('phone-dlg') || !dlg.open) return;
    const said = $('.linked', dlg),
      html = linkedHtml(APP.network?.devices);
    if (same() !== was) dlgRender();
    else if (said && said.dataset.n !== String(APP.network.devices)) {
      said.dataset.n = APP.network.devices;
      said.classList.toggle('on', APP.network.devices > 0);
      said.innerHTML = html;
    }
    watchPhone();
  }, 1500);
}
async function restore(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'collection-magic' || !['locations', 'items', 'decks'].every(t => Array.isArray(j[t])))
      throw new Error($t('ce fichier n’est pas une sauvegarde de Rosace'));
    if (
      !(await ask(
        $t('Restaurer cette sauvegarde ?'),
        `<p>${$t(
          'Elle contient {0} et {1}. Elle remplace tout ce qui est affiché aujourd’hui.',
          pl(
            sum(j.items, i => i.qty),
            'carte',
          ),
          pl(j.decks.length, 'deck'),
        )}</p>`,
        $t('Restaurer'),
        true,
      ))
    )
      return;
    for (const d of j.decks) {
      if (d.format === 'libre') d.format = 'casual'; // key used by early backups
      d.cards = repair(d.cards);
    }
    const P = {};
    // Earlier backups have no shopping list: the current one stays
    for (const t of ['locations', 'items', 'decks', ...(Array.isArray(j.wishes) ? ['wishes'] : [])]) {
      const ids = new Set(j[t].map(r => r.id));
      P[t] = { put: j[t], del: [...S[t].keys()].filter(k => !ids.has(k)) };
    }
    dlg.close();
    apply(P, $t('Sauvegarde restaurée'));
    if (j.history?.length) api('/api/history', j.history).catch(() => {});
    sync();
  } catch (e) {
    toast($t('Impossible de restaurer : {0}', e.message), false, 9000);
  }
}

/* ---------- Navigation ---------- */
let page = 'cards',
  deckId = '';
function route() {
  let h = location.hash.slice(1);
  try {
    h = decodeURIComponent(h);
  } catch {}
  if (h.startsWith('location-')) return { page: 'cards', loc: h.slice(9) };
  if (h.startsWith('deck-')) return { page: 'deck', id: h.slice(5) };
  return { page: ['locations', 'decks', 'shop', 'stats'].includes(h) ? h : 'cards', loc: '' };
}
function go() {
  shown = 0;
  const r = route(),
    was = page + deckId;
  page = r.page;
  deckId = r.id || '';
  if (page === 'cards') {
    if (r.loc && F.loc !== r.loc) F = { ...F0, col: [], loc: r.loc, sort: F.sort };
    else if (!r.loc) F.loc = '';
    if (r.loc && !S.locations.has(r.loc)) F.loc = '';
  }
  if (was !== page + deckId) {
    sel.clear();
    selMode = false;
    lastPick = null;
  }
  if (page === 'deck' && was !== page + deckId) {
    deckTab = 'deck';
    B = null;
    DF = D0;
  }
  if (page === 'stats') loadHistory();
  render();
  scrollTo(0, 0);
}
addEventListener('hashchange', go);
/* Locations and decks, one click away from anywhere. */
let quickHtml = '';
function drawQuick() {
  const n = new Map();
  for (const i of S.items.values()) n.set(i.loc, (n.get(i.loc) || 0) + i.qty);
  const here = location.hash,
    row = (h, name, end) =>
      `<a href="${h}"${here === h ? ' aria-current="page"' : ''}><span>${esc(name)}</span>${end}</a>`,
    html = `${
      S.decks.size
        ? `<h2>${$t('Decks')}</h2>${[...S.decks.values()]
            .sort((a, b) => cmp(a.name, b.name))
            .map(d =>
              row(
                '#deck-' + esc(d.id),
                d.name,
                `<span class="ids">${identity(d)
                  .map(x => `<i class="dot" data-c="${x}"></i>`)
                  .join('')}</span>`,
              ),
            )
            .join('')}`
        : ''
    }${
      S.locations.size
        ? `<h2>${$t('Emplacements')}</h2>${locs()
            .map(l => row('#location-' + esc(l.id), l.name, `<small>${N(n.get(l.id) || 0)}</small>`))
            .join('')}`
        : ''
    }`;
  if (html === quickHtml) return;
  quickHtml = html;
  $('#quick').innerHTML = html;
}
let redrawAfterDrag = false;
function render(soft) {
  // Nothing may move under the pointer while a card is being dragged
  if (soft && document.body.classList.contains('dragging')) return void (redrawAfterDrag = true);
  redrawAfterDrag = false;
  dropIndex();
  drawQuick();
  const y = scrollY;
  $$('#nav a').forEach(a => {
    const p = a.hash.slice(1),
      on =
        p === page ||
        (p === 'decks' && page === 'deck') ||
        (p === 'locations' && page === 'cards' && route().loc) ||
        false;
    on && !(p === 'cards' && route().loc) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  // While syncing, never redraw a page the user is typing in.
  if (soft && page === 'deck' && deckTab === 'build' && syncing) return;
  if (
    soft &&
    page !== 'cards' &&
    /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) &&
    $('#main').contains(document.activeElement)
  )
    return;
  if (soft && page === 'cards' && document.activeElement?.tagName === 'SELECT') return;
  if (page === 'cards') document.title = S.locations.get(F.loc)?.name ?? 'Rosace';
  if (page === 'cards') pageCards(true);
  else if (page === 'locations') pageLocs();
  else if (page === 'decks') pageDecks();
  else if (page === 'deck') pageDeck(deckId);
  else if (page === 'shop') pageShop();
  else pageStats();
  drawBulk();
  if (y) scrollTo(0, y);
  if (soft && dlg.open && dlgRender && !dlg.contains(document.activeElement?.closest('select,input'))) dlgRender();
}
const unitOn = u => u.ids.every(x => sel.has(x));
function pickUnit(el, e) {
  const n = units.findIndex(u => u.key === el.closest('[data-g]').dataset.g);
  if (n < 0) return;
  const on = !unitOn(units[n]);
  const [a, b] = e.shiftKey && lastPick != null ? [Math.min(n, lastPick), Math.max(n, lastPick)] : [n, n];
  lastPick = n;
  for (const u of units.slice(a, b + 1)) u.ids.forEach(x => (on ? sel.add(x) : sel.delete(x)));
  paint();
}
function paint() {
  const m = new Map(units.map(u => [u.key, u]));
  $$('#main [data-g]').forEach(x => {
    const u = m.get(x.dataset.g);
    if (!u) return;
    const p = unitOn(u);
    x.classList.toggle('on', p);
    const c = $('input[type=checkbox]', x);
    if (c) c.checked = p;
  });
  drawBulk();
}

const ACT = {
  undo: doUndo,
  reload: () => location.reload(),
  close: () => dlg.close(),
  retry: () => sync(),
  import: () => {
    $('#file').dataset.mode = 'csv';
    $('#file').accept = '.csv,text/csv';
    $('#file').click();
  },
  settings,
  'add-card': el => {
    trail = [];
    addDlg(el.dataset.q);
  },
  syntax: () => {
    dlgRender = null;
    openDlg(
      `<h2>${$t('Recherche avancée')}</h2><p>${$t('Combine ces critères pour trouver exactement ce que tu cherches.')}</p>${syntaxTable()}`,
      'wide',
    );
  },
  skip: (el, e) => {
    e.preventDefault();
    $('#main').focus();
  },
  rail: () => {
    pref.rail = document.body.classList.contains('narrow') ? '' : '1';
    savePref();
    paintPrefs();
  },
  view: el => {
    pref.view = el.dataset.k;
    savePref();
    shown = 0;
    render();
  },
  unfilter: el => {
    const { k, v } = el.dataset;
    if (k === 'col') pressColor(F, v);
    else F[k] = '';
    shown = 0;
    render();
  },
  'clear-all': () => {
    F = { ...F0, col: [], loc: F.loc, sort: F.sort };
    render();
  },
  everywhere: () => {
    location.hash = '#cards';
  },
  browse: el => {
    const g = browse(+el.dataset.n);
    if (!g) return;
    cardDlg(g.rep, g.key);
    dlg.scrollTop = 0;
    $(`.browse [data-n="${el.dataset.n}"]:enabled`, dlg)?.focus();
  },
  ctab: el => {
    pref.ctab = el.dataset.k;
    savePref();
    dlgRender();
    $(`#ctabs [data-k="${pref.ctab}"]`)?.focus({ preventScroll: true });
    loadNear();
  },
  card: (el, e) => {
    if (selMode || sel.size) return pickUnit(el, e);
    const { key, rep } = groups.find(g => g.key === el.closest('[data-g]').dataset.g);
    cardDlg(rep, key);
  },
  'card-i': el => cardDlg(S.items.get(el.closest('[data-i]').dataset.i)),
  pick: pickUnit,
  'pick-sec': el => {
    const ks = new Set($$('[data-g]', el.closest('.sec')).map(x => x.dataset.g)),
      us = units.filter(u => ks.has(u.key)),
      on = !us.every(unitOn);
    us.forEach(u => u.ids.forEach(x => (on ? sel.add(x) : sel.delete(x))));
    paint();
  },
  color: el => {
    const k = el.dataset.k;
    pressColor(F, k);
    shown = 0;
    render();
  },
  clear: () => {
    F = { ...F0, col: [], loc: F.loc, q: F.q, sort: F.sort };
    render();
  },
  filters: () => {
    pref.filt = $('#filters').toggleAttribute('hidden') ? 0 : 1;
    $('[data-act=filters]').setAttribute('aria-expanded', !!pref.filt);
    savePref();
  },
  selmode: () => {
    selMode = !selMode;
    if (!selMode) sel.clear();
    render();
  },
  'sel-none': () => {
    selMode = false;
    sel.clear();
    render();
  },
  'sel-all': () => {
    units.forEach(u => u.ids.forEach(x => sel.add(x)));
    paint();
  },
  'b-move': () => bulkMove(chosen()),
  'b-del': () => bulkDel(chosen()),
  'b-edit': () => bulkEdit(chosen()),
  'b-lend': () => lend(chosen()),
  'b-copy': () =>
    copy(
      [...groupBy(chosen(), keyOf).values()]
        .map(g => `${sum(g, i => i.qty)} ${card(g[0]).n || g[0].name}`)
        .sort((a, b) => cmp(a.replace(/^\d+ /, ''), b.replace(/^\d+ /, '')))
        .join('\n'),
    ),
  lend: async () => {
    const i = await whichCopy(
      $t('Prêter {0}', nameK(dlgCard)),
      ownedK(dlgCard.k).filter(i => !i.lent),
      $t('Continuer'),
    );
    if (i) lend([i]);
  },
  'lent-back': el => giveBack([S.items.get(el.closest('[data-i]').dataset.i)]),
  'lent-all': el => giveBack(items().filter(i => i.lent === el.dataset.who)),
  'b-deck': () => addToDeck(chosen()),
  'b-csv': () => download($t('cartes-{0}.csv', today()), toCSV(chosen()), 'text/csv'),
  'w-inc': () => wish(dlgCard, 1),
  'w-dec': () => wish(dlgCard, -1),
  'is-print': async () => {
    const { c } = P.pick,
      i = await whichCopy(
        $t('Corriger l’édition'),
        ownedK(dlgCard.k),
        $t('Corriger'),
        `<p>${$t('Lequel de tes exemplaires est de l’édition {0} ?', `<b>${esc(c.sn)}</b>`)}</p>`,
      );
    if (!i) return;
    if (!cards.has(c.id)) saveCards([c]).catch(() => {});
    const m = merger();
    m.move(i.id, i.qty, { sid: c.id, setc: c.set.toUpperCase(), setn: c.sn, num: c.num, rarity: c.r });
    P.pick = null;
    apply(m.patch, $t('Édition corrigée'));
    sync();
  },
  flip: () => {
    face ^= 1;
    dlgRender();
  },
  inc: el => {
    const i = S.items.get(el.closest('[data-i]').dataset.i);
    apply({ items: { put: [{ ...i, qty: i.qty + 1 }] } });
  },
  dec: el => {
    const m = merger(),
      i = el.closest('[data-i]').dataset.i,
      q = S.items.get(i).qty;
    m.take(i, 1);
    apply(m.patch, q === 1 ? $t('Dernier exemplaire retiré') : '');
  },
  rm: el => {
    const i = S.items.get(el.closest('[data-i]').dataset.i);
    apply({ items: { del: [i.id] } }, `${pl(i.qty, 'exemplaire')} ${i.qty > 1 ? $t('supprimés') : $t('supprimé')}`);
  },
  part: el => bulkMove([S.items.get(el.closest('[data-i]').dataset.i)]),
  'add-it': el => {
    const c = found[+el.dataset.n],
      P = {};
    if (wishing) {
      wish({ k: frontKey(c.n), n: c.n, c }, 1);
      const t = $('.add', el);
      t.innerHTML = `${ico('check')}${$t('Dans tes achats')}`;
      t.classList.add('done');
      return;
    }
    let loc = $('#a-loc').value;
    if (loc === '+') {
      const l = newLoc($t('Ma collection'));
      P.locations = { put: [l] };
      loc = l.id;
    }
    const lang = $('#a-lang').value,
      qty = Math.max(1, parseInt($('#a-qty').value, 10) || 1),
      foil = $('#a-foil').value;
    pref.aloc = loc;
    pref.alang = lang;
    savePref();
    const m = merger();
    saveCards([cards.get(c.id) ? { ...c, tr: { ...cards.get(c.id).tr, ...c.tr } } : c]).catch(() => {});
    m.add(rowOf(c, { loc, lang, foil, cond: $('#a-cond').value }), qty);
    apply(
      { ...P, ...m.patch, ...crossOut([{ k: frontKey(c.n), q: qty }]) },
      `${qty > 1 ? `${N(qty)} × ` : ''}${$t('{0} ajoutée dans {1}', c.n, P.locations?.put[0].name ?? locName(loc))}`,
    );
    const t = $('.add', el);
    if (t) {
      t.dataset.n = (+t.dataset.n || 0) + qty;
      t.innerHTML = `${ico('check')}${N(+t.dataset.n)} ${+t.dataset.n > 1 ? $t('ajoutées') : $t('ajoutée')}`;
      t.classList.add('done');
    }
    if (P.locations) $('#a-loc').innerHTML = locOpts(loc);
    sync();
  },
  'add-list': async () => {
    const r = await askLoc(
      $t('Ajouter une liste à ma collection'),
      `<label>${$t('Liste des cartes')}<textarea name="list" rows="9" required placeholder="1 Sol Ring&#10;2 Counterspell (DMR) 45 *F*"></textarea></label><p class="sub">${$t('Un deck acheté tout fait, une liste copiée d’un site… Avec le code et le numéro de l’édition, c’est la bonne impression qui est ajoutée ; sinon, celle que propose Scryfall, que tu peux corriger depuis la fiche de la carte.')}</p>${LANG_COND()}`,
      $t('Ajouter'),
    );
    if (!r) return;
    let read;
    toast($t('Recherche des cartes…'), false, 60000);
    try {
      read = await readCards(r.list);
    } catch (e) {
      return toast($t('Rien n’a été ajouté : Scryfall est injoignable ({0})', e.message), false, 9000);
    }
    const { got, lost } = read;
    if (!got.length) return toast($t('Aucune carte reconnue dans cette liste'));
    const m = merger(),
      n = sum(got, x => m.add(rowOf(x.c, { ...r, foil: x.foil }), x.q));
    apply(
      {
        ...(r.add && { locations: { put: [r.add] } }),
        ...m.patch,
        ...crossOut(got.map(x => ({ k: frontKey(x.c.n), q: x.q }))),
      },
      $t('{0} dans {1}', pl(n, 'carte ajoutée', 'cartes ajoutées'), r.add?.name ?? locName(r.loc)) +
        (lost.length ? `. ${$t('Introuvables : {0}', lost.join(', '))}` : ''),
      { ms: lost.length ? 15000 : 6000 },
    );
    sync();
  },
  'imp-mode': el => {
    imp.mode = el.value;
    dlgRender();
  },
  'imp-missing': () => {
    imp.mode = 'missing';
    dlgRender();
  },
  'imp-on': el => {
    imp.bins[+el.dataset.n].on = el.checked;
    dlgRender();
  },
  'imp-go': () => {
    const p = importPlan();
    dlg.close();
    const first = !S.items.size,
      last = new Set(p.patch.items.put.filter(i => i.qty > (S.items.get(i.id)?.qty ?? 0)).map(i => i.id));
    apply(
      {
        ...p.patch,
        ...(['add', 'missing'].includes(imp.mode) && crossOut(p.added.map(r => ({ k: frontKey(r.name), q: r.qty })))),
      },
      `${pl(p.plus, 'carte ajoutée', 'cartes ajoutées')}${p.minus ? `, ${pl(p.minus, 'retirée', 'retirées')}` : ''}`,
    );
    if (page !== 'locations') {
      // Only the cards that came in, to check them and what they are worth
      if (p.plus && !first) F = { ...F0, col: [], sort: F.sort, last };
      if (location.hash === '#cards') render();
      else location.hash = '#cards';
    }
    sync();
  },
  'new-loc': async () => {
    const decks = [...S.decks.values()].sort((a, b) => cmp(a.name, b.name));
    const r = await ask(
      $t('Nouvel emplacement'),
      `<label>${$t('Nom')}<input name="name" maxlength="80" placeholder="${$t('Boîte rouge')}"></label><label>${$t('Note')}<input name="note" maxlength="200"></label>
  ${decks.length ? `<label>${$t('Y rassembler les cartes d’un deck')}<select name="deck">${opt([['', $t('Non, créer un emplacement vide')], ...decks.map(d => [d.id, d.name])], '')}</select></label><div class="fordeck"><p class="sub">${$t('Les cartes du deck que tu possèdes sont déplacées ici, et le deck est noté comme monté dans cet emplacement. Sans nom, l’emplacement prend celui du deck.')}</p>${FROM_DECKS}</div>` : ''}`,
      $t('Créer'),
    );
    if (!r) return;
    const d = S.decks.get(r.deck),
      name = r.name.trim() || d?.name;
    if (!name) return toast($t('Il faut un nom pour le nouvel emplacement'));
    const l = { ...newLoc(name), note: r.note.trim() || null };
    if (!d) return apply({ locations: { put: [l] } }, $t('Emplacement créé'));
    const m = merger(),
      n = gather(allocate({ ...d, loc: l.id }), m, l.id, r.busy);
    apply(
      { locations: { put: [l] }, decks: { put: [{ ...d, loc: l.id }] }, ...m.patch },
      $t('Emplacement créé, {0} {1}', pl(n, 'carte'), n > 1 ? $t('rassemblées') : $t('rassemblée')),
    );
  },
  'edit-loc': el => editLoc(el.dataset.id),
  'deck-from': el => newDeck(el.dataset.id),
  'new-deck': () => newDeck(),
  tab: el => {
    deckTab = el.dataset.k;
    sel.clear();
    selMode = false;
    shown = 0;
    render();
    loadSug();
  },
  dview: el => {
    pref.dview = el.dataset.k;
    savePref();
    shown = 0;
    render();
  },
  'dk-move': deckMove,
  'dk-zone': deckZone,
  'dk-copy': () => copy(deckText(deckChosen(), cmp)),
  'dk-off': () => {
    const d = S.decks.get(deckId),
      n = sum(deckChosen(), c => c.q),
      cs = d.cards.filter(c => !sel.has(cid(c)));
    sel.clear();
    setDeck(d, cs, $t('{0} {1} de la liste du deck', pl(n, 'carte'), n > 1 ? $t('retirées') : $t('retirée')));
  },
  'b-inc': el => moveCopy(builderCard(el), null, 'main'),
  'b-dec': el => {
    const x = builderCard(el),
      zones = S.decks
        .get(deckId)
        .cards.filter(c => c.k === x.k)
        .map(c => c.z);
    moveCopy(
      x,
      ['main', 'side', 'cmd'].find(z => zones.includes(z)),
      null,
    );
  },
  prints: el => {
    P = { ...P, all: 'all' in el.dataset, n: PRINTS };
    paintPrints();
    if (P.all && !printsOf()?.list.length) loadPrints();
  },
  'prints-more': () => {
    const x = P.all && printsOf(),
      have = x ? x.list.length : Infinity;
    if (!x?.failed) P.n += PRINTS;
    paintPrints();
    if (P.all && P.n > have) loadPrints();
  },
  print: el => {
    const { id, sid } = el.dataset;
    P.pick = id ? { id } : { c: cards.get(sid) ?? seen.get(sid) };
    face = 0;
    dlgRender();
    dlg.scrollTop = 0;
  },
  near: el => {
    trail.push({ card: dlgCard, print: P, name: $('h2', dlg).textContent, y: dlg.scrollTop });
    if (!openCard({ k: el.dataset.k })) trail.pop();
  },
  'near-back': () => {
    const { card, print, y } = trail.pop();
    if (!openCard(card)) return;
    P = print;
    dlgRender();
    dlg.scrollTop = y;
  },
  'near-more': el => {
    nearOpts[el.dataset.k] = !nearOpts[el.dataset.k];
    paintNear();
  },
  'near-own': () => {
    nearOpts.own = !nearOpts.own;
    paintNear();
  },
  'near-id': () => {
    if (deckTab === 'build') ACT['b-id']();
    else B.id = !B.id;
    paintNear();
  },
  'near-edhrec': () => {
    if (page === 'deck' && deckTab === 'build' && B.src === 'sug') ACT['sug-edhrec']();
    else {
      pref.edhrec = pref.edhrec === '0' ? '1' : '0';
      savePref();
    }
    paintNear();
    loadNear();
  },
  'z-inc': el => moveCopy(dlgCard, null, el.dataset.z),
  'z-dec': el => moveCopy(dlgCard, el.dataset.z, null),
  'b-see': el => {
    const { rep } = bGroups.find(g => g.key === el.closest('[data-b]').dataset.b);
    rep.id ? cardDlg(rep) : infoDlg(card(rep));
  },
  'b-src': el => {
    B.src = el.dataset.k;
    shown = 0;
    render();
    searchBuild();
    loadSug();
  },
  'sug-view': el => {
    B.sug.view = el.dataset.k;
    B.sug.list = [];
    loadSug();
  },
  'sug-own': () => {
    B.sug.own = !B.sug.own;
    refilterSug();
  },
  'sug-edhrec': () => {
    pref.edhrec = pref.edhrec === '0' ? '1' : '0';
    savePref();
    loadSug();
  },
  'sug-hide': el => {
    const k = el.closest('[data-b]').dataset.b;
    pref.skip = { ...pref.skip, [deckId]: [...skipped({ id: deckId }), k] };
    savePref();
    for (const l of ['own', 'rest']) B.sug.all[l] = B.sug.all[l].filter(g => g.key !== k);
    B.sug.list = B.sug.list.filter(g => g.key !== k);
    render();
  },
  'sug-back': () => {
    delete pref.skip[deckId];
    savePref();
    loadSug();
  },
  'sug-goals': async () => {
    const r = await ask(
      $t('Objectifs du deck'),
      `<p>${$t('Combien de cartes tu vises dans chaque rôle, pour tous tes decks Commander. Ce sont des repères, pas des règles.')}</p>${ROLES.map(x => `<label>${esc(x.name)}<input type="number" name="${x.k}" min="0" max="99" value="${goalOf(x)}" required></label>`).join('')}`,
    );
    if (!r) return;
    pref.goals = Object.fromEntries(ROLES.map(x => [x.k, Math.max(0, Math.round(+r[x.k]) || 0)]));
    savePref();
    render();
  },
  's-inc': el => {
    const x = builderCard(el);
    moveCopy(x, null, x.z);
  },
  's-dec': el => {
    const x = builderCard(el);
    moveCopy(x, x.z, null);
  },
  'b-col': el => {
    const k = el.dataset.k;
    pressColor(B, k);
    shown = 0;
    render();
    searchBuild();
  },
  'b-free': () => {
    B.free = !B.free;
    shown = 0;
    render();
  },
  'b-id': () => {
    B.id = !B.id;
    shown = 0;
    if (B.src === 'sug') return void loadSug();
    render();
    searchBuild();
  },
  start: el => {
    const i = S.items.get(el.dataset.id),
      d = mkDeck(title(i), 'commander', [{ k: keyOf(i), n: i.name, q: 1, z: 'cmd' }]);
    apply({ decks: { put: [d] } }, $t('Deck créé'));
    location.hash = '#deck-' + d.id;
  },
  'd-inc': el => {
    const x = el.closest('.dl').dataset;
    moveCopy(entry(x), null, x.z);
  },
  'd-dec': el => {
    const x = el.closest('.dl').dataset;
    moveCopy(entry(x), x.z, null);
  },
  'set-cmd': el => {
    const d = S.decks.get(deckId),
      c = d.cards.find(x => x.k === el.dataset.k && x.z !== 'cmd');
    setDeck(d, moveCard(d.cards, c, c.z, 'cmd', { canShare }), $t('Commandant choisi'));
  },
  'd-card': (el, e) => {
    if ((selMode || sel.size) && el.closest('[data-g]')) return pickUnit(el, e);
    const k = el.closest('[data-k]').dataset.k,
      o = ownedK(k)[0],
      i = infoK(k);
    if (o) return cardDlg(o);
    if (i) infoDlg(i);
  },
  'd-tidy': tidy,
  'd-keep': () => {
    const d = S.decks.get(deckId),
      more = leftovers(d).map(([i, q]) => ({ k: keyOf(i), n: i.name, q, z: 'main' }));
    setDeck(d, addEntries(d.cards, more), $t('{0} de retour dans la liste', pl(sum(more, c => c.q), 'carte'))); // prettier-ignore
  },
  'd-isbox': el => apply({ decks: { put: [{ ...S.decks.get(deckId), loc: el.dataset.id }] } }, $t('Deck monté')),
  'd-notbox': () => {
    pref.nobox = { ...pref.nobox, [deckId]: 1 };
    savePref();
    render();
  },
  'd-mount': () => mountDeck(deckId),
  'd-unmount': () => unmountDeck(deckId),
  'd-bad': () => {
    DF = { ...DF, bad: !DF.bad };
    render();
  },
  'd-tobuild': () => {
    B.q = DF.q;
    deckTab = 'build';
    shown = 0;
    render();
    searchBuild();
  },
  /* Shows a card within the deck. */
  'd-find': el => {
    deckTab = 'deck';
    DF = D0;
    render();
    const x = $$('#main [data-g]').find(x => x.dataset.g === el.dataset.c);
    if (!x) return;
    x.scrollIntoView({ block: 'center', inline: 'center' });
    x.classList.add('found');
    $('button.face, button.lnk', x)?.focus({ preventScroll: true });
    setTimeout(() => x.classList.remove('found'), 2500);
  },
  'd-edit': async () => {
    const d = S.decks.get(deckId),
      r = await ask(
        $t('Réglages du deck'),
        `<label>${$t('Nom')}<input name="name" required maxlength="80" value="${esc(d.name)}"></label><label>${$t('Format')}<select name="format">${opt(FORMATS, d.format)}</select></label>${deckKind(d.loc)}`,
        $t('Enregistrer'),
      );
    const now = S.decks.get(d.id);
    if (!r || !now) return;
    const name = r.name.trim() || d.name,
      { loc, add } = deckLoc(r, name);
    apply(
      { ...(add && { locations: { put: [add] } }), decks: { put: [{ ...now, name, format: r.format, loc }] } },
      $t('Deck enregistré'),
    );
  },
  'd-del': async () => {
    const d = S.decks.get(deckId);
    if (
      await ask(
        $t('Supprimer le deck « {0} » ?', d.name),
        `<p>${$t('Seule la liste disparaît, tes cartes restent dans la collection.')}</p>`,
        $t('Supprimer'),
        true,
      )
    ) {
      apply({ decks: { del: [d.id] } }, $t('Deck supprimé'));
      location.hash = '#decks';
    }
  },
  'd-copy': () => copy(deckText(S.decks.get(deckId).cards, cmp)),
  'd-paste': async () => {
    const r = await ask(
      $t('Coller une liste'),
      `<p>${$t('Les cartes s’ajoutent au deck.')}</p><label>${$t('Liste')}<textarea name="list" rows="10" required></textarea></label>`,
      $t('Ajouter'),
    );
    if (!r) return;
    const id = deckId,
      { entries, lost } = await readList(r.list),
      d = S.decks.get(id); // Only read now: it may have changed while Scryfall was answering
    if (!d) return;
    setDeck(
      d,
      addEntries(d.cards, entries),
      lost.length ? $t('Introuvables : {0}', lost.join(', ')) : $t('Liste ajoutée'),
    );
  },
  'd-copymiss': () => {
    const d = S.decks.get(deckId);
    copy(
      [...allocate(d)]
        .filter(([, a]) => a.miss)
        .map(([k, a]) => `${a.miss} ${d.cards.find(c => c.k === k).n}`)
        .join('\n'),
    );
  },
  'd-pickall': () => {
    $$('.sec:not([data-busy]) [data-pick]').forEach(c => {
      c.checked = true;
    });
    ticked();
  },
  'd-picksec': el => {
    const l = $$('[data-pick]', el.closest('.sec')),
      on = !l.every(c => c.checked);
    l.forEach(c => {
      c.checked = on;
    });
    ticked();
  },
  'd-picked': () => {
    const d = S.decks.get(deckId),
      l = $$('[data-pick]:checked').map(c => c.dataset.pick.split('|'));
    if (!l.length) return toast($t('Coche d’abord les cartes sorties'));
    const P = {};
    let loc = d.loc;
    if (!loc) {
      const n = newLoc(d.name);
      loc = n.id;
      P.locations = { put: [n] };
      P.decks = { put: [{ ...d, loc }] };
    }
    const m = merger(),
      n = sum(l, ([t, q]) => {
        const id = t.replace(BUSY, '');
        return S.items.has(id) ? m.move(id, +q, storeAt(S.items.get(id), loc, new Set([loc]))) : 0;
      });
    delete ticks[d.id];
    saveTicks();
    apply(
      { ...P, ...m.patch },
      $t(
        '{0} {1} dans {2}',
        pl(n, 'carte'),
        n > 1 ? $t('rangées') : $t('rangée'),
        P.locations?.put[0].name ?? locName(loc),
      ),
    );
  },
  go: el => runGo(+el.dataset.n),
  'find-all': quickFind,
  'hand-new': () => {
    newHand(S.decks.get(deckId));
    $('#hand').innerHTML = handHtml(S.decks.get(deckId));
  },
  'hand-draw': () => {
    hand.n++;
    $('#hand').innerHTML = handHtml(S.decks.get(deckId));
  },
  'shop-add': () => {
    trail = [];
    addDlg('', true);
  },
  'shop-deck': el => {
    const off = new Set(pref.shopOff);
    if (!off.delete(el.dataset.id)) off.add(el.dataset.id);
    pref.shopOff = [...off];
    savePref();
    render();
  },
  'shop-apart': () => {
    pref.apart = !pref.apart;
    savePref();
    render();
  },
  'shop-all': () => {
    const { list } = shopList();
    bought = new Set(bought.size === list.length ? [] : list.map(x => x.k));
    render();
  },
  'shop-copy': () => {
    const { list } = shopList();
    copy(
      list
        .filter(x => !bought.size || bought.has(x.k))
        .map(x => `${x.q} ${x.n}`)
        .join('\n'),
    );
  },
  'shop-got': shopGot,
  prices: () => {
    dlg.close();
    sync(true);
  },
  'update-install': async () => {
    APP.update = { ...APP.update, status: 'installing' };
    dismissed = '';
    if (dlg.open) dlg.close();
    drawUpdate();
    try {
      await store.saved();
      await api('/api/update', { action: 'install' });
    } catch (e) {
      toast($t('Mise à jour impossible : {0}', e.message), false, 9000);
      await readApp();
    }
  },
  'update-open': () => {
    unwrapped = APP.update?.version;
    drawUpdate();
    $('#update .hot')?.focus();
  },
  'update-dismiss': () => {
    dismissed = APP.update?.version;
    drawUpdate();
  },
  'update-check': async el => {
    el.disabled = true;
    try {
      APP = await api('/api/update', { action: 'check' });
    } catch (e) {
      toast(e.message);
    }
    dismissed = '';
    drawUpdate();
    dlgRender?.();
  },
  phone: phoneDlg,
  'phone-link': el => {
    phoneLink = +el.dataset.n;
    dlgRender();
    $('details', dlg).open = true;
    $(`[data-act=phone-link][data-n="${phoneLink}"]`, dlg).focus();
  },
  'network-off': async () => {
    APP = await api('/api/network', { active: false });
    dlgRender?.();
  },
  'copy-link': el => copy(el.dataset.l),
  backup: async () => {
    const { days } = await api('/api/history').catch(() => ({ days: [] }));
    download(
      `rosace-${today()}.json`,
      JSON.stringify({
        app: 'collection-magic',
        date: new Date().toISOString(),
        locations: [...S.locations.values()],
        items: items(),
        decks: [...S.decks.values()],
        wishes: [...S.wishes.values()],
        history: days,
      }),
      'application/json',
    );
  },
  csv: () => download(`collection-${today()}.csv`, toCSV(items()), 'text/csv'),
  restore: () => {
    $('#file').dataset.mode = 'json';
    $('#file').accept = '.json,application/json';
    $('#file').click();
  },
  wipe: async () => {
    if (
      await ask(
        $t('Vider toute la collection ?'),
        `<p>${$t(
          '{0} et {1} seront supprimés. Tes decks restent, sans leurs cartes rangées.',
          pl(
            sum(items(), i => i.qty),
            'carte',
          ),
          pl(S.locations.size, 'emplacement'),
        )}</p>`,
        $t('Tout vider'),
        true,
      )
    ) {
      dlg.close();
      apply(
        {
          items: { del: [...S.items.keys()] },
          locations: { del: [...S.locations.keys()] },
          decks: { put: [...S.decks.values()].map(d => ({ ...d, loc: null })) },
        },
        $t('Collection vidée'),
      );
    }
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  // A menu closes once something is chosen in it, or when clicking elsewhere.
  for (const m of $$('.menu[open]')) if (el || !m.contains(e.target)) m.open = false;
  if (el) ACT[el.dataset.act]?.(el, e);
});
document.addEventListener('change', e => {
  const el = e.target,
    D = el.dataset;
  if (D.f) {
    if (D.f === 'loc') {
      location.hash = el.value ? '#location-' + el.value : '#cards';
      return;
    }
    F[D.f] = el.value;
    shown = 0;
    el.blur();
    render();
  } else if (D.colm) {
    (D.colm === 'F' ? F : B).colm = el.value;
    shown = 0;
    render();
    if (D.colm === 'B') searchBuild();
  } else if (D.shop) {
    el.checked ? bought.add(D.shop) : bought.delete(D.shop);
    render();
  } else if (D.pick) ticked();
  else if ('printKind' in D) {
    P = { ...P, kind: el.value, n: PRINTS };
    paintPrints();
    if (!printsOf()?.list.length) loadPrints();
  } else if ('sugMax' in D) {
    B.sug.max = el.value;
    el.blur();
    refilterSug();
  } else if (D.bF) {
    B[D.bF] = el.value;
    shown = 0;
    el.blur();
    render();
    searchBuild();
  } else if (D.p) {
    pref[D.p] = el.value;
    savePref();
    if (D.p === 'lang') {
      store.saved().finally(() => location.reload());
      return;
    }
    paintPrefs();
    shown = 0;
    el.blur();
    render();
    if (dlgRender) dlgRender();
  } else if (D.e) {
    const m = merger(),
      { i } = el.closest('[data-i]').dataset;
    m.move(i, S.items.get(i).qty, D.e === 'loc' ? storeAt(S.items.get(i), el.value, boxes()) : { [D.e]: el.value });
    el.blur();
    apply(m.patch, $t('Carte modifiée'));
    if (D.e === 'lang') sync();
  } else if (D.impName) {
    imp.bins[+D.impName].name = el.value.trim() || imp.bins[+D.impName].src;
  } else if (D.imp) {
    imp.bins[+D.imp].to = el.value;
    el.blur();
    dlgRender();
  } else if ('dz' in D) {
    const x = el.closest('.dl').dataset,
      d = S.decks.get(deckId);
    el.blur();
    setDeck(d, setZone(d.cards, new Set([x.g]), el.value, canShare));
  } else if (el.name === 'n' || el.name === 'k')
    $(`[name=rule][value=${el.name === 'n' ? 'n' : 'keep'}]`, el.form).checked = true;
  else if (el.id === 'file') {
    const l = [...el.files],
      json = D.mode === 'json';
    el.value = '';
    if (l.length) json ? restore(l[0]) : readFiles(l);
  }
});
let qt;
document.addEventListener('input', e => {
  if (e.target.id === 'go-q') drawGo();
  if (e.target.id === 'q') {
    clearTimeout(qt);
    qt = setTimeout(() => {
      F.q = $('#q')?.value ?? '';
      shown = 0;
      render();
      scrollTo(0, 0);
    }, 140);
  }
  if (e.target.id === 'find-q') {
    clearTimeout(qt);
    qt = setTimeout(() => $('#find-q') && findNow(), 450);
  }
  if (e.target.id === 'b-q') {
    clearTimeout(qt);
    qt = setTimeout(
      () => {
        if (!$('#b-q')) return;
        B.q = $('#b-q').value;
        if (B.src === 'all') return searchBuild();
        shown = 0;
        render();
      },
      B.src === 'all' ? 500 : 160,
    );
  }
  if (e.target.id === 'd-q') {
    clearTimeout(qt);
    qt = setTimeout(() => {
      if (!$('#d-q')) return;
      DF = { ...DF, q: $('#d-q').value };
      render();
    }, 160);
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'find') return;
  e.preventDefault();
  clearTimeout(qt);
  findNow();
});
/* Building a deck by dragging: from the cards to a zone of the deck, between zones, or out of the deck.
   Mouse and pen only: with touch the gesture scrolls, and the buttons do the same. */
{
  let from = null, // where the pointer went down
    drag = null; // the card being dragged, once the pointer has moved enough
  const over = e => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    return el?.closest('[data-drop]') ?? (drag.z ? el?.closest('.pool') : null);
  };
  // The click that ends the gesture must not open the card.
  const muteClick = () => {
    const mute = c => c.stopPropagation();
    addEventListener('click', mute, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', mute, true));
  };
  const stop = () => {
    from = null;
    if (!drag) return;
    drag.ghost.remove();
    drag = null;
    document.body.classList.remove('dragging', 'dragout');
    $$('.over').forEach(x => x.classList.remove('over'));
    if (redrawAfterDrag) render(true);
  };
  document.addEventListener('pointerdown', e => {
    if (
      e.button ||
      e.pointerType === 'touch' ||
      !e.target.closest('.builder') ||
      e.target.closest('.stp, .sd > button:not(.lnk)')
    )
      return;
    const el = e.target.closest('[data-b], .sd');
    if (el) from = { el, x: e.clientX, y: e.clientY };
  });
  document.addEventListener('pointermove', e => {
    if (!from) return;
    if (!e.buttons) return stop();
    if (!drag) {
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
      const x = builderCard(from.el);
      if (!x) return stop();
      const src = from.el.dataset.img || $('img', from.el)?.src,
        ghost = document.createElement('div');
      ghost.id = 'ghost';
      ghost.innerHTML = `<b>${esc(x.n)}</b>${src ? `<img src="${esc(src)}" alt="">` : ''}`;
      document.body.append(ghost);
      drag = { ...x, ghost };
      document.body.classList.add('dragging');
      document.body.classList.toggle('dragout', !!x.z);
      getSelection()?.removeAllRanges();
    }
    drag.ghost.style.translate = `${e.clientX}px ${e.clientY}px`;
    const t = over(e);
    $$('.over').forEach(x => x !== t && x.classList.remove('over'));
    t?.classList.add('over');
  });
  document.addEventListener('pointerup', e => {
    if (!drag) return stop();
    const t = over(e),
      x = drag;
    stop();
    muteClick();
    if (t) moveCopy(x, x.z, t.dataset.drop ?? null);
  });
  document.addEventListener('pointercancel', stop);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !drag) return;
    stop();
    document.addEventListener('pointerup', muteClick, { once: true });
  });
  addEventListener('blur', stop);
  document.addEventListener('dragstart', e => e.target.closest?.('.builder') && e.preventDefault());
}
/* 3D tilt: the card leans towards the pointer, and the light (hence the foil) follows it. */
{
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  let el = null,
    box = null,
    ev = null,
    raf = 0;
  const off = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (el) {
      el.classList.remove('tilt');
      for (const v of ['--rx', '--ry', '--mx', '--my']) el.style.removeProperty(v);
    }
    el = box = null;
  };
  const draw = () => {
    raf = 0;
    if (!el?.isConnected) return off();
    const x = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width)),
      y = Math.min(1, Math.max(0, (ev.clientY - box.top) / box.height)),
      a = calm.matches ? 0 : el.closest('.big') ? 22 : el.closest('.pc') ? 11 : 17,
      set = (k, v) => el.style.setProperty(k, v);
    set('--ry', ((x - 0.5) * 2 * a).toFixed(2) + 'deg');
    set('--rx', ((0.5 - y) * 2 * a).toFixed(2) + 'deg');
    set('--mx', (x * 100).toFixed(1) + '%');
    set('--my', (y * 100).toFixed(1) + '%');
  };
  document.addEventListener('pointermove', e => {
    const t = e.target.closest?.('.face') ?? e.target.closest?.('.ck')?.parentElement.querySelector('.face');
    // With touch, only the large image in the card details tilts: elsewhere the gesture scrolls.
    if (
      !t ||
      !pref.tilt ||
      document.body.matches('.dragging') ||
      t.closest('.peek') ||
      (e.pointerType === 'touch' && !t.closest('.big'))
    )
      return off();
    if (t !== el) {
      off();
      el = t;
      box = t.getBoundingClientRect();
      if (!t.querySelector('.fx')) t.insertAdjacentHTML('beforeend', fx());
      t.classList.add('tilt');
    }
    ev = e;
    raf ||= requestAnimationFrame(draw);
  });
  for (const n of ['pointerup', 'pointercancel'])
    document.addEventListener(n, e => {
      if (e.pointerType === 'touch') off();
    });
  document.documentElement.addEventListener('pointerleave', off);
  document.addEventListener('scroll', off, true);
}
/* Image of the card under the pointer. data-img: follows the pointer; data-zoom: larger, and stays beside the card.
   As a popover, it also shows above an open dialog. */
const peek = document.createElement('img');
peek.id = 'peek';
peek.alt = '';
peek.popover = 'manual';
document.body.append(peek);
let peekOn = null, // The card shown, or about to be
  peekTimer = 0,
  peekWatch = 0,
  mouse = [-1, -1]; // Last position of the pointer
const peekOpen = () => peek.matches(':popover-open');
function hidePeek() {
  clearTimeout(peekTimer);
  clearInterval(peekWatch);
  peekOn = null;
  if (peekOpen()) peek.hidePopover();
}
/* The list can be redrawn, or go away, without the pointer moving: finds the same card under it again. */
function stillOn() {
  const x = document.elementFromPoint(...mouse)?.closest('[data-zoom],[data-img]'),
    { zoom, img } = peekOn?.dataset ?? {};
  peekOn = x && x.dataset.zoom === zoom && x.dataset.img === img ? x : null;
  if (!peekOn) hidePeek();
  return peekOn;
}
function showPeek(src, big) {
  if (peek.getAttribute('src') !== src) peek.src = src;
  peek.classList.toggle('big', big);
  if (peekOpen()) return;
  peek.showPopover();
  clearInterval(peekWatch);
  peekWatch = setInterval(stillOn, 150);
}
/* Grows out of the card, and shrinks back into it. */
function zoomOn() {
  const el = stillOn();
  if (!el) return;
  const box = el.getBoundingClientRect();
  showPeek(el.dataset.zoom, true);
  const w = peek.offsetWidth,
    h = peek.offsetHeight,
    right = box.right + 14,
    left = box.left - 14 - w,
    x = right + w <= innerWidth - 8 ? right : left >= 8 ? left : Math.max(8, innerWidth - w - 8),
    y = Math.max(8, Math.min((box.top + box.bottom - h) / 2, innerHeight - h - 8));
  peek.style.left = x + 'px';
  peek.style.top = y + 'px';
  peek.style.transformOrigin = `${(box.left + box.right) / 2 - x}px ${(box.top + box.bottom) / 2 - y}px`;
}
if (matchMedia('(hover:hover)').matches) {
  document.addEventListener('mousemove', e => {
    // The browser also sends this event when the page moves under a still pointer.
    if (e.clientX === mouse[0] && e.clientY === mouse[1]) return;
    mouse = [e.clientX, e.clientY];
    const x = !e.buttons && !document.body.matches('.dragging') && e.target.closest?.('[data-zoom],[data-img]');
    if (!x || !(x.dataset.zoom || x.dataset.img)) return hidePeek();
    if (x.dataset.zoom) {
      if (x === peekOn) return;
      hidePeek();
      if ('late' in x.dataset && x.closest('.picking')) return;
      // The wait starts when the pointer enters the card, and goes on while it moves over it: a hand is never still.
      peekOn = x;
      peekTimer = setTimeout(zoomOn, 'late' in x.dataset ? 1000 : 300);
      return;
    }
    if (x !== peekOn) hidePeek();
    peekOn = x;
    showPeek(x.dataset.img, false);
    peek.style.left = (e.clientX + 280 > innerWidth ? e.clientX - 270 : e.clientX + 24) + 'px';
    peek.style.top = Math.max(8, Math.min(e.clientY - 120, innerHeight - 350)) + 'px';
  });
  for (const n of ['pointerdown', 'click', 'keydown', 'scroll']) document.addEventListener(n, hidePeek, true);
  document.documentElement.addEventListener('mouseleave', hidePeek);
  addEventListener('blur', hidePeek);
}
document.addEventListener(
  'error',
  e => {
    if (e.target.id === 'peek') hidePeek();
    else if (e.target.tagName === 'IMG') e.target.remove();
  },
  true,
);
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!$('#ask').open) quickFind();
    return;
  }
  if (e.target.id === 'go-q') {
    // The browser would first empty the field
    if (e.key === 'Escape') {
      e.preventDefault();
      dlg.close();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      goOn = (goOn + step + goList.length) % (goList.length || 1);
      markGo();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runGo(goOn);
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName) && store.canUndo) {
    e.preventDefault();
    if (!$('#ask').open) doUndo(); // A dialog is about what is shown behind it
  }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === '/' && !dlg.open) {
    e.preventDefault();
    const q = $('#q') ?? $('#d-q') ?? $('#b-q');
    q ? q.focus() : quickFind();
  }
  if (e.key === 'Escape' && $('.menu[open]')) {
    const m = $('.menu[open]');
    m.open = false;
    $('summary', m).focus();
  }
  if (!e.key.startsWith('Arrow') || e.altKey || e.ctrlKey || e.metaKey) return;
  // In the details of a card: the next one. In a grid: the card beside, above or below.
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (dlg.open) {
    const b = step && !$('#ask').open && $(`.browse [data-n="${step}"]:enabled`, dlg);
    if (b) b.click();
    return;
  }
  const at = e.target.closest?.('.grid .face');
  if (!at) return;
  const all = $$('button.face', at.closest('.grid')),
    top = x => x.getBoundingClientRect().top,
    cols = all.filter(x => Math.abs(top(x) - top(all[0])) < 4).length,
    to = all[all.indexOf(at) + (step ?? (e.key === 'ArrowUp' ? -cols : cols))];
  if (!to) return;
  e.preventDefault();
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: 'nearest' });
});
document.addEventListener(
  'toggle',
  e => {
    if (e.target.id === 'side') sideOpen = e.target.open;
    if ('copy' in (e.target.dataset ?? {})) {
      const { i } = e.target.closest('[data-i]').dataset;
      e.target.open ? openCopies.add(i) : openCopies.delete(i);
    }
  },
  true,
);
let dragN = 0;
addEventListener('dragenter', e => {
  if (e.dataTransfer?.types.includes('Files')) {
    dragN++;
    $('#drop').hidden = false;
  }
});
addEventListener('dragleave', () => {
  if (--dragN <= 0) {
    dragN = 0;
    $('#drop').hidden = true;
  }
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  dragN = 0;
  $('#drop').hidden = true;
  const l = [...(e.dataTransfer?.files || [])];
  if (l.length) l[0].name.endsWith('.json') ? restore(l[0]) : readFiles(l);
});

/* ---------- Startup ---------- */
$('#b-go kbd').textContent = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
try {
  const [, list] = await Promise.all([store.load(), api('/api/cards')]);
  for (const c of list) c.id === '_sets' ? (SETS = c) : remember(c);
  go();
  await readApp(true);
  lookForUpdate();
  if (APP.desktop) setTimeout(readApp, 12000); // The shell looks too, a little later: the network may be back
  if (S.items.size || S.decks.size) sync(pref.daily === '0' ? false : 'daily');
} catch (e) {
  $('#main').innerHTML = blank(
    'alert',
    $t('Ta collection ne s’ouvre pas'),
    $t('Elle n’est pas perdue : l’application ne répond plus ({0}). Relance-la, puis réessaie.', esc(e.message)),
    `<button class="hot" data-act="reload">${$t('Réessayer')}</button>`,
  );
}
