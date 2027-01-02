/**
 * 코치 수첩의 말을 식단 · 루틴 · 내 몸에 실제로 넣고 되돌리는 일(12/29). 무엇을 물을지는 utils/coachBook.ts, 창은 components/CoachAsk.tsx.
 * 여기 있는 것은 전부 회원이 눌렀을 때만 불린다. 두 번 눌러도 한 번만, 저장하는 사이 계정이 바뀌면 이 기기 목록에는 넣지 않는다.
 */
import { dayIdsNow, todayDayNow } from '../hooks/useTodayDay';
import { KIT_LABEL, kitOf, sameKit, type Kit } from '../data/equipment';
import { useAppStore } from '../stores/appStore';
import { exShown } from '../stores/mediaStore';
import { useAuthStore } from '../stores/authStore';
import { lookupTextResult, saveMeal } from './mealService';
import { queueMealSave, removeMealEverywhere } from './mealSync';
import { myFoodsNow, openMyFoods } from './myFoods';
import { saveProfile } from './authService';
import { deleteWeight, localDate, saveWeight } from './workoutService';
import { savePlanEdit } from './coachMoves';
import { alive, hear, leftMove, leftStyle, noteCoachList, noteStyle, patchNote, type AvoidNote, type CoachNote, type HearCtx, type KitNote, type MealNote, type MoveNote, type MoveUndo, type Now, type StyleNote, type StyleWhere, type WeightNote } from '../utils/coachBook';
import { applyKit, equipWith, undoKit, type KitSwap } from '../utils/coachKit';
import { exInReply, hearMove, partMissing } from '../utils/coachHearPlan';
import { quietChat } from '../utils/coachAsk';
import { avoidOf } from '../utils/myPlan';
import { matchMyFood } from '../utils/myFoods';
import { addExercise, removeExercise } from '../utils/planAddons';
import { swapInDay } from '../utils/planEdit';
import { doneToday } from '../utils/stats';
import { careDay, fitCtx, todayOf } from '../utils/todayFit';
import { prefsOf } from '../utils/restPref';
import type { HeardStyle } from '../utils/coachStyle';
import { planKey } from '../utils/todayDay';
import { onlyOf, withOnly } from '../utils/todayOnly';
import { effectiveWeight } from '../utils/body';
import type { MealEntryItem, MealRecord, Plan, SetRecord, UserProfile } from '../types';
import { t, tr } from '../i18n';

const me = (): string | undefined => useAuthStore.getState().user?.uid;

/** 물을 것이 남았는지 볼 때 쓰는 지금 */
export function askNowCtx(): Now {
  const s = useAppStore.getState();
  const today = todayDayNow().idx;
  return {
    uid: me() ?? '', date: localDate(), care: careDay(), ms: Date.now(),
    plan: s.plan, today, ids: dayIdsNow(today), done: doneToday(s.logs), doing: s.session?.data.map((d) => d.id) ?? null,
    meals: s.meals, allergy: s.profile?.allergy ?? '', have: s.profile ? kitOf(s.profile) : new Set(), env: s.profile?.env ?? 'gym',
    pain: s.session?.fit?.pain ?? todayOf(s.care, careDay()).pain, weights: s.weights,
    fit: fitCtx(s.profile, prefsOf(s.restByUser, s.ownerUid)), shown: exShown,
    fresh: s.session?.data.filter((d) => d.sets.every((x) => !x.done && !x.w && !x.r)).map((d) => d.id),
  };
}
function hearCtx(): HearCtx {
  const s = useAppStore.getState();
  const n = askNowCtx();
  return {
    plan: n.plan, today: n.today, ids: n.doing ?? n.ids, place: n.env, kit: s.profile ? kitOf(s.profile) : undefined, pain: n.pain, show: tr, shown: exShown,
    allergy: n.allergy, have: n.have, weight: effectiveWeight(s.profile, s.weights)?.kg ?? null,
  };
}

