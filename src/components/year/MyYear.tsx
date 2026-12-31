/**
 * 나의 2027(12/29 대표 승인) : 1월 내내 오늘 탭 맨 위, 진행률이 있던 자리.
 *  · 1월에 하기로 한 운동 가운데 몇 번 했나, 이 계획이 목표 몸에 닿는 달, 회원이 적은 다짐 한 줄
 *  · 닿는 달은 프로젝트가 있는 사람에게만. 15~17세와 위기 · 먹는 문제를 말한 지 얼마 안 된 사람에게는 적지 않는다
 *  · 2월부터는 내 몸 탭에 칸과 다짐만 남는다(YearStrip)
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { useAuthStore } from '../../stores/authStore';
import { carefulNow } from '../../services/nudgeLedger';
import { askVow, useYear, vowText } from '../../services/year';
import { useScreenSize } from '../../ui/screenSize';
import { useToday } from '../../hooks/useToday';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale } from '../../ui';
import { fmtDate, getLang, t } from '../../i18n';
import { monthIn } from '../../utils/yearMonths';
import { reachMonth, YEAR } from '../../utils/year2027';
import { useMonths } from './useMonths';
import { useYearBody } from './useYearPlan';
import { monthName, YearCells } from './YearCells';

/** 이 계획이 목표 몸에 닿는 때. 프로젝트가 있는 사람만 */
function useReach(uid: string | undefined): { year: number; month: number } | null {
  const { plan, running, young } = useYearBody(uid, true);
  return running && plan && !young && !carefulNow() ? reachMonth(plan) : null;
}

/** 다짐 한 줄. 누르면 고쳐 쓴다. 아직 묻지 않은 사람에게는 조용히 적을 자리만 */
function VowLine({ uid }: { uid: string | undefined }) {
  useThemeMode();
  const v = useYear(uid);
  if (!v || carefulNow() || (!v.vow && v.skip)) return null;
  return v.vow ? (
    <PressableScale style={s.vow} onPress={() => askVow()} accessibilityRole="button" accessibilityLabel={t('내 다짐, {vow}, 고쳐 쓰기', { vow: vowText(v.vow) })}>
      <Text noTr style={s.vowTxt} maxFontSizeMultiplier={1.3}>{vowText(v.vow)}</Text>
    </PressableScale>
  ) : (
    <PressableScale style={s.add} onPress={() => askVow()} accessibilityRole="button">
      <Text style={s.addTxt} maxFontSizeMultiplier={1.3}>{t('올해 이루고 싶은 한 가지 적기')}</Text>
      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
    </PressableScale>
  );
}

