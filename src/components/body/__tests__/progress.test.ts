import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_MONTH_INDEX, checkinOverCap, checkinSchedule, elapsedMonths, expectedPctNow, goalReached, keepAhead, shownPct } from '../progress';
import { updateComp } from '../../../utils/bodyComp';
import { analyzeBody } from '../../../utils/bodyAnalysis';
import { planPct } from '../../../utils/reach';
import { checkinStatus, expectedPoint, progressPct, type Strategy } from '../../../utils/projection';

// 12/21 검수 S1-1 · S1-2 · S1-6 · S3-2 — 체크인 날짜 · 개월

const START = new Date(2026, 11, 1, 23, 0).getTime(); // 12/1 23:00 시작(로컬)
const at = (day: number, hour = 9) => new Date(2026, 11, 1 + day, hour, 0).getTime();
const iso = (ms: number) => new Date(ms).toISOString();
const S = iso(START);

test('첫 체크인은 28일째 — 시작 시각이 아니라 달력 날짜로 센다', () => {
  assert.equal(checkinSchedule(S, null, 0, 6, at(27)).dueIn, 1);
  // 28일째 아침 08시에도 D-0 (예전엔 23시가 넘어야 D-0)
  assert.equal(checkinSchedule(S, null, 0, 6, at(28, 8)).dueIn, 0);
});

test('한 번 건너뛰고 60일째 체크인하면 바로 또 뜨지 않고, 개월은 실제(2개월)', () => {
  const before = checkinSchedule(S, null, 0, 12, at(60));
  assert.ok(before.dueIn <= 0);
  assert.equal(before.nextMonthIndex, 2);
  const after = checkinSchedule(S, iso(at(60)), 2, 12, at(60));
  assert.ok(after.dueIn >= 21, `끝나자마자 D-${after.dueIn}`);
  assert.equal(after.dueIn, 84 - 60);
  // 다음 체크인(84일째)은 3개월
  assert.equal(checkinSchedule(S, iso(at(60)), 2, 12, at(84)).nextMonthIndex, 3);
});

test('7일 늦게 해도 다음 칸은 그대로(21일 뒤)', () => {
  assert.equal(checkinSchedule(S, iso(at(35)), 1, 12, at(35)).dueIn, 21);
});

test('개수에 기대지 않는다 — 13번째(364일) 뒤에도 매일 뜨지 않는다, 12개월 기간이면 끝', () => {
  const s13 = checkinSchedule(S, iso(at(364)), 12, 15, at(365));
  assert.ok(s13.dueIn > 0);
  assert.equal(s13.ended, false);
  const end = checkinSchedule(S, iso(at(364)), 12, 12, at(370));
  assert.equal(end.ended, true);
  // 기간 + 4주가 지나면 체크인을 안 했어도 끝
  assert.equal(checkinSchedule(S, null, 0, 6, at(220)).ended, true);
  assert.equal(checkinSchedule(S, iso(at(168)), 6, 6, at(169)).ended, true);
  assert.equal(checkinSchedule(S, iso(at(140)), 5, 6, at(169)).ended, false);
});

test('옛 체크인(개월이 1칸 앞선 값)이 있어도 기간 중간에 끝나지 않는다', () => {
  // 예전 방식으로 140일째에 6이 찍힌 6개월 프로젝트
  assert.equal(checkinSchedule(S, iso(at(140)), 6, 6, at(141)).ended, false);
});

test('monthIndex 는 서버 상한 36 을 넘지 않는다', () => {
  assert.equal(checkinSchedule(S, iso(at(1200)), 36, 40, at(1300)).nextMonthIndex, 36);
});

// 12/21 5차 · 통10 — 재계산으로 36개월을 넘긴 프로젝트: 37개월째부터 서버가 36개월 지점의 예상값과 견준다.
// 서버 · 규칙의 상한을 올리기 전까지 그 구간의 체크인은 판정을 화면에 내지 않는다(overCap · checkinOverCap).

