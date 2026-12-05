/**
 * 유산소 기구 영상 — 앱에 같이 들어 있는 4초 반복 클립(assets/cardio, 1280×1280).
 * 종목 영상(ExerciseMedia)은 R2 에서 받지만, 유산소 3개는 작아서(합 1.8MB) 앱에 넣었다 — 오프라인에서도 보인다.
 */
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { CardioMachine } from '../data/cardio';
import { colors } from '../theme';

const CLIP: Record<CardioMachine, number> = {
  incline: require('../../assets/cardio/incline.mp4'),
  stair: require('../../assets/cardio/stair.mp4'),
  treadmill: require('../../assets/cardio/treadmill.mp4'),
};

export default function CardioMedia({ machine, rounded = 16, dim = 0, style }: {
  machine: CardioMachine; rounded?: number; dim?: number; style?: StyleProp<ViewStyle>;
}) {
  const player = useVideoPlayer(CLIP[machine], (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <View style={[s.wrap, { borderRadius: rounded }, style]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} playsInline />
      {dim > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${dim})` }]} pointerEvents="none" />}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.panel2 },
});