export function MyYear({ avatar, pct, link }: { avatar: ReactNode; /** 목표 몸까지 % · 지난주보다 오른 만큼. 1월에도 숨기지 않는다(12/30) */ pct?: { n: number; up: number }; link: { text: string; /** 체크인할 때라 이 줄의 말이 먼저다 */ due?: boolean; label?: string; onPress: () => void } }) {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const months = useMonths(uid);
  const now = monthIn(useToday()) || 1;
  const reach = useReach(uid);
  // 키가 작은 폰(320x568 · 360x640)에서는 열두 칸을 뺀다. 이달 숫자가 같은 말을 이미 하고, 칸까지 두면 '시작'이 첫 화면 밖으로 밀린다(12/30)
  // 구독 회원은 닿는 달과 진행률까지 붙어 375x667 에서도 '시작'이 탭 막대에 가렸다. 닿는 달은 진행률 화면에 있으니 빼고, 진행률은 맨 아래 줄로 옮긴다(12/30)
  const { height } = useScreenSize();
  const low = height < 700;
  const fold = low && !!pct && !link.due;
  const d = months[now];
  const of = d ? ' / ' + (getLang() === 'en' ? d.of : t('{n}번', { n: d.of })) : '';
  return (
    <View style={s.wrap}>
      <View style={s.top}>
        {avatar}
        <View style={s.info}>
          {/* 이름과 무엇을 센 숫자인지를 한 줄로 : 두 줄이면 '시작'이 내려가 코치 말풍선에 가린다(12/30) */}
          <Text noTr style={s.kicker} maxFontSizeMultiplier={1.3}>{[t('나의 2027'), ...(d ? [t('{month} 운동', { month: monthName(now) })] : [])].join(' · ')}</Text>
          {d ? (
            <Text noTr style={[s.n, d.n === 0 && s.n0]} maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit>{String(d.n)}<Text noTr style={[s.of, d.n === 0 && s.of0]}>{of}</Text></Text>
          ) : null}
          {reach && !low ? (
            <Text style={s.reach} maxFontSizeMultiplier={1.3}>
              {t('이 계획이면 {month}에 목표 몸', { month: reach.year === YEAR ? monthName(reach.month) : fmtDate(new Date(reach.year, reach.month - 1, 1), { year: 'numeric', month: 'long' }) })}
            </Text>
          ) : null}
          {pct && !fold ? (
            <Text noTr style={[s.pct, (!reach || low) && s.pctTop]} maxFontSizeMultiplier={1.3} accessibilityLabel={[t('목표 몸까지 {n}%', { n: pct.n }), pct.up > 0 ? t('지난주보다 {n}% 올랐어요', { n: pct.up }) : ''].filter(Boolean).join(', ')}>
              {t('목표 몸까지 {n}%', { n: pct.n })}{pct.up > 0 ? <Text noTr style={s.up}>{`  +${pct.up}%`}</Text> : null}
            </Text>
          ) : null}
          <PressableScale style={s.link} onPress={link.onPress} accessibilityRole="button" accessibilityLabel={link.label ?? link.text}>
            <Text noTr style={s.linkTxt} maxFontSizeMultiplier={1.3}>{fold && pct ? t('목표 몸까지 {n}%', { n: pct.n }) : link.text}{fold && pct && pct.up > 0 ? <Text noTr style={s.up}>{`  +${pct.up}%`}</Text> : null}</Text>
            <Ionicons name="chevron-forward" size={15} color={colors.muted} />
          </PressableScale>
        </View>
      </View>
      {height < 660 ? null : <YearCells months={months} now={now} reach={reach?.year === YEAR ? reach.month : null} />}
      <VowLine uid={uid} />
    </View>
  );
}

/** 2월부터 연말까지 내 몸 탭에 남는 것 : 열두 칸과 다짐 */
export function YearStrip() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const saved = useYear(uid);
  const months = useMonths(uid);
  const now = monthIn(useToday());
  const reach = useReach(uid);
  if (!saved || now < 2 || (!Object.values(months).some((d) => d && d.n > 0) && !saved.vow)) return null;
  return (
    <View style={s.strip}>
      <Text style={s.kicker}>{t('나의 2027')}</Text>
      <YearCells months={months} now={now} reach={reach?.year === YEAR ? reach.month : null} />
      {saved.vow ? <VowLine uid={uid} /> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { paddingHorizontal: 4, marginBottom: 14, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  info: { flex: 1, minWidth: 0, paddingTop: 4 },
  kicker: { fontSize: 13, fontWeight: '600', color: colors.mid },
  n: { fontFamily: FONT.num, fontSize: 72, lineHeight: 76, color: colors.ink, letterSpacing: -1 },
  n0: { fontSize: 44, lineHeight: 50, letterSpacing: 0 },
  of: { fontFamily: FONT.num, fontSize: 32, color: colors.mid, letterSpacing: 0 },
  of0: { fontSize: 26 },
  reach: { fontSize: 15.5, lineHeight: 23, fontWeight: '700', color: colors.ink, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  pct: { fontSize: 14, lineHeight: 20, color: colors.mid, marginTop: 3, fontVariant: ['tabular-nums'] },
  pctTop: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  up: { fontWeight: '800', color: colors.ink },
  link: { minHeight: 44, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkTxt: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.ink },
  vow: { minHeight: 44, justifyContent: 'center', paddingLeft: 13, borderLeftWidth: 3, borderLeftColor: colors.ink },
  vowTxt: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.ink },
  add: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addTxt: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.mid },
  strip: { backgroundColor: colors.panel, borderRadius: 24, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14, marginBottom: 14 },
}));
