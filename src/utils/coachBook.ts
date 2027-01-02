/* i18n-skip-file */
/**
 * 코치 수첩(12/29) — 회원이 코치에게 한 말 가운데 앱에 적을 수 있는 것을 모아 두고, 언제 무엇을 물을지 정한다.
 * "점심에 김치찌개 먹었어" 를 들으면 여기 적히고, 식단 탭에 들어갔을 때 코치 창이 '식단에 담을까요?' 하고 묻는다(components/CoachAsk).
 *
 * 저절로 뜨는 창의 규칙
 *  · 한 번에 하나, 하루 세 번까지. 기록을 보고 먼저 꺼내는 말(오랜만이에요 · 자꾸 건너뛰는 종목)은 하루 한 번
 *  · 답 없이 지나가면 한 번만 더 묻고, [나중에]를 누르면 다시 묻지 않는다. 코치 탭의 그 말풍선 아래에는 그대로 남아 언제든 담을 수 있다
 *  · 이미 식단 탭에 적었거나 루틴이 그렇게 되어 있으면 묻지 않는다
 * 순수 함수. 저장은 appStore.coachBook(기기에만).
 */
import type { Kit } from '../data/equipment';
import type { Place } from '../data/exercises';
import type { MealRecord, Plan, PlanDay, SetRecord } from '../types';
import { dayKey, foodKey, hearFix, hearMeals, joinFoods, type HeardFood, type Slot } from './coachHear';
import { hearAvoid, hearKit, hearMove, hearWeight, type HeardMove, type MoveCtx, type Scope } from './coachHearPlan';
import { hurtsWhere, type Joint } from '../data/joints';
import { planKey } from './todayDay';
import { careDay } from './todayFit';
import type { TodayOnly } from './todayOnly';
import { hearStyle, planDays, STYLES, styleSwaps, type HeardStyle, type Style } from './coachStyle';
import type { FitCtx } from './todayFit';
import type { KitDay, KitSwap } from './coachKit';
import { NO_TALK, normTalk, type TalkLog } from './coachDaily';

/** open: 아직 안 물었거나 답이 없다 · shut: 나중에 · done: 담았다 */
export type NoteState = 'open' | 'shut' | 'done';
interface Base { id: string; at: number; state: NoteState }
export interface MealNote extends Base { kind: 'meal'; date: string; slot: Slot; told: boolean; foods: HeardFood[]; /** 담은 기록의 createdAt · 담을 때의 내용(손으로 고쳤는지 보려고) */ rec?: string; sig?: string }
/** 되돌리기 — 오늘만 바꾼 것이면 그 앞의 값, 루틴을 바꿨으면 그날 그대로(그 뒤 손으로 고치지 않았을 때만) */
export type MoveUndo = { to: 'today'; was: TodayOnly | null; now: TodayOnly | null } | { to: 'plan'; idx: number; was: PlanDay; now: string[] } | { to: 'now'; add: string[]; /** [뺀 것, 넣은 것, 바꾸기 전 세트] */ swaps: [string, string, SetRecord[]][] };
export interface MoveNote extends Base { kind: 'move'; scope: Scope | null; day?: number; /** 말한 순간의 '오늘 할 날' */ idx?: number; on: string; plan: string; add: string[]; drop: string[]; swap: [string, string][]; /** 코치가 답에 적어 준 운동들 */ coach?: true; undo?: MoveUndo }
export interface WeightNote extends Base { kind: 'weight'; kg: number; date: string; rec?: string }
export interface AvoidNote extends Base { kind: 'avoid'; words: string[]; was?: string }
export interface KitNote extends Base { kind: 'kit'; env: Place; add: Kit[]; drop: Kit[]; was?: string[] | null; /** 적은 뒤의 기구 · 그때 같이 바꾼 루틴의 날들(되돌리기에 쓴다) */ put?: string[]; days?: KitDay[] }
/** '자유중량 위주로 바꿔줘'(1/2, utils/coachStyle.ts) — 무엇이 무엇으로 바뀌는지는 창을 열 때 지금 루틴으로 계산한다. 되돌리기: 루틴이면 days, 오늘 · 지금 운동이면 undo */
export interface StyleNote extends Base { kind: 'style'; style: Style; scope: Scope | null; parts?: HeardStyle['parts']; on: string; plan: string; undo?: MoveUndo; days?: KitDay[] }
export type CoachNote = MealNote | MoveNote | WeightNote | AvoidNote | KitNote | StyleNote;

