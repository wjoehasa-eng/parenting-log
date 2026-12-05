/**
 * 아이마음 — 비공개 구글 시트 백엔드 (Google Apps Script)
 * ──────────────────────────────────────────────────────────
 * ⚠️ 반드시 먼저 '제목 없는 프로젝트'를 `parenting-log`로 바꾼 뒤 배포하세요.
 *    (편집기 왼쪽 위 '제목 없는 프로젝트' 클릭 → 이름 입력 → 이름 바꾸기)
 *    계정에 연결된 프로젝트가 여러 개일 때 어느 것인지 구분되지 않아 권한 관리가 어려워집니다.
 *
 * 이 스크립트는 '기록'·'분석요약'·'아이프로필' 세 탭만 읽고 씁니다. 다른 파일은 건드리지 않습니다.
 * (자료가 쌓인 뒤 처음 저장할 때 '백업' 탭을 스스로 하나 만들어 하루 1회 백업을 남깁니다.)
 * 앱을 지우거나 기기를 바꿔도 여기 남아 있어서, 링크(#s=)로 다시 불러올 수 있습니다.
 *
 * [설치 순서]
 * 1. 프로젝트 이름을 '제목 없는 프로젝트'에서 'parenting-log'로 먼저 변경하세요.
 * 2. 이 시트에 붙은 스크립트로 열었다면 시트 ID는 비워 두어도 됩니다.
 *    다른 곳에서 열었다면 왼쪽 '프로젝트 설정' → 스크립트 속성에
 *    이름 SPREADSHEET_ID, 값 <시트 주소의 /d/ 와 /edit 사이 값> 을 저장하세요.
 * 3. 편집기에서 setup 함수를 한 번 실행해 '기록'·'분석요약'·'아이프로필' 탭과 머리글을 만듭니다.
 * 4. 오른쪽 위 [배포] → [새 배포] → 유형 '웹 앱'
 *      - 설명: 아이마음
 *      - 다음 사용자로 실행: 나
 *      - 액세스 권한: 모든 사용자
 *    → 나오는 웹 앱 주소(…/exec)를 앱의 설정 → '비공개 시트 연결'에 붙여넣고 [연결하고 불러오기].
 *      주소를 한 번 넣으면 이 기기에 저장되어 다음부터 자동으로 불러옵니다.
 *
 * [규칙]
 * - 웹 앱 주소는 열쇠와 같습니다. 공개 저장소·SNS·채팅방에 올리지 마세요.
 * - 저장하는 값은 육아 기록 내용과, 사용자가 직접 입력한 아이 별칭·나이뿐입니다.
 *   연락처·위치 정보는 담지 않습니다.
 * - 기록이 있는데 빈 값이 오면 기존 칸을 지우지 않습니다(빈 값 덮어쓰기 방지).
 * - 지운 기록은 행을 지우지 않고 deleted=TRUE 로 남깁니다(다른 기기에서 되살아나지 않게).
 */

/* ── 설정 ─────────────────────────────────────────────── */
var SPREADSHEET_ID = '';          // 이 시트에 붙은 스크립트면 비워 두어도 됩니다.
var RECORD_SHEET = '기록';
var SUMMARY_SHEET = '분석요약';
var CHILD_SHEET = '아이프로필';
var BACKUP_SHEET = '백업';
var TZ = 'Asia/Seoul';
var REC_HEADERS = [
  'id', 'createdAt', 'updatedAt', 'date', 'child', 'category', 'stressScore', 'stressLabel',
  'title', 'situation', 'childReaction', 'parentResponse', 'scriptQuote', 'summary',
  'aiInsight', 'patterns', 'source', 'deleted'
];
var SUM_HEADERS = ['id', 'updatedAt', 'periodLabel', 'overallSummary', 'topPatterns', 'encouragement', 'counselor', 'meetingJson'];
var CHILD_HEADERS = ['id', 'label', 'name', 'age', 'note', 'updatedAt'];
var APP = 'parenting-log';
var VERSION = 1;

