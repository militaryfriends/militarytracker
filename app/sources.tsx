/**
 * 계산 근거 · 출처 (2026-12-07, Apple 1.4.1) — 로그인 없이도 열린다(라우팅 가드 PUBLIC_ROOTS).
 * 내용은 src/data/sources.ts 한 곳.
 */
import { Linking, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { Screen, TopBar, Body, useSafeBack } from '../src/components/ui';
import { PressableScale, PRESS_SCALE } from '../src/ui';
import { SOURCES } from '../src/data/sources';
import { t, tr } from '../src/i18n';
import { ThemeStatusBar } from '../src/components/ThemeStatusBar';

export default function SourcesScreen() {
  useThemeMode();
  const goBack = useSafeBack();
  return (
    <Screen>
      {/* 둘러보기에서 열면 늘 다크인 기능 슬라이드 위에 쌓인다 — 상태 표시줄은 이 모드를 따른다(r01pre S3-1) */}
      <ThemeStatusBar />
      <TopBar title="계산 근거 · 출처" onBack={goBack} />
      <Body>
        <Text style={s.lead}>
          앱의 칼로리 · 단백질 · 체지방 · 예상 변화는 아래 공개된 식과 연구를 바탕으로 계산합니다. 사람마다 실제 결과는 다를 수 있고, 의학적 진단이나 치료를 대신하지 않습니다.
        </Text>
        {SOURCES.map((it) => (
          <View key={it.what} style={s.card}>
            <Text style={s.what} accessibilityRole="header">{it.what}</Text>
            <Text style={s.how}>{it.how}</Text>
            {it.refs.map((r) => (
              <PressableScale
                key={r.url}
                scaleTo={PRESS_SCALE.card}
                style={s.ref}
                onPress={() => { Linking.openURL(r.url).catch(() => {}); }}
                accessibilityRole="link"
                accessibilityLabel={t('출처 열기: {cite}', { cite: tr(r.cite) })}
              >
                <Text style={s.cite}>{r.cite}</Text>
                <Text style={s.url} numberOfLines={1}>{r.url.replace(/^https:\/\//, '')}</Text>
              </PressableScale>
            ))}
          </View>
        ))}
        <Text style={s.foot}>통증 · 부상 · 질환이 있거나 임신 중이면 시작 전에 의료 전문가와 상의하세요.</Text>
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 13.5, lineHeight: 21, color: colors.mid, marginBottom: 18 },
  card: {
    backgroundColor: colors.panel, borderRadius: 20, borderWidth: 1, borderColor: colors.line,
    padding: 16, marginBottom: 12,
  },
  what: { fontSize: 15, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  how: { fontSize: 13, lineHeight: 20, color: colors.mid, marginBottom: 10 },
  ref: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line2,
    paddingVertical: 10,
  },
  cite: { fontSize: 12.5, lineHeight: 18, color: colors.ink },
  url: { fontSize: 11.5, color: colors.muted, marginTop: 3, textDecorationLine: 'underline' },
  foot: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 8, marginBottom: 40 },
}));
