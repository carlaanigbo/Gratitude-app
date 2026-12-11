// Fixed content and artwork from the approved brief and prototype.
export const LIMIT = 280;
export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
// [theme, anchor passage, gratitude prompt] for each month, same every year.
export const THEMES12 = [['Purpose','Jeremiah 29:11','What is God calling you towards this year?'],['Love','1 Corinthians 13:4-7','Who has shown you love this week?'],['Forgiveness','Ephesians 4:32','What forgiveness are you thankful for?'],['Hope','Romans 15:13','What gives you hope today?'],['Faith','Hebrews 11:1','Where have you seen God be faithful?'],['Peace','John 14:27','What brought you peace today?'],['Courage','Joshua 1:9','What did God give you strength to face?'],['Rest','Matthew 11:28-30','How did you find rest this week?'],['Wisdom','James 1:5','What lesson are you grateful to have learned?'],['Grace','Ephesians 2:8-9','What undeserved blessing did you receive?'],['Thankfulness','1 Thessalonians 5:16-18','Name three things you are thankful for today.'],['Joy','Luke 2:10-11','What has filled you with joy this year?']];
export const AMB = {
  forest:{n:'Forest',acc:'#4f7a4a',snd:'Leaves and soft wind',sky:['#f3e7b8','#b9d3a3'],nod:'Psalm 96:12'},
  waters:{n:'Still Waters',acc:'#3b8486',snd:'Gently rushing stream',sky:['#e3f1ec','#9fcfc6'],nod:'Psalm 23:2'},
  rain:{n:'Gentle Rain',acc:'#506c8e',snd:'Steady light rain',sky:['#c9d3df','#8193ab'],nod:'Isaiah 55:10'},
  shore:{n:'Galilee Shore',acc:'#b58a3c',snd:'Slow waves on the shore',sky:['#fbd9a8','#f1b38b'],nod:'Mark 4:39'},
  garden:{n:'Garden',acc:'#b8697d',snd:'Birdsong and breeze',sky:['#fde8e4','#f4c6c9'],nod:'Matthew 6:26'},
  hearth:{n:'Hearth',acc:'#b86b22',snd:'Crackling fire',sky:['#5a2d16','#2a150c'],nod:'Psalm 119:105'},
  night:{n:'Starlit Night',acc:'#5457b0',snd:'Crickets and night wind',sky:['#1b1e4b','#3a3f82'],nod:'Psalm 8:3-4'}};
export const FIG = [['Noah','dove'],['Moses','tablets'],['David','harp'],['Daniel','lion'],['Peter','net'],['Paul','scroll'],['Sarah','stars'],['Miriam','tambourine'],['Deborah','palm'],['Ruth','wheat'],['Esther','crown'],['Mary','lily']];
export const FIGCOL = ['#4f7a4a','#8a6a3c','#b58a3c','#a8652c','#3b8486','#6a5a8a','#3a3f82','#b8697d','#5b7a3c','#c49a4a','#7b4fc9','#506c8e'];
export const SYM = {
 dove:'<path d="M7 22c4-6 12-8 18-4l7-4-3 6c0 7-9 10-16 7-3-1-5-3-6-5z"/><path d="M25 14c2-3 5-4 8-3M30 11l1-3M27 12l-2-3"/>',
 tablets:'<path d="M8 32V14a5 5 0 0 1 10 0v18zM22 32V14a5 5 0 0 1 10 0v18z"/><path d="M11 18h4M11 22h4M11 26h4M25 18h4M25 22h4M25 26h4"/>',
 harp:'<path d="M11 6v28h18M11 6c11 1 17 10 18 28"/><path d="M15 9v25M19 11v23M23 15v19"/>',
 lion:'<circle cx="20" cy="20" r="12"/><circle cx="20" cy="21" r="6.5"/><path d="M17.5 20h.01M22.5 20h.01M18.5 23.5q1.5 1 3 0"/>',
 net:'<path d="M6 10h28l-4 22H10z"/><path d="M9 16h22M10 22h20M11 28h18M14 10l2 22M20 10v22M26 10l-2 22"/>',
 scroll:'<path d="M10 8h18v22a3 3 0 0 1-3 3H8a3 3 0 0 1 0-6h17"/><path d="M14 14h10M14 19h10"/><path d="M34 4 22 24"/>',
 stars:'<path d="M14 8l1.6 4.4L20 14l-4.4 1.6L14 20l-1.6-4.4L8 14l4.4-1.6zM27 18l1.2 3.3 3.3 1.2-3.3 1.2L27 27l-1.2-3.3-3.3-1.2 3.3-1.2zM16 26l.9 2.1 2.1.9-2.1.9L16 32l-.9-2.1-2.1-.9 2.1-.9zM30 7l.7 1.6 1.6.7-1.6.7L30 12l-.7-1.6-1.6-.7 1.6-.7z"/>',
 tambourine:'<circle cx="20" cy="20" r="11"/><circle cx="20" cy="7" r="2"/><circle cx="33" cy="20" r="2"/><circle cx="20" cy="33" r="2"/><circle cx="7" cy="20" r="2"/>',
 palm:'<path d="M20 34c1-8 1-14 0-20"/><path d="M20 14C15 8 9 9 6 12M20 14c5-6 11-5 14-2M20 14c-2-5-7-8-11-8M20 14c2-5 7-8 11-8M20 14c-4 0-9 3-10 8M20 14c4 0 9 3 10 8"/>',
 wheat:'<path d="M20 35V8"/><path d="M20 12c-4-1-5-4-5-6 3 0 5 2 5 6zM20 12c4-1 5-4 5-6-3 0-5 2-5 6zM20 19c-4-1-5-4-5-6 3 0 5 2 5 6zM20 19c4-1 5-4 5-6-3 0-5 2-5 6zM20 26c-4-1-5-4-5-6 3 0 5 2 5 6zM20 26c4-1 5-4 5-6-3 0-5 2-5 6z"/>',
 crown:'<path d="M7 28 5 12l8 7 7-11 7 11 8-7-2 16z"/><path d="M8 32h24"/>',
 lily:'<path d="M20 35V22"/><path d="M20 22c-2-6-1-11 0-15 1 4 2 9 0 15zM20 22c-5-2-9-6-11-10 4 0 9 3 11 10zM20 22c5-2 9-6 11-10-4 0-9 3-11 10z"/><path d="M20 30c-3-3-6-3-8-2M20 30c3-3 6-3 8-2"/>'};
