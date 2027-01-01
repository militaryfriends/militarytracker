/**
 * 운동 조절(utils/todayFit.ts) — 아픈 곳 · 쓸 수 있는 시간 · 가볍게를 오늘 운동에 얹는 계산.
 * 전 조합(48만 건)과 무작위 손놀림(45만 번)은 12/25 에 따로 돌렸고, 여기는 그 가벼운 판이라 1초 안에 끝난다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EX, exById } from '../../data/exercises';
import { JOINTS, hurts, isBig, type Joint } from '../../data/joints';
import { canDo, kitOf } from '../../data/equipment';
import type { ExerciseSession, UserProfile } from '../../types';
import { buildLocalPlan } from '../planner';
import { prescription } from '../prescription';
import { recRest } from '../restRule';
import { capMinutesOf, routineById } from '../../data/routines';
import { cardioRec } from '../cardioRec';
import { lastSetsOf } from '../stats';
import {
  afterWorkout, betterDay, careDay, dayMinutes, fitCtx, fitSession, fitToday, healedOf, isOn, lateMin, leftSecOf, lightDaysOf, normCare, nowFit, pickOrder, staysOn, timeLeft, todayOf, withCare, withData,
  type FitSession, type Today,
} from '../todayFit';

const person = (p: Partial<UserProfile> = {}): UserProfile => ({
  sex: 'male', age: '28', height: '175', weight: '72', goal: 'muscle', days: 5, level: 2, food: 'self', allergy: '', env: 'gym', ...p,
} as UserProfile);
const itemsOf = (ids: readonly string[], lv: 1 | 2 | 3 = 2) => ids.map((id) => ({ id, sets: prescription(exById(id)!, lv).sets }));
const blank = () => ({ w: '', r: '', done: false });
const sessionOf = (ids: readonly string[], lv: 1 | 2 | 3 = 2): FitSession =>
  ({ exIdx: 0, data: itemsOf(ids, lv).map((x) => ({ id: x.id, sets: Array.from({ length: x.sets }, blank) })) });
const CHEST = ['bench', 'inclinebench', 'dbfly', 'pushdown', 'pecdeck'];
const LEG = ['backsquat', 'legpress', 'rdlleg', 'legext', 'legcurl'];
const none: Today = { pain: [], light: false, mins: null };

test('고른 것의 수명 — 아픈 곳은 끌 때까지, 시간 · 가볍게는 그날만', () => {
  const c = withCare(undefined, { pain: ['knee'], light: true, mins: 40 }, '2026-12-25');
  assert.deepEqual(todayOf(c, '2026-12-25'), { pain: ['knee'], light: true, mins: 40 });
  assert.deepEqual(todayOf(c, '2026-12-26'), { pain: ['knee'], light: false, mins: null });
  // 다 나았다고 끄면 2주 동안 '나은 곳' — 코치가 옛 기억으로 계속 피하지 않게
  const h = withCare(c, { pain: [] }, '2026-12-28');
  assert.deepEqual(healedOf(h, '2026-12-28'), ['knee']);
  assert.deepEqual(healedOf(h, '2027-01-11'), ['knee']);
  assert.deepEqual(healedOf(h, '2027-01-12'), []);
  // 다시 아프면 나은 곳에서 빠진다
  assert.deepEqual(healedOf(withCare(h, { pain: ['knee'] }, '2026-12-29'), '2026-12-29'), []);
});

test('저장본이 깨졌으면 그 칸만 버린다', () => {
  for (const x of [null, undefined, 3, 'x', [], {}]) assert.deepEqual(todayOf(x, '2026-12-25'), none);
  assert.deepEqual(normCare({ pain: ['knee', '엉뚱', 'knee', 4], mins: 'x', minsOn: '2026-12-25', lightOn: 7, healed: [null, { j: 'neck' }] }), { pain: ['knee'] });
  assert.equal(isOn(none), false);
});

test('아무것도 안 고르면 루틴 그대로', () => {
  const r = fitToday(itemsOf(CHEST), fitCtx(person()), { pain: [] });
  assert.deepEqual(r.items, itemsOf(CHEST));
  assert.deepEqual([r.swapped, r.dropped, r.added, r.hit, r.sec === r.beforeSec], [[], [], [], 0, true]);
});

test('40분 · 30분 · 20분 — 안에 들어오고, 큰 종목은 끝까지 남고, 휴식은 1분(큰 종목 1분 30초) 아래로 안 준다', () => {
  const ctx = fitCtx(person());
  const base = itemsOf(CHEST);
  const full = fitToday(base, ctx, { pain: [] }).sec / 60;
  assert.ok(full > 40, `원래 ${full}분`);
  let prev = Infinity;
  for (const m of [40, 30, 20]) {
    const r = fitToday(base, ctx, { pain: [], leftSec: m * 60 });
    assert.ok(r.sec <= m * 60, `${m}분: ${r.sec}초`);
    assert.ok(r.sec <= prev);
    prev = r.sec;
    assert.ok(r.items.some((x) => x.id === 'bench'), `${m}분에 벤치프레스가 빠졌다`);
    for (const [id, sec] of Object.entries(r.rest)) assert.ok(sec >= (isBig(id) ? 90 : 60), `${id} ${sec}`);
  }
  // 40분은 휴식만 줄여도 되는 정도 — 종목은 하나도 안 뺀다
  assert.equal(fitToday(base, ctx, { pain: [], leftSec: 40 * 60 }).dropped.length, 0);
});

test('내가 늘려 둔 휴식이 있으면 그 시간까지 넣어서 맞춘다', () => {
  const slow = fitToday(itemsOf(CHEST), fitCtx(person(), { bench: 240, inclinebench: 240 }), { pain: [], leftSec: 40 * 60 });
  assert.ok(slow.sec <= 40 * 60);
  assert.ok(slow.rest.bench <= 120);
});

test('무릎이 아픈 하체 날 — 무릎에 힘이 많이 실리는 종목은 하나도 안 남고, 루틴 자체는 안 바뀐다', () => {
  const base = itemsOf(LEG);
  const snap = JSON.stringify(base);
  const r = fitToday(base, fitCtx(person()), { pain: ['knee'] });
  assert.ok(r.items.length >= 3);
  assert.deepEqual(r.items.filter((x) => hurts(x.id, ['knee'])), []);
  assert.ok(r.items.some((x) => x.id === 'rdlleg'), '안 걸리는 종목은 그대로 둔다');
  assert.equal(JSON.stringify(base), snap);
});

test('집에서 맨몸만 — 아픈 곳을 피해도 없는 기구를 꺼내지 않는다', () => {
  const p = person({ env: 'home', equip: [], days: 3 });
  const kit = kitOf(p);
  for (const d of buildLocalPlan(p).days) for (const j of JOINTS) {
    for (const x of fitToday(itemsOf(d.ids), fitCtx(p), { pain: [j] }).items) assert.ok(canDo(x.id, kit), `${j} ${x.id}`);
  }
});

test('자동 루틴 × 관절 여덟 곳 × 시간 × 가볍게 — 아픈 종목 · 못 하는 종목 · 겹침 · 시간 넘침 0', () => {
  let n = 0;
  for (const env of ['gym', 'home'] as const) for (const days of [2, 3, 5]) for (const level of [1, 2, 3] as const) {
    const p = person({ env, equip: env === 'home' ? ['db'] : undefined, days, level, sex: level === 1 ? 'female' : 'male' } as Partial<UserProfile>);
    const ctx = fitCtx(p);
    const kit = kitOf(p);
    for (const d of buildLocalPlan(p).days) for (const pain of [[], ...JOINTS.map((j) => [j]), ['knee', 'back'], [...JOINTS]] as Joint[][]) {
      for (const m of [null, 40, 20]) for (const light of [false, true]) {
        n++;
        const tag = `${env} ${days}일 lv${level} ${d.name} ${pain} ${m} ${light}`;
        const r = fitToday(itemsOf(d.ids, level), ctx, { pain, light, leftSec: m && m * 60 });
        const ids = r.items.map((x) => x.id);
        assert.equal(new Set(ids).size, ids.length, `겹침 ${tag}`);
        for (const x of r.items) {
          assert.ok(!hurts(x.id, pain), `아픈 종목 ${x.id} ${tag}`);
          assert.ok(x.sets >= 1, `세트 0 ${tag}`);
          if (!d.ids.includes(x.id)) assert.ok(canDo(x.id, kit) && exById(x.id)!.lv <= level && exById(x.id)!.pl.includes(env), `못 하는 종목 ${x.id} ${tag}`);
        }
        if (m) assert.ok(r.sec <= m * 60 || (r.items.length === 1 && r.items[0].sets === 1), `시간 넘침 ${r.sec} ${tag}`);
      }
    }
  }
  assert.ok(n > 3000, String(n));
});

test('운동 중에 바꿔도 끝낸 세트는 남고, 다시 끄면 원래대로 돌아온다', () => {
  const ctx = fitCtx(person());
  const s0 = sessionOf(LEG);
  s0.data[0].sets[0] = { w: '60', r: '10', done: true };
  const knee = fitSession(s0, ctx, { ...none, pain: ['knee'] }, null, 0);
  assert.deepEqual(knee.data.find((d) => d.id === 'backsquat')?.sets, [{ w: '60', r: '10', done: true }]);
  assert.ok(!hurts(knee.data[knee.exIdx].id, ['knee']), '지금 종목이 아픈 종목을 가리킨다');
  const back = fitSession(knee, ctx, none, null, 0);
  assert.equal(back.fit, undefined);
  assert.deepEqual(back.data.map((d) => [d.id, d.sets.length]), s0.data.map((d) => [d.id, d.sets.length]));
  assert.ok(back.data.every((d) => d.from === undefined));
});

test('막 시작했는데 아프면 다른 부위로 채운다 — 다시 골라도 늘지 않고, 하던 것은 두고, 끄면 원래 목록으로', () => {
  const ctx = fitCtx(person());
  const s0 = sessionOf(['bench', 'inclinebench', 'pecdeck', 'dipschest', 'latraise', 'pushdown']);
  s0.data[0].sets[0] = { w: '60', r: '10', done: true };
  const pain: Joint[] = ['shoulder'];
  const s1 = fitSession(s0, ctx, { ...none, pain }, null, 0);
  const open = (s: FitSession) => s.data.filter((d) => d.sets.some((x) => !x.done)).map((d) => d.id);
  assert.ok(open(s1).length >= 3, `남은 종목 ${open(s1)}`);
  assert.ok(open(s1).every((id) => !hurts(id, pain)));
  // 같은 것을 또 골라도 그대로
  const s2 = fitSession(s1, ctx, { ...none, pain }, null, 0);
  assert.deepEqual(s2.data.map((d) => [d.id, d.sets.length]), s1.data.map((d) => [d.id, d.sets.length]));
  // 채운 종목을 한 세트 하고 끄면 — 한 것만 남고 나머지는 원래 여섯 종목
  const extra = open(s1).find((id) => !s0.data.some((d) => d.id === id))!;
  assert.ok(extra, '다른 부위에서 채운 종목이 없다');
  const s3 = { ...s2, data: s2.data.map((d) => (d.id === extra ? { ...d, sets: d.sets.map((x, i) => (i ? x : { w: '10', r: '10', done: true })) } : d)) };
  const off = fitSession(s3, ctx, none, null, 0);
  assert.deepEqual(off.data.filter((d) => d.id !== extra).map((d) => [d.id, d.sets.length]), s0.data.map((d) => [d.id, d.sets.length]));
  assert.deepEqual(off.data.find((d) => d.id === extra)?.sets.map((x) => x.done), [true]);
  // 거의 다 한 뒤라면 새로 넣지 않는다 — 일찍 끝내면 된다
  const late = sessionOf(['bench', 'inclinebench', 'pecdeck', 'pushdown']);
  late.data.slice(0, 3).forEach((d) => d.sets.forEach((x) => Object.assign(x, { w: '40', r: '10', done: true })));
  const r = fitSession(late, ctx, { ...none, pain: ['elbow'] }, null, 0);
  assert.ok(r.data.every((d) => (d.from ?? d.id) in Object.fromEntries(late.data.map((x) => [x.id, 1]))), r.data.map((d) => d.id).join());
});

test('정한 시간을 넘긴 뒤 — 아픈 곳을 눌러도 남은 운동이 한 세트로 줄거나 뺐던 종목이 다 돌아오지 않는다', () => {
  const ctx = fitCtx(person());
  const min = 60_000;
  const t40: Today = { ...none, mins: 40 };
  let s = fitSession(sessionOf(['bench', 'inclinebench', 'pecdeck', 'dipschest', 'latraise', 'pushdown']), ctx, t40, 40 * min, 0);
  // 첫 종목만 끝냈는데 벌써 45분
  s = { ...s, data: s.data.map((d, i) => (i ? d : { ...d, sets: d.sets.map(() => ({ w: '60', r: '10', done: true })) })) };
  const left = nowFit(s, ctx).sec;
  assert.ok(left > 10 * 60);
  assert.equal(timeLeft(s.fit, 45 * min), null);
  assert.equal(leftSecOf(s, ctx, 40 * min, 45 * min), left);
  const knee = fitSession(s, ctx, { ...t40, pain: ['knee'] }, 40 * min, 45 * min);
  // 무릎을 안 쓰는 날이라 목록은 그대로여야 한다
  assert.deepEqual(knee.data.map((d) => [d.id, d.sets.length]), s.data.map((d) => [d.id, d.sets.length]));
  const elbow = nowFit(fitSession(s, ctx, { ...t40, pain: ['elbow'] }, 40 * min, 45 * min), ctx);
  assert.ok(elbow.sec > left * 0.5 && elbow.sec <= left, `${left} → ${elbow.sec}`);
  // 새로 고른 시간은 그대로 지킨다
  assert.ok(nowFit(fitSession(s, ctx, { ...t40, mins: 10 }, 55 * min, 45 * min), ctx).sec <= 10 * 60);
  // 아직 시간이 남았으면 남은 시간에 맞춘다
  assert.equal(timeLeft(s.fit, 28 * min), 12 * 60);
  assert.ok(nowFit(fitSession(s, ctx, t40, 40 * min, 28 * min), ctx).sec <= 12 * 60);
});

test('늦어요 — 제 속도로 하면 안 뜨고, 느리면 뜨고, 줄이면 사라진다', () => {
  const ctx = fitCtx(person());
  const min = 60_000;
  const t40: Today = { ...none, mins: 40 };
  const run = (speed: number, trim: boolean) => {
    let s = fitSession(sessionOf(['bench', 'inclinebench', 'pecdeck', 'dipschest', 'latraise', 'pushdown']), ctx, t40, 40 * min, 0);
    let now = 0;
    let shown = 0;
    for (let g = 0; g < 60; g++) {
      const i = s.data.findIndex((d) => d.sets.some((x) => !x.done));
      if (i < 0) break;
      const before = nowFit(s, ctx).sec;
      const j = s.data[i].sets.findIndex((x) => !x.done);
      s = { ...s, exIdx: i, data: s.data.map((d, a) => (a === i ? { ...d, sets: d.sets.map((x, b) => (b === j ? { w: '40', r: '10', done: true } : x)) } : d)) };
      now += (before - nowFit(s, ctx).sec) * speed * 1000;
      if (lateMin(s, ctx, now)) {
        shown++;
        if (trim) { s = fitSession(s, ctx, t40, 40 * min, now); assert.equal(lateMin(s, ctx, now), 0, '줄였는데 아직 늦다고 한다'); }
      }
    }
    return { shown, over: now / min - 40 };
  };
  assert.deepEqual([run(1, false).shown, run(0.8, false).shown], [0, 0]);
  assert.ok(run(1.4, false).over > 8);
  const cut = run(1.4, true);
  assert.ok(cut.shown >= 1 && cut.over < 6, JSON.stringify(cut));
  assert.equal(lateMin(sessionOf(['bench']), ctx, 90 * min), 0, '시간을 안 골랐으면 말하지 않는다');
});

test('있는 그대로 — 다시 계산하지 않은 목록 · 뺀 종목 · 바꾼 종목을 말한다', () => {
  const ctx = fitCtx(person());
  const s0 = sessionOf(['bench', 'inclinebench', 'pecdeck', 'dipschest', 'latraise', 'pushdown']);
  assert.equal(nowFit(s0, ctx).sec, fitToday(itemsOf(s0.data.map((d) => d.id)), ctx, { pain: [] }).sec);
  const s = fitSession(s0, ctx, { pain: ['elbow'], light: false, mins: 30 }, 30 * 60_000, 0);
  const r = nowFit(s, ctx);
  assert.deepEqual(r.items.map((x) => [x.id, x.sets]), s.data.map((d) => [d.id, d.sets.length]));
  assert.deepEqual(r.rest, s.fit?.rest);
  for (const d of s0.data) assert.ok(r.items.some((x) => x.id === d.id || x.from === d.id) !== r.dropped.some((x) => x.id === d.id), d.id);
});

test('할 종목이 하나도 안 남는 경우 — 운동 화면이 비지 않게 세션을 그대로 둔다', () => {
  const s = sessionOf(['backsquat']);
  for (const x of s.data[0].sets) Object.assign(x, { done: true, w: '60', r: '5' });
  const r = fitSession(s, fitCtx(person()), { ...none, pain: ['knee'] }, null, 0);
  assert.ok(r.data.length >= 1 && r.data[r.exIdx]);
});

test('별난 손놀림 — 끝낸 세트가 사라지거나 같은 종목이 두 칸 되지 않는다(정해 둔 씨앗 600판)', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const plans = ([1, 2, 3] as const).flatMap((level) => (['gym', 'home'] as const).map((env) => {
    const p = person({ level, env, days: 4, equip: env === 'home' ? ['db'] : undefined } as Partial<UserProfile>);
    return { ctx: fitCtx(p), days: buildLocalPlan(p).days, level };
  }));
  const doneIn = (s: FitSession) => s.data.reduce((a, d) => a + d.sets.filter((x) => x.done).length, 0);
  for (let g = 0; g < 600; g++) {
    const { ctx, days, level } = pick(plans);
    let s = sessionOf(pick(days).ids, level);
    let t: Today = none;
    for (let k = 0; k < 20; k++) {
      const before = doneIn(s);
      const cur = s.data[s.exIdx];
      const op = pick(['done', 'done', 'fit', 'fit', 'swap', 'add', 'goto'] as const);
      const at = (f: (d: ExerciseSession) => ExerciseSession) => s.data.map((d, i) => (i === s.exIdx ? f(d) : d));
      if (op === 'done') {
        const i = cur.sets.findIndex((x) => !x.done);
        s = { ...s, data: at((d) => ({ ...d, sets: d.sets.map((x, j) => (j === i ? { w: '40', r: '10', done: true } : x)) })) };
      } else if (op === 'fit') {
        t = pick([none, { ...t, pain: JOINTS.filter(() => rnd() < 0.3) }, { ...t, mins: pick([null, 10, 20, 40]) }, { ...t, light: !t.light }]);
        s = fitSession(s, ctx, t, t.mins == null ? null : t.mins * 60_000, 0);
      } else if (op === 'swap') {
        const to = pick(EX.filter((e) => e.part === exById(cur.id)!.part)).id;
        if (!s.data.some((d) => d.id === to) && !cur.sets.some((x) => x.done)) s = withData(s, at((d) => ({ id: to, sets: d.sets.map(blank) })));
      } else if (op === 'add') s = withData(s, at((d) => ({ ...d, sets: [...d.sets, blank()] })));
      else s = { ...s, exIdx: Math.floor(rnd() * s.data.length) };
      const ids = s.data.map((d) => d.id);
      assert.ok(doneIn(s) >= before, `판 ${g} ${op}: 끝낸 세트 ${before} → ${doneIn(s)}`);
      assert.equal(new Set(ids).size, ids.length, `판 ${g} ${op}: ${ids}`);
      assert.ok(s.data[s.exIdx] && s.data.every((d) => d.sets.length > 0), `판 ${g} ${op}`);
    }
  }
});

test('거의 다 걸리는 날이면 덜 걸리는 날을 알려 준다 — 모든 날이 걸리면 말하지 않는다', () => {
  const days = [{ ids: LEG }, { ids: CHEST }, { ids: [] }];
  assert.equal(betterDay(days, 0, ['knee']), 1);
  assert.equal(betterDay(days, 1, ['knee']), -1);
  assert.equal(betterDay(days, 0, []), -1);
  assert.equal(betterDay([{ ids: LEG }], 0, ['knee']), -1);
});

test('종목 고르기 순서 — 같은 움직임이 위, 아픈 곳에 힘이 실리거나 내 기구로 못 하는 것은 맨 뒤(빠지지는 않는다)', () => {
  const chest = EX.filter((e) => e.part === 'chest' && e.id !== 'bench');
  const gym = { kit: kitOf({ env: 'gym' }) };
  const plain = pickOrder(chest, 'bench', gym, []);
  assert.equal(plain.length, chest.length);
  assert.ok(isBig(plain[0].id));
  const sore = pickOrder(chest, 'bench', gym, ['shoulder']).map((e) => hurts(e.id, ['shoulder']));
  assert.equal(sore.indexOf(true) === -1 || sore.lastIndexOf(false) < sore.indexOf(true), true);
  const bare = { kit: kitOf({ env: 'home', equip: [] }) };
  const can = pickOrder(chest, null, bare, []).map((e) => canDo(e.id, bare.kit));
  assert.ok(can.lastIndexOf(true) < can.indexOf(false));
});

test('권장 휴식은 수준도 본다 — 입문은 어떤 종목이든 2분을 넘지 않고, 중급 · 상급은 그대로', () => {
  for (const e of EX) {
    assert.ok(recRest(e, 1) <= 120, e.id);
    assert.equal(recRest(e, 1), Math.min(120, recRest(e)));
    assert.equal(recRest(e, 2), recRest(e));
    assert.equal(recRest(e, 3), recRest(e));
    for (const lv of [1, 2, 3] as const) assert.equal(prescription(e, lv).rest, recRest(e, lv));
  }
  assert.ok(EX.some((e) => recRest(e) > 120), '중급 큰 종목은 2분보다 길게 쉰다');
});

test("'짧게 20분'은 어느 수준이든 20분 안에 끝난다 — 종목을 하나라도 바꾸면 그 약속은 풀린다", () => {
  const ids = routineById('f-short')!.days[0].exIds;
  assert.equal(capMinutesOf(ids), 20);
  for (const lv of [1, 2, 3] as const) assert.ok(dayMinutes(ids, lv) <= 20, `lv${lv}`);
  const r = fitToday(itemsOf(ids), fitCtx(person()), { pain: [], leftSec: 20 * 60 });
  assert.equal(r.items.length, 4, '네 동작은 다 남는다');
  assert.equal(capMinutesOf([...ids, 'crunch']), null);
});

test('무릎이 아프다고 골라 두면 유산소도 경사를 낮춘 판을 권한다', () => {
  const p = person({ goal: 'cut', strategy: 'cut_fast' } as Partial<UserProfile>);
  assert.equal(cardioRec(p)?.routine.id, 'cardio_stair_interval');
  for (const j of ['knee', 'ankle', 'hip', 'back'] as const) assert.equal(cardioRec(p, null, [j])?.routine.id, 'cardio_incline_easy', j);
  assert.equal(cardioRec(p, null, ['wrist'])?.routine.id, 'cardio_stair_interval');
});

test('늘 40분뿐인 사람 — 운동 두 번을 잇달아 같은 시간으로 하면 끌 때까지 이어진다', () => {
  const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
  // 하루: 고른 값들(순서대로, null = 그대로)을 누르고 운동을 끝낸다. 빈 배열 = 안 고르고 운동
  const run = (days: (number | null)[][], from: unknown = undefined, first = 1) => days.reduce((c: unknown, picks, i) => {
    const d = day(first + i * 2);
    return afterWorkout(picks.reduce((x: unknown, m) => withCare(x, { mins: m }, d), c), d);
  }, from);
  const next = (c: unknown) => todayOf(c, day(28)).mins;
  assert.equal(next(run([[40]])), null, '한 번은 그날만');
  assert.equal(next(run([[40], [40]])), 40, '두 번이면 이어진다');
  assert.equal(next(run([[40], [40], [], []])), 40, '그다음부터는 안 골라도');
  assert.equal(next(run([[40], [30]])), null);
  assert.equal(next(run([[40], [], [40]])), null, '시간을 안 정한 운동이 끼면 끊긴다');
  assert.equal(next(run([[40], [30, 40]])), 40, '그날 마지막에 고른 값으로 견준다');
  assert.equal(next(run([[40], [40, 30]])), null, '눌렀다가 바꾼 40 은 세지 않는다');
  assert.equal(next(run([[40], [40], [30]])), 40, '하루만 30 이면 다음엔 다시 40');
  assert.equal(next(run([[40], [40], [30], [30]])), 30, '30 이 두 번이면 30 으로');
  assert.equal(next(run([[40], [40], [null]])), null, "'그대로'를 누르면 꺼진다");
  assert.equal(next(run([[40], [40], [null], [40]])), null, '끈 뒤에는 처음부터');
  // 끝내지 않은 운동 · 같은 날 두 번 · 오래전에 고른 것은 세지 않는다
  assert.equal(next(withCare(run([[40]]), { mins: 40 }, day(3))), null);
  assert.equal(next(afterWorkout(withCare(run([[40]]), { mins: 40 }, day(1)), day(1))), null);
  assert.equal(next(run([[40]], run([[40]]), 20)), null);
  const late = withCare(run([[40]]), { mins: 40, light: true }, day(3));
  assert.deepEqual(todayOf(afterWorkout(late, day(3)), day(4)), { pain: [], light: false, mins: 40 });
  // 두 번째로 고르는 순간 '끌 때까지 이어진다'고 알려 준다
  assert.equal(staysOn(run([[40]]), 40, day(3)), true);
  assert.equal(staysOn(run([[40]]), 30, day(3)), false);
  assert.equal(staysOn(run([[40]]), 40, day(1)), false);
  assert.equal(staysOn(undefined, 40, day(1)), false);
  // 아픈 곳은 그대로, 망가진 저장본은 그 칸만 버린다
  assert.deepEqual(afterWorkout(withCare(undefined, { pain: ['knee'], mins: 40 }, day(1)), day(1)).pain, ['knee']);
  assert.deepEqual(normCare({ pain: [], asks: [{ m: 'x', on: day(1) }, null, 3], always: 'y' }), { pain: [] });
});

test('화면 연결 — 끝낸 운동은 시작한 날 것으로 정리한다', () => {
  const store = readFileSync('src/stores/appStore.ts', 'utf8');
  assert.match(store, /closeSession: \(prIds\) => set\(\(st\) => \(\{ session: null, lastDone: st\.session\?\.finishingAt \? \{ \.\.\.st\.session, prIds \} : st\.lastDone, care: afterWorkout\(st\.care, careDay\(st\.session\?\.startedAt\), localDate\(new Date\(st\.session\?\.startedAt/);
  // 운동을 시작하는 다른 길(루틴 하루 화면 · 부위 집중 '지금 한 번만')도 무엇이 걸려 있는지 보여 준다
  for (const f of ['app/routine/[routineId]/[dayId].tsx', 'src/components/FocusActions.tsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /start(Session|Custom)\(/);
    assert.match(src, /session \? null : <TodayTune quiet ids=/, f);
  }
  // 늘 40분이라 2세트로 줄여 하는 종목도 무게 제안을 받는다
  assert.match(readFileSync('src/components/SessionPlayer.tsx', 'utf8'), /session\.fit\?\.mins != null \? Math\.min\(rx\.sets, cur\.sets\.length\) : rx\.sets/);
  assert.match(readFileSync('src/components/TodaySheet.tsx', 'utf8'), /!session && staysOn\(care, chosen, careDay\(\)\)/);
});

test("밤 11시 55분에 고르고 0시 20분에 시작 — 운동 조절의 '오늘'은 새벽 4시에 바뀐다", () => {
  const at = (h: number, m: number, d = 25) => new Date(2026, 11, d, h, m).getTime();
  assert.equal(careDay(at(23, 55)), '2026-12-25');
  assert.equal(careDay(at(0, 20, 26)), '2026-12-25');
  assert.equal(careDay(at(3, 59, 26)), '2026-12-25');
  assert.equal(careDay(at(4, 0, 26)), '2026-12-26');
  assert.equal(careDay(at(2, 0, 1)), '2026-11-30');
  const c = withCare(undefined, { mins: 40, light: true }, careDay(at(23, 55)));
  assert.deepEqual(todayOf(c, careDay(at(0, 20, 26))), { pain: [], light: true, mins: 40 });
  assert.deepEqual(todayOf(c, careDay(at(9, 0, 26))), none);
  // 화면 · 저장이 달력 날짜로 섞어 읽지 않는다
  for (const f of ['src/components/TodaySheet.tsx', 'src/components/CoachTune.tsx']) assert.doesNotMatch(readFileSync(f, 'utf8'), /localDate/, f);
  assert.doesNotMatch(readFileSync('src/stores/appStore.ts', 'utf8'), /(todayOf|withCare)\([^)]*localDate/);
});

test('가볍게 한 날의 낮춘 무게가 다음 운동의 기본값이 되지 않는다', () => {
  const log = (date: string, w: number, id = 'bench') => ({ date, dayIdx: 0, exercises: [{ id, sets: 2, volume: 0, detail: [{ w, r: 10 }, { w, r: 10 }] }] }) as never;
  const logs = [log('2026-12-24', 50), log('2026-12-21', 60), log('2026-12-24', 20, 'dbfly')];
  // 24일에 가볍게 → 끝냄
  const c = afterWorkout(withCare(undefined, { light: true }, '2026-12-24'), '2026-12-24');
  assert.deepEqual(lightDaysOf(c), ['2026-12-24']);
  assert.equal(todayOf(c, '2026-12-24').light, false);
  assert.equal(lastSetsOf(logs, 'bench', lightDaysOf(c))?.detail[0].w, 60);
  assert.equal(lastSetsOf(logs, 'bench')?.detail[0].w, 50);
  assert.equal(lastSetsOf(logs, 'dbfly', lightDaysOf(c))?.detail[0].w, 20, '그날 기록밖에 없으면 그것이라도');
  assert.equal(lastSetsOf(logs, 'squat', lightDaysOf(c)), null);
  // 평소대로 한 날은 적지 않는다 · 자정을 넘겨도 기록에 적힌 날짜로 · 최근 여덟 번만 · 깨진 값은 버린다
  assert.deepEqual(lightDaysOf(afterWorkout(undefined, '2026-12-24')), []);
  assert.deepEqual(lightDaysOf(afterWorkout(withCare(undefined, { light: true }, '2026-12-24'), '2026-12-24', '2026-12-25')), ['2026-12-25']);
  let many: unknown;
  for (let i = 1; i <= 12; i++) { const d = `2026-12-${String(i).padStart(2, '0')}`; many = afterWorkout(withCare(many, { light: true }, d), d); }
  assert.deepEqual([lightDaysOf(many).length, lightDaysOf(many)[7]], [8, '2026-12-12']);
  assert.deepEqual(lightDaysOf({ pain: [], lightDays: 'x' }), []);
  assert.deepEqual(lightDaysOf({ pain: [], lightDays: [3, '2026-12-01', null] }), ['2026-12-01']);
  assert.match(readFileSync('src/components/SessionPlayer.tsx', 'utf8'), /lastSetsOf\(logs, cur\.id, lightDaysOf\(care\)\)/);
});

test('앱을 켜 둔 채 날이 바뀌어도(오프라인에서도) 어제 고른 것이 화면에 남지 않는다', () => {
  const sheet = readFileSync('src/components/TodaySheet.tsx', 'utf8');
  assert.match(sheet, /const day = useCareDay\(\);/);
  assert.match(sheet, /todayOf\(care, useCareDay\(\)\)/);
  assert.match(readFileSync('src/components/CoachTune.tsx', 'utf8'), /const today = useCareDay\(\);/);
  const hook = readFileSync('src/hooks/useCareDay.ts', 'utf8');
  assert.match(hook, /AppState\.addEventListener\('change'/);
  assert.match(hook, /sub\.remove\(\);\s+clearInterval\(iv\);/);
});

test('끝내기를 잊고 간 운동 — 앱이 대신 저장할 때도 가볍게 한 날이 남고, 앱을 안 꺼도 다음 날엔 닫힌다', () => {
  const store = readFileSync('src/stores/appStore.ts', 'utf8');
  const prune = store.slice(store.indexOf('pruneSession: () => {'), store.indexOf('queuePending: (log)'));
  assert.match(prune, /care: afterWorkout\(st\.care, careDay\(s\.startedAt\), log\.date\)/);
  const resume = readFileSync('src/services/session.ts', 'utf8');
  const fn = resume.slice(resume.indexOf('export function resumeSession'), resume.indexOf('function syncWaitlist'));
  // 밀린 기록을 올리기 전에 — 방금 닫은 운동도 같이 올라간다
  assert.ok(fn.indexOf('pruneSession()') > 0 && fn.indexOf('pruneSession()') < fn.indexOf('flushPendingLogs('));
});
