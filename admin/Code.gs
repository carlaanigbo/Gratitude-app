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
 *  - Announcements tab: banners shown at the top of the app. Fill a row, tick Show?, choose how often
 *    (Once, Once a day, Every visit), then choose "Publish announcements". Untick Show? to stop one.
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
    .addItem('Delete ticked posts', 'deleteTicked')
    .addSeparator()
    .addItem('Check for personal prayer requests', 'syncPersonal')
    .addItem('Close ticked requests', 'closeDone')
    .addSeparator()
    .addItem('Load verses from the app', 'loadVerses')
    .addItem('Upload verses to the app', 'uploadVerses')
    .addSeparator()
    .addItem('Publish announcements', 'publishAnnouncements')
    .addSeparator()
    .addItem('Save settings to the app', 'saveSettings')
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
  setupTabs();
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
  'Settings':        ['Setting', 'Value', 'Notes'],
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
  var posts = api('get', 'posts?select=id,kind,anon,text,created_at,extra_prayers,author:profiles!posts_user_id_fkey(name),reactions(count)&order=created_at.desc&limit=1000');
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
      var row = [ticked[p.id] === true, fmt(p.created_at), (p.author && p.author.name) || '?', p.anon ? 'Anonymous' : 'Name', p.text, (p.reactions && p.reactions[0] ? p.reactions[0].count : 0), p.id];
      if (prayer) row.push(p.extra_prayers || 0);
      return row;
    });
    if (rows.length) { sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows); sh.getRange(2, 1, rows.length, 1).insertCheckboxes(); }
    sh.getRange('E:E').setWrap(true);
    if (prayer) sh.getRange(1, 8, Math.max(rows.length + 1, 2), 1).setBackground('#efe6f7');
  });
  try { refreshVerseHearts(); } catch (e) { console.log('verse hearts: ' + e.message); }
}
// Sends a Team prayers number to the app as soon as it is typed (no refresh needed).
function onTeamPrayerEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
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
  ['Gratitude', 'Prayer wall'].forEach(function (n) {
    var sh = sheet(n); if (sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(function (r) { if (r[0] === true && r[6]) ids.push(r[6]); });
  });
  if (!ids.length) { ui.alert('Tick the "Delete?" box next to the posts you want to remove first.'); return; }
  if (ui.alert('Delete ' + ids.length + ' post(s) from the app for everyone?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  api('delete', 'posts?id=in.(' + ids.join(',') + ')');
  refreshPosts(); ui.alert(ids.length + ' post(s) deleted.');
}

// ---------- personal prayer ----------
function syncPersonal() {
  try { refreshPosts(); } catch (e) { console.log('refreshPosts: ' + e.message); }
  try { refreshMembers(); } catch (e) { console.log('refreshMembers: ' + e.message); }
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
  var members = api('get', 'profiles?select=id&deactivated=eq.false').length;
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
