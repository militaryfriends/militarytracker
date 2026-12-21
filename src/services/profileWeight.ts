/**
 * 온보딩 · 내 정보에서 넣은 체중을 체중 기록에도 남긴다(12/1 클라이언트 검수).
 * 예전엔 프로필 체중만 바뀌고 기록에는 안 들어가, 식단 · 코치 · 내 몸이 옛 기록의 추세로 계산됐다
 * (98kg 로 다시 시작했는데 "BMI 23.2"). 이 기록은 src: 'profile' — 추세(trendWeight)는 여기서부터 다시 잰다.
 * 지금 계산에 쓰는 체중과 같으면 남기지 않는다. 실패해도 저장 흐름을 막지 않는다(기다리지 않는다).
 */
import { useAppStore } from '../stores/appStore';
import { effectiveWeight, parseNum } from '../utils/body';
import { saveWeight } from './workoutService';
import type { UserProfile } from '../types';

export function recordProfileWeight(uid: string, profile: Pick<UserProfile, 'weight'>, enteredAt?: string): void {
  const kg = Math.round(parseNum(profile.weight ?? '') * 10) / 10;
  if (!Number.isFinite(kg) || kg <= 0) return;
  const st = useAppStore.getState();
  const mine = st.weights.filter((w) => w.userId === uid);
  // 이 체중을 넣은 때(계산한 때)보다 나중에 잰 기록이 있으면 그 기록이 더 새것이다 — 남기지 않는다.
  // (며칠 전에 계산만 해 두고 그 사이 체중을 기록하다가 결제 · 시작하면, 옛 입력값이 최근 기록을 밀어내고 추세가 됐다 — 12/4 재검토)
  if (enteredAt && mine.some((w) => (w.createdAt ?? '') > enteredAt)) return;
  const now = effectiveWeight({ weight: String(kg) } as UserProfile, mine);
  // 기록이 있고 추세가 이미 이 체중이면 그대로 둔다
  if (now?.src === 'trend' && Math.abs(now.kg - kg) < 0.05) return;
  saveWeight(uid, kg, 'profile')
    .then(({ record }) => useAppStore.getState().addWeight(record))
    .catch(() => {});
}
