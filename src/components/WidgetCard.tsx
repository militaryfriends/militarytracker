/**
 * 오늘 탭 맨 아래 — '홈 화면에서 바로 보기'(2027-01-01). 위젯이 든 앱에서 첫 운동을 끝낸 사람에게 한 줄로 알린다.
 * 눌러 보거나 ×를 누르면 이 폰에서는 다시 나오지 않는다. 언제든 설정 › 화면에서 다시 볼 수 있다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { PressableScale, PRESS_SCALE } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { hasHomeWidget } from '../services/homeWidget';
import { t } from '../i18n';

const KEY = 'mt-widget-card';

export function WidgetCard({ worked }: { worked: boolean }) {
  useThemeMode();
  const router = useRouter();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!worked || !hasHomeWidget()) return;
    let live = true;
    // 못 읽으면 보이지 않는다 — 이미 닫았는지 모른다
    AsyncStorage.getItem(KEY).then((v) => { if (live) setShow(!v); }, () => {});
    return () => { live = false; };
  }, [worked]);
  if (!show) return null;
  const close = () => { setShow(false); AsyncStorage.setItem(KEY, '1').catch(() => {}); };
  return (
    <View style={s.card}>
      <PressableScale scaleTo={PRESS_SCALE.card} style={s.main} accessibilityRole="button"
        onPress={() => { close(); router.push('/profile/widget' as never); }}>
        <Ionicons name="apps-outline" size={20} color={colors.mid} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>홈 화면에서 바로 보기</Text>
          <Text style={s.sub}>위젯을 넣으면 앱을 열지 않아도 오늘 운동이 보여요</Text>
        </View>
      </PressableScale>
      <PressableScale style={s.x} onPress={close} accessibilityRole="button" accessibilityLabel={t('닫기')} hitSlop={6}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panel, borderRadius: 22,
    borderWidth: 1, borderColor: colors.line, marginTop: 12, paddingLeft: 16, paddingRight: 6,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 2 },
  x: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
