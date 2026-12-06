/* 저장소 — 이 기기 브라우저(localStorage)에만 저장한다.
   - 기록 한 건은 id 로 구분하고, 고치면 updatedAt 이 바뀐다.
   - 지운 기록은 deleted=true 로 남겨 둔다(시트에서 다시 내려와 되살아나지 않게).
   - 받아온 기록은 id 기준으로 합치고, 빈 값으로 기존 내용을 덮지 않는다.
   - 기록 형식(육아 상담):
       child 아이(첫째·둘째 등) / category 주제 / stressScore·stressLabel 내 마음 온도
       title 한 줄 제목 / situation 그때 상황 / childReaction 아이 반응
       parentResponse 내가 한 대응 / scriptQuote 실전 멘트 / patterns 반복되는 훈육 패턴
       aiInsight 전문가 분석·처방 */

const KEY = 'parenting_log_v1';
const SUM_KEY = 'parenting_log_summaries_v1';
const CHILD_KEY = 'parenting_log_children_v1';

export const CATEGORIES = ['훈육·규칙', '형제·자매', '등원·공부', '생활 습관', '놀이·미디어', '부모 마음', '기타'];

/* 상담가 구분 — source 값은 시트에도 그대로 저장된다.
   mobong: 조선미(현실 훈육) / heehi: 최민준(남아 심리·실전 말투) / kkum: 오은영(기질·감정)
   app: 앱에서 직접 기록
   화면에는 전문가 이름만 보인다. key(mobong·heehi·kkum)는 시트 호환을 위한 내부 값이라 그대로 둔다.
   예전 값(pickle·피클, 옛 피클 이름)은 각각의 key 로 읽는다. */
export const COUNSELORS = [
  { key: 'mobong', label: '조선미', short: '조선미', person: '조선미', style: '현실 훈육', color: '#0CA678',
    desc: '아이를 예쁘게만 보지 않고 현실적으로, 단호하게. 규칙은 지키게 하되 스스로 책임지는 힘을 길러 주는 코칭입니다.' },
  { key: 'heehi', label: '최민준', short: '최민준', person: '최민준', style: '남아 심리', color: '#3182F6',
    desc: '남아의 행동을 심리로 풀어 주고, 오늘 저녁에 바로 쓸 수 있는 말투를 문장으로 처방합니다.' },
  { key: 'kkum', label: '오은영', short: '오은영', person: '오은영', style: '기질·감정', color: '#F59F00',
    desc: '아이 기질과 감정을 먼저 받아 주고, 지친 부모의 마음을 다독이며 금쪽 같은 처방을 건넵니다.' },
  { key: 'app', label: '직접기록', short: '직접기록', person: '내 기록', style: '내 기록', color: '#8B95A1',
    desc: '내가 직접 남긴 육아 일지입니다.' },
];

export function counselorKey(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (/^(kkum|꿈동감동|꿈동|kkumdonggamdong|오은영)$/.test(s)) return 'kkum';
  if (/^(mobong|모봉|모봉이|mb|조선미)$/.test(s)) return 'mobong';
  if (/^(heehi|희희파워|희희|pickle|피클|pkl|최민준)$/.test(s)) return 'heehi';
  return 'app';
}

export function counselorInfo(v) {
  const k = counselorKey(v);
  return COUNSELORS.find((c) => c.key === k) || COUNSELORS[COUNSELORS.length - 1];
}

export function counselorLabel(v) {
  const k = counselorKey(v);
  const hit = COUNSELORS.find((c) => c.key === k);
  return hit ? hit.label : '직접기록';
}

export function counselorShort(v) {
  const k = counselorKey(v);
  const hit = COUNSELORS.find((c) => c.key === k);
  return hit ? hit.short : '직접기록';
}

/* 내 마음 온도(부모의 그날 컨디션) 1~5 */
export const MOODS = [
  { score: 1, label: '버거움' },
  { score: 2, label: '지침' },
  { score: 3, label: '보통' },
  { score: 4, label: '괜찮음' },
  { score: 5, label: '편안함' },
];

/* 반복되는 훈육 패턴 기본 태그 */
export const DEFAULT_PATTERNS = [
  '떼쓰기', '말 안 듣기', '형제 비교', '규칙 흔들림', '부모 감정 폭발',
  '협상으로 밀기', '신호 놓치기', '회피·미루기', '일관성 부족',
];

/* 아이 프로필 기본값 — 실제 이름·나이는 코드에 넣지 않는다. 설정에서 입력한 값만 쓴다. */
export const DEFAULT_CHILDREN = [
  { id: 'c1', label: '첫째', name: '', age: '', note: '' },
  { id: 'c2', label: '둘째', name: '', age: '', note: '' },
];

