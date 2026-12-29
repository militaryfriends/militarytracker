/**
 * 화면 둘러보기(12/25) — 탭을 하나씩 옮겨 가며 그 화면의 핵심 하나만 밝히고 말풍선 두 줄로 알려 준다. 가만히 두면 저절로 넘어간다.
 * 처음 들어온 날 '오늘' 탭에서 한 번, 그 뒤로는 설정 › '화면 사용법 다시 보기'. 단계 · 글은 src/utils/tour.ts, 자리는 src/stores/guideStore.ts.
 *
 *  · 탭 레이아웃(app/tabs/_layout.tsx) 안에 얹는 View 다. Modal 로 만들지 않는다 — Modal 은 위에 쌓인 화면(설정)까지 덮어서
 *    설정 화면 위에 말풍선이 떴다(12/25 대표 "설정화면 그대로에서 인터페이스가 시작됨"). 여기 두면 탭 위에만 그려진다.
 *  · 한 단계: 탭 옮기기 → 그 화면 자리가 그려질 때까지 기다리기 → 대상과 말풍선이 같이 보이게 내리기 → 다시 재서 밝히기.
 *    옮기는 동안은 막을 옅게 해 화면이 바뀌는 게 보이고, 지금 탭 아이콘은 늘 밝다(어디를 보고 있는지).
 *  · 저절로 넘기기는 '이전'을 누르거나 · 동작 줄이기 · 화면 읽어 주기면 끈다. 앱을 내렸거나 잠금 · 창 · 다른 화면이 위에 있으면 멈춘다.
 *  · 마지막 단계만 밝힌 곳을 진짜로 누를 수 있다('시작'을 바로 누르게). 나머지는 '다음'으로만 넘어간다.
 *  · 탭 화면이 두 벌 쌓여도 보이는 벌(guideStore 의 layer) 하나에서만 돈다.
 *  · 첫인사 · 코치 소개 · 마지막, 세 단계에는 말풍선 위에 2D 코치가 선다(TourCoach). 그 밖의 단계는 밝힌 곳이 말풍선 바로 위라 세우지 않는다.
 */
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Keyboard, Platform, StyleSheet, View, type ViewInstance } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from './Text';
import { useTabSpace } from './TabBar';
import TourCoach from './TourCoach';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { t } from '../i18n';
import { useToday } from '../hooks/useToday';
import { wroteNow } from '../services/nudgeLedger';
import { useYear } from '../services/year';
import { useAuthStore } from '../stores/authStore';
import { useAppLocked } from '../stores/lockStore';
import { useAnyPopup } from '../stores/popupStore';
import { GuideScope, endTour, measurePage, measureSpot, measureView, scrollTab, startTour, useGuideDue, useGuideStore } from '../stores/guideStore';
import { spotKey } from '../utils/spotBook';
import { tourLater } from '../utils/year2027';
import { coachStand } from '../utils/tourCoach';
import { BUBBLE_GAP, TOUR, frame, lastResort, maskPath, onTabs, pickView, placeBubble, readMs, scrollFor, tourEnds, type Area, type Box, type TourView } from '../utils/tour';

/** 화면이 다 그려지고 3D 가 자리 잡은 뒤에 시작한다 */
const START_MS = 900;
/** 처음 여는 탭이 그려질 때까지 기다리는 최대 시간 */
const WAIT_MS = 2500;
/** 옮긴 화면을 잠깐 보여 주고 나서 밝힌다 */
const SEE_MS = 320;
const SCROLL_MS = 380;
/** 막의 짙기 — 옮기는 중 · 밝힌 뒤 */
const DIM = { move: 0.28, lit: 0.64 } as const;

