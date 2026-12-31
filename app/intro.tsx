/**
 * 첫 실행 인트로 v2 — 설치 후 한 번(언어 고르기 다음, 가입 앞). v1(12/14)의 자리 · 흐름은 그대로, 보이는 장면만 새로 만들었다(12/15 대표 확정).
 *  빛 한 줄기가 지나가면 지금 몸 → 예상 몸. 트레이너가 한 문장을 묻고, 성별을 고르면 인사와 약속 두 줄, '이번엔 제대로 바꿀게요'를 누르면 기능 슬라이드(welcome) → 가입.
 *  · 몸 장면 = 미리 찍은 영상(앱 아바타 파일 그대로 · 조명만 다름). 글자 · 버튼 · 소리 · 진동은 앱이 직접 — 시간표는 src/components/intro/timeline.ts 한 곳.
 *  · 고른 뒤 장면은 영상 없이 사진 한 장(안 고른 쪽이 어두운 그림)을 겹치고 천천히 다가간다.
 *  · 마지막 장면 = 첫 질문. 고른 성별은 온보딩이 이어받는다(introStore). '이미 계정이 있어요' → 로그인.
 *  · 새해판: 폰 날짜가 2026-12-16 ~ 2027-01-31 이면 2026 → 2027 숫자가 함께 바뀐다(introVersion, 12/16 대표 — 지금부터). 새해 인사는 1/1 부터(introAfter). 지나면 저절로 기본판.
 *  · 건너뛰기 · 앱을 나갔다 옴 · 도중에 영상 오류 = 마지막 장면으로. 동작 줄이기 · 영상이 1.5초 안에 안 뜸 = 처음부터 사진(소리 · 진동 없음).
 *  · 영상이 끝나면 같은 그림의 사진으로 덮는다 — 고르기 화면이 영상의 마지막 프레임에 기대지 않게.
 *  · 고른 뒤에는 저절로 넘어가지 않는다. 세 문장을 다 읽고 단추를 눌러야 넘어간다(12/29 대표). 잘못 골랐으면 뒤로.
 *  · 되돌아오기(12/28 대표): 고른 뒤 장면 · 기능 슬라이드 · 로그인에서 뒤로 가면 고르기로. 영상 · 소리는 다시 내지 않고, 고른 성별은 지우고 새로 고르게 한다.
 *    고르기에서 한 번 더 뒤로 가면 언어 고르기(안드로이드 뒤로 단추). 어디로 가는지는 src/utils/firstRunBack.ts.
 *  · 3D 엔진 · 모델은 영상이 끝나고 고르기를 기다리는 동안 데운다 — 영상 중에는 아무것도 안 돌린다.
 *  · 12/24 영상 · 소리를 v7 B(별이 모여 숫자 → 공이 치고 → 부서져 쏟아지고 → 두 사람이 선다, 3.9초)로 바꿨다 — 흐름 · 자리 · 끝 사진은 그대로, 시각만 timeline.ts 에서.
 * 언제 보이나: 로그아웃 상태 · 이 기기에서 아직 안 봤을 때만(라우팅 가드, src/stores/introStore.ts).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { hideSplash } from '../src/components/brand/splash';
import { preload3D } from '../src/components/body/avatar3d/Avatar3D';
import { COPY, REST, T, ZOOM, cues, introAfter, introVersion, lateSkip, type IntroVersion } from '../src/components/intro/timeline';
import { openIntroSound, type IntroSound } from '../src/components/intro/sound';
import { INTRO_ART, REF_H, SceneEdge, headTopY, sceneFrame, zoomOrigin } from '../src/components/intro/endScene';
import { PressableScale, haptic } from '../src/ui';
import { getLang } from '../src/i18n';
import { finishIntro, reopenIntro, useIntroStore } from '../src/stores/introStore';
import { useAuthStore } from '../src/stores/authStore';
import { introBack, opensAtChoose } from '../src/utils/firstRunBack';
import type { Sex } from '../src/utils/bodyComp';

const ART = INTRO_ART;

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

/** 고른 뒤 올라오는 조각. u = 고른 뒤 시각(초), v = 넘어가는 중 */
function After({ u, v, at, rise, style, pointerEvents, children }: {
  u: SharedValue<number>; v: SharedValue<number>; at: number; rise: number; style?: StyleProp<ViewStyle>; pointerEvents?: 'auto' | 'none'; children: ReactNode;
}) {
  const a = useAnimatedStyle(() => {
    const p = (u.value - at) / T.lineDur;
    return { opacity: clamp01(p / 0.6) * (1 - v.value), transform: [{ translateY: rise * (1 - settle(p)) }] };
  });
  return <Animated.View pointerEvents={pointerEvents} style={[style, a]}>{children}</Animated.View>;
}

