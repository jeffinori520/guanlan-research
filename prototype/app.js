import {uiLanguage,translateText} from './i18n.js';
import {encryptDrawingVersion,decryptDrawingVersion,mergeImportedDrawings} from './drawing-transfer.js';
import {mobileDrawingEnabled,mobileChartLimit,mobileVisibleCharts,browserMobileDevice} from './mobile-policy.js';
import {drawingVersions} from './drawing-versions.js';
import {basisScope,adjustmentLabel,toChartPrice,toActualPrice,alertBasisId,quoteForChart,alertSourceContext} from './price-basis.js';
import {AccountEventSource as EventSource} from './auth-event-source.js';
import {vaultSession} from './vault-session.js';
import {mountAccountSettings} from './account-settings.js';
import {accountStorage as localStorage,flushAccountStorage} from './account-storage.js';
import {readInteraction,saveInteraction,mountInteractionSettings} from './interaction-settings.js';
import {quoteChange} from './quote-change.js';
import {updateWatchDetailCard} from './watch-detail.js';
import {TIMEFRAMES as TIMEFRAME_IDS,TIMEFRAME_SECONDS,timeframeLabel as tfLabel,timeframeFromVela,sourceTimeframes,unsupportedTimeframeMessage} from './timeframes.js';
import {createBarReplayController} from './bar-replay.js';
import {mountTimeframePicker} from './timeframe-picker.js';
import {publicAsset,assetFromId} from './market-symbols.js';
import {mountSymbolSearch} from './symbol-search.js';
import {rangeAnnotationUpdates,validNewsURL} from './news-annotations.js';
import {rangeResearchContext} from './range-research.js';
import { ASSETS, setActiveMarketKeys, marketKey, closeMarketRequests, ensureAsset, loadOlderBars, rememberSearchAsset, restoreMarketCache, MARKET_SOURCES, refreshMarketCatalog, applyMarketCatalog, invalidateMarketData, getBars, getSnapshot, fetchBars, removeSavedAsset, getSavedAssets, applySyncedSavedAssets, applyLiveQuote, formatPrice, formatTime } from './data.js';
import { ChartSurface } from './vela-adapter.js';
import { deriveLiveCandleFromQuote, projectDisplayBars } from './live-candle.js';
import { acceptProxy, proxyAccepted, setGlobalRefreshSeconds, getGlobalRefreshSeconds, effectiveRefreshSeconds } from './refresh-policy.js';
import { TOOL_CATALOG as CORE_CATALOG } from './tool-catalog.js';
import { WorkspaceLayout } from './layout.js';
import { nextWatchSort, normalizeWatchSort, sortWatchItems } from './watch-sort.js';
import { generateResearch } from './research.js';
import { mountDataSourceSettings } from './data-source-settings.js';
import { mountAISettings } from './ai-settings.js';
import { mountAIResearch } from './ai-research.js';
import { mountTVAccount, getTVAccountStatus } from './tv-account.js';
import { ThemeController, mountThemeSettings } from './theme.js';

import { PersonalSync } from './personal-sync.js';
import { drawingScope, drawingEntity, stableJSON } from './sync-protocol.js';
import { mountSyncSettings } from './sync-settings.js';
import { readWebSession, mountWebSession } from './web-session.js';

let personalSync=null,appReady=false,applyingShared=false,pointerBusy=false,sharedPending=false;
const TOOL_CATALOG=[...CORE_CATALOG,...(globalThis.VelaExtras?.catalog||[]).map(t=>({...t,groupZh:CORE_CATALOG.find(c=>c.group===t.group)?.groupZh||t.group}))];
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths = {
  brand: '<path d="M4 16V9m5 11V4m6 12V8m5 10V3" stroke-width="2.2"/>',
  terminal: '<path d="M4 4v16h16M7 14l4-5 4 3 5-7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/>',
  spark: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3ZM20 2v4m-2-2h4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<path d="m10 3-1 3-3 1-3 3v4l3 1 1 3 3 3h4l1-3 3-1 3-3v-4l-3-1-1-3-3-3Z"/><circle cx="12" cy="12" r="3"/>',
  chevron: '<path d="m8 10 4 4 4-4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h9V3M7 21v-8h10v8"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  pluscircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  indicator: '<path d="M3 19h18M5 15V9m5 6V5m5 9v-3m5 4V3M3 15l5-3 5 1 8-8"/>',
  link: '<path d="m10 13 4-4m-5 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2-3 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 1) scale(.92)"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16"/>',
  cursor: '<path d="m5 3 3 17 4-6 7-3-14-8Z"/>',
  trend: '<path d="m5 19 14-14"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>',
  horizontal: '<path d="M3 12h18"/><circle cx="8" cy="12" r="2" fill="currentColor"/>',
  ruler: '<path d="m3 16 13-13 5 5L8 21l-5-5Zm5-5 2 2m2-6 2 2m2-6 2 2"/>',
  magnet: '<path d="M4 4v10a8 8 0 0 0 16 0V4h-5v10a3 3 0 0 1-6 0V4H4Zm0 5h5m6 0h5"/>',
  undo: '<path d="M3 10h12a6 6 0 0 1 0 12M3 10l5-5M3 10l5 5" transform="translate(0 -2)"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M12 17h.01"/>',
  activity: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  book: '<path d="M3 3h7l2 2 2-2h7v17h-7l-2 1-2-1H3V3Zm9 2v16"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  expand: '<path d="M14 3h7v7M10 21H3v-7M14 10l7-7M3 21l7-7"/>',
  refresh: '<path d="M20 6v5h-5M4 18v-5h5M5 8a8 8 0 0 1 14-2M19 16A8 8 0 0 1 5 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  paperclip: '<path d="m8 13 7-7a3 3 0 0 1 4 4l-9 9a5 5 0 0 1-7-7l10-10m-5 11 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  replay: '<path d="M11 6 5 12l6 6V6Zm8 0-6 6 6 6V6Z"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.activity}</svg>`;
function hydrateIcons(scope = document) { $$('[data-icon]', scope).forEach(el => { el.innerHTML = icon(el.dataset.icon); }); }
const assetById = id => ensureAsset(id) || ASSETS[0];
const sign = n => Number.isFinite(n)?`${n >= 0 ? '+' : ''}${n.toFixed(2)}%`:'—';
const tone = n => !Number.isFinite(n) ? '' : n >= 0 ? 'positive' : 'negative';
const failedLogoUrls=new Set();
function logoQueryFor(a){
  const tvSrc=a?.sources?.find(s=>s.id==='tradingview')?.symbol;
  if(tvSrc)return tvSrc;
  const sym=String(a?.symbol||'').trim();
  if(!sym)return '';
  if(sym.includes(':'))return sym;
  const ex=String(a?.exchange||'').trim();
  const genericEx=new Set(['tradingview','yahoo','binance','eastmoney','yahoo finance']);
  return ex&&!genericEx.has(ex.toLowerCase())?`${ex}:${sym}`:sym;
}
document.addEventListener('load',e=>{const img=e.target;if(img?.classList?.contains('asset-icon-img')){img.classList.add('loaded');img.parentElement?.classList.add('has-logo');}},true);
document.addEventListener('error',e=>{const img=e.target;if(img?.classList?.contains('asset-icon-img')){const u=img.getAttribute('src');if(u)failedLogoUrls.add(u);img.parentElement?.classList.remove('has-logo');img.remove();}},true);
const assetMark=a=>{const base=({spx:'S',gold:'Au',btc:'₿',hsi:'恒',sh:'沪',oil:'O',dxy:'$',eth:'Ξ'}[a?.id]);if(base)return base;const short=String(a?.symbol||'').split(':').at(-1).replace(/[^A-Za-z0-9]/g,'');if(/[A-Za-z]/.test(short))return short.slice(0,2);return (/[\u4e00-\u9fa5]/.exec(a?.name||'')?.[0]||short.slice(0,2)||'?');};
const assetIcon=a=>{const q=logoQueryFor(a),url=q&&!globalThis.GuanlanMobile?`/api/market/logo?symbol=${encodeURIComponent(q)}`:'';const failed=!url||failedLogoUrls.has(url);return `<span class="asset-icon" style="--asset-color:${a.color}"><span class="asset-icon-fallback">${escapeHTML(assetMark(a))}</span>${failed?'':`<img class="asset-icon-img" src="${escapeHTML(url)}" alt="" loading="lazy" decoding="async"/>`}</span>`;};
const STORAGE_KEY = 'research.terminal.live.v2';
const TIMEFRAMES = new Set(TIMEFRAME_IDS);
const RANGE_SECONDS = {'1D':86400,'5D':5*86400,'1M':30*86400,'3M':90*86400};
const MIN_VISIBLE_BARS = 16;
const defaultChart = id => ({ assetId:id, source:'auto', timeframe:(globalThis.innerWidth&&globalThis.innerWidth<=800)?'1d':'1h', comparisons:[],showMA:false });
const defaults = () => ({version:1,workspace:'global',layout:(globalThis.innerWidth&&globalThis.innerWidth<=800)?1:(globalThis.innerWidth&&globalThis.innerWidth<=1100)?2:4,active:0,sync:true,global:['spx','gold','btc','hsi'].map(defaultChart),compare:[{...defaultChart('spx'),comparisons:['gold','btc','dxy']}],drawings:{},notes:[],alerts:[]});
let state=defaults(),saved=false;
try {
  const stored=JSON.parse(localStorage.getItem(STORAGE_KEY));
  if(stored?.version===1 && Array.isArray(stored.global) && stored.global.length===4){
    for(const c of [...stored.global,...(stored.compare||[])])for(const id of [c?.assetId,...(c?.comparisons||[])])ensureAsset(id);
    const validConfig=c=>ASSETS.some(a=>a.id===c?.assetId)&&TIMEFRAMES.has(c.timeframe)&&Array.isArray(c.comparisons)&&c.comparisons.every(id=>ASSETS.some(a=>a.id===id));
    if(stored.global.every(validConfig)&&stored.compare?.length===1&&stored.compare.every(validConfig)) {
      state={...state,...stored,layout:[0,1,2,3,4].includes(stored.layout)?stored.layout:4,active:Number.isInteger(stored.active)&&stored.active>=0&&stored.active<4?stored.active:0,workspace:stored.workspace==='compare'?'compare':'global',notes:Array.isArray(stored.notes)?stored.notes:[],alerts:Array.isArray(stored.alerts)?stored.alerts:[],drawings:stored.drawings&&typeof stored.drawings==='object'?stored.drawings:{}};
      saved=true;
    }
  }
}catch{}
let chartInstances=[],focusIndex=null,workspaceLayout=null,autoSaveTimer;
let aiResearch=null;
const themeController=new ThemeController({onChange:()=>{chartInstances.forEach(chart=>chart.applyTheme());}});
function ensurePanel(id){if(workspaceLayout&&!workspaceLayout.getState().layouts[state.workspace].panels[id])workspaceLayout.togglePanel(id);}
const WATCH_GROUP_KEY='research.terminal.watchGroup.v1';
const WATCH_ORDER_KEY='research.terminal.watchOrder.v1';
const WATCH_GROUP_ORDER_KEY='guanlan_watch_group_order_v1';
const WATCH_CUSTOM_GROUPS_KEY='research.terminal.watchCustomGroups.v1';
const WATCH_ASSET_GROUP_KEY='research.terminal.watchAssetGroup.v1';
const WATCH_DETAIL_COLLAPSED_KEY='research.terminal.watchDetailCollapsed.v1';
const WATCH_DETAIL_HEIGHT_KEY='research.terminal.watchDetailHeight.v1';
const WATCH_HIDDEN_KEY='research.terminal.watchHidden.v1';
let watchDetailHeight=(()=>{try{const v=Number(localStorage.getItem(WATCH_DETAIL_HEIGHT_KEY));return Number.isFinite(v)&&v>=56?Math.round(v):null;}catch{return null;}})();
let watchDetailResizerReady=false;
let hiddenWatchIds=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_HIDDEN_KEY)||'[]');return new Set(Array.isArray(v)?v.map(x=>String(x)):[]);}catch{return new Set();}})();
const watchPriceTicks=new Map();
const WATCH_HIDDEN_GROUPS_KEY='research.terminal.watchHiddenGroups.v1';
let hiddenWatchGroups=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_HIDDEN_GROUPS_KEY)||'[]');return new Set(Array.isArray(v)?v.map(x=>String(x)):[]);}catch{return new Set();}})();
const builtinWatchGroups=()=>[...new Set(ASSETS.map(a=>a.market).filter(Boolean))];
let customWatchGroups=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_CUSTOM_GROUPS_KEY)||'[]');return Array.isArray(v)?[...new Set(v.map(x=>String(x||'').trim()).filter(x=>x&&x!=='自选'&&x!=='all'&&x!=='全部'))]:[];}catch{return [];}})();
let watchAssetGroup=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_ASSET_GROUP_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}})();
let watchDetailCollapsed=(()=>{try{return localStorage.getItem(WATCH_DETAIL_COLLAPSED_KEY)==='1';}catch{return false;}})();
const allRawWatchGroups=()=>[...new Set([...builtinWatchGroups(),'自选',...customWatchGroups])];
const allWatchGroups=()=>allRawWatchGroups().filter(g=>!hiddenWatchGroups.has(g));
let watchGroup=(()=>{try{const v=localStorage.getItem(WATCH_GROUP_KEY);const vis=[...allWatchGroups(),...(hiddenWatchGroups.has('all')?[]:['all'])];return vis.includes(v)?v:(hiddenWatchGroups.has('all')?(vis[0]||'all'):'all');}catch{return 'all';}})();
let watchOrder=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_ORDER_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}})();
let watchGroupOrder=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_GROUP_ORDER_KEY)||'[]');return Array.isArray(v)?v.map(x=>String(x)):[];}catch{return [];}})();
let draggingWatchId=null, draggingTabKey=null, watchRenderDeferred=false, watchDndReady=false, suppressWatchClickUntil=0;
const chartHoverTime=new Map();
let chartBusyCount=0;
let watchRefreshGen=0, pollRound=0, liveQuoteBusy=false;
let workspaceStopping=false;
let lastLiveTick=0;let liveStream=null, liveStreamKey='', liveStreamConnected=false, liveStreamSyncTimer=null, tickFlushTimer=null;
const pendingTickDirs=new Map(), pendingTickIds=new Set();
let streamTVMap=new Map(), streamBNMap=new Map();
const shortSymbol=sym=>String(sym||'').includes(':')?String(sym).split(':').slice(1).join(':'):String(sym||'');
let tool='cursor', magnet=false, bottomTab='notes', toastTimer, researchRequest=0, currentResearch=null, currentQuestion='', currentContext=null;
const configs=()=>state.workspace==='compare'?state.compare:state.global;
const visibleIndices=()=>state.workspace==='compare'?[0]:isMobileViewport()?mobileVisibleCharts(browserMobileDevice(),readInteraction().mobileCharts,configs().length,focusIndex):focusIndex===null?Array.from({length:state.layout},(_,index)=>index):[focusIndex];
const activeConfig=()=>configs()[state.active]||configs()[0];
const chartBasis=c=>{const source=getSnapshot(c.assetId,c.timeframe,c.source||'auto')?.source;return source?.priceBasis?.mode==='not_applicable'?null:basisScope(source);};
const drawingKey=(index)=>`${state.workspace==='global'&&state.customWorkspace?state.customWorkspace:state.workspace}:${index}:${configs()[index].assetId}:${configs()[index].timeframe}:${configs()[index].source||'auto'}${chartBasis(configs()[index])?':basis:'+encodeURIComponent(chartBasis(configs()[index])):''}`;
const visibleAssets=()=>[...new Set(visibleIndices().flatMap(index=>{const c=configs()[index];return [c.assetId,...c.comparisons];}))].map(assetById);
function rangeOption(range){
  const bars=chartInstances[state.active]?.bars||[],total=bars.length;
  if(range==='ALL')return {count:'all',disabled:false,title:`显示全部 ${total} 根 K 线`};
  const duration=RANGE_SECONDS[range]*1000,end=bars.at(-1)?.time,start=end-duration;
  if(!total||!Number.isFinite(duration))return {count:0,disabled:true,title:'等待行情'};
  if(bars[0].time>start)return {count:total,disabled:true,title:'已加载历史不足此日历范围；可选择“全部”或更长 K 线周期'};
  const count=bars.filter(b=>b.time>start).length;
  return {count,disabled:count<2,title:`最近 ${RANGE_SECONDS[range]/86400} 个日历日，共 ${count} 根真实 K 线（不补齐休市时段）`};
}
function updateRangeControls(clearSelection=false){
  $$('[data-range]').forEach(button=>{const option=rangeOption(button.dataset.range);button.disabled=option.disabled;button.title=option.title;button.setAttribute('aria-disabled',String(option.disabled));if(clearSelection||option.disabled)button.classList.remove('active');});
}
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3200);}
function dirty(){saved=false;$('#save-status').textContent='正在保存…';clearTimeout(autoSaveTimer);autoSaveTimer=setTimeout(()=>persist(true),350);}
let workspaceSaveTask=null,workspaceSaveRequested=false,workspaceSaveFeedback=false;
function persist(silent=false){
  if(!appReady)return Promise.resolve(false);
  workspaceSaveRequested=true;workspaceSaveFeedback ||= !silent;
  if(!workspaceSaveTask)workspaceSaveTask=Promise.resolve().then(async()=>{
    let saved;do{workspaceSaveRequested=false;saved=await saveWorkspace();}while(saved&&workspaceSaveRequested);
    if(workspaceSaveFeedback)toast(saved?'工作区已保存':'本地存储不可用，更改尚未保存');return saved;
  }).finally(()=>{workspaceSaveTask=null;workspaceSaveFeedback=false;});
  return workspaceSaveTask;
}
async function saveWorkspace(){
  if(!appReady)return false;
  try{
    chartInstances.forEach(chart=>chart.flushState?.());clearTimeout(autoSaveTimer);
    if(state.workspace==='global')stashGlobalSet();
    const device=structuredClone({...state,drawings:{},notes:[]});
    for(const snapshot of Object.values(device.nativeStates||{}))
      for(const chart of snapshot?.workspace?.charts||[])chart.drawings={version:1,drawings:[]};
    if(personalSync){
      await flushWatchlistSave();await personalSync.flush();
      await personalSync.store.write([{store:'meta',key:'deviceWorkspace',value:device}]);
      localStorage.removeItem(STORAGE_KEY);
    }else localStorage.setItem(STORAGE_KEY,JSON.stringify(device));
    await flushAccountStorage();saved=true;$('#save-status').textContent='已保存到此设备';return true;
  }catch{
    saved=false;$('#save-status').textContent='保存失败 · 更改仅在内存中';return false;
  }
}

