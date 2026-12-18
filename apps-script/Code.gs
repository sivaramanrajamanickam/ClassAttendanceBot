/**
 * Class Attendance Bot - Apps Script backend (step 1: parent setup, claiming, teacher assigning).
 *
 * Script Properties required (Project settings > Script properties):
 *   BOT_TOKEN        token from @BotFather
 *   WEBHOOK_SECRET   any long random string (used in the webhook URL)
 *   SHEET_ID         id of the "Class Attendance Bot - Data" Google Sheet
 *   TEACHER_PASSCODE any private word; you send "/teacher <passcode>" once to become the teacher
 *   WEBAPP_URL       the web app address ending in /exec (Deploy > Manage deployments)
 *   RELAY_URL        (optional) the Cloudflare Worker address; Telegram then talks to the worker instead
 */

var TZ = 'Asia/Kuala_Lumpur';

// ---------------------------------------------------------------- setup helpers
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function ss_() { return SpreadsheetApp.openById(prop_('SHEET_ID')); }
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }

/** Run once from the editor after deploying the web app. */
function setupWebhook() {
  var relay = prop_('RELAY_URL');                       // Cloudflare Worker address, if used
  var base = relay || prop_('WEBAPP_URL') || ScriptApp.getService().getUrl();
  if (!relay && !/\/exec$/.test(base)) throw new Error('Add a Script Property WEBAPP_URL with the address ending in /exec (Deploy > Manage deployments).');
  var url = base + '?s=' + encodeURIComponent(prop_('WEBHOOK_SECRET'));
  var res = tg_('setWebhook', { url: url, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  Logger.log(JSON.stringify(res));
}

function tg_(method, params) {
  var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(params || {}), muteHttpExceptions: true
  });
  return JSON.parse(r.getContentText());
}

function send_(chatId, text, markup) {
  var p = { chat_id: chatId, text: text };
  if (markup) p.reply_markup = markup;
  return tg_('sendMessage', p);
}

// ---------------------------------------------------------------- sheet helpers
function table_(name) {
  var sh = ss_().getSheetByName(name);
  var vals = sh.getDataRange().getValues();
  var head = vals[0], rows = [];
  for (var i = 1; i < vals.length; i++) {
    var o = { _row: i + 1 };
    for (var j = 0; j < head.length; j++) o[head[j]] = vals[i][j];
    rows.push(o);
  }
  return { sh: sh, head: head, rows: rows };
}

function append_(name, obj) {
  var sh = ss_().getSheetByName(name);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.appendRow(head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; }));
}

function setCell_(t, row, header, value) {
  t.sh.getRange(row, t.head.indexOf(header) + 1).setValue(value);
}

function settings_() {
  var m = {};
  table_('Settings').rows.forEach(function (r) { m[r['Setting']] = r['Value']; });
  return m;
}

