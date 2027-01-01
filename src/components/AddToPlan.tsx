/**
 * 종목 화면 '내 플랜에 넣기'(12/28) — 종목을 구경하다 마음에 들어도 넣으려면 운동 탭에서 이름을 다시 찾아야 했다.
 * 누르면 내 루틴의 날들이 펴지고, 날을 누르면 그날 끝에 들어간다. 바로 되돌릴 수 있다.
 * 이미 내 루틴에 있는 종목(운동 탭에서 들어온 경우가 대부분)이면 아무것도 보이지 않는다.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { GhostBtn } from './ui';
import { PressableScale, haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { showAlert } from '../utils/alert';
import { saySorry } from '../utils/sorry';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { commitPlan } from '../services/sync';
import { addExercise, removeExercise, MAX_DAY_EX } from '../utils/planAddons';
import { addedWords } from '../utils/dayWords';
import { isCardioId } from '../data/cardio';
import { addCardio, cardioDayOf, removeCardio } from '../utils/cardioDay';
import { useCardioRec } from '../hooks/useCardio';
import type { Plan } from '../types';
import { t } from '../i18n';

export function AddToPlan({ exId }: { exId: string }) {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((s) => s.user?.uid);
  const plan = useAppStore((s) => s.plan);
  const [open, setOpen] = useState(false);
  /** 방금 넣은 날 */
  const [put, setPut] = useState<number | null>(null);
  // 유산소도 같은 단추로 넣는다(2027-01-01) — 종목 목록이 아니라 그날의 유산소 칸에
  const rec = useCardioRec();
  const cardio = isCardioId(exId);
  const has = (i: number): boolean => (cardio ? cardioDayOf(plan, i, rec).some((x) => x.id === exId) : !!plan?.days[i]?.ids.includes(exId));
  if (!uid || !plan?.days.length) return null;

  const save = (fn: (p: Plan) => Plan) => {
    void commitPlan(uid, fn).then((r) => {
      if (r === 'rejected') saySorry('plan');
    });
  };
  const add = (i: number) => {
    if (!cardio && plan.days[i].ids.length >= MAX_DAY_EX) { showAlert('종목 추가', t('하루 루틴에 종목은 {v}개까지 넣을 수 있어요.', { v: MAX_DAY_EX })); return; }
    save((p) => (cardio ? addCardio(p, i, exId, rec) : addExercise(p, i, exId)));
    haptic.success();
    setOpen(false);
    setPut(i);
  };

  if (put !== null && has(put)) {
    return (
      <View style={s.done}>
        <PressableScale haptic="select" hitSlop={10} style={s.go} onPress={() => router.navigate(`/tabs/plan?day=${put}`)} accessibilityRole="link">
          <Text style={s.goTxt}>{addedWords(plan.days[put].name)} ›</Text>
        </PressableScale>
        <PressableScale hitSlop={10} accessibilityRole="button"
          onPress={() => { save((p) => (cardio ? removeCardio(p, put, exId, rec) : removeExercise(p, put, p.days[put]?.ids.indexOf(exId) ?? -1))); setPut(null); }}>
          <Text style={s.undo}>되돌리기</Text>
        </PressableScale>
      </View>
    );
  }
  if (plan.days.some((_, i) => has(i))) return null;
  if (!open) return <GhostBtn label="내 플랜에 넣기" onPress={() => setOpen(true)} style={s.btn} />;
  return (
    <View style={s.box}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">어느 날에 넣을까요?</Text>
        <PressableScale hitSlop={12} onPress={() => setOpen(false)} accessibilityRole="button">
          <Text style={s.undo}>취소</Text>
        </PressableScale>
      </View>
      {plan.days.map((d, i) => (
        <PressableScale key={`${d.id}-${i}`} style={[s.day, i ? s.line : null]} onPress={() => add(i)} accessibilityRole="button">
          <Text style={s.dayName}>{d.name}</Text>
          <Text style={s.daySub} numberOfLines={1}>{t('{focus} · {length}종목', { focus: d.focus, length: d.ids.length })}</Text>
        </PressableScale>
      ))}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  btn: { marginTop: 10 },
  box: { marginTop: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel, paddingHorizontal: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46 },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  dayName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  daySub: { flex: 1, fontSize: 11.5, color: colors.muted, textAlign: 'right' },
  done: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 10, paddingHorizontal: 4 },
  go: { flexShrink: 1 },
  goTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
