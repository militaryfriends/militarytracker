/**
 * 한 운동에서 내 루틴을 찾는다(2027-01-02 대표 "가져온 운동으로 내 루틴 만들기도") — 다른 앱에서 옮겨 온 사람이 하던 분할을 그대로 잇게.
 * 결과는 '루틴 직접 만들기'의 쓰던 것(ownRoutine.OwnDraft)이다. 바로 바꾸지 않고 그 화면에서 보고 고친 뒤 쓴다. 순수 함수(시험 routineFrom0102.test.ts).
 *  · 이름이 되풀이되면('가슴 · 등 · 하체', 'Push · Pull · Legs') 이름으로, 아니면 종목이 겹치는 날끼리 묶는다
 *  · 세트 수도 하던 그대로(1/2)
 *  · 종목은 그 묶음의 최근 네 번 가운데 절반 넘게 한 것만. 한 번 끼워 넣은 종목은 루틴이 아니다
 */
import { CARDIO_DAY_IDX } from '../data/cardio';
import { exById } from '../data/exercises';
import type { WorkoutLog } from '../types';
import { emptyDraft, MAX_DAYS, type OwnDraft } from './ownRoutine';
import { clampSets } from './prescription';

type Log = Pick<WorkoutLog, 'date' | 'dayIdx' | 'dayName' | 'exercises'>;
interface Day { date: string; name: string; ids: string[]; /** 그날 한 세트 수 */ n: Record<string, number> }

/** 가장 최근 운동에서 이만큼 거슬러 본다 — 더 옛날 것은 지금 하는 루틴이 아니다 */
const SPAN_DAYS = 60, LAST = 24, MAX_IDS = 12;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const keyOf = (name: string) => name.normalize('NFC').toLowerCase().replace(/\d{1,4}\s*[./년월-]\s*\d{1,2}(\s*[./월일-]\s*\d{1,2})?\s*일?/g, '').replace(/[\s·・,()_/-]+/g, '');

function daysOf(logs: readonly Log[]): Day[] {
  const by = new Map<string, Day>();
  for (const l of logs) {
    if (l.dayIdx === CARDIO_DAY_IDX) continue;
    const did = l.exercises.filter((x) => x.sets > 0 && exById(x.id) && exById(x.id)!.part !== 'warm');
    const ids = did.map((x) => x.id);
    if (!ids.length) continue;
    const n: Record<string, number> = {};
    for (const x of did) n[x.id] = (n[x.id] ?? 0) + x.sets;
    const had = by.get(l.date);
    if (had) { had.ids.push(...ids.filter((id) => !had.ids.includes(id))); had.name ||= l.dayName.trim(); for (const id in n) had.n[id] = (had.n[id] ?? 0) + n[id]; } else by.set(l.date, { date: l.date, name: l.dayName.trim(), ids: [...new Set(ids)], n });
  }
  const all = [...by.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  return all.filter((d) => ms(all[0].date) - ms(d.date) <= SPAN_DAYS * 86_400_000).slice(0, LAST);
}
const alike = (a: readonly string[], b: readonly string[]): number => {
  const both = a.filter((x) => b.includes(x)).length;
  return both / (a.length + b.length - both) + (both / Math.min(a.length, b.length)) / 2;
};

function group(days: readonly Day[]): Day[][] {
  const named = days.filter((d) => keyOf(d.name)), keys = new Set(named.map((d) => keyOf(d.name)));
  // 이름이 거의 다 있고 되풀이된다. 모두 같은 이름('운동')이면 이름이 아니다
  if (named.length >= days.length * 0.7 && keys.size >= 2 && keys.size <= MAX_DAYS && named.length >= keys.size * 1.5) {
    const by = new Map<string, Day[]>();
    for (const d of named) by.set(keyOf(d.name), [...(by.get(keyOf(d.name)) ?? []), d]);
    return [...by.values()];
  }
  const out: Day[][] = [];
  for (const d of days) {
    const best = out.map((g) => ({ g, k: Math.max(...g.slice(-2).map((x) => alike(x.ids, d.ids))) })).sort((a, b) => b.k - a.k)[0];
    if (best && best.k >= 0.6) best.g.push(d); else out.push([d]);
  }
  return out;
}

/** 루틴이라 할 만한 것이 없으면 null */
export function routineFrom(logs: readonly Log[]): OwnDraft | null {
  const days = daysOf(logs);
  if (days.length < 2) return null;
  let groups = group(days);
  // 되풀이한 날이 둘 이상이면 한 번만 한 날은 뺀다
  if (groups.filter((g) => g.length > 1).length >= 2) groups = groups.filter((g) => g.length > 1);
  const made = groups.flatMap((g) => {
    const last = g.slice(0, 4);
    const at = new Map<string, number[]>();
    for (const d of last) d.ids.forEach((id, i) => at.set(id, [...(at.get(id) ?? []), i / d.ids.length]));
    const ids = [...at.entries()].filter(([, l]) => l.length * 2 >= last.length).sort((a, b) => a[1].reduce((x, y) => x + y, 0) / a[1].length - b[1].reduce((x, y) => x + y, 0) / b[1].length).map(([id]) => id).slice(0, MAX_IDS);
    // 세트 수는 그 날들의 가운데 값(짝수면 큰 쪽) — 하루 덜 한 날에 끌려가지 않게
    const mid = (id: string) => { const l = last.flatMap((d) => d.n[id] ?? []).sort((a, b) => a - b); return clampSets(l[Math.floor(l.length / 2)]); };
    return ids.length ? [{ name: g[0].name, ids, sets: Object.fromEntries(ids.map((id) => [id, mid(id)])), date: g[0].date }] : [];
  });
  if (!made.length) return null;
  // 가장 오래전에 한 날이 다음 차례다
  const rows = made.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, MAX_DAYS).reverse();
  const draft = emptyDraft(rows.length);
  rows.forEach((r, i) => { draft.days[i] = { name: keyOf(r.name) ? r.name.slice(0, 24) : '', ids: r.ids, sets: r.sets }; });
  return draft;
}
