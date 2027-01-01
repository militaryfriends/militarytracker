/**
 * PT 받는 날(2027-01-01 회원 의견: "피티받는날 설정 … 매주 얼마나 달성했는지, 피티받은거에 따라 그다음날 무슨운동을 해야하는지 추천") — 순수 함수.
 *
 *  · 기록은 부위만 누르면 끝난다(종목 · 선생님 말씀은 선택). 서버 모양은 그대로 workoutLogs 다: dayIdx = PT_DAY_IDX, 첫 종목 칸(id 'pt')에 부위 · 세기를 담는다.
 *    규칙(firestore.rules validLog)이 종목을 1개 이상 요구하고 안쪽 칸은 보지 않아 배포 없이 된다. 이름에 부위를 적어('PT · 하체') 옛 앱 · 코치 서버도 읽는다.
 *  · 다음 운동: 저장된 루틴은 그대로 두고 '다음 차례'만 고른다. AI 가 아니라 규칙이라 늘 같은 답이고 까닭을 한 줄로 말한다.
 *      1) PT 가 차례였던 날과 거의 같으면(종목의 60% 이상이 그 부위) 그날은 한 것으로 치고 다음 차례로
 *      2) PT 에서 한 부위는 그날과 다음 날 피한다. '힘들었어요'면 하루 더. 같은 부위 사이 48시간(ACSM 2014 권고)을 날짜로 옮긴 것이다
 *      3) 안 겹치는 날이 없으면 쉬거나 가볍게 걷기를 권한다(전신 PT)
 */
import { exForLog, type Part } from '../data/exercises';
import type { Plan, PtInfo, PtPart, WorkoutLog } from '../types';
import { WEEK_HOUR_MAX, WEEK_HOUR_MIN, WEEK_ORDER, type WeekHours } from './nudge';

/** 운동 기록에서 PT 를 구분하는 dayIdx(유산소 −2 · 한 번만 하기 −1 과 구분) */
export const PT_DAY_IDX = -3;
/** 부위 · 세기를 담는 첫 칸의 종목 id. 진짜 종목이 아니다 */
export const PT_EX = 'pt';
export const PT_MEMO_MAX = 200;
export const PT_EX_MAX = 12;

export const PT_PARTS: readonly PtPart[] = ['chest', 'back', 'legs', 'shoulders', 'arms', 'abs', 'full'];
export const PT_PART_LABEL: Record<PtPart, string> = {
  chest: '가슴', back: '등', legs: '하체', shoulders: '어깨', arms: '팔', abs: '복근', full: '전신',
};
export const PT_HARD: readonly { value: 1 | 2 | 3; label: string }[] = [
  { value: 1, label: '가벼웠어요' }, { value: 2, label: '적당했어요' }, { value: 3, label: '힘들었어요' },
];

const isPart = (v: unknown): v is PtPart => (PT_PARTS as readonly unknown[]).includes(v);
/** 저장본 · 서버 값 다듬기 — 부위가 하나도 없으면 PT 정보가 아니다 */
export function normPt(raw: unknown): PtInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { parts?: unknown; hard?: unknown; memo?: unknown };
  const parts = PT_PARTS.filter((p) => Array.isArray(r.parts) && r.parts.some((x) => isPart(x) && x === p));
  if (!parts.length) return undefined;
  const memo = typeof r.memo === 'string' ? r.memo.trim().slice(0, PT_MEMO_MAX) : '';
  return { parts, hard: r.hard === 1 || r.hard === 3 ? r.hard : 2, ...(memo ? { memo } : {}) };
}

type LogLike = Pick<WorkoutLog, 'dayIdx' | 'exercises'>;
export const isPt = (l: Pick<WorkoutLog, 'dayIdx'>): boolean => l.dayIdx === PT_DAY_IDX;
export const ptOf = (l: LogLike): PtInfo | undefined => (isPt(l) ? normPt(l.exercises[0]?.pt) : undefined);
/** 그날 운동한 것으로 치는 기록인가 — 세트를 적은 운동이거나 PT. 유산소만 한 날은 아니다 */
export const trained = (l: Pick<WorkoutLog, 'dayIdx' | 'totalSets'>): boolean => l.totalSets > 0 || isPt(l);

/** 기록 이름 — 서버 규칙이 40자까지 받는다. 저장은 한국어 그대로('PT · 하체 · 복근'), 화면은 ptParts 로 번역해 보인다 */
export const ptName = (parts: readonly PtPart[]): string => ['PT', ...PT_PARTS.filter((p) => parts.includes(p)).map((p) => PT_PART_LABEL[p])].join(' · ').slice(0, 40);

