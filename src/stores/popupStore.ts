/**
 * 지금 창(알림 · 확인 · 새 버전)이 떠 있는지(12/25) — 기기 안에서만, 저장하지 않는다.
 * 로그인하고 1~2초 뒤에 저절로 뜨는 창이 있다(생체 로그인 안내 · 대기자 명단 · 스토어 새 버전). 화면 둘러보기(AppTour)가 그 뒤에서
 * 시작하거나 혼자 넘어가면 창을 읽는 사이 앞 장이 지나가 버린다 — 떠 있는 동안은 시작하지 않고, 하던 중이면 시계를 멈춘다.
 *  · showAlert 는 전부 여기에 잡힌다(앱 안 창은 AlertHost, 시스템 창은 src/utils/alert.ts).
 *  · Modal 을 새로 그리면 usePopup(visible) 한 줄을 넣는다. 손으로 연 창 위에 저절로 뜨는 창(구독 안내)이 겹치지 않게(12/26).
 */
import { useEffect } from 'react';
import { create } from 'zustand';

const useStore = create<{ up: number; cover: boolean }>(() => ({ up: 0, cover: false }));

/** 창 하나가 떴다 — 돌려준 함수를 부르면 닫힌 것(두 번 불러도 한 번만 센다) */
export function popupUp(): () => void {
  let open = true;
  useStore.setState((s) => ({ up: s.up + 1 }));
  return () => {
    if (!open) return;
    open = false;
    useStore.setState((s) => ({ up: s.up - 1 }));
  };
}

export const anyPopup = (): boolean => useStore.getState().up > 0;
/** 내가 잡아 둔 자리(popupUp)를 빼고 다른 창이 떠 있나 */
export const otherPopup = (mine: boolean): boolean => useStore.getState().up > (mine ? 1 : 0);
export const useAnyPopup = (): boolean => useStore((s) => s.up > 0);

/** 내 창 말고 다른 창이 떠 있나 — 저절로 뜬 창이 스스로 물러날 때 본다(components/SubNudge.tsx) */
export const useOtherPopup = (mine: boolean): boolean => useStore((s) => s.up > (mine ? 1 : 0));

/** Modal 이 아니라 뿌리에 얹은 창(구독 안내)이 떠 있나. 안드로이드 톡백이 밑의 탭 화면을 읽지 않게 가린다(app/tabs/_layout.tsx) */
export const useCovered = (): boolean => useStore((s) => s.cover);
export function useCover(visible: boolean): void {
  useEffect(() => {
    if (!visible) return;
    useStore.setState({ cover: true });
    return () => useStore.setState({ cover: false });
  }, [visible]);
}

/** 직접 그린 창 — Modal 의 visible 을 그대로 넘긴다 */
export function usePopup(visible: boolean): void {
  useEffect(() => (visible ? popupUp() : undefined), [visible]);
}
