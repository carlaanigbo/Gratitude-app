// Gratitude app: daily reminder notifications (Supabase Edge Function "reminders").
// Paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor.
// No extra libraries or secrets are needed: it uses Supabase's own keys and makes its
// notification keys itself on the first run.
//
// Actions (POST JSON body):
//   {"action":"send"}  every 15 minutes from pg_cron: sends the reminders that are due now
//   {"action":"init"}  makes sure the notification keys exist, returns the public key
//   {"action":"test"}  with the member's sign-in token: sends them a test notification now

const SITE = 'https://gratitudeapp.ohelshalom.com';
// Reminder messages in each member's language (English if none is set).
const MSG = {
  en: {
    morning: [
      ['Good morning, {n}', 'What’s the first blessing you noticed today?'],
      ['Fresh mercies, fresh day', 'His mercies are new every morning. Name one before breakfast.'],
      ['Coffee and gratitude?', 'One minute, one thank you. Then go conquer the day.']],
    afternoon: [
      ['Midday pause', 'Stop, breathe and name one good thing so far.'],
      ['Halfway there, {n}', 'What has made you smile today? Write it down.'],
      ['Little things count', 'A kind word, a warm meal. What are you thankful for?']],
    evening: [
      ['Before you rest, {n}', 'Look back on today. Where did you see God’s goodness?'],
      ['Count your blessings', 'Literally. How many can you name tonight?'],
      ['Day done, well done', 'End it with thanks. Your journal is waiting.']],
  },
  es: {
    morning: [
      ['Buenos días, {n}', '¿Cuál es la primera bendición que has notado hoy?'],
      ['Nuevas misericordias, nuevo día', 'Sus misericordias son nuevas cada mañana. Nombra una antes del desayuno.'],
      ['¿Un café y gratitud?', 'Un minuto, un gracias. Y luego, a conquistar el día.']],
    afternoon: [
      ['Pausa de mediodía', 'Detente, respira y nombra algo bueno de hoy.'],
      ['A mitad del día, {n}', '¿Qué te ha hecho sonreír hoy? Escríbelo.'],
      ['Las cosas pequeñas cuentan', 'Una palabra amable, una comida caliente. ¿Por qué das gracias?']],
    evening: [
      ['Antes de descansar, {n}', 'Mira atrás. ¿Dónde viste hoy la bondad de Dios?'],
      ['Cuenta tus bendiciones', 'De verdad. ¿Cuántas puedes nombrar esta noche?'],
      ['Día terminado, bien hecho', 'Termínalo dando gracias. Tu diario te espera.']],
  },
  fr: {
    morning: [
      ['Bonjour, {n}', 'Quelle est la première bénédiction que tu as remarquée aujourd’hui ?'],
      ['Nouvelles grâces, nouveau jour', 'Ses bontés se renouvellent chaque matin. Nommes-en une avant le petit-déjeuner.'],
      ['Un café et un merci ?', 'Une minute, un merci. Puis va conquérir ta journée.']],
    afternoon: [
      ['Pause de midi', 'Arrête-toi, respire et nomme une bonne chose de la journée.'],
      ['À mi-chemin, {n}', 'Qu’est-ce qui t’a fait sourire aujourd’hui ? Écris-le.'],
      ['Les petites choses comptent', 'Un mot gentil, un repas chaud. Pour quoi es-tu reconnaissant ?']],
    evening: [
      ['Avant de te reposer, {n}', 'Repense à ta journée. Où as-tu vu la bonté de Dieu ?'],
      ['Compte tes bénédictions', 'Vraiment. Combien peux-tu en nommer ce soir ?'],
      ['Journée finie, bien joué', 'Termine-la en rendant grâce. Ton journal t’attend.']],
  },
};
const FRIEND = { en: 'friend', es: 'amigo', fr: 'ami' };

const env = (k) => (globalThis.Deno ? Deno.env.get(k) : process.env[k]) || '';
const BASE = env('SUPABASE_URL');
function secretKey() {
  try { const j = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); const v = j.default || Object.values(j)[0]; if (v) return v; } catch (_) { /* fall back */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}
const KEY = secretKey();
const keyHeaders = () => (KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: 'Bearer ' + KEY });
async function rest(method, path, body, extra = {}) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method, headers: { ...keyHeaders(), 'Content-Type': 'application/json', ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} failed: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}

// ---------- small byte helpers ----------
const enc = new TextEncoder();
const b64u = (buf) => { const b = new Uint8Array(buf); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const cat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0); const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const subtle = crypto.subtle;

