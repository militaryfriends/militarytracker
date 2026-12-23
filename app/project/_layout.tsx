/**
 * 내 변화 프로젝트 — 분석(O6) · 비교(O7) · 프로젝트 제안(O8) · 시작 · 진행/체크인 · 다시 분석.
 * 온보딩 중에도, 끝난 뒤(홈 카드)에도 같은 화면을 연다 — 라우팅 가드가 /project 는 둘 다 허용한다.
 */
import { Stack } from 'expo-router';
import { colors, useThemeMode } from '../../src/theme';

export default function ProjectLayout() {
  useThemeMode();
  return (
    // 이 묶음은 전부 '밀어서 뒤로'를 끈다(12/23) — 3D 몸 · 막대를 가로로 끌다 걸린다. 바깥 스택(app/_layout 의 project)도 같이 껐다
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, contentStyle: { backgroundColor: colors.bg } }}>
      {/* 분석 · 시작 로딩 중에는 뒤로 갈 수 없다 (명세 O6) */}
      <Stack.Screen name="analysis" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="start" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="compare" options={{ animation: 'fade' }} />
      {/* 내 몸 맞추기 — 막대 · 3D 몸을 가로로 끌다 iOS 밀어서 뒤로 가기에 걸려 나가지던 문제(12/5).
          JS 터치(PanResponder)로는 네이티브 뒤로 가기 제스처를 못 막는다 → 이 화면은 제스처를 끄고 위 '뒤로'로만 나간다
          (저장 안 한 채 나갈 때 묻는 확인도 그래야 거친다). 사진 맞추기도 단계가 있는 흐름이라 같게 */}
      <Stack.Screen name="fit" options={{ gestureEnabled: false }} />
      <Stack.Screen name="photo-fit" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
