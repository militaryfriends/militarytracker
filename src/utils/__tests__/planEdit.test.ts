import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveInDay } from '../planEdit';
import type { Plan } from '../../types';

const plan = (): Plan => ({
  planSrc: 'PRESET', planReason: '', routineId: 'r1',
  days: [
    { id: 'd1', name: '가슴', focus: '가슴', ids: ['a', 'b', 'c', 'x'], addons: [{ rid: 'f1', name: '복근', ids: ['x'] }] },
    { id: 'd2', name: '등', focus: '등', ids: ['z'] },
  ],
});

test('순서: 위 · 아래, 끝을 넘으면 그대로', () => {
  const p = plan();
  assert.deepEqual(moveInDay(p, 0, 2, -1).days[0].ids, ['a', 'c', 'b', 'x']);
  assert.deepEqual(moveInDay(p, 0, 0, 1).days[0].ids, ['b', 'a', 'c', 'x']);
  assert.equal(moveInDay(p, 0, 0, -1), p);
  assert.equal(moveInDay(p, 0, 3, 1), p);
  assert.equal(moveInDay(p, 0, 1, 0), p);
});
