import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashDate } from '../dateInput';

test('dashDate — 숫자만 눌러도 YYYY-MM-DD', () => {
  assert.equal(dashDate('2026'), '2026');
  assert.equal(dashDate('20261'), '2026-1');
  assert.equal(dashDate('202612'), '2026-12');
  assert.equal(dashDate('2026122'), '2026-12-2');
  assert.equal(dashDate('20261223'), '2026-12-23');
  assert.equal(dashDate('2026-12-23'), '2026-12-23');
  assert.equal(dashDate('2026-12-'), '2026-12');
  assert.equal(dashDate('202612239'), '2026-12-23');
});
