/**
 * 코치 식단 카드 맨 아래 [식단에 담기](12/28) — 누르면 오늘 그 끼니에 기록되고, 그 자리가 '점심에 담았어요 · 되돌리기'로 바뀐다.
 * 코치가 스스로 기록하는 일은 없다. 식단 탭에서 그 기록을 지우면 버튼이 돌아온다.
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, haptic } from '../ui';
import { saySorry } from '../utils/sorry';
import type { SorryKey } from '../data/sorry';
import { useAuthStore } from '../stores/authStore';
import { useAppStore } from '../stores/appStore';
import { mealOfNow, saveMeal } from '../services/mealService';
import { queueMealSave, removeMealEverywhere } from '../services/mealSync';
import { coachMealItems, coachMealSlot } from '../utils/coachMealLog';
import type { CoachMessage } from '../services/aiService';
import { t, tr } from '../i18n';

export function CoachMealLog({ msg }: { msg: CoachMessage }) {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid);
  const rec = useAppStore((st) => (msg.logged ? st.meals.find((m) => m.createdAt === msg.logged && m.userId === uid) : undefined));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const items = coachMealItems(msg.meal?.items ?? []);
  if (!uid || !msg.meal || !items.length) return null;

  async function run(fn: () => Promise<void>, fail: SorryKey) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await fn(); } catch {
      haptic.error();
      saySorry(fail);
    } finally { lock.current = false; setBusy(false); }
  }
  const add = () => run(async () => {
    const { record, queued } = await saveMeal(uid, coachMealSlot(msg.meal!.t, mealOfNow()), items, 'manual');
    const st = useAppStore.getState();
    // 저장하는 사이 계정이 바뀌었으면 이 기기 목록에는 넣지 않는다
    if (useAuthStore.getState().user?.uid !== uid) return;
    st.addMeal(record);
    st.markCoachMeal(msg, record.createdAt);
    haptic.success();
    if (queued) queueMealSave(record);
  }, 'coachMeal');
  const undo = () => run(async () => { if (rec) await removeMealEverywhere(rec); }, 'undo');

  if (rec) {
    return (
      <View style={s.done}>
        <PressableScale haptic="select" hitSlop={10} style={s.go} onPress={() => router.push('/tabs/diet')} accessibilityRole="link">
          <Text style={s.goTxt}>{t('{sl}에 담았어요', { sl: tr(rec.t) })} ›</Text>
        </PressableScale>
        <PressableScale hitSlop={10} onPress={undo} disabled={busy} accessibilityRole="button">
          <Text style={s.undo}>되돌리기</Text>
        </PressableScale>
      </View>
    );
  }
  return (
    <PressableScale style={s.btn} onPress={add} disabled={busy} accessibilityRole="button">
      <Text style={[s.btnTxt, busy && { opacity: 0 }]}>식단에 담기</Text>
      {busy ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.bg} /> : null}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  btn: { minHeight: 44, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnTxt: { fontSize: 14, fontWeight: '700', color: colors.bg },
  done: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  go: { flexShrink: 1 },
  goTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
