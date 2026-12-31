import { localDate } from '../services/workoutService';
import { useCareDay } from './useCareDay';

/**
 * 오늘 날짜(YYYY-MM-DD, 자정 기준) — 켜 둔 채 자정이 지나거나 다음 날 앱에 돌아오면 이 화면을 다시 그린다(12/28).
 * 탭 화면은 다른 탭에 가 있어도 떠 있어서, 그릴 때 날짜를 읽기만 하면 어제 것이 남는다 — 월요일 아침의 내 몸이 지난주 세트를
 * '이번 주'로, 목표 몸 카드가 어제 주차 · '체크인 1일 뒤'를 보이고 있었다.
 * 날짜로 계산하는 useMemo 에는 이 값을 꼭 같이 넣는다.
 */
export function useToday(): string {
  useCareDay();
  return localDate();
}
