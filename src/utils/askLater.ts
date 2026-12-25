/**
 * '나중에'를 누른 뒤 언제 다시 물어도 되는가 — 업데이트 창(StoreUpdate) · 별점 부탁(rating)이 같이 쓴다(12/25).
 * 다른 운동 · 식단 앱의 낮은 별점 리뷰에서 "닫아도 계속 뜨는 창"이 반복됐다. 닫은 사람에게는 한동안 묻지 않는다.
 * 순수 함수(테스트 있음).
 */
const DAY_MS = 86_400_000;

/** 업데이트 창 — 같은 버전은 이만큼 쉬었다 다시 */
export const UPDATE_SNOOZE_DAYS = 7;
/** 별점 부탁 — 이만큼 뒤 한 번 더, 그 뒤로는 묻지 않는다 */
export const RATE_LATER_DAYS = 30;
const RATE_MAX_ASKS = 2;

export interface UpdateLater { v: string; at: number }

/** 이 버전을 미뤄 둔 동안인가 — 더 새 버전이 나오면 바로 다시 묻는다 */
export function updateSnoozed(later: UpdateLater | null, latest: string, now: number): boolean {
  if (!later || later.v !== latest) return false;
  const gone = now - later.at;
  // 폰 시계를 뒤로 돌려 미래에 누른 것이 되면 미룬 것으로 치지 않는다(영영 안 뜨는 일이 없게)
  return gone >= 0 && gone < UPDATE_SNOOZE_DAYS * DAY_MS;
}

/** n = '나중에'를 누른 횟수(12/25 전에 저장된 값에는 없다 — 한 번으로 본다) */
export interface RateSaved { at: string; answer: 'asked' | 'good' | 'meh' | 'later'; n?: number }

export const rateLaterCount = (v: RateSaved | null): number => (v?.answer === 'later' ? v.n ?? 1 : 0);

/** 별점을 물어도 되는가 — 처음이거나, '나중에' 한 번 뒤 30일이 지났을 때만 */
export function mayAskRating(v: RateSaved | null, now: number): boolean {
  if (!v) return true;
  if (v.answer !== 'later' || rateLaterCount(v) >= RATE_MAX_ASKS) return false;
  return now - Date.parse(v.at) >= RATE_LATER_DAYS * DAY_MS;
}
