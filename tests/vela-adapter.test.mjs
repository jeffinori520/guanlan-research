import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { MultiProviderFeed, DataControl, drawingTypes, createDrawing } from '@luxalgo/vela';
import * as pluginSDK from '@luxalgo/vela/plugin';
import { ChartSurface, createCalendarComparisonIndicator, createCalendarComparisonLayer } from '../prototype/vela-adapter.js';
import { assetFromId, publicAsset } from '../prototype/market-symbols.js';
import { registerExtraDrawingTools } from '../prototype/vela-extra-tools.js';
import { registerContentTools } from '../prototype/vela-content-tools.js';
import { registerAnalysisTools } from '../prototype/vela-analysis-tools.js';
import { registerAlertTool } from '../prototype/vela-alert-tool.js';

registerExtraDrawingTools(); registerContentTools(); registerAnalysisTools(); registerAlertTool();

const clone = (value) => JSON.parse(JSON.stringify(value));
class Events {
  handlers = new Map();
  on(name, fn) { const list = this.handlers.get(name) || []; list.push(fn); this.handlers.set(name, list); return () => this.handlers.set(name, list.filter(item => item !== fn)); }
  emit(name, data) { for (const fn of this.handlers.get(name) || []) fn(data); }
}
class FakeWorkspace extends Events {
  constructor(container, options) {
    super(); this.options = options; this.resizeCount = 0; this.feed = new MultiProviderFeed();
    this.state = { version: 1, layout: '1', charts: [{ id: 'c1', symbol: options.symbol, timeframe: options.timeframe }] };
    const chart = new Events(); this.chart = chart; chart.data = new DataControl(this.feed);
    for (const [key, make] of Object.entries(options.providers)) chart.data.registerProvider(key, make());
    let doc = { version: 1, drawings: [] }, tool = null, mode = null, snap = 'off', stay = false, defaults = {};
    chart.drawings = {
      getTool: () => tool, setTool(type) { tool = type; chart.emit('drawing:tool', { type }); },
      getMode: () => mode, setMode(value) { mode = value; }, getSnapMode: () => snap, setSnapMode(value) { snap = value; chart.emit('drawing:snap', { mode: value }); },
      getStayMode: () => stay, setStayMode(value) { stay = value; chart.emit('drawing:stay', { on: value }); },
      all: () => clone(doc.drawings), toJSON: () => clone(doc), fromJSON(value) { doc = clone(value); },
      add(type, init) { const drawing = createDrawing(type, { ...init, paneId: 'price', id: `d${doc.drawings.length}` }); if (!drawing) return null; doc.drawings.push(drawing.serialize()); chart.emit('drawing:created', { id: drawing.id }); return drawing; },
      select(id) { chart.emit('drawing:selected', { id, ids: id ? [id] : [] }); },
      toolDefaults: () => defaults, setToolDefaults(value) { defaults = value; },
      updateMany(patches) { for (const { id, patch } of patches) this.update(id, patch); },
      update(id, patch) { doc.drawings = doc.drawings.map(item => item.id === id ? { ...item, ...patch } : item); chart.emit('drawing:edited', { id }); },
      lock(id, locked) { this.update(id, { locked: Boolean(locked) }); },
      remove(id) { doc.drawings = doc.drawings.filter(item => item.id !== id); chart.emit('drawing:removed', { id }); },
      clear() { doc.drawings = []; },
    };
    chart.dataBars = options.data; chart.range = options.data.length ? { from: options.data[0].time, to: options.data.at(-1).time } : null;
    chart.handles = []; chart.market = { symbol: options.symbol, timeframe: options.timeframe };
    chart.indicators = () => chart.handles;
    chart.addNativeIndicator = (type, { inputs = {} } = {}) => {
      const handle = { id: `i${Math.random()}`, nativeType: type, visible: true, setVisible(v) { handle.visible = Boolean(v); }, inputValues: () => clone(inputs), setInputs(value){inputs={...inputs,...value};chart.emit('indicator:inputs',{id:handle.id});}, remove() { chart.handles = chart.handles.filter(item => item !== handle);chart.emit('indicator:removed',{id:handle.id}); } };
      chart.handles.push(handle); return handle;
    };
    const features = new Map();
    chart.renderer = { set(key, value) { features.set(key, value); }, get: key => features.get(key), getConfig: () => Object.fromEntries(features), applyConfig(config) { for (const [key, value] of Object.entries(config)) features.set(key, value); }, onCrosshairMove: fn => chart.on('crosshair', fn), setExternalCrosshair(time) { features.set('externalCrosshair', time); } };
    chart.ready = () => chart.data.ready();
    chart.setMarket = async (market) => { chart.market = { ...chart.market, ...market }; chart.dataBars = market.data || chart.dataBars; };
    chart.getVisibleRange = () => clone(chart.range);
    chart.setVisibleRange = (range) => { chart.range = range; chart.emit('viewport:changed', range); };
    chart.setVisibleRangePreset = () => chart.setVisibleRange({ from: chart.dataBars[0].time, to: chart.dataBars.at(-1).time });
    this.active = { history: { silently: fn => fn(), undo() {}, redo() {}, canUndo: false, canRedo: false } };
  }
  resize() { this.resizeCount++; }
  context() { return { togglePanel: (panel, open) => { this.panel = { panel, open }; } }; }
  getState() { return { ...clone(this.state), charts: [{ ...this.state.charts[0], rendererConfig: this.chart.renderer.getConfig(), drawings: this.chart.drawings.toJSON(), indicators: { manifest: [], natives: this.chart.handles.map(handle => ({ type: handle.nativeType, inputs: handle.inputValues() })) } }] }; }
  applyState(state) {
    this.state = clone(state); const cell = state.charts[0];
    this.chart.renderer.applyConfig(cell.rendererConfig || {});
    this.chart.drawings.fromJSON(cell.drawings || { version: 1, drawings: [] });
    this.chart.handles = [];
    for (const native of cell.indicators?.natives || []) this.chart.addNativeIndicator(typeof native === 'string' ? native : native.type, { inputs: native.inputs || {} });
  }
  destroy() { this.feed.destroy(); }
}
function make(options = {}) {
  globalThis.Vela = { ...pluginSDK, VelaWorkspace: FakeWorkspace, drawingTypes };
  const host = { style: {}, setAttribute() {} };
  const container = { querySelector: selector => selector === '.vela-ws-toolbar' ? host : null };
  const bars = Array.from({ length: 40 }, (_, index) => ({ time: 1700000000 + index * 3600, open: 100 + index, high: 102 + index, low: 99 + index, close: 101 + index, volume: 1000 }));
  const surface = new ChartSurface(container, { asset: { id: 'spx', symbol: 'SPX', decimals: 2 }, bars, timeframe: '1h', ...options });
  return { surface, bars, host };
}

