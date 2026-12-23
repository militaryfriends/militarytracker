/**
 * 예전 '사진으로 기록' 화면 자리(12/15 ~ 12/23). 기록은 이제 식단 탭 안에서 한다(글 · 사진 한 칸, src/components/meal/MealLog) —
 * 옛 링크로 들어오면 식단 탭으로 보낸다.
 */
import { Redirect } from 'expo-router';

export default function MealRedirect() {
  return <Redirect href="/tabs/diet" />;
}
