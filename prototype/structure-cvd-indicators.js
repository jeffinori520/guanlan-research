// Two indicators without a portable TradingView source:
//  • 道氏结构 Dow Structure — Guanlan's own swing-structure indicator (the TradingView
//    "道氏走勢結構【老貓】" script is closed source, so this is an independent design).
//  • CVD — cumulative volume delta from lower-timeframe candles, computed the way TradingView's
//    ta.requestVolumeDelta() does (the closed-source "CVD Improved By innerRacers" uses it).
// Pure module: no Vela import, so it runs under node:test.

import { NA, isNa, sma, ema, PINE_COLOR as C, withTransp } from './pine-ta.js';
import { PineOutput, readInputs, stepOf } from './community-indicators.js';

const int = (key, title, defval, min = 1, max = 5000, extra = {}) => ({ key, title, type: 'int', defval, min, max, step: 1, ...extra });
const bool = (key, title, defval, extra = {}) => ({ key, title, type: 'bool', defval, ...extra });
const choice = (key, title, defval, options, extra = {}) => ({ key, title, type: 'string', defval, options, ...extra });
const color = (key, title, defval, extra = {}) => ({ key, title, type: 'color', defval, ...extra });

// ---------------------------------------------------------------------------------------------
// Dow structure
// ---------------------------------------------------------------------------------------------
/**
 * Confirmed swing points. A swing high at bar p needs `left` bars before and `right` bars after
 * with lower highs (ties on the right are allowed, so a flat top still confirms once). It is
 * only known at bar p + right, which is when the indicator acts on it: nothing repaints.
 */
export function swingPoints(bars, left, right) {
  const out = [];
  for (let p = left; p + right < bars.length; p++) {
    let hi = true, lo = true;
    for (let k = p - left; k <= p + right && (hi || lo); k++) {
      if (k === p) continue;
      if (k < p ? bars[k].high >= bars[p].high : bars[k].high > bars[p].high) hi = false;
      if (k < p ? bars[k].low <= bars[p].low : bars[k].low < bars[p].low) lo = false;
    }
    if (hi) out.push({ kind: 'high', index: p, price: bars[p].high, confirmed: p + right });
    if (lo) out.push({ kind: 'low', index: p, price: bars[p].low, confirmed: p + right });
  }
  return out.sort((a, b) => a.confirmed - b.confirmed || a.index - b.index);
}

/**
 * Dow structure state machine. Swings are labelled HH/LH against the previous swing high and
 * HL/LL against the previous swing low. A close (or wick) through the latest unbroken swing high
 * is a break of structure upward: "BOS" when the trend was already up, "CHoCH" when it flips the
 * trend from down to up (mirrored for lows). Each swing level breaks at most once.
 */
export function dowStructure(bars, { left = 5, right = 5, breakBy = 'close' } = {}) {
  const swings = swingPoints(bars, left, right);
  const labelled = [], breaks = [], trend = new Array(bars.length).fill(0);
  let lastHigh = null, lastLow = null, state = 0, s = 0;
  let activeHigh = null, activeLow = null;
  for (let i = 0; i < bars.length; i++) {
    while (s < swings.length && swings[s].confirmed === i) {
      const sw = swings[s++];
      if (sw.kind === 'high') {
        sw.label = lastHigh ? (sw.price > lastHigh.price ? 'HH' : 'LH') : 'H';
        lastHigh = sw; activeHigh = sw;
      } else {
        sw.label = lastLow ? (sw.price < lastLow.price ? 'LL' : 'HL') : 'L';
        lastLow = sw; activeLow = sw;
      }
      labelled.push(sw);
    }
    const b = bars[i];
    const upPrice = breakBy === 'wick' ? b.high : b.close, downPrice = breakBy === 'wick' ? b.low : b.close;
    if (activeHigh && i > activeHigh.index && upPrice > activeHigh.price) {
      breaks.push({ dir: 1, kind: state === 1 ? 'BOS' : 'CHoCH', from: activeHigh.index, to: i, price: activeHigh.price });
      state = 1; activeHigh = null;
    }
    if (activeLow && i > activeLow.index && downPrice < activeLow.price) {
      breaks.push({ dir: -1, kind: state === -1 ? 'BOS' : 'CHoCH', from: activeLow.index, to: i, price: activeLow.price });
      state = -1; activeLow = null;
    }
    trend[i] = state;
  }
  return { swings: labelled, breaks, trend };
}

