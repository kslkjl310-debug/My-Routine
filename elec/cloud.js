// Firebase(Auth + Firestore) 동기화. firebase-config.js에 설정이 있을 때만 불러온다.
// 모든 문서는 data/users/{uid}/elec/... 아래에 JSON 문자열로 저장한다 (Firestore 중첩 배열 제한 회피).
// Samuel's Routine 허브와 같은 Firebase 프로젝트를 쓴다. 허브의 보안 규칙(data/users/{uid}/**)이 그대로 적용된다.
// 허브와 같은 주소에서 열리므로 SDK 버전을 허브와 맞추고, Firestore 자체 캐시는 켜지 않는다
// (허브의 캐시 저장소와 겹치지 않게. 오프라인 보관은 이 앱의 IndexedDB가 한다).

const V = '10.12.2';
const B = `https://www.gstatic.com/firebasejs/${V}/`;

const root = (uid) => ['data', 'users', uid, 'elec'];

function pathOf(uid, key) {
  if (key === 'meta' || key === 'progress') return [...root(uid), 'state', key];
  if (key.startsWith('day:')) return [...root(uid), 'days', key.slice(4)];
  if (key.startsWith('mock:')) return [...root(uid), 'mocks', key.slice(5)];
  throw new Error('unknown key ' + key);
}
const safeId = (s) => s.replace(/[\/.#\[\]]/g, '_');

export async function initCloud(config) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(B + 'firebase-app.js'),
    import(B + 'firebase-auth.js'),
    import(B + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const readCol = async (...p) => {
    const out = {};
    (await F.getDocs(F.collection(db, ...p))).forEach((d) => { out[d.id] = d.data(); });
    return out;
  };

  return {
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    async signIn() {
      const p = new A.GoogleAuthProvider();
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) await A.signInWithRedirect(auth, p);
        else throw e;
      }
    },
    signOut: () => A.signOut(auth),

    // 풀이 기록 전체 읽기 → { meta, progress, days, mocks }
    async pullAll(uid) {
      const out = { meta: null, progress: null, days: {}, mocks: {} };
      const st = await readCol(...root(uid), 'state');
      if (st.meta) out.meta = JSON.parse(st.meta.json);
      if (st.progress) out.progress = JSON.parse(st.progress.json);
      for (const [id, d] of Object.entries(await readCol(...root(uid), 'days'))) out.days[id] = JSON.parse(d.json);
      for (const [id, d] of Object.entries(await readCol(...root(uid), 'mocks'))) out.mocks[id] = JSON.parse(d.json);
      return out;
    },
    async put(uid, key, value) {
      await F.setDoc(F.doc(db, ...pathOf(uid, key)), { json: JSON.stringify(value), updatedAt: Date.now() });
    },

    // 문제은행: 회차 파일 하나 = 문서 하나 (1MB 이하)
    async putBank(uid, name, data) {
      await F.setDoc(F.doc(db, ...root(uid), 'bank', safeId(name)), { name, json: JSON.stringify(data), updatedAt: Date.now() });
    },
    async getBank(uid) {
      const col = await readCol(...root(uid), 'bank');
      return Object.values(col).map((d) => ({ name: d.name, data: JSON.parse(d.json) }));
    },
    async putImage(uid, path, dataUrl) {
      await F.setDoc(F.doc(db, ...root(uid), 'images', safeId(path)), { path, dataUrl });
    },
    async getImage(uid, path) {
      const s = await F.getDoc(F.doc(db, ...root(uid), 'images', safeId(path)));
      return s.exists() ? s.data().dataUrl : null;
    },
  };
}
