/**
 * 첫 실행 인트로 — 설치 후 한 번(언어 고르기 다음, 가입 앞). 기획: claude.ai 아티팩트 '밀리터리트래커 첫 실행 인트로'(4.5초 시제품)를
 * 앱에 맞게 고친 것(12/14):
 *  · 로그인 뒤가 아니라 가입 앞 — "몸 만들 준비, 되셨나요?" 가 가입할 이유가 되게.
 *  · '소리 켜고 / 무음' 고르는 화면 없음 — 바로 시작. 소리는 아직 없고 진동만(진동 끔 설정을 따른다).
 *  · 마지막 장면 = 첫 질문. 두 몸 중 하나를 누르면 그게 성별 답(온보딩이 이어받아 첫 질문을 건너뛴다).
 *  · 강조색은 앱 포인트 빨강(라벤더 아님). 남자 시작 몸은 살이 있는 몸(F4M2) — 바뀌는 게 보이게.
 *  · 3D 는 실제 앱 아바타(AvatarView live, 기본 3/4 각도 — 등을 보이며 도는 등장은 두 몸이 뒤돌아 선 것처럼 보여 뺐다). 준비 전에는 같은 칸의 미리 찍은 사진이 자리를 지킨다 — 3D 가 안 되는 기기도 같은 장면.
 *    인트로가 도는 동안 3D 엔진 · 모델이 데워져서 온보딩 3D 가 기다리지 않는다.
 *
 * 시간표(ms): 0 검정 → 200 왼쪽 조명(남) → 520 오른쪽 조명(여) → 850 '환영합니다.' → 1000 건너뛰기 →
 *   1500 지금 몸 → 목표 몸(1.15초, 진동 틱) → 2250 '몸 만들 준비, 되셨나요?' → 2700 변신 끝(빨간 테두리 번쩍 · 진동) →
 *   3300 '시작할 몸을 골라 주세요'(여기서 멈춰 기다림).
 * 건너뛰기 = 마지막 장면으로 바로. 동작 줄이기 = 처음부터 마지막 장면(서서히 나타남, 진동 없음).
 * 언제: 로그아웃 상태 · 이 기기에서 아직 안 봤을 때만(라우팅 가드, src/stores/introStore.ts). 온보딩을 끝낸 계정은 보지 않는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, LinearGradient, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { hideSplash } from '../src/components/brand/splash';
import { AvatarView } from '../src/components/body/AvatarView';
import { PressableScale, haptic } from '../src/ui';
import { getLang, type Lang } from '../src/i18n';
import { finishIntro } from '../src/stores/introStore';
import type { Coord, Sex } from '../src/utils/bodyComp';

// 이 화면 글자 — 언어별로 직접(강조 한 글자를 끼워야 해서 사전을 거치지 않는다, noTr)
const COPY: Record<Lang, {
  welcome: string; pre: string; em: string; post: string; choose: string; sub: string;
  male: string; female: string; skip: string; have: string;
}> = {
  ko: { // i18n-skip — 이 화면은 사전을 거치지 않는다(noTr)
    welcome: '환영합니다.', pre: '', em: '몸', post: ' 만들 준비,\n되셨나요?', // i18n-skip
    choose: '시작할 몸을 골라 주세요', sub: '몇 가지만 답하면 지금 몸과 예상 몸을 3D로 보여 드려요.', // i18n-skip
    male: '남성', female: '여성', skip: '건너뛰기', have: '이미 계정이 있어요', // i18n-skip
  },
  en: {
    welcome: 'Welcome.', pre: 'Ready to build\nyour ', em: 'body', post: '?',
    choose: 'Pick the body to start with', sub: 'Answer a few questions to see your body now and your projected body in 3D.',
    male: 'Male', female: 'Female', skip: 'Skip', have: 'I already have an account',
  },
  ja: {
    welcome: 'ようこそ。', pre: '', em: '体', post: 'づくりの準備は\nできましたか？',
    choose: 'はじめる体を選んでください', sub: 'いくつか答えるだけで、今の体と予想の体を3Dで見られます。',
    male: '男性', female: '女性', skip: 'スキップ', have: 'アカウントをお持ちの方',
  },
};

// 지금 몸 → 목표 몸 (엔진 좌표 — 칸은 미리 찍은 사진용)
const BODIES: Record<Sex, { from: Coord; fromCell: string; to: Coord; toCell: string }> = {
  male: { from: { f: 3.8, m: 2.2 }, fromCell: 'F4M2', to: { f: 1.8, m: 4 }, toCell: 'F2M4' },
  female: { from: { f: 3.6, m: 2.2 }, fromCell: 'F4M2', to: { f: 2, m: 3.2 }, toCell: 'F2M3' },
};

const T = { lightL: 200, lightR: 520, welcome: 850, skip: 1000, morph: 1500, ready: 2250, impact: 2700, choose: 3300 } as const;
const MORPH_MS = 1150;
const TICKS = [1620, 1800, 1960, 2100, 2230, 2350];
const ease = Easing.bezier(0.22, 1, 0.36, 1);

type Phase = 'play' | 'choose';

/** 조명 — 위에서 내려오는 빛줄기 + 바닥에 고인 빛 */
function Spot({ w, h }: { w: number; h: number }) {
  const cx = w / 2;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
          <Stop offset="0.7" stopColor="#FFFFFF" stopOpacity="0.05" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id="pool" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.20" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Polygon points={`${cx - w * 0.08},0 ${cx + w * 0.08},0 ${cx + w * 0.5},${h * 0.92} ${cx - w * 0.5},${h * 0.92}`} fill="url(#beam)" />
      <Ellipse cx={cx} cy={h * 0.93} rx={w * 0.48} ry={h * 0.05} fill="url(#pool)" />
    </Svg>
  );
}

