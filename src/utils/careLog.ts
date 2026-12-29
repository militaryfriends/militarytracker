/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 챙긴 일의 기록(12/30 케어) — 코치가 묻고 회원이 눌러 바뀐 것에 까닭을 붙이고, 한 말을 끝까지 이어받으려고 기기에 적어 두는 것.
 * 순수 함수만. 저장은 appStore.careLog(기기에만, 계정이 바뀌면 비운다). 서버로도 AI 로도 보내지 않는다.
 *  · 까닭(why · swap · food)은 바꾼 그날 그 자리에만 보인다. 까닭을 모르는 변화에는 적지 않는다.
 *  · 되돌리기는 그 뒤로 손대지 않았을 때만 — 처음과 똑같이 돌아가는 것이 확실할 때만 버튼을 보인다.
 */
import { JOINTS, type Joint } from '../data/joints';
import type { PlanDay } from '../types';
import type { Rest } from './restDays';
import type { ThenSaid } from './careThen';
import { normCare, todayOf, type Care } from './todayFit';

/** 가볍게 · 짧게 줄인 까닭 — 회원이 고른 답. said = 회원이 그 값을 직접 골랐다 */
export type WhyCut = 'tired' | 'badSleep' | 'stiff' | 'busy' | 'back' | 'resume' | 'said';
const CUTS: readonly WhyCut[] = ['tired', 'badSleep', 'stiff', 'busy', 'back', 'resume', 'said'];

/** 오늘 운동이 바뀐 까닭 */
export interface TodayWhy {
  on: string;
  /** 이번에 새로 피하기로 한 곳 · 가볍게 한 까닭 · 시간에 맞춘 까닭 */
  pain: Joint[]; light?: WhyCut; mins?: WhyCut;
  /** 며칠 쉬고 왔나(back) */
  days?: number;
  /** 되돌릴 값 · 바꾼 직후의 값(그 뒤 손댔는지 보려고) */
  was: Care; now: string;
  /** 바꾸기 전에 아프다고 해 둔 곳 — 되돌리면 이것도 */
  hurt: HurtSaid | null;
}
/** 루틴이 바뀐 까닭 — 자꾸 건너뛴 종목 · 없는 기구 */
export interface SwapWhy {
  on: string; /** meh = 바꿔 준 종목이 안 맞는다고 해서 다시 바꿨다 */ kind: 'skip' | 'kit' | 'meh';
  /** [루틴의 몇 번째 날, 뺀 종목, 넣은 종목] */
  pairs: [number, string, string][];
  /** 기구 이름(kit) · 되돌릴 때 쓸 수첩의 줄(kit) · 바꾸기 전 날(skip) · 바꾼 직후 그 날의 종목 */
  word?: string; note?: string; was?: PlanDay; ids?: string;
}
/** 못 먹는 음식에 넣은 날 — 회원이 말한 이름과 수첩의 줄 */
export interface FoodWhy { on: string; words: string[]; note: string; /** 넣은 뒤의 '못 먹는 음식' 칸 — 그 뒤 손으로 고쳤으면 되돌리지 않는다 */ now: string }

/** 아프다고 한 곳 — 나았다고 할 때까지. 피하기로 골라 둔 곳은 appStore.care 에 있고 여기는 말만 하고 지나간 곳이다 */
export interface HurtSaid { on: string; j: Joint[] }
/** 바꿔 준 종목 — 두 번 해 볼 때까지. day = 루틴의 몇 번째 날 */
export interface Tried { on: string; list: { day: number; from: string; to: string }[] }
/** 무게가 버겁다고 한 종목. go = 가볍게 하기로 한 날과 뺄 무게 */
export interface Heavy { on: string; ex: string; go?: { on: string; kg: number } }

export interface CareLog { why: TodayWhy | null; swap: SwapWhy | null; food: FoodWhy | null; hurt: HurtSaid | null; tried: Tried | null; heavy: Heavy | null; /** 쉬어 간 날들(utils/restDays.ts) */ rests: Rest[]; /** 설정에서 정한 코치가 부르는 이름(utils/callName.ts) · 마지막으로 부른 날 */ name: string | null; called: string | null; /** 그때와 지금을 말한 것(utils/careThen.ts) */ then: ThenSaid[] }
export const NO_LOG: CareLog = { why: null, swap: null, food: null, hurt: null, tried: null, heavy: null, rests: [], name: null, called: null, then: [] };

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const cut = (v: unknown): WhyCut | undefined => CUTS.find((x) => x === v);
/** 고른 답 → 까닭. 까닭이 되는 답이 아니면 없다 */
export const cutOf = cut;
export const careKey = (c: unknown): string => JSON.stringify(normCare(c));