/** PT 기록 한 건 */
export function ptLog(o: {
  userId: string; date: string; createdAt: string; info: PtInfo; exs?: readonly { id: string; sets: number }[];
}): Omit<WorkoutLog, 'id'> {
  const exs = (o.exs ?? []).slice(0, PT_EX_MAX).map((x) => ({ id: x.id, sets: Math.max(1, Math.min(20, Math.round(x.sets) || 1)), volume: 0 }));
  return {
    userId: o.userId, date: o.date, dayIdx: PT_DAY_IDX, dayName: ptName(o.info.parts),
    exercises: [{ id: PT_EX, sets: 0, volume: 0, pt: o.info }, ...exs],
    totalSets: exs.reduce((a, x) => a + x.sets, 0), totalVolume: 0, durationSec: 0, createdAt: o.createdAt,
  };
}

/** 종목 부위 → PT 부위 칸 */
export const ptPartOf = (p: Part): PtPart =>
  (p === 'biceps' || p === 'triceps' || p === 'forearms' ? 'arms' : p === 'warm' ? 'full' : p);

// ─── 요일 ─────────────────────────────────────────────────────────────────
/** 일~토 7칸, PT 시각(시) 또는 null. 하나도 없으면 PT 를 안 받는 사람이다(null 로 둔다) */
export const normPtWeek = (v: unknown): (number | null)[] | null =>
  (Array.isArray(v) && v.length === 7
    && v.every((h) => h === null || (Number.isInteger(h) && h >= WEEK_HOUR_MIN && h <= WEEK_HOUR_MAX))
    && v.some((h) => h !== null) ? [...v] as (number | null)[] : null);
export const ptDays = (week: WeekHours | null | undefined): number => (week ?? []).filter((h) => h !== null && h !== undefined).length;
/** 처음 고를 때의 PT 시각 */
export const PT_HOUR = 19;
/** 요일 하나를 켜고 끈다 */
export function togglePtDay(week: WeekHours | null, d: number, hour = PT_HOUR): (number | null)[] | null {
  const now = week ? [...week] : [null, null, null, null, null, null, null] as (number | null)[];
  now[d] = now[d] === null || now[d] === undefined ? hour : null;
  return normPtWeek(now);
}

/**
 * 개인운동 요일을 정한 적이 없는 사람에게 처음 보여 줄 요일 — PT 날을 비켜 n일을 고르게. base = 보통 때의 고른 요일(nudge.ts defaultWeek).
 * PT 와 겹친 만큼은 다른 운동 날에서 가장 먼 날로 옮긴다(같으면 월요일에 가까운 날).
 */
export function fillWeek(base: WeekHours, pt: WeekHours | null, hour: number): (number | null)[] {
  const out = base.map((h, d) => (pt?.[d] != null ? null : h)) as (number | null)[];
  const gap = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
  for (let left = ptDays(base) - ptDays(out); left > 0; left--) {
    const busy = [0, 1, 2, 3, 4, 5, 6].filter((d) => out[d] !== null || pt?.[d] != null);
    const free = WEEK_ORDER.filter((d) => !busy.includes(d));
    if (!free.length) break;
    const far = (d: number) => Math.min(...busy.map((b) => gap(d, b)), 7);
    out[free.reduce((a, d) => (far(d) > far(a) ? d : a), free[0])] = hour;
  }
  return out;
}

/** 이번 주 할 일의 수 — 루틴의 날 수 + PT */
export const weekGoalOf = (planDays: number, week: WeekHours | null | undefined): number => Math.max(1, planDays) + ptDays(week);

/** PT 가 끝날 때쯤(시작 1시간 뒤) 물어볼 시각 — 오늘부터 7일. 이미 적은 날은 뺀다 */
export function ptAskTimes(week: WeekHours | null, loggedDates: readonly string[], now: number = Date.now()): Date[] {
  if (!week) return [];
  const out: Date[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    const h = week[d.getDay()];
    if (h === null || h === undefined) continue;
    d.setHours(h + 1, 5, 0, 0);
    if (d.getTime() <= now + 60_000 || loggedDates.includes(ymd(d))) continue;
    out.push(d);
  }
  return out;
}
const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ─── 다음 운동 ────────────────────────────────────────────────────────────
const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** 이만큼 겹치면 같은 날로 친다 · 이만큼까지는 겹쳐도 괜찮다 */
const SAME = 0.6;
const TOUCH = 0.34;
/** 한 것으로 쳐 주는 것은 일주일 안의 PT 까지 */
const KEEP_DAYS = 6;

