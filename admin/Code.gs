/**
 * Gratitude app: admin Google Sheet.
 * Paste this whole file into Extensions > Apps Script (replacing what is there), save, then reload the Sheet.
 * A new menu "Gratitude admin" appears. Start with "1. Connect to the app".
 *
 * What it does
 *  - Gratitude / Prayer wall tabs (refreshed every 10 minutes): see every live post (with the real name, even for anonymous posts),
 *    tick "Delete?" and choose "Delete ticked posts" to remove offensive posts from the app.
 *  - Personal prayer tab: new requests arrive every 10 minutes and you get an email. Tap the WhatsApp
 *    link to start the chat. Tick "Done?" and choose "Close ticked requests": the number is deleted.
 *  - Verses tab: the 366 daily verses. Edit any cell, then choose "Upload verses to the app".
 *  - Members tab: everyone who has registered (name, email, dates). Refreshed every 10 minutes.
 *    It is a copy, so typing in it changes nothing in the app. If someone registered with a wrong email,
 *    choose "Change a member's email". They keep their account, and can then use "Forgot your password?" with the right email.
 *  - Announcements tab: banners shown at the top of the app. Fill a row, tick Show?, choose how often
 *    (Once, Once a day, Every visit), then choose "Publish announcements". Untick Show? to stop one.
 *  - Team profiles tab: up to 10 helper profiles. Type the name members see, pick an avatar, tick Active?.
 *    Members see them as ordinary members. Nobody can sign in with them, so they never like or pray.
 *  - Team posts tab: pick a team profile, Gratitude or Prayer, type the text and tick Post?. It goes to the app straight away.
 *    Changing the Text (or Anonymous?) of a sent row updates that post in the app.
 *  - Reports tab: posts that members reported (refreshed every 10 minutes, and you get an email for new ones).
 *    Tick "Delete post?" and choose "Delete ticked posts" to remove the post, or tick "Dismiss?" and choose
 *    "Dismiss ticked reports" if the post is fine. Either way the member who reported it no longer sees it.
 *  - Our team account: choose "Choose the Our team account" and type the email of the app account you post with.
 *    Its posts show the "Our team" badge on both walls, and only it can add a photo, short video or GIF.
 *  - Storage tab: how much of the free space is used (photos, videos and GIFs: 1 GB, database: 500 MB). Checked every
 *    10 minutes; you get an email (once a day) when either passes 80%. Videos and GIFs older than 6 months are
 *    removed by themselves (the text of the post stays), and so are clips of deleted posts.
 *  - Settings tab: the app's time zone (for the daily verse, monthly theme and reminders). Change it,
 *    then choose "Save settings to the app". Use names like America/Mexico_City or Europe/London.
 *  - Archive tab: one line per day with simple counts (no private details), kept for good.
 *
 * Keep this Sheet private. It holds the app's secret key in Script properties.
 */

var TZ = 'America/Mexico_City'; // replaced by the Settings tab once connected
function tz() { return PropertiesService.getScriptProperties().getProperty('TZ') || TZ; }

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Gratitude admin')
    .addItem('1. Connect to the app', 'connect')
    .addSeparator()
    .addItem('Refresh posts', 'refreshPosts')
    .addItem('Refresh members', 'refreshMembers')
    .addItem('Change a member\'s email', 'changeMemberEmail')
    .addItem('Delete ticked posts', 'deleteTicked')
    .addItem('Dismiss ticked reports', 'dismissTicked')
    .addSeparator()
    .addItem('Check for personal prayer requests', 'syncPersonal')
    .addItem('Close ticked requests', 'closeDone')
    .addSeparator()
    .addItem('Load verses from the app', 'loadVerses')
    .addItem('Upload verses to the app', 'uploadVerses')
    .addSeparator()
    .addItem('Publish announcements', 'publishAnnouncements')
    .addSeparator()
    .addItem('Save team profiles', 'saveTeamProfiles')
    .addItem('Send ticked team posts', 'sendTeamPostsMenu')
    .addSeparator()
    .addItem('Save settings to the app', 'saveSettings')
    .addSeparator()
    .addItem('Choose the Our team account', 'setTeamAccount')
    .addItem('Check storage', 'refreshStorageMenu')
    .addToUi();
}

// ---------- connection ----------
function connect() {
  var ui = SpreadsheetApp.getUi();
  var u = ui.prompt('Connect to the app (1 of 2)', 'Paste the Supabase Project URL (it looks like https://abcd.supabase.co):', ui.ButtonSet.OK_CANCEL);
  if (u.getSelectedButton() !== ui.Button.OK) return;
  var k = ui.prompt('Connect to the app (2 of 2)', 'Paste the SECRET key (Supabase > Project Settings > API Keys > secret, or the legacy service_role key). It stays inside this Sheet.', ui.ButtonSet.OK_CANCEL);
  if (k.getSelectedButton() !== ui.Button.OK) return;
  var props = PropertiesService.getScriptProperties();
  props.setProperty('URL', u.getResponseText().trim().replace(/\/+$/, ''));
  props.setProperty('KEY', k.getResponseText().trim());
  try { api('get', 'verses?select=month&limit=1'); } catch (e) { ui.alert('Could not connect: ' + e.message + '\n\nPlease check the URL and key and try again.'); return; }
  setupTabs(); teamSheets();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncPersonal').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(6).create();
  ScriptApp.newTrigger('onTeamPrayerEdit').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  loadSettings(); loadAnnouncements(); loadVerses(); refreshPosts(); refreshMembers(); syncPersonal();
  ui.alert('Connected. New personal prayer requests will be checked every 10 minutes and emailed to ' + Session.getEffectiveUser().getEmail() + '.');
}

function api(method, path, body, extraHeaders) {
  var p = PropertiesService.getScriptProperties(), key = p.getProperty('KEY'), url = p.getProperty('URL');
  if (!key || !url) throw new Error('Not connected yet. Choose "1. Connect to the app" first.');
  var headers = { apikey: key };
  if (key.indexOf('sb_') !== 0) headers.Authorization = 'Bearer ' + key; // legacy service_role key
  for (var h in (extraHeaders || {})) headers[h] = extraHeaders[h];
  var opt = { method: method, headers: headers, muteHttpExceptions: true, contentType: 'application/json' };
  if (body !== undefined) opt.payload = JSON.stringify(body);
  var r = UrlFetchApp.fetch(url + '/rest/v1/' + path, opt), code = r.getResponseCode(), text = r.getContentText();
  if (code >= 300) throw new Error('The app answered ' + code + ': ' + text.slice(0, 300));
  return text ? JSON.parse(text) : null;
}

