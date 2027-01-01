/**
 * 나의 2027(12/29 대표 승인) : 열두 칸에 무엇을 채우나. 순수 함수(시험: __tests__/yearMonths.test.ts).
 *  · 칸은 회원이 정한 주 며칠로 그달에 하기로 한 운동 수를 채우면 가득 찬다. 가입한 달은 가입한 날부터 센다
 *  · 기록에서 센 숫자만 쓴다. 기기에 그달 기록이 다 없으면 전에 적어 둔 수를 쓰고, 그것도 없으면 비워 둔다
 *  · 적어 둔 수는 줄이지 않는다 : 끝낸 운동은 지워지지 않으니, 더 적게 세졌으면 기록을 아직 못 읽은 것이다
 */
import type { WorkoutLog } from '../types';
import { holdsAll, logsIn } from './didWell';
import { trained } from './pt';
import { YEAR, yearLive, type MonthDone, type YearMonths } from './year2027';

export { normMonths, type MonthDone, type YearMonths } from './year2027';

const p2 = (n: number) => String(n).padStart(2, '0');
const lastDay = (month: number): number => new Date(YEAR, month, 0).getDate();
/** 2027년이면 몇 월인가, 아니면 0 */
export const monthIn = (today: string): number => (today.startsWith(`${YEAR}-`) ? Number(today.slice(5, 7)) : 0);

/** 그달에 하기로 한 운동 수. 가입한 달은 남은 날만큼, 가입 전 달은 0 */
export function monthGoal(month: number, joined: string, days: number): number {
  const last = lastDay(month);
  const key = `${YEAR}-${p2(month)}`;
  if (joined.slice(0, 7) > key) return 0;
  const from = joined.slice(0, 7) === key ? Number(joined.slice(8, 10)) : 1;
  return Math.max(1, Math.round((Math.max(1, Math.min(7, days)) * (last - from + 1)) / 7));
}

/** 그달에 끝낸 운동 수. 기기가 그달 기록을 다 들고 있지 않으면 null */
export function monthCount(logs: readonly WorkoutLog[], uid: string, month: number, keep: number): number | null {
  const from = new Date(YEAR, month - 1, 1).getTime();
  // 자정을 넘겨 끝낸 운동은 기록에 적힌 날(시작한 날)의 달로 센다. 끝난 때로 세면 요약 · 기록 화면과 다른 달이 된다(12/31)
  const key = `${YEAR}-${p2(month)}-`;
  return holdsAll(logs, from, keep) ? logsIn(logs, { uid, from, to: new Date(YEAR, month, 2).getTime() }).filter((l) => trained(l) && l.date.startsWith(key)).length : null;
}

/** 지금까지의 칸. 지나간 달의 목표는 그때 적어 둔 것을 지킨다 : 나중에 주 며칠을 바꿔도 채운 칸이 비지 않는다 */
export function yearMonths(o: { today: string; joined: string; days: number; logs: readonly WorkoutLog[]; uid: string; keep: number; saved: YearMonths; /** 서버의 기록을 이 기기가 한 번이라도 읽었나 */ known: boolean }): YearMonths {
  const out: YearMonths = {};
  // 12월은 해를 넘겨 사흘까지 닫아 준다. 그때는 열두 달이 다 지나간 달이다
  const over = o.today > `${YEAR}-12-31`;
  const now = over ? (yearLive(o.today) ? 12 : 0) : monthIn(o.today);
  for (let m = 1; m <= now; m++) {
    const was = o.saved[m];
    const goal = monthGoal(m, o.joined, o.days);
    if (!goal && !was) continue;
    const past = m < now || over;
    const got = monthCount(o.logs, o.uid, m, o.keep);
    // 아직 기록을 못 읽었으면 지나간 달을 0번이라고 하지 않는다
    if (!was && (got === null || (!o.known && past))) continue;
    out[m] = { n: Math.max(got ?? 0, was?.n ?? 0), of: was && (past || !goal) ? was.of : goal };
  }
  return out;
}

/** 칸이 찬 정도 0~1 */
export const filled = (d: MonthDone | undefined): number => (d && d.of > 0 ? Math.min(1, d.n / d.of) : 0);

export const sameMonths = (a: YearMonths, b: YearMonths): boolean => {
  for (let m = 1; m <= 12; m++) if (a[m]?.n !== b[m]?.n || a[m]?.of !== b[m]?.of) return false;
  return true;
};
