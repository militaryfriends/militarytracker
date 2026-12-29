/**
 * 코치 창에 지금 무엇이 떠 있나(12/29) — 저장하지 않는다. 그리는 곳은 components/CoachAsk.tsx, 무엇을 물을지는 utils/coachBook.ts.
 * 코치 탭의 "반영해줘" · 말풍선 아래 줄은 openAsk 로 바로 연다(하루 상한에 세지 않는다).
 */
import { create } from 'zustand';
import type { TunePlan } from '../utils/tunePlan';
import type { OtherAsk } from '../utils/coachBook';
import type { WhyCut } from '../utils/careLog';

/** 말이 아니라 코치의 답 · 오늘 한 말 · 기록에서 나온 물음 */
export type OtherView = OtherAsk & (
  | { kind: 'next'; at: number; words: string }
  | { kind: 'tune'; plan: TunePlan; /** 회원이 고른 답 — 바꾼 까닭으로 적는다 */ why?: WhyCut }
  | { kind: 'back'; days: number; plan: TunePlan }
  | { kind: 'skip'; day: number; out: string; in: string; /** 바꿔 준 종목이 안 맞는다고 했다(12/30) */ meh?: true }
  | { kind: 'pause' }
);
/** hello = 하루의 첫 말이 이 창일 때 물음 앞에 건네는 인사 · 방금 고른 답을 받는 말(이미 옮긴 글) */
export type AskView = ({ notes: string[] } | { other: OtherView }) & { hello?: string };
/** 담은 뒤 아래에 잠깐 뜨는 줄 */
export interface Done { text: string; undo?: () => unknown }

export const useCoachAsk = create<{ cur: AskView | null; done: Done | null }>(() => ({ cur: null, done: null }));
export const openAsk = (cur: AskView) => useCoachAsk.setState({ cur, done: null });
export const closeAsk = () => useCoachAsk.setState({ cur: null });
export const setDone = (done: Done | null) => useCoachAsk.setState({ done });
