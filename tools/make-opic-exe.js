// OPIc 스피킹 트레이너를 인터넷 없이 쓰는 exe로 만든다.
//   node tools/make-opic-exe.js [출력폴더]
// 결과: OPIc트레이너.exe(바로 실행) + OPIc-오프라인.html(exe가 막힐 때 브라우저로 열기) + 사용법.txt
// 화면은 opic.html 그대로이고, 오프라인에서 문제가 되는 것만 맨 앞에서 끈다(아래 OFFLINE).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'opic-offline'));
fs.mkdirSync(out, { recursive: true });

const OFFLINE = `<script>
/* 오프라인 실행용: 인터넷이 없는 PC에서 문제가 되는 것만 끈다 */
(function () {
  window.__OPIC_OFFLINE = true;
  try { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; } catch (e) {}   // 음성 인식은 인터넷(구글/MS 서버)이 필요 → 타이핑 모드로
  try { var gv = speechSynthesis.getVoices.bind(speechSynthesis); speechSynthesis.getVoices = function () { var a = gv(), l = a.filter(function (v) { return v.localService; }); return l.length ? l : a; }; } catch (e) {}  // 인터넷 음성(Natural) 대신 PC에 설치된 음성만
  var of = window.fetch;
  window.fetch = function (u) { try { var s = String((u && u.url) || u); if (/^https?:\\/\\//i.test(s) && s.indexOf(location.origin) !== 0) return Promise.reject(new TypeError('offline')); } catch (e) {} return of.apply(this, arguments); }; // 번역·사전 같은 외부 요청은 기다리지 않고 바로 실패
  if (location.protocol === 'http:') { var ping = function () { try { of('/__ping', { cache: 'no-store' }).catch(function () {}); } catch (e) {} }; ping(); setInterval(ping, 4000); } // 화면이 열려 있는지 exe에 알림
})();
</script>
`;
let html = fs.readFileSync(path.join(root, 'opic.html'), 'utf8');
if (!html.includes('<head>')) throw new Error('<head>를 찾지 못했어요');
html = html.replace('<head>', () => '<head>\n' + OFFLINE);
const htmlPath = path.join(out, 'OPIc-오프라인.html');
fs.writeFileSync(htmlPath, html, 'utf8');

// exe 아이콘: 허브 아이콘(PNG)을 ico 안에 넣는다
const png = fs.readFileSync(path.join(root, 'icon-192.png'));
const ico = Buffer.alloc(22); ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico[6] = 0; ico[7] = 0; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
const tmp = path.join(require('os').tmpdir(), 'opic-exe-build'); fs.mkdirSync(tmp, { recursive: true });
const icoPath = path.join(tmp, 'app.ico'); fs.writeFileSync(icoPath, Buffer.concat([ico, png]));

const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
if (!fs.existsSync(csc)) throw new Error('csc.exe(.NET Framework 4)를 찾지 못했어요');
const exe = path.join(out, 'OPIc트레이너.exe');
const r = cp.spawnSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/out:' + exe, '/win32icon:' + icoPath, '/resource:' + htmlPath + ',OpicHtml', '/reference:System.Windows.Forms.dll', path.join(__dirname, 'opic-launcher.cs')], { encoding: 'utf8' });
console.log(r.stdout || '', r.stderr || '');
if (r.status !== 0) process.exit(1);
console.log('exe', fs.statSync(exe).size, 'bytes ·', exe);
