/* The expected codes come from another generator, python-qrcode: a code that only looks right cannot be scanned. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qr, qrSvg, qrText } from '../../app/public/qr.js';

const draw = m => m.map(row => row.map(dark => (dark ? '#' : '.')).join('')).join('\n');
const LINK = 'http://192.168.1.42:4421/?key=';

test('should draw a small code square by square', () => {
  assert.equal(
    draw(qr('ROSACE', 2)),
    `
#######..#..#.#######
#.....#..#..#.#.....#
#.###.#.#.#.#.#.###.#
#.###.#.###.#.#.###.#
#.###.#.#####.#.###.#
#.....#.#...#.#.....#
#######.#.#.#.#######
........#.###........
#.#####.....#.#####..
####...#..#.#..#.#...
##.#.##.#.##.#..##.#.
.#..##...#.....####.#
...######..#.#..###..
........##.#####..##.
#######..#..#.##.#.#.
#.....#.#######..##.#
#.###.#.##..#.....##.
#.###.#.###.#..#..#..
#.###.#.#.##.#...##..
#.....#..#......###..
#######.##.#.#.#..##.`.trim(),
  );
});
test('should draw larger codes, with several blocks and a version number', () => {
  for (const [text, mask, size, hash] of [
    [LINK + 'abcdefghijklmnopqrstuvwx', 5, 33, 'f4e3c17b58afeb75b32949696d3871ec10822147607c4ecbd318afe4f55d7e0d'],
    [LINK + 'x'.repeat(100), 0, 49, 'eac8357925fd8acd3cdcc71ffa32d80c8f9565fc51c99ca657b06471d60a5c61'],
    ['é'.repeat(90), 7, 53, '8db43eada30ce634a43e747ad1e9c26baf6362cf0cfb7b4b6e8c1dc3df19c35b'],
  ]) {
    const m = qr(text, mask);
    assert.equal(m.length, size);
    assert.equal(createHash('sha256').update(draw(m)).digest('hex'), hash, text);
  }
});
test('should choose one of the eight patterns by itself, always the same', () => {
  const m = draw(qr(LINK));

  assert.equal(draw(qr(LINK)), m);
  assert.ok([0, 1, 2, 3, 4, 5, 6, 7].some(k => draw(qr(LINK, k)) === m));
});
test('should refuse a text that does not fit', () => assert.throws(() => qr('x'.repeat(181)), RangeError));
test('should leave a light border, without which phones do not see the code', () => {
  assert.match(qrSvg('ROSACE', 'Code'), /viewBox="0 0 29 29"/);
  assert.match(qrSvg('ROSACE', 'Code'), /d="M4 4h1/);
  const lines = qrText('ROSACE').split('\n');
  assert.equal(lines[0], '█'.repeat(25));
  assert.ok(lines.every(l => l.length === 25 && l.startsWith('██')));
});
