// 저장소 맨 위 폴더를 그대로 서빙하는 시험용 서버 (GitHub Pages와 같은 정적 서빙)
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.css': 'text/css', '.svg': 'image/svg+xml' };
http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end('not found'); }
  s.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
  s.setHeader('cache-control', 'no-store');
  s.end(fs.readFileSync(f));
}).listen(5185);
