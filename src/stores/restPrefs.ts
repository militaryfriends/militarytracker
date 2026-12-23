/**
 * 세트 사이 휴식 시간 — 직접 정하기(12/23). 기기에 저장한다.
 *  all : 모든 종목에 쓰는 시간(초). null 이면 종목마다의 권장 시간.
 *  by  : 종목별로 따로 정한 시간 — all 보다 먼저 본다.
 * 운동 화면의 '휴식 75초 ›' 를 누르면 고른다. ✓ 를 누를 때 이 값으로 휴식이 시작된다(appStore.toggleSet).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { exById } from '../data/exercises';

const KEY = 'mt-rest-prefs';
export const REST_CHOICES = [30, 45, 60, 90, 120, 150, 180] as const;
const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 10 && n <= 600;

interface RestState { all: number | null; by: Record<string, number> }
export const useRestPrefs = create<RestState>(() => ({ all: null, by: {} }));

export async function restoreRestPrefs(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<RestState>) : null;
    if (!v) return;
    const by: Record<string, number> = {};
    for (const [k, n] of Object.entries(v.by ?? {})) if (ok(n)) by[k] = n;
    useRestPrefs.setState({ all: ok(v.all) ? v.all : null, by });
  } catch { /* 기본값으로 */ }
}

const save = () => {
  const { all, by } = useRestPrefs.getState();
  AsyncStorage.setItem(KEY, JSON.stringify({ all, by })).catch(() => {});
};

/** 이 종목만 — sec 가 null 이면 따로 정한 것을 지운다 */
export function setRestFor(exId: string, sec: number | null): void {
  const by = { ...useRestPrefs.getState().by };
  if (sec === null) delete by[exId];
  else by[exId] = sec;
  useRestPrefs.setState({ by });
  save();
}

/** 모든 종목 — 종목별로 따로 정한 것은 지운다(방금 고른 값이 어디서나 보이게). null 이면 권장 시간으로 */
export function setRestAll(sec: number | null): void {
  useRestPrefs.setState({ all: sec, by: {} });
  save();
}

/** 이 종목의 권장 휴식(초) */
export const recommendedRest = (exId: string): number => exById(exId)?.rest ?? 75;

/** 지금 이 종목에 쓸 휴식(초) */
export function restSecFor(exId: string, st: RestState = useRestPrefs.getState()): number {
  return st.by[exId] ?? st.all ?? recommendedRest(exId);
}
