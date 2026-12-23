/**
 * 프로젝트 완주 보상(서버 functions/src/reward.ts · projectReward).
 *
 * 서버가 꺼져 있거나(serverConfig/reward 없음) 아직 배포 전이면 null — 화면은 아무것도 보이지 않는다.
 * 며칠을 주는지 · 조건은 전부 서버 답을 그대로 쓴다(앱이 계산하지 않는다).
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { normalizeSub } from '../utils/subscription';
import type { Subscription } from '../types';

export interface RewardGiven {
  days: number;
  at: string;
  /** extended = 구독 기간을 늘림 · store_pending = 스토어 결제 중이라 반영 대기 · kept = 기간 제한 없는 구독 */
  mode: 'extended' | 'store_pending' | 'kept';
  expiresAt?: string;
}

export interface RewardStatus {
  /** 끝내면 받는 일수 */
  days: number;
  /** 필요한 체크인 · 한 체크인 */
  need: number;
  have: number;
  /** 지금 받을 수 있다 */
  ok: boolean;
  why: 'ok' | 'off' | 'short' | 'running' | 'checkins' | 'left' | 'before';
  given: RewardGiven | null;
}

/** 서버가 '꺼짐'이라 답했거나 못 불렀으면 이 시각까지 다시 묻지 않는다(화면을 열 때마다 서버를 부르지 않게) */
let quietUntil = 0;
const QUIET_MS = 10 * 60_000;

function parse(raw: unknown): RewardStatus | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = Number(r.days);
  if (r.enabled !== true || !Number.isFinite(days) || days <= 0) return null;
  const g = r.given as Record<string, unknown> | null | undefined;
  const given: RewardGiven | null = g && Number(g.days) > 0
    ? {
      days: Number(g.days),
      at: String(g.at ?? ''),
      mode: g.mode === 'store_pending' ? 'store_pending' : g.mode === 'kept' ? 'kept' : 'extended',
      ...(typeof g.expiresAt === 'string' ? { expiresAt: g.expiresAt } : {}),
    }
    : null;
  const why = String(r.why ?? '') as RewardStatus['why'];
  return { days, need: Number(r.need) || 0, have: Number(r.have) || 0, ok: r.ok === true, why, given };
}

/** 이 프로젝트의 보상 상태 — 꺼져 있거나 못 불렀으면 null */
export async function fetchReward(projectId: string): Promise<RewardStatus | null> {
  if (Date.now() < quietUntil) return null;
  try {
    const call = httpsCallable(functions, 'projectReward', { timeout: 15_000 });
    const out = parse((await call({ projectId })).data);
    if (!out) quietUntil = Date.now() + QUIET_MS;
    return out;
  } catch {
    quietUntil = Date.now() + QUIET_MS;
    return null;
  }
}

/** 보상 받기 — 실패하면 던진다(화면이 다시 시도를 보인다). sub: 기간이 늘었으면 새 구독 값 */
export async function claimReward(projectId: string): Promise<{ status: RewardStatus; sub: Subscription | null }> {
  const call = httpsCallable(functions, 'projectReward', { timeout: 20_000 });
  const data = (await call({ projectId, claim: true })).data as Record<string, unknown> | null;
  const status = parse(data);
  if (!status?.given) throw new Error('보상을 받지 못했어요. 잠시 뒤 다시 해 주세요.');
  return { status, sub: data?.sub ? normalizeSub(data.sub) : null };
}

/** 30일 → '1개월', 45일 → '45일' */
export function rewardLabel(days: number): { n: number; unit: 'month' | 'day' } {
  return days >= 30 && days % 30 === 0 ? { n: days / 30, unit: 'month' } : { n: days, unit: 'day' };
}
