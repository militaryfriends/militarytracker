import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  View, Image, StyleSheet, StyleProp, ViewStyle, ImageSourcePropType,
} from 'react-native';
import { Text } from './Text';
import { useVideoPlayer, VideoView, VideoSource } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, partTint, themed, useThemeMode } from '../theme';
import { exById, PART_LABEL } from '../data/exercises';
import { mediaIdOf, posterSource } from '../data/media';
import { useMediaEntry, useMediaStore } from '../stores/mediaStore';
import { startPosterWarm } from '../stores/mediaWarm';
import { hintVideo, playableVideoSource, saveVideo, startVideoCache } from '../stores/videoCache';
import { Silhouette } from './body/Silhouette';

// 썸네일을 미리 받아 둔다(한 번만) — src/stores/mediaWarm.ts
startPosterWarm();
// 내 플랜 종목 영상을 기기에 받아 둔다(한 번만) — src/stores/videoCache.ts
startVideoCache();

interface Props {
  exId: string;
  /** 루프 영상 자동 재생 — 상세·세션 화면에서만 사용한다 */
  autoPlay?: boolean;
  rounded?: number;
  style?: StyleProp<ViewStyle>;
  badge?: string;
  badgeColor?: string;
  showLabel?: boolean;
  dim?: number;
  /** 썸네일이 보이면 영상도 미리 받아 둔다(누를 것 같은 곳만 — 루틴 상세 · 종목 바꾸기 · 관련 종목) */
  prefetch?: boolean;
}

// 관리자 진단(12/11): 화면이 생긴 뒤 영상 첫 프레임까지 · 기기 파일이었는지 — 내 몸 탭 맨 아래 줄
let lastVideoTiming: string | null = null;
function noteVideoTiming(ms: number, local: boolean) {
  lastVideoTiming = `${(ms / 1000).toFixed(2)}초 (${local ? '기기 파일' : '인터넷'})`; // i18n-skip — 관리자 진단
}
export const videoTiming = () => lastVideoTiming;

/**
 * 영상 → 썸네일 → 플레이스홀더 순으로 폴백.
 *
 * 중요: 비디오 플레이어를 만드는 것은 별도 컴포넌트로 분리했다.
 * hooks 는 조건부 호출이 불가능하므로, 목록/그리드(autoPlay=false)에서
 * 같은 컴포넌트를 쓰면 종목 수만큼 네이티브 플레이어가 생성된다.
 */
export default function ExerciseMedia(props: Props) {
  useThemeMode();
  const entry = useMediaEntry(props.exId);
  // 영상을 빌려 쓰는 종목(무릎 푸시업 → 푸시업)은 파일 · 캐시를 빌린 종목 id 로 찾는다. 이름 · 라벨은 제 종목 그대로(props.exId)
  const mid = mediaIdOf(props.exId);
  const poster = posterSource(mid, entry);
  const src = props.autoPlay && entry?.video ? playableVideoSource(mid, entry.video) : null;

  // key: 종목이 바뀌면 플레이어를 새로 만든다. iOS 의 player.replace() 는
  // 메인 스레드에서 동기로 로드해 화면이 멈출 수 있다.
  return src ? (
    <VideoMedia key={`${props.exId}@${entry?.video}`} {...props} src={src} poster={poster} />
  ) : (
    <StaticMedia {...props} poster={poster} />
  );
}

function VideoMedia({
  src, poster, rounded = 16, style, badge, badgeColor, showLabel, dim = 0.35, exId,
}: Props & { src: VideoSource; poster: ImageSourcePropType | null }) {
  useThemeMode();
  const ex = exById(exId);
  // 첫 프레임이 그려질 때까지 썸네일로 덮어 둔다 — 영상을 받는 동안 검은 화면 방지.
  // 오프라인이라 영상을 못 받으면 썸네일이 그대로 남는다.
  const [ready, setReady] = useState(false);
  const mountedAt = useRef(Date.now()).current;

  // 안드로이드는 빈 플레이어로 시작해, 영상 칸이 화면에 자리잡은 다음에 소스를 넣는다(아래 effect).
  // 기기에 저장된 파일은 디코딩이 아주 빨라, 칸의 표면이 붙기 전에 첫 장면을 그려 버리고 검은 채로 남았다 —
  // 12/24 에뮬레이터: 운동 중 앱을 다시 켜면 매번, 저장된 종목으로 빨리 넘길 때 가끔. 인터넷 재생은 느려서 괜찮았다.
  const lazy = Platform.OS === 'android';
  const [placed, setPlaced] = useState(false);
  const player = useVideoPlayer(lazy ? null : src, (p) => {
    p.loop = true;
    p.muted = true;
    // 처음 여는 영상이 1초 넘게 썸네일로 멈춰 있던 것(12/11) — 안드로이드 기본은 영상 2초 분량을 받아야 재생을 시작한다.
    // 클립이 3~6초라 절반 가까이 받을 때까지 기다린 셈. 0.3초 분량이면 시작한다(받는 속도가 재생보다 훨씬 빨라 끊김 없음).
    // iOS 도 끊김 방지 대기를 끄고 바로 시작. (두 번째부터는 기기에 저장된 파일이라 원래 빨랐다)
    p.bufferOptions = { minBufferForPlayback: 0.3, waitsToMinimizeStalling: false };
    if (!lazy) p.play();
  });

  useEffect(() => {
    if (lazy) return;
    try {
      player.play();
    } catch {
      // 아직 준비되지 않았으면 다음 렌더에서 재시도
    }
  }, [lazy, player]);

  useEffect(() => {
    if (!lazy || !placed) return;
    let live = true;
    // 자리잡은 다음 프레임에 — 그 프레임에 표면이 만들어진다
    const id = requestAnimationFrame(() => {
      if (!live) return;
      void player.replaceAsync(src).then(() => { if (live) player.play(); }).catch(() => { /* 썸네일이 그대로 남는다 */ });
    });
    return () => { live = false; cancelAnimationFrame(id); };
  }, [lazy, placed, player, src]);

  return (
    <View style={[s.wrap, { borderRadius: rounded }, style]}>
      <VideoView
        player={player}
        style={s.fill}
        contentFit="cover"
        nativeControls={false}
        // 안드로이드 기본(surfaceView)은 창에 구멍을 뚫어 그린다 — 운동 중에 앱이 꺼졌다 다시 켜지면(12/24 에뮬레이터: 강제 종료 뒤
        // 다시 열기 2번 모두) 그 구멍이 검은 채로 남아 영상 칸이 계속 검정이었다. textureView 는 다른 뷰처럼 그려져 그 문제가 없고 둥근 모서리도 제대로 잘린다.
        surfaceType="textureView"
        onLayout={() => setPlaced(true)}
        // 아이폰 웹(사파리 · 인앱 브라우저)은 playsinline 이 없으면 자동 재생을 막거나 전체 화면으로 띄운다
        playsInline
        onFirstFrameRender={() => {
          setReady(true);
          noteVideoTiming(Date.now() - mountedAt, String((src as { uri?: string } | null)?.uri ?? '').startsWith('file:'));
          // 한 번 본 영상은 기기에 받아 둔다 — 다음엔 네트워크를 기다리지 않는다
          const mid = mediaIdOf(exId);
          const rev = useMediaStore.getState().manifest.items[mid]?.video;
          if (rev) saveVideo(mid, rev);
        }}
      />
      {!ready && poster && <Image source={poster} style={s.fill} resizeMode="cover" fadeDuration={0} />}
      {dim > 0 && <View style={[s.fill, { backgroundColor: `rgba(0,0,0,${dim})` }]} pointerEvents="none" />}
      <Overlay ex={ex} badge={badge} badgeColor={badgeColor} showLabel={showLabel} />
    </View>
  );
}