const hit = (part: Part, by: ReadonlySet<PtPart>): boolean => by.has('full') || by.has(ptPartOf(part));
/** 그날 종목 가운데 그 부위를 쓰는 몫(0~1) */
export function overlap(ids: readonly string[], parts: ReadonlySet<PtPart>): number {
  const known = ids.map((id) => exForLog(id)?.part).filter((p): p is Part => !!p);
  if (!known.length || !parts.size) return 0;
  return known.filter((p) => hit(p, parts)).length / known.length;
}

export interface PtPick {
  idx: number;
  /** done = PT 가 차례였던 날을 대신함 · avoid = 겹쳐서 다른 날로 · rest = 안 겹치는 날이 없음 */
  why: 'done' | 'avoid' | 'rest' | null;
  /** 까닭이 된 PT 의 부위와 날짜 */
  parts: PtPart[];
  date: string | null;
}

/** base = 루틴 순서로 정한 다음 차례(stats.ts nextDayIdx), today = 오늘(careDay) */
export function ptNext(plan: Plan, logs: readonly WorkoutLog[], base: number, today: string): PtPick {
  const none: PtPick = { idx: base, why: null, parts: [], date: null };
  const pts = logs.map((l) => ({ l, pt: ptOf(l), ago: between(l.date, today) }))
    .filter((x): x is { l: WorkoutLog; pt: PtInfo; ago: number } => !!x.pt && x.ago >= 0 && x.ago <= KEEP_DAYS);
  if (!pts.length) return none;
  const ids = (i: number): readonly string[] => plan.days[i]?.ids ?? [];
  const order = Array.from({ length: plan.days.length }, (_, k) => k);
  const after = (i: number): number => order.map((k) => (i + 1 + k) % plan.days.length).find((k) => ids(k).length > 0) ?? i;

  // 1) 마지막 루틴 운동 뒤의 PT 가 차례였던 날과 같으면 한 것으로 친다(오래된 것부터)
  const last = logs.find((l) => l.dayIdx >= 0);
  const since = pts.filter(({ l }) => !last || l.date > last.date || (l.date === last.date && l.createdAt > last.createdAt))
    .sort((a, b) => (a.l.date === b.l.date ? (a.l.createdAt < b.l.createdAt ? -1 : 1) : a.l.date < b.l.date ? -1 : 1));
  let cur = base;
  let did: (typeof pts)[number] | null = null;
  for (const x of since) {
    if (plan.days.length > 1 && overlap(ids(cur), new Set(x.pt.parts)) >= SAME) { cur = after(cur); did = x; }
  }

  // 2) 아직 쉬어야 하는 부위
  const fresh = pts.filter(({ pt, ago }) => ago <= (pt.hard === 3 ? 2 : 1));
  const sore = new Set(fresh.flatMap(({ pt }) => pt.parts));
  const moved: PtPick = did ? { idx: cur, why: 'done', parts: did.pt.parts, date: did.l.date } : { ...none, idx: cur };
  const now = overlap(ids(cur), sore);
  if (now <= TOUCH) return moved;
  const top = [...fresh].sort((a, b) => a.ago - b.ago)[0];
  const say = { parts: PT_PARTS.filter((p) => sore.has(p)), date: top.l.date };
  // 혼자 어제 · 오늘 한 부위도 피해서 고른다 — PT 를 피하다 어제 한 가슴을 또 권하지 않게
  const mine = new Set<PtPart>(logs.filter((l) => l.dayIdx >= 0 && between(l.date, today) <= 1)
    .flatMap((l) => l.exercises.map((x) => exForLog(x.id)?.part).filter((p): p is Part => !!p).map(ptPartOf)));
  const all = new Set([...sore, ...mine]);
  const rest = order.map((k) => (cur + k) % plan.days.length).filter((k) => ids(k).length > 0);
  const free = rest.find((k) => k !== cur && overlap(ids(k), all) <= TOUCH) ?? rest.find((k) => k !== cur && overlap(ids(k), sore) <= TOUCH);
  if (free !== undefined) return { idx: free, why: 'avoid', ...say };
  const least = rest.reduce((a, k) => (overlap(ids(k), sore) < overlap(ids(a), sore) ? k : a), cur);
  if (overlap(ids(least), sore) >= SAME) return { idx: cur, why: 'rest', ...say };
  return least === cur ? moved : { idx: least, why: 'avoid', ...say };
}
