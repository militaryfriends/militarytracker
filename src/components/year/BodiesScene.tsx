/**
 * 새해 장면 1 : 그날의 두 몸(12/29 대표 승인). 왼쪽은 지금 몸, 오른쪽은 이 계획대로 갔을 때 12월의 몸.
 * 꾹 누르는 2초 동안 왼쪽 몸이 달마다의 예상 몸을 지나 12월의 몸이 되고, 위의 큰 글자가 1월에서 12월로 넘어간다. 떼면 되돌아온다.
 * 몸은 전부 엔진이 만든 값이다(utils/year2027.ts). 12월에 다 못 가는 계획이면 그때 가 있을 몸과 얼마나 와 있는지를 그대로 적는다.
 * 결제로 이어지지 않는다. 언제든 '먼저 둘러볼게요'로 나간다.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { DURATION, PressableScale } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { fmtDate, t } from '../../i18n';
import { bodyAt, december, YEAR, type YearPlan } from '../../utils/year2027';
import type { NowBody } from '../body/nowBody';
import { AvatarView } from '../body/AvatarView';
import { coordOf } from '../body/avatar3d/morph';
import { kg, pct1 } from '../body/format';
import { HoldButton } from './HoldButton';

const monthName = (m: number): string => fmtDate(new Date(YEAR, m - 1, 1), { month: 'long' });

export function BodiesScene({ now, plan, size, onDone, onLeave }: {
  now: NowBody; plan: YearPlan; size: { width: number; height: number }; onDone: () => void; onLeave: () => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const w = Math.min(size.width, 480);
  const low = size.height < 700;
  // 0 = 안 누름, 1~12 = 그 달
  const [m, setM] = useState(0);
  const [hint, setHint] = useState(false);
  const [stage, setStage] = useState(0);
  const dec = useMemo(() => december(plan), [plan]);
  const frames = useMemo(() => Array.from({ length: 12 }, (_, i) => bodyAt(plan, i + 1)), [plan]);

  const cur = m ? { cell: frames[m - 1].cell, coord: coordOf(now.sex, frames[m - 1].bfPct, frames[m - 1].nffmi), bfPct: frames[m - 1].bfPct } : now;
  const holding = m > 0;
  const idle = useAnimatedStyle(() => ({ opacity: withTiming(holding ? 0 : 1, { duration: DURATION.fast }) }), [holding]);
  const live = useAnimatedStyle(() => ({ opacity: withTiming(holding ? 1 : 0, { duration: DURATION.fast }) }), [holding]);
  const left = useAnimatedStyle(() => ({ opacity: withTiming(0.42 + (0.58 * m) / 12, { duration: DURATION.fast }) }), [m]);

  // 두 몸이 가운데서 조금 겹치게. 그림의 양옆은 비어 있다
  const bigH = Math.max(120, Math.min(stage, w * 1.22));
  const bigW = Math.round((bigH * 2) / 3);
  const smallW = Math.round(bigW * 0.9);
  const near = !dec.reached ? (dec.pct >= 45 && dec.pct <= 55 ? t('목표까지 가는 길의 절반이에요') : t('목표까지 가는 길의 {n}%예요', { n: dec.pct })) : null;

  return (
    <View style={[s.root, { width: w, paddingTop: insets.top + (low ? 14 : 34), paddingBottom: insets.bottom + (low ? 8 : 18) }]}>
      <View style={s.head}>
        <Animated.View style={idle} aria-hidden={holding}>
          <Text style={[s.lead, low && s.leadLow]} maxFontSizeMultiplier={1.3}>{t('2027년 12월 31일은 어차피 와요.')}</Text>
          <Text style={[s.title, low && s.titleLow]} maxFontSizeMultiplier={1.2} accessibilityRole="header">{t('그날, 어떤 몸으로\n서 계실래요?')}</Text>
        </Animated.View>
        <Animated.View style={[s.month, live]} pointerEvents="none" aria-hidden={!holding} importantForAccessibility={holding ? 'auto' : 'no-hide-descendants'}>
          <Text noTr style={[s.monthTxt, low && s.monthLow]} maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit>{monthName(m || 1)}</Text>
        </Animated.View>
      </View>

      <View style={s.stage} onLayout={(e: LayoutChangeEvent) => setStage(Math.floor(e.nativeEvent.layout.height))}>
        {stage ? (
          <>
            <Animated.View style={[s.body, { left: Math.round(w * 0.26 - smallW / 2) }, left]} pointerEvents="none">
              <AvatarView sex={now.sex} cell={cur.cell} coord={cur.coord} own bfPct={cur.bfPct} width={smallW} live morphMs={200}
                label={t('지금 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(now.weightKg), pct1: pct1(now.bfPct) })} />
            </Animated.View>
            <View style={[s.body, { left: Math.round(w * 0.735 - bigW / 2) }]} pointerEvents="none">
              <AvatarView sex={now.sex} cell={dec.body.cell} coord={coordOf(now.sex, dec.body.bfPct, dec.body.nffmi)} own bfPct={dec.body.bfPct} width={bigW}
                label={t('12월 예상 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(dec.body.weightKg), pct1: pct1(dec.body.bfPct) })} />
            </View>
          </>
        ) : null}
      </View>

      <View style={s.names}>
        <View style={s.name}><Text style={[s.nameTxt, holding ? s.on : s.dim]} maxFontSizeMultiplier={1.2}>{holding ? t('{month}의 회원님', { month: monthName(m) }) : t('지금 그대로')}</Text></View>
        <View style={s.name}>
          <Text style={[s.nameTxt, s.on]} maxFontSizeMultiplier={1.2}>{t('12월의 회원님')}</Text>
          <Text style={s.note} maxFontSizeMultiplier={1.2}>{t('이 계획대로 했을 때 예상')}</Text>
          {near ? <Text style={s.note} maxFontSizeMultiplier={1.2}>{near}</Text> : null}
        </View>
      </View>

      <View style={s.foot}>
        <Text style={s.hint} maxFontSizeMultiplier={1.2} accessibilityLiveRegion="polite">{hint && !holding ? t('떼지 말고 2초만 꾹 눌러 주세요') : ' '}</Text>
        <HoldButton label={t('꾹 눌러서 2027년 시작하기')} tapLabel={t('2027년 시작하기')} steps={12}
          onStep={(n) => { setM(n); if (n) setHint(false); }} onShort={() => setHint(true)} onDone={onDone} />
        <PressableScale style={s.leave} onPress={onLeave} accessibilityRole="button">
          <Text style={s.leaveTxt} maxFontSizeMultiplier={1.3}>{t('먼저 둘러볼게요')}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, alignSelf: 'center' },
  head: { paddingHorizontal: 20, justifyContent: 'center' },
  lead: { fontSize: 17, lineHeight: 25, fontWeight: '600', color: colors.mid, textAlign: 'center' },
  leadLow: { fontSize: 15, lineHeight: 21 },
  title: { fontSize: 30, lineHeight: 40, fontWeight: '800', color: colors.ink, textAlign: 'center', letterSpacing: -0.6, marginTop: 8 },
  titleLow: { fontSize: 24, lineHeight: 31, marginTop: 4 },
  month: { position: 'absolute', left: 20, right: 20, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  monthTxt: { fontSize: 84, lineHeight: 100, fontWeight: '800', color: colors.ink, letterSpacing: -2, textAlign: 'center' },
  monthLow: { fontSize: 60, lineHeight: 74 },
  stage: { flex: 1, minHeight: 120, marginTop: 6 },
  body: { position: 'absolute', bottom: 0 },
  names: { flexDirection: 'row', paddingHorizontal: 12, marginTop: 8 },
  name: { flex: 1, alignItems: 'center' },
  nameTxt: { fontSize: 15, lineHeight: 21, fontWeight: '800', textAlign: 'center' },
  dim: { color: colors.mid },
  on: { color: colors.ink },
  note: { fontSize: 12.5, lineHeight: 18, color: colors.mid, textAlign: 'center' },
  foot: { paddingHorizontal: 20 },
  hint: { fontSize: 12.5, lineHeight: 18, color: colors.mid, textAlign: 'center', marginVertical: 4 },
  leave: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  leaveTxt: { fontSize: 15, fontWeight: '600', color: colors.mid },
}));
