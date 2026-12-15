import * as E from './engine.js';
import { Store, idbGet, idbSet, allKeys } from './store.js';
import { firebaseConfig } from './firebase-config.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NO = ['①', '②', '③', '④', '⑤'];
const SN = E.SUBJECT_NAMES;
const pct = (x) => (x == null ? '-' : Math.round(x * 100) + '%');
const md = (d) => (d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '');

const app = {
  state: null,
  bank: E.makeBank([]),
  bankInfo: { source: null, files: [] },
  store: new Store(),
  cloud: null,
  user: null,
  today: E.todayKST(),
  ui: { idx: null, sel: null, guessed: false, practice: null, mockId: null, mockIdx: 0, mockView: null },
};
window.__app = app; // 디버깅용

// ---------------- 시작 ----------------
async function boot() {
  app.store.onStatus = renderStatus;
  app.state = await app.store.loadLocal();
  await loadLocalBank();
  if (firebaseConfig) {
    try {
      const { initCloud } = await import('./cloud.js');
      app.cloud = await initCloud(firebaseConfig);
      await new Promise((resolve) => {
        let first = true;
        app.cloud.onAuth(async (u) => {
          app.user = u;
          try {
            if (u) {
              app.store.attach(app.cloud, u.uid);
              await syncNow(false);
              if (app.bankInfo.source !== 'local') await loadCloudBank();
            } else app.store.detach();
          } catch (e) {
            console.error(e);
            toast('동기화 실패: ' + (e.code || e.message));
          }
          if (first) { first = false; resolve(); } else { ensureToday(); render(); }
        });
      });
    } catch (e) {
      console.error(e);
      toast('Firebase 연결 실패 — 이 기기에만 저장합니다');
    }
  }
  renderStatus();
  ensureToday();
  render();
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      if (app.user) await syncNow(false).catch(() => {});
      ensureToday();
      render();
    } else if (app.user) app.store.flush(app.state);
  });
}

async function loadLocalBank() {
  try {
    const idx = await (await fetch('../data/index.json', { cache: 'no-cache' })).json();
    const files = [];
    const qs = [];
    for (const f of idx.files) {
      const d = await (await fetch('../data/' + f, { cache: 'no-cache' })).json();
      files.push({ name: f, data: d });
      qs.push(...d.questions);
    }
    let ck = null;
    try {
      const d = await (await fetch('../data/cheatkeys.json', { cache: 'no-cache' })).json();
      files.push({ name: 'cheatkeys.json', data: d });
      ck = d.cheatkeys;
    } catch { /* 치트키 파일이 없으면 유형 순서로 출제 */ }
    setBank(qs, 'local', files, ck);
  } catch {
    const c = await idbGet('bank:cache');
    if (c) setBank(c.questions, 'cache', c.files.map((name) => ({ name })), c.cheatkeys);
  }
}

async function loadCloudBank() {
  const rounds = await app.cloud.getBank(app.user.uid);
  if (!rounds.length) return;
  const ckFile = rounds.find((r) => r.data.kind === 'cheatkeys');
  const qs = rounds.filter((r) => r.data.questions).flatMap((r) => r.data.questions);
  setBank(qs, 'cloud', rounds.map((r) => ({ name: r.name })), ckFile?.data.cheatkeys || null);
  await idbSet('bank:cache', { questions: qs, files: rounds.map((r) => r.name), cheatkeys: ckFile?.data.cheatkeys || null });
}

function setBank(qs, source, files, cheatkeys = null) {
  app.bank = E.makeBank(qs, cheatkeys);
  app.bankInfo = { source, files };
}

async function syncNow(show = true) {
  if (!app.user) return;
  app.state = await app.store.pullAndMerge(app.state);
  if (show) toast('동기화 완료');
}

function ensureToday() {
  app.today = E.todayKST();
  if (!app.bank.list.length) return;
  const r = E.getOrCreateDay(app.state, app.bank, app.today);
  if (r.created || E.dropRetired(app.state, app.bank, app.today)) save(['day:' + app.today]);
}

function save(keys) {
  return app.store.save(app.state, keys);
}

// Samuel's Routine 허브 안에서 열린 경우, 오늘 푼 문제 수를 알려 습관 루틴이 자동 체크할 수 있게 한다.
const inHub = window.parent !== window;
if (inHub) {
  document.documentElement.classList.add('hub');
  $('#top').after($('#nav')); // 허브 안에서는 메뉴를 위쪽에 둔다
}
function reportHub() {
  if (!inHub) return;
  const day = app.state?.days?.[app.today];
  if (!day) return;
  window.parent.postMessage({ __hub: 1, report: { date: app.today, value: day.items.filter((i) => i.ans).length } }, location.origin);
}

// ---------------- 공통 ----------------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function renderStatus() {
  const el = $('#sync');
  if (!el) return;
  const m = { local: '이 기기만', synced: '동기화됨', pending: '저장 중…', error: '동기화 오류', offline: '오프라인' };
  el.textContent = app.user ? m[app.store.status] || '동기화됨' : firebaseConfig ? '로그인 필요' : '이 기기만';
}

function math(root) {
  if (window.renderMathInElement) {
    window.renderMathInElement(root, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
      throwOnError: false,
    });
  } else setTimeout(() => window.renderMathInElement && math(root), 300);
}

const imgCache = {};
async function loadImages(root) {
  for (const img of root.querySelectorAll('img[data-img]')) {
    const p = img.dataset.img;
    if (app.bankInfo.source === 'local') { img.src = '../data/' + p; continue; }
    try {
      imgCache[p] ||= (await idbGet('bankimg:' + p)) || (app.user && (await app.cloud.getImage(app.user.uid, p)));
      if (imgCache[p]) { img.src = imgCache[p]; idbSet('bankimg:' + p, imgCache[p]); } else img.alt = '그림 없음: ' + p;
    } catch { img.alt = '그림을 불러오지 못함'; }
  }
}

// "2022-1" → "2022년 1회". 여러 회차에 나온 문제는 모두 표시 (최신순)
export function roundLabel(src) {
  const m = /^(\d{4})-(\d+)$/.exec(src);
  return m ? `${m[1]}년 ${Number(m[2])}회` : src === 'sample' ? '샘플 문제' : src;
}
function sourcesLabel(q) {
  const list = [...new Set(q.sources || [])].sort().reverse().map(roundLabel);
  if (q.variantOf) {
    const orig = app.bank.byId[q.variantOf];
    return '변형 · 원본 ' + (orig ? [...new Set(orig.sources || [])].sort().reverse().map(roundLabel).join(', ') : q.variantOf);
  }
  return (list.join(' · ') || '출처 미상') + (q.restored ? ' (복원)' : '');
}

// 치트키: 문제가 속한 치트키 {no, title, role}
function ckInfo(q) {
  const c = app.bank.ckOf?.[q.id];
  if (!c) return null;
  const k = (app.bank.cheatkeys[c.subject] || []).find((x) => x.no === c.no);
  return k ? { subject: c.subject, no: c.no, title: k.title, role: c.role } : null;
}
const ckChips = (q) => {
  const c = ckInfo(q);
  return c ? `<a class="chip round" href="#theory?s=${c.subject}&k=${c.no}">치트키 ${c.no}${c.role === 'rep' ? ' · 대표' : ''}</a>` : '';
};

