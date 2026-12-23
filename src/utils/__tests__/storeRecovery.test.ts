import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySalvage, mergeLateHydration, salvagePersisted, unionBy, type RecoverableState } from '../storeRecovery';
import type { MealRecord, Plan, WeightRecord, WorkoutLog } from '../../types';

const log = (createdAt: string, userId = 'u', sets = 3): Omit<WorkoutLog, 'id'> => ({
  userId, date: '2026-12-21', dayIdx: 0, dayName: '가슴',
  exercises: [{ id: 'e1', sets, volume: sets * 100 }], totalSets: sets, totalVolume: sets * 100, durationSec: 600, createdAt,
});
const meal = (createdAt: string, userId = 'u'): MealRecord => ({ userId, date: '2026-12-21', createdAt } as MealRecord);
const plan = (name: string): Plan => ({ days: [{ name } as never], planSrc: 'LOCAL', planReason: name });
const weight = (createdAt: string, id: string, userId = 'u'): WeightRecord => ({ id, userId, date: '2026-12-21', kg: 70, createdAt });

const empty = (over: Partial<RecoverableState> = {}): RecoverableState => ({
  ownerUid: null, cachedUser: null, profile: null, plan: null, planDirtyAt: null, session: null,
  pendingLogs: [], pendingMeals: [], logs: [], weights: [], meals: [], analysis: null, ...over,
});

test('unionBy — 앞쪽이 이기고, prefer 로 고를 수 있다', () => {
  const a = [{ k: '1', v: 'a' }, { k: '2', v: 'a' }];
  const b = [{ k: '2', v: 'b' }, { k: '3', v: 'b' }];
  assert.deepEqual(unionBy(a, b, (x) => x.k).map((x) => x.v), ['a', 'a', 'b']);
  assert.deepEqual(unionBy(a, b, (x) => x.k, (_x, y) => y).map((x) => x.v), ['a', 'b', 'b']);
});

test('S2-1 늦은 복원 — 그 사이 쌓인 대기열과 저장본 대기열을 합친다(같은 기록은 지금 것)', () => {
  const persisted = { ownerUid: 'u', pendingLogs: [log('A'), log('B', 'u', 3)], pendingMeals: [{ op: 'save' as const, m: meal('M1') }] };
  const current = empty({ ownerUid: 'u', pendingLogs: [log('B', 'u', 5), log('C')], pendingMeals: [{ op: 'del' as const, m: meal('M2') }] });
  const { state } = mergeLateHydration(persisted, current);
  assert.deepEqual(state.pendingLogs.map((l) => l.createdAt).sort(), ['A', 'B', 'C']);
  assert.equal(state.pendingLogs.find((l) => l.createdAt === 'B')!.totalSets, 5);
  assert.deepEqual(state.pendingMeals.map((x) => x.m.createdAt).sort(), ['M1', 'M2']);
});

test('늦은 복원 — 플랜은 "아직 서버에 없음" 표시가 있는 쪽', () => {
  const p1 = plan('저장본'), p2 = plan('지금');
  // 저장본에만 표시 → 저장본 플랜
  let r = mergeLateHydration({ ownerUid: 'u', plan: p1, planDirtyAt: 'T1' }, empty({ ownerUid: 'u', plan: p2 }));
  assert.equal(r.state.plan, p1); assert.equal(r.state.planDirtyAt, 'T1');
  // 지금 표시 → 지금 플랜
  r = mergeLateHydration({ ownerUid: 'u', plan: p1, planDirtyAt: 'T1' }, empty({ ownerUid: 'u', plan: p2, planDirtyAt: 'T2' }));
  assert.equal(r.state.plan, p2); assert.equal(r.state.planDirtyAt, 'T2');
  // 둘 다 없음 → 지금 받은 서버 플랜
  r = mergeLateHydration({ ownerUid: 'u', plan: p1, planDirtyAt: null }, empty({ ownerUid: 'u', plan: p2 }));
  assert.equal(r.state.plan, p2); assert.equal(r.state.planDirtyAt, null);
  // 지금 플랜이 없으면 저장본(캐시)
  r = mergeLateHydration({ ownerUid: 'u', plan: p1 }, empty({ ownerUid: 'u' }));
  assert.equal(r.state.plan, p1);
});

test('늦은 복원 — 세션은 지금 것, 밀린 저장본 세션은 돌려준다; 지금 없으면 저장본 세션', () => {
  const s1 = { startedAt: 1 }, s2 = { startedAt: 2 };
  let r = mergeLateHydration({ ownerUid: 'u', session: s1 }, empty({ ownerUid: 'u', session: s2 }));
  assert.equal(r.state.session, s2); assert.equal(r.droppedSession, s1);
  r = mergeLateHydration({ ownerUid: 'u', session: s1 }, empty({ ownerUid: 'u' }));
  assert.equal(r.state.session, s1); assert.equal(r.droppedSession, null);
});

test('늦은 복원 — 목록은 합치고 서버 id 가 임시본을 이기며, 지우기 대기 중인 끼니는 되살리지 않는다', () => {
  const persisted = {
    ownerUid: 'u',
    weights: [weight('W1', 'local-W1'), weight('W2', 'real2')],
    meals: [meal('M1'), meal('M2')],
    pendingMeals: [{ op: 'del' as const, m: meal('M2') }],
  };
  const current = empty({ ownerUid: 'u', weights: [weight('W1', 'real1')], meals: [meal('M3')] });
  const { state } = mergeLateHydration(persisted, current);
  assert.deepEqual(state.weights.map((w) => w.id), ['real2', 'real1']);
  assert.deepEqual(state.meals.map((m) => m.createdAt), ['M3', 'M1']);
});