const sleep = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const near = (a: Box, b: Box) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 1.5;
/** 창 기준 자리를 막 안에서의 좌표로 — 웹에서 폰 테두리 안에 그릴 때(MobileFrame)도 맞는다 */
async function within(root: ViewInstance | null, spot: Promise<Box | null>): Promise<Box | null> {
  const [o, b] = await Promise.all([measureView(root), spot]);
  return o && b ? { ...b, x: b.x - o.x, y: b.y - o.y } : null;
}

/** busy = 운동 화면 · 요약이 떠 있다, typing = 키보드가 떠 있다 */
export default function AppTour({ path, busy, typing }: { path: string; busy: boolean; typing: boolean }) {
  const scope = useContext(GuideScope);
  const mine = useGuideStore((s) => s.layer === scope);
  const run = useGuideStore((s) => s.tour);
  const due = useGuideDue('home');
  // 플랜이 있는 '오늘' 화면이 그려졌을 때만 — 루틴을 고르기 전에는 보여 줄 것이 없다
  const ready = useGuideStore((s) => !!s.spots[spotKey(scope, 'tabbar')] && (!!s.spots[spotKey(scope, 'home-today')] || !!s.spots[spotKey(scope, 'home-done')]));
  const locked = useAppLocked();
  const popup = useAnyPopup();
  // 새해 다짐까지 마친 날은 바로 운동으로 보낸다. 둘러보기는 다음에 온 날에(12/30)
  const later = tourLater(useYear(useAuthStore((s) => s.user?.uid)), useToday());
  const go = mine && due && ready && !later && !busy && !typing && !locked && !popup && path === '/tabs/home';
  useEffect(() => {
    if (!go) return;
    // 저절로 뜬 것이라 하루 셋에 센다(설정에서 다시 볼 때는 세지 않는다)
    const id = setTimeout(() => { startTour(); wroteNow('talk'); }, START_MS);
    return () => clearTimeout(id);
  }, [go]);
  return run && mine ? <Tour key={run} scope={scope} path={path} busy={busy} hold={locked || typing || popup} /> : null;
}