function setSetting_(key, value) {
  var t = table_('Settings');
  for (var i = 0; i < t.rows.length; i++) {
    if (t.rows[i]['Setting'] === key) {
      var c = t.sh.getRange(t.rows[i]._row, 2);
      c.setNumberFormat('@');
      c.setValue(String(value));
      return;
    }
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- entry points
function doGet() { return ContentService.createTextOutput('Class Attendance Bot is running.'); }

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.update_id !== undefined) {                       // Telegram webhook
      if (e.parameter.s !== prop_('WEBHOOK_SECRET')) return json_({ ok: false });
      var cache = CacheService.getScriptCache();
      if (cache.get('u' + body.update_id)) return json_({ ok: true });   // Telegram retry
      cache.put('u' + body.update_id, '1', 3600);
      handleUpdate_(body);
      return json_({ ok: true });
    }
    return json_(handleApi_(body));                           // Mini App call
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ok_(data) { data = data || {}; data.ok = true; return data; }
function err_(msg) { return { ok: false, error: msg }; }

// ---------------------------------------------------------------- Telegram updates
function handleUpdate_(u) {
  if (u.callback_query) return handleCallback_(u.callback_query);
  var m = u.message;
  if (!m || !m.text || m.chat.type !== 'private') return;
  var text = m.text.trim();
  var S = settings_();
  if (/^\/start/.test(text)) {
    var p = withLock_(function () { return upsertParent_(m.from); });
    var lang = p.Language;
    var cls = S['Class name'] || '';
    var hello = lang === 'ZH'
      ? '你好 ' + p.Name + '！我是 ' + cls + ' 的出席记录机器人。请点击下方按钮设置个人资料并选择您的孩子。'
      : 'Hello ' + p.Name + '! I am the attendance bot for ' + cls + '. Tap the button below to set up your profile and choose your child.';
    send_(m.chat.id, hello, miniButton_(S, 'setup', lang === 'ZH' ? '设置 / Set up' : 'Set up / 设置'));
  } else if (/^\/teacher/.test(text)) {
    var pass = text.replace(/^\/teacher\s*/, '');
    tg_('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id });   // hide the passcode
    if (pass && pass === prop_('TEACHER_PASSCODE')) {
      setSetting_('Teacher Telegram ID', m.from.id);
      S = settings_();
      send_(m.chat.id, 'You are now registered as the teacher. Open the panel below.', miniButton_(S, 'teacher', 'Teacher panel'));
    } else if (String(m.from.id) === String(S['Teacher Telegram ID'])) {
      send_(m.chat.id, 'Teacher panel:', miniButton_(S, 'teacher', 'Teacher panel'));
    } else {
      send_(m.chat.id, 'Not recognised.');
    }
  } else {
    send_(m.chat.id, 'Send /start to set up. 发送 /start 开始设置。');
  }
}

function miniButton_(S, view, label) {
  var url = S['Mini App URL'];
  if (!url) return null;
  return { inline_keyboard: [[{ text: label, web_app: { url: url + (url.indexOf('?') > -1 ? '&' : '?') + 'v=' + view } }]] };
}

function handleCallback_(cb) {
  var S = settings_();
  if (String(cb.from.id) !== String(S['Teacher Telegram ID'])) return tg_('answerCallbackQuery', { callback_query_id: cb.id, text: 'Teacher only' });
  var d = (cb.data || '').split('|');                 // ap|telegramId|studentId|Y/N
  if (d[0] === 'ap') {
    var res = withLock_(function () { return decide_(d[1], d[2], d[3] === 'Y' ? 'Yes' : 'No', S); });
    tg_('answerCallbackQuery', { callback_query_id: cb.id, text: res.ok ? 'Done' : res.error });
    tg_('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
  }
}

// ---------------------------------------------------------------- parents
function upsertParent_(from) {
  var t = table_('Parents');
  for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i]['TelegramID']) === String(from.id)) return t.rows[i];
  var S = settings_();
  var lang = (from.language_code || '').indexOf('zh') === 0 ? 'ZH' : (S['Default language'] || 'EN');
  var rec = {
    TelegramID: String(from.id), Name: [from.first_name, from.last_name].filter(Boolean).join(' '), Phone: '', Relationship: '',
    Language: lang, 'Registered on': now_(), Status: 'Active', 'Added by': 'Parent'
  };
  append_('Parents', rec);
  return rec;
}

function findParent_(uid) {
  var rows = table_('Parents').rows;
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['TelegramID']) === String(uid)) return rows[i];
  return null;
}

function studentsActive_(S) {
  var year = String(S['School year']);
  return table_('Students').rows.filter(function (r) {
    return r['Name'] && String(r['Year']) === year && (r['Status'] || 'Active') === 'Active';
  });
}

function linksFor_(S) {
  var year = String(S['School year']);
  return table_('Links').rows.filter(function (r) { return String(r['Year']) === year; });
}

function me_(user, S, teacher) {
  var p = findParent_(user.id) || withLock_(function () { return upsertParent_(user); });
  var kids = linksFor_(S).filter(function (l) { return String(l['TelegramID']) === String(user.id); })
    .map(function (l) { return { studentId: l['StudentID'], name: l['Student name'], approved: l['Approved'] }; });
  return {
    role: teacher ? 'teacher' : 'parent',
    profile: { name: p.Name, phone: String(p.Phone || ''), relationship: p.Relationship, language: p.Language },
    children: kids, className: S['Class name'], year: String(S['School year'])
  };
}

