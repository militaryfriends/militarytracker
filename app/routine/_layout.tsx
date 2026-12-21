import { Stack } from 'expo-router';
import { colors, useThemeMode } from '../../src/theme';
import { ThemeStatusBar } from '../../src/components/ThemeStatusBar';

export default function RoutineLayout() {
  useThemeMode();
  return (
    <>
      {/* 늘 다크인 기능 슬라이드 위에 쌓여도 상태 표시줄은 이 모드를 따른다(r01pre S3-1) */}
      <ThemeStatusBar />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
      />
    </>
  );
}
