import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToDay, moveInDay, removeFromDay } from '../planEdit';
import type { Plan } from '../../types';

const plan = (): Plan => ({
  planSrc: 'PRESET', planReason: '', routineId: 'r1',
  days: [
    { id: 'd1', name: '가슴', focus: '가슴', ids: ['a', 'b', 'c', 'x'], addons: [{ rid: 'f1', name: '복근', ids: ['x'] }] },
    { id: 'd2', name: '등', focus: '등', ids: ['z'] },
  ],
});

test('추가: 맨 뒤 · 이미 있으면 그대로', () => {
  const p = plan();
  assert.deepEqual(addToDay(p, 0, 'q').days[0].ids, ['a', 'b', 'c', 'x', 'q']);
  assert.equal(addToDay(p, 0, 'b'), p);
  assert.equal(addToDay(p, 9, 'q'), p);
  assert.deepEqual(p.days[0].ids, ['a', 'b', 'c', 'x']); // 원본은 그대로
});

test('빼기: 붙인 묶음에서도 빠지고, 다 빠지면 묶음 표시도 지운다 · 마지막 하나는 못 뺀다', () => {
  const p = plan();
  const r = removeFromDay(p, 0, 3);
  assert.deepEqual(r.days[0].ids, ['a', 'b', 'c']);
  assert.deepEqual(r.days[0].addons, []);
  assert.deepEqual(removeFromDay(p, 0, 0).days[0].addons, [{ rid: 'f1', name: '복근', ids: ['x'] }]);
  assert.equal(removeFromDay(p, 1, 0), p);
  assert.equal(removeFromDay(p, 0, 9), p);
  assert.equal('addons' in removeFromDay(p, 1, 0).days[1], false);
});

test('순서: 위 · 아래, 끝을 넘으면 그대로', () => {
  const p = plan();
  assert.deepEqual(moveInDay(p, 0, 2, -1).days[0].ids, ['a', 'c', 'b', 'x']);
  assert.deepEqual(moveInDay(p, 0, 0, 1).days[0].ids, ['b', 'a', 'c', 'x']);
  assert.equal(moveInDay(p, 0, 0, -1), p);
  assert.equal(moveInDay(p, 0, 3, 1), p);
  assert.equal(moveInDay(p, 0, 1, 0), p);
});