/** 회원이 코치에게 한 말을 수첩에 적는다. 아직 담을 것이 있는 것만 돌려준다 */
export function hearSaid(text: string, at: number): CoachNote[] {
  let fresh: CoachNote[] = [];
  useAppStore.getState().editBook((b) => { const r = hear(b, text, at, hearCtx()); fresh = r.fresh; return r.book; });
  const now = askNowCtx();
  return fresh.filter((n) => alive(n, now));
}
/** 그 말에서 알아들은 운동 부탁 */
export const movesIn = (text: string) => hearMove(text, hearCtx());
export const partGone = (text: string) => partMissing(text, hearCtx());
/** 그 말풍선 아래 담기 버튼이 떠 있는 것의 종류 — 코치가 버튼과 다른 말을 하지 않게 같이 보낸다 */
export function heardAt(at: number | undefined): string[] {
  if (!at || quietChat(useAppStore.getState().chat)) return [];
  const now = askNowCtx();
  // 서버가 아는 이름으로 — 기구로 바꾸기도 회원에게는 같은 버튼(루틴에 반영하기)이다
  return [...new Set(useAppStore.getState().coachBook.notes.filter((n) => n.at === at && alive(n, now)).map((n) => (n.kind === 'style' ? 'move' : n.kind)))];
}
/** 코치 답에 적힌 운동들. all = 이미 하고 있는 종목까지(회원이 루틴을 통째로 부탁했을 때 '이것만 하기'를 고를 수 있게) */
export function hearReply(reply: string, at: number, least: number): MoveNote | null {
  const c = hearCtx();
  const ids = exInReply(reply, c, true);
  if (ids.length < least || !ids.some((id) => !c.ids.includes(id))) return null;
  let note: MoveNote | null = null;
  useAppStore.getState().editBook((b) => { const r = noteCoachList(b, ids, at, c.plan); note = r.note; return r.book; });
  return note && alive(note, askNowCtx()) ? note : null;
}

/** 앞에서 한 말 · 코치의 답에서 읽은 '이 기구의 운동으로' 를 수첩에. 바꿀 것이 없으면 null */
export function putStyle(h: Omit<HeardStyle, 'full'>, at: number): StyleNote | null {
  let note: StyleNote | null = null;
  useAppStore.getState().editBook((b) => { const r = noteStyle(b, h, at, useAppStore.getState().plan); note = r.note; return r.book; });
  return note && alive(note, askNowCtx()) ? note : null;
}

const patch = (id: string, p: Parameters<typeof patchNote>[2]) => useAppStore.getState().editBook((b) => patchNote(b, id, p));
const noteNow = (id: string): CoachNote | undefined => useAppStore.getState().coachBook.notes.find((n) => n.id === id);

/** 저장 중인 말 — 같은 말을 두 번 넣지 않는다(화면이 바뀌어 잠금이 새로 생겨도) */
const busy = new Set<string>();

// ─── 식단 ──────────────────────────────────────────────────────────────────

/** 음식 이름들의 값 — 만들어 둔 내 음식이 먼저, 나머지는 서버 음식표(MealLog 와 같은 길). AI 를 쓰지 않는다 */
export async function lookFoods(names: readonly string[]): Promise<{ items: MealEntryItem[]; failed: boolean }> {
  const uid = me();
  if (!uid) return { items: [], failed: true };
  await openMyFoods(uid);
  const mine = names.map((n) => matchMyFood(n, myFoodsNow(uid)));
  const rest = names.filter((_, i) => !mine[i]);
  const { items: got, failed } = rest.length ? await lookupTextResult([...rest]) : { items: [], failed: false };
  const items = got.length === rest.length ? mine.map((x) => x ?? got.shift()!) : [...mine.filter((x): x is MealEntryItem => !!x), ...got];
  return { items, failed };
}

/** 담았으면 그 기록의 createdAt. 저장이 안 됐으면 던진다 */
export async function putMealNote(n: MealNote, slot: string, items: MealEntryItem[]): Promise<string | null> {
  const uid = me();
  // 수첩에 없는 말이면(여러 끼를 넣는 사이 계정이 바뀌었다) 넣지 않는다
  const cur = noteNow(n.id);
  if (!uid || busy.has(n.id) || !cur || cur.state === 'done') return null;
  busy.add(n.id);
  try {
    const { record, queued } = await saveMeal(uid, slot, items, 'manual', n.date);
    // 저장하는 사이 계정이 바뀌었으면 이 기기 목록에는 넣지 않는다
    if (me() !== uid) return null;
    useAppStore.getState().addMeal(record);
    patch(n.id, { state: 'done', rec: record.createdAt, sig: mealSig(record) });
    if (queued) queueMealSave(record);
    return record.createdAt;
  } finally { busy.delete(n.id); }
}
const mealSig = (m: Pick<MealRecord, 't' | 'items'>): string => JSON.stringify([m.t, m.items.map((i) => [i.n, i.q, i.u, i.kcal])]);
/** 담은 그대로인가 — 그 뒤에 손으로 고친 끼니는 되돌리기로 지우지 않는다 */
export const canUndoMeal = (n: MealNote): boolean => {
  const m = n.rec ? useAppStore.getState().meals.find((x) => x.createdAt === n.rec && x.userId === me()) : undefined;
  return !!m && (!n.sig || n.sig === mealSig(m));
};
export async function undoMealNote(id: string): Promise<void> {
  const n = noteNow(id);
  if (n?.kind !== 'meal' || !n.rec || busy.has(id) || !canUndoMeal(n)) return;
  busy.add(id);
  try {
    const m = useAppStore.getState().meals.find((x) => x.createdAt === n.rec && x.userId === me());
    if (m) await removeMealEverywhere(m);
    // 되돌린 것은 저절로 다시 묻지 않는다 — 코치 탭에는 남는다
    patch(id, { state: 'shut', rec: undefined });
  } finally { busy.delete(id); }
}