export interface CoachBook {
  notes: CoachNote[];
  /** 말이 아니라 답 · 기록에서 나온 물음의 [나중에] — 열쇠 */
  shut: string[];
  /** 저절로 띄운 횟수 */
  seen: Record<string, number>;
  /** 오늘(careDay) 저절로 띄운 창 수 · 그중 기록을 보고 꺼낸 것 */
  day: string; autos: number; hints: number;
  /** 듣기 시작한 때(ms). 그 앞의 대화는 '반영해줘' 라고 했을 때만 거슬러 읽는다 */
  since?: number;
  /** 일상 말 — 언제 무엇을 말했고 회원이 뭐라고 답했나(utils/coachDaily.ts) */
  talk: TalkLog;
}
export const NO_BOOK: CoachBook = { notes: [], shut: [], seen: {}, day: '', autos: 0, hints: 0, talk: NO_TALK };

const KEEP = 40;
const KEEP_MS = 7 * 86_400_000;
export const DAY_ASKS = 3;
export const DAY_HINTS = 1;
export const ASK_TWICE = 2;

const isNote = (x: unknown): x is CoachNote => {
  const n = x as CoachNote | null;
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || typeof n.at !== 'number') return false;
  if (n.kind === 'meal') return Array.isArray(n.foods) && typeof n.date === 'string';
  if (n.kind === 'move') return Array.isArray(n.add) && Array.isArray(n.drop) && Array.isArray(n.swap) && (n.undo?.to !== 'now' || Array.isArray(n.undo.swaps));
  if (n.kind === 'avoid') return Array.isArray(n.words);
  if (n.kind === 'kit') return Array.isArray(n.add) && Array.isArray(n.drop) && (n.days === undefined || Array.isArray(n.days));
  if (n.kind === 'style') return STYLES.includes(n.style) && typeof n.plan === 'string';
  return n.kind === 'weight' && typeof n.kg === 'number';
};
/** 저장본이 옛 모양이거나 깨졌어도 멈추지 않게 */
export function normBook(raw: unknown): CoachBook {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Partial<CoachBook>;
  return {
    notes: Array.isArray(b.notes) ? b.notes.filter(isNote) : [],
    shut: Array.isArray(b.shut) ? b.shut.filter((x) => typeof x === 'string').slice(-60) : [],
    seen: b.seen && typeof b.seen === 'object' ? b.seen : {},
    day: typeof b.day === 'string' ? b.day : '', autos: Number(b.autos) || 0, hints: Number(b.hints) || 0, talk: normTalk(b.talk),
    ...(typeof b.since === 'number' ? { since: b.since } : {}),
  };
}
const tidy = (notes: CoachNote[], now: number): CoachNote[] => notes.filter((n) => now - n.at < KEEP_MS).slice(-KEEP);

// ─── 듣기 ──────────────────────────────────────────────────────────────────

export interface HearCtx extends MoveCtx {
  /** 못 먹는 음식(프로필 칸 그대로) · 지금 아는 체중 · 앱이 아는 기구 */
  allergy: string; weight: number | null; have: ReadonlySet<string>;
}

