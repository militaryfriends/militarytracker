import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partToAdd, weekDates } from '../stats';

const log = (date: string, ids: string[], sets = 3) => ({
  date, dayIdx: 0, totalSets: ids.length * sets, totalVolume: 0,
  exercises: ids.map((id) => ({ id, sets, volume: 0 })),
}) as never;

test("'다음 주 1종목 추가' — 이번 주 운동을 다 마친 뒤에만 말한다", () => {
  const w = weekDates();
  // 월요일에 가슴만 했다 — 아직 차례가 안 온 부위를 더 하라고 하지 않는다
  assert.equal(partToAdd([log(w[0], ['bench'])], 3), null);
  assert.equal(partToAdd([log(w[0], ['bench']), log(w[1], ['squat'])], 3), null);
  // 하루에 두 번 해도 하루로 센다
  assert.equal(partToAdd([log(w[0], ['bench']), log(w[0], ['squat']), log(w[1], ['squat'])], 3), null);
  // 세 번을 다 하면 가장 적은 부위를 말한다
  assert.ok(partToAdd([log(w[0], ['bench']), log(w[1], ['squat']), log(w[2], ['bench'])], 3));
  // 기록 없음 · 플랜 없음
  assert.equal(partToAdd([], 3), null);
  assert.equal(partToAdd([log(w[0], ['bench'])], 0), null);
});