// 문제 카드: order = 화면에 보일 원래 인덱스 순서
function questionHTML(q, order, o = {}) {
  const meta = [
    `<span class="chip round">${esc(sourcesLabel(q))}</span>`,
    `<span class="chip">${esc(SN[q.subject])}</span>`,
    `<span class="chip">${esc(q.unit)} · ${esc(q.type)}</span>`,
    ckChips(q),
    q.restored ? '<span class="chip warn">복원 문제 (오류 가능)</span>' : '',
    q.variantOf ? '<span class="chip warn">변형 문제 · 기출 아님</span>' : '',
    o.badge || '',
  ].join('');
  const reveal = o.reveal && o.ans;
  const choices = order.map((orig, pos) => {
    let cls = '';
    if (reveal) {
      if (orig === q.answer) cls = 'right';
      else if (orig === o.ans.choice) cls = 'wrong';
    } else if (orig === o.sel) cls = 'sel';
    return `<button class="choice ${cls}" data-act="${o.locked ? '' : o.pickAct || 'pick'}" data-c="${orig}" ${o.locked && !reveal ? 'disabled' : ''}><span class="no">${NO[pos]}</span><span>${esc(q.choices[orig])}</span></button>`;
  }).join('');
  let after = '';
  if (reveal) {
    const ok = o.ans.correct && !o.ans.guessed;
    const label = ok ? '정답!' : o.ans.correct ? '맞혔지만 찍음 → 오답 처리' : `오답 (정답 ${NO[order.indexOf(q.answer)]})`;
    after = `<div class="result ${ok ? 'ok' : 'bad'}">${label}${o.note ? ` <span class="small">· ${esc(o.note)}</span>` : ''}</div>${explHTML(q, order)}`;
  }
  return `<div class="card">
    <div class="q-meta">${meta}</div>
    <div class="q-text">${esc(q.question)}</div>
    ${(q.images || []).map((p) => `<img class="q-img" data-img="${esc(p)}" alt="문제 그림">`).join('')}
    <div class="choices">${choices}</div>
    ${after}
  </div>`;
}

function explHTML(q, order) {
  const x = q.explanation || {};
  // 해설의 ①~④는 원래 보기 번호로 쓰여 있다. 보기를 섞었으면 화면에 보이는 번호로 바꿔 보여 준다.
  // 번호 뒤 조사도 받침에 맞춘다 (①일·③삼은 받침 있음, ②이·④사·⑤오는 없음).
  const PAIR = { 은: '는', 는: '는', 이: '가', 가: '가', 을: '를', 를: '를', 과: '와', 와: '와' };
  const HARD = { 는: '은', 가: '이', 를: '을', 와: '과' };
  const t = (s) => esc(order ? String(s).replace(/([①②③④⑤])(?:(은|는|이|가|을|를|과|와)(?=[\s,.)·]|$))?/g, (_, c, p) => {
    const n = NO[order.indexOf(NO.indexOf(c))] ?? c;
    if (!p) return n;
    const soft = PAIR[p];
    return n + (n === '①' || n === '③' ? HARD[soft] : soft);
  }) : s);
  // 해설 구성: 핵심 개념 → 공식(변수 뜻) → 이 문제의 값 → 대입 풀이 → 오답 포인트 → 암기
  const formulas = (x.formulas || []).map((f) => `<div class="formula">$$${esc(f.expr)}$$${f.where ? `<div class="where">${t(f.where)}</div>` : ''}</div>`).join('');
  const given = (x.given || []).map((g) => `<span class="given">${t(g)}</span>`).join('');
  return `<div class="expl">
    ${x.concept ? `<b>핵심 개념</b><p class="concept">${t(x.concept)}</p>` : ''}
    ${formulas ? `<b>공식</b>${formulas}` : ''}
    ${given ? `<b>이 문제의 값</b><div class="givens">${given}</div>` : ''}
    <b>${formulas ? '대입해서 풀기' : '풀이'}</b>
    <ol>${(x.steps || []).map((s) => `<li>${t(s)}</li>`).join('')}</ol>
    ${x.wrongPoints?.length ? `<b>오답 포인트</b><ul>${x.wrongPoints.map((s) => `<li>${t(s)}</li>`).join('')}</ul>` : ''}
    ${x.memo ? `<div class="memo">📌 ${t(x.memo)}</div>` : ''}
    ${x.reference ? `<p class="small muted">근거: ${esc(x.reference)}</p>` : ''}
    <p class="small muted">출제: ${esc(sourcesLabel(q))} · ${esc(q.id)}</p>
  </div>`;
}

function answerControls(canGrade) {
  return `<div class="actions">
    <button data-act="guess" class="${app.ui.guessed ? 'on' : ''}">🎲 찍었음${app.ui.guessed ? ' ✓' : ''}</button>
    <button class="pri" data-act="grade" ${canGrade ? '' : 'disabled'}>채점</button>
  </div>`;
}

// ---------------- 화면: 오늘 ----------------
function viewToday() {
  if (!app.bank.list.length) return noBank();
  const st = app.state;
  const day = st.days[app.today];
  const p = E.pace(st, app.bank, app.today);
  const items = day?.items || [];
  const done = items.filter((i) => i.ans).length;
  const right = items.filter((i) => i.ans?.correct && !i.ans.guessed).length;
  const rv = items.filter((i) => i.kind === 'review').length;
  const rq = E.reviewQueue(st, app.bank, app.today);
  const cks = [...new Set(items.filter((i) => i.kind === 'new').map((i) => { const c = app.bank.ckOf?.[i.qid]; return c ? SN[c.subject] + ' 치트키 ' + c.no : null; }).filter(Boolean))];
  const ckLine = cks.length ? `<p class="small muted">오늘 치트키: ${esc(cks.length > 6 ? cks.slice(0, 3).join(', ') + ' … ' + cks.slice(-1) : cks.join(', '))}</p>` : '';
  const modeText = {
    single: `오늘의 집중 과목: <b>${esc(SN[day?.focus])}</b>`,
    balanced: '5과목 섞어 출제 (과목당 기본 16문제, 약한 과목 최대 24)',
    finale: '마무리 단계: 남은 오답 반복 + 실전 모의고사',
  }[day?.mode] || '';
  const bySub = E.SUBJECTS.map((s) => [s, items.filter((i) => app.bank.byId[i.qid]?.subject === s).length]).filter(([, n]) => n);

  let paceCard = '';
  if (p.phase === 'finale') {
    paceCard = p.goalReached
      ? '<div class="card good"><b>🎉 목표 달성!</b> 복습 중인 오답이 0개입니다. 실전 모의고사로 감각을 유지하세요.</div>'
      : `<div class="card"><b>마무리 단계</b><br>복습 중인 오답 <b>${p.activeReviews}</b>개를 0개로 만들면 목표 달성. 실전 모의고사도 풀어 보세요.</div>`;
  } else {
    const warn = p.behind;
    paceCard = `<div class="card ${warn ? 'warn' : ''}">
      <div class="spread"><b>${p.cycle}사이클 진도</b><span class="small muted">마감 ${md(p.deadline)} (${p.daysLeft > 0 ? p.daysLeft + '일 남음' : '마감 지남'})</span></div>
      <p>이번 사이클 남은 새 문제 <b>${p.remainingNew}</b>개 → 하루 <b>${p.needNew}</b>개씩 풀어야 마감에 맞춥니다.</p>
      <p class="small muted">2사이클 마감(${md(st.meta.settings.cycleDeadlines[2])})까지 전체로는 하루 약 ${p.needOverall}문제.</p>
      ${warn ? `<p><b>⚠ 진도가 밀렸습니다.</b> ${p.overdue ? '마감일이 지났습니다. ' : ''}새 문제를 하루 ${p.needNew}개씩 풀어야 하지만 하루 상한은 ${p.cap}문제입니다. <a href="#settings">설정</a>에서 하루 상한을 ${p.recommendedCap}(으)로 올리면 따라잡을 수 있습니다.</p>` : ''}
    </div>`;
  }

  return `<h2>${esc(app.today)} (${'일월화수목금토'[E.weekday(app.today)]})</h2>
  <div class="card">
    <div class="spread"><span class="chip">${p.phase === 'finale' ? '마무리 단계' : st.meta.cycle + '사이클'}</span><span class="small muted">시험 ${md(st.meta.settings.examDate)}</span></div>
    <p>${modeText}</p>
    <div class="spread"><span class="big">${done} / ${items.length}</span><span class="muted">정답 ${right}</span></div>
    <div class="bar"><i style="width:${items.length ? (done / items.length) * 100 : 0}%"></i></div>
    ${ckLine}
    <p class="small muted">복습 ${rv} · 새 문제 ${items.filter((i) => i.kind === 'new').length}${items.some((i) => i.kind === 'mock') ? ' · 모의 ' + items.filter((i) => i.kind === 'mock').length : ''} — ${bySub.map(([s, n]) => `${s} ${n}`).join(' · ')}</p>
    ${items.length ? `<a class="btn pri wide" href="#solve">${done === 0 ? '시작하기' : done < items.length ? '이어서 풀기' : '결과 보기'}</a>` : '<p class="muted">오늘 풀 문제가 없습니다.</p>'}
  </div>
  <div class="card">
    <div class="spread"><b>복습 할당량</b><span class="small muted">1·4·7일 간격 · 직접 골라 풀기</span></div>
    <div class="grid3" style="margin:10px 0">
      <div class="stat"><b>${rq.due.length}</b><span class="small muted">오늘 복습</span></div>
      <div class="stat"><b class="${rq.weakCount ? 'fail' : ''}">${rq.weakCount}</b><span class="small muted">취약</span></div>
      <div class="stat"><b>${rq.upcoming.length}</b><span class="small muted">예정</span></div>
    </div>
    <a class="btn ${rq.due.length ? 'pri' : ''} wide" href="#review">복습하러 가기</a>
  </div>
  <div style="height:12px"></div>
  ${paceCard}`;
}

