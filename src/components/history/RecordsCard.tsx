/** 내 몸 탭의 '내 기록' — 이번 주 운동 · 식단을 한 줄로. 누르면 달력(app/history)으로 */
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE } from '../../ui';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { useToday } from '../../hooks/useToday';
import { weekDates } from '../../utils/stats';
import { countIn, dayBook } from '../../utils/dayBook';
import { t, tr } from '../../i18n';
import { DayCell, DayLegend } from './DayCell';

export const DOW = ['월', '화', '수', '목', '금', '토', '일'];

export function RecordsCard({ pending }: { pending: number }) {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid);
  const logs = useAppStore((st) => st.logs);
  const meals = useAppStore((st) => st.meals);
  const today = useToday();
  const days = weekDates();
  const book = dayBook(logs, meals.filter((m) => m.userId === uid));
  const work = countIn(book.work, days);
  const meal = countIn(book.meal, days);
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.card} onPress={() => router.push('/history')} accessibilityRole="button"
      accessibilityLabel={t('내 기록, 이번 주 운동 {a}일, 식단 {b}일', { a: work, b: meal })}>
      <View style={s.head}>
        <Text style={s.title}>내 기록</Text>
        {pending ? <Text style={s.pending}>{t('{n}개 올리는 중', { n: pending })}</Text> : null}
        <Ionicons name="chevron-forward" size={17} color={colors.muted} />
      </View>
      <View style={s.row}>
        {days.map((d, i) => (
          <View key={d} style={s.col}>
            <Text noTr style={s.dow} maxFontSizeMultiplier={1.2}>{tr(DOW[i])}</Text>
            <DayCell n={Number(d.slice(8))} work={book.work.has(d)} meal={book.meal.has(d)} today={d === today} future={d > today} />
          </View>
        ))}
      </View>
      <DayLegend work={t('운동 {n}일', { n: work })} meal={t('식단 {n}일', { n: meal })} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  card: { backgroundColor: colors.panel, borderRadius: 24, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 12, marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.ink },
  pending: { fontSize: 12, color: colors.muted },
  row: { flexDirection: 'row' },
  col: { flex: 1, alignItems: 'center', gap: 2 },
  dow: { fontSize: 12, color: colors.muted },
}));