test('통10 — 36개월까지는 판정을 보이고, 37개월째부터는 내지 않는다(overCap)', () => {
  assert.equal(MAX_MONTH_INDEX, 36);
  // 36개월 = 1096일 근처. 반올림 경계는 36.5개월 = 1111.06일
  const m36 = checkinSchedule(S, iso(at(1064)), 35, 40, at(1092));
  assert.deepEqual([m36.nextMonthIndex, m36.overCap], [36, false]);
  const edge = checkinSchedule(S, iso(at(1064)), 35, 40, at(1111));
  assert.deepEqual([edge.nextMonthIndex, edge.overCap], [36, false]);
  // 1112일째 = 36.53개월 → 실제 37개월째. 저장되는 개월은 36에서 멈추지만 판정은 내지 않는다
  const m37 = checkinSchedule(S, iso(at(1092)), 36, 40, at(1112));
  assert.deepEqual([m37.nextMonthIndex, m37.overCap], [36, true]);
  const m40 = checkinSchedule(S, iso(at(1200)), 36, 40, at(1218));
  assert.deepEqual([m40.nextMonthIndex, m40.overCap], [36, true]);
  // 보통 프로젝트(12개월)는 해당 없음
  assert.equal(checkinSchedule(S, null, 0, 12, at(28)).overCap, false);
  assert.equal(checkinSchedule(S, iso(at(336)), 11, 12, at(364)).overCap, false);
});

test('통10 — 저장된 체크인도 같은 기준: 36개월을 넘긴 시점에 한 체크인만 판정을 가린다', () => {
  assert.equal(checkinOverCap(S, iso(at(28))), false);
  assert.equal(checkinOverCap(S, iso(at(1092))), false);
  assert.equal(checkinOverCap(S, iso(at(1111, 23))), false);
  assert.equal(checkinOverCap(S, iso(at(1112, 0))), true);
  assert.equal(checkinOverCap(S, iso(at(1218))), true);
  // 다음 체크인의 overCap 과 저장된 체크인의 판단이 어긋나지 않는다(같은 날이면 같은 답)
  for (const day of [1000, 1092, 1110, 1111, 1112, 1113, 1140, 1218, 1500]) {
    assert.equal(checkinOverCap(S, iso(at(day))), checkinSchedule(S, null, 0, 60, at(day)).overCap, `${day}일째`);
  }
  // 읽을 수 없는 시각은 가리지 않는다(예전처럼 보인다)
  assert.equal(checkinOverCap(S, ''), false);
  assert.equal(checkinOverCap('', iso(at(1218))), false);
  assert.equal(checkinOverCap('아님', '아님'), false);
});

test('통10 — 실제 지난 개월은 36에서 멈추지 않는다(기록 줄의 "몇 개월")', () => {
  assert.equal(elapsedMonths(S, at(0)), 1);
  assert.equal(elapsedMonths(S, at(28)), 1);
  assert.equal(elapsedMonths(S, at(60)), 2);
  assert.equal(elapsedMonths(S, at(1092)), 36);
  assert.equal(elapsedMonths(S, at(1126)), 37);
  assert.equal(elapsedMonths(S, at(1218)), 40);
  // 36개월 안에서는 체크인에 저장되는 개월(nextMonthIndex)과 같다
  for (const day of [1, 14, 28, 45, 46, 200, 364, 730, 1092, 1111]) {
    assert.equal(elapsedMonths(S, at(day)), checkinSchedule(S, null, 0, 60, at(day)).nextMonthIndex, `${day}일째`);
  }
  assert.equal(elapsedMonths('', at(10)), null);
  assert.equal(elapsedMonths(S, Number.NaN), null);
});

