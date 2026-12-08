// version.js의 변경 기록(APP_CHANGELOG)에서 CHANGELOG.md를 만든다. 사용: node tools/make-changelog.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.resolve(__dirname, '..');
const sandbox = { self: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(dir, 'version.js'), 'utf8'), sandbox);
const S = sandbox.self, log = S.APP_CHANGELOG;
if (!Array.isArray(log) || !log.length) throw new Error('APP_CHANGELOG가 비어 있어요');
// 번호가 위에서 아래로 줄어드는지, 큰 수정이면 뒤 숫자가 0인지 점검한다
const num = (v) => v.split('.').map(Number);
for (let i = 0; i < log.length; i++) {
  const [a, b] = num(log[i].ver);
  if (log[i].kind === 'major' && b !== 0) throw new Error(log[i].ver + ': 큰 수정은 2.0처럼 뒤 숫자가 0이어야 해요');
  if (i > 0) { const [pa, pb] = num(log[i - 1].ver); if (!(pa > a || (pa === a && pb > b))) throw new Error(log[i - 1].ver + ' 아래에 더 높거나 같은 버전이 있어요'); }
}
let md = '# My Tools 변경 기록\n\n' +
  '이 파일은 `version.js`의 변경 기록에서 자동으로 만들어져요. 고칠 때는 `version.js`를 고쳐 주세요.\n\n' +
  '버전 규칙\n' +
  '- 작은 수정(기능 하나 추가, 화면 일부 개선, 버그 수정): **1.1, 1.2, 1.3 …** 처럼 뒤 숫자를 올려요.\n' +
  '- 큰 수정(새 도구 추가, 화면 구조 개편, 저장 데이터 형식 변경): **2.0, 3.0 …** 처럼 앞 숫자를 올리고 뒤는 0으로 돌려요.\n' +
  '- 허브 위쪽의 버전(v' + S.APP_VERSION + ')을 누르면 앱 안에서도 볼 수 있어요.\n\n';
log.forEach((e) => {
  md += '## ' + e.ver + ' (' + e.date + ')' + (e.kind === 'major' ? ' · 큰 수정' : '') + '\n';
  md += '도구: ' + e.tools.join(', ') + '\n\n';
  e.notes.forEach((n) => { md += '- ' + n + '\n'; });
  md += '\n올릴 파일: ' + e.files.join(', ') + '\n\n';
});
fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), md.trimEnd() + '\n', 'utf8');
console.log('CHANGELOG.md 만듦 · 현재 버전 ' + S.APP_VERSION + ' · 항목 ' + log.length + '개');
