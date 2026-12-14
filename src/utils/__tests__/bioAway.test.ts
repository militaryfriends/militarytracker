import test from 'node:test';
import assert from 'node:assert/strict';
import { BIO_AWAY_MS, awayTooLong } from '../bioAway';

test('일주일 넘게 안 들어왔을 때만 묻는다', () => {
  const now = 1_800_000_000_000;
  assert.equal(awayTooLong(null, now), false); // 처음 받은 기기
  assert.equal(awayTooLong('이상한 값', now), false);
  assert.equal(awayTooLong(String(now - BIO_AWAY_MS + 1000), now), false);
  assert.equal(awayTooLong(String(now - BIO_AWAY_MS), now), true);
  assert.equal(awayTooLong(String(now + 1000), now), false); // 기기 시계가 뒤로 갔다
});
