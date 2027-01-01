/**
 * 관리자 › 회원 현황(2027-01-01) — 모양과 나누기. 화면(app/profile/members.tsx)이 쓴다.
 * 모양 · 이름의 뜻은 functions/src/memberTrackPure.ts 와 같게(시험 memberTrack0101.test.ts 가 서버 답을 이 모양에 넣어 본다).
 */
export const STAGES = ['before', 'ready', 'free', 'stopping', 'paying', 'issue', 'ended', 'given'] as const;
export type Stage = (typeof STAGES)[number];
/** 스토어에서 결제 수단을 등록한 적이 있는 단계 */
const CARD: readonly Stage[] = ['free', 'stopping', 'paying', 'issue', 'ended'];

export type From = 'm3' | 'm1' | 'event' | 'code' | 'open';
export interface MemberRow {
  uid: string; name: string | null; email: string | null; stage: Stage; from: From; event: 'start' | 'add' | 'done' | null;
  joinedAt: string | null; cardAt: string | null; days: number | null; store: 'ios' | 'android' | null; until: string | null;
  using?: boolean; plan: 'premium' | 'max' | null; admin?: true; login: string | null; seenAt: string | null;
}
export interface Totals { applied: number; joined: number; card: number; paying: number }
type StageCount = Partial<Record<Stage, number>>;
export interface MemberTrack {
  at: string;
  wait: { total: Totals; m3: Totals; m1: Totals; left: number };
  count: Record<From, StageCount>;
  event: { start: number; add: number; done: number; stages: StageCount };
  people: MemberRow[]; more: number;
}

/** 위쪽 탭. event 는 10만 코드를 쓴 사람 모두라 대기자 · 일반 가입과 겹친다(다른 넷은 겹치지 않는다) */
export const VIEWS = ['all', 'wait', 'event', 'open', 'code'] as const;
export type View = (typeof VIEWS)[number];
const FROM: Record<Exclude<View, 'event'>, readonly From[]> = { all: ['m3', 'm1', 'event', 'code', 'open'], wait: ['m3', 'm1'], open: ['open'], code: ['code'] };

export const inView = (p: Pick<MemberRow, 'from' | 'event'>, v: View): boolean => (v === 'event' ? !!p.event : FROM[v].includes(p.from));

/** 단계마다 사람 수. 목록이 잘려도 서버가 모두 센 수를 쓴다 */
export function stagesOf(d: MemberTrack, v: View | From): StageCount {
  if (v === 'event') return d.event.stages;
  const out: StageCount = {};
  for (const f of v === 'm3' || v === 'm1' ? [v] : FROM[v]) for (const s of STAGES) if (d.count[f][s]) out[s] = (out[s] ?? 0) + d.count[f][s]!;
  return out;
}

export function sumOf(c: StageCount): Omit<Totals, 'applied'> {
  const n = (list: readonly Stage[]) => list.reduce((a, s) => a + (c[s] ?? 0), 0);
  return { joined: n(STAGES), card: n(CARD), paying: n(['paying']) };
}

export const matches = (p: Pick<MemberRow, 'name' | 'email'>, word: string): boolean =>
  !word || `${p.name ?? ''} ${p.email ?? ''}`.toLowerCase().includes(word);
