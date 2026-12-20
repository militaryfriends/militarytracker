/**
 * 식사 기록을 서버에서 다시 읽을 때인가(12/21) — 식단 탭.
 *
 * 예전: 식단 탭에 들어올 때마다 서버에서 식사 기록을 최대 60건 다시 읽었다(탭을 오갈 때마다 60건).
 * 지금: 마지막으로 읽는 데 성공한 뒤 5분 안에는 다시 읽지 않는다.
 *
 * 건너뛰어도 되는 이유 — 이 기기에서 한 기록 · 지우기는 서버 답을 기다리지 않고 스토어에 바로 들어간다
 * (기록: app/eat.tsx · app/meal.tsx 의 addMeal, 지우기: mealSync.removeMealEverywhere 의 removeMeal).
 * 서버를 읽어야만 알 수 있는 것은 '다른 기기에서 한 기록 · 지우기'뿐이고, 그것은 아래 조건에서 다시 읽을 때 맞춰진다.
 *
 * 다시 읽는 때:
 *  · 읽은 적이 없다(처음 · 로그아웃 · 계정 전환 — 스토어가 기록과 함께 마지막 읽은 시각을 비운다)
 *  · 기기에 있는 기록이 지금 계정의 것이 아니다
 *  · 5분이 지났다(앱이 백그라운드에 오래 있다 돌아왔을 때도 이 조건으로 읽는다)
 *  · 날짜가 바뀌었다(자정을 넘겼다 — '오늘 먹은 것'이 새 날로 넘어간다)
 *  · 기기 시계가 뒤로 갔다
 *  · 사용자가 직접 새로고침했다(force)
 * 읽기에 실패하면 마지막 읽은 시각을 갱신하지 않는다(부르는 쪽 — app/tabs/diet.tsx). 다음에 탭을 열 때 다시 읽는다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** 다시 읽기까지의 간격 */
export const MEAL_REFETCH_MS = 5 * 60_000;

export interface RefetchOpts {
  /** 다시 읽기까지의 간격(ms) — 기본 5분 */
  ttlMs?: number;
  /** 기기에 있는 기록이 지금 계정의 것인가 — 아니면 언제나 읽는다. 기본 true */
  sameAccount?: boolean;
  /** 사용자가 직접 새로고침했다 — 언제나 읽는다 */
  force?: boolean;
}

/** 기기 현지 날짜 번호(YYYYMMDD) — workoutService.localDate 와 같은 기준(현지 달력) */
function dayNo(ms: number): number {
  const d = new Date(ms);
  return d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/**
 * 서버에서 다시 읽을 때인가.
 * lastAt = 마지막으로 읽는 데 성공한 시각(epoch ms) — 없거나 0 이면 읽은 적이 없는 것. now = 지금(epoch ms).
 */
export function shouldRefetch(lastAt: number | null | undefined, now: number, opts: RefetchOpts = {}): boolean {
  const { ttlMs = MEAL_REFETCH_MS, sameAccount = true, force = false } = opts;
  if (force || !sameAccount) return true;
  if (typeof lastAt !== 'number' || !Number.isFinite(lastAt) || lastAt <= 0) return true;
  if (!Number.isFinite(now)) return true;
  // 시계가 뒤로 갔다 — 저장된 시각을 믿을 수 없다
  if (now < lastAt) return true;
  if (now - lastAt >= ttlMs) return true;
  return dayNo(lastAt) !== dayNo(now);
}
