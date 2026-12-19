// Gratitude app: main screens. Design follows the approved prototype.
import { LIMIT, MONTHS, THEMES12, AMB, FIG, FIGCOL, sym, ic, LOGO, scene, STK, WORDS, stkSVG } from './content.js';
import { Snd } from './sound.js';
import { prepareClip, shrinkVideo, sizeMB } from './media.js';
import { tr, setLang, getLang, LANGS, themeName, promptFor, monthName, figName, ambName, ambSnd, ambNod, wordName, refFor, BIBLE, locale, capFirst, dayMonth } from './i18n.js';

const CFG = window.APP_CONFIG || {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseKey = k => { const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d); };
const H = 3600e3, now = () => Date.now(); const PRAY_MS = 90*24*H;
const APP = CFG.appName || 'Gratitude';

// ---------- local preferences (this phone only) ----------
const LKEY = 'gratitude-prefs-v1';
const P = Object.assign({ prayFilter:false, vol:.6, sleep:0, tab:'home' }, JSON.parse(localStorage.getItem(LKEY) || '{}'));
const saveP = () => localStorage.setItem(LKEY, JSON.stringify(P));
Snd.volume = P.vol; Snd.sleepMin = 0; Snd.onStop = () => refreshSnd();
setLang(P.lang || 'en');

// ---------- backend ----------
const configured = CFG.supabaseUrl && CFG.supabaseKey && !CFG.supabaseUrl.includes('PASTE');
const sb = configured ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

const S = { user:null, profile:null, phone:'', rem:null, tab:P.tab, feeds:{ gratitude:null, prayer:null }, people:{}, verse:null, journal:{}, recovering:false, isTeam:false };

function friendly(err){ return tr(friendly0(err)); }
function friendly0(err){
  const m = (err && (err.message || err.error_description || String(err))) || 'Something went wrong';
  if (/Invalid login/i.test(m)) return 'That email and password do not match. Please try again.';
  if (/already registered|already been registered/i.test(m)) return 'This email already has an account. Tap "I already have an account" to sign in.';
  if (/Password should be/i.test(m)) return 'Please choose a password of at least 8 characters.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'You seem to be offline. Please check your connection.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for our message.';
  if (/rate limit/i.test(m)) return 'Too many tries just now. Please wait a few minutes.';
  return m;
}

// ---------- helpers ----------
function applyAcc(theme){ document.documentElement.style.setProperty('--acc', theme ? AMB[theme].acc : '#7d4aa8'); }
function avatarHTML(o, cls='av'){
  if (!o || o.anon) return `<div class="${cls}" style="background:#9a9188">${sym('dove')}</div>`;
  if (o.photo) return `<div class="${cls}"><img alt="" src="${esc(o.photo)}"></div>`;
  const f = o.fig ?? 0; return `<div class="${cls}" style="background:${FIGCOL[f]}" title="${figName(f)}">${sym(FIG[f][1])}</div>`;
}
function ago(ts){ const m = Math.round((now()-ts)/60e3); if (m<1) return tr('just now'); if (m<60) return tr('{n} min ago', { n:m }); const h = Math.round(m/60); if (h<24) return tr('{n}h ago', { n:h }); const d = Math.round(h/24); return d===1 ? tr('yesterday') : tr('{n} days ago', { n:d }); }
function toast(t){ document.querySelectorAll('.toast').forEach(x=>x.remove()); const el = document.createElement('div'); el.className='toast'; el.textContent=tr(t); el.setAttribute('role','status'); document.body.appendChild(el); setTimeout(()=>el.remove(), 2600); }
function today(){ const d = new Date(), mo = d.getMonth(); return { d, month:monthName(mo), theme:themeName(mo), prompt:promptFor(mo) }; }
function openSheet(html){ $('#panel').innerHTML = '<div class="grab"></div>'+(S.recovering?'':'<button class="sheetx" data-close aria-label="'+tr('Close')+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>')+html; $('#sheet').hidden = false; const f = $('#panel').querySelector('textarea,input:not([type=checkbox]):not([type=file]):not([type=range])'); if (f) setTimeout(()=>f.focus(), 60); }
function closeSheet(){ $('#sheet').hidden = true; $('#panel').innerHTML = ''; }
// ---------- language (English, Español, Français) ----------
function langPicker(cls='rseg'){ return `<div class="${cls}" role="radiogroup" aria-label="${tr('Language')}">${LANGS.map(([k,n])=>`<button role="radio" aria-checked="${getLang()===k}" class="${getLang()===k?'sel':''}" data-setlang="${k}" lang="${k}">${n}</button>`).join('')}</div>`; }
async function changeLang(l){
  if (l === getLang()) return;
  setLang(l); P.lang = l; saveP();
  const signedIn = S.user && S.profile && S.profile.onboarded && !S.profile.deactivated;
  if (S.user && S.profile){
    saveProfile({ lang:l }).catch(()=>{});
    sb.auth.updateUser({ data:{ lang:l } }).catch(()=>{}); // so emails (like password reset) come in this language
  }
  const inSettings = signedIn && !$('#sheet').hidden, top = $('#panel').scrollTop;
  render(); if (inSettings){ settings(); setTimeout(() => { $('#panel').scrollTop = top; document.activeElement?.blur?.(); }, 80); }
  toast(tr('Language: {name}', { name:LANGS.find(x => x[0] === l)[1] }));
}
function busy(btn, on, label){ if (!btn) return; if (on){ btn._html = btn.innerHTML; btn.textContent = tr(label || 'Please wait…'); btn.disabled = true; } else { if (btn._html !== undefined) btn.innerHTML = btn._html; btn.disabled = false; } }

// ---------- daily gratitude reminder (push notifications) ----------
const MOM = { morning:{ n:'Morning', def:16, min:10, max:23, w:'this morning' }, afternoon:{ n:'Afternoon', def:26, min:24, max:33, w:'this afternoon' }, evening:{ n:'Evening', def:40, min:34, max:45, w:'this evening' } };
const MICON = {
  morning:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 22a9 9 0 0 1 18 0"/><path d="M3 26h26M16 6v4M6.5 11.5l2.8 2.8M25.5 11.5l-2.8 2.8"/></svg>',
  afternoon:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="16" r="6"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/></svg>',
  evening:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 19.5A10 10 0 0 1 12.5 8a10 10 0 1 0 11.5 11.5z"/><path d="M22 5v4M20 7h4"/></svg>' };
const slotTime = sl => `${pad(Math.floor(sl/2))}:${sl%2?'30':'00'}`;
const timeSlot = t => { const [h,m] = String(t||'20:00').split(':').map(Number); return h*2 + (m>=30?1:0); };
const fmtSlot = sl => { const h = Math.floor(sl/2); if (getLang() === 'fr') return `${h} h ${sl%2?'30':'00'}`; if (getLang() === 'es') return `${h}:${sl%2?'30':'00'}`; return `${h%12||12}:${sl%2?'30':'00'} ${h<12?'AM':'PM'}`; };
const myTZ = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City'; } catch(e){ return 'America/Mexico_City'; } };
const FN_URL = () => CFG.supabaseUrl + '/functions/v1/' + (CFG.reminderFunction || 'reminders');
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let vapidCache = null;
async function vapidKey(){
  if (vapidCache) return vapidCache;
  const { data } = await sb.rpc('vapid_public_key');
  if (data) return vapidCache = data;
  try { const r = await fetch(FN_URL(), { method:'POST', headers:{ 'Content-Type':'application/json', apikey:CFG.supabaseKey }, body:'{"action":"init"}' }); const j = await r.json(); if (j.publicKey) vapidCache = j.publicKey; } catch(e){}
  return vapidCache;
}
const keyBytes = k => { const s = atob(k.replace(/-/g,'+').replace(/_/g,'/') + '==='.slice((k.length+3)%4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
function pushState(){
  if (!pushOK()) return isIOS() && !isStandalone() ? 'ios' : 'unsupported';
  return Notification.permission; // 'granted', 'denied' or 'default'
}
let swReg = null, remBusy = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(r => swReg = r).catch(()=>{});
// Must start from a tap. Nothing slow happens before subscribe(), so iPhone still treats it as the tap
// and shows its own "Allow notifications" question.
async function enablePush(){
  const st = pushState(); if (st === 'ios' || st === 'unsupported' || st === 'denied') return { ok:false, why:st };
  try {
    const reg = swReg || await navigator.serviceWorker.ready;
    const k = vapidCache || await vapidKey(); if (!k) return { ok:false, why:'server', msg:'no key' };
    let sub = st === 'granted' ? await reg.pushManager.getSubscription() : null;
    if (!sub) sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:keyBytes(k) }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 90000))]);
    return { ok:true, sub:sub.toJSON() };
  } catch(e){ console.error(e); return { ok:false, why: ('Notification' in window && Notification.permission === 'denied') ? 'denied' : 'server', msg:String(e && e.message || e) }; }
}
async function saveSub(j){ if (!j || !j.endpoint) return false; const { error } = await sb.rpc('save_push_sub', { p_endpoint:j.endpoint, p_p256dh:j.keys.p256dh, p_auth:j.keys.auth }); if (error){ console.error(error); return false; } S.hasSub = true; return true; }
async function deviceSub(){ if (pushState() !== 'granted') return null; try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); return s ? s.toJSON() : null; } catch(e){ return null; } }
async function loadReminder(){
  const { data } = await sb.from('reminders').select('*').eq('user_id', S.user.id).maybeSingle();
  S.rem = data ? { enabled:data.enabled, moment:data.moment, slot:timeSlot(data.at) } : { enabled:false, moment:'evening', slot:40, none:true };
  if (data && data.tz !== myTZ()) sb.from('reminders').update({ tz:myTZ() }).eq('user_id', S.user.id).then(()=>{});
  // Keep this phone registered (for example after the app was added to the Home Screen).
  vapidKey().catch(()=>{});
  const sub = await deviceSub(); S.hasSub = false; if (sub && S.rem.enabled) await saveSub(sub);
}
async function saveReminder(){
  const r = S.rem; const { error } = await sb.from('reminders').upsert({ user_id:S.user.id, enabled:r.enabled, moment:r.moment, at:slotTime(r.slot), tz:myTZ() });
  if (error){ toast(friendly(error)); return false; } r.none = false; return true;
}
const WHY = { ios:'On iPhone, reminders work once the app is on your Home Screen. Add it, open it from there, then turn on notifications in Settings.', denied:'Notifications are blocked for this app. You can allow them in your phone’s settings.', unsupported:'This browser cannot show notifications. Try Chrome on Android, or add the app to your iPhone Home Screen.', server:'We could not turn on notifications just now. Please try again in a minute.' };