test('통10 — 왜 가리는가: 36개월 지점의 예상값으로 견주면, 계획보다 느린 몸이 "계획대로"로 나온다', () => {
  const inp = { ...base, ...CASES[0] } as unknown as Parameters<typeof analyzeBody>[0];
  const a = analyzeBody(inp);
  const card = a.projects.filter((p) => p.fit.ok)[0];
  const pct = (i: number) => progressPct(inp.sex, a.comp, card.track[i], card.goal);
  // 두 달 사이 예상 진행률이 10%p 넘게 오르는 구간(i → i+2)을 찾는다
  const i = card.track.findIndex((_, k) => k + 2 < card.track.length && pct(k + 2) - pct(k) > 10);
  assert.ok(i >= 0, '두 달에 10%p 넘게 오르는 구간이 있어야 한다');
  // 재계산으로 (36 − i)개월째부터 이 트랙을 받은 프로젝트: 36개월째 = 트랙 i 번째, 실제 38개월째 = i + 2 번째
  const offset = MAX_MONTH_INDEX - i;
  const capped = progressPct(inp.sex, a.comp, expectedPoint(card.track, offset, MAX_MONTH_INDEX), card.goal);
  const real = progressPct(inp.sex, a.comp, expectedPoint(card.track, offset, 38), card.goal);
  assert.equal(capped, pct(i));
  assert.equal(real, pct(i + 2));
  // 38개월째에 아직 36개월 지점에 있는 몸: 서버(36에서 멈춘 개월)는 '계획대로', 실제 개월로 견주면 '느려요'
  const measured = capped;
  assert.equal(checkinStatus(measured, capped), 'on');
  assert.equal(checkinStatus(measured, real), 'behind');
  // 이 시점의 체크인은 화면에서 판정을 가린다
  assert.equal(checkinSchedule(S, null, 0, 38, at(Math.round(38 * 30.44))).overCap, true);
});

// 계획 트랙을 정확히 따라가는 몸이 28일마다 체크인할 때 — 서버와 같은 식(정수 개월 예상)으로 판정해 '느려요'가 없어야 한다.
// (검수 probe3: 예전 방식은 남 30 · 175/90 15개월 3~10번째, 남 35 · 175/110 8~11번째가 전부 '느려요')
const base = { level: 2, days: 4, env: 'gym', food: 'self' } as const;
const CASES = [
  { sex: 'male', age: 30, heightCm: 175, weightKg: 90, waistCm: 95 },
  { sex: 'female', age: 30, heightCm: 163, weightKg: 68, waistCm: 85 },
  { sex: 'male', age: 25, heightCm: 175, weightKg: 65, waistCm: 75 },
  { sex: 'male', age: 35, heightCm: 175, weightKg: 110, waistCm: 110 },
  { sex: 'female', age: 40, heightCm: 158, weightKg: 80, waistCm: 98 },
] as const;

test('계획대로 가는 사람은 어떤 카드 · 어느 체크인에서도 "느려요"를 받지 않는다', () => {
  for (const c0 of CASES) {
    const inp = { ...base, ...c0 } as unknown as Parameters<typeof analyzeBody>[0];
    const a = analyzeBody(inp);
    for (const card of a.projects.filter((p) => p.fit.ok)) {
      let last: { at: number; m: number } | null = null;
      for (let guard = 0; guard < 40; guard++) {
        // 체크인 칸이 오는 날에 바로 한다
        let day = last ? Math.round((last.at - START) / 86_400_000) : 0;
        let sch = checkinSchedule(S, last ? iso(last.at) : null, last?.m ?? 0, card.months, at(day));
        if (sch.ended) break;
        day += Math.max(0, sch.dueIn);
        sch = checkinSchedule(S, last ? iso(last.at) : null, last?.m ?? 0, card.months, at(day));
        assert.ok(sch.dueIn <= 0);
        // 실제 지난 개월의 트랙 값(두 달 사이 보간) = 계획대로 간 몸
        const real = day / 30.44;
        const i0 = Math.min(Math.floor(real), card.track.length - 1);
        const i1 = Math.min(i0 + 1, card.track.length - 1);
        const fr = Math.min(1, real - Math.floor(real));
        const A = card.track[i0], B = card.track[i1];
        const comp = { bfPct: A.bfPct + (B.bfPct - A.bfPct) * fr, nffmi: A.nffmi + (B.nffmi - A.nffmi) * fr };
        const exp = progressPct(inp.sex, a.comp, expectedPoint(card.track, 0, sch.nextMonthIndex), card.goal);
        const meas = progressPct(inp.sex, a.comp, comp, card.goal);
        assert.notEqual(checkinStatus(meas, exp), 'behind',
          `${c0.sex} ${c0.heightCm}/${c0.weightKg} ${card.strategy} ${card.months}개월 · ${day}일째(monthIndex ${sch.nextMonthIndex})`);
        last = { at: at(day), m: sch.nextMonthIndex };
      }
    }
  }
});