/* ── 진입점 ───────────────────────────────────────────── */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var callback = p.callback || '';
  var action = String(p.action || 'ping');
  try {
    if (action === 'ping') return json_(ping_(), callback);
    if (action === 'load') return json_(load_(), callback);
    if (action === 'upsert' || action === 'merge') {
      return json_(upsert_(rowsFrom_(p.rows), action === 'merge', isTrue_(p.forceEmpty)), callback);
    }
    if (action === 'delete') return json_(remove_(p.id), callback);
    if (action === 'saveSummary') return json_(saveSummary_(summaryFrom_(p.summary)), callback);
    if (action === 'saveProfiles') return json_(saveProfiles_(rowsFrom_(p.profiles)), callback);
    return json_({ ok: false, error: '알 수 없는 action: ' + action }, callback);
  } catch (err) {
    return json_({ ok: false, error: errString_(err) }, callback);
  }
}

function doPost(e) {
  var p = (e && e.parameter) || {};
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {};
  } catch (err) {
    body = {};
  }
  if (typeof body !== 'object' || body === null) body = {};
  for (var k in p) {
    if (Object.prototype.hasOwnProperty.call(p, k) && !(k in body)) body[k] = p[k];
  }

  var callback = p.callback || body.callback || '';
  var action = String(body.action || (body.rows ? 'upsert' :
    (body.profiles ? 'saveProfiles' : (body.summary ? 'saveSummary' : (body.id ? 'delete' : 'ping')))));
  try {
    if (action === 'ping') return json_(ping_(), callback);
    if (action === 'load') return json_(load_(), callback);
    if (action === 'upsert' || action === 'merge') {
      return json_(upsert_(rowsFrom_(body.rows, body.row), action === 'merge', isTrue_(body.forceEmpty)), callback);
    }
    if (action === 'delete') return json_(remove_(body.id), callback);
    if (action === 'saveSummary') return json_(saveSummary_(summaryFrom_(body.summary)), callback);
    if (action === 'saveProfiles') return json_(saveProfiles_(rowsFrom_(body.profiles, body.profile)), callback);
    return json_({ ok: false, error: '알 수 없는 action: ' + action }, callback);
  } catch (err) {
    return json_({ ok: false, error: errString_(err) }, callback);
  }
}

