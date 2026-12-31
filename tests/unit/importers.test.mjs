import test from 'node:test';
import assert from 'node:assert/strict';
import { findMissing, readCollection, toManaBoxCSV } from '../../app/public/importers.js';

const MANABOX = `Binder Name,Binder Type,Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Misprint,Altered,Condition,Language,Purchase price currency,Added
Box A,binder,"Adeliz, the Cinder Wind",DOM,Dominaria,190,normal,uncommon,1,1,aaa,0.18,false,false,near_mint,fr,EUR,2026-12-27T10:00:00.000Z
Box B,binder,Shock,AER,Aether Revolt,98,foil,common,2,2,bbb,0.10,false,true,near_mint,fr,EUR,2026-12-27T10:00:01.000Z`;
const MOXFIELD = `"Count","Tradelist Count","Name","Edition","Condition","Language","Foil","Tags","Last Modified","Collector Number","Alter","Proxy","Purchase Price"
"3","3","Adeliz, the Cinder Wind","dom","Near Mint","French","","","2026-12-28 08:59:43.820000","190","False","False","0.18"
"2","2","Shock","aer","Good (Lightly Played)","English","foil","","2026-12-28 08:59:43.820000","98","True","False",""
"1","1","Carrot Cake","blb","Near Mint","French","","","2026-12-28 08:59:43.820000","7","False","False","0.09"
"0","0","Nothing","blb","Near Mint","French","","","","8","False","False",""`;

test('detects and reads a ManaBox export', () => {
  const { format, rows, skipped } = readCollection('\ufeff' + MANABOX.replaceAll('\n', '\r\n'));
  assert.deepEqual([format.id, format.located, rows.length, skipped], ['manabox', true, 2, 0]);
  assert.deepEqual(
    [rows[0].name, rows[0].bin, rows[0].sid, rows[0].price],
    ['Adeliz, the Cinder Wind', 'Box A', 'aaa', 0.18],
  );
  assert.deepEqual([rows[1].foil, rows[1].altered, rows[1].qty], ['foil', 1, 2]);
});
test('detects and reads a Moxfield export', () => {
  const { format, rows, skipped } = readCollection(MOXFIELD);
  assert.deepEqual([format.id, format.located, rows.length, skipped], ['moxfield', false, 3, 1]);
  assert.deepEqual(
    [rows[0].qty, rows[0].setc, rows[0].num, rows[0].lang, rows[0].cond, rows[0].foil, rows[0].added],
    [3, 'DOM', '190', 'fr', 'near_mint', 'normal', '2026-12-28T08:59:43.820Z'],
  );
  assert.deepEqual(
    [rows[1].cond, rows[1].lang, rows[1].foil, rows[1].altered, rows[1].price],
    ['light_played', 'en', 'foil', 1, null],
  );
});
test('returns null for an unknown format', () => {
  assert.equal(readCollection('a,b\n1,2'), null);
  assert.equal(readCollection(''), null);
});
test('finds only the cards that are missing, across formats', () => {
  const owned = readCollection(MANABOX).rows;
  const { missing, absent } = findMissing(readCollection(MOXFIELD).rows, owned);
  assert.deepEqual(
    missing.map(r => [r.name, r.qty]),
    [
      ['Adeliz, the Cinder Wind', 2],
      ['Carrot Cake', 1],
    ],
  );
  assert.equal(absent, 0);
  assert.equal(findMissing([], owned).absent, 3);
});
test('counts a printing listed on several rows once', () => {
  const [row] = readCollection(MOXFIELD).rows;
  const { missing } = findMissing(
    [
      { ...row, qty: 2 },
      { ...row, qty: 2 },
    ],
    [{ ...row, qty: 3 }],
  );
  assert.deepEqual(
    missing.map(r => r.qty),
    [1],
  );
});
test('the ManaBox export can be read back', () => {
  const rows = readCollection(MANABOX).rows;
  const again = readCollection(toManaBoxCSV(rows, i => i.bin)).rows;
  assert.deepEqual(
    again.map(r => [r.name, r.bin, r.qty, r.foil, r.altered]),
    rows.map(r => [r.name, r.bin, r.qty, r.foil, r.altered]),
  );
});
