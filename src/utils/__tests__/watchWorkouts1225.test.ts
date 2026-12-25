/** 워치 운동 읽어 오기(12/25) — 종류 표 · 글자 · 목록 정리 · 빌드 설정 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WATCH_KIND_NAME, clockText, daysAgo, distanceText, durationText, groupByDay, kindFromHealthConnect, kindFromHealthKit, minutesText, paceText,
  WATCH_KEEP, tidyWorkouts, weekBars, weekComplete,
} from '../watchWorkouts';

const T0 = Date.parse('2026-12-25T07:00:00.000Z');
const span = (sec: number, startMs = T0) => ({ start: new Date(startMs).toISOString(), end: new Date(startMs + sec * 1000).toISOString() });

test('HealthKit 숫자 → 종류, 모르는 값은 other', () => {
  const want: [number, string][] = [[37, 'run'], [52, 'walk'], [13, 'bike'], [50, 'strength'], [20, 'strength'], [63, 'hiit'],
    [46, 'swim'], [24, 'hike'], [44, 'stair'], [68, 'stair'], [16, 'elliptical'], [35, 'row'], [57, 'yoga'], [3000, 'other'], [99999, 'other']];
  for (const [n, k] of want) assert.equal(kindFromHealthKit(n), k, String(n));
});

test('Health Connect 숫자 → 종류, 모르는 값은 other', () => {
  const want: [number, string][] = [[56, 'run'], [57, 'run'], [79, 'walk'], [8, 'bike'], [9, 'bike'], [70, 'strength'], [81, 'strength'],
    [36, 'hiit'], [73, 'swim'], [74, 'swim'], [37, 'hike'], [68, 'stair'], [69, 'stair'], [25, 'elliptical'], [53, 'row'], [54, 'row'],
    [83, 'yoga'], [0, 'other'], [-1, 'other']];
  for (const [n, k] of want) assert.equal(kindFromHealthConnect(n), k, String(n));
});

test('종류 이름', () => {
  assert.equal(WATCH_KIND_NAME.run, '러닝');
  assert.equal(WATCH_KIND_NAME.stair, '계단 오르기');
  assert.equal(WATCH_KIND_NAME.other, '운동');
});

test('걸린 시간', () => {
  assert.equal(durationText(span(32 * 60)), '32분');
  assert.equal(durationText(span(65 * 60)), '1시간 5분');
  assert.equal(durationText(span(60 * 60)), '1시간');
  // 59분 40초는 '60분'이 아니라 1시간
  assert.equal(durationText(span(59 * 60 + 40)), '1시간');
});

test('거리', () => {
  assert.equal(distanceText(5230), '5.2km');
  assert.equal(distanceText(850), '850m');
  assert.equal(distanceText(999.7), '1km');
  for (const v of [null, 0, NaN]) assert.equal(distanceText(v), null);
});

test('페이스는 러닝 · 걷기 · 등산만, 200m 부터', () => {
  assert.equal(paceText({ ...span(1705), kind: 'run', distanceM: 5000 }), `5'41"/km`);
  assert.equal(paceText({ ...span(1445), kind: 'walk', distanceM: 2000 }), `12'03"/km`);
  assert.equal(paceText({ ...span(1705), kind: 'bike', distanceM: 5000 }), null);
  assert.equal(paceText({ ...span(300), kind: 'run', distanceM: 199 }), null);
  assert.equal(paceText({ ...span(300), kind: 'run', distanceM: null }), null);
  // 초를 반올림해도 5'60" 이 나오지 않는다
  assert.equal(paceText({ ...span(359.8), kind: 'run', distanceM: 1000 }), `6'00"/km`);
});

test('목록 정리: 최신순 · 중복 제거 · 3분 미만 제외 · 최대 10개', () => {
  const at = (id: string, h: number, sec = 600) => ({ id, ...span(sec, T0 - h * 3_600_000) });
  assert.deepEqual(tidyWorkouts([at('b', 5), at('a', 1), at('b', 5), at('short', 0, 179), at('edge', 2, 180)]).map((w) => w.id), ['a', 'edge', 'b']);
  const many = Array.from({ length: 14 }, (_, i) => at(`w${i}`, i));
  const out = tidyWorkouts(many);
  assert.equal(out.length, 10);
  assert.equal(out[0].id, 'w0');
  // 시각이 깨진 것은 뺀다
  assert.deepEqual(tidyWorkouts([{ id: 'x', start: 'x', end: 'y' }]), []);
});

test('날짜 · 시각은 그 기기 기준', () => {
  const now = new Date(2026, 11, 25, 0, 10);
  assert.equal(daysAgo(new Date(2026, 11, 25, 0, 5).toISOString(), now), 0);
  assert.equal(daysAgo(new Date(2026, 11, 24, 23, 50).toISOString(), now), 1);
  assert.equal(daysAgo(new Date(2026, 11, 20, 7, 0).toISOString(), now), 5);
  assert.equal(clockText(new Date(2026, 11, 25, 7, 5).toISOString()), '07:05');
});

// 2026-12-25 는 금요일
const NOW = new Date(2026, 11, 25, 21, 0);
const local = (day: number, h: number, m: number, min: number) => {
  const start = new Date(2026, 11, day, h, m);
  return { start: start.toISOString(), end: new Date(start.getTime() + min * 60_000).toISOString() };
};

test('7일 막대: 오늘이 맨 뒤 · 같은 날은 더하기 · 7일 밖은 제외', () => {
  const w = weekBars([local(25, 7, 0, 30), local(25, 19, 0, 45), local(23, 7, 0, 20), local(19, 0, 0, 10), local(18, 23, 59, 90)], NOW);
  assert.deepEqual(w.days.map((d) => d.ago), [6, 5, 4, 3, 2, 1, 0]);
  assert.deepEqual(w.days.map((d) => d.min), [10, 0, 0, 0, 20, 0, 75]);
  assert.deepEqual(w.days.map((d) => d.dow), [5, 6, 0, 1, 2, 3, 4]); // 토 … 금
  assert.equal(w.count, 4);
  assert.equal(w.min, 105);
});

test('7일 막대: 자정을 걸치면 시작한 날로, 빈 목록 · 깨진 시각 · 내일 것은 0', () => {
  assert.deepEqual(weekBars([local(24, 23, 40, 60)], NOW).days.map((d) => d.min), [0, 0, 0, 0, 0, 60, 0]);
  for (const rows of [[], [{ start: 'x', end: 'y' }], [local(26, 7, 0, 30)]]) {
    const w = weekBars(rows, NOW);
    assert.equal(w.count, 0);
    assert.equal(w.min, 0);
    assert.equal(w.days.length, 7);
  }
});

test('목록이 10개에서 잘려 7일이 다 안 들었으면 합계를 믿지 않는다', () => {
  const nine = Array.from({ length: 9 }, () => local(24, 7, 0, 30));
  assert.equal(weekComplete(nine, NOW), true);
  assert.equal(weekComplete([...nine, local(19, 7, 0, 30)], NOW), false);
  assert.equal(weekComplete([...nine, local(18, 7, 0, 30)], NOW), true);
});

test('7일에 10번 넘게 해도 막대와 합계가 나온다: 목록 개수가 아니라 읽어 온 개수로 판단한다', () => {
  // 7일 안에 12번(하루 두 번씩 엿새). 예전엔 10개에서 잘려 막대가 통째로 숨었다
  const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, ...local(25 - Math.floor(i / 2), 7 + (i % 2) * 10, 0, 30) }));
  const kept = tidyWorkouts(twelve, WATCH_KEEP);
  assert.equal(kept.length, 12);
  assert.equal(weekComplete(kept, NOW, WATCH_KEEP), true);
  const w = weekBars(kept, NOW);
  assert.equal(w.count, 12);
  assert.equal(w.min, 12 * 30);
  // 읽어 온 개수를 꽉 채웠고 7일 넘은 것이 없으면 여전히 믿지 않는다
  const full = Array.from({ length: WATCH_KEEP }, (_, i) => ({ id: `f${i}`, ...local(25, 0, i, 5) }));
  assert.equal(weekComplete(full, NOW, WATCH_KEEP), false);
});

test('날짜 묶음 · 분 글자', () => {
  const g = groupByDay([local(25, 19, 0, 45), local(25, 7, 0, 30), local(24, 7, 0, 30), local(20, 7, 0, 30)], NOW);
  assert.deepEqual(g.map((x) => [x.ago, x.rows.length]), [[0, 2], [1, 1], [5, 1]]);
  assert.deepEqual(groupByDay([], NOW), []);
  assert.equal(minutesText(105), '1시간 45분');
});

test('빌드 설정: 권한과 표시가 함께 들어 있고, 권한은 표시가 있는 빌드에서만 묻는다', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  assert.equal(app.extra.nativeParts.healthWorkouts, true);
  assert.equal(app.extra.nativeRev, 4);
  for (const p of ['READ_EXERCISE', 'READ_DISTANCE']) assert.ok(app.android.permissions.includes(`android.permission.health.${p}`), p);
  for (const f of ['ios', 'android']) {
    assert.match(readFileSync(`src/services/health/impl.${f}.ts`, 'utf8'), /const watch = \(\) => hasNativePart\('healthWorkouts'\)/);
  }
});
