// TradingView community indicators ported to Vela native indicators.
//
// Each port follows its published Pine source line by line (inputs, defaults, warm-up, colours,
// plot order), so the lines match TradingView's. Authors and licences are credited per indicator
// (see COMMUNITY_INDICATORS[].credit); MPL-2.0 sources stay under MPL-2.0 in this file.
// "MCDX SmartMoney" and "CVD Improved by innerRacers" are closed source on TradingView, so
// those two follow the public formulas they are built on and say so in their titles.
// Pure module: no Vela import, so it runs under node:test.

import {
  NA, isNa, nz, at, div, sma, ema, rma, atr, highest, lowest, stdev, linreg, rsi, obv,
  crossover, crossunder, constant, trueRangeNa, xsa, xll, xhh, opens, highs, lows, closes, volumes,
  PINE_COLOR as C, withTransp,
} from './pine-ta.js';

// ---------------------------------------------------------------------------------------------
// Output builder: Pine-shaped calls (plot / plotcandle / fill / hline / bgcolor / label / table)
// that produce Vela's NativeIndicatorOutput. Pane ids are stamped by the chart.
// ---------------------------------------------------------------------------------------------
export function stepOf(bars) {
  const gaps = [];
  for (let i = 1; i < bars.length; i++) { const g = bars[i].time - bars[i - 1].time; if (g > 0) gaps.push(g); }
  gaps.sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)] : 60000;
}
const finite = (v) => (v != null && Number.isFinite(v) ? v : null);

export class PineOutput {
  constructor(type, bars) {
    this.type = type; this.bars = bars; this.n = 0;
    this.series = []; this.fills = []; this.priceLines = []; this.backgrounds = []; this.labels = []; this.tables = []; this.lines = [];
  }
  id(kind, key) { return `${this.type}:${kind}:${key}:${this.n++}`; }
  /** plot(): kind line | histogram | columns | circles | cross | step | area. `colors` per bar (null = na colour). */
  plot(title, values, { color, colors, width = 1, kind = 'line', lineStyle = 'solid', overlay = false, display, base, hidden = false } = {}) {
    const id = this.id('plot', title);
    const points = this.bars.map((b, i) => {
      const c = colors ? colors[i] : color;
      // An `na` colour hides that bar's point in Pine.
      const p = { time: b.time, value: c === null ? null : finite(values[i]) };
      if (colors && c) p.color = c;
      return p;
    });
    this.series.push({
      id, title, paneId: '', kind, points,
      style: { color: color ?? (colors?.find(Boolean) || C.blue), width, lineStyle, ...(base != null ? { base } : {}) },
      ...(overlay ? { overlay: true } : {}),
      ...(hidden ? { visible: false } : display ? { display } : {}),
    });
    return id;
  }
  /** A series that only anchors a fill (Pine fill between two hlines). */
  anchor(title, value) { return this.plot(title, constant(this.bars.length, value), { hidden: true }); }
  /** plotcandle(): rows[i] = {open, high, low, close} or null; colors[i] = body colour or null (na → not drawn). */
  plotcandle(title, rows, colors) {
    const id = this.id('candle', title);
    const bars = this.bars.map((b, i) => {
      const r = rows[i], c = colors[i];
      if (!r || !c || [r.open, r.high, r.low, r.close].some(isNa)) return { time: b.time, open: NA, high: NA, low: NA, close: NA };
      return { time: b.time, open: r.open, high: Math.max(r.open, r.high, r.low, r.close), low: Math.min(r.open, r.high, r.low, r.close), close: r.close };
    });
    this.series.push({
      id, title, paneId: '', kind: 'candle', bars,
      style: { up: C.green, down: C.red },
      barColors: colors.map((c) => (c ? { color: c, wickColor: c, borderColor: c } : null)),
    });
    return id;
  }
  fill(fromId, toId, { color, colors } = {}) {
    this.fills.push({ id: this.id('fill', `${fromId}|${toId}`), paneId: '', fromSeriesId: fromId, toSeriesId: toId, ...(color ? { color } : {}), ...(colors ? { colors } : {}) });
  }
  hline(title, price, { color = C.gray, lineStyle = 'dashed', width = 1 } = {}) {
    this.priceLines.push({ id: this.id('hline', title), paneId: '', price, color, lineStyle, width, title });
  }
  /** bgcolor(): colors[i] or null; consecutive equal colours merge into one span. */
  bgcolor(colors, { overlay = false } = {}) {
    const step = stepOf(this.bars);
    let start = -1;
    const flush = (end) => {
      const from = this.bars[start].time;
      const to = end < this.bars.length ? this.bars[end].time : this.bars[this.bars.length - 1].time + step;
      this.backgrounds.push({ id: this.id('bg', from), paneId: '', from, to, color: colors[start], ...(overlay ? { overlay: true } : {}) });
    };
    for (let i = 0; i <= this.bars.length; i++) {
      const c = i < this.bars.length ? colors[i] : null;
      if (start >= 0 && c !== colors[start]) { flush(i); start = -1; }
      if (start < 0 && c) start = i;
    }
  }
  /** label.new(bar_index, y, text, ...) */
  label(i, y, text, { style = 'label_down', color, textColor = C.white, size = 'small', yloc = 'price', tooltip, overlay = false } = {}) {
    this.labels.push({
      id: this.id('label', i), paneId: '', xloc: 'bar_time', x: this.bars[i].time, y: isNa(y) ? 0 : y, yloc,
      text, style, color, textColor, size, textAlign: 'center', fontFamily: 'default',
      ...(tooltip ? { tooltip } : {}), ...(overlay ? { overlay: true } : {}),
    });
  }
  /** table.new + table.cell, rows of [left, right, rightColor]. */
  table(rows, { position = 'top_right', bgColor = withTransp(C.black, 60) } = {}) {
    const cell = (text, textColor) => ({ text, textColor, hAlign: 'center', vAlign: 'center', textSize: 'tiny', fontFamily: 'default', bold: false, italic: false });
    this.tables.push({
      id: this.id('table', position), paneId: '', position, columns: 2, rows: rows.length, bgColor, frameWidth: 0, borderWidth: 1,
      cells: rows.map(([a, b, c]) => [cell(a, C.white), cell(b, c || C.white)]), merges: [],
    });
  }
  /** Pine keeps only the newest `max_labels_count` labels / `max_lines_count` lines. */
  build(maxLabels = 500) {
    const labels = this.labels.length > maxLabels ? this.labels.slice(-maxLabels) : this.labels;
    const lines = this.lines.length > maxLabels ? this.lines.slice(-maxLabels) : this.lines;
    return { series: this.series, fills: this.fills, priceLines: this.priceLines, backgrounds: this.backgrounds, labels, tables: this.tables, ...(lines.length ? { lines } : {}) };
  }
}

/**
 * request.security(sym, htf, [close[1], ta.ema(close, len)[1]], lookahead_off) → per chart bar
 * `htfClose > htfEma`. With lookahead off a chart bar sees the higher-timeframe bar it sits in
 * only once that bar has closed (its last chart bar, or the live bar); earlier chart bars still
 * see the previous one. The `[1]` then steps one more higher-timeframe bar back.
 */
