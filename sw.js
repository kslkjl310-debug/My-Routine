/* 오프라인에서도 열리도록 앱 파일을 보관한다.
   같은 주소의 파일은 "네트워크 먼저, 안 되면 보관본" 이다. 이때 브라우저가 몇 분간 들고 있는 예전 파일을 쓰지 않고
   매번 서버에 새 파일이 있는지 확인하므로(cache: 'no-cache'), 새로 올린 버전이 바로 반영된다. */
// 버전이 바뀌면(version.js) 보관본 이름도 바뀌어서 새 파일을 새로 받는다. version.js가 없어도 설치는 멈추지 않는다.
try { importScripts('version.js'); } catch (e) {}
const V = 'my-tools-v' + (self.APP_VERSION || '2');
const CORE = ['./', 'art.css', 'bg/home.svg', 'bg/reading-hero.svg', 'bg/reading-pat.svg', 'bg/running-hero.svg', 'bg/running-pat.svg', 'bg/bible-hero.svg', 'bg/bible-pat.svg', 'bg/prayer-hero.svg', 'bg/prayer-pat.svg', 'bg/verse-hero.svg', 'bg/verse-pat.svg', 'bg/training-hero.svg', 'bg/training-pat.svg', 'bg/claude-hero.svg', 'bg/claude-pat.svg', 'bg/dapdap-hero.svg', 'bg/dapdap-pat.svg', 'bg/opic-hero.svg', 'bg/opic-pat.svg', 'bg/budget-hero.svg', 'bg/budget-pat.svg', 'bg/elec-hero.svg', 'bg/elec-pat.svg', 'bg/routine-hero.svg', 'bg/routine-pat.svg', 'version.js', 'index.html', 'backend.js', 'firebase-config.js', 'ai-config.js', 'dapdap.html', 'binder.html', 'routine.html', 'bible.html', 'prayer.html', 'verse.html', 'reading.html', 'claude-study.html', 'claude-lessons.js', 'running.html', 'training.html', 'planner.html', 'opic.html', 'opic-bank.js', 'opic-plus.js', 'budget.html', 'elec/index.html', 'elec/main.js', 'elec/engine.js', 'elec/store.js', 'elec/cloud.js', 'elec/style.css', 'elec/firebase-config.js', 'ios.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'splash.png'];

self.addEventListener('install', (e) => {
  // 아직 올리지 않은 파일이 있어도 설치가 멈추지 않게, 파일마다 따로 받아 둔다
  e.waitUntil(caches.open(V).then((c) => Promise.all(CORE.map((u) =>
    fetch(new Request(u, { cache: 'reload' })).then((r) => { if (r.ok) return c.put(u, r); }).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  // 버전이 주소에 들어 있는 외부 파일(로그인 도구, AI 음성 모델 실행 파일)은 보관본을 먼저 쓴다
  const sdk = (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) ||
              (url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/npm/'));
  if (!sameOrigin && !sdk) return; // 로그인·데이터 요청은 건드리지 않는다
  if (sdk) { // 로그인 도구 파일은 버전이 주소에 들어 있어서 보관본을 먼저 쓴다
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(V).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});

/* ---------- "3P 바인더 점검" 푸시 알림 ----------
   서버(Cloudflare)가 정각에 내용 없는 푸시를 보내면 여기서 시각을 보고 문구를 고른다. 푸시를 받으면 반드시 알림을 띄워야 한다. */
const CHECK_TEXT = {
  8: '오늘 1순위 할 일과 아침 습관을 확인해요. 지금 시작하세요.',
  11: '오전 할 일 진행을 확인해요. 못 한 습관이 있으면 지금 체크해요.',
  12: '오전에 계획대로 했는지 보고, 오후 할 일을 확인해요.',
  13: '점심 뒤 오후를 시작해요. 지금 할 일과 습관을 확인해요.',
  16: '오후 할 일 진행을 확인해요. 못 한 습관이 있으면 지금 체크해요.',
  17: '1순위 할 일을 끝냈는지 확인해요. 못 끝냈으면 지금 시간을 잡아요.',
  18: '남은 할 일과 습관을 확인하고, 저녁 계획을 정해요.',
  19: '저녁 습관과 남은 할 일을 확인해요.',
  21: '오늘 못 한 습관을 마저 체크하고, 내일 할 일을 미리 봐요.',
  22: '하루 마무리를 준비해요. 남은 습관을 체크하고 못 끝낸 일을 정리해요.'
};
self.addEventListener('push', (e) => {
  const h = new Date().getHours();
  const body = CHECK_TEXT[h] || '지금 할 일과 습관을 확인해요. 바인더 "지금 · 다음"을 봐요.';
  e.waitUntil(self.registration.showNotification('3P 바인더 · ' + h + '시 점검', {
    body, icon: 'icon-192.png', badge: 'icon-192.png', tag: '3p-check', renotify: true, data: { url: './' }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
