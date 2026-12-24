/**
 * 쉬는 동안 화면 켜 두기(12/24) — 저장값 읽기와 '언제까지 켜 둘지' 계산. 순수 함수만(npm test 로 돈다).
 *
 * 실제 운동에서는 쉬는 사이에 화면이 꺼지고 잠겨, 남은 휴식 시간을 보려면 폰을 다시 풀어야 한다.
 * 그래서 세트를 기록해 휴식이 시작되면 화면을 켜 두고, 휴식이 끝난 뒤에도 REST_AWAKE_GRACE_MS(1분) 동안 둔다 —
 * 끝난 것을 보고 다음 세트 자리를 잡을 때까지. 그 뒤로는 폰의 화면 꺼짐 시간대로 꺼진다.
 * 유예를 길게 잡지 않는 이유(12/24 독립 검수): 화면이 켜진 채 주머니에 들어가면 큰 버튼이 눌려 세트가 기록될 수 있고, 배터리도 든다.
 * 운동을 시작하고 첫 세트를 기록하기 전에는 켜 두지 않는다.
 */
export const REST_AWAKE_KEY = 'mt-rest-awake';
export const REST_AWAKE_DEFAULT_ON = true;
/** 휴식이 끝난(또는 건너뛴) 뒤에도 켜 두는 시간 */
export const REST_AWAKE_GRACE_MS = 60_000;

export function restAwakeFromSaved(v: unknown): boolean {
  return v === 'off' ? false : v === 'on' ? true : REST_AWAKE_DEFAULT_ON;
}

/**
 * 화면을 켜 둘 마지막 시각(epoch ms).
 *  · 휴식 중(restEndsAt 이 앞으로)      → 휴식 끝 + 유예
 *  · 휴식을 건너뜀(prevEnd 가 아직 앞으로) → 지금 + 유예
 *  · 휴식이 제 시간에 끝남 / 휴식 없음    → 앞서 정한 시각(until) 그대로
 */
export function awakeUntil(
  until: number, restEndsAt: number | null | undefined, prevEnd: number | null | undefined, now: number,
  grace = REST_AWAKE_GRACE_MS,
): number {
  if (restEndsAt && restEndsAt > now) return restEndsAt + grace;
  if (!restEndsAt && prevEnd && prevEnd > now) return now + grace;
  return until;
}
