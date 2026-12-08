/* 삼성헬스 운동 결과 캡처 읽기 v2
   - 화면을 "글자만 남기는" 흑백으로 바꿔 읽는다(밝은 글자 / 어두운 글자 두 방식). 큰 숫자·사진 위 글자도 살아난다.
   - 날짜 줄은 따로 잘라 크게 읽는다. 구간기록 표, 날씨 화면도 읽는다.
   - 여러 번 읽은 값을 서로 맞춰 보고(거리×페이스≈시간, 칼로리≈거리×80 안팎) 가장 맞는 값을 고른다. */
(function (G) {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function r2(x) { return Math.round(x * 100) / 100; }

  /* ---------- 사진 → 흑백 ---------- */
  function lum(a, i) { return a[i] * .299 + a[i + 1] * .587 + a[i + 2] * .114; }
  // mode 'bright': T 이상으로 밝은 픽셀을 글자(검정)로. 'dark': T 이하로 어두운 픽셀을 글자로. 영역(x0..y1은 0~1 비율)과 배율 지정 가능
  function binarize(img, o) {
    var x0 = o.x0 || 0, y0 = o.y0 || 0, x1 = o.x1 || 1, y1 = o.y1 || 1, sc = o.scale || 1;
    var sw = Math.round(img.width * (x1 - x0)), sh = Math.round(img.height * (y1 - y0)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * sc)); c.height = Math.max(1, Math.round(sh * sc));
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, img.width * x0, img.height * y0, sw, sh, 0, 0, c.width, c.height);
    var d = x.getImageData(0, 0, c.width, c.height), a = d.data, bright = o.mode !== 'dark', T = o.T;
    for (var i = 0; i < a.length; i += 4) { var g = lum(a, i), on = bright ? g >= T : g <= T, v = on ? 0 : 255; a[i] = a[i + 1] = a[i + 2] = v; }
    x.putImageData(d, 0, 0); return c;
  }
  function meanLum(img) {
    var c = document.createElement('canvas'); c.width = 48; c.height = 96;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 48, 96);
    var a = x.getImageData(0, 0, 48, 96).data, s = 0; for (var i = 0; i < a.length; i += 4) s += lum(a, i);
    return s / (a.length / 4);
  }
  function loadImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  /* ---------- 글자 → 항목 ---------- */
  function norm(raw) {
    return String(raw).replace(/[′’‘ʹ´`ʼ]/g, "'").replace(/[″”“]/g, '"').replace(/''/g, '"').replace(/[：;]/g, ':').replace(/㎞/g, 'km');
  }
  function parseDateText(t, H) {
    var m = String(t).match(/(20\d\d)\D{0,3}(\d{1,2})\s*월\s*(\d{1,2})/);
    if (!m) return null;
    var mo = +m[2], dd = +m[3], ds = m[1] + '-' + pad(mo) + '-' + pad(dd);
    if (mo < 1 || mo > 12 || dd < 1 || dd > 31 || !H.isDate(ds) || ds > H.today) return null;
    return ds;
  }
  function parseOne(raw, H) {
    var t = norm(raw), lines = t.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean), out = { kind: '' }, m, i;
    // 구간기록 표: "1  07:51  1.00  136  07'51"" 같은 줄
    var splits = [];
    var prevIdx = 0;
    lines.forEach(function (ln) {
      var mm = ln.match(/^\D{0,2}(\d{1,3})\s+(\d{1,2}):(\d{2})\s+(\d{1,3}\.\d{1,2})(?:\s|$)/), idx = 0;
      if (mm) idx = +mm[1];
      else if (prevIdx > 0) { // 번호 글자가 깨진 줄("거  01:51  0.36")은 앞 줄 다음 번호로 본다
        mm = ln.match(/^\D{1,3}\s+(\d{1,2}):(\d{2})\s+(\d{1,2}\.\d{2})(?:\s|$)/);
        if (mm) { mm = [mm[0], String(prevIdx + 1), mm[1], mm[2], mm[3]]; idx = prevIdx + 1; }
      }
      if (mm && idx > 0 && idx <= prevIdx) { idx = prevIdx + 1; mm[1] = String(idx); } // 표는 번호가 이어지므로 "11"이 "1"로 읽힌 경우를 바로잡는다
      if (mm && +mm[1] <= 300 && +mm[4] <= 50 && +mm[4] > 0) {
        prevIdx = +mm[1];
        var sp0 = { i: +mm[1], sec: (+mm[2]) * 60 + (+mm[3]), km: +mm[4] }, rest = ln.slice(mm[0].length), pm2 = rest.match(/(\d{1,2})\s*['°]\s*(\d{2})/), hm2 = rest.match(/^\s*(\d{2,3})(?=\s|$)/);
        if (hm2 && +hm2[1] >= 60 && +hm2[1] <= 230) sp0.hr = +hm2[1];
        if (pm2 && +pm2[1] >= 2) sp0.pace = (+pm2[1]) * 60 + (+pm2[2]);
        splits.push(sp0);
      }
    });
    if (splits.length >= 2) { out.kind = 'splits'; out.splits = splits; return out; }
    var iDetail = -1; for (i = 0; i < lines.length; i++) if (/상세\s*정보|운동\s*시간|평균\s*페이스/.test(lines[i])) { iDetail = i; break; }
    var head = iDetail > 0 ? lines.slice(0, iDetail).join('\n') : lines.slice(0, 9).join('\n');
    var body = iDetail >= 0 ? lines.slice(iDetail).join('\n') : lines.join('\n');
    // 큰 글씨 거리 "5.10 km"
    var kmc = [];
    var scan = function (s) { s.replace(/(\d{1,3})\s*[.,]\s*(\d{2})\s*k/gi, function (all, a, b) { var v = parseFloat(a + '.' + b); if (v >= 0.1 && v <= 100) kmc.push(v); return all; }); };
    scan(head); if (!kmc.length && iDetail >= 0) scan(body);
    if (kmc.length) out.km = kmc[0];
    var dh = parseDateText(head.replace(/(20\d\d)\s*\S?\s*(\d{1,2})\s*[월H]/, '$1년 $2월'), H); if (dh) out.date = dh;
    // 요약 카드(운동 시간 / 평균 페이스 / 심박 / 칼로리)
    var isSummary = iDetail >= 0 && /상세\s*정보/.test(t);
    var bt = body.replace(/오[전후]\s*\d{1,2}\s*:?\s*\d{2}/g, ' ').replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
    var tm = bt.match(/(?:^|[^\d:])(\d{1,2}):(\d{2}):(\d{2})(?![\d:])/);
    if (tm) out.sec = (+tm[1]) * 3600 + (+tm[2]) * 60 + (+tm[3]);
    else if (iDetail >= 0 && (tm = bt.match(/(?:^|[^\d:])(\d{1,3}):(\d{2})(?![\d:])/))) out.sec = (+tm[1]) * 60 + (+tm[2]);
    var pm = bt.match(/(\d{1,2})\s*'\s*(\d{2})/); if (pm && +pm[1] >= 2) out.pace = (+pm[1]) * 60 + (+pm[2]);
    var hr = [], kc = [];
    var hm = bt.match(/(\d{2,3})\s*[a-z]{2,4}\b/i); if (hm && +hm[1] >= 40 && +hm[1] <= 220 && !/^k/i.test(bt.slice(hm.index + hm[1].length).trim())) hr.push(+hm[1]);
    var kk = bt.match(/(\d{2,4})\s*k(?!m)[a-z]{0,3}\b/i); if (kk) kc.push(+kk[1]);
    // 단위가 깨졌을 때: 평균 페이스 바로 뒤의 정수 두 개 = (심박, 칼로리)
    var after = pm ? bt.slice(bt.indexOf(pm[0]) + pm[0].length) : bt, nums = (after.replace(/\/\s*k?m?/g, ' ').match(/(?<![\d.:'])\d{2,4}(?![\d.:'])/g) || []).map(Number);
    if (nums.length && nums[0] >= 40 && nums[0] <= 220) hr.push(nums[0]);
    if (nums.length > 1 && nums[1] >= 20 && nums[1] <= 5000) kc.push(nums[1]);
    // 평균 케이던스(spm)와 상승 고도(m): 단위가 "sem/som"처럼 깨져도 읽고, 그래도 안 되면 라벨 바로 아랫줄의 "165  19"로 읽는다
    var cad = bt.match(/(\d{3})\s*s[a-z]{1,3}\b/i);
    if (cad && +cad[1] >= 100 && +cad[1] <= 230) { out.cad = +cad[1]; var evm = bt.slice(cad.index + cad[0].length).match(/^[^\d\n]{0,30}?(\d{1,3})\s*m\b/); if (evm) out.elev = +evm[1]; }
    if (out.cad == null) {
      var bl = body.split('\n');
      for (var li = 0; li < bl.length - 1; li++) {
        if (/케이던스|상승|고도/.test(bl[li])) { // 실내 러닝처럼 상승 고도 대신 "걸음 수"가 나오는 화면은 케이던스만 읽는다
          var cm = bl[li + 1].match(/^\s*(\d{3})\b/);
          if (cm && +cm[1] >= 100 && +cm[1] <= 230) { out.cad = +cm[1]; var em = bl[li + 1].match(/^\s*\d{3}\s+(\d{1,3})\s*m?\s*$/); if (em && !/걸음/.test(bl[li])) out.elev = +em[1]; break; }
        }
      }
    }
    if (!isSummary) isSummary = out.km != null && out.sec != null && out.pace != null; // 윗부분이 잘린 캡처
    if (isSummary) { out.kind = 'summary'; if (hr.length) out.hrs = hr; if (kc.length) out.kcals = kc; }
    else { delete out.sec; delete out.pace; delete out.cad; delete out.elev; }
    // 날씨 화면: "22.0 °C", 습도 "70%"
    if ((m = t.match(/날씨[\s\S]{0,160}?(-?\d{1,2}\.\d)\s*[°º]?\s*[CcⒸ€]/))) { out.temp = parseFloat(m[1]); if (!out.kind) out.kind = 'weather'; }
    // 심박 화면의 "평균 심박수 147 bpm"
    if (!out.kind && (m = t.match(/평균\s*심박수\s*\n?\s*(\d{2,3})\s*b/))) { out.kind = 'hr'; out.hrs = [+m[1]]; }
    return out;
  }

  /* ---------- 여러 번 읽은 값 합치기 ---------- */
  function uniq(a) { var s = {}; return a.filter(function (v) { return v != null && !s[v] && (s[v] = 1); }); }
  function pick(parsed, extraDates) {
    var km = [], sec = [], pace = [], hr = [], kcal = [], date = extraDates.slice(), temp = null, sp = {}, cads = [], elevs = [];
    parsed.forEach(function (p) {
      if (p.km != null) km.push(p.km); if (p.sec != null) sec.push(p.sec); if (p.pace != null) pace.push(p.pace);
      (p.hrs || []).forEach(function (v) { hr.push(v); }); (p.kcals || []).forEach(function (v) { kcal.push(v); });
      if (p.date) date.push(p.date); if (p.temp != null && temp == null) temp = p.temp;
      if (p.cad != null) cads.push(p.cad); if (p.elev != null) elevs.push(p.elev);
      (p.splits || []).forEach(function (s) { var o = sp[s.i], sc = (s.pace ? 1 : 0) + (s.hr ? 1 : 0), so = o ? (o.pace ? 1 : 0) + (o.hr ? 1 : 0) : -1; if (!o || sc > so || (sc === so && s.km > o.km)) sp[s.i] = s; });
    });
    km = uniq(km); sec = uniq(sec); pace = uniq(pace); hr = uniq(hr); kcal = uniq(kcal);
    var rows = Object.keys(sp).map(function (k) { return sp[k]; }).sort(function (a, b) { return a.i - b.i; }), sKm = null, sSec = null;
    // 구간기록: 1번부터 끊김 없이 이어진 행만 믿는다
    var okRows = []; for (var i = 0; i < rows.length; i++) { if (rows[i].i === okRows.length + 1) okRows.push(rows[i]); else break; }
    if (okRows.length >= 2) { sKm = r2(okRows.reduce(function (a, b) { return a + b.km; }, 0)); sSec = okRows.reduce(function (a, b) { return a + b.sec; }, 0); }
    var res = { notes: [] }, best = null, e;
    // 거리·시간·페이스 중 서로 가장 잘 맞는 조합
    var kmC = km.slice(), secC = sec.slice();
    if (sKm != null) { if (kmC.indexOf(sKm) < 0) kmC.push(sKm); }
    if (sSec != null) secC.push(sSec);
    kmC.forEach(function (k) { secC.forEach(function (s) {
      e = 0; if (pace.length) e = Math.min.apply(null, pace.map(function (p) { return Math.abs(s / k - p) / p; })); else if (sKm != null && sSec != null) e = Math.abs(s / k - sSec / sKm) / (sSec / sKm);
      e += (km.indexOf(k) < 0 ? 0.01 : 0) + (sec.indexOf(s) < 0 ? 0.01 : 0); // 요약 화면의 값을 구간기록 합계보다 우선
      if (!best || e < best.e) best = { k: k, s: s, e: e };
    }); });
    if (best) {
      if (best.e <= 0.025) { res.km = best.k; res.sec = best.s; }
      else { res.km = km.length ? km[0] : best.k; res.sec = sec.length ? sec[0] : best.s; res.notes.push('거리·시간·페이스가 서로 맞지 않아요.'); }
    } else if (kmC.length) res.km = kmC[0];
    else if (secC.length) res.sec = secC[0];
    if (res.km == null && sec.length && pace.length) { var kc = r2(sec[0] / pace[0]); if (kc >= 0.1 && kc <= 100) { res.km = kc; res.kmCalc = true; } }
    if (res.km != null && res.sec == null && pace.length) { res.sec = Math.round(pace[0] * res.km); res.secCalc = true; }
    if (res.sec == null && sSec != null) res.sec = sSec;
    // 칼로리: 달린 거리에 비해 말이 되는 값(1km당 35~160kcal)
    var kk = null; if (res.km) kk = kcal.filter(function (v) { return v >= res.km * 35 && v <= res.km * 160; });
    if (kk && kk.length) res.kcal = kk[0]; else if (kcal.length && !res.km) res.kcal = kcal[0]; else if (kcal.length) res.notes.push('칼로리는 확실하지 않아 비워 뒀어요.');
    if (hr.length) res.hr = hr[0];
    // 화면에 적힌 평균 페이스(삼성헬스 계산값)는 선택한 거리·시간과 3초 안으로 맞을 때만 쓴다
    if (pace.length && res.km && res.sec) { var pc = pace.filter(function (p) { return Math.abs(p - res.sec / res.km) <= 3; }); if (pc.length) res.pace = pc[0]; }
    if (cads.length) res.cadence = cads[0];
    if (elevs.length) res.elev = elevs[0];
    // 날짜: 가장 많이 나온 값
    if (date.length) { var cnt = {}; date.forEach(function (d) { cnt[d] = (cnt[d] || 0) + 1; }); res.date = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0]; }
    if (temp != null) res.temp = temp;
    if (okRows.length) { res.splitsN = okRows.length; res.splits = okRows.map(function (s) { return { s: s.sec, k: s.km, h: s.hr || 0, p: s.pace || Math.round(s.sec / s.km) }; }); }
    return res;
  }

  /* ---------- 한 장 읽기 ---------- */
  // worker: tesseract 작업기. 반환: { parsed:[...], dates:[...], rawTexts:[...] }
  async function readImage(worker, file, H, onStep) {
    var L = await loadImage(file), img = L.img, parsed = [], dates = [], raws = [];
    try {
      var light = meanLum(img) > 150;
      var passes = light ? [{ mode: 'dark', T: 120 }, { mode: 'bright', T: 200 }] : [{ mode: 'bright', T: 150 }];
      var r = await worker.recognize(binarize(img, passes[0])); raws.push(r.data.text); parsed.push(parseOne(r.data.text, H)); if (onStep) onStep();
      var first = parsed[0], distLine = null;
      (r.data.lines || []).forEach(function (ln) { if (!distLine && /\d\s*[.,]\s*\d{2}\s*k/i.test(ln.text) && ln.bbox) distLine = ln.bbox; });
      var more = passes.slice(1).concat(!light && first.kind !== 'weather' && first.kind !== 'hr' ? [{ mode: 'bright', T: 185 }] : []);
      for (var i = 0; i < more.length; i++) { var r2_ = await worker.recognize(binarize(img, more[i])); raws.push(r2_.data.text); parsed.push(parseOne(r2_.data.text, H)); if (onStep) onStep(); }
      var isSum = parsed.some(function (p) { return p.kind === 'summary'; });
      if (isSum) { // 날짜 줄만 잘라서 크게 읽는다. 거리 줄과 같은 높이, 오른쪽 절반
        var y0 = 0.235, y1 = 0.29;
        if (distLine) { var ph = img.height; y0 = Math.max(0, (distLine.y0 - 14) / ph); y1 = Math.min(1, (distLine.y1 + 14) / ph); }
        await worker.setParameters({ tessedit_pageseg_mode: '7' });
        var crops = light ? [{ mode: 'bright', T: 200 }, { mode: 'dark', T: 120 }] : [{ mode: 'bright', T: 165 }, { mode: 'bright', T: 200 }];
        for (var j = 0; j < crops.length; j++) {
          var cr = await worker.recognize(binarize(img, { mode: crops[j].mode, T: crops[j].T, x0: 0.45, x1: 0.99, y0: y0, y1: y1, scale: 2.5 }));
          var dd = parseDateText(norm(cr.data.text), H); if (dd) dates.push(dd);
        }
        await worker.setParameters({ tessedit_pageseg_mode: '6' });
        if (onStep) onStep();
      }
    } finally { URL.revokeObjectURL(L.url); try { await worker.setParameters({ tessedit_pageseg_mode: '6' }); } catch (e) {} }
    return { parsed: parsed, dates: dates, raws: raws };
  }

  G.OCR2 = { binarize: binarize, meanLum: meanLum, norm: norm, parseOne: parseOne, parseDateText: parseDateText, pick: pick, readImage: readImage };
})(window);