function noBank() {
  return `<div class="card"><h2>문제은행이 없습니다</h2>
  ${inHub ? '<p>PC에서 한 번만 하면 됩니다: <code>전기기사앱</code> 폴더에서 <code>npm start</code> → <code>http://localhost:5173/app/</code> → <b>설정 → 로그인 → 문제은행을 클라우드에 올리기</b>.</p><p>올린 뒤 이 화면을 다시 열면 문제가 보입니다.</p>' : '<p>PC에서는 <code>npm start</code>로 실행하면 <code>data/</code>의 문제를 불러옵니다.</p><p>휴대폰에서는 로그인한 뒤, PC에서 <b>설정 → 문제은행을 클라우드에 올리기</b>를 한 번 해야 문제가 보입니다.</p>'}
  ${firebaseConfig && !app.user ? '<button class="pri wide" data-act="login">Google로 로그인</button>' : ''}</div>`;
}

// ---------------- 화면: 풀이 (오늘 세트) ----------------
function firstOpen(day) {
  return day.items.findIndex((i) => !i.ans && app.bank.byId[i.qid]);
}

function viewSolve() {
  if (app.ui.practice) return viewPractice();
  if (!app.bank.list.length) return noBank();
  const day = app.state.days[app.today];
  if (!day || !day.items.length) return '<div class="card">오늘 풀 문제가 없습니다.</div>';
  const isMock = day.mode === 'mock';
  let idx = app.ui.idx ?? firstOpen(day);
  if (idx < 0) return daySummary(day);
  const it = day.items[idx];
  const q = app.bank.byId[it.qid];
  if (!q) { app.ui.idx = null; return '<div class="card">문제를 찾을 수 없습니다 (문제은행에서 빠짐).</div>'; }
  const p = app.state.progress[q.id];
  const badge = it.kind === 'review'
    ? `<span class="chip bad">복습 · 졸업까지 ${3 - (p?.review?.stage ?? 0)}번</span>`
    : it.kind === 'mock' ? '<span class="chip">모의고사</span>' : '<span class="chip ok">새 문제</span>';
  const answered = !!it.ans;
  const body = questionHTML(q, it.order, {
    sel: answered ? it.ans.choice : app.ui.sel,
    ans: it.ans,
    reveal: answered && !isMock,
    locked: answered,
    badge,
    note: app.ui.lastEvent,
  });
  const done = day.items.filter((i) => i.ans).length;
  const nav = `<div class="spread"><b>${idx + 1} / ${day.items.length}</b><span class="small muted">푼 문제 ${done}</span></div>
    <div class="bar" style="margin:6px 0 12px"><i style="width:${(done / day.items.length) * 100}%"></i></div>`;
  let ctrl;
  if (!answered) ctrl = answerControls(app.ui.sel != null);
  else ctrl = `<div class="actions">
      <button data-act="prev" ${idx === 0 ? 'disabled' : ''}>◀ 이전</button>
      ${isMock ? '' : `<button data-act="sametype" data-q="${q.id}">같은 유형 더 풀기</button>`}
      <button class="pri" data-act="next">${firstOpen(day) < 0 ? '결과' : '다음 ▶'}</button></div>`;
  return nav + body + ctrl + (!answered && idx > 0 ? '<div class="actions"><button data-act="prev">◀ 이전 문제 보기</button></div>' : '');
}

function daySummary(day) {
  const its = day.items.filter((i) => app.bank.byId[i.qid]);
  if (day.mode === 'mock') {
    const r = E.gradeItems(its.map((i) => ({ qid: i.qid, choice: i.ans?.choice, guessed: i.ans?.guessed })), app.bank);
    return `<h2>일요일 실전 모의고사 결과</h2>${gradeTable(r)}${reviewList(its.map((i) => ({ qid: i.qid, order: i.order, ans: i.ans })))}`;
  }
  const ok = its.filter((i) => i.ans?.correct && !i.ans.guessed).length;
  return `<div class="card good"><h2>오늘 세트 완료 🎉</h2>
    <p class="big">${ok} / ${its.length}</p><p>틀리거나 찍은 문제는 복습 목록에 쌓입니다(내일, 4일 뒤, 7일 뒤).</p>
    <a class="btn wide" href="#review">복습 목록 보기</a></div>
    <button class="wide" data-act="review-day">오늘 푼 문제 다시 보기</button>`;
}

function reviewList(items) {
  const wrong = items.filter((i) => !(i.ans?.correct && !i.ans?.guessed));
  if (!wrong.length) return '<div class="card good">틀린 문제가 없습니다.</div>';
  return `<h3>틀린 문제 ${wrong.length}개</h3>` + wrong.map((i) => {
    const q = app.bank.byId[i.qid];
    return `<details class="card"><summary><b>${esc(SN[q.subject])}</b> · <span class="clip">${esc(q.question)}</span></summary>
      ${questionHTML(q, i.order, { ans: i.ans || { choice: null, correct: false, guessed: false }, reveal: true, locked: true })}</details>`;
  }).join('');
}

