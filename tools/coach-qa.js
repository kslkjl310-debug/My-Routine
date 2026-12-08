/* 러닝 코치에게 물어보기 — 인터넷·AI 없이 이 기기 안에서 답한다.
   질문에서 주제(의도)와 숫자를 찾아 ① 내 기록·목표로 계산한 답 ② 러닝 상식 순으로 답해요.
   모르는 질문은 모른다고 말하고, Claude에 가져갈 질문(내 기록 요약 포함)을 만들어 줘요.
   COACHQA.answer(질문, A) → { html, rel:[이어서 물어볼 질문], miss:true|false }
   A = 앱이 넘겨 주는 기록·계산 함수 모음 */
(function (G) {
  var DOWN = ['일', '월', '화', '수', '목', '금', '토'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rd(n, d) { var p = Math.pow(10, d || 0); return Math.round(n * p) / p; }
  // 줄 목록 → 문단/목록. '- '로 시작하는 줄은 목록으로 묶는다
  function H(lines) {
    var out = '', ul = '';
    lines.forEach(function (l) {
      if (!l) return;
      if (l.indexOf('- ') === 0) { ul += '<li>' + l.slice(2) + '</li>'; return; }
      if (ul) { out += '<ul>' + ul + '</ul>'; ul = ''; }
      out += '<p>' + l + '</p>';
    });
    if (ul) out += '<ul>' + ul + '</ul>';
    return out;
  }

  /* ---------- 질문에서 숫자 뽑기 ---------- */
  function tokens(q) { // 시간처럼 보이는 표현들을 초 단위로
    var t = q.replace(/：/g, ':'), res = [], m, re;
    re = /(\d+)\s*시간\s*(?:(\d+)\s*분)?\s*(?:(\d+)\s*초)?/g;
    while ((m = re.exec(t))) res.push({ sec: (+m[1]) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)), h: true, idx: m.index, len: m[0].length });
    re = /(\d+)\s*:\s*(\d{2})(?:\s*:\s*(\d{2}))?/g;
    while ((m = re.exec(t))) res.push({ sec: m[3] ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]), h: !!m[3], idx: m.index, len: m[0].length });
    re = /(\d+)\s*분\s*(?:(\d+)\s*초)?/g;
    while ((m = re.exec(t))) { var ov = res.some(function (x) { return m.index >= x.idx && m.index < x.idx + x.len; }); if (!ov) res.push({ sec: (+m[1]) * 60 + (+(m[2] || 0)), h: false, idx: m.index, len: m[0].length }); }
    re = /(\d+)\s*'\s*(\d{1,2})/g;
    while ((m = re.exec(t))) res.push({ sec: (+m[1]) * 60 + (+m[2]), h: false, idx: m.index, len: m[0].length, pace: true });
    return res.sort(function (a, b) { return a.idx - b.idx; });
  }
  function dists(q) {
    var out = [], m, re = /(\d+(?:\.\d+)?)\s*(?:km|킬로미터|킬로|k\b)/gi;
    while ((m = re.exec(q))) { var v = parseFloat(m[1]); if (v > 0 && v <= 300) out.push(v); }
    if (/하프|half|21\.1/i.test(q)) out.push(21.0975);
    if (/풀\s*마라톤|풀코스|풀마|마라톤\s*풀|42\.195|\b풀\b/.test(q)) out.push(42.195);
    if (!out.length && /마라톤/.test(q) && !/하프/.test(q)) out.push(42.195);
    return out;
  }
  var DN = function (A, km) { return A.distName(km); };

  /* ---------- 내 존(페이스·심박) ---------- */
  function zones(A, c) {
    var g = c.g, p10 = c.p10, l1 = g.lt1Pace, l2 = g.lt2Pace, z = {}, rng = function (a, b) { return p10 ? [p10 * a, p10 * b] : null; };
    z.easy = l1 ? [l1 * 1.02, l1 * 1.16] : rng(1.2, 1.32);
    z.long = l1 ? [l1, l1 * 1.12] : rng(1.15, 1.28);
    z.tempo = l2 ? [l2 * 0.99, l2 * 1.03] : rng(1.01, 1.06);
    z.interval = l2 ? [l2 * 0.9, l2 * 0.95] : rng(0.9, 0.95);
    z.rp = c.goalPace ? [c.goalPace, c.goalPace] : null;
    if (g.lt1Hr && g.lt2Hr) { var e = A.easyCap(g); z.hr = { easy: [e - 20, e], long: [e - 14, e + 4], tempo: [g.lt2Hr - 5, g.lt2Hr + 2], interval: [g.lt2Hr, 0] }; z.cap = e; }
    return z;
  }
  function pz(A, r) { return r ? A.pr(r[0]) + (r[1] && Math.abs(r[1] - r[0]) > 1 ? '~' + A.pr(r[1]) : '') + '/km' : ''; }
  function stats(A, a, b) {
    var rs = A.state.runs.filter(function (r) { return r.date >= a && r.date <= b; }), km = 0, sec = 0, kcal = 0, hs = 0, hw = 0;
    rs.forEach(function (r) { km += r.km; sec += r.sec; kcal += r.kcal || 0; if (r.hr) { hs += r.hr * r.sec; hw += r.sec; } });
    return { n: rs.length, km: rd(km, 2), sec: sec, kcal: kcal, hr: hw ? Math.round(hs / hw) : 0, pace: km > 0 ? sec / km : 0, runs: rs };
  }
  function noData(A) { return !A.state.runs.length; }
  function goalLine(A, c) {
    var g = c.g;
    return g.dist > 0 && g.targetSec > 0 ? '목표는 ' + DN(A, g.dist) + ' ' + A.timeTxt(g.targetSec) + '(' + A.pr(c.goalPace) + '/km)' + (g.date ? ', D-' + A.dayDiff(c.t, g.date) : '') + '예요.' : '';
  }

  /* ---------- 의도별 답 ---------- */
  var I = [];
  function add(o) { I.push(o); }

  add({ id: 'greet', k: ['!안녕', '!고마워', '!감사', '!하이', '!반가워'], rel: ['오늘 뭐 달려야 해?', '이번 주 얼마나 달렸어?'],
    run: function () { return H(['안녕하세요! 저는 러닝 코치예요. 내 기록과 목표로 계산해서 답하고, 러닝 상식도 알려 드려요.', 'AI처럼 아무 질문에나 답하지는 못하지만, <b>훈련·페이스·기록 예상·부상·대회·영양·장비</b> 쪽은 자신 있어요.']); } });

  add({ id: 'who', k: ['!너는누구', '!뭐할수있', '!뭘할수있', '!무엇을할수', '!사용법', '!도움말', '!뭘물어'], rel: ['오늘 뭐 달려야 해?', '내 하프 예상 기록은?', '무릎이 아파요'],
    run: function () { return H(['제가 답할 수 있는 건 이런 거예요.',
      '- <b>내 기록</b>: 이번 주·이번 달 거리, 가장 빠른 기록, 평균 페이스',
      '- <b>훈련</b>: 오늘 뭐 달릴지, 이번 주 계획, 이지런·템포·인터벌 페이스와 심박, 롱런',
      '- <b>기록 예상</b>: 5km·10km·하프 예상 기록, 목표가 현실적인지, 페이스 계산',
      '- <b>대회</b>: 훈련 단계, 테이퍼링, 대회 당일 전략과 보급',
      '- <b>몸</b>: 무릎·정강이·발바닥 통증, 쉬어야 할 때, 근육통, 근력 운동',
      '- <b>기타</b>: 날씨별 달리기, 러닝화, 영양, 체중, 자세·호흡, 용어 설명',
      'AI가 아니라 규칙으로 답해서, 위 범위를 벗어나면 솔직히 모른다고 말하고 Claude에 가져갈 질문을 만들어 드려요.']); } });

  add({ id: 'today', k: ['!오늘뭐', '!오늘훈련', '!오늘러닝', '!오늘달', '오늘은', '오늘몇', '오늘어떻게', '오늘쉬'], rel: ['이번 주 계획 알려줘', '이지런 페이스가 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), t = c.t, L = [], pl = A.planFor(t), ran = A.state.runs.filter(function (r) { return r.date === t; }), z = zones(A, c);
      if (ran.length) { var km = rd(ran.reduce(function (s, r) { return s + r.km; }, 0), 2), sec = ran.reduce(function (s, r) { return s + r.sec; }, 0); L.push('오늘은 이미 <b>' + A.kmTxt(km) + 'km</b>를 달렸어요(평균 ' + A.paceTxt(sec, km) + '/km). 오늘은 스트레칭과 수분·단백질 보충으로 마무리해요.'); return H(L); }
      var it = pl;
      if (!it && !A.state.runs.length) return H(['아직 기록이 없어서 맞춤 제안은 어려워요. 처음이라면 <b>편하게 대화할 수 있는 속도로 20~30분</b> 달리거나 걷기를 섞어 보세요. 기록을 몇 번 남기면 내 페이스에 맞춰 제안해 드려요.']);
      if (!it) { var p = A.plan(c, { start: t, nd: 7 }), d0 = p.days[0]; it = d0 && d0.kind !== 'rest' ? { kind: d0.kind, km: d0.km, auto: true } : { kind: 'rest', auto: true }; }
      if (it.kind === 'rest') { L.push('오늘은 <b>쉬는 날</b>이에요. 가벼운 걷기, 스트레칭, 근력 운동 정도만 해요. 쉬는 날에 몸이 강해져요.'); return H(L); }
      var key = it.kind, ts = { easy: '이지런', long: '롱런', tempo: '템포런', interval: '인터벌', rp: '목표 페이스 런' };
      L.push('오늘은 <b>' + ts[key] + ' ' + A.kmTxt(it.km) + 'km</b>' + (it.auto ? '를 제안해요.' : '가 계획에 있어요.'));
      if (z[key]) L.push('기준 페이스는 <b>' + pz(A, z[key]) + '</b>' + (z.hr && z.hr[key] ? ', 심박은 ' + z.hr[key][0] + (z.hr[key][1] ? '~' + z.hr[key][1] : ' 이상') + 'bpm' : '') + '이에요.');
      L.push({ easy: '숨이 차지 않고 말을 이어 갈 수 있게 달려요. 빨라지고 싶어도 참는 게 이지런의 핵심이에요.', long: '시작부터 천천히 일정하게. 후반에 힘이 남을 정도가 좋아요. 힘들면 걷기를 섞어도 돼요.', tempo: '워밍업 1.5km → 템포 구간 → 쿨다운 1km. “숨은 차지만 몇 마디는 말할 수 있는” 강도예요.', interval: '워밍업 1.5km → 빠르게 1km × 여러 번(사이에 400m 조깅) → 쿨다운 1km. 컨디션이 안 좋으면 이지런으로 바꿔요.', rp: '워밍업 후 목표 페이스를 일정하게 유지해 감각을 익혀요.' }[key]);
      var yd = A.state.runs.filter(function (r) { return r.date === A.addDays(t, -1); })[0];
      if (yd && yd.feel && yd.feel <= 2) L.push('어제 컨디션을 “' + A.FEEL[yd.feel - 1] + '”로 남겼어요. 오늘 몸이 무거우면 거리를 줄이거나 쉬어도 괜찮아요.');
      return H(L);
    } });

  add({ id: 'week', k: ['!이번주계획', '!이번주훈련', '!이번주러닝', '!다음주계획', '!주간계획', '!이번주어떻게', '이번주몇', '다음주'], rel: ['오늘 뭐 달려야 해?', '이번 주 얼마나 달렸어?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), t = c.t, nxt = /다음\s*주/.test(q), ws = A.addDays(A.weekStart(t), nxt ? 7 : 0), we = A.addDays(ws, 6), wg = A.weekGoal(ws), L = [], pl = A.planOf(ws), done = A.kmIn(ws, we), ts = { easy: '이지런', long: '롱런', tempo: '템포런', interval: '인터벌', rp: '목표 페이스 런' };
      L.push((nxt ? '다음 주' : '이번 주') + ' 목표는 <b>' + A.kmTxt(wg.km) + 'km</b>예요' + (wg.reason ? ' (' + esc(wg.reason.replace(/\.$/, '')) + ')' : '') + '.' + (!nxt ? ' 지금까지 ' + A.kmTxt(done) + 'km 달렸어요' + (done < wg.km ? ', ' + A.kmTxt(rd(wg.km - done, 1)) + 'km 남았어요.' : '. 목표를 채웠어요!') : ''));
      if (pl) {
        L.push('확정한 계획이에요.');
        for (var i = 0; i < 7; i++) { var d = A.addDays(ws, i), it = pl.days[d]; if (it) L.push('- ' + A.dshort(d) + '(' + DOWN[A.dowOf(d)] + ') ' + ts[it.kind] + ' ' + A.kmTxt(it.km) + 'km'); }
      } else if (A.state.runs.length) {
        var sg = A.weekSuggest(c, ws);
        if (sg && sg.days && sg.days.length) { L.push('아직 계획을 확정하지 않았어요. 코치 제안은 이래요.'); sg.days.forEach(function (x) { if (x.kind !== 'rest') L.push('- ' + A.dshort(x.date) + '(' + DOWN[A.dowOf(x.date)] + ') ' + ts[x.kind] + ' ' + A.kmTxt(x.km) + 'km' + (x.pace ? ' · ' + x.pace : '')); }); L.push('화면의 “이번 주 계획 짜기”에서 확정하면 루틴에도 나타나요.'); }
      }
      return H(L);
    } });

  add({ id: 'review', k: ['!오늘러닝어땠', '!오늘기록어땠', '!오늘잘달렸', '!러닝분석', '!내러닝평가', '!분석해줘', '!잘한', '!어땠어'], rel: ['이번 주 얼마나 달렸어?', '쉬어야 할까요?'],
    run: function (q, e, A) {
      if (noData(A)) return H(['분석할 러닝 기록이 아직 없어요. “달린 것 기록하기”로 먼저 남겨 주세요.']);
      var a = A.analysis(A.coachCtx()); return a ? H(a.lines.concat(['더 자세한 한마디는 화면의 “코치” 카드에도 있어요.'])) : H(['분석할 기록이 없어요.']);
    } });

  add({ id: 'stats', k: ['!얼마나달렸', '!몇km달', '!몇km뛰', '!몇키로달', '!몇키로뛰', '!몇번달렸', '!총거리', '!누적', '!평균페이스', '!가장빠른', '!최고기록', '!가장멀리', '!가장긴', '!이번달', '!지난달', '!지난주', '!최근한달', '!최근4주', '!최근2주', '!올해', '!칼로리', '!개인기록', '!pb', '!pr'], rel: ['이번 달 평균 페이스는?', '가장 빠른 기록이 뭐야?'],
    run: function (q, e, A) {
      if (noData(A)) return H(['아직 러닝 기록이 없어요. “달린 것 기록하기”로 남기면 이번 주·이번 달 거리와 평균 페이스를 알려 드릴 수 있어요.']);
      var t = A.todayKey(), qs = q.replace(/\s+/g, ''), L = [], a, b, label, m;
      if (/가장빠른|최고기록|개인기록|pb|pr|가장멀리|가장긴|가장오래/i.test(qs)) {
        var rc = A.records(); L.push('지금까지 기록이에요.');
        if (rc.far) L.push('- 가장 먼 거리: <b>' + A.kmTxt(rc.far.km) + 'km</b> (' + A.dshort(rc.far.date) + ', ' + A.timeTxt(rc.far.sec) + ')');
        if (rc.fast) L.push('- 가장 빠른 페이스(1km 이상): <b>' + A.paceTxt(rc.fast.sec, rc.fast.km) + '/km</b> (' + A.dshort(rc.fast.date) + ', ' + A.kmTxt(rc.fast.km) + 'km)');
        if (rc.long) L.push('- 가장 오래 달린 시간: <b>' + A.timeTxt(rc.long.sec) + '</b> (' + A.dshort(rc.long.date) + ')');
        var b5 = A.state.runs.filter(function (r) { return r.km >= 5 && r.km < 7; }).sort(function (x, y) { return x.sec / x.km - y.sec / y.km; })[0];
        if (b5) L.push('- 5~7km 중 가장 빠른 러닝: ' + A.dshort(b5.date) + ' ' + A.kmTxt(b5.km) + 'km, 평균 ' + A.paceTxt(b5.sec, b5.km) + '/km');
        return H(L);
      }
      if (/지난주/.test(qs)) { a = A.addDays(A.weekStart(t), -7); b = A.addDays(a, 6); label = '지난주'; }
      else if (/이번주/.test(qs)) { a = A.weekStart(t); b = A.addDays(a, 6); label = '이번 주'; }
      else if (/지난달/.test(qs)) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); var y = d.getFullYear(), mo = ('0' + (d.getMonth() + 1)).slice(-2); a = y + '-' + mo + '-01'; b = y + '-' + mo + '-31'; label = '지난달'; }
      else if (/올해/.test(qs)) { a = t.slice(0, 4) + '-01-01'; b = t; label = '올해'; }
      else if ((m = qs.match(/최근(\d+)주/))) { a = A.addDays(t, -7 * (+m[1]) + 1); b = t; label = '최근 ' + m[1] + '주'; }
      else if (/최근한달|최근30일|한달/.test(qs)) { a = A.addDays(t, -29); b = t; label = '최근 한 달'; }
      else if (/누적|총거리|전체/.test(qs)) { a = '2000-01-01'; b = t; label = '지금까지'; }
      else { a = t.slice(0, 7) + '-01'; b = t; label = '이번 달'; }
      var s = stats(A, a, b);
      if (!s.n) return H([label + '에는 기록된 러닝이 없어요.']);
      L.push('<b>' + label + '</b> 러닝 ' + s.n + '번, 총 <b>' + A.kmTxt(s.km) + 'km</b>, ' + A.timeTxt(s.sec) + ' 달렸어요. 평균 페이스는 <b>' + A.paceTxt(s.sec, s.km) + '/km</b>예요.');
      if (s.hr) L.push('평균 심박은 약 ' + s.hr + 'bpm' + (s.kcal ? ', 소모 칼로리는 ' + s.kcal.toLocaleString('ko-KR') + 'kcal(기록된 것만)' : '') + '이에요.');
      else if (s.kcal) L.push('소모 칼로리는 ' + s.kcal.toLocaleString('ko-KR') + 'kcal(기록된 것만)이에요.');
      if (label === '이번 주') { var wg = A.weekGoal(A.weekStart(t)); L.push('주간 목표 ' + A.kmTxt(wg.km) + 'km 중 ' + Math.round(s.km / wg.km * 100) + '%예요.'); }
      if (label === '이번 달' || label === '지난달') { var pa = label === '이번 달' ? (function () { var d2 = new Date(); d2.setDate(1); d2.setMonth(d2.getMonth() - 1); var yy = d2.getFullYear(), mm = ('0' + (d2.getMonth() + 1)).slice(-2); return stats(A, yy + '-' + mm + '-01', yy + '-' + mm + '-31'); })() : null; if (pa && pa.n) L.push('지난달(' + A.kmTxt(pa.km) + 'km, 평균 ' + A.paceTxt(pa.sec, pa.km) + '/km)과 비교하면 거리는 ' + (s.km >= pa.km ? '+' : '') + A.kmTxt(rd(s.km - pa.km, 1)) + 'km예요.' + (label === '이번 달' ? ' (이번 달은 아직 진행 중이에요)' : '')); }
      return H(L);
    } });

  add({ id: 'pace', k: ['!페이스계산', '!속도계산', '!몇분이면', '!시속', '!km/h', '!몇시간', '걸리', '완주기록', '평균속도', '!러닝머신속도', '!트레드밀속도'], rel: ['10km를 55분에 달리면 페이스는?', '6분 30초 페이스로 하프 달리면?'],
    run: function (q, e, A) {
      var tk = tokens(q), ds = dists(q), hasPaceWord = /페이스|km당|킬로당|\/km|퍼\s*킬로|속도로|로\s*(?:달|뛰)|씩/.test(q), pace = null, total = null, d = ds.length ? ds[0] : null, L = [];
      tk.forEach(function (x) { if (x.pace || (hasPaceWord && pace == null && x.sec < 900 && !x.h) || (!x.h && d && d >= 3 && x.sec < 900 && pace == null)) { if (pace == null) pace = x.sec; } else if (total == null) total = x.sec; });
      var spd = function (p) { return rd(3600 / p, 1) + 'km/h'; };
      if (d && total) { var pc = total / d; L.push(A.kmTxt(d) + 'km를 ' + A.timeTxt(total) + '에 달리면 평균 페이스는 <b>' + A.pr(pc) + '/km</b>(시속 ' + spd(pc) + ')예요.'); if (d >= 10) L.push('5km 지점 통과 시간은 ' + A.timeTxt(Math.round(pc * 5)) + ', 10km는 ' + A.timeTxt(Math.round(pc * 10)) + '이에요.'); return H(L); }
      if (d && pace) { var T = pace * d; L.push(A.kmTxt(d) + 'km를 ' + A.pr(pace) + '/km로 달리면 완주 기록은 <b>' + A.timeTxt(Math.round(T)) + '</b>이에요(시속 ' + spd(pace) + ').'); return H(L); }
      if (total && pace) { var km = total / pace; L.push(A.timeTxt(total) + ' 동안 ' + A.pr(pace) + '/km로 달리면 약 <b>' + A.kmTxt(rd(km, 2)) + 'km</b>예요.'); return H(L); }
      if (pace) { L.push('<b>' + A.pr(pace) + '/km</b>는 시속 ' + spd(pace) + '예요. 이 페이스로 달리면'); L.push('- 5km ' + A.timeTxt(Math.round(pace * 5)), '- 10km ' + A.timeTxt(Math.round(pace * 10)), '- 하프 ' + A.timeTxt(Math.round(pace * 21.0975)), '- 풀 ' + A.timeTxt(Math.round(pace * 42.195))); return H(L); }
      if (d && !total) { var g = A.state.goal; return H(['거리(' + A.kmTxt(d) + 'km)는 알겠는데 시간이나 페이스가 없어요. 이렇게 물어봐 주세요.', '- “' + A.kmTxt(d) + 'km를 50분에 달리면 페이스는?”', '- “6분 30초 페이스로 ' + A.kmTxt(d) + 'km 달리면?”']); }
      return H(['계산하려면 숫자가 필요해요. 이렇게 물어봐 주세요.', '- “10km를 55분에 달리면 페이스는?”', '- “6분 30초 페이스로 하프 달리면 몇 시간?”', '- “5분 40초 페이스는 시속 몇 km?”']);
    } });

  add({ id: 'pred', k: ['!예상기록', '!예상시간', '!몇분에뛸', '!몇분에달', '!몇시간에뛸', '!내실력', '!지금실력', '!완주할수', '!기록이어느', '!기록예측', '기록예상', '!하프몇', '!10km몇', '!5km몇'], rel: ['목표 달성할 수 있을까?', '이지런 페이스가 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), L = [], g = c.g, ds = dists(q);
      if (!c.best) return H(['예상 기록을 계산하려면 <b>최근 8주 안에 3km 이상 달린 기록</b>이 필요해요(4번 이상 쌓이면 더 정확해요). 기록을 남겨 주세요.' + (g.dist > 0 && g.targetSec > 0 ? ' ' + goalLine(A, c) : '')]);
      var b = c.best.r;
      L.push('최근 8주 중 가장 좋은 러닝(' + A.dshort(b.date) + ' ' + A.kmTxt(b.km) + 'km, ' + A.timeTxt(b.sec) + ')을 기준으로 계산했어요(리겔 공식).');
      var list = ds.length ? ds.slice(0, 2) : [5, 10, 21.0975]; if (!ds.length && g.dist > 0 && [5, 10, 21.0975, 42.195].indexOf(g.dist) < 0) list.push(g.dist);
      // 가장 길게 달린 러닝(최근 8주)도 기준으로 삼아 범위를 낸다. 긴 거리를 묻는데 짧은 기록만 쓰면 낙관적으로 나오기 때문이다
      var t0 = A.todayKey(), longRun = null;
      A.state.runs.forEach(function (r) { if (r.date >= A.addDays(t0, -55) && r.km >= 8 && (!longRun || r.km > longRun.km)) longRun = r; });
      list.forEach(function (d) {
        var pt = A.riegel(b.sec, b.km, d), alt = longRun && longRun.km < d * 0.85 && longRun !== b ? A.riegel(longRun.sec, longRun.km, d) : 0;
        if (alt && d >= 15 && alt > pt * 1.02) L.push('- ' + DN(A, d) + ': <b>' + A.timeTxt(Math.round(pt)) + ' ~ ' + A.timeTxt(Math.round(alt)) + '</b> (' + A.pr(pt / d) + '~' + A.pr(alt / d) + '/km). 앞의 값은 ' + A.kmTxt(b.km) + 'km 기록 기준, 뒤의 값은 가장 길게 달린 ' + A.kmTxt(longRun.km) + 'km(' + A.dshort(longRun.date) + ') 기준이에요. 실제로는 그 사이에서 훈련량에 따라 정해져요.');
        else L.push('- ' + DN(A, d) + ': <b>' + A.timeTxt(Math.round(pt)) + '</b> (' + A.pr(pt / d) + '/km)');
      });
      var l2 = g.lt2Pace; if (l2 && list.some(function (d) { return d >= 15; })) L.push('무산소 역치 페이스(' + A.pr(l2) + '/km)로 보면 하프는 대략 ' + A.pr(l2 * 1.06) + '/km(' + A.timeTxt(Math.round(l2 * 1.06 * 21.0975)) + ')가 현실적이에요.');
      L.push('긴 거리일수록 이 값은 낙관적이에요. 하프 이상은 <b>롱런 경험(16km 안팎)과 주간 거리</b>가 받쳐 줘야 맞아요. 훈련이 쌓이면 보통 한 달에 1~2%씩 빨라져요.');
      var gl = goalLine(A, c); if (gl) L.push(gl);
      return H(L);
    } });

  add({ id: 'goal', k: ['!목표', '!달성', '!가능할까', '!가능해', '!현실적', '6분대', '5분대', '7분대', '!서브', '!sub'], rel: ['내 하프 예상 기록은?', '하프 훈련 계획이 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), g = c.g, L = [];
      if (!(g.dist > 0 && g.targetSec > 0)) return H(['목표가 아직 없어요. 화면의 “목표 설정”에서 대회 거리·목표 기록·날짜를 넣으면 달성 가능성과 필요한 훈련을 알려 드려요.', '예: 하프 2시간이면 페이스는 약 ' + A.pr(7200 / 21.0975) + '/km예요.']);
      L.push(goalLine(A, c));
      var gs = A.goalSuggest(c);
      if (gs) {
        L.push('지금 추정 기록은 <b>' + A.timeTxt(Math.round(gs.cur)) + '</b>이고, 남은 기간 훈련을 감안하면 <b>' + A.timeTxt(Math.round(gs.can)) + '</b>까지 기대할 수 있어요.');
        L.push(gs.ok ? '목표는 <b>현실적</b>이에요. 무리해서 거리를 늘리지 말고 계획대로 꾸준히 해요.' : '목표는 <b>빠듯</b>해요. 먼저 <b>' + A.timeTxt(gs.sug) + '(' + A.pr(gs.sug / g.dist) + '/km)</b>를 중간 목표로 삼고 한두 달 뒤 다시 점검하는 방법도 있어요.');
      } else L.push('3km 이상 달린 기록이 더 쌓이면 현실성을 계산해 드릴 수 있어요.');
      var lgr = Math.max.apply(null, [0].concat(A.state.runs.filter(function (r) { return r.date >= A.addDays(c.t, -55); }).map(function (r) { return r.km; })));
      if (g.dist >= 15 && lgr < g.dist * 0.7) L.push('다만 이 추정은 짧은 거리 기록에서 늘려 계산한 값이라 낙관적일 수 있어요. 최근 8주 최장 거리가 ' + A.kmTxt(lgr) + 'km라서, 대회 거리에서는 <b>롱런을 ' + A.kmTxt(Math.min(g.dist * 0.85, 19)) + 'km 안팎까지 늘리는 것</b>이 목표 달성의 관건이에요.');
      if (g.dist >= 15) L.push('하프 목표 페이스를 가능하게 하는 건 <b>① 주 1회 템포런(역치 페이스 끌어올리기) ② 주 1회 롱런 ③ 나머지는 진짜 편하게</b> 세 가지예요.');
      return H(L);
    } });

  add({ id: 'zones', k: ['!이지런페이스', '!이지런심박', '!심박존', '!심박구간', '!존2', '!존3', '!존4', '!존5', '!어느속도', '!어떤속도', '!페이스구간', '!훈련페이스', '!내페이스', '!심박수범위', '!역치페이스', '!역치심박', '!심박이높', '!심박수가높', '!심박이너무', '!심박수가너무', '!심박이많이', '!심박높', '!심박이올라', '!심박이안내려', '!너무높게나', '!몇으로뛰', '!몇으로달', '!몇bpm', '!너무빠른', '!너무느린'], rel: ['템포런은 어떻게 해?', '심박이 너무 높게 나와요'],
    run: function (q, e, A) {
      var c = A.coachCtx(), z = zones(A, c), g = c.g, L = [];
      if (/높|올라|치솟|안내려/.test(q)) {
        L.push('편한 러닝인데 심박이 높다면 흔한 원인은 이래요.', '- <b>더위·습도</b>: 체온을 식히느라 심박이 5~10bpm 오르기도 해요.', '- <b>피로·수면 부족·탈수·카페인</b>, 감기 기운', '- <b>너무 빠른 시작</b>이나 오르막, 바람', '- <b>심박 드리프트</b>: 한 시간쯤 달리면 같은 페이스에서도 심박이 서서히 올라가요. 정상이에요.', '- 손목 광학 센서 오차(특히 인터벌, 겨울, 팔찌가 헐거울 때)');
        L.push('심박이 목표 구간을 넘으면 <b>속도를 늦추거나 걷기를 섞는 게</b> 맞아요. 이지런은 심박이 기준이에요.' + (z.cap ? ' 내 편한 강도 상한은 ' + z.cap + 'bpm이에요.' : ''));
        return H(L);
      }
      var rows = [['이지런', 'easy'], ['롱런', 'long'], ['템포런', 'tempo'], ['인터벌', 'interval'], ['목표 페이스 런', 'rp']];
      if (!z.easy && !z.hr) {
        return H(['페이스 구간을 계산하려면 3km 이상 기록이 4번 이상 쌓이거나 목표가 필요해요. 그때까지는 이렇게 하세요.', '- 이지런: <b>대화가 가능한 속도</b>(최대 심박의 65~75% 정도)', '- 템포런: 몇 마디만 말할 수 있는 속도(최대 심박의 80~88%)', '- 인터벌: 대화 불가(최대 심박의 90% 안팎)']);
      }
      L.push('내 기록' + (g.lt1Pace || g.lt2Pace ? '과 역치 페이스' : '') + (z.hr ? '·역치 심박' : '') + '으로 계산한 구간이에요.');
      rows.forEach(function (r) { if (z[r[1]]) L.push('- <b>' + r[0] + '</b> ' + pz(A, z[r[1]]) + (z.hr && z.hr[r[1]] ? ' · 심박 ' + z.hr[r[1]][0] + (z.hr[r[1]][1] ? '~' + z.hr[r[1]][1] : ' 이상') : '')); });
      if (z.cap) L.push('이지런 심박 상한은 <b>' + z.cap + 'bpm</b>이에요(유산소 역치 ' + g.lt1Hr + ' ~ 무산소 역치 ' + g.lt2Hr + ' 사이의 65% 지점). 넘으면 속도를 줄여요.');
      L.push('날씨가 덥거나 피곤한 날은 페이스보다 <b>심박·호흡</b>을 우선해요. 같은 심박이라도 더우면 페이스가 느려지는 게 정상이에요.');
      return H(L);
    } });

  add({ id: 'howto', k: ['!이지런', '!템포런', '!인터벌', '!롱런', '!파틀렉', '!빌드업', '!스트라이드', '!힐반복', '!언덕', '!반복달리기', '!lsd', '!리커버리런', '!회복주', '!페이스런', '!목표페이스런', '!트랙', '!400m', '!800m', '!1000m'], rel: ['이지런 페이스가 어떻게 돼?', '롱런은 몇 km까지 늘려요?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), z = zones(A, c), qs = q.replace(/\s+/g, '').toLowerCase(), L = [];
      var P = function (k) { return z[k] ? ' 내 기준 페이스는 <b>' + pz(A, z[k]) + '</b>' + (z.hr && z.hr[k] ? ', 심박 ' + z.hr[k][0] + (z.hr[k][1] ? '~' + z.hr[k][1] : ' 이상') : '') + '예요.' : ''; };
      if (/템포/.test(qs)) { L.push('<b>템포런</b>은 “편안하게 힘든” 강도로 20~40분 꾸준히 달리는 훈련이에요. 젖산이 쌓이기 시작하는 지점(역치) 근처라, 하프·10km의 속도를 버티는 힘을 키워 줘요.', '- 방법: 워밍업 10~15분 → 템포 구간 15~30분 → 쿨다운 10분', '- 감각: 숨은 차지만 짧은 말은 가능, 10점 만점에 7점 정도', '- 주 1회면 충분해요. 이틀 연속은 피해요.' + P('tempo')); }
      else if (/인터벌|400m|800m|1000m|반복/.test(qs)) { L.push('<b>인터벌</b>은 빠르게 달리고 천천히 쉬는 것을 반복하는 훈련이에요. 최대 산소 섭취량(VO2max)과 속도를 올려 줘요.', '- 예: 1km × 4~6회, 사이에 400m 조깅(또는 2분 걷기)', '- 첫 반복과 마지막 반복의 페이스가 거의 같아야 잘한 거예요. 첫 반복부터 전력으로 달리지 마세요.', '- 2주에 한 번 정도, 템포런과 같은 주에 몰아 하지 않아요.' + P('interval')); }
      else if (/롱런|lsd/.test(qs)) { L.push('<b>롱런</b>은 주 1회 평소보다 오래 천천히 달리는 훈련이에요. 지구력과 지방 활용 능력, 정신력을 키워 줘요.', '- 시작부터 이지런 페이스(대화 가능)로, 후반에 힘이 남게', '- 거리는 평소 최장 거리의 10~15%씩 늘리고, 3~4주마다 한 번은 줄여서 회복해요.', '- 60분 넘으면 물과 에너지 보충을 연습해요.' + P('long')); }
      else if (/파틀렉/.test(qs)) L.push('<b>파틀렉</b>은 정해진 틀 없이 “저기 전봇대까지 빠르게”처럼 감으로 빠르고 느리게 섞어 달리는 놀이 같은 훈련이에요. 인터벌이 부담스러울 때 좋은 입문이에요. 예: 30분 중 1분 빠르게 + 2분 편하게를 8~10번.');
      else if (/빌드업/.test(qs)) L.push('<b>빌드업(점진 가속)</b>은 처음엔 편하게 시작해서 구간마다 조금씩 빨라지는 러닝이에요. 예: 6km를 2km씩 나눠 이지 → 중간 → 템포 느낌으로. 부담이 적은 퀄리티 훈련이에요.');
      else if (/스트라이드/.test(qs)) L.push('<b>스트라이드</b>는 이지런 끝에 20초 정도 가볍게 가속하고(전력 아님) 1분 걷거나 조깅하며 4~6번 반복하는 거예요. 폼과 다리 회전을 깨워 줘요. 주 2회쯤 붙여도 부담이 작아요.');
      else if (/힐|언덕/.test(qs)) L.push('<b>힐 반복</b>은 완만한 오르막(4~6%)을 30~60초 힘 있게 올라가고 걸어 내려오며 6~10번 반복하는 훈련이에요. 근력과 달리기 경제성을 키워 줘요. 처음엔 4번으로 시작해요.');
      else if (/리커버리|회복주/.test(qs)) L.push('<b>리커버리런</b>은 힘든 훈련 다음 날 20~40분, 아주 느리게 달리는 거예요. 피가 돌아 회복을 돕지만, 몸이 무겁다면 완전히 쉬는 게 나을 때도 많아요.' + P('easy'));
      else if (/페이스런/.test(qs)) L.push('<b>목표 페이스 런</b>은 대회에서 쓸 페이스를 일정하게 달려 감각을 익히는 훈련이에요. 짧게(3~6km)부터 시작해서 점점 길게.' + P('rp'));
      else L.push('<b>이지런</b>은 대화가 가능한 편한 속도로 달리는 거예요. 훈련의 약 80%가 이지런이고, 이게 체력의 기초와 회복을 만들어 줘요.' + P('easy'));
      return H(L);
    } });

  add({ id: 'glossary', k: ['!뭐야', '!뜻', '!무슨말', '!이란', '!란뭐', '!설명해', '!가뭐', '!뭔가요', '!무엇인가'], rel: ['템포런은 어떻게 해?', '케이던스가 뭐야?'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, '').toLowerCase();
      var G = [
        ['역치|젖산|락테이트|lt1|lt2', '<b>역치(젖산 역치)</b>는 힘든 정도가 확 올라가는 경계 강도예요. 이보다 느리면 몸이 젖산을 처리하며 오래 달릴 수 있고, 넘으면 젖산이 빠르게 쌓여 오래 못 버텨요. <b>유산소 역치(LT1)</b>는 편한 구간의 끝, <b>무산소 역치(LT2)</b>는 힘든 한계예요. 하프 페이스는 보통 LT2보다 5~8% 느린 곳이에요.'],
        ['케이던스|spm|보폭', '<b>케이던스</b>는 1분에 딛는 걸음 수(spm)예요. 대개 160~180이고 정답은 없어요. 너무 낮고 보폭이 크다면(발이 몸 앞에 떨어진다면) 케이던스를 5% 정도 올려 보면 충격이 줄어드는 경우가 많아요.'],
        ['vo2|최대산소', '<b>VO2max(최대 산소 섭취량)</b>는 몸이 쓸 수 있는 산소의 최대치로, 유산소 능력의 상한을 보여 줘요. 시계 추정치는 오차가 있어요. 올리려면 3~5분 인터벌(주 1회), 올리지 않아도 하프는 역치와 지구력이 더 중요해요.'],
        ['테이퍼', '<b>테이퍼링</b>은 대회 전 2~3주에 걸쳐 훈련량을 줄여 피로를 빼는 거예요. 거리를 30~50% 줄이되 강도(짧은 빠른 구간)는 조금 유지해요. 하프는 보통 10~14일 전부터 시작해요.'],
        ['카보로딩|탄수화물로딩', '<b>카보로딩</b>은 대회 전 1~3일 탄수화물 섭취를 늘려 근육 글리코겐을 채우는 거예요. 하프까지는 평소보다 밥·면·빵을 조금 더 먹는 정도로 충분하고, 풀마라톤에서 본격적으로 해요. 새로운 음식은 시도하지 마세요.'],
        ['네거티브스플릿|네거티브', '<b>네거티브 스플릿</b>은 후반 절반을 전반보다 빠르게(또는 같게) 달리는 전략이에요. 초반 오버페이스를 막아 줘서 대회에서 가장 안전한 방식이에요.'],
        ['rpe|주관적', '<b>RPE</b>는 “느끼는 힘든 정도”를 1~10으로 매기는 방법이에요. 이지런은 3~4, 템포는 7, 인터벌은 8~9. 심박이나 날씨와 상관없이 쓸 수 있어서 더운 날 특히 유용해요.'],
        ['드리프트', '<b>심박 드리프트</b>는 같은 페이스로 오래 달릴 때 체온 상승과 탈수 때문에 심박이 서서히 올라가는 현상이에요. 정상적인 반응이고, 수분 보충과 시원한 시간대 러닝으로 줄일 수 있어요.'],
        ['오버트레이닝|번아웃', '<b>오버트레이닝</b>은 훈련 스트레스가 회복을 계속 넘어서 성능이 떨어지는 상태예요. 안정 시 심박 증가, 수면 악화, 의욕 저하, 기록 정체가 신호예요. 며칠~1주 쉬고 거리를 줄여요.'],
        ['디로드|회복주간', '<b>디로드(회복 주)</b>는 3~4주 훈련 뒤 한 주 거리를 20~30% 줄여 몸이 훈련을 흡수하게 하는 주예요. 로드맵의 “회복 주”가 이거예요.'],
        ['페이스속도', '<b>페이스</b>는 1km를 달리는 데 걸리는 시간(분/km), <b>속도</b>는 한 시간에 가는 거리(km/h)예요. 6분 페이스 = 시속 10km.'],
        ['스플릿|구간기록', '<b>스플릿</b>은 1km(또는 정해진 구간)마다 끊어 본 기록이에요. 앞뒤 스플릿 차이가 작을수록 일정하게 달린 거예요.'],
        ['워밍업', '<b>워밍업</b>은 본 운동 전 5~10분 천천히 달리거나 걷고, 동적 스트레칭(레그 스윙, 런지 등)과 가속주 2~4번으로 몸을 깨우는 거예요. 템포·인터벌·대회 때는 꼭 해요.'],
        ['쿨다운', '<b>쿨다운</b>은 운동 후 5~10분 걷거나 천천히 달려 심박을 서서히 내리는 거예요. 그 뒤에 정적 스트레칭을 해요.'],
        ['dnf|dns|pb|pr', '<b>PB(PR)</b>는 개인 최고 기록, <b>DNF</b>는 대회 중도 포기, <b>DNS</b>는 출발하지 않은 거예요.'],
        ['시계|gps오차', 'GPS 거리 오차는 보통 1~2%예요. 나무와 높은 건물 사이, 터널에선 더 커져요. 대회 거리와 시계 거리가 조금 다른 것도 정상이에요.']
      ];
      for (var i = 0; i < G.length; i++) if (new RegExp(G[i][0], 'i').test(qs)) return H([G[i][1]]);
      return null;
    } });

  add({ id: 'hrtemp', k: ['!!심박과기온', '!!기온과심박', '!!온도와심박', '!!심박과온도', '!!심박수와기온', '!!기온과심박수', '!!더우면심박', '!!더울때심박', '!!더운날심박', '!!기온에따른심박', '!!기온별심박', '!!날씨와심박', '!!심박과날씨', '!!기온이심박', '!!온도가심박'], rel: ['더울 땐 어떻게 달려요?', '이지런 페이스가 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), z = zones(A, c), L = [];
      L.push('<b>기온과 심박의 관계</b>', '- 더우면 몸이 열을 식히려고 피부로 피를 많이 보내요. 그만큼 심장이 한 번에 내보내는 피가 줄어서 <b>같은 속도라도 심박이 올라가요</b>. 더운 날(25°C 이상)에는 같은 페이스에서 5~10bpm 높게 나오는 일이 흔하고, 습도가 높거나 몸에 수분이 모자라면 더 올라가요.', '- 10~15°C 안팎이 심박이 가장 낮고 안정적이에요. 추워지면 심박은 같거나 조금 낮지만, 처음 10분은 몸이 덜 풀려서 오히려 높게 나올 수 있어요.', '- 오래 달리면 <b>심박 드리프트</b>(같은 페이스에서 심박이 서서히 상승)가 생기는데, 더운 날은 이게 훨씬 커요.', '- 더위에 적응하면(10~14일 정도 꾸준히 더운 날 달리기) 같은 기온에서 심박이 내려가요.');
      L.push('<b>이렇게 해석하고 적용해요</b>', '- 심박 존은 <b>시원한 날 기준</b>으로 정해진 값이에요. 15°C를 넘는 날에는 5°C 오를 때마다 심박이 3~5bpm 높게 나오는 걸 감안해서, 그만큼은 정상으로 보세요(어림 규칙).', '- 더운 날 심박을 시원한 날과 똑같이 맞추려면 <b>페이스를 늦추는</b> 게 맞아요. 대략 5°C당 1~3% 느린 페이스가 같은 힘이에요.', '- 이지런 심박 상한' + (z.cap ? '(' + z.cap + 'bpm)' : '') + '을 넘더라도 호흡이 편하고 대화가 되면 더위 때문일 수 있어요. 반대로 숨이 차는데 심박이 낮게 나오면 피로·수면 부족을 의심해요.', '- 역치 심박·역치 페이스도 더위에서는 낮아져요. 더운 날 템포런·인터벌은 <b>페이스 대신 호흡(RPE 7)</b>로 조절해요.', '- 수분을 챙기세요. 체중의 2%만 탈수돼도 심박이 눈에 띄게 올라요.');
      var rs = A.state.runs.filter(function (r) { return r.hr && r.temp != null && r.km >= 3; });
      if (rs.length >= 2) {
        L.push('<b>내 기록으로 본 비교</b>');
        rs.slice().sort(function (a, b) { return a.temp - b.temp; }).forEach(function (r) { L.push('- ' + r.temp + '°C · ' + A.paceTxt(r.sec, r.km) + '/km · 심박 ' + r.hr + ' (' + A.dshort(r.date) + ' ' + A.kmTxt(r.km) + 'km)'); });
        var best = null;
        for (var i = 0; i < rs.length; i++) for (var j = i + 1; j < rs.length; j++) {
          var a = rs[i], b = rs[j], pa = a.sec / a.km, pb = b.sec / b.km, dt = Math.abs(a.temp - b.temp);
          if (Math.abs(pa - pb) / pa <= 0.05 && dt >= 5 && (!best || dt > best.dt)) best = { hot: a.temp > b.temp ? a : b, cold: a.temp > b.temp ? b : a, dt: dt };
        }
        if (best) L.push('페이스가 비슷한데(±5%) 기온이 ' + rd(best.dt, 1) + '°C 다른 두 기록을 비교하면, ' + best.hot.temp + '°C에서 심박이 ' + best.hot.hr + ', ' + best.cold.temp + '°C에서 ' + best.cold.hr + '로 <b>' + Math.abs(best.hot.hr - best.cold.hr) + 'bpm ' + (best.hot.hr >= best.cold.hr ? '더 높았어요' : '더 낮았어요') + '</b>. 기록이 몇 개 안 돼서 참고만 하고, 달린 거리와 컨디션 차이도 섞여 있어요.');
        else L.push('아직 <b>페이스가 비슷한데 기온이 5°C 이상 다른</b> 기록 짝이 없어서 내 수치로 비교하긴 어려워요. 기온이 남은 기록이 쌓이면 알려 드릴게요.');
      } else L.push('기온을 함께 남긴 러닝(심박 포함)이 2번 이상 쌓이면 내 기록으로도 비교해 드려요. 삼성헬스 캡처 맨 아래 날씨 화면까지 함께 고르면 기온이 채워져요.');
      L.push('이 내용은 일반적인 운동생리 가이드예요. 개인차가 커서 내 기록으로 확인하는 게 가장 정확해요.');
      return H(L);
    } });

  add({ id: 'weather', k: ['!더위', '!더울', '!더운', '!폭염', '!무더', '!습도', '!기온', '!온도', '!날씨', '!추위', '!추울', '!추운', '!겨울', '!영하', '!비오는', '!비가', '!눈이', '!바람', '!미세먼지', '!초미세', '!여름', '!장마'], rel: ['심박이 너무 높게 나와요', '아침에 달릴까 저녁에 달릴까?'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, ''), L = [], tr = A.state.runs.filter(function (r) { return r.temp != null; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
      if (/오늘|지금|내일|이번주말|주말/.test(qs) && /날씨|기온|온도|비가|비올|미세먼지/.test(qs)) L.push('저는 <b>실시간 날씨를 알 수 없어요</b>(인터넷에 연결하지 않고 답해요). 날씨 앱에서 기온을 확인하고 아래 가이드를 참고해 주세요.');
      if (/추위|추울|추운|겨울|영하/.test(qs)) {
        L.push('추울 때는 이렇게 해요.', '- <b>체감온도가 10도쯤 높다고 생각하고</b> 입어요. 시작할 땐 약간 쌀쌀해야 달리다가 딱 맞아요.', '- 얇은 옷을 겹쳐 입고, 장갑·귀 덮개·넥워머로 말단을 지켜요.', '- 워밍업을 실내에서 5분 먼저 하고, 시작 페이스는 평소보다 느리게.', '- 영하·빙판에는 속도를 낮추고 미끄럼에 주의해요. 땀 젖은 옷은 끝나면 바로 갈아입어요.', '- 차가운 공기에 목이 아프면 목도리로 입 주변을 가리면 한결 나아요.');
      } else if (/미세먼지|초미세/.test(qs)) {
        L.push('초미세먼지(PM2.5) 기준(한국): 좋음 0~15, 보통 16~35, <b>나쁨 36~75</b>, 매우 나쁨 76 이상(㎍/㎥)이에요.', '- 보통 이하: 평소처럼', '- 나쁨: 시간과 강도를 줄이고(이지런 위주), 숨이 불편하면 중단. 가능하면 실내(트레드밀)', '- 매우 나쁨: 실외 러닝은 쉬어요.', '일반 마스크는 호흡이 힘들어지니 달릴 땐 맞지 않아요.');
      } else if (/비가|비오는|장마|눈이/.test(qs)) {
        L.push('비 오는 날 러닝은 이렇게 해요.', '- 모자 챙이 얼굴로 흐르는 물을 막아 줘요. 땀 배출이 좋은 옷을 입고, 면 소재는 피해요.', '- 물 고인 곳과 도색된 노면, 맨홀은 미끄러워요. 보폭을 줄이고 코너는 천천히.', '- 마찰(겨드랑이·허벅지·발)에 바셀린이 도움이 돼요. 양말은 두꺼운 면보다 얇은 합성 소재.', '- 천둥·번개가 치면 나가지 않아요. 젖은 신발은 신문지를 넣어 그늘에서 말려요.');
      } else if (/바람/.test(qs)) {
        L.push('바람이 센 날은 <b>맞바람으로 시작해서 뒷바람으로 돌아오는 코스</b>가 좋아요. 맞바람에서는 페이스를 억지로 지키지 말고 같은 힘(심박·호흡)으로 달려요. 뒷바람에서 얻는 시간보다 맞바람에서 잃는 시간이 더 커서, 기록은 평소보다 조금 느려지는 게 정상이에요.');
      } else {
        L.push('더울 때(기온 15도 이상) 이렇게 달라져요.', '- 페이스: 기온이 오를수록 같은 힘으로 달려도 느려져요. 대략 <b>5도 오를 때마다 1~3%</b>(습도가 높으면 더) 느려지는 게 정상이에요. 6\'00"로 달리던 날이 더우면 6\'10"~6\'15"가 같은 노력이에요.', '- 심박: 같은 페이스에서도 5~10bpm 올라가요. 그래서 <b>더운 날은 페이스보다 심박·호흡을 기준으로</b> 달려요. 역치 심박·페이스도 더위에선 낮아져요.', '- 시간대: 해 뜰 때나 해진 후가 좋아요. 한낮 25도 이상은 거리를 줄이거나 이지런으로만.', '- 수분: 출발 전 물 300~500ml, 한 시간 넘으면 20분마다 한 모금씩. 땀이 많으면 전해질(소금)도 챙겨요.', '- 옷: 밝은 색, 통풍 좋은 소재, 모자. 어지럽거나 소름이 돋거나 땀이 갑자기 멈추면 즉시 멈추고 그늘에서 쉬세요(열탈진 신호).');
        if (tr.length) { L.push('내 기록 중 기온이 남은 러닝이에요.'); tr.slice(0, 4).forEach(function (r) { L.push('- ' + A.dshort(r.date) + ' ' + r.temp + '°C · ' + A.kmTxt(r.km) + 'km · ' + A.paceTxt(r.sec, r.km) + '/km' + (r.hr ? ' · 심박 ' + r.hr : '')); }); L.push('기온을 함께 남기면 “내가 더울 때 얼마나 느려지는지”를 비교해 볼 수 있어요.'); }
      }
      return H(L);
    } });

  add({ id: 'injury', k: ['!아파', '!아프', '!통증', '!부상', '!쑤시', '!저려', '!쥐가', '!쥐나', '!삐었', '!접질', '!물집', '!발톱', '!옆구리', '!시큰', '!뻐근', '!결려', '!붓', '!염증', '!삐끗', '!삐었', '!뻐끗', '!다쳤', '!쓰라', '!당겨', '!당기', '!뭉쳐', '!뭉침'], rel: ['쉬어야 할까요?', '근력 운동은 뭐가 좋아요?'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, ''), L = [], hit = false;
      var B = [
        ['무릎', '<b>무릎 통증</b>은 러너에게 가장 흔해요. 무릎 앞쪽·슬개골 주변은 러너스 니(슬개대퇴 통증), 바깥쪽은 장경인대(IT밴드) 증후군이 많아요.', '- 거리와 속도를 줄이고 내리막·계단을 피해요. 통증 없는 범위에서만 달려요.', '- 대개 <b>엉덩이·허벅지 근력 부족</b>이 원인이에요. 힙 브릿지, 스쿼트, 사이드 레그 레이즈, 런지를 주 2~3회.', '- 신발이 닳았는지(500~800km), 케이던스가 너무 낮지 않은지 확인해요.'],
        ['정강이', '<b>정강이 통증(신스플린트)</b>은 정강이 안쪽을 따라 둔하게 아파요. 갑자기 거리·속도·언덕을 늘렸을 때 잘 생겨요.', '- 2~3주 정도 거리를 줄이고 평지 이지런으로. 얼음찜질과 종아리 스트레칭, 카프 레이즈.', '- 한 점이 콕 찌르듯 아프고 눌러서 아프면 <b>피로골절</b> 가능성이 있어요. 달리기를 멈추고 진료를 받으세요.'],
        ['발바닥|족저|뒤꿈치', '<b>발바닥·뒤꿈치 통증(족저근막염)</b>은 아침 첫걸음이 가장 아픈 게 특징이에요.', '- 달리는 양을 줄이고 종아리·발바닥 스트레칭, 골프공 굴리기, 쿠션 있는 신발.', '- 맨발 걷기, 딱딱한 바닥 장시간 서 있기는 피해요. 2주 이상 호전이 없으면 진료를 받아요.'],
        ['아킬레스', '<b>아킬레스건 통증</b>은 발뒤꿈치 위쪽이 뻣뻣하고 아파요. 속도·언덕 훈련을 줄이고, 종아리 근력(뒤꿈치 천천히 내리기)과 스트레칭을 해요. 갑자기 “퍽” 소리와 함께 힘이 안 들어가면 파열일 수 있어 바로 병원에 가세요.'],
        ['종아리|쥐', '<b>종아리 당김·쥐</b>는 피로, 수분·전해질 부족, 갑작스러운 강도 증가에서 와요. 쥐가 나면 멈추고 발끝을 몸 쪽으로 당겨 천천히 늘려요. 평소에 물과 소금을 챙기고, 종아리 근력과 폼롤러를 해요.'],
        ['햄스트링|허벅지뒤', '<b>햄스트링(허벅지 뒤) 통증</b>은 속도를 낼 때 많이 와요. 갑자기 찢기는 느낌이면 즉시 멈추세요. 가벼운 뻐근함이면 인터벌을 쉬고 힙힌지, 브릿지, 데드리프트로 근력을 보강해요.'],
        ['엉덩이|고관절|골반', '<b>엉덩이·고관절 통증</b>은 중둔근이 약하거나 오래 앉아 있을 때 생겨요. 사이드 플랭크, 클램셸, 힙 어브덕션을 해요. 사타구니 통증이 이어지면 진료를 받아 보세요.'],
        ['허리', '<b>허리 통증</b>은 코어와 엉덩이가 약하거나 몸이 앞으로 숙여질 때 생겨요. 플랭크, 버드독, 힙 브릿지를 하고, 시선은 20m 앞에 두고 가슴을 펴요. 다리로 퍼지는 통증이나 저림이 있으면 진료를 받아요.'],
        ['발목|접질', '<b>발목 염좌</b>는 직후 <b>휴식·냉찜질·압박·거상</b>을 해요. 체중을 못 싣거나 많이 붓고 멍들면 병원에 가세요. 나은 뒤에는 한 발 서기, 고무밴드 운동으로 균형을 훈련해요.'],
        ['옆구리', '<b>옆구리 통증(사이드 스티치)</b>은 식후 바로 달리거나 호흡이 얕을 때 생겨요. 속도를 낮추고 통증 반대쪽 날숨에 맞춰 깊게 내쉬며, 아픈 부위를 손으로 눌러요. 달리기 1~2시간 전에는 식사를 끝내요.'],
        ['물집|발톱', '<b>물집·발톱 멍</b>은 신발이 크거나 작을 때, 양말이 젖을 때 생겨요. 신발은 발가락 앞에 엄지 한 마디 여유가 있게, 얇고 땀 배출이 좋은 러닝 양말을 신어요. 물집은 터뜨리지 말고 밴드로 보호해요.']
      ];
      for (var i = 0; i < B.length; i++) if (new RegExp(B[i][0]).test(qs)) { hit = true; L = L.concat(B[i].slice(1)); break; }
      if (!hit) L.push('통증 부위를 같이 알려 주시면(무릎, 정강이, 발바닥, 아킬레스, 종아리, 허리, 엉덩이 등) 더 맞는 답을 드릴 수 있어요. 일반 원칙은 이래요.', '- 통증이 <b>달리면서 점점 심해지거나 절뚝이게 되면</b> 바로 멈춰요.', '- 가벼운 뻐근함은 거리·속도를 줄이고 쉬면서 근력·스트레칭으로 다뤄요.');
      L.push('아래 중 하나라도 있으면 <b>쉬고 진료를 받으세요</b>: 체중을 못 싣는 통증, 밤·휴식 중에도 이어지는 통증, 붓기·열감·멍, 2주 이상 낫지 않음, 뼈 한 곳을 누르면 찌르듯 아픔, 저림·힘 빠짐.');
      L.push('저는 진단을 할 수 없어요. 일반적인 가이드로만 참고해 주세요.');
      var rr = A.state.runs.filter(function (r) { return r.date >= A.addDays(A.todayKey(), -6); }); if (rr.length >= 5) L.push('최근 7일에 ' + rr.length + '번 달렸어요. 연속으로 많이 달렸다면 이틀쯤 쉬는 것부터 해 보세요.');
      return H(L);
    } });

  add({ id: 'recovery', k: ['!쉬어야', '!쉬는', '!휴식', '!피곤', '!몸이무거', '!무거워', '!근육통', '!지쳐', '!지친', '!컨디션', '!안풀려', '!오버트레이닝', '!회복', '!며칠쉬', '!몇일쉬', '!쉬어도', '!다리가무', '!다리가뻐'], rel: ['주간 거리는 얼마나 늘려도 돼요?', '근력 운동은 뭐가 좋아요?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), t = c.t, L = [], r7 = A.state.runs.filter(function (r) { return r.date >= A.addDays(t, -6); }), streak = 0, d = t;
      while (A.state.runs.some(function (r) { return r.date === d; })) { streak++; d = A.addDays(d, -1); }
      if (streak === 0) { d = A.addDays(t, -1); while (A.state.runs.some(function (r) { return r.date === d; })) { streak++; d = A.addDays(d, -1); } }
      var bad = r7.filter(function (r) { return r.feel && r.feel <= 2; }).length, ws = A.weekStart(t), thisW = A.kmIn(ws, A.addDays(ws, 6)), prev = 0; for (var i = 1; i <= 4; i++) prev += A.kmIn(A.addDays(ws, -7 * i), A.addDays(ws, -7 * i + 6)); prev /= 4;
      var hard = r7.filter(function (r) { var cl = A.classify(r, c); return cl && (cl.k === 'tempo' || cl.k === 'fast'); }).length;
      L.push('내 기록으로 보면(최근 7일): 러닝 ' + r7.length + '번, ' + A.kmTxt(rd(r7.reduce(function (s, r) { return s + r.km; }, 0), 1)) + 'km' + (streak >= 3 ? ', <b>' + streak + '일 연속</b> 달리는 중' : '') + (hard ? ', 힘든 강도 ' + hard + '번' : '') + (bad ? ', 컨디션이 무거웠다고 남긴 날 ' + bad + '번' : '') + '이에요.');
      var score = (streak >= 4 ? 2 : streak >= 3 ? 1 : 0) + (bad >= 2 ? 2 : bad ? 1 : 0) + (hard >= 2 ? 1 : 0) + (prev > 0 && thisW > prev * 1.3 ? 1 : 0);
      if (/근육통|뻐근|다리가무|다리가뻐/.test(q.replace(/\s+/g, ''))) L.push('근육통(지연성 근육통)은 새로운 자극 후 24~72시간에 가장 심해요. 가볍게 걷기, 스트레칭, 따뜻한 샤워, 단백질·수분 보충이 도움이 되고 <b>이지런은 괜찮아요</b>. 날카로운 통증이면 부상 쪽이니 쉬세요.');
      if (score >= 3) L.push('<b>오늘은 쉬는 쪽을 추천해요.</b> 연속 훈련과 강도, 컨디션 신호가 겹쳤어요. 하루 이틀 쉬면 오히려 다음 훈련이 좋아져요.');
      else if (score >= 1) L.push('<b>가볍게 달리거나 쉬는 것</b>이 좋아 보여요. 편한 이지런 20~30분이나 걷기로 하고, 몸이 안 풀리면 중간에 멈춰도 돼요.');
      else L.push('기록상 큰 피로 신호는 없어요. 계획대로 하되 몸의 느낌을 우선해요.');
      L.push('쉬어야 하는 신호: 아침 안정 시 심박이 평소보다 5bpm 이상 높음, 같은 페이스가 유난히 힘듦, 수면 악화, 계속되는 다리 무거움, 의욕 저하. 이 중 2~3개가 3일 이상 가면 하루가 아니라 <b>며칠 거리를 줄여요</b>.', '일주일에 최소 1~2일은 완전히 쉬고, 3~4주마다 한 주는 거리를 20~30% 줄이는 게 좋아요.');
      return H(L);
    } });

  add({ id: 'volume', k: ['!거리늘', '!거리를늘', '!10%', '!십퍼', '!주간거리', '!몇km뛰어야', '!몇킬로뛰어야', '!일주일에몇', '!주몇번', '!주몇회', '!몇번달려', '!몇번뛰어', '!횟수', '!달리는날'], rel: ['쉬어야 할까요?', '롱런은 몇 km까지 늘려요?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), g = c.g, L = [], wg = A.weekGoal(A.weekStart(c.t));
      L.push('거리는 <b>한 주에 10% 안팎(많아야 15%)</b>만 늘리고, 3~4주마다 한 주는 20~30% 줄여 회복하는 게 안전해요. 거리·강도·횟수를 한꺼번에 늘리지 마세요.');
      if (c.avg28 > 0) L.push('내 최근 4주 평균은 주 <b>' + A.kmTxt(rd(c.avg28, 1)) + 'km</b>(러닝 ' + c.cnt28 + '번)이고, 이번 주 목표는 ' + A.kmTxt(wg.km) + 'km예요' + (wg.reason ? ' (' + esc(wg.reason.replace(/\.$/, '')) + ')' : '') + '. 지금 기준으로 다음 주는 <b>' + A.kmTxt(rd(Math.max(c.avg28 * 1.1, c.avg28 + 1), 1)) + 'km</b> 정도까지가 무리 없어요.');
      L.push('횟수는 주 3~4번이 효율적이에요. 하프 목표라면 <b>이지런 2번 + 퀄리티(템포) 1번 + 롱런 1번</b>이 기본이에요. 내가 정한 횟수는 주 ' + g.perWeek + '번이에요(목표 설정에서 바꿔요).');
      L.push('하프를 목표로 하면 피크 주간 거리는 보통 주 30~45km(주 3~4번 기준 25~35km도 가능), 롱런은 16~19km까지가 일반적이에요.');
      return H(L);
    } });

  add({ id: 'longrun', k: ['!!롱런은몇', '!!롱런을몇', '!!롱런몇', '!!롱런거리', '!!롱런늘', '!롱런길이', '!긴거리', '!몇km까지', '!최장거리', '!장거리'], rel: ['롱런은 어떻게 해요?', '하프 훈련 계획이 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), g = c.g, L = [], rm = A.roadmap(c);
      L.push('롱런은 평소 가장 길게 달린 거리의 <b>10~15%씩</b> 늘려요. 3~4주 뒤에는 한 번 줄여서 회복해요.');
      var lg = Math.max.apply(null, [0].concat(A.state.runs.map(function (r) { return r.km; })));
      if (lg > 0) L.push('내 기록의 가장 먼 거리는 <b>' + A.kmTxt(lg) + 'km</b>' + (c.longest ? ', 최근 4주 최장은 ' + A.kmTxt(c.longest) + 'km' : '') + '예요. 다음 롱런은 약 <b>' + A.kmTxt(half(Math.max(lg, c.longest) * 1.1)) + 'km</b>까지 가능해요.');
      if (rm) L.push('대회 로드맵의 롱런 목표는 최대 <b>' + A.kmTxt(rm.peakLong) + 'km</b>(대회 3~4주 전)예요. 대회 거리 전체를 훈련에서 달릴 필요는 없어요.');
      else if (g.dist >= 15) L.push('하프를 준비한다면 롱런은 16~19km까지(대회 3~4주 전) 늘리면 충분해요. 21km를 미리 달릴 필요는 없어요.');
      L.push('롱런은 이지런 페이스보다 조금 느려도 괜찮아요. 60~75분이 넘으면 물과 에너지젤을 연습해요.');
      return H(L);
      function half(v) { return Math.round(v * 2) / 2; }
    } });

  add({ id: 'plan', k: ['!완주하려', '!완주할', '!풀코스', '!풀마라톤', '!몇주훈련', '!얼마나훈련', '!훈련해야', '!하프훈련', '!하프계획', '!대회준비', '!훈련계획', '!로드맵', '!d-day', '!몇주남', '!대회까지', '!피크', '!빌드', '!훈련단계', '!훈련기간'], rel: ['테이퍼링은 어떻게 해?', '대회 당일 전략 알려줘'],
    run: function (q, e, A) {
      var c = A.coachCtx(), g = c.g, rm = A.roadmap(c), L = [], ds = dists(q), asked = ds.length ? ds[0] : 0;
      var GU = function (d) { // 거리별 일반 가이드
        var o = d >= 40 ? { n: '풀마라톤', w: '16~20주', wk: '주 40~70km', lg: '30~32km(대회 3주 전)', ex: '하프를 완주해 본 경험과 6개월 이상의 꾸준한 러닝이 있으면 안전해요. 롱런 후반에 힘이 빠지는 구간을 이겨 내는 연습(보급·페이스 조절)이 핵심이에요.' }
          : d >= 15 ? { n: '하프', w: '12~16주', wk: '주 25~45km', lg: '16~19km(대회 3주 전)', ex: '주 3~4번 달리고, 주 1회 템포런과 주 1회 롱런을 넣어요.' }
          : d >= 8 ? { n: '10km', w: '8~12주', wk: '주 20~35km', lg: '12~14km', ex: '주 3~4번, 템포런과 인터벌을 번갈아 넣어요.' }
          : { n: '5km', w: '6~8주', wk: '주 15~25km', lg: '8~10km', ex: '주 3번이면 충분하고, 짧은 인터벌로 속도를 키워요.' };
        var r = ['<b>' + o.n + ' 준비(일반 가이드)</b>', '- 준비 기간: <b>' + o.w + '</b> (기초 → 빌드 → 피크 → 테이퍼 2주)', '- 주간 거리: <b>' + o.wk + '</b> (이 정도까지 천천히 늘려요)', '- 가장 긴 롱런: <b>' + o.lg + '</b>', '- ' + o.ex];
        if (c.avg28 > 0) r.push('내 최근 4주 평균은 주 ' + A.kmTxt(rd(c.avg28, 1)) + 'km예요. 목표 설정에 대회 날짜를 넣으면 이 훈련량까지 주 10%씩 늘리는 주간 계획을 로드맵이 자동으로 짜 줘요.');
        return r;
      };
      if (asked && !(g.dist > 0 && Math.abs(asked - g.dist) < 1)) return H(GU(asked).concat(['목표 설정에 이 대회의 거리와 날짜를 넣으면 주간 계획을 자동으로 짜 드려요.']));
      if (!(g.dist > 0 && g.date)) return H(GU(21.0975).concat(['목표 설정에서 대회 거리·목표 기록·날짜를 입력하면 대회일까지 주간 계획을 자동으로 짜 드려요.']));
      if (!rm) return H(['대회 날짜가 지났어요. 새 목표를 입력해 주세요.']);
      var lf = A.dayDiff(c.t, g.date), wsNow = A.weekStart(c.t), cur = rm.weeks.filter(function (w) { return w.ws === wsNow; })[0], PH = { base: '기초', build: '빌드', peak: '피크', deload: '회복 주', taper: '테이퍼', race: '대회 주' };
      L.push(A.distName(g.dist) + ' 대회까지 <b>D-' + lf + '(약 ' + Math.round(lf / 7) + '주)</b>예요.');
      if (cur) L.push('이번 주는 <b>' + PH[cur.phase] + ' 단계</b>, 주간 목표 ' + A.kmTxt(A.weekGoal(wsNow).km) + 'km, 롱런 ' + A.kmTxt(cur.long) + 'km예요.');
      L.push('로드맵에서 가장 많이 달리는 주는 <b>' + A.kmTxt(rm.peak) + 'km</b>, 가장 긴 롱런은 <b>' + A.kmTxt(rm.peakLong) + 'km</b>예요.');
      L.push('다음 몇 주:'); rm.weeks.slice(0, 5).forEach(function (w) { L.push('- ' + A.dshort(w.ws) + ' 주: ' + A.kmTxt(w.km) + 'km · 롱런 ' + A.kmTxt(w.long) + 'km · ' + PH[w.phase]); });
      L.push('자세한 단계별 그래프는 화면의 “대회 로드맵” 카드에서 볼 수 있어요.');
      return H(L);
    } });

  add({ id: 'race', k: ['!대회당일', '!대회전략', '!레이스전략', '!레이스', '!대회날', '!대회전날', '!대회아침', '!당일', '!출발', '!초반', '!오버페이스', '!네거티브', '!페이스전략', '!준비물', '!대회에서', '!테이퍼', '!마지막롱런', '!대회앞'], rel: ['대회 날 뭐 먹어요?', '하프 훈련 계획이 어떻게 돼?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), g = c.g, qs = q.replace(/\s+/g, ''), L = [], gp = c.goalPace;
      if (/테이퍼|마지막롱런|대회앞/.test(qs)) {
        L.push('<b>테이퍼링</b>은 대회 전 훈련량을 줄여 피로를 빼는 기간이에요.', '- 하프: 10~14일 전부터. 2주 전 주간 거리 약 75%, 1주 전 약 50~60%', '- 마지막 롱런은 대회 <b>2~3주 전</b>에(하프는 16~19km). 대회 주에는 롱런을 하지 않아요.', '- 강도는 조금 남겨요. 짧은 빠른 구간(스트라이드, 1km 목표 페이스 몇 번)으로 감각만 유지.', '- 새로운 신발·음식·훈련은 시도하지 않아요. 수면을 우선해요.');
        if (g.date) L.push('내 대회는 D-' + A.dayDiff(c.t, g.date) + '이에요. 앱의 로드맵도 이 구조로 자동 조정돼요.');
        return H(L);
      }
      L.push('<b>대회 당일 전략(하프 기준)</b>');
      if (gp) L.push('- 목표 페이스는 <b>' + A.pr(gp) + '/km</b>. 1~3km는 이보다 5~10초 <b>느리게</b> 시작하고, 흐름을 보며 맞춰요. 처음 흥분해서 빠르게 달리면 후반에 크게 무너져요.');
      else L.push('- 1~3km는 목표 페이스보다 5~10초 느리게 시작해요. 처음 흥분해서 빠르게 달리면 후반에 무너져요.');
      L.push('- 전반(~10km)은 <b>힘을 아끼고</b>, 15km부터 “진짜 레이스”라고 생각해요. 후반을 같거나 빠르게(네거티브 스플릿).', '- 일정한 페이스가 가장 효율적이에요. 오르막은 속도보다 같은 힘, 내리막에서 무리하게 가속하지 않아요.', '- 보급: 5km 부근부터 물을 조금씩, 에너지젤은 대개 40~45분과 80분쯤 1개씩(연습한 것만).', '- 시계 페이스보다 <b>구간 평균 페이스와 호흡</b>을 봐요. 대회 GPS는 코스 오차로 1~2% 더 길게 나올 수 있어요.');
      L.push('<b>전날·당일 아침</b>', '- 전날: 평소 먹던 탄수화물 위주 식사(밥·면), 새로운 음식 금지, 물은 충분히, 일찍 자기', '- 당일: 출발 2~3시간 전 식사(밥·바나나·빵 등 평소 먹던 것), 출발 전 화장실, 워밍업 10분 조깅과 가속주 2번', '- 준비물: 신고 훈련한 신발·양말, 번호표 핀, 젤, 바셀린(마찰 부위), 날씨에 맞는 옷, 물건 보관 계획');
      if (g.date) { var lf = A.dayDiff(c.t, g.date); if (lf >= 0 && lf <= 14) L.push('대회가 ' + lf + '일 남았어요. 지금은 <b>훈련을 늘릴 때가 아니라 몸을 회복시킬 때</b>예요.'); }
      return H(L);
    } });

  add({ id: 'nutrition', k: ['!!뭐먹', '!!뭘먹', '!!먹어요', '!먹어', '!먹을', '!식단', '!식사', '!밥', '!젤', '!에너지', '!보급', '!수분', '!물을', '!공복', '!탄수화물', '!단백질', '!카페인', '!전해질', '!이온음료', '!간식', '!바나나', '!배고', '!카보'], rel: ['대회 날 뭐 먹어요?', '러닝 후엔 뭘 먹어요?'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, ''), L = [];
      if (/러닝후|달리고난|운동후|회복식|끝나고|단백질/.test(qs)) { L.push('<b>러닝 후 회복식</b>', '- 30~60분 안에 <b>탄수화물 + 단백질</b>(대략 3~4 : 1)을 먹어요. 예: 우유+바나나, 닭가슴살 주먹밥, 초코우유, 요거트와 과일.', '- 단백질은 한 번에 20~30g, 하루 체중 kg당 1.2~1.6g 정도가 적당해요.', '- 물을 충분히, 땀을 많이 흘렸다면 소금기 있는 국물이나 이온음료도 좋아요.'); }
      else if (/대회/.test(qs) || /카보|탄수화물/.test(qs)) { L.push('<b>대회 전후 식사(하프)</b>', '- 전날과 전전날: 평소보다 밥·면·빵을 조금 늘려요(과식하지 않고, 기름진 음식과 새로운 음식은 피해요).', '- 당일 아침: 출발 2~3시간 전에 소화 잘 되는 탄수화물(밥, 빵+잼, 바나나, 죽). 연습 때 먹어 본 것만.', '- 출발 15~30분 전 물 200~300ml, 필요하면 젤 1개.', '- 레이스 중: 40~45분쯤 젤 1개, 이후 40분마다 1개 + 물과 함께.'); }
      else if (/공복/.test(qs)) { L.push('<b>공복 러닝</b>은 30~45분 가벼운 이지런이라면 괜찮은 사람이 많아요. 하지만 <b>빠른 훈련·긴 러닝·대회 연습</b>은 먹고 달려야 성능이 나와요. 어지럽거나 힘이 빠지면 바나나 한 개 정도라도 먹고 가요. 체중 감량이 목적이어도 공복이 더 효과적이라는 근거는 부족해요.'); }
      else if (/수분|물|전해질|이온/.test(qs)) { L.push('<b>수분</b>', '- 달리기 2시간 전 물 400~500ml, 출발 직전 소량.', '- 러닝 중: 60분 미만은 목마를 때 소량. 60분 이상이면 15~20분마다 100~200ml.', '- 땀이 많거나 더운 날, 90분 이상은 전해질(소금) 보충이 좋아요.', '- 소변 색이 연한 노란색이면 적당해요. 진하면 부족해요.'); }
      else if (/젤|에너지|보급/.test(qs)) { L.push('<b>에너지 보충</b>', '- 60분 이내 러닝은 보급이 꼭 필요하진 않아요.', '- 하프(약 2시간 안팎)는 <b>젤 1~3개</b>(탄수화물 30~60g/시간). 40~45분쯤 첫 젤, 이후 약 35~40분 간격.', '- 젤은 물과 함께, 훈련(롱런)에서 먼저 시험해 보세요. 대회 때 처음 먹지 않아요.'); }
      else if (/카페인/.test(qs)) { L.push('<b>카페인</b>은 체중 kg당 3mg 정도(커피 1~2잔)를 출발 45~60분 전에 먹으면 집중력과 지구력에 도움이 되는 경향이 있어요. 평소 안 마시던 사람은 대회 때 처음 시도하지 마세요. 심박 증가나 위장 불편이 올 수 있어요.'); }
      else { L.push('<b>러닝과 식사 기본</b>', '- 달리기 2~3시간 전 식사(탄수화물 중심, 지방·섬유질 적게), 1시간 전이면 바나나·빵 정도 가벼운 간식', '- 달린 후 30~60분 안에 탄수화물+단백질', '- 평소 식단은 탄수화물 50~60%, 단백질 충분히(체중 kg당 1.2~1.6g), 과일·채소로 비타민·미네랄', '- 대회 전 <b>새로운 음식은 금지</b>예요.'); }
      return H(L);
    } });

  add({ id: 'shoes', k: ['!러닝화', '!신발', '!운동화', '!쿠션', '!카본', '!양말', '!교체', '!깔창', '!발볼', '!사이즈'], rel: ['무릎이 아파요', '발톱이 아파요'],
    run: function (q, e, A) {
      var tot = rd(A.state.runs.reduce(function (s, r) { return s + r.km; }, 0), 0), L = [];
      L.push('<b>러닝화 교체 주기</b>는 대개 <b>600~800km</b>(체중이 무겁거나 쿠션이 얇은 신발은 500km 안팎)예요. 밑창이 심하게 닳거나, 쿠션이 죽었거나, 달린 뒤 무릎·정강이가 전보다 아프면 교체 시기예요.' + (tot > 0 ? ' 앱에 기록된 누적 거리는 ' + A.kmTxt(tot) + 'km예요(신발별로 따로 세지는 않아요).' : ''));
      L.push('- <b>사이즈</b>: 평소 신발보다 5~10mm 커야 해요. 발이 붓고 앞으로 밀리기 때문이에요. 발가락 앞에 엄지손가락 한 마디 여유.', '- <b>쿠션화(데일리)</b>: 이지런·롱런용. 두 켤레를 번갈아 신으면 신발 수명과 부상 예방에 좋아요.', '- <b>카본(레이싱)화</b>: 대회와 빠른 훈련 몇 번에만 신어요. 다리 힘이 약하면 오히려 부담될 수 있고, 대회 전에 2~3번 신어 보고 적응해요.', '- <b>양말</b>: 면보다 얇은 합성·메리노 소재가 물집을 줄여 줘요.');
      return H(L);
    } });

  add({ id: 'strength', k: ['!근력', '!스트레칭', '!코어', '!스쿼트', '!런지', '!폼롤러', '!웨이트', '!크로스트레이닝', '!요가', '!필라테스', '!자전거', '!수영', '!보강운동', '!플랭크', '!풀업'], rel: ['워밍업은 어떻게 해요?', '무릎이 아파요'],
    run: function (q, e, A) {
      return H(['러너의 근력 운동은 <b>주 2회, 20~30분</b>이면 충분해요. 달리기와 같은 날이면 달린 후에, 퀄리티 훈련 전날은 피해요.', '- <b>엉덩이·다리</b>: 스쿼트, 런지, 힙 브릿지, 싱글 레그 데드리프트, 스텝업 (각 10~12회 × 2~3세트)', '- <b>종아리·발목</b>: 카프 레이즈(한 발도), 뒤꿈치를 천천히 내리기', '- <b>코어</b>: 플랭크 30~60초, 사이드 플랭크, 버드독, 데드버그', '- <b>힙 안정</b>: 클램셸, 사이드 레그 레이즈, 밴드 걷기(중둔근)', '스트레칭은 달리기 전엔 <b>동적</b>(레그 스윙, 하이니, 런지 워크), 후에는 <b>정적</b>(종아리·햄스트링·고관절 굴곡근 20~30초)이 좋아요.', '쉬는 날 자전거·수영·걷기 같은 <b>크로스 트레이닝</b>은 충격 없이 체력을 유지해 줘요.']); } });

  add({ id: 'warmup', k: ['!워밍업', '!준비운동', '!쿨다운', '!정리운동', '!몸풀기', '!달리기전에', '!달리고나서'], rel: ['근력 운동은 뭐가 좋아요?', '템포런은 어떻게 해?'],
    run: function () { return H(['<b>워밍업(약 10분)</b>', '- 5분 걷기 또는 아주 느린 조깅', '- 동적 스트레칭 3~5분: 레그 스윙, 하이니, 런지 워크, 발목 돌리기', '- 템포·인터벌·대회 날은 가속주(20초 가볍게 속도 올리기) 2~4번', '<b>쿨다운(5~10분)</b>', '- 걷거나 아주 천천히 조깅해 심박을 내려요.', '- 그 뒤 종아리·햄스트링·허벅지 앞·엉덩이를 20~30초씩 정적 스트레칭해요.', '편한 이지런은 처음 5분을 천천히 달리는 것이 곧 워밍업이에요.']); } });

  add({ id: 'form', k: ['!자세', '!호흡', '!숨이', '!숨차', '!착지', '!팔치기', '!팔을', '!보폭', '!케이던스', '!미드풋', '!앞꿈치', '!뒤꿈치착지', '!코로', '!입으로', '!시선', '!러닝폼'], rel: ['케이던스가 뭐야?', '무릎이 아파요'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, '');
      if (/호흡|숨/.test(qs)) return H(['<b>호흡</b>', '- 코와 입을 함께 써도 돼요. 입으로 깊게 내쉬는 게 중요해요(날숨).', '- 리듬: 이지런은 3걸음 들숨 + 3걸음 날숨(3:3), 빨라지면 2:2, 인터벌에서는 2:1.', '- 숨이 차서 말을 못 한다면 <b>너무 빠른 거예요</b>. 속도를 낮춰요.', '- 복식호흡(배가 부풀게)이 얕은 가슴 호흡보다 효율적이에요.']);
      return H(['<b>러닝 자세 기본</b>', '- <b>시선</b>은 15~20m 앞, 턱은 가볍게, 어깨는 힘을 빼요.', '- <b>팔</b>은 90도로 가볍게 앞뒤로(몸 중심선을 넘지 않게), 주먹은 달걀을 쥔 느낌.', '- <b>상체</b>는 발목에서부터 아주 조금 앞으로 기울여요(허리를 숙이지 않기).', '- <b>착지</b>는 발이 몸 바로 아래에 떨어지게. 뒤꿈치·미드풋 어느 쪽이든 <b>몸보다 앞에 멀리 딛지 않는 것</b>이 핵심이에요. 억지로 앞꿈치 착지로 바꾸면 종아리·아킬레스를 다칠 수 있어요.', '- <b>케이던스</b>(분당 걸음 수)는 160~180 사이가 많아요. 보폭이 너무 크면 5% 정도 올려 보세요.', '자세를 바꾸려면 한꺼번에 하지 말고 한 가지씩, 짧은 구간에서 연습해요.']); } });

  add({ id: 'weight', k: ['!체중', '!다이어트', '!살빼', '!살이', '!감량', '!지방', '!칼로리소모', '!칼로리가', '!몸무게'], rel: ['이번 달 칼로리는?', '러닝 후엔 뭘 먹어요?'],
    run: function (q, e, A) {
      var rs = A.state.runs.filter(function (r) { return r.kcal > 0; }), L = [];
      L.push('러닝 소모 칼로리는 대략 <b>체중(kg) × 거리(km) × 1</b> 정도예요(70kg이 10km를 달리면 약 700kcal).');
      if (rs.length) { var kk = rs.reduce(function (s, r) { return s + r.kcal; }, 0), km = rs.reduce(function (s, r) { return s + r.km; }, 0); L.push('내 기록(칼로리가 있는 ' + rs.length + '번)에서는 1km당 평균 <b>' + Math.round(kk / km) + 'kcal</b>예요.'); }
      L.push('- 체중 감량은 <b>식단이 70%</b>예요. 달리기만으로 많이 빼려 하면 배가 고파져 더 먹게 돼요.', '- 한 주에 0.25~0.5kg씩이 건강한 속도예요(하루 300~500kcal 적자).', '- 이지런 위주로 거리를 천천히 늘리고, 근력 운동을 같이 하면 근육 손실을 막아요.', '- 체중이 줄면 같은 노력에서 페이스는 빨라지지만, 무리한 감량은 부상과 피로를 불러요.');
      return H(L);
    } });

  add({ id: 'time', k: ['!아침에', '!저녁에', '!새벽', '!밤에', '!야간', '!몇시에', '!시간대', '!언제달', '!수면', '!잠을', '!잠이'], rel: ['더울 땐 어떻게 달려요?', '쉬어야 할까요?'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, '');
      if (/수면|잠/.test(qs)) return H(['수면은 훈련만큼 중요해요. <b>하루 7~9시간</b>, 힘든 훈련 주에는 더 자요. 수면이 부족하면 같은 페이스에서 심박이 오르고, 회복이 느려지고, 부상 위험이 커져요. 늦은 시간 카페인과 화면을 줄이고, 대회 전 3일은 특히 일찍 자요(대회 전날은 잠이 안 와도 괜찮아요. 그 전날 잠이 더 중요해요).']);
      return H(['<b>달리는 시간은 “꾸준히 할 수 있는 때”가 정답</b>이에요. 장단점은 이래요.', '- <b>아침</b>: 시원하고 일정이 안 밀려요. 몸이 뻣뻣하니 워밍업을 길게, 아침 식사는 가볍게(바나나 정도).', '- <b>저녁</b>: 몸이 풀려 있어 속도를 내기 좋고 기록이 잘 나와요. 너무 늦으면 수면에 영향을 줘요.', '- 대회가 아침이라면 <b>대회 2~3주 전부터 같은 시간대에 달려</b> 몸을 적응시키세요.', '- 야간에는 밝은 색 옷과 반사 용품, 헤드램프를 쓰고, 이어폰 볼륨을 낮춰 주변 소리를 들어요.']); } });

  add({ id: 'faster', k: ['!빨라지', '!빨라져', '!빨라질', '!빨리뛰', '!빨리달', '!기록단축', '!기록향상', '!기록이안', '!정체', '!늘지않', '!안늘어', '!속도를올', '!속도올', '!더빨리', '!페이스를올', '!페이스올', '!페이스를줄', '!실력향상', '!빨리달리'], rel: ['템포런은 어떻게 해?', '이지런이 너무 빠른가요?'],
    run: function (q, e, A) {
      var c = A.coachCtx(), L = ['빨라지는 방법은 의외로 단순해요.', '- <b>이지런을 정말 편하게</b>(전체 거리의 약 80%). 대부분 러너가 이지런을 너무 빨리 달려서 정체돼요.', '- <b>주 1회 템포런</b>(역치 페이스 끌어올리기), 격주로 <b>인터벌</b>', '- <b>주 1회 롱런</b>으로 지구력', '- 주간 거리를 <b>천천히 꾸준히</b>(10%씩) 늘리기', '- 주 2회 근력 운동, 충분한 수면과 단백질·탄수화물', '- 한 번에 많이 하지 말고 <b>몇 달 꾸준히</b>. 보통 한 달에 1~2%씩 빨라져요.'];
      try { var adv = A.advice(c).filter(function (x) { return /이지런 비율|편한 강도 심박|역치 페이스/.test(x); }); if (adv.length) { L.push('내 기록으로 보면:'); adv.forEach(function (x) { L.push('- ' + x); }); } } catch (er) {}
      L.push('정체될 땐 ① 이지런이 너무 빠르지 않은지 ② 쉬는 날이 부족하지 않은지 ③ 수면·영양 ④ 같은 코스·같은 강도만 반복하지 않는지를 확인해요.');
      return H(L);
    } });

  add({ id: 'hrmax', k: ['!최대심박', '!220', '!나이로', '!maxhr', '!안정시심박', '!안정심박'], rel: ['내 심박 구간이 어떻게 돼요?', '심박이 너무 높게 나와요'],
    run: function (q, e, A) {
      var g = A.state.goal, L = [];
      L.push('최대 심박은 공식으로는 <b>208 − 0.7 × 나이</b>(Tanaka, 220 − 나이보다 정확)로 추정하지만 개인차가 ±10bpm 이상 나요. 가장 정확한 방법은 <b>가파른 오르막을 전력으로 달려 본 최고 심박</b>이나 시계에 기록된 최댓값이에요.');
      if (g.maxHr) L.push('내가 설정한 최대 심박은 ' + g.maxHr + 'bpm이에요.');
      if (g.lt1Hr && g.lt2Hr) L.push('역치 심박(유산소 ' + g.lt1Hr + ', 무산소 ' + g.lt2Hr + ')을 넣어 두어서, 최대 심박보다 이걸 기준으로 구간을 나누고 있어요. 이 방식이 더 정확해요.');
      L.push('<b>안정 시 심박</b>은 아침에 일어나자마자 잰 값이에요. 평소보다 5bpm 이상 높은 날이 이어지면 피로·수면 부족·감기 신호일 수 있어요.');
      return H(L);
    } });

  add({ id: 'terrain', k: ['!트레드밀', '!러닝머신', '!오르막', '!내리막', '!언덕길', '!트랙에서', '!경사', '!계단', '!산길', '!트레일', '!실내'], rel: ['날씨가 안 좋을 땐?', '무릎이 아파요'],
    run: function (q, e, A) {
      var qs = q.replace(/\s+/g, '');
      if (/트레드밀|러닝머신|실내/.test(qs)) return H(['<b>트레드밀</b>', '- 경사를 <b>1%</b>로 두면 야외 달리기와 비슷한 에너지 소모예요.', '- 같은 페이스라도 야외보다 쉽게 느껴지는 사람이 많아요. 기록 비교는 심박·체감도 같이 봐요.', '- 시선은 정면, 난간을 잡지 않아요. 선풍기를 틀어 체온을 낮춰요.', '- 지루하면 구간을 나눠 속도를 바꾸는 인터벌형 훈련이 좋아요.']);
      if (/내리막/.test(qs)) return H(['<b>내리막</b>은 무릎과 허벅지 앞쪽에 충격이 커요. 몸을 수직으로 두고 보폭을 짧게, 케이던스를 높여 브레이크를 걸지 않게 달려요. 대회 전에는 내리막 무리를 피하세요.']);
      return H(['<b>오르막</b>에서는 보폭을 줄이고 케이던스를 유지하며, <b>페이스가 아니라 같은 힘(호흡)</b>으로 올라가요. 언덕에서 느려지는 건 정상이에요. 시선은 앞 5~10m, 팔을 조금 더 흔들어요.', '완만한 언덕 반복(힐 리피트)은 근력과 달리기 효율을 키워 주는 좋은 훈련이에요.']); } });

  add({ id: 'motivation', k: ['!귀찮', '!의욕', '!하기싫', '!슬럼프', '!동기', '!꾸준히', '!지겨', '!재미없', '!나가기싫', '!포기', '!습관'], rel: ['이번 주 얼마나 달렸어?', '오늘 뭐 달려야 해?'],
    run: function (q, e, A) {
      var L = ['누구나 그런 날이 있어요. 이렇게 해 보세요.', '- <b>“10분만 나가 보자”</b>: 막상 나가면 대부분 계속 달려요. 10분만 달려도 기록은 쌓이는 거예요.', '- 목표를 <b>작게</b>: “이번 주 3번”처럼 횟수에 집중하고, 거리·속도는 그다음.', '- <b>같은 시간·같은 요일</b>로 고정하고 옷을 전날 미리 꺼내 둬요.', '- 가끔 코스를 바꾸거나, 친구와 달리거나, 좋아하는 팟캐스트·음악을 곁들여요.', '- 쉬고 싶은 날에는 <b>걷기라도</b>. 연속 기록을 끊지 않는 게 습관을 지켜 줘요.'];
      var c = A.coachCtx(); if (c.cnt28 > 0) L.push('최근 4주 동안 ' + c.cnt28 + '번, 주 평균 ' + A.kmTxt(rd(c.avg28, 1)) + 'km를 달렸어요. 이미 잘 하고 있어요.');
      return H(L);
    } });

  add({ id: 'capture', k: ['!사진인식', '!캡처', '!삼성헬스', '!사진을', '!입력방법', '!기록은어떻게', '!기록입력', '!기록하는', '!불러오기', '!글자읽'], rel: ['목표 설정은 어떻게 해?', '이번 주 계획은 어떻게 짜요?'],
    run: function () { return H(['<b>삼성헬스 캡처로 기록 입력</b>', '- “달린 것 기록하기” → “캡처 사진 고르기”에서 <b>한 번 달린 운동의 사진을 최대 8장</b> 골라요.', '- 가장 중요한 건 <b>거리가 크게 보이는 운동 첫 화면</b>(거리·시간·페이스·심박·칼로리·날짜가 있는 화면)이에요.', '- <b>구간기록</b> 화면과 맨 아래 <b>날씨</b> 화면도 같이 고르면 값을 서로 맞춰 보고 기온까지 채워요.', '- 읽은 값은 꼭 사진과 비교해서 확인하고 저장해 주세요.', '- 처음 한 번은 글자 읽기 도구(약 10MB)를 내려받아서 조금 걸려요. 그 뒤에는 이 기기 안에서 읽어요(사진은 저장하지 않아요).']); } });

  add({ id: 'appplan', k: ['!목표설정', '!목표는어떻게', '!계획짜', '!계획은어떻게', '!루틴연동', '!루틴에', '!역치입력', '!역치는어디'], rel: ['삼성헬스 사진은 어떻게 넣어요?', '이번 주 계획 알려줘'],
    run: function () { return H(['<b>목표 설정</b>: 화면 위 “목표 설정”에서 대회 거리·목표 페이스(또는 완주 기록)·날짜, 일주일에 달릴 횟수를 넣어요. 삼성헬스의 <b>유산소·무산소 역치 심박/페이스</b>를 넣으면 훈련 구간이 더 정확해져요.', '<b>주간 계획</b>: “이번 주 계획 짜기”에서 달릴 날과 거리를 정하면 루틴 화면에 그날의 “오늘 러닝”이 나타나고, 달린 거리로 자동 체크돼요.', '<b>로드맵</b>: 대회 날짜를 넣으면 기초→빌드→피크→테이퍼 주간 거리를 자동으로 짜요.']); } });

  /* ---------- 점수 계산 ---------- */
  function score(it, qs) {
    var s = 0, i, k;
    for (i = 0; i < it.k.length; i++) { k = it.k[i]; if (k.indexOf('!!') === 0) { if (qs.indexOf(k.slice(2)) >= 0) s += 5; } else if (k.charAt(0) === '!') { if (qs.indexOf(k.slice(1)) >= 0) s += 3; } else if (qs.indexOf(k) >= 0) s += 1; }
    return s;
  }
  function summary(A) { // Claude 등 다른 곳에 질문을 가져갈 때 붙이는 내 정보
    var c = A.coachCtx(), g = c.g, t = c.t, L = [];
    L.push('[내 러닝 정보]');
    if (g.dist > 0 && g.targetSec > 0) L.push('목표: ' + A.distName(g.dist) + ' ' + A.timeTxt(g.targetSec) + ' (' + A.pr(c.goalPace) + '/km)' + (g.date ? ', 대회일 ' + g.date : ''));
    L.push('최근 4주 주 평균 ' + A.kmTxt(rd(c.avg28, 1)) + 'km, 러닝 ' + c.cnt28 + '번, 한 주 최대 목표 횟수 ' + g.perWeek + '번');
    if (c.best) L.push('최근 8주 최고 러닝: ' + c.best.r.date + ' ' + A.kmTxt(c.best.r.km) + 'km ' + A.timeTxt(c.best.r.sec) + (c.best.r.hr ? ' (심박 ' + c.best.r.hr + ')' : ''));
    if (g.lt1Hr || g.lt2Hr) L.push('역치 심박 유산소 ' + (g.lt1Hr || '-') + ' / 무산소 ' + (g.lt2Hr || '-') + (g.lt1Pace ? ', 역치 페이스 ' + A.pr(g.lt1Pace) + ' / ' + (g.lt2Pace ? A.pr(g.lt2Pace) : '-') : ''));
    var rec = A.state.runs.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 5);
    if (rec.length) { L.push('최근 러닝:'); rec.forEach(function (r) { L.push('- ' + r.date + ' ' + A.kmTxt(r.km) + 'km ' + A.timeTxt(r.sec) + ' (' + A.paceTxt(r.sec, r.km) + '/km)' + (r.hr ? ' 심박 ' + r.hr : '') + (r.temp != null ? ' ' + r.temp + '°C' : '')); }); }
    return L.join('\n');
  }

  function answer(q, A) {
    var raw = String(q || '').trim();
    if (!raw) return { html: '<p>궁금한 걸 적어 주세요.</p>', rel: [], miss: false };
    var qs = raw.toLowerCase().replace(/[?？!！.,~…]/g, '').replace(/\s+/g, '');
    var scored = I.map(function (it) { return { it: it, s: score(it, qs) }; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
    // 숫자로 계산을 묻는 경우("10km를 55분에 달리면 페이스는?")는 계산을 앞에 둔다
    var hasNums = (tokens(raw).length && (dists(raw).length || /페이스/.test(raw))) || /시속|km\/h/.test(raw), asksCalc = /페이스는|페이스가|페이스로|페이스야|페이스예요|걸려|시속|속도는|몇\s*km|몇\s*키로|몇\s*킬로|달리면|뛰면|달리는데|뛰는데|km\/h/.test(raw) && !/예상|가능|달성|현실|목표/.test(raw);
    if (hasNums && asksCalc) { var pcI = I.filter(function (x) { return x.id === 'pace'; })[0]; scored = scored.filter(function (x) { return x.it.id !== 'pace'; }); scored.unshift({ it: pcI, s: 9 }); }
    // "뭐야/뜻" 같은 용어 질문은 용어 설명을 먼저 시도한다
    if (/뭐야|뭔가요|뜻|이란|무슨말|무엇|설명/.test(qs)) { var gl = I.filter(function (x) { return x.id === 'glossary'; })[0]; scored = scored.filter(function (x) { return x.it.id !== 'glossary'; }); scored.unshift({ it: gl, s: 9 }); }
    for (var i = 0; i < scored.length; i++) {
      var it = scored[i].it, html = null;
      try { html = it.run(raw, {}, A); } catch (err) { html = null; }
      if (html) return { html: html, rel: it.rel || [], miss: false, id: it.id };
    }
    var rel = ['오늘 뭐 달려야 해?', '내 하프 예상 기록은?', '이지런 페이스가 어떻게 돼?'];
    return { html: H(['그 질문은 제가 정확히 답하기 어려워요. 저는 AI가 아니라 <b>러닝 훈련·기록·페이스·부상·대회·영양·장비</b>에 대한 규칙으로 답하는 코치예요.', '질문을 이렇게 바꿔 보시거나(예: “이지런 페이스가 어떻게 돼?”, “무릎이 아파요”, “10km 55분이면 페이스는?”), 아래 버튼으로 <b>내 기록이 담긴 질문</b>을 복사해서 Claude 같은 AI에 붙여 넣어 물어볼 수 있어요.']), rel: rel, miss: true, copy: raw + '\n\n' + summary(A) };
  }
  G.COACHQA = { answer: answer, summary: summary };
})(window);
