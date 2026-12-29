/**
 * 접어 둔 운동 한 줄(12/26) — 운동 화면을 잠깐 접으면 탭 바 바로 위에 떠서, 어느 탭을 보고 있어도 남은 휴식이 보이고 누르면 돌아간다.
 *  · 쉬는 중: 고리 + 남은 시간  · 쉬는 시간이 끝나면 글자로 알리고(진동은 SessionPlayer 가 울린다)  · 그 밖에는 '운동 중'
 * 키보드가 떠 있는 동안은 숨는다(코치에게 쓰는 칸을 가리지 않게). 자리는 TabBar 의 useTabSpace 가 비워 둔다.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { MINI_H, miniBottom } from '../TabBar';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale, PRESS_SCALE } from '../../ui';
import { ProgressRing } from '../../ui/ProgressRing';
import { useScreenSize } from '../../ui/screenSize';
import { useAppStore } from '../../stores/appStore';
import { useCovered } from '../../stores/popupStore';
import { undockSession } from '../../stores/sessionDock';
import { useKeyboardOpen } from '../../hooks/useKeyboardInset';
import { useElapsed } from '../../hooks/useCountdown';
import { exById } from '../../data/exercises';
import { fmtClock } from '../../utils/stats';
import type { SetPhase } from '../../utils/setPhase';
import { t as tx, tr } from '../../i18n';

function Clock({ from }: { from: number }) {
  useThemeMode();
  const sec = useElapsed(from);
  return <Text noTr style={s.time} maxFontSizeMultiplier={1.15}>{fmtClock(sec)}</Text>;
}

export function SessionMini({ rest, total, phase, since, rested }: { rest: number; total: number; phase: SetPhase; since: number | null; rested: boolean }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardOpen();
  const covered = useCovered();
  // 좁은 폰(350 미만)은 '돌아가기' 글자를 빼고 화살표만 — 종목 이름이 '다음: 벤치…'로 잘렸다
  const { width: winW } = useScreenSize();
  const session = useAppStore((st) => st.session);
  // 코치 창이 떠 있는 동안은 거둔다 — 창의 [반영하기] 위에 이 줄이 얹혀 눌리지 않았다(12/29)
  if (!session || kbOpen || covered) return null;
  const ex = session.data[session.exIdx];
  const si = ex ? ex.sets.findIndex((x) => !x.done) : -1;
  const name = ex ? tr(exById(ex.id)?.n ?? '') : '';
  const title = rest > 0 ? tx('휴식 중')
    : phase === 'doing' && si >= 0 ? tx('{v}세트 하는 중', { v: si + 1 })
    : rested ? tx('휴식 끝') : tx('운동 중');
  const sub = si >= 0 && phase !== 'doing' ? tx('다음: {name} {v}세트', { name, v: si + 1 }) : name;
  return (
    <Animated.View entering={FadeInDown.duration(200)} style={[s.wrap, { bottom: miniBottom(insets.bottom) }]} pointerEvents="box-none">
      <PressableScale haptic="select" scaleTo={PRESS_SCALE.card} style={s.bar} onPress={undockSession}
        accessibilityRole="button" accessibilityLabel={[title, rest > 0 ? fmtClock(rest) : '', sub, tx('운동으로 돌아가기')].filter(Boolean).join(' · ')}>
        {rest > 0
          ? <ProgressRing size={34} stroke={4} color={colors.ink} progress={total ? rest / total : 0} animate={false} />
          : <View style={s.icon}><Ionicons name="barbell" size={17} color={colors.ink} /></View>}
        <View style={s.txt}>
          <Text noTr style={[s.title, rested && rest <= 0 && s.titleNow]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{title}</Text>
          <Text noTr style={s.sub} numberOfLines={1} maxFontSizeMultiplier={1.15}>{sub}</Text>
        </View>
        {rest > 0
          ? <Text noTr style={s.time} maxFontSizeMultiplier={1.15}>{fmtClock(rest)}</Text>
          // 휴식이 막 끝났을 때는 시간을 뺀다 — 총 운동 시간이 '휴식 끝' 옆에서 지난 휴식처럼 읽혔다
          : rested ? null : <Clock from={phase === 'doing' && since ? since : session.startedAt} />}
        <View style={s.back}>
          {winW >= 350 ? <Text style={s.backTxt} numberOfLines={1} maxFontSizeMultiplier={1.15}>돌아가기</Text> : null}
          <Ionicons name="chevron-up" size={15} color={colors.ink} />
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center', zIndex: 30 },
  bar: {
    width: '100%', maxWidth: 452, height: MINI_H, borderRadius: 18, paddingLeft: 13, paddingRight: 12, gap: 11,
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.float, borderWidth: 1, borderColor: colors.line2,
    shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 10,
  },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel3, alignItems: 'center', justifyContent: 'center' },
  txt: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  titleNow: { color: colors.redText },
  sub: { fontSize: 12, color: colors.mid, marginTop: 1 },
  time: { fontFamily: FONT.num, fontSize: 22, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  back: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 10, borderLeftWidth: 1, borderLeftColor: colors.line2, height: 30 },
  backTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
}));
