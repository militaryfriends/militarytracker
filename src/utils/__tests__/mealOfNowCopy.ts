/** services/mealService.ts mealOfNow 와 같은 식(그 파일은 Firebase 를 import 해 테스트에서 못 부른다) — 서버 clock.mealAt 과 경계를 견줄 때만 쓴다 */
export function mealOfNow(d = new Date()): string {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 10.5) return '아침';
  if (h >= 10.5 && h < 15) return '점심';
  if (h >= 17 && h < 21) return '저녁';
  return '간식';
}