// ---------- start ----------
let openThanksBox = false;
async function boot(){
  if (!sb){ $('#app').innerHTML = `<div class="boot"><div>${LOGO}<h2 class="serif">${tr('Almost ready')}</h2><p>The app is not connected to its database yet. Add the Supabase address and key to <b>config.js</b>.</p></div></div>`; return; }
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY'){ S.recovering = true; S.user = session?.user || null; newPasswordSheet(); }
    if (ev === 'SIGNED_OUT'){ S.user = null; S.profile = null; S.journal = {}; S.feeds = { gratitude:null, prayer:null }; ob = freshOb(); render(); }
  });
  const qs = new URLSearchParams(location.search);
  if (qs.get('tab') === 'journal'){ S.tab = P.tab = 'journal'; saveP(); history.replaceState(null, '', location.pathname); }
  if (qs.get('open') === 'thanks'){ S.tab = P.tab = 'home'; saveP(); openThanksBox = true; history.replaceState(null, '', location.pathname); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.open === 'journal' && S.profile && S.profile.onboarded){ S.tab = P.tab = 'journal'; saveP(); jView = 'today'; jDay = null; jSel = -1; closeSheet(); render(); }
    if (e.data && e.data.open === 'thanks' && S.profile && S.profile.onboarded && !S.profile.deactivated){ S.tab = P.tab = 'home'; saveP(); closeSheet(); render(); compose('gratitude'); } });
  const { data:{ session } } = await sb.auth.getSession();
  if (session) await afterSignIn(session.user); else render();
  setInterval(() => { if (S.profile && !S.profile.deactivated && S.tab !== 'journal' && $('#sheet').hidden && document.visibilityState === 'visible' && !videoPlaying()) refreshTab(); }, 90e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.profile && S.tab !== 'journal') refreshTab(); });
}
async function afterSignIn(user){
  S.user = user;
  const [{ data:prof, error }, { data:priv }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    sb.from('profiles_private').select('phone').eq('id', user.id).maybeSingle()]);
  if (error){ toast(friendly(error)); }
  S.profile = prof; S.phone = priv?.phone || '';
  if (prof && prof.lang){ setLang(prof.lang); P.lang = prof.lang; saveP();
    if ((user.user_metadata || {}).lang !== prof.lang && (prof.lang !== 'en' || (user.user_metadata || {}).lang)) sb.auth.updateUser({ data:{ lang:prof.lang } }).catch(()=>{}); }
  if (prof) await loadReminder().catch(e => console.error(e));
  S.isTeam = false; if (prof) sb.rpc('is_team_admin').then(({ data }) => { S.isTeam = data === true; }, () => {}); // the "Our team" account
  // Choices made before confirming an email are applied on first sign-in.
  const pending = JSON.parse(localStorage.getItem('gratitude-pending') || 'null');
  if (prof && !prof.onboarded && pending){
    await saveProfile({ photo:pending.photo, fig:pending.fig, theme:pending.theme, onboarded:true });
    if (pending.rem){ S.rem = { ...pending.rem }; await saveReminder(); }
    localStorage.removeItem('gratitude-pending');
  }
  if (S.profile && !S.profile.onboarded){ ob = Object.assign(freshOb(), { step:2, name:S.profile.name, signedIn:true }); }
  render();
}
async function saveProfile(fields){
  let { data, error } = await sb.from('profiles').update(fields).eq('id', S.user.id).select().single();
  // If the database doesn't have the language column yet, save everything else anyway.
  if (error && 'lang' in fields && /lang/i.test(error.message || '')){
    const { lang, ...rest } = fields; if (!Object.keys(rest).length) return false;
    ({ data, error } = await sb.from('profiles').update(rest).eq('id', S.user.id).select().single());
  }
  if (error){ toast(friendly(error)); return false; }
  S.profile = data; S.people[data.id] = data; return true;
}

