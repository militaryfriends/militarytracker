/**
 * 앱 잠금 가림막이 떠 있는지(12/21 7회차 A · 시14) — 기기 안에서만, 저장하지 않는다.
 * 가림막(BioGate.native.tsx)은 루트의 일반 View 라 RN `Modal`(별점 질문 · 운동 탭 종목 추가 · 첫 안내)은 그 위에 따로 떠서
 * 잠금 화면 위로 내용이 보이고 눌렸다. 그런 Modal 은 `visible={… && !locked}` 로 잠금 동안 숨긴다(풀리면 다시 뜬다).
 * 웹(BioGate.tsx)은 잠금이 없어 늘 false.
 */
import { create } from 'zustand';

export const useLockStore = create<{ locked: boolean }>(() => ({ locked: false }));

export const setAppLocked = (locked: boolean) => {
  if (useLockStore.getState().locked !== locked) useLockStore.setState({ locked });
};

/** 잠금 가림막이 떠 있으면 true — Modal 의 visible 에 섞어 쓴다 */
export const useAppLocked = () => useLockStore((s) => s.locked);
