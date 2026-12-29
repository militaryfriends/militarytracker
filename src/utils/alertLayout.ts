/**
 * 앱 안 대화상자(src/components/AlertHost.tsx)의 버튼 배치 — 순수 함수만(npm test 로 돈다).
 */
export interface AlertBtn {
  /** 어느 쪽도 권하지 않는 창(구독 취소를 되묻는 창) : 하나라도 있으면 아무것도 채우지 않고 같은 모양으로 */
  even?: boolean;
  main?: boolean; text?: string; style?: 'default' | 'cancel' | 'destructive' }

/** 글자 폭 어림 — 한글 · 한자 · 가나는 1, 그 밖(영문 · 숫자 · 공백)은 0.55 */
export function labelWidth(text: string): number {
  let n = 0;
  for (const ch of text) n += ch.charCodeAt(0) > 0x2e7f ? 1 : 0.55;
  return n;
}

/** 버튼을 세로로 쌓는가 — 셋 이상이거나, 둘이어도 글자가 길어 한 줄에 반씩 못 넣을 때('저장하지 않고 나가기') */
export function stackButtons(buttons: readonly AlertBtn[]): boolean {
  return buttons.length > 2 || buttons.some((b) => labelWidth(b.text ?? '') > 8);
}

/**
 * 채워 그리는 주 버튼의 자리 — 끝에 있는 '취소 아닌' 버튼. 다만 되돌릴 수 없는 일(destructive)은 채우지 않는다:
 * 채운 버튼은 '권하는 답'으로 읽혀서, 땀 난 손으로 '저장하지 않고 나가기'를 누르게 만든다. 그런 창은 빨간 글자만.
 */
export function mainIndex(buttons: readonly AlertBtn[]): number {
  if (buttons.some((b) => b.even)) return -1;
  // 누르라고 권하는 버튼을 부르는 쪽이 정한 창
  const own = buttons.findIndex((b) => b.main);
  if (own >= 0) return own;
  const i = buttons.length - 1;
  const b = buttons[i];
  return b && b.style !== 'cancel' && b.style !== 'destructive' ? i : -1;
}