export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const c = COPY[getLang()];
  const W = Math.min(winW || 390, 430);
  // 위(제목) · 아래(고르기) 자리를 빼고 남는 높이에 맞춘다 — 작은 화면(SE)에서 아래 '이미 계정이 있어요'가 잘리지 않게
  const fitH = (winH || 844) - insets.top - insets.bottom - 410;
  const avW = Math.max(96, Math.min(176, Math.floor((W - 40) / 2) - 4, Math.floor(fitH / 1.18 / 1.5)));
  const avH = Math.round(avW * 1.5);
  const stageH = Math.round(avH * 1.18);

  const [phase, setPhase] = useState<Phase>('play');
  const [morphed, setMorphed] = useState(false);
  const [skipOn, setSkipOn] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const done = useRef(false);

  const litL = useSharedValue(0);
  const litR = useSharedValue(0);
  const welcome = useSharedValue(0);
  const ready = useSharedValue(0);
  const flash = useSharedValue(0);
  const bump = useSharedValue(1);
  const choose = useSharedValue(0);
  const all = useSharedValue(reduce ? 0 : 1);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  /** 마지막 장면으로 — 건너뛰기 · 동작 줄이기 */
  const toEnd = useCallback((fade: boolean) => {
    clear();
    const d = fade ? 420 : 260;
    litL.value = withTiming(1, { duration: d });
    litR.value = withTiming(1, { duration: d });
    welcome.value = withTiming(0, { duration: d });
    ready.value = withTiming(1, { duration: d });
    choose.value = withTiming(1, { duration: d });
    all.value = withTiming(1, { duration: d });
    setMorphed(true);
    setSkipOn(false);
    setPhase('choose');
  }, [litL, litR, welcome, ready, choose, all]);

  useEffect(() => {
    if (reduce) {
      toEnd(true);
      return clear;
    }
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    at(T.lightL, () => { litL.value = withTiming(1, { duration: 260, easing: ease }); haptic.set(); });
    at(T.lightR, () => { litR.value = withTiming(1, { duration: 260, easing: ease }); haptic.set(); });
    at(T.welcome, () => { welcome.value = withTiming(1, { duration: 420, easing: ease }); });
    at(T.skip, () => setSkipOn(true));
    at(T.morph, () => setMorphed(true));
    TICKS.forEach((ms) => at(ms, () => haptic.select()));
    // 앞 글자가 다 사라진 뒤에 다음 글자 — 같이 겹치면 두 줄이 엉켜 보인다
    at(T.ready - 220, () => { welcome.value = withTiming(0, { duration: 200 }); });
    at(T.ready, () => { ready.value = withTiming(1, { duration: 420, easing: ease }); });
    at(T.impact, () => {
      haptic.success();
      flash.value = withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 520 }));
      bump.value = withSequence(withTiming(1.015, { duration: 90 }), withTiming(1, { duration: 360, easing: ease }));
    });
    at(T.choose, () => {
      haptic.select();
      choose.value = withTiming(1, { duration: 480, easing: ease });
      setSkipOn(false);
      setPhase('choose');
    });
    return clear;
    // 한 번만 — 다시 그려져도 시간표를 새로 시작하지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(sex: Sex | null) {
    if (done.current) return;
    done.current = true;
    clear();
    finishIntro(sex);
    if (sex) {
      haptic.tap();
      router.replace('/auth/signup');
    } else {
      router.replace('/auth/login');
    }
  }

  const sAll = useAnimatedStyle(() => ({ opacity: all.value, transform: [{ scale: bump.value }] }));
  const sL = useAnimatedStyle(() => ({ opacity: 0.08 + 0.92 * litL.value }));
  const sR = useAnimatedStyle(() => ({ opacity: 0.08 + 0.92 * litR.value }));
  const sSpotL = useAnimatedStyle(() => ({ opacity: litL.value }));
  const sSpotR = useAnimatedStyle(() => ({ opacity: litR.value }));
  const sWelcome = useAnimatedStyle(() => ({ opacity: welcome.value, transform: [{ translateY: (1 - welcome.value) * 8 }] }));
  const sReady = useAnimatedStyle(() => ({ opacity: ready.value, transform: [{ translateY: (1 - ready.value) * 8 }] }));
  const sLabel = useAnimatedStyle(() => ({ opacity: Math.max(welcome.value, ready.value) * 0.9 }));
  const sFlash = useAnimatedStyle(() => ({ opacity: flash.value }));
  const sChoose = useAnimatedStyle(() => ({ opacity: choose.value, transform: [{ translateY: (1 - choose.value) * 14 }] }));

  const body = (sex: Sex, style: object) => {
    const b = BODIES[sex];
    return (
      <View style={{ width: avW, height: stageH, alignItems: 'center', justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, sex === 'male' ? sSpotL : sSpotR]} pointerEvents="none">
          <Spot w={avW} h={stageH} />
        </Animated.View>
        <Animated.View style={style}>
          <AvatarView sex={sex} cell={morphed ? b.toCell : b.fromCell} coord={morphed ? b.to : b.from} width={avW}
            live morphMs={MORPH_MS} label={sex === 'male' ? c.male : c.female} />
        </Animated.View>
        {phase === 'choose' ? (
          <PressableScale style={StyleSheet.absoluteFill} onPress={() => pick(sex)} haptic="select"
            accessibilityRole="button" accessibilityLabel={sex === 'male' ? c.male : c.female} />
        ) : null}
      </View>
    );
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }]}
      onLayout={() => requestAnimationFrame(() => requestAnimationFrame(hideSplash))}>
      <StatusBar style="light" />
      <Animated.View style={[s.fill, sAll]}>
        <View style={s.top}>
          {skipOn ? (
            <PressableScale onPress={() => toEnd(false)} haptic="select" style={s.skip} accessibilityRole="button" accessibilityLabel={c.skip}>
              <Text noTr style={s.skipTxt}>{c.skip}</Text>
            </PressableScale>
          ) : <View style={s.skipGap} />}
        </View>

        <View style={s.head}>
          <Animated.View style={sLabel}><Text noTr style={s.label}>MILITARY TRACKER</Text></Animated.View>
          <View style={s.titleBox}>
            <Animated.View style={[s.titleLayer, sWelcome]}>
              <Text noTr style={s.title}>{c.welcome}</Text>
            </Animated.View>
            <Animated.View style={[s.titleLayer, sReady]}>
              <Text noTr style={s.title} accessibilityRole="header">
                {c.pre}<Text noTr style={s.em}>{c.em}</Text>{c.post}
              </Text>
            </Animated.View>
          </View>
        </View>

        <View style={s.fill} />

        <View style={s.stage}>
          {body('male', sL)}
          {body('female', sR)}
        </View>

        {/* 남는 높이를 위 · 아래로 나눠 몸을 가운데에 — 큰 화면에서 제목 밑이 휑하지 않게 */}
        <View style={s.fillHalf} />

        <Animated.View style={[s.bottom, sChoose]} pointerEvents={phase === 'choose' ? 'auto' : 'none'}>
          <Text noTr style={s.choose}>{c.choose}</Text>
          <View style={s.row}>
            {(['male', 'female'] as const).map((sex) => (
              <PressableScale key={sex} onPress={() => pick(sex)} haptic="select" style={s.pill}
                accessibilityRole="button" accessibilityLabel={sex === 'male' ? c.male : c.female}>
                <Text noTr style={s.pillTxt}>{sex === 'male' ? c.male : c.female}</Text>
              </PressableScale>
            ))}
          </View>
          <Text noTr style={s.sub}>{c.sub}</Text>
          <PressableScale onPress={() => pick(null)} haptic="select" style={s.have} hitSlop={8} accessibilityRole="button">
            <Text noTr style={s.haveTxt}>{c.have}</Text>
          </PressableScale>
        </Animated.View>
      </Animated.View>
      {/* 변신 끝 — 빨간 테두리가 한 번 번쩍 */}
      <Animated.View style={[StyleSheet.absoluteFill, s.flash, sFlash]} pointerEvents="none" />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg },
  fill: { flex: 1 },
  fillHalf: { flex: 0.6 },
  top: { height: 36, alignItems: 'flex-end', paddingHorizontal: 16 },
  skip: { paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: 'rgba(244,244,245,0.08)', justifyContent: 'center' },
  skipTxt: { fontSize: 13, fontWeight: '600', color: D.mid },
  skipGap: { height: 32 },
  head: { paddingHorizontal: 24, marginTop: 18 },
  label: { fontSize: 11, letterSpacing: 3, color: D.muted, fontWeight: '700' },
  titleBox: { marginTop: 10, minHeight: 84 },
  titleLayer: { position: 'absolute', left: 0, right: 0, top: 0 },
  title: { fontSize: 32, lineHeight: 40, fontWeight: '800', color: D.ink, letterSpacing: -0.5 },
  em: { color: D.red },
  stage: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  bottom: { paddingHorizontal: 24, paddingTop: 14 },
  choose: { fontSize: 17, fontWeight: '700', color: D.ink, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  pill: { flex: 1, height: 54, borderRadius: 27, backgroundColor: D.ink, alignItems: 'center', justifyContent: 'center' },
  pillTxt: { fontSize: 16, fontWeight: '700', color: D.bg },
  sub: { marginTop: 12, fontSize: 12.5, lineHeight: 18, color: D.muted, textAlign: 'center' },
  have: { alignSelf: 'center', marginTop: 10, paddingVertical: 6 },
  haveTxt: { fontSize: 13.5, color: D.mid, fontWeight: '600', textDecorationLine: 'underline' },
  flash: { borderWidth: 2, borderColor: D.red, borderRadius: 4 },
});
