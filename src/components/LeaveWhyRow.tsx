/** 구독 화면의 [해지 이유 알려 주기] — 해지가 끝난 사람에게만, 보내기 전까지만. 여기서 봤으면 오늘 탭의 창은 뜨지 않는다 */
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale, PRESS_SCALE } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { loadOnce, markOnce } from '../services/onceNote';
import { leaveAsk } from '../utils/onceNote';
import type { Subscription } from '../types';

export function LeaveWhyRow({ uid, sub }: { uid: string; sub: Subscription }) {
  useThemeMode();
  const router = useRouter();
  const [show, setShow] = useState(false);
  const { status, source, expiresAt } = sub;
  useFocusEffect(useCallback(() => {
    let live = true;
    void loadOnce(uid).then((saved) => {
      const tag = saved ? leaveAsk({ status, source, expiresAt }, saved, Date.now()) : null;
      if (live) setShow(!!tag);
      if (live && tag) void markOnce(uid, { left: tag });
    });
    return () => { live = false; };
  }, [uid, status, source, expiresAt]));
  if (!show) return null;
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.row} onPress={() => router.push('/leave-why')} accessibilityRole="button">
      <View style={{ flex: 1 }}>
        <Text style={s.title}>해지 이유 알려 주기</Text>
        <Text style={s.sub}>해지는 이미 끝났어요. 안 적으셔도 괜찮아요.</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.mid} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, minHeight: 60, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 11,
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
  },
  title: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 2 },
}));