// ---------- welcome, sign up and sign in ----------
const freshOb = () => ({ step:0, name:'', email:'', pass:'', phone:'', photo:null, fig:null, theme:null, rem:{ on:true, moment:'evening', slot:40 }, sub:null, ok:false, signedIn:false, err:'' });
let ob = freshOb();
function render(){
  if (!S.user || !S.profile || !S.profile.onboarded || S.profile.deactivated){ renderOb(); return; }
  applyAcc(S.profile.theme); renderApp();
  if (openThanksBox){ openThanksBox = false; compose('gratitude'); return; }
  maybeAnnounce();
}
function renderOb(){
  const a = $('#app'); applyAcc(ob.theme);
  const st = `<div class="steps">${[1,2,3,4,5].map(i=>`<i class="${ob.step>=i?'on':''}"></i>`).join('')}</div>`;
  const deact = S.profile && S.profile.deactivated;
  if (ob.step === 0){
    a.innerHTML = `<section class="welcome">${scene('shore')}<div class="wlang">${langPicker('rseg glass')}</div>${LOGO}<h1>${tr('A place for gratitude, Scripture and prayer')}</h1><p>${tr('Read today’s verse, give thanks with others and keep a private journal with God.')}</p>
    ${deact ? `<div class="row"><button class="btn" data-reactivate style="background:var(--purple);padding:14px 34px">${tr('Reactivate my profile')}</button></div><div class="row" style="gap:18px"><button class="linkbtn" data-signout style="color:#fffbe9">${tr('Sign out')}</button><button class="linkbtn" data-delacct style="color:#fffbe9">${tr('Delete account')}</button></div>`
            : `<div class="row"><button class="btn" data-go="1" style="background:var(--purple);padding:14px 34px">${tr('Get started')}</button></div><button class="linkbtn" data-signin style="color:#fffbe9;align-self:flex-start">${tr('I already have an account')}</button>`}</section>`;
    return;
  }
  if (ob.step === 1){
    a.innerHTML = `<section class="ob">${st}<h2>${tr('About you')}</h2><p>${tr('Your name shows on the prayers and thanks you share as yourself. We never ask about church or denomination.')}</p>
    <div class="field"><span>${tr('Language')}</span>${langPicker()}</div>
    <label class="field">${tr('Display name')}<input id="nm" maxlength="30" autocomplete="nickname" value="${esc(ob.name)}" placeholder="${tr('Your first name')}"></label>
    <label class="field">${tr('Email')}<input id="em" type="email" autocomplete="email" value="${esc(ob.email)}" placeholder="${tr('you@example.com')}"></label>
    <label class="field">${tr('Password')}<input id="pw" type="password" autocomplete="new-password" minlength="8" value="${esc(ob.pass)}" placeholder="${tr('At least 8 characters')}"></label>
    <label class="field"><span>${tr('Phone number')} <span class="small" style="font-weight:400">${tr('(optional)')}</span></span><input id="ph" type="tel" inputmode="tel" autocomplete="tel" value="${esc(ob.phone)}" placeholder="+44 7700 900123"></label>
    <div style="flex:1"></div><div class="row"><button class="btn ghost" data-go="0">${tr('Back')}</button><button class="btn" id="n1" style="flex:1">${tr('Continue')}</button></div></section>`;
    const b = $('#n1'), f = { nm:'name', em:'email', pw:'pass', ph:'phone' };
    const chk = () => b.disabled = !(ob.name.trim() && /.+@.+\..+/.test(ob.email.trim()) && ob.pass.length >= 8);
    Object.entries(f).forEach(([id,k]) => $('#'+id).oninput = e => { ob[k] = e.target.value; chk(); });
    chk(); b.onclick = () => { ob.step = 2; renderOb(); };
    return;
  }
  if (ob.step === 2){
    a.innerHTML = `<section class="ob">${st}<h2>${tr('Your picture')}</h2><p>${tr('Upload a photo, or choose a figure from Scripture.')}</p>
    <label class="btn soft" style="align-self:flex-start">${tr(ob.photo?'Change photo':'Upload a photo')}<input type="file" accept="image/*" id="phf" hidden></label>
    ${ob.photo?`<div class="row"><div class="av" style="width:72px"><img alt="${tr('Your photo')}" src="${ob.photo}"></div><span class="small">${tr('Your photo is selected.')}</span></div>`:''}
    <div class="grid4">${FIG.map((f,i)=>`<button class="pick ${ob.fig===i&&!ob.photo?'sel':''}" data-fig="${i}"><div class="av" style="background:${FIGCOL[i]}">${sym(f[1])}</div>${figName(i)}</button>`).join('')}</div>
    <div style="flex:1"></div><div class="row">${ob.signedIn?`<button class="btn ghost" data-signout>${tr('Sign out')}</button>`:`<button class="btn ghost" data-go="1">${tr('Back')}</button>`}<button class="btn" id="n2" style="flex:1" ${ob.photo||ob.fig!==null?'':'disabled'}>${tr('Continue')}</button></div></section>`;
    $('#phf').onchange = e => { const f = e.target.files[0]; if (f) photoData(f, u => { ob.photo = u; ob.fig = null; renderOb(); }); };
    $('#n2').onclick = () => { ob.step = 3; renderOb(); };
    return;
  }
  if (ob.step === 3){
    a.innerHTML = `<section class="ob">${st}<h2>${tr('Your ambience')}</h2><p>${tr('A soothing sound and a matching landscape that carries through the whole app. You can change it any time.')}</p>
    <div class="themes">${Object.keys(AMB).map(k=>`<button class="tcard ${ob.theme===k?'sel':''}" data-th="${k}" aria-label="${ambName(k)}">${scene(k)}<em>${ambNod(k)}</em><span>${ambName(k)}</span></button>`).join('')}</div>
    ${ob.theme?`<div class="player"><button class="play" data-preview aria-label="${tr('Preview sound')}">${ic(Snd.on?'pause':'play')}</button><div><b>${ambName(ob.theme)}</b><div class="small">${ambSnd(ob.theme)}. ${tr('Tap to preview.')}</div></div></div>`:''}
    <div class="row"><button class="btn ghost" data-go="2">${tr('Back')}</button><button class="btn" id="n3" style="flex:1" ${ob.theme?'':'disabled'}>${tr('Continue')}</button></div></section>`;
    $('#n3').onclick = () => { Snd.stop(); ob.step = 4; renderOb(); };
    return;
  }
  if (ob.step === 4){
    const r = ob.rem; vapidKey().catch(()=>{});
    a.innerHTML = `<section class="ob">${st}<h2>${tr('A daily nudge')}</h2><p>${tr('Pick a moment and we’ll send a gentle reminder to give thanks. You can change it or switch it off any time in Settings.')}</p>
    <div class="moments">${Object.entries(MOM).map(([k,m])=>`<button class="mo ${r.on&&r.moment===k?'sel':''}" data-obm="${k}">${MICON[k]}${tr(m.n)}<span>${fmtSlot(m.def)}</span></button>`).join('')}</div>
    ${r.on?remTimer(r,'obt'):`<p class="small">${tr('No reminder for now. Pick a moment above, or carry on without one.')}</p>`}
    <div style="flex:1"></div><div class="row"><button class="btn ghost" data-go="3">${tr('Back')}</button><button class="btn" id="n4" style="flex:1">${tr(r.on?'Turn on reminder':'Continue')}</button></div>
    ${r.on?`<button class="linkbtn" data-obnot style="align-self:center">${tr('Not now')}</button>`:''}</section>`;
    $('#n4').onclick = async () => {
      if (!ob.rem.on){ ob.step = 5; renderOb(); return; }
      const b = $('#n4'); busy(b, true, 'Turning on…'); const res = await enablePush(); busy(b, false);
      if (res.ok){ ob.sub = res.sub; ob.step = 5; renderOb(); toast(tr('All set. See you {when} at {time}', { when:tr(MOM[ob.rem.moment].w), time:fmtSlot(ob.rem.slot) })); }
      else if (res.why === 'denied'){ ob.rem.on = false; ob.step = 5; renderOb(); toast('Okay. You can turn it on later in Settings.'); }
      else { ob.step = 5; renderOb(); openSheet(`<h3>${tr('Reminder saved')}</h3><p>${tr(WHY[res.why])}</p><button class="btn" data-close style="width:100%">${tr('Got it')}</button>`); }
    };
    return;
  }
  if (ob.step === 5){
    a.innerHTML = `<section class="ob">${st}<h2>${tr('Our community')}</h2><p>${tr('A few things to know about how sharing works here.')}</p>
    <div class="rules"><div class="rule"><span class="ri">${ic('heart')}</span><div><b>${tr('Gratitude that stays')}</b><p>${tr('Your thanks stay on the Gratitude wall for everyone to see.')}</p></div></div><div class="rule"><span class="ri">${ic('hands')}</span><div><b>${tr('Prayers for 90 days')}</b><p>${tr('Prayer requests stay on the wall for 90 days, then disappear.')}</p></div></div><div class="rule"><span class="ri">${ic('lock')}</span><div><b>${tr('Your journal is yours')}</b><p>${tr('Only you can ever see your Journal.')}</p></div></div></div>
    <label class="check"><input type="checkbox" id="ok" ${ob.ok?'checked':''}>${tr('I accept the community rules, terms and privacy policy.')}</label>
    <p class="small" style="margin:0 0 0 34px"><a href="${legal('terms')}" target="_blank" rel="noopener">${tr('Community guidelines and terms')}</a> · <a href="${legal('privacy')}" target="_blank" rel="noopener">${tr('Privacy policy')}</a></p>
    ${ob.err?`<p class="err" role="alert">${esc(ob.err)}</p>${ob.signedIn?`<button class="linkbtn" data-signout style="align-self:flex-start">${tr('Sign out and start again')}</button>`:''}`:''}
    <div style="flex:1"></div><div class="row"><button class="btn ghost" data-go="4">${tr('Back')}</button><button class="btn" id="fin" style="flex:1" ${ob.ok?'':'disabled'}>${tr('Enter the app')}</button></div></section>`;
    $('#ok').onchange = e => { ob.ok = e.target.checked; $('#fin').disabled = !ob.ok; };
    $('#fin').onclick = finishSignup;
  }
}
async function finishSignup(){
  const b = $('#fin'); busy(b, true, 'Creating your space…'); ob.err = '';
  const choices = { photo:ob.photo, fig:ob.fig ?? 0, theme:ob.theme, onboarded:true, lang:getLang() };
  const remChoice = { enabled:ob.rem.on, moment:ob.rem.moment, slot:ob.rem.slot };
  try {
    if (!ob.signedIn){
      const { data, error } = await sb.auth.signUp({ email:ob.email.trim().toLowerCase(), password:ob.pass,
        options:{ data:{ name:ob.name.trim(), phone:ob.phone.trim(), lang:getLang() }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session){
        localStorage.setItem('gratitude-pending', JSON.stringify({ ...choices, rem:remChoice }));
        $('#app').innerHTML = `<section class="ob"><h2>${tr('Check your email')}</h2><p>${tr('We sent a link to {email}. Tap it to confirm your account, then come back and sign in.', { email:`<b>${esc(ob.email)}</b>` })}</p><div style="flex:1"></div><button class="btn" data-signin>${tr('Sign in')}</button></section>`;
        return;
      }
      S.user = data.session.user; S.phone = ob.phone.trim(); ob.signedIn = true;
      const { data:prof } = await sb.from('profiles').select('*').eq('id', S.user.id).single(); S.profile = prof;
    }
    if (!await saveProfile(choices)) throw new Error(tr('Could not save your profile'));
    S.rem = { ...remChoice }; await saveReminder(); if (ob.sub && ob.rem.on) await saveSub(ob.sub);
    const name = S.profile.name; ob = freshOb(); S.tab = 'home'; render(); toast(tr('Welcome, {name}', { name }));
  } catch (e) { ob.err = friendly(e); renderOb(); }
}
function signInSheet(){
  openSheet(`<h3>${tr('Welcome back')}</h3><form id="sif"><label class="field">${tr('Email')}<input id="sie" type="email" autocomplete="email" required></label>
  <label class="field" style="margin-top:10px">${tr('Password')}<input id="sip" type="password" autocomplete="current-password" required></label>
  <p class="err" id="sierr" role="alert"></p><button class="btn" id="sib" style="width:100%;margin-top:8px">${tr('Sign in')}</button></form>
  <button class="linkbtn" data-forgot style="margin-top:6px">${tr('Forgot your password?')}</button>`);
  $('#sif').onsubmit = async e => { e.preventDefault(); const b = $('#sib'); busy(b, true);
    const { data, error } = await sb.auth.signInWithPassword({ email:$('#sie').value.trim().toLowerCase(), password:$('#sip').value });
    busy(b, false); if (error){ $('#sierr').textContent = friendly(error); return; }
    closeSheet(); await afterSignIn(data.user); if (S.profile?.onboarded && !S.profile.deactivated) toast(tr('Welcome back, {name}', { name:S.profile.name })); };
}
function forgotSheet(){
  openSheet(`<h3>${tr('Reset your password')}</h3><p class="small">${tr('Type your email and we will send you a link to choose a new password.')}</p><label class="field">${tr('Email')}<input id="fe" type="email" autocomplete="email"></label><p class="err" id="ferr" role="alert"></p><button class="btn" id="fb" style="width:100%;margin-top:8px">${tr('Send link')}</button>`);
  $('#fb').onclick = async () => { const b = $('#fb'); busy(b, true);
    const { error } = await sb.auth.resetPasswordForEmail($('#fe').value.trim(), { redirectTo: location.origin + location.pathname });
    busy(b, false); if (error){ $('#ferr').textContent = friendly(error); return; }
    openSheet(`<h3>${tr('Check your email')}</h3><p>${tr('If that email has an account, a reset link is on its way.')}</p><button class="btn" data-close style="width:100%">${tr('Done')}</button>`); };
}
function newPasswordSheet(){
  openSheet(`<h3>${tr('Choose a new password')}</h3><label class="field">${tr('New password')}<input id="np" type="password" autocomplete="new-password" placeholder="${tr('At least 8 characters')}"></label><p class="err" id="nperr" role="alert"></p><button class="btn" id="npb" style="width:100%;margin-top:8px">${tr('Save password')}</button>`);
  $('#npb').onclick = async () => { const p = $('#np').value; if (p.length < 8){ $('#nperr').textContent = tr('Please use at least 8 characters.'); return; }
    const b = $('#npb'); busy(b, true); const { error } = await sb.auth.updateUser({ password:p }); busy(b, false);
    if (error){ $('#nperr').textContent = friendly(error); return; }
    S.recovering = false; closeSheet(); toast('Password updated'); history.replaceState(null, '', location.pathname); if (S.user) await afterSignIn(S.user); };
}
function photoData(file, cb){ const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'), s = 160; c.width = c.height = s; const x = c.getContext('2d'), m = Math.min(img.width, img.height); x.drawImage(img, (img.width-m)/2, (img.height-m)/2, m, m, 0, 0, s, s); cb(c.toDataURL('image/jpeg', .8)); }; img.src = r.result; }; r.readAsDataURL(file); }

// ---------- main app ----------
function renderApp(){
  const u = S.profile, t = today(); const tabs = [['journal',tr('Journal'),'book'],['home',tr('Home'),'home'],['prayer',tr('Prayer'),'hands']];
  const title = { home:t.month.charAt(0).toUpperCase()+t.month.slice(1)+' · '+t.theme, journal:tr('Journal'), prayer:tr('Prayer') }[S.tab];
  $('#app').innerHTML = `${navigator.onLine?'':`<div class="offline">${tr('You are offline. Changes will need a connection.')}</div>`}<header class="top"><b>${title}</b><button class="iconbtn" data-snd aria-label="${tr(Snd.on?'Pause ambience':'Play ambience')}">${ic(Snd.on?'pause':'note')}</button><button class="me" data-settings aria-label="${tr('Settings')}">${avatarHTML(u)}</button></header><main id="main"></main>${S.tab==='prayer'?`<button class="fab" data-compose="prayer">${ic('hands')}<span>${tr('Add a prayer')}</span></button>`:S.tab==='home'?`<button class="fab" data-compose="gratitude">${ic('hands')}<span>${tr('Give thanks')}</span></button>`:''}<nav class="tabs">${tabs.map(([k,l,i])=>`<button class="tab ${k==='home'?'home':''} ${S.tab===k?'on':''}" data-tab="${k}" aria-current="${S.tab===k?'page':'false'}">${k==='home'?`<span class="ring">${ic(i)}</span>`:ic(i)}${l}</button>`).join('')}</nav>`;
  ({ home:renderHome, journal:renderJournal, prayer:renderPrayer })[S.tab]();
}
const videoPlaying = () => [...document.querySelectorAll('#main video[controls]')].some(v => !v.paused && !v.ended);
async function refreshTab(){ if (S.tab === 'home'){ await loadFeed('gratitude'); if (S.tab==='home') renderHome(); } else if (S.tab === 'prayer'){ await loadFeed('prayer'); if (S.tab==='prayer') renderPrayer(); } }

async function loadFeed(kind){
  const { data, error } = await sb.rpc('get_feed', { p_kind:kind });
  if (error){ toast(friendly(error)); return; }
  const need = [...new Set(data.map(p=>p.author).filter(id => id && !S.people[id]))];
  if (need.length){ const { data:ppl } = await sb.from('profiles').select('id,name,photo,fig').in('id', need); (ppl||[]).forEach(p => S.people[p.id] = p); }
  S.feeds[kind] = data.map(p => ({ ...p, ts:new Date(p.created_at).getTime() }));
}
async function loadVerse(){
  const d = new Date(), key = 'gratitude-verse2-' + dkey(d);
  const cached = localStorage.getItem(key); if (cached){ S.verse = JSON.parse(cached); return; }
  const { data } = await sb.from('verses').select('*').eq('month', d.getMonth()+1).eq('day', d.getDate()).maybeSingle();
  if (data){ S.verse = data; Object.keys(localStorage).filter(k=>k.startsWith('gratitude-verse2-')).forEach(k=>localStorage.removeItem(k)); localStorage.setItem(key, JSON.stringify(data)); }
}
const TEAM_LOGO = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="#7d4aa8"/><g stroke="#f6c86a" stroke-width="4" stroke-linecap="round">'+Array.from({length:7},(_,i)=>{const a=Math.PI*(1+(i+.5)/7);return `<line x1="${50+Math.cos(a)*27}" y1="${56+Math.sin(a)*27}" x2="${50+Math.cos(a)*36}" y2="${56+Math.sin(a)*36}"/>`;}).join('')+'</g><path d="M50 78V46c0-7-2.5-12-6-14.5-3.5 4.5-6 11-6 18v9l-7 7M50 78V46c0-7 2.5-12 6-14.5 3.5 4.5 6 11 6 18v9l7 7" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const teamName = () => `<span class="teamname">${tr('Our team')}${ic('hands')}</span>`;
const mediaURL = path => sb.storage.from('team-media').getPublicUrl(path).data.publicUrl;
function mediaHTML(p){
  if (!p.media_path) return '';
  const src = esc(mediaURL(p.media_path));
  if (/\.gif$/.test(p.media_path)) return `<div class="pmedia"><img src="${src}" alt="" loading="lazy"></div>`;
  if (p.media_kind === 'gif') return `<div class="pmedia"><video src="${src}" autoplay muted loop playsinline preload="auto" aria-hidden="true"></video></div>`;
  return `<div class="pmedia"><video src="${src}#t=0.1" controls playsinline preload="metadata"></video></div>`;
}
function postHTML(p, kind){
  const team = p.team === true;
  const person = team ? null : p.anon ? { anon:true } : (S.people[p.author] || {});
  const who = team ? teamName() : p.anon ? tr(p.mine ? 'Anonymous (you)' : 'Anonymous') : esc(person.name || tr('Member'));
  const left = kind==='prayer' ? `<span class="left">${(d=>d>1?tr('{n} days left', { n:d }):tr('1 day left'))(Math.ceil((p.ts+PRAY_MS-now())/(24*H)))}</span>` : '';
  const acts = kind==='prayer'
    ? `<div class="acts"><button class="react pray ${p.reacted?'on':''}" data-react="${p.id}" data-kind="prayer" aria-pressed="${p.reacted}">${ic('hands')}${tr('{n} prayed', { n:p.reactions })}</button></div>`
    : '';
  // Gratitude: a heart (no count) in the top row, left of the ••• button, so there's no extra bottom row.
  const heart = kind==='prayer' ? '' : `<button class="react heart ${p.reacted?'on':''}" data-react="${p.id}" data-kind="gratitude" aria-pressed="${p.reacted}" aria-label="${tr('Send a heart')}">${ic('heart', p.reacted)}</button>`;
  // Own posts have no ••• button: keep an empty space there so the heart lines up with every other post.
  const more = p.mine ? (kind==='prayer' ? '' : '<span class="more" aria-hidden="true"></span>') : `<button class="more" data-more="${p.id}" data-kind="${kind}"${team?' data-team="1"':''} aria-label="${tr('More options')}">${DOTS}</button>`;
  return `<article class="post${team?' team':''}"><div class="who">${team?`<div class="av teamav">${TEAM_LOGO}</div>`:avatarHTML(person)}<div><b>${who}</b><small>${ago(p.ts)}</small></div>${left}${heart}${more}</div><p>${esc(p.text)}</p>${mediaHTML(p)}${acts}</article>`;
}
// ---------- report a post, hide a member (Google Play asks for both) ----------
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
const FLAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
const HIDE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>';
const REASONS = [['unkind','Unkind or offensive'],['spam','Spam or advertising'],['offtopic','Not about gratitude or prayer'],['danger','Someone may be in danger'],['other','Something else']];
const legal = page => `${page}.html?lang=${getLang()}`;
function postMenu(id, kind, team){
  openSheet(`<h3>${tr(kind === 'prayer' ? 'This prayer' : 'This post')}</h3><div class="set"><button data-report="${id}" data-kind="${kind}"><span class="row" style="gap:10px">${FLAG}${tr('Report this post')}</span></button>${team ? '' : `<button data-hide="${id}" data-kind="${kind}"><span class="row" style="gap:10px">${HIDE}${tr('Hide posts from this member')}</span></button>`}</div><button class="btn ghost" data-close style="width:100%">${tr('Cancel')}</button>`);
}
function reportSheet(id, kind){
  openSheet(`<h3>${tr('Report this post')}</h3><p class="small">${tr('Why are you reporting it? Our team will look at it. The member is not told who reported it.')}</p>
  <div class="reasons" role="radiogroup">${REASONS.map(([k,l])=>`<label class="check"><input type="radio" name="rr" value="${k}">${tr(l)}</label>`).join('')}</div>
  <label class="field" style="margin-top:10px"><span>${tr('Anything else we should know?')} <span class="small" style="font-weight:400">${tr('(optional)')}</span></span><textarea id="rn" maxlength="200" rows="2" style="min-height:70px"></textarea></label>
  <p class="small">${tr('If someone is in immediate danger, please call your local emergency number.')}</p>
  <div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" id="rsend" style="flex:1" disabled>${tr('Send report')}</button></div>`);
  document.querySelectorAll('[name=rr]').forEach(r => r.onchange = () => $('#rsend').disabled = false);
  $('#rsend').onclick = async () => { const b = $('#rsend'), reason = document.querySelector('[name=rr]:checked')?.value; if (!reason) return; busy(b, true);
    const { error } = await sb.rpc('report_post', { p_post:+id, p_reason:reason, p_note:$('#rn').value.trim() }); busy(b, false);
    if (error){ toast(friendly(error)); return; }
    dropPosts(kind, p => p.id === +id); closeSheet(); toast('Thank you. Our team will look at it. The post is now hidden for you.'); };
}
function hideSheet(id, kind){
  openSheet(`<h3>${tr('Hide posts from this member?')}</h3><p>${tr('You won’t see their gratitude or prayers any more, including anonymous ones. They won’t be told. You can undo this in Settings.')}</p><div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" data-dohide="${id}" data-kind="${kind}" style="flex:1">${tr('Hide their posts')}</button></div>`);
}
async function doHide(id, kind, btn){
  busy(btn, true); const { error } = await sb.rpc('block_author', { p_post:+id }); busy(btn, false);
  if (error){ toast(friendly(error)); return; }
  closeSheet(); S.feeds = { gratitude:null, prayer:null }; await refreshTab(); toast('Done. You won’t see their posts any more.');
}
function dropPosts(kind, fn){ if (S.feeds[kind]) S.feeds[kind] = S.feeds[kind].filter(p => !fn(p)); if (S.tab === 'home' && kind === 'gratitude') renderHome(); if (S.tab === 'prayer' && kind === 'prayer') renderPrayer(); }
async function hiddenSheet(){
  openSheet(`<h3>${tr('Hidden members')}</h3><p class="small">${tr('Loading…')}</p>`);
  const { data, error } = await sb.rpc('my_blocks'); if ($('#sheet').hidden) return;
  if (error){ openSheet(`<h3>${tr('Hidden members')}</h3><p>${esc(friendly(error))}</p><button class="btn" data-close style="width:100%">${tr('Close')}</button>`); return; }
  openSheet(`<h3>${tr('Hidden members')}</h3>${data.length ? `<p class="small">${tr('You don’t see posts from these members.')}</p><div class="set">${data.map(b=>`<div><span class="row" style="gap:10px;flex-wrap:nowrap"><span style="width:32px;flex:none">${avatarHTML(b.name ? b : { anon:true })}</span><span>${b.name ? esc(b.name) : tr('A member who posted anonymously')}</span></span><button class="linkbtn" data-unhide="${b.id}" style="white-space:nowrap;flex:none">${tr('Show again')}</button></div>`).join('')}</div>` : `<p>${tr('You haven’t hidden anyone.')}</p>`}<button class="btn" data-close style="width:100%">${tr('Done')}</button>`);
}
async function unhide(id){ const { error } = await sb.rpc('unblock', { p_id:+id }); if (error){ toast(friendly(error)); return; } S.feeds = { gratitude:null, prayer:null }; toast('Their posts will show again'); hiddenSheet(); }
function deleteSheet(){
  openSheet(`<h3>${tr('Delete your account?')}</h3><p>${tr('This deletes your profile, your gratitude and prayer posts, your personal prayer requests and your whole Journal for good. It can’t be undone.')}</p><p class="small">${tr('Only need a break? You can deactivate your profile instead and come back later.')} ${tr('Want to keep your Journal? Export it first.')}</p>
  <label class="field">${tr('Type your password to confirm')}<input id="dpw" type="password" autocomplete="current-password"></label><p class="err" id="derr" role="alert"></p>
  <div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" id="dgo" style="flex:1;background:#c0392b">${tr('Delete my account')}</button></div>`);
  $('#dgo').onclick = async () => { const pw = $('#dpw').value, b = $('#dgo'); if (!pw){ $('#derr').textContent = tr('Please type your password.'); return; }
    busy(b, true, 'Deleting…');
    const { error:e1 } = await sb.auth.signInWithPassword({ email:S.user.email, password:pw });
    if (e1){ busy(b, false); $('#derr').textContent = friendly(e1); return; }
    const ds = await deviceSub(); if (ds) await sb.rpc('remove_push_sub', { p_endpoint:ds.endpoint }).catch(()=>{});
    const { error } = await sb.rpc('delete_my_account');
    if (error){ busy(b, false); $('#derr').textContent = friendly(error); return; }
    Snd.stop(); await sb.auth.signOut({ scope:'local' }).catch(()=>{});
    Object.keys(localStorage).filter(k => k.startsWith('gratitude-') && k !== LKEY).forEach(k => localStorage.removeItem(k));
    S.user = null; S.profile = null; S.people = {}; S.feeds = { gratitude:null, prayer:null }; S.journal = {}; annShown = false; ob = freshOb();
    closeSheet(); render(); openSheet(`<h3>${tr('Your account has been deleted')}</h3><p>${tr('Thank you for the gratitude you shared here. God bless you.')}</p><button class="btn" data-close style="width:100%">${tr('Close')}</button>`); };
}

// ---------- hearts for the verse of the day (one per member, can't be taken back) ----------
let vh = { day:null, hearts:0, mine:false, loaded:false };
function heartBtn(){ return `<button class="btn soft vheart ${vh.mine?'on':''}" data-vheart aria-pressed="${vh.mine}" aria-label="${tr('Love this verse')}">${ic('heart', vh.mine)}<span>${vh.loaded ? vh.hearts : ''}</span></button>`; }
async function loadHearts(){
  const day = dkey(new Date()); if (vh.day !== day) vh = { day, hearts:0, mine:false, loaded:false };
  const { data, error } = await sb.rpc('verse_hearts_for', { p_day:day }); if (error || !data || !data[0]) return;
  vh.hearts = data[0].hearts; vh.mine = data[0].mine; vh.loaded = true;
  const b = document.querySelector('[data-vheart]'); if (b) b.outerHTML = heartBtn();
}
async function heartVerse(){
  if (vh.mine){ toast('You love this verse. Thank you'); return; }
  vh.mine = true; vh.hearts += 1; const b = document.querySelector('[data-vheart]'); if (b) b.outerHTML = heartBtn();
  const { error } = await sb.rpc('heart_verse', { p_day:vh.day || dkey(new Date()) });
  if (error){ vh.mine = false; vh.hearts -= 1; const b2 = document.querySelector('[data-vheart]'); if (b2) b2.outerHTML = heartBtn(); toast(friendly(error)); }
}
// Today's verse in the member's language (English if a translation is missing).
function VL(v){ if (!v) return null; const l = getLang();
  if (l !== 'en' && v['text_'+l]) return { text:v['text_'+l], reference:v['reference_'+l] || refFor(v.reference), reflection:v['reflection_'+l] || '', bible:BIBLE[l] };
  return { text:v.text, reference:v.reference, reflection:v.reflection, bible:BIBLE.en }; }
async function renderHome(){
  const t = today(), v = VL(S.verse);
  const qcls = v && v.text.length > 260 ? 'xlong' : v && v.text.length > 150 ? 'long' : '';
  const feed = S.feeds.gratitude;
  $('#main').innerHTML = `<div class="hero">${scene(S.profile.theme)}<div class="in"><small>${tr('Theme of the month · {month}', { month:t.month })}</small><h1>${t.theme}</h1></div></div>
  <section class="verse">
  <div class="ref">${tr('Verse for {date}', { date:dayMonth(t.d) })}${v?' · '+esc(v.reference):''}</div>
  ${v?`<q class="serif ${qcls}" lang="${getLang()}">${esc(v.text)}</q><div class="note">${esc(v.reflection)}</div>`:`<q class="serif">${tr('Loading today’s verse…')}</q>`}
  <div class="vacts"><button class="btn soft" data-share>${ic('share')} ${tr('Share')}</button><button class="btn soft" data-journal>${ic('book')} ${tr('Journal')}</button>${heartBtn()}</div></section>
  <div class="sec"><h2>${tr('Gratitude wall')}</h2></div>
  <div id="feed">${feed===null?`<p class="empty">${tr('Loading…')}</p>`:feed.length?feed.map(p=>postHTML(p,'gratitude')).join(''):`<p class="empty">${tr('Be the first to give thanks. Tap “Give thanks” below.')}</p>`}</div>
  <p class="small" style="text-align:center;margin-top:18px">${tr('Scripture: {bible} (public domain)', { bible:(v||{}).bible || BIBLE[getLang()] })}</p>`;
  if (!v) loadVerse().then(() => { if (S.tab==='home' && S.verse) renderHome(); });
  loadHearts();
  if (feed === null) loadFeed('gratitude').then(() => { if (S.tab==='home' && S.feeds.gratitude) renderHome(); });
}
async function renderPrayer(){
  const all = S.feeds.prayer; const live = (all||[]).filter(p => p.ts > now()-PRAY_MS && !(P.prayFilter && p.reacted));
  $('#main').innerHTML = `<div class="wa"><div class="wtop"><div class="iconbtn" style="background:#25d366;color:#fff;flex:none">${ic('wa')}</div><div style="flex:1"><b>${tr('Need someone to pray with you?')}</b><p class="small">${tr('Ask for personal prayer and our team will contact you.')}</p></div></div><button class="btn" data-personal style="width:100%;background:var(--purple)">${tr('Request personal prayer')}</button></div>
  <div class="sec" style="margin-bottom:0"><h2>${tr('Prayer wall')}</h2></div>
  <label class="pf"><input type="checkbox" data-pf ${P.prayFilter?'checked':''}><span>${tr('Hide prayers I’ve already prayed for')}</span></label>
  ${all===null?`<p class="empty">${tr('Loading…')}</p>`:live.length?live.map(p=>postHTML(p,'prayer')).join(''):`<p class="empty">${tr('No requests right now. Tap “Add a prayer” to ask for prayer.')}</p>`}`;
  if (all === null) loadFeed('prayer').then(() => { if (S.tab==='prayer' && S.feeds.prayer) renderPrayer(); });
}

// ---------- journal (private, saved to the account) ----------
let jView='today', jDay=null, jCal=null, jSel=-1, jQ='', jList=null;
const blank = () => ({ text:'', stickers:[], loaded:true });
async function loadDay(k){
  if (S.journal[k]?.loaded) return S.journal[k];
  const { data, error } = await sb.from('journal_entries').select('text,stickers').eq('day', k).maybeSingle();
  if (error){ toast(friendly(error)); return null; }
  S.journal[k] = data ? { text:data.text, stickers:data.stickers||[], loaded:true } : blank(); return S.journal[k];
}
let saveTimer = null;
function queueSave(k, quick){
  const el = $('#saved'); if (el) el.textContent = tr('Saving…');
  clearTimeout(saveTimer); saveTimer = setTimeout(() => saveDay(k), quick ? 50 : 800);
}
async function saveDay(k){
  const e = S.journal[k]; if (!e) return;
  const { error } = await sb.from('journal_entries').upsert({ user_id:S.user.id, day:k, text:e.text, stickers:e.stickers, updated_at:new Date().toISOString() });
  const el = $('#saved'); if (el) el.textContent = tr(error ? 'Not saved yet. Check your connection.' : 'Saved to your account');
  if (error) e.dirty = true; else { e.dirty = false; jList = null; }
}
window.addEventListener('online', () => { Object.entries(S.journal).forEach(([k,e]) => e.dirty && saveDay(k)); if (S.profile) render(); });
window.addEventListener('offline', () => { if (S.profile) render(); });
function renderJournal(){
  const tk = dkey(new Date());
  $('#main').innerHTML = `<div class="seg" role="tablist"><button class="${jView==='today'?'on':''}" data-jv="today">${tr(jDay&&jDay!==tk?'Page':'Today')}</button><button class="${jView==='hist'?'on':''}" data-jv="hist">${tr('History')}</button></div><div id="jb"><p class="empty">${tr('Opening your journal…')}</p></div><p class="small" style="text-align:center;margin-top:16px">${ic('lock').replace('<svg','<svg style="width:14px;height:14px;vertical-align:-2px"')} ${tr('Private: only you can see your Journal.')}</p>`;
  if (jView === 'today') pageView(jDay || tk); else histView();
}
const fmtD = d => capFirst(d.toLocaleDateString(locale(), { weekday:'long', day:'numeric', month:'long' }));
async function pageView(k){
  jDay = k; const e = await loadDay(k); if (!e || S.tab !== 'journal' || jDay !== k || !$('#jb')) return;
  const d = parseKey(k), isT = k === dkey(new Date());
  $('#jb').innerHTML = `<div class="jhead"><h2>${fmtD(d)}</h2>${isT?'':`<button class="btn soft" data-jtoday>${ic('back')} ${tr('Today')}</button>`}</div><div class="page" id="pg">
  <textarea id="jt" aria-label="${tr('Journal entry')}" placeholder="${tr('Write freely what is in your heart today…')}">${esc(e.text)}</textarea>
  ${e.stickers.map((s,i)=>`<div class="stk ${s.w?'word':''} ${jSel===i?'sel':''}" data-si="${i}" style="left:${s.x}%;top:${s.y}px">${s.w?esc(s.w):stkSVG(s.k)}</div>`).join('')}</div>
  <div class="duo"><button class="btn soft" data-jshare>${ic('share')} ${tr('Share via…')}</button><button class="btn soft" data-export>${ic('book')} ${tr('Export journal')}</button></div>
  <div class="row" style="justify-content:space-between;margin-top:10px"><span class="small" id="saved">${tr(e.dirty?'Not saved yet. Check your connection.':'Saved to your account')}</span>${jSel>-1?`<button class="btn soft" data-unstk>${tr('Remove sticker')}</button>`:`<span class="small">${tr('Tap a sticker on the page, then drag it to move')}</span>`}</div>
  <div class="stkbar">${STK.map(([s])=>`<button data-stk="${s}" aria-label="${tr('Sticker')}">${stkSVG(s)}</button>`).join('')}${WORDS.map(w=>`<button class="w" data-stkw="${esc(wordName(w))}">${esc(wordName(w))}</button>`).join('')}</div>`;
  const ta = $('#jt'), grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; grow(); ta.oninput = () => { e.text = ta.value.slice(0, 20000); grow(); queueSave(k); };
  dragStickers(k); if (!jList && !jPrefetch) prefetchJournal();
}
function dragStickers(k){
  // A sticker stays put while you scroll. Tap it first to select it, then drag it to move it.
  const pg = $('#pg'); pg.querySelectorAll('.stk').forEach(el => { let sx, sy, ox, oy, moved; const i = +el.dataset.si, sel = jSel === i;
    el.onpointerdown = ev => { const s = S.journal[k].stickers[i]; sx = ev.clientX; sy = ev.clientY; ox = s.x; oy = s.y; moved = false;
      if (sel){ el.setPointerCapture(ev.pointerId);
        el.onpointermove = m => { const dx = m.clientX-sx, dy = m.clientY-sy; if (Math.abs(dx)+Math.abs(dy) > 4) moved = true; s.x = Math.min(85, Math.max(0, ox+dx/pg.clientWidth*100)); s.y = Math.min(pg.clientHeight-60, Math.max(0, oy+dy)); el.style.left = s.x+'%'; el.style.top = s.y+'px'; }; }
      else el.onpointermove = m => { if (Math.abs(m.clientX-sx)+Math.abs(m.clientY-sy) > 8) moved = true; };
      el.onpointerup = () => { el.onpointermove = null; if (moved){ if (sel) queueSave(k, true); } else { jSel = sel ? -1 : i; pageView(k); } };
      el.onpointercancel = () => { el.onpointermove = null; }; }; });
}
async function loadList(){
  if (jList) return jList;
  const { data, error } = await sb.from('journal_entries').select('day,text,stickers').order('day', { ascending:false });
  if (error){ toast(friendly(error)); return []; }
  jList = data.filter(e => e.text.trim() || (e.stickers||[]).length); return jList;
}
async function histView(){
  const list = await loadList(); if (S.tab !== 'journal' || jView !== 'hist' || !$('#jb')) return;
  const d = jCal || new Date(new Date().getFullYear(), new Date().getMonth(), 1); jCal = d;
  const y = d.getFullYear(), mo = d.getMonth(), first = (new Date(y,mo,1).getDay()+6)%7, n = new Date(y,mo+1,0).getDate(), tk = dkey(new Date());
  const days = new Set(list.map(e => e.day));
  const shown = list.filter(e => !jQ || e.text.toLowerCase().includes(jQ.toLowerCase()));
  $('#jb').innerHTML = `<div class="row" style="justify-content:space-between"><button class="iconbtn" data-cal="-1" aria-label="${tr('Previous month')}">${ic('back')}</button><b class="serif" style="font-size:22px">${capFirst(monthName(mo))} ${y}</b><button class="iconbtn" data-cal="1" aria-label="${tr('Next month')}">${ic('fwd')}</button></div>
  <div class="cal">${[0,1,2,3,4,5,6].map(i=>`<div class="h">${capFirst(new Date(2024,0,1+i).toLocaleDateString(locale(),{weekday:'narrow'}))}</div>`).join('')}${'<span></span>'.repeat(first)}${Array.from({length:n},(_,i)=>{const k=`${y}-${pad(mo+1)}-${pad(i+1)}`;return `<button class="${days.has(k)?'has':''} ${k===tk?'today':''}" data-day="${k}" ${k>tk?'disabled':''}>${i+1}</button>`}).join('')}</div>
  <label class="field" style="margin:18px 0 10px">${tr('Search your journal')}<input type="search" id="jq" value="${esc(jQ)}" placeholder="${tr('A word or a name')}"></label>
  ${shown.length?shown.map(e=>`<button class="entry" data-day="${e.day}"><b>${capFirst(parseKey(e.day).toLocaleDateString(locale(),{weekday:'short',day:'numeric',month:'long',year:'numeric'}))}</b><span>${esc(e.text)||tr('Stickers only')}</span></button>`).join(''):`<p class="empty">${tr('No entries yet. Your pages will gather here.')}</p>`}`;
  const q = $('#jq'); q.oninput = () => { jQ = q.value; const p = q.selectionStart; histView().then(() => { const n2 = $('#jq'); if (n2){ n2.focus(); n2.setSelectionRange(p,p); } }); };
}
// Android (Chrome and the installed app) only allows sharing right after a tap, so anything slow is prepared before the tap.
function saveFile(blob, name, msg){ const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; a.style.display = 'none'; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 60000); toast(msg); }
function copyText(txt){ if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(()=>toast('Copied, ready to paste'), ()=>toast('Copy is blocked here')); else toast('Sharing is not available on this browser'); }
function shareFile(file, text, savedMsg){
  if (navigator.share && navigator.canShare && navigator.canShare({ files:[file] })){
    navigator.share(text ? { files:[file], text } : { files:[file] }).catch(err => { if (err?.name !== 'AbortError') saveFile(file, file.name, savedMsg); });
  } else saveFile(file, file.name, savedMsg);
}
function journalText(list){
  const byDay = new Map(list.map(e => [e.day, e.text]));
  for (const [k, e] of Object.entries(S.journal)) if (e && (e.loaded || e.dirty || (e.text||'').trim())) byDay.set(k, e.text || '');
  return [...byDay.entries()].filter(([,t]) => (t||'').trim()).sort((a,b) => a[0] < b[0] ? -1 : 1)
    .map(([k,t]) => `${capFirst(parseKey(k).toLocaleDateString(locale(),{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}\n${t.trim()}`).join('\n\n') || tr('(Your journal is empty)');
}
let jPrefetch = null;
function prefetchJournal(){ jList = null; jPrefetch = loadList(); }
async function exportJournal(){
  const make = list => new File([tr('My {app} journal', { app:APP }) + `\n\n` + journalText(list)], `my-journal-${dkey(new Date())}.txt`, { type:'text/plain' });
  if (jList){ shareFile(make(jList), '', 'Your journal was downloaded as a text file'); return; }
  const list = await (jPrefetch || loadList()); shareFile(make(list), '', 'Your journal was downloaded as a text file');
}

// ---------- composing ----------
function compose(kind){
  const t = today(), isP = kind === 'prayer', team = S.isTeam;
  const teamBits = team ? `<div class="clip" id="clip"><input type="file" id="cf" accept="video/*,image/gif" hidden><button class="btn soft" id="cadd" type="button">${ic('plus')} ${tr('Add a video or GIF')}</button><p class="small">${tr('Up to 30 seconds. Big clips are made smaller for you (5 MB at most).')}</p></div>` : `<label class="toggle">${tr('Post anonymously')}<input type="checkbox" id="an"></label>`;
  openSheet(`<h3>${tr(isP?'Add a prayer':'Give thanks')}</h3>${team?`<p class="asteam">${tr('Posting as')} ${teamName()}</p>`:''}<p class="small" style="margin:0 0 10px">${isP?tr('Your request stays on the wall for 90 days.'):`${tr('{month}’s theme is {theme}.', { month:getLang()==='en' ? capFirst(t.month) : t.month, theme:t.theme })} ${t.prompt}`}</p><textarea id="ct" maxlength="400" placeholder="${tr(isP?'What can we pray for?':'I am grateful for…')}"></textarea><div class="count" id="cc">0 / ${LIMIT}</div>${teamBits}<p class="err" id="cerr" role="alert"></p><div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" id="cs" style="flex:1" disabled>${tr(isP?'Post prayer':'Share gratitude')}</button></div>`);
  const ta = $('#ct'), cc = $('#cc'), b = $('#cs'), err = $('#cerr');
  let clip = null, clipBusy = false; // clip: what prepareClip gave back
  const check = () => { const n = ta.value.length; cc.textContent = n+' / '+LIMIT; cc.classList.toggle('over', n > LIMIT); b.disabled = !ta.value.trim() || n > LIMIT || clipBusy; };
  ta.oninput = check;
  if (team){
    const box = $('#clip'), inp = $('#cf');
    const showAdd = () => { box.innerHTML = ''; box.append(inp); box.insertAdjacentHTML('beforeend', `<button class="btn soft" id="cadd" type="button">${ic('plus')} ${tr('Add a video or GIF')}</button><p class="small">${tr('Up to 30 seconds. Big clips are made smaller for you (5 MB at most).')}</p>`); $('#cadd').onclick = () => inp.click(); };
    $('#cadd').onclick = () => inp.click();
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return; err.textContent = '';
      clip = null; clipBusy = true; check();
      box.innerHTML = `<p class="small" id="cprog">${tr('Getting your clip ready…')}</p>`; box.prepend(inp);
      try {
        clip = await prepareClip(f, pc => { const el = $('#cprog'); if (el) el.textContent = tr('Getting your clip ready…') + ' ' + pc + '%'; });
        const url = clip.blob ? URL.createObjectURL(clip.blob) : clip.el.src;
        const view = clip.ext === 'gif' ? `<img src="${url}" alt="">` : `<video src="${url}" ${clip.kind==='gif'?'autoplay loop':'controls'} muted playsinline></video>`;
        const info = clip.needsShrink ? tr('{s} seconds · it will be made smaller when you share (keep this screen open)', { s:Math.round(clip.secs) })
          : (clip.secs ? tr('{s} seconds', { s:Math.round(clip.secs) }) + ' · ' : '') + sizeMB(clip.blob.size) + ' MB';
        box.innerHTML = `<div class="pmedia">${view}</div><div class="row" style="justify-content:space-between"><span class="small">${info}</span><button class="btn ghost" id="crm" type="button">${tr('Remove clip')}</button></div>`; box.prepend(inp);
        $('#crm').onclick = () => { clip = null; inp.value = ''; showAdd(); };
      } catch(e){ console.error(e); clip = null; inp.value = ''; showAdd(); err.textContent = e.friendly ? tr(e.message) : tr('This clip could not be used. Please try another one.'); }
      clipBusy = false; check();
    };
  }
  b.onclick = async () => {
    err.textContent = '';
    let ready = clip;
    if (clip && clip.needsShrink){
      // Started straight from the tap so the sound can be kept.
      const job = shrinkVideo(clip, pc => { b.textContent = tr('Making the clip smaller… {n}%', { n:pc }); });
      b.disabled = true; b.textContent = tr('Making the clip smaller… {n}%', { n:0 });
      try { ready = await job; } catch(e){ console.error(e); b.textContent = tr(isP?'Post prayer':'Share gratitude'); check(); err.textContent = e.friendly ? tr(e.message) : tr('This clip could not be used. Please try another one.'); return; }
      clip = ready;
    }
    busy(b, true, ready ? 'Uploading…' : 'Sharing…');
    const row = { kind, text:ta.value.trim(), anon:team ? false : $('#an').checked, user_id:S.user.id };
    if (ready){
      const name = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)) + '.' + ready.ext;
      const up = await sb.storage.from('team-media').upload(name, ready.blob, { contentType:ready.type, cacheControl:'31536000', upsert:false });
      if (up.error){ busy(b, false); err.textContent = /exceed|size|large/i.test(up.error.message || '') ? tr('The clip is still bigger than 5 MB. Please choose a shorter clip.') : /policy|security|row-level/i.test(up.error.message || '') ? tr('Videos can’t be added right now: storage is almost full, or this account is not our team account.') : friendly(up.error); return; }
      row.media_path = name; row.media_kind = ready.kind;
    }
    const { error } = await sb.from('posts').insert(row);
    if (error){ if (row.media_path) sb.storage.from('team-media').remove([row.media_path]).catch(()=>{}); busy(b, false); err.textContent = friendly(error); return; }
    closeSheet(); await loadFeed(kind); render(); toast(isP ? 'Your request is on the wall for 90 days' : 'Thank you for sharing'); };
}
async function react(id, kind, btn){
  const p = (S.feeds[kind]||[]).find(x => x.id == id); if (!p) return;
  // a prayer or a heart can't be taken back
  if (p.reacted){ toast(kind==='prayer' ? 'You have prayed for this. Thank you' : 'You have sent a heart to this post'); return; }
  // Gratitude: change just the heart, so team videos on the wall don't reload.
  const show = () => { if (kind==='prayer'){ renderPrayer(); return; }
    if (btn && btn.isConnected){ btn.classList.toggle('on', p.reacted); btn.setAttribute('aria-pressed', p.reacted); btn.innerHTML = ic('heart', p.reacted); } else renderHome(); };
  p.reacted = true; p.reactions += 1; show();
  toast(kind==='prayer' ? 'Thank you for praying' : 'Heart sent');
  const { error } = await sb.from('reactions').insert({ post_id:p.id, user_id:S.user.id });
  if (error && !/duplicate/i.test(error.message)){ p.reacted = false; p.reactions -= 1; show(); toast(friendly(error)); }
}
function personal(){
  openSheet(`<h3>${tr('Personal prayer')}</h3><p class="small" style="margin:0 0 12px">${tr('Our team reads every request and will contact you on WhatsApp, usually within 48 hours.')}</p>
  <label class="field">${tr('Your name')}<input id="pn" maxlength="60" value="${esc(S.profile.name)}"></label>
  <label class="field" style="margin-top:10px">${tr('WhatsApp number')}<input id="pw" type="tel" inputmode="tel" maxlength="30" value="${esc(S.phone)}" placeholder="+44 7700 900123"></label>
  <label class="field" style="margin-top:10px">${tr('What would you like prayer for?')}<textarea id="pm" style="min-height:90px" maxlength="${LIMIT}"></textarea></label>
  <label class="field" style="margin-top:10px">${tr('Best time to contact you')}<select id="pt">${['Any time','Morning','Afternoon','Evening'].map(o=>`<option value="${o}">${tr(o)}</option>`).join('')}</select></label>
  <label class="check" style="margin:14px 0"><input type="checkbox" id="pc">${tr('I agree to be contacted on WhatsApp. My number is deleted once my request is closed.')}</label>
  <p class="err" id="perr" role="alert"></p><div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" id="ps" style="flex:1" disabled>${tr('Send request')}</button></div>`);
  const chk = () => $('#ps').disabled = !($('#pc').checked && $('#pw').value.replace(/\D/g,'').length >= 8 && $('#pm').value.trim() && $('#pn').value.trim());
  ['pc','pw','pm','pn'].forEach(i => $('#'+i).oninput = $('#'+i).onchange = chk);
  $('#ps').onclick = async () => { const b = $('#ps'); busy(b, true, 'Sending…'); const name = $('#pn').value.trim();
    const { error } = await sb.from('personal_prayers').insert({ name, whatsapp:$('#pw').value.trim(), message:$('#pm').value.trim(), best_time:$('#pt').value + (getLang() !== 'en' ? ' (' + LANGS.find(l => l[0] === getLang())[1] + ')' : ''), user_id:S.user.id });
    if (error){ busy(b, false); $('#perr').textContent = friendly(error); return; }
    openSheet(`<h3>${tr('Request received')}</h3><p>${tr('Thank you, {name}. Our team has your request and will contact you on WhatsApp, usually within 48 hours.', { name:esc(name) })}</p><button class="btn" data-close style="width:100%">${tr('Done')}</button>`); };
}

