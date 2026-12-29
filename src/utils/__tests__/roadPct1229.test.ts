/**
 * 처음부터 100% 까지 끝까지 걸어 보기(12/29) — 몸 여러 개 × 카드 네 가지를 28일마다 체크인하며 계획 체중 그대로 보냈을 때.
 * 고치기 전(8d8e358): 벌크업 30명 중 28명이 '느려요'를 두 번 받아 기간이 늘고, 감량 → 린매스업은 24명 중 11명이 잘하고 있는데 % 가 내려갔다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeBody } from '../bodyAnalysis';
import { toCell } from '../bodyComp';
import { TAIL_OVER_BF, checkinStatus, expectedPoint, recalcFrom, type MonthPoint } from '../projection';
import { bodyPct, compVia, goalReached, planEndKg, planPct, tailOf, turnKg, wasAway } from '../reach';
import { expectedPctNow, inKeep, lastJudged, projectNow } from '../../components/body/progress';
import type { BodyProject, Checkin, WeightRecord } from '../../types';

const DAY = 86_400_000;
const MONTH = 30.44;
const T0 = Date.parse('2027-01-02T00:30:00Z');
const iso = (t: number) => new Date(t).toISOString();
type In = Parameters<typeof analyzeBody>[0];
type Card = ReturnType<typeof analyzeBody>['projects'][number];

const PEOPLE: In[] = [];
for (const [sex, heightCm, ws] of [['male', 174, [62, 70, 78, 88, 100]], ['female', 162, [48, 55, 62, 72, 84]]] as const)
  for (const weightKg of ws) for (const level of [1, 2, 3])
    PEOPLE.push({ sex, age: 29, heightCm, weightKg, level, days: 3, env: 'gym', food: 'out' } as unknown as In);

const kgAt = (t: readonly MonthPoint[], m: number) => {
  const a = Math.min(t.length - 1, Math.floor(m));
  const b = Math.min(t.length - 1, a + 1);
  return t[a].weightKg + (t[b].weightKg - t[a].weightKg) * (m - Math.floor(m));
};
const projectOf = (i: In, c: Card): BodyProject => ({
  id: 'p', status: 'active', startedAt: iso(T0), name: c.name, months: c.months, input: i, strategy: c.strategy, baseline: analyzeBody(i).comp,
  goal: c.goal, track: c.track, trackOffset: 0, trackHistory: [], end: c.end, phases: c.phases,
}) as unknown as BodyProject;

/** 한 사람의 끝까지 — 28일마다 체크인(서버 judgeCheckin 과 같은 순서). mul: 계획의 몇 배로 바뀌는가 */
function walk(i: In, c: Card, mul: number, checkin = true) {
  const p = projectOf(i, c);
  const cs: Checkin[] = [];
  const ws: WeightRecord[] = [];
  const pct: number[] = [];
  const diff: string[] = [];
  let behind = 0;
  const realNow = Date.now;
  try {
    for (let d = 0; d <= c.months * MONTH + 7; d += 7) {
      const now = T0 + d * DAY;
      Date.now = () => now; // trendWeight 는 기기 시계를 본다
      const kg = Math.round((i.weightKg + (kgAt(c.track, d / MONTH) - i.weightKg) * mul) * 10) / 10;
      if (d) ws.unshift({ userId: 'u', kg, date: iso(now).slice(0, 10), createdAt: iso(now - 60_000) } as WeightRecord);
      let n = projectNow(p, cs, ws, now);
      if (checkin && n.dueIn <= 0 && !n.ended) {
        const via = turnKg(p, Date.parse(n.latest?.createdAt ?? p.startedAt), n.prevComp.fmKg + n.prevComp.ffmKg, kg, now, ws.map((w) => ({ t: Date.parse(w.createdAt!), kg: w.kg })));
        const comp = compVia(n.prevComp, i.heightCm, kg, via);
        const month = n.nextMonthIndex;
        const status = checkinStatus(bodyPct(p, comp, false, month), planPct(p, d / MONTH, false));
        behind = status === 'behind' ? behind + 1 : 0;
        if (behind === 2) {
          const rc = recalcFrom(i.sex, i.heightCm, i.level, comp, p.goal, month, p.months, p.strategy, { track: p.track, offset: p.trackOffset });
          p.trackHistory = [...p.trackHistory, { at: iso(now), offset: p.trackOffset, track: p.track }];
          p.track = rc.sim.track; p.trackOffset = month; p.months = rc.months ?? month + 24;
          behind = 0;
        }
        cs.unshift({ id: `c${d}`, projectId: 'p', createdAt: iso(now), monthIndex: month, weightKg: kg, comp, cell: toCell(i.sex, comp.bfPct, comp.nffmi), reportId: 'r' } as unknown as Checkin);
        n = projectNow(p, cs, ws, now);
      }
      pct.push(n.pct);
      diff.push(checkinStatus(n.pct, expectedPctNow(p, n)));
    }
  } finally { Date.now = realNow; }
  return { p, pct, diff };
}
const drop = (v: number[]) => { let top = 0; let d = 0; for (const x of v) { top = Math.max(top, x); d = Math.max(d, top - x); } return d; };

