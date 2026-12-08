const CACHE="guanlan-app-61903bc04d9bbf73",FILES=["./ai-client.js","./ai-research.js","./ai-settings.js","./app.js","./apple-touch-icon.png","./bar-replay.js","./community-indicators.js","./data-source-settings.js","./data.js","./index.html","./interaction-settings.js","./layout.css","./layout.js","./live-candle.js","./local-store.js","./manifest.webmanifest","./market-symbols.js","./news-annotations.js","./personal-sync.js","./pine-ta.js","./range-research.js","./refresh-policy.js","./research.js","./settings.css","./structure-cvd-indicators.js","./style.css","./symbol-matching.js","./symbol-search.js","./sync-protocol.js","./sync-settings.js","./theme.js","./timeframe-picker.js","./timeframes.js","./tool-catalog.js","./tv-account.js","./tv-chart-reset.js","./tv-verification.js","./vela-adapter.js","./vela-alert-tool.js","./vela-analysis-tools.js","./vela-community-indicators.js","./vela-content-tools.css","./vela-content-tools.js","./vela-extra-tools.js","./vela-host.css","./vela-range-ai.js","./vendor/vela-zh-cn.js","./vendor/vela.global.min.js","./watch-detail.js","./watch-sort.js","./web-session.js"];
const critical=FILES.filter(f=>/\.(?:js|css|html)$/.test(f));
// Cache API only accepts HTTP(S) keys, even for Electron's secure custom scheme.
// This URL is a storage key only; network requests still use guanlan://app.
const cacheKey=value=>{const url=new URL(typeof value==='string'?value:value.url,self.location.href);return url.protocol==='guanlan:'?'https://guanlan.invalid'+url.pathname+url.search:value;};
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE),failed=[];
 await Promise.all(FILES.map(async file=>{try{const response=await fetch(new Request(file,{cache:'reload',redirect:'error'}));if(!response.ok)throw Error('HTTP '+response.status);if(file.endsWith('.js')&&!response.headers.get('content-type')?.includes('javascript'))throw Error('Invalid content');await cache.put(cacheKey(file),response);}catch{failed.push(file);}}));
 if(failed.some(f=>critical.includes(f))){await caches.delete(CACHE);throw Error('Incomplete application cache');}
 // Never replace a running editor underneath unsaved work. UI offers activation.
})()));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('guanlan-app-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.includes('/api/')||url.pathname==='/login'||url.pathname.startsWith('/web-login.'))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE),navigate=event.request.mode==='navigate',saved=await cache.match(cacheKey(navigate?'./index.html':event.request));
 if(navigate){try{const response=await fetch(event.request);if(response.redirected||response.status===401||response.status===403)return response;return saved||response;}catch{if(saved)return saved;throw Error('Offline page unavailable');}}
 return saved||fetch(event.request);
 })());});
