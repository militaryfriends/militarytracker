/**
 * 구독 화면에서 지금 무엇을 고르고 있나(12/25) — 화면(app/subscribe.tsx)은 이 답을 그리기만 한다.
 * 두 요금제 · 두 주기 · 이용 상태가 겹치는 자리라 화면 안에 두면 경우를 빠뜨린다. 경우 표는 planPick1225.test.ts.
 *
 *  · 연간은 스토어에 있고 지금 파는 것만(entitlements.ts onSale). 출시 때는 맥스뿐이다(12/25 대표)
 *  · 두 요금제 모두 연간이 있으면 표 위에서 한꺼번에, 맥스에만 있으면 맥스를 고른 뒤 표 아래에서 고른다 —
 *    프리미엄을 보는 사람에게는 고를 것이 하나도 늘지 않는다
 *  · 연간이 없는 요금제의 칸은 [연간]을 눌러도 바뀌지 않는다('준비 중'이 뜨고 결제 버튼이 막히던 것)
 */
import { isMaxProduct, isYearlyProduct, onSale, switchKind, type SubProduct } from '../config/entitlements';
import type { Subscription } from '../types';
import { yearlyMath } from './pricing';
import { isStoreSub, subPhase } from './subscription';
import { listedProductId } from './waitlistOffer';

export type Tier = 'premium' | 'max';

export interface PlanPick {
  /** 표의 두 칸 — [프리미엄, 맥스] */
  cols: [SubProduct, SubProduct];
  /** 고른 칸. 올리는 사람은 맥스 하나만 살 수 있다 */
  tier: Tier;
  /** 결제 버튼이 사는 상품 */
  product: SubProduct;
  /** 월간 상품 — 무료 뒤 가격 · 절약 계산이 여기서 나온다 */
  month: Record<Tier, SubProduct>;
  /** [연간 · 월간]을 둘 자리 — both 표 위, max 표 아래(맥스만), null 없음 */
  toggle: 'both' | 'max' | null;
  /** 그 자리에 적을 절약 비율(%) — 원화가 아니거나 계산할 수 없으면 0 */
  save: number;
  /** 쓰는 요금제의 월간 ↔ 연간만 바꾸는 중 — 다음 결제일부터 바뀐다 */
  period: boolean;
  /** 표가 지금 쓰는 주기와 다른 쪽을 보인다 — '지금'을 붙이지 않는다 */
  away: boolean;
}

export function planPick(o: {
  products: readonly SubProduct[];
  /** 앱 결제를 할 수 있나 — 웹 · 스토어 전에는 연간을 보이지 않는다 */
  store: boolean;
  sub: Subscription;
  pro: boolean;
  max: boolean;
  /** 프리미엄을 쓰며 맥스로 올릴 수 있는 사람 */
  upgrade: boolean;
  /** PREMIUM 을 쓰며 월간 ↔ 연간을 바꿀 수 있는 사람(1/3 — 맥스를 팔지 않아도 주기는 바꾼다) */
  turn?: boolean;
  /** 이 휴대폰의 스토어에서 바꿀 수 있는 사람 — 관리자 · 다른 스토어에서 산 사람이 아니다 */
  here: boolean;
  /** 고를 것이 있는 사람 — 무료 자격이 있거나 이미 맥스인 사람은 아니다 */
  choosing: boolean;
  /** 누른 칸 */
  tier: Tier;
  /** 누른 주기 — 연간이면 true */
  yearly: boolean;
  /** 지금 파는 상품인가 — 화면은 주지 않는다. 시험에서 프리미엄 연간을 여는 날을 미리 본다 */
  sale?: (p: SubProduct) => boolean;
}): PlanPick {
  const { products, sub, sale = onSale } = o;
  const of = (tr: Tier) => (p: SubProduct) => isMaxProduct(p.id) === (tr === 'max');
  const months = products.filter((p) => !p.yearly);
  const month: Record<Tier, SubProduct> = { premium: months.find(of('premium')) ?? months[0], max: months.find(of('max')) ?? months[0] };
  const year = (tr: Tier) => (o.store ? products.find((p) => p.yearly && sale(p) && of(tr)(p)) : undefined);
  // 이미 내고 있는 연간 — 지금은 안 파는 상품이어도 그 사람 칸에는 그 값을 보인다
  const own = o.pro ? products.find((p) => p.yearly && p.id === listedProductId(sub.productId)) : undefined;
  const col = (tr: Tier): SubProduct => {
    const y = year(tr);
    if (y) return o.yearly ? y : month[tr];
    return own && of(tr)(own) ? { ...own, unavailable: undefined } : month[tr];
  };

  // 주기는 결제가 이어지거나 취소해 둔 스토어 구독만 바꿀 수 있다 — 결제 실패 · 초대 코드는 바꿀 결제가 없다
  const live = o.here && isStoreSub(sub) && (subPhase(sub) === 'renews' || sub.status === 'canceled');
  const other = o.yearly !== isYearlyProduct(sub.productId);
  // 프리미엄은 다른 주기를 열었을 때만 자기 칸도 고를 수 있다. 맥스는 고를 칸이 하나라 늘 맥스다
  const canTurn = !!o.turn && live && !!year('premium') && !isMaxProduct(sub.productId);
  const turnPremium = (o.upgrade || canTurn) && live && other && !!year('premium');
  const turnMax = o.max && live && isMaxProduct(sub.productId) && !!year('max');
  // 그 밖에 올리는 사람이 살 것은 맥스 하나다 — 프리미엄을 막 산 화면 뒤에 '맥스로 올리기 · 연 ₩79,000'(프리미엄 가격)이 남았다(12/25)
  const tier: Tier = turnMax || (o.upgrade && !(turnPremium && o.tier === 'premium')) ? 'max' : o.tier;
  const product = col(tier);
  const period = (turnPremium || turnMax) && switchKind(sub.productId, product.id) === 'period';

  const toggle = o.choosing ? (year('premium') ? 'both' : tier === 'max' && year('max') ? 'max' : null) : turnMax ? 'max' : canTurn ? 'both' : null;
  const pct = (tr: Tier) => {
    const y = year(tr);
    const m = month[tr];
    return y?.currency === 'KRW' && y.amount && m.amount ? yearlyMath(y.amount, m.amount)?.savePct ?? 0 : 0;
  };
  const save = toggle === 'both' ? Math.max(pct('premium'), pct('max')) : toggle === 'max' ? pct('max') : 0;
  return { cols: [col('premium'), col('max')], tier, product, month, toggle, save, period, away: turnPremium || period };
}
