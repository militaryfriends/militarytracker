/**
 * 12/29 대표 — "모든 감량 프로젝트가 12개월임, 감량만 원하는 사람도 있을 거고 카드 내에서 조금 조정 못해?"
 * "린매스업 0.2kg 벌크업 0.2kg 동일해버리면 어떻게 해"
 * 1) 감량 카드의 '감량만'(감량 + 고정)과 '근육까지'(12개월)  2) 증량 두 카드가 같은 글자로 보이지 않는다
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeBody, type AnalysisInput } from '../bodyAnalysis';
import {
  CUT_CARD_MONTHS, CUT_MIN_BMI, KEEP_MONTHS, STRATEGIES, STRATEGY, cutSpanOf, parseStartRef, phaseSpans, recalcFrom, startRefOf,
  type CardProject, type Level,
} from '../projection';
import { goalReached, tailOf } from '../reach';

const INPUTS: AnalysisInput[] = [];
for (const sex of ['male', 'female'] as const) {
  for (const heightCm of sex === 'male' ? [160, 172, 185] : [150, 162, 174]) {
    for (const bmi of [17, 18.5, 20, 22, 24, 27, 31, 36]) {
      for (const level of [1, 2, 3] as Level[]) {
        for (const age of [16, 30, 58]) {
          INPUTS.push({ sex, age, heightCm, weightKg: Math.round(bmi * (heightCm / 100) ** 2 * 10) / 10, level, days: 4, env: 'gym', food: 'self' });
        }
      }
    }
  }
}
const isCut = (c: CardProject) => STRATEGY[c.strategy].phase === 'cut';
const tag = (i: AnalysisInput, c: CardProject) => `${i.sex} ${i.heightCm}cm ${i.weightKg}kg ${i.age}세 Lv${i.level} ${c.id}`;
const PAIRS = INPUTS.map((i) => ({ i, full: analyzeBody(i).projects, only: analyzeBody({ ...i, cutOnly: true }).projects }));

test("'감량만' — 감량 + 고정 3개월에서 끝나고, 거기까지의 길은 12개월 카드와 똑같다", () => {
  let shorter = 0;
  for (const { i, full, only } of PAIRS) {
    full.forEach((f, k) => {
      const o = only[k];
      if (!isCut(f)) { assert.deepEqual(o, f, `증량 카드는 그대로 ${tag(i, f)}`); return; }
      assert.equal(o.cutMonths, f.cutMonths, tag(i, f));
      assert.equal(o.keepMonths, KEEP_MONTHS, `고정은 빠지지 않는다 ${tag(i, f)}`);
      assert.equal(o.gainMonths, 0, tag(i, f));
      assert.equal(o.months, o.cutMonths + KEEP_MONTHS, tag(i, f));
      const cutTo = o.phases[0].phase === 'cut' ? o.phases[0].to : o.cutMonths; // 글은 실제로 빼는 달까지(12/31)
      assert.equal(o.how, `감량 ${cutTo}개월 → 고정 ${o.cutMonths + KEEP_MONTHS - cutTo}개월`, tag(i, f));
      // 첫 달 속도 · 칼로리 · 추천 · 막힘(안전 규칙)은 기간과 상관없다
      assert.equal(o.firstMonthKg, f.firstMonthKg, tag(i, f));
      assert.deepEqual(o.nutrition, f.nutrition, tag(i, f));
      assert.deepEqual(o.fit, f.fit, tag(i, f));
      assert.equal(o.recommended, f.recommended, tag(i, f));
      for (let m = 0; m <= o.months; m++) {
        // 마지막 점의 단계 이름만 다르다 — 12개월 카드는 거기서 린매스업이 시작되고, '감량만'은 고정으로 끝난다
        const { phase, ...mine } = o.track[m];
        const { phase: theirs, ...full12 } = f.track[m];
        assert.deepEqual(mine, full12, `${tag(i, f)} ${m}개월`);
        if (m < o.months) assert.equal(phase, theirs, `${tag(i, f)} ${m}개월`);
        else assert.equal(phase, 'keep', tag(i, f));
      }
      // 끝 몸 = 고정이 끝난 몸(감량 직후 체중 그대로)
      assert.equal(o.end.weightKg, o.track[o.cutMonths].weightKg, tag(i, f));
      assert.ok(!phaseSpans(o.track, o.months).some((s) => s.phase === 'gain'), `린매스업 단계가 없다 ${tag(i, f)}`);
      if (o.months < f.months) shorter++;
    });
  }
  assert.ok(shorter > 100, `짧아진 카드 ${shorter}장`);
});

test("'감량만' — 저체중으로 가는 계획 · 0개월 · 음수 기간이 없다", () => {
  for (const { i, only } of PAIRS) {
    for (const c of only.filter((x) => isCut(x) && !x.fit.block)) {
      const bmi = c.end.weightKg / (i.heightCm / 100) ** 2;
      assert.ok(bmi >= CUT_MIN_BMI - 0.05, `${tag(i, c)} 끝 BMI ${bmi.toFixed(1)}`);
      assert.ok(c.cutMonths >= 3 && c.months >= 6, `${tag(i, c)} ${c.months}개월`);
      assert.ok(c.end.weightKg <= c.track[0].weightKg + 1e-9, tag(i, c));
    }
    // 저체중 · 성장기 막힘은 '감량만'에서도 그대로
    if (i.age < 18) assert.equal(only.find((c) => c.id === 'cut_fast')!.fit.block, true, `성장기 최대 감량 ${i.weightKg}kg`);
    if (i.weightKg / (i.heightCm / 100) ** 2 < 18.5) assert.ok(only.filter(isCut).every((c) => c.fit.block), `저체중 감량 ${i.weightKg}kg`);
  }
});

test('고르기는 둘이 다른 카드에만 — 증량 · 막힌 카드 · 감량이 긴 카드에는 없다', () => {
  let shown = 0;
  for (const { i, full, only } of PAIRS) {
    full.forEach((f, k) => {
      const span = cutSpanOf(f);
      assert.deepEqual(cutSpanOf(only[k]), span, `고른 뒤에도 고르기가 남는다 ${tag(i, f)}`);
      if (!span) { assert.ok(!isCut(f) || f.fit.block || only[k].months === f.months, tag(i, f)); return; }
      shown++;
      // 단추에 적힌 개월 = 고르면 실제로 되는 개월
      assert.equal(span.only, only[k].months, tag(i, f));
      assert.equal(span.full, f.months, tag(i, f));
      assert.ok(span.only < span.full && span.full === CUT_CARD_MONTHS, tag(i, f));
    });
  }
  assert.ok(shown > 100, `고르기가 보이는 카드 ${shown}장`);
});

test("'감량만' 프로젝트 — 도착 판정 · 다시 계산에 린매스업이 끼어들지 않는다", () => {
  const i: AnalysisInput = { sex: 'male', age: 30, heightCm: 172, weightKg: 80, level: 1, days: 4, env: 'gym', food: 'self' };
  const core = analyzeBody({ ...i, cutOnly: true });
  const c = core.projects.find((x) => cutSpanOf(x))!;
  assert.ok(c, '고르기가 있는 카드');
  const p = { baseline: core.comp, goal: c.goal, input: i, end: c.end, track: c.track.slice(0, c.months + 1), trackOffset: 0, strategy: c.strategy };
  assert.equal(tailOf(p), null);
  // 12개월 트랙은 24개월까지 저장된다 — 저장된 모양 그대로도 꼬리가 없어야 한다
  assert.equal(tailOf({ ...p, track: c.track }), null);
  const last = c.track[c.months];
  const comp = { bfPct: last.bfPct, nffmi: last.nffmi, fmKg: (last.weightKg * last.bfPct) / 100, ffmKg: last.weightKg * (1 - last.bfPct / 100) };
  assert.equal(goalReached(p, comp, false, c.months), true, '끝 몸에 오면 도착');
});

test('린매스업 · 벌크업 — 카드에 보이는 체중 변화가 어떤 몸에서도 같은 글자가 아니다', () => {
  let oldSame = 0;
  for (const { i, full } of PAIRS) {
    const lean = full.find((c) => c.id === 'leanmass')!;
    const bulk = full.find((c) => c.id === 'bulk')!;
    assert.notEqual(lean.totalKg!.toFixed(1), bulk.totalKg!.toFixed(1), tag(i, lean));
    assert.ok(bulk.totalKg! > lean.totalKg!, tag(i, lean));
    assert.ok(Math.abs(lean.totalKg! - (lean.end.weightKg - lean.track[0].weightKg)) <= 0.0501, tag(i, lean));
    if (lean.firstMonthKg >= 0.2 && lean.firstMonthKg === bulk.firstMonthKg) oldSame++;
  }
  // 예전 글자('첫 달 +0.2kg')로는 같은 몸이 있었다 — 이 시험이 그 몸들을 지나간다
  assert.ok(oldSame > 0, '예전에 같던 몸이 표본에 있다');
});

test("시작할 때 보내는 이름 — '감량만'은 옛 서버가 모르는 이름, 증량에는 붙지 않는다", () => {
  for (const s of STRATEGIES) {
    assert.deepEqual(parseStartRef(startRefOf(s)), { strategy: s, cutOnly: false });
    const cut = STRATEGY[s].phase === 'cut';
    assert.equal(startRefOf(s, true), cut ? `${s}_only` : s);
    assert.deepEqual(parseStartRef(startRefOf(s, true)), { strategy: s, cutOnly: cut });
    // 12/25 에 올라간 서버의 검사와 같다 — 목록에 없으면 거절한다
    if (cut) assert.ok(!(STRATEGIES as readonly string[]).includes(startRefOf(s, true)));
  }
  for (const bad of ['', '_only', 'bulk_only', 'leanmass_only', 'cut_only_only', 'constructor', null, 3, undefined]) assert.equal(parseStartRef(bad), null, String(bad));
});

test('서버 — 물음(probe)은 구독 확인보다 먼저, 저장된 입력의 표시는 믿지 않는다', () => {
  const root = process.cwd();
  const src = readFileSync(join(root, 'functions/src/index.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const bodyProjectStart'));
  assert.ok(body.indexOf('probe === true') < body.indexOf("requirePro(req, 'body_project')"));
  assert.ok(body.indexOf('parseStartRef(raw)') > 0);
  assert.ok(!readFileSync(join(root, 'functions/src/bodyProject.ts'), 'utf8').split('export function sanitizeInput')[1].split('\n}\n')[0].includes('cutOnly'));
});

test("체크인 재계산 — '감량만'은 뒤처져도 고정 3개월이 남고, 완료 예상이 당겨지지 않는다", () => {
  let seen = 0;
  for (const { i, only } of PAIRS) {
    for (const c of only) {
      if (!isCut(c) || c.fit.block) continue;
      for (let m = 2; m < c.months; m++) {
        // 두 달 전 몸에 머물러 있는 사람
        const s = c.track[m - 2];
        if (s.bfPct <= c.goal.bfPct + 0.3) continue; // 이미 목표 체지방 — 뒤처진 몸이 아니다
        const fmKg = (s.weightKg * s.bfPct) / 100;
        const now = { bfPct: s.bfPct, fmKg, ffmKg: s.weightKg - fmKg, nffmi: s.nffmi, src: 'weight', accuracy: 'basic' } as const;
        const r = recalcFrom(i.sex, i.heightCm, i.level, now, c.goal, m, c.months, c.strategy, { track: c.track, offset: 0, cutOnly: true });
        const t = `${tag(i, c)} ${m}개월째`;
        assert.ok(r.months !== null && r.delayMonths >= 0, `당겨지지 않는다 ${t} ${r.delayMonths}`);
        const spans = phaseSpans(r.sim.track, r.sim.reachedAt!);
        const keep = spans.find((x) => x.phase === 'keep')!;
        // 고정 달에 들어섰어도 목표에 못 닿았으면 감량을 잇고 고정 3개월을 다시 붙인다. 체중 하한에 닿은 몸만 남은 고정으로 끝난다
        const n = keep.to - keep.from + 1;
        const floor = s.weightKg <= CUT_MIN_BMI * (i.heightCm / 100) ** 2 + 0.05;
        assert.ok(floor || n >= KEEP_MONTHS, `고정 ${t} ${n}`);
        assert.ok(floor || r.sim.track[r.sim.reachedAt!].bfPct <= c.goal.bfPct + 0.31, `목표에 닿고 끝난다 ${t}`);
        assert.ok(r.sim.track.every((x) => x.weightKg >= Math.min(s.weightKg, CUT_MIN_BMI * (i.heightCm / 100) ** 2) - 0.01), `체중 하한 ${t}`);
        assert.ok(!spans.some((x) => x.phase === 'gain'), `린매스업이 끼지 않는다 ${t}`);
        seen++;
      }
      // 다 끝난 뒤의 체크인은 예전 방식 그대로
      const e = c.track[c.months];
      const fmKg = (e.weightKg * e.bfPct) / 100;
      const done = { bfPct: e.bfPct, fmKg, ffmKg: e.weightKg - fmKg, nffmi: e.nffmi, src: 'weight', accuracy: 'basic' } as const;
      const args = [i.sex, i.heightCm, i.level, done, c.goal, c.months, c.months, c.strategy] as const;
      assert.deepEqual(recalcFrom(...args, { track: c.track, offset: 0, cutOnly: true }), recalcFrom(...args), tag(i, c));
    }
  }
  assert.ok(seen > 500, `${seen}`);
});
