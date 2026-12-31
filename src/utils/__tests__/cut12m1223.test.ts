/**
 * 12/23 대표 결정 — 감량 카드는 12개월보다 짧으면 남는 달을 린매스업으로 채운다(감량 3 → 고정 3 → 린매스업 6).
 * 목표 체지방 · 감량 속도 · 고정 3개월은 그대로. 숫자는 전부 엔진 시뮬레이션.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateBodyComp, type BodyComp, type Sex } from '../bodyComp';
import {
  CUT_CARD_MONTHS, KEEP_MONTHS, MIN_CARD_MONTHS, STRATEGY, TAIL_STRATEGY, buildCards, cutCardTrack, expectedPoint, phaseNutrition, phaseSpans,
  progressPct, recalcFrom, simulateStrategy, type CardProject, type Level, type MonthPoint, type ProjectCtx,
} from '../projection';
import { calcBodyStats } from '../body';

interface Body { sex: Sex; h: number; w: number; bf?: number; level: Level; age?: number }
const BODIES: Body[] = [];
for (const sex of ['male', 'female'] as const) {
  for (const h of sex === 'male' ? [165, 175, 185] : [152, 163, 172]) {
    for (const bmi of [19, 22, 25, 28, 32, 38]) {
      for (const level of [1, 2, 3] as const) BODIES.push({ sex, h, w: Math.round(bmi * (h / 100) ** 2), level });
    }
  }
}
// 인바디로 체지방을 넣은 몸(근육형 · 마른 비만) · 성장기
BODIES.push(
  { sex: 'male', h: 175, w: 78, bf: 20, level: 1 }, { sex: 'male', h: 175, w: 95, bf: 30, level: 1 }, { sex: 'male', h: 175, w: 110, bf: 35, level: 1 },
  { sex: 'male', h: 178, w: 88, bf: 14, level: 3 }, { sex: 'male', h: 172, w: 62, bf: 24, level: 1 },
  { sex: 'female', h: 163, w: 60, bf: 28, level: 1 }, { sex: 'female', h: 163, w: 76, bf: 36, level: 1 }, { sex: 'female', h: 160, w: 52, bf: 30, level: 1 },
  { sex: 'male', h: 172, w: 85, level: 1, age: 16 }, { sex: 'female', h: 160, w: 72, level: 1, age: 16 },
);
const ctxOf = (b: Body): ProjectCtx => {
  const age = b.age ?? 30;
  const start = estimateBodyComp({ sex: b.sex, age, heightCm: b.h, weightKg: b.w, ...(b.bf ? { inbody: { bfPct: b.bf } } : {}) });
  return { sex: b.sex, age, heightCm: b.h, level: b.level, days: 4, start };
};
const tag = (b: Body, c: CardProject) => `${b.sex} ${b.h}cm ${b.w}kg ${b.bf ?? ''} Lv${b.level} ${b.age ?? ''} ${c.id}`;
const cutCards = (b: Body) => buildCards(ctxOf(b)).filter((c) => STRATEGY[c.strategy].phase === 'cut');

test('감량 카드 길이 — 감량 + 고정 + 린매스업, 12개월보다 짧은 카드는 없다', () => {
  let withTail = 0;
  for (const b of BODIES) {
    for (const c of cutCards(b)) {
      const g = c.gainMonths ?? 0;
      assert.equal(c.keepMonths, KEEP_MONTHS, tag(b, c));
      assert.equal(g, Math.max(0, CUT_CARD_MONTHS - c.cutMonths - KEEP_MONTHS), tag(b, c));
      assert.equal(c.months, c.cutMonths + c.keepMonths + g, tag(b, c));
      assert.ok(c.months >= CUT_CARD_MONTHS && c.months <= 15, `${tag(b, c)} ${c.months}개월`);
// 글의 개월 수는 실제로 빼는 달까지(12/31) — 목표에 먼저 닿으면 남는 달은 고정으로 적는다
      const cutTo = c.phases[0].phase === 'cut' ? c.phases[0].to : c.cutMonths;
      const keepTo = c.cutMonths + KEEP_MONTHS - cutTo;
      assert.equal(c.how, g > 0 ? `감량 ${cutTo}개월 → 고정 ${keepTo}개월 → 린매스업 ${g}개월` : `감량 ${cutTo}개월 → 고정 ${keepTo}개월`, tag(b, c));
      if (g > 0) withTail++;
    }
  }
  assert.ok(withTail > 40, `린매스업이 붙은 카드 ${withTail}장`);
});

test('감량 카드 트랙 — 단계 순서 · 고정 중엔 몸 그대로 · 린매스업 중엔 근육이 늘고 체지방은 조금만', () => {
  for (const b of BODIES) {
    for (const c of cutCards(b)) {
      const g = c.gainMonths ?? 0;
      const t = c.track;
      const at = c.cutMonths + c.keepMonths;
      assert.ok(t.length > c.months, tag(b, c));
      t.forEach((pt, i) => assert.equal(pt.m, i, tag(b, c)));
      // 단계: 감량 → 고정 → 린매스업 → (끝난 뒤) 고정
      const want = [
        ...(c.cutMonths ? [{ phase: 'cut', from: 1, to: c.cutMonths }] : []),
        { phase: 'keep', from: c.cutMonths + 1, to: at },
        ...(g ? [{ phase: 'gain', from: at + 1, to: c.months }] : []),
      ];
      // 감량이 일찍 끝나는 몸(하한에 먼저 닿음)은 감량 구간 안에 고정이 섞일 수 있다 — 고정 · 린매스업 구간만 정확히 본다
      const spans = phaseSpans(t, c.months);
      assert.deepEqual(spans.slice(-(g ? 2 : 1)).map((s) => ({ ...s, from: Math.max(s.from, s.phase === 'keep' ? c.cutMonths + 1 : s.from) })), want.slice(-(g ? 2 : 1)), `${tag(b, c)} ${JSON.stringify(spans)}`);
      assert.deepEqual(c.phases, spans, tag(b, c));
      for (let i = c.cutMonths; i <= at; i++) {
        assert.equal(t[i].weightKg, t[c.cutMonths].weightKg, `${tag(b, c)} 고정 ${i}`);
        assert.equal(t[i].bfPct, t[c.cutMonths].bfPct, `${tag(b, c)} 고정 ${i}`);
      }
      for (let i = at + 1; i <= c.months; i++) {
        assert.ok(t[i].nffmi >= t[i - 1].nffmi - 1e-9, `${tag(b, c)} 근육 ${i}`);
        assert.ok(t[i].weightKg >= t[i - 1].weightKg - 1e-9, `${tag(b, c)} 체중 ${i}`);
      }
      // 린매스업 6개월에 체지방률이 1.5%p 넘게 오르지 않는다(지방 적게)
      assert.ok(t[c.months].bfPct - t[at].bfPct < 1.5, `${tag(b, c)} 체지방 ${t[at].bfPct} → ${t[c.months].bfPct}`);
      // 끝난 뒤는 끝 몸 그대로 · 고정
      for (let i = c.months; i < t.length; i++) {
        assert.equal(t[i].phase, 'keep', `${tag(b, c)} 끝 뒤 ${i}`);
        assert.equal(t[i].weightKg, t[c.months].weightKg, tag(b, c));
      }
      // 카드의 예상 몸 = 끝 달의 몸
      assert.equal(c.end.weightKg, t[c.months].weightKg, tag(b, c));
      assert.equal(c.goal.bfPct, t[c.months].bfPct, tag(b, c));
      assert.equal(c.goal.nffmi, t[c.months].nffmi, tag(b, c));
    }
  }
});

test('린매스업 단계는 린매스업 카드와 같은 속도 — 같은 몸에서 시작하면 같은 트랙', () => {
  for (const b of BODIES) {
    const ctx = ctxOf(b);
    for (const c of cutCards(b)) {
      const g = c.gainMonths ?? 0;
      if (!g) continue;
      const at = c.cutMonths + c.keepMonths;
      const p = c.track[at];
      const fm = (p.weightKg * p.bfPct) / 100;
      const comp: BodyComp = { bfPct: p.bfPct, fmKg: fm, ffmKg: p.weightKg - fm, nffmi: p.nffmi, src: 'weight', accuracy: 'basic' };
      const lean = simulateStrategy(ctx.sex, ctx.heightCm, ctx.level, comp, TAIL_STRATEGY, g);
      for (let k = 0; k <= g; k++) {
        assert.ok(Math.abs(c.track[at + k].weightKg - lean[k].weightKg) < 1e-9, `${tag(b, c)} ${k}`);
        assert.ok(Math.abs(c.track[at + k].bfPct - lean[k].bfPct) < 1e-9, `${tag(b, c)} ${k}`);
      }
    }
  }
});

test('하루 칼로리 — 감량 카드의 린매스업 달은 린매스업 카드 계산, 고정 달은 유지 칼로리', () => {
  for (const b of BODIES) {
    const ctx = ctxOf(b);
    for (const c of cutCards(b)) {
      const g = c.gainMonths ?? 0;
      if (!g) continue;
      const at = c.cutMonths + c.keepMonths;
      const n = (pt: MonthPoint, s?: 'leanmass') => phaseNutrition(pt.phase, {
        sex: ctx.sex, age: ctx.age, heightCm: ctx.heightCm, weightKg: pt.weightKg, days: ctx.days, level: ctx.level, nffmi: pt.nffmi,
      }, s ?? c.strategy);
      const gain = n(c.track[at]);
      assert.equal(gain.phase, 'gain', tag(b, c));
      assert.deepEqual(gain, n(c.track[at], 'leanmass'), tag(b, c));
      assert.ok(gain.kcal >= gain.tdee - 5, `${tag(b, c)} ${gain.kcal} / ${gain.tdee}`);
      const keep = n(c.track[c.cutMonths]);
      assert.ok(Math.abs(keep.kcal - keep.tdee) <= 5, `${tag(b, c)} 고정 ${keep.kcal} / ${keep.tdee}`);
      // 프로젝트가 끝난 뒤(끝 달 이후)는 유지 칼로리 — 린매스업 칼로리가 계속 남지 않는다
      const after = n(expectedPoint(c.track, 0, c.months + 3));
      assert.ok(Math.abs(after.kcal - after.tdee) <= 5, tag(b, c));
    }
  }
});

test('식단 탭 한 줄 — 감량 프로젝트의 린매스업 달에는 "최대 감량 단계"라고 하지 않는다', () => {
  const b: Body = { sex: 'male', h: 175, w: 78, bf: 20, level: 1 };
  const ctx = ctxOf(b);
  const c = buildCards(ctx).find((x) => x.id === 'cut_fast')!;
  assert.equal(c.how, '감량 3개월 → 고정 3개월 → 린매스업 6개월');
  const profile = { sex: 'male', age: '30', height: '175', weight: '78', goal: 'cut', env: 'gym', days: 4, level: 1, food: 'self', allergy: '', equip: [] } as never;
  const at = (month: number) => calcBodyStats(profile, [], {
    status: 'active', startedAt: new Date(Date.now() - (month + 0.5) * 30.44 * 86_400_000).toISOString(), track: c.track, trackOffset: 0,
    input: { sex: 'male', age: 30, heightCm: 175, weightKg: 78, days: 4, level: 1 }, strategy: 'cut_fast', baseline: ctx.start,
  } as never)!;
  assert.match(at(1).tagline, /최대 감량/);
  assert.match(at(4).tagline, /고정/);
  assert.match(at(8).tagline, /린매스업/);
  assert.doesNotMatch(at(8).tagline, /최대 감량/);
  assert.ok(at(8).kcal > at(4).kcal, `${at(8).kcal} > ${at(4).kcal}`);
  assert.ok(at(4).kcal > at(1).kcal);
});

test('예상 진행률 — 끝 달에 100, 중간 뒷걸음은 10%p 안쪽(알려진 한계)', () => {
  // 진행률은 '끝 몸까지 남은 거리'라, 감량이 끝 몸의 체지방보다 조금 더 내려갔다가 린매스업에서 돌아오는 몸은
  // (남 BMI 22 근처, 216장 중 9장) 감량 2~3개월째 숫자가 5~9%p 내려간다. 판정(예상 대 실측)은 같은 자로 재서 영향이 없다
  for (const b of BODIES) {
    const ctx = ctxOf(b);
    for (const c of cutCards(b)) {
      if (!c.fit.ok && c.fit.block) continue;
      const base = { bfPct: ctx.start.bfPct, nffmi: ctx.start.nffmi };
      let prev = -1;
      for (let m = 0; m <= c.months; m++) {
        const p = progressPct(ctx.sex, base, c.track[m], c.goal);
        assert.ok(p >= prev - 10, `${tag(b, c)} ${m}개월 ${prev.toFixed(1)} → ${p.toFixed(1)}`);
        prev = Math.max(prev, p);
      }
      assert.ok(progressPct(ctx.sex, base, c.track[c.months], c.goal) > 99.9, tag(b, c));
    }
  }
});

test('증량 카드 · 예전 계산은 그대로 — 린매스업 · 벌크업 카드에는 붙는 단계가 없다', () => {
  for (const b of BODIES) {
    for (const c of buildCards(ctxOf(b)).filter((x) => STRATEGY[x.strategy].phase === 'gain')) {
      assert.equal(c.gainMonths ?? 0, 0, tag(b, c));
      assert.equal(c.cutMonths, 0);
      assert.equal(c.how, STRATEGY[c.strategy].how);
      assert.ok(c.months >= MIN_CARD_MONTHS && c.months <= 12, tag(b, c));
      assert.ok(c.track.every((pt) => pt.phase === 'gain'), tag(b, c));
    }
  }
});

test('cutCardTrack — 감량만 · 고정만 · 린매스업까지, 길이와 단계', () => {
  const ctx = ctxOf({ sex: 'male', h: 175, w: 95, bf: 30, level: 1 });
  const raw = simulateStrategy(ctx.sex, ctx.heightCm, ctx.level, ctx.start, 'cut_fast', 18, 13);
  const a = cutCardTrack(ctx.sex, ctx.heightCm, ctx.level, raw, 6, 3, 0);
  assert.equal(a.length, raw.length);
  assert.deepEqual(phaseSpans(a, 9).map((s) => s.phase), ['cut', 'keep']);
  const c = cutCardTrack(ctx.sex, ctx.heightCm, ctx.level, raw, 6, 3, 3);
  assert.deepEqual(phaseSpans(c, 12), [{ phase: 'cut', from: 1, to: 6 }, { phase: 'keep', from: 7, to: 9 }, { phase: 'gain', from: 10, to: 12 }]);
  assert.equal(c[12].phase, 'keep');
  // 한 점짜리(지금 몸)에서 고정 2 → 린매스업 4
  const one = cutCardTrack(ctx.sex, ctx.heightCm, ctx.level, [raw[6]], 0, 2, 4);
  assert.equal(one.length, 7);
  assert.deepEqual(phaseSpans(one, 6), [{ phase: 'keep', from: 1, to: 2 }, { phase: 'gain', from: 3, to: 6 }]);
  assert.ok(one[6].nffmi > one[0].nffmi);
});

test('다시 계산(두 번 연속 뒤처짐) — 남은 계획을 같은 순서로 잇는다, 예전 카드는 예전 그대로', () => {
  const ctx = ctxOf({ sex: 'male', h: 175, w: 78, bf: 20, level: 1 });
  const c = buildCards(ctx).find((x) => x.id === 'cut_fast')!;
  assert.equal(c.months, 12);
  const plan = { track: c.track, offset: 0 };
  const compAt = (pt: MonthPoint, addKg = 0): BodyComp => {
    const fm = (pt.weightKg * pt.bfPct) / 100 + addKg;
    const ffm = pt.weightKg * (1 - pt.bfPct / 100);
    return { bfPct: (fm / (fm + ffm)) * 100, fmKg: fm, ffmKg: ffm, nffmi: pt.nffmi, src: 'weight', accuracy: 'basic' };
  };
  // 감량 2개월째인데 2kg 덜 빠졌다 → 감량을 더 하고, 고정 3 · 린매스업 6 은 그대로 뒤에 붙는다
  const cut = recalcFrom(ctx.sex, ctx.heightCm, ctx.level, compAt(c.track[2], 2), c.goal, 2, c.months, c.strategy, plan);
  const spansCut = phaseSpans(cut.sim.track, cut.sim.reachedAt!);
  assert.deepEqual(spansCut.map((s) => s.phase), ['cut', 'keep', 'gain']);
  assert.equal(spansCut[1].to - spansCut[1].from + 1, 3);
  assert.equal(spansCut[2].to - spansCut[2].from + 1, 6);
  assert.equal(cut.months, 2 + cut.sim.reachedAt!);
  assert.ok(cut.delayMonths >= 0 && cut.delayMonths <= 3, `늦어진 달 ${cut.delayMonths}`);
  // 고정 2개월째(5개월 차) → 남은 고정 1 → 린매스업 6
  const keep = recalcFrom(ctx.sex, ctx.heightCm, ctx.level, compAt(c.track[5], 1), c.goal, 5, c.months, c.strategy, plan);
  assert.deepEqual(phaseSpans(keep.sim.track, keep.sim.reachedAt!), [{ phase: 'keep', from: 1, to: 1 }, { phase: 'gain', from: 2, to: 7 }]);
  assert.equal(keep.months, 12);
  // 린매스업 중(8개월 차) → 끝 몸의 근육까지 린매스업만
  const gain = recalcFrom(ctx.sex, ctx.heightCm, ctx.level, compAt(c.track[7]), c.goal, 8, c.months, c.strategy, plan);
  assert.ok(gain.sim.track.slice(0, Math.max(1, gain.sim.reachedAt ?? 1)).every((pt) => pt.phase === 'gain'));
  assert.ok(gain.months !== null && gain.months >= 12 && gain.months <= 15, `${gain.months}`);
  // 린매스업이 없는 계획(예전 카드 · 감량이 긴 카드)은 예전 계산과 같다
  const old = { track: c.track.map((pt) => (pt.phase === 'gain' ? { ...pt, phase: 'keep' as const } : pt)), offset: 0 };
  assert.deepEqual(
    recalcFrom(ctx.sex, ctx.heightCm, ctx.level, compAt(c.track[2], 2), c.goal, 2, 6, c.strategy, old),
    recalcFrom(ctx.sex, ctx.heightCm, ctx.level, compAt(c.track[2], 2), c.goal, 2, 6, c.strategy),
  );
});
