/**
 * 언어 고르기 — 설정 › 화면, 내 몸 탭 아래(2026-12-05 다국어). 고르면 화면을 새로 만들고 지금 화면으로 돌아온다(src/i18n).
 * 언어 이름(한국어 · English)은 번역하지 않는다 — 어느 언어로 보고 있든 자기 언어를 찾을 수 있게.
 */
import { StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { Segmented, haptic } from '../ui';
import { chooseLang, deviceLang, LANG_NAME, t, useLangStore, type LangPref } from '../i18n';

export function LanguagePicker({ bare }: { bare?: boolean }) {
  useThemeMode();
  const pref = useLangStore((st) => st.pref);
  const path = usePathname();
  const options = [
    { value: 'system', label: t('기기 설정 ({lang})', { lang: LANG_NAME[deviceLang()] }) },
    { value: 'ko', label: LANG_NAME.ko },
    { value: 'en', label: LANG_NAME.en },
    { value: 'ja', label: LANG_NAME.ja },
    { value: 'zh', label: LANG_NAME.zh },
  ] as const satisfies readonly { value: LangPref; label: string }[];
  return (
    <View style={bare ? undefined : s.card}>
      {/* 제목은 두 언어를 같이 적는다 — 모르는 언어로 바뀌어도 여기를 찾을 수 있게 */}
      <Text style={s.title}>언어 · Language</Text>{/* i18n-skip */}
      <Segmented<LangPref>
        label="Language"
        options={options}
        value={pref}
        onChange={(v) => {
          haptic.select();
          chooseLang(v, path);
        }}
      />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { backgroundColor: colors.panel, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.line },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 10 },
}));
