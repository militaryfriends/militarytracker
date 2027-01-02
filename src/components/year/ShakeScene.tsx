/**
 * 새해 장면 4 : 흔들릴 때(12/29 대표 승인). 남의 응원 대신 회원이 첫날 적은 말을 돌려준다. 한 사람에게 한 번.
 * [10분만 할게요]를 눌러야 오늘 운동이 바뀐다. 누르면 그 자리에서 줄고, 되돌리기가 남는다(저장된 루틴은 그대로).
 */
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { useAppStore } from '../../stores/appStore';
import { useDayIds, useDaySets, useTodayDay } from '../../hooks/useTodayDay';
import { vowText } from '../../services/year';
import { useTodayFit } from '../TodaySheet';
import { haptic, PressableScale } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { fmtDate, t } from '../../i18n';
import { reachMonth, YEAR, type Vow, type YearPlan } from '../../utils/year2027';
import type { NowBody } from '../body/nowBody';
import { AvatarView } from '../body/AvatarView';
import { coordOf } from '../body/avatar3d/morph';
import { kg, pct1 } from '../body/format';
import { CoachLine } from './CoachLine';

const SHORT = 10;
const SETTLE_MS = 450;

export function ShakeScene({ vow, now, plan, size, onClose }: { vow: Vow; now: NowBody | null; /** 진행 중인 계획만 */ plan: YearPlan | null; size: { width: number; height: number }; onClose: () => void }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { idx } = useTodayDay();
  const fit = useTodayFit(useDayIds(idx), useDaySets(idx));
  const care = useAppStore((s) => s.care);
  const [was, setWas] = useState<{ care: typeof care; now: typeof care } | null>(null);
  const [rest, setRest] = useState(false);
  // 빠르게 두 번 눌러도 한 번만 : 두 번째 누름이 줄어든 운동을 '되돌릴 것'으로 적지 않게
  const cut = useRef(false);
  const left = useRef(false);
  const w = Math.min(size.width, 480) - 32;
  const low = size.height < 700;
  const bw = Math.round(Math.min(w * 0.42, low ? 80 : 150));
  const end = plan ? plan.track[Math.min(plan.track.length - 1, Math.max(0, plan.months - plan.trackOffset))] : null;
  const at = plan ? reachMonth(plan) : null;
  const when = at ? fmtDate(new Date(at.year, at.month - 1, 1), at.year === YEAR ? { month: 'long' } : { year: 'numeric', month: 'long' }) : '';

  // 누르면 카드가 줄어 그 자리에 다른 버튼이 온다. 바뀌고 잠깐은 누름을 받지 않는다
  const moved = useRef(0);
  const press = (f: () => void) => () => { if (Date.now() - moved.current >= SETTLE_MS) { moved.current = Date.now(); f(); } };
  const short = () => {
    if (cut.current) return;
    cut.current = true;
    const st = useAppStore.getState();
    if (st.session) { onClose(); return; }
    const before = st.care;
    // 이미 더 짧게 골라 둔 날이면 늘리지 않는다
    st.applyToday({ mins: Math.min(SHORT, fit.today.mins ?? SHORT) });
    setWas({ care: before, now: useAppStore.getState().care });
    haptic.set();
  };
  // 그 사이 다른 곳에서 운동 조절을 바꿨으면 덮어쓰지 않는다
  const undo = () => { if (was && useAppStore.getState().care === was.now) useAppStore.setState({ care: was.care }); setWas(null); cut.current = false; };
  const go = () => { if (left.current) return; left.current = true; onClose(); useAppStore.getState().startSession(idx); };

  return (
    <View style={[s.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <ScrollView style={[s.card, { width: w }]} contentContainerStyle={[s.in, low && s.inLow]} bounces={false} showsVerticalScrollIndicator={false}>
        <Text style={s.lead} maxFontSizeMultiplier={1.3}>{t('{date}의 회원님이 적어 두신 말이에요.', { date: fmtDate(new Date(`${vow.on}T12:00:00`), { month: 'long', day: 'numeric' }) })}</Text>
        <Text noTr style={s.vow} maxFontSizeMultiplier={1.2} accessibilityRole="header">{`“${vowText(vow)}”`}</Text>
        {now && end && !was && !rest ? (
          <View style={s.bodies}>
            <View style={[s.body, s.dim]}>
              <AvatarView sex={now.sex} cell={now.cell} coord={now.coord} own bfPct={now.bfPct} width={bw} label={t('지금 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(now.weightKg), pct1: pct1(now.bfPct) })} />
              <Text style={s.cap} maxFontSizeMultiplier={1.2}>{t('지금')}</Text>
            </View>
            <Ionicons name="arrow-forward" size={24} color={colors.mid} />
            <View style={s.body}>
              <AvatarView sex={now.sex} cell={end.cell} coord={coordOf(now.sex, end.bfPct, end.nffmi)} own bfPct={end.bfPct} width={bw} label={t('{month} 예상 몸, {kg}kg, 체지방 {pct1}%', { month: when, kg: kg(end.weightKg), pct1: pct1(end.bfPct) })} />
              <Text style={[s.cap, s.capOn]} maxFontSizeMultiplier={1.2}>{t('{month} 예상', { month: when })}</Text>
            </View>
          </View>
        ) : null}
        <CoachLine key={was ? 'was' : rest ? 'rest' : 'ask'} pose={was || rest ? 'nod' : 'finger'}
          text={was ? (fit.items.length ? t('오늘 운동을 {sets}세트, 약 {n}분으로 줄였어요. 여기까지만 해요.', { sets: fit.sets, n: fit.minutes }) : t('오늘은 가볍게 몸만 풀어도 충분해요.'))
            : rest ? t('좋아요. 잘 쉬는 것도 계획이에요. 기록은 그대로 있으니 다음에 이어서 해요.') : t('그 말, 아직 안 끝났어요. 오늘은 10분만 할까요?')} />
        {was ? (
          <>
            {fit.items.length ? <Btn main label={t('바로 시작하기')} onPress={press(go)} /> : null}
            <Btn label={t('되돌리기')} onPress={press(undo)} />
            <Btn quiet label={t('닫기')} onPress={press(onClose)} />
          </>
        ) : rest ? <Btn label={t('닫기')} onPress={press(onClose)} /> : (
          <>
            <Btn main label={t('10분만 할게요')} onPress={press(short)} />
            <Btn label={t('오늘은 쉴게요')} onPress={press(() => setRest(true))} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Btn({ label, onPress, main, quiet }: { label: string; onPress: () => void; main?: boolean; quiet?: boolean }) {
  useThemeMode();
  return (
    <PressableScale style={[s.btn, main && s.main, quiet && s.quiet]} onPress={onPress} accessibilityRole="button">
      <Text noTr style={[s.btnTxt, main && s.mainTxt, quiet && s.quietTxt]} maxFontSizeMultiplier={1.3}>{label}</Text>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  card: { flexGrow: 0, borderRadius: 28, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  in: { padding: 20, paddingTop: 24 },
  inLow: { padding: 16, paddingTop: 16 },
  lead: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.mid },
  vow: { fontSize: 26, lineHeight: 35, fontWeight: '800', color: colors.ink, letterSpacing: -0.4, marginTop: 6 },
  bodies: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  body: { flex: 1, alignItems: 'center' },
  dim: { opacity: 0.62 },
  cap: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink, marginTop: 4, textAlign: 'center' },
  capOn: { fontWeight: '800', color: colors.ink },
  btn: { minHeight: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 10, backgroundColor: colors.line2 },
  main: { backgroundColor: colors.red, marginTop: 4 },
  quiet: { backgroundColor: colors.panel2, minHeight: 46 },
  btnTxt: { fontSize: 16.5, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  mainTxt: { color: colors.onRed },
  quietTxt: { fontSize: 15, fontWeight: '600', color: colors.mid },
}));
