/**
 * 잠깐 하기로 한 루틴(2027-01-03) — "1월 10일까지는 홈트로 할게요" 라고 해서 바꾼 루틴이면, 기한과 전에 하던 루틴으로 돌아가는 길을 보인다.
 *  · 기한 안: 운동 탭에 한 줄
 *  · 기한이 지남: 오늘 · 운동 탭에 카드 [전 루틴으로] [계속 이대로]
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useCareDay } from '../hooks/useCareDay';
import { backNow, goBack, stayHere } from '../services/coachEditNow';
import { shortDay } from '../utils/restDays';
import { showAlert } from '../utils/alert';
import { t } from '../i18n';

export function BackPlan({ where }: { where: 'home' | 'plan' }) {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const plan = useAppStore((st) => st.plan);
  const day = useCareDay();
  const [busy, setBusy] = useState(false);
  const b = backNow(plan, day);
  if (!uid || !b || (where === 'home' && !b.over)) return null;
  const run = async (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await fn(); } finally { setBusy(false); } };
  if (!b.over) {
    return (
      <PressableScale style={s.line} disabled={busy} accessibilityRole="button"
        onPress={() => showAlert('전에 하던 루틴으로 돌아갈까요?', '지금 루틴은 지워져요.', [{ text: '취소', style: 'cancel' }, { text: '돌아가기', onPress: () => void run(() => goBack(uid)) }])}>
        <Text style={s.lineTxt}>{t('{d}까지 이 루틴으로 해요', { d: shortDay(b.until) })}</Text>
        <Text style={s.link}>전 루틴으로</Text>
      </PressableScale>
    );
  }
  return (
    <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">전에 하던 루틴으로 돌아갈까요?</Text>
      <Text style={s.sub}>{t('{d}까지 하기로 한 루틴이 끝났어요.', { d: shortDay(b.until) })}</Text>
      <View style={s.btns}>
        <PressableScale style={s.no} disabled={busy} onPress={() => void run(() => stayHere(uid))} accessibilityRole="button"><Text style={s.noTxt}>계속 이대로</Text></PressableScale>
        <PressableScale style={s.yes} disabled={busy} onPress={() => void run(() => goBack(uid))} accessibilityRole="button"><Text style={s.yesTxt}>전 루틴으로</Text></PressableScale>
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  lineTxt: { flexShrink: 1, fontSize: 13, color: colors.mid },
  link: { fontSize: 13, fontWeight: '700', color: colors.ink },
  card: { borderWidth: 1, borderColor: colors.line2, borderRadius: 16, backgroundColor: colors.panel, padding: 16, marginBottom: 12 },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 4 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 14 },
  no: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  noTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  yes: { flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  yesTxt: { fontSize: 14, fontWeight: '700', color: colors.bg },
}));
