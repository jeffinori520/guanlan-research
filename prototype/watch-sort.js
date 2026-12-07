// Watchlist column sorting. Pure helpers so the order rules are testable without the DOM.
export const WATCH_SORT_KEYS = Object.freeze(['symbol', 'price', 'change', 'ext', 'cap']);
const TEXT_KEYS = new Set(['symbol']);

/** Normalise a stored sort; anything unknown means "manual order". */
export function normalizeWatchSort(value) {
  const key = WATCH_SORT_KEYS.includes(value?.key) ? value.key : null;
  return key ? { key, dir: value.dir === 'asc' ? 'asc' : 'desc' } : { key: null, dir: null };
}

/** Header click cycle: text columns go A→Z, Z→A, manual; number columns high→low, low→high, manual. */
export function nextWatchSort(current, key) {
  if (!WATCH_SORT_KEYS.includes(key)) return normalizeWatchSort(current);
  const first = TEXT_KEYS.has(key) ? 'asc' : 'desc';
  const second = first === 'asc' ? 'desc' : 'asc';
  const now = normalizeWatchSort(current);
  if (now.key !== key) return { key, dir: first };
  if (now.dir === first) return { key, dir: second };
  return { key: null, dir: null };
}

/**
 * Sort a copy of `items` by `sort`, reading each item's value with `valueOf(item, key)`.
 * Missing values (null, NaN, '') always sink to the bottom, whatever the direction, and ties keep
 * the incoming (manual) order so the list never shuffles between equal rows.
 */
export function sortWatchItems(items, sort, valueOf) {
  const { key, dir } = normalizeWatchSort(sort);
  if (!key) return [...items];
  const text = TEXT_KEYS.has(key), sign = dir === 'asc' ? 1 : -1;
  const missing = v => v == null || (text ? String(v) === '' : !Number.isFinite(v));
  return items.map((item, index) => ({ item, index, value: valueOf(item, key) })).sort((a, b) => {
    const ma = missing(a.value), mb = missing(b.value);
    if (ma || mb) return ma === mb ? a.index - b.index : ma ? 1 : -1;
    const diff = text ? String(a.value).localeCompare(String(b.value), 'zh-CN', { numeric: true, sensitivity: 'base' }) : a.value - b.value;
    return diff ? diff * sign : a.index - b.index;
  }).map(entry => entry.item);
}
