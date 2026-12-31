/** 새해 장면 안에서 2D 코치가 하는 말 한 줄. 그림 자리는 CoachSay 와 같다(저절로 물러나지 않는다) */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from '../Text';
import TourCoach from '../TourCoach';
import { BUST, COACH_PAD, type CoachPose } from '../../utils/tourCoach';
import { colors, themed, useThemeMode } from '../../theme';

const SEAT = { w: 116, h: BUST + COACH_PAD, right: 149 };
const K = 0.72;

/** text = 이미 옮긴 글 */
export function CoachLine({ text, pose = 'nod' }: { text: string; pose?: Exclude<CoachPose, 'thumb'> }) {
  useThemeMode();
  const reduce = !!useReducedMotion();
  const [stand] = useState(() => ({ pose, h: BUST }));
  return (
    <View style={s.row}>
      <View style={s.seat} pointerEvents="none">
        <View style={s.coach}><TourCoach stand={stand} right={SEAT.right} bottom={SEAT.h} reduce={reduce} /></View>
      </View>
      <Text noTr style={s.text} maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite">{text}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  seat: { width: SEAT.w * K, height: SEAT.h * K, overflow: 'hidden' },
  coach: { position: 'absolute', left: 0, top: 0, width: SEAT.w, height: SEAT.h, transform: [{ scale: K }], transformOrigin: '0px 0px' },
  text: { flex: 1, minWidth: 0, alignSelf: 'center', fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.ink, paddingVertical: 10 },
}));
