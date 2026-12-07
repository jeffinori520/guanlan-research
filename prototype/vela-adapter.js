import {applyChartInteraction,bindChartInteraction,initializeAnimationSettings,animationOptions,withGlobalAnimations} from './interaction-settings.js';
import {TV_INTERVALS,TIMEFRAME_SECONDS,normalizeTimeframe} from './timeframes.js';
import {projectDisplayBars} from './live-candle.js';
/**
 * Bridge to Apache-2.0 Vela Core; reproducible visual/gesture patches live in
 * build/vela-patches.mjs, and additional drawing tools use the plugin API.
 * Load vendor/vela.global.min.js before this module. All interaction, advanced
 * drawings, settings, object tree and keyboard handling belong to Vela itself.
 * Supplied market candles use seconds; Vela's public API uses epoch milliseconds.
 */
import { getChartTheme } from './theme.js';
import { TOOL_CATALOG } from './tool-catalog.js';
const TOOL_META_BY_TYPE = new Map(TOOL_CATALOG.map(t => [t.type, t]));
const FAV_TOOLS_KEY = 'guanlan_fav_drawing_tools_v1';
const FAV_INDS_KEY = 'guanlan_fav_indicators_v1';
const FAV_BAR_POS_KEY = 'guanlan_fav_toolbar_pos_v1';
const REMOVE_LOCKED_KEY = 'guanlan_remove_locked_drawings_v1';
const readRemoveLockedPref = () => { try { return localStorage.getItem(REMOVE_LOCKED_KEY) === '1'; } catch { return false; } };
const writeRemoveLockedPref = (v) => { try { localStorage.setItem(REMOVE_LOCKED_KEY, v ? '1' : '0'); } catch {} };
const closeDtbMenu = () => {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.vela-tv-dtb-menu').forEach(el => { el._cleanup?.(); el.remove(); });
  document.querySelectorAll('.vela-host-dtb-arrow.open').forEach(el => el.classList.remove('open'));
};
const readSavedList = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v.map(x => String(x)).filter(Boolean) : null; } catch { return null; } };
const writeSavedList = (key, list) => { try { localStorage.setItem(key, JSON.stringify([...new Set(list)])); } catch {} };
const readFavBarPos = () => { try { const v = JSON.parse(localStorage.getItem(FAV_BAR_POS_KEY) || 'null'); return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: Number(v.x), y: Number(v.y) } : null; } catch { return null; } };
const writeFavBarPos = (pos) => { try { if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) localStorage.setItem(FAV_BAR_POS_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) })); } catch {} };
const mergeOrdered = (saved, live) => { const liveList = [...new Set((live || []).map(x => String(x)).filter(Boolean))]; if (!Array.isArray(saved) || !saved.length) return liveList; const liveSet = new Set(liveList); const out = []; for (const x of saved) { const k = String(x); if (liveSet.has(k) && !out.includes(k)) out.push(k); } for (const x of liveList) { if (!out.includes(x)) out.push(x); } return out; };
const closeFavPopover = () => { if (typeof document !== 'undefined') document.querySelectorAll('.vela-fav-popover,.vela-tv-fav-ghost,.vela-tv-fav-tip').forEach(el => el.remove()); };
const VELA_ALIASES = {
  cursor: null, trend: 'trendline', extended: 'extendedline', horizontal: 'hline',
  horizontalRay: 'hray', vertical: 'vline', cross: 'crossline', info: 'infoline',
  angle: 'trendangle', channel: 'parallelchannel', fib: 'fibretracement',
  fibExtension: 'fibextensiontrend', rect: 'box', brush: 'freehand',
};
const velaClone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const velaFinite = (value) => value !== null && value !== '' && Number.isFinite(Number(value));
const velaTimeframe=(value='1h')=>TV_INTERVALS[normalizeTimeframe(value)]||String(value);
const intervalMillis=value=>(TIMEFRAME_SECONDS[normalizeTimeframe(value)]||3600)*1000;
const velaBars = (bars = []) => [...new Map(bars.filter((bar) => bar && ['time', 'open', 'high', 'low', 'close'].every((key) => velaFinite(bar[key]))).map((bar) => [Number(bar.time), { ...bar, time: Number(bar.time) * 1000 }])).values()].sort((a, b) => a.time - b.time);
const HOST_COMPARE = 'host-calendar-compare';

/** Public native/layer SDK: independent time coordinates, never forward-filled prices. */
export function createCalendarComparisonIndicator() {
  return {
    start(ctx, inputs) { this.ctx=ctx;this.inputs=inputs;this.suspended=false;this.unsubscribe=ctx.data.providerInstance('live')?.subscribeComparisons?.(()=>this.compute());this.compute(); },
    onBars() { this.compute(); }, onViewport() { this.compute(); },
    setInputs(inputs) { this.inputs=inputs;this.compute(); },
    suspend() { this.suspended=true;this.ctx?.pushData(null); },
    resume() { this.suspended=false;this.compute(); },
    stop() { this.unsubscribe?.();this.unsubscribe=null;this.ctx?.pushData(null);this.ctx=null; },
    compute() {
      if(!this.ctx||this.suspended)return;
      const provider=this.ctx.data.providerInstance('live'),status=provider?.comparisonState?.();
      const ticker=String(this.inputs.symbol||'').replace(/^live:/i,'').toLowerCase();
      const series=provider?.comparisonSeries?.(ticker),base=status?.bases.find(item=>String(item.assetId).toLowerCase()===ticker);
      if(!status?.comparable||!series||!base?.price||!base.count){this.ctx.emit({series:[],priceLines:[]});this.ctx.pushData(null);return;}
      const points=series.bars.filter(bar=>bar.time>=status.visibleRange.from&&bar.time<=status.visibleRange.to).map(bar=>({time:bar.time,value:100*bar.close/base.price}));
      const color=this.inputs.color||'#8b9cff',values=points.map(point=>point.value);
      // These invisible anchors only tell native autoscale the normalized extent.
      // They are not market observations, tooltips or rendered price lines.
      this.ctx.emit({title:series.asset?.symbol||ticker,priceAxisLabel:false,
        series:[{id:'comparison-basis',title:'归一基准',paneId:'',kind:'line',points:this.ctx.bars().map(bar=>({time:bar.time,value:status.bases[0].price})),style:{color:'transparent',width:0},display:{pane:false,priceScale:false,legend:false,dataWindow:false}}],
        priceLines:[Math.min(...values),Math.max(...values)].map((price,index)=>({id:`comparison-extent-${index}`,paneId:'',price:price*status.bases[0].price/100,color:'transparent',width:0}))});
      this.ctx.pushData({points,color,width:2,barMs:provider.comparisonBarMs(),reportBase:provider.comparisonReference,isEnabled:()=>provider.comparisonState().comparable});
      this.ctx.setStatus('idle');
    },
  };
}

export function createCalendarComparisonLayer() {
  return {
    mount(canvas) { this.canvas=canvas;this.ctx=canvas.getContext('2d'); },
    render({data,bars,coords,scale,bounds}) {
      const ctx=this.ctx,canvas=this.canvas;if(!ctx||!canvas)return;
      const dpr=coords.dpr||1;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);
      if(!data?.points?.length||data.isEnabled&&!data.isEnabled())return;
      const reference=bars[Math.max(0,Math.floor(coords.visibleLogicalRange().from))];
      if(!reference||!Number.isFinite(reference.close)||reference.close<=0)return;
      data.reportBase?.(reference);
      ctx.save();ctx.beginPath();ctx.rect(0,bounds.top,coords.width,bounds.height);ctx.clip();
      ctx.strokeStyle=data.color;ctx.fillStyle=data.color;ctx.lineWidth=data.width;ctx.lineJoin='round';
      let previous=null;
      for(const point of data.points){
        const x=coords.timeToX(point.time),y=coords.priceToY(reference.close*point.value/100,scale,bounds);
        if(!Number.isFinite(x)||!Number.isFinite(y)){previous=null;continue;}
        // Vela compresses the main market's overnight/weekend gap into one bar
        // spacing. Secondary observations keep their times, but connecting them
        // in that compressed space would produce a misleading vertical spike.
        const compressed=coords.isInCompressedGap?.(point.time)===true;
        if(previous&&!compressed&&!previous.compressed&&x>previous.x&&point.time-previous.time<=data.barMs*1.5){ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(x,y);ctx.stroke();}
        // Real observations remain visible even when every adjacent session is a gap.
        ctx.beginPath();ctx.arc(x,y,1.5,0,Math.PI*2);ctx.fill();previous={x,y,time:point.time,compressed};
      }
      ctx.restore();
    },
    destroy() { this.canvas=null;this.ctx=null; },
  };
}

function registerCalendarComparison(sdk) {
  if(!sdk.registerNativeIndicator||!sdk.registerRendererLayer)return false;
  if(!sdk.getNativeIndicator?.(HOST_COMPARE)){
    sdk.registerRendererLayer({id:HOST_COMPARE,placement:'above-data',create:createCalendarComparisonLayer});
    sdk.registerNativeIndicator({type:HOST_COMPARE,title:'真实日历比较',paneHint:'price',overlay:true,multiInstance:true,reactsToViewport:true,catalog:false,
      inputsSchema:()=>[{key:'symbol',type:'symbol',defval:'',title:'品种'},{key:'color',type:'color',defval:'#8b9cff',title:'颜色'}],defaultInputs:()=>({symbol:'',color:'#8b9cff'}),create:createCalendarComparisonIndicator});
  }
  return true;
}

