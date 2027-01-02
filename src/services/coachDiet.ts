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

/**
 * 며칠까지 볼까 — 처음에는 '오늘과 지난 7일' 이라고 묻고 받았다. 2027-01-03 부터 '지난 4주' 로 묻는다(대표: 기록을 한 달 넘게 읽게).
 * 예전에 켠 회원은 다시 물어 허락한 뒤에만 4주를 본다 — 그때까지는 7일 그대로. 저장 값 'yes' = 7일, 'yes28' = 4주
 */
export const DIET_LONG = 28;
const useStore = create<{ uid: string | null; pref: DietPref; long: boolean; asked: boolean }>(() => ({ uid: null, pref: null, long: false, asked: false }));
const ASKED = (uid: string) => `mt-coach-diet-long-asked-v1:${uid}`;

/** 기기에 적어 둔 답 — 아직 안 물어봤으면 null */
export async function loadDietPref(uid: string | undefined): Promise<DietPref> {
  if (!uid) return null;
  const s = useStore.getState();
  if (s.uid === uid) return s.pref;
  const [v, asked] = await Promise.all([AsyncStorage.getItem(KEY(uid)), AsyncStorage.getItem(ASKED(uid))]).catch(() => [null, null]);
  const pref: DietPref = v === 'yes' || v === 'yes28' ? 'yes' : v === 'no' ? 'no' : null;
  // 읽는 사이 이 계정에서 답을 골랐으면 그것이 맞다
  if (useStore.getState().uid === uid) return useStore.getState().pref;
  useStore.setState({ uid, pref, long: v === 'yes28', asked: !!asked });
  return pref;
}

export async function setDietPref(uid: string | undefined, pref: DietPref): Promise<void> {
  if (!uid) return;
  // 지금 화면의 글은 모두 '지난 4주' 라고 적혀 있다 — 켜면 4주다
  useStore.setState({ uid, pref, long: pref === 'yes' });
  await (pref ? AsyncStorage.setItem(KEY(uid), pref === 'yes' ? 'yes28' : pref) : AsyncStorage.removeItem(KEY(uid))).catch(() => {});
}

/** 서버에 먹은 것을 며칠까지 보라고 할까 */
export const dietDays = (uid: string | undefined): number => { const s = useStore.getState(); return uid && s.uid === uid && s.long ? DIET_LONG : 7; };
/** 7일로 켜 둔 회원에게 4주로 넓힐지 한 번 묻는다. '지금처럼' 을 고르면 다시 묻지 않는다(설정에서 껐다 켜면 4주다) */
export const askLonger = (uid: string | undefined): boolean => { const s = useStore.getState(); return !!uid && s.uid === uid && s.pref === 'yes' && !s.long && !s.asked; };
export async function keepShort(uid: string | undefined): Promise<void> {
  if (!uid) return;
  useStore.setState({ asked: true });
  await AsyncStorage.setItem(ASKED(uid), '1').catch(() => {});
}

/** 화면용 — 지금 계정의 답(아직 못 읽었으면 null) */
export const useDietPref = (uid: string | undefined): DietPref => useStore((s) => (uid && s.uid === uid ? s.pref : null));
