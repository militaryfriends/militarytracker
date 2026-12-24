import test from 'node:test';
import assert from 'node:assert/strict';
import { mayAskRating, rateLaterCount, updateSnoozed } from '../askLater';

const DAY = 86_400_000;
const NOW = Date.parse('2027-01-10T09:00:00Z');

test('업데이트 창: 나중에를 누른 버전은 7일 동안 다시 묻지 않는다', () => {
  assert.equal(updateSnoozed(null, '1.1.3', NOW), false);
  assert.equal(updateSnoozed({ v: '1.1.3', at: NOW }, '1.1.3', NOW), true);
  assert.equal(updateSnoozed({ v: '1.1.3', at: NOW - 6 * DAY }, '1.1.3', NOW), true);
  assert.equal(updateSnoozed({ v: '1.1.3', at: NOW - 7 * DAY }, '1.1.3', NOW), false);
});

test('업데이트 창: 더 새 버전이 나오면 바로 다시 묻는다', () => {
  assert.equal(updateSnoozed({ v: '1.1.3', at: NOW - DAY }, '1.1.4', NOW), false);
});

test('업데이트 창: 시계를 뒤로 돌려도 영영 숨지 않는다', () => {
  assert.equal(updateSnoozed({ v: '1.1.3', at: NOW + 30 * DAY }, '1.1.3', NOW), false);
});

const later = (days: number, n?: number) => ({ at: new Date(NOW - days * DAY).toISOString(), answer: 'later' as const, ...(n ? { n } : {}) });

test('별점: 처음 한 번, 나중에 뒤 30일에 한 번 더, 그 뒤로는 묻지 않는다', () => {
  assert.equal(mayAskRating(null, NOW), true);
  assert.equal(mayAskRating(later(29, 1), NOW), false);
  assert.equal(mayAskRating(later(30, 1), NOW), true);
  assert.equal(mayAskRating(later(365, 2), NOW), false);
});

test('별점: 횟수가 없던 옛 저장값은 한 번 미룬 것으로 본다', () => {
  assert.equal(rateLaterCount(later(40)), 1);
  assert.equal(mayAskRating(later(40), NOW), true);
});

test('별점: 답한 사람에게는 다시 묻지 않는다', () => {
  for (const answer of ['good', 'meh'] as const) {
    assert.equal(mayAskRating({ at: new Date(NOW - 400 * DAY).toISOString(), answer }, NOW), false);
  }
});
