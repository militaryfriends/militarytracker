/**
 * 첫 사용 안내 — 이 기기에서 무엇을 봤는지 · 화면 둘러보기(src/components/AppTour.tsx)가 켜졌는지 · 비출 자리.
 *  · 본 안내는 기기에 기억한다(AsyncStorage 'mt-guide-v1').
 *  · '건너뛰기'를 누르면 그 날은 안내를 더 띄우지 않는다(연달아 뜨면 괴롭다). 다음 날부터 화면마다 한 줄 팁(ScreenTip)이 뜬다.
 *  · 비출 자리: 화면이 const guideSpot = useGuideSpots(); … <View ref={guideSpot('id')} collapsable={false}> 로 달아 둔다.
 *    자리를 재는 건 비출 때마다(measureSpot) — 예전(12/16)엔 onLayout 때 재 둔 값을 써서 스크롤하면 낡았다.
 *  · 탭 화면은 두 벌 쌓일 수 있다(로그인을 다시 했을 때 · 루틴 화면에서 '/tabs/home' 으로 갈아탔을 때 …). 자리 · 스크롤은 벌마다 따로 적고
 *    (GuideScope), 둘러보기는 보이는 벌(layer) 하나에서만 돈다 — 가려진 벌이 '다른 탭이 열렸다'며 끝내 버리던 것(12/25 검수).
 */
import { createContext, useContext, useEffect, type RefObject } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { localDate } from '../services/workoutService';
import { spotBook, spotKey } from '../utils/spotBook';
import type { Box, TourTab } from '../utils/tour';

const KEY = 'mt-guide-v1';

export type GuideKey = 'home' | 'coach' | 'my' | 'firstWorkout';

interface GuideState {
  restored: boolean;
  seen: GuideKey[];
  /** 건너뛴 날(YYYY-MM-DD) — 그 날은 더 띄우지 않는다 */
  skipDay: string | null;
  /** 지금 그려져 있는 자리 — 열쇠는 spotKey(벌, id) */
  spots: Record<string, true>;
  /** 지금 보이는(다른 화면이 위에 있으면 마지막으로 보인) 탭 화면 벌 */
  layer: number;
  /** 화면 둘러보기 — 0 이면 꺼짐. 시작할 때마다 다른 수(처음부터 새로 그린다) */
  tour: number;
}

export const useGuideStore = create<GuideState>(() => ({ restored: false, seen: [], skipDay: null, spots: {}, layer: 0, tour: 0 }));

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

/** 오늘 탭의 둘러보기가 아직 남았나(화면 밖에서 묻는 것) */
export function tourWaits(): boolean {
  const s = useGuideStore.getState();
  return s.restored && !s.seen.includes('home') && s.skipDay !== localDate(new Date());
}

function see(keys: GuideKey[], skipDay?: string): void {
  const s = useGuideStore.getState();
  const seen = [...s.seen, ...keys.filter((k) => !s.seen.includes(k))];
  useGuideStore.setState({ seen, skipDay: skipDay ?? s.skipDay });
  save();
}

export const markGuide = (key: GuideKey): void => see([key]);

/** 막 가입을 마친 사람 : 이 폰에서 예전에 다른 계정으로 봤더라도 처음부터 안내한다(12/31 대표 '무료로 시작하는 사람들도 앱 가이드가 떠야') */
export function guideForNew(): void {
  useGuideStore.setState({ seen: [], skipDay: null });
  save();
}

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

/** 탭 화면 벌 번호 — 탭 레이아웃(app/tabs/_layout.tsx)이 벌마다 하나씩 준다 */
export const GuideScope = createContext(0);
let scopes = 0;
export const newGuideScope = (): number => { scopes += 1; return scopes; };

/** 이 벌이 지금 보인다 */
export function setGuideLayer(scope: number): void {
  if (useGuideStore.getState().layer !== scope) useGuideStore.setState({ layer: scope });
}

const book = spotBook<ViewInstance>((key, on) => {
  const { spots } = useGuideStore.getState();
  if (!!spots[key] === on) return;
  const next = { ...spots };
  if (on) next[key] = true;
  else delete next[key];
  useGuideStore.setState({ spots: next });
});

/** 비출 자리 달기 — const guideSpot = useGuideSpots(); <View ref={guideSpot('id')} collapsable={false}> */
export function useGuideSpots() {
  const scope = useContext(GuideScope);
  return (id: string) => book.ref(scope, id);
}

/** 자리 재기(창 기준). 아직 자리가 안 잡혔으면 null */
export function measureView(v: Pick<ViewInstance, 'measureInWindow'> | null | undefined): Promise<Box | null> {
  return new Promise((ok) => {
    if (!v) { ok(null); return; }
    const tm = setTimeout(() => ok(null), 300);
    v.measureInWindow((x, y, w, h) => {
      clearTimeout(tm);
      ok(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });
}
export const measureSpot = (scope: number, id: string): Promise<Box | null> => measureView(book.get(scope, id));

const scrollers = new Map<string, RefObject<ScrollViewInstance | null>>();

/** 탭 화면의 세로 스크롤 — 둘러보기가 대상이 보이게 내리고, 끝나면 맨 위로 돌려 둔다 */
export function useGuideScroll(tab: TourTab, ref: RefObject<ScrollViewInstance | null>): void {
  const key = spotKey(useContext(GuideScope), tab);
  useEffect(() => {
    scrollers.set(key, ref);
    return () => { if (scrollers.get(key) === ref) scrollers.delete(key); };
  }, [key, ref]);
}

/** 내려가는 부분의 자리(위에 붙어 있는 제목 줄 아래부터). 그런 화면이 아니면 null */
export const measurePage = (scope: number, tab: TourTab): Promise<Box | null> => measureView(scrollers.get(spotKey(scope, tab))?.current);

/** 있으면 내리고 true */
export function scrollTab(scope: number, tab: TourTab, y: number, animated: boolean): boolean {
  const v = scrollers.get(spotKey(scope, tab))?.current;
  v?.scrollTo({ y, animated });
  return !!v;
}
