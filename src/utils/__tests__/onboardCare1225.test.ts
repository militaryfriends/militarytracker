/**
 * 온보딩의 아픈 곳 · 한 번에 쓸 수 있는 시간(12/25 대표: "온보딩에 아픈 부위가 있는지 운동시간은 어느정도 여유가 있는지 이것도 물어봐서 전부 연동").
 * 새 저장 칸 없이 운동 조절이 쓰는 자리(appStore.care)에 넣는다 — 그래서 홈 · 운동 탭 · 운동 화면이 온보딩 직후부터 같은 값을 읽는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exById } from '../../data/exercises';
import { JOINTS, hurts, type Joint } from '../../data/joints';
import type { UserProfile } from '../../types';
import { asksTime, flowPath } from '../../components/onboard/flowPath';
import { buildLocalPlan } from '../planner';
import {
  MINUTES, afterWorkout, baseItems, fitCtx, fitToday, focusFits, healedOf, isOn, minsFor, normCare, onboardCare, painChanges, staysOn, todayOf, withCare,
} from '../todayFit';
import { todayWords } from '../tunePlan';
import { coachToday } from '../coachToday';

const person = (p: Partial<UserProfile> = {}): UserProfile => ({
  sex: 'male', age: '28', height: '175', weight: '72', goal: 'muscle', days: 3, level: 1, food: 'self', allergy: '', env: 'gym', ...p,
} as UserProfile);

test('질문 순서 — 아픈 곳은 처음 가입 때만, 주 운동 일수 바로 뒤 · 신경 쓰이는 부위보다 앞', () => {
  const first = flowPath('first', false);
  assert.deepEqual(first, ['basic', 'body', 'level', 'place', 'equip', 'days', 'pain', 'food', 'focus', 'tone']);
  assert.equal(flowPath('first', true)[0], 'health');
  // 늘어난 단계는 하나뿐이다(시간은 주 운동 일수 질문 안에서 같이 묻는다)
  assert.equal(first.length, flowPath('redo', false).length + 2, '처음 가입 = 다시 계산 + 아픈 곳 + 코치 말투');
  for (const mode of ['redo', 'restart'] as const) {
    assert.ok(!flowPath(mode, false).includes('pain'), `${mode}: 이미 쓰는 회원에게는 다시 묻지 않는다`);
    assert.equal(asksTime(mode), false);
  }
  assert.equal(asksTime('first'), true);
});

test('아무것도 안 고르고 넘기면 아무것도 걸리지 않는다', () => {
  const c = onboardCare(undefined, { pain: [], mins: null });
  assert.deepEqual(c, { pain: [] });
  assert.equal(isOn(todayOf(c, '2026-12-26')), false);
});

test('온보딩에서 고른 것은 그날만 살지 않는다 — 아픈 곳도 시간도 끌 때까지', () => {
  const c = onboardCare(undefined, { pain: ['shoulder', 'back'], mins: 40 });
  for (const day of ['2026-12-25', '2026-12-26', '2027-03-01']) {
    assert.deepEqual(todayOf(c, day), { pain: ['shoulder', 'back'], light: false, mins: 40 }, day);
  }
  // 운동 조절 화면에 '끌 때까지 이 시간에 맞춰요'가 뜨는 조건 그대로
  assert.equal(staysOn(c, 40, '2026-12-26'), true);
  // 운동을 끝내도(시간 · 가볍게를 정리하는 자리) 남는다
  const after = afterWorkout(c, '2026-12-26');
  assert.deepEqual(todayOf(after, '2026-12-27'), { pain: ['shoulder', 'back'], light: false, mins: 40 });
  // 홈 · 운동 탭의 한 줄
  assert.equal(todayWords(todayOf(c, '2026-12-26')), '40분 안에 · 어깨, 허리 피해서');
});

test('운동 조절에서 그대로 끄고 바꿀 수 있다', () => {
  const c = onboardCare(undefined, { pain: ['knee'], mins: 30 });
  const off = withCare(c, { mins: null, pain: [] }, '2026-12-30');
  assert.deepEqual(todayOf(off, '2026-12-31'), { pain: [], light: false, mins: null });
  // 끈 곳은 2주 동안 '나은 곳'으로 — 운동 조절에서 끌 때와 똑같이
  assert.deepEqual(healedOf(off, '2026-12-31'), ['knee']);
  // 다른 시간으로 바꾸면 그날은 그 시간, 다음 날은 다시 온보딩에서 고른 시간
  const other = withCare(c, { mins: 20 }, '2026-12-30');
  assert.equal(todayOf(other, '2026-12-30').mins, 20);
  assert.equal(todayOf(other, '2026-12-31').mins, 30);
});

test('모양이 깨진 값은 넣지 않는다 · 저장본을 다듬어도 그대로다', () => {
  const c = onboardCare({ pain: ['wrist'], lightOn: '2026-12-25', mins: 20, minsOn: '2026-12-25', asks: [{ m: 20, on: '2026-12-25' }], healed: [{ j: 'knee', at: '2026-12-20' }] },
    { pain: ['knee', 'nope' as Joint, 'knee'], mins: 9999 });
  assert.deepEqual(c.pain, ['knee']);
  assert.equal(c.always, undefined);
  assert.equal(c.mins, undefined);
  assert.equal(c.asks, undefined);
  // 다시 아프다고 고른 곳은 '나은 곳'에서 빠진다
  assert.equal(c.healed, undefined);
  const ok = onboardCare(undefined, { pain: [...JOINTS].reverse(), mins: 50 });
  assert.deepEqual(ok.pain, [...JOINTS], '아픈 곳은 늘 같은 순서로');
  assert.deepEqual(normCare(JSON.parse(JSON.stringify(ok))), ok);
});

test('고를 수 있는 시간은 운동 조절과 같은 값이다', () => {
  const src = readFileSync('src/components/onboard/questionSteps.tsx', 'utf8');
  assert.match(src, /const ONBOARD_MINUTES: readonly number\[\] = MINUTES\.filter\(\(m\) => m <= 40\)/, '온보딩 시간 칸은 todayFit.MINUTES 에서 고른다');
  assert.match(src, /\.\.\.ONBOARD_MINUTES\.map\(\(m\) => \(\{ value: String\(m\)/);
  assert.deepEqual(MINUTES.filter((m) => m <= 40).sort((a, b) => b - a), [40, 30, 20]);
  assert.match(src, /onMins\(v === '0' \? null : Number\(v\)\)/, "'넉넉'은 시간을 걸지 않는다");
  for (const m of MINUTES) assert.equal(onboardCare(undefined, { pain: [], mins: m }).always, m);
});

test('온보딩 직후의 루틴 — 아픈 곳에 부담이 큰 종목은 어느 날에도 남지 않고, 고른 시간 안에 든다', () => {
  for (const env of ['gym', 'home'] as const) for (const level of [1, 2, 3] as const) for (const days of [2, 3, 5] as const) {
    const p = person({ env, level, days });
    const plan = buildLocalPlan(p);
    const ctx = fitCtx(p);
    for (const pain of [['shoulder'], ['back'], ['knee'], ['shoulder', 'back']] as Joint[][]) for (const mins of [null, 30]) {
      const today = todayOf(onboardCare(undefined, { pain, mins }), '2026-12-26');
      for (const d of plan.days) {
        const cap = minsFor(d.ids, today.mins);
        const r = fitToday(baseItems(d.ids, ctx.level), ctx, { pain: today.pain, light: today.light, leftSec: cap != null ? cap * 60 : null });
        const tag = `${env} lv${level} ${days}일 ${pain.join('+')} ${mins ?? '넉넉'} · ${d.name}`;
        assert.ok(r.items.every((x) => !hurts(x.id, pain)), `${tag}: 부담 큰 종목이 남았다 ${r.items.map((x) => x.id).join(',')}`);
        assert.ok(r.items.every((x) => !!exById(x.id)), tag);
        if (mins != null && r.items.length > 1) assert.ok(r.sec <= mins * 60, `${tag}: ${Math.round(r.sec / 60)}분`);
      }
    }
  }
});

test('끝 화면의 한 줄 — 바뀌는 종목 수는 날마다 실제로 바뀌는 것과 같다', () => {
  const p = person({ days: 5, level: 2 });
  const plan = buildLocalPlan(p);
  const ctx = fitCtx(p);
  assert.deepEqual(painChanges(plan.days, ctx, []), { swapped: 0, dropped: 0 });
  for (const pain of [['shoulder'], ['back'], ['knee', 'wrist']] as Joint[][]) {
    const hit = new Set(plan.days.flatMap((d) => d.ids).filter((id) => hurts(id, pain)));
    const ch = painChanges(plan.days, ctx, pain);
    assert.equal(ch.swapped + ch.dropped, hit.size, `${pain.join('+')}: 걸리는 종목 ${hit.size}개`);
    assert.ok(hit.size > 0, `${pain.join('+')}: 주 5일 헬스장 루틴에 걸리는 종목이 하나는 있다`);
  }
});

test('아픈 곳 · 시간은 서버 프로필에 넣지 않는다(기기에만) — AI 코치로도 보내지 않는다', () => {
  const flow = readFileSync('src/components/onboard/OnboardFlow.tsx', 'utf8');
  // 마지막 질문을 넘길 때, 아픈 곳을 물은 흐름(처음 가입)에서만 운동 조절 자리로 옮긴다
  assert.equal(flow.split('applyOnboard(').length - 1, 1, '옮기는 곳은 한 군데');
  assert.match(flow, /if \(idx === path\.length - 1\) \{[\s\S]{0,900}if \(path\.includes\('pain'\)\) useAppStore\.getState\(\)\.applyOnboard\(\{ pain: d\.pain, mins: withTime \? d\.mins : null \}\);/);
  // 옛 저장본(이 질문들이 없던 때)은 '며칠'부터 다시 묻는다
  assert.match(flow, /saved\.pain === undefined && was > days \? days : was/);
  assert.ok(!/setProfile\(\s*'(pain|mins)'/.test(flow), '프로필 칸에 넣지 않는다');
  const types = readFileSync('src/types/index.ts', 'utf8');
  const profile = types.slice(types.indexOf('export interface UserProfile'), types.indexOf('}', types.indexOf('export interface UserProfile')));
  assert.ok(!/\bpain\b|\bmins\b/.test(profile), 'UserProfile 에 아픈 곳 · 시간 칸이 없다');
  // 코치에는 지금처럼 '무엇으로 바꿨는지'와 시간만 간다 — 어디가 아픈지는 가지 않는다
  const p = person({ days: 5, level: 2 });
  const out = coachToday({ ids: buildLocalPlan(p).days[0].ids, today: todayOf(onboardCare(undefined, { pain: ['shoulder'], mins: 40 }), '2026-12-26'), ctx: fitCtx(p), now: 0, name: (id) => id });
  assert.ok(out && !('pain' in out));
  assert.ok(!/shoulder"|pain/.test(JSON.stringify(out)), JSON.stringify(out));
  assert.equal(out?.mins, 40);
});

test('어깨를 골라도 가슴 날은 가슴 날이다(12/25 밤 대표: "좁히고 … 어깨부담이 없는 일단 최소한으로 넣고")', () => {
  // 덜 실리는 것만 남긴다 — 머신 프레스 둘 · 플로어 프레스 · 무릎 · 인클라인 푸시업. 나머지 가슴 · 어깨 종목은 그대로 걸린다
  for (const id of ['chestpressmc', 'inclinechestpressmc', 'floorpress', 'kneepushup', 'inclinepushup']) assert.ok(!hurts(id, ['shoulder']), id);
  for (const id of ['bench', 'dbbench', 'inclinebench', 'pushup', 'widepushup', 'dipschest', 'pecdeck', 'dbfly', 'crossover', 'ohp', 'latraise', 'facepull']) assert.ok(hurts(id, ['shoulder']), id);
  const chestLeft = (p: UserProfile, pick: (name: string) => boolean) => {
    const ctx = fitCtx(p);
    const day = buildLocalPlan(p).days.find((d) => pick(d.name))!;
    const r = fitToday(baseItems(day.ids, ctx.level), ctx, { pain: ['shoulder'] });
    assert.ok(r.items.every((x) => !hurts(x.id, ['shoulder'])), `${day.name}: ${r.items.map((x) => x.id)}`);
    return r.items.filter((x) => exById(x.id)?.part === 'chest').map((x) => x.id);
  };
  // 헬스장: 가슴 날에 가슴 종목이 둘은 남는다(전에는 0 — 크런치 · 스쿼트 · 데드리프트로 채워졌다)
  assert.ok(chestLeft(person({ env: 'gym', level: 2, days: 5 }), (n) => n === '가슴').length >= 2);
  assert.ok(chestLeft(person({ env: 'gym', level: 1, days: 3 }), (n) => /푸시/.test(n)).length >= 2);
  // 맨몸뿐인 집: 무릎 푸시업 하나는 남는다(쉬운 대체 종목도 아픈 곳이 있으면 후보)
  assert.deepEqual(chestLeft(person({ env: 'home', level: 1, days: 3, equip: ['bw'] } as Partial<UserProfile>), (n) => /푸시/.test(n)), ['kneepushup']);
  // 아픈 곳이 없으면 무릎 푸시업은 여전히 저절로 들어가지 않는다
  const p = person({ env: 'home', level: 1, days: 3, equip: ['bw'] } as Partial<UserProfile>);
  for (const d of buildLocalPlan(p).days) assert.ok(!fitToday(baseItems(d.ids, 1), fitCtx(p), { pain: ['knee'] }).items.some((x) => x.id === 'kneepushup' && !d.ids.includes('kneepushup')), d.name);
  // 어깨 날은 지금처럼 다른 부위로 채운다(어깨 종목은 하나도 안 남는다)
  const gym = person({ env: 'gym', level: 2, days: 5 });
  const sh = buildLocalPlan(gym).days.find((d) => d.name === '어깨')!;
  const r = fitToday(baseItems(sh.ids, 2), fitCtx(gym), { pain: ['shoulder'] });
  assert.ok(r.items.length >= 3 && r.items.every((x) => exById(x.id)?.part !== 'shoulders'), r.items.map((x) => x.id).join());
});

test("날 소개 줄('벤치 · 인클라인 · 플라이')은 목록이 그대로일 때만 적는다", () => {
  const p = person({ env: 'gym', level: 2, days: 5 });
  const ctx = fitCtx(p);
  const chest = buildLocalPlan(p).days.find((d) => d.name === '가슴')!;
  const base = baseItems(chest.ids, ctx.level);
  // 아무것도 안 골랐을 때 · 시간만 줄였을 때 · 가볍게는 같은 종목이라 소개가 맞다
  assert.equal(focusFits(fitToday(base, ctx, { pain: [] })), true);
  assert.equal(focusFits(fitToday(base, ctx, { pain: [], leftSec: 30 * 60 })), true);
  assert.equal(focusFits(fitToday(base, ctx, { pain: [], light: true })), true);
  // 가슴 날에 무릎이 아픈 것도 걸리는 종목이 없어 그대로
  assert.equal(focusFits(fitToday(base, ctx, { pain: ['knee'] })), true);
  // 어깨가 아프면 벤치 대신 다른 종목이라 소개를 적지 않는다
  const sore = fitToday(base, ctx, { pain: ['shoulder'] });
  assert.ok(sore.swapped.length > 0);
  assert.equal(focusFits(sore), false);
  // 두 화면이 이 판정을 쓴다
  for (const f of ['app/tabs/home.tsx', 'app/tabs/plan.tsx']) assert.match(readFileSync(f, 'utf8'), /focusFits\(fit\)/, f);
});
