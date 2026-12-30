/* VTable redesign, developer preview.
   Served only to developer accounts by /api/auth/me?devui=js (lib/auth/dev.mjs).
   Rules: docs/design/DESIGN.md. Behaviour: docs/design/HANDOFF.md.

   It draws its own screens over the current interface, which keeps running
   underneath: sign-in, data loading, notifications and account sync all stay
   in app.js and mobile.js, and this file reads them through window.VTableLegacy
   and app.js's globals. Screens that aren't redesigned yet (Lookup, settings,
   adding courses, the arcade) open the current screen with a way back. */
(function V2(){
  'use strict';
  const L=window.VTableLegacy;
  const html=document.documentElement;
  if(!L){ html.classList.remove('v2-boot'); return; }

  /* ── Helpers ─────────────────────────────────────────────────────────── */
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad=n=>String(n).padStart(2,'0');
  const clk=m=>{ m=Math.round(m); const h=Math.floor(m/60)%24; return ((h+11)%12+1)+':'+pad(((m%60)+60)%60); };
  const nowMin=()=>(typeof nowMinutes==='function'?nowMinutes():0);
  const store={
    get(k,d){ try{ const v=localStorage.getItem(k); return v==null?d:JSON.parse(v); }catch(e){ return d; } },
    set(k,v){ try{ if(v==null) localStorage.removeItem(k); else localStorage.setItem(k,JSON.stringify(v)); }catch(e){} }
  };
  const K={travel:'vtable_travel',pins:'vtable_pins',tried:'vtable_tried',tips:'vtable_tips_dismissed'};
  const WEEK=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const CREW=['Wajeeh Imran','Hammad Rehan','Ali Raza','Fahad Shah','Talha Khusro'];
  const OUTER='M29.69 6.48A7.80 7.80 0 0 1 36.20 2.98L84.80 2.98A9.90 9.90 0 0 1 94.70 12.88L94.70 62.29A7.80 7.80 0 0 1 92.42 67.81L65.48 94.74A7.80 7.80 0 0 1 59.97 97.03L15.20 97.03A9.90 9.90 0 0 1 5.30 87.12L5.30 45.81A7.80 7.80 0 0 1 6.59 41.52Z';
  const INNER='M66.54 18.80L64.62 20.23L63.42 21.54L62.41 23.60L61.89 26.23L61.92 27.39L62.41 29.79L62.83 30.76L63.73 32.04L65.26 33.28L67.59 34.17L70.10 34.70L71.67 34.81L72.05 35.04L72.12 35.38L71.94 35.64L71.53 35.83L70.51 35.86L67.14 35.60L64.92 35.08L63.69 34.96L62.98 34.66L62.49 34.74L62.26 35.23L62.19 36.61L62.26 44.49L62.86 44.94L64.40 45.50L68.75 46.25L72.76 46.44L78.24 46.36L79.74 46.21L82.66 45.50L84.42 44.71L86.56 43.29L87.72 41.86L88.25 40.77L88.70 39.35L88.81 37.77L88.74 36.05L88.47 35.04L87.88 33.80L86.45 32.34L84.84 31.44L82.78 30.73L79.59 30.24L78.95 29.86L78.88 29.45L79.44 29.07L82.44 29.19L83.71 29.34L86.11 29.86L87.20 30.28L87.61 30.24L87.84 30.05L87.95 29.71L87.95 19.25L87.80 18.80L85.47 17.86L83.07 17.56L81.80 17.19L78.46 17.00L73.21 17.00L71.64 17.15L70.17 17.60L68.71 17.86ZM38.15 20.56L36.65 22.36L35.60 24.43L35.00 26.30L34.40 29.90L34.40 33.16L35.04 36.73L36.16 39.76L36.65 40.66L37.62 41.98L39.24 43.51L42.20 45.27L42.84 45.54L46.10 46.33L48.24 46.44L55.06 46.33L59.94 45.50L60.69 45.16L61.10 44.41L61.02 33.12L60.54 32.86L51.01 32.90L50.52 32.71L50.26 32.45L50.19 31.36L50.49 30.84L51.01 30.65L55.17 30.65L59.98 30.99L60.65 30.91L60.95 30.73L61.06 30.46L61.02 29.45L61.29 26.04L61.06 24.16L61.14 20.60L61.06 19.14L60.91 18.65L60.61 18.39L59.34 17.86L57.20 17.60L55.17 17.15L51.84 17.00L46.40 17.08L42.69 17.90L41.83 18.35L41.04 18.58L39.46 19.51Z';
  const ICON={
    day:'M4 5h16a1 1 0 0 1 1 1v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1ZM8 3v4M16 3v4M3 11h18',
    explore:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15.500 8.500l-2 5-5 2 2-5Z',
    friends:'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.500 4a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7ZM21 20v-1a4 4 0 0 0-3-3.800M16 4.200a3.500 3.500 0 0 1 0 6.600',
    rooms:'M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M15 12v.01',
    exams:'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8ZM14 3v5h5M9 13h6M9 17h6',
    faculty:'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM5 21v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1',
    bus:'M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11ZM5 12h14M8 17v2M16 17v2M8.500 14.500h.01M15.500 14.500h.01',
    events:'M3 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2ZM14 5v2M14 11v2M14 17v2',
    lookup:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
    partner:'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    arcade:'M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.500 1.700L15 15H9l-.5.700A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4ZM8 10v3M6.500 11.500h3M16 11.500h.01'
  };
  const ico=(d,size=22,extra='')=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}><path d="${d}"/></svg>`;
  const CHEV_DOWN='m6 9 6 6 6-6', CHEV_LEFT='m15 5-7 7 7 7', CHEV_RIGHT='m9 5 7 7-7 7', TICK='m5 13 4 4L19 7';
  const WARN=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7.500v5M12 16v.01"/></svg>`;
  const RETRY=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.300 6.300M20 4v7h-7"/></svg>`;
  const RING=`<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(50 50) scale(.86) translate(-50 -50)" fill="none" stroke="currentColor" stroke-width="15"><path d="${OUTER}" opacity=".28"/><path class="run" d="${OUTER}" pathLength="100" stroke-dasharray="26 74" stroke-linecap="round"/></g></svg>`;
  const LOGO=size=>`<svg viewBox="0 0 100 100" aria-hidden="true" style="width:${size}px;height:${size}px"><path d="${OUTER}" fill="var(--vt-main)"/><path d="${INNER}" fill="#fff" fill-rule="evenodd"/></svg>`;
  const backBtn=name=>`<div class="hd"><button class="back press" data-a="back">${ico(CHEV_LEFT,20)}${esc(name)}</button></div>`;
  const AV=[['var(--vt-ink)','var(--vt-bg)'],['var(--vt-deep)','var(--vt-ink)'],['var(--vt-quiet)','var(--vt-bg)'],['var(--vt-sunk)','var(--vt-ink)']];
  const avColor=id=>{ let h=0; String(id).split('').forEach(c=>{ h=(h*31+c.charCodeAt(0))>>>0; }); return AV[h%AV.length]; };
  const firstName=n=>String(n||'').trim().split(/\s+/)[0]||n;
  function durWords(m){
    const h=Math.floor(m/60), mm=m%60;
    const hs=h===1?'An hour':h>1?h+' hours':'';
    if(!h) return mm+' minutes';
    return mm?hs+' and '+mm+' minutes':hs;
  }
  function today(){ return L.todayName(); }
  function homeDay(){ const t=today(); return WEEK.includes(t)?t:'Monday'; }

  /* ── State ──────────────────────────────────────────────────────────── */
  const S={tab:'today',from:'explore',day:null,at:null,moved:false,anim:'tab',
    dmenu:false,menu:false,fan:false,one:-1,q:'',block:'All',roomOpen:'',teacherQ:'',teacherOpen:-1,copied:-1,
    wk:null,pal:'',confirmRemove:'',sheet:false,ferr:'',f:0,undo:null,shared:false,reBus:false,line:'',pushed:0,
    legacy:'',busy:{}};
  let app,face,stage,dock,nav,ava,dmenuEl,menuEl,shut,msg,scrim,sheet,backPill,lm;
  let list=[], dayEl=null, drag=null, dragged=0, wheelAt=0, stepPx=64, fresh=true, dockSlot=0, dockLab=['',''], dockText='';
  const tried=new Set(store.get(K.tried,[]));
  const markTried=id=>{ if(!tried.has(id)){ tried.add(id); store.set(K.tried,[...tried]); } };

  /* ── Travel ─────────────────────────────────────────────────────────── */
  const WAYS=[['bus','University bus'],['car','My own car or bike'],['pickup','Someone picks me up'],['hostel','I live in the hostel']];
  function travel(){ const t=store.get(K.travel,null); return WAYS.some(w=>w[0]===t)?t:(L.busPick()?'bus':null); }
  function busInfo(finish){
    const sel=L.busState()==='ready'?L.busSelection():null;
    if(!sel) return null;
    const dep=(sel.route.from_uni||[]).map(t=>{ const m=String(t).match(/^(\d{1,2}):(\d{2})$/); return m?+m[1]*60+ +m[2]:null; })
      .filter(m=>m!=null).sort((a,b)=>a-b);
    const leaves=dep.find(m=>m>=finish+5);
    const own=sel.stop.from_uni&&sel.stop.from_uni.length?sel.fromUni:[];
    const reach=leaves!=null?own.find(m=>m>=leaves):null;
    return {sel,leaves,reach};
  }

  /* ── Rooms ──────────────────────────────────────────────────────────── */
  let roomCache={key:'',rows:[]};
  function allRooms(){
    const out=[];
    const floors=(typeof BLOCK_FLOORS!=='undefined'&&BLOCK_FLOORS)||{};
    const seen=new Set();
    ['A','B','C','D'].forEach(b=>Object.values(floors[b]||{}).forEach(rs=>(rs||[]).forEach(r=>{ if(!seen.has(r)){ seen.add(r); out.push({room:r,block:b}); } })));
    return out;
  }
  function roomsReady(){ return typeof ROOM_TT!=='undefined'&&Object.values(ROOM_TT||{}).some(t=>t&&Object.keys(t).length); }
  function roomRows(day){
    const key=day+':'+nowMin()+':'+(roomsReady()?1:0);
    if(roomCache.key===key) return roomCache.rows;
    const now=day===today()?nowMin():-1;
    const rows=allRooms().map(({room,block})=>{
      let slots=[];
      try{ slots=L.roomSlots(room,day).map(s=>{ const b=L.slotBounds(s.slot)||[0,0]; return {s:b[0],e:b[1],busy:!!s.occupiedBy,who:s.occupiedBy}; }); }catch(e){}
      const cur=now>=0?slots.find(x=>now>=x.s&&now<x.e):null;
      const free=cur?!cur.busy:null;
      let until=null;
      if(cur){ const nx=slots.find(x=>x.s>=cur.e&&x.busy!==cur.busy); until=nx?nx.s:null; }
      const runEnd=free?(until==null?24*60:until):null;
      return {room,block,slots,free,until,runEnd};
    });
    roomCache={key,rows};
    return rows;
  }
  // The room that stays free longest from `from`, if it is free for all of [from,to).
  function bestRoomFor(day,from,to){
    let best=null;
    roomRows(day).forEach(r=>{
      if(!r.slots.length) return;
      const over=r.slots.filter(x=>x.e>from&&x.s<to);
      if(!over.length||over.some(x=>x.busy)) return;
      const nb=r.slots.find(x=>x.s>=from&&x.busy);
      const end=nb?nb.s:r.slots[r.slots.length-1].e;
      if(!best||end>best.end) best={room:r.room,end};
    });
    return best;
  }
  function roomsMessage(day){ try{ return typeof roomAvailabilityMessage==='function'?roomAvailabilityMessage(day):''; }catch(e){ return ''; } }

  /* ── The day ────────────────────────────────────────────────────────── */
  function keys(){ try{ return L.profileKeys(); }catch(e){ return null; } }
  function classRows(k,day){
    return L.myClassesFor(k,day).map(e=>{
      const time=e.time||e.t||'', b=L.slotBounds(time);
      if(!b) return null;
      const raw=e.name||e.c||'', note=e.note||e.n||L.noteOf(raw);
      return {s:b[0],e:b[1],name:L.cleanName(raw),room:e.location||e.l||'',cancelled:/cancel/i.test(note),resch:/resch/i.test(note)};
    }).filter(Boolean).sort((a,b)=>a.s-b.s);
  }
  function ttLoaded(k){ return !!(k&&(Object.keys(k.tt||{}).length||(typeof hasMyCourses==='function'&&hasMyCourses()))); }
  function hasSaturday(k){ try{ return classRows(k,'Saturday').length>0; }catch(e){ return false; } }
  function weekDays(k){ return WEEK.filter(d=>d!=='Saturday'||hasSaturday(k)); }
  function papersState(k){
    let papers=null;
    try{ papers=L.myUpcomingPapers(k); }catch(e){ papers=[]; }
    if(papers===null){ L.ensureMyExams().then(()=>{ if(S.tab==='today') buildToday(); if(S.tab==='exams'||S.tab==='explore') renderScreen('none'); }); }
    return papers;
  }
  function shortDate(date){ return new Date(date+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',timeZone:'UTC'}).replace(',',''); }
  function longDate(date){ return new Date(date+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).replace(',',''); }
  const paperName=e=>(typeof examCourseName==='function'?examCourseName(e):(e.course||e.code||'Exam'));
  function paperItems(papers){
    const now=Date.now(), td=L.campusDateKey();
    return papers.map((p,i)=>{
      const live=p.start<=now&&now<p.end;
      const sm=new Date(p.start).getUTCHours()*60+new Date(p.start).getUTCMinutes()+300;
      return {kind:'paper',m:i,t:p.date===td?clk(sm):shortDate(p.date),row:paperName(p),n:paperName(p),k:p.startLabel||p.label||'',
        top:live?'Now':p.date===td?'Today':longDate(p.date),now:live,endAt:p.end,sub:"Seating plan isn't out yet",rk:''};
    });
  }
  function dayItems(day){
    const k=keys();
    if(!k) return {state:'failed'};
    const isToday=day===today();
    if(isToday){
      const papers=papersState(k);
      if(papers===null) return {state:'loading'};
      if(papers.length) return {state:'ready',items:paperItems(papers),papers:true};
    }
    if(!ttLoaded(k)) return {state:'loading'};
    const now=isToday?nowMin():-1;
    const rows=classRows(k,day);
    const out=[];
    rows.forEach(r=>{
      const isNow=!r.cancelled&&now>=r.s&&now<r.e, done=now>=r.e;
      const tag=r.cancelled?'Cancelled':r.resch?'Rescheduled':'';
      out.push({kind:'class',m:r.s,t:clk(r.s),row:r.name,n:r.name,k:r.room||'Room not listed',rk:tag?'':r.room,tag,cls:'c',
        top:isNow?'Now':r.cancelled?'Cancelled':r.resch?'Rescheduled':done?'Done':'At '+clk(r.s),dot:!!tag,
        now:isNow,done,endAt:r.e,sub:clk(r.s)+' – '+clk(r.e)});
    });
    const real=rows.filter(r=>!r.cancelled);
    for(let i=0;i+1<real.length;i++){
      const a=real[i], b=real[i+1];
      if(b.s-a.e<40) continue;
      const best=roomsMessage(day)?null:bestRoomFor(day,a.e,b.s);
      out.push({kind:'gap',m:a.e+.1,t:clk(a.e),row:'Free until '+clk(b.s),n:durWords(b.s-a.e),k:best?best.room:'',rk:'',tag:'',
        top:'Free',dot:true,cls:'',gapNow:now>=a.e&&now<b.s,done:now>=b.s,sub:best?'Free the longest, until '+clk(best.end):'See which rooms are open'});
    }
    const finish=real.length?Math.max(...real.map(r=>r.e)):0;
    if(finish){
      const how=travel(), wd=day;
      let it={kind:'end',m:finish+.2,t:clk(finish),k:clk(finish),rk:'',tag:'',top:'Done for the day',done:now>=finish+60};
      if(how==='bus'){
        const b=busInfo(finish);
        if(b&&b.leaves!=null){
          it={...it,kind:'bus',t:clk(b.leaves),row:'Bus home',n:'Your bus leaves at',k:clk(b.leaves),top:b.sel.route.name,
            sub:b.reach!=null?`From the main gate. It reaches ${b.sel.stop.name} at ${clk(b.reach)}.`:'From the main gate.'};
        }else it={...it,row:'Done for the day',n:'You’re free from',sub:'Bus times are coming soon.',bus:true};
      }else if(how==='pickup'){
        it={...it,kind:'pickup',row:'Pickup',n:'Ready to be picked up at',sub:`“${pickupText(finish)}”`};
      }else if(how==='car'){
        it={...it,row:'Head home',n:'Head home any time after',sub:`That’s everything on your ${wd}.`};
      }else{
        it={...it,row:'Done for the day',n:'You’re free from',sub:`That’s everything on your ${wd}.`};
      }
      out.push(it);
    }
    const days=weekDays(k), di=days.indexOf(day);
    for(let j=1;j<=days.length;j++){
      const nd=days[(di+j)%days.length];
      if(nd===day) break;
      const first=classRows(k,nd).find(r=>!r.cancelled);
      if(first){
        out.push({kind:'next',nd,m:24*60,t:nd.slice(0,3),row:'Starts at '+clk(first.s),n:nd+' starts at',k:clk(first.s),rk:'',tag:'',
          top:'Next up',sub:first.name+(first.room?' in '+first.room:'')});
        break;
      }
    }
    return {state:'ready',items:out.sort((a,b)=>a.m-b.m)};
  }
  function pickupText(finish){ return `Done at ${clk(finish)}. Pick me up from the main gate?`; }
  function baseIndex(items){
    let n=items.findIndex(x=>x.now||x.gapNow);
    if(n<0) n=items.findIndex(x=>!x.done&&x.kind!=='next');
    if(n<0) n=items.findIndex(x=>!x.done);
    return n<0?0:n;
  }
  function curIndex(){ return S.at!=null?clamp(S.at,0,Math.max(0,list.length-1)):baseIndex(list); }
  function fromRow(q,V){ const b=baseIndex(list); return clamp(q<=b?q:q<=b+1?b:q-1,0,Math.max(0,list.length-V)); }
  function visibleCount(H){ return Math.min(list.length,4,Math.max(1,Math.floor((H-252)/60)+1)); }

  /* ── Rendering: chrome ──────────────────────────────────────────────── */
  function build(){
    app=document.createElement('div');
    app.id='v2';
    app.innerHTML=`<div class="face">
      <main class="stage" id="v2-stage"></main>
      <div class="dock" data-gone="true"><button class="btn press" data-a="dock" aria-live="polite"><span data-on="true"></span><span data-on="false" aria-hidden="true"></span></button></div>
      <button class="ava press in" style="--i:1" data-a="menu" aria-label="Account" aria-expanded="false"></button>
      <button class="shut" data-a="closemenu" aria-label="Close menu" tabindex="-1" hidden></button>
      <div class="menu l" data-open="false" id="v2-dmenu"></div>
      <div class="menu" data-open="false" id="v2-menu"></div>
      <nav class="nav in" style="--i:6" aria-label="Main"><div class="pill" aria-hidden="true"><i></i></div>
        ${[['today','Today','day'],['explore','Explore','explore'],['friends','Friends','friends']].map(([k,l,i])=>
          `<button class="press" data-a="tab" data-v="${k}" aria-current="false"><span class="ico">${ico(ICON[i])}</span><span class="lbl">${l}</span></button>`).join('')}
      </nav>
      <div class="msg" role="status" data-open="false"><span class="s"></span><button class="press" data-a="undo">Undo</button></div>
      <div class="scrim" data-open="false" data-a="closesheet"></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="Add a friend" data-open="false"></section>
      <svg class="lm" viewBox="0 0 100 100" role="img" aria-label="VTable is opening" data-l="logo"><path class="f" d="${OUTER}"/><path class="h" d="${OUTER}"/><path class="r" d="${OUTER}" pathLength="100" stroke-dasharray="26 74"/><path class="l" d="${INNER}" fill-rule="evenodd"/></svg>
    </div>`;
    document.body.appendChild(app);
    face=app.querySelector('.face');
    stage=app.querySelector('#v2-stage');
    dock=app.querySelector('.dock'); nav=app.querySelector('.nav'); ava=app.querySelector('.ava');
    dmenuEl=app.querySelector('#v2-dmenu'); menuEl=app.querySelector('#v2-menu'); shut=app.querySelector('.shut');
    msg=app.querySelector('.msg'); scrim=app.querySelector('.scrim'); sheet=app.querySelector('.sheet'); lm=app.querySelector('.lm');
    backPill=document.createElement('button');
    backPill.id='v2-back'; backPill.type='button';
    backPill.innerHTML=ico(CHEV_LEFT,18)+'Back to the new design';
    backPill.addEventListener('click',closeLegacy);
    document.body.appendChild(backPill);
  }
  function who(){
    const p=L.profile()||{};
    const k=keys();
    return {ini:L.avatarText?L.avatarText(p):L.initials(p.name),name:p.name||'Student',
      sub:k?[k.dept,k.batch,'section '+k.sec].join(', '):(p.nuid||'')};
  }
  function paintChrome(){
    const inTab=['today','explore','friends'].includes(S.tab);
    const tabOf=inTab?S.tab:(['today','explore','friends'].includes(S.from)?S.from:'explore');
    nav.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-current',b.dataset.v===tabOf?'page':'false'));
    nav.querySelector('.pill').style.transform='translateX('+(['today','explore','friends'].indexOf(tabOf)*100)+'%)';
    const noNav=S.tab==='credits';
    nav.dataset.gone=String(noNav);
    ava.dataset.gone=String(noNav||!inTab);
    ava.textContent=who().ini;
    ava.setAttribute('aria-expanded',String(S.menu));
    dmenuEl.dataset.open=String(S.dmenu);
    menuEl.dataset.open=String(S.menu);
    shut.hidden=!(S.menu||S.dmenu);
    const db=app.querySelector('.daybtn'); if(db) db.setAttribute('aria-expanded',String(S.dmenu));
    paintMenu();
    paintDock();
  }
  function paintMenu(){
    const w=who(), dark=html.dataset.mobileTheme==='dark';
    menuEl.innerHTML=`<div class="who"><p style="font-weight:600">${esc(w.name)}</p><p class="s mu">${esc(w.sub)}</p></div>
      <button data-a="courses">My courses</button>
      <button data-a="legacy" data-v="profile">Notifications and settings${ico(CHEV_RIGHT,16,' class="mu"')}</button>
      <button data-a="dark" role="switch" aria-checked="${dark}">Dark mode<span class="sw" data-on="${dark}"><i></i></span></button>
      ${typeof demoAccountActive==='function'&&demoAccountActive()?`<button data-a="exammode" role="switch" aria-checked="${demoExamMode()}">Exam mode (test)<span class="sw" data-on="${demoExamMode()}"><i></i></span></button>`:''}
      <button data-a="classic" role="switch" aria-checked="true">New design (preview)<span class="sw" data-on="true"><i></i></span></button>
      <div class="sep"></div>
      <button data-a="logout">Log out</button>`;
    const k=keys(), cur=S.day||homeDay();
    const days=k?weekDays(k):WEEK.slice(0,5);
    dmenuEl.innerHTML=days.map(d=>`<button data-a="pickday" data-v="${d}"><span style="font-weight:${d===cur?600:400}">${d}</span><span class="s mu">${d===today()?'Today':''}</span></button>`).join('')
      +`<button data-a="wholeweek">Whole week</button>`;
  }
  // The one main action for whatever is in front of you.
  function action(){
    const t=S.tab;
    if(t==='today'){
      if(!dayEl) return S.dayState==='ready'?['Explore campus',()=>go('explore')]:null;
      const cur=list[curIndex()]||{};
      switch(cur.kind){
        case 'gap': return ['See all free rooms',()=>push('rooms')];
        case 'bus': return ['Bus times and stops',()=>push('bus')];
        case 'pickup': return [S.shared?'Opening WhatsApp':'Send on WhatsApp',()=>{
          window.open('https://wa.me/?text='+encodeURIComponent(pickupText(parseMin(cur.k))),'_blank','noopener');
          S.shared=true; paintDock(); setTimeout(()=>{ S.shared=false; paintDock(); },1800);
        }];
        case 'end': return cur.bus?['Bus times and stops',()=>push('bus')]:['Change how I travel',()=>push('bus',{reBus:true})];
        case 'next': return ['See '+cur.nd,()=>{ S.day=cur.nd; S.at=null; S.moved=true; buildToday(); }];
        case 'paper': return ['See all exams',()=>push('exams')];
        default: return ['See whole week',()=>push('week',{wk:null})];
      }
    }
    if(t==='friends') return ['Add a friend',openSheet];
    if(t==='bus'){
      const how=travel();
      const asking=!how||S.reBus;
      if(!asking) return ['Change how I travel',()=>{ S.reBus=true; renderScreen('none'); }];
      return how?['Save',()=>{ S.reBus=false; renderScreen('none'); }]:null;
    }
    if(t==='courses') return ['Add a course',()=>openLegacy('courses')];
    return null;
  }
  function parseMin(s){ const m=String(s).match(/(\d{1,2}):(\d{2})/); if(!m) return 0; let h=+m[1]; if(h<8) h+=12; return h*60+ +m[2]; }
  let dockAct=null;
  function paintDock(){
    const a=action();
    dockAct=a&&a[1];
    const gone=!a||S.sheet||!!S.undo;
    dock.dataset.gone=String(gone);
    dock.dataset.low=String(S.tab==='credits');
    if(a&&a[0]!==dockText){
      dockText=a[0];
      dockSlot=1-dockSlot;
      dockLab[dockSlot]=a[0];
      const spans=dock.querySelectorAll('.btn>span');
      spans.forEach((sp,i)=>{ sp.textContent=dockLab[i]; sp.dataset.on=String(i===dockSlot); sp.setAttribute('aria-hidden',String(i!==dockSlot)); });
    }
    const scr=stage.querySelector('.scr');
    if(scr) scr.classList.toggle('act',!gone);
  }

  /* ── Navigation ─────────────────────────────────────────────────────── */
  const TABS=['today','explore','friends'];
  const INNER_SCREENS=['rooms','bus','events','exams','faculty','week','courses','credits','partner'];
  const LEGACY={lookup:'lookup',profile:'profile'};
  function show(tab,extra,anim){
    closeMenus(false);
    S.undo=null; msg.dataset.open='false';
    Object.assign(S,{tab,anim:anim||'tab',fan:false,one:-1,pal:'',confirmRemove:'',teacherOpen:-1},extra||{});
    if(tab!=='bus') S.reBus=extra&&extra.reBus||false;
    markTried(tab);
    stage.dataset.out='true';
    setTimeout(()=>{ stage.dataset.out='false'; renderScreen(S.anim); },90);
  }
  function setHash(tab,replace){
    const h='#/'+tab;
    if(location.hash===h) return;
    if(replace) history.replaceState(null,'',h); else { history.pushState(null,'',h); S.pushed++; }
  }
  function go(tab,extra,anim){ setHash(tab); show(tab,{q:'',...(extra||{})},anim||'tab'); }
  function push(tab,extra){ const from=TABS.includes(S.tab)?S.tab:S.from; setHash(tab); show(tab,{from,...(extra||{})},'push'); }
  function back(){
    if(S.pushed>0){ S.pushed--; history.back(); return; }
    const to=S.tab==='credits'&&S.creditsFrom?S.creditsFrom:S.from||'explore';
    setHash(to,true); show(to,{},'pop');
  }
  function onHash(){
    const m=String(location.hash||'').match(/^#\/([a-z]+)/);
    const r=m?m[1]:'today';
    if(S.legacy){
      if(r===S.legacy||(LEGACY[r]&&r===S.legacy)) return;
      if(TABS.includes(r)||INNER_SCREENS.includes(r)){ closeLegacy(true); show(r,{},'pop'); }
      return;
    }
    if(LEGACY[r]){ openLegacy(r,true); return; }
    const t=TABS.includes(r)||INNER_SCREENS.includes(r)?r:'today';
    if(t!==S.tab) show(t,{},'pop');
  }

  /* Screens that aren't redesigned yet open the current interface's screen. */
  let legacyWatch=null;
  function openLegacy(what,fromHash){
    closeMenus(true);
    html.classList.add('v2-legacy');
    if(what==='arcade'||what==='courses'){
      S.legacy='__overlay';
      const el=document.getElementById(what==='arcade'?'m-arcade':'m-courses-sheet');
      if(what==='arcade') L.openArcade(); else L.openCoursesSheet();
      if(el){
        legacyWatch=new MutationObserver(()=>{ if(el.hidden) closeLegacy(true); });
        legacyWatch.observe(el,{attributes:true,attributeFilter:['hidden']});
      }
      return;
    }
    S.legacy=what==='seating'?'exams':what;
    if(!fromHash) L.go(S.legacy);
    window.scrollTo(0,0);
  }
  function closeLegacy(silent){
    if(legacyWatch){ legacyWatch.disconnect(); legacyWatch=null; }
    const was=S.legacy;
    S.legacy='';
    html.classList.remove('v2-legacy');
    ['m-arcade','m-courses-sheet'].forEach(id=>{ const el=document.getElementById(id); if(el&&!el.hidden){ if(id==='m-arcade'&&typeof window.VTableLegacy.openArcade==='function'){} el.hidden=true; } });
    if(silent===true) { renderScreen('none'); return; }
    if(was&&was!=='__overlay'){ setHash(S.tab,false); }
    renderScreen('none');
  }

  /* ── Rendering: screens ─────────────────────────────────────────────── */
  function renderScreen(anim){
    dayEl=null;
    const t=S.tab;
    const fn=SCREENS[t]||SCREENS.today;
    stage.innerHTML=fn(anim);
    if(t==='today') afterToday();
    paintChrome();
    const scr=stage.querySelector('.scr');
    if(scr&&S.keepScroll!=null){ scr.scrollTop=S.keepScroll; S.keepScroll=null; }
  }
  function rerender(){ const scr=stage.querySelector('.scr'); S.keepScroll=scr?scr.scrollTop:null; renderScreen('none'); }
  const scr=(anim,body,cls='')=>`<section class="scr ${anim||'none'} ${cls}">${body}</section>`;

  const SCREENS={};

  /* Today ---------------------------------------------------------------- */
  SCREENS.today=function(anim){
    const day=S.day||homeDay();
    const res=dayItems(day);
    S.dayState=res.state;
    list=res.state==='ready'?res.items:[];
    const pinsHTML=pinStack();
    let body='';
    if(res.state==='loading'){
      body=`<div class="dayst" role="status" aria-label="Loading your day"><div class="soft card" style="width:100%;justify-content:center;gap:16px"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i><i class="bone" style="width:110px"></i></div></div>`;
    }else if(res.state==='failed'){
      body=`<div class="dayst"><p class="nm">We couldn’t find your section</p><p class="mu">Pick your section in settings and your day shows up here.</p><button class="btn q press" data-a="legacy" data-v="profile" style="max-width:280px"><span>Open settings</span></button></div>`;
    }else if(!list.length){
      body=`<div class="dayst ${anim}"><p class="nm">Nothing on ${esc(day)}</p><p class="mu">No classes, so the day is yours.</p></div>`;
    }else{
      body=`<div class="day in" style="--i:2" data-f="off" data-snap="false" data-low="${!stripState().show}">${list.map(itemHTML).join('')}</div>
        <div class="strip" data-gone="true" aria-live="polite"></div>`;
    }
    return `<section class="${anim||'none'}" style="position:absolute;inset:0">
      <div class="dayhd in" style="--i:0" data-f="off">
        <div style="display:flex;align-items:center;min-width:0">
          <button class="logo press" data-a="credits" aria-label="Compiler Society">${LOGO(32)}</button>
          <button class="daybtn press" data-a="dmenu" aria-label="Choose a day, ${esc(day)}" aria-expanded="false"><span>${esc(day)}</span>${ico(CHEV_DOWN,18,' class="cv"')}</button>
        </div>${pinsHTML}
      </div>${body}</section>`;
  };
  function itemHTML(t,i){
    const tagged=t.tag?`<span class="st"><i class="${t.cls||''}"></i>${esc(t.tag)}</span>`:'';
    const rk=t.rk?`<span class="m s mu">${esc(t.rk)}</span>`:'';
    return `<button class="it" data-a="item" data-v="${i}" data-now="${!!t.now}" tabindex="-1" aria-label="${esc(t.t+', '+t.row+(t.k?', '+t.k:''))}">
      <span class="bgd"></span>
      <span class="sm1"><span class="t m s mu">${esc(t.t)}</span><span class="n">${esc(t.row)}</span>${tagged}${rk}</span>
      <span class="big"><span class="st">${t.dot?`<i class="${t.cls||''}"></i>`:''}${esc(t.top)}${t.now?` <span class="m left" style="font-weight:400"></span>`:''}</span>
        <span><span class="big2">${esc(t.n)}</span>${t.k?`<span class="big3 m">${esc(t.k)}</span>`:''}</span>
        <span class="s mu">${esc(t.sub||'')}</span></span>
    </button>`;
  }
  function afterToday(){
    dayEl=stage.querySelector('.day');
    const hd=stage.querySelector('.dayhd');
    if(hd) layoutPins(hd);
    if(!dayEl) return;
    fresh=true;
    place(false);
    paintStrip();
    tickLeft();
    dayEl.addEventListener('pointerdown',dayDown);
    dayEl.addEventListener('pointermove',dayMove);
    dayEl.addEventListener('pointerup',dayUp);
    dayEl.addEventListener('pointercancel',dayUp);
    dayEl.addEventListener('wheel',onWheel,{passive:false});
    requestAnimationFrame(()=>{ if(dayEl) dayEl.dataset.snap='true'; });
  }
  function buildToday(){ if(S.tab!=='today') return; const keep=S.at; renderScreen('none'); if(keep!=null&&S.at===keep) place(false); }
  function place(snap){
    const el=dayEl; if(!el) return;
    const n=list.length;
    const p=drag&&drag.on?drag.p:curIndex(), q=clamp(Math.round(p),0,n-1);
    if(fresh){ snap=false; fresh=false; }
    el.dataset.snap=snap?'true':'false';
    const H=el.clientHeight||559, V=Math.max(1,visibleCount(H));
    const F=clamp(H-16-(V-1)*80,236,288), step=V>1?clamp((H-16-F)/(V-1),60,88):80, row=60;
    const w=fromRow(q,V), shift=Math.max(4,(H-F-(V-1)*step)/2), pull=(q-p)*40;
    el.querySelectorAll('.it').forEach((x,i)=>{
      const a=Math.abs(i-p), near=Math.min(1,a), h=F-(F-row)*near;
      const y=(i-w)*step+(F-step)*clamp(i-p,0,1)+(step-row)/2*near+shift+pull;
      const seen=clamp(1+(i-w)*1.4,0,1)*clamp(1-(i-w-V+1)*1.4,0,1);
      x.style.transform='translateY('+y.toFixed(1)+'px)';
      x.style.height=h.toFixed(1)+'px';
      x.style.opacity=(seen*(list[i]&&list[i].done?.55+.45*(1-near):1)).toFixed(2);
      x.style.pointerEvents=seen<.5?'none':'';
      x.style.setProperty('--F',F+'px');
      x.style.setProperty('--g',clamp(1-a*1.1,0,1).toFixed(2));
      x.style.setProperty('--k',clamp(1.15-a*1.5,0,1).toFixed(2));
      x.style.setProperty('--r',clamp((a-.6)*2.5,0,1).toFixed(2));
      x.style.zIndex=a<.5?2:1;
      x.tabIndex=i===q?0:-1;
      if(a<.5) x.setAttribute('aria-current','true'); else x.removeAttribute('aria-current');
    });
    stepPx=step||64;
  }
  function to(i){
    S.at=clamp(i,0,list.length-1); S.moved=true;
    place(true); paintStrip(); paintDock(); tickLeft();
  }
  function stripState(){
    const day=S.day||homeDay();
    const isToday=day===today();
    if(!isToday) return {show:true,back:true};
    const notice=window.VTABLE_NOTICE||'';
    if(notice&&!S.moved) return {show:true,warn:notice};
    const H=dayEl?dayEl.clientHeight:559, V=visibleCount(H);
    const more=list.slice(fromRow(curIndex(),V)+V).filter(x=>x.kind!=='next').length;
    if(!S.moved&&list.length>V) return {show:true,hint:true};
    if(S.moved&&more>0) return {show:true,more};
    return {show:false};
  }
  function paintStrip(){
    const el=stage.querySelector('.strip'); if(!el) return;
    const st=stripState();
    el.dataset.gone=String(!st.show||S.fan);
    if(dayEl) dayEl.dataset.low=String(!st.show);
    el.innerHTML=st.back?`<button class="press" data-a="tonow">Back to today</button>`
      :st.warn?`<span class="warn" aria-hidden="true">${WARN}</span><span>${esc(st.warn)}</span>`
      :st.hint?`${ico('M8 9l4-4 4 4M8 15l4 4 4-4',18)}Swipe for the rest of your day`
      :st.more?`<span>${st.more} more today</span>`:'';
  }
  function tickLeft(){
    if(!dayEl) return;
    const cur=list[curIndex()];
    dayEl.querySelectorAll('.left').forEach(x=>{ x.textContent=''; });
    list.forEach((t,i)=>{
      if(!t.now) return;
      const el=dayEl.querySelectorAll('.it')[i]?.querySelector('.left'); if(!el) return;
      let secs=t.kind==='paper'?Math.round((t.endAt-Date.now())/1000):t.endAt*60-L.nowSeconds();
      if(secs<=0){ setTimeout(buildToday,500); return; }
      const h=Math.floor(secs/3600), m=Math.floor(secs%3600/60), s=secs%60;
      el.textContent=(h?h+':'+pad(m):m)+':'+pad(s)+' left';
    });
    return cur;
  }
  function dayDown(e){
    if(e.button) return;
    const i=curIndex();
    drag={y:e.clientY,p0:i,p:i,on:false,id:e.pointerId,v:0,last:e.clientY,tm:e.timeStamp};
  }
  function dayMove(e){
    const d=drag; if(!d) return;
    const dy=e.clientY-d.y;
    if(!d.on){ if(Math.abs(dy)<6) return; d.on=true; try{ dayEl.setPointerCapture(d.id); }catch(x){} }
    const dt=Math.max(1,e.timeStamp-d.tm);
    d.v=.6*d.v+.4*((e.clientY-d.last)/dt); d.last=e.clientY; d.tm=e.timeStamp;
    const max=list.length-1; let p=d.p0-dy/stepPx;
    const over=p<0?p:p>max?p-max:0;
    if(over) p=(over<0?0:max)+Math.sign(over)*.45*(1-1/(Math.abs(over)*1.2+1));
    d.p=p; place(false);
  }
  function dayUp(){
    const d=drag; drag=null;
    if(!d||!d.on) return;
    dragged=performance.now();
    to(Math.round(d.p-clamp(d.v*1.1,-1,1)));
  }
  function onWheel(e){
    e.preventDefault();
    const now=performance.now();
    if(Math.abs(e.deltaY)<8||now-wheelAt<260) return;
    wheelAt=now; to(curIndex()+Math.sign(e.deltaY));
  }

  /* Pinned friends on Today ---------------------------------------------- */
  function pins(){
    let fl=[]; try{ fl=L.readFriends(); }catch(e){}
    const ids=store.get(K.pins,[]).filter(id=>fl.some(f=>f.nuid===id)).slice(0,5);
    return ids.map(id=>fl.find(f=>f.nuid===id));
  }
  function pinStack(){
    const ps=pins(); if(!ps.length) return '';
    return `<button class="fbtn press" data-a="fan" aria-label="Pinned friends" aria-expanded="${S.fan}"><span>${ico(CHEV_DOWN,18,' style="transform:rotate(180deg)"')}</span></button>
      <div class="avs">${ps.map((f,i)=>{ const st=friendNow(f), c=avColor(f.nuid);
        return `<button class="av" data-a="pinone" data-v="${i}" data-i="${i}" aria-label="${esc(firstName(f.name)+', '+st.word)}" aria-expanded="${S.one===i}" tabindex="${S.fan?0:-1}" style="--i:${i};z-index:${5-i}">
          <b style="background:${c[0]};color:${c[1]}">${esc(L.initials(f.name))}${st.free?'<u></u>':''}</b><span style="margin-top:6px">${esc(firstName(f.name))}</span><span class="mu">${esc(st.word)}</span></button>`; }).join('')}</div>
      <div class="fp"></div>`;
  }
  function layoutPins(hd){
    const ps=pins(); if(!ps.length) return;
    const W=hd.clientWidth, n=ps.length, x0=(W-((n-1)*73.5+40))/2;
    const f=!S.fan?'off':S.one<0?'fan':'one';
    hd.dataset.f=f;
    const avs=hd.querySelector('.avs');
    avs.style.setProperty('--sx',(W-120-(Math.min(n,3)-1)*8)+'px');
    avs.querySelectorAll('.av').forEach((b,i)=>{ b.style.setProperty('--fx',(x0+i*73.5)+'px'); b.tabIndex=S.fan?0:-1; b.setAttribute('aria-expanded',String(S.one===i)); });
    hd.querySelector('.fbtn').setAttribute('aria-expanded',String(S.fan));
    const li=clamp(S.lastOne||0,0,n-1), one=ps[li], st=friendNow(one);
    const fp=hd.querySelector('.fp');
    fp.style.setProperty('--cx',(x0+li*73.5)+'px');
    fp.innerHTML=`<button class="fph press" data-a="oneback"><span style="flex:1;font-weight:600">${esc(one.name)}</span>${st.free?'<span class="st"><i></i>Free</span>':`<span class="s mu">${esc(st.word)}</span>`}</button>
      <div style="margin:16px 0"><div class="fd"><span>Now</span><span>${esc(st.now)}</span><span>Next</span><span>${esc(st.next)}</span><span>Section</span><span>${esc(st.sec)}</span></div></div>
      <button class="btn bs press" data-a="fweek" data-v="${esc(one.nuid)}"><span>See their week</span></button>`;
    if(dayEl) dayEl.dataset.f=f;
    const strip=stage.querySelector('.strip'); if(strip) strip.dataset.gone=String(S.fan||!stripState().show);
  }

  /* Friends' status, worked out on this device ---------------------------- */
  const loadingSchools=new Set();
  function friendScopeOf(f){
    const fs=L.friendServer();
    const acc=(fs.friends||[]).find(x=>x.nuid===f.nuid);
    const shared=acc&&acc.profile;
    const scope=(shared&&L.friendScope(shared))||{school:f.school||'computing',dept:f.department,batch:f.batch,sec:f.section};
    return {scope,shared};
  }
  function friendRows(f,day){
    const {scope,shared}=friendScopeOf(f);
    if(!scope.dept||!scope.batch||!scope.sec) return {rows:[],scope,unknown:true};
    const src=L.friendSource(scope.school);
    if(!Object.keys(src||{}).length){
      if(!loadingSchools.has(scope.school)){
        loadingSchools.add(scope.school);
        L.loadFriendSchool(scope.school).catch(()=>{}).then(()=>{ if(S.tab==='today'||S.tab==='friends'||S.tab==='week') rerender(); });
      }
      return {rows:null,scope};
    }
    const raw=shared?L.friendClassesFor(scope,shared,day):L.classesFor(scope.dept,scope.batch,scope.sec,day,src);
    const rows=raw.map(e=>{ const time=e.time||e.t||'', b=L.slotBounds(time); return b&&{s:b[0],e:b[1],name:L.cleanName(e.name||e.c||''),room:e.location||e.l||'',cancelled:/cancel/i.test(e.note||L.noteOf(e.name||''))}; })
      .filter(r=>r&&!r.cancelled).sort((a,b)=>a.s-b.s);
    return {rows,scope};
  }
  function friendNow(f){
    const day=today();
    const {rows,scope,unknown}=friendRows(f,WEEK.includes(day)?day:'Monday');
    const sec=unknown?'Not known yet':`${scope.dept}, ${scope.batch}, section ${scope.sec}`;
    if(unknown) return {free:false,word:'Unknown',now:'We don’t know their section',next:'—',sec};
    if(rows==null) return {free:false,word:'Checking',now:'Checking their timetable',next:'—',sec};
    if(!WEEK.includes(day)) return {free:false,word:'Off today',now:'Not on campus today',next:'—',sec};
    const now=nowMin();
    const cur=rows.find(r=>now>=r.s&&now<r.e);
    const nxt=rows.find(r=>r.s>now);
    const nextWord=nxt?`${nxt.name}, ${clk(nxt.s)}${nxt.room?' in '+nxt.room:''}`:'Done for the day';
    if(cur) return {free:false,word:'In class',now:cur.name+(cur.room?' in '+cur.room:''),next:nextWord,sec};
    if(!rows.length) return {free:false,word:'Off today',now:'Not on campus today',next:'—',sec};
    if(!nxt) return {free:true,word:'Free',now:'Done for the day',next:'—',sec};
    return {free:true,word:'Free',now:'Free until '+clk(nxt.s),next:nextWord,sec};
  }

  /* Explore -------------------------------------------------------------- */
  function places(){
    const how=travel(), k=keys();
    const day=today(), msgRooms=roomsMessage(day);
    let roomLine='Which rooms are empty right now';
    if(msgRooms) roomLine='Not available during exams';
    else if(roomsReady()&&WEEK.includes(day)){
      const free=roomRows(day).filter(r=>r.free);
      if(free.length){ const top=free.slice().sort((a,b)=>b.runEnd-a.runEnd)[0]; roomLine=`${free.length} free now, ${top.room} the longest`; }
      else roomLine='Nothing free right now';
    }
    let homeLine='Buses, or your own way';
    if(how&&k){
      const rows=classRows(k,WEEK.includes(day)?day:'Monday').filter(r=>!r.cancelled);
      const fin=rows.length?Math.max(...rows.map(r=>r.e)):0;
      homeLine=fin?`You’re done at ${clk(fin)} today`:'Nothing to plan today';
    }
    let examLine='Schedule, seats and show-ups';
    if(k){ let p=null; try{ p=L.myUpcomingPapers(k); }catch(e){}
      if(p&&p.length){ const d=Math.round((Date.parse(p[0].date+'T00:00:00Z')-Date.parse(L.campusDateKey()+'T00:00:00Z'))/86400000);
        examLine=`${paperName(p[0])} ${d<=0?'today':d===1?'tomorrow':'in '+d+' days'}`; } }
    return [
      ['rooms','Free rooms',roomLine,'rooms empty class free'],
      ['bus','Getting home',homeLine,'bus transport route stop car bike pickup hostel home'],
      ['events','Events','Coming soon','society events'],
      ['exams','Exams',examLine,'exam seat seating final paper showup show-up'],
      ['faculty','Teachers','Offices and emails','faculty teacher office email'],
      ['lookup','Lookup','Any section or course','lookup section course timetable week'],
      ['partner','Project partner','Coming soon','partner project group'],
      ['arcade','Arcade','Compiler Run, for a break','arcade game compiler run flappy duck']
    ].map(([id,n,s,kw])=>({id,n,s,kw,fresh:!tried.has(id)&&id==='bus'&&!how}));
  }
  function tips(){
    const skip=store.get(K.tips,[]);
    const all=[];
    if(!travel()) all.push(['bus','Plan your way home','Bus, car or a pickup. The end of your day fits around it.','Choose how',()=>push('bus')]);
    let fl=[]; try{ fl=L.readFriends(); }catch(e){}
    if(pins().length<5&&!tried.has('friends')) all.push(['friends','Keep five friends close','Pin them and see who’s free from the top of your day.','Choose friends',()=>go('friends')]);
    return all.filter(t=>!skip.includes(t[0]));
  }
  SCREENS.explore=function(anim){
    return scr(anim,`<div class="hd"><h1>Explore</h1></div>
      <label class="fld" style="margin:12px 0 16px">${ico(ICON.lookup,20)}<input type="search" data-in="q" aria-label="Search everything" placeholder="Search rooms, teachers, buses" value="${esc(S.q)}" autocomplete="off"></label>
      <div id="v2-exb">${exploreBody()}</div>`);
  };
  let hitList=[];
  function exploreBody(){
    const q=S.q.trim().toLowerCase();
    const pl=places();
    if(!q){
      const tip=tips()[0];
      return (tip?`<div class="soft fa" style="margin-bottom:8px"><p class="nm">${esc(tip[1])}</p><p class="s mu" style="margin:4px 0 16px">${esc(tip[2])}</p>
          <button class="btn press" data-a="tipgo"><span>${esc(tip[3])}</span></button><button class="tbtn press" style="margin-bottom:-12px" data-a="tipskip">Not now</button></div>`:'')
        +pl.map(r=>`<button class="row ln press" style="min-height:72px" data-a="open" data-v="${r.id}">${ico(ICON[r.id])}<span class="n">${esc(r.n)}<small>${esc(r.s)}</small></span>${r.fresh&&!tip?'<span class="st"><i></i>New</span>':''}</button>`).join('');
    }
    const has=s=>String(s).toLowerCase().includes(q);
    hitList=[];
    pl.filter(p=>has(p.n+' '+p.kw)).forEach(p=>hitList.push({n:p.n,s:p.s,go:()=>openPlace(p.id)}));
    let fac=[]; try{ fac=L.facultyList(); }catch(e){}
    fac.map((t,i)=>({t,i})).filter(({t})=>has(t.name+' '+t.room+' '+t.dept)).slice(0,6)
      .forEach(({t})=>hitList.push({n:t.name,s:[t.title,t.room].filter(Boolean).join(', '),go:()=>push('faculty',{teacherQ:t.name,teacherOpen:0})}));
    allRooms().filter(r=>has(r.room)).slice(0,6).forEach(r=>{
      const rr=roomRows(today()).find(x=>x.room===r.room);
      hitList.push({n:r.room,s:rr&&rr.free===true?'Free now':rr&&rr.free===false?'In use now':'Room',go:()=>push('rooms',{block:r.block,roomOpen:r.room})});
    });
    if(/^[a-z]{2,4}[- ]?[a-z]\d?$/i.test(q)) hitList.push({n:'Look up '+S.q.trim().toUpperCase(),s:'Any section’s week',go:()=>openLegacy('lookup')});
    if(!hitList.length) return `<div class="empty fa"><p class="nm">Nothing matches “${esc(S.q.trim())}”</p><p class="mu">Try a room like C-301, a teacher or “bus”.</p></div>`;
    return hitList.map((h,i)=>`<button class="row ln press" data-a="hit" data-v="${i}"><span class="n">${esc(h.n)}<small>${esc(h.s)}</small></span>${ico(CHEV_RIGHT,16,' class="mu"')}</button>`).join('');
  }
  function openPlace(id){
    if(id==='lookup'){ openLegacy('lookup'); return; }
    if(id==='arcade'){ markTried('arcade'); openLegacy('arcade'); return; }
    push(id);
  }

  /* Free rooms ------------------------------------------------------------ */
  SCREENS.rooms=function(anim){
    const day=today();
    const head=backBtn(S.from==='today'?'Today':'Explore')+'<h1 class="ttl">Free rooms</h1>';
    const m=roomsMessage(day);
    if(m) return scr(anim,head+`<div class="empty"><p class="nm">Not available right now</p><p class="mu">${esc(m)}</p></div>`);
    if(!WEEK.includes(day)) return scr(anim,head+`<div class="empty"><p class="nm">No classes today</p><p class="mu">Every room is free on Sunday. Check back tomorrow.</p></div>`);
    if(!roomsReady()) return scr(anim,head+`<div style="margin:16px 0"><div class="loud" style="background:var(--vt-sunk);justify-content:center;gap:16px" role="status" aria-label="Loading rooms"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i><i class="bone" style="width:110px"></i></div></div>`);
    const now=nowMin();
    const rows=roomRows(day).filter(r=>S.block==='All'||r.block===S.block)
      .sort((x,y)=>((y.free===true)-(x.free===true))||(x.free?(y.runEnd-x.runEnd):((x.until||1e4)-(y.until||1e4)))||x.room.localeCompare(y.room));
    const top=rows.find(r=>r.free);
    const outside=!rows.some(r=>r.free!=null);
    const loud=top?`<div class="loud fa"><span class="s">Free the longest</span><span><span class="big2">${top.runEnd>=24*60?'All day':'Until '+clk(top.runEnd)}</span><span class="mask m big3"><span>${esc(top.room)}</span></span></span><span class="s">Block ${esc(top.block)}</span></div>`
      :`<div class="soft card fa"><span class="s mu">${outside?'Outside class hours':'Right now'}</span><span class="big2">${outside?'Every room is free':'Nothing free'}</span><span class="s mu">${outside?'Classes run from 8:30.':'Rooms free up at the next slot.'}</span></div>`;
    const blocks=['All','A','B','C','D'].map(b=>`<button class="chip press" data-a="block" data-v="${b}" aria-pressed="${S.block===b}">${b}</button>`).join('');
    const items=rows.map(r=>{
      const open=S.roomOpen===r.room;
      const when=r.free===true?(r.until==null?'Free all day':'Until '+clk(r.until)):r.free===false?(r.until==null?'In use all day':'In use until '+clk(r.until)):'';
      const slots=r.slots.map(x=>`<span class="s" style="display:flex;justify-content:space-between;gap:8px"><span class="m mu">${clk(x.s)}</span><span style="font-weight:${x.busy?400:600};color:${x.busy?'var(--vt-quiet)':'var(--vt-ink)'}">${x.busy?'In use':'Free'}</span></span>`).join('');
      return `<div class="ln"><button class="row press" data-a="room" data-v="${esc(r.room)}" aria-expanded="${open}"><span class="m" style="min-width:64px">${esc(r.room)}</span><span style="flex:1;color:${r.free===false?'var(--vt-quiet)':'var(--vt-ink)'}">${esc(when)}</span>${r.free===true?'<span class="st"><i></i>Free</span>':''}${ico(CHEV_DOWN,18,' class="cv"')}</button>
        <div class="fold" data-open="${open}"><div>${open?`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 28px;padding:2px 0 18px">${slots||'<span class="s mu">No slots listed</span>'}</div>`:''}</div></div></div>`;
    }).join('');
    return scr(anim,head+`<div style="margin:16px 0">${loud}</div><div class="chips" style="justify-content:center;margin-bottom:8px">${blocks}</div><div>${items||'<p class="mu" style="text-align:center;margin-top:24px">No rooms listed for this block.</p>'}</div>`);
  };

  /* Getting home ---------------------------------------------------------- */
  SCREENS.bus=function(anim){
    const how=travel(), asking=!how||S.reBus, k=keys();
    const day=today();
    const rows=k&&WEEK.includes(day)?classRows(k,day).filter(r=>!r.cancelled):[];
    const fin=rows.length?Math.max(...rows.map(r=>r.e)):0;
    let body='';
    if(!asking){
      if(how==='bus'){
        const b=fin?busInfo(fin):null;
        body=b&&b.leaves!=null
          ?`<div class="loud fa"><span class="s">${esc(b.sel.route.name)}</span><span><span class="big2">Your bus leaves at</span><span class="mask m big3"><span>${clk(b.leaves)}</span></span></span><span class="s">From the main gate.${b.reach!=null?` ${esc(b.sel.stop.name)} by ${clk(b.reach)}.`:''}</span></div>`
          :`<div class="loud fa"><span class="s">University bus${L.busPick()&&L.busPick().stop?', '+esc(L.busPick().stop):''}</span><span><span class="big2">${fin?'You’re free from':'No classes today'}</span>${fin?`<span class="mask m big3"><span>${clk(fin)}</span></span>`:''}</span><span class="s">Bus times are coming soon.</span></div>`;
      }else{
        const t={car:'By car or bike',pickup:'Someone picks you up',hostel:'Hostel'}[how];
        body=`<div class="loud fa"><span class="s">${esc(t)}</span><span><span class="big2">${fin?'You’re done today at':'No classes today'}</span>${fin?`<span class="mask m big3"><span>${clk(fin)}</span></span>`:''}</span><span class="s">${how==='pickup'?'A WhatsApp message will be ready to send.':'That’s when your '+esc(WEEK.includes(day)?day:'day')+' ends.'}</span></div>`;
      }
      body=`<div style="margin:16px 0 20px">${body}</div>`;
    }else{
      body=`<p class="mu" style="margin:4px 0 20px">Pick how you travel. The end of your day fits around it.</p>`+WAYS.map(([id,n])=>{
        const on=how===id;
        return `<div class="optb"><button class="opt press" data-a="way" data-v="${id}" aria-pressed="${on}"><span class="n" style="font-weight:500;flex:1">${esc(n)}</span><span class="tick" data-on="${on}">${ico(TICK,14,' stroke-width="3"')}</span></button>
          ${id==='bus'?`<div class="fold" data-open="${on}"><div>${on?busPicker():''}</div></div>`:''}</div>`;
      }).join('');
    }
    return scr(anim,backBtn(S.from==='today'?'Today':'Explore')+'<h1 class="ttl">Getting home</h1>'+body);
  };
  function busPicker(){
    const st=L.busState();
    if(st==='unknown'){ L.ensureBus().then(()=>{ if(S.tab==='bus') rerender(); }); return `<div style="padding:4px 20px 20px" role="status"><i class="bone" style="width:140px"></i></div>`; }
    if(st!=='ready') return `<div style="padding:4px 20px 20px"><p class="s mu">Bus times are coming soon. We’ll ask for your route and stop once they’re out.</p></div>`;
    const data=L.busData(), pick=L.busPick()||{}, line=S.line||pick.route||'';
    const route=(data.routes||[]).find(r=>r.id===line);
    return `<div style="padding:4px 20px 20px"><p class="s mu" style="margin-bottom:8px">Your route</p><div class="chips">${data.routes.map(r=>`<button class="chip on-bg press" data-a="line" data-v="${esc(r.id)}" aria-pressed="${r.id===line}">${esc(r.name)}</button>`).join('')}</div>
      ${route?`<p class="s mu" style="margin:16px 0 8px">Your stop</p><div class="chips">${(route.stops||[]).map(s=>`<button class="chip on-bg press" data-a="stop" data-v="${esc(s.name)}" aria-pressed="${pick.route===route.id&&pick.stop===s.name}">${esc(s.name)}</button>`).join('')}</div>`:''}</div>`;
  }

  /* Events ---------------------------------------------------------------- */
  SCREENS.events=anim=>scr(anim,backBtn('Explore')+`<h1 class="ttl">Events</h1><div class="empty"><p class="nm">Events are coming soon</p><p class="mu">Societies will post their events here. Anything you add will show up in your day.</p></div>`);
  SCREENS.partner=anim=>scr(anim,backBtn('Explore')+`<div class="empty" style="margin-top:160px"><h1>Project partner</h1><p class="mu" style="margin-top:6px">Soon you’ll find classmates for your course projects here.</p></div>`);

  /* Exams ----------------------------------------------------------------- */
  let showups=null, showupState='idle';
  function loadShowups(){
    if(showupState!=='idle'||typeof loadShowupScheduleData!=='function') return;
    showupState='loading';
    loadShowupScheduleData().then(()=>{ showupState='done'; try{ showups=showupsForMyCourses().rows||[]; }catch(e){ showups=[]; } })
      .catch(()=>{ showupState='failed'; }).then(()=>{ if(S.tab==='exams') rerender(); });
  }
  SCREENS.exams=function(anim){
    const k=keys();
    const head=backBtn(S.from==='today'?'Today':'Explore')+'<h1 class="ttl">Exams</h1>';
    let papers=null; if(k){ try{ papers=L.myUpcomingPapers(k); }catch(e){ papers=[]; } if(papers===null) L.ensureMyExams().then(()=>{ if(S.tab==='exams') rerender(); }); }
    loadShowups();
    const dm=d=>{ const x=new Date(d+'T00:00:00Z'); return [x.getUTCDate(),x.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})]; };
    const exRow=(d,n,t)=>{ const [dd,mm]=d?dm(d):['—','']; return `<div class="row ln" style="min-height:76px"><span style="width:44px;text-align:center"><span class="m" style="display:block;font-size:20px;line-height:28px">${dd}</span><span class="s mu" style="display:block">${esc(mm)}</span></span><span class="n">${esc(n)}<small class="m">${esc(t)}</small></span></div>`; };
    let body='';
    if(papers===null) body=`<div style="margin:16px 0 24px"><div class="loud" style="background:var(--vt-sunk);justify-content:center;gap:16px" role="status" aria-label="Loading exams"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i></div></div>`;
    else if(papers.length){
      const p=papers[0], d=Math.round((Date.parse(p.date+'T00:00:00Z')-Date.parse(L.campusDateKey()+'T00:00:00Z'))/86400000);
      body=`<div style="margin:16px 0 24px"><div class="loud fa"><span class="s">${p.start<=Date.now()?'Now':d<=0?'Today':d===1?'Tomorrow':'In '+d+' days'}</span><span><span class="big2">${esc(paperName(p))}</span><span class="mask m big3"><span>${esc(p.startLabel||p.label||'')}</span></span></span><span class="s">${esc(longDate(p.date))}. Seating plan isn’t out yet.</span></div></div>`
        +(papers.length>1?'<h2>After that</h2>'+papers.slice(1).map(x=>exRow(x.date,paperName(x),x.label||'')).join(''):'');
    }else body=`<div style="margin:16px 0 24px"><div class="soft card"><span class="s mu">Exams</span><span class="big2">No papers coming up</span><span class="s mu">Your next schedule shows up here once it’s out.</span></div></div>`;
    const td=L.campusDateKey();
    const sh=showupState==='done'?(showups||[]).filter(e=>!e.date||e.date>=td):null;
    body+=`<h2 style="margin-top:24px">Show-up days</h2>`+(showupState==='failed'?`<p class="note">${WARN}The show-up schedule couldn’t load. Try again later.</p>`
      :sh==null?`<div class="row" role="status"><i class="bone" style="width:160px"></i></div>`
      :sh.length?sh.map(e=>exRow(e.date,(e.course||e.code||'Show-up')+(e.cancelled?' (cancelled)':''),[e.time||'Time to be announced',e.venue].filter(Boolean).join(', '))).join('')
      :`<p class="s mu" style="padding:12px 0">No show-ups listed for your courses.</p>`);
    body+=`<button class="row ln press" style="margin-top:16px" data-a="legacy" data-v="seating"><span class="n">Seating search and full schedule<small>Any NU ID, department or batch</small></span>${ico(CHEV_RIGHT,16,' class="mu"')}</button>`;
    return scr(anim,head+body);
  };

  /* Teachers -------------------------------------------------------------- */
  SCREENS.faculty=function(anim){
    return scr(anim,backBtn('Explore')+`<h1 class="ttl">Teachers</h1>
      <label class="fld" style="margin:16px 0 8px">${ico(ICON.lookup,20)}<input type="search" data-in="tq" aria-label="Search teachers" placeholder="Name, office or department" value="${esc(S.teacherQ)}" autocomplete="off"></label>
      <div id="v2-tb">${teacherBody()}</div>`);
  };
  let teacherList=[];
  function teacherBody(){
    let all=[]; try{ all=L.facultyList(); }catch(e){}
    if(!all.length) return `<div class="empty"><p class="nm">Loading teachers</p><p class="mu">This takes a moment on a slow connection.</p></div>`;
    const q=S.teacherQ.trim().toLowerCase();
    teacherList=all.filter(t=>!q||(t.name+' '+t.room+' '+t.dept+' '+t.title).toLowerCase().includes(q)).slice(0,80);
    if(!teacherList.length) return `<div class="empty"><p class="nm">No one matches “${esc(S.teacherQ.trim())}”</p><p class="mu">Try a first name or an office like C-214.</p></div>`;
    return teacherList.map((t,i)=>{
      const open=S.teacherOpen===i, done=S.copied===i;
      return `<div class="ln"><button class="row press" data-a="teacher" data-v="${i}" aria-expanded="${open}"><span class="n">${esc(t.name)}<small>${esc([t.title,t.dept].filter(Boolean).join(', '))}</small></span>${ico(CHEV_DOWN,18,' class="cv"')}</button>
        <div class="fold" data-open="${open}"><div><div style="padding:0 0 18px"><div class="fd"><span>Office</span><span class="m">${esc(t.room||'Not listed')}</span><span>Email</span><span>${t.email?`<a href="mailto:${esc(t.email)}">${esc(t.email)}</a>`:'Not listed'}</span></div>
        ${t.email?`<button class="btn q bs press" style="margin-top:14px" data-a="copy" data-v="${i}" aria-live="polite"><span data-on="${!done}" aria-hidden="${done}">Copy email</span><span data-on="${done}" aria-hidden="${!done}">${ico(TICK,18,' stroke-width="2.6"')}Copied</span></button>`:''}</div></div></div></div>`;
    }).join('');
  }

  /* Week ------------------------------------------------------------------ */
  SCREENS.week=function(anim){
    const k=keys();
    let title='Whole week', rowsFor=null, sub='';
    if(S.wk){
      let f=null; try{ f=L.readFriends().find(x=>x.nuid===S.wk); }catch(e){}
      if(f){
        title=firstName(f.name)+'’s week';
        const {scope,shared}=friendScopeOf(f);
        sub=`${scope.dept||''} ${scope.batch||''}${scope.sec?', section '+scope.sec:''}`.trim()+(shared?'':'. Their repeat and extra courses show once they accept.');
        rowsFor=d=>{ const r=friendRows(f,d).rows; return r; };
      }
    }
    if(!rowsFor){ if(!k) return scr(anim,backBtn(backName())+`<h1 class="ttl">Whole week</h1><div class="empty"><p class="nm">We couldn’t find your section</p></div>`); rowsFor=d=>classRows(k,d).map(r=>({...r})); }
    const days=WEEK.filter(d=>{ const r=rowsFor(d); return d!=='Saturday'||(r&&r.length); });
    const body=days.map(d=>{
      const r=rowsFor(d);
      const rows=r==null?`<div class="row" role="status"><i class="bone" style="width:160px"></i></div>`
        :r.length?r.map(x=>`<div class="row ln" style="min-height:52px"><span class="t m s mu">${clk(x.s)}</span><span style="flex:1;min-width:0">${esc(x.name)}${x.cancelled?' <span class="st"><i class="c"></i>Cancelled</span>':''}</span><span class="m s">${esc(x.room||'')}</span></div>`).join('')
        :`<p class="s mu" style="padding:12px 0">No classes</p>`;
      return `<h2 style="margin-top:24px;color:${d===today()?'var(--vt-link)':'var(--vt-quiet)'}">${d}${d===today()?', today':''}</h2>${rows}`;
    }).join('');
    return scr(anim,backBtn(backName())+`<h1 class="ttl">${esc(title)}</h1>${sub?`<p class="s mu" style="margin-top:4px">${esc(sub)}</p>`:''}${body}`);
  };
  function backName(){ return ({today:'Today',explore:'Explore',friends:'Friends'})[S.from]||'Back'; }

  /* My courses ------------------------------------------------------------ */
  SCREENS.courses=function(anim){
    let cs=[]; try{ cs=getMyCourses(); }catch(e){}
    const body=cs.length?cs.map((c,i)=>`<div class="row ln"><span class="n">${esc(c.name)}<small>${esc([c.dept,c.batch,c.section].filter(Boolean).join(' '))}${c.isDefault?'':', added'}</small></span><button class="chip press" data-a="drop" data-v="${i}" aria-label="Remove ${esc(c.name)}">Remove</button></div>`).join('')
      :`<div class="empty"><p class="nm">No courses yet</p><p class="mu">Add a course and it shows up in your day.</p></div>`;
    return scr(anim,backBtn(backName())+`<h1 class="ttl">My courses</h1><p class="mu lede">These make up your day.</p>${body}`);
  };

  /* Credits --------------------------------------------------------------- */
  SCREENS.credits=function(anim){
    const run=(n,w,o,cls='run')=>`<path class="${cls}" d="${OUTER}" pathLength="100" style="--n:${n};stroke-width:${w};opacity:${o}"/>`;
    let trail=''; for(let i=0;i<24;i++){ const n=(30-i*1.25).toFixed(2); trail+=run(n,.8,(.03+i*.0083).toFixed(3)); }
    const led=`<svg class="led" viewBox="0 0 100 100" aria-hidden="true"><g class="under">${[26,21.67,17.33,13,8.67,4.33].map(n=>run(n,5,.2)).join('')}</g><path class="base" d="${OUTER}"/><g class="glow">${run(24,1.8,.2)}${run(17,2,.25)}${run(10,2.2,.35)}${run(5,2.4,.5)}</g>${trail}${run(.1,.8,1,'run tip')}</svg>`;
    return scr(anim,`<div class="credw">${backBtn(S.creditsFrom==='explore'?'Explore':'Today')}<div class="credm"><h1 style="position:relative;z-index:1;font-weight:700;margin-bottom:40px">Made with love by</h1>
      <div class="credn">${led}${CREW.map(n=>`<p>${esc(n)}</p>`).join('')}</div></div>
      <a class="insta" href="https://www.instagram.com/compilersociety/" target="_blank" rel="noopener">Find us on Instagram</a></div>`,'cred');
  };

  /* Friends --------------------------------------------------------------- */
  SCREENS.friends=function(anim){
    let fl=[], err='';
    try{ fl=L.readFriends(); }catch(e){ err='Saved friends couldn’t be read on this device.'; }
    const fs=L.friendServer();
    if(!fs.loaded&&!fs.error&&!S.busy.fsLoad){ S.busy.fsLoad=true; L.loadFriendServer().then(()=>{ S.busy.fsLoad=false; if(S.tab==='friends') rerender(); }); }
    const pinIds=pins().map(f=>f.nuid);
    const accepted=new Set((fs.friends||[]).map(f=>f.nuid));
    const pending=new Set((fs.outgoing||[]).map(f=>f.nuid));
    const row=f=>{
      const st=friendNow(f), open=S.pal===f.nuid, c=avColor(f.nuid), on=pinIds.includes(f.nuid);
      const conf=S.confirmRemove===f.nuid;
      const state=accepted.has(f.nuid)?'':pending.has(f.nuid)?'Request sent. You see their section until they accept.':'Not connected. You see their section’s timetable.';
      return `<div class="ln"><button class="row press" style="gap:12px" data-a="pal" data-v="${esc(f.nuid)}" aria-expanded="${open}"><span class="sm" style="background:${c[0]};color:${c[1]}">${esc(L.initials(f.name))}</span><span class="n">${esc(f.name)}</span>${st.free?'<span class="st"><i></i>Free</span>':`<span class="s mu">${esc(st.word)}</span>`}</button>
        <div class="fold" data-open="${open}"><div>${open?`<div style="padding:0 0 18px 48px"><div class="fd"><span>Now</span><span>${esc(st.now)}</span><span>Next</span><span>${esc(st.next)}</span><span>Section</span><span>${esc(st.sec)}</span></div>
          ${state?`<p class="s mu" style="margin-top:10px">${esc(state)}</p>`:''}
          ${S.pinErr&&open?`<p class="note fa" role="status" style="margin:14px 0 0">${WARN}${esc(S.pinErr)}</p>`:''}
          ${conf?`<p class="s" style="margin-top:14px">Remove ${esc(firstName(f.name))}? ${accepted.has(f.nuid)?'You’ll both stop seeing each other’s courses.':'They’ll leave your list.'}</p><div class="chips" style="margin-top:10px"><button class="chip press" aria-pressed="true" data-a="fremoveyes" data-v="${esc(f.nuid)}">Remove ${esc(firstName(f.name))}</button><button class="chip press" data-a="fremoveno">Keep</button></div>`
          :`<div class="chips" style="margin-top:14px"><button class="chip press" data-a="pin" data-v="${esc(f.nuid)}">${on?'Unpin':'Pin to Today'}</button><button class="chip press" data-a="fweek" data-v="${esc(f.nuid)}">See their week</button><button class="chip press" data-a="fremove" data-v="${esc(f.nuid)}">Remove</button></div>`}
          ${S.ferrRow&&open?`<p class="note" role="status">${WARN}${esc(S.ferrRow)}</p>`:''}</div>`:''}</div></div></div>`;
    };
    const inc=(fs.incoming||[]);
    const pinned=fl.filter(f=>pinIds.includes(f.nuid)).sort((a,b)=>pinIds.indexOf(a.nuid)-pinIds.indexOf(b.nuid));
    const others=fl.filter(f=>!pinIds.includes(f.nuid));
    let body=`<p class="s mu">${pinned.length} of 5 pinned to the top of Today.</p>`;
    if(fs.error) body+=`<p class="note">${WARN}${esc(fs.error)}</p>`;
    if(err) body+=`<p class="note">${WARN}${esc(err)}</p>`;
    if(inc.length) body+=`<h2 style="margin-top:12px">Asked to be friends</h2>`+inc.map(r=>`<div class="row ln" style="gap:12px"><span class="n">${esc(r.name||r.nuid)}<small class="m">${esc(r.nuid)}</small></span><button class="chip press" aria-pressed="true" data-a="accept" data-v="${esc(r.nuid)}">Accept</button><button class="chip press" data-a="decline" data-v="${esc(r.nuid)}">Decline</button></div>`).join('');
    if(pinned.length) body+=`<h2 style="margin-top:12px">Pinned</h2>`+pinned.map(row).join('');
    if(others.length) body+=`<h2 style="margin-top:24px">Everyone</h2>`+others.map(row).join('');
    const outOnly=(fs.outgoing||[]).filter(o=>!fl.some(f=>f.nuid===o.nuid));
    if(outOnly.length) body+=outOnly.map(o=>`<div class="row ln"><span class="n m">${esc(o.nuid)}</span><span class="st"><i></i>Request sent</span><button class="chip press" data-a="cancelreq" data-v="${esc(o.nuid)}">Cancel</button></div>`).join('');
    if(!fl.length&&!inc.length&&!outOnly.length) body+=`<div class="empty"><p class="nm">No friends yet</p><p class="mu">Add a friend by their NU ID. Once they accept, you’ll see each other’s week.</p></div>`;
    return scr(anim,`<div class="hd"><h1>Friends</h1></div>${body}`);
  };

  /* Add a friend sheet ---------------------------------------------------- */
  function sheetHTML(){
    const f=S.f;
    return `<div class="grab"><i></i><p class="nm">Add a friend</p><p class="s mu">They’ll get a request, and you’ll see each other’s week.</p></div>
      <label class="lab" for="v2-fid">Their NU ID</label><div class="fld"><input id="v2-fid" class="m" data-in="fid" placeholder="25i-1234" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="v2-frn"></div>
      <p id="v2-frn" class="note" role="status">${S.ferr?WARN+esc(S.ferr):''}</p>
      <button class="btn press${f===2?' pulse':''}" data-a="sendreq" aria-live="polite">
        <span data-on="${f===0}" aria-hidden="${f!==0}">Send request</span>
        <span data-on="${f===1}" aria-hidden="${f!==1}">${RING}Sending</span>
        <span data-on="${f===2}" aria-hidden="${f!==2}">${ico(TICK,18,' stroke-width="2.6"')}Request sent</span>
        <span data-on="${f===3}" aria-hidden="${f!==3}">${RETRY}Try again</span></button>`;
  }
  function paintSheet(){
    const input=sheet.querySelector('#v2-fid'); const val=input?input.value:'';
    sheet.innerHTML=sheetHTML();
    const ni=sheet.querySelector('#v2-fid'); if(ni){ ni.value=val; }
    wireGrab();
  }
  function openSheet(){
    S.sheet=true; S.f=0; S.ferr='';
    sheet.innerHTML=sheetHTML(); wireGrab();
    sheet.dataset.open='true'; scrim.dataset.open='true';
    paintDock();
    setTimeout(()=>{ const i=sheet.querySelector('#v2-fid'); if(i) i.focus({preventScroll:true}); },320);
  }
  function closeSheet(){
    S.sheet=false; sheet.dataset.open='false'; scrim.dataset.open='false'; sheet.dataset.drag='false'; sheet.style.removeProperty('--dy');
    paintDock();
  }
  function wireGrab(){
    const g=sheet.querySelector('.grab'); if(!g) return;
    let y0=0, dy=0, on=false;
    g.addEventListener('pointerdown',e=>{ y0=e.clientY; dy=0; on=true; try{ g.setPointerCapture(e.pointerId); }catch(x){} sheet.dataset.drag='true'; });
    g.addEventListener('pointermove',e=>{ if(!on) return; dy=e.clientY-y0; sheet.style.setProperty('--dy',(dy>0?dy:-50*(1-1/(-dy*.55/50+1))).toFixed(1)+'px'); });
    const up=()=>{ if(!on) return; on=false; sheet.dataset.drag='false'; if(dy>90) closeSheet(); else sheet.style.removeProperty('--dy'); };
    g.addEventListener('pointerup',up); g.addEventListener('pointercancel',up);
  }
  async function sendRequest(){
    if(S.f===1||S.f===2) return;
    const input=sheet.querySelector('#v2-fid');
    const raw=input?input.value:'';
    const bad=typeof validateNuid==='function'?validateNuid(raw):(/^\d{2}i-?\d{4}$/i.test(raw.trim())?null:'x');
    if(bad){ S.ferr='Enter it like 25i-1234.'; S.f=0; paintSheet(); return; }
    const nuid=typeof formatNuid==='function'?formatNuid(raw):raw.trim().toUpperCase();
    if(L.isOwnFriendId(nuid)){ S.ferr='That’s your own NU ID.'; S.f=0; paintSheet(); return; }
    let fl=[]; try{ fl=L.readFriends(); }catch(e){ S.ferr='This device can’t save friends right now.'; paintSheet(); return; }
    if(fl.some(f=>f.nuid===nuid)){ S.ferr='They’re already in your list.'; S.f=0; paintSheet(); return; }
    S.ferr='';
    const slow=setTimeout(()=>{ S.f=1; paintSheet(); },300);
    try{
      let student=null;
      try{
        const r=await fetch('/api/roster/lookup?nuid='+encodeURIComponent(nuid),{credentials:'same-origin',cache:'no-store'});
        const d=r.ok?await r.json():null;
        if(d&&d.ok&&d.found&&d.student) student=d.student;
      }catch(e){}
      const p=student&&typeof parseProfileFromStudent==='function'?parseProfileFromStudent(student):{};
      await L.friendAction('request',nuid);
      const entry={nuid,name:p.name||nuid,school:'computing',department:p.department||'',
        batch:p.batch&&typeof profileFullBatch==='function'?profileFullBatch(p):(p.batch||'20'+nuid.slice(0,2)),section:p.section||''};
      try{ L.writeFriends([...L.readFriends(),entry]); }catch(e){}
      clearTimeout(slow);
      S.f=2; paintSheet();
      setTimeout(()=>{ closeSheet(); if(S.tab==='friends') rerender(); },900);
    }catch(e){
      clearTimeout(slow);
      S.f=3;
      S.ferr=e.code==='incoming_pending'?'They already asked you. Accept their request in your list.'
        :!navigator.onLine?'You’re offline, so the request wasn’t sent.':(e.message||'The request wasn’t sent.');
      paintSheet();
      if(e.code==='incoming_pending'){ L.loadFriendServer().then(()=>{ if(S.tab==='friends') rerender(); }); }
    }
  }

  /* ── Undo message ───────────────────────────────────────────────────── */
  let undoTimer=null;
  function showUndo(word,fn){
    S.undo=fn; msg.querySelector('span').textContent=word+' removed'; msg.dataset.open='true';
    paintDock();
    clearTimeout(undoTimer); undoTimer=setTimeout(()=>{ S.undo=null; msg.dataset.open='false'; paintDock(); },5000);
  }

  /* ── Menus and theme ────────────────────────────────────────────────── */
  function closeMenus(paint=true){ S.menu=false; S.dmenu=false; if(paint&&app) paintChrome(); }
  function ink(btn){
    const next=html.dataset.mobileTheme==='dark'?'light':'dark';
    const apply=()=>{ L.setMobileTheme(next==='dark'); paintMenu(); };
    if(calm()||!document.startViewTransition){ apply(); return; }
    const sw=(btn.querySelector('.sw')||btn).getBoundingClientRect();
    const x=sw.left+sw.width/2, y=sw.top+sw.height/2;
    const far=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
    const vt=document.startViewTransition(apply);
    vt.ready.then(()=>{
      html.animate({clipPath:[`circle(18px at ${x}px ${y}px)`,`circle(${far*1.05}px at ${x}px ${y}px)`]},
        {duration:600,easing:'cubic-bezier(.22,1,.36,1)',pseudoElement:'::view-transition-new(root)'});
    }).catch(()=>{});
  }

  /* ── Actions ────────────────────────────────────────────────────────── */
  const ACT={
    tab(v){
      if(S.tab===v){
        if(v==='today'){ S.day=null; S.at=null; S.moved=false; buildToday(); }
        else { const s=stage.querySelector('.scr'); if(s) s.scrollTo({top:0,behavior:calm()?'auto':'smooth'}); }
        return;
      }
      S.pushed=0; go(v,{},TABS.includes(S.tab)?'tab':'pop');
    },
    back, dock(){ if(dockAct) dockAct(); },
    credits(){ S.creditsFrom=S.tab==='explore'?'explore':'today'; push('credits'); },
    dmenu(){ S.dmenu=!S.dmenu; S.menu=false; paintChrome(); },
    menu(){ S.menu=!S.menu; S.dmenu=false; paintChrome(); },
    closemenu(){ closeMenus(); },
    pickday(v){ S.dmenu=false; S.day=v===today()?null:v; S.at=null; S.moved=v!==today(); buildToday(); },
    wholeweek(){ closeMenus(false); push('week',{wk:null}); },
    tonow(){ S.day=null; S.at=null; S.moved=false; buildToday(); },
    item(v){ const i=+v; if(performance.now()-dragged>80&&i!==curIndex()) to(i); },
    fan(){ S.fan=!S.fan; S.one=-1; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); place(true); },
    pinone(v){ const i=+v; S.lastOne=i; S.one=S.one===i?-1:i; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); },
    oneback(){ S.one=-1; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); },
    fweek(v){ push('week',{wk:v}); },
    courses(){ closeMenus(false); push('courses'); },
    dark(v,b){ ink(b); },
    classic(){ L.setDevUi(false); },
    exammode(){ setDemoExamMode(!demoExamMode()); S.at=null; paintMenu(); },
    logout(){ closeMenus(false); unmount(); L.signOut(); },
    legacy(v){ openLegacy(v); },
    open(v){ openPlace(v); },
    tipgo(){ const t=tips()[0]; if(t) t[4](); },
    tipskip(){ const t=tips()[0]; if(t){ store.set(K.tips,[...store.get(K.tips,[]),t[0]]); const b=app.querySelector('#v2-exb'); if(b) b.innerHTML=exploreBody(); } },
    hit(v){ const h=hitList[+v]; if(h) h.go(); },
    block(v){ S.block=v; S.roomOpen=''; rerender(); },
    room(v){ S.roomOpen=S.roomOpen===v?'':v; rerender(); },
    way(v){ store.set(K.travel,v); S.reBus=true; rerender(); },
    line(v){ S.line=v; const p=L.busPick()||{}; L.saveBusPick({route:v,stop:p.route===v?p.stop:''}); store.set(K.travel,'bus'); rerender(); },
    stop(v){ const p=L.busPick()||{}; L.saveBusPick({route:S.line||p.route,stop:v}); rerender(); },
    teacher(v){ S.teacherOpen=S.teacherOpen===+v?-1:+v; const b=app.querySelector('#v2-tb'); if(b) b.innerHTML=teacherBody(); },
    copy(v){
      const t=teacherList[+v]; if(!t) return;
      const done=()=>{ S.copied=+v; const b=app.querySelector('#v2-tb'); if(b) b.innerHTML=teacherBody(); setTimeout(()=>{ S.copied=-1; const c=app.querySelector('#v2-tb'); if(c) c.innerHTML=teacherBody(); },1800); };
      (navigator.clipboard?navigator.clipboard.writeText(t.email):Promise.reject()).then(done,()=>{ location.href='mailto:'+t.email; });
    },
    pal(v){ S.pal=S.pal===v?'':v; S.pinErr=''; S.ferrRow=''; S.confirmRemove=''; rerender(); },
    pin(v){
      const ids=store.get(K.pins,[]).filter(id=>{ try{ return L.readFriends().some(f=>f.nuid===id); }catch(e){ return false; } });
      if(ids.includes(v)) store.set(K.pins,ids.filter(x=>x!==v));
      else if(ids.length>=5){ S.pinErr='You’ve pinned five. Unpin someone first.'; rerender(); return; }
      else store.set(K.pins,[...ids,v]);
      S.pinErr=''; S.pal=''; rerender();
    },
    fremove(v){ S.confirmRemove=v; rerender(); },
    fremoveno(){ S.confirmRemove=''; rerender(); },
    async fremoveyes(v,b){
      const st=L.friendState(v);
      b.disabled=true;
      try{ if(st!=='none') await L.friendAction(st==='accepted'?'remove':'cancel',v); }
      catch(e){ S.ferrRow=(e.message||'That didn’t work.')+' Try again.'; b.disabled=false; rerender(); return; }
      try{ L.writeFriends(L.readFriends().filter(f=>f.nuid!==v)); }catch(e){}
      store.set(K.pins,store.get(K.pins,[]).filter(x=>x!==v));
      S.confirmRemove=''; S.pal=''; rerender();
    },
    async accept(v,b){ b.disabled=true; try{ await L.friendAction('accept',v); }catch(e){ L.friendServer().error=e.message; } rerender(); },
    async decline(v,b){ b.disabled=true; try{ await L.friendAction('decline',v); }catch(e){ L.friendServer().error=e.message; } rerender(); },
    async cancelreq(v,b){ b.disabled=true; try{ await L.friendAction('cancel',v); }catch(e){ L.friendServer().error=e.message; } rerender(); },
    sendreq: sendRequest,
    closesheet: closeSheet,
    drop(v){
      let cs=[]; try{ cs=getMyCourses(); }catch(e){}
      const c=cs[+v]; if(!c) return;
      try{ removeMyCourse(c); }catch(e){ return; }
      rerender();
      showUndo(c.name,()=>{ try{ if(c.isDefault) restoreMyCourse(c.name); else addMyCourse(c); }catch(e){} if(S.tab==='courses') rerender(); });
    },
    undo(){ const fn=S.undo; S.undo=null; clearTimeout(undoTimer); msg.dataset.open='false'; if(fn) fn(); paintDock(); }
  };

  /* ── Wiring ─────────────────────────────────────────────────────────── */
  function onClick(e){
    const b=e.target.closest('[data-a]');
    if(!b||!app.contains(b)||b.disabled) return;
    const fn=ACT[b.dataset.a];
    if(fn){ e.preventDefault(); fn(b.dataset.v,b,e); }
  }
  function onInput(e){
    const k=e.target.dataset&&e.target.dataset.in; if(!k) return;
    if(k==='q'){ S.q=e.target.value; const b=app.querySelector('#v2-exb'); if(b) b.innerHTML=exploreBody(); }
    if(k==='tq'){ S.teacherQ=e.target.value; S.teacherOpen=-1; const b=app.querySelector('#v2-tb'); if(b) b.innerHTML=teacherBody(); }
    if(k==='fid'&&(S.ferr||S.f===3)){ S.ferr=''; S.f=0; const n=sheet.querySelector('#v2-frn'); if(n) n.innerHTML=''; sheet.querySelectorAll('.btn>span').forEach((sp,i)=>{ sp.dataset.on=String(i===0); }); }
  }
  function onKey(e){
    if(e.key==='Tab') app.setAttribute('data-kb','');
    if(e.key==='Escape'){
      if(S.sheet) closeSheet(); else if(S.menu||S.dmenu) closeMenus(); else if(S.fan){ ACT.fan(); }
      return;
    }
    if(e.key==='Enter'&&e.target.id==='v2-fid'){ sendRequest(); return; }
    if(S.tab==='today'&&dayEl&&!S.sheet&&!S.menu&&!S.dmenu&&(e.key==='ArrowDown'||e.key==='ArrowUp')&&!/input|textarea/i.test(e.target.tagName)){
      e.preventDefault();
      const t=clamp(curIndex()+(e.key==='ArrowDown'?1:-1),0,list.length-1);
      to(t);
      const row=dayEl.querySelectorAll('.it')[t]; if(row) row.focus({preventScroll:true});
    }
  }
  let refreshTimer=null;
  function onData(){
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(()=>{
      if(!app||S.legacy||drag) return;
      roomCache.key='';
      if(S.tab==='today') buildToday();
      else if(!['faculty','explore'].includes(S.tab)||!document.activeElement||document.activeElement.tagName!=='INPUT') rerender();
      else paintChrome();
    },150);
  }
  let sig='';
  function tick(){
    if(!app||S.legacy) return;
    if(S.tab==='today'&&dayEl){
      tickLeft();
      const s=list.map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)).join('')+nowMin();
      if(!sig) sig=s;
    }
  }
  function slowTick(){
    if(!app||S.legacy||drag) return;
    if(S.tab==='today'&&dayEl){
      const before=list.map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)).join('');
      const res=dayItems(S.day||homeDay());
      const after=(res.items||[]).map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)).join('');
      if(before!==after){ if(!S.moved) S.at=null; buildToday(); }
    }
  }

  /* ── Launch ─────────────────────────────────────────────────────────── */
  function launch(){
    if(calm()){ lm.dataset.l='off'; return; }
    app.dataset.launch='logo';
    const slow=setTimeout(()=>{ lm.dataset.l='wheel'; },300);
    const glide=()=>{
      clearTimeout(slow);
      const target=stage.querySelector('.dayhd .logo svg')||stage.querySelector('h1');
      const r=lm.getBoundingClientRect(), t=target?target.getBoundingClientRect():{left:20,top:24,width:32,height:32};
      lm.style.setProperty('--lx',(t.left+t.width/2-(r.left+r.width/2))+'px');
      lm.style.setProperty('--ly',(t.top+t.height/2-(r.top+r.height/2))+'px');
      lm.dataset.l='go';
      app.dataset.launch='go';
      setTimeout(()=>{ lm.dataset.l='off'; delete app.dataset.launch; },560);
    };
    // A quick launch still gets the glide.
    setTimeout(glide,180);
  }

  /* ── Mount ──────────────────────────────────────────────────────────── */
  function mount(){
    build();
    html.classList.add('v2');
    html.classList.remove('v2-boot');
    const m=String(location.hash||'').match(/^#\/([a-z]+)/);
    const r=m?m[1]:'today';
    S.tab=TABS.includes(r)||INNER_SCREENS.includes(r)?r:'today';
    if(INNER_SCREENS.includes(S.tab)) S.from=S.tab==='rooms'||S.tab==='exams'?'explore':'explore';
    renderScreen('none');
    if(LEGACY[r]) openLegacy(r,true);
    app.addEventListener('click',onClick);
    app.addEventListener('input',onInput);
    app.addEventListener('keydown',onKey);
    app.addEventListener('pointerdown',()=>app.removeAttribute('data-kb'),true);
    window.addEventListener('hashchange',onHash);
    window.addEventListener('popstate',onHash);
    document.addEventListener('vtable:data',onData);
    document.addEventListener('vtable:account',onData);
    window.addEventListener('resize',()=>{ if(S.tab==='today'){ const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); place(false); paintStrip(); } });
    timers.push(setInterval(tick,1000),setInterval(slowTick,30000));
    if(L.friendsSignedIn()) L.loadFriendServer().then(()=>{ if(S.tab==='today'||S.tab==='friends') rerender(); });
    launch();
  }
  const timers=[];
  function unmount(){
    timers.forEach(clearInterval);
    window.removeEventListener('hashchange',onHash);
    window.removeEventListener('popstate',onHash);
    document.removeEventListener('vtable:data',onData);
    document.removeEventListener('vtable:account',onData);
    if(app) app.remove();
    if(backPill) backPill.remove();
    app=null;
    html.classList.remove('v2','v2-legacy','v2-boot');
  }

  // The server only sends this file to a developer session, but the session
  // reply that app.js keeps may still be on its way. Wait for it.
  function start(){
    if(!L.isDevAccount()){ html.classList.remove('v2-boot'); return; }
    mount();
  }
  try{
    if(L.isDevAccount()) start();
    else Promise.resolve(typeof refreshAuthSession==='function'?refreshAuthSession():null)
      .then(()=>{ try{ start(); }catch(err){ fail(err); } },()=>html.classList.remove('v2-boot'));
  }
  catch(err){ fail(err); }
  function fail(err){
    console.error('New design failed to start, showing the current one:',err);
    try{ unmount(); }catch(e){}
    html.classList.remove('v2','v2-legacy','v2-boot');
  }
})();
