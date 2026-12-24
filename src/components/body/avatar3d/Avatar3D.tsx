/**
 * 3D 아바타 (iOS · Android) — expo-gl GLView 위에 three.js. 웹은 Avatar3D.web.tsx (두 파일의 내보내기 모양은 같다).
 *  · Still: 손으로 돌리지 않는 아바타. 한 번 그리고 멈췄다가 좌표가 바뀌면 그 몸으로 서서히 변한다.
 *  · Live: 좌우로 밀어 돌리기(세로로 밀면 화면 스크롤) · 관성 · 같은 그룹끼리 같이 돌기.
 *  · GL 이 안 되거나(expo-gl 이 없는 옛 빌드 포함) 그리다 오류가 나면 fallback(2D)으로 — 그 뒤로는 계속 2D.
 */
import { Component, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, PanResponder, StyleSheet, View } from 'react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import { useReducedMotion } from 'react-native-reanimated';
import type { ExpoWebGLRenderingContext, GLView as GLViewType, GLViewProps } from 'expo-gl';
import type { Coord, Sex } from '../../../utils/bodyComp';
import { attach, glGuard, glGuardOk, loadModel, markBroken, native3D, type NativeView } from './engine.native';
export { avatar3DError, avatar3DTiming } from './engine.native';
import { contextGone, guardSurfaceCreate } from './safeGL';
import { joinYawGroup } from './stage';
import { shapeKey, type Shape } from './morph';
import { useThemeMode } from '../../../theme/tokens';

let GLView: typeof GLViewType | null = null;
try {
  const Base = (require('expo-gl') as typeof import('expo-gl')).GLView;
  // 화면을 빨리 넘기면 판이 치워진 뒤에 '판이 생겼다'는 알림이 와서 앱 전체가 꺼지던 것 — safeGL.ts
  GLView = class SafeGLView extends Base {
    constructor(props: GLViewProps) {
      super(props);
      guardSurfaceCreate(this as unknown as Parameters<typeof guardSurfaceCreate>[0]);
    }
  };
} catch (e) {
  markBroken(e);
}

export const has3D = (sex: Sex) => !!GLView && native3D(sex);

/**
 * 3D 모델을 미리 읽어 둔다(glb 읽기 + Hermes 에서 파싱 + 텍스처 — 첫 표시 때 JS 를 몇 초 붙잡는다).
 * 온보딩에서 성별을 고르자마자 불러 두면 계산 화면 · 결과 화면에서 3D 가 바로 뜬다(10/31 피드백 1절 "계산 21초").
 */
export function preload3D(sex: Sex): void {
  if (!has3D(sex)) return;
  loadModel(sex).catch(() => {});
}

/** 변신 시간이 이보다 짧은 뷰어(맞추기 슬라이더 60~260ms)는 좌표가 계속 바뀐다 → 굽지 않고 GPU 모프 */
const BAKE_MIN_MS = 600;

class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() {
    return { err: true };
  }
  componentDidCatch(e: unknown) {
    markBroken(e);
  }
  render() {
    return this.state.err ? this.props.fallback : this.props.children;
  }
}