test('adapter uses native workspace chrome, locale and the complete 109-tool registry', async () => {
  const { surface } = make(); await surface.ready();
  assert.equal(surface.workspace.options.locale, 'en'); assert.equal(surface.workspace.options.live, false);
  assert.equal(surface.workspace.options.statusline, false);
  assert.equal(surface.workspace.options.layout, false); assert.equal(surface.workspace.options.drawingToolbar, true);
  assert.deepEqual(surface.workspace.options.topbar, { left: ['style', 'indicators'], right: ['undo-redo', 'panels'] });
  assert.equal(surface.getToolCatalog().length, 109);
  for (const type of ['arc', 'abcd', 'xabcd', 'fibcircles', 'fibarcs', 'fibspiral', 'threedrives', 'projection', 'anchoredvp', 'fixedrangetpo', 'anchoredtext', 'anchorednote', 'table', 'image', 'xpost', 'pricealert']) assert.ok(surface.getToolCatalog().some(tool => tool.type === type), type);
  surface.destroy();
});

test('live Vela provider routes symbols case-insensitively, uses milliseconds and respects windows', async () => {
  const comparison = Array.from({ length: 40 }, (_, index) => ({ time: 1700000000 + index * 3600, open: 200 + index, high: 202 + index, low: 199 + index, close: 201 + index, volume: 1000 }));
  const { surface, bars } = make({ comparisons: [{ asset: { id: 'gold', symbol: 'XAUUSD', color: '#ffd700' }, bars: comparison }], showMA: true });
  await surface.ready();
  assert.deepEqual(surface.chart.data.resolve('live:gold'), { provider: 'live', ticker: 'gold' });
  const loaded = await surface.workspace.feed.load({ symbol: 'LIVE:GOLD', timeframe: '60', bars: 10 });
  assert.equal(loaded.length, 10); assert.equal(loaded[0].time, comparison[30].time * 1000);
  const provider = surface.chart.data.providerInstance('live');
  const window = await provider.getBars('GOLD', '60', { from: comparison[4].time * 1000, to: comparison[8].time * 1000 });
  assert.equal(window.length, 4); assert.equal(surface.workspace.options.data[0].time, bars[0].time * 1000);
  assert.equal(surface.comparisonHandles[0].inputValues().symbol, 'live:gold');
  assert.equal(surface.maHandle.nativeType, 'sma'); assert.equal(surface.maHandle.inputValues().length, 20);
  assert.equal(surface.chart.renderer.get('scaleMode'), 'price'); surface.destroy();
});

test('legacy drawings migrate once; native documents keep groups and advanced properties', async () => {
  let saves = 0;
  const { surface, bars } = make({ onDrawing: () => saves++ });
  surface.setDrawings([{ id: 'old', type: 'trend', points: [{ time: bars[2].time, price: 102 }, { time: bars[8].time, price: 108 }], style: { color: '#abcdef', lineWidth: 3 } }]);
  await surface.ready();
  const migrated = surface.getDrawings(); assert.equal(migrated.drawings[0].type, 'trendline'); assert.equal(migrated.drawings[0].anchors[0].time, bars[2].time * 1000); assert.equal(saves, 0);
  migrated.groups = [{ id: 'g1', name: '结构', members: [migrated.drawings[0].id] }];
  migrated.drawings[0].props = { name: '多周期', levels: [{ ratio: .618, color: '#fff' }] };
  surface.setDrawings(migrated); assert.deepEqual(surface.getDrawings(), migrated); assert.equal(saves, 0);
  surface.destroy();
});

test('native state restores indicator settings, renderer style and viewport without changing outer market', async () => {
  const { surface, bars } = make(); await surface.ready();
  surface.chart.addNativeIndicator('rsi', { inputs: { length: 9, color: '#abc123' } });
  surface.chart.renderer.set('priceStyle', 'area');
  surface.chart.setVisibleRange({ from: bars[8].time * 1000, to: bars[25].time * 1000 });
  const saved = surface.getNativeState();
  saved.workspace.charts[0].id = 'foreign-cell'; saved.workspace.charts[0].symbol = 'remote:OTHER';
  const second = make({ nativeState: saved }).surface; await second.ready();
  assert.equal(second.workspace.getState().charts[0].id, 'c1'); assert.equal(second.workspace.getState().charts[0].symbol, 'live:spx');
  assert.equal(second.chart.indicators()[0].nativeType, 'rsi'); assert.equal(second.chart.indicators()[0].inputValues().length, 9);
  assert.equal(second.chart.renderer.get('priceStyle'), 'area'); assert.deepEqual(second.chart.getVisibleRange(), saved.visibleRange);
  surface.destroy(); second.destroy();
});

test('toolbar visibility preserves the same workspace, drawings and ready promise', async () => {
  const { surface, host } = make({ nativeToolbar: false }); await surface.ready();
  const workspace = surface.workspace, chart = surface.chart;
  assert.equal(host.style.display, 'none');
  surface.setToolbarVisible(true); assert.equal(host.style.display, '');
  surface.update({ tool: 'fibExtension' }); assert.equal(chart.drawings.getTool(), 'fibextensiontrend');
  surface.update({ tool: 'brush' }); assert.equal(chart.drawings.getTool(), 'freehand');
  surface.setToolbarVisible(false); assert.equal(chart.drawings.getTool(), null);
  assert.equal(surface.workspace, workspace); assert.equal(surface.chart, chart); assert.ok(workspace.resizeCount >= 3);
  surface.openObjectTree(); assert.deepEqual(workspace.panel, { panel: 'objects', open: true });
  surface.destroy();
});

test('external crosshair converts seconds and hides outside viewport; state callback is explicit', async () => {
  let stored, notification;
  const { surface, bars } = make({ onStateChange: (state, metadata) => { stored = state; notification = metadata; } }); await surface.ready();
  surface.setVisibleBars(20); surface.setCrosshairTime(bars[30].time);
  assert.equal(surface.chart.renderer.get('externalCrosshair'), bars[30].time * 1000);
  surface.setCrosshairTime(bars[5].time); assert.equal(surface.chart.renderer.get('externalCrosshair'), null);
  surface.flushState(); assert.equal(stored.engine, 'vela-core'); assert.ok(stored.workspace.charts.length);
  assert.equal(notification.notify, false);
  surface.flushState({ notify: true }); assert.equal(notification.notify, true);
  surface.destroy();
});

test('restoring native studies reconciles changed outer comparisons without losing user indicators', async () => {
  const { surface, bars } = make(); await surface.ready();
  surface.update({ comparisons: [{ asset: { id: 'gold', symbol: 'XAUUSD' }, bars }] });
  surface.chart.addNativeIndicator('rsi', { inputs: { length: 9 } });
  const saved = surface.getNativeState();
  const second = make({ nativeState: saved, comparisons: [] }).surface; await second.ready();
  assert.equal(second.chart.indicators().filter(handle => handle.nativeType === 'compare').length, 0);
  assert.equal(second.chart.indicators().filter(handle => handle.nativeType === 'rsi').length, 1);
  surface.destroy(); second.destroy();
});

