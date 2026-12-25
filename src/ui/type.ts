/**
 * 글자 단계 — 같은 역할의 글자는 한 값으로(12/26). 색은 화면에서 붙인다(색은 모드마다 달라 themed 안에서 읽어야 한다).
 *
 *  label  묶음 이름표(섹션 머리 · 카드 머리). 전에는 10px · 굵기 800 · 자간 2 였다. 영문 대문자 이름표의 관습인데
 *         한글에 쓰면 글자가 벌어지고 작아서 읽기 어렵다 — 13px · 굵기 600 · 자간 0.
 *  meta   머리글 오른쪽의 작은 정보("3종목", 날짜). 전에는 10px · 자간 1.
 */
export const TYPE = {
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0 },
  meta: { fontSize: 11, fontWeight: '500', letterSpacing: 0 },
} as const;

/**
 * 값에서 숫자만 떼어 낸다 — 숫자는 숫자 글꼴로 크게, 앞말 · 단위는 작게 쓰려고.
 * "주 3일" → ['주 ', '3', '일'] · "35.4t" → ['', '35.4', 't'] · "6-10회" → ['', '6-10', '회'] · 숫자가 없으면 ['', 값, '']
 */
export function splitNum(value: string): [string, string, string] {
  const m = /^(\D*)([0-9][0-9.,\-–~×]*)(.*)$/.exec(value);
  return m ? [m[1], m[2], m[3]] : ['', value, ''];
}
