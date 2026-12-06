/* 아이마음 — 화면과 동작 */
import * as store from './store.js';
import * as sheet from './sheet.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const VIEW = $('#view');
const OVERLAY = $('#overlayRoot');
const TOAST = $('#toast');
const SYNCBAR = $('#syncbar');
const FAB = $('#btnAdd');
const FILE_INPUT = $('#jsonInput');

const MOOD_COLOR = ['#d64570', '#c07516', '#98a2b3', '#3fbf8f', '#3182f6'];

/* 실행할 한 가지 — 반복 패턴별 */
const ACTION_FOR = {
  '떼쓰기': '다음에는 아이가 떼를 쓰기 시작한 순간에 말을 고르지 말고, 먼저 "지금 화가 났구나"를 한 문장으로 붙여 주세요.',
  '말 안 듣기': '지시를 한 번에 하나씩, 눈을 맞추고 10초를 기다린 뒤에 말해 보세요. 두 번 말하기 전에 손을 잡고 다시 말하는 편이 낫습니다.',
  '형제 비교': '비교하는 말이 나오려 할 때 "너는 너"라는 문장으로 바꿔 보세요. 다음 기록에서 그 장면을 하나 적어 두면 좋습니다.',
  '규칙 흔들림': '오늘 한 번 정한 규칙을 내일도 같은 말로 반복해 보세요. 규칙은 아이가 아니라 부모가 지키는 것으로 먼저 보여 주세요.',
  '부모 감정 폭발': '목소리가 올라갈 것 같으면 "엄마(아빠) 지금 화나서 잠깐 쉬고 올게"라고 말하고 3분을 벌어 보세요.',
  '협상으로 밀기': '아이가 계속 조건을 바꾸면 "그건 이미 정했어" 한 문장만 남기고 더 설명하지 않는 연습을 해 보세요.',
  '신호 놓치기': '아이가 무너지기 5분 전에 무슨 일이 있었는지 기록에 한 줄 적어 보세요. 그 장면이 예방 지점입니다.',
  '회피·미루기': '미뤄 둔 이야기를 오늘 5분만, 짧게 꺼내 보세요. 짧게 끝내는 경험이 다음을 쉽게 만듭니다.',
  '일관성 부족': '부모 둘이 오늘 하나만 같은 문장으로 맞춰 보세요. 서로 다른 말보다 같은 말 한 번이 낫습니다.',
};
const DEFAULT_ACTION = '다음 기록에는 그 장면에서 아이가 실제로 한 말과 내가 실제로 한 말을 나란히 적어 보세요. 다음 처방이 훨씬 구체적으로 나옵니다.';

const EMOTION_SUGGEST = ['짜증', '지침', '속상함', '죄책감', '불안', '평온'];

const state = {
  records: [],
  summaries: [],
  children: store.DEFAULT_CHILDREN.map((p) => Object.assign({}, p)),
  tab: 'home',
  query: '',
  category: '전체',
  counselor: 'all',
  child: 'all',
  sheetUrl: null,
  sync: { loading: false, error: '', at: '' },
  pulling: false,
  lastPullAt: 0,
  editingId: null,
  formPatterns: [],
  formChildId: '',
  formSource: 'app',
  lastSavedId: '',
};

/* ── 유틸 ─────────────────────────────────── */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function dateLabel(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  if (!m) return String(d || '');
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const w = ['일', '월', '화', '수', '목', '금', '토'][dt.getDay()];
  return `${Number(m[2])}월 ${Number(m[3])}일 (${w})`;
}

function dateShort(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  return m ? `${Number(m[2])}/${Number(m[3])}` : '';
}

function moodName(score) {
  const m = store.MOODS.find((x) => x.score === score);
  return m ? m.label : '';
}

function toast(msg, ms) {
  TOAST.textContent = msg;
  TOAST.classList.add('is-on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => TOAST.classList.remove('is-on'), ms || 2300);
}

function activeRecords() {
  return state.records.filter((r) => !r.deleted);
}

function profileById(id) {
  return state.children.find((p) => p.id === id) || null;
}

function profileForRecord(r) {
  return state.children.find((p) => store.recordChildIs(r, p)) || null;
}

function childNameOfRecord(r) {
  const p = profileForRecord(r);
  return p ? store.childDisplay(p) : (String(r.child || '').trim() || '아이');
}

/* 지금 고른 상담가·아이의 기록만. 'all' 은 종합. */
function scopedRecords() {
  const all = activeRecords();
  const byWho = state.counselor === 'all' ? all : all.filter((r) => r.source === state.counselor);
  const p = state.child === 'all' ? null : profileById(state.child);
  if (!p) return byWho;
  return byWho.filter((r) => store.recordChildIs(r, p));
}

/* 상담가 전환 세그먼트 — 종합 + 세 전문가 (+직접기록) */
function segHtml() {
  const has = (k) => activeRecords().some((r) => r.source === k);
  const items = [{ key: 'all', label: '종합' }];
  for (const c of store.COUNSELORS) {
    if (c.key === 'app' && !has('app')) continue;
    items.push({ key: c.key, label: c.short });
  }
  return `<div class="seg" role="tablist" aria-label="상담가 선택">${items.map((x) => `
    <button class="seg__btn${state.counselor === x.key ? ' is-on' : ''}" type="button" role="tab" aria-selected="${state.counselor === x.key}" data-action="counselor" data-who="${esc(x.key)}">${esc(x.label)}</button>`).join('')}</div>`;
}

/* 아이 필터 — 설정에서 붙인 이름이 있으면 그 이름으로 보인다. */
function childRowHtml() {
  const items = [{ id: 'all', label: '전체' }].concat(state.children.map((p) => ({ id: p.id, label: store.childDisplay(p) })));
  return `
  <div class="childrow" role="tablist" aria-label="아이 선택">
    <span class="childrow__label" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8.4" r="3.4" stroke="currentColor" stroke-width="1.8"/><path d="M5.6 19.4c.5-3.1 3.2-5.2 6.4-5.2s5.9 2.1 6.4 5.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      아이
    </span>
    ${items.map((x) => `<button class="chip chip--child${state.child === x.id ? ' is-on' : ''}" type="button" role="tab" aria-selected="${state.child === x.id}" data-action="child-filter" data-child="${esc(x.id)}">${esc(x.label)}</button>`).join('')}
  </div>`;
}

function byId(id) {
  return state.records.find((r) => r.id === id) || null;
}

function countMap(list) {
  const map = new Map();
  for (const k of list) {
    const v = String(k || '').trim();
    if (!v) continue;
    map.set(v, (map.get(v) || 0) + 1);
  }
  return map;
}

function topPatterns(recs, limit) {
  const arr = [];
  for (const r of recs) for (const p of (r.patterns || [])) arr.push(p);
  const map = countMap(arr);
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))
    .slice(0, limit || 6);
}

function categoryShare(recs) {
  const map = countMap(recs.map((r) => r.category));
  const total = recs.length || 1;
  return store.CATEGORIES.map((c) => ({
    name: c,
    count: map.get(c) || 0,
    pct: Math.round(((map.get(c) || 0) / total) * 100),
  })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
}

function avgMood(recs) {
  if (!recs.length) return 0;
  return recs.reduce((s, r) => s + (Number(r.stressScore) || 3), 0) / recs.length;
}

function filteredRecords() {
  const q = state.query.trim().toLowerCase();
  return scopedRecords().filter((r) => {
    if (state.category !== '전체' && r.category !== state.category) return false;
    if (!q) return true;
    const hay = [
      r.title, r.summary, r.situation, r.childReaction, r.parentResponse, r.scriptQuote,
      r.aiInsight, r.stressLabel, r.category, r.child, (r.patterns || []).join(' '),
    ].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  });
}

function recentScripts(recs, limit) {
  return recs
    .filter((r) => String(r.scriptQuote || '').trim())
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (String(a.createdAt || '') < String(b.createdAt || '') ? 1 : -1)))
    .slice(0, limit || 6);
}

/* ── 그리기 ───────────────────────────────── */

function render() {
  if (state.tab === 'analysis') VIEW.innerHTML = viewAnalysis();
  else if (state.tab === 'settings') VIEW.innerHTML = viewSettings();
  else VIEW.innerHTML = viewHome();

  FAB.hidden = state.tab !== 'home';
  $$('.tabbar__btn').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === state.tab));
  $('#btnSettings').classList.toggle('is-on', state.tab === 'settings');
  updateSyncbar();
}

function updateSyncbar() {
  if (!state.sheetUrl) { SYNCBAR.hidden = true; return; }
  SYNCBAR.hidden = false;
  SYNCBAR.classList.toggle('is-error', !!state.sync.error);
  SYNCBAR.classList.toggle('is-loading', !!state.sync.loading);
  let text;
  if (state.sync.loading) text = '비공개 시트에서 불러오는 중…';
  else if (state.sync.error) text = '시트 연결 확인 필요 · ' + state.sync.error;
  else text = '비공개 시트 연결됨 · 마지막 동기화 ' + (state.sync.at || '방금');
  SYNCBAR.innerHTML = `<span class="syncbar__dot"></span><span>${esc(text)}</span>`;
}

/* ── 홈 ──────────────────────────────────── */