test('계획대로 가면 모두 100% 까지 가고, 가는 동안 % 가 내려가지 않는다 — 체크인을 해도 안 해도', () => {
  let n = 0; let stretched = 0;
  for (const i of PEOPLE) for (const c of analyzeBody(i).projects as Card[]) {
    if (c.fit?.block) continue;
    for (const checkin of [true, false]) {
      const who = `${i.sex} ${i.weightKg}kg L${i.level} ${c.strategy}${checkin ? '' : ' 체크인 없이'}`;
      const r = walk(i, c, 1, checkin);
      n++;
      assert.equal(r.pct.at(-1), 100, `${who}: 끝이 ${r.pct.at(-1)}%`);
      assert.ok(drop(r.pct) <= 1, `${who}: ${drop(r.pct)}%p 내려갔다 — ${r.pct.join(' ')}`);
      if (r.p.trackHistory.length) stretched++;
      if (Math.abs(planEndKg(projectOf(i, c)) - i.weightKg) >= 4 && !tailOf(r.p)) assert.ok(!r.diff.slice(2).includes('behind'), `${who}: 계획대로인데 '뒤'`);
    }
  }
  assert.ok(n > 180, `${n}명뿐`);
  assert.ok(stretched <= 2, `계획대로 갔는데 기간이 늘어난 사람 ${stretched}명`);
});

test('덜 왔으면 100% 가 아니다 — 반만 뺀 사람 · 끝 체중보다 한참 앞의 벌크업', () => {
  for (const i of PEOPLE) for (const c of analyzeBody(i).projects as Card[]) {
    if (c.fit?.block || Math.abs(planEndKg(projectOf(i, c)) - i.weightKg) < 4 || tailOf({ track: c.track, strategy: c.strategy })) continue;
    const r = walk(i, c, 0.5, false);
    assert.ok(r.pct.at(-1)! <= 62, `${i.sex} ${i.weightKg}kg ${c.strategy}: 반만 갔는데 ${r.pct.at(-1)}%`);
  }
  const man = PEOPLE.find((x) => x.sex === 'male' && x.weightKg === 78 && x.level === 1)!;
  const cut = (analyzeBody(man).projects as Card[]).find((c) => c.strategy === 'cut_fast')!;
  const p = projectOf(man, cut);
  // 감량을 덜 끝내고 린매스업 달에 끝 체중과 같아진 몸 — 지방이 많으니 도착이 아니다
  const fat = { bfPct: cut.goal.bfPct + 4, nffmi: cut.goal.nffmi - 0.6, fmKg: cut.end.weightKg * (cut.goal.bfPct + 4) / 100, ffmKg: cut.end.weightKg * (96 - cut.goal.bfPct) / 100 };
  assert.equal(goalReached(p, fat, false, 11), false);
});

