import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NUDGE_DAYS, NUDGE_HOURS, lockScreenLines, nudgeLevelFor, nudgePlan, nudgeTimes } from '../nudge';

test('결석 알림: 끔이면 하나도 없고, 순한맛 · 매운맛은 6단계', () => {
  assert.equal(nudgePlan('off').length, 0);
  assert.equal(nudgePlan('mild').length, NUDGE_DAYS.length);
  assert.equal(nudgePlan('hot').length, NUDGE_DAYS.length);
  assert.deepEqual(nudgePlan('hot').map((n) => n.days), [...NUDGE_DAYS]);
});

test('결석 알림: 문구에 금지어 · 숫자 약속이 없고 한마디가 붙는다', () => {
  for (const level of ['mild', 'hot'] as const) {
    for (const n of nudgePlan(level, '홈 레그')) {
      const all = `${n.title} ${n.body}`;
      assert.ok(!/분석|스캔|근손실|kcal|%/.test(all), all);
      assert.ok(n.body.includes('“') && n.body.includes('”'), n.body);
      assert.ok(n.title.length <= 20, n.title);
    }
  }
  assert.ok(nudgePlan('mild', '홈 레그')[0].body.startsWith('오늘 차례는 홈 레그예요.'));
  assert.ok(nudgePlan('mild', '등')[0].body.startsWith('오늘 차례는 등이에요.'));
  assert.ok(nudgePlan('hot', '레그데이')[0].body.startsWith('오늘 차례는 레그데이입니다.'));
  assert.ok(!nudgePlan('mild')[0].body.startsWith('오늘 차례는'));
  // 순한맛은 해요체 문장으로 끝난다(끊긴 명사형 금지)
  for (const n of nudgePlan('mild', '레그데이')) {
    assert.ok(/요\.$/.test(n.body.split('\n')[0]), n.body);
  }
  // "오늘"이 한 문장에 두 번 나오지 않는다
  for (const n of [...nudgePlan('mild', '레그데이'), ...nudgePlan('hot', '레그데이')]) {
    assert.ok((n.body.match(/오늘/g) ?? []).length <= 1, n.body);
  }
});

test('결석 알림: 작은 폰 잠금화면(한 줄 18자)에서도 본문이 3줄 안 — 4줄째에서 잘리지 않게', () => {
  for (const level of ['mild', 'hot'] as const) {
    for (const day of [undefined, '레그데이', '하체 · 코어 A']) {
      for (const n of nudgePlan(level, day)) {
        assert.ok(lockScreenLines(n.body) <= 3, `${lockScreenLines(n.body)}줄: ${n.body}`);
        assert.ok(lockScreenLines(n.title) <= 1, n.title);
      }
    }
  }
  assert.equal(lockScreenLines('가'.repeat(18)), 1);
  assert.equal(lockScreenLines('가'.repeat(10) + ' ' + '가'.repeat(10)), 2);
});

test('결석 알림: 3일째부터 고른 시각에, 지난 시각은 빼고, 14일째가 마지막', () => {
  const last = new Date(2026, 10, 27, 21, 30, 0).toISOString(); // 11/27 밤 9시 반
  const now = new Date(2026, 10, 27, 22, 0, 0).getTime();
  const times = nudgeTimes(last, 18, now);
  assert.equal(times.length, 6);
  assert.equal(times[0].at.getDate(), 30);
  assert.equal(times[0].at.getHours(), 18);
  assert.equal(times[5].days, 14);
  // 6일 지난 뒤 다시 계산하면 7 · 10 · 14일째만 남는다
  const later = new Date(2026, 11, 3, 12, 0, 0).getTime();
  assert.deepEqual(nudgeTimes(last, 18, later).map((x) => x.days), [7, 10, 14]);
  // 잘못된 시각 문자열
  assert.equal(nudgeTimes('없음', 18, now).length, 0);
});

test('결석 알림: 고를 수 있는 시간은 아침 7시 ~ 저녁 8시 사이', () => {
  for (const h of NUDGE_HOURS) assert.ok(h >= 7 && h <= 20);
});

// ─── 요일별 운동 시간 ───
import { defaultWeek, isWeekHours, weekSummary, workoutNotice, workoutTimes } from '../nudge';

