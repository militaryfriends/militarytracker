/**
 * 다음 4주 체크인 날 — 앱(홈 카드 · 체크인 화면)과 서버 코치가 같은 답을 내는지(12/21 5차).
 *
 * 예전 서버는 '마지막 체크인 뒤 24시간 × 28번'으로 세어, 체크인을 며칠 늦게 한 사람은 홈이 "체크인할 때예요"인데
 * 코치는 "2일 남음"이라고 했다. 서버를 앱 계산에 맞췄다(functions/src/coach/checkin.ts) — 한쪽 식만 바꾸면 여기서 걸린다.
 *
 * 표는 scripts/coach-eval/checkin-cases.json 한 벌 — 빌드된 서버 코드도 같은 표로 본다(node scripts/coach-eval/checkin-check.cjs).
 * 시각은 '벽시계'로 맞춘다: 앱은 기기 현지 달력, 서버는 한국 달력으로 세므로, 같은 벽시계 시각을 앱에는 현지 시각으로,
 * 서버에는 한국 시각으로 만들어 넣는다(어느 시간대의 기계에서 돌려도 같은 결과).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkinSchedule, paceAt, TOO_FAST_GUIDE, CHECKIN_EVERY_DAYS, CHECKIN_MIN_GAP_DAYS } from '../progress';
import * as server from '../../../../functions/src/coach/checkin';
import { lossPace as appPace, PACE_MIN_DAYS, type Strategy } from '../../../utils/projection';
import { lossPace as serverPace } from '../../../../functions/src/engine/projection';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import table from '../../../../scripts/coach-eval/checkin-cases.json';
import type { BodyProject, Checkin } from '../../../types';

interface Case {
  name: string;
  months: number;
  last: [number, number, number] | null;
  now: [number, number];
  want: { days: number; dueIn: number; ended: boolean };
}
const T = table as unknown as { start: { y: number; mo: number; d: number; h: number }; cases: Case[] };

const KST = 9 * 3_600_000;
/** 같은 벽시계 시각 — 기기 현지 시각으로(앱) */
const local = (y: number, mo: number, d: number, h: number) => new Date(y, mo - 1, d, h, 0).getTime();
/** 같은 벽시계 시각 — 한국 시각으로(서버) */
const kst = (y: number, mo: number, d: number, h: number) => Date.UTC(y, mo - 1, d, h, 0) - KST;
const iso = (ms: number) => new Date(ms).toISOString();

type Mk = (y: number, mo: number, d: number, h: number) => number;
function inputs(mk: Mk, s: { y: number; mo: number; d: number; h: number }, c: Pick<Case, 'last' | 'now'>) {
  return {
    startedAt: iso(mk(s.y, s.mo, s.d, s.h)),
    lastAt: c.last ? iso(mk(s.y, s.mo, s.d + c.last[0], c.last[1])) : null,
    lastMonth: c.last ? c.last[2] : 0,
    now: mk(s.y, s.mo, s.d + c.now[0], c.now[1]),
  };
}

test('체크인 칸 · 최소 간격 상수가 앱과 서버에서 같다', () => {
  assert.equal(server.CHECKIN_EVERY_DAYS, CHECKIN_EVERY_DAYS);
  assert.equal(server.CHECKIN_MIN_GAP_DAYS, CHECKIN_MIN_GAP_DAYS);
});

test('같은 표 — 앱 계산과 서버 계산이 둘 다 기대값을 낸다', () => {
  assert.ok(T.cases.length >= 15);
  for (const c of T.cases) {
    const a = inputs(local, T.start, c);
    const app = checkinSchedule(a.startedAt, a.lastAt, a.lastMonth, c.months, a.now);
    assert.deepEqual({ days: app.days, dueIn: app.dueIn, ended: app.ended }, c.want, `앱: ${c.name}`);
    const b = inputs(kst, T.start, c);
    const srv = server.checkinDue(b.startedAt, b.lastAt, b.lastMonth, c.months, b.now);
    assert.ok(srv, `서버: ${c.name}`);
    assert.deepEqual({ days: srv.days, dueIn: srv.dueIn, ended: srv.ended }, c.want, `서버: ${c.name}`);
  }
});

