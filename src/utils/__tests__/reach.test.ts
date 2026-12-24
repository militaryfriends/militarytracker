/**
 * 일찍 도착한 사람의 식단(12/24 대표 "고쳐").
 * 체크인에서 목표 몸에 닿으면(project.reachedAt — 서버 judgeCheckin 이 적는다) 달력이 아직 감량 · 증량 달이어도 '고정' 칼로리로 먹는다.
 * 앱(calcBodyStats)과 서버(functions/src/engine/reach — engine-sync 복사본)가 같은 함수(nutritionPoint)를 쓴다.
 * 예전: 화면은 "이제 이 몸을 지켜요"인데 식단 탭 · AI 식단은 감량 칼로리 그대로(12/23 실사용 검수 — 가장 큰 미해결).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cutDone, goalReached, nutritionPoint, tailOf } from '../reach';
import { updateComp } from '../bodyComp';
import { phaseNow } from '../../../functions/src/coach/signals';
import { goalReached as shownReached } from '../../components/body/progress';
import { calcBodyStats } from '../body';
import { cardioRec } from '../cardioRec';
import { analyzeBody } from '../bodyAnalysis';
import { phaseNutrition, type Strategy } from '../projection';
import type { BodyProject, UserProfile } from '../../types';

const DAY = 86_400_000;
type In = Parameters<typeof analyzeBody>[0];
const WOMAN = { sex: 'female', age: 30, heightCm: 163, weightKg: 68, days: 3, level: 1, env: 'gym', food: 'self' } as unknown as In;
const MAN = { sex: 'male', age: 27, heightCm: 176, weightKg: 62, days: 4, level: 1, env: 'gym', food: 'self' } as unknown as In;

const profileOf = (i: In): UserProfile => ({
  sex: i.sex, age: String(i.age), height: String(i.heightCm), weight: String(i.weightKg),
  goal: 'cut', env: 'gym', days: i.days, level: i.level, food: 'self', allergy: '',
}) as unknown as UserProfile;

type Card = ReturnType<typeof analyzeBody>['projects'][number] & { strategy?: Strategy };
const cardOf = (i: In, phase: 'cut' | 'gain'): Card => {
  const a = analyzeBody(i);
  // 감량 → 고정 → 린매스업 계획은 도착을 따로 본다(아래 '12개월 감량 카드' 시험) — 여기서는 한 방향 계획만
  const hit = (a.projects as Card[]).find((p) => p.fit.ok && p.track[1]?.phase === phase && !tailOf({ track: p.track, strategy: p.strategy }));
  assert.ok(hit, `${phase} 카드가 없다`);
  return hit;
};

/** 지금이 monthIndex 개월째인 진행 중 프로젝트 */
function projectAt(i: In, card: Card, monthIndex: number, extra: Partial<BodyProject> = {}): BodyProject {
  return {
    id: 'p1', status: 'active', startedAt: new Date(Date.now() - (monthIndex * 30.44 + 1) * DAY).toISOString(),
    name: card.name, months: card.months, input: i, strategy: card.strategy, track: card.track, trackOffset: 0,
    baseline: analyzeBody(i).comp, goal: card.goal, end: card.end, phases: card.phases, ...extra,
  } as unknown as BodyProject;
}

test('도착 표시가 없으면 달력 달 그대로 — 감량 달에는 감량 칼로리', () => {
  const card = cardOf(WOMAN, 'cut');
  const p = projectAt(WOMAN, card, 2);
  assert.deepEqual(nutritionPoint(p, 2), card.track[2]);
  const st = calcBodyStats(profileOf(WOMAN), [], p)!;
  assert.ok(st.kcal < st.tdee, `감량 달인데 ${st.kcal} ≥ 유지 ${st.tdee}`);
  // 화면에 쓰는 체중은 0.1kg 단위
  assert.equal(st.weightUsed, Math.round(card.track[2].weightKg * 10) / 10);
});

