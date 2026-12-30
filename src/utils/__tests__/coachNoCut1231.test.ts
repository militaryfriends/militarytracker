/** 너무 빠르게 빠지는 회원 · 수유 중인 회원에게 '덜 먹으라' 고 하지 않는다(12/31, 진짜 AI 시험에서 나온 답 그대로) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runCoach } from '../../../functions/src/coach/answer';
import { EAT_FULL, caresFor, eatLess, pregnantNote } from '../../../functions/src/coach/care';
import { warnFor } from '../../../functions/src/coach/know';

test('줄이라는 말과 줄이지 말라는 말을 가른다', () => {
  for (const s of ['밥은 반 공기만 줄이고 단백질 100g 은 꼭 채우세요.', '오늘부터 밥 한 공기를 반 공기로 줄이고 나머지는 채소와 단백질로 채우기', '근무 끝나고 단백질 위주로 가볍게, 밥은 반 공기만',
    '야식은 피하는 쪽으로 가되, 정말 참기 힘들면 칼로리가 낮은 쪽으로만 고르세요.', '저녁 밥 반 공기 덜기']) assert.equal(eatLess(s).length, 1, s);
  for (const s of ['먹는 양은 더 줄이면 안 됩니다.', '먹는 양은 줄이지 말고 하루 목표 1,500kcal 를 채우세요.', '탄수화물을 끊을 필요는 없습니다.', '저녁에 밥 반 공기 더 드세요.', '끼니를 거르지 않고 채우세요.',
    '오늘은 가볍게 걷기 20분만 하세요.', '무게를 2.5kg 줄이고 다시 하세요.', '세트 사이 휴식을 줄이세요.', '평소 양 그대로, 줄이지 말고 단백질 한 접시 채우기']) assert.equal(eatLess(s).length, 0, s);
});

const focus = { key: 'fast_loss', priority: 90, text: '', action: '', say: '그리고 지금 체중이 주 −1kg 으로 너무 빠르게 빠지고 있습니다. 먹는 양은 더 줄이면 안 됩니다.', mode: 'mention' } as never;
const J = (text: string, next: string) => JSON.stringify({ next, text, meal: null, warning: null, cheer: null });
const run = (answers: string[], extra: object = {}) => {
  let n = 0;
  return runCoach({ call: async () => answers[Math.min(n++, answers.length - 1)], messages: [{ role: 'user', content: '뭐 먹을까요?' }], allowed: [1500], intent: 'diet', focus, win: null, ...extra });
};

test('다시 쓰게 하고, 그래도 줄이라고 하면 그 말을 빼고 다 채우라고 한다', async () => {
  const bad = J('두부와 생선을 넉넉히 드세요. 밥은 반 공기만 드세요.', '밥은 반 공기만');
  const good = J('두부와 생선에 밥 한 공기를 드세요.', '저녁에 밥 한 공기와 생선 먹기');
  assert.equal((await run([bad, good])).out!.next, '저녁에 밥 한 공기와 생선 먹기');
  const r = (await run([bad, bad])).out!;
  assert.equal(r.next, EAT_FULL); assert.doesNotMatch(r.reply, /반 공기/); assert.match(r.reply, /두부와 생선/);
  assert.match((await run([bad], { focus: null })).out!.reply, /반 공기/);
});

test('수유 중이라고 한 메모가 있으면 다음 질문에도 조심한다', () => {
  assert.ok(pregnantNote('1. 수유 중이라 약을 못 먹음')); assert.ok(pregnantNote('1. 왼쪽 무릎이 아픔\n2. 임신 16주차'));
  for (const m of ['', '1. 수유 끝남', '1. 아내가 임신 중', '1. 작년에 출산함', '1. 땅콩 알레르기']) assert.ok(!pregnantNote(m), m);
  assert.ok(caresFor({ intent: 'progress', question: '2주나 했는데 안 줄었어요. 포기할까요', data: '', memory: '1. 수유 중' }).some((c) => c.key === 'pregnancy'));
});

test('야식 경고는 너무 빠르게 빠지는 중이면 붙이지 않는다', () => {
  assert.equal(warnFor('diet', 'cut', '야식 먹어도 돼요?'), '야식'); assert.equal(warnFor('diet', 'cut', '야식 먹어도 돼요?', true), null);
});
