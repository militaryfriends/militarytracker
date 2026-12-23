import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normGtin, validGtin } from '../barcode';

test('validGtin: 실제 상품 번호(13 · 8 · 12 자리)는 통과', () => {
  assert.equal(validGtin('8801043015738'), true);  // 신라면컵
  assert.equal(validGtin('8801007047782'), true);  // 햇반
  assert.equal(validGtin('96385074'), true);       // EAN-8
  assert.equal(validGtin('036000291452'), true);   // UPC-A
});

test('validGtin: 한 자리만 틀려도 거른다', () => {
  assert.equal(validGtin('8801043015739'), false);
  assert.equal(validGtin('8801043015'), false);
  assert.equal(validGtin('88010430157a8'), false);
  assert.equal(validGtin(''), false);
});

test('normGtin: 숫자만 남기고 12자리는 앞에 0 을 붙인 13자리로', () => {
  assert.equal(normGtin(' 8801043015738 '), '8801043015738');
  assert.equal(normGtin('036000291452'), '0036000291452');
  assert.equal(validGtin('0036000291452'), true);
  assert.equal(normGtin('8801043015739'), null);
  assert.equal(normGtin('hello'), null);
});
