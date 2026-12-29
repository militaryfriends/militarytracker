/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 쉬어 가기(12/30 케어 ⑤) — "며칠 쉴게요"라고 말한 동안의 규칙. 순수 함수. 저장은 appStore.careLog.rests(기기에만).
 *  · 쉬는 동안 운동 알림(결석 · 운동 시간 · 체크인)을 예약하지 않는다. 구독이 끝나기 전 알림은 회원의 돈 일이라 그대로 둔다
 *  · 다시 시작하는 날 아침에 한 번 부르고, 코치가 첫날을 가볍게 할지 묻는다
 *  · 쉬는 동안 운동하면 쉬기는 거기서 끝난다
 *  · 주 연속은 쉰 주를 세지도 끊지도 않는다. 한 번에 최대 2주(utils/stageCheer.ts weekRun)
 */
export interface Rest { /** 쉬기 시작한 날 · 다시 시작하는 날(careDay) */ from: string; back: string; /** 고른 때(ms) */ at: number }

export const REST_MAX = 14;
export const REST_PICKS: readonly number[] = [3, 7];
/** 다시 부르는 시각 */
export const BACK_HOUR = 8;
const KEEP = 12;
const DAY = 86_400_000;
const ms = (d: string): number => Date.parse(`${d}T00:00:00Z`);
export const plusDays = (d: string, n: number): string => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const clampDays = (n: number): number => Math.min(REST_MAX, Math.max(1, Math.round(n) || 1));

/** 오늘부터 n일 쉰다. 이미 쉬는 중이면 그 쉬기를 오늘부터 다시 정한다 */
export function startRest(list: readonly Rest[], days: number, today: string, at: number): Rest[] {
  const back = plusDays(today, clampDays(days));
  const kept = list.filter((r) => r.back > r.from).map((r) => (r.back > today ? { ...r, back: today } : r)).filter((r) => r.back > r.from);
  return [...kept, { from: today, back, at }].slice(-KEEP);
}
/** 지금 끝낸다 — 오늘이 다시 시작하는 날이 된다 */
export const endRest = (list: readonly Rest[], today: string): Rest[] =>
  list.map((r) => (r.from <= today && r.back > today ? { ...r, back: today } : r)).filter((r) => r.back > r.from);

/** 가장 나중에 쉬어 간 것. lastAt = 마지막 운동을 마친 때 : 쉬기로 한 뒤에 운동했으면 지난 일이라 없다 */
export function lastRest(list: readonly Rest[], lastAt?: string | null): Rest | null {
  const r = list[list.length - 1];
  return !r || (lastAt && Date.parse(lastAt) > r.at) ? null : r;
}
/** 지금 쉬는 중인가 */
export function restNow(list: readonly Rest[], today: string, lastAt?: string | null): Rest | null {
  const r = lastRest(list, lastAt);
  return r && today >= r.from && today < r.back ? r : null;
}
/** 오늘이 다시 시작하는 날인가(쉬는 동안 운동했으면 아니다) */
export const backToday = (list: readonly Rest[], today: string, lastAt?: string | null): boolean => lastRest(list, lastAt)?.back === today;
/** 다시 시작하는 날의 그 시각(기기 시간) */
export function backAt(r: Rest, hour = BACK_HOUR): Date {
  const [y, m, d] = r.back.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0);
}
/** 알림 시각 가운데 쉬는 동안 것을 뺀다. 다시 시작하는 날과 이튿날까지는 결석을 세지 않는다(slack) */
export const afterRest = <T>(list: readonly T[], r: Rest | null, when: (x: T) => Date, slack = 0): T[] => {
  if (!r) return [...list];
  const from = backAt(r, 0).getTime() + slack * DAY;
  return list.filter((x) => when(x).getTime() >= from);
};
/** '1/6' */
export const shortDay = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