function json_(obj, callback) {
  var text = JSON.stringify(obj);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + text + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

/* ── 준비 ─────────────────────────────────────────────── */

/** 시트를 처음 한 번 준비합니다. 편집기에서 직접 실행하세요. */
function setup() {
  var ss = ss_();
  var rec = ss.getSheetByName(RECORD_SHEET) || ss.insertSheet(RECORD_SHEET);
  ensureHeader_(rec, REC_HEADERS);
  var sum = ss.getSheetByName(SUMMARY_SHEET) || ss.insertSheet(SUMMARY_SHEET);
  ensureHeader_(sum, SUM_HEADERS);
  var child = ss.getSheetByName(CHILD_SHEET) || ss.insertSheet(CHILD_SHEET);
  ensureHeader_(child, CHILD_HEADERS);
  return {
    ok: true,
    app: APP,
    spreadsheet: ss.getName(),
    id: ss.getId(),
    url: ss.getUrl(),
    sheets: [RECORD_SHEET, SUMMARY_SHEET, CHILD_SHEET]
  };
}

/* ── 읽기 ─────────────────────────────────────────────── */

function ping_() {
  var records = [];
  var summaries = [];
  var children = [];
  var err = '';
  try { records = readRecords_(); } catch (e) { err = errString_(e); }
  try { summaries = readSummaries_(); } catch (e2) { if (!err) err = errString_(e2); }
  try { children = readChildren_(); } catch (e3) { if (!err) err = errString_(e3); }
  return {
    ok: !err,
    app: APP,
    version: VERSION,
    time: nowStr_(),
    sheet: RECORD_SHEET,
    count: records.length,
    summaryCount: summaries.length,
    childCount: children.length,
    error: err || undefined
  };
}

function load_() {
  var records = readRecords_();
  var summaries = readSummaries_();
  var children = readChildren_();
  return {
    ok: true,
    app: APP,
    count: records.length,
    summaryCount: summaries.length,
    childCount: children.length,
    updatedAt: nowStr_(),
    records: records,
    summaries: summaries,
    children: children
  };
}

/* ── 기록 저장 (upsert / merge) ───────────────────────── */

/** upsert: 들어온 행을 id 로 찾아 고치거나 새로 넣는다. 빈 값은 기존 값을 지우지 않는다.
 *  merge: 같으면 updatedAt 이 더 최근일 때만 고친다(다른 기기의 옛 값이 덮지 않게).
 *  어느 쪽도 시트의 다른 행을 지우지 않는다. */
function upsert_(rows, onlyNewer, forceEmpty) {
  if (!rows || !rows.length) {
    return { ok: true, mode: 'noop', count: Math.max(0, lastRowCount_()), note: '빈 목록이라 바꾸지 않았습니다.' };
  }
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { /* 잠금을 못 잡아도 아래에서 한 줄씩 처리 */ }
  try {
    var sh = sheet_(RECORD_SHEET, REC_HEADERS);
    maybeBackup_();
    var last = sh.getLastRow();
    var index = {};
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) index[String(ids[i][0])] = i + 2;
    }
    var appended = 0, updated = 0, skipped = 0;
    for (var j = 0; j < rows.length; j++) {
      var clean = normalizeRecord_(rows[j]);
      if (!clean) { skipped += 1; continue; }
      var at = index[clean.id];
      var rawScore = rows[j] ? rows[j].stressScore : '';
      if (at) {
        var curValues = sh.getRange(at, 1, 1, REC_HEADERS.length).getValues()[0];
        var cur = rowToRecord_(curValues, at);
        if (onlyNewer && cur.updatedAt && clean.updatedAt <= cur.updatedAt) { skipped += 1; continue; }
        var merged = keepFilled_(clean, cur, forceEmpty);
        if (!forceEmpty && !String(rawScore == null ? '' : rawScore).trim() && cur && cur.stressScore) {
          merged.stressScore = cur.stressScore;
        }
        sh.getRange(at, 1, 1, REC_HEADERS.length).setValues([recordValues_(merged)]);
        updated += 1;
      } else {
        var next = sh.getLastRow() + 1;
        sh.getRange(next, 1, 1, REC_HEADERS.length).setValues([recordValues_(clean)]);
        index[clean.id] = next;
        appended += 1;
      }
    }
    return {
      ok: true,
      appended: appended,
      updated: updated,
      skipped: skipped,
      count: Math.max(0, sh.getLastRow() - 1),
      savedAt: nowStr_()
    };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/** 새 값이 비어 있으면 기존 값을 유지한다(빈 값 덮어쓰기 방지). */
function keepFilled_(next, prev, forceEmpty) {
  if (forceEmpty) return next;
  var out = {};
  for (var k in next) out[k] = next[k];
  var textFields = ['createdAt', 'date', 'child', 'category', 'stressLabel', 'title', 'situation',
    'childReaction', 'parentResponse', 'scriptQuote', 'summary', 'aiInsight', 'patterns', 'source'];
  for (var t = 0; t < textFields.length; t++) {
    var f = textFields[t];
    if (!String(out[f] == null ? '' : out[f]).trim() && prev && String(prev[f] == null ? '' : prev[f]).trim()) {
      out[f] = prev[f];
    }
  }
  if (!out.stressScore && prev && prev.stressScore) out.stressScore = prev.stressScore;
  if (!out.createdAt && prev && prev.createdAt) out.createdAt = prev.createdAt;
  return out;
}

/** 지움 표시(행은 남긴다) */
function remove_(id) {
  var key = String(id || '');
  if (!key) return { ok: false, error: 'id 가 없습니다.' };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) {}
  try {
    var sh = sheet_(RECORD_SHEET, REC_HEADERS);
    var last = sh.getLastRow();
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === key) {
          var row = i + 2;
          sh.getRange(row, 3).setValue(nowStr_());
          sh.getRange(row, REC_HEADERS.length).setValue(true);
          return { ok: true, deleted: key, count: Math.max(0, sh.getLastRow() - 1), savedAt: nowStr_() };
        }
      }
    }
    return { ok: true, deleted: null, count: Math.max(0, sh.getLastRow() - 1), savedAt: nowStr_() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ── 분석요약 ─────────────────────────────────────────── */

function saveSummary_(s) {
  if (!s || !s.id) return { ok: false, error: '요약 id 가 없습니다.' };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) {}
  try {
    var sh = sheet_(SUMMARY_SHEET, SUM_HEADERS);
    var last = sh.getLastRow();
    var at = 0;
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(s.id)) { at = i + 2; break; }
      }
    }
    var values = [s.id, s.updatedAt || nowStr_(), s.periodLabel, s.overallSummary, s.topPatterns, s.encouragement, s.counselor, s.meetingJson];
    if (at) sh.getRange(at, 1, 1, SUM_HEADERS.length).setValues([values]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, SUM_HEADERS.length).setValues([values]);
    return { ok: true, saved: s.id, count: Math.max(0, sh.getLastRow() - 1), savedAt: nowStr_() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ── 아이프로필 ───────────────────────────────────────── */

/** 아이 프로필(별칭·나이·메모)을 id 로 찾아 고치거나 새로 넣는다. 빈 값은 기존 값을 지우지 않는다. */
function saveProfiles_(rows) {
  if (!rows || !rows.length) return { ok: true, mode: 'noop', count: Math.max(0, childRowCount_()) };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) {}
  try {
    var sh = sheet_(CHILD_SHEET, CHILD_HEADERS);
    var last = sh.getLastRow();
    var index = {};
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) index[String(ids[i][0])] = i + 2;
    }
    var appended = 0, updated = 0;
    for (var j = 0; j < rows.length; j++) {
      var clean = normalizeChild_(rows[j]);
      if (!clean) continue;
      var at = index[clean.id];
      if (at) {
        var cur = sh.getRange(at, 1, 1, CHILD_HEADERS.length).getValues()[0];
        var keep = {
          id: clean.id,
          label: clean.label || cellText_(cur[1]),
          name: clean.name || cellText_(cur[2]),
          age: clean.age || cellText_(cur[3]),
          note: clean.note || cellText_(cur[4]),
          updatedAt: clean.updatedAt || nowStr_()
        };
        sh.getRange(at, 1, 1, CHILD_HEADERS.length).setValues([childValues_(keep)]);
        updated += 1;
      } else {
        var next = sh.getLastRow() + 1;
        sh.getRange(next, 1, 1, CHILD_HEADERS.length).setValues([childValues_(clean)]);
        index[clean.id] = next;
        appended += 1;
      }
    }
    return { ok: true, appended: appended, updated: updated, count: Math.max(0, sh.getLastRow() - 1), savedAt: nowStr_() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ── 시트 접근 ────────────────────────────────────────── */

function ss_() {
  var id = SPREADSHEET_ID || '';
  if (!id) {
    try { id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || ''; } catch (e) { id = ''; }
  }
  if (id) return SpreadsheetApp.openById(id);
  var active = null;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { active = null; }
  if (active) return active;
  throw new Error('SPREADSHEET_ID 를 확인해 주세요. (이 시트에 붙은 스크립트가 아니면 시트 주소의 /d/<ID>/ 값을 넣어야 합니다.)');
}

function sheet_(name, headers) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  ensureHeader_(sh, headers);
  return sh;
}