export const sym = k => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SYM[k]}</svg>`;
const I = {
 home:'<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
 book:'<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14"/>',
 hands:'<path d="M12 21V9c0-3-1-5-2.5-6C8 5 7 8 7 11v4l-3 3M12 21V9c0-3 1-5 2.5-6C16 5 17 8 17 11v4l3 3"/>',
 heart:'<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 share:'<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
 play:'<path d="M8 5v14l11-7z" fill="currentColor"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',
 back:'<path d="M15 5l-7 7 7 7"/>',
 fwd:'<path d="M9 5l7 7-7 7"/>',
 wa:'<path d="M4 20l1.4-4A8 8 0 1 1 8 18.6z"/><path d="M9 9c0 3 3 6 6 6l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" fill="currentColor" stroke="none"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 note:'<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>'};
export const ic = (k, f) => `<svg viewBox="0 0 24 24" fill="${f?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
export const LOGO = `<svg viewBox="0 0 100 100" width="76" height="76" role="img" aria-label="Logo: praying hands with the sun"><g stroke="#a874d0" stroke-width="3" stroke-linecap="round">${Array.from({length:9},(_,i)=>{const a=Math.PI*(1+i/8);return `<line x1="${50+Math.cos(a)*34}" y1="${52+Math.sin(a)*34}" x2="${50+Math.cos(a)*44}" y2="${52+Math.sin(a)*44}"/>`}).join('')}</g><circle cx="50" cy="52" r="27" fill="#8e5bbf"/><path d="M49 22c-6 8-11 20-11 34l-6 10 4 8 13-6z" fill="#fffaf0"/><path d="M51 22c6 8 11 20 11 34l6 10-4 8-13-6z" fill="#fffaf0"/><path d="M50 24v48" stroke="#e6d9bd" stroke-width="1.5"/></svg>`;