/** 회원이 한 말 하나를 수첩에. fresh = 이 말에서 나온 것들(코치 탭 말풍선 아래에 붙는다) */
export function hear(raw: CoachBook, text: string, at: number, c: HearCtx): { book: CoachBook; fresh: CoachNote[] } {
  const old0 = normBook(raw);
  const book: CoachBook = { ...old0, since: Math.min(old0.since ?? at, at) };
  let notes = tidy(book.notes, at);
  const fresh: CoachNote[] = [];
  let k = 0;
  const id = (kind: string) => `${at}:${kind}:${k++}`;

  // 방금 한 말을 고친다 — '김치찌개 아니고 된장찌개였어'. 두 시간 안에 말한 것만
  const recent = notes.filter((n): n is MealNote => n.kind === 'meal' && n.state !== 'done' && at - n.at < 2 * 3600_000);
  const fix = recent.length ? hearFix(text, recent.flatMap((n) => n.foods.map((f) => f.n))) : null;
  if (fix) {
    notes = notes.flatMap((n) => {
      if (n.kind !== 'meal' || !recent.includes(n) || !n.foods.some((f) => f.n === fix.out)) return [n];
      const rest = n.foods.filter((f) => f.n !== fix.out);
      const foods = fix.to ? joinFoods(rest, [{ n: fix.to }]) : rest;
      if (!foods.length) return [];
      const next: MealNote = { ...n, foods, state: 'open' };
      fresh.push(next);
      return [next];
    });
    return { book: { ...book, notes }, fresh };
  }

  for (const m of hearMeals(text, at)) {
    const old = notes.find((n): n is MealNote => n.kind === 'meal' && n.date === m.date && n.slot === m.slot && n.state !== 'done');
    const foods = old ? joinFoods(old.foods, m.foods) : m.foods;
    // 같은 말을 두 번 했다 — 새로 묻지 않는다
    if (old && foods.length === old.foods.length) { fresh.push(old); continue; }
    const note: MealNote = { id: old?.id ?? id('meal'), at, state: 'open', kind: 'meal', date: m.date, slot: m.slot, told: m.said || !!old?.told, foods };
    notes = [...notes.filter((n) => n !== old), note];
    fresh.push(note);
  }
  const mv = hearMove(text, c);
  if (mv) { const n = moveNote(id('move'), at, mv, c); notes = [...notes.filter((x) => !(x.kind === 'move' && x.state !== 'done' && sameMove(x, n))), n]; fresh.push(n); }
  const st = mv || !c.plan ? null : hearStyle(text, c.show);
  if (st) { const r = noteStyle({ ...book, notes }, st, at, c.plan); notes = r.book.notes; fresh.push(r.note); }
  const kg = hearWeight(text, c.weight);
  if (kg) { const n: WeightNote = { id: id('weight'), at, state: 'open', kind: 'weight', kg, date: dayKey(new Date(at)) }; notes = [...notes.filter((x) => x.kind !== 'weight' || x.state === 'done'), n]; fresh.push(n); }
  const words = hearAvoid(text, c.allergy);
  if (words.length) { const n: AvoidNote = { id: id('avoid'), at, state: 'open', kind: 'avoid', words }; notes = [...notes, n]; fresh.push(n); }
  const kit = hearKit(text, c.place, c.have);
  if (kit) { const n: KitNote = { id: id('kit'), at, state: 'open', kind: 'kit', env: c.place, ...kit }; notes = [...notes, n]; fresh.push(n); }
  return { book: { ...book, notes: notes.slice(-KEEP) }, fresh };
}
const sameMove = (a: MoveNote, b: MoveNote): boolean => a.plan === b.plan && JSON.stringify([a.day, a.add, a.drop, a.swap]) === JSON.stringify([b.day, b.add, b.drop, b.swap]);
const moveNote = (id: string, at: number, m: HeardMove, c: MoveCtx): MoveNote =>
  ({ id, at, state: 'open', kind: 'move', scope: m.scope, ...(m.day !== undefined ? { day: m.day } : {}), idx: c.today, on: careDay(at), plan: planKey(c.plan), add: m.add, drop: m.drop, swap: m.swap });

/** 코치가 답에 적어 준 운동들 — 회원이 루틴을 부탁했을 때 · '방금 말한 루틴 넣어줘' 라고 했을 때 */
export function noteCoachList(raw: CoachBook, ids: readonly string[], at: number, plan: Plan | null): { book: CoachBook; note: MoveNote } {
  const book = normBook(raw);
  const note: MoveNote = { id: `${at}:move:c`, at, state: 'open', kind: 'move', scope: null, on: careDay(at), plan: planKey(plan), add: [...ids], drop: [], swap: [], coach: true };
  // 새로 받은 루틴이 앞에 받은 루틴을 대신한다
  return { book: { ...book, notes: [...tidy(book.notes, at).filter((n) => !(n.kind === 'move' && n.coach && n.state !== 'done')), note].slice(-KEEP) }, note };
}

/** 기구를 정해 바꿔 달라는 말 하나 — 새로 한 말이 앞의 것을 대신한다 */
export function noteStyle(raw: CoachBook, h: Omit<HeardStyle, 'full'>, at: number, plan: Plan | null): { book: CoachBook; note: StyleNote } {
  const book = normBook(raw);
  const note: StyleNote = { id: `${at}:style:0`, at, state: 'open', kind: 'style', style: h.style, scope: h.scope, ...(h.parts ? { parts: h.parts } : {}), on: careDay(at), plan: planKey(plan) };
  return { book: { ...book, notes: [...book.notes.filter((n) => !(n.kind === 'style' && n.state !== 'done')), note].slice(-KEEP) }, note };
}