function gradeTable(r) {
  const rows = E.SUBJECTS.map((s) => {
    const b = r.bySubject[s];
    return `<tr><td>${esc(SN[s])}</td><td class="num">${b.correct} / ${b.n}</td><td class="num ${b.score != null && b.score < 40 ? 'fail' : ''}">${b.score ?? '-'}${b.score != null && b.score < 40 ? ' 과락' : ''}</td></tr>`;
  }).join('');
  const total = E.SUBJECTS.reduce((n, s) => n + r.bySubject[s].n, 0);
  return `<div class="card"><table><tr><th>과목</th><th class="num">정답</th><th class="num">점수</th></tr>${rows}
    <tr><th>평균</th><td></td><td class="num"><b>${r.avg}</b></td></tr></table>
    <p class="big ${r.pass ? 'pass' : 'fail'}">${r.pass ? '합격' : '불합격'}</p>
    <p class="small muted">기준: 과목별 40점 이상, 평균 60점 이상.${total < 100 ? ` 문제은행이 적어 ${total}문제로 채점했습니다.` : ''}</p></div>`;
}

// ---------------- 같은 유형 더 풀기 / 오답노트에서 풀기 ----------------
function startPractice(qids, title) {
  if (!qids.length) return toast('같은 유형의 다른 문제가 없습니다');
  const rng = E.seededRng('p:' + Date.now());
  app.ui.practice = {
    title,
    items: qids.map((id) => {
      const q = app.bank.byId[id];
      const order = q.shuffle === false ? q.choices.map((_, i) => i) : E.shuffled(q.choices.map((_, i) => i), rng);
      return { qid: id, order, ans: null };
    }),
    pos: 0,
  };
  app.ui.sel = null;
  app.ui.guessed = false;
  app.ui.lastEvent = null;
  location.hash = '#solve';
  render();
}

function viewPractice() {
  const pr = app.ui.practice;
  const it = pr.items[pr.pos];
  const q = app.bank.byId[it.qid];
  const head = `<div class="spread"><b>${esc(pr.title)} ${pr.pos + 1} / ${pr.items.length}</b><button data-act="pr-exit">✕ 닫기</button></div>
    <p class="small muted">연습 풀이: 새 문제는 오늘 할당량에 들어갑니다. 틀리거나 찍으면 복습 목록에 쌓이고(내일 복습), 복습일이 된 문제는 맞히면 1·4·7일 단계가 오릅니다.</p>`;
  const body = questionHTML(q, it.order, { sel: it.ans ? it.ans.choice : app.ui.sel, ans: it.ans, reveal: !!it.ans, locked: !!it.ans, note: app.ui.lastEvent });
  const ctrl = it.ans
    ? `<div class="actions"><button data-act="pr-exit">끝내기</button>${pr.pos + 1 < pr.items.length ? '<button class="pri" data-act="pr-next">다음 ▶</button>' : ''}</div>`
    : answerControls(app.ui.sel != null);
  return head + body + ctrl;
}

// ---------------- 화면: 실전 모의고사 ----------------
function viewMock() {
  if (!app.bank.list.length) return noBank();
  const st = app.state;
  if (app.ui.mockId && st.mocks[app.ui.mockId] && !st.mocks[app.ui.mockId].submitted) return mockExam(st.mocks[app.ui.mockId]);
  if (app.ui.mockView && st.mocks[app.ui.mockView]) {
    const m = st.mocks[app.ui.mockView];
    return `<div class="spread"><h2>모의고사 결과 (${new Date(m.createdAt).toLocaleDateString('ko-KR')})</h2><button data-act="mock-list">목록</button></div>
      ${gradeTable(m.result)}${reviewList(m.items.map((i) => ({ qid: i.qid, order: i.order, ans: { choice: i.choice, guessed: i.guessed, correct: i.choice === app.bank.byId[i.qid]?.answer } })).filter((i) => app.bank.byId[i.qid]))}`;
  }
  const list = Object.values(st.mocks).sort((a, b) => b.createdAt - a.createdAt);
  const open = list.find((m) => !m.submitted);
  return `<h2>실전 모의고사</h2>
  <div class="card"><p>5과목 각 20문제, 총 100문제. 다 풀고 제출하면 채점합니다. 과목별 40점 미만은 과락, 평균 60점 이상이면 합격.</p>
  ${open ? `<button class="pri wide" data-act="mock-open" data-id="${open.id}">풀던 모의고사 이어서 (${open.items.filter((i) => i.choice != null).length}/${open.items.length})</button>` : '<button class="pri wide" data-act="mock-new">새 모의고사 시작</button>'}</div>
  ${list.filter((m) => m.submitted).map((m) => `<div class="card spread"><span>${new Date(m.createdAt).toLocaleString('ko-KR')}<br><span class="${m.result.pass ? 'pass' : 'fail'}">${m.result.pass ? '합격' : '불합격'}</span> · 평균 ${m.result.avg}${m.result.failed.length ? ' · 과락 ' + m.result.failed.join(', ') : ''}</span><button data-act="mock-view" data-id="${m.id}">보기</button></div>`).join('')}`;
}

function mockExam(m) {
  const i = Math.min(app.ui.mockIdx, m.items.length - 1);
  const it = m.items[i];
  const q = app.bank.byId[it.qid];
  const grid = m.items.map((x, k) => `<button class="${x.choice != null ? 'done' : ''} ${k === i ? 'cur' : ''}" data-act="mock-go" data-i="${k}">${k + 1}</button>`).join('');
  const done = m.items.filter((x) => x.choice != null).length;
  return `<div class="spread"><b>모의고사 ${i + 1} / ${m.items.length}</b><span class="small muted">답한 문제 ${done}</span></div>
  ${q ? questionHTML(q, it.order, { sel: it.choice, pickAct: 'mock-pick' }) : '<div class="card">문제 없음</div>'}
  <div class="actions">
    <button data-act="mock-guess" class="${it.guessed ? 'on' : ''}">🎲 찍었음${it.guessed ? ' ✓' : ''}</button>
  </div>
  <div class="actions">
    <button data-act="mock-go" data-i="${i - 1}" ${i === 0 ? 'disabled' : ''}>◀ 이전</button>
    <button data-act="mock-go" data-i="${i + 1}" ${i + 1 >= m.items.length ? 'disabled' : ''}>다음 ▶</button>
  </div>
  <details class="card"><summary>문제 번호로 이동</summary><div class="qgrid">${grid}</div></details>
  <button class="pri wide" data-act="mock-submit">제출하고 채점</button>`;
}

