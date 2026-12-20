/**
 * 앱 잠금의 '운동 중' 예외(12/21 5차 · 통11) — src/components/BioGate.native.tsx 가 쓴다.
 *
 * 앱 잠금은 5분 넘게 나갔다 돌아오면 묻는다. 운동 중에는 묻지 않는다(쉬는 동안 다른 앱을 보고 오면 세트마다 잠금이 떴다).
 * 예전엔 '운동 세션이 남아 있다'만 봤다 — 운동을 시작만 해 두고 방치하면 세션이 최대 12시간 남아 그동안 잠금이 아예 안 걸렸다.
 * 지금은 '지금도 운동하고 있다'고 볼 근거가 있을 때만 예외로 둔다:
 *  · 휴식 타이머가 돌고 있다
 *  · 마지막으로 세트를 건드린 지(무게 · 횟수 입력, 세트 체크, 증량 적용 — session.lastActiveAt. 없으면 시작 시각) 30분이 안 됐다
 *  · 운동을 끝낸 지 30분이 안 된 결과 화면
 *
 * 30분인 이유: 세트 사이에는 휴식(앱 상한 10분) + 세트 하는 시간 + 기구 옮기기 · 기다리기가 낀다. 길게 잡아도 20분 안쪽이라
 * 운동하는 사람에게는 잠금이 뜨지 않고, 방치한 세션은 30분 뒤부터 다시 잠긴다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** 마지막으로 세트를 건드린 뒤 이 안이면 운동 중으로 본다 */
export const WORKOUT_ACTIVE_MS = 30 * 60_000;
/** 휴식 타이머로 인정하는 가장 먼 종료 시각 — 앱의 휴식 상한(10분)에 여유. 시계가 바뀌어 한참 뒤로 남은 값은 믿지 않는다 */
export const REST_TRUST_MS = 15 * 60_000;

/** appStore.session 에서 보는 칸만 */
export interface LockSession {
  startedAt?: number;
  lastActiveAt?: number;
  restEndsAt?: number | null;
}
/** appStore.summary 에서 보는 칸만 */
export interface LockSummary {
  /** 끝난 시각(ISO) */
  endedAt?: string;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** 그 시각이 지금에서 WORKOUT_ACTIVE_MS 안쪽인가 — 시계가 조금 뒤로 간 것(음수)도 같은 폭까지는 받아 준다 */
const recent = (at: number | null, now: number): boolean => at !== null && Math.abs(now - at) < WORKOUT_ACTIVE_MS;

/** 지금 운동하고 있다고 볼 수 있는가 */
export function workoutActive(session: LockSession | null | undefined, now: number): boolean {
  if (!session || !Number.isFinite(now)) return false;
  const rest = num(session.restEndsAt);
  if (rest !== null && rest > now && rest - now <= REST_TRUST_MS) return true;
  return recent(num(session.lastActiveAt) ?? num(session.startedAt), now);
}

/** 방금 끝낸 운동의 결과 화면인가 — 끝난 시각을 모르면 아니다 */
export function summaryFresh(summary: LockSummary | null | undefined, now: number): boolean {
  if (!summary || !Number.isFinite(now)) return false;
  const at = typeof summary.endedAt === 'string' ? Date.parse(summary.endedAt) : NaN;
  return recent(num(at), now);
}

/** 앱 잠금을 묻지 않아도 되는 운동 상태인가(운동 중 · 방금 끝낸 결과 화면) */
export function lockExempt(session: LockSession | null | undefined, summary: LockSummary | null | undefined, now: number): boolean {
  return workoutActive(session, now) || summaryFresh(summary, now);
}
