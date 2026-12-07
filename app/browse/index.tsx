/**
 * 가입 없이 둘러보기 (2026-12-07, Apple 5.1.1(v) — 계정과 상관없는 기능은 가입 없이 열려야 한다).
 * 운동 루틴(/routine) · 종목과 자세(/browse/form) · 계산 근거(/sources) 는 로그인 없이 본다.
 * 내 몸 계산 · 기록 저장 · AI 코치 · 식단처럼 내 정보가 필요한 기능은 가입 뒤에.
 * 라우팅 가드(app/_layout.tsx PUBLIC_ROOTS)가 이 화면들만 로그인 없이 통과시킨다.
 */
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, Body, PrimaryBtn, useSafeBack } from '../../src/components/ui';
import { PressableScale, PRESS_SCALE } from '../../src/ui';
import { useAuthStore } from '../../src/stores/authStore';

type Icon = keyof typeof Ionicons.glyphMap;
const ITEMS: { title: string; sub: string; icon: Icon; to: string }[] = [
  { title: '운동 루틴', sub: '분할 루틴 · 부위 집중 · 유산소 루틴과 종목 구성', icon: 'barbell-outline', to: '/routine' },
  { title: '종목과 자세', sub: '종목별 영상 · 자주 하는 실수와 교정 포인트', icon: 'body-outline', to: '/browse/form' },
  { title: '계산 근거 · 출처', sub: '칼로리 · 단백질 · 체지방 계산에 쓰는 식과 연구', icon: 'document-text-outline', to: '/sources' },
];

export default function BrowseScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/auth/login');
  const user = useAuthStore((st) => st.user);

  return (
    <Screen>
      <TopBar title="둘러보기" onBack={goBack} />
      <Body>
        <Text style={s.lead}>가입하지 않아도 운동 루틴과 종목별 자세 가이드를 볼 수 있어요.</Text>
        {ITEMS.map((it) => (
          <PressableScale key={it.to} scaleTo={PRESS_SCALE.card} style={s.row} onPress={() => router.push(it.to as never)} accessibilityRole="button">
            <Ionicons name={it.icon} size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{it.title}</Text>
              <Text style={s.sub}>{it.sub}</Text>
            </View>
            <Text style={s.chev}>›</Text>
          </PressableScale>
        ))}

        {user ? null : (
          <View style={s.join}>
            <Text style={s.joinTxt}>내 몸 계산 · 운동 기록 · 식단 · AI 코치는 내 정보로 계산하고 저장해서 계정이 필요해요.</Text>
            <PrimaryBtn label="가입하고 시작하기" onPress={() => router.push('/auth/signup')} />
            <PressableScale onPress={() => router.replace('/auth/login')} hitSlop={8} style={s.loginWrap} accessibilityRole="button">
              <Text style={s.login}>이미 계정이 있어요 · 로그인</Text>
            </PressableScale>
          </View>
        )}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 14, lineHeight: 21, color: colors.mid, marginBottom: 16 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: colors.panel, borderRadius: 20, borderWidth: 1, borderColor: colors.line,
    paddingHorizontal: 16, paddingVertical: 16, marginBottom: 10,
  },
  title: { fontSize: 15.5, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12.5, color: colors.muted, marginTop: 3, lineHeight: 18 },
  chev: { fontSize: 22, color: colors.muted },
  join: { marginTop: 18 },
  joinTxt: { fontSize: 12.5, lineHeight: 19, color: colors.muted, marginBottom: 12 },
  loginWrap: { alignSelf: 'center', paddingVertical: 12 },
  login: { fontSize: 13.5, color: colors.ink, fontWeight: '600' },
}));