// ---------------- 화면: 복습 (복습 할당량) ----------------
function reviewRow(r) {
  const q = r.q;
  const dots = [0, 1, 2].map((k) => `<i class="${k < r.stage ? 'f' : ''}"></i>`).join('');
  const when = r.isDue ? (r.late ? `${r.late}일 밀림` : '오늘') : md(r.due);
  return `<div class="item"><div class="small muted">${esc(SN[q.subject])} · ${esc(q.type)} · ${esc(sourcesLabel(q))}</div><div class="clip">${esc(q.question)}</div>
    <div class="spread small"><span class="dots">${dots} ${r.weak ? '<b class="fail">취약</b> · ' : ''}${when}</span><button data-act="wrong-one" data-q="${q.id}">풀어보기</button></div></div>`;
}
function viewReview() {
  if (!app.bank.list.length) return noBank();
  const rq = E.reviewQueue(app.state, app.bank, app.today);
  const grads = app.bank.list.filter((q) => app.state.progress[q.id]?.graduated).length;
  const weak = rq.due.filter((r) => r.weak);
  const rest = rq.due.filter((r) => !r.weak);
  const up = {};
  for (const r of rq.upcoming) up[r.due] = (up[r.due] || 0) + 1;
  const upLine = Object.keys(up).sort().slice(0, 6).map((d) => `${md(d)} ${up[d]}개`).join(' · ');
  const sec = (title, rows) => rows.length ? `<h3>${title} <span class="chip">${rows.length}</span></h3><div class="card">${rows.map(reviewRow).join('')}</div>` : '';
  return `<h2>복습</h2>
  <p class="muted">틀리거나 찍은 문제가 다음 날, 4일 뒤, 7일 뒤에 다시 나옵니다. 세 번 맞히면 졸업합니다. 오늘 할당량과 별개로 매일 이어서 푸세요. 졸업 ${grads}개.</p>
  <div class="actions">
    <button class="pri" data-act="rev-all" ${rq.due.length ? '' : 'disabled'}>오늘 복습 전부 풀기 (${rq.due.length})</button>
    <button data-act="rev-weak" ${weak.length ? '' : 'disabled'}>취약만 풀기 (${weak.length})</button>
  </div>
  ${rq.due.length ? '' : '<div class="card good">오늘 복습할 문제가 없습니다.</div>'}
  ${sec('취약 (오답 2회 이상 · 찍은 문제)', weak)}
  ${sec('오늘 복습', rest)}
  ${rq.upcoming.length ? `<p class="small muted">예정 ${rq.upcoming.length}개: ${upLine}</p>` : ''}`;
}

// ---------------- 화면: 이론 공부 (치트키 개념) ----------------
const ckList = (s) => app.bank.cheatkeys?.[s] || [];
function ckStats(k) {
  let n = 0, att = 0, ok = 0;
  for (const id of k.questionIds || []) {
    const q = app.bank.byId[id];
    if (!q || q.status !== 'ok') continue;
    n++;
    const p = app.state.progress[id];
    if (p) { att += p.attempts || 0; ok += p.correct || 0; }
  }
  return { n, acc: att ? ok / att : null };
}
function theoryHTML(c) {
  const f = (c.formulas || []).map((x) => `<div class="formula">$$${esc(x.expr)}$$${x.where ? `<div class="where">${esc(x.where)}</div>` : ''}</div>`).join('');
  return `<div class="expl">
    ${c.summary ? `<b>핵심 개념</b><p class="concept">${esc(c.summary)}</p>` : ''}
    ${f ? `<b>공식</b>${f}` : ''}
    ${(c.points || []).length ? `<b>꼭 기억할 것</b><ul>${c.points.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
  </div>`;
}
function viewTheory() {
  if (!app.bank.list.length) return noBank();
  const th = (app.ui.theory ||= { s: 'EM', k: null });
  const qh = new URLSearchParams(location.hash.split('?')[1] || '');
  if (qh.get('s')) { th.s = qh.get('s'); th.k = qh.get('k') ? Number(qh.get('k')) : null; history.replaceState(null, '', '#theory'); }
  const list = ckList(th.s);
  const seg = `<div class="seg">${E.SUBJECTS.map((s) => `<button data-act="theory-subj" data-s="${s}" class="${s === th.s ? 'on' : ''}">${esc(SN[s])}</button>`).join('')}</div>`;
  if (th.k != null) {
    const i = list.findIndex((x) => x.no === th.k);
    const k = list[i];
    if (k) {
      const st = ckStats(k);
      return `<div class="spread"><button data-act="theory-back">◀ 목록</button><span class="small muted">${esc(SN[th.s])} · 치트키 ${k.no} / ${list.length}</span></div>
      <h2>치트키 ${k.no}. ${esc(k.title)}</h2>
      ${k.concept ? theoryHTML(k.concept) : '<div class="card"><p class="muted">이 치트키의 개념 정리는 아직 준비 중입니다. 아래 문제의 해설로 먼저 익혀 보세요.</p></div>'}
      <p class="small muted">이 치트키 문제 ${st.n}개${st.acc != null ? ' · 정답률 ' + pct(st.acc) : ''}</p>
      <button class="pri wide" data-act="ck-solve" data-s="${th.s}" data-k="${k.no}">이 치트키 문제 풀기 (대표 문제부터)</button>
      <div class="actions"><button data-act="theory-open" data-n="${list[i - 1]?.no ?? ''}" ${i > 0 ? '' : 'disabled'}>◀ 이전 치트키</button><button data-act="theory-open" data-n="${list[i + 1]?.no ?? ''}" ${i + 1 < list.length ? '' : 'disabled'}>다음 치트키 ▶</button></div>`;
    }
    th.k = null;
  }
  const cards = list.map((k) => {
    const st = ckStats(k);
    return `<button class="card ck-card" data-act="theory-open" data-n="${k.no}"><span class="note-t">치트키 ${k.no}. ${esc(k.title)}</span><span class="chips"><span class="chip round">${st.n}문제</span>${k.concept ? '<span class="chip ok">개념 있음</span>' : '<span class="chip">개념 준비 중</span>'}${st.acc != null ? `<span class="chip">${pct(st.acc)}</span>` : ''}</span></button>`;
  }).join('');
  return `<h2>이론 공부</h2><p class="muted small">전기치트키 순서대로 개념을 읽고 바로 그 유형 문제를 풉니다.</p>${seg}
  ${list.length ? cards : '<div class="card"><p class="muted">이 과목의 치트키는 아직 정리되지 않았습니다. 정리되는 대로 여기에 나타납니다.</p></div>'}`;
}

// ---------------- 화면: 유형 노트 (치트키 순서로 유형별 풀이) ----------------
// 치트키가 있는 과목은 치트키 순서로, 치트키에 못 든 문제와 치트키가 없는 과목은 유형별로 묶는다.
function noteGroups() {
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];
  const finish = (g) => {
    const xs = g.qs.map((q) => q.explanation || {});
    const formulas = [];
    for (const x of xs) for (const f of x.formulas || []) if (!formulas.some((y) => y.expr === f.expr)) formulas.push(f);
    const note = {
      ...g,
      concepts: uniq(xs.map((x) => x.concept)).slice(0, 2),
      formulas: formulas.slice(0, 6),
      wrong: uniq(xs.flatMap((x) => x.wrongPoints || [])).slice(0, 4),
      memos: uniq(xs.map((x) => x.memo)).slice(0, 4),
      refs: uniq(xs.map((x) => x.reference)).slice(0, 3),
    };
    note.text = [g.type, ...g.units, ...note.concepts, ...formulas.flatMap((f) => [f.expr, f.where]), ...note.wrong, ...note.memos, g.ck?.concept?.summary || ''].join(' ').toLowerCase();
    return note;
  };
  const out = [];
  const inCk = new Set();
  for (const s of E.SUBJECTS) {
    for (const k of ckList(s)) {
      const qs = (k.questionIds || []).map((id) => app.bank.byId[id]).filter((q) => q && q.status === 'ok');
      qs.forEach((q) => inCk.add(q.id));
      if (!qs.length) continue;
      out.push(finish({ subject: s, type: '치트키 ' + k.no + '. ' + k.title, ckNo: k.no, ck: k, units: new Set(qs.map((q) => q.unit)), qs }));
    }
  }
  const m = new Map();
  for (const q of app.bank.list) {
    if (q.status !== 'ok' || inCk.has(q.id)) continue;
    const key = q.subject + '|' + q.type;
    if (!m.has(key)) m.set(key, { subject: q.subject, type: q.type, units: new Set(), qs: [] });
    const g = m.get(key);
    g.units.add(q.unit);
    g.qs.push(q);
  }
  const rest = [...m.values()].map(finish).sort((a, b) => b.qs.length - a.qs.length);
  return [...out, ...rest];
}

function noteListHTML() {
  const { subject, q } = app.ui.notes;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = noteGroups().filter((g) => (terms.length ? true : g.subject === subject) && terms.every((t) => g.text.includes(t)));
  const head = terms.length ? `<p class="small muted">모든 과목에서 "${esc(q)}" 검색 — ${list.length}개</p>` : '';
  if (!list.length) return head + '<div class="card"><p class="muted">찾는 내용이 없습니다. 다른 낱말로 검색해 보세요 (예: 비유전율, 슬립, 접지).</p></div>';
  return head + list.map((g) => {
    let att = 0, ok = 0;
    for (const x of g.qs) { const p = app.state.progress[x.id]; if (p) { att += p.attempts || 0; ok += p.correct || 0; } }
    const a = att ? ok / att : null;
    const accChip = a != null ? `<span class="chip ${a < 0.4 ? 'bad' : a < 0.6 ? 'warn' : 'ok'}">정답률 ${pct(a)}</span>` : '';
    const concept = g.ck?.concept?.summary
      ? `<b>치트키 개념</b><p class="concept">${esc(g.ck.concept.summary)}</p>`
      : g.concepts.length ? `<b>핵심 개념</b>${g.concepts.map((c) => `<p class="concept">${esc(c)}</p>`).join('')}` : '';
    const btn = g.ckNo
      ? `<button class="pri wide note-go" data-act="ck-solve" data-s="${g.subject}" data-k="${g.ckNo}">이 치트키 문제 풀기 (${g.qs.length}문제, 대표 문제부터)</button><a class="btn wide" style="margin-top:8px" href="#theory?s=${g.subject}&k=${g.ckNo}">이론 보기</a>`
      : `<button class="pri wide note-go" data-act="wrong-type" data-s="${g.subject}" data-t="${esc(g.type)}" data-all="1">이 유형 문제 풀기 (${g.qs.length}문제)</button>`;
    return `<div class="card note"><details>
      <summary><span class="note-t">${esc(g.type)}</span><span class="chips"><span class="chip">${esc(SN[g.subject])}</span><span class="chip round">${g.qs.length}문제</span>${accChip}</span></summary>
      <div class="expl">
        <p class="small muted">${esc([...g.units].join(' · '))}</p>
        ${concept}
        ${g.formulas.length ? `<b>공식</b>${g.formulas.map((f) => `<div class="formula">$$${esc(f.expr)}$$${f.where ? `<div class="where">${esc(f.where)}</div>` : ''}</div>`).join('')}` : ''}
        ${g.wrong.length ? `<b>오답 포인트</b><ul>${g.wrong.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
        ${g.memos.map((s) => `<div class="memo">📌 ${esc(s)}</div>`).join('')}
        ${g.refs.length ? `<p class="small muted">근거: ${esc(g.refs.join(' / '))}</p>` : ''}
      </div></details>${btn}</div>`;
  }).join('');
}

