/**
 * 완주 보상 = 맥스 이용권(2026-12-25 대표) — 사람마다 구독 위에 어떻게 얹히나, 끝난 뒤 무엇으로 돌아가나, 화면 글.
 * 서버 규칙(functions/src/rewardPure.ts · storePure.ts · subPure.ts)과 앱 판정(src/utils/subscription.ts · progress.ts)이 같은 답을 내는지 같이 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as app from '../subscription';
import { doingLine, endRow, givenLine, parseReward, rewardOn, rewardSpan, startLines, voucherLine, REWARD_PLAN } from '../rewardText';
import { subNotices } from '../subNotice';
import { checkinSchedule } from '../../components/body/progress';
import { useLangStore } from '../../i18n';
import * as srv from '../../../functions/src/subPure';
import { nextStoreSub, sameSub, type RcSub, type RcSubscriber } from '../../../functions/src/storePure';
import {
  REWARD_PLAN as SRV_PLAN, afterMax, knowsMaxReward, mayHaveMovedOn, rewardCheck, rewardConfig, rewardReach, rewardSub, spacedCount,
} from '../../../functions/src/rewardPure';

const H = 3_600_000;
const D = 24 * H;
const T0 = Date.parse('2027-07-05T03:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();
const sub = (over: Partial<srv.Subscription> = {}): srv.Subscription => ({ ...srv.FREE_SUB, ...over });
const stored = (s: Omit<srv.Subscription, 'updatedAt'>, at = T0): srv.Subscription => srv.normalizeSub(JSON.parse(JSON.stringify({ ...s, updatedAt: iso(at) })));
const give = (cur: srv.Subscription, days = 90, now = T0) => {
  const { sub: put, ...v } = rewardSub(cur, days, 'reward:p1', now);
  return { v, sub: put ? stored(put, now) : cur };
};
/** 이 날의 요금제 — 서버와 앱이 같은 답이어야 한다 */
const planOn = (s: srv.Subscription, days: number, from = T0): string => {
  const now = from + days * D;
  const mine = app.planOf(app.normalizeSub(s), now);
  assert.equal(mine, srv.isMaxSub(s, now) ? 'max' : srv.isProSub(s, now) ? 'premium' : 'free', `${days}일째 앱과 서버가 다르다`);
  return mine;
};
const paid = (over: Partial<srv.Subscription> = {}) => sub({
  tier: 'pro', status: 'active', source: 'ios', productId: 'mt_pro_monthly', trialUsed: true, expiresAt: iso(T0 + 12 * D), checkedAt: iso(T0 - H), ...over,
});
/** RevenueCat 답 하나 */
const rc = (product: string, r: RcSub): RcSubscriber => {
  const ent = { product_identifier: product, expires_date: r.expires_date };
  return { entitlements: { pro: ent, ...(product.startsWith('mt_max') ? { max: { ...ent } } : {}) }, subscriptions: { [product]: r } };
};
/** 스토어 소식을 받아 적은 뒤(revenuecat.ts syncStore 와 같이: 바뀌었으면 새 값 + 물은 때) */
const synced = (cur: srv.Subscription, s: RcSubscriber, now: number): srv.Subscription => {
  const n = nextStoreSub(cur, s, now);
  return n && !sameSub(cur, n) ? stored({ ...n, checkedAt: iso(now) }, now) : { ...cur, checkedAt: iso(now) };
};

// ─── ① 사람마다 ───────────────────────────────────────────────────────────
test('무료 사용자: 카드 없이 맥스를 쓰고 끝나면 무료 — 다시 결제되는 것도, 결제 알림도 없다', () => {
  for (const cur of [sub(), sub({ status: 'expired', source: 'ios', productId: 'mt_pro_monthly', expiresAt: iso(T0 - 3 * D), checkedAt: iso(T0 - D), trialUsed: true })]) {
    const g = give(cur, 30);
    assert.deepEqual(g.v, { mode: 'max', until: iso(T0 + 30 * D), after: 'free' });
    assert.deepEqual([0, 29, 30, 60].map((d) => planOn(g.sub, d)), ['max', 'max', 'free', 'free']);
    assert.equal(app.subPhase(app.normalizeSub(g.sub), T0), 'gift');
    assert.deepEqual(subNotices(app.normalizeSub(g.sub), T0), []);
    assert.equal(g.sub.trialUsed, cur.trialUsed);
    assert.equal(g.sub.checkedAt, cur.checkedAt);
  }
});

