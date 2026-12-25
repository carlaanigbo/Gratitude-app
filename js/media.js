// Short videos and GIFs for "Our team" posts.
// Keeps every clip under 5 MB so the free 1 GB of storage lasts: GIFs become small videos,
// and big videos are made smaller right on the phone before they are uploaded.
export const MAX_BYTES = 5 * 1024 * 1024;   // the storage folder refuses anything bigger
export const MAX_SECS = 30;
const TARGET = 4.6 * 1024 * 1024;            // aim a little under the limit
const SIDE = 640;                            // longest side of a shrunk video, in pixels

// Errors carry English text; the app translates them with tr().
const fail = msg => { const e = new Error(msg); e.friendly = true; return e; };
const baseType = t => String(t || '').split(';')[0].trim();
const extOf = t => ({ 'video/mp4':'mp4', 'video/webm':'webm', 'image/gif':'gif', 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' })[baseType(t)];
const PHOTO_SIDE = 1600, PHOTO_KEEP = 1.5 * 1024 * 1024; // photos are made smaller when bigger than this

function recorderType(audio){
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  const list = audio
    ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return list.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch(e){ return false; } }) || null;
}
function fitSize(w, h){ const s = Math.min(1, SIDE / Math.max(w, h)); return [Math.max(2, Math.round(w * s / 2) * 2), Math.max(2, Math.round(h * s / 2) * 2)]; }
function record(stream, type, bps){
  const rec = new MediaRecorder(stream, { mimeType:type, videoBitsPerSecond:bps, audioBitsPerSecond:96000 });
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise((res, rej) => { rec.onstop = () => res(new Blob(chunks, { type:baseType(type) })); rec.onerror = e => rej(e.error || e); });
  rec.start(500);
  return { stop:() => { if (rec.state !== 'inactive') rec.stop(); return done; } };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- step 1, right after the file is picked ----------
// Returns { blob, type, ext, kind, secs, w, h } ready to upload, or { needsShrink:true, ... } for a video
// that must be made smaller (call shrinkVideo from a tap, so its sound can be recorded).
export async function prepareClip(file, onProgress){
  const type = baseType(file.type);
  if (type === 'image/gif' || /\.gif$/i.test(file.name || '')) return prepareGif(file, onProgress);
  if (type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '')) return preparePhoto(file);
  if (!type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(file.name || '')) throw fail('Please choose a photo, a video or a GIF.');
  const el = document.createElement('video');
  el.preload = 'auto'; el.playsInline = true; el.setAttribute('playsinline', ''); el.muted = true;
  el.src = URL.createObjectURL(file);
  await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(fail('This video can’t be opened here. Please try another one (MP4 works best).')); setTimeout(() => rej(fail('This video can’t be opened here. Please try another one (MP4 works best).')), 15000); });
  const secs = isFinite(el.duration) ? el.duration : 0;
  if (secs > MAX_SECS + 0.9) throw fail('Please trim the clip to 30 seconds or less, then try again.');
  const ext = extOf(type);
  const base = { secs, w:el.videoWidth, h:el.videoHeight, kind:'video', el };
  if (ext && ext !== 'gif' && file.size <= MAX_BYTES) return { ...base, blob:file, type, ext };
  if (!recorderType(true)) throw fail(file.size > MAX_BYTES ? 'This clip is bigger than 5 MB and this browser can’t make it smaller. Please choose a shorter clip.' : 'Please choose an MP4 video.');
  if (!secs) throw fail('This video can’t be opened here. Please try another one (MP4 works best).');
  return { ...base, needsShrink:true, file };
}

// ---------- photo: kept as it is when small, otherwise made smaller (1600 px, JPEG) ----------
async function preparePhoto(file){
  const type = baseType(file.type);
  const url = URL.createObjectURL(file);
  const img = new Image(); img.decoding = 'async';
  try { img.src = url; await img.decode(); }
  catch(e){ URL.revokeObjectURL(url); throw fail('This photo can’t be opened here. Please choose a JPG or PNG photo.'); }
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  if (extOf(type) && file.size <= PHOTO_KEEP && Math.max(w0, h0) <= 2400){ URL.revokeObjectURL(url); return { blob:file, type, ext:extOf(type), kind:'image', secs:0, w:w0, h:h0 }; }
  const s = Math.min(1, PHOTO_SIDE / Math.max(w0, h0)), w = Math.round(w0 * s), h = Math.round(h0 * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h); // the browser has already turned it the right way up
  URL.revokeObjectURL(url);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw fail('This photo can’t be opened here. Please choose a JPG or PNG photo.');
  if (blob.size > MAX_BYTES) throw fail('This photo is too big. Please choose a smaller one.');
  return { blob, type:'image/jpeg', ext:'jpg', kind:'image', secs:0, w, h };
}

