/**
 * 하루 목표 카드(12/23) — 예전엔 목표 kcal · 단백질 · 탄수화물 · 지방 네 칸이 같은 크기로 나란히 있었다.
 * 가장 자주 보는 '오늘 얼마나 먹었고 얼마나 남았나'를 고리 하나로 크게, 단백질은 채워지는 막대로, 탄수화물 · 지방은 목표만 작게.
 * 계산식(유지 칼로리 ± 조정 = 목표)은 '계산 근거'를 눌러 펼친다.
 * 먹은 양은 식단 기록에서 온다(추정). 탄수화물 · 지방 · 당류 · 나트륨 · 포화지방은 기록 항목에 공식 자료 값이 있을 때만
 * 먹은 양을 보인다(12/23 — 값이 없는 음식을 0 으로 치지 않고 '몇 개 기준'인지 적는다). 없으면 예전처럼 목표만.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale } from '../../ui';
import { ProgressRing } from '../../ui/ProgressRing';
import type { BodyStats } from '../../types';
import { t } from '../../i18n';
import { fmtNut, NUT_META, type NutKey, type sumNut } from '../../utils/mealNut';

/** 두 줄이 될 때 '목표 / 1,710kcal'처럼 숫자만 떨어지지 않게 — 마지막 숫자 앞은 안 끊기는 빈칸(지난 날은 날짜가 길어 두 줄이 된다) */
const keepNum = (x: string) => x.replace(/ (?=[\d.,]+kcal$)/, '\u00a0');