const calendarTime=hour=>(1700000000+hour*3600)*1000;
const calendarBars=(hours,base=100)=>hours.map((hour,index)=>({time:calendarTime(hour)/1000,open:base+index,high:base+index+2,low:base+index-1,close:base+index+1,volume:100}));
function threeMarkets(){return [
  {asset:{id:'gold',symbol:'XAUUSD',color:'#ffd700'},bars:calendarBars(Array.from({length:29},(_,i)=>i+10.5).filter(h=>h!==24.5&&h!==25.5),2000)},
  {asset:{id:'btc',symbol:'BTCUSDT',color:'#ff9933'},bars:calendarBars(Array.from({length:20},(_,i)=>i+20.25),80000)},
];}

test('overlays preserve the full base candle window and actual session offsets',async()=>{
  const comparisons=threeMarkets(),before=JSON.stringify(comparisons),{surface}=make({comparisons});await surface.ready();
  assert.deepEqual(surface.chart.getVisibleRange(),{from:calendarTime(0),to:calendarTime(39)});
  const status=surface.getComparisonStatus();assert.equal(status.comparable,true);
  assert.deepEqual(status.commonRange,{from:calendarTime(20.25),to:calendarTime(38.5)});
  assert.deepEqual(status.bases.map(item=>[item.assetId,item.time,item.count]),[['spx',calendarTime(0),40],['gold',calendarTime(10.5),27],['btc',calendarTime(20.25),19]]);
  assert.equal(status.bases[1].price,comparisons[0].bars.find(bar=>bar.time===calendarTime(10.5)/1000).close);
  assert.equal(JSON.stringify(comparisons),before,'session gaps must not be filled or mutate source arrays');
  assert.ok(surface.comparisonHandles.every(handle=>handle.nativeType==='host-calendar-compare'));
  surface.destroy();
});

test('ALL keeps the complete base history; overlays without observations stay unavailable',async()=>{
  const {surface}=make({comparisons:threeMarkets()});await surface.ready();
  surface.setVisibleBars('all');assert.deepEqual(surface.chart.getVisibleRange(),{from:calendarTime(0),to:calendarTime(39)});
  assert.equal(surface.getComparisonStatus().clipped,false);
  surface.setVisibleBars(10);assert.deepEqual(surface.chart.getVisibleRange(),{from:calendarTime(30),to:calendarTime(39)});
  assert.equal(surface.getComparisonStatus().bases[1].time,calendarTime(30.5));
  surface.setVisibleBars(1);assert.equal(surface.getComparisonStatus().comparable,false);
  assert.equal(surface.getComparisonStatus().reason,'outside-common-range');assert.equal(surface.chart.renderer.get('scaleMode'),'price');
  surface.setVisibleBars('all');assert.equal(surface.getComparisonStatus().comparable,true);
  surface.destroy();
});

test('regular data refresh preserves user viewport and adding comparisons preserves the same view',async()=>{
  const comparisons=threeMarkets(),{surface,bars}=make({comparisons});await surface.ready();
  const userRange={from:calendarTime(26),to:calendarTime(33)};surface.chart.setVisibleRange(userRange);
  surface.update({bars:bars.map(bar=>({...bar})),comparisons:clone(comparisons)});await surface.ready();
  assert.deepEqual(surface.chart.getVisibleRange(),userRange,'30-second refresh must not reset zoom/pan');
  const added={asset:{id:'dxy',symbol:'DXY'},bars:calendarBars([30.75,31.75,32.75,33.75,34.75,35.75,36.75,37.75],90)};
  surface.update({comparisons:[...comparisons,added]});await surface.ready();
  assert.deepEqual(surface.chart.getVisibleRange(),userRange);
  surface.destroy();
});

test('empty or disjoint histories never render a misleading percentage comparison',async()=>{
  const disjoint={asset:{id:'gold',symbol:'XAUUSD'},bars:calendarBars([100,101,102],2000)};
  const {surface}=make({comparisons:[disjoint]});await surface.ready();
  assert.equal(surface.getComparisonStatus().reason,'no-common-range');assert.equal(surface.chart.renderer.get('scaleMode'),'price');
  surface.update({comparisons:[{...disjoint,bars:[]}]});assert.equal(surface.getComparisonStatus().reason,'missing-history');
  surface.update({comparisons:threeMarkets()});assert.equal(surface.getComparisonStatus().comparable,true);
  surface.chart.setVisibleRange({from:calendarTime(1),to:calendarTime(10)});
  assert.equal(surface.getComparisonStatus().reason,'outside-common-range');assert.equal(surface.chart.renderer.get('scaleMode'),'price');
  surface.chart.setVisibleRange({from:calendarTime(26),to:calendarTime(33)});
  assert.equal(surface.getComparisonStatus().comparable,true);assert.equal(surface.chart.renderer.get('scaleMode'),'price');
  surface.destroy();
});

test('native calendar comparison keeps independent actual times and rebases after viewport changes',async()=>{
  const comparisons=threeMarkets(),{surface}=make({comparisons});await surface.ready();surface.chart.setVisibleRange({from:calendarTime(21),to:calendarTime(38)});
  let output,payload;const indicator=createCalendarComparisonIndicator();
  indicator.start({data:surface.chart.data,bars:()=>surface.bars,emit:value=>output=value,pushData:value=>payload=value,setStatus(){}},{symbol:'live:gold',color:'#ffd700'});
  assert.equal(output.percentBaseline,undefined);assert.equal(output.series[0].display.pane,false);
  assert.equal(output.series[0].display.dataWindow,false,'internal autoscale anchors must not be presented as market prices');
  const expected=comparisons[0].bars.filter(bar=>bar.time*1000>=calendarTime(21)&&bar.time*1000<=calendarTime(38));
  assert.deepEqual(payload.points.map(point=>point.time),expected.map(bar=>bar.time*1000));
  assert.equal(payload.points[0].value,100);assert.equal(payload.points.at(-1).value,100*expected.at(-1).close/expected[0].close);
  assert.ok(payload.points.every(point=>!surface.bars.some(bar=>bar.time===point.time)),'nonmatching exchange timestamps must survive, not be discarded or relabelled');
  surface.chart.setVisibleRange({from:calendarTime(26),to:calendarTime(33)});indicator.onViewport();
  assert.equal(payload.points[0].time,calendarTime(26.5));assert.equal(payload.points[0].value,100);
  surface.chart.setVisibleRange({from:calendarTime(0),to:calendarTime(10)});indicator.onViewport();assert.equal(payload,null);
  indicator.stop();surface.destroy();
});

