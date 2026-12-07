import {TIMEFRAME_OPTIONS,timeframeLabel} from './timeframes.js';

const FAV_STORAGE_KEY='research.terminal.favTimeframes.v1';
const DEFAULT_FAVS=[];
const ALL_IDS=TIMEFRAME_OPTIONS.map(t=>t.id);
const SHORT_LABELS={'1m':'1分','3m':'3分','5m':'5分','15m':'15分','30m':'30分','1h':'1小时','4h':'4小时','1d':'天','3d':'3天','1w':'周','1mo':'月','3mo':'3月','6mo':'6月','1y':'12月'};
const FULL_LABELS={'1m':'1 分钟','3m':'3 分钟','5m':'5 分钟','15m':'15 分钟','30m':'30 分钟','1h':'1 小时','4h':'4 小时','1d':'1 天','3d':'3 天','1w':'1 周','1mo':'1 月','3mo':'3 月','6mo':'6 月','1y':'12 月'};
const GROUPS=[
  ['分',['1m','3m','5m','15m','30m']],
  ['小时',['1h','4h']],
  ['天',['1d','3d','1w','1mo','3mo','6mo','1y']],
].map(([g,ids])=>[g,ids.filter(id=>ALL_IDS.includes(id))]).filter(([,ids])=>ids.length);

function loadFavs(){
  try{
    const raw=JSON.parse(localStorage.getItem(FAV_STORAGE_KEY)||'null');
    if(Array.isArray(raw))return ALL_IDS.filter(id=>raw.includes(id));
  }catch{}
  return [...DEFAULT_FAVS];
}
function saveFavs(favs){try{localStorage.setItem(FAV_STORAGE_KEY,JSON.stringify(favs));}catch{}}

