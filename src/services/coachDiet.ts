/**
 * '코치가 식단 기록 보기'(12/25) — 먹은 것의 하루 합계를 코치 답에 쓸지, 회원이 정한다. 계정별로 이 기기에 기억한다.
 *
 * AI 데이터 전송 동의(aiConsent)와 따로 묻는다: 거절해도 코치는 예전처럼 답한다(먹은 양을 모르는 채로).
 * 묻는 때는 서버가 정한다 — 서버 스위치(serverConfig/coachDiet)가 켜져 있고, 식단 · 진행을 물었고, 최근 기록이 있을 때 답에 dietAsk 를 실어 준다.
 * 스위치가 꺼져 있으면 카드도 설정 줄도 보이지 않는다.
 * 보내는 것: 하루 칼로리 · 단백질 · 나트륨 합계와 목표 대비 %. 음식 이름은 서버가 버린다(functions/src/coach/context.ts mealOf).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type DietPref = 'yes' | 'no' | null;
const KEY = (uid: string) => `mt-coach-diet-v1:${uid}`;

const useStore = create<{ uid: string | null; pref: DietPref }>(() => ({ uid: null, pref: null }));

/** 기기에 적어 둔 답 — 아직 안 물어봤으면 null */
export async function loadDietPref(uid: string | undefined): Promise<DietPref> {
  if (!uid) return null;
  const s = useStore.getState();
  if (s.uid === uid) return s.pref;
  const v = await AsyncStorage.getItem(KEY(uid)).catch(() => null);
  const pref: DietPref = v === 'yes' || v === 'no' ? v : null;
  // 읽는 사이 이 계정에서 답을 골랐으면 그것이 맞다
  if (useStore.getState().uid === uid) return useStore.getState().pref;
  useStore.setState({ uid, pref });
  return pref;
}

export async function setDietPref(uid: string | undefined, pref: DietPref): Promise<void> {
  if (!uid) return;
  useStore.setState({ uid, pref });
  await (pref ? AsyncStorage.setItem(KEY(uid), pref) : AsyncStorage.removeItem(KEY(uid))).catch(() => {});
}

/** 화면용 — 지금 계정의 답(아직 못 읽었으면 null) */
export const useDietPref = (uid: string | undefined): DietPref => useStore((s) => (uid && s.uid === uid ? s.pref : null));
