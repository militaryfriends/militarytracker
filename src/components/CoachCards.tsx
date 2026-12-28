/**
 * AI 코치 답변 아래 카드 — 식단(끼니 · 음식별 양 · 합계)과 WARNING.
 * 숫자는 서버가 식품표로 계산한 값이다(functions/src/coachMeal.ts). 화면은 그리기만 한다.
 */
import type { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { FONT } from '../ui';
import type { CoachMeal } from '../services/aiService';
import { t, getLang, tr } from '../i18n';

// 단위는 서버 안에서 한국어(개 · 장 · 스쿱 · 큰술) — 영어면 바꾸고 숫자와 띄운다
const fmtQty = (q: number, u: string) => `${Number.isInteger(q) ? q : q.toFixed(1)}${getLang() === 'en' && u !== 'g' && u !== 'ml' ? ' ' : ''}${tr(u)}`;

/** children: 카드 맨 아래 버튼 — 숫자를 한 번에 읽어 주는 묶음 밖에 둔다(안에 두면 화면 낭독기가 버튼을 못 누른다) */
export function MealCard({ meal, children }: { meal: CoachMeal; children?: ReactNode }) {
  useThemeMode();
  const approx = meal.items.some((i) => i.approx);
  return (
    <View style={s.card}>
    <View style={s.cardIn} accessible accessibilityLabel={t('{t} 식단 {n}킬로칼로리, 단백질 {p}그램', { t: meal.t, n: meal.kcal, p: meal.p })}>
      <View style={s.head}>
        <Text style={s.title}>{t('{t} 식단', { t: meal.t })}</Text>
        {meal.dayKcal ? <Text style={s.pct}>{t('목표의 {pct}%', { pct: meal.pct })}</Text> : null}
      </View>
      {meal.items.map((i, k) => (
        <View key={`${i.n}-${k}`} style={s.row}>
          <Text style={s.food} numberOfLines={1}>{i.n}</Text>
          <Text style={s.qty}>{fmtQty(i.q, i.u)}</Text>
        </View>
      ))}
      <View style={s.bar}>
        <View style={[s.barFill, { width: `${Math.min(100, Math.max(4, meal.pct))}%` }]} />
      </View>
      <View style={s.total}>
        <Text style={s.totalLabel}>합계</Text>
        <Text style={s.totalNum}>{t('{n}kcal · 단백질 {p}g', { n: meal.kcal.toLocaleString(), p: meal.p })}</Text>
      </View>
      <Text style={s.note}>
        {meal.dayKcal ? t('하루 목표 {n}kcal 기준 · ', { n: meal.dayKcal.toLocaleString() }) : ''}
        {approx ? '일부 음식은 근사치' : '식품성분표 기준 근사치'}
      </Text>
    </View>
    {children}
    </View>
  );
}

export function WarningCard({ text }: { text: string }) {
  useThemeMode();
  return (
    <View style={s.warn} accessible accessibilityRole="alert" accessibilityLabel={t('경고. {text}', { text })}>
      <Text style={s.warnTag}>주의</Text>
      <Text style={s.warnTxt}>{text}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    alignSelf: 'flex-start', width: '88%', marginTop: 6,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 14, padding: 14, gap: 8,
  },
  cardIn: { gap: 8 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  pct: { fontSize: 12, color: colors.mid, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  food: { flex: 1, fontSize: 14, color: colors.ink },
  qty: { fontSize: 15, color: colors.ink, fontFamily: FONT.num },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.track, marginTop: 4, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  totalLabel: { fontSize: 12, color: colors.mid },
  totalNum: { fontSize: 15, fontWeight: '700', color: colors.ink, fontFamily: FONT.num },
  note: { fontSize: 11, color: colors.muted },
  warn: {
    alignSelf: 'flex-start', width: '88%', marginTop: 6,
    backgroundColor: colors.wrongBg, borderWidth: 1, borderColor: colors.wrongLine,
    borderRadius: 14, padding: 14, gap: 4,
  },
  warnTag: { fontSize: 12, fontWeight: '700', color: colors.wrong },
  warnTxt: { fontSize: 14, lineHeight: 21, color: colors.ink, fontWeight: '600' },
}));