// ---------- GIF to a small looping video ----------
async function prepareGif(file, onProgress){
  const asGif = () => {
    if (file.size > MAX_BYTES) throw fail('This GIF is bigger than 5 MB. Please choose a smaller one.');
    return { blob:file, type:'image/gif', ext:'gif', kind:'gif', secs:0 };
  };
  const type = recorderType(false);
  if (typeof ImageDecoder === 'undefined' || !type) return asGif();
  let dec;
  try {
    dec = new ImageDecoder({ data:await file.arrayBuffer(), type:'image/gif' });
    await dec.tracks.ready; await dec.completed;
    const n = dec.tracks.selectedTrack.frameCount;
    if (n < 2) { dec.close(); return asGif(); } // a still picture: keep it as it is
    let { image } = await dec.decode({ frameIndex:0 });
    const [w, h] = fitSize(image.displayWidth, image.displayHeight);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff';
    const draw = img => { x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h); };
    draw(image);
    const durs = [];
    let total = 0;
    const rec = record(c.captureStream(30), type, 900000);
    const t0 = performance.now();
    for (let i = 0; i < n && total < MAX_SECS * 1000; i++){
      const d = Math.max(20, (image.duration || 100000) / 1000); // microseconds to ms; 100 ms if unknown
      durs.push(d);
      const next = i + 1 < n ? dec.decode({ frameIndex:i + 1 }) : null;
      total += d;
      const ahead = t0 + total - performance.now(); if (ahead > 0) await wait(ahead);
      image.close();
      if (!next) break;
      image = (await next).image; draw(image);
      if (onProgress) onProgress(Math.min(99, Math.round(100 * (i + 1) / n)));
    }
    await wait(60);
    const blob = await rec.stop(); dec.close();
    if (!blob.size || blob.size > Math.max(file.size, MAX_BYTES)) return asGif();
    if (blob.size > MAX_BYTES) throw fail('This GIF is bigger than 5 MB. Please choose a smaller one.');
    return { blob, type:baseType(type), ext:extOf(type), kind:'gif', secs:total / 1000, w, h };
  } catch(e){
    try { dec && dec.close(); } catch(_){}
    if (e.friendly) throw e;
    console.warn('GIF to video failed, keeping the GIF', e);
    return asGif();
  }
}

// ---------- make a big video smaller (call straight from a tap) ----------
// Plays the clip silently into a smaller picture and records it, sound included. Takes as long as the clip.
export function shrinkVideo(prep, onProgress){
  const v = prep.el, secs = prep.secs;
  const type = recorderType(true);
  const [w, h] = fitSize(prep.w || 640, prep.h || 360);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  // Route the sound into the recording (not the speaker). This must happen inside the tap on iPhone.
  let audio = [];
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC(); ac.resume();
    const src = ac.createMediaElementSource(v), dst = ac.createMediaStreamDestination();
    src.connect(dst); audio = dst.stream.getAudioTracks(); prep.ac = ac;
  } catch(e){ console.warn('no sound in the smaller clip', e); }
  v.muted = audio.length === 0; v.currentTime = 0;
  const playing = v.play();
  return (async () => {
    try { await playing; } catch(e){ throw fail('The clip could not be played to make it smaller. Please tap Share again.'); }
    const budget = TARGET * 8 / Math.max(1, secs);
    const vbps = Math.round(Math.max(250000, Math.min(1500000, budget - 100000)));
    x.drawImage(v, 0, 0, w, h);
    const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...audio]);
    const rec = record(stream, type, vbps);
    await new Promise(res => {
      const tick = () => {
        x.drawImage(v, 0, 0, w, h);
        if (onProgress) onProgress(Math.min(99, Math.round(100 * v.currentTime / Math.max(1, secs))));
        if (v.ended || v.currentTime >= secs - 0.05) return res();
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else setTimeout(tick, 33);
      };
      v.onended = res; tick();
    });
    v.pause();
    const blob = await rec.stop();
    try { prep.ac && prep.ac.close(); } catch(e){}
    if (!blob.size) throw fail('The clip could not be made smaller on this phone. Please choose a shorter clip.');
    if (blob.size > MAX_BYTES) throw fail('The clip is still bigger than 5 MB. Please choose a shorter clip.');
    return { blob, type:baseType(type), ext:extOf(type), kind:'video', secs, w, h };
  })();
}

export const sizeMB = b => (b / 1048576).toFixed(1);
