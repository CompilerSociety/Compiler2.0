const ISLAMABAD_TIMEZONE='Asia/Karachi';
const dateFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:ISLAMABAD_TIMEZONE,weekday:'long',day:'numeric',month:'long',year:'numeric'});
const timeFormatter=new Intl.DateTimeFormat('en-US',{timeZone:ISLAMABAD_TIMEZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true});
(function headerLiveClock(){
  const dayEl=document.getElementById('liveDay');
  const dateEl=document.getElementById('liveDate');
  const timeEl=document.getElementById('liveTime');
  function tick(){
    const now=new Date();
    const parts=dateFormatter.formatToParts(now);
    const weekday=parts.find(part=>part.type==='weekday')?.value||'';
    const day=parts.find(part=>part.type==='day')?.value||'';
    const month=parts.find(part=>part.type==='month')?.value||'';
    const year=parts.find(part=>part.type==='year')?.value||'';
    if(dayEl) dayEl.textContent=weekday;
    if(dateEl) dateEl.textContent=`${day} ${month} ${year}`;
    if(timeEl){
      const currentTime=timeFormatter.format(now);
      timeEl.textContent=currentTime;
      timeEl.title='Current time in Islamabad';
      timeEl.setAttribute('aria-label',`Current time in Islamabad: ${currentTime}`);
    }
  }
  tick();
  setInterval(tick,1000);
})();
(function mascotJump(){
  const mascot=document.getElementById('mascot');
  if(!mascot) return;
  function scheduleJump(){
    const delay=30000+Math.random()*10000; // 30-40s
    setTimeout(()=>{
      mascot.classList.add('is-jumping');
      setTimeout(()=>mascot.classList.remove('is-jumping'),700);
      scheduleJump();
    },delay);
  }
  scheduleJump();
})();
(function headerScrollHide(){
  let lastY=0;
  const hdr=document.querySelector('.hdr');
  if(!hdr||window.innerWidth>700) return;
  let ticking=false;
  window.addEventListener('scroll',()=>{
    if(!ticking){
      requestAnimationFrame(()=>{
        const y=window.scrollY;
        if(y>80&&y>lastY+10) hdr.classList.add('hidden');
        else if(y<lastY-10||y<80) hdr.classList.remove('hidden');
        lastY=y;
        ticking=false;
      });
      ticking=true;
    }
  },{passive:true});
})();

/* Extracted from index.html; order intentionally preserved for behavioural compatibility. */

let PROFILE_SYNC_IN_PROGRESS=false;
let PROFILE_AUTH_ACCOUNT=null;
let PROFILE_AUTH_PENDING=null;
const PROFILE_STORAGE_KEY='vtable_profile_nuid';
const PROFILE_COOKIE_KEY='vtable_profile';
let PROFILE_SUCCESS_TIMEOUT=null;
let PROFILE_MODAL_RETURN_FOCUS=null;
let PROFILE_MODAL_KEYDOWN_HANDLER=null;

// Profiles saved before AI was mapped to its timetable key still hold the bare
// roster code, which matches no department in TT — so every Today/Week pane
// comes back empty until the student signs in again. Repair those on read, and
// write the repair back so the next seedProfileSchedulePrefs() seeds the
// desktop tabs with the right department too.
//
// Deliberately limited to this one value: FSM department keys are mixed case
// ("BS Business Analytics"), so a hand-picked profile must pass through
// untouched rather than go near deptCodeToLabel's uppercasing.
function healProfileDepartment(profile){
  if(!profile) return profile;
  const dept=String(profile.department||'').trim().toUpperCase();
  if(dept!=='AI'&&dept!=='BAI') return profile;
  const healed={...profile,department:'BS AI'};
  setProfileCookie(healed);
  return healed;
}
function getProfileCookie(){
  // Prefer localStorage (works on file:// where cookies are blocked), fall back to cookie.
  try{
    const stored=localStorage.getItem(PROFILE_COOKIE_KEY);
    if(stored) return healProfileDepartment(JSON.parse(stored));
  }catch(err){ /* localStorage unavailable */ }
  const cookies=document.cookie ? document.cookie.split(';') : [];
  const match=cookies.map(cookie=>cookie.trim()).find(cookie=>cookie.startsWith(`${PROFILE_COOKIE_KEY}=`));
  if(!match) return null;
  try{
    return healProfileDepartment(JSON.parse(decodeURIComponent(match.slice(PROFILE_COOKIE_KEY.length+1))));
  }catch(err){
    return null;
  }
}
function setProfileCookie(profile){
  const json=JSON.stringify(profile);
  try{ localStorage.setItem(PROFILE_COOKIE_KEY,json); }catch(err){ /* ignore */ }
  // Also set a cookie when the protocol supports it (http/https).
  try{ document.cookie=`${PROFILE_COOKIE_KEY}=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax; Secure`; }catch(err){ /* ignore */ }
  // Every saved change also goes to the account (see "Account sync"). Guarded
  // because a profile heal can run before that section has initialised.
  try{ queueAccountSync(); }catch(err){ /* not ready yet */ }
}
function clearProfileCookie(){
  try{ localStorage.removeItem(PROFILE_COOKIE_KEY); }catch(err){ /* ignore */ }
  try{ document.cookie=`${PROFILE_COOKIE_KEY}=; path=/; max-age=0; SameSite=Lax; Secure`; }catch(err){ /* ignore */ }
}
function showProfileSuccessToast(message,isError){
  const toast=document.getElementById('profile-success-toast');
  const text=document.getElementById('profile-success-text');
  const icon=toast?.querySelector('.profile-success-icon');
  if(text && message) text.textContent=message;
  if(toast) toast.classList.toggle('is-error',Boolean(isError));
  if(icon) icon.textContent=isError?'✕':'✓';
  if(toast){
    toast.hidden=false;
    if(PROFILE_SUCCESS_TIMEOUT) clearTimeout(PROFILE_SUCCESS_TIMEOUT);
    PROFILE_SUCCESS_TIMEOUT=setTimeout(()=>{ if(toast) toast.hidden=true; },1800);
  }
}
function setProfileSyncVisible(visible){
  const row=document.getElementById('profile-sync-row');
  const help=document.getElementById('profile-sync-help');
  const status=document.getElementById('profile-status');
  if(row) row.hidden=!visible;
  if(help) help.hidden=!visible;
  if(status) status.hidden=!visible;
}
function setTimetableSelectorState(selectEl,placeholder,disabled){
  if(!selectEl) return;
  selectEl.innerHTML=`<option value="">${placeholder}</option>`;
  selectEl.disabled=Boolean(disabled);
}
function setTimetableDependencyHelp(id,message,visible){
  const el=document.getElementById(id);
  if(!el) return;
  el.textContent=message;
  el.hidden=!visible;
}
function setTimetableLiveBadge(text,state){
  const el=document.getElementById('tt-live-badge');
  if(!el) return;
  el.textContent=text;
  el.dataset.state=state||'';
  el.classList.toggle('is-syncing',state==='syncing');
  el.classList.toggle('is-live',state==='live');
  el.classList.toggle('is-cached',state==='cached');
  el.classList.toggle('is-error',state==='error');
  if(state==='error'){
    el.tabIndex=0;
    el.setAttribute('role','button');
    el.setAttribute('aria-label','Sync failed. Activate to retry syncing the timetable.');
    el.onclick=()=>refreshTimetableFromGoogleSheet();
    el.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){
        e.preventDefault();
        refreshTimetableFromGoogleSheet();
      }
    };
  }else{
    el.removeAttribute('tabindex');
    el.removeAttribute('role');
    el.removeAttribute('aria-label');
    el.onclick=null;
    el.onkeydown=null;
  }
}
function relativeTimeAgo(ms){
  if(!ms) return 'just now';
  const secs=Math.max(0,Math.round((Date.now()-ms)/1000));
  if(secs<60) return 'just now';
  const mins=Math.round(secs/60);
  if(mins<60) return `${mins} min${mins===1?'':'s'} ago`;
  const hrs=Math.round(mins/60);
  return `${hrs} hr${hrs===1?'':'s'} ago`;
}
function showProfileActions(saveVisible, deleteVisible){
  const actions=document.getElementById('profile-actions');
  const saveBtn=document.getElementById('profile-save-btn');
  const deleteBtn=document.getElementById('profile-delete-btn');
  if(actions) actions.hidden=!(saveVisible||deleteVisible);
  if(saveBtn) saveBtn.hidden=!saveVisible;
  if(deleteBtn) deleteBtn.hidden=!deleteVisible;
}
function buildSavedProfileFromDom(){
  const nuid=(document.getElementById('profile-nuid')?.value||document.getElementById('profile-nuid-display')?.textContent||'').trim().toUpperCase();
  const profile={
    nuid,
    name: document.getElementById('profile-card-top')?.textContent?.trim() || 'Student',
    section: document.getElementById('profile-section')?.value?.trim() || '-',
    department: document.getElementById('profile-department')?.textContent?.trim() || '-',
    batch: document.getElementById('profile-batch')?.textContent?.trim() || '-'
  };
  return profile;
}
function renderProfileCard(profile){
  const card=document.getElementById('profile-card');
  const registration=document.getElementById('profile-registration');
  const top=document.getElementById('profile-card-top');
  const nuidEl=document.getElementById('profile-nuid-display');
  const sectionEl=document.getElementById('profile-section');
  const batchEl=document.getElementById('profile-batch');
  const deptEl=document.getElementById('profile-department');
  if(!profile){
    if(card) card.hidden=true;
    if(registration) registration.hidden=true;
    return;
  }
  if(top) top.textContent=profile.name || 'Student';
  if(nuidEl) nuidEl.textContent=profile.nuid || '-';
  if(sectionEl) sectionEl.value=profile.section || '';
  if(batchEl) batchEl.textContent=profile.batch || '-';
  if(deptEl) deptEl.textContent=profile.department || '-';
  if(card) card.hidden=false;
  if(registration) registration.hidden=true;
  renderMyCoursesList();
}
function clearRegistrationFields(){
  ['profile-name','profile-section-input','profile-department-input','profile-batch-input'].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.value='';
  });
}
function resetProfileModal(){
  const input=document.getElementById('profile-nuid');
  const status=document.getElementById('profile-status');
  const card=document.getElementById('profile-card');
  const registration=document.getElementById('profile-registration');
  if(input) input.value='';
  clearRegistrationFields();
  PROFILE_AUTH_PENDING=null;
  hideProfileCodeStep();
  if(card) card.hidden=true;
  if(registration) registration.hidden=true;
  setProfileSyncVisible(true);
  showProfileActions(false,false);
  updateProfileAuthUi();
  if(status) status.textContent='Type your NU ID. We will email you a 6-digit code.';
}
/* ── Verified email sign-in ───────────────────────────────────────────────
   The server mints the session; this layer only carries the challenge id and
   the code between the two endpoints. The NU ID sent to request-code is
   validated server-side and the recipient is derived there, never here. */
// The HTTP status of the last /api/auth/me check (0 = network failure), so a
// caller can tell "signed out" (401) apart from "offline".
let PROFILE_AUTH_STATUS=0;
let PROFILE_AUTH_INFLIGHT=null;
function refreshAuthSession(){
  // Startup, the profile modal and the mobile shell can all ask at once; one
  // request answers them all.
  if(PROFILE_AUTH_INFLIGHT) return PROFILE_AUTH_INFLIGHT;
  PROFILE_AUTH_INFLIGHT=(async()=>{
    try{
      const res=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
      PROFILE_AUTH_STATUS=res.status;
      if(!res.ok){ PROFILE_AUTH_ACCOUNT=null; return null; }
      const data=await res.json().catch(()=>null);
      PROFILE_AUTH_ACCOUNT=(data&&data.account)||null;
      if(PROFILE_AUTH_ACCOUNT) applySavedAccount(PROFILE_AUTH_ACCOUNT);
      // The test account's dummy week replaces the real one; redraw with it.
      if(demoAccountActive()) document.dispatchEvent(new CustomEvent('vtable:data'));
      return PROFILE_AUTH_ACCOUNT;
    }catch(err){
      PROFILE_AUTH_STATUS=0;
      PROFILE_AUTH_ACCOUNT=null;
      return null;
    }finally{
      PROFILE_AUTH_INFLIGHT=null;
    }
  })();
  return PROFILE_AUTH_INFLIGHT;
}

/* ── Account sync ─────────────────────────────────────────────────────────
   The profile (section, My Courses overlay) and the friends address book are
   stored on the signed-in account, so a logout, a cleared browser or a second
   device gets them back. The browser copy is a cache of the account copy:
     - /api/auth/me returns the saved copy and its revision; a newer revision
       than this browser last saw replaces the local copy.
     - every local change marks the cache dirty and is PUT back, quoting the
       revision it was based on. A 409 means another device saved first, and
       its copy wins.
   Nothing is uploaded unless the local profile belongs to the session's NU
   ID, so one account's data never lands on another's account. */
const ACCOUNT_REV_KEY='vtable_account_rev';
const ACCOUNT_DIRTY_KEY='vtable_account_dirty';
const FRIENDS_STORAGE_KEY='vtable_friends_v1';
const ACCOUNT_PROFILE_FIELDS=['name','school','department','batch','section','manual','courses','courseRemoved','coursePrefsRevision'];
let ACCOUNT_SYNC_APPLYING=false;
let ACCOUNT_SYNC_TIMER=null;
let ACCOUNT_SYNC_QUEUE=Promise.resolve();

function readAccountMarker(key){
  try{ return JSON.parse(localStorage.getItem(key)||'null'); }catch(err){ return null; }
}
function writeAccountMarker(key,value){
  try{
    if(value===null) localStorage.removeItem(key);
    else localStorage.setItem(key,JSON.stringify(value));
  }catch(err){ /* storage unavailable */ }
}
function knownAccountRevision(nuid){
  const rec=readAccountMarker(ACCOUNT_REV_KEY);
  return rec&&rec.nuid===nuid?Number(rec.rev)||0:0;
}
function accountDirty(nuid){
  const rec=readAccountMarker(ACCOUNT_DIRTY_KEY);
  return Boolean(rec&&rec.nuid===nuid);
}
function readStoredFriends(){
  try{
    const list=JSON.parse(localStorage.getItem(FRIENDS_STORAGE_KEY)||'[]');
    return Array.isArray(list)?list:[];
  }catch(err){ return []; }
}
function accountOwnsLocalProfile(){
  const nuid=String(PROFILE_AUTH_ACCOUNT?.nuid||'').toUpperCase();
  const profile=getProfileCookie();
  return Boolean(nuid&&profile&&String(profile.nuid||'').trim().toUpperCase()===nuid);
}
function accountProfilePayload(profile){
  const out={};
  ACCOUNT_PROFILE_FIELDS.forEach(k=>{ if(profile[k]!==undefined) out[k]=profile[k]; });
  return out;
}
function adoptSavedAccount(nuid,saved){
  ACCOUNT_SYNC_APPLYING=true;
  try{
    if(saved.profile) setProfileCookie({...saved.profile,nuid});
    try{ localStorage.setItem(FRIENDS_STORAGE_KEY,JSON.stringify(saved.friends||[])); }catch(err){ /* ignore */ }
  }finally{
    ACCOUNT_SYNC_APPLYING=false;
  }
  writeAccountMarker(ACCOUNT_REV_KEY,{nuid,rev:saved.revision||0});
  writeAccountMarker(ACCOUNT_DIRTY_KEY,null);
  document.dispatchEvent(new CustomEvent('vtable:account'));
}
function applySavedAccount(account){
  const nuid=String(account.nuid||'').toUpperCase();
  const saved=account.saved;
  if(!nuid||!saved) return;
  const owns=accountOwnsLocalProfile();
  const known=knownAccountRevision(nuid);
  if(saved.profile&&(!owns||saved.revision>known)){
    adoptSavedAccount(nuid,saved);
    return;
  }
  // Nothing stored yet (first sign-in after this feature shipped), or edits
  // made here that never reached the server: upload them.
  if(owns&&(!saved.profile||accountDirty(nuid))) queueAccountSync(true);
}
function queueAccountSync(now){
  if(ACCOUNT_SYNC_APPLYING) return;
  const nuid=String(PROFILE_AUTH_ACCOUNT?.nuid||'').toUpperCase();
  const profile=getProfileCookie();
  const profileNuid=String(profile?.nuid||'').trim().toUpperCase();
  // Remember the edit even when signed out, so it is uploaded on next sign-in.
  if(profileNuid) writeAccountMarker(ACCOUNT_DIRTY_KEY,{nuid:profileNuid});
  if(!nuid||profileNuid!==nuid) return;
  clearTimeout(ACCOUNT_SYNC_TIMER);
  ACCOUNT_SYNC_TIMER=setTimeout(()=>{
    ACCOUNT_SYNC_QUEUE=ACCOUNT_SYNC_QUEUE.then(pushAccountProfile).catch(()=>{});
  },now?0:800);
}
async function pushAccountProfile(){
  if(!accountOwnsLocalProfile()) return;
  const nuid=String(PROFILE_AUTH_ACCOUNT.nuid).toUpperCase();
  const res=await fetch('/api/auth/me',{
    method:'PUT',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      revision:knownAccountRevision(nuid),
      profile:accountProfilePayload(getProfileCookie()),
      friends:readStoredFriends()
    })
  });
  const data=await res.json().catch(()=>null);
  if(res.ok&&data&&data.ok){
    writeAccountMarker(ACCOUNT_REV_KEY,{nuid,rev:data.revision});
    writeAccountMarker(ACCOUNT_DIRTY_KEY,null);
    return;
  }
  if(res.status===409&&data&&data.saved){
    adoptSavedAccount(nuid,data.saved);
    showProfileSuccessToast('Loaded your latest profile from another device');
  }
  // Anything else (offline, 5xx) stays dirty and is retried on the next change
  // or the next /api/auth/me.
}
window.queueAccountSync=queueAccountSync;
function profileAuthMatches(nuid){
  if(!PROFILE_AUTH_ACCOUNT) return false;
  return String(PROFILE_AUTH_ACCOUNT.nuid||'').trim().toUpperCase()===String(nuid||'').trim().toUpperCase();
}
/* A code request is remembered (per tab) from the moment it is sent, not from
   the moment the reply arrives. The browser generates the binding nonce
   itself, so if the reply is lost (timeout, flaky mobile data, a slow mail
   provider) the email may still arrive and the student can still verify it:
   /api/auth/verify accepts the NU ID + nonce in place of the challenge id.
   Without this, a sent code with a lost reply left no field to type it into,
   and the per-NU-ID cooldown then refused a new one. */
const AUTH_PENDING_KEY='vtable_otp_pending';
const AUTH_PENDING_TTL_MS=10*60*1000;
function newClientNonce(){
  const bytes=new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin='';
  bytes.forEach(b=>{ bin+=String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
let AUTH_PENDING_MEMORY=null;
function readAuthPending(){
  try{
    const stored=JSON.parse(sessionStorage.getItem(AUTH_PENDING_KEY)||'null');
    if(stored) return stored;
  }catch(err){ /* storage unavailable */ }
  return AUTH_PENDING_MEMORY;
}
function writeAuthPending(pending){
  AUTH_PENDING_MEMORY=pending||null;
  try{
    if(pending) sessionStorage.setItem(AUTH_PENDING_KEY,JSON.stringify(pending));
    else sessionStorage.removeItem(AUTH_PENDING_KEY);
  }catch(err){ /* storage unavailable: the in-memory copy still works */ }
}
// The live code request for this NU ID in this tab, or null.
function authPendingFor(nuid){
  const p=readAuthPending();
  if(!p||String(p.nuid||'').toUpperCase()!==String(nuid||'').trim().toUpperCase()) return null;
  if(!(Date.now()-Number(p.at)<AUTH_PENDING_TTL_MS)){ writeAuthPending(null); return null; }
  return p;
}
function clearAuthPending(){ writeAuthPending(null); }
function waitText(seconds){
  return seconds<90?`${seconds}s`:`${Math.ceil(seconds/60)} min`;
}
// Resolves to {pending, info, message}. Whenever it resolves, a code may be on
// its way and the caller must show the code field. It throws only when no code
// can have been sent for this request (bad NU ID, daily limit, provider
// refusal) and no earlier code for this NU ID is still waiting.
async function requestAuthCode(nuid){
  const pending={nuid,nonce:newClientNonce(),challengeId:null,email:'',at:Date.now()};
  const earlier=authPendingFor(nuid);
  let res=null;
  let data=null;
  try{
    res=await fetch('/api/auth/request-code',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({nuid,client_nonce:pending.nonce})
    });
    try{ data=await res.json(); }catch(err){ /* non-JSON error body */ }
  }catch(err){ /* network failure: the request may still have been served */ }

  if(res&&res.ok&&data&&data.ok===true){
    pending.challengeId=data.challenge_id||null;
    pending.email=data.email||'';
    writeAuthPending(pending);
    if(data.pin) return {pending,info:data,message:'This is a test account. Enter its PIN below.'};
    return {pending,info:data,message:data.delivery==='uncertain'
      ? `Your code is on its way to ${data.email||'your university email'}. It can take a minute or two to arrive.`
      : `Code sent to ${data.email||'your university email'}. It expires in 10 minutes.`};
  }
  // No reply, or a gateway error page instead of our JSON: the server may have
  // emailed a code before the reply was lost. Assume it did.
  if(!res||!data||res.status===504){
    writeAuthPending(pending);
    return {pending,info:null,
      message:'The connection dropped, but your code may already be on its way. Enter it below when it arrives.'};
  }
  // Refused by the cooldown: a code from an earlier request is still valid.
  // Keep its field on screen rather than stranding it.
  if(res.status===429&&data.error==='rate_limited'&&earlier){
    const wait=Number(res.headers.get('Retry-After'))||0;
    return {pending:earlier,info:null,
      message:`We already emailed you a code${earlier.email?` at ${earlier.email}`:''}. Enter it below`
        +(wait?`, or request a new one in ${waitText(wait)}.`:'.')};
  }
  // A definite refusal for this request; an earlier code (if any) still works.
  if(earlier){
    return {pending:earlier,info:null,
      message:`${(data&&data.message)||'Could not send a new code.'} Your earlier code still works, so enter it below.`};
  }
  const error=new Error((data&&data.message)||'Could not send the code.');
  error.status=res.status;
  error.code=(data&&data.error)||'';
  throw error;
}
async function verifyAuthCode(pending,code){
  const res=await fetch('/api/auth/verify',{
    method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      challenge_id:pending.challengeId||undefined,
      nuid:pending.nuid,
      client_nonce:pending.nonce,
      code
    })
  });
  let data=null;
  try{ data=await res.json(); }catch(err){ /* non-JSON error body */ }
  if(!res.ok||!data||data.ok!==true){
    const error=new Error((data&&data.message)||'That code could not be verified.');
    error.code=(data&&data.error)||'';
    // The code can never succeed now; the next press should request a new one.
    if(error.code==='invalid_challenge'||error.code==='too_many_attempts'){
      clearAuthPending();
      error.restart=true;
    }
    throw error;
  }
  clearAuthPending();
  PROFILE_AUTH_ACCOUNT=(data&&data.account)||null;
  return PROFILE_AUTH_ACCOUNT;
}
function showProfileCodeStep(message){
  const row=document.getElementById('profile-code-row');
  const help=document.getElementById('profile-code-help');
  const input=document.getElementById('profile-code');
  if(row) row.hidden=false;
  if(help){
    help.hidden=false;
    help.textContent=message||'We sent a 6-digit code to your university email. It expires in 10 minutes.';
  }
  if(input){ input.value=''; input.focus(); }
}
function hideProfileCodeStep(){
  const row=document.getElementById('profile-code-row');
  const help=document.getElementById('profile-code-help');
  const input=document.getElementById('profile-code');
  if(row) row.hidden=true;
  if(help){ help.hidden=true; help.textContent=''; }
  if(input) input.value='';
}
function updateProfileAuthUi(){
  const state=document.getElementById('profile-auth-state');
  const signout=document.getElementById('profile-signout-btn');
  if(state){
    state.hidden=!PROFILE_AUTH_ACCOUNT;
    state.textContent=PROFILE_AUTH_ACCOUNT?`Verified as ${PROFILE_AUTH_ACCOUNT.nuid}.`:'';
  }
  if(signout) signout.hidden=!PROFILE_AUTH_ACCOUNT;
}
async function verifyProfileCode(){
  const status=document.getElementById('profile-status');
  const input=document.getElementById('profile-code');
  const code=String(input?.value||'').trim();
  if(!PROFILE_AUTH_PENDING){
    if(status){ status.textContent='Press sync to send a code first.'; status.classList.add('is-error'); }
    return;
  }
  if(!/^\d{4,6}$/.test(code)){
    if(status){ status.textContent='Enter the 6-digit code from your email.'; status.classList.add('is-error'); }
    return;
  }
  if(PROFILE_SYNC_IN_PROGRESS) return;
  PROFILE_SYNC_IN_PROGRESS=true;
  if(status){ status.textContent='Verifying...'; status.classList.remove('is-error'); }
  const pending=PROFILE_AUTH_PENDING;
  try{
    await verifyAuthCode(pending,code);
    PROFILE_AUTH_PENDING=null;
    hideProfileCodeStep();
    updateProfileAuthUi();
    if(status) status.textContent='Verified. Loading your profile...';
    PROFILE_SYNC_IN_PROGRESS=false;
    await syncProfile();
  }catch(err){
    if(err&&err.restart){
      // Expired or out of attempts: drop the field so sync asks for a new code.
      PROFILE_AUTH_PENDING=null;
      hideProfileCodeStep();
    }
    if(status){ status.textContent=err.message||'That code could not be verified.'; status.classList.add('is-error'); }
  }finally{
    PROFILE_SYNC_IN_PROGRESS=false;
  }
}
function clearProfileStorage(){
  try{
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    // The account holds the real copy now; the next sign-in restores it.
    localStorage.removeItem(ACCOUNT_REV_KEY);
    localStorage.removeItem(ACCOUNT_DIRTY_KEY);
    // These are seeded from the profile, so the next user on a shared device
    // must not inherit the previous account's department/batch/section.
    localStorage.removeItem('fast_timetable_prefs');
    localStorage.removeItem('fast_showup_prefs');
    localStorage.removeItem('fast_exam_prefs');
  }catch(err){ /* ignore */ }
}
async function signOutProfile(){
  // Clear the device first: the revoke is best-effort and a slow network must
  // not leave the previous account's profile on screen.
  PROFILE_AUTH_ACCOUNT=null;
  clearProfileCookie();
  clearProfileStorage();
  // Friends are stored on the account too, so the next person to use this
  // device must not inherit this one's list.
  try{ localStorage.removeItem(FRIENDS_STORAGE_KEY); }catch(err){ /* ignore */ }
  resetProfileModal();
  const status=document.getElementById('profile-status');
  if(status) status.textContent='Signed out. Verify your university email to sign in again.';
  renderMyCoursesList();
  try{ refreshTTFilters(); if(document.getElementById('p0')?.classList.contains('on')) loadTT(); }catch(err){ /* timetable not loaded yet */ }
  showProfileSuccessToast('Signed out');
  try{ await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}); }catch(err){ /* already gone */ }
}
window.verifyProfileCode=verifyProfileCode;
window.authPendingFor=authPendingFor;
window.signOutProfile=signOutProfile;
window.clearProfileStorage=clearProfileStorage;
// ── Use the saved profile to pre-select the schedule tabs ──────────────
// School of Computing. PCS belongs here too - it appears as "BS PCS" in the
// computing timetable - and omitting it would cut those students out of the
// roster, and so out of every notification. Kept in step with lib/schools.mjs,
// which enforces the same list server-side.
const COMPUTING_DEPTS=['CS','AI','DS','CY','SE','PCS'];
function profileDeptCode(profile){
  return String(profile?.department||'').replace(/^BS\s+/i,'').trim().toUpperCase();
}
function profileFullBatch(profile){
  const b=String(profile?.batch||'').trim();
  return /^\d{2}$/.test(b) ? `20${b}` : b; // "25" -> "2025"
}
function profileIsComputing(profile){
  return COMPUTING_DEPTS.includes(profileDeptCode(profile));
}
// School of Management. Roster rows carry the seating-plan program code
// (BAF-1A -> BAF), while the business timetable keys the four BS programs by
// full name. MB, MSBA and PMG have no timetable, so they keep the bare code.
// Kept in step with lib/schools.mjs.
const BUSINESS_DEPT_LABELS={
  BAF:'BS Accounting & Finance',
  BBA:'BS Business Administration',
  BFT:'BS Fintech',
  BSBA:'BS Business Analytics'
};
const BUSINESS_DEPTS=[...Object.keys(BUSINESS_DEPT_LABELS),'MB','MSBA','PMG'];
// "BAF" or "BS Accounting & Finance" -> "BAF"; anything else -> "".
function businessDeptCode(department){
  const up=String(department||'').trim().toUpperCase();
  if(BUSINESS_DEPTS.includes(up)) return up;
  return Object.keys(BUSINESS_DEPT_LABELS).find(k=>BUSINESS_DEPT_LABELS[k].toUpperCase()===up)||'';
}
function profileIsBusiness(profile){
  if(profile?.school) return profile.school==='business';
  return Boolean(businessDeptCode(profile?.department));
}
function currentWeekdayName(){
  const d=new Intl.DateTimeFormat('en-US',{timeZone:ISLAMABAD_TIMEZONE,weekday:'long'}).format(new Date());
  return ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].includes(d)?d:'';
}
function _readPref(key){ try{ const r=localStorage.getItem(key); return r?JSON.parse(r):null; }catch(e){ return null; } }
function _writePref(key,val){ try{ localStorage.setItem(key,JSON.stringify(val)); }catch(e){} }
// Seed each tab's remembered-selection store from the profile.
// force=true (on save) overwrites; force=false (on load) only fills what is missing.
function seedProfileSchedulePrefs(profile,force){
  if(!profile) return;
  const deptLabel=String(profile.department||'').trim();     // "BS CS" (timetable value)
  const deptCode=profileDeptCode(profile);                   // "CS" (showup/exam value)
  const fullBatch=profileFullBatch(profile);                 // "2025"
  const sec=String(profile.section||'').trim().toUpperCase();
  const computing=profileIsComputing(profile);
  const today=currentWeekdayName();

  // Timetable
  const ttExisting=_readPref('fast_timetable_prefs');
  const tt=(force||!ttExisting)?{}:{...ttExisting};
  if(force||!ttExisting){
    if(computing) tt.school='computing';
    else if(profileIsBusiness(profile)) tt.school='business';
    tt.dept=deptLabel; tt.batch=fullBatch; tt.sec=sec; tt.course=tt.course||'';
  }
  if(today) tt.day=today; // requirement: default the timetable to the current day
  _writePref('fast_timetable_prefs',tt);

  // Show Up schedule
  if(force||!_readPref('fast_showup_prefs')){
    _writePref('fast_showup_prefs',{dept:deptCode,batch:fullBatch,sec});
  }
  // Exam schedule
  if(force||!_readPref('fast_exam_prefs')){
    _writePref('fast_exam_prefs',{dept:deptCode,batch:fullBatch});
  }
}
// Apply the profile to the Faculty Vault school selector (School of Computing for CS/AI/DS/CY/SE).
// Faculty-vault department names keyed by profile department code.
const FV_DEPT_BY_CODE={
  CS:'Computer Science',
  AI:'Artificial Intelligence & Data Science',
  DS:'Artificial Intelligence & Data Science',
  SE:'Software Engineering',
  CY:'Cyber Security'
};
function applyProfileToFacultyVault(){
  const profile=getProfileCookie();
  if(!profile) return;
  const schoolSel=document.getElementById('fv-school');
  const deptSel=document.getElementById('fv-dept');
  if(!schoolSel||schoolSel.value) return;
  schoolSel.value=profileIsComputing(profile)?'School of computing':'Sciences and Humanities';
  if(typeof onFvSchoolChange==='function') onFvSchoolChange(); // populates the dept options
  const wantDept=FV_DEPT_BY_CODE[profileDeptCode(profile)];
  if(deptSel&&wantDept&&[...deptSel.options].some(o=>o.value===wantDept)){
    deptSel.value=wantDept;
    if(typeof onFvDeptChange==='function') onFvDeptChange();
  }
}
// Re-apply the (now seeded) selections to whichever schedule panel is on screen.
function applyProfileToOpenScheduleTabs(){
  const on=id=>document.getElementById(id)?.classList.contains('on');
  try{
    if(on('p0')&&typeof refreshTTFilters==='function'){ refreshTTFilters(); if(typeof loadTT==='function') loadTT(); }
    if(on('p2')&&typeof initShowupSchedulePanel==='function') initShowupSchedulePanel();
    if(on('p3')&&typeof initExamSchedulePanel==='function') initExamSchedulePanel();
    if(on('p4')){ renderFacultyVault(); applyProfileToFacultyVault(); }
  }catch(e){ /* ignore */ }
}
function saveProfileCookie(){
  const status=document.getElementById('profile-status');
  const profile=buildSavedProfileFromDom();
  if(!profile.nuid){
    if(status) status.textContent='Sync a profile first before saving it.';
    return;
  }
  // The card only shows identity fields. Saving it must not wipe the course
  // overlay already stored for the same student.
  const existing=getProfileCookie();
  if(existing&&String(existing.nuid||'').trim().toUpperCase()===profile.nuid){
    ['school','manual','courses','courseRemoved','coursePrefsRevision'].forEach(k=>{
      if(existing[k]!==undefined) profile[k]=existing[k];
    });
  }
  setProfileCookie(profile);
  seedProfileSchedulePrefs(profile,true);
  renderProfileCard(profile);
  showProfileActions(false,true);
  setProfileSyncVisible(false);
  showProfileSuccessToast('Your profile has been saved');
  if(status) status.textContent='Profile saved locally on this browser.';
  closeProfileModal();
  applyProfileToOpenScheduleTabs();
}
function deleteSavedProfile(){
  if(!window.confirm('Delete this saved profile from this browser?')) return;
  // The saved courses live inside the profile cookie, so they go with it. The
  // timetable has to be rebuilt afterwards or it would keep offering the
  // "My Courses" department for a list that no longer exists.
  clearProfileCookie();
  clearProfileStorage();
  const input=document.getElementById('profile-nuid');
  if(input) input.value='';
  resetProfileModal();
  const status=document.getElementById('profile-status');
  if(status) status.textContent='Saved profile removed. You can sync again.';
  showProfileSuccessToast('Your profile has been deleted',true);
  closeProfileModal();
  renderMyCoursesList();
  try{ refreshTTFilters(); if(document.getElementById('p0')?.classList.contains('on')) loadTT(); }catch(e){ /* timetable not loaded yet */ }
}
function openProfileModal(){
  const backdrop=document.getElementById('profile-modal-backdrop');
  const input=document.getElementById('profile-nuid');
  const status=document.getElementById('profile-status');
  const registration=document.getElementById('profile-registration');
  const card=document.getElementById('profile-card');
  const modal=document.querySelector('.profile-modal');
  PROFILE_MODAL_RETURN_FOCUS=document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if(backdrop){ backdrop.hidden=false; }
  PROFILE_AUTH_PENDING=null;
  hideProfileCodeStep();
  updateProfileAuthUi();
  const savedProfile=getProfileCookie();
  const savedNuid=localStorage.getItem(PROFILE_STORAGE_KEY)||'';
  renderNotificationPrefs();
  if(input){
    input.value=savedProfile?.nuid || savedNuid || '';
  }
  // A code requested before the modal was closed (or the page reloaded) is
  // still valid; give its field back instead of making the student wait out
  // the cooldown for a new one.
  const waiting=authPendingFor(input?.value||'');
  if(waiting&&!profileAuthMatches(waiting.nuid)){
    PROFILE_AUTH_PENDING=waiting;
    showProfileCodeStep(`Enter the code we emailed${waiting.email?` to ${waiting.email}`:' you'}.`);
  }
  if(savedProfile){
    const verified=profileAuthMatches(savedProfile.nuid);
    setProfileSyncVisible(!verified);
    renderProfileCard(savedProfile);
    showProfileActions(false,true);
    if(card) card.hidden=false;
    if(registration) registration.hidden=true;
    if(status){
      status.textContent=verified
        ? `Verified as ${savedProfile.nuid}.`
        : 'Verify your university email to save scores and notifications.';
    }
  }else{
    setProfileSyncVisible(true);
    if(card) card.hidden=true;
    if(registration) registration.hidden=true;
    showProfileActions(false,false);
    if(status) status.textContent='Type your NU ID. We will email you a 6-digit code.';
  }
  // /api/auth/me is authoritative; the local cache may be stale after a cookie
  // expiry or a logout in another tab.
  refreshAuthSession().then(()=>{
    if(!backdrop || backdrop.hidden) return;
    updateProfileAuthUi();
    if(!savedProfile) return;
    const verified=profileAuthMatches(savedProfile.nuid);
    setProfileSyncVisible(!verified);
    if(status){
      status.textContent=verified
        ? `Verified as ${savedProfile.nuid}.`
        : 'Verify your university email to save scores and notifications.';
    }
  });
  const focusTarget=(savedProfile && card && !card.hidden)
    ? (document.getElementById('profile-save-btn') || document.getElementById('profile-delete-btn') || modal)
    : input || modal;
  window.requestAnimationFrame(()=>{ focusTarget?.focus?.(); });
  if(backdrop){
    backdrop.onclick=e=>{
      if(e.target===backdrop) closeProfileModal();
    };
  }
  if(!PROFILE_MODAL_KEYDOWN_HANDLER){
    PROFILE_MODAL_KEYDOWN_HANDLER=event=>{
      const activeBackdrop=document.getElementById('profile-modal-backdrop');
      if(!activeBackdrop || activeBackdrop.hidden) return;
      if(event.key==='Escape'){
        event.preventDefault();
        closeProfileModal();
        return;
      }
      if(event.key!=='Tab') return;
      const focusables=[...activeBackdrop.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled && el.offsetParent!==null);
      if(!focusables.length) return;
      const first=focusables[0];
      const last=focusables[focusables.length-1];
      if(event.shiftKey && document.activeElement===first){
        event.preventDefault();
        last.focus();
      }else if(!event.shiftKey && document.activeElement===last){
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown',PROFILE_MODAL_KEYDOWN_HANDLER,true);
  }
  document.body.style.overflow='hidden';
}
function closeProfileModal(){
  const backdrop=document.getElementById('profile-modal-backdrop');
  if(backdrop){ backdrop.hidden=true; }
  PROFILE_AUTH_PENDING=null;
  hideProfileCodeStep();
  document.body.style.overflow='';
  if(PROFILE_MODAL_RETURN_FOCUS instanceof HTMLElement){
    PROFILE_MODAL_RETURN_FOCUS.focus({preventScroll:true});
  }
}
function deptCodeToLabel(code){
  const normalized=(code||'').toUpperCase();
  if(BUSINESS_DEPT_LABELS[normalized]) return BUSINESS_DEPT_LABELS[normalized];
  switch(normalized){
    // Every roster row writes AI, never BAI — the timetable keys it "BS AI", so
    // without this case an AI profile carries a department no timetable has and
    // the student's Today/Week panes come back empty. BAI is kept only for rows
    // an older deptLabelToCode published to db/students/<year>.json.
    case 'AI': case 'BAI': return 'BS AI';
    case 'CS': return 'BS CS';
    case 'SE': return 'BS SE';
    case 'DS': return 'BS DS';
    case 'CY': return 'BS CY';
    default: return normalized || 'Unknown';
  }
}
// Inverse of deptCodeToLabel. A profile carries the timetable's department key
// ("BS CS"), but a roster row stores the short code ("CS", "BAI") — writing the
// label straight through would break the round trip back out via
// parseProfileFromStudent, which feeds every row through deptCodeToLabel.
function deptLabelToCode(label){
  // Dropping the "BS " prefix is the whole mapping: it produces exactly the
  // codes the roster already stores (CS, SE, DS, CY, AI) and the same value
  // profileDeptCode() feeds the show-up and exam tabs. "BS AI" used to be
  // special-cased to BAI, which no roster row, COMPUTING_DEPTS or
  // api/timetable.js ever recognised.
  return businessDeptCode(label)||String(label||'').trim().toUpperCase().replace(/^BS\s+/,'');
}
// Publish a just-registered student to the server-side roster so it knows they
// exist — the seating-plan email is otherwise the only thing that ever adds
// anyone, and it trails each new intake by months.
//
// FSC AND FSM ONLY. Both schools sign in from the roster, so a student it has
// not caught up with is added here. FSE students get exactly the same
// timetable features — their profile just lives in this browser's cookie and
// never leaves it.
//
// Strictly additive: the caller has already saved the profile locally, and a
// failure here must not cost the user that profile or block the UI. The server
// takes the roll no from the verified session; this only supplies the profile
// fields. Every failure path is a console warning and a false return, never a
// throw.
async function publishProfileToRoster(profile){
  try{
    if(!profileIsComputing(profile)&&!profileIsBusiness(profile)){
      // Not an error, and not worth a warning — this is the designed path for
      // FSE.
      return false;
    }
    const nuid=String(profile&&profile.nuid||'').trim().toUpperCase();
    const name=String(profile&&profile.name||'').trim();
    const section=String(profile&&profile.section||'').trim().toUpperCase();
    const department=deptLabelToCode(profile&&profile.department);
    if(!nuid||!name||!section||!department) return false;
    const res=await fetch('/api/register',{
      method:'POST',
      credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,section,department})
    });
    // On a static host with no serverless layer the catch-all rewrite answers
    // /api/register with index.html and a 200, so "did it work" has to be the
    // parsed ok flag rather than res.ok.
    let data=null;
    try{ data=await res.json(); }catch(err){ data=null; }
    if(!res.ok||!data||data.ok!==true){
      console.warn('Roster publish failed',res.status,(data&&data.message)||'');
      return false;
    }
    return true;
  }catch(err){
    console.warn('Roster publish failed',err);
    return false;
  }
}
function parseProfileFromStudent(student){
  const explicitDepartment=(student.department||'').trim().toUpperCase();
  const explicitSection=(student.section||'').trim().toUpperCase();
  const explicitBatch=(student.batch||'').trim();

  let department=explicitDepartment;
  let batch=explicitBatch;
  let section=explicitSection;

  if(!department || !batch || !section){
    const paper=(student.paper||'').trim();
    const rawMatch=paper.match(/([A-Za-z]{2,4})-?(\d+)([A-Za-z]\d*)?/i);
    if(rawMatch){
      department=rawMatch[1].toUpperCase();
      batch=rawMatch[2]||batch;
      section=(rawMatch[3]||'').toUpperCase();
    }
  }

  const sectionLabel = section || (batch ? `${batch}` : '') || (student.class || '').trim();
  return {
    name: student.name || 'Student',
    nuid: student.nuid || '',
    department: deptCodeToLabel(department),
    batch,
    section: sectionLabel,
    room: student.class || '-',
    // FSM classes live in the business timetable; FSC profiles have always
    // been read as computing without a school field.
    ...(businessDeptCode(department) ? {school:'business'} : {})
  };
}
function formatNuid(raw){
  const cleaned=String(raw||'').trim().toUpperCase().replace(/\s+/g,'');
  // Accept forms like 25i0632, 25I0632, 25-I-0632, 25I-0632 -> 25I-0632
  const m=cleaned.match(/^(\d{2})-?([A-Z])-?(\d{3,4})$/);
  if(m) return `${m[1]}${m[2]}-${m[3]}`;
  return cleaned;
}
// Valid NU ID = batch year 20-26 + campus letter (I,L,K,F,P,M) + exactly 4 digits.
// Returns an error message string if invalid, or null if valid.
function validateNuid(raw){
  const cleaned=String(raw||'').trim().toUpperCase().replace(/[\s-]+/g,'');
  if(!cleaned) return 'Please enter your NU ID first.';
  // The test account (lib/auth/demo.mjs) sits outside the real batch years.
  if(cleaned==='69I0420') return null;
  const year=cleaned.slice(0,2);
  if(!/^\d{2}$/.test(year) || Number(year)<22 || Number(year)>26){
    return 'Invalid NU ID: it must start with a batch year from 22 to 26 (e.g. 25I-0632).';
  }
  const letter=cleaned.slice(2,3);
  if(!/[ILKFPM]/.test(letter)){
    return 'Invalid NU ID: the year must be followed by a campus letter I, L, K, F, P or M (e.g. 25I-0632).';
  }
  const digits=cleaned.slice(3);
  if(!/^\d{4}$/.test(digits)){
    return 'Invalid NU ID: it must end with exactly 4 digits (e.g. 25I-0632).';
  }
  return null;
}
function getBatchFromNuid(nuid){
  const match=String(nuid||'').trim().match(/^(\d{2})/);
  return match ? match[1] : '';
}
function updateProfileRegistrationFields(nuid){
  const batchInput=document.getElementById('profile-batch-input');
  const registration=document.getElementById('profile-registration');
  const batch=getBatchFromNuid(nuid);
  // Start each lookup with a clean form so a previous entry never carries over.
  clearRegistrationFields();
  if(batchInput){ batchInput.value=batch; }
  // Do NOT reveal the form here; it is only shown after a lookup finds no match,
  // otherwise it flashes on screen while the data is still loading.
}
async function syncProfile(){
  if(PROFILE_SYNC_IN_PROGRESS) return;
  const input=document.getElementById('profile-nuid');
  const status=document.getElementById('profile-status');
  const card=document.getElementById('profile-card');
  const registration=document.getElementById('profile-registration');
  const top=document.getElementById('profile-card-top');
  const sectionEl=document.getElementById('profile-section');
  const batchEl=document.getElementById('profile-batch');
  const deptEl=document.getElementById('profile-department');
  const validationError=validateNuid(input?.value||'');
  if(validationError){
    if(status){ status.textContent=validationError; status.classList.add('is-error'); }
    if(card) card.hidden=true;
    return;
  }
  const nuid=formatNuid(input?.value||'');
  if(input) input.value=nuid;
  if(status) status.classList.remove('is-error');
  if(!PROFILE_AUTH_ACCOUNT) await refreshAuthSession();
  if(!profileAuthMatches(nuid)){
    // Everything that reads or writes a profile needs proof that the mailbox
    // belongs to this roll no. Request the code first, then rerun this function
    // after verifyProfileCode() has a session.
    if(card) card.hidden=true;
    if(registration) registration.hidden=true;
    if(status) status.textContent='Sending a code to your university email...';
    PROFILE_SYNC_IN_PROGRESS=true;
    try{
      const result=await requestAuthCode(nuid);
      // Show the field first: nothing after this may stand between a sent
      // code and somewhere to type it.
      PROFILE_AUTH_PENDING=result.pending;
      showProfileCodeStep(result.message);
      if(status){ status.textContent='Enter the 6-digit code we emailed you.'; status.classList.remove('is-error'); }
      try{
        updateProfileRegistrationFields(nuid);
        localStorage.setItem(PROFILE_STORAGE_KEY,nuid);
      }catch(err){ /* storage unavailable; the code step is already shown */ }
      return;
    }catch(err){
      // Fail closed. The public roster fallback is gone, and an auth outage
      // means there is no verified session to read this account with.
      if(status){ status.textContent=err.message||'Could not send the code.'; status.classList.add('is-error'); }
      return;
    }finally{
      PROFILE_SYNC_IN_PROGRESS=false;
    }
  }
  updateProfileRegistrationFields(nuid);
  localStorage.setItem(PROFILE_STORAGE_KEY,nuid);
  // Clean loading state: hide both the card and the registration form while fetching.
  if(card) card.hidden=true;
  if(registration) registration.hidden=true;
  if(status) status.textContent='Syncing profile...';
  PROFILE_SYNC_IN_PROGRESS=true;
  try{
    // /api/auth/me returns the roster row for the SESSION account only. The
    // batch-file read that used to live here is gone.
    const account=await refreshAuthSession();
    if(!account || !profileAuthMatches(nuid)){
      if(status){ status.textContent='We could not verify your session right now. Please try again.'; status.classList.add('is-error'); }
      if(card) card.hidden=true;
      return;
    }
    // A profile saved on the account (section, courses) beats the roster row:
    // it is what the student chose, and the roster can lag or list them twice.
    const saved=account.saved&&account.saved.profile;
    const match=account.student||null;
    const profile=(saved&&saved.department)?{...saved,nuid}:(match?parseProfileFromStudent(match):null);
    if(!profile){
      if(status) status.textContent='No student found for that NU ID.';
      if(card) card.hidden=true;
      if(registration) registration.hidden=false;
      return;
    }
    renderProfileCard(profile);
    const savedProfile=getProfileCookie();
    const hasSavedProfile=Boolean(savedProfile && String(savedProfile.nuid||'').trim().toUpperCase()===nuid);
    showProfileActions(!hasSavedProfile, hasSavedProfile);
    if(status) status.textContent=hasSavedProfile ? 'Profile synced successfully. Your saved profile is shown.' : 'Profile synced successfully. Save it locally to keep it on this browser.';
  }catch(err){
    if(status){ status.textContent='Unable to load profile right now.'; status.classList.add('is-error'); }
    if(card) card.hidden=true;
  }finally{
    PROFILE_SYNC_IN_PROGRESS=false;
  }
}
function registerProfile(){
  const status=document.getElementById('profile-status');
  const nuid=formatNuid(document.getElementById('profile-nuid')?.value||'');
  const validationError=validateNuid(nuid);
  if(validationError){
    if(status){ status.textContent=validationError; status.classList.add('is-error'); }
    return;
  }
  if(!profileAuthMatches(nuid)){
    if(status){ status.textContent='Verify your university email before saving this profile.'; status.classList.add('is-error'); }
    return;
  }
  const name=(document.getElementById('profile-name')?.value||'').trim();
  const section=(document.getElementById('profile-section-input')?.value||'').trim().toUpperCase();
  const departmentRaw=(document.getElementById('profile-department-input')?.value||'').trim();
  const batch=getBatchFromNuid(nuid);
  if(!name||!section||!departmentRaw){
    if(status){ status.textContent='Please fill in your name, section, and department.'; status.classList.add('is-error'); }
    return;
  }
  if(status) status.classList.remove('is-error');
  // The profile lives in this browser. For FSC and FSM students it is also
  // published to the server-side roster; FSE students are cookie-only (see
  // publishProfileToRoster).
  const profile={ nuid, name, section, batch, department: deptCodeToLabel(departmentRaw) };
  if(businessDeptCode(departmentRaw)) profile.school='business';
  setProfileCookie(profile);
  publishProfileToRoster(profile);
  seedProfileSchedulePrefs(profile,true);
  renderProfileCard(profile);
  showProfileActions(false,true);
  setProfileSyncVisible(false);
  showProfileSuccessToast('Your profile has been saved');
  if(status) status.textContent='Profile saved locally on this browser.';
  closeProfileModal();
  applyProfileToOpenScheduleTabs();
}
// Editing the section on an already-saved profile. Deliberately separate from
// registerProfile()/saveProfileCookie(): those commit a freshly-synced or
// freshly-typed profile wholesale, while this only ever changes the one
// field, on every existing tab that reads it, without the user re-entering
// anything else.
//
// The roster (db/students/*.json, written by /api/register) is deliberately
// NOT touched here — it's append-only by design (an anonymous POST must never
// be able to overwrite another student's row), so a changed section never
// reaches it. What actually decides who gets a class-change push is the
// separate push_subscriptions record written by /api/subscribe, keyed by this
// device's own endpoint, which syncNotificationPrefs() below re-sends.
function changeProfileSection(newSection){
  const profile=getProfileCookie();
  if(!profile) return;
  const input=document.getElementById('profile-section');
  const sec=String(newSection||'').trim().toUpperCase();
  if(!sec){ if(input) input.value=profile.section||''; return; }
  if(sec===String(profile.section||'').trim().toUpperCase()) return;
  const updated={...profile,section:sec};
  setProfileCookie(updated);
  seedProfileSchedulePrefs(updated,true);
  renderProfileCard(updated);
  applyProfileToOpenScheduleTabs();
  showProfileSuccessToast('Section updated to '+sec);
  if(typeof syncNotificationPrefs==='function') syncNotificationPrefs();
}
window.changeProfileSection=changeProfileSection;
window.openProfileModal=openProfileModal;
window.closeProfileModal=closeProfileModal;
window.syncProfile=syncProfile;
window.registerProfile=registerProfile;
window.publishProfileToRoster=publishProfileToRoster;
window.saveProfileCookie=saveProfileCookie;
window.deleteSavedProfile=deleteSavedProfile;
// ── Web Push: system-tray seat alerts when the seating plan updates ──────
const VAPID_PUBLIC_KEY='BGOmViIePhP9aBBqwrvit66eErJRLqqxStDMb4Hz5o4oqevUIngebRO5xCbJ8pBIAdzvrdDP6qqBq1sgGkO6teU';
const PUSH_SUBSCRIBE_URL='/api/subscribe';
/* ── Notification categories ─────────────────────────────────────────────
   Which kinds of push a student wants. Held on this device AND mirrored onto
   the server's subscription record, because the senders run in GitHub Actions
   and only ever see what /api/subscribe wrote. scripts/notifications/prefs.mjs
   is the source of truth for the key names and for what an absent preference
   means; keep the two in step.

   `room` is a DEAD SWITCH — no free-room digest sender exists yet, so the
   toggle stores and transmits the choice but nothing acts on it. It is
   rendered disabled rather than hidden so the plumbing stays exercised until
   the sender lands. See too_do.md. */
const NOTIF_PREFS_KEY='vtable_notif_prefs';
const NOTIFICATION_CATEGORIES=[
  {key:'cls',label:'Class changes',help:'Cancelled or rescheduled classes for your section.'},
  {key:'exam',label:'Exam schedule',help:'When a new exam schedule is published.'},
  {key:'show',label:'Show-up schedule',help:'When your show-up time or venue changes.'},
  {key:'seat',label:'Seating plan',help:'When your exam seat is assigned or moved.'},
  {key:'room',label:'Free-room digest',help:'Not built yet — this switch is reserved.',dead:true}
];
const NOTIF_PREFS_DEFAULT={cls:true,exam:true,show:true,seat:true,room:false};
function readNotifPrefs(){
  const stored=_readPref(NOTIF_PREFS_KEY)||{};
  const prefs={};
  NOTIFICATION_CATEGORIES.forEach(({key})=>{
    prefs[key]=typeof stored[key]==='boolean'?stored[key]:NOTIF_PREFS_DEFAULT[key];
  });
  return prefs;
}
function writeNotifPrefs(prefs){ _writePref(NOTIF_PREFS_KEY,prefs); }
function renderNotificationPrefs(){
  const prefs=readNotifPrefs();
  NOTIFICATION_CATEGORIES.forEach(({key,dead})=>{
    const input=document.getElementById(`notif-pref-${key}`);
    if(!input) return;
    input.checked=prefs[key]===true;
    input.disabled=Boolean(dead);
  });
}
// One POST shape for both "enable notifications" and a later preference edit,
// so the server record can never drift between the two paths.
async function postPushSubscription(profile,sub,prefs){
  const res=await fetch(PUSH_SUBSCRIBE_URL,{
    method:'POST', credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      name:profile.name||'',
      department:profile.department||'',
      section:profile.section||'',
      prefs,
      coursePrefs:{removed:profile.courseRemoved||[],added:profile.courses||[],revision:profile.coursePrefsRevision||0},
      subscription:sub
    })
  });
  if(!res.ok){
    // Show the server's actual reason (a 503 from api/subscribe.js means it
    // knows why — e.g. its GitHub credential is bad) instead of a bare
    // "HTTP 500" that tells the student nothing and points no one at the cause.
    let data=null;
    try{ data=await res.json(); }catch(e){ /* non-JSON error body */ }
    if(data&&data.detail) console.warn('Push subscribe unavailable:',data.detail);
    throw new Error((data&&data.message)||('HTTP '+res.status));
  }
}
// Push the current choices at the server's copy of this subscription. Silent
// when notifications were never enabled: there is nothing to update, and
// changing a toggle must never raise a permission prompt by itself.
let notificationSyncQueue=Promise.resolve();
function syncNotificationPrefs(){
  notificationSyncQueue=notificationSyncQueue.then(syncNotificationPrefsNow,syncNotificationPrefsNow);
  return notificationSyncQueue;
}
async function syncNotificationPrefsNow(){
  const profile=getProfileCookie();
  if(!profile||!profile.nuid) return;
  if(!('serviceWorker' in navigator)||!('PushManager' in window)) return;
  if(typeof Notification==='undefined'||Notification.permission!=='granted') return;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=reg?await reg.pushManager.getSubscription():null;
    if(!sub) return;
    await postPushSubscription(profile,sub,readNotifPrefs());
    setPushStatus('✓ Notification choices saved.');
  }catch(err){
    console.warn('syncNotificationPrefs failed:',err);
    setPushStatus('Saved on this device, but the server copy did not update. '+(err.message||err));
  }
}
function onNotificationPrefChange(key,checked){
  const prefs=readNotifPrefs();
  prefs[key]=Boolean(checked);
  writeNotifPrefs(prefs);
  renderNotificationPrefs();
  syncNotificationPrefs();
}
function _urlBase64ToUint8Array(base64String){
  const padding='='.repeat((4-base64String.length%4)%4);
  const base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
  const raw=atob(base64);
  const arr=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++) arr[i]=raw.charCodeAt(i);
  return arr;
}
async function registerServiceWorker(){
  if(!('serviceWorker' in navigator)) return null;
  try{ return await navigator.serviceWorker.register('/service-worker.js'); }
  catch(err){ console.warn('SW register failed:',err); return null; }
}
function setPushStatus(msg){
  const el=document.getElementById('profile-push-status');
  if(el) el.textContent=msg||'';
  // The phone view has its own status lines and cannot read the desktop
  // element (it is inside the hidden .shell). One hook, so both surfaces
  // report the same thing without duplicating enableSeatAlerts().
  if(typeof window.onPushStatus==='function'){
    try{ window.onPushStatus(msg||''); }catch(e){ /* never break the flow */ }
  }
}
async function enableSeatAlerts(){
  const profile=getProfileCookie();
  if(!profile||!profile.nuid){ setPushStatus('Save your profile first, then enable alerts.'); return; }
  // No sender targets FSE or FSM, and /api/subscribe now needs a verified
  // session. Say why here instead of letting them hit a 401 they cannot fix.
  if(!profileIsComputing(profile)){
    setPushStatus('Class alerts are only sent to School of Computing students. Your timetable works exactly the same either way.');
    return false;
  }
  if(!('serviceWorker' in navigator)||!('PushManager' in window)){
    setPushStatus('This browser does not support notifications.'); return;
  }
  if(window.isSecureContext===false){ setPushStatus('Alerts need HTTPS (open the deployed site).'); return; }
  const btn=document.getElementById('profile-bell-btn');
  if(btn) btn.disabled=true;
  setPushStatus('Requesting permission…');
  try{
    const permission=await Notification.requestPermission();
    if(permission!=='granted'){ setPushStatus('Notifications were blocked. Enable them in browser settings.'); if(btn) btn.disabled=false; return; }
    const reg=await registerServiceWorker();
    if(!reg){ setPushStatus('Could not start the notification worker.'); if(btn) btn.disabled=false; return; }
    await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub){
      sub=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:_urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
    }
    await postPushSubscription(profile,sub,readNotifPrefs());
    renderNotificationPrefs();
    setPushStatus('✓ Notifications are on for '+profile.nuid+'.');
    return true;
  }catch(err){
    console.warn('enableSeatAlerts failed:',err);
    setPushStatus('Could not enable alerts right now. '+(err.message||err));
    if(btn) btn.disabled=false;
    return false;
  }
}
/* ── Turning notifications OFF ────────────────────────────────────────────
   Two halves, and both of them matter:

     - the SERVER record is what the GitHub Actions senders iterate, so it has
       to be deleted or this device keeps being targeted;
     - the BROWSER subscription is what makes delivery possible at all, so
       dropping it is the half that holds even when the server write fails.

   Server first, and not by preference: the endpoint is the only handle the
   server record can be found by, and unsubscribing destroys it. */
async function deletePushSubscription(endpoint){
  const res=await fetch(PUSH_SUBSCRIBE_URL,{
    method:'DELETE', credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({endpoint})
  });
  if(!res.ok){
    let data=null;
    try{ data=await res.json(); }catch(e){ /* non-JSON error body */ }
    if(data&&data.detail) console.warn('Push unsubscribe unavailable:',data.detail);
    throw new Error((data&&data.message)||('HTTP '+res.status));
  }
}
async function disableSeatAlerts(){
  if(!('serviceWorker' in navigator)||!('PushManager' in window)){
    setPushStatus('This browser does not support notifications.'); return false;
  }
  // No "turning off…" progress line. The phone applies this optimistically —
  // the switch and the category list have already gone dark by the time this
  // runs — so a line saying it is still happening would contradict the screen.
  // Only the outcome is reported.
  let sub=null;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    sub=reg?await reg.pushManager.getSubscription():null;
  }catch(err){ console.warn('disableSeatAlerts lookup failed:',err); }
  if(!sub){ setPushStatus('Notifications are off.'); return true; }
  let serverCleared=true;
  try{ await deletePushSubscription(sub.endpoint); }
  catch(err){ serverCleared=false; console.warn('unsubscribe (server) failed:',err); }
  let localCleared=false;
  try{ localCleared=await sub.unsubscribe(); }
  catch(err){ console.warn('unsubscribe (browser) failed:',err); }
  if(!localCleared){
    // Still subscribed, so leaving the switch "off" would be a lie.
    setPushStatus('Could not turn notifications off. Try again in a moment.');
    return false;
  }
  setPushStatus(serverCleared
    ? 'Notifications are off.'
    : 'Notifications are off on this device. The stored copy clears on the next send.');
  return true;
}
// Is push actually live on THIS device right now? A stored preference is not
// evidence — permission can be revoked from browser settings, and a reinstalled
// service worker loses the subscription without telling the page. Ask the
// browser instead, so a switch built on this can never claim to be on while
// nothing is being delivered.
function pushAlertsSupported(){
  return ('serviceWorker' in navigator)&&('PushManager' in window)&&typeof Notification!=='undefined';
}
async function pushAlertsActive(){
  if(!pushAlertsSupported()||Notification.permission!=='granted') return false;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    return Boolean(reg&&await reg.pushManager.getSubscription());
  }catch(err){ return false; }
}
// Register the worker on load (no permission prompt yet — that needs a click).
registerServiceWorker();

// ── "Download V Table app" install prompt (PWA / Add to Home Screen) ──────
let _deferredInstallPrompt=null;
const PWA_DISMISS_KEY='pwa_install_dismissed_at';
function _isStandalone(){
  // The manifest asks for "fullscreen" (to drop the Android nav bar) and falls
  // back through standalone/minimal-ui, so an installed app can report any of
  // the three. Testing only for standalone made every fullscreen install look
  // uninstalled and re-showed the "Download V Table app" bar to people who
  // already had it. navigator.standalone covers iOS, which has no display-mode.
  return ['fullscreen','standalone','minimal-ui'].some(m=>window.matchMedia(`(display-mode: ${m})`).matches)
    || window.navigator.standalone===true;
}
function _isiOS(){
  const ua=window.navigator.userAgent||'';
  const iOS=/iphone|ipad|ipod/i.test(ua);
  const iPadOS=navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
  return iOS||iPadOS;
}
function _recentlyDismissed(){
  const t=Number(localStorage.getItem(PWA_DISMISS_KEY)||0);
  return t && (Date.now()-t) < 7*24*60*60*1000; // snooze 7 days after dismiss
}
function hideFloatingOverlays(){
  const iosSheet=document.getElementById('pwa-ios-sheet');
  const profileBackdrop=document.getElementById('profile-modal-backdrop');
  const compilerOverlay=document.getElementById('cr-overlay');
  const duckOverlay=document.getElementById('dh-overlay');
  const flappyOverlay=document.getElementById('fb-overlay');
  const gamePicker=document.getElementById('game-picker');
  const chessPicker=document.getElementById('chess-mode-picker');
  if(iosSheet) iosSheet.hidden=true;
  if(profileBackdrop) profileBackdrop.hidden=true;
  if(compilerOverlay) compilerOverlay.classList.remove('on');
  if(duckOverlay) duckOverlay.classList.remove('on');
  if(flappyOverlay) flappyOverlay.classList.remove('on');
  if(gamePicker) gamePicker.classList.remove('on');
  if(chessPicker) chessPicker.classList.remove('on');
}
function showInstallBar(){
  const bar=document.getElementById('pwa-install-bar');
  if(bar && !_isStandalone() && !_recentlyDismissed()) bar.hidden=false;
}
function hideInstallBar(){ const bar=document.getElementById('pwa-install-bar'); if(bar) bar.hidden=true; }
function initInstallPrompt(){
  const bar=document.getElementById('pwa-install-bar');
  const btn=document.getElementById('pwa-install-btn');
  const closeBtn=document.getElementById('pwa-install-close');
  const iosSheet=document.getElementById('pwa-ios-sheet');
  const iosClose=document.getElementById('pwa-ios-close');
  if(!bar) return;
  if(_isStandalone()) return; // already installed — never nag

  // Android / desktop Chrome: the browser fires this when installable.
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault();
    _deferredInstallPrompt=e;
    showInstallBar();
  });
  window.addEventListener('appinstalled',()=>{ _deferredInstallPrompt=null; hideInstallBar(); });

  // iOS Safari has no beforeinstallprompt — show the bar and guide via a sheet.
  if(_isiOS()) showInstallBar();

  btn?.addEventListener('click',async ()=>{
    if(_deferredInstallPrompt){
      _deferredInstallPrompt.prompt();
      try{ await _deferredInstallPrompt.userChoice; }catch(e){}
      _deferredInstallPrompt=null;
      hideInstallBar();
    }else if(_isiOS()&&iosSheet){
      hideFloatingOverlays();
      iosSheet.hidden=false; // show Add to Home Screen instructions
    }else{
      hideInstallBar();
    }
  });
  closeBtn?.addEventListener('click',()=>{ localStorage.setItem(PWA_DISMISS_KEY,String(Date.now())); hideInstallBar(); });
  iosClose?.addEventListener('click',()=>{ if(iosSheet) iosSheet.hidden=true; });
  iosSheet?.addEventListener('click',e=>{ if(e.target===iosSheet) iosSheet.hidden=true; });
}
function initTabKeyboardNavigation(){
  const tabs=[...document.querySelectorAll('[role="tab"]')];
  if(!tabs.length) return;
  tabs.forEach((tab,index)=>{
    tab.addEventListener('keydown',event=>{
      const key=event.key;
      let nextIndex=-1;
      if(key==='ArrowRight'||key==='ArrowDown') nextIndex=(index+1)%tabs.length;
      else if(key==='ArrowLeft'||key==='ArrowUp') nextIndex=(index-1+tabs.length)%tabs.length;
      else if(key==='Home') nextIndex=0;
      else if(key==='End') nextIndex=tabs.length-1;
      if(nextIndex>=0){
        event.preventDefault();
        const nextTab=tabs[nextIndex];
        nextTab.focus();
        const control=nextTab.getAttribute('aria-controls');
        if(control){
          const panelIndex=parseInt(control.replace(/^p/,''),10);
          if(Number.isFinite(panelIndex)) sw(panelIndex);
        }
      }
    });
  });
}
initInstallPrompt();
initTabKeyboardNavigation();
window.enableSeatAlerts=enableSeatAlerts;
window.disableSeatAlerts=disableSeatAlerts;
window.pushAlertsActive=pushAlertsActive;
window.pushAlertsSupported=pushAlertsSupported;
window.onNotificationPrefChange=onNotificationPrefChange;
window.applyProfileToFacultyVault=applyProfileToFacultyVault;
document.getElementById('profile-launcher')?.addEventListener('click',openProfileModal);
document.getElementById('profile-modal-backdrop')?.addEventListener('click',event=>{ if(event.target.id==='profile-modal-backdrop') closeProfileModal(); });
// On load, seed the schedule tabs from an existing saved profile (fills only what
// the user hasn't already chosen; the current day is always refreshed).
try{ const _savedProfile=getProfileCookie(); if(_savedProfile) seedProfileSchedulePrefs(_savedProfile,false); }catch(e){}

/* Extracted from index.html; order intentionally preserved for behavioural compatibility. */

/* ══════════════════════════════════════════
   TIMETABLE DATA
══════════════════════════════════════════ */
let TT={};
// The school TT currently holds. Kept beside TT because the two are only
// meaningful together - see refreshTimetableFromGoogleSheet.
let TT_SCHOOL='computing';
// Every school's timetable as it was last loaded into TT, keyed by school.
// My Courses resolves against this so a saved course is looked up in exactly
// the data the picker offered it from. ROOM_TT is a near-miss for that job: it
// is fetched separately and can disagree — it was missing the 2026 batch that
// TT had, which silently resolved a perfectly valid saved course to nothing.
const TT_BY_SCHOOL={};
// Hand-maintained repeat (yellow) courses, loaded from db/repeat-<school>.json.
// Lets you list repeat classes without regenerating from the Google Sheet.
let MANUAL_REPEAT=[];

const DEFAULT_BLOCK_FLOORS={
  A:{
    0:["A-01","A-02","A-03","A-04","A-Audi"],
    1:["A-101","A-102","A-103","A-104"],
    2:["A-201","A-202","A-203","A-210","A-211","A-CALL-1","A-CALL-2"],
    3:["A-301","A-302","A-303","A-305","A-310","A-311","A-314","A-315","A-316","A-Mehran 1","A-Mehran 2","A-CALL-3"],
    Labs:["A-KK-I","A-KK-II","A-KK-III","A-Khyber I","A-Khyber II","A-Khyber III","A-Khyber IV"],
  },
  B:{
    0:["B-019","B-020","B-027","B-028","B-030"],
    1:["B-119","B-127","B-129","B-130"],
    2:["B-227","B-229","B-230","B-Rawal Lab 3","B-DLD Lab"],
    Labs:["B-Phy","B-Ckt","B-Poth","B-Wshop","B-Comp-I","B-Comp-II","B-Comp-III","B-Koh","B-IPC","B-Elect","B-Mdel","B-Cont"],
  },
  C:{
    1:["C-110"],
    2:["C-Margala 1","C-Margala 2","C-Margala 3","C-Margala 4"],
    3:["C-301","C-302","C-303","C-304","C-305","C-306","C-307","C-308","C-309","C-310","C-311"],
    4:["C-401","C-402","C-403","C-404","C-405","C-406","C-407","C-408","C-409","C-410"],
    5:["C-Rawal 1","C-Rawal 4","C-GPU Lab"],
  },
  D:{
    2:["D-IT Lab 1","D-IT Lab 2","D-IT Lab 3","D-IT Lab 4"],
    3:["D-301","D-302","D-303","D-304","D-305","D-306","D-311","D-312","D-313","D-314","D-315","D-316"],
    4:["D-401","D-402","D-403","D-404","D-405","D-406","D-411","D-412","D-413","D-414","D-415","D-416"],
    5:["D-501","D-502","D-503","D-504","D-505","D-506"],
  },
};
let BLOCK_FLOORS=cloneFloors(DEFAULT_BLOCK_FLOORS);

const DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
// Section key used by the generator for batch-wide classes the sheet lists
// without a section letter. Never shown as a pickable section — it is merged
// into whatever section the student selects.
const ALL_SECTIONS="ALL";
/* ── Game leaderboards ──────────────────────────────────────────────────
   Scores live in MongoDB and are read live, so a board is never staler than
   the moment it is drawn. There used to be a second path here that fell back
   to a committed JSON copy of the scores; that copy no longer exists, and it
   could not have been current anyway — it was only as fresh as the last
   commit. /db/leaderboard.json still resolves (vercel.json rewrites it to
   /api/db), so the constant below stays as a genuine second try against a
   different endpoint rather than a stale mirror. */
const LB_STATIC_PATHS={
  compiler_run:'/db/leaderboard.json',
  duck_hunter:'/db/leaderboard-duck-hunter.json',
  flappy_bird:'/db/leaderboard-flappy-bird.json',
};
/* Submit a score. Returns {entries, status} — status is '' on success, or a
   message to show the player. Shared by all three games so they report a
   failure the same way; they previously each rolled their own and two of them
   set the message without repainting, so it only surfaced on the next poll or
   the next time the game was opened, long after the run it belonged to. */
async function submitLeaderboardScore(game,profile,score){
  try{
    // Identity is the session cookie, not this payload. The server derives the
    // roll number and display fields from it, so nothing here can claim to be
    // another student.
    const res=await fetch('/api/leaderboard',{
      method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'same-origin',
      body:JSON.stringify({game,score})
    });
    let data=null;
    try{ data=await res.json(); }catch(e){ /* non-JSON error body */ }
    if(!res.ok){
      // 401 means no verified session: saving a public score requires sign-in.
      // Every other error carries a message written to be plain and blameless;
      // the operator-facing cause comes back as data.detail for the console.
      if(data&&data.detail) console.warn('Leaderboard save unavailable:',data.detail);
      let msg='Could not submit score.';
      if(res.status===401) msg='Sign in to save your score.';
      else if(data&&data.message) msg=data.message;
      let entries=[];
      try{ entries=await fetchLeaderboard(game); }catch(e){ /* leave empty */ }
      return {entries,status:msg};
    }
    return {entries:(data&&data.leaderboard)||[],status:''};
  }catch(err){
    let entries=[];
    try{ entries=await fetchLeaderboard(game); }catch(e){ /* leave empty */ }
    return {entries,status:'Could not submit score — you appear to be offline.'};
  }
}
async function fetchLeaderboard(game){
  const q=game&&game!=='compiler_run'?`?game=${encodeURIComponent(game)}`:'';
  try{
    const res=await fetch(`/api/leaderboard${q}`,{cache:'no-store'});
    if(!res.ok) throw new Error(`API ${res.status}`);
    const data=await res.json();
    return data.leaderboard||[];
  }catch(apiErr){
    const path=LB_STATIC_PATHS[game]||LB_STATIC_PATHS.compiler_run;
    console.warn(`Leaderboard API unavailable (${apiErr.message}); retrying via ${path}`);
    const res=await fetch(`${path}?cachebust=${Date.now()}`,{cache:'no-store'});
    if(!res.ok) throw new Error(`static leaderboard HTTP ${res.status}`);
    const data=await res.json();
    return data.leaderboard||[];
  }
}
// Merge batch-wide entries into a section's own list, skipping any the section
// already lists (same course, room and time) so nothing appears twice.
function mergeSectionEntries(secData,allData){
  const seen=new Set(secData.map(e=>`${e.name||e.c}|${e.location||e.l}|${e.time||e.t}`));
  return secData.concat(allData.filter(e=>!seen.has(`${e.name||e.c}|${e.location||e.l}|${e.time||e.t}`)));
}
const DAYNAMES=["SUN","MON","TUE","WED","THU","FRI","SAT"];
const CLASSROOM_SLOTS=["08:30-09:50","10:00-11:20","11:30-12:50","01:00-02:20","02:30-03:50","03:55-05:15","05:20-06:40","06:45-08:05"];
const LAB_SLOTS=["08:30-11:15","11:30-02:15","02:30-05:15","05:20-08:05"];
const SLOTS=CLASSROOM_SLOTS.concat(LAB_SLOTS);
function floorLabel(f){
  if(f==='0') return 'Ground Floor';
  if(f==='Labs') return 'Labs';
  if(isNaN(f)) return `${f} (Special)`;
  return `Floor ${f}`;
}
function sortFloorKeys(keys){
  return [...keys].sort((a,b)=>{
    if(a==='Labs') return 1;
    if(b==='Labs') return -1;
    return Number(a)-Number(b);
  });
}
function syncBlockLabsSections(floors){
  Object.keys(floors).forEach(block=>{
    const labs=[];
    const extraLabs=(floors[block].Labs||[]).slice();
    Object.entries(floors[block]).forEach(([key,rooms])=>{
      if(key==='Labs') return;
      (rooms||[]).forEach(room=>{
        if(isLabRoom(room)&&!labs.some(x=>sameRoom(x,room))) labs.push(room);
      });
    });
    extraLabs.forEach(room=>{
      if(!labs.some(x=>sameRoom(x,room))) labs.push(room);
    });
    labs.sort((a,b)=>normalizeRoomName(a).localeCompare(normalizeRoomName(b),undefined,{numeric:true}));
    floors[block].Labs=labs;
  });
}
function isLabRoom(room){
  const r=normalizeRoomName(room);
  if(/^D-IT LAB \d+$/i.test(r)) return true;
  if(/^D-LAB/i.test(r)) return true;
  if(/^C-MARGALA \d+$/i.test(r)) return true;
  if(/^C-RAWAL \d+$/i.test(r)) return true;
  if(/^C-GPU LAB$/i.test(r)) return true;
  if(/^A-(MEHRAN|CALL|KK|KHYBER)/i.test(r)) return true;
  if(/^A-AUDI$/i.test(r)) return true;
  if(/^B-(RAWAL LAB|DLD LAB|PHY|CKT|POTH|WSHOP|COMP-|KOH|IPC)/i.test(r)) return true;
  if(/^D-AUDI$/i.test(r)) return true;
  if(/CYBER/i.test(r)) return true;
  return false;
}
function slotsForRoom(room,day){
  const date=roomDateForDay(day);
  updateRoomMode(date);
  return isExamSeason?ExamRooms.slots(date,ROOM_SEATING):(isLabRoom(room)?LAB_SLOTS:CLASSROOM_SLOTS);
}
function isLabFloor(floorName){
  if(!floorName) return false;
  return /^labs$/i.test(floorName);
}


/* ══════════════════════════════════════════
   LIVE GOOGLE SHEET SYNC
   - Pulls Monday–Saturday tabs from your Google Sheet
   - Rebuilds TT in the same shape used by Class Timetable and Free Rooms
   - Refreshes every 10 minutes without redeploying on Vercel
══════════════════════════════════════════ */
const SCHOOLS={
  computing:{id:"1vlTuotLw34fedME3gNQj09cZw-todVomxAiu5P1wZ6Q",tabs:["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],label:"Computing (FSC)"},
  engineering:{id:"1fL2TWhPgbPc2d66vm_KywTpdsGBIaBLqlmz4JLPudCw",tabs:["Classes Schedule FA26 "],coursesTab:"Course Allocation FA26",label:"Engineering (FSE)"},
  business:{id:"1AnFQQhv9lu4grESE2ypbDG7E1QOPGgGCRiejem5ocPw",tabs:["Timetable"],label:"Business (FSM)"},
};
const GOOGLE_SHEET_ID=SCHOOLS.computing.id;
const GOOGLE_SHEET_TABS=SCHOOLS.computing.tabs;
const GOOGLE_SHEET_REFRESH_MS=15*60*1000;
const CD_SHEET_REFRESH_MS=15*60*1000;
let _sheetTimer=null;
let _cdSheetTimer=null;
let _roomTTTimer=null;
let _sheetHadSuccessfulLoad=false;
let _timetableLastSyncMs=0;
let CD_ROOM_OCCUPANCY={};
let _cdSheetLastSync=null;

/* ── Free Rooms: block → timetable sources ──
   The Free Rooms panel decides whether a room is busy by scanning the
   right school timetables for that block, independent of the school
   chosen on the Class Timetable panel:
     Block A → FSC (computing) + FSM (business)
     Block B → FSC (computing) + FSE (engineering)
     Block C/D → FSC (computing) only
   Each school's db/timetables/{school}.json is loaded into ROOM_TT. */
let ROOM_TT={computing:{},business:{},engineering:{}};
const BLOCK_SOURCES={A:['computing','business'],B:['computing','engineering'],C:['computing','business'],D:['computing']};
// The single source-selection switch. Recomputed against campus dates on every
// room render/query and data refresh; never tied to the selected exam school.
let isExamSeason=false;
// Exam period (campus dates, inclusive). Inside it Free Rooms reads room
// bookings from the seating plan instead of the class timetables, and the
// phone's Today screen stops showing lecture cards. Both '' switches exam
// mode off entirely: Free Rooms runs on the class timetables, even on dates
// the published exam schedules or seating plan still cover. Off since the
// 2nd Sessional, Fall 2026 (Oct 29 - Nov 2), ended.
const EXAM_SEASON={start:'',end:''};
const EXAM_MODE=Boolean(EXAM_SEASON.start&&EXAM_SEASON.end);
let ROOM_EXAMS=[],ROOM_SEATING=null,roomExamStatus='loading',roomExamUpdated=0,roomExamRequest=null;
let roomCoverageCache=null,examRoomInventory=null,examRoomFloors=null;
function roomDateForDay(day){
  const today=ExamRooms.dateKey(new Date());
  if(!day) return today;
  const date=new Date(today+'T12:00:00Z');
  const target=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(day);
  if(target>=0) date.setUTCDate(date.getUTCDate()+(target-date.getUTCDay()+7)%7);
  return date.toISOString().slice(0,10);
}
function updateRoomMode(date=roomDateForDay()){
  const inWindow=EXAM_MODE&&date>=EXAM_SEASON.start&&date<=EXAM_SEASON.end;
  isExamSeason=EXAM_MODE&&(inWindow||ExamRooms.inSeason(date,ROOM_EXAMS,ROOM_SEATING));
  return isExamSeason;
}
function canonicalExamRoom(room){
  if(examRoomFloors!==BLOCK_FLOORS){
    examRoomFloors=BLOCK_FLOORS;
    examRoomInventory=new Set(Object.values(BLOCK_FLOORS).flatMap(floors=>Object.values(floors).flat()).map(normalizeRoomName));
  }
  const canonical=normalizeRoomName(canonicalizeLoc(room));
  return examRoomInventory.has(canonical)?canonical:null;
}
function roomAvailabilityMessage(day){
  if(demoAccountActive()&&demoExamMode()) return 'Exam mode is on for this test account. During exams, free rooms follow the seating plan, so this list is off.';
  const date=roomDateForDay(day);
  updateRoomMode(date);
  // With exam mode off, rooms come from the class timetables alone, so the
  // exam-data checks below have nothing to hold back.
  if(!EXAM_MODE) return '';
  if(roomExamStatus==='error'){
    return 'Could not check exam dates. Room availability is temporarily unavailable. The check will retry automatically.';
  }
  if(roomExamStatus!=='ready'||Date.now()-roomExamUpdated>GOOGLE_SHEET_REFRESH_MS*2){
    return 'Room availability is unavailable while exam dates are being checked. Please retry shortly.';
  }
  if(isExamSeason&&(!roomCoverageCache||roomCoverageCache.date!==date||roomCoverageCache.seating!==ROOM_SEATING||roomCoverageCache.exams!==ROOM_EXAMS||roomCoverageCache.floors!==BLOCK_FLOORS)){
    roomCoverageCache={date,seating:ROOM_SEATING,exams:ROOM_EXAMS,floors:BLOCK_FLOORS,ok:ExamRooms.coverage(date,ROOM_EXAMS,ROOM_SEATING,canonicalExamRoom)};
  }
  if(isExamSeason&&!roomCoverageCache.ok){
    return 'Exams are scheduled. Room availability will appear when a complete seating plan for '+date+' is available.';
  }
  return '';
}
async function refreshRoomExamData(){
  if(roomExamRequest) return roomExamRequest;
  roomExamRequest=(async()=>{
    const fetchDoc=async path=>{
      const url=new URL(path,window.location.href);
      url.searchParams.set('cachebust',String(Date.now()));
      const response=await fetch(url.href,{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!response.ok) throw new Error('Room source unavailable');
      return response.json();
    };
    const schools=['computing','business','engineering'];
    const results=await Promise.allSettled([
      ...schools.map(s=>fetchDoc('/api/db?doc=exams/'+s)),
      fetchDoc('/api/db?doc=seating/plan')
    ]);
    const schedules=results.slice(0,3);
    const valid=schedules.every(r=>r.status==='fulfilled'&&(Array.isArray(r.value?.exams)||Array.isArray(r.value?.flat_exams)));
    // Keep prior dates on failure only as evidence of exams, never as proof of free rooms.
    if(valid) ROOM_EXAMS=schedules.map((r,i)=>({...r.value,school:schools[i]}));
    ROOM_SEATING=results[3].status==='fulfilled'?results[3].value:null;
    roomExamStatus=valid?'ready':'error';
    roomExamUpdated=Date.now();
    updateRoomMode();
  })().finally(()=>{roomExamRequest=null;});
  return roomExamRequest;
}


function cloneFloors(obj){return JSON.parse(JSON.stringify(obj));}
function cleanTxt(v){return String(v??'').replace(/\u00a0/g,' ').replace(/[\t ]+/g,' ').trim();}
function oneLine(v){return cleanTxt(v).replace(/\s+/g,' ');}
function getGoogleSheetId(idOrUrl) {
  if (!idOrUrl) return "";
  const match = idOrUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : idOrUrl;
}
function gvizUrl(sheetName){
  const sheetId = getGoogleSheetId(GOOGLE_SHEET_ID);
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}&cachebust=${Date.now()}`;
}

function timetableApiUrl(){
  const school=document.getElementById('school')?.value||'computing';
  return `/api/timetable?school=${school}&cachebust=${Date.now()}`;
}
function cdRoomsApiUrl(){
  return `/api/timetable?rooms=cd&cachebust=${Date.now()}`;
}

/* Both the Timetable tab (which fills TT) and Free Rooms (which fills ROOM_TT)
   ask for the same db/timetables/<school>.json, milliseconds apart, on every
   load and again on every 15-minute refresh — 175 KB of computing.json fetched
   twice over.

   They cannot share the PARSED object: canonicalizeTTLocations() rewrites
   entries in place, so handing both consumers one object would let Free Rooms
   silently rewrite the timetable's own data. They can share the download.
   Concurrent callers await the same response text and each parse their own
   copy; the entry is dropped as soon as it settles, so the next refresh is a
   real fetch and freshness is unchanged. */
const _ttFetchInFlight=new Map();
function fetchTimetableJSON(url){
  const key=String(url).replace(/[?&]cachebust=\d+/,'');
  let pending=_ttFetchInFlight.get(key);
  if(!pending){
    pending=fetch(url,{cache:'no-store'}).then(res=>{
      if(!res.ok) throw new Error(`Timetable HTTP ${res.status} for ${key}`);
      return res.text();
    });
    _ttFetchInFlight.set(key,pending);
    pending.catch(()=>{}).then(()=>{ _ttFetchInFlight.delete(key); });
  }
  return pending.then(text=>JSON.parse(text));
}

function setSheetStatus(msg,ok=true){
  const el=document.getElementById('sheet-sync');
  if(!el) return;
  el.textContent=msg;
  el.title=msg;
  el.style.color=ok?'var(--success)':'var(--danger)';
}
function updateFooterSyncTime(){
  const el=document.getElementById('footer-last-sync');
  if(el) el.textContent='Last synced: '+new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true});
}

function parseGVizText(text){
  const raw=String(text||'').trim();
  // Google Visualization usually returns: google.visualization.Query.setResponse({...});
  // Some endpoints may return pure JSON. Support both so debugging is easier.
  if(raw.startsWith('{')) return JSON.parse(raw);
  const start=raw.indexOf('('),end=raw.lastIndexOf(')');
  if(start<0||end<0||end<=start) throw new Error('Unexpected Google Sheets response. Is the sheet viewable by anyone with the link?');
  return JSON.parse(raw.slice(start+1,end));
}

function fetchGVizJsonp(sheetName){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const googleObj=window.google=window.google||{};
    googleObj.visualization=googleObj.visualization||{};
    const previousQuery=googleObj.visualization.Query;
    let done=false;
    const cleanup=()=>{
      script.remove();
      if(previousQuery) googleObj.visualization.Query=previousQuery;
    };
    googleObj.visualization.Query={setResponse:(data)=>{
      if(done) return;done=true;cleanup();resolve(data);
    }};
    script.onerror=()=>{if(done)return;done=true;cleanup();reject(new Error('Google Sheets JSONP load failed'));};
    script.src=gvizUrl(sheetName);
    document.head.appendChild(script);
    setTimeout(()=>{if(done)return;done=true;cleanup();reject(new Error('Google Sheets JSONP timeout'));},15000);
  });
}

async function fetchGVizSheet(sheetName){
  try{
    const res=await fetch(gvizUrl(sheetName),{cache:'no-store'});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseGVizText(await res.text());
  }catch(fetchErr){
    // JSONP fallback avoids browser CORS issues on some Google Sheets responses.
    return fetchGVizJsonp(sheetName);
  }
}

async function loadSheetGrid(sheetName){
  const data=await fetchGVizSheet(sheetName);
  const rows=(data.table&&data.table.rows)||[];
  const colCount=Math.max((data.table&&data.table.cols&&data.table.cols.length)||0,...rows.map(r=>(r.c||[]).length));
  return rows.map(r=>Array.from({length:colCount},(_,i)=>{
    const cell=(r.c||[])[i];
    if(!cell) return '';
    return cleanTxt(cell.f??cell.v??'');
  }));
}

function replaceSlots(nextSlots){
  SLOTS.length=0;
  (Array.isArray(nextSlots)?nextSlots:[]).forEach(slot=>{
    if(slot&&!SLOTS.includes(slot)) SLOTS.push(slot);
  });
  SLOTS.sort((a,b)=>slotToMinutes(a.split('-')[0])-slotToMinutes(b.split('-')[0]));
}

function rebuildSlotsFromTimetable(tt){
  const slots=[];
  Object.values(tt||{}).forEach(batches=>{
    Object.values(batches||{}).forEach(sections=>{
      Object.values(sections||{}).forEach(days=>{
        Object.values(days||{}).forEach(arr=>{
          (arr||[]).forEach(entry=>{
            const time=entry?.time||entry?.t;
            if(time&&!slots.includes(time)) slots.push(time);
          });
        });
      });
    });
  });
  replaceSlots(slots);
}

function legacyTTToReferenceTT(tt){
  const out={};
  Object.entries(tt||{}).forEach(([depCode,batches])=>{
    const depLabel=depCode.startsWith('BS ')||depCode.startsWith('MS ')?depCode:`BS ${depCode}`;
    out[depLabel]=out[depLabel]||{};
    Object.entries(batches||{}).forEach(([batch,sections])=>{
      out[depLabel][batch]=out[depLabel][batch]||{};
      Object.entries(sections||{}).forEach(([section,days])=>{
        out[depLabel][batch][section]=out[depLabel][batch][section]||{};
        Object.entries(days||{}).forEach(([day,arr])=>{
          out[depLabel][batch][section][day]=(arr||[]).map(entry=>({
            name:entry.name||entry.c||'',
            location:entry.location||entry.l||'',
            time:entry.time||entry.t||'',
            note:entry.note||entry.n||''
          }));
        });
      });
    });
  });
  return out;
}

function applyTimetablePayload(payload,sourceLabel,school){
  if(!payload||typeof payload!=='object') throw new Error('Timetable payload is empty');
  if(!payload.tt||typeof payload.tt!=='object') throw new Error('Timetable payload is missing timetable data');

  TT=payload.tt;
  // Set here, with TT, and nowhere else. Anything that labels TT with the
  // #school select instead is wrong for the whole time a fetch is in flight:
  // the select flips on click, TT only when the data lands.
  //
  // An empty string means "this data is not school-scoped" (the reference
  // fallback), which addSelectedCourse treats as "cannot attribute a course".
  if(school!==undefined) TT_SCHOOL=school;
  if(school) TT_BY_SCHOOL[school]=payload.tt;
  try{ console.debug('applyTimetablePayload: source=', sourceLabel, 'depts=', Object.keys(TT||{}).length); }catch(e){}
  if(Array.isArray(payload.slots)&&payload.slots.length) replaceSlots(payload.slots);
  else rebuildSlotsFromTimetable(TT);

  rebuildBlockFloorsFromTT();
  refreshTTFilters();
  refreshRoomSelectorsAfterDataUpdate();
  _sheetHadSuccessfulLoad=true;
  _timetableLastSyncMs=Date.now();

  const stamp=new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
  const count=typeof payload.count==='number' ? payload.count : countTTEntries(TT);
  setSheetStatus(`${sourceLabel} · ${count} CLASSES · ${stamp}`);
  const isLive=String(sourceLabel).startsWith('SHEET');
  setTimetableLiveBadge(`${isLive?'Live':'Cached'} · Updated ${relativeTimeAgo(_timetableLastSyncMs)}`,isLive?'live':'cached');
  updateFooterSyncTime();

  const p0=document.getElementById('p0');
  if(p0&&p0.classList.contains('on')) loadTT();
  const p1=document.getElementById('p1');
  if(p1&&p1.classList.contains('on')) onDayChange();
  loadManualRepeat();
  // The phone view (js/mobile.js) renders off the same TT and has no loader of
  // its own, so it repaints on this.
  document.dispatchEvent(new CustomEvent('vtable:data'));
}

// Load the hand-maintained repeat-courses list for the current school and
// refresh the Repeat Courses filters so newly-added courses appear.
async function loadManualRepeat(){
  const school=document.getElementById('school')?.value||'computing';
  try{
    const res=await fetch(`/db/timetables/repeat-${school}.json?cachebust=${Date.now()}`,{cache:'no-store'});
    MANUAL_REPEAT=res.ok?((await res.json()).repeat||[]):[];
  }catch(e){
    MANUAL_REPEAT=[];
  }
  refreshTTFilters();
  const p0=document.getElementById('p0');
  if(p0&&p0.classList.contains('on')&&isRepeatMode()) loadTT();
}

function normalizeDay(day){
  const t=cleanTxt(day).toLowerCase();
  return DAYS.find(d=>t.includes(d.toLowerCase()))||null;
}
function minutesToSlotLabel(min){
  let h=Math.floor(min/60),m=min%60;
  if(h>12) h-=12;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function parseClock(h,mm,ampm){
  let hour=Number(h),minute=Number(mm||0);
  const ap=(ampm||'').toUpperCase();
  if(ap==='PM'&&hour<12) hour+=12;
  if(ap==='AM'&&hour===12) hour=0;
  if(!ap&&hour>=1&&hour<=6) hour+=12;
  return hour*60+minute;
}
function normalizeTimeSlot(text){
  const t=cleanTxt(text).replace(/[–—]/g,'-');
  const m=t.match(/(\d{1,2})[:.](\d{2})\s*(AM|PM)?\s*(?:-|to)\s*(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i);
  if(!m) return null;
  const start=parseClock(m[1],m[2],m[3]||m[6]);
  const end=parseClock(m[4],m[5],m[6]||m[3]);
  if(Number.isNaN(start)||Number.isNaN(end)) return null;
  return `${minutesToSlotLabel(start)}-${minutesToSlotLabel(end)}`;
}
function registerSlot(slot){
  if(!slot||SLOTS.includes(slot)) return;
  SLOTS.push(slot);
  SLOTS.sort((a,b)=>slotToMinutes(a.split('-')[0])-slotToMinutes(b.split('-')[0]));
}

// Pure function of its argument and hot enough to be worth a cache: room-name
// normalisation used to run hundreds of thousands of times per Free Rooms
// render, once for every (timetable entry x queried room) pair. The distinct
// input set is tiny — a couple of hundred spellings across the whole building.
const _roomNameCache=new Map();
function normalizeRoomName(room){
  if(typeof room!=='string') return _normalizeRoomName(room);
  const hit=_roomNameCache.get(room);
  if(hit!==undefined) return hit;
  const out=_normalizeRoomName(room);
  // Bound it. Nothing should approach this, but a parser fault that fed in
  // unique strings must not turn the cache into a leak.
  if(_roomNameCache.size<5000) _roomNameCache.set(room,out);
  return out;
}
function _normalizeRoomName(room){
  let r=cleanTxt(room).toUpperCase();
  r=r.replace(/\s+/g,' ');
  let m;
  m=r.match(/^([A-D])\s*[-]\s*(\d{2,3}|(?:IT\s*)?LAB\s*\d+|MARGALA\s*\d*|RAWAL\s*\d*|GPU\s*LAB|MEHRAN\s*\d*|CALL-\d+|DIGITAL\b)/i);
  if(m) return `${m[1].toUpperCase()}-${m[2].toUpperCase().replace(/\s+/g,' ').trim()}`;
  // The FSM plan labels ground-floor rooms as "A 01", while the app's
  // inventory uses "A-01". Treat both two- and three-digit rooms alike.
  r=r.replace(/\b([A-D])\s+(\d{2,3})\b/,'$1-$2');
  r=r.replace(/\b([A-D])\s+(IT\s+)?LAB\s*[-#]?\s*(\d+)\b/i,'$1-$2LAB $3');
  r=r.replace(/\b([A-D])\s+(MARGALA|RAWAL)\s+(\d+)\b/i,'$1-$2 $3');
  r=r.replace(/\b([A-D])\s+GPU\s+LAB\b/i,'$1-GPU LAB');
  r=r.replace(/\b([A-D])\s+(MEHRAN|CALL)\s*[-#]?\s*(\d*)\b/i,'$1-$2 $3').trim();
  r=r.replace(/\b([A-D])\s+(DIGITAL)\b/i,'$1-$2');
  m=r.match(/CYBER\s*\(?\s*([A-D])-(\d{3})/i);
  if(m) return `Cyber (${m[1].toUpperCase()}-${m[2]})`;
  m=r.match(/^(MARGALA|RAWAL|MEHRAN|KHYBER|CALL|DLD|GPU)\s+LABS?\s*\(?\s*(\d+)?\s*\)?/i);
  if(m) return `${m[1][0]}${m[1].slice(1).toLowerCase()} Lab${m[2]?' '+m[2]:''}`.toUpperCase();
  if(/\bAUDI(TORIUM)?\b/.test(r)){
    if(/\bA\b/.test(r)||/^A-/.test(r)) return 'A-AUDI';
    return 'D-AUDI';
  }
  return r;
}

function sameRoom(a,b){return normalizeRoomName(a)===normalizeRoomName(b);}

function addCourseToTT(target,{dept,batch,section,day,course,room,time}){
  if(!dept||!batch||!section||!day||!course||!room||!time) return false;
  registerSlot(time);
  target[dept]=target[dept]||{};
  target[dept][batch]=target[dept][batch]||{};
  target[dept][batch][section]=target[dept][batch][section]||{};
  target[dept][batch][section][day]=target[dept][batch][section][day]||[];
  const arr=target[dept][batch][section][day];
  if(!arr.some(x=>x.c===course&&sameRoom(x.l,room)&&x.t===time)) arr.push({c:course,l:room,t:time});
  return true;
}
function countTTEntries(tt){
  let n=0;
  Object.values(tt).forEach(batches=>Object.values(batches).forEach(sections=>Object.values(sections).forEach(days=>Object.values(days).forEach(arr=>n+=arr.length))));
  return n;
}

function inferRoomLocation(room){
  const r=normalizeRoomName(room);
  let m;

  // Standard 3-digit rooms: C-301, D-301, A-101, B-119
  m=r.match(/^([A-D])-(\d{3})$/);
  if(m) return {block:m[1],floor:String(Number(m[2][0]))};

  // Ground floor 2-digit rooms: A-01, A-02
  m=r.match(/^([A-D])-(\d{2})$/);
  if(m) return {block:m[1],floor:'0'};

  // D-IT Lab
  if(/^D-IT LAB \d+$/i.test(r)) return {block:'D',floor:'2'};
  if(/^D-LAB/i.test(r)) return {block:'D',floor:'Lab'};

  // Auditorium
  if(/^A-AUDI$/i.test(r)) return {block:'A',floor:'0'};
  if(/^D-AUDI$/i.test(r)) return {block:'D',floor:'Audi'};

  // C block labs
  if(/^C-MARGALA \d+$/i.test(r)) return {block:'C',floor:'2'};
  if(/^C-RAWAL \d+$/i.test(r)) return {block:'C',floor:'5'};
  if(/^C-GPU LAB$/i.test(r)) return {block:'C',floor:'5'};

  // A block labs
  if(/^A-MEHRAN \d+$/i.test(r)) return {block:'A',floor:'3'};
  m=r.match(/^A-CALL[- ]?(\d+)$/i);
  if(m) return {block:'A',floor:Number(m[1])<=2?'2':'3'};
  if(/^A-KK/i.test(r)||/^A-KHYBER/i.test(r)) return {block:'A',floor:'Labs'};

  // B block labs
  if(/^B-RAWAL LAB/i.test(r)||/^B-DLD LAB/i.test(r)) return {block:'B',floor:'2'};
  if(/^B-(PHY|CKT|POTH|WSHOP|COMP-|KOH|IPC)/i.test(r)) return {block:'B',floor:'Labs'};

  // Cyber (D-514)
  if(/CYBER/i.test(r)) return {block:'D',floor:'Cyber'};

  // Legacy name fragments
  if(r.includes('MARGALA')) return {block:'C',floor:'2'};
  if(r.includes('RAWAL')&&r.startsWith('C')) return {block:'C',floor:'5'};
  if(r.includes('GPU')) return {block:'C',floor:'5'};
  if(r.includes('MEHRAN')) return {block:'A',floor:'3'};
  if(r.includes('CALL')) return {block:'A',floor:'2'};
  if(r.includes('DIGITAL')) return {block:'B',floor:'Digital'};

  // Fallback: extract block letter from prefix
  m=r.match(/^([A-D])-/);
  if(m) return {block:m[1],floor:'Other'};

  return null;
}
function addRoomToFloors(floors,room){
  const loc=inferRoomLocation(room);
  if(!loc) return;
  floors[loc.block]=floors[loc.block]||{};
  floors[loc.block][loc.floor]=floors[loc.block][loc.floor]||[];
  if(!floors[loc.block][loc.floor].some(x=>sameRoom(x,room))) floors[loc.block][loc.floor].push(room);
  if(isLabRoom(room)){
    floors[loc.block].Labs=floors[loc.block].Labs||[];
    if(!floors[loc.block].Labs.some(x=>sameRoom(x,room))) floors[loc.block].Labs.push(room);
  }
}
function rebuildBlockFloorsFromTT(){
  const floors=cloneFloors(DEFAULT_BLOCK_FLOORS);
  Object.values(TT).forEach(batches=>Object.values(batches).forEach(sections=>Object.values(sections).forEach(days=>Object.values(days).forEach(arr=>arr.forEach(c=>addRoomToFloors(floors,entryLocation(c)))))));
  Object.values(ROOM_TT).forEach(tt=>Object.values(tt).forEach(batches=>Object.values(batches).forEach(sections=>Object.values(sections).forEach(days=>Object.values(days).forEach(arr=>arr.forEach(c=>addRoomToFloors(floors,entryLocation(c))))))));
  Object.values(CD_ROOM_OCCUPANCY).forEach(dayMap=>Object.keys(dayMap).forEach(room=>addRoomToFloors(floors,room)));
  Object.values(floors).forEach(block=>Object.entries(block).forEach(([key,list])=>{
    if(key==='Labs') return;
    list.sort((a,b)=>normalizeRoomName(a).localeCompare(normalizeRoomName(b),undefined,{numeric:true}));
  }));
  syncBlockLabsSections(floors);
  BLOCK_FLOORS=floors;
}

function entryLocation(e){return e?.location||e?.l||'';}
function entryTime(e){return e?.time||e?.t||'';}
function entryCourse(e){return e?.name||e?.c||'';}
function isCDBlockRoom(room){return /^[CD]-/.test(normalizeRoomName(room));}
function addCDOccupancy(target,day,room,time,info){
  const key=normalizeRoomName(room);
  target[day]=target[day]||{};
  target[day][key]=target[day][key]||[];
  if(!target[day][key].some(x=>x.time===time&&x.course===info.course)) target[day][key].push({...info,time});
}
function cellToOccupancyInfo(cell){
  const t=oneLine(cell);
  if(!t||/^reserved$/i.test(t)) return null;
  const parsed=parseTimetableCell(t);
  if(parsed) return {course:parsed.course,dept:parsed.depts[0],batch:parsed.batch,section:parsed.section};
  return {course:(t.replace(/\s*\([^)]*\).*$/,'').trim()||t),dept:'',batch:'',section:''};
}
function parseRoomBlockRowsCD(grid,startRow,endRow,block,day,target){
  let added=0;
  for(let r=startRow;r<Math.min(endRow,grid.length);r++){
    const row=grid[r]||[];
    const room=normalizeRoomName(oneLine(row[block.roomCol]||''));
    if(!room||room.length<2||/^(room|admin)$/i.test(room)) continue;
    if(!isCDBlockRoom(room)) continue;
    for(let i=0;i<block.slotCols.length;i++){
      const timeCol=block.slotCols[i];
      const time=block.slotMap[timeCol];
      const nextCol=block.slotCols[i+1]??(block.endCol??row.length);
      const scanEnd=Math.min(nextCol,block.endCol??row.length,row.length);
      for(let col=timeCol;col<scanEnd;col++){
        const info=cellToOccupancyInfo(row[col]||'');
        if(!info) continue;
        addCDOccupancy(target,day,room,time,info);
        added++;
        break;
      }
    }
  }
  return added;
}
function parseGridToCDOccupancy(grid,day,target){
  const hr=findHeaderRow(grid);
  if(hr<0) return 0;
  const lr=findLabHeaderRow(grid,hr+1);
  const classroomEnd=lr>0?lr:grid.length;
  let added=0;
  added+=parseRoomBlockRowsCD(grid,hr+1,classroomEnd,CLASSROOM_LEFT_BLOCK,day,target);
  added+=parseRoomBlockRowsCD(grid,hr+1,classroomEnd,CLASSROOM_RIGHT_BLOCK,day,target);
  if(lr>0) added+=parseRoomBlockRowsCD(grid,lr+1,grid.length,LAB_BLOCK,day,target);
  return added;
}
function applyCDRoomOccupancy(occupancy,total,sourceLabel){
  CD_ROOM_OCCUPANCY=occupancy||{};
  _cdSheetLastSync=new Date();
  rebuildBlockFloorsFromTT();
  refreshRoomSelectorsAfterDataUpdate();
  const stamp=_cdSheetLastSync.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
  setSheetStatus(`${sourceLabel} · ${total} C/D SLOTS · ${stamp}`);
  updateFooterSyncTime();
  const p1=document.getElementById('p1');
  if(p1&&p1.classList.contains('on')) onDayChange();
}
async function refreshCDRoomScheduleFromSheet(){
  try{
    const apiRes=await fetch(cdRoomsApiUrl(),{cache:'no-store'});
    if(!apiRes.ok) return;
    if(apiRes.ok){
      const data=await apiRes.json();
      if(!(data.ok&&data.occupancy)) return;
      if(data.ok&&data.occupancy){
        applyCDRoomOccupancy(data.occupancy,data.count||0,'FREE ROOMS C/D · API');
        return;
      }
    }
  }catch(apiErr){
    console.warn('CD rooms Mongo API unavailable:',apiErr);
    return;
  }
  try{
    const grids=await Promise.all(GOOGLE_SHEET_TABS.map(tab=>loadSheetGrid(tab).catch(()=>null)));
    const next={};
    let total=0;
    grids.forEach((grid,i)=>{
      if(!grid||!grid.length) return;
      total+=parseGridToCDOccupancy(grid,DAYS[i],next);
    });
    if(!total) throw new Error('No C/D room data parsed from Google Sheet');
    applyCDRoomOccupancy(next,total,'FREE ROOMS C/D · SHEET');
  }catch(err){
    console.warn('CD room sheet sync failed:',err);
    if(Object.keys(CD_ROOM_OCCUPANCY).length){
      const stamp=_cdSheetLastSync?_cdSheetLastSync.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}):'';
      setSheetStatus(`FREE ROOMS C/D · LAST SHEET DATA · ${stamp}`,false);
    }
  }
}
function findCDOccupancy(room,day,slot){
  const entries=(CD_ROOM_OCCUPANCY[day]||{})[normalizeRoomName(room)]||[];
  const hit=entries.find(e=>e.time===slot);
  if(!hit) return null;
  return {course:hit.course,dept:hit.dept||'',batch:hit.batch||'',section:hit.section||''};
}

function fillSelectOptions(sel,values,labelFn,placeholder){
  if(!sel) return;
  const previous=sel.value;
  sel.innerHTML=`<option value="">${placeholder}</option>`;
  values.forEach(v=>{
    const opt=document.createElement('option');
    opt.value=v;opt.textContent=labelFn?labelFn(v):v;
    sel.appendChild(opt);
  });
  if(values.includes(previous)) sel.value=previous;
}

const TT_PREF_KEY='fast_timetable_prefs';
function readTTPrefs(){
  try{
    const raw=localStorage.getItem(TT_PREF_KEY);
    return raw?JSON.parse(raw):{};
  }catch(e){
    return {};
  }
}
function saveTTPrefs(){
  const school=document.getElementById('school')?.value||'computing';
  const dept=document.getElementById('dept')?.value||'';
  const batch=document.getElementById('batch')?.value||'';
  const day=document.getElementById('day')?.value||'';
  const sec=document.getElementById('sec')?.value||'';
  const course=document.getElementById('repeat-course')?.value||'';
  try{
    localStorage.setItem(TT_PREF_KEY,JSON.stringify({school,dept,batch,day,sec,course}));
  }catch(e){}
}

function formatDeptLabel(dept){
  return dept;
}

function sortDeptCodes(a,b){
  return a.localeCompare(b);
}

function setDefaultDay(){
  const daySel=document.getElementById('day');
  if(!daySel) return;
  const prefs=readTTPrefs();
  const currentDayName=currentWeekdayName();
  if(!["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].includes(currentDayName)){
    daySel.value='';
    return;
  }
  if(prefs.day&&[...daySel.options].some(opt=>opt.value===prefs.day)) return;
  if([..."Monday Tuesday Wednesday Thursday Friday Saturday".split(' ')].includes(currentDayName)){
    daySel.value=currentDayName;
  }
}

function timeToNumber(timeStr){
  const time=String(timeStr||'').trim().split('-')[0].trim();
  const suffixed=suffixedMinutes(time);
  if(suffixed!=null) return suffixed;
  const m=time.match(/^(\d{1,2}):(\d{2})$/);
  if(!m) throw new Error(`Invalid time format: ${timeStr}`);
  let hours=Number(m[1]);
  const minutes=Number(m[2]);
  if(hours===12) return 12*60+minutes;
  if(hours>=8&&hours<12) return hours*60+minutes;
  if(hours>=1&&hours<8) return (hours+12)*60+minutes;
  throw new Error(`Invalid time format: ${timeStr}`);
}

/* ── Repeat (yellow) courses ──
   Yellow-highlighted cells in the source timetable are repeat classes. The
   data pipeline buckets them under a non-real batch key (auto-detected from
   the yellow legend colour). We hide that bucket from the normal Batch list
   and instead surface it as a virtual "Repeat Courses" department: pick the
   course name, then optionally filter by day/section. */
const REPEAT_DEPT='__REPEAT__';
const REPEAT_DEPT_LABEL='Repeat Courses (Yellow)';
// Batch keys that hold yellow "repeat" classes. 'REPEAT' is written by the
// updated generator; '2026' is the legacy auto-detected yellow bucket kept
// for backward compatibility with data generated before that change.
const REPEAT_BATCH_KEYS=['REPEAT'];

function buildRepeatIndex(){
  const rows=[];
  const seen=new Set();
  const push=(r)=>{
    const row={dept:r.dept||'',section:r.section||'',day:r.day||'',name:r.name||r.course||r.c||'',location:r.location||r.l||'',time:r.time||r.t||'',note:r.note||''};
    const key=[row.name,row.day,row.section,row.dept,row.time,row.location].join('|').toUpperCase();
    if(seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };
  // 1) Yellow classes captured by the data pipeline (REPEAT/legacy buckets).
  Object.entries(TT).forEach(([dept,batches])=>{
    if(dept===REPEAT_DEPT) return;
    REPEAT_BATCH_KEYS.forEach(bk=>{
      const secObj=batches&&batches[bk];
      if(!secObj) return;
      Object.entries(secObj).forEach(([section,days])=>{
        Object.entries(days||{}).forEach(([day,arr])=>{
          (arr||[]).forEach(e=>push({dept,section,day,...e}));
        });
      });
    });
  });
  // 2) Hand-maintained repeat courses (db/repeat-<school>.json).
  (MANUAL_REPEAT||[]).forEach(e=>push(e));
  return rows;
}
function repeatCourseNames(index){
  return [...new Set(index.map(r=>r.name).filter(Boolean))].sort();
}
function isRepeatMode(){
  return document.getElementById('dept')?.value===REPEAT_DEPT;
}
// Swap the Batch field for a Course field when "Repeat Courses" is the selected
// department; restore Batch otherwise. In repeat mode the Section dropdown lists
// the full dept+section the course is offered to (e.g. CS-C, CY-A).
function applyRepeatModeUI(){
  const batchSel=document.getElementById('batch'),courseSel=document.getElementById('repeat-course'),batchLabel=document.getElementById('batch-label'),secCell=document.getElementById('sec-cell'),secSel=document.getElementById('sec'),repeatLabel=document.getElementById('repeat-course-label');
  if(!batchSel||!courseSel||!batchLabel) return;
  const repeat=isRepeatMode();
  batchSel.style.display=repeat?'none':'';
  courseSel.style.display=repeat?'':'none';
  if(repeatLabel) repeatLabel.style.display=repeat?'':'none';
  batchLabel.textContent=repeat?'COURSE':'BATCH YEAR';
  if(secCell) secCell.style.display=repeat?'none':'';
  if(!repeat) return;
  const prefs=readTTPrefs();
  fillSelectOptions(courseSel,repeatCourseNames(buildRepeatIndex()),null,'Select Course');
  if(prefs.course&&[...courseSel.options].some(o=>o.value===prefs.course)) courseSel.value=prefs.course;
  refreshRepeatSections();
  if(prefs.sec&&secSel&&[...secSel.options].some(o=>o.value===prefs.sec)) secSel.value=prefs.sec;
}
// Populate the Section dropdown with EVERY dept+section combo (CS-C, CY-A…)
// the chosen repeat course is offered to — across all days, not just the
// currently selected day.
function refreshRepeatSections(){
  const courseSel=document.getElementById('repeat-course'),secSel=document.getElementById('sec');
  if(!courseSel||!secSel) return;
  const course=courseSel.value;
  const rows=buildRepeatIndex().filter(r=>r.name===course);
  const combos=[...new Map(rows.filter(r=>r.dept&&r.section).map(r=>[
    `${r.dept}~~${r.section}`, `${r.dept.replace(/^BS\s+/,'')}-${r.section}`
  ])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  const prev=secSel.value;
  secSel.innerHTML='<option value="">Select Section</option>';
  combos.forEach(([val,label])=>{const o=document.createElement('option');o.value=val;o.textContent=label;secSel.appendChild(o);});
  if(combos.some(([v])=>v===prev)) secSel.value=prev;
}

function refreshTTFilters(){
  const schoolSel=document.getElementById('school'),deptSel=document.getElementById('dept'),batchSel=document.getElementById('batch'),secSel=document.getElementById('sec'),daySel=document.getElementById('day');
  if(!schoolSel||!deptSel||!batchSel||!secSel) return;
  const prefs=readTTPrefs();
  if(prefs.school&&[...schoolSel.options].some(o=>o.value===prefs.school)) schoolSel.value=prefs.school;
  const depts=Object.keys(TT).filter(d=>d!==REPEAT_DEPT).sort(sortDeptCodes);
  fillSelectOptions(deptSel,depts,formatDeptLabel,'Select Department');
  // Surface repeat (yellow) courses as a virtual department, if any exist.
  if(buildRepeatIndex().length){
    const opt=document.createElement('option');
    opt.value=REPEAT_DEPT;opt.textContent=REPEAT_DEPT_LABEL;
    deptSel.appendChild(opt);
  }
  // A student's own course list is a virtual department too, on the same
  // pattern. Offering it as a department rather than a separate mode is what
  // lets it REPLACE their timetable while still leaving every real department
  // reachable — which they need, since browsing a section is how a course gets
  // added in the first place.
  if(hasMyCourses()){
    const mine=document.createElement('option');
    mine.value=MYCOURSES_DEPT;mine.textContent=MYCOURSES_DEPT_LABEL;
    deptSel.insertBefore(mine,deptSel.firstChild.nextSibling||null);
  }
  if(prefs.dept===MYCOURSES_DEPT&&hasMyCourses()) deptSel.value=MYCOURSES_DEPT;
  else if(prefs.dept===REPEAT_DEPT) deptSel.value=REPEAT_DEPT;
  else if(prefs.dept&&depts.includes(prefs.dept)) deptSel.value=prefs.dept;
  // onSchoolChange() disables this select while the new school's sheet loads,
  // and nothing ever re-enabled it — Batch and Section are recomputed below on
  // every pass, but Department was not. So one school switch left Department
  // dead with the right options inside it, and Batch/Section, which only unlock
  // once a department is picked, stayed empty behind it until a page reload.
  const hasDepts=deptSel.options.length>1; // >1: the placeholder is always there
  deptSel.disabled=!hasDepts;
  const dep=deptSel.value;
  setTimetableDependencyHelp('tt-dept-help',
    hasDepts?(dep?'':'Pick a department first to unlock batch options.')
            :'No timetable is published for this school yet.',
    !dep);
  if(dep===MYCOURSES_DEPT){
    applyRepeatModeUI();
    refreshMyCoursePicker();
    if(daySel&&prefs.day&&[...daySel.options].some(opt=>opt.value===prefs.day)) daySel.value=prefs.day;
    else setDefaultDay();
    setTimetableSelectorState(batchSel,'Your saved courses',true);
    setTimetableSelectorState(secSel,'Your saved courses',true);
    setTimetableDependencyHelp('tt-batch-help','Your courses keep their own batch and section.',true);
    setTimetableDependencyHelp('tt-section-help','Manage the list from your profile.',true);
    return;
  }
  if(dep===REPEAT_DEPT){
    applyRepeatModeUI();
    if(daySel&&prefs.day&&[...daySel.options].some(opt=>opt.value===prefs.day)) daySel.value=prefs.day;
    else setDefaultDay();
    setTimetableSelectorState(batchSel,'Repeat courses only',true);
    setTimetableSelectorState(secSel,'Repeat courses only',true);
    setTimetableDependencyHelp('tt-batch-help','Repeat courses do not use batch selection.',true);
    setTimetableDependencyHelp('tt-section-help','Repeat courses do not use section selection.',true);
    return;
  }
  applyRepeatModeUI();
  const batches=Object.keys(TT[dep]||{}).filter(b=>!REPEAT_BATCH_KEYS.includes(b)).sort((a,b)=>Number(b)-Number(a));
  fillSelectOptions(batchSel,batches,null,dep ? '-- Batch --' : 'Select department first');
  batchSel.disabled=!dep;
  setTimetableDependencyHelp('tt-batch-help',dep ? (batches.length ? 'Select a batch to load section options.' : 'No batches available for this department.') : 'Select a department first to load available batches.',true);
  if(prefs.batch&&batches.includes(prefs.batch)) batchSel.value=prefs.batch;
  const bat=batchSel.value;
  const secs=Object.keys(((TT[dep]||{})[bat])||{}).filter(s=>s!==ALL_SECTIONS).sort();
  fillSelectOptions(secSel,secs,null,bat ? '-- Section --' : 'Select batch first');
  secSel.disabled=!bat || !dep;
  setTimetableDependencyHelp('tt-section-help',bat ? (secs.length ? 'Select a section to view the timetable.' : 'No sections available for this batch.') : 'Select a batch first to load sections.',true);
  if(prefs.sec&&secs.includes(prefs.sec)) secSel.value=prefs.sec;
  else if(secs.length===1) secSel.value=secs[0];
  if(daySel&&prefs.day&&[...daySel.options].some(opt=>opt.value===prefs.day)) daySel.value=prefs.day;
  else setDefaultDay();
  refreshMyCoursePicker();
}
function onSchoolChange(){
  saveTTPrefs();
  const schoolSel=document.getElementById('school');
  if(!schoolSel) return;
  const school=schoolSel.value;
  try{ console.debug('onSchoolChange: selected school ->', school); }catch(e){}
  setTimetableSelectorState(document.getElementById('dept'),'Loading departments...',true);
  setTimetableSelectorState(document.getElementById('batch'),'Select department first',true);
  setTimetableSelectorState(document.getElementById('sec'),'Select batch first',true);
  setTimetableDependencyHelp('tt-dept-help','Loading departments…',true);
  setTimetableDependencyHelp('tt-batch-help','Loading batches…',true);
  setTimetableDependencyHelp('tt-section-help','Loading sections…',true);
  const ttOut=document.getElementById('tt-out');
  if(ttOut){
    ttOut.innerHTML=renderUiState({
      kind:'loading',
      title:'Loading timetable',
      message:`Fetching the latest timetable for ${SCHOOLS[school]?.label || 'the selected school'}.`,
      note:'The latest sheet data usually appears within a moment.'
    });
  }
  refreshTimetableFromGoogleSheet();
}
function setupTTFilterListeners(){
  const schoolSel=document.getElementById('school'),deptSel=document.getElementById('dept'),batchSel=document.getElementById('batch'),secSel=document.getElementById('sec'),daySel=document.getElementById('day');
  if(schoolSel&&!schoolSel.dataset.liveBound){
    schoolSel.dataset.liveBound='1';
    schoolSel.addEventListener('change',()=>{onSchoolChange();});
  }
  if(deptSel&&!deptSel.dataset.liveBound){
    deptSel.dataset.liveBound='1';
    deptSel.addEventListener('change',()=>{
      const dep=deptSel.value;
      setTimetableDependencyHelp('tt-dept-help',dep?'':'Pick a department first to unlock batch options.',!dep);
      if(dep===MYCOURSES_DEPT){
        applyRepeatModeUI();
        refreshMyCoursePicker();
        // Batch and section belong to each saved course, not to this view, so
        // they are locked out the same way the repeat department locks them.
        setTimetableSelectorState(batchSel,'Your saved courses',true);
        setTimetableSelectorState(secSel,'Your saved courses',true);
        setTimetableDependencyHelp('tt-batch-help','Your courses keep their own batch and section.',true);
        setTimetableDependencyHelp('tt-section-help','Manage the list from your profile.',true);
        saveTTPrefs();loadTT();
        return;
      }
      if(dep===REPEAT_DEPT){
        applyRepeatModeUI();
        saveTTPrefs();loadTT();
        return;
      }
      applyRepeatModeUI();
      const batches=Object.keys(TT[dep]||{}).filter(b=>!REPEAT_BATCH_KEYS.includes(b)).sort((a,b)=>Number(b)-Number(a));
      fillSelectOptions(batchSel,batches,null,batches.length ? '-- Batch --' : 'No batches available');
      batchSel.disabled=!dep;
      // Refill sections for whatever batch survived the dept switch — fillSelectOptions
      // keeps the previous value when the new dept also offers that batch, and changing
      // dept fires no 'change' on the batch select, so blanking the section list here
      // left it empty until the next page load.
      const secs=Object.keys(((TT[dep]||{})[batchSel.value])||{}).filter(s=>s!==ALL_SECTIONS).sort();
      fillSelectOptions(secSel,secs,null,secs.length ? '-- Section --' : 'Select batch first');
      secSel.disabled=!secs.length;
      if(secs.length===1) secSel.value=secs[0];
      setTimetableDependencyHelp('tt-batch-help',batches.length ? 'Select a batch to load section options.' : 'No batches available for this department.',true);
      setTimetableDependencyHelp('tt-section-help',secs.length ? 'Select a section to view the timetable.' : 'Select a batch first to load sections.',true);
      refreshMyCoursePicker();
      saveTTPrefs();loadTT();
    });
  }
  const courseSel=document.getElementById('repeat-course');
  if(courseSel&&!courseSel.dataset.liveBound){
    courseSel.dataset.liveBound='1';
    courseSel.addEventListener('change',()=>{refreshRepeatSections();saveTTPrefs();loadTT();});
  }
  if(batchSel&&!batchSel.dataset.liveBound){
    batchSel.dataset.liveBound='1';
    batchSel.addEventListener('change',()=>{
      const dep=deptSel.value,bat=batchSel.value;
      const secs=Object.keys(((TT[dep]||{})[bat])||{}).filter(s=>s!==ALL_SECTIONS).sort();
      fillSelectOptions(secSel,secs,null,secs.length ? '-- Section --' : 'No sections available');
      secSel.disabled=!bat;
      setTimetableDependencyHelp('tt-section-help',secs.length ? 'Select a section to view the timetable.' : 'No sections available for this batch.',true);
      if(secs.length===1) secSel.value=secs[0];
      refreshMyCoursePicker();
      saveTTPrefs();loadTT();
    });
  }
  [secSel,daySel].forEach(sel=>{
    if(sel&&!sel.dataset.liveBound){sel.dataset.liveBound='1';sel.addEventListener('change',()=>{refreshMyCoursePicker();saveTTPrefs();loadTT();});}
  });
}

function refreshRoomSelectorsAfterDataUpdate(){
  const blockSel=document.getElementById('r-block'),floorSel=document.getElementById('r-floor'),daySel=document.getElementById('r-day-sel');
  if(!blockSel||!floorSel||!daySel) return;
  const oldBlock=blockSel.value,oldFloor=floorSel.value,oldDay=daySel.value;
  blockSel.innerHTML='<option value="">-- Choose --</option>';
  Object.keys(BLOCK_FLOORS).sort().forEach(b=>{
    const opt=document.createElement('option');opt.value=b;opt.textContent=`Block ${b}`;blockSel.appendChild(opt);
  });
  if(BLOCK_FLOORS[oldBlock]) blockSel.value=oldBlock;
  if(!blockSel.value){floorSel.disabled=true;daySel.disabled=true;return;}
  floorSel.disabled=false;
  floorSel.innerHTML='<option value="">-- Choose Floor --</option>';
  sortFloorKeys(Object.keys(BLOCK_FLOORS[blockSel.value])).forEach(f=>{
    const opt=document.createElement('option');opt.value=f;opt.textContent=floorLabel(f);floorSel.appendChild(opt);
  });
  if(BLOCK_FLOORS[blockSel.value][oldFloor]) floorSel.value=oldFloor;
  if(!floorSel.value){daySel.disabled=true;return;}
  daySel.disabled=false;
  daySel.innerHTML='<option value="">-- Choose Day --</option>';
  DAYS.forEach(d=>{const opt=document.createElement('option');opt.value=d;opt.textContent=d;daySel.appendChild(opt);});
  if(DAYS.includes(oldDay)) daySel.value=oldDay;
  if(daySel.value) onDayChange();
}

function selectedDayIsToday(day){
  return day===new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',weekday:'long'}).format(new Date());
}
function getSlotsForDay(day,slots){return selectedDayIsToday(day)?getUpcomingSlots(slots):[...(slots||CLASSROOM_SLOTS)];}

/* ═══════════════════════════════════════════════════════════════
   NEW PARSER — room×slot matrix, correct cell format
   ═══════════════════════════════════════════════════════════════ */

// Time slot column positions (every 4th column starting from B)
const SLOT_COLS={
  1: "08:30-09:50", 6: "10:00-11:20", 11: "11:30-12:50",
  16:"01:00-02:20", 21:"02:30-03:50", 26:"03:55-05:15",
  31:"05:20-06:40", 36:"06:45-08:05",
};
const LAB_SLOT_COLS={
  1: "08:30-11:15", 11: "11:30-02:15", 21: "02:30-05:15", 31:"05:20-08:05",
};

// Batch mapping for Spring-2026: no suffix = 2023 (senior), 25/24/22 = batch
const BATCH_MAP={"25":"2025","24":"2024","22":"2022"};

// Cell regex: "OOP (CS-E)" or "PF (CS-C, 25)" or "AI Lab (AI/DS-A, 24)"
// or "NLP (DS, Gp-I)" or "Civics (CS-D) 09:00-10:45 Extended till 11:20"
// Section is optional: "(DS, Gp-I)" has dept DS, no section, group Gp-I
const CELL_REGEX=/(.+?)\s*\(([A-Z]+(?:\s*[\/,]\s*(?!GP?\b)[A-Z]+)*)(?:-([A-Z]+)(\d+)?)?(?:,\s*(?:Gp?-([IV]+)|(\d{2})))?\s*\)/i;

function inferBatchFromCourse(courseName) {
  const name = String(courseName || "").toUpperCase();
  // Batch 2022 (Seniors, 8th sem)
  if (/\b(CAPSTONE|FYP|SENIOR\s+PROJECT|FINAL\s+YEAR\s+PROJECT|TECH\s+STARTUP|TECH\s+ENTREPRENEURSHIP|INNOVATION\s+LAB|RESEARCH\s+METHODS|AI\s+ETHICS|DIGITAL\s+FORENSICS|ETHICAL\s+HACK|MALWARE|BIG\s+DATA|BDA|AUTONOMOUS\s+VEHICLES|ROBOTICS|IOT|PROFESSIONAL\s+ETHICS|BUSINESS\s+COMMUNICATION|ENTRE|TECH\s+MGT|COMP\s+VISION|COMPUTER\s+VISION)\b/i.test(name)) {
    return "2022";
  }
  // Batch 2023 (Juniors, 6th sem)
  if (/\b(COMPILER|COMP\s+CONST|PDC|PARALLEL|ARTIFICIAL\s+INTELLIGENCE|\bAI\b|MACHINE\s+LEARNING|\bML\b|DEEP\s+LEARN|DEEP\s+LEARNING|COMPUTER\s+NETWORKS|\bCN\b|COMP\s+NET|SOFTWARE\s+ENGINEERING|\bSE\b|SPM|PROJECT\s+MANAGEMENT|INFO\s+SEC|INFORMATION\s+SECURITY|PPIT|PROFESSIONAL\s+PRACTICES|IMAGE\s+PROCESSING|\bDIP\b|NATURAL\s+LANGUAGE|NLP|CLOUD\s+COMP|METRIC|GEN\s+AI|GENERATIVE\s+AI|PRODUCT\s+DEV|GAME\s+DEV|MOBILE\s+APP|STAT\s+MODELING|DIGITAL\s+MKTG|FIN\s+MGT)\b/i.test(name)) {
    return "2023";
  }
  // Batch 2024 (Sophomores, 4th sem)
  if (/\b(DATA\s+ST|DATA\s+STRUCTURES|OPERATING\s+SYSTEMS|\bOS\b|DATABASE|\bDB\b|REQUIREMENTS|SRE|DESIGN\s+&\s+ARCHITECTURE|SDA|COMPUTER\s+ORGANIZATION|COAL|PROBABILITY|PROB\s+&\s+STATS|STATS\s+FOR\s+ML|LINEAR\s+ALGEBRA|DATA\s+ANALYSIS)\b/i.test(name)) {
    return "2024";
  }
  // Batch 2025 (Freshmen, 2nd sem)
  if (/\b(OBJECT|OOP|DISCRETE|DIGITAL\s+LOGIC|DLD|MULTIVARIABLE|MV\s+CALCULUS|APPLIED\s+PHYSICS|\bAP\b|PAK\s+STUDIES|PAKISTAN|FUNCTIONAL\s+ENGLISH|EXP\s+WRITING|EXPOSITORY|SEERAH|ISLAMIC|CIVICS|PROGRAMMING|\bPF\b|INTRO\s+TO\s+COMPUTING|ITC|CALCULUS|COMPOSITION)\b/i.test(name)) {
    return "2025";
  }
  return null;
}

function parseTimetableCell(text){
  const t=oneLine(text);
  if(!t) return null;
  // Strip everything after the first ) to handle trailing room/time info
  const parenEnd=t.indexOf(')');
  const core=parenEnd>=0?t.slice(0,parenEnd+1):t;
  const m=core.match(CELL_REGEX);
  if(!m) return null;
  let course=m[1].trim();
  const deptStr=m[2];
  let section=m[3]; // May be undefined (e.g. "NLP (DS, Gp-I)")
  const subgroup=m[4]; // trailing digit e.g. "CS-B1" -> section "B", subgroup "1"
  // Skip entries without a section letter — can't assign to a specific section
  const group=m[5];
  if(!section&&group) section=`G-${group.toUpperCase()}`;
  if(subgroup) course=`${course} (Gp ${subgroup})`;
  const batchShort=m[6];
  let batch=batchShort?(BATCH_MAP[batchShort]||"20"+batchShort):null;
  if(!batch){
    batch=inferBatchFromCourse(course)||"2023";
  }
  const depts=deptStr.split(/\s*[\/,]\s*/).map(dept=>dept.trim().toUpperCase()).filter(Boolean);
  return {depts,section:section||null,batch,course};
}

function findHeaderRow(grid){
  // First try row index 4 (0-indexed), which is the expected "Room" header row
  // Then try scanning the first 10 rows with looser matching
  const candidates=[];
  for(let r=0;r<Math.min(grid.length,10);r++){
    const cell=oneLine(grid[r][0]||"");
    if(/room/i.test(cell)){
      // Check that at least 4 slot columns have valid time strings
      let slotsFound=0;
      for(const cIdx of Object.keys(SLOT_COLS)){
        const v=oneLine(grid[r][parseInt(cIdx)]||"");
        if(normalizeTimeSlot(v)) slotsFound++;
      }
      if(slotsFound>=4) return r;
      candidates.push(r);
    }
  }
  // Fallback: return first candidate that looked like a room header
  if(candidates.length) return candidates[0];
  return -1;
}

function findLabHeaderRow(grid,afterRow){
  for(let r=afterRow;r<grid.length;r++){
    const colA=oneLine(grid[r][0]||"").toLowerCase();
    // Lab row has "Lab" or "Lab ..." in col A
    if(colA.includes("lab")) return r;
    // Or col B has a 3-hour time range like "08:30-11:15" indicating lab header
    const colB=oneLine(grid[r][1]||"");
    if(/^\d{1,2}:\d{2}-(?:1[0-5]|0\d|2[0-3]):\d{2}$/.test(colB)&&grid[r].filter(c=>oneLine(c)).length<=6) return r;
  }
  return -1;
}

const CLASSROOM_LEFT_BLOCK={
  roomCol:0,
  endCol:30,
  slotCols:[1,6,11,16,21,26],
  slotMap:{1:"08:30-09:50",6:"10:00-11:20",11:"11:30-12:50",16:"01:00-02:20",21:"02:30-03:50",26:"03:55-05:15"}
};
const CLASSROOM_RIGHT_BLOCK={
  roomCol:30,
  endCol:null,
  slotCols:[31,36],
  slotMap:{31:"05:20-06:40",36:"06:45-08:05"}
};
const LAB_BLOCK={
  roomCol:0,
  endCol:null,
  slotCols:[1,11,21,31],
  slotMap:{1:"08:30-11:15",11:"11:30-02:15",21:"02:30-05:15",31:"05:20-08:05"}
};

/* ── Timetable sync: Mongo API with per-school snapshot fallback ── */

async function refreshTimetableFromGoogleSheet(){
  // Which school TT actually holds. The #school select changes the instant it
  // is clicked, but TT is only replaced when the fetch lands, so reading the
  // select to label the data is wrong for the whole time in between — long
  // enough for someone to add a course and have it saved under the wrong
  // school, pointing at a department that school does not have.
  const requestedSchool=document.getElementById('school')?.value||'computing';
  setSheetStatus('TIMETABLE: SYNCING...',true);
  setTimetableLiveBadge('Syncing…','syncing');
  try{
    const apiData=await fetchTimetableJSON(timetableApiUrl());
    if(!apiData.ok) throw new Error(apiData.error||'Timetable API returned an error');
    applyTimetablePayload(apiData,'MONGODB: GENERATED TIMETABLE',requestedSchool);
  }catch(apiErr){
    console.warn('Mongo timetable source failed:',apiErr);
    // Fallback 1: the committed per-school snapshot (db/timetables/<school>.json),
    // same source fetchSchoolTT() uses for Free Rooms. This is what keeps FSE
    // selectable when the live sheet's tab is missing or returns nothing parseable.
    try{
      const school=document.getElementById('school')?.value||'computing';
      const snapData=await fetchTimetableJSON(`/db/timetables/${school}.json?cachebust=${Date.now()}`);
      if(snapData&&snapData.ok&&snapData.tt&&ttHasRealRooms(snapData.tt)){
        applyTimetablePayload(snapData,'SNAPSHOT: '+school.toUpperCase(),school);
        return;
      }
      if(snapData&&snapData.tt&&Object.keys(snapData.tt).length) applyTimetablePayload(snapData,'SNAPSHOT: '+school.toUpperCase(),school);
      setSheetStatus('SNAPSHOT: '+school.toUpperCase(),true);
      setTimetableLiveBadge('Snapshot · '+school.toUpperCase(),'cached');
      return;
    }catch(snapErr){
      console.warn('Snapshot timetable source failed:',snapErr);
    }
    // Fallback 2: fastschedule.github.io reference JSON (day-first format)
    try{
      const fbRes=await fetch(`https://fastschedule.github.io/db/timetable.json?v=${Date.now()}`,{cache:'no-store'});
      if(!fbRes.ok) throw new Error(`Fallback HTTP ${fbRes.status}`);
      const fbData=await fbRes.json();
      // Reference JSON is day-first: {Monday:{BS CS:{2025:{A:[...]}}}}
      // Convert to dept-first for applyTimetablePayload
      const tt={};
      const dayKeys=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      dayKeys.forEach(day=>{
        const dayData=fbData[day];
        if(!dayData) return;
        Object.entries(dayData).forEach(([dept,batches])=>{
          tt[dept]=tt[dept]||{};
          Object.entries(batches).forEach(([batch,sections])=>{
            tt[dept][batch]=tt[dept][batch]||{};
            Object.entries(sections).forEach(([sec,arr])=>{
              tt[dept][batch][sec]=tt[dept][batch][sec]||{};
              tt[dept][batch][sec][day]=(arr||[]).map(e=>({
                name:e.name||e.c||'',location:e.location||e.l||'',time:e.time||e.t||'',note:e.note||''
              }));
            });
          });
        });
      });
      let n=0;
      Object.values(tt).forEach(b=>Object.values(b).forEach(s=>Object.values(s).forEach(d=>Object.values(d).forEach(a=>{n+=a.length;}))));
      // No school passed on purpose. This reference feed is not school-scoped,
      // so labelling it with the school that was REQUESTED would be a lie —
      // and a course added from it would be filed under a school whose
      // timetable it is not in, resolving to nothing forever after.
      applyTimetablePayload({ok:true,tt,count:n},'FALLBACK: fastschedule.github.io','');
    }catch(fbErr){
      console.warn('Fallback timetable source also failed:',fbErr);
      const message=(apiErr&&apiErr.message)?apiErr.message:String(apiErr);
      setSheetStatus((_sheetHadSuccessfulLoad?'SHEET: LAST LIVE DATA · ':'SHEET ERROR · ')+message,false);
      setTimetableLiveBadge(_sheetHadSuccessfulLoad
        ? `Cached · Updated ${relativeTimeAgo(_timetableLastSyncMs)}`
        : 'Sync failed · Retry',
        _sheetHadSuccessfulLoad?'cached':'error');
      if(!_sheetHadSuccessfulLoad&&Object.keys(TT).length>0){
        refreshTTFilters();
        rebuildBlockFloorsFromTT();
        refreshRoomSelectorsAfterDataUpdate();
        const p0=document.getElementById('p0');
        if(p0&&p0.classList.contains('on')) loadTT();
      }
    }
    const message=(apiErr&&apiErr.message)?apiErr.message:String(apiErr);
    setSheetStatus((_sheetHadSuccessfulLoad?'MONGODB: LAST DATA · ':'MONGODB ERROR · ')+message,false);
    setTimetableLiveBadge(_sheetHadSuccessfulLoad
      ? `Cached · Updated ${relativeTimeAgo(_timetableLastSyncMs)}`
      : 'Sync failed · Retry',
      _sheetHadSuccessfulLoad?'cached':'error');
  }
}

// True if a timetable has at least one real (non-TBA) room location.
function ttHasRealRooms(tt){
  for(const dep of Object.values(tt||{}))
    for(const bat of Object.values(dep||{}))
      for(const sec of Object.values(bat||{}))
        for(const arr of Object.values(sec||{}))
          for(const e of (arr||[])){
            const loc=e&&(e.location||e.l||'');
            if(loc&&!/^tba$/i.test(loc)) return true;
          }
  return false;
}

// Fetch one school's timetable from Mongo, then use the matching generated
// snapshot when the API is unavailable. This keeps Free Rooms school-aware
// during local development and during a brief database outage.
async function fetchSchoolTT(school){
  try{
    const res=await fetch(`/api/timetable?school=${school}&cachebust=${Date.now()}`,{cache:'no-store'});
    if(res.ok){
      const data=await res.json();
      if(data&&data.ok&&data.tt&&ttHasRealRooms(data.tt)) return data.tt;
    }
  }catch(err){console.warn(`Free Rooms: Mongo timetable load failed for ${school}`,err);}
  try{
    const snapshot=await fetchTimetableJSON(`/db/timetables/${school}.json?cachebust=${Date.now()}`);
    if(snapshot?.ok&&snapshot.tt&&ttHasRealRooms(snapshot.tt)) return snapshot.tt;
  }catch(err){console.warn(`Free Rooms: snapshot load failed for ${school}`,err);}
  return null;
}

// Load every school's timetable so Free Rooms can merge them per block.
async function refreshRoomTimetables(){
  await Promise.all([refreshRoomExamData(),...Object.keys(ROOM_TT).map(async school=>{
    const tt=await fetchSchoolTT(school);
    if(tt) ROOM_TT[school]=canonicalizeTTLocations(tt);
  })]);
  rebuildBlockFloorsFromTT();
  refreshRoomSelectorsAfterDataUpdate();
  const p1=document.getElementById('p1');
  if(p1&&p1.classList.contains('on')) onDayChange();
  document.dispatchEvent(new CustomEvent('vtable:data'));
}

function initLiveSheetSync(){
  setupTTFilterListeners();
  setTimetableLiveBadge('Syncing…','syncing');
  refreshTimetableFromGoogleSheet();
  refreshCDRoomScheduleFromSheet();
  refreshRoomTimetables();
  clearInterval(_sheetTimer);
  clearInterval(_cdSheetTimer);
  clearInterval(_roomTTTimer);
  _sheetTimer=setInterval(refreshTimetableFromGoogleSheet,GOOGLE_SHEET_REFRESH_MS);
  _cdSheetTimer=setInterval(refreshCDRoomScheduleFromSheet,CD_SHEET_REFRESH_MS);
  _roomTTTimer=setInterval(refreshRoomTimetables,GOOGLE_SHEET_REFRESH_MS);
  updateFooterSyncTime();
}

/* ── Time helpers ── */
const SLOT_MINUTE_MAP={
  "08:30":510,"09:50":590,
  "10:00":600,"11:20":680,
  "11:30":690,"12:50":770,
  "01:00":780,"02:20":860,
  "02:30":870,"03:50":950,
  "03:55":955,"05:15":1035,
  "05:20":1040,"06:40":1120,
  "06:45":1125,"08:05":1205,
  "08:30-11:15":510,"11:30-02:15":690,
  "02:30-05:15":870,"05:20-08:05":1040,
};
function slotToMinutes(timeStr){
  if(timeStr in SLOT_MINUTE_MAP) return SLOT_MINUTE_MAP[timeStr];
  const suffixed=suffixedMinutes(timeStr);
  if(suffixed!=null) return suffixed;
  const[hh,mm]=timeStr.split(":").map(Number);
  const hour=(hh>=1&&hh<=6)?hh+12:hh;
  return hour*60+mm;
}

// "11:30PM": an explicit AM/PM. Sheet times never carry one; only the test
// account's always-on class does, for hours the sheet format can't express.
function suffixedMinutes(timeStr){
  const m=String(timeStr||'').trim().match(/^(\d{1,2}):(\d{2})\s*([AP])M$/i);
  if(!m) return null;
  return (Number(m[1])%12+(m[3].toUpperCase()==='P'?12:0))*60+Number(m[2]);
}
function fmtTime(timeStr){
  const suffixed=suffixedMinutes(timeStr);
  if(suffixed!=null){
    const h=Math.floor(suffixed/60);
    return `${h%12||12}:${String(suffixed%60).padStart(2,'0')} ${h>=12?'PM':'AM'}`;
  }
  // Convert to minutes first, then derive AM/PM from total minutes
  if(timeStr in SLOT_MINUTE_MAP){
    const mins=SLOT_MINUTE_MAP[timeStr];
    const h=Math.floor(mins/60),m=mins%60;
    const isPM=h>=12;
    const hour=h>12?h-12:(h===0?12:h);
    return `${hour}:${String(m).padStart(2,'0')} ${isPM?'PM':'AM'}`;
  }
  // Fallback heuristic for unknown times
  const[hh,mm]=timeStr.split(":").map(Number);
  const isPM=(hh>=1&&hh<=6)||hh===12;
  const hour=(hh>=1&&hh<=6)?hh:(hh>12?hh-12:hh);
  return `${hour}:${String(mm).padStart(2,'0')} ${isPM?'PM':'AM'}`;
}

function fmtSlot(slot,exam=false){
  const[s,e]=slot.split("-");
  if(exam) return `${fmtExamTime(s)}–${fmtExamTime(e)}`;
  return `${fmtTime(s)}–${fmtTime(e)}`;
}
function fmtExamTime(value){
  const [h,m]=value.split(':').map(Number);
  return `${h%12||12}:${String(m).padStart(2,'0')} ${h%24>=12?'PM':'AM'}`;
}
function examSlotRange(slot){return slot.split('-').map(t=>{const [h,m]=t.split(':').map(Number);return h*60+m;});}

function nowMinutes(){
  const parts=timeFormatter.formatToParts(new Date());
  const hourStr=parts.find(p=>p.type==='hour')?.value||'';
  const minuteStr=parts.find(p=>p.type==='minute')?.value||'';
  let hour=parseInt(hourStr,10)||0;
  const minute=parseInt(minuteStr,10)||0;
  const period=parts.find(p=>p.type==='dayPeriod')?.value||'';
  if(period==='PM'&&hour<12) hour+=12;
  if(period==='AM'&&hour===12) hour=0;
  return hour*60+minute;
}

function getCurrentSlot(){
  const cur=nowMinutes();
  for(const s of SLOTS){
    const[start,end]=s.split("-");
    if(cur>=slotToMinutes(start)&&cur<=slotToMinutes(end)) return s;
  }
  return null;
}

// The current slot within a specific room's slot grid. A classroom and a lab
// have different grids that both contain "now" (e.g. at 2 PM a classroom is in
// 01:00-02:20 while a lab is in 11:30-02:15), so the room's own list must be
// used or the "FREE NOW" status comes out wrong.
function getCurrentSlotFor(slotList){
  const cur=nowMinutes();
  for(const s of (slotList||SLOTS)){
    const r=isExamSeason?examSlotRange(s):slotRange(s);
    if(r&&cur>=r[0]&&cur<r[1]) return s;
  }
  return null;
}

// Returns only slots whose end time is still in the future (includes current slot)
function getUpcomingSlots(slots){
  const cur=nowMinutes();
  return (slots||SLOTS).filter(s=>(isExamSeason?examSlotRange(s)[1]:slotToMinutes(s.split("-")[1]))>cur);
}

/* ── Free Rooms occupancy helpers ── */
// Lab names arrive in three different styles across the FSC / FSM / FSE
// sheets (e.g. "KK-I", "PHY", "COMP-I", "A-KHYBER-1"). labSig() reduces any
// of them to a comparable signature so they map onto the room-card names.
let _labSigMap=null;
// Known Excel aliases for the same physical room cards.
const ROOM_CARD_ALIASES={
  CIRCUIT:'B-Ckt', DLD:'B-DLD Lab', ELECT:'B-Elect',
  MDEL:'B-Mdel', CONT:'B-Cont', COMPUTING3:'B-Comp-III',
  CALILAB:'A-CALL-1', CALIILAB:'A-CALL-2',
KYBHER2:'A-Khyber II', KYBHER3:'A-Khyber III',
  CALL1A213:'A-CALL-1', CALL2A214:'A-CALL-2', CALL3A308:'A-CALL-3',
  MEHRAN2A306:'A-Mehran 2',
  IT1D210:'D-IT Lab 1', IT2D211:'D-IT Lab 2',
  IT3D213:'D-IT Lab 3', IT4GPUD203:'D-IT Lab 4',
};
function labSig(x){
  let s=oneLine(x).toUpperCase().replace(/\bLABS?\b/g,' ').replace(/^[A-D]\s*-\s*/,'');
  s=s.replace(/\bIV\b/g,'4').replace(/\bIII\b/g,'3').replace(/\bII\b/g,'2').replace(/\bI\b/g,'1');
  s=s.replace(/[^A-Z0-9]/g,'');
  s=s.replace(/^CAL(?=\d)/,'CALL').replace(/^PTH$/,'POTH').replace(/^GPU$/,'GPULAB');
  return s;
}
// signature → canonical room-card name, built once from DEFAULT_BLOCK_FLOORS
function labSigMap(){
  if(_labSigMap) return _labSigMap;
  _labSigMap={};
  Object.values(DEFAULT_BLOCK_FLOORS).forEach(block=>Object.values(block).forEach(rooms=>{
    (rooms||[]).forEach(room=>{
      if(!isLabRoom(room)) return;
      const sig=labSig(room);
      if(sig&&!(sig in _labSigMap)) _labSigMap[sig]=room;
    });
  }));
  return _labSigMap;
}
// Rewrite a timetable location onto the canonical room-card identity.
function canonicalizeLoc(loc){
  if(!loc) return loc;
  if(/^[A-D]-\d{2,3}$/.test(normalizeRoomName(loc))) return loc; // plain classroom
  const sig=labSig(loc);
  return ROOM_CARD_ALIASES[sig]||labSigMap()[sig]||loc;
}
function canonicalizeTTLocations(tt){
  Object.values(tt||{}).forEach(batches=>Object.values(batches||{}).forEach(sections=>Object.values(sections||{}).forEach(days=>Object.values(days||{}).forEach(arr=>(arr||[]).forEach(e=>{
    const loc=canonicalizeLoc(entryLocation(e));
    if('location' in e) e.location=loc;
    if('l' in e) e.l=loc;
    if(!('location' in e)&&!('l' in e)) e.location=loc;
  })))));
  return tt;
}
function roomBlock(room){const m=normalizeRoomName(room).match(/^([A-D])/);return m?m[1]:null;}
// Convert a "HH:MM-HH:MM" string to [startMin,endMin], or null.
function slotRange(t){
  const p=String(t||'').split('-');
  if(p.length<2) return null;
  const a=slotToMinutes(p[0].trim()),b=slotToMinutes(p[1].trim());
  return (Number.isNaN(a)||Number.isNaN(b))?null:[a,b];
}
/* ── Room occupancy index ────────────────────────────────────────────────
   findOccupancyInTT() answers "is this room busy in this slot?". It used to do
   that with a four-level linear scan (dept -> batch -> section -> day) of the
   whole school timetable, once per question. Free Rooms asks the question for
   every room on every slot, so opening the tab walked ~237,000 timetable
   entries and took ~2.5s on a mid-range phone — and repeated the identical
   walk on every block and floor tap.

   The work is the same every time because the answer only changes when the
   timetable data does, so it is now done once: a single pass builds
   room -> day -> [{start,end,...}] and each question becomes a hash lookup
   plus a scan of the few classes that room actually holds that day.

   Keyed by the timetable OBJECT in a WeakMap, not by school name.
   refreshRoomTimetables() assigns a freshly parsed object to ROOM_TT[school]
   (nothing ever mutates one in place), so a refresh misses the map and
   rebuilds automatically — there is no cache to remember to invalidate, and a
   stale index cannot outlive the data it was built from. */
const _ttRoomIndex=new WeakMap();
function buildRoomIndex(tt){
  const index=Object.create(null);
  // Iterate in exactly the order the old scan did — dept, then batch, then
  // section, then array order. Where several classes overlap one room and slot
  // the old code returned the first one it met, and this keeps that the same
  // one, so the reported course/section never changes.
  for(const [dept,batches] of Object.entries(tt||{})){
    for(const [batch,sections] of Object.entries(batches||{})){
      for(const [section,days] of Object.entries(sections||{})){
        for(const [day,arr] of Object.entries(days||{})){
          for(const c of (arr||[])){
            // An unparseable time failed the old `cr&&…` guard and could never
            // match, so dropping it here is the same behaviour, not a filter.
            const range=slotRange(entryTime(c));
            if(!range) continue;
            const key=normalizeRoomName(entryLocation(c));
            const byDay=index[key]||(index[key]=Object.create(null));
            (byDay[day]||(byDay[day]=[])).push({
              start:range[0],end:range[1],
              course:entryCourse(c),dept,batch,section
            });
          }
        }
      }
    }
  }
  return index;
}
function roomIndexFor(tt){
  if(!tt||typeof tt!=='object') return null;
  let index=_ttRoomIndex.get(tt);
  if(!index){ index=buildRoomIndex(tt); _ttRoomIndex.set(tt,index); }
  return index;
}
// A room is busy in a displayed slot if any class there overlaps its time
// range. Overlap (not exact equality) lets the FSC/FSM grid line up with the
// offset FSE grid used on Block B.
function findOccupancyInTT(tt,room,day,slot){
  const sr=slotRange(slot);
  if(!sr) return null;
  const index=roomIndexFor(tt);
  if(!index) return null;
  const list=(index[normalizeRoomName(room)]||{})[day];
  if(!list) return null;
  for(const e of list){
    if(e.start<sr[1]&&e.end>sr[0]){
      return {course:e.course,dept:e.dept,batch:e.batch,section:e.section};
    }
  }
  return null;
}

// Returns per-slot schedule for a room on a given day (upcoming slots only)
function getRoomSlotInfo(room,day,slotsForFloor){
  const date=roomDateForDay(day);
  updateRoomMode(date);
  const slotList=slotsForFloor||slotsForRoom(room,day);
  const sources=BLOCK_SOURCES[roomBlock(room)]||['computing'];
  const useSheet=isCDBlockRoom(room);
  // Only hide already-passed slots when the selected day is actually today.
  // For any other day show the full day's slots (labs have just four, so
  // clock-filtering them in the evening made them look empty/broken).
  return getSlotsForDay(day,slotList).map(slot=>{
    if(isExamSeason){
      const range=examSlotRange(slot);
      const occupiedBy=roomAvailabilityMessage(day)?{course:'Availability unknown',unknown:true}:ExamRooms.occupant(room,date,...range,ROOM_SEATING,canonicalExamRoom);
      return {slot,occupiedBy};
    }
    let occupiedBy=useSheet?findCDOccupancy(room,day,slot):null;
    for(let i=0;i<sources.length&&!occupiedBy;i++){
      occupiedBy=findOccupancyInTT(ROOM_TT[sources[i]],room,day,slot);
    }
    return{slot,occupiedBy};
  });
}

/* ── UI handlers ── */
// Prominent "rooms free right now" badge in the top banner.
function setRoomsFreeBadge(free,total){
  const el=document.getElementById('r-free-count');
  if(!el) return;
  if(free==null){el.style.display='none';return;}
  el.style.display='';
  el.textContent=`${free}/${total} FREE NOW`;
  el.className='rooms-free-badge '+(free>0?'some-free':'none-free');
}

function onBlockChange(){
  const block=document.getElementById('r-block').value;
  const floorSel=document.getElementById('r-floor');
  const daySel=document.getElementById('r-day-sel');
  document.getElementById('sb2').className='step-box'+(block?' active-step':'');
  document.getElementById('sb3').className='step-box';
  const res=document.getElementById('rooms-result');
  setRoomsFreeBadge(null);
  floorSel.innerHTML='<option value="">-- Choose Floor --</option>';
  daySel.innerHTML='<option value="">-- Choose Floor First --</option>';
  daySel.disabled=true;
  if(!block){
    floorSel.disabled=true;
    if(res){
      res.innerHTML=renderUiState({
        kind:'empty',
        title:'Select a block',
        message:'Choose a block to unlock the available floors.',
        note:'The room grid appears after block, floor, and day are selected.'
      });
    }
    return;
  }
  floorSel.disabled=false;
  sortFloorKeys(Object.keys(BLOCK_FLOORS[block])).forEach(f=>{
    const opt=document.createElement('option');
    opt.value=f;
    opt.textContent=floorLabel(f);
    floorSel.appendChild(opt);
  });
}

function onFloorChange(){
  const block=document.getElementById('r-block').value;
  const floor=document.getElementById('r-floor').value;
  const daySel=document.getElementById('r-day-sel');
  document.getElementById('sb3').className='step-box'+(floor?' active-step':'');
  const res=document.getElementById('rooms-result');
  setRoomsFreeBadge(null);
  daySel.innerHTML='<option value="">-- Choose Day --</option>';
  if(!floor){
    daySel.disabled=true;
    if(res){
      res.innerHTML=renderUiState({
        kind:'empty',
        title:'Select a floor',
        message:'Pick a floor to unlock the day selector.',
        note:'Floor availability updates from the live room schedule.'
      });
    }
    return;
  }
  daySel.disabled=false;
  DAYS.forEach(d=>{
    const opt=document.createElement('option');
    opt.value=d;opt.textContent=d;
    daySel.appendChild(opt);
  });
  // Auto-select today if it's a weekday
  const campusDay=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',weekday:'long'}).format(new Date());
  const todayName=DAYS.includes(campusDay)?campusDay:'';
  if(todayName){daySel.value=todayName;onDayChange();}
}

function onDayChange(){
  const block=document.getElementById('r-block').value;
  const floor=document.getElementById('r-floor').value;
  const day=document.getElementById('r-day-sel').value;
  const res=document.getElementById('rooms-result');
  const availabilityMessage=roomAvailabilityMessage(day);
  if(availabilityMessage){
    res.innerHTML=renderUiState({kind:'empty',title:'Room availability pending',message:availabilityMessage});
    setRoomsFreeBadge(null);
    return;
  }
  if(!block||!floor||!day){
    if(res){
      res.innerHTML=renderUiState({
        kind:'empty',
        title:'Choose block, floor, and day',
        message:'Once all three selectors are set, the room timeline appears here.',
        note:'Use today’s day selection to see current availability.'
      });
    }
    setRoomsFreeBadge(null);
    return;
  }

  const allRooms=BLOCK_FLOORS[block][floor]||[];
  const isToday=selectedDayIsToday(day);
  // Only today can run out of slots; other days always show the full schedule.
  const hasUpcoming=!isToday||allRooms.some(room=>getUpcomingSlots(slotsForRoom(room,day)).length>0);

  if(!allRooms.length){
    res.innerHTML=renderUiState({
      kind:'empty',
      title:'No rooms on this floor',
      message:'This block and floor combination does not have any room data.',
      note:'Try a different floor or block.'
    });
    setRoomsFreeBadge(null);
    return;
  }
  if(!hasUpcoming){
    res.innerHTML=renderUiState({
      kind:'empty',
      title:'All slots have passed for today',
      message:'This floor has no remaining free slots for the selected day.',
      note:'Come back tomorrow or switch to another day.'
    });
    setRoomsFreeBadge(null);
    return;
  }

  // Build per-room data. A room is "busy now" if it is occupied in the slot
  // that matches the current wall-clock time on the selected day — that drives
  // the whole-card red/green colour.
  const roomData=allRooms.map(room=>{
    const slotInfo=getRoomSlotInfo(room,day,slotsForRoom(room,day));
    const curSlot=isToday?getCurrentSlotFor(slotsForRoom(room,day)):null;
    const currentEntry=curSlot?slotInfo.find(s=>s.slot===curSlot):null;
    const busyNow=currentEntry?currentEntry.occupiedBy:null;
    return{room,slotInfo,busyNow,curSlot};
  });

  // Free-now rooms first, then busy-now
  roomData.sort((a,b)=>(!a.busyNow&&b.busyNow)?-1:(a.busyNow&&!b.busyNow)?1:0);

  const freeNowCount=roomData.filter(r=>r.curSlot&&!r.busyNow).length;
  const hasCurrentSlot=roomData.some(r=>r.curSlot);

  const cards=roomData.map(({room,slotInfo,busyNow,curSlot})=>{
    const cardClass=busyNow?'room-card busy-now':'room-card free-now';
    const currentIndex=slotInfo.findIndex(s=>s.slot===curSlot);
    const nextFree=currentIndex>=0&&slotInfo.slice(currentIndex+1).find(s=>!s.occupiedBy);
    const examNote=busyNow?.exam
      ?`<div class="room-exam-note"><b>ONGOING EXAM:</b> ${escHtml(busyNow.course||'Exam')}<span>${nextFree?`Free from ${fmtExamTime(nextFree.slot.split('-')[0])}`:'Booked for the rest of the day'}</span></div>`
      :'';

    const statusBadge=busyNow
      ?`<span class="status-now busy" title="${escHtml(busyNow.course||'')} · ${escHtml(busyNow.dept||'')} ${escHtml(busyNow.batch||'')}-${escHtml(busyNow.section||'')}">${escHtml(busyNow.course||'')}</span>`
      :`<span class="status-now free">${isToday&&curSlot?'FREE NOW':'SCHEDULE'}</span>`;

    const slotsHTML=slotInfo.map(({slot,occupiedBy})=>{
      const isCurrent=slot===curSlot;
      const slotClass=occupiedBy?'busy-slot':'free-slot';
      let dotClass,statusHTML,nowBadge='';
      if(isCurrent){
        dotClass=occupiedBy?'current-busy':'current-free';
        nowBadge=`<span class="now-badge${occupiedBy?' busy':''}">NOW</span>`;
      } else {
        dotClass=occupiedBy?'busy':'free';
      }
      statusHTML=occupiedBy
        ?`<span class="slot-status-busy" title="${escHtml(occupiedBy.course||'')} · ${escHtml(occupiedBy.dept||'')} ${escHtml(occupiedBy.batch||'')}-${escHtml(occupiedBy.section||'')}">${escHtml(occupiedBy.course||'')}</span>`
        :`<span class="slot-status-free">FREE</span>`;
      return `<div class="slot-row ${slotClass}${isCurrent?' is-current':''}">
        <div class="slot-dot ${dotClass}"></div>
        <span class="slot-time-lbl">${fmtSlot(slot,isExamSeason)}</span>
        ${statusHTML}
        ${nowBadge}
      </div>`;
    }).join('');

    return `<div class="${cardClass}">
      <div class="room-card-head">
        <span class="room-card-name">${escHtml(room)}</span>
        ${statusBadge}
      </div>
      ${examNote}
      <div class="room-card-body">${slotsHTML}</div>
    </div>`;
  }).join('');

  const countClass=freeNowCount>0?'result-count green':'result-count red';
  res.innerHTML=`<div class="result-header">
    <span class="result-label">BLOCK ${block} &nbsp;&#9656;&nbsp; ${floorLabel(floor).toUpperCase()} &nbsp;&#9656;&nbsp; ${day.toUpperCase()}</span>
    <span class="${countClass}">${isToday?(hasCurrentSlot?`${freeNowCount}/${allRooms.length} FREE NOW`:'NO ACTIVE SLOT'):roomDateForDay(day)}${isExamSeason?' · EXAM SEATING':''}</span>
  </div>
  <div class="rooms-grid">${cards}</div>`;
  setRoomsFreeBadge(hasCurrentSlot?freeNowCount:null,allRooms.length);
}

/* ── Tab switch with hash routing ── */
function sw(i, pushHash=true){
  ['nc0','nc1','nc2','nc3','nc4'].forEach((id,j)=>{
    const el=document.getElementById(id);
    if(!el) return;
    el.className='nav-card'+(j===i?' active':'');
    el.setAttribute('aria-selected',j===i);
    el.setAttribute('tabindex',j===i?0:-1);
  });
  ['p0','p1','p2','p3','p4'].forEach((id,j)=>{
    const panel=document.getElementById(id);
    if(!panel) return;
    panel.className='panel'+(j===i?' on':'');
    panel.setAttribute('aria-hidden',j===i?'false':'true');
  });
  if(pushHash){
    const slugs=['timetable','freerooms','showup','exams','faculty'];
    if(location.hash!=='#'+slugs[i]) history.replaceState(null,'','#'+slugs[i]);
  }
  if(i===1){
    // Re-check the moment the user opens Free Rooms: recompute against the
    // current time with the data in hand, then pull the latest timetables
    // (which re-render on arrival) so reschedules are reflected.
    const daySel=document.getElementById('r-day-sel');
    if(daySel&&daySel.value) onDayChange();
    refreshRoomTimetables();
    refreshCDRoomScheduleFromSheet();
  }
  if(i===2) initShowupSchedulePanel();
  if(i===3) initExamSchedulePanel();
  if(i===4){ renderFacultyVault(); applyProfileToFacultyVault(); }
}

/* ── Timetable panel ── */
// Detect a Rescheduled ("ReSch") / Cancelled note either from an explicit note
// field or from text appended to a course cell in the sheet.
function extractNote(text){
  const t=String(text||'');
  if(/cancel/i.test(t)) return 'Cancelled';
  if(/\bresch\b|reschedul/i.test(t)) return 'Rescheduled';
  return '';
}
// Strip a trailing note off a course name so the badge isn't duplicated.
function stripNote(name){
  return String(name||'').replace(/\s*(ReSch(eduled)?|Cancelled|Cancel)\b.*$/i,'').trim();
}
function noteBadgeHTML(note){
  if(!note) return '';
  const cancel=/cancel/i.test(note);
  return `<span class="tt-note ${cancel?'cancel':'resch'}">${cancel?'CANCELLED':'RESCHEDULED'}</span>`;
}
function loadRepeatTT(){
  const out=document.getElementById('tt-out');
  if(!out) return;
  const course=document.getElementById('repeat-course')?.value||'';
  const day=document.getElementById('day')?.value||'';
  const secVal=document.getElementById('sec')?.value||'';
  const currentSlot=getCurrentSlot();
  if(!course){
      out.innerHTML=renderUiState({
        kind:'empty',
        title:'Choose a repeat course',
        message:'Pick a repeat course to view its full schedule for the selected day.',
        note:'Repeat courses are listed under the virtual department in the dropdown.'
      });
    return;
  }
  saveTTPrefs();
  let rows=buildRepeatIndex().filter(r=>r.name===course);
  if(day) rows=rows.filter(r=>r.day===day);
  // Section value encodes the full dept+section (e.g. "BS CS~~C"); filter to it.
  if(secVal.includes('~~')){
    const [selDept,selSec]=secVal.split('~~');
    rows=rows.filter(r=>r.dept===selDept&&r.section===selSec);
  }
  const dayOrder=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  rows.sort((a,b)=>{
    const d=dayOrder.indexOf(a.day)-dayOrder.indexOf(b.day);
    if(d!==0) return d;
    try{return timeToNumber(a.time)-timeToNumber(b.time);}catch(e){return 0;}
  });
  if(!rows.length){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'No repeat sessions found',
      message:'No repeat courses match the current selection.',
      note:'Try another day, section, or course.'
    });
    return;
  }
  out.innerHTML=`<table class="tt-result-table">
    <thead><tr><th style="width:26%">Course</th><th style="width:14%">Day</th><th style="width:12%">Section</th><th style="width:18%">Location</th><th style="width:30%">Time</th></tr></thead>
    <tbody>${rows.map(r=>{
      const secLabel=`${String(r.dept||'').replace(/^BS\s+/,'')}${r.section?('-'+r.section):''}`;
      const note=r.note||extractNote(r.name);
      const cls=/cancel/i.test(note)?'tt-course tt-repeat is-cancelled':'tt-course tt-repeat';
      const isCurrent=currentSlot && String(r.time||'').includes('-') && String(r.time||'').split('-')[0].trim()===currentSlot.split('-')[0].trim();
      const fmtTime = r.time && r.time.includes('-') ? fmtSlot(r.time) : r.time;
      return `<tr class="${isCurrent?'is-current':''}"><td>${noteBadgeHTML(note)}<div class="${cls}">${escHtml(stripNote(r.name))}</div></td><td><div class="tt-day">${escHtml(r.day)}</div></td><td><div class="tt-sec">${escHtml(secLabel)}</div></td><td><div class="tt-room">${escHtml(r.location)}</div></td><td><div class="tt-time">${escHtml(fmtTime)}</div></td></tr>`;
    }).join('')}</tbody>
  </table>`;
}

/* ── My Courses ─────────────────────────────────────────────────────────
   A student builds their own course list instead of being stuck with whatever
   their section's row happens to say. Repeats, electives taken with another
   section, a course they are not enrolled in this semester — none of that fits
   a single dept/batch/section lookup, which is the only view that existed.

   Storage is the profile cookie, deliberately. These are a handful of
   identifiers, only ever read by this browser to draw a table, and FSE/FSM
   students have no server-side record at all (see lib/schools.mjs) — so there
   is nothing to sync them to and no reason to upload them.

   A saved course records WHERE it came from, not the class times. Times and
   rooms move during a semester; resolving them from the live timetable on every
   render means a saved course follows those changes instead of freezing
   whatever happened to be true on the day it was added.

   Resolution reads ROOM_TT, not TT. TT holds one school at a time and is
   replaced wholesale on every school switch, while ROOM_TT holds all three —
   which is what lets a student mix courses across schools, and what makes this
   work identically for FSC, FSE and FSM. */
const MYCOURSES_DEPT='__MYCOURSES__';
const MYCOURSES_DEPT_LABEL='★ My Courses';
const MYCOURSES_MAX=40;

function myCourseKey(c){
  return [c.school||'',c.dept||'',c.batch||'',c.section||'',String(c.name||'').trim().toUpperCase()].join('|');
}

/* getMyCourses() is an OVERLAY, not a stored list: it defaults to exactly the
   student's own section — the same rows they would see with no customisation
   at all — computed live, minus anything they removed, plus anything they
   explicitly added from somewhere else. Two things are stored; the effective
   list is not:

     profile.courseRemoved  - plain course names the student hid from their
                               own section's default list
     profile.courses        - explicit extra picks, {school,dept,batch,
                               section,name}, exactly as before

   Recomputing the default from the live timetable on every call is what makes
   a room change or a newly published elective show up on its own; freezing it
   at "whatever the section had the day the student first opened the app"
   would have made this feature go stale in exactly the way it was meant to
   fix. */
function getAddedCourses(){
  const profile=getProfileCookie();
  const list=profile&&Array.isArray(profile.courses)?profile.courses:[];
  return list.filter(c=>c&&c.name&&c.dept);
}
function setAddedCourses(list){
  const profile=getProfileCookie();
  if(!profile) return false;
  profile.courses=list.slice(0,MYCOURSES_MAX);
  profile.coursePrefsRevision=Date.now();
  setProfileCookie(profile);
  syncNotificationPrefs();
  return true;
}
function getRemovedCourseNames(){
  const profile=getProfileCookie();
  const list=profile&&Array.isArray(profile.courseRemoved)?profile.courseRemoved:[];
  return list.filter(n=>typeof n==='string'&&n);
}
function setRemovedCourseNames(list){
  const profile=getProfileCookie();
  if(!profile) return false;
  profile.courseRemoved=[...new Set(list)].slice(0,MYCOURSES_MAX);
  profile.coursePrefsRevision=Date.now();
  setProfileCookie(profile);
  syncNotificationPrefs();
  return true;
}

/* Where "the student's own section" resolves to. Independent of the mobile-
   only profileKeys()/ttFor() so it works from either surface off the same
   profile cookie.

   A profile with no determinable school (a non-computing profile made on
   desktop, whose free-text department input was never validated against a
   real timetable key) returns null rather than guessing — getMyCourses()
   degrades to the explicit add list only in that case, which is a narrower
   feature than intended but never a wrong one. */
function myScopeFromCookie(){
  const p=getProfileCookie();
  if(!p) return null;
  const dept=String(p.department||'').trim();
  const batch=p.manual?String(p.batch||''):((typeof profileFullBatch==='function')?profileFullBatch(p):String(p.batch||''));
  const section=String(p.section||'').trim().toUpperCase();
  if(!dept||!batch||!section) return null;
  const school=p.school||(profileIsComputing(p)?'computing':'');
  if(!school) return null;
  return {school,dept,batch,section};
}
function myDefaultCourseNames(scope){
  if(!scope) return [];
  const src=myCourseSource(scope.school);
  const names=new Set();
  [scope.section,ALL_SECTIONS].forEach(sec=>{
    const days=((src[scope.dept]||{})[scope.batch]||{})[sec]||{};
    Object.values(days).forEach(arr=>(arr||[]).forEach(e=>{
      const n=stripNote(entryCourse(e)).trim();
      if(n) names.add(n);
    }));
  });
  return [...names];
}
function getMyCourses(){
  if(demoAccountActive()) return demoCourses();
  const scope=myScopeFromCookie();
  const removed=getRemovedCourseNames().map(n=>n.toUpperCase());
  const defaults=myDefaultCourseNames(scope)
    .filter(n=>!removed.includes(n.toUpperCase()))
    .map(n=>({school:scope.school,dept:scope.dept,batch:scope.batch,section:scope.section,name:n,isDefault:true}));
  return [...defaults,...getAddedCourses()];
}
// Whether the student has customised anything at all, as opposed to whether
// they have a course list (which, under the model above, is almost always
// true once a profile exists — their own section IS their default course
// list). Used only to decide whether the desktop "My Courses" department is
// worth offering as a distinct view from the ordinary per-section one; both
// show identical rows until something has actually been changed.
function hasMyCourses(){
  return getRemovedCourseNames().length>0||getAddedCourses().length>0;
}

function addMyCourse(course){
  if(!getProfileCookie()) return {ok:false,reason:'no_profile'};
  const key=myCourseKey(course);
  // Checked against the EFFECTIVE list: a course already on the student's own
  // section by default is already something they have, and adding a second
  // copy of it would just be a confusing duplicate row.
  if(getMyCourses().some(c=>myCourseKey(c)===key)) return {ok:false,reason:'duplicate'};
  const added=getAddedCourses();
  if(added.length>=MYCOURSES_MAX) return {ok:false,reason:'full'};
  added.push({
    school:course.school||'',dept:course.dept||'',batch:course.batch||'',
    section:course.section||'',name:String(course.name||'').trim()
  });
  setAddedCourses(added);
  return {ok:true,count:getMyCourses().length};
}
// Takes the COURSE OBJECT (from getMyCourses()), not a bare key, because the
// two halves of the overlay are removed differently: a default entry is not
// stored anywhere to delete, it is hidden by naming it in courseRemoved; an
// added entry is a real row in profile.courses and is spliced out of it.
function removeMyCourse(course){
  if(!course) return getMyCourses().length;
  if(course.isDefault){
    const key=String(course.name).trim().toUpperCase();
    const removed=getRemovedCourseNames();
    if(!removed.map(n=>n.toUpperCase()).includes(key)){ removed.push(course.name.trim()); setRemovedCourseNames(removed); }
  }else{
    const target=myCourseKey(course);
    setAddedCourses(getAddedCourses().filter(c=>myCourseKey(c)!==target));
  }
  return getMyCourses().length;
}
// Undoes a removal: the default course reappears with no further action.
function restoreMyCourse(name){
  const key=String(name).trim().toUpperCase();
  setRemovedCourseNames(getRemovedCourseNames().filter(n=>n.toUpperCase()!==key));
}

/* Every timetable row belonging to one saved course, across every day.
   Matched on course name within the saved dept/batch/section: a course can sit
   in several slots a week (a lecture plus its lab), and all of them belong to
   the student who took it. ALL_SECTIONS rows are batch-wide classes and count
   for whichever section was saved, exactly as loadTT folds them in. */
function myCourseSource(school){
  // TT first for the school currently on screen, ROOM_TT for the others.
  //
  // The order matters and is not arbitrary. TT is the live sheet; ROOM_TT is
  // the stored copy, produced by a SECOND, independent parser. The two agree on
  // roughly nine classes in ten but disagree about which section a class
  // belongs to far more often than that — so a course offered by the picker
  // (which lists from TT) could resolve to nothing at all if it were then
  // looked up in ROOM_TT. Reading both from the same source means what a
  // student can add is exactly what they will see.
  //
  // ROOM_TT still carries the other two schools, which is what allows a course
  // list to span FSC, FSE and FSM at once.
  const current=TT_SCHOOL;
  const live=(typeof TT==='object'&&TT)||{};
  if((!school||school===current)&&Object.keys(live).length) return live;
  // What this school looked like when it was last on screen — the same data
  // the course was picked from.
  const seen=TT_BY_SCHOOL[school];
  if(seen&&Object.keys(seen).length) return seen;
  // A school this browser has never opened: the stored timetable is all there
  // is, and it is better than nothing.
  const stored=(typeof ROOM_TT==='object'&&ROOM_TT&&ROOM_TT[school])||{};
  if(Object.keys(stored).length) return stored;
  return (!school||school===current)?live:{};
}
function resolveMyCourseRows(course){
  const tt=myCourseSource(course.school);
  const batches=tt[course.dept]||{};
  const wanted=String(course.name||'').trim().toUpperCase();
  const rows=[];
  [course.section,ALL_SECTIONS].forEach((sec,idx)=>{
    const days=((batches[course.batch]||{})[sec])||{};
    Object.keys(days).forEach(day=>{
      (days[day]||[]).forEach(e=>{
        if(stripNote(entryCourse(e)).trim().toUpperCase()!==wanted) return;
        // A batch-wide duplicate of a row the section already lists would draw
        // the same class twice.
        if(idx===1&&rows.some(r=>r.day===day&&r.time===entryTime(e)&&r.location===entryLocation(e))) return;
        rows.push({
          day,
          name:entryCourse(e),
          location:entryLocation(e),
          time:entryTime(e),
          note:e.note||e.n||extractNote(entryCourse(e)),
          course
        });
      });
    });
  });
  return rows;
}

/* ── Test account (69I-0420, lib/auth/demo.mjs) ─────────────────────────────
   Signed in as the test account, the student's own week and exam papers come
   from the dummy data below instead of the real timetable, and a switch in
   settings flips exam mode on and off straight away. Only the server decides
   this (/api/auth/me sends `demo: true`); real accounts never see it. */
const DEMO_MODE_KEY='vtable_demo_mode';
function demoAccountActive(){
  return !!(typeof PROFILE_AUTH_ACCOUNT!=='undefined'&&PROFILE_AUTH_ACCOUNT&&PROFILE_AUTH_ACCOUNT.demo===true);
}
function demoExamMode(){ try{ return localStorage.getItem(DEMO_MODE_KEY)==='exam'; }catch(e){ return false; } }
function setDemoExamMode(on){
  try{ if(on) localStorage.setItem(DEMO_MODE_KEY,'exam'); else localStorage.removeItem(DEMO_MODE_KEY); }catch(e){}
  if(typeof roomCoverageCache!=='undefined') roomCoverageCache=null;
  document.dispatchEvent(new CustomEvent('vtable:data'));
}
// name, time (sheet format: afternoon hours are unlabelled 12-hour), room, note
const DEMO_WEEK={
  Monday:[['Data Structures','08:30-09:50','C-301'],['Linear Algebra','10:00-11:20','C-302'],['Digital Logic Design','01:00-02:20','C-307'],['Data Structures Lab','02:30-05:15','C-Margala 3']],
  Tuesday:[['Pakistan Studies','08:30-09:50','B-227'],['Data Structures','10:00-11:20','C-301'],['Linear Algebra','01:00-02:20','C-302','Cancelled'],['Digital Logic Lab','02:30-05:15','B-DLD Lab']],
  Wednesday:[['Digital Logic Design','10:00-11:20','C-307'],['Pakistan Studies','11:30-12:50','B-227']],
  Thursday:[['Data Structures','08:30-09:50','C-301'],['Linear Algebra','11:30-12:50','C-302','Rescheduled'],['Technical Writing','02:30-03:50','D-303']],
  Friday:[['Digital Logic Design','08:30-09:50','C-307'],['Technical Writing','10:00-11:20','D-303']],
  Saturday:[]
};
function demoRemoved(){
  try{ return getRemovedCourseNames().map(n=>String(n).trim().toUpperCase()); }catch(e){ return []; }
}
// A class that is always on right now, so the live card can be checked at any
// hour on any day. It replaces whatever dummy class overlaps it.
function demoLiveClass(){
  const now=(typeof nowMinutes==='function')?nowMinutes():600;
  const start=Math.max(0,Math.min(Math.floor(now/10)*10-20,23*60+59-80));
  const end=start+80;
  const t=m=>{
    const h=Math.floor(m/60), mm=String(m%60).padStart(2,'0');
    // Plain sheet format reads 8:00-12:59 as morning and 1:00-6:59 as
    // afternoon; anything else needs the explicit suffix.
    if(h>=8&&h<=18) return `${String(h>12?h-12:h).padStart(2,'0')}:${mm}`;
    return `${String(h%12||12).padStart(2,'0')}:${mm}${h>=12?'PM':'AM'}`;
  };
  const day=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',weekday:'long'}).format(new Date());
  return {day,start,end,time:`${t(start)}-${t(end)}`};
}
function demoRows(day){
  const removed=demoRemoved();
  const rows=[];
  const live=demoLiveClass();
  if(!day||day===live.day){
    rows.push({day:live.day,name:'Software Engineering',location:'C-310',time:live.time,note:'',
      course:{school:'computing',dept:'BS CS',batch:'2025',section:'A',name:'Software Engineering',isDefault:true}});
  }
  const overlapsLive=(d,time)=>{
    if(d!==live.day) return false;
    const [a,b]=String(time).split('-').map(x=>{ try{ return timeToNumber(x); }catch(e){ return 0; } });
    const e=b<a?b+720:b;
    return a<live.end&&e>live.start;
  };
  // Courses added on the test account come from the real timetable, so adding
  // one can be tried out too.
  try{ getAddedCourses().forEach(c=>resolveMyCourseRows(c).forEach(r=>{ if(!day||r.day===day) rows.push(r); })); }catch(e){}
  Object.keys(DEMO_WEEK).forEach(d=>{
    if(day&&d!==day) return;
    DEMO_WEEK[d].forEach(([name,time,location,note])=>{
      if(removed.includes(name.toUpperCase())) return;
      if(overlapsLive(d,time)) return;
      rows.push({day:d,name,location,time,note:note||'',
        course:{school:'computing',dept:'BS CS',batch:'2025',section:'A',name,isDefault:true}});
    });
  });
  const order=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  rows.sort((a,b)=>(order.indexOf(a.day)-order.indexOf(b.day))||(slotToMinutes(String(a.time).split('-')[0])-slotToMinutes(String(b.time).split('-')[0])));
  return rows;
}
function demoCourses(){
  const removed=demoRemoved();
  const names=[...new Set(Object.values(DEMO_WEEK).flat().map(r=>r[0]))];
  const own=names.filter(n=>!removed.includes(n.toUpperCase()))
    .map(name=>({school:'computing',dept:'BS CS',batch:'2025',section:'A',name,isDefault:true}));
  let added=[]; try{ added=getAddedCourses(); }catch(e){}
  return [...own,...added];
}
// Papers dated from today, so exam mode always has one on now and more ahead.
function demoPapers(){
  const today=ExamRooms.dateKey(new Date());
  const day=n=>{ const d=new Date(today+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
  const t12=m=>{ const h=Math.floor(m/60)%24; return `${String((h+11)%12+1).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`; };
  const now=(typeof nowMinutes==='function')?nowMinutes():600;
  const start=Math.max(0,Math.floor((now-60)/30)*30), end=Math.min(23*60+59,start+180);
  const row=(date,time,course,code)=>({date,time,course,code,batch:'2025',sections:{CS:['A']},school:'computing',demo:true});
  return [
    row(day(0),`${t12(start)} to ${t12(end)} ${end>=720?'PM':'AM'}`,'Data Structures','CS2001'),
    row(day(1),'09:00 to 12:00 PM','Linear Algebra','MT1004'),
    row(day(2),'01:00 to 04:00 PM','Digital Logic Design','EE2003'),
    row(day(4),'09:00 to 11:00 AM','Pakistan Studies','SS1013')
  ];
}

function myCoursesRowsForDay(day){
  if(demoAccountActive()) return demoRows(day);
  const rows=[];
  getMyCourses().forEach(c=>{ resolveMyCourseRows(c).forEach(r=>{ if(!day||r.day===day) rows.push(r); }); });
  const dayOrder=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  rows.sort((a,b)=>{
    const d=dayOrder.indexOf(a.day)-dayOrder.indexOf(b.day);
    if(d!==0) return d;
    try{ return timeToNumber(a.time)-timeToNumber(b.time); }catch(e){ return 0; }
  });
  return rows;
}

function loadMyCoursesTT(){
  const out=document.getElementById('tt-out');
  if(!out) return;
  const day=document.getElementById('day')?.value||'';
  const saved=getMyCourses();
  saveTTPrefs();
  if(!saved.length){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'No courses saved yet',
      message:'Pick a department, batch and section, choose a course, then press "Add to my courses".',
      note:'Your courses are saved on this device along with your profile.'
    });
    return;
  }
  const rows=myCoursesRowsForDay(day);
  if(!rows.length){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:day?('Nothing on '+day):'No sessions found',
      message:'You have '+saved.length+' saved course'+(saved.length===1?'':'s')+', but none of them meet on the selected day.',
      note:'Try another day, or manage your courses from your profile.'
    });
    return;
  }
  const currentSlot=getCurrentSlot();
  out.innerHTML='<table class="tt-result-table">'+
    '<thead><tr><th style="width:32%">Course</th><th style="width:13%">Day</th><th style="width:15%">Class</th><th style="width:18%">Location</th><th style="width:22%">Time</th></tr></thead>'+
    '<tbody>'+rows.map(r=>{
      const note=r.note||'';
      const cls=/cancel/i.test(note)?'tt-course is-cancelled':'tt-course';
      const isCurrent=currentSlot && String(r.time||'').includes('-') && String(r.time||'').split('-')[0].trim()===currentSlot.split('-')[0].trim();
      const fmtTime = r.time && r.time.includes('-') ? fmtSlot(r.time) : r.time;
      const origin=(String(r.course.dept||'').replace(/^BS\s+/,'')+' '+(r.course.batch||'')+(r.course.section?('-'+r.course.section):'')).trim();
      return '<tr class="'+(isCurrent?'is-current':'')+'"><td>'+noteBadgeHTML(note)+'<div class="'+cls+'">'+escHtml(stripNote(r.name))+'</div></td>'+
             '<td><div class="tt-day">'+escHtml(r.day)+'</div></td>'+
             '<td><div class="tt-sec">'+escHtml(origin)+'</div></td>'+
             '<td><div class="tt-room">'+escHtml(r.location)+'</div></td>'+
             '<td><div class="tt-time">'+escHtml(fmtTime)+'</div></td></tr>';
    }).join('')+'</tbody></table>';
}

/* The COURSE picker sits after SECTION and lists that section's distinct
   courses. Hidden in the two virtual departments, which have no section. */
function refreshMyCoursePicker(){
  const cell=document.getElementById('tt-course-cell');
  const sel=document.getElementById('tt-course');
  const btn=document.getElementById('tt-course-add');
  if(!cell||!sel||!btn) return;
  const dep=document.getElementById('dept')?.value||'';
  const bat=document.getElementById('batch')?.value||'';
  const sec=document.getElementById('sec')?.value||'';
  if(dep===MYCOURSES_DEPT||dep===REPEAT_DEPT){ cell.hidden=true; return; }
  cell.hidden=false;
  const names=new Set();
  if(dep&&bat&&sec){
    [sec,ALL_SECTIONS].forEach(s=>{
      const days=((TT[dep]||{})[bat]||{})[s]||{};
      Object.values(days).forEach(arr=>(arr||[]).forEach(e=>{
        const n=stripNote(entryCourse(e)).trim();
        if(n) names.add(n);
      }));
    });
  }
  const list=[...names].sort();
  fillSelectOptions(sel,list,null,sec?(list.length?'-- Course --':'No courses in this section'):'Select a section first');
  sel.disabled=!list.length;
  btn.disabled=!list.length;
}

function addSelectedCourse(){
  const status=document.getElementById('tt-course-status');
  const say=(msg,bad)=>{ if(status){ status.textContent=msg; status.classList.toggle('is-error',!!bad); } };
  if(!getProfileCookie()){ say('Make your profile first — your courses are saved with it.',true); return; }
  // TT_SCHOOL, not the select: the picker lists from TT, so the course being
  // added belongs to whichever school TT holds right now.
  const school=TT_SCHOOL;
  if(!school){
    say('The timetable is running on backup data right now, so a course cannot be saved to the right school yet. Try again once it reloads.',true);
    return;
  }
  const dept=document.getElementById('dept')?.value||'';
  const batch=document.getElementById('batch')?.value||'';
  const section=document.getElementById('sec')?.value||'';
  const name=document.getElementById('tt-course')?.value||'';
  if(!dept||!batch||!section||!name){ say('Choose a department, batch, section and course first.',true); return; }
  const res=addMyCourse({school,dept,batch,section,name});
  if(!res.ok){
    if(res.reason==='duplicate') say('"'+name+'" is already in your courses.',true);
    else if(res.reason==='full') say('You can save up to '+MYCOURSES_MAX+' courses.',true);
    else say('Make your profile first — your courses are saved with it.',true);
    return;
  }
  say('Added "'+name+'". You now have '+res.count+' course'+(res.count===1?'':'s')+'.');
  renderMyCoursesList();
  refreshTTFilters();
  showProfileSuccessToast('Course added to your courses');
}

/* The list inside the profile modal, where courses are removed. */
function renderMyCoursesList(){
  const wrap=document.getElementById('profile-courses');
  const body=document.getElementById('profile-courses-list');
  const count=document.getElementById('profile-courses-count');
  if(!wrap||!body) return;
  const list=getMyCourses();
  // Shown whenever a profile exists, not just once something has been
  // customised: this list IS the student's courses now, editable from the
  // first time they open it.
  wrap.hidden=!getProfileCookie();
  if(count) count.textContent=String(list.length);
  if(!list.length){
    body.innerHTML='<div class="profile-courses-empty">No courses yet. Add them from the Timetable tab.</div>';
    return;
  }
  body.innerHTML=list.map(c=>{
    const key=myCourseKey(c).replace(/&/g,'&amp;').replace(/'/g,'&#39;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    const origin=(String(c.dept||'').replace(/^BS\s+/,'')+' '+(c.batch||'')+(c.section?('-'+c.section):'')).trim();
    const tag=c.isDefault?'<span class="profile-course-tag">SECTION</span>':'<span class="profile-course-tag is-added">ADDED</span>';
    return '<div class="profile-course-row">'+
      '<span class="profile-course-text"><span class="profile-course-name">'+escHtml(c.name)+tag+'</span>'+
      '<span class="profile-course-origin">'+escHtml(origin)+'</span></span>'+
      '<button class="profile-course-remove" type="button" title="Remove this course" aria-label="Remove '+escHtml(c.name)+'" onclick="removeMyCourseAndRefresh(&quot;'+key+'&quot;)">&times;</button>'+
    '</div>';
  }).join('');
}
// Looks the course object up by its key rather than taking one, since the two
// halves of the overlay are removed differently — see removeMyCourse.
function removeMyCourseAndRefresh(key){
  const course=getMyCourses().find(c=>myCourseKey(c)===key);
  removeMyCourse(course);
  renderMyCoursesList();
  refreshTTFilters();
  if(document.getElementById('p0')?.classList.contains('on')) loadTT();
}
window.addSelectedCourse=addSelectedCourse;
window.removeMyCourseAndRefresh=removeMyCourseAndRefresh;
window.renderMyCoursesList=renderMyCoursesList;
function showTTSkeleton(){
  const out=document.getElementById('tt-out');
  if(!out) return;
  out.innerHTML='<div class="tt-skeleton">'+
    Array(4).fill('<div class="tt-skeleton-row"><div class="tt-skeleton-bar wide"></div><div class="tt-skeleton-bar med"></div><div class="tt-skeleton-bar narrow"></div></div>').join('')+
  '</div>';
}
function loadTT(){
  showTTSkeleton();
  const dep=document.getElementById('dept').value;
  if(dep===MYCOURSES_DEPT){loadMyCoursesTT();return;}
  if(dep===REPEAT_DEPT){loadRepeatTT();return;}
  const bat=document.getElementById('batch').value;
  const sec=document.getElementById('sec').value;
  const day=document.getElementById('day').value;
  // Batch-wide classes (the sheet names a dept and year but no section, e.g.
  // "Project (AI/DS)") are stored once under ALL_SECTIONS. Fold them into
  // whichever section is selected so the whole batch sees them.
  const secData=(TT[dep]&&TT[dep][bat]&&TT[dep][bat][sec]&&TT[dep][bat][sec][day])||[];
  const allData=(sec&&TT[dep]&&TT[dep][bat]&&TT[dep][bat][ALL_SECTIONS]&&TT[dep][bat][ALL_SECTIONS][day])||[];
  const rawData=allData.length?mergeSectionEntries(secData,allData):secData;
  // A repeat (yellow) class must appear ONLY under "Repeat Courses", never in
  // the regular batch/section view. Drop any entry that matches a repeat one
  // for this dept+section+day (matched by time + room, or time + course name).
  const repIdx=buildRepeatIndex().filter(r=>r.dept===dep&&r.section===sec&&r.day===day);
  const data=repIdx.length?rawData.filter(e=>{
    const tm=e.time||e.t||'';
    const nloc=normalizeRoomName(e.location||e.l||'');
    const nm=String(e.name||e.c||'').toUpperCase().trim();
    return !repIdx.some(r=>r.time===tm&&(normalizeRoomName(r.location)===nloc||r.name.toUpperCase().trim()===nm));
  }):rawData;
  const out=document.getElementById('tt-out');
  if(out){
    if(!dep||!bat||!sec||!day){
      const missing=[];
      if(!dep) missing.push('department');
      if(!bat) missing.push('batch');
      if(!sec) missing.push('section');
      if(!day) missing.push('day');
      const title=!dep ? 'Select a department' : !bat ? 'Select a batch' : !sec ? 'Select a section' : 'Select a day';
      const copy=!dep ? 'Choose a department first to load available batches.' : !bat ? 'Choose a batch to load the section list.' : !sec ? 'Choose a section to continue.' : 'Choose a day to view your timetable.';
      out.innerHTML=`<div class="tt-empty-card"><svg class="tt-empty-icon" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><div class="tt-empty-title">${title}</div><div class="tt-empty-copy">${copy}</div><div class="tt-empty-copy">Missing: ${missing.join(', ')}</div></div>`;
      return;
    }
    saveTTPrefs();
    const validEntries=[];
    const invalidEntries=[];
    data.forEach(course=>{
      try{
        timeToNumber(course.time||course.t||'');
        validEntries.push(course);
      }catch(e){
        invalidEntries.push(course);
      }
    });
    const sortedValidEntries=validEntries.sort((a,b)=>timeToNumber(a.time||a.t||'')-timeToNumber(b.time||b.t||''));
    const finalEntries=[...sortedValidEntries,...invalidEntries];
    if(!finalEntries.length){
      out.innerHTML='<div class="tt-empty-card"><div class="tt-empty-icon" aria-hidden="true">◌</div><div class="tt-empty-title">No classes found</div><div class="tt-empty-copy">This department, batch, section, and day combination has no published classes.</div><div class="tt-empty-copy">Try another day or switch sections.</div></div>';
      return;
    }
    const currentSlot=getCurrentSlot();
    out.innerHTML=`<table class="tt-result-table">
      <thead><tr><th style="width:38%">Course</th><th style="width:22%">Location</th><th style="width:40%">Time</th></tr></thead>
      <tbody>${finalEntries.map(r=>{
        const name=r.name||r.c||'';
        const location=r.location||r.l||'';
        const time=r.time||r.t||'';
        const note=r.note||r.n||extractNote(name);
        const cls=/cancel/i.test(note)?'tt-course is-cancelled':'tt-course';
        const isCurrent=currentSlot && String(time).includes('-') && String(time).split('-')[0].trim()===currentSlot.split('-')[0].trim();
        const fmtTime = time && time.includes('-') ? fmtSlot(time) : time;
        return `<tr class="${isCurrent?'is-current':''}"><td>${noteBadgeHTML(note)}<div class="${cls}">${escHtml(stripNote(name))}</div></td><td><div class="tt-room">${escHtml(location)}</div></td><td><div class="tt-time">${escHtml(fmtTime)}</div></td></tr>`;
      }).join('')}</tbody>
    </table>`;
  }
}

/* ── Live clock + auto-refresh rooms when slot changes ── */
let _lastSlot=null;
function islamabadTimeParts(){
  const now=new Date();
  const timeParts=timeFormatter.formatToParts(now);
  const hour=timeParts.find(p=>p.type==='hour')?.value||'';
  const minute=timeParts.find(p=>p.type==='minute')?.value||'';
  const dateParts=dateFormatter.formatToParts(now);
  const weekday=dateParts.find(p=>p.type==='weekday')?.value||DAYNAMES[now.getDay()];
  const day=dateParts.find(p=>p.type==='day')?.value||'';
  const month=dateParts.find(p=>p.type==='month')?.value||'';
  const year=dateParts.find(p=>p.type==='year')?.value||'';
  return { hour,minute,weekday,day,month:month.slice(0,3),year };
}
function tickBanner(){
  const p=islamabadTimeParts();
  const t=`${p.hour}:${p.minute}`;
  const d=p.weekday;
  const dateStr=`${p.day} ${p.month} ${p.year}`;
  updateRoomMode();
  const slot=isExamSeason?getCurrentSlotFor(slotsForRoom('')):getCurrentSlot();

  const hc=document.getElementById('clk');if(hc)hc.textContent=t;
  const hd=document.getElementById('clk-day');if(hd)hd.textContent=d+' — '+dateStr;
  const rt=document.getElementById('r-time');if(rt)rt.textContent=t;
  const rd=document.getElementById('r-day-div');if(rd)rd.textContent=d+' · '+dateStr;
  const rs=document.getElementById('r-slot');if(rs)rs.textContent=slot?`${isExamSeason?'EXAM SEATING':'CURRENT SLOT'}: ${fmtSlot(slot,isExamSeason)}`:'NO ACTIVE SLOT RIGHT NOW';

  // Auto-refresh rooms view whenever the active slot changes
  const roomTickKey=roomDateForDay()+':'+slot+':'+roomExamStatus;
  if(roomTickKey!==_lastSlot){
    _lastSlot=roomTickKey;
    const p1=document.getElementById('p1');
    if(p1&&p1.classList.contains('on')){
      const daySel=document.getElementById('r-day-sel');
      if(daySel&&daySel.value) onDayChange();
    }
  }
}
setInterval(tickBanner,1000);
tickBanner();
syncBlockLabsSections(DEFAULT_BLOCK_FLOORS);
syncBlockLabsSections(BLOCK_FLOORS);
initLiveSheetSync();

// Hash-based routing: open panel from URL hash on load
(function initHashRouting(){
  const hash=location.hash.replace('#','');
  const slugs=['timetable','freerooms','showup','exams','faculty'];
  const idx=slugs.indexOf(hash);
  // Deferred to a microtask, not called inline. sw() runs the opened tab's
  // init, and those inits read bindings declared further down this file
  // (SHOWUP_SCHEDULE_URL, EXAM_SCHEDULE_URL, SEATING_PLAN_URL, FACULTY_DATA).
  // Calling it here reached them inside their temporal dead zone, and the
  // ReferenceError aborted the rest of app.js — so deep-linking to #showup,
  // #exams, #seating or #faculty left the app half-initialized. A microtask
  // runs once this script finishes but still before first paint, so the tab
  // opens with everything defined and without a flash of the default tab.
  if(idx>=0) queueMicrotask(()=>sw(idx,false));
  window.addEventListener('hashchange',()=>{
    const h=location.hash.replace('#','');
    const i=slugs.indexOf(h);
    if(i>=0) sw(i,false);
  });
})();

/* ══════════════════════════════════════════
   SHOW UP SCHEDULE
   Real data, loaded from db/showup/<school>.json (synced from
   an emailed workbook whose subject contains "showup"). Same matrix layout
   and JSON shape as the Final Exam Schedule (date/time-slot cells with
   BS(dept) (sections) groups per course).
══════════════════════════════════════════ */
const SHOWUP_SCHEDULE_URL='/db/showup/computing.json';
let _showupData=null;
let _showupLoadPromise=null;

function loadShowupScheduleData(){
  if(_showupData) return Promise.resolve(_showupData);
  if(_showupLoadPromise) return _showupLoadPromise;
  _showupLoadPromise=fetch(SHOWUP_SCHEDULE_URL,{cache:'no-store'})
    .then(r=>{ if(!r.ok) throw new Error('Show up schedule file not found'); return r.json(); })
    .then(data=>{
      _showupData=data||{};
      if(!Array.isArray(_showupData.exams)) _showupData.exams=[];
      return _showupData;
    })
    .catch(err=>{ _showupLoadPromise=null; throw err; });
  return _showupLoadPromise;
}

function showupForDeptBatch(dept,batch){
  const exams=(_showupData&&_showupData.exams)||[];
  return exams.filter(e=>e.sections&&e.sections[dept]&&(!batch||e.batch===batch));
}

// A section like "J1"/"J2" belongs to the same base section "J". Grouping by
// this base means the dropdown offers just "J" and selecting it matches both.
function baseSection(sec){
  return String(sec||'').replace(/\d+$/,'');
}

// Timetable short names that examCourseNamesMatch() cannot link to the show-up
// sheet's full title. Values are how that title starts.
const SHOWUP_COURSE_ALIASES={
  'ADV STATS':['ADVANCED STATISTICS'],
  'AGENTIC AI':['AGENTIC ARTIFICIAL INTELLIGENCE'],
  'ALGO':['DESIGN AND ANALYSIS OF ALGORITHMS'],
  'APP HCI':['APPLIED HUMAN COMPUTER INTERACTION'],
  'ARTS & HUMANITIES':['ARTS HUMANITIES'],
  'BLOCKCHAIN':['BLOCKCHAIN'],
  'BUSINESS RESEARCH':['METHODS IN BUSINESS RESEARCH'],
  'CALCULUS':['CALCULUS'],
  'COMP WRCH':['COMPUTER ARCHITECTURE'],
  'DATA WARE & BI':['DATA WAREHOUSING'],
  'DB':['DATABASE SYSTEMS'],
  'DEEP LEARN':['DEEP LEARNING'],
  'DISCRETE':['DISCRETE STRUCTURES'],
  'EDGE COMP':['EDGE COMPUTING'],
  'EMBED ROBO':['EMBEDDED CONTROL OF ROBOTICS'],
  'FORMAL METHODS':['FORMAL METHODS'],
  'FUNC ENG LAB':['FUNCTIONAL ENGLISH - LAB'],
  'FUND OF CV':['FUNDAMENTALS OF COMPUTER VISION'],
  'FUND OF SPM':['FUNDAMENTALS OF SOFTWARE PROJECT MANAGEMENT'],
  'GAME DESIGN':['GAME DESIGN'],
  'IDEOLOGY OF PAK':['IDEOLOGY AND CONSTITUTION OF PAKISTAN'],
  'IICT':['INTRODUCTION TO INFORMATION AND COMMUNICATION'],
  'IICT LAB':['INTRODUCTION TO INFORMATION AND COMMUNICATION'],
  'INFO RET & TEXT MINING':['INFORMATION RETRIEVAL AND TEXT MINING'],
  'INTRO TO DS':['INTRODUCTION TO DATA SCIENCE'],
  'INTRO TO SE':['INTRODUCTION TO SOFTWARE ENGINEERING'],
  'ISLAMIC':['ISLAMIC STUDIES'],
  'KNOWL REP':['KNOWLEDGE REPRESENTATION'],
  'MULTIAGENT SYS':['MULTIAGENT SYSTEMS'],
  'PPIT':['PROFESSIONAL PRACTICES IN IT'],
  'PROCESS MINING':['PROCESS MINING'],
  'S/W CONST':['SOFTWARE CONSTRUCTION'],
  'S/W QUALITY ENGG':['SOFTWARE QUALITY ENGINEERING'],
  'S/W RE-ENGG':['SOFTWARE RE-ENGINEERING'],
  'SEC OPS':['SECURITY OPERATIONS'],
  'SECURITY OPS':['SECURITY OPERATIONS'],
  'SMD':['SOFTWARE FOR MOBILE DEVICES'],
  'STAT MODELING':['STATISTICAL MODELLING'],
  'VULNERABILITY ASSES.':['VULNERABILITY ASSESSMENT']
};
function showupCourseNamesMatch(shortName,fullName){
  // "Func Eng Lab (A1)" names the lab group, not a different course.
  const short=normalizeExamCourseName(String(shortName||'').replace(/\([A-Z]\d\)/i,''));
  const full=normalizeExamCourseName(fullName);
  return (SHOWUP_COURSE_ALIASES[short]||[]).some(start=>full.startsWith(start))
    ||examCourseNamesMatch(short,full);
}

/* The show-ups for exactly what is in My Courses: the student's own section
   minus removals, plus added courses under the section they were added with.
   `missing` lists courses the sheet has no show-up for, so nothing disappears
   without being mentioned. */
function showupsForMyCourses(){
  const exams=(_showupData&&_showupData.exams)||[];
  const scope=myScopeFromCookie();
  const rows=new Set(),missing=[];
  const deptOf=c=>String(c.dept||'').replace(/^BS\s+/i,'').trim().toUpperCase();
  const inSection=(e,dept,section)=>((e.sections||{})[dept]||[]).some(s=>s===section||baseSection(s)===baseSection(section));

  // Timetable not loaded yet: use the sheet's own list for the section.
  if(scope&&scope.school==='computing'&&!myDefaultCourseNames(scope).length){
    const removed=getRemovedCourseNames();
    exams.forEach(e=>{
      if(e.batch===scope.batch&&inSection(e,deptOf(scope),scope.section)
        &&!removed.some(name=>showupCourseNamesMatch(name,e.course))) rows.add(e);
    });
  }

  getMyCourses().forEach(c=>{
    if(c.school&&c.school!=='computing') return;
    const dept=deptOf(c);
    // Repeat classes are filed under a "REPEAT" batch in the timetable, while
    // the show-up sheet lists them under the batch they are taught with.
    const repeat=REPEAT_BATCH_KEYS.includes(c.batch);
    const offered=exams.filter(e=>e.sections&&e.sections[dept]&&(repeat||e.batch===c.batch)
      &&showupCourseNamesMatch(c.name,e.course));
    const group=(String(c.name).match(/\(([A-Z]\d)\)/i)||[])[1];
    let mine=offered.filter(e=>group?e.sections[dept].includes(group.toUpperCase()):inSection(e,dept,c.section));
    if(!mine.length){
      // Combined classes (most electives) are timetabled for several sections
      // but listed under one. Accept another section's show-up only if it is
      // the same class, or the only one offered and no other section has it.
      const slots=section=>resolveMyCourseRows({...c,section}).map(r=>[r.day,r.time,r.location].join('|'));
      const own=new Set(slots(c.section));
      mine=offered.filter(e=>e.sections[dept].some(s=>{
        const theirs=slots(baseSection(s));
        return theirs.length?theirs.some(slot=>own.has(slot)):offered.length===1;
      }));
    }
    if(repeat&&mine.length>1){
      // Same course and section in two batches: the repeat is the one that is
      // not part of that batch's regular timetable.
      const extra=mine.filter(e=>!e.sections[dept].some(s=>
        myDefaultCourseNames({school:'computing',dept:c.dept,batch:e.batch,section:baseSection(s)})
          .some(name=>showupCourseNamesMatch(name,e.course))));
      if(extra.length) mine=extra;
    }
    if(mine.length) mine.forEach(e=>rows.add(e));
    else if(!/\b(lab|seminar|workshop|project)\b/i.test(c.name)) missing.push(c.name);
  });
  return {rows:[...rows].sort(compareExamDateTime),missing:[...new Set(missing)]};
}

const SHOWUP_PREF_KEY='fast_showup_prefs';
function readShowupPrefs(){
  try{ const raw=localStorage.getItem(SHOWUP_PREF_KEY); return raw?JSON.parse(raw):{}; }
  catch(e){ return {}; }
}
function saveShowupPrefs(){
  const dept=document.getElementById('su-dept')?.value||'';
  const batch=document.getElementById('su-batch')?.value||'';
  const sec=document.getElementById('su-sec')?.value||'';
  try{ localStorage.setItem(SHOWUP_PREF_KEY,JSON.stringify({dept,batch,sec})); }catch(e){}
}

function refreshShowupSourceBadge(){
  const badge=document.getElementById('showup-source-badge');
  if(!badge) return;
  badge.textContent='SHOW UP SCHEDULE';
}

function refreshShowupSectionOptions(){
  const dept=document.getElementById('su-dept').value;
  const batch=document.getElementById('su-batch').value;
  const secSel=document.getElementById('su-sec');
  if(!secSel) return;
  const prev=secSel.value;
  const bases=[...new Set(showupForDeptBatch(dept,batch).flatMap(e=>(e.sections[dept]||[]).map(baseSection)))].sort();
  fillSelectOptions(secSel,bases,null,'-- Any Section --');
  if(bases.includes(prev)) secSel.value=prev;
}

function onShowupDeptChange(){ saveShowupPrefs(); refreshShowupSectionOptions(); renderShowupSchedule(); }
function onShowupBatchChange(){ saveShowupPrefs(); refreshShowupSectionOptions(); renderShowupSchedule(); }

function renderShowupSchedule(){
  const dept=document.getElementById('su-dept').value;
  const batch=document.getElementById('su-batch').value;
  const sec=document.getElementById('su-sec').value;
  const out=document.getElementById('showup-out');
  if(!out) return;
  if(!dept||!batch){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'Select department and batch year',
      message:'Choose both filters to load the latest show-up schedule.',
      note:'The schedule appears here after the synced data is available.'
    });
    return;
  }
  saveShowupPrefs();
  let data=showupForDeptBatch(dept,batch);
  // Selected section is a base (e.g. "J"); match any token whose base equals it (J1, J2, ...).
  if(sec) data=data.filter(e=>(e.sections[dept]||[]).some(s=>baseSection(s)===sec));

  if(!data.length){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'No show-up schedule found',
      message:'No entries match this department and batch year.',
      note:'Try another batch or clear the section filter.'
    });
    return;
  }

  const sorted=[...data].sort(compareExamDateTime);
  const rows=sorted.map(e=>{
    const d=e.date?new Date(e.date+'T00:00:00'):null;
    const cd=d&&!e.cancelled?examCountdown(d):null;
    const secsForDept=(e.sections[dept]||[]).join(', ');
    return `<tr>
      <td><div class="exam-course-name">${escHtml(e.code||'')} ${escHtml(e.course||'')}${e.cancelled?' <span class="tt-note cancel">CANCELLED</span>':''}</div><div class="exam-time-txt">SEC ${escHtml(secsForDept)}${e.teacher?' &middot; '+escHtml(e.teacher):''}</div></td>
      <td>
        <div class="exam-date-pill fin">${d?dDay(d)+', '+dFmt(d):'Date TBA'}</div>
        <div class="exam-time-txt"${e.cancelled?' style="text-decoration:line-through"':''}>${escHtml(e.time||'Time TBA')}</div>
        ${cd?`<span class="exam-countdown ${cd.cls}">${cd.label}</span>`:''}
      </td>
      <td><div class="exam-room-txt">${escHtml(e.venue||'TBA')}</div></td>
    </tr>`;
  }).join('');

  out.innerHTML=`
    <div class="exam-header-bar">
      <span class="exam-header-label">BS ${dept} &nbsp;·&nbsp; BATCH ${batch}${sec?(' &nbsp;·&nbsp; SEC '+sec):''}</span>
      <span class="exam-header-badge fin">SHOW UP</span>
    </div>
    <div class="exam-table-wrap">
      <table class="exam-tbl">
        <thead><tr>
          <th class="fin" style="width:48%">COURSE</th>
          <th class="fin" style="width:32%">DATE &amp; TIME</th>
          <th class="fin" style="width:20%">VENUE</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function initShowupSchedulePanel(){
  const prefs=readShowupPrefs();
  const deptSel=document.getElementById('su-dept'),batchSel=document.getElementById('su-batch'),secSel=document.getElementById('su-sec');
  const out=document.getElementById('showup-out');
  if(out) out.innerHTML=renderUiState({ kind:'loading', title:'Loading show-up schedule', message:'Fetching the latest synced schedule.' });
  loadShowupScheduleData().then(()=>{
    if(prefs.dept&&deptSel) deptSel.value=prefs.dept;
    if(prefs.batch&&batchSel) batchSel.value=prefs.batch;
    refreshShowupSourceBadge();
    refreshShowupSectionOptions();
    if(prefs.sec&&secSel) secSel.value=prefs.sec;
    renderShowupSchedule();
  }).catch(()=>{
    refreshShowupSourceBadge();
    if(out) out.innerHTML=renderUiState({
      kind:'error',
      title:'Could not load show-up schedule',
      message:'The synced schedule source is unavailable right now.',
      note:'Try again in a moment.'
    });
  });
}

/* ══════════════════════════════════════════
   EXAM SCHEDULE DATA
══════════════════════════════════════════ */
function dFmt(d){const M=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];return `${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}`;}
function dDay(d){return["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()];}

/* Real data, loaded from db/exams/<school>.json (synced from the
   Final Examination Schedule xlsx via the Gmail sync backend). */
// Use MongoDB directly: tracked db/exams snapshots can shadow URL rewrites.
const EXAM_SCHEDULE_URLS={computing:'/api/db?doc=exams/computing',engineering:'/api/db?doc=exams/engineering',business:'/api/db?doc=exams/business'};
let _examData=null;
let _examLoadPromise=null;
let _examSchool='computing';
let _examPanelVersion=0;

// The last good schedule is kept on the device per school, so opening the app
// shows it instantly while a fresh copy loads in the background.
const EXAM_CACHE_PREFIX='vtable_exam_cache_v1_';
function readExamCache(school){
  try{
    const d=JSON.parse(localStorage.getItem(EXAM_CACHE_PREFIX+school)||'null');
    return d&&Array.isArray(d.exams)?d:null;
  }catch(e){ return null; }
}
function writeExamCache(school,data){
  try{ localStorage.setItem(EXAM_CACHE_PREFIX+school,JSON.stringify(data)); }catch(e){}
}
let _examRefreshed={};
function loadExamScheduleData(){
  if(_examData) return Promise.resolve(_examData);
  if(_examLoadPromise) return _examLoadPromise;
  const school=_examSchool;
  const cached=readExamCache(school);
  if(cached){
    _examData=cached;
    if(!_examRefreshed[school]){
      _examRefreshed[school]=true;
      fetchExamScheduleFresh(school).then(fresh=>{
        if(_examSchool!==school) return;
        _examData=fresh;
        if(typeof onExamDataRefreshed==='function') onExamDataRefreshed();
      }).catch(()=>{ _examRefreshed[school]=false; });
    }
    return Promise.resolve(cached);
  }
  const request=fetchExamScheduleFresh(school)
    .then(data=>{
      // A request from a previously selected school may finish last.
      if(_examLoadPromise===request) _examData=data;
      return data;
    })
    .catch(err=>{ if(_examLoadPromise===request) _examLoadPromise=null; throw err; });
  _examLoadPromise=request;
  return _examLoadPromise;
}
function fetchExamScheduleFresh(school){
  return fetch(EXAM_SCHEDULE_URLS[school]||EXAM_SCHEDULE_URLS.computing,{cache:'no-store'})
    .then(r=>{ if(!r.ok) throw new Error('Exam schedule file not found'); return r.json(); })
    .then(data=>{
      data=data||{};
      if(!Array.isArray(data.exams)) data.exams=[];
      if(!Array.isArray(data.flat_exams)) data.flat_exams=[];
      // FSE exam exports encode departments in notes (BEE-A / BCE-A), while
      // FSC and FSM exports use the structured sections map. Normalize FSE
      // rows so the same department filters work for every school.
      data.exams.forEach(e=>{
        if(e.sections&&Object.keys(e.sections).length) return;
        const sections={};
        for(const match of String(e.notes||'').matchAll(/\bB(EE|CE)\s*-\s*([A-E](?:\s*,\s*[A-E])*)/gi)){
          sections[match[1].toUpperCase()]=match[2].split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
        }
        if(Object.keys(sections).length) e.sections=sections;
      });
      writeExamCache(school,data);
      return data;
    });
}

function onExamSchoolChange(){
  const school=document.getElementById('ex-school')?.value||'computing';
  setExamSchool(school);
}
function setExamSchool(school){
  _examSchool=school;
  _examData=null;
  _examLoadPromise=null;
  try{localStorage.setItem('fast_exam_school',school);}catch(e){}
  initExamSchedulePanel();
}

// Some "schedule" emails are a Midterm/Sessional schedule rather than the
// Final Exam Schedule - a room-grid layout with no department/section info
// at all per course, so it's shown as one flat table (no dept/batch/section
// filtering applies to it) instead of going through examsForDeptBatch.
function renderFlatExamSchedule(){
  const out=document.getElementById('exam-flat-out');
  if(!out) return;
  const entries=(_examData&&_examData.flat_exams)||[];
  if(!entries.length){ out.innerHTML=''; return; }
  const flat=entries.filter(examMatchesMyCourse);
  if(!flat.length){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'No selected-course papers found',
      message:'Only papers for courses saved in My Courses are shown here.',
      note:'Use the filters below to view the schedule.'
    });
    return;
  }
  const sorted=[...flat].sort(compareExamDateTime);
  const rows=sorted.map(e=>{
    const d=e.date?new Date(e.date+'T00:00:00'):null;
    const cd=d?examCountdown(d):null;
    return `<tr>
      <td><div class="exam-course-name">${escHtml(e.code||'')} ${escHtml(e.course||'')}</div></td>
      <td>
        <div class="exam-date-pill fin">${d?dDay(d)+', '+dFmt(d):'—'}</div>
        <div class="exam-time-txt">${escHtml(e.time||'')}</div>
        ${cd?`<span class="exam-countdown ${cd.cls}">${cd.label}</span>`:''}
      </td>
      <td><div class="exam-room-txt">${escHtml(e.room||'—')}</div></td>
    </tr>`;
  }).join('');
  out.innerHTML=`
    <div class="exam-header-bar">
      <span class="exam-header-label">MIDTERM / SESSIONAL SCHEDULE — ALL COURSES</span>
      <span class="exam-header-badge fin">NO DEPT FILTER</span>
    </div>
    <div class="exam-table-wrap" style="margin-bottom:18px">
      <table class="exam-tbl">
        <thead><tr>
          <th class="fin" style="width:48%">COURSE</th>
          <th class="fin" style="width:32%">DATE &amp; TIME</th>
          <th class="fin" style="width:20%">ROOM</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function examCourseName(e){
  return String(e?.course||e?.notes||e?.code||'').trim();
}
function examStartMinutes(time){
  const match=String(time||'').match(/(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i);
  if(!match) return Number.POSITIVE_INFINITY;
  return parseClock(match[1],match[2],match[3]);
}
function compareExamDateTime(a,b){
  // Undated entries (not announced yet) go last, not first.
  return String(a?.date||'9999').localeCompare(String(b?.date||'9999'))
    ||examStartMinutes(a?.time)-examStartMinutes(b?.time)
    ||examCourseName(a).localeCompare(examCourseName(b));
}
function normalizeExamCourseName(name){
  return String(name||'')
    .replace(/^[A-Z]{2,4}\s*[-]?\s*\d{3,4}\s*/i,'')
    .replace(/\s+/g,' ')
    .trim()
    .toUpperCase();
}
function examCourseNamesMatch(left,right){
  const a=normalizeExamCourseName(left).replace(/[^A-Z0-9]/g,'');
  const b=normalizeExamCourseName(right).replace(/[^A-Z0-9]/g,'');
  if(!a||!b) return false;
  if(a===b) return true;
  const isUhq=value=>value.startsWith('UHQ')||value.includes('UNDERSTANDINGOFHOLYQURAN');
  if(isUhq(a)&&isUhq(b)) return true;
  const words=value=>normalizeExamCourseName(value)
    .replace(/[^A-Z0-9 ]/g,' ')
    .split(/\s+/)
    .filter(word=>word&&!['AND','OF','THE'].includes(word));
  const aw=words(left),bw=words(right);
  const hasLab=list=>list.some(word=>/^LAB(ORATORY)?$/.test(word));
  if(hasLab(aw)!==hasLab(bw)) return false;
  // "OOP Lab" vs "Object Oriented Programming Lab": once both sides agree on
  // being a lab, compare the abbreviation against the full name without "Lab".
  const core=list=>list.filter(word=>!/^LAB(ORATORY)?$/.test(word));
  const ac=core(aw),bc=core(bw);
  if(ac.length===1&&bc.length>1&&ac[0].length>=2&&ac[0]===bc.map(word=>word[0]).join('')) return true;
  if(bc.length===1&&ac.length>1&&bc[0].length>=2&&bc[0]===ac.map(word=>word[0]).join('')) return true;
  if(aw.length===1&&bw.length>1&&a.length>=2&&a===bw.map(word=>word[0]).join('')) return true;
  if(bw.length===1&&aw.length>1&&b.length>=2&&b===aw.map(word=>word[0]).join('')) return true;
  return aw.length>1&&aw.length===bw.length&&aw.every((word,index)=>{
    const other=bw[index];
    return word===other||(Math.min(word.length,other.length)>=2&&(word.startsWith(other)||other.startsWith(word)));
  });
}
function selectedExamCourseNames(){
  const names=new Set();
  const profile=typeof getProfileCookie==='function'?getProfileCookie():null;
  const removed=(profile?.courseRemoved||[]).filter(Boolean);
  const added=(profile?.courses||[]).map(c=>String(c?.name||'').trim()).filter(Boolean);
  if(typeof getMyCourses==='function'){
    getMyCourses().forEach(c=>{
      const name=String(c?.name||'').trim();
      if(name) names.add(name);
    });
  }

  // getMyCourses() normally resolves defaults from the timetable. When the
  // exam tab opens before that data has loaded, rebuild the default list from
  // the saved profile and the exam rows themselves, then apply the same local
  // removals/additions used by My Courses.
  const examDept=profile&&typeof profileDeptCode==='function'?profileDeptCode(profile):'';
  const examBatch=profile&&typeof profileFullBatch==='function'?profileFullBatch(profile):'';
  const examSection=String(profile?.section||'').trim().toUpperCase();
  if(profile&&examDept&&examBatch&&examSection){
    const exams=(_examData&&_examData.exams)||[];
    exams.forEach(e=>{
      const sections=e.sections&&e.sections[examDept];
      if(e.batch===examBatch&&Array.isArray(sections)&&sections.includes(examSection)){
        const name=examCourseName(e);
        if(name&&!removed.some(removedName=>examCourseNamesMatch(removedName,name))) names.add(name);
      }
    });
  }

  // Apply removals after all default sources have been merged. Explicitly
  // added courses are applied last, so adding a previously removed course
  // intentionally puts it back in the exam list.
  [...names].forEach(name=>{
    const wasRemoved=removed.some(removedName=>examCourseNamesMatch(removedName,name));
    const wasAdded=added.some(addedName=>examCourseNamesMatch(addedName,name));
    if(wasRemoved&&!wasAdded) names.delete(name);
  });
  added.forEach(name=>names.add(name));
  return names;
}
function examMatchesMyCourse(e){
  const selectedNames=selectedExamCourseNames();
  if(!selectedNames.size) return false;
  const candidates=[e?.course,e?.notes,e?.code].filter(Boolean);
  return [...selectedNames].some(selected=>candidates.some(candidate=>examCourseNamesMatch(selected,candidate)));
}
function examMatchesExplicitAddedCourse(e){
  const profile=typeof getProfileCookie==='function'?getProfileCookie():null;
  const candidates=[e?.course,e?.notes,e?.code].filter(Boolean);
  return (profile?.courses||[]).some(course=>{
    const dept=String(course?.dept||'').replace(/^BS\s+/i,'').trim().toUpperCase();
    const batch=String(course?.batch||'').replace(/^(\d{2})$/,'20$1');
    const section=String(course?.section||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
    const sections=e?.sections&&e.sections[dept];
    return candidates.some(candidate=>examCourseNamesMatch(course?.name,candidate))
      &&(!batch||e?.batch===batch)
      &&(!dept||(Array.isArray(sections)&&(!section||sections.includes(section))));
  });
}
function examEntriesShareCourse(left,right){
  const leftNames=[left?.course,left?.notes,left?.code].filter(Boolean);
  const rightNames=[right?.course,right?.notes,right?.code].filter(Boolean);
  return leftNames.some(a=>rightNames.some(b=>examCourseNamesMatch(a,b)));
}
function examUsesMyCourses(dept,batch){
  const profile=typeof getProfileCookie==='function'?getProfileCookie():null;
  const ownDept=profile&&typeof profileDeptCode==='function'?profileDeptCode(profile):'';
  const ownBatch=profile&&typeof profileFullBatch==='function'?profileFullBatch(profile):'';
  return Boolean(ownDept&&dept===ownDept&&(!batch||!ownBatch||batch===ownBatch));
}
function examsForDeptBatch(dept,batch){
  if(demoAccountActive()) return demoExamMode()?demoPapers():[];
  const exams=(_examData&&_examData.exams)||[];
  if(!examUsesMyCourses(dept,batch)){
    return exams.filter(e=>e.sections&&e.sections[dept]&&(!batch||e.batch===batch));
  }
  const selected=exams.filter(examMatchesMyCourse);
  return selected.filter(e=>{
    const defaultScope=e.sections&&e.sections[dept]&&(!batch||e.batch===batch);
    if(defaultScope||examMatchesExplicitAddedCourse(e)) return true;
    if(!e.sections||!e.sections[dept]) return false;
    // A default My Courses title can occasionally be published under a
    // different cohort in the exam sheet (UHQ is currently such a case).
    // Use that row only when the selected batch has no paper with the same
    // course identity, so a common title never creates duplicate papers.
    const sameBatchPaper=selected.some(candidate=>candidate!==e
      &&candidate.batch===batch
      &&candidate.sections&&candidate.sections[dept]
      &&examEntriesShareCourse(candidate,e));
    return !sameBatchPaper;
  });
}

const EXAM_PREF_KEY='fast_exam_prefs';
function readExamPrefs(){
  try{ const raw=localStorage.getItem(EXAM_PREF_KEY); return raw?JSON.parse(raw):{}; }
  catch(e){ return {}; }
}
function saveExamPrefs(){
  const dept=document.getElementById('ex-dept')?.value||'';
  const batch=document.getElementById('ex-batch')?.value||'';
  try{ localStorage.setItem(EXAM_PREF_KEY,JSON.stringify({dept,batch})); }catch(e){}
}

function examScheduleLabel(){
  const source=String((_examData&&(_examData.source_filename||_examData.source_subject))||'').toLowerCase();
  if(/(2nd|second|\bii\b)\s*sessional/.test(source)||source.includes('sessional 2')) return 'SESSIONAL II';
  if(/(1st|first|\bi\b)\s*sessional/.test(source)||source.includes('sessional 1')) return 'SESSIONAL I';
  if(source.includes('sessional')) return 'SESSIONAL';
  if(source.includes('mid')) return 'MID-TERM';
  return 'FINAL EXAM';
}

function refreshExamSourceBadge(){
  const badge=document.getElementById('exam-source-badge');
  if(!badge) return;
  badge.textContent=examScheduleLabel()+' SCHEDULE';
}

function onExamDeptChange(){
  const dept=document.getElementById('ex-dept')?.value||'';
  const batch=document.getElementById('ex-batch');
  if(dept&&!examUsesMyCourses(dept)&&batch) batch.value='';
  saveExamPrefs();
  renderExamSchedule();
}
function onExamBatchChange(){ saveExamPrefs(); renderExamSchedule(); }

function refreshExamDepartments(){
  const sel=document.getElementById('ex-dept');
  if(!sel) return;
  const current=sel.value;
  const depts=[...new Set((_examData?.exams||[]).flatMap(e=>Object.keys(e.sections||{})))].sort();
  if(!depts.length) return;
  sel.innerHTML='<option value="">Select Department</option>'+depts.map(d=>`<option value="${escHtml(d)}">${escHtml(d)}</option>`).join('');
  if(depts.includes(current)) sel.value=current;
  else { sel.value=''; const batch=document.getElementById('ex-batch'); if(batch) batch.value=''; }
}

function examCountdown(date){
  const now=new Date();
  now.setHours(0,0,0,0);
  const d=new Date(date);d.setHours(0,0,0,0);
  const diff=Math.round((d-now)/(1000*60*60*24));
  if(diff<0) return{label:`${Math.abs(diff)}d ago`,cls:'past'};
  if(diff===0) return{label:'TODAY',cls:'soon'};
  if(diff<=3) return{label:`IN ${diff}d`,cls:'soon'};
  return{label:`IN ${diff}d`,cls:'upcoming'};
}

function renderExamSchedule(){
  const dept=document.getElementById('ex-dept').value;
  const batch=document.getElementById('ex-batch').value;
  const out=document.getElementById('exam-out');
  if(!out) return;
  if(!dept||!batch){
    out.innerHTML=renderUiState({
      kind:'empty',
      title:'Select department and batch year',
      message:'Choose both filters to load the latest exam schedule.',
      note:'The results area fills as soon as both selectors are set.'
    });
    return;
  }
  saveExamPrefs();
  const data=examsForDeptBatch(dept,batch);

  if(!data.length){
    const usesMyCourses=examUsesMyCourses(dept,batch);
    const hasSelectedCourses=selectedExamCourseNames().size>0;
    out.innerHTML=renderUiState({
      kind:'empty',
      title:usesMyCourses?(!hasSelectedCourses?'No courses selected locally':'No selected-course papers found'):'No exam data found',
      message:usesMyCourses?(!hasSelectedCourses?'Your default courses will appear here, along with any courses added in My Courses.':'None of your locally selected courses match this department and batch year.'):'No exam entries match this department and batch year.',
      note:usesMyCourses?'Only courses saved in My Courses are shown.':'Try another batch year or department.'
    });
    return;
  }

  const sorted=[...data].sort(compareExamDateTime);
  const rows=sorted.map(e=>{
    const d=e.date?new Date(e.date+'T00:00:00'):null;
    const cd=d?examCountdown(d):null;
    const secsForDept=(e.sections[dept]||[]).join(', ');
    return `<tr>
      <td><div class="exam-course-name">${escHtml(e.code||'')} ${escHtml(examCourseName(e))}</div><div class="exam-time-txt">SEC ${escHtml(secsForDept)}</div></td>
      <td>
        <div class="exam-date-pill fin">${d?dDay(d)+', '+dFmt(d):'—'}</div>
        <div class="exam-time-txt">${escHtml(e.time||'')}${e.notes?' &middot; '+escHtml(e.notes):''}</div>
        ${cd?`<span class="exam-countdown ${cd.cls}">${cd.label}</span>`:''}
      </td>
    </tr>`;
  }).join('');

  out.innerHTML=`
    <div class="exam-header-bar">
      <span class="exam-header-label">BS ${dept} &nbsp;·&nbsp; BATCH ${batch}</span>
      <span class="exam-header-badge fin">${escHtml(examScheduleLabel())}</span>
    </div>
    <div class="exam-table-wrap">
      <table class="exam-tbl">
        <thead><tr>
          <th class="fin" style="width:60%">COURSE</th>
          <th class="fin" style="width:40%">DATE &amp; TIME</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function initExamSchedulePanel(){
  const version=++_examPanelVersion;
  const prefs=readExamPrefs();
  const schoolSel=document.getElementById('ex-school');
  try{_examSchool=localStorage.getItem('fast_exam_school')||_examSchool;}catch(e){}
  if(schoolSel) schoolSel.value=_examSchool;
  const deptSel=document.getElementById('ex-dept'),batchSel=document.getElementById('ex-batch');
  const out=document.getElementById('exam-out');
  const flatOut=document.getElementById('exam-flat-out');
  if(flatOut) flatOut.innerHTML=renderUiState({ kind:'loading', title:'Loading schedule', message:'Checking whether a sessional schedule is available.' });
  if(out) out.innerHTML=renderUiState({ kind:'loading', title:'Loading exam schedule', message:'Fetching the latest exam data.' });
  loadExamScheduleData().then(()=>{
    if(version!==_examPanelVersion) return;
    refreshExamDepartments();
    if(prefs.dept&&deptSel) deptSel.value=prefs.dept;
    if(prefs.batch&&batchSel) batchSel.value=prefs.batch;
    refreshExamSourceBadge();
    renderFlatExamSchedule();
    renderExamSchedule();
  }).catch(()=>{
    if(version!==_examPanelVersion) return;
    if(flatOut) flatOut.innerHTML='';
    if(out) out.innerHTML=renderUiState({
      kind:'error',
      title:'Could not load exam schedule',
      message:'The schedule data source is unavailable right now.',
      note:'Try again once the data sync completes.'
    });
  });
}

/* ══════════════════════════════════════════
   SEATING PLAN
══════════════════════════════════════════ */
// Use MongoDB directly: the tracked db/seating/plan.json mirror is served as a
// static file ahead of any rewrite, so it shadowed newer plans.
const SEATING_PLAN_URL=`/api/db?doc=seating/plan&cachebust=${Date.now()}`;
let _seatingData=null;
let _seatingLoadPromise=null;

function initSeatingPlan(){
  // If a profile is saved, prefill the search with its NU ID and search automatically.
  const inp=document.getElementById('sp-query');
  const profile=(typeof getProfileCookie==='function')?getProfileCookie():null;
  if(inp&&profile&&profile.nuid&&!inp.value.trim()){
    inp.value=profile.nuid;
    searchSeatingPlan();
    return;
  }
  loadSeatingPlanData().then(()=>{
    const status=document.getElementById('sp-status');
    if(status&&!status.classList.contains('err')){
      const count=(_seatingData&&_seatingData.students)?_seatingData.students.length:0;
      status.textContent=count?`${count} STUDENT RECORDS LOADED`:'NO SEATING DATA YET — WAIT FOR GMAIL SYNC';
    }
  }).catch(()=>{});
}

function loadSeatingPlanData(){
  if(_seatingData) return Promise.resolve(_seatingData);
  if(_seatingLoadPromise) return _seatingLoadPromise;
  _seatingLoadPromise=fetch(SEATING_PLAN_URL,{cache:'no-store'})
    .then(r=>{
      if(!r.ok) throw new Error('Seating plan file not found');
      return r.json();
    })
    .then(data=>{
      _seatingData=data||{};
      if(!Array.isArray(_seatingData.students)) _seatingData.students=[];
      return _seatingData;
    })
    .catch(err=>{
      _seatingLoadPromise=null;
      throw err;
    });
  return _seatingLoadPromise;
}

function normalizeQuery(q){
  return String(q||'').trim().toLowerCase();
}

function normalizeNuid(n){
  return String(n||'').trim().toUpperCase().replace(/\s+/g,'');
}

// Strips everything but letters/digits so "22i1096", "22I-1096" and "22I1096"
// all compare equal, and a bare "1096" still matches as a substring.
function nuidKey(n){
  return normalizeNuid(n).replace(/[^A-Z0-9]/g,'');
}

function findSeatingMatches(query){
  const q=normalizeQuery(query);
  if(!q) return [];
  const students=(_seatingData&&_seatingData.students)||[];
  const qKey=nuidKey(query);

  return students.filter(s=>{
    const name=normalizeQuery(s.name);
    const key=nuidKey(s.nuid);
    if(key&&qKey&&(key===qKey||key.includes(qKey)||qKey.includes(key))) return true;
    if(name&&(name===q||name.includes(q)||q.includes(name))) return true;
    return false;
  });
}

function renderSeatingCard(student){
  return `<div class="sp-card">
    <div class="sp-identity">
      <div class="sp-name">${escHtml(student.name||'—')}</div>
      <div class="sp-nuid">NU ID: ${escHtml(student.nuid||'—')}</div>
    </div>
    <div class="sp-spotlight">
      <div class="sp-spotlight-item">
        <div class="sp-spotlight-label">PAPER</div>
        <div class="sp-spotlight-value">${escHtml(student.paper||'—')}</div>
      </div>
      <div class="sp-spotlight-item">
        <div class="sp-spotlight-label">TIME</div>
        <div class="sp-spotlight-value">${escHtml(student.time||'—')}</div>
      </div>
      <div class="sp-spotlight-item">
        <div class="sp-spotlight-label">CLASS</div>
        <div class="sp-spotlight-value">${escHtml(student.class||'—')}</div>
      </div>
    </div>
    <div class="sp-seat-block">
      <div class="sp-seat-label">SEAT NO</div>
      <div class="sp-seat-value">${escHtml(student.seat||'—')}</div>
    </div>
  </div>`;
}

function searchSeatingPlan(){
  const inp=document.getElementById('sp-query');
  const btn=document.getElementById('sp-search-btn');
  const status=document.getElementById('sp-status');
  const result=document.getElementById('sp-result');
  const query=inp?inp.value.trim():'';

  if(!query){
    status.textContent='ENTER YOUR NAME OR NUID TO SEARCH';
    status.className='sp-status err';
    result.innerHTML='';
    return;
  }

  btn.disabled=true;
  status.textContent='SEARCHING...';
  status.className='sp-status';
  result.innerHTML='';

  loadSeatingPlanData().then(()=>{
    const matches=findSeatingMatches(query);
    if(!matches.length){
      status.textContent='NO MATCH FOUND — CHECK SPELLING OR TRY YOUR NUID';
      status.className='sp-status err';
      result.innerHTML=renderUiState({
        kind:'empty',
        title:'No seating record found',
        message:`No seating record matched "${escHtml(query.toUpperCase())}".`,
        note:'Check spelling or try your NU ID.'
      });
      return;
    }
    status.textContent=matches.length>1?`${matches.length} MATCHES FOUND`:'SEAT FOUND';
    status.className='sp-status';
    result.innerHTML=matches.map(renderSeatingCard).join('');
  }).catch(()=>{
    status.textContent='COULD NOT LOAD SEATING DATA — FILE MAY NOT BE SYNCED YET';
    status.className='sp-status err';
      result.innerHTML=renderUiState({
        kind:'error',
        title:'Seating data unavailable',
        message:'The seating plan file could not be loaded right now.',
        note:'Try again after the sync completes.'
      });
  }).finally(()=>{
    btn.disabled=false;
  });
}

function escHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function renderUiState({ kind = 'empty', title = '', message = '', note = '' } = {}) {
  const mode = kind === 'loading' ? 'loading' : kind === 'error' ? 'error' : 'empty';
  const graphic = mode === 'loading'
    ? '<div class="ui-state-graphic" aria-hidden="true"><span class="ui-state-spinner"></span></div>'
    : mode === 'error'
      ? '<div class="ui-state-graphic" aria-hidden="true"><svg class="ui-state-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><path d="M12 17h.01"/><circle cx="12" cy="12" r="9"/></svg></div>'
      : '<div class="ui-state-graphic" aria-hidden="true"><svg class="ui-state-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/><path d="M12 8v8"/></svg></div>';
  return `<div class="ui-state-card ${mode}" role="status" aria-live="polite" aria-busy="${mode === 'loading' ? 'true' : 'false'}">
    ${graphic}
    <div class="ui-state-body">
      ${title ? `<div class="ui-state-title">${escHtml(title)}</div>` : ''}
      ${message ? `<div class="ui-state-copy">${escHtml(message)}</div>` : ''}
      ${note ? `<div class="ui-state-note">${escHtml(note)}</div>` : ''}
    </div>
  </div>`;
}
function setTextOrFallback(id, value, fallback = 'Not available') {
  const el = document.getElementById(id);
  if (el) el.textContent = value && String(value).trim() ? value : fallback;
}
function setFacultyLeadershipValues(values) {
  setTextOrFallback('fv-hos-name', values.hosName, 'Select a school');
  setTextOrFallback('fv-hos-email', values.hosEmail, 'Select a school');
  setTextOrFallback('fv-hos-room', values.hosRoom, 'Select a school');
  setTextOrFallback('fv-hod-name', values.hodName, 'Select a department');
  setTextOrFallback('fv-hod-email', values.hodEmail, 'Select a department');
  setTextOrFallback('fv-hod-room', values.hodRoom, 'Select a department');
}
function showCopied(btn){
  if(!btn) return;
  btn.classList.add('copied');
  setTimeout(()=>btn.classList.remove('copied'),1200);
}
function fallbackCopyEmail(email,btn){
  const ta=document.createElement('textarea');
  ta.value=email;
  ta.style.position='fixed';
  ta.style.left='-9999px';
  document.body.appendChild(ta);
  ta.select();
  try{document.execCommand('copy');showCopied(btn);}catch(e){console.warn('Copy failed',e);}
  document.body.removeChild(ta);
}
function copyEmail(text,btn){
  const email=String(text||'').trim();
  if(!email||email==='-') return;
  if(navigator.clipboard&&window.isSecureContext){
    navigator.clipboard.writeText(email).then(()=>showCopied(btn)).catch(()=>fallbackCopyEmail(email,btn));
  }else{
    fallbackCopyEmail(email,btn);
  }
}

function copyEmailById(id,btn){
  const el=document.getElementById(id);
  copyEmail(el?el.textContent:'',btn);
}



/* ══════════════════════════════════════════
   FACULTY VAULT
══════════════════════════════════════════ */
// Faculty directory, transcribed from "Faculty Offices-School of Computing
// Fall-2025" (the official PDF). This is the only source: edit it here.
let FACULTY_DATA = {
  "School of computing": {
    hosName: "Dr. Hasan Mujtaba",
    hosDesignation: "Professor & Head, FSC",
    hosEmail: "hasan.mujtaba@nu.edu.pk",
    hosRoom: "C-201 A",
    departments: {
      "Computer Science": {
        hodName: "Dr. Muhammad Arshad Islam",
        hodDesignation: "Professor & HoD",
        hodEmail: "arshad.islam@nu.edu.pk",
        hodRoom: "D-101 D",
        teachers: [
          { name: "Dr. Muhammad Arshad Islam", designation: "Professor & HoD", email: "arshad.islam@nu.edu.pk", room: "D-101 D" },
          { name: "Dr. Aftab Maroof", designation: "Professor & Rector NUCES", email: "aftab.maroof@nu.edu.pk", room: "A-114 A" },
          { name: "Dr. Zia Ul Qayyum", designation: "Professor", email: "zia.qayyum@nu.edu.pk", room: "" },
          { name: "Dr. Kashif Munir", designation: "Professor", email: "kashif.munir@nu.edu.pk", room: "D-109 E" },
          { name: "Dr. Ahmad Raza Shahid", designation: "Professor", email: "ahmadraza.shahid@nu.edu.pk", room: "D-113 F" },
          { name: "Dr. Hammad Majeed", designation: "Professor & Director, QEC", email: "hammad.majeed@nu.edu.pk", room: "D-113 D" },
          { name: "Dr. Akhtar Jamil", designation: "Associate Professor & Coordinator GSC", email: "akhtar.jamil@nu.edu.pk", room: "D-113 C" },
          { name: "Dr. Ejaz Ahmed", designation: "Associate Professor", email: "ejaz.ahmed@nu.edu.pk", room: "C-202 E" },
          { name: "Dr. Labiba Fahad", designation: "Associate Professor", email: "labiba.fahad@nu.edu.pk", room: "D-113 A" },
          { name: "Dr. Amna Basharat", designation: "Associate Professor", email: "amna.basharat@nu.edu.pk", room: "D-205 D" },
          { name: "Dr. Afia Zafar", designation: "Assistant Professor", email: "afia.zafar@isb.nu.edu.pk", room: "D-109 A" },
          { name: "Dr. Ali Zeeshan Ijaz", designation: "Assistant Professor", email: "ali.zeeshan@isb.nu.edu.pk", room: "D-110 D" },
          { name: "Dr. Basharat Hussain", designation: "Assistant Professor", email: "basharat.hussain@isb.nu.edu.pk", room: "D-113 E" },
          { name: "Dr. Faisal Cheema", designation: "Assistant Professor", email: "faisal.cheema@nu.edu.pk", room: "C-202 C" },
          { name: "Dr. Hina Ayaz", designation: "Assistant Professor", email: "hina.ayaz@isb.nu.edu.pk", room: "D-111 E" },
          { name: "Dr. Mehreen Alam", designation: "Assistant Professor", email: "mehreen.alam@nu.edu.pk", room: "D-110 E" },
          { name: "Dr. Muhammad Rizwan", designation: "Assistant Professor", email: "muhammad.rizwan@isb.nu.edu.pk", room: "D-109 H" },
          { name: "Dr. Tajwar Mehmood", designation: "Assistant Professor", email: "tajwar.mehmood@nu.edu.pk", room: "D-112 D" },
          { name: "Dr. Syeda Javaria Imtiaz", designation: "Assistant Professor", email: "javaria.imtiaz@nu.edu.pk", room: "D-109 D" },
          { name: "Dr. Suleman Khan", designation: "Assistant Professor", email: "suleman.khan@isb.nu.edu.pk", room: "D-110 B" },
          { name: "Dr. Nabila Ahmad", designation: "Assistant Professor", email: "nabila.ahmad@isb.nu.edu.pk", room: "D-110 H" },
          { name: "Ms. Amna Irum", designation: "Assistant Professor", email: "amna.irum@nu.edu.pk", room: "D-111 B" },
          { name: "Ms. Noor ul Ain", designation: "Assistant Professor", email: "noorul.ain@nu.edu.pk", room: "C-205 G" },
          { name: "Mr. Aqib Rehman", designation: "Lecturer", email: "aqib.rehman@isb.nu.edu.pk", room: "C-205 A" },
          { name: "Mr. Fahad Shafique", designation: "Lecturer", email: "fahad.shafique@isb.nu.edu.pk", room: "C-205 F" },
          { name: "Mr. Furqan Nasir", designation: "Lecturer", email: "furqan.nasir@isb.nu.edu.pk", room: "D-111 H" },
          { name: "Mr. M. Aadil Ur Rehman", designation: "Lecturer", email: "aadil.rehman@isb.nu.edu.pk", room: "D-109 B" },
          { name: "Mr. Majid Hussain", designation: "Lecturer", email: "majid.hussain@nu.edu.pk", room: "D-110 C" },
          { name: "Mr. Muhammad Aamir Gulzar", designation: "Lecturer", email: "aamir.gulzar@nu.edu.pk", room: "C-203 G" },
          { name: "Mr. Muhammad Almas Khan", designation: "Lecturer", email: "muhammad.almas@nu.edu.pk", room: "D-109 G" },
          { name: "Mr. Muhammad Farrukh Bashir", designation: "Lecturer", email: "farrukh.bashir@isb.nu.edu.pk", room: "D-111 G" },
          { name: "Mr. Muhammad Owais Idrees", designation: "Lecturer", email: "Owais.idrees@nu.edu.pk", room: "C-205 B" },
          { name: "Mr. Shams Farooq", designation: "Lecturer", email: "shams.farooq@nu.edu.pk", room: "C-204 D" },
          { name: "Mr. Shehreyar Rashid", designation: "Lecturer", email: "shehreyar.rashid@nu.edu.pk", room: "C-205 D" },
          { name: "Mr. Syed Muhammad Saad Salman", designation: "Lecturer", email: "saad.salman@nu.edu.pk", room: "D-112 G" },
          { name: "Ms. Hira Mastoor", designation: "Lecturer", email: "hira.mastoor@nu.edu.pk", room: "D-109 F" },
          { name: "Ms. Marium Hida", designation: "Lecturer", email: "marium.hida@nu.edu.pk", room: "D-112 C" },
          { name: "Ms. Maryam Shahbaz", designation: "Lecturer", email: "maryam.shahbaz@nu.edu.pk", room: "D-110 F" },
          { name: "Ms. Munazza Nida", designation: "Lecturer", email: "munazza.nida@isb.nu.edu.pk", room: "D-112 H" },
          { name: "Ms. Nirmal Tariq", designation: "Lecturer", email: "nirmal.tariq@nu.edu.pk", room: "D-112 F" },
          { name: "Ms. Nimra Shahid", designation: "Lecturer", email: "nimra.shahid@nu.edu.pk", room: "C-202 F" },
          { name: "Ms. Rabail Zahid", designation: "Lecturer", email: "rabail.zahid@isb.nu.edu.pk", room: "D-112 B" },
          { name: "Ms. Bushra Mehmood", designation: "Lecturer", email: "bushra.mehmood@isb.nu.edu.pk", room: "D-111 F" },
          { name: "Ms. Bushra Kanwal", designation: "Lecturer", email: "bushra.kanwal@isb.nu.edu.pk", room: "D-109 C" },
          { name: "Ms. Bushra Fatima Tariq", designation: "Lecturer", email: "bushra.fatima@nu.edu.pk", room: "D-110 G" },
          { name: "Ms. Sana Razzaq", designation: "Lecturer", email: "sana.razzaq@nu.edu.pk", room: "C-502 D" },
          { name: "Mr. Abdullah Bin Zahid", designation: "Instructor", email: "abdullahbin.zahid@isb.nu.edu.pk", room: "C-203 A" },
          { name: "Mr. Ali Umer", designation: "Instructor", email: "ali.umer@isb.nu.edu.pk", room: "D-620 B" },
          { name: "Mr. Imran Khan", designation: "Instructor", email: "imran.khan@isb.nu.edu.pk", room: "C-203 A" },
          { name: "Mr. Muhammad Ismail", designation: "Instructor", email: "muhammad.ismail@isb.nu.edu.pk", room: "C-204 F" },
          { name: "Mr. Muhammad Talha Sharif", designation: "Instructor", email: "talha.sharif@isb.nu.edu.pk", room: "C-204 F" },
          { name: "Mr. Muhammad Umair Khalid", designation: "Instructor", email: "umair.khalid@isb.nu.edu.pk", room: "D-620 B" },
          { name: "Mr. Usama Bin Imran", designation: "Instructor", email: "usama.imran@isb.nu.edu.pk", room: "D-513 F" },
          { name: "Ms. Asma Tufail", designation: "Instructor", email: "asma.tufail@isb.nu.edu.pk", room: "D-620 B" },
          { name: "Ms. Hajira Uzair", designation: "Instructor", email: "hajira.uzair@isb.nu.edu.pk", room: "D-513 G" },
          { name: "Ms. Laiba Noor", designation: "Instructor", email: "laiba.noor@isb.nu.edu.pk", room: "D-110 A" },
          { name: "Ms. Syeda Mahnoor Javed", designation: "Instructor", email: "mahnoor.javed@isb.nu.edu.pk", room: "C-204 A" },
          { name: "Ms. Zill-E-Huma", designation: "Instructor", email: "zille.huma@isb.nu.edu.pk", room: "D-112 A" },
          { name: "Mr. Muhammad Faheem Muhammadi", designation: "Instructor", email: "muhammad.faheem@isb.nu.edu.pk", room: "C-204 G" },
          { name: "Ms. Seerat Afreen Satti", designation: "Instructor", email: "seerat.afreen@isb.nu.edu.pk", room: "D-202 H" },
          { name: "Ms. Maryam Khalid", designation: "Instructor", email: "maryam.khalid@isb.nu.edu.pk", room: "D-110 A" },
          { name: "Ms. Mavra Mehak Gill", designation: "Instructor", email: "mavra.mehak@isb.nu.edu.pk", room: "D-102" },
          { name: "Ms. Haqeeq Ruman", designation: "Instructor", email: "haqeeq.ruman@isb.nu.edu.pk", room: "D-102" },
          { name: "Ms. Gul E Zahra", designation: "Instructor", email: "gul.zahra@isb.nu.edu.pk", room: "D-102" }
        ]
      },
      "Artificial Intelligence & Data Science": {
        hodName: "Dr. Ahmad Din",
        hodDesignation: "Professor & HoD",
        hodEmail: "ahmad.din@nu.edu.pk",
        hodRoom: "D-201 C",
        teachers: [
          { name: "Dr. Ahmad Din", designation: "Professor & HoD", email: "ahmad.din@nu.edu.pk", room: "D-201 C" },
          { name: "Dr. Mirza Omer Beg", designation: "Professor (Adjunct)", email: "omer.beg@nu.edu.pk", room: "C-205 C" },
          { name: "Dr. Muhammad Asif Naeem", designation: "Professor & Director ORIC", email: "asif.naeem@nu.edu.pk", room: "D-214 C" },
          { name: "Dr. Waseem Shahzad", designation: "Professor & Director", email: "waseem.shahzad@nu.edu.pk", room: "Director office" },
          { name: "Dr. Muhammad Ishtiaq", designation: "Associate Professor", email: "m.ishtiaq@nu.edu.pk", room: "D-214 D" },
          { name: "Dr. Mateen Yaqoob", designation: "Associate Professor", email: "mateen.yaqoob@isb.nu.edu.pk", room: "D-212 D" },
          { name: "Dr. Noshina Tariq", designation: "Associate Professor", email: "noshina.tariq@isb.nu.edu.pk", room: "D-202 D" },
          { name: "Dr. Muhammad Nouman Noor", designation: "Assistant Professor", email: "nouman.noor@isb.nu.edu.pk", room: "D-202 E" },
          { name: "Dr. Qurat Ul Ain", designation: "Assistant Professor", email: "quratul.ain@isb.nu.edu.pk", room: "D-212 E" },
          { name: "Dr. Adil Majeed", designation: "Assistant Professor", email: "adil.majeed@nu.edu.pk", room: "D-204 E" },
          { name: "Dr. Usama Imtiaz", designation: "Assistant Professor", email: "Usama.Imtiaz@isb.nu.edu.pk", room: "D-112 E" },
          { name: "Mr. Ahmad Raza", designation: "Lecturer", email: "ahmad.raza@isb.nu.edu.pk", room: "D-202 C" },
          { name: "Ms. Ayesha Kamran ul Haq", designation: "Lecturer", email: "ayesha.kamran@nu.edu.pk", room: "D-212 H" },
          { name: "Mr. Mohsin Khan", designation: "Lecturer", email: "mohsin.khan@isb.nu.edu.pk", room: "C-202 G" },
          { name: "Mr. Muhammad Atif Saeed", designation: "Lecturer", email: "atif.saeed@isb.nu.edu.pk", room: "D-111 A" },
          { name: "Mr. Muhammad Sohail Abbas", designation: "Lecturer", email: "sohail.abbas@isb.nu.edu.pk", room: "D-204 G" },
          { name: "Mr. Shahbaz Hassan", designation: "Lecturer", email: "shahbaz.hassan@isb.nu.edu.pk", room: "D-212 C" },
          { name: "Mr. Shoaib Saleem Khattak", designation: "Lecturer", email: "shoaib.saleem@nu.edu.pk", room: "D-204 H" },
          { name: "Mr. Ubaid Ur Rehman", designation: "Lecturer", email: "ubaid.rehman@isb.nu.edu.pk", room: "D-204 A" },
          { name: "Ms. Azka Atiq", designation: "Lecturer", email: "azka.atiq@isb.nu.edu.pk", room: "C-202 A" },
          { name: "Ms. Kainat Iqbal", designation: "Lecturer", email: "kainat.Iqbal@isb.nu.edu.pk", room: "D-212 F" },
          { name: "Ms. Kanza Hamid", designation: "Lecturer", email: "kanza.hamid@isb.nu.edu.pk", room: "D-204 F" },
          { name: "Ms. Laraib Afzaal", designation: "Lecturer", email: "laraib.afzaal@nu.edu.pk", room: "D-202 B" },
          { name: "Ms. Mahnoor Tariq", designation: "Lecturer", email: "mahnoor.tariq@isb.nu.edu.pk", room: "D-212 B" },
          { name: "Ms. Mariam Bint Imran", designation: "Lecturer", email: "mariam.imran@isb.nu.edu.pk", room: "D-202 A" },
          { name: "Ms. Maryam Sana", designation: "Lecturer", email: "maryam.sana@isb.nu.edu.pk", room: "C-203 F" },
          { name: "Ms. Saira Qamar", designation: "Lecturer", email: "saira.qamar@nu.edu.pk", room: "D-212 G" },
          { name: "Ms. Umarah Qaseem", designation: "Lecturer", email: "umarah.qaseem@isb.nu.edu.pk", room: "D-202 F" },
          { name: "Ms. Zonera Anjum", designation: "Lecturer", email: "zonera.anjum@isb.nu.edu.pk", room: "D-204 B" },
          { name: "Ms. Mehreen Javaid", designation: "Lecturer", email: "mehreen.javaid@nu.edu.pk", room: "D-205 H" },
          { name: "Mr. Abdul Wahab Khan", designation: "Instructor", email: "abdul.wahab@isb.nu.edu.pk", room: "C-504 E" },
          { name: "Mr. Ali Hamza", designation: "Instructor", email: "ali.hamza@isb.nu.edu.pk", room: "C-504 E" },
          { name: "Ms. Mubrra Asma", designation: "Instructor", email: "mubrra.asma@isb.nu.edu.pk", room: "C-513 C" },
          { name: "Ms. Nabeelah Maryam", designation: "Instructor", email: "nabeelah.maryam@isb.nu.edu.pk", room: "C-108 A" },
          { name: "Ms. Nayyera Wasim", designation: "Instructor", email: "nayyera.wasim@isb.nu.edu.pk", room: "C-108 A" },
          { name: "Ms. Palwasha Zahid", designation: "Instructor", email: "palwasha.zahid@isb.nu.edu.pk", room: "C-513 B" },
          { name: "Ms. Sidra Fayyaz", designation: "Instructor", email: "sidra.fayyaz@isb.nu.edu.pk", room: "C-513 A" },
          { name: "Ms. Umaima Aman", designation: "Instructor", email: "umaima.aman@isb.nu.edu.pk", room: "D-202 H" }
        ]
      },
      "Software Engineering": {
        hodName: "Dr. Atif Aftab Ahmed Jilani",
        hodDesignation: "Associate Professor & HoD",
        hodEmail: "atif.jilani@nu.edu.pk",
        hodRoom: "C-502 C",
        teachers: [
          { name: "Dr. Atif Aftab Ahmed Jilani", designation: "Associate Professor & HoD", email: "atif.jilani@nu.edu.pk", room: "C-502 C" },
          { name: "Dr. Usman Habib", designation: "Professor", email: "usman.habib@nu.edu.pk", room: "C-501 C" },
          { name: "Dr. Naveed Ahmad", designation: "Professor (Adjunct)", email: "naveed.ahmad@nu.edu.pk", room: "C-204 C" },
          { name: "Dr. Asif Muhammad", designation: "Associate Professor", email: "asif.muhammad@isb.nu.edu.pk", room: "C-503 E" },
          { name: "Dr. Muhammad Bilal", designation: "Associate Professor", email: "muhammad.bilal@isb.nu.edu.pk", room: "C-502 E" },
          { name: "Dr. Behjat Zuhaira", designation: "Assistant Professor", email: "behjat.zuhaira@nu.edu.pk", room: "C-203 C" },
          { name: "Dr. Isma Ul Hassan", designation: "Assistant Professor", email: "isma.hassan@nu.edu.pk", room: "D-111 D" },
          { name: "Dr. Shahela Saif", designation: "Assistant Professor", email: "shahela.saif@nu.edu.pk", room: "C-505 C" },
          { name: "Dr. Uzma Mahar", designation: "Assistant Professor", email: "uzma.mahar@nu.edu.pk", room: "C-503 A" },
          { name: "Dr. Nigar Azhar Butt", designation: "Assistant Professor", email: "nigar.azhar@isb.nu.edu.pk", room: "C-503 C" },
          { name: "Mr. Bilal Khalid Dar", designation: "Lecturer", email: "bilal.khalid@nu.edu.pk", room: "C-502 B" },
          { name: "Mr. Irfan Ullah", designation: "Lecturer", email: "irfan.ullah@nu.edu.pk", room: "C-504 F" },
          { name: "Mr. Junaid Ali khan", designation: "Lecturer", email: "junaid.ali@isb.nu.edu.pk", room: "C-505 B" },
          { name: "Mr. Pir Sami Ullah Shah", designation: "Lecturer", email: "samiullah.shah@nu.edu.pk", room: "C-503 B" },
          { name: "Mr. Zaheer Ul Hussain Sani", designation: "Lecturer", email: "zaheer.sani@nu.edu.pk", room: "C-505 E" },
          { name: "Ms. Anum kaleem", designation: "Lecturer", email: "anum.kaleem@isb.nu.edu.pk", room: "C-504 B" },
          { name: "Ms. Fatima Gillani", designation: "Lecturer", email: "fatima.gillani@isb.nu.edu.pk", room: "C-505 A" },
          { name: "Ms. Laiba Imran", designation: "Lecturer", email: "laiba.imran@nu.edu.pk", room: "C-505 G" },
          { name: "Ms. Momina Behzad", designation: "Lecturer", email: "momina.behzad@isb.nu.edu.pk", room: "C-504 A" },
          { name: "Ms. Zoya Sumbul Zaheer", designation: "Lecturer", email: "zoya.sumbul@nu.edu.pk", room: "C-502 F" },
          { name: "Ms. Samia Aziz", designation: "Lecturer", email: "samia.aziz@nu.edu.pk", room: "C-504 G" },
          { name: "Ms. Mahnoor Ayaz", designation: "Lecturer", email: "mahnoor.ayaz@isb.nu.edu.pk", room: "C-503 F" },
          { name: "Ms. Daniya Jadoon", designation: "Lecturer", email: "daniya.jadoon@isb.nu.edu.pk", room: "C-505 F" },
          { name: "Mr. Muhammad Muneeb Baig", designation: "Instructor", email: "muneeb.baig@isb.nu.edu.pk", room: "C-502 A" },
          { name: "Mr. Syed Daniyal Hussain Shah", designation: "Instructor", email: "daniyal.hussain@isb.nu.edu.pk", room: "C-502 A" },
          { name: "Ms. Arige Anjum", designation: "Instructor", email: "arige.anjum@isb.nu.edu.pk", room: "C-503 A" },
          { name: "Ms. Hifza Umer", designation: "Instructor", email: "Hifza.Umer@isb.nu.edu.pk", room: "C-503 A" },
          { name: "Ms. Noor ul Ain", designation: "Instructor", email: "Noor.ulAin@isb.nu.edu.pk", room: "C-502 G" },
          { name: "Ms. Zoya Mahboob", designation: "Instructor", email: "Zoya.Mahboob@isb.nu.edu.pk", room: "C-502 G" },
          { name: "Mr. Jawad Wakeel", designation: "Instructor", email: "jawad.wakeel@isb.nu.edu.pk", room: "C-503 F" }
        ]
      },
      "Cyber Security": {
        hodName: "Dr. Qaisar Shafi",
        hodDesignation: "Assistant Professor & HoD",
        hodEmail: "qaisar.shafi@nu.edu.pk",
        hodRoom: "D-208 A",
        teachers: [
          { name: "Dr. Qaisar Shafi", designation: "Assistant Professor & HoD", email: "qaisar.shafi@nu.edu.pk", room: "D-208 A" },
          { name: "Dr. Muhammad Asim", designation: "Professor", email: "muhammad.asim@nu.edu.pk", room: "C-204 E" },
          { name: "Dr. Subhan Ullah", designation: "Associate Professor", email: "subhan.ullah@nu.edu.pk", room: "C-203 E" },
          { name: "Dr. Zafar Iqbal", designation: "Associate Professor", email: "zafar.iqbal@isb.nu.edu.pk", room: "C-205 E" },
          { name: "Dr. Sana Aurangzeb", designation: "Assistant Professor", email: "sana.aurangzeb@nu.edu.pk", room: "D-205 E" },
          { name: "Dr. Jawad Hassan Nisar", designation: "Assistant Professor", email: "jawad.hassan@nu.edu.pk", room: "D-204 D" },
          { name: "Dr. Hina Binte Haq", designation: "Assistant Professor", email: "hina.haq@nu.edu.pk", room: "D-205 F" },
          { name: "Ms. Aneeqa Khalil", designation: "Lecturer", email: "aneeqa.khalil@isb.nu.edu.pk", room: "C-202 B" },
          { name: "Mr. Arslan Aslam", designation: "Lecturer", email: "arslan.aslam@nu.edu.pk", room: "D-205 B" },
          { name: "Mr. Mehmood ul Hassan", designation: "Lecturer", email: "mehmood.hassan@nu.edu.pk", room: "D-204 C" },
          { name: "Ms. Naveen Khan", designation: "Lecturer", email: "naveen.khan@isb.nu.edu.pk", room: "C-202 D" },
          { name: "Ms. Sadia Saad", designation: "Lecturer", email: "sadia.saad@nu.edu.pk", room: "D-205 G" },
          { name: "Mr. Ahsan Shakeel Malik", designation: "Instructor", email: "ahsan.shakeel@isb.nu.edu.pk", room: "C-204 B" },
          { name: "Mr. Nawfal Waqar", designation: "Instructor", email: "nawfal.waqar@isb.nu.edu.pk", room: "C-204 G" },
          { name: "Ms. Syeda Rubab Zainab", designation: "Instructor", email: "rubab.zainab@isb.nu.edu.pk", room: "D-112 A" },
          { name: "Ms. Areej Fatima", designation: "Instructor", email: "areej.fatima@isb.nu.edu.pk", room: "D-205 A" },
          { name: "Mr. Khubab Ahmed", designation: "Instructor", email: "khubab.ahmed@isb.nu.edu.pk", room: "C-204 B" }
        ]
      }
    }
  },
  "Sciences and Humanities": {
    hosName: "Dr. Tayyeb",
    hosDesignation: "Professor & Head, S&H",
    hosEmail: "tayyeb.nadeem@nu.edu.pk",
    hosRoom: "B-202",
    departments: {
      "Science And Humanities": {
        hodName: "Dr. Tayyeb",
        hodDesignation: "Professor & Head, S&H",
        hodEmail: "tayyeb.nadeem@nu.edu.pk",
        hodRoom: "B-202",
        teachers: [
          { name: "Dr. Irfan Shah", designation: "Professor", email: "irfan.shah@nu.edu.pk", room: "B-205" },
          { name: "Dr. Usman Ashraf", designation: "Professor", email: "usman.ashraf@nu.edu.pk", room: "B-206" },
          { name: "Dr. Muhammad Ali", designation: "Associate Professor", email: "m.ali@nu.edu.pk", room: "B-208" },
          { name: "Dr. Hamda Khan", designation: "Associate Professor", email: "hamda.khan@nu.edu.pk", room: "B-201" },
          { name: "Dr. Sehrish Hassan", designation: "Assistant Professor", email: "sehrish.hassan@nu.edu.pk", room: "B-212" },
          { name: "Dr. Khadija Farooq", designation: "Assistant Professor", email: "khadija.farooq@nu.edu.pk", room: "B-215A" },
          { name: "Dr. Sumaira Azhar", designation: "Assistant Professor", email: "sumaira.azhar@nu.edu.pk", room: "" },
          { name: "Dr. Farah Jabeen", designation: "Assistant Professor", email: "farah.awan@nu.edu.pk", room: "" },
          { name: "Dr. Khalil Ullah", designation: "Assistant Professor", email: "khalil.awan@nu.edu.pk", room: "B-207" },
          { name: "Mr. Hazber Samson", designation: "Lecturer", email: "hazber.samson@isb.nu.edu.pk", room: "D-620G" },
          { name: "Dr. Sara Aziz", designation: "Assistant Professor", email: "sara.aziz@nu.edu.pk", room: "B-232A" },
          { name: "Mr. Irfan Ullah", designation: "Lecturer", email: "irfanullah@nu.edu.pk", room: "B-226" },
          { name: "Mr. Waqar", designation: "Lecturer", email: "waqar.ahmad@isb.nu.edu.pk", room: "B-032" },
          { name: "Mr. Shahzad Mehmood", designation: "Assistant Professor", email: "shahzad.mahmood@nu.edu.pk", room: "B-204" },
          { name: "Ms. Sumera Abbas", designation: "Lecturer", email: "sumera.abbas@nu.edu.pk", room: "B-09" },
          { name: "Ms. Sadia Nouman", designation: "Lecturer", email: "sadia.nauman@nu.edu.pk", room: "D-620E" },
          { name: "Ms. Sana Ilyas", designation: "Lecturer", email: "sanaa.ilyas@nu.edu.pk", room: "D-620C" },
          { name: "Ms. Momal", designation: "Lecturer", email: "momal.saleem@nu.edu.pk", room: "D-513D" },
          { name: "Ms. Hajra Khalid", designation: "Lecturer", email: "hajra.khalid@nu.edu.pk", room: "D-513C" },
          { name: "Ms. Lubna", designation: "Lecturer", email: "lubna@nu.edu.pk", room: "ON LEAVE" },
          { name: "Ms. Ghalia Gohar", designation: "Lecturer", email: "ghalia.gohar@nu.edu.pk", room: "D-513B" },
          { name: "Ms. Summayah Malik", designation: "Lecturer", email: "sumayyah.malik@nu.edu.pk", room: "ON LEAVE" },
          { name: "Ms. Amna Hafeez", designation: "Lecturer", email: "amna.hafeez@nu.edu.pk", room: "B-225" },
          { name: "Mr. Hasham Ahmed", designation: "Lecturer", email: "hasham.ahmad@nu.edu.pk", room: "B-226" },
          { name: "Ms. Eeman", designation: "Lecturer", email: "eeman.mirza@nu.edu.pk", room: "ON LEAVE" },
          { name: "Ms. Zirva", designation: "Lecturer", email: "zirva.shabbir@isb.nu.edu.pk", room: "D-513G" },
          { name: "Ms. Mahnoor", designation: "Instructor", email: "mahnoor.ali@isb.nu.edu.pk", room: "D-513E" },
          { name: "Ms. Sayeda Hassan", designation: "Instructor", email: "sayeda.hassan@isb.nu.edu.pk", room: "D-513E" },
          { name: "Mr. Abdul Basit", designation: "Instructor", email: "abdul.basit@isb.nu.edu.pk", room: "D-620G" },
          { name: "Mr. M.Umer", designation: "Instructor", email: "muhammad.umer@isb.nu.edu.pk", room: "B-032" },
          { name: "Ms. Iqra Fatima", designation: "Instructor", email: "iqra.fatima@isb.nu.edu.pk", room: "D-513G" },
          { name: "Ms. Mishal Shahid", designation: "Instructor", email: "mishal.shahid.v@isb.nu.edu.pk", room: "D-513F" },
          { name: "Ms. Maheen Ali", designation: "Instructor", email: "maheen.ali.v@isb.nu.edu.pk", room: "D-513F" },
          { name: "Ms. Maimoona Rasool", designation: "Assistant Professor", email: "maimoona.rasool@nu.edu.pk", room: "B-117" },
          { name: "Ms. Rabia Islam", designation: "Lecturer", email: "rabia.islam@isb.nu.edu.pk", room: "D-620H" },
          { name: "Mr. M. Ajmal", designation: "Lecturer", email: "muhammad.ajmal@nu.edu.pk", room: "B-225" },
          { name: "Ms. Tehmina Ijaz", designation: "Lecturer", email: "tehmina.ejaz@isb.nu.edu.pk", room: "C-110C" },
          { name: "Ms. Aseefa Zareen", designation: "Lecturer", email: "asefa.zareen@isb.nu.edu.pk", room: "B-225" },
          { name: "Mr. Shahzad Qaiser", designation: "Lecturer", email: "shahzad.qaiser@isb.nu.edu.pk", room: "B-32" },
          { name: "Dr. Tayyeb", designation: "Professor", email: "tayyeb.nadeem@nu.edu.pk", room: "B-202" },
          { name: "Dr. M. Ibrahim", designation: "Assistant Office", email: "m.ibraheem@nu.edu.pk", room: "D-620F" },
          { name: "Mr. Faisal", designation: "Lecturer", email: "faisal.rehman@isb.nu.edu.pk", room: "B-225A" },
          { name: "Mr. Hammad", designation: "Lecturer", email: "hafiz.hammad@isb.nu.edu.pk", room: "B-225A" },
          { name: "Mr. Saqib", designation: "Lecturer", email: "muhammad.saqib@isb.nu.edu.pk", room: "B-225A" },
          { name: "Dr. Mehwish Hassan", designation: "Assistant Professor", email: "mehwish.hassan@nu.edu.pk", room: "B-209" },
          { name: "Ms. Aisha Ijaz", designation: "Assistant Professor", email: "aisha.ijaz@nu.edu.pk", room: "B-203" },
          { name: "Ms. Maria Mazhar", designation: "Lecturer", email: "maria.mazhar@isb.nu.edu.pk", room: "D-513A" },
          { name: "Ms. Tayyaba Waseem", designation: "Lecturer", email: "tayyaba.waseem@isb.nu.edu.pk", room: "B-225" },
          { name: "Ms. Sara Wali", designation: "Lecturer", email: "sara.wali@isb.nu.edu.pk", room: "B-225" },
          { name: "Ms. Mishal Shahid", designation: "Instructor", email: "mishal.shahid@isb.nu.edu.pk", room: "" },
          { name: "Ms. Maheen Ali", designation: "Instructor", email: "maheen.ali@isb.nu.edu.pk", room: "" }
        ]
      }
    }
  }
};

function onFvSchoolChange() {
  const school = document.getElementById('fv-school').value;
  const deptSelect = document.getElementById('fv-dept');
  deptSelect.innerHTML = '';
  deptSelect.disabled = !school;

  if (school && FACULTY_DATA[school]) {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select Department';
    deptSelect.appendChild(placeholder);

    const depts = Object.keys(FACULTY_DATA[school].departments);
    depts.forEach(dept => {
      const opt = document.createElement('option');
      opt.value = dept;
      opt.textContent = dept;
      deptSelect.appendChild(opt);
    });
    deptSelect.value = '';
    setFacultyLeadershipValues({
      hosName: FACULTY_DATA[school].hosName,
      hosEmail: FACULTY_DATA[school].hosEmail,
      hosRoom: FACULTY_DATA[school].hosRoom,
      hodName: 'Select a department',
      hodEmail: 'Select a department',
      hodRoom: 'Select a department'
    });
  } else {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select School First';
    deptSelect.appendChild(placeholder);
    setFacultyLeadershipValues({
      hosName: 'Select a school',
      hosEmail: 'Select a school',
      hosRoom: 'Select a school',
      hodName: 'Select a school',
      hodEmail: 'Select a school',
      hodRoom: 'Select a school'
    });
  }
  renderFacultyVault();
}

function onFvDeptChange() {
  const school = document.getElementById('fv-school').value;
  const dept = document.getElementById('fv-dept').value;
  if (!school) {
    setFacultyLeadershipValues({
      hosName: 'Select a school',
      hosEmail: 'Select a school',
      hosRoom: 'Select a school',
      hodName: 'Select a school',
      hodEmail: 'Select a school',
      hodRoom: 'Select a school'
    });
    renderFacultyVault();
    return;
  }
  if (!dept) {
    const schoolData = FACULTY_DATA[school];
    setFacultyLeadershipValues({
      hosName: schoolData?.hosName,
      hosEmail: schoolData?.hosEmail,
      hosRoom: schoolData?.hosRoom,
      hodName: 'Select a department',
      hodEmail: 'Select a department',
      hodRoom: 'Select a department'
    });
    renderFacultyVault();
    return;
  }
  
  const schoolData = FACULTY_DATA[school];
  if (schoolData) {
    setFacultyLeadershipValues({
      hosName: schoolData.hosName,
      hosEmail: schoolData.hosEmail,
      hosRoom: schoolData.hosRoom,
      hodName: 'Not available',
      hodEmail: 'Not available',
      hodRoom: 'Not available'
    });
    
    const deptData = schoolData.departments[dept];
    if (deptData) {
      setFacultyLeadershipValues({
        hosName: schoolData.hosName,
        hosEmail: schoolData.hosEmail,
        hosRoom: schoolData.hosRoom,
        hodName: deptData.hodName,
        hodEmail: deptData.hodEmail,
        hodRoom: deptData.hodRoom
      });
    }
  } else {
    setFacultyLeadershipValues({
      hosName: 'Select a school',
      hosEmail: 'Select a school',
      hosRoom: 'Select a school',
      hodName: 'Select a school',
      hodEmail: 'Select a school',
      hodRoom: 'Select a school'
    });
  }
  
  renderFacultyVault();
}

function onSearchInput() {
  renderFacultyVault();
}

function renderFacultyVault() {
  const school = document.getElementById('fv-school').value;
  const dept = document.getElementById('fv-dept').value;
  const search = (document.getElementById('fv-search').value || '').trim().toLowerCase();
  
  const grid = document.getElementById('fv-teacher-grid');
  const countEl = document.getElementById('fv-results-count');
  
  if (!grid) return;
  
  const schoolData = FACULTY_DATA[school];
  if (!schoolData) {
    grid.innerHTML = renderUiState({
      kind:'empty',
      title:'Choose a school',
      message:'Pick a school to browse faculty members, leadership contacts, room numbers, and email addresses.',
      note:'Use the school selector above to start.'
    });
    countEl.textContent = 'Select a school';
    return;
  }
  
  const deptData = schoolData.departments[dept];
  if (!deptData) {
    grid.innerHTML = renderUiState({
      kind:'empty',
      title:'Choose a department',
      message:'Pick a department to view its faculty directory.',
      note:'You can search once the department is selected.'
    });
    countEl.textContent = 'Select a department';
    return;
  }
  
  let teachers = deptData.teachers;
  if (search) {
    teachers = teachers.filter(t => t.name.toLowerCase().includes(search));
  }
  
  countEl.textContent = `${teachers.length} MEMBER${teachers.length !== 1 ? 'S' : ''}`;
  
  if (teachers.length === 0) {
    grid.innerHTML = renderUiState({
      kind:'empty',
      title:'No teachers matched',
      message:`No faculty members match "${escHtml(search.toUpperCase())}".`,
      note:'Try another name or clear the search box.'
    });
    return;
  }
  
  grid.innerHTML = teachers.map(t => {
    const designation=t.designation||'Designation not available';
    return `<div class="fv-teacher-card">
      <div class="fv-teacher-name">${escHtml(t.name)}</div>
      <div class="fv-email-line"><div class="fv-teacher-email">${escHtml(t.email)}</div><button type="button" class="fv-copy-btn" data-email="${escHtml(t.email)}" aria-label="Copy email" title="Copy email" onclick="copyEmail(this.dataset.email,this)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H6C4.9 1 4 1.9 4 3v12h2V3h10V1zm3 4H10C8.9 5 8 5.9 8 7v14c0 1.1.9 2 2 2h9c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16h-9V7h9v14z"/></svg></button></div>
      <div class="fv-teacher-room">Room: ${escHtml(t.room || 'N/A')}</div>
      <div class="fv-teacher-tag">${escHtml(designation)}</div>
    </div>`;
  }).join('');
}

// Initialise faculty vault
document.getElementById('fv-dept').disabled = true;
renderFacultyVault();
// The live Google Sheet used to replace this list; drop its leftover cache.
try{ localStorage.removeItem('faculty_sheet_designations_v3'); }catch(e){}

/* ── Background 3D grid ── */
(function bg(){
  const cv=document.getElementById('bg3d'),ctx=cv.getContext('2d');
  // The .m-app shell is the UI at every width now and hides this canvas, so
  // do not spin a 60fps loop drawing to something nobody can see.
  if(getComputedStyle(cv).display==='none') return;
  function resize(){cv.width=cv.offsetWidth;cv.height=Math.max(cv.offsetHeight,760)}
  resize();window.addEventListener('resize',resize);
  const pts=Array.from({length:28},()=>({x:Math.random(),y:Math.random(),vx:(Math.random()-.5)*.0005,vy:(Math.random()-.5)*.0005}));
  let t=0;
  function draw(){
    const W=cv.width,H=cv.height;
    const dark=document.documentElement.getAttribute('data-theme')==='dark';
    const bgFill=dark?'#0d1912':'#f0f7f0';
    const lineRGB=dark?'120,220,160':'0,140,70';
    ctx.fillStyle=bgFill;ctx.fillRect(0,0,W,H);
    const pers=260,fov=0.5,camz=t*.00022;
    for(let i=0;i<=10;i++){
      const x=i/10;
      for(let d=0;d<2;d++){
        const z0=camz+d,z1=camz+d+1;
        ctx.strokeStyle=`rgba(${lineRGB},${0.065*(1-Math.abs(x-.5)*1.4)})`;ctx.lineWidth=.7;
        ctx.beginPath();ctx.moveTo((x-.5)*pers/(z0*fov)+W/2,(0-.5)*pers/(z0*fov)+H/2);ctx.lineTo((x-.5)*pers/(z1*fov)+W/2,(0-.5)*pers/(z1*fov)+H/2);ctx.stroke();
        ctx.beginPath();ctx.moveTo((x-.5)*pers/(z0*fov)+W/2,(1-.5)*pers/(z0*fov)+H/2);ctx.lineTo((x-.5)*pers/(z1*fov)+W/2,(1-.5)*pers/(z1*fov)+H/2);ctx.stroke();
        for(let j=0;j<=10;j++){const y=j/10;ctx.strokeStyle=`rgba(${lineRGB},0.05)`;ctx.beginPath();ctx.moveTo((0-.5)*pers/(z0*fov)+W/2,(y-.5)*pers/(z0*fov)+H/2);ctx.lineTo((1-.5)*pers/(z0*fov)+W/2,(y-.5)*pers/(z0*fov)+H/2);ctx.stroke();}
      }
    }
    pts.forEach(p=>{
      p.x+=p.vx;p.y+=p.vy;
      if(p.x<0||p.x>1)p.vx*=-1;if(p.y<0||p.y>1)p.vy*=-1;
      ctx.beginPath();ctx.arc(p.x*W,p.y*H,1.4,0,Math.PI*2);ctx.fillStyle=`rgba(${lineRGB},0.15)`;ctx.fill();
    });
    pts.forEach((a,i)=>pts.slice(i+1).forEach(b=>{
      const dx=(a.x-b.x)*W,dy=(a.y-b.y)*H,dist=Math.sqrt(dx*dx+dy*dy);
      if(dist<72){ctx.beginPath();ctx.moveTo(a.x*W,a.y*H);ctx.lineTo(b.x*W,b.y*H);ctx.strokeStyle=`rgba(${lineRGB},${0.07*(1-dist/72)})`;ctx.lineWidth=.5;ctx.stroke();}
    }));
    t++;requestAnimationFrame(draw);
  }
  draw();
})();

/* ══════════════════════════════════════════
   COMPILER RUN  — Chrome-dino-style endless runner
   Player = desktop 🖥️ · ground obstacle = virus 🦠 · flyer = "AI"
   Opens on double-click of the logo.
══════════════════════════════════════════ */
// Are we being played on the phone layout? Compiler Run's prompts named a key
// that a touch screen does not have ("PRESS SPACE TO RUN"), which is the one
// instruction a student on a phone cannot follow. The mobile arcade runs this
// same game under a finger, so the prompt follows the input that is actually
// available. Desktop wording is untouched.
function touchPlay(){
  try{ return window.matchMedia('(max-width:767px)').matches; }catch(e){ return false; }
}
// "You died." The phone arcade keeps the leaderboard off screen while a game is
// running and only raises it on a loss, so it needs to know the moment a run
// ends. Nothing on the desktop listens, so its behaviour is unchanged.
function announceGameOver(game,score,best){
  try{
    document.dispatchEvent(new CustomEvent('vtable:gameover',{detail:{game,score,best}}));
  }catch(e){ /* never let a notification break the game */ }
}

/* ── The play field ────────────────────────────────────────────────────────
   The games were built against a canvas frozen at 720x220. Laid flat on a
   phone that is a ~390x119 letterbox, so the arcade used to rotate the canvas
   90deg to fill the screen — which is why a game played in a portrait-locked
   app came out sideways.

   The field is a variable now instead. The desktop overlay still gets exactly
   720x220; the phone arcade calls setGameField() with the upright portrait box
   it has, and each game re-derives its geometry to fit. Everything that moves
   horizontally is scaled by the field width (see SX in each game), so a
   narrower field costs proportionally less speed and the spacing and reaction
   time a run demands stay what the desktop was tuned for — scores from a phone
   stay comparable with the ones already on the shared leaderboard. */
const GAME_FIELD={};        // canvas id -> {w,h} in CSS px, when overridden
const GAME_REFIT={};        // canvas id -> that game's own fit()

function fitGameCanvas(canvas){
  const want=GAME_FIELD[canvas.id];
  const cssW=want?want.w:720, cssH=want?want.h:220;
  // Only the overridden path takes a DPR-scaled backing store: on the desktop
  // the intrinsic 720x220 and the CSS `width:100%` are what the modal expects.
  const dpr=want?Math.min(3,window.devicePixelRatio||1):1;
  canvas.style.width=want?cssW+'px':'';
  canvas.style.height=want?cssH+'px':'';
  canvas.width=Math.round(cssW*dpr);
  canvas.height=Math.round(cssH*dpr);
  // Assigning width/height resets the context, so the scale goes on after.
  canvas.getContext('2d').setTransform(dpr,0,0,dpr,0,0);
  return {w:cssW, h:cssH};
}

// js/mobile.js calls this with the stage it has; w<=0 hands the field back to
// the desktop 720x220.
window.setGameField=function(canvasId,w,h){
  if(w>0&&h>0) GAME_FIELD[canvasId]={w:Math.round(w), h:Math.round(h)};
  else delete GAME_FIELD[canvasId];
  const refit=GAME_REFIT[canvasId];
  if(refit) refit();
};

(function CompilerRun(){
  const overlay=document.getElementById('cr-overlay');
  const canvas=document.getElementById('cr-canvas');
  if(!overlay||!canvas) return;
  const ctx=canvas.getContext('2d');
  const HI_KEY='compiler_run_hi';

  const GREEN='#0a7a3a', GREEN2='#2d8a50', RED='#b3261e', BLUE='#1a4a8a';
  let hi=parseInt(localStorage.getItem(HI_KEY)||'0',10)||0;

  // Field geometry — see fitGameCanvas. SX scales horizontal motion against the
  // original 720px field so a narrower one keeps the same reaction time.
  let W=720, H=220, GROUND=194, SX=1;
  function playerX(){ return Math.max(24, Math.round(W*0.085)); }
  function fit(){
    const box=fitGameCanvas(canvas);
    W=box.w; H=box.h;
    GROUND=H-Math.max(26, Math.round(H*0.12));   // y of ground line
    SX=W/720;
    if(player){
      player.x=playerX();
      if(player.onGround) player.y=GROUND-player.h;
    }
  }
  GAME_REFIT[canvas.id]=fit;

  let player, obstacles, speed, score, spawnTimer, state, rafId;
  // state: 'ready' | 'run' | 'over' | 'paused'

  function reset(){
    player={x:playerX(),w:26,h:28,duckH:14,y:GROUND-28,vy:0,ducking:false,onGround:true};
    obstacles=[];
    speed=3.6;                 // 40% slower than before, in 720-wide units
    score=0;
    spawnTimer=48;
    state='ready';
  }

  function jump(){
    if(state==='ready'){ state='run'; return; }
    if(state==='over'){ reset(); state='run'; return; }
    if(state!=='run') return;
    if(player.onGround){ player.vy=-12.4; player.onGround=false; }
  }
  function setDuck(on){ if(state==='run') player.ducking=on; }

  function spawn(){
    // ~30% AI flyers once there's some speed. Viruses sit on the ground
    // (jump over); AI flies high (duck under).
    const flyer = speed>4.3 && Math.random()<0.3;
    if(flyer){
      const h=26, w=40;
      obstacles.push({type:'ai', x:W+10, y:GROUND-42, w, h});   // hits a standing PC, clears a ducking one
    } else {
      const big = Math.random()<0.35;
      const s = big?32:24;
      obstacles.push({type:'virus', x:W+10, y:GROUND-s, w:s, h:s});
    }
  }

  function hit(a,b){
    // shrink boxes a touch for fair collisions
    const pad=4;
    return a.x+pad < b.x+b.w-pad && a.x+a.w-pad > b.x+pad &&
           a.y+pad < b.y+b.h-pad && a.y+a.h-pad > b.y+pad;
  }

  function update(){
    if(state!=='run') return;
    // player physics
    player.vy += 0.72;                       // gravity
    player.y += player.vy;
    if(player.y >= GROUND-player.h){ player.y=GROUND-player.h; player.vy=0; player.onGround=true; }
    // Hitbox follows the player: ducking only shrinks it while grounded; while
    // airborne it must sit at the actual jump height (player.y), not the ground -
    // otherwise jumping "over" a virus still collides.
    let curH, curTop;
    if(player.ducking && player.onGround){ curH=player.duckH; curTop=GROUND-curH; }
    else { curH=player.h; curTop=player.y; }
    const pbox={x:player.x, y:curTop, w:player.w, h:curH};

    // obstacles
    for(const o of obstacles) o.x -= speed*SX;
    obstacles = obstacles.filter(o=>o.x + o.w > -4);
    if(--spawnTimer<=0){
      spawn();
      const base = Math.max(46, 92 - speed*3);
      spawnTimer = base + Math.random()*44;
    }

    // collisions
    for(const o of obstacles){ if(hit(pbox,o)){ gameOver(); break; } }

    // score + difficulty (scaled 40% slower)
    score += 1;
    if(score % 8 === 0 && speed < 9) speed += 0.027;
  }

  function gameOver(){
    state='over';
    const finalScore=Math.floor(score/6);
    hi=Math.max(hi, finalScore);
    localStorage.setItem(HI_KEY, String(hi));
    submitScoreToLeaderboard(finalScore);
    announceGameOver('run',finalScore,hi);
  }

  // ── shared leaderboard (server-backed) ──
  let LB_STATUS='';

  function renderLeaderboard(entries){
    const body=document.getElementById('cr-lb-body');
    const status=document.getElementById('cr-lb-status');
    if(!body) return;
    if(status) status.textContent=LB_STATUS;
    const profile=(typeof getProfileCookie==='function') ? getProfileCookie() : null;
    const myNuid=profile && profile.nuid ? String(profile.nuid).toUpperCase() : null;
    // No saved profile -> scores are hidden behind a red "make your profile" prompt.
    if(!myNuid){
      body.innerHTML='<tr><td colspan="4" class="cr-lb-cta" onclick="closeCompilerRun();openProfileModal()">Create your profile to join the leaderboard &mdash; tap here</td></tr>';
      return;
    }
    if(!entries || entries.length===0){
      body.innerHTML='<tr><td colspan="4" class="cr-lb-empty">No scores yet &mdash; be the first!</td></tr>';
      return;
    }
    body.innerHTML=entries.map((row,i)=>{
      const isMe=myNuid && row.nuid && String(row.nuid).toUpperCase()===myNuid;
      const name=escapeHtml(row.name||'Unknown');
      const section=escapeHtml(row.section||'-');
      return `<tr class="${isMe?'cr-lb-row-me':''}"><td class="cr-rank">${i+1}</td><td>${name}</td><td>${section}</td><td class="cr-score">${row.highScore}</td></tr>`;
    }).join('');
  }

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  let LB_LOADED_ONCE=false;
  async function loadLeaderboard(){
    if(!LB_LOADED_ONCE){ LB_STATUS='Loading...'; renderLeaderboard(null); }
    try{
      const entries=await fetchLeaderboard('compiler_run');
      LB_STATUS='';
      LB_LOADED_ONCE=true;
      renderLeaderboard(entries);
    }catch(err){
      LB_STATUS='Could not load leaderboard.';
      renderLeaderboard([]);
    }
  }

  async function submitScoreToLeaderboard(finalScore){
    const profile=(typeof getProfileCookie==='function') ? getProfileCookie() : null;
    if(!profile || !profile.nuid){
      // No synced profile — nothing to submit under, just refresh local view.
      return;
    }
    const {entries,status}=await submitLeaderboardScore('compiler_run',profile,finalScore);
    LB_STATUS=status;
    renderLeaderboard(entries);
  }

  // ── drawing ──
  function emoji(ch,x,y,size){ ctx.font=size+'px "Segoe UI Emoji","Noto Color Emoji",serif'; ctx.textBaseline='alphabetic'; ctx.fillText(ch,x,y); }

  function draw(){
    ctx.clearRect(0,0,W,H);
    // sky grid backdrop
    ctx.strokeStyle='rgba(10,122,58,0.06)'; ctx.lineWidth=1;
    for(let x=(-(score*speed*0)%40); x<W; x+=40){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,GROUND); ctx.stroke(); }

    // ground
    ctx.strokeStyle=GREEN; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,GROUND+1); ctx.lineTo(W,GROUND+1); ctx.stroke();
    ctx.setLineDash([4,10]); ctx.strokeStyle='rgba(10,122,58,0.4)';
    const off=(score*speed*SX)%14;
    ctx.beginPath(); ctx.moveTo(-off,GROUND+8); ctx.lineTo(W,GROUND+8); ctx.stroke(); ctx.setLineDash([]);

    // player (desktop) - shrinks when ducking so the AI passes overhead
    const ph = player.ducking && player.onGround ? player.duckH : player.h;
    const baseY = (player.onGround ? GROUND : player.y+player.h) + 6;
    emoji('🖥️', player.x, baseY, ph+8);

    // obstacles
    for(const o of obstacles){
      if(o.type==='virus'){
        emoji('🦠', o.x, o.y+o.h, o.h+6);
      } else {
        // "AI" flyer chip
        ctx.fillStyle=BLUE; roundRect(o.x,o.y,o.w,o.h,6); ctx.fill();
        ctx.fillStyle='#fff'; ctx.font='bold 18px "VT323",monospace'; ctx.textBaseline='middle'; ctx.textAlign='center';
        ctx.fillText('AI', o.x+o.w/2, o.y+o.h/2+1);
        ctx.textAlign='left';
      }
    }

    // score
    ctx.fillStyle=GREEN2; ctx.font='20px "VT323",monospace'; ctx.textBaseline='alphabetic'; ctx.textAlign='right';
    ctx.fillText('HI '+String(hi).padStart(5,'0')+'   '+String(Math.floor(score/6)).padStart(5,'0'), W-12, 26);
    ctx.textAlign='left';

    if(state==='ready') centerText(touchPlay()?'TAP TO RUN':'PRESS SPACE TO RUN', GREEN);
    if(state==='over'){
      centerText(touchPlay()?'SYSTEM CRASH! TAP TO RETRY':'SYSTEM CRASH! PRESS SPACE TO RETRY', RED, -14);
      ctx.fillStyle=GREEN; ctx.font='18px "VT323",monospace'; ctx.textAlign='center';
      ctx.fillText('SCORE '+Math.floor(score/6)+'   ·   BEST '+hi, W/2, H/2+16); ctx.textAlign='left';
    }
  }
  function roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  function centerText(t,color,dy){ ctx.fillStyle=color; ctx.font='22px "VT323",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(t, W/2, H/2+(dy||0)); ctx.textAlign='left'; ctx.textBaseline='alphabetic'; }

  // The physics constants above are per-tick, not per-second, so driving them
  // straight off requestAnimationFrame ran the game at double speed on a 120Hz
  // phone. Fixed 60Hz steps with an accumulator instead: identical motion on
  // every display, and a backgrounded tab resumes rather than fast-forwarding.
  const STEP=1000/60;
  let acc=0, lastT=0;
  function resetClock(){ acc=0; lastT=0; }
  function loop(t){
    if(!overlay.classList.contains('on')) return;      // stopped
    if(!lastT) lastT=t;
    acc+=Math.min(250, t-lastT);
    lastT=t;
    let steps=0;
    while(acc>=STEP && steps<5){ update(); acc-=STEP; steps++; }
    if(acc>=STEP) acc=0;                               // dropped frames: don't bank them
    draw();
    rafId=requestAnimationFrame(loop);
  }

  // ── controls: SPACE/Up jump over viruses · Down ducks under the AI ──
  function onKey(e){
    if(!overlay.classList.contains('on')) return;
    if(e.code==='Space'||e.code==='ArrowUp'){ e.preventDefault(); jump(); }
    else if(e.code==='ArrowDown'){ e.preventDefault(); setDuck(true); }
    else if(e.key==='Escape'){ closeCompilerRun(); }
  }
  function onKeyUp(e){ if(e.code==='ArrowDown') setDuck(false); }
  document.addEventListener('keydown',onKey);
  document.addEventListener('keyup',onKeyUp);
  canvas.addEventListener('pointerdown',e=>{ e.preventDefault(); jump(); });

  // Keep the board live while the game is open: refresh every 15s so new top
  // scores from other players appear without reopening.
  let lbPollId=null;
  window.openCompilerRun=function(){
    overlay.classList.add('on');
    fit();                       // needs the overlay visible to measure the field
    reset();
    cancelAnimationFrame(rafId);
    resetClock();
    rafId=requestAnimationFrame(loop);
    // Clear any message left over from the previous run so a failure from an
    // earlier game cannot surface as if it belonged to this one.
    LB_STATUS=''; LB_LOADED_ONCE=false;
    loadLeaderboard();
    clearInterval(lbPollId);
    lbPollId=setInterval(loadLeaderboard,15000);
  };
  window.closeCompilerRun=function(){
    overlay.classList.remove('on');
    cancelAnimationFrame(rafId);
    clearInterval(lbPollId);
    lbPollId=null;
  };

  overlay.addEventListener('pointerdown',e=>{ if(e.target===overlay) closeCompilerRun(); });
})();

// ── Game picker: double-click the logo -> choose a game ──
(function GamePicker(){
  const picker=document.getElementById('game-picker');
  const soonMsg=()=>document.getElementById('game-soon-msg');
  window.openGamePicker=function(){ if(picker) picker.classList.add('on'); const m=soonMsg(); if(m) m.hidden=true; };
  window.closeGamePicker=function(){ if(picker) picker.classList.remove('on'); };
  window.showComingSoon=function(){ const m=soonMsg(); if(m) m.hidden=false; };
  picker&&picker.addEventListener('pointerdown',e=>{ if(e.target===picker) window.closeGamePicker(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&picker&&picker.classList.contains('on')) window.closeGamePicker(); });
  const logo=document.getElementById('header-logo');
  if(logo){
    logo.addEventListener('dblclick', ()=>window.openGamePicker());
    // Touch screens don't fire a reliable dblclick — detect a manual double-tap.
    let lastTap=0;
    logo.addEventListener('pointerup', e=>{
      const now=Date.now();
      if(now-lastTap>0 && now-lastTap<450){ e.preventDefault(); window.openGamePicker(); lastTap=0; }
      else lastTap=now;
    });
    logo.style.touchAction='manipulation'; // avoid the browser's tap-to-zoom delay
  }
})();

// ── Compiler Chess: mode picker (1v1 / friend / engine) ──
(function ChessModePicker(){
  const picker=document.getElementById('chess-mode-picker');
  const msg=()=>document.getElementById('chess-soon-msg');
  window.openChessModePicker=function(){ if(picker) picker.classList.add('on'); const m=msg(); if(m) m.hidden=true; };
  window.closeChessModePicker=function(){ if(picker) picker.classList.remove('on'); };
  window.showChessComingSoon=function(modeLabel){
    const m=msg(); if(!m) return;
    m.innerHTML='&#128679; '+modeLabel+' &mdash; stay tuned, coming soon!';
    m.hidden=false;
  };
  picker&&picker.addEventListener('pointerdown',e=>{ if(e.target===picker) window.closeChessModePicker(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&picker&&picker.classList.contains('on')) window.closeChessModePicker(); });
})();

// ══════════════════════════════════════════
//   DUCK HUNTER — click the ducks before they escape
// ══════════════════════════════════════════
(function DuckHunter(){
  const overlay=document.getElementById('dh-overlay');
  const canvas=document.getElementById('dh-canvas');
  if(!overlay||!canvas) return;
  const ctx=canvas.getContext('2d');
  const HI_KEY='duck_hunter_hi';
  const GREEN='#0a7a3a', GREEN2='#2d8a50', RED='#b3261e';
  let hi=parseInt(localStorage.getItem(HI_KEY)||'0',10)||0;
  let ducks, score, lives, state, rafId, spawnTimer;
  // state: 'ready' | 'run' | 'over'

  // Field geometry — see fitGameCanvas. SX keeps a duck's crossing time the
  // same on a narrower field.
  let W=720, H=220, SX=1;
  function fit(){ const box=fitGameCanvas(canvas); W=box.w; H=box.h; SX=W/720; }
  GAME_REFIT[canvas.id]=fit;

  function reset(){ ducks=[]; score=0; lives=3; spawnTimer=70; state='ready'; }

  function spawn(){
    const fromLeft=Math.random()<0.5;
    const y=20+Math.random()*Math.max(40, H-120);
    const spd=(1.7+Math.random()*1.5+score*0.03)*SX;
    ducks.push({ x:fromLeft?-56:W+56, y, vx:spd*(fromLeft?1:-1), vy:(Math.random()-0.5)*1.4, w:54, h:44, alive:true, flash:0 });
  }

  function update(){
    if(state!=='run') return;
    // Start slow with only 3-4 ducks on screen, ramp up as the score climbs.
    const aliveCount=ducks.reduce((n,d)=>n+(d.alive?1:0),0);
    const cap=Math.min(7, 3+Math.floor(score/6));
    if(--spawnTimer<=0){
      if(aliveCount<cap) spawn();
      spawnTimer=Math.max(28, 105-score*1.4);
    }
    for(const d of ducks){ d.x+=d.vx; d.y+=d.vy; if(d.y<18||d.y>H-42) d.vy*=-1; if(d.flash>0) d.flash--; }
    ducks=ducks.filter(d=>{
      if(!d.alive) return d.flash>0;                 // keep a moment for the hit splash
      const escaped=(d.vx>0&&d.x>W+30)||(d.vx<0&&d.x<-30);
      if(escaped){ lives--; if(lives<=0) gameOver(); return false; }
      return true;
    });
  }

  function shoot(mx,my){
    if(state==='ready'){ state='run'; return; }
    if(state==='over'){ reset(); state='run'; return; }
    if(state!=='run') return;
    for(let i=ducks.length-1;i>=0;i--){
      const d=ducks[i];
      if(d.alive && mx>=d.x-4 && mx<=d.x+d.w+4 && my>=d.y-4 && my<=d.y+d.h+4){
        d.alive=false; d.flash=10; score++; hi=Math.max(hi,score); return;
      }
    }
  }

  function gameOver(){ state='over'; localStorage.setItem(HI_KEY,String(hi)); submitScore(score); announceGameOver('duck',score,hi); }

  // ── leaderboard (its own JSON via ?game=duck_hunter) ──
  let LB_STATUS='', LB_LOADED_ONCE=false, lbPollId=null;
  function esc(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function renderLB(entries){
    const body=document.getElementById('dh-lb-body'); const status=document.getElementById('dh-lb-status');
    if(!body) return; if(status) status.textContent=LB_STATUS;
    const profile=(typeof getProfileCookie==='function')?getProfileCookie():null;
    const myNuid=profile&&profile.nuid?String(profile.nuid).toUpperCase():null;
    if(!myNuid){ body.innerHTML='<tr><td colspan="4" class="cr-lb-cta" onclick="closeDuckHunter();openProfileModal()">Create your profile to join the leaderboard &mdash; tap here</td></tr>'; return; }
    if(!entries||entries.length===0){ body.innerHTML='<tr><td colspan="4" class="cr-lb-empty">No scores yet &mdash; be the first!</td></tr>'; return; }
    body.innerHTML=entries.map((row,i)=>{
      const isMe=myNuid&&row.nuid&&String(row.nuid).toUpperCase()===myNuid;
      return `<tr class="${isMe?'cr-lb-row-me':''}"><td class="cr-rank">${i+1}</td><td>${esc(row.name||'Unknown')}</td><td>${esc(row.section||'-')}</td><td class="cr-score">${row.highScore}</td></tr>`;
    }).join('');
  }
  async function loadLB(){
    if(!LB_LOADED_ONCE){ LB_STATUS='Loading...'; renderLB(null); }
    try{
      const entries=await fetchLeaderboard('duck_hunter');
      LB_STATUS=''; LB_LOADED_ONCE=true; renderLB(entries);
    }catch(err){ LB_STATUS='Could not load leaderboard.'; renderLB([]); }
  }
  async function submitScore(finalScore){
    const profile=(typeof getProfileCookie==='function')?getProfileCookie():null;
    if(!profile||!profile.nuid) return;
    const {entries,status}=await submitLeaderboardScore('duck_hunter',profile,finalScore);
    LB_STATUS=status; renderLB(entries);
  }

  // ── drawing ──
  // A bold, high-contrast duck drawn with shapes (emoji renders too faint on
  // some devices). Facing right by default; flipped for left-moving ducks.
  function drawDuck(d){
    const dir=d.vx<0?-1:1;
    ctx.save();
    ctx.translate(d.x+d.w/2, d.y+d.h/2);
    ctx.scale(dir,1);
    const bw=d.w, bh=d.h;
    ctx.lineWidth=2.5; ctx.strokeStyle='#5a3610';
    // body
    ctx.fillStyle='#f0a93a';
    ctx.beginPath(); ctx.ellipse(-bw*0.06, bh*0.10, bw*0.42, bh*0.30, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    // tail
    ctx.beginPath(); ctx.moveTo(-bw*0.42, bh*0.02); ctx.lineTo(-bw*0.56,-bh*0.14); ctx.lineTo(-bw*0.40,-bh*0.10); ctx.closePath(); ctx.fill(); ctx.stroke();
    // wing
    ctx.fillStyle='#d98a26';
    ctx.beginPath(); ctx.ellipse(-bw*0.10, bh*0.04, bw*0.24, bh*0.16, -0.25, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    // head (mallard green for contrast)
    ctx.fillStyle='#1e7d34';
    ctx.beginPath(); ctx.arc(bw*0.30, -bh*0.24, bh*0.26, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    // beak
    ctx.fillStyle='#f4a200';
    ctx.beginPath(); ctx.moveTo(bw*0.48,-bh*0.28); ctx.lineTo(bw*0.72,-bh*0.20); ctx.lineTo(bw*0.48,-bh*0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    // eye
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(bw*0.34,-bh*0.30, 3.2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(bw*0.35,-bh*0.30, 1.7, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }
  function drawHit(d){
    const cx=d.x+d.w/2, cy=d.y+d.h/2;
    ctx.fillStyle='#e23b2e'; ctx.beginPath(); ctx.arc(cx,cy, d.h*0.4, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(cx-8,cy-8); ctx.lineTo(cx+8,cy+8); ctx.moveTo(cx+8,cy-8); ctx.lineTo(cx-8,cy+8); ctx.stroke();
  }
  function draw(){
    ctx.clearRect(0,0,W,H);
    // sky
    ctx.fillStyle='rgba(10,122,58,0.05)'; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle=GREEN; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(0,H-14); ctx.lineTo(W,H-14); ctx.stroke();
    for(const d of ducks){
      if(d.alive) drawDuck(d);
      else if(d.flash>0) drawHit(d);
    }
    // HUD
    ctx.fillStyle=GREEN2; ctx.font='20px "VT323",monospace'; ctx.textBaseline='alphabetic'; ctx.textAlign='right';
    ctx.fillText('HI '+String(hi).padStart(4,'0')+'   '+String(score).padStart(4,'0'), W-12, 24); ctx.textAlign='left';
    ctx.fillText('LIVES '+'❤'.repeat(Math.max(0,lives)), 12, 24);
    if(state==='ready') centerText('CLICK / TAP TO START', GREEN);
    if(state==='over'){
      centerText('OUT OF LIVES! CLICK TO RETRY', RED, -14);
      ctx.fillStyle=GREEN; ctx.font='18px "VT323",monospace'; ctx.textAlign='center';
      ctx.fillText('DUCKS '+score+'   ·   BEST '+hi, W/2, H/2+16); ctx.textAlign='left';
    }
  }
  function centerText(t,color,dy){ ctx.fillStyle=color; ctx.font='22px "VT323",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(t,W/2,H/2+(dy||0)); ctx.textAlign='left'; ctx.textBaseline='alphabetic'; }

  // Fixed 60Hz steps — see the note on Compiler Run's loop.
  const STEP=1000/60;
  let acc=0, lastT=0;
  function resetClock(){ acc=0; lastT=0; }
  function loop(t){
    if(!overlay.classList.contains('on')) return;
    if(!lastT) lastT=t;
    acc+=Math.min(250, t-lastT);
    lastT=t;
    let steps=0;
    while(acc>=STEP && steps<5){ update(); acc-=STEP; steps++; }
    if(acc>=STEP) acc=0;
    draw();
    rafId=requestAnimationFrame(loop);
  }

  canvas.addEventListener('pointerdown',e=>{
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    shoot((e.clientX-r.left)*(W/r.width), (e.clientY-r.top)*(H/r.height));
  });
  document.addEventListener('keydown',e=>{ if(overlay.classList.contains('on')&&e.key==='Escape') window.closeDuckHunter(); });
  overlay.addEventListener('pointerdown',e=>{ if(e.target===overlay) window.closeDuckHunter(); });

  window.openDuckHunter=function(){
    overlay.classList.add('on'); fit(); reset();
    cancelAnimationFrame(rafId); resetClock(); rafId=requestAnimationFrame(loop);
    LB_STATUS=''; LB_LOADED_ONCE=false; loadLB(); clearInterval(lbPollId); lbPollId=setInterval(loadLB,15000);
  };
  window.closeDuckHunter=function(){ overlay.classList.remove('on'); cancelAnimationFrame(rafId); clearInterval(lbPollId); lbPollId=null; };
})();

// ══════════════════════════════════════════
//   FLAPPY BYTE — tap to fly through the pipes
// ══════════════════════════════════════════
(function FlappyByte(){
  const overlay=document.getElementById('fb-overlay');
  const canvas=document.getElementById('fb-canvas');
  if(!overlay||!canvas) return;
  const ctx=canvas.getContext('2d');
  const HI_KEY='flappy_byte_hi';
  const GREEN='#0a7a3a', GREEN2='#2d8a50', RED='#b3261e';
  let hi=parseInt(localStorage.getItem(HI_KEY)||'0',10)||0;
  const PIPE_W=46;
  // Field geometry — see fitGameCanvas. SX scales the pipe speed so the gap
  // between pipes stays the same in seconds; GAP opens up a little on a tall
  // field, where the bird has more sky to fall through.
  let W=720, H=220, GROUND=204, GAP=78, SX=1;
  function birdX(){ return Math.max(40, Math.round(W*0.17)); }
  function fit(){
    const box=fitGameCanvas(canvas);
    W=box.w; H=box.h; SX=W/720;
    GROUND=H-16;
    GAP=Math.max(78, Math.round(H*0.22));
    if(bird) bird.x=birdX();
  }
  GAME_REFIT[canvas.id]=fit;
  let bird, pipes, score, state, rafId, spawnTimer;
  // state: 'ready' | 'run' | 'over'

  function reset(){ bird={x:birdX(),y:H/2,vy:0,r:12}; pipes=[]; score=0; spawnTimer=0; state='ready'; }
  function flap(){
    if(state==='ready'){ state='run'; bird.vy=-4.6; return; }
    if(state==='over'){ reset(); state='run'; bird.vy=-4.6; return; }
    if(state==='run') bird.vy=-4.6;
  }
  function spawnPipe(){
    const margin=34;
    const gapY=margin+GAP/2+Math.random()*(GROUND-GAP-margin*2);
    pipes.push({ x:W+10, gapY, passed:false });
  }
  function update(){
    if(state!=='run') return;
    bird.vy+=0.32; bird.y+=bird.vy;
    if(--spawnTimer<=0){ spawnPipe(); spawnTimer=110; }
    for(const p of pipes) p.x-=2.4*SX;
    pipes=pipes.filter(p=>p.x+PIPE_W>-4);
    // score + collision
    for(const p of pipes){
      if(!p.passed && p.x+PIPE_W<bird.x){ p.passed=true; score++; hi=Math.max(hi,score); }
      const inX=bird.x+bird.r>p.x && bird.x-bird.r<p.x+PIPE_W;
      const inGap=bird.y-bird.r>p.gapY-GAP/2 && bird.y+bird.r<p.gapY+GAP/2;
      if(inX && !inGap){ gameOver(); return; }
    }
    if(bird.y+bird.r>=GROUND || bird.y-bird.r<=0){ gameOver(); }
  }
  function gameOver(){ if(state==='over')return; state='over'; if(bird.y+bird.r>GROUND) bird.y=GROUND-bird.r; localStorage.setItem(HI_KEY,String(hi)); submitScore(score); announceGameOver('flappy',score,hi); }

  // ── leaderboard (its own JSON via ?game=flappy_bird) ──
  let LB_STATUS='', LB_LOADED_ONCE=false, lbPollId=null;
  function esc(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function renderLB(entries){
    const body=document.getElementById('fb-lb-body'); const status=document.getElementById('fb-lb-status');
    if(!body) return; if(status) status.textContent=LB_STATUS;
    const profile=(typeof getProfileCookie==='function')?getProfileCookie():null;
    const myNuid=profile&&profile.nuid?String(profile.nuid).toUpperCase():null;
    if(!myNuid){ body.innerHTML='<tr><td colspan="4" class="cr-lb-cta" onclick="closeFlappy();openProfileModal()">Create your profile to join the leaderboard &mdash; tap here</td></tr>'; return; }
    if(!entries||entries.length===0){ body.innerHTML='<tr><td colspan="4" class="cr-lb-empty">No scores yet &mdash; be the first!</td></tr>'; return; }
    body.innerHTML=entries.map((row,i)=>{
      const isMe=myNuid&&row.nuid&&String(row.nuid).toUpperCase()===myNuid;
      return `<tr class="${isMe?'cr-lb-row-me':''}"><td class="cr-rank">${i+1}</td><td>${esc(row.name||'Unknown')}</td><td>${esc(row.section||'-')}</td><td class="cr-score">${row.highScore}</td></tr>`;
    }).join('');
  }
  async function loadLB(){
    if(!LB_LOADED_ONCE){ LB_STATUS='Loading...'; renderLB(null); }
    try{
      const entries=await fetchLeaderboard('flappy_bird');
      LB_STATUS=''; LB_LOADED_ONCE=true; renderLB(entries);
    }catch(err){ LB_STATUS='Could not load leaderboard.'; renderLB([]); }
  }
  async function submitScore(finalScore){
    const profile=(typeof getProfileCookie==='function')?getProfileCookie():null;
    if(!profile||!profile.nuid) return;
    const {entries,status}=await submitLeaderboardScore('flappy_bird',profile,finalScore);
    LB_STATUS=status; renderLB(entries);
  }

  function draw(){
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle='rgba(10,122,58,0.05)'; ctx.fillRect(0,0,W,H);
    // pipes
    for(const p of pipes){
      ctx.fillStyle='#1e7d34'; ctx.strokeStyle='#0a4a20'; ctx.lineWidth=2;
      ctx.fillRect(p.x,0,PIPE_W,p.gapY-GAP/2); ctx.strokeRect(p.x,0,PIPE_W,p.gapY-GAP/2);
      ctx.fillRect(p.x,p.gapY+GAP/2,PIPE_W,GROUND-(p.gapY+GAP/2)); ctx.strokeRect(p.x,p.gapY+GAP/2,PIPE_W,GROUND-(p.gapY+GAP/2));
    }
    // ground
    ctx.strokeStyle=GREEN; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(0,GROUND); ctx.lineTo(W,GROUND); ctx.stroke();
    // bird
    ctx.save(); ctx.translate(bird.x,bird.y); ctx.rotate(Math.max(-0.5,Math.min(0.9,bird.vy*0.08)));
    ctx.fillStyle='#f4c20a'; ctx.strokeStyle='#7a5a00'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(0,0,bird.r,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#f4a200'; ctx.beginPath(); ctx.moveTo(bird.r-2,-2); ctx.lineTo(bird.r+7,1); ctx.lineTo(bird.r-2,4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(4,-4,3.5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(5,-4,1.8,0,Math.PI*2); ctx.fill();
    ctx.restore();
    // score
    ctx.fillStyle=GREEN2; ctx.font='20px "VT323",monospace'; ctx.textBaseline='alphabetic'; ctx.textAlign='right';
    ctx.fillText('HI '+String(hi).padStart(4,'0')+'   '+String(score).padStart(4,'0'), W-12, 24); ctx.textAlign='left';
    if(state==='ready') centerText('TAP / SPACE TO FLY', GREEN);
    if(state==='over'){
      centerText('CRASHED! TAP TO RETRY', RED, -14);
      ctx.fillStyle=GREEN; ctx.font='18px "VT323",monospace'; ctx.textAlign='center';
      ctx.fillText('SCORE '+score+'   ·   BEST '+hi, W/2, H/2+16); ctx.textAlign='left';
    }
  }
  function centerText(t,color,dy){ ctx.fillStyle=color; ctx.font='22px "VT323",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(t,W/2,H/2+(dy||0)); ctx.textAlign='left'; ctx.textBaseline='alphabetic'; }
  // Fixed 60Hz steps — see the note on Compiler Run's loop.
  const STEP=1000/60;
  let acc=0, lastT=0;
  function resetClock(){ acc=0; lastT=0; }
  function loop(t){
    if(!overlay.classList.contains('on')) return;
    if(!lastT) lastT=t;
    acc+=Math.min(250, t-lastT);
    lastT=t;
    let steps=0;
    while(acc>=STEP && steps<5){ update(); acc-=STEP; steps++; }
    if(acc>=STEP) acc=0;
    draw();
    rafId=requestAnimationFrame(loop);
  }

  canvas.addEventListener('pointerdown',e=>{ e.preventDefault(); flap(); });
  document.addEventListener('keydown',e=>{
    if(!overlay.classList.contains('on')) return;
    if(e.code==='Space'||e.code==='ArrowUp'){ e.preventDefault(); flap(); }
    else if(e.key==='Escape'){ window.closeFlappy(); }
  });
  overlay.addEventListener('pointerdown',e=>{ if(e.target===overlay) window.closeFlappy(); });

  window.openFlappy=function(){
    overlay.classList.add('on'); fit(); reset();
    cancelAnimationFrame(rafId); resetClock(); rafId=requestAnimationFrame(loop);
    LB_STATUS=''; LB_LOADED_ONCE=false; loadLB(); clearInterval(lbPollId); lbPollId=setInterval(loadLB,15000);
  };
  window.closeFlappy=function(){ overlay.classList.remove('on'); cancelAnimationFrame(rafId); clearInterval(lbPollId); lbPollId=null; };
})();

// Restore the verified-session state before the profile modal is opened.
refreshAuthSession();
// Sync existing installs and retry local choices after reconnecting.
queueMicrotask(()=>syncNotificationPrefs());
window.addEventListener('online',()=>syncNotificationPrefs());
