/**
 * 부대 식단을 저절로 새로 받기(1/2 대표 "월 주기로 네가 자동 최신화해줬으면 좋겠는데").
 *
 * 국방부 사이트는 국내 인터넷에만 답해 우리 서버(구글 클라우드)가 받지 못한다. 관리자가 앱을 켜면 그 폰이 조용히 받아 messMenu/{부대} 에 올리고,
 * 서버 messMenu 콜러블이 한 시간 안에 새것을 내보낸다. 배포도 사람 손도 필요 없다.
 *  - 회원 폰은 받지 않는다(올릴 권한도 없다 — 규칙의 '그 외 모든 경로'는 관리자만). 웹은 다른 사이트를 못 불러 하지 않는다.
 *  - 하루에 한 번까지. 이미 새것이면 국방부 사이트를 부르지 않는다(utils/messSheet.needMess). 여럿이 관리자여도 먼저 켠 폰만 받는다.
 *  - 못 받으면 전에 받아 둔 것이 그대로 쓰인다. 지금 상태는 관리자 탭 › 부대 식단.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { withTimeout } from './workoutService';
import { fetchSheet, mergeMess, messState, MESS_UNITS, needMess, savedMess, type MessSaved, type SheetGet } from '../utils/messSheet';

const KEY = 'mt-mess-feed';
const DAY_TRY_MS = 20 * 3600_000;

const get: SheetGet = async (url, init) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    // 글까지 다 받은 뒤에 시간 제한을 푼다
    const text = await res.text();
    return { ok: res.ok, status: res.status, text: async () => text };
  } finally { clearTimeout(timer); }
};

async function savedAll(): Promise<Map<string, MessSaved | null>> {
  const snap = await withTimeout(getDocs(collection(db, 'messMenu')), 15_000);
  const had = new Map(snap.docs.map((d) => [d.id, savedMess(d.data())]));
  return new Map(MESS_UNITS.map(([id]) => [id, had.get(id) ?? null]));
}

export type MessFeedState = ReturnType<typeof messState>;
export const messFeedState = async (): Promise<MessFeedState> => messState([...(await savedAll()).values()], Date.now());

export const canFeedMess = Platform.OS !== 'web';
let running: Promise<{ got: number; failed: number }> | null = null;

/** force = 관리자 탭에서 직접 눌렀다: 새것이 있어도 모두 다시 받는다 */
export function feedMess(force = false): Promise<{ got: number; failed: number }> {
  return (running ??= run(force).finally(() => { running = null; }));
}

async function run(force: boolean): Promise<{ got: number; failed: number }> {
  let got = 0, failed = 0;
  if (!canFeedMess) return { got, failed };
  const now = Date.now();
  if (!force) {
    const at = Number(await AsyncStorage.getItem(KEY).catch(() => null));
    if (at > 0 && now - at < DAY_TRY_MS && now >= at) return { got, failed };
  }
  const had = await savedAll();
  // 사이트에 몰리지 않게 한 곳씩
  for (const [id] of MESS_UNITS) {
    const old = had.get(id) ?? null;
    if (!force && !needMess(old, now)) continue;
    try {
      const next = mergeMess(old, await fetchSheet(id, now, get), now);
      if (!next) continue; // 아직 이번 달 식단을 올리지 않은 부대
      await withTimeout(setDoc(doc(db, 'messMenu', id), { at: next.at, json: JSON.stringify(next.days) }), 15_000);
      got += 1;
    } catch { failed += 1; }
  }
  // 모두 실패했으면(연결 없음 · 해외) 다음에 켤 때 다시 해 본다
  if (got || !failed) await AsyncStorage.setItem(KEY, String(now)).catch(() => {});
  return { got, failed };
}

let armed = false;
/** 관리자가 앱을 켰을 때 — 첫 화면이 다 뜬 뒤에 조용히 */
export function armMessFeed(): void {
  if (!canFeedMess || armed) return;
  armed = true;
  setTimeout(() => { void feedMess().catch(() => {}).finally(() => { armed = false; }); }, 20_000);
}
