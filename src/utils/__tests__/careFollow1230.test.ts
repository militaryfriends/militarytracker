/** 끝까지 챙기기(12/30 케어 ②) — 다시 잡힌 날에 묻고, 괜찮다고 하면 닫고, 버거운 무게는 누른 만큼만 내린다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARE_TALKS } from '../../data/careTalk';
import type { Facts } from '../../data/coachTalk';
import { easeOf, heavyToday, hurtAfter, hurtSaid, hurtToday, lighterKg, lighterSets, triedToday } from '../careFollow';
import { NO_LOG, normLog } from '../careLog';
import { NO_TALK, pickTalk, toldTalk } from '../coachDaily';

const LEGS = ['backsquat', 'legpress']; const CHEST = ['bench', 'dbfly'];
const read = (p: string) => readFileSync(p, 'utf8');

test('아프다고 한 곳 — 그날은 안 묻고, 그 부위 날에만 묻는다', () => {
  const said = hurtSaid(null, ['knee'], '2026-12-30');
  assert.equal(hurtToday(LEGS, [], said, '2026-12-30'), null);
  assert.deepEqual(hurtToday(LEGS, [], said, '2027-01-02'), { j: ['knee'], off: false });
  assert.equal(hurtToday(CHEST, [], said, '2027-01-02'), null);
  assert.equal(hurtToday(LEGS, [], said, '2027-03-01'), null, '너무 오래된 말');
  // 피하기로 골라 둔 곳은 "피해서 하고 있는"
  assert.deepEqual(hurtToday(LEGS, ['knee'], said, '2027-01-02'), { j: ['knee'], off: true });
  assert.equal(hurtToday(LEGS, ['knee'], said, '2026-12-30'), null);
});

test('나았다고 푼 곳은 닫고, 새로 고른 곳만 더한다', () => {
  const a = hurtAfter(null, [], ['knee', 'wrist'], '2026-12-30');
  assert.deepEqual(a, { on: '2026-12-30', j: ['wrist', 'knee'] });
  assert.deepEqual(hurtAfter(a, ['knee', 'wrist'], ['wrist'], '2027-01-03'), { on: '2026-12-30', j: ['wrist'] });
  assert.equal(hurtAfter(a, ['knee', 'wrist'], [], '2027-01-03'), null);
});

test('바꿔 준 종목 — 두 번째 한 날에만, 되돌렸으면 묻지 않는다', () => {
  const t = { on: '2026-12-30', list: [{ day: 0, from: 'backsquat', to: 'legpress' }] };
  const log = (date: string) => ({ date, exercises: [{ id: 'legpress' }] });
  const days = [{ ids: ['legpress', 'legcurl'] }];
  assert.equal(triedToday(t, days, [log('2027-01-02')], ['legpress'], '2027-01-02'), null);
  const two = [log('2027-01-06'), log('2027-01-02'), log('2026-12-20')];
  assert.equal(triedToday(t, days, two, ['legpress'], '2027-01-06')?.to, 'legpress');
  assert.equal(triedToday(t, days, two, ['legcurl'], '2027-01-06'), null);
  assert.equal(triedToday(t, [{ ids: ['backsquat', 'legcurl'] }], two, ['legpress'], '2027-01-06'), null);
});

test('버거운 무게 — 5kg 쯤, 너무 가벼운 무게에는 권하지 않고, 누른 그날 그 종목만', () => {
  assert.equal(easeOf(60, 2.5), 5); assert.equal(easeOf(40, 5), 5); assert.equal(easeOf(100, 2.5), 10); assert.equal(easeOf(20, 2.5), 2.5);
  assert.equal(easeOf(15, 5), 0); assert.equal(easeOf(0, 2.5), 0); assert.equal(easeOf(60, 0), 0);
  const last = [{ w: 60, r: 8 }, { w: 60, r: 6 }];
  const h = { on: '2026-12-30', ex: 'bench' };
  assert.equal(heavyToday(h, CHEST, last, 2.5, '2026-12-30'), null, '말한 그날');
  assert.deepEqual(heavyToday(h, CHEST, last, 2.5, '2027-01-03'), { ex: 'bench', kg: 5 });
  assert.equal(heavyToday(h, LEGS, last, 2.5, '2027-01-03'), null);
  const go = { heavy: { ...h, go: { on: '2027-01-03', kg: 5 } } };
  assert.equal(heavyToday(go.heavy, CHEST, last, 2.5, '2027-01-03'), null, '다시 묻지 않는다');
  assert.equal(lighterKg(go, 'bench', '2027-01-03'), 5);
  assert.equal(lighterKg(go, 'dbfly', '2027-01-03'), 0); assert.equal(lighterKg(go, 'bench', '2027-01-04'), 0);
  assert.deepEqual(lighterSets(last, 5), [{ w: 55, r: 8 }, { w: 55, r: 6 }]);
  assert.deepEqual(lighterSets([{ w: 0, r: 12 }], 5), [{ w: 0, r: 12 }]);
  assert.deepEqual(last, [{ w: 60, r: 8 }, { w: 60, r: 6 }], '원래 기록은 그대로');
});

test('저장했다 읽어도 같고, 깨졌으면 그 칸만 버린다', () => {
  const log = { ...NO_LOG, hurt: { on: '2026-12-30', j: ['knee'] }, tried: { on: '2026-12-30', list: [{ day: 0, from: 'a', to: 'b' }] }, heavy: { on: '2026-12-30', ex: 'bench', go: { on: '2027-01-03', kg: 5 } } };
  assert.deepEqual(normLog(JSON.parse(JSON.stringify(log))), log);
  assert.deepEqual(normLog({ hurt: { on: 'x', j: ['knee'] }, tried: { on: '2026-12-30', list: [1] }, heavy: 3 }), NO_LOG);
});

const base = {
  hour: 18, dow: 2, holiday: null, joined: 30, day: '하체', mins: 50, moves: ['스쿼트', '레그프레스', '레그컬'], done: false, doneAgo: 0, doneName: '', partial: false, total: 20, gap: 2, didYesterday: false,
  week: 0, weekAll: 0, idle: 2, away: 1, weekGoal: 4, streak: 0, offDay: false, pr: null, stuck: null, slots: [], ate: {}, kcal: 0, kcalGoal: 2300, protein: 0, proteinGoal: 130, mealDays: 4, weighed: 2, trend: null, checkin: null, pct: null,
  pain: false, soft: false, noFood: false, canChat: true, before: [], like: null, when: null,
} as unknown as Facts;
const c = (today: string) => ({ tab: 'plan' as const, today, now: Date.parse(`${today}T18:00:00Z`), autos: 0 });

test('일상 말 가운데 먼저 나온다. 끝낸 뒤 · 하루 세 번을 채운 뒤에는 안 나온다', () => {
  const f = { ...base, hurtDay: { j: '무릎', v: '은', off: false } };
  const p = pickTalk(f, NO_TALK, c('2027-01-05'));
  assert.equal(p?.talk.id, 'hurtDay'); assert.equal(p?.picks.length, 3);
  assert.equal(pickTalk({ ...f, hurtDay: { ...f.hurtDay, off: true } }, NO_TALK, c('2027-01-05'))?.picks.length, 2, '이미 피하는 중이면 빼 달라는 답이 없다');
  assert.notEqual(pickTalk({ ...f, done: true, doneAgo: 1 }, NO_TALK, c('2027-01-05'))?.talk.id, 'hurtDay');
  assert.equal(pickTalk(f, NO_TALK, { ...c('2027-01-05'), autos: 3 }), null);
  const told = toldTalk(NO_TALK, { id: 'hurtDay', line: p!.line, ask: true }, { today: '2027-01-05', now: Date.parse('2027-01-05T18:00:00Z') });
  assert.notEqual(pickTalk(f, told, c('2027-01-06'))?.talk.id, 'hurtDay', '이튿날 또 묻지 않는다');
  assert.equal(pickTalk({ ...base, heavy: { ex: '벤치프레스', kg: 5 } }, NO_TALK, c('2027-01-05'))?.talk.id, 'heavyNext');
  assert.equal(pickTalk({ ...base, done: true, doneAgo: 1, tried: '레그컬' }, NO_TALK, { ...c('2027-01-05'), tab: 'home' as never })?.talk.rank, 4);
});

test('부추기지 않는다 · 물음마다 고를 답이 셋까지', () => {
  for (const x of CARE_TALKS) { assert.ok(!x.push || x.id === 'whyBack', x.id); // whyBack 은 push 라서 아프거나 힘든 회원에게 안 나온다
    assert.ok((x.picks?.length ?? 0) <= 3, x.id); }
});

test('화면 — 지난 기록 줄은 사실 그대로, 흐린 무게만 낮춘다. 아픈 곳은 한 길로 적는다', () => {
  const p = read('src/components/SessionPlayer.tsx');
  assert.match(p, /const lastLine = last \? \(/);
  assert.match(p, /fmtSets\(cur\.id, last\.detail\)/);
  assert.doesNotMatch(p, /setHint\(cur\.sets, last\?\.detail/);
  assert.match(p, /!!sug && !calm && !lighter/);
  assert.match(read('src/stores/appStore.ts'), /hurtAfter\(log\.hurt/);
});