/** scope = 이 둘러보기가 도는 탭 화면 벌, hold = 시계를 멈춘다(잠금 · 키보드 · 떠 있는 창) */
function Tour({ scope, path, busy, hold }: { scope: number; path: string; busy: boolean; hold: boolean }) {
  useThemeMode();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const reduce = !!useReducedMotion();
  const reader = useScreenReader();
  const active = useActive();
  // 관리자 계정은 탭이 여섯 개다 — 글의 숫자를 화면에 있는 탭 수로 쓴다
  const tabs = useGuideStore((s) => Object.keys(s.spots).filter((k) => k.startsWith(spotKey(scope, 'tab-'))).length);

  const [auto, setAuto] = useState(true);
  const autoOn = auto && !reduce && !reader;
  const [at, setAt] = useState<{ i: number; dir: 1 | -1 }>({ i: 0, dir: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [icon, setIcon] = useState<Box | null>(null);
  const [shown, setShown] = useState<{ i: number; view: TourView } | null>(null);
  const [place, setPlace] = useState<{ box: Box | null; area: Area } | null>(null);
  const [bubbleH, setBubbleH] = useState(0);
  const [litAt, setLitAt] = useState(-1);
  // 몇 번째를 밝혔는지로 적는다 — 단계가 바뀌는 순간 저절로 '안 밝힘'이 된다
  const lit = litAt === at.i;
  // 말풍선도 몇 번째 것인지로 — 앞 단계 글이 새 단계의 첫 그림에 남아, 자리를 재기 전이라 화면 맨 위에 잠깐 비쳤다(12/25)
  const view = shown?.i === at.i ? shown.view : null;
  const step = TOUR[at.i];
  const last = at.i === TOUR.length - 1;

  const root = useRef<ViewInstance>(null);
  const pathRef = useRef(path);
  pathRef.current = path;
  const atRef = useRef(at);
  atRef.current = at;
  const heightRef = useRef(0);
  const left = useRef(0);
  /** 지금 탭이 얼마나 내려가 있는지 — 우리가 내린 만큼만 안다(그동안 손으로는 못 내린다) */
  const scrolled = useRef<{ tab: string; y: number }>({ tab: '', y: 0 });

  const move = useCallback((i: number, dir: 1 | -1) => {
    const from = TOUR[atRef.current.i].tab;
    // 떠나는 화면은 맨 위로 돌려 둔다
    if (TOUR[i].tab !== from) scrollTab(scope, from, 0, false);
    setAt({ i, dir });
  }, [scope]);
  // 어떻게 끝나든(끝까지 · 건너뛰기 · 뒤로 · 운동 시작) 보던 화면은 맨 위로. 앞서 지나온 화면은 떠날 때 이미 돌려 뒀다
  const finish = useCallback((done: boolean) => {
    scrollTab(scope, TOUR[atRef.current.i].tab, 0, true);
    endTour(done);
  }, [scope]);
  // 건너뛰기 — 탭을 옮긴 건 안내지 사람이 아니다. 둘러보기가 시작된 오늘로 돌려보낸다(운동 탭에서 건너뛰면 그 탭에 남았다, 12/25)
  const skip = useCallback(() => {
    finish(false);
    if (pathRef.current !== '/tabs/home') router.navigate('/tabs/home');
  }, [finish, router]);
  const next = useCallback(() => {
    const { i } = atRef.current;
    if (i >= TOUR.length - 1) finish(true);
    else move(i + 1, 1);
  }, [finish, move]);
  const back = useCallback(() => {
    const { i } = atRef.current;
    if (i === 0) { finish(false); return; }
    setAuto(false);
    move(i - 1, -1);
  }, [finish, move]);

  useEffect(() => { Keyboard.dismiss(); }, []);

  const rel = useCallback((id: string) => within(root.current, measureSpot(scope, id)), [scope]);

  // ── 한 단계 준비 ──
  const { w: W, h: H } = size;
  useEffect(() => {
    if (!W || !H) return;
    let live = true;
    const here = `/tabs/${step.tab}`;
    setLitAt(-1);
    setShown(null);
    heightRef.current = 0;
    /**
     * 두 번 이어 같은 자리가 나올 때까지 잰다(스크롤 · 전환이 끝났다는 뜻).
     * goal = 내려서 닿을 자리 — 느린 폰은 내려가던 중에도 잠깐 멈춰 있어서, 못 닿았으면 정말 멈췄는지(화면 끝) 조금 더 본다
     */
    const settle = async (id: string, goal?: number) => {
      let prev: Box | null = null;
      for (let k = 0, same = 0; k < 20 && live; k += 1) {
        const b = await rel(id);
        same = b && prev && near(b, prev) ? same + 1 : 0;
        if (b && same && (goal === undefined || Math.abs(b.y - goal) < 3 || same > 5)) return b;
        prev = b;
        await sleep(50);
      }
      return prev;
    };
    void (async () => {
      // 앞 말풍선이 떨어져 나간 다음에 새로 그려야 높이를 다시 잰다(같은 단계를 다시 준비할 때)
      await sleep(16);
      // 1) 탭을 옮기고, 그 화면의 자리가 그려질 때까지. 위에 다른 화면(닫히는 설정)이 있으면 그동안은 세지 않는다
      let found: TourView | null = null;
      let asked = false;
      let since = Date.now();
      while (live) {
        const p = pathRef.current;
        if (!onTabs(p)) since = Date.now();
        else if (p === here) {
          found = pickView(step, (m) => !!useGuideStore.getState().spots[spotKey(scope, m)]);
          if (found) break;
        } else if (!asked) {
          asked = true;
          router.navigate(here as never);
          void rel(`tab-${step.tab}`).then((b) => { if (live && b) setIcon(b); });
        }
        if (Date.now() - since > WAIT_MS) break;
        await sleep(60);
      }
      if (!live) return;
      const v = found ?? lastResort(step);
      if (!v) {
        // 이 상태에는 보여 줄 것이 없다(예: 3D 가 없는 몸) — 가던 쪽으로 건너뛴다
        const to = at.i + at.dir;
        if (to >= TOUR.length) finish(true);
        else if (to < 0) setAt({ i: 0, dir: 1 });
        else move(to, at.dir);
        return;
      }
      if (scrolled.current.tab !== step.tab) {
        scrollTab(scope, step.tab, 0, false);
        scrolled.current = { tab: step.tab, y: 0 };
      }
      if (asked) await sleep(SEE_MS);
      if (!live) return;

      // 2) 말풍선을 안 보이게 먼저 그려 높이를 잰다
      setShown({ i: at.i, view: v });
      for (let k = 0; k < 20 && live && !heightRef.current; k += 1) await sleep(30);
      const [bar, tab, page] = await Promise.all([rel('tabbar'), rel(`tab-${step.tab}`), within(root.current, measurePage(scope, step.tab))]);
      const top = insets.top + 8;
      const area: Area = { top, page: Math.max(top, page ? page.y + 4 : 0), bottom: (bar ? bar.y : H - tabSpace) - BUBBLE_GAP };

      // 3) 대상과 말풍선이 같이 보이게 내린다
      const id = v.iconOnly ? null : v.mark;
      let box = id ? await settle(id) : null;
      if (!live) return;
      if (id && box) {
        const base = scrolled.current.y;
        const to = scrollFor({ ...box, y: box.y + base }, heightRef.current, area, v);
        if (Math.abs(to - base) > 2 && scrollTab(scope, step.tab, to, !reduce)) {
          await sleep(reduce ? 80 : SCROLL_MS);
          const after = await settle(id, box.y - (to - base));
          // 화면 끝이라 덜 내려갔을 수 있다 — 실제로 움직인 만큼을 적는다
          if (after) {
            scrolled.current.y = base + box.y - after.y;
            box = after;
          }
        }
      }
      if (!live) return;

      // 4) 밝힌다
      setIcon(tab);
      setPlace({ box, area });
      setLitAt(at.i);
    })();
    return () => { live = false; };
    // 화면 크기가 바뀌면(폴드 펼치기 · 돌리기) 같은 단계를 다시 준비한다. 나머지는 단계마다 처음 값이면 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, W, H]);

  // ── 밝힌 동안 대상이 움직이면 따라간다(늦게 온 데이터 · '다른 날 하기'를 펼쳤을 때) ──
  useEffect(() => {
    if (!lit || !view) return;
    const id = view.iconOnly ? null : view.mark;
    if (!id) return;
    let live = true;
    const tm = setInterval(() => {
      void rel(id).then((b) => {
        if (live && b) setPlace((p) => (p && p.box && !near(p.box, b) ? { ...p, box: b } : p));
      });
    }, 400);
    return () => { live = false; clearInterval(tm); };
  }, [lit, view, rel]);

  // ── 저절로 넘기기 ──
  const title = view ? t(view.title, { n: tabs }) : '';
  const body = view ? t(autoOn ? view.body : view.bodyManual ?? view.body) : '';
  const fill = useSharedValue(0);
  const wait = !active || hold || !onTabs(path);
  useEffect(() => {
    if (!lit) {
      left.current = 0;
      fill.value = 0;
      return;
    }
    // 마지막은 '알겠어요'를 기다린다
    if (!autoOn || last) { fill.value = 1; return; }
    if (wait) return;
    if (!left.current) left.current = readMs(`${title} ${body}`);
    const ms = left.current;
    const from = Date.now();
    fill.value = withTiming(1, { duration: ms, easing: Easing.linear });
    const tm = setTimeout(next, ms);
    return () => {
      clearTimeout(tm);
      cancelAnimation(fill);
      left.current = Math.max(800, ms - (Date.now() - from));
    };
    // 글은 밝힌 뒤 바뀌지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit, autoOn, last, wait, next]);

  // ── 저절로 끝나는 때 ── 마지막 장의 '시작' · '루틴 선택하기'를 눌렀다, 알림을 눌러 다른 탭이 열렸다(src/utils/tour.ts)
  const ends = tourEnds({ path, tab: step.tab, lit, last, busy });
  useEffect(() => {
    if (ends) finish(ends === 'done');
  }, [ends, finish]);

  // 안드로이드 뒤로 = 이전, 첫 단계면 끝낸다. 위에 다른 화면이 있으면 그 화면이 받는다
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!onTabs(pathRef.current)) return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [back]);

  useEffect(() => {
    if (lit && reader && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${title}. ${body}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit, reader]);

  // ── 그리기 ──
  const dim = useSharedValue(0);
  const on = useSharedValue(0);
  useEffect(() => {
    const ms = reduce ? 0 : 220;
    dim.value = withTiming(lit ? DIM.lit : DIM.move, { duration: ms });
    // 말풍선 · 테두리는 끌 때 바로 — 다음 말풍선을 안 보이게 재는 동안 비치지 않게
    on.value = lit ? withTiming(1, { duration: ms }) : 0;
  }, [lit, dim, on, reduce]);
  const sDim = useAnimatedStyle(() => ({ opacity: dim.value }));
  const sOn = useAnimatedStyle(() => ({ opacity: on.value }));
  const sFill = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));

  const pad = view?.pad ?? 0;
  const radius = (view?.radius ?? 18) + pad;
  const put = lit && place ? placeBubble(place.box ? frame(place.box, pad, W) : null, bubbleH, place.area, view ?? {}) : null;
  const hole = put?.hole ?? null;
  const holes = [
    ...(hole ? [{ ...hole, r: radius }] : []),
    ...(icon && view?.mark !== 'tabbar' ? [{ ...icon, r: 25 }] : []),
  ];
  const bw = Math.min(W - 28, 452);
  const big = W > 0 && W < NARROW ? 1 : BIG;
  const stand = put && place ? coachStand(view?.coach, put, place.area.top) : null;

  return (
    <View ref={root} style={StyleSheet.absoluteFill} collapsable={false} pointerEvents="box-none" accessibilityViewIsModal
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setSize((p) => (p.w === w && p.h === h ? p : { w, h }));
      }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sDim]}>
        {W && H ? <Svg width={W} height={H}><Path d={maskPath(W, H, holes)} fill="#000000" fillRule="evenodd" /></Svg> : null}
      </Animated.View>

      {/* 손가락 막기 — 마지막 단계는 밝힌 곳만 뚫어 둔다 */}
      {last && hole ? (
        <>
          <View style={[s.block, { left: 0, right: 0, top: 0, height: Math.max(0, hole.y) }]} collapsable={false} />
          <View style={[s.block, { left: 0, right: 0, top: hole.y + hole.h, bottom: 0 }]} collapsable={false} />
          <View style={[s.block, { left: 0, width: Math.max(0, hole.x), top: hole.y, height: hole.h }]} collapsable={false} />
          <View style={[s.block, { left: hole.x + hole.w, right: 0, top: hole.y, height: hole.h }]} collapsable={false} />
        </>
      ) : <View style={StyleSheet.absoluteFill} collapsable={false} />}

      {hole ? (
        <Animated.View pointerEvents="none" style={[s.ring, { left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: radius }, sOn]} />
      ) : null}

      {stand && put ? <TourCoach key={`${at.i}-${stand.pose}`} stand={stand} right={(W + bw) / 2} bottom={put.top} reduce={reduce} /> : null}

      {view && W ? (
        <Animated.View key={`${at.i}-${view.mark}`} pointerEvents={lit ? 'auto' : 'none'} accessibilityLiveRegion="polite"
          onLayout={(e) => {
            heightRef.current = e.nativeEvent.layout.height;
            setBubbleH(e.nativeEvent.layout.height);
          }}
          style={[s.bubble, { width: bw, left: (W - bw) / 2, top: put?.top ?? 0 }, sOn]}>
          <View style={s.segs} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {TOUR.map((_, k) => (
              <View key={k} style={s.seg}>
                {k < at.i ? <View style={s.segOn} /> : k === at.i ? <Animated.View style={[s.segOn, sFill]} /> : null}
              </View>
            ))}
          </View>
          <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={big}>{title}</Text>
          <Text style={s.body} maxFontSizeMultiplier={big}>{body}</Text>
          <View style={s.row}>
            {last ? null : (
              <PressableScale haptic="select" onPress={skip} hitSlop={6} style={s.link} accessibilityRole="button">
                <Text style={s.skipTxt} maxFontSizeMultiplier={big}>건너뛰기</Text>
              </PressableScale>
            )}
            <View style={{ flex: 1 }} />
            {at.i > 0 ? (
              <PressableScale haptic="select" onPress={back} hitSlop={6} style={s.link} accessibilityRole="button">
                <Text style={s.backTxt} maxFontSizeMultiplier={big}>이전</Text>
              </PressableScale>
            ) : null}
            <PressableScale haptic="select" onPress={next} style={s.next} accessibilityRole="button"
              accessibilityLabel={last ? t('알겠어요') : t('다음, {i} / {n}', { i: at.i + 1, n: TOUR.length })}>
              <Text style={s.nextTxt} maxFontSizeMultiplier={big}>{last ? '알겠어요' : '다음'}</Text>
            </PressableScale>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** 화면 읽어 주기(톡백 · 보이스오버) — 읽는 도중에 화면이 바뀌면 안 된다. 웹은 켜졌는지 알 수 없어(늘 켜짐으로 답한다) 보지 않는다 */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (live) setOn(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => { live = false; sub.remove(); };
  }, []);
  return on;
}

function useActive(): boolean {
  const [on, setOn] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setOn(st === 'active'));
    return () => sub.remove();
  }, []);
  return on;
}