function viewNotes() {
  if (!app.bank.list.length) return noBank();
  const n = (app.ui.notes ||= { subject: 'EM', q: '' });
  return `<h2>유형 노트</h2>
  <p class="muted small">치트키 순서대로 유형별 문제를 풉니다. 각 카드 아래 <b>문제 풀기</b>는 대표 문제부터 그 치트키 문제를 이어서 풉니다. 모르는 낱말은 검색하세요.</p>
  <input type="search" id="noteq" class="noteq" placeholder="낱말 검색 (예: 비유전율, 슬립, 접지)" value="${esc(n.q)}" autocomplete="off">
  <div class="seg" id="noteseg">${E.SUBJECTS.map((s) => `<button data-act="note-subj" data-s="${s}" class="${s === n.subject && !n.q ? 'on' : ''}">${esc(SN[s])}</button>`).join('')}</div>
  <div id="notelist">${noteListHTML()}</div>`;
}

// ---------------- 화면: 통계 ----------------
function viewStats() {
  if (!app.bank.list.length) return noBank();
  const st = app.state;
  const ss = E.subjectStats(app.bank, st.progress);
  const ts = Object.values(E.typeStats(app.bank, st.progress));
  const rounds = E.roundCount(app.bank);
  const barCls = (a) => (a == null ? '' : a < 0.4 ? 'low' : a < 0.6 ? 'mid' : 'high');
  const subj = E.SUBJECTS.map((s) => {
    const n = app.bank.list.filter((q) => q.subject === s && q.status === 'ok').length;
    return `<tr><td>${esc(SN[s])}<div class="bar ${barCls(ss[s].acc)}"><i style="width:${(ss[s].acc ?? 0) * 100}%"></i></div></td><td class="num">${ss[s].attempts}회</td><td class="num">${pct(ss[s].acc)}</td><td class="num">${n}</td></tr>`;
  }).join('');
  const tried = ts.filter((t) => t.attempts).sort((a, b) => a.acc - b.acc);
  const freq = [...ts].sort((a, b) => b.freq - a.freq).slice(0, 20);
  const totalAtt = E.SUBJECTS.reduce((n, s) => n + ss[s].attempts, 0);
  const totalOk = E.SUBJECTS.reduce((n, s) => n + ss[s].correct, 0);
  // 현재 사이클(마무리 단계면 2사이클) 진행률: 출제 가능한 문제 중 이번 사이클에 한 번이라도 푼 문제 비율
  const cyc = Math.min(st.meta.cycle, 2);
  const pool = E.eligibleList(app.bank, cyc);
  const seen = pool.filter((q) => (st.progress[q.id]?.seen || 0) >= cyc).length;
  return `<h2>통계</h2>
  <div class="grid3"><div class="stat"><b>${totalAtt}</b><span class="small muted">총 풀이</span></div><div class="stat"><b>${pct(totalAtt ? totalOk / totalAtt : null)}</b><span class="small muted">전체 정답률</span></div><div class="stat"><b>${pct(pool.length ? seen / pool.length : null)}</b><span class="small muted">${cyc}사이클 진행률<br>${seen} / ${pool.length}</span></div></div>
  <h3>과목별 정답률</h3>
  <div class="card"><table><tr><th>과목</th><th class="num">풀이</th><th class="num">정답률</th><th class="num">문항</th></tr>${subj}</table>
  <p class="small muted">찍은 문제는 오답으로 셉니다. 40% 미만(빨강)은 약한 과목으로 더 많이 출제됩니다.</p></div>
  <h3>유형별 정답률 (낮은 순)</h3>
  <div class="card">${tried.length ? `<table><tr><th>유형</th><th class="num">풀이</th><th class="num">정답률</th><th></th></tr>${tried.map((t) => `<tr><td><span class="small muted">${t.subject}</span> ${esc(t.type)}</td><td class="num">${t.attempts}</td><td class="num">${pct(t.acc)}</td><td><button data-act="wrong-type" data-s="${t.subject}" data-t="${esc(t.type)}" data-all="1">풀기</button></td></tr>`).join('')}</table>` : '<p class="muted">아직 푼 문제가 없습니다.</p>'}</div>
  <h3>빈출 유형 순위</h3>
  <div class="card">${rounds >= 5 ? `<table><tr><th>#</th><th>유형</th><th class="num">출제 횟수</th></tr>${freq.map((t, i) => `<tr><td>${i + 1}</td><td><span class="small muted">${t.subject}</span> ${esc(t.type)}</td><td class="num">${t.freq}</td></tr>`).join('')}</table>` : `<p class="muted">5회분 이상 넣으면 표시합니다 (현재 ${rounds}회분).</p>`}</div>`;
}

