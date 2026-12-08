import test from 'node:test';
import assert from 'node:assert/strict';
import * as ta from '../prototype/pine-ta.js';
import { COMMUNITY_INDICATORS, htfBullSeries, readInputs } from '../prototype/community-indicators.js';
import { DOW_STRUCTURE, CVD, dowStructure, volumeDeltaCandles, lowerTimeframeFor } from '../prototype/structure-cvd-indicators.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const HOUR = 3600000;
// Deterministic pseudo-random walk (no Math.random, so failures reproduce).
function walk(n, seed = 7, start = 100) {
  let s = seed, price = start;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, (_, i) => {
    const open = price, move = (rnd() - 0.5) * 2, closeP = Math.max(1, open + move);
    const high = Math.max(open, closeP) + rnd(), low = Math.min(open, closeP) - rnd();
    price = closeP;
    return { time: Date.UTC(2026, 0, 1) + i * HOUR, open, high, low, close: closeP, volume: Math.round(100 + rnd() * 900) };
  });
}
const byType = (type) => [...COMMUNITY_INDICATORS, DOW_STRUCTURE, CVD].find((s) => s.type === type);
const values = (series) => series.points.map((p) => p.value);

test('Pine ta.ema seeds with the SMA of the first `len` values, then recurses', () => {
  const src = [1, 2, 3, 4, 5, 6];
  const e = ta.ema(src, 3);
  assert.ok(Number.isNaN(e[0]) && Number.isNaN(e[1]));
  assert.equal(e[2], 2); // (1+2+3)/3
  assert.equal(e[3], 0.5 * 4 + 0.5 * 2);
  const r = ta.rma(src, 3);
  assert.ok(close(r[3], (1 / 3) * 4 + (2 / 3) * 2));
});

test('rolling highest/lowest are na until the window fills; pandas_ta xll/xhh keep partial windows', () => {
  const v = [5, 3, 8, 1];
  assert.deepEqual(ta.highest(v, 3).map((x) => (Number.isNaN(x) ? 'na' : x)), ['na', 'na', 8, 8]);
  assert.deepEqual(ta.xll(v, 3), [5, 3, 3, 1]);
  assert.deepEqual(ta.xhh(v, 3), [5, 5, 8, 8]);
});

test('stdev is the population deviation and linreg returns the fitted end value', () => {
  assert.ok(close(ta.stdev([2, 4, 4, 4, 5, 5, 7, 9], 8)[7], 2));
  const line = Array.from({ length: 10 }, (_, i) => 2 * i + 1);
  assert.ok(close(ta.linreg(line, 5)[9], 19));
});

test('Pine division by zero gives na, crossover needs <= on the previous bar', () => {
  assert.ok(Number.isNaN(ta.div(1, 0)));
  const a = [1, 2, 3], b = [2, 2, 2];
  assert.equal(ta.crossover(a, b, 1), false);
  assert.equal(ta.crossover(a, b, 2), true);
});

test('xsa reproduces the blackcat recursion (SMA start, then weighted smoothing)', () => {
  const src = [10, 20, 30, 40, 50, 60, 70];
  const x = ta.xsa(src, 5, 1);
  // na until src[len] exists (bar 5), then sum/len, then (src*w + prev*(len-w))/len
  assert.ok(x.slice(0, 5).every(Number.isNaN));
  assert.equal(x[5], (20 + 30 + 40 + 50 + 60) / 5);
  assert.ok(close(x[6], (70 * 1 + x[5] * 4) / 5));
});

test('SQZMOM_LB matches the published formula, including the multKC deviation quirk', () => {
  const bars = walk(80);
  const spec = byType('tv-sqzmom-lb');
  const out = spec.compute(bars, {});
  const hist = values(out.series[0]);
  // Independent recompute of val at the last bar.
  const c = bars.map((b) => b.close), i = bars.length - 1, L = 20;
  const hh = Math.max(...bars.slice(i - L + 1).map((b) => b.high)), ll = Math.min(...bars.slice(i - L + 1).map((b) => b.low));
  const smaAt = (k) => c.slice(k - L + 1, k + 1).reduce((a, x) => a + x, 0) / L;
  const hhAt = (k) => Math.max(...bars.slice(k - L + 1, k + 1).map((b) => b.high));
  const llAt = (k) => Math.min(...bars.slice(k - L + 1, k + 1).map((b) => b.low));
  const y = Array.from({ length: L }, (_, j) => { const k = i - L + 1 + j; return c[k] - ((hhAt(k) + llAt(k)) / 2 + smaAt(k)) / 2; });
  const mx = (L - 1) / 2, my = y.reduce((a, v) => a + v, 0) / L;
  const slope = y.reduce((a, v, j) => a + (j - mx) * (v - my), 0) / y.reduce((a, _, j) => a + (j - mx) ** 2, 0);
  assert.ok(close(hist[i], my + slope * (L - 1 - mx), 1e-7), `${hist[i]}`);
  assert.ok(hh >= ll);
  // BB MultFactor is not used by the published script, so changing it changes nothing.
  assert.deepEqual(spec.compute(bars, { mult: 3 }).series[1].points, out.series[1].points);
  assert.equal(out.series[0].kind, 'histogram');
});

