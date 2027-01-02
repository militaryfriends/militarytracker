/**
 * 세트 수 정하기(1/2 회원 의견 "세트 수를 제가 정하고 싶은데 바꾸는 곳을 못 찾겠어요") : − 3세트 +
 * 운동 탭 편집 · 루틴 직접 만들기 · 종목 화면이 같이 쓴다. 값은 PlanDay.sets 에 남는다(utils/planEdit.setDaySets).
 */
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { MAX_PLAN_SETS } from '../utils/prescription';
import { t } from '../i18n';

export function SetStepper({ n, name, onChange }: { n: number; /** 읽어 줄 종목(날) 이름 */ name: string; onChange: (n: number) => void }) {
  useThemeMode();
  const btn = (d: 1 | -1) => {
    const off = d < 0 ? n <= 1 : n >= MAX_PLAN_SETS;
    return (
      <PressableScale haptic="select" hitSlop={6} style={[s.btn, off && s.off]} disabled={off} dimDisabled={false} onPress={() => onChange(n + d)}
        accessibilityRole="button" accessibilityState={{ disabled: off }} accessibilityLabel={d < 0 ? t('{n} 세트 줄이기', { n: name }) : t('{n} 세트 늘리기', { n: name })}>
        <Ionicons name={d < 0 ? 'remove' : 'add'} size={17} color={off ? colors.line2 : colors.ink} />
      </PressableScale>
    );
  };
  return (
    <View style={s.row}>
      {btn(-1)}
      <Text style={s.n} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite">{t('{sets}세트', { sets: n })}</Text>
      {btn(1)}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  btn: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2 },
  off: { backgroundColor: 'transparent', borderColor: colors.line },
  n: { minWidth: 50, paddingHorizontal: 4, textAlign: 'center', fontSize: 13.5, fontWeight: '700', color: colors.ink },
}));
