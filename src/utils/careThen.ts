/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 그때와 지금(12/30 케어 ⑥) — 종목을 끝낸 순간, 처음 했을 때와 오늘의 숫자를 나란히 말한다. 순수 함수.
 *  · 4주 넘게 지났고 눈에 띄게 나아졌을 때만. 숫자는 회원이 적은 기록 그대로, 까닭은 말하지 않는다
 *  · 한 달에 두 번까지, 하루 하나, 같은 종목은 석 달에 한 번
 */
import type { SetDetail, WorkoutLog } from '../types';
import { bestSet, e1rm } from './stats';

export interface ThenSaid { ex: string; on: string }
export interface Then { weeks: number; /** 기기에 있는 것이 정말 첫 기록인가 */ first: boolean; kind: 'kg' | 'reps' | 'sec'; was: number; now: number }

export const THEN_WEEKS = 4;
const apart = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** sets = 오늘 끝낸 세트. full = 기기가 기록을 다 들고 있나. timed = 버티는 종목 */
export function thenOf(logs: readonly WorkoutLog[], ex: string, sets: readonly SetDetail[], o: { today: string; full: boolean; timed: boolean }): Then | null {
  // 도와주는 무게를 적는 종목은 무게가 줄어야 나아진 것이라 견주지 않는다
  if (/^assisted/.test(ex)) return null;
  const old = logs.filter((l) => l.date < o.today && l.exercises.some((x) => x.id === ex)).reduce<WorkoutLog | null>((a, l) => (!a || l.date < a.date ? l : a), null);
  if (!old) return null;
  const weeks = Math.floor(apart(old.date, o.today) / 7);
  if (weeks < THEN_WEEKS) return null;
  const rows = old.exercises.filter((x) => x.id === ex);
  const was = bestSet(rows.flatMap((x) => (x.detail?.length ? x.detail : x.best ? [x.best] : [])), o.timed);
  const now = bestSet([...sets], o.timed);
  if (!was || !now) return null;
  const base = { weeks, first: o.full };
  if (was.w > 0 && now.w > 0) {
    // 무게가 10% 넘게 올랐고, 횟수까지 쳐도 나아졌을 때. 버티는 종목은 시간이 줄지 않았을 때
    if (now.w - was.w < 2.5 || now.w < was.w * 1.1) return null;
    return (o.timed ? now.r >= was.r : e1rm(now.w, now.r) >= e1rm(was.w, was.r) * 1.1) ? { ...base, kind: 'kg', was: was.w, now: now.w } : null;
  }
  if (was.w > 0 || now.w > 0) return null;
  if (now.r < was.r * 1.2 || now.r - was.r < (o.timed ? 10 : 3)) return null;
  return { ...base, kind: o.timed ? 'sec' : 'reps', was: was.r, now: now.r };
}

/** 지금 말해도 되나 */
export function thenOk(said: readonly ThenSaid[], ex: string, today: string): boolean {
  const ago = said.map((x) => ({ ex: x.ex, d: apart(x.on, today) }));
  return !ago.some((x) => x.d <= 0) && ago.filter((x) => x.d < 30).length < 2 && !ago.some((x) => x.ex === ex && x.d < 90);
}
