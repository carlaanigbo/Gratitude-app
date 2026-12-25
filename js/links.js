// Turns web links typed in a post into tappable links. Everything else is escaped, so posts can never add their own HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
// https://…, www.…, or a bare address with a page after it, like youtu.be/abc. (No lookbehind: older iPhones can't read it.)
const LINK = /(^|[^\w@.\/-])((?:https?:\/\/|www\.)[^\s<>"“”«»]+|(?:[a-z0-9-]+\.)+(?:com|org|net|be|tv|me|co|app|church|info|io|ly|gl|es|fr|mx|uk|ca|ng)\/[^\s<>"“”«»]+)/gi;
const SHOW = 42; // longer links are shortened on screen; the tap still opens the full address

// A full stop, comma or bracket right after a link belongs to the sentence, not to the link.
function trimEnd(u){
  for (;;){
    const c = u.slice(-1);
    if (/[.,!?;:'’…*]/.test(c)) u = u.slice(0, -1);
    else if (c === ')' && u.split(')').length > u.split('(').length) u = u.slice(0, -1);
    else if (c === ']' && u.split(']').length > u.split('[').length) u = u.slice(0, -1);
    else return u;
  }
}
function parse(raw){
  let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch(e){ return null; }
  // "https://youtube.com@other-site.com" looks like YouTube but isn't: leave those as plain text.
  return u.username || u.password || !u.hostname.includes('.') ? null : u;
}
export function linkify(text){
  const s = String(text ?? ''); let out = '', at = 0;
  for (const m of s.matchAll(LINK)){
    const start = m.index + m[1].length, raw = trimEnd(m[2]), u = parse(raw);
    if (!u) continue;
    // Show the real site name first, so people can see where a link goes.
    let label = u.host.replace(/^www\./, '') + (u.pathname + u.search + u.hash).replace(/^\/$/, '');
    if (label.length > SHOW) label = label.slice(0, Math.max(SHOW, u.host.length)) + '…';
    out += esc(s.slice(at, start)) + `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer nofollow ugc">${esc(label)}</a>`;
    at = start + raw.length;
  }
  return out + esc(s.slice(at));
}
