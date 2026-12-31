/** 결제창 앞의 2D 코치 장면(2026-12-31 대표) — 무료로 시작하는 길은 하나도 빠짐없이 이 장면을 지나야 한다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sub = readFileSync('app/subscribe.tsx', 'utf8');
const pay = readFileSync('src/components/PayCoach.tsx', 'utf8');

test('대기자 · 초대 코드: 결제창은 코치 장면에서만 열린다', () => {
  assert.equal([...sub.matchAll(/void onWaitlist\(/g)].length, 1);
  assert.match(sub, /go: \(\) => \{ void onWaitlist\(target\); \}/);
  assert.equal([...sub.matchAll(/askWaitlist\(/g)].length, 4); // 만든 곳 · 확인된 직후 · [무료 받기] · 번호 확인 창
});

test('14일 무료: 구매 버튼이 코치 장면을 거치고, 오늘 돈이 나가는 결제에는 0원이라고 하지 않는다', () => {
  assert.match(sub, /askSignupFirst\(\(\) => keepFreeFirst\(\(\) => coachFirst\(\(\) => run\('buy'/);
  assert.match(sub, /if \(!storeTrial \|\| upgrade \|\| period\) \{ go\(\); return; \}/);
});

test('장면에는 0원 · 취소하는 곳 · 무료 뒤 가격이 다 있고, 창이 닫힌 뒤에 결제창이 열린다', () => {
  for (const w of ['오늘은 0원이에요!', '[취소하기]', '{ask.fine}', 'setTimeout(ask.go, 400)', 'usePopup(!!ask)']) assert.ok(pay.includes(w), w);
});
