/**
 * 첫 결제 수단 등록(12/25 대표: "기분이 절대 나쁜 방식으로 가면 안돼 불편하시면 바로 취소버튼 있다는 식으로") ·
 * 무료 체험은 프리미엄에만(12/25 대표). 글로 한 약속이 화면에 실제로 있는지까지 본다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCTS, YEARLY_PRODUCTS, isMaxProduct, monthlyTrialOf, premiumTrialOf, type SubProduct } from '../../config/entitlements';

const read = (p: string) => readFileSync(p, 'utf8');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return n === '__tests__' || n === 'i18n' ? [] : files(p);
  return /\.tsx?$/.test(n) ? [p] : [];
});
const ALL = [...files('app'), ...files('src')].map((p) => ({ p, s: read(p) }));
const sentences = (re: RegExp) => ALL.flatMap(({ p, s }) => [...s.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|>([^<>{}\n]*[가-힣][^<>{}\n]*)</g)]
  .map((m) => m[1] ?? m[2]).filter((x) => re.test(x)).map((x) => ({ p, x })));
const DICT = Object.fromEntries(['en', 'ja', 'zh'].map((l) => [l, JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>]));
const sub = read('app/subscribe.tsx');

test('카드 등록을 권하는 글은 모두 오늘 0원 · 취소할 수 있음을 같이 말한다', () => {
  const ask = sentences(/결제 수단만 등록하시면/);
  assert.ok(ask.length >= 6, `자리 ${ask.length}`);
  for (const { p, x } of ask) {
    assert.match(x, /0원/, `${p}: ${x}`);
    assert.match(x, /취소/, `${p}: ${x}`);
  }
  assert.deepEqual(sentences(/무료로 지급됩니다/), []);
});

test('약속한 [취소하기]는 무료 기간 화면 맨 위 상자에 진짜 버튼으로 있고, 스토어 구독 화면을 연다', () => {
  const at = sub.indexOf('manageUrl && inTrial && !isAdmin ? (');
  assert.ok(at > 0);
  const box = sub.slice(at, at + 700);
  assert.match(box, /<CancelButton kind="free" onPress=\{askCancel\} \/>/);
  // 한 번 되묻되 길을 막지 않는다 — '취소하러 가기'는 스토어를 열고, 남은 무료 기간이 언제까지인지 사실대로 말한다(12/29)
  const ask = sub.slice(sub.indexOf('function askCancel()'), sub.indexOf('  function keepFreeFirst('));
  // 여기서 물은 사람에게 창을 또 띄우지 않는다: 가격 사실까지 이 한 장에 담고 바로 스토어로(12/29)
  assert.match(ask, /const go = \(\) => openManageSubscription\(manageUrl\);/);
  assert.doesNotMatch(ask, /openManage\(|await|getOfferings/);
  assert.match(ask, /keepPriceOf\(sub\.productId, products, localDate\(\)\)/);
  assert.equal(ask.split('showAlert(').length - 1, 1);
  assert.match(ask, /text: '취소하러 가기', onPress: go/);
  assert.match(ask, /text: '계속 쓰기', style: 'cancel', even: true/);
  assert.match(ask, /\{date\}이 지나면/);
  assert.doesNotMatch(ask, /종료돼요|바로 끝나/);
  // 버튼 모양은 한 곳에만 있다 : 결제 전 미리 보기(CancelPeek)와 진짜 버튼이 같은 것이다(12/29)
  const btn = read('src/components/CancelButton.tsx');
  assert.match(btn, /<Text style=\{s\.free\}>취소하기<\/Text>/);
  assert.match(btn, /<PressableScale style=\{s\.btn\} onPress=\{onPress\} accessibilityRole="button">/);
  assert.match(read('src/components/CancelPeek.tsx'), /<CancelButton kind=\{kind\} \/>/);
  assert.ok(at < sub.indexOf('s.wlBox}') && at < sub.indexOf('s.pitch}') && at < sub.indexOf('<PlanTable products'));
  // 해지했으면 더 결제되지 않는다고 바로 말해 준다
  assert.match(sub, /sub\.status === 'canceled' && \(\s*<Text style=\{s\.activeLine\}>더 결제되지 않아요\./);
});

test('글 속 버튼 이름과 실제 버튼 이름이 네 언어 모두 같다', () => {
  const keys = [...new Set(sentences(/\[취소하기\]/).map((k) => k.x.replace(/\\n/g, '\n')))];
  assert.ok(keys.length >= 4, `글 ${keys.length}`);
  for (const [l, d] of Object.entries(DICT)) {
    const name = d['취소하기'];
    assert.ok(name, l);
    for (const k of keys) assert.ok(d[k]?.includes(`[${name}]`), `${l}: ${k} → ${d[k]}`);
  }
});

test('무료 뒤 요금 글: 얼마가 언제부터인지와, 언제까지 취소하면 되는지(애플은 끝나기 24시간 전)', () => {
  const notes = sentences(/무료 뒤 .*자동 결제/);
  assert.equal(notes.length, 8); // 구독 화면 셋 + 결제창 앞 코치 장면 셋(12/31) + 이벤트 1개월(1/1) + 이벤트 코드 입력(1/1 저녁)
  for (const { x } of notes) assert.match(x, /\{price\} 자동 결제\\n끝나기 하루 전까지 취소하시면 결제되지 않아요/);
});

test('오늘 0원이라는 말은 스토어가 이 사람에게 무료를 준다고 했을 때만 버튼 아래 나온다', () => {
  assert.match(sub, /\{storeTrial \? <Text style=\{s\.ease\}>\{t\('오늘은 0원이에요\./);
});

test('무료 체험 일수를 말하는 글에는 PREMIUM이라는 이름이 붙는다 — MAX도 무료로 읽히지 않게', () => {
  const goal = read('app/project/index.tsx');
  assert.match(goal, /tx\('PREMIUM \{storeTrial\} 무료 체험 후 월 \{replace\}원'/);
  for (const { p, x } of sentences(/무료 체험 후 월/)) assert.match(x, /^PREMIUM /, `${p}: ${x}`);
  assert.deepEqual(sentences(/무료 체험으로 모든 기능/), []);
  const terms = read('public/terms.html');
  assert.match(terms, /무료 체험은 프리미엄 구독\(월간 · 연간\)에만 있고 맥스 구독에는 없으며/);
  assert.match(terms, /무료 기간 중에 맥스 구독으로 바꾸면 남은 무료 기간은 끝나고/);
});

test('약관 1.2(12/25 밤 고침): 대기자 · 초대 코드의 무료는 PREMIUM, 출시 가격에 시작한 구독은 이어 가는 동안 그대로', () => {
  // 웹에는 12/25 22:28 에 앞 문장("다른 구독으로 바꿨다가 돌아오면 그때 가격")으로 먼저 올라갔다(대표 "약관만 올려"). 이 문장은 그 뒤에 더 너그럽게 고친 것이라 한 번 더 올려야 한다.
  const terms = read('public/terms.html');
  assert.match(terms, /사전 신청과 초대 코드 혜택은 프리미엄 월 구독을 무료 기간 동안 먼저 이용하는 것이며/);
  assert.doesNotMatch(terms, /무료 기간에 맥스 기능/);
  assert.match(terms, /출시 가격\(한국 기준 월 9,900원\)에 프리미엄 월 구독을 시작한 회원에게는 구독을 이어 가는 동안 그 가격을 올리지 않습니다/);
  assert.match(terms, /다른 구독으로 바꿨다가 프리미엄 월 구독으로 돌아와도 같은 가격입니다/);
  assert.match(terms, /공고일 2026-12-25 · 시행일 2027-01-01 · 버전 1\.2/);
});

test('대기자 · 초대 코드의 무료는 어디서나 PREMIUM이라고 말한다 — 앱 · 약관 · 산 상품이 같은 말', () => {
  const free = [...sentences(/등록하시면 .*무료예요/), ...sentences(/무료 뒤 .*자동 결제/), ...sentences(/무료 혜택이 확인됐어요\. 다음 화면/), ...sentences(/결제 수단을 등록하면 .*3개월/)];
  assert.ok(free.length >= 6, `${free.length}`);
  for (const { p, x } of free) assert.ok(/PREMIUM|^\{/.test(x) && !/MAX/.test(x), `${p}: ${x}`);
  const terms = read('public/terms.html');
  assert.match(terms, /사전 신청과 초대 코드 혜택은 프리미엄 월 구독을 무료 기간 동안 먼저 이용하는 것이며/);
  assert.doesNotMatch(terms, /무료 기간에 맥스 기능/);
});

test('MAX를 고르면 체험이 달린 PREMIUM을 알려 준다 — 같은 결제 주기 먼저, 없는 무료는 말하지 않는다', () => {
  const all: SubProduct[] = [...PRODUCTS, ...YEARLY_PRODUCTS];
  const withTrial = (ids: string[]) => all.map((p) => (ids.includes(p.id) ? { ...p, trial: '14일' } : { ...p }));
  const by = (l: SubProduct[], id: string) => l.find((p) => p.id === id)!;
  const both = withTrial(['mt_pro_monthly', 'mt_pro_yearly']);
  // 프리미엄 연간은 지금 팔지 않는다(YEARLY_ON_SALE) — 연간 맥스에서도 살 수 있는 월간 프리미엄을 알려 준다
  assert.equal(premiumTrialOf(both, by(both, 'mt_max_yearly'))?.id, 'mt_pro_monthly');
  assert.equal(premiumTrialOf(both, by(both, 'mt_max_monthly'))?.id, 'mt_pro_monthly');
  // 월간에만 달렸으면 연간 맥스에서도 월간 프리미엄으로
  const m = withTrial(['mt_pro_monthly']);
  assert.equal(premiumTrialOf(m, by(m, 'mt_max_yearly'))?.id, 'mt_pro_monthly');
  // 프리미엄을 골랐거나 · 스토어가 체험을 안 주는 사람 · 아직 못 사는 상품
  assert.equal(premiumTrialOf(both, by(both, 'mt_pro_yearly')), undefined);
  assert.equal(premiumTrialOf(all, by(all, 'mt_max_yearly')), undefined);
  const off = both.map((p) => (isMaxProduct(p.id) ? p : { ...p, unavailable: true }));
  assert.equal(premiumTrialOf(off, by(off, 'mt_max_yearly')), undefined);
});

test('목표 몸 화면의 체험 기간은 스토어가 준 값이다 — 콘솔과 다른 날짜, 이 사람에게 없는 체험을 말하지 않는다', () => {
  const list = (trial?: string, more: Partial<SubProduct> = {}) => [...PRODUCTS, ...YEARLY_PRODUCTS].map((p) => (p.id === 'mt_pro_monthly' ? { ...p, trial, ...more } : { ...p }));
  assert.equal(monthlyTrialOf(list('14일')), '14일');
  assert.equal(monthlyTrialOf(list('7일')), '7일');   // 콘솔이 아직 옛 7일이면 7일이라고 말한다
  assert.equal(monthlyTrialOf(list(undefined)), null);   // 체험을 이미 쓴 스토어 계정
  assert.equal(monthlyTrialOf(list(undefined, { unavailable: true })), null);
  assert.equal(monthlyTrialOf([...PRODUCTS, ...YEARLY_PRODUCTS]), undefined);   // 스토어 값을 못 받음 — 기본값 그대로
  const goal = read('app/project/index.tsx');
  assert.match(goal, /storeTrial !== null \? storeTrial \?\? tx\('\{v\}일', \{ v: TRIAL_DAYS \}\) : null/);
  // 훅은 '계산 결과가 없어요' 로 일찍 끝나는 자리보다 앞에 있어야 한다
  assert.ok(goal.indexOf('getOfferings()') < goal.indexOf('계산 결과가 없어요'));
});

test("MAX로 올리기 버튼의 가격은 늘 MAX 가격이다 — PREMIUM을 막 산 화면에 PREMIUM 가격이 남지 않게", () => {
  // 올리는 사람의 상품은 맥스 하나다. 경우마다의 답은 planPick1225.test.ts
  assert.match(read('src/utils/planPick.ts'), /const tier: Tier = turnMax \|\| \(o\.upgrade && !\(turnPremium && o\.tier === 'premium'\)\) \? 'max' : o\.tier;/);
  assert.match(sub, /label=\{period\s+\? t\(pickedProduct\.yearly \? '연간으로 바꾸기 · 연 \{price\}' : '월간으로 바꾸기 · 월 \{price\}'/);
  assert.match(sub, /const \{ product: pickedProduct, period, toggle \} = pick;/);
  assert.doesNotMatch(sub, /productOf\((?:list|monthlyList), tier\)/);
});

test('이미 해지한 사람에게 해지를 또 권하지 않는다 — 끊은 게 맞는지 헷갈리지 않게', () => {
  assert.match(sub, /sub\.status === 'canceled' \? \(\s*<PressableScale[^\n]*\n\s*<Text style=\{s\.manageTxt\}>구독 관리<\/Text>/);
  assert.match(sub, /더 결제되지 않아요\. 남은 기간은 그대로 쓰시면 돼요\./);
});
