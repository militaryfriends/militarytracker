/**
 * 7회차 B2 — 빠른 감량 기준 하나로(fastLossLimit), 식사 가이드 꼬리표 · 서브웨이 감량 치즈, 체중 고치기 · 지우기(몸8),
 * 필수 코드푸시 미루기(온9) 순수 함수 시험.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import raw from '../../data/eatGuide.json';
import { FAST_LOSS_WEEKLY, FAST_LOSS_WEEKLY_FOR_FAST_PLAN, fastLossLimit, lossPace } from '../projection';
import * as serverEngine from '../../../functions/src/engine/projection';
import { density, guideBrand, mealBudget, toItem, type EatData } from '../eatGuide';
import { applyWeightEdit, isLocalWeight, sameWeight } from '../weightEdit';
import { deferOtaOn } from '../otaDefer';
import { PHOTO_PER_DAY_OVER_BUDGET } from '../../config/entitlements';
import type { WeightRecord } from '../../types';

// ─── 1. 빠른 감량 기준 ───────────────────────────────────────────────────
test('빠른 감량 기준 — 최대 감량은 1% + 0.5%, 나머지 · 방식 없음은 1%. 앱 · 서버 엔진 사본이 같은 값', () => {
  assert.ok(Math.abs(fastLossLimit('cut_fast') - 0.015) < 1e-9);
  assert.equal(fastLossLimit('cut_fast'), FAST_LOSS_WEEKLY_FOR_FAST_PLAN);
  for (const s of ['cut', 'leanmass', 'bulk', null, undefined, 'weird']) assert.equal(fastLossLimit(s as string | null | undefined), FAST_LOSS_WEEKLY);
  for (const s of ['cut_fast', 'cut', null]) assert.equal(serverEngine.fastLossLimit(s), fastLossLimit(s));
  // lossPace 의 기준 = fastLossLimit(코치 신호도 같은 함수를 쓴다 — scripts/coach-eval/checkin-check.cjs ④)
  const a = '2026-12-01T00:00:00.000Z';
  const b = '2026-12-29T00:00:00.000Z';
  assert.equal(lossPace(100, a, 95.2, b, 'cut_fast')!.limitPct, fastLossLimit('cut_fast'));
  assert.equal(lossPace(100, a, 95.2, b, 'cut_fast')!.tooFast, false); // 주 1.2% — 최대 감량 계획 안
  assert.equal(lossPace(100, a, 95.2, b, 'cut')!.tooFast, true);
});

// ─── 2. 식사 가이드 ─────────────────────────────────────────────────────
const data = raw as unknown as EatData;
const brand = (n: string) => {
  const x = data.brands.find((y) => y.n === n);
  assert.ok(x, n);
  return { n: x.n, c: x.c, items: x.i.map(toItem) };
};

test("식사 가이드 — '열량 대비 단백질 많음'은 셋 중(가장 가볍게 빼고) 그 비율이 가장 높은 조합에만 붙는다(모든 브랜드 · 세 방향)", () => {
  for (const goal of ['cut', 'keep', 'gain'] as const) {
    for (const slot of ['아침', '점심', '저녁'] as const) {
      const bud = mealBudget(goal === 'gain' ? 2800 : goal === 'cut' ? 1800 : 2300, 140, slot, 0, goal);
      for (const raw0 of data.brands) {
        const g = guideBrand(brand(raw0.n), bud, goal);
        const top = Math.max(0, ...g.picks.filter((x) => x.tag !== 'light').map((x) => density(x)));
        for (const c of g.picks) {
          if (c.tag === 'dense') assert.ok(density(c) >= top - 1e-9, `${raw0.n} ${goal} ${slot} ${c.parts[0].it.n}`);
          // '기준 안' = 방향별 여유(eatGuide TOL: 감량 1 · 유지 1.08 · 증량 1.25) 안
          const tol = { cut: 1, keep: 1.08, gain: 1.25 }[goal];
          if (c.tag === 'fit') assert.ok(c.kcal <= bud.kcal * tol + 1e-9 || g.noProtein, `${raw0.n} ${goal} '기준 안' 인데 ${c.kcal} > ${bud.kcal}`);
        }
      }
    }
  }
});

test('서브웨이 — 감량 중엔 조합에 치즈가 없다(안내 문구도 감량판), 유지엔 치즈가 들어간다', () => {
  const b = brand('서브웨이');
  const cheese = (goal: 'cut' | 'keep') => guideBrand(b, mealBudget(goal === 'cut' ? 1800 : 2300, 140, '점심', 0, goal), goal)
    .picks.filter((c) => !/샐러드|랩/.test(c.parts[0].it.n)).some((c) => c.parts.some((p) => p.it.k === 'c'));
  assert.equal(cheese('cut'), false);
  assert.equal(cheese('keep'), true);
});

test('한솥도시락 — 단백질 정보가 없는 브랜드라 noProtein(화면 위 문구가 열량 순으로 바뀌는 조건)', () => {
  const g = guideBrand(brand('한솥도시락'), mealBudget(1800, 140, '점심', 0, 'cut'), 'cut');
  assert.equal(g.noProtein, true);
  assert.ok(g.picks.every((c) => c.tag !== 'dense' && c.tag !== 'protein'));
});

// ─── 4. 식13 ────────────────────────────────────────────────────────────
test('식13 — 비용 상한 뒤 하루 사진 장수는 서버 quota.ts COACH_OVER_BUDGET 과 같다', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('functions/src/quota.ts', 'utf8'); // npm test 는 저장소 루트에서 돈다
  const m = /COACH_OVER_BUDGET\s*=\s*(\d+)/.exec(src);
  assert.ok(m);
  assert.equal(PHOTO_PER_DAY_OVER_BUDGET, Number(m![1]));
});

// ─── 6. 몸8 체중 고치기 · 지우기 ─────────────────────────────────────────
const W = (id: string | undefined, createdAt: string, kg: number, userId = 'u1'): WeightRecord => ({ id, userId, date: createdAt.slice(0, 10), kg, createdAt });

test('몸8 — 한 건만 고치고 · 지운다(서버 id · local- · id 없는 옛 기록), 나머지는 그대로', () => {
  const ws = [W('s3', '2026-12-20T00:00:00Z', 80), W('local-2026-12-19T00:00:00Z', '2026-12-19T00:00:00Z', 81), W(undefined, '2026-12-18T00:00:00Z', 82), W('s1', '2026-12-17T00:00:00Z', 83)];
  const ed = applyWeightEdit(ws, ws[0], 79.5);
  assert.deepEqual(ed.map((w) => w.kg), [79.5, 81, 82, 83]);
  assert.equal(ed[0].createdAt, ws[0].createdAt);
  assert.equal(ed[0].date, ws[0].date);
  assert.deepEqual(applyWeightEdit(ws, ws[1], null).map((w) => w.kg), [80, 82, 83]);
  assert.deepEqual(applyWeightEdit(ws, ws[2], 70).map((w) => w.kg), [80, 81, 70, 83]);
  // 다른 사람의 같은 시각 기록은 건드리지 않는다
  assert.equal(sameWeight(W(undefined, '2026-12-18T00:00:00Z', 82, 'u2'), ws[2]), false);
  // 없는 기록이면 그대로(새 배열)
  const none = applyWeightEdit(ws, W('zz', '2026-01-01T00:00:00Z', 1), null);
  assert.deepEqual(none, ws);
  assert.notEqual(none, ws);
  assert.equal(isLocalWeight(ws[1]), true);
  assert.equal(isLocalWeight(ws[0]), false);
  assert.equal(isLocalWeight(ws[2]), true);
  // 원본 배열은 바꾸지 않는다
  assert.equal(ws[0].kg, 80);
});

// ─── 7. 온9 ─────────────────────────────────────────────────────────────
test('온9 — 첫 실행 흐름(인트로 · 가입 · 온보딩 · 첫 계산)에서는 필수 코드푸시를 미룬다', () => {
  for (const p of ['/intro', '/auth/login', '/auth/signup', '/onboard', '/project/analysis', '/project/start', '/project/new', '/subscribe',
    // 12/26 첫 계산 결과 · 목표 몸 고르기도 — 결과가 뜨는 순간 앱이 다시 켜졌다
    '/project/compare', '/project'])
    assert.equal(deferOtaOn(p), true, p);
  // 12/31 적은 것이 없는 언어 고르기 · 기능 슬라이드에서는 바로 적용한다 — 새로 깐 사람이 가입 화면부터 새 판을 보게
  for (const p of ['/language', '/welcome', '/tabs/home', '/tabs/my', '/project/checkin', '/projects', '/', '', null, '/introduction', '/authx', '/subscribed'])
    assert.equal(deferOtaOn(p as string | null), false, String(p));
});
