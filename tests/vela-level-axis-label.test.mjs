import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { patchVelaSource } from '../build/vela-patches.mjs';

const chunk = new URL('../node_modules/@luxalgo/vela/dist/chunk-TE7NAILP.js', import.meta.url);
const patched = patchVelaSource(await readFile(chunk, 'utf8'));

// Evaluate the patched DrawingPainter.paintAxisTags with recorded chips.
function painter({ decimals = () => 2, yOf = price => 300 - price } = {}) {
  const head = '  paintAxisTags(ctx, drawings, proj, theme, timeText, targets = {}) {';
  const start = patched.indexOf(head);
  const end = patched.indexOf('\n  axisChip(', start);
  assert.ok(start > 0 && end > start, 'paintAxisTags not found');
  const body = patched.slice(start + head.length, patched.lastIndexOf('\n  }', end));
  const valueDecimals = v => Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : 4;
  const fn = new Function('AXIS_CHIP_H', 'valueDecimals', `return function(ctx, drawings, proj, theme, timeText, targets = {}){${body}}`)(16, valueDecimals);
  const chips = [];
  const self = {
    setTargets() {}, shapesOf: () => [],
    i18n: { format: { price: (v, o) => { const t = v.toFixed(o.decimals); const [i, f] = t.split('.'); return (o.grouping ? i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : i) + (f ? '.' + f : ''); } } },
    axisChip: (ctx, x, y, text, bg, align) => chips.push({ x, y, text, bg, align }),
  };
  const ctx = { save() {}, restore() {}, setLineDash() {} };
  const proj = { width: 500, height: 300, yOf, xOf: time => time, paneRect: () => ({ top: 0, height: 300 }), priceDecimals: decimals };
  return { chips, paint: drawings => fn.call(self, ctx, drawings, proj, { fontFamily: 'x' }, String) };
}
const level = (type, extra = {}) => ({ type, visible: true, paneId: 'price', anchors: [{ time: 10, price: 120.5 }], style: { lineColor: '#2962ff' }, ...extra });

test('horizontal line shows its price on the price axis in the line colour', () => {
  const { chips, paint } = painter();
  paint([level('hline')]);
  assert.deepEqual(chips, [{ x: 501, y: 300 - 120.5 - 8, text: '120.50', bg: '#2962ff', align: 'left' }]);
});

test('horizontal ray also gets an axis price label', () => {
  const { chips, paint } = painter();
  paint([level('hray')]);
  assert.equal(chips.length, 1);
});

test('hidden or off-pane level lines and other segment drawings get no label', () => {
  const { chips, paint } = painter();
  paint([level('hline', { visible: false }), level('hline', { anchors: [{ time: 1, price: 999 }] }), level('trendline'), level('hray', { anchors: [{ time: 900, price: 50 }] })]);
  assert.equal(chips.length, 0);
});

test('without a symbol tick size the label keeps the axis precision instead of rounding to whole numbers', () => {
  const { chips, paint } = painter({ decimals: () => undefined, yOf: () => 150 });
  paint([level('hline', { anchors: [{ time: 10, price: 7119.4321 }] }), level('hline', { anchors: [{ time: 10, price: 0.123456 }] })]);
  assert.deepEqual(chips.map(c => c.text), ['7119.43', '0.1235']);
});