/** 기기 글자를 키워도 말풍선 글자는 이만큼까지만 — 1.5배면 320 폭에서 말풍선이 화면 절반을 덮어 밝힌 칸이 잘렸다(12/26 대표 '글자는 덜 큰 게 낫다') */
const BIG = 1.2;
/** 이보다 좁은 화면(320 폭)에서는 말풍선 글자를 키우지 않는다 — 1.2배로도 한 줄이 두 줄이 되어 밝힌 칸의 아래 버튼이 반쯤 잘렸다 */
const NARROW = 350;

const s = themed(() => StyleSheet.create({
  block: { position: 'absolute' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF' },
  bubble: {
    position: 'absolute', backgroundColor: colors.panel, borderRadius: 24, borderWidth: 1, borderColor: colors.line2,
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12,
  },
  segs: { flexDirection: 'row', gap: 4, marginBottom: 14 },
  seg: { flex: 1, height: 3, borderRadius: 1.5, backgroundColor: colors.line2, overflow: 'hidden' },
  segOn: { flex: 1, borderRadius: 1.5, backgroundColor: colors.ink, transformOrigin: '0% 50%' },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: colors.ink },
  body: { marginTop: 5, fontSize: 14, lineHeight: 20.5, color: colors.mid },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  link: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  skipTxt: { fontSize: 14, fontWeight: '600', color: colors.muted },
  backTxt: { fontSize: 14, fontWeight: '700', color: colors.mid, textAlign: 'center', paddingHorizontal: 10 },
  next: { minHeight: 44, minWidth: 76, paddingHorizontal: 20, borderRadius: 22, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  nextTxt: { fontSize: 14.5, fontWeight: '700', color: colors.bg },
}));
