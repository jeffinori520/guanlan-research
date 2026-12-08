// Personal layer (not for upstream): TradingView's "Reset chart" for Vela, applied at runtime so the
// author's files stay untouched. Measured on a live TradingView chart, Reset chart (Alt+R) puts the
// newest bar at the default right margin (10 bars), sets 6 px per bar and turns every price scale
// back to auto. Vela's own reset instead fits all loaded history (cell button, context menu, Alt+R)
// or up to 200 bars (double-click on the time axis).
export const TV_RESET = Object.freeze({ barSpacingPx: 6, rightMarginBars: 10 });

/** Patch Vela's renderer and chart cell so every reset entry point behaves like TradingView. */
export function installTradingViewReset(V = globalThis.Vela) {
  const R = V?.NativeRenderer?.prototype, Cell = V?.ChartCell?.prototype;
  if (!R || typeof R.resetView !== 'function' || R.resetView.tradingView) return false;
  const original = R.resetView;
  R.resetView = function resetViewLikeTradingView() {
    const c = this.coords;
    if (typeof this.fitContent !== 'function' || typeof this.clampViewport !== 'function' || !c) return original.call(this);
    this.fitContent(); // stops animations and clears every manual price scale (autoscale again)
    if (c.barCount > 0 && c.width > 0) {
      const v = this.clampViewport(TV_RESET.barSpacingPx / (c.spacingScale || 1), TV_RESET.rightMarginBars);
      c.setViewport(v);
      this.targetBarSpacing = v.barSpacing;
    }
    this.scheduler?.invalidate(4 /* Full */);
    this.emitViewportChange?.();
  };
  R.resetView.tradingView = true;
  if (Cell && typeof Cell.resetView === 'function') {
    const cellOriginal = Cell.resetView;
    Cell.resetView = function resetCellLikeTradingView() {
      const renderer = this.inner?.renderer?.renderer;
      if (typeof renderer?.resetView !== 'function') return cellOriginal.call(this);
      this.inner.renderer.set?.('autoScale', true);
      renderer.resetView();
    };
  }
  return true;
}
