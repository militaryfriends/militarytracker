// 코치 말투(12/16) — 서버가 붙이는 존댓말 문장이 반말로 바르게 바뀌는지(키 없이). functions 를 먼저 빌드: cd functions && npx tsc -p .
const { casualKo, toneBlock, toneOf } = require('../../functions/lib/coach/tone.js');
const { CHEERS } = require('../../functions/lib/coach/answer.js');
const { warnLine } = require('../../functions/lib/coach/know.js');
const cases = [
  ['참고로 마지막 운동이 3일 전입니다. 오늘 10분만 해도 흐름이 이어집니다.', '참고로 마지막 운동이 3일 전이야. 오늘 10분만 해도 흐름이 이어져.'],
  ['지난주까지 3주 연속으로 주 4회를 채우셨습니다.', '지난주까지 3주 연속으로 주 4회를 채웠어.'],
  ['참고로 최근 14일은 체중이 제자리입니다. 지금 체크인하면 엔진이 계획을 다시 계산합니다.', '참고로 최근 14일은 체중이 제자리야. 지금 체크인하면 엔진이 계획을 다시 계산해.'],
  ['참고로 지금 체중은 엔진 예상보다 1.2kg 무겁습니다. 체크인하면 계획이 다시 계산됩니다.', '참고로 지금 체중은 엔진 예상보다 1.2kg 무거워. 체크인하면 계획이 다시 계산돼.'],
  [CHEERS.hard, '어려워서 가치가 있는 거야.'],
  [CHEERS.body, '몸 만들어야지.'],
  [CHEERS.near, '목표까지 얼마 안 남았어.'],
  [CHEERS.eat, '먹는 것도 훈련이야.'],
  [warnLine('탄산음료'), '불편해도 탄산음료는 무조건 피해.'],
];
let bad = 0;
for (const [a, want] of cases) {
  const got = casualKo(a);
  const ok = got === want;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${got}${ok ? '' : `   (기대: ${want})`}`);
}
const def = toneBlock(toneOf({}), 'ko');
console.log(`${/존댓말로 답한다/.test(def ?? '') ? '✓' : '✗'} 기본 말투(존댓말)도 말해 준다`);
if (!/존댓말로 답한다/.test(def ?? '')) bad++;
console.log(bad ? `\n${bad}개 틀림` : `\n${cases.length + 1}개 통과`);
process.exit(bad ? 1 : 0);
