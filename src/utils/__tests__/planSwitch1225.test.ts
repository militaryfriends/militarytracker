/** 요금제 갈아타기(12/25 대표) — 맥스로 올리면 바로, 나머지는 다음 결제일부터. 낸 돈과 남은 무료를 말없이 없애지 않는다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCTS, YEARLY_PRODUCTS, isYearlyProduct, playChangeMode, switchKind } from '../../config/entitlements';
import { isStoreSub, normalizeSub, subPhase } from '../subscription';
import { mainIndex } from '../alertLayout';
import type { Subscription } from '../../types';

const src = readFileSync('app/subscribe.tsx', 'utf8');
const ALL = [...PRODUCTS, ...YEARLY_PRODUCTS];
const perMonth = (id: string) => { const p = ALL.find((x) => x.id === id)!; return p.amount! / (p.yearly ? 12 : 1); };

test('갈아타는 길 열두 가지: 언제 바뀌고 구글이 돈을 어떻게 계산하는지', () => {
  const table: [string, string, string, string][] = [
    ['mt_pro_monthly', 'mt_pro_yearly', 'period', 'WITHOUT_PRORATION'],
    ['mt_pro_yearly', 'mt_pro_monthly', 'period', 'WITHOUT_PRORATION'],
    ['mt_max_monthly', 'mt_max_yearly', 'period', 'WITHOUT_PRORATION'],
    ['mt_max_yearly', 'mt_max_monthly', 'period', 'WITHOUT_PRORATION'],
    ['mt_pro_monthly', 'mt_max_monthly', 'up', 'CHARGE_PRORATED_PRICE'],
    ['mt_pro_monthly', 'mt_max_yearly', 'up', 'CHARGE_PRORATED_PRICE'],
    ['mt_pro_yearly', 'mt_max_yearly', 'up', 'CHARGE_PRORATED_PRICE'],
    ['mt_pro_yearly', 'mt_max_monthly', 'up', 'CHARGE_FULL_PRICE'],
    ['mt_max_monthly', 'mt_pro_monthly', 'down', 'WITHOUT_PRORATION'],
    ['mt_max_monthly', 'mt_pro_yearly', 'down', 'WITHOUT_PRORATION'],
    ['mt_max_yearly', 'mt_pro_monthly', 'down', 'WITHOUT_PRORATION'],
    ['mt_max_yearly', 'mt_pro_yearly', 'down', 'WITHOUT_PRORATION'],
  ];
  assert.equal(new Set(table.map(([a, b]) => `${a}>${b}`)).size, ALL.length * (ALL.length - 1));
  for (const [from, to, kind, mode] of table) {
    const base = (id: string) => `${id}:${isYearlyProduct(id) ? 'p1y' : 'p1m'}`; // Play 는 기본 요금제가 붙어 온다
    for (const f of [from, base(from)]) for (const t of [to, base(to)]) {
      assert.equal(switchKind(f, t), kind, `${f} → ${t}`);
      assert.equal(playChangeMode(f, t), mode, `${f} → ${t}`);
    }
    // 차액 방식은 한 달 값이 비싸질 때만 된다 — 아니면 구글 결제창이 오류로 닫힌다
    if (mode === 'CHARGE_PRORATED_PRICE') assert.ok(perMonth(to) > perMonth(from), `${from} → ${to}`);
  }
});

test('대기자 전용 상품도 프리미엄 월간과 같이 움직인다', () => {
  for (const w of ['mt_pro_monthly_wait3m', 'mt_pro_monthly_wait1m']) {
    assert.equal(switchKind(w, 'mt_pro_monthly'), 'same', w);
    assert.equal(switchKind(w, 'mt_pro_yearly'), 'period', w);
    assert.equal(switchKind(w, 'mt_max_monthly'), 'up', w);
  }
});

test('월간 ↔ 연간 버튼은 결제가 이어지거나 취소해 둔 스토어 프리미엄이, 쓰는 주기와 다른 쪽을 볼 때만 나온다', () => {
  const expr = /const otherPeriod = ([^;]+);/.exec(src)?.[1];
  assert.ok(expr, 'otherPeriod 를 못 찾음');
  const run = new Function('upgrade', 'yearlyOpen', 'isStoreSub', 'sub', 'phase', 'yearly', 'isYearlyProduct', `return ${expr};`);
  const later = new Date(Date.now() + 20 * 86_400_000).toISOString();
  const S = (o: Partial<Subscription>) => normalizeSub({ tier: 'pro', status: 'active', source: 'android', productId: 'mt_pro_monthly:p1m', expiresAt: later, trialUsed: true, updatedAt: '', ...o });
  const at = (o: Partial<Subscription>, yearly: boolean, upgrade = true, open = true) => { const sub = S(o); return run(upgrade, open, isStoreSub, sub, subPhase(sub), yearly, isYearlyProduct); };
  assert.equal(at({}, true), true, '월간을 쓰며 연간을 봄');
  assert.equal(at({}, false), false, '월간을 쓰며 월간을 봄');
  assert.equal(at({ productId: 'mt_pro_yearly:p1y' }, false), true, '연간을 쓰며 월간을 봄');
  assert.equal(at({ productId: 'mt_pro_yearly:p1y' }, true), false, '연간을 쓰며 연간을 봄');
  assert.equal(at({ status: 'trial', source: 'ios', productId: 'mt_pro_monthly_wait3m' }, true), true, '무료 기간 중');
  assert.equal(at({ status: 'canceled' }, true), true, '취소해 둠');
  assert.equal(at({ status: 'grace' }, true), false, '결제가 안 된 상태');
  assert.equal(at({ source: 'promo', productId: 'CODE' }, true), false, '초대 코드로 받은 사람은 바꿀 스토어 구독이 없다');
  assert.equal(at({}, true, false), false, '맥스를 쓰거나 다른 스토어에서 산 사람');
  assert.equal(at({}, true, true, false), false, '스토어에 연간이 없으면');
  // 애플은 다음 결제일까지 옛 상품으로 알려 온다 — 바꾸기로 한 뒤 같은 버튼이 또 눌리지 않게
  assert.match(src, /if \(r && period\) setAsked\(picked\); return r;/);
  assert.match(src, /disabled=\{!!busy \|\| asked === picked \|\|/);
});

test('주기만 바꾸는 말에는 날짜가 있고, 지금 결제된다고 하지 않는다', () => {
  for (const s of [
    '지금 구독은 {date}까지 그대로 쓰시고, 그날부터 1년마다 {price} 자동 결제',
    '지금 구독은 {date}까지 그대로 쓰시고, 그날부터 매월 {price} 자동 결제',
    '{date}부터 연간으로 바뀌어요. 그때까지는 지금 구독 그대로예요.',
    '{date}부터 월간으로 바뀌어요. 그때까지는 지금 구독 그대로예요.',
    '바꾸시면 취소가 풀리고, {date}부터 결제돼요.',
  ]) assert.ok(src.includes(`'${s}'`), s);
});

test('무료 기간 중에 맥스로 올리면 한 번 묻는다. 권하는 답(채운 버튼)은 프리미엄이고, 결제는 맥스를 골랐을 때만', () => {
  const body = /function keepFreeFirst\(go: \(\) => void\) \{([\s\S]*?)\n  \}\n/.exec(src)?.[1];
  assert.ok(body, 'keepFreeFirst 를 못 찾음');
  type Btn = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
  const run = (o: { upgrade?: boolean; period?: boolean; inTrial?: boolean; left?: number | null; busy?: string | null }) => {
    const log: { asked?: Btn[]; title?: string; went: number } = { went: 0 };
    const v = { upgrade: true, period: false, inTrial: true, left: 87 as number | null, busy: null as string | null, ...o };
    new Function('go', 'busy', 'upgrade', 'period', 'inTrial', 'left', 'endDate', 't', 'showAlert', body)(
      () => { log.went += 1; }, v.busy, v.upgrade, v.period, v.inTrial, v.left, '3월 31일',
      (s: string, p: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k])),
      (title: string, message: string, buttons: Btn[]) => { log.title = `${title} | ${message}`; log.asked = buttons; });
    return log;
  };
  const ask = run({});
  assert.equal(ask.went, 0);
  assert.equal(ask.title, '남은 무료 87일이 끝나요 | 맥스에는 무료 기간이 없어서 바로 결제가 시작돼요.\n프리미엄으로 쓰시면 3월 31일까지 무료예요.');
  assert.equal(ask.asked![mainIndex(ask.asked!)].text, '프리미엄으로 계속');
  ask.asked!.find((b) => b.text === '프리미엄으로 계속')!.onPress?.();
  assert.equal(ask.went, 0, '계속을 누르면 아무 일도 없다');
  ask.asked!.find((b) => b.text === '맥스로 올리기')!.onPress!();
  assert.equal(ask.went, 1);
  // 잃을 무료가 없는 사람에게는 묻지 않는다
  for (const o of [{ period: true }, { inTrial: false }, { upgrade: false }, { left: null }]) {
    const r = run(o);
    assert.equal(r.went, 1, JSON.stringify(o)); assert.equal(r.asked, undefined);
  }
  assert.deepEqual(run({ busy: 'buy' }), { went: 0 }, '결제 중에는 두 번 눌리지 않는다');
  assert.match(src, /onPress=\{\(\) => keepFreeFirst\(\(\) => run\('buy',/);
});

test('맥스에서 내리는 길은 스토어마다 다르다 — 결제가 이어지는 맥스에게만, 그 스토어에서 되는 말로', () => {
  const block = /const downHint = ([\s\S]*?);\n/.exec(src)?.[1] ?? '';
  assert.match(block, /^phase === 'renews' && isMaxProduct\(sub\.productId\) && !elsewhere/);
  const [ios, android] = block.split("sub.source === 'ios'")[1].split('\n      : ');
  assert.doesNotMatch(ios, /해지해/); // 아이폰은 해지하지 않고 App Store 구독 화면에서 바로 고른다
  assert.match(android, /해지해 주세요/);
});
