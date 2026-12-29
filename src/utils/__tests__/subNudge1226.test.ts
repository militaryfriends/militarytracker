/**
 * 구독 안내 창을 띄우는 때(12/26, src/utils/subNudge.ts). 띄우는 순간 넷, 안 띄우는 때 전부, 7일 · 30일 경계.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_PRODUCTS, FEATURE_DESC, isMaxFeature, isProFeature, PRODUCTS, type SubProduct } from '../../config/entitlements';
import type { MealRecord } from '../../types';
import { FREE_SUB } from '../subscription';
import {
  addView, freeWaiting, normNudge, nudgePrice, nudgeStop, NUDGE_FEATURE, pickingPart, proteinShort, stuckOn, switchedOff, wonText,
  type NudgeGate, type NudgeKind, type NudgeSaved,
} from '../subNudge';

const MIN = 60_000;
const DAY = 86_400_000;
const NOW = Date.parse('2027-01-10T19:30:00+09:00');
const CHEST = ['bench', 'inclinebench', 'dbbench', 'dbfly'];
const partOf = (id: string) => (CHEST.includes(id) ? 'chest' : id === 'squat' ? 'legs' : undefined);
/** [종목, 몇 분 전] 차례로 본 것 */
const seen = (...list: [string, number][]) => list.reduce<NudgeSaved['views']>((v, [id, ago]) => addView(v, id, NOW - ago * MIN), []);

const saved = (p: Partial<NudgeSaved> = {}): NudgeSaved => ({ views: [], last: 0, closes: 0, paywall: 0, ...p });
const gate = (p: Partial<NudgeGate> = {}): NudgeGate => ({
  now: NOW, kind: 'stuck', path: '/tabs/form', known: true, pro: false, checking: false, offer: false, joinedDays: 5,
  inWorkout: false, away: false, busy: false, unsaved: false, troubleMs: null, endedAt: 0, ratedToday: false, saved: saved(), ...p,
});

// ─── 띄우는 순간 넷 ───

test('고르는 중 : 같은 부위 네 개째부터, 한자리에서 본 것만', () => {
  assert.equal(pickingPart(seen(['bench', 6], ['inclinebench', 4], ['dbbench', 2]), partOf, NOW), null);
  assert.equal(pickingPart(seen(['bench', 6], ['inclinebench', 4], ['dbbench', 2], ['dbfly', 0]), partOf, NOW), 'chest');
  // 사이에 다른 부위를 하나 봐도 같은 부위 넷이면 센다. 마지막에 본 것이 다른 부위면 아니다
  assert.equal(pickingPart(seen(['bench', 8], ['squat', 6], ['inclinebench', 4], ['dbbench', 2], ['dbfly', 0]), partOf, NOW), 'chest');
  assert.equal(pickingPart(seen(['bench', 8], ['inclinebench', 6], ['dbbench', 4], ['dbfly', 2], ['squat', 0]), partOf, NOW), null);
  // 같은 종목을 여러 번 본 것은 한 개다
  assert.equal(pickingPart(seen(['bench', 50], ['bench', 36], ['bench', 22], ['bench', 0]), partOf, NOW), null);
  // 10분 넘게 쉬었으면 다른 자리다
  assert.equal(pickingPart(seen(['bench', 20], ['inclinebench', 10], ['dbbench', 2], ['dbfly', 0]), partOf, NOW), null);
  assert.equal(pickingPart(seen(['bench', 20], ['inclinebench', 11], ['dbbench', 2], ['dbfly', 0]), partOf, NOW), 'chest');
  assert.equal(pickingPart([], partOf, NOW), null);
  assert.equal(pickingPart(seen(['unknown', 0]), partOf, NOW), null);
});

test('동작이 어려울 때 : 7일 안에 세 번째부터, 10분 안에 다시 연 것은 한 번', () => {
  assert.equal(stuckOn(seen(['bench', 60 * 48], ['bench', 0]), 'bench', NOW), false);
  assert.equal(stuckOn(seen(['bench', 60 * 72], ['bench', 60 * 48], ['bench', 0]), 'bench', NOW), true);
  assert.equal(stuckOn(seen(['bench', 60 * 72], ['bench', 9], ['bench', 0]), 'bench', NOW), false);
  assert.equal(stuckOn(seen(['bench', 60 * 72], ['bench', 60 * 48], ['squat', 0]), 'squat', NOW), false);
  // 꼭 7일 된 것은 빠진다
  const week = 7 * 24 * 60;
  assert.equal(stuckOn(seen(['bench', week], ['bench', 60], ['bench', 0]), 'bench', NOW), false);
  assert.equal(stuckOn(seen(['bench', week - 1], ['bench', 60], ['bench', 0]), 'bench', NOW), true);
});