// ---------- tabs ----------
var TABS = {
  'Gratitude':       ['Delete?', 'Posted', 'Name', 'Shown as', 'Text', 'Hearts', 'ID'],
  'Prayer wall':     ['Delete?', 'Posted', 'Name', 'Shown as', 'Text', 'Prayed by members', 'ID', 'Team prayers (type a number)'],
  'Personal prayer': ['Done?', 'Received', 'Name', 'WhatsApp', 'Best time', 'Request', 'ID'],
  'Verses':          ['month', 'day', 'theme', 'reference', 'text', 'reflection'],
  'Verse hearts':    ['Date', 'Verse', 'Hearts by members', 'Team hearts (type a number)'],
  'Announcements':   ['Show?', 'Icon', 'Title', 'Short text', 'Full text (Read more)', 'How often', 'Start date', 'End date', 'ID'],
  'Members':         ['Name', 'Email', 'Joined', 'Last signed in', 'Status'],
  'Team profiles':   ['#', 'Name shown in the app', 'Avatar', 'Active?', 'Status'],
  'Team posts':      ['Post?', 'Team profile', 'Type', 'Text', 'Characters', 'Anonymous?', 'Status', 'Posted', 'Post ID'],
  'Reports':         ['Delete post?', 'Reported', 'Reason', 'Note', 'Wall', 'Post text', 'Post ID', 'Posted by', 'Shown as', 'Reported by', 'Dismiss?', 'Report ID'],
  'Settings':        ['Setting', 'Value', 'Notes'],
  'Storage':         ['What', 'Used', 'Free limit', '% used', 'Status'],
  'Archive':         ['Date', 'Members', 'Gratitude posts this month', 'Prayers in last 24h', 'Personal requests waiting']
};
function sheet(name) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function setupTabs() { Object.keys(TABS).forEach(sheet); }
function clearBody(sh) { if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent().removeCheckboxes(); }
function fmt(iso) { return Utilities.formatDate(new Date(iso), tz(), 'd MMM yyyy HH:mm'); }

