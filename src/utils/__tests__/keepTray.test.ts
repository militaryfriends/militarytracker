import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEP_TRAY_MS, keepRows, keptRows } from '../keepTray';

const NOW = 1_800_000_000_000;
const D = '2026-12-25';
const kept = keepRows(null, 'u1', D, ['밥', '계란'], NOW);

test('담다가 나갔다 오면 그대로 있다', () => {
  assert.deepEqual(keptRows(kept, 'u1', D, NOW + 5 * 60_000), ['밥', '계란']);
});

test('한 시간이 지났거나 다른 날 · 다른 계정이면 빈 채로 시작한다', () => {
  assert.deepEqual(keptRows(kept, 'u1', D, NOW + KEEP_TRAY_MS), []);
  assert.deepEqual(keptRows(kept, 'u1', '2026-12-24', NOW), []);
  assert.deepEqual(keptRows(kept, 'u2', D, NOW), []);
  assert.deepEqual(keptRows(kept, undefined, D, NOW), []);
  assert.deepEqual(keptRows(null, 'u1', D, NOW), []);
});

test('비우면 버린다. 어제 것을 담다가 오늘 화면을 열어도 어제 것은 남는다', () => {
  assert.equal(keepRows(kept, 'u1', D, [], NOW), null);
  assert.equal(keepRows(kept, 'u1', '2026-12-26', [], NOW), kept);
  assert.equal(keepRows(kept, 'u2', '2026-12-26', [], NOW), null);
});
