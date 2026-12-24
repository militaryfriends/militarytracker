import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LABEL_ROWS, LABEL_SCHEMA, normalizeLabel, pctAgrees } from '../../../functions/src/labelPhoto';
import { LABEL_ROWS as APP_ROWS, cleanLabel, perPiece } from '../myFoods';
import { NUT_KEYS } from '../mealNut';

const none = Object.fromEntries(LABEL_ROWS.map((k) => [k, null]));
const read = (over: object, rows: object = {}, pct: object = {}) => ({ found: true, name: null, basis: null, unit: null, total: null, count: null, kcal: 200, ...over, rows: { ...none, ...rows }, pct: { ...none, ...pct } });

test('앱과 서버의 줄 이름이 같고, 스키마가 모든 줄을 요구한다', () => {
  assert.deepEqual([...LABEL_ROWS], [...APP_ROWS]);
  assert.ok(LABEL_ROWS.every((k) => k === 'p' || (NUT_KEYS as readonly string[]).includes(k)));
  assert.deepEqual(LABEL_SCHEMA.properties.rows.required, [...LABEL_ROWS]);
});

test('표의 % 로 검산 — 맞는 표는 그대로, 한 자리 잘못 읽으면 그 줄만', () => {
  // 나트륨 480mg 24% · 탄수화물 40g 12% · 당류 10g 10% · 지방 6.5g 12% · 포화지방 2g 13% · 단백질 8g 15%
  const pct = { na: 24, c: 12, su: 10, f: 12, sf: 13, p: 15 };
  const ok = normalizeLabel(read({ kcal: 250 }, { na: 480, c: 40, su: 10, f: 6.5, sf: 2, p: 8 }, pct));
  assert.deepEqual(ok.check, []); assert.equal(ok.v.na, 480);
  const bad = normalizeLabel(read({ kcal: 250 }, { na: 430, c: 40, su: 10, f: 65, sf: 2, p: 8 }, pct));
  assert.deepEqual(bad.check, ['na', 'f']);
  // % 가 없는 줄(트랜스지방)이나 % 를 못 읽은 줄은 검산하지 않는다
  assert.deepEqual(normalizeLabel(read({}, { tf: 0.5, na: 480 })).check, []);
  assert.equal(pctAgrees('na', 1790, 90), true); assert.equal(pctAgrees('na', 1190, 90), false);
});

test('기준량 · 총 내용량 → 앱의 1개 값', () => {
  const r = normalizeLabel(read({ kcal: 250, basis: 100, unit: 'g', total: 300 }, { p: 8, na: 480 }));
  assert.deepEqual([r.basis, r.unitG, r.ml], [100, 300, undefined]);
  const a = cleanLabel(JSON.parse(JSON.stringify(r)));
  assert.equal(perPiece({ basis: a.basis, unitG: a.unitG, kcal: a.kcal!, p: a.v.p! }).kcal, 750);
  // 200g(40g × 5개) — 하나는 40g
  assert.equal(normalizeLabel(read({ basis: 40, unit: 'g', total: 200, count: 5 })).unitG, 40);
  assert.equal(normalizeLabel(read({ basis: 500, unit: 'ml', total: 500 })).ml, true);
  // 단위를 못 읽었으면 기준량을 쓰지 않는다(1개 통째)
  assert.equal(normalizeLabel(read({ basis: 100, unit: '인분', total: 300 })).basis, undefined);
});

test('표가 안 보이거나 열량이 없으면 못 읽은 것 — 없는 줄은 0 이 아니라 비운다', () => {
  assert.equal(normalizeLabel({ found: false }).found, false);
  assert.equal(normalizeLabel(read({ kcal: null })).found, false);
  assert.equal(normalizeLabel('x').found, false);
  const r = normalizeLabel(read({}, { na: 0, c: -3, p: 9999 }));
  assert.deepEqual(r.v, { na: 0 });
  assert.deepEqual(cleanLabel({ enabled: true }).found, false);
  assert.deepEqual(cleanLabel({ found: true, kcal: 100, v: { na: 'x', p: 5 }, check: ['p', 'zz'] }).check, ['p']);
});
