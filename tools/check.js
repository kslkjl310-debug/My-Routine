#!/usr/bin/env node
// 올리기 전 자동 점검. 사용:
//   node tools/check.js            빠른 점검 + 만든 파일이 원본과 같은지
//   node tools/check.js --browser  위에 더해, 화면을 실제로 열어 오류가 없는지(컴퓨터에 Edge나 Chrome이 있을 때)
// 하나라도 틀리면 종료 코드 1로 끝나요. (git commit 전에 자동으로 돌리려면: git config core.hooksPath .githooks)
const fs = require('fs'), path = require('path'), cp = require('child_process'), vm = require('vm'), http = require('http'), os = require('os');
const root = path.resolve(__dirname, '..'), args = process.argv.slice(2), useBrowser = args.includes('--browser');
let fails = 0, warns = 0;
const ok = (m) => console.log('  ✓ ' + m), bad = (m) => { fails++; console.log('  ✗ ' + m); }, warn = (m) => { warns++; console.log('  ! ' + m); };
const sec = (t) => console.log('\n' + t);
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const node = process.execPath;

// 1) 원본(tools/*.body.html)에서 만드는 화면이 지금 파일과 같은지
sec('1. 만든 화면이 원본과 같은지');
const BUILD = { bible: 'bible.html', binder: 'binder.html', 'claude-study': 'claude-study.html', prayer: 'prayer.html', reading: 'reading.html', running: 'running.html', training: 'training.html', verse: 'verse.html' };
Object.keys(BUILD).forEach((k) => {
  const script = path.join(__dirname, 'make-' + k + '.js'), out = path.join(root, BUILD[k]);
  if (!fs.existsSync(script)) { warn('make-' + k + '.js가 없어요'); return; }
  const before = fs.existsSync(out) ? fs.readFileSync(out) : null;
  try { cp.execFileSync(node, [script], { stdio: 'pipe' }); } catch (e) { bad('make-' + k + '.js 실행 실패: ' + String(e.stderr || e.message).split('\n')[0]); return; }
  const after = fs.readFileSync(out);
  if (before && Buffer.compare(before, after) !== 0) bad(BUILD[k] + '이(가) 원본과 달랐어요. 다시 만들어 뒀으니 변경을 커밋에 포함하세요 (생성 파일을 직접 고치면 안 돼요)');
  else ok(BUILD[k]);
});

// 1-2) 배경 그림(art.css·bg/*.svg)이 생성 스크립트와 같고, 가리키는 파일이 모두 있는지
if (fs.existsSync(path.join(__dirname, 'make-art.js'))) {
  const cssF = path.join(root, 'art.css'), b0 = fs.existsSync(cssF) ? fs.readFileSync(cssF) : null;
  try { cp.execFileSync(node, [path.join(__dirname, 'make-art.js')], { stdio: 'pipe' }); } catch (e) { bad('make-art.js 실행 실패'); }
  if (b0 && Buffer.compare(b0, fs.readFileSync(cssF)) !== 0) bad('art.css가 make-art.js와 달랐어요. 다시 만들어 뒀으니 변경을 커밋에 포함하세요'); else ok('art.css');
  const miss = (fs.readFileSync(cssF, 'utf8').match(/url\(([^)]+)\)/g) || []).map((u) => u.slice(4, -1)).filter((u) => !fs.existsSync(path.join(root, u)));
  if (miss.length) bad('art.css가 가리키는 없는 파일: ' + miss.slice(0, 3).join(', ')); else ok('배경 그림 파일 모두 있어요');
}

