/** 회원이 한 것 : 지금 기록에서 센 숫자(utils/didWell.ts) */
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { didIn, trialStart, usedWell, type Did } from '../utils/didWell';
import { normalizeSub } from '../utils/subscription';
import { LOGS_KEEP } from './session';

/** 그 기간에 한 것. 다 알지 못하거나 적게 했으면 null : 그때는 숫자를 말하지 않는다. enough = 적게 했으면 null 로 볼까 */
export function didNow(from: number, to: number = Date.now(), enough = true): Did | null {
  const user = useAuthStore.getState().user;
  if (!user) return null;
  const did = didIn(useAppStore.getState().logs, { uid: user.uid, from, to, keep: LOGS_KEEP, pr: user.stats?.pr });
  return did && (!enough || usedWell(did.workouts, (to - from) / 86_400_000)) ? did : null;
}
/** 무료로 쓰는 동안 한 것 */
export function didInTrial(): Did | null {
  const from = trialStart(normalizeSub(useAuthStore.getState().user?.sub));
  return from === null ? null : didNow(from);
}
