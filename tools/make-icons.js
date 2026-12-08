// 앱 아이콘(PNG)을 직접 그린다: 파랑→보라 대각 그라데이션 위에 흰 체크 표시. 가장자리까지 꽉 채워서 어떤 모양으로 잘려도 어색하지 않다.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const out = path.resolve(__dirname, '..');
fs.mkdirSync(out, { recursive: true });

const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
}
function png(size, pix) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; pix.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const A = [0x38, 0xbd, 0xf8], B = [0x63, 0x66, 0xf1];
const mix = (a, b, t) => a + (b - a) * t;
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// 어두운 바탕 위에 "하루가 거의 채워진 진행 링 + 체크 표시". 링은 파랑에서 보라로 이어지고 끝은 둥글다.
const BG = [0x16, 0x17, 0x1c], TRACK = [0x2b, 0x2d, 0x37], C1 = [0x38, 0xbd, 0xf8], C2 = [0x63, 0x66, 0xf1], C3 = [0xa8, 0x55, 0xf7];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
function ringColor(t) { return t < .5 ? C1.map((c, i) => mix(c, C2[i], t / .5)) : C2.map((c, i) => mix(c, C3[i], (t - .5) / .5)); }
function draw(size) {
  const pix = Buffer.alloc(size * size * 4), s = size, cx = s / 2, cy = s / 2;
  const R = 0.295 * s, T = 0.085 * s, sweep = Math.PI * 2 * 0.78;   // 링 반지름, 두께, 채워진 각도(78%)
  const endpt = (a) => [cx + R * Math.sin(a), cy - R * Math.cos(a)]; // 위에서 시계 방향으로 a만큼 간 점
  const e0 = endpt(0), e1 = endpt(sweep);
  const p1 = [0.385 * s, 0.505 * s], p2 = [0.47 * s, 0.59 * s], p3 = [0.625 * s, 0.415 * s], w = 0.036 * s; // 체크 표시
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = x + .5, py = y + .5, o = (y * size + x) * 4;
    let col = BG.slice();
    const r = Math.hypot(px - cx, py - cy), phi = (Math.atan2(px - cx, -(py - cy)) + Math.PI * 2) % (Math.PI * 2);
    const onRing = clamp01(T / 2 - Math.abs(r - R) + 0.5);
    if (onRing > 0) col = col.map((c, i) => mix(c, TRACK[i], onRing));           // 아직 안 채운 부분
    let fill = phi <= sweep ? onRing : 0;
    fill = Math.max(fill, clamp01(T / 2 - Math.hypot(px - e0[0], py - e0[1]) + 0.5), clamp01(T / 2 - Math.hypot(px - e1[0], py - e1[1]) + 0.5));
    // 빈 구간에 걸친 둥근 끝은 가까운 쪽 끝의 색을 쓴다(위쪽 시작점은 파랑, 끝점은 보라)
    if (fill > 0) { const tt = phi <= sweep ? phi / sweep : (phi > (sweep + Math.PI * 2) / 2 ? 0 : 1); const rc = ringColor(clamp01(tt)); col = col.map((c, i) => mix(c, rc[i], fill)); }
    const d = Math.min(distSeg(px, py, ...p1, ...p2), distSeg(px, py, ...p2, ...p3));
    const chk = clamp01(w - d + 0.5);
    col = col.map((c) => mix(c, 255, chk));
    pix[o] = col[0]; pix[o + 1] = col[1]; pix[o + 2] = col[2]; pix[o + 3] = 255;
  }
  return pix;
}
[192, 512, 180].forEach((n) => fs.writeFileSync(path.join(out, 'icon-' + n + '.png'), png(n, draw(n))));
console.log('icons ok');

