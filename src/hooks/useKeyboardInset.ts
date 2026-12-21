/**
 * 안드로이드 키보드 높이 — 입력칸을 키보드 위로 올리는 데 쓴다.
 *
 * Expo SDK 58(RN 0.88)부터 안드로이드는 edge-to-edge 가 강제라, 키보드가 떠도 창이 줄어들지 않는다(adjustResize 가 먹지 않음).
 * 그래서 `KeyboardAvoidingView behavior={undefined}` 로 두던 화면은 입력칸이 키보드 뒤에 그대로 남는다(2026-11-13 코치 화면 버그).
 * RN 0.88 안드로이드의 키보드 이벤트 높이는 `ime 아래 여백 − 시스템 바 아래 여백`이다(ReactRootView.checkForKeyboardEvents) — 내비게이션 바만큼 빠져 있다.
 * 화면 맨 아래까지 그리는 레이아웃(edge-to-edge)에서는 그만큼 덜 올라가 입력칸이 키보드 윗줄(삼성 키보드 툴바 줄)에 가렸다(12/21 실기기).
 * 그래서 내비게이션 바 높이(안전 영역 아래)를 더해 '키보드 윗면 ~ 화면 맨 아래' 거리를 돌려준다.
 * iOS · 웹은 0 — iOS 는 KeyboardAvoidingView(padding)가 맡는다. 네이티브 모듈이 없어 코드 푸시로 보낼 수 있다.
 */
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useKeyboardInset(): number {
  const [h, setH] = useState(0);
  const navBar = useSafeAreaInsets().bottom;
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setH(Math.max(0, e.endCoordinates?.height ?? 0)));
    const hide = Keyboard.addListener('keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h > 0 ? h + navBar : 0;
}

/** 키보드가 떠 있는지(모든 플랫폼) — 떠 있는 탭을 숨기고 입력칸 아래 여백을 없애는 데 쓴다 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}
