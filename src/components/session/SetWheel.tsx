/**
 * 운동 기록 굴림자(12/23 대표: "어차피 숫자니까 종목 별 단위 별로 그냥 휠로 굴린다던가") — 무게 · 횟수 칸을 누르면 시트 아래에 뜬다.
 *  윗줄: 지금 칸 · 값(크게) · [숫자로 입력] · [닫기]
 *  가운데: 가로 눈금자 — 좌우로 굴리면 눈금 하나가 한 걸음(걸음은 종목 기구에 맞춘다, src/utils/setPad.ts wheelSpec). 지난 값에서 시작한다
 *  아래: [다음] [세트 완료]
 * 숫자판과 달리 영상 · 큰 휴식 칸을 그대로 둔다 — 쉬는 동안 다음 세트를 맞춰도 타이머가 그 자리에 보인다.
 * 눈금에 없는 값 · 큰 폭은 [숫자로 입력](숫자판 SetPad)으로.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale, haptic } from '../../ui';
import { t as tx } from '../../i18n';
import { wheelIdx, wheelVal, type WheelSpec } from '../../utils/setPad';

/** 눈금 하나의 폭(px) */
export const WHEEL_TICK = 14;

/** 눈금 줄 — 걸음이 같으면 다시 그리지 않는다(눈금 수백 개) */
const Ticks = memo(function Ticks({ step, count, major: majorN, mid: midN }: WheelSpec) {
  useThemeMode();
  const spec = { step, count, major: majorN, mid: midN };
  const items = [];
  for (let i = 0; i < spec.count; i++) {
    const major = i % spec.major === 0;
    const mid = !major && spec.mid > 0 && i % spec.mid === 0;
    items.push(
      <View key={i} style={w.tick}>
        <View style={[w.line, major ? w.lineMajor : mid ? w.lineMid : null]} />
        {major ? <View style={w.tickLabelBox}><Text noTr style={w.tickLabel} numberOfLines={1} maxFontSizeMultiplier={1.1}>{wheelVal(i, spec)}</Text></View> : null}
      </View>,
    );
  }
  return <View style={w.ticks}>{items}</View>;
});