/** '이미 계정이 있어요'로 연 로그인 아래에 이 화면이 남는다(뒤로 가면 고르기로). 로그인하고 나면 영상 · 사진을 들고 있지 않게 비운다 */
export default function IntroScreen() {
  const router = useRouter();
  const signedIn = useAuthStore((st) => !!st.user);
  const joining = useAuthStore((st) => !!st.user && !st.user.onboardingDone);
  const [joined] = useState(signedIn); // 가입한 뒤 온보딩 첫 질문에서 뒤로 온 사람(12/29) — 성별을 다시 고르면 온보딩으로 돌아간다
  // 여기서 새로 고치면(웹) 로그인이 되살아나기 전에 이 화면이 먼저 열려 빈 화면에 갇혔다(12/30) → 하던 질문으로. 껐다 켠 앱과 같다.
  // 앞에 있을 때만 — 로그인 화면 아래에 깔려 있을 때는 라우팅 가드가 데려간다
  const stuck = joining && !joined;
  useFocusEffect(useCallback(() => { if (stuck) router.replace('/onboard' as never); }, [stuck, router]));
  return signedIn && !joined ? <View style={s.root} /> : <Intro joined={joined} />;
}

function Intro({ joined }: { joined: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [again] = useState(() => opensAtChoose(useIntroStore.getState().seen)); // 되돌아왔다
  const photo = reduce || again; // 영상 없이 마지막 장면 사진으로 시작
  const copy = COPY[getLang()];
  const [ver] = useState(() => introVersion(new Date()));
  const art = ART[ver];
  const script = copy[ver];
  const [after] = useState(() => introAfter(copy, ver, new Date()));

  const [size, setSize] = useState({ w: 390, h: REF_H });
  const [phase, setPhase] = useState<'play' | 'choose' | 'picked'>('play');
  const [sex, setSex] = useState<Sex | null>(null);
  const [skipOn, setSkipOn] = useState(false);
  const [goOn, setGoOn] = useState(false); // 넘어가는 단추가 다 올라왔다

  const t = useSharedValue(0); // 장면 시각(초)
  const u = useSharedValue(0); // 고른 뒤 시각(초)
  const v = useSharedValue(0); // 넘어가는 중(0 → 1)
  const all = useSharedValue(1); // 사진으로 시작할 때 전체가 서서히
  const still = useSharedValue(0); // 마지막 장면 사진(건너뛰기 · 영상 실패)

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const fired = useRef(new Set<string>()); // 이미 낸 소리 · 진동 — 시각을 다시 맞춰도 두 번 나지 않게
  const sound = useRef<IntroSound | null>(null);
  const started = useRef(false);
  const over = useRef(false); // 영상 구간이 끝났다(고르기로 넘어감)
  const picked = useRef<(() => void) | null>(null); // 고른 뒤 넘어가는 일
  const leaving = useRef(false); // 다음 화면을 열었다
  const chimed = useRef(false); // 고를 때 소리는 한 번만

  const player = useVideoPlayer(photo ? null : art.video, (p) => {
    p.loop = false;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers'; // 듣던 음악을 끊지 않는다
    // 돌리기는 아래에서, 소리 준비가 끝난 뒤에 — 여기서 돌리면 소리를 여는 동안 영상만 앞서 가 첫 소리가 잘린다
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
    if (again) reopenIntro(); // 새로 고를 때까지는 '모름'. 여기서 앱을 꺼도 잘못 고른 성별이 남지 않는다
    if (photo) {
      toEnd(true);
      return clear;
    }
    const snd = openIntroSound(ver);
    sound.current = snd;
    /** 지금 영상 시각 기준으로 남은 일들을 (다시) 건다. 글자는 있던 자리(shown)에서 이어 간다 — 뒤로 튀지 않게 */
    const run = (from: number, shown = from) => {
      clear();
      const set = Date.now();
      /** 폰이 바빠 걸어 둔 때보다 몇 초 늦게 불렸나 */
      const late = (wait: number) => Math.max(0, (Date.now() - set) / 1000 - wait);
      t.value = withTiming(REST, { duration: Math.max(0, REST - from) * 1000, easing: Easing.linear });
      const after = (sec: number, fn: () => void) => { timers.current.push(setTimeout(fn, sec * 1000)); };
      const once = (key: string, fn: () => void) => () => { if (!fired.current.has(key)) { fired.current.add(key); fn(); } };
      // 지난 일은 어떻게 하나 — 버릴 것 · 건너뛰어 낼 것 · 꼭 할 것을 cues 가 정한다(timeline.ts)
      const c = cues(from, shown);
      c.sounds.forEach(({ n, wait, skip }) => {
        const go = once(n, () => { const at = lateSkip(n, skip, late(wait)); if (at !== null) snd.play(n, at); });
        if (wait) after(wait, go); else go();
      });
      c.haptics.forEach(({ sec, k, wait }) => after(wait, once(`h${sec}`, () => { if (late(wait) < 0.25) haptic[k](); })));
      after(c.skipOn, () => setSkipOn(true));
      after(c.ready, () => toChoose(c.videoLeft));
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
        if (!over.current && Math.abs(now - t.value) > 0.06) run(now, t.value);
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
    if (player.playing) begin(); else player.play();
    const late = setTimeout(fail, T.videoTimeout * 1000);
    // 무슨 일이 있어도 고르기까지는 간다 — 시간표(clear)와 따로 도는 마지막 그물
    const net = setTimeout(() => toEnd(false), (T.videoTimeout + REST) * 1000);
    const away = AppState.addEventListener('change', (s) => {
      if (s === 'active') return;
      if (over.current) still.value = 1; // 안드로이드는 돌아왔을 때 멈춘 영상이 검을 수 있다
      else toEnd(false);
    });
    return () => {
      clear();
      clearTimeout(late);
      clearTimeout(net);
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
    const go = () => {
      if (leaving.current) return;
      leaving.current = true;
      clear();
      // 몸을 고르면 기능 슬라이드(app/welcome.tsx) → '이메일로 시작하기'가 가입으로(12/16). '이미 계정이 있어요'는 바로 로그인
      // 로그인은 이 위에 연다 — 잘못 눌렀으면 뒤로 가서 고르기로(예전엔 뒤로 가면 앱이 꺼졌다)
      if (s) router.replace((joined ? '/onboard' : '/welcome?from=intro') as never); else router.push('/auth/login');
      if (s) setTimeout(() => { preload3D(s); preload3D(s === 'male' ? 'female' : 'male'); }, 500); // 빨리 골라 못 데웠으면 기능 슬라이드 · 가입 화면에서
    };
    picked.current = go;
    finishIntro(s);
    if (!s) {
      all.value = withTiming(0, { duration: 200 });
      timers.current.push(setTimeout(go, 210));
      return;
    }
    setSex(s);
    setPhase('picked');
    const snd = sound.current;
    if (snd && !chimed.current) snd.play('pick');
    chimed.current = true;
    v.value = 0;
    u.value = withTiming(T.picked, { duration: T.picked * 1000, easing: Easing.linear });
    // 가입까지 마치고 성별만 고치러 온 사람은 인사와 대답을 이미 했다 — 고른 몸만 잠깐 보이고 하던 질문으로(12/30)
    if (joined) { timers.current.push(setTimeout(go, 450)); return; }
    timers.current.push(setTimeout(() => setGoOn(true), reduce ? 300 : (T.go + 0.15) * 1000));
  }

  /** 대답 단추: 글자와 단추만 거두고 고른 몸은 그대로 둔 채 넘어간다 */
  function start() {
    const go = picked.current;
    if (!go || leaving.current) return;
    setGoOn(false);
    v.value = withTiming(1, { duration: T.leave * 1000 });
    clear();
    timers.current.push(setTimeout(go, T.leave * 1000 + 10));
  }

  /** 고르기로 되돌린다 — 고른 뒤 장면에서 뒤로, 또는 로그인에서 뒤로 온 때. 이 화면이 살아 있는 채라 영상 · 소리는 그대로 멈춰 있다 */
  const reopen = () => {
    clear();
    sound.current?.stop();
    picked.current = null;
    leaving.current = false;
    setGoOn(false);
    reopenIntro();
    still.value = withTiming(1, { duration: 200 });
    all.value = withTiming(1, { duration: 260 });
    u.value = withTiming(0, { duration: 260 });
    toChoose();
    timers.current.push(setTimeout(() => setSex(null), 270)); // 다가간 자리에서 물러난 뒤에
  };
  const focused = useRef<() => void>(() => {});
  focused.current = () => { if (leaving.current) reopen(); };
  const back = useRef<() => boolean>(() => false);
  back.current = () => {
    const to = introBack(phase, leaving.current);
    if (to === 'choose') reopen();
    if (to === 'language') {
      leaving.current = true;
      router.replace('/language?back=%2Fintro' as never);
    }
    return true;
  };
  // 위에 로그인 화면이 떠 있는 동안에는 그 화면의 뒤로를 가로채지 않는다
  useFocusEffect(useCallback(() => {
    focused.current();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => back.current());
    return () => sub.remove();
  }, []));

  // 자리 — 화면 높이에 맞춘 한 배율(k). 넓은 화면(SE · 아이패드)은 양옆을 어둠으로 풀고, 긴 화면은 양옆이 조금 잘린다
  const { h, k, vw, x0 } = sceneFrame(size.w, size.h, insets.bottom); // 슬라이드(welcome)가 같은 식으로 같은 자리를 잇는다
  const L = Math.max(24, x0 + 24 * k);
  const cw = size.w - 2 * L;
  const f = Math.min(k, cw / 342); // 글자 배율 — 폭이 좁은 폴드에서 제목이 안 잘리게
  const dy = Math.max(0, insets.top - 60 * k);
  // 고른 뒤 세 줄은 다가간 머리 위에 — 위 여백이 큰 아이폰에서는 남은 자리만큼 줄인다(흰 머리에 흰 글자가 닿지 않게)
  const afterTop = Math.max(44 * k, insets.top + 2);
  const g = Math.min(1, Math.max(0.78, (headTopY(size.h, insets.bottom, ver, !!reduce) - 4 - afterTop) / (98 * k)));
  const pillH = Math.max(48, 52 * k);
  const zoom = reduce ? 0 : ZOOM[ver];

  const sAll = useAnimatedStyle(() => ({ opacity: all.value }));
  const sStill = useAnimatedStyle(() => ({ opacity: still.value }));
  const sPick = useAnimatedStyle(() => ({ opacity: ramp(u.value, 0, T.pickDim) }));
  const sScene = useAnimatedStyle(() => ({ transform: [{ scale: 1 + zoom * glide(u.value / T.zoomDur) }] }));
  const sLabel = useAnimatedStyle(() => ({ opacity: ramp(t.value, T.label[0], T.label[1]) * (1 - ramp(u.value, 0.02, 0.2)) }));
  const sSkip = useAnimatedStyle(() => ({ opacity: ramp(t.value, T.skipIn[0], T.skipIn[1]) * (1 - ramp(t.value, T.skipOut[0], T.skipOut[1])) }));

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
          style={[full, { left: x0, transformOrigin: zoomOrigin(sex) }, sScene]}>
          {photo ? null : (
            <VideoView player={player} style={full} contentFit="cover" nativeControls={false} playsInline surfaceType="textureView" />
          )}
          <Animated.View style={[full, sStill]}><Image source={art.end} style={full} fadeDuration={0} /></Animated.View>
          {/* 두 장 다 미리 읽어 둔다 — 누른 순간 바로 바뀌게 */}
          {(['male', 'female'] as const).map((w) => (
            <Animated.View key={w} style={[full, sex === w ? sPick : s.hidden]}><Image source={art[w]} style={full} fadeDuration={0} /></Animated.View>
          ))}
          {x0 > 1 ? <SceneEdge vw={vw} h={h} /> : null}
        </Animated.View>
        {/* 예전엔 여기서 화면 전체를 어둡게 덮고 넘어갔다 — 이제는 고른 몸을 그대로 둔 채 슬라이드가 같은 장면을 잇는다(12/17) */}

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
        {/* 고른 뒤 — 인사와 약속 두 줄 */}
        {sex && !joined ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible accessibilityRole="header" accessibilityLiveRegion="polite" accessibilityLabel={`${after.hi} ${after.say.join(' ')}`}>
            <After u={u} v={v} at={T.hi} rise={12 * k} style={{ position: 'absolute', left: L, top: afterTop }}>
              <Text noTr allowFontScaling={false} style={[s.hi, { fontSize: 20 * f * g, lineHeight: 26 * k * g }]}>{after.hi}</Text>
            </After>
            {after.say.map((x, i) => (
              <After key={i} u={u} v={v} at={T.say[i]} rise={T.lineRise * k} style={{ position: 'absolute', left: L, top: afterTop + (30 + 34 * i) * k * g }}>
                <Text noTr allowFontScaling={false} style={[s.title, { fontSize: 28 * f * g, lineHeight: 34 * k * g, letterSpacing: -0.5 * f }]}>{x}</Text>
              </After>
            ))}
          </View>
        ) : null}
        {sex && !joined ? (
          <After u={u} v={v} at={T.go} rise={18 * k} pointerEvents={goOn ? 'auto' : 'none'} style={{ position: 'absolute', left: L, top: 753 * k - pillH / 2, width: cw, height: pillH }}>
            <PressableScale onPress={start} haptic="set" style={[s.pill, { borderRadius: pillH / 2 }]} accessibilityRole="button" accessibilityLabel={after.go}>
              <Text noTr maxFontSizeMultiplier={1.2} style={[s.pillTxt, { fontSize: Math.max(14, 16 * f) }]}>{after.go}</Text>
            </PressableScale>
          </After>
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
          {joined ? null : (
            <Rise t={t} u={u} at={T.have} rise={14 * k} style={[s.center, { top: Math.max(802 * k - 20, 753 * k + pillH / 2 + 2) }]}>
              <PressableScale onPress={() => pick(null)} haptic="select" style={s.have} accessibilityRole="button">
                <Text noTr maxFontSizeMultiplier={1.2} style={[s.haveTxt, { fontSize: Math.max(12, 13.5 * f) }]}>{copy.have}</Text>
              </PressableScale>
            </Rise>
          )}
        </View>

        {phase !== 'picked' ? (
          <Animated.View pointerEvents={skipOn ? 'auto' : 'none'} accessibilityElementsHidden={!skipOn} importantForAccessibility={skipOn ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', right: L - 12, top: 68 * k + dy - 22 }, sSkip]}>
            <PressableScale onPress={() => toEnd(false)} haptic="select" style={s.skip} accessibilityRole="button" accessibilityLabel={copy.skip}>
              <Text noTr maxFontSizeMultiplier={1.2} style={[s.skipTxt, { fontSize: Math.max(11, 13 * f) }]}>{copy.skip}</Text>
            </PressableScale>
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, overflow: 'hidden' },
  hidden: { opacity: 0 },
  edge: { position: 'absolute', left: -3, top: -1 }, // 영상 끝 1px 이 새지 않게 조금 넓게
  label: { color: D.muted, fontWeight: '700' },
  title: { fontWeight: '800', color: D.ink },
  hi: { fontWeight: '700', color: D.ink },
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
