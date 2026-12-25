/**
 * 별점을 부탁하기 좋은 때인가(12/26) : 운동 완료 화면을 닫는 순간에 한 번 본다. 순수 함수(시험: __tests__/csReview1226.test.ts).
 *
 * 예전 규칙은 "운동을 세 번 끝냈으면 그 자리에서"였다. 세 번째 운동을 두 세트만 하고 그만둔 날에도, 기록이 서버에
 * 못 올라가 경고가 뜬 날에도 물었다. 스토어 별점 창은 한 기기에서 한 번만 부르니, 그 한 번을 기분 좋은 날에 쓴다.
 *
 * 묻지 않는 날(하나라도 맞으면 다음 기회로 미룬다. 미룬 것은 '물어본 것'으로 적지 않는다)
 *  · 운동이 세 번이 안 됨: 써 본 게 적어 평가할 거리가 없다(예전과 같다)
 *  · 가입한 지 하루가 안 됨: 첫날에 세 번을 몰아 적은 사람
 *  · 방금 기록이 서버에 못 올라감: 완료 화면에 경고가 떠 있던 날(그 자리에서 다시 올려 성공했어도 그날은 미룬다)
 *  · 구독 화면이나 오류 화면을 본 지 10분이 안 됨
 *  · 너무 짧은 운동(6세트 미만), 계획의 8할을 못 채우고 그만둔 날
 *
 * 묻는 날(위에 안 걸리고 아래 중 하나)
 *  · full: 계획한 세트를 하나도 안 남기고 끝낸 날
 *  · pr: 전에도 하던 종목에서 기록을 새로 세운 날(처음 해 본 종목은 뭘 해도 최고 기록이라 세지 않는다)
 *  · week: 이 운동으로 이번 주 계획한 날 수를 채운 날
 *  · steady: 열 번째 운동부터는 8할만 채워도. 완벽한 날만 기다리다 영영 못 묻는 일을 막는다
 *
 * 스토어 창이 실제로 뜨는지는 폰이 정한다. 여기는 '부를까'까지만 정한다.
 */
export const RATE_MIN_WORKOUTS = 3;
export const RATE_MIN_JOINED_DAYS = 1;
export const RATE_MIN_SETS = 6;
export const RATE_MIN_DONE_RATIO = 0.8;
export const RATE_STEADY_WORKOUTS = 10;
export const RATE_QUIET_MS = 10 * 60_000;

export interface RateMoment {
  /** 방금 것까지 끝낸 운동 수(세트를 적은 운동만. 유산소만 적은 날은 세지 않는다) */
  workouts: number;
  /** 방금 운동이 서버에 올라갔나 */
  saved: boolean;
  /** 방금 운동에서 끝낸 세트 */
  setsDone: number;
  /** 계획에 남기고 끝낸 세트. 모르면 null(끝까지 했다고도, 그만뒀다고도 치지 않는다) */
  setsLeft: number | null;
  /** 오늘 새로 세운 기록 수(prsBeaten: 전에도 하던 종목만) */
  prs: number;
  /** 이 운동으로 이번 주 계획한 날 수를 채웠나 */
  weekHit: boolean;
  /** 쓰기 시작한 지 며칠(daysSinceFirst). 모르면 NaN(막지 않는다) */
  joinedDays: number;
  /** 구독 화면 · 오류 화면을 마지막으로 본 지 몇 ms. 본 적 없으면 null */
  sinceTroubleMs: number | null;
}

export type RateWhy = 'full' | 'pr' | 'week' | 'steady';

export function rateMoment(m: RateMoment): RateWhy | null {
  if (m.workouts < RATE_MIN_WORKOUTS || !m.saved) return null;
  if (m.joinedDays < RATE_MIN_JOINED_DAYS) return null;
  if (m.sinceTroubleMs !== null && m.sinceTroubleMs >= 0 && m.sinceTroubleMs < RATE_QUIET_MS) return null;
  if (m.setsDone < RATE_MIN_SETS) return null;
  const left = m.setsLeft;
  if (left !== null && left > 0 && m.setsDone / (m.setsDone + left) < RATE_MIN_DONE_RATIO) return null;
  if (left === 0) return 'full';
  if (m.prs > 0) return 'pr';
  if (m.weekHit) return 'week';
  return m.workouts >= RATE_STEADY_WORKOUTS ? 'steady' : null;
}

/**
 * 오늘 운동으로 이번 주 계획한 날 수를 막 채웠나.
 * doneDates = 세트를 하나라도 적은 날(YYYY-MM-DD), week = 이번 주 월~일, planDays = 플랜의 날 수.
 */
export function weekHitToday(doneDates: readonly string[], week: readonly string[], planDays: number, today: string): boolean {
  if (!(planDays > 0)) return false;
  const inWeek = new Set(week);
  const days = new Set(doneDates.filter((d) => inWeek.has(d)));
  return days.size === planDays && days.has(today);
}

/**
 * 별점용 '기록을 새로 세웠다' : 전에도 한 적 있는 종목에서 넘긴 것만 센다.
 * 완료 화면의 기록 갱신(stats.prIdsIn)은 처음 해 본 종목도 친다. 그대로 쓰면 가입 첫 주에는 거의 매일이 '기록을 세운 날'이 된다.
 */
export function prsBeaten(prIds: readonly string[], doneBefore: ReadonlySet<string>): number {
  return prIds.filter((id) => doneBefore.has(id)).length;
}

/**
 * 쓰기 시작한 지 며칠 : 가입한 때와 첫 기록 중 가장 이른 것부터. 읽을 수 있는 것이 하나도 없으면 NaN.
 * 가입한 때 하나만 보면, 서버 문서에 그 칸이 빠진 계정은 읽을 때마다 '오늘 가입'으로 보여 영영 못 묻는다.
 */
export function daysSinceFirst(now: number, stamps: readonly (string | null | undefined)[]): number {
  const ts = stamps.map((x) => Date.parse(x ?? '')).filter((x) => Number.isFinite(x));
  return ts.length ? (now - Math.min(...ts)) / 86_400_000 : NaN;
}