test('EMA 20/50/100/200 and EMA Ribbon follow ta.ema (ribbon drops the first candle by default)', () => {
  const bars = walk(260), c = bars.map((b) => b.close);
  const e4 = byType('tv-ema-20-50-100-200').compute(bars, {});
  assert.deepEqual(e4.series.map((s) => s.title), ['EMA 20', 'EMA 50', 'EMA 100', 'EMA 200']);
  assert.ok(close(values(e4.series[3]).at(-1), ta.ema(c, 200).at(-1)));
  const ribbon = byType('tv-ema-ribbon-krypt').compute(bars, {});
  assert.equal(ribbon.series.length, 8);
  const first = values(ribbon.series[0]);
  assert.equal(first[19], null); // 1 dropped + 20 length → first value on bar 20
  assert.notEqual(first[20], null);
});

test('GMMA fill draws 12 EMAs with both ribbon fills', () => {
  const out = byType('tv-gmma-fill').compute(walk(120), { disp_gcdc: 'label' });
  assert.equal(out.series.length, 12);
  assert.equal(out.fills.length, 2);
  assert.ok(out.fills.every((f) => f.colors.every((c) => /^rgba\(/.test(c))));
});

test('everget OBV: SMA(21) signal by default, trend-coloured fill', () => {
  const bars = walk(60);
  const out = byType('tv-obv-everget').compute(bars, {});
  const o = ta.obv(bars);
  assert.deepEqual(values(out.series[0]), o);
  assert.ok(close(values(out.series[1]).at(-1), ta.sma(o, 21).at(-1)));
  assert.equal(out.fills.length, 1);
});

test('Banker Fund Flow V1 (the one on TradingView charts): only five candle layers, four dotted levels, fills off by default', () => {
  const bars = walk(300, 11);
  const spec = byType('tv-blackcat-l3-banker-fund-flow');
  assert.equal(spec.title, '[blackcat] L3 Banker Fund Flow Trend Oscillator');
  assert.deepEqual(spec.inputs.map((x) => [x.key, x.defval]), [['showFills', false]]); // V1 hard-codes every value
  const out = spec.compute(bars, {});
  const shown = out.series.filter((s) => s.visible !== false);
  assert.deepEqual(shown.map((s) => s.title), ['Banker Entry', 'Banker Increase', 'Banker Decrease', 'Banker Exit', 'Banker Rebound']);
  assert.ok(shown.every((s) => s.kind === 'candle' && !s.overlay));
  assert.equal(out.labels.length, 0);
  assert.equal(out.tables.length, 0);
  assert.equal(out.backgrounds.length, 0);
  assert.deepEqual(out.priceLines.map((l) => [l.price, l.lineStyle]), [[80, 'dotted'], [20, 'dotted'], [10, 'dotted'], [90, 'dotted']]);
  assert.equal(out.fills.length, 0);
  assert.equal(spec.compute(bars, { showFills: true }).fills.length, 2);
  // TradingView renders V1's color.red with the pre-2023 palette.
  assert.equal(out.priceLines[0].color, '#FF5252');
  // Independent V1 formula: green body spans fund-flow trend ↔ bull/bear line.
  const lo = bars.map((b) => b.low), hi = bars.map((b) => b.high), c = bars.map((b) => b.close);
  const rl = ta.lowest(lo, 27), rh = ta.highest(hi, 27);
  const f = ta.xsa(c.map((v, i) => (v - rl[i]) / (rh[i] - rl[i]) * 100), 5, 1), s = ta.xsa(f, 3, 1);
  const trend = f.map((v, i) => (3 * v - 2 * s[i] - 50) * 1.032 + 50);
  const l34 = ta.lowest(lo, 34), h34 = ta.highest(hi, 34);
  const bbl = ta.ema(bars.map((b, i) => ((2 * b.close + b.high + b.low + b.open) / 5 - l34[i]) / (h34[i] - l34[i]) * 100), 13);
  const [entry, green, , red] = shown;
  for (let i = 40; i < bars.length; i++) {
    const g = green.bars[i];
    if (trend[i] > bbl[i]) { assert.ok(close(g.open, trend[i]) && close(g.close, bbl[i])); assert.equal(green.barColors[i].color, ta.PINE_COLOR.green); }
    else assert.equal(green.barColors[i], null);
    assert.equal(red.barColors[i] != null, trend[i] < bbl[i]);
    if (red.barColors[i]) assert.equal(red.barColors[i].color, '#FF5252');
    const yellow = trend[i] > bbl[i] && trend[i - 1] <= bbl[i - 1] && bbl[i] < 25;
    assert.equal(entry.barColors[i] != null, yellow);
  }
});

test('Banker Fund Flow V2: fund-flow trend, five candle layers, overlay TP/SL and the dashboard', () => {
  const bars = walk(300, 11);
  const spec = byType('tv-blackcat-l3-banker-fund-flow-v2');
  assert.equal(spec.title, '[blackcat] L3 Banker Fund Flow Trend Oscillator V2');
  const out = spec.compute(bars, {});
  const candles = out.series.filter((s) => s.kind === 'candle');
  assert.deepEqual(candles.map((s) => s.title), ['Banker Entry', 'Banker Increase', 'Banker Decrease', 'Banker Exit', 'Banker Rebound']);
  // Independent fund-flow trend at the last bar.
  const lo = bars.map((b) => b.low), hi = bars.map((b) => b.high), c = bars.map((b) => b.close);
  const rl = ta.lowest(lo, 27), rh = ta.highest(hi, 27);
  const rawStoch = c.map((v, i) => (v - rl[i]) / (rh[i] - rl[i]) * 100);
  const f = ta.xsa(rawStoch, 5, 1), s = ta.xsa(f, 3, 1);
  const trendLine = out.series.find((x) => x.title === 'Fund Flow Trend Line');
  assert.ok(close(values(trendLine).at(-1), (3 * f.at(-1) - 2 * s.at(-1) - 50) * 1.032 + 50, 1e-9));
  assert.ok(['Entry Price', 'Take Profit', 'Stop Loss'].every((t) => out.series.find((x) => x.title === t)?.overlay === true));
  assert.equal(out.priceLines.length, 4);
  assert.equal(out.tables[0].rows, 10);
  // A higher-timeframe filter with no data blocks every entry, as in Pine (htfClose > na is false).
  const filtered = spec.compute(bars, { useHtfFilter: true, useShortEntry: false }, { htfBars: [] });
  assert.ok(!filtered.labels.some((l) => /^IN/.test(l.text)));
});

test('Whale Sniper V1: two lines, two zone backgrounds, raw B/S labels, nothing else', () => {
  const bars = walk(400, 5);
  const spec = byType('tv-blackcat-l3-whale-sniper');
  assert.equal(spec.title, '[blackcat] L3 Whale Sniper');
  const out = spec.compute(bars, {});
  assert.deepEqual(out.series.map((s) => s.title), ['Trend', 'Trend [1]']);
  assert.equal(out.tables.length, 0);
  assert.equal(out.priceLines.length, 0);
  assert.ok(out.labels.every((l) => l.text === 'B' || l.text === 'S'));
  // Colours as TradingView's compiled V1 palette: rgba(255,82,82,0.5) and rgba(76,175,80,0.5).
  assert.ok(out.labels.every((l) => l.color === (l.text === 'S' ? 'rgba(255,82,82,0.5)' : 'rgba(76,175,80,0.5)')));
  // Every raw signal is labelled — V1 has no position state or cooldown.
  const c = bars.map((b) => b.close), ll = ta.xll(bars.map((b) => b.low), 5), hh = ta.xhh(bars.map((b) => b.high), 5);
  const k = c.map((v, i) => (v - ll[i]) / (hh[i] - ll[i]) * 100), a = ta.xsa(k, 5, 1), a2 = ta.xsa(a, 3, 1);
  const trend = values(out.series[0]), whale = a.map((v, i) => (Number.isFinite(v) && Number.isFinite(a2[i]) ? 4 * v - 3 * a2[i] : null));
  let expected = 0;
  for (let i = 2; i < bars.length; i++) {
    // ta.crossunder(trend, trend[1]) and trend > 50
    const s = trend[i] != null && trend[i - 1] != null && trend[i - 2] != null && trend[i] < trend[i - 1] && trend[i - 1] >= trend[i - 2] && trend[i] > 50;
    // ta.crossover(whale, 8) and trend < 25
    const b = whale[i] != null && whale[i - 1] != null && whale[i] > 8 && whale[i - 1] <= 8 && trend[i] < 25;
    if (s || b) expected++;
  }
  assert.equal(out.labels.length, expected);
  assert.ok(expected > 0);
});

test('Whale Sniper V2: sniper = 4·xsa(k,5,1) − 3·xsa(xsa(k,5,1),3,1) with pandas_ta windows', () => {
  const bars = walk(200, 3);
  const out = byType('tv-blackcat-l3-whale-sniper-v2').compute(bars, {});
  const c = bars.map((b) => b.close), ll = ta.xll(bars.map((b) => b.low), 5), hh = ta.xhh(bars.map((b) => b.high), 5);
  const k = c.map((v, i) => (v - ll[i]) / (hh[i] - ll[i]) * 100);
  const a = ta.xsa(k, 5, 1), b = ta.xsa(ta.xsa(k, 5, 1), 3, 1);
  const whale = out.series.find((x) => x.title === 'Whale Sniper');
  assert.ok(close(values(whale).at(-1), 4 * a.at(-1) - 3 * b.at(-1)));
  assert.equal(out.tables[0].rows, 7);
});

test('MCDX bars are clamped to 0–20 and the retailer bar is always 20', () => {
  const out = byType('tv-mcdx-smart-money').compute(walk(150), {});
  const banker = values(out.series.find((s) => s.title === 'Banker')).filter((v) => v != null);
  assert.ok(banker.length && banker.every((v) => v >= 0 && v <= 20));
  assert.ok(values(out.series[0]).every((v) => v === 20));
});

test('MCDX matches TradingView "MCDX SmartMoney": Banker MA is EMA 10, purple levels 15/10/5, study colours', () => {
  const out = byType('tv-mcdx-smart-money').compute(walk(150), {});
  const banker = values(out.series.find((s) => s.title === 'Banker')).map((v) => (v == null ? ta.NA : v));
  const ma = values(out.series.find((s) => s.title === 'Banker MA')), want = ta.ema(banker, 10);
  for (let i = 60; i < 150; i++) assert.ok(close(ma[i], want[i], 1e-9));
  assert.deepEqual(out.priceLines.map((l) => [l.price, l.color, l.lineStyle]), [[15, '#9C27B0', 'solid'], [10, '#9C27B0', 'solid'], [5, '#9C27B0', 'solid']]);
  assert.deepEqual(out.series.map((s) => s.style.color), ['#119806', '#FDFF06', '#EF5350', '#2196F3']);
});

test('pre-2023 community scripts keep the literal colours TradingView renders for them', () => {
  const bars = walk(300, 9);
  assert.deepEqual(byType('tv-ema-20-50-100-200').compute(bars, {}).series.map((s) => s.style.color), ['#FF0000', '#FF7F00', '#00FFFF', '#0000FF']);
  const sq = byType('tv-sqzmom-lb').compute(bars, {});
  const used = new Set(sq.series[0].points.map((p) => p.color).filter(Boolean));
  assert.ok([...used].every((c) => ['#00FF00', '#008000', '#FF0000', '#800000'].includes(c)));
  assert.ok(sq.series[1].points.every((p) => !p.color || ['#0000FF', '#000000', '#808080'].includes(p.color)));
  const obv = byType('tv-obv-everget').compute(bars, {});
  assert.ok(obv.fills[0].colors.filter(Boolean).every((c) => c === 'rgba(14,187,35,0.3)' || c === 'rgba(255,0,0,0.3)'));
});

test('higher-timeframe filter only sees a closed higher-timeframe bar (no lookahead)', () => {
  // 4 chart bars per higher-timeframe bar; HTF closes rise, then fall.
  const chart = Array.from({ length: 16 }, (_, i) => ({ time: i * HOUR, open: 1, high: 1, low: 1, close: 1 }));
  const htfCloses = [1, 2, 3, 0];
  const htf = htfCloses.map((c, j) => ({ time: j * 4 * HOUR, open: c, high: c, low: c, close: c }));
  const bull = htfBullSeries(chart, htf, 1); // ema(close,1) == close, so close[1] > ema[1] is never true…
  assert.ok(bull.every((b) => b === false));
  const bull2 = htfBullSeries(chart, htf.map((b, j) => ({ ...b, close: [1, 2, 3, 0][j] })), 2);
  // HTF bar 1 (closes 2) is seen from chart bar 7 (its last), and [1] reads HTF bar 0 → seeded ema is na → false.
  // HTF bar 2 is seen from bar 11; [1] reads HTF bar 1: close 2 > ema2 1.5 → true from bar 11.
  assert.equal(bull2[10], false);
  assert.equal(bull2[11], true);
});

test('Dow structure labels HH/HL in an uptrend, BOS on continuation, CHoCH on the reversal', () => {
  // Price zigzags upward three times, then breaks the last swing low.
  const path = [10, 12, 14, 12, 11, 13, 15, 17, 15, 13, 15, 17, 19, 21, 19, 16, 14, 12, 10, 9, 8];
  const bars = [];
  for (let k = 0; k < path.length; k++) for (let r = 0; r < 3; r++) {
    const v = path[k] + (r - 1) * 0.1;
    bars.push({ time: bars.length * HOUR, open: v, high: v + 0.2, low: v - 0.2, close: v });
  }
  const { swings, breaks } = dowStructure(bars, { left: 3, right: 3 });
  const labels = swings.map((s) => s.label);
  assert.ok(labels.includes('HH') && labels.includes('HL'), labels.join(','));
  assert.ok(breaks.some((b) => b.dir > 0 && b.kind === 'BOS'), JSON.stringify(breaks));
  assert.ok(breaks.some((b) => b.dir < 0 && b.kind === 'CHoCH'));
  const out = DOW_STRUCTURE.compute(bars, {});
  assert.ok(out.lines.length > 0 && out.labels.length > 0);
});

test('CVD follows ta.requestVolumeDelta: candle-direction volume, doji rule, anchor reset', () => {
  const H = HOUR, M = 60000;
  const chart = [0, 1, 2].map((k) => ({ time: k * H, open: 1, high: 1, low: 1, close: 1 }));
  const ib = (t, o, c, v) => ({ time: t, open: o, high: Math.max(o, c), low: Math.min(o, c), close: c, volume: v });
  const intrabars = [
    ib(0, 1, 2, 10), ib(M, 2, 1, 4), // +10, −4 → close 6, high 10, low 0
    ib(H, 1, 1, 5),                   // doji, close == prev close → keeps last direction (sell) → −5
    ib(2 * H, 1, 1.5, 7),             // new anchor at bar 2 → resets to 0, +7
  ];
  const rows = volumeDeltaCandles(chart, intrabars, { anchorBars: [{ time: 0 }, { time: 2 * H }] });
  assert.deepEqual(rows[0], { open: 0, high: 10, low: 0, close: 6 });
  assert.deepEqual(rows[1], { open: 6, high: 6, low: 1, close: 1 });
  assert.deepEqual(rows[2], { open: 0, high: 7, low: 0, close: 7 });
  assert.equal(lowerTimeframeFor('60'), '1');
  assert.equal(lowerTimeframeFor('D'), '5');
  assert.equal(lowerTimeframeFor('W'), '60');
  const out = CVD.compute(chart, {}, { intrabars, anchorBars: [{ time: 0 }, { time: 2 * H }] });
  assert.equal(out.series[0].kind, 'candle');
});

test('every ported indicator emits well-formed Vela output', () => {
  const bars = walk(400, 5);
  for (const spec of [...COMMUNITY_INDICATORS, DOW_STRUCTURE, CVD]) {
    const out = spec.compute(bars, readInputs(spec, {}), { intrabars: bars, anchorBars: [] });
    const ids = [...out.series, ...out.fills, ...out.priceLines, ...out.backgrounds, ...out.labels, ...out.tables, ...(out.lines || [])].map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length, `${spec.type}: duplicate ids`);
    for (const s of out.series) {
      if (s.kind === 'candle') assert.equal(s.bars.length, bars.length, spec.type);
      else {
        assert.equal(s.points.length, bars.length, `${spec.type} ${s.title}`);
        assert.ok(s.points.every((p) => p.value === null || Number.isFinite(p.value)), `${spec.type} ${s.title}`);
      }
    }
    for (const f of out.fills) assert.ok(ids.includes(f.fromSeriesId) && ids.includes(f.toSeriesId), spec.type);
    for (const l of out.labels) assert.ok(Number.isFinite(l.x) && Number.isFinite(l.y), spec.type);
    assert.ok(spec.inputs.every((i) => i.key && i.title && i.defval !== undefined), spec.type);
  }
});
