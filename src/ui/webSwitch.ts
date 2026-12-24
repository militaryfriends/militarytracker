import { Platform } from 'react-native';
import { colors, getThemeMode } from '../theme/tokens';

/**
 * 웹(react-native-web)의 Switch 는 켰을 때 손잡이 색을 thumbColor 가 아니라 activeThumbColor 에서 읽는다.
 * 안 주면 기본 청록(#009688)이 나와 모노 화면에 색이 하나 더 생긴다(11/27 화면 점검). 앱(iOS · Android)에는 없는 속성이라 웹에서만 넣는다.
 *   <Switch thumbColor={on ? colors.bg : colors.mid} {...webSwitch(colors.bg)} />
 */
type SwitchColors = { activeThumbColor?: string; thumbColor?: string; trackColor?: { false: string; true: string } };

/**
 * 안드로이드 다크(12/24 실제 유저 점검) — 손잡이가 판보다 커서, '흰 판 + 바탕색 손잡이'면 검은 손잡이가 검은 카드에 묻혀
 * 켠 스위치가 잘린 흰 조각처럼 보였다(끈 스위치의 흰 손잡이가 오히려 켜진 것 같았다). 손잡이는 늘 흰색, 켠 판은 앱 포인트 빨강.
 * iOS 는 손잡이가 판 안에 있어 그대로 둔다. 모든 Switch 가 이 값을 맨 뒤에 펼쳐 쓴다.
 */
export const webSwitch = (onThumb: string): SwitchColors => {
  if (Platform.OS === 'web') return { activeThumbColor: onThumb };
  if (Platform.OS === 'android' && getThemeMode() === 'dark') return { thumbColor: '#FFFFFF', trackColor: { false: colors.panel3, true: colors.red } };
  return {};
};
