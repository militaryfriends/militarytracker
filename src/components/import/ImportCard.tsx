/**
 * 오늘 탭 맨 아래 — 기록이 거의 없는 회원에게 '다른 앱에서 쓰던 기록'을 옮겨 올 수 있다고 한 줄로 알린다(2027-01-02).
 * 눌러 보거나 ×를 누르면 이 폰에서는 다시 나오지 않는다. 그 뒤에는 내 기록 맨 아래와 설정 › 연결에 있다.
 * 보이지 않을 때는 children(위젯 안내)이 그 자리를 쓴다 — 안내가 두 장 겹치지 않게.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Text } from '../Text';
import { PressableScale, PRESS_SCALE } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { useAuthStore } from '../../stores/authStore';
import { t } from '../../i18n';

const KEY = 'mt-import-card';
/** 이만큼까지는 새로 온 사람으로 본다 */
const FEW = 3;

export function ImportCard({ logs, children }: { logs: number; children?: ReactNode }) {
  useThemeMode();
  const router = useRouter();
  const total = useAuthStore((x) => (x.user ? Math.max(x.user.stats?.totalLogs ?? 0, logs) : null));
  const few = total !== null && total <= FEW;
  const [show, setShow] = useState<boolean | null>(null);
  useEffect(() => {
    if (!few) { setShow(false); return; }
    let live = true;
    // 못 읽으면 보이지 않는다 — 이미 닫았는지 모른다
    AsyncStorage.getItem(KEY).then((v) => { if (live) setShow(!v); }, () => { if (live) setShow(false); });
    return () => { live = false; };
  }, [few]);
  if (show === null) return null;
  if (!show) return <>{children}</>;
  const close = () => { setShow(false); AsyncStorage.setItem(KEY, '1').catch(() => {}); };
  return (
    <View style={s.card}>
      <PressableScale scaleTo={PRESS_SCALE.card} style={s.main} accessibilityRole="button" onPress={() => { close(); router.push('/history/import' as never); }}>
        <Ionicons name="download-outline" size={20} color={colors.mid} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>다른 앱에서 쓰던 기록이 있나요?</Text>
          <Text style={s.sub}>플랜핏 · 번핏 · 메모장의 운동 기록을 옮겨 올 수 있어요</Text>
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