// ─── 12/23 실사용 검수 — 목표 몸 도착(100%) ───────────────────────────────
// 화면에서 9개월을 끝까지 돌려 본 사람(여 27세 162cm 64kg 허리 80)과 나머지 유형 — 카드마다 계획 체중을 그대로 따라간다
type In = Parameters<typeof analyzeBody>[0];
const PEOPLE = [
  { sex: 'female', age: 27, heightCm: 162, weightKg: 64, waistCm: 80, level: 1, days: 3, env: 'gym', food: 'convenience' },
  { sex: 'male', age: 35, heightCm: 175, weightKg: 92, waistCm: 100, level: 1, days: 3, env: 'gym', food: 'convenience' },
  { sex: 'male', age: 23, heightCm: 178, weightKg: 58, waistCm: 71, level: 1, days: 4, env: 'gym', food: 'convenience' },
  { sex: 'female', age: 25, heightCm: 165, weightKg: 50, waistCm: 64, level: 2, days: 3, env: 'home', food: 'convenience' },
] as unknown as In[];
const pt = (bfPct: number, nffmi: number, kgv: number) => ({ bfPct, nffmi, fmKg: (kgv * bfPct) / 100, ffmKg: kgv - (kgv * bfPct) / 100 });

test('계획한 체중을 그대로 따라가면 어떤 유형 · 어떤 카드든 끝에 100% — 예전엔 99% · 80% · 40% 에서 끝났다', () => {
  for (const inp of PEOPLE) {
    const a = analyzeBody(inp);
    for (const card of a.projects.filter((p) => p.fit.ok)) {
      const proj = { baseline: a.comp, goal: card.goal, input: inp, end: card.end, track: card.track, trackOffset: 0, strategy: (card as { strategy?: Strategy }).strategy };
      // 체크인이 하는 계산 그대로 — 달마다 계획 체중(0.1kg 반올림)을 넣어 체성분을 잇는다
      let comp = a.comp;
      let hit = -1;
      for (let m = 1; m <= card.months; m++) {
        comp = updateComp(comp, inp.heightCm, Math.round(card.track[m].weightKg * 10) / 10);
        if (hit < 0 && goalReached(proj, comp, false, m)) hit = m;
      }
      assert.ok(hit > 0, `${inp.weightKg}kg ${card.name}: 계획대로 왔는데 끝까지 도착 판정이 없다`);
      assert.ok(hit >= card.months - 6, `${inp.weightKg}kg ${card.name}: ${hit}개월째 도착 — 너무 이르다(${card.months}개월 계획)`);
      assert.equal(shownPct(proj, comp, false, card.months), 100);
    }
  }
});

test('시작 · 중간은 도착이 아니고 엔진 값 그대로(99 까지), 목표보다 더 가도 100% 아래로 내려가지 않는다', () => {
  const inp = PEOPLE[0];
  const a = analyzeBody(inp);
  const card = a.projects.find((p) => p.recommended)!;
  const proj = { baseline: a.comp, goal: card.goal, input: inp, end: card.end };
  assert.equal(goalReached(proj, a.comp), false);
  assert.equal(shownPct(proj, a.comp), 0);
  const mid = updateComp(a.comp, inp.heightCm, card.track[2].weightKg);
  assert.equal(goalReached(proj, mid), false);
  // 체중만 아는 몸은 체중으로 센다(12/29) — 시작에서 끝까지 온 만큼
  assert.equal(shownPct(proj, mid), Math.round((inp.weightKg - card.track[2].weightKg) / (inp.weightKg - card.end.weightKg) * 100));
  // 목표 체중보다 1.6kg 더 빠진 몸 — 엔진 거리로는 100 아래로 내려가지만 화면은 도착
  const over = updateComp(a.comp, inp.heightCm, card.end.weightKg - 1.6);
  assert.ok(progressPct(inp.sex, a.comp, over, card.goal) < 99.5);
  assert.equal(shownPct(proj, over), 100);
});

