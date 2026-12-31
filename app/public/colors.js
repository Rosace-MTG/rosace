/* The color filter. What is pressed: W U B R G, and M (multicolor), C (colorless), L (lands).
   Colors alone mean "one or the other". A mode combines them:
     all    every one of these colors, others allowed
     only   these colors and no other
     deck   what a deck of these colors can play: its color identity stays within them
   With M, colors are always combined: "multicolor, red, blue" means red and blue at once.
   Lands have no color: once colors are combined, they are judged on their identity. */

const isColor = k => 'WUBRG'.includes(k);
export const colorsOf = on => on.filter(isColor);

/* The mode that applies, given what is pressed. */
export function colorMode(on, mode = '') {
  const n = colorsOf(on).length;
  if (!n) return '';
  if (on.includes('M') && (!mode || (mode === 'only' && n < 2))) return 'all';
  return mode;
}
/* A test on { c: colors, ci: color identity } and on whether the card is a land. */
export function colorTest(on, mode) {
  if (!on.length) return () => true;
  const want = colorsOf(on),
    m = colorMode(on, mode),
    multi = on.includes('M'),
    fits = {
      all: l => want.every(k => l.includes(k)),
      only: l => l.length === want.length && want.every(k => l.includes(k)),
      deck: l => l.every(k => want.includes(k)),
    }[m];
  return (card, land) => {
    const c = card.c ?? [],
      ci = card.ci ?? c;
    if (!m) return on.includes(land ? 'L' : c.length > 1 ? 'M' : (c[0] ?? 'C'));
    if (land) return (on.includes('L') || (m === 'deck' && !multi)) && fits(ci);
    if (!c.length && on.includes('C')) return true;
    return (!multi || c.length > 1) && fits(m === 'deck' ? ci : c);
  };
}
/* The same question for Scryfall, '' when nothing is pressed. */
export function colorQuery(on, mode) {
  const m = colorMode(on, mode),
    want = colorsOf(on).join('').toLowerCase(),
    parts = [];
  if (!m) parts.push(...colorsOf(on).map(k => `(c=${k.toLowerCase()} -t:land)`));
  if (!m && on.includes('M')) parts.push('(c:m -t:land)');
  if (m) {
    const multi = on.includes('M') ? 'c:m ' : '';
    if (m === 'deck') parts.push(multi ? `(${multi}id<=${want} -t:land)` : `id<=${want}`);
    else parts.push(`(${multi}c${m === 'all' ? '>=' : '='}${want} -t:land)`);
  }
  if (on.includes('C')) parts.push('(c=c -t:land)');
  if (on.includes('L')) parts.push(m ? `(t:land id${{ all: '>=', only: '=', deck: '<=' }[m]}${want})` : 't:land');
  return parts.length ? `(${parts.join(' or ')})` : '';
}
