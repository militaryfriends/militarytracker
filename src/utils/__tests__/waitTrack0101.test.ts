/**
 * 관리자 › 대기자 현황(2027-01-01) — 누가 가입했고 누가 결제 수단을 등록했나. 서버 계산(waitlistTrackPure.ts)과 화면이 맞는지.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applicants, stageOf, trackWaitlist, type TrackEntry, type TrackUser } from '../../../functions/src/waitlistTrackPure';
import { normalizeSub } from '../../../functions/src/subPure';

const read = (p: string) => readFileSync(p, 'utf8');
const NOW = Date.parse('2027-01-01T12:00:00+09:00');
const later = '2027-04-01T03:00:00.000Z';
const user = (uid: string, sub: object = {}, listed: string[] = []): TrackUser =>
  ({ uid, name: uid, email: `${uid}@x.kr`, createdAt: '2027-01-01T01:00:00.000Z', sub: normalizeSub(sub), listed });
const store = (status: string, more: object = {}) => ({ tier: 'pro', status, source: 'ios', expiresAt: later, waitlist: 'claimed', waitlistDays: 90, ...more });

test('신청자 수는 항목이 아니라 사람으로 센다: 이메일 · 번호가 겹치면 한 명', () => {
  const list: TrackEntry[] = [
    { id: 'e1', row: 'A', rows: ['A'], days: 30 }, { id: 'p', row: 'B', rows: ['A', 'B'], days: 30 }, { id: 'e2', row: 'B', rows: ['B'], days: 90, claimedBy: 'u' },
    { id: 'x', row: 'X', rows: ['X'], days: 30 }, { id: 'old' },
  ];
  const { list: a, of } = applicants(list);
  assert.equal(a.length, 3);
  assert.equal(of.get('e1'), of.get('e2'));
  assert.deepEqual(a[of.get('e1')!], { days: 90, by: 'u', spent: false }, '한 묶음이면 긴 기간 · 받은 계정을 같이 갖는다');
});

test('단계: 결제 수단을 등록한 뒤의 상태가 그대로 나뉜다', () => {
  const st = (o: object) => stageOf(normalizeSub(o), NOW);
  assert.equal(st({ waitlist: 'eligible', waitlistDays: 30 }), 'ready');
  assert.equal(st(store('trial')), 'free');
  assert.equal(st(store('canceled')), 'stopping');
  assert.equal(st(store('active')), 'paying');
  assert.equal(st(store('grace')), 'issue');
  assert.equal(st(store('expired', { tier: 'free' })), 'ended');
  assert.equal(st(store('canceled', { expiresAt: '2026-12-31T00:00:00.000Z' })), 'ended', '해지 예약한 날이 지났으면 끝남');
  assert.equal(st(store('active', { source: 'promo' })), 'given');
});

test('확인 전: 명단에 있는데 아직 아무도 받지 않은 신청만. 남의 신청 · 끝난 신청 · 명단에 없는 사람 · 초대 코드는 안 나온다', () => {
  const entries: TrackEntry[] = [
    { id: 'a', row: 'A', rows: ['A'], days: 30 }, { id: 'b', row: 'B', rows: ['B'], days: 90, claimedBy: 'other' },
    { id: 'c', row: 'C', rows: ['C'], days: 30, claimedBy: 'spent', spent: true },
  ];
  const r = trackWaitlist({
    now: NOW, cardAt: new Map(), entries,
    users: [user('waiting', {}, ['a']), user('waiting2', {}, ['a']), user('second', {}, ['b']), user('gone', {}, ['c']), user('stranger', { waitlist: 'none' }),
      user('coded', { waitlist: 'eligible', waitlistFrom: 'code', waitlistDays: 30 })],
  });
  assert.deepEqual(r.people.map((p) => [p.uid, p.stage, p.days]), [['waiting', 'before', 30]]);
  assert.equal(r.left, 1);
  assert.deepEqual(r.total, { applied: 3, joined: 1, card: 0, paying: 0 });
});

test('사람 수: 가입 · 결제 등록 · 유료, 3개월 · 1개월은 신청한 기간으로 나눈다', () => {
  const entries: TrackEntry[] = [
    { id: 'a', row: 'A', rows: ['A'], days: 90, claimedBy: 'u1' }, { id: 'b', row: 'B', rows: ['B'], days: 30, claimedBy: 'u2' },
    { id: 'c', row: 'C', rows: ['C'], days: 30, claimedBy: 'u3' }, { id: 'd', row: 'D', rows: ['D'], days: 30 },
  ];
  const r = trackWaitlist({
    now: NOW, entries, cardAt: new Map([['u1', '2027-01-01T02:00:00.000Z'], ['u3', '2027-01-01T02:30:00.000Z']]),
    // u3: '모두 3개월'로 바꿔 받았어도 1개월 신청자로 센다. 받는 기간은 3개월로 보인다
    users: [user('u1', store('trial')), user('u2', { waitlist: 'eligible', waitlistDays: 30 }), user('u3', store('active', { source: 'android' }))],
  });
  assert.deepEqual(r.total, { applied: 4, joined: 3, card: 2, paying: 1 });
  assert.deepEqual(r.m3, { applied: 1, joined: 1, card: 1, paying: 0 });
  assert.deepEqual(r.m1, { applied: 3, joined: 2, card: 1, paying: 1 });
  assert.deepEqual(r.people.map((p) => p.uid), ['u3', 'u1', 'u2'], '방금 결제를 등록한 사람부터');
  assert.deepEqual(r.people.map((p) => [p.days, p.store, p.cardAt && 1]), [[90, 'android', 1], [90, 'ios', 1], [30, null, null]]);
  assert.equal(r.people[2].until, null);
});

test('확인하기 전에 바로 결제한 대기자도 결제한 사람으로 보인다', () => {
  const r = trackWaitlist({
    now: NOW, cardAt: new Map(), entries: [{ id: 'a', row: 'A', rows: ['A'], days: 30 }],
    users: [user('u', { ...store('active'), waitlist: undefined, waitlistDays: undefined }, ['a'])],
  });
  assert.equal(r.people[0].stage, 'paying');
  assert.equal(r.total.card, 1);
});

test('서버는 관리자에게만 주고, 앱 화면은 서버와 같은 단계 이름을 모두 갖는다', () => {
  const sub = read('functions/src/subscription.ts');
  const grant = sub.slice(sub.indexOf('export const subGrant'));
  assert.ok(grant.indexOf("if (!me.isAdmin) throw") < grant.indexOf('waitlistTrack()'), '관리자 확인이 먼저다');
  const stages = /export type Stage = ([^;]+);/.exec(read('functions/src/waitlistTrackPure.ts'))![1].match(/\w+/g)!.sort();
  const app = /TRACK_STAGES = \[([^\]]+)\]/.exec(read('src/services/waitlistTrack.ts'))![1].match(/\w+/g)!.sort();
  assert.deepEqual(app, stages);
  const screen = read('app/profile/waitlist-track.tsx');
  assert.match(screen, /user && !isAdmin\) return <Redirect/);
  assert.match(read('app/tabs/admin.tsx'), /'\/profile\/waitlist-track'/);
});

test('인증 메일을 안 눌러도 로그인한 이메일로 확인하고, 현황을 열면 멈춰 있던 사람도 확인한다(1/1)', () => {
  const srv = read('functions/src/waitlist.ts');
  assert.match(srv, /claimByEmail\(uid: string, email: unknown, cur: Subscription, v\?: unknown\)/);
  assert.match(read('functions/src/subscription.ts'), /claimByEmail\(uid, req\.auth\?\.token\?\.email, acc\.sub, req\.data\.v\)/);
  // users 문서의 이메일은 본인이 고쳐 쓸 수 있다 — 대신 확인할 때도 로그인 정보의 이메일로
  assert.match(srv, /claimByEmail\(u\.uid, u\.email, me\.sub, OFFER_V\)/);
  assert.match(srv, /getAuth\(\)\.getUsers/);
  // 지금 프리미엄을 쓰는 사람은 건너뛴다
  assert.match(srv, /uids\.filter\(\(uid\) => !isProSub\(of\.get\(uid\)!\.sub\)\)/);
});

test('지금 다른 이용권을 쓰는 대기자는 언제 확인되는지 알린다 — 껐다 켜라고 하지 않는다(1/1)', () => {
  const r = trackWaitlist({
    entries: [{ id: 'a', row: '1', days: 30 }, { id: 'b', row: '2', days: 90 }], cardAt: new Map(), now: Date.parse('2027-01-01T00:00:00Z'),
    users: [
      { uid: 'x', email: null, name: null, createdAt: null, listed: ['a'], sub: { tier: 'pro', status: 'active', source: 'promo', expiresAt: '2027-01-31T00:00:00Z' } as TrackUser['sub'] },
      { uid: 'y', email: null, name: null, createdAt: null, listed: ['b'], sub: { tier: 'free', status: 'none', expiresAt: null } as TrackUser['sub'] },
    ],
  });
  const x = r.people.find((p) => p.uid === 'x')!, y = r.people.find((p) => p.uid === 'y')!;
  assert.deepEqual([x.stage, x.using, x.until], ['before', true, '2027-01-31T00:00:00Z']);
  assert.deepEqual([y.stage, y.using, y.until], ['before', undefined, null]);
  assert.doesNotMatch(read('app/profile/waitlist-track.tsx'), /앱을 다시 켜면/);
});
