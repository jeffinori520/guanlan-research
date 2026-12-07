import {TIMEFRAMES} from './timeframes.js';
import {effectiveRefreshSeconds,proxyAccepted} from './refresh-policy.js';
import {assetFromId} from './market-symbols.js';
/** Market identities only. Prices and candles are supplied by the local market gateway. */
export const ASSETS = [
  {id:'spx',symbol:'SPX',name:'标普 500',market:'美股指数',exchange:'S&P DJI',color:'#7b9cff',decimals:2,currency:'USD'},
  {id:'gold',symbol:'XAUUSD',name:'现货黄金',market:'贵金属',exchange:'现货',color:'#d8b570',decimals:2,currency:'USD'},
  {id:'btc',symbol:'BTCUSDT',name:'比特币',market:'加密资产',exchange:'Binance',color:'#ecac67',decimals:2,currency:'USDT'},
  {id:'hsi',symbol:'HSI',name:'恒生指数',market:'港股指数',exchange:'HSI',color:'#65c8b2',decimals:2,currency:'HKD'},
  {id:'sh',symbol:'CSI300',name:'沪深 300',market:'A 股指数',exchange:'中证指数',color:'#d593ad',decimals:2,currency:'CNY'},
  {id:'oil',symbol:'WTI',name:'WTI 原油期货',market:'能源',exchange:'NYMEX',color:'#85b8cd',decimals:2,currency:'USD'},
  {id:'dxy',symbol:'DXY',name:'美元指数',market:'外汇指数',exchange:'ICE',color:'#aea1e7',decimals:2,currency:'指数点'},
  {id:'eth',symbol:'ETHUSDT',name:'以太坊',market:'加密资产',exchange:'Binance',color:'#94a9dd',decimals:2,currency:'USDT'},
];
export const MARKET_SOURCES=[{id:'auto',name:'自动来源'},{id:'tradingview',name:'TradingView'},{id:'binance',name:'Binance'},{id:'yahoo',name:'Yahoo'},{id:'eastmoney',name:'Eastmoney'}];
const BUILTIN_IDS=new Set(ASSETS.map(a=>a.id)),CATALOG_STORAGE='research.terminal.catalog.v1';
function saveCatalog(){try{(typeof document!=='undefined'?globalThis.localStorage:null)?.setItem(CATALOG_STORAGE,JSON.stringify({assets:ASSETS.filter(a=>!BUILTIN_IDS.has(a.id)).map(({price,change,quoteTime,...a})=>a),sources:MARKET_SOURCES}));}catch{}}
export function applyMarketCatalog(catalog){
  if(!catalog||!Array.isArray(catalog.assets)||!Array.isArray(catalog.sources))throw new Error('数据源目录响应无效');
  const incoming=new Set();
  for(const a of catalog.assets){
    if(!a||!/^[-a-zA-Z0-9_]{1,128}$/.test(a.id)||typeof a.symbol!=='string'||typeof a.name!=='string')continue;
    incoming.add(a.id);const old=ASSETS.find(item=>item.id===a.id);
    if(BUILTIN_IDS.has(a.id)){old.sources=a.sources;continue;}
    const clean={id:a.id,symbol:a.symbol.slice(0,100),name:a.name.slice(0,100),market:String(a.market||'自定义市场').slice(0,100),exchange:String(a.exchange||'第三方').slice(0,100),color:/^#[0-9a-f]{6}$/i.test(a.color)?a.color:'#80a4e8',decimals:Number.isInteger(a.decimals)&&a.decimals>=0&&a.decimals<=12?a.decimals:2,currency:String(a.currency||'').slice(0,20),sources:a.sources,type:a.type,baseAsset:a.baseAsset,unavailable:false};
    if(old)Object.assign(old,clean);else ASSETS.push(clean);
  }
  for(const a of ASSETS)if(!BUILTIN_IDS.has(a.id)&&!assetFromId(a.id)&&!incoming.has(a.id))a.unavailable=true;
  for(const a of ASSETS){const identity=assetFromId(a.id);if(identity?.sources[0].custom){const s=catalog.sources.find(s=>s.id===identity.sources[0].id);a.unavailable=!(s?.searchable);if(s)a.sources=[{...identity.sources[0],name:s.name,timeframes:s.timeframes}];}}
  const sources=catalog.sources.filter(s=>s&&/^[-a-zA-Z0-9_]{1,128}$/.test(s.id)&&typeof s.name==='string').map(s=>({id:s.id,name:s.name.slice(0,100),custom:s.custom===true,searchable:s.searchable===true,timeframes:Array.isArray(s.timeframes)?s.timeframes.filter(t=>TIMEFRAMES.includes(t)):undefined}));
  MARKET_SOURCES.splice(0,MARKET_SOURCES.length,...sources);
  saveCatalog();
  return catalog;
}
// Only identities/configuration are restored; quotes and candles always come from the gateway.
try{const stored=JSON.parse((typeof document!=='undefined'?globalThis.localStorage:null)?.getItem(CATALOG_STORAGE));if(stored)applyMarketCatalog(stored);}catch{}
export async function refreshMarketCatalog(){const r=await fetch('/api/market/catalog',{signal:AbortSignal.timeout(10000)}),catalog=await r.json();if(!r.ok||!catalog.ok)throw new Error(catalog.error?.message||'无法加载行情目录');return applyMarketCatalog(catalog);}
let preferredSource='auto',cacheGeneration=0;
const snapshots=new Map(), pending=new Map(), settledRequests=new Map(), quoteRequests=new Map();
let requestSequence=0;
let durableMarketStore=null;
export async function restoreMarketCache(store){
  durableMarketStore=store;
  for(const entry of await store.all('market')){if(entry?.key&&entry.snapshot?.bars?.length)snapshots.set(entry.key,{...entry.snapshot,stale:true,error:'本机历史缓存，等待联网刷新'});}
}
export function invalidateMarketData(){cacheGeneration++;snapshots.clear();pending.clear();settledRequests.clear();quoteRequests.clear();for(const a of ASSETS){delete a.price;delete a.change;delete a.quoteChange;delete a.quoteTime;delete a.quoteProvider;delete a.extendedQuote;}}
export const setPreferredSource=value=>{preferredSource=String(value||'auto');};
export const marketKey=(asset,timeframe,source=preferredSource)=>`${source}:${asset}:${timeframe}`;
export const getSnapshot=(asset,timeframe,source=preferredSource)=>snapshots.get(marketKey(asset,timeframe,source));
export const getBars=(asset,timeframe='1h',source=preferredSource)=>getSnapshot(asset,timeframe,source)?.bars||[];
export function normalizeBars(values){
  return [...new Map((Array.isArray(values)?values:[]).filter(b=>b&&['time','open','high','low','close'].every(k=>Number.isFinite(b[k]))&&b.time>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,{time:b.time,open:b.open,high:b.high,low:b.low,close:b.close,...(Number.isFinite(b.volume)&&b.volume>=0?{volume:b.volume}:{})}])).values()].sort((a,b)=>a.time-b.time);
}
function sameSeries(first,second){
  // An unknown source is not evidence that two histories describe one instrument.
  return typeof first?.id==='string'&&first.id.length>0&&typeof first.symbol==='string'&&first.symbol.length>0&&
    first.id===second?.id&&first.symbol===second.symbol&&first.volumeKind===second.volumeKind&&first.volumeUnit===second.volumeUnit&&first.customRevision===second.customRevision;
}
export async function fetchBars(asset,timeframe='1h',{source=preferredSource,limit=1000,force=false,from,to}={}){
  const key=marketKey(asset,timeframe,source), previous=snapshots.get(key);
  const historical=from!=null||to!=null;
  if(!force&&!historical&&previous&&!previous.error&&(previous.bars?.length>=Math.min(limit,previous.limits?.maxBars||limit)||previous.coverage?.requested>=limit)&&Date.now()-previous.receivedAt<effectiveRefreshSeconds(previous.source?.id,previous.limits?.refreshSeconds)*1000)return previous;
  const requestKey=JSON.stringify([key,limit,from??null,to??null]);
  if(pending.has(requestKey))return pending.get(requestKey);
  const sequence=++requestSequence,generation=cacheGeneration;
  // Start after pending.set, including synchronous failures such as file://.
  const request=Promise.resolve().then(async()=>{
    try{
      if(globalThis.location?.protocol==='file:')throw new Error('真实行情需要本机服务。运行 npm start 后打开 http://127.0.0.1:4173/');
      const params=new URLSearchParams({asset,timeframe,source,limit:String(limit)});if(source!=='auto'&&proxyAccepted(asset,source))params.set('allowProxy','true');if(from!=null)params.set('from',String(from));if(to!=null)params.set('to',String(to));if(force)params.set('force','1');
      const response=await fetch(`/api/market/bars?${params}`,{signal:AbortSignal.timeout(60000)});
      const result=await response.json();
      if(generation!==cacheGeneration)throw new Error('行情配置已改变，请重新请求');
      if(!response.ok||!result.ok)throw Object.assign(new Error(result.error?.message||`行情请求失败 (${response.status})`),{code:result.error?.code});
      let bars=normalizeBars(result.bars);if(!bars.length)throw new Error('数据源未返回有效 K 线');
      const snapshot={...result,bars,assetId:asset,timeframe,receivedAt:Date.now(),error:null,stale:false};
      // A history/analysis response is a separate window. It must never replace
      // the latest chart snapshot or advertise its quote as the current price.
      if(historical)return snapshot;
      if(sequence<(settledRequests.get(key)||0))return snapshots.get(key);
      const current=snapshots.get(key);
      if(current?.bars?.length>bars.length&&sameSeries(current.source,result.source)){
        bars=normalizeBars([...current.bars,...bars]).slice(-current.bars.length);
        snapshot.bars=bars;
        if(result.coverage)snapshot.coverage={...result.coverage,from:bars[0].time,to:bars.at(-1).time,count:bars.length};
      }
      settledRequests.set(key,sequence);
      snapshots.set(key,snapshot);
      if(durableMarketStore)void durableMarketStore.write([{store:'market',key,value:{key,snapshot}}]).catch(()=>{});
      const item=ASSETS.find(a=>a.id===asset),quote=result.quote;
      if(item&&quote&&Number.isFinite(quote.price)&&Number.isFinite(quote.time)&&quote.time>0&&sequence>=(quoteRequests.get(asset)||0)&&(!Number.isFinite(item.quoteTime)||quote.time>=item.quoteTime)){
        quoteRequests.set(asset,sequence);
        Object.assign(item,{price:quote.price,change:quote.changePercent,quoteChange:quote.change,quoteTime:quote.time,extendedQuote:quote.extended??null,marketCap:quote.marketCap??item.marketCap??null,quoteProvider:quote.provider||result.source?.id,quoteSource:result.source?.name,quoteDelay:result.delay?.label});
      }
      return snapshot;
    }catch(error){
      if(generation===cacheGeneration&&!historical&&sequence>=(settledRequests.get(key)||0)){
        const current=snapshots.get(key);
        settledRequests.set(key,sequence);
        snapshots.set(key,{...current,assetId:asset,timeframe,bars:current?.bars||[],error:error?.message||String(error),stale:Boolean(current?.bars?.length)});
      }
      throw error;
    }
  }).finally(()=>{if(pending.get(requestKey)===request)pending.delete(requestKey);});
  pending.set(requestKey,request);return request;
}
export function formatPrice(asset,value){const selected=typeof asset==='string'?ASSETS.find(a=>a.id===asset):asset;if(value==null||value===''||!Number.isFinite(Number(value)))return '—';const n=Number(value),abs=Math.abs(n);if(abs>=1e12)return `${(n/1e12).toFixed(2)}T`;if(abs>=1e9)return `${(n/1e9).toFixed(2)}B`;if(abs>=1e6)return `${(n/1e6).toFixed(2)}M`;const baseDec=selected?.decimals??2;const dec=abs>0&&abs<0.01?Math.max(baseDec,6):abs>0&&abs<1?Math.max(baseDec,4):baseDec;return new Intl.NumberFormat('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec}).format(n);}
export function formatTime(time){return Number.isFinite(time)?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(time*1000)):'—';}

export function ensureAsset(id){const existing=ASSETS.find(a=>a.id===id);if(existing)return existing;const item=assetFromId(id);if(item){ASSETS.push(item);return item;}return null;}
export function rememberSearchAsset(value){
  const identity=assetFromId(value?.id);if(!identity)throw Error('搜索结果的行情身份无效');
  const item=ensureAsset(identity.id);
  // Provider and symbol come from the portable identity, never from search HTML.
  Object.assign(item,identity,...['name','market','exchange','currency'].map(key=>({[key]:typeof value[key]==='string'?value[key].slice(0,160):identity[key]})),{unavailable:false});
  if(identity.sources[0].custom){const source=MARKET_SOURCES.find(s=>s.id===identity.sources[0].id);item.sources[0].name=source?.name||identity.sources[0].id;item.sources[0].timeframes=source?.timeframes;item.decimals=Number.isInteger(value.decimals)&&value.decimals>=0&&value.decimals<=10?value.decimals:2;}
  item.type=typeof value.type==='string'?value.type.slice(0,20):undefined;item.baseAsset=typeof value.baseAsset==='string'?value.baseAsset.slice(0,80):undefined;
  saveCatalog();return item;
}
export async function loadOlderBars(asset,timeframe,{source='auto',limit=500}={}){
 const key=marketKey(asset,timeframe,source),before=snapshots.get(key),generation=cacheGeneration;
 if(!before?.bars?.length)throw Error('请先加载当前行情');
 const older=await fetchBars(asset,timeframe,{source:before.source.id,limit,to:before.bars[0].time});
 if(generation!==cacheGeneration)throw Error('行情配置已改变');
 const current=snapshots.get(key);
 if(!sameSeries(current?.source,older.source))throw Error('历史数据来源或口径已改变，未拼接');
 const earlier=older.bars.filter(b=>b.time<current.bars[0].time);
 if(!earlier.length)throw Error('此来源没有返回更早数据，可能已达历史权限上限');
 const bars=normalizeBars([...earlier,...current.bars]);
 if(bars.length>50000)throw Error('当前图表已达 50000 根上限，请切换更长周期');
 const snapshot={...current,bars,coverage:{...current.coverage,from:bars[0].time,count:bars.length},historyAdded:earlier.length};snapshots.set(key,snapshot);
 if(durableMarketStore)await durableMarketStore.write([{store:'market',key,value:{key,snapshot}}]);
 return snapshot;
}

export function removeSavedAsset(id){
  if(!id||BUILTIN_IDS.has(id))return false;
  const idx=ASSETS.findIndex(a=>a.id===id);
  if(idx<0)return false;
  ASSETS.splice(idx,1);
  saveCatalog();
  return true;
}
export function getSavedAssets(){
  return ASSETS.filter(a=>!BUILTIN_IDS.has(a.id)&&!a.unavailable).map(({price,change,quoteChange,quoteTime,extendedQuote,quoteProvider,quoteSource,quoteDelay,...a})=>structuredClone(a));
}
export function applySyncedSavedAssets(list){
  if(!Array.isArray(list))return false;
  let changed=false;
  const incomingIds=new Set();
  for(const raw of list){
    if(!raw||typeof raw.id!=='string'||BUILTIN_IDS.has(raw.id)||!/^[-a-zA-Z0-9_]{1,128}$/.test(raw.id))continue;
    incomingIds.add(raw.id);
    const clean={id:raw.id,symbol:String(raw.symbol||'').slice(0,100),name:String(raw.name||'').slice(0,100),market:String(raw.market||'自定义').slice(0,100),exchange:String(raw.exchange||'').slice(0,100),color:/^#[0-9a-f]{6}$/i.test(raw.color)?raw.color:'#80a4e8',decimals:Number.isInteger(raw.decimals)&&raw.decimals>=0&&raw.decimals<=12?raw.decimals:2,currency:String(raw.currency||'').slice(0,20),sources:Array.isArray(raw.sources)?raw.sources:[],unavailable:false};
    const old=ASSETS.find(x=>x.id===clean.id);
    if(!old){ASSETS.push(clean);changed=true;}
    else{
      const prev=JSON.stringify({id:old.id,symbol:old.symbol,name:old.name,market:old.market,exchange:old.exchange,color:old.color,decimals:old.decimals,currency:old.currency,sources:old.sources});
      const next=JSON.stringify({id:clean.id,symbol:clean.symbol,name:clean.name,market:clean.market,exchange:clean.exchange,color:clean.color,decimals:clean.decimals,currency:clean.currency,sources:clean.sources});
      if(prev!==next){Object.assign(old,clean);changed=true;}
      else if(old.unavailable){old.unavailable=false;changed=true;}
    }
  }
  if(changed)saveCatalog();
  return changed;
}

export function applyLiveQuote(assetId,quote,sourceLabel=''){
 const unchanged={changed:false,barChanged:false,dir:0},provider=quote?.provider||sourceLabel.toLowerCase();
 if(!quote||!Number.isFinite(quote.price)||!Number.isFinite(quote.time)||quote.time<=0)return unchanged;
 const item=ASSETS.find(a=>a.id===assetId),mapping=item?.sources?.find(s=>s.id===provider&&!s.proxy);
 if(!mapping||quote.symbol&&quote.symbol!==mapping.symbol)return unchanged;
 const prevPrice=item.price;
 // Quote streams have no interval OHLC/volume. Never turn a ticker into a candle in stored bars,
 // but signal barChanged when the display tail bar needs to advance to this quote.
 let displayBarOutOfSync=false;
 for(const snap of snapshots.values())if(snap.assetId===assetId&&snap.source?.id===provider&&snap.source.symbol===mapping.symbol&&quote.time>=(snap.quote?.time||0)){
   const prevQuotePrice=snap.quote?.price,prevQuoteTime=snap.quote?.time;
   snap.quote={...quote,timeMeaning:'quote'};snap.asOf=quote.time;if(quote.delay)snap.delay=quote.delay;
   const tailClose=snap.bars?.at(-1)?.close;
   if(prevQuotePrice!==quote.price||prevQuoteTime!==quote.time||(Number.isFinite(tailClose)&&tailClose!==quote.price))displayBarOutOfSync=true;
 }
 if(quote.time<(item.quoteTime||0))return {...unchanged,barChanged:displayBarOutOfSync};
 const nextExt=quote.extended===undefined?(item.extendedQuote??null):quote.extended,extChanged=JSON.stringify(item.extendedQuote??null)!==JSON.stringify(nextExt);
 Object.assign(item,{price:quote.price,change:quote.changePercent,quoteChange:quote.change,quoteTime:quote.time,extendedQuote:nextExt,marketCap:quote.marketCap??item.marketCap??null,quoteProvider:provider,quoteSource:sourceLabel,quoteDelay:quote.delay?.label||`${sourceLabel} 报价推送 · 延迟未确认`});
 return {changed:prevPrice!==quote.price||extChanged,barChanged:displayBarOutOfSync,dir:Number.isFinite(prevPrice)?Math.sign(quote.price-prevPrice):0};
}
