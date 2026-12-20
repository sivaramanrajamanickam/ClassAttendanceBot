// Daily absences: the teacher picks who is away, the bot asks each linked parent,
// the parent sends a reason (typed letter with a drawn signature, or a photo of an
// MC / handwritten note). Everything is stored as a PDF in Drive and, when the
// Settings tab says so, forwarded to the HEM teacher as a PDF.

function absenceApi_(a, b, user, S, teacher) {
if (a === 'absence.panel') {
  if (!teacher) return err_('Teachers only.');
  var d0 = String(b.date || today_());
  var lk = linksFor_(S);
  var st = studentsActive_(S);
  var ab = table_('Absences').rows;
  var askedBy = {}, todays = [];
  ab.forEach(function (r) {
  if (dateStr_(r['Date']) !== d0) return;
  askedBy[r['StudentID']] = r['Status'];
  todays.push({ id: r['ID'], student: r['Student name'], reason: r['Reason type'], status: r['Status'], file: r['File link'], hem: r['Forwarded to HEM'] });
  });
  var pp = table_('Parents').rows.map(function (p) {
  return { telegramId: String(p['TelegramID']), name: p['Name'], phone: String(p['Phone'] || ''), relationship: p['Relationship'], status: p['Status'],
  children: lk.filter(function (l) { return String(l['TelegramID']) === String(p['TelegramID']); }).map(function (l) { return { studentId: l['StudentID'], name: l['Student name'], approved: l['Approved'], by: l['Linked by'] }; }) };
  });
  var rr = st.map(function (s2) {
  var n2 = lk.filter(function (l) { return l['StudentID'] === s2['StudentID'] && l['Approved'] === 'Yes'; }).length;
  return { studentId: s2['StudentID'], no: s2['No.'], name: s2['Name'], parents: n2, linked: n2, asked: askedBy[s2['StudentID']] || '' };
  });
  return ok_({ date: d0, students: rr, rows: todays, parents: pp, year: String(S['School year']) });
  }
  if (a === 'absence.roster') {
if (!teacher) return err_('Teachers only.');
var date = String(b.date || today_());
var asked = {};
table_('Absences').rows.forEach(function (r) { if (dateStr_(r['Date']) === date) asked[r['StudentID']] = r['Status']; });
var links = linksFor_(S);
var list = studentsActive_(S).map(function (s) {
var n = links.filter(function (l) { return l['StudentID'] === s['StudentID'] && l['Approved'] === 'Yes'; }).length;
return { studentId: s['StudentID'], no: s['No.'], name: s['Name'], parents: n, asked: asked[s['StudentID']] || '' };
});
return ok_({ date: date, students: list });
}
if (a === 'absence.send') {
if (!teacher) return err_('Teachers only.');
return withLock_(function () { return sendAsks_(b, S); });
}
if (a === 'absence.get') return absenceGet_(String(b.id), user, S);
if (a === 'absence.submit') return withLock_(function () { return absenceSubmit_(b, user, S); });
if (a === 'absence.list') {
if (!teacher) return err_('Teachers only.');
var d = String(b.date || today_());
return ok_({ rows: table_('Absences').rows.filter(function (r) { return dateStr_(r['Date']) === d; }).map(function (r) {
return { id: r['ID'], student: r['Student name'], reason: r['Reason type'], status: r['Status'], file: r['File link'], hem: r['Forwarded to HEM'] };
}) });
}
return err_('Unknown action.');
}

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

function dateStr_(v) {
if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
return String(v || '').slice(0, 10);
}

function newId_() { return 'A' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

function sendAsks_(b, S) {
  var date = String(b.date || today_());
  var ids = b.studentIds || [];
  var links = linksFor_(S), students = studentsActive_(S);
  var existing = table_('Absences').rows;
  var sent = 0, missing = [], blocked = [];
  for (var i = 0; i < ids.length; i++) {
  var sid = String(ids[i]);
  var s = students.filter(function (x) { return x['StudentID'] === sid; })[0];
  if (!s) continue;
  var ps = links.filter(function (l) { return l['StudentID'] === sid && l['Approved'] === 'Yes'; });
  if (!ps.length) { missing.push(s['Name']); continue; }
  for (var j = 0; j < ps.length; j++) {
  var tid = String(ps[j]['TelegramID']);
  var dup = existing.filter(function (r) { return dateStr_(r['Date']) === date && r['StudentID'] === sid && String(r['TelegramID']) === tid; })[0];
  if (dup) continue;
  var p = findParent_(tid), zh = p && p.Language === 'ZH';
  var id = newId_();
  var msg = zh
  ? s['Name'] + ' 今天（' + date + '）没有到校。请点击下方按钮说明原因。'
  : s['Name'] + ' was not in school on ' + date + '. Please tap below to tell us why.';
  var res = send_(tid, msg, miniButton_(S, 'reason&a=' + id, zh ? '填写原因' : 'Give the reason'));
  if (!res || !res.ok) { blocked.push(((p && p.Name) || tid) + ' / ' + s['Name']); continue; }
  append_('Absences', { ID: id, Date: date, StudentID: sid, 'Student name': s['Name'], Class: S['Class name'], TelegramID: tid, Language: zh ? 'ZH' : 'EN', 'Submitted at': '', Status: 'Asked', 'Forwarded to HEM': '' });
  sent++;
  }
  }
  return ok_({ sent: sent, missing: missing, blocked: blocked });
  }

function findAbsence_(id) {
var t = table_('Absences');
for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i]['ID']) === String(id)) return { t: t, r: t.rows[i] };
return null;
}

