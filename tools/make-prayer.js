// 중보기도 관리 도구(prayer.html)를 만든다. 허브 연결 코드(shim.js)를 머리에 끼워 넣는다.
const fs = require('fs'), path = require('path');
const dir = path.resolve(__dirname, '..');
const shim = fs.readFileSync(path.join(__dirname, 'shim.js'), 'utf8');
const body = fs.readFileSync(path.join(__dirname, 'prayer.body.html'), 'utf8');
fs.writeFileSync(path.join(dir, 'prayer.html'), body.replace('/*SHIM*/', () => shim), 'utf8');
console.log('ok');
