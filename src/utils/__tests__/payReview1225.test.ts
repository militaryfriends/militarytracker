/** 결제 화면 독립 검수(12/25)에서 나온 것 — 다시 들어오지 않게 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCTS, YEARLY_PRODUCTS, premiumTrialOf } from '../../config/entitlements';

const read = (p: string) => readFileSync(p, 'utf8');
const sub = read('app/subscribe.tsx');
const DICT = Object.fromEntries(['en', 'ja', 'zh'].map((l) => [l, JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>]));

test("결제 버튼의 '월'이 월요일로 옮겨지지 않는다 — 기간은 문장째로 옮긴다", () => {
  assert.doesNotMatch(sub, /'월'|'연'/);
  const want: Record<string, [RegExp, RegExp]> = { en: [/\/month/, /\/year/], ja: [/月/, /年/], zh: [/每月/, /每年/] };
  for (const [l, [m, y]] of Object.entries(want)) {
    for (const k of ['MAX로 올리기 · 월 {price}', '{name} 월 {price}으로 시작하기']) {
      assert.ok(sub.includes(k), k);
      assert.match(DICT[l][k], m, `${l}: ${k}`);
      assert.doesNotMatch(DICT[l][k], /Mon|星期|曜/, `${l}: ${k}`);
    }
    for (const k of ['MAX로 올리기 · 연 {price}', '{name} 연 {price}으로 시작하기']) {
      assert.ok(sub.includes(k), k);
      assert.match(DICT[l][k], y, `${l}: ${k}`);
    }
  }
});

test('스토어 콘솔에 MAX 체험이 남아 있어도 앱은 MAX에 무료라고 쓰지 않는다', () => {
  assert.match(sub, /const storeTrial = upgrade \|\| isMaxProduct\(pickedProduct\.id\) \? undefined : pickedProduct\.trial;/);
  // 그때도 '무료 체험은 프리미엄에만 있어요'는 보인다 — 첫 화면은 맥스 칸이라 이 줄이 없으면 체험이 있는 줄 모른다
  const all = [...PRODUCTS, ...YEARLY_PRODUCTS].map((p) => ({ ...p, trial: '14일' }));
  assert.equal(premiumTrialOf(all, all.find((p) => p.id === 'mt_max_yearly')!)?.id, 'mt_pro_monthly');
  assert.equal(premiumTrialOf(all, all.find((p) => p.id === 'mt_pro_yearly')!), undefined);
});

test('방금 무료를 시작한 사람을 이미 쓴 사람으로 적지 않고, 못 쓰는 사람에게 체험도 말하지 않는다', () => {
  const bill = read('src/services/billingService.ts');
  const at = bill.indexOf('if (left === false && (await AsyncStorage.getItem(waitKey(uid))');
  assert.ok(at > 0 && at < bill.indexOf('setOfferUsed(uid, !left);'));
  assert.match(read('app/project/index.tsx'), /const trial = mayTry && !cantTry && storeTrial !== null/);
});

test('취소한 사람이 MAX로 올릴 때 다시 결제가 시작된다고 말한다', () => {
  assert.match(sub, /upgrade && sub\.status === 'canceled' \? \([\s\S]{0,200}올리면 취소가 풀리고 MAX 결제가 시작돼요\./);
});

test('무료를 말하는 화면은 모두 이 App Store 계정이 쓸 수 있는지까지 본다', () => {
  for (const p of ['app/subscribe.tsx', 'app/project/index.tsx', 'src/components/WaitlistNote.tsx']) {
    assert.match(read(p), /useFreeOffer\(sub, pro\)/, p);
  }
  assert.match(read('src/services/session.ts'), /if \(await isOfferUsed\(uid\)\) return;/);
  // 눌러 보고 알게 된 것과, 화면을 열 때 물어 안 것을 모두 적는다. 못 쓰는 사람에게는 까닭을 남긴다
  const bill = read('src/services/billingService.ts');
  assert.match(bill, /if \(r === 'used'\) setOfferUsed\(uid, true\);/);
  assert.match(bill, /if \(left !== null && auth\.currentUser\?\.uid === uid\) setOfferUsed\(uid, !left\);/);
  assert.match(sub, /\{offer && !wl \? \([\s\S]{0,300}이 App Store 계정은 무료 체험을 이미 쓴 적이 있어/);
  // 묻는 것만으로 결제창이 열리지 않는다
  const store = read('src/services/storeIap.native.ts');
  const ask = store.slice(store.indexOf('export async function waitlistTrialLeft'), store.indexOf('/** 이 스토어 계정의 구독이 지금 무료 기간인가'));
  assert.ok(ask.length > 100);
  assert.doesNotMatch(ask, /purchase\w*\(/);
});

test('언제까지 취소하면 되는지 — 약관과 앱이 같은 말을 한다(끝나기 하루 전)', () => {
  const terms = read('public/terms.html');
  for (const s of terms.match(/[^.>]*해지하면 요금이 청구되지 않습니다/g) ?? ['없음']) assert.match(s, /끝나기 최소 24시간 전에/, s);
  for (const p of ['app/subscribe.tsx', 'src/components/WaitlistPhone.tsx']) assert.doesNotMatch(read(p), /무료 기간에 해지하면/, p);
});

test("시작 알림이 부르는 자리에 정말 [취소하기]가 있다 — '설정 › 구독 화면'", () => {
  assert.doesNotMatch(sub, /설정 › 구독에서 \[취소하기\]/);
  assert.equal(sub.split('설정 › 구독 화면의 [취소하기] 버튼').length - 1, 3); // 14일 · 대기자와 초대 코드 · 아이폰 이벤트 코드(1/1 저녁)
  assert.match(read('app/profile/settings.tsx'), /<Text style=\{\[s\.sectionLabel, s\.first\]\}>구독<\/Text>\s*<PressableScale[\s\S]{0,120}router\.push\('\/subscribe'\)/);
});