function normWhy(raw: unknown): TodayWhy | null {
  const r = obj(raw);
  if (!r || !isDay(r.on) || typeof r.now !== 'string') return null;
  const light = cut(r.light); const mins = cut(r.mins);
  return {
    on: r.on, now: r.now, was: normCare(r.was), hurt: normHurt(r.hurt), pain: JOINTS.filter((j) => strs(r.pain).includes(j)),
    ...(light ? { light } : {}), ...(mins ? { mins } : {}), ...(typeof r.days === 'number' ? { days: r.days } : {}),
  };
}
function normSwap(raw: unknown): SwapWhy | null {
  const r = obj(raw);
  if (!r || !isDay(r.on) || (r.kind !== 'skip' && r.kind !== 'kit' && r.kind !== 'meh') || !Array.isArray(r.pairs)) return null;
  const pairs = r.pairs.filter((p): p is [number, string, string] => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'string' && typeof p[2] === 'string');
  const was = obj(r.was);
  return pairs.length ? {
    on: r.on, kind: r.kind, pairs,
    ...(typeof r.word === 'string' ? { word: r.word } : {}), ...(typeof r.note === 'string' ? { note: r.note } : {}),
    ...(was && Array.isArray(was.ids) ? { was: was as unknown as PlanDay } : {}), ...(typeof r.ids === 'string' ? { ids: r.ids } : {}),
  } : null;
}
function normFood(raw: unknown): FoodWhy | null {
  const r = obj(raw);
  const words = strs(r?.words);
  return r && isDay(r.on) && typeof r.note === 'string' && typeof r.now === 'string' && words.length ? { on: r.on, note: r.note, words, now: r.now } : null;
}
function normHurt(raw: unknown): HurtSaid | null {
  const r = obj(raw);
  const j = JOINTS.filter((x) => strs(r?.j).includes(x));
  return r && isDay(r.on) && j.length ? { on: r.on, j } : null;
}
function normTried(raw: unknown): Tried | null {
  const r = obj(raw);
  const list = (Array.isArray(r?.list) ? r.list : []).map(obj).filter((x): x is { day: number; from: string; to: string } => !!x && typeof x.day === 'number' && typeof x.from === 'string' && typeof x.to === 'string')
    .map(({ day, from, to }) => ({ day, from, to }));
  return r && isDay(r.on) && list.length ? { on: r.on, list } : null;
}
function normHeavy(raw: unknown): Heavy | null {
  const r = obj(raw); const go = obj(r?.go);
  return r && isDay(r.on) && typeof r.ex === 'string' ? { on: r.on, ex: r.ex, ...(go && isDay(go.on) && Number(go.kg) > 0 ? { go: { on: go.on, kg: Number(go.kg) } } : {}) } : null;
}
const normThen = (raw: unknown): ThenSaid[] => (Array.isArray(raw) ? raw : []).map(obj)
  .filter((r) => !!r && typeof r.ex === 'string' && isDay(r.on)).map((r) => ({ ex: r!.ex as string, on: r!.on as string })).slice(-12);
const normRests = (raw: unknown): Rest[] => (Array.isArray(raw) ? raw : []).map(obj)
  .filter((r) => !!r && isDay(r.from) && isDay(r.back) && r.back > r.from).map((r) => ({ from: r!.from as string, back: r!.back as string, at: Number(r!.at) || 0 })).slice(-12);
/** 저장본이 옛 모양이거나 깨졌으면 그 칸만 버린다 */
export function normLog(raw: unknown): CareLog {
  const r = obj(raw) ?? {};
  return { why: normWhy(r.why), swap: normSwap(r.swap), food: normFood(r.food), hurt: normHurt(r.hurt), tried: normTried(r.tried), heavy: normHeavy(r.heavy), rests: normRests(r.rests), name: typeof r.name === 'string' ? r.name.slice(0, 40) : null, called: isDay(r.called) ? r.called : null, then: normThen(r.then) };
}

// ─── 오늘 운동이 바뀐 까닭 ──────────────────────────────────────────────────

/** 바꾸기 전(was)과 뒤(next)를 견줘 까닭을 적는다. 새로 걸린 것이 없으면(끄기만 했으면) 까닭도 없다 */
export function whyOf(old: TodayWhy | null, was: Care, next: Care, day: string, o: { cut?: WhyCut; days?: number; hurt?: HurtSaid | null } = {}): TodayWhy | null {
  // 오늘 한 번 바꾸고 이어서 또 바꿨으면 처음으로 되돌린다
  const prev = old && old.on === day && old.now === careKey(was) ? old : null;
  const base = prev?.was ?? was;
  const a = todayOf(base, day); const b = todayOf(next, day); const mid = todayOf(was, day);
  const pain = b.pain.filter((j) => !a.pain.includes(j));
  const light = b.light && !a.light ? (mid.light && prev?.light) || o.cut || 'said' : undefined;
  const mins = b.mins != null && b.mins !== a.mins ? (mid.mins === b.mins && prev?.mins) || o.cut || 'said' : undefined;
  if (!pain.length && !light && !mins) return null;
  const days = o.days ?? prev?.days;
  return { on: day, pain, ...(light ? { light } : {}), ...(mins ? { mins } : {}), ...(days ? { days } : {}), was: normCare(base), now: careKey(next), hurt: prev ? prev.hurt : o.hurt ?? null };
}
/** 지금도 그 까닭 그대로인가 — 날이 바뀌었거나 그 뒤 손댔으면 null */
export const whyNow = (log: unknown, care: unknown, day: string): TodayWhy | null => {
  const w = normLog(log).why;
  return w && w.on === day && w.now === careKey(care) ? w : null;
};
/** 그날 바뀐 루틴의 까닭 — 그 날(idx)에 걸린 것만. ids = 지금 그 날의 종목 */
export function swapNow(log: unknown, day: string, idx: number, ids: readonly string[]): { w: SwapWhy; from: Record<string, string> } | null {
  const w = normLog(log).swap;
  if (!w || w.on !== day) return null;
  const mine = w.pairs.filter(([d, out, to]) => d === idx && ids.includes(to) && !ids.includes(out));
  return mine.length ? { w, from: Object.fromEntries(mine.map(([, out, to]) => [to, out])) } : null;
}
