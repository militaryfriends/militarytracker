/**
 * 종목 화면에서 내 루틴의 이 종목을 바로 고친다(1/2 회원 의견 두 가지).
 *  · 세트 수 : 바꾸려고 종목을 눌러 들어온 사람이 숫자만 보고 나갔다. 들어 있는 날마다 − 3세트 +
 *  · 이 기구가 없어요 : 못 하는 종목을 만난 자리에서 그 기구를 뺀다(services/noGear.ts)
 * 루틴에 없는 종목의 '내 플랜에 넣기'는 AddToPlan 이다.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { SetStepper } from './SetStepper';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { exById } from '../data/exercises';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { savePlanEdit } from '../services/coachMoves';
import { askNoGear, canSayNoGear, type NoGearDone } from '../services/noGear';
import { setDaySets } from '../utils/planEdit';
import { prescription, type Lv } from '../utils/prescription';
import { t, tr } from '../i18n';

export function InMyPlan({ exId }: { exId: string }) {
  useThemeMode();
  const uid = useAuthStore((s) => s.user?.uid);
  const plan = useAppStore((s) => s.plan);
  const lv = useAppStore((s) => s.profile?.level ?? 2) as Lv;
  const e = exById(exId);
  if (!uid || !plan || !e) return null;
  const days = plan.days.flatMap((d, i) => (d.ids.includes(exId) ? [{ d, i }] : []));
  if (!days.length) return null;
  const base = prescription(e, lv).sets;
  return (
    <View style={s.box}>
      <Text style={s.title} accessibilityRole="header">내 루틴에서 할 세트</Text>
      {days.map(({ d, i }) => (
        <View key={`${d.id}-${i}`} style={s.row}>
          <Text style={s.day} numberOfLines={1}>{d.name}</Text>
          <SetStepper n={prescription(e, lv, d.sets).sets} name={tr(d.name)} onChange={(n) => savePlanEdit(uid, (p) => setDaySets(p, i, exId, n, base))} />
        </View>
      ))}
    </View>
  );
}

/** '이 기구가 없어요' 한 줄. 맞춘 뒤에는 무엇을 했는지와 되돌리기 */
export function NoGearLine({ exId }: { exId: string }) {
  useThemeMode();
  useAppStore((s) => s.profile?.equip);
  const [done, setDone] = useState<NoGearDone | null>(null);
  if (done) return <NoGearNote done={done} onUndo={() => setDone(null)} />;
  if (!canSayNoGear(exId)) return null;
  return (
    <PressableScale hitSlop={6} style={s.link} onPress={() => askNoGear(exId, setDone)} accessibilityRole="button">
      <Text style={s.linkTxt}>이 기구가 없어요</Text>
      <Text style={s.linkSub}>다른 운동으로 바꾸기 ›</Text>
    </PressableScale>
  );
}

export function NoGearNote({ done, onUndo }: { done: NoGearDone; onUndo: () => void }) {
  useThemeMode();
  return (
    <View style={s.link}>
      <Text noTr style={s.doneTxt} accessibilityLiveRegion="polite">{done.text}</Text>
      <PressableScale hitSlop={10} accessibilityRole="button" onPress={() => { done.undo(); onUndo(); }}>
        <Text style={s.undo}>{t('되돌리기')}</Text>
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.tileLine, backgroundColor: colors.panel2, paddingHorizontal: 14, paddingVertical: 10 },
  title: { fontSize: 12.5, fontWeight: '700', color: colors.muted, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46 },
  day: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46, paddingHorizontal: 4 },
  linkTxt: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  linkSub: { fontSize: 12.5, color: colors.mid },
  doneTxt: { flexShrink: 1, fontSize: 13, color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