test('프리미엄을 결제 중: 구독 · 상품 · 결제일은 그대로, 맥스만 얹힌다. 끝나면 저절로 프리미엄', () => {
  const cur = paid();
  const g = give(cur);
  assert.deepEqual(g.v, { mode: 'max', until: iso(T0 + 90 * D), after: 'premium' });
  for (const k of ['tier', 'status', 'source', 'productId', 'expiresAt', 'trialUsed', 'checkedAt'] as const) assert.equal(g.sub[k], cur[k], k);
  // 그 사이 스토어가 매달 갱신돼도 맥스 기간은 남는다
  let s = g.sub;
  for (const day of [12, 42, 72, 102]) s = synced(s, rc('mt_pro_monthly', { store: 'app_store', period_type: 'normal', expires_date: iso(T0 + (day + 30) * D) }), T0 + day * D);
  assert.deepEqual([80, 89, 90, 120].map((d) => planOn(s, d)), ['max', 'max', 'premium', 'premium']);
  assert.equal(s.productId, 'mt_pro_monthly');
});

test('프리미엄을 쓰다 해지하거나 결제가 끊겨도 받은 날까지는 맥스, 그 뒤 무료', () => {
  const s0 = give(paid()).sub;
  const gone: [string, RcSubscriber][] = [
    ['기간 끝', rc('mt_pro_monthly', { store: 'app_store', period_type: 'normal', expires_date: iso(T0 + 12 * D), unsubscribe_detected_at: iso(T0 + D) })],
    ['스토어에서 사라짐', { entitlements: {}, subscriptions: {} }],
  ];
  for (const [name, answer] of gone) {
    const s = synced(s0, answer, T0 + 13 * D);
    assert.deepEqual([s.source, s.status, s.expiresAt, s.plan, s.trialUsed], ['promo', 'active', iso(T0 + 90 * D), 'max', true], name);
    assert.deepEqual([13, 89, 90].map((d) => planOn(s, d)), ['max', 'max', 'free'], name);
    assert.equal(app.subPhase(app.normalizeSub(s), T0 + 13 * D), 'gift', name);
    // 같은 답을 또 받아도 그대로, 다시 구독하면 남은 맥스가 이어진다
    assert.equal(nextStoreSub(s, answer, T0 + 20 * D), null, name);
    const back = synced(s, rc('mt_pro_monthly', { store: 'app_store', period_type: 'normal', expires_date: iso(T0 + 50 * D) }), T0 + 20 * D);
    assert.deepEqual([back.source, back.productId, back.maxUntil], ['ios', 'mt_pro_monthly', iso(T0 + 90 * D)], name);
  }
  // 이미 '만료'로 적힌 뒤에 알게 돼도 남은 기간은 돌려준다. 받은 것이 없던 사람은 예전 그대로 만료
  const late = { ...s0, tier: 'free' as const, status: 'expired' as const };
  assert.equal(planOn(synced(late, gone[1][1], T0 + 13 * D), 14), 'max');
  assert.equal(planOn(synced(paid(), gone[0][1], T0 + 13 * D), 14), 'free');
  assert.equal(planOn(synced({ ...s0, maxUntil: iso(T0 + 5 * D) }, gone[0][1], T0 + 13 * D), 14), 'free');
});

test('맥스를 결제 중: 구독은 건드리지 않고 따로 처리한다 — 해지 예약이면 낸 기간 뒤에 붙는다', () => {
  const max = paid({ plan: 'max', productId: 'mt_max_monthly' });
  for (const status of ['active', 'trial', 'grace'] as const) assert.deepEqual(rewardSub({ ...max, status }, 90, 'x', T0), { mode: 'queued' }, status);
  const g = give({ ...max, status: 'canceled' }, 90);
  assert.deepEqual(g.v, { mode: 'max', until: iso(T0 + 102 * D), after: 'free' });
  const end = synced(g.sub, rc('mt_max_monthly', { store: 'app_store', expires_date: iso(T0 + 12 * D), unsubscribe_detected_at: iso(T0) }), T0 + 12 * D + H);
  assert.deepEqual([11, 13, 101, 102].map((d) => planOn(end, d)), ['max', 'max', 'max', 'free']);
  // 기한 없는 맥스(관리자 지급)는 더 줄 것이 없다
  assert.deepEqual(rewardSub(sub({ tier: 'pro', status: 'active', source: 'admin', plan: 'max' }), 90, 'x', T0), { mode: 'kept' });
});

