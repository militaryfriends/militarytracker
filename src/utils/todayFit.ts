/**
 * 오늘만 맞추기 (12/25 대표: "운동을 하러 가서 아픈 부위가 있다거나 … 운동 시간이 40분밖에 없다고 가정했을 때의 휴식 시간 … 개인화 되는지").
 *
 * 저장된 루틴은 건드리지 않는다 — 운동을 시작할 때(또는 하는 중에) 오늘 것만 바꾼다. 다 나으면 · 내일이 되면 저절로 원래대로다.
 *  · 아픈 곳: 그 관절에 힘이 많이 실리는 종목(data/joints.ts)을 같은 부위의 다른 종목으로 바꾸고, 없으면 뺀다. 회원이 끌 때까지 이어진다.
 *  · 가볍게: 세트를 하나씩 줄이고 여유를 1회 더 남긴다. 그날만.
 *  · 시간: 손해가 적은 것부터 줄인다 — 작은 종목 휴식 1분 → 큰 종목 휴식 2분 → 작은 종목 2세트 → 큰 종목 휴식 1분 30초
 *          → 작은 종목 빼기(뒤에서부터, 그 부위의 하나뿐인 종목은 남긴다) → 큰 종목 2세트 → 남은 작은 종목 → 큰 종목 빼기. 그날만.
 *          단 운동 두 번을 잇달아 같은 시간으로 고르면 늘 그 시간뿐인 사람이다 — 매번 다시 고르지 않게 끌 때까지 이어 간다.
 *
 * 시간 순서의 근거(방향): 시간이 없으면 여러 관절을 쓰는 큰 종목을 먼저(Iversen 등 2021). 휴식은 1분을 넘기면 조금 유리하고
 * 1분 30초를 넘기면 근육 크기 차이가 뚜렷하지 않았다(Singer 등 2024) — 그래서 1분 · 1분 30초 아래로는 줄이지 않는다.
 * 가볍게의 숫자(세트 하나)는 연구가 정해 주지 않는다 — 양을 4분의 1쯤 덜어 내는 선에서 고른 값이다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다. 저장(기기)은 appStore.care.
 */
import { canDo, kitOf } from '../data/equipment';
import { autoEx, exById, type Place } from '../data/exercises';
import { FILL_ORDER, JOINTS, hurts, isBig, loadAll, loadOn, loadSum, patternOf, type Joint } from '../data/joints';
import { DANGER, LUMBAR, allSlotIds } from '../data/planTemplates';
import { capMinutesOf } from '../data/routines';
import type { ExerciseSession, UserProfile } from '../types';
import { hasSimilar } from './planAddons';
import { easyBlocked, easyOf } from './planner';
import { daySets, prescription, roundMinutes, SET_WORK_SEC, type DaySets, type Lv } from './prescription';
import { restFor } from './restPref';

// ─── 고른 것(기기에 남는 것) ─────────────────────────────────────────────

export interface Care {
  /** 아픈 곳 — 회원이 끌 때까지 */
  pain: Joint[];
  /** 가볍게 하기로 한 날(YYYY-MM-DD) */
  lightOn?: string;
  /** 쓸 수 있는 시간(분)과 고른 날 */
  mins?: number;
  minsOn?: string;
  /** 시간을 고른 날과 그날 마지막에 고른 값 — 최근 두 날 */
  asks?: { m: number; on: string }[];
  /** 늘 이 시간뿐이다(분) — '그대로'로 끌 때까지 */
  always?: number;
  /** 가볍게 한 날(기록의 날짜, 최근 몇 번) — 그날 낮춰 든 무게를 다음 운동의 기본값으로 쓰지 않는다 */
  lightDays?: string[];
  /** 다시 괜찮아졌다고 끈 곳 — 코치가 옛 기억("무릎이 아프다고 함")으로 계속 피하지 않게 2주 동안 알려 준다 */
  healed?: { j: Joint; at: string }[];
}
export interface Today { pain: Joint[]; light: boolean; mins: number | null }

