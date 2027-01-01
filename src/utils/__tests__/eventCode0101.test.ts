/**
 * 인스타 10만 이벤트 코드(2027-01-01) — 누구에게 무엇을 주나(서버 eventPure.ts) · 구글 결제일 미루기 · 애플 날짜 · 앱이 보일 것(utils/eventBonus.ts).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as app from '../eventBonus';
import { trialStart } from '../didWell';
import { normalizeSub } from '../subscription';
import * as srv from '../../../functions/src/subPure';
import { addMonth, appleBonus, bonusWaiting, canDefer, deferPlan, eventFor, retryIn } from '../../../functions/src/eventPure';
import { nextStoreSub, sameSub, type RcSub, type RcSubscriber } from '../../../functions/src/storePure';

const H = 3_600_000;
const D = 24 * H;
const T0 = Date.parse('2027-01-05T03:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();
const sub = (over: Partial<srv.Subscription> = {}): srv.Subscription => ({ ...srv.FREE_SUB, ...over });
const live = (over: Partial<srv.Subscription> = {}): srv.Subscription =>
  sub({ tier: 'pro', status: 'trial', expiresAt: iso(T0 + 9 * D), source: 'android', productId: 'mt_pro_monthly:monthly', trialUsed: true, ...over });
const who = (s: srv.Subscription, o: { again?: boolean; others?: number[] } = {}) => eventFor({ sub: s, again: !!o.again, others: o.others ?? [], now: T0 });
const no = (why: string) => ({ do: 'no', why });

test('새로 온 사람은 1개월로 시작하고, 14일 무료 · 결제 중인 프리미엄 · 1개월 대기자는 1개월을 더 받는다', () => {
  assert.deepEqual(who(sub()), { do: 'start' });
  assert.deepEqual(who(sub({ waitlist: 'none' })), { do: 'start' });
  for (const source of ['android', 'ios'] as const) {
    assert.deepEqual(who(live({ source })), { do: 'add' }, `14일 무료 ${source}`);
    assert.deepEqual(who(live({ source, status: 'active' })), { do: 'add' }, `결제 중 ${source}`);
    assert.deepEqual(who(live({ source, status: 'canceled' })), { do: 'add' }, `해지 예약 ${source}`);
    assert.deepEqual(who(live({ source, waitlist: 'claimed', waitlistDays: 30 })), { do: 'add' }, `1개월 대기자 이용 중 ${source}`);
  }
  assert.deepEqual(who(sub({ waitlist: 'eligible', waitlistDays: 30 })), { do: 'add' });
});

test('3개월 무료를 받은 사람은 어떤 모습이어도 대상이 아니다', () => {
  assert.deepEqual(who(sub({ waitlist: 'eligible', waitlistDays: 90 })), no('three'));
  assert.deepEqual(who(sub({ waitlist: 'eligible' })), no('three'), '일수가 없으면 3개월로 본다');
  assert.deepEqual(who(live({ waitlist: 'claimed', waitlistDays: 90 })), no('three'));
  assert.deepEqual(who(sub({ waitlist: 'claimed', waitlistDays: 90 })), no('three'), '끝난 뒤에도');
  assert.deepEqual(who(sub(), { others: [90] }), no('three'), '12월 코드 90일');
  assert.deepEqual(who(live({ source: 'promo', plan: 'max' }), { others: [90] }), no('three'));
});

test('맥스 · 관리자 지급 · 이미 쓴 사람은 까닭과 함께 막는다', () => {
  assert.deepEqual(who(live({ plan: 'max', productId: 'mt_max_monthly:monthly' })), no('max'));
  assert.deepEqual(who(live({ source: 'promo', productId: null })), no('given'));
  assert.deepEqual(who(sub({ waitlist: 'claimed', waitlistDays: 30 })), no('ended'));
  assert.deepEqual(who(sub(), { others: [30] }), no('ended'));
  assert.deepEqual(who(sub({ waitlist: 'eligible', waitlistDays: 30, waitlistFrom: 'code' })), no('code'));
});

test('같은 코드를 또 넣으면 남은 것이 있을 때만 이어서 안내한다', () => {
  assert.deepEqual(who(live({ bonusDays: 30 }), { again: true }), { do: 'keep' });
  assert.deepEqual(who(sub({ waitlist: 'eligible', waitlistDays: 30, waitlistFrom: 'code' }), { again: true }), { do: 'keep' });
  assert.deepEqual(who(live({ bonusDays: 30, bonusFrom: iso(T0) }), { again: true }), no('again'));
  assert.deepEqual(who(live({ waitlist: 'claimed', waitlistDays: 30, waitlistFrom: 'code' }), { again: true }), no('again'), '이벤트로 시작해 쓰는 중');
});

test('구글 결제일은 프리미엄 이용 중에만 미룬다', () => {
  const b = { bonusDays: 30 };
  assert.equal(canDefer(live(b), T0), true);
  assert.equal(canDefer(live({ ...b, status: 'active' }), T0), true);
  for (const over of [{ status: 'canceled' }, { status: 'grace' }, { source: 'ios' }, { plan: 'max' }, { expiresAt: iso(T0 - 1) }, { bonusFrom: iso(T0) }] as Partial<srv.Subscription>[]) {
    assert.equal(canDefer(live({ ...b, ...over }), T0), false, JSON.stringify(over));
  }
  assert.equal(canDefer(live(), T0), false, '받을 것이 없다');
});

test('결제일 미루기: 답을 못 들어 다시 보내도 두 번 늘어나지 않는다', () => {
  const end = iso(T0 + 9 * D);
  const first = deferPlan(end, 30);
  assert.deepEqual(first, { from: end, target: iso(T0 + 39 * D), done: false });
  assert.deepEqual(deferPlan(end, 30, first), first, '아직 안 늘어났으면 같은 날짜로');
  assert.deepEqual(deferPlan(iso(T0 + 39 * D), 30, first), { ...first, done: true }, '이미 늘어나 있으면 끝');
  // 그새 한 달이 결제돼 끝나는 날이 바뀌었으면 거기서 새로
  const paid = iso(T0 + 30 * D);
  assert.deepEqual(deferPlan(paid, 30, first), { from: paid, target: iso(T0 + 60 * D), done: false });
  assert.equal(retryIn(1), 10 * 60_000);
  assert.equal(retryIn(2), 20 * 60_000);
  assert.equal(retryIn(30), D, '하루를 넘지 않는다');
});

test('애플의 한 달: 없는 날은 그 달의 마지막 날로', () => {
  assert.equal(addMonth('2027-01-14T03:00:00.000Z'), '2027-02-14T03:00:00.000Z');
  assert.equal(addMonth('2027-01-31T03:00:00.000Z'), '2027-02-28T03:00:00.000Z');
  assert.equal(addMonth('2027-12-31T03:00:00.000Z'), '2028-01-31T03:00:00.000Z');
});

const rc = (r: RcSub, product = 'mt_pro_monthly'): RcSubscriber => ({
  entitlements: { pro: { product_identifier: product, expires_date: r.expires_date, grace_period_expires_date: r.grace_period_expires_date } },
  subscriptions: { [product]: r },
});
const apple = (over: Partial<srv.Subscription> = {}) => live({ source: 'ios', productId: 'mt_pro_monthly', bonusDays: 30, ...over });

test('아이폰: 받은 뒤에는 한 달 뒤를 보이고, 끝난 뒤에 받은 사람에게는 한 달을 또 더하지 않는다', () => {
  const end = iso(T0 + 9 * D);
  assert.deepEqual(appleBonus(apple(), end, T0), { bonusFrom: end, expiresAt: addMonth(end) });
  assert.deepEqual(appleBonus(apple(), '', T0), { bonusFrom: end, expiresAt: addMonth(end) }, '앱이 날짜를 못 보냈을 때');
  assert.deepEqual(appleBonus(apple({ status: 'canceled' }), end, T0), { bonusFrom: end }, '취소가 풀린 것이 아직 안 보이면 날짜는 그대로');
  const past = iso(T0 - 3 * D);
  assert.deepEqual(appleBonus(apple({ expiresAt: iso(T0 + 31 * D) }), past, T0), { bonusFrom: past });
  assert.equal(appleBonus(apple({ bonusFrom: end }), end, T0), null, '이미 적었다');
  assert.equal(appleBonus(live({ bonusDays: 30 }), end, T0), null, '안드로이드');
});

test('아이폰: 애플이 옛 날짜를 주는 동안은 한 달 뒤를 보이고, 취소하면 원래 날짜로, 1개월이 시작되면 애플 날짜로', () => {
  const end = iso(T0 + 9 * D);
  const got = apple({ bonusFrom: end, expiresAt: addMonth(end) });
  const trial: RcSub = { store: 'app_store', period_type: 'trial', expires_date: end, purchase_date: iso(T0 - 5 * D) } as RcSub;
  const same = nextStoreSub(got, rc(trial), T0)!;
  assert.equal(same.expiresAt, addMonth(end));
  assert.equal(same.bonusDays, 30);
  assert.equal(same.bonusFrom, end);
  assert.equal(sameSub(same, got), true, '바뀐 것이 없으면 다시 쓰지 않는다');
  const off = nextStoreSub(got, rc({ ...trial, unsubscribe_detected_at: iso(T0) } as RcSub), T0)!;
  assert.equal(off.status, 'canceled');
  assert.equal(off.expiresAt, end);
  const began = nextStoreSub(got, rc({ ...trial, period_type: 'normal', price: { amount: 0 }, expires_date: addMonth(end) } as RcSub), T0 + 10 * D)!;
  assert.equal(began.expiresAt, addMonth(end), '시작된 뒤에는 더하지 않는다');
  assert.equal(nextStoreSub(apple(), rc(trial), T0)!.expiresAt, end, '아직 안 받은 사람');
});

test('더 받을 것은 sub 를 새로 쓸 때도 남고, 앱과 서버가 같은 값을 읽는다', () => {
  const s = live({ bonusDays: 30, bonusFrom: iso(T0), waitlist: 'claimed', waitlistDays: 30, maxUntil: iso(T0 + D) });
  assert.deepEqual(srv.keepOf(s), { waitlist: 'claimed', waitlistDays: 30, maxUntil: s.maxUntil, bonusDays: 30, bonusFrom: s.bonusFrom });
  for (const raw of [s, { ...s, bonusDays: '30' }, { ...s, bonusDays: -1, bonusFrom: 'x' }, {}]) {
    const a = normalizeSub(raw), b = srv.normalizeSub(raw);
    assert.equal(a.bonusDays, b.bonusDays);
    assert.equal(a.bonusFrom, b.bonusFrom);
    assert.equal(app.bonusWaiting(a), bonusWaiting(b));
  }
});

// ─── 앱 ─────────────────────────────────────────────────────────────────
const A = (s: srv.Subscription) => s as unknown as Parameters<typeof app.bonusStep>[0] & object;

test('앱: 남은 1개월을 받는 길은 스토어와 지금 상태로 갈린다', () => {
  const step = (s: srv.Subscription, os: string) => app.bonusStep(A(s), os, T0);
  assert.equal(step(live(), 'android'), null);
  assert.equal(step(live({ bonusDays: 30 }), 'android'), 'soon');
  assert.equal(step(live({ bonusDays: 30, status: 'canceled' }), 'android'), 'resume');
  assert.equal(step(apple(), 'ios'), 'tap');
  assert.equal(step(apple(), 'web'), 'iphone');
  assert.equal(step(apple({ tier: 'free', status: 'expired', expiresAt: iso(T0 - D) }), 'ios'), 'tap', '끝난 뒤에도 받을 수 있다');
  assert.equal(step(sub({ waitlist: 'eligible', waitlistDays: 30, bonusDays: 30 }), 'ios'), 'start');
  assert.equal(step(apple({ bonusFrom: iso(T0) }), 'ios'), null);
  assert.equal(step(apple({ plan: 'max', productId: 'mt_max_monthly' }), 'ios'), null);
});

test('앱: 아이폰에서 1개월이 시작되기 전에 취소하면 그 1개월은 없다', () => {
  const end = iso(T0 + 9 * D);
  const got = A(apple({ bonusFrom: end, expiresAt: addMonth(end) }));
  assert.equal(app.bonusAhead(got, T0), true);
  assert.equal(app.cancelEndsAt(got, T0), end);
  assert.equal(app.bonusAhead(got, T0 + 10 * D), false);
  assert.equal(app.cancelEndsAt(got, T0 + 10 * D), addMonth(end));
  const google = A(live({ bonusDays: 30, bonusFrom: end, expiresAt: iso(T0 + 39 * D) }));
  assert.equal(app.cancelEndsAt(google, T0), iso(T0 + 39 * D), '구글은 미룬 날까지 그대로 쓴다');
});

test('앱: 코드 칸은 아이폰에 없고, 3개월 · 맥스 · 이미 받은 사람에게도 없다', () => {
  const box = (s: srv.Subscription, os: string, pro: boolean, now = T0) => app.codeBox(A(s), { os, pro, now });
  assert.equal(box(sub(), 'android', false), true);
  assert.equal(box(sub(), 'ios', false), false);
  assert.equal(box(live(), 'ios', true), false);
  assert.equal(box(live(), 'android', true), true);
  assert.equal(box(live(), 'web', true), true);
  assert.equal(box(live(), 'android', true, app.CODE_BOX_UNTIL), false, '이벤트가 지나면 이용 중인 사람에게는 닫힌다');
  assert.equal(box(sub(), 'android', false, app.CODE_BOX_UNTIL), true, '무료 계정의 코드 칸은 전부터 있던 것');
  assert.equal(box(sub({ waitlist: 'eligible', waitlistDays: 30 }), 'android', false), true);
  assert.equal(box(sub({ waitlist: 'eligible', waitlistDays: 90 }), 'android', false), false);
  assert.equal(box(live({ waitlist: 'claimed', waitlistDays: 90 }), 'android', true), false);
  assert.equal(box(live({ plan: 'max', productId: 'mt_max_monthly' }), 'android', true), false);
  assert.equal(box(live({ bonusDays: 30 }), 'android', true), false);
  assert.equal(box(live({ source: 'promo' }), 'android', true), false);
});

test('앱: 주소의 코드는 모양이 맞을 때만 받고, 이벤트 코드는 서버가 받는 모양이다', () => {
  assert.equal(app.linkCode('mf100k'), 'MF100K');
  assert.equal(app.linkCode([' MF100K ']), 'MF100K');
  for (const bad of [undefined, '', 'AB', 'MF100K;drop', '010-1234 5678', 'A'.repeat(50)]) assert.equal(app.linkCode(bad), null, String(bad));
  assert.equal(app.linkCode(app.EVENT_CODE), app.EVENT_CODE);
});

test('무료가 시작된 때는 더하기 전의 날에서 거슬러 간다', () => {
  const plain = live({ source: 'ios', productId: 'mt_pro_monthly' });
  const more = { ...plain, bonusDays: 30, bonusFrom: plain.expiresAt!, expiresAt: iso(T0 + 39 * D) };
  assert.equal(trialStart(A(more)), trialStart(A(plain)));
});

test('스토어에 넘기는 이름이 문서와 같다', () => {
  const doc = readFileSync('docs/대기자-혜택-스토어-설정.md', 'utf8');
  for (const [product, id] of Object.entries(app.EVENT_IOS)) assert.ok(doc.includes(`\`${product}\` → \`${id}\``), id);
  assert.equal(new Set(Object.values(app.EVENT_IOS)).size, 2, '애플은 한 그룹에서 같은 이름을 두 번 못 쓴다');
  assert.match(doc, new RegExp(app.EVENT_CODE));
});