// 2) 화면 안의 스크립트 문법
sec('2. 화면 파일의 스크립트 문법');
const htmls = fs.readdirSync(root).filter((f) => f.endsWith('.html')).concat(fs.existsSync(path.join(root, 'elec/index.html')) ? ['elec/index.html'] : []);
htmls.forEach((f) => {
  const h = rd(f), re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g; let m, n = 0, err = '';
  while ((m = re.exec(h))) {
    const attr = m[1] || ''; if (/\bsrc=/.test(attr) || /type=["'](?!text\/javascript)/.test(attr) || !m[2].trim()) continue;
    n++; try { new vm.Script(m[2]); } catch (e) { err = e.message; }
  }
  if (err) bad(f + ': 스크립트 문법 오류 — ' + err); else ok(f + ' (스크립트 ' + n + '개)');
});

// 3) 자바스크립트 파일 문법
sec('3. 자바스크립트 파일 문법');
const jsFiles = fs.readdirSync(root).filter((f) => f.endsWith('.js')).concat(fs.readdirSync(__dirname).filter((f) => f.endsWith('.js') && f !== 'static.js').map((f) => 'tools/' + f));
jsFiles.forEach((f) => { try { cp.execFileSync(node, ['--check', path.join(root, f)], { stdio: 'pipe' }); ok(f); } catch (e) { bad(f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 4).join(' ')); } });
if (fs.existsSync(path.join(root, 'elec'))) fs.readdirSync(path.join(root, 'elec')).filter((f) => f.endsWith('.js')).forEach((f) => {
  const tmp = path.join(os.tmpdir(), 'chk-' + process.pid + '-' + f.replace(/\.js$/, '.mjs')); fs.writeFileSync(tmp, rd('elec/' + f));
  try { cp.execFileSync(node, ['--check', tmp], { stdio: 'pipe' }); ok('elec/' + f); } catch (e) { bad('elec/' + f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 4).join(' ')); } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
});

// 4) 버전 기록
sec('4. 버전 기록(version.js)');
try {
  const box = { self: {} }; vm.createContext(box); vm.runInContext(rd('version.js'), box);
  const log = box.self.APP_CHANGELOG, num = (v) => String(v).split('.').map(Number);
  if (!Array.isArray(log) || !log.length) throw new Error('APP_CHANGELOG가 비어 있어요');
  let prob = '';
  log.forEach((e, i) => {
    if (!/^\d+\.\d+$/.test(e.ver)) prob = prob || 'v' + e.ver + ': 번호 형식';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) prob = prob || 'v' + e.ver + ': 날짜 형식';
    if (e.kind !== 'minor' && e.kind !== 'major') prob = prob || 'v' + e.ver + ': kind는 minor 또는 major';
    if (!Array.isArray(e.notes) || !e.notes.length || e.notes.some((x) => !String(x).trim())) prob = prob || 'v' + e.ver + ': notes가 비었어요';
    if (!Array.isArray(e.files) || !e.files.length) prob = prob || 'v' + e.ver + ': files가 비었어요';
    if (i > 0) { const a = num(log[i - 1].ver), b = num(e.ver); if (!(a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]))) prob = prob || 'v' + e.ver + ': 번호가 위에서 아래로 줄어야 해요'; }
    if (e.kind === 'major' && num(e.ver)[1] !== 0) prob = prob || 'v' + e.ver + ': 큰 수정(major)은 뒤 숫자가 0이어야 해요';
  });
  if (prob) bad(prob); else ok('v' + log[0].ver + ' · 기록 ' + log.length + '개');
  // CHANGELOG.md가 version.js와 같은지
  const cl = path.join(root, 'CHANGELOG.md'), beforeC = fs.existsSync(cl) ? fs.readFileSync(cl) : null;
  cp.execFileSync(node, [path.join(__dirname, 'make-changelog.js')], { stdio: 'pipe' });
  if (beforeC && Buffer.compare(beforeC, fs.readFileSync(cl)) !== 0) bad('CHANGELOG.md가 version.js와 달랐어요. 다시 만들어 뒀으니 커밋에 포함하세요');
  else ok('CHANGELOG.md');
} catch (e) { bad('version.js: ' + e.message); }

