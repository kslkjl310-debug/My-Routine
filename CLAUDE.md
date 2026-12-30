# My Tools (루틴 관리 앱) — 작업 규칙

개인용 PWA. 이 저장소의 `main` 브랜치가 그대로 GitHub Pages로 서빙된다.
- 사이트: https://kslkjl310-debug.github.io/My-Routine/
- `main`에 push하면 1~2분 뒤 사이트에 반영되고, 폰·PC 앱(서비스 워커가 네트워크 먼저)은 다시 열면 새 버전을 받는다.
- 사용자는 개발자가 아니다. **한국어 해요체, 쉬운 말**로 설명한다. 코드 용어 대신 화면에서 보이는 말로.
- 사용자는 폰에서 "이거 고쳐 줘"라고 하고 바로 반영되길 원한다. 수동 업로드 안내는 하지 않는다.

## 수정할 때마다 (꼭)
1. 코드를 고친다(아래 "파일 지도"에서 고칠 곳 확인).
2. `version.js`의 `APP_CHANGELOG` **맨 위**에 항목을 추가한다:
   `{ ver, date:'YYYY-MM-DD', kind, tools:[도구 이름], notes:[사용자가 보는 말, 해요체], files:[바뀐 파일] }`
   - 작은 수정(기능 하나, 화면 일부, 버그): 뒤 숫자 +1 (7.3 → 7.4), `kind:'minor'`
   - 큰 수정(새 도구, 화면 구조 개편, 저장 데이터 형식 변경): 앞 숫자 +1, 뒤 0 (7.4 → 8.0), `kind:'major'`
   - 애매하면 작은 수정. `APP_VERSION`은 맨 위 항목에서 자동으로 정해진다. 버전이 바뀌어야 `sw.js`의 보관본 이름이 바뀌어 폰에 새 파일이 들어간다.
3. `node tools/make-changelog.js` 로 CHANGELOG.md를 다시 만든다.
3-1. **`node tools/check.js`로 점검한다**(생성 파일이 원본과 같은지, 스크립트 문법, 버전 기록, sw.js 목록, 개인 파일). 컴퓨터에 Edge/Chrome이 있으면 `--browser`도 붙여 화면을 실제로 열어 오류를 본다. ✗가 하나라도 있으면 고친 뒤 올린다. 이 PC의 저장소는 `.githooks/pre-commit`이 커밋 때 자동으로 돌려요(`git config core.hooksPath .githooks`).
4. 커밋해서 `main`에 반영한다. 커밋 메시지 첫 줄: `v7.4 습관 루틴: 무엇을 바꿨는지`.
   - `main`에 바로 push할 수 없는 환경이면 PR을 만들고, 사용자에게 "GitHub 앱에서 Merge 버튼을 눌러 주세요"라고 안내한다.
5. 1~2분 뒤 `curl -s https://kslkjl310-debug.github.io/My-Routine/version.js | head -12`로 새 버전이 보이는지 확인하고, 사용자에게 새 버전 번호와 바뀐 내용을 알린다. "앱을 완전히 닫았다 다시 열면 위쪽에 vX.Y가 보여요."

## 파일 지도
**만들어지는 파일 — 직접 고치지 말 것.** `tools/*.body.html`을 고친 뒤 빌드한다.
| 결과 파일 | 원본 | 빌드 |
|---|---|---|
| bible.html | tools/bible.body.html | `node tools/make-bible.js` |
| prayer.html | tools/prayer.body.html | `node tools/make-prayer.js` |
| reading.html | tools/reading.body.html | `node tools/make-reading.js` |
| verse.html | tools/verse.body.html | `node tools/make-verse.js` |
| running.html | tools/running.body.html (+ ocr2.js, coach-qa.js) | `node tools/make-running.js` |
| training.html | tools/training.body.html | `node tools/make-training.js` |
| binder.html | tools/binder.body.html | `node tools/make-binder.js` |
모두 `tools/shim.js`(허브 연결 코드)를 `/*SHIM*/` 자리에 끼워 넣는다. shim.js를 고치면 위 7개를 전부 다시 빌드한다.

