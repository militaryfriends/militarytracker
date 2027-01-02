/**
 * 다른 앱 기록 가져오기 · 지난 운동 적기(2027-01-02) — 서버와 기기에 넣고, 되돌리고, 고친다. 읽고 맞추는 것은 utils/importText · importLog.
 *
 *  · 가져온 기록 한 묶음에는 같은 표(imp)가 붙는다. 그 표로 한꺼번에 되돌린다
 *  · 수백 건을 한 번에 넣으므로 끝낸 운동처럼 대기열(sync.ts)에 쌓지 않는다. 연결이 끊기면 들어간 데까지만 세고, 나머지는 다시 누르면 이어진다(같은 문서 id)
 *  · 건강 앱에는 보내지 않는다 — 몇 달 전 운동이 오늘 한 것처럼 활동 링에 더해지지 않게
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getDocsFromServer, limit as fsLimit, orderBy, query, where, writeBatch, type QueryConstraint } from 'firebase/firestore';
import { httpsCallable, type FunctionsError } from 'firebase/functions';
import { auth, db, functions } from './firebase';
import { saveStats } from './authService';
import { normalizeLog, withTimeout } from './workoutService';
import { persistLog } from './sync';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { LOGS_KEEP, mergeByCreatedAt, stableDocId } from '../utils/merge';
import { touchLogs } from './editLog';
import { prLost, statsAdd, statsDrop, type PhotoDay } from '../utils/importLog';
import { shift } from '../utils/importText';
import { askAgain, callText } from '../utils/callError';
import { showAlert } from '../utils/alert';
import { t } from '../i18n';
import type { WeightRecord, WorkoutLog } from '../types';

type NewLog = Omit<WorkoutLog, 'id'>;
const logsAt = (x: NewLog) => doc(db, 'workoutLogs', stableDocId(x.userId, x.createdAt));
const withId = (x: NewLog): WorkoutLog => ({ id: stableDocId(x.userId, x.createdAt), ...x });
const dayStart = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).toISOString(); };

async function read(uid: string, ...more: QueryConstraint[]): Promise<WorkoutLog[]> {
  const snap = await withTimeout(getDocsFromServer(query(collection(db, 'workoutLogs'), where('userId', '==', uid), ...more)), 15_000);
  return snap.docs.flatMap((d) => { try { return [normalizeLog(d.id, d.data())]; } catch { return []; } });
}
/** 이 날짜들 사이에 이미 있는 기록(서버) — 겹친 날을 미리 빼 두려고 */
export async function logsBetween(uid: string, from: string, to: string): Promise<WorkoutLog[]> {
  const out: WorkoutLog[] = [];
  let end = dayStart(shift(to, 2));
  for (let i = 0; i < 10; i++) {
    const got = await read(uid, where('createdAt', '>=', dayStart(shift(from, -1))), where('createdAt', '<', end), orderBy('createdAt', 'desc'), fsLimit(300));
    out.push(...got);
    if (got.length < 300) break;
    end = got[got.length - 1].createdAt;
  }
  return out;
}

/** 통계 — 화면은 바로, 서버에는 뒤에서(sync.ts bumpStats 와 같다) */
function putStats(uid: string, make: (prev: NonNullable<ReturnType<typeof useAuthStore.getState>['user']>['stats']) => NonNullable<NonNullable<ReturnType<typeof useAuthStore.getState>['user']>['stats']>) {
  const { user, patchUser } = useAuthStore.getState();
  if (!user || user.uid !== uid) return;
  const stats = make(user.stats);
  patchUser({ stats });
  saveStats(uid, stats).catch(() => {});
}
const putLogs = (make: (logs: WorkoutLog[]) => WorkoutLog[]) => {
  const st = useAppStore.getState();
  st.setLogs(make(st.logs).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, LOGS_KEEP));
  touchLogs();
};