export class ChartSurface {
  constructor(container, options = {}) {
    if (!globalThis.Vela?.VelaWorkspace) throw new Error('Vela Core bundle must load before vela-adapter.js.');
    this.container = container;
    this.options = { bars: [], comparisons: [], tool: 'cursor', timeframe: '1H', mode: 'candles', magnet: false, keepDrawing: false, ...options };
    this.destroyed = false;
    this.suppress = true;
    this.initialReady = false;
    this.restoringState = false;
    this.stateTimer = null;
    this.pendingNativeState = options.nativeState || null;
    this.selectedId = null;
    this.selectedIds = [];
    this.visibleBars = null;
    this.pendingDocument = null;
    this.loadToken = 0;
    this.unsubs = [];
    this.comparisonHandles = [];
    this.comparisonListeners = new Set();
    this.maHandle = null;
    this.hiddenBefore = new Map();
    this.lockedBefore = new Map();
    this.hideDrawings = false;
    this.lockDrawings = false;
    this.hideIndicators = false;
    this.suppressFavSync = false;
    this._indCatalog = null;
    this._favBarEl = null;
    this.sources = new Map();
    this.comparisonSupported=registerCalendarComparison(globalThis.Vela);
    this.comparisonHasFramed=false;
    this.comparisonFrame=null;
    this.refreshSources();
    const sourceFor = (ticker) => this.sources.get(String(ticker).toLowerCase());
    const provider = {
      subscribeComparisons:fn=>{this.comparisonListeners.add(fn);return()=>this.comparisonListeners.delete(fn);},
      comparisonSeries:sourceFor,
      comparisonState:()=>this.getComparisonStatus(),
      comparisonBarMs:()=>intervalMillis(this.options.timeframe),
      comparisonScale:()=>this.chart.renderer.get('scaleMode'),
      comparisonReference:bar=>{const range=this.chart.getVisibleRange();if(this.comparisonFrame?.time===bar.time&&this.comparisonFrame?.price===bar.close&&JSON.stringify(this.comparisonFrame.range)===JSON.stringify(range))return;this.comparisonFrame={time:bar.time,price:bar.close,range};this.notifyComparison();},
      getBars: async (ticker, timeframe, range = {}) => {
        const item=sourceFor(ticker);
        let data=item?.bars||[];
        if(item&&this.options.loadBars&&!this.replayMode){const response=await this.options.loadBars(item.asset.id,timeframe,range);data=velaBars(response.bars);}

        if (Number.isFinite(range.from)) data = data.filter((bar) => bar.time >= range.from);
        if (Number.isFinite(range.to)) data = data.filter((bar) => bar.time < range.to);
        if (Number.isFinite(range.limit)) data = data.slice(-range.limit);
        return data.map((bar) => ({ ...bar }));
      },
      listSymbols: async () => [...this.sources].map(([ticker, { asset }]) => ({ ticker, description: `${asset?.symbol || ticker}`, type: 'index' })),
      getSymbolInfo: async (ticker) => ({ ticker, description: `${sourceFor(ticker)?.asset?.symbol || ticker}`, timezone: sourceFor(ticker)?.sourceData?.source?.timezone || 'UTC', session: sourceFor(ticker)?.sourceData?.source?.session || undefined, mintick: 10 ** -(sourceFor(ticker)?.asset?.decimals ?? 2), volume: sourceFor(ticker)?.bars?.some(b=>Number.isFinite(b.volume)&&b.volume>0)||false, ohlc: true }),
    };
    const interaction=initializeAnimationSettings(this.pendingNativeState);
    this.workspace = new globalThis.Vela.VelaWorkspace(container, {
      layout: false,
      data: this.bars,
      symbol: this.symbol(),
      timeframe: velaTimeframe(this.options.timeframe),
      live: false,
      theme: getChartTheme(),
      locale: 'zh-Hans',
      nativeBackend: 'auto',
      animations: animationOptions(interaction),
      upColor: getChartTheme().upColor, downColor: getChartTheme().downColor,
      priceStyle: 'candles',
      volume: true,
      persist: false,
      providers: { live: () => provider },
      drawings: { clearOnSymbolChange: false },
      // Construct once, then hide its host when another outer card is active.
      drawingToolbar: true,
      topbar: this.options.nativeTopbar || { left: ['style', 'indicators'], right: ['undo-redo', 'panels'] },
      // The host labels the actual source, timestamp and delay explicitly.
      statusline: false, watermark: false, bottombar: false,
      layoutMode: 'desktop', autofocus: false, symbolMenuFromKey: false,
      timezone: 'Asia/Taipei',
      timeframes: [velaTimeframe(this.options.timeframe)],
    });
    const chart = this.chart;
    this.interactionBinding=bindChartInteraction(chart,{shouldCapture:()=>this.initialReady&&!this.suppress&&!this.restoringState&&!this.destroyed,onError:message=>this.options.onSettingsError?.(message)});
    this.unsubs.push(()=>this.interactionBinding.destroy());
    this.applyInteractionSettings();
    this.analysisTools=globalThis.VelaAnalysis?.installAnalysisData?.(chart,{element:container,source:()=>this.analysisSource(),loadBars:async request=>{
      const response=await this.options.loadBars?.(this.options.asset.id,request.preferredTimeframe,{from:request.from,to:request.to,limit:request.maxBars});
      if(!response)throw new Error('数据源暂不可用');
      return {bars:velaBars(response.bars),barMs:intervalMillis(response.timeframe),timeframe:response.timeframe,sourceLabel:response.source?.name,sourceKey:`${response.source?.id||'unavailable'}:${this.options.asset.id}`,volumeKind:response.source?.volumeKind??'unknown',truncated:response.bars[0]?.time*1000>request.from};
    }});

    for (const event of ['drawing:created', 'drawing:edited', 'drawing:removed', 'drawing:history', 'drawing:groups']) {
      this.unsubs.push(chart.on(event, () => { if (!this.suppress && !this.destroyed) { this.options.onDrawing?.(); this.scheduleStateChange(); } }));
    }
    this.unsubs.push(chart.on('drawing:created', (ev) => {
      if (this.suppress || this.destroyed) return;
      if (this.hideDrawings) { this.hideDrawings = false; this.syncHideDrawingsButton(); }
      if (this.lockDrawings) {
        const createdId = ev?.id || ev?.drawing?.id;
        const targets = createdId
          ? this.getUserDrawings().filter(d => d.id === createdId && !d.locked)
          : this.getUserDrawings().filter(d => !d.locked);
        if (targets.length) {
          const prev = this.suppress; this.suppress = true;
          try {
            for (const d of targets) if (!this.lockedBefore.has(d.id)) this.lockedBefore.set(d.id, false);
            this.chart.drawings.updateMany(targets.map(d => ({ id: d.id, patch: { locked: true } })));
          } finally { this.suppress = prev; }
          this.options.onDrawing?.(); this.scheduleStateChange();
        }
      }
    }));
    this.unsubs.push(chart.on('drawing:favorites', ({ favorites }) => { if (this.destroyed || this.suppressFavSync) return; const ordered = mergeOrdered(readSavedList(FAV_TOOLS_KEY), favorites || []); writeSavedList(FAV_TOOLS_KEY, ordered); this.renderTopbarFavorites(); this.options.onFavoritesChange?.(ordered); }));
    this.unsubs.push(chart.on('drawing:selected', ({ id, ids }) => {
      this.selectedId = id; this.selectedIds = ids;
      if (!this.suppress) this.notifySelection();
    }));
    this.unsubs.push(chart.on('drawing:tool', ({ type }) => {
      this.options.tool = type || 'cursor';
      if (!this.suppress) this.options.onToolChange?.(type || 'cursor');
      this.renderTopbarFavorites();
    }));
    this.unsubs.push(chart.on('drawing:snap', ({ mode }) => { this.options.magnetMode = mode; if (!this.suppress) this.options.onMagnetChange?.(mode); }));
    this.unsubs.push(chart.on('drawing:stay', ({ on }) => { this.options.keepDrawing = on; if (!this.suppress) this.options.onKeepDrawingChange?.(on); }));
    this.unsubs.push(chart.renderer.onCrosshairMove(({ time }) => {
      const range = chart.getVisibleRange();
      const x = time === null || !range ? null : Math.min(1, Math.max(0, (time - range.from) / (range.to - range.from || 1)));
      this.options.onCrosshair?.(x, { time: time === null ? null : time / 1000 });
    }));
    this.unsubs.push(chart.on('viewport:changed', (range) => { this.comparisonRangeError=null;this.syncComparisonScale();this.options.onViewportChange?.(range);this.notifyComparison(); this.scheduleStateChange(); }));
    this.unsubs.push(this.workspace.on('state:changed', () => { this.renderTopbarFavorites(); this.scheduleStateChange(); }));
    this.applyDrawingOptions(this.options);
    // A card is shorter than the full terminal. Position native menus against
    // the browser viewport so a four-chart grid cannot crop their tool lists.
    if (typeof MutationObserver !== 'undefined') {
      this.menuObserver = new MutationObserver(() => this.positionMenus());
      this.menuObserver.observe(container, { childList: true, subtree: true });
    }
    this.setToolbarVisible(this.options.nativeToolbar !== false);
    this.readyPromise = chart.ready().then(() => {
      if (this.destroyed) return;
      this.initialReady = true;
      this.applyInteractionSettings();
      try {
        if (this.pendingNativeState) {
          const nativeState = this.pendingNativeState;
          this.pendingNativeState = null;
          this.restoreNativeState(nativeState);
          if (!nativeState.visibleRange && this.visibleBars !== null) this.setVisibleBars(this.visibleBars);
        } else {
          this.workspace.active.history.silently(() => this.applyStudies());
          if (this.visibleBars !== null) this.setVisibleBars(this.visibleBars);

        }
        if (this.pendingDocument !== null) { const doc = this.pendingDocument; this.pendingDocument = null; this.setDrawings(doc); }
      } finally {
        // A failed optional study must never permanently disable drawing saves.
        this.suppress = false;
      }
      this.contentTools=globalThis.VelaContent?.installContentTools?.(chart,container.querySelector?.('.vela-cell')||container,{onChange:()=>{this.options.onDrawing?.();this.scheduleStateChange();}});
      const savedTools = readSavedList(FAV_TOOLS_KEY);
      if (savedTools !== null && typeof chart.drawings?.setFavorites === 'function') {
        this.suppressFavSync = true;
        try { chart.drawings.setFavorites(savedTools); } finally { this.suppressFavSync = false; }
        const liveFavs = chart.drawings.favorites?.();
        if (Array.isArray(liveFavs)) writeSavedList(FAV_TOOLS_KEY, mergeOrdered(savedTools, liveFavs));
      } else if (typeof chart.drawings?.favorites === 'function') {
        const curFavs = chart.drawings.favorites();
        if (curFavs?.length) writeSavedList(FAV_TOOLS_KEY, curFavs);
      }
      this.mountMergedToolbarActions();
      this.mountTopbarFavorites();
      this.options.onReady?.(this);
    });
  }

  analysisSource(){const data=this.options.sourceData;return {key:`${data?.source?.id||'unavailable'}:${this.options.asset?.id}`,label:data?.source?.name||'未连接',timeframe:this.options.timeframe,barMs:intervalMillis(this.options.timeframe),volumeKind:data?.source?.volumeKind??'unknown',timeZone:data?.source?.timezone,session:data?.source?.session,sessionFormat:data?.source?.sessionFormat,sessionDays:data?.source?.sessionDays};}
  get chart() { return this.workspace.chart; }
  symbol(asset = this.options.asset) { return `live:${asset?.id || asset?.symbol || 'ASSET'}`; }
  refreshSources() {
    this.bars = velaBars(this.replayMode?this.options.bars:projectDisplayBars(this.options.bars, this.options.sourceData, this.options.timeframe));
    this.sources.clear();
    this.sources.set(this.symbol().slice(5).toLowerCase(), { asset: this.options.asset, bars: this.bars, sourceData:this.options.sourceData });
    for (const item of this.options.comparisons || []) this.sources.set(this.symbol(item.asset).slice(5).toLowerCase(), { asset: item.asset, bars: velaBars(this.replayMode?item.bars:projectDisplayBars(item.bars, item.sourceData, this.options.timeframe)), sourceData:item.sourceData });
  }

