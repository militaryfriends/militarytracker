/** 구독 화면 순서(12/25) — 할 일 · 이용 상태가 표보다 먼저 보인다. 길 안내는 있는 버튼 이름으로 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const src = readFileSync('app/subscribe.tsx', 'utf8');
const body = src.slice(src.indexOf('<TopBar title={PRO_NAME}'), src.indexOf('function UnverifiedHint'));

test('[무료 받기]와 이용 상태가 소개 · 요금제 표보다 위에 있다', () => {
  const at = (x: string) => {
    const i = body.indexOf(x);
    assert.ok(i > 0, x);
    return i;
  };
  const table = at('<PlanTable products');
  const pitch = at('s.pitch}');
  for (const top of ['s.activeBox}', 's.wlBox}']) assert.ok(at(top) < pitch && at(top) < table, top);
  // 해지 길은 상태 상자 안에 하나 — 이미 취소한 사람에게는 '해지'를 다시 말하지 않는다. 무료 기간에는 이 줄 대신 [취소하기] 버튼(cardEase1225)
  assert.equal(body.split('s.manageTxt}>').length - 1, 1);
  assert.match(body, /sub\.status === 'canceled' \? '구독 관리' : '구독 관리 · 해지'/);
});

test('고를 것이 없는 사람에게는 연간 · 월간 토글과 결제 버튼이 없다', () => {
  assert.match(src, /const choosing = !wl && \(!pro \|\| upgrade\);/);
  assert.match(body, /\{yearlyOpen && choosing \? \(/);
  assert.match(body, /\{choosing && storeReady && \(/);
  assert.match(body, /selectable=\{storeReady && choosing\}/);
});

test("불편한 점은 오늘 탭 오른쪽 위 '의견'으로 — 화면에 있는 이름을 부른다", () => {
  const home = readFileSync('app/tabs/home.tsx', 'utf8');
  assert.match(home, /<Text style=\{s\.fbTxt\}>의견<\/Text>/);
  for (const p of ['app/subscribe.tsx', 'app/auth/signup.tsx']) {
    const f = readFileSync(p, 'utf8');
    assert.doesNotMatch(f, /설정 › 의견/, p);
    assert.match(f, /오늘 탭 오른쪽 위 '의견'/, p);
  }
});

test('목표 화면에서 온 사람은 방금 본 값(프리미엄 월간)으로 연다', () => {
  assert.match(src, /const fromGoal = !!project && !pro;/);
  // 사진 기록 · ?plan=max · 프리미엄이 올릴 때만 맥스로 열고, 나머지는 14일 무료가 있는 프리미엄으로 연다
  assert.match(src, /f === 'photo_meal' \|\| planQ === 'max' \|\| \(pro && !max\) \? 'max'\s+: 'premium',/);
  // 직접 누른 적이 없으면 목표 화면에서 온 사람은 월간으로(periodTap 이 비어 있을 때의 값)
  assert.match(src, /const yearlyPick = periodTap \?\? \(!fromGoal && /);
  // 목표 화면이 말하는 값은 프리미엄 월간이고, 구독 화면으로 갈 때 project 를 싣는다
  const goal = readFileSync('app/project/index.tsx', 'utf8');
  assert.match(goal, /PRODUCTS\.find\(\(p\) => p\.id === 'mt_pro_monthly'\)/);
  assert.match(goal, /router\.push\(`\/subscribe\?f=body_project&\$\{q\}`\)/);
  assert.match(goal, /const q = targetOn\s+\? `project=[\s\S]*?: `project=/);
});

test('연간은 실제로 내는 금액이 크게, 월로 나눈 값은 작게', () => {
  assert.match(src, /name: '맥스', price: max\.price/);
  assert.match(src, /name: '프리미엄', price: prem\.price/);
  assert.doesNotMatch(src, /\/월 · 연 결제/);
});