function viewHome() {
  const recs = scopedRecords();
  const list = filteredRecords();
  const avg = avgMood(recs);
  const patternTop = topPatterns(recs, 1)[0];
  const emotion = (() => {
    if (patternTop) return { value: patternTop.name, kind: '가장 잦은 패턴' };
    const m = countMap(recs.map((r) => r.stressLabel));
    if (m.size) {
      const [name] = Array.from(m.entries()).sort((a, b) => b[1] - a[1])[0];
      return { value: name, kind: '가장 잦은 내 감정' };
    }
    const c = countMap(recs.map((r) => r.category));
    if (c.size) {
      const [name] = Array.from(c.entries()).sort((a, b) => b[1] - a[1])[0];
      return { value: name, kind: '가장 잦은 주제' };
    }
    return { value: '—', kind: '가장 잦은 패턴' };
  })();

  const cats = ['전체'].concat(store.CATEGORIES);
  const chips = cats.map((c) => (
    `<button class="chip${state.category === c ? ' is-on' : ''}" type="button" data-action="cat-filter" data-cat="${esc(c)}">${esc(c)}</button>`
  )).join('');

  const who = state.counselor === 'all' ? '' : store.counselorShort(state.counselor);
  const whoLabel = who ? store.counselorLabel(state.counselor) : '';
  const childP = state.child === 'all' ? null : profileById(state.child);
  const scopeName = [childP ? store.childDisplay(childP) : '', whoLabel].filter(Boolean).join(' · ');

  const body = list.length
    ? `<div class="timeline">${list.slice(0, 100).map(entryCard).join('')}</div>`
    : (recs.length
      ? `<div class="card empty">
           <div class="empty__art"><svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.4" stroke="currentColor" stroke-width="1.9"/><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg></div>
           <h3>찾는 기록이 없어요</h3>
           <p>검색어나 주제를 바꿔 보세요.</p>
         </div>`
      : `<div class="card empty">
           <div class="empty__art"><svg viewBox="0 0 24 24" fill="none"><path d="M4.4 6.6A2.6 2.6 0 0 1 7 4h10a2.6 2.6 0 0 1 2.6 2.6v7.2A2.6 2.6 0 0 1 17 16.4h-4.6l-3.5 3v-3H7a2.6 2.6 0 0 1-2.6-2.6V6.6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 12.6c-1.9-1.4-3.1-2.4-3.1-3.7 0-.9.7-1.6 1.6-1.6.6 0 1.2.3 1.5.9.3-.6.9-.9 1.5-.9.9 0 1.6.7 1.6 1.6 0 1.3-1.2 2.3-3.1 3.7Z" fill="currentColor"/></svg></div>
           <h3>${scopeName ? esc(scopeName) + ' 기록이 아직 없어요' : '첫 육아 기록을 남겨 보세요'}</h3>
           <p>${scopeName ? '이 범위의 기록이 쌓이면 여기에 모입니다.<br>상담가나 아이를 바꾸거나 직접 한 줄 남겨 보세요.' : '세 전문가에게 이야기하면 자동으로 쌓이고,<br>여기서 직접 한 줄만 남겨도 됩니다.'}</p>
           <button class="btn btn--primary btn--sm" type="button" data-action="add">직접 기록</button>
         </div>`);

  const pin = avg ? `style="left:${Math.max(0, Math.min(100, ((avg - 1) / 4) * 100))}%"` : 'style="left:50%;opacity:.35"';
  const scripts = recentScripts(recs, 1);
  const quote = scripts.length ? scriptHero(scripts[0]) : '';

  return `
  ${segHtml()}
  ${childRowHtml()}

  <section class="hero card">
    <div class="hero__eyebrow">${scopeName ? esc(scopeName) + ' 기록' : '지금까지 쌓인 육아 기록'}</div>
    <div class="hero__stats">
      <div class="hero__stat"><b>${recs.length}<small>건</small></b><span>기록</span></div>
      <div class="hero__divider"></div>
      <div class="hero__stat"><b>${avg ? avg.toFixed(1) : '—'}<small>/5</small></b><span>평균 마음 온도</span></div>
      <div class="hero__divider"></div>
      <div class="hero__stat"><em>${esc(emotion.value)}</em><span>${emotion.kind}</span></div>
    </div>
    <div class="tempbar">
      <div class="tempbar__track"></div>
      <div class="tempbar__mask"><span class="tempbar__pin" ${pin}></span></div>
      <div class="tempbar__labels"><span>버거움</span><span>보통</span><span>편안함</span></div>
    </div>
  </section>

  ${quote}

  <div class="search${state.query ? ' has-value' : ''}" id="searchWrap">
    <svg class="search__icon" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.4" stroke="currentColor" stroke-width="1.9"/><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
    <input type="search" id="qInput" placeholder="상황·아이 반응·멘트 검색" value="${esc(state.query)}" autocomplete="off">
    <button class="search__clear" type="button" data-action="clear-query" aria-label="검색어 지우기"><svg viewBox="0 0 24 24" fill="none"><path d="m7 7 10 10M17 7 7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
  </div>

  <div class="chips">${chips}</div>

  ${body}`;
}

function scriptHero(r) {
  return `
  <section class="card script">
    <div class="script__head">
      <span class="script__kind">오늘 쓸 말</span>
      <span class="script__title">${esc(r.title)}</span>
    </div>
    <div class="script__body">${esc(r.scriptQuote)}</div>
    <div class="script__foot">
      <span class="script__hint">${esc(childNameOfRecord(r))} · ${esc(store.counselorShort(r.source))} 처방</span>
      <button class="script-copy" type="button" data-action="copy-script" data-id="${esc(r.id)}">
        <svg viewBox="0 0 24 24" fill="none"><rect x="8.5" y="8.5" width="10" height="11" rx="2.2" stroke="currentColor" stroke-width="1.8"/><path d="M15.2 8.5V6.7c0-1.2-1-2.2-2.2-2.2H6.7c-1.2 0-2.2 1-2.2 2.2v7.5c0 1.2 1 2.2 2.2 2.2h1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        복사
      </button>
    </div>
  </section>`;
}

function whoBadge(source) {
  const k = store.counselorKey(source);
  return `<span class="who who--${k}">${esc(store.counselorShort(k))}</span>`;
}

function childTag(r) {
  return `<span class="childtag"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8.4" r="3.4" stroke="currentColor" stroke-width="2"/><path d="M6.2 19.2c.5-2.9 2.9-4.8 5.8-4.8s5.3 1.9 5.8 4.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${esc(childNameOfRecord(r))}</span>`;
}

function entryCard(r) {
  const tags = (r.patterns || []).slice(0, 2)
    .map((p) => `<span class="tag tag--warn">${esc(p)}</span>`).join('');
  const quote = r.scriptQuote
    ? `<div class="entry__quote">“${esc(r.scriptQuote)}”</div>` : '';
  return `
  <button class="entry" type="button" data-action="open" data-id="${esc(r.id)}">
    <div class="entry__top">
      ${whoBadge(r.source)}
      ${childTag(r)}
      <span class="entry__date">${dateLabel(r.date)}</span>
      <span class="entry__cat">${esc(r.category)}</span>
    </div>
    <div class="entry__title">${esc(r.title)}</div>
    <div class="entry__sum">${esc(r.summary || r.situation || r.childReaction || r.parentResponse)}</div>
    ${quote}
    <div class="entry__foot">
      <span class="badge m${r.stressScore}"><i class="badge__dot"></i>${esc(r.stressLabel || moodName(r.stressScore))}</span>
      ${tags}
      ${r.aiInsight ? '<span class="tag">분석 완료</span>' : ''}
    </div>
  </button>`;
}

/* ── 분석 ────────────────────────────────── */

function catMoodRows(recs) {
  return store.CATEGORIES.map((c) => {
    const list = recs.filter((r) => r.category === c);
    return { name: c, count: list.length, avg: list.length ? avgMood(list) : 0 };
  });
}

function weekdayRows(recs) {
  const days = ['월', '화', '수', '목', '금', '토', '일'];
  const buckets = days.map(() => []);
  for (const r of recs) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(r.date || ''));
    if (!m) continue;
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    buckets[(dt.getDay() + 6) % 7].push(Number(r.stressScore) || 3);
  }
  return days.map((d, i) => ({
    day: d,
    count: buckets[i].length,
    avg: buckets[i].length ? buckets[i].reduce((a, b) => a + b, 0) / buckets[i].length : 0,
  }));
}

/* 반응을 적은 기록 중 마음이 괜찮았던(3 이상) 기록을 최근 순으로. */
function recoveryTips(recs, limit) {
  const withResponse = recs.filter((r) => String(r.parentResponse || '').trim());
  const strong = withResponse.filter((r) => (Number(r.stressScore) || 3) >= 3);
  return (strong.length ? strong : withResponse)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (String(a.createdAt || '') < String(b.createdAt || '') ? 1 : -1)))
    .slice(0, limit || 5);
}

function excerpt(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trim() + '…' : t;
}

/* ── 전문가 리포트 · 합동 회의 ────────────── */

function summaryFor(key) {
  return state.summaries.find((s) => s.counselor === key) || null;
}