// Painted landscape for each ambience. Returns an <svg> string.
export function scene(k, cls = 'scene') {
 const t = AMB[k] || AMB.forest, g = `g${k}${Math.random().toString(36).slice(2,6)}`; let s = '';
 const sky = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.sky[0]}"/><stop offset="1" stop-color="${t.sky[1]}"/></linearGradient></defs><rect width="400" height="300" fill="url(#${g})"/>`;
 if(k==='forest'){s=`<circle cx="300" cy="70" r="40" fill="#fff4c4" opacity=".8"/>${[0,1,2,3,4,5,6,7].map(i=>{const x=i*58-10,h=150+(i%3)*30;return `<path d="M${x} 300 L${x+30} ${300-h} L${x+60} 300z" fill="${i%2?'#3f6a3d':'#2f5631'}"/>`}).join('')}<path d="M0 260q200-30 400 0v40H0z" fill="#25472a"/><g stroke="#fff8d6" opacity=".25" stroke-width="18">${[60,150,240].map(x=>`<line x1="${x+200}" y1="0" x2="${x}" y2="300"/>`).join('')}</g>`}
 if(k==='waters'){s=`<path d="M0 150q100-40 200-10t200-20v180H0z" fill="#6aa99c"/><path d="M0 190q120-30 220 0t180-10v120H0z" fill="#3e8a86"/><g fill="#d9ece6" opacity=".7">${[[60,240],[180,262],[300,232],[350,270],[120,280]].map(([x,y])=>`<ellipse cx="${x}" cy="${y}" rx="26" ry="10"/>`).join('')}</g><g stroke="#fff" opacity=".6" stroke-width="2" fill="none"><path d="M40 215q30-8 60 0M210 225q30-8 60 0M260 255q25-6 50 0"/></g>`}
 if(k==='rain'){s=`<rect x="20" y="20" width="360" height="300" rx="10" fill="#a9b7c8" opacity=".35"/><path d="M0 230q100-20 200 0t200 0v70H0z" fill="#5b6f88"/><g stroke="#eef3f8" stroke-width="2" stroke-linecap="round" opacity=".75">${Array.from({length:40},(_,i)=>{const x=(i*53)%400,y=(i*37)%260;return `<line x1="${x}" y1="${y}" x2="${x-4}" y2="${y+16}"/>`}).join('')}</g><g fill="#f4f8fb" opacity=".55">${Array.from({length:14},(_,i)=>`<circle cx="${(i*71)%400}" cy="${(i*43)%220+20}" r="${3+(i%3)}"/>`).join('')}</g>`}
 if(k==='shore'){s=`<circle cx="200" cy="170" r="48" fill="#fff0c9"/><rect y="170" width="400" height="130" fill="#7fa6b8"/><g stroke="#fff3d6" stroke-width="3" opacity=".7" stroke-linecap="round"><line x1="150" y1="182" x2="250" y2="182"/><line x1="170" y1="196" x2="230" y2="196"/><line x1="185" y1="210" x2="215" y2="210"/></g><path d="M0 240q100-14 200 4t200-6v62H0z" fill="#e8cf9e"/><path d="M0 250q100-10 200 4t200-6" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/><path d="M0 172q60-24 120 0z" fill="#8a7f8f"/>`}
 if(k==='garden'){s=`<circle cx="320" cy="70" r="30" fill="#fff6d8"/><path d="M0 210q120-40 240-10t160-10v110H0z" fill="#9cbf8a"/><path d="M0 245q200-30 400 0v55H0z" fill="#7aa36d"/><g>${Array.from({length:26},(_,i)=>{const x=(i*61)%400,y=225+(i*17)%65,c=['#e58fa2','#fff','#f1c45b','#c49be0'][i%4];return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y+18}" stroke="#4f7a4a" stroke-width="2"/><circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`}).join('')}</g><g stroke="#5a4a5a" stroke-width="2" fill="none" stroke-linecap="round"><path d="M90 70q6-6 12 0q6-6 12 0M140 95q5-5 10 0q5-5 10 0"/></g>`}
 if(k==='hearth'){s=`<rect x="80" y="70" width="240" height="230" rx="8" fill="#3b2217"/><rect x="110" y="120" width="180" height="180" rx="90" ry="60" fill="#140a06"/><ellipse cx="200" cy="280" rx="110" ry="40" fill="#f08a2e" opacity=".35"/><path d="M200 175c-30 40-50 60-30 100h60c20-40 0-60-30-100z" fill="#f2a33a"/><path d="M200 210c-14 22-24 40-12 65h24c12-25 2-43-12-65z" fill="#ffe08a"/><rect x="140" y="272" width="120" height="14" rx="7" fill="#6b3b1f"/><rect x="60" y="62" width="280" height="14" rx="4" fill="#5a3322"/>`}
 if(k==='night'){s=`<g fill="#fff">${Array.from({length:60},(_,i)=>`<circle cx="${(i*67)%400}" cy="${(i*41)%200}" r="${i%7?0.9:1.8}" opacity="${.5+(i%5)/10}"/>`).join('')}</g><circle cx="310" cy="60" r="20" fill="#f5f0d8"/><circle cx="318" cy="54" r="18" fill="${t.sky[0]}"/><path d="M0 240q80-60 170-20t140-30 90 20v90H0z" fill="#262a5a"/><path d="M0 265q120-30 240 0t160-10v45H0z" fill="#171a3d"/>`}
 return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${sky}${s}</svg>`;
}

// Journal stickers
export const STK = [['heart','<path d="M32 54S10 40 10 24a11 11 0 0 1 22-5 11 11 0 0 1 22 5c0 16-22 30-22 30z" fill="currentColor" opacity=".85"/>'],['dove','<g transform="scale(1.6)">'+SYM.dove+'</g>'],['cross','<path d="M32 8v48M18 22h28" stroke-width="7"/>'],['candle','<rect x="24" y="26" width="16" height="30" rx="3" fill="currentColor" opacity=".25"/><path d="M32 8c-5 7-5 12 0 14 5-2 5-7 0-14z" fill="#f2a33a" stroke="none"/>'],['sun','<circle cx="32" cy="32" r="12" fill="#f3c86a" stroke="none"/><path d="M32 6v8M32 50v8M6 32h8M50 32h8M13 13l6 6M45 45l6 6M13 51l6-6M45 19l6-6"/>'],['leaf','<path d="M12 52C12 26 28 12 54 10c0 26-16 42-42 42zM12 52 40 24"/>'],['lily','<g transform="scale(1.6)">'+SYM.lily+'</g>']];
export const WORDS = ['Thankful','Blessed','Joy','Amen'];
export const stkSVG = k => { const s = STK.find(x => x[0] === k); return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${s ? s[1] : ''}</svg>`; };