function saveProfile_(user, b) {
  var name = String(b.name || '').trim().slice(0, 100), phone = String(b.phone || '').trim().slice(0, 30);
  var rel = ['Mother', 'Father', 'Guardian', 'Other'].indexOf(b.relationship) > -1 ? b.relationship : 'Guardian';
  var lang = b.language === 'ZH' ? 'ZH' : 'EN';
  if (!name || !phone) return err_('Name and phone are required.');
  upsertParent_(user);
  var t = table_('Parents');
  for (var i = 0; i < t.rows.length; i++) {
    if (String(t.rows[i]['TelegramID']) === String(user.id)) {
      var r = t.rows[i]._row;
      var ph = t.sh.getRange(r, t.head.indexOf('Phone') + 1); ph.setNumberFormat('@'); ph.setValue(phone);
      setCell_(t, r, 'Name', name); setCell_(t, r, 'Relationship', rel); setCell_(t, r, 'Language', lang);
      return ok_();
    }
  }
  return err_('Profile not found.');
}

function roster_(uid, S) {
  var mine = {};
  linksFor_(S).forEach(function (l) { if (String(l['TelegramID']) === String(uid)) mine[l['StudentID']] = l['Approved']; });
  return studentsActive_(S).map(function (s) {
    return { studentId: s['StudentID'], no: s['No.'], name: s['Name'], mine: mine[s['StudentID']] || '' };
  });
}

function claim_(user, studentId, S) {
  var p = findParent_(user.id);
  if (!p || !p.Name || !p.Phone || !p.Relationship) return err_('Please save your profile first.');
  var s = studentsActive_(S).filter(function (x) { return x['StudentID'] === studentId; })[0];
  if (!s) return err_('Student not found.');
  var t = table_('Links');
  var year = String(S['School year']);
  for (var i = 0; i < t.rows.length; i++) {
    var l = t.rows[i];
    if (String(l['Year']) === year && l['StudentID'] === studentId && String(l['TelegramID']) === String(user.id)) {
      if (l['Approved'] === 'No') { setCell_(t, l._row, 'Approved', 'Pending'); notifyClaim_(p, s, S); return ok_(); }
      return err_('Already requested.');
    }
  }
  append_('Links', { Year: year, StudentID: studentId, 'Student name': s['Name'], TelegramID: String(user.id), 'Linked by': 'Parent', Approved: 'Pending', 'Linked on': now_() });
  notifyClaim_(p, s, S);
  return ok_();
}

function notifyClaim_(p, s, S) {
  var tid = S['Teacher Telegram ID'];
  if (!tid) return;
  send_(tid, p.Name + ' (' + p.Relationship + ', ' + p.Phone + ') says they represent ' + s['Name'] + '. Approve?', {
    inline_keyboard: [[
      { text: 'Approve', callback_data: 'ap|' + p.TelegramID + '|' + s['StudentID'] + '|Y' },
      { text: 'Reject', callback_data: 'ap|' + p.TelegramID + '|' + s['StudentID'] + '|N' }
    ]]
  });
}

function decide_(tid, sid, decision, S) {
  var t = table_('Links'), year = String(S['School year']);
  for (var i = 0; i < t.rows.length; i++) {
    var l = t.rows[i];
    if (String(l['Year']) === year && l['StudentID'] === sid && String(l['TelegramID']) === String(tid)) {
      setCell_(t, l._row, 'Approved', decision);
      var p = findParent_(tid), zh = p && p.Language === 'ZH';
      var txt = decision === 'Yes'
        ? (zh ? '老师已确认：您已与 ' + l['Student name'] + ' 关联。' : 'Approved: you are now linked to ' + l['Student name'] + '.')
        : (zh ? '老师未能确认 ' + l['Student name'] + ' 的关联，请联系老师。' : 'The teacher could not confirm your link to ' + l['Student name'] + '. Please contact the teacher.');
      send_(tid, txt);
      return ok_();
    }
  }
  return err_('Link not found.');
}

// ---------------------------------------------------------------- Mini App API
function handleApi_(b) {
  var user = verifyInitData_(b.initData);
  var S = settings_();
  var teacher = String(user.id) === String(S['Teacher Telegram ID'] || '');
  var a = String(b.action || '');
  if (a.indexOf('teacher.') === 0) {
    if (!teacher) return err_('Teachers only.');
    return withLock_(function () { return teacherApi_(a, b, S); });
  }
  switch (a) {
    case 'me': return ok_(me_(user, S, teacher));
    case 'saveProfile': return withLock_(function () { return saveProfile_(user, b); });
    case 'roster': return ok_({ students: roster_(user.id, S) });
    case 'claim': return withLock_(function () { return claim_(user, String(b.studentId), S); });
    default: return err_('Unknown action.');
  }
}