  getComparisonStatus() {
    const items=[{asset:this.options.asset,bars:this.bars},...(this.options.comparisons||[]).map(item=>this.sources.get(this.symbol(item.asset).slice(5).toLowerCase()))].filter(Boolean);
    const active=items.length>1,missing=items.filter(item=>!item.bars.length).map(item=>item.asset?.id);
    const common=missing.length?null:{from:Math.max(...items.map(item=>item.bars[0]?.time??Infinity)),to:Math.min(...items.map(item=>item.bars.at(-1)?.time??-Infinity))};
    const commonRange=common&&common.from<common.to?common:null;
    const visibleRange=this.chart?.getVisibleRange()||commonRange;
    const bases=items.map(item=>{const visible=visibleRange?item.bars.filter(bar=>bar.time>=visibleRange.from&&bar.time<=visibleRange.to):[];const first=visible[0];return {assetId:item.asset?.id,symbol:item.asset?.symbol,time:first?.time??null,price:first?.close??null,count:visible.length,coverage:item.bars.length?{from:item.bars[0].time,to:item.bars.at(-1).time}:null};});
    const frame=this.comparisonFrame;if(frame&&JSON.stringify(frame.range)===JSON.stringify(visibleRange)&&bases[0])Object.assign(bases[0],{time:frame.time,price:frame.price});
    let reason=!active?'not-active':!this.comparisonSupported?'comparison-renderer-unavailable':missing.length?'missing-history':!commonRange?'no-common-range':this.comparisonRangeError||(!visibleRange||visibleRange.to<commonRange.from||visibleRange.from>commonRange.to?'outside-common-range':bases.some(base=>!base.count)?'no-observations-in-view':bases.some(base=>!Number.isFinite(base.price)||base.price<=0)?'invalid-baseline':null);
    return {active,comparable:active&&!reason,reason,commonRange,visibleRange,bases,missing,clipped:Boolean(this.comparisonClipped),timeline:'primary-market-calendar',timeAxisNote:'主图交易时间轴；主图休市区间压缩，其它市场观测仅显示真实点',gapPolicy:'no-forward-fill'};
  }
  notifyComparison(){const status=this.getComparisonStatus(),key=JSON.stringify(status);if(key!==this.lastComparisonStatus){this.lastComparisonStatus=key;this.options.onComparisonChange?.(status);}return status;}
  syncComparisonScale(){const status=this.getComparisonStatus();if(!this.chart.renderer.get('scaleMode'))this.chart.renderer.set('scaleMode','price');return status;}
  frameComparisons(requested){
    const status=this.getComparisonStatus();if(!status.active)return false;
    const common=status.commonRange;
    if(!common){this.syncComparisonScale();this.notifyComparison();return false;}
    const target=requested||common,from=Math.max(target.from,common.from),to=Math.min(target.to,common.to);
    const visible=this.bars.filter(bar=>bar.time>=from&&bar.time<=to);
    if(visible.length<2){this.comparisonRangeError='requested-range-unavailable';this.syncComparisonScale();this.notifyComparison();return false;}
    const range={from:visible[0].time,to:visible.at(-1).time};
    this.comparisonClipped=Boolean(requested&&(range.from!==requested.from||range.to!==requested.to));
    this.comparisonHasFramed=true;this.comparisonFrame=null;this.comparisonRangeError=null;this.chart.setVisibleRange(range);this.syncComparisonScale();this.notifyComparison();return true;
  }

  update(options = {}) {
    if (this.destroyed) return;
    if(this.replayMode){options={...options};for(const key of ['bars','sourceData','comparisons'])delete options[key];}
    const previous = this.options;
    const composition=values=>JSON.stringify((values||[]).map(item=>[this.symbol(item.asset),item.sourceData?.source?.id,item.sourceData?.source?.symbol]).sort());
    const comparisonsChanged=options.comparisons!==undefined&&composition(options.comparisons)!==composition(previous.comparisons);
    if(comparisonsChanged)this.comparisonHasFramed=false;
    const quoteChanged = options.sourceData?.quote !== previous.sourceData?.quote && (options.sourceData?.quote?.price !== previous.sourceData?.quote?.price || options.sourceData?.quote?.time !== previous.sourceData?.quote?.time);
    const marketChanged = options.bars !== undefined && options.bars !== previous.bars || quoteChanged || options.asset && this.symbol(options.asset) !== this.symbol(previous.asset) || options.timeframe !== undefined && options.timeframe !== previous.timeframe;
    const studiesChanged = marketChanged || options.comparisons !== undefined || options.showMA !== undefined || options.mode !== undefined;
    const oldBars = this.bars, oldFirst = oldBars[0]?.time, oldLast = oldBars.at(-1)?.time;
    this.options = { ...previous, ...options };
    if (marketChanged || options.comparisons !== undefined) this.refreshSources();
    this.applyDrawingOptions(options);
    if (options.nativeToolbar !== undefined) this.setToolbarVisible(options.nativeToolbar);
    if (options.mode !== undefined) this.chart.renderer.set('priceStyle', 'candles');
    if (marketChanged) {
      const sourceChanged=options.sourceData?.source?.id!==undefined&&previous.sourceData?.source?.id!==undefined&&(options.sourceData.source.id!==previous.sourceData.source.id||options.sourceData.source.symbol!==previous.sourceData.source.symbol);
      const identityChanged=sourceChanged||options.asset&&this.symbol(options.asset)!==this.symbol(previous.asset)||options.timeframe!==undefined&&options.timeframe!==previous.timeframe;
      const hadData=oldBars.length>0, newFirst=this.bars[0]?.time;
      const previousByTime=new Map(oldBars.map(bar=>[bar.time,bar]));
      const unchangedHistory=this.bars.filter(bar=>bar.time<oldLast).every(bar=>{const old=previousByTime.get(bar.time);return old&&['open','high','low','close','volume'].every(key=>old[key]===bar[key]);});
      const canPush=typeof this.chart.orchestrator?.applyBar==='function'||typeof this.chart.applyBar==='function'||typeof this.chart.orchestrator?.renderer?.updateBar==='function';
      if (!identityChanged && !this.pendingRefreshViewport && unchangedHistory && canPush && hadData && this.initialReady && this.bars.length && Number.isFinite(oldLast) && Number.isFinite(newFirst) && newFirst >= oldFirst && this.bars.at(-1).time>=oldLast) {
        const tail = this.bars.filter(b => b.time >= oldLast);
        for (const bar of tail) this.pushLiveBar(bar);
        if (options.comparisons !== undefined || comparisonsChanged || (options.showMA !== undefined && options.showMA !== previous.showMA)) { this.applyStudies(); this.syncComparisonScale(); }
        if (this.options.comparisons?.length) this.notifyComparison();
        return;
      }
      const viewport=this.pendingRefreshViewport||this.captureViewport(),visibleRange=this.chart.getVisibleRange();if(viewport&&!this.pendingRefreshViewport)viewport.lastTime=oldLast;this.pendingRefreshViewport=viewport;const ledger=this.getNativeState().workspace?.charts?.[0]?.indicators;
      if(identityChanged)this.cancelDrawing();
      const token=++this.loadToken;
      const pending=this.readyPromise;
      this.readyPromise=Promise.resolve(pending).catch(()=>{}).then(()=>{if(this.destroyed||token!==this.loadToken)return;return this.chart.setMarket({symbol:this.symbol(),timeframe:velaTimeframe(this.options.timeframe),data:this.bars});}).then(()=>{
        if(this.destroyed||token!==this.loadToken)return;
        this.restoreIndicatorLedger(ledger);this.applyStudies();
        if(!identityChanged&&hadData&&viewport)this.restoreViewport(viewport);
        else if(!identityChanged&&hadData&&visibleRange)this.chart.setVisibleRange(visibleRange);
        else this.setVisibleBars(this.visibleBars||'all');
        this.pendingRefreshViewport=null;this.syncComparisonScale();this.notifyComparison();
      });
    } else if(studiesChanged){this.applyStudies();this.syncComparisonScale();this.notifyComparison();}
  }
  pushLiveBar(vBar) {
    if (typeof this.chart.orchestrator?.applyBar === 'function') this.chart.orchestrator.applyBar(vBar);
    else if (typeof this.chart.applyBar === 'function') this.chart.applyBar(vBar);
    else this.chart.orchestrator?.renderer?.updateBar?.(vBar);
  }
  applyLiveBar(bar, {replay=false}={}) {
    if(this.replayMode&&!replay)return;
    if (this.destroyed || !this.initialReady || !bar || !this.bars.length) return;
    if (!['time', 'open', 'high', 'low', 'close'].every(k => velaFinite(bar[k]))) return;
    if(replay){
      this.options.bars=[...(this.options.bars||[]).filter(b=>b.time<bar.time),bar];
      const cutoff=bar.time;this.options.comparisons=(this.replayOriginal?.comparisons||[]).map(item=>({...item,bars:item.bars.filter(b=>b.time<=cutoff),sourceData:{...item.sourceData,quote:null,asOf:cutoff}}));
      this.options.sourceData={...this.options.sourceData,quote:null,asOf:cutoff};this.refreshSources();
    }
    const vBar = { ...bar, time: Number(bar.time) * 1000 };
    const last = this.bars.at(-1);
    if (last && vBar.time === last.time) this.bars[this.bars.length - 1] = vBar;
    else if (!last || vBar.time > last.time) this.bars.push(vBar);
    else return;
    this.sources.set(this.symbol().slice(5).toLowerCase(), { asset: this.options.asset, bars: this.bars, sourceData: this.options.sourceData });
    this.pushLiveBar(vBar);
  }
  getPlotElement() {
    return this.chart?.renderer?.renderer?.plot || this.container.querySelector('.vela-cell canvas')?.parentElement || this.container;
  }
  getBarX(timeSec) {
    if (!velaFinite(timeSec)) return null;
    const x = this.chart?.renderer?.renderer?.coords?.timeToX?.(Number(timeSec) * 1000);
    return Number.isFinite(x) ? x : null;
  }
  ensureBarVisible(timeSec) {
    const renderer = this.chart?.renderer?.renderer;
    const coords = renderer?.coords;
    if (!renderer?.applyViewport || !coords?.timeToX || !velaFinite(timeSec)) return;
    const x = coords.timeToX(Number(timeSec) * 1000);
    const vp = this.captureViewport();
    if (!vp || !Number.isFinite(vp.barSpacing)) return;
    if (!Number.isFinite(x) || x > (coords.width || 0) - 18 || x < 0) {
      renderer.applyViewport({ barSpacing: vp.barSpacing, rightOffset: 8 });
    }
  }
  async setReplayBars(bars, { rightOffset, replay=true, sourceData } = {}) {
    if (this.destroyed || !Array.isArray(bars) || !bars.length) return false;
    const vp = this.captureViewport();
    const ledger = this.getNativeState().workspace?.charts?.[0]?.indicators;
    if(replay&&!this.replayMode)this.replayOriginal={sourceData:this.options.sourceData,comparisons:this.options.comparisons};
    this.replayMode=replay;
    if(replay){
      const cutoff=bars.at(-1).time,original=this.replayOriginal||this.options;
      const trim=item=>({...item,bars:(item.bars||[]).filter(b=>b.time<=cutoff),sourceData:{...item.sourceData,quote:null,asOf:cutoff}});
      this.options={...this.options,bars,sourceData:{...original.sourceData,quote:null,asOf:cutoff},comparisons:(original.comparisons||[]).map(trim)};
    }else{this.options={...this.options,...this.replayOriginal,bars,...(sourceData?{sourceData}:{})};this.replayOriginal=null;}
    this.refreshSources();
    const token = ++this.loadToken;
    const pending = this.readyPromise;
    this.readyPromise = Promise.resolve(pending).catch(()=>{}).then(() => {
      if (this.destroyed || token !== this.loadToken) return;
      return this.chart.setMarket({ symbol: this.symbol(), timeframe: velaTimeframe(this.options.timeframe), data: this.bars });
    }).then(() => {
      if (this.destroyed || token !== this.loadToken) return;
      this.restoreIndicatorLedger(ledger);
      this.applyStudies();
      const renderer = this.chart.renderer?.renderer;
      const spacing = Number.isFinite(vp?.barSpacing) && vp.barSpacing > 0 ? vp.barSpacing : 8;
      const offset = Number.isFinite(rightOffset) ? rightOffset : (Number.isFinite(vp?.rightOffset) ? vp.rightOffset : 8);
      if (renderer?.applyViewport) renderer.applyViewport({ barSpacing: spacing, rightOffset: offset });
      else this.setVisibleBars('all');
      this.syncComparisonScale();
      this.notifyComparison();
    });
    await this.readyPromise;
    return !this.destroyed && token === this.loadToken;
  }