// ---------- share today's verse as a picture ----------
const SHORT = { 'World English Bible':'WEB', 'Reina-Valera 1909':'RV 1909', 'Louis Segond 1910':'LSG 1910' };
function shareText(){ const t = today(), v = VL(S.verse), m = capFirst(t.month); return v ? `${m}: ${t.theme}\n“${v.text}”\n${v.reference} (${SHORT[v.bible]})` : `${m}: ${t.theme}`; }
function share(){
  const t = today(), v = VL(S.verse) || { text:'', reference:'' }; const txt = shareText();
  openSheet(`<h3>${tr('Share today’s verse')}</h3><div class="sharecard">${scene(S.profile.theme)}<div class="in"><small style="font-weight:700">${capFirst(t.month)} · ${t.theme}</small><q>${esc(v.text)}</q><b>${esc(v.reference)}</b></div></div>
  <div class="trio"><button class="btn" data-shareimg>${ic('share')} ${tr('Picture')}</button><button class="btn soft" data-copy>${tr('Copy text')}</button><a class="btn soft" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">WhatsApp</a></div>`);
  imgFile = null; imgReady = buildImage().then(f => imgFile = f).catch(() => null);
}
function wrap(ctx, text, maxW){ const words = text.split(/\s+/), lines = []; let line = ''; for (const w of words){ const tt = line ? line+' '+w : w; if (ctx.measureText(tt).width > maxW && line){ lines.push(line); line = w; } else line = tt; } if (line) lines.push(line); return lines; }
let imgReady = null, imgFile = null;
async function buildImage(){
  const t = today(), v = VL(S.verse); if (!v) return null;
  const W = 1080, Hh = 1350, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
  const svg = scene(S.profile.theme, 'x').replace('<svg', `<svg width="${W}" height="${Hh}"`);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode().catch(()=>{}); x.drawImage(img, 0, 0, W, Hh);
  const g = x.createLinearGradient(0, Hh*.2, 0, Hh); g.addColorStop(0, '#0000'); g.addColorStop(1, '#000a'); x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  await document.fonts.ready; x.fillStyle = '#fff';
  let size = v.text.length > 260 ? 52 : v.text.length > 150 ? 62 : 74; x.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`;
  const lines = wrap(x, /^[“"‘]/.test(v.text) ? v.text : `“${v.text}”`, W-260), lh = size*1.18;
  let y = Hh - 200 - lines.length*lh;
  x.font = '700 34px "Nunito Sans", sans-serif'; x.fillText(`${t.month} · ${t.theme}`.toLocaleUpperCase(locale()), 80, y - 30);
  x.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`; lines.forEach((l,i) => x.fillText(l, 80, y + i*lh + size));
  x.font = '700 38px "Nunito Sans", sans-serif'; x.fillText(v.reference, 80, Hh - 120);
  const logo = new Image(); logo.src = 'icons/icon-192.png'; await logo.decode().catch(()=>{}); if (logo.naturalWidth){ x.save(); x.beginPath(); x.arc(W-130, Hh-110, 50, 0, Math.PI*2); x.clip(); x.drawImage(logo, W-180, Hh-160, 100, 100); x.restore(); }
  x.font = '400 28px "Nunito Sans", sans-serif'; x.globalAlpha = .85; x.fillText(`${APP} · ${v.bible}`, 80, Hh - 70); x.globalAlpha = 1;
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); return blob ? new File([blob], 'verse-of-the-day.png', { type:'image/png' }) : null;
}