export const patchNote = (raw: CoachBook, id: string, p: Partial<StyleNote> | Partial<MealNote> | Partial<MoveNote> | Partial<WeightNote> | Partial<AvoidNote> | Partial<KitNote>): CoachBook => {
  const b = normBook(raw);
  return { ...b, notes: b.notes.map((n) => (n.id === id ? ({ ...n, ...p } as CoachNote) : n)) };
};

// ─── 아직 물을 것이 남았나 ──────────────────────────────────────────────────

export interface Now {
  uid: string;
  /** 기기 날짜 · 운동의 오늘(새벽 4시에 바뀐다) */
  date: string; care: string; ms: number;
  plan: Plan | null; today: number;
  /** 오늘 실제로 할 종목 */
  ids: readonly string[];
  /** 오늘 운동을 끝냈다 · 하는 중이다(그 종목들) */
  done: boolean; doing: readonly string[] | null;
  meals: readonly MealRecord[];
  allergy: string; have: ReadonlySet<string>; env: Place;
  pain: readonly Joint[];
  /** 대신할 종목을 고를 때 보는 것(장소 · 기구 · 경력). 없으면 기구로 바꾸기는 묻지 않는다 */
  fit?: FitCtx;
  /** 그림이 있어 목록에 보이는 종목인가 */
  shown?: (id: string) => boolean;
  /** 하는 중인 운동에서 아직 시작하지 않은 종목 */
  fresh?: readonly string[];
  /** 오늘 적은 체중들 */
  weights: readonly { date: string; kg: number }[];
}
/** '밥' 과 '공기밥 · 현미밥' 은 같은 것을 적은 것이다(비빔밥 · 김밥은 아니다) */
const RICE = /^(?:공기|흰쌀|쌀|흰|현미|잡곡|보리|콩|즉석|햇|맨)?밥$/;
const same = (a: string, b: string): boolean => { const x = foodKey(a), y = foodKey(b); if (RICE.test(x) && RICE.test(y)) return true; return x === y || (Math.min(x.length, y.length) > 1 && (x.includes(y) || y.includes(x))); };
const inSlot = (n: MealNote, now: Now) => now.meals.filter((m) => m.userId === now.uid && m.date === n.date && m.t === n.slot);

/** 이 끼니에서 아직 안 적은 음식. 끼니를 회원이 말하지 않았으면 그날 전체에서 찾는다 */
export function leftFoods(n: MealNote, now: Now): HeardFood[] {
  const had = now.meals.filter((m) => m.userId === now.uid && m.date === n.date && (!n.told || m.t === n.slot)).flatMap((m) => m.items.map((i) => i.n));
  return n.foods.filter((f) => !had.some((x) => same(x, f.n)));
}
/** 그 끼니에 이미 적혀 있던 것들의 이름 */
export const alreadyThere = (n: MealNote, now: Now): string[] => inSlot(n, now).flatMap((m) => m.items.map((i) => i.n));
/** 이틀 전까지 — 식단 탭에서 넘겨 볼 수는 있지만 오래된 끼니를 불쑥 묻지 않는다 */
const daysOld = (date: string, today: string): number => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);

export interface MoveDo { day: number; add: string[]; drop: string[]; swap: [string, string][]; /** 고를 수 있는 것. 앞의 것이 기본 */ where: ('today' | 'only' | 'now' | 'plan')[] }
/** 지금 루틴에 대 보고 남은 것. 이미 그렇게 되어 있거나 루틴이 바뀌었으면 null */
export function leftMove(n: MoveNote, now: Now): MoveDo | null {
  if (!now.plan || n.plan !== planKey(now.plan)) return null;
  const stale = n.on !== now.care;
  // '오늘' 이라고 한 말은 그날이 지나면 끝이다. 코치가 짜 준 것은 다음 날까지
  if (n.scope === 'today' && (stale || now.done)) return null;
  // 말한 순간의 날 이야기다 — 운동을 끝내 '오늘'이 다음 날로 넘어가도 그 날 루틴에 묻는다(12/29 검수: 가슴 날에 한 말이 하체 루틴에 들어갔다)
  const day = n.day ?? n.idx ?? now.today;
  const saved = now.plan.days[day];
  if (!saved?.ids.length) return null;
  const mine = day === now.today && !now.done;
  const base: readonly string[] = mine ? now.doing ?? now.ids : saved.ids;
  const safe = (id: string) => !hurtsWhere(id, now.pain).length;
  const add = n.add.filter((id) => !base.includes(id) && safe(id));
  const drop = n.drop.filter((id) => base.includes(id));
  const swap = n.swap.filter(([a, b]) => base.includes(a) && !base.includes(b) && safe(b));
  if (!add.length && !drop.length && !swap.length) return null;
  const where: MoveDo['where'] = [];
  if (mine) {
    if (now.doing) { if (!drop.length) where.push('now'); } else { if (n.coach && n.add.length >= 4) where.push('only'); where.push('today'); }
  }
  // 앞으로 계속 — 저장된 루틴에 대 봐도 바뀌는 것이 있을 때
  if (add.some((id) => !saved.ids.includes(id)) || drop.some((id) => saved.ids.includes(id)) || swap.some(([a, b]) => saved.ids.includes(a) && !saved.ids.includes(b))) where.push('plan');
  if (n.scope === 'plan' && where.includes('plan')) where.sort((a, b) => Number(b === 'plan') - Number(a === 'plan'));
  return where.length ? { day, add, drop, swap, where } : null;
}

