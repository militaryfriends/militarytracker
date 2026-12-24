// 12/24 대표 폰 캡처: "감튀는?" 에 코치가 "무릎 아픈 것도 있으니 튀김 대신 단백질" 이라고 답했다(기억해 둔 무릎 통증을 상관없는 음식 답에 엮음).
// 지시문이 '상관없는 사실을 이유로 잇지 않는다'를 계속 담고 있는지 지킨다. 서버 지시문은 한국어 본문 하나를 모든 언어가 같이 쓴다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notesFor } from '../../../functions/src/coach/memory';
import { route } from '../../../functions/src/coach/intent';

const src = readFileSync('functions/src/coach/prompt.ts', 'utf8');

test('코치 지시문: 상관없는 사실을 이유처럼 잇지 않는다', () => {
  assert.match(src, /서로 상관없는 사실을 이유처럼 잇지 않는다/);
  assert.match(src, /무릎과 튀김은 상관이 없다/);
});

test('코치 지시문: 기억은 그 사실로 답이 달라질 때만 — 아픈 곳은 운동에만, 입맛은 음식에만', () => {
  assert.match(src, /그 사실 때문에 이번 답이 실제로 달라질 때뿐이다/);
  assert.match(src, /음식 질문의 이유로 아픈 곳을 대지 않고/);
});

const notes = [
  { t: '오른쪽 무릎이 아파서 스쿼트를 못 함', at: '2026-12-20' },
  { t: '우유를 마시면 배가 아프다', at: '2026-12-20' },
  { t: '야간 근무를 한다', at: '2026-12-21' },
];

test('음식 질문에는 아픈 곳 메모를 넘기지 않는다 — 먹는 메모 · 생활 메모는 남는다', () => {
  const out = notesFor('diet', '감튀는?', notes);
  assert.deepEqual(out.map((n) => n.t), ['우유를 마시면 배가 아프다', '야간 근무를 한다']);
});

test('질문이 아픈 곳을 말하면 음식 질문이어도 그대로 넘긴다 · 운동 질문은 언제나 그대로', () => {
  assert.equal(notesFor('diet', '무릎이 아픈데 뭐 먹으면 좋아?', notes).length, 3);
  assert.equal(notesFor('workout', '오늘 하체 뭐 해?', notes).length, 3);
  assert.equal(notesFor('general', '감튀는?', notes).length, 3);
});

test('"감튀는?" 이 어느 길로 가는지 적어 둔다(음식 길이 아니면 거르개 대신 지시문 규칙이 막는다)', () => {
  const r = route('감튀는?');
  assert.ok(['diet', 'general'].includes(r.intent), r.intent);
});
