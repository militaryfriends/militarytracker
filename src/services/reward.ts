/**
 * 프로젝트 완주 보상(서버 functions/src/reward.ts · projectReward) 부르기. 답을 글로 바꾸는 것은 utils/rewardText.ts.
 *
 * 서버가 꺼져 있거나(serverConfig/reward 없음) 아직 배포 전이면 null — 화면은 아무것도 보이지 않는다.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { normalizeSub } from '../utils/subscription';
import { parseReward, rewardOn, REWARD_PLAN, type RewardStatus } from '../utils/rewardText';
import type { Subscription } from '../types';

/** 서버가 '꺼짐'이라 답했거나 못 불렀으면 이 시각까지 다시 묻지 않는다(화면을 열 때마다 서버를 부르지 않게) */
let quietUntil = 0;
const QUIET_MS = 10 * 60_000;

/** 이 프로젝트의 보상 상태 — 꺼져 있거나 못 불렀으면 null. sure: 받을 것이 있을 수 있는 자리(끝난 프로젝트)라 조용한 시간에도 묻는다 */
export async function fetchReward(projectId: string, sure = false): Promise<RewardStatus | null> {
  if (!sure && Date.now() < quietUntil) return null;
  try {
    const call = httpsCallable(functions, 'projectReward', { timeout: 15_000 });
    const { data } = await call({ projectId, plan: REWARD_PLAN });
    quietUntil = rewardOn(data) ? 0 : Date.now() + QUIET_MS;
    return parseReward(data);
  } catch {
    quietUntil = Date.now() + QUIET_MS;
    return null;
  }
}

/** 보상 받기 — 실패하면 던진다(화면이 다시 시도를 보인다). sub: 구독 값이 바뀌었으면 새 값 */
export async function claimReward(projectId: string): Promise<{ status: RewardStatus; sub: Subscription | null }> {
  const call = httpsCallable(functions, 'projectReward', { timeout: 20_000 });
  const data = (await call({ projectId, claim: true, plan: REWARD_PLAN })).data as Record<string, unknown> | null;
  const status = parseReward(data);
  if (!status?.given) throw new Error('보상을 받지 못했어요. 잠시 뒤 다시 해 주세요.');
  return { status, sub: data?.sub ? normalizeSub(data.sub) : null };
}

/**
 * 새 프로젝트를 막 시작했을 때. 끝낸 앞 프로젝트(prevId)의 보상을 안 받고 넘어왔으면 대신 받아 둔다 —
 * 새 프로젝트가 시작되면 앞 프로젝트를 여는 화면이 없어 여기가 마지막 자리다. 받을 것이 없으면 새 프로젝트의 조건을 돌려준다.
 * 시작을 막지 않는다: 못 부르면 둘 다 null.
 */
export async function rewardAtStart(prevId: string | null, nextId: string): Promise<{
  got: { status: RewardStatus; sub: Subscription | null } | null; next: RewardStatus | null;
}> {
  if (prevId) {
    const prev = await fetchReward(prevId, true);
    if (prev?.ok && prev.will?.mode !== 'kept') {
      const got = await claimReward(prevId).catch(() => null);
      if (got) return { got, next: null };
    }
  }
  return { got: null, next: await fetchReward(nextId) };
}
