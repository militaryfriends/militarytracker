/**
 * 대기자 현황(2027-01-01 대표 "누가 가입했고 누가 결제수단 등록해서 실제로 신청했는지 관리자가 한눈에") — 순수 계산.
 * 앱 시험(src/utils/__tests__/waitTrack0101.test.ts)이 이 파일을 직접 읽는다. 읽어 오는 곳은 waitlist.ts waitlistTrack.
 *
 * 명단에는 해시만 있어, 이름 · 이메일은 가입한 사람만 보인다. 가입 전인 사람은 수로만 센다.
 */
import { isProSub, isStoreSub, type Subscription } from './subPure';
import { offerOf } from './offerPure';
import { rowsOf, type Entry } from './waitlistPure';

export interface TrackEntry extends Entry { days?: unknown }

/**
 * 지금 어디까지 왔나
 *  before   명단 이메일(번호)로 가입했지만 아직 확인 전(현황을 열면 서버가 확인한다 · 지금 이용 중이면 그 뒤에)
 *  ready    명단 확인됨, 결제 수단 등록 전
 *  free     결제 수단 등록 · 무료 기간 중      stopping 해지 예약(그날까지는 쓴다)
 *  paying   유료로 이용 중                      issue    결제 실패(스토어가 다시 시도하는 중)
 *  ended    끝남                                given    스토어를 거치지 않고 받음(11/28 전 방식 · 관리자 지급)
 */
export type Stage = 'before' | 'ready' | 'free' | 'stopping' | 'paying' | 'issue' | 'ended' | 'given';
/** 스토어에서 결제 수단을 등록한 적이 있는 단계 */
export const CARD_STAGES: readonly Stage[] = ['free', 'stopping', 'paying', 'issue', 'ended'];

export interface TrackUser {
  uid: string; email: string | null; name: string | null; createdAt: string | null; sub: Subscription;
  /** 이 사람의 이메일 · 적어 둔 번호가 가리키는 명단 항목(있는 것만) */
  listed: string[];
}
export interface TrackPerson {
  uid: string; name: string | null; email: string | null; stage: Stage;
  /** 가입한 때 · 결제 수단을 등록한 때 */
  joinedAt: string | null; cardAt: string | null;
  /** 받는(받을) 무료 일수 90 · 30 */
  days: number;
  store: 'ios' | 'android' | null;
  /** 무료 · 구독이 끝나거나 다음에 결제되는 때 */
  until: string | null;
  /** before 에서만: 지금 다른 이용권(코드 · 관리자 지급)을 쓰는 중이라 그것이 끝난 뒤 확인한다. 끝나는 날은 until */
  using?: boolean;
}
export interface TrackTotals { applied: number; joined: number; card: number; paying: number }
export interface Track {
  at: string; total: TrackTotals; m3: TrackTotals; m1: TrackTotals;
  /** 무료를 시작한 뒤 계정을 지운 신청자(누구였는지는 남기지 않는다) */
  left: number;
  people: TrackPerson[];
}

export interface Applicant { days: number; by: string | null; spent: boolean }

/** 명단 항목을 신청자로 묶는다 — 이메일이나 번호가 하나라도 겹치는 신청은 한 사람(waitlistPure.ts 와 같은 규칙) */
export function applicants(entries: TrackEntry[]): { list: Applicant[]; of: Map<string, number> } {
  const parent = entries.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const first = new Map<string, number>();
  entries.forEach((e, i) => rowsOf(e).forEach((r) => {
    const j = first.get(r);
    if (j === undefined) first.set(r, i); else parent[root(i)] = root(j);
  }));
  const list: Applicant[] = [];
  const at = new Map<number, number>();
  const of = new Map<string, number>();
  entries.forEach((e, i) => {
    const r = root(i);
    let k = at.get(r);
    if (k === undefined) { k = list.push({ days: 0, by: null, spent: false }) - 1; at.set(r, k); }
    of.set(e.id, k);
    const a = list[k];
    a.days = Math.max(a.days, Number(e.days) || 0);
    if (e.spent === true) a.spent = true;
    else if (typeof e.claimedBy === 'string' && e.claimedBy) a.by = e.claimedBy;
  });
  return { list, of };
}

