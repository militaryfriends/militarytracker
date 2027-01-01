/**
 * 회원 현황(2027-01-01 밤 대표 "10만 코드를 인스타에 뿌리면 대기자 아닌 사람들도 봐야 하는데, 통합적으로") — 순수 계산.
 * 회원 모두를 '어디서 왔나 × 어디까지 왔나'로 본다. 대기자 부분은 waitlistTrackPure.ts 를 그대로 쓴다(수가 달라지지 않게).
 * 앱 시험(src/utils/__tests__/memberTrack0101.test.ts)이 이 파일을 직접 읽는다. 읽어 오는 곳은 waitlist.ts memberTrack.
 */
import { isMaxSub, isProSub, isStoreSub, type Subscription } from './subPure';
import { CARD_STAGES, offerDay, stageOf, trackWaitlist, type Stage, type TrackEntry, type TrackPerson, type TrackTotals, type TrackUser } from './waitlistTrackPure';

/**
 * 어디서 왔나 — 한 사람은 한 곳에만 센다(위에서부터)
 *  m3 · m1  사전 신청자(명단에 적힌 기간)      event  인스타 10만 코드로 처음 시작한 사람
 *  code     초대 코드(테스터 · 지인)            open   그냥 가입한 사람
 */
export const FROMS = ['m3', 'm1', 'event', 'code', 'open'] as const;
export type From = (typeof FROMS)[number];
/** 10만 코드 — start: 이 코드로 시작 · add: 쓰던 기간에 1개월 더하기로 함 · done: 더해졌다. 대기자도 add · done 이 된다 */
export type EventUse = 'start' | 'add' | 'done';

export interface MemberUser extends TrackUser { role?: string | null; login?: string | null; seenAt?: string | null }
export interface MemberRow extends Omit<TrackPerson, 'days' | 'listed'> {
  from: From;
  /** 받는(받을) 무료 일수. 그냥 가입한 사람은 스토어 무료를 쓰는 동안만 14 */
  days: number | null;
  event: EventUse | null;
  /** 지금 열려 있는 요금제 */
  plan: 'premium' | 'max' | null;
  admin?: true;
  /** 가입 방법 · 마지막으로 연 때 */
  login: string | null; seenAt: string | null;
}
/** promoRedemptions 한 줄 */
export interface CodeUse { uid: string; days?: unknown; event?: unknown }
export type StageCount = Partial<Record<Stage, number>>;

export interface MemberTrack {
  at: string;
  /** 사전 신청 → 가입 → 결제 등록 → 유료(대기자만) */
  wait: { total: TrackTotals; m3: TrackTotals; m1: TrackTotals; left: number };
  /** 어디서 왔나 × 어디까지 왔나 사람 수. 목록은 잘려도 이 수는 모두 센 것이다 */
  count: Record<From, StageCount>;
  event: { start: number; add: number; done: number; stages: StageCount };
  people: MemberRow[];
  /** 너무 많아 목록에서 뺀 사람 수 */
  more: number;
}

/** 스토어 무료 체험 일수(subscription.ts TRIAL_DAYS 와 같게) */
const TRIAL_DAYS = 14;
/** 한 번에 보내는 사람 수 — 넘으면 최근에 움직인 사람부터 */
export const PEOPLE_MAX = 5000;

/** 대기자가 아닌 사람의 단계 — 스토어 결제도 이용권도 없으면 '결제 등록 전' */
const openStage = (sub: Subscription, now: number): Exclude<Stage, 'before'> =>
  (sub.waitlist === 'eligible' || isStoreSub(sub) ? stageOf(sub, now) : isProSub(sub, now) ? 'given' : 'ready');

export function trackMembers(a: {
  entries: TrackEntry[]; users: MemberUser[]; cardAt: Map<string, string>; codes: CodeUse[];
  /** 이름 · 이메일에 이 글자가 든 사람만 목록에(사람 수는 그대로 모두 센다) */
  find?: string; now?: number; max?: number;
}): MemberTrack {
  const now = a.now ?? Date.now();
  const w = trackWaitlist({ entries: a.entries, users: a.users, cardAt: a.cardAt, now });
  const waiting = new Map(w.people.map((p) => [p.uid, p]));
  const used = new Map<string, CodeUse[]>();
  a.codes.forEach((c) => used.set(c.uid, [...(used.get(c.uid) ?? []), c]));

  const all = a.users.map((u): MemberRow => {
    const { sub } = u;
    const codes = used.get(u.uid) ?? [];
    const ev = codes.find((c) => c.event)?.event;
    // 아이폰에서 애플 공식 코드로 시작한 사람은 우리 코드 기록이 없고, 받은 1개월만 구독에 적힌다(eventPure.ts appleCodeMonth)
    const event: EventUse | null = ev === 'start' || (!ev && sub.bonusDays && sub.bonusFrom) ? 'start'
      : ev === 'add' || sub.bonusDays ? (sub.bonusFrom ? 'done' : 'add') : null;
    const p = waiting.get(u.uid);
    const from: From = p ? p.listed === 90 ? 'm3' : 'm1'
      : event === 'start' ? 'event' : sub.waitlistFrom === 'code' || codes.some((c) => !c.event) ? 'code' : 'open';
    const stage = p?.stage ?? openStage(sub, now);
    const pro = isProSub(sub, now);
    const store = sub.source === 'ios' || sub.source === 'android' ? sub.source : null;
    return {
      uid: u.uid, name: u.name, email: u.email, stage, from, event,
      joinedAt: u.createdAt, cardAt: p ? p.cardAt : CARD_STAGES.includes(stage) ? a.cardAt.get(u.uid) ?? null : null,
      days: p ? p.days : from === 'event' ? 30 : from === 'code' ? offerDay(sub.waitlistDays ?? (Number(codes.find((c) => !c.event)?.days) || undefined))
        : store && sub.status === 'trial' && pro ? TRIAL_DAYS : null,
      store, until: p ? p.until : stage === 'ready' ? null : sub.expiresAt,
      ...(p?.using ? { using: true } : {}),
      plan: pro ? isMaxSub(sub, now) ? 'max' : 'premium' : null,
      ...(u.role === 'admin' ? { admin: true as const } : {}),
      login: u.login ?? null, seenAt: u.seenAt ?? null,
    };
  });

  const count = Object.fromEntries(FROMS.map((f) => [f, {}])) as Record<From, StageCount>;
  const event = { start: 0, add: 0, done: 0, stages: {} as StageCount };
  const up = (c: StageCount, v: Stage) => { c[v] = (c[v] ?? 0) + 1; };
  for (const p of all) {
    up(count[p.from], p.stage);
    if (!p.event) continue;
    up(event.stages, p.stage);
    if (p.event === 'start') event.start++; else { event.add++; if (p.event === 'done') event.done++; }
  }

  const last = (p: MemberRow): string => [p.cardAt, p.joinedAt].reduce<string>((x, y) => (y && y > x ? y : x), '');
  const word = (a.find ?? '').trim().toLowerCase();
  const list = (word ? all.filter((p) => `${p.name ?? ''} ${p.email ?? ''}`.toLowerCase().includes(word)) : all)
    .sort((x, y) => (last(x) < last(y) ? 1 : last(x) > last(y) ? -1 : 0));
  const people = list.slice(0, a.max ?? PEOPLE_MAX);
  return { at: w.at, wait: { total: w.total, m3: w.m3, m1: w.m1, left: w.left }, count, event, people, more: list.length - people.length };
}