test('public renderer layer plots source timestamps and leaves session gaps unconnected',async()=>{
  const {surface}=make({comparisons:threeMarkets()});await surface.ready();surface.chart.setVisibleRange({from:calendarTime(21),to:calendarTime(38)});let payload;
  const indicator=createCalendarComparisonIndicator();indicator.start({data:surface.chart.data,bars:()=>surface.bars,emit(){},pushData:value=>payload=value,setStatus(){}},{symbol:'live:gold',color:'#ffd700'});
  const moves=[],lines=[],dots=[],mappedTimes=[];
  const ctx={setLineDash(value){assert.deepEqual(value,[]);},setTransform(){},clearRect(){},save(){},restore(){},beginPath(){},rect(){},clip(){},stroke(){},fill(){},moveTo:(x,y)=>moves.push([x,y]),lineTo:(x,y)=>lines.push([x,y]),arc:(x,y)=>dots.push([x,y])};
  const layer=createCalendarComparisonLayer();layer.mount({width:1000,height:500,getContext:()=>ctx});
  const coords={dpr:1,width:1000,visibleLogicalRange:()=>({from:21,to:38}),timeToX:time=>{mappedTimes.push(time);return (time-calendarTime(21))/3600000;},priceToY:price=>price};
  layer.render({data:payload,bars:surface.bars,coords,scale:{min:0,max:1000},bounds:{top:0,height:500}});
  assert.deepEqual(mappedTimes,payload.points.map(point=>point.time));assert.equal(dots.length,payload.points.length);
  assert.equal(lines.length,payload.points.length-2,'one two-hour session gap must break the line');
  assert.ok(!moves.some((point,i)=>point[0]===2.5&&lines[i]?.[0]===5.5),'no straight segment may connect across missing observations');
  assert.equal(dots[0][1],surface.bars[21].close,'each series first observation lands at the native 0% baseline');
  surface.chart.setVisibleRange({from:calendarTime(0),to:calendarTime(10)});
  const drawn=dots.length;layer.render({data:payload,bars:surface.bars,coords,scale:{min:0,max:1000},bounds:{top:0,height:500}});assert.equal(dots.length,drawn,'a stale layer payload must stop painting when comparison becomes unavailable');
  layer.destroy();indicator.stop();surface.destroy();
});

test('compressed primary-market holidays and non-increasing X coordinates never connect into price spikes',()=>{
  const lines=[],dots=[];
  const ctx={setLineDash(value){assert.deepEqual(value,[]);},setTransform(){},clearRect(){},save(){},restore(){},beginPath(){},rect(){},clip(){},stroke(){},fill(){},moveTo(){},lineTo:(x,y)=>lines.push([x,y]),arc:(x,y)=>dots.push([x,y])};
  const layer=createCalendarComparisonLayer();layer.mount({width:100,height:100,getContext:()=>ctx});
  const data={points:[0,1,2,3].map((time,i)=>({time,value:100+i*20})),color:'#fff',width:2,barMs:1};
  const coords={dpr:1,width:100,visibleLogicalRange:()=>({from:0,to:1}),timeToX:time=>[0,1,1.5,2][time],priceToY:value=>value,isInCompressedGap:time=>time===1||time===2};
  layer.render({data,bars:[{time:0,close:100}],coords,scale:{min:0,max:200},bounds:{top:0,height:100}});
  assert.equal(lines.length,0);assert.equal(dots.length,4,'all source observations remain visible as points');
  coords.isInCompressedGap=()=>false;coords.timeToX=time=>[0,1,1,2][time];
  layer.render({data,bars:[{time:0,close:100}],coords,scale:{min:0,max:200},bounds:{top:0,height:100}});
  assert.equal(lines.length,2,'the repeated X segment itself must be disconnected');
  layer.destroy();
});

test('old forward-filled native comparisons migrate on restore and saved base ranges are retained',async()=>{
  const comparisons=threeMarkets(),{surface}=make({comparisons});await surface.ready();const saved=surface.getNativeState();
  saved.workspace.charts[0].indicators.natives=saved.workspace.charts[0].indicators.natives.map(item=>({...item,type:'compare'}));
  saved.workspace.charts[0].indicators.natives.push({type:'rsi',inputs:{length:9}});saved.visibleRange={from:calendarTime(0),to:calendarTime(39)};
  const second=make({comparisons,nativeState:saved}).surface;await second.ready();
  assert.equal(second.chart.indicators().filter(handle=>handle.nativeType==='compare').length,0);
  assert.equal(second.chart.indicators().filter(handle=>handle.nativeType==='host-calendar-compare').length,2);
  assert.equal(second.chart.indicators().filter(handle=>handle.nativeType==='rsi').length,1);
  assert.deepEqual(second.chart.getVisibleRange(),saved.visibleRange);
  surface.destroy();second.destroy();
});

test('live provider loads requested asset and period and filters returned bars without resampling', async () => {
  const requests = [];
  const remote = [0, 1, 2, 3].map(i => ({ time: 1700000000 + i * 60, open: 20 + i, high: 22 + i, low: 19 + i, close: 21 + i, volume: i + 1 }));
  const { surface } = make({ loadBars: async (...args) => { requests.push(args); return { bars: remote, timeframe: '1m' }; } });
  await surface.ready();
  const provider = surface.chart.data.providerInstance('live');
  const range = { from: remote[1].time * 1000, to: remote[3].time * 1000, limit: 20 };
  const bars = await provider.getBars('SPX', '1', range);
  assert.deepEqual(requests.at(-1), ['spx', '1', range]);
  assert.deepEqual(bars, remote.slice(1, 3).map(bar => ({ ...bar, time: bar.time * 1000 })));
  assert.equal((await provider.getBars('UNKNOWN', '1', range)).length, 0);
  surface.destroy();
});

test('analysis bridge keeps source identity, actual granularity and unknown / tick / real volume semantics', async () => {
  const original = globalThis.VelaAnalysis;
  const installed = [];
  globalThis.VelaAnalysis = { installAnalysisData(chart, options) { const record = { chart, ...options, disposed: false }; installed.push(record); return { prepare() {}, rebindDocument: value => value, dispose() { record.disposed = true; } }; } };
  try {
    for (const volumeKind of [null, 'tick', 'real', 'none']) {
      const source = { id: 'tradingview', name: '测试来源', timezone: 'America/New_York', session: '0930-1600:23456', sessionFormat: 'tradingview', sessionDays: null, volumeKind };
      const requests = [];
      const { surface, bars } = make({ sourceData: { source }, loadBars: async (...args) => { requests.push(args); return { bars: [{ time: 1700000060, open: 1, high: 3, low: 1, close: 2, volume: 100 }], timeframe: '1m', source }; } });
      await surface.ready();
      assert.ok(bars.every(bar => bar.volume > 0), 'unknown-volume regression requires positive numeric values');
      const binding = installed.at(-1), metadata = binding.source();
      assert.equal(binding.chart, surface.chart);
      assert.equal(metadata.key, 'tradingview:spx');
      assert.equal(metadata.volumeKind, volumeKind ?? 'unknown');
      assert.equal(metadata.timeZone, source.timezone);
      assert.equal(metadata.session, source.session);
      assert.equal(metadata.sessionFormat, 'tradingview');
      assert.equal(metadata.sessionDays, null, 'unknown weekdays must not silently become all week');
      const request = { from: 1700000000000, to: 1700000120000, preferredTimeframe: '1m', maxBars: 1000 };
      const result = await binding.loadBars(request);
      assert.deepEqual(requests.at(-1), ['spx', '1m', { from: request.from, to: request.to, limit: 1000 }]);
      assert.equal(result.volumeKind, volumeKind ?? 'unknown');
      assert.equal(result.sourceKey, metadata.key);
      assert.equal(result.barMs, 60000);
      assert.equal(result.bars[0].time, 1700000060000);
      assert.equal(result.truncated, true, 'history starting after the requested anchor must be marked incomplete');
      surface.destroy(); assert.equal(binding.disposed, true);
    }
    assert.equal(new Set(installed.map(item => item.chart)).size, 4, 'each chart receives its own analysis binding');
  } finally { if (original === undefined) delete globalThis.VelaAnalysis; else globalThis.VelaAnalysis = original; }
});

