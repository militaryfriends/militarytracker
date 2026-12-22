/**
 * 목표 4가지 화면(app/project/index.tsx) 시작 버튼 아래 한 줄 — 결제 없이 시작하는 '이유'만 정직하게 고른다(12/22 실기기 S2).
 * 관리자 계정은 권한이 늘 열려 있지만(useEntitlement) 구독은 만료일 수 있다 — 그때 '구독 중이라'는 설정 구독 카드('만료됨')와 어긋난다.
 * 권한 · 결제 판정은 바꾸지 않는다. pro 가 아닐 때(가격 · 체험 · 대기자 문구)는 화면이 따로 고른다.
 */
import { isProSub } from './subscription';
import type { Subscription } from '../types';

export const PRO_START_SUB = '구독 중이라 추가 결제 없이 시작해요';
export const PRO_START_ADMIN = '관리자 계정이라 결제 없이 시작해요';

/** pro(권한 있음)일 때 보일 문구 — 실제 구독이 살아 있으면 구독, 아니면(관리자 통과) 관리자 */
export function proStartLine(sub: Subscription | null | undefined, admin: boolean, now = Date.now()): string {
  return isProSub(sub, now) || !admin ? PRO_START_SUB : PRO_START_ADMIN;
}