  applyDrawingOptions(patch) {
    const drawings = this.chart.drawings;
    if (patch.tool !== undefined) {
      this.analysisTools?.prepare();
      const tool = Object.hasOwn(VELA_ALIASES, patch.tool) ? VELA_ALIASES[patch.tool] : patch.tool;
      if (patch.tool === 'measure' || patch.tool === 'eraser') drawings.setMode(patch.tool);
      else if (drawings.getTool() !== tool || drawings.getMode() !== null) { drawings.setMode(null); drawings.setTool(tool || null); }
    }
    if (patch.magnetMode !== undefined || patch.magnet !== undefined) drawings.setSnapMode(this.options.magnetMode || (this.options.magnet ? 'strong' : 'off'));
    if (patch.keepDrawing !== undefined) drawings.setStayMode(Boolean(patch.keepDrawing));
    if (patch.drawingStyle) {
      const type = drawings.getTool();
      if (type) {
        const defaults = drawings.toolDefaults();
        drawings.setToolDefaults({ ...defaults, [type]: { ...defaults[type], style: this.nativeStyle(patch.drawingStyle) } });
      }
    }
    if (patch.hideDrawings !== undefined) this.setAllFlag('visible', !patch.hideDrawings, this.hiddenBefore);
    if (patch.lockDrawings !== undefined) this.setAllFlag('locked', Boolean(patch.lockDrawings), this.lockedBefore);
  }

  applyStudies() {
    if (this.destroyed) return;
    // Quotes refresh data, not the indicator document. Recreating native layers
    // here churns canvases and enters the workspace's edit/undo machinery.
    const live = new Set(this.chart.indicators());
    const remaining = this.comparisonHandles.filter(handle=>live.has(handle));
    const next = [];
    for (const item of this.comparisonSupported?this.options.comparisons || []:[]) {
      const inputs = { symbol: this.symbol(item.asset), color: item.asset?.color || '#8b9cff' };
      const index = remaining.findIndex(handle=>handle.nativeType===HOST_COMPARE&&handle.inputValues().symbol===inputs.symbol);
      const handle = index<0 ? this.chart.addNativeIndicator(HOST_COMPARE,{inputs}) : remaining.splice(index,1)[0];
      if(index>=0&&handle.inputValues().color!==inputs.color)handle.setInputs?.(inputs);
      next.push(handle);
    }
    for(const handle of remaining)handle.remove();
    this.comparisonHandles = next;
    for(const refresh of this.comparisonListeners)refresh();
    this.syncComparisonScale();
    if (this.options.showMA && !this.maHandle) this.maHandle = this.chart.addNativeIndicator('sma', { inputs: { length: 20, source: 'Close', color: '#d7b275' } });
    if (!this.options.showMA && this.maHandle) { this.maHandle.remove(); this.maHandle = null; }
  }

  positionMenus() {
    for (const menu of this.container.querySelectorAll?.('.vela-dtb-flyout') || []) {
      const host = menu.parentElement;
      const anchor = host.querySelector('.vela-open') || host;
      const r = anchor.getBoundingClientRect(), h = host.getBoundingClientRect();
      const width = menu.offsetWidth || 260;
      const maxHeight = Math.min(520, window.innerHeight - 16);
      const height = Math.min(menu.scrollHeight + 2, maxHeight);
      Object.assign(menu.style, { position: 'fixed', zIndex: '100', left: `${Math.max(8, Math.min(h.right + 6, window.innerWidth - width - 8))}px`, top: `${Math.max(8, Math.min(r.top, window.innerHeight - height - 8))}px`, maxHeight: `${maxHeight}px` });
    }
  }
  resize() { if (!this.destroyed) { this.workspace.resize(); this.positionMenus?.(); } }
  setToolbarVisible(visible) {
    this.options.nativeToolbar = Boolean(visible);
    // Vela 0.11 has no runtime setter for the workspace's shared toolbar. Its
    // documented headless showToolbar() targets per-cell chrome instead. Hide
    // the workspace host (verified class in the pinned distribution) without
    // touching private library fields or recreating charts / their state.
    const host = this.container.querySelector('.vela-ws-toolbar');
    if (host) { host.style.display = visible ? '' : 'none'; host.setAttribute('aria-hidden', String(!visible)); }
    if (!visible) { this.cancelDrawing(); this.chart.drawings.select(null); }
    this.resize();
  }
  destroy() {
    if (this.destroyed) return;
    closeFavPopover(); closeDtbMenu();
    this._favBarEl?.remove();
    this._favBarEl = null;
    this.destroyed = true;
    this.menuObserver?.disconnect();
    this.contentTools?.destroy();this.analysisTools?.dispose();clearTimeout(this.alertEditTimer);
    clearTimeout(this.stateTimer);
    for (const unsubscribe of this.unsubs) unsubscribe();
    this.workspace.destroy();
  }
  ready() { return this.readyPromise; }
  scheduleStateChange() {
    if (this.destroyed || this.suppress || this.restoringState || !this.initialReady) return;
    clearTimeout(this.stateTimer);
    this.stateTimer = setTimeout(() => this.flushState({ notify: true }), 180);
  }
  flushState({ notify = false } = {}) {
    clearTimeout(this.stateTimer);
    this.stateTimer = null;
    if (!this.destroyed && this.initialReady && !this.restoringState) {
      const snapshot = this.getNativeState();
      this.options.onStateChange?.(snapshot, { notify });
      return snapshot;
    }
  }
  getNativeState() {
    // A fast outer layout switch may dispose this card before its first paint.
    // Keep the document waiting for restore instead of overwriting it with boot state.
    if (!this.initialReady && this.pendingNativeState) return velaClone(this.pendingNativeState);
    const workspace=this.workspace.getState();
    if(workspace.charts?.[0])workspace.charts[0].indicators={...workspace.charts[0].indicators,natives:this.chart.indicators().filter(h=>h.nativeType).map(h=>({type:h.nativeType,inputs:velaClone(h.inputValues()),hidden:h.visible===false}))};
    return {
      viewport: this.captureViewport(),
      version: 1,
      engine: 'vela-core',
      workspace,
      visibleRange: this.chart.getVisibleRange(),
      hostInputs: { comparisons: (this.options.comparisons || []).map((item) => this.symbol(item.asset)), showMA: Boolean(this.options.showMA) },
    };
  }
  captureViewport(){
    const renderer=this.chart.renderer?.renderer,viewport=renderer?.coords?.getViewport?.();
    return viewport?{barSpacing:viewport.barSpacing,rightOffset:viewport.rightOffset,lastTime:this.bars.at(-1)?.time}:null;
  }
  restoreViewport(view){
    if(!view||!Number.isFinite(view.barSpacing)||!Number.isFinite(view.rightOffset))return false;
    const renderer=this.chart.renderer?.renderer;
    if(!renderer?.applyViewport)return false;
    const added=view.lastTime?this.bars.filter(b=>b.time>view.lastTime).length:0;
    renderer.applyViewport({barSpacing:view.barSpacing,rightOffset:view.rightOffset-added});return true;
  }
  restoreIndicatorLedger(ledger){
    const available=[...this.chart.indicators()];
    for(const entry of ledger?.natives||[]){
      const spec=typeof entry==='string'?{type:entry}:entry;
      const index=available.findIndex(h=>h.nativeType===spec.type);
      const handle=index<0?this.chart.addNativeIndicator(spec.type,{inputs:spec.inputs}):available.splice(index,1)[0];
      if(spec.inputs)handle.setInputs?.(spec.inputs);
      handle.setVisible?.(!spec.hidden);
    }
  }
  setNativeState(state) {
    if (!state || this.destroyed) return this.readyPromise;
    if (!this.initialReady) this.pendingNativeState = velaClone(state);
    else this.restoreNativeState(state);
    return this.readyPromise;
  }
  restoreNativeState(saved) {
    const rebound=this.analysisTools?this.analysisTools.rebindDocument(saved):saved;
    const state = rebound.workspace || rebound;
    if (!state || !Array.isArray(state.charts) || !state.charts.length) return;
    const current = this.workspace.getState();
    const cell = current.charts[0];
    if (!cell) return;
    const previousSuppression = this.suppress;
    this.suppress = true;
    this.restoringState = true;
    try {
      initializeAnimationSettings(saved);
      // Keep the outer card's identity/data authoritative and guarantee an
      // in-place restore, preserving all subscribed chart references.
      this.workspace.applyState({ ...velaClone(state), layout: current.layout, activeCellId: cell.id, charts: [{ ...velaClone(state.charts[0]), rendererConfig:withGlobalAnimations(velaClone(state.charts[0].rendererConfig||{})), id: cell.id, symbol: this.symbol(), provider: 'live', timeframe: velaTimeframe(this.options.timeframe), bars: cell.bars }] });
      this.restoreIndicatorLedger(state.charts[0].indicators);
      const handles = this.chart.indicators();
      const desiredComparisons = (this.options.comparisons || []).map((item) => this.symbol(item.asset));
      const previousComparisons = saved.hostInputs?.comparisons || desiredComparisons;
      const compareSymbols = new Set([...previousComparisons, ...desiredComparisons].map((symbol) => symbol.toLowerCase()));
      this.comparisonHandles = handles.filter((handle) => [HOST_COMPARE,'compare'].includes(handle.nativeType) && compareSymbols.has(String(handle.inputValues().symbol).toLowerCase()));
      this.maHandle = handles.find((handle) => handle.nativeType === 'sma' && Number(handle.inputValues().length) === 20 && handle.inputValues().color === '#d7b275') || null;
      if (this.comparisonHandles.some(handle=>handle.nativeType==='compare')||saved.hostInputs && (JSON.stringify(previousComparisons) !== JSON.stringify(desiredComparisons) || saved.hostInputs.showMA !== Boolean(this.options.showMA))) {
        this.workspace.active.history.silently(() => this.applyStudies());
      }
      const range = saved.visibleRange;
      if (!this.restoreViewport(saved.viewport) && range && Number.isFinite(range.from) && Number.isFinite(range.to) && range.from < range.to) {
        this.chart.setVisibleRange(range);
      }
      this.applyTheme();this.applyInteractionSettings();this.syncComparisonScale();this.notifyComparison();
      const restoredDrawings = this.getUserDrawings();
      const restoredInds = this.getTechnicalIndicators();
      this.hideDrawings = restoredDrawings.length > 0 && restoredDrawings.every(d => d.visible === false);
      this.lockDrawings = restoredDrawings.length > 0 && restoredDrawings.every(d => d.locked === true);
      this.hideIndicators = restoredInds.length > 0 && restoredInds.every(h => h.visible === false);
      this.mountMergedToolbarActions();
      this.mountTopbarFavorites();
      this.options.magnetMode = this.chart.drawings.getSnapMode();
      this.options.keepDrawing = this.chart.drawings.getStayMode();
    } finally {
      this.suppress = previousSuppression;
      this.restoringState = false;
    }
  }
  applyInteractionSettings() { if(this.interactionBinding)this.interactionBinding.apply();else applyChartInteraction(this.chart); }
  applyTheme() {
    if(this.destroyed)return;
    const theme=getChartTheme();
    this.workspace.setTheme?.(theme);
    this.chart.renderer.applyConfig?.({layout:{background:theme.background,textColor:theme.textColor},grid:{vertLines:{color:theme.gridColor},horzLines:{color:theme.gridColor}},candles:{upColor:theme.upColor,downColor:theme.downColor}});
  }
  setVisibleBars(count = 'all') {
    if (count !== 'all' && (!Number.isFinite(Number(count)) || Number(count) < 1)) return;
    this.visibleBars = count;
    if (!this.bars.length) return;
    const first=count==='all'?0:Math.max(0,this.bars.length-Math.round(Number(count)));
    const range={from:this.bars[first].time,to:this.bars.at(-1).time};
    if(count==='all')this.chart.setVisibleRangePreset('ALL');else this.chart.setVisibleRange(range);
  }
  resetView() { this.chart.renderer.set('autoScale', true); this.setVisibleBars(100); }
  cancelDrawing() { this.chart.drawings.setTool(null); this.chart.drawings.setMode(null); }
  clearDrawings() { this.chart.drawings.clear(); }
  undo() { this.workspace.active.history.undo(); }
  redo() { this.workspace.active.history.redo(); }
  canUndo() { return this.workspace.active.history.canUndo; }
  canRedo() { return this.workspace.active.history.canRedo; }
  setCrosshairTime(time) {
    const millis = velaFinite(time) ? Number(time) * 1000 : null;
    const range = this.chart.getVisibleRange();
    this.chart.renderer.setExternalCrosshair(millis !== null && range && millis >= range.from && millis <= range.to ? millis : null);
  }
  setCrosshair(x) {
    const range = this.chart.getVisibleRange();
    this.setCrosshairTime(x === null || !range ? null : (range.from + Number(x) * (range.to - range.from)) / 1000);
  }