test('과제의 그 경우 — 이틀 늦게 체크인한 사람: 홈이 "체크인할 때"면 서버도 할 때(예전 서버 식은 2일 남음)', () => {
  const c: Pick<Case, 'last' | 'now'> = { last: [30, 9, 1], now: [56, 9] };
  const b = inputs(kst, T.start, c);
  const srv = server.checkinDue(b.startedAt, b.lastAt, b.lastMonth, 12, b.now);
  assert.equal(srv?.dueIn, 0);
  assert.equal(srv?.sinceLast, 26);
  // 예전 서버 식: 28 − floor((지금 − 마지막 체크인) / 24시간)
  const old = 28 - Math.floor((b.now - Date.parse(b.lastAt as string)) / 86_400_000);
  assert.equal(old, 2);
});

test('넓게 훑기 — 시작 시각 · 체크인 날 · 지금 · 기간을 바꿔 가며 앱과 서버가 한 번도 어긋나지 않는다', () => {
  let n = 0;
  for (const h0 of [0, 9, 23]) {
    const s = { ...T.start, h: h0 };
    for (const months of [3, 6, 12, 15, 40]) {
      const lasts: (Case['last'])[] = [null];
      for (const day of [0, 5, 27, 28, 29, 30, 35, 49, 55, 56, 60, 84, 140, 168, 182, 364, 1100]) {
        for (const m of [1, months - 1, months, months + 1]) lasts.push([day, day % 2 ? 23 : 7, Math.max(0, m)]);
      }
      for (const last of lasts) {
        const from = last ? last[0] : 0;
        for (const ahead of [0, 1, 6, 20, 21, 22, 27, 28, 29, 48, 49, 56, 90, 200, 400, 1300]) {
          for (const h of [0, 12, 23]) {
            const c = { last, now: [from + ahead, h] as [number, number] };
            const a = inputs(local, s, c);
            const b = inputs(kst, s, c);
            // 체크인이 '지금'보다 뒤일 수는 없다(같은 날이면 시각이 앞서야 한다)
            if (a.lastAt && Date.parse(a.lastAt) > a.now) continue;
            const app = checkinSchedule(a.startedAt, a.lastAt, a.lastMonth, months, a.now);
            const srv = server.checkinDue(b.startedAt, b.lastAt, b.lastMonth, months, b.now);
            assert.ok(srv);
            assert.deepEqual(
              { days: srv.days, dueIn: srv.dueIn, ended: srv.ended },
              { days: app.days, dueIn: app.dueIn, ended: app.ended },
              `시작 ${h0}시 · ${months}개월 · 마지막 ${JSON.stringify(last)} · 지금 ${JSON.stringify(c.now)}`,
            );
            n++;
          }
        }
      }
    }
  }
  assert.ok(n > 10_000, `비교 ${n}건`);
});

test('서버는 한국 달력으로 센다 — 한국 자정을 넘기면 하루가 간다(절대 시각으로 확인)', () => {
  // 한국 12/1 23:00 시작 = UTC 12/1 14:00
  const startedAt = '2026-12-01T14:00:00.000Z';
  // 한국 12/28 23:59 = UTC 12/28 14:59 → 27일째
  assert.equal(server.checkinDue(startedAt, null, 0, 6, Date.parse('2026-12-28T14:59:00.000Z'))?.dueIn, 1);
  // 한국 12/29 00:00 = UTC 12/28 15:00 → 28일째
  assert.equal(server.checkinDue(startedAt, null, 0, 6, Date.parse('2026-12-28T15:00:00.000Z'))?.dueIn, 0);
  assert.equal(server.kstDayNo(Date.parse('2026-12-28T15:00:00.000Z')) - server.kstDayNo(Date.parse('2026-12-28T14:59:00.000Z')), 1);
});

test('서버: 시작일을 읽을 수 없으면 값을 내지 않고, 개월을 모르면 끝난 것으로 보지 않는다', () => {
  assert.equal(server.checkinDue('', null, 0, 6, Date.now()), null);
  assert.equal(server.checkinDue('아님', null, 0, 6, Date.now()), null);
  const startedAt = '2026-12-01T14:00:00.000Z';
  const now = Date.parse('2028-12-01T14:00:00.000Z');
  assert.equal(server.checkinDue(startedAt, null, 0, 0, now)?.ended, false);
  assert.equal(server.checkinDue(startedAt, null, 0, Number.NaN, now)?.ended, false);
  // 읽을 수 없는 체크인 시각은 체크인이 없는 것으로
  const d = server.checkinDue(startedAt, '아님', 3, 12, Date.parse('2026-12-20T14:00:00.000Z'));
  assert.deepEqual(d, { days: 19, dueIn: 9, ended: false, sinceLast: null });
});

