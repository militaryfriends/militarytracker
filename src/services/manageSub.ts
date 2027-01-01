/**
 * [구독 관리 · 해지] · [취소하기]를 누른 사람을 스토어 구독 화면으로 보낸다.
 * 돈을 내는 사람에게는 그 전에 **평생 딱 한 번** 한 장을 보인다(components/LeaveSheet.tsx, 12/29 대표 승인).
 * 12/26의 가격 안내 창("해지했다가 다시 시작하면 오른 가격")은 이 한 장의 한 줄로 들어갔다. 창이 둘이 되지 않게 본 표시도 같은 것을 쓴다.
 *  · 막지 않는다: 해지하러 가는 버튼이 늘 같은 자리에 같은 크기로 있다. 값을 못 받거나 늦으면 그 줄만 빼고, 읽지 못하면 바로 스토어를 연다.
 *    해지를 어렵게 하거나 거듭 말리는 화면은 전자상거래법(제21조의2)도 막고, '불편하시면 바로 취소'라는 우리 약속과도 어긋난다.
 *  · 무료 기간의 [취소하기]는 이미 한 번 되물었으니(app/subscribe.tsx askCancel) 바로 연다. 계정을 지우는 길(설정)에서도 띄우지 않는다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { keepPriceOf } from '../config/entitlements';
import { cancelEndsAt } from '../utils/eventBonus';
import type { Subscription } from '../types';
import { normalizeSub } from '../utils/subscription';
import { getOfferings, openManageSubscription } from './billingService';
import { auth } from './firebase';
import { didNow } from './didNow';
import { carefulNow } from './nudgeLedger';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { projectNow } from '../components/body/progress';
import { localDate } from './workoutService';

const seenKey = (uid: string) => `mt-keep-price-seen:${uid}`;
/** 스토어 값을 기다리는 가장 긴 시간 — 해지하러 온 사람을 세워 두지 않는다 */
const WAIT_MS = 1200;

export interface Leaving {
  url: string;
  /** 해지해도 이날까지는 쓴다(ISO). 모르면 null */
  until: string | null;
  /** 지금 가격이 이어 쓰는 동안만 유지된다는 것. 그 약속이 맞는 회원이고 스토어 값을 읽었을 때만 */
  keep: { now: string; from: string; price: string; raised: boolean } | null;
  /** 직접 한 것. 다 알지 못하거나 조심할 때면 null */
  did: { workouts: number; records: number; pct: number } | null;
  /** 진행 중인 프로젝트가 있나 · 목표 몸에 닿았나 */
  running: boolean; reached: boolean;
}

/** 지금까지 한 것 : 가입한 날부터 센다. 기기에 기록이 다 없으면 계정에 적힌 운동 수만 말한다 */
function didEver(): Leaving['did'] {
  if (carefulNow()) return null;
  const { user } = useAuthStore.getState();
  if (!user) return null;
  const did = didNow(0, Date.now(), false);
  const workouts = Math.max(user.stats?.totalLogs ?? 0, did?.workouts ?? 0);
  // 적게 한 사람에게 적은 숫자를 들이밀지 않는다
  if (workouts < 3) return null;
  return { workouts, records: did?.records ?? 0, pct: goalNow()?.pct ?? 0 };
}
function goalNow() {
  const st = useAppStore.getState();
  const p = st.project?.userId === useAuthStore.getState().user?.uid && st.project?.status === 'active' ? st.project : null;
  return p ? projectNow(p, st.checkins, st.weights) : null;
}

let busy = false;
/** show = 한 장을 띄우는 일(부른 화면이 그린다). 이미 봤거나 보일 사람이 아니면 부르지 않고 바로 스토어를 연다 */
export async function openManage(url: string, raw: Subscription, show: (l: Leaving) => void): Promise<void> {
  const uid = auth.currentUser?.uid;
  const sub = normalizeSub(raw);
  // 이미 해지한 사람 · 무료 기간 · 결제가 밀려 수단을 고치러 온 사람은 바로
  if (!uid || sub.status !== 'active') { openManageSubscription(url); return; }
  if (busy) return;
  busy = true;
  try {
    const seen = await AsyncStorage.getItem(seenKey(uid)).catch(() => '1');
    if (seen) { openManageSubscription(url); return; }
    const list = await Promise.race([
      getOfferings().catch(() => null),
      new Promise<null>((res) => { setTimeout(() => res(null), WAIT_MS); }),
    ]);
    // 적어 두지 못하면 다음에 또 뜬다. 그럴 바에는 보이지 않는다
    const wrote = await AsyncStorage.setItem(seenKey(uid), '1').then(() => true, () => false);
    if (!wrote) { openManageSubscription(url); return; }
    const goal = goalNow();
    show({
      url, did: didEver(), running: !!goal, reached: !!goal?.reached, until: Date.parse(sub.expiresAt ?? '') > Date.now() ? cancelEndsAt(sub) : null,
      keep: list ? keepPriceOf(sub.productId, list, localDate()) : null,
    });
  } finally {
    busy = false;
  }
}
