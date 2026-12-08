// 러닝 관리 도구(running.html)를 만든다. 허브 연결 코드(shim.js)를 머리에, 사진 읽기(ocr2.js)와 코치 질문 답변(coach-qa.js)을 중간에 끼워 넣는다.
const fs = require('fs'), path = require('path');
const dir = path.resolve(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const body = rd('running.body.html').replace('/*SHIM*/', () => rd('shim.js')).replace('/*OCR2*/', () => rd('ocr2.js')).replace('/*COACHQA*/', () => rd('coach-qa.js'));
fs.writeFileSync(path.join(dir, 'running.html'), body, 'utf8');
console.log('ok');