export function htfBullSeries(bars, htfBars, len) {
  const out = new Array(bars.length).fill(false);
  if (!htfBars?.length || !bars.length) return out;
  const hc = closes(htfBars), he = ema(hc, len);
  const step = stepOf(bars), htfStep = stepOf(htfBars);
  let j = -1;
  for (let i = 0; i < bars.length; i++) {
    while (j + 1 < htfBars.length && htfBars[j + 1].time <= bars[i].time) j++;
    if (j < 0) continue;
    const barEnd = i + 1 < bars.length ? bars[i + 1].time : bars[i].time + step;
    const htfEnd = j + 1 < htfBars.length ? htfBars[j + 1].time : htfBars[j].time + htfStep;
    const visible = barEnd >= htfEnd || i === bars.length - 1 ? j : j - 1;
    const k = visible - 1;
    out[i] = k >= 0 && hc[k] > he[k];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Input helpers (Vela InputSchema)
// ---------------------------------------------------------------------------------------------
const int = (key, title, defval, min = 1, max = 5000, extra = {}) => ({ key, title, type: 'int', defval, min, max, step: 1, ...extra });
const float = (key, title, defval, min = 0, max = 1e6, step = 0.1, extra = {}) => ({ key, title, type: 'float', defval, min, max, step, ...extra });
const bool = (key, title, defval, extra = {}) => ({ key, title, type: 'bool', defval, ...extra });
const choice = (key, title, defval, options, extra = {}) => ({ key, title, type: 'string', defval, options, ...extra });
/** Colour constants of Pine v1–v4 scripts as TradingView still renders them (read from each study's
 *  default styles/palettes on TradingView). Today's Pine palette (PINE_COLOR) only applies to scripts
 *  saved after 2023, so the older community scripts must keep these literal values to look the same. */
const OLD = Object.freeze({ red: '#FF0000', orange: '#FF7F00', aqua: '#00FFFF', blue: '#0000FF', lime: '#00FF00',
  green: '#008000', maroon: '#800000', black: '#000000', gray: '#808080' });
const SOURCE_OPTIONS = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4'];
const source = (key = 'src', title = 'Source', defval = 'close') => choice(key, title, defval, SOURCE_OPTIONS);

/** Resolved input values: saved value when valid, else the declared default. */
export function readInputs(spec, inputs = {}) {
  const out = {};
  for (const s of spec.inputs) {
    const v = inputs[s.key];
    if (s.type === 'int' || s.type === 'float') out[s.key] = typeof v === 'number' && Number.isFinite(v) ? v : s.defval;
    else if (s.type === 'bool') out[s.key] = typeof v === 'boolean' ? v : s.defval;
    else out[s.key] = typeof v === 'string' && (!s.options || s.options.includes(v)) ? v : s.defval;
  }
  return out;
}
export function sourceSeries(bars, name) {
  return bars.map((b) => {
    switch (name) {
      case 'open': return b.open;
      case 'high': return b.high;
      case 'low': return b.low;
      case 'hl2': return (b.high + b.low) / 2;
      case 'hlc3': return (b.high + b.low + b.close) / 3;
      case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4;
      case 'hlcc4': return (b.high + b.low + b.close + b.close) / 4;
      default: return b.close;
    }
  });
}
const fmt = (v, d = 2) => (isNa(v) ? '-' : Number(v).toFixed(d));
const priceText = (v, bars) => {
  if (isNa(v)) return '-';
  const ref = Math.abs(bars.at(-1)?.close ?? v);
  return Number(v).toFixed(ref >= 1000 ? 2 : ref >= 1 ? 4 : 6).replace(/\.?0+$/, (m) => (m.includes('.') ? '' : m));
};

// ---------------------------------------------------------------------------------------------
// EMA Ribbon [Krypt] — fskrypt (TradingView open source)
// ---------------------------------------------------------------------------------------------
const ribbonColors = ['#f5eb5d', '#f5b771', '#f5b056', '#f57b4e', '#f56d58', '#f57d51', '#f55151', '#aa2707'];
const emaRibbon = {
  type: 'tv-ema-ribbon-krypt',
  title: 'EMA Ribbon [Krypt]', shortTitle: 'EMA Ribbon', overlay: true,
  credit: 'fskrypt — https://www.tradingview.com/script/T0Pdlvtu-EMA-Ribbon-Krypt/',
  inputs: [
    ...[20, 25, 30, 35, 40, 45, 50, 55].map((d, k) => int(`length${k + 1}`, `MA-${k + 1} period`, d)),
    source(),
    int('dropCandles', 'Drop first N candles', 1, 0),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars);
    const src = sourceSeries(bars, p.src);
    // dropn(src, n) => na(src[n]) ? na : src
    const price = src.map((v, i) => (isNa(at(src, i, p.dropCandles)) ? NA : v));
    ribbonColors.forEach((color, k) => out.plot(`MA-${k + 1}`, ema(price, p[`length${k + 1}`]), { color, width: 2 }));
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// EMA 20/50/100/200 — drsweets (TradingView open source)
// ---------------------------------------------------------------------------------------------
const ema4 = {
  type: 'tv-ema-20-50-100-200',
  title: 'EMA 20/50/100/200', overlay: true,
  credit: 'drsweets — https://www.tradingview.com/script/48ZWvclR-EMA-20-50-100-200/',
  inputs: [],
  compute(bars) {
    const out = new PineOutput(this.type, bars), c = closes(bars);
    out.plot('EMA 20', ema(c, 20), { color: OLD.red });
    out.plot('EMA 50', ema(c, 50), { color: OLD.orange });
    out.plot('EMA 100', ema(c, 100), { color: OLD.aqua });
    out.plot('EMA 200', ema(c, 200), { color: OLD.blue });
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// GMMA fill — matsu_bitmex (TradingView open source)
// ---------------------------------------------------------------------------------------------
const gmmaFill = {
  type: 'tv-gmma-fill',
  title: 'GMMA fill', overlay: true,
  credit: 'matsu_bitmex — https://www.tradingview.com/script/tQd1WcFn/',
  inputs: [
    source('src', 'source'),
    ...[3, 5, 8, 10, 12, 15].map((d, k) => int(`len${k + 1}`, `short length ${k + 1}`, d)),
    ...[30, 35, 40, 45, 50, 60].map((d, k) => int(`len${k + 7}`, `long length ${k + 1}`, d)),
    bool('trend_color', 'trend color', false),
    choice('disp_gcdc', 'display GC/DC', 'na', ['na', 'circles', 'label']),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length;
    const src = sourceSeries(bars, p.src);
    const s = [1, 2, 3, 4, 5, 6].map((k) => ema(src, p[`len${k}`]));
    const l = [7, 8, 9, 10, 11, 12].map((k) => ema(src, p[`len${k}`]));
    const ordered = (arr, i, dir) => arr.every((x, k) => k === 0 || (dir > 0 ? arr[k - 1][i] > x[i] : arr[k - 1][i] < x[i]));
    const colorS = [], colorL = [];
    for (let i = 0; i < n; i++) {
      const tc = p.trend_color;
      colorS[i] = tc && ordered(s, i, 1) ? '#32cd32' : tc && ordered(s, i, -1) ? OLD.red : tc ? OLD.gray : '#32cd32';
      colorL[i] = tc && ordered(l, i, 1) ? '#32cd32' : tc && ordered(l, i, -1) ? OLD.red : tc ? OLD.gray : OLD.red;
    }
    const lIds = l.map((v, k) => out.plot(`long ${k + 1}`, v, { colors: colorL, width: k === 0 || k === 5 ? 2 : 1 }));
    const sIds = s.map((v, k) => out.plot(`short ${k + 1}`, v, { colors: colorS, width: k === 0 || k === 5 ? 2 : 1 }));
    out.fill(lIds[0], lIds[5], { colors: colorL.map((c) => withTransp(c, 80)) });
    out.fill(sIds[0], sIds[5], { colors: colorS.map((c) => withTransp(c, 80)) });
    // GC / DC
    const crossFlag = (g, i) => (l.every((x) => g[i] > x[i]) ? 1 : l.every((x) => g[i] < x[i]) ? -1 : 0);
    const s6flag = s[5].map((_, i) => crossFlag(s[5], i));
    const zero = constant(n, 0);
    const gc = [], dc = [];
    for (let i = 0; i < n; i++) {
      const cnt = [0, 1, 2, 3, 4].reduce((a, k) => a + crossFlag(s[k], i), 0);
      gc[i] = cnt === 5 && crossover(s6flag, zero, i);
      dc[i] = cnt === -5 && crossunder(s6flag, zero, i);
      if (p.disp_gcdc === 'label' && gc[i]) out.label(i, NA, 'GC', { style: 'label_down', color: OLD.green, yloc: 'abovebar' });
      if (p.disp_gcdc === 'label' && dc[i]) out.label(i, NA, 'DC', { style: 'label_up', color: OLD.maroon, yloc: 'belowbar' });
    }
    if (p.disp_gcdc === 'circles') out.plot('GC/DC circles', s[5], { kind: 'circles', width: 4, colors: gc.map((g, i) => (g ? OLD.lime : dc[i] ? OLD.red : null)) });
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// On Balance Volume — everget (MIT)
// ---------------------------------------------------------------------------------------------
const obvEverget = {
  type: 'tv-obv-everget',
  title: 'On Balance Volume', shortTitle: 'OBV', overlay: false,
  credit: 'Alex Orekhov (everget), MIT licence — the Pine v4 version (inputs and colours as on TradingView charts)',
  inputs: [
    bool('showSignal', 'Show Signal ?', true),
    choice('signalType', 'Signal Smoothing Type', 'SMA', ['EMA', 'SMA']),
    int('signalLength', 'Signal Smoothing Length', 21),
    bool('highlightCrossovers', 'Highlight Crossovers ?', false),
    bool('applyFilling', 'Apply Ribbon Filling ?', true),
    source(),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length;
    // cum(change(src) > 0 ? volume : change(src) < 0 ? -volume : 0)
    const src = sourceSeries(bars, p.src);
    const o = p.src === 'close' ? obv(bars) : (() => { let sum = 0; return bars.map((b, i) => { if (i > 0) { const t = Math.sign(src[i] - src[i - 1]) * b.volume; if (!isNa(t)) sum += t; } return sum; }); })();
    const signal = p.signalType === 'EMA' ? ema(o, p.signalLength) : sma(o, p.signalLength);
    const bull = '#0ebb23', bear = OLD.red;
    const trend = o.map((v, i) => (v > signal[i] ? bull : bear));
    const obvId = out.plot('OBV', o, { colors: p.applyFilling ? trend : null, color: p.applyFilling ? undefined : '#0094ff', width: 2 });
    const sigId = out.plot('Signal', p.showSignal ? signal : constant(n, NA), { colors: p.applyFilling ? trend : null, color: p.applyFilling ? undefined : '#ff6a00' });
    if (p.applyFilling) out.fill(obvId, sigId, { colors: o.map((v, i) => withTransp(v > signal[i] ? bull : bear, 70)) });
    if (p.highlightCrossovers) {
      const up = o.map((v, i) => (crossover(o, signal, i) ? v : NA));
      const dn = o.map((v, i) => (crossunder(o, signal, i) ? v : NA));
      out.plot('Crossover Mark', up, { kind: 'circles', width: 3, color: OLD.green });
      out.plot('Crossunder Mark', dn, { kind: 'circles', width: 3, color: OLD.red });
    }
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// Squeeze Momentum Indicator [LazyBear] — SQZMOM_LB (TradingView open source)
// ---------------------------------------------------------------------------------------------
const sqzmom = {
  type: 'tv-sqzmom-lb',
  title: 'Squeeze Momentum Indicator [LazyBear]', shortTitle: 'SQZMOM_LB', overlay: false,
  credit: 'LazyBear — https://www.tradingview.com/script/nqQ1DT5a-Squeeze-Momentum-Indicator-LazyBear/',
  inputs: [
    int('length', 'BB Length', 20),
    float('mult', 'BB MultFactor', 2.0),
    int('lengthKC', 'KC Length', 20),
    float('multKC', 'KC MultFactor', 1.5),
    bool('useTrueRange', 'Use TrueRange (KC)', true),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length;
    const source = closes(bars), h = highs(bars), lo = lows(bars);
    const basis = sma(source, p.length);
    // As published: the BB deviation uses multKC (not mult). Kept so values match TradingView.
    const dev = stdev(source, p.length).map((v) => p.multKC * v);
    const range = p.useTrueRange ? trueRangeNa(bars) : bars.map((b) => b.high - b.low);
    const ma = sma(source, p.lengthKC), rangema = sma(range, p.lengthKC);
    const hh = highest(h, p.lengthKC), ll = lowest(lo, p.lengthKC), smaC = sma(source, p.lengthKC);
    const val = linreg(source.map((v, i) => v - ((hh[i] + ll[i]) / 2 + smaC[i]) / 2), p.lengthKC, 0);
    const bcolor = [], scolor = [];
    for (let i = 0; i < n; i++) {
      const upperBB = basis[i] + dev[i], lowerBB = basis[i] - dev[i];
      const upperKC = ma[i] + rangema[i] * p.multKC, lowerKC = ma[i] - rangema[i] * p.multKC;
      const sqzOn = lowerBB > lowerKC && upperBB < upperKC;
      const sqzOff = lowerBB < lowerKC && upperBB > upperKC;
      const noSqz = !sqzOn && !sqzOff;
      const prev = nz(at(val, i, 1));
      bcolor[i] = val[i] > 0 ? (val[i] > prev ? OLD.lime : OLD.green) : (val[i] < prev ? OLD.red : OLD.maroon);
      scolor[i] = noSqz ? OLD.blue : sqzOn ? OLD.black : OLD.gray;
    }
    out.plot('Momentum', val, { kind: 'histogram', colors: bcolor, width: 4 });
    out.plot('Squeeze', constant(n, 0), { kind: 'cross', colors: scolor, width: 2 });
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// [blackcat] L3 Banker Fund Flow Trend Oscillator — blackcat1402 (MPL-2.0)
// V1 is the version on most TradingView charts; V2 (a later update of the same script) adds the
// governed signals, labels, TP/SL, background and dashboard on top of the same V1 algorithm.
// ---------------------------------------------------------------------------------------------
/** calculate_banker_fund_flow: fund-flow trend and bull/bear line (V1 algorithm). */
function bankerCore(bars, p) {
  const h = highs(bars), lo = lows(bars), c = closes(bars);
  const typical = bars.map((b) => (2 * b.close + b.high + b.low + b.open) / 5);
  const lowestLow = lowest(lo, p.bandLen), highestHigh = highest(h, p.bandLen);
  const rawLow = lowest(lo, p.rawLen), rawHigh = highest(h, p.rawLen);
  const rawStoch = c.map((v, i) => { const r = rawHigh[i] - rawLow[i]; return r === 0 ? NA : (v - rawLow[i]) / r * 100; });
  const fast = xsa(rawStoch, p.smoothFastLen, p.smoothWeight);
  const slow = xsa(fast, p.smoothSlowLen, p.smoothWeight);
  const trend = fast.map((f, i) => (3 * f - 2 * slow[i] - 50) * 1.032 + 50);
  const bbl = ema(typical.map((t, i) => { const r = highestHigh[i] - lowestLow[i]; return r === 0 ? NA : (t - lowestLow[i]) / r * 100; }), p.bullBearEmaLen);
  return { trend, bbl };
}
/** Candle-state booleans (V1 semantics): yellow entry, green, white, red, blue. */
function bankerStates(fft, bbl, entryZone, declineRatio, i) {
  // find_recent_value(fund_flow_trend * ratio, 1)
  let pullbackRef = NA;
  for (let k = 0; k <= 1; k++) { const v = at(fft, i, k) * declineRatio; if (isNa(pullbackRef) || !isNa(v)) pullbackRef = v; }
  return {
    isYellow: crossover(fft, bbl, i) && bbl[i] < entryZone,
    isGreen: fft[i] > bbl[i], isWhite: fft[i] < pullbackRef, isRed: fft[i] < bbl[i],
    isBlue: fft[i] < bbl[i] && fft[i] > pullbackRef,
  };
}
/** color.red as the V1 scripts render on TradingView: they were compiled with the pre-2023 palette
 *  (the study's default palettes read rgba(255,82,82,…)), not today's #F23645. */
const TV_RED_V1 = '#FF5252';
/** The five plotcandle layers, in script order (later ones paint on top). */
function bankerCandles(out, bars, fft, bbl, st, red = C.red) {
  const body = fft.map((f, i) => ({ open: f, high: bbl[i], low: f, close: bbl[i] }));
  out.plotcandle('Banker Entry', bars.map(() => ({ open: 0, high: 50, low: 0, close: 50 })), st.map((s) => (s.isYellow ? C.yellow : null)));
  out.plotcandle('Banker Increase', body, st.map((s) => (s.isGreen ? C.green : null)));
  out.plotcandle('Banker Decrease', body, st.map((s) => (s.isWhite ? C.white : null)));
  out.plotcandle('Banker Exit', body, st.map((s) => (s.isRed ? red : null)));
  out.plotcandle('Banker Rebound', body, st.map((s) => (s.isBlue ? C.blue : null)));
}
function bankerLevels(out, ob, os, weak, strong, { red = C.red, fills = true } = {}) {
  out.hline('Overbought', ob, { color: red, lineStyle: 'dotted' });
  out.hline('Oversold', os, { color: C.yellow, lineStyle: 'dotted' });
  out.hline('Weak', weak, { color: C.lime, lineStyle: 'dotted' });
  out.hline('Strong', strong, { color: C.fuchsia, lineStyle: 'dotted' });
  if (!fills) return;
  out.fill(out.anchor('Oversold band', os), out.anchor('Weak band', weak), { color: withTransp(C.yellow, 70) });
  out.fill(out.anchor('Overbought band', ob), out.anchor('Strong band', strong), { color: withTransp(C.fuchsia, 70) });
}
const BANKER_V1 = { rawLen: 27, smoothFastLen: 5, smoothSlowLen: 3, smoothWeight: 1, bandLen: 34, bullBearEmaLen: 13 };
const bankerFundFlowV1 = {
  type: 'tv-blackcat-l3-banker-fund-flow',
  title: '[blackcat] L3 Banker Fund Flow Trend Oscillator', overlay: false,
  credit: '© blackcat1402, MPL-2.0 — https://www.tradingview.com/script/791WkWcm-blackcat-L3-Banker-Fund-Flow-Trend-Oscillator/ (V1)',
  // V1 hard-codes every value. The one setting mirrors TradingView's Style tab: the two band fills
  // (yellow 20–10, fuchsia 80–90) are hidden by default, as on the user's TradingView chart.
  inputs: [bool('showFills', 'Band fills', false)],
  compute(bars, raw) {
    const p = readInputs(this, raw);
    const out = new PineOutput(this.type, bars);
    const { trend, bbl } = bankerCore(bars, BANKER_V1);
    bankerCandles(out, bars, trend, bbl, bars.map((_, i) => bankerStates(trend, bbl, 25, 0.95, i)), TV_RED_V1);
    bankerLevels(out, 80, 20, 10, 90, { red: TV_RED_V1, fills: p.showFills });
    return out.build();
  },
};
const GRP_OSC = 'Oscillator Settings', GRP_SIG = 'Signal Governance', GRP_FLT = 'Signal Filters', GRP_RSK = 'Risk Management', GRP_VIS = 'Visual';
const bankerFundFlow = {
  type: 'tv-blackcat-l3-banker-fund-flow-v2',
  title: '[blackcat] L3 Banker Fund Flow Trend Oscillator V2', overlay: false,
  credit: '© blackcat1402, MPL-2.0 — https://www.tradingview.com/script/791WkWcm-blackcat-L3-Banker-Fund-Flow-Trend-Oscillator/',
  /** Extra bars this script requests: the filter timeframe, only while the filter is on. */
  requests(p) { return p.useHtfFilter ? [{ key: 'htfBars', timeframe: p.htfTf, depth: 'chart' }] : []; },
  inputs: [
    int('rawLen', 'Raw Stochastic Length', 27, 2, 5000, { group: GRP_OSC }),
    int('smoothFastLen', 'Fast Smoothing Length', 5, 1, 5000, { group: GRP_OSC }),
    int('smoothSlowLen', 'Slow Smoothing Length', 3, 1, 5000, { group: GRP_OSC }),
    float('smoothWeight', 'Smoothing Weight', 1.0, 0, 1e6, 0.5, { group: GRP_OSC }),
    int('bandLen', 'Bull/Bear Band Length', 34, 2, 5000, { group: GRP_OSC }),
    int('bullBearEmaLen', 'Bull/Bear EMA Length', 13, 1, 5000, { group: GRP_OSC }),
    float('declineRatio', 'Pullback Ratio', 0.95, 0.5, 1, 0.01, { group: GRP_OSC }),
    float('entryZone', 'Entry Zone Threshold', 25, 0, 100, 1, { group: GRP_OSC }),
    float('exitZone', 'Exit Zone Threshold', 75, 0, 100, 1, { group: GRP_OSC }),
    float('obLevel', 'Overbought Level', 80, 50, 100, 1, { group: GRP_OSC }),
    float('strongLevel', 'Strong Level', 90, 50, 100, 1, { group: GRP_OSC }),
    float('osLevel', 'Oversold Level', 20, 0, 50, 1, { group: GRP_OSC }),
    float('weakLevel', 'Weak Level', 10, 0, 50, 1, { group: GRP_OSC }),
    bool('useExitSignal', 'Enable Governed Exit Signal', true, { group: GRP_SIG }),
    bool('useShortEntry', 'Enable Short Entry Signals', true, { group: GRP_SIG }),
    bool('allowReverse', 'Allow Reverse Entry (SAR)', true, { group: GRP_SIG }),
    int('cooldownBars', 'Cooldown Bars', 3, 0, 5000, { group: GRP_SIG }),
    bool('useZoneEntry', 'Zone Breakout Entry', true, { group: GRP_SIG }),
    bool('useOsRecovery', 'Oversold Recovery Entry', true, { group: GRP_SIG }),
    bool('useObRollExit', 'Overbought Rollover Exit', true, { group: GRP_SIG }),
    bool('useFlipExit', 'Trend-Line Flip Exit', false, { group: GRP_SIG }),
    bool('useVolFilter', 'Require Volume Confirmation', true, { group: GRP_FLT }),
    int('volLen', 'Volume SMA Length', 20, 1, 5000, { group: GRP_FLT }),
    float('volMult', 'Volume Multiplier', 1.0, 0.1, 1e6, 0.1, { group: GRP_FLT }),
    bool('useStrengthFilter', 'Require Trend Alignment on Entry', true, { group: GRP_FLT }),
    bool('useHtfFilter', 'Higher-Timeframe Trend Filter', false, { group: GRP_FLT }),
    { key: 'htfTf', title: 'Filter Timeframe', type: 'timeframe', defval: '240', group: GRP_FLT },
    int('htfLen', 'HTF EMA Length', 50, 1, 5000, { group: GRP_FLT }),
    bool('useNoiseFilter', 'Skip Wide-Range Bars', false, { group: GRP_FLT }),
    float('maxRangeMult', 'Max Range x ATR', 2.5, 0.5, 1e6, 0.5, { group: GRP_FLT }),
    float('hysteresis', 'Cross Hysteresis (points)', 0, 0, 25, 0.5, { group: GRP_FLT }),
    int('noiseSmoothLen', 'Extra Smoothing Length', 1, 1, 5000, { group: GRP_FLT }),
    bool('useAtrStops', 'Enable ATR Take-Profit/Stop-Loss', true, { group: GRP_RSK }),
    int('atrLen', 'ATR Length', 14, 1, 5000, { group: GRP_RSK }),
    float('tpMult', 'Take Profit x ATR', 3.0, 0.5, 1e6, 0.5, { group: GRP_RSK }),
    float('slMult', 'Stop Loss x ATR', 1.5, 0.5, 1e6, 0.5, { group: GRP_RSK }),
    bool('showDash', 'Show Status Dashboard', true, { group: GRP_VIS }),
    bool('showBg', 'Show Bull/Bear Background', true, { group: GRP_VIS }),
    bool('showLabels', 'Show Entry/Exit Labels', true, { group: GRP_VIS }),
    bool('showTrendLine', 'Show Trend Line', true, { group: GRP_VIS }),
    bool('showTpSl', 'Show Entry/TP/SL on Price Chart', true, { group: GRP_VIS }),
    bool('showSignalLabels', 'Show Signal Labels (IN/OUT/TP/SL)', true, { group: GRP_VIS }),
  ],
  compute(bars, raw, extra = {}) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length;
    const h = highs(bars), lo = lows(bars), c = closes(bars), vol = volumes(bars);
    const { trend: trend0, bbl } = bankerCore(bars, p);
    const fft = ema(trend0, p.noiseSmoothLen);
    const atrVal = atr(bars, p.atrLen), volSma = sma(vol, p.volLen);
    const crossLevel = bbl.map((v) => v + p.hysteresis);
    const entryZ = constant(n, p.entryZone), exitZ = constant(n, p.exitZone), osL = constant(n, p.osLevel), obL = constant(n, p.obLevel);
    const htf = p.useHtfFilter ? htfBullSeries(bars, extra.htfBars, p.htfLen) : null;

    let posState = 0, lastSignalBar = -1, entryCount = 0, exitCount = 0, reLongCount = 0, reShortCount = 0;
    let entryPrice = NA, tpPrice = NA, slPrice = NA;
    const entryLine = new Array(n).fill(NA), tpLine = new Array(n).fill(NA), slLine = new Array(n).fill(NA);
    const states = [], isYellowA = [], isGreenA = [], isWhiteA = [], isRedA = [], isBlueA = [], posA = [];
    let last = {};
    for (let i = 0; i < n; i++) {
      const volOK = !p.useVolFilter || vol[i] > volSma[i] * p.volMult;
      const strengthLongOK = !p.useStrengthFilter || fft[i] > at(fft, i, 1);
      const strengthShortOK = !p.useStrengthFilter || fft[i] < at(fft, i, 1);
      const noiseOK = !p.useNoiseFilter || h[i] - lo[i] < atrVal[i] * p.maxRangeMult;
      const htfBull = htf ? htf[i] === true : false;
      const htfBullOK = !p.useHtfFilter || htfBull;
      const htfBearOK = !p.useHtfFilter || !htfBull;
      const gateLong = volOK && strengthLongOK && noiseOK && htfBullOK;
      const gateShort = volOK && strengthShortOK && noiseOK && htfBearOK;
      const crossEntry = crossover(fft, crossLevel, i) && bbl[i] < p.entryZone;
      const zoneEntry = p.useZoneEntry && crossover(bbl, entryZ, i);
      const osRecoverEntry = p.useOsRecovery && crossover(fft, osL, i);
      const anyEntry = crossEntry || zoneEntry || osRecoverEntry;
      const mirrorExitCross = crossunder(fft, crossLevel, i), obRollCross = crossunder(fft, obL, i);
      const flipCross = crossunder(fft, bbl, i), zoneShortCross = crossunder(bbl, exitZ, i);
      const mirrorExit = p.useExitSignal && mirrorExitCross && bbl[i] > p.exitZone;
      const obRollExit = p.useObRollExit && obRollCross;
      const flipExit = p.useFlipExit && flipCross;
      const anyExit = mirrorExit || obRollExit || flipExit;
      const shortCross = mirrorExitCross && bbl[i] > p.exitZone;
      const shortZone = p.useZoneEntry && zoneShortCross;
      const shortObRoll = p.useObRollExit && obRollCross;
      const shortFlip = p.useFlipExit && flipCross;
      const anyShortEntry = p.useShortEntry && (shortCross || shortZone || shortObRoll || shortFlip);
      const cooldownOK = lastSignalBar < 0 || i - lastSignalBar > p.cooldownBars;
      const longEntryOK = anyEntry && gateLong, shortEntryOK = anyShortEntry && gateShort;
      const longEvt = longEntryOK && cooldownOK, shortEvt = shortEntryOK && cooldownOK;
      const longExitEvt = anyEntry && cooldownOK, shortExitEvt = (anyExit || anyShortEntry) && cooldownOK;
      let govEntry = false, govExit = false, govShortEntry = false, govShortExit = false, govReLong = false, govReShort = false, revLong = false, revShort = false;
      if (cooldownOK) {
        if (posState === 0) { if (longEvt) govEntry = true; else if (shortEvt) govShortEntry = true; }
        else if (posState === 1) {
          if (longEvt) govReLong = true;
          else if (shortExitEvt) { if (p.allowReverse && shortEntryOK) { govShortEntry = true; revShort = true; } else govExit = true; }
        } else {
          if (shortEvt) govReShort = true;
          else if (longExitEvt) { if (p.allowReverse && longEntryOK) { govEntry = true; revLong = true; } else govShortExit = true; }
        }
      }
      const setLevels = (dir) => { if (p.useAtrStops) { entryPrice = c[i]; tpPrice = c[i] + dir * atrVal[i] * p.tpMult; slPrice = c[i] - dir * atrVal[i] * p.slMult; } };
      if (govEntry) { posState = 1; lastSignalBar = i; entryCount++; if (revLong) exitCount++; setLevels(1); }
      if (govShortEntry) { posState = -1; lastSignalBar = i; entryCount++; if (revShort) exitCount++; setLevels(-1); }
      if (govReLong) { lastSignalBar = i; reLongCount++; setLevels(1); }
      if (govReShort) { lastSignalBar = i; reShortCount++; setLevels(-1); }
      if (govExit || govShortExit) { posState = 0; lastSignalBar = i; exitCount++; entryPrice = tpPrice = slPrice = NA; }
      const tpHit = p.useAtrStops && !isNa(tpPrice) && ((posState === 1 && h[i] >= tpPrice) || (posState === -1 && lo[i] <= tpPrice));
      const slHit = p.useAtrStops && !isNa(slPrice) && ((posState === 1 && lo[i] <= slPrice) || (posState === -1 && h[i] >= slPrice));
      if (tpHit || slHit) { posState = 0; lastSignalBar = i; exitCount++; entryPrice = tpPrice = slPrice = NA; }
      const st = states[i] = bankerStates(fft, bbl, p.entryZone, p.declineRatio, i);
      const { isYellow, isGreen, isWhite, isRed, isBlue } = st, bankerEntry = isYellow;
      isYellowA[i] = isYellow; isGreenA[i] = isGreen; isWhiteA[i] = isWhite; isRedA[i] = isRed; isBlueA[i] = isBlue; posA[i] = posState;
      entryLine[i] = entryPrice; tpLine[i] = tpPrice; slLine[i] = slPrice;
      const tip = (txt) => `${txt} @ ${priceText(c[i], bars)}${p.useAtrStops ? `\nTP ${priceText(tpPrice, bars)} | SL ${priceText(slPrice, bars)}` : ''}`;
      if (p.showLabels && bankerEntry) out.label(i, fft[i], 'Banker In', { style: 'label_up', color: withTransp(C.yellow, 10), textColor: C.black });
      if (p.showSignalLabels) {
        const inSuffix = (crossEntry ? ' ·XB' : '') + (zoneEntry ? ' ·ZB' : '') + (osRecoverEntry ? ' ·OSR' : '');
        const outSuffix = (shortCross ? ' ·MX' : '') + (shortZone ? ' ·ZD' : '') + (shortObRoll ? ' ·OBR' : '') + (shortFlip ? ' ·FL' : '');
        if (govEntry) out.label(i, fft[i], (revLong ? 'IN ·R' : 'IN') + inSuffix, { style: 'label_up', color: withTransp(C.lime, 10), textColor: C.black, tooltip: (revLong ? 'Reverse: close short, open long\n' : '') + tip('Governed long entry') });
        if (govExit) out.label(i, fft[i], 'OUT' + (mirrorExit ? ' ·MX' : '') + (obRollExit ? ' ·OBR' : '') + (flipExit ? ' ·FL' : ''), { style: 'label_down', color: withTransp(C.orange, 10) });
        if (govShortEntry) out.label(i, fft[i], (revShort ? 'SI ·R' : 'SI') + outSuffix, { style: 'label_down', color: withTransp(C.fuchsia, 10), tooltip: (revShort ? 'Reverse: close long, open short\n' : '') + tip('Governed short entry') });
        if (govShortExit) out.label(i, fft[i], 'SO' + inSuffix, { style: 'label_up', color: withTransp(C.blue, 10) });
        if (govReLong) out.label(i, fft[i], 'RL' + inSuffix, { style: 'label_up', color: withTransp(C.teal, 10), tooltip: tip('Re-entry long: levels refreshed') });
        if (govReShort) out.label(i, fft[i], 'RS' + outSuffix, { style: 'label_down', color: withTransp(C.purple, 10), tooltip: tip('Re-entry short: levels refreshed') });
        if (tpHit) out.label(i, NA, 'TP', { yloc: 'abovebar', style: 'label_down', color: C.teal, overlay: true });
        if (slHit) out.label(i, NA, 'SL', { yloc: 'belowbar', style: 'label_up', color: C.maroon, overlay: true });
      }
      if (i === n - 1) last = { fft: fft[i], bbl: bbl[i], isGreen, isWhite, isBlue, isRed, isYellow, volOK, strengthLongOK, strengthShortOK, noiseOK, htfBullOK, gateLong, gateShort, cooldownOK };
    }
    bankerCandles(out, bars, fft, bbl, states);
    if (p.showTrendLine) out.plot('Fund Flow Trend Line', fft, { width: 2, colors: fft.map((_, i) => (isYellowA[i] ? C.yellow : isGreenA[i] ? C.green : isWhiteA[i] ? C.white : isRedA[i] ? C.red : C.blue)) });
    if (p.showTpSl && p.useAtrStops) {
      out.plot('Entry Price', entryLine, { color: C.gray, overlay: true });
      out.plot('Take Profit', tpLine, { color: C.teal, overlay: true });
      out.plot('Stop Loss', slLine, { color: C.maroon, overlay: true });
    }
    bankerLevels(out, p.obLevel, p.osLevel, p.weakLevel, p.strongLevel);
    if (p.showBg) out.bgcolor(fft.map((_, i) => (isGreenA[i] ? withTransp(C.green, 92) : isRedA[i] ? withTransp(C.red, 92) : null)));
    out.plot('Governed Position State', posA, { display: { pane: false, priceScale: false, legend: false, dataWindow: true } });
    if (p.showDash && n) {
      const L = last;
      const stateTxt = L.isGreen ? 'Increase (Green)' : L.isWhite ? 'Decrease (White)' : L.isBlue ? 'Weak Rebound (Blue)' : 'Exit (Red)';
      const stateColor = L.isGreen ? C.green : L.isRed ? C.red : L.isYellow ? C.yellow : C.blue;
      const pos = posA[n - 1];
      const close = c[n - 1];
      const dist = !isNa(tpPrice) ? `${fmt(Math.abs(tpPrice - close) / close * 100)}% / ${fmt(Math.abs(slPrice - close) / close * 100)}%` : '-';
      const pnl = pos === 1 && !isNa(entryPrice) ? `${fmt((close - entryPrice) / entryPrice * 100)}%` : pos === -1 && !isNa(entryPrice) ? `${fmt((entryPrice - close) / entryPrice * 100)}%` : '-';
      out.table([
        ['Fund Flow Trend', fmt(L.fft), stateColor],
        ['Bull/Bear Line', fmt(L.bbl)],
        ['Candle State', stateTxt, stateColor],
        ['Governed Position', pos === 1 ? `LONG #${entryCount}` : pos === -1 ? `SHORT #${entryCount}` : 'FLAT', pos === 1 ? C.lime : pos === -1 ? C.fuchsia : C.white],
        ['Entry Price', priceText(entryPrice, bars)],
        ['TP / SL', `${priceText(tpPrice, bars)} / ${priceText(slPrice, bars)}`],
        ['TP/SL Distance', dist],
        ['Open P&L', pnl],
        ['Entry Filters', `${L.volOK ? 'Vol+ ' : 'Vol- '}${L.strengthLongOK ? 'StrL+ ' : 'StrL- '}${L.strengthShortOK ? 'StrS+ ' : 'StrS- '}${L.noiseOK ? 'Rng+ ' : 'Rng- '}${L.htfBullOK ? 'HTF+' : 'HTF-'}`, L.gateLong || L.gateShort ? C.lime : C.orange],
        ['Cooldown | Signals', `${L.cooldownOK ? 'Ready' : 'Wait'} | In ${entryCount} Out ${exitCount} | RL ${reLongCount} RS ${reShortCount}`],
      ]);
    }
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// [blackcat] L3 Whale Sniper — blackcat1402 (MPL-2.0), using blackcat1402/pandas_ta (MPL-2.0)
// V1: trend lines, the two zone backgrounds and raw B/S labels. V2 adds the position state
// machine, cooldown, exits, TP/SL, position background and dashboard.
// ---------------------------------------------------------------------------------------------
/** Original whale-sniper, trend and long-setup-zone series. */
function whaleCore(bars, p) {
  const c = closes(bars), h = highs(bars), lo = lows(bars);
  const k = (len) => {
    const ll = xll(lo, len), hh = xhh(h, len);
    return c.map((v, i) => div(v - ll[i], hh[i] - ll[i]) * 100);
  };
  const ks = k(p.sniperFactor), kt = k(p.trendLen);
  // calculate_whale_sniper_indicator: 4*xsa(k,5,1) - 3*xsa(xsa(k,5,1),3,1)
  const sniper1 = xsa(ks, 5, 1), sniper2 = xsa(xsa(ks, 5, 1), 3, 1);
  const whale = sniper1.map((v, i) => 4 * v - 3 * sniper2[i]);
  const t1 = xsa(kt, 5, 1), t2 = xsa(xsa(kt, 5, 1), 3, 1);
  const trend = t1.map((v, i) => 3 * v - 2 * t2[i]);
  const zl = xll(lo, p.zoneLowLen), zh = xhh(h, p.zoneHighLen);
  const zone = ema(c.map((v, i) => div(v - zl[i], zh[i] - zl[i]) * 4), p.zoneEmaLen).map((v) => v * 25);
  return { whale, trend, trendPrev: trend.map((_, i) => at(trend, i, 1)), zone };
}
const whaleSniperV1 = {
  type: 'tv-blackcat-l3-whale-sniper',
  title: '[blackcat] L3 Whale Sniper', overlay: false,
  credit: '© blackcat1402, MPL-2.0 — https://www.tradingview.com/script/DLSz2MvE-blackcat-L3-Whale-Sniper/ (V1)',
  inputs: [int('sniperFactor', 'Sinper Factor', 5)],
  compute(bars, raw) {
    const p = { ...readInputs(this, raw), trendLen: 27, zoneLowLen: 27, zoneHighLen: 34, zoneEmaLen: 4 };
    const out = new PineOutput(this.type, bars), n = bars.length;
    const { whale, trend, trendPrev, zone } = whaleCore(bars, p);
    const eight = constant(n, 8);
    for (let i = 0; i < n; i++) {
      const longCondition = crossover(whale, eight, i) && trend[i] < 25;
      const shortCondition = crossunder(trend, trendPrev, i) && trend[i] > 50;
      // TradingView's compiled V1 palette: label colours rgba(255,82,82,0.5) and rgba(76,175,80,0.5).
      if (shortCondition) out.label(i, trend[i], 'S', { style: 'label_down', color: withTransp(TV_RED_V1, 50) });
      else if (longCondition) out.label(i, trend[i], 'B', { style: 'label_up', color: withTransp(C.green, 50) });
    }
    // V1 plots only these two lines; the whale-sniper series drives the B signal and yellow background.
    out.plot('Trend', trend, { color: C.yellow, width: 2 });
    out.plot('Trend [1]', trendPrev, { color: C.fuchsia, width: 2 });
    out.bgcolor(zone.map((v) => (v < 10 ? withTransp(C.lime, 50) : null)));
    out.bgcolor(whale.map((v) => (v <= 8 ? withTransp(C.yellow, 30) : null)));
    return out.build();
  },
};
const whaleSniper = {
  type: 'tv-blackcat-l3-whale-sniper-v2',
  title: '[blackcat] L3 Whale Sniper V2', overlay: false,
  credit: '© blackcat1402, MPL-2.0 — https://www.tradingview.com/script/DLSz2MvE-blackcat-L3-Whale-Sniper/',
  inputs: [
    int('sniperFactor', 'Sniper Factor', 5, 1, 5000, { group: 'Signal' }),
    float('sniperLevel', 'Whale Sniper Trigger Level', 8.0, 0, 100, 0.5, { group: 'Signal' }),
    int('trendLen', 'Trend Length', 27, 1, 5000, { group: 'Trend Filter' }),
    float('trendLowLevel', 'Long Trend Filter (<)', 25.0, 0, 100, 0.5, { group: 'Trend Filter' }),
    float('trendHighLevel', 'Short Trend Filter (>)', 50.0, 0, 100, 0.5, { group: 'Trend Filter' }),
    int('zoneLowLen', 'Zone Low Length', 27, 1, 5000, { group: 'Setup Zone' }),
    int('zoneHighLen', 'Zone High Length', 34, 1, 5000, { group: 'Setup Zone' }),
    int('zoneEmaLen', 'Zone EMA Length', 4, 1, 5000, { group: 'Setup Zone' }),
    float('zoneThreshold', 'Long Setup Zone Threshold (<)', 10.0, 0, 100, 0.5, { group: 'Setup Zone' }),
    float('longExitLevel', 'Long Exit Level (Trend crosses above)', 80.0, 0, 100, 0.5, { group: 'Exit' }),
    float('shortExitLevel', 'Short Exit Level (Trend crosses below)', 25.0, 0, 100, 0.5, { group: 'Exit' }),
    bool('useTPSL', 'Enable TP/SL Reference Levels', true, { group: 'Risk (TP/SL)' }),
    int('atrLen', 'ATR Length', 14, 1, 5000, { group: 'Risk (TP/SL)' }),
    float('slMult', 'Stop Loss (xATR)', 2.0, 0.5, 1e6, 0.25, { group: 'Risk (TP/SL)' }),
    float('tpMult', 'Take Profit (xATR)', 3.0, 0.5, 1e6, 0.25, { group: 'Risk (TP/SL)' }),
    bool('useExclusivity', 'Same-bar Entry/Exit Exclusivity', true, { group: 'Signal Governance' }),
    int('cooldownBars', 'Cooldown Bars (0 = off)', 3, 0, 5000, { group: 'Signal Governance' }),
    bool('showLabels', 'Show Signal Labels', true, { group: 'Visual' }),
    bool('showZoneBG', 'Show Zone Backgrounds', true, { group: 'Visual' }),
    bool('showPosBG', 'Show Position Background', true, { group: 'Visual' }),
    bool('showDash', 'Show Dashboard', true, { group: 'Visual' }),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length;
    const c = closes(bars);
    const { whale, trend, trendPrev, zone } = whaleCore(bars, p);
    const atrVal = atr(bars, p.atrLen);
    const sniperL = constant(n, p.sniperLevel), longExitL = constant(n, p.longExitLevel), shortExitL = constant(n, p.shortExitLevel);
    let posState = 0, lastSignalBar = NA, entryPrice = NA, entryDir = 0;
    const posA = [], slA = [], tpA = [], zoneBg = [], sniperBg = [], posBg = [];
    for (let i = 0; i < n; i++) {
      const longEntryCond = crossover(whale, sniperL, i) && trend[i] < p.trendLowLevel;
      const shortEntryCond = crossunder(trend, trendPrev, i) && trend[i] > p.trendHighLevel;
      const longExitCond = crossover(trend, longExitL, i), shortExitCond = crossunder(trend, shortExitL, i);
      const cooldownOK = isNa(lastSignalBar) || i - lastSignalBar > p.cooldownBars;
      const rawLongEntry = longEntryCond && posState <= 0 && cooldownOK;
      const rawShortEntry = shortEntryCond && posState >= 0 && cooldownOK;
      const rawLongExit = longExitCond && posState === 1, rawShortExit = shortExitCond && posState === -1;
      const longExit = p.useExclusivity ? rawLongExit && !rawLongEntry && !rawShortEntry : rawLongExit;
      const shortExit = p.useExclusivity ? rawShortExit && !rawLongEntry && !rawShortEntry : rawShortExit;
      const longEntry = p.useExclusivity ? rawLongEntry && !longExit && !shortExit : rawLongEntry;
      const shortEntry = p.useExclusivity ? rawShortEntry && !longExit && !shortExit : rawShortEntry;
      if (longEntry) { posState = 1; lastSignalBar = i; } else if (shortEntry) { posState = -1; lastSignalBar = i; } else if (longExit || shortExit) { posState = 0; lastSignalBar = i; }
      if (longEntry) { entryPrice = c[i]; entryDir = 1; }
      if (shortEntry) { entryPrice = c[i]; entryDir = -1; }
      if (longExit || shortExit) { entryPrice = NA; entryDir = 0; }
      posA[i] = posState;
      slA[i] = p.useTPSL && !isNa(entryPrice) ? entryPrice - entryDir * p.slMult * atrVal[i] : NA;
      tpA[i] = p.useTPSL && !isNa(entryPrice) ? entryPrice + entryDir * p.tpMult * atrVal[i] : NA;
      zoneBg[i] = p.showZoneBG && zone[i] < p.zoneThreshold ? withTransp(C.lime, 50) : null;
      sniperBg[i] = p.showZoneBG && whale[i] <= p.sniperLevel ? withTransp(C.yellow, 30) : null;
      posBg[i] = p.showPosBG && posState === 1 ? withTransp(C.green, 95) : p.showPosBG && posState === -1 ? withTransp(C.red, 95) : null;
      if (p.showLabels) {
        if (shortEntry) out.label(i, trend[i], 'S', { style: 'label_down', color: withTransp(C.red, 30) });
        else if (longEntry) out.label(i, trend[i], 'B', { style: 'label_up', color: withTransp(C.green, 30) });
        if (longExit) out.label(i, trend[i], 'XL', { style: 'xcross', color: withTransp(C.orange, 20), size: 'tiny' });
        else if (shortExit) out.label(i, trend[i], 'XS', { style: 'xcross', color: withTransp(C.orange, 20), size: 'tiny' });
      }
    }
    out.plot('Trend', trend, { color: C.yellow, width: 2 });
    out.plot('Trend [1]', trendPrev, { color: C.fuchsia, width: 2 });
    out.plot('Whale Sniper', whale, { color: C.aqua, width: 1 });
    out.hline('Sniper Trigger Level', p.sniperLevel, { color: withTransp(C.gray, 50), lineStyle: 'dotted' });
    const dataOnly = { pane: false, priceScale: false, legend: false, dataWindow: true };
    out.plot('Position State', posA, { display: dataOnly });
    out.plot('Stop Loss Reference', slA, { color: C.red, display: dataOnly });
    out.plot('Take Profit Reference', tpA, { color: C.teal, display: dataOnly });
    out.bgcolor(zoneBg); out.bgcolor(sniperBg); out.bgcolor(posBg);
    if (p.showDash && n) {
      const i = n - 1, pos = posA[i];
      const cooldownLeft = isNa(lastSignalBar) || p.cooldownBars === 0 ? 0 : Math.max(0, p.cooldownBars - (i - lastSignalBar));
      out.table([
        ['Position', pos === 1 ? 'LONG' : pos === -1 ? 'SHORT' : 'FLAT', pos === 1 ? C.lime : pos === -1 ? C.red : C.gray],
        ['Whale Sniper', fmt(whale[i]), C.aqua],
        ['Trend', fmt(trend[i]), C.yellow],
        ['Cooldown Left', String(cooldownLeft), C.gray],
        ['Entry', priceText(entryPrice, bars)],
        ['Stop Loss', priceText(slA[i], bars), C.red],
        ['Take Profit', priceText(tpA[i], bars), C.teal],
      ]);
    }
    return out.build();
  },
};

// ---------------------------------------------------------------------------------------------
// MCDX — the public open-source MCDX formula (Retailer / Hot Money / Banker RSIs).
// TradingView's "MCDX SmartMoney" by kgiap123 is closed source; this follows the published MCDX
// method it builds on, plus a Banker moving average.
// ---------------------------------------------------------------------------------------------
const mcdx = {
  type: 'tv-mcdx-smart-money',
  title: 'MCDX SmartMoney', shortTitle: 'SmartMCDX', overlay: false,
  credit: 'Public MCDX formula (Mango2Juice), checked against TradingView\'s closed-source "MCDX SmartMoney" (kgiap123): same values, Banker MA = EMA 10.',
  // Input titles as on TradingView (it labels the hot-money parameters "RETAILER").
  inputs: [
    float('RSIBaseBanker', 'BANKER BASE', 50, 0, 100, 1),
    int('RSIPeriodBanker', 'BANKER N-BAR', 50),
    float('SensitivityBanker', 'BANKER RELATIVE STRENGTH', 1.5, 0, 100, 0.1),
    float('RSIBaseHotMoney', 'RETAILER BASE', 30, 0, 100, 1),
    int('RSIPeriodHotMoney', 'RETAILER N-BAR', 40),
    float('SensitivityHotMoney', 'RETAILER RELATIVE STRENGTH', 0.7, 0, 100, 0.1),
    bool('showBankerMa', 'Show Banker MA', true),
    int('bankerMaLen', 'Banker MA Length', 10),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars), n = bars.length, c = closes(bars);
    const fn = (sens, period, base) => rsi(c, period).map((r) => { if (isNa(r)) return NA; const v = sens * (r - base); return v > 20 ? 20 : v < 0 ? 0 : v; });
    const banker = fn(p.SensitivityBanker, p.RSIPeriodBanker, p.RSIBaseBanker);
    const hot = fn(p.SensitivityHotMoney, p.RSIPeriodHotMoney, p.RSIBaseHotMoney);
    // Colours, widths and the three solid purple levels as TradingView's study defaults.
    out.plot('Retailer', constant(n, 20), { kind: 'columns', color: '#119806' });
    out.plot('Hot Money', hot, { kind: 'columns', color: '#FDFF06' });
    out.plot('Banker', banker, { kind: 'columns', color: '#EF5350' });
    if (p.showBankerMa) out.plot('Banker MA', ema(banker, p.bankerMaLen), { color: '#2196F3', width: 2 });
    for (const lv of [15, 10, 5]) out.hline(`Level ${lv}`, lv, { color: '#9C27B0', lineStyle: 'solid' });
    return out.build();
  },
};

export const COMMUNITY_INDICATORS = [emaRibbon, gmmaFill, ema4, obvEverget, sqzmom, bankerFundFlowV1, bankerFundFlow, whaleSniperV1, whaleSniper, mcdx];
