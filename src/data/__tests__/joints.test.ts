/** 관절 부담표(data/joints.ts) — 새 종목을 넣고 표를 잊으면 여기서 걸린다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EX, STILLS } from '../exercises';
import { FILL_ORDER, JOINTS, hurts, hurtsWhere, isBig, jointName, jointTableIds, loadOn, patternOf } from '../joints';

test('앱의 종목은 모두 표에 있고, 표에만 있는 종목은 없다', () => {
  const all = [...EX, ...STILLS];
  const ids = new Set(all.map((e) => e.id));
  const table = new Set(jointTableIds());
  assert.deepEqual(all.filter((e) => !table.has(e.id)).map((e) => e.id), []);
  assert.deepEqual([...table].filter((id) => !ids.has(id)), []);
});

test('표에 없는 종목은 어디든 힘이 실린다고 본다 — 모르면 권하지 않는다', () => {
  for (const j of JOINTS) assert.equal(loadOn('없는종목', j), 2);
});

test('누구나 아는 것 몇 가지 — 무릎은 스쿼트, 허리는 데드리프트, 어깨는 오버헤드 프레스, 손목은 푸시업', () => {
  assert.ok(hurts('backsquat', ['knee']) && hurts('legext', ['knee']) && !hurts('bench', ['knee']));
  assert.ok(hurts('deadlift', ['back']) && hurts('bbrow', ['back']) && !hurts('legpress', ['shoulder']));
  assert.ok(hurts('ohp', ['shoulder']) && hurts('ohp', ['neck']) && !hurts('ohp', ['knee']));
  assert.ok(hurts('pushup', ['wrist']) && !hurts('legcurl', ['wrist']));
  assert.deepEqual(hurtsWhere('backsquat', ['shoulder', 'knee']).includes('knee'), true);
  assert.equal(hurts('backsquat', []), false);
});

test('모든 종목에 움직임 묶음이 있고, 부위마다 큰 종목이 하나는 있다(코어 · 팔은 빼고)', () => {
  for (const e of EX) assert.ok(patternOf(e.id), e.id);
  for (const p of ['chest', 'back', 'legs', 'shoulders'] as const) assert.ok(EX.some((e) => e.part === p && isBig(e.id)), p);
  assert.equal(new Set(FILL_ORDER).size, FILL_ORDER.length);
});

test('화면에 보이는 이름 — 여덟 곳이 서로 다르고 괄호가 새지 않는다', () => {
  const names = JOINTS.map(jointName);
  assert.equal(new Set(names).size, 8);
  assert.ok(names.every((n) => n && !/[()]/.test(n)), names.join());
});
