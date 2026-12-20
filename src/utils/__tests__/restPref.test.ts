import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeRest, nudgePlan, nudgedRest, prefsOf, restFor, validRest, withRest, withoutRest, withoutUser, REST_MAX, REST_MIN, rememberedRest } from '../restPref';

test('휴식 — 기억한 값이 없으면 권장값, 있으면 그 값', () => {
  assert.equal(restFor({}, 'bench', 120), 120);
  assert.equal(restFor({ bench: 150 }, 'bench', 120), 150);
  // 다른 종목의 값은 따라가지 않는다(종목마다 권장 휴식이 다르다)
  assert.equal(restFor({ bench: 150 }, 'pushup', 60), 60);
});

test('휴식 — 저장본이 깨졌거나 옛 형식이어도 권장값으로 시작한다', () => {
  for (const bad of [undefined, null, 'x', 5, [], { bench: '150' }, { bench: Number.NaN }, { bench: -30 }, { bench: 0 }, { bench: 99999 }, { bench: null }]) {
    assert.equal(restFor(bad, 'bench', 120), 120);
  }
  assert.equal(validRest(REST_MIN), true);
  assert.equal(validRest(REST_MAX), true);
  assert.equal(validRest(REST_MIN - 1), false);
  assert.equal(validRest(REST_MAX + 1), false);
  // 옛 저장본에는 칸이 없다 · 로그인 전
  assert.deepEqual(prefsOf(undefined, 'u1'), {});
  assert.deepEqual(prefsOf(null, 'u1'), {});
  assert.deepEqual(prefsOf('broken', 'u1'), {});
  assert.deepEqual(prefsOf({ u1: 'broken' }, 'u1'), {});
  assert.deepEqual(prefsOf({ u1: { bench: 150 } }, null), {});
});

test('휴식 — 계정별로 따로 기억한다(다른 사람 값이 섞이지 않는다)', () => {
  let all = withRest({}, 'u1', 'bench', 150, 120);
  all = withRest(all, 'u2', 'bench', 90, 120);
  assert.equal(restFor(prefsOf(all, 'u1'), 'bench', 120), 150);
  assert.equal(restFor(prefsOf(all, 'u2'), 'bench', 120), 90);
  // 처음 쓰는 계정은 권장값
  assert.equal(restFor(prefsOf(all, 'u3'), 'bench', 120), 120);
  // 한 계정이 바꿔도 다른 계정 값은 그대로
  all = withRest(all, 'u1', 'squat', 180, 150);
  assert.deepEqual(all, { u2: { bench: 90 }, u1: { bench: 150, squat: 180 } });
});

test('휴식 — 권장값과 같아지면 기억을 지운다, 되돌리기는 그 종목만 지운다', () => {
  let all = withRest({}, 'u1', 'bench', 135, 120);
  all = withRest(all, 'u1', 'curl', 75, 60);
  // −15초로 다시 권장값(120)이 되면 지운다
  all = withRest(all, 'u1', 'bench', 120, 120);
  assert.deepEqual(all, { u1: { curl: 75 } });
  // 되돌리기
  assert.deepEqual(withoutRest(all, 'u1', 'curl'), {});
  assert.deepEqual(withoutRest(all, 'u1', 'none'), { u1: { curl: 75 } });
  // 원래 객체는 건드리지 않는다
  const before = { u1: { bench: 150 } };
  const after = withRest(before, 'u1', 'bench', 165, 120);
  assert.deepEqual(before, { u1: { bench: 150 } });
  assert.deepEqual(after, { u1: { bench: 165 } });
  // 이상한 값은 쓰지 않고, 섞여 있던 깨진 값은 걸러 낸다
  assert.deepEqual(withRest({ u1: { bench: 150, bad: -1, worse: 'x' }, u2: 'broken' }, 'u1', 'curl', Number.NaN, 60), { u1: { bench: 150 } });
});

test('±15초 — 15초 ~ 10분 사이에서 기억한다', () => {
  assert.equal(nudgedRest(90, 15), 105);
  assert.equal(nudgedRest(90, -15), 75);
  assert.equal(nudgedRest(15, -15), 15);
  assert.equal(nudgedRest(600, 15), 600);
});