function lastRowCount_() {
  try { return Math.max(0, sheet_(RECORD_SHEET, REC_HEADERS).getLastRow() - 1); } catch (e) { return 0; }
}

function childRowCount_() {
  try { return Math.max(0, sheet_(CHILD_SHEET, CHILD_HEADERS).getLastRow() - 1); } catch (e) { return 0; }
}

function ensureHeader_(sh, headers) {
  var first = [];
  if (sh.getLastRow() >= 1) {
    first = sh.getRange(1, 1, 1, headers.length).getValues()[0]
      .map(function (v) { return String(v || '').trim(); });
  }
  var same = first.length === headers.length && first.every(function (v, i) { return v === headers[i]; });
  if (!same) sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#E8F1FF');
  sh.setFrozenRows(1);
}

function readRecords_() {
  var sh = sheet_(RECORD_SHEET, REC_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, REC_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = rowToRecord_(values[i], i + 2);
    if (r) out.push(r);
  }
  return out;
}

function readSummaries_() {
  var sh = sheet_(SUMMARY_SHEET, SUM_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, SUM_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = String(row[0] || '').trim();
    if (!id) continue;
    out.push({
      id: id,
      updatedAt: cellText_(row[1]),
      periodLabel: cellText_(row[2]),
      overallSummary: cellText_(row[3]),
      topPatterns: cellText_(row[4]),
      encouragement: cellText_(row[5]),
      counselor: cellText_(row[6]),
      meetingJson: cellText_(row[7])
    });
  }
  return out;
}

