// 유산소 바꾸기(1/1 회원 의견: 경사가 안 되는 러닝머신) — 고른 것이 오늘 탭에 보이고, 아픈 곳이 있으면 부담이 적은 것만
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARDIO_ROUTINES, cardioById, cardioKcalRange } from '../../data/cardio';
import { cardioChoices, cardioRec } from '../cardioRec';
import { cardioFor, cardioOnly } from '../exSearch';
import type { UserProfile } from '../../types';

const p = { sex: 'male', age: '25', height: '175', weight: '80', goal: 'cut', env: 'gym', level: 2, strategy: 'cut' } as unknown as UserProfile;

test('고른 유산소가 추천을 대신하고, 추천을 고르면 추천으로 돌아간다', () => {
  const r = cardioRec(p, null, [], 'cardio_bike30');
  assert.equal(r?.routine.id, 'cardio_bike30');
  assert.equal(r?.mine, true);
  assert.equal(r?.base.id, 'cardio_incline30');
  assert.equal(r?.perWeek, '주 2~3회');
  assert.equal(cardioRec(p, null, [], 'cardio_incline30')?.mine, false);
  // 없어진 루틴을 골라 두었으면 추천
  assert.equal(cardioRec(p, null, [], 'cardio_gone')?.routine.id, 'cardio_incline30');
  // 감량이 아니면 골라 두었어도 권하지 않는다
  assert.equal(cardioRec({ ...p, goal: 'muscle', strategy: 'bulk' } as UserProfile, null, [], 'cardio_bike30'), null);
});

test('무릎이 아픈 동안은 뛰거나 오르는 것을 미루고, 나으면 고른 것으로 돌아온다', () => {
  assert.equal(cardioRec(p, null, ['knee'], 'cardio_stair30')?.routine.id, 'cardio_incline_easy');
  assert.equal(cardioRec(p, null, ['knee'], 'cardio_bike30')?.routine.id, 'cardio_bike30');
  assert.equal(cardioRec(p, null, [], 'cardio_stair30')?.routine.id, 'cardio_stair30');
  assert.deepEqual(cardioChoices(['knee']).map((c) => c.id), ['cardio_incline_easy', 'cardio_walk30', 'cardio_bike30']);
  assert.equal(cardioChoices(['wrist']).length, CARDIO_ROUTINES.length);
});

test('경사가 필요 없는 것이 둘 있고, 칼로리는 계산식 그대로', () => {
  const walk = cardioById('cardio_walk30')!; const bike = cardioById('cardio_bike30')!;
  // ACSM 보행식: 0.1 × 분당 미터 + 3.5(경사 0)
  const w = (0.1 * (6000 / 60) + 3.5) * 80 / 1000 * 5 * 30;
  assert.ok(Math.abs(w - walk.kcal80) < 5, String(w));
  // Compendium 2024 01216 = 5.0 MET
  assert.ok(Math.abs(5.0 * 3.5 * 80 / 200 * 30 - bike.kcal80) < 5);
  assert.ok(cardioKcalRange(walk, 80)[1] < cardioKcalRange(cardioById('cardio_incline30')!, 80)[1]);
});

test('자전거 · 평지 걷기로 찾을 수 있고, 자전거 크런치는 종목으로 남는다', () => {
  assert.equal(cardioFor('실내 자전거'), 'cardio_bike30');
  assert.equal(cardioFor('사이클 30분'), 'cardio_bike30');
  assert.ok(cardioOnly('실내 자전거'));
  assert.equal(cardioFor('평지 걷기'), 'cardio_walk30');
  assert.equal(cardioFor('인클라인 걷기'), 'cardio_incline30');
  assert.ok(!cardioOnly('자전거 크런치'));
  assert.ok(!cardioOnly('바이시클 크런치'));
});

test('고른 것은 계정마다 남고 로그아웃하면 화면에서 비운다', () => {
  const s = readFileSync('src/stores/appStore.ts', 'utf8');
  assert.match(s, /cardioPick: mine\.cardioPick \?\? null/);
  assert.equal(s.split('careLog: NO_LOG, cardioPick: null').length, 3);
  const page = readFileSync('app/routine/cardio/[cardioId].tsx', 'utf8');
  assert.match(page, /rec && !ownDay && !started && !done \? <CardioSwap/);
  assert.match(page, /key=\{String\(cardioId \?\? ''\)\}/);
});
