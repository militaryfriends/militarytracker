/** 한 번만 알리는 창(12/29) : 언제 뜨고 언제 안 뜨는지. 돈 이야기는 사실만 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMoment, normOnce, onceMaybe, onceNote } from '../onceNote';
import { normalizeSub } from '../subscription';

const DAY = 86_400_000;
const END = Date.parse('2027-01-16T00:30:00Z');
const at = (d: number) => END + d * DAY;
const iso = new Date(END).toISOString();
const S = (x: object) => normalizeSub({ tier: 'pro', status: 'trial', source: 'android', productId: 'mt_pro_monthly', expiresAt: iso, ...x });
const ask = (o: object) => onceNote({ now: at(-2), sub: S({}), saved: {}, arrived: null, ...o } as Parameters<typeof onceNote>[0]);

test('무료 끝나기 전: 마감(하루 전) 이틀 전부터 마감까지만, 한 번', () => {
  assert.equal(ask({ now: at(-3.1) }), null);
  const n = ask({ now: at(-2.9) });
  assert.equal(n?.kind, 'soon');
  assert.equal(n?.kind === 'soon' && n.cancelBy, END - DAY);
  assert.equal(ask({ now: at(-0.9) }), null); // 마감이 지났다
  assert.equal(ask({ saved: { soon: iso } }), null);
});
test('해지한 사람 · 결제 중인 사람 · 코드로 받은 무료에는 자동 결제 이야기를 하지 않는다', () => {
  for (const x of [{ status: 'canceled' }, { status: 'active' }, { status: 'grace' }, { source: 'promo' }, { source: 'admin' }]) assert.equal(ask({ sub: S(x) }), null, JSON.stringify(x));
});
test('끝난 뒤: 무료 기간 그대로 끝난 사람에게만 "결제된 돈은 없어요"', () => {
  const sub = S({ tier: 'free', status: 'expired' });
  assert.deepEqual(ask({ now: at(0.5), sub, saved: { trialEnd: iso } }), { kind: 'ended', tag: iso, unpaid: true });
  assert.deepEqual(ask({ now: at(0.5), sub, saved: {} }), { kind: 'ended', tag: iso, unpaid: false });
  // 무료 뒤 한 달을 결제하고 끊은 사람
  assert.deepEqual(ask({ now: at(0.5), sub, saved: { trialEnd: new Date(at(-31)).toISOString() } }), { kind: 'ended', tag: iso, unpaid: false });
  assert.equal(ask({ now: at(0.5), sub, saved: { ended: iso } }), null);
  assert.equal(ask({ now: at(15), sub, saved: {} }), null);
});
test('목표 몸: 같은 프로젝트는 한 번, 다시 시작한 프로젝트는 다시. 돈 이야기가 먼저다', () => {
  const free = normalizeSub(null);
  assert.equal(ask({ sub: free, arrived: 'p|1' })?.kind, 'arrived');
  assert.equal(ask({ sub: free, arrived: 'p|1', saved: { arrived: 'p|1' } }), null);
  assert.equal(ask({ sub: free, arrived: 'p|2', saved: { arrived: 'p|1' } })?.kind, 'arrived');
  assert.equal(ask({ arrived: 'p|1' })?.kind, 'soon');
});
test('기기에 적힌 것이 깨져 있어도 멈추지 않는다', () => {
  for (const x of [null, 'x', 3, [], { soon: 5 }]) assert.deepEqual(normOnce(x), {});
});
test('창: 채운 버튼은 결제가 아니라 확인 · 무료로 계속 쓰기, 재촉 · 할인 · 겁주는 말이 없고, 코치 그림도 없다', () => {
  const src = readFileSync('src/components/OnceNote.tsx', 'utf8');
  assert.deepEqual([...src.matchAll(/text: '([^']+)', main: true/g)].map((m) => m[1]), ['확인', '확인', '무료로 계속 쓰기']);
  assert.doesNotMatch(src, /TourCoach|CoachHead|할인|놓치|마지막 기회|서두르|아쉽/);
  assert.match(readFileSync('app/_layout.tsx', 'utf8'), /<OnceNote \/>/);
});

test('자리 잡기: 기기에 남은 상태가 아직 무료 중이어도 끝난 날이 지났으면 미리 자리를 잡고, 알릴 것이 없으면 잡지 않는다', () => {
  const end = '2027-01-16T00:30:00.000Z';
  const t = Date.parse(end);
  const S2 = (status: string) => ({ ...S({}), status, expiresAt: end }) as Parameters<typeof onceNote>[0]['sub'];
  const o = (now: number, status: string, saved = {}) => ({ now, sub: S2(status), saved, arrived: null });
  assert.equal(onceNote(o(t + 3600e3, 'trial')), null);
  assert.equal(onceMaybe(o(t + 3600e3, 'trial')), true);
  assert.equal(onceMaybe(o(t + 3600e3, 'trial', { ended: end })), false);
  assert.equal(onceMaybe(o(t - 2 * 86_400_000, 'trial')), true);
  assert.equal(onceMaybe(o(t - 2 * 86_400_000, 'trial', { soon: end })), false);
  assert.equal(onceMaybe(o(t - 10 * 86_400_000, 'active')), false);
});
test('돈 이야기는 코치의 매일 인사보다 먼저: 오자마자 자리를 잡고, 다른 창이 먼저 떠 있으면 포기하지 않고 기다린다', () => {
  const src = readFileSync('src/components/OnceNote.tsx', 'utf8');
  assert.match(src, /onceMaybe\(ask\(saved\)\.o\)\) seat = popupUp\(\)/);
  assert.doesNotMatch(src, /if \(anyPopup\(\)\) return;/);
  assert.match(src, /clearTimeout\(timer\); drop\(\);/);
});

const say = (o: object) => coachMoment({ saved: {}, today: '2027-01-02', joined: '2027-01-02', logDates: [], finished: null, quietDays: 3, ...o } as Parameters<typeof coachMoment>[0])?.kind ?? null;
test('코치 한마디: 가입한 날 첫 운동 하나를 끝냈을 때만, 한 번', () => {
  assert.equal(say({}), null);
  assert.equal(say({ logDates: ['2027-01-02'] }), 'first');
  assert.equal(say({ logDates: ['2027-01-02'], saved: { first: '2027-01-02' } }), null);
  assert.equal(say({ logDates: ['2027-01-02', '2027-01-02'] }), null);
  assert.equal(say({ logDates: ['2027-01-02'], joined: '2027-01-01' }), null); // 다음 날부터는 코치 쪽 인사가 맡는다
});
test('코치 한마디: 기간을 다 채운 프로젝트마다 한 번, 오래 비운 사람에게는 하지 않는다', () => {
  assert.equal(say({ finished: 'p|1' }), 'finished');
  assert.equal(say({ finished: 'p|1', saved: { finished: 'p|1' } }), null);
  assert.equal(say({ finished: 'p|2', saved: { finished: 'p|1' } }), 'finished');
  assert.equal(say({ finished: 'p|1', quietDays: 57 }), null);
  assert.deepEqual(normOnce({ first: 'a', finished: 'b' }), { first: 'a', finished: 'b' });
});