test('코드 · 대기자로 받은 기간은 줄지 않는다 — 맥스는 뒤로 늘고, 프리미엄은 남은 날이 뒤로 밀린다', () => {
  const code = give(sub({ tier: 'pro', status: 'active', source: 'promo', plan: 'max', productId: 'code', expiresAt: iso(T0 + 20 * D) }), 30);
  assert.deepEqual(code.v, { mode: 'max', until: iso(T0 + 50 * D), after: 'free' });
  const prem = give(sub({ tier: 'pro', status: 'active', source: 'promo', productId: 'code', expiresAt: iso(T0 + 20 * D) }), 30);
  assert.deepEqual(prem.v, { mode: 'max', until: iso(T0 + 30 * D), after: 'premium' });
  assert.deepEqual([29, 30, 49, 50].map((d) => planOn(prem.sub, d)), ['max', 'premium', 'premium', 'free']);
  // 스토어 무료 기간(대기자 14일 등) 중이면 무료 · 자동 결제 약속은 그대로 두고 맥스만 얹는다
  const wait = give(paid({ status: 'trial', waitlist: 'claimed', waitlistDays: 14, waitlistFrom: 'code' }), 30);
  assert.deepEqual([wait.sub.status, wait.sub.waitlist, wait.sub.waitlistDays, wait.sub.expiresAt], ['trial', 'claimed', 14, iso(T0 + 12 * D)]);
  // 아직 안 쓴 무료 자격은 이용권을 받아도 남는다
  assert.equal(give(sub({ waitlist: 'eligible', waitlistDays: 90 })).sub.waitlist, 'eligible');
});

test('이용권 두 장은 겹치지 않고 이어진다', () => {
  const one = give(paid(), 30);
  const two = give(one.sub, 90, T0 + 10 * D);
  assert.equal(two.v.until, iso(T0 + 120 * D));
  const free = give(give(sub(), 30).sub, 30, T0 + 10 * D);
  assert.equal(free.v.until, iso(T0 + 60 * D));
});

test('받은 뒤 구독을 끊었으면 "그 뒤에는 프리미엄"이라고 하지 않는다', () => {
  const until = iso(T0 + 90 * D);
  const s = give(paid()).sub;
  assert.equal(afterMax(s, until, T0), 'premium');
  assert.equal(afterMax({ ...s, status: 'canceled' }, until, T0), 'free');
  assert.equal(afterMax(synced(s, {}, T0 + 13 * D), until, T0 + 13 * D), 'free');
  assert.equal(afterMax({ ...s, plan: 'max' }, until, T0), undefined); // 그 사이 맥스를 결제했다
});

test('스토어 확인: 구독이 끝나고 맥스만 남은 사람도 반나절마다 묻는다, 코드로만 쓰는 사람은 묻지 않는다', () => {
  const left = synced(give(paid()).sub, {}, T0 + 13 * D);
  assert.equal(srv.storeCheckDue(left, T0 + 13 * D + H), false);
  assert.equal(srv.storeCheckDue(left, T0 + 14 * D), true);
  assert.equal(srv.storeCheckDue(give(sub()).sub, T0 + 14 * D), false);
  // 앱도 그런 계정은 서버에 다시 묻는다(예전엔 기간이 끝날 때까지 묻지 않았다)
  assert.equal(app.recheckEvery(app.normalizeSub(left), T0 + 14 * D), 6 * H);
  assert.equal(app.recheckEvery(app.normalizeSub(give(sub()).sub), T0 + 14 * D), 6 * H);
  assert.equal(app.recheckEvery(app.normalizeSub(sub({ tier: 'pro', status: 'active', source: 'promo', productId: 'code', expiresAt: iso(T0 + 30 * D) })), T0), null);
});

