/* OPIc 통합 화면 — 오늘 · 15문 모의고사 · 표현 복습 (opic.html에 붙어서 동작)
   - 오늘: 한 화면에서 오늘 할 일(모의고사, 복습, 문장 퀴즈)과 AI 남은 횟수를 보여 줘요.
   - 15문 모의고사: opic-bank.js의 직접 만든 질문으로 시험처럼 15문항을 풀고, 답마다 Claude 피드백을 받아요(허브 안에서만).
   - 표현 복습: 답답노트와 같은 저장소(data/users/{uid}/dapdap/items)를 쓰는 간격 반복 복습이에요. 피드백의 표현을 "담기"로 넣으면 답답노트에도 그대로 보여요.
   Claude는 서버 함수가 키를 갖고 대신 부르고, 하루 호출 수와 월 예산으로 막아 둬요(연 $5 안쪽). */
(function () {
  "use strict";
  var B = window.OPIC_BANK || { intro: [], survey: [], surprise: [], role: [], adv: [] };
  var EXAM_KEY = "opic-exam-v1", TARGET = "IM3-IH";
  var p2 = function (n) { return String(n).padStart(2, "0"); };
  var ymd = function (d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); };
  var today = function () { return ymd(new Date()); };
  var plus = function (n) { var d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
  var esc = function (t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var el = function (id) { return document.getElementById(id); };
  var wc = function (t) { return (t || "").trim().split(/\s+/).filter(Boolean).length; };
  var st = window.localStorage;

  /* ---------- 공통 상태 ---------- */
  var X = { sessions: [], cur: null, qi: 0, view: "home", busy: false, err: "", fbBusy: -1, quota: null, rec: null, loaded: false };
  var R = { items: [], iv: [1, 4, 7, 14, 30, 60], loaded: false, loading: false, cur: null, open: false, attempt: "", fb: "", fbBusy: false, msg: "", added: {} };

  var AI_ERR = {
    daily_limit: "오늘 쓸 수 있는 AI 횟수를 다 썼어요. 답은 저장해 뒀어요. 내일 다시 받을 수 있어요.",
    budget_limit: "이번 달 AI 예산을 다 썼어요. 답은 저장해 뒀어요. 다음 달에 다시 열려요.",
    session_expired: "로그인이 풀렸어요. 허브에서 다시 로그인해 주세요.",
    not_granted: "이 계정은 AI를 쓸 수 없어요.",
    rate_limited: "요청이 몰렸어요. 잠시 뒤 다시 눌러 주세요.",
    invalid_argument: "답이 비었거나 너무 길어요(3000자까지).",
    refused: "이 내용에는 답하지 못했어요.",
    not_configured: "서버 설정이 아직 끝나지 않았어요.",
    unavailable: "서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요."
  };
  var aiMsg = function (e) { return AI_ERR[e && e.code] || "AI를 부르지 못했어요. 잠시 뒤 다시 시도해 주세요."; };
  var uid = function () { try { return typeof dbProfile !== "undefined" && dbProfile ? dbProfile.path.split("/")[2] : null; } catch (e) { return null; } };
  var hasAI = function () { return typeof capSample !== "undefined" && !!capSample; };
  var hasDb = function () { return typeof capDb !== "undefined" && !!capDb && !!uid(); };
  var setQuota = function (q) { if (q && typeof q.dayLeft === "number") X.quota = q; };
  var quotaText = function () {
    var q = X.quota; if (!q) return hasAI() ? "AI 남은 횟수는 첫 호출 뒤에 보여요" : "";
    return "오늘 AI " + q.dayLeft + "회 남음 · 이번 달 예산 " + q.monthPct + "% 사용";
  };
  function refreshQuota() {
    if (!hasAI()) return Promise.resolve();
    return capSample.quota().then(function (r) { setQuota(r && r.quota); }, function () {});
  }

  /* ---------- 스타일 ---------- */
  var css = document.createElement("style");
  css.textContent = [
    "nav{flex-wrap:nowrap!important;overflow-x:auto;white-space:nowrap;-webkit-overflow-scrolling:touch;scrollbar-width:none}nav::-webkit-scrollbar{display:none}nav button{flex:none}",
    ".ox-hero{display:flex;flex-direction:column;gap:10px}",
    ".ox-big{font-size:22px;font-weight:700;margin:2px 0}.ox-sub{font-size:13px;color:var(--text-secondary)}",
    ".ox-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}",
    ".ox-tile{border:1px solid var(--border,#d9dde3);border-radius:12px;padding:12px;background:var(--page);cursor:pointer;text-align:left;font:inherit;color:inherit}",
    ".ox-tile b{display:block;font-size:24px;margin:4px 0}.ox-tile.done{border-color:var(--good)}",
    ".ox-bar{height:8px;border-radius:5px;background:var(--series-1-soft);overflow:hidden}.ox-bar i{display:block;height:100%;background:var(--series-1)}",
    ".ox-q{font-size:17px;line-height:1.6;margin:8px 0;padding:12px 14px;border-radius:10px;background:var(--page);border-left:3px solid var(--series-1)}",
    ".ox-tip{font-size:13px;color:var(--text-secondary);margin:4px 0}",
    ".ox-ans{min-height:150px;font-size:15px;line-height:1.55}",
    ".ox-err{color:var(--critical);font-size:13px;margin:6px 0}.ox-ok{color:var(--good-text);font-size:13px}",
    ".ox-fb h4{margin:12px 0 4px;font-size:13px;color:var(--text-secondary)}",
    ".ox-fix{font-size:14px;margin:6px 0;padding:8px 10px;border-radius:8px;background:var(--page)}",
    ".ox-fix s{color:var(--critical)}.ox-fix b{color:var(--good-text)}",
    ".ox-grade{display:inline-block;padding:2px 10px;border-radius:99px;background:var(--series-1);color:#fff;font-weight:700;font-size:13px}",
    ".ox-row{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:9px 0;border-bottom:1px solid var(--border,#e4e7ec);font-size:14px}",
    ".ox-row:last-child{border-bottom:0}",
    ".ox-up{display:flex;gap:8px;align-items:flex-start;justify-content:space-between;margin:6px 0;padding:8px 10px;border-radius:8px;background:var(--page)}",
    ".ox-big-ko{font-size:26px;font-weight:700;line-height:1.4;margin:10px 0}.ox-en{font-size:22px;font-weight:700;line-height:1.4;margin:8px 0;color:var(--series-1)}",
    ".ox-grades{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}",
    "details.ox-d{border-top:1px solid var(--border,#e4e7ec);padding:8px 0}details.ox-d summary{cursor:pointer;font-weight:600;font-size:14px}"
  ].join("\n");
  document.head.appendChild(css);

  /* ---------- 모의고사 문제 만들기(직접 만든 질문은행에서 고름) ---------- */
  var ROLE_TIPS = {
    "자기소개": "이름·사는 곳·하는 일·취미를 순서대로. 마지막에 한 문장으로 마무리해요.",
    "경험·습관": "얼마나 자주·어디서·누구와를 말하고, 좋아하는 이유를 한 문장 덧붙여요.",
    "묘사": "눈에 보이는 것 → 느낌 → 내가 거기서 하는 일 순서로 구체적으로 말해요.",
    "경험담": "언제·어디서·무슨 일이 있었는지, 어떻게 끝났는지, 느낀 점으로 마무리해요.",
    "정보 묻기": "의문문 3~4개를 순서대로: 'Could you tell me...?', 'How much is...?', 'Do I need to...?'",
    "문제 해결": "문제를 먼저 설명하고, 'One option is..., Another option is...'로 대안 2~3개를 말해요.",
    "비슷한 경험": "롤플레이를 벗어나 내 이야기로. 과거 시제로 처음-중간-끝을 말해요.",
    "과거와 현재 비교": "'In the past..., but now...' 구조로 변화와 이유, 내 생각을 말해요.",
    "의견(이슈)": "내 입장을 먼저 말하고, 이유 2개와 예시를 붙인 뒤 해결 아이디어로 마무리해요."
  };
  function buildSlots(seed) {
    var pick = function (arr, n) { return arr[((n % arr.length) + arr.length) % arr.length]; };
    var sv = B.survey, a = pick(sv, seed * 2), b = pick(sv, seed * 2 + 1), c = pick(B.surprise, seed), r = pick(B.role, seed), ad = pick(B.adv, seed);
    var slots = [], n = 0;
    var add = function (set, label, topicKo, role, q) { slots.push({ n: ++n, set: set, label: label, topicKo: topicKo, role: role, tip: ROLE_TIPS[role] || "", q: q }); };
    add("intro", "자기소개", "자기소개", "자기소개", pick(B.intro, seed));
    ["경험·습관", "묘사", "경험담"].forEach(function (role, i) { add("s1", "세트 1", a.ko, role, a.qs[i]); });
    ["경험·습관", "묘사", "경험담"].forEach(function (role, i) { add("s2", "세트 2", b.ko, role, b.qs[i]); });
    ["경험·습관", "묘사", "경험담"].forEach(function (role, i) { add("s3", "세트 3 (돌발 주제)", c.ko, role, c.qs[i]); });
    ["정보 묻기", "문제 해결", "비슷한 경험"].forEach(function (role, i) { add("s4", "세트 4 (롤플레이)", r.ko, role, r.qs[i]); });
    ["과거와 현재 비교", "의견(이슈)"].forEach(function (role, i) { add("s5", "세트 5 (심화)", ad.ko, role, ad.qs[i]); });
    return slots;
  }

  /* ---------- 저장: 이 기기(localStorage) + 계정(data/users/{uid}/opic-exam/{id}) ---------- */
  function localLoad() { try { return JSON.parse(st.getItem(EXAM_KEY)) || []; } catch (e) { return []; } }
  function localSave() { try { st.setItem(EXAM_KEY, JSON.stringify(X.sessions.slice(0, 10))); } catch (e) {} }
  function saveSession(s) {
    s.upd = Date.now();
    var i = X.sessions.findIndex(function (x) { return x.id === s.id; });
    if (i >= 0) X.sessions[i] = s; else X.sessions.unshift(s);
    X.sessions.sort(function (a, b) { return (b.upd || 0) - (a.upd || 0); });
    localSave();
    if (hasDb()) {
      try { capDb.doc("data/users/" + uid() + "/opic-exam/" + s.id).set(s).catch(function () {}); } catch (e) {}
    }
  }
  function loadSessions() {
    X.sessions = localLoad();
    if (!hasDb()) { X.loaded = true; return Promise.resolve(); }
    return capDb.collection("data/users/" + uid() + "/opic-exam").get().then(function (snap) {
      var map = {}; X.sessions.forEach(function (s) { map[s.id] = s; });
      snap.docs.forEach(function (d) { var v = d.data(); if (v && v.id && (!map[v.id] || (v.upd || 0) > (map[v.id].upd || 0))) map[v.id] = v; });
      X.sessions = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return (b.upd || 0) - (a.upd || 0); }).slice(0, 30);
      localSave(); X.loaded = true;
    }, function () { X.loaded = true; });
  }
  var activeSession = function () { return X.sessions.find(function (s) { return !s.done; }) || null; };
  var doneCount = function () { return X.sessions.filter(function (s) { return s.done; }).length; };
  var doneToday = function () { return X.sessions.filter(function (s) { return s.done && s.date === today(); }).length; };

  /* ---------- 노트(답답노트 저장소)에 표현 담기 ---------- */
  function notePath() { return "data/users/" + uid() + "/dapdap/items"; }
  function addToNote(en, ko, ex, koOnly) {
    if (!hasDb()) return Promise.reject({ code: "nodb" });
    var key = String(en || "").toLowerCase().trim();
    if (!key && !koOnly) return Promise.reject({ code: "empty" });
    var go = function () {
      if (key ? R.items.some(function (x) { return String(x.en || "").toLowerCase().trim() === key; }) : R.items.some(function (x) { return String(x.ko || "").trim() === String(ko || "").trim(); })) return Promise.resolve("dup");
      var id = "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var x = { ko: String(ko || "").trim() || en, kind: wc(en) <= 3 ? "w" : "s", ipa: "", en: String(en || "").trim(), alt: String(ex || "").trim(), tip: "", step: 0, due: plus((R.iv && R.iv[0]) || 1), at: Date.now(), done: false, hist: [] };
      return capDb.collection(notePath()).doc(id).set(x).then(function () { R.items.push(Object.assign({ id: id }, x)); return "ok"; });
    };
    return (R.loaded ? Promise.resolve() : loadReview()).then(go);
  }

  /* ---------- 오늘 탭 ---------- */
  function renderToday() {
    var box = el("tab-today"); if (!box) return;
    var qzN = 0, qzG = 20; try { qzN = qzTodayCount(); qzG = QZ_GOAL; } catch (e) {}
    var act = activeSession(), n = act ? act.items.length : 0;
    var dueN = R.loaded ? R.items.filter(function (x) { return !x.done && x.due <= today(); }).length : null;
    var ex1 = doneToday() > 0;
    var html = '<div class="card ox-hero"><div class="ox-sub">' + today() + "</div><div class=\"ox-big\">오늘의 오픽 3가지</div>" +
      '<div class="ox-tiles">' +
      '<button class="ox-tile' + (ex1 ? " done" : "") + '" data-go="exam"><span class="ox-sub">15문 모의고사</span><b>' + (ex1 ? "완료 ✓" : act ? n + " / 15" : "0 / 15") + '</b><span class="ox-sub">' + (act ? "이어서 하기" : ex1 ? "한 번 더 하기" : "시작하기") + "</span></button>" +
      '<button class="ox-tile' + (dueN === 0 && R.items.length ? " done" : "") + '" data-go="review"><span class="ox-sub">표현 복습</span><b>' + (dueN == null ? (hasDb() ? "…" : "–") : dueN + "개") + '</b><span class="ox-sub">' + (dueN === 0 ? (R.items.length ? "오늘 몫 끝 ✓" : "담긴 표현이 아직 없어요") : "답답노트 표현") + "</span></button>" +
      '<button class="ox-tile' + (qzN >= qzG ? " done" : "") + '" data-go="quiz"><span class="ox-sub">문장 퀴즈</span><b>' + qzN + " / " + qzG + '</b><span class="ox-sub">문장</span></button>' +
      "</div>" +
      '<div class="ox-sub" id="ox-quota">' + esc(quotaText()) + "</div></div>";
    if (!hasDb()) html += '<div class="card"><div class="ox-sub">💡 허브에 로그인해서 열면 AI 피드백과 표현 복습, 폰·PC 동기화가 돼요. 지금은 이 기기에서 모의고사 연습만 할 수 있어요.</div></div>';
    var last = X.sessions.filter(function (s) { return s.done; }).slice(0, 3);
    if (last.length) {
      html += '<div class="card"><h2>최근 모의고사</h2>' + last.map(function (s) {
        var gs = s.items.map(function (i) { return i.fb && i.fb.grade; }).filter(Boolean);
        return '<div class="ox-row"><span>' + esc(s.date) + " · " + esc(s.slots[4] ? s.slots[4].topicKo : "") + "</span><span class=\"ox-sub\">" + (gs.length ? "AI 등급: " + esc(gs.join(" ")) : "피드백 없음") + "</span></div>";
      }).join("") + "</div>";
    }
    box.innerHTML = html;
    box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { gotoTab(b.dataset.go); }; });
    if (hasDb() && !R.loaded && !R.loading) loadReview().then(function () { if (curTab === "today") renderToday(); });
    if (hasAI() && !X.quota) refreshQuota().then(function () { var q = el("ox-quota"); if (q) q.textContent = quotaText(); });
  }

  /* ---------- 15문 모의고사 ---------- */
  function startExam() {
    var seed = doneCount();
    var s = { id: "x" + Date.now().toString(36), date: today(), seed: seed, slots: buildSlots(seed), items: [], done: false, upd: Date.now() };
    saveSession(s); X.cur = s; X.view = "run"; X.err = ""; renderExam();
  }
  function resumeExam(id) { X.cur = X.sessions.find(function (s) { return s.id === id; }); X.view = X.cur && X.cur.done ? "result" : "run"; X.err = ""; renderExam(); }
  function stopRec() { if (X.rec) { try { X.rec.stop(); } catch (e) {} } }

  function renderExam() {
    var box = el("tab-exam"); if (!box) return;
    if (X.view === "run" && X.cur) return renderRun(box);
    if (X.view === "result" && X.cur) return renderResult(box);
    if (X.view === "fb" && X.cur && X.cur.items.length) return renderFeedback(X.cur.items[X.cur.items.length - 1]);
    if (X.view === "fbwait" && X.cur) return renderFbWait();
    var act = activeSession();
    var html = '<div class="card"><h2>15문 모의고사</h2><div class="ox-sub">자기소개 1문항 + 선택주제 3세트(9문항) + 롤플레이 3문항 + 심화 2문항. 질문은 직접 만든 문제은행에서 고르고, 답을 낼 때마다 Claude가 피드백을 줘요.</div>' +
      '<div class="row" style="margin-top:10px">' + (act ? '<button class="btn primary" id="ox-resume">이어서 하기 (' + act.items.length + " / 15)</button><button class=\"btn\" id=\"ox-new\">새로 시작</button>" : '<button class="btn primary" id="ox-new">시험 시작</button>') + "</div>" +
      '<div class="ox-sub" style="margin-top:8px">' + esc(quotaText()) + (hasAI() ? "" : " · AI 피드백은 허브 안에서만 돼요") + "</div></div>";
    var list = X.sessions.filter(function (s) { return s.done; }).slice(0, 8);
    if (list.length) html += '<div class="card"><h2>지난 기록</h2>' + list.map(function (s) {
      var gs = s.items.map(function (i) { return i.fb && i.fb.grade; }).filter(Boolean);
      return '<div class="ox-row"><span>' + esc(s.date) + (gs.length ? " · " + esc(gs.join(" ")) : "") + '</span><button class="btn sm" data-open="' + s.id + '">보기</button></div>';
    }).join("") + "</div>";
    box.innerHTML = html;
    var r = el("ox-resume"); if (r) r.onclick = function () { resumeExam(act.id); };
    var nw = el("ox-new"); if (nw) nw.onclick = function () {
      if (act && !confirm("진행 중인 모의고사(" + act.items.length + "문항)를 버리고 새로 시작할까요?")) return;
      if (act) { act.done = true; act.abandoned = true; saveSession(act); }
      startExam();
    };
    box.querySelectorAll("[data-open]").forEach(function (b) { b.onclick = function () { resumeExam(b.dataset.open); }; });
    if (!X.loaded) loadSessions().then(function () { if (curTab === "exam" && X.view === "home") renderExam(); });
  }

  function renderRun(box) {
    var s = X.cur, i = s.items.length;
    if (i >= 15) { s.done = true; saveSession(s); X.view = "result"; return renderExam(); }
    var sl = s.slots[i], pct = Math.round(i / 15 * 100);
    box.innerHTML = '<div class="card"><div class="row" style="justify-content:space-between"><span class="pill">' + sl.n + " / 15 · " + esc(sl.label) + "</span><button class=\"btn sm danger\" id=\"ox-quit\">중단</button></div>" +
      '<div class="ox-bar" style="margin:10px 0"><i style="width:' + pct + '%"></i></div>' +
      '<div class="ox-sub">' + esc(sl.topicKo) + " · " + esc(sl.role) + "</div>" +
      '<div class="ox-q" id="ox-qtext">' + esc(sl.q) + '</div>' +
      '<div class="row"><button class="btn sm" id="ox-listen">🔊 질문 듣기</button><button class="btn sm" id="ox-mic">🎤 말로 입력</button><span class="ox-sub" id="ox-micmsg"></span></div>' +
      '<div class="ox-tip">💡 ' + esc(sl.tip) + "</div>" +
      '<textarea id="ox-ans" class="ox-ans" lang="en" placeholder="영어로 답해 보세요. 말로 입력하거나 직접 써도 돼요."></textarea>' +
      '<div class="ox-sub" id="ox-wc">0 단어</div>' +
      (X.err ? '<div class="ox-err">' + esc(X.err) + "</div>" : "") +
      '<div class="row" style="margin-top:8px">' + (hasAI() ? '<button class="btn primary" id="ox-submit"' + (X.busy ? " disabled" : "") + ">" + (X.busy ? "피드백 만드는 중…" : "제출하고 피드백 받기") + "</button>" : "") +
      '<button class="btn" id="ox-save"' + (X.busy ? " disabled" : "") + ">" + (hasAI() ? "AI 없이 저장" : "저장하고 다음 문제") + "</button></div>" +
      '<div class="ox-sub" style="margin-top:6px">' + esc(quotaText()) + "</div></div>";
    var ta = el("ox-ans");
    if (X.draft && X.draftN === sl.n) ta.value = X.draft;
    var upd = function () { el("ox-wc").textContent = wc(ta.value) + " 단어"; X.draft = ta.value; X.draftN = sl.n; };
    ta.oninput = upd; upd();
    el("ox-listen").onclick = function () { try { speak(sl.q, null, "exam"); } catch (e) {} };
    el("ox-quit").onclick = function () { stopRec(); X.view = "home"; renderExam(); };
    el("ox-mic").onclick = function () { toggleMic(ta, upd); };
    var sub = el("ox-submit"); if (sub) sub.onclick = function () { submit(true); };
    el("ox-save").onclick = function () { submit(false); };
  }

  function toggleMic(ta, upd) {
    var msg = el("ox-micmsg"), btn = el("ox-mic");
    if (X.rec) { stopRec(); return; }
    if (typeof SR === "undefined" || !SR || typeof makeRecognizer !== "function") { msg.textContent = "이 브라우저는 음성 입력을 지원하지 않아요(크롬 권장)."; return; }
    var base = ta.value.trim();
    var rec = makeRecognizer(function (fin, interim) { ta.value = (base ? base + " " : "") + fin + (interim ? " " + interim : ""); upd(); },
      function () { X.rec = null; btn.textContent = "🎤 말로 입력"; msg.textContent = ""; },
      function (err) { msg.textContent = err === "not-allowed" ? "마이크 권한이 막혀 있어요." : "음성 입력을 쓸 수 없어요."; });
    if (!rec) { msg.textContent = "음성 입력을 쓸 수 없어요."; return; }
    X.rec = rec; btn.textContent = "⏹ 끝내기"; msg.textContent = "듣는 중…"; rec.start();
  }

  function normFb(f) {
    f = f || {}; var arr = function (v) { return Array.isArray(v) ? v : []; };
    return {
      praise: String(f.praise || ""),
      grammar: arr(f.grammar).slice(0, 5).map(function (g) { return { wrong: String(g && g.wrong || ""), fixed: String(g && g.fixed || ""), why: String(g && g.why || "") }; }),
      upgrades: arr(f.upgrades).slice(0, 4).map(function (u) { return { expr: String(u && u.expr || ""), mean: String(u && u.mean || ""), ex: String(u && u.ex || "") }; }),
      flow: String(f.flow || ""), tip: String(f.tip || ""), grade: String(f.grade || "—"), next: String(f.next || "")
    };
  }
  function askFb(sl, answer) {
    return capSample.opicfb({ q: sl.q, a: answer, topic: sl.topicKo, role: sl.role, target: TARGET }).then(function (r) { setQuota(r && r._q); return normFb(r); });
  }

  function submit(withAI) {
    var ta = el("ox-ans"); if (!ta) return;
    var answer = ta.value.trim();
    if (!answer) { X.err = "답변을 먼저 입력해 주세요."; return renderExam(); }
    stopRec();
    var s = X.cur, sl = s.slots[s.items.length];
    var item = { n: sl.n, set: sl.set, topicKo: sl.topicKo, role: sl.role, q: sl.q, a: answer, words: wc(answer), fb: null, at: new Date().toISOString() };
    X.err = "";
    s.items.push(item); saveSession(s); X.draft = ""; // 답은 먼저 저장해서 AI가 실패해도 잃지 않아요
    if (!withAI || !hasAI()) { X.view = "run"; return renderExam(); }
    X.busy = true; X.view = "fbwait"; renderFbWait(item);
    askFb(sl, answer).then(function (fb) { item.fb = fb; saveSession(s); }, function (e) { X.err = aiMsg(e); if (e && e.quota) setQuota(e.quota); })
      .then(function () { X.busy = false; X.view = "fb"; renderFeedback(item); });
  }
  function renderFbWait(item) {
    el("tab-exam").innerHTML = '<div class="card"><div class="ox-big">피드백을 만들고 있어요…</div><div class="ox-sub">보통 3~8초 걸려요. 답은 이미 저장되어 있어요.</div></div>';
  }

  function upHtml(u, k) {
    return '<div class="ox-up"><div><b lang="en">' + esc(u.expr) + "</b> <span class=\"ox-sub\">" + esc(u.mean) + "</span><div class=\"ox-sub\" lang=\"en\">" + esc(u.ex) + "</div></div>" +
      (hasDb() ? '<button class="btn sm" data-note="' + k + '">📝 담기</button>' : "") + "</div>";
  }
  function fbHtml(it) {
    var f = it.fb; if (!f) return "";
    var h = '<div class="ox-fb"><span class="ox-grade">' + esc(f.grade) + "</span> <span class=\"ox-sub\">" + esc(f.next) + "</span>";
    if (f.praise) h += "<h4>👍 잘한 점</h4><div>" + esc(f.praise) + "</div>";
    if (f.grammar.length) h += "<h4>✏️ 고치면 좋은 문장</h4>" + f.grammar.map(function (g) { return '<div class="ox-fix"><s lang="en">' + esc(g.wrong) + '</s><br><b lang="en">' + esc(g.fixed) + '</b><div class="ox-sub">' + esc(g.why) + "</div></div>"; }).join("");
    if (f.upgrades.length) h += "<h4>✨ 이렇게 말하면 더 자연스러워요</h4>" + f.upgrades.map(function (u, k) { return upHtml(u, k); }).join("");
    if (f.flow) h += "<h4>🧭 구조·흐름</h4><div>" + esc(f.flow) + "</div>";
    if (f.tip) h += "<h4>🎯 다음엔 이렇게</h4><div>" + esc(f.tip) + "</div>";
    return h + "</div>";
  }
  function wireNotes(box, it) {
    box.querySelectorAll("[data-note]").forEach(function (b) {
      b.onclick = function () {
        var u = it.fb.upgrades[+b.dataset.note]; b.disabled = true; b.textContent = "담는 중…";
        addToNote(u.expr, u.mean, u.ex).then(function (r) { b.textContent = r === "dup" ? "이미 있어요" : "담았어요 ✓"; }, function () { b.disabled = false; b.textContent = "📝 담기"; });
      };
    });
  }
  function renderFeedback(it) {
    var s = X.cur, box = el("tab-exam"), last = s.items.length >= 15;
    box.innerHTML = '<div class="card"><div class="ox-sub">' + it.n + " / 15 · " + esc(it.topicKo) + '</div><div class="ox-q">' + esc(it.q) + '</div><div class="ox-sub">내 답 (' + it.words + ' 단어)</div><div lang="en" style="margin:4px 0 10px">' + esc(it.a) + "</div>" +
      (it.fb ? fbHtml(it) : '<div class="ox-err">' + esc(X.err || "피드백을 받지 못했어요.") + "</div>" + (hasAI() ? '<button class="btn sm" id="ox-retry">피드백 다시 받기</button>' : "")) +
      '<div class="row" style="margin-top:14px"><button class="btn primary" id="ox-next">' + (last ? "결과 보기" : "다음 문제 ▶") + "</button></div>" +
      '<div class="ox-sub" style="margin-top:6px">' + esc(quotaText()) + "</div></div>";
    if (it.fb) wireNotes(box, it);
    el("ox-next").onclick = function () { X.err = ""; X.view = last ? "result" : "run"; if (last) { s.done = true; saveSession(s); } renderExam(); };
    var rt = el("ox-retry"); if (rt) rt.onclick = function () { retryFb(it); };
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function retryFb(it, after) {
    var s = X.cur, sl = s.slots[it.n - 1]; X.err = ""; X.busy = true;
    if (el("tab-exam")) el("tab-exam").innerHTML = '<div class="card"><div class="ox-big">피드백을 만들고 있어요…</div></div>';
    askFb(sl, it.a).then(function (fb) { it.fb = fb; saveSession(s); }, function (e) { X.err = aiMsg(e); })
      .then(function () { X.busy = false; if (after) after(); else renderFeedback(it); });
  }

  function renderResult(box) {
    var s = X.cur;
    var gs = s.items.map(function (i) { return i.fb && i.fb.grade; }).filter(Boolean);
    var missing = s.items.filter(function (i) { return !i.fb; });
    var h = '<div class="card"><h2>' + (s.abandoned ? "중단한 기록" : "수고했어요! 모의고사 결과") + '</h2><div class="ox-sub">' + esc(s.date) + " · 답한 문항 " + s.items.length + " / 15</div>" +
      (gs.length ? '<div style="margin:8px 0">AI 등급: ' + gs.map(function (g) { return '<span class="ox-grade">' + esc(g) + "</span>"; }).join(" ") + "</div>" : "") +
      (missing.length && hasAI() ? '<div class="row"><button class="btn sm" id="ox-fillfb">피드백이 없는 ' + missing.length + "문항 받기</button><span class=\"ox-sub\">" + esc(quotaText()) + "</span></div><div class=\"ox-err\">" + esc(X.err) + "</div>" : "") + "</div>";
    h += '<div class="card">' + s.items.map(function (it, k) {
      return '<details class="ox-d"><summary>' + it.n + ". " + esc(it.topicKo) + " · " + esc(it.role) + (it.fb ? ' <span class="ox-grade">' + esc(it.fb.grade) + "</span>" : "") + '</summary><div class="ox-q">' + esc(it.q) + '</div><div class="ox-sub">내 답 (' + it.words + ' 단어)</div><div lang="en" style="margin:4px 0 8px">' + esc(it.a) + "</div>" + (it.fb ? fbHtml(it).replace(/data-note="(\d+)"/g, 'data-note="' + k + "-$1\"") : "") + "</details>";
    }).join("") + '</div><div class="row"><button class="btn primary" id="ox-again">새 모의고사</button><button class="btn" id="ox-home">목록으로</button></div>';
    box.innerHTML = h;
    box.querySelectorAll("[data-note]").forEach(function (b) {
      b.onclick = function () {
        var p = b.dataset.note.split("-"), u = s.items[+p[0]].fb.upgrades[+p[1]]; b.disabled = true; b.textContent = "담는 중…";
        addToNote(u.expr, u.mean, u.ex).then(function (r) { b.textContent = r === "dup" ? "이미 있어요" : "담았어요 ✓"; }, function () { b.disabled = false; b.textContent = "📝 담기"; });
      };
    });
    var ff = el("ox-fillfb"); if (ff) ff.onclick = function () {
      var next = function () { var it = s.items.find(function (i) { return !i.fb; }); if (!it || X.err) { renderResult(box); return; } retryFb(it, function () { X.view = "result"; if (X.err) { renderResult(el("tab-exam")); } else { var n2 = s.items.find(function (i) { return !i.fb; }); if (n2) next(); else renderResult(el("tab-exam")); } }); };
      next();
    };
    el("ox-again").onclick = function () { startExam(); };
    el("ox-home").onclick = function () { X.view = "home"; renderExam(); };
  }

  /* ---------- 표현 복습 (답답노트와 같은 저장소, 같은 간격 계산) ---------- */
  /* 복습한 개수를 바인더·습관 루틴으로 보고해요. 예전 답답노트와 같은 이름(dapdap)으로 이어서 쌓여요. */
  var sentRep = {};
  function reportReview() {
    if (typeof window.__hubReport !== "function" || !R.loaded) return;
    var t = today(), graded = R.items.filter(function (x) { return (x.hist || []).some(function (h) { return h.d === t; }); }).length;
    for (var n = 0; n < 14; n++) {
      var d = plus(n), wait = R.items.filter(function (x) { return !x.done && x.due <= d && !(x.hist || []).some(function (h) { return h.d === d; }); }).length;
      var r = { date: d, value: n ? 0 : graded, planKm: n ? wait : wait + graded, planKind: "답답노트 복습", as: "dapdap" }, k = r.value + "/" + r.planKm;
      if (sentRep[d] !== k) { sentRep[d] = k; window.__hubReport(r); }
    }
  }
  /* 영어가 비어 있는 노트에 Claude로 영어 표현을 만들어 채워요(답답노트의 "영어 만들기") */
  function makeEnglish(x) {
    return capSample.english(x.ko).then(function (r) {
      setQuota(r && r._q);
      if (!r || !r.en) throw { code: "invalid_json" };
      var f = { en: String(r.en), alt: String(r.alt || ""), tip: String(r.tip || ""), kind: r.kind === "w" ? "w" : "s" };
      f.ipa = f.kind === "w" ? String(r.ipa || "") : "";
      if (r.ko && (f.kind === "w" || !/[가-힣]/.test(x.ko))) f.ko = String(r.ko);
      return capDb.doc(notePath() + "/" + x.id).update(f).then(function () { Object.assign(x, f); });
    });
  }
  function loadReview() {
    if (!hasDb()) { R.loaded = true; return Promise.resolve(); }
    if (R.loading) return R.loading;
    R.loading = Promise.all([
      capDb.collection(notePath()).get().then(function (snap) { R.items = snap.docs.map(function (d) { var v = d.data() || {}; return Object.assign({ id: d.id }, v); }); }),
      capDb.doc("data/users/" + uid() + "/dapdap-settings").get().then(function (d) { var v = d.exists && d.data(); if (v && Array.isArray(v.iv) && v.iv.length) R.iv = v.iv; }, function () {})
    ]).then(function () { R.loaded = true; R.loading = false; }, function () { R.loaded = true; R.loading = false; R.msg = "노트를 불러오지 못했어요."; });
    R.loading.then(reportReview);
    return R.loading;
  }
  var dueList = function () { return R.items.filter(function (x) { return !x.done && x.due <= today(); }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : (a.at || 0) - (b.at || 0); }); };
  var gapFor = function (s) { return s === 0 ? R.iv[0] : R.iv[s] - R.iv[s - 1]; };
  var whenTxt = function (d) { var n = Math.round((new Date(d + "T00:00") - new Date(today() + "T00:00")) / 864e5); return n <= 0 ? "오늘" : n === 1 ? "내일" : n + "일 뒤"; };

  function grade(x, g) {
    var step = x.step | 0, done = false, d;
    if (g === 2) { step++; done = step >= R.iv.length; d = done ? today() : plus(gapFor(step)); } else { if (g === 0) step = 0; d = plus(1); }
    var hist = (x.hist || []).concat([{ d: today(), g: g }]).slice(-60);
    return capDb.doc(notePath() + "/" + x.id).update({ step: step, due: d, done: done, hist: hist }).then(function () {
      Object.assign(x, { step: step, due: d, done: done, hist: hist });
      R.msg = done ? "이제 내 표현이에요! 🎉" : whenTxt(d) + " 다시 물어볼게요.";
      R.cur = null; R.open = false; R.attempt = ""; R.fb = ""; reportReview();
    }, function () { R.msg = "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요."; });
  }

  function renderReviewSoon() { setTimeout(function () { if (curTab === "review") renderReview(); }, 700); }
  function paintList() {
    var box = el("rv-list"); if (!box) return;
    var q = String(R.q || "").toLowerCase().trim();
    var L = R.items.filter(function (x) { return !q || (String(x.ko || "") + " " + String(x.en || "")).toLowerCase().indexOf(q) >= 0; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, 80);
    box.innerHTML = L.length ? L.map(function (x) {
      return '<div class="ox-row"><div style="min-width:0"><div>' + esc(x.ko) + '</div><div class="ox-sub" lang="en">' + esc(x.en || "(영어 없음)") + " · " + (x.done ? "내 표현 ✓" : whenTxt(x.due) + " 복습") + '</div></div><span class="row" style="flex:none"><button class="btn sm" data-re="' + x.id + '">다시 외우기</button><button class="btn sm danger" data-del="' + x.id + '">삭제</button></span></div>';
    }).join("") : '<div class="ox-sub">없어요.</div>';
    box.querySelectorAll("[data-re]").forEach(function (b) { b.onclick = function () { var x = R.items.find(function (i) { return i.id === b.dataset.re; }); var due = plus(R.iv[0] || 1); capDb.doc(notePath() + "/" + x.id).update({ step: 0, due: due, done: false }).then(function () { Object.assign(x, { step: 0, due: due, done: false }); R.msg = "처음부터 다시 외워요."; reportReview(); renderReview(); }); }; });
    box.querySelectorAll("[data-del]").forEach(function (b) { b.onclick = function () { var x = R.items.find(function (i) { return i.id === b.dataset.del; }); if (!confirm("'" + (x.ko || x.en) + "' 노트를 지울까요? 되돌릴 수 없어요.")) return; capDb.doc(notePath() + "/" + x.id).delete().then(function () { R.items = R.items.filter(function (i) { return i.id !== x.id; }); if (R.cur === x.id) R.cur = null; R.msg = "지웠어요."; reportReview(); renderReview(); }); }; });
  }
  /* 표현 복습 = 원래 답답노트 화면 그대로(노트북 디자인, 권별 표지, 랜덤 테스트 등). 허브 안에서만 열려요. */
  function renderReview() {
    var box = el("tab-review"); if (!box) return;
    var embedded = window.parent !== window;
    if (!hasDb() || !embedded) return renderReviewLite();
    var fr = el("rv-frame");
    if (!fr) {
      box.innerHTML = '<iframe id="rv-frame" src="dapdap.html" title="답답노트" style="width:100%;border:0;border-radius:12px;display:block"></iframe>';
      fr = el("rv-frame"); window.__dapFrame = fr;
    }
    fr.style.height = Math.max(620, window.innerHeight - 70) + "px";
  }
  function renderReviewLite() {
    var box = el("tab-review"); if (!box) return;
    if (!hasDb()) { box.innerHTML = '<div class="card"><h2>표현 복습</h2><div class="ox-sub">허브에 로그인해서 열면 답답노트의 표현을 여기서 복습할 수 있어요. (모의고사 피드백의 표현도 📝 담기로 들어와요)</div></div>'; return; }
    if (!R.loaded) { box.innerHTML = '<div class="card"><div class="ox-sub">노트를 불러오는 중…</div></div>'; loadReview().then(function () { if (curTab === "review") renderReviewLite(); }); return; }
    var L = dueList(), x = L.find(function (i) { return i.id === R.cur; }) || L[0];
    if (x) R.cur = x.id;
    var total = R.items.filter(function (i) { return !i.done; }).length, mastered = R.items.filter(function (i) { return i.done; }).length;
    var h = '<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">표현 복습</h2><span class="ox-sub">오늘 ' + L.length + "개 · 배우는 중 " + total + "개 · 내 표현 " + mastered + "개</span></div>" +
      (R.msg ? '<div class="ox-ok" style="margin-top:6px">' + esc(R.msg) + "</div>" : "");
    if (!x) {
      var next = R.items.filter(function (i) { return !i.done; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; })[0];
      h += '<div class="ox-big" style="margin-top:12px">' + (R.items.length ? "오늘 복습할 표현이 없어요 🎉" : "아직 담긴 표현이 없어요") + "</div><div class=\"ox-sub\">" + (next ? "다음 복습은 " + whenTxt(next.due) + "이에요. " : "") + "모의고사 피드백의 📝 담기, 또는 아래에서 직접 추가해 보세요.</div>";
    } else {
      h += '<div class="ox-big-ko">' + esc(x.ko) + "</div>";
      if (!x.en) h += '<div class="ox-sub">아직 영어 표현이 없는 노트예요.</div><div class="row" style="margin-top:8px">' + (hasAI() ? '<button class="btn primary" id="rv-gen"' + (R.genBusy ? " disabled" : "") + ">" + (R.genBusy ? "만드는 중…" : "영어 만들기") + "</button>" : '<span class="ox-sub">AI는 허브 안에서만 쓸 수 있어요.</span>') + "</div>" + (R.genErr ? '<div class="ox-err">' + esc(R.genErr) + "</div>" : "");
      else if (!R.open) h += '<label class="ox-sub" for="rv-try">소리 내어 말해 보세요. 써 봐도 좋아요.</label><textarea id="rv-try" rows="2" lang="en">' + esc(R.attempt) + '</textarea><div class="row" style="margin-top:8px"><button class="btn primary" id="rv-open">정답 보기</button></div>';
      else {
        h += '<div class="ox-en" lang="en">' + esc(x.en) + '</div><div class="row"><button class="btn sm" id="rv-say">🔊 발음 듣기</button>' + (x.ipa ? '<span class="ox-sub">' + esc(x.ipa) + "</span>" : "") + "</div>" +
          (x.alt ? '<div class="ox-sub" style="margin-top:6px">' + (x.kind === "w" ? "예문" : "이렇게도 말해요") + ': <span lang="en">' + esc(x.alt) + "</span></div>" : "") + (x.tip ? '<div class="ox-sub">' + esc(x.tip) + "</div>" : "");
        if (R.attempt && hasAI()) h += '<div class="row" style="margin-top:8px"><button class="btn sm" id="rv-ai"' + (R.fbBusy ? " disabled" : "") + ">" + (R.fbBusy ? "보는 중…" : "AI에게 내 말 봐달라고 하기") + "</button></div>" + (R.fb ? '<div class="hint-box">' + esc(R.fb) + "</div>" : "");
        h += '<div class="ox-grades"><button class="btn" data-g="0">못 말했어요</button><button class="btn" data-g="1">헷갈렸어요</button><button class="btn primary" data-g="2">말했어요</button></div>';
      }
    }
    h += "</div>";
    h += '<div class="card"><h2>표현 직접 추가</h2><div class="row"><input id="rv-ko" placeholder="한국어 뜻" style="flex:1;min-width:120px"><input id="rv-en" placeholder="영어 표현 (비우면 AI가 만들어요)" lang="en" style="flex:1;min-width:120px"><button class="btn" id="rv-add">추가</button></div><div class="ox-sub" id="rv-addmsg"></div></div>';
    h += '<div class="card"><details class="ox-d" id="rv-all"' + (R.listOpen ? " open" : "") + '><summary>내 노트 전체 보기 (' + R.items.length + '개)</summary><input id="rv-q" placeholder="검색" value="' + esc(R.q || "") + '" style="margin:8px 0"><div id="rv-list"></div></details></div>';
    box.innerHTML = h;
    paintList();
    var det = el("rv-all"); det.ontoggle = function () { R.listOpen = det.open; };
    el("rv-q").oninput = function (e) { R.q = e.target.value; paintList(); };
    var ta = el("rv-try"); if (ta) ta.oninput = function () { R.attempt = ta.value; };
    var gen = el("rv-gen"); if (gen) gen.onclick = function () { R.genBusy = true; R.genErr = ""; renderReview(); makeEnglish(x).then(function () {}, function (e) { R.genErr = aiMsg(e); }).then(function () { R.genBusy = false; renderReview(); }); };
    var op = el("rv-open"); if (op) op.onclick = function () { R.open = true; R.msg = ""; renderReview(); };
    var sy = el("rv-say"); if (sy) sy.onclick = function () { try { speak(x.en, null, "rv"); } catch (e) {} };
    box.querySelectorAll("[data-g]").forEach(function (b) { b.onclick = function () { box.querySelectorAll("[data-g]").forEach(function (c) { c.disabled = true; }); grade(x, +b.dataset.g).then(renderReview); }; });
    var ai = el("rv-ai"); if (ai) ai.onclick = function () {
      R.fbBusy = true; renderReview();
      capSample.feedback({ ko: x.ko, en: x.en, attempt: R.attempt }).then(function (r) { setQuota(r && r._q); R.fb = String(r && r.text || ""); }, function (e) { R.fb = aiMsg(e); }).then(function () { R.fbBusy = false; renderReview(); });
    };
    el("rv-add").onclick = function () {
      var ko = el("rv-ko").value.trim(), en = el("rv-en").value.trim(), m = el("rv-addmsg");
      if (!ko) { m.textContent = "한국어 뜻을 적어 주세요."; return; }
      var done = function (r) { m.textContent = r === "dup" ? "이미 있는 표현이에요." : "추가했어요. 내일부터 물어볼게요."; if (r !== "dup") { el("rv-ko").value = ""; el("rv-en").value = ""; } renderReviewSoon(); };
      if (en) { addToNote(en, ko, "").then(done, function () { m.textContent = "추가하지 못했어요."; }); return; }
      addToNote("", ko, "", true).then(function (r) {
        if (r === "dup") return done(r);
        var x2 = R.items[R.items.length - 1];
        if (hasAI() && x2) { m.textContent = "추가했어요. 영어 표현을 만드는 중…"; return makeEnglish(x2).then(function () { done("ok"); }, function (e) { m.textContent = "추가했어요. 영어는 나중에 만들 수 있어요(" + aiMsg(e) + ")"; renderReviewSoon(); }); }
        done("ok");
      }, function () { m.textContent = "추가하지 못했어요."; });
    };
  }

  /* ---------- 탭 연결 ---------- */
  var curTab = "today";
  function gotoTab(t) { var b = document.querySelector('nav button[data-tab="' + t + '"]'); if (b) b.click(); }
  function onTab(t) {
    curTab = t;
    if (t !== "exam") stopRec();
    if (t === "today") { if (hasDb()) { R.loaded = false; R.loading = false; } renderToday(); if (!X.loaded) loadSessions().then(function () { if (curTab === "today") renderToday(); }); }
    if (t === "exam") renderExam();
    if (t === "review") { R.msg = ""; renderReview(); }
  }
  window.OPX = { onTab: onTab, startExam: startExam, buildSlots: buildSlots, _s: X, _r: R, normFb: normFb };

  window.addEventListener("message", function (e) { if (e.source === window.parent && e.data && e.data.__opicTab) gotoTab(e.data.__opicTab); });
  (typeof capReady !== "undefined" ? capReady : Promise.resolve()).then(function () {
    return loadSessions();
  }).then(function () { if (location.hash === "#review") { gotoTab("review"); } else onTab(curTab); });
})();
