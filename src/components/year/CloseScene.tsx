/**
 * 새해 장면 5 : 달마다 칸을 닫아 준다(12/29 대표 승인). 1월 마지막 날, 늦게 온 사람의 첫 번은 가입 4주째, 그 뒤로 달마다 마지막 날.
 * 숫자는 전부 회원의 기록에서 센 것이다(utils/yearScenes.ts). 오른 무게 · 목표 쪽으로 간 체중이 없으면 그 줄은 없다.
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { exById } from '../../data/exercises';
import { FONT, PressableScale } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { getLang, t, tr } from '../../i18n';
import { filled, type YearMonths } from '../../utils/yearMonths';
import type { Rise } from '../../utils/yearScenes';
import { CoachLine } from './CoachLine';
import { monthName, YearCells } from './YearCells';

export interface CloseView {
  /** 닫는 달. 첫 네 주면 null */
  month: number | null;
  n: number;
  rise: Rise | null; weight: { from: number; to: number } | null;
  months: YearMonths; now: number; reach: number | null;
  vow: boolean;
}
const num = (v: number) => String(Math.round(v * 10) / 10);

function Row({ k, v, unit, low }: { k: string; v: string; unit: string; low: boolean }) {
  useThemeMode();
  return (
    <View style={[s.row, low && s.rowLow]} accessible>
      <Text noTr style={s.k} maxFontSizeMultiplier={1.3} numberOfLines={2}>{k}</Text>
      <Text noTr style={[s.v, low && s.vLow]} maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit>{v}<Text noTr style={s.unit}>{unit}</Text></Text>
    </View>
  );
}

export function CloseScene({ view, size, onClose }: { view: CloseView; size: { width: number; height: number }; onClose: () => void }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { month, n } = view;
  const low = size.height < 700;
  const full = month !== null && filled(view.months[month]) >= 1;
  const left = 12 - (month ?? 1);
  const title = month === null ? t('첫 네 주를 끝까지 오셨어요')
    : full ? (month === 1 ? t('첫 칸을 채우셨어요') : month === 12 ? t('마지막 칸까지 채우셨어요') : t('{month} 칸을 채우셨어요', { month: monthName(month) }))
      : month === 1 ? t('2027년의 첫 달을\n끝까지 오셨어요') : month === 12 ? t('2027년을\n끝까지 오셨어요') : t('{month}도 끝까지 오셨어요', { month: monthName(month) });
  const kept = view.vow && (month === 1 || month === null) ? t('말로 끝난 다짐이 아니었네요.') : t('여기까지 해내셨네요.');
  const next = month === null ? t('이제 다음 칸도 같이 채워요.') : left === 1 ? t('이제 한 칸 남았어요.') : t('이제 {n}칸 남았어요.', { n: left });
  const said = month === 12 ? t('한 해를 같이 걸었네요. 여기까지 오신 건 회원님이에요.') : [kept, next].join(/^(ja|zh)/.test(getLang()) ? '' : ' ');
  const go = month === null ? t('계속 같이 가기') : month === 12 ? t('닫기') : t('{month}도 같이 가기', { month: monthName(month + 1) });
  const ex = view.rise ? exById(view.rise.id) : null;
  return (
    <View style={[s.root, { width: Math.min(size.width, 480), paddingTop: insets.top + (low ? 14 : 40), paddingBottom: insets.bottom + (low ? 10 : 20) }]}>
      <ScrollView contentContainerStyle={s.in} showsVerticalScrollIndicator={false}>
        <Text style={s.kicker} maxFontSizeMultiplier={1.3}>{t('나의 2027')}</Text>
        <Text noTr style={[s.title, low && s.titleLow]} maxFontSizeMultiplier={1.2} accessibilityRole="header">{title}</Text>
        <View style={[s.cells, low && s.cellsLow]}><YearCells months={view.months} now={month ?? view.now} reach={view.reach} tall={!low} red /></View>
        <Row k={month === null ? t('첫 네 주 운동') : t('{month} 운동', { month: monthName(month) })} v={String(n)} unit={getLang() === 'en' ? '' : t('{n}번', { n: '' })} low={low} />
        {view.rise && ex ? <Row k={tr(ex.n)} v={`${num(view.rise.from)} → ${num(view.rise.to)}`} unit="kg" low={low} /> : null}
        {view.weight ? <Row k={t('체중')} v={`${view.weight.from.toFixed(1)} → ${view.weight.to.toFixed(1)}`} unit="kg" low={low} /> : null}
      </ScrollView>
      <View style={s.sheet}>
        <CoachLine text={said} />
        <PressableScale style={s.go} onPress={onClose} accessibilityRole="button"><Text noTr style={s.goTxt} maxFontSizeMultiplier={1.3}>{go}</Text></PressableScale>
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, alignSelf: 'center' },
  in: { paddingHorizontal: 24, paddingBottom: 16 },
  kicker: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: colors.mid, textAlign: 'center' },
  title: { fontSize: 30, lineHeight: 40, fontWeight: '800', color: colors.ink, letterSpacing: -0.6, textAlign: 'center', marginTop: 8 },
  titleLow: { fontSize: 24, lineHeight: 32 },
  cells: { marginTop: 32, marginBottom: 34 },
  cellsLow: { marginTop: 14, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, minHeight: 66, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 8 },
  rowLow: { minHeight: 48, paddingVertical: 4 },
  vLow: { fontSize: 30, lineHeight: 36 },
  k: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.mid },
  v: { flexShrink: 0, fontFamily: FONT.num, fontSize: 40, lineHeight: 46, color: colors.ink },
  unit: { fontFamily: FONT.num, fontSize: 24, color: colors.mid },
  sheet: { marginHorizontal: 14, backgroundColor: colors.panel2, borderRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 },
  go: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: colors.line2 },
  goTxt: { fontSize: 16.5, fontWeight: '800', color: colors.ink, textAlign: 'center' },
}));
