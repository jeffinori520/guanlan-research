// Registers the ported TradingView community indicators (plus the Dow structure and CVD
// indicators) as Vela native indicators, so they appear in the chart's indicator picker,
// save with the layout, and update live. Computation lives in the pure modules.
import { registerNativeIndicator } from '@luxalgo/vela';
import { COMMUNITY_INDICATORS, readInputs } from './community-indicators.js';
import { DOW_STRUCTURE, CVD } from './structure-cvd-indicators.js';
import { installTradingViewReset } from './tv-chart-reset.js';

export const PORTED_INDICATORS = [...COMMUNITY_INDICATORS, DOW_STRUCTURE, CVD];
const PAGE = 1000, MAX_PAGES = 50;

/** Milliseconds of a Vela/TradingView interval string ('1', '60', '1S', 'D', '3D', 'W', 'M'). */
export function intervalMs(tf) {
  const m = /^(\d*)([SDWM]?)$/i.exec(String(tf || '').trim());
  if (!m) return 60000;
  const n = Number(m[1] || 1), unit = m[2].toUpperCase();
  return n * (unit === 'S' ? 1000 : unit === 'D' ? 86400000 : unit === 'W' ? 604800000 : unit === 'M' ? 2592000000 : 60000);
}
function mergeBar(list, bar) {
  const last = list[list.length - 1];
  if (last && last.time === bar.time) list[list.length - 1] = bar;
  else if (!last || bar.time > last.time) list.push(bar);
}

class PortedIndicator {
  constructor(spec) {
    this.spec = spec; this.ctx = null; this.inputs = {}; this.suspended = false;
    this.extra = {}; this.loaded = new Map(); this.subs = new Map(); this.seq = 0;
  }
  start(ctx, inputs) { this.ctx = ctx; this.inputs = inputs || {}; this.suspended = false; this.refresh(); }
  onBars() { if (this.ctx && !this.suspended) this.refresh(); }
  onViewport() {}
  setInputs(inputs) { this.inputs = inputs || {}; if (this.ctx && !this.suspended) this.refresh(); }
  suspend() { this.suspended = true; this.seq++; this.clearSubs(); }
  resume() { this.suspended = false; this.loaded.clear(); if (this.ctx) this.refresh(); }
  stop() { this.suspended = true; this.seq++; this.clearSubs(); this.loaded.clear(); this.extra = {}; this.ctx = null; }
  clearSubs() { for (const off of this.subs.values()) off?.(); this.subs.clear(); }
  emit() {
    if (!this.ctx) return;
    try { this.ctx.emit(this.spec.compute(this.ctx.bars(), this.inputs, this.extra)); }
    catch (err) { console.error(`[${this.spec.type}]`, err); }
  }
  refresh() {
    this.emit();
    const p = readInputs(this.spec, this.inputs);
    const wanted = this.spec.requests?.(p, this.ctx) || [];
    const wantedKeys = new Set(wanted.map((r) => r.key));
    for (const key of Object.keys(this.extra)) if (!wantedKeys.has(key) && key !== 'note') delete this.extra[key];
    for (const [id, off] of [...this.subs]) if (!wanted.some((r) => `${r.key}:${r.timeframe}` === id)) { off?.(); this.subs.delete(id); }
    for (const req of wanted) void this.ensure(req);
  }
  /** Load (and keep live) the extra bars one request needs; re-emit when they arrive. */
  async ensure(req) {
    const ctx = this.ctx;
    if (!ctx?.fetchSeries) { this.extra.note = '此数据源不支持跨周期数据'; return; }
    const bars = ctx.bars();
    if (!bars.length) return;
    const id = `${req.key}:${req.timeframe}`;
    const tfMs = intervalMs(req.timeframe);
    const target = req.depth === 'chart' ? bars[0].time - tfMs * 2 : bars[0].time;
    const have = this.loaded.get(id);
    // Done when it reaches back far enough, the source has nothing older, or the cap is reached.
    if (have && !have.pending && (!req.max || have.max === req.max) && (have.covers <= target || have.exhausted || have.capped)) return;
    if (have?.pending) return;
    const seq = this.seq;
    this.loaded.set(id, { ...(have || {}), pending: true });
    ctx.setStatus('loading');
    const collected = new Map();
    let cursor = bars[bars.length - 1].time + intervalMs(ctx.timeframe), exhausted = false;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const got = await ctx.fetchSeries(ctx.symbol, req.timeframe, { from: target, to: cursor, limit: PAGE });
        if (seq !== this.seq || !this.ctx) return;
        const fresh = (got || []).filter((b) => b.time < cursor && !collected.has(b.time));
        for (const b of fresh) collected.set(b.time, { ...b });
        const oldest = fresh.length ? Math.min(...fresh.map((b) => b.time)) : cursor;
        if (!fresh.length || oldest >= cursor) { exhausted = true; break; }
        cursor = oldest;
        if (cursor <= target || (req.max && collected.size >= req.max)) break;
      }
    } catch { exhausted = true; }
    if (seq !== this.seq || !this.ctx) return;
    let list = [...collected.values()].sort((a, b) => a.time - b.time);
    if (req.max && list.length > req.max) list = list.slice(-req.max);
    this.extra[req.key] = list;
    if (req.key === 'intrabars') this.extra.note = list.length ? '' : '没有可用的分钟数据 No intrabar data';
    this.loaded.set(id, { covers: list[0]?.time ?? Infinity, exhausted, capped: !!req.max && list.length >= req.max, max: req.max, pending: false });
    if (!this.subs.has(id) && ctx.live && ctx.subscribeSeries) {
      this.subs.set(id, ctx.subscribeSeries(ctx.symbol, req.timeframe, (bar) => {
        if (!this.ctx || this.suspended) return;
        mergeBar(this.extra[req.key] ||= [], { ...bar });
        this.emit();
      }));
    }
    ctx.setStatus(ctx.live ? 'live' : 'idle');
    this.emit();
  }
}

export function registerCommunityIndicators() {
  for (const spec of PORTED_INDICATORS) {
    registerNativeIndicator({
      type: spec.type,
      title: spec.title,
      ...(spec.shortTitle ? { shortTitle: spec.shortTitle } : {}),
      paneHint: spec.overlay ? 'price' : 'new',
      overlay: spec.overlay,
      multiInstance: true,
      // Like Pine scripts, compute once over the complete history so nothing repaints.
      waitsForHistory: true,
      inputsSchema: () => spec.inputs,
      defaultInputs: () => Object.fromEntries(spec.inputs.map((i) => [i.key, i.defval])),
      create: () => new PortedIndicator(spec),
    });
  }
  // Personal TradingView behaviour rides on this (already personal) registration hook.
  installTradingViewReset();
}
