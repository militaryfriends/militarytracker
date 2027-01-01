/**
 * 해지한 뒤에 묻는 이유(2027-01-01 대표). 고르고 [보내기]를 눌러야만 의견(feedback, where 'leave')으로 간다 : 개인정보 처리방침의 '의견 · 오류 보내기' 그대로.
 * 해지하기 전에는 묻지 않는다(components/LeaveSheet.tsx 의 까닭은 길을 잇는 데만 쓰고 남기지 않는다). 아픈 곳처럼 건강에 관한 답은 넣지 않는다.
 */
export const LEAVE_WHERE = 'leave';
export const LEAVE_WHYS = {
  // 무료 기간에는 결제될까 봐 첫날 미리 해지해 두고 계속 쓰는 사람이 있다 : 마음에 안 든 사람과 나눠 본다
  auto: '결제될까 봐 미리 했어요',
  price: '비싸요',
  time: '운동할 시간이 없어요',
  workout: '운동이 안 맞아요',
  food: '식단이 안 맞아요',
  missing: '원하는 기능이 없어요',
  hard: '쓰기 불편해요',
  other: '다른 앱을 써요',
} as const;
export type LeaveWhy = keyof typeof LEAVE_WHYS;
export const LEAVE_WHY_KEYS = Object.keys(LEAVE_WHYS) as LeaveWhy[];
export const LEAVE_TEXT_MAX = 1000;

/** 의견 한 건의 글 : 고른 말을 첫 줄에, 적은 글은 그 아래에. 둘 다 없으면 빈 글 */
export function leaveText(picked: readonly LeaveWhy[], note: string, say: (ko: string) => string): string {
  const head = LEAVE_WHY_KEYS.filter((k) => picked.includes(k)).map((k) => say(LEAVE_WHYS[k])).join(' · ');
  return [head, note.trim().slice(0, LEAVE_TEXT_MAX)].filter(Boolean).join('\n');
}