export const DOW_STRUCTURE = {
  type: 'guanlan-dow-structure',
  title: '道氏结构 Dow Structure', shortTitle: '道氏结构', overlay: true,
  credit: 'Guanlan original (independent of the closed-source 道氏走勢結構【老貓】)',
  inputs: [
    int('left', '摆动点左侧K线 Swing left bars', 5, 1, 50),
    int('right', '摆动点右侧K线 Swing right bars', 5, 1, 50),
    choice('breakBy', '突破判定 Break by', 'close', ['close', 'wick']),
    bool('showZigzag', '显示结构折线 Show zigzag', true),
    bool('showSwingLabels', '显示 HH/HL/LH/LL', true),
    bool('showBreaks', '显示 BOS / CHoCH', true),
    bool('showBackground', '趋势背景 Trend background', false),
    bool('showDash', '显示趋势状态 Show status', true),
    color('upColor', '上升颜色 Up colour', '#089981'),
    color('downColor', '下降颜色 Down colour', '#F23645'),
  ],
  compute(bars, raw) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars);
    if (!bars.length) return out.build();
    const { swings, breaks, trend } = dowStructure(bars, p);
    const t = (i) => bars[Math.min(i, bars.length - 1)].time;
    if (p.showZigzag) {
      for (let k = 1; k < swings.length; k++) {
        const a = swings[k - 1], b = swings[k];
        if (a.kind === b.kind) continue; // zigzag alternates high ↔ low
        out.lines.push({ id: out.id('zig', k), paneId: '', xloc: 'bar_time', x1: t(a.index), y1: a.price, x2: t(b.index), y2: b.price, extend: 'none', color: withTransp(C.gray, 20), invisible: false, width: 1, style: 'solid', arrowLeft: false, arrowRight: false });
      }
    }
    if (p.showSwingLabels) {
      for (const sw of swings) {
        const up = sw.label === 'HH' || sw.label === 'HL';
        out.label(sw.index, sw.price, sw.label, {
          style: sw.kind === 'high' ? 'label_down' : 'label_up', color: undefined, size: 'tiny',
          textColor: sw.label.length === 1 ? C.gray : up ? p.upColor : p.downColor,
          tooltip: `${sw.label} · ${sw.kind === 'high' ? '摆动高点' : '摆动低点'} ${sw.price}`,
        });
        out.labels.at(-1).noFill = true;
      }
    }
    if (p.showBreaks) {
      for (const br of breaks) {
        const col = br.dir > 0 ? p.upColor : p.downColor;
        out.lines.push({ id: out.id('brk', br.to), paneId: '', xloc: 'bar_time', x1: t(br.from), y1: br.price, x2: t(br.to), y2: br.price, extend: 'none', color: col, invisible: false, width: 1, style: br.kind === 'CHoCH' ? 'dashed' : 'solid', arrowLeft: false, arrowRight: false });
        const mid = Math.round((br.from + br.to) / 2);
        out.label(mid, br.price, br.kind, { style: br.dir > 0 ? 'label_down' : 'label_up', size: 'tiny', textColor: col, tooltip: `${br.kind === 'CHoCH' ? '趋势转变 CHoCH' : '结构延续 BOS'} · ${br.dir > 0 ? '向上突破' : '向下跌破'} ${br.price}` });
        out.labels.at(-1).noFill = true;
      }
    }
    if (p.showBackground) out.bgcolor(trend.map((s) => (s > 0 ? withTransp(p.upColor, 92) : s < 0 ? withTransp(p.downColor, 92) : null)));
    if (p.showDash) {
      const s = trend.at(-1), lastHigh = swings.filter((x) => x.kind === 'high').at(-1), lastLow = swings.filter((x) => x.kind === 'low').at(-1);
      out.table([
        ['道氏趋势', s > 0 ? '上升 (HH/HL)' : s < 0 ? '下降 (LH/LL)' : '未确认', s > 0 ? p.upColor : s < 0 ? p.downColor : C.gray],
        ['最近高点', lastHigh ? `${lastHigh.label} ${lastHigh.price}` : '-'],
        ['最近低点', lastLow ? `${lastLow.label} ${lastLow.price}` : '-'],
      ]);
    }
    return out.build(1000);
  },
};

// ---------------------------------------------------------------------------------------------
// CVD from lower-timeframe candles
// ---------------------------------------------------------------------------------------------
/** TradingView's default intrabar timeframe for volume delta (Vela/TradingView interval strings). */
export function lowerTimeframeFor(chartTf) {
  const tf = String(chartTf || '');
  if (/^\d+S$/i.test(tf)) return '1S';
  if (/^\d+$/.test(tf)) return '1';
  if (/^\d*D$/i.test(tf)) return '5';
  return '60';
}
const ANCHORS = ['Session (1D)', '1W', '1M', 'None'];
/** The anchor period's own candles mark where it starts (timeframe.change in Pine). */
export const ANCHOR_TIMEFRAME = Object.freeze({ 'Session (1D)': 'D', '1W': 'W', '1M': 'M' });
// Fallback when the anchor candles are unavailable: UTC calendar periods.
function calendarKey(timeMs, anchor) {
  const d = new Date(timeMs), day = Math.floor(timeMs / 86400000);
  if (anchor === '1M') return d.getUTCFullYear() * 12 + d.getUTCMonth();
  if (anchor === '1W') return Math.floor((day + 3) / 7); // weeks start Monday
  return day;
}

/**
 * Per chart bar [open, high, low, close] of the cumulative delta, like
 * ta.requestVolumeDelta(lowerTf, anchor). Each intrabar is buying volume when close > open,
 * selling when close < open, and on a doji follows close vs the previous intrabar close, else
 * keeps the previous direction. The running total resets when a new anchor candle starts.
 * Bars without intrabar coverage are `na`.
 */
