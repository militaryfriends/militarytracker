import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardioRec } from '../cardioRec';
import { CARDIO_ROUTINES, cardioKcalRange, cardioMinutes, isCardioId } from '../../data/cardio';
import type { UserProfile } from '../../types';

const base = {
  sex: 'male', age: '30', height: '175', weight: '80', goal: 'cut', env: 'gym', days: 4, level: 2,
} as unknown as UserProfile;

test('유산소 추천: 감량 방식에만, 빈도는 최대 감량 주 3~4회 · 근육 유지 감량 주 2~3회', () => {
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast' })?.perWeek, '주 3~4회');
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast' })?.routine.id, 'cardio_stair_interval');
  assert.equal(cardioRec({ ...base, strategy: 'cut' })?.perWeek, '주 2~3회');
  assert.equal(cardioRec({ ...base, strategy: 'cut' })?.routine.id, 'cardio_incline30');
  assert.equal(cardioRec({ ...base, strategy: 'leanmass' }), null);
  assert.equal(cardioRec({ ...base, goal: 'muscle', strategy: 'bulk' }), null);
  assert.equal(cardioRec(null), null);
});

test('유산소 추천: 방식을 안 골랐으면 목표(cut)로 짐작, 집이면 안 함', () => {
  assert.equal(cardioRec({ ...base })?.perWeek, '주 2~3회');
  assert.equal(cardioRec({ ...base, goal: 'habit' }), null);
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast', env: 'home' } as UserProfile), null);
});

test('유산소 추천: 처음(레벨 1)이거나 BMI 30 이상이면 무릎 편한 판', () => {
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast', level: 1 })?.routine.id, 'cardio_incline_easy');
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast', weight: '100' })?.routine.id, 'cardio_incline_easy');
});

test('유산소 데이터: 전부 30분, id 규칙, 칼로리 범위는 체중에 비례', () => {
  for (const c of CARDIO_ROUTINES) {
    assert.ok(isCardioId(c.id));
    assert.equal(cardioMinutes(c), 30);
    assert.ok(c.name.length <= 40);
  }
  const c = CARDIO_ROUTINES[0];
  const [a80] = cardioKcalRange(c, 80);
  const [a60] = cardioKcalRange(c, 60);
  assert.ok(a60 < a80);
  assert.deepEqual(cardioKcalRange(c, null), cardioKcalRange(c, 80));
});
