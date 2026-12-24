import { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, useThemeMode } from '../src/theme';

/**
 * 없는 주소로 들어왔을 때(옛 링크 · 잘못 적힌 링크) — 12/25 실제 유저 점검.
 * 이 파일이 없으면 영어 개발용 화면('Unmatched Route · Sitemap')이 그대로 보인다.
 * 알려 줄 것이 없으니 글도 버튼도 두지 않고 보던 화면으로 되돌린다. 보던 화면이 없으면 진입점으로 — 나머지는 _layout 의 가드가 정한다.
 */
export default function NotFound() {
  useThemeMode();
  const router = useRouter();
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
