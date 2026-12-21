/**
 * 7회차 B1 — 새 문제(새1 · 새2 · 새3 · 새5)의 순수 함수 시험.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unsyncedOf, losesOnLogout, allSynced } from '../unsynced';
import { attachAddon, detachAddon, detachEmpties, removeExercise } from '../planAddons';
import { nextDayIdx } from '../stats';
import { effectiveWeight, normalizeProfileNums } from '../body';
import { expectedKgAt } from '../../components/body/progress';
import type { BodyProject, Plan, UserProfile, WorkoutLog } from '../../types';

// ─── 새1 로그아웃 전에 세기 ───────────────────────────────────────────────
test('새1 — 로그아웃하면 지워지는 것(체중 local- · 고친 루틴 · 저장 안 된 계산)과 남는 것(운동 · 식단 대기열)을 계정별로 센다', () => {
  const base = {
    pendingLogs: [], pendingRejects: {}, pendingMeals: [], weights: [], plan: null, planDirtyAt: null, analysis: null,
  };
  const none = unsyncedOf(base, 'u1');
  assert.equal(allSynced(none), true);
  assert.equal(losesOnLogout(none), false);

  const s = {
    ...base,
    pendingLogs: [{ createdAt: 'a', userId: 'u1' }, { createdAt: 'b', userId: 'u2' }],
    pendingMeals: [{ m: { userId: 'u1' } }, { m: { userId: 'u2' } }],
    weights: [
      { id: 'local-1', userId: 'u1' }, { id: 'local-2', userId: 'u2' }, { id: 'server', userId: 'u1' }, { userId: 'u1' },
    ],
    plan: { days: [] }, planDirtyAt: '2026-12-21T00:00:00Z',
    analysis: { userId: 'u1', pending: true },
  };
  const u = unsyncedOf(s, 'u1');
  assert.deepEqual(u, { logs: 1, meals: 1, weights: 1, plan: true, analysis: true });
  assert.equal(losesOnLogout(u), true);
  // 남는 것만 있으면 지워지는 것은 없다
  const keepOnly = unsyncedOf({ ...base, pendingLogs: s.pendingLogs }, 'u1');
  assert.equal(losesOnLogout(keepOnly), false);
  assert.equal(allSynced(keepOnly), false);
  // 다른 계정의 저장 안 된 계산은 세지 않는다 · 로그인 안 됐으면 0
  assert.equal(unsyncedOf({ ...base, analysis: { userId: 'u2', pending: true } }, 'u1').analysis, false);
  assert.equal(allSynced(unsyncedOf(s, null)), true);
});

// ─── 새2 묶음 떼기로 빈 날 ────────────────────────────────────────────────
const plan0: Plan = {
  days: [
    { id: 'd1', name: '가슴', focus: '가슴', ids: ['benchpress'] },
    { id: 'd2', name: '등', focus: '등', ids: ['row'] },
  ],
  planSrc: 'LOCAL', planReason: '',
};

test('새2 — 본 종목을 다 빼고 묶음만 남은 날은 묶음을 떼지 않는다(빈 날을 만들지 않는다)', () => {
  const attached = attachAddon(plan0, 0, { rid: 'r1', name: '가슴 집중', ids: ['pushup', 'dips'], attach: [] });
  assert.deepEqual(attached.days[0].ids, ['benchpress', 'pushup', 'dips']);
  // 본 종목이 남아 있으면 그대로 뗀다
  assert.equal(detachEmpties(attached, 0, 'r1'), false);
  assert.deepEqual(detachAddon(attached, 0, 'r1').days[0].ids, ['benchpress']);
  // 재현 순서: 벤치프레스를 뺀 뒤 떼기
  const onlyAddon = removeExercise(attached, 0, 0);
  assert.deepEqual(onlyAddon.days[0].ids, ['pushup', 'dips']);
  assert.equal(detachEmpties(onlyAddon, 0, 'r1'), true);
  assert.equal(detachAddon(onlyAddon, 0, 'r1'), onlyAddon, '바꾸지 않는다');
  // 없는 묶음 · 없는 요일
  assert.equal(detachEmpties(onlyAddon, 0, 'nope'), false);
  assert.equal(detachEmpties(onlyAddon, 9, 'r1'), false);
});

test('새2 — 예전 앱이 남긴 빈 날은 다음 운동에서 건너뛴다(홈 시작 먹통 방지)', () => {
  const plan: Plan = { ...plan0, days: [{ id: 'd1', name: '가슴', focus: '가슴', ids: [] }, plan0.days[1], { id: 'd3', name: '하체', focus: '하체', ids: ['squat'] }] };
  assert.equal(nextDayIdx([], plan), 1, '첫날이 비었으면 다음 날');
  const log = (dayIdx: number, dayName: string) => ({ dayIdx, dayName } as unknown as WorkoutLog);
  assert.equal(nextDayIdx([log(2, '하체')], plan), 1, '하체 다음 = 빈 가슴 날을 건너뛰고 등');
  assert.equal(nextDayIdx([log(1, '등')], plan), 2);
  // 비지 않은 플랜은 예전과 같다
  assert.equal(nextDayIdx([log(0, '가슴')], plan0), 1);
  assert.equal(nextDayIdx([log(1, '등')], plan0), 0);
  // 다 비었으면 그대로(화면이 따로 다룬다)
  const empty: Plan = { ...plan0, days: plan0.days.map((d) => ({ ...d, ids: [] })) };
  assert.equal(nextDayIdx([], empty), 0);
});

// ─── 새3 쉼표 소수점 ─────────────────────────────────────────────────────
test('새3 — 저장 전 "72,5" → "72.5", 숫자가 아니면 그대로, 바뀐 게 없으면 같은 객체', () => {
  const p = { age: '30', height: '175,5', weight: ' 72,5 ', sex: 'male' };
  const n = normalizeProfileNums(p);
  assert.deepEqual(n, { age: '30', height: '175.5', weight: '72.5', sex: 'male' });
  assert.equal(p.weight, ' 72,5 ', '입력 객체는 바꾸지 않는다');
  const same = { age: '30', height: '175', weight: '72.5' };
  assert.equal(normalizeProfileNums(same), same);
  assert.equal(normalizeProfileNums({ weight: '72kg' }).weight, '72kg', '검사가 막을 값은 건드리지 않는다');
});

test('새3 — 예전에 "72,5"로 저장된 프로필도 체중 기록이 계산에 들어간다', () => {
  const prof = { weight: '72,5' } as UserProfile;
  const noRec = effectiveWeight(prof, []);
  assert.ok(noRec, '예전엔 null');
  assert.equal(noRec!.kg, 72.5);
  const withRec = effectiveWeight(prof, [{ userId: 'u', date: '2026-12-20', kg: 80, createdAt: '2026-12-20T00:00:00Z' }]);
  assert.equal(withRec!.kg, 80);
});

// ─── 새5 예상선 계단 ─────────────────────────────────────────────────────
test('새5 — 재계산 전 달은 그때의 예상선(trackHistory)에서, 뒤는 새 트랙에서', () => {
  const pt = (kg: number) => ({ weightKg: kg });
  const p = {
    input: { weightKg: 100 },
    // 4개월째 재계산 — 새 트랙은 4개월째부터
    track: [pt(95), pt(94), pt(93)],
    trackOffset: 4,
    trackHistory: [{ at: '2026-04-01', offset: 0, track: [pt(100), pt(99), pt(98), pt(97), pt(96), pt(95)] }],
  } as unknown as BodyProject;
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((m) => expectedKgAt(p, m)), [100, 99, 98, 97, 95, 94, 93, 93]);
  // 두 번 재계산 — 각 달은 그때 쓰던 트랙
  const p2 = {
    ...p,
    track: [pt(90)], trackOffset: 6,
    trackHistory: [...(p.trackHistory ?? []), { at: '2026-06-01', offset: 4, track: [pt(95), pt(94), pt(93)] }],
  } as unknown as BodyProject;
  assert.deepEqual([1, 3, 4, 5, 6].map((m) => expectedKgAt(p2, m)), [99, 97, 95, 94, 90]);
  // 기록 없는 옛 프로젝트 — 예전처럼 새 트랙 첫 값
  const old = { ...p, trackHistory: [] } as unknown as BodyProject;
  assert.equal(expectedKgAt(old, 2), 95);
  // 재계산 없음 — 예전과 같다
  const plain = { input: { weightKg: 80 }, track: [pt(80), pt(79), pt(78)], trackOffset: 0, trackHistory: [] } as unknown as BodyProject;
  assert.deepEqual([0, 1, 2, 5].map((m) => expectedKgAt(plain, m)), [80, 79, 78, 78]);
});
