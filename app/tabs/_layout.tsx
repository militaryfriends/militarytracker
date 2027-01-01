import { Tabs, useFocusEffect, usePathname, useRouter } from 'expo-router';
import { BackHandler, View } from 'react-native';
import { colors, useThemeMode } from '../../src/theme';
import { FloatingTabBar } from '../../src/components/TabBar';
import { useKeyboardOpen } from '../../src/hooks/useKeyboardInset';
import { useAppStore } from '../../src/stores/appStore';
import SessionPlayer from '../../src/components/SessionPlayer';
import SessionSummary from '../../src/components/SessionSummary';
import AppTour from '../../src/components/AppTour';
import { CoachAsk } from '../../src/components/CoachAsk';
import { sessionDocked, useSessionDocked } from '../../src/stores/sessionDock';
import { GuideScope, newGuideScope, setGuideLayer, useGuideStore } from '../../src/stores/guideStore';
import { useCovered } from '../../src/stores/popupStore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStaleWorkoutNotices, scheduleCheckinNotices, scheduleBack, scheduleComeback, scheduleSubNotices, schedulePtAsk, scheduleWorkoutTimes, setResting, useNudgePrefs } from '../../src/services/reminders';
import { checkinDueIn } from '../../src/components/body/progress';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { useToday } from '../../src/hooks/useToday';
import { useNextPick, useTodayDay } from '../../src/hooks/useTodayDay';
import { useLastRest } from '../../src/hooks/useResting';
import { isPt } from '../../src/utils/pt';
import { startHomeWidget } from '../../src/services/homeWidget';