// ─── 루틴 ──────────────────────────────────────────────────────────────────

export type MoveWhere = 'today' | 'only' | 'now' | 'plan';
/** 고른 종목만(keep) 넣는다. 반영했으면 true */
export function putMoveNote(n: MoveNote, where: MoveWhere, keep: ReadonlySet<string>): boolean {
  const uid = me();
  const now = askNowCtx();
  const left = leftMove(n, now);
  if (!uid || !left || !now.plan || !left.where.includes(where)) return false;
  const undo = doMove(uid, now, {
    day: left.day, add: left.add.filter((id) => keep.has(id)), drop: left.drop.filter((id) => keep.has(id)), swap: left.swap.filter(([, b]) => keep.has(b)),
    // '이것만' — 고른 종목이 아닌 것은 오늘 뺀다
    ...(where === 'only' ? { out: now.ids.filter((id) => !(n.add.includes(id) && keep.has(id))) } : {}),
  }, where);
  if (!undo) return false;
  patch(n.id, { state: 'done', undo });
  return true;
}
/** 실제로 바꾸고 되돌릴 것을 돌려준다. 바뀐 것이 없으면 null */
function doMove(uid: string, now: Now, left: { day: number; add: string[]; drop: string[]; swap: [string, string][]; out?: string[] }, where: MoveWhere): MoveUndo | null {
  const st = useAppStore.getState();
  const { add, drop, swap } = left;
  const day = now.plan!.days[left.day];
  let undo: MoveUndo;
  if (where === 'now') {
    if (!st.session) return null;
    for (const id of add) st.appendExercise(id, true);
    const swaps: [string, string, SetRecord[]][] = [];
    for (const [a, b] of swap) {
      const s = useAppStore.getState().session;
      const pos = s?.data.findIndex((d) => d.id === a) ?? -1;
      // 바꾸기 전 세트를 같이 적어 둔다 — 되돌리면 적어 둔 무게까지 돌아오게
      if (s && pos >= 0) { swaps.push([a, b, s.data[pos].sets.map((x) => ({ ...x }))]); st.swapExercise(b, pos); }
    }
    undo = { to: 'now', add, swaps };
  } else if (where === 'plan') {
    const fn = (p: Plan): Plan => {
      let q = p;
      for (const [a, b] of swap) q = swapInDay(q, left.day, a, b);
      for (const id of add) q = addExercise(q, left.day, id);
      for (const id of drop) q = removeExercise(q, left.day, q.days[left.day]?.ids.indexOf(id) ?? -1);
      return q;
    };
    const next = fn(now.plan!);
    if (next === now.plan) return null;
    undo = { to: 'plan', idx: left.day, was: day, now: next.days[left.day].ids };
    savePlanEdit(uid, fn);
  } else {
    const was = st.todayOnly;
    const src = { plan: now.plan, logs: st.logs, today: now.care };
    const next = withOnly(was, left.day, { add, drop: left.out ?? drop, swap: left.out ? [] : swap }, src);
    // null 은 두 가지다 — 바뀐 것이 없거나, 오늘만 바꿨던 것이 다시 루틴 그대로가 되었거나(뒤의 것은 한 일이다)
    if (JSON.stringify(next) === JSON.stringify(onlyOf(was, src))) return null;
    st.setTodayOnly(next);
    undo = { to: 'today', was, now: next };
  }
  return undo;
}
/** 고른 것만 그 기구의 운동으로. 반영했으면 true */
export function putStyleNote(n: StyleNote, where: StyleWhere, keep: (x: KitSwap) => boolean): boolean {
  const uid = me();
  const now = askNowCtx();
  const left = leftStyle(n, now);
  const list = left?.swaps[where]?.filter((x) => x.to && keep(x));
  if (!uid || !now.plan || !list?.length || noteNow(n.id)?.state === 'done') return false;
  if (where === 'plan') {
    const { days } = applyKit(now.plan, list);
    if (!days.length) return false;
    savePlanEdit(uid, (q) => applyKit(q, list).plan);
    patch(n.id, { state: 'done', days });
    return true;
  }
  const undo = doMove(uid, now, { day: now.today, add: [], drop: [], swap: list.map((x) => [x.from, x.to!]) }, where);
  if (!undo) return false;
  patch(n.id, { state: 'done', undo });
  return true;
}
export function canUndoStyle(n: StyleNote): boolean {
  const { plan, session } = useAppStore.getState();
  if (n.undo) return canUndoMove(n as StyleNote & { undo: MoveUndo });
  return n.state === 'done' && !!n.days?.length && !!plan && !session && !undoKit(plan, n.days).kept.length;
}
export function undoStyleNote(id: string): boolean {
  const n = noteNow(id);
  const uid = me();
  if (n?.kind !== 'style' || !uid || !canUndoStyle(n)) return false;
  if (n.undo) undoMove(uid, n.undo);
  else savePlanEdit(uid, (q) => undoKit(q, n.days!).plan);
  patch(id, { state: 'shut', undo: undefined, days: undefined });
  return true;
}
/** 되돌릴 수 있나 — 그 뒤에 루틴을 손으로 고쳤거나 날이 지났으면 못 한다 */
export function canUndoMove(n: Pick<MoveNote, 'state' | 'undo'>): boolean {
  const s = useAppStore.getState();
  if (n.state !== 'done' || !n.undo) return false;
  if (n.undo.to === 'plan') return s.plan?.days[n.undo.idx]?.ids.join() === n.undo.now.join() && !s.session;
  if (n.undo.to === 'today') return JSON.stringify(s.todayOnly ?? null) === JSON.stringify(n.undo.now) && (n.undo.now ?? n.undo.was)?.on === careDay() && !s.session && !doneToday(s.logs);
  const u = n.undo;
  return !!s.session && [...u.add, ...u.swaps.map((x) => x[1])].every((id) => s.session!.data.some((d) => d.id === id && d.sets.every((x) => !x.done && !x.w && !x.r)));
}
export function undoMoveNote(id: string): boolean {
  const n = noteNow(id);
  const uid = me();
  if (n?.kind !== 'move' || !n.undo || !uid || !canUndoMove(n)) return false;
  undoMove(uid, n.undo);
  patch(id, { state: 'shut', undo: undefined });
  return true;
}
function undoMove(uid: string, u: MoveUndo): void {
  const st = useAppStore.getState();
  if (u.to === 'plan') savePlanEdit(uid, (p) => ({ ...p, days: p.days.map((d, i) => (i === u.idx ? u.was : d)) }));
  else if (u.to === 'today') st.setTodayOnly(u.was);
  else {
    if (u.add.length) st.undoCoachEx(u.add);
    for (const [a, b, sets] of [...u.swaps].reverse()) useAppStore.getState().undoCoachEx([b], a, sets);
  }
}
/** 오늘만 바꾼 운동을 모두 되돌린다(운동 탭). 코치 탭의 말풍선 아래에는 다시 반영할 수 있게 남는다 */
export function clearTodayOnly(): void {
  const st = useAppStore.getState();
  st.setTodayOnly(null);
  st.editBook((b) => ({ ...b, notes: b.notes.map((n) => ((n.kind === 'move' || n.kind === 'style') && n.state === 'done' && n.undo?.to === 'today' ? { ...n, state: 'shut' as const, undo: undefined } : n)) }));
}

