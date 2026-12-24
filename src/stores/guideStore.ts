/**
 * 첫 사용 안내 — 이 기기에서 무엇을 봤는지 · 화면 둘러보기(src/components/AppTour.tsx)가 켜졌는지 · 비출 자리.
 *  · 본 안내는 기기에 기억한다(AsyncStorage 'mt-guide-v1').
 *  · '건너뛰기'를 누르면 그 날은 안내를 더 띄우지 않는다(연달아 뜨면 괴롭다). 다음 날부터 화면마다 한 줄 팁(ScreenTip)이 뜬다.
 *  · 비출 자리: 화면이 <View ref={guideSpot('id')} collapsable={false}> 로 달아 둔다. 자리를 재는 건 비출 때마다(measureSpot) —
 *    예전(12/16)엔 onLayout 때 재 둔 값을 써서 스크롤하면 낡았다.
 */
import { useEffect, type RefObject } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { localDate } from '../services/workoutService';
import type { Box, TourTab } from '../utils/tour';

const KEY = 'mt-guide-v1';

export type GuideKey = 'home' | 'coach' | 'my' | 'firstWorkout';

interface GuideState {
  restored: boolean;
  seen: GuideKey[];
  /** 건너뛴 날(YYYY-MM-DD) — 그 날은 더 띄우지 않는다 */
  skipDay: string | null;
  /** 지금 그려져 있는 자리 */
  spots: Record<string, true>;
  /** 화면 둘러보기 — 0 이면 꺼짐. 시작할 때마다 다른 수(처음부터 새로 그린다) */
  tour: number;
}

export const useGuideStore = create<GuideState>(() => ({ restored: false, seen: [], skipDay: null, spots: {}, tour: 0 }));

function save() {
  const { seen, skipDay } = useGuideStore.getState();
  AsyncStorage.setItem(KEY, JSON.stringify({ seen, skipDay })).catch(() => {});
}

export async function restoreGuide(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { seen?: unknown; skipDay?: unknown }) : {};
    useGuideStore.setState({
      seen: Array.isArray(v.seen) ? (v.seen.filter((x) => typeof x === 'string') as GuideKey[]) : [],
      skipDay: typeof v.skipDay === 'string' ? v.skipDay : null,
      restored: true,
    });
  } catch {
    useGuideStore.setState({ restored: true });
  }
}

/** 이 안내를 지금 띄울지 — 한 줄 팁은 둘러보기('home')를 보거나 건너뛴 다음부터(같은 말을 두 번 하지 않는다) */
export function useGuideDue(key: GuideKey): boolean {
  return useGuideStore((s) => s.restored && !s.tour && !s.seen.includes(key)
    && (key === 'home' || s.seen.includes('home')) && s.skipDay !== localDate(new Date()));
}

function see(keys: GuideKey[], skipDay?: string): void {
  const s = useGuideStore.getState();
  const seen = [...s.seen, ...keys.filter((k) => !s.seen.includes(k))];
  useGuideStore.setState({ seen, skipDay: skipDay ?? s.skipDay });
  save();
}

export const markGuide = (key: GuideKey): void => see([key]);

// ─── 화면 둘러보기 ───────────────────────────────────────────────────

let runs = 0;

/** 둘러보기 시작 — 처음부터. 부르는 쪽이 '오늘' 탭으로 옮긴다(설정에서 부를 때는 설정을 닫으면서) */
export function startTour(): void {
  runs += 1;
  useGuideStore.setState({ tour: runs });
}

/** 끝까지 봤으면 화면마다의 한 줄 팁도 본 것으로. 건너뛰었으면 오늘은 다른 안내도 띄우지 않는다 */
export function endTour(done: boolean): void {
  if (!useGuideStore.getState().tour) return;
  useGuideStore.setState({ tour: 0 });
  if (done) see(['home', 'coach', 'my', 'firstWorkout']);
  else see(['home'], localDate(new Date()));
}

const nodes = new Map<string, ViewInstance>();
const refs = new Map<string, (v: ViewInstance | null) => (() => void) | undefined>();

/** 비출 자리 달기 — <View ref={guideSpot('id')} collapsable={false}>. id 마다 늘 같은 함수라 다시 그려도 떼었다 붙이지 않는다 */
export function guideSpot(id: string) {
  let fn = refs.get(id);
  if (!fn) {
    fn = (v) => {
      if (!v) return undefined;
      nodes.set(id, v);
      flag(id, true);
      return () => {
        // 같은 자리가 새로 붙은 뒤에 옛것이 떨어질 수 있다 — 내 것일 때만 지운다
        if (nodes.get(id) !== v) return;
        nodes.delete(id);
        flag(id, false);
      };
    };
    refs.set(id, fn);
  }
  return fn;
}

function flag(id: string, on: boolean): void {
  const { spots } = useGuideStore.getState();
  if (!!spots[id] === on) return;
  const next = { ...spots };
  if (on) next[id] = true;
  else delete next[id];
  useGuideStore.setState({ spots: next });
}

/** 자리 재기(창 기준). 아직 자리가 안 잡혔으면 null */
export function measureView(v: ViewInstance | null | undefined): Promise<Box | null> {
  return new Promise((ok) => {
    if (!v) { ok(null); return; }
    const tm = setTimeout(() => ok(null), 300);
    v.measureInWindow((x, y, w, h) => {
      clearTimeout(tm);
      ok(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });
}
export const measureSpot = (id: string): Promise<Box | null> => measureView(nodes.get(id));

const scrollers = new Map<TourTab, RefObject<ScrollViewInstance | null>>();

/** 탭 화면의 세로 스크롤 — 둘러보기가 대상이 보이게 내리고, 끝나면 맨 위로 돌려 둔다 */
export function useGuideScroll(tab: TourTab, ref: RefObject<ScrollViewInstance | null>): void {
  useEffect(() => {
    scrollers.set(tab, ref);
    return () => { if (scrollers.get(tab) === ref) scrollers.delete(tab); };
  }, [tab, ref]);
}

/** 있으면 내리고 true */
export function scrollTab(tab: TourTab, y: number, animated: boolean): boolean {
  const v = scrollers.get(tab)?.current;
  v?.scrollTo({ y, animated });
  return !!v;
}