export function volumeDeltaCandles(bars, intrabars, { anchor = 'Session (1D)', anchorBars = null } = {}) {
  const n = bars.length;
  const rows = new Array(n).fill(null);
  if (!n || !intrabars.length) return rows;
  const step = stepOf(bars);
  const firstCovered = intrabars[0].time;
  let j = 0, isBuy = true, prevClose = NA, last = 0, prevKey = null, a = -1;
  const anchorKey = (t) => {
    if (anchor === 'None') return 0;
    if (!anchorBars?.length) return calendarKey(t, anchor);
    while (a + 1 < anchorBars.length && anchorBars[a + 1].time <= t) a++;
    return a;
  };
  for (let i = 0; i < n; i++) {
    const start = bars[i].time, end = i + 1 < n ? bars[i + 1].time : start + step;
    const key = anchorKey(start);
    const open = prevKey === null || key !== prevKey ? 0 : last;
    prevKey = key;
    let cum = open, hi = open, lo = open, any = false;
    while (j < intrabars.length && intrabars[j].time < start) { prevClose = intrabars[j].close; j++; }
    while (j < intrabars.length && intrabars[j].time < end) {
      const b = intrabars[j++];
      if (b.close > b.open) isBuy = true;
      else if (b.close < b.open) isBuy = false;
      else if (!isNa(prevClose) && b.close > prevClose) isBuy = true;
      else if (!isNa(prevClose) && b.close < prevClose) isBuy = false;
      prevClose = b.close;
      const v = Number.isFinite(b.volume) ? b.volume : 0;
      cum += isBuy ? v : -v;
      hi = Math.max(hi, cum); lo = Math.min(lo, cum);
      any = true;
    }
    last = cum;
    if (start >= firstCovered && any) rows[i] = { open, high: hi, low: lo, close: cum };
  }
  return rows;
}

export const CVD = {
  type: 'guanlan-cvd',
  title: 'CVD (Cumulative Volume Delta, intrabar)', shortTitle: 'CVD', overlay: false,
  credit: 'Method of TradingView ta.requestVolumeDelta(); stands in for the closed-source "CVD Improved By innerRacers"',
  inputs: [
    choice('ltf', 'Lower timeframe', 'Auto', ['Auto', '1', '3', '5', '15', '30', '60']),
    choice('anchor', 'Anchor period (reset)', 'Session (1D)', ANCHORS),
    choice('display', 'Display', 'Candles', ['Candles', 'Line', 'Histogram']),
    int('maxIntrabars', 'Max intrabars to load', 10000, 1000, 50000),
    bool('ma1', 'MA 1', true), choice('ma1Type', 'MA 1 type', 'EMA', ['EMA', 'SMA']), int('ma1Len', 'MA 1 length', 20),
    bool('ma2', 'MA 2', false), choice('ma2Type', 'MA 2 type', 'EMA', ['EMA', 'SMA']), int('ma2Len', 'MA 2 length', 50),
  ],
  requests(p, ctx) {
    const ltf = p.ltf === 'Auto' ? lowerTimeframeFor(ctx?.timeframe) : p.ltf;
    const list = [{ key: 'intrabars', timeframe: ltf, depth: 'intrabar', max: p.maxIntrabars }];
    if (ANCHOR_TIMEFRAME[p.anchor]) list.push({ key: 'anchorBars', timeframe: ANCHOR_TIMEFRAME[p.anchor], depth: 'chart' });
    return list;
  },
  compute(bars, raw, extra = {}) {
    const p = readInputs(this, raw), out = new PineOutput(this.type, bars);
    const rows = volumeDeltaCandles(bars, extra.intrabars || [], { anchor: p.anchor, anchorBars: extra.anchorBars });
    const closeV = rows.map((r) => (r ? r.close : NA));
    if (p.display === 'Candles') {
      out.plotcandle('CVD', rows, rows.map((r) => (r ? (r.close >= r.open ? C.teal : C.red) : null)));
    } else if (p.display === 'Histogram') {
      out.plot('CVD', closeV, { kind: 'columns', colors: closeV.map((v) => (isNa(v) ? null : v >= 0 ? withTransp(C.teal, 30) : withTransp(C.red, 30))) });
    } else {
      out.plot('CVD', closeV, { color: C.teal, width: 2 });
    }
    for (const k of [1, 2]) {
      if (!p[`ma${k}`]) continue;
      out.plot(`MA ${k}`, (p[`ma${k}Type`] === 'SMA' ? sma : ema)(closeV, p[`ma${k}Len`]), { color: k === 1 ? C.orange : C.aqua });
    }
    out.hline('Zero', 0, { color: withTransp(C.gray, 50), lineStyle: 'dotted' });
    const covered = rows.findIndex(Boolean);
    if (extra.note || covered < 0) out.table([['CVD', extra.note || '没有可用的分钟数据 No intrabar data', C.orange]], { position: 'top_left' });
    return out.build();
  },
};