test('진행 중인 휴식에 ± — 남은 시간과 기억할 값을 같이 바꾸고, 남은 시간보다 많이 줄이면 건너뛰기(기억 그대로)', () => {
  // 90초 휴식 60초 남았을 때 +15 → 75초 남고 다음부터 105초
  assert.deepEqual(nudgePlan(60, 90, 15), { left: 75, planned: 105 });
  assert.deepEqual(nudgePlan(60, 90, -15), { left: 45, planned: 75 });
  // 두 번 누르면 두 번 바뀐다
  const once = nudgePlan(60, 90, 15)!;
  assert.deepEqual(nudgePlan(once.left, once.planned, 15), { left: 90, planned: 120 });
  // 15초 이하로 남았을 때 −15 = 건너뛰기 — 기억은 바꾸지 않는다
  assert.equal(nudgePlan(15, 90, -15), null);
  assert.equal(nudgePlan(3, 90, -15), null);
  assert.deepEqual(nudgePlan(16, 90, -15), { left: 1, planned: 75 });
  // 기억은 범위 안에서만 — 타이머는 그대로 늘어난다
  assert.deepEqual(nudgePlan(595, 600, 15), { left: 610, planned: 600 });
  assert.deepEqual(nudgePlan(40, 15, -15), { left: 25, planned: 15 });
});

test('저장본 합치기 — 계정 · 종목마다 나중 값이 이기고, 다른 계정 값은 남는다', () => {
  const saved = { u1: { bench: 150, curl: 75 }, u2: { bench: 90 } };
  const now = { u1: { bench: 165 }, u3: { squat: 180 } };
  assert.deepEqual(mergeRest(saved, now), { u1: { bench: 165, curl: 75 }, u2: { bench: 90 }, u3: { squat: 180 } });
  // 옛 저장본(칸 없음) · 깨진 저장본
  assert.deepEqual(mergeRest(undefined, now), now);
  assert.deepEqual(mergeRest(saved, undefined), saved);
  assert.deepEqual(mergeRest('broken', { u1: { bench: 'x', curl: 75 }, u2: 7, u4: {} }), { u1: { curl: 75 } });
  assert.deepEqual(mergeRest(null, null), {});
});

test('rememberedRest — 기억은 권장값의 절반 아래로 내려가지 않는다(늘리는 쪽은 그대로)', () => {
  assert.equal(rememberedRest(15, 90), 45);
  assert.equal(rememberedRest(60, 90), 60);
  assert.equal(rememberedRest(120, 90), 120);
  assert.equal(rememberedRest(15, 75), 45);
  assert.equal(rememberedRest(15, 30), 15);
});

test('withoutUser — 계정 삭제: 그 계정 칸만 통째로 지우고 다른 계정 · 원래 객체는 그대로', () => {
  const all = { u1: { bench: 150, curl: 75 }, u2: { bench: 90 } };
  assert.deepEqual(withoutUser(all, 'u1'), { u2: { bench: 90 } });
  // 원래 객체는 건드리지 않는다(새 객체를 돌려준다)
  assert.deepEqual(all, { u1: { bench: 150, curl: 75 }, u2: { bench: 90 } });
  assert.notEqual(withoutUser(all, 'u1'), all);
  // 지운 뒤에는 그 계정으로 다시 들어와도 권장값에서 시작한다
  assert.equal(restFor(prefsOf(withoutUser(all, 'u1'), 'u1'), 'bench', 120), 120);
  assert.equal(restFor(prefsOf(withoutUser(all, 'u1'), 'u2'), 'bench', 120), 90);
  // 마지막 계정이면 빈 것, 없는 계정이면 그대로
  assert.deepEqual(withoutUser({ u1: { bench: 150 } }, 'u1'), {});
  assert.deepEqual(withoutUser(all, 'nobody'), all);
  // uid 를 모르면(로그인 정보가 이미 없다) 아무것도 지우지 않는다
  assert.deepEqual(withoutUser(all, null), all);
  assert.deepEqual(withoutUser(all, undefined), all);
  assert.deepEqual(withoutUser(all, ''), all);
  // 저장본이 깨졌어도 죽지 않고, 깨진 칸은 버린다
  assert.deepEqual(withoutUser(undefined, 'u1'), {});
  assert.deepEqual(withoutUser('broken', 'u1'), {});
  assert.deepEqual(withoutUser({ u1: { bench: 150 }, u2: 'broken', u3: { curl: 75 } }, 'u1'), { u3: { curl: 75 } });
});
