/**
 * 상태 표시줄 글자색을 지금 모드에 맞춘다 — 테마 화면(둘러보기 · 루틴 · 종목 · 출처)이 늘 다크인 화면(기능 슬라이드 · 로그인) 위에 쌓일 때 쓴다.
 * expo-status-bar 는 마지막에 붙은 것이 이긴다: 아래에 살아 있는 기능 슬라이드의 `style="light"` 가 계속 이겨
 * 라이트 모드 둘러보기에서 시계 · 배터리가 흰 글자로 안 보였다(12/22 실기기 r01pre S3-1). 이 화면이 닫히면 아래 화면 값으로 돌아간다.
 */
import { StatusBar } from 'expo-status-bar';
import { useThemeMode } from '../theme';

export function ThemeStatusBar() {
  const mode = useThemeMode();
  return <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />;
}