export function uid(prefix = 'r') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function nowIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function str(v, max) {
  return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
}

export function parsePatterns(v) {
  let arr;
  if (Array.isArray(v)) arr = v;
  else {
    const s = String(v == null ? '' : v).trim();
    if (!s) return [];
    if (/^\s*\[/.test(s)) {
      try {
        const p = JSON.parse(s);
        arr = Array.isArray(p) ? p : s.split(',');
      } catch (e) { arr = s.split(','); }
    } else {
      arr = s.split(/[,\n]/);
    }
  }
  const out = [];
  for (const t of arr) {
    const v = String(t == null ? '' : t).replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (v && out.indexOf(v) < 0) out.push(v);
    if (out.length >= 8) break;
  }
  return out;
}

export function normalize(r) {
  if (!r || typeof r !== 'object') return null;
  const id = str(r.id, 60) || uid();
  const title = str(r.title, 80);
  const situation = str(r.situation, 1200);
  const childReaction = str(r.childReaction, 1200);
  const parentResponse = str(r.parentResponse, 1200);
  const scriptQuote = str(r.scriptQuote, 400);
  const summary = str(r.summary, 240);
  const aiInsight = str(r.aiInsight, 3000);
  if (!title && !situation && !childReaction && !parentResponse && !scriptQuote && !summary && !aiInsight) return null;

  const createdAt = str(r.createdAt, 25) || nowIso();
  let date = str(r.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = createdAt.slice(0, 10);

  return {
    id,
    createdAt,
    updatedAt: str(r.updatedAt, 25) || createdAt,
    date,
    child: str(r.child, 20),
    category: CATEGORIES.indexOf(r.category) >= 0 ? r.category : '기타',
    stressScore: Math.max(1, Math.min(5, Math.round(Number(r.stressScore) || 3))),
    stressLabel: str(r.stressLabel, 24),
    title: title || (situation ? situation.slice(0, 40) : (scriptQuote ? scriptQuote.slice(0, 40) : '기록')),
    situation,
    childReaction,
    parentResponse,
    scriptQuote,
    summary: summary || situation.slice(0, 120) || childReaction.slice(0, 120) || scriptQuote.slice(0, 120),
    aiInsight,
    patterns: parsePatterns(r.patterns),
    source: counselorKey(r.source || 'app'),
    deleted: r.deleted === true || String(r.deleted).toLowerCase() === 'true',
  };
}

function readList(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}

export function load() {
  const out = [];
  for (const r of readList(KEY)) {
    const clean = normalize(r);
    if (clean) out.push(clean);
  }
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (tsVal(a.createdAt) < tsVal(b.createdAt) ? 1 : -1)));
  return out;
}

export function saveAll(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify((list || []).filter(Boolean)));
    return true;
  } catch (e) { return false; }
}

export function upsert(list, record) {
  const clean = normalize(record);
  if (!clean) return list;
  clean.updatedAt = nowIso();
  const out = list.slice();
  const i = out.findIndex((r) => r.id === clean.id);
  if (i >= 0) out[i] = clean; else out.push(clean);
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (tsVal(a.createdAt) < tsVal(b.createdAt) ? 1 : -1)));
  saveAll(out);
  return out;
}

export function softRemove(list, id) {
  const out = list.map((r) => (r.id === id ? Object.assign({}, r, { deleted: true, updatedAt: nowIso() }) : r));
  saveAll(out);
  return out;
}

/** 들어온 값을 비어 있지 않을 때만 채운다(빈 값 덮어쓰기 방지). */
function fillEmpty(base, extra) {
  const out = Object.assign({}, base);
  for (const k of ['child', 'title', 'situation', 'childReaction', 'parentResponse', 'scriptQuote',
    'summary', 'aiInsight', 'stressLabel']) {
    if (!out[k] && extra[k]) out[k] = extra[k];
  }
  if (!out.patterns || !out.patterns.length) out.patterns = extra.patterns || [];
  return out;
}

/** '2026-12-06T11:00:00' 과 '2026-12-06 11:00' 을 같은 기준(밀리초)으로 비교한다.
 *  문자열로만 비교하면 'T'(84)와 ' '(32) 때문에 피클이 시트에 쓴 최신 기록이 밀릴 수 있다. */