// ─── ② 완주 판정 ─────────────────────────────────────────────────────────
const ON = rewardConfig({ enabled: true });
const S = Date.parse('2027-01-03T05:00:00.000Z');
const at = (days: number, hours = 0) => iso(S + days * D + hours * H);
/** 4주마다 빠짐없이 */
const slots = (n: number) => Array.from({ length: n }, (_, i) => at(28 * (i + 1)));
const check = (months: number, times: string[], day: number, over: { firstMonths?: number; others?: string[] } = {}) =>
  rewardCheck({ months, startedAt: iso(S), firstMonths: over.firstMonths }, times, ON, S + day * D, over.others);

test('마지막 달 체크인을 하면 그날 받는다 — 앱이 "프로젝트 완료"로 바꾸는 날과 같다', () => {
  assert.equal(check(6, slots(5), 141).why, 'running');
  assert.equal(check(6, slots(6), 168).why, 'ok'); // 기간 끝은 183일째
  assert.equal(check(12, slots(13), 364).why, 'ok');
  const late = check(6, [at(28), at(56), at(168)], 168);
  assert.deepEqual([late.why, late.need, late.have], ['checkins', 4, 3]);
});

test('앱의 "기간 끝"과 서버의 끝이 같은 날이다(6 ~ 24개월, 빠짐없이 · 한 번 거르고)', () => {
  for (let months = 6; months <= 24; months += 1) {
    for (const skip of [0, 2]) {
      const times: string[] = [];
      let lastMonth = 0;
      for (let day = 28; ; day += 28) {
        const sch = checkinSchedule(iso(S), times[times.length - 1] ?? null, lastMonth, months, S + day * D);
        const c = check(months, times, day);
        assert.equal(sch.ended, c.why !== 'running' && (times.length > 0 && lastMonth >= months || day > months * 30.44 + 28), `${months}개월 ${day}일`);
        if (sch.ended) { assert.equal(c.why, 'ok', `${months}개월 ${day}일 거름 ${skip}`); break; }
        assert.ok(c.reach, `${months}개월 ${day}일`);
        if (skip && day / 28 === skip) continue;
        times.push(at(day));
        lastMonth = sch.nextMonthIndex;
      }
    }
  }
});

test('끝나기 전에 다음 프로젝트로 갈아타면 받지 않고, 끝낸 뒤에 시작한 것은 상관없다', () => {
  assert.equal(check(6, slots(6), 170, { others: [at(100)] }).why, 'left');
  assert.equal(check(6, slots(6), 170, { others: [at(-40), at(169)] }).why, 'ok');
  // 겹쳐서 여러 개를 돌려도 한 기간에 하나만
  assert.equal(check(6, slots(6), 190, { others: [at(1)] }).why, 'left');
  assert.equal(check(6, slots(4), 200).why, 'left'); // 두 달 넘게 멈춘 뒤 날짜만 지났다
});

test('마지막 달에 앱의 "다음 몸 시작하기"를 누른 사람은 끝까지 한 것이다 — 마지막 체크인 전이라도', () => {
  // 앱이 그 버튼을 보여 주는 날부터다. 앱의 규칙이 바뀌면 서버(rewardPure.ts lastMonthFrom)도 같이 바꾼다
  assert.match(readFileSync('src/components/body/progress.ts', 'utf8'),
    /const month = Math\.floor\(days \/ MONTH_DAYS\) \+ 1;\n\s*const nextReady = sch\.ended \|\| month >= p\.months \|\| /);
  for (const months of [6, 9, 12, 15, 24]) {
    for (let day = 100; day <= months * 30.44; day += 1) {
      const shown = Math.floor(day / 30.44) + 1 >= months;
      const c = check(months, slots(Math.floor(day / 28)), day, { others: [at(day)] });
      if (shown) assert.equal(c.why, 'ok', `${months}개월 ${day}일`);
      else if (day < (months - 1) * 30.44 - 1) assert.equal(c.why, 'running', `${months}개월 ${day}일`);
    }
  }
  // 밤에 시작한 사람 — 335일째 새벽은 334일 남짓이지만 앱은 335일로 센다
  assert.equal(check(12, slots(11), 340, { others: [at(334, 2)] }).why, 'ok');
  // 버튼을 눌러도 조건은 그대로다: 횟수가 모자라거나, 두 달 넘게 멈췄거나, 그 전에 이미 갈아탔으면 아니다
  assert.equal(check(12, slots(12).slice(4), 340, { others: [at(339)] }).why, 'checkins');
  assert.equal(check(12, slots(9), 340, { others: [at(339)] }).why, 'left');
  assert.equal(check(12, slots(12), 340, { others: [at(200), at(339)] }).why, 'left');
  // 다른 프로젝트는 마지막 달에만 읽는다
  const c = check(12, slots(12), 340);
  assert.deepEqual([c.why, mayHaveMovedOn(c, S + 340 * D), mayHaveMovedOn(c, S + 300 * D)], ['running', true, false]);
  assert.equal(mayHaveMovedOn(check(12, slots(3), 90), S + 90 * D), false);
});

