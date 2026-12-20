/**
 * 종목별 지난 기록(12/21) — 빈 기록 · 최근 6일 · 가장 무거운 세트 · 맨몸 종목 · 같은 날 두 번 · 단위 · 막대 높이(0 기준)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barScale, barValue, dayTotalKind, exerciseHistory, HISTORY_MAX, HISTORY_MIN, isBodyweightDay, isWeighted } from '../exHistory';
import type { LoggedExercise, SetDetail, WorkoutLog } from '../../types';

const ex = (id: string, detail?: SetDetail[]): LoggedExercise => ({
  id,
  sets: detail?.length ?? 0,
  volume: Math.round((detail ?? []).reduce((a, d) => a + d.w * d.r, 0)),
  ...(detail ? { detail } : {}),
});
const log = (date: string, exercises: LoggedExercise[], at = `${date}T10:00:00.000Z`): WorkoutLog => ({
  userId: 'u', date, dayIdx: 0, dayName: '가슴', exercises,
  totalSets: exercises.reduce((a, x) => a + x.sets, 0), totalVolume: exercises.reduce((a, x) => a + x.volume, 0),
  durationSec: 1800, createdAt: at,
});

test('빈 기록 · 그 종목이 없는 기록 · 깨진 기록은 빈 목록', () => {
  assert.deepEqual(exerciseHistory([], 'bench'), []);
  assert.deepEqual(exerciseHistory(null, 'bench'), []);
  assert.deepEqual(exerciseHistory(undefined, 'bench'), []);
  assert.deepEqual(exerciseHistory([log('2026-12-01', [ex('squat', [{ w: 100, r: 5 }])])], 'bench'), []);
  assert.deepEqual(exerciseHistory([log('2026-12-01', [ex('bench', [{ w: 60, r: 10 }])])], ''), []);
  // 세트별 수치가 없는 옛 기록 · 세트를 하나도 안 한 종목 · 깨진 수치는 건너뛴다
  const odd = [
    log('2026-12-03', [ex('bench')]),
    log('2026-12-02', [ex('bench', [])]),
    log('2026-12-01', [{ id: 'bench', sets: 1, volume: 0, detail: [{ w: Number.NaN, r: 10 }, { w: 0, r: 0 }, null] as never }]),
    { date: '', exercises: [ex('bench', [{ w: 60, r: 10 }])] },
    { date: '2026-11-30' } as never,
    null as never,
  ];
  assert.deepEqual(exerciseHistory(odd, 'bench'), []);
});

test('가장 무거운 세트 · 그날 볼륨 — 무게가 같으면 횟수가 많은 쪽', () => {
  const h = exerciseHistory([
    log('2026-12-19', [ex('squat', [{ w: 100, r: 5 }]), ex('bench', [{ w: 60, r: 10 }, { w: 65, r: 6 }, { w: 65, r: 8 }, { w: 62.5, r: 9 }])]),
  ], 'bench');
  assert.deepEqual(h, [{ date: '2026-12-19', top: { w: 65, r: 8 }, volume: 600 + 390 + 520 + 563, reps: 33, sets: 4 }]);
  // 가장 무거운 세트는 추정 1RM 이 아니라 무게 기준(60×12 보다 65×6)
  assert.deepEqual(exerciseHistory([log('2026-12-19', [ex('bench', [{ w: 60, r: 12 }, { w: 65, r: 6 }])])], 'bench')[0].top, { w: 65, r: 6 });
});

test('최근 6일까지, 최신이 앞 — 기록 순서가 섞여 있어도 날짜로 맞춘다', () => {
  const days = ['2026-12-05', '2026-12-19', '2026-11-28', '2026-12-12', '2026-12-09', '2026-12-16', '2026-12-02', '2026-11-25'];
  const logs = days.map((d, i) => log(d, [ex('bench', [{ w: 50 + i, r: 10 }, { w: 50 + i, r: 10 }])]));
  const h = exerciseHistory(logs, 'bench');
  assert.equal(HISTORY_MAX, 6);
  assert.deepEqual(h.map((d) => d.date), ['2026-12-19', '2026-12-16', '2026-12-12', '2026-12-09', '2026-12-05', '2026-12-02']);
  assert.deepEqual(h[0], { date: '2026-12-19', top: { w: 51, r: 10 }, volume: 1020, reps: 20, sets: 2 });
  // 개수를 정할 수 있다
  assert.equal(exerciseHistory(logs, 'bench', 2).length, 2);
  assert.equal(exerciseHistory(logs, 'bench', 0).length, 0);
  // 화면은 2일 이상일 때만 보인다
  assert.equal(HISTORY_MIN, 2);
  assert.ok(exerciseHistory(logs.slice(0, 1), 'bench').length < HISTORY_MIN);
});

test('같은 날 두 번 — 한 줄로 합친다(가장 무거운 세트는 둘 중 큰 것, 볼륨 · 횟수 · 세트는 합)', () => {
  const h = exerciseHistory([
    log('2026-12-19', [ex('bench', [{ w: 60, r: 10 }, { w: 60, r: 10 }])], '2026-12-19T20:00:00.000Z'),
    log('2026-12-19', [ex('bench', [{ w: 70, r: 5 }])], '2026-12-19T08:00:00.000Z'),
    log('2026-12-17', [ex('bench', [{ w: 57.5, r: 10 }])]),
  ], 'bench');
  assert.deepEqual(h, [
    { date: '2026-12-19', top: { w: 70, r: 5 }, volume: 1200 + 350, reps: 25, sets: 3 },
    { date: '2026-12-17', top: { w: 57.5, r: 10 }, volume: 575, reps: 10, sets: 1 },
  ]);
  // 한 기록 안에 같은 종목이 두 번 있어도 합친다
  const twice = exerciseHistory([log('2026-12-19', [ex('bench', [{ w: 60, r: 10 }]), ex('bench', [{ w: 60, r: 8 }])])], 'bench');
  assert.deepEqual(twice, [{ date: '2026-12-19', top: { w: 60, r: 10 }, volume: 1080, reps: 18, sets: 2 }]);
});

test('맨몸 종목 — 볼륨은 0, 가장 많이 한 세트와 횟수 합으로 본다', () => {
  const h = exerciseHistory([
    log('2026-12-19', [ex('pushup', [{ w: 0, r: 20 }, { w: 0, r: 18 }, { w: 0, r: 15 }])]),
    log('2026-12-16', [ex('pushup', [{ w: 0, r: 17 }, { w: 0, r: 17 }])]),
  ], 'pushup');
  assert.deepEqual(h, [
    { date: '2026-12-19', top: { w: 0, r: 20 }, volume: 0, reps: 53, sets: 3 },
    { date: '2026-12-16', top: { w: 0, r: 17 }, volume: 0, reps: 34, sets: 2 },
  ]);
  assert.equal(isWeighted(h), false);
  // 막대 값은 횟수
  assert.deepEqual(h.map((d) => barValue(d, isWeighted(h))), [20, 17]);
  // 무게를 실은 날이 하루라도 있으면 무게 종목으로 본다(중량 풀업) — 맨몸으로 한 날은 막대를 비운다(아래 S3-4 시험)
  const mixed = exerciseHistory([
    log('2026-12-19', [ex('pullup', [{ w: 10, r: 6 }])]),
    log('2026-12-16', [ex('pullup', [{ w: 0, r: 12 }])]),
  ], 'pullup');
  assert.equal(isWeighted(mixed), true);
  assert.deepEqual(mixed.map((d) => barValue(d, true)), [10, null]);
});

test('맨몸 날 · 중량 날이 섞인 종목(S3-4) — 맨몸으로 한 날은 그 줄만 횟수 합, 막대는 비운다(0kg 막대 · "볼륨 0kg" 없음)', () => {
  const h = exerciseHistory([
    log('2026-12-19', [ex('pullup', [{ w: 10, r: 6 }, { w: 10, r: 5 }])]),
    log('2026-12-16', [ex('pullup', [{ w: 0, r: 12 }, { w: 0, r: 10 }])]),
    log('2026-12-12', [ex('pullup', [{ w: 5, r: 8 }, { w: 0, r: 9 }])]),
    log('2026-12-09', [ex('pullup', [{ w: 0, r: 11 }])]),
  ], 'pullup');
  const weighted = isWeighted(h);
  assert.equal(weighted, true);
  // 그날 세트가 전부 맨몸인 날만 맨몸 날 — 무게 세트가 하나라도 있으면(12/12) 무게 날
  assert.deepEqual(h.map((d) => isBodyweightDay(d, weighted)), [false, true, false, true]);
  // 막대: 맨몸 날은 값이 없다(그리지 않는다) — 0 이 아니다
  assert.deepEqual(h.map((d) => barValue(d, weighted)), [10, null, 5, null]);
  // 막대 높이: 빈 날은 0 이고, 나머지 막대의 비율은 그대로(10kg = 1, 5kg = 0.5)
  assert.deepEqual(barScale(h.map((d) => barValue(d, weighted))), [1, 0, 0.5, 0]);
  // 줄: 무게 날은 볼륨, 맨몸 날은 횟수 합
  assert.deepEqual(h.map((d) => dayTotalKind(d, weighted)), ['volume', 'reps', 'volume', 'reps']);
  assert.deepEqual(h.map((d) => d.reps), [11, 22, 17, 11]);
  assert.deepEqual(h.map((d) => d.volume), [110, 0, 40, 0]);
  // 그날 가장 무거운 세트 칸: 맨몸 날은 가장 많이 한 횟수(12회 · 11회)
  assert.deepEqual(h[1].top, { w: 0, r: 12 });
  assert.deepEqual(h[3].top, { w: 0, r: 11 });
});

test('섞이지 않은 종목은 그대로 — 무게 종목은 전부 볼륨 · 무게 막대, 맨몸 종목은 전부 횟수 합 · 횟수 막대', () => {
  const bench = exerciseHistory([
    log('2026-12-19', [ex('bench', [{ w: 62.5, r: 8 }])]),
    log('2026-12-16', [ex('bench', [{ w: 60, r: 10 }])]),
  ], 'bench');
  assert.deepEqual(bench.map((d) => isBodyweightDay(d, isWeighted(bench))), [false, false]);
  assert.deepEqual(bench.map((d) => barValue(d, isWeighted(bench))), [62.5, 60]);
  assert.deepEqual(bench.map((d) => dayTotalKind(d, isWeighted(bench))), ['volume', 'volume']);
  const pushup = exerciseHistory([
    log('2026-12-19', [ex('pushup', [{ w: 0, r: 20 }])]),
    log('2026-12-16', [ex('pushup', [{ w: 0, r: 17 }])]),
  ], 'pushup');
  // 맨몸 종목은 '맨몸 날'로 따로 치지 않는다 — 막대가 횟수라 비울 이유가 없다
  assert.deepEqual(pushup.map((d) => isBodyweightDay(d, isWeighted(pushup))), [false, false]);
  assert.deepEqual(pushup.map((d) => barValue(d, isWeighted(pushup))), [20, 17]);
  assert.deepEqual(pushup.map((d) => dayTotalKind(d, isWeighted(pushup))), ['reps', 'reps']);
});

test('단위 — 기록된 숫자 그대로(kg), 볼륨은 저장되는 값과 같은 반올림', () => {
  const sets = [{ w: 62.5, r: 9 }, { w: 62.5, r: 8 }, { w: 2.25, r: 15 }];
  const one = ex('bench', sets);
  const h = exerciseHistory([log('2026-12-19', [one])], 'bench');
  // 무게를 바꾸지 않는다(소수 그대로)
  assert.deepEqual(h[0].top, { w: 62.5, r: 9 });
  // 562.5 + 500 + 33.75 = 1096.25 → 기록의 volume 과 같은 값
  assert.equal(h[0].volume, 1096);
  assert.equal(h[0].volume, one.volume);
  // 원래 기록은 건드리지 않는다
  assert.deepEqual(one.detail, sets);
});

test('막대 높이 — 0 을 바닥으로 한 비율 그대로(차이를 키워 보이게 하지 않는다)', () => {
  // 가장 큰 값이 1, 나머지는 그 비율
  assert.deepEqual(barScale([20, 50, 100]), [0.2, 0.5, 1]);
  // 60 → 65kg 은 막대로도 딱 그만큼(약 8%)만 높아진다
  const near = barScale([60, 62.5, 65]);
  assert.deepEqual(near.map((v) => Math.round(v * 1000)), [923, 962, 1000]);
  assert.ok(near[0] < near[1] && near[1] < near[2]);
  // 모두 같으면 같은 높이
  assert.deepEqual(barScale([60, 60, 60]), [1, 1, 1]);
  assert.deepEqual(barScale([60]), [1]);
  // 0 · 이상한 값은 0, 전부 0 이어도 나누기 오류가 없다
  assert.deepEqual(barScale([0, 10]), [0, 1]);
  assert.deepEqual(barScale([0, 0]), [0, 0]);
  assert.deepEqual(barScale([]), []);
  assert.deepEqual(barScale([Number.NaN, -5, 10]), [0, 0, 1]);
  assert.deepEqual(barScale([null, 10, null]), [0, 1, 0]);
});
