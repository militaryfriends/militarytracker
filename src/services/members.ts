/**
 * 관리자 › 회원 현황(2027-01-01) — 서버 subGrant({ memberTrack: true }) 가 가입 · 구독만 골라 준다. 몸 정보는 오지 않는다.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import type { MemberTrack } from '../utils/memberTrack';

/** find 는 사람이 많아 목록이 잘렸을 때만 — 이름 · 이메일에 이 글자가 든 사람을 모두에서 찾는다 */
export async function loadMembers(find?: string): Promise<MemberTrack> {
  const call = httpsCallable(functions, 'subGrant', { timeout: 60_000 });
  const d = (await call({ memberTrack: true, ...(find ? { find } : {}) })).data as Partial<MemberTrack> | null;
  if (!d?.wait || !d.count || !d.event || !Array.isArray(d.people)) throw new Error('memberTrack: bad response');
  return d as MemberTrack;
}

/** 결제 없이 바로 PREMIUM 주기(지인 · 테스터). 서버가 스토어 구독 중인 계정은 거절한다 */
export async function grantPremium(uid: string, days: 90 | 30): Promise<void> {
  await httpsCallable(functions, 'subGrant', { timeout: 30_000 })({ uid, days, plan: 'premium', note: '지인 테스터' }); // i18n-skip — 서버 기록용 메모
}
