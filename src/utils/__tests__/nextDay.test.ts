import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDayIdx } from '../stats';
import type { Plan, WorkoutLog } from '../../types';

const day = (name: string) => ({ id: name, name, focus: '', ids: ['a'] });
const mk = (names: string[]): Plan => ({ routineId: null, planSrc: 'LOCAL', planReason: '', days: names.map(day) });
const log = (dayIdx: number, dayName: string): WorkoutLog => ({
  userId: 'u', date: '2026-11-30', dayIdx, dayName, exercises: [], totalSets: 1, totalVolume: 0, durationSec: 0, createdAt: '',
});

const ppl = mk(['푸시데이', '풀데이', '레그데이']);

test('다음 운동: 같은 플랜이면 마지막 기록 다음 날, 끝나면 처음으로', () => {
  assert.equal(nextDayIdx([], ppl), 0);
  assert.equal(nextDayIdx([log(0, '푸시데이')], ppl), 1);
  assert.equal(nextDayIdx([log(2, '레그데이')], ppl), 0);
});

test('다음 운동: 플랜이 바뀌면 1일차부터(옛 플랜의 번호를 이어 쓰지 않는다)', () => {
  const home4 = mk(['홈 상체 A', '홈 하체', '홈 상체 B', '홈 레그']);
  assert.equal(nextDayIdx([log(2, '레그데이')], home4), 0);
  const split5 = mk(['가슴', '등', '하체', '어깨', '팔']);
  assert.equal(nextDayIdx([log(2, '레그데이'), log(1, '풀데이')], split5), 0);
});

test('다음 운동: 요일 순서만 바뀌었으면 이름으로 잇고, 한 번만 하기 기록은 건너뛴다', () => {
  const moved = mk(['레그데이', '푸시데이', '풀데이']);
  assert.equal(nextDayIdx([log(0, '푸시데이')], moved), 2);
  assert.equal(nextDayIdx([log(-1, '후면 어깨'), log(1, '풀데이')], ppl), 2);
  // 이름 없는 옛 기록은 번호를 믿는다
  assert.equal(nextDayIdx([log(1, '')], ppl), 2);
});