test('comparison sources reuse only matching legacy snapshots and prefer the current provider cache', () => {
  const source = readFileSync(new URL('../prototype/app.js', import.meta.url), 'utf8');
  const helpers = source.slice(source.indexOf('function comparisonSource('), source.indexOf('function updateComparisonStatus('));
  const asset = publicAsset('yahoo', '600000.SS');
  const caches = new Map();
  const context = vm.createContext({ assetFromId, getSnapshot: (_id, _tf, provider) => caches.get(provider) });
  const comparison = vm.runInContext(helpers + '\n({comparisonSource,comparisonSnapshot})', context);
  const legacy = { bars: [1], source: { id: 'yahoo', symbol: '600000.SS' } };
  assert.equal(comparison.comparisonSource(asset.id), 'yahoo');
  caches.set('auto', { ...legacy, source: { id: 'yahoo', symbol: '000001.SZ' } });
  assert.equal(comparison.comparisonSnapshot(asset.id, '1d'), undefined);
  caches.set('auto', { ...legacy, source: { ...legacy.source, proxy: true } });
  assert.equal(comparison.comparisonSnapshot(asset.id, '1d'), undefined);
  caches.set('auto', legacy);
  assert.equal(comparison.comparisonSnapshot(asset.id, '1d').bars, legacy.bars);
  assert.equal(comparison.comparisonSnapshot(asset.id, '1d').stale, true);
  const current = { ...legacy, bars: [2] };
  caches.set('yahoo', current);
  assert.equal(comparison.comparisonSnapshot(asset.id, '1d'), current);
  assert.equal(comparison.comparisonSource('custom_asset'), 'auto');
  assert.equal(comparison.comparisonSnapshot('custom_asset', '1d'), legacy);
});

