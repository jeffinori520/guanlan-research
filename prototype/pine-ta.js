// Pine Script series semantics for ported TradingView indicators.
// Every series is a plain array indexed by bar (0 = oldest). `NaN` plays the role of Pine `na`:
// it propagates through arithmetic, compares false, and `nz()` turns it into 0. Each helper
// reproduces the TradingView built-in it is named after, including how it warms up on the
// first bars, so ported scripts print the same numbers as on TradingView.

export const NA = Number.NaN;
export const isNa = (v) => v == null || Number.isNaN(v);
export const nz = (v, replacement = 0) => (isNa(v) ? replacement : v);
/** `x[k]` of a series at bar `i` (Pine history reference); before the first bar it is `na`. */
export const at = (series, i, k = 0) => (i - k >= 0 && i - k < series.length ? series[i - k] : NA);
/** Pine division: dividing by zero gives `na`, not Infinity. */
export const div = (a, b) => (isNa(a) || isNa(b) || b === 0 ? NA : a / b);

export const opens = (bars) => bars.map((b) => b.open);
export const highs = (bars) => bars.map((b) => b.high);
export const lows = (bars) => bars.map((b) => b.low);
export const closes = (bars) => bars.map((b) => b.close);
export const volumes = (bars) => bars.map((b) => (b.volume != null && Number.isFinite(b.volume) ? b.volume : NA));

/** ta.sma: mean of the last `len` values; `na` until a full window without `na` exists. */
export function sma(src, len) {
  len = Math.max(1, Math.trunc(len));
  const out = new Array(src.length).fill(NA);
  let sum = 0, bad = 0;
  for (let i = 0; i < src.length; i++) {
    const v = src[i];
    if (isNa(v)) bad++; else sum += v;
    if (i >= len) { const o = src[i - len]; if (isNa(o)) bad--; else sum -= o; }
    if (i >= len - 1 && bad === 0) out[i] = sum / len;
  }
  return out;
}

// Pine's documented recursive form, shared by ta.ema and ta.rma:
//   out := na(out[1]) ? ta.sma(src, len) : alpha * src + (1 - alpha) * nz(out[1])
function smoothed(src, len, alpha) {
  const seed = sma(src, len);
  const out = new Array(src.length).fill(NA);
  for (let i = 0; i < src.length; i++) {
    const prev = at(out, i, 1);
    out[i] = isNa(prev) ? seed[i] : alpha * src[i] + (1 - alpha) * prev;
  }
  return out;
}
/** ta.ema */
export const ema = (src, len) => smoothed(src, Math.max(1, Math.trunc(len)), 2 / (Math.max(1, Math.trunc(len)) + 1));
/** ta.rma (Wilder smoothing) */
export const rma = (src, len) => smoothed(src, Math.max(1, Math.trunc(len)), 1 / Math.max(1, Math.trunc(len)));

/** ta.tr(true): the first bar (no previous close) uses high - low. */
export function trueRange(bars) {
  return bars.map((b, i) => {
    const prevClose = i > 0 ? bars[i - 1].close : NA;
    if (isNa(prevClose)) return b.high - b.low;
    return Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));
  });
}
/** ta.tr (the bare variable): `na` on the first bar. */
export const trueRangeNa = (bars) => trueRange(bars).map((v, i) => (i === 0 ? NA : v));
/** ta.atr = ta.rma(ta.tr(true), len) */
export const atr = (bars, len) => rma(trueRange(bars), len);

function rolling(src, len, pick) {
  len = Math.max(1, Math.trunc(len));
  const out = new Array(src.length).fill(NA);
  for (let i = len - 1; i < src.length; i++) {
    let best = NA;
    for (let k = 0; k < len; k++) {
      const v = src[i - k];
      if (!isNa(v) && (isNa(best) || pick(v, best))) best = v;
    }
    out[i] = best;
  }
  return out;
}
/** ta.highest: `na` until `len` bars exist. */
export const highest = (src, len) => rolling(src, len, (a, b) => a > b);
/** ta.lowest: `na` until `len` bars exist. */
export const lowest = (src, len) => rolling(src, len, (a, b) => a < b);

/** ta.stdev (biased / population, the Pine default). */
export function stdev(src, len) {
  len = Math.max(1, Math.trunc(len));
  const mean = sma(src, len);
  return src.map((_, i) => {
    if (isNa(mean[i])) return NA;
    let s = 0;
    for (let k = 0; k < len; k++) { const d = src[i - k] - mean[i]; s += d * d; }
    return Math.sqrt(s / len);
  });
}

