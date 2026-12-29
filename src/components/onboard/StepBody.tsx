/**
 * O3 현재 체형 상세 — 키·체중만 = 정확도 기본, + 허리 = 좋음, + 인바디 = 높음.
 * 12/15: 첫머리에 카드 3장(인바디 있어요 / 허리 잴게요 / 줄자가 없어요)으로 길을 고르고, 고른 길의 칸만 보인다.
 * '줄자가 없어요'는 경고 없이 넘어가고 결과 화면(/project/compare)에서 내 몸 맞추기가 펼쳐진다. 엔진은 그대로.
 * 입력이 늘 때마다 정확도 미터가 한 칸씩 차오른다(입력할수록 정확해진다는 걸 눈으로 보이게).
 */
import { useContext, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '../Text';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../../theme';
import { SPRING, haptic, PressableScale, PRESS_SCALE } from '../../ui';
import { ACCURACY_LABEL, type Accuracy, type CarryBody } from '../../utils/bodyComp';
import { pct0 } from '../body/format';
import { dashDate } from '../../utils/dateInput';
import { parseNum } from '../../utils/body';
import type { BodyWay, InbodyDraft } from '../../stores/onboardDraft';
import { canNudge, scheduleWaistReminder } from '../../services/reminders';
import { ChatMode, StepHead } from './basicSteps';
import { o } from './styles';
import { t } from '../../i18n';
import { doneKey, useFieldChain } from '../../hooks/useFieldChain';

export interface BodyErrors {
  waist?: string | null;
  bf?: string | null;
  smm?: string | null;
  date?: string | null;
  /** 경고 — 진행은 된다 */
  stale?: boolean;
}

const LEVEL: Record<Accuracy, number> = { basic: 1, good: 2, high: 3 };
/** 계산 정확도가 무엇에서 나왔는지 — 결과 화면의 '정확도 ●●● 높음' 옆에 붙는다 */
const ACCURACY_WHY: Record<Accuracy, string> = {
  basic: '키 · 체중만으로 추정한 체지방이에요',
  good: '허리둘레로 추정한 체지방이에요',
  high: '인바디 수치로 계산했어요',
};

/** 카드 3장(12/15 클라이언트 요청 — 허리 화면에서 막히는 사람이 많아서 첫머리에 고르게). 세 번째는 경고 없이 넘어간다 */
const WAYS: { key: BodyWay; title: string; sub: string }[] = [
  { key: 'inbody', title: '인바디 결과가 있어요', sub: '가장 정확해요 · 체지방률 · 골격근량을 넣어요' },
  { key: 'waist', title: '허리를 잴게요', sub: '줄자 하나면 30초 · 키 · 체중만보다 정확해요' },
  { key: 'none', title: '줄자가 없어요', sub: '키 · 체중으로 먼저 시작하고, 3D 몸은 결과 화면에서 맞춰요' },
];

export function AccuracyMeter({ accuracy, compact = false, carried = false }: { accuracy: Accuracy; compact?: boolean; carried?: boolean }) {
  useThemeMode();
  const n = LEVEL[accuracy];
  if (compact) {
    // 결과 화면용 한 줄 — "정확도 ●●○ 좋음"
    return (
      <View style={m.compact} accessibilityRole="text" accessibilityLabel={t('정확도 {ACCURACY_LABEL}', { ACCURACY_LABEL: ACCURACY_LABEL[accuracy] })}>
        <Text style={m.compactLabel}>계산 정확도</Text>
        {[1, 2, 3].map((i) => <View key={i} style={[m.dot, i <= n && m.dotOn]} />)}
        <Text style={m.compactValue}>{ACCURACY_LABEL[accuracy]}</Text>
        {/* 왜 이 정확도인지 한마디(12/23) — 점 세 개만 있으면 무엇의 정확도인지 알 수 없었다 */}
        <Text style={m.compactWhy}>{carried ? '지난 체크인에서 이어서 계산했어요' : ACCURACY_WHY[accuracy]}</Text>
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
  num, total, waist, oldWaist, inbody, accuracy, errors, onWaist, onInbody, mismatch, way, onWay, carry,
}: {
  num: number;
  total: number;
  waist: string;
  /** 다시 하기에서 체중 · 성별이 바뀌어 비운 예전 허리(cm) — 칸이 비어 있을 때 '예전 값'으로 알린다 */
  oldWaist?: string | null;
  /** 허리 · 체중이 서로 안 맞을 때 확인 안내(막지 않는다) */
  mismatch?: string | null;
  inbody: InbodyDraft;
  accuracy: Accuracy;
  errors: BodyErrors;
  onWaist: (v: string) => void;
  onInbody: (v: InbodyDraft) => void;
  /** 고른 길(카드 3장, 12/15) — null 이면 아직 */
  way: BodyWay | null;
  onWay: (w: BodyWay) => void;
  /** 지난 체크인에서 이어 갈 수 있는 몸 — 있으면 첫 카드로, '줄자가 없어요'는 뺀다(셋을 넘지 않게) */
  carry?: CarryBody | null;
}) {
  useThemeMode();
  const chain = useFieldChain();
  const [guide, setGuide] = useState(false);
  const [inch, setInch] = useState('');
  const [remind, setRemind] = useState<'idle' | 'ok' | 'denied'>('idle');
  const inchCm = parseNum(inch) * 2.54;

  async function askRemind() {
    haptic.select();
    const r = await scheduleWaistReminder();
    setRemind(r === 'ok' ? 'ok' : 'denied');
  }

  // 알림을 못 보내는 곳(웹 · 옛 빌드)에서는 버튼을 숨긴다
  const remindBtn = canNudge() ? (
    remind === 'ok' ? (
      <Text style={s.remindOk} accessibilityLiveRegion="polite">{t('내일 아침 8시에 알려 드릴게요.')}</Text>
    ) : (
      <PressableScale style={s.remind} onPress={askRemind} accessibilityRole="button">
        <Text style={s.remindTxt}>내일 아침 공복에 허리 재라고 알려 주기</Text>
        {remind === 'denied' ? <Text style={s.remindSub}>알림이 꺼져 있어요. 휴대폰 설정에서 켜 주세요.</Text> : null}
      </PressableScale>
    )
  ) : null;

  const chat = useContext(ChatMode);
  const ways = carry
    ? [{ key: 'keep' as const, title: '지난 체크인에서 이어서 할게요', sub: t('체지방 약 {pct}%에서 그대로 이어 계산해요', { pct: pct0(carry.bfPct) }) }, ...WAYS.filter((w) => w.key !== 'none')]
    : WAYS;
  return (
    <View>
      <StepHead num={num} total={total} q={'지금 몸을 어떻게\n알려주실래요?'} desc="하나를 골라 주세요. 나중에 내 정보에서 언제든 바꿀 수 있어요." />

      <View style={[s.ways, chat && s.waysChat]}>
        {ways.map((w) => {
          const on = way === w.key;
          return (
            <PressableScale key={w.key} haptic="select" scaleTo={PRESS_SCALE.card} style={[s.way, chat && s.wayChat, on && s.wayOn]} onPress={() => onWay(w.key)}
              accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <View style={{ flex: 1 }}>
                <Text style={[s.wayTitle, on && s.wayTitleOn]}>{w.title}</Text>
                {/* 채팅 온보딩: 하나를 고르면 나머지 설명은 접는다 — 한 화면에 다 보이게(12/17) */}
                {!chat || !way || on ? <Text style={s.waySub}>{w.sub}</Text> : null}
              </View>
              <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>
            </PressableScale>
          );
        })}
      </View>

      {way ? <AccuracyMeter accuracy={accuracy} /> : null}

      {way === 'waist' ? (
        <View>
          <View style={s.labelRow}>
            <Text style={o.label}>허리둘레 (cm)</Text>
            <PressableScale onPress={() => setGuide(true)} hitSlop={10} accessibilityRole="button">
              <Text style={s.link}>재는 법</Text>
            </PressableScale>
          </View>
          <TextInput
            {...doneKey()}
            style={[o.input, errors.waist && o.inputErr]}
            placeholder={t('예: 84')} placeholderTextColor={colors.muted} keyboardType="decimal-pad"
            value={waist} onChangeText={onWaist} accessibilityLabel={t('허리둘레 (cm)')}
          />
          {errors.waist ? <Text style={o.err}>{errors.waist}</Text> : <Text style={s.hint}>배꼽 높이에서, 숨을 내쉬고, 줄자가 파고들지 않게 재요. 바지 사이즈와 달라요.</Text>}
          {!errors.waist && mismatch ? <Text style={o.warn} accessibilityLiveRegion="polite">{mismatch}</Text> : null}
          {!waist.trim() && oldWaist ? (
            <Text style={o.warn} accessibilityLiveRegion="polite">{t('몸무게나 성별이 바뀌어서 예전 허리 {cm}cm 는 비웠어요. 지금 다시 재서 넣어 주세요.', { cm: oldWaist })}</Text>
          ) : null}
          {!waist.trim() ? (
            <>
              <Text style={s.hint}>지금 줄자가 없으면 비워 두고 넘어가도 돼요. 키 · 체중으로 먼저 계산해요.</Text>
              {remindBtn}
            </>
          ) : null}
        </View>
      ) : null}

      {way === 'none' ? (
        <View>
          <Text style={s.noneTxt}>
            키 · 체중으로 먼저 계산해요. 다음 화면에서 3D 몸을 거울 속 내 몸과 비슷하게 맞출 수 있어요(그림만 바뀌고 숫자는 그대로예요).
          </Text>
          {remindBtn}
        </View>
      ) : null}

      {way === 'inbody' ? (
        <View>
          <View style={o.grid2}>
            <View style={{ flex: 1 }}>
              <Text style={o.label}>체지방률 (%)</Text>
              <TextInput {...chain(0)} style={[o.input, errors.bf && o.inputErr]} placeholder="22.5" placeholderTextColor={colors.muted}
                keyboardType="decimal-pad" value={inbody.bf} onChangeText={(v) => onInbody({ ...inbody, bf: v })}
                accessibilityLabel={t('체지방률 (%)')} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={o.label}>골격근량 (kg)</Text>
              <TextInput {...chain(1)} style={[o.input, errors.smm && o.inputErr]} placeholder="32.1" placeholderTextColor={colors.muted}
                keyboardType="decimal-pad" value={inbody.smm} onChangeText={(v) => onInbody({ ...inbody, smm: v })}
                accessibilityLabel={t('골격근량 (kg)')} />
            </View>
          </View>
          {errors.bf ? <Text style={o.err}>{errors.bf}</Text> : null}
          {errors.smm ? <Text style={o.err}>{errors.smm}</Text> : null}
          <Text style={o.label}>측정일</Text>
          <TextInput {...chain(2, true)} style={[o.input, errors.date && o.inputErr]} placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted}
            keyboardType="number-pad" value={inbody.date} onChangeText={(v) => onInbody({ ...inbody, date: dashDate(v) })}
            maxLength={10} accessibilityLabel={t('측정일 (YYYY-MM-DD)')} />
          {errors.date ? <Text style={o.err}>{errors.date}</Text> : errors.stale ? <Text style={o.warn}>오래된 결과는 정확도가 떨어져요</Text> : null}
        </View>
      ) : null}

      <Modal visible={guide} transparent animationType="slide" onRequestClose={() => setGuide(false)}>
        <Pressable style={s.scrim} onPress={() => setGuide(false)} accessibilityRole="button" accessibilityLabel={t('닫기')} />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>허리둘레 재는 법</Text>
          <Text style={s.sheetTxt}>배꼽 높이에서, 숨을 편하게 내쉬고, 줄자가 파고들지 않게 잽니다.</Text>
          <Text style={[o.label, { marginTop: 18 }]}>줄자가 없으면 끈이나 충전 케이블로</Text>
          <Text style={s.sheetTxt}>배꼽 높이로 한 바퀴 감아 겹치는 곳을 손가락으로 잡고, 펴서 자로 재요. 자가 없으면 A4 용지 긴 변(29.7cm)으로 몇 번인지 세면 돼요.</Text>
          <Text style={[o.label, { marginTop: 18 }]}>바지 허리 사이즈(인치) × 2.54</Text>
          <View style={s.inchRow}>
            <TextInput {...doneKey()} style={[o.input, { flex: 1 }]} placeholder={t('예: 32')} placeholderTextColor={colors.muted}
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
  compact: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  compactWhy: { fontSize: 11.5, color: colors.muted, marginLeft: 4 },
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
  ways: { gap: 10, marginTop: 4, marginBottom: 18 },
  way: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.panel, borderRadius: 20,
    paddingVertical: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.line,
  },
  wayOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  waysChat: { gap: 8, marginTop: 0, marginBottom: 10 },
  wayChat: { paddingVertical: 11, paddingHorizontal: 14, borderRadius: 16 },
  wayTitle: { fontSize: 15, fontWeight: '700', color: colors.mid },
  wayTitleOn: { color: colors.ink },
  waySub: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 17 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.ink },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.ink },
  noneTxt: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 14 },
  remind: { marginTop: 14, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  remindTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  remindSub: { fontSize: 11.5, color: colors.muted, marginTop: 4 },
  remindOk: { fontSize: 12.5, color: colors.mid, marginTop: 14, fontWeight: '600' },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 22, paddingBottom: 34, borderTopWidth: 1, borderColor: colors.line2,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sheetTxt: { fontSize: 14, color: colors.mid, lineHeight: 22, marginTop: 8 },
  inchRow: { flexDirection: 'row', gap: 8 },
  inchBtn: { backgroundColor: colors.ink, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  inchBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 13 },
}));