test('인바디로 잰 몸은 체중이 아니라 잰 체지방 · 근육으로 도착을 본다', () => {
  const inp = PEOPLE[0];
  const a = analyzeBody(inp);
  const card = a.projects.find((p) => p.recommended)!;
  const proj = { baseline: a.comp, goal: card.goal, input: inp, end: card.end };
  const kgEnd = card.end.weightKg;
  // 계획 체중에는 왔는데 잰 체지방이 목표보다 3%p 높다 — 체중만 넣었으면 도착, 인바디로 잰 값이면 아직
  const fat = pt(card.goal.bfPct + 3, card.goal.nffmi - 0.5, kgEnd);
  assert.equal(goalReached(proj, fat), true);
  assert.equal(goalReached(proj, fat, true), false);
  // 잰 체지방이 목표 안(0.3%p)이면 도착
  assert.equal(goalReached(proj, pt(card.goal.bfPct + 0.2, card.goal.nffmi, kgEnd + 0.4), true), true);
});

test('증량 카드 — 근육(nFFMI)이 닿거나 계획 체중에 닿으면 도착', () => {
  const inp = PEOPLE[2];
  const a = analyzeBody(inp);
  const card = a.projects.filter((p) => p.fit.ok).find((p) => p.goal.nffmi > a.comp.nffmi + 0.05);
  assert.ok(card, '마른 남자에게 근육을 붙이는 카드가 있어야 한다');
  const proj = { baseline: a.comp, goal: card!.goal, input: inp, end: card!.end };
  assert.equal(goalReached(proj, a.comp), false);
  assert.equal(goalReached(proj, pt(card!.goal.bfPct + 1, card!.goal.nffmi, card!.end.weightKg - 2), true), true);
  assert.equal(goalReached(proj, pt(card!.goal.bfPct, card!.goal.nffmi - 0.3, card!.end.weightKg - 2)), false);
  assert.equal(goalReached(proj, pt(card!.goal.bfPct, card!.goal.nffmi - 0.3, card!.end.weightKg)), true);
});

test('남은 고정 구간 — 감량 5개월 뒤 고정 6~9개월인 계획', () => {
  const p = { phases: [{ phase: 'cut' as const, from: 1, to: 5 }, { phase: 'keep' as const, from: 6, to: 9 }] };
  assert.equal(keepAhead(p, 6), true);
  assert.equal(keepAhead(p, 9), true);
  assert.equal(keepAhead(p, 10), false);
  assert.equal(keepAhead({ phases: [{ phase: 'gain' as const, from: 1, to: 12 }] }, 3), false);
});

test("오늘의 '예상 %' — 서버 판정과 같은 식(지난 날 ÷ 30.44, 소수 그대로). 27일째가 0% 가 아니고 날마다 조금씩 오른다", () => {
  const inp = PEOPLE[0];
  const a = analyzeBody(inp);
  const card = a.projects.find((p) => p.recommended)!;
  const p = { baseline: a.comp, goal: card.goal, input: inp, end: card.end, track: card.track, trackOffset: 0, months: card.months, strategy: card.strategy } as never;
  const at = (days: number, lagDays = 0) => expectedPctNow(p, { days, lagDays, latest: null });
  assert.equal(at(0), 0);
  assert.ok(at(27) > 5, `27일째 ${at(27)}%`);
  assert.equal(at(84), Math.round(planPct(p, 84 / 30.44, false)));
  assert.equal(at(84, 7), at(77), '추세 체중이 7일 늦으면 예상도 7일 전 것');
  for (let d = 1; d <= card.months * 31; d++) assert.ok(at(d) >= at(d - 1), `${d}일째에 예상이 내려갔다`);
  assert.equal(at(card.months * 31), 100);
});
