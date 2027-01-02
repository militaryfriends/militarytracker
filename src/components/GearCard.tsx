/**
 * 운동 탭 — 헬스장에 다니고 기구를 모두 있다고 둔 회원에게 '없는 기구를 뺄 수 있다'고 한 번 알린다(1/2).
 * 기구를 고르는 화면이 있는데도 "헬스장에 있는 기구만 골라 루틴이 만들어지면 좋겠다"는 의견이 왔다. 온보딩에서 '일반 헬스장'을 고른 사람은 그런 것이 있는지 모른다.
 * 눌러 보거나 ×를 누르면 이 폰에서는 다시 나오지 않는다. 그 뒤에는 운동 탭 아래 '헬스장 기구'와 설정 › 운동에 있다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { PressableScale, PRESS_SCALE } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useAppStore } from '../stores/appStore';
import { isSmallGym } from '../data/equipment';
import { t } from '../i18n';

const KEY = 'mt-gear-card';

export function GearCard() {
  useThemeMode();
  const router = useRouter();
  const ask = useAppStore((s) => !!s.profile && s.profile.env === 'gym' && !isSmallGym(s.profile));
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!ask) { setShow(false); return; }
    let live = true;
    // 못 읽으면 보이지 않는다 — 이미 닫았는지 모른다
    AsyncStorage.getItem(KEY).then((v) => { if (live) setShow(!v); }, () => {});
    return () => { live = false; };
  }, [ask]);
  if (!show) return null;
  const close = () => { setShow(false); AsyncStorage.setItem(KEY, '1').catch(() => {}); };
  return (
    <View style={s.card}>
      <PressableScale scaleTo={PRESS_SCALE.card} style={s.main} accessibilityRole="button" onPress={() => { close(); router.push('/profile/edit?at=equip'); }}>
        <Ionicons name="barbell-outline" size={20} color={colors.mid} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>헬스장에 없는 기구가 있나요?</Text>
          <Text style={s.sub}>없는 기구를 빼 두면 할 수 있는 운동으로만 루틴을 짜요</Text>
        </View>
      </PressableScale>
      <PressableScale style={s.x} onPress={close} accessibilityRole="button" accessibilityLabel={t('닫기')} hitSlop={6}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panel, borderRadius: 18, borderWidth: 1, borderColor: colors.line, marginBottom: 10, paddingLeft: 14, paddingRight: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 2 },
  x: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
