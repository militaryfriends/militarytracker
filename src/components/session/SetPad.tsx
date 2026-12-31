/**
 * 운동 기록 숫자판(12/23) — 무게 · 횟수 칸을 누르면 시트 아래에 뜬다. 시스템 키보드는 쓰지 않는다.
 *  윗줄: 걸음(무게 −5 · −2.5 · +2.5 · +5 / 횟수 −1 · +1) — 길게 누르면 계속 바뀐다
 *  아래: 숫자 3칸 × 4줄 + 오른쪽 [지우기] [다음] [세트 완료]. 횟수가 아직 비었으면 빨간 키가 [다음]이라 회색 [다음]은 없앤다(12/25)
 * 계산은 src/utils/setPad.ts, 붙이는 곳은 SessionPlayer.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale, PRESS_SCALE } from '../../ui';
import { t as tx } from '../../i18n';
import type { PadField, PadKey } from '../../utils/setPad';
import type { PadAct } from '../../utils/setPhase';

const ROWS: (PadKey | 'close' | null)[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'close'],
];
/** 걸음을 길게 누르면 이 간격으로 되풀이한다(ms) */
const REPEAT_MS = 110;

export function SetPad({
  field, steps, setDone, act, no, lastCell, nextFirst, onKey, onStep, onNext, onDone, onClose,
}: {
  field: PadField;
  steps: number[];
  /** 고른 세트가 이미 완료됐는가 */
  setDone: boolean;
  /** 빨간 키가 하는 일 — 세트 완료 · N세트 시작 · 확인(utils/setPhase padAct, 12/31: 시작 전에는 '세트 완료'가 없다) */
  act: PadAct;
  /** 고른 세트의 번호(1 부터) */
  no: number;
  /** 마지막 세트의 횟수 칸 — [다음]이 갈 곳이 없어 흐리게 */
  lastCell: boolean;
  /** 다음 칸(횟수)이 아직 비었다 — 빨간 큰 키가 '세트 완료'가 아니라 '다음'이 된다(굴림자 SetWheel 과 같다) */
  nextFirst?: boolean;
  onKey: (k: PadKey) => void;
  onStep: (d: number) => void;
  onNext: () => void;
  onDone: () => void;
  onClose: () => void;
}) {
  useThemeMode();
  // 길게 누르기 되풀이 — 손을 떼거나 숫자판이 닫히면 멈춘다. 콜백은 렌더마다 최신으로(되풀이 중 값이 바뀐다)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;
  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  useEffect(() => stop, []);
  const main = act === 'start' ? tx('{v}세트 시작', { v: no }) : act === 'done' ? tx('세트 완료') : tx('확인');

  return (
    <View style={p.wrap} accessibilityLabel={tx('숫자판')}>
      <View style={p.steps}>
        {steps.map((d) => (
          <PressableScale key={d} haptic="select" scaleTo={PRESS_SCALE.card} style={p.step}
            onPress={() => onStep(d)}
            onLongPress={() => { stop(); timer.current = setInterval(() => stepRef.current(d), REPEAT_MS); }}
            delayLongPress={320}
            onPressOut={stop}
            accessibilityRole="button"
            accessibilityLabel={d > 0 ? tx('{n} 더하기', { n: Math.abs(d) }) : tx('{n} 빼기', { n: Math.abs(d) })}>
            <Text noTr style={p.stepTxt} maxFontSizeMultiplier={1.2}>{`${d > 0 ? '+' : '−'}${Math.abs(d)}`}</Text>
          </PressableScale>
        ))}
      </View>
      <View style={p.body}>
        <View style={p.grid}>
          {ROWS.map((row, ri) => (
            <View key={ri} style={p.row}>
              {row.map((k, ki) => {
                if (k === 'close') {
                  return (
                    <PressableScale key={ki} haptic={false} style={[p.key, p.keySoft]} onPress={onClose}
                      accessibilityRole="button" accessibilityLabel={tx('숫자판 닫기')}>
                      <Ionicons name="chevron-down" size={22} color={colors.mid} />
                    </PressableScale>
                  );
                }
                // 횟수 칸에는 소수점이 없다 — 자리는 비워 두어 숫자 위치가 무게 칸과 같게
                if (k === '.' && field === 'r') return <View key={ki} style={p.keyGap} />;
                if (k === null) return <View key={ki} style={p.keyGap} />;
                return (
                  <PressableScale key={ki} haptic={false} style={p.key} onPress={() => onKey(k)} accessibilityRole="button" accessibilityLabel={k === '.' ? tx('소수점') : k}>
                    <Text noTr style={p.keyTxt} maxFontSizeMultiplier={1.2}>{k}</Text>
                  </PressableScale>
                );
              })}
            </View>
          ))}
        </View>
        <View style={p.side}>
          <PressableScale haptic={false} style={[p.sideKey, p.keySoft]} onPress={() => onKey('back')} accessibilityRole="button" accessibilityLabel={tx('지우기')}>
            <Ionicons name="backspace-outline" size={22} color={colors.ink} />
          </PressableScale>
          {nextFirst && !lastCell && !setDone ? (
            <PressableScale haptic="select" style={[p.sideKey, p.keyDone, p.keyTall]} onPress={onNext}
              accessibilityRole="button" accessibilityLabel={tx('다음 칸')}>
              <Ionicons name="arrow-forward" size={20} color={colors.onRed} />
              <Text style={p.doneTxt} maxFontSizeMultiplier={1.2}>다음</Text>
            </PressableScale>
          ) : (
            <>
              <PressableScale haptic="select" style={[p.sideKey, p.keySoft]} onPress={onNext} disabled={lastCell}
                accessibilityRole="button" accessibilityLabel={tx('다음 칸')} accessibilityState={{ disabled: lastCell }}>
                <Text style={p.sideTxt} maxFontSizeMultiplier={1.2}>다음</Text>
              </PressableScale>
              <PressableScale haptic={false} style={[p.sideKey, p.keyDone]} onPress={onDone}
                accessibilityRole="button" accessibilityLabel={main}>
                {act === 'ok' ? null : <Ionicons name={act === 'start' ? 'play' : 'checkmark'} size={act === 'start' ? 17 : 20} color={colors.onRed} />}
                <Text noTr style={p.doneTxt} maxFontSizeMultiplier={1.2}>{main}</Text>
              </PressableScale>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const KEY_H = 46;
const GAP = 6;

const p = themed(() => StyleSheet.create({
  wrap: { paddingTop: 8, gap: GAP + 2 },
  steps: { flexDirection: 'row', gap: GAP },
  step: {
    flex: 1, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  stepTxt: { fontFamily: FONT.num, fontSize: 17, color: colors.ink, fontVariant: ['tabular-nums'] },
  body: { flexDirection: 'row', gap: GAP },
  grid: { flex: 3, gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  side: { flex: 1.15, gap: GAP },
  key: {
    flex: 1, height: KEY_H, borderRadius: 12, backgroundColor: colors.panel2,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  keyGap: { flex: 1, height: KEY_H },
  // 오른쪽 줄은 세로로 쌓인다 — 높이를 직접 준다(가로 줄의 flex: 1 을 그대로 쓰면 세로로 늘어난다)
  sideKey: {
    height: KEY_H, borderRadius: 12, backgroundColor: colors.panel2,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  keySoft: { backgroundColor: colors.panel3 },
  keyTxt: { fontFamily: FONT.num, fontSize: 22, color: colors.ink, fontVariant: ['tabular-nums'] },
  sideTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  // [세트 완료]는 오른쪽 아래 두 줄 높이 — 엄지가 닿는 자리의 가장 큰 버튼
  keyDone: { height: KEY_H * 2 + GAP, backgroundColor: colors.red, borderColor: colors.red, gap: 2 },
  // 빨간 키가 [다음]일 때 — 없앤 회색 [다음] 자리까지. 아래쪽 자리는 그대로라 같은 곳을 두 번 누르면 다음 → 세트 완료
  keyTall: { height: KEY_H * 3 + GAP * 2 },
  doneTxt: { fontSize: 13.5, fontWeight: '800', color: colors.onRed },
}));
