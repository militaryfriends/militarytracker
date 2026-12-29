/**
 * 다른 탭이 코치 입력칸에 적어 줄 글(12/29) — 저장하지 않는다. 받는 곳은 app/tabs/coach.tsx, 넣는 곳은 app/tabs/diet.tsx.
 * 먹은 것이 들어 있어서 주소(라우트 매개변수)로 넘기지 않는다. 계정이 다르면 버린다.
 */
import { create } from 'zustand';
import type { MealsAsk } from '../utils/mealsAsk';

export const useCoachDraft = create<{ uid: string; ask: MealsAsk } | { uid: null; ask: null }>(() => ({ uid: null, ask: null }));
export const putDraft = (uid: string, ask: MealsAsk) => useCoachDraft.setState({ uid, ask });
export const clearDraft = () => useCoachDraft.setState({ uid: null, ask: null });