function meetingCard(summary) {
  const m = (summary && summary.meeting) || null;
  const base = [
    { key: 'mobong', label: '조선미', style: '현실 훈육' },
    { key: 'heehi', label: '최민준', style: '남아 심리' },
    { key: 'kkum', label: '오은영', style: '기질·감정' },
  ];
  const members = base.map((b) => {
    const hit = m && (m.members || []).find((x) => x.key === b.key);
    return { key: b.key, label: b.label, style: b.style, point: hit ? hit.point : '' };
  });
  const headline = m && m.headline ? m.headline : '';
  const strategy = (m && m.strategy) || [];
  return `
  <section class="card meeting">
    <div class="meeting__head">
      <span class="meeting__title">🤝 3인 육아 전문가 합동 회의 결과</span>
      <span class="meeting__period">${summary && summary.periodLabel ? esc(summary.periodLabel) : '세 전문가의 시선'}</span>
    </div>
    <p class="meeting__lead${headline ? '' : ' is-muted'}">${headline ? esc(headline) : '아직 합동 회의 기록이 없습니다. 조선미(현실 훈육), 최민준(남아 심리), 오은영(기질·감정) 세 전문가의 소견이 비공개 시트의 분석요약에 쌓이면, 여기에 회의 결론이 정리됩니다.'}</p>
    <div class="meeting__grid">
      ${members.map((x) => `
      <div class="meeting__member mp--${x.key}">
        <div class="meeting__who"><span class="who who--${x.key}">${esc(x.label)}</span><em>${esc(x.style)}</em></div>
        <p class="${x.point ? '' : 'is-muted'}">${x.point ? esc(x.point) : '소견 대기 중'}</p>
      </div>`).join('')}
    </div>
    ${strategy.length
      ? `<div class="report__action"><b>공동 실행 전략</b>${strategy.map((s) => `<p>· ${esc(s)}</p>`).join('')}</div>`
      : '<p class="field__hint" style="margin-top:12px">공동 실행 전략은 세 전문가의 회의가 끝나면 이 자리에 정리됩니다.</p>'}
  </section>`;
}

function counselorCard(c, list) {
  list = list || activeRecords().filter((r) => r.source === c.key);
  return `
  <section class="card counsel">
    <div class="counsel__top">
      <span class="who who--${c.key}">${esc(c.label)}</span>
      <em class="counsel__style">${esc(c.style)}</em>
      <span class="counsel__count">${list.length}건 · 평균 ${list.length ? avgMood(list).toFixed(1) : '—'}</span>
    </div>
    <p class="counsel__desc">${esc(c.desc)}</p>
  </section>`;
}

function viewAnalysis() {
  const all = activeRecords().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt < b.createdAt ? -1 : 1)));
  const seg = segHtml();
  const who = state.counselor;
  const totalSummary = summaryFor('전체');

  if (!all.length) {
    return `
    ${seg}
    <div class="card empty" style="margin-top:8px">
      <div class="empty__art"><svg viewBox="0 0 24 24" fill="none"><path d="M4.5 18.5V13m5-2.5V18.5m5-4.5v4.5m5-10v10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
      <h3>분석할 기록이 아직 없어요</h3>
      <p>기록이 쌓이면 마음 온도 추이와<br>요일 흐름, 실제로 통했던 대응이 보입니다.</p>
      <button class="btn btn--primary btn--sm" type="button" data-action="add">첫 기록 남기기</button>
    </div>`;
  }

  const recs = scopedRecords();
  const info = who === 'all' ? null : store.COUNSELORS.find((c) => c.key === who);

  if (!recs.length) {
    return `
    ${seg}
    ${childRowHtml()}
    <div class="card empty" style="margin-top:8px">
      <div class="empty__art"><svg viewBox="0 0 24 24" fill="none"><path d="M4.5 18.5V13m5-2.5V18.5m5-4.5v4.5m5-10v10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
      <h3>${esc(info ? info.short : '이 범위')} 기록이 아직 없어요</h3>
      <p>이 범위의 기록이 쌓이면 마음 온도와 패턴이 보입니다.</p>
      <button class="btn btn--primary btn--sm" type="button" data-action="counselor" data-who="all">종합으로 보기</button>
    </div>`;
  }

  const avg = avgMood(recs);
  const patterns = topPatterns(recs, 6);
  const share = categoryShare(recs);
  const filterSummary = who === 'all' ? totalSummary : summaryFor(who);

  const byWho = store.COUNSELORS.map((c) => {
    const list = recs.filter((r) => r.source === c.key);
    return { key: c.key, label: c.short, count: list.length, avg: avgMood(list) };
  }).filter((x) => x.count > 0);
  const rowsWho = byWho.length ? byWho : store.COUNSELORS.map((c) => ({ key: c.key, label: c.short, count: 0, avg: 0 }));
  const maxWho = Math.max(1, ...rowsWho.map((x) => x.count));
  const whoRows = rowsWho.map((x) => `
    <div class="whorow whorow--${x.key}">
      <span class="who who--${x.key}">${esc(x.label)}</span>
      <span class="whorow__bar"><i style="width:${Math.round((x.count / maxWho) * 100)}%"></i></span>
      <span class="whorow__num">${x.count}건</span>
      <span class="whorow__avg">${x.count ? x.avg.toFixed(1) : '—'}</span>
    </div>`).join('');

  const byChild = state.children.map((p) => {
    const list = recs.filter((r) => store.recordChildIs(r, p));
    return { id: p.id, label: store.childDisplay(p), count: list.length, avg: avgMood(list), scripts: list.filter((r) => r.scriptQuote).length };
  });
  const maxChild = Math.max(1, ...byChild.map((x) => x.count));
  const childRows = byChild.map((x) => `
    <div class="whorow">
      <span class="childtag"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8.4" r="3.4" stroke="currentColor" stroke-width="2"/><path d="M6.2 19.2c.5-2.9 2.9-4.8 5.8-4.8s5.3 1.9 5.8 4.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${esc(x.label)}</span>
      <span class="whorow__bar"><i style="width:${Math.round((x.count / maxChild) * 100)}%"></i></span>
      <span class="whorow__num">${x.count}건</span>
      <span class="whorow__avg">${x.count ? x.avg.toFixed(1) : '—'}</span>
    </div>`).join('');

  const maxPattern = patterns.length ? patterns[0].count : 1;
  const rankRows = patterns.map((p, i) => `
    <div class="rank__row">
      <div class="rank__name"><span class="rank__idx">${i + 1}</span>${esc(p.name)}</div>
      <div class="rank__count">${p.count}회</div>
      <div class="rank__bar"><i class="${i === 0 ? '' : i === 1 ? 'warm' : 'mint'}" style="width:${Math.round((p.count / maxPattern) * 100)}%"></i></div>
    </div>`).join('');

  const shareRows = share.map((c) => `
    <div class="share__row">
      <span class="share__name">${esc(c.name)}</span>
      <span class="share__bar"><i style="width:${c.pct}%"></i></span>
      <span class="share__pct">${c.pct}%</span>
    </div>`).join('');

  const catRows = catMoodRows(recs);
  const catCounted = catRows.filter((x) => x.count);
  const catLow = catCounted.slice().sort((a, b) => a.avg - b.avg)[0] || null;
  const catHtml = catRows.map((x) => `
    <div class="catmood__row${x.count ? '' : ' is-empty'}${catLow && x.name === catLow.name ? ' is-low' : ''}">
      <span class="catmood__name">${esc(x.name)}</span>
      <span class="catmood__bar"><i class="m${x.count ? Math.max(1, Math.round(x.avg)) : 3}" style="width:${x.count ? Math.max(6, Math.round((x.avg / 5) * 100)) : 0}%"></i></span>
      <span class="catmood__num">${x.count ? x.avg.toFixed(1) : '—'}</span>
      <span class="catmood__cnt">${x.count}건</span>
    </div>`).join('');

  const weekRows = weekdayRows(recs);
  const weekCounted = weekRows.filter((x) => x.count);
  const weekLow = weekCounted.slice().sort((a, b) => a.avg - b.avg)[0] || null;
  const weekHtml = weekRows.map((x) => `
    <div class="week__col${x.count ? '' : ' is-empty'}">
      <span class="week__val">${x.count ? x.avg.toFixed(1) : ''}</span>
      <span class="week__track"><i class="m${x.count ? Math.max(1, Math.round(x.avg)) : 3}" style="height:${x.count ? Math.max(8, Math.round((x.avg / 5) * 100)) : 0}%"></i></span>
      <span class="week__day">${x.day}</span>
      <span class="week__cnt">${x.count || ''}</span>
    </div>`).join('');

  const tips = recoveryTips(recs, 5);
  const tipHtml = tips.map((r) => `
    <button class="tip" type="button" data-action="open" data-id="${esc(r.id)}">
      <div class="tip__top">
        <span class="badge m${r.stressScore}"><i class="badge__dot"></i>${esc(r.stressLabel || moodName(r.stressScore))}</span>
        <span class="tip__date">${dateLabel(r.date)}</span>
      </div>
      <div class="tip__title">${esc(r.title)}</div>
      <div class="tip__body">${esc(excerpt(r.parentResponse, 92))}</div>
    </button>`).join('');

  const scripts = recentScripts(recs, 6);
  const scriptHtml = scripts.map((r) => `
    <button class="scripcard" type="button" data-action="copy-script" data-id="${esc(r.id)}">
      <div class="scripcard__top">
        ${whoBadge(r.source)}${childTag(r)}
        <span class="entry__date" style="margin-left:auto">${esc(dateShort(r.date))}</span>
      </div>
      <div class="scripcard__line">“${esc(r.scriptQuote)}”</div>
      <div class="scripcard__why">${esc(r.title)} · 눌러서 복사</div>
    </button>`).join('');

  const statsHtml = `
  <div class="section-title"><h2>마음 온도 추이</h2><span>${'최근 ' + Math.min(recs.length, 14) + '건 · 평균 ' + avg.toFixed(1)}</span></div>
  <section class="card">${moodChart(recs)}</section>

  <div class="section-title"><h2>영역별 마음 온도</h2><span>${catLow ? '가장 버거운 곳 · ' + esc(catLow.name) : '기록 없음'}</span></div>
  <section class="card">
    <div class="catmood">${catHtml}</div>
    <p class="field__hint" style="margin-top:12px">막대는 1~5 평균 마음 온도, 오른쪽은 기록 건수입니다.</p>
  </section>

  <div class="section-title"><h2>요일별 마음 흐름</h2><span>${weekLow ? weekLow.day + '요일이 가장 버거움' : '기록 없음'}</span></div>
  <section class="card">
    <div class="week">${weekHtml}</div>
    <p class="field__hint" style="margin-top:10px">기둥 높이는 그 요일의 평균 마음 온도, 아래 숫자는 기록 건수입니다.</p>
  </section>

  <div class="section-title"><h2>실제로 통했던 대응</h2><span>${tips.length ? '최근 ' + tips.length + '개' : '아직 없음'}</span></div>
  <section class="card">
    ${tips.length ? `<div class="tips">${tipHtml}</div>`
      : '<p class="privacy">내가 한 대응을 적은 기록이 쌓이면, 실제로 도움이 된 방법을 여기 모아 보여 드립니다.</p>'}
  </section>

  <div class="section-title"><h2>반복되는 훈육 패턴</h2><span>${patterns.length ? '자주 나온 순서' : '아직 없음'}</span></div>
  <section class="card">
    ${patterns.length ? `<div class="rank">${rankRows}</div>`
      : '<p class="privacy">기록의 ‘반복되는 훈육 패턴’에 태그를 붙이면<br>여기에 순위로 쌓입니다.</p>'}
  </section>

  <div class="section-title"><h2>상담 주제 비중</h2><span>전체 ${recs.length}건</span></div>
  <section class="card">${shareRows ? `<div class="share">${shareRows}</div>` : '<p class="privacy">아직 분류가 없어요.</p>'}</section>`;

  if (who === 'all') {
    return `
  ${seg}
  ${childRowHtml()}
  ${meetingCard(totalSummary)}

  <div class="section-title"><h2>아이별 기록</h2><span>이름은 설정에서 바꿀 수 있어요</span></div>
  <section class="card">
    <div class="wholist">${childRows}</div>
    <p class="field__hint" style="margin-top:12px">막대는 기록 건수, 오른쪽 숫자는 평균 마음 온도입니다.</p>
  </section>

  <div class="section-title"><h2>전문가별 기록</h2><span>전체 ${recs.length}건</span></div>
  <section class="card">
    <div class="wholist">${whoRows}</div>
    <p class="field__hint" style="margin-top:12px">기록이 없는 전문가는 숨겼습니다.</p>
  </section>

  <div class="section-title"><h2>AI 육아 리포트</h2><span>${totalSummary ? esc(totalSummary.periodLabel || '최근 요약') : '종합 자동 요약'}</span></div>
  ${reportCard(recs, totalSummary, true)}

  <div class="section-title"><h2>실전 멘트 처방</h2><span>${scripts.length ? '최근 ' + scripts.length + '개 · 눌러서 복사' : '아직 없음'}</span></div>
  <section class="card">
    ${scripts.length ? `<div class="scripts">${scriptHtml}</div>`
      : '<p class="privacy">기록에 ‘실전 멘트’를 한 줄 적으면, 그 문장이 여기에 모여 오늘 바로 꺼내 쓸 수 있습니다.</p>'}
  </section>

  ${statsHtml}`;
  }

  return `
  ${seg}
  ${childRowHtml()}
  ${counselorCard(info, recs)}

  <div class="section-title"><h2>AI 육아 리포트</h2><span>${filterSummary ? esc(filterSummary.periodLabel || '최근 요약') : esc(info.short) + ' 자동 요약'}</span></div>
  ${reportCard(recs, filterSummary, true)}

  <div class="section-title"><h2>실전 멘트 처방</h2><span>${scripts.length ? '최근 ' + scripts.length + '개 · 눌러서 복사' : '아직 없음'}</span></div>
  <section class="card">
    ${scripts.length ? `<div class="scripts">${scriptHtml}</div>`
      : '<p class="privacy">이 전문가의 기록에 ‘실전 멘트’가 쌓이면 여기에 모입니다.</p>'}
  </section>

  ${statsHtml}`;
}