// ---------- moderation ----------
function refreshPosts() {
  try { ensureEditTrigger(); } catch (e) { console.log('edit trigger: ' + e.message); }
  var posts;
  try { posts = api('get', 'posts?select=id,kind,anon,text,created_at,extra_prayers,user_id,media_kind,author:profiles!posts_user_id_fkey(name),reactions(count)&order=created_at.desc&limit=1000'); }
  catch (e) { posts = api('get', 'posts?select=id,kind,anon,text,created_at,extra_prayers,user_id,author:profiles!posts_user_id_fkey(name),reactions(count)&order=created_at.desc&limit=1000'); } // before team-media.sql
  var team = teamIds(), ourTeam = ourTeamId();
  var byId = {}; posts.forEach(function (p) { byId[p.id] = p; });
  [['Gratitude', 'gratitude'], ['Prayer wall', 'prayer']].forEach(function (pair) {
    var sh = sheet(pair[0]), ticked = {}, prayer = pair[1] === 'prayer', width = TABS[pair[0]].length;
    sh.getRange(1, 1, 1, width).setValues([TABS[pair[0]]]).setFontWeight('bold');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().forEach(function (r) {
      if (r[0] === true) ticked[r[6]] = true;
      // Team prayers typed in the Sheet are sent to the app.
      var p = byId[r[6]];
      if (prayer && p && r[7] !== '') {
        var n = Math.max(0, Math.min(100000, Math.floor(Number(r[7]) || 0)));
        if (n !== (p.extra_prayers || 0)) { api('patch', 'posts?id=eq.' + p.id, { extra_prayers: n }); p.extra_prayers = n; }
      }
    });
    clearBody(sh);
    var rows = posts.filter(function (p) { return p.kind === pair[1]; }).map(function (p) {
      var row = [ticked[p.id] === true, fmt(p.created_at), p.user_id === ourTeam ? 'Our team' : ((p.author && p.author.name) || '?') + (team[p.user_id] ? ' (team)' : ''), p.user_id === ourTeam ? 'Our team badge' : p.anon ? 'Anonymous' : 'Name', p.text + (p.media_kind === 'video' ? '  [video]' : p.media_kind === 'gif' ? '  [GIF]' : p.media_kind === 'image' ? '  [photo]' : ''), (p.reactions && p.reactions[0] ? p.reactions[0].count : 0), p.id];
      if (prayer) row.push(p.extra_prayers || 0);
      return row;
    });
    if (rows.length) { sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows); sh.getRange(2, 1, rows.length, 1).insertCheckboxes(); }
    sh.getRange('E:E').setWrap(true);
    if (prayer) sh.getRange(1, 8, Math.max(rows.length + 1, 2), 1).setBackground('#efe6f7');
  });
  try { refreshVerseHearts(); } catch (e) { console.log('verse hearts: ' + e.message); }
  try { refreshReports(); } catch (e) { console.log('reports: ' + e.message); }
}
// ---------- reports from members ----------
var REASONS = { unkind: 'Unkind or offensive', spam: 'Spam or advertising', offtopic: 'Not about gratitude or prayer', danger: 'Someone may be in danger', other: 'Something else' };
function refreshReports() {
  var sh = sheet('Reports'), width = TABS['Reports'].length, del = {}, dis = {};
  sh.getRange(1, 1, 1, width).setValues([TABS['Reports']]).setFontWeight('bold');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().forEach(function (r) {
    if (r[0] === true) del[r[6]] = true;
    if (r[10] === true) dis[r[11]] = true;
  });
  var rows = api('get', 'reports?select=id,created_at,reason,note,post_id,post:posts(kind,text,anon,author:profiles!posts_user_id_fkey(name)),reporter:profiles!reports_reporter_fk(name)&dismissed=eq.false&order=created_at.desc&limit=500');
  clearBody(sh);
  var out = rows.map(function (r) {
    var p = r.post || {};
    return [del[r.post_id] === true, fmt(r.created_at), REASONS[r.reason] || r.reason, r.note || '', p.kind === 'prayer' ? 'Prayer wall' : 'Gratitude', p.text || '', r.post_id,
      (p.author && p.author.name) || '?', p.anon ? 'Anonymous' : 'Name', (r.reporter && r.reporter.name) || '?', dis[r.id] === true, r.id];
  });
  if (out.length) {
    sh.getRange(2, 1, out.length, width).setValues(out);
    sh.getRange(2, 1, out.length, 1).insertCheckboxes(); sh.getRange(2, 11, out.length, 1).insertCheckboxes();
  }
  sh.getRange('F:F').setWrap(true); sh.setColumnWidth(6, 320);
}
function dismissTicked() {
  var ui = SpreadsheetApp.getUi(), sh = sheet('Reports'), ids = [];
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues().forEach(function (r) { if (r[10] === true && r[11]) ids.push(r[11]); });
  if (!ids.length) { ui.alert('Tick "Dismiss?" next to the reports that need no action first.'); return; }
  api('patch', 'reports?id=in.(' + ids.join(',') + ')', { dismissed: true });
  refreshReports(); ui.alert(ids.length + ' report(s) dismissed. The posts stay in the app.');
}
// Emails you when members report posts (checked every 10 minutes).
function checkNewReports() {
  var props = PropertiesService.getScriptProperties(), last = Number(props.getProperty('LAST_REPORT') || 0);
  var rows = api('get', 'reports?select=id,reason,note,post:posts(kind,text)&id=gt.' + last + '&order=id.asc');
  if (!rows.length) return;
  props.setProperty('LAST_REPORT', String(rows[rows.length - 1].id));
  var body = rows.map(function (r) { var p = r.post || {};
    return (REASONS[r.reason] || r.reason) + (r.note ? ': ' + r.note : '') + '\n' + (p.kind === 'prayer' ? 'Prayer wall' : 'Gratitude') + ': "' + (p.text || '') + '"'; }).join('\n\n');
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), rows.length + ' post' + (rows.length > 1 ? 's' : '') + ' reported in the Gratitude app',
    body + '\n\nSee the Reports tab: ' + SpreadsheetApp.getActive().getUrl());
}
// Sends a Team prayers number to the app as soon as it is typed (no refresh needed).
function onTeamPrayerEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  if (sh.getName() === 'Team profiles' && e.range.getLastRow() >= 2) { saveTeamProfiles(true); return; }
  if (sh.getName() === 'Team posts' && e.range.getLastRow() >= 2) {
    if (e.range.getColumn() <= 6 && e.range.getLastColumn() >= 4) updateTeamPosts(Math.max(2, e.range.getRow()), e.range.getLastRow());
    sendTeamPosts(true); return;
  }
  if (sh.getName() === 'Verse hearts' && e.range.getColumn() <= 4 && e.range.getLastColumn() >= 4 && e.range.getLastRow() >= 2) {
    var f = Math.max(2, e.range.getRow());
    sh.getRange(f, 1, e.range.getLastRow() - f + 1, 4).getValues().forEach(function (r) {
      if (!r[0] || r[3] === '') return;
      var v = Math.max(0, Math.min(100000, Math.floor(Number(r[3]) || 0)));
      try { api('post', 'verse_hearts_extra?on_conflict=day', { day: String(r[0]), extra: v }, { Prefer: 'resolution=merge-duplicates' }); } catch (err) { console.log('team hearts: ' + err.message); }
    });
    SpreadsheetApp.getActive().toast('Team hearts sent to the app', 'Gratitude admin', 3);
    return;
  }
  if (sh.getName() !== 'Prayer wall' || e.range.getColumn() > 8 || e.range.getLastColumn() < 8 || e.range.getRow() < 2) return;
  var first = Math.max(2, e.range.getRow()), n = e.range.getLastRow() - first + 1; if (n < 1) return;
  sh.getRange(first, 7, n, 2).getValues().forEach(function (r) {
    if (!r[0] || r[1] === '') return;
    var v = Math.max(0, Math.min(100000, Math.floor(Number(r[1]) || 0)));
    try { api('patch', 'posts?id=eq.' + r[0], { extra_prayers: v }); } catch (err) { console.log('team prayers: ' + err.message); }
  });
  SpreadsheetApp.getActive().toast('Team prayers sent to the app', 'Gratitude admin', 3);
}
function ensureEditTrigger() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'onTeamPrayerEdit'; });
  if (!has) ScriptApp.newTrigger('onTeamPrayerEdit').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
}
// Hearts for the verse of the day: the last 60 days, newest first. Team hearts typed here go to the app.
function refreshVerseHearts() {
  var sh = sheet('Verse hearts'), width = TABS['Verse hearts'].length;
  sh.getRange(1, 1, 1, width).setValues([TABS['Verse hearts']]).setFontWeight('bold');
  var rows = api('post', 'rpc/admin_verse_hearts', {}), byDay = {};
  rows.forEach(function (r) { byDay[r.day] = r; });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
    var day = String(r[0]), x = byDay[day]; if (!x || r[3] === '') return;
    var n = Math.max(0, Math.min(100000, Math.floor(Number(r[3]) || 0)));
    if (n !== x.extra) { api('post', 'verse_hearts_extra?on_conflict=day', { day: day, extra: n }, { Prefer: 'resolution=merge-duplicates' }); x.extra = n; }
  });
  var refs = {}; api('get', 'verses?select=month,day,reference').forEach(function (v) { refs[v.month + '-' + v.day] = v.reference; });
  clearBody(sh);
  var out = rows.map(function (r) { var p = r.day.split('-'); return [r.day, refs[Number(p[1]) + '-' + Number(p[2])] || '', r.members, r.extra]; });
  if (out.length) { sh.getRange(2, 1, out.length, 1).setNumberFormat('@'); sh.getRange(2, 1, out.length, 4).setValues(out); }
  sh.getRange(1, 4, Math.max(out.length + 1, 2), 1).setBackground('#efe6f7');
}
function deleteTicked() {
  var ui = SpreadsheetApp.getUi(), ids = [];
  ['Gratitude', 'Prayer wall', 'Reports'].forEach(function (n) {
    var sh = sheet(n); if (sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(function (r) { if (r[0] === true && r[6] && ids.indexOf(r[6]) < 0) ids.push(r[6]); });
  });
  if (!ids.length) { ui.alert('Tick the "Delete?" box next to the posts you want to remove first.'); return; }
  if (ui.alert('Delete ' + ids.length + ' post(s) from the app for everyone?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  api('delete', 'posts?id=in.(' + ids.join(',') + ')');
  refreshPosts(); ui.alert(ids.length + ' post(s) deleted.');
}

// ---------- personal prayer ----------
function syncPersonal() {
  try { sendTeamPosts(true); } catch (e) { console.log('team posts: ' + e.message); }
  try { refreshPosts(); } catch (e) { console.log('refreshPosts: ' + e.message); }
  try { refreshMembers(); } catch (e) { console.log('refreshMembers: ' + e.message); }
  try { checkNewReports(); } catch (e) { console.log('reports email: ' + e.message); }
  try { tidyPersonal(); } catch (e) { console.log('tidy personal: ' + e.message); }
  try { tidyMedia(); } catch (e) { console.log('tidy media: ' + e.message); }
  try { refreshStorage(); } catch (e) { console.log('storage: ' + e.message); }
  var sh = sheet('Personal prayer'), props = PropertiesService.getScriptProperties();
  var last = Number(props.getProperty('LAST_PERSONAL') || 0);
  var rows = api('get', 'personal_prayers?select=*&id=gt.' + last + '&order=id.asc');
  if (!rows.length) return;
  var out = rows.map(function (r) {
    var digits = String(r.whatsapp).replace(/[^0-9]/g, '');
    var msg = encodeURIComponent('Hello ' + r.name + ', this is the prayer team. Thank you for your prayer request.');
    return [false, fmt(r.created_at), r.name, '=HYPERLINK("https://wa.me/' + digits + '?text=' + msg + '","' + String(r.whatsapp).replace(/"/g, '') + '")', r.best_time, r.message, r.id];
  });
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 1, out.length, out[0].length).setValues(out); sh.getRange(start, 1, out.length, 1).insertCheckboxes(); sh.getRange('F:F').setWrap(true);
  props.setProperty('LAST_PERSONAL', String(rows[rows.length - 1].id));
  var body = rows.map(function (r) { return r.name + ' (' + r.best_time + ')\n' + r.message + '\nWhatsApp: https://wa.me/' + String(r.whatsapp).replace(/[^0-9]/g, ''); }).join('\n\n');
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), rows.length + ' new personal prayer request' + (rows.length > 1 ? 's' : ''),
    body + '\n\nOpen the admin Sheet: ' + SpreadsheetApp.getActive().getUrl());
}
// When a member deletes their account, their open requests leave the app; remove them from this tab too.
function tidyPersonal() {
  var sh = sheet('Personal prayer'); if (sh.getLastRow() < 2) return;
  var live = {}; api('get', 'personal_prayers?select=id').forEach(function (r) { live[r.id] = true; });
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    var r = vals[i]; if (!r[6] || r[3] === 'closed' || live[r[6]]) continue;
    sh.deleteRow(i + 2);
  }
}
function closeDone() {
  var ui = SpreadsheetApp.getUi(), sh = sheet('Personal prayer'); if (sh.getLastRow() < 2) return;
  var range = sh.getRange(2, 1, sh.getLastRow() - 1, 7), vals = range.getValues(), ids = [];
  vals.forEach(function (r, i) { if (r[0] === true && r[6] && r[3] !== 'closed') { ids.push(r[6]); sh.getRange(i + 2, 4).setValue('closed'); } });
  if (!ids.length) { ui.alert('Tick "Done?" next to the requests you have answered first.'); return; }
  api('delete', 'personal_prayers?id=in.(' + ids.join(',') + ')');
  ui.alert(ids.length + ' request(s) closed. The WhatsApp numbers were deleted from the app and from this Sheet.');
}

