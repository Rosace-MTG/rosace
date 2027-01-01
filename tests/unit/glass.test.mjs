import test from 'node:test';
import assert from 'node:assert/strict';
import { band, colorShares, deal, gift, GLASS, hue, rose, strip } from '../../app/public/glass.js';

const total = shares => shares.reduce((t, [, v]) => t + v, 0);

test('each color weighs as much as its cards', () => {
  const shares = Object.fromEntries(
    colorShares([
      [['U'], 2],
      [['U', 'R'], 2],
      [[], 1],
      [undefined, 1],
    ]),
  );
  assert.equal(shares.U, 0.5);
  assert.equal(shares.R.toFixed(3), '0.167');
  assert.equal(shares.C.toFixed(3), '0.333');
  assert.deepEqual(Object.keys(shares), ['U', 'R', 'C']);
});

test('without cards, the five colors share the window', () => {
  const shares = colorShares([]);
  assert.deepEqual(
    shares.map(x => x[0]),
    ['W', 'U', 'B', 'R', 'G'],
  );
  assert.ok(Math.abs(total(shares) - 1) < 1e-9);
});

test('a rare color keeps a pane, and the panes always add up', () => {
  for (const list of [
    [
      [['G'], 997],
      [['W'], 1],
      [['U'], 1],
      [['B'], 1],
    ],
    [[['R'], 3]],
    [...'WUBRG'].map((k, i) => [[k], i + 1]),
  ])
    for (const n of [6, 20]) {
      const dealt = deal(colorShares(list), n);
      assert.equal(total(dealt), n);
      assert.ok(dealt.every(x => x[1] >= 1));
    }
});

test('the same cards always give the same window, in valid drawings', () => {
  for (const list of [
    [],
    [[['R'], 3]],
    [[['W', 'B'], 1]],
    [
      [['G'], 999],
      [['U'], 1],
    ],
  ]) {
    const shares = colorShares(list);
    assert.equal(band(shares, 'a'), band(shares, 'a'));
    assert.notEqual(band(shares, 'a'), band(shares, 'b'));
    for (const svg of [band(shares, 'a'), rose(shares, k => k), strip(shares)])
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  }
  assert.match(strip(colorShares([[['G'], 1]])), new RegExp(GLASS.G));
});

test('the line under a card has its colors, in the order of the wheel', () => {
  const colors = html => [...html.matchAll(/var\(--([A-Z])\)/g)].map(x => x[1]).join('');
  assert.equal(colors(hue(['R', 'U'])), 'UR');
  assert.match(hue(['R', 'U']), /var\(--U\) 0% 50%,var\(--R\) 50% 100%/);
  assert.equal(colors(hue([])), 'C');
  assert.equal(colors(hue(undefined)), 'C');
});

test('each version is wrapped in its own paper, always the same', () => {
  const present = gift('3.4.0');

  assert.equal(gift('3.4.0'), present);
  assert.notEqual(gift('3.5.0'), present);
  assert.doesNotMatch(present, /NaN|undefined/);
});