export function GoalCard({ st, eaten, eatenP, dayLabel, logged, nut, onDetail, onSet, children }: {
  st: BodyStats;
  eaten: number;
  eatenP: number;
  /** '오늘' · '12월 22일' */
  dayLabel: string;
  /** 그날 기록이 하나라도 있나 */
  logged: boolean;
  /** 그날 기록의 나머지 성분 합계 — 값이 있는 항목만 더한 것 */
  nut?: ReturnType<typeof sumNut>;
  /** 영양 상세(비타민 · 무기질까지)로 — 기록이 있을 때만 보인다 */
  onDetail?: () => void;
  /** 하루 목표를 직접 정하는 화면(app/kcal.tsx)으로 */
  onSet?: () => void;
  /** 펼친 계산 근거 아래에 더 보일 것(계산 기준 카드 등) */
  children?: React.ReactNode;
}) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const left = st.kcal - eaten;
  const over = left < 0;
  const pPct = Math.min(100, Math.round((eatenP / Math.max(1, st.protein)) * 100));
  const adj = st.kcal - st.tdee;
  const c = nut?.t.c;
  const f = nut?.t.f;
  const of = nut?.of ?? 0;
  // 탄수화물 · 지방 값이 있는 음식 수(둘 중 적은 쪽) — 전체보다 적으면 '몇 개 기준'을 적는다
  const have = c && f ? Math.min(c.have, f.have) : 0;
  const est = (c?.est ?? 0) + (f?.est ?? 0) > 0;
  const extra = (['su', 'na', 'sf'] as NutKey[]).filter((k) => nut?.t[k]);
  return (
    <View style={s.card}>
      <View style={s.top}>
        <View style={s.ringBox} accessible accessibilityLabel={t('{d} 먹은 칼로리 {a} / 목표 {b}', { d: dayLabel, a: eaten, b: st.kcal })}>
          <ProgressRing size={124} stroke={11} color={over ? colors.red : colors.ink} progress={eaten / Math.max(1, st.kcal)} />
          <View style={s.ringIn}>
            <Text style={s.ringNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{Math.abs(left).toLocaleString()}</Text>
            <Text style={s.ringSub}>{over ? 'kcal 넘음' : 'kcal 남음'}</Text>
          </View>
        </View>
        <View style={s.side}>
          <Text style={s.day}>{keepNum(t('{d} · 목표 {n}kcal', { d: dayLabel, n: st.kcal.toLocaleString() }))}</Text>
          <Text style={s.eaten}>
            {logged ? keepNum(t('먹은 것 약 {n}kcal', { n: eaten.toLocaleString() })) : '아직 기록이 없어요'}
          </Text>
          <View style={s.pRow}>
            <Text style={s.pLabel}>단백질</Text>
            <Text style={s.pNum}>{eatenP}<Text style={s.pOf}> / {st.protein}g</Text></Text>
          </View>
          <View style={s.bar}><View style={[s.fill, { width: `${pPct}%` }]} /></View>
          <View style={s.others}>
            <View style={s.other}><Text style={s.otherK}>탄수화물</Text><Text style={s.otherV}>{have > 0 && c ? `${fmtNut('c', c.v)} / ` : ''}{st.carb}g</Text></View>
            <View style={s.other}><Text style={s.otherK}>지방</Text><Text style={s.otherV}>{have > 0 && f ? `${fmtNut('f', f.v)} / ` : ''}{st.fat}g</Text></View>
          </View>
        </View>
      </View>

      {st.thinCut ? (
        <View style={s.care}>
          <Ionicons name="alert-circle" size={15} color={colors.red} />
          <Text style={s.careTxt}>지금 저체중이라 감량은 권하지 않아요. 목표 칼로리는 고른 대로 계산했어요.</Text>
        </View>
      ) : null}
      {have > 0 ? (
        <View style={s.nut}>
          {extra.length > 0 ? (
            <View style={s.nutRow}>
              {extra.map((k) => (
                <View key={k} style={s.other}>
                  <Text style={s.otherK}>{t(NUT_META[k].name)}</Text>
                  <Text style={s.otherV}>{fmtNut(k, nut!.t[k]!.v)}{NUT_META[k].unit}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {have < of || est ? (
            <Text style={s.nutNote}>
              {have < of ? t('탄수화물 · 지방은 기록한 음식 {n}개 중 {m}개 기준이에요.', { n: of, m: have }) : ''}
              {have < of && est ? ' ' : ''}
              {est ? t('표시가 없는 메뉴는 열량에서 어림한 값이에요.') : ''}
            </Text>
          ) : null}
        </View>
      ) : null}

      {logged && onDetail ? (
        <PressableScale style={s.more} onPress={onDetail} accessibilityRole="button">
          <Text style={[s.moreTxt, s.detailTxt]}>영양 상세, 비타민 · 무기질까지</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.mid} />
        </PressableScale>
      ) : null}
      {/* 목표를 못 바꾸는 줄 알던 것(1/1 의견) — 접힌 계산 근거 안이 아니라 카드에서 바로 보이게 */}
      {onSet ? (
        <PressableScale style={[s.more, logged && onDetail ? s.moreNext : null]} onPress={onSet} accessibilityRole="button">
          <Text style={[s.moreTxt, s.detailTxt]}>{st.kcalSet.own ? '직접 정한 목표예요 · 고치기' : '목표 칼로리 직접 정하기'}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.mid} />
        </PressableScale>
      ) : null}
      <PressableScale style={[s.more, onSet || (logged && onDetail) ? s.moreNext : null]} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={s.moreTxt}>{open ? '계산 근거 접기' : '목표 계산 근거'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
      </PressableScale>
      {open ? (
        <View>
          <View style={s.calcRow} accessible accessibilityLabel={t('유지 칼로리 {tdee}, 조정 {v}, 하루 목표 {n}킬로칼로리', { tdee: st.tdee, v: adj, n: st.kcal })}>
            <View style={s.calcCell}><Text style={s.calcNum}>{st.tdee.toLocaleString()}</Text><Text style={s.calcLabel}>유지 칼로리</Text></View>
            <Text style={s.calcOp}>{adj >= 0 ? '+' : '−'}</Text>
            <View style={s.calcCell}><Text style={s.calcNum}>{Math.abs(adj).toLocaleString()}</Text><Text style={s.calcLabel}>{adj >= 0 ? '증량 조정' : '감량 조정'}</Text></View>
            <Text style={s.calcOp}>=</Text>
            <View style={s.calcCell}><Text style={[s.calcNum, s.calcHi]}>{st.kcal.toLocaleString()}</Text><Text style={s.calcLabel}>하루 목표</Text></View>
          </View>
          {st.kcalSet.own ? <Text style={s.nutNote}>{t('직접 정한 목표예요. 앱 계산은 {n}kcal예요.', { n: st.kcalSet.auto.toLocaleString() })}</Text> : null}
          {children}
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { borderRadius: 24, padding: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginTop: 8, marginBottom: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  ringBox: { width: 124, height: 124, alignItems: 'center', justifyContent: 'center' },
  ringIn: { position: 'absolute', alignItems: 'center', paddingHorizontal: 18 },
  ringNum: { fontFamily: FONT.num, fontSize: 32, lineHeight: 34, color: colors.ink },
  ringSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  side: { flex: 1, minWidth: 0 },
  day: { fontSize: 12, fontWeight: '700', color: colors.muted },
  eaten: { fontSize: 15, fontWeight: '800', color: colors.ink, marginTop: 3 },
  pRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 12 },
  pLabel: { fontSize: 12, fontWeight: '700', color: colors.mid },
  pNum: { fontFamily: FONT.num, fontSize: 17, color: colors.ink, fontVariant: ['tabular-nums'] },
  pOf: { fontFamily: FONT.num, fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  bar: { height: 7, borderRadius: 4, backgroundColor: colors.panel3, marginTop: 5, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4, backgroundColor: colors.ink },
  others: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 3, marginTop: 10 },
  // 폭 320 + 큰 글자에서 '170 / 200g'이 카드 밖으로 나갔다 — 좁으면 숫자가 이름 아래로
  other: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '100%', alignItems: 'baseline', columnGap: 5 },
  otherK: { fontSize: 11.5, color: colors.muted },
  otherV: { fontSize: 13, fontWeight: '700', color: colors.mid },
  care: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 12 },
  careTxt: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.ink, lineHeight: 17 },
  nut: { marginTop: 12 },
  nutRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  nutNote: { fontSize: 11, lineHeight: 15, color: colors.muted, marginTop: 5 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, minHeight: 36 },
  moreNext: { marginTop: 4 },
  detailTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  moreTxt: { flex: 1, fontSize: 12, color: colors.muted },
  calcRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.panel2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginTop: 8, marginBottom: 8,
  },
  calcCell: { alignItems: 'center', flex: 1 },
  calcNum: { fontSize: 18, color: colors.mid, fontFamily: FONT.num },
  calcHi: { color: colors.ink, fontWeight: '700' },
  calcLabel: { fontSize: 10, color: colors.muted, marginTop: 2 },
  calcOp: { fontSize: 16, color: colors.muted, paddingHorizontal: 2 },
}));