const CHUNK = 200;
/** 넣기 — 들어간 것을 돌려준다. 다 못 넣었으면 left 에 남은 것 */
export async function saveImport(uid: string, logs: readonly NewLog[], onProgress?: (done: number) => void): Promise<{ saved: WorkoutLog[]; left: NewLog[] }> {
  const saved: WorkoutLog[] = [];
  let left: NewLog[] = [];
  for (let i = 0; i < logs.length; i += CHUNK) {
    const part = logs.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    part.forEach((x) => batch.set(logsAt(x), x));
    try {
      await withTimeout(batch.commit(), 25_000);
    } catch (e) {
      console.warn('[import] save', (e as { code?: string })?.code);
      left = logs.slice(i);
      break;
    }
    saved.push(...part.map(withId));
    onProgress?.(saved.length);
  }
  if (saved.length) {
    putStats(uid, (prev) => statsAdd(prev, saved, useAppStore.getState().logs));
    const mine = new Set(saved.map((x) => x.createdAt));
    putLogs((now) => [...saved, ...now.filter((x) => !mine.has(x.createdAt))]);
  }
  return { saved, left };
}

// ─── 몸무게 ────────────────────────────────────────────────────────────────
const bodyAt = (x: Omit<WeightRecord, 'id'>) => doc(db, 'weights', stableDocId(x.userId, x.createdAt!));
/** 이 날짜들 사이에 이미 적힌 몸무게의 날짜(서버 + 기기) — 그날 것은 새로 넣지 않는다 */
export async function bodyDays(uid: string, from: string, to: string): Promise<Set<string>> {
  const have = new Set(useAppStore.getState().weights.map((w) => w.date));
  let end = dayStart(shift(to, 2));
  for (let i = 0; i < 10; i++) {
    const snap = await withTimeout(getDocsFromServer(query(collection(db, 'weights'), where('userId', '==', uid), where('createdAt', '>=', dayStart(shift(from, -1))), where('createdAt', '<', end), orderBy('createdAt', 'desc'), fsLimit(300))), 15_000);
    snap.docs.forEach((d) => have.add(String(d.get('date'))));
    if (snap.docs.length < 300) break;
    end = String(snap.docs[snap.docs.length - 1].get('createdAt'));
  }
  return have;
}
/** 몸무게 넣기 — 그날 낮 12시에 놓는다(오늘이면 지금보다 앞). 다 못 넣으면 던진다(같은 문서 id 라 다시 눌러도 겹치지 않는다) */
export async function saveBodies(uid: string, list: readonly { date: string; kg: number }[], imp: string): Promise<number> {
  const rows = list.map(({ date, kg }): Omit<WeightRecord, 'id'> => {
    const [y, m, d] = date.split('-').map(Number);
    return { userId: uid, date, kg, createdAt: new Date(Math.min(new Date(y, m - 1, d, 12).getTime(), Date.now() - 60_000)).toISOString(), src: 'import', imp };
  });
  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = writeBatch(db);
    rows.slice(i, i + CHUNK).forEach((x) => batch.set(bodyAt(x), x));
    await withTimeout(batch.commit(), 25_000);
  }
  const st = useAppStore.getState();
  st.setWeights(mergeByCreatedAt(rows.map((x) => ({ id: stableDocId(uid, x.createdAt!), ...x })), st.weights, Math.max(30, st.weights.length)));
  return rows.length;
}
async function dropBodies(uid: string, imp: string): Promise<number> {
  const snap = await withTimeout(getDocsFromServer(query(collection(db, 'weights'), where('userId', '==', uid), where('imp', '==', imp))), 15_000);
  for (let i = 0; i < snap.docs.length; i += CHUNK) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + CHUNK).forEach((d) => batch.delete(d.ref));
    await withTimeout(batch.commit(), 25_000);
  }
  const st = useAppStore.getState();
  if (snap.docs.length) st.setWeights(st.weights.filter((w) => w.imp !== imp));
  return snap.docs.length;
}

