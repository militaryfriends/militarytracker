import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targetReps } from '../prescription';
import { EX as EXERCISES } from '../../data/exercises';

test('targetReps — 처방 횟수의 첫 숫자', () => {
  assert.equal(targetReps('10-12'), '10');
  assert.equal(targetReps('30-60초'), '30');
  assert.equal(targetReps('21'), '21');
  assert.equal(targetReps(''), '');
});

test('모든 종목이 빈 ✓ 에 쓸 횟수를 가진다', () => {
  for (const e of EXERCISES) assert.ok(targetReps(e.r), e.id);
});
