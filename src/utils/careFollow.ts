/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 끝까지 챙기기(12/30 케어 ②) — 회원이 한 말을 일이 끝날 때까지 이어받는 규칙. 순수 함수, AI 를 부르지 않는다.
 *  · 아프다고 한 곳: 그곳을 크게 쓰는 날 시작 전에 묻고, 괜찮다고 하면 닫는다
 *  · 바꿔 준 종목: 두 번 해 본 날 할 만한지 묻는다
 *  · 버겁다고 한 무게: 다음 번 그 종목을 하는 날 시작 전에 가볍게 할지 묻는다
 */
import { hurtsWhere, JOINTS, type Joint } from '../data/joints';
import type { SetDetail } from '../types';
import type { CareLog, Heavy, HurtSaid, Tried } from './careLog';

/** 이만큼 지나면 묻지 않는다 — 회원도 잊었다 */
export const FOLLOW_DAYS = 45;
const apart = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const live = (on: string, today: string): boolean => { const d = apart(on, today); return d >= 1 && d <= FOLLOW_DAYS; };

/** 아픈 곳을 고르거나 풀었다 — 새로 말한 곳은 더하고, 나았다고 푼 곳은 닫는다 */
export function hurtAfter(old: HurtSaid | null, was: readonly Joint[], next: readonly Joint[], day: string): HurtSaid | null {
  const add = next.filter((j) => !was.includes(j));
  const off = was.filter((j) => !next.includes(j));
  const j = JOINTS.filter((x) => (old?.j.includes(x) && !off.includes(x)) || add.includes(x));
  return j.length ? { on: add.length ? day : old?.on ?? day, j } : null;
}
/** 말로 한 곳을 더한다 */
export const hurtSaid = (old: HurtSaid | null, j: readonly Joint[], day: string): HurtSaid | null =>
  (j.length ? { on: day, j: JOINTS.filter((x) => old?.j.includes(x) || j.includes(x)) } : old);

/**
 * 오늘 할 날이 아프다고 한 곳을 크게 쓰나. avoid = 지금 피하기로 골라 둔 곳(그대로 두면 알아서 빠진다).
 * 오늘 처음 한 말은 오늘 묻지 않는다
 */
export function hurtToday(ids: readonly string[], avoid: readonly Joint[], said: HurtSaid | null, today: string): { j: Joint[]; off: boolean } | null {
  const uses = (list: readonly Joint[]) => list.filter((j) => ids.some((id) => hurtsWhere(id, [j]).length));
  const fresh = said?.on === today ? said.j : [];
  const off = uses(avoid.filter((j) => !fresh.includes(j)));
  if (off.length) return { j: off, off: true };
  const on = said && live(said.on, today) ? uses(said.j.filter((j) => !avoid.includes(j))) : [];
  return on.length ? { j: on, off: false } : null;
}

/** 오늘 끝낸 운동에 바꿔 준 종목이 있고 그 종목을 두 번째 했나. 그 뒤 루틴에서 되돌렸으면 묻지 않는다 */
export function triedToday(
  t: Tried | null, days: readonly { ids: readonly string[] }[], logs: readonly { date: string; exercises: readonly { id: string }[] }[], mine: readonly string[], today: string,
): Tried['list'][number] | null {
  if (!t || apart(t.on, today) < 0 || apart(t.on, today) > FOLLOW_DAYS) return null;
  return t.list.find(({ day, from, to }) => mine.includes(to) && !!days[day]?.ids.includes(to) && !days[day].ids.includes(from)
    && logs.filter((l) => l.date >= t.on && l.exercises.some((x) => x.id === to)).length >= 2) ?? null;
}

/** 얼마나 가볍게 — 지난 무게의 10% 안쪽을 기구 걸음에 맞춰. 걸음 하나가 4분의 1을 넘으면 권하지 않는다(0) */
export function easeOf(w: number, step: number): number {
  if (!(w > 0) || !(step > 0) || step > w / 4) return 0;
  return Math.max(step, Math.floor((w * 0.1) / step + 1e-6) * step);
}
/** 버겁다고 한 종목이 오늘 있나 */
export function heavyToday(h: Heavy | null, ids: readonly string[], last: readonly SetDetail[] | null | undefined, step: number, today: string): { ex: string; kg: number } | null {
  if (!h || h.go || !live(h.on, today) || !ids.includes(h.ex) || !last?.length) return null;
  const kg = easeOf(Math.max(...last.map((x) => x.w)), step);
  return kg ? { ex: h.ex, kg } : null;
}
/** 오늘 이 종목에서 뺄 무게. 가볍게 하기로 한 날이 아니면 0 */
export const lighterKg = (log: Pick<CareLog, 'heavy'>, ex: string, today: string): number =>
  (log.heavy?.ex === ex && log.heavy.go?.on === today ? log.heavy.go.kg : 0);
/** 빈 칸에 흐리게 보일 지난 기록에서 그만큼 뺀다. 무게를 안 든 세트는 그대로 */
export const lighterSets = (detail: readonly SetDetail[], kg: number): SetDetail[] =>
  detail.map((x) => (kg > 0 && x.w > kg ? { ...x, w: Math.round((x.w - kg) * 100) / 100 } : { ...x }));