/** 지우기(가져온 것 · 직접 적은 것) — 개인 기록이 그 안에서 나왔으면 남은 기록으로 다시 셈한다 */
async function drop(uid: string, gone: readonly WorkoutLog[]): Promise<void> {
  for (let i = 0; i < gone.length; i += CHUNK) {
    const batch = writeBatch(db);
    gone.slice(i, i + CHUNK).forEach((x) => batch.delete(logsAt(x)));
    await withTimeout(batch.commit(), 25_000);
  }
  const at = new Set(gone.map((x) => x.createdAt));
  const waiting = useAppStore.getState().pendingLogs.filter((x) => at.has(x.createdAt)).map((x) => x.createdAt);
  if (waiting.length) useAppStore.getState().discardPending(waiting);
  const stats = useAuthStore.getState().user?.stats;
  // 남은 기록 전부 — 지금의 개인 기록이 지운 것에서 나왔을 때만 읽는다. 못 읽으면 기기에 있는 것으로
  const rest = prLost(stats, gone).length ? await allLogs(uid).catch(() => useAppStore.getState().logs) : [];
  putStats(uid, (prev) => statsDrop(prev, gone, rest.filter((x) => !at.has(x.createdAt))));
  putLogs((now) => now.filter((x) => !at.has(x.createdAt)));
}
async function allLogs(uid: string): Promise<WorkoutLog[]> {
  const out: WorkoutLog[] = [];
  for (let i = 0; i < 12; i++) {
    const got = await read(uid, ...(out.length ? [where('createdAt', '<', out[out.length - 1].createdAt)] : []), orderBy('createdAt', 'desc'), fsLimit(300));
    out.push(...got);
    if (got.length < 300) break;
  }
  return out;
}
export const removeLog = (uid: string, log: WorkoutLog): Promise<void> => drop(uid, [log]);

/** 지난 운동 하나를 적는다 — 연결이 없어도 기기에 남고 나중에 올라간다 */
export const addPast = (uid: string, log: NewLog): Promise<boolean> => persistLog(uid, log).finally(touchLogs);

/** 고치기 — 날짜가 바뀌면 새 자리로 옮긴다 */
export async function replaceLog(uid: string, old: WorkoutLog, next: NewLog): Promise<void> {
  const batch = writeBatch(db);
  batch.set(logsAt(next), next);
  if (next.createdAt !== old.createdAt) batch.delete(logsAt(old));
  await withTimeout(batch.commit(), 15_000);
  const waiting = useAppStore.getState().pendingLogs.some((x) => x.createdAt === old.createdAt);
  if (waiting) useAppStore.getState().discardPending([old.createdAt]);
  const stats = useAuthStore.getState().user?.stats;
  const rest = prLost(stats, [old]).length ? await allLogs(uid).catch(() => useAppStore.getState().logs) : [];
  const fresh = withId(next);
  putStats(uid, (prev) => {
    const less = statsDrop(prev, [old], rest.filter((x) => x.createdAt !== old.createdAt && x.createdAt !== next.createdAt));
    return statsAdd(less, [fresh], useAppStore.getState().logs.filter((x) => x.createdAt !== old.createdAt));
  });
  putLogs((now) => [fresh, ...now.filter((x) => x.createdAt !== old.createdAt && x.createdAt !== next.createdAt)]);
}

// ─── 가져온 묶음 ───────────────────────────────────────────────────────────
/** 언제 며칠치를 가져왔는지 — 이 기기에만. 되돌리기에 쓴다 */
export interface ImportNote { imp: string; at: string; /** 운동한 날 */ days: number; from: string; to: string; /** 몸무게 */ bodies?: number }
const KEY = (uid: string) => `mt-imports:${uid}`;
export async function importNotes(uid: string): Promise<ImportNote[]> {
  try { const x = JSON.parse((await AsyncStorage.getItem(KEY(uid))) ?? '[]') as ImportNote[]; return Array.isArray(x) ? x : []; } catch { return []; }
}
export async function noteImport(uid: string, n: ImportNote): Promise<void> {
  const all = (await importNotes(uid)).filter((x) => x.imp !== n.imp);
  await AsyncStorage.setItem(KEY(uid), JSON.stringify([n, ...all].slice(0, 10))).catch(() => {});
}
/** 그때 가져온 것을 모두 지운다. 지운 운동과 몸무게 수 */
export async function undoImport(uid: string, imp: string): Promise<{ logs: number; bodies: number }> {
  const gone = await read(uid, where('imp', '==', imp));
  if (gone.length) await drop(uid, gone);
  const bodies = await dropBodies(uid, imp);
  const all = (await importNotes(uid)).filter((x) => x.imp !== imp);
  await AsyncStorage.setItem(KEY(uid), JSON.stringify(all)).catch(() => {});
  return { logs: gone.length, bodies };
}

