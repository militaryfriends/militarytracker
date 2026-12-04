/** 막대 값 다듬기(src/ui/Slider.tsx snapValue) · 고도 체지방에서 배 집중 줄이기(morph.ts) — 12/4 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { morphFor } from '../../components/body/avatar3d/morph';

// Slider.tsx 는 react-native 를 가져와 node 테스트에서 못 읽는다 — 같은 식을 여기 둔다(바꾸면 같이)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function snapValue(v: number, o: { min: number; max: number; step: number; marks?: readonly { v: number }[] }): number {
  const x = clamp(v, o.min, o.max);
  const near = o.marks?.find((m) => Math.abs(m.v - x) <= o.step * 0.75);
  if (near) return near.v;
  const stepped = o.min + Math.round((x - o.min) / o.step) * o.step;
  return clamp(Math.round(stepped * 1000) / 1000, o.min, o.max);
}

test('막대: 범위 안 · 눈금에 붙기 · 예전 칸 값은 그대로 고를 수 있다', () => {
  const belly = { min: -0.4, max: 1, step: 0.05, marks: [{ v: -0.4 }, { v: 0 }, { v: 0.35 }, { v: 0.7 }, { v: 1 }] };
  assert.equal(snapValue(2, belly), 1);
  assert.equal(snapValue(-3, belly), -0.4);
  assert.equal(snapValue(0.03, belly), 0);
  assert.equal(snapValue(0.33, belly), 0.35);
  assert.equal(snapValue(0.52, belly), 0.5);
  for (const m of belly.marks) assert.equal(snapValue(m.v, belly), m.v);
});

test('고도 체지방에서는 배 집중을 덜 먹인다 — 배 끝이 뾰족해지지 않게', () => {
  for (const sex of ['male', 'female'] as const) {
    assert.equal(morphFor(sex, { f: 5, m: 3 }, { belly: 1, xl: 0 }).belly, 1);
    assert.equal(morphFor(sex, { f: 5, m: 3 }, { belly: 1, xl: 1 }).belly, 0.25);
    assert.equal(morphFor(sex, { f: 5, m: 3 }, { belly: -0.4, xl: 1 }).belly, -0.4);
    // 살 좌표가 끝이 아니면 xl 은 안 먹고 배도 그대로
    assert.equal(morphFor(sex, { f: 4, m: 3 }, { belly: 1, xl: 1 }).belly, 1);
  }
});