const meal = (date: string, t: string, p: number, src: MealRecord['src'] = 'manual', userId = 'u1'): MealRecord =>
  ({ userId, date, t, p, src, kcal: 400, items: [], createdAt: `${date}T10:00:00.000Z` });
const TWO_DAYS = [meal('2027-01-08', '점심', 30), meal('2027-01-09', '점심', 30)];
const ask = (meals: MealRecord[], hour = 19, target = 140) => proteinShort(meals, { uid: 'u1', target, today: '2027-01-10', hour });

test('단백질 : 직접 적은 사흘째, 17시 뒤, 저녁까지 적었는데 20g 이상 모자랄 때', () => {
  const day = [...TWO_DAYS, meal('2027-01-10', '점심', 60), meal('2027-01-10', '저녁', 48)];
  assert.equal(ask(day), 32);
  assert.equal(ask(day, 17), 32);
  assert.equal(ask(day, 16), null);
  // 저녁을 아직 안 적었으면 누구나 모자라다
  assert.equal(ask([...TWO_DAYS, meal('2027-01-10', '점심', 60)]), null);
  // 저녁만 적었으면 낮에 먹은 것을 빠뜨린 것이다. 간식을 더 적었어도 마찬가지고, 아침이나 점심이 있으면 묻는다
  assert.equal(ask([...TWO_DAYS, meal('2027-01-10', '저녁', 48)]), null);
  assert.equal(ask([...TWO_DAYS, meal('2027-01-10', '저녁', 48), meal('2027-01-10', '저녁', 10)]), null);
  assert.equal(ask([...TWO_DAYS, meal('2027-01-10', '간식', 20), meal('2027-01-10', '저녁', 48)]), null);
  assert.equal(ask([...TWO_DAYS, meal('2027-01-10', '아침', 20), meal('2027-01-10', '저녁', 48)]), 72);
  // 이틀째
  assert.equal(ask(day.slice(1)), null);
  // 사진으로 적은 날은 '직접 적은 날'이 아니다. 남의 기록도 세지 않는다
  assert.equal(ask([meal('2027-01-08', '점심', 30, 'photo'), ...day.slice(1)]), null);
  assert.equal(ask([meal('2027-01-08', '점심', 30, 'manual', 'u2'), ...day.slice(1)]), null);
  // 경계 : 20g 은 묻고 19g 은 묻지 않는다. 넘게 먹었으면 묻지 않는다
  assert.equal(ask(day, 19, 128), 20);
  assert.equal(ask(day, 19, 127), null);
  assert.equal(ask(day, 19, 90), null);
  // 값을 못 찾아 0kcal 로 남은 음식이 하나라도 있으면 합계가 틀린다. 모자라다고 말하지 않는다
  assert.equal(ask([...day, { ...meal('2027-01-10', '간식', 0), kcal: 0 }]), null);
  const item = { n: '김치찌개', q: 1, u: '인분', kcal: 0, p: 0, k1: 0, p1: 0 };
  const lunch = [...TWO_DAYS, meal('2027-01-10', '점심', 60)];
  assert.equal(ask([...lunch, { ...meal('2027-01-10', '저녁', 48), items: [{ ...item, kcal: 400, p: 48 }, item] }]), null);
  // 단백질을 비워 두고 적은 음식은 0g 이 아니라 모르는 것이다. 합쳐서 100kcal 부터는 말하지 않는다.
  // 콜라처럼 정말 0g 인 음식도 같이 걸리지만, 틀린 숫자를 말하는 것보다 낫다
  const plus = (...kcals: number[]) => ask([...lunch, { ...meal('2027-01-10', '저녁', 48), items: [{ ...item, kcal: 400, p: 48 }, ...kcals.map((kcal) => ({ ...item, kcal }))] }]);
  assert.equal(plus(), 32);
  assert.equal(plus(99), 32);
  assert.equal(plus(100), null);
  assert.equal(plus(50, 50), null);
  assert.equal(ask([...lunch, { ...meal('2027-01-10', '저녁', 0), kcal: 650 }]), null);
});