function readChildren_() {
  var sh = sheet_(CHILD_SHEET, CHILD_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, CHILD_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var c = normalizeChild_({
      id: row[0], label: row[1], name: row[2], age: row[3], note: row[4], updatedAt: row[5]
    });
    if (c) out.push(c);
  }
  return out;
}

function rowToRecord_(row, rowNo) {
  var raw = {
    id: row[0], createdAt: cellText_(row[1]), updatedAt: cellText_(row[2]), date: cellText_(row[3]),
    child: row[4], category: row[5], stressScore: row[6], stressLabel: row[7], title: row[8],
    situation: row[9], childReaction: row[10], parentResponse: row[11], scriptQuote: row[12],
    summary: row[13], aiInsight: row[14], patterns: row[15], source: row[16], deleted: row[17]
  };
  return normalizeRecord_(raw, rowNo);
}

function recordValues_(r) {
  return [r.id, r.createdAt, r.updatedAt, r.date, r.child, r.category, r.stressScore, r.stressLabel,
    r.title, r.situation, r.childReaction, r.parentResponse, r.scriptQuote, r.summary,
    r.aiInsight, r.patterns, r.source, r.deleted];
}

function childValues_(p) {
  return [p.id, p.label, p.name, p.age, p.note, p.updatedAt];
}

/* ── 값 다듬기 ────────────────────────────────────────── */

