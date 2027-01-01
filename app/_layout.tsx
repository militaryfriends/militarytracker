import { reportProblem } from '../src/services/observe'; // 맨 첫 줄 — 불러오는 순간 시작해서, 아래 파일들을 불러오다 난 오류까지 잡는다
import { useEffect, useState } from 'react';
import { AppState, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { linkCode } from '../src/utils/eventBonus';
import { holdCode } from '../src/services/codeWait';
import { Stack, useGlobalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import * as Font from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { onAuthChange } from '../src/services/authService';
import { startSession, signedOut, endSession, resumeSession } from '../src/services/session';
import { useAuthStore } from '../src/stores/authStore';
import { useAppStore } from '../src/stores/appStore';
import { unfinishedProject } from '../src/utils/resumeStart';
import { useMediaStore } from '../src/stores/mediaStore';
import { useGuideFeedStore } from '../src/stores/guideFeedStore';
import { ThemeProvider, colors, restoreThemePref, useThemeMode } from '../src/theme';
import { onNotificationTap, restoreNudgePrefs } from '../src/services/reminders';
import { restoreHealth } from '../src/services/health';
import { ConfettiLayer, FONT_ASSETS, restoreHaptics, PressableScale } from '../src/ui';
import { restoreRestAwake } from '../src/services/restAwake';
import { liveSweep } from '../src/services/liveActivity';
import MobileFrame from '../src/components/MobileFrame';
import { BootCurtain } from '../src/components/brand/BootCurtain';
import { OtaUpdater } from '../src/components/OtaUpdater';
import { StoreUpdate } from '../src/components/StoreUpdate';
import { SubNudge } from '../src/components/SubNudge';
import { OnceNote } from '../src/components/OnceNote';
import { CoachMoment } from '../src/components/CoachMoment';
import { YearOpen } from '../src/components/year/YearOpen';
import { AlertHost } from '../src/components/AlertHost';
import { BioGate } from '../src/components/BioGate';
import { preload3D } from '../src/components/body/avatar3d/Avatar3D';
import { hideSplash, holdSplash } from '../src/components/brand/splash';
import { clearReturnTo, restoreLangPref, t, useLang, useLangStore } from '../src/i18n';
import { restoreIntro, useIntroStore } from '../src/stores/introStore';
import { rootBack } from '../src/utils/firstRunBack';
import { D } from '../src/components/auth/palette';
import { restoreGuide } from '../src/stores/guideStore';
import { restoreCoachTone } from '../src/stores/coachTone';
import { restoreCoachHello } from '../src/stores/coachHello';
import { askSupport, kakaoCsNow } from '../src/utils/contact';
import { noteRatingTrouble } from '../src/services/rating';

/**
 * 화면을 그리다 오류가 나면 — 빈 화면 · 앱 종료 대신 무슨 오류인지 보여 주고 다시 시도하게 한다(expo-router 가 이 이름을 찾는다).
 * 테마가 깨진 상태일 수도 있어 색은 고정(다크). 오류 글은 [메일로 보내기]가 그대로 담아 준다(12/25 — 예전엔 캡처해 보내 달라면서 보낼 곳이 없었다).
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> | void }) {
  useEffect(() => { hideSplash(); }, []);
  useEffect(() => { reportProblem(error, 'screen'); noteRatingTrouble(); }, [error]);
  return (
    <View style={eb.root}>
      <Text style={eb.title}>화면을 여는 중 문제가 생겼습니다</Text>
      <Text style={eb.sub}>{kakaoCsNow() ? t('다시 시도해도 그대로면 이 화면을 찍어 문의해 주세요.') : t('다시 시도해도 그대로면 아래 내용을 메일로 보내 주세요.')}</Text>
      <Text style={eb.msg} selectable>{String(error?.message ?? error)}</Text>
      <PressableScale style={eb.btn} onPress={() => void retry()} accessibilityRole="button">
        <Text style={eb.btnTxt}>다시 시도</Text>
      </PressableScale>
      <PressableScale style={eb.mail} onPress={() => askSupport('밀리터리트래커 오류', String(error?.stack ?? error).slice(0, 800))} accessibilityRole="link">
        <Text style={eb.mailTxt}>{kakaoCsNow() ? t('문의하기') : t('메일로 보내기')}</Text>
      </PressableScale>
    </View>
  );
}
const eb = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#09090A', alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { color: '#F4F4F5', fontSize: 19, fontWeight: '800', textAlign: 'center' },
  sub: { color: '#A6A6AD', fontSize: 13.5, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  msg: {
    color: '#F4F4F5', fontSize: 12.5, lineHeight: 18, marginTop: 18, padding: 14, borderRadius: 14, alignSelf: 'stretch',
    backgroundColor: '#18181B', borderWidth: 1, borderColor: '#37373D',
  },
  btn: { marginTop: 20, minHeight: 52, paddingHorizontal: 32, borderRadius: 26, backgroundColor: '#D13848', alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700' },
  mail: { marginTop: 6, minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  mailTxt: { color: '#A6A6AD', fontSize: 14, fontWeight: '700' },
});

// 첫 화면이 스플래시와 같은 장면을 그려 둘 때까지 스플래시를 잡아둔다 — 걷는 쪽은 그 화면 (src/components/brand/splash.ts)
holdSplash();

/** 로그인 없이 열리는 화면 — 계정과 상관없는 둘러보기만(서버를 쓰지 않는다). 새 공개 화면은 여기에 */
const PUBLIC_ROOTS = ['browse', 'routine', 'exercise', 'sources'];

/**
 * 안드로이드 뒤로 단추의 마지막 그물(12/29 대표 "왜 자꾸 앱이 꺼지는 거야? 전 화면이 아니라?") — 아무 화면도 안 받고 아래에 깔린 화면도 없으면
 * 앱이 내려간다. 그 전에 앞 화면으로 보낸다(어디로는 src/utils/firstRunBack.ts rootBack).
 * 화면이 그려지기 전에 걸어야 맨 나중에 불린다(나중에 건 것부터 불린다) — 창 · 운동 화면이 받을 뒤로를 가로채지 않는다.
 */
let lastBack: () => boolean = () => false;
if (typeof window !== 'undefined') BackHandler.addEventListener('hardwareBackPress', () => lastBack());

export default function RootLayout() {
  useThemeMode();
  const user = useAuthStore((s) => s.user);
  // 3D 모델을 미리 읽어 둔다 — 홈의 몸이 2초 비어 있던 것(검수 2).
  // 로그인 확인(네트워크)을 기다리지 않고, 기기에 저장된 지난 프로필의 성별로 스플래시 동안 먼저 읽는다(12/21 '아바타가 늦게 뜬다')
  const savedSex = useAppStore((st) => st.profile?.sex);
  const mySex = user?.profile?.sex ?? savedSex;
  useEffect(() => {
    if (mySex) preload3D(mySex);
  }, [mySex]);
  // 저장된 화면 모드 · 진동 설정 — 스플래시가 걷히기 전에 (다른 모드가 비쳤다 바뀌지 않게)
  const [prefsReady, setPrefsReady] = useState(false);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const router = useRouter();
  const segments = useSegments();
  // 이번 실행의 첫 화면을 아직 안 열었다 — 자동 로그인이면 부팅 커튼, 아니면 로그인 화면이 스플래시를 이어받는다
  const [boot, setBoot] = useState(Platform.OS !== 'web');
  const ready = isInitialized && prefsReady;

  useEffect(() => {
    Promise.allSettled([restoreThemePref(), restoreHaptics(), restoreRestAwake(), restoreNudgePrefs(), restoreLangPref(), restoreHealth(), restoreIntro(), restoreGuide(), restoreCoachTone(), restoreCoachHello()]).finally(() => setPrefsReady(true));
    // 숫자 글꼴 — 기다리지 않는다 (불러오기 전엔 시스템 글꼴). 파일 맨 위에서 부르면 웹 정적 렌더링이 깨진다
    Font.loadAsync(FONT_ASSETS).catch(() => {});
    // 지난번에 앱이 강제로 꺼져 아이폰 잠금 화면에 남은 '운동 중' 표시를 지운다(없는 빌드에서는 아무 일도 없다)
    void liveSweep();
  }, []);

  // 웹 — 제 모드로 그린 다음 프레임에 가려 둔 화면을 연다 (app/+html.tsx 의 mt-wait)
  useEffect(() => {
    if (!prefsReady || Platform.OS !== 'web' || typeof document === 'undefined') return;
    requestAnimationFrame(() => document.documentElement.classList.remove('mt-wait'));
  }, [prefsReady]);

  // ─── 언어 — 바꾸면 화면을 새로 만든다(아래 Stack 의 key). 고른 화면(설정 등)으로 돌아간다 ───
  const lang = useLang();
  const returnTo = useLangStore((st) => st.returnTo);
  // 이 기기에서 언어를 고른 적이 없으면 로그인 · 온보딩보다 먼저 언어 고르기(/language, 12/9)
  const langChosen = useLangStore((st) => st.chosen);
  // 첫 실행 인트로(app/intro.tsx) — 이 기기에서 아직 안 봤으면 언어 다음 · 가입 앞에 한 번(12/14)
  const introSeen = useIntroStore((st) => st.seen);
  const pathname = usePathname();
  useEffect(() => {
    lastBack = () => {
      if (!ready || pathname.startsWith('/tabs') || router.canGoBack()) return false;
      const to = rootBack(pathname, !user ? 'out' : user.onboardingDone ? 'member' : 'joining');
      if (to) router.replace(to as never);
      return !!to;
    };
  });
  // 구독 화면을 본 직후에는 별점을 부탁하지 않는다(services/rating.ts). 들어올 때와 나갈 때 둘 다 적는다
  useEffect(() => {
    if (!pathname.startsWith('/subscribe')) return;
    noteRatingTrouble();
    return noteRatingTrouble;
  }, [pathname]);
  useEffect(() => {
    if (!returnTo) return;
    const to = returnTo;
    clearReturnTo();
    // 언어 고르기 화면(/language)에서 바꿨으면 그 화면을 남기지 않는다 — 열어 준 화면(기능 슬라이드 · 로그인)이 있으면 뒤로, 첫 실행이면 다음 화면으로 교체.
    // 예전엔 가드가 /language 를 예외로 둬서 다시 만든 언어 화면에 그대로 머물렀다('계속' 두 번, 12/22 r01pre S2-1)
    const fromPicker = pathname === '/language';
    // 새로 만든 화면이 홈으로 자리 잡은 뒤에 연다(라우팅 가드가 먼저 돈다)
    const tm = setTimeout(() => {
      if (fromPicker) {
        if (router.canGoBack()) router.back();
        else router.replace(to as never);
        return;
      }
      if (pathname !== to) router.push(to as never);
    }, 120);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  // ─── 운동 영상 매니페스트 · 오늘의 팁 목록 — 로그인과 무관하게 매 실행 갱신 ───
  useEffect(() => {
    useMediaStore.getState().refresh();
    useGuideFeedStore.getState().refresh();
  }, []);

  // ─── 인증 + 사용자 데이터 (src/services/session.ts) ───────────────────────
  // 기기 캐시로 바로 열고, 사용자 문서는 구독, 기록은 새 것만 받는다.
  useEffect(() => {
    const unsubscribe = onAuthChange(async (firebaseUser) => {
      if (firebaseUser) {
        try {
          await startSession(firebaseUser);
        } catch (e) {
          console.warn('[session]', e);
          useAuthStore.getState().setInitialized(true);
        }
        return;
      }
      await signedOut();
    });
    return () => {
      unsubscribe();
      endSession();
    };
  }, []);

  // ─── 포그라운드 복귀 — 대기 기록 재시도 · 끊긴 구독 복구 · 30분 넘었으면 새 기록 확인 · 새 가이드 확인 ───
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      resumeSession();
      useGuideFeedStore.getState().refresh();
    });
    return () => sub.remove();
  }, []);

  // ─── 스플래시 → 첫 화면 ─────────────────────────────────────────────────
  // 로그인 상태: BootCurtain 이 걷는다. 로그아웃 상태: 로그인 화면이 첫 레이아웃에서 걷는다.
  // 그 밖(딥 링크로 다른 화면 등)이나 화면이 늦으면 2초 뒤에 그냥 걷는다.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(hideSplash, 2000);
    return () => clearTimeout(t);
  }, [ready]);
  useEffect(() => {
    if (ready && boot && !user) setBoot(false);
  }, [ready, boot, user]);

  // ─── 이벤트 링크(militarytracker://subscribe?code=…) — 로그인 전이면 아래 가드가 첫 화면으로 보내며 코드가 사라진다. 먼저 적어 둔다 ───
  const { code: codeParam } = useGlobalSearchParams<{ code?: string }>();
  useEffect(() => {
    const c = ready && !user && segments[0] === 'subscribe' ? linkCode(codeParam) : null;
    if (c) holdCode(c);
  }, [ready, user, segments, codeParam]);

  // ─── 라우팅 가드 ────────────────────────────────────────────────────────
  // 저장된 언어를 읽기 전에는 정하지 않는다 — 로그인 화면이 먼저 스플래시를 걷고 언어 화면으로 바뀌지 않게
  useEffect(() => {
    if (!ready) return;
    const root = segments[0];
    // 앱 안 웹뷰가 여는 화면(/embed) — 로그인과 무관하게 그대로 둔다(서버를 읽거나 쓰지 않는 화면만 둔다)
    if (root === 'embed') return;
    // 다운로드 링크 페이지(/app, 12/16 지인 배포) — 로그인 · 온보딩과 상관없이 그대로 둔다(서버를 쓰지 않는다)
    if (root === 'app') return;
    // 없는 주소(+not-found)는 그 화면이 스스로 보던 화면으로 되돌린다 — 여기서 또 바꾸면 보던 화면이 갈린다.
    // 안드로이드에서 카카오 · 네이버 로그인을 마치고 돌아오는 주소(militarytracker://social)가 이 길로 온다(12/25)
    if (root === '+not-found') return;

    if (!user) {
      // 가입 없이 둘러보기(Apple 5.1.1(v), 12/7) — 운동 루틴 · 종목과 자세 · 계산 근거만 로그인 없이 연다
      if (PUBLIC_ROOTS.includes(root ?? '')) return;
      if (!langChosen) {
        if (root !== 'language') router.replace('/language' as never);
        return;
      }
      // 처음 켠 기기 — 가입 앞에 인트로 한 번. 다 보면(몸을 고르거나 '이미 계정이 있어요') 인트로가 가입 · 로그인으로 보낸다
      if (introSeen === false) {
        if (root !== 'intro' && root !== 'language') router.replace('/intro' as never);
        return;
      }
      // 로그아웃 첫 화면 = 기능 슬라이드(app/welcome.tsx, 12/16). 로그인 · 가입 · 언어 화면은 그대로 둔다
      if (root !== 'auth' && root !== 'language' && root !== 'intro' && root !== 'welcome') router.replace('/welcome' as never);
      return;
    }
    if (!user.onboardingDone) {
      if (!langChosen) {
        if (root !== 'language') router.replace('/language' as never);
        return;
      }
      // 온보딩 중에 구독 화면 · 내 변화 프로젝트(분석 O6~O8, 시작)를 띄울 수 있어야 하므로 예외로 둔다
      // 계산 근거 · 출처(/sources)도 연다 — 결과 화면의 '출처 보기'를 누르면 온보딩 처음으로 튕겼다(12/23)
      // 인트로 · 언어도 연다 — 첫 질문에서 뒤로 가 성별을 다시 고른다(12/29)
      if (root !== 'onboard' && root !== 'subscribe' && root !== 'project' && root !== 'sources' && root !== 'intro' && root !== 'language') {
        // 목표 몸 카드까지 보고 나갔던 사람(결제 화면에서 닫음)은 그 카드로 돌아온다 — 예전엔 온보딩 대화 맨 끝으로 가서
        // '내 몸 계산하기'부터 다시 눌러야 했다(12/24). 계산해 둔 분석은 기기에 남아 있다. 30일이 지났으면 몸이 바뀌었을 수 있어 온보딩부터
        const a = useAppStore.getState().analysis;
        const fresh = !!a && a.userId === user.uid && Date.now() - Date.parse(a.createdAt) < 30 * 86_400_000;
        // 결제하고 준비 화면에서 앱이 꺼졌던 사람은 카드 화면에 갇혔다(온보딩이 안 끝나 홈으로 못 간다). 멈춘 자리부터 잇는다(12/30)
        const half = fresh && !!unfinishedProject(useAppStore.getState().project, a.id);
        router.replace((half ? '/project/start?resume=1' : fresh ? '/project' : '/onboard') as never);
      }
      return;
    }
    // 로그인 + 온보딩 완료 상태에서 진입점/인증/온보딩 화면에 있으면 홈으로
    // (웹 뒤로가기로 /onboard 에 다시 들어와 프로필·플랜을 덮어쓰는 경로를 막는다)
    if (root === undefined || root === 'auth' || root === 'onboard' || root === 'browse' || root === 'language' || root === 'intro' || root === 'welcome') {
      router.replace('/tabs/home');
    }
  }, [user, ready, segments, langChosen, introSeen]);

  // ─── 알림을 눌러 열면 그 알림이 가리키는 화면으로(12/21) — 로그인 · 온보딩이 끝난 뒤에만, 라우팅 가드가 자리 잡은 다음 ───
  const signedInDone = ready && !!user?.onboardingDone;
  useEffect(() => {
    if (!signedInDone) return;
    let tm: ReturnType<typeof setTimeout> | undefined;
    const off = onNotificationTap((url) => {
      if (tm) clearTimeout(tm);
      tm = setTimeout(() => router.push(url as never), 300);
    });
    return () => { off(); if (tm) clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedInDone]);

  // 상태 표시줄 · 전환 막은 ThemeProvider 가 맡는다 (여기서 구독하면 테마를 바꿀 때 앱 전체가 한꺼번에 다시 그려진다)
  return (
    <GestureHandlerRootView style={styles.fill}>
    <SafeAreaProvider>
    <ThemeProvider>
      <MobileFrame>
      <Stack key={lang} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="+not-found" options={{ animation: 'none' }} />
        {/* 로그아웃 화면들은 테마와 상관없이 늘 어둡다 — 바탕도 어둡게 둬야 인트로 → 슬라이드 · 로그인으로 넘어갈 때(라이트 모드) 흰 화면이 번쩍이지 않는다 */}
        <Stack.Screen name="language" options={{ contentStyle: { backgroundColor: D.bg } }} />
        <Stack.Screen name="intro" options={{ animation: 'fade', contentStyle: { backgroundColor: D.bg } }} />
        {/* 기능 슬라이드는 늘 맨 아래 화면 — 밀어서 뒤로를 끈다. 장을 옆으로 미는 손짓과 겹치고, 로그아웃 뒤에는 아래에 지난 화면이 남아 있을 수 있다.
            성별 고르기로 돌아가는 길은 그 화면이 준다(12/28) */}
        <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: D.bg } }} />
        <Stack.Screen name="app" />
        <Stack.Screen name="auth" options={{ animation: 'fade', contentStyle: { backgroundColor: D.bg } }} />
        {/* 온보딩 · 탭 · 내 변화 프로젝트는 '밀어서 뒤로'를 끈다(12/23).
            - 온보딩: 채팅 중 화면 끝을 밀면 처음으로 돌아갔다. 앞 질문은 위 '‹' 로 간다.
            - 탭: 온보딩 직후 탭 아래에 남은 화면으로 돌아가졌다. 3D 몸을 돌리다가도 걸렸다.
            - 프로젝트: 3D 몸 · 막대를 가로로 끌다 걸렸다. 안쪽 스택(app/project/_layout)의 gestureEnabled 는
              그 화면이 안쪽 스택의 첫 화면일 때는 듣지 않는다 — 바깥(여기)에서 꺼야 한다. 모두 위 '뒤로' 버튼으로 나간다. */}
        <Stack.Screen name="onboard" options={{ gestureEnabled: false }} />
        <Stack.Screen name="tabs" options={{ gestureEnabled: false }} />
        <Stack.Screen name="routine" />
        <Stack.Screen name="exercise" />
        <Stack.Screen name="library" />
        <Stack.Screen name="history" />
        <Stack.Screen name="pt" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="coach" />
        <Stack.Screen name="project" options={{ gestureEnabled: false }} />
        <Stack.Screen name="embed" />
        <Stack.Screen name="browse" />
        <Stack.Screen name="sources" />
        <Stack.Screen name="meal" />
        <Stack.Screen name="eat" />
        <Stack.Screen name="nutrition" />
        <Stack.Screen name="subscribe" options={{ presentation: 'modal' }} />
        {/* 구독 화면(떠 있는 화면) 위에서도 열린다 */}
        <Stack.Screen name="leave-why" options={{ presentation: 'modal' }} />
      </Stack>
      </MobileFrame>
      <ConfettiLayer />
      <OtaUpdater />
      <StoreUpdate />
      <SubNudge />
      <OnceNote />
      <CoachMoment />
      <YearOpen />
      <BioGate />
      <AlertHost />
      {boot && ready && user ? <BootCurtain onDone={() => setBoot(false)} /> : null}
    </ThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
