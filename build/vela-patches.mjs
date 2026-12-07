// Source-level patches pinned to Vela 0.11.0. Fail the build if upstream changes.
export function patchVelaSource(source){
 const replace=(from,to)=>{if(!source.includes(from))throw Error(`Vela patch missing: ${from.slice(0,80)}`);source=source.replace(from,to);};
 replace('var WHEEL_ZOOM_K = 4e-3;', 'var WHEEL_ZOOM_K = 11e-4;');
 replace('var MIN_VISIBLE_BARS = 2;', 'var MIN_VISIBLE_BARS = 8;');
 replace('const maxBs = Math.min(MAX_BAR_SPACING,', 'const maxBs = Math.min(48, MAX_BAR_SPACING,');
 replace('var FLING_STALE_MS = 60;', 'var FLING_STALE_MS = 95;');
 replace('var PAN_INERTIA_DEFAULT_MS = 110;', 'var PAN_INERTIA_DEFAULT_MS = 260;');
 replace('var TIME_SCALE_K = 4e-3;', 'var TIME_SCALE_K = 4.5e-3;');
 replace('var WHEEL_PRICE_DRAG_PX = 0.25;', 'var WHEEL_PRICE_DRAG_PX = 0.2;');
 replace('startBarSpacing * (dist / Math.max(1, startDist))','startBarSpacing * Math.pow(dist / Math.max(1, startDist), 1.45)');
 replace('(this.startX - x) * TIME_SCALE_K','(this.startX - x) * (e.pointerType === "touch" ? 0.011 : TIME_SCALE_K)');
 replace('this.deps.fling(-this.vx / pitch);','this.deps.fling(-this.vx * 1.35 / pitch);');
 replace('if (this.dragging && this.region === "crosshair") {\n        this.deps.onPointerMove(null, null);','if (this.dragging && this.region === "crosshair") {\n        const {x,y}=this.local(e);this._pinX=x;this._pinY=y;');
 replace('if (wasTouch) this.deps.onPointerMove(null, null);',`if (wasTouch) {
   if(wasTap && this.region === "data") {
     if(this._pinX != null && Math.hypot(x-this._pinX,y-this._pinY)<=20){this._pinX=null;this._pinY=null;this.deps.onPointerMove(null,null);}
     else {this._pinX=x;this._pinY=y;this.deps.onPointerMove(x,y);}
   } else {this._pinX=null;this._pinY=null;this.deps.onPointerMove(null,null);}
 }`);
 replace('this.onLeave = () => {\n      this.cursorX = NaN;', 'this.onLeave = (event) => {\n      if(event?.pointerType === "touch")return;\n      this.cursorX = NaN;');
 const start=source.indexOf('    this.onWheel = (e) => {'),end=source.indexOf('\n    };',start);
 if(start<0||end<0)throw Error('Vela wheel handler missing');
 // Wheel zoom, matched to TradingView: deltas normalised across deltaMode (Firefox reports lines),
 // at most one standard notch (100px) per event, and each notch compounds on the pending target
 // so rapid notches during the smooth-zoom glide are not partly lost.
 let wheel=source.slice(start,end);
 const wheelEdits=[
  ['const { x, y } = this.local(e);','const { x, y } = this.local(e);\n      const factor=e.deltaMode===1?32:e.deltaMode===2?400:1,dx=e.deltaX*factor,dy=Math.max(-180,Math.min(180,e.deltaY*factor)),zy=Math.max(-100,Math.min(100,e.deltaY*factor));'],
  ['e.deltaY !== 0','dy !== 0'],
  ['e.deltaY * WHEEL_PRICE_DRAG_PX','dy * WHEEL_PRICE_DRAG_PX'],
  ['wheelPanDelta(e.deltaX, e.deltaY,','wheelPanDelta(dx, e.deltaY*factor,'],
  ['clampBarSpacing(vp.barSpacing * Math.exp(-e.deltaY * WHEEL_ZOOM_K))','clampBarSpacing((this.deps.zoomTarget?.() || vp.barSpacing) * Math.exp(-zy * (this.guanlanWheelZoomK ?? WHEEL_ZOOM_K)))'],
 ];
 for(const [from,to] of wheelEdits){if(!wheel.includes(from))throw Error(`Vela wheel patch missing: ${from}`);wheel=wheel.replace(from,to);}
 source=source.slice(0,start)+wheel+source.slice(end);
 replace('zoomTo: (target, anchorLogical, anchorX) => this.zoomTo(target, anchorLogical, anchorX),','zoomTo: (target, anchorLogical, anchorX) => this.zoomTo(target, anchorLogical, anchorX),\n      zoomTarget: () => this.targetBarSpacing,');
 // TradingView shows a horizontal line's / ray's price as a chip on the price axis in the line colour.
 replace(`      if (!d.visible || typeof d.shapes !== "function") continue;
      const rect = proj.paneRect ? proj.paneRect(d.paneId) : void 0;
      if (rect === null || rect && rect.height <= 0) continue;`,`      const levelLine = (d.type === "hline" || d.type === "hray") && d.anchors?.[0] != null;
      if (!d.visible || typeof d.shapes !== "function" && !levelLine) continue;
      const rect = proj.paneRect ? proj.paneRect(d.paneId) : void 0;
      if (rect === null || rect && rect.height <= 0) continue;
      if (levelLine) {
        const value = d.anchors[0].price, y = proj.yOf(value, d.paneId);
        if (y == null || rect && (y < rect.top || y > rect.top + rect.height)) continue;
        if (d.type === "hray" && proj.xOf(d.anchors[0].time) >= proj.width) continue;
        this.axisChip(ctx, proj.width + 1, y - AXIS_CHIP_H / 2, this.i18n.format.price(value, { decimals: proj.priceDecimals?.(d.paneId) ?? Math.max(2, valueDecimals(value)), grouping: false, surface: "drawing" }), d.style.lineColor, "left");
        continue;
      }`);
 replace('var CANDLE_BODY_MIN_SPACING = 3;', 'var CANDLE_BODY_MIN_SPACING = 1.1;');
 replace('var CANDLE_WICK_W = 1.5;', 'var CANDLE_WICK_W = 1.25;');
 replace('var CANDLE_AGG_MAX_SPACING = 1;', 'var CANDLE_AGG_MAX_SPACING = 0.45;');
 replace('const halfBody = Math.max(0.5, Math.floor(spacing * 0.7) / 2);\n  return Math.max(1, Math.min(CANDLE_WICK_W, halfBody));','return spacing >= 12 ? CANDLE_WICK_W : 1;');
 replace('let bodyDev = Math.max(wickDev, Math.round(Math.floor(spacing * 0.7 * bodyScale) * dpr));\n  if ((bodyDev - wickDev) % 2 !== 0) bodyDev += 1;\n  const sideDev = (bodyDev - wickDev) / 2;', 'const pitch=Math.round(spacing*bodyScale*dpr),gap=Math.max(spacing*bodyScale>=1.5?1:0,Math.round(spacing*bodyScale*0.14*dpr));\n  const bodyDev=Math.max(wickDev,pitch-gap), bodyLeft=Math.round(xCss*dpr-bodyDev/2);');
 replace('bodyX: (wickLeftDev - sideDev) / dpr,','bodyX: bodyLeft / dpr,');
 replace('fontSize: 11,', 'fontSize: 12,');
 replace('var DEFAULT_MARGINS = { top: 10, bottom: 10, right: 10 };', 'var DEFAULT_MARGINS = { top: 10, bottom: 10, right: 6 };');
 replace('return Math.max(0.5, Math.floor(barSpacing * 0.7) / 2);', 'return Math.max(0.25, (barSpacing < 3 ? Math.max(0.5, barSpacing - 0.5) : Math.max(1, barSpacing * 0.86)) / 2);');
 replace('return { barSpacing: 8, rightOffset: 6 };', 'return { barSpacing: 5, rightOffset: 6 };');
 return source;
}