export default function TabLayout() {
  useThemeMode();
  // 세션·요약 오버레이는 탭 위에 올린다.
  // 개별 탭 화면에 두면 해당 탭을 떠나는 순간 진행 중인 운동이 사라진다.
  const session = useAppStore((s) => s.session);
  const summary = useAppStore((s) => s.summary);
  // 운동을 잠깐 접어 두면(12/26) 탭을 다시 보인다. 둘러보기는 그동안에도 시작하지 않는다(busy)
  const docked = useSessionDocked();
  const busy = !!session || !!summary;
  const overlay = (!!session && !docked) || !!summary;
  // 운동이 없는데 알림 목록에 남은 운동 알림을 치운다(12/26). 폰이 운동 중인 앱을 내리면 뒷정리가 돌지 않아 끝난 '휴식 중' 한 줄이 남았다.
  // 저장된 운동을 다 읽은 뒤에 본다: 읽기 전에는 이어 갈 운동이 있어도 없는 것으로 보인다
  useEffect(() => {
    const sweep = () => { if (!useAppStore.getState().session) void clearStaleWorkoutNotices(); };
    if (useAppStore.persist.hasHydrated()) { sweep(); return; }
    return useAppStore.persist.onFinishHydration(sweep);
  }, []);
  // 홈 화면 · 잠금 화면 위젯(12/31) — 기록 · 루틴 · 식단이 바뀌면 따라간다
  useEffect(() => startHomeWidget(), []);
  // 마지막 운동이 바뀔 때마다 "다시 시작" 알림을 다시 예약 (첫 운동을 마친 뒤 권한을 묻는다)
  const lastAt = useAppStore((s) => s.logs[0]?.createdAt ?? null);
  // 운동 시간 알림은 기록에 적힌 날로 '오늘 했나'를 본다. 끝난 때로 보면 밤 12시를 넘겨 끝낸 사람의 오늘 알림이 사라진다(12/31)
  const lastDay = useAppStore((s) => (s.logs[0] ? `${s.logs[0].date}T12:00:00` : null));
  // 세기 · 시간을 바꿔도 다시 예약한다. 첫 알림에는 다음에 할 운동 이름을 넣는다
  const nudge = useNudgePrefs();
  // 아픈 곳이 있으면 이름을 뺀다 — 무릎이 아픈 사람에게 '오늘 차례는 하체예요'가 갔다(12/25)
  const hurt = useAppStore((s) => s.care.pain.length > 0);
  // PT 에서 한 부위를 피해 고른 다음 차례(프리미엄, utils/pt.ts) — 오늘 · 운동 · 코치 · 위젯 · 알림이 같은 날을 말한다
  const { can } = useEntitlement();
  const smart = can('routine_reco');
  useEffect(() => { useAppStore.getState().setPtSmart(smart); }, [smart]);
  const nextIdx = useNextPick().idx;
  const nextName = useAppStore((s) => (s.plan && !s.care.pain.length ? s.plan.days[nextIdx]?.name : undefined));
  // 집에서 운동하는 사람에게 헬스장 이야기를 보내지 않는다(12/26)
  const home = useAppStore((s) => s.profile?.env === 'home');
  // 며칠 쉬겠다고 했으면(12/30) — 아래 예약들보다 먼저 정한다. 바뀌면 전부 다시 예약한다
  const rest = useLastRest();
  const restKey = rest ? `${rest.from}:${rest.back}` : '';
  useEffect(() => { setResting(rest); void scheduleBack(); }, [restKey, nudge.level]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (lastAt) void scheduleComeback(lastAt, true, nextName, hurt, home);
  }, [restKey, lastAt, nudge.level, nudge.hour, nudge.week, nextName, hurt, home]);
  // 요일별 운동 시간 알림 — 운동 기록이 없어도 예약한다(새 사용자). 권한은 설정에서 켤 때 묻는다
  // 오늘 할 날을 바꿔 두었으면 오늘 알림은 그 이름으로(12/28)
  const { idx: todayIdx } = useTodayDay();
  const todayName = useAppStore((s) => (s.plan && !s.care.pain.length ? s.plan.days[todayIdx]?.name : undefined));
  useEffect(() => {
    void scheduleWorkoutTimes(lastDay, nextName, false, todayName);
  }, [restKey, lastDay, nudge.week, nudge.remind, nextName, todayName]);
  // PT 가 끝날 때쯤 '한 부위만 알려 주세요' 한 번(1/1) — 요일을 정한 사람만. 이미 적은 날은 부르지 않는다
  const ptWeek = useAppStore((s) => s.ptWeek);
  const ptDates = useAppStore((s) => s.logs.slice(0, 20).filter(isPt).map((l) => l.date).join());
  useEffect(() => { void schedulePtAsk(ptWeek, ptDates ? ptDates.split(',') : []); }, [restKey, ptWeek, ptDates, nudge.ptAsk]);
  // 무료 체험 · 해지 예약이 끝나기 전 알림 — 구독 상태나 설정이 바뀌면 다시 예약한다
  const { sub, pro } = useEntitlement();
  useEffect(() => {
    void scheduleSubNotices(sub);
  }, [sub.status, sub.expiresAt, sub.source, nudge.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  // 4주 체크인 날 알림 — 프로젝트 · 체크인 · 구독 · 설정(켬/끔 · 운동 시간)이 바뀌면 다시 예약한다.
  // 체크인을 마치면 남은 '아직이에요' 알림이 지워지고 다음 체크인 날로 다시 걸린다
  const project = useAppStore((s) => s.project);
  const checkins = useAppStore((s) => s.checkins);
  // 남은 날은 날마다 하나씩 준다 — 어제 센 값으로 다시 예약하면(자정 뒤 알림 시간을 바꿨을 때) 알림이 하루 늦게 온다(12/28)
  const today = useToday();
  const dueIn = useMemo(() => checkinDueIn(project, checkins, pro), [project, checkins, pro, today]);
  useEffect(() => {
    void scheduleCheckinNotices(dueIn);
  }, [restKey, dueIn, nudge.checkin, nudge.hour, nudge.week]);
  const kbOpen = useKeyboardOpen();
  const touring = useGuideStore((s) => s.tour > 0);
  const covered = useCovered();
  // 탭 화면이 두 벌 쌓여도 둘러보기는 보이는 벌에서만(src/stores/guideStore.ts)
  const [scope] = useState(newGuideScope);
  useFocusEffect(useCallback(() => { setGuideLayer(scope); }, [scope]));

  // 안드로이드 뒤로 버튼 — 탭이 맨 위일 때는 앱 스택 아래로 내려가지 않는다(12/23).
  // 온보딩 직후에는 탭 아래에 계산 · 목표 화면이 남아 있어 뒤로를 누르면 그 화면으로 돌아갔다.
  // 다른 탭이면 '오늘'로, '오늘'이면 앱을 내린다. 운동 화면 · 요약 · 둘러보기가 떠 있으면 그쪽이 받는다.
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const st = useAppStore.getState();
      // 접어 둔 운동은 뒤로 가기를 받지 않는다 — 탭이 평소처럼 받는다
      if ((st.session && !sessionDocked()) || st.summary || useGuideStore.getState().tour) return false;
      if (pathRef.current !== '/tabs/home') { router.navigate('/tabs/home'); return true; }
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, [router]));

  return (
    <GuideScope.Provider value={scope}>
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* 탭은 화면 위에 떠 있다(src/components/TabBar.tsx) — 운동 중 · 키보드가 떴을 때는 숨긴다.
          form(종목과 자세)은 탭에 없고 운동 탭에서 들어간다.
          감싼 View — 둘러보기 중에는 톡백이 밑의 화면을 읽지 않게. collapsable 을 꺼 둬야 떠 있는 탭의 그림자(elevation)가 둘러보기 위로 올라오지 않는다 */}
      <View style={{ flex: 1 }} collapsable={false} importantForAccessibility={touring || covered ? 'no-hide-descendants' : 'auto'}>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
        tabBar={(props) => <FloatingTabBar {...props} hidden={overlay || kbOpen} />}
      >
        <Tabs.Screen name="home" options={{ title: '오늘' }} />
        <Tabs.Screen name="plan" options={{ title: '운동' }} />
        <Tabs.Screen name="coach" options={{ title: '코치' }} />
        <Tabs.Screen name="diet" options={{ title: '식단' }} />
        <Tabs.Screen name="my" options={{ title: '내 몸' }} />
        {/* 관리자 탭 — 탭 바는 관리자 계정에게만 보여 준다(TabBar ITEMS 의 admin) */}
        <Tabs.Screen name="admin" options={{ title: '관리자' }} />
        <Tabs.Screen name="form" options={{ title: '종목과 자세' }} />
      </Tabs>
      </View>

      {/* 화면 둘러보기 — 탭 위에만(위에 쌓이는 설정 같은 화면은 덮지 않는다). Modal 로 바꾸지 말 것 */}
      <AppTour path={pathname} busy={busy} typing={kbOpen} />

      {/* 2D 코치 창(12/29) — 코치에게 한 말을 식단 · 루틴에 넣을지 그 탭에서 묻는다. 운동 화면 · 요약 · 둘러보기 중에는 거둔다 */}
      <CoachAsk path={pathname} busy={overlay || touring} />

      {session && <SessionPlayer />}
      <SessionSummary />
    </View>
    </GuideScope.Provider>
  );
}