/** ta.linreg(src, len, offset): least-squares line over the window, read `offset` bars back. */
export function linreg(src, len, offset = 0) {
  len = Math.max(1, Math.trunc(len));
  const out = new Array(src.length).fill(NA);
  for (let i = len - 1; i < src.length; i++) {
    let sx = 0, sy = 0, sxx = 0, sxy = 0, bad = false;
    for (let k = 0; k < len; k++) {
      const y = src[i - len + 1 + k];
      if (isNa(y)) { bad = true; break; }
      sx += k; sy += y; sxx += k * k; sxy += k * y;
    }
    if (bad) continue;
    const den = len * sxx - sx * sx;
    const slope = den === 0 ? 0 : (len * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / len;
    out[i] = intercept + slope * (len - 1 - offset);
  }
  return out;
}

/** ta.rsi (Wilder): 100 - 100 / (1 + rma(up) / rma(down)). */
export function rsi(src, len) {
  const up = src.map((v, i) => (i === 0 ? NA : Math.max(v - src[i - 1], 0)));
  const down = src.map((v, i) => (i === 0 ? NA : Math.max(src[i - 1] - v, 0)));
  const u = rma(up, len), d = rma(down, len);
  return u.map((uv, i) => {
    const dv = d[i];
    if (isNa(uv) || isNa(dv)) return NA;
    return dv === 0 ? 100 : uv === 0 ? 0 : 100 - 100 / (1 + uv / dv);
  });
}

/** ta.obv = ta.cum(math.sign(ta.change(close)) * volume); `na` terms add nothing. */
export function obv(bars) {
  let sum = 0;
  return bars.map((b, i) => {
    if (i > 0) {
      const term = Math.sign(b.close - bars[i - 1].close) * b.volume;
      if (!isNa(term)) sum += term;
    }
    return sum;
  });
}

/** ta.crossover(a, b) at bar i: a > b now and a <= b on the previous bar. */
export const crossover = (a, b, i) => i > 0 && a[i] > b[i] && at(a, i, 1) <= at(b, i, 1);
/** ta.crossunder(a, b) at bar i: a < b now and a >= b on the previous bar. */
export const crossunder = (a, b, i) => i > 0 && a[i] < b[i] && at(a, i, 1) >= at(b, i, 1);
/** A constant series, for crossing a level. */
export const constant = (length, value) => new Array(length).fill(value);

// ---- blackcat1402/pandas_ta (MPL-2.0) helpers used by the [blackcat] scripts ----

/** pta.xsa / calculate_weighted_simple_average: TDX "SMA" with weight, Pine recursion kept verbatim. */
export function xsa(src, len, wei) {
  const n = Math.trunc(len);
  const out = new Array(src.length).fill(NA);
  let sumPrev = NA;
  for (let i = 0; i < src.length; i++) {
    const old = at(src, i, n);
    const sum = nz(sumPrev) - nz(old) + src[i];
    const ma = isNa(old) ? NA : sum / len;
    const prev = at(out, i, 1);
    out[i] = isNa(prev) ? ma : (src[i] * wei + prev * (len - wei)) / len;
    sumPrev = sum;
  }
  return out;
}
// pta.xll / pta.xhh: the loop keeps partial windows on the first bars (unlike ta.lowest).
function dynamicExtreme(values, length, better) {
  const out = new Array(values.length).fill(NA);
  for (let i = 0; i < values.length; i++) {
    let v = NA;
    for (let k = 0; k < length; k++) {
      const x = at(values, i, k);
      if (isNa(v) || (!isNa(x) && better(x, v))) v = x;
    }
    out[i] = v;
  }
  return out;
}
export const xll = (values, length) => dynamicExtreme(values, Math.trunc(length), (a, b) => a < b);
export const xhh = (values, length) => dynamicExtreme(values, Math.trunc(length), (a, b) => a > b);

// ---- Pine named colours (current TradingView palette) ----
export const PINE_COLOR = Object.freeze({
  aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86',
  green: '#4CAF50', lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000',
  orange: '#FF9800', purple: '#9C27B0', red: '#F23645', silver: '#B2B5BE', teal: '#089981',
  white: '#FFFFFF', yellow: '#FFEB3B',
});
/** color.new(c, transp): transparency 0–100 → an rgba() string. */
export function withTransp(hex, transp = 0) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const a = Math.max(0, Math.min(100, transp));
  if (a === 0) return `#${m[1].toUpperCase()}`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${+(1 - a / 100).toFixed(3)})`;
}