**직접 고치는 파일:** `index.html`(허브), `routine.html`(습관 루틴), `planner.html`, `opic.html`, `budget.html`, `dapdap.html`(답답노트), `backend.js`, `sw.js`, `ios.css`, `version.js`.

**`elec/`(전기기사 필기):** 사용자 PC의 별도 프로젝트(`문서\전기기사앱\app`)를 복사해 둔 것. 여기서 고치면 다음에 PC에서 덮어쓸 수 있으니, 고쳐야 하면 사용자에게 먼저 알린다. `elec/`는 반드시 폴더째 유지(파일을 맨 위로 꺼내면 허브 index.html이 덮여 앱 전체가 고장 난다).

## 구조 메모
- 허브 `index.html`: `TOOLS`(도구 목록: cat = 'main' 또는 영역 id work/grow/health/home/faith, ic·c1·c2 아이콘 이모지·그라데이션, short 아이콘 이름)와 `AREAS`(5개 영역)가 한 곳. 도구는 iframe으로 열고 저장은 허브가 postMessage로 중계한다. 폰 아래 탭/PC 왼쪽 탭: 바인더·습관·앱.
- 새 도구를 넣으면: `TOOLS`에 추가, `sw.js`의 `CORE` 목록에 파일 추가, 화면 첫 줄 `<html lang="ko" data-ios="a|b|p|o|g">` + `</head>` 앞 `<link rel="stylesheet" href="ios.css">`.
- `ios.css` 계열: a=bible·prayer·verse·reading·running·training, b=binder·routine, p=planner, o=opic, g=budget. b/p/o는 다크 지원 — 라이트 덮어쓰기는 `@media (prefers-color-scheme: light)` + `:not([data-theme="dark"])` 안에만.
- `.main`은 허브 레이아웃 클래스라 다른 요소에 class "main"을 쓰지 않는다.
- `firebase-config.js`의 값은 공개해도 되는 웹 설정이다(보안은 firestore.rules). 그래도 새 비밀값(API 키 등)은 절대 넣지 않는다.

## 확인(미리보기)
- `node tools/static.js` → http://localhost:5185/ (GitHub Pages와 같은 정적 서빙).
- 허브는 로그인 화면이 먼저 뜬다. 브라우저 콘솔에서 `startLocal()`로 이 기기 전용 모드로 들어가 확인하고, 끝나면 `Backend.setMode(null)`.

## 공개 저장소 주의
이 저장소는 공개다. 개인 기록(러닝 기록·말씀 암송·답답노트 불러오기 JSON 등), 개인 메모, 보관본은 올리지 않는다(`.gitignore` 참고). 커밋 전에 `git status`로 올라가는 파일을 확인한다.

## 앱 배경 그림 · 실행 효과 (v11.0)
- `art.css`와 `bg/*.svg`는 **`node tools/make-art.js`가 만든다**(직접 고치지 않는다). 앱을 추가하면 make-art.js의 `A` 목록(이름·아이콘·색)과 `M`(그림)에 넣고, 허브 `TOOLS`와 같은 키를 쓴다.
- 허브(`index.html`)가 도구를 열 때 `art.css`를 `<link>`로 붙이고 `<html data-art="1" data-app="키">`를 단다(`applyArt`). 도구 파일은 고치지 않는다. 허브 "앱" 화면의 "앱 배경 그림"으로 끄면(`localStorage mt-art=0`) 원래 모습이다. 바인더·플래너는 제외(`ART_SKIP`).
- 앱 화면의 아이콘을 누르면 아이폰처럼 커지며 열리는 효과(`zoomOpen`)가 나온다. 모션 줄이기 설정이면 효과 없이 바로 열린다.
- 새 파일을 `art.css`/`bg/`에 더하면 `sw.js`의 `CORE`에도 넣어야 오프라인에서 보인다(`tools/check.js`가 없는 파일을 잡아 준다).

