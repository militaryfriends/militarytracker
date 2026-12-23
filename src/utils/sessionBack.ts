/**
 * 운동 중(SessionPlayer) 안드로이드 뒤로 가기가 할 일(12/22 실기기 S2 — 뒤로 가기가 탭 이동 · 화면 빠짐이 되어
 * 세션이 숨은 채 타이머가 흐르다 다른 화면에서 다시 떴다).
 *  · 고르기 시트가 열려 있으면 시트만 닫는다(12/21 그대로)
 *  · 숫자판이 떠 있으면 숫자판만 닫는다(12/23)
 *  · 저장 중이면 아무것도 하지 않는다(그래도 뒤로 가기는 먹는다 — 화면이 빠지지 않게)
 *  · 그 밖에는 ✕(나가기)와 같은 확인 창 — 기록이 없으면 '저장하지 않고 닫을까요?', 있으면 계속 · 저장하고 끝내기 · 저장하지 않고 나가기
 * 어느 경우든 true(뒤로 가기를 운동 화면이 받는다). 기기 저장 세션의 '이어하기'(앱을 껐다 켜면 복구)는 그대로다.
 */
export type SessionBackAction = 'closePicker' | 'closePad' | 'ignore' | 'askClose';

export function sessionBackAction(s: { picker: boolean; pad?: boolean; saving: boolean }): SessionBackAction {
  if (s.picker) return 'closePicker';
  // 숫자판(무게 · 횟수)이 떠 있으면 숫자판만 닫는다(12/23)
  if (s.pad) return 'closePad';
  if (s.saving) return 'ignore';
  return 'askClose';
}
