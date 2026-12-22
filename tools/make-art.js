// 앱별 배경 그림(bg/*.svg)과 art.css를 만든다. 사용: node tools/make-art.js
// 허브가 도구를 열 때 art.css를 붙이고 <html data-art="1" data-app="이름">을 달면 머리 그림·배경 무늬·제목 앞 아이콘이 생긴다(끄면 원래 모습).
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), bg = path.join(root, 'bg');
fs.mkdirSync(bg, { recursive: true });

// 100×100 안에 그린 선 그림(그림 위주, 글자 없음)
const M = {
  reading: '<path d="M10 28Q30 20 50 30Q70 20 90 28V74Q70 66 50 76Q30 66 10 74Z"/><path d="M50 30V76"/><path d="M20 40Q32 36 42 41M20 52Q32 48 42 53M58 41Q68 36 80 40M58 53Q68 48 80 52"/>',
  bible: '<path d="M10 34Q30 26 50 36Q70 26 90 34V80Q70 72 50 82Q30 72 10 80Z"/><path d="M50 36V82"/><path d="M50 6V26M41 14H59"/>',
  prayer: '<path d="M50 14C36 28 33 52 41 76L50 86L59 76C67 52 64 28 50 14Z"/><path d="M50 26V76"/><path d="M18 30l4 8M82 30l-4 8M12 52h8M80 52h8"/>',
  verse: '<path d="M24 18H76V72Q76 82 66 82H30Q24 82 24 76Z"/><path d="M24 18Q16 18 16 26Q16 34 24 34"/><path d="M34 34H66M34 46H66M34 58H56"/>',
  running: '<circle cx="72" cy="26" r="11"/><path d="M6 80L36 42L54 66L68 50L94 80Z"/><path d="M34 94L46 74H54L66 94"/>',
  training: '<path d="M14 20H62Q68 20 68 26V50Q68 56 62 56H40L28 68V56H20Q14 56 14 50Z"/><path d="M72 38H84Q90 38 90 44V64Q90 70 84 70H82V82L72 70H64"/><path d="M26 32H56M26 42H46"/>',
  claude: '<path d="M50 6C54 34 66 46 94 50C66 54 54 66 50 94C46 66 34 54 6 50C34 46 46 34 50 6Z"/><path d="M80 12C81 19 84 22 91 23C84 24 81 27 80 34C79 27 76 24 69 23C76 22 79 19 80 12Z"/>',
  dapdap: '<path d="M26 12H74Q80 12 80 18V82Q80 88 74 88H26Q20 88 20 82V18Q20 12 26 12Z"/><path d="M34 12V88M44 30H68M44 42H68M44 54H60"/><path d="M62 74L86 50L92 56L68 80L60 82Z"/>',
  opic: '<rect x="38" y="8" width="24" height="46" rx="12"/><path d="M26 42Q26 72 50 72Q74 72 74 42"/><path d="M50 72V90M38 90H62"/><path d="M14 34Q8 46 14 58M86 34Q92 46 86 58"/>',
  budget: '<circle cx="38" cy="58" r="24"/><circle cx="62" cy="42" r="24"/><circle cx="62" cy="42" r="14"/><path d="M62 34V50M56 42H68"/>',
  elec: '<path d="M58 6L24 54H46L40 94L78 42H54Z"/><path d="M8 20H20M8 30H14M80 70H94M86 80H94"/>',
  routine: '<path d="M10 72A40 40 0 0 1 90 72"/><path d="M6 80H94"/><path d="M50 14V24M20 32l7 7M80 32l-7 7"/><path d="M38 62l8 8l16-18"/>'
};
// 이름: [아이콘, 아이콘 색1, 색2, 머리 그림 색1, 색2, 선 색, 어두운 화면 여부]
const A = {
  reading: ['📚', '#a585f0', '#7b52d6', '#ece6ff', '#d6c8ff', '#7b52d6'],
  running: ['🏃', '#3cc47c', '#1f8a57', '#dcf5e6', '#bdebcf', '#1f8a57'],
  bible: ['📖', '#e66a9a', '#c03d74', '#ffe6ef', '#ffcfdf', '#c03d74'],
  prayer: ['🙏', '#ee7fa8', '#c8487d', '#ffe8f1', '#fbd0e1', '#c8487d'],
  verse: ['📜', '#df5f8e', '#a83263', '#ffe3ec', '#f8c6d8', '#a83263'],
  training: ['🎧', '#5a8dee', '#2f6bd8', '#e1efff', '#c4daff', '#2f6bd8'],
  claude: ['✨', '#e8855a', '#c8501e', '#ffe9df', '#ffd1bc', '#c8501e'],
  dapdap: ['🗣️', '#2f8f8b', '#17494b', '#2e6e6c', '#1c4a4c', '#e8fbf7', true],
  opic: ['🎙️', '#9a74ea', '#6a3fc9', '#efe6ff', '#dac9ff', '#6a3fc9'],
  budget: ['🏡', '#f2a33a', '#c27012', '#fff0d6', '#ffdba6', '#c27012'],
  elec: ['⚡', '#f6b73c', '#d9740c', '#fff3d1', '#ffe09a', '#d9740c'],
  routine: ['✅', '#34c759', '#1f9d55', '#dcf7e5', '#c0eed2', '#1f9d55']
};
const spark = (x, y, s, c, o) => `<path d="M${x} ${y - s}Q${x + s * .15} ${y - s * .15} ${x + s} ${y}Q${x + s * .15} ${y + s * .15} ${x} ${y + s}Q${x - s * .15} ${y + s * .15} ${x - s} ${y}Q${x - s * .15} ${y - s * .15} ${x} ${y - s}Z" fill="${c}" opacity="${o}"/>`;

