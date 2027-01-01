import { refreshData } from './session';
import { useAuthStore } from '../stores/authStore';
import { withDeadline } from '../utils/deadline';

/** 서버 플랜 읽기가 끝났다(있든 없든 확인됨) — 읽기 실패 중이면 false */
export function planKnown(): boolean {
  const a = useAuthStore.getState();
  return a.planChecked && !a.planError;
}

/** 모르면 한 번 더 읽어 본다. 오프라인이면 다시 읽기가 끝나지 않을 수 있어 10초까지만 기다린다(12/21 7회차 A · 운3) */
export const readPlanAgain = (uid: string): Promise<unknown> => withDeadline(refreshData(uid, { force: true }), 10_000);
