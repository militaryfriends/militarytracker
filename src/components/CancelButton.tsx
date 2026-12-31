/**
 * 구독 화면의 큰 취소 버튼(12/29 대표 "대문짝만한"). 구독 화면과 '취소는 어디서 해요?' 미리 보기(CancelPeek)가 같은 것을 그린다 :
 * 미리 보여 준 것과 실제가 달라지지 않게 모양은 여기 한 곳에만 둔다.
 */
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';

/** free 무료 기간 · paid 돈을 내는 동안 */
export type CancelKind = 'free' | 'paid';

/** onPress 가 없으면 그림이다(미리 보기) */
export function CancelButton({ kind, onPress }: { kind: CancelKind; onPress?: () => void }) {
  useThemeMode();
  const label = kind === 'free' ? <Text style={s.free}>취소하기</Text> : <Text style={s.paid}>구독 관리 · 해지</Text>;
  return onPress ? <PressableScale style={s.btn} onPress={onPress} accessibilityRole="button">{label}</PressableScale> : <View style={s.btn}>{label}</View>;
}

const s = themed(() => StyleSheet.create({
  btn: {
    // '대문짝만한 취소 버튼'이라고 말했으니 정말 크게(12/29 대표)
    minHeight: 64, borderRadius: 20, borderWidth: 1.5, borderColor: colors.mid,
    alignItems: 'center', justifyContent: 'center', marginTop: 14,
  },
  free: { fontSize: 20, fontWeight: '800', color: colors.ink },
  paid: { fontSize: 16, fontWeight: '800', color: colors.ink },
}));
