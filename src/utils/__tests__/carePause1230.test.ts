/* i18n-skip-file (시험) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { afterRest, backAt, clampDays, endRest, justBack, lastRest, missFrom, plusDays, restNow, startRest, timesBack } from '../restDays';
import { nudgeTimes, workoutTimes } from '../nudge';
import { checkinNotices } from '../checkinNotice';
import { weekRun } from '../stageCheer';
import { normLog } from '../careLog';

const D = '2027-01-05'; // 화요일
const at = Date.parse('2027-01-05T10:00:00');

test('며칠 쉬기 — 1일에서 14일까지, 다시 정하면 오늘부터', () => {
  assert.equal(clampDays(99), 14); assert.equal(clampDays(0), 1); assert.equal(clampDays(NaN), 1);
  const a = startRest([], 3, D, at);
  assert.deepEqual(a, [{ from: D, back: '2027-01-08', at }]);
  const b = startRest(a, 7, '2027-01-07', at + 1);
  assert.deepEqual(b.map((r) => [r.from, r.back]), [[D, '2027-01-07'], ['2027-01-07', '2027-01-14']]);
  assert.equal(startRest(a, 7, D, at + 1).length, 1, '같은 날 다시 고르면 앞의 것은 사라진다');
});

test('쉬는 중 · 다시 시작하는 날 · 지금 끝내기 · 쉬다가 운동하면 끝', () => {
  const a = startRest([], 3, D, at);
  assert.ok(restNow(a, D)); assert.ok(restNow(a, '2027-01-07'));
  assert.equal(restNow(a, '2027-01-08'), null);
  const back = (d: string, l?: string) => justBack(lastRest(a, l), d);
  assert.deepEqual(['2027-01-07', '2027-01-08', '2027-01-10', '2027-01-11'].map((d) => back(d)), [false, true, true, false]);
  const early = new Date(at - 3_600_000).toISOString(); const later = new Date(at + 3_600_000).toISOString();
  assert.ok(restNow(a, D, early), '쉬기로 하기 전에 한 운동은 상관없다');
  assert.equal(restNow(a, D, later), null);
  assert.equal(lastRest(a, later), null);
  assert.equal(back('2027-01-08', later), false);
  const e = endRest(a, '2027-01-07');
  assert.equal(restNow(e, '2027-01-07'), null); assert.equal(justBack(lastRest(e), '2027-01-07'), true);
  assert.deepEqual(endRest(a, D), [], '그날 바로 끝내면 쉰 적이 없는 것');
});

test('쉬는 동안 울리는 운동 알림은 하나도 없다', () => {
  for (const days of [1, 3, 7, 14]) {
    const r = startRest([], days, D, at)[0];
    const from = backAt(r, 0).getTime();
    const last = '2027-01-04T19:00:00';
    const week = [18, 18, 18, 18, 18, 18, 18];
    const sets = [
      nudgeTimes(missFrom(last, r), 18, at, week).map((x) => x.at),
      timesBack((l) => workoutTimes(week, l, at), last, r),
      afterRest(checkinNotices(1, true, 18, new Date(at), week), r, (x) => x.at).map((x) => x.at),
    ];
    for (const s of sets) for (const d of s) assert.ok(d.getTime() >= from, `${days}일: ${d.toISOString()}`);
  }
  // 돌아온 날에는 운동 시간 알림이 다시 울린다(월수금, 월요일에 하고 화요일에 사흘 쉬기 → 금요일)
  const mwf = [null, 18, null, 18, null, 18, null]; const r3 = startRest([], 3, D, at)[0]; const fri = Date.parse('2027-01-08T09:00:00');
  assert.deepEqual(timesBack((l) => workoutTimes(mwf, l, fri), '2027-01-04T19:00:00', r3).map((x) => x.getDate()), [8]);
  // 결석은 돌아온 날부터 : 사흘째가 11일
  assert.equal(nudgeTimes(missFrom('2027-01-04T19:00:00', r3), 18, fri)[0].at.getDate(), 11);
  assert.equal(missFrom('2027-01-09T19:00:00', r3), '2027-01-09T19:00:00');
  // 쉬지 않을 때는 그대로
  assert.equal(afterRest([1, 2], null, () => new Date(0)).length, 2);
  assert.equal(backAt({ from: D, back: '2027-01-08', at }).getHours(), 8);
});

test('주 연속 — 쉰 주는 세지도 끊지도 않는다, 이어서 두 주까지만', () => {
  // 12/14 · 12/21 주에 운동, 12/28 · 1/4 주를 쉬고 1/11 주에 돌아옴
  const done = ['2026-12-15', '2026-12-22'];
  const today = '2027-01-12';
  assert.equal(weekRun([...done, today], today, true), 1, '말없이 쉬면 예전처럼 끊긴다');
  const two = [{ from: '2026-12-28', back: '2027-01-11' }];
  assert.equal(weekRun([...done, today], today, true, two), 3);
  const three = [{ from: '2026-12-28', back: '2027-01-11' }, { from: '2027-01-11', back: '2027-01-18' }];
  assert.equal(weekRun([...done, '2027-01-19'], '2027-01-19', true, three), 1, '세 주를 이어 쉬면 끊긴다');
  // 그 주에 하루라도 쉬겠다고 했으면 봐준다(그대로 두겠다고 말했으니). 돌아오는 날만 걸친 주는 아니다
  assert.equal(weekRun([...done, '2027-01-05'], '2027-01-05', true, [{ from: '2026-12-31', back: '2027-01-02' }]), 3);
  assert.equal(weekRun(['2026-12-15', '2027-01-05'], '2027-01-05', true, [{ from: '2026-12-22', back: '2026-12-28' }]), 1);
});

test('저장본 — 이상한 값은 버리고 12개까지만', () => {
  const good = { from: D, back: '2027-01-08', at };
  assert.deepEqual(normLog({ rests: [good, { from: 'x' }, { from: D, back: D }, null] }).rests, [good]);
  assert.deepEqual(normLog({}).rests, []);
  assert.equal(normLog({ rests: Array.from({ length: 30 }, () => good) }).rests.length, 12);
  assert.equal(plusDays('2026-12-31', 1), '2027-01-01');
});

test('배선 — 운동 알림만 쉬고 구독 알림은 그대로, 나가면 지운다', () => {
  const r = readFileSync('src/services/reminders.ts', 'utf8');
  assert.match(r, /nudgeTimes\(missFrom\(/); assert.match(r, /timesBack\(\(last\)/); assert.match(r, /afterRest\(checkinNotices\(/);
  const sub = r.slice(r.indexOf('async function scheduleSubNoticesNow'), r.indexOf("const CHECKIN_TAG"));
  assert.ok(sub.length > 200 && !/resting|afterRest|missFrom|timesBack/.test(sub));
  assert.match(r, /CHECKIN_TAG, PT_TAG, BACK_TAG/);
  const tabs = readFileSync('app/tabs/_layout.tsx', 'utf8');
  assert.ok(tabs.indexOf('setResting(rest)') < tabs.indexOf('void scheduleComeback('), '예약보다 먼저 정한다');
  assert.equal(tabs.match(/\}, \[restKey,/g)?.length, 5);
  assert.match(readFileSync('src/components/NudgeSettings.tsx', 'utf8'), /<RestSetting \/>/);
});

test('쉬는 동안 구독 권유는 막고 돈 안내는 막지 않는다, 오늘 탭에 언제까지 쉬는지 한 줄', () => {
  assert.match(readFileSync('src/services/subNudge.ts', 'utf8'), /away: !!restNow\(/);
  assert.ok(!/restNow|resting/.test(readFileSync('src/components/OnceNote.tsx', 'utf8')));
  const home = readFileSync('app/tabs/home.tsx', 'utf8');
  assert.ok(home.indexOf('<RestNote />') > 0 && home.indexOf('<RestNote />') < home.indexOf('startSession(dayIdx)'), '시작 버튼 위');
});
