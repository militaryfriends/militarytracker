/** 이번 주 부위별 세트 — 내 몸 탭에 늘 펼쳐져 있던 막대를 내 기록 맨 아래로 옮겨 접어 두었다(2027-01-01) */
import { Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale } from '../../ui';
import { PART_LABEL } from '../../data/exercises';
import { useAppStore } from '../../stores/appStore';
import { fmtVolume, partToAdd, setsByPart, shownParts, totalSets, totalVolume } from '../../utils/stats';
import { t } from '../../i18n';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');

export function WeekParts() {
  useThemeMode();
  const router = useRouter();
  const logs = useAppStore((st) => st.logs);
  const planDays = useAppStore((st) => st.plan?.days.length ?? 0);
  // 아픈 곳이 있는 동안에는 더 하라고 하지 않는다(12/25)
  const hurt = useAppStore((st) => st.care.pain.length > 0);
  const vol = setsByPart(logs, { weekOnly: true });
  const last = setsByPart(logs, { lastWeek: true });
  const parts = shownParts(vol, last);
  const max = Math.max(4, ...Object.values(vol));
  const weakest = hurt ? null : partToAdd(logs, planDays);
  const sets = totalSets(logs, { weekOnly: true });
  const was = totalSets(logs, { lastWeek: true });
  return (
    <View style={s.body}>
      <Text style={s.sum}>{t('{sets}세트 · {vol} · 지난주보다 {d}세트', { sets, vol: fmtVolume(totalVolume(logs, { weekOnly: true })), d: signed(sets - was) })}</Text>
      <View style={[s.bars, parts.length > 7 && s.many]}>
        {parts.map((p) => (
          <View key={p} style={s.col}>
            {vol[p] > 0 ? <Text style={s.val}>{vol[p]}</Text> : null}
            <View style={s.track}><View style={[s.fill, { height: `${Math.max(Math.round((vol[p] / max) * 100), 3)}%` }, vol[p] === max && s.top]} /></View>
            {/* 앱에서는 좁은 칸의 'Shoulders'가 한 글자씩 꺾인다 — 한 줄로 줄여 넣는다 */}
            <Text style={s.label} {...(Platform.OS === 'web' ? null : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}>{PART_LABEL[p]}</Text>
          </View>
        ))}
      </View>
      {weakest ? (
        <PressableScale haptic="select" style={s.weak} onPress={() => router.navigate(`/tabs/plan?add=${weakest}`)} accessibilityRole="button">
          <Text style={s.weakTxt}>{t('{part} 세트가 가장 적어요', { part: PART_LABEL[weakest] })}</Text>
          <Text style={s.weakGo}>종목 넣기 ›</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingBottom: 14, gap: 14 },
  sum: { fontSize: 13, color: colors.mid },
  bars: { flexDirection: 'row', gap: 6, alignItems: 'flex-end' },
  many: { gap: 3 },
  col: { flex: 1, alignItems: 'center' },
  val: { fontSize: 11, color: colors.muted, marginBottom: 3 },
  track: { width: '100%', height: 72, justifyContent: 'flex-end' },
  fill: { width: '100%', backgroundColor: colors.panel3, borderRadius: 4 },
  top: { backgroundColor: colors.mid },
  label: { fontSize: 11, color: colors.muted, marginTop: 5, textAlign: 'center' },
  weak: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  weakTxt: { flex: 1, fontSize: 13, color: colors.mid, lineHeight: 18 },
  weakGo: { fontSize: 13, fontWeight: '700', color: colors.ink },
}));