test('app rebuild captures stable persistence keys and preserves native state / viewport', () => {
  const source = readFileSync(new URL('../prototype/app.js', import.meta.url), 'utf8');
  const comparisonHelpers = source.slice(source.indexOf('function comparisonSource('), source.indexOf('function updateComparisonStatus('));
  const functionSource = source.slice(source.indexOf('function renderCharts('), source.indexOf('function updateNativeToolbar(){'));
  const created = [], nodes = new Map(), loadedCards = [], providerRequests = [];
  let dirtyCalls = 0;
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, { classList: { add() {} }, addEventListener() {}, setAttribute() {} });
    return nodes.get(selector);
  };
  const initialDrawing = { version: 1, drawings: [] };
  class Surface {
    constructor(_container, options) {
      this.options = options; this.visibleCalls = []; this.drawingRestores = [];
      this.snapshot = options.nativeState || { version: 1, engine: 'vela-core', workspace: { charts: [{ id: 'c1', drawings: initialDrawing, rendererConfig: {}, indicators: { natives: [] } }] }, visibleRange: { from: 100, to: 200 } };
      created.push(this);
    }
    getDrawings() { return this.snapshot.workspace.charts[0].drawings; }
    getNativeState() { return this.snapshot; }
    setDrawings(value) { this.drawingRestores.push(value); }
    setVisibleBars(value) { this.visibleCalls.push(value); }
    flushState() { this.options.onStateChange(this.snapshot, { notify: false }); }
    destroy() { this.destroyed = true; }
  }
  const state = { workspace: 'global', active: 0, layout: 1, sync: false, global: [{ assetId: 'spx', timeframe: '1h', source: 'tradingview', comparisons: [], showMA: false }], compare: [{ assetId: 'gold', timeframe: '1h', comparisons: [], showMA: false }], drawings: {}, nativeStates: {} };
  const snapshot = { bars: [], source: { id: 'tradingview', volumeKind: null } };
  const context = vm.createContext({ isMobileViewport:()=>false,focusIndex:null,workspaceStopping:false,setActiveMarketKeys(){},marketKey:(a,t,s)=>`${s}:${a}:${t}`,prefetchGeneration:0,prefetchTimer:null,clearTimeout(){},toast() {}, chartHoverTime:new Map(), stableJSON: JSON.stringify, structuredClone, scheduleSyncLiveStream() {}, state, assetFromId, personalSync:null, updateCardFeed(){}, drawingScope:(asset,tf,source)=>`${asset}:${tf}:${source}`, supportedTimeframes:()=>['1h'], chartInstances: [], ChartSurface: Surface, visibleIndices: () => [0], configs: () => state[state.workspace], drawingKey: index => `${state.workspace}:${index}:${state[state.workspace][index].assetId}:1h`, $: node, cardMarkup: () => '', assetById: id => ({ id, name: id }), getBars: () => snapshot.bars, getSnapshot: () => snapshot, loadProviderBars: (...args) => providerRequests.push(args), loadChartData: (...args) => loadedCards.push(args), installChartAlerts() {}, tool: 'cursor', magnet: false, focusIndex: null, workspaceLayout: null, dirty: () => dirtyCalls++, updateControls() {}, updateRangeControls() {}, updateNativeToolbar() {}, selectChart() {}, TOOL_CATALOG: [] });
  context.chartBasis=()=> 'test-basis';
  const render = vm.runInContext(`${comparisonHelpers}\n(${functionSource})`, context);
  render();
  assert.deepEqual(created[0].visibleCalls, ['all']);
  assert.equal(created[0].options.sourceData, snapshot);
  assert.equal(created[0].options.bars, snapshot.bars);
  assert.equal(loadedCards[0][1], created[0], 'async live loading must target the newly created card');
  created[0].options.loadBars('spx', '1', { limit: 100 });
  created[0].options.loadBars('gold', '1', { limit: 100 });
  created[0].options.loadBars(publicAsset('yahoo', '600000.SS').id, '1', { limit: 100 });
  assert.equal(providerRequests[0][3], 'tradingview', 'main symbol retains selected provider');
  assert.equal(providerRequests[1][3], 'auto', 'comparison symbols use independent provider selection');
  assert.equal(providerRequests[2][3], 'yahoo', 'a searched comparison uses its selected provider');
  const arc = { id: 'arc-1', type: 'arc', anchors: [{ time: 100, price: 1 }, { time: 200, price: 2 }, { time: 300, price: 1 }] };
  created[0].snapshot.workspace.charts[0].drawings = { version: 1, drawings: [arc] };
  created[0].snapshot.workspace.charts[0].rendererConfig = { priceStyle: 'area' };
  created[0].snapshot.workspace.charts[0].indicators = { natives: [{ type: 'rsi', inputs: { length: 9 } }] };
  created[0].options.onDrawing();
  assert.equal(state.nativeStates['global:0:spx:1h'].workspace.charts[0].drawings.drawings[0].type, 'arc');
  const dirtyBeforeSwitch = dirtyCalls;
  state.workspace = 'compare'; render();
  assert.equal(created[0].destroyed, true);
  assert.equal(dirtyCalls, dirtyBeforeSwitch, 'manual flush must not schedule recursive autosaves');
  assert.ok(state.nativeStates['global:0:spx:1h']);
  assert.equal(state.nativeStates['compare:0:gold:1h'], undefined, 'outgoing chart must not save under the new workspace key');
  state.workspace = 'global'; render();
  const restored = created.at(-1);
  assert.equal(restored.options.nativeState.workspace.charts[0].rendererConfig.priceStyle, 'area');
  assert.equal(restored.options.nativeState.workspace.charts[0].indicators.natives[0].inputs.length, 9);
  assert.equal(restored.visibleCalls.length, 0, 'saved viewport must survive reconstruction');
  assert.equal(restored.drawingRestores.length, 0, 'complete native state owns drawing restoration');
  state.layout=4;state.global=[state.global[0],...['btc','eth','gold'].map(assetId=>({assetId,timeframe:'1h',source:'auto',comparisons:[],showMA:false}))];
  context.visibleIndices=()=>[0,1,2,3];render();
  const four=[...context.chartInstances],snapshotBefore=four[0].snapshot;
  state.global[2].assetId='oil';render(2);
  for(const i of [0,1,3]){assert.equal(context.chartInstances[i],four[i]);assert(!four[i].destroyed);}
  assert.equal(context.chartInstances[0].snapshot,snapshotBefore,'unrelated drawing, indicator and viewport state is not rebuilt');
  assert(four[2].destroyed);assert.notEqual(context.chartInstances[2],four[2]);
  assert.equal(context.chartInstances[2].options.asset.id,'oil');
  let replayExits=0;context.barReplay={isActive:()=>true,exit:()=>{replayExits++;}};
  const beforeReplay=[...context.chartInstances];render(1);
  assert.equal(replayExits,1);assert(beforeReplay.every(c=>c.destroyed),'replay must retain the full exit/restore lifecycle');
  context.barReplay=null;state.global=Array.from({length:4},()=>({assetId:'btc',timeframe:'1h',source:'auto',comparisons:[],showMA:false}));render();
  const siblings=[...context.chartInstances];
  for(const c of siblings)c.options.onStateChange(c.snapshot,{notify:false});
  siblings[1].snapshot.workspace.charts[0].indicators={natives:[{type:'sma',inputs:{length:9}}]};
  siblings[1].options.onStateChange(siblings[1].snapshot);
  render();
  assert.equal(state.indicatorStates['chart:global:1'].natives[0].inputs.length,9,'a stale flush cannot overwrite the latest indicator edit');
  const edited=context.chartInstances[1];edited.snapshot.workspace.charts[0].indicators={natives:[]};edited.options.onStateChange(edited.snapshot);render();
  assert.equal(state.indicatorStates['chart:global:1'].natives.length,0,'a stale flush cannot resurrect a removed indicator');
  // Indicators belong to the chart (as on TradingView): changing its symbol keeps them.
  const chart1=context.chartInstances[1];chart1.snapshot.workspace.charts[0].indicators={natives:[{type:'sma',inputs:{length:7}}]};chart1.options.onStateChange(chart1.snapshot);
  state.global[1].assetId='eth';render(1);
  assert.equal(context.chartInstances[1].options.asset.id,'eth');
  assert.equal(JSON.stringify(context.chartInstances[1].options.nativeState.workspace.charts[0].indicators.natives.map(n=>[n.type,n.inputs.length])),JSON.stringify([['sma',7]]),'indicators follow the chart to the new symbol');


});

test('incremental refresh only pushes a compatible tail; corrected history reloads with viewport',async()=>{
 const {surface,bars}=make();await surface.ready();let reloads=0,pushed=[];
 const original=surface.chart.setMarket;surface.chart.setMarket=async args=>{reloads++;return original(args);};surface.chart.orchestrator={applyBar:b=>pushed.push(b)};
 const view={barSpacing:4,rightOffset:120,lastTime:bars.at(-1).time*1000};surface.captureViewport=()=>({...view});let restored;surface.restoreViewport=v=>{restored=v;};
 const tail=bars.map(b=>({...b}));tail.at(-1).close+=1;surface.update({bars:tail});await surface.ready();assert.equal(reloads,0);assert.equal(pushed.length,1);
 const corrected=tail.map(b=>({...b}));corrected[2].close+=1;surface.update({bars:corrected});await surface.ready();assert.equal(reloads,1);assert.deepEqual(restored,view);assert.equal(surface.chart.dataBars[2].close,corrected[2].close);
 surface.destroy();
});

test('toggleLockDrawings, toggleHideIndicators, removeDrawings and removeIndicators respect pricealert and locked filter', async () => {
  const events = [];
  const { surface, bars } = make({
    showMA: true,
    onLockDrawingsChange: (locked, count) => events.push(['lock', locked, count]),
    onHideIndicatorsChange: (hidden, count) => events.push(['hideInd', hidden, count]),
    onIndicatorsChange: (info) => events.push(['ind', info]),
  });
  await surface.ready();
  surface.chart.drawings.add('trendline', { anchors: [{ time: bars[0].time * 1000, price: 100 }, { time: bars[5].time * 1000, price: 105 }] });
  surface.chart.drawings.add('hline', { anchors: [{ time: bars[2].time * 1000, price: 102 }] });
  surface.chart.drawings.add('pricealert', { anchors: [{ time: bars[3].time * 1000, price: 103 }] });
  assert.equal(surface.getUserDrawings().length, 2);

  assert.equal(surface.toggleLockDrawings(), true);
  assert.ok(surface.getUserDrawings().every(d => d.locked === true));
  assert.equal(Boolean(surface.getDrawingList().find(d => d.type === 'pricealert').locked), false);

  assert.equal(surface.removeDrawings({ includeLocked: false }), 0);
  assert.equal(surface.getUserDrawings().length, 2);

  assert.equal(surface.removeDrawings({ includeLocked: true }), 2);
  assert.equal(surface.getUserDrawings().length, 0);
  assert.equal(surface.getDrawingList().filter(d => d.type === 'pricealert').length, 1);

  assert.equal(surface.toggleHideIndicators(), true);
  assert.equal(surface.getTechnicalIndicators()[0].visible, false);

  assert.equal(surface.removeIndicators(), 1);
  assert.equal(surface.getTechnicalIndicators().length, 0);
  assert.equal(surface.options.showMA, false);
  assert.deepEqual(events.at(-1), ['ind', { removed: 1, showMA: false }]);
  surface.destroy();
});

