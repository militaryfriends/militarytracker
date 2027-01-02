/**
 * 루틴 직접 만들기(2027-01-01) : 날 수와 날마다 할 종목을 회원이 고른다. 화면은 app/routine/new.tsx.
 * 저장은 다른 플랜과 같은 모양이다. planSrc 는 규칙(firestore.rules)이 AI · LOCAL · PRESET 만 받아 LOCAL 로 두고,
 * 직접 만든 것이라는 표시는 planReason 에 남긴다(운동 탭에서 편집해도 그대로 남는다).
 * 쓰던 것은 기기에 남아 나갔다 와도 이어서 한다. 순수 함수만. 저장은 services/ownDraft.ts
 */
import { exById, PART_LABEL, PART_ORDER, type Part } from '../data/exercises';
import { t } from '../i18n';
import type { Plan } from '../types';
import { MAX_DAY_EX } from './planAddons';
import { clampSets } from './prescription';

export const MAX_DAYS = 7;
/** planReason 에 적는 표시. 바꾸면 전에 만든 루틴이 '자동 구성'으로 보인다 */
export const OWN_REASON = '직접 만든 루틴';
export const isOwn = (p: Pick<Plan, 'planReason' | 'routineId'> | null | undefined): boolean => !!p && !p.routineId && p.planReason === OWN_REASON;

/** sets: 회원이 정한 세트 수(없는 종목은 앱이 정한 수) */
export interface OwnDay { name: string; ids: string[]; sets?: Record<string, number> }
/** days 는 늘 일곱 칸. 날 수를 줄였다 늘려도 넣어 둔 종목이 그대로 있다 */
export interface OwnDraft { n: number; days: OwnDay[] }

const NAME_MAX = 24;
export const emptyDraft = (n = 3): OwnDraft => ({ n: clampDays(n), days: Array.from({ length: MAX_DAYS }, () => ({ name: '', ids: [] })) });
const clampDays = (n: unknown): number => { const v = Math.round(Number(n)); return Number.isFinite(v) ? Math.min(MAX_DAYS, Math.max(1, v)) : 3; };

/** 그날에 있는 종목의 쓸 수 있는 세트 수만 붙인다. 하나도 없으면 붙이지 않는다 */
function withSets(d: OwnDay, raw: unknown): OwnDay {
  const { sets: _old, ...day } = d;
  const ok = Object.entries(raw && typeof raw === 'object' ? raw : {}).filter((x): x is [string, number] => d.ids.includes(x[0]) && typeof x[1] === 'number' && Number.isFinite(x[1]) && x[1] >= 1);
  return ok.length ? { ...day, sets: Object.fromEntries(ok.map(([id, n]) => [id, clampSets(n)])) } : day;
}

/** 기기에 남은 글 → 쓰던 것. 없어진 종목은 빼고, 모양이 다르면 null */
export function readDraft(raw: string | null): OwnDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { n?: unknown; days?: unknown };
    if (!Array.isArray(d.days)) return null;
    const base = emptyDraft(Number(d.n));
    d.days.slice(0, MAX_DAYS).forEach((x: { name?: unknown; ids?: unknown; sets?: unknown }, i: number) => {
      const ids = Array.isArray(x?.ids) ? x.ids.filter((id): id is string => typeof id === 'string' && !!exById(id)) : [];
      base.days[i] = withSets({ name: typeof x?.name === 'string' ? x.name.slice(0, NAME_MAX) : '', ids: [...new Set(ids)].slice(0, MAX_DAY_EX) }, x?.sets);
    });
    return base;
  } catch {
    return null;
  }
}
export const hasAny = (d: OwnDraft): boolean => d.days.some((x) => x.ids.length > 0 || !!x.name.trim());

const put = (d: OwnDraft, i: number, fn: (x: OwnDay) => OwnDay): OwnDraft => ({ ...d, days: d.days.map((x, k) => (k === i ? fn(x) : x)) });
export const setCount = (d: OwnDraft, n: number): OwnDraft => ({ ...d, n: clampDays(n) });
export const setName = (d: OwnDraft, i: number, name: string): OwnDraft => put(d, i, (x) => ({ ...x, name: name.slice(0, NAME_MAX) }));
export const addEx = (d: OwnDraft, i: number, id: string): OwnDraft =>
  put(d, i, (x) => (x.ids.includes(id) || x.ids.length >= MAX_DAY_EX ? x : { ...x, ids: [...x.ids, id] }));
export const dropEx = (d: OwnDraft, i: number, id: string): OwnDraft => put(d, i, (x) => withSets({ ...x, ids: x.ids.filter((y) => y !== id) }, x.sets));
/** 세트 수를 정한다. 앱이 정한 수(base)로 돌아가면 적어 둔 것을 지운다 */
export const setSets = (d: OwnDraft, i: number, id: string, n: number, base: number): OwnDraft =>
  put(d, i, (x) => { const { [id]: _old, ...rest } = x.sets ?? {}; return withSets(x, clampSets(n) === base ? rest : { ...rest, [id]: n }); });

/** 그날 종목이 많은 부위부터 */
export function partsIn(ids: readonly string[]): Part[] {
  const n = new Map<Part, number>();
  for (const id of ids) { const p = exById(id)?.part; if (p) n.set(p, (n.get(p) ?? 0) + 1); }
  const at = (p: Part) => { const i = PART_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  return [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)! || at(a) - at(b));
}

/** 이름을 안 적은 날의 이름 : 가장 많이 하는 부위 두 개. 비어 있으면 'N일차' */
export function autoName(day: OwnDay, i: number): string {
  const p = partsIn(day.ids).slice(0, 2);
  return p.length ? p.map((x) => t(PART_LABEL[x])).join(' · ').slice(0, NAME_MAX) : t('{n}일차', { n: i + 1 });
}

/** 같은 이름이 두 번 나오면 뒤에 B · C 를 붙인다(운동 탭 날 칸과 기록에서 가려 보이게) */
export function dayNames(d: OwnDraft): string[] {
  const seen = new Map<string, number>();
  return d.days.slice(0, d.n).map((x, i) => {
    const base = x.name.trim() || autoName(x, i);
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    return k === 1 ? base : `${base.slice(0, NAME_MAX - 2)} ${String.fromCharCode(64 + k)}`;
  });
}

/** 아직 종목이 없는 날(0부터). 다 찼으면 빈 배열 */
export const emptyDays = (d: OwnDraft): number[] => d.days.slice(0, d.n).flatMap((x, i) => (x.ids.length ? [] : [i]));

/** 플랜으로. 빈 날이 하나라도 있으면 null(빈 날은 운동 탭에서 사라져 날 수가 달라진다) */
export function ownPlan(d: OwnDraft): Plan | null {
  if (emptyDays(d).length) return null;
  const names = dayNames(d);
  return {
    routineId: null,
    planSrc: 'LOCAL',
    planReason: OWN_REASON,
    days: d.days.slice(0, d.n).map((x, i) => ({
      id: `own${i + 1}`, name: names[i], focus: partsIn(x.ids).slice(0, 3).map((p) => t(PART_LABEL[p])).join(' · ').slice(0, 40), ids: [...x.ids],
      ...(x.sets ? { sets: { ...x.sets } } : {}),
    })),
  };
}
