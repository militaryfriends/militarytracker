/** 상자의 머리 : 왼쪽에 제목, 오른쪽에 상자 윗변을 딛고 선 2D 코치. 대기자 상자(구독 화면)와 목표 몸에 닿은 체크인이 같이 쓴다 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from './Text';
import TourCoach from './TourCoach';
import { BUST, THUMB } from '../utils/tourCoach';
import { colors, themed, useThemeMode } from '../theme';

export function CoachHead({ title }: { title: string }) {
  useThemeMode();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const h = w && w < 310 ? BUST : THUMB;
  return (
    <View style={{ height: h + 14, justifyContent: 'flex-end', marginTop: 4 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Text style={s.title}>{title}</Text>
      {w ? <TourCoach stand={{ pose: h === THUMB ? 'thumb' : 'nod', h }} right={w + 10} bottom={h + 14} reduce={!!reduce} /> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  title: { fontSize: 19, lineHeight: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, marginRight: 158, marginBottom: 14 },
}));