function moodChart(recs) {
  const pts = recs.slice(-14);
  const W = 320, H = 176, L = 26, R = 12, T = 16, B = 30;
  const innerW = W - L - R, innerH = H - T - B;
  const ys = (s) => T + ((5 - s) / 4) * innerH;
  const n = pts.length;
  const xs = n === 1 ? [L + innerW / 2] : pts.map((_, i) => L + (innerW * i) / (n - 1));

  let grid = '';
  for (let s = 1; s <= 5; s++) {
    const y = ys(s);
    grid += `<line class="chart__grid" x1="${L}" y1="${y.toFixed(1)}" x2="${W - R}" y2="${y.toFixed(1)}"/>`;
    grid += `<text class="chart__ylegend" x="${L - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end">${s}</text>`;
  }

  const line = pts.map((r, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${ys(r.stressScore).toFixed(1)}`).join(' ');
  const area = n > 1
    ? `${line} L${xs[n - 1].toFixed(1)},${ys(1).toFixed(1)} L${xs[0].toFixed(1)},${ys(1).toFixed(1)} Z`
    : '';
  const dots = pts.map((r, i) => (
    `<circle class="chart__dot" cx="${xs[i].toFixed(1)}" cy="${ys(r.stressScore).toFixed(1)}" r="${n > 10 ? 3.2 : 4}" fill="${MOOD_COLOR[r.stressScore - 1]}"><title>${esc(dateLabel(r.date))} · ${esc(r.stressLabel || moodName(r.stressScore))} (${r.stressScore}/5)</title></circle>`
  )).join('');

  const idx = n === 1 ? [0] : Array.from(new Set([0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i && (n > 3 || v === 0 || v === n - 1))));
  const labels = idx.map((i) => (
    `<text class="chart__label" x="${xs[i].toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${dateShort(pts[i].date)}</text>`
  )).join('');

  return `
  <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="마음 온도 추이 그래프">
    <defs>
      <linearGradient id="moodGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3182f6" stop-opacity=".18"/>
        <stop offset="100%" stop-color="#3182f6" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${grid}
    ${area ? `<path class="chart__area" d="${area}"/>` : ''}
    ${n > 1 ? `<path class="chart__line" d="${line}"/>` : ''}
    ${dots}
    ${labels}
  </svg>`;
}

function reportCard(recs, summary, hero) {
  let overall = '';
  let patterns = [];
  let action = '';
  let period = '';

  const usable = summary && (summary.overallSummary || summary.encouragement || (summary.topPatterns && summary.topPatterns.length))
    ? summary : null;

  if (usable) {
    period = usable.periodLabel || '';
    overall = usable.overallSummary;
    patterns = usable.topPatterns || [];
    action = usable.encouragement;
  } else {
    const avg = avgMood(recs);
    const tops = topPatterns(recs, 3);
    const share = categoryShare(recs);
    const p1 = tops.length ? tops[0].name : '';
    patterns = tops.map((t) => t.name);
    const lines = [];
    lines.push(`최근 ${recs.length}건의 기록을 보면 평균 마음 온도는 ${avg.toFixed(1)}/5입니다. 가장 많이 다룬 주제는 '${share.length ? share[0].name : '미분류'}'입니다.`);
    if (p1) {
      lines.push(`가장 자주 반복된 훈육 패턴은 '${p1}'입니다. 같은 장면에서 같은 반응으로 흘러가는 경로가 있다는 뜻이니, 그 지점을 먼저 살펴보세요.`);
    } else {
      lines.push('아직 패턴 태그가 적습니다. 기록마다 ‘반복되는 훈육 패턴’을 하나씩 붙이면 흐름이 또렷해집니다.');
    }
    if (avg <= 2) lines.push('내 마음 온도가 낮은 구간이 이어지고 있습니다. 지금 필요한 건 아이를 더 잘 다루는 기술보다, 나를 먼저 낮추는 짧은 휴식입니다.');
    else if (avg >= 4) lines.push('마음 온도가 안정적입니다. 지금의 대응 방식을 그대로 유지해도 좋습니다.');
    overall = lines.join('\n\n');
    action = p1 && ACTION_FOR[p1] ? ACTION_FOR[p1] : DEFAULT_ACTION;
  }

  const tagHtml = patterns.length
    ? `<div class="report__tags">${patterns.map((p) => `<span class="tag tag--warn">${esc(p)}</span>`).join('')}</div>`
    : '';

  const paragraphs = String(overall || '').split(/\n{2,}/).filter(Boolean)
    .map((p) => `<p class="report__body">${esc(p)}</p>`).join('');

  return `
  <section class="card${hero ? ' report--hero' : ''}">
    <div class="report__head">
      <span class="report__kind">${usable ? '전문가 분석' : '자동 요약'}</span>
      ${period ? `<span class="report__period">${esc(period)}</span>` : '<span class="report__period">기록에서 계산</span>'}
    </div>
    ${paragraphs || '<p class="report__body">요약이 아직 없습니다.</p>'}
    ${tagHtml}
    ${action ? `<div class="report__action"><b>이번 주 실행할 것</b><p>${esc(action)}</p></div>` : ''}
  </section>`;
}

