/**
 * 코치에게 말한 대로 루틴에 반영(2027-01-03 대표: "운동 탭 · 루틴 탭 · 식단 탭 ← AI 코치 →").
 *
 * 서버 답의 edit 칸(functions/src/coach/prompt.ts EDIT)을 이 회원의 루틴과 맞춰 보고, 바뀌는 것을 한 줄씩 보여 줄 모양으로 만든다.
 *  · change 지금 루틴에서 몇 가지: 세트 · 무게 · 횟수 정하기, 넣기, 빼기, 바꾸기
 *  · new    회원이 말한 운동으로 통째로. until 이 있으면 그날까지만이고, 전에 하던 루틴을 그대로 간직해 둔다(PlanDay.back)
 *  · build  일주일 일수만 받고 앱의 루틴 짜기(utils/planner)로 만든다
 * AI 가 적은 이름 · 날 · 숫자는 믿지 않는다: 종목 사전과 지금 루틴에서 찾은 것만 쓰고, 못 찾은 줄은 버리고 무엇을 못 찾았는지 남긴다.
 * 누르기 전에는 아무것도 바뀌지 않는다. 순수 함수 — 저장은 services/coachEditNow.ts, 화면은 components/CoachEdit.tsx.
 */
import { ALL_EX, exById, PART_LABEL, type Exercise } from '../data/exercises';
import { CARDIO_ROUTINES, cardioById } from '../data/cardio';
import type { Plan, PlanBack, PlanDay } from '../types';
import { cleanAim } from './aim';
import { exByName, exFind } from './exSearch';
import { OWN_REASON, partsIn } from './ownRoutine';
import { addExercise, removeExercise } from './planAddons';
import { setDayAim, swapInDay } from './planEdit';
import { clampSets, daySets, prescription, type Lv } from './prescription';

export interface EditRow { day: string | null; op: 'set' | 'add' | 'drop' | 'swap'; ex: string; to: string | null; sets: number | null; kg: number | null; reps: number | null }
export interface CoachEdit { kind: 'change' | 'new' | 'build'; until: string | null; days: number | null; rows: EditRow[] }

const OPS = ['set', 'add', 'drop', 'swap'] as const;
const str = (x: unknown): string | null => { const s = typeof x === 'string' ? x.trim().slice(0, 40) : ''; return s || null; };
const num = (x: unknown, lo: number, hi: number): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
/** 서버에서 온 것 · 저장된 대화에서 읽은 것 — 모양이 다르면 null */
export function editOf(raw: unknown): CoachEdit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind === 'new' || r.kind === 'build' ? r.kind : 'change';
  const rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, 50).flatMap((v: unknown): EditRow[] => {
    const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const op = OPS.find((o) => o === x.op), ex = str(x.ex);
    return op && ex ? [{ day: str(x.day), op, ex, to: str(x.to), sets: num(x.sets, 1, 10), kg: num(x.kg, 0.5, 999), reps: num(x.reps, 1, 999) }] : [];
  });
  if (kind !== 'build' && !rows.length) return null;
  const until = typeof r.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.until) ? r.until : null;
  return { kind, until: kind === 'new' ? until : null, days: num(r.days, 1, 7), rows };
}

// ─── 이름 찾기 ────────────────────────────────────────────────────────────

