import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cmpVersion, isVersion } from '../version';

test('cmpVersion', () => {
  assert.equal(cmpVersion('1.1.3', '1.1.2'), 1);
  assert.equal(cmpVersion('1.1.2', '1.1.3'), -1);
  assert.equal(cmpVersion('1.1.10', '1.1.9'), 1);
  assert.equal(cmpVersion('1.2', '1.2.0'), 0);
  assert.equal(cmpVersion('', '1.1.2'), -1);
});

test('isVersion', () => {
  assert.ok(isVersion('1.1.3'));
  assert.ok(!isVersion('1.1'));
  assert.ok(!isVersion('v1.1.3'));
});