function GLBody({
  sex, coord, shape, from, width, height, morphMs, yawGroup, intro, interactive, fallback,
}: {
  sex: Sex; coord: Coord; shape?: Shape; from?: Coord; width: number; height: number; morphMs: number;
  yawGroup?: string; intro?: boolean; interactive: boolean; fallback: ReactNode;
}) {
  const w = Math.round(width);
  const h = Math.round(height);
  const mode = useThemeMode(); // 노출이 모드마다 달라 바뀌면 GL 뷰를 새로 만든다
  const reduce = useReducedMotion();
  const view = useRef<NativeView | null>(null);
  const coordRef = useRef(coord);
  coordRef.current = coord;
  const shapeRef = useRef(shape);
  shapeRef.current = shape;
  const sKey = shapeKey(shape);
  const alive = useRef(true);
  const group = useRef<ReturnType<typeof joinYawGroup> | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const fade = useRef(new Animated.Value(0)).current;
  // 자리 표시(같은 자세 사진)는 3D 가 다 나타난 뒤에 치운다 — 준비되자마자 치우면 3D 가 투명에서 올라오는 0.25초 동안 빈칸이었다(12/11)
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (state === 'ready') Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }).start(({ finished }) => { if (finished) setCovered(true); });
  }, [state, fade]);
  const mountedAt = useRef(Date.now()).current;
  // 이 기기에서 3D 를 띄워도 되는지(지난 실행에서 3D 때문에 꺼지지 않았는지) 확인한 뒤에만 GL 뷰를 만든다
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let on = true;
    void glGuard().then((ok) => {
      if (!on) return;
      if (ok) setAllowed(true);
      else setState('failed');
    });
    return () => { on = false; };
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      group.current?.leave();
      view.current?.dispose();
      view.current = null;
    };
  }, []);

  // 탭을 갔다 오거나 앱으로 돌아오면 바로 다시 그린다 — 정지 아바타는 한 번만 그려서,
  // 안드로이드가 숨긴 화면을 비우면 다음 변화가 올 때까지 빈칸이었다(12/11 녹화 0.3~0.5초)
  const nav = useContext(NavigationContext);
  useEffect(() => {
    const redraw = () => {
      view.current?.redraw();
      setTimeout(() => view.current?.redraw(), 120); // 화면이 다시 붙는 게 한 박자 늦는 기기 대비
    };
    const offFocus = nav?.addListener('focus', redraw);
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') redraw(); });
    return () => {
      offFocus?.();
      app.remove();
    };
  }, [nav]);

  useEffect(() => {
    view.current?.setCoord(coord, morphMs, shapeRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coord.f, coord.m, sKey]);

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    try {
      // 모드가 바뀌어 GL 뷰를 새로 만들 때 — 옛 뷰를 먼저 치운다
      view.current?.dispose();
      view.current = null;
      // 가려졌다 돌아와 판이 새로 생긴 때도 있다(안드로이드) — 새 판에 몸이 나올 때까지 자리 표시로 다시 덮는다. 처음이면 바뀌는 것이 없다
      fade.setValue(0);
      setCovered(false);
      setState('loading');
      group.current?.leave();
      group.current = joinYawGroup(yawGroup, {}, (y) => view.current?.setYaw(y));
      // 몸이 가끔만 바뀌는 화면은 굽는다(정지 아바타 · 변신이 0.6초 이상인 뷰어) — 슬라이더처럼 계속 바뀌는 화면만 GPU 모프
      const v = await attach(gl, {
        sex, coord: from ?? coordRef.current, shape: shapeRef.current, intro, onYaw: group.current.emit, breathe: interactive && !reduce, mountedAt,
        bake: !interactive || morphMs >= BAKE_MIN_MS,
        onFirst: () => { if (alive.current) setState('ready'); },
      });
      if (!alive.current) return v.dispose();
      view.current = v;
      // 이전 칸에서 시작하면(프로젝트 카드 선택) 지금 좌표로 변해 간다
      v.setCoord(coordRef.current, from ? 600 : 0, shapeRef.current);
      glGuardOk();
    } catch (e) {
      // 그리는 도중 화면을 넘겨 판이 치워진 것뿐이면 고장이 아니다 — 다시 보이면 새 판으로 다시 불린다(safeGL.ts)
      if (contextGone(gl)) return;
      markBroken(e);
      if (alive.current) setState('failed');
    }
  };

  const pan = useMemo(() => {
    let last = 0;
    return PanResponder.create({
      // 가로로 더 움직일 때만 가져간다 — 세로는 화면 스크롤
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderGrant: () => {
        last = 0;
        view.current?.grab();
      },
      onPanResponderMove: (_e, g) => {
        view.current?.drag(g.dx - last);
        last = g.dx;
      },
      onPanResponderRelease: () => view.current?.release(),
      onPanResponderTerminate: () => view.current?.release(),
      onPanResponderTerminationRequest: () => false,
    });
  }, []);

  if (state === 'failed' || !GLView || !allowed) return <>{fallback}</>;
  const GL = GLView;
  return (
    <View style={{ width: w, height: h }} {...(interactive ? pan.panHandlers : null)}>
      {!covered ? <View style={StyleSheet.absoluteFill} pointerEvents="none">{fallback}</View> : null}
      {/* 준비되면 0.25초 동안 서서히 — 자리 표시에서 몸으로 툭 바뀌지 않게(검수 2) */}
      <Animated.View style={{ opacity: fade }}>
        <GL key={`${w}x${h}|${mode}`} style={{ width: w, height: h, backgroundColor: 'transparent' }} onContextCreate={onContextCreate} msaaSamples={4} />
      </Animated.View>
    </View>
  );
}

export function Avatar3DStill({ sex, coord, shape, from, width, height, fallback }: {
  sex: Sex; coord: Coord; shape?: Shape; from?: Coord; width: number; height: number; fallback: ReactNode;
}) {
  if (!has3D(sex)) return <>{fallback}</>;
  return (
    <Guard fallback={fallback}>
      <GLBody sex={sex} coord={coord} shape={shape} from={from} width={width} height={height} morphMs={600} interactive={false} fallback={fallback} />
    </Guard>
  );
}

export function Avatar3DLive({ sex, coord, shape, width, height, morphMs = 700, yawGroup, intro = false, fallback }: {
  sex: Sex; coord: Coord; shape?: Shape; width: number; height: number; morphMs?: number; yawGroup?: string; intro?: boolean; fallback: ReactNode;
}) {
  if (!has3D(sex)) return <>{fallback}</>;
  return (
    <Guard fallback={fallback}>
      <GLBody sex={sex} coord={coord} shape={shape} width={width} height={height} morphMs={morphMs} yawGroup={yawGroup}
        intro={intro} interactive fallback={fallback} />
    </Guard>
  );
}