// ─── 체중 · 못 먹는 음식 · 기구 ───────────────────────────────────────────────

export async function putWeightNote(n: WeightNote): Promise<boolean> {
  const uid = me();
  if (!uid || busy.has(n.id) || noteNow(n.id)?.state === 'done' || n.date !== localDate()) return false;
  busy.add(n.id);
  try {
    const { record } = await saveWeight(uid, n.kg);
    if (me() !== uid) return false;
    useAppStore.getState().addWeight(record);
    patch(n.id, { state: 'done', rec: record.createdAt });
    return true;
  } finally { busy.delete(n.id); }
}
export async function undoWeightNote(id: string): Promise<void> {
  const n = noteNow(id);
  const uid = me();
  if (n?.kind !== 'weight' || !n.rec || !uid) return;
  const st = useAppStore.getState();
  const w = st.weights.find((x) => x.createdAt === n.rec);
  if (w) { await deleteWeight(uid, w); st.setWeights(useAppStore.getState().weights.filter((x) => x.createdAt !== n.rec)); }
  patch(id, { state: 'shut', rec: undefined });
}

/** 프로필을 올리고 화면에도 바로. 기구만 바꾸는 곳(services/noGear.ts)도 쓴다 */
export async function putProfile(p: UserProfile): Promise<boolean> {
  const uid = me();
  if (!uid) return false;
  await saveProfile(uid, p);
  if (me() !== uid) return false;
  useAppStore.getState().setProfile(p);
  useAuthStore.getState().patchUser({ profile: p });
  return true;
}
/** firestore.rules validProfile 의 상한 */
const ALLERGY_MAX = 200;
export async function putAvoidNote(n: AvoidNote): Promise<boolean> {
  const p = useAppStore.getState().profile;
  if (!p || busy.has(n.id)) return false;
  busy.add(n.id);
  try {
    const was = p.allergy ?? '';
    const next = [avoidOf(was) ? was.trim() : '', ...n.words.filter((w) => !was.includes(w))].filter(Boolean).join(', ');
    if (next.length > ALLERGY_MAX || !(await putProfile({ ...p, allergy: next }))) return false;
    patch(n.id, { state: 'done', was });
    return true;
  } finally { busy.delete(n.id); }
}
/**
 * 기구를 적고, 창에서 고른 종목(swaps)을 루틴에서도 같이 바꾼다. 기구가 저장된 뒤에만 루틴을 만진다.
 * 못 적었으면 null, 적었으면 루틴에서 실제로 바뀐 날 수(그사이 손으로 바꾼 종목은 건너뛴다)
 */
