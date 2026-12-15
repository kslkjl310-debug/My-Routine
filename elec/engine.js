// 출제 엔진 (화면·저장소와 분리된 순수 함수). 브라우저와 Node 테스트에서 같이 쓴다.

export const SUBJECTS = ['EM', 'PW', 'MC', 'CC', 'KEC'];
export const SUBJECT_NAMES = {
  EM: '전기자기학', PW: '전력공학', MC: '전기기기', CC: '회로이론 및 제어공학', KEC: '전기설비기술기준',
};
// 1사이클 평일 집중 과목 (getUTCDay 기준: 1=월 … 5=금)
export const CYCLE1_ROUTINE = { 1: 'CC', 2: 'EM', 3: 'MC', 4: 'PW', 5: 'KEC' };

export const MAX_CYCLE = 2; // 2026-12-15 사용자 변경: 3사이클 → 2사이클 (마감 이후는 마무리 단계)
export const REVIEW_GAPS = [1, 4, 7]; // 복습 간격(일): 틀린 다음 날, 그 4일 뒤, 그 7일 뒤
export const PLAN_VERSION = 2;
export const DEFAULT_SETTINGS = {
  examDate: '2027-02-12',
  dailyCap: 80,
  cycleDeadlines: { 1: '2027-01-01', 2: '2027-01-25' },
  finaleStart: '2027-01-26',
  mockPerSubject: 20,
  plan: PLAN_VERSION,
};

const DAY_MS = 86400000;

// ---------- 날짜 (Asia/Seoul, 서머타임 없음 → +9시간 고정) ----------
export function todayKST(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
export function addDays(date, n) {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
}
export function diffDays(from, to) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS);
}
export function weekday(date) {
  return new Date(date + 'T00:00:00Z').getUTCDay(); // 0=일
}

