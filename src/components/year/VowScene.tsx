/**
 * 새해 장면 2 : 다짐 한 줄(12/29 대표 승인). 고르거나 직접 쓰고, 건너뛰어도 된다.
 * 다짐은 이 기기에만 적는다(services/year.ts). 위기 · 먹는 문제로 읽힌 말은 적지 않고 지금 있는 안내(coachCare)로 답한다.
 */
import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { DURATION, FONT, haptic, PressableScale, PRESS_SCALE } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { getLang, t } from '../../i18n';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { noteCare } from '../../services/coachTalkNow';
import { vowText } from '../../services/year';
import { careReply } from '../../utils/coachCare';
import { cleanVow, VOW_MAX, vowPicks, VOWS, vowStop, YEAR, type Vow } from '../../utils/year2027';
import { CoachLine } from './CoachLine';

export function VowScene({ today, young, heightCm, first, big, size, edit, why, had, onVow, onSkip, onDone }: {
  today: string; young: boolean; heightCm: number | null;
  /** 아직 한 번도 운동하지 않았다 */
  first: boolean;
  /** 장면 1을 꾹 눌러 넘어왔다 : 2027 이 가운데서 크게 떴다가 제자리로 올라간다 */
  big: boolean;
  size: { width: number; height: number };
  /** 회원이 고쳐 쓰려고 열었다 · 그때 적혀 있던 말 */
  edit?: boolean; had?: Vow | null;
  /** 새해가 아닌 때 : 왜 시작했는지로 묻는다(12/30 케어 ⑦) */
  why?: boolean;
  onVow: (v: Vow) => void;
  /** 안 적겠다(닫기는 onDone) */
  onSkip: () => void;
  onDone: () => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const keys = useKeyboardInset();
  const reduce = !!useReducedMotion();
  const w = Math.min(size.width, 480);
  const low = size.height < 700;
  const [vow, setVow] = useState<Vow | null>(edit ? had ?? null : null);
  const [done, setDone] = useState(false);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [no, setNo] = useState<string | null>(null);
  const [care, setCare] = useState<{ text: string; warning: string; again: boolean } | null>(null);

  const show = big && !reduce;
  const up = useSharedValue(show ? 0 : 1);
  useEffect(() => { up.value = withDelay(620, withTiming(1, { duration: 520, easing: Easing.inOut(Easing.cubic) })); }, [up]);
  const lift = Math.round(size.height * 0.3);
  const year = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - up.value) * lift }, { scale: 1 + (1 - up.value) * 0.35 }] }));
  // 2027 이 제자리에 올라간 뒤에 나온다. 글자끼리 겹쳐 보이지 않게
  const rest = useAnimatedStyle(() => ({ opacity: Math.max(0, up.value * 4 - 3) }));

  const skip = () => { if (!edit) onSkip(); onDone(); };
  const leave = () => {
    if (care?.again) setCare(null);
    else if (care) onDone();
    else if (writing) { setWriting(false); setNo(null); } else if (vow) onDone(); else skip();
  };
  useEffect(() => {
    const b = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => b.remove();
  });

  /** 적은 말을 막 저장한 때 — 두 번 누른 손가락이 그 자리에 다시 뜬 고르기 줄을 눌러, 쓴 말이 '여름에 자신 있게 벗는 몸'으로 바뀌었다(12/31) */
  const wroteAt = useRef(0);
  const take = (v: Vow) => { haptic.set(); setVow(v); setDone(true); onVow(v); };
  const write = () => {
    const said = cleanVow(text);
    if (!said) return;
    const stop = vowStop(said, heightCm);
    if (stop?.care) {
      // 적은 말은 어디에도 남기지 않는다. 언제였는지만 적어 한동안 부추기지 않는다
      noteCare(stop.care, Date.now());
      setText('');
      setCare({ ...careReply(stop.care, getLang()), again: stop.again });
      if (!stop.again) onSkip();
      return;
    }
    if (stop) { setNo(t('굶거나 무리하는 길은 제가 같이 못 가요. 건강하게 이루고 싶은 것으로 하나만 적어 주실래요?')); return; }
    setNo(null);
    setWriting(false);
    wroteAt.current = Date.now();
    take({ on: today, text: said });
  };

  const rows = vowPicks(young);
  return (
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.root, { width: w, paddingTop: insets.top + (low ? 8 : 26) }]}>
        {care ? null : (
          <Animated.View entering={show ? FadeIn.duration(DURATION.base) : undefined} style={year}>
            {why ? <Text style={s.why} maxFontSizeMultiplier={1.2} accessibilityRole="header">{t('왜 시작하셨어요?')}</Text>
              : <Text noTr style={[s.year, (low || writing) && s.yearLow]} maxFontSizeMultiplier={1}>{String(YEAR)}</Text>}
          </Animated.View>
        )}
        <Animated.View style={[s.fill, rest]}>
          {care ? (
            <ScrollView contentContainerStyle={s.care} accessibilityRole="alert">
              <Text noTr style={s.careTxt}>{care.text}</Text>
              <Text noTr style={s.careWarn}>{care.warning}</Text>
              <PressableScale style={s.close} onPress={leave} accessibilityRole="button"><Text style={s.closeTxt}>{care.again ? t('다시 쓸게요') : t('닫기')}</Text></PressableScale>
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={[s.list, { paddingBottom: 16 + keys }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.ask} maxFontSizeMultiplier={1.3} accessibilityRole={why ? undefined : 'header'}>
                {why ? t('이루고 싶은 것 한 가지면 돼요.') : today < `${YEAR}-01-01` ? t('새해 끝에 이루고 싶은 한 가지만요.') : t('올해 끝에 이루고 싶은 한 가지만요.')}
              </Text>
              {writing ? (
                <>
                  <TextInput style={s.input} value={text} onChangeText={(v) => { setText(v); setNo(null); }} maxLength={VOW_MAX} autoFocus
                    placeholder={t(VOWS[rows[0]])} placeholderTextColor={colors.muted} returnKeyType="done" onSubmitEditing={write}
                    accessibilityLabel={why ? t('시작한 이유') : t('올해 이루고 싶은 한 가지')} maxFontSizeMultiplier={1.3} />
                  {no ? <Text noTr style={s.no} accessibilityRole="alert">{no}</Text> : null}
                  <PressableScale style={[s.save, !cleanVow(text) && s.off]} onPress={write} disabled={!cleanVow(text)} dimDisabled={false} accessibilityRole="button">
                    <Text style={s.saveTxt} maxFontSizeMultiplier={1.3}>{t('이 말로 적어 둘게요')}</Text>
                  </PressableScale>
                  <PressableScale style={s.skip} onPress={() => { setWriting(false); setNo(null); }} accessibilityRole="button">
                    <Text style={s.skipTxt} maxFontSizeMultiplier={1.3}>{t('돌아가기')}</Text>
                  </PressableScale>
                </>
              ) : (
                <>
                  <View accessibilityRole="radiogroup" style={s.rows}>
                    {rows.map((k) => {
                      const on = !!vow && 'pick' in vow && vow.pick === k;
                      return (
                        <PressableScale key={k} scaleTo={PRESS_SCALE.card} haptic={false} style={[s.row, on && s.rowOn]} onPress={() => { if (Date.now() - wroteAt.current > 700) take({ on: today, pick: k }); }}
                          accessibilityRole="radio" accessibilityState={{ checked: on }}>
                          <Text style={[s.rowTxt, on && s.rowTxtOn]} maxFontSizeMultiplier={1.3}>{t(VOWS[k])}</Text>
                        </PressableScale>
                      );
                    })}
                    {(() => {
                      const mine = vow && 'text' in vow ? vowText(vow) : null;
                      return (
                        <PressableScale scaleTo={PRESS_SCALE.card} style={[s.row, s.own, !!mine && s.rowOn]} onPress={() => { setText(mine ?? ''); setWriting(true); }}
                          accessibilityRole="radio" accessibilityState={{ checked: !!mine }}>
                          <Text noTr style={[s.rowTxt, mine ? s.rowTxtOn : s.ownTxt]} maxFontSizeMultiplier={1.3}>{mine ?? t('직접 쓸게요')}</Text>
                        </PressableScale>
                      );
                    })()}
                  </View>
                  {done ? null : (
                    <PressableScale style={s.skip} onPress={skip} accessibilityRole="button">
                      <Text noTr style={s.skipTxt} maxFontSizeMultiplier={1.3}>{edit ? t('돌아가기') : t('건너뛸게요')}</Text>
                    </PressableScale>
                  )}
                </>
              )}
            </ScrollView>
          )}
          {vow && done && !writing && !care ? (
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(DURATION.base)} style={[s.sheet, { marginBottom: insets.bottom + (low ? 10 : 20) }]}>
              <CoachLine text={why ? t('적어 뒀어요. 쉬다 오신 날에 이 말 그대로 돌려드릴게요.') : t('적어 뒀어요. 흔들리는 날에 이 말 그대로 돌려드릴게요.')} />
              <PressableScale style={s.go} onPress={onDone} accessibilityRole="button">
                <Text noTr style={s.goTxt} maxFontSizeMultiplier={1.3}>{edit ? t('닫기') : first ? t('첫 운동 보러 가기') : t('오늘 운동 보러 가기')}</Text>
              </PressableScale>
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  root: { flex: 1, alignSelf: 'center' },
  year: { fontFamily: FONT.num, fontSize: 118, lineHeight: 122, color: colors.ink, textAlign: 'center' },
  why: { fontSize: 30, lineHeight: 40, fontWeight: '800', color: colors.ink, textAlign: 'center', letterSpacing: -0.5, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 },
  yearLow: { fontSize: 78, lineHeight: 82 },
  list: { paddingHorizontal: 20, paddingBottom: 16 },
  ask: { fontSize: 17, lineHeight: 25, fontWeight: '600', color: colors.mid, textAlign: 'center', marginBottom: 18 },
  rows: { gap: 10 },
  row: { minHeight: 58, borderRadius: 18, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 14, backgroundColor: colors.panel2, borderWidth: 2, borderColor: colors.panel2 },
  rowOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  rowTxt: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.ink },
  rowTxtOn: { fontWeight: '800', color: colors.ink },
  own: { backgroundColor: colors.panel, borderColor: colors.line },
  ownTxt: { color: colors.mid },
  skip: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  skipTxt: { fontSize: 15, fontWeight: '600', color: colors.mid },
  input: { minHeight: 58, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, fontSize: 17, fontWeight: '700', color: colors.ink, backgroundColor: colors.panel2, borderWidth: 2, borderColor: colors.ink },
  no: { fontSize: 14, lineHeight: 21, color: colors.ink, marginTop: 12 },
  save: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 14, backgroundColor: colors.red },
  off: { opacity: 0.4 },
  saveTxt: { fontSize: 16.5, fontWeight: '800', color: colors.onRed, textAlign: 'center' },
  care: { paddingHorizontal: 22, paddingTop: 30, paddingBottom: 30, gap: 14 },
  careTxt: { fontSize: 16.5, lineHeight: 26, color: colors.ink },
  careWarn: { fontSize: 14.5, lineHeight: 22, fontWeight: '700', color: colors.ink, backgroundColor: colors.panel2, borderRadius: 14, padding: 14 },
  close: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.line2 },
  closeTxt: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  sheet: { marginHorizontal: 14, backgroundColor: colors.panel2, borderRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 },
  go: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: colors.red },
  goTxt: { fontSize: 16.5, fontWeight: '800', color: colors.onRed, textAlign: 'center' },
}));