// ---------------- 화면: 설정 ----------------
function viewSettings() {
  const s = app.state.meta.settings;
  const info = app.bankInfo;
  const ok = app.bank.list.filter((q) => q.status === 'ok').length;
  const nr = app.bank.list.filter((q) => q.status === 'needs_review');
  let cloud;
  if (!firebaseConfig) cloud = '<p>동기화 꺼짐 — <code>app/firebase-config.js</code>에 Firebase 설정을 넣으면 PC·휴대폰 기록이 동기화됩니다. 지금은 이 기기에만 저장됩니다.</p>';
  else if (!app.user) cloud = '<p>로그인하면 이 기기의 기록과 클라우드 기록을 합칩니다.</p><button class="pri wide" data-act="login">Google로 로그인</button>';
  else cloud = `<p>로그인: <b>${esc(app.user.email)}</b> · 상태: ${esc($('#sync')?.textContent)}</p>
    <div class="actions"><button data-act="sync">지금 동기화</button>${inHub ? '' : '<button data-act="logout">로그아웃</button>'}</div>
    ${info.source === 'local' ? '<button class="wide" data-act="upload-bank" style="margin-top:8px">문제은행을 클라우드에 올리기 (휴대폰용)</button><p class="small muted">PC의 data/ 문제를 내 계정 전용 공간에 올립니다. 회차를 추가하거나 해설을 고친 뒤 다시 누르세요.</p>' : ''}`;
  return `<h2>설정</h2>
  <form class="card" id="setform">
    <label class="f">시험일</label><input type="date" name="examDate" value="${s.examDate}">
    <label class="f">하루 상한 (문제 수)</label><input type="number" name="dailyCap" min="5" max="300" value="${s.dailyCap}">
    <label class="f">1사이클 마감</label><input type="date" name="c1" value="${s.cycleDeadlines[1]}">
    <label class="f">2사이클 마감</label><input type="date" name="c2" value="${s.cycleDeadlines[2]}">
    <label class="f">마무리 단계 시작 (남은 오답 + 실전 모의고사)</label><input type="date" name="finaleStart" value="${s.finaleStart}">
    <div class="actions"><button class="pri" type="submit">저장</button></div>
    <p class="small muted">하루 상한을 바꾸면 내일 세트부터 적용됩니다. 오늘 세트에 바로 반영하려면 아래 버튼을 누르세요.</p>
    <button type="button" class="wide" data-act="rebuild">오늘 세트 다시 만들기 (안 푼 문제만 교체)</button>
  </form>
  <h3>동기화 (PC · 휴대폰)</h3><div class="card">${cloud}</div>
  <h3>문제은행</h3><div class="card">
    <p>${info.source === 'local' ? 'PC의 data/ 폴더' : info.source === 'cloud' ? '클라우드' : info.source === 'cache' ? '이 기기 저장본' : '없음'} · ${info.files.map((f) => esc(f.name)).join(', ')}</p>
    <p>출제 가능 ${ok}문제${nr.length ? ` · <span class="fail">확인 필요(출제 안 함) ${nr.length}문제</span>: ${nr.map((q) => esc(q.id)).join(', ')}` : ''}</p>
    <p class="small muted">현재 ${app.state.meta.cycle > 2 ? '마무리 단계' : app.state.meta.cycle + '사이클'}${app.state.meta.cycleStartedOn ? ` (시작 ${app.state.meta.cycleStartedOn})` : ''}</p>
  </div>
  <h3>기록 백업 · 복원</h3><div class="card">
    <div class="actions"><button data-act="export">백업 파일 받기</button><label class="btn">복원하기<input type="file" id="importFile" accept="application/json" hidden></label></div>
    <p class="small muted">복원하면 지금 기록을 백업 파일 내용으로 바꿉니다 (클라우드에도 반영).</p>
  </div>`;
}

// ---------------- 라우터 ----------------
const VIEWS = { today: viewToday, solve: viewSolve, theory: viewTheory, notes: viewNotes, mock: viewMock, review: viewReview, stats: viewStats, settings: viewSettings };
const ALIAS = { wrong: 'review' };
function render() {
  if (E.todayKST() !== app.today) { app.ui.idx = null; ensureToday(); }
  let r = (location.hash.slice(1) || 'today').split('?')[0];
  r = ALIAS[r] || r;
  const v = VIEWS[r] ? r : 'today';
  if (v !== 'solve' && app.ui.practice && r !== 'solve') app.ui.practice = null;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('act', a.dataset.r === v));
  const ed = E.diffDays(app.today, app.state.meta.settings.examDate);
  $('#dday').textContent = ed > 0 ? `D-${ed}` : ed === 0 ? 'D-DAY' : '';
  const view = $('#view');
  view.innerHTML = VIEWS[v]();
  math(view);
  loadImages(view);
  renderStatus();
  reportHub();
}