export function tsVal(v) {
  if (!v) return 0;
  if (v instanceof Date) return v.getTime();
  const s = String(v).trim();
  if (!s) return 0;
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

function newer(a, b) {
  return tsVal(a.updatedAt) >= tsVal(b.updatedAt) ? a : b;
}

/** 두 목록을 id 로 합친다. 지움 표시는 어느 쪽에 있든 유지된다. */
export function mergeRecords(current, incoming) {
  const map = new Map();
  for (const r of current || []) {
    const c = normalize(r);
    if (c) map.set(c.id, c);
  }
  for (const r of incoming || []) {
    const c = normalize(r);
    if (!c) continue;
    const old = map.get(c.id);
    if (!old) { map.set(c.id, c); continue; }
    const pick = newer(old, c);
    const other = pick === old ? c : old;
    const merged = fillEmpty(pick, other);
    merged.createdAt = [old.createdAt, c.createdAt].filter(Boolean).sort()[0] || merged.createdAt;
    merged.deleted = !!old.deleted || !!c.deleted;
    merged.updatedAt = newer(old, c).updatedAt;
    map.set(c.id, merged);
  }
  const out = Array.from(map.values());
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (tsVal(a.createdAt) < tsVal(b.createdAt) ? 1 : -1)));
  return out;
}

/* ── 아이 프로필 ─────────────────────────── */

function parseAliases(v) {
  let arr = v;
  if (typeof v === 'string') arr = v.split('|');
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const x of arr) {
    const t = String(x == null ? '' : x).trim().slice(0, 20);
    if (t && out.indexOf(t) < 0) out.push(t);
  }
  return out.slice(-8);
}

export function normalizeChild(p) {
  if (!p || typeof p !== 'object') return null;
  const id = str(p.id, 20) || uid('c');
  const label = str(p.label, 20) || '아이';
  return {
    id,
    label,
    name: str(p.name, 20),
    age: str(p.age, 20),
    note: str(p.note, 80),
    // 이름을 바꾼 뒤에도 옛 기록이 이 아이에게 붙어 있도록 옛 표시 이름을 적어 둔다(최근 8개).
    aliases: parseAliases(p.aliases),
    updatedAt: str(p.updatedAt, 25) || nowIso(),
  };
}

export function loadChildren() {
  const out = [];
  for (const p of readList(CHILD_KEY)) {
    const c = normalizeChild(p);
    if (c) out.push(c);
  }
  if (!out.length) return DEFAULT_CHILDREN.map((p) => Object.assign({}, p, { updatedAt: nowIso() }));
  return out;
}

export function saveChildren(list) {
  try { localStorage.setItem(CHILD_KEY, JSON.stringify((list || []).filter(Boolean))); return true; }
  catch (e) { return false; }
}

export function upsertChild(list, child) {
  const c = normalizeChild(child);
  if (!c) return list;
  c.updatedAt = nowIso();
  const out = list.slice();
  const i = out.findIndex((p) => p.id === c.id);
  if (i >= 0) out[i] = c; else out.push(c);
  saveChildren(out);
  return out;
}

export function mergeChildren(current, incoming) {
  const map = new Map();
  for (const p of current || []) { const c = normalizeChild(p); if (c) map.set(c.id, c); }
  for (const p of incoming || []) {
    const c = normalizeChild(p);
    if (!c) continue;
    const old = map.get(c.id);
    if (!old) { map.set(c.id, c); continue; }
    const pick = newer(old, c);
    const other = pick === old ? c : old;
    map.set(c.id, {
      ...pick,
      label: pick.label || other.label,
      name: pick.name || other.name,
      age: pick.age || other.age,
      note: pick.note || other.note,
      aliases: parseAliases((pick.aliases || []).concat(other.aliases || [])),
    });
  }
  const out = Array.from(map.values());
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

/** 프로필에 붙인 이름(별칭). 없으면 첫째·둘째 같은 기본 이름. */
export function childDisplay(p) {
  if (!p) return '';
  return String(p.name || p.label || '').trim();
}

/** 기록의 child 값이 그 프로필의 것인지(이름을 바꿔도 옛 값이 계속 붙게). */
export function recordChildIs(r, p) {
  if (!r || !p) return false;
  const v = String(r.child || '').trim();
  if (!v) return false;
  if (v === String(p.label || '').trim()) return true;
  if (p.name && v === String(p.name).trim()) return true;
  return (p.aliases || []).indexOf(v) >= 0;
}

/* ── 분석 요약 ─────────────────────────────── */

/** 요약이 어느 상담가(또는 종합)의 것인지. 예전 요약은 종합으로 본다. */
export function summaryCounselor(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s || /^(종합|전체|all|total)$/i.test(s)) return '전체';
  return counselorKey(s);
}

