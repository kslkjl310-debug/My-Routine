// 풀이 기록 저장: IndexedDB(이 기기) + Firestore(로그인 시 동기화)
import { normalizeState, mergeProgress, mergeMeta, mergeDay, mergeMock } from './engine.js';

const DB = 'elec-cbt';
const OS = 'kv';
let dbp = null;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(OS, mode);
    const req = fn(t.objectStore(OS));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
export const idbGet = (k) => run('readonly', (s) => s.get(k));
export const idbSet = (k, v) => run('readwrite', (s) => s.put(v, k));
const idbEntries = async () => {
  const keys = await run('readonly', (s) => s.getAllKeys());
  const vals = await run('readonly', (s) => s.getAll());
  return keys.map((k, i) => [k, vals[i]]);
};

export function valueOf(state, key) {
  if (key === 'meta') return state.meta;
  if (key === 'progress') return state.progress;
  if (key.startsWith('day:')) return state.days[key.slice(4)];
  if (key.startsWith('mock:')) return state.mocks[key.slice(5)];
}
export function allKeys(state) {
  return ['meta', 'progress', ...Object.keys(state.days).map((d) => 'day:' + d), ...Object.keys(state.mocks).map((m) => 'mock:' + m)];
}

export class Store {
  constructor() {
    this.cloud = null;
    this.uid = null;
    this.dirty = new Set();
    this.timer = null;
    this.status = 'local'; // local | synced | pending | error | offline
    this.onStatus = () => {};
  }

  async loadLocal() {
    const s = { meta: null, progress: {}, days: {}, mocks: {} };
    for (const [k, v] of await idbEntries()) {
      if (k === 'meta') s.meta = v;
      else if (k === 'progress') s.progress = v;
      else if (k.startsWith('day:')) s.days[k.slice(4)] = v;
      else if (k.startsWith('mock:')) s.mocks[k.slice(5)] = v;
    }
    return normalizeState(s);
  }

  setStatus(s) { this.status = s; this.onStatus(s); }

  // 이 기기에 바로 저장하고, 로그인 중이면 1.5초 모아서 클라우드에 올린다
  async save(state, keys) {
    for (const k of keys) {
      const v = valueOf(state, k);
      if (v !== undefined) await idbSet(k, structuredClone(v));
      if (this.uid) this.dirty.add(k);
    }
    if (this.uid) {
      this.setStatus('pending');
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(state), 1500);
    }
  }

  async flush(state) {
    clearTimeout(this.timer);
    if (!this.uid || !this.dirty.size) return;
    const keys = [...this.dirty];
    this.dirty.clear();
    try {
      await Promise.all(keys.map((k) => this.cloud.put(this.uid, k, valueOf(state, k))));
      this.setStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e) {
      console.error(e);
      keys.forEach((k) => this.dirty.add(k));
      this.setStatus('error');
    }
  }

  // 클라우드 기록을 가져와 이 기기 기록과 합친다. 합친 결과를 양쪽에 저장.
  async pullAndMerge(state) {
    if (!this.uid) return state;
    const r = await this.cloud.pullAll(this.uid);
    const out = normalizeState({
      meta: mergeMeta(state.meta, r.meta),
      progress: mergeProgress(state.progress, r.progress || {}),
      days: { ...state.days },
      mocks: { ...state.mocks },
    });
    for (const [d, v] of Object.entries(r.days)) out.days[d] = mergeDay(out.days[d], v);
    for (const [m, v] of Object.entries(r.mocks)) out.mocks[m] = mergeMock(out.mocks[m], v);
    // 달라진 것만 다시 올린다
    const remote = { meta: r.meta, progress: r.progress, days: r.days, mocks: r.mocks };
    const changed = allKeys(out).filter((k) => JSON.stringify(valueOf(out, k)) !== JSON.stringify(valueOf(remote, k)));
    for (const k of allKeys(out)) await idbSet(k, structuredClone(valueOf(out, k)));
    changed.forEach((k) => this.dirty.add(k));
    await this.flush(out);
    this.setStatus('synced');
    return out;
  }

  attach(cloud, uid) {
    this.cloud = cloud;
    this.uid = uid;
  }
  detach() {
    this.uid = null;
    this.dirty.clear();
    this.setStatus('local');
  }

  // 백업 복원: 복원한 기록이 클라우드의 기존 기록보다 우선하도록 시간을 갱신한 뒤 전부 덮어쓴다
  async replaceAll(state) {
    const now = Date.now();
    for (const p of Object.values(state.progress)) p.updatedAt = now;
    state.meta.settingsUpdatedAt = now;
    for (const d of Object.values(state.days)) d.rev = (d.rev || 0) + 1000;
    for (const m of Object.values(state.mocks)) m.updatedAt = now;
    const d = await db();
    await new Promise((res, rej) => {
      const t = d.transaction(OS, 'readwrite');
      const s = t.objectStore(OS);
      s.getAllKeys().onsuccess = (e) => e.target.result.filter((k) => !String(k).startsWith('bank')).forEach((k) => s.delete(k));
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    await this.save(state, allKeys(state));
  }
}
