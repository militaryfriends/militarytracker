// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/cardioFit.ts. 고친 뒤 npm run engine:sync
/**
 * 유산소에 넣을 값 정하기(2027-01-01 대표: "경사 · 속도를 다 입력할 수 있게, 감량하는 사람들은 맞춰서 추천") — 순수 함수.
 *
 *  · 회원이 직접 바꾼 값이 늘 먼저다. 그 뒤로 한 번 하고 나면 그때의 값이 다음 시작이 된다.
 *  · 감량 중인 PREMIUM 회원은 지난 기록을 보고 한 단계씩 올리거나 내린다. AI 가 아니라 규칙이라 늘 같은 답이고 까닭을 한 줄로 말한다.
 *      끝까지 했고 가벼웠다 → 올림 · 두 번 이어서 끝까지 → 올림 · 힘들었다 → 그대로 · 70%도 못 채웠다 → 내림 · 3주 넘게 쉬었다 → 내려서 시작
 *      무릎 · 발목 · 고관절 · 허리가 아픈 동안은 올리지 않는다
 *  · 한 단계는 작게: 경사 1 · 시속 0.2(걷기) · 0.5(뛰기) · 계단 1 · 10와트
 * 코치 서버도 같은 파일을 쓴다(npm run engine:sync → functions/src/engine) — 코치가 말하는 다음 값과 유산소 화면의 값이 어긋나지 않게. 그래서 data/cardio 말고는 아무것도 import 하지 않는다.
 */
import {
  CARDIO_DAY_IDX, FIELDS, cardioMinutes, clampVal, effort, withText,
  type CardioDone, type CardioField, type CardioMachine, type CardioRoutine, type CardioStep, type CardioVals,
} from './cardio';

/** 운동 기록에서 보는 칸만 */
export interface CardioLog {
  dayIdx: number;
  createdAt: string;
  durationSec: number;
  exercises: readonly { id: string; cardio?: CardioDone }[];
}
type Size = string | number | null;

const num = (v?: Size) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};
export function bmiOf(p: { height?: Size; weight?: Size }): number | null {
  const h = num(p.height), w = num(p.weight);
  if (!h || !w || h < 100) return null;
  return w / ((h / 100) ** 2);
}

/** 걷기 · 계단에서 힘이 실리는 곳(data/joints 의 Joint) */
const WALK_JOINTS: readonly string[] = ['knee', 'ankle', 'hip', 'back'];
export const soreLegs = (pain: readonly string[]): boolean => pain.some((j) => WALK_JOINTS.includes(j));

/** 회원이 바꿔 둔 값과 바꾼 때(ISO) — 기기에만(appStore.cardioVals) */
export interface CardioMine { steps: CardioVals[]; at: string }
export const MAX_STEPS = 10;

/** 저장본 · 서버 값 다듬기 — 기구에 있는 값만, 범위 안으로. 쓸 것이 없으면 undefined */
export function normSteps(raw: unknown): (CardioVals & { label?: string })[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.slice(0, MAX_STEPS).flatMap((x) => {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    if (!(Number(r.min) > 0)) return [];
    const v: CardioVals & { label?: string } = { min: clampVal('min', Number(r.min)) };
    for (const k of ['inc', 'kmh', 'lv', 'watt'] as const) if (typeof r[k] === 'number') v[k] = clampVal(k, r[k] as number);
    if (typeof r.label === 'string' && r.label) v.label = r.label.slice(0, 20);
    return [v];
  });
  return out.length ? out : undefined;
}
export function normCardio(raw: unknown): CardioDone | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { steps?: unknown; hard?: unknown };
  const steps = normSteps(r.steps);
  return steps ? { steps, ...(r.hard === 1 || r.hard === 2 || r.hard === 3 ? { hard: r.hard } : {}) } : undefined;
}
export function normMine(raw: unknown): Record<string, CardioMine> {
  const out: Record<string, CardioMine> = {};
  for (const [id, v] of Object.entries((raw && typeof raw === 'object' ? raw : {}) as Record<string, { steps?: unknown; at?: unknown } | null>)) {
    const steps = normSteps(v?.steps);
    if (steps && typeof v?.at === 'string') out[id] = { steps, at: v.at };
  }
  return out;
}

