/**
 * 온보딩 질문 순서 — 화면(OnboardFlow)과 시험이 같이 쓴다. 순수 함수.
 *  first   = 처음 가입 · redo = 홈 "내 몸 계산하기" · restart = 마이 "온보딩 처음부터 다시 하기"
 *
 * 아픈 곳(pain)은 처음 가입 때만 묻는다(12/25). 이미 쓰는 회원은 운동 조절에서 고르고 끄는데, 다시 계산할 때마다 물으면
 * 거기서 맞춰 둔 값을 덮어쓰게 된다. 코치 말투(tone)를 처음에만 묻는 것과 같은 까닭이다.
 * 자리는 주 운동 일수 바로 뒤 — 운동 질문끼리 붙이고, '신경 쓰이는 부위'(키우고 싶은 곳)보다 먼저 물어 둘이 헷갈리지 않게 한다.
 */
import type { StepKey } from '../../stores/onboardDraft';

export type FlowMode = 'first' | 'redo' | 'restart';

const BASE_PATH: StepKey[] = ['basic', 'body', 'level', 'place', 'equip', 'days', 'food', 'focus'];

export function flowPath(mode: FlowMode, askHealth: boolean): StepKey[] {
  const base = mode === 'first' ? BASE_PATH.flatMap((k): StepKey[] => (k === 'days' ? ['days', 'pain'] : [k])) : BASE_PATH;
  return [...(askHealth ? ['health' as const] : []), ...base, ...(mode === 'first' ? ['tone' as const] : [])];
}

/** 한 번에 쓸 수 있는 시간 칸은 처음 가입 때만 — 주 운동 일수 질문 안에 같이 묻는다 */
export const asksTime = (mode: FlowMode): boolean => mode === 'first';
