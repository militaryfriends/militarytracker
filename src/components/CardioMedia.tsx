/**
 * 유산소 기구 영상 — 앱에 같이 들어 있는 4초 반복 클립(assets/cardio, 1280×1280).
 * 종목 영상(ExerciseMedia)은 R2 에서 받지만, 유산소 3개는 작아서(합 1.8MB) 앱에 넣었다 — 오프라인에서도 보인다.
 */
import { useEffect } from 'react';
import { Image, Platform, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import type { CardioMachine } from '../data/cardio';
import { useLoopVideo } from '../hooks/useLoopVideo';
import { colors } from '../theme';

/** 영상이 있는 기구. 평지 걷기 · 자전거는 아직 없어 아이콘으로 보인다(경사 · 달리기 영상을 대신 쓰면 기구 설정과 어긋난다) */
type Filmed = Exclude<CardioMachine, 'walk' | 'bike'>;
export const hasClip = (m: CardioMachine): m is Filmed => m !== 'walk' && m !== 'bike';
const CLIP: Record<Filmed, number> = {
  incline: require('../../assets/cardio/incline.mp4'),
  stair: require('../../assets/cardio/stair.mp4'),
  treadmill: require('../../assets/cardio/treadmill.mp4'),
};
/** 각 클립의 첫 장면(960×960, 20~30KB). 안드로이드는 앱에 돌아오면 영상을 다시 넣는데, 그려질 때까지 칸이 비지 않게 덮는다(12/28). 클립을 바꾸면 이것도 새로 뽑는다 */
const STILL: Record<Filmed, number> = {
  incline: require('../../assets/cardio/still_incline.jpg'),
  stair: require('../../assets/cardio/still_stair.jpg'),
  treadmill: require('../../assets/cardio/still_treadmill.jpg'),
};

interface Props { rounded?: number; dim?: number; style?: StyleProp<ViewStyle> }

export default function CardioMedia({ machine, ...p }: Props & { machine: CardioMachine }) {
  if (hasClip(machine)) return <Clip machine={machine} {...p} />;
  return (
    <View style={[s.wrap, s.icon, { borderRadius: p.rounded ?? 16 }, p.style]}>
      <Ionicons name={machine === 'bike' ? 'bicycle-outline' : 'walk-outline'} size={56} color={colors.mid} />
    </View>
  );
}

/** 작은 칸에 쓰는 그림 한 장 — 목록에서는 영상을 여러 개 돌리지 않는다 */
export function CardioStill({ machine, style }: { machine: CardioMachine; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.wrap, s.icon, style]}>
      {hasClip(machine) ? <Image source={STILL[machine]} style={s.fill} resizeMode="cover" fadeDuration={0} />
        : <Ionicons name={machine === 'bike' ? 'bicycle-outline' : 'walk-outline'} size={22} color={colors.mid} />}
    </View>
  );
}

function Clip({ machine, rounded = 16, dim = 0, style }: Props & { machine: Filmed }) {
  const { player, onLayout, drawn, onDrawn } = useLoopVideo(CLIP[machine]);
  // 웹은 첫 play() 가 로드 전에 불려 멈춰 있을 수 있다 — 준비되면 다시
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay') player.play(); });
    return () => sub.remove();
  }, [player]);
  return (
    <View style={[s.wrap, { borderRadius: rounded }, style]}>
      {/* textureView · onLayout: 안드로이드에서 검은 칸으로 남지 않게 — ExerciseMedia 와 같다 */}
      <VideoView player={player} style={s.fill} contentFit="cover" nativeControls={false} surfaceType="textureView" onLayout={onLayout} onFirstFrameRender={onDrawn} playsInline />
      {Platform.OS === 'android' && !drawn && <Image source={STILL[machine]} style={s.fill} resizeMode="cover" fadeDuration={0} />}
      {dim > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${dim})` }]} pointerEvents="none" />}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.panel2 },
  icon: { alignItems: 'center', justifyContent: 'center' },
  // 웹 <video> 는 absoluteFill 만으로는 원본 크기(1280)로 커진다 — 너비 · 높이를 같이 준다(ExerciseMedia 와 같음)
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
});