// ---------- verses ----------
function loadVerses() {
  var v = api('get', 'verses?select=month,day,theme,reference,text,reflection&order=month.asc,day.asc');
  var sh = sheet('Verses'); clearBody(sh);
  if (v.length) sh.getRange(2, 1, v.length, 6).setValues(v.map(function (r) { return [r.month, r.day, r.theme, r.reference, r.text, r.reflection]; }));
  sh.getRange('E:F').setWrap(true);
}
function uploadVerses() {
  var ui = SpreadsheetApp.getUi(), sh = sheet('Verses'); if (sh.getLastRow() < 2) return;
  var bad = [], rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().filter(function (r) { return r[0] !== ''; }).map(function (r, i) {
    var o = { month: Number(r[0]), day: Number(r[1]), theme: String(r[2]).trim(), reference: String(r[3]).trim(), text: String(r[4]).trim(), reflection: String(r[5]).trim() };
    if (!(o.month >= 1 && o.month <= 12 && o.day >= 1 && o.day <= 31 && o.reference && o.text)) bad.push(i + 2);
    return o;
  });
  if (bad.length) { ui.alert('Please fix row(s) ' + bad.join(', ') + ': each needs a month, day, reference and text.'); return; }
  api('post', 'verses?on_conflict=month,day', rows, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  ui.alert(rows.length + ' verses uploaded. Phones show the new verse from the next day.');
}

// ---------- daily ----------
function daily() {
  refreshPosts(); refreshMembers();
  var members = api('post', 'rpc/admin_members', {}).filter(function (r) { return !r.deactivated; }).length;
  var monthStart = encodeURIComponent(Utilities.formatDate(new Date(), tz(), "yyyy-MM-01'T'00:00:00XXX"));
  var grat = api('get', 'posts?select=id&kind=eq.gratitude&created_at=gte.' + monthStart).length;
  var dayAgo = new Date(Date.now() - 864e5).toISOString();
  var pray = api('get', 'posts?select=id&kind=eq.prayer&created_at=gt.' + encodeURIComponent(dayAgo)).length;
  var waiting = api('get', 'personal_prayers?select=id').length;
  sheet('Archive').appendRow([Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd'), members, grat, pray, waiting]);
}

// ---------- settings ----------
function loadSettings() {
  var rows = api('get', 'app_settings?select=key,value&order=key.asc'), sh = sheet('Settings'); clearBody(sh);
  var notes = { timezone: 'Used for the daily verse, monthly theme and reminders. Examples: America/Mexico_City, Europe/London, Africa/Lagos' };
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows.map(function (r) { return [r.key, r.value, notes[r.key] || '']; }));
  rows.forEach(function (r) { if (r.key === 'timezone') PropertiesService.getScriptProperties().setProperty('TZ', r.value); });
}
function saveSettings() {
  var ui = SpreadsheetApp.getUi(), sh = sheet('Settings'); if (sh.getLastRow() < 2) return;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().filter(function (r) { return r[0] !== ''; })
    .map(function (r) { return { key: String(r[0]).trim(), value: String(r[1]).trim() }; });
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].key === 'timezone') {
      try { Utilities.formatDate(new Date(), rows[i].value, 'Z'); } catch (e) { ui.alert('"' + rows[i].value + '" is not a time zone name. Try America/Mexico_City.'); return; }
      if (!/^[A-Za-z]+\/[A-Za-z_\/]+$/.test(rows[i].value)) { ui.alert('Please write the time zone like America/Mexico_City.'); return; }
    }
  }
  api('post', 'app_settings?on_conflict=key', rows, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  loadSettings(); ui.alert('Settings saved to the app.');
}