test('체크인 세기: 몰아서 한 것은 한 번, 앱이 받아 준 21일 간격은 다 센다, 끝난 뒤 늦은 것은 안 센다', () => {
  assert.equal(spacedCount([at(28), at(29), at(30)], iso(S)).n, 1);
  assert.equal(spacedCount([at(28, 14), at(49, 2)], iso(S)).n, 2); // 밤에 하고 21일 뒤 아침 — 스무 날 반
  const end = 6 * 30.44;
  assert.equal(check(6, [...slots(3), at(300)], 310).have, 3);
  assert.equal(check(6, [...slots(3), at(Math.ceil(end) + 20)], 310).have, 4);
});

test('이제 채울 수 없는 사람은 가려낸다', () => {
  const reach = (months: number, need: number, have: number, last: number | null, day: number) =>
    rewardReach({ t0: S, months, need, have, lastAt: last == null ? null : S + last * D }, S + day * D);
  assert.equal(reach(6, 4, 0, null, 0), true);
  assert.equal(reach(12, 9, 0, null, 0), true);
  assert.equal(reach(12, 9, 0, null, 200), false);
  assert.equal(reach(6, 4, 2, 56, 150), true); // 150일째, 그리고 기간이 끝나고 4주 안인 196일째
  assert.equal(reach(6, 4, 1, 28, 150), false);
  assert.equal(reach(6, 4, 4, 112, 120), true);
});

test('다시 계산해 기간이 짧아져도 처음 알려 준 맥스 기간보다 줄지 않는다', () => {
  const c = check(10, slots(11), 308, { firstMonths: 12 });
  assert.deepEqual([c.why, c.days, c.need], ['ok', 90, 7]);
  assert.equal(check(10, slots(11), 308).days, 30);
  assert.equal(check(15, slots(5), 141, { firstMonths: 12 }).days, 90);
});

// ─── ③ 화면 글 ───────────────────────────────────────────────────────────
/** 서버 답(functions/src/reward.ts 가 만드는 모양) */
const answer = (over: Record<string, unknown> = {}) => ({
  enabled: true, plan: 'max', ok: false, why: 'running', days: 90, need: 9, have: 3, reach: true, endsAt: at(365), given: null, ...over,
});

test('꺼져 있거나, 예전 서버이거나, 짧은 프로젝트면 아무 글도 없다', () => {
  assert.equal(REWARD_PLAN, SRV_PLAN);
  assert.ok(knowsMaxReward({ projectId: 'p', plan: REWARD_PLAN }));
  for (const old of [undefined, null, {}, { projectId: 'p' }, { plan: 'pro' }]) assert.equal(knowsMaxReward(old), false);
  for (const raw of [undefined, null, 'x', {}, { enabled: false }, answer({ enabled: 'true' }), answer({ plan: undefined }), answer({ days: 0, why: 'short' })]) {
    const r = parseReward(raw);
    assert.equal(r, null);
    assert.equal(startLines(r, 12), null);
    assert.equal(doingLine(r), null);
    assert.equal(endRow(r), null);
  }
  assert.equal(rewardOn(answer({ days: 0 })), true); // 켜져 있지만 이 프로젝트에는 없다 — 다음 프로젝트는 다시 묻는다
});

