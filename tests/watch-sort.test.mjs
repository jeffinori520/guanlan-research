import test from 'node:test';
import assert from 'node:assert/strict';
import { nextWatchSort, normalizeWatchSort, sortWatchItems } from '../prototype/watch-sort.js';

const rows = [
  { id: 'a', symbol: 'NVDA', price: 120, change: 2.5, cap: 3e12 },
  { id: 'b', symbol: 'AAPL', price: 230, change: -1.2, cap: 3.4e12 },
  { id: 'c', symbol: 'TSLA', price: NaN, change: null, cap: null },
  { id: 'd', symbol: 'AMD', price: 150, change: 2.5, cap: 2.4e11 },
];
const valueOf = (row, key) => row[key];
const ids = list => list.map(r => r.id).join('');

test('number columns sort high to low first, then low to high, then back to manual order', () => {
  let sort = nextWatchSort(null, 'price');
  assert.deepEqual(sort, { key: 'price', dir: 'desc' });
  assert.equal(ids(sortWatchItems(rows, sort, valueOf)), 'bdac');
  sort = nextWatchSort(sort, 'price');
  assert.equal(ids(sortWatchItems(rows, sort, valueOf)), 'adbc');
  sort = nextWatchSort(sort, 'price');
  assert.deepEqual(sort, { key: null, dir: null });
  assert.equal(ids(sortWatchItems(rows, sort, valueOf)), 'abcd');
});

test('the symbol column sorts A to Z first', () => {
  const sort = nextWatchSort(null, 'symbol');
  assert.deepEqual(sort, { key: 'symbol', dir: 'asc' });
  assert.equal(ids(sortWatchItems(rows, sort, valueOf)), 'bdac');
});

test('missing values stay at the bottom in both directions and ties keep manual order', () => {
  assert.equal(ids(sortWatchItems(rows, { key: 'change', dir: 'desc' }, valueOf)), 'adbc');
  assert.equal(ids(sortWatchItems(rows, { key: 'change', dir: 'asc' }, valueOf)), 'badc');
});

test('clicking another column starts that column fresh; bad stored values mean manual order', () => {
  assert.deepEqual(nextWatchSort({ key: 'price', dir: 'asc' }, 'cap'), { key: 'cap', dir: 'desc' });
  assert.deepEqual(normalizeWatchSort({ key: 'constructor', dir: 'asc' }), { key: null, dir: null });
  assert.deepEqual(normalizeWatchSort('junk'), { key: null, dir: null });
  assert.equal(sortWatchItems(rows, null, valueOf).length, 4);
});