export function stageOf(sub: Subscription, now = Date.now()): Exclude<Stage, 'before'> {
  if (sub.waitlist === 'eligible') return 'ready';
  if (!isStoreSub(sub)) return 'given';
  if (!isProSub(sub, now)) return 'ended';
  if (sub.status === 'grace') return 'issue';
  if (sub.status === 'canceled') return 'stopping';
  return sub.status === 'trial' ? 'free' : 'paying';
}

const offerDay = (days: number | undefined): number => (offerOf(days) === 'm3' ? 90 : 30);

export function trackWaitlist(a: {
  entries: TrackEntry[]; users: TrackUser[];
  /** uid → 결제 수단을 등록한 때 */
  cardAt: Map<string, string>;
  now?: number;
}): Track {
  const now = a.now ?? Date.now();
  const { list, of } = applicants(a.entries);
  const mine = new Map<string, Applicant>();
  list.forEach((g) => { if (g.by) mine.set(g.by, g); });

  const people: TrackPerson[] = [];
  /** 이 사람이 신청할 때 받은 기간(명단) — 방식(모두 3개월 …)을 바꿔도 신청 수와 같은 칸에 센다 */
  const listDays = new Map<string, number>();
  const waiting = new Set<Applicant>();
  for (const u of a.users) {
    const { sub } = u;
    // 초대 코드로 온 사람은 대기자가 아니다
    if (sub.waitlistFrom === 'code') continue;
    const on = sub.waitlist === 'eligible' || sub.waitlist === 'claimed';
    // 확인 전: 명단에 있는데 아직 아무 계정도 받지 않은 신청만. 다른 계정이 받은 신청의 두 번째 계정은 세지 않는다
    const hit = on ? undefined : u.listed.map((id) => of.get(id)).filter((k): k is number => k !== undefined).map((k) => list[k])
      .find((g) => !g.by && !g.spent && !waiting.has(g));
    if (!on && !hit) continue;
    if (hit) waiting.add(hit);
    const g = hit ?? mine.get(u.uid);
    // 확인을 거치지 않고 바로 결제한 사람은 결제한 단계로 보인다
    const early = !!hit && !isStoreSub(sub);
    const stage: Stage = early ? 'before' : stageOf(sub, now);
    listDays.set(u.uid, offerDay(g?.days || sub.waitlistDays));
    people.push({
      uid: u.uid, name: u.name, email: u.email, stage,
      joinedAt: u.createdAt, cardAt: CARD_STAGES.includes(stage) ? a.cardAt.get(u.uid) ?? null : null,
      days: offerDay(hit ? hit.days : sub.waitlistDays ?? g?.days),
      store: sub.source === 'ios' || sub.source === 'android' ? sub.source : null,
      until: (early && !isProSub(sub, now)) || stage === 'ready' ? null : sub.expiresAt,
      ...(early && isProSub(sub, now) ? { using: true } : {}),
    });
  }
  const last = (p: TrackPerson): string => p.cardAt ?? p.joinedAt ?? '';
  people.sort((x, y) => (last(x) < last(y) ? 1 : last(x) > last(y) ? -1 : 0));

  const tally = (day?: number): TrackTotals => {
    const p = people.filter((x) => day === undefined || listDays.get(x.uid) === day);
    return {
      applied: list.filter((g) => day === undefined || offerDay(g.days) === day).length,
      joined: p.length,
      card: p.filter((x) => CARD_STAGES.includes(x.stage)).length,
      paying: p.filter((x) => x.stage === 'paying').length,
    };
  };
  return { at: new Date(now).toISOString(), total: tally(), m3: tally(90), m1: tally(30), left: list.filter((g) => g.spent).length, people };
}
