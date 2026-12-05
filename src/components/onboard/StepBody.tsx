/**
 * O3 현재 체형 상세 — 키·체중만 = 정확도 기본, + 허리 = 좋음, + 인바디 = 높음.
 * 입력이 늘 때마다 정확도 미터가 한 칸씩 차오른다(입력할수록 정확해진다는 걸 눈으로 보이게).
 * 허리는 권장(건너뛸 수 있다), 인바디는 토글(기본 꺼짐).
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Text } from '../Text';
import { webSwitch } from '../../ui/webSwitch';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../../theme';
import { SPRING, haptic, PressableScale } from '../../ui';
import { ACCURACY_LABEL, type Accuracy } from '../../utils/bodyComp';
import { parseNum } from '../../utils/body';
import type { InbodyDraft } from '../../stores/onboardDraft';
import { StepHead } from './basicSteps';
import { o } from './styles';
import { t } from '../../i18n';

export interface BodyErrors {
  waist?: string | null;
  bf?: string | null;
  smm?: string | null;
  date?: string | null;
  /** 경고 — 진행은 된다 */
  stale?: boolean;
}

const LEVEL: Record<Accuracy, number> = { basic: 1, good: 2, high: 3 };

export function AccuracyMeter({ accuracy, compact = false }: { accuracy: Accuracy; compact?: boolean }) {
  useThemeMode();
  const n = LEVEL[accuracy];
  if (compact) {
    // 결과 화면용 한 줄 — "정확도 ●●○ 좋음"
    return (
      <View style={m.compact} accessibilityRole="text" accessibilityLabel={t('정확도 {ACCURACY_LABEL}', { ACCURACY_LABEL: ACCURACY_LABEL[accuracy] })}>
        <Text style={m.compactLabel}>정확도</Text>
        {[1, 2, 3].map((i) => <View key={i} style={[m.dot, i <= n && m.dotOn]} />)}
        <Text style={m.compactValue}>{ACCURACY_LABEL[accuracy]}</Text>
      </View>
    );
  }
  return (
    <View style={m.row} accessibilityRole="text" accessibilityLabel={t('정확도 {ACCURACY_LABEL}', { ACCURACY_LABEL: ACCURACY_LABEL[accuracy] })}>
      <Text style={m.label}>정확도</Text>
      <View style={m.bars}>
        {[1, 2, 3].map((i) => <Bar key={i} on={i <= n} />)}
      </View>
      <Text style={m.value}>{ACCURACY_LABEL[accuracy]}</Text>
    </View>
  );
}

function Bar({ on }: { on: boolean }) {
  useThemeMode();
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(on ? 1 : 0, SPRING.fill);
  }, [on, v]);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: v.value }] }));
  return (
    <View style={m.bar}>
      <Animated.View style={[m.fill, fill]} />
    </View>
  );
}