## OPIc 통합 화면 · Claude 서버 (v12.0)
- `opic.html` 위쪽 탭에 "오늘 · 15문 모의고사 · 표현 복습"이 붙었다. 코드는 `opic-plus.js`, 질문은행은 `opic-bank.js`(직접 만든 문제, 목록에 이어 쓰면 늘어난다). 답답노트(`dapdap.html`)는 "표현 복습" 탭으로 합쳤고 **같은 저장소 `data/users/{uid}/dapdap/items`**를 쓴다(기록 그대로). 허브 `TOOLS.dapdap`은 `hidden + alias: 'opic'`라 앱 목록에서 숨고, 옛 연결(바인더·습관 루틴)은 OPIc 복습 탭으로 열린다. 복습 기록은 `as: 'dapdap'`로 보고해 바인더의 예전 측정이 이어진다. `dapdap.html` 파일은 지우지 않고 그대로 둔다.
- Claude는 Cloudflare 서버 함수(`dapdapnote/server/worker.js`, 이 폴더는 GitHub에 안 올라감)가 키를 갖고 대신 부른다. 모델은 Haiku 5.5. 허브는 도구마다 허용 작업을 제한한다(`index.html`의 `SAMPLE_OPS`, 서버도 같은 목록만 받는다). 작업: english, feedback, opicfb, translate, dict, quota.
- **예산 잠금**: KV `USAGE`에 하루 호출 수와 월 비용을 쌓는다. 하루 40회(`DAY_CALLS`), 한 달 0.38달러(`MONTH_BUDGET_USD`) — `wrangler.toml [vars]`에서 바꾸고 서버 폴더에서 `npx wrangler deploy`. 저장소(KV)가 없으면 호출하지 않는다. 번역·사전은 무료 서비스가 먼저, 실패할 때만 Claude.
- 주의: 저장소 루트에서 `wrangler`를 실행하지 말 것(루트를 정적 사이트로 배포하려는 설정 파일을 만들려 한다). 서버 배포는 `dapdapnote/server` 안에서만.
- (v12.1) "표현 복습" 탭은 `dapdap.html`을 `<iframe id="rv-frame">`으로 그대로 넣는다(디자인·기능 100% 원본). 안쪽 화면의 허브 요청은 `opic.html` 맨 위 브리지가 번호만 바꿔 허브로 전달하고(`window.__dapFrame`), 활동 보고에는 `as: 'dapdap'`를 붙인다. `dapdap.html`을 고치면 그대로 반영된다. 허브 밖(단독 실행)에서는 간단 복습 화면(`renderReviewLite`)이 대신 열린다.

## 점검 알림 · 푸시 (v12.2)
- 허브 "앱" 탭 맨 아래 "점검 알림 (매시간 정각)"을 켜면 이 기기가 서버에 등록된다(`index.html`의 `toggleNoti`). 서버는 Cloudflare 서버 함수(`dapdapnote/server/worker.js`)의 cron이 한국 8~22시 정각에 **내용 없는 Web Push**를 보내고, 알림 문구는 `sw.js`의 `push` 처리기가 시각(`CHECK_TEXT`)을 보고 고른다. 문구를 바꾸려면 `sw.js`만 고치면 된다.
- 시간대는 `wrangler.toml`의 `PUSH_START`/`PUSH_END`와 `[triggers] crons`(UTC)를 같이 바꾸고 서버 폴더에서 `npx wrangler deploy`. 기기 주소는 KV `USAGE`의 `push:` 키(최대 5대), VAPID 개인키는 비밀 설정 `VAPID_PRIVATE`(공개키는 `ai-config.js`의 `PUSH_PUBLIC_KEY`). 푸시 작업(pushsub·pushunsub·pushtest·pushstatus)은 Claude를 부르지 않아 예산 장부와 무관하고, 허브만 쓴다(`SAMPLE_OPS`에 없음).
- 폰의 배터리 설정에서 Chrome이 "잠자는 앱"이면 알림이 늦거나 안 올 수 있다. 시험은 "시험 알림 보내기"로.