/* ── 설정 ────────────────────────────────── */

function viewSettings() {
  const connected = !!state.sheetUrl;
  const urlVal = state.sheetUrl ? esc(state.sheetUrl) : '';
  const profs = state.children.map((p) => `
    <div class="prof">
      <div class="prof__head">
        <span class="prof__key">${esc(p.label)}</span>
        <span class="field__hint" style="margin:0">이름을 넣으면 앱 전체가 그 이름으로 보입니다</span>
      </div>
      <div class="prof__grid">
        <label class="field">
          <span class="field__label">이름 · 별칭</span>
          <input class="input" id="p-name-${esc(p.id)}" value="${esc(p.name)}" placeholder="${esc(p.label)}" maxlength="20" autocomplete="off">
        </label>
        <label class="field">
          <span class="field__label">나이</span>
          <input class="input" id="p-age-${esc(p.id)}" value="${esc(p.age)}" placeholder="예: 7세" maxlength="20" autocomplete="off">
        </label>
      </div>
      <label class="field">
        <span class="field__label">메모 (기질·요즘 이슈)</span>
        <input class="input" id="p-note-${esc(p.id)}" value="${esc(p.note)}" placeholder="예: 낯가림 심함, 형과 비교에 예민" maxlength="80" autocomplete="off">
      </label>
    </div>`).join('');

  return `
  <div class="block">
    <div class="block__head">
      <div class="block__title">
        <svg viewBox="0 0 24 24" fill="none"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9Z" stroke="currentColor" stroke-width="1.7"/><path d="M4 9h16M8 13h4M8 16h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        비공개 시트 연결
      </div>
      <span class="state${connected ? ' is-on' : ''}"><i class="state__dot"></i>${connected ? '연결됨' : '연결 안 됨'}</span>
    </div>
    <p class="block__desc">내 구글 계정의 비공개 시트와 주고받습니다. 주소를 넣으면 다음부터 자동으로 불러옵니다.</p>
    <div class="block__body">
      <label class="field">
        <span class="field__label">웹 앱 주소 (/exec)</span>
        <input class="input input--mono" id="sheetUrlInput" type="url" inputmode="url" autocomplete="off"
          placeholder="https://script.google.com/macros/s/…/exec" value="${urlVal}">
      </label>
      <button class="btn btn--primary" type="button" data-action="connect">연결하고 불러오기</button>
      <div class="btn-row">
        <button class="btn btn--soft" type="button" data-action="copy-link" ${connected ? '' : 'disabled'}>이 페이지 링크 복사</button>
        <button class="btn btn--ghost" type="button" data-action="disconnect" ${connected ? '' : 'disabled'}>연결 해제</button>
      </div>
      <p class="field__hint">웹 앱 주소는 열쇠와 같습니다. 공개 저장소·SNS·채팅방에 올리지 마세요. 앱 코드에는 주소가 들어 있지 않습니다.</p>
    </div>
  </div>

  <div class="block">
    <div class="block__head">
      <div class="block__title">
        <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8.4" r="3.4" stroke="currentColor" stroke-width="1.8"/><path d="M5.6 19.4c.5-3.1 3.2-5.2 6.4-5.2s5.9 2.1 6.4 5.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        아이 프로필
      </div>
    </div>
    <p class="block__desc">여기 넣은 이름·나이만 앱에 나타납니다. 비워 두면 ‘첫째·둘째’로 보입니다.</p>
    <div class="block__body">
      ${profs}
      <button class="btn btn--primary" type="button" data-action="save-profiles">프로필 저장</button>
      <p class="field__hint">시트를 연결했다면 같은 값이 <b>아이프로필</b> 탭에도 저장됩니다.</p>
    </div>
  </div>

  <div class="block">
    <div class="block__head">
      <div class="block__title">
        <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.8v10.4M8.2 10.6 12 14.4l3.8-3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.6 15.4v2.2c0 1.4 1.1 2.4 2.4 2.4h10c1.3 0 2.4-1 2.4-2.4v-2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        데이터 백업
      </div>
    </div>
    <p class="block__desc">JSON 한 파일로 내려받고, 다시 가져오면 합쳐집니다. 있는 기록을 지우지 않습니다.</p>
    <div class="block__body">
      <div class="btn-row">
        <button class="btn btn--soft" type="button" data-action="export">내보내기</button>
        <button class="btn btn--ghost" type="button" data-action="import-file">가져오기</button>
      </div>
      <button class="btn btn--ghost btn--sm" type="button" data-action="import-paste" style="width:100%">붙여넣기로 복원</button>
    </div>
  </div>

  <div class="block">
    <div class="block__head">
      <div class="block__title">
        <svg viewBox="0 0 24 24" fill="none"><path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        시트 코드 (Apps Script)
      </div>
    </div>
    <p class="block__desc">구글 시트에 붙여 넣을 코드입니다. 설치하면 위 주소로 기록을 주고받을 수 있습니다.</p>
    <div class="block__body">
      <div class="warn">배포 전에 반드시 먼저 ‘제목 없는 프로젝트’를 <b>parenting-log</b>로 바꾼 뒤 배포하세요.</div>
      <ol class="steps">
        <li>구글 드라이브에서 <b>[비공개] 아이마음</b> 시트를 엽니다.</li>
        <li>메뉴 <b>확장 프로그램 → Apps Script</b> 를 누릅니다.</li>
        <li>왼쪽 위 <b>‘제목 없는 프로젝트’</b> 를 눌러 이름을 <b>‘parenting-log’</b> 로 <b>먼저</b> 바꿉니다.</li>
        <li>아래 코드를 통째로 붙여 넣고 저장합니다.</li>
        <li>편집기에서 <b>setup</b> 함수를 한 번 실행합니다. (기록·분석요약·아이프로필 탭과 머리글 확인)</li>
        <li><b>배포 → 새 배포 → 유형 ‘웹 앱’</b> · 다음 사용자로 실행 <b>나</b> · 액세스 권한 <b>모든 사용자</b></li>
        <li>나온 <b>…/exec</b> 주소를 위 칸에 붙여 넣고 <b>연결하고 불러오기</b>.</li>
      </ol>
      <details class="code">
        <summary>코드 보기 · 복사
          <svg viewBox="0 0 24 24" fill="none"><path d="m6 9.5 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </summary>
        <pre class="code" id="codeBox">불러오는 중…</pre>
        <button class="btn btn--soft btn--sm" type="button" data-action="copy-code" style="width:100%;margin-top:8px">코드 전체 복사</button>
      </details>
    </div>
  </div>

  <div class="block">
    <div class="block__title">
      <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.6 5 6.4v5.2c0 4 2.9 7.4 7 8.8 4.1-1.4 7-4.8 7-8.8V6.4L12 3.6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>
      개인정보
    </div>
    <p class="privacy" style="margin-top:10px">
      <b>기록은 이 기기 브라우저에만</b> 저장됩니다. 시트를 연결한 경우에만 내 구글 계정의 비공개 시트로 같은 내용이 백업됩니다.<br>
      이름·나이는 직접 입력한 경우에만 저장되고, 연락처·위치 정보는 저장하지 않습니다. 공개된 앱 코드에는 시트 주소도, 상담 내용도 들어 있지 않습니다.
    </p>
  </div>`;
}

/* ── 상세 ────────────────────────────────── */

