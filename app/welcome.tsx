/**
 * 로그아웃 첫 화면 — 기능 슬라이드 6장 + 아래 고정 시작 버튼(12/16, 필라이즈 벤치마크 1절).
 *  · 처음 켠 기기는 인트로(app/intro.tsx)가 먼저 한 번, 그 뒤로(로그아웃 · 다시 켬)는 이 화면이 첫 화면.
 *  · 슬라이드 그림은 실제 화면을 줄인 예시(숫자는 '예시' 표시) — 1장은 진짜 3D 몸이 바뀌고 3장은 진짜 자세 영상이 돈다.
 *    빈 상자에 재생 · 카메라 그림만 두지 않는다 — 못 불러온 그림으로 읽힌다(12/25 대표 "영상이 재생 안됨").
 *  · 4초마다 저절로 넘어가고, 손으로 넘기면 멈춘다. 동작 줄이기면 저절로 안 넘긴다.
 *  · 인트로에서 넘어오면(?from=intro) 이어지는 장면 — 인트로는 고른 몸으로 다가간 채 끝나고, 슬라이드 1장은 그 장면(같은 사진 ·
 *    같은 자리 · 같은 크기, src/components/intro/endScene.tsx)을 그대로 뒤에 깔고 글자 → 아래 버튼만 올라온다(ENTER_MS).
 *    사람은 바뀌지 않는다(12/17 대표 '그 사람 그대로'). 장을 넘기면 사진도 장과 함께 밀려 나간다. 폭이 넓은 화면(태블릿 · 웹)은 예전처럼 3D.
 *    사진 아래쪽(발)은 바탕으로 풀어 준다 — 장 점과 안내 칩이 다리 · 발 위에 겹쳐 보였다(12/25 가상 폰 녹화).
 *    위쪽 머리가 설명 글에 닿는 폰(위 여백이 큰 아이폰 · 세로가 짧은 폰)에서는 닿는 만큼 사진을 내린다.
 *  · 뒤로(12/28 대표): 인트로에서 고른 몸이 있으면 성별 고르기로 돌아간다 — 왼쪽 위 화살표 · 안드로이드 뒤로 단추 · 첫 장을 오른쪽으로 당기기(아이폰).
 *    몇 번째 장이든 한 번에(까닭은 src/utils/firstRunBack.ts). 고른 몸이 없으면(로그아웃 뒤) 첫 화면이라 화살표가 없고 앱을 내린다.
 *  · 아래: 사실만 적은 칩 · [Apple로 계속하기] [Google로 계속하기](1.1.3 빌드부터 · 설정이 있을 때만) · 이메일로 시작하기 ·
 *    이미 계정이 있어요 · 가입 없이 둘러보기(애플 5.1.1(v)).
 * 테마와 상관없이 항상 다크. 스플래시를 이어받는다(첫 화면이면 여기서 걷는다).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { hideSplash } from '../src/components/brand/splash';
import { AvatarView } from '../src/components/body/AvatarView';
import ExerciseMedia from '../src/components/ExerciseMedia';
import { SocialButtons, useSocialSupport } from '../src/components/auth/SocialButtons';
import { anySocial } from '../src/services/socialAuth';
import { lastLoginWays } from '../src/services/socialWays';
import { FONT, PressableScale, haptic } from '../src/ui';
import { LANG_NAME, t, useLang } from '../src/i18n';
import { useIntroStore } from '../src/stores/introStore';
import { IntroEndScene, headTopY } from '../src/components/intro/endScene';
import { introVersion } from '../src/components/intro/timeline';
import { phaseNutrition } from '../src/utils/projection';
import { pulledBack, welcomeBack } from '../src/utils/firstRunBack';

type Slide = { title: string; sub: string; art: (w: number, h: number) => React.ReactNode };

const AUTO_MS = 4000;
/** 인트로에서 넘어올 때 — 글자 · 버튼이 올라오는 시간 */
const ENTER_MS = 1000;
/** 이어 들어왔을 때 저절로 넘기기를 늦게 시작한다 — 고른 몸을 잠깐 더 보여 준다(첫 넘김 ≈ 5.5초) */
const FIRST_HOLD_MS = 500;
/** 이어 받은 사진이 물러나는 폭(10%)과 그 기준 높이(발) */
const BACK = 0.1;
const FOOT = 0.84;
/** 1장 사진이 바탕으로 풀리는 높이 — 점 줄 바로 위에서 다 가려진다. 낮은 폰은 보이는 몸의 1/3 남짓만 */
const FADE_H = 130;
/** 설명 글과 머리 사이 */
const HEAD_GAP = 8;

