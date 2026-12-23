/**
 * 12/21 대표 결정 두 가지(7회차 B1).
 *  ① 만 15~17세: '최대 감량'은 추천도 선택도 불가 — 카드는 숨기지 않고 막힘(block) + 이유 한 줄. 18세부터 풀린다.
 *  ② 너무 빠른 감량: 체크인 판정 · 리포트가 칭찬하지 않는다 — 엔진 lossPace(주 1%, 최대 감량 계획은 1.5%).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateBodyComp, type Sex } from '../bodyComp';
import {
  FAST_LOSS_WEEKLY, FAST_LOSS_WEEKLY_FOR_FAST_PLAN, PACE_MIN_DAYS, STRATEGIES, STRATEGY, YOUTH_FAST_CUT_REASON,
  buildCards, lossPace, planTarget, youngForFastCut, type Level, type Strategy,
} from '../projection';
import { analyzeBody } from '../bodyAnalysis';
import { calcBodyStats } from '../body';
import { CHECKIN_MIN_GAP_DAYS } from '../../components/body/progress';
import type { UserProfile } from '../../types';

interface Body { sex: Sex; h: number; w: number; waist?: number; level: Level }
// 감량이 추천되는 몸(체지방 높음) · 중간 · 마른 몸까지 — 최대 감량이 원래 추천인 몸이 여럿 들어가야 한다
const BODIES: Body[] = [
  { sex: 'male', h: 170, w: 75, level: 1 },
  { sex: 'male', h: 170, w: 95, level: 1 },
  { sex: 'male', h: 175, w: 110, level: 1 },
  { sex: 'male', h: 180, w: 90, waist: 100, level: 2 },
  { sex: 'male', h: 172, w: 60, level: 1 },
  { sex: 'female', h: 160, w: 85, level: 1 },
  { sex: 'female', h: 165, w: 70, waist: 88, level: 1 },
  { sex: 'female', h: 158, w: 50, level: 1 },
];

const ctxOf = (b: Body, age: number) => {
  const start = estimateBodyComp({ sex: b.sex, age, heightCm: b.h, weightKg: b.w, ...(b.waist ? { waistCm: b.waist } : {}) });
  return { sex: b.sex, age, heightCm: b.h, level: b.level, days: 4, start, ...(b.waist ? { waistCm: b.waist } : {}) };
};

test('나이 경계 — 15 · 16 · 17 은 막고, 18 은 풀린다(입력한 만 나이 그대로), 모르면 막지 않는다', () => {
  for (const a of [15, 16, 17]) assert.equal(youngForFastCut(a), true, `${a}세`);
  for (const a of [18, 19, 25, 60]) assert.equal(youngForFastCut(a), false, `${a}세`);
  for (const a of [0, Number.NaN]) assert.equal(youngForFastCut(a), false);
});

test('15~17세 × 몸 8종 × 카드 4장 — 최대 감량은 막힘 + 이유, 추천은 절대 최대 감량이 아니다', () => {
  let fastRecAdult = 0;
  for (const b of BODIES) {
    for (const age of [15, 16, 17]) {
      const cards = buildCards(ctxOf(b, age));
      assert.equal(cards.length, 4);
      const fast = cards.find((c) => c.strategy === 'cut_fast')!;
      assert.ok(fast, '카드는 숨기지 않는다');
      assert.equal(fast.fit.block, true, `${b.sex} ${b.h}/${b.w} ${age}세 최대 감량 막힘`);
      assert.equal(fast.fit.ok, false);
      assert.ok(fast.fit.reason && fast.fit.reason.length > 0);
      assert.equal(fast.recommended, false);
      const rec = cards.filter((c) => c.recommended);
      assert.equal(rec.length, 1, '추천은 한 장');
      assert.notEqual(rec[0].strategy, 'cut_fast');
      assert.ok(!rec[0].fit.block, '추천 카드는 시작할 수 있어야 한다');
      // 같은 몸(체성분)에 나이만 25세로 — 근육 유지 감량 · 린매스업의 막힘은 같다, 최대 감량만 바뀐다.
      // 벌크업은 12/22 부터 성장기 + 살이 붙기 쉬운 몸(어른이면 경고만 뜨는 몸)에서 막힌다(device1222s2.test.ts)
      const adult = buildCards({ ...ctxOf(b, age), age: 25 });
      for (const s of ['cut', 'leanmass', 'bulk'] as Strategy[]) {
        const y = cards.find((c) => c.strategy === s)!;
        const o = adult.find((c) => c.strategy === s)!;
        assert.equal(y.fit.ok, o.fit.ok, `${s} ok 같음`);
        if (s === 'bulk' && !o.fit.ok && /살이 더 붙기 쉬워요/.test(o.fit.reason ?? '')) assert.equal(y.fit.block, true, '성장기 벌크업 막힘');
        else assert.equal(!!y.fit.block, !!o.fit.block, `${s} 막힘 같음`);
      }
    }
    if (buildCards(ctxOf(b, 25)).find((c) => c.recommended)?.strategy === 'cut_fast') fastRecAdult++;
  }
  assert.ok(fastRecAdult >= 2, `어른이면 최대 감량이 추천인 몸이 표본에 있어야 한다(${fastRecAdult})`);
});

test('막힌 이유 — 저체중이 아니면 성장기 문구, 저체중 근처면 원래 안전 문구가 먼저', () => {
  const fat = buildCards(ctxOf({ sex: 'male', h: 175, w: 110, level: 1 }, 16)).find((c) => c.strategy === 'cut_fast')!;
  assert.equal(fat.fit.reason, YOUTH_FAST_CUT_REASON);
  const thin = buildCards(ctxOf({ sex: 'female', h: 165, w: 50, level: 1 }, 16)).find((c) => c.strategy === 'cut_fast')!;
  assert.equal(thin.fit.block, true);
  assert.notEqual(thin.fit.reason, YOUTH_FAST_CUT_REASON);
  // 의학적 단정 · 금지어 없음
  assert.ok(!/진단|분석|스캔|보장/.test(YOUTH_FAST_CUT_REASON));
});

test('18세 생일 경계 — 17세 막힘 → 18세는 어른과 같은 카드(최대 감량 추천도 돌아온다)', () => {
  const b: Body = { sex: 'male', h: 175, w: 110, level: 1 };
  const y17 = buildCards(ctxOf(b, 17));
  const a18 = buildCards(ctxOf(b, 18));
  assert.equal(y17.find((c) => c.strategy === 'cut_fast')!.fit.block, true);
  const f18 = a18.find((c) => c.strategy === 'cut_fast')!;
  assert.ok(!f18.fit.block);
  assert.equal(a18.find((c) => c.recommended)!.strategy, 'cut_fast');
});

test('온보딩 · 다시 계산(analyzeBody) — 15~17세 추천 카드 · 목표는 최대 감량이 아니다', () => {
  for (const b of BODIES) {
    for (const age of [15, 17]) {
      const core = analyzeBody({ sex: b.sex, age, heightCm: b.h, weightKg: b.w, ...(b.waist ? { waistCm: b.waist } : {}), level: b.level, days: 4, env: 'gym', food: 'self' });
      const rec = core.projects.find((p) => p.recommended)!;
      assert.notEqual(rec.strategy, 'cut_fast');
      assert.equal(core.projects.find((p) => p.strategy === 'cut_fast')!.fit.block, true);
    }
  }
});

test('내 목표(planTarget) — 15~17세는 최대 감량 속도로 내지 않는다, 결과 카드도 막힌 최대 감량이 아니다', () => {
  for (const b of BODIES.filter((x) => x.w >= 70)) {
    for (const age of [15, 16, 17]) {
      for (const ask of [{ kg: b.w - 10 }, { months: 3 }, { kg: b.w - 15, months: 4 }]) {
        const plan = planTarget(ctxOf(b, age), ask);
        if (!plan || plan.dir !== 'cut') continue;
        assert.notEqual(plan.strategy, 'cut_fast', `${b.h}/${b.w} ${age}세 ${JSON.stringify(ask)}`);
        assert.notEqual(plan.card.strategy, 'cut_fast');
      }
    }
  }
  // 어른은 그대로 최대 감량이 나올 수 있다(바뀐 게 성장기뿐인지)
  const adult = planTarget(ctxOf({ sex: 'male', h: 175, w: 110, level: 1 }, 25), { kg: 95 });
  assert.equal(adult?.strategy, 'cut_fast');
});

test('저장된 방식이 최대 감량인 15~17세 — 식단 칼로리는 근육 유지 감량 값(저장값은 안 바꾼다), 18세는 그대로', () => {
  const base: UserProfile = {
    sex: 'male', age: '16', height: '175', weight: '100', goal: 'cut', env: 'gym', days: 4, level: 1, strategy: 'cut_fast',
  } as UserProfile;
  const young = calcBodyStats(base)!;
  const asCut = calcBodyStats({ ...base, strategy: 'cut' })!;
  assert.equal(young.kcal, asCut.kcal);
  assert.equal(base.strategy, 'cut_fast', '저장값은 그대로');
  const adult = calcBodyStats({ ...base, age: '18' })!;
  const adultCut = calcBodyStats({ ...base, age: '18', strategy: 'cut' })!;
  assert.ok(adult.kcal < adultCut.kcal, '18세는 최대 감량 칼로리(더 낮음)');
});

// ─── ② 너무 빠른 감량 ────────────────────────────────────────────────────────
const at = (d: number) => new Date(Date.UTC(2026, 11, 1, 0) + d * 86_400_000).toISOString();

test('기준 숫자는 엔진 상수에서 — 최대 감량 속도(주 1%), 최대 감량 계획은 + 근육 유지 감량 속도(0.5%), 최소 기간 = 체크인 최소 간격', () => {
  assert.equal(FAST_LOSS_WEEKLY, STRATEGY.cut_fast.cutRate);
  assert.equal(FAST_LOSS_WEEKLY, 0.01);
  assert.ok(Math.abs(FAST_LOSS_WEEKLY_FOR_FAST_PLAN - 0.015) < 1e-12);
  assert.equal(PACE_MIN_DAYS, CHECKIN_MIN_GAP_DAYS);
});

test('과제의 그 경우 — 4주에 110 → 100.5kg 은 어떤 계획이든 너무 빠르다', () => {
  // 감량 계획에서만 '너무 빠름' — 증량 계획(린매스업 · 벌크업)에서 빠진 것은 방향이 거꾸로일 뿐이라 원래 판정을 둔다(독립 검수 7회차 S2-1)
  for (const s of STRATEGIES) assert.equal(lossPace(110, at(0), 100.5, at(28), s)!.tooFast, STRATEGY[s].phase === 'cut', s);
  assert.equal(lossPace(110, at(0), 100.5, at(28), null)!.tooFast, true);
});

test('빠른 감량 사례 여러 개', () => {
  const cases: [string, number, number, number, Strategy | null, boolean][] = [
    // [이름, 직전, 지금, 일수, 계획, 너무 빠름?]
    ['최대 감량 계획 그대로(주 1%) 80 → 76.8kg · 28일', 80, 76.8, 28, 'cut_fast', false],
    ['최대 감량 계획 + 수분 1kg(주 1.3%) — 뚜렷이 넘지 않음', 80, 75.8, 28, 'cut_fast', false],
    ['최대 감량 계획 주 1.6% — 뚜렷이 넘음', 80, 74.8, 28, 'cut_fast', true],
    ['근육 유지 감량 계획에 주 1.25%(80 → 76kg)', 80, 76, 28, 'cut', true],
    ['근육 유지 감량 계획에 주 0.9%', 80, 77.1, 28, 'cut', false],
    ['린매스업인데 4주에 4kg 빠짐 — 증량 계획은 너무 빠른 감량으로 보지 않는다', 70, 66, 28, 'leanmass', false],
    ['체중이 늘었다 — 빠름 아님', 70, 72, 28, 'bulk', false],
    ['7일 만에 2kg — 21일보다 짧게 보지 않는다(주 0.83%)', 80, 78, 7, 'cut', false],
    ['56일(체크인 하나 건너뜀) 동안 110 → 100.5 — 주 1.08%, 최대 감량 계획이면 넘지 않음', 110, 100.5, 56, 'cut_fast', false],
    ['56일 동안 110 → 100.5 — 근육 유지 감량 계획이면 넘음', 110, 100.5, 56, 'cut', true],
  ];
  for (const [name, a, b, d, s, want] of cases) {
    const p = lossPace(a, at(0), b, at(d), s);
    assert.ok(p, name);
    assert.equal(p!.tooFast, want, `${name} — 주 ${(p!.weeklyPct * 100).toFixed(2)}%`);
  }
});

test('읽을 수 없는 값이면 판정하지 않는다(칭찬도 경고도 없음)', () => {
  assert.equal(lossPace(0, at(0), 70, at(28)), null);
  assert.equal(lossPace(80, '아님', 70, at(28)), null);
  assert.equal(lossPace(80, at(28), 70, at(0)), null);
  assert.equal(lossPace(80, at(0), Number.NaN, at(28)), null);
});