// ─── 화면 → 글자(서버 aiCoach 의 screens 갈래) ─────────────────────────────
const CONSENT = (uid: string) => `mt-screens-consent-v1:${uid}`;
export const screensConsentText = () =>
  t('고른 영상 · 캡처에서 골라낸 화면이나 붙여 넣은 글이 외부 AI 서비스(Anthropic, 미국)로 전송되어, 거기 적힌 날짜 · 종목 · 무게 · 횟수 · 시간 · 거리 · 몸무게를 옮겨 적는 데에만 쓰입니다.\n\n영상은 폰 밖으로 나가지 않고, 보낸 화면과 글은 저장하지 않습니다. 이름 · 전화번호 같은 개인정보는 나오지 않게 해 주세요.');
export async function askScreensConsent(): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  if ((await AsyncStorage.getItem(CONSENT(uid)).catch(() => null)) === 'yes') return true;
  return new Promise<boolean>((resolve) => {
    showAlert('화면 전송 동의', screensConsentText(), [
      { text: '동의하지 않음', style: 'cancel', onPress: () => resolve(false) },
      { text: '동의', onPress: () => { AsyncStorage.setItem(CONSENT(uid), 'yes').catch(() => {}); resolve(true); } },
    ]);
  });
}

export interface ScreensOn { on: boolean; /** 아이폰 옛 빌드에서도 영상을 고르게 할까(서버 스위치) */ iosVideo: boolean }
let known: ScreensOn | null = null;
/** 화면 읽기가 켜져 있나 — 앱을 켠 동안 한 번만 묻는다. 못 물었으면 꺼짐 */
export async function screensOn(): Promise<ScreensOn> {
  if (known) return known;
  try {
    const res = await askAgain(() => httpsCallable(functions, 'aiCoach', { timeout: 10_000 })({ screens: {} }));
    const x = (res.data as { screens?: { enabled?: unknown; iosVideo?: unknown } })?.screens;
    known = { on: x?.enabled === true, iosVideo: x?.iosVideo === true };
    return known;
  } catch {
    return { on: false, iosVideo: false };
  }
}

/** 오늘 읽을 수 있는 만큼을 다 썼다 */
export class ScreensFull extends Error {}
/** 화면 몇 장(data URL) 또는 글 → 적힌 날들 */
export async function readScreens(photos: readonly string[], text?: string): Promise<PhotoDay[]> {
  const list = photos.flatMap((x) => { const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(x); return m ? [{ type: m[1], data: m[2] }] : []; });
  try {
    const res = await askAgain(() => httpsCallable(functions, 'aiCoach', { timeout: 58_000 })({ screens: list.length ? { photos: list } : { text } }));
    const days = (res.data as { screens?: { days?: unknown } })?.screens?.days;
    return Array.isArray(days) ? (days as PhotoDay[]) : [];
  } catch (e) {
    const d = (e as FunctionsError)?.details as { reason?: string } | undefined;
    if ((e as FunctionsError)?.code === 'functions/resource-exhausted' && d?.reason) throw new ScreensFull(t('오늘 읽을 수 있는 화면을 다 썼어요. 내일 이어서 가져올 수 있어요.'));
    throw new Error(t(callText(e, '화면을 읽지 못했어요. 잠시 후 다시 해 주세요.')));
  }
}