const same = (x: string) => x;
const flat = (x: string) => x.replace(/\([^)]*\)/g, '').replace(/\s+/g, '').toLowerCase();
/** 말한 이름에 든 도구 — 사전에 똑같은 이름이 없을 때 그 도구로 하는 것만 고른다('수건 랫풀다운' 에 기구가 있어야 하는 랫풀다운을 넣지 않는다) */
const GEAR: [RegExp, (e: Exercise) => boolean][] = [
  [/수건|맨몸|의자|식탁|문틀/, (e) => e.eq.includes('bw')], [/밴드|튜빙/, (e) => e.eq.includes('band')], [/덤벨|아령/, (e) => e.eq.includes('db')], [/바벨/, (e) => e.eq.includes('bb')],
];
export interface Found { id: string; /** 똑같은 이름이 없어 비슷한 것으로 골랐다 */ near: boolean }
/** 종목 이름 → 사전의 종목. have = 지금 루틴에 있는 종목(먼저 본다) */
export function findEx(name: string, have: readonly string[] = [], show: (x: string) => string = same): Found | null {
  const q = flat(name);
  if (!q) return null;
  // 가슴 · 삼두 두 가지인 딥스처럼 괄호만 다른 것은 루틴에 있는 쪽
  const mine = have.find((id) => { const e = exById(id); return !!e && (flat(e.n) === q || flat(show(e.n)) === q); });
  if (mine) return { id: mine, near: false };
  const exact = exByName(name, same) ?? exByName(name, show) ?? ALL_EX.find((e) => flat(e.n) === q)?.id;
  if (exact && exById(exact)) return { id: exact, near: false };
  const hits = exFind(name, ALL_EX, same);
  if (hits.length) return { id: hits[0].id, near: flat(hits[0].n) !== q };
  // 하나도 없으면 낱말로 — 도구가 적혀 있으면 그 도구로 하는 것만
  const ok = GEAR.filter(([re]) => re.test(name)).map(([, f]) => f);
  const pool = ALL_EX.filter((e) => e.part !== 'warm' && ok.every((f) => f(e)));
  const words = name.split(/\s+/).map(flat).filter((w) => w.length >= 2);
  const rate = (e: Exercise) => words.reduce((a, w) => a + (flat(e.n).includes(w) ? w.length : 0), 0);
  const best = [...pool].sort((a, b) => rate(b) - rate(a))[0];
  return best && rate(best) > 0 ? { id: best.id, near: true } : null;
}
/** 유산소 이름 → 유산소 루틴. 분이 안 적혀 있으면 첫 번째 */
export function findCardioRun(name: string): string | null {
  const q = flat(name);
  return q.length < 2 ? null : (CARDIO_ROUTINES.find((c) => flat(c.name) === q) ?? CARDIO_ROUTINES.find((c) => flat(c.name).startsWith(q) || q.startsWith(flat(c.name))))?.id ?? null;
}

// ─── 바뀌는 것 ────────────────────────────────────────────────────────────

export interface EditLine {
  key: string;
  day: string;
  op: 'set' | 'add' | 'drop' | 'swap' | 'day';
  /** 종목(바꾸기면 새 종목) · 유산소면 cardio id */
  id: string;
  from?: string;
  /** 세트 수가 어떻게 바뀌나 */
  sets?: [number | null, number];
  kg?: number;
  reps?: number;
  /** 말한 이름과 다르게 찾은 것 — 회원이 말한 이름 */
  said?: string;
}
export interface EditDraft {
  kind: CoachEdit['kind'];
  plan: Plan;
  lines: EditLine[];
  /** 사전에서 못 찾은 이름 */
  missing: string[];
  until: string | null;
  /** 이미 그렇게 되어 있다 */
  same: boolean;
}
export interface EditCtx {
  plan: Plan | null;
  level: Lv;
  /** 오늘(YYYY-MM-DD) — 정해 둔 무게의 날짜 · 지난 기한을 거르는 데 */
  today: string;
  /** 새로 들어온 종목의 세트 수를 이 회원에게 맞춘다(services/volumeNow.filledPlan) */
  fill: (p: Plan) => Plan;
  /** 일주일 n일 루틴을 짜고 세트를 맞춘다 */
  build: (days: number | null) => Plan | null;
  /** 답을 읽는 언어의 종목 이름 */
  show?: (x: string) => string;
}

const setsOf = (p: Plan, i: number, id: string, lv: Lv): number | null => { const e = exById(id), d = p.days[i]; return e && d?.ids.includes(id) ? prescription(e, lv, daySets(d)).sets : null; };
const putSets = (p: Plan, i: number, id: string, n: number): Plan => ({
  ...p, days: p.days.map((d, k) => (k === i && d.ids.includes(id) && d.sets?.[id] !== clampSets(n) ? { ...d, sets: { ...d.sets, [id]: clampSets(n) } } : d)),
});

/** 통째로 바꾼 루틴에 전에 하던 것을 붙여 둔다 — 첫 날에(utils/planner.normalizePlan 이 지킨다). 임시 루틴 위의 임시 루틴이면 맨 처음 것을 남긴다 */
export function withBack(next: Plan, old: Plan | null, until: string | null): Plan {
  if (!old?.days.length || !next.days.length) return next;
  const first = old.days[0].back;
  const { back: _b, ...d0 } = old.days[0];
  const keep: PlanBack = first && first.until ? { ...first, until } : { until, routineId: old.routineId ?? null, planSrc: old.planSrc, planReason: old.planReason, days: [d0, ...old.days.slice(1)] };
  return { ...next, days: next.days.map((d, i) => (i ? d : { ...d, back: keep })) };
}
/** 간직해 둔 루틴. 없으면 null */
export function backPlan(p: Plan | null | undefined): Plan | null {
  const b = p?.days[0]?.back;
  return b?.days.length ? { routineId: b.routineId ?? null, planSrc: b.planSrc, planReason: b.planReason, days: b.days } : null;
}