  getDrawings() { return this.chart.drawings.toJSON(); }
  getDrawingList() { return this.chart.drawings.all(); }
  setDrawings(value) {
    if(this.analysisTools)value=this.analysisTools.rebindDocument(value);
    const previous = this.suppress;
    this.suppress = true;
    if (value?.version === 1 && Array.isArray(value.drawings)) this.chart.drawings.fromJSON(value);
    else if (Array.isArray(value) && value.some((item) => Array.isArray(item.anchors))) this.chart.drawings.fromJSON({ version: 1, drawings: value });
    else {
      this.chart.drawings.fromJSON({ version: 1, drawings: [] });
      for (const item of Array.isArray(value) ? value : []) {
        if (!Array.isArray(item?.points)) continue;
        const type = VELA_ALIASES[item.type] || item.type;
        const init = { anchors: item.points.map((point) => ({ time: Number(point.time) * 1000, price: Number(point.price) })).filter((point) => Number.isFinite(point.time) && Number.isFinite(point.price)), style: this.nativeStyle(item.style), locked: Boolean(item.locked), visible: !item.hidden, props: { name: item.name || '' } };
        if (item.text) init.text = { value: String(item.text), size: 'normal', hAlign: 'left', vAlign: 'center' };
        if (init.anchors.length) this.chart.drawings.add(type === 'measure' ? 'infoline' : type, init);
      }
      const migrated = this.chart.drawings.toJSON();
      this.chart.drawings.fromJSON(migrated);
    }
    this.suppress = previous;
  }
  getSelectedDrawing() { return this.chart.drawings.all().find((drawing) => drawing.id === this.selectedId) || null; }
  selectDrawing(id) { this.chart.drawings.select(id); return this.getSelectedDrawing(); }
  notifySelection() {
    const drawing = this.getSelectedDrawing();
    this.options.onSelection?.(drawing);
    if (this.options.onSelect !== this.options.onSelection) this.options.onSelect?.(drawing);
  }
  updateDrawing(id, patch) {
    const native = { ...patch };
    if (patch.style) native.style = this.nativeStyle({ ...this.getDrawingList().find((drawing) => drawing.id === id)?.style, ...patch.style });
    if (patch.hidden !== undefined) { native.visible = !patch.hidden; delete native.hidden; }
    if (patch.points) { native.anchors = patch.points.map((point) => ({ time: Number(point.time) * 1000, price: Number(point.price) })); delete native.points; }
    if (typeof patch.text === 'string') native.text = { value: patch.text, size: 'normal', hAlign: 'left', vAlign: 'center' };
    if (patch.name !== undefined) { native.props = { ...this.getDrawingList().find((drawing) => drawing.id === id)?.props, name: String(patch.name) }; delete native.name; }
    this.chart.drawings.update(id, native);
    return true;
  }
  deleteDrawing(id = this.selectedId) { if (id) this.chart.drawings.remove(id); }
  duplicateDrawing(id = this.selectedId) { if (id) this.chart.drawings.clone(id); return this.selectedId; }
  toggleDrawingLock(id = this.selectedId) { const item = this.getDrawingList().find((drawing) => drawing.id === id); if (item) this.chart.drawings.lock(id, !item.locked); }
  toggleDrawingHidden(id = this.selectedId) { const item = this.getDrawingList().find((drawing) => drawing.id === id); if (item) this.chart.drawings.show(id, !item.visible); }
  openDrawingSettings(id = this.selectedId) { if (id) this.chart.drawings.openSettings(id); }
  openObjectTree(open = true) { this.workspace.context().togglePanel('objects', open); }
  getToolCatalog() { return globalThis.Vela.drawingTypes(this.chart.i18n); }
  nativeStyle(style = {}) {
    return { lineColor: style.color || style.lineColor || '#8b9cff', lineWidth: style.lineWidth || 1.5, lineStyle: style.lineStyle || 'solid', fillColor: style.color || style.fillColor || '#8b9cff', fillOpacity: style.fillOpacity ?? .08 };
  }
  getUserDrawings() {
    return this.getDrawingList().filter(d => d && d.type !== 'pricealert');
  }
  getTechnicalIndicators() {
    return (this.chart.indicators?.() || []).filter(h => h && h.nativeType && h.nativeType !== HOST_COMPARE && h.nativeType !== 'compare');
  }
  syncLockDrawingsButton() {
    const btn = this.container.querySelector('.vela-ws-toolbar [data-host-dtb="lock-drawings"]');
    if (!btn) return;
    btn.dataset.active = this.lockDrawings ? '1' : '0';
    btn.title = this.lockDrawings ? '解锁全部绘图 (⌥L)' : '锁定全部绘图 (⌥L)';
    btn.setAttribute('aria-label', btn.title);
    const hit = btn.querySelector('.vela-dtb-hit');
    if (hit) hit.innerHTML = this.lockDrawings
      ? '<svg viewBox="0 0 16 16" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.5"/><path d="M5.2 7V5.1a2.8 2.8 0 0 1 5.6 0V7"/><circle cx="8" cy="10.4" r="0.9" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 16 16" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.5"/><path d="M5.2 7V5.1a2.8 2.8 0 0 1 5.3-1.3"/></svg>';
  }
  toggleLockDrawings(forceState) {
    if (this.destroyed || !this.initialReady) return this.lockDrawings;
    const entries = this.getUserDrawings();
    const next = typeof forceState === 'boolean' ? forceState : !this.lockDrawings;
    const prevSuppress = this.suppress;
    this.suppress = true;
    try {
      if (next) {
        this.setAllFlag('locked', true, this.lockedBefore);
      } else if (this.lockedBefore.size) {
        this.setAllFlag('locked', false, this.lockedBefore);
      } else {
        const toUnlock = entries.filter(item => item.locked === true);
        if (toUnlock.length) this.chart.drawings.updateMany(toUnlock.map(item => ({ id: item.id, patch: { locked: false } })));
      }
      this.lockDrawings = next;
      this.syncLockDrawingsButton();
    } finally {
      this.suppress = prevSuppress;
    }
    this.options.onDrawing?.();
    this.scheduleStateChange();
    this.options.onLockDrawingsChange?.(this.lockDrawings, entries.length);
    return this.lockDrawings;
  }
  syncHideDrawingsButton() {
    const btn = this.container.querySelector('.vela-ws-toolbar [data-host-dtb="hide-drawings"]');
    if (!btn) return;
    const active = this.hideDrawings || this.hideIndicators;
    btn.dataset.active = active ? '1' : '0';
    btn.title = this.hideDrawings ? '显示全部绘图 (⌥H)' : '隐藏全部绘图 (⌥H)';
    btn.setAttribute('aria-label', btn.title);
    const hit = btn.querySelector('.vela-dtb-hit');
    if (hit) hit.innerHTML = active
      ? '<svg viewBox="0 0 16 16" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.5-5.4 6.5-5.4S14.5 8 14.5 8 12 13.4 8 13.4 1.5 8 1.5 8z" opacity=".45"/><path d="m3 13 10-10"/></svg>'
      : '<svg viewBox="0 0 16 16" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.5-5.4 6.5-5.4S14.5 8 14.5 8 12 13.4 8 13.4 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/></svg>';
  }
  toggleHideDrawings(forceState, { notify = true } = {}) {
    if (this.destroyed || !this.initialReady) return this.hideDrawings;
    const entries = this.getUserDrawings();
    const next = typeof forceState === 'boolean' ? forceState : !this.hideDrawings;
    const prevSuppress = this.suppress;
    this.suppress = true;
    try {
      if (next) {
        this.setAllFlag('visible', false, this.hiddenBefore);
      } else if (this.hiddenBefore.size) {
        this.setAllFlag('visible', true, this.hiddenBefore);
      } else {
        const toShow = entries.filter(item => item.visible === false);
        if (toShow.length) this.chart.drawings.updateMany(toShow.map(item => ({ id: item.id, patch: { visible: true } })));
      }
      this.hideDrawings = next;
      this.syncHideDrawingsButton();
    } finally {
      this.suppress = prevSuppress;
    }
    this.options.onDrawing?.();
    this.scheduleStateChange();
    if (notify) this.options.onHideDrawingsChange?.(this.hideDrawings, entries.length);
    return this.hideDrawings;
  }
  toggleHideIndicators(forceState, { notify = true } = {}) {
    if (this.destroyed || !this.initialReady) return this.hideIndicators;
    const inds = this.getTechnicalIndicators();
    const next = typeof forceState === 'boolean' ? forceState : !this.hideIndicators;
    for (const h of inds) h.setVisible?.(!next);
    this.hideIndicators = next;
    this.syncHideDrawingsButton();
    this.scheduleStateChange();
    if (notify) this.options.onHideIndicatorsChange?.(this.hideIndicators, inds.length);
    return this.hideIndicators;
  }
  removeDrawings({ includeLocked = readRemoveLockedPref() } = {}) {
    if (this.destroyed || !this.initialReady) return 0;
    const all = this.getUserDrawings();
    const targets = includeLocked ? all : all.filter(d => !d.locked);
    if (!targets.length) return 0;
    const prevSuppress = this.suppress;
    this.suppress = true;
    try {
      for (const d of targets) {
        if (d.locked) this.chart.drawings.lock?.(d.id, false);
        this.chart.drawings.remove(d.id);
        this.hiddenBefore.delete(d.id);
        this.lockedBefore.delete(d.id);
      }
      const rest = this.getUserDrawings();
      this.hideDrawings = rest.length > 0 && rest.every(d => d.visible === false);
      this.lockDrawings = rest.length > 0 && rest.every(d => d.locked === true);
      this.syncHideDrawingsButton();
      this.syncLockDrawingsButton();
    } finally {
      this.suppress = prevSuppress;
    }
    this.options.onDrawing?.();
    this.scheduleStateChange();
    return targets.length;
  }
  removeIndicators() {
    if (this.destroyed || !this.initialReady) return 0;
    const inds = this.getTechnicalIndicators();
    if (!inds.length) return 0;
    for (const h of inds) h.remove?.();
    this.maHandle = null;
    this.options.showMA = false;
    this.hideIndicators = false;
    this.syncHideDrawingsButton();
    this.renderTopbarFavorites();
    this.scheduleStateChange();
    this.options.onIndicatorsChange?.({ removed: inds.length, showMA: false });
    return inds.length;
  }
  openDtbPopover(kind, anchorEl, arrowBtn, buildMenu) {
    const existing = document.querySelector('.vela-tv-dtb-menu');
    const same = existing && existing.dataset.menuKind === kind && existing._anchor === anchorEl;
    closeDtbMenu();
    if (same || this.destroyed) return;
    const menu = document.createElement('div');
    menu.className = 'vela-tv-dtb-menu';
    menu.dataset.menuKind = kind;
    menu._anchor = anchorEl;
    menu.setAttribute('role', 'menu');
    const onOutside = (ev) => { if (!menu.contains(ev.target) && !anchorEl.contains(ev.target)) closeDtbMenu(); };
    const onEsc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeDtbMenu(); } };
    menu._cleanup = () => { document.removeEventListener('pointerdown', onOutside, true); document.removeEventListener('keydown', onEsc, true); };
    buildMenu(menu);
    document.body.appendChild(menu);
    arrowBtn?.classList.add('open');
    const ar = anchorEl.getBoundingClientRect();
    const mw = menu.offsetWidth || 236, mh = menu.offsetHeight || 170;
    const left = Math.max(8, Math.min(ar.right + 6, window.innerWidth - mw - 8));
    const top = Math.max(8, Math.min(ar.top - 4, window.innerHeight - mh - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEsc, true);
  }
  openHideMenu(anchorEl, arrowBtn) {
    this.openDtbPopover('hide', anchorEl, arrowBtn, (menu) => {
      const dCount = this.getUserDrawings().length;
      const iCount = this.getTechnicalIndicators().length;
      const bothHidden = this.hideDrawings && this.hideIndicators;
      const addItem = (label, disabled, onClick) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'vela-tv-dtb-item'; b.disabled = disabled;
        b.textContent = label;
        b.addEventListener('click', (e) => { e.stopPropagation(); closeDtbMenu(); onClick(); });
        menu.appendChild(b);
      };
      addItem(this.hideDrawings ? `显示 ${dCount} 个绘图` : `隐藏 ${dCount} 个绘图`, dCount === 0, () => this.toggleHideDrawings());
      addItem(this.hideIndicators ? `显示 ${iCount} 个指标` : `隐藏 ${iCount} 个指标`, iCount === 0, () => this.toggleHideIndicators());
      addItem(bothHidden ? '显示绘图和指标' : '隐藏绘图和指标', dCount + iCount === 0, () => {
        const next = !bothHidden;
        if (dCount) this.toggleHideDrawings(next, { notify: false });
        if (iCount) this.toggleHideIndicators(next, { notify: false });
        this.options.onRemoveObjectsChange?.(next ? `已隐藏 ${dCount} 个绘图和 ${iCount} 个指标` : `已显示 ${dCount} 个绘图和 ${iCount} 个指标`);
      });
    });
  }
  openRemoveMenu(anchorEl, arrowBtn) {
    this.openDtbPopover('remove', anchorEl, arrowBtn, (menu) => {
      const renderItems = () => {
        const includeLocked = readRemoveLockedPref();
        const allDrawings = this.getUserDrawings();
        const lockedCount = allDrawings.filter(d => d.locked).length;
        const dCount = includeLocked ? allDrawings.length : (allDrawings.length - lockedCount);
        const iCount = this.getTechnicalIndicators().length;
        menu.replaceChildren();
        const addItem = (label, disabled, title, onClick) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'vela-tv-dtb-item'; b.disabled = disabled;
          if (title) b.title = title;
          b.textContent = label;
          b.addEventListener('click', (e) => { e.stopPropagation(); closeDtbMenu(); onClick(); });
          menu.appendChild(b);
        };
        const lockHint = !includeLocked && lockedCount > 0 ? `已跳过 ${lockedCount} 个已锁定的绘图` : '';
        addItem(`移除${dCount}个绘图`, dCount === 0, lockHint, () => {
          const n = this.removeDrawings({ includeLocked });
          this.options.onRemoveObjectsChange?.(n ? `已移除 ${n} 个绘图` : '没有可移除的绘图');
        });
        addItem(`移除${iCount}个指标`, iCount === 0, '', () => {
          const m = this.removeIndicators();
          this.options.onRemoveObjectsChange?.(m ? `已移除 ${m} 个指标` : '当前图表暂无指标');
        });
        addItem(`移除${dCount}个绘图和${iCount}个指标`, dCount + iCount === 0, lockHint, () => {
          const n = this.removeDrawings({ includeLocked });
          const m = this.removeIndicators();
          this.options.onRemoveObjectsChange?.(n + m ? `已移除 ${n} 个绘图和 ${m} 个指标` : '没有可移除的对象');
        });
        const sep = document.createElement('div'); sep.className = 'vela-tv-dtb-sep'; menu.appendChild(sep);
        const row = document.createElement('label'); row.className = 'vela-tv-dtb-toggle-row';
        const lbl = document.createElement('span'); lbl.textContent = '始终删除锁定的绘图';
        const sw = document.createElement('span'); sw.className = 'vela-tv-switch';
        const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = includeLocked;
        const track = document.createElement('span'); track.className = 'vela-tv-switch-track';
        chk.addEventListener('change', (e) => {
          e.stopPropagation();
          writeRemoveLockedPref(chk.checked);
          renderItems();
        });
        row.addEventListener('click', (e) => e.stopPropagation());
        sw.append(chk, track);
        row.append(lbl, sw);
        menu.appendChild(row);
      };
      renderItems();
    });
  }
  mountMergedToolbarActions() {
    if (this.destroyed) return;
    const dtb = this.container.querySelector('.vela-ws-toolbar .vela-dtb');
    if (!dtb || dtb.querySelector('[data-host-dtb="lock-drawings"]')) { this.syncLockDrawingsButton(); this.syncHideDrawingsButton(); return; }
    const collapseBtn = dtb.querySelector('.vela-dtb-collapse');
    const sep = document.createElement('div'); sep.className = 'vela-host-dtb-sep';
    const sep2 = document.createElement('div'); sep2.className = 'vela-host-dtb-sep';
    const makeBtn = (key, title, svg, onClick) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'vela-host-dtb-btn'; b.dataset.hostDtb = key;
      b.title = title; b.setAttribute('aria-label', title);
      b.innerHTML = `<span class="vela-dtb-hit">${svg}</span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); onClick(b); });
      return b;
    };
    const arrowSvg = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 2 3 3-3 3"/></svg>';
    const makeSplitCell = (key, mainBtn, onMenu) => {
      const cell = document.createElement('div');
      cell.className = 'vela-host-dtb-cell'; cell.dataset.hostDtbCell = key;
      const arrow = document.createElement('button');
      arrow.type = 'button'; arrow.className = 'vela-host-dtb-arrow'; arrow.dataset.hostDtbArrow = key;
      arrow.title = '更多选项'; arrow.setAttribute('aria-label', '更多选项');
      arrow.innerHTML = arrowSvg;
      arrow.addEventListener('click', (e) => { e.stopPropagation(); onMenu(cell, arrow); });
      cell.append(mainBtn, arrow);
      return { cell, arrow };
    };
    const lockBtn = makeBtn('lock-drawings', '锁定全部绘图 (⌥L)', '', () => this.toggleLockDrawings());
    const hideBtn = makeBtn('hide-drawings', '隐藏全部绘图 (⌥H)', '', () => this.toggleHideDrawings());
    const { cell: hideCell } = makeSplitCell('hide', hideBtn, (cell, arrow) => this.openHideMenu(cell, arrow));
    let removeArrowRef = null;
    const removeBtn = makeBtn('remove-objects', '移除绘图与指标', '<svg viewBox="0 0 16 16" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.2h11M6 4.2V2.6h4v1.6M4.1 4.2l.7 9.1h6.4l.7-9.1M6.6 6.8v4.3M9.4 6.8v4.3"/></svg>', () => this.openRemoveMenu(removeCell, removeArrowRef));
    const { cell: removeCell, arrow: removeArrow } = makeSplitCell('remove', removeBtn, (cell, arrow) => this.openRemoveMenu(cell, arrow));
    removeArrowRef = removeArrow;
    const allBtn = makeBtn('all-tools', '全部绘图工具', '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>', () => document.querySelector('#all-drawing-tools')?.click());
    const objBtn = makeBtn('objects', '绘图对象树', '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/></svg>', () => this.openObjectTree(true));
    const helpBtn = makeBtn('help', '绘图操作说明', '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M12 17h.01"/></svg>', () => document.querySelector('#drawing-help')?.click());
    const nodes = [sep, lockBtn, hideCell, removeCell, sep2, allBtn, objBtn, helpBtn];
    if (collapseBtn) nodes.forEach(n => dtb.insertBefore(n, collapseBtn));
    else nodes.forEach(n => dtb.appendChild(n));
    this.syncLockDrawingsButton();
    this.syncHideDrawingsButton();
  }
  async ensureIndicatorCatalog() {
    if (Array.isArray(this._indCatalog) && this._indCatalog.length) return this._indCatalog;
    const syncList = globalThis.Vela?.nativeIndicatorDescriptors?.(this.chart.i18n);
    if (Array.isArray(syncList) && syncList.length) {
      this._indCatalog = syncList.filter(x => x && x.catalog !== false && x.type !== HOST_COMPARE).map(x => ({ type: x.type, title: typeof x.title === 'string' ? x.title : (globalThis.Vela?.msg?.(this.chart.i18n, x.title) || x.type) }));
    }
    try {
      const list = await this.chart.availableNativeIndicators?.();
      if (Array.isArray(list) && list.length) this._indCatalog = list.filter(x => x && x.type !== HOST_COMPARE);
    } catch {}
    return this._indCatalog || [];
  }
  syncFavoritesFromStorage(nextTools) {
    if (this.destroyed || !this.initialReady) return;
    const tools = Array.isArray(nextTools) ? nextTools : (readSavedList(FAV_TOOLS_KEY) || []);
    if (typeof this.chart.drawings?.setFavorites === 'function') {
      this.suppressFavSync = true;
      try { this.chart.drawings.setFavorites(tools); } finally { this.suppressFavSync = false; }
    }
    this.renderTopbarFavorites();
  }
  mountTopbarFavorites() {
    if (this.destroyed) return;
    const topbar = this.container.querySelector('.vela-widget-topbar');
    if (!topbar) return;
    let strip = topbar.querySelector('.vela-fav-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.className = 'vela-fav-strip';
      strip.setAttribute('role', 'toolbar');
      strip.setAttribute('aria-label', '收藏快捷栏');
      const rightHost = topbar.querySelector('.vela-topbar-right');
      if (rightHost) topbar.insertBefore(strip, rightHost);
      else topbar.appendChild(strip);
    }
    this.mountFloatingFavBar();
    void this.ensureIndicatorCatalog().then(() => { if (!this.destroyed) this.renderTopbarFavorites(); });
    this.renderTopbarFavorites();
  }
  mountFloatingFavBar() {
    if (this.destroyed) return;
    const host = this.container.closest('.chart-card') || this.container;
    if (!host) return;
    let bar = host.querySelector('.vela-tv-favbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'vela-tv-favbar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', '收藏画图工具栏');
      const grip = document.createElement('div');
      grip.className = 'vela-tv-favbar-grip';
      grip.setAttribute('aria-label', '按住拖动工具栏位置');
      grip.dataset.tipTitle = '收藏画图工具栏';
      grip.dataset.tipCat = '拖动';
      grip.dataset.tipSub = '按住拖动整条工具栏位置';
      grip.innerHTML = '<svg viewBox="0 0 12 16" fill="currentColor" stroke="none"><circle cx="3.5" cy="3.5" r="1.15"/><circle cx="8.5" cy="3.5" r="1.15"/><circle cx="3.5" cy="8" r="1.15"/><circle cx="8.5" cy="8" r="1.15"/><circle cx="3.5" cy="12.5" r="1.15"/><circle cx="8.5" cy="12.5" r="1.15"/></svg>';
      const items = document.createElement('div');
      items.className = 'vela-tv-favbar-items';
      bar.append(grip, items);
      host.appendChild(bar);
    }
    this._favBarEl = bar;
    if (!bar.dataset.favBarBound) {
      bar.dataset.favBarBound = '1';
      this.bindFloatingFavBarDrag(bar);
      const onResize = () => this.applyFavBarPos();
      const onSyncPos = (ev) => { if (ev?.detail) this.applyFavBarPos(ev.detail); };
      window.addEventListener('resize', onResize);
      window.addEventListener('guanlan:favbar-pos', onSyncPos);
      this.unsubs.push(() => {
        window.removeEventListener('resize', onResize);
        window.removeEventListener('guanlan:favbar-pos', onSyncPos);
      });
    }
    this.applyFavBarPos();
  }
  applyFavBarPos(pos) {
    const bar = this._favBarEl;
    if (!bar || this.destroyed) return;
    let p = pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) ? pos : readFavBarPos();
    if (!p) {
      const tr = this.container.querySelector('.vela-widget-topbar')?.getBoundingClientRect();
      p = { x: Math.round(tr ? tr.left + 150 : 220), y: Math.round(tr ? tr.top + 2 : 84) };
    }
    const w = bar.offsetWidth || 240;
    const h = bar.offsetHeight || 40;
    const maxX = Math.max(6, window.innerWidth - w - 6);
    const maxY = Math.max(6, window.innerHeight - h - 6);
    const x = Math.round(Math.max(6, Math.min(maxX, p.x)));
    const y = Math.round(Math.max(6, Math.min(maxY, p.y)));
    bar.style.left = `${x}px`;
    bar.style.top = `${y}px`;
  }
  bindFloatingFavBarDrag(bar) {
    bar.addEventListener('dragstart', (e) => e.preventDefault());
    let drag = null, tipEl = null, tipTimer = 0, tipVisible = false;
    const hideTip = () => {
      if (tipTimer) { clearTimeout(tipTimer); tipTimer = 0; }
      tipVisible = false;
      if (tipEl) tipEl.classList.remove('show');
    };
    const showTip = (targetEl) => {
      if (this.destroyed || !targetEl || !bar.contains(targetEl)) return;
      const title = targetEl.dataset.tipTitle;
      if (!title) return;
      if (!tipEl || !tipEl.isConnected) {
        tipEl = document.createElement('div');
        tipEl.className = 'vela-tv-fav-tip';
        const head = document.createElement('div'); head.className = 'vela-tv-fav-tip-head';
        const titleSpan = document.createElement('span'); titleSpan.className = 'vela-tv-fav-tip-title';
        const catSpan = document.createElement('span'); catSpan.className = 'vela-tv-fav-tip-cat';
        const subDiv = document.createElement('div'); subDiv.className = 'vela-tv-fav-tip-sub';
        head.append(titleSpan, catSpan);
        tipEl.append(head, subDiv);
        document.body.appendChild(tipEl);
      }
      const tSpan = tipEl.querySelector('.vela-tv-fav-tip-title');
      const cSpan = tipEl.querySelector('.vela-tv-fav-tip-cat');
      const sDiv = tipEl.querySelector('.vela-tv-fav-tip-sub');
      tSpan.textContent = title;
      const cat = targetEl.dataset.tipCat || '';
      cSpan.textContent = cat; cSpan.hidden = !cat;
      const sub = targetEl.dataset.tipSub || '';
      sDiv.textContent = sub; sDiv.hidden = !sub;
      const r = targetEl.getBoundingClientRect();
      const tw = tipEl.offsetWidth || 160;
      const th = tipEl.offsetHeight || 42;
      const left = Math.round(Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)));
      let top = Math.round(r.bottom + 8);
      if (top + th > window.innerHeight - 8) top = Math.round(Math.max(8, r.top - th - 8));
      tipEl.style.left = `${left}px`;
      tipEl.style.top = `${top}px`;
      tipEl.classList.add('show');
      tipVisible = true;
    };
    bar.addEventListener('pointerover', (e) => {
      if (this.destroyed || (drag && (drag.active || drag.mode === 'move'))) return;
      const tipTarget = e.target?.closest?.('[data-tip-title]');
      if (!tipTarget || !bar.contains(tipTarget)) return;
      if (tipTimer) { clearTimeout(tipTimer); tipTimer = 0; }
      if (tipVisible) { showTip(tipTarget); return; }
      tipTimer = setTimeout(() => {
        tipTimer = 0;
        if (!this.destroyed && !(drag && (drag.active || drag.mode === 'move'))) showTip(tipTarget);
      }, 100);
    });
    bar.addEventListener('pointerout', (e) => {
      const next = e.relatedTarget?.closest?.('[data-tip-title]');
      if (!next || !bar.contains(next)) hideTip();
    });
    bar.addEventListener('pointerleave', hideTip);
    const clearIndicators = () => {
      bar.classList.remove('is-moving');
      bar.querySelectorAll('.vela-tv-favbar-btn').forEach(el => el.classList.remove('fav-dragging', 'fav-drop-left', 'fav-drop-right'));
    };
    const updateSortTarget = (clientX, clientY) => {
      if (!drag || drag.mode !== 'sort' || !drag.active) return;
      if (drag.ghost) {
        drag.ghost.style.left = `${Math.round(clientX - drag.offsetX)}px`;
        drag.ghost.style.top = `${Math.round(clientY - drag.offsetY)}px`;
      }
      const itemsBox = bar.querySelector('.vela-tv-favbar-items');
      if (!itemsBox) return;
      const sr = itemsBox.getBoundingClientRect();
      if (clientX < sr.left + 24) itemsBox.scrollLeft -= 8;
      else if (clientX > sr.right - 24) itemsBox.scrollLeft += 8;
      itemsBox.querySelectorAll('.vela-tv-favbar-btn').forEach(el => el.classList.remove('fav-drop-left', 'fav-drop-right'));
      const peers = [...itemsBox.querySelectorAll('.vela-tv-favbar-btn[data-fav-type]')].filter(el => el.dataset.favType !== drag.favType);
      if (!peers.length) { drag.target = null; return; }
      let bestEl = null; let bestDist = Infinity; let bestPos = 'before';
      for (const el of peers) {
        const r = el.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        const d = Math.abs(clientX - mid);
        if (d < bestDist) { bestDist = d; bestEl = el; bestPos = clientX < mid ? 'before' : 'after'; }
      }
      if (bestEl) {
        bestEl.classList.add(bestPos === 'before' ? 'fav-drop-left' : 'fav-drop-right');
        drag.target = { type: bestEl.dataset.favType, pos: bestPos };
      }
    };
    const finish = (commit) => {
      const st = drag;
      if (!st) return;
      drag = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKey);
      if (st.ghost) st.ghost.remove();
      clearIndicators();
      if (st.mode === 'move') {
        if (commit && st.moved && st.lastPos && !this.destroyed) {
          writeFavBarPos(st.lastPos);
          window.dispatchEvent(new CustomEvent('guanlan:favbar-pos', { detail: st.lastPos }));
        } else if (!commit && st.origPos && !this.destroyed) {
          this.applyFavBarPos(st.origPos);
        }
        return;
      }
      if (st.active) bar._suppressClickUntil = Date.now() + 300;
      if (!commit || !st.active || !st.target || this.destroyed) return;
      const liveTools = typeof this.chart.drawings?.favorites === 'function' ? this.chart.drawings.favorites() : [];
      const curList = mergeOrdered(readSavedList(FAV_TOOLS_KEY), liveTools);
      const next = curList.filter(x => x !== st.favType);
      let idx = next.indexOf(st.target.type);
      if (idx === -1) return;
      if (st.target.pos === 'after') idx += 1;
      next.splice(idx, 0, st.favType);
      writeSavedList(FAV_TOOLS_KEY, next);
      this.options.onFavoritesChange?.(next);
      this.renderFloatingFavBar();
    };
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (this.destroyed) { finish(false); return; }
      if (drag.mode === 'move') {
        e.preventDefault();
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.hypot(dx, dy) > 1) drag.moved = true;
        this.applyFavBarPos({ x: drag.origPos.x + dx, y: drag.origPos.y + dy });
        drag.lastPos = { x: parseFloat(bar.style.left) || drag.origPos.x, y: parseFloat(bar.style.top) || drag.origPos.y };
        return;
      }
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 6) return;
        drag.active = true;
        bar._suppressClickUntil = Date.now() + 300;
        closeFavPopover();
        drag.btn.classList.add('fav-dragging');
        const ghost = drag.btn.cloneNode(true);
        ghost.className = 'vela-tv-fav-ghost';
        document.body.appendChild(ghost);
        drag.ghost = ghost;
      }
      e.preventDefault();
      updateSortTarget(e.clientX, e.clientY);
    };
    const onUp = (e) => { if (!drag || e.pointerId !== drag.pointerId) return; finish(true); };
    const onCancel = () => finish(false);
    const onKey = (e) => { if (e.key === 'Escape') finish(false); };
    bar.addEventListener('pointerdown', (e) => {
      hideTip();
      e.stopPropagation();
      if (this.destroyed || e.button !== 0) return;
      const grip = e.target?.closest?.('.vela-tv-favbar-grip');
      if (grip && bar.contains(grip)) {
        e.preventDefault();
        finish(false);
        const rect = bar.getBoundingClientRect();
        const origPos = { x: Number.isFinite(parseFloat(bar.style.left)) ? parseFloat(bar.style.left) : rect.left, y: Number.isFinite(parseFloat(bar.style.top)) ? parseFloat(bar.style.top) : rect.top };
        bar.classList.add('is-moving');
        drag = { mode: 'move', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, origPos, lastPos: origPos, moved: false };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
        window.addEventListener('blur', onCancel);
        window.addEventListener('keydown', onKey);
        return;
      }
      const btn = e.target?.closest?.('.vela-tv-favbar-btn[data-fav-type]');
      if (!btn || !bar.contains(btn)) return;
      finish(false);
      const r = btn.getBoundingClientRect();
      drag = {
        mode: 'sort', pointerId: e.pointerId, favType: btn.dataset.favType, btn,
        startX: e.clientX, startY: e.clientY,
        offsetX: e.clientX - r.left, offsetY: e.clientY - r.top,
        active: false, ghost: null, target: null,
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onCancel);
      window.addEventListener('keydown', onKey);
    });
    this.unsubs.push(() => { hideTip(); tipEl?.remove(); tipEl = null; finish(false); });
  }
  renderFloatingFavBar() {
    if (this.destroyed) return;
    const bar = this._favBarEl;
    if (!bar) return;
    const itemsBox = bar.querySelector('.vela-tv-favbar-items');
    if (!itemsBox) return;
    const toolCatalog = globalThis.Vela?.drawingTypes?.(this.chart.i18n) || [];
    const toolByType = new Map(toolCatalog.map(t => [t.type, t]));
    const liveTools = typeof this.chart.drawings?.favorites === 'function' ? this.chart.drawings.favorites() : [];
    const favTools = mergeOrdered(readSavedList(FAV_TOOLS_KEY), liveTools);
    if (!favTools.length) {
      bar.hidden = true;
      itemsBox.replaceChildren();
      return;
    }
    bar.hidden = false;
    const activeTool = this.chart.drawings?.getTool?.();
    itemsBox.replaceChildren();
    for (const type of favTools) {
      const meta = toolByType.get(type);
      const catMeta = TOOL_META_BY_TYPE.get(type);
      const label = catMeta?.labelZh || meta?.label || type;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vela-tv-favbar-btn${activeTool === type ? ' active' : ''}`;
      btn.dataset.favType = type;
      btn.dataset.tipTitle = label;
      if (catMeta?.groupZh) btn.dataset.tipCat = catMeta.groupZh;
      btn.dataset.tipSub = '左键切换 · 拖动排序 · 右键取消收藏';
      btn.setAttribute('aria-label', label);
      btn.innerHTML = meta?.icon || '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 2.2l1.75 3.55 3.9.55-2.8 2.75.65 3.9L8 11.1l-3.5 1.85.65-3.9-2.8-2.75 3.9-.55z"/></svg>';
      btn.addEventListener('click', (e) => {
        if (Date.now() < (bar._suppressClickUntil || 0)) { e.preventDefault(); e.stopPropagation(); return; }
        e.stopPropagation();
        const cur = this.chart.drawings.getTool();
        this.chart.drawings.setMode(null);
        this.chart.drawings.setTool(cur === type ? null : type);
      });
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); this.chart.drawings.setFavorite(type, false); });
      itemsBox.appendChild(btn);
    }
    this.applyFavBarPos();
  }
  renderTopbarFavorites() {
    if (this.destroyed) return;
    const strip = this.container.querySelector('.vela-widget-topbar .vela-fav-strip');
    if (strip) {
      const favInds = readSavedList(FAV_INDS_KEY) || [];
      const indByType = new Map((this._indCatalog || []).map(x => [x.type, x]));
      const activeIndSet = new Set((this.chart.indicators?.() || []).map(h => h.nativeType).filter(Boolean));
      strip.replaceChildren();
      const indSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19h18M5 15V9m5 6V5m5 9v-3m5 4V3M3 15l5-3 5 1 8-8"/></svg>';
      for (const type of favInds) {
        const meta = indByType.get(type);
        const title = meta?.title || type.toUpperCase();
        const on = activeIndSet.has(type);
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = `vela-fav-chip${on ? ' active' : ''}`;
        btn.title = `${title}（左键${on ? '移除' : '添加'}指标 · 右键取消收藏）`;
        const ic = document.createElement('span'); ic.className = 'vela-fav-icon'; ic.innerHTML = indSvg;
        const txt = document.createElement('span'); txt.textContent = title;
        btn.append(ic, txt);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const hits = (this.chart.indicators() || []).filter(h => h.nativeType === type);
          if (hits.length) hits.forEach(h => h.remove());
          else this.chart.addNativeIndicator(type);
          this.renderTopbarFavorites();
          this.scheduleStateChange();
        });
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault(); e.stopPropagation();
          const next = (readSavedList(FAV_INDS_KEY) || []).filter(x => x !== type);
          writeSavedList(FAV_INDS_KEY, next);
          this.options.onFavoritesChange?.(mergeOrdered(readSavedList(FAV_TOOLS_KEY), this.chart.drawings?.favorites?.() || []));
          this.renderTopbarFavorites();
        });
        strip.appendChild(btn);
      }
      const favTools = this.chart.drawings?.favorites?.() || [];
      const mgr = document.createElement('button');
      mgr.type = 'button'; mgr.className = 'vela-fav-manage-btn';
      mgr.title = '管理收藏的常用指标与画图工具';
      mgr.textContent = (favTools.length || favInds.length) ? '★ 收藏' : '＋ 收藏指标/工具';
      mgr.addEventListener('click', (e) => { e.stopPropagation(); void this.openFavoritesPopover(mgr); });
      strip.appendChild(mgr);
    }
    this.renderFloatingFavBar();
  }
  async openFavoritesPopover(anchor) {
    const wasOpen = document.querySelector('.vela-fav-popover');
    closeFavPopover();
    if (wasOpen && wasOpen._anchor === anchor) return;
    const inds = await this.ensureIndicatorCatalog();
    if (this.destroyed) return;
    const tools = (globalThis.Vela?.drawingTypes?.(this.chart.i18n) || []).filter(t => t && t.type);
    const pop = document.createElement('div');
    pop.className = 'vela-fav-popover'; pop._anchor = anchor;
    const head = document.createElement('div'); head.className = 'vela-fav-pop-head';
    const search = document.createElement('input'); search.type = 'search'; search.placeholder = '搜索指标或画图工具…';
    head.appendChild(search);
    const body = document.createElement('div'); body.className = 'vela-fav-pop-body';
    const renderBody = () => {
      const q = search.value.trim().toLowerCase();
      const favTools = new Set(this.chart.drawings?.favorites?.() || []);
      const favInds = new Set(readSavedList(FAV_INDS_KEY) || []);
      body.replaceChildren();
      const mInds = inds.filter(x => !q || String(x.title || '').toLowerCase().includes(q) || String(x.type || '').toLowerCase().includes(q));
      if (mInds.length) {
        const h1 = document.createElement('div'); h1.className = 'vela-fav-pop-title'; h1.textContent = '技术指标'; body.appendChild(h1);
        for (const item of mInds) {
          const starred = favInds.has(item.type);
          const row = document.createElement('button'); row.type = 'button'; row.className = `vela-fav-pop-row${starred ? ' starred' : ''}`;
          const lbl = document.createElement('span'); lbl.textContent = item.title || item.type;
          const star = document.createElement('span'); star.className = 'vela-fav-star'; star.textContent = starred ? '★' : '☆';
          row.append(lbl, star);
          row.addEventListener('click', (e) => {
            e.stopPropagation();
            const cur = readSavedList(FAV_INDS_KEY) || [];
            const next = cur.includes(item.type) ? cur.filter(x => x !== item.type) : [...cur, item.type];
            writeSavedList(FAV_INDS_KEY, next);
            this.options.onFavoritesChange?.(this.chart.drawings?.favorites?.() || []);
            this.renderTopbarFavorites(); renderBody();
          });
          body.appendChild(row);
        }
      }
      const mTools = tools.filter(t => !q || String(t.label || '').toLowerCase().includes(q) || String(t.type || '').toLowerCase().includes(q));
      if (mTools.length) {
        const h2 = document.createElement('div'); h2.className = 'vela-fav-pop-title'; h2.textContent = '画图工具'; body.appendChild(h2);
        for (const item of mTools) {
          const starred = favTools.has(item.type);
          const row = document.createElement('button'); row.type = 'button'; row.className = `vela-fav-pop-row${starred ? ' starred' : ''}`;
          const ic = document.createElement('span'); ic.className = 'vela-fav-icon'; ic.innerHTML = item.icon || '';
          const lbl = document.createElement('span'); lbl.textContent = item.label || item.type;
          const star = document.createElement('span'); star.className = 'vela-fav-star'; star.textContent = starred ? '★' : '☆';
          row.append(ic, lbl, star);
          row.addEventListener('click', (e) => { e.stopPropagation(); this.chart.drawings.setFavorite(item.type, !starred); renderBody(); });
          body.appendChild(row);
        }
      }
    };
    renderBody();
    search.addEventListener('input', renderBody);
    pop.append(head, body);
    document.body.appendChild(pop);
    const ar = anchor.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(ar.left, window.innerWidth - 308))}px`;
    pop.style.top = `${Math.min(ar.bottom + 6, window.innerHeight - 240)}px`;
    const cleanup = () => { closeFavPopover(); document.removeEventListener('pointerdown', onOutside, true); document.removeEventListener('keydown', onEsc, true); };
    const onOutside = (ev) => { if (!pop.contains(ev.target) && ev.target !== anchor) cleanup(); };
    const onEsc = (ev) => { if (ev.key === 'Escape') cleanup(); };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEsc, true);
    setTimeout(() => search.focus(), 10);
  }
  setAllFlag(key, enabled, before) {
    const restrictive = key === 'visible' ? !enabled : enabled;
    const entries = this.getUserDrawings();
    if (restrictive) {
      for (const item of entries) if (!before.has(item.id)) before.set(item.id, item[key]);
      this.chart.drawings.updateMany(entries.map((item) => ({ id: item.id, patch: { [key]: enabled } })));
    } else if (before.size) {
      this.chart.drawings.updateMany(entries.filter((item) => before.has(item.id)).map((item) => ({ id: item.id, patch: { [key]: before.get(item.id) } })));
      before.clear();
    }
  }
}
