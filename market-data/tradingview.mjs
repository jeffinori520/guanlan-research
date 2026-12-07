import {SOURCE_TIMEFRAMES,TV_INTERVALS,TIMEFRAME_SECONDS,unsupportedTimeframeMessage} from '../prototype/timeframes.js';
import WebSocket from 'ws';
import {createProxyAgent} from './proxy.mjs';
import { randomBytes } from 'node:crypto';
import { MarketError, finite, quoteFromBars, validateBars } from './common.mjs';
let sessionProvider = async () => null;
export async function getMarketSession(){const session=await sessionProvider();if(session?.signal?.aborted||session?.authToken&&(!Number.isFinite(session.profileVerifiedAt)||session.profileVerifiedAt<=0||session.authToken.startsWith('unauthorized')||Number.isFinite(session.expiresAt)&&session.expiresAt<=Date.now()))throw new MarketError('TV_SESSION_EXPIRED','TradingView 会话未核验或已失效，请重新登录',401);return session;}
export function setTradingViewSessionProvider(provider) { sessionProvider=typeof provider==='function'?provider:async()=>null; }
export function encodeTVMessage(method, params) {const text=JSON.stringify({m:method,p:params});return `~m~${text.length}~m~${text}`;}
export function decodeTVFrames(text) {
  const payloads=[];let remaining=text;
  while(remaining.startsWith('~m~')){const end=remaining.indexOf('~m~',3);if(end<0)break;const raw=remaining.slice(3,end);if(!/^\d+$/.test(raw))throw new MarketError('TV_PROTOCOL','TradingView 数据帧无效');const length=Number(raw);if(length>4_000_000)throw new MarketError('TV_PROTOCOL','TradingView 数据帧过大');if(remaining.length<end+3+length)break;payloads.push(remaining.slice(end+3,end+3+length));remaining=remaining.slice(end+3+length);}
  return {payloads,remaining};
}
export function tvDelay(status) {
  if(status==='streaming')return {status:'realtime',seconds:0,label:'TradingView 源声明实时 · 轮询'};
  const m=/^delayed_streaming_(\d+)$/.exec(status||'');
  if(m)return {status:'delayed',seconds:Number(m[1]),label:`TradingView 源声明延迟 ${Number(m[1])/60} 分钟`};
  return {status:'unknown',seconds:null,label:'TradingView 延迟状态未知'};
}
export function tradingViewFailure(message) {
  const detail=(Array.isArray(message.p)?message.p.flat(Infinity):[]).filter(value=>typeof value==='string').join(' ').toLowerCase();
  if(['auth_error','authentication_error'].includes(message.m)||['critical_error','protocol_error'].includes(message.m)&&/auth[_ -]?token|unauthori[sz]ed|not authori[sz]ed|authentication|session.*expired/.test(detail))return new MarketError('TV_AUTH_REJECTED','TradingView 拒绝账户行情令牌，请重新登录',401);
  if(/not entitled|permission denied|access denied|not permitted|subscription required/.test(detail))return new MarketError('TV_PERMISSION_DENIED','此账户没有该标的或周期的数据权限；登录状态不代表交易所订阅',403);
  if(/invalid symbol|unknown symbol|not found|resolve error/.test(detail))return new MarketError('TV_SYMBOL_NOT_FOUND','TradingView 无法识别此精确标的',404);
  if(/unsupported resolution|invalid resolution|custom_resolution|unsupported_resolution|invalid_resolution/.test(detail))return new MarketError('TV_UNSUPPORTED_TIMEFRAME','TradingView：没有对应划分的数据',400);
  return new MarketError('TV_UNAVAILABLE','TradingView 未提供此标的或周期的数据；未自动改用匿名会话');
}
export function parseTVExtended(v,lpTime){
  const sess=typeof v?.current_session==='string'?v.current_session:'';
  if(sess==='market')return null;
  const candidate=(price,time,change,changePercent,session,venue='')=>{
    const p=finite(price),t=finite(time);
    return p!==null&&t!==null&&t>0&&(!Number.isFinite(lpTime)||t>=lpTime)?{price:p,time:t,change:finite(change),changePercent:finite(changePercent),session,venue}:null;
  };
  const night=candidate(v?.ntc,v?.ntc_time,v?.nch,v?.nchp,'night',typeof v?.exchange_traded_night_name==='string'?v.exchange_traded_night_name.trim():'');
  const extended=candidate(v?.rtc,v?.rtc_time,v?.rch,v?.rchp,['pre_market','post_market'].includes(sess)?sess:'extended');
  if(sess==='night')return night;
  if(['pre_market','post_market'].includes(sess))return extended;
  if(sess==='out_of_session'||!sess)return [night,extended].filter(Boolean).sort((a,b)=>b.time-a.time)[0]||null;
  return null;
}
/** A successful account result means a validated profile token was sent and this
 * exact series completed. It does not assert any other exchange entitlement. */