Object.keys(A).forEach((k) => {
  const [ic, i1, i2, t1, t2, c, dark] = A[k];
  const stroke = (op, w) => `fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  const hero = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 300" preserveAspectRatio="xMaxYMin slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></linearGradient><radialGradient id="h" cx="82%" cy="30%" r="48%"><stop offset="0" stop-color="#fff" stop-opacity="${dark ? .16 : .9}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="750" height="300" fill="url(#g)"/><rect width="750" height="300" fill="url(#h)"/>` +
    `<circle cx="650" cy="70" r="130" fill="${c}" opacity="${dark ? .1 : .08}"/><circle cx="60" cy="30" r="80" fill="${c}" opacity="${dark ? .08 : .06}"/><circle cx="400" cy="250" r="90" fill="${c}" opacity=".05"/>` +
    `<g transform="translate(500 18) scale(2.3)" ${stroke(dark ? .5 : .5, 2.2)}>${M[k]}</g>` +
    spark(120, 90, 12, c, .28) + spark(330, 36, 8, c, .22) + spark(430, 180, 10, c, .2) + spark(700, 230, 9, c, .24) + `</svg>`;
  fs.writeFileSync(path.join(bg, k + '-hero.svg'), hero, 'utf8');
  const pat = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">` +
    `<g transform="translate(18 24) scale(.34) rotate(-8 50 50)" ${stroke(dark ? .16 : .15, 3.2)}>${M[k]}</g>` +
    `<g transform="translate(142 112) scale(.3) rotate(10 50 50)" ${stroke(dark ? .13 : .12, 3.4)}>${M[k]}</g>` +
    spark(120, 40, 7, c, .12) + spark(36, 150, 6, c, .1) + spark(200, 200, 7, c, .1) + `<circle cx="92" cy="196" r="3" fill="${c}" opacity=".1"/><circle cx="214" cy="60" r="2.5" fill="${c}" opacity=".1"/></svg>`;
  fs.writeFileSync(path.join(bg, k + '-pat.svg'), pat, 'utf8');
});
// 허브 앱 화면 바탕(아이폰 홈 화면 느낌)
fs.writeFileSync(path.join(bg, 'home.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 1500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#dfe9ff"/><stop offset=".5" stop-color="#efe4ff"/><stop offset="1" stop-color="#ffe6ef"/></linearGradient></defs><rect width="750" height="1500" fill="url(#g)"/><circle cx="650" cy="180" r="260" fill="#8ab4ff" opacity=".35"/><circle cx="90" cy="700" r="300" fill="#c9a7ff" opacity=".3"/><circle cx="620" cy="1220" r="320" fill="#ffb3cf" opacity=".32"/><circle cx="160" cy="1380" r="200" fill="#9be3c0" opacity=".25"/></svg>`, 'utf8');

// art.css
let css = `/* 앱별 배경·머리 그림 (tools/make-art.js가 만들어요 — 직접 고치지 마세요)
   허브가 도구를 열 때 이 파일을 붙이고 <html data-art="1" data-app="이름">을 달아요. 허브 "앱" 화면의 "앱 배경 그림"을 끄면 모두 사라져요. */
html[data-art="1"] body { position: relative; isolation: isolate; }
html[data-art="1"] body::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 250px; z-index: -1; pointer-events: none; background-position: right top; background-size: cover; background-repeat: no-repeat; -webkit-mask-image: linear-gradient(#000 55%, transparent); mask-image: linear-gradient(#000 55%, transparent); }
html[data-art="1"] body { background-repeat: repeat; background-size: 240px; }
html[data-art="1"] h1:first-of-type::before { display: inline-flex; align-items: center; justify-content: center; width: 1.2em; height: 1.2em; margin-right: .38em; border-radius: 27%; font-size: .82em; line-height: 1; vertical-align: .08em; box-shadow: 0 2px 6px rgba(0, 0, 0, .18), inset 0 0 0 .5px rgba(255, 255, 255, .35); }
/* 아이폰처럼 눌렀을 때 살짝 들어가고, 주요 버튼은 조금 더 크게 */
html[data-art="1"] .btn:active { transform: scale(.97); transition: transform .08s ease; }
html[data-art="1"] .btn.primary { min-height: 46px; font-size: 16px; font-weight: 700; }
html[data-art="1"] { scroll-behavior: smooth; }
@media (prefers-color-scheme: dark) { html[data-art="1"] body::before { opacity: .32; } html[data-art="1"] body { background-blend-mode: soft-light; } }
`;
const NOICON = { opic: 1, budget: 1 }; // 제목에 이미 아이콘이 있는 화면
Object.keys(A).forEach((k) => {
  const [ic, i1, i2] = A[k], s = 'html[data-art="1"][data-app="' + k + '"]';
  css += `${s} body::before { background-image: url(bg/${k}-hero.svg); }\n${s} body { background-image: url(bg/${k}-pat.svg); }\n${NOICON[k] ? "" : s + ' h1:first-of-type::before { content: "' + ic + '"; background: linear-gradient(145deg, ' + i1 + ', ' + i2 + '); }\n'}`;
});
fs.writeFileSync(path.join(root, 'art.css'), css, 'utf8');
console.log('ok · 앱 ' + Object.keys(A).length + '개, bg/*.svg ' + (Object.keys(A).length * 2 + 1) + '개, art.css');
