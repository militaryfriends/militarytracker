/**
 * 로그인 · 회원가입 입력칸 — 칸 안의 이름표가 포커스되거나 값이 있으면 위로 작게 올라간다.
 * 포커스: 테두리가 밝아진다. error: 빨간 테두리. note: 칸 아래 작은 글씨(error 면 빨강). secure: 비밀번호 보기/숨기기 버튼.
 */
import { forwardRef, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions, type TextInputProps } from 'react-native';
import type { TextInputInstance } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { D, FIELD } from './palette';
import { tr } from '../../i18n';
import { Text } from '../Text';

/** 글자를 이보다 크게 해 둔 폰에서는 여기까지만 커진다 — 더 크면 이메일이 칸을 넘는다 */
const BIG_MAX = 1.6;
const PAD = Platform.OS === 'android' ? { top: 20, bottom: 2 } : { top: 22, bottom: 6 };

type Props = Omit<TextInputProps, 'style' | 'placeholder' | 'secureTextEntry'> & {
  label: string;
  error?: boolean;
  secure?: boolean;
  note?: string | null;
};

export const AuthField = forwardRef<TextInputInstance, Props>(function AuthField(
  { label, value, error = false, secure = false, note, onFocus, onBlur, ...rest },
  ref
) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  // 폰 글자 크기를 키우면 칸도 같은 비율로 키운다 — 칸 높이가 그대로라 이름표와 적은 글자가 겹쳤다(1/1, 글자 1.3배 안드로이드 11 에서 확인)
  const k = Math.min(BIG_MAX, Math.max(1, useWindowDimensions().fontScale || 1));
  const f = useSharedValue(0);
  const up = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    f.value = withTiming(focused ? 1 : 0, { duration: 180 });
  }, [focused, f]);
  useEffect(() => {
    up.value = withTiming(focused || !!value ? 1 : 0, { duration: 180, easing: Easing.bezier(0.2, 0.7, 0.2, 1) });
  }, [focused, value, up]);

  const boxStyle = useAnimatedStyle(() => ({
    borderColor: error ? FIELD.errorLine : interpolateColor(f.value, [0, 1], [D.line, FIELD.focusLine]),
    backgroundColor: interpolateColor(f.value, [0, 1], [D.panel, FIELD.focusBg]),
  }), [error]);
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(f.value, [0, 1], [D.muted, D.ink]),
    transform: [{ translateY: -10 * k * up.value }, { scale: 1 - 0.2667 * up.value }],
  }), [k]);

  const box = (
    <Animated.View style={[styles.box, { height: 56 * k }, boxStyle]}>
      <Animated.Text style={[styles.label, { top: 18 * k }, labelStyle]} numberOfLines={1} maxFontSizeMultiplier={BIG_MAX}>{tr(label)}</Animated.Text>
      <TextInput
        ref={ref}
        {...rest}
        value={value}
        secureTextEntry={secure && !shown}
        accessibilityLabel={tr(label)}
        selectionColor={D.ink}
        cursorColor={D.ink}
        keyboardAppearance="dark"
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        maxFontSizeMultiplier={BIG_MAX}
        style={[styles.input, { paddingTop: PAD.top * k, paddingBottom: PAD.bottom }, secure && { paddingRight: 52 }]}
      />
      {secure ? (
        <Pressable
          onPress={() => setShown((v) => !v)}
          hitSlop={4}
          style={[styles.eye, { top: 28 * k - 22 }]}
          accessibilityRole="button"
          accessibilityLabel={shown ? tr('비밀번호 숨기기') : tr('비밀번호 보기')}
        >
          <Ionicons name={shown ? 'eye-outline' : 'eye-off-outline'} size={20} color={D.muted} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
  // note 를 쓰는 칸은 글이 없을 때도 같은 틀이어야 한다. 틀이 바뀌면 입력칸이 새로 그려져 키보드가 닫힌다
  if (note === undefined) return box;
  return (
    <View>
      {box}
      {note ? <Text style={[styles.note, error && styles.noteBad]} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  label: {
    position: 'absolute', left: 16, fontSize: 15, lineHeight: 20,
    transformOrigin: 'left center',
  },
  input: {
    position: 'absolute', left: 0, top: 0, right: 0, bottom: 0,
    paddingHorizontal: 16,
    fontSize: 15,
    color: D.ink,
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  note: { marginTop: 6, marginLeft: 4, fontSize: 12.5, lineHeight: 18, color: D.muted },
  noteBad: { color: D.wrong },
  eye: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
