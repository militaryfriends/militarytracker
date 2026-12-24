/** 숫자 칸 여러 개(12/25) — 키보드의 [다음]으로 옆 칸에 간다. 새 칸을 끼워 넣고 잇는 것을 잊으면 여기서 걸린다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
/** 한 화면에 이어지는 숫자 칸 — 파일 · 칸 수 */
const FORMS: [string, number][] = [
  ['src/components/onboard/basicSteps.tsx', 3],
  ['src/components/onboard/StepBody.tsx', 3],
  ['app/profile/edit.tsx', 3],
  ['app/project/checkin.tsx', 5],
  ['app/barcode.tsx', 2],
];

test('숫자 칸: 차례가 0부터 빠짐없이 이어지고 마지막 칸은 하나뿐', () => {
  for (const [file, n] of FORMS) {
    const at = [...read(file).matchAll(/chain\((\d+)(, true|, !ib\.on)?\)/g)];
    assert.deepEqual(at.map((m) => Number(m[1])), Array.from({ length: n }, (_, i) => i), file);
    assert.deepEqual(at.map((m) => m[2] === ', true'), at.map((_, i) => i === n - 1), file);
  }
  const mine = read('app/my-food.tsx');
  assert.match(mine, /chain\(at\+\+, last\)/);
  assert.equal([...mine.matchAll(/check\.includes\('p'\), true\)/g)].length, 1);
});

test('숫자 칸: 다음 칸으로 갈 때는 키보드를 닫지 않고, 마지막 칸은 저장하지 않고 키보드만 내린다', () => {
  const src = read('src/hooks/useFieldChain.ts');
  assert.match(src, /submitBehavior: last \? \('blurAndSubmit' as const\) : \('submit' as const\)/);
  assert.match(src, /onSubmitEditing: last \? undefined/);
});

test('온보딩: 못 넘어가는 까닭을 버튼이 말한다(나이 → 키 → 몸무게 순서)', () => {
  const src = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(src, /age\.trim\(\) \? '나이를 적어 주세요' : !d\.profile\.height\.trim\(\) \? '키를 적어 주세요' : '몸무게를 적어 주세요'/);
  assert.match(src, /\{need && !typing \? need/);
});

test('가입: 동의를 빼먹고 눌러도 버튼이 받아서 까닭을 말한다', () => {
  const src = read('app/auth/signup.tsx');
  assert.match(src, /disabled=\{loading\}/);
  assert.ok(src.indexOf("'비밀번호 오류'") < src.indexOf("'동의 필요'"));
});