// ---------- members ----------
function refreshMembers() {
  var rows = api('post', 'rpc/admin_members', {}), sh = sheet('Members'); clearBody(sh);
  if (rows.length) sh.getRange(2, 1, rows.length, 5).setValues(rows.map(function (r) {
    return [r.name, r.email, fmt(r.joined), r.last_sign_in ? fmt(r.last_sign_in) : '', r.deactivated ? 'Deactivated' : 'Active'];
  }));
}

// Every login in the app: [{ id, email, ... }].
function allLogins() {
  var out = [];
  for (var page = 1; page < 500; page++) {
    var res = authApi('get', 'admin/users?page=' + page + '&per_page=200'), users = (res && res.users) || [];
    out = out.concat(users);
    if (users.length < 200) break;
  }
  return out;
}
// For someone who registered with a mistyped email: moves their account to the right address.
// Their password, posts and journal stay as they are.
function changeMemberEmail() {
  var ui = SpreadsheetApp.getUi(), title = 'Change a member\'s email';
  var a = ui.prompt(title + ' (1 of 2)', 'Type the member\'s name as it shows in the app, or the email they registered with (the wrong one):', ui.ButtonSet.OK_CANCEL);
  var who = a.getResponseText().trim().toLowerCase();
  if (a.getSelectedButton() !== ui.Button.OK || !who) return;
  var names = {}, team = teamIds(), logins = allLogins();
  api('get', 'profiles?select=id,name').forEach(function (p) { names[p.id] = String(p.name || '').trim(); });
  var members = logins.filter(function (u) { return names[u.id] !== undefined && !team[u.id]; });
  var found = members.filter(function (u) { return String(u.email).toLowerCase() === who; });
  if (!found.length) found = members.filter(function (u) { return names[u.id].toLowerCase() === who; });
  if (!found.length) {
    refreshMembers();
    ui.alert('No member has that name or email. The Members tab now shows the emails the app has. Copy the wrong email from there and try again.'); return;
  }
  if (found.length > 1) {
    ui.alert('More than one member has that name:\n\n' + found.map(function (u) { return u.email; }).join('\n') + '\n\nPlease try again and type the wrong email instead of the name.'); return;
  }
  var m = found[0], name = names[m.id] || 'This member';
  var b = ui.prompt(title + ' (2 of 2)', name + ' is registered with: ' + m.email + '\n\nType the RIGHT email:', ui.ButtonSet.OK_CANCEL);
  var email = b.getResponseText().trim().toLowerCase();
  if (b.getSelectedButton() !== ui.Button.OK || !email) return;
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@.,;]+$/.test(email)) { ui.alert('"' + email + '" does not look like an email address. Nothing was changed.'); return; }
  if (email === String(m.email).toLowerCase()) { ui.alert('That is already the email on this account. Nothing was changed.'); return; }
  var taken = 'Another account already uses ' + email + ', perhaps because they registered again. Nothing was changed.';
  if (logins.some(function (u) { return String(u.email).toLowerCase() === email; })) { ui.alert(taken); return; }
  if (ui.alert('Please check the spelling', name + '\n\nFrom: ' + m.email + '\nTo: ' + email + '\n\nIs this right?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  try { authApi('put', 'admin/users/' + m.id, { email: email, email_confirm: true }); }
  catch (e) { ui.alert(/email_exists|already been registered/i.test(e.body || '') ? taken : 'The email was not changed. ' + e.message); return; }
  refreshMembers();
  ui.alert('Done. ' + name + ' now signs in with ' + email + '.\n\nThe password is the same as before. If they forgot it, they can tap "Forgot your password?" on the sign-in screen and type the new email.');
}

// ---------- announcements ----------
var FREQ = { 'Once': 'once', 'Once a day': 'daily', 'Every visit': 'always' };
function annSheet() {
  var sh = sheet('Announcements');
  if (sh.getMaxRows() > 1) {
    sh.getRange(2, 1, sh.getMaxRows() - 1, 1).insertCheckboxes();
    sh.getRange(2, 6, sh.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(FREQ), true).build());
    sh.getRange(2, 7, sh.getMaxRows() - 1, 2).setNumberFormat('yyyy-mm-dd').setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).setHelpText('Double-click to pick a date, or leave empty').build());
    sh.getRange('D:E').setWrap(true);
  }
  return sh;
}
function loadAnnouncements() {
  var rows = api('get', 'announcements?select=*&order=id.asc'), sh = annSheet();
  var back = {}; Object.keys(FREQ).forEach(function (k) { back[FREQ[k]] = k; });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 9).clearContent();
  annSheet();
  if (!rows.length) {
    sh.getRange(2, 1, 1, 8).setValues([[false, '🙏', 'Welcome to Gratitude app', 'Read today’s verse, give thanks and pray for one another.', 'This is an example announcement. Change the words, tick Show?, then choose Gratitude admin > Publish announcements.', 'Once', '', '']]);
    return;
  }
  sh.getRange(2, 1, rows.length, 9).setValues(rows.map(function (r) {
    return [r.active, r.icon, r.title, r.summary, r.body, back[r.frequency] || 'Once', r.starts ? new Date(r.starts + 'T12:00:00') : '', r.ends ? new Date(r.ends + 'T12:00:00') : '', r.id];
  }));
}
function publishAnnouncements() {
  var ui = SpreadsheetApp.getUi(), sh = annSheet(); if (sh.getLastRow() < 2) return;
  var range = sh.getRange(2, 1, sh.getLastRow() - 1, 9), vals = range.getValues(), out = [], bad = [];
  var maxId = vals.reduce(function (m, r) { return Math.max(m, Number(r[8]) || 0); }, 0);
  var badDates = [];
  var d = function (v, row) {
    if (v instanceof Date) return Utilities.formatDate(v, tz(), 'yyyy-MM-dd');
    var t = String(v).trim(); if (!t) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    badDates.push(row); return null;
  };
  vals.forEach(function (r, i) {
    if (String(r[2]).trim() === '') return;
    if (!r[8]) { r[8] = ++maxId; sh.getRange(i + 2, 9).setValue(r[8]); }
    var f = FREQ[String(r[5]).trim()]; if (!f) bad.push(i + 2);
    out.push({ id: Number(r[8]), active: r[0] === true, icon: String(r[1]).trim() || '✨', title: String(r[2]).trim().slice(0, 80),
      summary: String(r[3]).trim().slice(0, 300), body: String(r[4]).trim().slice(0, 5000), frequency: f || 'once',
      starts: d(r[6], i + 2), ends: d(r[7], i + 2), updated_at: new Date().toISOString() });
  });
  if (badDates.length) { ui.alert('Please fix the dates in row(s) ' + badDates.join(', ') + '. Double-click the date cell and pick a day from the calendar, or leave it empty.'); return; }
  if (bad.length) { ui.alert('Please choose How often (Once, Once a day or Every visit) in row(s) ' + bad.join(', ') + '.'); return; }
  if (out.length) api('post', 'announcements?on_conflict=id', out, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  var keep = out.map(function (o) { return o.id; });
  api('delete', 'announcements?id=not.in.(' + (keep.length ? keep.join(',') : '0') + ')');
  var live = out.filter(function (o) { return o.active; }).length;
  ui.alert('Announcements published. ' + live + ' showing in the app. Members see them the next time they open it.');
}

// ---------- team profiles and team posts ----------
// Team profiles are real profiles in the app (so they look like everyone else), each with its own
// login that nobody knows and that is blocked, so nobody can ever sign in, like or pray with them.
var FIGS = ['Noah', 'Moses', 'David', 'Daniel', 'Peter', 'Paul', 'Sarah', 'Miriam', 'Deborah', 'Ruth', 'Esther', 'Mary'];
var TEAM_DEFAULTS = [['Grace', 'Ruth'], ['Samuel', 'David'], ['Hannah', 'Miriam'], ['Joseph', 'Noah'], ['Lucía', 'Esther'],
  ['Elijah', 'Moses'], ['Naomi', 'Sarah'], ['Gabriel', 'Peter'], ['Rebecca', 'Mary'], ['Daniel', 'Daniel']];
var TEXT_LIMIT = 280; // same limit as the app
var POST_ROWS = 300;

function authApi(method, path, body) {
  var p = PropertiesService.getScriptProperties(), key = p.getProperty('KEY'), url = p.getProperty('URL');
  if (!key || !url) throw new Error('Not connected yet. Choose "1. Connect to the app" first.');
  var headers = { apikey: key };
  if (key.indexOf('sb_') !== 0) headers.Authorization = 'Bearer ' + key; // legacy service_role key
  var opt = { method: method, headers: headers, muteHttpExceptions: true, contentType: 'application/json' };
  if (body !== undefined) opt.payload = JSON.stringify(body);
  var r = UrlFetchApp.fetch(url + '/auth/v1/' + path, opt), code = r.getResponseCode(), text = r.getContentText();
  if (code >= 300) { var err = new Error('The app answered ' + code + ': ' + text.slice(0, 300)); err.code = code; err.body = text; throw err; }
  return text ? JSON.parse(text) : null;
}
// { profile id: true } for every team profile (empty if team-profiles.sql has not been run yet).
function teamIds() {
  var out = {};
  try { api('get', 'team_profiles?select=id').forEach(function (t) { out[t.id] = true; }); } catch (e) { console.log('team ids: ' + e.message); }
  return out;
}
function teamSheets() {
  var ss = SpreadsheetApp.getActive(), isNew = !ss.getSheetByName('Team profiles');
  var tp = sheet('Team profiles');
  if (isNew || tp.getLastRow() < 2) {
    tp.getRange(2, 1, 10, 5).setValues(TEAM_DEFAULTS.map(function (d, i) { return [i + 1, d[0], d[1], false, 'Not created yet. Change the name if you like, then tick Active?']; }));
  }
  tp.getRange(2, 3, 10, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(FIGS, true).setAllowInvalid(false).build());
  tp.getRange(2, 4, 10, 1).insertCheckboxes();
  tp.getRange(2, 1, 10, 1).setFontColor('#888888');
  tp.setColumnWidth(2, 200); tp.setColumnWidth(5, 380);
  var ps = sheet('Team posts');
  ps.getRange(1, 1, 1, TABS['Team posts'].length).setValues([TABS['Team posts']]).setFontWeight('bold');
  ps.getRange(2, 1, POST_ROWS, 1).insertCheckboxes();
  ps.getRange(2, 6, POST_ROWS, 1).insertCheckboxes();
  ps.getRange(2, 3, POST_ROWS, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Gratitude', 'Prayer'], true).setAllowInvalid(false).build());
  ps.getRange(2, 5, POST_ROWS, 1).setFormulas(Array.apply(null, Array(POST_ROWS)).map(function (_, i) { var r = i + 2; return ['=IF(D' + r + '="","",LEN(TRIM(D' + r + '))&" / ' + TEXT_LIMIT + '")']; }));
  ps.setColumnWidth(4, 380); ps.getRange('D:D').setWrap(true); ps.setColumnWidth(7, 260);
  teamDropdown();
}
// The Team profile dropdown in Team posts lists the active team names.
function teamDropdown() {
  var names = teamRows().filter(function (r) { return r.active && r.name; }).map(function (r) { return r.name; });
  var rule = names.length ? SpreadsheetApp.newDataValidation().requireValueInList(names, true).setAllowInvalid(true).build() : null;
  sheet('Team posts').getRange(2, 2, POST_ROWS, 1).setDataValidation(rule);
}
function teamRows() {
  var sh = sheet('Team profiles'); if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, Math.min(10, sh.getLastRow() - 1), 4).getValues().map(function (r, i) {
    return { row: i + 2, slot: i + 1, name: String(r[1]).trim(), fig: FIGS.indexOf(String(r[2]).trim()), active: r[3] === true };
  });
}
function withLock(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('The Sheet is busy. Please try again in a minute.');
  try { return fn(); } finally { lock.releaseLock(); }
}
// Creates the login for a team profile (once). Returns its profile id.
function createTeamLogin(slot, name) {
  var email = 'team-' + slot + '@gratitude-team.invalid', id;
  try {
    id = authApi('post', 'admin/users', { email: email, password: Utilities.getUuid() + Utilities.getUuid(), email_confirm: true,
      user_metadata: { name: name }, ban_duration: '876000h' }).id;
  } catch (e) {
    if (e.code !== 422) throw e; // already made on an earlier try: find it
    for (var page = 1; !id && page < 50; page++) {
      var res = authApi('get', 'admin/users?page=' + page + '&per_page=200'), users = (res && res.users) || [];
      users.forEach(function (u) { if (String(u.email).toLowerCase() === email) id = u.id; });
      if (users.length < 200) break;
    }
    if (!id) throw e;
  }
  authApi('put', 'admin/users/' + id, { ban_duration: '876000h' }); // nobody can ever sign in
  api('post', 'team_profiles?on_conflict=slot', { id: id, slot: slot }, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  return id;
}
function saveTeamProfiles(silent) {
  if (!SpreadsheetApp.getActive().getSheetByName('Team profiles')) {
    teamSheets();
    if (!silent) SpreadsheetApp.getUi().alert('Two new tabs were added: Team profiles and Team posts.\n\nIn Team profiles, change the names if you like, pick avatars, then tick Active? to create each profile.');
    return;
  }
  var msg = withLock(function () {
    var sh = sheet('Team profiles'), rows = teamRows(), bySlot = {}, made = 0, saved = 0, problems = 0;
    api('get', 'team_profiles?select=id,slot').forEach(function (t) { bySlot[t.slot] = t.id; });
    var seen = {};
    rows.forEach(function (r) {
      var status;
      if (!r.name) status = 'Please type a name.';
      else if (r.name.length > 30) status = 'The name is too long (' + r.name.length + ' of 30 letters).';
      else if (seen[r.name.toLowerCase()]) status = 'Another team profile already has this name. Please choose a different one.';
      else if (r.fig < 0) status = 'Please pick an avatar from the list.';
      if (r.name) seen[r.name.toLowerCase()] = true;
      if (status) { problems++; sh.getRange(r.row, 5).setValue(status); return; }
      if (!bySlot[r.slot] && !r.active) { sh.getRange(r.row, 5).setValue('Not created yet. Tick Active? to create it.'); return; }
      try {
        if (!bySlot[r.slot]) { bySlot[r.slot] = createTeamLogin(r.slot, r.name); made++; }
        api('patch', 'profiles?id=eq.' + bySlot[r.slot], { name: r.name, fig: r.fig, photo: null, onboarded: true, deactivated: !r.active });
        saved++;
        sh.getRange(r.row, 5).setValue(r.active ? 'Live in the app. Saved ' + Utilities.formatDate(new Date(), tz(), 'd MMM HH:mm') : 'Hidden: this profile and its posts are hidden from members.');
      } catch (e) { problems++; sh.getRange(r.row, 5).setValue('Could not save: ' + e.message); }
    });
    teamDropdown();
    return saved + ' team profile(s) saved' + (made ? ', ' + made + ' new' : '') + (problems ? '. Please check the Status column.' : '.');
  });
  if (silent) SpreadsheetApp.getActive().toast(msg, 'Gratitude admin', 4); else SpreadsheetApp.getUi().alert(msg);
}
function sendTeamPostsMenu() { sendTeamPosts(false); }
// Sends every ticked team post that has not gone yet.
function sendTeamPosts(silent) {
  var ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('Team posts')) return;
  var msg = withLock(function () {
    var sh = sheet('Team posts'); if (sh.getLastRow() < 2) return '';
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues(), ids = null, sent = 0, problems = 0;
    vals.forEach(function (r, i) {
      if (r[0] !== true || r[8] !== '') return;
      var row = i + 2, name = String(r[1]).trim(), type = String(r[2]).trim(), text = String(r[3]).trim();
      var fail = function (m) { problems++; sh.getRange(row, 1).setValue(false); sh.getRange(row, 7).setValue(m); };
      if (!name) return fail('Please choose a team profile, then tick Post? again.');
      if (type !== 'Gratitude' && type !== 'Prayer') return fail('Please choose Gratitude or Prayer, then tick Post? again.');
      if (!text) return fail('Please type the text, then tick Post? again.');
      if (text.length > TEXT_LIMIT) return fail('Too long: ' + text.length + ' of ' + TEXT_LIMIT + ' characters. Please shorten it, then tick Post? again.');
      if (!ids) { ids = {}; var tb = {}; api('get', 'team_profiles?select=id,slot').forEach(function (t) { tb[t.slot] = t.id; });
        teamRows().forEach(function (t) { if (t.active && tb[t.slot] && t.name) ids[t.name.toLowerCase()] = tb[t.slot]; }); }
      var uid = ids[name.toLowerCase()];
      if (!uid) return fail('"' + name + '" is not an active team profile. Check the Team profiles tab, then tick Post? again.');
      try {
        var p = api('post', 'posts', { kind: type === 'Prayer' ? 'prayer' : 'gratitude', user_id: uid, anon: r[5] === true, text: text }, { Prefer: 'return=representation' })[0];
        sh.getRange(row, 7, 1, 3).setValues([['Posted ✓ (members see it next time they open the app)', fmt(p.created_at), p.id]]);
        sent++;
      } catch (e) {
        fail(/a lot today/.test(e.message) ? 'This profile has posted 20 times today. Please try tomorrow or use another profile.' : 'Could not post: ' + e.message);
      }
    });
    return sent || problems ? sent + ' team post(s) sent to the app' + (problems ? '. Please check the Status column.' : '.') : '';
  });
  if (silent) { if (msg) ss.toast(msg, 'Gratitude admin', 4); }
  else SpreadsheetApp.getUi().alert(msg || 'Tick Post? next to the team posts you want to send first.');
}
// Text or Anonymous? changed on a row that was already sent: update that post in the app
// (it keeps its time and its prayed count).
function updateTeamPosts(first, last) {
  var msg = withLock(function () {
    var sh = sheet('Team posts'); last = Math.min(last, sh.getLastRow()); if (last < first) return '';
    var done = 0, problems = 0;
    sh.getRange(first, 1, last - first + 1, 9).getValues().forEach(function (r, i) {
      if (r[8] === '' || !r[8]) return;
      var row = first + i, text = String(r[3]).trim();
      if (!text) { problems++; sh.getRange(row, 7).setValue('The text is empty, so the post in the app was not changed. To remove it, use Delete? in the ' + (String(r[2]) === 'Prayer' ? 'Prayer wall' : 'Gratitude') + ' tab.'); return; }
      if (text.length > TEXT_LIMIT) { problems++; sh.getRange(row, 7).setValue('Too long: ' + text.length + ' of ' + TEXT_LIMIT + ' characters, so the post in the app was not changed. Please shorten it.'); return; }
      try {
        var res = api('patch', 'posts?id=eq.' + r[8], { text: text, anon: r[5] === true }, { Prefer: 'return=representation' });
        if (!res || !res.length) { problems++; sh.getRange(row, 7).setValue('This post is no longer in the app (deleted or expired).'); return; }
        done++; sh.getRange(row, 7).setValue('Updated ✓ ' + Utilities.formatDate(new Date(), tz(), 'd MMM HH:mm') + ' (members see it next time they open the app)');
      } catch (e) { problems++; sh.getRange(row, 7).setValue('Could not update: ' + e.message); }
    });
    return done || problems ? done + ' team post(s) updated in the app' + (problems ? '. Please check the Status column.' : '.') : '';
  });
  if (msg) SpreadsheetApp.getActive().toast(msg, 'Gratitude admin', 4);
}

// ---------- "Our team" account, videos and storage ----------
function ourTeamId() {
  try { var r = api('get', 'team_admin?select=user_id&limit=1'); return r.length ? r[0].user_id : null; } catch (e) { return null; }
}
function setTeamAccount() {
  var ui = SpreadsheetApp.getUi(), now = '';
  try { now = api('post', 'rpc/admin_team_email', {}) || ''; } catch (e) {
    ui.alert('Please run supabase/team-media.sql in Supabase first (SQL Editor > New query > paste > Run).'); return;
  }
  var r = ui.prompt('Choose the Our team account', (now ? 'Right now it is: ' + now + '\n\n' : '') +
    'Type the email of the app account you will post with. Its posts show the "Our team" badge, and only it can add videos and GIFs. (Sign up in the app with that email first.)', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !r.getResponseText().trim()) return;
  try { api('post', 'rpc/admin_set_team', { p_email: r.getResponseText().trim() }); }
  catch (e) { var m = /No account uses[^"]*/.exec(e.message); ui.alert(m ? m[0] : e.message); return; }
  refreshPosts();
  ui.alert('Done. ' + r.getResponseText().trim() + ' is now the Our team account. Sign out of the app and sign in again on that account to see the "Add a video or GIF" button.');
}
// Removes video files no post uses any more: clips older than 6 months, deleted posts, expired prayers.
function tidyMedia() {
  var names = api('post', 'rpc/admin_media_tidy', {}).map(function (r) { return r.name; });
  if (!names.length) return;
  var p = PropertiesService.getScriptProperties(), key = p.getProperty('KEY');
  var headers = { apikey: key };
  if (key.indexOf('sb_') !== 0) headers.Authorization = 'Bearer ' + key;
  var r = UrlFetchApp.fetch(p.getProperty('URL') + '/storage/v1/object/team-media', { method: 'delete', headers: headers, contentType: 'application/json', payload: JSON.stringify({ prefixes: names }), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Storage answered ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  console.log('Removed ' + names.length + ' old video file(s)');
}
var MEDIA_LIMIT = 1024 * 1024 * 1024, DB_LIMIT = 500 * 1024 * 1024;
function refreshStorageMenu() { tidyMedia(); refreshStorage(); SpreadsheetApp.getActive().getSheetByName('Storage').activate(); }
function refreshStorage() {
  var u = api('post', 'rpc/admin_storage', {}); u = u[0] || u;
  var mb = function (b) { return (b / 1048576).toFixed(1) + ' MB'; };
  var rows = [['Photos, videos and GIFs (' + u.media_files + ' files)', Number(u.media_bytes), MEDIA_LIMIT], ['Database (posts, journals, members)', Number(u.db_bytes), DB_LIMIT]];
  var sh = sheet('Storage'); clearBody(sh);
  var warn = [];
  var out = rows.map(function (r) {
    var pct = r[1] / r[2], status = pct >= 0.95 ? 'FULL: uploads stop at 95%' : pct >= 0.8 ? 'Warning: over 80%' : 'OK';
    if (pct >= 0.8) warn.push(r[0] + ': ' + Math.round(pct * 100) + '% used (' + mb(r[1]) + ' of ' + mb(r[2]) + ')');
    return [r[0], mb(r[1]), mb(r[2]), Math.round(pct * 1000) / 10 + '%', status];
  });
  out.push(['Last checked', fmt(new Date().toISOString()), '', '', '']);
  sh.getRange(2, 1, out.length, 5).setValues(out);
  for (var i = 0; i < 2; i++) sh.getRange(i + 2, 5).setBackground(/OK/.test(out[i][4]) ? '#dff3e3' : '#fde2e1');
  sh.getRange(6, 1).setValue('Videos and GIFs older than 6 months are removed by themselves (the text stays). To free space sooner, delete old posts with a video in the Gratitude or Prayer wall tab.');
  if (!warn.length) return;
  var p = PropertiesService.getScriptProperties(), today = Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd');
  if (p.getProperty('STORAGE_WARNED') === today) return;
  p.setProperty('STORAGE_WARNED', today);
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Gratitude app: free storage is over 80%',
    warn.join('\n') + '\n\nTo free space, delete old posts that have a video in the admin Sheet (Gratitude or Prayer wall tab, tick Delete? then Delete ticked posts). Their files are removed within 10 minutes.\n\n' + SpreadsheetApp.getActive().getUrl());
}