/** up · down 지난 기록으로 올림 · 내림, hold 그대로, back 오래 쉬고 낮춰서, last 지난번 값, mine 직접 정한 값, start 처음이라 낮게, base 원래 값 */
export type FitFrom = 'mine' | 'up' | 'down' | 'hold' | 'back' | 'last' | 'start' | 'base';
/** 그렇게 정한 까닭 — light 가벼웠다 · twice 두 번 끝까지 · short 중간에 멈춤 · hard 힘들었다 · almost 끝까지는 못 채움 · sore 아픈 곳 · rest 오래 쉼 · end 더 올리거나 내릴 데가 없음 · once 아직 한 번 */
export type FitWhy = 'light' | 'twice' | 'short' | 'hard' | 'almost' | 'sore' | 'rest' | 'end' | 'once';
export interface CardioFit {
  steps: CardioStep[];
  from: FitFrom;
  /** 지난 기록으로 정했을 때만 */
  by?: FitWhy;
  why: string | null;
  /** 바뀐 값 — "경사 12 → 13". 그대로면 null */
  diff: string | null;
  /** 지난번에 한 값. 처음이면 null */
  last: CardioStep[] | null;
}

const same = (a: readonly CardioVals[], b: readonly CardioVals[]): boolean =>
  a.length === b.length && a.every((x, i) => x.min === b[i].min && (['inc', 'kmh', 'lv', 'watt'] as const).every((k) => (x[k] ?? 0) === (b[i][k] ?? 0)));
export const sameSteps = same;

