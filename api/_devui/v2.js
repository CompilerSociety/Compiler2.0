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
  // The test account has a class on every day, Sunday too.
  function homeDay(){ const t=today(); return WEEK.includes(t)||(typeof demoAccountActive==='function'&&demoAccountActive())?t:'Monday'; }

  /* ── State ──────────────────────────────────────────────────────────── */
  const S={tab:'today',from:'explore',day:null,at:null,moved:false,anim:'tab',
    dmenu:false,menu:false,fan:false,one:-1,q:'',block:'All',roomOpen:'',teacherQ:'',teacherOpen:-1,copied:-1,
    wk:null,pal:'',confirmRemove:'',sheet:false,ferr:'',f:0,undo:null,shared:false,reBus:false,line:'',pushed:0,
    legacy:'',busy:{}};
  let app,face,stage,dock,nav,ava,dmenuEl,menuEl,shut,msg,scrim,sheet,backPill,lm;
  let dataAt=nowMin();
  let list=[], dayEl=null, drag=null, dragged=0, wheelAt=0, stepPx=64, fresh=true, dockSlot=0, dockLab=['',''], dockText='';
  const tried=new Set(store.get(K.tried,[]));
  const markTried=id=>{ if(!tried.has(id)){ tried.add(id); store.set(K.tried,[...tried]); } };

  /* ── Travel ─────────────────────────────────────────────────────────── */
  const WAYS=[['bus','University bus'],['car','My own car or bike'],['pickup','Someone picks me up'],['hostel','I live in the hostel']];
  function travel(){ const t=store.get(K.travel,null); return WAYS.some(w=>w[0]===t)?t:(L.busPick()?'bus':null); }
  function busInfo(finish){
    if(L.busState()==='unknown') L.ensureBus().then(()=>{ if(S.tab==='today'&&L.busState()==='ready') buildToday(); });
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
      const seat=seatFor(p);
      const isToday=p.date===td, days=Math.round((Date.parse(p.date+'T00:00:00Z')-Date.parse(td+'T00:00:00Z'))/86400000);
      const date=new Date(p.date+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).replace(',','');
      // The big line is the seat once it's out, so the start time moves to the last line.
      const hours=(p.startLabel||p.label||'')+(p.startLabel&&p.endLabel?' – '+p.endLabel:'');
      const last=seat?[isToday?'':date,hours,seat.class?'room '+seat.class:''].filter(Boolean).join(', '):(isToday?'':date+'. ')+'Seating plan isn’t out yet';
      return {kind:'paper',m:i,t:isToday?clk(sm):shortDate(p.date),row:paperName(p),n:paperName(p),k:seat?seat.seat:(p.startLabel||p.label||''),seat:!!seat,
        top:live?'Now':isToday?'Starts in':days===1?'Tomorrow':'In '+days+' days',now:live,rk:seat?seat.seat:'',
        cd:live?{ms:p.end,after:' left'}:isToday?{ms:p.start,after:''}:null,start:p.start,sub:last};
    });
  }
  // Minutes from midnight on campus, `days` from today, as a moment in time.
  function campusMs(min,days=0){ return Date.now()+((days*1440+min)*60-L.nowSeconds())*1000; }
  const DAYNAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  function daysTo(day){ return (DAYNAMES.indexOf(day)-DAYNAMES.indexOf(today())+7)%7; }
  // When the next class that is really on starts, today or on a later day.
  function nextClassMs(k){
    const now=nowMin(), di=DAYNAMES.indexOf(today());
    for(let d=0;d<=7;d++){
      const name=DAYNAMES[(di+d)%7];
      if(!WEEK.includes(name)) continue;
      const c=classRows(k,name).find(r=>!r.cancelled&&(d||r.s>now));
      if(c) return campusMs(c.s,d);
    }
    return null;
  }
  // The right now card always counts to the next thing that matters.
  function countNow(items,k,day){
    const t=items[baseIndex(items)];
    if(!t||t.cd) return items;
    if(t.kind==='paper'){ t.top='Starts in'; t.cd={ms:t.start,after:''}; return items; }
    if(t.kind==='bus'){ t.sub=t.top+', from the main gate.'+t.sub.replace('From the main gate.',''); t.top='Leaves in'; t.cd={ms:campusMs(t.leaves,daysTo(day)),after:''}; return items; }
    if(t.kind==='class'&&!t.cancelled){
      t.cd={ms:campusMs(t.startMin,daysTo(day)),after:''};
      // "Rescheduled" keeps its place at the top, so the count goes below.
      if(t.tag){ t.cd.low=true; t.sub+='. Starts in'; } else t.top='Starts in';
      return items;
    }
    const ms=nextClassMs(k);
    if(ms==null) return items;
    t.cd={ms,after:''};
    if(t.cancelled){ t.cd.low=true; t.sub='Next class in'; } else t.top='Next class in';
    return items;
  }
  function dayItems(day){
    const k=keys();
    if(!k) return {state:'failed'};
    const isToday=day===today();
    // On a Sunday the home day is Monday, and exams still come first.
    if(day===homeDay()){
      const papers=papersState(k);
      if(papers===null) return {state:'loading'};
      if(papers.length){ loadSeats(); return {state:'ready',items:countNow(paperItems(papers),k,day),papers:true}; }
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
        now:isNow,done,cd:isNow?{ms:campusMs(r.e),after:' left'}:null,startMin:r.s,cancelled:r.cancelled,sub:clk(r.s)+' – '+clk(r.e)});
    });
    if(!rows.length) out.push({kind:'none',m:0,t:day.slice(0,3),row:'Day off',n:'No classes',k:'',rk:'',tag:'',top:'Day off',sub:`That’s your whole ${day}.`,now:false});
    const real=rows.filter(r=>!r.cancelled);
    for(let i=0;i+1<real.length;i++){
      const a=real[i], b=real[i+1];
      if(b.s-a.e<40) continue;
      const best=roomsMessage(day)?null:bestRoomFor(day,a.e,b.s);
      const gapNow=now>=a.e&&now<b.s;
      out.push({kind:'gap',m:a.e+.1,t:clk(a.e),row:'Free until '+clk(b.s),n:gapNow?'Free until '+clk(b.s):durWords(b.s-a.e),k:best?best.room:'',rk:'',tag:'',
        top:gapNow?'Next class in':'Free',dot:true,cls:'',gapNow,cd:gapNow?{ms:campusMs(b.s),after:''}:null,done:now>=b.s,sub:best?'Free the longest, until '+clk(best.end):'See which rooms are open'});
    }
    const finish=real.length?Math.max(...real.map(r=>r.e)):0;
    if(finish){
      const how=travel(), wd=day;
      let it={kind:'end',m:finish+.2,t:clk(finish),k:clk(finish),rk:'',tag:'',top:'Done for the day',done:now>=finish+60};
      if(how==='bus'){
        // Once today's classes are over, look for the next bus from now.
        const b=busInfo(now>=finish?Math.max(finish,now-4):finish);
        if(b&&b.leaves!=null){
          it={...it,kind:'bus',t:clk(b.leaves),row:'Bus home',n:'Your bus leaves at',k:clk(b.leaves),top:b.sel.route.name,done:false,leaves:b.leaves,
            sub:b.reach!=null?`From the main gate. It reaches ${b.sel.stop.name} at ${clk(b.reach)}.`:'From the main gate.'};
        }else it={...it,row:'Done for the day',n:'You’re free from',sub:b?'No more buses today.':'Bus times are coming soon.',bus:true};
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
    const items=out.sort((a,b)=>a.m-b.m);
    return {state:'ready',items:day===homeDay()?countNow(items,k,day):items};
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
    if(!L.profile()) return {ini:'G',name:'Guest',sub:''};
    return {ini:L.avatarText?L.avatarText(p):L.initials(p.name),name:p.name||'Student',
      sub:k?[k.dept,k.batch,'section '+k.sec].join(', '):(p.nuid||'')};
  }
  function paintChrome(){
    const inTab=['today','explore','friends'].includes(S.tab);
    const tabOf=inTab?S.tab:(['today','explore','friends'].includes(S.from)?S.from:'explore');
    nav.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-current',b.dataset.v===tabOf?'page':'false'));
    nav.querySelector('.pill').style.transform='translateX('+(['today','explore','friends'].indexOf(tabOf)*100)+'%)';
    const noNav=NO_NAV.includes(S.tab);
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
    const member=signedIn(), test=typeof demoAccountActive==='function'&&demoAccountActive();
    const sw=(a,label,on)=>`<button data-a="${a}" role="switch" aria-checked="${on}">${label}<span class="sw" data-on="${on}"><i></i></span></button>`;
    menuEl.innerHTML=`<div class="who"><p style="font-weight:600">${esc(member?w.name:'Guest')}</p><p class="s mu">${esc(member?w.sub:'Log in for your own day')}</p></div>
      ${member?`<button data-a="courses">My courses</button><button data-a="details">Your details</button><button data-a="notify">Notifications</button>`:''}
      ${sw('dark','Dark mode',dark)}
      ${test?sw('exammode','Exam mode (test)',demoExamMode())+sw('newstudent','Sign in as a new student (test)',!!store.get(NEW_STUDENT_KEY,false)):''}
      ${member?sw('classic','New design (preview)',true):''}
      <button data-a="tour">Show me around</button>
      <div class="sep"></div>
      <button data-a="${member?'logout':'login'}">${member?'Log out':'Log in'}</button>`;
    const k=keys(), cur=S.day||homeDay();
    const days=k?weekDays(k):WEEK.slice(0,5);
    dmenuEl.innerHTML=days.map(d=>`<button data-a="pickday" data-v="${d}"><span style="font-weight:${d===cur?600:400}">${d}</span><span class="s mu">${d===today()?'Today':''}</span></button>`).join('')
      +`<button data-a="wholeweek">Whole week</button>`;
  }
  // The one main action for whatever is in front of you.
  function action(){
    const t=S.tab;
    if(guest()&&(t==='today'||t==='friends')) return ['Log in',()=>go('signin',{},'push')];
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
        case 'paper': return cur.seat?['Find your seat',()=>push('exams',{exTab:1})]:['See all papers',()=>push('exams',{exTab:0})];
        case 'none': return ['See whole week',()=>push('week',{wk:null})];
        default: return ['See whole week',()=>push('week',{wk:null})];
      }
    }
    if(guest()&&(t==='today'||t==='friends')) return ['Log in',()=>go('signin',{},'push')];
    if(t==='friends') return ['Add a friend',openSheet];
    if(t==='bus'){
      const how=travel();
      const asking=!how||S.reBus;
      if(!asking) return ['Change how I travel',()=>{ S.reBus=true; renderScreen('none'); }];
      return how?['Save',()=>{ S.reBus=false; renderScreen('none'); }]:null;
    }
    if(t==='courses') return ['Add a course',()=>push('addcourse')];
    if(t==='confirm') return ['That’s me',()=>{ if(store.get(SETUP_KEY,false)) finishSetup(); else go('setup',{setupStep:0},'push'); }];
    if(t==='setup') return S.setupStep===1?['Show me my day',finishSetup]:travel()?['Next',()=>{ S.setupStep=1; renderScreen('push'); }]:null;
    if(t==='register'){ const r=pickerRun('reg',regDefs()); return r.done&&reg.name.trim()?['Save',saveRegistration]:null; }
    if(t==='manual'){ const r=pickerRun('manual',manualDefs()); return r.done?['Save',saveManual]:null; }
    if(t==='friendnew'){ const r=pickerRun('fnew',friendNewDefs()); return r.done&&(S.fname||'').trim()?['Add friend',saveFriendNew]:null; }
    if(t==='signin') return null;
    return null;
  }
  function parseMin(s){ const m=String(s).match(/(\d{1,2}):(\d{2})/); if(!m) return 0; let h=+m[1]; if(h<8) h+=12; return h*60+ +m[2]; }
  let dockAct=null;
  function dockLabel(text){
    if(text===dockText) return;
    dockText=text;
    dockSlot=1-dockSlot;
    dockLab[dockSlot]=text;
    dock.querySelectorAll('.btn>span').forEach((sp,i)=>{ sp.textContent=dockLab[i]; sp.dataset.on=String(i===dockSlot); sp.setAttribute('aria-hidden',String(i!==dockSlot)); });
  }
  function paintDock(){
    const a=action();
    dockAct=a&&a[1];
    const gone=!a||S.sheet||!!S.undo;
    dock.dataset.gone=String(gone);
    dock.dataset.low=String(S.tab==='credits');
    if(a) dockLabel(a[0]);
    const scr=stage.querySelector('.scr');
    if(scr) scr.classList.toggle('act',!gone);
  }

  /* ── Navigation ─────────────────────────────────────────────────────── */
  const TABS=['today','explore','friends'];
  const INNER_SCREENS=['rooms','bus','events','exams','faculty','week','courses','credits','partner','lookup','addcourse','details','notify','arcade','friendnew'];
  const FLOW=['signin','setup','confirm','register','manual'];
  const NO_NAV=['credits',...FLOW];
  const LEGACY={};
  const ALIAS={profile:'details',timetable:'lookup',freerooms:'rooms',seating:'exams',showup:'exams'};
  function show(tab,extra,anim){
    if(pg) pagerEnd();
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
    // Leaving the sign-in steps undoes the half-finished sign-in, as before.
    if(['confirm','register'].includes(S.tab)){ L.signOut(); S.pushed=0; go('signin',{},'pop'); return; }
    if(S.tab==='manual'&&!signedIn()){ S.pushed=0; go('signin',{},'pop'); return; }
    if(S.pushed>0){ S.pushed--; history.back(); return; }
    const to=S.tab==='credits'&&S.creditsFrom?S.creditsFrom:S.from||'explore';
    setHash(to,true); show(to,{},'pop');
  }
  function onHash(){
    if(tour){ tourPopped=true; tour.end(); }
    if(performance.now()<tourBack) return;
    const m=String(location.hash||'').match(/^#\/([a-z]+)/);
    let r=m?m[1]:'today';
    if(ALIAS[r]) r=ALIAS[r];
    if(S.legacy){
      if(r===S.legacy||(LEGACY[r]&&r===S.legacy)) return;
      if(TABS.includes(r)||INNER_SCREENS.includes(r)){ closeLegacy(true); show(r,{},'pop'); }
      return;
    }
    if(LEGACY[r]){ openLegacy(r,true); return; }
    let t=TABS.includes(r)||INNER_SCREENS.includes(r)||FLOW.includes(r)?r:'today';
    if(!signedIn()&&!S.guest&&!['signin','manual','credits'].includes(t)) t='signin';
    if(t!==S.tab) show(t,{},'pop');
  }

  /* Screens that aren't redesigned yet open the current interface's screen. */
  let legacyWatch=null;
  function openLegacy(what,fromHash,game){
    closeMenus(true);
    html.classList.add('v2-legacy');
    if(what==='arcade'||what==='courses'||what==='game'){
      S.legacy='__overlay';
      const el=document.getElementById(what==='courses'?'m-courses-sheet':'m-arcade');
      if(what==='game') L.playGame(game); else if(what==='arcade') L.openArcade(); else L.openCoursesSheet();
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
    if(pg){ pg.dirty=true; return; }
    dayEl=null;
    const t=S.tab;
    const fn=SCREENS[t]||SCREENS.today;
    stage.innerHTML=fn(anim);
    if(t==='today') afterToday();
    paintChrome();
    const scr=stage.querySelector('.scr');
    if(scr&&S.keepScroll!=null){ scr.scrollTop=S.keepScroll; S.keepScroll=null; }
    if(tour) requestAnimationFrame(()=>{ if(tour) tour.again(); });
  }
  function rerender(){ if(pg){ pg.dirty=true; return; } const scr=stage.querySelector('.scr'); S.keepScroll=scr?scr.scrollTop:null; renderScreen('none'); }
  const scr=(anim,body,cls='')=>`<section class="scr ${anim||'none'} ${cls}">${body}</section>`;

  const SCREENS={};

  /* Today ---------------------------------------------------------------- */
  SCREENS.today=function(anim){
    if(guest()) return guestHTML(anim,'today');
    const day=S.day||homeDay();
    const res=dayItems(day);
    S.dayState=res.state;
    list=res.state==='ready'?res.items:[];
    const pinsHTML=pinStack();
    let body='';
    if(res.state==='loading'){
      body=`<div class="dayst" role="status" aria-label="Loading your day"><div class="soft card" style="width:100%;justify-content:center;gap:16px"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i><i class="bone" style="width:110px"></i></div></div>`;
    }else if(res.state==='failed'){
      body=`<div class="dayst"><p class="nm">We couldn’t find your section</p><p class="mu">Pick your section in settings and your day shows up here.</p><button class="btn q press" data-a="details" style="max-width:280px"><span>Open your details</span></button></div>`;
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
      <span class="big"><span class="st">${t.dot?`<i class="${t.cls||''}"></i>`:''}${esc(t.top)}${t.cd&&!t.cd.low?` <span class="m left" style="font-weight:400"></span>`:''}</span>
        <span><span class="big2">${esc(t.n)}</span>${t.k?`<span class="big3 m">${esc(t.k)}</span>`:''}</span>
        <span class="s mu">${esc(t.sub||'')}${t.cd&&t.cd.low?' <span class="m left"></span>':''}</span></span>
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
  function buildToday(){ if(pg){ pg.dirty=true; return; } if(S.tab!=='today') return; const keep=S.at; renderScreen('none'); if(keep!=null&&S.at===keep) place(false); }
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
    if(day!==homeDay()) return {show:true,back:true};
    if(!navigator.onLine) return {show:true,warn:'You’re offline. This is from '+clk(dataAt)+'.'};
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
      if(!t.cd) return;
      const el=dayEl.querySelectorAll('.it')[i]?.querySelector('.left'); if(!el) return;
      const secs=Math.round((t.cd.ms-Date.now())/1000);
      if(secs<=0){ el.textContent='0:00'+t.cd.after; setTimeout(buildToday,500); return; }
      const d=Math.floor(secs/86400), h=Math.floor(secs%86400/3600), m=Math.floor(secs%3600/60), s=secs%60;
      // Seconds only matter when it's close.
      el.textContent=(d?d+'d '+h+'h':(h?h+':'+pad(m):m)+':'+pad(s))+t.cd.after;
    });
    return cur;
  }
  function dayDown(e){
    if(e.button) return;
    const i=curIndex();
    drag={x:e.clientX,y:e.clientY,p0:i,p:i,on:false,id:e.pointerId,v:0,last:e.clientY,tm:e.timeStamp};
  }
  function dayMove(e){
    const d=drag; if(!d) return;
    const dy=e.clientY-d.y, dx=e.clientX-d.x;
    if(!d.on){
      // Sideways first: that's a swipe to the next tab, not the day moving.
      if(Math.abs(dx)>=8&&Math.abs(dx)>Math.abs(dy)){ drag=null; return; }
      if(Math.abs(dy)<6) return;
      d.on=true; try{ dayEl.setPointerCapture(d.id); }catch(x){}
    }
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
      ['lookup','Any timetable','Another section, or one you want to sit in on','lookup section course timetable week any'],
      ['partner','Project partner','Coming soon','partner project group'],
      ['arcade','Arcade','Compiler Run, for a break','arcade game compiler run flappy duck']
    ].map(([id,n,s,kw])=>({id,n,s,kw,fresh:!tried.has(id)&&id==='bus'&&!how}));
  }
  function tips(){
    const skip=store.get(K.tips,[]);
    const all=[];
    if(tour) return all;
    if(!store.get(TOUR_KEY,false)) all.push(['tour','New around here?','A few quick stops, about half a minute.','Show me around',()=>startTour()]);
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
    if(/^[a-z]{2,4}[- ]?[a-z]\d?$/i.test(q)) hitList.push({n:'Look up '+S.q.trim().toUpperCase(),s:'Any section’s week',go:()=>push('lookup')});
    if(!hitList.length) return `<div class="empty fa"><p class="nm">Nothing matches “${esc(S.q.trim())}”</p><p class="mu">Try a room like C-301, a teacher or “bus”.</p></div>`;
    return hitList.map((h,i)=>`<button class="row ln press" data-a="hit" data-v="${i}"><span class="n">${esc(h.n)}<small>${esc(h.s)}</small></span>${ico(CHEV_RIGHT,16,' class="mu"')}</button>`).join('');
  }
  function openPlace(id){
    push(id);
  }

  /* Free rooms ------------------------------------------------------------ */
  SCREENS.rooms=function(anim){
    const day=today();
    const head=backBtn(S.from==='today'?'Today':'Explore')+'<h1 class="ttl">Free rooms</h1>';
    const m=roomsMessage(day);
    if(m) return scr(anim,head+`<div class="empty fa"><p class="nm">Paused for exams</p><p class="mu">${esc(m)}</p></div>`);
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
    // A picked block is grouped by floor, in the building's own order.
    const floorOf={};
    let order=[];
    if(S.block!=='All'){
      const fl=(typeof BLOCK_FLOORS!=='undefined'&&BLOCK_FLOORS[S.block])||{};
      order=typeof sortFloorKeys==='function'?sortFloorKeys(Object.keys(fl)):Object.keys(fl);
      order.forEach(f=>(fl[f]||[]).forEach(r=>{ if(!(r in floorOf)) floorOf[r]=f; }));
      rows.sort((x,y)=>order.indexOf(floorOf[x.room])-order.indexOf(floorOf[y.room]));
    }
    let lastFloor=null;
    const items=rows.map(r=>{
      const open=S.roomOpen===r.room;
      let head='';
      if(S.block!=='All'&&floorOf[r.room]!==lastFloor){ lastFloor=floorOf[r.room]; head=`<h2 style="margin-top:20px">${esc(lastFloor==='0'?'Ground floor':lastFloor==='Labs'?'Labs':isNaN(lastFloor)?lastFloor:'Floor '+lastFloor)}</h2>`; }
      const when=r.free===true?(r.until==null?'Free all day':'Until '+clk(r.until)):r.free===false?(r.until==null?'In use all day':'In use until '+clk(r.until)):'';
      const slots=r.slots.map(x=>`<span class="s" style="display:flex;justify-content:space-between;gap:8px"><span class="m mu">${clk(x.s)}</span><span style="font-weight:${x.busy?400:600};color:${x.busy?'var(--vt-quiet)':'var(--vt-ink)'}">${x.busy?'In use':'Free'}</span></span>`).join('');
      return head+`<div class="ln"><button class="row press" data-a="room" data-v="${esc(r.room)}" aria-expanded="${open}"><span class="m" style="min-width:64px">${esc(r.room)}</span><span style="flex:1;color:${r.free===false?'var(--vt-quiet)':'var(--vt-ink)'}">${esc(when)}</span>${r.free===true?'<span class="st"><i></i>Free</span>':''}${ico(CHEV_DOWN,18,' class="cv"')}</button>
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
  SCREENS.partner=anim=>{ const g=S.soonGame; S.soonGame=''; return scr(anim,backBtn(g?'Arcade':'Explore')+`<div class="empty" style="margin-top:160px"><h1>${g?esc(g):'Project partner'}</h1><p class="mu" style="margin-top:6px">${g?'Coming soon.':'Soon you’ll find classmates for your course projects here.'}</p></div>`); };

  /* Exams ----------------------------------------------------------------- */
  let showups=null, showupState='idle';
  function loadShowups(){
    if(showupState!=='idle'||typeof loadShowupScheduleData!=='function') return;
    showupState='loading';
    loadShowupScheduleData().then(()=>{ showupState='done'; try{ showups=showupsForMyCourses().rows||[]; }catch(e){ showups=[]; } })
      .catch(()=>{ showupState='failed'; }).then(()=>{ if(S.tab==='exams') rerender(); });
  }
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
    const row=(c,i)=>`<div class="row ln fa"><span class="n">${esc(c.name)}<small>${esc(secName({program:c.dept,batch:c.batch,section:c.section}))}</small></span><button class="chip press" data-a="drop" data-v="${i}" aria-label="Remove ${esc(c.name)}">Remove</button></div>`;
    const own=cs.map((c,i)=>[c,i]).filter(([c])=>c.isDefault), added=cs.map((c,i)=>[c,i]).filter(([c])=>!c.isDefault);
    const body=cs.length?own.map(([c,i])=>row(c,i)).join('')+(added.length?'<h2 style="margin-top:24px">Added</h2>'+added.map(([c,i])=>row(c,i)).join(''):'')
      :`<div class="empty"><p class="nm">No courses yet</p><p class="mu">Add a course and it shows up in your day.</p></div>`;
    return scr(anim,backBtn(backName())+`<h1 class="ttl">My courses</h1><p class="mu lede">These make up your day.</p>${body}`);
  };

  /* Credits --------------------------------------------------------------- */
  SCREENS.credits=function(anim){
    const run=(n,w,o,cls='run')=>`<path class="${cls}" d="${OUTER}" pathLength="100" style="--n:${n};stroke-width:${w};opacity:${o}"/>`;
    let trail=''; for(let i=0;i<24;i++){ const n=(30-i*1.25).toFixed(2); trail+=run(n,.8,(.03+i*.0083).toFixed(3)); }
    // The glow is built from wider, fainter strokes instead of blur filters:
    // phones clip and pixelate SVG blur, which gave the light hard edges.
    const soft=(n,w,o,spread)=>spread.map(([dw,k])=>run(n,(w+dw).toFixed(2),(o*k).toFixed(3))).join('');
    const UNDER=[[-2,.5],[0,.32],[2,.2],[4.5,.11],[7,.05]], GLOW=[[0,.7],[.8,.35],[1.8,.16]];
    const led=`<svg class="led" viewBox="0 0 100 100" aria-hidden="true"><g class="under">${[26,21.67,17.33,13,8.67,4.33].map(n=>soft(n,3,.2,UNDER)).join('')}</g><path class="base" d="${OUTER}"/><g class="glow">${soft(24,1.8,.2,GLOW)}${soft(17,2,.25,GLOW)}${soft(10,2.2,.35,GLOW)}${soft(5,2.4,.5,GLOW)}</g>${trail}${run(.1,.8,1,'run tip')}</svg>`;
    return scr(anim,`<div class="credw">${backBtn(S.creditsFrom==='explore'?'Explore':'Today')}<div class="credm"><h1 style="position:relative;z-index:1;font-weight:700;margin-bottom:40px">Made with love by</h1>
      <div class="credn">${led}${CREW.map(n=>`<p>${esc(n)}</p>`).join('')}</div></div>
      <a class="insta" href="https://www.instagram.com/compilersociety/" target="_blank" rel="noopener">Find us on Instagram</a></div>`,'cred');
  };

  /* Friends --------------------------------------------------------------- */
  SCREENS.friends=function(anim){
    if(guest()) return guestHTML(anim,'friends');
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
      const asked=pending.has(f.nuid);
      return `<div class="ln"><button class="row press" style="gap:12px" data-a="pal" data-v="${esc(f.nuid)}" aria-expanded="${open}"><span class="sm" style="background:${c[0]};color:${c[1]}">${esc(L.initials(f.name))}</span><span class="n">${esc(f.name)}</span>${asked?'<span class="st"><i></i>Request sent</span>':st.free?'<span class="st"><i></i>Free</span>':`<span class="s mu">${esc(st.word)}</span>`}</button>
        <div class="fold" data-open="${open}"><div>${open?`<div style="padding:0 0 18px 48px"><div class="fd"><span>Now</span><span>${esc(st.now)}</span><span>Next</span><span>${esc(st.next)}</span><span>Section</span><span>${esc(st.sec)}</span></div>
          ${state?`<p class="s mu" style="margin-top:10px">${esc(state)}</p>`:''}
          ${S.pinErr&&open?`<p class="note fa" role="status" style="margin:14px 0 0">${WARN}${esc(S.pinErr)}</p>`:''}
          ${conf?`<p class="s" style="margin-top:14px">Remove ${esc(firstName(f.name))}? ${accepted.has(f.nuid)?'You’ll both stop seeing each other’s courses.':'They’ll leave your list.'}</p><div class="chips" style="margin-top:10px"><button class="chip press" aria-pressed="true" data-a="fremoveyes" data-v="${esc(f.nuid)}">Remove ${esc(firstName(f.name))}</button><button class="chip press" data-a="fremoveno">Keep</button></div>`
          :`<div class="chips" style="margin-top:14px"><button class="chip press" data-a="pin" data-v="${esc(f.nuid)}">${on?'Unpin':'Pin to Today'}</button><button class="chip press" data-a="fweek" data-v="${esc(f.nuid)}">Their week</button>${asked?`<button class="chip press" data-a="cancelreq" data-v="${esc(f.nuid)}">Cancel request</button>`:''}<button class="chip press" data-a="fremove" data-v="${esc(f.nuid)}">Remove</button></div>`}
          ${S.ferrRow&&open?`<p class="note" role="status">${WARN}${esc(S.ferrRow)}</p>`:''}</div>`:''}</div></div></div>`;
    };
    const inc=(fs.incoming||[]);
    const pinned=fl.filter(f=>pinIds.includes(f.nuid)).sort((a,b)=>pinIds.indexOf(a.nuid)-pinIds.indexOf(b.nuid));
    const others=fl.filter(f=>!pinIds.includes(f.nuid));
    let body=`<p class="s mu">${pinned.length} of 5 pinned to the top of Today.</p>`;
    if(fs.error) body+=`<p class="note">${WARN}${esc(fs.error)}</p>`;
    if(err) body+=`<p class="note">${WARN}${esc(err)}</p>`;
    const incShown=inc.filter(r=>!S.declining||S.declining!==r.nuid);
    if(incShown.length) body=`<h2 style="margin-top:4px">Wants to be friends</h2>`+incShown.map(r=>{ const c=avColor(r.nuid); return `<div class="row ln fa" style="gap:12px"><span class="sm" style="background:${c[0]};color:${c[1]}">${esc(L.initials(r.name||r.nuid))}</span><span class="n">${esc(r.name||r.nuid)}<small class="m">${esc(r.nuid)}</small></span><button class="chip press" aria-pressed="true" data-a="accept" data-v="${esc(r.nuid)}">Accept</button><button class="tbtn press mu" style="width:auto;padding:0 8px" data-a="decline" data-v="${esc(r.nuid)}">Decline</button></div>`; }).join('')+`<div style="height:16px"></div>`+body;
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
    const input=sheet.querySelector('#v2-fid'); const val=input?input.value:''; const had=input&&document.activeElement===input;
    sheet.innerHTML=sheetHTML();
    const ni=sheet.querySelector('#v2-fid'); if(ni){ ni.value=val; if(had) ni.focus({preventScroll:true}); }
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
    if(L.isOwnFriendId(nuid)){
      const [a,b]=L.selfFriendQuote();
      S.ferr=''; S.f=0; paintSheet();
      const n=sheet.querySelector('#v2-frn');
      if(n) n.innerHTML=`<span style="display:block;text-align:center;width:100%"><span lang="ur-Latn" style="display:block;white-space:pre-line">${esc(a)}</span><span lang="ur" dir="rtl" style="display:block;white-space:pre-line;margin-top:6px">${esc(b)}</span></span>`;
      return;
    }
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
      if(!student){
        clearTimeout(slow); closeSheet();
        S.newId=nuid; S.fname=''; S.fnewErr=''; delete PK.fnew;
        push('friendnew'); return;
      }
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

  /* ── The picker ──────────────────────────────────────────────────────
     DESIGN.md: asks one thing at a time, starts from a good guess, clears what
     comes after when an earlier answer changes, and folds into one line once
     it's done. `defs` is a list of steps; each step's options are worked out
     from the answers before it. */
  const PK={};
  function pk(id,seed){
    if(!PK[id]) PK[id]={v:{...(seed||{})},open:null};
    return PK[id];
  }
  function pickerRun(id,defs,seed){
    const st=pk(id,seed);
    const steps=[];
    let done=true;
    for(const d of defs){
      const opts=d.opts(st.v)||[];
      if(st.v[d.key]!=null&&!opts.some(o=>o.v===st.v[d.key])) delete st.v[d.key];
      if(d.auto&&opts.length===1&&st.v[d.key]==null) st.v[d.key]=opts[0].v;
      steps.push({...d,options:opts,value:st.v[d.key]});
      if(st.v[d.key]==null){ done=false; break; }
    }
    return {st,steps,done,values:st.v};
  }
  function pickerHTML(id,run,summary,empty){
    const {st,steps,done}=run;
    if(done&&st.open==null&&summary){
      return `<div class="optb fa"><button class="opt press" data-a="pkopen" data-v="${id}|${steps[steps.length-1].key}" aria-expanded="false"><span class="s mu" style="min-width:64px">${esc(summary.label)}</span><span class="n" style="flex:1;font-weight:500">${esc(summary.text)}</span>${ico(CHEV_DOWN,18,' class="cv"')}</button></div>`;
    }
    const firstOpen=steps.find(s=>s.value==null);
    return steps.map(s=>{
      const open=st.open===s.key||(!st.open&&s===firstOpen);
      const label=s.fmt?s.fmt(s.value):s.value;
      const opts=s.options.length?`<div class="chips">${s.options.map(o=>`<button class="chip on-bg press" data-a="pk" data-v="${id}|${s.key}|${esc(o.v)}" aria-pressed="${o.v===s.value}">${esc(o.n)}</button>`).join('')}</div>`
        :`<p class="s mu">${esc(s.empty||empty||'Nothing to pick here yet.')}</p>`;
      return `<div class="optb fa"><button class="opt press" data-a="pkopen" data-v="${id}|${s.key}" aria-expanded="${open}"><span class="s mu" style="min-width:64px">${esc(s.label)}</span><span class="n" style="flex:1;font-weight:500">${esc(label==null?'':label)}</span>${ico(CHEV_DOWN,18,' class="cv"')}</button>
        <div class="fold" data-open="${open}"><div><div style="padding:4px 20px 20px">${opts}</div></div></div></div>`;
    }).join('');
  }
  function pickerPick(id,key,value,defs){
    const st=pk(id); const i=defs.findIndex(d=>d.key===key);
    if(i<0) return;
    st.v[key]=value;
    defs.slice(i+1).forEach(d=>{ delete st.v[d.key]; });
    st.open=null;
  }
  const sortSec=list=>list.filter(x=>x!==ALL_SECTIONS).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const SCHOOLS=[['computing','Computing'],['engineering','Engineering'],['business','Business']];
  function ttOf(school){ try{ return L.ttFor(school)||{}; }catch(e){ return {}; } }
  // School, program, batch and section, from the timetables the app already has.
  function sectionDefs(opts={}){
    const schools=opts.schools||SCHOOLS;
    const defs=[];
    if(!opts.noSchool) defs.push({key:'school',label:'School',auto:true,fmt:v=>(schools.find(s=>s[0]===v)||[])[1]||v,
      opts:()=>schools.map(([v,n])=>({v,n}))});
    const sch=v=>opts.noSchool?(opts.school||'computing'):v.school;
    defs.push({key:'program',label:'Program',opts:v=>Object.keys(ttOf(sch(v))).sort().map(p=>({v:p,n:p})),empty:'Still loading this school’s timetable.'});
    if(!opts.fixedBatch) defs.push({key:'batch',label:'Batch',fmt:b=>b==='REPEAT'?'Repeat':b,
      opts:v=>Object.keys(ttOf(sch(v))[v.program]||{}).sort().map(b=>({v:b,n:b==='REPEAT'?'Repeat':b}))});
    defs.push({key:'section',label:'Section',opts:v=>sortSec(Object.keys((ttOf(sch(v))[v.program]||{})[opts.fixedBatch||v.batch]||{})).map(x=>({v:x,n:x}))});
    return defs;
  }
  const secName=v=>`${String(v.program||'').replace(/^BS\s*\(?/,'BS ').replace(/\)$/,'')} ${v.batch||''}${v.section?'-'+v.section:''}`.trim();
  function ownSeed(){
    const k=keys(); const p=L.profile()||{};
    if(!k) return {school:'computing'};
    return {school:p.school||'computing',program:k.dept,batch:k.batch};
  }

  /* ── Signed out: sign in, the emailed code, guests ──────────────────── */
  const auth={nu:'',code:'',pending:null,b:'idle',err:'',err2:'',note:'',hint:''};
  function signedIn(){ return !!L.profile(); }
  function guest(){ return !!S.guest&&!signedIn(); }
  function restorePending(){
    try{
      const p=typeof readAuthPending==='function'?readAuthPending():null;
      if(p&&p.nuid&&!auth.pending){ auth.pending=p; auth.nu=p.nuid; auth.note='Enter the code from your email.'; }
    }catch(e){}
  }
  SCREENS.signin=function(anim){
    restorePending();
    const hasCode=!!auth.pending, b=auth.b;
    const lab=[['idle',hasCode?'Verify':'Continue'],['busy',RING+(hasCode?'Checking the code':'Sending your code')],['bad',RETRY+'Try again']];
    return `<section class="scr ${anim||'none'}" style="padding:calc(120px + var(--sat)) 20px calc(32px + var(--sab));text-align:center">
      <button class="press" data-a="credits" aria-label="Compiler Society" style="display:block;width:64px;height:64px;margin:0 auto">${LOGO(64)}</button>
      <h1 style="margin-top:24px">Stop wandering FAST.</h1><p class="mu" style="margin:6px 0 32px">Classes, rooms, buses and events, in one day.</p>
      <div style="text-align:left"><label class="lab" for="v2-nid">NU ID</label><div class="fld"><input id="v2-nid" class="m" data-in="nu" placeholder="25i-1234" value="${esc(auth.nu)}" autocomplete="username" autocapitalize="characters" spellcheck="false" aria-describedby="v2-nidn"${hasCode?' readonly':''}></div>
        <p id="v2-nidn" class="note" role="status">${auth.err?WARN+esc(auth.err):esc(auth.hint)}</p>
        <div class="fold" data-open="${hasCode}"><div>${hasCode?`<label class="lab" for="v2-cd">Code from your email</label><div class="fld"><input id="v2-cd" class="m" data-in="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="6" value="${esc(auth.code)}"></div>
          <p class="note" role="status">${auth.err2?WARN+`<span>${esc(auth.err2)}</span>`:`<span class="mu">${esc(auth.note)}</span>`}</p>`:''}</div></div></div>
      <button class="btn press" data-a="signin" aria-live="polite">${lab.map(([k,t])=>`<span data-on="${b===k}" aria-hidden="${b!==k}">${t}</span>`).join('')}</button>
      ${hasCode?`<button class="btn q press" style="margin-top:12px" data-a="resend"><span>Send it again</span></button><button class="tbtn press" style="margin-top:8px;color:var(--vt-link)" data-a="otherid">Use a different NU ID</button>`
        :`<button class="btn q press" style="margin-top:12px" data-a="asguest"><span>Look around first</span></button><button class="tbtn press" style="margin-top:8px;color:var(--vt-link)" data-a="fse">I’m in FSE</button>`}
    </section>`;
  };
  function paintSignin(){ if(S.tab==='signin'){ const f=document.activeElement&&document.activeElement.id; renderScreen('none'); if(f){ const el=document.getElementById(f); if(el){ el.focus(); try{ el.setSelectionRange(el.value.length,el.value.length); }catch(e){} } } } }
  let authSlow=null;
  function authBusy(on){
    clearTimeout(authSlow);
    if(on) authSlow=setTimeout(()=>{ auth.b='busy'; paintSignin(); },300);
  }
  async function doSignIn(){
    if(auth.b==='busy'||auth.lock) return;
    const input=document.getElementById('v2-nid');
    if(input) auth.nu=input.value;
    if(auth.pending){
      const ci=document.getElementById('v2-cd'); if(ci) auth.code=ci.value.replace(/\D/g,'');
      if(!/^\d{4,6}$/.test(auth.code)){ auth.err2='It’s the 6 digits from the email.'; paintSignin(); return; }
      auth.lock=true; auth.err2=''; authBusy(true);
      let stage='verify';
      try{
        await verifyAuthCode(auth.pending,auth.code);
        stage='profile';
        const nuid=auth.pending.nuid;
        auth.pending=null; auth.code='';
        await finishSignIn(nuid);
      }catch(e){
        if(stage==='verify'&&e&&e.restart){ auth.pending=null; auth.code=''; auth.err=e.message||'That code has expired. Request a new one.'; }
        else auth.err2=stage==='verify'?(e.message||'That code isn’t right. Check the newest email.'):'You’re signed in, but your details didn’t load. Press Verify again.';
        auth.b='idle';
      }finally{ auth.lock=false; authBusy(false); if(S.tab==='signin'){ if(auth.b==='busy') auth.b='idle'; paintSignin(); } }
      return;
    }
    const bad=typeof validateNuid==='function'?validateNuid(auth.nu):null;
    if(bad){ auth.err='Enter it like 25i-1234.'; paintSignin(); return; }
    const nuid=typeof formatNuid==='function'?formatNuid(auth.nu):auth.nu.trim().toUpperCase();
    auth.nu=nuid; auth.err=''; auth.hint=''; auth.lock=true; authBusy(true);
    try{
      const account=await refreshAuthSession();
      if(account&&String(account.nuid||'').toUpperCase()===nuid){ await finishSignIn(nuid); return; }
      const res=await requestAuthCode(nuid);
      auth.pending=res.pending; auth.note=res.message||'We emailed it to your university address.'; auth.b='idle';
    }catch(e){
      auth.b='bad';
      auth.err=!navigator.onLine?'You’re offline, so we couldn’t check.':(e.message||'We couldn’t send the code.');
    }finally{
      auth.lock=false; authBusy(false); if(auth.b==='busy') auth.b='idle';
      paintSignin();
      setTimeout(()=>{ const c=document.getElementById('v2-cd'); if(c) c.focus({preventScroll:true}); },260);
    }
  }
  async function resendCode(){
    if(!auth.pending||auth.lock) return;
    auth.lock=true; auth.err2='';
    try{ const res=await requestAuthCode(auth.pending.nuid); auth.pending=res.pending; auth.note=res.message||'Sent again.'; }
    catch(e){ auth.err2=e.message||'We couldn’t send it again.'; }
    finally{ auth.lock=false; paintSignin(); }
  }
  const NEW_STUDENT_KEY='vtable_demo_newstudent';
  async function finishSignIn(nuid){
    const account=await refreshAuthSession();
    if(!account||String(account.nuid||'').trim().toUpperCase()!==nuid) throw new Error('Your session couldn’t be checked. Try again.');
    // Someone else signed in on this phone: the preview is only for developers.
    if(!account.dev){ location.reload(); return; }
    S.guest=false;
    const testNew=account.demo===true&&store.get(NEW_STUDENT_KEY,false);
    const saved=account.saved&&account.saved.profile;
    if(saved&&saved.department&&!testNew){
      try{ seedProfileSchedulePrefs(L.profile(),true); }catch(e){}
      L.setSkipped(false); go('confirm',{},'push'); return;
    }
    const match=testNew?null:account.student;
    if(!match){ reg.nuid=nuid; reg.name=''; delete PK.reg; go('register',{},'push'); return; }
    const p=parseProfileFromStudent(match);
    const local=L.profile();
    if(local&&String(local.nuid||'').trim().toUpperCase()===nuid){
      ['courses','courseRemoved','coursePrefsRevision'].forEach(k=>{ if(local[k]!==undefined) p[k]=local[k]; });
    }
    setProfileCookie(p);
    try{ seedProfileSchedulePrefs(p,true); }catch(e){}
    L.setSkipped(false);
    go('confirm',{},'push');
  }

  /* Is this you? --------------------------------------------------------- */
  function sectionFold(id){
    const p=L.profile()||{};
    const secs=(()=>{ try{ return L.availableSectionsForProfile(p); }catch(e){ return []; } })();
    const open=!!S.secOpen;
    return `<div class="optb"><button class="opt press" data-a="secopen" aria-expanded="${open}"><span class="s mu" style="min-width:64px">Section</span><span class="n" style="flex:1;font-weight:500">${esc(p.section||'')}</span>${ico(CHEV_DOWN,18,' class="cv"')}</button>
      <div class="fold" data-open="${open}"><div><div style="padding:4px 20px 20px">${secs.length?`<div class="chips">${secs.map(x=>`<button class="chip on-bg press" data-a="setsec" data-v="${esc(x)}" aria-pressed="${x===p.section}">${esc(x)}</button>`).join('')}</div>`:'<p class="s mu">Sections can’t be changed right now.</p>'}</div></div></div></div>`;
  }
  const kv=(l,v,m)=>`<div class="kv"><span class="s mu" style="min-width:64px">${esc(l)}</span><span class="${m?'m':''}" style="min-width:0;overflow-wrap:anywhere">${esc(v||'—')}</span></div>`;
  SCREENS.confirm=function(anim){
    const p=L.profile()||{};
    const batch=typeof profileFullBatch==='function'?profileFullBatch(p):p.batch;
    return scr(anim,backBtn('Back')+`<h1 class="ttl">Is this you?</h1><p class="mu lede">From the university’s list.</p>
      <div class="optb" style="margin-top:16px">${kv('Name',p.name)}${kv('Program',p.department)}${kv('Batch',batch)}</div>
      ${sectionFold('confirm')}
      ${bellRow('Tell me when a class changes','Cancelled or rescheduled')}`);
  };
  /* Notifications: the switch only turns on once the phone says yes. */
  const bell={on:null,busy:false,msg:''};
  function readBell(){
    if(typeof pushAlertsActive!=='function'){ bell.on=false; return; }
    Promise.resolve(pushAlertsActive()).then(on=>{ const ch=on!==bell.on; bell.on=!!on; if(ch&&['confirm','notify'].includes(S.tab)) rerender(); }).catch(()=>{});
  }
  function bellBlocked(){ try{ return typeof Notification!=='undefined'&&Notification.permission==='denied'; }catch(e){ return false; } }
  function bellSub(){
    if(bell.busy) return 'Asking your phone';
    if(bell.msg) return bell.msg;
    if(bellBlocked()) return 'Your browser is blocking them. Allow notifications for vtable.site in the browser’s site settings, then try again.';
    return bell.on?'On for this phone':'Off';
  }
  function bellRow(title,sub){
    if(bell.on==null) readBell();
    const on=!!bell.on;
    return `<button class="optb press" style="display:flex;align-items:center;gap:12px;width:100%;min-height:60px;padding:12px 20px" data-a="bell" role="switch" aria-checked="${on}"${bell.busy?' aria-busy="true"':''}>
      <span class="n" style="flex:1;font-weight:500">${esc(title)}<small aria-live="polite" style="display:block;font:var(--vt-text-small);color:var(--vt-quiet);font-weight:400">${esc(bell.busy||bell.msg||bellBlocked()||bell.on?bellSub():sub)}</small></span><span class="sw" data-on="${on}"><i></i></span></button>`;
  }
  async function flipBell(){
    if(bell.busy) return;
    const want=!bell.on;
    bell.busy=true; bell.msg=''; rerender();
    window.onPushStatus=m=>{ if(m&&!/^✓|^Notifications are off/.test(m)) bell.msg=m; };
    try{ if(want){ if(typeof enableSeatAlerts==='function') await enableSeatAlerts(); } else if(typeof disableSeatAlerts==='function') await disableSeatAlerts(); }
    catch(e){ bell.msg=e&&e.message||'That didn’t work. Try again.'; }
    try{ bell.on=typeof pushAlertsActive==='function'?!!(await pushAlertsActive()):false; }catch(e){}
    if(want&&!bell.on&&!bell.msg) bell.msg=bellBlocked()?'':'Your phone didn’t allow it.';
    bell.busy=false; rerender();
  }
  SCREENS.notify=function(anim){
    if(bell.on==null) readBell();
    const on=!!bell.on;
    const prefs=(()=>{ try{ return readNotifPrefs(); }catch(e){ return {}; } })();
    const cats=(typeof NOTIFICATION_CATEGORIES!=='undefined'?NOTIFICATION_CATEGORIES:[]).filter(c=>!c.dead);
    return scr(anim,backBtn('Back')+`<h1 class="ttl">Notifications</h1><div style="margin-top:16px">${bellRow('Notifications','Off')}</div>
      <div class="dim" data-dim="${!on}" style="transition:opacity var(--vt-normal);opacity:${on?1:.4}"><h2 style="margin-top:16px">Tell me about</h2>
      ${cats.map(c=>{ const v=on&&!!prefs[c.key]; return `<button class="row ln press" data-a="pref" data-v="${c.key}" role="switch" aria-checked="${v}"${on?'':' aria-disabled="true"'}><span class="n">${esc(c.label)}<small>${esc(c.help)}</small></span><span class="sw" data-on="${v}"><i></i></span></button>`; }).join('')}</div>`);
  };

  /* New student, not on the roster ---------------------------------------- */
  const reg={nuid:'',name:''};
  // The test account's 69 isn't a real intake, so it rehearses as batch 2025.
  function regBatch(){ return typeof demoAccountActive==='function'&&demoAccountActive()?'25':String(reg.nuid).slice(0,2); }
  function regDefs(){
    const full='20'+regBatch();
    const progs=[];
    [['computing',ttOf('computing')],['business',ttOf('business')]].forEach(([school,src])=>Object.keys(src).forEach(p=>{
      if(src[p]&&src[p][full]&&!progs.some(x=>x.v===p)) progs.push({v:p,n:p,school});
    }));
    return [{key:'program',label:'Program',opts:()=>progs,empty:'No timetable is published for your batch yet.'},
      {key:'section',label:'Section',opts:v=>{ const pr=progs.find(x=>x.v===v.program); return pr?sortSec(Object.keys(ttOf(pr.school)[v.program][full]||{})).map(x=>({v:x,n:x})):[]; }}];
  }
  SCREENS.register=function(anim){
    const full='20'+regBatch();
    const run=pickerRun('reg',regDefs());
    return scr(anim,backBtn('Back')+`<h1 class="ttl">Welcome to FAST</h1><p class="mu lede">${esc(reg.nuid)} isn’t on the university’s list yet, so tell us two things. You’re batch ${esc(full)}.</p>
      <label class="lab" for="v2-nm" style="margin-top:16px">Your name</label><div class="fld" style="margin-bottom:16px"><input id="v2-nm" data-in="regname" autocomplete="name" value="${esc(reg.name)}"></div>
      ${pickerHTML('reg',run,{label:'Section',text:secName({...run.values,batch:full})})}
      ${S.regErr?`<p class="note">${WARN}${esc(S.regErr)}</p>`:''}`);
  };
  function saveRegistration(){
    const run=pickerRun('reg',regDefs());
    if(!reg.name.trim()||!run.done) return;
    const prog=regDefs()[0].opts().find(x=>x.v===run.values.program);
    const p={nuid:reg.nuid,name:reg.name.trim(),department:run.values.program,batch:regBatch(),section:run.values.section};
    if(prog&&prog.school==='business') p.school='business';
    setProfileCookie(p);
    // The test account rehearses this screen; it must not add itself to the directory.
    const test=typeof demoAccountActive==='function'&&demoAccountActive();
    if(!test&&typeof publishProfileToRoster==='function') publishProfileToRoster(p);
    try{ seedProfileSchedulePrefs(p,true); }catch(e){}
    L.setSkipped(false);
    if(test) store.set(NEW_STUDENT_KEY,false);
    go('setup',{setupStep:0},'push');
  }

  /* FSE: section only, kept on this phone ---------------------------------- */
  function manualDefs(){ return sectionDefs({schools:[['engineering','Engineering']]}); }
  SCREENS.manual=function(anim){
    const run=pickerRun('manual',manualDefs(),{school:'engineering'});
    return scr(anim,backBtn('Back')+`<h1 class="ttl">Find your section</h1><p class="mu lede">Engineering isn’t on the university’s list yet. What you pick stays on this phone.</p>
      <div style="margin-top:16px">${pickerHTML('manual',run,{label:'Section',text:secName(run.values)})}</div>`);
  };
  function saveManual(){
    const run=pickerRun('manual',manualDefs());
    if(!run.done) return;
    const v=run.values;
    setProfileCookie({name:'',nuid:'',department:v.program,batch:v.batch,section:v.section,school:'engineering',manual:true});
    L.setSkipped(false); S.guest=false;
    go('setup',{setupStep:0},'push');
  }

  /* First launch: how you get home (interests wait for events). ------------- */
  const SETUP_KEY='vtable_setup_done';
  // Step 2: what you're into. Kept on this phone; events use it once they open.
  const INTEREST_KEY='vtable_interests';
  const LIKES=['Coding and tech','Sports','Music and arts','Jobs and careers'];
  function setupHead(n){ return `<div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:44px;margin-bottom:36px"><span></span><span class="s mu">${n} of 2</span><button class="tbtn press" style="justify-self:end;width:auto;padding:0 4px" data-a="setupskip">Skip</button></div>`; }
  SCREENS.setup=function(anim){
    const how=travel();
    const p=L.profile()||{};
    if(S.setupStep===1){
      const likes=store.get(INTEREST_KEY,[]);
      return scr(anim,setupHead(2)+`<div style="text-align:center;margin-bottom:28px"><h1>What are you into?</h1><p class="mu" style="margin-top:6px">When society events open, we’ll add matching ones to your day. You can remove any of them.</p></div>
        ${LIKES.map(n=>{ const on=likes.includes(n); return `<div class="optb"><button class="opt press" data-a="like" data-v="${esc(n)}" aria-pressed="${on}"><span class="n" style="font-weight:500;flex:1">${esc(n)}</span><span class="tick" data-on="${on}">${ico(TICK,14,' stroke-width="3"')}</span></button></div>`; }).join('')}`);
    }
    return scr(anim,`<div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:44px;margin-bottom:36px"><span></span><span class="s mu">1 of 2</span><button class="tbtn press" style="justify-self:end;width:auto;padding:0 4px" data-a="setupskip">Skip</button></div>
      <div style="text-align:center;margin-bottom:28px"><h1>How do you get home?</h1><p class="mu" style="margin-top:6px">Your timetable is ready${p.name?', '+esc(firstName(p.name)):''}. We’ll plan the end of your day around this.</p></div>
      ${WAYS.map(([id,n])=>{ const on=how===id; return `<div class="optb"><button class="opt press" data-a="way" data-v="${id}" aria-pressed="${on}"><span class="n" style="font-weight:500;flex:1">${esc(n)}</span><span class="tick" data-on="${on}">${ico(TICK,14,' stroke-width="3"')}</span></button>${id==='bus'?`<div class="fold" data-open="${on}"><div>${on?busPicker():''}</div></div>`:''}</div>`; }).join('')}`);
  };
  function finishSetup(){ S.setupStep=0; store.set(SETUP_KEY,true); S.day=null; S.at=null; S.moved=false; S.pushed=0; go('today',{},'tab'); if(!store.get(TOUR_KEY,false)) setTimeout(()=>{ if(app&&S.tab==='today'&&signedIn()) startTour(); },700); }

  /* Guests: Today and Friends say what they're for. ------------------------ */
  function guestHTML(anim,tab){
    const t=tab==='today'?['Today','Your day goes here','Log in once, and VTable opens on the class you’re in.']:['Friends','See when friends are free','Log in to add friends and compare weeks.'];
    return scr(anim,`<div class="hd"><h1>${t[0]}</h1></div>
      <div aria-hidden="true" style="margin-top:12px;opacity:.6"><div class="gh" style="height:236px;border-radius:var(--vt-r-card);background:var(--vt-sunk);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px">${[90,150,110].map(w=>`<i style="display:block;height:12px;width:${w}px;border-radius:99px;background:var(--vt-deep)"></i>`).join('')}</div>
        ${[0,1].map(()=>`<div style="display:flex;align-items:center;gap:16px;height:60px;padding:0 4px">${[44,160].map(w=>`<i style="display:block;height:12px;width:${w}px;border-radius:99px;background:var(--vt-deep)"></i>`).join('')}</div>`).join('')}</div>
      <div style="text-align:center;margin-top:24px"><p class="nm">${t[1]}</p><p class="mu" style="margin-top:4px">${t[2]}</p></div>`);
  }

  /* Any timetable (replaces the Lookup tab) -------------------------------- */
  function lookupDefs(){ return sectionDefs(); }
  SCREENS.lookup=function(anim){
    const run=pickerRun('lookup',lookupDefs(),ownSeed());
    const v=run.values;
    let body='';
    if(run.done){
      const src=ttOf(v.school);
      const days=WEEK.filter(d=>d!=='Saturday'||L.classesFor(v.program,v.batch,v.section,'Saturday',src).length);
      if(!S.lday||!days.includes(S.lday)) S.lday=days.includes(today())?today():days[0];
      const rows=L.classesFor(v.program,v.batch,v.section,S.lday,src).map(e=>{ const t=e.time||e.t||'', b=L.slotBounds(t); return b&&{s:b[0],name:L.cleanName(e.name||e.c||''),room:e.location||e.l||''}; }).filter(Boolean);
      let mine=[]; try{ mine=getMyCourses(); }catch(e){}
      const has=n=>mine.some(c=>String(c.name).trim().toUpperCase()===n.toUpperCase()&&c.dept===v.program&&c.batch===v.batch&&c.section===v.section);
      body=`<div class="chips fa" style="margin:16px 0 8px">${days.map(d=>`<button class="chip press" data-a="lday" data-v="${d}" aria-pressed="${d===S.lday}">${d.slice(0,3)}</button>`).join('')}</div>
        ${rows.length?rows.map((r,i)=>{ const open=S.lopen===i, on=has(r.name);
          return `<div class="ln"><button class="row press" data-a="lrow" data-v="${i}" aria-expanded="${open}"><span class="t m s mu">${clk(r.s)}</span><span class="n">${esc(r.name)}</span><span class="m s mu">${esc(r.room)}</span>${ico(CHEV_DOWN,18,' class="cv"')}</button>
            <div class="fold" data-open="${open}"><div><div style="padding:0 0 18px 64px"><button class="chip press" data-a="ladd" data-v="${esc(r.name)}"${on?' aria-pressed="true"':''}>${guest()||!signedIn()?'Log in to save it':on?'In my courses':'Add to my courses'}</button>${S.laddErr&&open?`<p class="note">${WARN}${esc(S.laddErr)}</p>`:''}</div></div></div></div>`; }).join('')
          :`<p class="mu" style="padding:24px 0;text-align:center">No classes on ${esc(S.lday)}.</p>`}`;
    }
    return scr(anim,backBtn(backName())+`<h1 class="ttl">Any timetable</h1><p class="mu lede">Another section, a friend’s class, or one you want to sit in on.</p>
      <div style="margin-top:16px">${pickerHTML('lookup',run,{label:'Section',text:secName(v)})}</div>${body}`);
  };
  function addCourse(v,name){
    if(!signedIn()){ go('signin',{},'push'); return {ok:false}; }
    let res;
    try{ res=addMyCourse({school:v.school||'computing',dept:v.program,batch:v.batch,section:v.section,name}); }catch(e){ res={ok:false}; }
    if(!res.ok) S.laddErr=res.reason==='duplicate'?'It’s already in your courses.':res.reason==='full'?'Your list is full. Remove a course first.':'That didn’t save. Try again.';
    else S.laddErr='';
    return res;
  }

  /* Add a course ----------------------------------------------------------- */
  SCREENS.addcourse=function(anim){
    const run=pickerRun('add',sectionDefs(),ownSeed());
    const v=run.values;
    let body='';
    if(run.done){
      const src=ttOf(v.school), names=new Set();
      [v.section,ALL_SECTIONS].forEach(sec=>Object.values(((src[v.program]||{})[v.batch]||{})[sec]||{}).forEach(arr=>(arr||[]).forEach(e=>{ const n=L.cleanName(e.name||e.c||'').trim(); if(n) names.add(n); })));
      let mine=[]; try{ mine=getMyCourses(); }catch(e){}
      const list=[...names].sort();
      body=`<h2 style="margin-top:24px" class="fa">Courses in ${esc(secName(v))}</h2>`+(list.length?list.map(n=>{
        const on=mine.some(c=>String(c.name).trim().toUpperCase()===n.toUpperCase()&&c.dept===v.program&&c.batch===v.batch&&c.section===v.section);
        return `<div class="row ln"><span class="n">${esc(n)}</span>${on?'<span class="st"><i></i>Added</span>':`<button class="chip press" data-a="cadd" data-v="${esc(n)}">Add</button>`}</div>`;
      }).join(''):'<p class="mu" style="padding:16px 0">No courses are published for this section.</p>')+(S.laddErr?`<p class="note">${WARN}${esc(S.laddErr)}</p>`:'');
    }
    return scr(anim,backBtn('My courses')+`<h1 class="ttl">Add a course</h1><p class="mu lede">For repeats, electives and classes in another section.</p>
      <div style="margin-top:16px">${pickerHTML('add',run,{label:'Section',text:secName(v)})}</div>${body}`);
  };

  /* Your details ----------------------------------------------------------- */
  SCREENS.details=function(anim){
    const p=L.profile()||{};
    const batch=p.manual?p.batch:(typeof profileFullBatch==='function'?profileFullBatch(p):p.batch);
    const how=travel();
    return scr(anim,backBtn(backName())+`<h1 class="ttl">Your details</h1>
      <div class="optb" style="margin-top:16px">${p.manual?'':kv('Name',p.name)+kv('NU ID',p.nuid,true)}${kv('Program',[p.department,batch].filter(Boolean).join(' '))}</div>
      ${sectionFold('details')}
      <div class="optb"><button class="opt press" data-a="gohome"><span class="s mu" style="min-width:64px">Getting home</span><span class="n" style="flex:1;font-weight:500">${esc(how?WAYS.find(w=>w[0]===how)[1]:'Not set')}</span>${ico(CHEV_RIGHT,16,' class="mu"')}</button></div>
      <p class="s mu" style="margin-top:8px">Changing your section updates your day and your alerts right away.</p>`);
  };

  /* Arcade ----------------------------------------------------------------- */
  SCREENS.arcade=function(anim){
    let games=[]; try{ games=L.games(); }catch(e){}
    return scr(anim,backBtn(backName())+`<h1 class="ttl">Arcade</h1><p class="mu lede">For the gaps between classes.</p>
      ${games.map(g=>`<button class="row ln press" data-a="play" data-v="${esc(g.id)}"><span class="n">${esc(g.name)}<small>${esc(g.soon?'Coming soon':g.desc)}</small></span><span class="s mu">${g.best&&+g.best>0?'Best '+esc(g.best):''}</span></button>`).join('')}`);
  };

  /* A friend the roster doesn't know --------------------------------------- */
  function friendNewDefs(){ return sectionDefs({noSchool:true,school:'computing'}); }
  SCREENS.friendnew=function(anim){
    const run=pickerRun('fnew',friendNewDefs(),{program:(keys()||{}).dept,batch:'20'+String(S.newId||'').slice(0,2)});
    return scr(anim,backBtn('Friends')+`<h1 class="ttl">Add their section</h1><p class="mu lede">${esc(S.newId)} isn’t on the university’s list yet, so fill this in for them.</p>
      <label class="lab" for="v2-fnm" style="margin-top:16px">Their name</label><div class="fld" style="margin-bottom:16px"><input id="v2-fnm" data-in="fname" autocomplete="off" value="${esc(S.fname||'')}"></div>
      ${pickerHTML('fnew',run,{label:'Section',text:secName(run.values)})}
      ${S.fnewErr?`<p class="note">${WARN}${esc(S.fnewErr)}</p>`:''}`);
  };
  async function saveFriendNew(){
    const run=pickerRun('fnew',friendNewDefs());
    if(!run.done||!(S.fname||'').trim()||S.busy.fnew) return;
    S.busy.fnew=true;
    const v=run.values, nuid=S.newId;
    try{
      await L.friendAction('request',nuid).catch(e=>{ if(e.code!=='incoming_pending') throw e; });
      try{ L.writeFriends([...L.readFriends(),{nuid,name:S.fname.trim(),school:'computing',department:v.program,batch:v.batch,section:v.section}]); }catch(e){}
      S.fname=''; delete PK.fnew; S.fnewErr='';
      go('friends',{},'pop');
    }catch(e){ S.fnewErr=!navigator.onLine?'You’re offline, so the request wasn’t sent.':(e.message||'That didn’t work. Try again.'); rerender(); }
    finally{ S.busy.fnew=false; }
  }

  /* Exams: papers, seat, show-up ------------------------------------------- */
  let seatState='idle';
  function loadSeats(){
    if(seatState!=='idle'||typeof loadSeatingPlanData!=='function') return;
    seatState='loading';
    loadSeatingPlanData().then(()=>{ seatState='done'; },()=>{ seatState='failed'; })
      .then(()=>{ if(['exams','today'].includes(S.tab)) rerender(); });
  }
  function seatFor(paper){
    if(seatState!=='done'||typeof findSeatingMatches!=='function') return null;
    const p=L.profile(); if(!p||!p.nuid) return null;
    const name=paperName(paper);
    const m=findSeatingMatches(p.nuid).find(s=>typeof examCourseNamesMatch==='function'?examCourseNamesMatch(s.paper||'',name):String(s.paper||'').toLowerCase().includes(name.toLowerCase()));
    return m&&m.seat?m:null;
  }
  let examDoc=null, examDocState='idle';
  function loadExamDoc(){
    if(examDocState!=='idle'||typeof loadExamScheduleData!=='function') return;
    examDocState='loading';
    loadExamScheduleData().then(d=>{ examDoc=d; examDocState='done'; },()=>{ examDocState='failed'; })
      .then(()=>{ if(S.tab==='exams') rerender(); });
  }
  function examPickDefs(kind){
    const rows=kind==='show'?((typeof _showupData!=='undefined'&&_showupData&&_showupData.exams)||[]):((examDoc&&examDoc.exams)||[]);
    return [{key:'dept',label:'Department',opts:()=>[...new Set(rows.flatMap(e=>Object.keys(e.sections||{})))].sort().map(d=>({v:d,n:d}))},
      {key:'batch',label:'Batch',opts:v=>[...new Set(rows.filter(e=>e.sections&&e.sections[v.dept]).map(e=>String(e.batch||'')).filter(Boolean))].sort().map(b=>({v:b,n:b}))}];
  }
  const dm=d=>{ if(!d) return ['—','']; const x=new Date(d+'T00:00:00Z'); return [x.getUTCDate(),x.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})]; };
  const exRow=(d,n,t,tag)=>{ const [dd,mm]=dm(d); return `<div class="row ln" style="min-height:76px"><span style="width:44px;text-align:center;flex:none"><span class="m" style="display:block;font-size:20px;line-height:28px">${dd}</span><span class="s mu" style="display:block">${esc(mm)}</span></span><span class="n">${esc(n)}<small class="m">${esc(t)}</small></span>${tag||''}</div>`; };
  SCREENS.exams=function(anim){
    const k=keys(), member=signedIn()&&!guest();
    const tab=S.exTab||0;
    const head=backBtn(S.from==='today'?'Today':'Explore')+'<h1 class="ttl">Exams</h1>'
      +`<div class="seg" style="position:relative;display:flex;background:var(--vt-sunk);border-radius:var(--vt-r-full);padding:4px;margin:16px 0"><span aria-hidden="true" style="position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px) / 3);border-radius:var(--vt-r-full);background:var(--vt-pop);box-shadow:0 1px 3px rgba(23,23,28,.16);transition:transform var(--vt-normal) var(--vt-ease);transform:translateX(${tab*100}%)"></span>
        ${['Papers','Seat','Show-up'].map((n,i)=>`<button class="press" style="position:relative;flex:1;height:44px;text-align:center;font:var(--vt-text-small);font-weight:500;border-radius:var(--vt-r-full);color:${tab===i?'var(--vt-ink)':'var(--vt-quiet)'}" data-a="extab" data-v="${i}" aria-pressed="${tab===i}">${n}</button>`).join('')}</div>`;
    let body='';
    if(tab===0){
      loadExamDoc(); loadSeats();
      let papers=null;
      if(member&&k){ try{ papers=L.myUpcomingPapers(k); }catch(e){ papers=[]; } if(papers===null) L.ensureMyExams().then(()=>{ if(S.tab==='exams') rerender(); }); }
      if(member){
        if(papers===null) body+=`<div class="loud" style="background:var(--vt-sunk);justify-content:center;gap:16px" role="status" aria-label="Loading exams"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i></div>`;
        else if(papers.length){
          const p=papers[0], d=Math.round((Date.parse(p.date+'T00:00:00Z')-Date.parse(L.campusDateKey()+'T00:00:00Z'))/86400000), seat=seatFor(p);
          body+=`<div class="loud fa"><span class="s">${p.start<=Date.now()?'Now':d<=0?'Today':d===1?'Tomorrow':'In '+d+' days'}</span><span><span class="big2">${esc(paperName(p))}</span><span class="mask m big3"><span>${esc(seat?seat.seat:(p.startLabel||p.label||''))}</span></span></span><span class="s">${seat?'Room '+esc(seat.class||'')+', '+esc(longDate(p.date)):esc(longDate(p.date))+(p.endLabel?', until '+esc(p.endLabel):'')+'. Seating plan isn’t out yet.'}</span></div>`
            +(papers.length>1?'<h2 style="margin-top:24px">After that</h2>'+papers.slice(1).map(x=>exRow(x.date,paperName(x),x.label||'')).join(''):'');
        }else body+=`<div class="soft card"><span class="s mu">Exams</span><span class="big2">No papers coming up</span><span class="s mu">Your next schedule shows up here once it’s out.</span></div>`;
        body+=`<h2 style="margin-top:28px">Another batch</h2>`;
      }
      if(examDocState==='failed') body+=`<p class="note">${WARN}The exam schedule couldn’t load. Try again later.</p>`;
      else if(examDocState!=='done') body+=`<div class="row" role="status"><i class="bone" style="width:160px"></i></div>`;
      else{
        const run=pickerRun('exam',examPickDefs('paper'),member?{}:ownSeedExam());
        body+=pickerHTML('exam',run,{label:'Batch',text:[run.values.dept,run.values.batch].join(' ')});
        if(run.done){
          const rows=((examDoc&&examDoc.exams)||[]).filter(e=>e.sections&&e.sections[run.values.dept]&&e.batch===run.values.batch).slice().sort(typeof compareExamDateTime==='function'?compareExamDateTime:()=>0);
          body+=rows.length?rows.map(e=>exRow(e.date,paperName(e),e.time||'')).join(''):'<p class="mu" style="padding:16px 0">No papers published for that batch.</p>';
        }
      }
    }else if(tab===1){
      loadSeats();
      if(S.sid==null){ const p=L.profile(); S.sid=p&&p.nuid||''; }
      body+=`<label class="lab" for="v2-sid">NU ID or name</label><div class="fld"><input id="v2-sid" class="m" data-in="sid" value="${esc(S.sid)}" autocomplete="off" spellcheck="false"></div><div id="v2-seat" style="margin-top:16px">${seatBody()}</div>`;
    }else{
      loadShowups();
      const td=L.campusDateKey();
      if(showupState==='failed') body+=`<p class="note">${WARN}The show-up schedule couldn’t load. Try again later.</p>`;
      else if(showupState!=='done') body+=`<div class="row" role="status"><i class="bone" style="width:160px"></i></div>`;
      else{
        let rows=null;
        if(member) rows=(showups||[]);
        else{ const run=pickerRun('show',examPickDefs('show')); body+=pickerHTML('show',run,{label:'Batch',text:[run.values.dept,run.values.batch].join(' ')}); if(run.done&&typeof showupForDeptBatch==='function') rows=showupForDeptBatch(run.values.dept,run.values.batch); }
        if(rows) body+=rows.length?rows.filter(e=>!e.date||e.date>=td).map(e=>exRow(e.date,e.course||e.code||'Show-up',[e.time||'Time to be announced',e.venue].filter(Boolean).join(', '),e.cancelled?'<span class="st"><i class="c"></i>Cancelled</span>':'')).join('')||'<p class="mu" style="padding:16px 0">No show-ups coming up.</p>'
          :'<p class="mu" style="padding:16px 0">No show-ups listed for these courses.</p>';
      }
    }
    return scr(anim,head+`<div class="fa">${body}</div>`);
  };
  function ownSeedExam(){ const p=L.profile(); if(!p) return {}; try{ return {dept:profileDeptCode(p),batch:profileFullBatch(p)}; }catch(e){ return {}; } }
  function seatBody(){
    const q=String(S.sid||'').trim();
    if(seatState==='failed') return `<p class="note">${WARN}The seating plan couldn’t load. Try again later.</p>`;
    if(seatState!=='done') return `<div class="loud" style="background:var(--vt-sunk);justify-content:center;gap:16px" role="status" aria-label="Loading the seating plan"><i class="bone" style="width:90px"></i><i class="bone" style="width:150px"></i></div>`;
    if(!q) return `<div class="empty" style="margin-top:32px"><p class="nm">Find a seat</p><p class="mu">Type an NU ID like 25i-1234, or a name.</p></div>`;
    const m=findSeatingMatches(q);
    if(!m.length) return `<div class="empty" style="margin-top:32px"><p class="nm">No seat for that yet</p><p class="mu">If the plan just came out, try again in a while.</p></div>`;
    if(m.length===1){ const s=m[0]; return `<div class="loud fa"><span class="s">${esc(s.paper||'Exam')}</span><span><span class="big2">Room ${esc(s.class||'—')}</span><span class="mask m big3"><span>${esc(s.seat||'—')}</span></span></span><span class="s">${esc([s.name,s.time].filter(Boolean).join(', '))}</span></div><p class="s mu" style="margin-top:12px">Other seats show up here as each plan comes out.</p>`; }
    return `<h2>${m.length>20?'First 20 of '+m.length:m.length} matches</h2>`+m.slice(0,20).map(s=>`<div class="row ln"><span class="n">${esc(s.name||s.nuid||'')}<small class="m">${esc([s.nuid,s.paper].filter(Boolean).join(', '))}</small></span><span class="m s">${esc((s.class||'')+' '+(s.seat||''))}</span></div>`).join('');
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
  // DESIGN.md: the new theme spreads from the switch like ink, 600 ms, with
  // the prototype's wobbling edge. It runs as a view transition: the browser
  // snapshots the old and new screens as images and only the clip moves, along
  // keyframes worked out once up front. No per-frame script and no copy of the
  // page, so it holds 60 fps on a phone. Without view transitions, it just
  // switches (as the handoff allows).
  const INK_POINTS=48, INK_STEPS=24;
  function inkKeyframes(x,y,far){
    const waves=[3,5,8,13].map((n,i)=>[n,[.5,.3,.22,.12][i],Math.random()*6.28]);
    const frames=[];
    for(let k=0;k<=INK_STEPS;k++){
      const t=k/INK_STEPS, g=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2, pts=[];
      for(let i=0;i<INK_POINTS;i++){
        const an=i/INK_POINTS*6.2832; let q=0;
        waves.forEach(([n,amp,ph])=>{ q+=amp*Math.sin(n*an+ph+t*1.2); });
        // At the end the edge must clear every corner, wobble or not.
        const r=(18*Math.min(1,t*6)+far*g*(1+.2*q*(1-g*.7)))*(k===INK_STEPS?1.5:1);
        pts.push((x+Math.cos(an)*r).toFixed(1)+'px '+(y+Math.sin(an)*r).toFixed(1)+'px');
      }
      frames.push({clipPath:'polygon('+pts.join(',')+')'});
    }
    return frames;
  }
  function ink(btn){
    const next=html.dataset.mobileTheme==='dark'?'light':'dark';
    const apply=()=>{ L.setMobileTheme(next==='dark'); paintMenu(); };
    if(calm()||typeof document.startViewTransition!=='function'){ apply(); return; }
    const br=(btn.querySelector('.sw')||btn).getBoundingClientRect();
    const x=br.left+br.width/2, y=br.top+br.height/2;
    const far=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))*1.12;
    const frames=inkKeyframes(x,y,far);
    html.classList.add('v2-ink');
    let vt;
    try{ vt=document.startViewTransition(apply); }catch(e){ html.classList.remove('v2-ink'); apply(); return; }
    vt.ready.then(()=>{
      html.animate(frames,{duration:600,easing:'linear',pseudoElement:'::view-transition-new(root)'});
    }).catch(()=>{});
    vt.finished.finally(()=>html.classList.remove('v2-ink'));
  }

  /* ── Actions ────────────────────────────────────────────────────────── */
  const ACT={
    tab(v){
      if(S.tab===v&&!pg){
        if(v==='today'){ S.day=null; S.at=null; S.moved=false; buildToday(); }
        else { const s=stage.querySelector('.scr'); if(s) s.scrollTo({top:0,behavior:calm()?'auto':'smooth'}); }
        return;
      }
      if(TABS.includes(S.tab)) slideTo(v); else { S.pushed=0; go(v,{},'pop'); }
    },
    back, dock(){ if(dockAct) dockAct(); },
    tour(){ startTour(true); }, tournext(){ if(tour) tour.next(); }, tourskip(){ if(tour) tour.end(); },
    credits(){ S.creditsFrom=S.tab==='explore'?'explore':'today'; push('credits'); },
    dmenu(){ S.dmenu=!S.dmenu; S.menu=false; paintChrome(); },
    menu(){ S.menu=!S.menu; S.dmenu=false; paintChrome(); },
    closemenu(){ closeMenus(); },
    pickday(v){ S.dmenu=false; S.day=v===today()?null:v; S.at=null; S.moved=v!==today(); buildToday(); },
    wholeweek(){ closeMenus(false); push('week',{wk:null}); },
    tonow(){ S.day=null; S.at=null; S.moved=false; buildToday(); },
    item(v){
      const i=+v;
      if(performance.now()-dragged<=80) return;
      if(i!==curIndex()){ to(i); return; }
      // Double-tapping the open card opens the arcade, as it always has.
      const now=performance.now();
      if(now-(S.lastTap||0)<350){ S.lastTap=0; push('arcade'); } else S.lastTap=now;
    },
    fan(){ S.fan=!S.fan; S.one=-1; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); place(true); },
    pinone(v){ const i=+v; S.lastOne=i; S.one=S.one===i?-1:i; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); },
    oneback(){ S.one=-1; const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); },
    fweek(v){ push('week',{wk:v}); },
    courses(){ closeMenus(false); push('courses'); },
    dark(v,b){ ink(b); },
    classic(){ L.setDevUi(false); },
    exammode(){ setDemoExamMode(!demoExamMode()); S.at=null; paintMenu(); },
    logout(){ closeMenus(false); L.signOut(); S.guest=false; Object.assign(auth,{nu:'',code:'',pending:null,b:'idle',err:'',err2:'',note:'',hint:''}); S.pushed=0; go('signin',{},'tab'); },
    login(){ closeMenus(false); S.guest=false; go('signin',{},'push'); },
    details(){ closeMenus(false); push('details'); },
    notify(){ closeMenus(false); push('notify'); },
    newstudent(){ store.set(NEW_STUDENT_KEY,!store.get(NEW_STUDENT_KEY,false)); paintMenu(); },
    signin(){ doSignIn(); },
    resend(){ resendCode(); },
    otherid(){ if(typeof clearAuthPending==='function') clearAuthPending(); Object.assign(auth,{nu:'',code:'',pending:null,err:'',err2:'',note:'',b:'idle'}); paintSignin(); },
    asguest(){ S.guest=true; L.setSkipped(true); S.pushed=0; go('explore',{},'tab'); },
    fse(){ delete PK.manual; push('manual'); },
    pk(v){ const [id,key,...rest]=v.split('|'); const val=rest.join('|'); const defs={lookup:lookupDefs,add:sectionDefs,reg:regDefs,manual:manualDefs,fnew:friendNewDefs,exam:()=>examPickDefs('paper'),show:()=>examPickDefs('show')}[id]; if(!defs) return; pickerPick(id,key,val,defs()); S.lopen=-1; S.laddErr=''; rerender(); },
    pkopen(v){ const [id,key]=v.split('|'); const st=pk(id); st.open=st.open===key?null:key; rerender(); },
    secopen(){ S.secOpen=!S.secOpen; rerender(); },
    setsec(v){ L.changeProfileSection(v); S.secOpen=false; rerender(); },
    bell(){ flipBell(); },
    pref(v){ if(!bell.on) return; try{ const on=!readNotifPrefs()[v]; onNotificationPrefChange(v,on); }catch(e){} rerender(); },
    lday(v){ S.lday=v; S.lopen=-1; rerender(); },
    lrow(v){ S.lopen=S.lopen===+v?-1:+v; S.laddErr=''; rerender(); },
    ladd(v){ addCourse(pk('lookup').v,v); rerender(); },
    cadd(v){ addCourse(pk('add').v,v); rerender(); },
    gohome(){ push('bus'); },
    play(v){ const g=(L.games()||[]).find(x=>x.id===v); if(!g) return; if(g.soon){ push('partner',{soonGame:g.name}); return; } markTried('arcade'); openLegacy('game',false,v); },
    extab(v){ S.exTab=+v; rerender(); },
    setupskip(){ if(S.setupStep===1) finishSetup(); else { S.setupStep=1; renderScreen('push'); } },
    like(v){ const l=store.get(INTEREST_KEY,[]); store.set(INTEREST_KEY,l.includes(v)?l.filter(x=>x!==v):[...l,v]); rerender(); },
    legacy(v){ openLegacy(v); },
    open(v){ openPlace(v); },
    tipgo(){ const t=tips()[0]; if(t) t[4](); },
    tipskip(){ const t=tips()[0]; if(t){ store.set(K.tips,[...store.get(K.tips,[]),t[0]]); const b=app.querySelector('#v2-exb'); if(b) b.innerHTML=exploreBody(); } },
    hit(v){ const h=hitList[+v]; if(h) h.go(); },
    block(v){ S.block=v; S.roomOpen=''; rerender(); },
    room(v){ S.roomOpen=S.roomOpen===v?'':v; rerender(); },
    way(v){ store.set(K.travel,v); if(S.tab!=='setup') S.reBus=true; rerender(); },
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
    decline(v){
      S.declining=v; rerender();
      let undone=false;
      showUndo('Request',()=>{ undone=true; S.declining=''; if(S.tab==='friends') rerender(); });
      setTimeout(async()=>{ if(undone) return; try{ await L.friendAction('decline',v); }catch(e){ L.friendServer().error=e.message; } S.declining=''; if(S.tab==='friends') rerender(); },5000);
    },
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
    if(performance.now()-dragged<250&&!e.target.closest('.nav,.dock,.menu,.sheet')) return;
    const b=e.target.closest('[data-a]');
    if(!b||!app.contains(b)||b.disabled) return;
    const fn=ACT[b.dataset.a];
    if(fn){ e.preventDefault(); fn(b.dataset.v,b,e); }
  }
  function onInput(e){
    const k=e.target.dataset&&e.target.dataset.in; if(!k) return;
    if(k==='nu'){ auth.nu=e.target.value; if(auth.err||auth.b==='bad'){ auth.err=''; auth.b='idle'; const n=document.getElementById('v2-nidn'); if(n) n.textContent=''; app.querySelectorAll('[data-a="signin"]>span').forEach((sp,i)=>{ sp.dataset.on=String(i===0); }); } return; }
    if(k==='code'){ e.target.value=e.target.value.replace(/\D/g,'').slice(0,6); auth.code=e.target.value; return; }
    if(k==='regname'){ reg.name=e.target.value; paintDock(); return; }
    if(k==='fname'){ S.fname=e.target.value; paintDock(); return; }
    if(k==='sid'){ S.sid=e.target.value; const b=app.querySelector('#v2-seat'); if(b) b.innerHTML=seatBody(); return; }
    if(k==='q'){ S.q=e.target.value; const b=app.querySelector('#v2-exb'); if(b) b.innerHTML=exploreBody(); }
    if(k==='tq'){ S.teacherQ=e.target.value; S.teacherOpen=-1; const b=app.querySelector('#v2-tb'); if(b) b.innerHTML=teacherBody(); }
    if(k==='fid'&&(S.ferr||S.f===3)){ S.ferr=''; S.f=0; const n=sheet.querySelector('#v2-frn'); if(n) n.innerHTML=''; sheet.querySelectorAll('.btn>span').forEach((sp,i)=>{ sp.dataset.on=String(i===0); }); }
  }
  function onKey(e){
    if(e.key==='Tab') app.setAttribute('data-kb','');
    if(e.key==='Escape'){
      if(tour){ tour.end(); return; }
      if(S.sheet) closeSheet(); else if(S.menu||S.dmenu) closeMenus(); else if(S.fan){ ACT.fan(); }
      return;
    }
    if(e.key==='Enter'&&e.target.id==='v2-fid'){ sendRequest(); return; }
    if(e.key==='Enter'&&(e.target.id==='v2-nid'||e.target.id==='v2-cd')){ doSignIn(); return; }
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
      roomCache.key=''; dataAt=nowMin();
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
      const s=list.map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)+x.top).join('')+nowMin();
      if(!sig) sig=s;
    }
  }
  let builtDay=today();
  function slowTick(){
    if(!app||S.legacy||drag||pg) return;
    if(S.tab==='today'&&dayEl){
      if(builtDay!==today()){ builtDay=today(); if(!S.moved) S.at=null; buildToday(); return; }
      const before=list.map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)+x.top).join('');
      const res=dayItems(S.day||homeDay());
      const after=(res.items||[]).map(x=>(x.now?1:0)+(x.done?2:0)+(x.gapNow?4:0)+x.top).join('');
      if(before!==after){ if(!S.moved) S.at=null; buildToday(); }
    }
  }

  /* ── Moving between tabs ───────────────────────────────────────────────
     Today, Explore and Friends sit side by side. The next one is drawn before
     it is needed and comes in with the finger, one to one, so nothing blanks
     or jumps on release. The tab marker and the main button travel with it.
     Tapping a tab plays the same slide. Past the first and last tab the screen
     only rubber-bands. Swiping is touch only; scrolling and the day keep their
     own drags. Transforms and opacity only, so it stays smooth on slow phones. */
  let sw=null, pg=null;
  const tabScroll={};
  const actionIn=tab=>{ const keep=S.tab; S.tab=tab; try{ return action(); } finally{ S.tab=keep; } };

  function pagerStart(){
    const cur=stage.firstElementChild;
    cur.classList.remove('tab','push','pop');
    pg={i:TABS.indexOf(S.tab),cur,panes:{},w:stage.clientWidth||innerWidth,had:!!actionIn(S.tab),done:false,dirty:false,timer:0,side:0};
    app.dataset.paging='';
  }
  // Draws a tab beside the current one. side is -1 for left, 1 for right.
  function pagerPane(side,to){
    if(pg.panes[side]) return pg.panes[side];
    const box=document.createElement('div');
    box.innerHTML=SCREENS[TABS[to]]('none');
    const el=box.firstElementChild;
    el.inert=true;
    el.style.transform=`translate3d(${side*pg.w}px,0,0)`;
    stage.appendChild(el);
    if(TABS[to]==='today') afterToday();
    const act=actionIn(TABS[to]);
    if(el.classList.contains('scr')){ el.classList.toggle('act',!!act); el.scrollTop=tabScroll[TABS[to]]||0; }
    return pg.panes[side]={el,to,act};
  }
  function pagerSet(x,ms){
    const p=pg, side=x<0?1:x>0?-1:p.side, pane=p.panes[side], pill=nav.querySelector('.pill');
    if(side) p.side=side;
    const t=prop=>ms?`${prop} ${ms} var(--vt-ease)`:'none';
    const move=(el,px)=>{ el.style.transition=t('transform'); el.style.transform=`translate3d(${px.toFixed(1)}px,0,0)`; };
    move(p.cur,x);
    Object.entries(p.panes).forEach(([k,v])=>move(v.el,x+k*p.w));
    const go1=pane?Math.min(1,Math.abs(x)/p.w):0;
    pill.style.transition=t('transform');
    pill.style.transform=`translateX(${((p.i+(pane?(pane.to-p.i)*go1:0))*100).toFixed(2)}%)`;
    const near=TABS[pane&&go1>.5?pane.to:p.i];
    nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.v===near?'page':'false'));
    // The main button leaves in the first half and arrives in the second.
    const will=!!(pane&&pane.act), show1=p.had&&will||!pane?(p.had?1:0):p.had?clamp(1-go1*2,0,1):will?clamp(go1*2-1,0,1):0;
    if(will&&(!p.had||go1>.5)) dockLabel(pane.act[0]); else if(p.had&&p.label) dockLabel(p.label);
    dock.style.transition=ms?`transform ${ms} var(--vt-ease),opacity ${ms} var(--vt-ease)`:'none';
    dock.style.visibility='visible';
    dock.style.opacity=show1.toFixed(3);
    dock.style.transform=`translateY(${(16*(1-show1)).toFixed(1)}px)`;
  }
  // Settles on the tab beside (commit) or back where it was.
  function pagerSettle(commit){
    const p=pg, pane=p.panes[p.side];
    p.done=!!(commit&&pane);
    if(p.done){
      const tab=TABS[pane.to];
      const old=p.cur.classList.contains('scr')?p.cur.scrollTop:0;
      tabScroll[S.tab]=old;
      if(stage.contains(document.activeElement)) document.activeElement.blur();
      p.cur.inert=true; pane.el.inert=false;
      S.pushed=0; setHash(tab,p.quiet);
      S.undo=null; msg.dataset.open='false';
      Object.assign(S,{tab,anim:'none',q:'',fan:false,one:-1,pal:'',confirmRemove:'',teacherOpen:-1,reBus:false});
      markTried(tab);
    }
    void p.cur.offsetWidth;
    pagerSet(p.done?-p.side*p.w:0,p.done?'var(--vt-full)':'var(--vt-normal)');
    p.timer=setTimeout(pagerEnd,p.done?320:240);
  }
  function pagerEnd(){
    const p=pg; if(!p) return;
    clearTimeout(p.timer);
    const keep=p.done?p.panes[p.side].el:p.cur;
    [...stage.children].forEach(el=>{ if(el!==keep) el.remove(); });
    keep.style.transition=''; keep.style.transform=''; keep.inert=false;
    if(S.tab!=='today'){ dayEl=null; }
    pg=null;
    delete app.dataset.paging;
    ['transition','visibility','opacity','transform'].forEach(k=>{ dock.style[k]=''; });
    nav.querySelector('.pill').style.transition='';
    paintChrome();
    if(p.dirty){ if(S.tab==='today') buildToday(); else rerender(); }
  }
  // Tapping a tab: the same slide, without the finger.
  function slideTo(tab,quiet){
    if(pg) pagerEnd();
    if(S.tab===tab) return;
    if(calm()||stage.dataset.out==='true'||!stage.firstElementChild){ S.pushed=0; if(quiet){ setHash(tab,true); show(tab,{q:''},'tab'); } else go(tab,{},'tab'); return; }
    closeMenus(false);
    pagerStart();
    pg.label=pg.had?dockText:'';
    const to=TABS.indexOf(tab);
    pg.side=to>pg.i?1:-1;
    pagerPane(pg.side,to);
    pg.quiet=!!quiet;
    pagerSettle(true);
  }

  function swipeOk(e){
    if(e.pointerType==='mouse'||!e.isPrimary||!TABS.includes(S.tab)||S.legacy) return false;
    if(S.menu||S.dmenu||S.sheet||S.fan||stage.dataset.out==='true'||app.dataset.launch) return false;
    if(e.target.closest('input,textarea,select,.sheet,.menu,.nav,.dock')) return false;
    // Leave the screen edges to the phone's own back gesture.
    return e.clientX>16&&e.clientX<innerWidth-16;
  }
  function swipeDown(e){ sw=swipeOk(e)?{x:e.clientX,y:e.clientY,id:e.pointerId,on:false,dx:0,v:0,last:e.clientX,tm:e.timeStamp}:null; }
  function swipeMove(e){
    const d=sw; if(!d||e.pointerId!==d.id) return;
    const dx=e.clientX-d.x, dy=e.clientY-d.y;
    if(!d.on){
      if(Math.abs(dx)<10&&Math.abs(dy)<10) return;
      if(Math.abs(dx)<=Math.abs(dy)*1.2){ sw=null; return; }
      if(pg) pagerEnd();
      d.on=true; d.calm=calm();
      d.x+=Math.sign(dx)*10; // start from here, so the screen doesn't hop 10 px
      try{ stage.setPointerCapture(d.id); }catch(x){}
      if(!d.calm){ pagerStart(); pg.label=pg.had?dockText:''; }
    }
    const dt=Math.max(1,e.timeStamp-d.tm);
    d.v=.6*d.v+.4*((e.clientX-d.last)/dt); d.last=e.clientX; d.tm=e.timeStamp;
    d.dx=e.clientX-d.x;
    if(d.calm||!pg) return;
    const side=d.dx<0?1:-1, to=pg.i+side;
    if(to<0||to>=TABS.length){ const a=Math.abs(d.dx); pagerSet(Math.sign(d.dx)*50*(1-1/(a*.55/50+1))); return; }
    if(d.dx) pagerPane(side,to);
    pagerSet(clamp(d.dx,-pg.w,pg.w));
  }
  function swipeUp(e){
    const d=sw; if(!d||(e&&e.pointerId!==d.id)) return;
    sw=null;
    if(!d.on) return;
    dragged=performance.now();
    const side=d.dx<0?1:-1, to=TABS.indexOf(S.tab)+side, w=stage.clientWidth||innerWidth;
    // Holding still before letting go means no flick.
    const v=e.timeStamp-d.tm>80?0:d.v;
    const with1=v*-side, far=Math.abs(d.dx);
    const yes=e.type!=='pointercancel'&&to>=0&&to<TABS.length&&(with1>.3&&far>16||far>w*.4&&with1>-.3);
    if(d.calm){ if(yes){ S.pushed=0; go(TABS[to],{},'tab'); } return; }
    if(pg) pagerSettle(yes);
  }

  /* ── A look around ─────────────────────────────────────────────────────
     Seven short stops on the real screens: one drawn arrow, one sentence each.
     The tab bar stays lit, so it shows where each stop lives.
     Runs once after setup, can be skipped at any point, and lives in the
     account menu. The handwriting, the loops and the arrows are only used here.
     Everything is drawn from a few points with a little wobble, in three
     versions that take turns, so the lines look alive like a flipbook. */
  function tourEngine(o){
    const NS='http://www.w3.org/2000/svg', FR=[0,1,2];
    let i=-1, hole=null, raf=0, wait=0, seed=1, el=null, dead=false, placed='';
    const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647-.5; };
    const ease=t=>1-Math.pow(1-t,4);
    const mk=(tag,a,p)=>{ const n=document.createElementNS(NS,tag); Object.entries(a).forEach(([k,v])=>n.setAttribute(k,v)); p.appendChild(n); return n; };

    // A smooth line through points, each nudged by up to amp px.
    function line(pts,amp){
      const q=pts.map(p=>[p[0]+rnd()*amp*2,p[1]+rnd()*amp*2]);
      let d=`M${q[0][0].toFixed(1)} ${q[0][1].toFixed(1)}`;
      for(let n=0;n<q.length-1;n++){
        const a=q[n-1]||q[n], b=q[n], c=q[n+1], e=q[n+2]||c;
        d+=`C${(b[0]+(c[0]-a[0])/6).toFixed(1)} ${(b[1]+(c[1]-a[1])/6).toFixed(1)} ${(c[0]-(e[0]-b[0])/6).toFixed(1)} ${(c[1]-(e[1]-b[1])/6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
      }
      return d;
    }
    // Draws one stroke in its three versions, all appearing from start to end.
    function stroke(pts,amp,ms,delay){
      const g=el.querySelector('.tr-ink');
      FR.forEach(f=>{ const p=mk('path',{d:line(pts,amp),pathLength:1,class:'tr-l f'+f},g); p.style.setProperty('--d',ms+'ms'); p.style.setProperty('--w',delay+'ms'); });
    }
    // A loop around something, walked along its rounded edge and not quite
    // closing where it began.
    function loop(r){
      const pad=7, x=r.x-pad, y=r.y-pad, w=r.w+pad*2, h=r.h+pad*2, k=Math.min(r.round+pad,w/2,h/2), arc=k*Math.PI/2;
      const at=d=>{
        const parts=[[w-2*k,t=>[x+k+t,y]],[arc,t=>[x+w-k+k*Math.sin(t/k),y+k-k*Math.cos(t/k)]],[h-2*k,t=>[x+w,y+k+t]],[arc,t=>[x+w-k+k*Math.cos(t/k),y+h-k+k*Math.sin(t/k)]],
          [w-2*k,t=>[x+w-k-t,y+h]],[arc,t=>[x+k-k*Math.sin(t/k),y+h-k+k*Math.cos(t/k)]],[h-2*k,t=>[x,y+h-k-t]],[arc,t=>[x+k-k*Math.cos(t/k),y+k-k*Math.sin(t/k)]]];
        for(const [len,f] of parts){ if(d<=len) return f(d); d-=len; }
        return [x+k,y];
      };
      const all=2*(w+h-4*k)+4*arc, n=clamp(Math.round(all/26),12,44), pts=[];
      for(let q=0;q<=n;q++){ const t=q/n, p=at((all*(.04+t*1.05))%all), out=t<.1?3-t*30:t>.92?-(t-.92)*40:0; pts.push([p[0],p[1]-out]); }
      stroke(pts,1,420,140);
    }
    // A curved arrow, with a curl in the middle when there is room for one.
    function arrow(a,b,bend,curl){
      const dx=b[0]-a[0], dy=b[1]-a[1], L=Math.hypot(dx,dy)||1, nx=-dy/L, ny=dx/L;
      const wide=Math.abs(dx)>50, c=wide?[b[0]-dx*.06,b[1]-dy*.05+(a[1]-b[1])*.5]:[(a[0]+b[0])/2+nx*bend,(a[1]+b[1])/2+ny*bend], pts=[], N=curl?22:clamp(Math.round(L/16),3,9);
      for(let s=0;s<=N;s++){
        const t=s/N, u=1-t; let x=u*u*a[0]+2*u*t*c[0]+t*t*b[0], y=u*u*a[1]+2*u*t*c[1]+t*t*b[1];
        if(curl){ const z=clamp((t-.28)/.4,0,1), an=Math.PI*2*(z*z*(3-2*z)); x+=curl*((1-Math.cos(an))*nx+Math.sin(an)*dx/L); y+=curl*((1-Math.cos(an))*ny+Math.sin(an)*dy/L); }
        pts.push([x,y]);
      }
      stroke(pts,curl?.6:.9,420,260);
      const p=[c[0]*.3+b[0]*.7,c[1]*.3+b[1]*.7], an=Math.atan2(b[1]-p[1],b[0]-p[0]);
      const tip=s=>[b[0]-15*Math.cos(an+s),b[1]-15*Math.sin(an+s)];
      stroke([tip(.55),[b[0]-5*Math.cos(an+.35),b[1]-5*Math.sin(an+.35)],b],.5,110,660);
      stroke([b,[b[0]-6*Math.cos(an-.4),b[1]-6*Math.sin(an-.4)],tip(-.6)],.5,110,740);
    }

    const rectOf=n=>{ const a=o.app.getBoundingClientRect(), k=o.app.offsetWidth/a.width, r=n.getBoundingClientRect(); return {x:(r.left-a.left)*k,y:(r.top-a.top)*k,w:r.width*k,h:r.height*k}; };
    function spot(s){
      const ns=s.find(); if(!ns||!ns.length) return null;
      const rs=ns.map(rectOf).filter(r=>r.w&&r.h); if(!rs.length) return null;
      const x=Math.min(...rs.map(r=>r.x)), y=Math.min(...rs.map(r=>r.y));
      const r={x,y,w:Math.max(...rs.map(r=>r.x+r.w))-x,h:Math.max(...rs.map(r=>r.y+r.h))-y};
      if(s.grow){ r.x-=s.grow; r.w+=s.grow*2; }
      r.round=s.round==null?20:s.round;
      return r;
    }
    function paintHole(r){
      const W=o.app.offsetWidth, H=o.app.offsetHeight-(i<0?0:o.keep()), p=7, x=r.x-p, y=r.y-p, w=r.w+p*2, h=r.h+p*2, k=Math.min(r.round+p,w/2,h/2);
      el.querySelector('.tr-veil').setAttribute('d',`M0 0H${W}V${H}H0Z`+(w>p*2+1?`M${x+k} ${y}H${x+w-k}A${k} ${k} 0 0 1 ${x+w} ${y+k}V${y+h-k}A${k} ${k} 0 0 1 ${x+w-k} ${y+h}H${x+k}A${k} ${k} 0 0 1 ${x} ${y+h-k}V${y+k}A${k} ${k} 0 0 1 ${x+k} ${y}Z`:''));
    }
    // The light slides to the next thing instead of blinking over.
    function glide(r){
      cancelAnimationFrame(raf);
      const from=hole||{x:r.x+r.w/2,y:r.y+r.h/2,w:0,h:0,round:r.round}; hole=r;
      if(o.calm()){ paintHole(r); return; }
      const t0=performance.now(), f=()=>{ const t=clamp((performance.now()-t0)/300,0,1), e=ease(t), m=k=>from[k]+(r[k]-from[k])*e;
        if(!el) return; paintHole({x:m('x'),y:m('y'),w:m('w'),h:m('h'),round:m('round')}); if(t<1) raf=requestAnimationFrame(f); };
      f();
    }
    function draw(s,r){
      const W=o.app.offsetWidth, note=el.querySelector('.tr-note'), ink=el.querySelector('.tr-ink');
      const bar=rectOf(el.querySelector('.tr-bar'));
      ink.innerHTML=''; note.textContent=s.text.replace(/’/g,"'"); note.style.maxWidth=Math.min(300,W-48)+'px';
      el.dataset.on='false'; void note.offsetWidth;
      const nh=note.offsetHeight, nw=note.offsetWidth, tx=r.x+r.w*(s.at==null?.5:s.at);
      // Under the thing if the note fits there, else over it. On a very short
      // screen only the top of the thing is lit, which leaves room for the note.
      const need=nh+56, under=bar.y-(r.y+r.h)>=need, over=!under&&r.y>=need+8, below=!over;
      if(!under&&!over){ r.h=Math.max(44,bar.y-need-r.y); hole=r; paintHole(r); }
      const room=below?bar.y-(r.y+r.h)-nh-24:r.y-nh-24, gap=clamp(room*.5,40,s.gap||92);
      const ny=below?r.y+r.h+gap:r.y-gap-nh;
      const cx=clamp(W/2-(tx-W/2)*.25,24+nw/2,W-24-nw/2);
      note.style.left=(cx-nw/2)+'px'; note.style.top=ny+'px';
      seed=7919*(i+2);
      // Start off to one side, but never so far that a short arrow lies flat.
      const dir=tx<cx-4?-1:1, lean=Math.max(gap*.35,8), sx=clamp(tx-dir*lean,cx-nw/2+24,cx+nw/2-24);
      const a=[sx,below?ny-8:ny+nh+8], b=[tx,below?r.y+r.h+16:r.y-16];
      const len=Math.hypot(a[0]-b[0],a[1]-b[1]);
      loop(r);
      arrow(a,b,(below?1:-1)*dir*-Math.min(34,len*.28),len>74&&Math.abs(a[0]-b[0])<50?8:0);
      el.dataset.on='true';
    }
    // First page: the logo, drawn rays around it, and a hello.
    function hello(){
      const W=o.app.offsetWidth, H=o.app.offsetHeight, note=el.querySelector('.tr-note'), cx=W/2, cy=H*.34;
      const mark=el.querySelector('.tr-mark'); mark.style.left=(cx-44)+'px'; mark.style.top=(cy-44)+'px';
      note.textContent='Hi! Want a quick look around?'; note.style.maxWidth='260px';
      note.style.left=(cx-note.offsetWidth/2)+'px'; note.style.top=(cy+96)+'px';
      paintHole({x:0,y:0,w:0,h:0,round:0});
      seed=4421;
      [[-2.75,64,86],[-2.3,68,98],[-1.85,64,84],[-1.3,66,92],[-.85,68,100],[-.4,64,84]].forEach(([a,r1,r2],n)=>
        stroke([[cx+Math.cos(a)*r1,cy+Math.sin(a)*r1],[cx+Math.cos(a+.03)*(r1+r2)/2,cy+Math.sin(a+.03)*(r1+r2)/2],[cx+Math.cos(a)*r2,cy+Math.sin(a)*r2]],.7,160,260+n*60));
      stroke([0,1,2,3,4,5,6,7,8].map(n=>[cx-36+n*9,cy+72+(n%2?-4:4)]),.6,320,300);
      el.dataset.on='true';
    }
    function bar(){
      const last=i===o.steps.length-1;
      el.querySelector('.tr-count').textContent=i<0?'':`${i+1} of ${o.steps.length}`;
      el.querySelector('.tr-next span').textContent=i<0?'Show me':last?'Done':'Next';
      el.querySelector('.tr-skip').style.visibility=last?'hidden':'visible';
    }
    function step(n){
      if(dead) return;
      clearTimeout(wait);
      i=n; bar();
      el.dataset.on='false'; el.dataset.hello='false';
      const s=o.steps[i];
      if(o.tab()!==s.tab) o.go(s.tab);
      let tries=0;
      const look=()=>{
        if(dead) return;
        const ok=o.tab()===s.tab&&!o.moving(), r=ok?spot(s):null;
        if(!r){ if(++tries<50){ wait=setTimeout(look,40); return; } if(i<o.steps.length-1) step(i+1); else end(); return; }
        placed=[r.x,r.y,r.w,r.h].map(Math.round).join();
        glide(r); draw(s,r); wait=setTimeout(again,450);
      };
      wait=setTimeout(look,o.calm()?0:120);
    }
    function next(){ if(i<0||i<o.steps.length-1) step(i+1); else end(); }
    function end(){
      if(dead) return; dead=true;
      clearTimeout(wait); cancelAnimationFrame(raf); window.removeEventListener('resize',again);
      const gone=el; gone.dataset.open='false'; gone.inert=true;
      setTimeout(()=>gone.remove(),o.calm()?0:200);
      el=null; o.done(i);
    }
    // The page under it can change size or redraw: follow along.
    function again(){ if(dead||!el) return; if(i<0){ el.querySelector('.tr-ink').innerHTML=''; hello(); return; }
      const s=o.steps[i]; if(o.tab()!==s.tab||o.moving()) return; const r=spot(s), now=r&&[r.x,r.y,r.w,r.h].map(Math.round).join(); if(!r||now===placed) return; placed=now; hole=r; paintHole(r); draw(s,r); }

    el=document.createElement('div');
    el.className='tr'; el.dataset.a='tournext'; el.dataset.open='false';
    el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','A look around');
    el.innerHTML=`<svg class="tr-svg" aria-hidden="true"><path class="tr-veil" fill-rule="evenodd"/><g class="tr-ink"></g></svg>
      <span class="tr-mark" aria-hidden="true">${o.logo}</span><p class="tr-note" aria-live="polite"></p>
      <div class="tr-bar"><button class="tr-skip press" data-a="tourskip">Skip</button><span class="tr-count"></span><button class="tr-next press" data-a="tournext"><span></span></button></div>`;
    o.app.appendChild(el);
    window.addEventListener('resize',again);
    void el.offsetWidth; el.dataset.open='true';
    if(o.skipHello) step(0); else { el.dataset.hello='true'; bar(); hello(); }
    try{ el.querySelector('.tr-next').focus({preventScroll:true}); }catch(e){}
    return {next,end,again};
  }

  const TOUR_KEY='vtable_tour_seen';
  let tour=null, tourBack=0, tourPopped=false;
  function tourSteps(){
    const q=(s,root=app)=>[...root.querySelectorAll(s)], member=!guest();
    const day=member&&dayEl&&list.length;
    return [
      day&&{tab:'today',find:()=>q('.it[aria-current]',stage),text:list[baseIndex(list)].cd?'This is right now, counting down to what’s next':'This is what’s next for you'},
      day&&list.length>1&&{tab:'today',round:16,at:.34,find:()=>{ const c=stage.querySelector('.it[aria-current]'), n=c&&c.nextElementSibling; const low=n&&n.getBoundingClientRect().bottom>dock.getBoundingClientRect().top; return n&&n.classList.contains('it')&&!low?[n]:[c]; },text:'Swipe up, or tap any row, for the rest of your day'},
      day&&{tab:'today',round:16,find:()=>q('.daybtn',stage),text:'Tap the day to see another one, or your whole week'},
      {tab:'explore',round:16,grow:4,at:.4,find:()=>q('#v2-exb .row',stage).slice(0,clamp(Math.floor((app.offsetHeight-470)/72),2,4)),text:'Free rooms, your way home, exams. It all lives in Explore'},
      {tab:'explore',round:16,find:()=>q('.fld',stage),text:'Can’t find something? Just type it'},
      {tab:'friends',round:20,find:()=>{ const l=q('.row,.empty',stage).slice(0,3); return l.length?l:q('h1',stage); },text:'Add friends, pin your five closest, and see who’s free'},
      {tab:'today',round:22,find:()=>[ava],text:member?'Your courses, alerts and dark mode are in here. So is this tour':'Log in here to get your own day'}
    ].filter(Boolean);
  }
  function startTour(skipHello){
    if(tour||S.legacy) return;
    store.set(TOUR_KEY,true);
    tour={next(){},end(){ tour=null; },again(){}}; const mine=tour;
    closeMenus(false); if(pg) pagerEnd();
    Object.assign(S,{day:null,at:null,moved:false,q:'',fan:false,one:-1});
    Object.keys(tabScroll).forEach(k=>delete tabScroll[k]);
    const ready=()=>{
      if(tour!==mine) return;
      // A step in the history, so Back closes the tour instead of the app.
      tourPopped=false; history.pushState(null,'',location.href);
      const under=[stage,nav,ava,dock]; under.forEach(e=>{ e.inert=true; });
      tour=tourEngine({app,logo:LOGO(88),steps:tourSteps(),skipHello,calm,keep:()=>nav.offsetHeight,tab:()=>S.tab,
        moving:()=>!!pg||stage.dataset.out==='true',
        go:t=>slideTo(t,true),
        done:()=>{ tour=null; tourBack=performance.now()+500; if(!tourPopped) history.back(); under.forEach(e=>{ e.inert=false; }); if(S.tab!=='today') slideTo('today',true); else rerender(); }});
    };
    // Tours start from Today, once it has something to show.
    if(S.tab!=='today') go('today',{},'pop'); else rerender();
    let n=0; (function wait(){ if(S.tab==='today'&&stage.dataset.out!=='true'&&(dayEl||guest()||n>40)) ready(); else if(n++<60) setTimeout(wait,50); })();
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
    S.tab=TABS.includes(ALIAS[r]||r)||INNER_SCREENS.includes(ALIAS[r]||r)?(ALIAS[r]||r):'today';
    if(!signedIn()) S.tab='signin';
    if(INNER_SCREENS.includes(S.tab)) S.from=S.tab==='rooms'||S.tab==='exams'?'explore':'explore';
    renderScreen('none');
    app.addEventListener('click',onClick);
    stage.addEventListener('pointerdown',swipeDown,true);
    stage.addEventListener('pointermove',swipeMove,true);
    stage.addEventListener('pointerup',swipeUp,true);
    stage.addEventListener('pointercancel',swipeUp,true);
    app.addEventListener('input',onInput);
    app.addEventListener('keydown',onKey);
    app.addEventListener('pointerdown',()=>app.removeAttribute('data-kb'),true);
    window.addEventListener('hashchange',onHash);
    window.addEventListener('popstate',onHash);
    const net=()=>{ if(S.tab==='today') paintStrip(); };
    window.addEventListener('online',net); window.addEventListener('offline',net);
    document.addEventListener('vtable:data',onData);
    document.addEventListener('vtable:account',onData);
    window.addEventListener('resize',()=>{ if(pg) pagerEnd(); if(S.tab==='today'){ const hd=stage.querySelector('.dayhd'); if(hd) layoutPins(hd); place(false); paintStrip(); } });
    timers.push(setInterval(tick,1000),setInterval(slowTick,30000));
    if(L.friendsSignedIn()) L.loadFriendServer().then(()=>{ if(S.tab==='today'||S.tab==='friends') rerender(); });
    launch();
  }
  const timers=[];
  function unmount(){
    timers.forEach(clearInterval);
    window.removeEventListener('hashchange',onHash);
    if(tour){ tourPopped=true; tour.end(); }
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
