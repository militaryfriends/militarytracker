/**
 * 인트로의 마지막 장면(고른 몸) — 인트로(app/intro.tsx)와 기능 슬라이드(app/welcome.tsx)가 같은 그림 · 같은 자리를 그리게 한 곳에 둔다.
 * 인트로는 고른 몸으로 다가간 채(ZOOM) 끝나고, 슬라이드 1장이 같은 그림을 같은 자리에 그대로 이어 받는다 — 화면이 바뀌어도
 * 다른 사람으로 바뀌지 않게(12/17 대표: '그 사람 그대로'). 숫자 · 자리는 인트로가 쓰던 식 그대로다.
 */
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { D } from '../auth/palette';
import { ZOOM, type IntroVersion } from './timeline';
import type { Sex } from '../../utils/bodyComp';

export const INTRO_ART: Record<IntroVersion, { video: number; end: number; male: number; female: number }> = {
  base: {
    video: require('../../../assets/intro/intro_base.mp4'), end: require('../../../assets/intro/intro_base_end.jpg'),
    male: require('../../../assets/intro/intro_base_end_m.jpg'), female: require('../../../assets/intro/intro_base_end_f.jpg'),
  },
  ny: {
    video: require('../../../assets/intro/intro_ny.mp4'), end: require('../../../assets/intro/intro_ny_end.jpg'),
    male: require('../../../assets/intro/intro_ny_end_m.jpg'), female: require('../../../assets/intro/intro_ny_end_f.jpg'),
  },
};

/** 그림을 그린 기준 화면(390×844) — 영상은 1080×2340 */
export const REF_H = 844;
export const VIDEO_RATIO = 1080 / 2340;

/** 화면 크기 → 장면 자리. 화면 높이에 맞춘 한 배율, 넓은 화면은 양옆을 어둠으로 풀고 긴 화면은 양옆이 조금 잘린다 */
export function sceneFrame(w: number, hFull: number, bottomInset: number) {
  const h = hFull - Math.max(0, bottomInset - 34); // 안드로이드 버튼식 하단 바만큼 올린다
  const vw = h * VIDEO_RATIO;
  return { h, vw, x0: (w - vw) / 2, k: h / REF_H };
}

/** 끝 사진에서 더 높은 쪽 머리 꼭대기(사진 높이의 비율) — 두 판 · 두 사람 사진 네 장 모두 같은 자리(12/25 화소로 잼) */
const HEAD_TOP = 0.2145;

/** 다 다가간 장면에서 머리 꼭대기의 화면 높이(dp) — 글을 얹는 화면이 머리와 겹치는지 셈할 때 쓴다 */
export function headTopY(hFull: number, bottomInset: number, ver: IntroVersion, reduce: boolean): number {
  const h = hFull - Math.max(0, bottomInset - 34);
  return h * (0.5 - (0.5 - HEAD_TOP) * (1 + (reduce ? 0 : ZOOM[ver])));
}

/** 고른 몸 쪽으로 다가가는 기준점 — 남성은 왼쪽, 여성은 오른쪽 */
export const zoomOrigin = (sex: Sex | null) => (sex === 'female' ? '100% 50%' : '0% 50%');

/** 넓은 화면에서 영상 양옆 끝을 바탕으로 녹이는 막 */
export function SceneEdge({ vw, h }: { vw: number; h: number }) {
  return (
    <Svg width={vw + 6} height={h + 2} style={s.edge}>
      <Defs>
        <LinearGradient id="edge" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0.015" stopColor={D.bg} stopOpacity="1" />
          <Stop offset="0.1" stopColor={D.bg} stopOpacity="0" />
          <Stop offset="0.9" stopColor={D.bg} stopOpacity="0" />
          <Stop offset="0.985" stopColor={D.bg} stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={vw + 6} height={h + 2} fill="url(#edge)" />
    </Svg>
  );
}

/** 인트로가 끝난 그 장면 — 고른 몸 사진, 다 다가간 크기 */
export function IntroEndScene({ sex, ver, w, h: hFull, bottomInset, reduce }: {
  sex: Sex; ver: IntroVersion; w: number; h: number; bottomInset: number; reduce: boolean;
}) {
  const { h, vw, x0 } = sceneFrame(w, hFull, bottomInset);
  const full = { position: 'absolute', left: 0, top: 0, width: vw, height: h } as const;
  const scale = 1 + (reduce ? 0 : ZOOM[ver]);
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[full, { left: x0, transformOrigin: zoomOrigin(sex), transform: [{ scale }] }]}>
      <Image source={INTRO_ART[ver][sex]} style={full} fadeDuration={0} />
      {x0 > 1 ? <SceneEdge vw={vw} h={h} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  edge: { position: 'absolute', left: -3, top: -1 }, // 영상 끝 1px 이 새지 않게 조금 넓게
});
