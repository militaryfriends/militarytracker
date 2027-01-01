/** 4주 체크인 날 알림 — 언제 몇 번 보내는가 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkinNotices, CHECKIN_LATE_DAYS } from '../checkinNotice';
import { readFileSync } from 'node:fs';
import { checkinDueIn } from '../../components/body/progress';
import type { BodyProject, Checkin } from '../../types';

const now = new Date(2026, 11, 24, 13, 0, 0); // 12/24 13:00
const ymdh = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

test('체크인 날과 사흘 뒤, 정해 둔 시간에 한 번씩', () => {
  const n = checkinNotices(27, true, 18, now);
  assert.equal(n.length, 2);
  assert.equal(ymdh(n[0].at), '1/20 18:00');
  assert.equal(ymdh(n[1].at), '1/23 18:00');
  assert.equal(CHECKIN_LATE_DAYS, 3);
  assert.match(n[0].title, /체크인 날/);
});

test('오늘이 체크인 날 — 시간이 아직 안 지났으면 오늘, 지났으면 사흘 뒤 것만', () => {
  assert.deepEqual(checkinNotices(0, true, 18, now).map((x) => ymdh(x.at)), ['12/24 18:00', '12/27 18:00']);
  assert.deepEqual(checkinNotices(0, true, 7, now).map((x) => ymdh(x.at)), ['12/27 7:00']);
});

test('이미 지난 체크인 — 사흘 안이면 한 번만, 그 뒤로는 보내지 않는다', () => {
  assert.deepEqual(checkinNotices(-2, true, 18, now).map((x) => ymdh(x.at)), ['12/25 18:00']);
  assert.deepEqual(checkinNotices(-3, true, 18, now).map((x) => ymdh(x.at)), ['12/24 18:00']);
  assert.deepEqual(checkinNotices(-3, true, 9, now), []);
  assert.deepEqual(checkinNotices(-10, true, 18, now), []);
});

test('멈춘 · 끝난 프로젝트, 읽을 수 없는 값은 보내지 않는다', () => {
  assert.deepEqual(checkinNotices(5, false, 18, now), []);
  assert.deepEqual(checkinNotices(Number.NaN, true, 18, now), []);
  assert.deepEqual(checkinNotices(5, true, Number.NaN, now), []);
});

test('시간은 0~23 으로 맞춘다', () => {
  assert.equal(checkinNotices(1, true, 99, now)[0].at.getHours(), 23);
  assert.equal(checkinNotices(1, true, -4, now)[0].at.getHours(), 0);
});

test('요일별 운동 시간을 정해 뒀으면 그 요일의 시간, 쉬는 날이면 기본 시간', () => {
  // 12/24 는 목요일(4). 목 20시 · 일(12/27) 쉬는 날
  const week = [null, 18, 18, 18, 20, 18, 9];
  assert.deepEqual(checkinNotices(0, true, 18, now, week).map((x) => ymdh(x.at)), ['12/24 20:00', '12/27 18:00']);
  // 토요일(12/26)이 체크인 날이면 9시
  assert.deepEqual(checkinNotices(2, true, 18, now, week).map((x) => ymdh(x.at)), ['12/26 9:00', '12/29 18:00']);
});

test('checkinDueIn: 체크인을 받을 수 있을 때만 남은 날, 아니면 null', () => {
  const S = '2026-11-01T09:00:00.000Z';
  const day = (n: number) => Date.parse(S) + n * 86400000;
  const P = { status: 'active', startedAt: S, months: 6 } as unknown as BodyProject;
  // 시작 후 20일 — 첫 체크인(28일째)까지 8일
  assert.equal(checkinDueIn(P, [], true, day(20)), 8);
  // 지났으면 0 이하
  assert.equal(checkinDueIn(P, [], true, day(30)), -2);
  // 프로젝트 없음 · 멈춤 · 구독 끝 · 기간 끝
  assert.equal(checkinDueIn(null, [], true, day(20)), null);
  assert.equal(checkinDueIn({ ...P, status: 'paused' } as BodyProject, [], true, day(20)), null);
  assert.equal(checkinDueIn(P, [], false, day(20)), null);
  assert.equal(checkinDueIn(P, [], true, day(6 * 31 + 40)), null);
  // 서버 판정(reportId)을 받은 체크인만 센다 — 28일째에 했으면 다음은 56일째
  const done = [{ reportId: 'r1', createdAt: new Date(day(28)).toISOString(), monthIndex: 1 }] as unknown as Checkin[];
  assert.equal(checkinDueIn(P, done, true, day(30)), 26);
  const noReport = [{ createdAt: new Date(day(28)).toISOString(), monthIndex: 1 }] as unknown as Checkin[];
  assert.equal(checkinDueIn(P, noReport, true, day(30)), -2);
});

test('배선: 예약 · 끄기 · 누르면 체크인 화면 · 로그아웃 때 지움 · 설정 칸', () => {
  const rem = readFileSync('src/services/reminders.ts', 'utf8');
  assert.match(rem, /let prefs: NudgePrefs = \{ \.\.\.NUDGE_DEFAULT, sub: true, week: null, remind: false, checkin: true, ptAsk: true \};/);
  assert.match(rem, /if \(!prefs\.checkin \|\| dueIn === null\) return;/);
  assert.match(rem, /data: \{ tag: CHECKIN_TAG, url: '\/project\/checkin' \}/);
  assert.match(rem, /const TAP_ROUTES = \[[^\]]*'\/project\/checkin'\];/);
  assert.match(rem, /const tags = new Set<string>\(\[[^\]]*CHECKIN_TAG[^\]]*\]\);/);
  // 지우는 일은 켬/끔보다 앞 — 끄면 걸려 있던 것이 없어진다
  const body = rem.slice(rem.indexOf('async function scheduleCheckinNoticesNow'));
  assert.ok(body.indexOf('cancelScheduledNotificationAsync') < body.indexOf('if (!prefs.checkin || dueIn === null) return;'));
  const tabs = readFileSync('app/tabs/_layout.tsx', 'utf8');
  // 날짜(today)도 같이 본다 — 켜 둔 채 자정이 지나면 남은 날이 하나 준다(12/28)
  assert.match(tabs, /const dueIn = useMemo\(\(\) => checkinDueIn\(project, checkins, pro\), \[project, checkins, pro, today\]\);/);
  assert.match(tabs, /void scheduleCheckinNotices\(dueIn\);\s*\}, \[restKey, dueIn, nudge\.checkin, nudge\.hour, nudge\.week\]\);/);
  const set = readFileSync('src/components/NudgeSettings.tsx', 'utf8');
  assert.match(set, /<Switch value=\{prefs\.checkin\} onValueChange=\{toggleCheckin\}/);
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    for (const k of ['체크인 알림', '오늘은 4주 체크인 날이에요', '체중을 적으면 계획대로 가고 있는지 알려 드려요.', '4주 체크인이 아직이에요', '체중만 적으면 돼요. 계획대로 가고 있는지 바로 알려 드려요.']) {
      assert.ok(d[k], `${lang}: ${k}`);
    }
  }
});
