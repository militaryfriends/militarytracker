/**
 * 월 결산 한 장(12/29 대표 승인) : 다음 결제 사흘 전부터 오늘 탭에 한 줄. 순수 함수.
 * 한 달 동안 한 것만 말한다. 거의 안 쓴 달에는 뜨지 않고, 안 썼다는 말도 하지 않는다(대표가 그 안내를 뺐다).
 */
import type { BodyProject, Checkin, Subscription, UserStats, WeightRecord, WorkoutLog } from '../types';
import { isYearlyProduct } from '../config/entitlements';
import { projectNow } from '../components/body/progress';
import type { Part } from '../data/exercises';
import { didIn, logsIn, usedWell } from './didWell';
import { setsByPart } from './stats';
import { isStoreSub } from './subscription';

const DAY = 86_400_000;
export const MONTH_CARD_DAYS = 3;

export interface MonthCard {
  /** 적어 둘 이름표 = 다음 결제일(ISO) */
  tag: string;
  from: number; payAt: number;
  workouts: number; records: number;
  /** 가장 많이 한 부위 · 한 달 동안 목표 몸에 가까워진 %p. 말할 것이 없으면 null · 0 */
  part: Part | null; gain: number;
}
export interface MonthIn {
  now: number; uid: string; sub: Subscription; keep: number;
  logs: readonly WorkoutLog[]; pr?: UserStats['pr'];
  project: BodyProject | null; checkins: readonly Checkin[]; weights: readonly WeightRecord[];
  /** 이미 본 결산 */
  seen?: string;
}
/** 결제일 한 달 전. 31일에서 짧은 달로 가면 그 달의 마지막 날 */
export function monthBefore(ms: number): number {
  const d = new Date(ms);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

export function monthCard(o: MonthIn): MonthCard | null {
  const { now, uid, sub } = o;
  const payAt = Date.parse(sub.expiresAt ?? '');
  if (!isStoreSub(sub) || sub.status !== 'active' || isYearlyProduct(sub.productId) || !(payAt > now && payAt - now <= MONTH_CARD_DAYS * DAY)) return null;
  if (o.seen && Math.abs(Date.parse(o.seen) - payAt) < DAY) return null;
  const from = monthBefore(payAt);
  const did = didIn(o.logs, { uid, from, to: now, keep: o.keep, pr: o.pr });
  if (!did || !usedWell(did.workouts, (payAt - from) / DAY)) return null;
  const sets = Object.entries(setsByPart(logsIn(o.logs, { uid, from, to: now }))) as [Part, number][];
  const top = sets.filter(([p, n]) => p !== 'full' && n > 0).sort((a, b) => b[1] - a[1])[0];
  return { tag: sub.expiresAt!, from, payAt, ...did, part: top?.[0] ?? null, gain: gained(o, from) };
}

/** 그날까지의 기록만으로 다시 센 %와 지금 %의 차이. 한 달 안에 시작했으면 시작 0%부터 */
function gained(o: MonthIn, from: number): number {
  const p = o.project;
  if (!p || p.userId !== o.uid || p.status !== 'active') return 0;
  const at = (x: { createdAt?: string; date?: string }) => Date.parse(x.createdAt ?? `${x.date}T23:59:59`);
  const was = Date.parse(p.startedAt) >= from ? 0
    : projectNow(p, o.checkins.filter((c) => at(c) < from), o.weights.filter((w) => at(w) < from), from).pct;
  return Math.max(0, projectNow(p, o.checkins, o.weights, o.now).pct - was);
}