export type StyleWhere = 'today' | 'now' | 'plan';
/** 기구로 바꾸기 — 고를 수 있는 것마다 바뀌는 종목. 바꿀 것이 하나도 없으면 null */
export interface StyleDo { where: StyleWhere[]; swaps: Partial<Record<StyleWhere, KitSwap[]>> }
export function leftStyle(n: StyleNote, now: Now): StyleDo | null {
  if (!now.plan || !now.fit || n.plan !== planKey(now.plan)) return null;
  const swapsOf = (days: readonly { day: number; ids: readonly string[] }[]) => styleSwaps(days, n, now.fit!, now.pain, now.shown);
  const swaps: StyleDo['swaps'] = {};
  const where: StyleWhere[] = [];
  const add = (w: StyleWhere, list: KitSwap[]) => { if (list.some((x) => x.to)) { swaps[w] = list; where.push(w); } };
  if (!now.done && n.on === now.care) {
    if (now.doing) {
      // 이미 세트를 적은 종목은 그대로 둔다
      const open = new Set(now.fresh ?? []);
      add('now', swapsOf([{ day: now.today, ids: now.doing }]).filter((x) => open.has(x.from)));
    } else add('today', swapsOf([{ day: now.today, ids: now.ids }]));
  }
  if (n.scope !== 'today') add('plan', swapsOf(planDays(now.plan)));
  if (n.scope === 'plan') where.sort((a, b) => Number(b === 'plan') - Number(a === 'plan'));
  return where.length ? { where, swaps } : null;
}

/** 아직 담을 것이 있는 말인가(물었든 안 물었든) — 코치 탭 말풍선 아래 줄과 '반영해줘' 가 본다 */
export function alive(n: CoachNote, now: Now): boolean {
  if (n.state === 'done') return false;
  switch (n.kind) {
    case 'meal': { const d = daysOld(n.date, now.date); return d >= 0 && d <= 2 && leftFoods(n, now).length > 0; }
    case 'move': return !!leftMove(n, now) && now.ms - n.at < 3 * 86_400_000;
    case 'style': return now.ms - n.at < 3 * 86_400_000 && !!leftStyle(n, now);
    case 'weight': return n.date === now.date && !now.weights.some((w) => w.date === n.date && w.kg === n.kg);
    case 'avoid': return n.words.some((w) => !now.allergy.includes(w));
    case 'kit': return n.env === now.env && (n.add.some((x) => !now.have.has(x)) || n.drop.some((x) => now.have.has(x)));
  }
}

// ─── 지금 무엇을 물을까 ─────────────────────────────────────────────────────

export type AskTab = 'home' | 'plan' | 'diet' | 'my';
/** 말이 아니라 코치의 답 · 기록에서 나온 물음. hint = 기록을 보고 앱이 먼저 꺼내는 말 */
export interface OtherAsk { key: string; tabs: readonly AskTab[]; hint?: boolean }
export type Pick<T extends OtherAsk> = { notes: CoachNote[] } | { other: T };