// ---------- 난수 (날짜 등 문자열 시드 → 같은 날 같은 결과) ----------
export function seededRng(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function choiceOrder(q, rng) {
  const idx = q.choices.map((_, i) => i);
  return q.shuffle === false ? idx : shuffled(idx, rng);
}

// ---------- 상태 ----------
// cheatkeys: data/cheatkeys.json 내용({ EM: [{no, title, concept, rep, questionIds}], ... }) 또는 null.
// 치트키 순서: 과목마다 치트키 순서대로, 치트키 안에서는 대표 문제(rep)가 먼저, 그다음 같은 치트키 문제들.
// 치트키에 없는 문제는 그 과목의 뒤쪽에 유형(unit/type)별로 묶어 붙인다.
export function makeBank(questions, cheatkeys = null) {
  const byId = {};
  const list = [];
  for (const q of questions) {
    if (byId[q.id]) continue;
    byId[q.id] = q;
    list.push(q);
  }
  const bank = { list, byId, cheatkeys: cheatkeys || {}, rank: {}, ckOf: {} };
  for (const s of SUBJECTS) {
    let n = 0;
    const seen = new Set();
    for (const ck of bank.cheatkeys[s] || []) {
      const ids = [ck.rep, ...(ck.questionIds || [])].filter((id, i, a) => id && byId[id] && a.indexOf(id) === i && !seen.has(id));
      ids.forEach((id, i) => { seen.add(id); bank.rank[id] = n++; bank.ckOf[id] = { subject: s, no: ck.no, role: i === 0 ? 'rep' : 'type' }; });
    }
    const rest = list.filter((q) => q.subject === s && !seen.has(q.id));
    const groups = new Map();
    for (const q of rest) { const k = q.unit + '|' + q.type; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(q); }
    for (const g of groups.values()) for (const q of g) bank.rank[q.id] = n++;
  }
  return bank;
}

// 출제 순서: 1사이클은 치트키 순서 그대로, 2사이클은 과목 안에서 섞는다(고정된 난수라 날마다 같은 순서).
function orderIndex(bank, cycle) {
  bank._ord ||= {};
  if (!bank._ord[cycle]) {
    const idx = {};
    for (const s of SUBJECTS) {
      const ids = bank.list.filter((q) => q.subject === s).sort((a, b) => bank.rank[a.id] - bank.rank[b.id]).map((q) => q.id);
      const ord = cycle >= 2 ? shuffled(ids, seededRng('cycle' + cycle + ':' + s)) : ids;
      ord.forEach((id, i) => { idx[id] = i; });
    }
    bank._ord[cycle] = idx;
  }
  return bank._ord[cycle];
}

export function newState() {
  return {
    meta: {
      settings: structuredClone(DEFAULT_SETTINGS),
      settingsUpdatedAt: 0,
      cycle: 1,
      cycleStartedOn: null,
      cycleUpdatedAt: 0,
    },
    progress: {},
    days: {},
    mocks: {},
  };
}

// 저장된 상태에 빠진 키를 기본값으로 채운다 (버전 업 대비)
export function normalizeState(s) {
  const base = newState();
  if (!s) return base;
  const meta = { ...base.meta, ...(s.meta || {}) };
  const savedPlan = (meta.settings || {}).plan;
  meta.settings = { ...DEFAULT_SETTINGS, ...(meta.settings || {}) };
  meta.settings.cycleDeadlines = { ...DEFAULT_SETTINGS.cycleDeadlines, ...(meta.settings.cycleDeadlines || {}) };
  // 2026-12-15 개편: 예전 저장본(3사이클)은 새 일정(2사이클)으로 옮긴다
  if (!(savedPlan >= PLAN_VERSION)) {
    meta.settings.cycleDeadlines = { ...DEFAULT_SETTINGS.cycleDeadlines };
    meta.settings.finaleStart = DEFAULT_SETTINGS.finaleStart;
    meta.settings.plan = PLAN_VERSION;
    meta.settingsUpdatedAt = Date.now();
  }
  return { meta, progress: s.progress || {}, days: s.days || {}, mocks: s.mocks || {} };
}

export const isActive = (p) => !!(p && p.review);

export function eligibleList(bank, cycle) {
  return bank.list.filter((q) => q.status === 'ok' && (!q.variantOf || cycle >= 2));
}

export function activeReviews(state, bank) {
  return bank.list
    .filter((q) => q.status === 'ok' && isActive(state.progress[q.id]))
    .sort((a, b) => {
      const da = state.progress[a.id].review.due, db = state.progress[b.id].review.due;
      return da < db ? -1 : da > db ? 1 : 0;
    });
}

// 복습 할당량: 오늘 세트와 별개로, 복습일이 된(또는 지난) 오답을 취약 먼저, 그다음 오래 밀린 순으로 돌려준다.
// 취약 = 오답이 2회 이상이거나 찍은 적이 있는 문제.
export const isWeak = (p) => !!(p && p.review && ((p.wrong || 0) >= 2 || (p.guessed || 0) > 0));
export function reviewQueue(state, bank, today) {
  const rows = activeReviews(state, bank).map((q) => {
    const p = state.progress[q.id];
    return { q, p, due: p.review.due, stage: p.review.stage, weak: isWeak(p), isDue: p.review.due <= today, late: Math.max(0, diffDays(p.review.due, today)) };
  });
  const due = rows.filter((r) => r.isDue).sort((a, b) => (b.weak - a.weak) || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const upcoming = rows.filter((r) => !r.isDue).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return { due, upcoming, weakCount: due.filter((r) => r.weak).length, total: rows.length };
}

export function phaseOf(state, today) {
  return state.meta.cycle > MAX_CYCLE || today >= state.meta.settings.finaleStart ? 'finale' : 'cycle';
}

// ---------- 통계 ----------
export function subjectStats(bank, progress) {
  const st = {};
  for (const s of SUBJECTS) st[s] = { attempts: 0, correct: 0, acc: null };
  for (const q of bank.list) {
    const p = progress[q.id];
    if (!p || !st[q.subject]) continue;
    st[q.subject].attempts += p.attempts || 0;
    st[q.subject].correct += p.correct || 0;
  }
  for (const s of SUBJECTS) if (st[s].attempts) st[s].acc = st[s].correct / st[s].attempts;
  return st;
}

export function typeStats(bank, progress) {
  const st = {};
  for (const q of bank.list) {
    const k = q.subject + '|' + q.type;
    const t = (st[k] ||= { subject: q.subject, type: q.type, questions: 0, freq: 0, attempts: 0, correct: 0, acc: null });
    t.questions++;
    t.freq += (q.sources || []).length || 1;
    const p = progress[q.id];
    if (p) { t.attempts += p.attempts || 0; t.correct += p.correct || 0; }
  }
  for (const t of Object.values(st)) if (t.attempts) t.acc = t.correct / t.attempts;
  return st;
}

export function roundCount(bank) {
  const r = new Set();
  for (const q of bank.list) for (const s of q.sources || []) if (s !== 'sample') r.add(s);
  return r.size;
}

// 약점 판단용 정답률: 5회 미만 풀었으면 판단 보류(null)
function weakAcc(st, s) {
  return st[s].attempts >= 5 ? st[s].acc : null;
}
const accKey = (st, s) => weakAcc(st, s) ?? 0.5;

// ---------- 새 문제 풀 ----------
function newPools(state, bank, cycle) {
  const ord = orderIndex(bank, cycle);
  const pools = {};
  for (const s of SUBJECTS) pools[s] = [];
  for (const q of eligibleList(bank, cycle)) {
    const p = state.progress[q.id];
    if (p && (p.seen >= cycle || isActive(p))) continue;
    if (pools[q.subject]) pools[q.subject].push(q);
  }
  for (const s of SUBJECTS) pools[s].sort((x, y) => ord[x.id] - ord[y.id]);
  return pools;
}

// 정답률 낮은 순 (같으면 남은 새 문제가 많은 순)
function weakOrder(st, pools) {
  return [...SUBJECTS].sort(
    (a, b) => accKey(st, a) - accKey(st, b) || pools[b].length - pools[a].length || SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b),
  );
}

export function planOf(state, bank, today) {
  if (phaseOf(state, today) === 'finale') return { mode: 'finale', focus: null };
  const c = state.meta.cycle;
  const wd = weekday(today);
  if (c === 1 && CYCLE1_ROUTINE[wd]) return { mode: 'single', focus: CYCLE1_ROUTINE[wd] };
  if (c === 1) {
    const st = subjectStats(bank, state.progress);
    const pools = newPools(state, bank, c);
    const withNew = weakOrder(st, pools).filter((s) => pools[s].length);
    return { mode: 'single', focus: withNew[0] || weakOrder(st, pools)[0], weakest: true };
  }
  return { mode: 'balanced', focus: null };
}

// 2사이클: 과목당 기본(cap/5=16), 정답률 40% 미만은 1.5배(24)까지. 총량은 cap.
export function balancedQuotas(cap, st) {
  const base = Math.floor(cap / 5);
  const weakMax = Math.round(base * 1.5);
  const minQ = Math.floor(base / 2);
  const quota = {};
  for (const s of SUBJECTS) {
    const a = weakAcc(st, s);
    quota[s] = a !== null && a < 0.4 ? weakMax : base;
  }
  const strong = [...SUBJECTS].sort((a, b) => accKey(st, b) - accKey(st, a));
  let total = SUBJECTS.reduce((n, s) => n + quota[s], 0);
  for (let guard = 0; total > cap && guard < 10000; guard++) {
    const s = strong.find((x) => quota[x] > minQ && quota[x] <= base) || strong.find((x) => quota[x] > minQ);
    if (!s) break;
    quota[s]--; total--;
  }
  const weak = [...strong].reverse();
  for (let i = 0; total < cap; i++) { quota[weak[i % 5]]++; total++; }
  return quota;
}

// ---------- 하루 세트 ----------
export function buildDay(state, bank, today, now = Date.now(), capOverride = null) {
  const set = state.meta.settings;
  const cap = capOverride ?? Math.max(1, Math.floor(set.dailyCap) || 80);
  const cycle = state.meta.cycle;
  const plan = planOf(state, bank, today);
  const rng = seededRng('day:' + today);
  const st = subjectStats(bank, state.progress);
  const items = [];
  const push = (q, kind) => items.push({ qid: q.id, kind, order: choiceOrder(q, rng), ans: null });
  const active = activeReviews(state, bank);

  if (plan.mode === 'finale') {
    // 마무리: 남은 오답만, 복습일 이른 순 (아직 날짜가 안 된 것도 당겨서)
    active.slice(0, cap).forEach((q) => push(q, 'review'));
  } else {
    // 오늘 할당량 = 새 문제만 (복습은 reviewQueue로 따로 푼다)
    let slots = cap;
    const pools = newPools(state, bank, cycle);
    const take = (s, n) => {
      const got = pools[s].splice(0, Math.max(0, Math.min(n, slots)));
      got.forEach((q) => push(q, 'new'));
      slots -= got.length;
    };
    if (plan.mode === 'single') {
      take(plan.focus, slots);
      for (const s of weakOrder(st, pools)) take(s, slots); // 집중 과목이 바닥나면 약한 과목부터
    } else {
      const quota = balancedQuotas(cap, st);
      const need = {};
      for (const s of SUBJECTS) need[s] = Math.min(pools[s].length, quota[s]);
      const strong = [...SUBJECTS].sort((a, b) => accKey(st, b) - accKey(st, a));
      let n = SUBJECTS.reduce((x, s) => x + need[s], 0);
      while (n > slots) { const s = strong.find((x) => need[x] > 0); need[s]--; n--; }
      const weak = [...strong].reverse();
      while (n < slots) {
        const s = weak.find((x) => pools[x].length > need[x]);
        if (!s) break;
        need[s]++; n++;
      }
      for (const s of SUBJECTS) take(s, need[s]);
    }
  }

  return { date: today, cycle, mode: plan.mode, focus: plan.focus, items, createdAt: now };
}

export function getOrCreateDay(state, bank, today, now = Date.now()) {
  if (!state.days[today]) {
    state.days[today] = buildDay(state, bank, today, now);
    return { day: state.days[today], created: true };
  }
  return { day: state.days[today], created: false };
}

// 설정(하루 상한 등)을 바꾼 뒤 오늘 세트의 안 푼 문제만 다시 뽑는다. 이미 푼 문제는 그대로 둔다.
export function rebuildDay(state, bank, today, now = Date.now()) {
  const old = state.days[today];
  const answered = old ? old.items.filter((i) => i.ans) : [];
  const cap = Math.max(1, Math.floor(state.meta.settings.dailyCap) || 80);
  const fresh = buildDay(state, bank, today, now, Math.max(0, cap - answered.length));
  if (fresh.mode === 'mock' || fresh.mode === 'finale') fresh.items = fresh.items.filter((i) => !answered.some((a) => a.qid === i.qid));
  state.days[today] = { ...fresh, items: [...answered, ...fresh.items], createdAt: old?.createdAt ?? now, rev: (old?.rev || 0) + 1 };
  return state.days[today];
}

// 문제은행에서 뺀 연습용 샘플(id가 S- 로 시작)이 오늘 세트에 남아 있으면 지우고 실제 문제로 채운다.
// 다른 문제는 문제은행을 덜 불러온 경우일 수 있으므로 건드리지 않는다.
export function dropRetired(state, bank, today, now = Date.now()) {
  const day = state.days[today];
  if (!day) return false;
  const keep = day.items.filter((i) => !(i.qid.startsWith('S-') && !bank.byId[i.qid]));
  if (keep.length === day.items.length) return false;
  day.items = keep;
  rebuildDay(state, bank, today, now);
  return true;
}

// ---------- 채점 ----------
export function applyAnswer(state, bank, qid, correct, guessed, kind, today, now = Date.now()) {
  const p = (state.progress[qid] ||= { seen: 0, attempts: 0, correct: 0, wrong: 0, review: null, graduated: 0, last: null, updatedAt: 0 });
  const ok = !!correct && !guessed;
  p.attempts++;
  if (ok) p.correct++; else p.wrong++;
  if (guessed) p.guessed = (p.guessed || 0) + 1;
  // 모의고사는 정답률·오답에만 반영하고 사이클 진도(새 문제 소진)에는 넣지 않는다
  if (kind !== 'mock') p.seen = Math.max(p.seen || 0, state.meta.cycle);
  p.last = today;
  let event = null;
  if (!ok) {
    p.review = { stage: 0, due: addDays(today, REVIEW_GAPS[0]) };
    event = 'wrong';
  } else if (p.review && kind === 'review') {
    if (p.review.stage >= REVIEW_GAPS.length - 1) {
      p.review = null;
      p.graduated = (p.graduated || 0) + 1;
      event = 'graduated';
    } else {
      const stage = p.review.stage + 1;
      p.review = { stage, due: addDays(today, REVIEW_GAPS[stage]) };
      event = 'advanced';
    }
  }
  p.updatedAt = now;
  const cycleChanged = checkCycle(state, bank, today, now);
  return { ok, event, cycleChanged, review: p.review };
}

export function answerItem(state, bank, today, index, choice, guessed, now = Date.now()) {
  const day = state.days[today];
  const it = day?.items[index];
  if (!it || it.ans) return null;
  const q = bank.byId[it.qid];
  const correct = choice === q.answer;
  it.ans = { choice, correct, guessed: !!guessed, at: now };
  return { correct, ...applyAnswer(state, bank, it.qid, correct, guessed, it.kind, today, now) };
}

// 연습 풀이(유형 노트·오답노트·같은 유형 더 풀기)도 오늘 세트에 반영한다.
// - 오늘 세트에 안 푼 상태로 들어 있는 문제: 그 칸에 답안을 기록한다.
// - 세트에 없는 이번 사이클 새 문제: 안 푼 새 문제 칸과 맞바꿔 기록한다 (총량 유지). 마무리 단계에서는 복습 칸과 맞바꾼다.
// - 복습할 오답(복습 할당량)은 오늘 세트와 별개다. 복습일이 된 것을 맞히면 1·4·7일 단계가 오른다.
// - 복습 단계는 복습일이 된 오답만 오른다 (같은 날 반복 풀이로 졸업하는 것을 막는다). 틀리면 언제나 단계 0.
// - 이미 오늘 세트에서 푼 문제는 세트에 넣지 않고 오답·정답률에만 반영한다.
export function answerPractice(state, bank, today, qid, choice, guessed, order, now = Date.now()) {
  const q = bank.byId[qid];
  const correct = choice === q.answer;
  const p = state.progress[qid];
  const day = state.days[today];
  const dueReview = !!(p?.review && p.review.due <= today);
  const isNew = !(p && ((p.seen || 0) >= state.meta.cycle || p.review));
  const kind = dueReview ? 'review' : isNew ? 'new' : 'practice';
  if (day && (kind === 'new' || (kind === 'review' && day.mode === 'finale'))) {
    let idx = day.items.findIndex((i) => i.qid === qid);
    if (idx >= 0 && day.items[idx].ans) idx = -2; // 오늘 이미 푼 문제
    else if (idx < 0 && kind !== 'practice') {
      const slot = day.items.findIndex((i) => !i.ans && i.kind === kind);
      if (slot >= 0) {
        day.items[slot] = { qid, kind, order: order || day.items[slot].order, ans: null };
        day.rev = (day.rev || 0) + 1; // 맞바꾼 세트가 동기화에서 이기도록
        idx = slot;
      }
    }
    if (idx >= 0) {
      return { ...answerItem(state, bank, today, idx, choice, guessed, now), counted: true };
    }
  }
  return { correct, ...applyAnswer(state, bank, qid, correct, guessed, dueReview ? 'review' : 'practice', today, now), counted: false };
}

// 사이클 안의 출제 가능 문제를 모두 봤으면(또는 복습 중이면) 다음 사이클
export function checkCycle(state, bank, today, now = Date.now()) {
  const c = state.meta.cycle;
  if (c > MAX_CYCLE) return false;
  const el = eligibleList(bank, c);
  if (!el.length) return false;
  const done = el.every((q) => {
    const p = state.progress[q.id];
    return p && (p.seen >= c || isActive(p));
  });
  if (!done) return false;
  state.meta.cycle = c + 1;
  state.meta.cycleStartedOn = today;
  state.meta.cycleUpdatedAt = now;
  return true;
}

// ---------- 진도 계산 ----------
export function pace(state, bank, today) {
  const set = state.meta.settings;
  const c = state.meta.cycle;
  const cap = set.dailyCap;
  const active = activeReviews(state, bank);
  const dueToday = active.filter((q) => state.progress[q.id].review.due <= today).length;
  const base = { cycle: c, cap, activeReviews: active.length, dueToday, examDaysLeft: diffDays(today, set.examDate) };
  if (phaseOf(state, today) === 'finale') return { ...base, phase: 'finale', goalReached: active.length === 0 && c > MAX_CYCLE };

  const st = subjectStats(bank, state.progress);
  const pools = newPools(state, bank, c);
  // 오늘 이미 푼 새 문제는 '오늘 몫'에 포함해서 계산
  const doneTodayNew = (state.days[today]?.items || []).filter((i) => i.kind === 'new' && i.ans).length;
  const remainingNew = SUBJECTS.reduce((n, s) => n + pools[s].length, 0);
  const deadline = set.cycleDeadlines[c];
  const daysLeft = diffDays(today, deadline) + 1;
  const needNew = daysLeft > 0 ? Math.ceil((remainingNew + doneTodayNew) / daysLeft) : remainingNew + doneTodayNew;

  let futureTotal = remainingNew + doneTodayNew;
  for (let k = c + 1; k <= MAX_CYCLE; k++) futureTotal += eligibleList(bank, k).length;
  const lastDeadline = set.cycleDeadlines[MAX_CYCLE];
  const daysToLast = diffDays(today, lastDeadline) + 1;
  const needOverall = daysToLast > 0 ? Math.ceil(futureTotal / daysToLast) : futureTotal;

  const needToday = needNew; // 복습은 오늘 할당량과 따로 센다
  return {
    ...base,
    phase: 'cycle',
    deadline,
    daysLeft,
    remainingNew,
    needNew,
    needOverall,
    daysToLast,
    overdue: daysLeft <= 0,
    behind: daysLeft <= 0 || needToday > cap,
    recommendedCap: Math.max(cap, needToday),
  };
}

// ---------- 실전 모의고사 ----------
export function buildMock(state, bank, id, now = Date.now()) {
  const rng = seededRng('mock:' + id);
  const per = state.meta.settings.mockPerSubject || 20;
  const items = [];
  for (const s of SUBJECTS) {
    const pool = eligibleList(bank, state.meta.cycle).filter((q) => q.subject === s);
    for (const q of shuffled(pool, rng).slice(0, per)) items.push({ qid: q.id, order: choiceOrder(q, rng), choice: null, guessed: false });
  }
  return { id, createdAt: now, updatedAt: now, items, submitted: false, result: null };
}

export function gradeItems(items, bank) {
  const by = {};
  for (const s of SUBJECTS) by[s] = { n: 0, correct: 0, score: null };
  for (const it of items) {
    const q = bank.byId[it.qid];
    if (!q) continue;
    by[q.subject].n++;
    if (it.choice === q.answer && !it.guessed) by[q.subject].correct++;
  }
  const scored = SUBJECTS.filter((s) => by[s].n);
  for (const s of scored) by[s].score = Math.round((by[s].correct / by[s].n) * 100);
  const avg = scored.length ? Math.round(scored.reduce((x, s) => x + by[s].score, 0) / scored.length * 10) / 10 : 0;
  const failed = scored.filter((s) => by[s].score < 40);
  return { bySubject: by, avg, failed, pass: scored.length === 5 && failed.length === 0 && avg >= 60 };
}

export function submitMock(state, bank, id, today, now = Date.now()) {
  const m = state.mocks[id];
  if (!m || m.submitted) return m?.result;
  for (const it of m.items) {
    const q = bank.byId[it.qid];
    if (!q) continue;
    applyAnswer(state, bank, it.qid, it.choice === q.answer, it.guessed, 'mock', today, now);
  }
  m.result = gradeItems(m.items, bank);
  m.submitted = true;
  m.updatedAt = now;
  return m.result;
}

// ---------- 동기화 병합 (PC·휴대폰) ----------
export function mergeProgress(a = {}, b = {}) {
  const out = { ...a };
  for (const k of Object.keys(b)) if (!out[k] || (b[k].updatedAt || 0) > (out[k].updatedAt || 0)) out[k] = b[k];
  return out;
}
export function mergeMeta(a, b) {
  if (!a) return b;
  if (!b) return a;
  const out = { ...a };
  if ((b.settingsUpdatedAt || 0) > (a.settingsUpdatedAt || 0)) {
    out.settings = b.settings;
    out.settingsUpdatedAt = b.settingsUpdatedAt;
  }
  if ((b.cycle || 1) > (a.cycle || 1)) {
    out.cycle = b.cycle;
    out.cycleStartedOn = b.cycleStartedOn;
    out.cycleUpdatedAt = b.cycleUpdatedAt;
  }
  return out;
}
// 같은 날 두 기기에서 각각 세트를 만들었으면 먼저 만든 세트를 쓰고, 풀이 기록은 합친다
export function mergeDay(a, b) {
  if (!a) return b;
  if (!b) return a;
  const ra = a.rev || 0, rb = b.rev || 0;
  const aFirst = ra !== rb ? ra > rb : (a.createdAt || 0) <= (b.createdAt || 0);
  const [base, other] = aFirst ? [a, b] : [b, a];
  const res = structuredClone(base);
  const o = new Map(other.items.map((i) => [i.qid, i]));
  for (const it of res.items) if (!it.ans && o.get(it.qid)?.ans) it.ans = o.get(it.qid).ans;
  return res;
}
export function mergeMock(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
}
