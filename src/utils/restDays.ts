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
/** 쉬고 와서 아직 운동하지 않은 첫 사흘인가 */
export const justBack = (r: Rest | null, today: string): boolean => !!r && today >= r.back && today < plusDays(r.back, BACK_SLACK);
export const BACK_SLACK = 3;
/** 다시 시작하는 날의 그 시각(기기 시간) */
export function backAt(r: Rest, hour = BACK_HOUR): Date {
  const [y, m, d] = r.back.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0);
}
/** 알림 시각 가운데 쉬는 동안 것을 뺀다 */
export const afterRest = <T>(list: readonly T[], r: Rest | null, when: (x: T) => Date): T[] => {
  const from = r ? backAt(r, 0).getTime() : 0;
  return list.filter((x) => when(x).getTime() >= from);
};
/** 결석은 돌아온 날부터 다시 센다 — 쉬겠다고 한 날을 결석으로 치지 않는다 */
export const missFrom = (lastIso: string, r: Rest | null): string => (r && backAt(r, 0).getTime() > Date.parse(lastIso) ? backAt(r, 0).toISOString() : lastIso);
/** 운동 시간 알림 — 쉬고 왔으면 돌아온 날부터 사흘(그 뒤는 결석 알림). days(null) = 마지막 운동을 모르는 것처럼 이레 치 */
export function timesBack(days: (last: string | null) => Date[], lastIso: string | null, r: Rest | null): Date[] {
  if (!r) return days(lastIso);
  const end = new Date(backAt(r, 0)); end.setDate(end.getDate() + BACK_SLACK);
  return afterRest(days(null), r, (x) => x).filter((x) => x.getTime() < end.getTime());
}
/** '1/6' */
export const shortDay = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
