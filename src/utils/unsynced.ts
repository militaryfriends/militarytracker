/**
 * 아직 서버에 못 올린 것 — 로그아웃 경고가 운동 기록만 세던 것(7차 새1).
 * 운동 · 식단 대기열은 계정(uid)이 붙어 로그아웃해도 기기에 남고 다시 로그인하면 올라간다(keep).
 * 오프라인에서 넣은 체중(local-) · 고친 루틴(planDirtyAt) · 저장이 안 된 내 몸 계산(analysis.pending)은 로그아웃(resetAll) 때
 * 기기에서 지워진다(lost) — 그래서 로그아웃 전에 먼저 올려 보고, 남으면 무엇이 지워지는지 알린다.
 * 순수 함수(테스트 있음).
 */
import { waitingCount } from './pendingHold';

export interface UnsyncedInput {
  pendingLogs: readonly { createdAt: string; userId: string }[];
  pendingRejects: unknown;
  pendingMeals: readonly { m: { userId?: string } }[];
  weights: readonly { id?: string; userId?: string }[];
  plan: unknown;
  planDirtyAt: string | null;
  analysis: { userId?: string; pending?: boolean } | null;
}

export interface Unsynced {
  /** 남는 것(다시 로그인하면 올라감) */
  logs: number;
  meals: number;
  /** 지워지는 것 */
  weights: number;
  plan: boolean;
  analysis: boolean;
}

export function unsyncedOf(s: UnsyncedInput, uid: string | null | undefined): Unsynced {
  if (!uid) return { logs: 0, meals: 0, weights: 0, plan: false, analysis: false };
  return {
    logs: waitingCount(s.pendingLogs, s.pendingRejects, uid),
    meals: s.pendingMeals.filter((x) => x.m?.userId === uid).length,
    weights: s.weights.filter((w) => !!w.id?.startsWith('local-') && w.userId === uid).length,
    plan: !!s.planDirtyAt && !!s.plan,
    analysis: !!s.analysis?.pending && s.analysis.userId === uid,
  };
}

/** 로그아웃하면 이 기기에서 지워지는 것이 있나 */
export const losesOnLogout = (u: Unsynced): boolean => u.weights > 0 || u.plan || u.analysis;
/** 아무것도 안 남았나 */
export const allSynced = (u: Unsynced): boolean => u.logs + u.meals === 0 && !losesOnLogout(u);
