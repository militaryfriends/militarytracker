/** 구독 화면 순서(12/25) — 할 일 · 이용 상태가 표보다 먼저 보인다. 길 안내는 있는 버튼 이름으로 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { isYearlyProduct } from '../../config/entitlements';

const src = readFileSync('app/subscribe.tsx', 'utf8');
const body = src.slice(src.indexOf('<TopBar title={PRO_NAME}'), src.indexOf('const s = themed('));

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
  assert.match(body, /sub\.status === 'canceled' \? \([\s\S]{0,260}구독 관리<\/Text>[\s\S]{0,80}\) : <CancelButton kind="paid"/);
});

test('고를 것이 없는 사람에게는 연간 · 월간 토글과 결제 버튼이 없다', () => {
  assert.match(src, /const choosing = !wl && \(!pro \|\| upgrade\);/);
  // 토글의 자리와 때는 planPick 이 정한다(planPick1225.test.ts) — 화면은 그 답만 그린다
  assert.match(src, /planPick\(\{ products, store: storeReady, sub, pro, max, upgrade, turn: pro && !max && !isAdmin && !elsewhere, here: !isAdmin && !elsewhere, choosing, tier, yearly: yearlyPick \}\)/);
  assert.match(body, /\{\(choosing \|\| period\) && storeReady && \(/);
  assert.match(body, /selectable=\{storeReady && choosing\}/);
});

test("오늘 탭 오른쪽 위는 '의견', 스토어 리뷰는 설정에(2027-01-01 선웅: 지금은 의견 받는 게 먼저. 12/29 에는 리뷰였다)", () => {
  const home = readFileSync('app/tabs/home.tsx', 'utf8');
  assert.match(home, /openWithShot\(\(\) => router\.push\('\/profile\/feedback\?from=home'/);
  assert.match(home, /<Text style=\{s\.fbTxt\}>의견<\/Text>/);
  assert.doesNotMatch(home, /openStoreReview/);
  assert.match(readFileSync('app/profile/settings.tsx', 'utf8'), /openStoreReview\(\)/);
  assert.match(readFileSync('app/profile/settings.tsx', 'utf8'), /의견 · 오류 보내기/);
  for (const p of ['app/subscribe.tsx', 'app/auth/signup.tsx']) {
    const f = readFileSync(p, 'utf8');
    assert.doesNotMatch(f, /설정 › 의견/, p);
    assert.match(f, /설정의 '의견 · 오류 보내기'/, p);
  }
});

test('어디서 열든 월간이 먼저 골라져 있다. 연간을 쓰는 사람만 자기 주기로, 누른 뒤에는 누른 대로(12/25 대표)', () => {
  const expr = /const yearlyPick = ([^;]+);/.exec(src)?.[1];
  assert.ok(expr, 'yearlyPick 을 못 찾음');
  type Sub = { productId: string | null };
  const pick = new Function('periodTap', 'pro', 'sub', 'isYearlyProduct', `return ${expr};`) as
    (periodTap: boolean | null, pro: boolean, sub: Sub, is: typeof isYearlyProduct) => boolean;
  const at = (tap: boolean | null, pro: boolean, productId: string | null) => pick(tap, pro, { productId }, isYearlyProduct);
  assert.equal(at(null, false, null), false, '처음 온 사람');
  assert.equal(at(null, false, 'mt_pro_yearly'), false, '연간을 쓰다 끝난 사람');
  assert.equal(at(null, true, 'mt_pro_monthly:p1m'), false, 'PREMIUM 월간');
  assert.equal(at(null, true, 'mt_pro_yearly'), true, 'PREMIUM 연간');
  assert.equal(at(null, true, 'mt_pro_yearly:p1y'), true, 'PREMIUM 연간(안드로이드)');
  assert.equal(at(true, false, null), true, '연간을 누름');
  assert.equal(at(false, true, 'mt_pro_yearly'), false, '월간을 누름');
});

test('목표 화면이 말하는 값(PREMIUM 월간)과 구독 화면이 처음 고른 것이 같다', () => {
  // 사진 기록 · ?plan=max · 프리미엄이 올릴 때만 맥스로 열고, 나머지는 14일 무료가 있는 프리미엄으로 연다
  assert.match(src, /MAX_ON_SALE && \(f === 'photo_meal' \|\| planQ === 'max' \|\| \(pro && !max\)\) \? 'max'\s+: 'premium',/);
  // 목표 화면이 말하는 값은 프리미엄 월간이고, 구독 화면으로 갈 때 project 를 싣는다
  const goal = readFileSync('app/project/index.tsx', 'utf8');
  assert.match(goal, /PRODUCTS\.find\(\(p\) => p\.id === 'mt_pro_monthly'\)/);
  assert.match(goal, /router\.push\(`\/subscribe\?f=body_project&\$\{q\}\$\{redo \? '&redo=1' : ''\}`\)/);
  assert.match(goal, /const q = targetOn\s+\? `project=[\s\S]*?: `project=/);
});

test('연간은 실제로 내는 금액이 크게, 월로 나눈 값은 작게', () => {
  assert.match(src, /name: 'MAX', price: max\.price/);
  assert.match(src, /name: 'PREMIUM', price: prem\.price/);
  assert.doesNotMatch(src, /\/월 · 연 결제/);
});