// ---------------- 이벤트 ----------------
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || !el.dataset.act || el.disabled) return;
  const a = el.dataset.act;
  const ui = app.ui;
  const st = app.state;
  try {
    switch (a) {
      case 'pick': ui.sel = Number(el.dataset.c); break;
      case 'guess': ui.guessed = !ui.guessed; break;
      case 'grade': {
        if (ui.sel == null) return;
        if (ui.practice) {
          const pr = ui.practice;
          const it = pr.items[pr.pos];
          const q = app.bank.byId[it.qid];
          it.ans = { choice: ui.sel, correct: ui.sel === q.answer, guessed: ui.guessed };
          const r = E.answerPractice(st, app.bank, app.today, q.id, ui.sel, ui.guessed, it.order);
          const note = r.event === 'graduated' ? '🎓 졸업!' : r.event === 'advanced' ? `복습 단계 ${r.review.stage} — 다음 복습 ${md(r.review.due)}` : r.event === 'wrong' ? '오답노트에 추가 — 내일 복습' : '';
          ui.lastEvent = [note, r.counted ? '오늘 할당량에 반영' : ''].filter(Boolean).join(' · ');
          await save(['progress', 'day:' + app.today, ...(r.cycleChanged ? ['meta'] : [])]);
        } else {
          const day = st.days[app.today];
          const idx = ui.idx ?? firstOpen(day);
          const r = E.answerItem(st, app.bank, app.today, idx, ui.sel, ui.guessed);
          if (!r) break;
          ui.idx = idx;
          ui.lastEvent = r.event === 'graduated' ? '🎓 졸업!' : r.event === 'advanced' ? `복습 단계 ${r.review.stage} — 다음 복습 ${md(r.review.due)}` : r.event === 'wrong' ? '내일 다시 복습' : '';
          await save(['progress', 'day:' + app.today, ...(r.cycleChanged ? ['meta'] : [])]);
          if (r.cycleChanged) toast(st.meta.cycle > 2 ? '2사이클 완료! 마무리 단계입니다' : `${st.meta.cycle - 1}사이클 완료! 다음 세트부터 ${st.meta.cycle}사이클`);
          if (day.mode === 'mock') { ui.idx = null; ui.lastEvent = null; }
        }
        ui.sel = null;
        ui.guessed = false;
        break;
      }
      case 'next': {
        const day = st.days[app.today];
        const n = ui.idx != null ? ui.idx + 1 : -1;
        ui.idx = n > 0 && n < day.items.length && day.items[n].ans ? n : null;
        ui.guessed = false; ui.lastEvent = null; break;
      }
      case 'prev': {
        const day = st.days[app.today];
        const cur = ui.idx ?? firstOpen(day);
        ui.idx = Math.max(0, (cur < 0 ? day.items.length : cur) - 1);
        ui.lastEvent = null; ui.sel = null; ui.guessed = false;
        break;
      }
      case 'review-day': ui.idx = 0; break;
      case 'sametype': {
        const q = app.bank.byId[el.dataset.q];
        const ids = E.eligibleList(app.bank, st.meta.cycle).filter((x) => x.type === q.type && x.subject === q.subject && x.id !== q.id).map((x) => x.id);
        return startPractice(ids, '같은 유형');
      }
      case 'theory-subj': ui.theory = { s: el.dataset.s, k: null }; break;
      case 'theory-open': ui.theory = { ...(ui.theory || { s: 'EM' }), k: Number(el.dataset.n) }; window.scrollTo(0, 0); break;
      case 'theory-back': ui.theory = { ...ui.theory, k: null }; break;
      case 'ck-solve': {
        const k = ckList(el.dataset.s).find((x) => x.no === Number(el.dataset.k));
        const ids = (k?.questionIds || []).filter((id) => app.bank.byId[id]?.status === 'ok');
        return startPractice(ids, '치트키 ' + el.dataset.k);
      }
      case 'rev-all': return startPractice(E.reviewQueue(st, app.bank, app.today).due.map((r) => r.q.id), '복습');
      case 'rev-weak': return startPractice(E.reviewQueue(st, app.bank, app.today).due.filter((r) => r.weak).map((r) => r.q.id), '취약 복습');
      case 'note-subj': ui.notes = { subject: el.dataset.s, q: '' }; break;
      case 'pr-next': ui.practice.pos++; ui.sel = null; ui.guessed = false; ui.lastEvent = null; break;
      case 'pr-exit': ui.practice = null; ui.lastEvent = null; break;
      case 'wrong-one': return startPractice([el.dataset.q], '오답 풀기');
      case 'wrong-type': {
        const ids = (el.dataset.all ? E.eligibleList(app.bank, st.meta.cycle) : E.activeReviews(st, app.bank))
          .filter((q) => q.subject === el.dataset.s && q.type === el.dataset.t).map((q) => q.id);
        return startPractice(ids, el.dataset.t);
      }
      case 'mock-new': {
        const id = 'm' + Date.now();
        st.mocks[id] = E.buildMock(st, app.bank, id);
        ui.mockId = id; ui.mockIdx = 0;
        await save(['mock:' + id]);
        break;
      }
      case 'mock-open': ui.mockId = el.dataset.id; ui.mockIdx = 0; break;
      case 'mock-pick': {
        const m = st.mocks[ui.mockId];
        m.items[ui.mockIdx].choice = Number(el.dataset.c);
        m.updatedAt = Date.now();
        await save(['mock:' + m.id]);
        break;
      }
      case 'mock-guess': {
        const m = st.mocks[ui.mockId];
        m.items[ui.mockIdx].guessed = !m.items[ui.mockIdx].guessed;
        m.updatedAt = Date.now();
        await save(['mock:' + m.id]);
        break;
      }
      case 'mock-go': ui.mockIdx = Number(el.dataset.i); window.scrollTo(0, 0); break;
      case 'mock-submit': {
        const m = st.mocks[ui.mockId];
        const left = m.items.filter((i) => i.choice == null).length;
        if (!confirm(left ? `안 푼 문제 ${left}개는 오답 처리됩니다. 제출할까요?` : '제출하고 채점할까요?')) return;
        E.submitMock(st, app.bank, m.id, app.today);
        await save(['progress', 'meta', 'mock:' + m.id]);
        ui.mockView = m.id; ui.mockId = null;
        break;
      }
      case 'mock-view': ui.mockView = el.dataset.id; break;
      case 'mock-list': ui.mockView = null; break;
      case 'rebuild': {
        if (!app.bank.list.length) return;
        E.rebuildDay(st, app.bank, app.today);
        await save(['day:' + app.today]);
        ui.idx = null;
        toast(`오늘 세트를 ${st.days[app.today].items.length}문제로 다시 만들었습니다`);
        break;
      }
      case 'login': await app.cloud.signIn(); return;
      case 'logout': await app.store.flush(st); await app.cloud.signOut(); toast('로그아웃했습니다 (이 기기 기록은 남아 있음)'); break;
      case 'sync': await syncNow(); ensureToday(); break;
      case 'upload-bank': await uploadBank(); break;
      case 'export': exportBackup(); return;
      default: return;
    }
  } catch (e) {
    console.error(e);
    toast('오류: ' + (e.code || e.message));
  }
  render();
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.id !== 'setform') return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  const s = app.state.meta.settings;
  const cap = Math.round(Number(f.get('dailyCap')));
  if (!(cap >= 5 && cap <= 300)) return toast('하루 상한은 5~300 사이로 입력하세요');
  const dates = ['examDate', 'c1', 'c2', 'finaleStart'].map((k) => f.get(k));
  if (dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) return toast('날짜를 모두 입력하세요');
  app.state.meta.settings = {
    ...s, examDate: dates[0], dailyCap: cap, cycleDeadlines: { 1: dates[1], 2: dates[2] }, finaleStart: dates[3], plan: E.PLAN_VERSION,
  };
  app.state.meta.settingsUpdatedAt = Date.now();
  await save(['meta']);
  toast('저장했습니다');
  render();
});

// 유형 노트 검색: 입력 칸은 그대로 두고 목록만 다시 그린다
document.addEventListener('input', (ev) => {
  if (ev.target.id !== 'noteq') return;
  app.ui.notes.q = ev.target.value.trim();
  const box = $('#notelist');
  box.innerHTML = noteListHTML();
  math(box);
  document.querySelectorAll('#noteseg button').forEach((b) => b.classList.toggle('on', !app.ui.notes.q && b.dataset.s === app.ui.notes.subject));
});

document.addEventListener('change', async (ev) => {
  if (ev.target.id !== 'importFile') return;
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'elec-cbt' || !j.state) throw new Error('이 앱의 백업 파일이 아닙니다');
    if (!confirm(`${j.exportedAt} 백업으로 지금 기록을 바꿀까요?`)) return;
    app.state = E.normalizeState(j.state);
    await app.store.replaceAll(app.state);
    if (app.user) await app.store.flush(app.state);
    ensureToday();
    toast('복원했습니다');
    render();
  } catch (e) {
    toast('복원 실패: ' + e.message);
  }
});

function exportBackup() {
  const data = { app: 'elec-cbt', version: 1, exportedAt: new Date().toISOString(), state: app.state };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `전기기사CBT-기록-${app.today}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function uploadBank() {
  const uid = app.user.uid;
  const files = app.bankInfo.files.filter((f) => f.data);
  let imgs = 0;
  for (const f of files) {
    toast(`${f.name} 올리는 중…`);
    await app.cloud.putBank(uid, f.name, f.data);
    for (const q of f.data.questions || []) {
      for (const p of q.images || []) {
        const blob = await (await fetch('../data/' + p)).blob();
        const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
        await app.cloud.putImage(uid, p, dataUrl);
        imgs++;
      }
    }
  }
  toast(`문제 파일 ${files.length}개, 그림 ${imgs}개를 올렸습니다`);
}

boot().catch((e) => {
  console.error(e);
  $('#view').innerHTML = `<div class="card">시작 오류: ${esc(e.message)}</div>`;
});