test('체크인에서 도착하면(reachedAt) 감량 달이어도 고정 칼로리 — 계획의 끝 체중을 지키는 양', () => {
  const card = cardOf(WOMAN, 'cut');
  const before = calcBodyStats(profileOf(WOMAN), [], projectAt(WOMAN, card, 2))!;
  const p = projectAt(WOMAN, card, 2, { reachedAt: new Date().toISOString() });
  const pt = nutritionPoint(p, 2);
  assert.equal(pt.phase, 'keep');
  assert.equal(pt.weightKg, card.track[card.months].weightKg);
  const st = calcBodyStats(profileOf(WOMAN), [], p)!;
  const want = phaseNutrition('keep', {
    sex: WOMAN.sex, age: WOMAN.age, heightCm: WOMAN.heightCm, weightKg: pt.weightKg, days: WOMAN.days, level: WOMAN.level, nffmi: pt.nffmi,
  }, card.strategy);
  assert.equal(st.kcal, want.kcal);
  // 고정은 적자가 없다 — 유지 칼로리(10kcal 단위)
  assert.equal(st.kcal, Math.round(st.tdee / 10) * 10);
  assert.ok(st.kcal > before.kcal, `도착했는데 식단이 안 올랐다: ${before.kcal} → ${st.kcal}`);
  assert.equal(st.weightUsed, Math.round(pt.weightKg * 10) / 10);
  assert.match(st.tagline, /고정/);
});

test('계획대로 가서 고정 구간에 들어간 사람과 같은 숫자 — 일찍 도착했다고 따로 계산하지 않는다', () => {
  let checked = 0;
  for (const i of [WOMAN, MAN]) {
    for (const card of (analyzeBody(i).projects as Card[]).filter((c) => c.fit.ok)) {
      const last = card.track[card.months];
      if (last.phase !== 'keep' || card.track[1].phase === 'keep' || tailOf({ track: card.track, strategy: card.strategy })) continue;
      const onPlan = calcBodyStats(profileOf(i), [], projectAt(i, card, card.months))!;
      const early = calcBodyStats(profileOf(i), [], projectAt(i, card, 1, { reachedAt: new Date().toISOString() }))!;
      assert.equal(early.kcal, onPlan.kcal, `${card.name}: 일찍 도착 ${early.kcal} · 계획대로 ${onPlan.kcal}`);
      assert.equal(early.protein, onPlan.protein);
      checked++;
    }
  }
  // 엔진 카드에 고정 구간이 하나도 없으면 위 비교가 비어 버린다 — 그때는 끝 지점을 '고정'으로 읽는지만 본다
  if (!checked) {
    const card = cardOf(WOMAN, 'cut');
    assert.equal(nutritionPoint(projectAt(WOMAN, card, 1, { reachedAt: 'x' }), 1).phase, 'keep');
  }
});

test('이미 고정 구간이면 달력 지점 그대로 — 도착 표시가 있어도 건드리지 않는다', () => {
  const keep = { m: 5, weightKg: 60, bfPct: 22, nffmi: 16, cell: 'F2M2', phase: 'keep' as const };
  const track = [
    { m: 0, weightKg: 68, bfPct: 30, nffmi: 16, cell: 'F3M2', phase: 'cut' as const },
    { m: 1, weightKg: 66, bfPct: 28, nffmi: 16, cell: 'F3M2', phase: 'cut' as const },
    keep,
    { m: 3, weightKg: 59.8, bfPct: 22, nffmi: 16, cell: 'F2M2', phase: 'keep' as const },
  ];
  assert.equal(nutritionPoint({ track, trackOffset: 0, months: 3, reachedAt: '2026-12-24T00:00:00.000Z' }, 2), keep);
  // 감량 달에 도착 — 끝 지점(3개월째)을 고정으로
  assert.deepEqual(nutritionPoint({ track, trackOffset: 0, months: 3, reachedAt: '2026-12-24T00:00:00.000Z' }, 1), { ...track[3], phase: 'keep' });
  // 재계산으로 트랙이 2개월째부터 시작해도(trackOffset) 끝 지점을 찾는다
  assert.deepEqual(nutritionPoint({ track: track.slice(1), trackOffset: 1, months: 3, reachedAt: 'x' }, 1), { ...track[3], phase: 'keep' });
  // 도착 표시가 비워졌으면(다음 체크인에서 못 미침) 다시 달력 달
  assert.equal(nutritionPoint({ track, trackOffset: 0, months: 3, reachedAt: null }, 1), track[1]);
});

