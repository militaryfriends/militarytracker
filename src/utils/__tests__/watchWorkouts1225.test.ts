/** 워치 운동 읽어 오기(12/25) — 종류 표 · 글자 · 목록 정리 · 빌드 설정 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WATCH_KIND_NAME, clockText, daysAgo, distanceText, durationText, kindFromHealthConnect, kindFromHealthKit, paceText, tidyWorkouts,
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

test('빌드 설정: 권한과 표시가 함께 들어 있고, 권한은 표시가 있는 빌드에서만 묻는다', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  assert.equal(app.extra.nativeParts.healthWorkouts, true);
  assert.equal(app.extra.nativeRev, 4);
  for (const p of ['READ_EXERCISE', 'READ_DISTANCE']) assert.ok(app.android.permissions.includes(`android.permission.health.${p}`), p);
  for (const f of ['ios', 'android']) {
    assert.match(readFileSync(`src/services/health/impl.${f}.ts`, 'utf8'), /const watch = \(\) => hasNativePart\('healthWorkouts'\)/);
  }
});
