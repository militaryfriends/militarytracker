/** 넛지 장부 · 첫 결제 한마디 · 한 것 숫자 · 취소 버튼 미리 보기(12/29 대표 승인 기획 1차) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { WorkoutLog } from '../../types';
import { DAY_ASKS } from '../coachBook';
import { TALKS } from '../../data/coachTalk';
import { didIn, trialStart, usedWell } from '../didWell';
import { DAY_ALL, ledgerStop, LONG_REST_CLOSES, LONG_REST_DAYS, moneyDay, newLedger, normLedger, offerResting, REST_DAYS, wrote, type LedgerGate } from '../nudgeLedger';
import { normOnce, onceNote, paidNote } from '../onceNote';
import { normalizeSub } from '../subscription';

const read = (p: string) => readFileSync(p, 'utf8');
const DAY = 86_400_000;
const NOW = new Date('2027-01-12T10:00:00').getTime();
const led = newLedger('2027-01-12');
const gate = (p: Partial<LedgerGate> = {}): LedgerGate => ({ sort: 'cheer', autos: 0, led, money: false, hello: true, careful: false, ...p });

test('있던 한도를 그대로 : 하루 세 번, 7일에 한 번, 세 번 닫으면 30일', () => {
  assert.deepEqual([DAY_ALL, DAY_ASKS, REST_DAYS, LONG_REST_DAYS, LONG_REST_CLOSES], [3, 3, 7, 30, 3]);
  for (const sort of ['cheer', 'offer', 'talk'] as const) assert.equal(ledgerStop(gate({ sort, autos: 3 })), 'full');
  assert.equal(offerResting(NOW, { last: NOW - 6 * DAY, closes: 1, endedAt: 0 }), true);
  assert.equal(offerResting(NOW, { last: NOW - 7 * DAY, closes: 1, endedAt: 0 }), false);
  assert.equal(offerResting(NOW, { last: NOW - 29 * DAY, closes: 3, endedAt: 0 }), true);
  assert.equal(offerResting(NOW, { last: 0, closes: 0, endedAt: NOW - 3 * DAY }), true);
});
test('차례 : 결제 이야기가 있는 날에는 축하도 권유도 없고, 축하한 날에는 권유도 또 하는 축하도 없다', () => {
  for (const sort of ['cheer', 'offer'] as const) {
    assert.equal(ledgerStop(gate({ sort })), null);
    assert.equal(ledgerStop(gate({ sort, money: true })), 'money');
    assert.equal(ledgerStop(gate({ sort, led: wrote(led, 'money') })), 'money');
    assert.equal(ledgerStop(gate({ sort, led: wrote(led, 'cheer') })), 'cheer');
  }
  assert.equal(ledgerStop(gate({ sort: 'offer', led: wrote(led, 'offer') })), 'again');
  assert.equal(ledgerStop(gate({ sort: 'cheer', led: wrote(led, 'offer') })), null);
  assert.deepEqual(wrote(led, 'talk'), led);
});
test('조심할 때와 먼저 말 걸기를 끈 때 : 축하도 권유도 없다. 돈 사실은 언제나 나온다', () => {
  for (const sort of ['cheer', 'offer'] as const) {
    assert.equal(ledgerStop(gate({ sort, careful: true })), 'care');
    assert.equal(ledgerStop(gate({ sort, hello: false })), 'off');
    assert.equal(ledgerStop(gate({ sort, led: null })), 'unknown');
    assert.equal(ledgerStop(gate({ sort, money: null })), 'unknown');
  }
  assert.equal(ledgerStop(gate({ sort: 'money', careful: true, hello: false, autos: 9, led: null, money: null })), null);
});
test('적어 둔 날이 지났거나 깨졌으면 새 날이다', () => {
  assert.deepEqual(normLedger({ day: '2027-01-11', money: true }, '2027-01-12'), led);
  for (const x of [null, 3, 'x', []]) assert.deepEqual(normLedger(x, '2027-01-12'), led);
});

const sub = (end: number, x: object = {}) => normalizeSub({ tier: 'pro', status: 'trial', source: 'android', productId: 'mt_pro_monthly', expiresAt: new Date(end).toISOString(), ...x });
const day = (end: number, x: object = {}, saved = {}) => moneyDay({ now: NOW, from: NOW - 6 * 3_600_000, to: NOW + 18 * 3_600_000, sub: sub(end, x), saved });
test('결제 이야기가 있는 날 : 남은 것 · 오늘 안에 꺼낼 것 · 오늘 끝나는 것 · 오늘 울리는 폰 알림까지', () => {
  assert.equal(day(NOW + 6 * DAY), false);
  assert.equal(day(NOW + 2.5 * DAY), true); // 지금 꺼낼 것
  assert.equal(day(NOW + 3.4 * DAY), true); // 오늘 저녁에 꺼낼 것
  // 알린 뒤라도 폰 알림이 울리는 날
  const end = NOW + 3 * DAY + 3 * 3_600_000;
  assert.equal(day(end, {}, { soon: new Date(end).toISOString() }), true);
  assert.equal(day(NOW + 3_600_000, { status: 'canceled' }), true);
  assert.equal(day(NOW + 20 * DAY, { status: 'active' }), false);
  assert.equal(day(NOW + 3_600_000, { status: 'active' }), false); // 평소 갱신은 알리지 않는다
  assert.equal(moneyDay({ now: NOW, from: NOW, to: NOW + DAY, sub: normalizeSub(null), saved: {} }), false);
});
test('첫 결제 : 무료였던 것을 본 기기에서, 돈을 내는 상태가 된 뒤 한 번만', () => {
  const trialEnd = new Date(NOW - DAY).toISOString();
  const ask = (o: object = {}) => paidNote({ now: NOW, sub: sub(NOW + 29 * DAY, { status: 'active' }), saved: { trialEnd }, ...o });
  assert.equal(ask(), trialEnd);
  assert.equal(ask({ saved: { trialEnd, paid: trialEnd } }), null);
  assert.equal(ask({ saved: {} }), null);
  assert.equal(ask({ saved: { trialEnd: new Date(NOW - 15 * DAY).toISOString() } }), null);
  for (const status of ['trial', 'grace', 'canceled', 'expired']) assert.equal(ask({ sub: sub(NOW + 29 * DAY, { status }) }), null, status);
  assert.equal(ask({ sub: sub(NOW + 29 * DAY, { status: 'active', source: 'promo' }) }), null);
  // 아직 무료가 끝나는 날 그대로인데 상태만 먼저 바뀐 것은 결제가 아니다
  assert.equal(paidNote({ now: NOW, sub: sub(NOW + DAY, { status: 'active' }), saved: { trialEnd: new Date(NOW + DAY).toISOString() } }), null);
  assert.deepEqual(normOnce({ paid: 'x' }), { paid: 'x' });
  assert.equal(onceNote({ now: NOW, sub: sub(NOW + 29 * DAY, { status: 'active' }), saved: { trialEnd }, arrived: null }), null);
});

const log = (ago: number, ex: [string, number, number][], x: Partial<WorkoutLog> = {}): WorkoutLog => ({
  userId: 'u', date: new Date(NOW - ago * DAY).toISOString().slice(0, 10), dayIdx: 0, dayName: '가슴', totalSets: 3, totalVolume: 1, durationSec: 60, createdAt: new Date(NOW - ago * DAY).toISOString(), ...x,
  exercises: ex.map(([id, w, r]) => ({ id, sets: 3, best: { w, r } })) as unknown as WorkoutLog['exercises'],
});
test('한 것 : 기간 안의 운동 수와, 전에 하던 종목에서 최고를 넘긴 종목 수', () => {
  const logs = [log(1, [['bench', 60, 8], ['squat', 80, 5]]), log(4, [['bench', 60, 5]]), log(8, [['bench', 50, 5], ['squat', 80, 5]]), log(20, [['bench', 70, 1]])];
  const o = { uid: 'u', from: NOW - 14 * DAY, to: NOW, keep: 60 };
  assert.deepEqual(didIn(logs, o), { workouts: 3, records: 1 });
  assert.deepEqual(didIn(logs, { ...o, uid: 'other' }), { workouts: 0, records: 0 });
  // 계정에 남은 최고가 이 기간보다 앞선 날의 것이면 새 기록이 아니다
  assert.equal(didIn(logs, { ...o, pr: { bench: { w: 100, r: 5, date: '2026-06-01' } } })?.records, 0);
  // 기기에 그 기간의 기록이 다 없으면 숫자를 말하지 않는다
  assert.equal(didIn(logs.slice(0, 3), { ...o, keep: 3 }), null);
  assert.equal(didIn(logs, { ...o, keep: 4 })?.workouts, 3);
  // 길어서 나눠 담은 기록은 한 번
  const at = Date.parse(logs[0].createdAt);
  assert.equal(didIn([{ ...log(1, []), createdAt: new Date(at + 1).toISOString(), durationSec: 0 }, ...logs], o)?.workouts, 3);
});
test('적게 한 사람에게는 숫자를 꺼내지 않는다', () => {
  assert.deepEqual([usedWell(2, 14), usedWell(3, 14), usedWell(12, 91), usedWell(13, 91)], [false, true, false, true]);
});
test('무료가 시작된 때 : 받은 길이만큼 거슬러 간다', () => {
  const expiresAt = '2027-04-01T00:00:00.000Z';
  const back = (x: object) => Math.round((Date.parse(expiresAt) - trialStart({ productId: 'mt_pro_monthly', expiresAt, ...x })!) / DAY);
  assert.equal(back({}), 14);
  assert.equal(back({ productId: 'mt_pro_monthly_wait3m' }), 90);
  assert.equal(back({ productId: 'mt_pro_monthly:monthly', waitlist: 'claimed', waitlistDays: 90 }), 90);
  assert.equal(back({ productId: 'mt_pro_monthly_wait1m' }), 31);
  assert.equal(trialStart({ productId: 'mt_pro_monthly', expiresAt: null }), null);
  // 31일에 끝나는 한 달 무료 : 3월 3일이 아니라 2월 28일부터(12/31)
  const feb = new Date(trialStart({ productId: 'mt_pro_monthly_wait1m', expiresAt: new Date(2027, 2, 31, 12).toISOString() })!);
  assert.deepEqual([feb.getMonth(), feb.getDate()], [1, 28]);
});

test('저절로 뜨는 넷이 모두 장부를 지난다', () => {
  assert.match(read('src/services/subNudge.ts'), /ledgerNow\('offer'\)/);
  assert.match(read('src/components/SubNudge.tsx'), /wroteNow\('offer'\)/);
  const once = read('src/components/OnceNote.tsx');
  assert.match(once, /ledgerNow\('cheer'\) \? null : arrivedNow\(uid\)/);
  assert.match(once, /wroteNow\(note\.kind === 'arrived' \? 'cheer' : note\.kind === 'left' \? 'offer' : 'money'\)/);
  const say = read('src/components/CoachMoment.tsx');
  assert.ok(say.indexOf("wroteNow('money')") < say.indexOf("if (ledgerNow('cheer')) return;"));
  const talk = read('src/services/coachTalkNow.ts');
  assert.match(talk, /tab === 'home' && moneyFirst\(at\)/);
  assert.match(talk, /cheer: ledgerNow\('cheer', at\) === null/);
  assert.ok(TALKS.filter((x) => x.cheer).length >= 11);
});
test('취소하는 곳 : 결제 버튼 셋 모두 바로 위에 있고, 저절로 열리지 않고, 권하는 말이 없다', () => {
  const page = read('app/subscribe.tsx');
  assert.equal(page.split('<CancelPeek ').length - 1, 2);
  assert.ok(page.indexOf('<CancelPeek kind="free" />') < page.indexOf("label={t('{wlLabel} 무료 받기'"));
  assert.match(page, /\{upgrade \|\| period \? null : <CancelPeek kind=\{storeTrial \? 'free' : 'paid'\} \/>\}\s+\{\/\*[^\n]*\*\/\}\s+<BuyBtn/);
  assert.match(read('src/components/SubNudge.tsx'), /<CancelPeek [^\n]*nested \/>\s+<PressableScale style=\{\[s\.btn, s\.go\]\}/);
  const peek = read('src/components/CancelPeek.tsx');
  assert.match(peek, /useState\(false\)/);
  assert.doesNotMatch(peek, /useEffect|무료|할인|PREMIUM|아쉽|혜택|정가/);
});
test('새 글은 네 언어에 다 있다', () => {
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>;
    for (const k of ['취소는 어디서 해요?', '미리 보기', '여기예요', '무료로 쓰시는 동안 운동 {n}번, 새 기록 {r}개를 남기셨어요.', '첫 결제가 됐어요. 믿어 주셔서 고마워요. 이번 달도 제가 옆에 있을게요.', '해지는 구독 화면에서 언제든 할 수 있어요.']) assert.ok(d[k], `${l}: ${k}`);
  }
});
