/**
 * 첫 실행 인트로 v2 — 설치 후 한 번(언어 고르기 다음, 가입 앞). v1(12/14)의 자리 · 흐름은 그대로, 보이는 장면만 새로 만들었다(12/15 대표 확정).
 *  빛 한 줄기가 지나가면 지금 몸 → 예상 몸. 트레이너가 한 문장을 묻고, 성별을 고르면 '환영합니다.' 뒤 기능 슬라이드(welcome) → 가입.
 *  · 몸 장면 = 미리 찍은 영상(앱 아바타 파일 그대로 · 조명만 다름). 글자 · 버튼 · 소리 · 진동은 앱이 직접 — 시간표는 src/components/intro/timeline.ts 한 곳.
 *  · 고른 뒤 장면은 영상 없이 사진 한 장(안 고른 쪽이 어두운 그림)을 겹치고 천천히 다가간다.
 *  · 마지막 장면 = 첫 질문. 고른 성별은 온보딩이 이어받는다(introStore). '이미 계정이 있어요' → 로그인.
 *  · 새해판: 폰 날짜가 2026-12-16 ~ 2027-01-07 이면 2026 → 2027 숫자가 함께 바뀐다(introVersion, 12/16 대표 — 지금부터). '새해 복' 인사는 1/1 부터(introHello). 지나면 저절로 기본판.
 *  · 건너뛰기 · 앱을 나갔다 옴 · 도중에 영상 오류 = 마지막 장면으로. 동작 줄이기 · 영상이 1.5초 안에 안 뜸 = 처음부터 사진(소리 · 진동 없음).
 *  · 영상이 끝나면 같은 그림의 사진으로 덮는다 — 고르기 화면이 영상의 마지막 프레임에 기대지 않게.
 *  · 고른 뒤 한 번 더 누르면 바로 기능 슬라이드.
 *  · 3D 엔진 · 모델은 영상이 끝나고 고르기를 기다리는 동안 데운다 — 영상 중에는 아무것도 안 돌린다.
 * 언제 보이나: 로그아웃 상태 · 이 기기에서 아직 안 봤을 때만(라우팅 가드, src/stores/introStore.ts).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { hideSplash } from '../src/components/brand/splash';
import { preload3D } from '../src/components/body/avatar3d/Avatar3D';
import { COPY, HAPTICS, SOUNDS, T, ZOOM, introHello, introVersion, type IntroVersion } from '../src/components/intro/timeline';
import { openIntroSound, type IntroSound } from '../src/components/intro/sound';
import { PressableScale, haptic } from '../src/ui';
import { getLang } from '../src/i18n';
import { finishIntro } from '../src/stores/introStore';
import type { Sex } from '../src/utils/bodyComp';

const ART: Record<IntroVersion, { video: number; end: number; male: number; female: number }> = {
  base: {
    video: require('../assets/intro/intro_base.mp4'), end: require('../assets/intro/intro_base_end.jpg'),
    male: require('../assets/intro/intro_base_end_m.jpg'), female: require('../assets/intro/intro_base_end_f.jpg'),
  },
  ny: {
    video: require('../assets/intro/intro_ny.mp4'), end: require('../assets/intro/intro_ny_end.jpg'),
    male: require('../assets/intro/intro_ny_end_m.jpg'), female: require('../assets/intro/intro_ny_end_f.jpg'),
  },
};
/** 그림을 그린 기준 화면(390×844) — 영상은 1080×2340 */
const REF_H = 844;
const VIDEO_RATIO = 1080 / 2340;
/** 화면 시각이 멈추는 곳(글자가 다 앉은 뒤) */
const REST = T.end + 1;