/** 0~1 사이 구간 a~b 를 0~1 로 */
function seg(v: number, a: number, b: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (v - a) / (b - a)));
}

/**
 * 그림을 그려 두는 장 — 지금 장과 양옆. 끝 장과 첫 장도 이웃으로 친다: 끝에서 처음으로 돌아갈 때
 * 넘어가기도 전에 끝 장의 카드가 먼저 사라졌다(12/25 녹화). 첫 장의 3D 몸도 미리 그려 둔다
 */
function beside(i: number, page: number, total: number): boolean {
  const d = Math.abs(i - page);
  return Math.min(d, total - d) <= 1;
}

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const reduce = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  // 웹은 폭을 모른 채(390) 미리 그려 둔 HTML 에 이어 붙는다. 붙는 순간 폭이 다르면 리액트가 고치지 않아 390 폭이 그대로 남는다 — 붙은 다음 진짜 폭으로(12/25)
  const [joined, setJoined] = useState(Platform.OS !== 'web');
  useEffect(() => { setJoined(true); }, []);
  const W = Math.min((joined && winW) || 390, 520);
  const artW = Math.min(W - 48, 340);
  const sup = useSocialSupport();
  const social = anySocial(sup);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  // 이 기기에서 이메일로 로그인하던 사람 — 버튼 위에 '이메일로 로그인했어요'라고 알려 주고 가입 화면을 열면, 다 적은 뒤에야 막힌다(12/28)
  const [hadMail, setHadMail] = useState(false);
  useEffect(() => { lastLoginWays().then((w) => setHadMail(w.includes('이메일'))); }, []);
  // 가로 넘김 안의 장은 높이가 저절로 늘지 않는다 — 넘김 칸 높이를 재서 장마다 준다(그림이 가운데에 오게)
  const [pager, setPager] = useState({ y: 0, h: 0 });
  // 1장 글(제목 · 설명)이 끝나는 자리 — 넘김 칸 안에서
  const [textH, setTextH] = useState(0);
  const paused = useRef(!!reduce);
  const ref = useRef<ScrollViewInstance>(null);
  // 인트로에서 이어 들어왔는지 — 들어오는 장면(enter 0 → 1)
  const { from } = useLocalSearchParams<{ from?: string }>();
  const introSex = useIntroStore((st) => st.sex);
  const toIntro = useIntroStore((st) => welcomeBack(st.sex, st.repick)) === 'intro'; // 성별 고르기로 돌아갈 수 있다
  const [sceneSex] = useState(introSex); // 뒤에 깐 사진의 몸 — 되돌아가며 고른 성별이 지워져도 사라지는 동안 그대로
  // 인트로가 끝난 장면을 그대로 잇는다 — 폰 폭에서만(인트로가 그린 자리와 넘김 칸이 같은 폭일 때)
  const [photo] = useState(() => from === 'intro' && !!introSex && (winW || 390) <= 520);
  const [ver] = useState(() => introVersion(new Date()));
  const fromIntro = photo && !reduce;
  const enter = useSharedValue(fromIntro ? 0 : 1);
  // 첫 그림부터 장면을 그린다(재기 전 한 프레임이 비면 인트로와 이어지는 곳에 검은 화면이 낀다) — 실제 크기는 onLayout 이 고친다
  const [size, setSize] = useState<{ w: number; h: number } | null>(() => (winW && winH ? { w: winW, h: winH } : null));
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { scrollX.value = e.contentOffset.x; });
  const sScene = useAnimatedStyle(() => ({ transform: [{ translateX: -scrollX.value }] }));
  // 이어 받은 뒤 사진이 발을 기준으로 조금(10%) 물러난다 — 위쪽 제목 · 설명이 사진 속 '2027' 숫자와 겹치지 않게
  const pagerEnd = pager.y + pager.h; // = 점 줄 윗선
  const textEnd = pager.y + textH;
  const head = photo && size && textH ? FOOT * size.h - (FOOT * size.h - headTopY(size.h, insets.bottom, ver, !!reduce)) * (1 - BACK) : 0;
  const down = head ? Math.max(0, Math.round(textEnd + HEAD_GAP - head)) : 0;
  const fadeH = Math.round(Math.min(FADE_H, Math.max(60, (pagerEnd - textEnd) * 0.35)));
  const sBack = useAnimatedStyle(() => {
    const p = seg(enter.value, 0, 1);
    return { transform: [{ translateY: down * p }, { scale: 1 - BACK * p }] };
  });
  const [autoOn, setAutoOn] = useState(!fromIntro);
  useEffect(() => {
    if (!fromIntro) return;
    enter.value = withTiming(1, { duration: ENTER_MS, easing: Easing.inOut(Easing.cubic) });
    const tm = setTimeout(() => setAutoOn(true), ENTER_MS + FIRST_HOLD_MS);
    return () => clearTimeout(tm);
  }, [fromIntro, enter]);
  const sTop = useAnimatedStyle(() => ({ opacity: seg(enter.value, 0.1, 0.6) }));
  // 버튼이 올라올 때 같이 — 이어 받은 첫 순간은 인트로 마지막 장면 그대로다
  const sFade = useAnimatedStyle(() => ({ opacity: seg(enter.value, 0.2, 0.8) }));
  const sBottom = useAnimatedStyle(() => {
    const p = seg(enter.value, 0.4, 1);
    return { opacity: p, transform: [{ translateY: 14 * (1 - p) }] };
  });

  const slides: Slide[] = [
    { title: '지금 몸에서 목표 몸까지\n3D로 미리 봐요', sub: '목표 몸을 고르면\n거기까지 할 운동과 먹을 양을 알려 드려요.', art: (w, h) => (photo ? null : <ArtBody w={w} h={h} />) },
    { title: '하루에 얼마나 먹을지\n계산해 드려요', sub: '칼로리와 단백질을 근거 있는 식으로 계산하고, 어떤 연구를 썼는지도 보여 드려요.', art: (w) => <ArtProject w={w} /> },
    { title: '운동은 자세 영상을 보고\n따라 하면 돼요', sub: '지금 할 세트만 보여 드려요. 끝나면 한 번 눌러 기록해요.', art: (w, h) => <ArtSession w={w} h={h} /> },
    { title: '내 기록을 읽고\n답하는 AI 코치', sub: '운동 · 체중 · 식단 기록을 보고 다음 할 일을 알려 줘요.', art: (w) => <ArtCoach w={w} /> },
    // 글로 적기는 누구나 무료, 사진은 맥스만 — 누구나 쓰는 쪽을 보여 준다(12/25)
    { title: '먹은 걸 적으면\n칼로리를 계산해요', sub: "'김치찌개, 계란 2개'처럼 편하게 적어 주세요.", art: (w) => <ArtMeal w={w} /> },
    // 건강 앱 연동은 앱에만 있다
    ...(Platform.OS === 'web' ? [] : [{ title: '워치 · 체중계 기록도\n알아서 가져와요', sub: Platform.OS === 'ios' ? 'Apple 건강에 쌓인 기록을 읽어요.' : 'Health Connect에 쌓인 기록을 읽어요.', art: (w: number) => <ArtHealth w={w} /> }]),
  ];

  // 저절로 넘기기 — 손으로 넘기면 멈춘다. 가입 · 로그인 · 언어 화면에 가려져 있는 동안에도 멈춘다:
  // 돌아왔을 때 보던 장이 그대로 있고, 가려진 채 새로 생긴 영상 칸이 까맣게 남지 않는다(12/25 가상 폰)
  useFocusEffect(useCallback(() => {
    if (reduce || !autoOn) return;
    const id = setInterval(() => {
      if (paused.current) return;
      setPage((p) => {
        const next = (p + 1) % slides.length;
        ref.current?.scrollTo({ x: next * W, animated: true });
        return next;
      });
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [reduce, autoOn, W, slides.length]));

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / W);
    if (p !== page) haptic.select();
    setPage(p);
  };

  // 빠르게 두 번 누르면 가입 화면이 두 장 쌓였다(12/21) — 잠깐 막는다
  const wentAt = useRef(0);
  const go = (to: string) => {
    if (busy || Date.now() - wentAt.current < 1000) return;
    wentAt.current = Date.now();
    haptic.tap();
    router.push(to as never);
  };

  const goIntro = () => {
    if (busy || Date.now() - wentAt.current < 1000) return;
    wentAt.current = Date.now();
    haptic.select();
    router.replace('/intro' as never);
  };
  const back = useRef<() => void>(() => {});
  back.current = () => { if (toIntro) goIntro(); else if (!busy) BackHandler.exitApp(); };
  // 위에 가입 · 로그인 · 언어 화면이 떠 있는 동안에는 그 화면의 뒤로를 가로채지 않는다
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back.current(); return true; });
    return () => sub.remove();
  }, []));

  return (
    <View style={[s.root, { paddingTop: insets.top + 10 }]} onLayout={(e) => {
      const { width, height } = e.nativeEvent.layout;
      setSize((p) => (p && p.w === width && p.h === height ? p : { w: width, h: height }));
      requestAnimationFrame(() => requestAnimationFrame(hideSplash));
    }}>
      <StatusBar style="light" />
      {/* 인트로가 끝난 장면 — 같은 사진을 같은 자리에. 1장과 함께 밀려 나간다 */}
      {photo && sceneSex && size ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sScene]}>
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${sceneSex === 'female' ? '100%' : '0%'} ${FOOT * 100}%` }, sBack]}>
            <IntroEndScene sex={sceneSex} ver={ver} w={size.w} h={size.h} bottomInset={insets.bottom} reduce={!!reduce} />
          </Animated.View>
          {pager.h ? (
            <Animated.View style={[s.sceneFade, { top: pagerEnd - fadeH }, sFade]}>
              <LinearGradient colors={[`${D.bg}00`, `${D.bg}99`, D.bg]} locations={[0, 0.6, 1]} style={{ height: fadeH }} />
              <View style={{ flex: 1, backgroundColor: D.bg }} />
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}
      <Animated.View style={[s.top, sTop]}>
        <View style={s.topLeft}>
          {toIntro ? (
            <PressableScale onPress={goIntro} haptic={false} hitSlop={10} style={s.back} accessibilityRole="button" accessibilityLabel={t('뒤로')}>
              <Ionicons name="chevron-back" size={22} color={D.mid} />
            </PressableScale>
          ) : null}
          <Text noTr style={s.brand}>MILITARY TRACKER</Text>
        </View>
        <Pressable style={s.langBtn} hitSlop={12} onPress={() => router.push('/language?back=1' as never)} accessibilityRole="button"
          accessibilityLabel={`${LANG_NAME[lang]} · Language`} // i18n-skip — 언어 이름은 그 언어로
        >
          <Ionicons name="globe-outline" size={13} color={D.mid} />
          <Text noTr style={s.langTxt}>{LANG_NAME[lang]}</Text>
        </Pressable>
      </Animated.View>

      <Animated.ScrollView
        ref={ref}
        onScroll={onScroll}
        scrollEventThrottle={16}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { paused.current = true; }}
        onScrollEndDrag={(e) => { if (toIntro && pulledBack(e.nativeEvent.contentOffset.x)) goIntro(); }}
        onMomentumScrollEnd={onEnd}
        style={s.pager}
        onLayout={(e) => {
          const { y, height: h } = e.nativeEvent.layout;
          setPager((p) => (p.y === y && p.h === h ? p : { y, h }));
        }}
        contentContainerStyle={{ alignItems: 'stretch' }}
      >
        {slides.map((sl, i) => (
          <View key={i} style={[s.slide, { width: W }, pager.h ? { height: pager.h } : null]}>
            <Rise enter={enter} on={i === 0} onLayout={i ? undefined : (e) => setTextH(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
              <Text style={[s.title, W < 340 && s.titleSmall]} maxFontSizeMultiplier={1.2} accessibilityRole="header">{sl.title}</Text>
              <Text style={s.sub} maxFontSizeMultiplier={1.3}>{sl.sub}</Text>
            </Rise>
            <ArtBox>{(h) => (beside(i, page, slides.length) ? sl.art(artW, h) : null)}</ArtBox>
          </View>
        ))}
      </Animated.ScrollView>

      <Animated.View style={[s.dots, sTop]} accessibilityLabel={t('{n}번째 장 / {total}', { n: page + 1, total: slides.length })}>
        {slides.map((_, i) => <View key={i} style={[s.dot, i === page && s.dotOn]} />)}
      </Animated.View>

      <Animated.View style={[s.bottom, { paddingBottom: insets.bottom + 12 }, sBottom]}>
        <View style={s.chip}>
          <Ionicons name="checkmark-circle" size={14} color={D.mid} />
          <Text style={s.chipTxt}>운동 · 식단 · 체중 기록은 무료예요</Text>
        </View>
        <SocialButtons sup={sup} onBusy={setBusy} />
        <PressableScale style={[s.email, social ? s.emailGhost : s.emailMain]} onPress={() => go(social && hadMail ? '/auth/login' : '/auth/signup')} disabled={busy}
          accessibilityRole="button" accessibilityLabel={t('이메일로 시작하기')}>
          <Ionicons name="mail-outline" size={18} color={social ? D.ink : D.bg} />
          <Text style={[s.emailTxt, { color: social ? D.ink : D.bg }]}>이메일로 시작하기</Text>
        </PressableScale>
        <View style={s.links}>
          <PressableScale onPress={() => go('/auth/login')} haptic="select" hitSlop={8} style={s.linkBtn} accessibilityRole="button">
            <Text style={s.linkTxt}>이미 계정이 있어요 · 로그인</Text>
          </PressableScale>
          <Text noTr style={s.sep}>|</Text>
          <PressableScale onPress={() => go('/browse')} haptic="select" hitSlop={8} style={s.linkBtn} accessibilityRole="button">
            <Text style={s.linkTxt}>가입 없이 둘러보기</Text>
          </PressableScale>
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * 그림 자리 — 글 아래에 실제로 남은 높이를 재서 그 안에 그린다. 그래도 넘치면(제목이 세 줄인 언어 · 작은 폰 · 큰 글자) 통째로 줄인다.
 * 글 높이를 어림잡았더니 320 폭 영어 · 일본어 · 중국어에서 그림이 설명 글을 덮었다(12/25)
 */
function ArtBox({ children }: { children: (h: number) => React.ReactNode }) {
  const [room, setRoom] = useState(0);
  const [need, setNeed] = useState(0);
  const scale = room > 0 && need > room ? room / need : 1;
  return (
    <View style={s.artBox} onLayout={(e) => setRoom(Math.max(0, e.nativeEvent.layout.height - 24))}>
      {room > 0 ? <View style={scale < 1 && { transform: [{ scale }] }} onLayout={(e) => setNeed(e.nativeEvent.layout.height)}>{children(room)}</View> : null}
    </View>
  );
}

/** 첫 장 글자 — 인트로에서 넘어오면 몸이 물러난 뒤 올라온다 */
function Rise({ enter, on, onLayout, children }: { enter: SharedValue<number>; on: boolean; onLayout?: (e: LayoutChangeEvent) => void; children: React.ReactNode }) {
  const st = useAnimatedStyle(() => {
    if (!on) return {};
    const p = seg(enter.value, 0.15, 0.7);
    return { opacity: p, transform: [{ translateY: 16 * (1 - p) }] };
  });
  return <Animated.View style={st} onLayout={onLayout}>{children}</Animated.View>;
}

// ─── 슬라이드 그림 — 실제 화면을 줄인 예시 ──────────────────────────────

function Frame({ w, children }: { w: number; children: React.ReactNode }) {
  return <View style={[s.frame, { width: w }]}>{children}</View>;
}

function Example() {
  return (
    <View style={s.example}><Text style={s.exampleTxt}>예시</Text></View>
  );
}

/** 1장 — 진짜 3D 몸이 지금 → 목표로 바뀌었다 돌아온다 */
function ArtBody({ w, h }: { w: number; h: number }) {
  const [to, setTo] = useState(false);
  const reduce = useReducedMotion();
  // 인트로에서 고른 몸(있으면). 안 골랐으면 남성
  const sex = useIntroStore((st) => st.sex) ?? 'male';
  useFocusEffect(useCallback(() => {
    if (reduce) return;
    const id = setInterval(() => setTo((v) => !v), 2400);
    return () => clearInterval(id);
  }, [reduce]));
  const aw = Math.max(110, Math.min(210, Math.round(w * 0.62), Math.floor((h - 50) / 1.5)));
  return (
    <View style={{ width: w, alignItems: 'center' }}>
      {/* 손으로 돌리기는 끈다 — 몸을 잡고 옆으로 밀면 장이 안 넘어간다(돌리기가 손가락을 가져가서) */}
      <View pointerEvents="none">
        <AvatarView sex={sex} cell={to ? 'F2M4' : 'F4M2'} coord={to ? { f: 1.8, m: 4 } : { f: 3.8, m: 2.2 }} width={aw} live morphMs={1100}
          label={t(to ? '목표 몸' : '지금 몸')} />
      </View>
      <View style={s.bodyTags}>
        <Text style={[s.bodyTag, !to && s.bodyTagOn]}>지금</Text>
        <Ionicons name="arrow-forward" size={14} color={D.muted} />
        <Text style={[s.bodyTag, to && s.bodyTagOn]}>목표</Text>
      </View>
    </View>
  );
}

/**
 * 2장 — 하루 목표와 그 숫자가 나온 길. 식단 탭의 목표 카드와 같은 계산(phaseNutrition)이다. 숫자를 손으로 적지 않는다: 예전 예시(2,150kcal · 130g · 주 -0.4kg)는
 * 앱에서 한꺼번에 나올 수 없는 조합이었다(12/25). 6장의 체중(72.4kg)과 같은 사람이다.
 */
const EX = { sex: 'male', age: 30, heightCm: 175, weightKg: 72.4, days: 4, level: 2 } as const;
const EX_N = phaseNutrition('cut', EX);
/** 주에 줄어드는 체중 — 하루 모자란 열량으로 거꾸로 셈한다(1kg = 7,700kcal) */
const EX_WEEK = (((EX_N.tdee - EX_N.kcal) * 7) / 7700).toFixed(1);

function ArtProject({ w }: { w: number }) {
  const rows: [string, string][] = [
    [t('유지 칼로리'), t('{n}kcal', { n: EX_N.tdee.toLocaleString() })],
    [t('감량 조정 · 주 -{v}kg', { v: EX_WEEK }), t('{n}kcal', { n: `−${(EX_N.tdee - EX_N.kcal).toLocaleString()}` })],
    [t('단백질'), t('체중 {w}kg × {g}g', { w: EX.weightKg, g: Math.round(EX_N.proteinG / EX.weightKg) })],
  ];
  return (
    <Frame w={w}>
      <View style={s.rowBetween}><Text style={s.cardTitle}>하루 목표</Text><Example /></View>
      <View style={s.bigRow}>
        <View><Text noTr style={s.big}>{EX_N.kcal.toLocaleString()}</Text><Text style={s.unit}>kcal</Text></View>
        <View><Text noTr style={s.big}>{EX_N.proteinG}</Text><Text style={s.unit}>단백질 g</Text></View>
      </View>
      <View style={s.why}>
        {rows.map(([k, v]) => (
          <View key={k} style={s.rowBetween}>
            <Text noTr style={s.mealName}>{k}</Text>
            <Text noTr style={s.mealVal}>{v}</Text>
          </View>
        ))}
      </View>
    </Frame>
  );
}

/**
 * 3장 — 벤치프레스 자세 영상과 지금 할 세트. 클립이 정사각형이라 칸이 낮으면 위아래가 잘린다:
 * 사람과 바가 다 보이는 높이(폭의 0.7)를 먼저 지키고, 남는 높이만큼만 세트 줄을 둔다(작은 폰은 지금 할 세트 하나).
 */
function ArtSession({ w, h }: { w: number; h: number }) {
  const reduce = useReducedMotion();
  const inner = w - 34; // 테두리 1 + 여백 16, 양쪽
  const rest = (n: number) => 66 + 46 * n; // 영상 말고 차지하는 높이 — 이름 줄 22 + 세트 줄 36씩 + 사이 10씩
  const n = [4, 3, 2].find((k) => h - rest(k) >= inner * 0.7) ?? 1;
  const vh = Math.round(Math.min(inner, Math.max(120, h - rest(n))));
  const all = [{ n: 1, done: true }, { n: 2, done: true }, { n: 3, now: true }, { n: 4 }];
  const sets = n === 4 ? all : all.slice(3 - n, 3);
  return (
    <Frame w={w}>
      <ExerciseMedia exId="bench" autoPlay={!reduce} dim={0} rounded={16} style={{ height: vh }} />
      <View style={s.rowBetween}><Text style={s.cardTitle}>벤치프레스</Text><Example /></View>
      {sets.map((x) => (
        <View key={x.n} style={[s.setRow, x.now && s.setNow]}>
          <Text style={[s.setTxt, x.now && { color: '#FFFFFF' }]}>{t('{n}세트', { n: x.n })}</Text>
          <Text noTr style={[s.setTxt, x.now && { color: '#FFFFFF' }]}>60kg × 10</Text>
          {x.done ? <Ionicons name="checkmark" size={16} color={D.ink} /> : <View style={{ width: 16 }} />}
        </View>
      ))}
    </Frame>
  );
}

function ArtCoach({ w }: { w: number }) {
  return (
    <Frame w={w}>
      <View style={s.rowBetween}><Text style={s.cardTitle}>코치</Text><Example /></View>
      <View style={[s.bubble, s.me]}><Text style={s.meTxt}>벤치 무게 언제 올려요?</Text></View>
      <View style={[s.bubble, s.coach]}>
        <Text style={s.coachTxt}>지난 3번 모두 목표 10회를 채우셨어요. 다음엔 가장 작은 원판으로 한 단계만 올려 보세요.</Text>
      </View>
      <View style={[s.bubble, s.me]}><Text style={s.meTxt}>오늘 저녁은 뭐 먹을까요?</Text></View>
    </Frame>
  );
}

/** 5장 — '김치찌개, 계란 2개'를 적으면 서버 식품표가 실제로 돌려주는 값(12/25 확인). 손으로 고치지 않는다 */
const MEAL = [{ name: '김치찌개', kcal: 240, p: 18 }, { name: '계란 2개', kcal: 145, p: 14 }];

function ArtMeal({ w }: { w: number }) {
  const kcal = MEAL.reduce((a, x) => a + x.kcal, 0);
  const p = MEAL.reduce((a, x) => a + x.p, 0);
  // 숫자만 크게 — '약'과 'kcal'은 작게(언어마다 앞뒤 글자가 달라 번역한 틀을 나눠 쓴다)
  const [before, after] = t('약 {n}kcal', { n: '|' }).split('|');
  return (
    <Frame w={w}>
      <View style={s.rowBetween}><Text style={s.cardTitle}>식단</Text><Example /></View>
      {/* 식단 탭의 적는 칸과 같은 모양(MealLog) */}
      <View style={s.mealIn}>
        <Text style={s.mealTyped} numberOfLines={1}>김치찌개, 계란 2개</Text>
        <View style={s.mealSend}><Ionicons name="arrow-up" size={18} color={D.bg} /></View>
      </View>
      {MEAL.map((x) => (
        <View key={x.name} style={s.rowBetween}>
          <Text style={s.mealName}>{x.name}</Text>
          <Text style={s.mealVal}>{t('{n}kcal', { n: x.kcal })}</Text>
        </View>
      ))}
      <View style={s.mealSum}>
        <View style={s.rowBetween}>
          <Text noTr style={s.mealAbout}>{before}<Text noTr style={s.mealKcal}>{kcal}</Text>{after}</Text>
          <View style={s.est}><Text style={s.estTxt}>추정</Text></View>
        </View>
        <Text style={s.small}>{t('단백질 {p}g', { p })}</Text>
      </View>
    </Frame>
  );
}

function ArtHealth({ w }: { w: number }) {
  const rows: { icon: React.ComponentProps<typeof Ionicons>['name']; k: string; v: string }[] = [
    { icon: 'walk-outline', k: '걸음', v: '하루 평균 6,800보' },
    { icon: 'scale-outline', k: '체중', v: '72.4kg' },
    { icon: 'moon-outline', k: '수면', v: '7시간 10분' },
    { icon: 'barbell-outline', k: '운동', v: '러닝 30분' },
  ];
  return (
    <Frame w={w}>
      <View style={s.rowBetween}><Text style={s.cardTitle}>건강 앱에서 가져옴</Text><Example /></View>
      {rows.map((r) => (
        <View key={r.k} style={s.hRow}>
          <Ionicons name={r.icon} size={18} color={D.mid} />
          <Text style={s.hKey} numberOfLines={1}>{r.k}</Text>
          <Text style={s.hVal}>{r.v}</Text>
        </View>
      ))}
    </Frame>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg },
  sceneFade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  top: { height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 },
  topLeft: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 32, height: 36, marginLeft: -8, justifyContent: 'center' },
  brand: { fontSize: 11, letterSpacing: 3, color: D.muted, fontWeight: '700' },
  langBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(244,244,245,0.18)' },
  langTxt: { color: D.mid, fontSize: 12.5, fontWeight: '600' },
  pager: { flex: 1 },
  slide: { paddingHorizontal: 24, paddingTop: 18 },
  title: { fontSize: 27, lineHeight: 35, fontWeight: '800', color: D.ink, letterSpacing: -0.4 },
  // 320 폭 — 큰 제목은 '근거 있는 / 식으로 계산해요'처럼 한 줄 더 꺾인다
  titleSmall: { fontSize: 22, lineHeight: 29 },
  sub: { marginTop: 10, fontSize: 14, lineHeight: 20, color: D.muted },
  artBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: D.line2 },
  dotOn: { width: 18, backgroundColor: D.ink },
  bottom: { paddingHorizontal: 22, gap: 10 },
  chip: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: D.panel2 },
  chipTxt: { fontSize: 12.5, color: D.mid, fontWeight: '600' },
  email: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  emailMain: { backgroundColor: D.ink },
  emailGhost: { borderWidth: 1, borderColor: D.line2 },
  emailTxt: { fontSize: 16, fontWeight: '700' },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  linkBtn: { minHeight: 40, flexShrink: 1, justifyContent: 'center' },
  linkTxt: { color: D.mid, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  sep: { color: D.line2, fontSize: 12 },
  frame: { backgroundColor: D.panel, borderRadius: 24, borderWidth: 1, borderColor: D.line, padding: 16, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  example: { paddingHorizontal: 8, height: 22, borderRadius: 11, borderWidth: 1, borderColor: D.line2, justifyContent: 'center' },
  exampleTxt: { fontSize: 11, color: D.muted, fontWeight: '700' },
  cardTitle: { fontSize: 16, color: D.ink, fontWeight: '700' },
  bigRow: { flexDirection: 'row', gap: 28 },
  big: { fontFamily: FONT.num, fontSize: 40, lineHeight: 44, color: D.ink },
  unit: { fontSize: 12, color: D.muted },
  why: { marginTop: 2, borderTopWidth: 1, borderTopColor: D.line, paddingTop: 12, gap: 8 },
  small: { fontSize: 12.5, color: D.muted },
  setRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 36, paddingHorizontal: 12, borderRadius: 12, backgroundColor: D.panel2 },
  setNow: { backgroundColor: D.red },
  setTxt: { fontSize: 13.5, color: D.mid, fontWeight: '600' },
  bubble: { maxWidth: '86%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16 },
  me: { alignSelf: 'flex-end', backgroundColor: D.panel3, borderBottomRightRadius: 4 },
  coach: { alignSelf: 'flex-start', backgroundColor: D.panel2, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: D.line },
  meTxt: { fontSize: 13.5, color: D.ink },
  coachTxt: { fontSize: 13.5, color: D.ink, lineHeight: 19 },
  mealIn: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, borderRadius: 17, paddingLeft: 14, paddingRight: 6, backgroundColor: D.panel3, borderWidth: 1, borderColor: D.line },
  mealTyped: { flex: 1, minWidth: 0, fontSize: 15, color: D.ink },
  mealSend: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: D.ink },
  mealName: { flexShrink: 1, fontSize: 14, color: D.mid },
  mealVal: { fontSize: 14, color: D.mid, fontWeight: '600' },
  mealSum: { borderTopWidth: 1, borderTopColor: D.line, paddingTop: 10, gap: 2 },
  est: { paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: D.redSoft, justifyContent: 'center' },
  estTxt: { fontSize: 11, color: D.redText, fontWeight: '700' },
  mealAbout: { fontSize: 15, fontWeight: '600', color: D.mid },
  mealKcal: { fontFamily: FONT.num, fontSize: 34, lineHeight: 38, color: D.ink },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 40, borderBottomWidth: 1, borderBottomColor: D.line },
  // 이름은 왼쪽 · 값은 오른쪽(다른 카드와 같게) — 이름 칸 폭을 정해 두면 영어 'Workout'이 두 줄로 쪼개졌다(12/25 가상 폰)
  hKey: { flex: 1, fontSize: 14, color: D.muted },
  hVal: { fontSize: 14.5, color: D.ink, fontWeight: '600' },
  bodyTags: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  bodyTag: { fontSize: 13, color: D.muted, fontWeight: '600' },
  bodyTagOn: { color: D.ink },
});
