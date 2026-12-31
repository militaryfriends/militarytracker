/**
 * 관리자 › 회원 찾기(2027-01-01) — 가입 · 요금제만 골라 돌려준다. 몸 정보(profile)는 화면으로 넘기지 않는다.
 */
import { collection, getDocs, limit, orderBy, query, where, type QueryConstraint } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import { normalizeUser } from './authService';
import { withTimeout } from './workoutService';
import type { User } from '../types';

export type Member = Pick<User, 'uid' | 'email' | 'displayName' | 'authProvider' | 'role' | 'createdAt' | 'lastLoginAt'> & { sub: NonNullable<User['sub']> };

async function read(...by: QueryConstraint[]): Promise<Member[]> {
  const snap = await withTimeout(getDocs(query(collection(db, 'users'), ...by)), 15_000);
  return snap.docs.map((d) => {
    const u = normalizeUser(d.id, d.data());
    return { uid: u.uid, email: u.email, displayName: u.displayName, authProvider: u.authProvider, role: u.role, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, sub: u.sub! };
  });
}

/** 최근에 가입한 회원부터 */
export const recentMembers = (n = 30): Promise<Member[]> => read(orderBy('createdAt', 'desc'), limit(n));

/** 이메일이나 이름이 이 글자로 시작하는 회원. 가입 화면은 친 그대로 저장하므로 이메일은 친 대로 · 소문자 둘 다 찾는다 */
export async function findMembers(word: string): Promise<Member[]> {
  const w = word.trim();
  if (!w) return [];
  const from = (field: string, v: string): Promise<Member[]> => read(orderBy(field), where(field, '>=', v), where(field, '<=', `${v}\uf8ff`), limit(20));
  const got = await Promise.all([from('email', w), ...(w.toLowerCase() !== w ? [from('email', w.toLowerCase())] : []), from('displayName', w)]);
  return [...new Map(got.flat().map((m) => [m.uid, m])).values()];
}

/** 결제 없이 바로 MAX 주기(지인 · 테스터). 서버가 스토어 구독 중인 계정은 거절한다 */
export async function grantMax(uid: string, days: 90 | 30): Promise<void> {
  await httpsCallable(functions, 'subGrant', { timeout: 30_000 })({ uid, days, plan: 'max', note: '지인 테스터' }); // i18n-skip — 서버 기록용 메모
}