export async function fetchTradingView({ mapping, timeframe, limit, from, to, session: suppliedSession, signal, socketFactory=(url,options)=>new WebSocket(url,options), timeoutMs=18000, settleMs=250 }) {
  if(!SOURCE_TIMEFRAMES.tradingview.includes(timeframe))throw new MarketError('SOURCE_TIMEFRAME',unsupportedTimeframeMessage('tradingview',timeframe),400);
  const session=suppliedSession===undefined?await sessionProvider():suppliedSession;
  if(session?.authToken&&(!Number.isFinite(session.profileVerifiedAt)||session.profileVerifiedAt<=0||session.authToken.startsWith('unauthorized')))throw new MarketError('TV_SESSION_UNVERIFIED','账户令牌没有已核验的身份来源；未将其标为账户行情',401);
  if(session?.authToken&&Number.isFinite(session.expiresAt)&&session.expiresAt<=Date.now()){
    const error=new MarketError('TV_SESSION_EXPIRED','TradingView 账户会话已过期，请重新登录',401);session.reportMarketResult?.({ok:false,code:error.code,symbol:mapping.symbol,timeframe,checkedAt:Date.now()});throw error;
  }
  const authenticated=typeof session?.authToken==='string'&&session.authToken.length>0, host=authenticated&&session.isPro?'prodata.tradingview.com':'data.tradingview.com';
  const signals=[signal,session?.signal].filter(Boolean), requestSignal=signals.length?AbortSignal.any(signals):null;
  if(requestSignal?.aborted)throw new MarketError('TV_CANCELLED','TradingView 行情请求已取消',409);
  return new Promise((resolve,reject)=>{
    let socket,buffer='',finished=false,completed=false,status='',symbolMeta=null,quoteValues={},settleTimer, completions=0, pages=0, previousEarliest=Infinity;
    const collected=new Map(),suffix=randomBytes(7).toString('hex'),chart=`cs_${suffix}`,quote=`qs_${suffix}`;
    const timer=setTimeout(()=>fail(new MarketError('TV_TIMEOUT','TradingView 行情请求超时；无法据此判断订阅是否有效')),timeoutMs);
    const notify=result=>{if(authenticated&&!session.signal?.aborted)try{session.reportMarketResult?.({...result,symbol:mapping.symbol,timeframe,host,access:'account',checkedAt:Date.now()});}catch{}};
    const clean=()=>{clearTimeout(timer);clearTimeout(settleTimer);requestSignal?.removeEventListener('abort',abort);if(socket){socket.removeAllListeners();socket.on('error',()=>{});socket.terminate();}};
    const fail=error=>{if(finished)return;finished=true;clean();if(error.code!=='TV_CANCELLED')notify({ok:false,code:error.code,message:error.message});reject(error);};
    const abort=()=>fail(new MarketError('TV_CANCELLED','账户已退出或请求已取消；旧会话行情已停止',409));
    const finish=()=>{
      if(finished||!completed)return;
      if(requestSignal?.aborted){abort();return;}
      if(authenticated&&Number.isFinite(session.expiresAt)&&session.expiresAt<=Date.now()){fail(new MarketError('TV_SESSION_EXPIRED','TradingView 账户会话已过期，请重新登录',401));return;}
      const bars=validateBars([...collected.values()]).bars.filter(b=>(from===undefined||b.time>=from)&&(to===undefined||b.time<to)).slice(-limit);
      if(!bars.length){fail(new MarketError('TV_NO_DATA','TradingView 没有提供该标的或周期数据，可能需要交易所订阅'));return;}
      finished=true;clean();
      const price=finite(quoteValues.lp), time=finite(quoteValues.lp_time), ext=parseTVExtended(quoteValues, time), qTime=time, marketCap=finite(quoteValues.market_cap_basic);
      const q=price!==null&&qTime!==null?{price,change:finite(quoteValues.ch),changePercent:finite(quoteValues.chp),time:qTime,timeMeaning:'quote',basis:'TradingView 源提供的最新报价及涨跌',extended:ext,marketCap}:{...quoteFromBars(bars),extended:ext,marketCap};
      const warnings=['TradingView 公开图表协议不是官方稳定行情 API，接口和访问权限可能变化。'];
      if(!authenticated)warnings.push('当前使用公开匿名数据；未读取原 OpenChart 账户或凭据。');
      else warnings.push('此返回只证明本次标的/周期通过账户通道取得数据；TradingView 方案不等于每个交易所的实时行情订阅。');
      if(!time)warnings.push('未获得逐笔报价时间；报价采用最后一根真实 K 线，时间为柱开盘。');
      if(mapping.symbol.startsWith('OANDA:'))warnings.push('OANDA 黄金报价并非集中交易所成交；volume 若有值为该源提供的 tick/活动量，不能当全市场成交量。');
      const volumeKind=symbolMeta?.volume_type==='tick'?'tick':['base','quote'].includes(symbolMeta?.volume_type)?'real':bars.every(b=>b.volume===null||b.volume===0)?'none':mapping.symbol.startsWith('NYMEX:')?'real':null;
      const delay=tvDelay(status),evidence={state:authenticated?'verified':'anonymous',host,access:authenticated?'account':'public',symbol:mapping.symbol,timeframe,checkedAt:Date.now(),profileVerifiedAt:authenticated?session.profileVerifiedAt||null:null,confirmation:'series_completed',upstreamStatus:status||'unknown',delay};
      notify({ok:true,...evidence});
      resolve({rangeRequestSupported:true,bars,quote:q,delay,limits:{maxBars:1000,history:'单次请求最多 1000 根；实际历史深度与周期受 TradingView 及账户权限限制',refreshSeconds:10},warnings,url:`https://www.tradingview.com/symbols/${mapping.symbol.replace(':','-')}/`,instrument:symbolMeta?.description||mapping.instrument,access:authenticated?'account':'public',metadata:{timezone:symbolMeta?.timezone||null,session:symbolMeta?.session_display||symbolMeta?.session||null,sessionFormat:'tradingview',sessionDays:null,volumeKind,volumeType:symbolMeta?.volume_type||null,holidays:symbolMeta?.session_holidays||null,accountEvidence:evidence}});
    };
    const send=(m,p)=>socket.send(encodeTVMessage(m,p));
    requestSignal?.addEventListener('abort',abort,{once:true});
    if(requestSignal?.aborted){abort();return;}
    try {socket=socketFactory(`wss://${host}/socket.io/websocket?from=chart%2F&type=chart`,{agent:createProxyAgent(`wss://${host}`),handshakeTimeout:10000,maxPayload:4_000_000,headers:{Origin:`https://${host}`,'User-Agent':'Mozilla/5.0'}});}catch{fail(new MarketError('TV_CONNECTION','TradingView 无法建立连接'));return;}
    socket.on('open',()=>{
      if(finished||requestSignal?.aborted){abort();return;}
      send('set_auth_token',[authenticated?session.authToken:'unauthorized_user_token']);send('set_locale',['en','US']);
      send('quote_create_session',[quote]);send('quote_set_fields',[quote,'market_cap_basic','lp','lp_time','ch','chp','rtc','rtc_time','rch','rchp','ntc','ntc_time','nch','nchp','current_session','exchange_traded_night_name','short_name','type','exchange','currency_code']);send('quote_add_symbols',[quote,mapping.symbol]);
      send('chart_create_session',[chart,'']);send('resolve_symbol',[chart,'sds_sym_1','='+JSON.stringify({symbol:mapping.symbol,adjustment:'none',backadjustment:'default'})]);
      send('create_series',[chart,'sds_1','s1','sds_sym_1',TV_INTERVALS[timeframe],limit,'']);
      if(from!==undefined||to!==undefined){const end=to??Math.floor(Date.now()/1000),begin=from??Math.max(0,end-limit*TIMEFRAME_SECONDS[timeframe]*5);send('modify_series',[chart,'sds_1','s1','sds_sym_1',TV_INTERVALS[timeframe],`r,${Math.floor(begin)}:${Math.ceil(end)-1}`]);}
    });
    socket.on('message',raw=>{
      try{
        buffer+=raw.toString();if(buffer.length>4_000_000)throw new MarketError('TV_PROTOCOL','TradingView 数据缓冲区过大');
        const decoded=decodeTVFrames(buffer);buffer=decoded.remaining;
        for(const payload of decoded.payloads){
          if(payload.startsWith('~h~')){socket.send(`~m~${payload.length}~m~${payload}`);continue;}
          const message=JSON.parse(payload),p=message.p;
          if(['critical_error','protocol_error','series_error','symbol_error','auth_error','authentication_error'].includes(message.m)){
            // Quote subscription errors do not invalidate a successful chart response.
            if(p?.[0]===quote&&['series_error','symbol_error'].includes(message.m))continue;
            fail(tradingViewFailure(message));return;
          }
          if(message.m==='qsd'&&p?.[0]===quote&&p[1]?.s==='ok')quoteValues={...quoteValues,...p[1].v};
          if(message.m==='symbol_resolved'&&p?.[0]===chart)symbolMeta=p[2];
          if(['timescale_update','du'].includes(message.m)&&p?.[0]===chart){for(const row of p[1]?.sds_1?.s||[]){const v=row.v;if(Array.isArray(v)&&v.length>=5)collected.set(v[0],{time:v[0],open:v[1],high:v[2],low:v[3],close:v[4],volume:v[5]??null});}}
          if(message.m==='series_completed'&&p?.[0]===chart&&p?.[1]==='sds_1'){completions++;if(from!==undefined||to!==undefined){if(completions<2)continue;const rows=[...collected.values()],earliest=Math.min(...rows.map(b=>b.time)),available=rows.filter(b=>(from===undefined||b.time>=from)&&(to===undefined||b.time<to));if(available.length<limit&&earliest<previousEarliest&&pages++<15&&(from===undefined||earliest>from)){previousEarliest=earliest;send('request_more_data',[chart,'sds_1',1000]);continue;}}completed=true;status=p[2];clearTimeout(settleTimer);settleTimer=setTimeout(finish,settleMs);}
        }
      }catch(error){fail(error instanceof MarketError?error:new MarketError('TV_PROTOCOL','TradingView 返回无法解析的行情数据'));}
    });
    socket.on('error',()=>fail(new MarketError('TV_CONNECTION','TradingView 行情连接失败')));
    socket.on('close',()=>{if(completed)finish();else fail(new MarketError('TV_CLOSED','TradingView 在行情返回前关闭连接'));});
  });
}
