// 영어 훈련 플레이어(training.html)를 만든다. 허브 연결 코드(shim.js)를 머리에 끼워 넣는다.
const fs = require('fs'), path = require('path');
const dir = path.resolve(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
fs.writeFileSync(path.join(dir, 'training.html'), rd('training.body.html').replace('/*SHIM*/', () => rd('shim.js')), 'utf8');
console.log('ok');
