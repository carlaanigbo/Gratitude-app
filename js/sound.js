// Ambience sounds, generated live by the phone (no audio files, no licences needed).
export const Snd = { ctx:null, on:false, nodes:[], iv:[], sleepT:0, volume:.6, sleepMin:0, onStop:null,
 start(k){ try{ this.stop();
  // iPhone: play through the silent switch, like a music app
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch(e){}
  if (!this.unlock){ this.unlock = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='); this.unlock.loop = true; }
  this.unlock.play().catch(()=>{});
  const C = this.ctx || (this.ctx = new (window.AudioContext || window.webkitAudioContext)()); C.resume();
  const master = C.createGain(); master.gain.value = this.volume*.9; master.connect(C.destination); this.master = master;
  const noise = type => { const len=C.sampleRate*4, b=C.createBuffer(1,len,C.sampleRate), d=b.getChannelData(0); let l=0; for(let i=0;i<len;i++){ const w=Math.random()*2-1; if(type==='brown'){ l=(l+.02*w)/1.02; d[i]=l*3.5 } else d[i]=w*.5 } const s=C.createBufferSource(); s.buffer=b; s.loop=true; s.start(); this.nodes.push(s); return s };
  const chain = (src,ft,f,q,g,lr,ld) => { const fl=C.createBiquadFilter(); fl.type=ft; fl.frequency.value=f; fl.Q.value=q||.7; const gn=C.createGain(); gn.gain.value=g; src.connect(fl).connect(gn).connect(master); if(lr){ const o=C.createOscillator(), og=C.createGain(); o.frequency.value=lr; og.gain.value=ld; o.connect(og).connect(gn.gain); o.start(); this.nodes.push(o) } this.nodes.push(fl,gn); return gn };
  const blip = (f0,f1,dur,vol,type) => { const o=C.createOscillator(), g=C.createGain(), t=C.currentTime; o.type=type||'sine'; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur); g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+.01); g.gain.exponentialRampToValueAtTime(.0001,t+dur); o.connect(g).connect(master); o.start(t); o.stop(t+dur+.05) };
  const crack = () => { const t=C.currentTime, s=C.createBufferSource(), b=C.createBuffer(1,C.sampleRate*.03,C.sampleRate), d=b.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length/6)); s.buffer=b; const g=C.createGain(); g.gain.value=.15+Math.random()*.4; const f=C.createBiquadFilter(); f.type='highpass'; f.frequency.value=1500; s.connect(f).connect(g).connect(master); s.start(t) };
  const every = (fn,min,max) => { let alive=true; const tick=()=>{ if(!alive) return; fn(); const id=setTimeout(tick,min+Math.random()*(max-min)); this.iv.push(id) }; tick(); this.iv.push({stop:()=>alive=false}) };
  if(k==='forest'){chain(noise('white'),'bandpass',700,.6,.35,.07,.2);chain(noise('brown'),'lowpass',400,.7,.4)}
  if(k==='waters'){chain(noise('white'),'bandpass',1400,.9,.3,1.3,.08);chain(noise('brown'),'lowpass',900,.7,.5,.3,.15)}
  if(k==='rain'){chain(noise('white'),'highpass',900,.5,.28);chain(noise('white'),'lowpass',5000,.5,.08);every(()=>blip(3000+Math.random()*3000,2000,.03,.02),60,240)}
  if(k==='shore'){chain(noise('brown'),'lowpass',700,.7,.55,.09,.5)}
  if(k==='garden'){chain(noise('white'),'bandpass',600,.5,.12,.05,.06);every(()=>{const f=2200+Math.random()*1800;blip(f,f*1.4,.12,.05);setTimeout(()=>blip(f*1.1,f*.8,.1,.04),140)},900,3200)}
  if(k==='hearth'){chain(noise('brown'),'lowpass',300,.7,.6,.4,.1);every(crack,40,420)}
  if(k==='night'){chain(noise('white'),'bandpass',500,.5,.12,.06,.06);every(()=>{for(let i=0;i<3;i++)setTimeout(()=>blip(4600,4500,.04,.035,'triangle'),i*70)},500,1100)}
  this.on = true; this.timer(); return true } catch(e){ return false } },
 stop(){ this.nodes.forEach(n=>{ try{ n.stop && n.stop() }catch(e){} try{ n.disconnect() }catch(e){} }); this.nodes=[]; this.iv.forEach(i=> i && i.stop ? i.stop() : clearTimeout(i)); this.iv=[]; if(this.master) this.master.disconnect(); if(this.unlock) this.unlock.pause(); this.on=false; clearTimeout(this.sleepT) },
 setVolume(v){ this.volume=v; if(this.master) this.master.gain.value=v*.9 },
 timer(){ clearTimeout(this.sleepT); if(this.on && this.sleepMin) this.sleepT=setTimeout(()=>{ this.stop(); this.onStop && this.onStop() }, this.sleepMin*60e3) } };