// ---------- reminder pieces ----------
function remTimer(r, id){ const m = MOM[r.moment]; return `<div class="rtimer"><span class="small">${tr('Remind me at')}</span><b aria-live="polite">${fmtSlot(r.slot)}</b><span class="row" style="flex-wrap:nowrap"><button class="rstep" data-${id}="-1" aria-label="${tr('Earlier')}" ${r.slot<=m.min?'disabled':''}>−</button><button class="rstep" data-${id}="1" aria-label="${tr('Later')}" ${r.slot>=m.max?'disabled':''}>+</button></span></div>`; }
function remSetHTML(){
  const r = S.rem || { enabled:false, moment:'evening', slot:40 }, st = pushState();
  let dev = '';
  if (r.enabled){
    if (st === 'granted' && S.hasSub) dev = '';
    else if (st === 'ios') dev = `<div class="col"><span class="small">${tr(WHY.ios)}</span><button class="btn soft" data-install style="align-self:flex-start;margin-top:6px">${tr('How to add it')}</button></div>`;
    else if (st === 'denied' || st === 'unsupported') dev = `<div class="col"><span class="small">${tr(WHY[st])}</span></div>`;
    else dev = `<button data-rempush><span style="color:var(--acc);font-weight:700">${tr('Turn on notifications on this phone')}</span><span class="appic">${ic('hands')}</span></button>`;
  }
  return `<div><span><b>${tr('Remind me to give thanks')}</b><br><span class="small">${r.enabled?tr('Every day at {time}', { time:fmtSlot(r.slot) }):tr('Reminders are off')}</span></span><button class="sw" role="switch" aria-checked="${r.enabled}" aria-label="${tr('Daily reminder')}" data-remsw></button></div>
  ${r.enabled?`<div class="col"><div class="rseg">${Object.entries(MOM).map(([k,m])=>`<button class="${r.moment===k?'sel':''}" data-remm="${k}">${tr(m.n)}</button>`).join('')}</div></div>
  <div class="col" style="padding:6px 8px">${remTimer(r,'remt')}</div>${dev}`:''}`;
}
function refreshRemSet(){ const el = $('#remset'); if (el) el.innerHTML = remSetHTML(); }

