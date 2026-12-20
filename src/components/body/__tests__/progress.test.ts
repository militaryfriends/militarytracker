import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkinSchedule } from '../progress';
import { analyzeBody } from '../../../utils/bodyAnalysis';
import { checkinStatus, expectedPoint, progressPct } from '../../../utils/projection';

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
