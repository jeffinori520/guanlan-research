import WebSocket from 'ws';
import {randomBytes} from 'node:crypto';
import {finite,nowSeconds} from './common.mjs';
import {encodeTVMessage,decodeTVFrames,getMarketSession,tvDelay,parseTVExtended} from './tradingview.mjs';
import {createProxyAgent} from './proxy.mjs';
export function createLiveQuoteHub() {
  const clients = new Set();
  const tvState = new Map(), tvRaw = new Map(), bnState = new Map();
  let tvGeneration=0;let tvSocket = null, tvQuoteSession = null, tvBuffer = "", tvRetry = 0, tvRetryTimer = null, tvIdleTimer = null, tvConnecting = false, closed = false;
  let bnSocket = null, bnReqId = 1, bnRetry = 0, bnRetryTimer = null, bnIdleTimer = null, bnConnecting = false;
  let onTickRecorded = null;
  const tvSubscribed = new Set(), bnSubscribed = new Set();
  const desiredTV = () => { const s = new Set(); for (const c of clients) for (const sym of c.tv) s.add(sym); return s; };
  const desiredBN = () => { const s = new Set(); for (const c of clients) for (const sym of c.bn) s.add(sym); return s; };
  const writeSSE = (client, event, data) => {
    if (client.res.writableEnded || client.res.destroyed) return;
    if(client.res.writableLength>1000000){client.res.destroy();return;}
    try { client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {}
  };
  const broadcast = (provider, symbol, quote) => {
    try { onTickRecorded?.(quote); } catch {}
    for (const c of clients) {
      const hit = provider === "binance" ? c.bn.has(symbol) : c.tv.has(symbol);
      if (hit) writeSSE(c, "tick", quote);
    }
  };
  const scheduleIdleCheck = () => {
    if (!desiredTV().size && tvSocket && !tvIdleTimer) {
      tvIdleTimer = setTimeout(() => { tvIdleTimer = null; if (!desiredTV().size && tvSocket) { try { tvSocket.close(); } catch {} tvSocket = null; tvSubscribed.clear(); } }, 15e3);
    }
    if (!desiredBN().size && bnSocket && !bnIdleTimer) {
      bnIdleTimer = setTimeout(() => { bnIdleTimer = null; if (!desiredBN().size && bnSocket) { try { bnSocket.close(); } catch {} bnSocket = null; bnSubscribed.clear(); } }, 15e3);
    }
  };
  const syncTVSubs = () => {
    const want = desiredTV();
    if (want.size && tvIdleTimer) { clearTimeout(tvIdleTimer); tvIdleTimer = null; }
    if (!want.size) { scheduleIdleCheck(); return; }
    if (!tvSocket || tvSocket.readyState !== 1 || !tvQuoteSession) { void connectTV(); return; }
    const toDel = [...tvSubscribed].filter((s) => !want.has(s));
    const toAdd = [...want].filter((s) => !tvSubscribed.has(s));
    for (let i = 0; i < toDel.length; i += 40) {
      const chunk = toDel.slice(i, i + 40);
      try { tvSocket.send(encodeTVMessage("quote_remove_symbols", [tvQuoteSession, ...chunk])); } catch {}
      for (const s of chunk) tvSubscribed.delete(s);
    }
    for (let i = 0; i < toAdd.length; i += 40) {
      const chunk = toAdd.slice(i, i + 40);
      try { tvSocket.send(encodeTVMessage("quote_add_symbols", [tvQuoteSession, ...chunk])); } catch {}
      for (const s of chunk) tvSubscribed.add(s);
    }
  };
  const connectTV = async () => {
    if (closed || tvConnecting || (tvSocket && (tvSocket.readyState === 0 || tvSocket.readyState === 1))) return;
    if (!desiredTV().size) return;
    tvConnecting = true;const generation=tvGeneration;
    try {
      const session = await getMarketSession();
      if(closed||generation!==tvGeneration)return;
      const validAuth = typeof session?.authToken === "string" && session.authToken.length > 0 && !session.authToken.startsWith("unauthorized") && Number.isFinite(session.profileVerifiedAt) && session.profileVerifiedAt > 0 && (!Number.isFinite(session.expiresAt) || session.expiresAt > Date.now());
      const host = validAuth && session.isPro ? "prodata.tradingview.com" : "data.tradingview.com";
      const agent = createProxyAgent(`wss://${host}`);
      tvBuffer = "";
      const ws = new WebSocket(`wss://${host}/socket.io/websocket?from=chart%2F&type=chart`, { handshakeTimeout: 1e4, maxPayload: 4e6, ...(agent ? { agent } : {}), headers: { Origin: `https://${host}`, "User-Agent": "Mozilla/5.0" } });
      tvSocket = ws;
      const abort=()=>resetTV();session?.signal?.addEventListener('abort',abort,{once:true});
      const expiry=Number.isFinite(session?.expiresAt)?setTimeout(abort,Math.min(2147483647,Math.max(1,session.expiresAt-Date.now()))):null;
      ws.once('close',()=>{clearTimeout(expiry);session?.signal?.removeEventListener('abort',abort);});
      if(session?.signal?.aborted){abort();return;}
      ws.on("open", () => {
        if (tvSocket !== ws || closed) { try { ws.close(); } catch {} return; }
        tvRetry = 0;
        tvSubscribed.clear();
        tvQuoteSession = `qs_live_${randomBytes(6).toString("hex")}`;
        const send = (m, p) => ws.send(encodeTVMessage(m, p));
        send("set_auth_token", [validAuth ? session.authToken : "unauthorized_user_token"]);
        send("set_locale", ["en", "US"]);
        send("quote_create_session", [tvQuoteSession]);
        send("quote_set_fields", [tvQuoteSession, "market_cap_basic", "lp", "lp_time", "ch", "chp", "rtc", "rtc_time", "rch", "rchp", "ntc", "ntc_time", "nch", "nchp", "current_session", "exchange_traded_night_name", "volume", "high_price", "low_price", "open_price", "prev_close_price", "update_mode"]);
        syncTVSubs();
      });
      ws.on("message", (raw) => {
        if (tvSocket !== ws || closed || generation!==tvGeneration || session?.signal?.aborted) return;
        try {
          tvBuffer += raw.toString();
          if (tvBuffer.length > 4e6) { tvBuffer = ""; return; }
          const decoded = decodeTVFrames(tvBuffer);
          tvBuffer = decoded.remaining;
          for (const payload of decoded.payloads) {
            if (payload.startsWith("~h~")) { try { ws.send(`~m~${payload.length}~m~${payload}`); } catch {} continue; }
            let msg; try { msg = JSON.parse(payload); } catch { continue; }
            if(['auth_error','authentication_error','critical_error','protocol_error'].includes(msg.m)){ws.terminate();return;}
            const p = msg.p;
            if (msg.m === "qsd" && p?.[0] === tvQuoteSession && p[1]?.s === "ok" && p[1]?.n && p[1]?.v && typeof p[1].v === "object") {
              const sym = String(p[1].n).toUpperCase();
              const merged = { ...(tvRaw.get(sym) || {}), ...p[1].v };
              tvRaw.set(sym, merged);
              const price = finite(merged.lp);
              if (price !== null && (p[1].v.lp !== void 0 || p[1].v.ch !== void 0 || p[1].v.chp !== void 0 || p[1].v.lp_time !== void 0 || p[1].v.rtc !== void 0 || p[1].v.rch !== void 0 || p[1].v.rchp !== void 0 || p[1].v.rtc_time !== void 0 || p[1].v.ntc !== void 0 || p[1].v.nch !== void 0 || p[1].v.nchp !== void 0 || p[1].v.ntc_time !== void 0 || p[1].v.current_session !== void 0 || p[1].v.exchange_traded_night_name !== void 0)) {
                const lpTime = finite(merged.lp_time), ext = parseTVExtended(merged, lpTime);
                const quote = {
                  provider: "tradingview",
                  symbol: sym,
                  price,
                  change: finite(merged.ch),
                  changePercent: finite(merged.chp),
                  open: finite(merged.open_price),
                  high: finite(merged.high_price),
                  low: finite(merged.low_price),
                  prevClose: finite(merged.prev_close_price),
                  volume: finite(merged.volume),
                  time: lpTime,
                  extended: ext, marketCap: finite(merged.market_cap_basic),
                  receivedAt:nowSeconds(),delay:tvDelay(merged.update_mode),access:validAuth?"account":"public"
                };
                tvState.set(sym, quote);
                broadcast("tradingview", sym, quote);
              }
            }
          }
        } catch {}
      });
      const onDead = () => {
        if(tvSocket!==ws)return;tvSocket = null;
        tvSubscribed.clear();
        if (!closed && desiredTV().size && !tvRetryTimer) {
          const delay = [1e3, 2e3, 5e3, 1e4][Math.min(tvRetry++, 3)];
          tvRetryTimer = setTimeout(() => { tvRetryTimer = null; void connectTV(); }, delay);
        }
      };
      ws.on("error", () => {});
      ws.on("close", onDead);
    } catch {
      if (!closed && desiredTV().size && !tvRetryTimer) {
        const delay = [1e3, 2e3, 5e3, 1e4][Math.min(tvRetry++, 3)];
        tvRetryTimer = setTimeout(() => { tvRetryTimer = null; void connectTV(); }, delay);
      }
    } finally { tvConnecting = false; }
  };
  const syncBNSubs = () => {
    const want = desiredBN();
    if (want.size && bnIdleTimer) { clearTimeout(bnIdleTimer); bnIdleTimer = null; }
    if (!want.size) { scheduleIdleCheck(); return; }
    if (!bnSocket || bnSocket.readyState !== 1) { connectBN(); return; }
    const toDel = [...bnSubscribed].filter((s) => !want.has(s));
    const toAdd = [...want].filter((s) => !bnSubscribed.has(s));
    for (let i = 0; i < toDel.length; i += 40) {
      const chunk = toDel.slice(i, i + 40);
      try { bnSocket.send(JSON.stringify({ method: "UNSUBSCRIBE", params: chunk.map((s) => `${s.toLowerCase()}@ticker`), id: bnReqId++ })); } catch {}
      for (const s of chunk) bnSubscribed.delete(s);
    }
    for (let i = 0; i < toAdd.length; i += 40) {
      const chunk = toAdd.slice(i, i + 40);
      try { bnSocket.send(JSON.stringify({ method: "SUBSCRIBE", params: chunk.map((s) => `${s.toLowerCase()}@ticker`), id: bnReqId++ })); } catch {}
      for (const s of chunk) bnSubscribed.add(s);
    }
  };
  const connectBN = () => {
    if (closed || bnConnecting || (bnSocket && (bnSocket.readyState === 0 || bnSocket.readyState === 1))) return;
    if (!desiredBN().size) return;
    bnConnecting = true;
    try {
      const agent = createProxyAgent("wss://data-stream.binance.vision");
      const ws = new WebSocket("wss://data-stream.binance.vision/stream", { handshakeTimeout: 1e4, maxPayload: 2e6, ...(agent ? { agent } : {}), headers: { "User-Agent": "Mozilla/5.0" } });
      bnSocket = ws;
      ws.on("open", () => {
        if (bnSocket !== ws || closed) { try { ws.close(); } catch {} return; }
        bnRetry = 0;
        bnSubscribed.clear();
        syncBNSubs();
      });
      ws.on("message", (raw) => {
        if (bnSocket !== ws || closed) return;
        let msg; try { msg = JSON.parse(raw.toString()); } catch { return; }
        const d = msg?.data?.s ? msg.data : msg?.s ? msg : null;
        if (!d?.s) return;
        const sym = String(d.s).toUpperCase(), price = finite(d.c);
        if (price === null) return;
        const quote = {
          provider: "binance",
          symbol: sym,
          price,
          change: finite(d.p),
          changePercent: finite(d.P),
          open: finite(d.o),
          high: finite(d.h),
          low: finite(d.l),
          volume: finite(d.v),
          time: finite(d.E)===null?null:Math.floor(Number(d.E)/1000),delay:{status:"realtime",seconds:0,label:"Binance 官方现货报价推送"}
        };
        bnState.set(sym, quote);
        broadcast("binance", sym, quote);
      });
      const onDead = () => {
        if (bnSocket === ws) bnSocket = null;
        bnSubscribed.clear();
        if (!closed && desiredBN().size && !bnRetryTimer) {
          const delay = [1e3, 2e3, 5e3, 1e4][Math.min(bnRetry++, 3)];
          bnRetryTimer = setTimeout(() => { bnRetryTimer = null; connectBN(); }, delay);
        }
      };
      ws.on("error", () => {});
      ws.on("close", onDead);
    } catch {
      if (!closed && desiredBN().size && !bnRetryTimer) {
        const delay = [1e3, 2e3, 5e3, 1e4][Math.min(bnRetry++, 3)];
        bnRetryTimer = setTimeout(() => { bnRetryTimer = null; connectBN(); }, delay);
      }
    } finally { bnConnecting = false; }
  };
  function resetTV(){tvGeneration++;clearTimeout(tvRetryTimer);tvRetryTimer=null;const old=tvSocket;tvSocket=null;tvSubscribed.clear();tvRaw.clear();tvState.clear();old?.terminate();tvConnecting=false;if(!closed)setTimeout(()=>void connectTV(),1000).unref();}
  function handleStream(req, res, url) {
    if(clients.size>=12){res.writeHead(429);res.end('Too many quote streams');return;}
    const tvList = [...new Set(String(url.searchParams.get("tv") || "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9_]{1,24}:[A-Z0-9_.!\/-]{1,40}$/.test(s)))].slice(0, 80);
    const bnList = [...new Set(String(url.searchParams.get("bn") || "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9]{4,30}$/.test(s)))].slice(0, 80);
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering":"no", "X-Content-Type-Options": "nosniff" });
    res.write(": connected\n\n");
    const client = { res, tv: new Set(tvList), bn: new Set(bnList), pingTimer: null };
    clients.add(client);
    for (const s of client.tv) if (tvState.has(s)) writeSSE(client, "tick", tvState.get(s));
    for (const s of client.bn) if (bnState.has(s)) writeSSE(client, "tick", bnState.get(s));
    client.pingTimer = setInterval(() => { if (!res.writableEnded && !res.destroyed) try { res.write(": ping\n\n"); } catch {} }, 2e4);
    res.on("close", () => {
      clearInterval(client.pingTimer);
      clients.delete(client);
      const tv=desiredTV(),bn=desiredBN();for(const s of tvState.keys())if(!tv.has(s)){tvState.delete(s);tvRaw.delete(s);}for(const s of bnState.keys())if(!bn.has(s))bnState.delete(s);
      syncTVSubs();
      syncBNSubs();
    });
    syncTVSubs();
    syncBNSubs();
  }
  function close() {
    closed = true;
    clearTimeout(tvRetryTimer); clearTimeout(tvIdleTimer);
    clearTimeout(bnRetryTimer); clearTimeout(bnIdleTimer);
    for (const c of clients) { clearInterval(c.pingTimer); try { c.res.end(); } catch {} }
    clients.clear();
    try { tvSocket?.terminate(); } catch {}
    try { bnSocket?.terminate(); } catch {}
    tvSocket = null; bnSocket = null;
  }
  return { handleStream, close, resetTV, setTickRecorder(fn) { onTickRecorded = typeof fn === 'function' ? fn : null; } };
}