/** 이 칸대로 바꾼 루틴과 바뀌는 줄. 할 수 있는 것이 하나도 없으면 lines 가 비고 missing 에 못 찾은 이름이 있다 */
export function draftEdit(e0: CoachEdit, c: EditCtx): EditDraft | null {
  const old = c.plan;
  const show = c.show ?? same;
  let e = e0;
  // 지금 있는 날에만 넣는 '새 루틴' 은 사실 더하기다 — 그대로 두면 한 종목짜리 루틴으로 갈아 끼운다(1/3 실제 AI 점검)
  if (e.kind === 'new' && old && e.rows.every((r) => old.days.some((d) => d.name === r.day)) && new Set(e.rows.map((r) => r.day)).size < old.days.length) e = { ...e, kind: 'change', until: null };
  if (e.kind === 'build') {
    const made = c.build(e.days);
    if (!made?.days.length) return null;
    return { kind: 'build', plan: withBack(made, old, null), lines: made.days.map((d, i) => ({ key: `d${i}`, day: d.name, op: 'day', id: d.id })), missing: [], until: null, same: false };
  }
  const missing: string[] = [];
  const lines: EditLine[] = [];
  if (e.kind === 'new') {
    const names = [...new Set(e.rows.map((r) => r.day ?? ''))].slice(0, 7);
    const days = names.map((nm, i): PlanDay => {
      const d: PlanDay = { id: `coach${i + 1}`, name: nm || '내 루틴', focus: '', ids: [] };
      for (const r of e.rows.filter((x) => (x.day ?? '') === nm)) {
        const run = findCardioRun(r.ex);
        if (run) { d.cardio = [...(d.cardio ?? []), run].slice(0, 3); continue; }
        const f = findEx(r.ex, d.ids, show);
        if (!f) { missing.push(r.ex); continue; }
        if (d.ids.includes(f.id)) continue;
        d.ids.push(f.id);
        if (r.sets) d.sets = { ...d.sets, [f.id]: clampSets(r.sets) };
        const aim = cleanAim({ w: r.kg, r: r.reps });
        if (aim) d.aim = { ...d.aim, [f.id]: { ...aim, at: c.today } };
        lines.push({ key: `${i}:${f.id}`, day: d.name, op: 'add', id: f.id, sets: [null, prescription(exById(f.id)!, c.level, d.sets).sets], ...(aim?.w ? { kg: aim.w } : {}), ...(aim?.r ? { reps: aim.r } : {}), ...(f.near ? { said: r.ex } : {}) });
      }
      return { ...d, focus: partsIn(d.ids).slice(0, 3).map((x) => show(PART_LABEL[x])).join(' · ').slice(0, 40) };
    }).filter((d) => d.ids.length);
    if (!days.length) return { kind: 'new', plan: old ?? { routineId: null, days: [], planSrc: 'LOCAL', planReason: OWN_REASON }, lines: [], missing, until: null, same: false };
    const until = e.until && e.until >= c.today ? e.until : null;
    return { kind: 'new', plan: withBack({ routineId: null, days, planSrc: 'LOCAL', planReason: OWN_REASON }, old, until), lines, missing, until, same: false };
  }
  if (!old) return null;
  let p = old;
  const all = [...new Set(old.days.flatMap((d) => d.ids))];
  const clean = (x: string) => x.replace(/\s+/g, '').toLowerCase();
  const dayAt = (nm: string | null): number => (nm ? old.days.findIndex((d) => clean(d.name) === clean(nm) || clean(show(d.name)) === clean(nm)) : -1);
  for (const r of e.rows) {
    const run = r.op === 'add' ? findCardioRun(r.ex) : null;
    const at = dayAt(r.day);
    if (run) {
      if (at < 0 || p.days[at].cardio?.includes(run)) continue;
      p = { ...p, days: p.days.map((d, i) => (i === at ? { ...d, cardio: [...(d.cardio ?? []), run].slice(0, 3) } : d)) };
      lines.push({ key: `${at}:${run}`, day: old.days[at].name, op: 'add', id: run });
      continue;
    }
    const f = findEx(r.ex, all, show);
    if (!f) { missing.push(r.ex); continue; }
    if (r.op === 'add') {
      if (at < 0 || p.days[at].ids.includes(f.id)) continue;
      const q = addExercise(p, at, f.id);
      if (q === p) continue;
      p = r.sets ? putSets(q, at, f.id, r.sets) : q;
      if (r.kg || r.reps) p = setDayAim(p, at, f.id, { w: r.kg ?? undefined, r: r.reps ?? undefined }, c.today);
      lines.push({ key: `${at}:${f.id}`, day: old.days[at].name, op: 'add', id: f.id, sets: [null, 0], ...(r.kg ? { kg: r.kg } : {}), ...(r.reps ? { reps: r.reps } : {}), ...(f.near ? { said: r.ex } : {}) });
      continue;
    }
    // 그 종목이 실제로 있는 날 — 적힌 날에 없으면(모델이 날을 잘못 적었으면) 있는 날 모두
    const on = at >= 0 && p.days[at].ids.includes(f.id) ? [at] : p.days.flatMap((d, i) => (d.ids.includes(f.id) ? [i] : []));
    if (!on.length) { missing.push(r.ex); continue; }
    for (const i of on) {
      const was = setsOf(p, i, f.id, c.level);
      if (r.op === 'drop') {
        const q = removeExercise(p, i, p.days[i].ids.indexOf(f.id));
        if (q !== p) { p = q; lines.push({ key: `${i}:${f.id}`, day: old.days[i].name, op: 'drop', id: f.id }); }
      } else if (r.op === 'swap') {
        const to = r.to ? findEx(r.to, [], show) : null;
        if (!to) { if (r.to && !missing.includes(r.to)) missing.push(r.to); continue; }
        const q = swapInDay(p, i, f.id, to.id);
        if (q === p) continue;
        p = r.sets ? putSets(q, i, to.id, r.sets) : q;
        lines.push({ key: `${i}:${to.id}`, day: old.days[i].name, op: 'swap', id: to.id, from: f.id, sets: [was, 0], ...(to.near ? { said: r.to! } : {}) });
      } else {
        const before = p;
        if (r.sets && was !== clampSets(r.sets)) p = putSets(p, i, f.id, r.sets);
        const aim = p.days[i].aim?.[f.id];
        if ((r.kg && r.kg !== aim?.w) || (r.reps && r.reps !== aim?.r)) p = setDayAim(p, i, f.id, { w: r.kg ?? aim?.w, r: r.reps ?? aim?.r }, c.today);
        if (p !== before) lines.push({ key: `${i}:${f.id}`, day: old.days[i].name, op: 'set', id: f.id, ...(r.sets && was !== clampSets(r.sets) ? { sets: [was, clampSets(r.sets)] as [number | null, number] } : {}), ...(r.kg ? { kg: r.kg } : {}), ...(r.reps ? { reps: r.reps } : {}) });
      }
    }
  }
  p = c.fill(p);
  // 넣거나 바꾼 종목의 세트 수는 맞춘 뒤의 것으로
  const shown = lines.map((l) => {
    const i = old.days.findIndex((d) => d.name === l.day);
    return (l.op === 'add' || l.op === 'swap') && l.sets ? { ...l, sets: [l.sets[0], setsOf(p, i, l.id, c.level) ?? 3] as [number | null, number] } : l;
  });
  return { kind: 'change', plan: p, lines: shown, missing, until: null, same: !lines.length && !missing.length };
}