test('대기자 명단을 아직 확인하지 못했으면 모른다', () => {
  const sub = (p: object = {}) => ({ ...FREE_SUB, ...p });
  assert.equal(freeWaiting(sub({ waitlist: 'eligible', waitlistDays: 90 }), false), true);
  // 자격이 있으면 '사전 신청하셨나요?'를 닫았어도 있는 것이다
  assert.equal(freeWaiting(sub({ waitlist: 'eligible', waitlistDays: 90, waitlistFrom: 'code' }), true), true);
  assert.equal(freeWaiting(sub({ waitlist: 'none' }), false), false);
  assert.equal(freeWaiting(sub({ waitlist: 'claimed' }), false), false);
  assert.equal(freeWaiting(sub(), false), null);
  assert.equal(freeWaiting(sub(), true), false);
});

test('순간마다 여는 기능은 PREMIUM에 있는 것만(MAX 전용은 권하지 않는다)', () => {
  for (const f of Object.values(NUDGE_FEATURE)) {
    assert.ok(isProFeature(f) && !isMaxFeature(f), f);
    assert.ok(FEATURE_DESC[f]);
  }
});

// ─── 안 띄우는 때 ───

test('아무것도 걸리지 않으면 띄운다(네 순간 다)', () => {
  const at: Record<NudgeKind, string> = { pick: '/tabs/form', stuck: '/routine/ppl/day1', record: '/tabs/plan', protein: '/tabs/diet' };
  for (const kind of Object.keys(at) as NudgeKind[]) assert.equal(nudgeStop(gate({ kind, path: at[kind] })), null, kind);
});

test('안 띄우는 때 : 하나만 걸려도 멈춘다', () => {
  const stops: [Partial<NudgeGate>, string][] = [
    [{ known: false }, 'unknown'],
    [{ checking: true }, 'unknown'],
    [{ pro: true }, 'pro'],
    [{ offer: true }, 'offer'],
    [{ offer: null }, 'unknown'],
    [{ joinedDays: 0.99 }, 'firstDay'],
    [{ joinedDays: NaN }, 'firstDay'],
    [{ inWorkout: true }, 'workout'],
    [{ away: true }, 'away'],
    [{ busy: true }, 'busy'],
    [{ unsaved: true }, 'trouble'],
    [{ troubleMs: 0 }, 'trouble'],
    [{ troubleMs: 10 * MIN - 1 }, 'trouble'],
    [{ ratedToday: true }, 'rated'],
    [{ saved: saved({ paywall: NOW - DAY }) }, 'paywall'],
    [{ saved: saved({ last: NOW - DAY }) }, 'rest'],
    [{ endedAt: NOW - DAY }, 'rest'],
  ];
  for (const [p, why] of stops) assert.equal(nudgeStop(gate(p)), why, JSON.stringify(p));
  assert.equal(nudgeStop(gate({ joinedDays: 1 })), null);
  assert.equal(nudgeStop(gate({ troubleMs: 10 * MIN })), null);
});

test('첫 실행 · 결제 · 자세를 보는 중인 화면에서는 어느 순간에도 띄우지 않는다', () => {
  const never = ['/', '/intro', '/language', '/welcome', '/auth/login', '/onboard', '/project', '/project/start', '/subscribe', '/social', '/exercise/bench', '/browse/form', '/eat', '/tabsx'];
  for (const kind of ['pick', 'stuck', 'record', 'protein'] as const) {
    for (const path of never) assert.equal(nudgeStop(gate({ kind, path })), 'place', `${kind} ${path}`);
  }
  // 고르는 중은 종목 목록에서만
  assert.equal(nudgeStop(gate({ kind: 'pick', path: '/tabs/home' })), 'place');
});

// ─── 얼마나 자주 ───

test('7일에 한 번, 세 번 닫으면 30일', () => {
  const rest = (closes: number, days: number, ms = 0) => nudgeStop(gate({ saved: saved({ closes, last: NOW - days * DAY + ms }) }));
  for (const closes of [0, 1, 2]) {
    assert.equal(rest(closes, 7, 1), 'rest', `${closes}번 닫음, 7일 되기 직전`);
    assert.equal(rest(closes, 7), null, `${closes}번 닫음, 꼭 7일`);
  }
  for (const closes of [3, 4]) {
    assert.equal(rest(closes, 7), 'rest');
    assert.equal(rest(closes, 30, 1), 'rest', `${closes}번 닫음, 30일 되기 직전`);
    assert.equal(rest(closes, 30), null, `${closes}번 닫음, 꼭 30일`);
  }
});