test('인바디로 잰 몸은 체중이 아니라 체지방 · 근육으로 센다', () => {
  const i = PEOPLE.find((x) => x.sex === 'male' && x.weightKg === 70 && x.level === 1)!;
  const p = projectOf(i, (analyzeBody(i).projects as Card[]).find((c) => c.strategy === 'bulk')!);
  const same = { ...p.baseline, fmKg: p.baseline.fmKg + 6 };
  assert.ok(bodyPct(p, same, false, 6) > 40, '체중만 알면 체중으로');
  assert.equal(Math.round(bodyPct(p, same, true, 6)), 0, '잰 몸이 그대로면 0%');
});

test('같은 카드로 다시 시작하면 지난번 체크인을 섞지 않는다', () => {
  const old = { reportId: 'r', createdAt: iso(T0 - 5 * DAY) } as Checkin;
  const mine = { reportId: 'r2', createdAt: iso(T0 + 28 * DAY) } as Checkin;
  assert.equal(lastJudged({ startedAt: iso(T0) }, [old]), null);
  assert.equal(lastJudged({ startedAt: iso(T0) }, [mine, old]), mine);
});

test('서버 판정도 같은 함수로 — 재계산하면 끝 몸도 새 계획으로', () => {
  const src = readFileSync('functions/src/index.ts', 'utf8');
  for (const s of ['planPct(pj,', 'bodyPct(pj, comp,', 'compVia(prevComp,', 'pUpdate.end =']) assert.ok(src.includes(s), s);
  const i = PEOPLE[2];
  const c = analyzeBody(i).projects[0] as Card;
  const p = projectOf(i, c);
  assert.equal(planEndKg(p), expectedPoint(c.track, 0, c.months).weightKg);
  assert.equal(planEndKg({ ...p, trackOffset: 3, months: 9, track: c.track }), expectedPoint(c.track, 3, 9).weightKg);
});

test('오래 쉬고 돌아온 사람: 8주가 지나야 오래 쉰 것', () => {
  const now = T0 + 200 * DAY;
  assert.equal(wasAway(iso(now - 55 * DAY), now), false);
  assert.equal(wasAway(iso(now - 57 * DAY), now), true);
});

test('느린 사람: 다시 계산한 계획을 다 따라가면 목표 몸에 닿는다 — 감량을 못 끝낸 채 증량으로 넘어가지 않는다', () => {
  let n = 0;
  for (const i of PEOPLE) for (const c of analyzeBody(i).projects as Card[]) {
    if (c.fit?.block || !tailOf({ track: c.track, strategy: c.strategy })) continue;
    for (const mul of [0.3, 0.5, 0.7]) {
      const r = walk(i, c, mul, true);
      if (!r.p.trackHistory.length) continue;
      n++;
      const who = `${i.sex} ${i.weightKg}kg L${i.level} ${c.strategy} x${mul}`;
      const last = expectedPoint(r.p.track, r.p.trackOffset, r.p.months);
      const comp = { bfPct: last.bfPct, nffmi: last.nffmi, fmKg: last.weightKg * last.bfPct / 100, ffmKg: last.weightKg * (1 - last.bfPct / 100) };
      assert.ok(last.bfPct <= c.goal.bfPct + TAIL_OVER_BF, `${who}: 새 계획의 끝이 ${last.bfPct.toFixed(1)}% (목표 ${c.goal.bfPct.toFixed(1)}%), ${last.weightKg.toFixed(1)}kg`);
      assert.ok(goalReached(r.p, comp, false, r.p.months), `${who}: 새 계획을 다 따라가도 도착이 아니다`);
    }
  }
  assert.ok(n > 20, `${n}명뿐`);
});

test("다시 계산한 날의 홈은 새 계획의 구간으로 말한다", () => {
  const phases = [{ phase: 'keep', from: 5, to: 5 }, { phase: 'cut', from: 6, to: 7 }, { phase: 'keep', from: 8, to: 10 }] as BodyProject['phases'];
  assert.equal(inKeep({ phases, trackOffset: 5 }, 5), false);
  assert.equal(inKeep({ phases, trackOffset: 5 }, 8), true);
  assert.equal(inKeep({ phases, trackOffset: 0 }, 5), true);
});
