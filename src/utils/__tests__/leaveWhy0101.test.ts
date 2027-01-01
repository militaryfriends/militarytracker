/** 2027-01-01 해지 이유 : 해지가 끝난 사람에게만 한 번 말하고, 고른 것 · 적은 것만 의견으로 간다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAVE_TEXT_MAX, LEAVE_WHERE, LEAVE_WHYS, leaveText } from '../../data/leaveWhy';
import { leaveAsk, normOnce, onceNote } from '../onceNote';
import { normalizeSub } from '../subscription';
import { feedbackMsg } from '../../../functions/src/feedbackPushPure';

const src = (p: string) => readFileSync(p, 'utf8');
const END = Date.parse('2027-04-01T00:30:00Z');
const iso = new Date(END).toISOString();
const DAY = 86_400_000;
const S = (x: object = {}) => normalizeSub({ tier: 'pro', status: 'canceled', source: 'ios', productId: 'mt_pro_monthly', expiresAt: iso, ...x });
const note = (o: object = {}) => onceNote({ now: END - 90 * DAY, sub: S(), saved: {}, arrived: null, leave: true, ...o } as Parameters<typeof onceNote>[0]);

test('해지한 사람에게 한 번. 본 기간 · 보낸 기간에는 다시 뜨지 않고, 다시 구독했다가 또 해지하면 다시 묻는다', () => {
  assert.deepEqual(note(), { kind: 'left', tag: iso, endMs: END });
  // 축하 · 권유가 뜬 날, 하루 셋이 찬 날에는 다음으로 미룬다
  assert.equal(note({ leave: false }), null);
  assert.match(src('src/components/OnceNote.tsx'), /leave: !ledgerNow\('offer'\)/);
  assert.equal(note({ saved: { left: iso } }), null);
  assert.equal(note({ saved: { leftSent: iso } }), null);
  const old = new Date(END - 31 * DAY).toISOString();
  assert.equal(note({ saved: { left: old, leftSent: old } })?.kind, 'left');
});

test('해지하지 않은 사람 · 코드로 받은 사람 · 기간이 끝난 사람에게는 묻지 않는다', () => {
  for (const x of [{ status: 'active' }, { status: 'grace' }, { status: 'expired' }, { source: 'promo' }, { source: 'admin' }, { expiresAt: null }]) {
    assert.equal(leaveAsk({ ...S(), ...x } as Parameters<typeof leaveAsk>[0], {}, END - 10 * DAY), null, JSON.stringify(x));
  }
  assert.equal(leaveAsk(S(), {}, END + 1), null);
  // 구독 화면의 줄은 창을 본 뒤에도 보내기 전까지 남는다
  assert.equal(leaveAsk(S(), { left: iso }, END - DAY), iso);
  assert.deepEqual(normOnce({ left: 'a', leftSent: 'b', x: 1 }), { left: 'a', leftSent: 'b' });
});

test('글: 고른 말이 첫 줄, 적은 말이 그 아래. 아무것도 없으면 보낼 글도 없다', () => {
  const ko = (v: string) => v;
  assert.equal(leaveText(['time', 'price'], ' 밴드 운동이 적어요 ', ko), '비싸요 · 운동할 시간이 없어요\n밴드 운동이 적어요');
  assert.equal(leaveText([], '', ko), '');
  assert.equal(leaveText([], '  ', ko), '');
  assert.equal(leaveText(['auto'], '', ko), LEAVE_WHYS.auto);
  // 규칙의 의견 글자 수(2000) 안
  assert.ok(leaveText(Object.keys(LEAVE_WHYS) as (keyof typeof LEAVE_WHYS)[], 'ㄱ'.repeat(5000), ko).length < LEAVE_TEXT_MAX + 200);
});

test('건강에 관한 답은 고르는 말에 넣지 않는다 · 보내는 곳은 [보내기] 하나', () => {
  for (const v of Object.values(LEAVE_WHYS)) assert.doesNotMatch(v, /아파|아프|통증|부상|다쳤/);
  const page = src('app/leave-why.tsx');
  assert.equal(page.split('sendFeedback(').length, 2);
  assert.match(page, /where: LEAVE_WHERE/);
  // 해지하기 전에는 묻지 않는다 : 해지하러 가는 길에 칸을 더하지 않는다
  assert.doesNotMatch(src('src/components/LeaveSheet.tsx') + src('src/services/manageSub.ts'), /leave-why|sendFeedback/);
  assert.match(src('app/subscribe.tsx'), /sub\.status === 'canceled' \? <LeaveWhyRow/);
});

test('관리자 알림은 해지 이유라고만 말하고 내용은 넣지 않는다', () => {
  const m = feedbackMsg('ExponentPushToken[abcDEF_123-xyz]', 'id1', { kind: 'etc', where: LEAVE_WHERE, photos: 0, text: '비싸요' } as Parameters<typeof feedbackMsg>[2]);
  assert.equal(m.title, '해지 이유가 왔어요');
  assert.doesNotMatch(JSON.stringify(m), /비싸요/);
});