// 5) 오프라인 보관 목록(sw.js)의 파일이 모두 있는지
sec('5. 오프라인 보관 목록(sw.js)');
{
  const m = /const CORE = \[([\s\S]*?)\];/.exec(rd('sw.js'));
  if (!m) bad('sw.js에서 CORE 목록을 못 찾았어요');
  else { const list = (m[1].match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1)).filter((x) => x !== './'), miss = list.filter((f) => !fs.existsSync(path.join(root, f))); if (miss.length) bad('없는 파일: ' + miss.join(', ')); else ok(list.length + '개 모두 있어요'); }
}

// 6) 도구 화면 공통 규칙, 개인 파일이 올라가지 않는지
sec('6. 화면 규칙과 개인 파일');
const noIos = fs.readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'index.html').filter((f) => { const h = rd(f); return !/data-ios=/.test(h) || !/ios\.css/.test(h); });
if (noIos.length) warn('아이폰풍 공용 스타일(ios.css)이 없는 화면: ' + noIos.join(', ') + ' (자기 스타일을 쓰는 도구면 괜찮아요)'); else ok('도구 화면의 data-ios · ios.css');
try {
  const tracked = cp.execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const priv = tracked.filter((f) => /^(버전보관|art|OPIc오프라인|dapdapnote)\//.test(f) || /불러오기\.json$/.test(f) || /^작업정리/.test(f) || /^\.claude\//.test(f));
  if (priv.length) bad('올라가면 안 되는 파일이 추적 중이에요: ' + priv.slice(0, 4).join(', ')); else ok('개인 기록·보관본은 올라가지 않아요');
} catch (e) { warn('git 확인을 건너뛰었어요'); }

// 7) 실제로 화면을 열어서 오류가 나는지(선택)
async function browserCheck() {
  sec('7. 화면을 실제로 열어 보기');
  const cands = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const exe = cands.find((p) => fs.existsSync(p));
  if (!exe || typeof WebSocket === 'undefined') { warn('Edge/Chrome 또는 WebSocket이 없어 건너뛰었어요'); return; }
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
  const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end('x'); } s.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); s.end(fs.readFileSync(f)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, dbg = 9300 + Math.floor(Math.random() * 500), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-prof-'));
  const proc = cp.spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let tgt = null; for (let i = 0; i < 40 && !tgt; i++) { try { const j = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); tgt = j.find((t) => t.type === 'page'); } catch (e) {} if (!tgt) await new Promise((r) => setTimeout(r, 250)); }
    if (!tgt) { warn('브라우저에 연결하지 못해 건너뛰었어요'); return; }
    const ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0, errs = []; const send = (method, params) => ws.send(JSON.stringify({ id: ++id, method, params: params || {} }));
    ws.onmessage = (ev) => { const d = JSON.parse(ev.data);
      if (d.method === 'Runtime.exceptionThrown') errs.push((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text || '').split('\n')[0]);
      if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push(d.params.args.map((a) => a.value || a.description || '').join(' ').split('\n')[0]);
    };
    send('Runtime.enable'); send('Page.enable');
    for (const pg of ['binder.html', 'routine.html', 'index.html', 'reading.html', 'running.html', 'bible.html', 'dapdap.html', 'opic.html']) {
      if (!fs.existsSync(path.join(root, pg))) continue;
      errs = []; send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' + pg }); await new Promise((r) => setTimeout(r, 3500));
      const real = errs.filter((e) => e && !/Failed to load resource|favicon|ERR_|firebase|firestore|Firebase|SpeechRecognition|AudioContext/i.test(e));
      if (real.length) bad(pg + ': ' + real.slice(0, 2).join(' | ')); else ok(pg + ' 열림');
    }
    ws.close();
  } catch (e) { warn('화면 열기 점검 중 문제로 건너뛰었어요: ' + e.message); }
  finally { try { proc.kill(); } catch (e) {} srv.close(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} }, 1000); }
}

(async () => {
  if (useBrowser) await browserCheck();
  console.log('\n' + (fails ? '✗ 고칠 것 ' + fails + '개' : '✓ 모두 통과') + (warns ? ' (주의 ' + warns + '개)' : ''));
  process.exit(fails ? 1 : 0);
})();
