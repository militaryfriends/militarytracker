/** 요금제 마크 옆에 붙일 말(12/28) — 화면은 components/PlanMark.tsx */
import type { Subscription } from '../types';
import { daysLeft, subPhase } from './subscription';

/** 끝나는 날이 있는 사람에게만 남은 날 — 저절로 이어지는 구독이면 null(겁주지 않는다). 무료 체험 중에는 결제가 시작될 날이라 알려 준다 */
export function planNote(sub: Subscription, now = Date.now()): number | null {
  if (sub.status !== 'trial' && subPhase(sub, now) === 'renews') return null;
  return daysLeft(sub, now);
}
