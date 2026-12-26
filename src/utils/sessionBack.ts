/**
 * 운동 중(SessionPlayer) 안드로이드 뒤로 가기가 할 일(12/22 실기기 S2 — 뒤로 가기가 탭 이동 · 화면 빠짐이 되어
 * 세션이 숨은 채 타이머가 흐르다 다른 화면에서 다시 떴다).
 *  · 고르기 시트가 열려 있으면 시트만 닫는다(12/21 그대로)
 *  · 숫자판이 떠 있으면 숫자판만 닫는다(12/23)
 *  · 저장 중이면 아무것도 하지 않는다(그래도 뒤로 가기는 먹는다 — 화면이 빠지지 않게)
 *  · 그 밖에는 왼쪽 위 ⌄ 와 같다 — 운동을 접어 두고 탭을 보인다(12/26). 탭 바 위에 '운동 중' 한 줄이 떠 있어 세션이 숨지 않는다.
 *    끝내기(저장 · 저장 안 함)는 오른쪽 위 [끝내기] 한 곳에서만.
 * 어느 경우든 true(뒤로 가기를 운동 화면이 받는다). 접어 둔 동안은 운동 화면이 뒤로 가기를 받지 않는다(탭이 받는다).
 */
export type SessionBackAction = 'closePicker' | 'closePad' | 'ignore' | 'dock';

export function sessionBackAction(s: { picker: boolean; pad?: boolean; saving: boolean }): SessionBackAction {
  if (s.picker) return 'closePicker';
  // 숫자판(무게 · 횟수)이 떠 있으면 숫자판만 닫는다(12/23)
  if (s.pad) return 'closePad';
  if (s.saving) return 'ignore';
  return 'dock';
}