test('quote refresh retains comparison handles and their visibility instead of rebuilding layers',async()=>{
  const comparisons=threeMarkets(),{surface}=make({comparisons});await surface.ready();
  const handles=[...surface.comparisonHandles];handles[0].setVisible(false);
  for(let i=0;i<100;i++)surface.update({comparisons});
  assert.deepEqual(surface.comparisonHandles,handles);assert.equal(handles[0].visible,false);
  surface.update({comparisons:[comparisons[1]]});assert.deepEqual(surface.comparisonHandles,[handles[1]]);
  assert.ok(!surface.chart.indicators().includes(handles[0]));surface.destroy();
});

test('retained comparison receives corrected data and unsubscribes on stop',async()=>{
  const comparisons=threeMarkets(),{surface}=make({comparisons});await surface.ready();
  surface.chart.setVisibleRange({from:calendarTime(21),to:calendarTime(38)});
  let payload;const indicator=createCalendarComparisonIndicator();
  indicator.start({data:surface.chart.data,bars:()=>surface.bars,emit(){},pushData:value=>payload=value,setStatus(){}},{symbol:'live:gold'});
  assert.equal(surface.comparisonListeners.size,1);
  const old=payload.points.at(-1).value;
  const changed=comparisons.map((item,index)=>index?item:{...item,bars:item.bars.map((bar,i,all)=>i===all.length-1?{...bar,close:bar.close*2}:bar)});
  surface.chart.setVisibleRange({from:calendarTime(21),to:calendarTime(100)});
  surface.update({comparisons:changed});assert.notEqual(payload.points.at(-1).value,old);
  indicator.suspend();surface.update({comparisons});assert.equal(payload,null);
  indicator.resume();assert.ok(payload.points.length);
  indicator.stop();assert.equal(surface.comparisonListeners.size,0);surface.destroy();
});

test('a failed chart refresh does not poison subsequent refreshes or replay exit',async()=>{
 const {surface,bars}=make();await surface.ready();
 const original=surface.chart.setMarket;let calls=0;
 surface.chart.setMarket=async data=>{if(++calls===1)throw Error('transient renderer failure');return original(data);};
 surface.update({bars:bars.map(b=>({...b,close:b.close+1}))});
 await assert.rejects(surface.ready(),/transient renderer failure/);
 surface.update({bars:bars.map(b=>({...b,close:b.close+2}))});
 await surface.ready();assert.equal(calls,2);assert.equal(surface.chart.dataBars[0].close,bars[0].close+2);
 surface.readyPromise=Promise.reject(Error('previous refresh failed'));surface.readyPromise.catch(()=>{});
 await surface.setReplayBars(bars,{replay:false});assert.equal(calls,3);
 surface.destroy();
});

test('invalid drawing restore releases suppression so later drawing edits can still save',async()=>{
 const {surface}=make();await surface.ready();surface.chart.drawings.fromJSON=()=>{throw Error('invalid document');};assert.throws(()=>surface.setDrawings({version:1,drawings:[]}),/invalid/);assert.equal(surface.suppress,false);surface.destroy();
});
test('chart teardown drains every subscription even when an extension cleanup throws',async()=>{
 const {surface}=make();await surface.ready();let cleaned=0,destroyed=0;surface.unsubs.push(()=>{throw Error('extension teardown');},()=>cleaned++);const destroy=surface.workspace.destroy.bind(surface.workspace);surface.workspace.destroy=()=>{destroy();destroyed++;};const warn=console.warn;let warnings=0;console.warn=()=>warnings++;
 try{surface.destroy();surface.destroy();assert.equal(cleaned,1);assert.equal(destroyed,1);assert.equal(warnings,1);assert.equal(surface.unsubs.length,0);assert.equal(surface.sources.size,0);assert.equal(surface.bars.length,0);}finally{console.warn=warn;}
});
test('unchanged toolbar visibility does not repeatedly cancel a drawing gesture or resize',async()=>{
 const {surface}=make();await surface.ready();surface.setToolbarVisible(true);const count=surface.workspace.resizeCount;surface.setToolbarVisible(true);assert.equal(surface.workspace.resizeCount,count);surface.destroy();
});

test('pane sizes wait for async indicator models without duplicating inputs or losing pending state',async()=>{
 const {surface}=make();await surface.ready();
 const handles=()=>surface.chart.indicators(),weights=new Map([['price',3]]);let mounted=false,inputWrites=0;
 surface.chart.panes={list:()=>[{id:'price',kind:'price',heightWeight:weights.get('price'),indicators:[]},...(mounted?handles().map(h=>({id:h.id,kind:'study',heightWeight:weights.get(h.id)||1,indicators:[h]})):[])],setHeightWeight:(id,w)=>weights.set(id,w)};
 const h=surface.chart.addNativeIndicator('rsi',{inputs:{length:9}});h.setInputs=()=>inputWrites++;
 const desired=[{price:true,indicators:[],weight:2},{price:false,indicators:['native:rsi:0'],weight:2}];
 surface.restoreIndicatorLedger({natives:[{type:'rsi',inputs:{length:9}}]});surface.restorePaneSizes(desired);
 assert.equal(inputWrites,0,'identical inputs must not remount the indicator');
 assert.deepEqual(surface.getNativeState().workspace.charts[0].indicators.paneSizes,desired);
 mounted=true;surface.chart.emit('indicator:added',{id:h.id});
 assert.equal(weights.get(h.id),2);assert.deepEqual(surface.pendingPaneSizes,[]);
 surface.destroy();assert.equal((surface.chart.handlers.get('pane:changed')||[]).length,0);assert.equal((surface.chart.handlers.get('indicator:added')||[]).length,0);
});

