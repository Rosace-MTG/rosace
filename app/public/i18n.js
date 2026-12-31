/* Language of the interface. The texts are written in French in the code, and each other language is a table from the
   French text to its own (lang/*.js). To add one: write its table, list it below and in app/server.mjs.
   The language is known before anything is drawn and never changes afterwards: choosing another one reloads the page. */
import en from './lang/en.js';

const TABLES = { fr: {}, en };
export const UI_LANGS = [
  ['fr', 'Français'],
  ['en', 'English'],
];

/* The language chosen in the settings, else the first one of the system that is available, else English. */
export function pickLang(chosen, system) {
  if (Object.hasOwn(TABLES, chosen)) return chosen;
  return system.map(l => l.toLowerCase().split('-')[0]).find(l => Object.hasOwn(TABLES, l)) ?? 'en';
}
const inPage = typeof document !== 'undefined',
  system = inPage ? [...(navigator.languages ?? [navigator.language])] : [];
const chosen = () => {
  try {
    return JSON.parse(localStorage.getItem('prefs'))?.lang ?? '';
  } catch {
    return '';
  }
};
export const LANG = inPage ? pickLang(chosen(), system) : 'fr';
/* With its region when the system gives one, for numbers and prices. */
const locale = system.find(l => l.toLowerCase().split('-')[0] === LANG) ?? LANG;

/* {0}, {1}… stand for the values that follow the text. */
export const translate = (table, text, values) =>
  (table[text] ?? text).replace(/\{(\d)\}/g, (_, i) => String(values[i] ?? ''));
export const $t = (text, ...values) => translate(TABLES[LANG], text, values);

const nf = new Intl.NumberFormat(locale),
  decimals = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  eurf = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }),
  df = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
  plurals = new Intl.PluralRules(LANG);
export const N = n => nf.format(n),
  N2 = n => decimals.format(n),
  E = n => eurf.format(n),
  D = day => df.format(new Date(day));
/* A number and its noun: pl(3, 'carte') is "3 cartes", pl(3, 'jeu', 'jeux') is "3 jeux". */
export const pl = (n, one, many = one + 's') => `${N(n)} ${$t(plurals.select(Math.abs(n)) === 'one' ? one : many)}`;
export const cmp = new Intl.Collator(LANG, { numeric: true, sensitivity: 'base' }).compare;

/* The texts written in index.html, hidden until then by style.css. */
if (inPage) {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = texts.nextNode());) {
    const text = n.data.trim();
    if (text) n.data = $t(text);
  }
  for (const a of ['title', 'aria-label'])
    for (const el of document.body.querySelectorAll(`[${a}]`)) el.setAttribute(a, $t(el.getAttribute(a)));
  document.documentElement.lang = LANG;
}