function normalizeRecord_(r, rowNo) {
  if (!r || typeof r !== 'object') return null;
  var id = String(r.id == null ? '' : r.id).trim();
  if (!id) return null;
  var title = String(r.title == null ? '' : r.title).trim().slice(0, 80);
  var situation = String(r.situation == null ? '' : r.situation).slice(0, 1200);
  var childReaction = String(r.childReaction == null ? '' : r.childReaction).slice(0, 1200);
  var parentResponse = String(r.parentResponse == null ? '' : r.parentResponse).slice(0, 1200);
  var scriptQuote = String(r.scriptQuote == null ? '' : r.scriptQuote).slice(0, 400);
  var summary = String(r.summary == null ? '' : r.summary).slice(0, 240);
  var aiInsight = String(r.aiInsight == null ? '' : r.aiInsight).slice(0, 3000);
  if (!title && !situation && !childReaction && !parentResponse && !scriptQuote && !summary && !aiInsight) return null;
  var created = cellText_(r.createdAt) || nowStr_();
  var date = String(r.date == null ? '' : r.date).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = created.slice(0, 10);
  return {
    id: id,
    createdAt: created,
    updatedAt: cellText_(r.updatedAt) || created,
    date: date,
    child: String(r.child == null ? '' : r.child).slice(0, 20),
    category: String(r.category == null ? '기타' : r.category).slice(0, 20) || '기타',
    stressScore: clampScore_(r.stressScore),
    stressLabel: String(r.stressLabel == null ? '' : r.stressLabel).slice(0, 24),
    title: title || situation.slice(0, 40) || scriptQuote.slice(0, 40) || '(제목 없음' + (rowNo ? ' ' + rowNo + '행' : '') + ')',
    situation: situation,
    childReaction: childReaction,
    parentResponse: parentResponse,
    scriptQuote: scriptQuote,
    summary: summary || situation.slice(0, 120) || childReaction.slice(0, 120) || scriptQuote.slice(0, 120),
    aiInsight: aiInsight,
    patterns: tagString_(r.patterns),
    source: sourceKey_(r.source),
    deleted: isTrue_(r.deleted)
  };
}

function normalizeChild_(p) {
  if (!p || typeof p !== 'object') return null;
  var id = String(p.id == null ? '' : p.id).trim();
  if (!id) return null;
  return {
    id: id,
    label: String(p.label == null ? '' : p.label).trim().slice(0, 20) || '아이',
    name: String(p.name == null ? '' : p.name).trim().slice(0, 20),
    age: String(p.age == null ? '' : p.age).trim().slice(0, 20),
    note: String(p.note == null ? '' : p.note).trim().slice(0, 80),
    updatedAt: cellText_(p.updatedAt) || nowStr_()
  };
}

function summaryFrom_(v) {
  var s = v;
  if (typeof s === 'string') {
    try { s = JSON.parse(s); } catch (e) { s = null; }
  }
  if (!s || typeof s !== 'object') return null;
  return {
    id: String(s.id == null ? '' : s.id).trim(),
    updatedAt: cellText_(s.updatedAt) || nowStr_(),
    periodLabel: String(s.periodLabel == null ? '' : s.periodLabel).slice(0, 40),
    overallSummary: String(s.overallSummary == null ? '' : s.overallSummary).slice(0, 4000),
    topPatterns: tagString_(s.topPatterns),
    encouragement: String(s.encouragement == null ? '' : s.encouragement).slice(0, 1200),
    counselor: summaryCounselor_(s.counselor),
    meetingJson: meetingJson_(s.meeting != null ? s.meeting : s.meetingJson)
  };
}

/** 요약이 어느 전문가(또는 종합)의 것인지. 예전 6열 요약은 종합으로 본다. */
function summaryCounselor_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s || /^(종합|전체|all|total)$/i.test(s)) return '전체';
  return sourceKey_(s);
}

/** 합동 회의 메모는 JSON 문자열로 저장한다. 잘못된 값은 비운다. */
function meetingJson_(v) {
  if (!v) return '';
  var m = v;
  if (typeof m === 'string') {
    var t = m.trim();
    if (!t) return '';
    try { m = JSON.parse(t); } catch (e) { return ''; }
  }
  if (!m || typeof m !== 'object') return '';
  /* 회의 참여자 key 는 앱·시트가 같은 값(mobong/heehi/kkum)을 쓰도록 맞춘다. */
  try {
    if (Array.isArray(m.members)) {
      m.members = m.members.map(function (x) {
        if (!x || typeof x !== 'object') return x;
        var out = {};
        for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k)) out[k] = x[k];
        out.key = sourceKey_(x.key || x.counselor || x.label);
        return out;
      });
    }
  } catch (e) {}
  try { return JSON.stringify(m).slice(0, 4000); } catch (e) { return ''; }
}

