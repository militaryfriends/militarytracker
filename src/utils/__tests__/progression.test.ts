/**
 * 증량 제안(12/21) — 조건 경계 · 올리는 폭 · 오늘 보일지 · [적용]이 완료한 세트를 건드리지 않는 것
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSuggestOff, offerToday, repTarget, suggestNext, withOpenWeight, withSuggestOff, WEIGHT_STEP, stepFor, MAX_JUMP, longGap } from '../progression';
import { EX } from '../../data/exercises';
import type { SetDetail, SetRecord } from '../../types';

const sets = (w: number, ...reps: number[]): SetDetail[] => reps.map((r) => ({ w, r }));
const row = (w: string, r: string, done = false): SetRecord => ({ w, r, done });

test('목표 횟수 — 범위는 위쪽 값, 값 하나는 그 값, 시간 종목은 표시', () => {
  assert.deepEqual(repTarget('6-10'), { top: 10, timed: false });
  assert.deepEqual(repTarget('21'), { top: 21, timed: false });
  assert.deepEqual(repTarget(12), { top: 12, timed: false });
  assert.deepEqual(repTarget('30-60초'), { top: 60, timed: true });
  for (const bad of ['', '실패까지', null, undefined, 0, -3, Number.NaN]) assert.equal(repTarget(bad as never), null);
  // 종목 표의 모든 반복 글자를 읽을 수 있다
  for (const e of EX) assert.ok(repTarget(e.r), `${e.id} r=${e.r}`);
});

test('제안 — 같은 무게로 모든 세트가 목표(범위의 위쪽 값) 이상이면 한 걸음 올린다', () => {
  assert.deepEqual(suggestNext(sets(60, 10, 10, 10), '6-10'), { from: 60, to: 62.5, reps: 10 });
  // 목표를 넘긴 세트가 섞여 있어도 된다(모두 목표 이상)
  assert.deepEqual(suggestNext(sets(60, 12, 10, 11), '6-10'), { from: 60, to: 62.5, reps: 10 });
  // 범위가 없으면 그 값
  assert.deepEqual(suggestNext(sets(40, 21, 21), '21'), { from: 40, to: 42.5, reps: 21 });
  // 소수 무게도 한 걸음(부동소수 꼬리 없이)
  assert.deepEqual(suggestNext(sets(62.5, 8, 8), '5-8'), { from: 62.5, to: 65, reps: 8 });
  assert.equal(suggestNext(sets(27.5, 15, 15), '12-15')?.to, 30);
  // 걸음은 키패드 위 ± 줄과 같은 값
  assert.equal(WEIGHT_STEP, 2.5);
});

test('제안 안 함 — 세트 1개 · 무게 섞임 · 한 세트 미달 · 범위 아래쪽만 채움', () => {
  // 완료한 세트가 1개
  assert.equal(suggestNext(sets(60, 10), '6-10'), null);
  assert.equal(suggestNext([], '6-10'), null);
  assert.equal(suggestNext(null, '6-10'), null);
  assert.equal(suggestNext(undefined, '6-10'), null);
  // 앞의 가벼운 세트는 몸풀기로 보고 빼고 본다(12/31)
  assert.equal(suggestNext([{ w: 40, r: 10 }, { w: 60, r: 10 }, { w: 60, r: 10 }], '6-10')?.to, 62.5);
  // 무게가 섞임
  assert.equal(suggestNext([{ w: 60, r: 10 }, { w: 62.5, r: 10 }], '6-10'), null);
  // 한 세트만 못 채움
  assert.equal(suggestNext(sets(60, 10, 10, 9), '6-10'), null);
  // 범위의 아래쪽(6)은 채웠지만 위쪽(10)은 아니다
  assert.equal(suggestNext(sets(60, 8, 8, 8), '6-10'), null);
  // 경계 — 딱 목표면 된다
  assert.ok(suggestNext(sets(60, 10, 10), '6-10'));
});

test('제안 안 함 — 맨몸(무게 0) · 시간 종목 · 목표를 못 읽음 · 깨진 기록 · 입력 상한', () => {
  // 맨몸 — 횟수를 다 채워도 무게를 제안하지 않는다
  assert.equal(suggestNext(sets(0, 20, 20, 20), '12-20'), null);
  // 맨몸 종목에 무게를 실었으면(중량 풀업) 무게 종목처럼 본다
  assert.deepEqual(suggestNext(sets(40, 10, 10), '5-10'), { from: 40, to: 42.5, reps: 10 });
  // 시간 종목(초)
  assert.equal(suggestNext(sets(10, 60, 60), '30-60초'), null);
  assert.equal(suggestNext(sets(60, 10, 10), ''), null);
  assert.equal(suggestNext(sets(60, 10, 10), null), null);
  assert.equal(suggestNext([{ w: 60, r: 10 }, { w: Number.NaN, r: 10 }], '6-10'), null);
  assert.equal(suggestNext([{ w: 60, r: 10 }, null] as never, '6-10'), null);
  assert.equal(suggestNext('x' as never, '6-10'), null);
  // 세트 칸 입력 상한(1000) 위로는 제안하지 않는다
  assert.equal(suggestNext(sets(1000, 10, 10), '6-10'), null);
  assert.equal(suggestNext(sets(997.5, 10, 10), '6-10')?.to, 1000);
});

test('다른 단위(lb) — 그 단위의 걸음을 넘기면 그만큼 올린다(앱은 지금 kg 하나)', () => {
  assert.deepEqual(suggestNext(sets(135, 8, 8, 8), '5-8', { step: 5 }), { from: 135, to: 140, reps: 8 });
  // 덤벨처럼 걸음이 다른 기구
  assert.equal(suggestNext(sets(24, 12, 12), '8-12', { step: 2 })?.to, 26);
  // 이상한 걸음은 제안하지 않는다
  for (const step of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(suggestNext(sets(60, 10, 10), '6-10', { step }), null);
});

test('오늘 보일지 — 안 한 세트가 있고, 오늘 무게가 지난번보다 높게 들어가 있지 않을 때만', () => {
  const s = { from: 60, to: 62.5, reps: 10 };
  // 아무것도 안 넣음
  assert.equal(offerToday(s, [row('', ''), row('', ''), row('', '')]), true);
  // 지난번과 같은 무게로 한 세트를 끝냄 — 남은 세트에 제안
  assert.equal(offerToday(s, [row('60', '10', true), row('', ''), row('', '')]), true);
  assert.equal(offerToday(s, [row('60', ''), row('60', '')]), true);
  // 남은 세트가 없다
  assert.equal(offerToday(s, [row('60', '10', true), row('60', '10', true)]), false);
  assert.equal(offerToday(s, []), false);
  // 이미 지난번보다 높게 넣었다(끝낸 세트든, 적어만 둔 세트든)
  assert.equal(offerToday(s, [row('62.5', '10', true), row('', '')]), false);
  assert.equal(offerToday(s, [row('', ''), row('65', '')]), false);
  assert.equal(offerToday(s, [row('62,5', ''), row('', '')]), false);
  // 오늘 지난번보다 가볍게 끝낸 세트가 있다(가볍게 가는 날)
  assert.equal(offerToday(s, [row('50', '10', true), row('', '')]), false);
  // 가벼운 무게를 적어만 둔 것 · 무게 없이 끝낸 세트는 막지 않는다
  assert.equal(offerToday(s, [row('5', ''), row('', '')]), true);
  assert.equal(offerToday(s, [row('', '10', true), row('', '')]), true);
});

test('[적용] — 아직 안 한 세트의 무게만 바꾼다. 완료한 세트 · 횟수는 그대로', () => {
  const before: SetRecord[] = [row('60', '10', true), row('60', '9', true), row('60', '8'), row('', ''), row('', '10')];
  const snap = JSON.parse(JSON.stringify(before)) as SetRecord[];
  const after = withOpenWeight(before, 62.5);
  // 완료한 세트는 값도, 객체도 그대로
  assert.equal(after[0], before[0]);
  assert.equal(after[1], before[1]);
  assert.deepEqual(after.slice(0, 2), [row('60', '10', true), row('60', '9', true)]);
  // 안 한 세트는 무게만 — 횟수 · 체크는 그대로
  assert.deepEqual(after.slice(2), [row('62.5', '8'), row('62.5', ''), row('62.5', '10')]);
  // 원본은 건드리지 않는다, 세트 수도 그대로
  assert.deepEqual(before, snap);
  assert.equal(after.length, before.length);
  // 정수 무게는 소수점 없이
  assert.equal(withOpenWeight([row('', '')], 65)[0].w, '65');
  // 모두 완료했으면 바뀌는 것이 없다
  const allDone = [row('60', '10', true), row('60', '10', true)];
  assert.deepEqual(withOpenWeight(allDone, 62.5), allDone);
  // 이상한 무게는 아무것도 바꾸지 않는다
  for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 1000.5]) assert.deepEqual(withOpenWeight(before, bad), snap);
});

test('제안 닫기 — 이번 운동에서 그 종목만, 저장본이 옛 형식이어도', () => {
  assert.deepEqual(withSuggestOff(undefined, 'bench'), ['bench']);
  assert.deepEqual(withSuggestOff(['bench'], 'bench'), ['bench']);
  assert.deepEqual(withSuggestOff(['bench'], 'squat'), ['bench', 'squat']);
  assert.deepEqual(withSuggestOff('broken', 'bench'), ['bench']);
  assert.deepEqual(withSuggestOff(['bench', 3, null], 'squat'), ['bench', 'squat']);
  assert.equal(isSuggestOff(['bench'], 'bench'), true);
  assert.equal(isSuggestOff(['bench'], 'squat'), false);
  assert.equal(isSuggestOff(undefined, 'bench'), false);
  assert.equal(isSuggestOff('bench', 'bench'), false);
  // 원래 목록은 건드리지 않는다
  const list = ['bench'];
  withSuggestOff(list, 'squat');
  assert.deepEqual(list, ['bench']);
});

test('12/21 독립 검수 — 가벼운 무게 · 머신 걸음 · 덜 한 날 · 손으로 친 칸', () => {
  // 올림 폭이 지난 무게의 12.5% 를 넘으면 제안하지 않는다(5kg 사이드 레터럴에 +2.5kg 는 +50%)
  assert.equal(suggestNext(sets(5, 15, 15, 15), '12-15'), null);
  assert.equal(suggestNext(sets(17.5, 12, 12), '8-12'), null);
  assert.equal(suggestNext(sets(20, 12, 12), '8-12')?.to, 22.5);
  assert.equal(MAX_JUMP, 0.125);
  // 머신 · 케이블로만 하는 종목은 5kg 걸음 — 40kg 부터 제안한다
  assert.equal(stepFor(['cb', 'mc']), 5);
  assert.equal(stepFor(['mc']), 5);
  assert.equal(stepFor(['bb']), 2.5);
  assert.equal(stepFor(['db', 'mc']), 2.5);
  assert.equal(stepFor(undefined), 2.5);
  assert.equal(stepFor([]), 2.5);
  assert.equal(suggestNext(sets(60, 10, 10, 10), '6-10', { step: stepFor(['cb', 'mc']) })?.to, 65);
  assert.equal(suggestNext(sets(35, 10, 10, 10), '6-10', { step: stepFor(['mc']) }), null);
  // 지난번에 계획한 세트 수만큼 하지 않았으면 '모두 채웠다'고 하지 않는다
  assert.equal(suggestNext(sets(60, 10, 10), '6-10', { minSets: 4 }), null);
  assert.ok(suggestNext(sets(60, 10, 10, 10, 10), '6-10', { minSets: 4 }));
  assert.ok(suggestNext(sets(60, 10, 10), '6-10', { minSets: 1 }));
  // 시간에 맞춰 3세트를 2세트로 줄여 하는 사람은 2세트를 다 채웠으면 된다(화면이 오늘 세트 수를 넘긴다)
  assert.equal(suggestNext(sets(60, 10, 10), '6-10', { minSets: 3 }), null);
  assert.equal(suggestNext(sets(60, 10, 10), '6-10', { minSets: 2 })?.to, 62.5);
  // [적용] — 손으로 다른 무게를 쳐 둔 칸은 그대로, 비어 있거나 지난번 무게와 같은 칸만 바꾼다
  const today = [
    { w: '60', r: '10', done: true }, { w: '', r: '', done: false }, { w: '60', r: '', done: false }, { w: '55', r: '', done: false },
  ];
  assert.deepEqual(withOpenWeight(today, 62.5, 60).map((x) => x.w), ['60', '62.5', '62.5', '55']);
  assert.deepEqual(withOpenWeight(today, 62.5).map((x) => x.w), ['60', '62.5', '62.5', '62.5']);
});

test('오래 쉬었다 온 종목 · 막 나은 곳에 힘이 실리는 종목에는 올리자고 하지 않는다', () => {
  assert.equal(longGap('2026-12-04', '2026-12-25'), false); // 21일
  assert.equal(longGap('2026-12-03', '2026-12-25'), true);
  assert.equal(longGap('2026-12-25', '2026-12-25'), false);
  assert.equal(longGap('2027-01-02', '2026-12-25'), false, '폰 시계를 되돌린 사람');
  assert.equal(longGap('', '2026-12-25'), false);
  // 화면이 세 가지를 다 본다
  assert.match(readFileSync('src/components/SessionPlayer.tsx', 'utf8'),
    /const calm = !!session\.fit\?\.light \|\| hurts\(cur\.id, healedOf\(care, careDay\(\)\)\) \|\| \(!!last && longGap\(last\.date, careDay\(\)\)\);\s+const showSug = !!sug && !calm/);
});
