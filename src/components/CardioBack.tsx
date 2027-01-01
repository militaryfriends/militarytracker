/**
 * 하던 유산소(2027-01-01 대표 "타면서 유튜브 봤는데 30분 25분에 끊겨 있네") : 타이머를 켠 채 앱이 꺼지거나 다시 켜지면 오늘 탭으로 나온다.
 * 시간은 남아 있는데 그 유산소 화면을 다시 열어야만 알 수 있었다. 여기서 한 번에 이어 간다. 여섯 시간이 지나면 저절로 사라진다(utils/cardioHold.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { cardioById, cardioTitle } from '../data/cardio';
import { useAuthStore } from '../stores/authStore';
import { heldKey, heldNow } from '../utils/cardioHold';
import { showAlert } from '../utils/alert';
import { t, tr } from '../i18n';

export function CardioBack() {
  useThemeMode();
  const router = useRouter();
  const key = heldKey(useAuthStore((s) => s.user?.uid));
  const [raw, setRaw] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const read = useCallback(() => { AsyncStorage.getItem(key).then((v) => { setRaw(v); setNow(Date.now()); }).catch(() => {}); }, [key]);
  useFocusEffect(read);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') read(); });
    return () => sub.remove();
  }, [read]);
  const h = heldNow(raw, now);
  const c = h ? cardioById(h.id) : undefined;
  useEffect(() => {
    if (!h) return;
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, [!h]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!h || !c) return null;
  const drop = () => showAlert('하던 유산소를 지울까요?', '기록하지 않고 지워요.', [
    { text: '취소', style: 'cancel' },
    { text: '지우기', style: 'destructive', onPress: () => { setRaw(null); AsyncStorage.removeItem(key).catch(() => {}); } },
  ]);
  return (
    <View style={s.box}>
      <PressableScale style={{ flex: 1 }} onPress={() => router.push(`/routine/cardio/${h.id}?go=1` as never)} accessibilityRole="button">
        <Text style={s.title}>하던 유산소가 있어요</Text>
        <Text noTr style={s.sub}>{h.full ? t('{name} · {n}분을 다 채웠어요. 기록하기 ›', { name: tr(cardioTitle(c)), n: h.min }) : t('{name} · {n}분 했어요. 이어서 하기 ›', { name: tr(cardioTitle(c)), n: h.min })}</Text>
      </PressableScale>
      <PressableScale hitSlop={12} onPress={drop} accessibilityRole="button" accessibilityLabel={t('지우기')}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.ink, borderRadius: 16,
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 14,
  },
  title: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 13, color: colors.mid, marginTop: 4, lineHeight: 18 },
}));