// ─── 되돌리기 ──────────────────────────────────────────────────────────────

/** 반영한 것 — 대화에 남긴다. change 는 바뀐 날의 앞뒤, new · build 는 새 루틴의 모양만(전에 하던 것은 PlanDay.back 에 있다) */
export interface EditDone { kind: CoachEdit['kind']; at: number; days?: { idx: number; was: PlanDay; now: string }[]; now?: string }
const sign = (d: PlanDay | undefined): string => (d ? JSON.stringify([d.name, d.ids, d.sets ?? {}, d.aim ?? {}, d.cardio ?? null]) : '');
const signAll = (p: Plan): string => p.days.map((d) => `${d.name}:${d.ids.join(',')}`).join('|');

export function doneOf(d: EditDraft, old: Plan | null, at: number): EditDone {
  if (d.kind !== 'change') return { kind: d.kind, at, now: signAll(d.plan) };
  return { kind: 'change', at, days: d.plan.days.flatMap((x, idx) => (old && sign(old.days[idx]) !== sign(x) ? [{ idx, was: old.days[idx], now: sign(x) }] : [])) };
}
/** 아직 반영한 그대로인가 — 손으로 더 고쳤으면 되돌리기를 보이지 않는다 */
export function canUndo(p: Plan | null, x: EditDone): boolean {
  if (!p) return false;
  return x.kind === 'change' ? !!x.days?.length && x.days.every((d) => sign(p.days[d.idx]) === d.now) : x.now === signAll(p) && !!backPlan(p);
}
export function undoEdit(p: Plan, x: EditDone): Plan {
  if (!canUndo(p, x)) return p;
  return x.kind === 'change' ? { ...p, days: p.days.map((d, i) => x.days!.find((y) => y.idx === i)?.was ?? d) } : backPlan(p)!;
}

/** 줄에 보일 유산소 이름 */
export const runName = (id: string): string | null => cardioById(id)?.name ?? null;