export async function putKitNote(n: KitNote, swaps: readonly KitSwap[] = []): Promise<number | null> {
  const p = useAppStore.getState().profile;
  const uid = me();
  if (!uid || !p || p.env !== n.env || busy.has(n.id) || noteNow(n.id)?.state === 'done') return null;
  const seen = planKey(useAppStore.getState().plan);
  busy.add(n.id);
  try {
    const equip = equipWith(p, n);
    if (!(await putProfile({ ...p, equip }))) return null;
    const plan = useAppStore.getState().plan;
    // 저장하는 사이 루틴이 통째로 바뀌었으면 고른 것이 맞지 않는다
    const days = plan && planKey(plan) === seen ? applyKit(plan, swaps).days : [];
    if (days.length) savePlanEdit(uid, (q) => applyKit(q, swaps).plan);
    patch(n.id, { state: 'done', was: p.equip ?? null, put: equip, ...(days.length ? { days } : {}) });
    return days.length;
  } finally { busy.delete(n.id); }
}
/** 되돌리기. 기구와 같이 바꾼 루틴도 돌아온다. 그 뒤 손으로 고쳐서 그대로 둔 날들의 이름을 돌려준다 */
export async function undoProfileNote(id: string): Promise<string[]> {
  const n = noteNow(id);
  const uid = me();
  const p = useAppStore.getState().profile;
  if (!uid || !p || !n || n.state !== 'done' || busy.has(id) || (n.kind !== 'avoid' && n.kind !== 'kit')) return [];
  busy.add(id);
  try {
    let kept: string[] = [];
    if (n.kind === 'avoid') { if (!(await putProfile({ ...p, allergy: n.was ?? '' }))) return []; } else {
      // 그 뒤에 기구를 직접 고쳤으면 기구는 그대로 둔다
      const equip = n.was ?? [...kitOf({ env: n.env })].filter((k) => k in KIT_LABEL && k !== 'rack');
      if ((!n.put || sameKit({ env: n.env, equip: n.put as Kit[] }, p)) && !(await putProfile({ ...p, equip }))) return [];
      const plan = useAppStore.getState().plan;
      if (plan && n.days?.length) { kept = undoKit(plan, n.days).kept; savePlanEdit(uid, (q) => undoKit(q, n.days!).plan); }
    }
    patch(id, n.kind === 'avoid' ? { state: 'shut', was: undefined } : { state: 'shut', was: undefined, put: undefined, days: undefined });
    return kept;
  } finally { busy.delete(id); }
}
/** 말풍선 아래에 되돌리기를 남길까 — 루틴까지 바꾼 것이고, 그 날들이 아직 그대로일 때 */
export function canUndoKit(n: KitNote): boolean {
  const { plan, session } = useAppStore.getState();
  return n.state === 'done' && !!n.days?.length && !!plan && !session && !undoKit(plan, n.days).kept.length;
}

/** 창과 말풍선 아래 줄이 같이 쓰는 이름 */
export const kitNames = (ks: readonly Kit[]): string => ks.map((k) => (k === 'sm' ? t('스미스머신') : t(KIT_LABEL[k]))).join(', ');
