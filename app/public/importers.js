/* Collection file formats. To support a new one, add an entry to FORMATS: everything else adapts. */

function parseCSV(t) {
  const rows = [];
  let r = [],
    f = '',
    q = false;
  t = t.replace(/^\ufeff/, '');
  const sep =
    (t.split(/\r?\n/, 1)[0].match(/;/g) || []).length > (t.split(/\r?\n/, 1)[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      r.push(f);
      f = '';
    } else if (c === '\n') {
      r.push(f.replace(/\r$/, ''));
      rows.push(r);
      r = [];
      f = '';
    } else f += c;
  }
  if (f || r.length) {
    r.push(f.replace(/\r$/, ''));
    rows.push(r);
  }
  return rows.filter(x => x.length > 1 || x[0]);
}

const MANABOX_COLUMNS = {
  'Binder Name': 'bin',
  'Binder Type': 'btype',
  Name: 'name',
  'Set code': 'setc',
  'Set name': 'setn',
  'Collector number': 'num',
  Foil: 'foil',
  Rarity: 'rarity',
  Quantity: 'qty',
  'ManaBox ID': 'mbid',
  'Scryfall ID': 'sid',
  'Purchase price': 'price',
  Misprint: 'misprint',
  Altered: 'altered',
  Signed: 'signed',
  Condition: 'cond',
  Language: 'lang',
  Proxy: 'proxy',
  'Purchase price currency': 'cur',
  Added: 'added',
};
const LANGUAGES = {
  english: 'en',
  french: 'fr',
  german: 'de',
  spanish: 'es',
  italian: 'it',
  portuguese: 'pt',
  japanese: 'ja',
  korean: 'ko',
  russian: 'ru',
  'simplified chinese': 'zhs',
  'chinese simplified': 'zhs',
  'traditional chinese': 'zht',
  'chinese traditional': 'zht',
};
const CONDITIONS = {
  mint: 'mint',
  'near mint': 'near_mint',
  'lightly played': 'light_played',
  'good (lightly played)': 'light_played',
  played: 'played',
  'moderately played': 'played',
  'heavily played': 'poor',
  damaged: 'poor',
};
const isTrue = v => (/^true$/i.test(v || '') ? 1 : 0);
const toPrice = v => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const toDate = v => {
  const d = new Date(String(v || '').replace(' ', 'T') + (/(z|[+-]\d\d:?\d\d)$/i.test(v || '') ? '' : 'Z'));
  return Number.isNaN(+d) ? undefined : d.toISOString();
};

/**
 * columns: header (lower case) that identifies the format, all required
 * located: whether the file says where the cards are stored
 * read:    turns a row, keyed by lower case header, into a collection row
 */
export const FORMATS = [
  {
    id: 'manabox',
    label: 'ManaBox',
    columns: ['name', 'quantity', 'set code'],
    located: true,
    read(row) {
      const o = {};
      for (const [header, key] of Object.entries(MANABOX_COLUMNS))
        if (row[header.toLowerCase()] !== undefined) o[key] = row[header.toLowerCase()];
      for (const key of ['misprint', 'altered', 'signed', 'proxy']) o[key] = isTrue(o[key]);
      return {
        ...o,
        price: toPrice(o.price),
        foil: o.foil || 'normal',
        lang: o.lang || 'en',
        cond: o.cond || 'near_mint',
      };
    },
  },
  {
    // No Scryfall id, set name or rarity: they are looked up from the set code and collector number.
    id: 'moxfield',
    label: 'Moxfield',
    columns: ['name', 'count', 'edition', 'collector number'],
    located: false,
    read: row => ({
      name: row.name,
      qty: row.count,
      setc: row.edition.toUpperCase(),
      num: row['collector number'],
      foil: ['foil', 'etched'].includes(row.foil?.toLowerCase()) ? row.foil.toLowerCase() : 'normal',
      lang: LANGUAGES[row.language?.toLowerCase()] || 'en',
      cond: CONDITIONS[row.condition?.toLowerCase()] || 'near_mint',
      price: toPrice(row['purchase price']),
      misprint: 0,
      altered: isTrue(row.alter),
      signed: 0,
      proxy: isTrue(row.proxy),
      added: toDate(row['last modified']),
    }),
  },
];

/* Same card, same printing: set code and collector number, whatever the source. */
export const printingKey = i => (i.setc && i.num ? `${i.setc}|${i.num}`.toLowerCase() : i.sid || i.name);

/* Detects the format of a collection file and reads it. Returns null when the format is unknown. */
export function readCollection(text) {
  const [head = [], ...lines] = parseCSV(text),
    headers = head.map(h => h.trim().toLowerCase()),
    format = FORMATS.find(f => f.columns.every(c => headers.includes(c)));
  if (!format) return null;
  const rows = [];
  let skipped = 0;
  for (const line of lines) {
    const row = format.read(Object.fromEntries(headers.map((h, i) => [h, (line[i] ?? '').trim()]))),
      qty = parseInt(row.qty, 10);
    if (!row.name || !(qty > 0)) skipped++;
    else rows.push({ ...row, qty });
  }
  return { format, rows, skipped };
}

/* Rows of a file that the collection does not hold yet. Cards already owned are matched wherever they are stored. */
export function findMissing(rows, owned) {
  const key = i => printingKey(i) + '|' + i.foil,
    have = new Map();
  for (const i of owned) have.set(key(i), (have.get(key(i)) || 0) + i.qty);
  const missing = [];
  for (const row of rows) {
    const left = have.get(key(row)) || 0,
      used = Math.min(left, row.qty);
    have.set(key(row), left - used);
    if (row.qty > used) missing.push({ ...row, qty: row.qty - used });
  }
  return { missing, absent: [...have.values()].reduce((a, b) => a + b, 0) };
}

export function toManaBoxCSV(list, locationName) {
  const q = v => {
      v = String(v ?? '');
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    },
    b = v => (v ? 'true' : 'false');
  return [
    Object.keys(MANABOX_COLUMNS).join(','),
    ...list.map(i =>
      Object.values(MANABOX_COLUMNS)
        .map(k =>
          q(
            k === 'bin'
              ? locationName(i)
              : k === 'btype'
                ? 'binder'
                : ['misprint', 'altered', 'signed', 'proxy'].includes(k)
                  ? b(i[k])
                  : i[k],
          ),
        )
        .join(','),
    ),
  ].join('\n');
}
