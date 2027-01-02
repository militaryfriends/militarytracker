/**
 * 운동 탭의 한 번뿐인 안내 둘. 한꺼번에 보이지 않게 세트 안내가 먼저, 닫으면 다음에 기구 안내.
 *
 * ① 세트 수를 회원에게 맞췄다(2027-01-03) — 늘 3세트이던 종목이 어느 날 4세트가 되면 왜 그런지 모른다. 누르면 내 루틴 점검(부위별 목표)으로 간다.
 * ② 헬스장에 다니고 기구를 모두 있다고 둔 회원에게 '없는 기구를 뺄 수 있다'고 한 번 알린다(1/2).
 *   기구를 고르는 화면이 있는데도 "헬스장에 있는 기구만 골라 루틴이 만들어지면 좋겠다"는 의견이 왔다. 온보딩에서 '일반 헬스장'을 고른 사람은 그런 것이 있는지 모른다.
 *   눌러 보거나 ×를 누르면 이 폰에서는 다시 나오지 않는다. 그 뒤에는 운동 탭 아래 '헬스장 기구'와 설정 › 운동에 있다.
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
const TUNED = 'mt-tuned-card';

export function GearCard() {
  useThemeMode();
  const router = useRouter();
  const ask = useAppStore((s) => !!s.profile && s.profile.env === 'gym' && !isSmallGym(s.profile));
  const tuned = useAppStore((s) => !!s.plan?.days[0]?.tuned);
  const [show, setShow] = useState<'tuned' | 'gear' | null>(null);
  useEffect(() => {
    let live = true;
    // 못 읽으면 보이지 않는다 — 이미 닫았는지 모른다
    Promise.all([tuned ? AsyncStorage.getItem(TUNED) : '1', ask ? AsyncStorage.getItem(KEY) : '1'])
      .then(([a, b]) => { if (live) setShow(!a ? 'tuned' : !b ? 'gear' : null); }, () => {});
    return () => { live = false; };
  }, [ask, tuned]);
  if (!show) return null;
  const close = () => { AsyncStorage.setItem(show === 'tuned' ? TUNED : KEY, '1').catch(() => {}); setShow(null); };
  const [icon, title, sub, to] = show === 'tuned'
    ? ['options-outline', '세트 수를 내 목표에 맞췄어요', '경력 · 목표 · 기록에 따라 종목마다 달라요. 편집에서 바꾸면 그대로 지켜요', '/routine/check'] as const
    : ['barbell-outline', '헬스장에 없는 기구가 있나요?', '없는 기구를 빼 두면 할 수 있는 운동으로만 루틴을 짜요', '/profile/edit?at=equip'] as const;
  return (
    <View style={s.card}>
      <PressableScale scaleTo={PRESS_SCALE.card} style={s.main} accessibilityRole="button" onPress={() => { close(); router.push(to); }}>
        <Ionicons name={icon} size={20} color={colors.mid} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.sub}>{sub}</Text>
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
