/**
 * 구독 안내 창의 바깥일 : 기기에 적어 두기 · 지금 상태 모으기 · 신호 건네기.
 * 언제 띄우는지는 utils/subNudge.ts, 그리는 것은 components/SubNudge.tsx.
 * 본 자세 · 닫은 수는 이 기기에만 적는다(서버로 보내지 않는다).
 */
import { AppState, Keyboard } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Part } from '../data/exercises';
import type { SetDetail } from '../types';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useGuideStore } from '../stores/guideStore';
import { useLockStore } from '../stores/lockStore';
import { anyPopup } from '../stores/popupStore';
import { normLog } from '../utils/careLog';
import { restNow } from '../utils/restDays';
import { careDay } from '../utils/todayFit';
import { daysSinceFirst } from '../utils/rateMoment';
import { isProSub, normalizeSub, subOverdue } from '../utils/subscription';
import { freeWaiting, normNudge, nudgeStop, type NudgeKind, type NudgeSaved, type NudgeStop } from '../utils/subNudge';
import { noSignupKey } from '../utils/waitlistOffer';
import { purchasePending } from './billingService';
import { ledgerNow } from './nudgeLedger';
import { ratedToday, sinceTrouble } from './rating';
import { sawMyDoc } from './session';

/** 방금 무슨 일이 있었나. 띄울지는 받는 쪽이 정한다 */
export type NudgeSignal =
  | { kind: 'pick'; exId: string; part: Part }
  | { kind: 'stuck'; exId: string }
  | { kind: 'record'; exId: string; best: SetDetail }
  | { kind: 'protein' };

let hear: ((s: NudgeSignal) => void) | null = null;
export function onNudgeSignal(f: (s: NudgeSignal) => void): () => void {
  hear = f;
  return () => { if (hear === f) hear = null; };
}
export const signalNudge = (s: NudgeSignal): void => hear?.(s);

const key = (uid: string) => `mt-nudge-v1:${uid}`;
let mem: { uid: string; v: Promise<NudgeSaved> } | null = null;

function load(uid: string): Promise<NudgeSaved> {
  if (mem?.uid !== uid) {
    mem = {
      uid,
      v: AsyncStorage.getItem(key(uid))
        .then((raw) => normNudge(raw ? JSON.parse(raw) : null, Date.now()))
        // 읽지 못하면 언제 닫았는지 모른다. 방금 닫은 것으로 보고 쉰다
        .catch(() => ({ ...normNudge(null, Date.now()), last: Date.now() })),
    };
  }
  return mem.v;
}

export function patchNudge(uid: string, change: (s: NudgeSaved) => NudgeSaved): Promise<NudgeSaved> {
  const v = load(uid).then(change);
  mem = { uid, v };
  return v.then((next) => {
    AsyncStorage.setItem(key(uid), JSON.stringify(next)).catch(() => {});
    return next;
  });
}

/** 쓰기 시작한 지 며칠. 모르면 NaN */
export const nudgeJoinedDays = (): number =>
  daysSinceFirst(Date.now(), [useAuthStore.getState().user?.createdAt, ...useAppStore.getState().logs.map((l) => l.createdAt)]);

/** 지금 띄우면 안 되는 까닭. 띄워도 되면 null */
export async function nudgeStopNow(uid: string, kind: NudgeKind, path: () => string): Promise<NudgeStop | 'ledger' | null> {
  const [saved, pending, rated, saidNo] = await Promise.all([
    load(uid), purchasePending(uid), ratedToday(), AsyncStorage.getItem(noSignupKey(uid)).catch(() => null),
  ]);
  const { user, hydrating } = useAuthStore.getState();
  const st = useAppStore.getState();
  const sub = normalizeSub(user?.sub);
  return nudgeStop({
    now: Date.now(),
    kind,
    path: path(),
    known: user?.uid === uid && sawMyDoc(uid) && !hydrating,
    pro: user?.role === 'admin' || isProSub(sub),
    checking: pending || subOverdue(sub),
    offer: freeWaiting(sub, !!saidNo),
    joinedDays: nudgeJoinedDays(),
    inWorkout: !!st.session || !!st.summary,
    away: !!restNow(normLog(st.careLog).rests, careDay(), st.logs[0]?.createdAt),
    busy: anyPopup() || !!useGuideStore.getState().tour || useLockStore.getState().locked || Keyboard.isVisible() || (AppState.currentState ?? 'active') !== 'active',
    unsaved: st.pendingLogs.length > 0 || st.pendingMeals.length > 0,
    troubleMs: sinceTrouble(),
    endedAt: (sub.status === 'expired' && Date.parse(sub.expiresAt ?? '')) || 0,
    ratedToday: rated,
    saved,
    // 장부 : 오늘 결제 이야기나 축하가 있었나 · 하루 세 번 · 조심할 때 · '먼저 말 걸기'를 껐나
  }) ?? (ledgerNow('offer') ? 'ledger' : null);
}