/** 합동 회의 메모 — 세 전문가 소견과 공동 실행 전략. */
export function normalizeMeeting(v) {
  let m = v;
  if (typeof m === 'string') {
    const t = m.trim();
    if (!t) return null;
    try { m = JSON.parse(t); } catch (e) { return null; }
  }
  if (!m || typeof m !== 'object') return null;
  const headline = str(m.headline || m.summary || m.conclusion, 600);
  const members = [];
  for (const item of (Array.isArray(m.members) ? m.members : [])) {
    if (!item || typeof item !== 'object') continue;
    const point = str(item.point || item.note || item.text || item.summary, 600);
    if (!point) continue;
    members.push({ key: counselorKey(item.key || item.counselor || item.label), point });
  }
  const strategy = [];
  const raw = m.strategy || m.strategies || m.actions || [];
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/\r?\n+/);
  for (const x of list) {
    const t = str(x, 240);
    if (t) strategy.push(t);
    if (strategy.length >= 6) break;
  }
  if (!headline && !members.length && !strategy.length) return null;
  return { headline, members, strategy };
}

export function normalizeSummary(s) {
  if (!s || typeof s !== 'object') return null;
  const id = str(s.id, 60) || uid('s');
  const overallSummary = str(s.overallSummary, 4000);
  const topPatterns = parsePatterns(s.topPatterns);
  const encouragement = str(s.encouragement, 1200);
  const periodLabel = str(s.periodLabel, 40);
  const counselor = summaryCounselor(s.counselor || s.who);
  const meeting = normalizeMeeting(s.meeting != null ? s.meeting : s.meetingJson);
  if (!overallSummary && !encouragement && !topPatterns.length && !meeting) return null;
  return {
    id,
    updatedAt: str(s.updatedAt, 25) || nowIso(),
    periodLabel,
    overallSummary,
    topPatterns,
    encouragement,
    counselor,
    meeting,
  };
}

export function loadSummaries() {
  const out = [];
  for (const s of readList(SUM_KEY)) {
    const c = normalizeSummary(s);
    if (c) out.push(c);
  }
  out.sort((a, b) => (tsVal(a.updatedAt) < tsVal(b.updatedAt) ? 1 : -1));
  return out;
}

export function saveSummaries(list) {
  try { localStorage.setItem(SUM_KEY, JSON.stringify((list || []).filter(Boolean))); return true; }
  catch (e) { return false; }
}

export function upsertSummary(list, summary) {
  const c = normalizeSummary(summary);
  if (!c) return list;
  const out = list.slice();
  const i = out.findIndex((s) => s.id === c.id);
  if (i >= 0) out[i] = c; else out.push(c);
  out.sort((a, b) => (tsVal(a.updatedAt) < tsVal(b.updatedAt) ? 1 : -1));
  saveSummaries(out);
  return out;
}

export function mergeSummaries(current, incoming) {
  const map = new Map();
  for (const s of current || []) { const c = normalizeSummary(s); if (c) map.set(c.id, c); }
  for (const s of incoming || []) {
    const c = normalizeSummary(s);
    if (!c) continue;
    const old = map.get(c.id);
    if (!old) { map.set(c.id, c); continue; }
    const pick = newer(old, c);
    const other = pick === old ? c : old;
    map.set(c.id, {
      ...pick,
      periodLabel: pick.periodLabel || other.periodLabel,
      overallSummary: pick.overallSummary || other.overallSummary,
      encouragement: pick.encouragement || other.encouragement,
      topPatterns: (pick.topPatterns && pick.topPatterns.length) ? pick.topPatterns : (other.topPatterns || []),
      counselor: pick.counselor || other.counselor,
      meeting: pick.meeting || other.meeting,
    });
  }
  const out = Array.from(map.values());
  out.sort((a, b) => (tsVal(a.updatedAt) < tsVal(b.updatedAt) ? 1 : -1));
  return out;
}

/* ── 백업 ─────────────────────────────────── */

export function exportPayload(records, summaries, children) {
  return {
    app: 'parenting-log',
    version: 1,
    exportedAt: nowIso(),
    count: (records || []).length,
    records: (records || []).filter((r) => !r.deleted),
    summaries: summaries || [],
    children: children || [],
  };
}

/** 백업 JSON(문자열/객체)을 읽어 { records, summaries, children } 로 돌려준다. 실패는 throw. */
export function parseBackup(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch (e) { throw new Error('JSON 형식이 아니에요'); }
  }
  if (!data || typeof data !== 'object') throw new Error('백업 파일을 읽지 못했어요');
  const list = Array.isArray(data) ? data : (Array.isArray(data.records) ? data.records : null);
  if (!list) throw new Error('기록 목록이 없어요');
  const records = [];
  for (const r of list) { const c = normalize(r); if (c) records.push(c); }
  const summaries = [];
  for (const s of (Array.isArray(data.summaries) ? data.summaries : [])) {
    const c = normalizeSummary(s); if (c) summaries.push(c);
  }
  const children = [];
  for (const p of (Array.isArray(data.children) ? data.children : [])) {
    const c = normalizeChild(p); if (c) children.push(c);
  }
  if (!records.length && !summaries.length) throw new Error('가져올 기록이 없어요');
  return { records, summaries, children };
}
