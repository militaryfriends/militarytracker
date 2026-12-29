/** 설정의 '코치가 부르는 이름'(12/30 케어) — 비우면 이름을 부르지 않는다. 기기에만 적는다(utils/callName.ts) */
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text } from './Text';
import { CALL_SET } from '../data/careTalk';
import { t } from '../i18n';
import { setCallName } from '../services/careNow';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { colors, themed, useThemeMode } from '../theme';
import { callName, cleanName, NAME_MAX } from '../utils/callName';

export function CallNameSetting() {
  useThemeMode();
  const set = useAppStore((s) => s.careLog?.name ?? null);
  const signup = useAuthStore((s) => s.user?.displayName ?? null);
  const now = callName(set, signup);
  const [text, setText] = useState(now);
  const [bad, setBad] = useState(false);
  // 부를 수 있는 이름이면 적는 대로 남긴다 — 칸을 벗어나지 않고 화면을 닫아도 남게
  const type = (v: string) => {
    setText(v); setBad(false);
    const clean = cleanName(v);
    if ((clean || !v.trim()) && clean !== now) setCallName(clean);
  };
  const done = () => {
    const clean = cleanName(text);
    if (text.trim() && !clean) setBad(true); else setText(clean);
  };
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <Text style={s.title}>{CALL_SET.title}</Text>
        <TextInput
          value={text}
          onChangeText={type}
          onBlur={done}
          onSubmitEditing={done}
          returnKeyType="done"
          autoCorrect={false}
          maxLength={NAME_MAX + 8}
          placeholder={t(CALL_SET.empty)}
          placeholderTextColor={colors.muted}
          maxFontSizeMultiplier={1.3}
          accessibilityLabel={t(CALL_SET.title)}
          style={s.input}
        />
      </View>
      {bad ? <Text style={[s.sub, s.bad]} accessibilityLiveRegion="polite">{CALL_SET.bad}</Text> : null}
      <Text noTr style={s.sub}>{now ? t(CALL_SET.like, { name: now }) : t(CALL_SET.none)}</Text>
    </View>
  );
}
const s = themed(() => StyleSheet.create({
  wrap: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  input: { flex: 1, minWidth: 110, minHeight: 44, textAlign: 'right', fontSize: 15, color: colors.ink, paddingVertical: 8 },
  sub: { fontSize: 11.5, lineHeight: 17, color: colors.muted },
  bad: { color: colors.wrong },
}));