const clamp01 = (x: number) => { 'worklet'; return Math.min(1, Math.max(0, x)); };
const ramp = (t: number, a: number, b: number) => { 'worklet'; const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const settle = (x: number) => { 'worklet'; return 1 - (1 - clamp01(x)) ** 3; };
const glide = (x: number) => { 'worklet'; const c = clamp01(x); return c * c * c * (c * (c * 6 - 15) + 10); };

/** 아래에서 올라와 앉는 조각. t = 장면 시각(초), u = 고른 뒤 시각(초) — 고르면 gone 초 동안 사라진다 */
function Rise({ t, u, at, out, gone = [0.02, 0.2], rise, style, children }: {
  t: SharedValue<number>; u: SharedValue<number>; at: number; out?: number; gone?: readonly [number, number]; rise: number;
  style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const a = useAnimatedStyle(() => {
    const p = (t.value - at) / T.lineDur;
    const left = out === undefined ? 1 : 1 - ramp(t.value, out, out + 0.22);
    return { opacity: clamp01(p / 0.6) * left * (1 - ramp(u.value, gone[0], gone[1])), transform: [{ translateY: rise * (1 - settle(p)) }] };
  });
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const copy = COPY[getLang()];
  const [ver] = useState(() => introVersion(new Date()));
  const art = ART[ver];
  const script = copy[ver];
  const [hello] = useState(() => introHello(copy, ver, new Date()));

  const [size, setSize] = useState({ w: 390, h: REF_H });
  const [phase, setPhase] = useState<'play' | 'choose' | 'picked'>('play');
  const [sex, setSex] = useState<Sex | null>(null);
  const [skipOn, setSkipOn] = useState(false);

  const t = useSharedValue(0); // 장면 시각(초)
  const u = useSharedValue(0); // 고른 뒤 시각(초)
  const all = useSharedValue(1); // 사진으로 시작할 때 전체가 서서히
  const still = useSharedValue(0); // 마지막 장면 사진(건너뛰기 · 영상 실패)

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const fired = useRef(new Set<string>()); // 이미 낸 소리 · 진동 — 시각을 다시 맞춰도 두 번 나지 않게
  const sound = useRef<IntroSound | null>(null);
  const started = useRef(false);
  const over = useRef(false); // 영상 구간이 끝났다(고르기로 넘어감)
  const picked = useRef<{ at: number; go: () => void } | null>(null);

  const player = useVideoPlayer(reduce ? null : art.video, (p) => {
    p.loop = false;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers'; // 듣던 음악을 끊지 않는다
    p.play();
  });

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  const toChoose = useCallback((videoLeft = 0) => {
    over.current = true;
    setSkipOn(false);
    setPhase('choose');
    if (videoLeft) timers.current.push(setTimeout(() => { still.value = withTiming(1, { duration: 200 }); }, videoLeft * 1000));
    // 온보딩 3D 가 기다리지 않게 지금 데운다 — 버튼이 다 올라온 뒤, 하나씩
    timers.current.push(setTimeout(() => preload3D('male'), 900), setTimeout(() => preload3D('female'), 1800));
  }, [still]);

  /** 마지막 장면으로. photo = 처음부터 사진(동작 줄이기 · 영상 실패), 아니면 건너뛰기 */
  const toEnd = useCallback((photo: boolean) => {
    if (over.current) return;
    clear();
    sound.current?.stop();
    if (photo) {
      t.value = REST;
      still.value = 1;
      all.value = 0;
      all.value = withTiming(1, { duration: 420 });
    } else {
      t.value = withTiming(REST, { duration: 320 });
      still.value = withTiming(1, { duration: 260 });
    }
    toChoose();
  }, [t, still, all, toChoose]);

  // 시간표 — 영상이 실제로 돌기 시작한 순간에 맞춘다
  useEffect(() => {
    if (reduce) {
      toEnd(true);
      return clear;
    }
    const snd = openIntroSound();
    sound.current = snd;
    /** 지금 영상 시각 기준으로 남은 일들을 (다시) 건다. 글자는 있던 자리에서 이어 간다 — 뒤로 튀지 않게 */
    const run = (from: number) => {
      clear();
      t.value = withTiming(REST, { duration: (REST - from) * 1000, easing: Easing.linear });
      const at = (sec: number, fn: () => void) => { if (sec >= from) timers.current.push(setTimeout(fn, (sec - from) * 1000)); };
      const once = (key: string, fn: () => void) => () => { if (!fired.current.has(key)) { fired.current.add(key); fn(); } };
      SOUNDS.forEach(([n, sec]) => at(sec, once(n, () => snd.play(n))));
      HAPTICS.forEach(([sec, k]) => at(sec, once(`h${sec}`, () => haptic[k]())));
      at(Math.max(from, T.skipIn[0]), () => setSkipOn(true));
      at(T.ready, () => toChoose(T.end + 0.1 - T.ready));
    };
    const begin = () => {
      if (started.current || over.current) return;
      started.current = true;
      const from = Math.max(0, player.currentTime || 0);
      t.value = from;
      run(from);
      // 첫 실행은 폰이 바쁘다 — 빛이 들어오기 전에 한 번 확인해 어긋났으면 맞춘다
      timers.current.push(setTimeout(() => {
        const now = player.currentTime;
        if (!over.current && Math.abs(now - t.value) > 0.06) run(now);
      }, 1150));
    };
    const fail = () => { if (!started.current) toEnd(true); };
    const subs = [
      player.addListener('playingChange', ({ isPlaying }) => {
        if (isPlaying) begin();
        snd.quiet(); // 영상이 시작 · 멈출 때마다 expo-video 가 오디오 방식을 바꿔 놓는다 → 무음 스위치를 따르는 방식으로 되돌린다
        setTimeout(snd.quiet, 80);
      }),
      player.addListener('statusChange', ({ status }) => {
        if (status === 'readyToPlay' && !started.current && !over.current) player.play();
        else if (status === 'error') { if (over.current) still.value = 1; else toEnd(!started.current); }
      }),
    ];
    if (player.playing) begin();
    const late = setTimeout(fail, T.videoTimeout * 1000);
    const away = AppState.addEventListener('change', (s) => {
      if (s === 'active') return;
      if (over.current) still.value = 1; // 안드로이드는 돌아왔을 때 멈춘 영상이 검을 수 있다
      else toEnd(false);
    });
    return () => {
      clear();
      clearTimeout(late);
      subs.forEach((s) => s.remove());
      away.remove();
      setTimeout(snd.release, 2600); // 고를 때 난 소리가 다음 화면으로 넘어가며 끝까지 울린다
    };
    // 한 번만 — 다시 그려져도 시간표를 새로 시작하지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(s: Sex | null) {
    if (picked.current) return;
    clear();
    let left = false;
    const go = () => {
      if (left) return;
      left = true;
      clear();
      // 몸을 고르면 기능 슬라이드(app/welcome.tsx) → '이메일로 시작하기'가 가입으로(12/16). '이미 계정이 있어요'는 바로 로그인
      router.replace(s ? ('/welcome?from=intro' as never) : '/auth/login');
      if (s) setTimeout(() => { preload3D(s); preload3D(s === 'male' ? 'female' : 'male'); }, 500); // 빨리 골라 못 데웠으면 기능 슬라이드 · 가입 화면에서
    };
    picked.current = { at: Date.now(), go };
    finishIntro(s);
    if (!s) {
      all.value = withTiming(0, { duration: 200 });
      timers.current.push(setTimeout(go, 210));
      return;
    }
    setSex(s);
    setPhase('picked');
    const snd = sound.current;
    if (snd) snd.play('pick');
    u.value = withTiming(T.fade[1], { duration: T.fade[1] * 1000, easing: Easing.linear });
    timers.current.push(setTimeout(go, T.fade[1] * 1000));
  }

  // 자리 — 화면 높이에 맞춘 한 배율(k). 넓은 화면(SE · 아이패드)은 양옆을 어둠으로 풀고, 긴 화면은 양옆이 조금 잘린다
  const h = size.h - Math.max(0, insets.bottom - 34); // 안드로이드 버튼식 하단 바만큼 올린다
  const k = h / REF_H;
  const vw = h * VIDEO_RATIO;
  const x0 = (size.w - vw) / 2;
  const L = Math.max(24, x0 + 24 * k);
  const cw = size.w - 2 * L;
  const f = Math.min(k, cw / 342); // 글자 배율 — 폭이 좁은 폴드에서 제목이 안 잘리게
  const dy = Math.max(0, insets.top - 60 * k);
  const pillH = Math.max(48, 52 * k);
  const zoom = reduce ? 0 : ZOOM[ver];

  const sAll = useAnimatedStyle(() => ({ opacity: all.value }));
  const sStill = useAnimatedStyle(() => ({ opacity: still.value }));
  const sPick = useAnimatedStyle(() => ({ opacity: ramp(u.value, 0, T.pickDim) }));
  const sScene = useAnimatedStyle(() => ({ transform: [{ scale: 1 + zoom * glide(u.value / T.zoomDur) }] }));
  const sDark = useAnimatedStyle(() => ({ opacity: ramp(u.value, T.fade[0], T.fade[1]) }));
  const sLabel = useAnimatedStyle(() => ({ opacity: ramp(t.value, T.label[0], T.label[1]) * (1 - ramp(u.value, 1.05, 1.4)) }));
  const sSkip = useAnimatedStyle(() => ({ opacity: ramp(t.value, T.skipIn[0], T.skipIn[1]) * (1 - ramp(t.value, T.skipOut[0], T.skipOut[1])) }));
  const sHello = useAnimatedStyle(() => {
    const p = (u.value - T.hello) / T.lineDur;
    return { opacity: clamp01(p / 0.6) * (1 - ramp(u.value, 1.2, 1.55)), transform: [{ translateY: T.lineRise * k * (1 - settle(p)) }] };
  });

  const full = { position: 'absolute', left: 0, top: 0, width: vw, height: h } as const;
  const title = [s.title, { fontSize: 32 * f, lineHeight: 40 * k, letterSpacing: -0.5 * f }];
  const line = (i: number) => ({ position: 'absolute', left: L, top: (84 + 40 * i) * k + dy, flexDirection: 'row' }) as const;
  const choosing = phase === 'choose';
  const button = (which: Sex, at: number, left: number) => (
    <Rise key={which} t={t} u={u} at={at} rise={18 * k} gone={sex === which ? [0.1, 0.34] : [0, 0.16]}
      style={{ position: 'absolute', left, top: 753 * k - pillH / 2, width: cw / 2 - 5, height: pillH }}>
      <PressableScale onPress={() => pick(which)} haptic="tap" style={[s.pill, { borderRadius: pillH / 2 }]} accessibilityRole="button" accessibilityLabel={copy[which]}>
        <Text noTr maxFontSizeMultiplier={1.2} style={[s.pillTxt, { fontSize: 16 * f }]}>{copy[which]}</Text>
      </PressableScale>
    </Rise>
  );

  return (
    <View style={s.root} onLayout={(e) => {
      const { width, height } = e.nativeEvent.layout;
      setSize((p) => (p.w === width && p.h === height ? p : { w: width, h: height }));
      requestAnimationFrame(() => requestAnimationFrame(hideSplash));
    }}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, sAll]}>
        {/* 몸 장면 */}
        <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={[full, { left: x0, transformOrigin: sex === 'female' ? '100% 50%' : '0% 50%' }, sScene]}>
          {reduce ? null : (
            <VideoView player={player} style={full} contentFit="cover" nativeControls={false} playsInline surfaceType="textureView" />
          )}
          <Animated.View style={[full, sStill]}><Image source={art.end} style={full} fadeDuration={0} /></Animated.View>
          {/* 두 장 다 미리 읽어 둔다 — 누른 순간 바로 바뀌게 */}
          {(['male', 'female'] as const).map((w) => (
            <Animated.View key={w} style={[full, sex === w ? sPick : s.hidden]}><Image source={art[w]} style={full} fadeDuration={0} /></Animated.View>
          ))}
          {x0 > 1 ? (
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
          ) : null}
        </Animated.View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: D.bg }, sDark]} />

        {/* 글자 */}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: L, top: 60 * k + dy }, sLabel]}>
          <Text noTr allowFontScaling={false} style={[s.label, { fontSize: 11 * f, letterSpacing: 3 * f, lineHeight: 16 * k }]}>MILITARY TRACKER</Text>
        </Animated.View>
        <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={phase !== 'picked'} accessibilityRole="header"
          accessibilityLabel={script.lines.map((r) => r.map((x) => x.s).join('')).join(' ')}>
          {script.open ? (
            <Rise t={t} u={u} at={script.open.at} out={script.open.out} rise={T.lineRise * k} style={line(0)}>
              <Text noTr allowFontScaling={false} style={title}>{script.open.s}</Text>
            </Rise>
          ) : null}
          {script.lines.map((row, i) => (
            <View key={i} style={line(i)}>
              {row.map((x) => (
                <Rise key={x.s} t={t} u={u} at={x.at} rise={T.lineRise * k}>
                  <Text noTr allowFontScaling={false} style={[title, x.red && s.red]}>{x.s.replace(/ /g, ' ')}</Text>
                </Rise>
              ))}
            </View>
          ))}
        </View>
        {sex ? (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sHello]} accessibilityLiveRegion="polite">
            {hello.map((x, i) => (
              <View key={x} style={line(i)}><Text noTr allowFontScaling={false} style={title}>{x}</Text></View>
            ))}
          </Animated.View>
        ) : null}

        {/* 고르기 — 몸을 눌러도 고른다 */}
        <View style={StyleSheet.absoluteFill} pointerEvents={choosing ? 'box-none' : 'none'}>
          {choosing ? (['male', 'female'] as const).map((w, i) => (
            <Pressable key={w} onPress={() => { haptic.tap(); pick(w); }} accessible={false}
              style={{ position: 'absolute', left: x0 + (vw / 2) * i, top: 150 * k, width: vw / 2, height: 530 * k }} />
          )) : null}
          <Rise t={t} u={u} at={T.ask} rise={14 * k} style={[s.center, { top: 694 * k }]}>
            <Text noTr maxFontSizeMultiplier={1.2} style={[s.ask, { fontSize: 17 * f, lineHeight: 24 * k }]}>{copy.ask}</Text>
          </Rise>
          {button('male', T.male, L)}
          {button('female', T.female, L + cw / 2 + 5)}
          <Rise t={t} u={u} at={T.have} rise={14 * k} style={[s.center, { top: Math.max(802 * k - 20, 753 * k + pillH / 2 + 2) }]}>
            <PressableScale onPress={() => pick(null)} haptic="select" style={s.have} accessibilityRole="button">
              <Text noTr maxFontSizeMultiplier={1.2} style={[s.haveTxt, { fontSize: Math.max(12, 13.5 * f) }]}>{copy.have}</Text>
            </PressableScale>
          </Rise>
        </View>

        {phase !== 'picked' ? (
          <Animated.View pointerEvents={skipOn ? 'auto' : 'none'} accessibilityElementsHidden={!skipOn} importantForAccessibility={skipOn ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', right: L - 12, top: 68 * k + dy - 22 }, sSkip]}>
            <PressableScale onPress={() => toEnd(false)} haptic="select" style={s.skip} accessibilityRole="button" accessibilityLabel={copy.skip}>
              <Text noTr maxFontSizeMultiplier={1.2} style={[s.skipTxt, { fontSize: Math.max(11, 13 * f) }]}>{copy.skip}</Text>
            </PressableScale>
          </Animated.View>
        ) : null}
      </Animated.View>
      {/* 고른 뒤 한 번 더 누르면 바로 넘어간다(두 번 빠르게 누른 것은 빼고) */}
      {phase === 'picked' ? (
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => { const p = picked.current; if (p && Date.now() - p.at > 250) p.go(); }} />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, overflow: 'hidden' },
  hidden: { opacity: 0 },
  edge: { position: 'absolute', left: -3, top: -1 }, // 영상 끝 1px 이 새지 않게 조금 넓게
  label: { color: D.muted, fontWeight: '700' },
  title: { fontWeight: '800', color: D.ink },
  red: { color: D.red },
  center: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  ask: { fontWeight: '700', color: D.ink, textAlign: 'center' },
  pill: { flex: 1, backgroundColor: D.ink, alignItems: 'center', justifyContent: 'center' },
  pillTxt: { fontWeight: '700', color: D.bg },
  skip: { height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  skipTxt: { fontWeight: '600', color: D.mid },
  have: { height: 40, paddingHorizontal: 12, justifyContent: 'center' },
  haveTxt: { color: D.mid, fontWeight: '600', textDecorationLine: 'underline' },
});