function StaticMedia({
  exId, poster, rounded = 16, style, badge, badgeColor, showLabel, dim = 0.35, prefetch,
}: Props & { poster: ImageSourcePropType | null }) {
  useThemeMode();
  useEffect(() => { if (prefetch) hintVideo(mediaIdOf(exId)); }, [prefetch, exId]);
  const ex = exById(exId);
  const imageSrc = poster;
  const [ph, setPh] = useState(0);
  const tint = ex ? partTint[ex.part] ?? colors.panel3 : colors.panel3;

  return (
    <View style={[s.wrap, { borderRadius: rounded }, style]}>
      {imageSrc ? (
        <>
          <Image source={imageSrc} style={s.fill} resizeMode="cover" fadeDuration={0} />
          {dim > 0 && <View style={[s.fill, { backgroundColor: `rgba(0,0,0,${dim})` }]} pointerEvents="none" />}
        </>
      ) : (
        <LinearGradient colors={[tint, colors.mediaPh]} style={s.fill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          {/* 사람 사진 대신 회색 얼굴 없는 몸(10/31 피드백 7-3) — 영상이 올라오면 그 첫 프레임으로 바뀐다 */}
          <View style={s.phCenter} onLayout={(e) => setPh(Math.round(Math.min(e.nativeEvent.layout.height * 0.62, e.nativeEvent.layout.width * 0.42)))}>
            {ph > 24 ? <Silhouette sex="male" f={2.5} m={3} width={ph / 1.5} height={ph} /> : null}
            <Text style={ph > 24 ? s.phSubSmall : s.phTxt}>{ex ? PART_LABEL[ex.part] : '?'}{ph > 60 ? ' · 영상 준비 중' : ''}</Text>
          </View>
        </LinearGradient>
      )}
      <Overlay ex={ex} badge={badge} badgeColor={badgeColor} showLabel={showLabel} />
    </View>
  );
}

function Overlay({
  ex, badge, badgeColor, showLabel,
}: {
  ex: ReturnType<typeof exById>;
  badge?: string;
  badgeColor?: string;
  showLabel?: boolean;
}) {
  useThemeMode();
  return (
    <>
      {badge ? (
        <View style={s.badge}>
          <Text style={[s.badgeTxt, badgeColor ? { color: badgeColor } : null]}>{badge}</Text>
        </View>
      ) : null}
      {showLabel && ex ? (
        <View style={s.label} pointerEvents="none">
          <Text style={s.labelName} numberOfLines={1}>{ex.n}</Text>
          <Text style={s.labelPart}>{PART_LABEL[ex.part]} · {ex.g}</Text>
        </View>
      ) : null}
    </>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.panel2, position: 'relative' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  phCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  phTxt: { fontSize: 15, fontWeight: '800', color: colors.onMediaSub, letterSpacing: 1 },
  phSub: { fontSize: 11, color: colors.onMediaSub, marginTop: 4, letterSpacing: 0.5 },
  phSubSmall: { fontSize: 10.5, color: colors.onMediaSub, marginTop: 4, fontWeight: '700' },
  badge: {
    position: 'absolute', top: 10, right: 10,
    backgroundColor: colors.mediaBadge, borderRadius: 7,
    paddingHorizontal: 8, paddingVertical: 4,
    borderWidth: 0.5, borderColor: colors.mediaBadgeLine,
  },
  badgeTxt: { fontSize: 10, fontWeight: '800', color: colors.onMedia, letterSpacing: 0.5 },
  label: { position: 'absolute', left: 12, right: 12, bottom: 12 },
  labelName: { fontSize: 15, fontWeight: '800', color: colors.onMedia },
  labelPart: { fontSize: 11, color: colors.onMediaSub, marginTop: 2 },
}));