const WHERE: Record<CoachNote['kind'], readonly AskTab[]> = {
  meal: ['diet'], avoid: ['diet'], move: ['plan', 'home'], kit: ['plan'], weight: ['my', 'home'], style: ['plan', 'home'],
};
const tries = (b: CoachBook, key: string) => Number(b.seen[key]) || 0;
/** 저절로 띄울 창. 없으면 null */
export function nextAsk<T extends OtherAsk>(raw: CoachBook, tab: AskTab, now: Now, others: readonly T[]): Pick<T> | null {
  const b = normBook(raw);
  const mine = b.day === now.care;
  if (mine && b.autos >= DAY_ASKS) return null;
  if (now.doing) return null;
  const open = b.notes.filter((n) => n.state === 'open' && WHERE[n.kind].includes(tab) && tries(b, n.id) < ASK_TWICE && alive(n, now)
    // 코치가 짜 준 운동은 오늘 운동을 끝낸 뒤에는 저절로 묻지 않는다. 다음 운동 날에 묻는다
    && !(n.kind === 'move' && n.coach && now.done)
    // 말한 뒤에 그 끼니를 직접 적었다 — 이름이 달라도 같은 것을 적었을 수 있다. 저절로는 묻지 않는다
    && !(n.kind === 'meal' && n.slot !== '간식' && inSlot(n, now).some((m) => Date.parse(m.createdAt) > n.at || m.date < now.date)));
  const meals = open.filter((n) => n.kind === 'meal');
  if (meals.length) return { notes: meals.sort((a, z) => sortKey(a) - sortKey(z)).slice(-6) };
  if (open.length) return { notes: [open[open.length - 1]] };
  const o = others.find((x) => x.tabs.includes(tab) && !b.shut.includes(x.key) && tries(b, x.key) < (x.hint ? 1 : ASK_TWICE) && !(x.hint && mine && b.hints >= DAY_HINTS));
  return o ? { other: o } : null;
}
const SLOT_AT: Record<Slot, number> = { 아침: 0, 점심: 1, 저녁: 2, 간식: 3 };
const sortKey = (n: CoachNote): number => (n.kind === 'meal' ? Date.parse(`${n.date}T00:00:00Z`) / 1e6 + SLOT_AT[n.slot] : 0);

export const keysOf = <T extends OtherAsk>(p: Pick<T>): string[] => ('notes' in p ? p.notes.map((n) => n.id) : [p.other.key]);
/** 저절로 띄웠다고 적는다 */
export function markShown<T extends OtherAsk>(raw: CoachBook, p: Pick<T>, care: string): CoachBook {
  const b = normBook(raw);
  const mine = b.day === care;
  const hint = 'other' in p && !!p.other.hint;
  const live = new Set([...b.notes.map((n) => n.id), ...b.shut]);
  const seen = Object.fromEntries(Object.entries(b.seen).filter(([k]) => live.has(k) || !/^\d+:/.test(k)).slice(-60));
  for (const k of keysOf(p)) seen[k] = (Number(b.seen[k]) || 0) + 1;
  return { ...b, seen, day: care, autos: (mine ? b.autos : 0) + 1, hints: (mine ? b.hints : 0) + (hint ? 1 : 0) };
}
/** [나중에] — 다시 묻지 않는다 */
export function shutAsk<T extends OtherAsk>(raw: CoachBook, p: Pick<T>): CoachBook {
  const b = normBook(raw);
  if ('other' in p) return { ...b, shut: [...b.shut.filter((k) => k !== p.other.key), p.other.key].slice(-60) };
  const ids = new Set(p.notes.map((n) => n.id));
  return { ...b, notes: b.notes.map((n) => (ids.has(n.id) && n.state === 'open' ? { ...n, state: 'shut' as const } : n)) };
}

// ─── 기록을 보고 ───────────────────────────────────────────────────────────

/** 하던 종목인데 그 날의 지난 세 번에 기록이 없는 것 — 하나만. logs 는 새것부터. 전에 한 적이 없으면(새로 넣은 종목) 말하지 않는다 */
export function goneEx(logs: readonly { dayIdx: number; dayName: string; exercises: readonly { id: string }[] }[], idx: number, day: PlanDay | undefined): string | null {
  if (!day) return null;
  const mine = logs.filter((l) => l.dayIdx === idx && l.dayName === day.name);
  if (mine.length < 4) return null;
  const did = (l: (typeof mine)[number], id: string) => l.exercises.some((e) => e.id === id);
  const last = mine.slice(0, 3);
  // 셋 다 그날 종목의 반 이상은 한 날이어야 한다 — 일찍 끝낸 날을 '건너뛴 종목'으로 읽지 않는다
  if (last.some((l) => day.ids.filter((id) => did(l, id)).length * 2 < day.ids.length)) return null;
  const gone = day.ids.filter((id) => !last.some((l) => did(l, id)) && mine.slice(3).some((l) => did(l, id)));
  return gone.length === 1 ? gone[0] : null;
}