// ---------- the app's notification (VAPID) keys ----------
let keyCache = null;
async function getKeys() {
  if (keyCache) return keyCache;
  let rows = await rest('GET', 'push_keys?select=public_key,private_jwk&id=eq.1');
  if (!rows.length) {
    const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = b64u(await subtle.exportKey('raw', kp.publicKey));
    const jwk = await subtle.exportKey('jwk', kp.privateKey);
    await rest('POST', 'push_keys', { id: 1, public_key: pub, private_jwk: jwk }, { Prefer: 'resolution=ignore-duplicates' });
    rows = await rest('GET', 'push_keys?select=public_key,private_jwk&id=eq.1');
  }
  const priv = await subtle.importKey('jwk', rows[0].private_jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  keyCache = { pub: rows[0].public_key, priv };
  return keyCache;
}
async function vapidHeader(endpoint, keys) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })));
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.priv, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.pub}`;
}

// ---------- message encryption (RFC 8291, aes128gcm) ----------
async function hkdf(salt, ikm, info, len) {
  const k = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
export async function encrypt(payload, p256dh, authSecret) {
  const uaPub = unb64u(p256dh), auth = unb64u(authSecret);
  const local = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await subtle.exportKey('raw', local.publicKey));
  const uaKey = await subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
async function push(sub, message, keys, ttl = 3600) {
  const body = await encrypt(JSON.stringify(message), sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: {
    Authorization: await vapidHeader(sub.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'normal' } });
  const text = r.ok ? '' : (await r.text()).slice(0, 200);
  return { status: r.status, ok: r.ok, gone: r.status === 404 || r.status === 410, text };
}

// ---------- what each reminder says ----------
function message(moment, name, lang = 'en', day = new Date()) {
  const set = MSG[lang] || MSG.en;
  const list = set[moment] || set.evening;
  const doy = Math.floor((Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - Date.UTC(day.getUTCFullYear(), 0, 0)) / 864e5);
  const [t, b] = list[doy % list.length];
  const friend = FRIEND[lang] || FRIEND.en;
  const first = String(name || friend).trim().split(/\s+/)[0] || friend;
  return { title: t.replace('{n}', first), body: b, url: './?tab=journal', tag: 'gratitude-reminder' };
}

async function sendDue() {
  const due = await rest('POST', 'rpc/claim_due_reminders', {});
  if (!due.length) return { due: 0, sent: 0 };
  const keys = await getKeys(); let sent = 0; const errors = [];
  // Each member's language. If the language column isn't there yet, everyone gets English.
  const langs = {};
  try {
    const ids = [...new Set(due.map((d) => d.user_id))];
    for (const p of await rest('GET', `profiles?select=id,lang&id=in.(${ids.join(',')})`)) langs[p.id] = p.lang;
  } catch (_) { /* English for everyone */ }
  for (const d of due) {
    try {
      const r = await push(d, message(d.moment, d.name, langs[d.user_id]), keys);
      if (r.ok) sent++;
      else { if (r.gone) await rest('DELETE', `push_subs?id=eq.${d.sub_id}`); errors.push(`${r.status} ${r.text}`); }
    } catch (e) { errors.push(String(e.message || e)); }
  }
  return { due: due.length, sent, errors };
}

async function sendTest(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const u = await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: KEY, Authorization: 'Bearer ' + token } });
  if (!u.ok) return { error: 'Please sign in again.' };
  const user = await u.json();
  const [subs, prof, rem] = await Promise.all([
    rest('GET', `push_subs?select=id,endpoint,p256dh,auth&user_id=eq.${user.id}`),
    rest('GET', `profiles?select=*&id=eq.${user.id}`),
    rest('GET', `reminders?select=moment&user_id=eq.${user.id}`)]);
  if (!subs.length) return { error: 'Notifications are not turned on on this phone yet.' };
  const keys = await getKeys(); let sent = 0;
  for (const s of subs) {
    const r = await push(s, message(rem[0]?.moment || 'evening', prof[0]?.name, prof[0]?.lang), keys, 600);
    if (r.ok) sent++; else if (r.gone) await rest('DELETE', `push_subs?id=eq.${s.id}`);
  }
  return sent ? { sent } : { error: 'The test could not be delivered. Try turning notifications off and on again.' };
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
export async function handler(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let out, code = 200;
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'send';
    if (action === 'init') out = { publicKey: (await getKeys()).pub };
    else if (action === 'test') out = await sendTest(req);
    else { await getKeys(); out = await sendDue(); }
  } catch (e) { out = { error: String(e.message || e) }; code = 500; }
  return new Response(JSON.stringify(out), { status: code, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
if (globalThis.Deno) Deno.serve(handler);
