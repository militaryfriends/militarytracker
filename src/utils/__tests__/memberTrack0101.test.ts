/**
 * 관리자 › 회원 현황(2027-01-01 밤 대표 "대기자 아닌 사람들도 봐야 하는데, 통합적으로") — 모두를 한 번씩만 세는지, 10만 코드를 쓴 사람이 맞게 나뉘는지.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trackMembers, type MemberUser } from '../../../functions/src/memberTrackPure';
import { normalizeSub } from '../../../functions/src/subPure';
import { inView, matches, stagesOf, sumOf, VIEWS, type MemberTrack } from '../memberTrack';

const NOW = Date.parse('2027-01-02T12:00:00+09:00');
const later = '2027-02-01T03:00:00.000Z';
const past = '2026-12-31T00:00:00.000Z';
const user = (uid: string, sub: object = {}, listed: string[] = [], more: object = {}): MemberUser =>
  ({ uid, name: uid, email: `${uid}@x.kr`, createdAt: '2027-01-01T01:00:00.000Z', sub: normalizeSub(sub), listed, login: 'google', ...more });
const store = (status: string, more: object = {}) => ({ tier: 'pro', status, source: 'ios', productId: 'mt_pro_monthly', expiresAt: later, ...more });

const users = [
  // 대기자: 3개월 무료 이용 중 · 1개월 등록 전 · 1개월인데 10만 코드로 더함 · 확인 전
  user('w3', store('trial', { waitlist: 'claimed', waitlistDays: 90 })),
  user('w1', { waitlist: 'eligible', waitlistDays: 30 }),
  user('w1add', store('trial', { waitlist: 'claimed', waitlistDays: 30, source: 'android', bonusDays: 30, bonusFrom: later })),
  user('wNew', {}, ['n']),
  // 10만 코드로 시작: 안드로이드(등록 전 · 이용 중), 아이폰 애플 공식 코드(우리 기록 없음)
  user('e1', { waitlist: 'eligible', waitlistDays: 30, waitlistFrom: 'code' }),
  user('e2', store('trial', { waitlist: 'claimed', waitlistDays: 30, waitlistFrom: 'code', source: 'android' })),
  user('apple', store('trial', { bonusDays: 30, bonusFrom: '2027-01-02T00:00:00.000Z' })),
  // 일반: 그냥 가입 · 14일 무료 · 무료 중 코드로 더하기로 함 · 유료 · 끝남 · MAX 지급 · 지급이 끝남
  user('o0'), user('oTrial', store('trial')), user('oAdd', store('trial', { bonusDays: 30 })), user('oPay', store('active', { plan: 'max' })),
  user('oEnd', store('expired', { tier: 'free', expiresAt: past })),
  user('oGift', { tier: 'pro', status: 'active', source: 'admin', plan: 'max', expiresAt: later }, [], { role: 'admin' }),
  user('oGone', { tier: 'free', status: 'expired', source: 'admin', expiresAt: past }),
  // 12월 초대 코드
  user('c1', { tier: 'pro', status: 'active', source: 'promo', expiresAt: later }),
];
const input = {
  now: NOW, users,
  entries: [{ id: 'a', row: 'A', days: 90, claimedBy: 'w3' }, { id: 'b', row: 'B', days: 30, claimedBy: 'w1' }, { id: 'c', row: 'C', days: 30, claimedBy: 'w1add' },
    { id: 'n', row: 'N', days: 30 }, { id: 'z', row: 'Z', days: 30 }],
  cardAt: new Map([['oTrial', '2027-01-02T01:00:00.000Z'], ['w3', '2027-01-01T02:00:00.000Z'], ['oGift', '2027-01-01T02:00:00.000Z']]),
  codes: [{ uid: 'e1', days: 30, event: 'start' }, { uid: 'e2', days: 30, event: 'start' }, { uid: 'w1add', days: 30, event: 'add' }, { uid: 'oAdd', days: 30, event: 'add' }, { uid: 'c1', days: 90 }],
};
// 서버 답이 앱이 아는 모양인지도 본다(모양이 달라지면 tsc 가 잡는다)
const d: MemberTrack = trackMembers(input);
const of = (uid: string) => d.people.find((p) => p.uid === uid)!;

test('모두 한 번씩만 센다: 대기자 · 10만 코드로 시작 · 일반 · 초대 코드를 더하면 전체 회원', () => {
  const n = (v: Parameters<typeof stagesOf>[1]) => sumOf(stagesOf(d, v)).joined;
  assert.equal(n('all'), users.length);
  assert.deepEqual([n('wait'), sumOf(d.count.event).joined, n('open'), n('code')], [4, 3, 7, 1]);
  assert.equal(n('m3') + n('m1'), n('wait'));
  assert.equal(d.wait.total.applied, 5);
  // 탭에 적힌 수와 그 탭에 보이는 사람 수가 같다
  for (const v of VIEWS) assert.equal(d.people.filter((p) => inView(p, v)).length, n(v), v);
  assert.deepEqual([d.wait.total.joined, d.wait.total.card], [n('wait'), sumOf(stagesOf(d, 'wait')).card], '신청 쪽 수와 단계 쪽 수가 같다');
});

test('10만 코드: 새로 시작(애플 공식 코드까지) · 더하기 전 · 더해짐. 더한 대기자는 대기자 그대로다', () => {
  assert.deepEqual(d.event, { start: 3, add: 2, done: 1, stages: { ready: 1, free: 4 } });
  assert.deepEqual(['e1', 'e2', 'apple', 'w1add', 'oAdd', 'w1', 'c1'].map((u) => [of(u).from, of(u).event]),
    [['event', 'start'], ['event', 'start'], ['event', 'start'], ['m1', 'done'], ['open', 'add'], ['m1', null], ['code', null]]);
});

test('대기자가 아닌 사람의 단계: 결제가 없으면 등록 전, 받은 이용권은 쓰는 동안만', () => {
  assert.deepEqual(['o0', 'oTrial', 'oPay', 'oEnd', 'oGift', 'oGone', 'c1', 'wNew'].map((u) => of(u).stage), ['ready', 'free', 'paying', 'ended', 'given', 'ready', 'given', 'before']);
  assert.deepEqual([of('oTrial').days, of('o0').days, of('oPay').days, of('e1').days, of('c1').days], [14, null, null, 30, 90]);
  assert.deepEqual([of('oPay').plan, of('oTrial').plan, of('o0').plan, of('oGift').plan], ['max', 'premium', null, 'max']);
  assert.deepEqual([of('oGift').admin, of('o0').admin, of('oGift').cardAt, of('oTrial').cardAt], [true, undefined, null, '2027-01-02T01:00:00.000Z']);
  assert.equal(of('oGone').until, null);
  assert.equal(d.people[0].uid, 'oTrial', '방금 결제를 등록한 사람이 맨 위');
});

test('사람이 아주 많으면 목록만 자르고 수는 모두 센다. 찾으면 잘린 사람도 나온다', () => {
  const cut = trackMembers({ ...input, max: 3 });
  assert.deepEqual([cut.people.length, cut.more, sumOf(stagesOf(cut, 'all')).joined], [3, users.length - 3, users.length]);
  const found = trackMembers({ ...input, max: 3, find: ' OGON ' });
  assert.deepEqual([found.people.map((p) => p.uid), found.more], [['oGone'], 0]);
  assert.ok(matches(of('oGone'), 'ogon') && !matches(of('o0'), 'zzz') && matches(of('o0'), ''));
  // 2만 명도 금방 센다
  const many = Array.from({ length: 20_000 }, (_, i) => user(`m${i}`, i % 3 ? store('trial') : {}));
  const t0 = Date.now();
  const big = trackMembers({ ...input, users: many });
  assert.ok(big.more === 15_000 && Date.now() - t0 < 3_000);
});

test('관리자 탭은 회원 현황 하나로 들어간다', () => {
  const a = readFileSync('app/tabs/admin.tsx', 'utf8');
  assert.match(a, /'\/profile\/members'/);
  assert.doesNotMatch(a, /waitlist-track|회원 찾기'/);
  // 콘솔 1차 메모리로는 회원이 많아지면 모자란다
  assert.match(readFileSync('functions/src/subscription.ts', 'utf8'), /export const subGrant = onCall\([^)]*?memory: '512MiB'/s);
});
