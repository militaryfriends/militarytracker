/**
 * 첫 진입 가이드(12/16, 필라이즈 벤치마크 5절) — 어떤 안내를 이 기기에서 봤는지 · 안내 대상의 화면 위치.
 *  · 본 안내는 기기에 기억한다(AsyncStorage 'mt-guide-v1'). 설정 › 화면 › '안내 다시 보기'가 지운다.
 *  · '건너뛰기'를 누르면 그 날은 안내를 더 띄우지 않는다(연달아 뜨면 괴롭다).
 *  · 대상 위치: 화면이 useGuideTarget(id) 로 자리를 알려 주면(measureInWindow) 겹 안내(CoachMarks)가 그 자리를 밝힌다.
 */
import { useCallback, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { localDate } from '../services/workoutService';

const KEY = 'mt-guide-v1';

export type GuideKey = 'home' | 'diet' | 'coach' | 'my' | 'session' | 'project' | 'firstWorkout';
export type Rect = { x: number; y: number; w: number; h: number };

interface GuideState {
  restored: boolean;
  seen: GuideKey[];
  /** 건너뛴 날(YYYY-MM-DD) — 그 날은 더 띄우지 않는다 */
  skipDay: string | null;
  targets: Record<string, Rect>;
}

export const useGuideStore = create<GuideState>(() => ({ restored: false, seen: [], skipDay: null, targets: {} }));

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

/** 이 안내를 지금 띄울지 */
export function useGuideDue(key: GuideKey): boolean {
  return useGuideStore((s) => s.restored && !s.seen.includes(key) && s.skipDay !== localDate(new Date()));
}

export function markGuide(key: GuideKey): void {
  const s = useGuideStore.getState();
  if (s.seen.includes(key)) return;
  useGuideStore.setState({ seen: [...s.seen, key] });
  save();
}

/** 건너뛰기 — 이 안내는 본 것으로, 오늘은 다른 안내도 띄우지 않는다 */
export function skipGuides(key: GuideKey): void {
  const s = useGuideStore.getState();
  useGuideStore.setState({ seen: s.seen.includes(key) ? s.seen : [...s.seen, key], skipDay: localDate(new Date()) });
  save();
}

/** 설정 › 안내 다시 보기 */
export function resetGuides(): void {
  useGuideStore.setState({ seen: [], skipDay: null });
  save();
}

/** 안내 대상이 자기 자리를 알린다 — <View ref={ref} onLayout={onLayout}> */
export function useGuideTarget(id: string) {
  const ref = useRef<ViewInstance>(null);
  const onLayout = useCallback(() => {
    // 레이아웃이 끝난 다음 프레임에 잰다(스크롤 · 탭 전환 중의 값을 피한다)
    requestAnimationFrame(() => {
      ref.current?.measureInWindow((x, y, w, h) => {
        if (!(w > 0 && h > 0)) return;
        const prev = useGuideStore.getState().targets[id];
        if (prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h) return;
        useGuideStore.setState((s) => ({ targets: { ...s.targets, [id]: { x, y, w, h } } }));
      });
    });
  }, [id]);
  return { ref, onLayout };
}