function openDetail(id) {
  const r = byId(id);
  if (!r) return;

  const sec = (label, body, cls) => body
    ? `<div class="dsec${cls ? ' ' + cls : ''}"><div class="dsec__label"><i></i>${esc(label)}</div><div class="dsec__body">${esc(body)}</div></div>`
    : '';

  const mood = `
    <div class="dsec">
      <div class="dsec__label"><i></i>그날 내 마음 온도</div>
      <div class="dsec__body" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:inherit">
        <span class="badge m${r.stressScore}"><i class="badge__dot"></i>${esc(r.stressLabel || moodName(r.stressScore))}</span>
        <span style="font-size:13px;color:#6b7684">${r.stressScore}/5 · ${esc(moodName(r.stressScore))}</span>
      </div>
      <div class="moodmeter m${r.stressScore}">${[1, 2, 3, 4, 5].map((s) => `<i class="${s <= r.stressScore ? 'on' : ''}" style="color:${MOOD_COLOR[r.stressScore - 1]}"></i>`).join('')}</div>
    </div>`;

  const patternSec = (r.patterns && r.patterns.length)
    ? `<div class="dsec"><div class="dsec__label"><i></i>반복되는 훈육 패턴</div><div class="dsec__tags">${r.patterns.map((p) => `<span class="tag tag--warn">${esc(p)}</span>`).join('')}</div></div>`
    : '';

  const scriptSec = r.scriptQuote
    ? `<div class="dsec dsec--script"><div class="dsec__label"><i></i>실전 멘트 · 오늘 쓸 말</div><div class="dsec__body">${esc(r.scriptQuote)}</div>
        <button class="btn btn--soft btn--sm" type="button" data-action="copy-script" data-id="${esc(r.id)}" style="margin-top:10px">이 문장 복사</button></div>`
    : '';

  const ai = r.aiInsight
    ? `<div class="dsec dsec--ai"><div class="dsec__label"><i></i>전문가 분석 · 원인과 처방</div><div class="dsec__body">${esc(r.aiInsight)}</div></div>`
    : `<div class="dsec dsec--muted"><div class="dsec__label"><i></i>전문가 분석</div><div class="dsec__body">아직 분석이 없어요. 전문가에게 이 기록을 이야기하면 원인과 말투 처방이 채워집니다.</div></div>`;

  const html = `
  <div class="overlay">
    <div class="sheet">
      <div class="sheet__grip"><i></i></div>
      <div class="sheet__head">
        <h2>기록</h2>
        <button class="close-btn" type="button" data-action="close-sheet" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none"><path d="m7 7 10 10M17 7 7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      </div>
      <div class="sheet__body">
        <div class="detail__meta">
          <span class="entry__date">${dateLabel(r.date)}</span>
          <span class="entry__cat">${esc(r.category)}</span>
          ${childTag(r)}
          ${whoBadge(r.source)}
        </div>
        <h1 class="detail__title">${esc(r.title)}</h1>
        <div class="detail__sections">
          ${sec('그때 상황', r.situation)}
          ${sec('아이 반응', r.childReaction)}
          ${mood}
          ${sec('내가 한 대응', r.parentResponse)}
          ${scriptSec}
          ${patternSec}
          ${ai}
          ${(!r.situation && !r.childReaction && !r.parentResponse && !r.scriptQuote) ? sec('한 줄 요약', r.summary) : ''}
        </div>
      </div>
      <div class="sheet__foot">
        <div class="btn-row">
          <button class="btn btn--soft" type="button" data-action="edit" data-id="${esc(r.id)}">수정</button>
          <button class="btn btn--danger" type="button" data-action="delete" data-id="${esc(r.id)}">삭제</button>
        </div>
      </div>
    </div>
  </div>`;
  openSheet(html);
}

/* ── 기록 폼 ─────────────────────────────── */