// ─── 너무 빠른 감량(12/21 대표 결정) — 같은 표로 앱 · 서버 ─────────────────────────
interface PaceCase { name: string; prevKg: number; kg: number; days: number; strategy: Strategy | null; tooFast: boolean }
const P = (table as unknown as { pace: PaceCase[] }).pace;
const day0 = Date.UTC(2026, 11, 1, 0);
const isoAt = (d: number) => new Date(day0 + d * 86_400_000).toISOString();

test('빠른 감량 표 — 앱 엔진 · 서버 엔진 복사본이 둘 다 기대값을 낸다', () => {
  assert.ok(P.length >= 10);
  assert.equal(PACE_MIN_DAYS, CHECKIN_MIN_GAP_DAYS);
  for (const c of P) {
    const a = appPace(c.prevKg, isoAt(0), c.kg, isoAt(c.days), c.strategy);
    const b = serverPace(c.prevKg, isoAt(0), c.kg, isoAt(c.days), c.strategy);
    assert.equal(a?.tooFast, c.tooFast, `앱: ${c.name}`);
    assert.equal(b?.tooFast, c.tooFast, `서버: ${c.name}`);
  }
});

test('빠른 감량 표 — 체크인 화면(paceAt)도 직전 판정 체크인 · 시작 체중으로 같은 답', () => {
  for (const c of P) {
    const project = { startedAt: isoAt(-100), input: { weightKg: 999 }, strategy: c.strategy ?? undefined } as unknown as BodyProject;
    // 직전 판정 체크인이 있는 경우(판정 없는 것 · 더 옛것은 건너뛴다)
    const judged = [
      { createdAt: isoAt(-50), weightKg: 500, reportId: 'r1' },
      { createdAt: isoAt(0), weightKg: c.prevKg, reportId: 'r2' },
      { createdAt: isoAt(1), weightKg: 1, reportId: null },
    ] as unknown as Checkin[];
    assert.equal(paceAt(project, judged, c.kg, isoAt(c.days))?.tooFast, c.tooFast, `직전 체크인: ${c.name}`);
    // 첫 체크인 — 시작 체중 · 시작 시각
    const first = { startedAt: isoAt(0), input: { weightKg: c.prevKg }, strategy: c.strategy ?? undefined } as unknown as BodyProject;
    assert.equal(paceAt(first, [], c.kg, isoAt(c.days))?.tooFast, c.tooFast, `첫 체크인: ${c.name}`);
  }
});

test('너무 빠를 때 앱 안내 글 = 서버 TOO_FAST_REPORT 글(서버 파일은 firebase 를 끌어와 여기서 못 불러 글자로 대조 — 칭찬 여부는 checkin-check.cjs 가 빌드된 서버로 본다)', () => {
  const src = readFileSync(join(process.cwd(), 'functions', 'src', 'bodyProject.ts'), 'utf8');
  const block = src.slice(src.indexOf('export const TOO_FAST_REPORT'), src.indexOf('};', src.indexOf('export const TOO_FAST_REPORT')));
  for (const line of [TOO_FAST_GUIDE.headline, ...TOO_FAST_GUIDE.wins, ...TOO_FAST_GUIDE.adjust, TOO_FAST_GUIDE.nextFocus]) {
    assert.ok(block.includes(`'${line}'`), `서버 글에 없음: ${line}`);
  }
  const all = [TOO_FAST_GUIDE.headline, ...TOO_FAST_GUIDE.wins, ...TOO_FAST_GUIDE.adjust, TOO_FAST_GUIDE.nextFocus].join(' ');
  assert.ok(!/잘하고|잘 맞고|계획대로|예상보다 빠르게|앞서/.test(all));
  assert.ok(TOO_FAST_GUIDE.adjust.some((x) => x.includes('먹는 양을 조금 늘려요')));
  assert.ok(TOO_FAST_GUIDE.adjust.some((x) => x.includes('숫자가 맞는지')));
  assert.ok(!/진단|분석|스캔|보장/.test(all));
});