/** 그 유산소를 한 기록 — 새것부터 */
const logsOf = (id: string, logs: readonly CardioLog[]): CardioLog[] =>
  logs.filter((l) => l.dayIdx === CARDIO_DAY_IDX && l.exercises[0]?.id === id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
/** 그때 넣은 값 — 값을 적기 전(1/1 이전)의 기록은 원래 값 그대로 한 것이다 */
export const doneSteps = (c: CardioRoutine, l: Pick<CardioLog, 'exercises'>): CardioStep[] => {
  const got = l.exercises[0]?.cardio?.steps;
  return got?.length ? withText(c.machine, got) : c.steps;
};

const WALK_TOP = 6.5;
/** 한 단계 세게(+1) · 약하게(−1). 더 갈 데가 없으면 null */
export function notch(machine: CardioMachine, list: readonly CardioStep[], dir: 1 | -1): CardioStep[] | null {
  const top = (k: CardioField) => Math.max(...list.map((x) => x[k] ?? 0));
  const shift = (k: CardioField, by: number, lo: number, hi: number): CardioStep[] | null => {
    const at = top(k);
    const to = clampVal(k, at + by);
    if (to > hi || to < lo || to === at) return null;
    // 구간이 여럿이면 가장 센 구간만 — 숨 고르기는 그대로 둔다
    return withText(machine, list.map((x) => ((x[k] ?? 0) === at ? { ...x, [k]: to } : x)));
  };
  if (machine === 'stair') return shift('lv', dir, 1, 12);
  if (machine === 'bike') return shift('watt', dir * 10, 20, 300);
  if (machine === 'walk') return shift('kmh', dir * 0.2, 3, 7);
  const walking = top('kmh') < 7;
  if (machine === 'treadmill' && !walking) return shift('kmh', dir * 0.5, 4, 16);
  return shift('inc', dir, 0, 15) ?? shift('kmh', dir * 0.2, 3, WALK_TOP);
}

/** "경사 12 → 13" */
export function diffOf(machine: CardioMachine, a: readonly CardioVals[], b: readonly CardioVals[]): string | null {
  const i = b.findIndex((x, k) => a[k] && FIELDS[machine].some((f) => (x[f] ?? 0) !== (a[k][f] ?? 0)));
  if (i < 0) return null;
  const f = FIELDS[machine].find((k) => (b[i][k] ?? 0) !== (a[i][k] ?? 0))!;
  const from = a[i][f] ?? 0, to = b[i][f] ?? 0;
  return f === 'inc' ? `경사 ${from} → ${to}` : f === 'kmh' ? `시속 ${from} → ${to}` : f === 'lv' ? `속도 ${from} → ${to}` : `${from} → ${to}와트`; // i18n-skip — src/i18n/patterns.ts
}

const BACK_DAYS = 21;

export function cardioFit(o: {
  c: CardioRoutine;
  logs: readonly CardioLog[];
  mine?: CardioMine;
  /** 지난 기록에 맞춰 올리고 내린다 — 감량 중인 PREMIUM 회원 */
  smart: boolean;
  p?: { age?: Size; height?: Size; weight?: Size } | null;
  pain?: readonly string[];
  now: number;
}): CardioFit {
  const { c, now } = o;
  const [l1, l2] = logsOf(c.id, o.logs);
  const last = l1 ? doneSteps(c, l1) : null;
  const out = (steps: CardioStep[], from: FitFrom, why: string | null = null, by?: FitWhy): CardioFit =>
    ({ steps, from, why, diff: last ? diffOf(c.machine, last, steps) : null, last, ...(by ? { by } : {}) });

  if (o.mine && (!l1 || o.mine.at > l1.createdAt)) {
    // 지난번과 같은 값을 골랐어도 회원이 정한 것이다 — 아니면 '그대로 하기'를 눌러도 다시 올라간다
    const steps = withText(c.machine, o.mine.steps);
    return same(steps, last ?? c.steps) ? out(steps, last ? 'last' : 'base') : out(steps, 'mine', '직접 정한 값이에요');
  }
  if (!l1 || !last) {
    // 경사 낮은 판을 권한 사람 가운데 60세부터 · 체질량지수 35부터는 더 짧고 낮게 시작한다
    const bmi = o.p ? bmiOf(o.p) : null;
    if (c.id === 'cardio_incline_easy' && (Number(o.p?.age) >= 60 || (bmi !== null && bmi >= 35))) {
      return out(withText('incline', [{ min: 20, inc: 3, kmh: 4 }]), 'start', '처음에는 20분, 낮은 경사로 시작해요');
    }
    return out(c.steps, 'base');
  }
  if (!o.smart) return out(last, 'last', null);

  const part = (l: CardioLog, s: readonly CardioStep[]) => l.durationSec / (cardioMinutes({ steps: [...s] }) * 60);
  const hard = l1.exercises[0]?.cardio?.hard;
  const move = (dir: 1 | -1, from: FitFrom, by: FitWhy, why: string): CardioFit => {
    const next = notch(c.machine, last, dir);
    return next ? out(next, from, why, by) : out(last, 'hold', '지난번과 같은 값이에요', 'end');
  };
  if (now - Date.parse(l1.createdAt) >= BACK_DAYS * 86_400_000) return move(-1, 'back', 'rest', '오랜만이라 한 단계 낮춰 시작해요');
  const did = part(l1, last);
  if (did < 0.7) return move(-1, 'down', 'short', '지난번에 중간에 멈추셔서 한 단계 낮췄어요');
  if (hard === 3) return out(last, 'hold', '지난번이 힘들었다고 하셔서 그대로 두었어요', 'hard');
  if (did < 0.9) return out(last, 'hold', '지난번과 같은 값이에요', 'almost');
  if (soreLegs(o.pain ?? [])) return out(last, 'hold', '아픈 곳이 있는 동안은 올리지 않아요', 'sore');
  if (hard === 1) return move(1, 'up', 'light', '지난번이 가벼웠다고 하셔서 한 단계 올렸어요');
  const before = l2 ? doneSteps(c, l2) : null;
  if (l2 && before && part(l2, before) >= 0.9 && effort(c.machine, before) >= effort(c.machine, last) * 0.98) {
    return move(1, 'up', 'twice', '지난 두 번을 끝까지 하셔서 한 단계 올렸어요');
  }
  return out(last, 'hold', '지난번과 같은 값이에요', 'once');
}