function dailySnapshot(a,source){
  return [getSnapshot(a.id,'1d',source?.id||'auto'),getSnapshot(a.id,'1d','auto')].find(s=>s?.source?.id===source?.id&&s?.source?.symbol===source?.symbol);
}
function displayQuote(a,snapshot){
  const source=snapshot?.source||{priceBasis:a.quotePriceBasis,id:a.quoteProvider,symbol:a.quoteSymbol||a.sources?.find(s=>s.id===a.quoteProvider)?.symbol};
  const quote=snapshot?snapshot.quote:{price:a.price,change:a.quoteChange,changePercent:a.change,time:a.quoteTime,provider:a.quoteProvider,basis:a.quoteBasis};
  return {price:quote?.price,...quoteChange(quote,source,dailySnapshot(a,source),readInteraction().changeBasis)};
}
function sparkline(asset){const b=(getBars(asset.id,'1d').length?getBars(asset.id,'1d'):getBars(asset.id,'1h')).slice(-28);if(b.length<2)return '';const v=b.map(x=>x.close),lo=Math.min(...v),hi=Math.max(...v);return `<svg class="tile-sparkline" viewBox="0 0 48 22" aria-hidden="true"><path d="${v.map((p,i)=>`${i?'L':'M'}${(i*48/(v.length-1)).toFixed(1)} ${(20-(p-lo)/(hi-lo||1)*18).toFixed(1)}`).join(' ')}" fill="none" stroke="${displayQuote(asset).percent>=0?'var(--up)':'var(--red)'}" stroke-width="1.3"/></svg>`;}
function renderRibbon(){ $('#market-ribbon').innerHTML=['spx','hsi','sh','gold','btc','oil'].map(id=>{const a=assetById(id),q=displayQuote(a);return `<button class="market-tile" data-select-asset="${id}" title="切换当前图表为 ${escapeHTML(a.name)}"><div class="tile-top"><span>${escapeHTML(a.name)}</span><span class="tile-code">${escapeHTML(a.symbol)}</span></div><div class="tile-value">${formatPrice(a,a.price)}<span class="tile-change ${tone(q.percent)}" title="${escapeHTML(q.basis)}">${sign(q.percent)}</span></div>${sparkline(a)}</button>`;}).join(''); }
let lastAppliedWatchlistRev=-1, watchlistSyncTimer=null;
function buildWatchlistPayload(){return {updatedAt:Date.now(),customWatchGroups:[...customWatchGroups],watchAssetGroup:{...watchAssetGroup},watchOrder:{...watchOrder},watchGroupOrder:[...watchGroupOrder],hiddenWatchIds:[...hiddenWatchIds],hiddenWatchGroups:[...hiddenWatchGroups],savedAssets:getSavedAssets()};}
async function flushWatchlistSave(){if(!watchlistSyncTimer||!personalSync)return;clearTimeout(watchlistSyncTimer);watchlistSyncTimer=null;await personalSync.set({id:'watchlist:state',kind:'watchlist',scope:'watchlist',deleted:false,value:buildWatchlistPayload()});}
function scheduleSyncWatchlist(){if(workspaceStopping||applyingShared||!personalSync)return;clearTimeout(watchlistSyncTimer);watchlistSyncTimer=setTimeout(()=>{void flushWatchlistSave().then(()=>personalSync.sync()).catch(()=>{});},400);}
function applySyncedWatchlist(){
  if(!personalSync)return false;
  const wl=personalSync.entities.get('watchlist:state');
  if(!wl||wl.deleted||!wl.value||wl.rev===lastAppliedWatchlistRev)return false;
  lastAppliedWatchlistRev=wl.rev;
  const v=wl.value;
  const prev=applyingShared;applyingShared=true;
  try{
    if(Array.isArray(v.savedAssets))applySyncedSavedAssets(v.savedAssets);
    if(Array.isArray(v.customWatchGroups)){customWatchGroups=[...new Set(v.customWatchGroups.map(x=>String(x||'').trim()).filter(x=>x&&x!=='自选'&&x!=='all'&&x!=='全部'))];try{localStorage.setItem(WATCH_CUSTOM_GROUPS_KEY,JSON.stringify(customWatchGroups));}catch{}}
    if(v.watchAssetGroup&&typeof v.watchAssetGroup==='object'&&!Array.isArray(v.watchAssetGroup)){watchAssetGroup={...v.watchAssetGroup};try{localStorage.setItem(WATCH_ASSET_GROUP_KEY,JSON.stringify(watchAssetGroup));}catch{}}
    if(v.watchOrder&&typeof v.watchOrder==='object'&&!Array.isArray(v.watchOrder)){watchOrder={...v.watchOrder};try{localStorage.setItem(WATCH_ORDER_KEY,JSON.stringify(watchOrder));}catch{}}
    if(Array.isArray(v.watchGroupOrder)){watchGroupOrder=v.watchGroupOrder.map(x=>String(x));try{localStorage.setItem(WATCH_GROUP_ORDER_KEY,JSON.stringify(watchGroupOrder));}catch{}}
    if(Array.isArray(v.hiddenWatchIds)){hiddenWatchIds=new Set(v.hiddenWatchIds.map(x=>String(x)));try{localStorage.setItem(WATCH_HIDDEN_KEY,JSON.stringify([...hiddenWatchIds]));}catch{}}
    if(Array.isArray(v.hiddenWatchGroups)){hiddenWatchGroups=new Set(v.hiddenWatchGroups.map(x=>String(x)));try{localStorage.setItem(WATCH_HIDDEN_GROUPS_KEY,JSON.stringify([...hiddenWatchGroups]));}catch{}}
    const vis=orderedWatchTabKeys();if(!vis.includes(watchGroup))watchGroup=vis[0]||'all';
  }finally{applyingShared=prev;}
  return true;
}
function saveWatchOrder(group,ids){watchOrder[group]=ids;try{localStorage.setItem(WATCH_ORDER_KEY,JSON.stringify(watchOrder));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function saveWatchGroupOrder(ids){watchGroupOrder=ids;try{localStorage.setItem(WATCH_GROUP_ORDER_KEY,JSON.stringify(ids));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function orderedWatchTabKeys(){const base=[...allWatchGroups(),...(hiddenWatchGroups.has('all')?[]:['all'])];const list=base.length?base:['all'];if(!watchGroupOrder.length)return list;const rank=new Map(watchGroupOrder.map((k,i)=>[k,i]));return [...list].sort((a,b)=>(rank.has(a)?rank.get(a):1e9)-(rank.has(b)?rank.get(b):1e9));}
function saveCustomWatchGroups(){try{localStorage.setItem(WATCH_CUSTOM_GROUPS_KEY,JSON.stringify(customWatchGroups));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function saveWatchAssetGroups(){try{localStorage.setItem(WATCH_ASSET_GROUP_KEY,JSON.stringify(watchAssetGroup));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function saveHiddenWatchIds(){try{localStorage.setItem(WATCH_HIDDEN_KEY,JSON.stringify([...hiddenWatchIds]));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function saveHiddenWatchGroups(){try{localStorage.setItem(WATCH_HIDDEN_GROUPS_KEY,JSON.stringify([...hiddenWatchGroups]));}catch{}if(!applyingShared)scheduleSyncWatchlist();}
function tvWatchChange(n){return Number.isFinite(n)?`${Math.abs(n)<0.005?'0.00':n.toFixed(2)}%`:'—';}
function renderWatchPriceHTML(a){if(!Number.isFinite(a?.price))return '';const txt=formatPrice(a,a.price);const tk=watchPriceTicks.get(a.id);if(tk&&tk.text===txt&&tk.dir&&tk.idx>=0&&tk.idx<txt.length){return `${escapeHTML(txt.slice(0,tk.idx))}<span class="tick-tail ${tk.dir>0?'tick-up':'tick-down'}">${escapeHTML(txt.slice(tk.idx))}</span>`;}return escapeHTML(txt);}
function removeWatchAsset(id){const removed=ASSETS.find(a=>a.id===id);let changed=false;if(id?.startsWith('sym_')&&removeSavedAsset(id)){changed=true;if(Object.prototype.hasOwnProperty.call(watchAssetGroup,id)){delete watchAssetGroup[id];saveWatchAssetGroups();}}else if(removed){hiddenWatchIds.add(id);saveHiddenWatchIds();changed=true;}if(changed){for(const grp of Object.keys(watchOrder))if(Array.isArray(watchOrder[grp]))saveWatchOrder(grp,watchOrder[grp].filter(x=>x!==id));scheduleSyncWatchlist();renderWatchlist();toast(`已从自选移除 ${removed?shortSymbol(removed.symbol):id}`);}}
function defaultAssetGroup(a){return a?.market||'自选';}
function assetGroup(a){const mapped=watchAssetGroup[a.id];return mapped&&allWatchGroups().includes(mapped)?mapped:defaultAssetGroup(a);}
function groupFilter(group,a){if(group==='all')return true;return assetGroup(a)===group;}
// Column sort (header click) is a view over the manual order; dragging a row while sorted keeps
// what the user sees, applies the move, and returns to manual order (as TradingView does).
const WATCH_SORT_KEY='research.terminal.watchSort.v1';
let watchSort=(()=>{try{return normalizeWatchSort(JSON.parse(localStorage.getItem(WATCH_SORT_KEY)||'null'));}catch{return normalizeWatchSort(null);}})();
function watchSortValue(a,key){if(key==='symbol')return shortSymbol(a.symbol);if(key==='price')return a.price;if(key==='change')return displayQuote(a).percent;if(key==='ext')return extSessionMeta(a.extendedQuote)?a.extendedQuote.changePercent:null;if(key==='cap')return a.marketCap;return null;}
function displayedWatchItems(group){return sortWatchItems(orderedWatchItems(group),watchSort,watchSortValue);}
function setWatchSort(next){watchSort=normalizeWatchSort(next);try{if(watchSort.key)localStorage.setItem(WATCH_SORT_KEY,JSON.stringify(watchSort));else localStorage.removeItem(WATCH_SORT_KEY);}catch{}}
const WATCH_SORT_LABELS={symbol:'商品',price:'最新价',change:'涨跌%',ext:'盘前后%',cap:'市值'};
function renderWatchSortHeader(){for(const b of document.querySelectorAll('[data-watch-sort]')){const key=b.dataset.watchSort,on=watchSort.key===key,dir=on?watchSort.dir:null;b.classList.toggle('sorted',on);b.dataset.sortDir=dir||'';b.setAttribute('aria-sort',dir==='asc'?'ascending':dir==='desc'?'descending':'none');b.title=`按${WATCH_SORT_LABELS[key]}排序${on?`（当前${dir==='asc'?'升序':'降序'}，再次点击${(key==='symbol'?dir==='asc':dir==='desc')?'反向':'恢复手动顺序'}）`:''}${key==='ext'?' · 前=盘前 后=盘后 夜=隔夜，下方小字为该时段价格':''}`;}}
let watchResortTimer=null;
function scheduleWatchResort(){if(workspaceStopping||!watchSort.key||watchResortTimer)return;watchResortTimer=setTimeout(()=>{watchResortTimer=null;if(workspaceStopping||draggingWatchId)return;const box=$('#watchlist-rows');if(!box)return;const dom=[...box.querySelectorAll('.watch-row[data-watch-id]')].map(r=>r.dataset.watchId).join(',');if(dom!==displayedWatchItems(watchGroup).map(a=>a.id).join(','))renderWatchlist();},1500);}
function orderedWatchItems(group){const list=ASSETS.filter(a=>!a.unavailable&&!hiddenWatchIds.has(a.id)&&groupFilter(group,a));const order=Array.isArray(watchOrder[group])?watchOrder[group]:[];if(!order.length)return list;const rank=new Map(order.map((id,i)=>[id,i]));return [...list].sort((x,y)=>{const rx=rank.has(x.id)?rank.get(x.id):1e9,ry=rank.has(y.id)?rank.get(y.id):1e9;return rx-ry;});}
function closeWatchGroupMenu(){const menu=$('#watch-group-menu');if(menu){menu.hidden=true;delete menu.dataset.assetId;delete menu.dataset.menuMode;}}
function moveAssetToGroup(assetId,targetGroup){
  const a=ASSETS.find(x=>x.id===assetId);if(!a||!allWatchGroups().includes(targetGroup))return;
  if(hiddenWatchIds.has(assetId)){hiddenWatchIds.delete(assetId);saveHiddenWatchIds();}
  const prevGroup=assetGroup(a);
  watchAssetGroup[assetId]=targetGroup;saveWatchAssetGroups();
  if(prevGroup!==targetGroup&&Array.isArray(watchOrder[prevGroup]))saveWatchOrder(prevGroup,watchOrder[prevGroup].filter(x=>x!==assetId));
  const cur=orderedWatchItems(targetGroup).map(x=>x.id).filter(x=>x!==assetId);
  saveWatchOrder(targetGroup,[assetId,...cur]);
  closeWatchGroupMenu();renderWatchlist();toast(`已将「${a.name}」移至「${targetGroup}」`);
}
function openWatchGroupMenu(assetId,anchorOrPoint,mode='group'){
  const a=ASSETS.find(x=>x.id===assetId);if(!a)return;
  let menu=$('#watch-group-menu');
  if(!menu){menu=document.createElement('div');menu.id='watch-group-menu';menu.className='watch-group-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.appendChild(menu);}
  if(mode==='group'&&!menu.hidden&&menu.dataset.assetId===assetId&&menu.dataset.menuMode==='group'){closeWatchGroupMenu();return;}
  const cur=assetGroup(a);menu.dataset.assetId=assetId;menu.dataset.menuMode=mode;
  if(mode==='full'){
    menu.innerHTML=`<div class="watch-group-menu-title">${escapeHTML(shortSymbol(a.symbol))} · ${escapeHTML(a.name)}</div><button type="button" data-pin-asset="${escapeHTML(a.id)}"><span>↑ 置顶到首位</span></button><div class="watch-group-menu-sep"></div><div class="watch-group-menu-title">移动到分组</div>${allWatchGroups().map(g=>`<button type="button" class="${g===cur?'active':''}" data-move-asset-id="${escapeHTML(a.id)}" data-move-target="${escapeHTML(g)}"><span>${escapeHTML(g)}</span>${g===cur?'<span>✓</span>':''}</button>`).join('')}<button type="button" data-move-new-group="${escapeHTML(a.id)}"><span>＋ 新建分组并移入…</span></button><div class="watch-group-menu-sep"></div><button type="button" class="danger" data-remove-watch="${escapeHTML(a.id)}"><span>× 从自选移除</span></button>`;
  }else{
    menu.innerHTML=`<div class="watch-group-menu-title">移动「${escapeHTML(a.name)}」到</div>${allWatchGroups().map(g=>`<button type="button" class="${g===cur?'active':''}" data-move-asset-id="${escapeHTML(a.id)}" data-move-target="${escapeHTML(g)}"><span>${escapeHTML(g)}</span>${g===cur?'<span>✓</span>':''}</button>`).join('')}<div class="watch-group-menu-sep"></div><button type="button" data-move-new-group="${escapeHTML(a.id)}"><span>＋ 新建分组并移入…</span></button>`;
  }
  menu.hidden=false;const mw=menu.offsetWidth||180,mh=menu.offsetHeight||240;
  let left,top;
  if(anchorOrPoint&&typeof anchorOrPoint.getBoundingClientRect==='function'){
    const r=anchorOrPoint.getBoundingClientRect();
    left=Math.max(8,Math.min(r.right-mw,window.innerWidth-mw-8));
    top=r.bottom+4+mh<=window.innerHeight-8?r.bottom+4:Math.max(8,r.top-mh-4);
  }else{
    const px=anchorOrPoint?.x??window.innerWidth/2,py=anchorOrPoint?.y??window.innerHeight/2;
    left=px+mw<=window.innerWidth-8?Math.max(8,px):Math.max(8,window.innerWidth-mw-8);
    top=py+mh<=window.innerHeight-8?Math.max(8,py):Math.max(8,py-mh);
  }
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
}
function openWatchGroupManager(pendingAssetId=null){
  closeWatchGroupMenu();
  openUtility(pendingAssetId?'新建分组并移入':'管理自选分组','WATCHLIST GROUPS',`<form class="settings-form" id="watch-group-create-form"><label>新建自选分组<div style="display:flex;gap:8px"><input id="new-watch-group-name" maxlength="16" placeholder="例如：贵金属、核心观察、黄金" aria-label="分组名称"/><button type="submit" class="primary-button">${pendingAssetId?'创建并移入':'创建分组'}</button></div></label><p class="settings-status" id="watch-group-mgr-err"></p></form><p class="settings-hint">支持跨组长按拖动、右键切换、行内快速移入，以及在右下角详情卡片换组；按品种市场分类自动生成的默认分组保留固定。</p><div class="watch-group-mgr-list" id="watch-group-mgr-list"></div>`);
  const input=$('#new-watch-group-name'),errEl=$('#watch-group-mgr-err'),listEl=$('#watch-group-mgr-list');
  const validateName=(raw,exclude='')=>{const name=String(raw||'').trim();if(!name)return {error:'请输入分组名称'};if(name.length>16)return {error:'分组名称请控制在 16 个字符以内'};if(name==='all'||name==='全部'){if(!exclude&&hiddenWatchGroups.has('all'))return {restore:'all'};return {error:'不能使用保留名称'};}if(!exclude&&hiddenWatchGroups.has(name))return {restore:name};if(name!==exclude&&allRawWatchGroups().includes(name))return {error:`分组「${name}」已存在`};return {name};};
  const renderMgrList=()=>{let html=customWatchGroups.length?customWatchGroups.map(g=>{const cnt=ASSETS.filter(a=>!a.unavailable&&assetGroup(a)===g).length;return `<div class="watch-group-mgr-row" data-mgr-group="${escapeHTML(g)}"><strong>${escapeHTML(g)} <span class="muted">(${cnt})</span></strong><button type="button" class="secondary-button" data-rename-group="${escapeHTML(g)}">重命名</button><button type="button" class="secondary-button" data-delete-group="${escapeHTML(g)}">删除</button></div>`;}).join(''):'<div class="no-results">尚未创建自定义分组，可在上方输入名称新建</div>';if(hiddenWatchGroups.size){html+='<div class="watch-group-menu-title" style="margin-top:12px">已删除的默认列表（点击恢复）</div>'+[...hiddenWatchGroups].map(g=>{const label=g==='all'?'全部':g;return `<div class="watch-group-mgr-row" data-mgr-group="${escapeHTML(g)}"><strong>${escapeHTML(label)}</strong><button type="button" class="secondary-button" data-restore-group="${escapeHTML(g)}">恢复</button></div>`;}).join('');}listEl.innerHTML=html;};
  $('#watch-group-create-form').onsubmit=e=>{e.preventDefault();errEl.textContent='';const check=validateName(input.value);if(check.error){errEl.textContent=check.error;input.focus();return;}if(check.restore){restoreWatchGroup(check.restore);if(pendingAssetId&&check.restore!=='all'){moveAssetToGroup(pendingAssetId,check.restore);closeDialog('utility-dialog');return;}input.value='';renderMgrList();return;}customWatchGroups.push(check.name);saveCustomWatchGroups();watchGroup=check.name;try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}if(pendingAssetId){moveAssetToGroup(pendingAssetId,check.name);closeDialog('utility-dialog');return;}input.value='';renderMgrList();renderWatchlist();toast(`已创建分组「${check.name}」`);};
  listEl.onclick=e=>{const ren=e.target.closest('[data-rename-group]'),del=e.target.closest('[data-delete-group]'),rest=e.target.closest('[data-restore-group]'),cancel=e.target.closest('[data-cancel-rename]'),save=e.target.closest('[data-save-rename]');
    if(ren){const oldName=ren.dataset.renameGroup,row=ren.closest('.watch-group-mgr-row');row.innerHTML=`<input class="rename-group-input" maxlength="16" value="${escapeHTML(oldName)}"/><button type="button" class="primary-button" data-save-rename="${escapeHTML(oldName)}">保存</button><button type="button" class="secondary-button" data-cancel-rename="1">取消</button>`;row.querySelector('input').focus();return;}
    if(cancel){renderMgrList();return;}
    if(save){const oldName=save.dataset.saveRename,row=save.closest('.watch-group-mgr-row'),check=validateName(row.querySelector('.rename-group-input')?.value,oldName);if(check.error){errEl.textContent=check.error;return;}errEl.textContent='';if(check.name!==oldName){customWatchGroups=customWatchGroups.map(x=>x===oldName?check.name:x);saveCustomWatchGroups();for(const k of Object.keys(watchAssetGroup))if(watchAssetGroup[k]===oldName)watchAssetGroup[k]=check.name;saveWatchAssetGroups();if(Array.isArray(watchOrder[oldName])){watchOrder[check.name]=watchOrder[oldName];delete watchOrder[oldName];saveWatchOrder(check.name,watchOrder[check.name]);}if(watchGroupOrder.includes(oldName))saveWatchGroupOrder(watchGroupOrder.map(x=>x===oldName?check.name:x));if(watchGroup===oldName){watchGroup=check.name;try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}}renderWatchlist();toast(`已重命名为「${check.name}」`);}renderMgrList();return;}
    if(rest){restoreWatchGroup(rest.dataset.restoreGroup);renderMgrList();return;}
    if(del){deleteWatchGroup(del.dataset.deleteGroup);renderMgrList();}
  };
  renderMgrList();setTimeout(()=>input.focus(),20);
}
function watchTabGlyph(key,keys){
  if(key==='all')return '全';
  const s=String(key||'').trim();
  if(!s)return '?';
  const ch=[...s][0];
  const up=ch.toUpperCase();
  if(/^[A-Za-z0-9]+$/.test(s)&&s.length>=2){
    const clash=keys.some(k=>k!==key&&k!=='all'&&[...String(k||'').trim()][0]?.toUpperCase()===up);
    if(clash)return s.slice(0,2).toUpperCase();
  }
  return up;
}
let watchTabTipEl=null;
function hideWatchTabTip(){if(watchTabTipEl)watchTabTipEl.hidden=true;}
function showWatchTabTip(btn){
  const label=btn?.dataset?.tabLabel;if(!label||draggingTabKey||draggingWatchId)return;
  if(!watchTabTipEl){watchTabTipEl=document.createElement('div');watchTabTipEl.className='watch-tab-tip';watchTabTipEl.hidden=true;document.body.appendChild(watchTabTipEl);}
  watchTabTipEl.textContent=label;watchTabTipEl.hidden=false;
  const r=btn.getBoundingClientRect(),w=watchTabTipEl.offsetWidth||48;
  const left=Math.max(w/2+8,Math.min(window.innerWidth-w/2-8,r.left+r.width/2));
  watchTabTipEl.style.left=`${Math.round(left)}px`;
  watchTabTipEl.style.top=`${Math.round(Math.max(36,r.top-8))}px`;
}
// Hide every built-in market list (and 全部) in one step; 自选 and user lists stay.
// Hidden lists can be restored one by one in “新建或管理列表”.
const predefinedWatchTabs=()=>orderedWatchTabKeys().filter(g=>g==='all'||(builtinWatchGroups().includes(g)&&!customWatchGroups.includes(g)));
function predefinedWatchMenuHTML(){return predefinedWatchTabs().length?`<button type="button" class="danger" data-delete-predefined-watch="1"><span>🗑 一键删除全部预设列表</span></button>`:'';}
function deletePredefinedWatchGroups(){
  const targets=predefinedWatchTabs();if(!targets.length)return;
  if(!confirm(`删除全部 ${targets.length} 个预设列表（${targets.map(g=>g==='all'?'全部':g).join('、')}）？\n“自选”和自建列表会保留，可在“新建或管理列表”中恢复。`))return;
  for(const g of targets)hiddenWatchGroups.add(g);hiddenWatchGroups.delete('自选');saveHiddenWatchGroups();
  saveWatchGroupOrder(watchGroupOrder.filter(x=>!targets.includes(x)));
  watchGroup=orderedWatchTabKeys()[0]||'自选';try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}
  renderWatchlist();toast(`已删除 ${targets.length} 个预设列表`);
}
function deleteWatchGroup(grp){
  const keys=orderedWatchTabKeys();
  if(!keys.includes(grp))return false;
  if(keys.length<=1){toast('至少保留一个市场列表');return false;}
  const label=grp==='all'?'全部':grp;
  if(customWatchGroups.includes(grp)){
    customWatchGroups=customWatchGroups.filter(x=>x!==grp);saveCustomWatchGroups();
    const fallback=allWatchGroups().includes('自选')?'自选':(allWatchGroups()[0]||'自选');
    for(const k of Object.keys(watchAssetGroup))if(watchAssetGroup[k]===grp)watchAssetGroup[k]=fallback;
    saveWatchAssetGroups();
    if(Object.prototype.hasOwnProperty.call(watchOrder,grp)){delete watchOrder[grp];try{localStorage.setItem(WATCH_ORDER_KEY,JSON.stringify(watchOrder));}catch{}}
    if(watchGroupOrder.includes(grp))saveWatchGroupOrder(watchGroupOrder.filter(x=>x!==grp));
    if(watchGroup===grp){watchGroup=orderedWatchTabKeys()[0]||'all';try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}}
    renderWatchlist();toast(`已删除列表「${label}」，组内品种已移至「${fallback}」`);
    return true;
  }
  hiddenWatchGroups.add(grp);saveHiddenWatchGroups();
  if(watchGroupOrder.includes(grp))saveWatchGroupOrder(watchGroupOrder.filter(x=>x!==grp));
  if(watchGroup===grp){watchGroup=orderedWatchTabKeys()[0]||'all';try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}}
  renderWatchlist();toast(`已删除列表「${label}」（可在“新建或管理列表”中恢复）`);
  return true;
}
function restoreWatchGroup(grp){
  if(!hiddenWatchGroups.has(grp))return false;
  hiddenWatchGroups.delete(grp);saveHiddenWatchGroups();
  watchGroup=grp;try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}
  renderWatchlist();toast(`已恢复列表「${grp==='all'?'全部':grp}」`);
  return true;
}
function openWatchTabContextMenu(groupKey,point){
  hideWatchTabTip();
  let menu=$('#watch-group-menu');
  if(!menu){menu=document.createElement('div');menu.id='watch-group-menu';menu.className='watch-group-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.appendChild(menu);}
  menu.dataset.assetId='';menu.dataset.menuMode='tab';
  const keys=orderedWatchTabKeys();
  const hasGroup=Boolean(groupKey)&&keys.includes(groupKey);
  const isCustom=hasGroup&&customWatchGroups.includes(groupKey);
  const label=groupKey==='all'?'全部':groupKey;
  const cnt=hasGroup?orderedWatchItems(groupKey).length:0;
  let html='';
  if(hasGroup){
    html=`<div class="watch-group-menu-title">列表「${escapeHTML(label)}」· ${cnt} 个品种</div>`;
    if(keys.length>1)html+=`<button type="button" class="danger" data-delete-watch-tab="${escapeHTML(groupKey)}"><span>× 删除列表「${escapeHTML(label)}」</span></button>`;
    if(isCustom)html+=`<button type="button" data-rename-watch-tab="${escapeHTML(groupKey)}"><span>✎ 重命名列表</span></button>`;
    html+='<div class="watch-group-menu-sep"></div>';
  }else{
    html='<div class="watch-group-menu-title">市场列表</div>';
  }
  html+=`<button type="button" data-manage-watch-groups="1"><span>＋ 新建或管理列表…</span></button>${predefinedWatchMenuHTML()}`;
  menu.innerHTML=html;
  menu.hidden=false;
  const mw=menu.offsetWidth||190,mh=menu.offsetHeight||160;
  const px=point?.x??window.innerWidth/2,py=point?.y??window.innerHeight/2;
  const left=px+mw<=window.innerWidth-8?Math.max(8,px):Math.max(8,window.innerWidth-mw-8);
  const top=py+mh<=window.innerHeight-8?Math.max(8,py):Math.max(8,py-mh);
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
}
function openWatchHeaderMenu(anchorBtn){
  hideWatchTabTip();
  let menu=$('#watch-group-menu');
  if(!menu){menu=document.createElement('div');menu.id='watch-group-menu';menu.className='watch-group-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.appendChild(menu);}
  if(!menu.hidden&&menu.dataset.menuMode==='header'){closeWatchGroupMenu();return;}
  menu.dataset.assetId='';menu.dataset.menuMode='header';
  const keys=orderedWatchTabKeys();
  const canDel=keys.length>1;
  const rows=keys.map(g=>{
    const isAll=g==='all',label=isAll?'全部':g,glyph=watchTabGlyph(g,keys),cnt=orderedWatchItems(g).length,act=watchGroup===g;
    return `<div class="watch-hdr-row"><button type="button" class="${act?'active':''}" data-select-watch-tab="${escapeHTML(g)}"><span class="watch-hdr-main"><i class="watch-hdr-dot${act?' active':''}">${escapeHTML(glyph)}</i><span>${escapeHTML(label)}</span></span><small class="muted">${cnt}${act?' ✓':''}</small></button>${canDel?`<button type="button" class="watch-hdr-del" data-delete-watch-tab="${escapeHTML(g)}" title="删除列表「${escapeHTML(label)}」" aria-label="删除列表 ${escapeHTML(label)}">×</button>`:''}</div>`;
  }).join('');
  menu.innerHTML=`<div class="watch-group-menu-title">切换或管理市场列表</div>${rows}<div class="watch-group-menu-sep"></div><button type="button" data-manage-watch-groups="1"><span>＋ 新建或管理列表…</span></button>${predefinedWatchMenuHTML()}<div class="watch-group-menu-sep"></div><div class="watch-group-menu-title">显示列</div><button type="button" data-toggle-watch-col="ext"><span>${watchCols.ext?'☑':'☐'} 盘前 / 盘后 / 隔夜 涨跌%</span></button><button type="button" data-toggle-watch-col="cap"><span>${watchCols.cap?'☑':'☐'} 市值</span></button>`;
  menu.hidden=false;
  const r=anchorBtn.getBoundingClientRect(),mw=menu.offsetWidth||215,mh=menu.offsetHeight||280;
  const left=Math.max(8,Math.min(r.left,window.innerWidth-mw-8));
  const top=r.bottom+4+mh<=window.innerHeight-8?r.bottom+4:Math.max(8,r.top-mh-4);
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
}
function renderWatchTabs(){
  const tabs=$('#watchlist-tabs');if(!tabs)return;
  tabs.hidden=readInteraction().marketCategories==='list';
  const keys=orderedWatchTabKeys();
  if(!keys.includes(watchGroup)){watchGroup=keys[0]||'all';}
  const hdrName=$('#watch-header-name');if(hdrName)hdrName.textContent=watchGroup==='all'?'全部':watchGroup;
  tabs.innerHTML=`${keys.map(g=>{
    const label=g==='all'?'全部':g;
    const glyph=watchTabGlyph(g,keys);
    const two=[...glyph].length>=2;
    const act=watchGroup===g;
    return `<button type="button" class="watch-tab-circle${act?' active':''}${two?' is-two':''}" data-watch-group="${escapeHTML(g)}" data-tab-label="${escapeHTML(label)}" aria-label="${escapeHTML(label)}">${escapeHTML(glyph)}</button>`;
  }).join('')}<button type="button" class="watchlist-tab-add watch-tab-circle" data-manage-watch-groups="1" data-tab-label="新建或管理列表" aria-label="新建或管理列表">＋</button>`;
  tabs.querySelector('button.active')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
}
function bindWatchlistDnD(){if(watchDndReady)return;const box=$('#watchlist-rows'),tabs=$('#watchlist-tabs');if(!box)return;watchDndReady=true;
  box.addEventListener('dragstart',e=>e.preventDefault());
  tabs?.addEventListener('dragstart',e=>e.preventDefault());
  const clearMarks=()=>box.querySelectorAll('.drag-over-top,.drag-over-bottom').forEach(el=>el.classList.remove('drag-over-top','drag-over-bottom'));
  const clearTabMarks=()=>tabs?.querySelectorAll('.drag-over-tab,.tab-drop-left,.tab-drop-right').forEach(el=>el.classList.remove('drag-over-tab','tab-drop-left','tab-drop-right'));
  let pressTimer=null,pressInfo=null,dragGhost=null;
  let tabPressTimer=null,tabPressInfo=null,tabGhost=null,tabDropTarget=null;
  const detachWin=()=>{window.removeEventListener('pointermove',onWinMove,true);window.removeEventListener('pointerup',onWinUp,true);window.removeEventListener('pointercancel',onWinCancel,true);window.removeEventListener('blur',onWinCancel);window.removeEventListener('keydown',onWinKey,true);};
  const cleanupDrag=()=>{
    if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}
    if(tabPressTimer){clearTimeout(tabPressTimer);tabPressTimer=null;}
    if(dragGhost){dragGhost.remove();dragGhost=null;}
    if(tabGhost){tabGhost.remove();tabGhost=null;}
    pressInfo=null;tabPressInfo=null;tabDropTarget=null;clearMarks();clearTabMarks();
    document.body.classList.remove('watch-long-dragging');
    box.querySelectorAll('.watch-row.dragging').forEach(el=>el.classList.remove('dragging'));
    tabs?.querySelectorAll('.tab-dragging').forEach(el=>el.classList.remove('tab-dragging'));
    detachWin();
  };
  const updateHover=(cx,cy)=>{
    const br=box.getBoundingClientRect();
    if(cx>=br.left&&cx<=br.right){
      if(cy>=br.top&&cy<br.top+30)box.scrollTop-=8;
      else if(cy<=br.bottom&&cy>br.bottom-30)box.scrollTop+=8;
    }
    clearMarks();clearTabMarks();
    for(const btn of tabs?.querySelectorAll('[data-watch-group]')||[]){
      if(btn.dataset.watchGroup==='all')continue;
      const tr=btn.getBoundingClientRect();
      if(cx>=tr.left&&cx<=tr.right&&cy>=tr.top&&cy<=tr.bottom){btn.classList.add('drag-over-tab');return;}
    }
    const rows=[...box.querySelectorAll('.watch-row')].filter(rEl=>rEl.dataset.watchId!==draggingWatchId);
    if(!rows.length)return;
    if(cx>=br.left-24&&cx<=br.right+24){
      for(const rEl of rows){
        const rr=rEl.getBoundingClientRect();
        if(cy>=rr.top&&cy<=rr.bottom){rEl.classList.add(cy<rr.top+rr.height/2?'drag-over-top':'drag-over-bottom');return;}
      }
      if(cy<rows[0].getBoundingClientRect().top){rows[0].classList.add('drag-over-top');return;}
      if(cy<=br.bottom+48){rows[rows.length-1].classList.add('drag-over-bottom');}
    }
  };
  const updateTabHover=(cx,cy)=>{
    clearTabMarks();tabDropTarget=null;
    const btns=[...(tabs?.querySelectorAll('[data-watch-group]')||[])].filter(b=>b.dataset.watchGroup!==draggingTabKey);
    if(!btns.length)return;
    let rowBtns=btns.filter(b=>{const r=b.getBoundingClientRect();return cy>=r.top-8&&cy<=r.bottom+8;});
    if(!rowBtns.length)rowBtns=btns;
    let best=null,bestDist=Infinity;
    for(const b of rowBtns){
      const r=b.getBoundingClientRect();
      if(cx>=r.left&&cx<=r.right&&cy>=r.top-8&&cy<=r.bottom+8){best=b;break;}
      const dist=Math.hypot(cx-(r.left+r.width/2),cy-(r.top+r.height/2));
      if(dist<bestDist){bestDist=dist;best=b;}
    }
    if(!best)return;
    const br=best.getBoundingClientRect(),before=cx<br.left+br.width/2;
    best.classList.add(before?'tab-drop-left':'tab-drop-right');
    tabDropTarget={key:best.dataset.watchGroup,before};
  };
  const startLongDrag=()=>{
    pressTimer=null;if(!pressInfo||!pressInfo.row.isConnected){cleanupDrag();return;}
    closeWatchGroupMenu();window.getSelection?.()?.removeAllRanges?.();
    draggingWatchId=pressInfo.id;
    pressInfo.row.classList.add('dragging');
    document.body.classList.add('watch-long-dragging');
    const ghost=pressInfo.row.cloneNode(true);
    ghost.className='watch-row watch-drag-ghost';
    ghost.removeAttribute('data-select-asset');ghost.removeAttribute('data-watch-id');
    const r=pressInfo.rect;
    Object.assign(ghost.style,{left:`${r.left}px`,top:`${pressInfo.curY-pressInfo.offsetY}px`,width:`${r.width}px`,height:`${r.height}px`,margin:'0'});
    document.body.appendChild(ghost);dragGhost=ghost;
    updateHover(pressInfo.curX,pressInfo.curY);
  };
  const startTabLongDrag=()=>{
    tabPressTimer=null;if(!tabPressInfo||!tabPressInfo.btn.isConnected){cleanupDrag();return;}
    closeWatchGroupMenu();window.getSelection?.()?.removeAllRanges?.();
    hideWatchTabTip();
    draggingTabKey=tabPressInfo.key;
    tabPressInfo.btn.classList.add('tab-dragging');
    document.body.classList.add('watch-long-dragging');
    const ghost=document.createElement('div');
    ghost.className='watch-tab-ghost';
    ghost.textContent=tabPressInfo.btn.dataset.tabLabel||tabPressInfo.btn.textContent;
    Object.assign(ghost.style,{left:`${tabPressInfo.curX-tabPressInfo.offsetX}px`,top:`${tabPressInfo.curY-tabPressInfo.offsetY}px`});
    document.body.appendChild(ghost);tabGhost=ghost;
    updateTabHover(tabPressInfo.curX,tabPressInfo.curY);
  };
  const onWinMove=e=>{
    if(tabPressInfo){
      tabPressInfo.curX=e.clientX;tabPressInfo.curY=e.clientY;
      if(!draggingTabKey){
        const moved=Math.hypot(e.clientX-tabPressInfo.startX,e.clientY-tabPressInfo.startY);
        if(tabPressInfo.pointerType==='mouse'){if(moved>6)startTabLongDrag();}
        else if(moved>8)cleanupDrag();
        return;
      }
      if(tabGhost){
        tabGhost.style.left=`${e.clientX-tabPressInfo.offsetX}px`;
        tabGhost.style.top=`${Math.max(8,Math.min(window.innerHeight-36,e.clientY-tabPressInfo.offsetY))}px`;
      }
      updateTabHover(e.clientX,e.clientY);
      return;
    }
    if(!pressInfo)return;
    pressInfo.curX=e.clientX;pressInfo.curY=e.clientY;
    if(!draggingWatchId){
      if(Math.hypot(e.clientX-pressInfo.startX,e.clientY-pressInfo.startY)>10)cleanupDrag();
      return;
    }
    if(dragGhost){
      const left=pressInfo.rect.left+(e.clientX-pressInfo.startX);
      const top=Math.max(8,Math.min(window.innerHeight-pressInfo.rect.height-8,e.clientY-pressInfo.offsetY));
      dragGhost.style.left=`${left}px`;dragGhost.style.top=`${top}px`;
    }
    updateHover(e.clientX,e.clientY);
  };
  const onWinUp=e=>{
    if(draggingTabKey){
      e.preventDefault();suppressWatchClickUntil=Date.now()+300;
      const dragKey=draggingTabKey,drop=tabDropTarget;
      cleanupDrag();draggingTabKey=null;
      if(drop&&drop.key!==dragKey){
        const keys=orderedWatchTabKeys(),from=keys.indexOf(dragKey);
        if(from>=0){keys.splice(from,1);let to=keys.indexOf(drop.key);if(to>=0){if(!drop.before)to++;keys.splice(to,0,dragKey);saveWatchGroupOrder(keys);}}
        renderWatchTabs();
      }
      return;
    }
    if(!draggingWatchId){cleanupDrag();return;}
    e.preventDefault();suppressWatchClickUntil=Date.now()+300;
    const dragId=draggingWatchId;
    const tabTarget=tabs?.querySelector('.drag-over-tab')?.dataset.watchGroup;
    const rowTop=box.querySelector('.watch-row.drag-over-top'),rowBot=box.querySelector('.watch-row.drag-over-bottom');
    const rowTarget=rowTop||rowBot,insertBefore=Boolean(rowTop);
    cleanupDrag();draggingWatchId=null;
    if(tabTarget&&tabTarget!=='all'){watchRenderDeferred=false;moveAssetToGroup(dragId,tabTarget);return;}
    if(rowTarget&&rowTarget.dataset.watchId!==dragId){
      const ids=displayedWatchItems(watchGroup).map(x=>x.id),from=ids.indexOf(dragId);
      if(from>=0){ids.splice(from,1);let to=ids.indexOf(rowTarget.dataset.watchId);if(to>=0){if(!insertBefore)to++;ids.splice(to,0,dragId);saveWatchOrder(watchGroup,ids);if(watchSort.key){setWatchSort(null);toast('已按拖动结果保存顺序，列排序已关闭');}}}
      watchRenderDeferred=false;renderWatchlist();return;
    }
    if(watchRenderDeferred){watchRenderDeferred=false;renderWatchlist();}
  };
  const onWinCancel=()=>{const wasWatch=Boolean(draggingWatchId);cleanupDrag();draggingWatchId=null;draggingTabKey=null;if(wasWatch&&watchRenderDeferred){watchRenderDeferred=false;renderWatchlist();}};
  const onWinKey=e=>{if(e.key==='Escape')onWinCancel();};
  const bindWin=()=>{window.addEventListener('pointermove',onWinMove,true);window.addEventListener('pointerup',onWinUp,true);window.addEventListener('pointercancel',onWinCancel,true);window.addEventListener('blur',onWinCancel);window.addEventListener('keydown',onWinKey,true);};
  box.addEventListener('pointerdown',e=>{
    if(e.button!==0||draggingWatchId||draggingTabKey||e.target.closest('button'))return;
    const row=e.target.closest('.watch-row');if(!row)return;
    cleanupDrag();
    const r=row.getBoundingClientRect();
    pressInfo={id:row.dataset.watchId,row,startX:e.clientX,startY:e.clientY,curX:e.clientX,curY:e.clientY,offsetY:e.clientY-r.top,rect:r};
    bindWin();
    pressTimer=setTimeout(startLongDrag,200);
  });
  tabs?.addEventListener('pointerdown',e=>{
    if(e.button!==0||draggingWatchId||draggingTabKey)return;
    const btn=e.target.closest('[data-watch-group]');if(!btn)return;
    cleanupDrag();hideWatchTabTip();
    const r=btn.getBoundingClientRect();
    tabPressInfo={key:btn.dataset.watchGroup,btn,pointerType:e.pointerType,startX:e.clientX,startY:e.clientY,curX:e.clientX,curY:e.clientY,offsetX:e.clientX-r.left,offsetY:e.clientY-r.top,rect:r};
    bindWin();
    tabPressTimer=setTimeout(startTabLongDrag,e.pointerType==='mouse'?200:420);
  });
  tabs?.addEventListener('scroll',()=>{if(tabPressTimer){clearTimeout(tabPressTimer);tabPressTimer=null;}if(!draggingTabKey&&tabPressInfo)cleanupDrag();hideWatchTabTip();},{passive:true});
  tabs?.addEventListener('wheel',e=>{if(tabs.scrollWidth>tabs.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();tabs.scrollLeft+=e.deltaY;}},{passive:false});
  tabs?.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const b=e.target.closest('[data-tab-label]');if(b)showWatchTabTip(b);});
  tabs?.addEventListener('pointerout',e=>{const nxt=e.relatedTarget?.closest?.('[data-tab-label]');if(!nxt||!tabs.contains(nxt))hideWatchTabTip();});
  tabs?.addEventListener('pointerleave',hideWatchTabTip);
  tabs?.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();if(tabPressTimer){clearTimeout(tabPressTimer);tabPressTimer=null;}cleanupDrag();const btn=e.target.closest('[data-watch-group]');openWatchTabContextMenu(btn?.dataset?.watchGroup||'',{x:e.clientX,y:e.clientY});});
  box.addEventListener('scroll',closeWatchGroupMenu,{passive:true});
  box.addEventListener('contextmenu',e=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}const row=e.target.closest('.watch-row');if(!row)return;e.preventDefault();openWatchGroupMenu(row.dataset.watchId,{x:e.clientX,y:e.clientY},'full');});
  document.addEventListener('contextmenu',e=>{if(!e.target.closest('.watch-row,#watchlist-tabs'))closeWatchGroupMenu();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeWatchGroupMenu();});
  box.addEventListener('keydown',e=>{const row=e.target.closest('.watch-row');if(!row||e.target.closest('button'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();selectAsset(row.dataset.selectAsset);}});
}
function formatSignedDelta(a,val){if(!Number.isFinite(val))return '—';const dec=a?.decimals??2;const txt=new Intl.NumberFormat('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec}).format(Math.abs(val));return `${val>=0?'+':'-'}${txt}`;}
function formatCompactVol(v){if(!Number.isFinite(v)||v<0)return '—';const abs=Math.abs(v);if(abs>=1e9)return `${(v/1e9).toFixed(2)}B`;if(abs>=1e6)return `${(v/1e6).toFixed(2)}M`;if(abs>=1e3)return `${(v/1e3).toFixed(2)}K`;return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v);}
function applyWatchDetailHeight(h){
  const card=$('#watch-detail-card');if(!card)return null;
  if(watchDetailCollapsed||h==null||!Number.isFinite(h)){card.style.height='';return null;}
  const sec=card.closest('.watchlist');
  const secH=sec?sec.getBoundingClientRect().height:0;
  const maxH=secH>180?Math.max(80,Math.round(secH-190)):460;
  const clamped=Math.round(Math.max(56,Math.min(maxH,h)));
  card.style.height=`${clamped}px`;
  return clamped;
}
function bindWatchDetailResizer(){
  if(watchDetailResizerReady)return;
  const bar=$('#watch-detail-resizer');if(!bar)return;
  watchDetailResizerReady=true;
  let dragging=false,startY=0,startH=0,curH=null;
  const detach=()=>{window.removeEventListener('pointermove',onMove,true);window.removeEventListener('pointerup',onUp,true);window.removeEventListener('pointercancel',onCancel,true);window.removeEventListener('blur',onCancel);};
  const stop=save=>{
    if(!dragging)return;
    dragging=false;
    bar.classList.remove('dragging');
    document.body.classList.remove('watch-detail-resizing');
    detach();
    if(save&&curH!=null){watchDetailHeight=curH;try{localStorage.setItem(WATCH_DETAIL_HEIGHT_KEY,String(curH));}catch{}}
  };
  const onMove=ev=>{if(!dragging)return;ev.preventDefault();curH=applyWatchDetailHeight(startH+(startY-ev.clientY));};
  const onUp=()=>stop(true);
  const onCancel=()=>stop(false);
  bar.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const card=$('#watch-detail-card');if(!card)return;
    e.preventDefault();
    if(watchDetailCollapsed){watchDetailCollapsed=false;try{localStorage.setItem(WATCH_DETAIL_COLLAPSED_KEY,'0');}catch{}renderWatchDetail();}
    startY=e.clientY;
    startH=card.getBoundingClientRect().height||160;
    curH=startH;
    dragging=true;
    bar.classList.add('dragging');
    document.body.classList.add('watch-detail-resizing');
    window.addEventListener('pointermove',onMove,true);
    window.addEventListener('pointerup',onUp,true);
    window.addEventListener('pointercancel',onCancel,true);
    window.addEventListener('blur',onCancel);
  });
  bar.addEventListener('dblclick',()=>{
    watchDetailHeight=null;
    try{localStorage.removeItem(WATCH_DETAIL_HEIGHT_KEY);}catch{}
    if(watchDetailCollapsed){watchDetailCollapsed=false;try{localStorage.setItem(WATCH_DETAIL_COLLAPSED_KEY,'0');}catch{}}
    renderWatchDetail();
  });
  window.addEventListener('resize',()=>{if(watchDetailHeight!=null)applyWatchDetailHeight(watchDetailHeight);});
}
const watchDayRequests=new Map();
function ensureWatchDayData(c,snap){
  const source=snap?.source?.id;if(workspaceStopping||!source||watchDetailCollapsed&&readInteraction().changeBasis!=='day'&&!snap?.source?.priceBasis?.events?.length)return;
  const key=`${c.assetId}:${source}:${readInteraction().priceAdjustment}:${readInteraction().adjustmentBaseDate}`,now=Date.now(),last=watchDayRequests.get(key);if(last&&(last.busy||now-last.time<60000))return;
  const mapping=assetById(c.assetId)?.sources?.find(s=>s.id===source);if(mapping?.timeframes&&!mapping.timeframes.includes('1d'))return;
  if(watchDayRequests.size>=128)for(const [old,value]of watchDayRequests){if(!value.busy){watchDayRequests.delete(old);break;}}
  watchDayRequests.set(key,{busy:true,time:now});
  void fetchBars(c.assetId,'1d',{source,limit:2}).catch(()=>{}).finally(()=>{watchDayRequests.set(key,{busy:false,time:Date.now()});if(!workspaceStopping)updateWatchlistQuotesInPlace();});
}
function renderWatchDetail(){
  bindWatchDetailResizer();
  const host=$('#watch-detail-card');if(!host)return;
  const c=activeConfig(),a=assetById(c?.assetId);if(!a){host.innerHTML='';return;}
  const srcId=c.source||'auto',snap=getSnapshot(c.assetId,c.timeframe,srcId);
  ensureWatchDayData(c,snap);
  const candidate=getSnapshot(c.assetId,'1d',snap?.source?.id||srcId)||getSnapshot(c.assetId,'1d',srcId)||getSnapshot(c.assetId,'1d','auto');
  const daySnap=candidate&&(!snap||candidate.source?.id===snap.source?.id&&candidate.source?.symbol===snap.source?.symbol)?candidate:null;
  const dayBars=daySnap?.bars||[],bars=dayBars;
  const lastBar=bars.at(-1),prevBar=bars.length>=2?bars.at(-2):null;
  const q=displayQuote(a,snap||daySnap),price=q.price,changePct=q.percent,absChange=q.change;
  const currency=a.currency||(/USDT$/i.test(a.symbol)?'USDT':'');
  const statusText=snap?.error?'刷新失败 · 缓存':(snap?.delay?.label||daySnap?.delay?.label||a.quoteDelay||'等待真实行情');
  const quoteTime=snap?.quote?.time||snap?.asOf||daySnap?.quote?.time||daySnap?.asOf||a.quoteTime;
  const volStr=formatCompactVol(lastBar?.volume);
  const rangeStr=lastBar&&Number.isFinite(lastBar.low)&&Number.isFinite(lastBar.high)?`${formatPrice(a,lastBar.low)} – ${formatPrice(a,lastBar.high)}`:'—';
  const openStr=lastBar&&Number.isFinite(lastBar.open)?formatPrice(a,lastBar.open):'—';
  const prevCloseStr=prevBar&&Number.isFinite(prevBar.close)?formatPrice(a,prevBar.close):'—';
  const codeShort=shortSymbol(a.symbol),exText=a.exchange||a.market||'';
  const ext=(snap?.source?.id==='tradingview'?snap.quote?.extended:null)??null,extMeta=extSessionMeta(ext);
  const extView=extMeta?{kind:extMeta.kind,label:extMeta.fullLabel,price:formatPrice(a,ext.price),currency,delta:formatSignedDelta(a,ext.change),percent:sign(ext.changePercent),tone:tone(ext.changePercent),timeText:ext.time?`最后更新于 ${formatTime(ext.time)}`:'',title:`${extMeta.fullLabel}${ext.time?` · ${formatTime(ext.time)}`:''}`}:null;
  updateWatchDetailCard(host,{
    assetId:a.id,iconKey:JSON.stringify([a.id,logoQueryFor(a),a.color,assetMark(a)]),chartIndex:state.active,
    collapsed:watchDetailCollapsed,code:codeShort,symbol:a.symbol,name:a.name,exchange:exText,
    meta:`${assetGroup(a)} · ${a.market}${snap?.source?.name?` · ${snap.source.name}`:''}`,
    price:formatPrice(a,price),currency,changeBasis:q.basis,percent:sign(changePct),delta:formatSignedDelta(a,absChange),tone:tone(changePct),
    ext:extView,
    status:`${statusText}${quoteTime?` · 更新于 ${formatTime(quoteTime)}`:''}`,stale:Boolean(snap?.error),
    volume:volStr,hasDay:Boolean(dayBars.length),range:rangeStr,open:openStr,previous:prevCloseStr,
  },()=>assetIcon(a));
  applyWatchDetailHeight(watchDetailHeight);
}
function formatChartCompactVol(v){if(!Number.isFinite(v)||v<0)return '—';const abs=Math.abs(v);if(abs>=1e9)return `${(v/1e9).toFixed(2)}B`;if(abs>=1e6)return `${(v/1e6).toFixed(2)}M`;if(abs>=1e3)return `${(v/1e3).toFixed(2)}K`;return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v);}
function findBarIndexAtTime(bars,timeSec){let lo=0,hi=bars.length-1,ans=0;while(lo<=hi){const mid=(lo+hi)>>1;if(bars[mid].time<=timeSec){ans=mid;lo=mid+1;}else hi=mid-1;}return ans;}
function updateChartOHLCV(index,hoverTimeSec=null){
  const card=$(`[data-chart-index="${index}"]`);if(!card)return;
  const el=$(`[data-chart-ohlcv="${index}"]`,card);if(!el)return;
  const c=configs()[index];if(!c){card.classList.remove('has-ohlcv');el.innerHTML='';return;}
  const a=assetById(c.assetId),snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto'),replayBars=barReplay?.getBars?.(index),bars=replayBars||projectDisplayBars(snap?.bars||[],snap,c.timeframe);
  if(!bars.length){card.classList.remove('has-ohlcv');el.innerHTML='';return;}
  const idx=Number.isFinite(hoverTimeSec)?findBarIndexAtTime(bars,hoverTimeSec):bars.length-1;
  const bar=bars[idx],prev=idx>0?bars[idx-1]:null;
  if(!bar||![bar.open,bar.high,bar.low,bar.close].every(Number.isFinite)){card.classList.remove('has-ohlcv');el.innerHTML='';return;}
  const isUp=bar.close>=bar.open;
  const ref=(prev&&Number.isFinite(prev.close)&&prev.close!==0)?prev.close:bar.open;
  const delta=bar.close-ref,pct=ref?(delta/ref)*100:0;
  const dTxt=formatPrice(a,Math.abs(delta));
  const deltaStr=delta>0?`+${dTxt}`:delta<0?`-${dTxt}`:dTxt;
  const pctStr=`${pct>0?'+':''}${Math.abs(pct)<0.005?'0.00':pct.toFixed(2)}%`;
  const volHtml=Number.isFinite(bar.volume)&&bar.volume>0?`<span>成交量 <i>${escapeHTML(formatChartCompactVol(bar.volume))}</i></span>`:'';
  el.className=`chart-ohlcv ${isUp?'up':'down'}`;
  el.innerHTML=`<span>开=<i>${escapeHTML(formatPrice(a,bar.open))}</i></span><span>高=<i>${escapeHTML(formatPrice(a,bar.high))}</i></span><span>低=<i>${escapeHTML(formatPrice(a,bar.low))}</i></span><span>收=<i>${escapeHTML(formatPrice(a,bar.close))}</i></span><span title="当前选中 K 线相对上一根收盘价的变化；首根无前值时按本根开盘价计算">本根 <i>${escapeHTML(deltaStr)} (${escapeHTML(pctStr)})</i></span>${volHtml}`;
  card.classList.add('has-ohlcv');
}
function renderWatchlist(){if(draggingWatchId){watchRenderDeferred=true;return;}applyWatchCols();renderWatchTabs();bindWatchlistDnD();const all=ASSETS.filter(a=>!a.unavailable&&!hiddenWatchIds.has(a.id));const shown=displayedWatchItems(watchGroup);renderWatchSortHeader();const count=$('#watch-count');if(count)count.textContent=`${shown.length}/${all.length}`;const box=$('#watchlist-rows');if(!shown.length){box.innerHTML=watchGroup==='自选'?'<div class="no-results">暂无自选品种，点击右上角 ＋ 搜索添加，或点击各行 ⇄ 移入</div>':'<div class="no-results">当前分组暂无品种，可将其他品种拖至此标签或右键移入</div>';renderWatchDetail();scheduleSyncLiveStream();return;}box.innerHTML=shown.map(a=>{const q=displayQuote(a),pTxt=Number.isFinite(a.price)?formatPrice(a,a.price):'';return `<div class="watch-row ${a.id===activeConfig().assetId?'active':''}" role="button" tabindex="0" data-watch-id="${escapeHTML(a.id)}" data-select-asset="${escapeHTML(a.id)}" title="长按拖动排序或拖到上方分组标签 · 右键打开菜单 · 点击查看 ${escapeHTML(a.name)}"><span class="watch-asset">${assetIcon(a)}<span><strong><span class="watch-sym-text">${escapeHTML(shortSymbol(a.symbol))}</span>${(()=>{const d=watchDotInfo(a);return `<i class="${d.cls}"${d.hidden?' hidden':''} title="${escapeHTML(d.title)}"></i>`;})()}</strong><small class="watch-sub-name">${escapeHTML(a.name)}</small></span></span><span class="watch-price" data-price-text="${escapeHTML(pTxt)}">${pTxt?renderWatchPriceHTML(a):''}</span><span class="watch-change ${Number.isFinite(q.percent)?tone(q.percent):''}" title="${escapeHTML(q.basis)}">${tvWatchChange(q.percent)}</span>${watchExtraCells(a)}<button type="button" class="watch-del-btn" data-watch-del="${escapeHTML(a.id)}" title="从自选移除 ${escapeHTML(shortSymbol(a.symbol))}" aria-label="移除">${icon('trash')}</button></div>`;}).join('');renderWatchDetail();scheduleSyncLiveStream();}
function renderSourceChoices(c){
  const sources=[...MARKET_SOURCES],id=c.source||'auto';
  if(!sources.some(s=>s.id===id))sources.push({id,name:`${id}（不可用）`});
  $('#active-source').innerHTML=sources.map(s=>{const mapping=assetById(c.assetId).sources?.find(m=>m.id===s.id);return `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}${mapping?.proxy?' · 代理 '+escapeHTML(mapping.symbol):''}</option>`;}).join('');
}
function supportedTimeframes(c){
  const mappings=assetById(c.assetId).sources;if(!Array.isArray(mappings))return [...TIMEFRAMES];
  const source=c.source||'auto',valid=mappings.filter(s=>source==='auto'?!s.proxy:s.id===source);
  return [...TIMEFRAMES].filter(tf=>valid.some(s=>sourceTimeframes(s).includes(tf)));
}
let timeframeSelection=0;
const timeframePicker=mountTimeframePicker($('#timeframe-button'),{onSelect:async timeframe=>{
  $('#timeframe-button').removeAttribute('aria-busy');
  const sequence=++timeframeSelection,c=activeConfig(),asset=c.assetId,source=c.source||'auto',previous=c.timeframe;
  if(timeframe===previous)return;
  const sourceName=MARKET_SOURCES.find(s=>s.id===source)?.name||source;
  if(!supportedTimeframes(c).includes(timeframe)){toast(unsupportedTimeframeMessage(sourceName,timeframe));return;}
  const trigger=$('#timeframe-button');trigger.setAttribute('aria-busy','true');
  try{
    // Commit only after real candles arrive; unavailable periods leave the chart intact.
    // Cached candles (e.g. prefetched favourites) show at once; loadChartData refreshes them.
    const cached=getSnapshot(asset,timeframe,source);
    const complete=cached?.bars?.length&&(navigator.onLine===false||cached.bars.length>=Math.min(1000,cached.limits?.maxBars||1000)||cached.coverage?.requested>=1000);
    if(!complete){toast(`正在加载 ${tfLabel(timeframe)}…`);await fetchBars(asset,timeframe,{source,limit:1000});}
    if(sequence!==timeframeSelection||activeConfig()!==c||c.assetId!==asset||(c.source||'auto')!==source||c.timeframe!==previous)return;
    c.timeframe=timeframe;dirty();renderCharts(state.active);
  }catch(error){if(sequence===timeframeSelection&&activeConfig()===c)toast(error.message||'行情加载失败');}
  finally{if(sequence===timeframeSelection)trigger.removeAttribute('aria-busy');}
}});
function updateControls(clearRange=false){
  const c=activeConfig();renderSourceChoices(c);$('#active-source').value=c.source||'auto';$('#active-symbol').textContent=assetById(c.assetId).symbol;
  const supported=supportedTimeframes(c);
  timeframePicker.update(c.timeframe,supported);
  $('#indicator-toggle').classList.toggle('active',!!c.showMA);$('#indicator-toggle').setAttribute('aria-pressed',String(!!c.showMA));
  $('#layout-label').textContent=({0:'空白',1:'单图',2:'双图',3:'三图',4:'四图'}[visibleIndices().length]);
  const addChartButton=$('[data-add-chart]');if(addChartButton)addChartButton.disabled=state.layout>=4;
  const customNav=$('#custom-workspaces');if(customNav)customNav.innerHTML=(state.customWorkspaces||[]).map(w=>`<button class="workspace-nav ${state.workspace==='global'&&state.customWorkspace===w.id?'selected':''}" data-custom-workspace="${escapeHTML(w.id)}" title="${escapeHTML(w.name)}"><i class="workspace-dot"></i><span>${escapeHTML(w.name)}</span></button>`).join('');
  const customTabs=$('#custom-workspace-tabs');if(customTabs)customTabs.innerHTML=(state.customWorkspaces||[]).map(w=>{const on=state.workspace==='global'&&state.customWorkspace===w.id;return `<button role="tab" aria-selected="${on}" class="workspace-tab ${on?'active':''}" data-custom-workspace="${escapeHTML(w.id)}">${icon('grid')}${escapeHTML(w.name)}</button>`;}).join('');
  $('#sync-toggle').classList.toggle('active',state.sync);$('#sync-toggle').setAttribute('aria-pressed',String(state.sync));
  const assets=visibleAssets();$('#ai-context-label').textContent=`基于当前 ${assets.length} 个市场 · ${tfLabel(c.timeframe)}`;
  $$('[data-workspace]').forEach(b=>{const active=b.dataset.workspace===state.workspace&&!(b.dataset.workspace==='global'&&state.customWorkspace);b.classList.toggle('active',active&&b.classList.contains('workspace-tab'));b.classList.toggle('selected',active&&b.classList.contains('workspace-nav'));if(b.getAttribute('role')==='tab')b.setAttribute('aria-selected',String(active));});
  document.body.classList.toggle('compare-workspace',state.workspace==='compare');$('#compare-heading').hidden=state.workspace!=='compare';
  renderWatchlist();updateRangeControls(clearRange);
}
function cardMarkup(c,index){const a=assetById(c.assetId),q=displayQuote(a,getSnapshot(c.assetId,c.timeframe,c.source||'auto'));const comparisons=c.comparisons.map(assetById);return `<article class="chart-card ${index===state.active?'selected':''}" data-chart-index="${index}" aria-label="${escapeHTML(a.name)}图表${index===state.active?'，活动图':''}"><div class="chart-surface" id="chart-surface-${index}"></div><div class="chart-tv-overlay"><div class="chart-tv-row1"><header class="chart-card-head">${assetIcon(a)}<button class="asset-title" data-card-symbol="${index}" title="更换品种"><strong>${escapeHTML(a.name)}<span class="muted"> / ${escapeHTML(a.symbol)}</span></strong><small>${escapeHTML(a.market)} · ${escapeHTML(a.exchange)}</small></button><span class="chart-period">${tfLabel(c.timeframe)}</span><span class="chart-replay-badge" data-chart-replay="${index}" hidden>回放中</span>${!isMobileViewport()&&state.workspace==='global'&&focusIndex===null&&state.layout>(state.customWorkspace?0:1)?`<button type="button" class="chart-more-btn chart-remove-btn" data-tv-remove-chart="${index}" title="移除此图表" aria-label="移除此图表">${icon('trash')}</button>`:''}<button type="button" class="chart-more-btn" data-chart-more="${index}" title="更多操作：添加警报 / 添加到自选表 / 笔记" aria-label="更多操作">···</button><div class="chart-quote"><strong>${formatPrice(a,q.price)}</strong><span class="${tone(q.percent)}" title="${escapeHTML(q.basis)}">${sign(q.percent)}</span><span class="source-label">等待行情</span></div><div class="chart-ohlcv" data-chart-ohlcv="${index}"></div></header><div class="chart-head-right"><button class="icon-button" data-card-compare="${index}" aria-label="为${escapeHTML(a.name)}添加比较" title="添加比较">${icon('pluscircle')}</button><button class="icon-button" data-focus-chart="${index}" aria-label="聚焦${escapeHTML(a.name)}图表" title="聚焦图表">${icon('expand')}</button></div></div><div class="chart-tv-meta-row"><button class="card-data-detail" data-card-source="${index}">正在请求真实行情</button><span class="chart-ext-badge" data-chart-ext="${index}" hidden></span></div>${comparisons.length||state.workspace==='compare'?`<div class="comparison-legend"><span class="legend-chip" style="--legend-color:${a.color}"><i></i>${escapeHTML(a.symbol)}</span>${comparisons.map(x=>`<span class="legend-chip" style="--legend-color:${x.color}"><i></i>${escapeHTML(x.symbol)}<button data-remove-comparison="${x.id}" data-card="${index}" aria-label="移除 ${escapeHTML(x.name)} 比较">×</button></span>`).join('')}<span class="legend-note">叠加线按可见首点相对变化缩放</span></div>`:''}</div><div class="chart-bottom-actions"><button class="history-load-button" data-load-history="${index}">加载更早历史</button><button class="range-ai-button" data-range-ai="${index}">AI 区间分析</button><button class="range-ai-button" data-drawing-versions="${index}">绘图版本</button></div><div class="chart-feed-message" data-feed-index="${index}">加载行情…</div></article>`;}
const intervalFromVela=timeframeFromVela;
async function loadProviderBars(asset,tf,range={},source='auto'){
  const result=await fetchBars(asset,intervalFromVela(tf),{source,limit:Math.min(1000,range.limit||1000),from:range.from?range.from/1000:undefined,to:range.to?range.to/1000:undefined});
  return {...result,bars:result.bars.filter(b=>(range.from==null||b.time*1000>=range.from)&&(range.to==null||b.time*1000<range.to))};
}
function comparisonSource(id){
  return assetFromId(id)?.sources[0]?.id||'auto';
}
function comparisonSnapshot(id,timeframe){
  const mapping=assetFromId(id)?.sources[0];
  const current=getSnapshot(id,timeframe,mapping?.id||'auto');
  if(!mapping||current?.bars?.length)return current;
  // A previous auto snapshot is usable only for this exact provider and symbol.
  const cachedAutomatic=getSnapshot(id,timeframe,'auto');
  if(cachedAutomatic?.bars?.length&&cachedAutomatic.source?.id===mapping.id&&cachedAutomatic.source?.symbol===mapping.symbol&&!cachedAutomatic.source?.proxy){
    return {...cachedAutomatic,stale:true,error:current?.error||cachedAutomatic.error};
  }
  return current;
}
function comparisonSeries(id,timeframe){
  const sourceData=comparisonSnapshot(id,timeframe);
  return {asset:assetById(id),bars:sourceData?.bars||[],sourceData};
}
function updateComparisonStatus(index,c,instance=chartInstances[index]){
  const note=$(`[data-chart-index="${index}"] .legend-note`);if(!note)return;
  const failures=c.comparisons.map(id=>({id,data:comparisonSnapshot(id,c.timeframe)})).filter(x=>!x.data?.bars?.length||x.data.error);
  const comparison=instance?.getComparisonStatus?.();
  const reason={'price-basis-mismatch':'叠加品种的复权口径未确认或不一致，请选择统一复权方式','missing-history':'等待全部品种的真实行情','no-common-range':'品种历史范围没有交集','outside-common-range':'当前视图超出共同历史范围，请点击全部','no-observations-in-view':'当前范围缺少实际交易数据','invalid-baseline':'没有有效比较基准','comparison-renderer-unavailable':'当前图表无法绘制比较','requested-range-unavailable':'该范围没有足够共同历史，请点击全部'}[comparison?.reason]||'当前范围无法比较';
  note.textContent=failures.length?failures.map(x=>`${assetById(x.id).symbol} ${x.data?.bars?.length?'缓存，刷新失败':'未显示，行情未取得'}`).join('；'):comparison?.active&&!comparison.comparable?reason:comparison?.averageMissing?.length?`${comparison.averageMissing.join('、')}：当前范围不足以计算 SMA ${comparison.movingAverage.length}，请补载历史或调整现有均线参数`:`主图保留价格与蜡烛 · ${comparison?.movingAverage?`叠加 SMA ${comparison.movingAverage.length}`:'叠加收盘线'}按基准等比例缩放`;
  note.title=comparison?.bases?.length?`${comparison.timeAxisNote||''}；`+comparison.bases.map(base=>`${base.symbol} 基准 ${formatTime(base.time/1000)} · ${formatPrice(base.assetId,base.price)} · ${base.count} 个真实点`).join('；'):'各市场开市时段不同。点击来源可查看每个品种的实际历史范围和更新时间。';
}
function extSessionMeta(ext){
  if(!ext||!Number.isFinite(ext.price))return null;
  if(ext.session==='night')return {kind:'night',shortLabel:'隔夜',fullLabel:ext.venue?`☾ 来自${ext.venue}的隔夜数据`:'☾ 隔夜数据'};
  if(ext.session==='pre_market')return {kind:'pre',shortLabel:'盘前',fullLabel:'☀ 盘前交易'};
  if(ext.session==='post_market')return {kind:'post',shortLabel:'盘后',fullLabel:'☾ 盘后交易'};
  return {kind:'post',shortLabel:'延长时段',fullLabel:'延长交易时段（来源未区分盘前或盘后）'};
}
// Optional watchlist columns: extended-session (pre / post / overnight) change % and market cap.
const WATCH_COLS_KEY='research.terminal.watchColumns.v1';
let watchCols=(()=>{try{const v=JSON.parse(localStorage.getItem(WATCH_COLS_KEY)||'null');return {ext:v?.ext!==false,cap:v?.cap!==false};}catch{return {ext:true,cap:true};}})();
function applyWatchCols(){document.body.classList.toggle('watch-ext-on',watchCols.ext);document.body.classList.toggle('watch-cap-on',watchCols.cap);}
function formatMarketCap(v){if(!Number.isFinite(v)||v<=0)return '—';for(const [d,s] of [[1e12,'T'],[1e9,'B'],[1e6,'M']])if(v>=d){const x=v/d;return `${x.toFixed(x>=100?0:x>=10?1:2)}${s}`;}return String(Math.round(v));}
// Extended-session cell: change % on top, the session price in small type underneath.
function watchExtCell(a){const q=a?.extendedQuote,m=extSessionMeta(q);if(!m||!Number.isFinite(q.changePercent))return {text:'—',price:'',cls:'watch-col-ext',title:'当前没有盘前 / 盘后 / 隔夜报价'};const tag={pre_market:'前',post_market:'后',night:'夜'}[q.session]||'延',price=formatPrice(a,q.price);return {text:`${tag}${sign(q.changePercent)}`,price,cls:`watch-col-ext ${tone(q.changePercent)}`,title:`${m.shortLabel} ${price} (${sign(q.changePercent)})`};}
function watchExtHTML(x){return `<span class="watch-ext-pct">${escapeHTML(x.text)}</span>${x.price?`<small class="watch-ext-price">${escapeHTML(x.price)}</small>`:''}`;}
function watchExtraCells(a){const x=watchExtCell(a);return `<span class="${x.cls}" title="${escapeHTML(x.title)}">${watchExtHTML(x)}</span><span class="watch-col-cap" title="市值">${escapeHTML(formatMarketCap(a.marketCap))}</span>`;}
function watchDotInfo(a){
  const m=extSessionMeta(a?.extendedQuote);
  if(!m)return {cls:'watch-session-dot',hidden:true,title:''};
  return {cls:`watch-session-dot ${m.kind}`,hidden:false,title:`${m.shortLabel} ${formatPrice(a,a.extendedQuote.price)} (${sign(a.extendedQuote.changePercent)})`};
}
function renderChartExtBadge(card,index,a,ext){
  const el=$(`[data-chart-ext="${index}"]`,card);if(!el)return;
  const m=extSessionMeta(ext);
  if(m){
    el.hidden=false;
    el.innerHTML=`<i class="ext-dot ${m.kind}">${m.shortLabel}</i><b>${escapeHTML(formatPrice(a,ext.price))}</b><span class="${tone(ext.changePercent)}">${escapeHTML(sign(ext.changePercent))}</span>`;
    el.title=`${m.fullLabel}${ext.time?` · ${formatTime(ext.time)}`:''}`;
  }else{el.hidden=true;el.innerHTML='';el.title='';}
}
let barReplay=null;
barReplay=createBarReplayController({
  getActiveIndex:()=>state.active,
  getConfig:index=>configs()[index],
  getInstance:index=>chartInstances[index],
  getSnapshot:index=>{const c=configs()[index];return c?getSnapshot(c.assetId,c.timeframe,c.source||'auto'):null;},
  getHoverTime:index=>chartHoverTime.get(index)??null,
  formatTime,
  toast,
  onExit:index=>{const c=configs()[index];if(c&&chartInstances[index]&&!chartInstances[index].destroyed)updateCardFeed(index,c);},
  onStateChange:(active)=>{
    const btn=$('#replay-toggle');
    if(btn){btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));}
    for(const index of visibleIndices()){const replaying=barReplay?.isReplaying(index);const history=$(`[data-load-history="${index}"]`);if(history)history.disabled=!!replaying;const ext=$(`[data-chart-ext="${index}"]`);if(ext&&replaying)ext.hidden=true;}
  },
  onBarsChanged:(index,sliced)=>{
    const card=$(`[data-chart-index="${index}"]`),c=configs()[index];
    const badge=$(`[data-chart-replay="${index}"]`,card);
    if(!sliced){if(badge)badge.hidden=true;if(c)updateCardFeed(index,c);return;}
    const last=sliced.at(-1),prev=sliced.length>1?sliced.at(-2):null,a=c?assetById(c.assetId):null;
    if(badge){badge.hidden=false;badge.textContent=`回放 · ${formatTime(last?.time)}`;}
    if(card&&a&&last){
      const ref=(prev&&Number.isFinite(prev.close)&&prev.close!==0)?prev.close:last.open;
      const pct=ref?((last.close-ref)/ref)*100:0;
      const qEl=$('.chart-quote strong',card),chgEl=$('.chart-quote>span',card);
      if(qEl)qEl.textContent=formatPrice(a,last.close);
      if(chgEl){chgEl.textContent=sign(pct);chgEl.className=tone(pct);chgEl.title='回放：本根 K 线相对上一根收盘价的变化';}
    }
    updateChartOHLCV(index,null);
  },
});
function updateCardFeed(index,c){
  if(barReplay?.isReplaying?.(index))return;
  const card=$(`[data-chart-index="${index}"]`);if(!card)return;
  const r=getSnapshot(c.assetId,c.timeframe,c.source||'auto'),a=assetById(c.assetId),quote=r?.quote;
  if(readInteraction().changeBasis==='day'||r?.source?.priceBasis?.events?.length)ensureWatchDayData(c,r);
  const q=displayQuote(a,r);
  $('.chart-quote strong',card).textContent=formatPrice(a,q.price);
  const change=$('.chart-quote>span',card);change.textContent=sign(q.percent);change.className=tone(q.percent);change.title=q.basis;
  $('.source-label',card).textContent=r?.source?.name||'等待行情';
  const detail=$('.card-data-detail',card);detail.textContent=r?.source?`${r.source.symbol} · ${adjustmentLabel(r.source.priceBasis?.mode)}${r.source.priceBasis?.anchorDate?' · 基准 '+r.source.priceBasis.anchorDate:''} · ${r.error?'刷新失败 · 历史缓存':r.delay?.label||'延迟未知'} · ${formatTime(r.asOf)}`:(r?.error||'正在请求真实行情');detail.title=[r?.source?.name,...(r?.warnings||[]),r?.error].filter(Boolean).join('；');
  renderChartExtBadge(card,index,a,quote?.extended??a?.extendedQuote??null);
  updateComparisonStatus(index,c);
  const msg=$('.chart-feed-message',card);msg.hidden=Boolean(r?.bars?.length);if(!msg.hidden)msg.innerHTML=r?.error?`${escapeHTML(r.error)}<button data-retry-feed="${index}">重试</button>`:'加载真实行情…';
  if(!chartHoverTime.has(index))updateChartOHLCV(index,null);
  if(index===state.active)renderWatchDetail();
}
async function refreshCapturedBadge(){
  if(globalThis.GuanlanMobile)return;
  const el=$('#captured-status-badge');if(!el)return;
  try{const r=await fetch('/api/market/captured/summary');const s=await r.json();if(!workspaceStopping&&r.ok&&s.ok){el.textContent=`落盘 ${s.barSeriesCount}组/${s.totalTicks}Tick`;el.title=`已保存 ${s.totalBars} 根 K 线至 ${s.exportsDir}`;}}catch{}
}
async function loadChartData(index,instance,c,force=false){
  if(workspaceStopping||!instance||instance.loadingData||barReplay?.isReplaying?.(index))return;instance.loadingData=true;chartBusyCount++;
  try{
    const results=await Promise.allSettled([fetchBars(c.assetId,c.timeframe,{source:c.source||'auto',force}),...c.comparisons.map(id=>fetchBars(id,c.timeframe,{source:comparisonSource(id),force}))]);
    if(workspaceStopping||instance.destroyed||chartInstances[index]!==instance)return;
    const main=getSnapshot(c.assetId,c.timeframe,c.source||'auto');
    if(main?.bars?.length&&instance.sharedKey!==drawingKey(index)){renderCharts(index);return;}
    if(!barReplay?.isReplaying?.(index)&&main?.bars?.length){
      const curA=assetById(c.assetId),lastBar=main.bars.at(-1);
      if(curA&&Number.isFinite(curA.price)&&Number.isFinite(curA.quoteTime)&&curA.quoteTime>=lastBar.time&&curA.price!==lastBar.close){
        applyLiveQuote(c.assetId,{provider:curA.quoteProvider||main.source?.id,price:curA.price,change:curA.quoteChange,changePercent:curA.change,time:curA.quoteTime},curA.quoteSource||'');
      }
      instance.update({bars:main.bars,sourceData:main,comparisons:c.comparisons.map(id=>comparisonSeries(id,c.timeframe))});
    if(index===state.active)prefetchFavoriteTimeframes();
    }
    updateCardFeed(index,c);updateRangeControls();if($('#watchlist-rows .watch-row'))updateWatchlistQuotesInPlace();else{renderRibbon();renderWatchlist();}if(bottomTab==='sources')renderBottom();void refreshCapturedBadge();
    const failures=results.filter(r=>r.status==='rejected');$('.watchlist-foot>span:nth-child(2)').textContent=failures.length?'部分来源请求失败 · 查看数据来源':'真实报价 · 延迟依来源';
  }finally{instance.loadingData=false;chartBusyCount=Math.max(0,chartBusyCount-1);}
}
// After the active chart loads, quietly fetch its starred (favourite) timeframes once, one at a
// time, so clicking them later is instant. Already-loaded timeframes are skipped.
let prefetchTimer=null,prefetchGeneration=0;
function prefetchFavoriteTimeframes(){
  if(workspaceStopping)return;
  clearTimeout(prefetchTimer);
  const generation=++prefetchGeneration;
  prefetchTimer=setTimeout(async()=>{
    const c=activeConfig();if(!c||!visibleIndices().length)return;
    const source=c.source||'auto',asset=c.assetId,supported=supportedTimeframes(c);
    let requested=0;
    for(const tf of timeframePicker.favorites()){
      if(generation!==prefetchGeneration||activeConfig()!==c||c.assetId!==asset||(c.source||'auto')!==source||document.visibilityState!=='visible'||chartBusyCount>0||navigator.onLine===false||requested>=2)return;
      if(tf===c.timeframe||!supported.includes(tf))continue;
      const s=getSnapshot(asset,tf,source);if(s?.error||(s?.bars?.length&&(s.bars.length>=Math.min(1000,s.limits?.maxBars||1000)||s.coverage?.requested>=1000)))continue;
      requested++;try{await fetchBars(asset,tf,{source,limit:1000});}catch{}
    }
  },1500);
}
async function refreshMarket(force=false){await Promise.allSettled(visibleIndices().map(index=>loadChartData(index,chartInstances[index],{...configs()[index],comparisons:[...configs()[index].comparisons]},force)));}
function binanceSpotSymbol(a){const s=a?.sources?.find(x=>x.id==='binance')?.symbol;if(s)return s;if(a?.exchange==='BINANCE'&&/^[A-Z0-9]{4,30}$/.test(String(a.symbol||''))&&/(?:USDT|USDC|BTC)$/.test(String(a.symbol||'')))return String(a.symbol);return null;}
const liveWatchTicks=new Map();
function updateWatchlistQuotesInPlace(dirs){
  const box=$('#watchlist-rows');
  if(box){
    for(const row of box.querySelectorAll('.watch-row[data-select-asset]')){
      const aid=row.dataset.watchId||row.dataset.selectAsset;
      const a=ASSETS.find(x=>x.id===aid);if(!a)continue;
      const pEl=$('.watch-price',row),cEl=$('.watch-change',row);
      if(pEl){
        const prevText=pEl.dataset.priceText||pEl.textContent||'';
        const nextText=Number.isFinite(a.price)?formatPrice(a,a.price):'';
        if(nextText&&nextText!==prevText){
          if(prevText){
            let i=0;const minLen=Math.min(prevText.length,nextText.length);
            while(i<minLen&&prevText[i]===nextText[i])i++;
            if(i<nextText.length){
              const prevNum=parseFloat(prevText.replace(/,/g,'')),nextNum=parseFloat(nextText.replace(/,/g,''));
              const dir=dirs?.get(a.id)||(Number.isFinite(nextNum)&&Number.isFinite(prevNum)?(nextNum>=prevNum?1:-1):1);
              liveWatchTicks.set(a.id,{text:nextText,idx:i,dir});
              if(typeof watchPriceTicks!=='undefined')watchPriceTicks.set(a.id,{text:nextText,idx:i,dir});
              pEl.innerHTML=`${escapeHTML(nextText.slice(0,i))}<span class="tick-tail ${dir>0?'tick-up':'tick-down'}">${escapeHTML(nextText.slice(i))}</span>`;
            }else{pEl.textContent=nextText;}
          }else{pEl.textContent=nextText;}
          pEl.dataset.priceText=nextText;
        }
      }
      if(cEl){const q=displayQuote(a);cEl.textContent=tvWatchChange(q.percent);cEl.className=`watch-change ${tone(q.percent)}`;cEl.title=q.basis;}
      const xEl=$('.watch-col-ext',row);if(xEl){const x=watchExtCell(a),html=watchExtHTML(x);if(xEl.dataset.html!==html){xEl.innerHTML=html;xEl.dataset.html=html;}if(xEl.className!==x.cls)xEl.className=x.cls;xEl.title=x.title;}
      const mEl=$('.watch-col-cap',row);if(mEl){const t=formatMarketCap(a.marketCap);if(mEl.textContent!==t)mEl.textContent=t;}
      const dEl=$('.watch-session-dot',row);if(dEl){const d=watchDotInfo(a);if(dEl.className!==d.cls)dEl.className=d.cls;if(dEl.hidden!==d.hidden)dEl.hidden=d.hidden;if(dEl.title!==d.title)dEl.title=d.title;}
    }
  }
  for(const index of visibleIndices()){
    if(barReplay?.isReplaying?.(index))continue;
    const c=configs()[index],card=$(`[data-chart-index="${index}"]`);if(!c||!card)continue;
    const a=assetById(c.assetId);
    const q=displayQuote(a,getSnapshot(c.assetId,c.timeframe,c.source||'auto'));
    if(a){
      const pEl=$('.chart-quote strong',card),cEl=$('.chart-quote>span',card);
      if(pEl)pEl.textContent=formatPrice(a,q.price);
      if(cEl){cEl.textContent=sign(q.percent);cEl.className=tone(q.percent);cEl.title=q.basis;}
    }
    if(typeof updateChartOHLCV==='function'&&(typeof chartHoverTime==='undefined'||!chartHoverTime.has(index)))updateChartOHLCV(index,null);
    const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto');
    if(snap?.source){const detail=$('.card-data-detail',card);if(detail)detail.textContent=`${snap.source.symbol} · ${adjustmentLabel(snap.source.priceBasis?.mode)}${snap.source.priceBasis?.anchorDate?' · 基准 '+snap.source.priceBasis.anchorDate:''} · ${snap.error?'刷新失败 · 历史缓存':snap.delay?.label||'延迟未知'} · ${formatTime(snap.asOf)}`;}
    renderChartExtBadge(card,index,a,(snap?.source?.id==='tradingview'?snap.quote?.extended:null)??null);
  }
  renderRibbon();
  if(typeof renderWatchDetail==='function')renderWatchDetail();
  scheduleWatchResort();
}
function closeLiveStream(){liveStreamConnected=false;liveStreamKey='';if(liveStream){try{liveStream.close();}catch{}liveStream=null;}}
const rolloverTimers=new Map();
function syncPaneLiveCandle(index,inst,c,snap){
  if(barReplay?.isReplaying?.(index))return;
  const live=deriveLiveCandleFromQuote(snap.bars.at(-1),snap.quote?.provider&&snap.quote.provider!==snap.source?.id?null:quoteForChart(snap.quote,snap.source?.priceBasis),c.timeframe,snap.source?.timezone);
  updateCardFeed(index,c);
  inst.applyLiveBar?.(live.bar||snap.bars.at(-1));
  if(typeof updateChartOHLCV==='function'&&(typeof chartHoverTime==='undefined'||!chartHoverTime.has(index)))updateChartOHLCV(index,null);
  const rolloverWait=effectiveRefreshSeconds(snap.source?.id,snap.limits?.refreshSeconds)*1000;
  if(live.isNewBucket&&!rolloverTimers.has(index)&&Date.now()-(inst.rolloverRequestedAt||0)>=rolloverWait){
    inst.rolloverRequestedAt=Date.now();
    rolloverTimers.set(index,setTimeout(()=>{rolloverTimers.delete(index);if(!inst.destroyed&&chartInstances[index]===inst)void loadChartData(index,inst,{...c,comparisons:[...(c.comparisons||[])]},false);},1200));
  }
}
function flushLiveTicks(){
  tickFlushTimer=null;
  if(!pendingTickIds.size)return;
  const ids=new Set(pendingTickIds),dirs=new Map(pendingTickDirs);
  pendingTickIds.clear();pendingTickDirs.clear();
  if(typeof draggingWatchId==='undefined'||!draggingWatchId)updateWatchlistQuotesInPlace(dirs);
  for(const index of visibleIndices()){
    const c=configs()[index],inst=chartInstances[index];
    if(!c||!inst||inst.loadingData||barReplay?.isReplaying?.(index)||!ids.has(c.assetId))continue;
    const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto');
    if(snap?.bars?.length)syncPaneLiveCandle(index,inst,c,snap);
  }
}
function syncLiveStream(force=false){
  if(globalThis.GuanlanMobile){closeLiveStream();return;} // Native polling uses the same quote application path.
  if(workspaceStopping||document.visibilityState!=='visible'||getGlobalRefreshSeconds()===0){closeLiveStream();return;}
  const pool=[...orderedWatchItems(watchGroup),...visibleAssets(),...ASSETS.filter(a=>!a.unavailable).slice(0,12)];
  const nextBN=new Map(),nextTV=new Map(),seen=new Set();
  for(const a of pool){
    if(!a||a.unavailable||seen.has(a.id))continue;seen.add(a.id);
    const bn=binanceSpotSymbol(a);
    if(bn){if(!nextBN.has(bn))nextBN.set(bn,[]);nextBN.get(bn).push(a);}
    const tv=a.sources?.find(s=>s.id==='tradingview'&&!s.proxy)?.symbol;
    if(tv){if(!nextTV.has(tv))nextTV.set(tv,[]);nextTV.get(tv).push(a);}
  }
  streamBNMap=nextBN;streamTVMap=nextTV;
  const tvKeys=[...nextTV.keys()].slice(0,80),bnKeys=[...nextBN.keys()].slice(0,80);
  if(!tvKeys.length&&!bnKeys.length){closeLiveStream();return;}
  const key=`${tvKeys.join(',')}|${bnKeys.join(',')}`;
  if(!force&&liveStream&&liveStreamKey===key)return;
  closeLiveStream();liveStreamKey=key;
  const qs=new URLSearchParams();
  if(tvKeys.length)qs.set('tv',tvKeys.join(','));
  if(bnKeys.length)qs.set('bn',bnKeys.join(','));
  const es=new EventSource(`/api/market/stream?${qs}`);
  liveStream=es;
  es.onopen=()=>{if(liveStream===es)liveStreamConnected=false;};
  es.onerror=()=>{if(liveStream===es)liveStreamConnected=false;};
  es.addEventListener('tick',ev=>{
    if(liveStream!==es)return;
    liveStreamConnected=true;lastLiveTick=Date.now();
    let q;try{q=JSON.parse(ev.data);}catch{return;}
    const targets=q.provider==='binance'?streamBNMap.get(q.symbol):streamTVMap.get(q.symbol);
    if(!targets?.length)return;
    const label=q.provider==='binance'?'Binance':'TradingView';
    for(const a of targets){
      const res=applyLiveQuote(a.id,q,label);
      if(res.changed||res.barChanged){pendingTickIds.add(a.id);if(res.dir)pendingTickDirs.set(a.id,res.dir);}
    }
    if(pendingTickIds.size&&!tickFlushTimer)tickFlushTimer=setTimeout(flushLiveTicks,120);
  });
}
function scheduleSyncLiveStream(){if(workspaceStopping)return;clearTimeout(liveStreamSyncTimer);liveStreamSyncTimer=setTimeout(()=>syncLiveStream(),120);}
async function pollLiveCryptoQuotes(){
  if(workspaceStopping||liveStreamConnected&&Date.now()-lastLiveTick<10000||liveQuoteBusy||document.visibilityState!=='visible'||(typeof draggingWatchId!=='undefined'&&draggingWatchId))return;
  const candidates=[...orderedWatchItems(watchGroup),...visibleAssets(),...ASSETS.filter(a=>!a.unavailable).slice(0,12)];
  const bySym=new Map();
  for(const a of candidates){const sym=binanceSpotSymbol(a);if(sym){if(!bySym.has(sym))bySym.set(sym,[]);if(!bySym.get(sym).some(x=>x.id===a.id))bySym.get(sym).push(a);}}
  if(!bySym.size)return;
  liveQuoteBusy=true;
  try{
    const r=await fetch(`/api/market/quotes?binance=${encodeURIComponent([...bySym.keys()].join(','))}`,{signal:AbortSignal.timeout(8000)});
    const data=await r.json();if(workspaceStopping||!r.ok||!data.ok||!data.quotes)return;
    const dirs=new Map(),changedIds=new Set();
    for(const [sym,q] of Object.entries(data.quotes)){
      for(const a of (bySym.get(sym)||[])){const res=applyLiveQuote(a.id,q,'Binance');if(res.changed||res.barChanged){changedIds.add(a.id);if(res.dir)dirs.set(a.id,res.dir);}}
    }
    if(changedIds.size){
      updateWatchlistQuotesInPlace(dirs);
      for(const index of visibleIndices()){
        const c=configs()[index],inst=chartInstances[index];
        if(!c||!inst||inst.loadingData||barReplay?.isReplaying?.(index)||!changedIds.has(c.assetId))continue;
        const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto');
        if(snap?.bars?.length)syncPaneLiveCandle(index,inst,c,snap);
      }
    }
  }catch{}finally{liveQuoteBusy=false;}
}
async function refreshWatchlist(force=false){if(workspaceStopping)return;const gen=++watchRefreshGen;const list=orderedWatchItems(watchGroup==='all'?'all':watchGroup).slice(0,24);const now=Date.now();const due=list.filter(a=>{if(force)return true;if(readInteraction().changeBasis!=='day'&&binanceSpotSymbol(a)&&Number.isFinite(a.quoteTime)&&now-a.quoteTime*1000<15000)return false;const snap=getSnapshot(a.id,'1d');if(snap&&!snap.error&&now-(snap.receivedAt||0)<15000)return false;return true;});for(let i=0;i<due.length;i+=4){if(gen!==watchRefreshGen)return;while(chartBusyCount>0){await new Promise(r=>setTimeout(r,400));if(gen!==watchRefreshGen)return;}await Promise.allSettled(due.slice(i,i+4).map(a=>fetchBars(a.id,'1d',{limit:24})));if(gen!==watchRefreshGen)return;if($('#watchlist-rows .watch-row'))updateWatchlistQuotesInPlace();else{renderRibbon();renderWatchlist();}}}
function openDrawingVersions(index){
  const c=configs()[index];chartInstances[index]?.flushState?.({notify:true});
  const versions=drawingVersions(c.assetId,[...(personalSync?.entities?.values()||[])]);
  const source=getSnapshot(c.assetId,c.timeframe,c.source||'auto')?.source;
  openUtility('绘图版本','',`<p class="utility-copy">当前：${escapeHTML(source?.name||'来源未确认')} · ${escapeHTML(adjustmentLabel(source?.priceBasis?.mode))}。切换来源或复权口径时，旧绘图单独保留；切回相同口径会恢复。</p><div class="alert-log">${versions.map((v,i)=>`<div class="alert-record"><b>保存记录 ${i+1} · ${v.document.drawings.length} 个绘图</b><button data-export-drawing-version="${i}">加密导出</button><details><summary>技术详情</summary><small>${escapeHTML(v.key)}</small><pre>${escapeHTML(JSON.stringify(v.document,null,2))}</pre></details></div>`).join('')||'<p>此品种没有已保存的绘图。</p>'}</div><p class="utility-copy">导出文件已加密；其他设备需使用导出时相同的账户名和密码解锁。导入保留原复权口径，同名冲突保留两份。</p><label class="secondary-button">导入加密绘图<input id="import-drawing-version" type="file" accept="application/json,.json" /></label>`);
  $$('[data-export-drawing-version]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const session=vaultSession(),v=versions[Number(button.dataset.exportDrawingVersion)],file=await encryptDrawingVersion(v,c.assetId,session);if(vaultSession()!==session)throw Error('账户已锁定');const url=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='guanlan-drawings-encrypted.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){toast(e.message);}finally{button.disabled=false;}});
  $('#import-drawing-version').onchange=async e=>{const input=e.target,file=input.files?.[0],session=vaultSession();if(!file)return;input.disabled=true;try{if(file.size>24_000_000)throw Error('绘图文件过大');const value=await decryptDrawingVersion(JSON.parse(await file.text()),session);if(vaultSession()!==session)throw Error('账户已锁定');if(value.assetId!==c.assetId)throw Error('请先切换到文件对应的品种');const previous=personalSync.drawings(value.scope),merged=mergeImportedDrawings(previous,value.document);await personalSync.setDrawings(value.scope,merged,{previous});applyShared();await persist(true);openDrawingVersions(index);toast('已按原价格口径导入绘图');}catch(error){toast(error.message);}finally{input.disabled=false;input.value='';}};
}
function renderCharts(onlyIndex=null){
  if(workspaceStopping)return;
  setActiveMarketKeys(visibleIndices().flatMap(index=>{const c=configs()[index];return [marketKey(c.assetId,c.timeframe,c.source||'auto'),...c.comparisons.map(id=>marketKey(id,c.timeframe,comparisonSource(id)))];}));
  ++prefetchGeneration;clearTimeout(prefetchTimer);
  if(!state.nativeStates||typeof state.nativeStates!=='object'||Array.isArray(state.nativeStates))state.nativeStates={};
  // Each outgoing instance saves through the key captured when it was created;
  // the outer workspace/asset may already have changed before this rebuild.
  const indices=visibleIndices(),count=indices.length;if(!indices.includes(state.active))state.active=indices[0]??0;
  // A single market/period/comparison change must not tear down unrelated
  // charts. Fall back to the full lifecycle for layout/workspace/replay changes.
  const partial=Number.isInteger(onlyIndex)&&indices.includes(onlyIndex)
    && !(typeof barReplay!=='undefined'&&barReplay?.isActive())
    && chartInstances.filter(Boolean).length===count
    && indices.every(index=>chartInstances[index]&&!chartInstances[index].destroyed
      && $(`[data-chart-index="${index}"]`)
      && (index===onlyIndex||chartInstances[index].sharedKey===drawingKey(index)));
  const rebuild=partial?[onlyIndex]:indices;
  if(!partial&&typeof barReplay!=='undefined')barReplay?.exit({silent:true,skipRestore:true});
  (partial?[chartInstances[onlyIndex]]:chartInstances).forEach(c=>{c.flushState?.();c.destroy();});
  if(!partial)chartInstances=[];
  $('#chart-grid').className=`chart-grid layout-${count}`;
  if(partial)$(`[data-chart-index="${onlyIndex}"]`).outerHTML=cardMarkup(configs()[onlyIndex],onlyIndex);
  else $('#chart-grid').innerHTML=count?indices.map(index=>cardMarkup(configs()[index],index)).join(''):`<div class="chart-empty"><p>此工作区还没有图表</p><button class="primary-button" data-add-chart="1">＋ 添加图表</button></div>`;
  rebuild.forEach(index=>{
    chartHoverTime.delete(index);
    const c=configs()[index],key=drawingKey(index),workspaceName=state.workspace;
    const scope=drawingScope(c.assetId,c.timeframe,`${c.source||'auto'}${chartBasis(c)?'|'+chartBasis(c):''}`);
    if(personalSync)state.drawings[key]=personalSync.drawings(scope);
    // Indicators belong to the chart, as on TradingView: switching symbol keeps them. A chart
    // without its own set yet starts from the set this asset had when indicators were per asset.
    const assetIndicatorKey=`${c.assetId}:${c.source||'auto'}`,indicatorKey=`chart:${workspaceName}:${index}`;
    state.indicatorStates ||= {};
    if(!state.indicatorStates[indicatorKey]&&state.indicatorStates[assetIndicatorKey])state.indicatorStates[indicatorKey]=structuredClone(state.indicatorStates[assetIndicatorKey]);
    let storedNative=state.nativeStates[key];
    const sharedIndicators=state.indicatorStates[indicatorKey];
    if(sharedIndicators){
      storedNative=structuredClone(storedNative||Object.values(state.nativeStates).find(v=>v.workspace?.charts?.length)||{workspace:{version:1,charts:[{}]}});
      if(!state.nativeStates[key]){delete storedNative.visibleRange;delete storedNative.viewport;}
      storedNative.workspace.charts[0].indicators=structuredClone(sharedIndicators);
    }
    const nativeState=storedNative?.workspace?.charts?.length?JSON.parse(JSON.stringify(storedNative)):null;
    // The synchronous drawing document is newer than a debounced snapshot.
    if(nativeState)nativeState.workspace.charts[0].drawings=state.drawings[key]?.version===1?state.drawings[key]:{version:1,drawings:[]};
    const hasSavedViewport=(Number.isFinite(nativeState?.viewport?.barSpacing)&&Number.isFinite(nativeState?.viewport?.rightOffset))||(Number.isFinite(nativeState?.visibleRange?.from)&&Number.isFinite(nativeState?.visibleRange?.to));
    let lastIndicatorLedger=stableJSON(nativeState?.workspace?.charts?.[0]?.indicators);
    const saveNative=(snapshot,{notify=true}={})=>{
      const changed=JSON.stringify(state.nativeStates[key])!==JSON.stringify(snapshot);
      state.nativeStates[key]=snapshot;
      const ledger=snapshot?.workspace?.charts?.[0]?.indicators;
      // An untouched sibling chart can hold an older ledger for the same
      // symbol. Flushing it during layout changes must not undo a user's edit.
      if(ledger){const fingerprint=stableJSON(ledger);if(!state.indicatorStates[indicatorKey]||fingerprint!==lastIndicatorLedger)state.indicatorStates[indicatorKey]=structuredClone(ledger);lastIndicatorLedger=fingerprint;}
      const drawingDocument=snapshot?.workspace?.charts?.[0]?.drawings;
      if(drawingDocument)state.drawings[key]=drawingDocument;
      if(changed&&notify)dirty();
    };
    const instance=new ChartSurface($(`#chart-surface-${index}`),{asset:assetById(c.assetId),bars:getBars(c.assetId,c.timeframe,c.source||'auto'),sourceData:getSnapshot(c.assetId,c.timeframe,c.source||'auto'),loadBars:(id,tf,range)=>loadProviderBars(id,tf,range,id===c.assetId?(c.source||'auto'):comparisonSource(id)),comparisons:c.comparisons.map(id=>comparisonSeries(id,c.timeframe)),mode:state.workspace==='compare'?'compare':'candles',timeframe:c.timeframe,tool:index===state.active?tool:'cursor',magnet,showMA:c.showMA,nativeState,
      onCrosshair:(x,point)=>{const t=point?.time??null;if(t==null)chartHoverTime.delete(index);else chartHoverTime.set(index,t);updateChartOHLCV(index,t);if(state.sync)chartInstances.forEach((other,i)=>{if(i!==index){if(t==null)chartHoverTime.delete(i);else chartHoverTime.set(i,t);updateChartOHLCV(i,t);if(other.setCrosshairTime&&t!=null)other.setCrosshairTime(t);else if(x===null)other.setCrosshair(null);else other.setCrosshair(x);}});},
      onDrawing:()=>{saveNative(instance.getNativeState(),{notify:false});const document=instance.getDrawings();state.drawings[key]=document;if(personalSync&&!applyingShared){void personalSync.setDrawings(scope,document,{previous:instance.syncDocument,baseRevs:instance.syncRevs}).catch(e=>toast(e.message));instance.syncDocument=structuredClone(document);sharedPending=true;if(!pointerBusy)queueMicrotask(applyShared);}dirty();},
      onStateChange:saveNative,
      onSettingsError:toast,
      onComparisonChange:()=>{if(workspaceName===state.workspace)updateComparisonStatus(index,c);},
      onViewportChange:()=>{if(workspaceName===state.workspace){maybeLoadHistory(index,instance,c);if(index===state.active)updateRangeControls(true);updateComparisonStatus(index,c);}},
      onReady:()=>{lastIndicatorLedger=stableJSON(instance.getNativeState().workspace?.charts?.[0]?.indicators);instance.syncDocument=instance.getDrawings();instance.syncRevs=personalSync?.revisions(scope);installChartAlerts(instance,c);installRangeAI(instance,c);installTVPriceAxisAlert(instance,index);},
      onFavoritesChange:favs=>chartInstances.forEach(other=>other?.syncFavoritesFromStorage?.(favs)),
      onHideDrawingsChange:(hidden,count)=>toast(count?(hidden?`已隐藏全部绘图 (${count})`:'已显示全部绘图'):(hidden?'已开启隐藏绘图（当前图表暂无绘图）':'已关闭隐藏绘图')),
      onLockDrawingsChange:(locked,count)=>toast(count?(locked?`已锁定全部绘图 (${count})`:'已解锁全部绘图'):(locked?'已开启锁定绘图（当前图表暂无绘图）':'已关闭锁定绘图')),
      onHideIndicatorsChange:(hidden,count)=>toast(count?(hidden?`已隐藏全部指标 (${count})`:'已显示全部指标'):'当前图表暂无可隐藏的指标'),
      onIndicatorsChange:({showMA})=>{if(showMA===false&&c.showMA){c.showMA=false;updateControls();dirty();}},
      onRemoveObjectsChange:msg=>{if(msg)toast(msg);},
      onSelect:drawing=>{if(drawing?.type==='ainews')openNewsEvent(drawing.props?.event);else if(drawing?.type==='airange'&&!aiResearch?.busy){showResearchTab('ai');ensurePanel('ai');let context;try{context=rangeResearchContext({asset:assetById(c.assetId),timeframe:c.timeframe,bars:instance.options.bars,sourceData:instance.options.sourceData,anchors:drawing.anchors,drawingId:drawing.id,comparisons:instance.options.comparisons});context.drawingScope=instance.sharedScope;}catch{}try{if(drawing.props?.aiResearch)aiResearch?.showResult(drawing.props.aiResearch,context);else if(context)aiResearch?.prepareSelection(context);}catch(e){toast(e.message);}}}, onToolChange:name=>{if(workspaceName===state.workspace&&index===state.active){tool=name;$('#tool-hint').textContent=name==='cursor'?'滚轮缩放 · 拖动平移':(TOOL_CATALOG.find(t=>t.type===name)?.labelZh||name);}}
    });
    // A complete Vela state already owns drawings, native studies and viewport.
    if(!nativeState)instance.setDrawings(state.drawings[key]||[]);instance.sharedScope=scope;instance.sharedKey=key;instance.syncDocument=instance.getDrawings();instance.syncRevs=personalSync?.revisions(scope);chartInstances[index]=instance;
    if(!hasSavedViewport)instance.setVisibleBars('all');
    $(`[data-chart-index="${index}"]`).addEventListener('pointerdown',event=>{if(event.target.closest('.chart-tv-overlay button,.chart-bottom-actions button'))return;selectChart(index);instance.historyGesture=true;},{capture:true});
    instance.container?.addEventListener('wheel',()=>{instance.historyGesture=true;},{capture:true,passive:true});
    const focusButton=$(`[data-focus-chart="${index}"]`);
    focusButton.disabled=state.workspace==='compare'||(isMobileViewport()?mobileChartLimit(browserMobileDevice())<2:(count<=1&&focusIndex===null));
    focusButton.setAttribute('aria-label',focusIndex===index?'退出聚焦，恢复原布局':`聚焦${assetById(c.assetId).name}图表`);
    focusButton.title=focusIndex===index?'退出聚焦，恢复原布局':'聚焦图表';
    const surface=$(`#chart-surface-${index}`);
    updateCardFeed(index,c);
    void loadChartData(index,instance,{...c,comparisons:[...c.comparisons]});
    surface.addEventListener('wheel',()=>{if(index===state.active)updateRangeControls(true);},{passive:true});
    surface.addEventListener('pointermove',()=>{if(index===state.active&&instance.drag?.kind==='pan'&&instance.drag.moved)updateRangeControls(true);});
  });
  updateControls(true);
  if(state.workspace==='compare'&&!state.nativeStates[drawingKey(0)])$('[data-range="ALL"]').classList.add('active');
  workspaceLayout?.onChartsRendered({workspace:state.workspace,indices});
  updateNativeToolbar();
  scheduleSyncLiveStream();
}
function updateNativeToolbar(){chartInstances.forEach((chart,index)=>chart.setToolbarVisible?.(index===state.active&&(document.body.classList.contains('tv-mobile')?mobileDrawOpen:(!workspaceLayout||workspaceLayout.getState().layouts[state.workspace].panels.drawingToolbar))));}
function selectChart(index){if(index===state.active)return;chartInstances[state.active]?.cancelDrawing?.();state.active=index;$$('[data-chart-index]').forEach(el=>{const i=Number(el.dataset.chartIndex);el.classList.toggle('selected',i===index);el.setAttribute('aria-label',`${assetById(configs()[i].assetId).name}图表${i===index?'，活动图':''}`);});chartInstances.forEach((c,i)=>c.update({tool:i===index?tool:'cursor'}));updateControls(true);updateNativeToolbar();dirty();}
function selectAsset(id){if(state.workspace==='global'&&state.layout===0){state.layout=1;state.active=0;}const c=activeConfig(),asset=assetById(id);if(c.source!=='auto'&&!asset.sources?.some(s=>s.id===c.source))c.source='auto';c.assetId=id;c.comparisons=c.comparisons.filter(x=>x!==id);dirty();renderCharts(state.active);closeDialog('symbol-dialog');if(document.body.classList.contains('tv-mobile'))setMobileTab('chart');}
function switchWorkspace(name){focusIndex=null;state.workspace=name;state.active=0;setTool('cursor');renderCharts();dirty();}
// Remove a chart from the global grid: its slot moves to the end (hidden, not deleted) and the
// layout shrinks by one. Viewport state is re-keyed so the charts that shift keep their view.
function removeChart(index){
  if(state.workspace!=='global'||focusIndex!==null||state.layout<(state.customWorkspace?1:2)||!state.global[index])return;
  barReplay?.exit({silent:true,skipRestore:true});chartInstances.forEach(c=>{c.flushState?.();c.destroy();});chartInstances=[];
  const last=state.global.length-1,from=i=>i<index?i:i<last?i+1:index;
  const oldKeys=state.global.map((_,i)=>drawingKey(i)),natives={...state.nativeStates},docs={...state.drawings},inds={...(state.indicatorStates||{})};
  const name=assetById(state.global[index].assetId).name;
  state.global.push(...state.global.splice(index,1));
  state.global.forEach((_,i)=>{const key=drawingKey(i),old=oldKeys[from(i)];if(natives[old])state.nativeStates[key]=natives[old];if(docs[old])state.drawings[key]=docs[old];const ind=inds[`chart:global:${from(i)}`];if(ind&&state.indicatorStates)state.indicatorStates[`chart:global:${i}`]=ind;});
  state.layout-=1;state.active=Math.max(0,Math.min(index,state.layout-1));
  dirty();renderCharts();toast(`已移除 ${name} 图表 · 可在布局菜单中“添加图表”`);
}
// Show one more chart slot and open the symbol picker for it.
function addChart(){
  if(state.workspace==='compare')switchWorkspace('global');
  if(state.layout>=4)return;
  focusIndex=null;state.layout+=1;state.active=state.layout-1;dirty();renderCharts();openSymbols();
}
function toggleFocus(index){
  if(state.workspace!=='global')return;
  if(isMobileViewport()){
    if(mobileChartLimit(browserMobileDevice())<2)return;
    if(readInteraction().mobileCharts===1){saveInteraction({...readInteraction(),mobileCharts:2});focusIndex=null;state.active=index;syncMobileMode();return;}
  }else if(focusIndex===null&&visibleIndices().length<=1)return;
  focusIndex=focusIndex===null?index:null;state.active=index;renderCharts();
}
function setTool(name){tool=name;$$('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));chartInstances.forEach((c,i)=>c.update({tool:i===state.active?tool:'cursor'}));$('#tool-hint').textContent=({cursor:'滚轮缩放 · 点击图表切换活动图',trend:'依次点击两个点绘制趋势线 · Esc 取消',horizontal:'点击价格位置绘制水平线 · Esc 取消',rect:'依次点击两个对角点绘制区域 · Esc 取消',measure:'依次点击起点与终点，测量涨跌幅'}[tool]||TOOL_CATALOG.find(t=>t.type===tool)?.labelZh||tool);}
function showDialog(id){$( `#${id}`).showModal();}
function closeDialog(id){$(`#${id}`).close();}
let symbolPicker=null,comparisonPicker=null;
function addComparisonAsset(item){
 if(item.id===activeConfig().assetId)throw Error('该品种已是主图');
 const existing=$('#compare-options input[value="'+item.id+'"]');
 if(existing)existing.checked=true;
 else $('#compare-options').insertAdjacentHTML('beforeend',`<label class="compare-option"><input type="checkbox" checked value="${item.id}"/><span>${escapeHTML(item.name)}<small>${escapeHTML(item.symbol)} · ${escapeHTML(item.exchange)}</small></span></label>`);
 updateComparisonCount();
}
async function chooseSearchAsset(result,{signal},comparison){
 const target=activeConfig(),dialog=$('#'+(comparison?'compare-dialog':'symbol-dialog'));let item=result.asset;
 if(result.provider!=='local'){
  await fetchBars(item.id,target.timeframe,{source:result.provider,limit:500});
  signal.throwIfAborted();if(!dialog.open||target!==activeConfig())return;
  item=rememberSearchAsset(item);const targetGroup=watchGroup!=='all'&&allWatchGroups().includes(watchGroup)?watchGroup:(allWatchGroups().includes('自选')?'自选':(allWatchGroups()[0]||'自选'));if(!watchAssetGroup[item.id]||!builtinWatchGroups().includes(item.market)||item.id.startsWith('sym_')){watchAssetGroup[item.id]=targetGroup;saveWatchAssetGroups();}for(const grp of new Set([targetGroup,'all'])){const cur=orderedWatchItems(grp).map(x=>x.id).filter(x=>x!==item.id);saveWatchOrder(grp,[item.id,...cur]);}toast(`已添加 ${item.name} 到「${targetGroup}」分组`);
 }
 signal.throwIfAborted();if(!dialog.open||target!==activeConfig())return;
 if(comparison){addComparisonAsset(item);return '已加入待叠加列表，点击应用保存。';}
 selectAsset(item.id);
}
function openSymbols(){
 symbolPicker?.destroy();$('#symbol-dialog-title').textContent=`选择市场 · ${state.active+1} 号图表`;
 symbolPicker=mountSymbolSearch($('#symbol-search-panel'),{inputId:'symbol-search',getAssets:()=>ASSETS,onSelect:(result,context)=>chooseSearchAsset(result,context,false)});
 mountSymbolEntry($('#symbol-add-code'),false);showDialog('symbol-dialog');symbolPicker.focus();
}
function openComparison(){
 comparisonPicker?.destroy();const c=activeConfig(),a=assetById(c.assetId);$('#compare-base').textContent=`主图品种 ${a.name} · ${a.symbol}`;
 $('#compare-options').innerHTML=ASSETS.filter(x=>!x.unavailable&&x.id!==a.id).map(x=>`<label class="compare-option"><input type="checkbox" value="${x.id}" ${c.comparisons.includes(x.id)?'checked':''}/><span>${escapeHTML(x.name)}<small>${escapeHTML(x.symbol)} · ${escapeHTML(x.market)}</small></span></label>`).join('');
 comparisonPicker=mountSymbolSearch($('#compare-search-panel'),{inputId:'compare-search',getAssets:()=>ASSETS,exclude:()=>[a.id,...$$('#compare-options input:checked').map(i=>i.value)],onSelect:(result,context)=>chooseSearchAsset(result,context,true)});
 mountSymbolEntry($('#compare-add-symbol'),true);updateComparisonCount();showDialog('compare-dialog');comparisonPicker.focus();
}
function updateComparisonCount(){const count=$$('#compare-options input:checked').length;$('#comparison-count').textContent=`已选 ${count} 个比较品种`;}
function openAllTools(){
  const available=chartInstances[state.active]?.getToolCatalog()||[];
  openUtility(`绘图工具 · ${available.length}`, '', '<input id="tool-search" class="tool-search" placeholder="搜索名称，例如斐波那契、ABC、圆弧" aria-label="搜索绘图工具"/><div class="tool-catalog" id="tool-catalog"></div>');
  const render=()=>{const q=$('#tool-search').value.trim().toLowerCase(),groups=new Map();for(const item of available){const meta=TOOL_CATALOG.find(t=>t.type===item.type)||{}, label=translateText(meta.labelZh||item.label), group=meta.groupZh||item.group;if(!`${item.type} ${label} ${item.label}`.toLowerCase().includes(q))continue;if(!groups.has(group))groups.set(group,[]);groups.get(group).push({...item,labelZh:label});}$('#tool-catalog').innerHTML=[...groups].map(([group,items])=>`<h3>${escapeHTML(group)}</h3><div class="tool-catalog-grid">${items.map(t=>`<button data-pick-tool="${escapeHTML(t.type)}"><span>${escapeHTML(t.labelZh)}</span><small>${escapeHTML(TOOL_CATALOG.find(x=>x.type===t.type)?.label||t.type)}</small></button>`).join('')}</div>`).join('')||'<p>无匹配工具</p>';};
  $('#tool-search').addEventListener('input',render);render();$('#tool-search').focus();
}
let utilityCleanup=()=>{};
function openUtility(title,eyebrow,html){utilityCleanup();utilityCleanup=()=>{};$('#utility-title').textContent=title;$('#utility-eyebrow').textContent=eyebrow;$('#utility-content').innerHTML=html;showDialog('utility-dialog');}
function renderBottom(){
  $$('[data-bottom]').forEach(b=>b.classList.toggle('active',b.dataset.bottom===bottomTab));
  $('#note-count').textContent=state.notes.length;$('#notes-tab-count').textContent=state.notes.length;
  if(bottomTab==='notes')$('#bottom-content').innerHTML=`<div class="note-list"><button class="note-card" id="new-note"><b>＋ 新建笔记</b></button>${state.notes.map((n,i)=>`<button class="note-card" data-note="${i}"><b>${escapeHTML(n.title)}</b><small>${escapeHTML(n.symbols)} · ${escapeHTML(n.time)}</small></button>`).join('')}</div>`;
  if(bottomTab==='sources'){
    const entries=new Map();for(const index of visibleIndices()){const c=configs()[index];for(const assetId of [c.assetId,...c.comparisons]){const comparison=assetId!==c.assetId;const source=comparison?comparisonSource(assetId):(c.source||'auto');entries.set(`${assetId}:${c.timeframe}:${source}`,{assetId,timeframe:c.timeframe,source,comparison});}}
    $('#bottom-content').innerHTML=`<div class="source-list">${[...entries.values()].map(c=>{const r=c.comparison?comparisonSnapshot(c.assetId,c.timeframe):getSnapshot(c.assetId,c.timeframe,c.source);return `<div class="source-item"><strong>${escapeHTML(assetById(c.assetId).name)} · ${escapeHTML(r?.source?.name||'未连接')}</strong>${escapeHTML(r?.source?.symbol||'')} · ${c.timeframe}<br>行情 ${formatTime(r?.asOf)} · 获取 ${formatTime(r?.fetchedAt)}<br>${r?.bars?.length?`${r.bars.length} 根 · ${formatTime(r.bars[0].time)} 至 ${formatTime(r.bars.at(-1).time)}<br>`:''}${escapeHTML(r?.error||r?.delay?.label||'等待响应')}${(r?.warnings||[]).map(w=>`<br>${escapeHTML(w)}`).join('')}</div>`;}).join('')}</div>`;
  }
}
function showBottom(tab){bottomTab=tab;ensurePanel('bottom');$('.bottom-panel').classList.remove('collapsed');$('#toggle-bottom').setAttribute('aria-label','收起观察面板');renderBottom();}
const prompts=[{label:'计算当前图表统计',prompt:'统计当前图表'},{label:'计算工作区全部品种',prompt:'统计当前工作区'}];
function resetResearch(){researchRequest++;currentResearch=null;$('#send-research').disabled=false;$('#ai-output').innerHTML=`<div class="ai-welcome"><p class="connection-state">本地行情统计</p><div class="prompt-list">${prompts.map((p,i)=>`<button class="prompt-chip" data-prompt="${i}">${p.label}</button>`).join('')}</div></div>`;}
async function runResearch(prompt){
  if(!prompt.trim())return;
  const request=++researchRequest,context={assets:visibleAssets(),timeframe:activeConfig().timeframe,activeAsset:assetById(activeConfig().assetId),workspace:state.workspace};
  if(/当前图表/.test(prompt))context.assets=[context.activeAsset];
  currentQuestion=prompt;currentContext=context;currentResearch=null;
  ensurePanel('ai');
  showResearchTab('statistics');
  $('#ai-input').value='';$('#send-research').disabled=true;
  $('#ai-output').textContent='计算中…';
  if(request!==researchRequest)return;
  try{
    const assets=/当前图表/.test(prompt)?[context.activeAsset]:context.assets;
    const data=await Promise.all(assets.map(async a=>{
      const c=configs().find(c=>c.assetId===a.id),source=c?(c.source||'auto'):comparisonSource(a.id);
      try{return [a.id,await fetchBars(a.id,context.timeframe,{source})];}
      catch{return [a.id,c?getSnapshot(a.id,context.timeframe,source):comparisonSnapshot(a.id,context.timeframe)];}
    }));
    if(request!==researchRequest)return;
    currentResearch=generateResearch({assets,timeframe:context.timeframe,snapshots:Object.fromEntries(data)});
    const r=currentResearch;
    $('#ai-output').innerHTML=`<article class="research-result"><div class="research-context">${escapeHTML(context.assets.map(a=>a.symbol).join(' · '))} / ${tfLabel(context.timeframe)}</div><h3>${escapeHTML(r.title)}</h3><p>${escapeHTML(r.summary)}</p>${r.sections.map(s=>`<h4>${escapeHTML(s.heading)}</h4><p>${escapeHTML(s.text)}</p>`).join('')}<div class="research-source">${r.sources.map(s=>`<b>${escapeHTML(s.label)}</b> · ${escapeHTML(s.detail)}`).join('<br>')}</div><button class="research-save" id="save-research">${icon('book')}保存到研究笔记</button></article>`;
  }catch(error){ $('#ai-output').innerHTML=`<div class="ai-question" translate="no">${escapeHTML(prompt)}</div><p class="utility-copy">${escapeHTML(error.message)}</p><button class="secondary-button" id="retry-research">重新计算</button>`; }
  $('#send-research').disabled=false;
}
async function saveResearch(){if(!currentResearch)return;const button=$('#save-research');button.disabled=true;try{const record={kind:'real-statistics',title:currentResearch.title,question:currentQuestion,body:[currentResearch.summary,...currentResearch.sections.map(s=>`${s.heading}\n${s.text}`)].join('\n\n'),symbols:currentContext.assets.map(a=>a.symbol).join(' / '),time:new Date().toLocaleString('zh-CN',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}),sources:currentResearch.sources};await saveSharedNote(record);const ok=await persist(true);showBottom('notes');$('#save-research').innerHTML=`${icon('check')}${ok?'已保存到研究笔记':'已加入笔记 · 尚未存盘'}`;$('#save-research').disabled=true;toast(ok?'研究笔记已保存':'本地保存失败，笔记仍在内存中');}catch(e){button.disabled=false;toast(e.message);}}
function openNote(index){const n=state.notes[index];if(!n)return;openUtility(n.title,n.kind==='ai-generated'?'AI 生成':n.kind==='manual'?'笔记':'本地统计',`<p class="research-context">${escapeHTML(n.symbols)} · ${escapeHTML(n.time)}${n.kind==='ai-generated'?`<br>${escapeHTML(n.provider)} · ${escapeHTML(n.model)}`:''}</p><div class="ai-question" translate="no">${escapeHTML(n.question)}</div><div class="note-detail">${escapeHTML(n.body)}</div><div class="utility-actions"><button class="primary-button" id="edit-note" data-note-id="${escapeHTML(n.id)}">编辑笔记</button><button class="secondary-button" id="delete-note" data-note-id="${escapeHTML(n.id)}">删除此笔记</button></div>`);}

let alertRecords=[],alertEvents=[],seenAlerts=null,alertServiceError='',alertServiceAvailable=false,alertMonitorRunning=false,alertPollSequence=0;
function alertRuleStatus(record,{available=true,running=true}={}){
  if(!available)return '连接中断 · 状态未确认';
  if(!record)return '已删除';
  if(record.status==='paused')return '已暂停';
  if(record.status==='triggered')return '已触发';
  if(record.status!=='active')return '状态未知';
  if(!running)return '服务未监测';
  return record.error?'行情错误':record.waiting||'监测中';
}
function alertDrawingRule(d){return d?.type==='pricealert'&&d.props?.alertId&&(!d.props.alertDrawingId||d.props.alertDrawingId===d.id)?d.props.alertId:null;}
function updateAlertDrawing(instance,id,patch){instance.alertSyncing=true;try{instance.chart.drawings.update(id,patch);}finally{instance.alertSyncing=false;}}
function syncAlertDrawings(){
  for(const instance of chartInstances.filter(Boolean))for(const d of instance.getDrawingList?.()||[]){
    if(d.type!=='pricealert')continue;
    const ruleId=alertDrawingRule(d);
    if(!ruleId){if(d.props?.alertId)updateAlertDrawing(instance,d.id,{props:{...d.props,alertId:null,alertDrawingId:d.id,status:'未启用'}});continue;}
    const r=alertRecords.find(record=>record.id===ruleId),status=alertRuleStatus(r,{available:alertServiceAvailable,running:alertMonitorRunning});
    const basis=instance.options?.sourceData?.source?.priceBasis;
    const source=instance.options?.sourceData?.source;
    const matching=basis?.verified&&r?.source===source?.id&&(!r.sourceSymbol||r.sourceSymbol===source?.symbol)&&r.priceBasisId===alertBasisId(basis);
    const patch={},chartPrice=matching?toChartPrice(r?.price,basis):null;
    if(d.props.status!==status||r&&d.props.condition!==r.condition)patch.props={...d.props,status,...(r?{condition:r.condition}:{})};
    if(alertServiceAvailable&&r&&Number.isFinite(chartPrice)&&d.anchors[0]&&d.anchors[0].price!==chartPrice&&!instance.alertPendingEdits?.has(d.id))patch.anchors=[{...d.anchors[0],price:chartPrice},...d.anchors.slice(1)];
    if(Object.keys(patch).length)updateAlertDrawing(instance,d.id,patch);
  }
}
async function alertRequest(path='',method='GET',body){
  const cfg=personalSync?.meta?.config;
  const useRemote=cfg&&!cfg.session&&/^https?:\/\//i.test(cfg.url||'')&&cfg.token;
  const url=useRemote?`${cfg.url}/api/alerts${path}`:`/api/alerts${path}`;
  const headers={...(body||method==='DELETE'?{'Content-Type':'application/json'}:{}),...(useRemote?{Authorization:`Bearer ${cfg.token}`}:{})};
  const response=await fetch(url,{method,headers,body:body?JSON.stringify(body):undefined,credentials:useRemote?'omit':'same-origin'});
  const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error?.message||'告警请求失败');return data;
}
function closeChartMoreMenu(){const m=$('#chart-tv-menu');if(m){m.hidden=true;delete m.dataset.chartIndex;m.querySelectorAll('.tv-submenu-wrap.open').forEach(el=>el.classList.remove('open'));}}
function playAlertChime(){try{const Ctx=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Ctx)return;const ctx=new Ctx(),now=ctx.currentTime;[880,1174.66].forEach((freq,idx)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.setValueAtTime(freq,now+idx*0.14);gain.gain.setValueAtTime(0.001,now+idx*0.14);gain.gain.exponentialRampToValueAtTime(0.11,now+idx*0.14+0.02);gain.gain.exponentialRampToValueAtTime(0.0001,now+idx*0.14+0.26);osc.connect(gain);gain.connect(ctx.destination);osc.start(now+idx*0.14);osc.stop(now+idx*0.14+0.28);});setTimeout(()=>{try{void ctx.close();}catch{}},900);}catch{}}
function openChartMoreMenu(index,anchorEl){
  const c=configs()[index]||activeConfig(),a=assetById(c?.assetId);if(!a)return;
  let menu=$('#chart-tv-menu');
  if(!menu){menu=document.createElement('div');menu.id='chart-tv-menu';menu.className='chart-tv-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.appendChild(menu);}
  if(!menu.hidden&&Number(menu.dataset.chartIndex)===index){closeChartMoreMenu();return;}
  const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto'),priceVal=snap?.quote?.price??a.price;
  const code=shortSymbol(a.symbol),priceStr=formatPrice(a,priceVal),rawPrice=Number.isFinite(priceVal)?String(priceVal):'';
  const curGroup=assetGroup(a),groups=orderedWatchTabKeys().filter(g=>g!=='all');
  const activeAlerts=alertRecords.filter(r=>r.status==='active').length;
  menu.dataset.chartIndex=String(index);
  menu.innerHTML=`<button type="button" class="tv-menu-item" data-tv-add-alert="${index}"><span class="tv-menu-label">${icon('bell')}<span>以 ${escapeHTML(priceStr)} 在 ${escapeHTML(code)} 上添加警报…</span></span><kbd class="tv-menu-kbd">⌥A</kbd></button><button type="button" class="tv-menu-item" data-card-compare="${index}"><span class="tv-menu-label">${icon('pluscircle')}<span>在 ${escapeHTML(code)} 上叠加比较…</span></span></button><div class="tv-menu-sep"></div><button type="button" class="tv-menu-item" data-tv-copy-price="${escapeHTML(rawPrice)}"><span class="tv-menu-label"><span>复制价格 ${escapeHTML(priceStr)}</span></span></button><button type="button" class="tv-menu-item" data-tv-manage-alerts="1"><span class="tv-menu-label"><span>管理全部警报 (${activeAlerts})</span></span></button><div class="tv-menu-sep"></div><div class="tv-submenu-wrap"><button type="button" class="tv-menu-item" data-tv-sub-toggle="1"><span class="tv-menu-label">${icon('plus')}<span>添加 ${escapeHTML(code)} 到自选表</span></span><span class="tv-menu-kbd">▸</span></button><div class="tv-submenu">${groups.map(g=>`<button type="button" class="${'tv-menu-item '}${g===curGroup?'active':''}" data-tv-move-group="${escapeHTML(g)}" data-tv-asset-id="${escapeHTML(a.id)}"><span>${escapeHTML(g)}</span>${g===curGroup?'<span>✓</span>':''}</button>`).join('')}<div class="tv-menu-sep"></div><button type="button" class="tv-menu-item" data-tv-new-group="${escapeHTML(a.id)}"><span>＋ 新建分组并加入…</span></button></div></div><button type="button" class="tv-menu-item" data-tv-add-note="1"><span class="tv-menu-label">${icon('book')}<span>为 ${escapeHTML(code)} 添加文本笔记</span></span><kbd class="tv-menu-kbd">⌥N</kbd></button>${!isMobileViewport()&&state.workspace==='global'&&focusIndex===null&&state.layout>(state.customWorkspace?0:1)?`<div class="tv-menu-sep"></div><button type="button" class="tv-menu-item" data-tv-remove-chart="${index}"><span class="tv-menu-label">${icon('trash')}<span>移除此图表</span></span></button>`:''}<div class="tv-menu-sep"></div><button type="button" class="tv-menu-item" data-tv-open-settings="1"><span class="tv-menu-label">${icon('settings')}<span>设置…</span></span></button>`;
  menu.hidden=false;
  const rect=anchorEl?.getBoundingClientRect?.();
  const mw=menu.offsetWidth||260,mh=menu.offsetHeight||320;
  const left=rect?Math.max(8,Math.min(rect.left,window.innerWidth-mw-8)):Math.max(8,window.innerWidth/2-mw/2);
  const top=rect?(rect.bottom+4+mh<=window.innerHeight-8?rect.bottom+4:Math.max(8,rect.top-mh-4)):Math.max(8,window.innerHeight/2-mh/2);
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
  const sub=menu.querySelector('.tv-submenu');
  if(sub)sub.classList.toggle('flip-left',left+mw+192>window.innerWidth-8);
}
async function createPriceAlertAt(index,value,condition='cross',snapshot=null){
  const c=configs()[index]||activeConfig(),a=assetById(c?.assetId);
  if(!a)throw Error('未找到当前品种');
  if(!Number.isFinite(value)||value<=0)throw Error('请输入大于 0 的有效价格');
  try{if(typeof Notification!=='undefined'&&Notification.permission==='default')void Notification.requestPermission().catch(()=>{});}catch{}
  if(snapshot&&snapshot.asset!==c.assetId)throw Error('当前品种已改变，请重新打开告警设置');
  const context=alertSourceContext((snapshot||getSnapshot(c.assetId,c.timeframe,c.source||'auto'))?.source);
  const response=await alertRequest('','POST',{asset:c.assetId,price:value,condition,...context});
  alertRecords=alertRecords.filter(r=>r.id!==response.record.id).concat(response.record);
  const inst=chartInstances[index];
  if(inst&&!inst.destroyed&&inst.chart?.drawings?.add){
    const tMs=inst.bars?.at(-1)?.time||Date.now(),chartPrice=toChartPrice(value,inst.options.sourceData?.source?.priceBasis);
    const beforeIds=new Set((inst.getDrawingList?.()||[]).map(x=>x.id));
    const added=inst.chart.drawings.add('pricealert',{anchors:[{time:tMs,price:chartPrice}],props:{alertId:null,status:'未启用',condition}});
    const afterList=inst.getDrawingList?.()||[];
    const newId=typeof added==='string'?added:(added?.id||afterList.find(x=>!beforeIds.has(x.id)&&x.type==='pricealert')?.id||afterList.at(-1)?.id);
    if(newId){updateAlertDrawing(inst,newId,{anchors:[{time:tMs,price:chartPrice}],props:{alertId:response.record.id,alertDrawingId:newId,status:'监测中',condition}});inst.flushState?.({notify:true});}
  }
  await pollAlerts();
  return {record:response.record,code:shortSymbol(a.symbol),asset:a};
}
function openQuickAlertDialog(index=state.active,presetPrice=null){
  const c=configs()[index]||activeConfig(),a=assetById(c?.assetId);if(!a)return;
  const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto'),livePrice=snap?.quote?.price??a.price;
  const hasPreset=Number.isFinite(presetPrice)&&presetPrice>0,targetPrice=hasPreset?presetPrice:livePrice;
  const dec=a.decimals??2,initPrice=Number.isFinite(targetPrice)?Number(targetPrice.toFixed(dec)):'';
  const defaultCond=(hasPreset&&Number.isFinite(livePrice)&&livePrice>0)?(targetPrice>livePrice*1.001?'above':targetPrice<livePrice*0.999?'below':'cross'):'cross';
  const code=shortSymbol(a.symbol);
  openUtility(`在 ${code} 上创建警报`,'TRADINGVIEW ALERT',`<div id="guanlan-add-alert-body"><div class="tv-alert-head"><div class="tv-alert-asset">${assetIcon(a)}<div><strong>${escapeHTML(code)}</strong><small>${escapeHTML(a.name)}</small></div></div><span class="tv-alert-live">现价 ${escapeHTML(formatPrice(a,livePrice))}</span></div><div class="tv-alert-row"><div><label class="field-label" for="quick-alert-cond">触发条件</label><select class="field-input" id="quick-alert-cond"><option value="cross">价格穿越</option><option value="above">上穿 / 达到或高于</option><option value="below">下穿 / 达到或低于</option></select></div><div><label class="field-label" for="quick-alert-price">实际目标价格</label><input class="field-input" id="quick-alert-price" type="number" step="any" value="${escapeHTML(String(initPrice))}" placeholder="输入目标价格"/></div></div><div class="alert-quick-pcts" id="quick-alert-pcts"><button type="button" data-alert-pct="-5">-5%</button><button type="button" data-alert-pct="-3">-3%</button><button type="button" data-alert-pct="-1">-1%</button><button type="button" data-alert-pct="0">现价</button><button type="button" data-alert-pct="1">+1%</button><button type="button" data-alert-pct="3">+3%</button><button type="button" data-alert-pct="5">+5%</button></div><div class="tv-alert-preview" id="tv-alert-preview"></div><p class="utility-copy" id="quick-alert-status" role="status"></p><div class="utility-actions"><button type="button" class="secondary-button" id="quick-alert-manage">查看全部警报</button><button type="button" class="primary-button tv-alert-submit" id="quick-alert-submit">创建并启用警报</button></div></div>`);
  const priceEl=$('#quick-alert-price'),condEl=$('#quick-alert-cond'),previewEl=$('#tv-alert-preview'),statusEl=$('#quick-alert-status'),submitBtn=$('#quick-alert-submit');
  condEl.value=defaultCond;
  const syncPreview=()=>{if(!previewEl)return;const v=Number(priceEl.value),txt=({cross:'穿越',above:'达到或高于',below:'达到或低于'})[condEl.value]||'穿越';previewEl.innerHTML=Number.isFinite(v)&&v>0?`当 <b>${escapeHTML(code)}</b> ${escapeHTML(txt)} <b>${escapeHTML(formatPrice(a,v))}</b> 时声音并弹窗提示（本机每 10 秒监测 · 也可直接在图上拖动虚线改价）`:'请输入大于 0 的目标价格';};
  syncPreview();
  priceEl.addEventListener('input',syncPreview);
  condEl.addEventListener('change',syncPreview);
  priceEl.addEventListener('keydown',e=>{if(e.key==='Enter'&&!submitBtn.disabled){e.preventDefault();submitBtn.click();}});
  $('#quick-alert-pcts')?.addEventListener('click',e=>{
    const btn=e.target.closest('[data-alert-pct]');if(!btn||!Number.isFinite(livePrice))return;
    const pct=Number(btn.dataset.alertPct),nextVal=livePrice*(1+pct/100);
    priceEl.value=String(Number(nextVal.toFixed(dec)));
    if(pct>0)condEl.value='above';else if(pct<0)condEl.value='below';else condEl.value='cross';
    syncPreview();
  });
  $('#quick-alert-manage').onclick=()=>void openAlerts();
  submitBtn.onclick=async()=>{
    const value=Number(priceEl.value),condition=condEl.value;
    if(!Number.isFinite(value)||value<=0){statusEl.textContent='请输入大于 0 的有效价格';priceEl.focus();return;}
    submitBtn.disabled=true;statusEl.textContent='正在创建警报…';
    try{
      await createPriceAlertAt(index,value,condition,snap);
      if(submitBtn.isConnected)closeDialog('utility-dialog');
      toast(`已为 ${code} 添加警报：${formatPrice(a,value)}`);
    }catch(error){if(statusEl.isConnected)statusEl.textContent=error.message;submitBtn.disabled=false;}
  };
  setTimeout(()=>{priceEl?.focus();priceEl?.select?.();},20);
}
async function pollAlerts(){
  if(workspaceStopping)return false;
  const sequence=++alertPollSequence;
  try{const data=await alertRequest();if(sequence!==alertPollSequence)return false;alertRecords=data.records;alertEvents=data.events;alertServiceAvailable=true;alertServiceError='';alertMonitorRunning=data.monitor?.running!==false;const activeCnt=alertRecords.filter(r=>r.status==='active').length;$('#alert-count').textContent=activeCnt;const tbBadge=$('#toolbar-alert-count');if(tbBadge){tbBadge.textContent=activeCnt;tbBadge.hidden=activeCnt<=0;}const mbBadge=$('#mobile-alert-badge');if(mbBadge){mbBadge.textContent=activeCnt;mbBadge.hidden=activeCnt<=0;}
    if(seenAlerts)for(const event of alertEvents)if(!seenAlerts.has(event.id)){const msg=`${assetById(event.asset).name} 告警触发：${formatPrice(event.asset,event.price)} · ${formatTime(event.quoteTime)}`;toast(msg);playAlertChime();try{if(typeof Notification!=='undefined'&&Notification.permission==='granted')new Notification('观澜价格警报触发',{body:msg});}catch{}}
    seenAlerts=new Set(alertEvents.map(e=>e.id));
    syncAlertDrawings();if(document.body.dataset.mobileTab==='alerts'&&typeof renderMobileAlertsView==='function')renderMobileAlertsView();return true;
  }catch(error){if(sequence!==alertPollSequence)return false;alertServiceAvailable=false;alertServiceError=error.message;$('#alert-count').textContent='!';const tbBadge=$('#toolbar-alert-count');if(tbBadge)tbBadge.hidden=true;const mbBadge=$('#mobile-alert-badge');if(mbBadge)mbBadge.hidden=true;syncAlertDrawings();if(document.body.dataset.mobileTab==='alerts'&&typeof renderMobileAlertsView==='function')renderMobileAlertsView();return false;}
}
function installChartAlerts(instance,config){
  const linked=new Map(),pending=new Map();instance.alertPendingEdits=pending;let placedAt=0;
  const refreshLinks=()=>{linked.clear();for(const d of instance.getDrawingList()||[]){const rule=alertDrawingRule(d);if(rule){linked.set(d.id,rule);if(!d.props.alertDrawingId)updateAlertDrawing(instance,d.id,{props:{...d.props,alertDrawingId:d.id}});}}};
  refreshLinks();
  const capture=()=>{placedAt=instance.chart.drawings.getTool?.()==='pricealert'?Date.now():0;};
  instance.container.addEventListener('pointerdown',capture,true);
  instance.unsubs.push(()=>{instance.container.removeEventListener('pointerdown',capture,true);for(const entry of pending.values())clearTimeout(entry.timer);pending.clear();});
  instance.unsubs.push(instance.chart.on('drawing:created',({id})=>{
    const d=instance.getDrawingList().find(x=>x.id===id);if(d?.type!=='pricealert')return;
    const interactive=placedAt>0&&Date.now()-placedAt<1000;placedAt=0;linked.delete(id);
    // A copied line has no authority to edit its original server rule.
    updateAlertDrawing(instance,id,{props:{...d.props,alertId:null,alertDrawingId:id,status:'未启用'}});
    if(interactive)queueMicrotask(()=>{if(!instance.destroyed){const current=instance.getDrawingList().find(x=>x.id===id);if(current&&!alertDrawingRule(current))void configurePriceAlert(instance,current,{...config});}});
  }));
  const edited=({id})=>{
    if(instance.alertSyncing||instance.destroyed)return;
    const d=instance.getDrawingList().find(x=>x.id===id),rule=alertDrawingRule(d);
    if(!rule){linked.delete(id);clearTimeout(pending.get(id)?.timer);pending.delete(id);return;}
    linked.set(id,rule);const r=alertRecords.find(x=>x.id===rule),price=toActualPrice(d.anchors[0]?.price,instance.options?.sourceData?.source?.priceBasis);
    if(!r||!Number.isFinite(price)||price===r.price){clearTimeout(pending.get(id)?.timer);pending.delete(id);return;}
    clearTimeout(pending.get(id)?.timer);
    let sourceContext;try{sourceContext=alertSourceContext(instance.options?.sourceData?.source);}catch(error){toast(error.message);return;}
    const entry={price,timer:setTimeout(async()=>{
      if(instance.destroyed)return;
      const current=instance.getDrawingList().find(x=>x.id===id);
      if(alertDrawingRule(current)!==rule){pending.delete(id);return;}
      try{const response=await alertRequest(`/${rule}`,'PATCH',{price,...sourceContext});alertRecords=alertRecords.map(record=>record.id===rule?response.record:record);}
      catch(error){toast(error.message);}
      finally{if(pending.get(id)===entry)pending.delete(id);if(!instance.destroyed)await pollAlerts();}
    },400)};pending.set(id,entry);
  };
  instance.unsubs.push(instance.chart.on('drawing:edited',edited));
  const reconcile=()=>{
    const present=new Set(instance.getDrawingList().map(d=>d.id));
    for(const [id,rule]of linked)if(!present.has(id)){linked.delete(id);clearTimeout(pending.get(id)?.timer);pending.delete(id);if(alertRecords.some(r=>r.id===rule))void alertRequest(`/${rule}`,'PATCH',{status:'paused'}).then(pollAlerts).catch(e=>toast(e.message));}
  };
  instance.unsubs.push(instance.chart.on('drawing:removed',reconcile));
  instance.unsubs.push(instance.chart.on('drawing:history',()=>{reconcile();for(const d of instance.getDrawingList())edited({id:d.id});syncAlertDrawings();}));
  instance.unsubs.push(instance.chart.on('drawing:replaced',()=>{for(const entry of pending.values())clearTimeout(entry.timer);pending.clear();refreshLinks();syncAlertDrawings();}));
}
async function configurePriceAlert(instance,d,config){
  const source=instance.options?.sourceData?.source;
  const price=toActualPrice(d.anchors[0]?.price,instance.options?.sourceData?.source?.priceBasis);if(!Number.isFinite(price))return;
  openUtility('价格告警','',`<p class="utility-copy">${escapeHTML(assetById(config.assetId).name)} · 本机服务运行时每 10 秒检查。使用启用后的新报价，触发一次后停止。行情延迟遵循数据源。</p><label class="field-label">实际价格（已从图表口径换算）</label><input class="field-input" id="rule-price" type="number" step="any" value="${price}"/><label class="field-label">条件</label><select class="field-input" id="rule-condition"><option value="cross">价格穿越</option><option value="above">达到或高于</option><option value="below">达到或低于</option></select><p class="utility-copy" id="rule-status"></p><div class="utility-actions"><button class="primary-button" id="activate-price-rule">启用告警</button></div>`);
  const button=$('#activate-price-rule'),priceInput=$('#rule-price'),conditionInput=$('#rule-condition'),status=$('#rule-status'),dialog=$('#utility-dialog');
  let cancelled=false;const onClose=()=>{cancelled=true;};dialog.addEventListener('close',onClose,{once:true});
  button.onclick=async()=>{
    const value=Number(priceInput.value),condition=conditionInput.value;
    if(!Number.isFinite(value)||value<=0){status.textContent='请输入有效价格';return;}
    button.disabled=true;
    try{
      const response=await alertRequest('','POST',{asset:config.assetId,price:value,condition,...alertSourceContext(source)});
      const current=instance.destroyed?null:instance.getDrawingList().find(x=>x.id===d.id);
      const attach=current&&!cancelled&&button.isConnected;
      if(attach){alertRecords=alertRecords.filter(record=>record.id!==response.record.id).concat(response.record);instance.chart.drawings.update(d.id,{anchors:[{...current.anchors[0],price:toChartPrice(value,instance.options?.sourceData?.source?.priceBasis)}],props:{...current.props,alertId:response.record.id,alertDrawingId:d.id,status:'监测中',condition}});}
      else await alertRequest(`/${response.record.id}`,'PATCH',{status:'paused'});
      await pollAlerts();if(button.isConnected&&!cancelled)closeDialog('utility-dialog');toast(attach?'告警已启用':'操作已取消，新建告警已暂停');
    }catch(error){if(status.isConnected)status.textContent=error.message;button.disabled=false;}
    finally{dialog.removeEventListener('close',onClose);}
  };
}
function editAlertRule(record){
  openUtility('修改告警','',`<p class="utility-copy">${escapeHTML(assetById(record.asset).name)} · 修改监测中的规则会从现在重新开始。已暂停或已触发的规则不会自动重新启用。</p><label class="field-label" for="edit-alert-price">实际价格</label><input class="field-input" id="edit-alert-price" type="number" step="any" value="${record.price}"/><label class="field-label" for="edit-alert-condition">条件</label><select class="field-input" id="edit-alert-condition"><option value="cross">价格穿越</option><option value="above">达到或高于</option><option value="below">达到或低于</option></select><p class="utility-copy" id="edit-alert-status" role="status"></p><div class="utility-actions"><button class="primary-button" id="save-alert-rule">保存修改</button><button class="secondary-button" id="back-to-alerts">返回告警列表</button></div>`);
  const priceInput=$('#edit-alert-price'),conditionInput=$('#edit-alert-condition'),status=$('#edit-alert-status'),button=$('#save-alert-rule');conditionInput.value=record.condition;
  $('#back-to-alerts').onclick=()=>void openAlerts();
  button.onclick=async()=>{
    const price=Number(priceInput.value),condition=conditionInput.value;
    if(!Number.isFinite(price)||price<=0){status.textContent='请输入大于 0 的有效价格';return;}
    button.disabled=true;
    try{
      const current=await fetchBars(record.asset,'1d',{source:record.source,force:true,limit:2});
      const response=await alertRequest(`/${record.id}`,'PATCH',{price,condition,...alertSourceContext(current.source)});
      alertRecords=alertRecords.map(item=>item.id===record.id?response.record:item);syncAlertDrawings();
      if(button.isConnected){if(document.body.classList.contains('tv-mobile')&&typeof renderMobileAlertsView==='function'){closeDialog('utility-dialog');renderMobileAlertsView();}else await openAlerts();}toast('告警价格与条件已保存');
    }catch(error){if(status.isConnected)status.textContent=error.message;button.disabled=false;}
  };
}
async function openAlerts(){
  await pollAlerts();const disabled=alertServiceAvailable?'':' disabled';
  openUtility('价格告警','',`<p class="utility-copy">本机服务运行时每 10 秒检查；仅使用启用后的新报价。可点击下方按钮或菜单添加，也可使用绘图工具在图上点击创建。</p><div class="utility-actions" style="justify-content:flex-start;margin:0 0 12px"><button type="button" class="primary-button" id="alerts-new-btn">＋ 为当前品种新建警报</button></div>${alertServiceAvailable?'':`<p class="utility-copy" role="alert">无法连接告警服务：${escapeHTML(alertServiceError)}。下面只保留上次记录，当前状态未确认。</p>`}<div class="alert-log">${alertRecords.map(r=>`<div class="alert-record"><b>${escapeHTML(assetById(r.asset).name)} · ${formatPrice(r.asset,r.price)} · ${escapeHTML(alertRuleStatus(r,{available:alertServiceAvailable,running:alertMonitorRunning}))}</b><small>${escapeHTML(({cross:'价格穿越',above:'达到或高于',below:'达到或低于'})[r.condition]||'')} · ${escapeHTML((r.error||r.waiting)||r.delayLabel||'')} · 最近检查 ${r.checkedAt?formatTime(r.checkedAt/1000):'—'}</small><button data-alert-action="edit" data-alert-id="${r.id}"${disabled}>修改价格/条件</button><button data-alert-action="${r.status==='active'?'pause':'resume'}" data-alert-id="${r.id}"${disabled}>${r.status==='active'?'暂停':'重新启用'}</button><button data-alert-action="delete" data-alert-id="${r.id}"${disabled}>删除</button></div>`).join('')||`<p>${alertServiceAvailable?'暂无告警。':'尚未读取到告警记录。'}</p>`}</div><div class="alert-log">${alertEvents.slice(0,20).map(e=>`<p>${escapeHTML(assetById(e.asset).name)} ${formatPrice(e.asset,e.price)}<small> · ${formatTime(e.quoteTime)} · ${escapeHTML(e.source||'')}</small></p>`).join('')}</div>`);
  const newBtn=$('#alerts-new-btn');if(newBtn)newBtn.onclick=()=>openQuickAlertDialog(state.active);
  $$('[data-alert-action]').forEach(b=>b.onclick=async()=>{
    const action=b.dataset.alertAction,record=alertRecords.find(r=>r.id===b.dataset.alertId);
    if(action==='edit'){if(record)editAlertRule(record);return;}
    b.disabled=true;try{await alertRequest(`/${b.dataset.alertId}`,action==='delete'?'DELETE':'PATCH',action==='delete'?undefined:{status:action==='pause'?'paused':'active'});await openAlerts();}catch(e){b.disabled=false;toast(e.message);}
  });
}

let lastTVIdentity='';
function updateTVStatus(data){
  const identity=data.connected?`${data.username}:${data.expiresAt||''}`:'public';
  $('#tv-account').textContent=data.connected?'TV 已登录':'TV 账户';
  if(lastTVIdentity&&identity!==lastTVIdentity){invalidateMarketData();void refreshMarket(true);}
  lastTVIdentity=identity;
}
async function pollTVStatus(){if(workspaceStopping)return;try{const value=await getTVAccountStatus();if(!workspaceStopping)updateTVStatus(value);}catch{if(!workspaceStopping)$('#tv-account').textContent='TV 状态未知';}}
function openTradingViewAccount(){
  openUtility('TradingView 账户','',`<div id="tv-account-settings"></div>`);
  const symbol=assetById(activeConfig().assetId).sources?.find(s=>s.id==='tradingview')?.symbol||'NASDAQ:AAPL';
  const mounted=mountTVAccount($('#tv-account-settings'),{symbol,onChanged:updateTVStatus});utilityCleanup=()=>mounted.destroy();
}

function openSettings(section='appearance'){
  openUtility('工作台设置','',`<div class="settings-tabs" role="tablist"><button data-settings-tab="account" role="tab">账户</button><button data-settings-tab="appearance" role="tab">外观</button><button data-settings-tab="interaction" role="tab">图表与列表</button><button data-settings-tab="data" role="tab">数据源</button><button data-settings-tab="ai" role="tab">AI 接入</button><button data-settings-tab="sync" role="tab">个人同步</button><button data-settings-tab="workspace" role="tab">工作区</button></div><div id="settings-section" class="settings-section"></div>`);
  let settingsCleanup=()=>{};utilityCleanup=()=>settingsCleanup();
  const mount=tab=>{
    settingsCleanup();settingsCleanup=()=>{};
    $$('#utility-content [data-settings-tab]').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.settingsTab===tab)));
    // AI settings attach a ShadowRoot. Reusing that host hides every later
    // light-DOM panel behind the now-empty shadow tree; give each tab a host.
    const previous=$('#settings-section'),container=document.createElement('div');
    container.id='settings-section';container.className='settings-section';previous.replaceWith(container);
    if(tab==='account')mountAccountSettings(container);
    else if(tab==='appearance')mountThemeSettings(container,themeController);
    else if(tab==='interaction'){let adjustment=JSON.stringify([readInteraction().priceAdjustment,readInteraction().adjustmentBaseDate]);const mounted=mountInteractionSettings(container,{onChange:settings=>{const nextAdjustment=JSON.stringify([settings.priceAdjustment,settings.adjustmentBaseDate]);if(nextAdjustment!==adjustment){adjustment=nextAdjustment;chartInstances.forEach(chart=>chart.flushState?.({notify:true}));invalidateMarketData();renderCharts();}chartInstances.forEach(chart=>chart.applyInteractionSettings());syncMobileMode();renderWatchTabs();updateWatchlistQuotesInPlace();for(const i of visibleIndices())updateCardFeed(i,configs()[i]);void refreshWatchlist();}});settingsCleanup=()=>mounted.destroy();}
    else if(tab==='sync'){if(personalSync){const mounted=mountSyncSettings(container,personalSync);settingsCleanup=()=>mounted.destroy();}else container.textContent='本地存储尚未就绪';}
    else if(tab==='workspace')container.innerHTML=`<p class="settings-hint">绘图与笔记保存在此设备，可在“个人同步”中连接服务器。面板布局保留在此设备。</p><div class="utility-actions"><button class="secondary-button" id="reset-layout">恢复默认图表布局</button><button class="primary-button" id="settings-save">保存工作区</button></div>`;
    else if(tab==='data'){const mounted=mountDataSourceSettings(container,{onChanged:catalog=>{applyMarketCatalog(catalog);invalidateMarketData();renderCharts();void refreshWatchlist();},onError:error=>toast(error.message)});settingsCleanup=()=>mounted.destroy();}
    else if(tab==='ai'){const mounted=mountAISettings(container,{onSaved:()=>{void aiResearch?.refresh().catch(error=>toast(error.message));},onClose:()=>closeDialog('utility-dialog')});settingsCleanup=()=>mounted.destroy();}
    else container.textContent='加载设置…';
  };
  $$('#utility-content [data-settings-tab]').forEach(button=>button.onclick=()=>mount(button.dataset.settingsTab));mount(section);
}
function showResearchTab(tab){
  $('#ai-live-panel').hidden=tab!=='ai';$('#ai-statistics-panel').hidden=tab!=='statistics';
  $$('[data-research-tab]').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.researchTab===tab)));
}
async function getAIContext({signal}={}){
  signal?.throwIfAborted();
  if(barReplay?.isActive()){
    const observations=visibleIndices().filter(i=>barReplay.isReplaying(i)).flatMap(i=>{
      const inst=chartInstances[i],bars=barReplay.getBars(i);if(!bars?.length)return [];
      const cutoff=bars.at(-1).time;
      return [{asset:inst.options.asset,bars,sourceData:inst.options.sourceData},...(inst.options.comparisons||[])].map(item=>({asset:item.asset.name,symbol:item.asset.symbol,timeframe:configs()[i].timeframe,source:item.sourceData?.source,asOf:cutoff,quote:null,bars:item.bars.filter(b=>b.time<=cutoff).slice(-120),warnings:['回放数据，仅含当前回放位置及之前已加载的 K 线']}));
    });
    if(!observations.length)throw Error('请先选择回放起点');
    return {capturedAt:new Date().toISOString(),observations,sources:observations.map(o=>({label:o.source?.name||o.asset,symbol:o.symbol,timeframe:o.timeframe,asOf:o.asOf})),rules:'当前为历史回放，仅分析列出的截至回放位置的数据，不使用此后的行情。'};
  }
  const requests=visibleIndices().flatMap(index=>{const c=configs()[index];return [{asset:c.assetId,timeframe:c.timeframe,source:c.source||'auto'},...c.comparisons.map(asset=>({asset,timeframe:c.timeframe,source:comparisonSource(asset),comparison:true}))];});
  const distinct=[...new Map(requests.map(r=>[`${r.source}:${r.asset}:${r.timeframe}`,r])).values()];
  const pending=Promise.all(distinct.map(async r=>{
    const asset=assetById(r.asset);let data,error;
    try{data=await fetchBars(r.asset,r.timeframe,{source:r.source,force:true,limit:160});}catch(e){error=e.message;data=r.comparison?comparisonSnapshot(r.asset,r.timeframe):getSnapshot(r.asset,r.timeframe,r.source);}
    if(!data?.bars?.length)return {asset:asset.name,symbol:asset.symbol,timeframe:r.timeframe,error:error||'没有行情'};
    return {asset:asset.name,symbol:asset.symbol,timeframe:r.timeframe,source:data.source,quote:data.quote,asOf:data.asOf,fetchedAt:data.fetchedAt,delay:data.delay,warnings:data.warnings,error:error||data.error||null,bars:data.bars.slice(-120)};
  }));
  let cancel;
  const observations=await (signal?Promise.race([pending,new Promise((_,reject)=>{cancel=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();})]).finally(()=>signal.removeEventListener('abort',cancel)):pending);
  if(!observations.some(item=>item.bars?.length))throw new Error('当前图表没有可用真实行情，无法发起研究');
  return {capturedAt:new Date().toISOString(),timeZone:'Asia/Taipei',observations,sources:observations.map(o=>({label:o.source?.name||o.asset,symbol:o.source?.symbol||o.symbol,timeframe:o.timeframe,asOf:o.asOf,delay:o.delay?.label,error:o.error})),rules:'仅使用每个品种列出的真实K线。时间为UTC epoch秒；市场交易时段、报价币种及覆盖范围各异；缺失数据未填补。不得将K线开盘时间称为最新成交时间，不把tick量视为集中成交量。'};
}
function openNewsEvent(event){
 if(!event)return;
 const links=(event.sources||[]).filter(s=>validNewsURL(s.url));
 openUtility(event.title||'相关消息','',`<p>${event.precision==='date'?`报道日期：${new Date(event.time*1000).toISOString().slice(0,10)}（时刻未知，按 UTC 零点定位）`:`报道发布时间：${escapeHTML(new Date(event.time*1000).toLocaleString('zh-CN',{timeZone:'Asia/Taipei'}))}（UTC+8）`}</p><p class="settings-hint">${event.timeBasis==='source-publication-field'?'发布时间已与原网页的发布字段核对，图上标记按该时间定位。':event.timeBasis==='model-extracted-publication'?'时间由 AI 从已打开的来源网页提取，可点击原文核对。':'时间取自新闻目录的发布时间，不代表事件发生或首次公开时间。'}</p><h4>来源标题</h4><p>${escapeHTML(links[0]?.title||'')}</p><h4>AI 分析</h4><p>${escapeHTML(event.description||'')}</p><p>${escapeHTML(event.relevance||'')}</p><h4>消息来源</h4>${links.map(s=>`<p><a href="${escapeHTML(validNewsURL(s.url))}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.title)}</a><br><small>${escapeHTML(s.publisher||'')} · ${escapeHTML(s.precision==='date'?new Date(s.publishedAt*1000).toISOString().slice(0,10)+' · 时刻未知':new Date(s.publishedAt*1000).toLocaleString('zh-CN',{timeZone:'Asia/Taipei'})+' · UTC+8')}</small>${s.evidence==='article-body'?`<br><small>原文已读取 · ${escapeHTML((s.publicationEvidence||[]).map(v=>v.field+' = '+v.raw).join('；'))}${s.bodyTruncated?' · 正文过长，分析使用前段内容':''}</small><blockquote>${escapeHTML(s.excerpt||'')}</blockquote>`:''}</p>`).join('')}`);
}
async function saveRangeAnnotations(result){
 if(!result.selection||!result.scope||!result.drawingId)return;
 await personalSync.flush();
 const doc=personalSync.drawings(result.scope),updates=rangeAnnotationUpdates(doc,result,globalThis.Vela.createDrawing);
 const prior=personalSync.drawings(result.scope),byId=new Map(prior.drawings.map(d=>[d.id,d]));for(const d of updates)byId.set(d.id,d);await personalSync.setDrawings(result.scope,{version:1,drawings:[...byId.values()]},{previous:prior});
 applyShared();if(!await persist(true))throw Error('分析已完成，但保存标记失败');
}
async function saveAIResearch(result){
  await saveSharedNote({...result,body:[result.body,...(result.events||[]).map(e=>`${e.title}\n${e.sources.map(s=>`${s.publisher} · ${s.title}\n${s.url}`).join('\n')}`)].join('\n\n'),title:result.question.slice(0,80),symbols:result.sources.map(s=>s.symbol||s.label).join(' / '),time:new Date(result.generatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Taipei'}),kind:'ai-generated'});
  const ok=await persist(true);showBottom('notes');if(!ok)throw new Error('笔记已在内存中，但本地保存失败');toast('AI 研究已保存');
}
function openNewWorkspace(){openUtility('切换工作区','',`<div class="settings-list"><button class="symbol-result" data-new-template="global">${icon('grid')}<span><b>全球市场</b><small>四图并列 · 独立品种与周期</small></span></button><button class="symbol-result" data-new-template="compare">${icon('layers')}<span><b>跨资产比较</b><small>主图蜡烛 · 多标的折线叠加</small></span></button>${(state.customWorkspaces||[]).map(w=>`<div style="display:flex;gap:6px;align-items:center"><button class="symbol-result" style="flex:1" data-custom-workspace="${escapeHTML(w.id)}">${icon('grid')}<span><b>${escapeHTML(w.name)}</b><small>自定义工作区 · ${w.layout} 图</small></span></button><button class="secondary-button" data-delete-custom-workspace="${escapeHTML(w.id)}" aria-label="删除工作区 ${escapeHTML(w.name)}" title="删除此工作区">${icon('trash')}</button></div>`).join('')}</div><form class="settings-form" id="new-workspace-form"><label>新建自定义工作区<div style="display:flex;gap:8px"><input id="new-workspace-name" maxlength="24" placeholder="例如：美股科技" required /><button class="primary-button" type="submit">创建</button></div></label><small>新工作区为空白，可用“添加图表”或点击自选列表中的品种加入图表，与全球市场互不影响。</small></form>`);
  $('#new-workspace-form').onsubmit=e=>{e.preventDefault();const name=$('#new-workspace-name').value.trim();if(!name)return;createCustomWorkspace(name);closeDialog('utility-dialog');};}
// Custom workspaces: named copies of the 全球市场 chart grid (charts + layout). state.global always
// holds the open set; the others are kept in state.customWorkspaces / state.builtinGlobal.
function stashGlobalSet(){const snap={global:structuredClone(state.global),layout:state.layout,active:state.active};const w=(state.customWorkspaces||[]).find(x=>x.id===state.customWorkspace);if(w)Object.assign(w,snap);else state.builtinGlobal=snap;}
function openCustomWorkspace(id){
  id=id||null;const target=id?(state.customWorkspaces||[]).find(x=>x.id===id):state.builtinGlobal;
  if((state.customWorkspace||null)!==id){
    if(id&&!target)return;
    stashGlobalSet();state.customWorkspace=id;
    if(target){for(const c of target.global)for(const asset of [c.assetId,...(c.comparisons||[])])ensureAsset(asset);state.global=structuredClone(target.global);state.layout=target.layout;}
  }
  switchWorkspace('global');
}
function createCustomWorkspace(name){
  stashGlobalSet();state.customWorkspaces ||= [];
  const w={id:`ws_${crypto.randomUUID()}`,name,global:defaults().global,layout:0,active:0};
  state.customWorkspaces.push(w);state.customWorkspace=w.id;state.global=structuredClone(w.global);state.layout=0;switchWorkspace('global');toast(`已创建工作区「${name}」`);
}
function deleteCustomWorkspace(id){
  const w=(state.customWorkspaces||[]).find(x=>x.id===id);if(!w||!confirm(`删除工作区「${w.name}」？绘图和笔记会保留。`))return;
  state.customWorkspaces=state.customWorkspaces.filter(x=>x.id!==id);
  if(state.customWorkspace===id){state.customWorkspace=null;const b=state.builtinGlobal;if(b){state.global=structuredClone(b.global);state.layout=b.layout;}switchWorkspace('global');}else dirty();
  toast(`已删除工作区「${w.name}」`);
}

document.addEventListener('click',e=>{
  if(Date.now()<suppressWatchClickUntil&&e.target.closest('.watch-row,[data-watch-group]')){e.preventDefault();e.stopPropagation();return;}
  if(!e.target.closest('#watch-group-menu,[data-move-asset],[data-watch-header-picker]'))closeWatchGroupMenu();
  if(!e.target.closest('#chart-tv-menu,[data-chart-more]'))closeChartMoreMenu();
  if(!e.target.closest('#tv-axis-plus-menu,.tv-axis-plus-btn'))closeAxisPlusMenu();
  const b=e.target.closest('button,[data-select-asset]');if(!b||b.disabled)return;
  if(b.dataset.watchDel){e.stopPropagation();removeWatchAsset(b.dataset.watchDel);return;}
  if(b.dataset.watchGroup){watchGroup=b.dataset.watchGroup;try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}renderWatchlist();void refreshWatchlist();return;}
  if(b.dataset.watchHeaderPicker){openWatchHeaderMenu(b);return;}
  if(b.dataset.selectWatchTab){watchGroup=b.dataset.selectWatchTab;try{localStorage.setItem(WATCH_GROUP_KEY,watchGroup);}catch{}closeWatchGroupMenu();renderWatchlist();void refreshWatchlist();return;}
  if(b.dataset.deleteWatchTab){closeWatchGroupMenu();deleteWatchGroup(b.dataset.deleteWatchTab);return;}
  if(b.dataset.deletePredefinedWatch){closeWatchGroupMenu();deletePredefinedWatchGroups();return;}
  if(b.dataset.toggleWatchCol){const k=b.dataset.toggleWatchCol;watchCols[k]=!watchCols[k];try{localStorage.setItem(WATCH_COLS_KEY,JSON.stringify(watchCols));}catch{}applyWatchCols();closeWatchGroupMenu();return;}
  if(b.dataset.renameWatchTab){const grp=b.dataset.renameWatchTab;closeWatchGroupMenu();openWatchGroupManager();if(grp)document.querySelector(`#watch-group-mgr-list [data-rename-group="${CSS.escape(grp)}"]`)?.click();return;}
  if(b.dataset.manageWatchGroups){closeWatchGroupMenu();openWatchGroupManager();return;}
  if(b.dataset.moveAsset){openWatchGroupMenu(b.dataset.moveAsset,b);return;}
  if(b.dataset.moveTarget&&b.dataset.moveAssetId){moveAssetToGroup(b.dataset.moveAssetId,b.dataset.moveTarget);return;}
  if(b.dataset.moveNewGroup){openWatchGroupManager(b.dataset.moveNewGroup);return;}
  if(b.dataset.toggleDetail){watchDetailCollapsed=!watchDetailCollapsed;try{localStorage.setItem(WATCH_DETAIL_COLLAPSED_KEY,watchDetailCollapsed?'1':'0');}catch{}renderWatchDetail();return;}
  if(b.dataset.removeWatch){closeWatchGroupMenu();removeWatchAsset(b.dataset.removeWatch);return;}
  if(b.dataset.pinAsset){closeWatchGroupMenu();const id=b.dataset.pinAsset;const ids=orderedWatchItems(watchGroup).map(x=>x.id).filter(x=>x!==id);saveWatchOrder(watchGroup,[id,...ids]);renderWatchlist();toast('已置顶到当前分组首位');return;}
  if(b.dataset.chartMore!=null){openChartMoreMenu(Number(b.dataset.chartMore),b);return;}
  if(b.dataset.tvAddAlert!=null){const idx=Number(b.dataset.tvAddAlert);closeChartMoreMenu();openQuickAlertDialog(idx);return;}
  if(b.dataset.tvCopyPrice!=null){const p=b.dataset.tvCopyPrice;closeChartMoreMenu();if(p){try{void navigator.clipboard?.writeText(p).then(()=>toast(`已复制价格 ${p}`)).catch(()=>toast(`价格：${p}`));}catch{toast(`价格：${p}`);}}return;}
  if(b.dataset.tvManageAlerts){closeChartMoreMenu();void openAlerts();return;}
  if(b.dataset.tvSubToggle){b.closest('.tv-submenu-wrap')?.classList.toggle('open');return;}
  if(b.dataset.tvMoveGroup&&b.dataset.tvAssetId){closeChartMoreMenu();if(typeof moveAssetToGroup==='function')moveAssetToGroup(b.dataset.tvAssetId,b.dataset.tvMoveGroup);return;}
  if(b.dataset.tvNewGroup){const aid=b.dataset.tvNewGroup;closeChartMoreMenu();if(typeof openWatchGroupManager==='function')openWatchGroupManager(aid);return;}
  if(b.dataset.tvAddNote){closeChartMoreMenu();editNote();return;}
  if(b.dataset.tvOpenSettings){closeChartMoreMenu();openSettings('appearance');return;}
  if(b.dataset.tvRemoveChart!=null){closeChartMoreMenu();removeChart(Number(b.dataset.tvRemoveChart));return;}
  if(b.dataset.addChart){$('#layout-menu').hidden=true;$('#layout-button').setAttribute('aria-expanded','false');addChart();return;}

  if(b.dataset.close)closeDialog(b.dataset.close);
  if(b.dataset.selectAsset)selectAsset(b.dataset.selectAsset);
  if(b.dataset.workspace)b.dataset.workspace==='global'?openCustomWorkspace(null):switchWorkspace(b.dataset.workspace);
  if(b.dataset.customWorkspace){openCustomWorkspace(b.dataset.customWorkspace);if($('#utility-dialog').open)closeDialog('utility-dialog');}
  if(b.dataset.deleteCustomWorkspace){deleteCustomWorkspace(b.dataset.deleteCustomWorkspace);openNewWorkspace();}
  if(b.dataset.tool)setTool(b.dataset.tool);
  if(b.dataset.pickTool){closeDialog('utility-dialog');setTool(b.dataset.pickTool);}
  if(b.dataset.layout){if(state.workspace==='compare')switchWorkspace('global');focusIndex=null;state.layout=Number(b.dataset.layout);state.active=0;$('#layout-menu').hidden=true;$('#layout-button').setAttribute('aria-expanded','false');dirty();renderCharts();}
  if(b.dataset.cardSource!=null){selectChart(Number(b.dataset.cardSource));showBottom('sources');}
  if(b.dataset.retryFeed!=null)void loadChartData(Number(b.dataset.retryFeed),chartInstances[Number(b.dataset.retryFeed)],configs()[Number(b.dataset.retryFeed)],true);
  if(b.dataset.cardSymbol!=null){selectChart(Number(b.dataset.cardSymbol));openSymbols();}
  if(b.dataset.cardCompare!=null){closeChartMoreMenu();selectChart(Number(b.dataset.cardCompare));openComparison();}
  if(b.dataset.focusChart!=null)toggleFocus(Number(b.dataset.focusChart));
  if(b.dataset.drawingVersions!=null)openDrawingVersions(Number(b.dataset.drawingVersions));
  if(b.dataset.loadHistory!=null){const i=Number(b.dataset.loadHistory);void loadChartHistory(i,chartInstances[i],configs()[i]);}
  if(b.dataset.rangeAi!=null){const i=Number(b.dataset.rangeAi);selectChart(i);setTool('airange');toast('在图上依次点击区间起点和终点，完成后自动分析；Esc 取消');}
  if(b.dataset.removeComparison){const c=configs()[Number(b.dataset.card)];c.comparisons=c.comparisons.filter(id=>id!==b.dataset.removeComparison);dirty();renderCharts(Number(b.dataset.card));}
  if(b.dataset.bottom)showBottom(b.dataset.bottom);
  if(b.dataset.watchSort){setWatchSort(nextWatchSort(watchSort,b.dataset.watchSort));renderWatchlist();}
  if(b.dataset.prompt!=null)runResearch(prompts[Number(b.dataset.prompt)].prompt);
  if(b.dataset.note!=null)openNote(Number(b.dataset.note));
  if(b.dataset.nav){if(b.dataset.nav==='terminal'){switchWorkspace('global');}if(b.dataset.nav==='markets')openSymbols();if(b.dataset.nav==='research')showBottom('notes');if(b.dataset.nav==='alerts')void openAlerts();}
  if(b.dataset.newTemplate){b.dataset.newTemplate==='global'?openCustomWorkspace(null):switchWorkspace(b.dataset.newTemplate);closeDialog('utility-dialog');}
  if(b.dataset.range){const option=rangeOption(b.dataset.range);if(!option.disabled){chartInstances[state.active]?.setVisibleBars?.(option.count);$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));}}

  const handlers={
    'open-symbol':openSymbols,'watch-add':openSymbols,'view-all-markets':openSymbols,'open-comparison':openComparison,'quick-alert-btn':()=>openQuickAlertDialog(state.active),'replay-toggle':()=>barReplay?.toggle(),
    'refresh-market':()=>void refreshMarket(true),'tv-account':()=>void openTradingViewAccount(),'save-workspace':()=>persist(),'settings':openSettings,'new-workspace':openNewWorkspace,'add-workspace-tab':openNewWorkspace,
    'toggle-right':()=>{workspaceLayout?.togglePanel('ai');},
    'layout-button':()=>{$('#layout-menu').hidden=!$('#layout-menu').hidden;b.setAttribute('aria-expanded',String(!$('#layout-menu').hidden));},
    'indicator-toggle':()=>{const c=activeConfig();c.showMA=!c.showMA;chartInstances[state.active]?.update({showMA:c.showMA});updateControls();dirty();},
    'sync-toggle':()=>{state.sync=!state.sync;chartInstances.forEach(c=>c.setCrosshair(null));updateControls();dirty();},
    'magnet-toggle':()=>{magnet=!magnet;b.classList.toggle('active',magnet);b.setAttribute('aria-pressed',String(magnet));chartInstances.forEach(c=>c.update({magnet}));toast(magnet?'磁吸已开启：绘图吸附到开、高、低、收价格':'磁吸已关闭');},
    'undo-drawing':()=>chartInstances[state.active]?.undo(),'clear-drawing':()=>{chartInstances[state.active]?.clearDrawings();toast('已清空当前图绘图，可使用撤销恢复');},
    'all-drawing-tools':openAllTools,'drawing-objects':()=>chartInstances[state.active]?.openObjectTree(),
    'drawing-help':()=>openUtility('绘图操作','',`<div class="shortcut-list"><div>K 线回放复盘<kbd>⌥R</kbd></div><div>锁定 / 解锁绘图<kbd>⌥L</kbd></div><div>隐藏 / 显示绘图<kbd>⌥H</kbd></div><div>取消绘制<kbd>Esc</kbd></div><div>线段按 45° 对齐<kbd>按住 Shift</kbd></div><div>临时强磁吸（放置锚点）<kbd>Ctrl / ⌘</kbd></div><div>多选绘图<kbd>Shift + 点击</kbd></div><div>克隆并拖动<kbd>Ctrl / ⌘ + 拖动</kbd></div><div>撤销 / 重做<kbd>⌘Z / ⌘⇧Z</kbd></div><div>删除选中绘图<kbd>Delete</kbd></div></div><p class="utility-copy">双击绘图打开设置。绘图对象面板可选择、锁定、隐藏和删除对象。磁吸支持关闭、弱、强三档。</p>`),
    'toggle-bottom':()=>{workspaceLayout?.togglePanel('bottom');},
    'apply-comparison':()=>{activeConfig().comparisons=$$('#compare-options input:checked').map(i=>i.value);closeDialog('compare-dialog');dirty();renderCharts(state.active);toast(activeConfig().comparisons.length?'已加入折线叠加 · 主图保留蜡烛与价格轴':'已移除所有比较品种');},
    'clear-research':resetResearch,'save-research':saveResearch,'retry-research':()=>runResearch(currentQuestion),'start-first-research':()=>runResearch(prompts[0].prompt),
    'settings-save':async()=>{if(await persist())closeDialog('utility-dialog');},'sync-status':()=>openSettings('sync'),'new-note':()=>editNote(),'edit-note':()=>editNote(b.dataset.noteId),
    'reset-layout':()=>{const d=defaults();focusIndex=null;state.global=d.global;state.compare=d.compare;state.workspace='global';state.layout=4;state.active=0;dirty();renderCharts();closeDialog('utility-dialog');toast('已恢复默认图表；笔记保留');},

    'delete-note':async()=>{await personalSync.removeNote(b.dataset.noteId);applyShared();await persist(true);closeDialog('utility-dialog');toast('已删除笔记');}
  };
  Promise.resolve(handlers[b.id]?.()).catch(e=>toast(e.message));
  if(b.dataset.researchTab)showResearchTab(b.dataset.researchTab);
});
document.addEventListener('click',e=>{if(!e.target.closest('.layout-picker')){$('#layout-menu').hidden=true;$('#layout-button').setAttribute('aria-expanded','false');}});
$('#symbol-dialog').addEventListener('close',()=>{symbolPicker?.destroy();symbolPicker=null;});
$('#compare-dialog').addEventListener('close',()=>{comparisonPicker?.destroy();comparisonPicker=null;});
$('#compare-options').addEventListener('change',updateComparisonCount);
$('#ai-form').addEventListener('submit',e=>{e.preventDefault();runResearch('统计当前工作区');});
$('#ai-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!$('#send-research').disabled)runResearch(e.target.value);}});
$$('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}}));
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
  if(barReplay?.handleKeydown?.(e))return;
  if(e.key==='Escape'){closeChartMoreMenu();closeAxisPlusMenu();setTool('cursor');chartInstances.forEach(c=>c.cancelDrawing?.());}
  if(e.altKey&&!e.metaKey&&!e.ctrlKey){if(e.code==='KeyA'){e.preventDefault();closeChartMoreMenu();closeAxisPlusMenu();openQuickAlertDialog(state.active,chartInstances[state.active]?.hoverPrice??null);return;}if(e.code==='KeyN'){e.preventDefault();if(typeof closeChartMoreMenu==='function')closeChartMoreMenu();editNote();return;}if(e.code==='KeyH'){e.preventDefault();chartInstances[state.active]?.toggleHideDrawings?.();return;}if(e.code==='KeyR'){e.preventDefault();barReplay?.toggle();return;}if(e.code==='KeyL'){e.preventDefault();chartInstances[state.active]?.toggleLockDrawings?.();return;}}
  if(!e.metaKey&&!e.ctrlKey&&!e.altKey){const tools={t:'trend',h:'horizontal',r:'rect',m:'measure'};if(tools[e.key.toLowerCase()]){e.preventDefault();setTool(tools[e.key.toLowerCase()]);}if(e.key==='/'){e.preventDefault();openSymbols();}}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();persist();}
});
addEventListener('pagehide',()=>{if(!workspaceStopping)void persist(true);});
document.addEventListener('visibilitychange',()=>{if(workspaceStopping)return;if(document.visibilityState==='hidden'){persist(true);closeLiveStream();}else if(document.visibilityState==='visible'){scheduleSyncLiveStream();void refreshMarket(true);}});
$('#active-source').addEventListener('change',e=>{const c=activeConfig(),source=e.target.value,mapping=assetById(c.assetId).sources?.find(s=>s.id===source);if(!supportedTimeframes({...c,source}).includes(c.timeframe)){toast(unsupportedTimeframeMessage(MARKET_SOURCES.find(s=>s.id===source)?.name||source,c.timeframe));e.target.value=c.source||'auto';return;}if(mapping?.proxy&&!proxyAccepted(c.assetId,source)){if(!confirm(`${mapping.proxyLabel}（${mapping.symbol}）。是否使用该代理品种？`)){e.target.value=c.source||'auto';return;}acceptProxy(c.assetId,source);}c.source=source;dirty();renderCharts(state.active);});
function syncStatusSummary(status){return status.error?`${status.pending} 项待传 · ${navigator.onLine===false?'离线':status.error}`:status.busy?'同步中…':status.conflicts?`${status.conflicts} 项冲突`:status.pending?`${status.pending} 项待传`:status.config?'云端已同步':'仅本机保存';}
function updateSyncStatus(status){const el=$('#sync-status');if(el)el.textContent=syncStatusSummary(status);const mobile=$('[data-mobile-sync-status]');if(mobile)mobile.textContent=syncStatusSummary(status);}
function applyShared(){
  if(!personalSync)return;
  state.notes=personalSync.list('note').sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  if(!appReady)return;
  if(pointerBusy){sharedPending=true;return;}
  applyingShared=true;
  try{const wlChanged=applySyncedWatchlist();for(const instance of chartInstances){if(!instance)continue;const document=personalSync.drawings(instance.sharedScope);if(stableJSON(instance.getDrawings())!==stableJSON(document)){instance.setDrawings(document);state.drawings[instance.sharedKey]=document;state.nativeStates[instance.sharedKey]=instance.getNativeState();}instance.syncDocument=instance.getDrawings();instance.syncRevs=personalSync.revisions(instance.sharedScope);}if(wlChanged){renderWatchTabs();renderWatchlist();renderWatchDetail();scheduleSyncLiveStream();}renderBottom();}
  finally{applyingShared=false;sharedPending=false;}
}
async function saveSharedNote(note){await personalSync.putNote({...note,id:note.id||crypto.randomUUID(),updatedAt:Date.now()});applyShared();}
function editNote(id){
  const original=id?personalSync.list('note').find(n=>n.id===id):null;if(id&&!original)return;
  const baseRev=id?personalSync.entities.get(`note:${id}`)?.rev:0;
  openUtility(original?'编辑笔记':'新建笔记','',`<label class="field-label" for="note-title">标题</label><input class="field-input" id="note-title" value="${escapeHTML(original?.title||'')}"/><label class="field-label" for="note-body">内容</label><textarea class="field-input note-editor" id="note-body">${escapeHTML(original?.body||'')}</textarea><p id="note-save-error" role="status"></p><div class="utility-actions"><button class="primary-button" id="note-save">保存笔记</button></div>`);
  $('#note-save').onclick=async()=>{const button=$('#note-save');button.disabled=true;try{const title=$('#note-title').value.trim(),body=$('#note-body').value;if(!title)throw Error('请填写标题');await personalSync.putNote({...original,id:id||crypto.randomUUID(),kind:original?.kind||'manual',title,body,symbols:original?.symbols||visibleAssets().map(a=>a.symbol).join(' / '),time:new Date().toLocaleString(uiLanguage()),updatedAt:Date.now()},{baseRev});applyShared();await persist(true);closeDialog('utility-dialog');showBottom('notes');toast('笔记已保存到此设备');}catch(e){$('#note-save-error').textContent=e.message;button.disabled=false;}};
}
document.addEventListener('pointerdown',e=>{if(e.target.closest('.chart-surface'))pointerBusy=true;},true);
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,()=>{pointerBusy=false;if(sharedPending)queueMicrotask(applyShared);});
async function initializeWorkspace(){
const webSession=await readWebSession();if(webSession.blocked)return;
try{
  if(navigator.locks){const acquired=await new Promise((resolve,reject)=>{navigator.locks.request('guanlan-workspace-writer-'+vaultSession().descriptor.id,{ifAvailable:true},lock=>{resolve(!!lock);return lock?new Promise(()=>{}):undefined;}).catch(reject);});if(!acquired)throw Error('同一浏览器已打开此工作区。请关闭旧页面后刷新，避免两个页面同时覆盖本机资料。');}
  personalSync=await new PersonalSync({onChange:()=>applyShared(),onStatus:updateSyncStatus}).open();
  const previous=await personalSync.store.read('meta','deviceWorkspace');if(previous)state={...state,...previous};
  if(webSession.enabled&&!webSession.offline&&(!personalSync.meta.config||personalSync.meta.config.url===(globalThis.GuanlanMobile?.localURL||location.origin)))await personalSync.connect({url:globalThis.GuanlanMobile?.localURL||location.origin,session:true,deviceName:personalSync.meta.deviceName});
  applySyncedWatchlist();
  if(personalSync.meta.config&&!personalSync.entities.get('watchlist:state'))scheduleSyncWatchlist();
  state.notes=personalSync.list('note').sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  await restoreMarketCache(personalSync.store);
}catch(e){
  $('#save-status').textContent='本地存储初始化失败';
  openUtility('本地资料未能载入','',`<p class="utility-copy">${escapeHTML(e.message)}。原资料已保留，工作区尚未启动。</p><button id="retry-workspace-start" class="primary-button">重新载入</button>`);
  $('#retry-workspace-start').onclick=()=>location.reload();return;
}
try{await refreshMarketCatalog();}catch(error){toast(error.message);}
hydrateIcons();renderRibbon();renderCharts();renderBottom();resetResearch();
aiResearch=mountAIResearch($('#ai-live-panel'),{getContext:getAIContext,onSettings:()=>openSettings('ai'),onSave:saveAIResearch,onResult:saveRangeAnnotations,onEvent:openNewsEvent});
workspaceLayout=new WorkspaceLayout({state:state.panelLayout,onChange:next=>{state.panelLayout=next;updateNativeToolbar();persist(true);}});
workspaceLayout.onChartsRendered({workspace:state.workspace,indices:visibleIndices()});
updateNativeToolbar();$('#save-status').textContent=saved?'已恢复此设备工作区':'尚未保存';

appReady=true;window.dispatchEvent(new CustomEvent('guanlan-ready',{detail:{charts:chartInstances.filter(Boolean).length,notes:state.notes.length}}));updateSyncStatus(personalSync.status());personalSync.start();if(personalSync.meta.config)void pollAlerts();registerTVAlertActions();initMobileAppUI();
mountWebSession({session:webSession,save:()=>persist(true),client:personalSync,notify:toast,
  stop:async()=>{workspaceStopping=true;++watchRefreshGen;++prefetchGeneration;++alertPollSequence;
    clearInterval(cryptoPollTimer);clearInterval(marketPollTimer);clearTimeout(cadenceTimer);clearTimeout(watchInitialTimer);
    clearTimeout(liveStreamSyncTimer);clearTimeout(tickFlushTimer);clearTimeout(prefetchTimer);clearTimeout(autoSaveTimer);clearTimeout(watchResortTimer);
    for(const timer of rolloverTimers.values())clearTimeout(timer);rolloverTimers.clear();pendingTickIds.clear();pendingTickDirs.clear();closeLiveStream();
    utilityCleanup();aiResearch?.destroy();await barReplay?.exit({silent:true,skipRestore:true});await closeMarketRequests();
  },destroy:()=>{appReady=false;workspaceLayout?.destroy();chartInstances.forEach(c=>c.destroy());chartInstances=[];}});
// Desktop assets already ship with the app. Reinstalling a full offline cache
// after each desktop cache cleanup duplicates every asset request and competes
// with first chart rendering. Web still needs its offline page cache.
if(!globalThis.GuanlanMobile&&'serviceWorker' in navigator&&['http:','https:'].includes(location.protocol))void navigator.serviceWorker.register('./sw.js').then(registration=>{const offer=()=>{if(registration.waiting&&navigator.serviceWorker.controller){const button=$('#offline-update');button.hidden=false;button.onclick=async()=>{if(await persist(true)){navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});registration.waiting.postMessage({type:'ACTIVATE'});}};}};offer();registration.addEventListener('updatefound',()=>{registration.installing?.addEventListener('statechange',offer);});}).catch(e=>{console.warn('离线页面缓存未启用',e);if(!sessionStorage.getItem('offline-cache-warning')){sessionStorage.setItem('offline-cache-warning','1');toast('此浏览器未启用离线页面缓存；绘图和笔记仍保存到本机。');}});
void navigator.storage?.persist?.();
let cryptoPollTimer=null,marketPollTimer=null;
function syncRefreshDropdown(seconds){
  const sel=$('#global-refresh-select');if(!sel)return;
  const val=String(seconds);
  if(![...sel.options].some(o=>o.value===val)){const opt=document.createElement('option');opt.value=val;opt.textContent=`刷新 ${val}s`;sel.prepend(opt);}
  sel.value=val;
}
function restartAutoRefreshTimers(seconds){
  if(workspaceStopping)return;
  if(cryptoPollTimer){clearInterval(cryptoPollTimer);cryptoPollTimer=null;}
  if(marketPollTimer){clearInterval(marketPollTimer);marketPollTimer=null;}
  if(seconds===0){closeLiveStream();return;}
  const isCustom=seconds!==30;
  setGlobalRefreshSeconds(isCustom?seconds:null);
  syncLiveStream(true);
  const cryptoMs=Math.max(1000,Math.min(4000,seconds*1000));
  const marketMs=isCustom?Math.max(1000,seconds*1000):5000;
  cryptoPollTimer=setInterval(()=>{if(document.visibilityState==='visible')void pollLiveCryptoQuotes();},cryptoMs);
  marketPollTimer=setInterval(()=>{if(document.visibilityState==='visible'){pollRound++;void refreshMarket(false);if(!liveStreamConnected?pollRound%2===0:pollRound%6===0)void refreshWatchlist();if(pollRound%3===0){void pollAlerts();void pollTVStatus();}}},marketMs);
}
async function initGlobalRefreshCadence(){
  let targetSec=30;
  try{
    const urlParam=new URLSearchParams(location.search).get('refresh');
    if(urlParam!==null&&urlParam.trim()!==''&&Number.isFinite(Number(urlParam))){
      const r=await fetch('/api/settings/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshSeconds:Number(urlParam)})});
      const d=await r.json();if(r.ok&&Number.isFinite(d.refreshSeconds))targetSec=d.refreshSeconds;
    }else{
      const r=await fetch('/api/settings/refresh');const d=await r.json();if(r.ok&&Number.isFinite(d.refreshSeconds))targetSec=d.refreshSeconds;
    }
  }catch{}
  if(workspaceStopping)return;
  if(targetSec===0)setGlobalRefreshSeconds(0);else if(targetSec!==30)setGlobalRefreshSeconds(targetSec);
  syncRefreshDropdown(targetSec);
  restartAutoRefreshTimers(targetSec);
  $('#global-refresh-select')?.addEventListener('change',async e=>{
    const next=Number(e.target.value);
    try{
      const r=await fetch('/api/settings/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshSeconds:next})});
      const d=await r.json();if(!r.ok)throw Error(d.error?.message||'刷新设置失败');
      if(d.refreshSeconds===0)setGlobalRefreshSeconds(0);else if(d.refreshSeconds!==30)setGlobalRefreshSeconds(d.refreshSeconds);else setGlobalRefreshSeconds(null);
      restartAutoRefreshTimers(d.refreshSeconds);
      toast(d.refreshSeconds===0?'已暂停自动刷新 (0s)':`自动刷新间隔已设为 ${d.refreshSeconds} 秒`);
    }catch(err){toast(err.message);}
  });
}
const cadenceTimer=setTimeout(()=>void initGlobalRefreshCadence(),600),watchInitialTimer=setTimeout(()=>void refreshWatchlist(),1800);void pollAlerts();void pollTVStatus();
}
void initializeWorkspace();

$('#utility-dialog').addEventListener('close',()=>{utilityCleanup();utilityCleanup=()=>{};});

function mountSymbolEntry(container,comparison){
 container.className='settings-form symbol-code-entry';container.innerHTML=`<label>行情来源<select data-code-source><option value="tradingview">TradingView</option><option value="binance">Binance</option><option value="coinbase">Coinbase Exchange</option><option value="alpaca">Alpaca IEX 美股</option><option value="yahoo">Yahoo Finance</option></select></label><label>行情代码<input data-code-symbol placeholder="NASDAQ:AAPL / BTC-USD / MSFT / SOLUSDT" aria-label="添加行情代码" /></label><button class="secondary-button" data-code-add>${comparison?'添加到叠加列表':'添加并切换主图'}</button><span data-code-status role="status"></span>`;
 const button=container.querySelector('[data-code-add]');button.onclick=async()=>{
  button.disabled=true;const status=container.querySelector('[data-code-status]'),dialog=container.closest('dialog'),controller=new AbortController(),cancel=()=>controller.abort();dialog.addEventListener('close',cancel,{once:true});
  try{const provider=container.querySelector('[data-code-source]').value,item=publicAsset(provider,container.querySelector('[data-code-symbol]').value);status.textContent='正在核验真实行情…';const message=await chooseSearchAsset({asset:item,provider},{signal:controller.signal},comparison);if(!controller.signal.aborted)status.textContent=message||'已添加。';}
  catch(e){if(!controller.signal.aborted)status.textContent=e.message;}finally{dialog.removeEventListener('close',cancel);button.disabled=false;}
 };
}
function maybeLoadHistory(index,instance,c){
 if(barReplay?.isReplaying?.(index)||!instance?.historyGesture||instance.historyBusy||instance.historyStopped)return;
 const range=instance.chart.getVisibleRange(),bars=instance.bars;
 if(range&&bars?.length&&range.from<=bars[Math.min(30,bars.length-1)].time){instance.historyGesture=false;void loadChartHistory(index,instance,c);}
}
async function loadChartHistory(index,instance,c){
 if(barReplay?.isReplaying?.(index)){toast('请退出回放后加载更早历史');return;}
 if(!instance||instance.destroyed||instance.historyBusy)return;instance.historyBusy=true;const button=$(`[data-load-history="${index}"]`);if(button){button.disabled=true;button.textContent='加载历史中…';}
 try{const data=await loadOlderBars(c.assetId,c.timeframe,{source:c.source||'auto'});if(instance.destroyed)return;
 const overlays=await Promise.all(c.comparisons.map(async id=>{
  const current=comparisonSeries(id,c.timeframe);
  if(!current.bars.length||current.bars[0].time<=data.bars[0].time)return current;
  try{
    const snapshot=await loadOlderBars(id,c.timeframe,{source:comparisonSource(id)});
    return {...current,bars:snapshot.bars,sourceData:snapshot};
  }catch{return current;}
 }));
 if(instance.destroyed||barReplay?.isReplaying?.(index))return;instance.update({bars:data.bars,sourceData:data,comparisons:overlays});instance.historyStopped=false;if(button)button.textContent=`已补载 ${data.historyAdded} 根 · 继续加载`;
 }catch(e){instance.historyStopped=true;if(button){button.textContent='历史未补载 · 点击重试';button.title=e.message;}toast(e.message);}finally{instance.historyBusy=false;if(button)button.disabled=!!barReplay?.isReplaying?.(index);}
}
function installRangeAI(instance,c){
 let placed=false;const capture=()=>{placed=instance.chart.drawings.getTool?.()==='airange';};instance.container.addEventListener('pointerdown',capture,true);instance.unsubs.push(()=>instance.container.removeEventListener('pointerdown',capture,true));
 instance.unsubs.push(instance.chart.on('drawing:created',({id})=>{const d=instance.getDrawingList().find(x=>x.id===id);if(!placed||d?.type!=='airange')return;placed=false;queueMicrotask(async()=>{if(instance.destroyed)return;try{const context=rangeResearchContext({asset:assetById(c.assetId),timeframe:c.timeframe,bars:instance.options.bars,sourceData:instance.options.sourceData,anchors:d.anchors,drawingId:id,comparisons:instance.options.comparisons});context.drawingScope=instance.sharedScope;showResearchTab('ai');if(workspaceLayout&&!workspaceLayout.getState().layouts[state.workspace].panels.ai)workspaceLayout.togglePanel('ai');await aiResearch.runSelection(context);}catch(e){toast(e.message);}});}));
}

let tvAlertActionsRegistered=false;
const alertCodeLabel=sym=>typeof shortSymbol==='function'?shortSymbol(sym):(String(sym||'').includes(':')?String(sym).split(':').slice(1).join(':'):String(sym||''));
function closeAxisPlusMenu(){const m=$('#tv-axis-plus-menu');if(m){m.hidden=true;delete m.dataset.chartIndex;}$$('.tv-axis-plus-btn.open').forEach(b=>{b.classList.remove('open');if(b._syncVisible)b._syncVisible();});}
function openAxisPlusMenu(index,price,anchorEl){
  const c=configs()[index]||activeConfig(),a=assetById(c?.assetId);
  if(!a||!Number.isFinite(price)||price<=0)return;
  let menu=$('#tv-axis-plus-menu');
  if(!menu){menu=document.createElement('div');menu.id='tv-axis-plus-menu';menu.className='tv-axis-plus-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.appendChild(menu);}
  const wasOpen=!menu.hidden&&Number(menu.dataset.chartIndex)===index;
  closeAxisPlusMenu();
  if(wasOpen)return;
  price=toActualPrice(price,chartInstances[index]?.options?.sourceData?.source?.priceBasis);
  const dec=a.decimals??2,cleanPrice=Number(price.toFixed(dec)),code=alertCodeLabel(a.symbol),priceStr=formatPrice(a,cleanPrice);
  const snap=getSnapshot(c.assetId,c.timeframe,c.source||'auto'),livePrice=snap?.quote?.price??a.price;
  const cond=(Number.isFinite(livePrice)&&livePrice>0)?(cleanPrice>livePrice*1.001?'above':cleanPrice<livePrice*0.999?'below':'cross'):'cross';
  const activeAlerts=alertRecords.filter(r=>r.status==='active').length;
  menu.dataset.chartIndex=String(index);
  menu.innerHTML=`<button type="button" class="tv-menu-item" data-axis-act="quick"><span class="tv-menu-label">${icon('bell')}<span>在 ${escapeHTML(priceStr)} 添加 ${escapeHTML(code)} 警报</span></span></button><button type="button" class="tv-menu-item" data-axis-act="custom"><span class="tv-menu-label">${icon('plus')}<span>以 ${escapeHTML(priceStr)} 自定义警报…</span></span><kbd class="tv-menu-kbd">⌥A</kbd></button><div class="tv-menu-sep"></div><button type="button" class="tv-menu-item" data-axis-act="manage"><span class="tv-menu-label"><span>管理全部警报 (${activeAlerts})</span></span></button>`;
  menu.querySelector('[data-axis-act="quick"]').onclick=async()=>{
    closeAxisPlusMenu();
    try{await createPriceAlertAt(index,cleanPrice,cond);toast(`已在 ${priceStr} 添加 ${code} 警报`);}catch(err){toast(err.message);}
  };
  menu.querySelector('[data-axis-act="custom"]').onclick=()=>{closeAxisPlusMenu();openQuickAlertDialog(index,cleanPrice);};
  menu.querySelector('[data-axis-act="manage"]').onclick=()=>{closeAxisPlusMenu();void openAlerts();};
  anchorEl.classList.add('open');
  menu.hidden=false;
  const rect=anchorEl.getBoundingClientRect(),mw=menu.offsetWidth||256,mh=menu.offsetHeight||140;
  const left=Math.max(8,Math.min(rect.left-mw-6,window.innerWidth-mw-8));
  const top=Math.max(8,Math.min(rect.top-mh/2+rect.height/2,window.innerHeight-mh-8));
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
}
function registerTVAlertActions(){
  if(tvAlertActionsRegistered)return;
  const Vela=globalThis.Vela;
  if(!Vela?.registerWidgetAction&&!Vela?.registerDrawingAction)return;
  tvAlertActionsRegistered=true;
  const resolveCtx=(ctx)=>{
    const idx=chartInstances.findIndex(x=>x?.chart===ctx?.chart);
    const i=idx>=0?idx:state.active;
    const inst=chartInstances[i];
    const c=configs()[i]||activeConfig(),a=assetById(c?.assetId);
    const rawPrice=Number.isFinite(ctx?.pointer?.price)?ctx.pointer.price:(inst?.lastContextPrice??inst?.hoverPrice??null);
    return {index:i,inst,asset:a,price:toActualPrice(rawPrice,inst?.options?.sourceData?.source?.priceBasis)};
  };
  if(Vela.registerWidgetAction){
    for(const zone of ['body','price-axis']){
      Vela.registerWidgetAction({
        id:`guanlan.alert.${zone}`,
        target:`context:${zone}`,
        order:-100,
        label:'添加价格警报…',
        when(ctx){
          const {asset,price}=resolveCtx(ctx);
          if(!asset||!Number.isFinite(price)||price<=0)return false;
          this.label=`在 ${formatPrice(asset,price)} 添加 ${alertCodeLabel(asset.symbol)} 警报… (⌥A)`;
          return true;
        },
        run(ctx){const {index,price}=resolveCtx(ctx);openQuickAlertDialog(index,price);}
      });
    }
  }
  if(Vela.registerDrawingAction){
    Vela.registerDrawingAction({
      id:'guanlan.alert.edit',
      label:'编辑价格警报…',
      surfaces:['menu'],
      order:-100,
      when:d=>d?.type==='pricealert'&&Boolean(alertDrawingRule(d)),
      run:(_ctx,d)=>{const r=alertRecords.find(x=>x.id===alertDrawingRule(d));if(r)editAlertRule(r);else toast('该警报线尚未关联监控规则');}
    });
    Vela.registerDrawingAction({
      id:'guanlan.alert.toggle',
      label:'暂停此警报',
      surfaces:['menu'],
      order:-99,
      when(d){if(d?.type!=='pricealert')return false;const r=alertRecords.find(x=>x.id===alertDrawingRule(d));if(!r)return false;this.label=r.status==='active'?'暂停此警报':'重新启用此警报';return true;},
      run:async(_ctx,d)=>{const r=alertRecords.find(x=>x.id===alertDrawingRule(d));if(!r)return;const next=r.status==='active'?'paused':'active';try{await alertRequest(`/${r.id}`,'PATCH',{status:next});await pollAlerts();toast(next==='paused'?'警报已暂停':'警报已启用');}catch(e){toast(e.message);}}
    });
    Vela.registerDrawingAction({
      id:'guanlan.alert.delete',
      label:'删除此警报',
      surfaces:['menu'],
      order:-98,
      when:d=>d?.type==='pricealert'&&Boolean(alertDrawingRule(d)),
      run:async(ctx,d)=>{const ruleId=alertDrawingRule(d);if(!ruleId)return;try{await alertRequest(`/${ruleId}`,'DELETE');alertRecords=alertRecords.filter(x=>x.id!==ruleId);ctx?.chart?.drawings?.remove?.(d.id);await pollAlerts();toast('警报已删除');}catch(e){toast(e.message);}}
    });
  }
}
function installTVPriceAxisAlert(instance,index){
  const ctrl=instance?.chart?.renderer,native=ctrl?.renderer||instance?.chart?.orchestrator?.renderer||ctrl,plot=native?.plot||instance.container?.querySelector?.('.vela-cell canvas')?.parentElement;
  if(!ctrl||!plot||instance.destroyed)return;
  const btn=document.createElement('button');
  btn.type='button';btn.className='tv-axis-plus-btn';btn.hidden=true;btn.title='在此价格添加警报 (点击快捷菜单)';
  btn.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 6.5v7M6.5 10h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  let hoverBtn=false,curPrice=null;
  const syncVisible=()=>{const menuOpen=$('#tv-axis-plus-menu')&&!$('#tv-axis-plus-menu').hidden&&Number($('#tv-axis-plus-menu').dataset.chartIndex)===index;const hasTool=Boolean(instance.chart?.drawings?.getTool?.()||instance.chart?.drawings?.getMode?.());const show=!hasTool&&Number.isFinite(curPrice)&&curPrice>0&&(hoverBtn||menuOpen||instance.inPricePlot);btn.hidden=!show;};
  btn._syncVisible=syncVisible;
  const updatePos=(yPx,price)=>{
    curPrice=price;instance.hoverPrice=price;
    const x=Math.max(40,native?.coords?.width||(plot.clientWidth-(native?.rightAxisW||60)));
    btn.style.left=`${x}px`;btn.style.top=`${yPx}px`;
    syncVisible();
  };
  const trackPointer=(e)=>{
    const rect=plot.getBoundingClientRect(),y=e.clientY-rect.top;
    const pane=native?.scene?.panes?.get?.('price');
    if(pane&&native?.coords?.yToPrice&&y>=pane.bounds.top&&y<=pane.bounds.top+pane.bounds.height){
      const p=native.coords.yToPrice(y,pane.scale,pane.bounds);
      if(Number.isFinite(p)&&p>0){instance.lastContextPrice=p;return {y,price:p};}
    }
    return null;
  };
  const onPlotMove=(e)=>{if(e.pointerType==='touch')return;const hit=trackPointer(e);if(hit){instance.inPricePlot=true;if(!Number.isFinite(curPrice))updatePos(hit.y,hit.price);}else if(!hoverBtn){instance.inPricePlot=false;syncVisible();}};
  const onPlotDown=(e)=>{trackPointer(e);};
  const onPlotLeave=(e)=>{if(e?.pointerType==='touch')return;instance.inPricePlot=false;if(!hoverBtn){curPrice=null;syncVisible();}};
  const onBtnEnter=(e)=>{if(e?.pointerType==='touch')return;hoverBtn=true;syncVisible();};
  const onBtnLeave=(e)=>{if(e?.pointerType==='touch')return;hoverBtn=false;syncVisible();};
  const onBtnDown=(e)=>{e.stopPropagation();};
  const onBtnClick=(e)=>{e.preventDefault();e.stopPropagation();if(Number.isFinite(curPrice)&&curPrice>0)openAxisPlusMenu(index,curPrice,btn);};
  btn.addEventListener('pointerenter',onBtnEnter);
  btn.addEventListener('pointerleave',onBtnLeave);
  btn.addEventListener('pointerdown',onBtnDown);
  btn.addEventListener('click',onBtnClick);
  plot.addEventListener('pointermove',onPlotMove);
  plot.addEventListener('pointerdown',onPlotDown,true);
  plot.addEventListener('pointerleave',onPlotLeave);
  const offCross=ctrl.onCrosshairMove(ev=>{
    if(ev&&ev.paneKind==='price'&&Number.isFinite(ev.price)&&ev.price>0){
      instance.inPricePlot=true;instance.lastContextPrice=ev.price;
      const pane=native?.scene?.panes?.get?.(ev.paneId||'price');
      const y=Number.isFinite(native?.scene?.crosshair?.y)?native.scene.crosshair.y:((pane&&native?.coords?.priceToY)?native.coords.priceToY(ev.price,pane.scale,pane.bounds):null);
      if(Number.isFinite(y)){updatePos(y,ev.price);return;}
    }
    const menuOpen=$('#tv-axis-plus-menu')&&!$('#tv-axis-plus-menu').hidden&&Number($('#tv-axis-plus-menu').dataset.chartIndex)===index;
    if(!hoverBtn&&!menuOpen){curPrice=null;instance.hoverPrice=null;instance.inPricePlot=false;syncVisible();}
  });
  const offViewport=instance.chart.on('viewport:changed',()=>{
    const menuOpen=$('#tv-axis-plus-menu')&&!$('#tv-axis-plus-menu').hidden&&Number($('#tv-axis-plus-menu').dataset.chartIndex)===index;
    if(menuOpen||!Number.isFinite(curPrice)||curPrice<=0||!instance.inPricePlot)return;
    const pane=native?.scene?.panes?.get?.('price');
    const y=(pane&&native?.coords?.priceToY)?native.coords.priceToY(curPrice,pane.scale,pane.bounds):null;
    if(pane&&Number.isFinite(y)&&y>=pane.bounds.top&&y<=pane.bounds.top+pane.bounds.height)updatePos(y,curPrice);
    else btn.hidden=true;
  });
  plot.appendChild(btn);
  instance.unsubs.push(()=>{
    offCross?.();
    offViewport?.();
    plot.removeEventListener('pointermove',onPlotMove);
    plot.removeEventListener('pointerdown',onPlotDown,true);
    plot.removeEventListener('pointerleave',onPlotLeave);
    btn.remove();
  });
}

let mobilePreviousLayout=null;let mobileTab='watchlist', mobileResearchSub='notes', mobileDrawOpen=false, mobileWasActive=false;
const mobileShortSym=sym=>String(sym||'').includes(':')?String(sym).split(':').slice(1).join(':'):String(sym||'');
function isMobileViewport(){return !!globalThis.GuanlanMobile||window.innerWidth<=800||(globalThis.matchMedia?.('(pointer: coarse)').matches&&Math.min(window.innerWidth,window.innerHeight)<=520);}
function resizeVisibleCharts(){requestAnimationFrame(()=>requestAnimationFrame(()=>{chartInstances.forEach(c=>c?.resize?.());}));}
function setMobileTab(tab){
  mobileTab=tab;document.body.dataset.mobileTab=tab;
  $$('#tv-mobile-tabbar [data-mobile-tab]').forEach(b=>b.classList.toggle('active',b.dataset.mobileTab===tab));
  if(tab==='chart'){resizeVisibleCharts();requestAnimationFrame(()=>$('#timeframe-button')?.scrollIntoView?.({inline:'center',block:'nearest'}));}
  else if(tab==='alerts'){renderMobileAlertsView();void pollAlerts();}
  else if(tab==='research'){setMobileResearchSub(mobileResearchSub);}
  else if(tab==='menu'){renderMobileMenuView();}
  else if(tab==='watchlist'){if(typeof renderWatchTabs==='function')renderWatchTabs();renderWatchlist();}
}
function setMobileResearchSub(sub){
  mobileResearchSub=sub;document.body.dataset.mobileResearch=sub;
  $$('#mobile-research-seg [data-mobile-research]').forEach(b=>b.classList.toggle('active',b.dataset.mobileResearch===sub));
  if(sub==='notes')showBottom('notes');
}
function renderMobileAlertsView(){
  const host=$('#mobile-alerts-view');if(!host)return;
  const disabled=alertServiceAvailable?'':' disabled';
  const rows=alertRecords.map(r=>{
    const a=assetById(r.asset),st=alertRuleStatus(r,{available:alertServiceAvailable,running:alertMonitorRunning});
    const cls=r.status==='active'?'active':r.status==='triggered'?'triggered':'';
    const cond=({cross:'穿越',above:'达到或高于',below:'达到或低于'})[r.condition]||'';
    return `<div class="m-card"><div class="m-alert-top"><strong>${escapeHTML(a.name)} · ${escapeHTML(mobileShortSym(a.symbol))}</strong><span class="m-pill ${cls}">${escapeHTML(st)}</span></div><div class="m-alert-meta">目标价：<b>${escapeHTML(formatPrice(a,r.price))}</b>（${escapeHTML(cond)}）<br>${escapeHTML((r.error||r.waiting)||r.delayLabel||'后台每 10 秒监测')}${r.checkedAt?` · 检查 ${escapeHTML(formatTime(r.checkedAt/1000))}`:''}</div><div class="m-alert-actions"><button type="button" data-m-alert-act="edit" data-alert-id="${escapeHTML(r.id)}"${disabled}>修改</button><button type="button" data-m-alert-act="${r.status==='active'?'pause':'resume'}" data-alert-id="${escapeHTML(r.id)}"${disabled}>${r.status==='active'?'暂停':'启用'}</button><button type="button" data-m-alert-act="delete" data-alert-id="${escapeHTML(r.id)}"${disabled}>删除</button></div></div>`;
  }).join('')||`<div class="m-card"><div class="m-alert-meta">${alertServiceAvailable?'暂无价格警报，点击右上角「＋ 新建」可设置提醒。':'正在连接告警服务…'}</div></div>`;
  const evRows=alertEvents.slice(0,20).map(e=>`<div class="m-card"><div class="m-alert-top"><strong>${escapeHTML(assetById(e.asset).name)}</strong><span>${escapeHTML(formatPrice(e.asset,e.price))}</span></div><div class="m-alert-meta">触发时间 ${escapeHTML(formatTime(e.quoteTime))} · ${escapeHTML(e.source||'')}</div></div>`).join('');
  host.innerHTML=`<header class="m-screen-head"><h2>价格警报</h2><button type="button" class="primary-button" id="m-new-alert">＋ 新建</button></header><div class="m-screen-body"><div class="m-section-title">我的警报 (${alertRecords.length})</div>${rows}${evRows?`<div class="m-section-title">最近触发记录</div>${evRows}`:''}</div>`;
}
function renderMobileMenuView(){
  const host=$('#mobile-menu-view');if(!host)return;const scrollTop=host.querySelector('.m-screen-body')?.scrollTop||0;
  const st=personalSync?syncStatusSummary(personalSync.status()):'仅本机保存';
  const mode=themeController.settings.mode;
  const modeLabel=mode==='light'?'浅色模式':mode==='system'?'跟随系统':'深色模式';
  const logoutEl=$('#web-logout'),canLogout=logoutEl&&!logoutEl.hidden;
  const groupBtn=typeof openWatchGroupManager==='function'?'<button type="button" class="m-menu-item" data-m-act="manage-groups"><span>管理自选分组</span><small>▸</small></button>':'';
  host.innerHTML=`<header class="m-screen-head"><h2>菜单与设置</h2></header><div class="m-screen-body">
    <div class="m-menu-group"><button type="button" class="m-menu-item" data-m-act="settings-account"><span>账户与自动锁定</span><small>▸</small></button></div><div class="m-section-title">云端同步</div>
    <div class="m-menu-group"><div class="m-menu-item"><span>同步状态</span><small data-mobile-sync-status>${escapeHTML(st)}</small></div><button type="button" class="m-menu-item" data-m-act="sync-now"><span>立即双向同步</span><small>▸</small></button></div>
    <div class="m-section-title">看盘与外观</div>
    <div class="m-menu-group"><button type="button" class="m-menu-item" data-m-act="drawing-settings"><span>绘图工具与单／双图</span><small>▸</small></button><button type="button" class="m-menu-item" data-m-act="toggle-theme"><span>切换浅色 / 深色主题</span><small>${escapeHTML(modeLabel)}</small></button><button type="button" class="m-menu-item" data-m-act="refresh-market"><span>刷新当前实时行情</span><small>↻</small></button><button type="button" class="m-menu-item" data-m-act="open-symbols"><span>搜索并切换品种</span><small>▸</small></button>${groupBtn}<button type="button" class="m-menu-item" data-m-act="open-compare"><span>叠加对比品种</span><small>▸</small></button></div>
    <div class="m-section-title">系统与账户</div>
    <div class="m-menu-group"><button type="button" class="m-menu-item" data-m-act="settings-tv"><span>TradingView 账户</span><small>${escapeHTML($('#tv-account')?.textContent||'')}</small></button><button type="button" class="m-menu-item" data-m-act="settings-ai"><span>AI 投研配置</span><small>▸</small></button><button type="button" class="m-menu-item" data-m-act="settings-data"><span>数据源设置</span><small>▸</small></button><button type="button" class="m-menu-item" data-m-act="settings-sync"><span>同步服务器详情</span><small>▸</small></button>${canLogout?`<button type="button" class="m-menu-item danger" data-m-act="logout"><span>退出登录</span><small>${escapeHTML(logoutEl.textContent||'')}</small></button>`:''}</div>
  </div>`;
  host.querySelector('.m-screen-body').scrollTop=scrollTop;
}
function syncMobileMode(){
  const active=isMobileViewport();
  const device=browserMobileDevice(),enabled=mobileDrawingEnabled(readInteraction().mobileDrawing,device);
  const mobileCount=active?Math.min(readInteraction().mobileCharts,mobileChartLimit(device)):0;
  const countChanged=Number(document.body.dataset.mobileCharts||0)!==mobileCount;
  document.body.dataset.mobileCharts=String(mobileCount);
  if(active&&mobileDrawOpen&&!enabled){setTool('cursor');chartInstances.forEach(c=>c.cancelDrawing?.());}
  mobileDrawOpen=enabled;
  const drawButton=$('#mobile-draw-toggle');drawButton?.classList.toggle('active',enabled);drawButton?.setAttribute('aria-pressed',String(enabled));
  document.body.classList.toggle('tv-mobile',active);
  if(active){
    if(!mobileWasActive){mobilePreviousLayout={layout:state.layout,active:state.active,focus:focusIndex};mobileWasActive=true;focusIndex=null;renderCharts();setMobileTab(mobileTab);}else if(countChanged){renderCharts();}
    updateNativeToolbar();resizeVisibleCharts();
  }else if(mobileWasActive){
    mobileWasActive=false;delete document.body.dataset.mobileTab;delete document.body.dataset.mobileResearch;if(mobilePreviousLayout){state.layout=mobilePreviousLayout.layout;state.active=mobilePreviousLayout.active;focusIndex=mobilePreviousLayout.focus;mobilePreviousLayout=null;renderCharts();}updateNativeToolbar();resizeVisibleCharts();
  }
}
function initMobileAppUI(){
  $('#tv-mobile-tabbar')?.addEventListener('click',e=>{const b=e.target.closest('[data-mobile-tab]');if(b)setMobileTab(b.dataset.mobileTab);});
  $('#mobile-research-seg')?.addEventListener('click',e=>{const b=e.target.closest('[data-mobile-research]');if(b)setMobileResearchSub(b.dataset.mobileResearch);});
  $('#mobile-draw-toggle')?.addEventListener('click',e=>{e.stopPropagation();saveInteraction({...readInteraction(),mobileDrawing:mobileDrawOpen?'off':'on'});syncMobileMode();});
  $('#mobile-fit-all')?.addEventListener('click',e=>{e.stopPropagation();chartInstances[state.active]?.setVisibleBars?.('all');toast('已显示全部已加载区间');});
  $('#mobile-alerts-view')?.addEventListener('click',async e=>{
    if(e.target.closest('#m-new-alert')){if(typeof openQuickAlertDialog==='function')openQuickAlertDialog(state.active);else void openAlerts();return;}
    const b=e.target.closest('[data-m-alert-act]');if(!b||b.disabled)return;
    const act=b.dataset.mAlertAct,id=b.dataset.alertId,rec=alertRecords.find(r=>r.id===id);
    if(act==='edit'){if(rec)editAlertRule(rec);return;}
    b.disabled=true;try{await alertRequest(`/${id}`,act==='delete'?'DELETE':'PATCH',act==='delete'?undefined:{status:act==='pause'?'paused':'active'});await pollAlerts();}catch(err){b.disabled=false;toast(err.message);}
  });
  $('#mobile-menu-view')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-m-act]');if(!b)return;
    const act=b.dataset.mAct;
    if(act==='sync-now'){void personalSync?.sync?.().then(ok=>{renderMobileMenuView();toast(ok?'同步完成':'同步未完成');});}
    else if(act==='toggle-theme'){if(!themeController.toggle())toast('主题已切换，但设置保存失败');renderMobileMenuView();}
    else if(act==='refresh-market'){void refreshMarket(true);toast('正在刷新行情…');}
    else if(act==='open-symbols'){openSymbols();}
    else if(act==='manage-groups'){if(typeof openWatchGroupManager==='function')openWatchGroupManager();}
    else if(act==='open-compare'){openComparison();}
    else if(act==='settings-account'){openSettings('account');}
    else if(act==='settings-tv'){openTradingViewAccount();}
    else if(act==='settings-ai'){openSettings('ai');}
    else if(act==='settings-data'){openSettings('data');}
    else if(act==='drawing-settings'){openSettings('interaction');}
    else if(act==='settings-sync'){openSettings('sync');}
    else if(act==='logout'){$('#web-logout')?.click();}
  });
  if(globalThis.GuanlanMobile)window.addEventListener('guanlan-mobile-server-changed',()=>{invalidateMarketData();void refreshMarketCatalog().then(()=>{renderCharts();void refreshWatchlist();}).catch(e=>toast(e.message));});
  window.addEventListener('resize',syncMobileMode);
  window.addEventListener('orientationchange',()=>setTimeout(syncMobileMode,180));
  syncMobileMode();
}
if(isMobileViewport()){document.body.classList.add('tv-mobile');if(!document.body.dataset.mobileTab)document.body.dataset.mobileTab=mobileTab;}
