/**
 * AI 코치 빠른 질문(칩) — 기기 상태에 맞춰 고르기(12/21)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachChips, BASE, CHIP, CHIP_MAX, type CoachChipState } from '../coachChips';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import { routeTurn } from '../../../functions/src/coach/intent';
import { EAT_Q } from '../../../functions/src/coach/signals';

/** 아무 조건에도 안 걸리는 날 — 운동 전, 점심까지 기록했고 기준 안, 프로젝트 없음, 낮 */
const plain: CoachChipState = { workoutDone: false, mealCount: 2, eaten: 1100, target: 2200, hour: 14, checkinDueIn: null };
const chips = (over: Partial<CoachChipState>) => coachChips({ ...plain, ...over });

test('아무 조건에도 안 걸리면 예전 고정 질문 4개가 예전 순서 그대로', () => {
  assert.deepEqual(BASE, ['내 하루 칼로리 얼마야?', '지금 뭐 먹어야 해?', '운동 후에 뭐 먹을까?', '오늘 운동 뭐 하지?']);
  assert.deepEqual(coachChips(plain), BASE);
  // 체크인이 아직 멀다
  assert.deepEqual(chips({ checkinDueIn: 12 }), BASE);
  assert.deepEqual(chips({ checkinDueIn: 4 }), BASE);
});

test('오늘 운동을 끝냈다 — 돌아보는 질문과 운동 후 식사가 앞에, "오늘 운동 뭐 하지?"는 뺀다', () => {
  const out = chips({ workoutDone: true });
  assert.deepEqual(out, [CHIP.review, CHIP.afterWorkout, CHIP.kcal, CHIP.eatNow]);
  assert.ok(!out.includes(CHIP.todayWorkout));
});

test('오늘 식사 기록이 없다 — "지금 뭐 먹어야 해?"가 맨 앞(문구는 예전 그대로, 순서만)', () => {
  assert.deepEqual(chips({ mealCount: 0, eaten: 0 }), [CHIP.eatNow, CHIP.kcal, CHIP.afterWorkout, CHIP.todayWorkout]);
  // 기준을 몰라도(신체 정보 없음) 기록이 없다는 것은 안다
  assert.deepEqual(chips({ mealCount: 0, eaten: 0, target: null }), [CHIP.eatNow, CHIP.kcal, CHIP.afterWorkout, CHIP.todayWorkout]);
  // 운동도 끝냈다
  assert.deepEqual(chips({ workoutDone: true, mealCount: 0, eaten: 0 }), [CHIP.review, CHIP.afterWorkout, CHIP.eatNow, CHIP.kcal]);
});

test('기준을 많이 넘었다(110% 이상) — 과식 질문이 앞에, "뭐 먹을까" 칩은 뺀다', () => {
  const out = chips({ mealCount: 3, eaten: 2420 });
  assert.deepEqual(out, [CHIP.ate, CHIP.kcal, CHIP.todayWorkout]);
  // 조금 넘은 것(110% 미만)은 '많이'가 아니다 — 예전 그대로
  assert.deepEqual(chips({ mealCount: 3, eaten: 2419 }), BASE);
  assert.deepEqual(chips({ mealCount: 3, eaten: 2250 }), BASE);
  // 운동도 끝낸 날 — 운동 후 식사 칩도 내밀지 않는다
  assert.deepEqual(chips({ workoutDone: true, mealCount: 3, eaten: 2600 }), [CHIP.review, CHIP.ate, CHIP.kcal]);
});

test('저녁인데 많이 남았다(17시 이후 · 절반 이상) — "지금 뭐 먹어야 해?"가 맨 앞', () => {
  assert.deepEqual(chips({ hour: 19, mealCount: 1, eaten: 600 }), [CHIP.eatNow, CHIP.kcal, CHIP.afterWorkout, CHIP.todayWorkout]);
  assert.deepEqual(chips({ hour: 17, mealCount: 1, eaten: 1100 }), [CHIP.eatNow, CHIP.kcal, CHIP.afterWorkout, CHIP.todayWorkout]);
  // 낮에는 많이 남은 것이 당연하다 — 예전 그대로
  assert.deepEqual(chips({ hour: 16, mealCount: 1, eaten: 600 }), BASE);
  // 저녁이어도 절반 넘게 먹었으면 예전 그대로
  assert.deepEqual(chips({ hour: 19, mealCount: 2, eaten: 1101 }), BASE);
});

test('기준을 모르면(신체 정보 없음) 넘었다 · 남았다를 말하지 않는다', () => {
  assert.deepEqual(chips({ target: null, mealCount: 3, eaten: 5000 }), BASE);
  assert.deepEqual(chips({ target: 0, mealCount: 3, eaten: 5000 }), BASE);
  assert.deepEqual(chips({ target: Number.NaN, mealCount: 3, eaten: 5000, hour: 20 }), BASE);
  assert.deepEqual(chips({ target: null, mealCount: 1, eaten: 100, hour: 20 }), BASE);
});