export function SetWheel({
  cellKey, label, unit, value, spec, setDone, lastCell, nextFirst, onChange, onKeys, onNext, onDone, onClose, onRemove,
}: {
  /** 칸이 바뀌면 눈금 위치를 다시 잡는다 */
  cellKey: string;
  /** 지금 칸 — '1세트 무게' */
  label: string;
  /** 'kg' · '회' · '초' */
  unit: string;
  /** 칸의 값(비었으면 흐리게 보이던 값, 그것도 없으면 0) */
  value: number;
  spec: WheelSpec;
  setDone: boolean;
  lastCell: boolean;
  /** 다음 칸(횟수)이 아직 비었다 — 빨간 버튼이 '세트 완료'가 아니라 '다음'이 된다(12/24 검수: 횟수가 빈 채로 '세트 완료'가 주인공이었다) */
  nextFirst?: boolean;
  onChange: (v: number) => void;
  onKeys: () => void;
  onNext: () => void;
  onDone: () => void;
  onClose: () => void;
  /** 끝낸 세트를 고치는 중에만 보이는 휴지통 — 이 세트 지우기(12/25: '길게 눌러 삭제' 안내 글 대신 조작을 보이게). 세트가 하나뿐이면 주지 않는다 */
  onRemove?: () => void;
}) {
  useThemeMode();
  const ref = useRef<ScrollViewInstance>(null);
  const [half, setHalf] = useState(0);
  const idx0 = wheelIdx(value, spec);
  // 지금 가운데에 온 눈금. 처음엔 값의 눈금 — 값이 눈금 사이(77kg, 걸음 2.5)여도 굴리기 전에는 값을 바꾸지 않는다
  const at = useRef(idx0);
  // 자리를 잡기 전에 오는 스크롤(0 에서 시작)을 값으로 읽지 않게 — 자리를 잡았거나 손가락으로 끌기 시작하면 켠다
  const armed = useRef(false);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // 칸이 바뀌었거나(다른 세트 · 무게↔횟수) 처음 폭을 알았을 때 그 값의 눈금으로
  useEffect(() => {
    if (!half) return;
    at.current = idx0;
    armed.current = idx0 === 0;
    const x = idx0 * WHEEL_TICK;
    ref.current?.scrollTo({ x, y: 0, animated: false });
    const t = setTimeout(() => { ref.current?.scrollTo({ x, y: 0, animated: false }); armed.current = true; }, 80);
    return () => clearTimeout(t);
    // 값이 바뀔 때마다 다시 잡지 않는다 — 굴리는 중에 눈금이 튄다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellKey, half, spec.step]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.max(0, Math.min(spec.count - 1, Math.round(e.nativeEvent.contentOffset.x / WHEEL_TICK)));
    if (!armed.current) { if (i === at.current) armed.current = true; return; }
    if (i === at.current) return;
    at.current = i;
    haptic.select();
    changeRef.current(Number(wheelVal(i, spec)));
  };
  const nudge = (d: number) => {
    const i = Math.max(0, Math.min(spec.count - 1, at.current + d));
    if (i === at.current) return;
    at.current = i;
    armed.current = true;
    ref.current?.scrollTo({ x: i * WHEEL_TICK, y: 0, animated: true });
    changeRef.current(Number(wheelVal(i, spec)));
  };

  const shown = `${value}`;
  return (
    <View style={w.wrap} accessibilityLabel={tx('굴림자')}>
      <View style={w.head}>
        <Text style={w.label} numberOfLines={1}>{label}</Text>
        <View style={w.valueBox} pointerEvents="none">
          <Text noTr style={w.value} maxFontSizeMultiplier={1.2}>{shown}</Text>
          <Text noTr style={w.unit}>{unit}</Text>
        </View>
        <View style={w.headBtns}>
          <PressableScale haptic="select" style={w.iconBtn} hitSlop={6} onPress={onKeys} accessibilityRole="button" accessibilityLabel={tx('숫자로 입력')}>
            <Ionicons name="keypad-outline" size={18} color={colors.ink} />
          </PressableScale>
          <PressableScale haptic={false} style={w.iconBtn} hitSlop={6} onPress={onClose} accessibilityRole="button" accessibilityLabel={tx('굴림자 닫기')}>
            <Ionicons name="chevron-down" size={20} color={colors.mid} />
          </PressableScale>
        </View>
      </View>

      <View style={w.ruler} onLayout={(e: LayoutChangeEvent) => setHalf(e.nativeEvent.layout.width / 2)}>
        {half > 0 ? (
          <ScrollView
            ref={ref}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={WHEEL_TICK}
            decelerationRate="fast"
            scrollEventThrottle={16}
            contentOffset={{ x: idx0 * WHEEL_TICK, y: 0 }}
            contentContainerStyle={{ paddingHorizontal: half - WHEEL_TICK / 2 }}
            onScroll={onScroll}
            onScrollBeginDrag={() => { armed.current = true; }}
            keyboardShouldPersistTaps="always"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={tx('눈금')}
            accessibilityValue={{ text: `${shown}${unit}` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(ev) => nudge(ev.nativeEvent.actionName === 'increment' ? 1 : -1)}
          >
            <Ticks step={spec.step} count={spec.count} major={spec.major} mid={spec.mid} />
          </ScrollView>
        ) : null}
        <View style={w.marker} pointerEvents="none" />
      </View>

      <View style={w.btns}>
        {nextFirst && !lastCell && !setDone ? (
          // 횟수가 비어 있다 — 지금 할 일은 '다음'(횟수 맞추기) 하나다. '세트 완료'는 횟수 칸에서 나온다
          <PressableScale haptic="select" style={[w.btn, w.btnDone]} onPress={onNext}
            accessibilityRole="button" accessibilityLabel={tx('다음 칸')}>
            <Text style={w.doneTxt} maxFontSizeMultiplier={1.2}>다음</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.onRed} />
          </PressableScale>
        ) : (
          <>
            {setDone && onRemove ? (
              <PressableScale haptic="select" style={[w.btn, w.btnIcon]} onPress={onRemove}
                accessibilityRole="button" accessibilityLabel={tx('이 세트 삭제')}>
                <Ionicons name="trash-outline" size={18} color={colors.mid} />
              </PressableScale>
            ) : null}
            <PressableScale haptic="select" style={[w.btn, w.btnSoft]} onPress={onNext} disabled={lastCell}
              accessibilityRole="button" accessibilityLabel={tx('다음 칸')} accessibilityState={{ disabled: lastCell }}>
              <Text style={w.btnTxt} maxFontSizeMultiplier={1.2}>다음</Text>
            </PressableScale>
            <PressableScale haptic={false} style={[w.btn, w.btnDone]} onPress={onDone}
              accessibilityRole="button" accessibilityLabel={setDone ? tx('확인') : tx('세트 완료')}>
              {setDone ? null : <Ionicons name="checkmark" size={20} color={colors.onRed} />}
              <Text style={w.doneTxt} maxFontSizeMultiplier={1.2}>{setDone ? '확인' : '세트 완료'}</Text>
            </PressableScale>
          </>
        )}
      </View>
    </View>
  );
}

const w = themed(() => StyleSheet.create({
  wrap: { paddingTop: 8, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', height: 32 },
  label: { flex: 1, minWidth: 0, fontSize: 12, color: colors.muted },
  // 값은 눈금자의 가운데 표시 바로 위 — 줄 가운데에 겹쳐 둔다
  valueBox: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 3 },
  value: { fontFamily: FONT.num, fontSize: 28, lineHeight: 32, color: colors.ink, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 12, color: colors.muted },
  headBtns: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 36, height: 32, borderRadius: 12, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  ruler: { height: 46, borderRadius: 12, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  ticks: { flexDirection: 'row', height: 46 },
  tick: { width: WHEEL_TICK, alignItems: 'center' },
  line: { width: 1.5, height: 10, marginTop: 6, borderRadius: 1, backgroundColor: colors.line2 },
  lineMid: { height: 15, backgroundColor: colors.muted },
  lineMajor: { height: 20, width: 2, backgroundColor: colors.mid },
  tickLabelBox: { position: 'absolute', top: 28, left: (WHEEL_TICK - 44) / 2, width: 44, alignItems: 'center' },
  tickLabel: { fontFamily: FONT.num, fontSize: 11, lineHeight: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  // 가운데 표시 — 여기 온 눈금이 값
  marker: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1, backgroundColor: colors.red },
  btns: { flexDirection: 'row', gap: 6 },
  btn: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  btnSoft: { flex: 1, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line },
  btnIcon: { width: 46, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line },
  btnTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  btnDone: { flex: 2, backgroundColor: colors.red },
  doneTxt: { fontSize: 14, fontWeight: '800', color: colors.onRed },
}));