test('요일별 시간: 주당 일수로 처음 요일을 채우고, 요약 문구를 만든다', () => {
  assert.deepEqual(defaultWeek(3, 18), [null, 18, null, 18, null, 18, null]);
  assert.equal(defaultWeek(5, 7).filter((h) => h !== null).length, 5);
  assert.equal(weekSummary([null, 18, null, 18, null, 18, null]), '월 · 수 · 금 오후 6시');
  assert.equal(weekSummary([10, 7, null, 18, null, null, null]), '월 오전 7시 · 수 오후 6시 · 일 오전 10시');
  assert.equal(weekSummary([null, null, null, null, null, null, null]), '운동하는 요일이 없어요');
  assert.ok(isWeekHours([null, 18, null, 18, null, 18, null]));
  assert.ok(!isWeekHours([null, 18, null]));
  assert.ok(!isWeekHours([null, 23, null, 18, null, 18, null]));
});

test('요일별 시간: 결석 알림은 그 요일의 시간에, 쉬는 요일은 건너뛴다', () => {
  // 2026-11-30(월) 19시에 마지막 운동 → 3일째 목, 4일째 금, 5일째 토, 7일째 월 …
  const last = new Date(2026, 10, 30, 19, 0, 0).toISOString();
  const now = new Date(2026, 10, 30, 20, 0, 0).getTime();
  const week = [null, 7, null, 18, null, 20, null]; // 월 7시 · 수 18시 · 금 20시
  const times = nudgeTimes(last, 18, now, week);
  assert.deepEqual(times.map((x) => x.days), [4, 7, 14]); // 금 · 월 · 월 (목 · 토 · 목은 쉬는 날)
  assert.equal(times[0].at.getHours(), 20);
  assert.equal(times[1].at.getHours(), 7);
});

test('운동 시간 알림: 7일 치, 오늘 운동했으면 오늘은 빼고, 결석 3일째부터는 결석 알림에 맡긴다', () => {
  const week = [null, 18, 18, 18, 18, 18, null]; // 월~금 18시
  const mon9 = new Date(2026, 10, 30, 9, 0, 0).getTime(); // 월 09시
  // 기록 없음 → 월~금 5번
  assert.equal(workoutTimes(week, null, mon9).length, 5);
  // 오늘(월) 아침에 운동함 → 화 · 수만(목은 3일째라 결석 알림 차례)
  const lastToday = new Date(2026, 10, 30, 8, 0, 0).toISOString();
  const t = workoutTimes(week, lastToday, mon9);
  assert.deepEqual(t.map((d) => d.getDate()), [1, 2]);
  assert.ok(t.every((d) => d.getHours() === 18));
  // 어제 밤에 시작해 오늘 0시 10분에 끝낸 사람 : 기록에 적힌 날(어제)로 보아 오늘 알림이 살아 있다(app/tabs/_layout.tsx, 12/31)
  assert.equal(workoutTimes(week, '2026-11-29T12:00:00', mon9)[0].getDate(), 30);
  // 지난 시각은 뺀다 — 월 19시에 보면 오늘 18시는 없다
  const mon19 = new Date(2026, 10, 30, 19, 0, 0).getTime();
  assert.equal(workoutTimes(week, null, mon19)[0].getDate(), 1);
});

test('운동 시간 알림 문구: 약속 · 금지어 없이, 잠금화면 3줄 안', () => {
  for (const p of [workoutNotice(), workoutNotice('레그데이'), workoutNotice('등')]) {
    assert.ok(!/분석|스캔|근손실|kcal|%/.test(`${p.title} ${p.body}`));
    assert.ok(lockScreenLines(p.body) <= 3, p.body);
  }
  assert.ok(workoutNotice('등').body.startsWith('오늘 차례는 등이에요.'));
});

test('아픈 곳을 켜 둔 사람 — 매운맛 말도, 오늘 차례 이름도 보내지 않는다', () => {
  assert.equal(nudgeLevelFor('hot', true), 'mild');
  assert.equal(nudgeLevelFor('hot', false), 'hot');
  assert.equal(nudgeLevelFor('mild', true), 'mild');
  assert.equal(nudgeLevelFor('off', true), 'off', '끈 사람에게 다시 보내지 않는다');
  const tabs = readFileSync('app/tabs/_layout.tsx', 'utf8');
  assert.match(tabs, /s\.plan && !s\.care\.pain\.length \?/);
  // 켜고 끌 때마다 다시 예약한다
  assert.match(tabs, /scheduleComeback\(lastAt, true, nextName, hurt, home\);\s+\}, \[[^\]]*nextName, hurt, home\]\);/);
  assert.match(readFileSync('src/services/reminders.ts', 'utf8'), /nudgePlan\(nudgeLevelFor\(prefs\.level, hurt\), dayName\)/);
});