function openForm(id, opts) {
  const editing = id ? byId(id) : null;
  const prefill = (opts && opts.prefill) || null;
  state.editingId = editing ? editing.id : null;
  state.formSource = editing ? editing.source : ((prefill && prefill.source) || 'app');

  const baseChild = state.child !== 'all' ? profileById(state.child) : state.children[0];
  const defaultChildId = editing
    ? ((profileForRecord(editing) || baseChild || {}).id || '')
    : ((baseChild || {}).id || '');
  state.formChildId = defaultChildId;

  const base = {
    date: store.today(), category: '훈육·규칙', stressScore: 3, stressLabel: '',
    title: '', situation: '', childReaction: '', parentResponse: '', scriptQuote: '', patterns: [],
  };
  const r = editing || Object.assign(base, prefill || {});
  r.patterns = (r.patterns || []).slice();
  const allPatterns = Array.from(new Set(
    store.DEFAULT_PATTERNS.concat(...activeRecords().map((x) => x.patterns || []), r.patterns)
  ));
  const chosen = new Set(r.patterns);

  const childChoices = state.children.map((p) => {
    const n = activeRecords().filter((x) => store.recordChildIs(x, p)).length;
    return `<button class="chip${p.id === state.formChildId ? ' is-on' : ''}" type="button" data-action="form-child" data-child="${esc(p.id)}">${esc(store.childDisplay(p))}<span style="opacity:.55;font-weight:600"> · ${n}</span></button>`;
  }).join('');

  const html = `
  <div class="overlay">
    <div class="sheet">
      <div class="sheet__grip"><i></i></div>
      <div class="sheet__head">
        <h2>${editing ? '기록 수정' : '직접 기록'}${whoBadge(r.source)}</h2>
        <button class="close-btn" type="button" data-action="close-sheet" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none"><path d="m7 7 10 10M17 7 7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      </div>
      <div class="sheet__body">
        <label class="field">
          <span class="field__label">날짜</span>
          <input class="input" type="date" id="f-date" value="${esc(r.date)}">
        </label>

        <div class="field">
          <span class="field__label">아이</span>
          <div class="form-child">${childChoices}</div>
        </div>

        <div class="field">
          <span class="field__label">주제</span>
          <div class="form-cat">
            ${store.CATEGORIES.map((c) => `<button class="chip${c === r.category ? ' is-on' : ''}" type="button" data-action="form-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
        </div>

        <div class="field">
          <span class="field__label">그날 내 마음 온도</span>
          <div class="moodpick">
            ${store.MOODS.map((m) => `<button type="button" data-action="form-mood" data-score="${m.score}" class="${m.score === r.stressScore ? 'is-on' : ''}"><b>${m.score}</b><span>${m.label}</span></button>`).join('')}
          </div>
        </div>

        <label class="field">
          <span class="field__label">내 감정 키워드</span>
          <input class="input" id="f-stresslabel" value="${esc(r.stressLabel)}" placeholder="예: 짜증, 지침, 속상함" maxlength="24">
          <div class="patternpick" style="margin-top:8px">
            ${EMOTION_SUGGEST.map((e) => `<button class="chip" type="button" data-action="form-emotion" data-emotion="${esc(e)}">${esc(e)}</button>`).join('')}
          </div>
        </label>

        <label class="field">
          <span class="field__label">한 줄 제목</span>
          <input class="input" id="f-title" value="${esc(r.title)}" placeholder="예: 아침에 옷 입히기로 또 싸웠다" maxlength="80">
        </label>

        <label class="field">
          <span class="field__label">그때 상황</span>
          <textarea class="textarea" id="f-situation" placeholder="무슨 일이 있었나요? 장면만 사실대로 적어 보세요.">${esc(r.situation)}</textarea>
        </label>

        <label class="field">
          <span class="field__label">아이 반응</span>
          <textarea class="textarea" id="f-childreaction" placeholder="아이가 실제로 한 말·행동 그대로.">${esc(r.childReaction)}</textarea>
        </label>

        <label class="field">
          <span class="field__label">내가 한 대응</span>
          <textarea class="textarea" id="f-parentresponse" placeholder="어떻게 말했고, 실제로 어떻게 됐나요?">${esc(r.parentResponse)}</textarea>
        </label>

        <label class="field">
          <span class="field__label">실전 멘트 · 오늘 쓸 말</span>
          <textarea class="textarea" id="f-scriptquote" style="min-height:64px" placeholder="아이에게 실제로 할 말 한두 문장. 예: “옷은 네가 고르는 거야. 엄마는 5분만 기다려 줄게.”" maxlength="400">${esc(r.scriptQuote)}</textarea>
          <span class="field__hint">여기에 적은 문장이 홈과 분석 탭의 ‘실전 멘트’ 카드로 모입니다.</span>
        </label>

        <div class="field">
          <span class="field__label">반복되는 훈육 패턴</span>
          <div class="patternpick" id="patternPick">
            ${allPatterns.map((p) => `<button class="chip${chosen.has(p) ? ' is-on' : ''}" type="button" data-action="form-pattern" data-pat="${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
          <input class="input" id="f-pattern-custom" placeholder="직접 입력 후 Enter (예: 아침 거부)" maxlength="20" style="margin-top:8px">
        </div>

        <label class="field">
          <span class="field__label">전문가 분석 · 원인과 처방</span>
          <textarea class="textarea" id="f-aiinsight" placeholder="비워 두면 전문가가 나중에 채웁니다.">${esc(r.aiInsight)}</textarea>
        </label>
      </div>
      <div class="sheet__foot">
        <button class="btn btn--primary" type="button" data-action="save-record">${editing ? '수정 저장' : '기록 저장'}</button>
      </div>
    </div>
  </div>`;
  openSheet(html);
  state.formPatterns = Array.from(chosen);
  setTimeout(() => { const t = $('#f-title'); if (t && !editing) t.focus({ preventScroll: true }); }, 280);
}

function formPatterns() {
  return state.formPatterns || [];
}

/* ── 시트 ────────────────────────────────── */

async function syncNow(opts) {
  const silent = opts && opts.silent;
  if (!state.sheetUrl || state.pulling) return;
  state.pulling = true;
  state.sync.loading = true;
  state.sync.error = '';
  updateSyncbar();
  try {
    const res = await sheet.pullSheet(state.sheetUrl);
    const merged = store.mergeRecords(state.records, res.records);
    const sums = store.mergeSummaries(state.summaries, res.summaries);
    let profs = state.children;
    if (res.children && res.children.length) profs = store.mergeChildren(state.children, res.children);

    const sheetMap = new Map(res.records.map((r) => [r.id, r]));
    const toPush = merged.filter((r) => {
      const s = sheetMap.get(r.id);
      return !s || store.tsVal(r.updatedAt) > store.tsVal(s.updatedAt);
    });
    const sheetChildMap = new Map((res.children || []).map((p) => [p.id, p]));
    const pushProfs = (res.children && res.children.length)
      ? profs.filter((p) => {
        const s = sheetChildMap.get(p.id);
        return !s || store.tsVal(p.updatedAt) > store.tsVal(s.updatedAt);
      })
      : [];

    state.records = merged;
    store.saveAll(merged);
    state.summaries = sums;
    store.saveSummaries(sums);
    state.children = profs;
    store.saveChildren(profs);

    if (toPush.length) {
      try { await sheet.pushRows(state.sheetUrl, toPush, 'merge'); }
      catch (e) { /* 올리기는 다음 기회에 */ }
    }
    if (pushProfs.length) {
      try { await sheet.pushChildren(state.sheetUrl, pushProfs); } catch (e) {}
    }

    sheet.markSynced();
    state.sync.at = sheet.getLastSync();
    state.lastPullAt = Date.now();
    if (!silent) toast('시트에서 ' + res.records.length + '건을 확인했어요');
    render();
  } catch (e) {
    state.sync.error = e.message || '불러오지 못했어요';
    if (!silent) toast(state.sync.error);
    updateSyncbar();
  } finally {
    state.pulling = false;
    state.sync.loading = false;
    updateSyncbar();
  }
}

async function connectSheet() {
  const input = $('#sheetUrlInput');
  const raw = input ? input.value.trim() : '';
  const url = sheet.normalizeSheetUrl(raw);
  if (!url) { toast('https://…/exec 주소를 확인해 주세요'); return; }
  sheet.setSheetUrl(url);
  state.sheetUrl = url;
  state.sync.error = '';
  state.sync.loading = true;
  updateSyncbar();
  await syncNow({ silent: true });
  if (state.sync.error) toast('저장했지만 불러오지 못했어요 · ' + state.sync.error, 3200);
  else toast('연결했어요 · 기록을 불러왔습니다');
  render();
}

function saveProfiles() {
  const before = state.children.slice();
  const next = state.children.map((p) => {
    const nameEl = $('#p-name-' + p.id);
    const ageEl = $('#p-age-' + p.id);
    const noteEl = $('#p-note-' + p.id);
    return Object.assign({}, p, {
      name: nameEl ? nameEl.value.trim().slice(0, 20) : p.name,
      age: ageEl ? ageEl.value.trim().slice(0, 20) : p.age,
      note: noteEl ? noteEl.value.trim().slice(0, 80) : p.note,
      updatedAt: store.nowIso(),
    });
  });
  /* 아이 이름을 바꾸면: 옛 표시 이름을 별칭으로 남기고, 그 아이 기록의 child 값도 새 이름으로 옮깁니다.
     (예전에는 이름을 바꾼 뒤 옛 기록이 아이 필터에서 빠졌습니다) */
  const touched = [];
  next.forEach((p, i) => {
    const old = before[i];
    if (!old) return;
    const oldName = store.childDisplay(old);
    const newName = store.childDisplay(p);
    if (!newName || !oldName || newName === oldName) return;
    const aliases = (p.aliases || []).concat([oldName]).filter(Boolean);
    p.aliases = aliases.filter((v, k) => aliases.indexOf(v) === k).slice(-8);
    const probe = Object.assign({}, old, { aliases: p.aliases });
    state.records.forEach((r) => {
      if (String(r.child || '').trim() === newName) return;
      if (!store.recordChildIs(r, probe)) return;
      r.child = newName;
      r.updatedAt = store.nowIso();
      touched.push(r);
    });
  });
  if (touched.length) store.saveAll(state.records);
  state.children = next;
  store.saveChildren(next);
  if (state.sheetUrl) {
    sheet.pushChildren(state.sheetUrl, next)
      .then(() => { sheet.markSynced(); state.sync.at = sheet.getLastSync(); updateSyncbar(); })
      .catch(() => { state.sync.error = '아이 프로필을 시트에 올리지 못했어요'; updateSyncbar(); });
    if (touched.length) {
      sheet.pushRows(state.sheetUrl, touched, 'merge')
        .catch(() => { state.sync.error = '바뀐 아이 이름을 시트에 올리지 못했어요'; updateSyncbar(); });
    }
  }
  const named = next.filter((p) => p.name).map((p) => p.name).join(', ');
  toast(named ? '아이 프로필을 저장했어요 · ' + named : '아이 프로필을 저장했어요');
  render();
}

/* ── 오버레이 ─────────────────────────────── */

function openSheet(html) {
  OVERLAY.innerHTML = html;
  const ov = OVERLAY.querySelector('.overlay');
  if (ov) {
    ov.addEventListener('click', (e) => {
      if (!e.target.closest('.sheet')) closeSheet();
    });
  }
  document.body.style.overflow = 'hidden';
}

function closeSheet() {
  OVERLAY.innerHTML = '';
  document.body.style.overflow = '';
  state.editingId = null;
  state.formPatterns = [];
}

function confirmDialog(title, text, okLabel, onOk) {
  const wrap = document.createElement('div');
  wrap.className = 'overlay';
  wrap.id = 'confirmOverlay';
  wrap.style.zIndex = '80';
  wrap.style.alignItems = 'center';
  wrap.innerHTML = `
    <div class="sheet" style="max-width:420px;border-radius:20px;background:#fff">
      <div style="padding:22px 20px 8px">
        <h2 style="font-size:17px;font-weight:800">${esc(title)}</h2>
        <p style="margin-top:8px;font-size:13.5px;color:#6b7684;line-height:1.6">${esc(text)}</p>
      </div>
      <div style="padding:12px 20px 20px">
        <div class="btn-row">
          <button class="btn btn--ghost" type="button">취소</button>
          <button class="btn btn--danger" type="button">${esc(okLabel)}</button>
        </div>
      </div>
    </div>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
  const [cancelBtn, okBtn] = wrap.querySelectorAll('button');
  cancelBtn.addEventListener('click', () => wrap.remove());
  okBtn.addEventListener('click', () => { wrap.remove(); onOk(); });
  OVERLAY.appendChild(wrap);
}

/* ── 동작 ────────────────────────────────── */

function saveRecord() {
  const val = (sel) => { const el = $(sel); return el ? el.value : ''; };
  const date = val('#f-date') || store.today();
  const title = val('#f-title').trim();
  const situation = val('#f-situation').trim();
  const childReaction = val('#f-childreaction').trim();
  const parentResponse = val('#f-parentresponse').trim();
  const scriptQuote = val('#f-scriptquote').trim();
  const stressLabel = val('#f-stresslabel').trim();
  const aiText = val('#f-aiinsight').trim();
  const catEl = $('.form-cat .chip.is-on');
  const moodEl = $('.moodpick button.is-on');
  const childBtn = $('.form-child .chip.is-on');
  const childId = childBtn ? childBtn.dataset.child : state.formChildId;
  const prof = profileById(childId) || state.children[0];

  if (!title && !situation && !childReaction && !parentResponse && !scriptQuote) {
    toast('제목이나 상황을 한 줄이라도 적어 주세요');
    return;
  }

  const existing = state.editingId ? byId(state.editingId) : null;
  const rec = {
    id: existing ? existing.id : store.uid(),
    createdAt: existing ? existing.createdAt : store.nowIso(),
    updatedAt: store.nowIso(),
    date,
    child: prof ? store.childDisplay(prof) : '',
    category: catEl ? catEl.dataset.cat : '기타',
    stressScore: moodEl ? Number(moodEl.dataset.score) : 3,
    stressLabel,
    title: title || (situation ? situation.slice(0, 40) : scriptQuote.slice(0, 40)),
    situation, childReaction, parentResponse, scriptQuote,
    summary: situation.slice(0, 120) || childReaction.slice(0, 120) || scriptQuote.slice(0, 120),
    aiInsight: aiText || (existing ? existing.aiInsight : ''),
    patterns: formPatterns(),
    source: existing ? existing.source : (state.formSource || 'app'),
    deleted: false,
  };

  state.records = store.upsert(state.records, rec);
  const saved = byId(rec.id);
  state.lastSavedId = rec.id;
  closeSheet();
  toast(existing ? '수정했어요' : '기록했어요');
  render();

  if (state.sheetUrl && saved) {
    sheet.pushRows(state.sheetUrl, [saved], 'upsert')
      .then(() => { sheet.markSynced(); state.sync.at = sheet.getLastSync(); updateSyncbar(); })
      .catch(() => { state.sync.error = '시트에 올리지 못했어요'; updateSyncbar(); });
  }
}

function deleteRecord(id) {
  state.records = store.softRemove(state.records, id);
  closeSheet();
  toast('삭제했어요');
  render();
  if (state.sheetUrl) {
    sheet.pushDelete(state.sheetUrl, id).catch(() => {});
  }
}

function exportJson() {
  const payload = store.exportPayload(state.records, state.summaries, state.children);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `아이마음-백업-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  toast('백업 파일을 내려받았어요');
}

function applyImport(raw) {
  let parsed;
  try { parsed = store.parseBackup(raw); }
  catch (e) { toast(e.message || '가져오지 못했어요'); return false; }
  state.records = store.mergeRecords(state.records, parsed.records);
  state.summaries = store.mergeSummaries(state.summaries, parsed.summaries);
  state.children = store.mergeChildren(state.children, parsed.children);
  store.saveAll(state.records);
  store.saveSummaries(state.summaries);
  store.saveChildren(state.children);
  render();
  toast(parsed.records.length + '건을 합쳤어요');
  if (state.sheetUrl) {
    sheet.pushRows(state.sheetUrl, state.records, 'merge')
      .then(() => { sheet.markSynced(); state.sync.at = sheet.getLastSync(); updateSyncbar(); })
      .catch(() => {});
  }
  return true;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e2) { return false; }
  }
}