test('체크인이 가깝다(3일 안) · 지났다 — 진행 질문이 앞에. 프로젝트가 없으면 나오지 않는다', () => {
  // 운동 전이면 넘치는 한 칸은 '운동 후 식사'를 뺀다
  for (const d of [3, 1, 0, -5]) {
    assert.deepEqual(chips({ checkinDueIn: d }), [CHIP.progress, CHIP.kcal, CHIP.eatNow, CHIP.todayWorkout]);
  }
  assert.ok(!chips({ checkinDueIn: null }).includes(CHIP.progress));
  assert.ok(!chips({ checkinDueIn: Number.NaN }).includes(CHIP.progress));
  // 운동을 끝낸 날이면 '하루 칼로리'를 뺀다
  assert.deepEqual(chips({ checkinDueIn: 0, workoutDone: true }), [CHIP.review, CHIP.afterWorkout, CHIP.progress, CHIP.eatNow]);
  // 식사 기록이 없는 날
  assert.deepEqual(chips({ checkinDueIn: 2, mealCount: 0, eaten: 0 }), [CHIP.progress, CHIP.eatNow, CHIP.kcal, CHIP.todayWorkout]);
});

test('여러 조건이 겹쳐도 3~4개, 겹치는 칩 없이', () => {
  assert.deepEqual(
    chips({ workoutDone: true, mealCount: 4, eaten: 3000, checkinDueIn: -1 }),
    [CHIP.review, CHIP.ate, CHIP.progress, CHIP.kcal],
  );
  assert.deepEqual(chips({ mealCount: 4, eaten: 3000, checkinDueIn: 1 }), [CHIP.ate, CHIP.progress, CHIP.kcal, CHIP.todayWorkout]);
  assert.deepEqual(
    chips({ workoutDone: true, mealCount: 0, eaten: 0, checkinDueIn: 0 }),
    [CHIP.review, CHIP.afterWorkout, CHIP.progress, CHIP.eatNow],
  );
  // 모든 조합을 돌려 본다
  const all = Object.values(CHIP) as string[];
  for (const workoutDone of [false, true]) {
    for (const [mealCount, eaten] of [[0, 0], [1, 300], [2, 1100], [3, 2300], [4, 3000]] as const) {
      for (const target of [null, 2200]) {
        for (const hour of [7, 13, 17, 22]) {
          for (const checkinDueIn of [null, 10, 3, 0, -3]) {
            const out = coachChips({ workoutDone, mealCount, eaten, target, hour, checkinDueIn });
            assert.ok(out.length >= 3 && out.length <= CHIP_MAX, JSON.stringify(out));
            assert.equal(new Set(out).size, out.length);
            assert.ok(out.every((c) => all.includes(c)));
            // 오늘 운동을 끝냈으면 '오늘 운동 뭐 하지?'가 없고, 안 끝냈으면 돌아보는 질문이 없다
            assert.equal(out.includes(CHIP.todayWorkout), !workoutDone);
            assert.equal(out.includes(CHIP.review), workoutDone);
          }
        }
      }
    }
  }
});

test('깨진 값이 와도 죽지 않고 예전 질문으로', () => {
  const broken = { workoutDone: undefined, mealCount: undefined, eaten: 'x', target: 'y', hour: null, checkinDueIn: undefined } as unknown as CoachChipState;
  // 기록 수를 모르면 '기록 없음'으로 본다 — 지금 먹을 것부터
  assert.deepEqual(coachChips(broken), [CHIP.eatNow, CHIP.kcal, CHIP.afterWorkout, CHIP.todayWorkout]);
});

test('칩 문구 — 숫자를 넣지 않고, 영어 · 일본어 사전에 있고, 금지어가 없다', () => {
  for (const c of Object.values(CHIP)) {
    // 코치는 식사 기록을 읽지 않는다 — 칩이 '남은 kcal' 같은 숫자를 말하게 하지 않는다
    assert.ok(!/\d/.test(c), c);
    assert.ok(!/스캔|분석|진단|보장/.test(c), c);
    assert.ok(EN[c]?.trim(), `영어 사전에 없음: ${c}`);
    assert.ok(JA[c]?.trim(), `일본어 사전에 없음: ${c}`);
    assert.ok(!/\b(analy[sz]\w*|scan\w*|diagnos\w*|guarantee\w*)/i.test(EN[c]), EN[c]);
    assert.ok(!/[가-힣]/.test(EN[c]) && !/[가-힣]/.test(JA[c]));
  }
});

test('식단 기록 보기를 켠 회원 — 지난 7일에 3일 이상 적었을 때만 "이번 주 식단 어땠어?"', () => {
  assert.deepEqual(chips({ dietDays: 0 }), BASE);
  assert.deepEqual(chips({ dietDays: 2 }), BASE);
  assert.deepEqual(chips({ dietDays: 3 }), [CHIP.diet, CHIP.kcal, CHIP.eatNow, CHIP.todayWorkout]);
  const busy = chips({ dietDays: 6, workoutDone: true, checkinDueIn: 0 });
  assert.equal(busy.length, CHIP_MAX);
  assert.ok(busy.includes(CHIP.diet) && busy.includes(CHIP.progress) && busy.includes(CHIP.review));
});

test('"이번 주 식단 어땠어?"는 네 언어 모두 식단 질문으로 읽히고 지난 7일 기록을 받는다', () => {
  for (const q of [CHIP.diet, EN[CHIP.diet], JA[CHIP.diet], ZH[CHIP.diet]]) {
    assert.ok(q);
    assert.equal(routeTurn(q, []).intent, 'diet', q);
    assert.ok(EAT_Q.test(q), q);
  }
});
