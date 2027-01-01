import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardioRec, cardioStrategy } from '../cardioRec';
import { CARDIO_ROUTINES, cardioKcalRange, cardioMinutes, isCardioId } from '../../data/cardio';
import type { BodyProject, UserProfile } from '../../types';
import { readFileSync } from 'node:fs';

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

test('유산소 추천(12/24): 진행 중인 프로젝트의 방식이 먼저 — 목표 이름 · 하루 칼로리와 같은 순서', () => {
  const proj = (strategy: string, status = 'active') => ({ status, strategy } as unknown as BodyProject);
  // 내 정보에는 예전 감량 방식이 남아 있는데 프로젝트는 벌크업 — 유산소를 권하지 않는다
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast' }, proj('bulk')), null);
  // 반대: 내 정보는 린매스업인데 프로젝트는 최대 감량
  assert.equal(cardioRec({ ...base, goal: 'muscle', strategy: 'leanmass' }, proj('cut_fast'))?.perWeek, '주 3~4회');
  // 끝났거나 멈춘 프로젝트는 보지 않는다
  assert.equal(cardioRec({ ...base, strategy: 'cut' }, proj('bulk', 'completed'))?.perWeek, '주 2~3회');
  assert.equal(cardioRec({ ...base, strategy: 'cut' }, proj('bulk', 'paused'))?.perWeek, '주 2~3회');
  // 방식이 없는 옛 프로젝트 · 프로젝트 없음 → 내 정보 그대로
  assert.equal(cardioRec({ ...base, strategy: 'cut' }, { status: 'active' } as unknown as BodyProject)?.perWeek, '주 2~3회');
  assert.equal(cardioRec({ ...base, strategy: 'cut_fast' }, null)?.perWeek, '주 3~4회');
});

test('유산소 추천(12/24): 만 15~17세가 예전에 저장한 최대 감량은 근육 유지 감량처럼', () => {
  const teen = { ...base, age: '16', strategy: 'cut_fast' } as UserProfile;
  assert.equal(cardioStrategy(teen), 'cut');
  assert.equal(cardioRec(teen)?.perWeek, '주 2~3회');
  assert.equal(cardioRec(teen)?.routine.id, 'cardio_incline30');
  // 만 18세부터는 그대로, 나이를 모르면 막지 않는다(youngForFastCut 과 같은 규칙)
  assert.equal(cardioRec({ ...teen, age: '18' })?.perWeek, '주 3~4회');
  assert.equal(cardioRec({ ...teen, age: '' })?.perWeek, '주 3~4회');
});

test('유산소 추천(12/24): 세 화면 모두 진행 중인 프로젝트를 같이 넘긴다', () => {
  // 1/1 부터 화면들은 hooks/useCardio.ts 한 곳에서 같은 추천을 받는다
  for (const f of ['app/tabs/home.tsx', 'app/tabs/plan.tsx', 'app/routine/cardio/[cardioId].tsx']) assert.match(readFileSync(f, 'utf8'), /useCardioRec\(/, f);
  for (const f of ['src/hooks/useCardio.ts', 'app/routine/index.tsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /cardioRec\(profile, project, [\w.]+, (cardioPick|pick)\)/, f);
    assert.doesNotMatch(src, /cardioRec\(profile\)/, f);
  }
});
