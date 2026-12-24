/**
 * 적던 것 · 담은 것이 있는데 뒤로 가면 한 번 묻는다(12/25) — 뒤로 버튼 · 안드로이드 뒤로 가기 · 아이폰 밀어서 뒤로 모두.
 * 돌려받은 함수를 부르면 그 뒤로는 묻지 않는다(저장을 끝내고 화면을 닫을 때).
 */
import { useRef } from 'react';
import { usePreventRemove } from 'expo-router';
import { showAlert } from '../utils/alert';
import { useAuthStore } from '../stores/authStore';

export function useLeaveGuard(dirty: boolean, ask: { title: string; message: string; stay: string }): () => void {
  const free = useRef(false);
  const release = usePreventRemove(dirty, ({ repeat }) => {
    // 저장을 끝냈거나 로그인이 풀려 화면이 치워질 때는 막지 않는다
    if (free.current || !useAuthStore.getState().user) { repeat(); return; }
    showAlert(ask.title, ask.message, [
      { text: ask.stay, style: 'cancel' },
      { text: '버리기', style: 'destructive', onPress: () => { free.current = true; repeat(); } },
    ]);
  });
  return () => { free.current = true; release(); };
}