/** 전문가 구분 — mobong(조선미) / heehi(최민준, 예전 pickle)
 *  / kkum(오은영) / app(직접기록)
 *  화면에는 전문가 이름만 보이고, 이 key 는 시트 호환을 위해 그대로 둔다. */
function sourceKey_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (/^(kkum|꿈동감동|꿈동|kkumdonggamdong|오은영)$/.test(s)) return 'kkum';
  if (/^(mobong|모봉|모봉이|mb|조선미)$/.test(s)) return 'mobong';
  if (/^(heehi|희희파워|희희|pickle|피클|pkl|최민준)$/.test(s)) return 'heehi';
  return 'app';
}

function tagString_(v) {
  var arr = [];
  if (Array.isArray(v)) arr = v;
  else {
    var s = String(v == null ? '' : v).trim();
    if (/^\s*\[/.test(s)) {
      try { var p = JSON.parse(s); arr = Array.isArray(p) ? p : s.split(','); }
      catch (e) { arr = s.split(','); }
    } else {
      arr = s.split(',');
    }
  }
  var out = [];
  for (var i = 0; i < arr.length && out.length < 8; i++) {
    var t = String(arr[i] == null ? '' : arr[i]).replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (t && out.indexOf(t) < 0) out.push(t);
  }
  return out.join(',');
}

function cellText_(v) {
  if (v == null) return '';
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd\'T\'HH:mm:ss');
  return String(v).trim();
}

function clampInt_(v, min, max) {
  var n = Math.round(Number(v));
  if (!isFinite(n) || !n) return min;
  return Math.max(min, Math.min(max, n));
}

/** 마음 온도 1~5. 빈 값이면 기본 3. */
function clampScore_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return 3;
  var n = Math.round(Number(s));
  if (!isFinite(n)) return 3;
  return Math.max(1, Math.min(5, n));
}

function rowsFrom_(rows, single) {
  var list = rows;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (e) { list = null; }
  }
  if (list && !Array.isArray(list) && typeof list === 'object') list = [list];
  if ((!list || !list.length) && single) {
    if (typeof single === 'string') { try { single = JSON.parse(single); } catch (e) { single = null; } }
    list = single ? [single] : [];
  }
  return Array.isArray(list) ? list : [];
}

function isTrue_(v) {
  if (v === true || v === 1) return true;
  var s = String(v == null ? '' : v).toLowerCase();
  return s === 'true' || s === '1' || s === 'y' || s === 'yes';
}

function errString_(err) {
  return String((err && err.message) || err || '알 수 없는 오류');
}

function nowStr_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}

/* ── 백업 (하루 1회, 최근 30개) ───────────────────────── */

function maybeBackup_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    if (props.getProperty('lastBackup') === today) return;
    var prev = readRecords_();
    if (!prev.length) { props.setProperty('lastBackup', today); return; }
    backup_(prev);
    props.setProperty('lastBackup', today);
  } catch (e) {
    /* 백업 실패가 저장을 막지 않게 */
  }
}

function backup_(prevRows) {
  try {
    if (!prevRows || !prevRows.length) return;
    var ss = ss_();
    var sh = ss.getSheetByName(BACKUP_SHEET);
    if (!sh) {
      sh = ss.insertSheet(BACKUP_SHEET);
      sh.getRange(1, 1, 1, 3).setValues([['시각', '건수', 'JSON']]).setFontWeight('bold').setBackground('#F1F3F5');
      sh.setFrozenRows(1);
    }
    var stamp = nowStr_();
    sh.appendRow([stamp, prevRows.length, JSON.stringify(prevRows)]);
    var last = sh.getLastRow();
    if (last > 31) {
      try { sh.deleteRows(2, last - 31); } catch (e) {}
    }
  } catch (e) {}
}
