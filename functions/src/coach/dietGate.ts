/**
 * 식단 합계를 코치(외부 AI)에게 보내도 되는 때인가(12/29) — 개인정보처리방침 1.6 이 시행되는 2027년 1월 1일 0시(한국 시각)부터.
 * 그날 아무도 스위치를 누르지 않아도 켜진다. 스위치(Firestore serverConfig/coachDiet.enabled)는 끌 때 쓴다: false 면 언제든 꺼진다.
 * true 여도 시행 전에는 켜지지 않는다. 엉뚱한 값('true' 글자 · 1 · null)이면 뜻을 알 수 없으니 켜지 않는다. 순수 함수.
 */
export const DIET_FROM = Date.parse('2027-01-01T00:00:00+09:00');
export const dietGate = (enabled: unknown, now: number): boolean => now >= DIET_FROM && (enabled === undefined || enabled === true);