test('하는 중: 진짜 숫자와 조건을 같이, 채울 수 없으면 말하지 않는다', () => {
  const r = parseReward(answer({ have: 0 }));
  assert.deepEqual(startLines(r, 12), ['끝까지 하시면 맥스 3개월 이용권을 드려요', '12개월 동안 체크인 9번 이상이면 돼요']);
  assert.equal(doingLine(r), '체크인 9번 이상 하고 끝까지 하시면 맥스 3개월 이용권을 드려요.');
  assert.equal(doingLine(parseReward(answer())), '체크인 3번 하셨어요. 9번 이상 채우고 끝까지 하시면 맥스 3개월 이용권을 드려요.');
  assert.equal(doingLine(parseReward(answer({ have: 10 }))), '체크인 9번을 채우셨어요. 끝까지 이어 가시면 맥스 3개월 이용권을 드려요.');
  for (const over of [{ reach: false }, { why: 'checkins' }, { why: 'left' }, { why: 'ok', ok: true }, { given: { mode: 'kept', days: 90 } }]) {
    assert.equal(doingLine(parseReward(answer(over))), null);
    assert.equal(startLines(parseReward(answer(over)), 12), null);
  }
});

test('끝난 카드: 받기 전 · 받은 뒤 · 모자랄 때', () => {
  const now = Date.parse('2027-07-05T03:00:00.000Z');
  const row = (over: Record<string, unknown>) => endRow(parseReward(answer(over)), now);
  const ok = { ok: true, why: 'ok' };
  assert.deepEqual(row({ ...ok, will: { mode: 'max', until: iso(T0), after: 'premium' } }),
    { big: '맥스 3개월 이용권', sub: '받는 날부터 맥스로 쓰시고, 요금은 지금 그대로예요.', claim: true });
  assert.deepEqual(row({ ...ok, will: { mode: 'max', until: iso(T0), after: 'free' } }),
    { big: '맥스 3개월 이용권', sub: '받는 날부터 맥스로 쓰세요. 카드 등록도 자동 결제도 없어요.', claim: true });
  assert.equal(row({ ...ok, will: { mode: 'kept' } })?.claim, false);
  const until = '2027-10-03T03:00:00.000Z';
  assert.deepEqual(row({ given: { mode: 'max', until, after: 'premium', days: 90, at: iso(T0) } }),
    { big: '맥스 3개월 이용권', sub: '10월 3일까지 맥스로 쓰시고, 그 뒤에는 다시 프리미엄이에요. 요금은 지금 그대로예요.', claim: false });
  assert.match(row({ given: { mode: 'max', until, after: 'free', days: 90, at: iso(T0) } })!.sub, /끝나도 자동 결제는 없어요/);
  // 맥스를 결제 중인 사람 — 누르기 전과 누른 뒤의 글이 달라야 눌린 줄 안다
  assert.match(row({ given: { mode: 'queued', days: 90, at: iso(T0) } })!.sub, /^신청됐어요/);
  // 다 쓴 이용권은 남겨 두지 않는다
  assert.equal(endRow(parseReward(answer({ given: { mode: 'max', until, after: 'free', days: 90, at: iso(T0) } })), Date.parse(until) + H), null);
  assert.deepEqual(row({ why: 'checkins' }), { big: null, sub: '완주 보상(맥스 3개월 이용권)은 체크인을 9번 이상 하셨을 때 드려요. 이번엔 3번이었어요.', claim: false });
  assert.equal(row({ why: 'left' })?.big, null);
  for (const why of ['before', 'off', 'short']) assert.equal(row({ why }), null);
  assert.equal(givenLine({ mode: 'max', days: 30, at: '' }), '받았어요.');
});

