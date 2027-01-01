/**
 * 구독 화면의 [이벤트 코드 입력](1/1 저녁 대표 "인스타에서 코드를 보고 직접 타이핑").
 *  · 안드로이드: 누르면 그 자리에 칸이 열린다
 *  · 아이폰: 누르면 애플의 입력 창이 뜬다. 우리 칸을 두면 심사에서 막힌다(3.1.1). 창이 닫혔는지는 알 수 없어,
 *    연 뒤에는 기다리는 말과 [코드를 넣었는데 그대로예요]를 같이 보인다
 * 무료라는 말 옆에는 늘 그 뒤의 값과 취소하는 때를 적는다(Apple 3.1.2).
 */
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { t } from '../i18n';

export function EventCode({ label, hint, fine, apple, opened, code, onCode, onSubmit, onApple, onCheck, busy, disabled }: {
  label: string; hint: string;
  /** 무료 뒤의 값 · 취소하는 때(이미 옮긴 글). 이미 쓰는 사람에게는 없다 */
  fine?: string;
  apple: boolean;
  /** 아이폰 — 애플의 입력 창을 열었다 */
  opened: boolean;
  code: string; onCode: (text: string) => void; onSubmit: () => void;
  onApple: () => void; onCheck: () => void;
  busy: boolean; disabled: boolean;
}) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const shown = !apple && (open || !!code);
  return (
    <View style={s.box}>
      <PressableScale style={s.row} disabled={disabled} dimDisabled={false} onPress={() => (apple ? onApple() : setOpen((v) => !v))}
        accessibilityRole="button" accessibilityState={apple ? { disabled } : { expanded: shown, disabled }}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{label}</Text>
          <Text style={s.hint}>{hint}</Text>
        </View>
        {apple && busy ? <ActivityIndicator color={colors.ink} />
          : <Ionicons name={apple ? 'chevron-forward' : shown ? 'chevron-up' : 'chevron-down'} size={18} color={colors.mid} />}
      </PressableScale>
      {shown ? (
        <View style={s.line}>
          <TextInput style={s.input} placeholder={t('코드')} placeholderTextColor={colors.placeholder} value={code} onChangeText={onCode}
            autoCapitalize="characters" autoCorrect={false} autoFocus={open && !code} returnKeyType="done" maxLength={40}
            onSubmitEditing={() => { if (code.trim() && !disabled) onSubmit(); }} accessibilityLabel={t('이벤트 코드')} />
          <PressableScale dimDisabled={false} style={[s.btn, !code.trim() && { opacity: 0.4 }]} disabled={disabled || !code.trim()} onPress={onSubmit}
            accessibilityRole="button" accessibilityState={{ disabled: disabled || !code.trim() }}>
            {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={s.btnTxt}>등록</Text>}
          </PressableScale>
        </View>
      ) : null}
      {apple && opened ? (
        <>
          <Text style={s.wait}>App Store 창에서 코드를 넣으시면 잠시 뒤 여기서 바로 시작돼요.</Text>
          <PressableScale style={s.check} disabled={disabled} onPress={onCheck} accessibilityRole="button">
            <Text style={s.checkTxt}>코드를 넣었는데 그대로예요</Text>
          </PressableScale>
        </>
      ) : null}
      {fine && (shown || apple) ? <Text style={s.fine}>{fine}</Text> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.line2, borderRadius: 16, paddingHorizontal: 16, marginTop: 14 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  label: { fontSize: 15, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 2 },
  line: { flexDirection: 'row', gap: 8, paddingBottom: 14 },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel, paddingHorizontal: 14, fontSize: 16, color: colors.ink },
  btn: { minHeight: 48, minWidth: 72, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnTxt: { fontSize: 14.5, fontWeight: '700', color: colors.bg },
  wait: { fontSize: 13, lineHeight: 19, color: colors.ink },
  check: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  checkTxt: { fontSize: 13, color: colors.mid, textDecorationLine: 'underline' },
  fine: { fontSize: 12, lineHeight: 18, color: colors.muted, paddingBottom: 14 },
}));
