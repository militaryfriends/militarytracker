/**
 * 식단 탭 → 코치(12/28) — 오늘 남은 양을 그대로 넣은 질문. 눌러도 입력칸에 적히기만 하고, 보내는 것은 회원이다.
 * 아직 아무것도 안 적었거나 다 채웠으면 null(예전처럼 코치만 연다).
 * 목표를 100kcal 넘게 지났으면 '거의 채웠는데'가 아니라 넘긴 만큼을 적는다(12/28 — 810kcal 넘긴 날에도 '거의 채웠는데'로 나왔다).
 */
import { t } from '../i18n';

/** 오늘 남은 단백질(g) — 식단 탭의 질문과 운동을 끝낸 화면이 같은 값을 말한다 */
export const proteinLeft = (goal: { protein: number }, eatenP: number): number => Math.round(goal.protein - eatenP);

export function leftAsk(goal: { kcal: number; protein: number }, eaten: number, eatenP: number): string | null {
  if (!(eaten > 0)) return null;
  const k = Math.round((goal.kcal - eaten) / 10) * 10;
  const p = proteinLeft(goal, eatenP);
  if (k >= 100) return p >= 5 ? t('오늘 {k}kcal, 단백질 {p}g 남았어요. 뭘 먹으면 좋을까요?', { k: k.toLocaleString('ko-KR'), p }) : t('오늘 {k}kcal 남았어요. 뭘 먹으면 좋을까요?', { k: k.toLocaleString('ko-KR') });
  if (p < 10) return null;
  return k <= -100
    ? t('칼로리는 {k}kcal 넘겼는데 단백질이 {p}g 모자라요. 어떻게 할까요?', { k: (-k).toLocaleString('ko-KR'), p })
    : t('칼로리는 거의 채웠는데 단백질이 {p}g 모자라요. 어떻게 할까요?', { p });
}
