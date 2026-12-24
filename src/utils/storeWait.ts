/**
 * 결제창을 연 뒤 아직 안 열린 계정 — 앱을 켜거나 돌아올 때 무엇으로 확인할지 고른다(순수 함수, billingService syncIfWaiting 이 따른다).
 * 표시(mark)는 결제창 · 코드 사용 화면을 여는 순간 기기에 적는다: { at, want }.
 */
import type { Subscription } from '../types';
import { isMaxSub, isProSub } from './subscription';

export type Want = 'pro' | 'max';
const WAIT_MS = 7 * 86_400_000;

export const opened = (sub: Subscription | null | undefined, want: Want, now = Date.now()): boolean =>
  (want === 'max' ? isMaxSub(sub, now) : isProSub(sub, now));

export const waitMark = (want: Want, now = Date.now()): string => JSON.stringify({ at: now, want });

/**
 *  · device: 이 기기에서 결제창을 연 계정 — 기기의 구매까지 올려 확인한다
 *  · server: 아직 누르지 않은 무료 자격자 — 서버에만 묻는다. 기기의 구매를 올리는 것은 구매 복원과 같아서, 예전엔 로그인만 해도
 *    같은 폰의 다른 앱 계정이 쓰던 구독이 이 계정으로 옮겨지고 그 계정이 닫혔다(12/25)
 *  · null: 물을 것이 없다
 * stale 이면 표시를 지운다(이미 열렸거나 이레가 지났다). 무료 자격자의 표시는 시작될 때까지 둔다 —
 * App Store 에서 코드를 쓰고 며칠 뒤에야 앱을 여는 사람도 있다.
 */
export function storeAsk(sub: Subscription | null | undefined, mark: string | null, now = Date.now()): {
  ask: 'device' | 'server' | null; want: Want | null; stale: boolean;
} {
  const eligible = sub?.waitlist === 'eligible';
  let want: Want | null = null;
  if (mark) {
    let w: { at?: number; want?: string } = {};
    try { w = JSON.parse(mark) ?? {}; } catch { /* 깨진 값 — 지운다 */ }
    const age = Math.abs(now - Number(w.at));
    const to: Want = w.want === 'max' ? 'max' : 'pro';
    if (Number.isFinite(age) && (eligible || age < WAIT_MS) && !opened(sub, to, now)) want = to;
  }
  return { ask: want ? 'device' : eligible ? 'server' : null, want, stale: !!mark && !want };
}