function absenceGet_(id, user, S) {
var f = findAbsence_(id);
if (!f) return err_('This request was not found.');
if (String(f.r['TelegramID']) !== String(user.id)) return err_('This request is for another parent.');
var p = findParent_(user.id) || {};
var lang = p.Language === 'ZH' ? 'ZH' : 'EN';
var m = { student: f.r['Student name'], className: f.r['Class'], date: dateStr_(f.r['Date']), extra: '{EXTRA}' };
var parts = {};
['Salutation', 'Family matter', 'Health', 'Funeral', 'Appointment', 'Other', 'Closing'].forEach(function (k) {
parts[k] = fill_(tpl_(k, lang), m);
});
return ok_({
id: id, student: m.student, date: m.date, className: m.className,
status: f.r['Status'], language: lang, parts: parts,
parent: { name: p.Name || '', relationship: p.Relationship || '', phone: String(p.Phone || '') }
});
}

function tpl_(part, lang) {
var rows = table_('Templates').rows;
for (var i = 0; i < rows.length; i++) if (String(rows[i]['Part']) === part) return String(rows[i][lang === 'ZH' ? '中文' : 'English'] || '');
return '';
}

function fill_(s, m) {
return String(s).replace(/\{STUDENT_NAME\}/g, m.student).replace(/\{CLASS\}/g, m.className)
.replace(/\{ABSENT_DATE\}/g, m.date).replace(/\{EXTRA\}/g, m.extra || '');
}

function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function letterHtml_(m, lang, reason, extra, sig) {
var raw = tpl_(reason, lang) || tpl_('Other', lang);
var body = fill_(raw, m);
if (raw.indexOf('{EXTRA}') > -1) extra = '';   // the template already carries it
var hi = fill_(tpl_('Salutation', lang), m);
var bye = fill_(tpl_('Closing', lang), m);
var title = lang === 'ZH' ? '请假信' : 'Letter of Absence';
var who = lang === 'ZH' ? '家长／监护人：' : 'Parent / Guardian: ';
var rel = lang === 'ZH' ? '关系：' : 'Relationship: ';
var ph = lang === 'ZH' ? '联络电话：' : 'Phone: ';
var dt = lang === 'ZH' ? '日期：' : 'Date: ';
var sign = lang === 'ZH' ? '签名' : 'Signature';
return '<!doctype html><html><head><meta charset="utf-8"><style>'
+ 'body{font-family:Arial,"Noto Sans CJK SC","Microsoft YaHei",sans-serif;font-size:13pt;line-height:1.8;margin:50px}'
+ 'h2{text-align:center;letter-spacing:2px;margin-bottom:34px}'
+ '.m{margin:4px 0}.b{margin:26px 0}.s{margin-top:44px}'
+ 'img{height:90px;display:block;margin:6px 0}'
+ '.l{border-bottom:1px solid #000;width:260px;height:1px;margin-bottom:6px}'
+ '</style></head><body>'
+ '<h2>' + title + '</h2>'
+ '<p class="m">' + dt + esc_(today_()) + '</p>'
+ '<p class="b">' + esc_(hi) + '</p>'
+ '<p class="b">' + esc_(body) + '</p>'
+ (extra ? '<p class="b">' + esc_(extra) + '</p>' : '')
+ '<p class="b">' + esc_(bye) + '</p>'
+ '<div class="s">' + (sig ? '<img src="' + sig + '">' : '<br><br>') + '<div class="l"></div>'
+ '<p class="m">' + sign + '</p>'
+ '<p class="m">' + who + esc_(m.parentName) + '</p>'
+ '<p class="m">' + rel + esc_(m.relationship) + '</p>'
+ '<p class="m">' + ph + esc_(m.phone) + '</p>'
+ '</div></body></html>';
}