test('구독 화면의 한 줄: 프리미엄을 결제하면서 이용권을 쓰는 사람에게만, 돌아가는 요금제는 서버와 같다', () => {
  const store = { tier: 'pro', status: 'active', source: 'android', productId: 'mt_pro_monthly:p1m' } as const;
  const now = T0 + D;
  const got = (over: Partial<srv.Subscription>, days = 30) => give(sub({ ...store, expiresAt: iso(T0 + 20 * D), ...over }), days).sub;
  const line = (s: srv.Subscription, at = now) => voucherLine(app.normalizeSub(s), at);
  assert.deepEqual(line(got({})), { line: '8월 4일까지 맥스로 쓰시고, 그 뒤에는 다시 프리미엄이에요. 요금은 지금 그대로예요.', last: false });
  // 해지해 둔 사람은 이용권이 끝나면 무료다 — 구독이 끝나는 날(7월 25일)과 날짜가 둘이 되지 않게 이 줄만 보인다
  assert.deepEqual(line(got({ status: 'canceled' })), { line: '8월 4일까지 맥스로 쓰세요. 끝나도 자동 결제는 없어요.', last: true });
  for (const over of [{}, { source: 'ios' as const }, { status: 'canceled' as const }, { status: 'canceled' as const, expiresAt: iso(T0 + 300 * D) },
    { status: 'grace' as const }, { source: 'promo' as const, productId: 'x', expiresAt: iso(T0 + 5 * D) }]) {
    const s = got(over);
    const after = afterMax(s, s.maxUntil!, now);
    // 해지해 둔 사람에게는 '요금은 지금 그대로'라고 하지 않는다 — 같은 상자가 '더 결제되지 않아요'라고 말한다
    const say = s.status === 'canceled' ? 'free' : after;
    assert.deepEqual(line(s), { line: givenLine({ mode: 'max', days: 30, at: '', until: s.maxUntil, after: say }, now), last: after === 'free' }, JSON.stringify(over));
  }
  // 이용권이 없거나 다 썼거나, 맥스를 결제하는 사람 · 맥스만 받은 사람(상자가 이미 맞는 말을 한다)에게는 붙이지 않는다
  for (const s of [sub({ ...store, expiresAt: iso(T0 + 20 * D) }), sub({ ...store, plan: 'max', expiresAt: iso(T0 + 20 * D), maxUntil: iso(T0 + 40 * D) }), give(sub()).sub, sub()]) assert.equal(line(s), null);
  assert.equal(line(got({ expiresAt: iso(T0 + 60 * D) }), T0 + 31 * D), null);
  assert.equal(voucherLine(null), null);
});

test('줄표 · 100% · 재촉하는 말이 없고, 영 · 일 · 중 사전에 모두 있다', () => {
  const text = readFileSync('src/utils/rewardText.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const said = [...text.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]);
  assert.ok(said.length >= 14, String(said.length));
  said.push('지난 프로젝트를 끝까지 하셔서 맥스 {v} 이용권을 드렸어요');
  for (const ko of said) assert.doesNotMatch(ko, /—|100|서두|마감|놓치|지금 바로|오늘만|구독 .*무료/, ko);
  for (const lang of ['en', 'ja', 'zh']) {
    const dict = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    for (const ko of said) {
      const v = dict[ko];
      assert.ok(v, `${lang} 사전에 없음: ${ko}`);
      assert.doesNotMatch(v, /[가-힣]|—|100/, `${lang}: ${v}`);
      assert.deepEqual((v.match(/\{\w+\}/g) ?? []).sort(), (ko.match(/\{\w+\}/g) ?? []).sort(), `${lang}: ${v}`);
    }
  }
});

test('다른 언어: 기간 말이 문장에 맞게 붙는다', () => {
  const was = useLangStore.getState().lang;
  const r = parseReward(answer());
  const say = (lang: 'en' | 'ja' | 'zh') => { useLangStore.setState({ lang }); return [rewardSpan(30), rewardSpan(90), rewardSpan(45), doingLine(r)]; };
  try {
    assert.deepEqual(say('en').slice(0, 3), ['1 month', '3 months', '45 days']);
    assert.deepEqual(say('ja').slice(0, 3), ['1か月', '3か月', '45日']);
    assert.deepEqual(say('zh').slice(0, 3), ['1个月', '3个月', '45天']);
    for (const l of ['en', 'ja', 'zh'] as const) assert.doesNotMatch(String(say(l)[3]), /[가-힣]|\{/);
  } finally {
    useLangStore.setState({ lang: was });
  }
});