test('calendar overlays connect adjacent months, quarters, half-years and years without connecting missing periods',()=>{
  const lines=[],dots=[],ctx={setLineDash(value){assert.deepEqual(value,[]);},setTransform(){},clearRect(){},save(){},restore(){},beginPath(){},rect(){},clip(){},stroke(){},fill(){},moveTo(){},lineTo:(x,y)=>lines.push([x,y]),arc:(x,y)=>dots.push([x,y])};
  const layer=createCalendarComparisonLayer();layer.mount({width:1000,height:500,getContext:()=>ctx});
  for(const months of [1,3,6,12]){
    const times=[0,1,2,3].map(i=>Date.UTC(2020,i*months,i%2===0?0:2));
    const bars=times.map(time=>({time:time+2*86400000,close:100}));
    const coords={dpr:1,width:1000,visibleLogicalRange:()=>({from:0,to:3}),timeToX:time=>(time-times[0])/86400000,priceToY:value=>value,isInCompressedGap:()=>true};
    const data={points:times.map(time=>({time,value:100})),color:'#fff',width:2,barMs:months*30*86400000,months};
    lines.length=0;dots.length=0;
    layer.render({data,bars,coords,scale:{min:0,max:200},bounds:{top:0,height:500}});
    assert.equal(lines.length,3,`adjacent ${months}-month observations must connect across month length and opening-date differences`);
    assert.equal(dots.length,4);
    lines.length=0;layer.render({data:{...data,points:data.points.filter((_,i)=>i!==1)},bars,coords,scale:{min:0,max:200},bounds:{top:0,height:500}});
    assert.equal(lines.length,1,'an actually missing secondary calendar period stays disconnected');
    lines.length=0;layer.render({data,bars:bars.filter((_,i)=>i!==1),coords,scale:{min:0,max:200},bounds:{top:0,height:500}});
    assert(lines.length<3,'a missing primary calendar period must not be treated as a normal month boundary');
  }
  layer.destroy();
});

test('overlay SMA delegates to the existing native study, caches off-screen history and releases it',async()=>{
  const {surface}=make({comparisons:threeMarkets(),showMA:true});await surface.ready();
  surface.maHandle.setInputs({length:3,source:'High',offset:1});
  surface.chart.setVisibleRange({from:calendarTime(26),to:calendarTime(33)});
  let starts=0,computes=0,stops=0,received,payload;
  const original=globalThis.Vela.getNativeIndicator;
  globalThis.Vela.getNativeIndicator=type=>type==='sma'?{create:()=>({start(ctx,inputs){starts++;this.ctx=ctx;this.setInputs(inputs);},setInputs(inputs){computes++;received={bars:this.ctx.bars(),inputs};this.ctx.emit({series:[{points:this.ctx.bars().map((bar,i)=>({time:bar.time,value:i<3?NaN:400+i}))}]});},stop(){stops++;this.ctx=null;}})}:original(type);
  const indicator=createCalendarComparisonIndicator();
  try{
    indicator.start({data:surface.chart.data,bars:()=>surface.bars,emit(){},pushData:value=>payload=value,setStatus(){}},{symbol:'live:gold'});
    assert.equal(starts,1);assert.equal(received.inputs.length,3);assert.equal(received.inputs.source,'High');assert.equal(received.inputs.offset,1);
    assert(received.bars[0].time<surface.chart.getVisibleRange().from,'warmup uses data before the visible window');
    const base=surface.getComparisonStatus().bases.find(x=>x.assetId==='gold');
    for(const point of payload.points){const index=received.bars.findIndex(b=>b.time===point.time);assert.equal(point.value,100*(400+index)/base.price);}
    indicator.onViewport();indicator.onViewport();assert.equal(computes,1,'panning must not recalculate unchanged history');
    surface.maHandle.setInputs({length:5});assert.equal(received.inputs.length,5);assert.equal(computes,2);assert.equal(starts,1);
    surface.update({showMA:false});assert.equal(stops,1);assert.equal(indicator.averageBars,null);assert.equal(payload.points[0].value,100,'the existing button restores close-price overlays');
    surface.update({showMA:true});assert.equal(starts,2);assert.equal(received.inputs.length,5,'toggle retains the existing MA settings');
    indicator.stop();assert.equal(stops,2);assert.equal(surface.comparisonListeners.size,0);assert.equal(indicator.averageOutput,null);
  }finally{globalThis.Vela.getNativeIndicator=original;indicator.stop();surface.destroy();}
});

test('edited host MA restores once with its settings and removal updates the shared overlay mode',async()=>{
  const {surface}=make({showMA:true});await surface.ready();surface.maHandle.setInputs({length:9,color:'#abcdef',source:'HL2'});
  surface.chart.addNativeIndicator('sma',{inputs:{length:50,color:'#123456'}});
  const saved=surface.getNativeState(),second=make({showMA:true,nativeState:saved}).surface;await second.ready();
  assert.equal(second.chart.indicators().filter(h=>h.nativeType==='sma').length,2);
  assert.equal(second.maHandle.inputValues().length,9);assert.equal(second.maHandle.inputValues().color,'#abcdef');
  const provider=second.chart.data.providerInstance('live');assert.equal(provider.comparisonMA().source,'HL2');
  second.maHandle.remove();assert.equal(provider.comparisonMA(),null);assert.equal(second.options.showMA,false);
  second.update({showMA:true});assert.equal(second.maHandle.inputValues().length,9);assert.equal(second.chart.indicators().filter(h=>h.nativeType==='sma').length,2);
  surface.destroy();second.destroy();
});

test('insufficient MA history is reported instead of fabricating early values',async()=>{
  const {surface}=make({comparisons:threeMarkets(),showMA:true});await surface.ready();
  surface.chart.setVisibleRange({from:calendarTime(21),to:calendarTime(23)});
  assert.deepEqual(surface.getComparisonStatus().averageMissing,['XAUUSD','BTCUSDT']);
  surface.maHandle.setInputs({length:1});assert.deepEqual(surface.getComparisonStatus().averageMissing,[]);
  surface.destroy();
});

test('restoring a native document does not mistake MA replacement for a user deletion',async()=>{
  const {surface}=make({showMA:true});await surface.ready();
  surface.maHandle.setInputs({length:9,color:'#abcdef'});const saved=surface.getNativeState();
  const apply=surface.workspace.applyState.bind(surface.workspace);
  surface.workspace.applyState=state=>{for(const handle of [...surface.chart.indicators()])handle.remove();apply(state);};
  surface.setNativeState(saved);
  assert.equal(surface.options.showMA,true);assert.equal(surface.maHandle.inputValues().length,9);
  assert.equal(surface.chart.indicators().filter(h=>h.nativeType==='sma').length,1);
  surface.destroy();
});

test('a document with no managed MA preserves a separately added SMA of the same color',async()=>{
  const {surface}=make({showMA:false});await surface.ready();surface.chart.addNativeIndicator('sma',{inputs:{length:9,color:'#d7b275'}});
  const saved=surface.getNativeState(),second=make({showMA:false,nativeState:saved}).surface;await second.ready();
  assert.equal(saved.hostInputs.maIndex,-1);assert.equal(second.maHandle,null);
  assert.equal(second.chart.indicators().filter(h=>h.nativeType==='sma').length,1);
  assert.equal(second.chart.indicators().find(h=>h.nativeType==='sma').inputValues().length,9);
  surface.destroy();second.destroy();
});
