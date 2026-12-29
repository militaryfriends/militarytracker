/** 새해 2027 : 다짐과 무엇을 봤는지를 이 기기에만 적는다. 서버 · AI 로 보내지 않는다. 계정마다 따로 둔다(언제 띄우는지는 utils/year2027.ts) */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { t } from '../i18n';
import { normYear, VOWS, type Vow, type YearSaved } from '../utils/year2027';

const key = (uid: string) => `mt-year-2027-v1:${uid}`;
const useStore = create<{ uid: string | null; v: YearSaved | null }>(() => ({ uid: null, v: null }));

/** 켤 때 · 계정이 바뀔 때 읽는다. 못 읽으면 null 로 둔다 : 이미 봤는지 모르니 띄우지 않는다 */
export async function loadYear(uid: string): Promise<void> {
  if (useStore.getState().uid === uid) return;
  useStore.setState({ uid, v: null });
  try {
    const raw = await AsyncStorage.getItem(key(uid));
    const v = normYear(raw ? JSON.parse(raw) : null);
    if (useStore.getState().uid === uid) useStore.setState((s) => ({ v: s.v ?? v }));
  } catch { /* 모르는 채로 둔다 */ }
}

let coming = false;
/** 새해 장면이 뜰 차례인데 서버의 내 문서를 기다리는 중 : 코치의 한마디가 먼저 나가 그날 장면을 막지 않게 잠깐 기다려 준다 */
export const yearComing = (): boolean => coming;
export const setYearComing = (v: boolean): void => { coming = v; };

/** 이 계정의 것만 돌려준다 */
export const yearNow = (uid: string | undefined): YearSaved | null => { const s = useStore.getState(); return uid && s.uid === uid ? s.v : null; };
export const useYear = (uid: string | undefined): YearSaved | null => useStore((s) => (uid && s.uid === uid ? s.v : null));

export function markYear(uid: string, add: YearSaved): void {
  const s = useStore.getState();
  if (s.uid !== uid || !s.v) return;
  const v = { ...s.v, ...add };
  useStore.setState({ v });
  AsyncStorage.setItem(key(uid), JSON.stringify(v)).catch(() => {});
}

/** 계정을 지운 뒤 */
export function forgetYear(uid: string): void {
  if (useStore.getState().uid === uid) useStore.setState({ uid: null, v: null });
  AsyncStorage.removeItem(key(uid)).catch(() => {});
}

/** 회원이 적은 한 줄을 지운다. 다시 묻지도, 적으라고 하지도 않는다 */
export function dropVow(uid: string, today: string): void {
  const v = yearNow(uid);
  if (v?.vow) markYear(uid, { vow: undefined, skip: true, asked: v.asked ?? today });
}

/** 다짐 쓰는 화면을 연다(오늘 탭 · 내 몸 탭의 다짐 줄 · 코치가 기억하는 것). why = '왜 시작하셨는지'로 묻는다. 화면은 YearOpen 이 띄운다 */
const useAsk = create<{ n: number; why: boolean }>(() => ({ n: 0, why: false }));
export const askVow = (why = false): void => useAsk.setState((s) => ({ n: s.n + 1, why }));
export const useAskVow = (): number => useAsk((s) => s.n);
export const askedWhy = (): boolean => useAsk.getState().why;

/** 지금 언어로 보일 다짐 */
export const vowText = (v: Vow): string => ('pick' in v ? t(VOWS[v.pick]) : v.text);
