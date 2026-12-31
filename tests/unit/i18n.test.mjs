import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '../../app/public/lang/en.js';
import { pickLang, translate } from '../../app/public/i18n.js';

const DIR = join(import.meta.dirname, '../../app/public'),
  STRING = /'((?:[^'\\]|\\.)*)'/g,
  text = raw => raw.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');

/* Every text given to $t(), every noun given to pl(), and those of index.html. */
function texts() {
  const found = new Set();
  for (const file of readdirSync(DIR).filter(f => f.endsWith('.js') && f !== 'i18n.js')) {
    const code = readFileSync(join(DIR, file), 'utf8');
    for (const m of code.matchAll(/\$t\(\s*('|"|`|[^\s])/g)) {
      const at = code.slice(m.index + m[0].length - 1).match(/^'((?:[^'\\]|\\.)*)'/);
      assert.ok(at, `${file}: $t() needs a plain text: ${code.slice(m.index, m.index + 60)}`);
      found.add(text(at[1]));
    }
    for (const m of code.matchAll(/\bpl\(/g)) {
      // The nouns are the texts at the first level of the call
      let depth = 1,
        i = m.index + 3,
        top = '';
      for (; depth; i++) {
        if ('([{'.includes(code[i])) depth++;
        else if (')]}'.includes(code[i])) depth--;
        else if (depth === 1) top += code[i];
      }
      const [one, many] = [...top.matchAll(STRING)].map(x => text(x[1]));
      assert.ok(one, `${file}: pl() needs a noun: ${code.slice(m.index, i)}`);
      found.add(one).add(many ?? one + 's');
    }
  }
  const html = readFileSync(join(DIR, 'index.html'), 'utf8').split('<body>')[1];
  for (const [, x] of html.matchAll(/(?:title|aria-label)="([^"]+)"/g)) found.add(x);
  for (const [, x] of html.replace(/<script.*?<\/script>/gs, '').matchAll(/>([^<>]+)</g))
    if (x.trim() && x.trim() !== 'Rosace') found.add(x.trim());
  return found;
}

test('every text of the interface is translated, and nothing else is kept', () => {
  const all = texts();
  assert.ok(all.size > 500);
  assert.deepEqual(
    [...all].filter(x => !Object.hasOwn(en, x)),
    [],
    'missing from lang/en.js',
  );
  assert.deepEqual(
    Object.keys(en).filter(x => !all.has(x)),
    [],
    'no longer used',
  );
});

test('translations keep the values and the outer spaces of the text', () => {
  const values = s => [...s.matchAll(/\{\d\}/g)].map(String).sort().join();
  for (const [fr, x] of Object.entries(en)) {
    assert.equal(values(x), values(fr), fr);
    assert.ok(x.trim() && !x.includes('"') === !fr.includes('"'), fr);
    assert.equal(/\s$/.test(x), /\s$/.test(fr), fr);
    assert.doesNotMatch(x, / [:;!?»]|«/, fr);
  }
});

test('the system language is used unless one is chosen, and English for the others', () => {
  assert.equal(pickLang('', ['fr-CA', 'en-US']), 'fr');
  assert.equal(pickLang('', ['en-GB']), 'en');
  assert.equal(pickLang('', ['de-DE', 'fr-FR', 'en']), 'fr');
  assert.equal(pickLang('', ['ja']), 'en');
  assert.equal(pickLang('fr', ['en-US']), 'fr');
  assert.equal(pickLang('en', ['fr-FR']), 'en');
  assert.equal(pickLang('klingon', ['fr-FR']), 'fr');
});

test('values are inserted as they are, a missing translation falls back to French', () => {
  assert.equal(translate({ 'Dans {0}': 'In {0}' }, 'Dans {0}', ['{0} $1']), 'In {0} $1');
  assert.equal(translate({}, '{1} de {0}', [2, 1]), '1 de 2');
});
