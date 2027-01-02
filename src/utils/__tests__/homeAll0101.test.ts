/** 홈트 · 몸풀기 171개(2027-01-01 대표 "비주류 운동이더라도 모든 운동들이 에셋에 있어야해" · "따로 묶어") */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_EX, autoEx, exById, isNoLoad, MORE, partChips, PART_ORDER, setAutoVideos } from '../../data/exercises';
import { FOCUS_GROUPS, FOCUS_ROUTINES, groupsFor, routineById } from '../../data/routines';
import { rirFor, romNote } from '../../data/coaching';
import { exFind } from '../exSearch';
import { shownParts } from '../stats';
import { ptPartOf } from '../pt';
import { buildLocalPlan } from '../planner';
import type { UserProfile } from '../../types';

const warm = ALL_EX.filter((e) => e.part === 'warm');
const same = (s: string) => s;
const ids = (q: string) => exFind(q, ALL_EX, same).map((e) => e.id);
afterEach(() => setAutoVideos(() => false));

test('홈트 종목은 모두 집에서 할 수 있고, 이름을 치면 제 종목이 먼저 나온다', () => {
  const fresh = MORE.slice(151, 322);
  assert.equal(fresh.length, 171);
  for (const e of fresh) assert.ok(e.pl.includes('home') && e.pl.includes('gym'), e.id);
  const wrong = fresh.filter((e) => ids(e.n)[0] !== e.id).map((e) => `${e.n} → ${ids(e.n).slice(0, 3).join()}`);
  assert.deepEqual(wrong, []);
});

test('몸풀기는 제 칸에만 — 자동 루틴 · 주간 균형에 섞이지 않고, 보여 줄 것이 없으면 칸도 없다', () => {
  assert.equal(warm.length, 44);
  assert.ok(!PART_ORDER.includes('warm') && !partChips(ALL_EX.filter((e) => e.part !== 'warm')).includes('warm'));
  assert.equal(partChips(ALL_EX).at(-1), 'warm');
  setAutoVideos(() => true);
  assert.ok(!autoEx().some((e) => e.part === 'warm'));
  for (const env of ['home', 'gym'] as const) for (const days of [3, 5, 7]) for (let s = 1; s < 10; s++)
    for (const d of buildLocalPlan({ sex: 'male', age: 30, height: 178, weight: 76, level: 2, env, days, goal: 'muscle' } as UserProfile, s).days) assert.ok(d.ids.every((id) => exById(id)!.part !== 'warm'));
  const v = Object.fromEntries([...PART_ORDER, 'forearms', 'full', 'warm'].map((p) => [p, 3])) as Parameters<typeof shownParts>[0];
  assert.ok(!shownParts(v).includes('warm'));
  assert.equal(ptPartOf('warm'), 'full');
  for (const e of warm) { assert.ok(isNoLoad(e), e.id); assert.equal(romNote(e), null); assert.equal(rirFor(e).range, '편안한 범위까지'); }
});

test('몸풀기 찾기 — 스트레칭을 치면 나오고, 부위를 치면 그 부위 운동이 먼저다', () => {
  for (const q of ['스트레칭', '몸풀기', 'stretching']) { const l = ids(q); assert.ok(l.length >= 20 && exById(l[0])!.part === 'warm', `${q} ${l.slice(0, 3).join()}`); }
  for (const q of ['엉덩이', '종아리', '가슴', '햄스트링']) assert.notEqual(exById(ids(q)[0])!.part, 'warm', q);
});

test('홈트 루틴 — 집에서 하는 사람에게는 홈트 · 몸풀기 묶음이 먼저, 종목은 모두 집에서 할 수 있다', () => {
  assert.deepEqual([...groupsFor('home')].sort(), [...FOCUS_GROUPS].sort());
  assert.deepEqual(groupsFor('home').slice(0, 2), ['홈트', '몸풀기']);
  const home = FOCUS_ROUTINES.filter((r) => r.group === '홈트' || r.group === '몸풀기');
  assert.ok(home.length >= 25);
  for (const r of [...home, routineById('homebw3')!, routineById('homeband3')!]) for (const d of r.days) for (const id of d.exIds) assert.ok(exById(id)!.pl.includes('home'), `${r.id} ${id}`);
  for (const d of routineById('homebw3')!.days) for (const id of d.exIds) assert.ok(exById(id)!.eq.includes('bw'), id);
  for (const d of routineById('homeband3')!.days) for (const id of d.exIds) assert.ok(exById(id)!.eq.some((q) => q === 'bw' || q === 'band'), id);
});
