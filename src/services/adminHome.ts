/**
 * 관리자 탭 첫 화면의 숫자(2027-01-01) — 문서를 받지 않고 수만 센다(count). 규칙: users · feedback 목록은 관리자만.
 * 하나가 실패해도 나머지는 보이게 따로 센다(못 센 것은 null → 화면에 '-').
 * 구독 상태는 회원이 앱을 켤 때 맞춰지므로 해지 · 실패는 늦게 보일 수 있다. 정확한 것은 회원 현황(열 때 스토어에 다시 묻는다).
 */
import { collection, getCountFromServer, query, where, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';
import { withTimeout } from './workoutService';

export interface DayCount { at: string; n: number | null }
export interface AdminHome {
  at: string;
  members: number | null;
  /** 최근 7일 가입 — 마지막이 오늘 */
  days: DayCount[];
  free: number | null; paying: number | null; stopping: number | null; failed: number | null;
  /** 명단과 맞은 대기자 */
  waitJoined: number | null;
  /** 인스타 10만 코드를 쓴 사람 — 앱에 넣은 사람 + 아이폰에서 애플 공식 코드로 시작한 사람 */
  event: number | null;
  newFeedback: number | null;
}

const count = (name: string, ...by: QueryConstraint[]): Promise<number | null> =>
  withTimeout(getCountFromServer(query(collection(db, name), ...by)), 15_000).then((r) => r.data().count).catch(() => null);
const minus = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.max(0, a - b));

/** 이 기기 시각으로 오늘을 포함한 최근 n일의 시작(그날 0시) */
export function dayStarts(n: number, now = new Date()): Date[] {
  return Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i)));
}

const STORE = where('sub.source', 'in', ['ios', 'android']);
const status = (v: string): Promise<number | null> => count('users', where('sub.status', '==', v), STORE);

export async function loadAdminHome(): Promise<AdminHome> {
  const starts = dayStarts(7);
  const [members, free, paying, stopping, failed, joined, joinedCode, used, gotMonth, addedMonth, newFeedback, ...days] = await Promise.all([
    count('users'),
    status('trial'), status('active'), status('canceled'), status('grace'),
    // 초대 코드로 온 사람은 대기자가 아니다(회원 현황과 같게)
    count('users', where('sub.waitlist', 'in', ['eligible', 'claimed'])),
    count('users', where('sub.waitlist', 'in', ['eligible', 'claimed']), where('sub.waitlistFrom', '==', 'code')),
    // 10만 코드: 앱에 넣은 사람 · 1개월을 받은 사람 · 그중 쓰던 기간에 더한 사람(functions eventBonus.ts). 받은 사람에서 더한 사람을 빼면 애플 공식 코드로 시작한 사람이다
    count('promoRedemptions', where('event', 'in', ['start', 'add'])),
    count('users', where('sub.bonusFrom', '>', '')),
    count('subEvents', where('kind', '==', 'event_bonus')),
    count('feedback', where('status', '==', 'new')),
    // createdAt 은 ISO 글자라 글자 순서가 곧 시각 순서다
    ...starts.map((d, i) => count('users', where('createdAt', '>=', d.toISOString()),
      ...(starts[i + 1] ? [where('createdAt', '<', starts[i + 1].toISOString())] : []))),
  ]);
  const apple = minus(gotMonth, addedMonth);
  const all = [members, free, paying, newFeedback, ...days];
  if (all.every((v) => v === null)) throw new Error('admin counts failed');
  return {
    at: new Date().toISOString(), members, free, paying, stopping, failed, newFeedback,
    days: starts.map((d, i) => ({ at: d.toISOString(), n: days[i] })),
    waitJoined: minus(joined, joinedCode), event: used === null || apple === null ? null : used + apple,
  };
}