export function mountTimeframePicker(trigger,{onSelect}){
  const host=trigger.parentElement;
  host?.classList.add('tv-tf-host');
  trigger.classList.add('tv-tf-trigger');
  const favBar=document.createElement('div');
  favBar.className='tv-tf-favs';
  favBar.setAttribute('role','group');
  favBar.setAttribute('aria-label','常用周期');
  trigger.before(favBar);

  const menu=document.createElement('div');
  menu.id='timeframe-menu';menu.className='timeframe-menu tv-tf-menu';menu.hidden=true;
  menu.setAttribute('role','menu');menu.setAttribute('aria-label','图表周期');

  let current='1h',supportedList=[...ALL_IDS],favs=loadFavs();
  const optButtons=[];
  for(const [gName,ids] of GROUPS){
    const sec=document.createElement('div');sec.className='tv-tf-sec';
    const head=document.createElement('button');head.type='button';head.className='tv-tf-sec-head';
    head.setAttribute('aria-expanded','true');
    head.innerHTML=`<span>${gName}</span><span class="tv-tf-caret" aria-hidden="true">⌃</span>`;
    const list=document.createElement('div');list.className='tv-tf-sec-list';
    head.addEventListener('click',e=>{e.stopPropagation();const c=sec.classList.toggle('collapsed');head.setAttribute('aria-expanded',String(!c));});
    for(const id of ids){
      const row=document.createElement('div');row.className='tv-tf-row';
      const btn=document.createElement('button');btn.type='button';btn.className='tv-tf-opt';btn.dataset.timeframe=id;
      btn.setAttribute('role','menuitemradio');btn.tabIndex=-1;
      const lbl=document.createElement('span');lbl.textContent=FULL_LABELS[id]||timeframeLabel(id);
      const note=document.createElement('small');
      btn.append(lbl,note);
      const star=document.createElement('button');star.type='button';star.className='tv-tf-star';star.dataset.fav=id;
      star.setAttribute('aria-label',`收藏 ${FULL_LABELS[id]||id} 到顶部栏`);
      star.title='收藏到顶部周期栏';
      row.append(btn,star);
      list.append(row);
      optButtons.push(btn);
    }
    sec.append(head,list);
    menu.append(sec);
  }
  document.body.append(menu);

  const renderFavBar=()=>{
    if(!favs.length){host?.classList.remove('has-favs');favBar.hidden=true;favBar.innerHTML='';return;}
    host?.classList.add('has-favs');favBar.hidden=false;
    const shown=ALL_IDS.filter(id=>favs.includes(id)||id===current);
    favBar.innerHTML=shown.map(id=>{
      const available=supportedList.includes(id),selected=id===current;
      const cls=['tv-tf-btn',selected?'active':'',!available?'unavailable':''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-timeframe="${id}" aria-pressed="${selected}" title="${FULL_LABELS[id]||timeframeLabel(id)}${available?'':'（当前来源不支持）'}">${timeframeLabel(id)}</button>`;
    }).join('');
  };
  const renderStars=()=>{
    for(const star of menu.querySelectorAll('.tv-tf-star')){
      const on=favs.includes(star.dataset.fav);
      star.classList.toggle('starred',on);
      star.textContent=on?'★':'☆';
      star.title=on?'从顶部周期栏移除':'收藏到顶部周期栏';
    }
  };
  favBar.addEventListener('click',e=>{
    const b=e.target.closest('button[data-timeframe]');
    if(!b)return;
    void onSelect(b.dataset.timeframe);
  });
  const position=()=>{const r=trigger.getBoundingClientRect(),width=Math.min(220,innerWidth-16),x=host?.classList.contains('has-favs')?r.right-width:r.left;menu.style.width=`${width}px`;menu.style.left=`${Math.max(8,Math.min(x,innerWidth-width-8))}px`;menu.style.top=`${Math.min(r.bottom+5,innerHeight-90)}px`;menu.style.maxHeight=`${Math.max(120,innerHeight-r.bottom-16)}px`;};
  const close=(focus=false)=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();};
  const open=()=>{menu.hidden=false;position();trigger.setAttribute('aria-expanded','true');const b=optButtons.find(b=>b.dataset.timeframe===current)||optButtons[0];const section=b?.closest('.tv-tf-sec');section?.classList.remove('collapsed');section?.querySelector('.tv-tf-sec-head')?.setAttribute('aria-expanded','true');b?.focus({preventScroll:true});b?.scrollIntoView({block:'nearest'});};
  trigger.addEventListener('click',()=>menu.hidden?open():close());
  trigger.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open();}});
  menu.addEventListener('click',e=>{
    const star=e.target.closest('button[data-fav]');
    if(star){e.stopPropagation();const id=star.dataset.fav;favs=favs.includes(id)?favs.filter(x=>x!==id):ALL_IDS.filter(x=>favs.includes(x)||x===id);saveFavs(favs);renderStars();renderFavBar();return;}
    const b=e.target.closest('button[data-timeframe]');
    if(!b)return;
    e.stopPropagation();close(true);void onSelect(b.dataset.timeframe);
  });
  menu.addEventListener('keydown',e=>{
    const visible=optButtons.filter(b=>!b.closest('.tv-tf-sec')?.classList.contains('collapsed'));const i=visible.indexOf(document.activeElement);let next;
    if(e.key==='ArrowDown')next=(i+1)%visible.length;
    if(e.key==='ArrowUp')next=(i+visible.length-1)%visible.length;
    if(e.key==='Home')next=0;if(e.key==='End')next=visible.length-1;
    if(next!==undefined){e.preventDefault();visible[next]?.focus();}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}
    if(e.key==='Tab')close();
  });
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!trigger.contains(e.target))close();});
  window.addEventListener('resize',()=>{if(!menu.hidden)position();});
  window.addEventListener('scroll',e=>{if(!menu.hidden&&!menu.contains(e.target))position();},true);
  renderStars();
  renderFavBar();
  return {close,favorites:()=>[...favs],update(value,supported){
    current=value;supportedList=Array.isArray(supported)?supported:[...ALL_IDS];
    const lblEl=trigger.querySelector('[data-timeframe-label]');
    if(lblEl)lblEl.textContent=timeframeLabel(value);
    trigger.setAttribute('aria-label',`更多周期 · 当前 ${FULL_LABELS[value]||timeframeLabel(value)}`);
    trigger.title=`更多周期（当前 ${FULL_LABELS[value]||timeframeLabel(value)}）`;
    for(const b of optButtons){
      const available=supportedList.includes(b.dataset.timeframe),selected=b.dataset.timeframe===value;
      b.classList.toggle('active',selected);b.classList.toggle('unavailable',!available);b.setAttribute('aria-checked',String(selected));
      b.querySelector('small').textContent=available?'':'无此周期';b.title=available?(FULL_LABELS[b.dataset.timeframe]||timeframeLabel(b.dataset.timeframe)):'没有对应划分的数据';
    }
    renderFavBar();
  }};
}
