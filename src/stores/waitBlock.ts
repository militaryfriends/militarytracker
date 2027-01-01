/**
 * 사전 신청 혜택을 이 계정에서 못 받는 까닭(2027-01-01). 서버가 로그인한 이메일로 찾은 신청을 이미 다른 계정이 받았거나(other),
 * 그 신청으로 무료를 시작한 적이 있다(spent). 전에는 아무 말이 없어 왜 안 되는지 모른 채 '사전 신청하셨나요?'만 보였다.
 * 켤 때마다 서버가 새로 답하므로 저장하지 않는다. 다른 계정을 지우거나 놓아 주면 저절로 풀린다.
 */
import { create } from 'zustand';

export type WaitBlock = 'other' | 'spent';
export const useWaitBlock = create<{ uid: string | null; why: WaitBlock | null }>(() => ({ uid: null, why: null }));
const asBlock = (v: unknown): WaitBlock | null => (v === 'other' || v === 'spent' ? v : null);
export const setWaitBlock = (uid: string | undefined, v: unknown): void => { if (uid) useWaitBlock.setState({ uid, why: asBlock(v) }); };
/** 아직 올리지 않은 서버는 같은 까닭을 오류로 준다(details.reason) */
export const blockInError = (e: unknown): WaitBlock | null => {
  const r = ((e as { details?: unknown } | null)?.details as { reason?: unknown } | undefined)?.reason;
  return asBlock(typeof r === 'string' ? r.replace(/^waitlist_/, '') : null);
};
export const waitBlockOf = (uid: string | null | undefined): WaitBlock | null => { const s = useWaitBlock.getState(); return uid && s.uid === uid ? s.why : null; };