export function StepBody({
  num, total, waist, inbody, accuracy, errors, onWaist, onInbody, mismatch,
}: {
  num: number;
  total: number;
  waist: string;
  /** 허리 · 체중이 서로 안 맞을 때 확인 안내(막지 않는다) */
  mismatch?: string | null;
  inbody: InbodyDraft;
  accuracy: Accuracy;
  errors: BodyErrors;
  onWaist: (v: string) => void;
  onInbody: (v: InbodyDraft) => void;
}) {
  useThemeMode();
  const [guide, setGuide] = useState(false);
  const [inch, setInch] = useState('');
  const inchCm = parseNum(inch) * 2.54;

  return (
    <View>
      <StepHead num={num} total={total} q={'지금 몸을 조금 더\n정확하게 알려주세요'} />
      <AccuracyMeter accuracy={accuracy} />

      <View style={s.labelRow}>
        <Text style={o.label}>허리둘레 (cm) · 권장</Text>
        <PressableScale onPress={() => setGuide(true)} hitSlop={10} accessibilityRole="button">
          <Text style={s.link}>재는 법</Text>
        </PressableScale>
      </View>
      <TextInput
        style={[o.input, errors.waist && o.inputErr]}
        placeholder={t('예: 84')} placeholderTextColor={colors.muted} keyboardType="decimal-pad"
        value={waist} onChangeText={onWaist} accessibilityLabel={t('허리둘레 (cm)')}
      />
      {errors.waist ? <Text style={o.err}>{errors.waist}</Text> : <Text style={s.hint}>배꼽 높이에서, 숨을 내쉬고, 줄자가 파고들지 않게 재요. 바지 사이즈와 달라요.</Text>}
      {!errors.waist && mismatch ? <Text style={o.warn} accessibilityLiveRegion="polite">{mismatch}</Text> : null}
      {/* 11/23 체형 추정 오차 보완 2 — 허리가 없으면 키 · 체중만으로 추정해 근육형 · 복부형 오차가 커진다 */}
      {!errors.waist && !waist.trim() && !inbody.on ? (
        <Text style={o.warn}>허리를 비우면 키·체중만으로 추정해요. 근육이 많은 몸은 체지방이 높게, 배가 나온 몸은 낮게 나올 수 있어요.</Text>
      ) : null}

      <View style={s.toggle}>
        <View style={{ flex: 1 }}>
          <Text style={s.toggleTitle}>인바디 결과가 있어요</Text>
          <Text style={s.toggleSub}>있으면 예측이 훨씬 정확해져요</Text>
        </View>
        <Switch
          value={inbody.on}
          onValueChange={(v) => { haptic.select(); onInbody({ ...inbody, on: v }); }}
          trackColor={{ false: colors.line2, true: colors.ink }}
          thumbColor={inbody.on ? colors.bg : colors.mid}
          {...webSwitch(colors.bg)}
          accessibilityLabel={t('인바디 결과가 있어요')}
        />
      </View>

      {inbody.on ? (
        <View>
          <View style={o.grid2}>
            <View style={{ flex: 1 }}>
              <Text style={o.label}>체지방률 (%)</Text>
              <TextInput style={[o.input, errors.bf && o.inputErr]} placeholder="22.5" placeholderTextColor={colors.muted}
                keyboardType="decimal-pad" value={inbody.bf} onChangeText={(v) => onInbody({ ...inbody, bf: v })}
                accessibilityLabel={t('체지방률 (%)')} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={o.label}>골격근량 (kg)</Text>
              <TextInput style={[o.input, errors.smm && o.inputErr]} placeholder="32.1" placeholderTextColor={colors.muted}
                keyboardType="decimal-pad" value={inbody.smm} onChangeText={(v) => onInbody({ ...inbody, smm: v })}
                accessibilityLabel={t('골격근량 (kg)')} />
            </View>
          </View>
          {errors.bf ? <Text style={o.err}>{errors.bf}</Text> : null}
          {errors.smm ? <Text style={o.err}>{errors.smm}</Text> : null}
          <Text style={o.label}>측정일</Text>
          <TextInput style={[o.input, errors.date && o.inputErr]} placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted}
            keyboardType="numbers-and-punctuation" value={inbody.date} onChangeText={(v) => onInbody({ ...inbody, date: v })}
            maxLength={10} accessibilityLabel={t('측정일 (YYYY-MM-DD)')} />
          {errors.date ? <Text style={o.err}>{errors.date}</Text> : errors.stale ? <Text style={o.warn}>오래된 결과는 정확도가 떨어져요</Text> : null}
        </View>
      ) : null}

      <Modal visible={guide} transparent animationType="slide" onRequestClose={() => setGuide(false)}>
        <Pressable style={s.scrim} onPress={() => setGuide(false)} accessibilityRole="button" accessibilityLabel={t('닫기')} />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>허리둘레 재는 법</Text>
          <Text style={s.sheetTxt}>배꼽 높이에서, 숨을 편하게 내쉬고, 줄자가 파고들지 않게 잽니다.</Text>
          <Text style={[o.label, { marginTop: 18 }]}>줄자가 없으면 — 바지 허리 사이즈(인치) × 2.54</Text>
          <View style={s.inchRow}>
            <TextInput style={[o.input, { flex: 1 }]} placeholder={t('예: 32')} placeholderTextColor={colors.muted}
              keyboardType="decimal-pad" value={inch} onChangeText={setInch} accessibilityLabel={t('바지 허리 사이즈 (인치)')} />
            <PressableScale dimDisabled={false}
              style={[s.inchBtn, !(inchCm > 0) && o.btnOff]}
              disabled={!(inchCm > 0)}
              onPress={() => { onWaist(String(Math.round(inchCm * 10) / 10)); setGuide(false); setInch(''); }}
              accessibilityRole="button"
            >
              <Text style={s.inchBtnTxt}>{inchCm > 0 ? t('{v}cm 넣기', { v: Math.round(inchCm * 10) / 10 }) : 'cm 로 바꾸기'}</Text>
            </PressableScale>
          </View>
          <Text style={[s.hint, { marginTop: 8 }]}>바지 사이즈는 실제 배꼽 둘레보다 작게 나오는 경우가 많아요. 줄자가 더 정확해요.</Text>
          <PressableScale style={o.textBtn} onPress={() => setGuide(false)} accessibilityRole="button">
            <Text style={[o.textBtnTxt, { textDecorationLine: 'none' }]}>닫기</Text>
          </PressableScale>
        </View>
      </Modal>
    </View>
  );
}

const m = themed(() => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.line,
  },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  compactLabel: { fontSize: 11.5, color: colors.muted, fontWeight: '600', marginRight: 2 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line2 },
  dotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  compactValue: { fontSize: 11.5, color: colors.mid, fontWeight: '800', marginLeft: 2 },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  bars: { flexDirection: 'row', gap: 4, flex: 1 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.panel3, overflow: 'hidden' },
  fill: { flex: 1, backgroundColor: colors.ink, transformOrigin: 'left' },
  value: { fontSize: 13, color: colors.ink, fontWeight: '800', minWidth: 30, textAlign: 'right' },
}));

const s = themed(() => StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  link: { fontSize: 12, color: colors.mid, fontWeight: '700', textDecorationLine: 'underline', marginBottom: 6 },
  hint: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 17 },
  toggle: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.line,
  },
  toggleTitle: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  toggleSub: { fontSize: 11.5, color: colors.muted, marginTop: 3 },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.panel, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    padding: 22, paddingBottom: 34, borderTopWidth: 1, borderColor: colors.line2,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sheetTxt: { fontSize: 14, color: colors.mid, lineHeight: 22, marginTop: 8 },
  inchRow: { flexDirection: 'row', gap: 8 },
  inchBtn: { backgroundColor: colors.ink, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  inchBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 13 },
}));
