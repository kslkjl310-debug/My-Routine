// 3P 바인더(binder.html)를 만든다. 허브 연결 코드(shim.js)를 머리에 끼워 넣고 저장소 맨 위에 바로 쓴다.
const fs = require('fs'), path = require('path');
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const out = path.resolve(__dirname, '..', 'binder.html');
fs.writeFileSync(out, rd('binder.body.html').replace('/*SHIM*/', () => rd('shim.js')), 'utf8');
console.log('ok', fs.statSync(out).size, 'bytes');