function teacherApi_(a, b, S) {
  var year = String(S['School year']);
  if (a === 'teacher.overview') {
    var links = linksFor_(S);
    var parents = table_('Parents').rows.map(function (p) {
      return {
        telegramId: String(p['TelegramID']), name: p['Name'], phone: String(p['Phone'] || ''), relationship: p['Relationship'], status: p['Status'],
        children: links.filter(function (l) { return String(l['TelegramID']) === String(p['TelegramID']); })
          .map(function (l) { return { studentId: l['StudentID'], name: l['Student name'], approved: l['Approved'], by: l['Linked by'] }; })
      };
    });
    var students = studentsActive_(S).map(function (s) {
      var n = links.filter(function (l) { return l['StudentID'] === s['StudentID'] && l['Approved'] === 'Yes'; }).length;
      return { studentId: s['StudentID'], name: s['Name'], linked: n };
    });
    return ok_({ parents: parents, students: students, year: year });
  }
  if (a === 'teacher.decide') return decide_(String(b.telegramId), String(b.studentId), b.decision === 'Yes' ? 'Yes' : 'No', S);
  if (a === 'teacher.assign') {
    var s = studentsActive_(S).filter(function (x) { return x['StudentID'] === b.studentId; })[0];
    var p = findParent_(b.telegramId);
    if (!s || !p) return err_('Parent or student not found.');
    var t = table_('Links');
    for (var i = 0; i < t.rows.length; i++) {
      var l = t.rows[i];
      if (String(l['Year']) === year && l['StudentID'] === s['StudentID'] && String(l['TelegramID']) === String(p['TelegramID'])) {
        setCell_(t, l._row, 'Linked by', 'Teacher'); setCell_(t, l._row, 'Approved', 'Yes');
        return ok_();
      }
    }
    append_('Links', { Year: year, StudentID: s['StudentID'], 'Student name': s['Name'], TelegramID: String(p['TelegramID']), 'Linked by': 'Teacher', Approved: 'Yes', 'Linked on': now_() });
    send_(p['TelegramID'], p.Language === 'ZH' ? '老师已将您与 ' + s['Name'] + ' 关联。' : 'The teacher has linked you to ' + s['Name'] + '.');
    return ok_();
  }
  if (a === 'teacher.unlink') {
    var t2 = table_('Links');
    for (var k = t2.rows.length - 1; k >= 0; k--) {
      var r = t2.rows[k];
      if (String(r['Year']) === year && r['StudentID'] === String(b.studentId) && String(r['TelegramID']) === String(b.telegramId)) { t2.sh.deleteRow(r._row); return ok_(); }
    }
    return err_('Link not found.');
  }
  if (a === 'teacher.parentStatus') {
    var tp = table_('Parents');
    for (var m = 0; m < tp.rows.length; m++) {
      if (String(tp.rows[m]['TelegramID']) === String(b.telegramId)) { setCell_(tp, tp.rows[m]._row, 'Status', b.status === 'Inactive' ? 'Inactive' : 'Active'); return ok_(); }
    }
    return err_('Parent not found.');
  }
  return err_('Unknown action.');
}

// ---------------------------------------------------------------- Telegram sign-in check
/** Verifies the signed data Telegram gives a Mini App, so only real Telegram users can call the API. */
function verifyInitData_(initData) {
  if (!initData) throw new Error('Open this page from Telegram.');
  var params = {};
  String(initData).split('&').forEach(function (kv) {
    var i = kv.indexOf('=');
    params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
  });
  var hash = params.hash;
  delete params.hash;
  var check = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('\n');
  var secret = Utilities.computeHmacSha256Signature(Utilities.newBlob(prop_('BOT_TOKEN')).getBytes(), Utilities.newBlob('WebAppData').getBytes());
  var sig = Utilities.computeHmacSha256Signature(Utilities.newBlob(check).getBytes(), secret);
  var hex = sig.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
  if (hex !== hash) throw new Error('Invalid sign-in data.');
  if (Date.now() / 1000 - Number(params.auth_date) > 86400) throw new Error('Session expired. Reopen from Telegram.');
  return JSON.parse(params.user);
}
