/** 밑줄 탭 — 고른 것을 밑줄로 보인다(알약 칩은 쓰지 않는다, 대표 규칙). 좁으면 다음 줄로 넘어간다. 관리자 목록의 거르기에 쓴다 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';

export function LineTabs<T extends string>({ options, value, onChange, style }: {
  options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle>;
}) {
  useThemeMode();
  return (
    <View style={[s.tabs, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale key={o.value} haptic="select" onPress={() => onChange(o.value)} style={[s.tab, on && s.tabOn]}
            accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[s.txt, on && s.txtOn]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: colors.ink },
  txt: { fontSize: 13.5, fontWeight: '600', color: colors.muted },
  txtOn: { color: colors.ink, fontWeight: '700' },
}));