test('구독 화면을 본 지 · 해지해서 끝난 지 7일', () => {
  assert.equal(nudgeStop(gate({ saved: saved({ paywall: NOW - 7 * DAY + 1 }) })), 'paywall');
  assert.equal(nudgeStop(gate({ saved: saved({ paywall: NOW - 7 * DAY }) })), null);
  assert.equal(nudgeStop(gate({ endedAt: NOW - 7 * DAY + 1 })), 'rest');
  assert.equal(nudgeStop(gate({ endedAt: NOW - 7 * DAY })), null);
  // 환불처럼 남은 기간을 두고 끝난 것도 쉰다
  assert.equal(nudgeStop(gate({ endedAt: NOW + 20 * DAY })), 'rest');
});

test('저장해 둔 것 : 망가졌거나 비었으면 처음부터, 앞날에 적힌 때는 지금으로', () => {
  for (const raw of [null, undefined, 'x', 3, [], { views: 'x', last: 'x', closes: -1, paywall: null }]) {
    assert.deepEqual(normNudge(raw, NOW), saved());
  }
  const ok = saved({ views: [{ id: 'bench', at: NOW - DAY }], last: NOW - 2 * DAY, closes: 2, paywall: NOW - 9 * DAY });
  assert.deepEqual(normNudge(JSON.parse(JSON.stringify(ok)), NOW), ok);
  // 7일 지난 '본 때'는 버린다
  assert.deepEqual(normNudge({ ...ok, views: [{ id: 'bench', at: NOW - 7 * DAY }, { id: 1, at: NOW }, null] }, NOW).views, []);
  assert.equal(normNudge({ last: NOW + 400 * DAY }, NOW).last, NOW);
});

// ─── 값 ───

test('값과 무료 기간은 스토어가 준 것만', () => {
  const monthly: SubProduct = { ...PRODUCTS[0], price: '₩9,900', trial: '14일' };
  assert.deepEqual(nudgePrice([monthly, PRODUCTS[1]]), { price: '₩9,900', trial: '14일' });
  // 무료를 이미 쓴 사람에게는 무료를 말하지 않는다
  assert.deepEqual(nudgePrice([{ ...monthly, trial: undefined }]), { price: '₩9,900', trial: null });
  // 스토어가 아직 답하지 않았거나(기본값 그대로) 그 상품이 없으면 띄우지 않는다
  assert.equal(nudgePrice(DEFAULT_PRODUCTS), null);
  assert.equal(nudgePrice([{ ...monthly, unavailable: true }]), null);
  assert.equal(nudgePrice([]), null);
});

test('한국 돈만 한국말로 고쳐 쓴다', () => {
  assert.equal(wonText('₩9,900'), '9,900원');
  assert.equal(wonText('$6.99'), '$6.99');
  assert.equal(wonText('¥1,000'), '¥1,000');
});

test('끄는 스위치는 어떻게 적어도 꺼지고, 안 적으면 켜져 있다', () => {
  for (const v of [false, 'false', 'False', ' off ', 0, '0']) assert.equal(switchedOff(v), true, String(v));
  for (const v of [undefined, null, true, 'true', 'on', 1, '']) assert.equal(switchedOff(v), false, String(v));
});

// ─── 다른 창과 겹치지 않게 ───

test('탭 화면 위에 열리는 창은 모두 "떠 있음"에 들어간다', () => {
  // 하나라도 빠지면 구독 안내 창이 그 밑에 깔렸다가, 그 창을 닫을 때 뜬금없이 보인다
  for (const f of ['app/tabs/plan.tsx', 'src/components/AlertHost.tsx', 'src/components/InviteCode.tsx', 'src/components/OtaUpdater.native.tsx',
    'src/components/StoreUpdate.native.tsx', 'src/components/TodaySheet.tsx', 'src/components/meal/MealEditor.tsx', 'src/components/meal/MyPlan.tsx']) {
    const src = readFileSync(resolve(process.cwd(), f), 'utf8');
    assert.equal(src.match(/<Modal\b/g)?.length, src.match(/\busePopup\(/g)?.length, f);
  }
});