test('늦은 복원 — 다른 계정 저장본이면 대기열만 합친다', () => {
  const persisted = { ownerUid: 'other', pendingLogs: [log('X', 'other')], plan: plan('남'), planDirtyAt: 'T', session: { startedAt: 1 } };
  const current = empty({ ownerUid: 'u', pendingLogs: [log('A')] });
  const { state, droppedSession } = mergeLateHydration(persisted, current);
  assert.deepEqual(state.pendingLogs.map((l) => l.createdAt), ['A', 'X']);
  assert.equal(state.plan, null);
  assert.equal(state.session, null);
  assert.equal(droppedSession, null);
});

test('늦은 복원 — 저장본이 없으면 지금 그대로', () => {
  const cur = empty({ ownerUid: 'u' });
  assert.equal(mergeLateHydration(undefined, cur).state, cur);
});

const raw = (state: unknown) => JSON.stringify({ state, version: 3 });

test('S2-2 살리기 — 대기열 · 세션 · 오프라인 플랜 · local- 체중 · 안 올라간 몸 계산', () => {
  const s = salvagePersisted(raw({
    ownerUid: 'u',
    pendingLogs: [log('A'), { junk: 1 }],
    pendingMeals: [{ op: 'save', m: meal('M1') }, { op: 'x', m: meal('M2') }],
    session: { dayIdx: 0, exIdx: 0, startedAt: 5, data: [{ id: 'e1', sets: [] }] },
    plan: plan('오프라인'), planDirtyAt: 'T1',
    weights: [weight('W1', 'local-W1'), weight('W2', 'real2')],
    analysis: { id: 'a1', userId: 'u', createdAt: 'C', pending: true },
  }))!;
  assert.equal(s.ownerUid, 'u');
  assert.deepEqual(s.pendingLogs.map((l) => l.createdAt), ['A']);
  assert.deepEqual(s.pendingMeals.map((x) => x.m.createdAt), ['M1']);
  assert.equal(s.session?.startedAt, 5);
  assert.equal(s.plan?.planReason, '오프라인');
  assert.equal(s.planDirtyAt, 'T1');
  assert.deepEqual(s.localWeights.map((w) => w.id), ['local-W1']);
  assert.equal(s.analysis?.id, 'a1');
});

test('살리기 — 표시 없는 플랜 · 올라간 분석 · 모양이 틀린 세션은 살리지 않는다, 깨진 JSON 은 null', () => {
  const s = salvagePersisted(raw({
    plan: plan('캐시'), planDirtyAt: null,
    analysis: { id: 'a1', userId: 'u', createdAt: 'C' },
    session: { dayIdx: 0, exIdx: 0, startedAt: 5, data: [{ id: 3 }] },
  }))!;
  assert.equal(s.plan, null);
  assert.equal(s.analysis, null);
  assert.equal(s.session, null);
  assert.equal(salvagePersisted('{깨짐'), null);
  assert.equal(salvagePersisted(JSON.stringify({ nostate: 1 })), null);
});

test('S3-8 살린 대기열은 이미 있는 기록과 겹치지 않는다(지금 것이 이긴다)', () => {
  const s = salvagePersisted(raw({ ownerUid: 'u', pendingLogs: [log('A', 'u', 3), log('B')] }))!;
  const cur = empty({ pendingLogs: [log('A', 'u', 7)] });
  const patch = applySalvage(cur, s);
  assert.deepEqual(patch.pendingLogs!.map((l) => [l.createdAt, l.totalSets]), [['A', 7], ['B', 3]]);
  assert.equal(patch.ownerUid, 'u');
});

test('살린 세션 · 플랜 · 체중은 같은 계정일 때만, 지금 것이 있으면 그대로', () => {
  const s = salvagePersisted(raw({
    ownerUid: 'u', session: { dayIdx: 0, exIdx: 0, startedAt: 5, data: [{ id: 'e1', sets: [] }] },
    plan: plan('오프라인'), planDirtyAt: 'T1', weights: [weight('W1', 'local-W1')],
  }))!;
  const other = applySalvage(empty({ ownerUid: 'v' }), s);
  assert.equal(other.session, undefined);
  assert.equal(other.plan, undefined);
  assert.equal(other.weights, undefined);
  const mine = applySalvage(empty(), s);
  assert.equal((mine.session as { startedAt: number }).startedAt, 5);
  assert.equal(mine.planDirtyAt, 'T1');
  assert.deepEqual(mine.weights!.map((w) => w.id), ['local-W1']);
  const busy = applySalvage(empty({ ownerUid: 'u', session: { startedAt: 9 }, planDirtyAt: 'T9', plan: plan('지금') }), s);
  assert.equal(busy.session, undefined);
  assert.equal(busy.plan, undefined);
  // 주인 모르는 저장본 — 대기열만
  const anon = applySalvage(empty(), salvagePersisted(raw({ pendingLogs: [log('A')], plan: plan('p'), planDirtyAt: 'T' }))!);
  assert.equal(anon.plan, undefined);
  assert.equal(anon.pendingLogs!.length, 1);
});