export const NO_CARE: Care = { pain: [] };
/** 고를 수 있는 시간(분) */
export const MINUTES: readonly number[] = [20, 30, 40, 50];
const HEALED_DAYS = 14;
/** 이보다 오래전에 고른 시간은 '잇달아'로 치지 않는다 */
const ASK_DAYS = 14;
const LIGHT_KEEP = 8;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isJoint = (v: unknown): v is Joint => (JOINTS as readonly unknown[]).includes(v);
const isMins = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 300;
const joints = (v: unknown): Joint[] => (Array.isArray(v) ? JOINTS.filter((j) => v.some((x) => isJoint(x) && x === j)) : []);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** 운동 조절의 '오늘'은 새벽 4시에 바뀐다 — 밤 11시 55분에 40분을 고르고 0시 20분에 시작하는 사람의 것이 자정에 풀리지 않게 */
export const careDay = (ms: number = Date.now()): string => {
  const d = new Date(ms - 4 * 3_600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 저장본 다듬기 — 모양이 깨졌거나 옛 형식이면 그 칸만 버린다 */
export function normCare(raw: unknown): Care {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { pain: [] };
  const r = raw as Record<string, unknown>;
  const asks = (Array.isArray(r.asks) ? r.asks : [])
    .filter((x): x is { m: number; on: string } => !!x && typeof x === 'object' && isMins((x as { m?: unknown }).m) && isDay((x as { on?: unknown }).on)).slice(-2);
  const lightDays = (Array.isArray(r.lightDays) ? r.lightDays : []).filter(isDay).slice(-LIGHT_KEEP);
  const healed = (Array.isArray(r.healed) ? r.healed : [])
    .filter((h): h is { j: Joint; at: string } => !!h && typeof h === 'object' && isJoint((h as { j?: unknown }).j) && isDay((h as { at?: unknown }).at));
  return {
    pain: joints(r.pain),
    ...(isDay(r.lightOn) ? { lightOn: r.lightOn } : {}),
    ...(isMins(r.mins) && isDay(r.minsOn) ? { mins: r.mins, minsOn: r.minsOn } : {}),
    ...(lightDays.length ? { lightDays } : {}),
    ...(asks.length ? { asks } : {}),
    ...(isMins(r.always) ? { always: r.always } : {}),
    ...(healed.length ? { healed } : {}),
  };
}

/** 오늘 지킬 것 — 시간 · 가볍게는 고른 날에만 산다(늘 같은 시간인 사람은 그 시간으로) */
export function todayOf(raw: unknown, today: string): Today {
  const c = normCare(raw);
  return { pain: c.pain, light: c.lightOn === today, mins: (c.minsOn === today ? c.mins : undefined) ?? c.always ?? null };
}
/** 이 시간을 고르면 끌 때까지 이어지나 — 이미 그렇거나, 지난번에 고른 날에도 같은 시간이었다 */
export function staysOn(raw: unknown, mins: number | null, today: string): boolean {
  const c = normCare(raw);
  if (mins == null) return false;
  if (c.always === mins) return true;
  const last = (c.asks ?? []).filter((a) => a.on !== today).pop();
  const gap = last ? daysBetween(last.on, today) : 0;
  return last?.m === mins && gap > 0 && gap <= ASK_DAYS;
}
export const isOn = (t: Today): boolean => t.pain.length > 0 || t.light || t.mins != null;

/** 고른 것을 바꾼 사본 — 끈 아픈 곳은 '나은 곳'으로 옮겨 적는다 */
export function withCare(raw: unknown, patch: Partial<Today>, today: string): Care {
  const c = normCare(raw);
  const next: Care = { ...c };
  if (patch.pain) {
    next.pain = joints(patch.pain);
    const gone = c.pain.filter((j) => !next.pain.includes(j)).map((j) => ({ j, at: today }));
    const healed = [...(c.healed ?? []).filter((h) => !next.pain.includes(h.j) && !gone.some((g) => g.j === h.j) && daysBetween(h.at, today) <= HEALED_DAYS), ...gone];
    if (healed.length) next.healed = healed; else delete next.healed;
  }
  if (patch.light !== undefined) { if (patch.light) next.lightOn = today; else delete next.lightOn; }
  if (patch.mins !== undefined) {
    if (patch.mins == null) { delete next.mins; delete next.minsOn; delete next.asks; delete next.always; } else {
      next.mins = patch.mins; next.minsOn = today;
      next.asks = [...(c.asks ?? []).filter((a) => a.on !== today), { m: patch.mins, on: today }].slice(-2);
    }
  }
  return next;
}
/**
 * 운동이 끝났다 — 시간 · 가볍게는 여기까지. day 는 운동을 시작한 날(careDay), logDay 는 기록에 적히는 날짜다.
 * 두 번 잇달아 같은 시간으로 했으면 그때부터 늘 그 시간이고, 시간을 안 정하고 한 운동이 끼면 '잇달아'가 끊긴다.
 */
export function afterWorkout(raw: unknown, day: string, logDay: string = day): Care {
  const next: Care = normCare(raw);
  const { mins, light } = todayOf(next, day);
  if (light) next.lightDays = [...(next.lightDays ?? []).filter((d) => d !== logDay), logDay].slice(-LIGHT_KEEP);
  if (mins == null) delete next.asks; else if (staysOn(next, mins, day)) next.always = mins;
  delete next.lightOn; delete next.mins; delete next.minsOn;
  return next;
}
/**
 * 온보딩에서 고른 것(12/25) — 운동 조절과 같은 자리에 같은 모양으로 넣는다. 아픈 곳은 끌 때까지, 시간은 '늘 이 시간'(always)이라
 * 그날만 살고 사라지지 않는다. 그날만 가는 값(오늘 고른 시간 · 가볍게)은 처음 가입이라 없지만, 있더라도 시간 쪽만 새 값으로 바꾼다.
 */
export function onboardCare(raw: unknown, pick: { pain: readonly Joint[]; mins: number | null }): Care {
  const c = normCare(raw);
  const next: Care = { ...c, pain: joints(pick.pain) };
  delete next.mins; delete next.minsOn; delete next.asks; delete next.always;
  if (isMins(pick.mins)) next.always = pick.mins;
  // 다시 아프다고 고른 곳은 '나은 곳'에서 뺀다
  const healed = (c.healed ?? []).filter((h) => !next.pain.includes(h.j));
  if (healed.length) next.healed = healed; else delete next.healed;
  return next;
}
/** 가볍게 한 날들 — 다음 운동의 기본 무게를 고를 때 건너뛴다(stats.lastSetsOf) */
export const lightDaysOf = (raw: unknown): string[] => normCare(raw).lightDays ?? [];
/** 최근에 나았다고 끈 곳 */
export const healedOf = (raw: unknown, today: string): Joint[] =>
  (normCare(raw).healed ?? []).filter((h) => { const d = daysBetween(h.at, today); return d >= 0 && d <= HEALED_DAYS; }).map((h) => h.j);

// ─── 오늘 운동 계산 ───────────────────────────────────────────────────────

export interface FitItem {
  id: string;
  sets: number;
  /** 회원이 운동 중에 직접 고른 종목 — 아픈 곳 규칙으로 바꾸지 않고, 시간이 없을 때도 마지막에 뺀다 */
  keep?: boolean;
}
export interface FitOut { id: string; sets: number; from?: string }
export interface FitCtx {
  level: Lv;
  place: Place;
  kit: Set<string>;
  /** 쉬운 종목부터 권할 사람(입문 여성 · BMI 27 이상) — 자동 루틴과 같은 규칙(planner.easyOf) */
  easy?: boolean;
  /** 내가 ±15초로 맞춰 둔 휴식(이 계정 것) */
  restPrefs?: unknown;
  /** 이번 운동에서 이미 끝낸 세트 수(종목별) */
  done?: Record<string, number>;
  /** 루틴의 그날에 회원이 정한 세트 수(PlanDay.sets). 그날 목록을 만들 때만 쓴다(baseItems) */
  sets?: DaySets | null;
}
export interface FitAsk { pain: readonly Joint[]; light?: boolean; leftSec?: number | null }
export interface FitResult {
  items: FitOut[];
  /** 오늘만 짧아진 휴식(초) — 여기 없으면 평소 값 */
  rest: Record<string, number>;
  /** 남은 세트를 다 하는 데 드는 시간(초) */
  sec: number;
  /** 맞추기 전(초) */
  beforeSec: number;
  swapped: { from: string; to: string }[];
  dropped: { id: string; why: 'pain' | 'light' | 'time' }[];
  /** 남는 종목이 너무 적어 다른 부위에서 채운 것 */
  added: string[];
  /** 아픈 곳에 걸린 종목 수 */
  hit: number;
}

export const fitCtx = (profile: Pick<UserProfile, 'env' | 'equip' | 'level' | 'sex' | 'height' | 'weight'> | null | undefined, restPrefs?: unknown, sets?: DaySets | null): FitCtx => ({
  level: (profile?.level ?? 2) as Lv,
  place: (profile?.env ?? 'gym') as Place,
  kit: kitOf(profile ?? { env: 'gym' }),
  easy: !!profile && easyOf(profile),
  restPrefs,
  ...(sets ? { sets } : {}),
});

/** 저절로 바꿔 넣지 않는 종목 — 보여주기용 · 익히기 어려운 변형(자동 루틴에 넣지 않는 원칙과 같다) */
const SHOWY = new Set([
  'archerpushup', 'plyopushup', 'spiderpushup', 'hindupushup', 'revbench', 'bradford', 'handstandhold', 'zpress', 'pushpress',
  'jumpsquat', 'cubanrotation', 'svend', 'sixwayraise', 'wallsit', 'goodmorning', 'onearmcablecurl', 'mountainclimber', 'flutterkick', 'heeltouch',
]);

/** 남길 최소 종목 — 아픈 곳 때문에 이보다 적게 남으면 다른 부위에서 채운다 */
const MIN_LEFT = 3;
const REST_SMALL = 60;
const REST_BIG = 120;
const REST_BIG_MIN = 90;

export const usable = (id: string, ctx: FitCtx, pain: readonly Joint[]): boolean => {
  const e = exById(id);
  // 아픈 곳이 있으면 쉬운 대체 종목(무릎 푸시업)도 후보다 — 맨몸뿐인 집에서 어깨를 고르면 가슴 종목이 하나도 안 남았다(12/25)
  const easyOk = !easyBlocked(id, !!ctx.easy) || (pain.length > 0 && !ctx.easy);
  return !!e && e.pl.includes(ctx.place) && e.lv <= ctx.level && !DANGER.has(id) && !SHOWY.has(id) && easyOk
    && canDo(id, ctx.kit) && !hurts(id, pain);
};
/** 이미 하는 종목과 겹치나 — 같은 종목 · 사실상 같은 동작 · 허리에 힘이 많이 실리는 종목 두 개째 */
export const clash = (id: string, stay: readonly string[]): boolean =>
  hasSimilar(stay, id) || (loadOn(id, 'back') === 2 && stay.some((x) => loadOn(x, 'back') === 2));

/**
 * 이 종목 대신 할 것 — 같은 부위에서, 같은 움직임 먼저. 아픈 곳을 덜 쓰는 쪽 · 자동 루틴에 쓰는 정석 종목이 앞.
 * 없으면 null(뺀다). stay = 오늘 이미 하는 종목들. only = 그중에서도 이것만(기구를 정해 바꿀 때, utils/coachStyle.ts)
 */
export function substitute(id: string, ctx: FitCtx, pain: readonly Joint[], stay: readonly string[], only?: (id: string) => boolean): string | null {
  const ref = exById(id);
  if (!ref) return null;
  const slots = allSlotIds(ctx.place);
  const own = patternOf(id);
  const bare = (x: string) => !!exById(x)?.eq.every((k) => k === 'bw');
  const score = (x: string) =>
    (patternOf(x) === own ? 0 : 4) + (slots.has(x) ? 0 : 1) + loadSum(x, pain) * 2
    // 큰 종목 자리는 큰 종목으로 · 헬스장에서 기구 종목을 맨몸으로 바꾸는 것은 뒤로
    + (isBig(x) === isBig(id) ? 0 : 3) + (ctx.place === 'gym' && bare(x) && !bare(id) ? 2 : 0)
    + Math.abs((exById(x)?.rest ?? 60) - ref.rest) / 60;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const e of autoEx()) {
    if (e.part !== ref.part || e.id === id || !usable(e.id, ctx, pain) || clash(e.id, stay) || (only && !only(e.id))) continue;
    // 다른 움직임으로 넘어갈 때, 그 움직임이 오늘 이미 있으면 넣지 않는다(카프레이즈 두 가지 · 레그컬 두 가지) · 슈러그는 슈러그끼리만
    const p = patternOf(e.id);
    if (p !== own && (p === 'shrug' || stay.some((x) => patternOf(x) === p))) continue;
    const v = score(e.id);
    if (v < bestScore) { best = e.id; bestScore = v; }
  }
  return best;
}

/** 평소 휴식(초) — 내가 맞춘 값이 있으면 그 값 */
const usualRest = (id: string, ctx: FitCtx): number => { const e = exById(id); return e ? restFor(ctx.restPrefs, id, prescription(e, ctx.level).rest) : REST_SMALL; };

interface Work { id: string; sets: number; done: number; from?: string; keep?: boolean; max: number }

export function fitToday(base: readonly FitItem[], ctx: FitCtx, ask: FitAsk): FitResult {
  const { pain } = ask;
  const doneOf = (id: string) => ctx.done?.[id] ?? 0;
  const rxSets = (id: string) => { const e = exById(id); return e ? prescription(e, ctx.level).sets : 3; };
  const baseRest = (id: string) => usualRest(id, ctx);
  const rest: Record<string, number> = {};
  const restOf = (id: string) => rest[id] ?? baseRest(id);
  const left = (w: Work) => Math.max(0, w.sets - w.done);
  const cost = (w: Work) => left(w) * (restOf(w.id) + SET_WORK_SEC);

  const items = base.filter((b) => !!exById(b.id));
  const swapped: FitResult['swapped'] = [];
  const dropped: FitResult['dropped'] = [];
  const added: string[] = [];
  let hit = 0;
  const beforeSec = items.reduce((a, b) => a + Math.max(0, b.sets - doneOf(b.id)) * (baseRest(b.id) + SET_WORK_SEC), 0);

  // ① 아픈 곳 — 걸리는 종목만 바꾼다. 끝낸 세트는 그 종목 이름으로 남기고 남은 세트부터 새 종목
  let ws: Work[] = [];
  const isHit = (b: FitItem) => pain.length > 0 && !b.keep && hurts(b.id, pain);
  const stay = items.filter((b) => !isHit(b)).map((b) => b.id);
  for (const b of items) {
    const done = doneOf(b.id);
    if (!isHit(b)) { ws.push({ id: b.id, sets: Math.max(b.sets, done), done, keep: b.keep, max: b.sets }); continue; }
    hit++;
    if (done > 0) ws.push({ id: b.id, sets: done, done, max: done });
    const remain = b.sets - done;
    if (remain <= 0) continue;
    const to = substitute(b.id, ctx, pain, stay);
    if (!to) { dropped.push({ id: b.id, why: 'pain' }); continue; }
    stay.push(to);
    // 세트 수를 손대지 않았으면 새 종목의 처방대로, 손댔거나 하던 중이면 남은 만큼
    const sets = done > 0 ? remain : b.sets === rxSets(b.id) ? rxSets(to) : b.sets;
    ws.push({ id: to, sets: Math.max(sets, doneOf(to)), done: doneOf(to), from: b.id, max: sets });
    swapped.push({ from: b.id, to });
  }
  const todo = () => ws.filter((w) => left(w) > 0);
  // 남는 종목이 너무 적으면 다른 부위에서 채운다 — 운동 전이거나, 이제 막 시작했을 때(첫 종목에서 어깨가 아픈 날이 제일 흔하다).
  // 3분의 1 넘게 했으면 새로 넣지 않는다(일찍 끝내면 된다). 이미 채워서 하고 있던 종목은 그대로 둔다
  if (hit > 0) {
    const early = items.reduce((a, b) => a + Math.min(b.sets, doneOf(b.id)), 0) * 3 < items.reduce((a, b) => a + b.sets, 0);
    const here = (id: string) => !!ctx.done && id in ctx.done;
    // 아픈 종목에서 끝낸 세트만 남은 칸은 '남은 종목'으로 세지 않는다
    const kept = () => ws.filter((w) => left(w) > 0 || !hurts(w.id, pain)).length;
    const want = Math.min(MIN_LEFT, items.length);
    const slots = [...allSlotIds(ctx.place)].filter((id) => early || here(id));
    for (let round = 0; round < 2; round++) for (const part of FILL_ORDER) {
      if (kept() >= want) break;
      // 채우는 종목은 아픈 곳을 덜 쓰고 허리에 부담이 적은 것부터 — 어깨가 아프다고 데드리프트를 새로 넣지 않는다
      const pick = slots.filter((id) => exById(id)?.part === part && usable(id, ctx, pain) && !clash(id, stay)
        && !LUMBAR.has(id) && !stay.some((x) => patternOf(x) === patternOf(id)))
        .sort((a, b) => loadSum(a, pain) - loadSum(b, pain) || loadOn(a, 'back') - loadOn(b, 'back') || Number(isBig(b)) - Number(isBig(a)) || loadAll(a) - loadAll(b))[0];
      if (!pick) continue;
      stay.push(pick);
      added.push(pick);
      ws.push({ id: pick, sets: Math.max(rxSets(pick), doneOf(pick)), done: doneOf(pick), max: rxSets(pick) });
    }
  }

  const small = (w: Work) => !isBig(w.id) && !w.keep;
  const drop = (w: Work, why: 'light' | 'time') => { ws = ws.filter((x) => x !== w); dropped.push({ id: w.from ?? w.id, why }); };
  /** 오늘 그 부위의 하나뿐인 종목인가 — 빼면 그 부위를 통째로 거르게 된다(전신 네 동작에서 플랭크, 가슴 · 삼두 날의 푸시다운) */
  const lone = (w: Work) => !ws.some((x) => x !== w && exById(x.id)?.part === exById(w.id)?.part);
  /** 뒤에서부터 조건에 맞는 것 */
  const lastOf = (f: (w: Work) => boolean) => [...ws].reverse().find((w) => left(w) > 0 && f(w));

  // ② 가볍게 — 세트 하나씩(2세트는 남긴다). 원래 2세트뿐인 입문 루틴은 작은 종목을 뒤에서부터 덜어 4분의 3 아래로
  if (ask.light) {
    const sum = () => ws.reduce((a, w) => a + left(w), 0);
    const before = sum();
    for (const w of ws) if (w.sets > Math.max(2, w.done)) { w.sets -= 1; w.max = w.sets; }
    while (sum() > before * 0.75 && todo().length > MIN_LEFT) {
      const w = lastOf((x) => small(x) && x.done === 0 && !lone(x)) ?? lastOf((x) => small(x) && x.done === 0);
      if (!w) break;
      drop(w, 'light');
    }
  }

  // ③ 시간 — 손해가 적은 것부터, 맞는 순간 멈춘다
  const total = () => ws.reduce((a, w) => a + cost(w), 0);
  if (ask.leftSec != null) {
    const budget = Math.max(0, ask.leftSec);
    const fits = () => total() <= budget;
    const cap = (f: (w: Work) => boolean, sec: number) => {
      for (const w of [...ws].reverse()) { if (fits()) return; if (left(w) > 0 && f(w) && restOf(w.id) > sec) rest[w.id] = sec; }
    };
    const trim = (f: (w: Work) => boolean, floor = 2) => {
      for (let moved = true; moved && !fits();) {
        moved = false;
        for (const w of [...ws].reverse()) { if (fits()) return; if (f(w) && w.sets > Math.max(floor, w.done)) { w.sets -= 1; moved = true; } }
      }
    };
    const cut = (f: (w: Work) => boolean) => {
      while (!fits() && todo().length > 1) {
        const w = lastOf((x) => f(x) && x.done === 0);
        if (!w) return;
        drop(w, 'time');
      }
    };
    const big = (w: Work) => !small(w);
    cap(small, REST_SMALL);
    cap(big, REST_BIG);
    trim(small);
    cap(big, REST_BIG_MIN);
    cut((w) => small(w) && !lone(w));
    trim(big);
    cut(small);
    cut((w) => !w.keep);
    cut(() => true);
    trim(() => true, 1);
    // 종목을 통째로 빼면 시간이 조금 남는다 — 남은 만큼 큰 종목부터 세트를 돌려준다
    for (const f of [big, small]) for (let moved = true; moved;) {
      moved = false;
      for (const w of ws) if (f(w) && w.sets < w.max && total() + restOf(w.id) + SET_WORK_SEC <= budget) { w.sets += 1; moved = true; }
    }
  }

  const out = ws.filter((w) => w.sets > 0);
  const used = new Set(out.filter((w) => left(w) > 0).map((w) => w.id));
  return {
    items: out.map((w) => ({ id: w.id, sets: w.sets, ...(w.from ? { from: w.from } : {}) })),
    rest: Object.fromEntries(Object.entries(rest).filter(([id]) => used.has(id))),
    sec: total(), beforeSec, swapped: swapped.filter((x) => out.some((w) => w.id === x.to)), dropped, added: added.filter((id) => out.some((w) => w.id === id)), hit,
  };
}

/** 이 날의 종목을 처방대로. own = 그날에 회원이 정한 세트 수 */
export const baseItems = (ids: readonly string[], level: Lv, own?: DaySets | null): FitItem[] =>
  ids.flatMap((id) => { const e = exById(id); return e ? [{ id, sets: prescription(e, level, own).sets }] : []; });

/** 오늘 고른 시간 → 없으면 이름에 시간을 건 루틴('짧게 20분')의 시간 → 없으면 null */
export const minsFor = (ids: readonly string[], mins: number | null): number | null => mins ?? capMinutesOf(ids);

/** 루틴 카드 · 하루 화면의 '약 N분' — 시작하면 실제로 맞춰지는 시간으로 센다(prescription.sessionMinutes + 시간을 건 루틴) */
export function dayMinutes(ids: readonly string[], level: Lv, restPrefs?: unknown, own?: DaySets | null): number {
  const cap = capMinutesOf(ids);
  return roundMinutes(fitToday(baseItems(ids, level, own), { level, place: 'gym', kit: kitOf({ env: 'gym' }), restPrefs }, { pain: [], leftSec: cap == null ? null : cap * 60 }).sec);
}

/** 오늘 종목의 60% 이상이 아픈 곳에 걸리면, 거의 안 걸리는 다른 날의 번호 — 없으면 -1. 다음 차례에 가까운 날이 먼저 */
export function betterDay(days: readonly { ids: readonly string[] }[], cur: number, pain: readonly Joint[]): number {
  if (!pain.length || !days[cur]?.ids.length) return -1;
  const ratio = (ids: readonly string[]) => ids.filter((id) => hurts(id, pain)).length / ids.length;
  if (ratio(days[cur].ids) < 0.6) return -1;
  let best = -1;
  let low = 0.35;
  for (let k = 1; k < days.length; k++) {
    const i = (cur + k) % days.length;
    if (!days[i].ids.length) continue;
    const r = ratio(days[i].ids);
    if (r < low) { best = i; low = r; }
  }
  return best;
}

/**
 * 이 루틴에서 아픈 곳 때문에 달라지는 종목 수 — 날마다 운동할 때와 같은 계산(fitToday)으로 센다. 여러 날에 나오는 종목은 한 번만.
 * 온보딩 끝에 "어깨에 부담이 큰 종목 3개는 다른 종목으로 바꿨어요" 한 줄에 쓴다.
 */
/**
 * 루틴이 적어 둔 날 소개('벤치 · 인클라인 · 플라이')가 오늘 목록에도 맞나 — 아픈 곳 때문에 종목을 바꾸거나 빼거나 다른 부위에서 채웠으면 아니다.
 * 어깨를 골라 둔 가슴 날에 소개는 벤치인데 목록은 플로어 프레스였다(12/26). 그럴 때 화면은 소개를 적지 않는다. 시간 · 가볍게로 줄인 것은 같은 종목이라 그대로 둔다.
 */
export const focusFits = (r: Pick<FitResult, 'hit'>): boolean => r.hit === 0;

export function painChanges(days: readonly { ids: readonly string[]; sets?: Record<string, number>; auto?: Record<string, number> }[], ctx: FitCtx, pain: readonly Joint[]): { swapped: number; dropped: number } {
  const swapped = new Set<string>();
  const dropped = new Set<string>();
  if (pain.length) for (const d of days) {
    const r = fitToday(baseItems(d.ids, ctx.level, daySets(d)), ctx, { pain });
    r.swapped.forEach((x) => swapped.add(x.from));
    r.dropped.filter((x) => x.why === 'pain').forEach((x) => dropped.add(x.id));
  }
  // 어떤 날은 바꾸고 어떤 날은 뺀 종목은 '바꾼 것'으로 센다
  for (const id of swapped) dropped.delete(id);
  return { swapped: swapped.size, dropped: dropped.size };
}

// ─── 진행 중인 운동에 얹기 ────────────────────────────────────────────────

/** 이번 운동에 걸어 둔 것 — base 는 바꾸기 전 목록이라 '그대로'를 고르면 여기서 다시 만든다 */
export interface SessionFit {
  base: FitItem[];
  pain: Joint[];
  light: boolean;
  mins: number | null;
  /** 끝내야 하는 시각(epoch ms) */
  until: number | null;
  /** 이번 운동에서만 쓰는 휴식(초) — ±15초를 눌러도 이 값만 바뀌고 종목별 기억에는 남지 않는다 */
  rest: Record<string, number>;
}
export interface FitSession { data: ExerciseSession[]; exIdx: number; fit?: SessionFit }

const blank = () => ({ w: '', r: '', done: false });
const isOpen = (d: ExerciseSession | undefined): boolean => !!d && d.sets.some((x) => !x.done);
/** 기록 칸이 원래 어느 종목 자리인가 */
const slotOf = (d: ExerciseSession): string => d.from ?? d.id;

export const doneCounts = (data: readonly ExerciseSession[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const d of data) out[d.id] = (out[d.id] ?? 0) + d.sets.filter((x) => x.done).length;
  return out;
};

/**
 * 계산한 목록을 지금 기록 칸에 맞춘다. 끝낸 세트는 무엇을 골라도 지우지 않는다:
 * 목록에서 빠진 종목도 끝낸 세트가 있으면 그 세트만 남겨 앞에 둔다. 적다 만 칸은 자리가 있으면 남긴다.
 */
export function mergeFit(data: readonly ExerciseSession[], items: readonly FitOut[], exIdx: number): { data: ExerciseSession[]; exIdx: number } {
  const next: ExerciseSession[] = items.map((it) => {
    const old = data.filter((d) => d.id === it.id).flatMap((d) => d.sets);
    const want = Math.max(1, it.sets, old.filter((x) => x.done).length);
    let over = Math.max(0, old.length - want);
    // 넘치는 만큼 뒤에서부터 '안 끝낸' 칸만 뺀다 — 비어 있는 칸 먼저, 그다음 적다 만 칸
    let sets = old;
    for (const empty of [true, false]) {
      sets = [...sets].reverse().filter((x) => {
        if (x.done || over <= 0 || (empty && (x.w || x.r))) return true;
        over -= 1;
        return false;
      }).reverse();
    }
    sets = [...sets];
    while (sets.length < want) sets.push(blank());
    return { id: it.id, ...(it.from ? { from: it.from } : {}), sets };
  });
  const lost = data.filter((d) => !items.some((it) => it.id === d.id) && d.sets.some((x) => x.done))
    .map((d) => ({ ...d, sets: d.sets.filter((x) => x.done) }));
  const all = [...lost, ...next];
  // 하던 종목 → 그 자리에 들어온 종목 → 그다음에 할 종목 → 아직 남은 첫 종목
  const cur = data[exIdx];
  const at = (f: (d: ExerciseSession) => boolean) => all.findIndex((d) => isOpen(d) && f(d));
  const tries = [
    at((d) => d.id === cur?.id),
    at((d) => !!cur && slotOf(d) === slotOf(cur)),
    ...data.slice(exIdx + 1).map((n) => at((d) => slotOf(d) === slotOf(n))),
    at(() => true),
  ];
  const idx = tries.find((i) => i >= 0);
  return { data: all, exIdx: idx ?? Math.max(0, all.length - 1) };
}

/**
 * 운동 중에 회원이 손댄 것(종목 바꾸기 · 더하기 · 세트 더하기/지우기 · 순서)을 base 에도 옮긴다 — 시간을 다시 골라도 그 손댄 것이 남게.
 * 시간 · 아픈 곳 때문에 빠져 있던 종목은 원래 앞 종목 뒤에 그대로 둔다.
 */
export function rebase(base: readonly FitItem[], before: readonly ExerciseSession[], after: readonly ExerciseSession[]): FitItem[] {
  const known = new Map(base.map((b) => [b.id, b]));
  const setsIn = (list: readonly ExerciseSession[], slot: string) => list.filter((d) => slotOf(d) === slot).reduce((a, d) => a + d.sets.length, 0);
  const out: FitItem[] = [];
  for (const d of after) {
    const slot = slotOf(d);
    const b = known.get(slot);
    // 조금 전까지 없던 종목 = 회원이 방금 직접 고른 것 — 아픈 곳 규칙으로 다시 바꾸지 않는다
    const picked = !before.some((x) => x.id === d.id);
    const had = out.find((o) => o.id === (b ? slot : d.id));
    if (had) { if (picked) had.keep = true; continue; }
    // 우리가 다른 부위에서 채워 넣은 종목 — 회원이 세트를 손대지 않았으면 원래 목록에 섞지 않는다(아픈 곳을 끄면 빠진다)
    if (!b && !picked && setsIn(after, slot) === setsIn(before, slot)) continue;
    if (!b || picked) out.push({ id: b ? slot : d.id, sets: d.sets.length, keep: true });
    else out.push({ ...b, sets: Math.max(1, b.sets + setsIn(after, slot) - setsIn(before, slot)) });
  }
  // 지금 목록에 없던 것(시간 · 아픈 곳 때문에 빠진 것)만 제자리로 — 회원이 바꿔 버린 종목은 되살리지 않는다
  base.forEach((b, i) => {
    if (out.some((o) => o.id === b.id) || before.some((d) => slotOf(d) === b.id)) return;
    const prev = [...base.slice(0, i)].reverse().find((x) => out.some((o) => o.id === x.id));
    out.splice(prev ? out.findIndex((o) => o.id === prev.id) + 1 : 0, 0, b);
  });
  return out;
}

/** 회원이 기록 칸을 손댄 뒤의 세션 — 걸어 둔 것이 있으면 base 도 같이 옮긴다 */
export function withData<S extends FitSession>(s: S, data: ExerciseSession[], patch: Partial<S> = {}): S {
  return { ...s, ...patch, data, ...(s.fit ? { fit: { ...s.fit, base: rebase(s.fit.base, s.data, data) } } : {}) };
}

/** 바꾸기 전 목록 — 걸어 둔 것이 없으면 지금 기록 칸이 곧 그 목록이다 */
export const baseOf = (s: FitSession): FitItem[] => s.fit?.base ?? s.data.map((d) => ({ id: d.id, sets: d.sets.length }));

/** 하는 중인 운동을 다시 계산하지 않고 있는 그대로 — 시트를 열기만 했을 때 · 코치에 넘길 때 */
export function nowFit(s: FitSession, ctx: FitCtx): FitResult {
  const base = baseOf(s);
  const rest = s.fit?.rest ?? {};
  const pain = s.fit?.pain ?? [];
  const sec = s.data.reduce((a, d) => a + d.sets.filter((x) => !x.done).length * ((rest[d.id] ?? usualRest(d.id, ctx)) + SET_WORK_SEC), 0);
  return {
    items: s.data.map((d) => ({ id: d.id, sets: d.sets.length, ...(d.from ? { from: d.from } : {}) })),
    rest, sec, beforeSec: sec,
    swapped: s.data.flatMap((d) => (d.from ? [{ from: d.from, to: d.id }] : [])),
    dropped: base.filter((b) => !s.data.some((d) => d.id === b.id || d.from === b.id)).map((b) => ({ id: b.id, why: 'time' as const })),
    added: [],
    hit: base.filter((b) => !b.keep && hurts(b.id, pain)).length,
  };
}

/** 정한 시각까지 이만큼도 안 남았으면 시간은 다 쓴 것으로 본다(초) — 한 세트 하고 쉬면 지나간다 */
export const OVER_SEC = 180;
/** 정한 시각까지 실제로 남은 초 — 시간을 안 골랐거나 다 썼으면 null */
export const timeLeft = (fit: Pick<SessionFit, 'until'> | undefined, now: number): number | null => {
  const left = fit?.until != null ? (fit.until - now) / 1000 : null;
  return left != null && left >= OVER_SEC ? left : null;
};
/** 정한 시간보다 몇 분 늦어지고 있나 — 3분이 안 되거나 시간을 안 골랐으면 0. 제 속도로 하는 사람에게는 뜨지 않는다 */
export const lateMin = (s: FitSession, ctx: FitCtx, now: number): number => {
  const left = timeLeft(s.fit, now);
  const over = left == null ? 0 : Math.round((nowFit(s, ctx).sec - left) / 60);
  return over * 60 >= OVER_SEC ? over : 0;
};
/**
 * 하는 중에 다시 맞출 때 쓸 시간(초). 앞서 정한 시각이 지났으면 지금 남은 운동만큼으로 본다 —
 * 5분 넘긴 사람이 "어깨 아파요"를 눌렀다고 남은 운동이 한 세트로 줄거나, 뺐던 종목이 다 돌아오지 않게.
 */
export const leftSecOf = (s: FitSession, ctx: FitCtx, until: number | null, now: number): number | null =>
  until == null ? null : until === s.fit?.until ? timeLeft(s.fit, now) ?? nowFit(s, ctx).sec : Math.max(0, (until - now) / 1000);

/** 오늘 고른 것을 세션에 얹는다. 아무것도 안 골랐으면(그대로) 바꾸기 전 목록으로 되돌린다. 할 종목이 하나도 안 남으면 세션을 그대로 둔다 */
export function fitSession<S extends FitSession>(s: S, ctx: FitCtx, t: Today, until: number | null, now: number): S {
  const base = baseOf(s);
  const r = fitToday(base, { ...ctx, done: doneCounts(s.data) }, { pain: t.pain, light: t.light, leftSec: leftSecOf(s, ctx, until, now) });
  if (!r.items.length) return s;
  const m = mergeFit(s.data, r.items, s.exIdx);
  const next: S = { ...s, ...m };
  if (isOn(t)) next.fit = { base, pain: t.pain, light: t.light, mins: t.mins, until, rest: r.rest };
  else {
    delete next.fit;
    // 다 껐다 — 이제 있는 그대로가 원래 목록이다. '원래 종목' 표시가 남으면 다음에 켤 때 같은 종목이 두 칸 생긴다
    next.data = next.data.map(({ id, sets }) => ({ id, sets }));
  }
  return next;
}

/** 고르는 목록의 순서(종목 교체 · 추가) — 하던 종목과 같은 움직임 먼저, 아픈 곳에 힘이 실리는 것 · 내 기구로 못 하는 것은 맨 뒤. 그 안에서는 원래 순서 */
export function pickOrder<T extends { id: string }>(list: readonly T[], curId: string | null, ctx: Pick<FitCtx, 'kit'>, pain: readonly Joint[]): T[] {
  const rank = (id: string) => (hurts(id, pain) ? 8 : 0) + (canDo(id, ctx.kit) ? 0 : 4)
    + (curId ? (patternOf(id) === patternOf(curId) ? 0 : 2) + (isBig(id) === isBig(curId) ? 0 : 1) : 0);
  return list.map((x, i) => ({ x, i, r: rank(x.id) })).sort((a, b) => a.r - b.r || a.i - b.i).map((o) => o.x);
}