function photoHtml_(m, lang, reason, extra, dataUrl) {
var head = lang === 'ZH' ? '缺席证明' : 'Proof of Absence';
return '<!doctype html><html><head><meta charset="utf-8"><style>'
+ 'body{font-family:Arial,"Noto Sans CJK SC","Microsoft YaHei",sans-serif;font-size:12pt;margin:36px}'
+ 'h2{text-align:center}p{margin:3px 0}img{max-width:100%;margin-top:18px}</style></head><body>'
+ '<h2>' + head + '</h2>'
+ '<p>' + esc_(m.student) + ' &middot; ' + esc_(m.className) + '</p>'
+ '<p>' + esc_(m.date) + ' &middot; ' + esc_(reason) + '</p>'
+ (extra ? '<p>' + esc_(extra) + '</p>' : '')
+ '<p>' + esc_(m.parentName) + ' (' + esc_(m.relationship) + ', ' + esc_(m.phone) + ')</p>'
+ '<img src="' + dataUrl + '"></body></html>';
}

function toPdf_(html, name) {
return Utilities.newBlob(html, 'text/html; charset=UTF-8', name + '.html').getAs('application/pdf').setName(name + '.pdf');
}

function folder_(date) {
var P = PropertiesService.getScriptProperties();
var rootId = P.getProperty('DRIVE_FOLDER');
var root;
if (rootId) { try { root = DriveApp.getFolderById(rootId); } catch (e) { root = null; } }
if (!root) {
var it = DriveApp.getFoldersByName('Class Attendance Bot - Files');
root = it.hasNext() ? it.next() : DriveApp.createFolder('Class Attendance Bot - Files');
P.setProperty('DRIVE_FOLDER', root.getId());
}
var sub = root.getFoldersByName(date);
return sub.hasNext() ? sub.next() : root.createFolder(date);
}

function tgDoc_(chatId, blob, caption) {
var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/sendDocument', {
method: 'post', muteHttpExceptions: true,
payload: { chat_id: String(chatId), caption: String(caption || ''), document: blob }
});
return JSON.parse(r.getContentText());
}

function absenceSubmit_(b, user, S) {
var f = findAbsence_(String(b.id));
if (!f) return err_('This request was not found.');
if (String(f.r['TelegramID']) !== String(user.id)) return err_('This request is for another parent.');
if (f.r['Status'] === 'Received') return err_('You have already sent this one.');
var p = findParent_(user.id) || {};
var lang = p.Language === 'ZH' ? 'ZH' : 'EN';
var reason = ['Family matter', 'Health', 'Funeral', 'Appointment', 'Other'].indexOf(b.reason) > -1 ? b.reason : 'Other';
var extra = String(b.extra || '').trim().slice(0, 600);
var m = {
student: f.r['Student name'], className: f.r['Class'], date: dateStr_(f.r['Date']), extra: extra,
parentName: p.Name || '', relationship: p.Relationship || '', phone: String(p.Phone || '')
};
var name = m.date + ' ' + m.student + ' ' + reason;
var pdf;
if (b.mode === 'photo') {
if (!b.photo) return err_('Please attach the photo.');
pdf = toPdf_(photoHtml_(m, lang, reason, extra, String(b.photo)), name);
} else {
if (!b.signature) return err_('Please sign in the box.');
pdf = toPdf_(letterHtml_(m, lang, reason, extra, String(b.signature)), name);
}
var file = folder_(m.date).createFile(pdf);
file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
var row = f.r._row;
setCell_(f.t, row, 'Reason type', reason);
setCell_(f.t, row, 'Extra details', extra);
setCell_(f.t, row, 'Language', lang);
setCell_(f.t, row, 'File link', file.getUrl());
setCell_(f.t, row, 'Submitted at', now_());
setCell_(f.t, row, 'Status', 'Received');
var tid = S['Teacher Telegram ID'];
if (tid) send_(tid, m.student + ' - ' + reason + ' (' + m.date + '). ' + file.getUrl());
if (String(S['Forward to HEM']).toUpperCase() === 'ON' && S['HEM Telegram ID']) {
var sentOk = tgDoc_(S['HEM Telegram ID'], file.getBlob(), m.student + ' - ' + m.className + ' - ' + m.date + ' - ' + reason);
setCell_(f.t, row, 'Forwarded to HEM', sentOk && sentOk.ok ? now_() : 'Failed');
}
return ok_({ file: file.getUrl() });
}