test('증량 프로젝트도 같다 — 도착하면 잉여 칼로리를 빼고 지키는 양', () => {
  const card = cardOf(MAN, 'gain');
  const before = calcBodyStats(profileOf(MAN), [], projectAt(MAN, card, 2))!;
  assert.ok(before.kcal > before.tdee, `증량 달인데 ${before.kcal} ≤ 유지 ${before.tdee}`);
  const st = calcBodyStats(profileOf(MAN), [], projectAt(MAN, card, 2, { reachedAt: new Date().toISOString() }))!;
  assert.equal(st.kcal, Math.round(st.tdee / 10) * 10);
  assert.match(st.tagline, /고정/);
});

test('유산소 추천("내 감량 계획엔 주 3~4회")은 도착하면 사라진다', () => {
  const card = cardOf(WOMAN, 'cut');
  const prof = { ...profileOf(WOMAN), strategy: card.strategy } as UserProfile;
  assert.ok(cardioRec(prof, projectAt(WOMAN, card, 2)), '감량 중인데 유산소 추천이 없다');
  assert.equal(cardioRec(prof, projectAt(WOMAN, card, 2, { reachedAt: new Date().toISOString() })), null);
});

test('화면의 도착 판정과 서버 판정은 같은 함수다', () => {
  assert.equal(shownReached, goalReached);
  // 복사 목록에 들어 있어야 npm test(engine-sync --check)가 서버 복사본을 지킨다(테스트는 저장소 루트에서 돈다)
  assert.match(readFileSync('scripts/engine-sync.mjs', 'utf8'), /'src\/utils\/reach\.ts'/);
  const server = readFileSync('functions/src/index.ts', 'utf8');
  // 판정할 때 프로젝트에 도착 표시를 적고(못 미치면 비우고), 식단 · 플랜 머리말 · 리포트의 '현재 단계'가 그 표시를 읽는다
  assert.match(server, /const reached = goalReached\(pj, comp, inbodyBf !== undefined, monthIndex\);/);
  assert.match(server, /pUpdate\.cutDoneAt = cutDone\(pj, comp, inbodyBf !== undefined, monthIndex\) \? \(pj\.cutDoneAt \?\? now\) : null/);
  assert.match(server, /reachedAt: reached \? \(pj\.reachedAt \?\? now\) : null/);
  assert.equal(server.match(/nutritionPoint\(pj, /g)?.length, 3);
  assert.doesNotMatch(server, /expectedPoint\(pj\.track, pj\.trackOffset, month\)/);
});

// ─── 12개월 감량 카드(감량 → 고정 → 린매스업) ───────────────────────────────
const tailCards = [WOMAN, MAN, { ...MAN, weightKg: 95, inbody: { bfPct: 30 } } as unknown as In, { ...WOMAN, heightCm: 158, weightKg: 82 } as unknown as In]
  .flatMap((i) => (analyzeBody(i).projects as Card[]).filter((c) => c.fit.ok && tailOf({ track: c.track, strategy: c.strategy })).map((c) => ({ i, c, tail: tailOf({ track: c.track, strategy: c.strategy })! })));

test('12개월 감량 카드 — 계획대로 가면 감량이 끝날 때 감량 목표, 린매스업 막바지에 도착(그 전에는 도착이 아니다)', () => {
  assert.ok(tailCards.length >= 2, `린매스업이 붙은 카드 ${tailCards.length}장`);
  for (const { i, c, tail } of tailCards) {
    const p = projectAt(i, c, 0);
    let comp = p.baseline;
    let cut = -1, end = -1;
    for (let m = 1; m <= c.months; m++) {
      comp = updateComp(comp, i.heightCm, Math.round(c.track[m].weightKg * 10) / 10);
      if (cut < 0 && cutDone(p, comp, false, m)) cut = m;
      if (end < 0 && goalReached(p, comp, false, m)) end = m;
    }
    const cutEnd = c.track.findIndex((x) => x.phase === 'keep');
    assert.ok(cut > 0 && Math.abs(cut - cutEnd) <= 1, `${c.name} 감량 목표 ${cut}개월 · 계획 ${cutEnd}개월`);
    assert.ok(end > tail.gainFrom && end <= c.months, `${c.name} 도착 ${end}개월 · 린매스업 시작 ${tail.gainFrom}개월`);
  }
});

test('12개월 감량 카드 — 고정할 몸에 와도 도착이 아니고, 린매스업은 달력대로 시작한다', () => {
  for (const { i, c, tail } of tailCards) {
    const h = tail.hold;
    const fm = (h.weightKg * h.bfPct) / 100;
    const body = { bfPct: h.bfPct, nffmi: h.nffmi, fmKg: fm, ffmKg: h.weightKg - fm };
    const p = projectAt(i, c, 1);
    for (const measured of [false, true]) {
      for (let m = 1; m <= tail.gainFrom; m++) assert.equal(goalReached(p, body, measured, m), false, `${c.name} ${m}개월`);
      assert.equal(cutDone(p, body, measured, 1), true);
      assert.equal(cutDone(p, body, measured, tail.gainFrom), false);
    }
    // 개월을 모르고 부르면 도착으로 보지 않는다
    assert.equal(goalReached(p, body), false);
    // 식단: 일찍 끝냈으면 감량 달에도 고정할 몸을 지키는 양, 린매스업 달은 표시와 상관없이 계획대로
    const done = { ...p, cutDoneAt: '2026-12-25T00:00:00.000Z' };
    assert.deepEqual(nutritionPoint(done, 1), { ...h, phase: 'keep' });
    assert.equal(nutritionPoint(done, tail.gainFrom).phase, 'gain');
    assert.equal(nutritionPoint(p, 1).phase, 'cut');
    // 끝 몸에 닿으면 그때부터 지킨다
    assert.equal(nutritionPoint({ ...done, reachedAt: 'x' }, tail.gainFrom).phase, 'keep');
    const st = calcBodyStats(profileOf(i), [], projectAt(i, c, tail.gainFrom, { cutDoneAt: 'x' }))!;
    assert.ok(st.kcal > st.tdee, `${c.name} 린매스업 달인데 ${st.kcal} ≤ 유지 ${st.tdee}`);
  }
});

test('12개월 감량 카드 — 감량을 못 끝낸 몸이 린매스업 달에 끝 체중보다 무거워도 도착이 아니다', () => {
  for (const { i, c, tail } of tailCards) {
    const p = projectAt(i, c, tail.gainFrom + 1);
    const heavy = updateComp(p.baseline, i.heightCm, c.track[1].weightKg);
    assert.equal(goalReached(p, heavy, false, tail.gainFrom + 1), false, `${c.name} ${c.track[1].weightKg}kg`);
    assert.equal(goalReached(p, heavy, true, tail.gainFrom + 1), false);
  }
});

test('린매스업 달에는 유산소를 권하지 않는다 — 감량을 끝낸 뒤에도', () => {
  const { i, c, tail } = tailCards[0];
  const prof = { ...profileOf(i), strategy: c.strategy } as UserProfile;
  assert.ok(cardioRec(prof, projectAt(i, c, 1)));
  assert.equal(cardioRec(prof, projectAt(i, c, 1, { cutDoneAt: 'x' })), null);
  assert.equal(cardioRec(prof, projectAt(i, c, tail.gainFrom)), null);
});

test('코치가 아는 단계도 식단과 같다 — 닿은 뒤에는 감량이 아니라 유지', () => {
  const now = Date.now();
  const p = { startedAt: new Date(now - 40 * DAY).toISOString(), months: 12, trackOffset: 0, startWeightKg: 85, track: [{ weightKg: 85 }],
    phases: [{ phase: 'cut' as const, from: 1, to: 6 }, { phase: 'keep' as const, from: 7, to: 9 }, { phase: 'gain' as const, from: 10, to: 12 }] };
  assert.equal(phaseNow(p, now, 'cut'), 'cut');
  assert.equal(phaseNow({ ...p, done: 'cut' }, now, 'cut'), 'keep');
  assert.equal(phaseNow({ ...p, done: 'goal' }, now, 'cut'), 'keep');
  // 감량 목표에 닿았어도 린매스업 달은 증량
  assert.equal(phaseNow({ ...p, done: 'cut', startedAt: new Date(now - 300 * DAY).toISOString() }, now, 'cut'), 'gain');
});
