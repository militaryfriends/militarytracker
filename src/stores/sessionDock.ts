/**
 * 운동 화면 잠깐 접어 두기(12/26 대표: "저장하고 끝내기 말고 잠깐 쉬는 건 안 되나 … 다른 탭을 보고 오고 싶을 수 있잖아").
 * 접어 두면 운동 화면(SessionPlayer)은 아래로 내려가 있고 — 타이머 · 진동 · 알림은 그대로 돈다 — 탭 바 위에 '운동 중' 한 줄(SessionMini)이 뜬다.
 * 어느 운동을 접었는지는 시작 시각으로 가린다: 그 운동이 끝나거나 새 운동을 시작하면 저절로 풀린다.
 * 기기에 저장하지 않는다 — 앱을 껐다 켜면 하던 운동 화면이 그대로 열린다.
 */
import { create } from 'zustand';
import { useAppStore } from './appStore';

interface Dock {
  /** 접어 둔 운동의 startedAt */
  of: number | null;
  /** 마지막으로 돌아온 시각(ms) */
  backAt: number;
}
export const useDock = create<Dock>(() => ({ of: null, backAt: 0 }));

/** 지금 하는 운동을 접는다 */
export function dockSession(): void {
  const s = useAppStore.getState().session;
  if (s) useDock.setState({ of: s.startedAt });
}
/** 하던 운동으로 돌아간다. 접어 둔 것이 없으면 아무 일도 없다 */
export function undockSession(): void {
  if (useDock.getState().of !== null) useDock.setState({ of: null, backAt: Date.now() });
}
/** 지금 하는 운동이 접혀 있는가(훅 밖에서) */
export function sessionDocked(): boolean {
  const s = useAppStore.getState().session;
  return !!s && useDock.getState().of === s.startedAt;
}
/** 지금 하는 운동이 접혀 있는가 */
export function useSessionDocked(): boolean {
  const at = useAppStore((s) => s.session?.startedAt ?? null);
  return useDock((d) => at !== null && d.of === at);
}
