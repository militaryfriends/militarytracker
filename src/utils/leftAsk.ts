/**
 * 식단 탭 → 코치(12/28) — 오늘 남은 양을 그대로 넣은 질문. 눌러도 입력칸에 적히기만 하고, 보내는 것은 회원이다.
 * 아직 아무것도 안 적었거나 다 채웠으면 null(예전처럼 코치만 연다).
 */
import { t } from '../i18n';

export function leftAsk(goal: { kcal: number; protein: number }, eaten: number, eatenP: number): string | null {
  if (!(eaten > 0)) return null;
  const k = Math.round((goal.kcal - eaten) / 10) * 10;
  const p = Math.round(goal.protein - eatenP);
  if (k >= 100) return p >= 5 ? t('오늘 {k}kcal, 단백질 {p}g 남았어요. 뭘 먹으면 좋을까요?', { k: k.toLocaleString('ko-KR'), p }) : t('오늘 {k}kcal 남았어요. 뭘 먹으면 좋을까요?', { k: k.toLocaleString('ko-KR') });
  return p >= 10 ? t('칼로리는 거의 채웠는데 단백질이 {p}g 모자라요. 어떻게 할까요?', { p }) : null;
}
