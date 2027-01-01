/**
 * 회원이 정말 한 것을 세는 곳(12/29) : 무료가 끝나기 전 안내 · 해지 앞 한 장 · 월 결산이 같은 숫자를 쓴다. 순수 함수.
 *  · 기록에 있는 것만 센다. 기기에는 최근 기록만 있어서, 그 기간을 다 들고 있지 않으면 숫자를 말하지 않는다(null).
 *  · '새 기록'은 전에도 하던 종목에서 자기 최고를 넘긴 종목의 수다. 처음 해 본 종목은 세지 않는다.
 *  · 적게 한 사람에게 적은 숫자를 들이밀지 않는다(usedWell).
 */
import { TRIAL_DAYS } from '../config/entitlements';
import type { Subscription, UserStats, WorkoutLog } from '../types';
import { isSplitPart } from './logSplit';
import { isTimed, setScore } from './stats';
import { offerOf, WAITLIST_IOS } from './waitlistOffer';

const DAY = 86_400_000;

export interface Did { workouts: number; records: number }
export interface DidIn {
  uid: string;
  /** 이때부터 이때 전까지(ms) */
  from: number; to: number;
  /** 기기가 들고 있는 기록의 상한(session.ts LOGS_KEEP) */
  keep: number;
  pr?: UserStats['pr'];
}

const atOf = (l: Pick<WorkoutLog, 'createdAt'>): number => Date.parse(l.createdAt);
/** 이 기간의 기록을 다 들고 있나 */
export const holdsAll = (logs: readonly WorkoutLog[], from: number, keep: number): boolean => logs.length < keep || logs.some((l) => atOf(l) <= from);

/** 그 기간에 한 운동들. 길어서 나눠 담은 기록은 한 번으로 센다 */
export const logsIn = (logs: readonly WorkoutLog[], o: Pick<DidIn, 'uid' | 'from' | 'to'>): WorkoutLog[] => {
  const mine = logs.filter((l) => l.userId === o.uid && atOf(l) >= o.from && atOf(l) < o.to);
  return mine.filter((l) => !isSplitPart(l, mine));
};

export function didIn(logs: readonly WorkoutLog[], o: DidIn): Did | null {
  if (!holdsAll(logs, o.from, o.keep)) return null;
  const best: Record<string, number> = {};
  const up = new Set<string>();
  for (const l of logs.filter((x) => x.userId === o.uid && atOf(x) < o.to).sort((a, b) => atOf(a) - atOf(b))) {
    for (const x of l.exercises) {
      const got = x.best ? setScore(x.best, isTimed(x.id)) : 0;
      if (!(got > 0)) continue;
      const was = best[x.id];
      if (was !== undefined && got > was && atOf(l) >= o.from) up.add(x.id);
      best[x.id] = Math.max(was ?? 0, got);
    }
  }
  // 계정에 적힌 최고가 이 기간보다 앞선 날의 것이면, 기기에 없는 옛 기록이 더 높다
  const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const start = day(o.from);
  return { workouts: logsIn(logs, o).length, records: [...up].filter((id) => !o.pr?.[id] || o.pr[id].date >= start).length };
}

/** 이만큼은 했을 때만 숫자를 말한다 : 일주일에 한 번꼴, 적어도 세 번 */
export const usedWell = (workouts: number, days: number): boolean => workouts >= Math.max(3, Math.round(days / 7));

/** 무료 기간이 시작된 때. 구독 정보에는 끝나는 날만 있어 받은 길이만큼 거슬러 간다(대기자 3개월 · 1개월, 그 밖은 14일) */
export function trialStart(sub: Pick<Subscription, 'productId' | 'expiresAt' | 'waitlist' | 'waitlistDays' | 'bonusFrom'>): number | null {
  // 이벤트로 1개월을 더한 사람은 더하기 전의 날에서 거슬러 간다
  const end = Date.parse(sub.bonusFrom ?? sub.expiresAt ?? '');
  if (!Number.isFinite(end)) return null;
  const base = (sub.productId ?? '').split(':')[0];
  const wait = base === WAITLIST_IOS.m3 ? 'm3' : base === WAITLIST_IOS.m1 ? 'm1' : sub.waitlist === 'claimed' ? offerOf(sub.waitlistDays) : null;
  if (!wait) return end - TRIAL_DAYS * DAY;
  // 31일에 끝나면 '없는 날'이 다음 달로 넘어간다(3월 31일의 한 달 전이 3월 3일이 됐다, 12/31). 그 달의 마지막 날로 자른다
  const d = new Date(end), day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - (wait === 'm3' ? 3 : 1));
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}