/* ── 이벤트 ──────────────────────────────── */

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'tab') {
    state.tab = el.dataset.tab || 'home';
    closeSheet();
    window.scrollTo({ top: 0 });
    render();
    return;
  }
  if (action === 'add') { openForm(null); return; }
  if (action === 'open') { openDetail(el.dataset.id); return; }
  if (action === 'close-sheet') { closeSheet(); return; }
  if (action === 'edit') { const id = el.dataset.id; closeSheet(); openForm(id); return; }

  if (action === 'delete') {
    const id = el.dataset.id;
    confirmDialog('이 기록을 지울까요?', '앱과 시트에서 모두 ‘지움’으로 표시됩니다. 되살릴 수 없습니다.', '지우기', () => deleteRecord(id));
    return;
  }

  if (action === 'cat-filter') {
    state.category = el.dataset.cat;
    render();
    return;
  }
  if (action === 'child-filter') {
    state.child = el.dataset.child || 'all';
    render();
    return;
  }
  if (action === 'counselor') {
    state.counselor = el.dataset.who || 'all';
    render();
    return;
  }
  if (action === 'clear-query') {
    state.query = '';
    render();
    const q = $('#qInput');
    if (q) q.focus();
    return;
  }

  if (action === 'copy-script') {
    const r = byId(el.dataset.id);
    if (!r || !r.scriptQuote) { toast('복사할 멘트가 없어요'); return; }
    copyText(r.scriptQuote).then((ok) => toast(ok ? '멘트를 복사했어요' : '복사하지 못했어요'));
    return;
  }

  if (action === 'form-cat') {
    $$('.form-cat .chip').forEach((b) => b.classList.toggle('is-on', b === el));
    return;
  }
  if (action === 'form-child') {
    $$('.form-child .chip').forEach((b) => b.classList.toggle('is-on', b === el));
    state.formChildId = el.dataset.child || '';
    return;
  }
  if (action === 'form-mood') {
    $$('.moodpick button').forEach((b) => b.classList.toggle('is-on', b === el));
    return;
  }
  if (action === 'form-emotion') {
    const input = $('#f-stresslabel');
    if (input) { input.value = el.dataset.emotion; }
    return;
  }
  if (action === 'form-pattern') {
    const p = el.dataset.pat;
    const list = formPatterns().slice();
    const i = list.indexOf(p);
    if (i >= 0) list.splice(i, 1); else list.push(p);
    state.formPatterns = list;
    el.classList.toggle('is-on', i < 0);
    return;
  }
  if (action === 'save-record') { saveRecord(); return; }

  if (action === 'connect') { connectSheet(); return; }
  if (action === 'disconnect') {
    confirmDialog('시트 연결을 해제할까요?', '이 기기에 저장된 기록은 그대로 남습니다. 시트의 기록도 지워지지 않습니다.', '해제', () => {
      sheet.clearSheetUrl();
      state.sheetUrl = null;
      state.sync = { loading: false, error: '', at: '' };
      render();
      toast('연결을 해제했어요');
    });
    return;
  }
  if (action === 'copy-link') {
    if (!state.sheetUrl) { toast('먼저 시트를 연결해 주세요'); return; }
    copyText(sheet.buildSheetLink(state.sheetUrl)).then((ok) => {
      toast(ok ? '링크를 복사했어요 · 다른 기기에서 열면 자동 연결됩니다' : '복사하지 못했어요', 3000);
    });
    return;
  }
  if (action === 'save-profiles') { saveProfiles(); return; }
  if (action === 'export') { exportJson(); return; }
  if (action === 'import-file') { FILE_INPUT.click(); return; }
  if (action === 'import-paste') {
    openSheet(`
      <div class="overlay">
        <div class="sheet">
          <div class="sheet__grip"><i></i></div>
          <div class="sheet__head">
            <h2>붙여넣기로 복원</h2>
            <button class="close-btn" type="button" data-action="close-sheet" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none"><path d="m7 7 10 10M17 7 7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
          </div>
          <div class="sheet__body">
            <p class="block__desc">백업 JSON 전체를 붙여 넣으세요. 있는 기록에 더해집니다.</p>
            <textarea class="textarea" id="pasteBox" style="min-height:180px;margin-top:10px" placeholder='{"app":"parenting-log","records":[ … ]}'></textarea>
          </div>
          <div class="sheet__foot">
            <button class="btn btn--primary" type="button" data-action="do-import-paste">복원하기</button>
          </div>
        </div>
      </div>`);
    return;
  }
  if (action === 'do-import-paste') {
    const box = $('#pasteBox');
    const text = box ? box.value.trim() : '';
    if (!text) { toast('붙여 넣은 내용이 없어요'); return; }
    if (applyImport(text)) closeSheet();
    return;
  }
  if (action === 'copy-code') {
    const code = $('#codeBox');
    if (!code || code.dataset.loaded !== '1') { toast('코드를 아직 불러오지 못했어요'); return; }
    copyText(code.textContent).then((ok) => toast(ok ? '코드를 복사했어요' : '복사하지 못했어요'));
    return;
  }
});

/* 검색 입력 */
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'qInput') {
    state.query = e.target.value;
    const wrap = $('#searchWrap');
    if (wrap) wrap.classList.toggle('has-value', !!state.query);
    const box = VIEW.querySelector('.timeline') || VIEW.querySelector('.empty');
    const list = filteredRecords();
    const html = list.length
      ? `<div class="timeline">${list.slice(0, 100).map(entryCard).join('')}</div>`
      : (scopedRecords().length
        ? `<div class="card empty"><h3>찾는 기록이 없어요</h3><p>검색어나 주제를 바꿔 보세요.</p></div>`
        : '');
    if (box) box.outerHTML = html;
    else VIEW.insertAdjacentHTML('beforeend', html);
  }
});

/* 직접 입력 패턴 추가 (Enter) */
document.addEventListener('keydown', (e) => {
  if (e.target && e.target.id === 'f-pattern-custom' && e.key === 'Enter') {
    e.preventDefault();
    const v = e.target.value.trim().slice(0, 20);
    if (!v) return;
    const list = formPatterns().slice();
    if (list.indexOf(v) < 0) list.push(v);
    state.formPatterns = list;
    const box = $('#patternPick');
    if (box && !Array.from(box.children).some((b) => b.dataset.pat === v)) {
      const b = document.createElement('button');
      b.className = 'chip is-on';
      b.type = 'button';
      b.dataset.action = 'form-pattern';
      b.dataset.pat = v;
      b.textContent = v;
      box.appendChild(b);
    } else if (box) {
      Array.from(box.children).forEach((b) => { if (b.dataset.pat === v) b.classList.add('is-on'); });
    }
    e.target.value = '';
  }
});

/* 파일 가져오기 */
FILE_INPUT.addEventListener('change', () => {
  const f = FILE_INPUT.files && FILE_INPUT.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { applyImport(String(reader.result || '')); } catch (e) { toast('파일을 읽지 못했어요'); }
    FILE_INPUT.value = '';
  };
  reader.onerror = () => { toast('파일을 읽지 못했어요'); FILE_INPUT.value = ''; };
  reader.readAsText(f, 'utf-8');
});

/* 설정 탭 코드 보기 */
let codePromise = null;
function ensureCode() {
  if (codePromise) return codePromise;
  codePromise = fetch('./apps-script/Code.gs', { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error('코드를 불러오지 못했어요'))))
    .then((text) => {
      const box = $('#codeBox');
      if (box) { box.textContent = text; box.dataset.loaded = '1'; }
      return text;
    })
    .catch(() => {
      const box = $('#codeBox');
      if (box) box.textContent = '코드를 불러오지 못했어요. 저장소의 apps-script/Code.gs 파일을 열어 복사해 주세요.';
      return '';
    });
  return codePromise;
}

const observer = new MutationObserver(() => {
  if (state.tab === 'settings' && $('#codeBox') && $('#codeBox').dataset.loaded !== '1') ensureCode();
});
observer.observe(VIEW, { childList: true, subtree: true });

/* ── 시작 ────────────────────────────────── */

function init() {
  state.sheetUrl = sheet.captureFromLocation() || sheet.getSheetUrl();
  state.sync.at = sheet.getLastSync();
  state.records = store.load();
  state.summaries = store.loadSummaries();
  state.children = store.loadChildren();
  render();
  if (state.sheetUrl) syncNow({ silent: true });

  // 자동 불러오기: 화면으로 돌아올 때, 그리고 90초마다
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.sheetUrl && Date.now() - state.lastPullAt > 20000) {
      syncNow({ silent: true });
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible' && state.sheetUrl) syncNow({ silent: true });
  }, 90000);

  SYNCBAR.addEventListener('click', () => { if (state.sheetUrl) syncNow({ silent: false }); });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // 다른 탭에 링크(#s=)를 붙여 넣은 경우에도 바로 연결된다.
  window.addEventListener('hashchange', () => {
    const url = sheet.captureFromLocation();
    if (!url) return;
    state.sheetUrl = url;
    state.sync.error = '';
    syncNow({ silent: true });
  });
}

init();
