import test from 'node:test';
import assert from 'node:assert/strict';
import { installTradingViewReset, TV_RESET } from '../prototype/tv-chart-reset.js';

function fakeVela() {
  class NativeRenderer {
    constructor(barCount = 500, width = 800) {
      this.calls = []; this.targetBarSpacing = 20;
      this.coords = { barCount, width, spacingScale: 1, vp: { barSpacing: 20, rightOffset: -40 }, setViewport(v) { this.vp = v; } };
      this.scheduler = { invalidate: (k) => this.calls.push(['invalidate', k]) };
      this.manualScale = { from: 1, to: 2 };
    }
    fitContent() { this.calls.push(['fit']); this.manualScale = null; this.coords.setViewport({ barSpacing: 800 / 210, rightOffset: 10 }); }
    clampViewport(barSpacing, rightOffset) { return { barSpacing: Math.max(0.5, barSpacing), rightOffset: Math.min(rightOffset, 50) }; }
    emitViewportChange() { this.calls.push(['emit']); }
    resetView() { this.fitContent(); this.scheduler.invalidate(4); this.emitViewportChange(); }
  }
  class ChartCell {
    constructor(renderer) { this.autoScale = false; this.preset = null; this.inner = { renderer: { renderer, set: (k, v) => { if (k === 'autoScale') this.autoScale = v; } }, setVisibleRangePreset: (p) => { this.preset = p; } }; }
    resetView() { this.inner?.renderer.set('autoScale', true); this.inner?.setVisibleRangePreset('ALL'); }
  }
  return { NativeRenderer, ChartCell };
}

test('reset matches TradingView: 6 px per bar, 10-bar right margin, price scales back to auto', () => {
  const V = fakeVela();
  assert.equal(installTradingViewReset(V), true);
  assert.equal(installTradingViewReset(V), false, 'installs once');
  const r = new V.NativeRenderer();
  r.resetView();
  assert.deepEqual(r.coords.vp, { barSpacing: TV_RESET.barSpacingPx, rightOffset: TV_RESET.rightMarginBars });
  assert.equal(r.targetBarSpacing, 6);
  assert.equal(r.manualScale, null);
  assert.deepEqual(r.calls.map((c) => c[0]), ['fit', 'invalidate', 'emit']);
});

test('the chart cell reset (button, context menu, Alt+R) uses the TradingView reset instead of showing all history', () => {
  const V = fakeVela(); installTradingViewReset(V);
  const cell = new V.ChartCell(new V.NativeRenderer());
  cell.resetView();
  assert.equal(cell.autoScale, true);
  assert.equal(cell.preset, null, 'no longer jumps to ALL history');
  assert.deepEqual(cell.inner.renderer.renderer.coords.vp, { barSpacing: 6, rightOffset: 10 });
  // Without a renderer the original behaviour stays.
  const bare = new V.ChartCell(null); bare.inner.renderer.renderer = undefined; bare.resetView();
  assert.equal(bare.preset, 'ALL');
});

test('a bar-spacing multiplier (pitch scale) still gives 6 px per bar on screen', () => {
  const V = fakeVela(); installTradingViewReset(V);
  const r = new V.NativeRenderer(); r.coords.spacingScale = 2; r.resetView();
  assert.equal(r.coords.vp.barSpacing, 3);
});