const PHONE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v6M9 11h6"/></svg>';
// ---------- settings ----------
function settings(){
  const u = S.profile; vapidKey().catch(()=>{});
  openSheet(`<div class="row" style="gap:14px;margin-bottom:6px"><div style="width:64px;flex:none">${avatarHTML(u)}</div><div style="flex:1"><h3 style="margin:0">${esc(u.name)}</h3><span class="small" style="overflow-wrap:anywhere">${esc(S.user.email)}</span></div></div>
  <h4 style="margin:12px 0 0">${tr('Language')}</h4><div class="set"><div class="col">${langPicker()}</div></div>
  <div class="sndrow"><div class="player"><button class="play" data-snd aria-label="${tr('Play or pause')}">${ic(Snd.on?'pause':'play')}</button><div style="flex:1"><b>${ambSnd(u.theme)}</b><input type="range" min="0" max="1" step=".05" value="${P.vol}" id="vol" aria-label="${tr('Volume')}" style="width:100%"></div></div>
  ${isStandalone() ? '' : `<button class="addhome" data-install>${PHONE_IC}<span>${tr('Add to<br>home screen')}</span></button>`}</div>
  <h4 style="margin:12px 0 0">${tr('Ambience theme')}</h4><div class="themes" style="margin-top:8px">${Object.keys(AMB).map(k=>`<button class="tcard ${u.theme===k?'sel':''}" data-setth="${k}" style="height:84px">${scene(k)}<span>${ambName(k)}</span></button>`).join('')}</div>
  <h4 style="margin:16px 0 0">${tr('Daily reminder')}</h4><div class="set" id="remset">${remSetHTML()}</div>
  <h4 style="margin:16px 0 0">${tr('Profile')}</h4><div class="set"><div><label for="sn">${tr('Display name')}</label><input id="sn" value="${esc(u.name)}" maxlength="30" style="text-align:right;border:0;background:transparent;font-size:16px;width:55%"></div><div><label for="sph">${tr('Phone')}</label><input id="sph" type="tel" value="${esc(S.phone)}" maxlength="30" placeholder="${tr('Optional')}" style="text-align:right;border:0;background:transparent;font-size:16px;width:55%"></div><button data-avpick>${tr('Change picture')} <span class="small">${tr('Photo or avatar')}</span></button></div>
  <div class="set"><button data-export>${tr('Export my journal')} <span class="small">${tr('All entries as a text file')}</span></button><button data-about>${tr('About and community rules')}</button><button data-hidden>${tr('Hidden members')}</button><button data-signout>${tr('Sign out')}</button><button class="danger" data-deact>${tr('Deactivate profile')}</button><button class="danger" data-delacct>${tr('Delete account')}</button></div>
  <button class="btn" data-close style="width:100%">${tr('Done')}</button>`);
  $('#vol').oninput = e => { P.vol = +e.target.value; Snd.setVolume(P.vol); saveP(); };
  $('#sn').onchange = async e => { const v = e.target.value.trim(); if (v && await saveProfile({ name:v })){ render(); toast('Name updated'); } };
  $('#sph').onchange = async e => { const v = e.target.value.trim(); const { error } = await sb.from('profiles_private').upsert({ id:S.user.id, phone:v || null }); if (error) toast(friendly(error)); else { S.phone = v; toast('Phone updated'); } };
}
function avPick(){
  const u = S.profile;
  openSheet(`<h3>${tr('Change picture')}</h3><label class="btn soft">${tr('Upload a photo')}<input type="file" accept="image/*" id="ph2" hidden></label><div class="grid4" style="margin-top:14px">${FIG.map((f,i)=>`<button class="pick ${!u.photo&&u.fig===i?'sel':''}" data-setfig="${i}"><div class="av" style="background:${FIGCOL[i]}">${sym(f[1])}</div>${figName(i)}</button>`).join('')}</div>`);
  $('#ph2').onchange = e => { const f = e.target.files[0]; if (f) photoData(f, async x => { if (await saveProfile({ photo:x })){ closeSheet(); render(); toast('Photo updated'); } }); };
}
let installEvt = null; window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function install(){
  if (installEvt){ installEvt.prompt(); installEvt = null; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  openSheet(`<h3>${tr('Add to home screen')}</h3>${ios
    ? tr('<ol class="steps-list"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (a square with an arrow). If you can’t see it, tap <b>•••</b> first.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>')
    : tr('<ol class="steps-list"><li>Open your browser menu (the three dots).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b> or <b>Add</b>.</li></ol>')}<p class="small">${tr('The app then opens full screen from its own icon, just like any other app.')}</p><button class="btn" data-close style="width:100%">${tr('Got it')}</button>`);
}
function refreshSnd(){ document.querySelectorAll('[data-snd],[data-preview]').forEach(b => b.innerHTML = ic(Snd.on ? 'pause' : (b.classList.contains('iconbtn') ? 'note' : 'play'))); }
function playSound(k){ if (Snd.on) Snd.stop(); else if (!Snd.start(k)) toast('Sound is not available in this browser'); refreshSnd(); }

// ---------- announcement banners (content and frequency come from the admin Sheet) ----------
let annShown = false; const annSession = new Set();
async function maybeAnnounce(){
  if (annShown) return; annShown = true;
  const { data, error } = await sb.from('announcements').select('*').order('id', { ascending:false });
  if (error || !data || !data.length) return;
  const seen = JSON.parse(localStorage.getItem('gratitude-ann') || '{}'), today = dkey(new Date()), ver = x => [x.title, x.summary, x.body].join('|');
  const a = data.find(x => { const sn = seen[x.id];
    if (x.frequency === 'always') return !annSession.has(x.id);
    if (x.frequency === 'daily') return !sn || sn.day !== today;
    return !sn || sn.ver !== ver(x); });
  if (!a) return;
  seen[a.id] = { day:today, ver:ver(a) }; localStorage.setItem('gratitude-ann', JSON.stringify(seen)); annSession.add(a.id);
  showBanner(a);
}
function showBanner(a){
  document.querySelectorAll('.ann').forEach(x => x.remove());
  const el = document.createElement('div'); el.className = 'ann'; el.setAttribute('role','dialog'); el.setAttribute('aria-label', a.title);
  el.innerHTML = `<div class="annicon">${esc(a.icon || '✨')}</div><div class="anntext"><b>${esc(a.title)}</b>${a.summary?`<p>${esc(a.summary)}</p>`:''}${a.body?`<button class="annmore">${tr('Read more')}</button>`:''}</div><button class="annx" aria-label="${tr('Close')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 350); };
  el.querySelector('.annx').onclick = close;
  const more = el.querySelector('.annmore'); if (more) more.onclick = () => { close(); showAnnFull(a); };
}
function showAnnFull(a){
  const el = document.createElement('div'); el.className = 'annfull'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true');
  const paras = String(a.body).split(/\n\s*\n|\n/).filter(x => x.trim()).map(x => `<p>${esc(x)}</p>`).join('');
  el.innerHTML = `<div class="annhero">${scene(S.profile?.theme || 'shore')}<button class="sheetx annfx" aria-label="${tr('Close')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button><div class="annbig">${esc(a.icon || '✨')}</div></div><article><h2>${esc(a.title)}</h2>${a.summary?`<p class="lead">${esc(a.summary)}</p>`:''}${paras}<button class="btn" style="width:100%;margin-top:18px">${tr('Close')}</button></article>`;
  document.body.appendChild(el); document.body.style.overflow = 'hidden';
  const close = () => { el.remove(); document.body.style.overflow = ''; };
  el.querySelector('.annfx').onclick = close; el.querySelector('article .btn').onclick = close;
}

// ---------- taps ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a,.sheet'); if (!t) return; const d = t.dataset;
  if (t.id === 'sheet' && e.target === t){ if (!S.recovering) closeSheet(); return; }
  if (d.setlang){ await changeLang(d.setlang); return; }
  if (d.go !== undefined){ ob.step = +d.go; renderOb(); }
  else if (d.signin !== undefined) signInSheet();
  else if (d.forgot !== undefined) forgotSheet();
  else if (d.fig !== undefined){ ob.fig = +d.fig; ob.photo = null; renderOb(); }
  else if (d.th){ ob.theme = d.th; if (Snd.on) Snd.start(d.th); renderOb(); }
  else if (d.preview !== undefined) playSound(ob.theme);
  else if (d.obm){ ob.rem.on = true; if (ob.rem.moment !== d.obm){ ob.rem.moment = d.obm; ob.rem.slot = MOM[d.obm].def; } renderOb(); }
  else if (d.obt){ const m = MOM[ob.rem.moment]; ob.rem.slot = Math.min(m.max, Math.max(m.min, ob.rem.slot + +d.obt)); renderOb(); }
  else if (d.obnot !== undefined){ ob.rem.on = false; ob.step = 5; renderOb(); toast('No problem. You can set it later in Settings.'); }
  else if (d.remsw !== undefined){ if (remBusy) return; remBusy = true; const r = S.rem; r.enabled = !r.enabled; refreshRemSet();
    let note = '';
    if (r.enabled && (pushState() === 'default' || (pushState() === 'granted' && !S.hasSub))){
      const res = await enablePush();
      if (res.ok) await saveSub(res.sub); else note = tr(WHY[res.why]) + (res.msg ? ` (${res.msg})` : '');
    }
    if (await saveReminder()){ refreshRemSet(); toast(note || (r.enabled ? tr('Reminder on: {time}', { time:fmtSlot(r.slot) }) : 'Reminders switched off')); }
    remBusy = false; }
  else if (d.remm){ const r = S.rem; if (r.moment !== d.remm){ r.moment = d.remm; r.slot = MOM[d.remm].def; refreshRemSet(); await saveReminder(); } }
  else if (d.remt){ const r = S.rem, m = MOM[r.moment]; r.slot = Math.min(m.max, Math.max(m.min, r.slot + +d.remt)); refreshRemSet(); clearTimeout(remSaveT); remSaveT = setTimeout(saveReminder, 700); }
  else if (d.rempush !== undefined){ busy(t, true, 'Turning on…'); const res = await enablePush(); busy(t, false); if (res.ok && await saveSub(res.sub)){ refreshRemSet(); toast('Notifications are on for this phone'); } else if (!res.ok) toast(tr(WHY[res.why]) + (res.msg ? ` (${res.msg})` : '')); }
  else if (d.tab){ S.tab = P.tab = d.tab; saveP(); if (d.tab === 'journal'){ jView = 'today'; jDay = null; jSel = -1; } render(); scrollTo(0,0); if (d.tab !== 'journal') refreshTab(); }
  else if (d.snd !== undefined) playSound(S.profile.theme);
  else if (d.settings !== undefined) settings();
  else if (d.close !== undefined) closeSheet();
  else if (d.compose) compose(d.compose);
  else if (d.react) react(d.react, d.kind, t);
  else if (d.more) postMenu(d.more, d.kind, d.team === '1');
  else if (d.report) reportSheet(d.report, d.kind);
  else if (d.hide) hideSheet(d.hide, d.kind);
  else if (d.dohide) doHide(d.dohide, d.kind, t);
  else if (d.hidden !== undefined) hiddenSheet();
  else if (d.unhide) unhide(d.unhide);
  else if (d.delacct !== undefined) deleteSheet();
  else if (d.vheart !== undefined) heartVerse();
  else if (d.personal !== undefined) personal();
  else if (d.share !== undefined) share();
  else if (d.shareimg !== undefined){
    if (imgFile) shareFile(imgFile, shareText(), 'Picture saved. You can post it anywhere.');
    else { busy(t, true, 'Making your picture…'); await imgReady; busy(t, false); if (imgFile){ t.textContent = tr('Tap again to share'); t.dataset.ready = '1'; setTimeout(()=>{ if (t.isConnected) t.innerHTML = `${ic('share')} ${tr('Picture')}`; }, 8000); } else toast('Could not make the picture. Please try again.'); } }
  else if (d.copy !== undefined) copyText(shareText());
  else if (d.jshare !== undefined){ const en = S.journal[jDay]; const body = ($('#jt')?.value ?? en?.text ?? '').trim();
    if (!body){ toast('Write something first, then share it'); return; }
    const txt = `${parseKey(jDay).toLocaleDateString(locale(),{day:'numeric',month:'long',year:'numeric'})}\n\n${body}`;
    if (navigator.share) navigator.share({ text:txt }).catch(err => { if (err?.name !== 'AbortError') copyText(txt); }); else copyText(txt); }
  else if (d.journal !== undefined){ S.tab = P.tab = 'journal'; saveP(); jView = 'today'; jDay = null; render(); }
  else if (d.jv){ jView = d.jv; jSel = -1; renderJournal(); }
  else if (d.jtoday !== undefined){ jDay = dkey(new Date()); jSel = -1; renderJournal(); }
  else if (d.day){ jDay = d.day; jView = 'today'; jSel = -1; renderJournal(); scrollTo(0,0); }
  else if (d.cal){ jCal = new Date(jCal.getFullYear(), jCal.getMonth() + +d.cal, 1); histView(); }
  else if (d.stk || d.stkw){ const en = S.journal[jDay]; en.stickers.push({ k:d.stk, w:d.stkw, x:10+Math.random()*60, y:70+Math.random()*180 }); jSel = -1; queueSave(jDay, true); pageView(jDay); }
  else if (d.unstk !== undefined){ S.journal[jDay].stickers.splice(jSel, 1); jSel = -1; queueSave(jDay, true); pageView(jDay); }
  else if (d.setth){ if (await saveProfile({ theme:d.setth })){ if (Snd.on) Snd.start(d.setth); render(); settings(); } }
  else if (d.avpick !== undefined) avPick();
  else if (d.setfig !== undefined){ if (await saveProfile({ fig:+d.setfig, photo:null })){ closeSheet(); render(); toast('Picture updated'); } }
  else if (d.export !== undefined) exportJournal();
  else if (d.install !== undefined) install();
  else if (d.about !== undefined) openSheet(`<h3>${tr('About')}</h3><p>${tr('A daily place for gratitude, Scripture and shared prayer.')}</p><p><b>${tr('Community rules.')}</b> ${tr('Be kind and keep posts about gratitude and prayer. Gratitude posts stay on the wall and prayer requests last 90 days. Our team removes posts that are unkind or unsafe.')}</p><p><b>${tr('Your privacy.')}</b> ${tr('Your Journal is private and kept for good: only you can read it. Anonymous posts hide your name and picture from other members. Your WhatsApp number is only used to answer your personal prayer request and is deleted once it is closed.')}</p><p class="small">${tr('Scripture quotations are from the {bible}, which is in the public domain. Ambience sounds are generated by your phone.', { bible:BIBLE[getLang()] })}</p><p class="small"><a href="${legal('terms')}" target="_blank" rel="noopener">${tr('Community guidelines and terms')}</a> · <a href="${legal('privacy')}" target="_blank" rel="noopener">${tr('Privacy policy')}</a></p><button class="btn" data-close style="width:100%">${tr('Close')}</button>`);
  else if (d.signout !== undefined){ Snd.stop(); closeSheet(); const ds = await deviceSub(); if (ds) await sb.rpc('remove_push_sub', { p_endpoint:ds.endpoint }); await sb.auth.signOut(); S.user = null; S.profile = null; annShown = false; ob = freshOb(); render(); }
  else if (d.deact !== undefined) openSheet(`<h3>${tr('Deactivate your profile?')}</h3><p>${tr('Your profile and posts are hidden from others. Your Journal is kept, and you can come back any time.')}</p><div class="row"><button class="btn ghost" data-close>${tr('Cancel')}</button><button class="btn" data-dodeact style="flex:1;background:#c0392b">${tr('Deactivate')}</button></div>`);
  else if (d.dodeact !== undefined){ Snd.stop(); if (await saveProfile({ deactivated:true })){ closeSheet(); ob = freshOb(); render(); } }
  else if (d.reactivate !== undefined){ if (await saveProfile({ deactivated:false })){ S.feeds = { gratitude:null, prayer:null }; render(); toast('Welcome back'); } }
});
let remSaveT = null;
document.addEventListener('change', e => { if (e.target.matches('[data-pf]')){ P.prayFilter = e.target.checked; saveP(); renderPrayer(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden && !S.recovering) closeSheet(); });

// Show/hide password: an eye button on every password box.
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYEOFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function addEyes(){ document.querySelectorAll('input[type=password]:not([data-eye])').forEach(inp => { inp.dataset.eye = '1';
  const w = document.createElement('span'); w.className = 'pwwrap'; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'pweye'; b.setAttribute('aria-label',tr('Show password')); b.innerHTML = EYE;
  b.onclick = e => { e.preventDefault(); const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = show ? EYEOFF : EYE; b.setAttribute('aria-label', tr(show ? 'Hide password' : 'Show password')); };
  w.appendChild(b); }); }
new MutationObserver(addEyes).observe(document.body, { childList:true, subtree:true });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
boot();
