/**
 * 새해 첫날 장면(12/29 대표 승인) : 가입을 마치고 오늘 탭에 처음 온 순간, 그날의 두 몸 → 다짐 한 줄. 한 사람에게 한 번.
 * 목표 몸을 고른 두 길(프로젝트 시작 · 무료로 시작)이 모두 오늘 탭에서 만난다. 가입하다 앱을 껐다 켠 사람도 여기서 본다.
 * 언제 · 누구에게는 utils/year2027.ts, 저절로 뜨는 것이라 넛지 장부에도 묻는다. 둘러보기와 코치의 인사는 이 장면이 닫힌 뒤에 나온다(popupStore).
 */
import { useEffect, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { useGuideStore } from '../../stores/guideStore';
import { useLockStore } from '../../stores/lockStore';
import { anyPopup, useAnyPopup, useCover, usePopup } from '../../stores/popupStore';
import { carefulNow, ledgerNow, loadLedger, wroteNow } from '../../services/nudgeLedger';
import { loadOnce } from '../../services/onceNote';
import { sawMyDoc } from '../../services/session';
import { localDate } from '../../services/workoutService';
import { loadYear, markYear, useYear } from '../../services/year';
import { firstScene, YEAR_FROM, yearOpen, type FirstScene, type YearPlan } from '../../utils/year2027';
import { DURATION } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { useScreenSize } from '../../ui/screenSize';
import type { NowBody } from '../body/nowBody';
import { BodiesScene } from './BodiesScene';
import { useYearBody } from './useYearPlan';
import { VowScene } from './VowScene';

const AGAIN_MS = 500;
const AGAIN = 24;
/** 몸 값이 아직 안 왔을 수 있다 : 이만큼은 기다렸다가 다짐만 묻는다 */
const BODY_WAIT = 6;
interface Shown { scene: FirstScene; now: NowBody | null; plan: YearPlan | null; young: boolean; big: boolean; first: boolean }

export function YearOpen() {
  const path = usePathname();
  const uid = useAuthStore((s) => s.user?.uid);
  const createdAt = useAuthStore((s) => s.user?.createdAt);
  const onboarded = useAuthStore((s) => !!s.user?.onboardingDone);
  const saved = useYear(uid);
  const joined = localDate(new Date(createdAt ?? 0));
  const mine = useYearBody(uid, !!saved && !saved.asked && joined >= YEAR_FROM && yearOpen(localDate()));
  const [cur, setCur] = useState<Shown | null>(null);
  const [wake, setWake] = useState(0);
  // 다른 창 · 둘러보기가 닫히면 다시 본다
  const others = useAnyPopup();
  const touring = useGuideStore((s) => !!s.tour);
  usePopup(!!cur);
  useCover(!!cur);

  // 가입하는 동안 미리 읽어 둔다 : 오늘 탭이 보였다가 덮이지 않게
  useEffect(() => {
    if (!uid || !yearOpen(localDate())) return;
    void loadYear(uid); void loadOnce(uid); void loadLedger(uid);
  }, [uid, wake]);
  useEffect(() => {
    const l = AppState.addEventListener('change', (st) => { if (st === 'active') setWake((n) => n + 1); });
    return () => l.remove();
  }, []);

  useEffect(() => {
    if (cur || !uid || !onboarded || !saved || path !== '/tabs/home') return;
    const today = localDate();
    const scene = firstScene({ today, joined, saved, young: mine.young, careful: carefulNow(), body: !!mine.now && !!mine.plan });
    if (!scene) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const st = useAppStore.getState();
      const a = useAuthStore.getState();
      const free = a.user?.uid === uid && !a.hydrating && sawMyDoc(uid) && !!st.plan && !st.session && !st.summary && !anyPopup()
        && !useGuideStore.getState().tour && !useLockStore.getState().locked && !Keyboard.isVisible() && (AppState.currentState ?? 'active') === 'active';
      const late = scene === 'vow' && !saved.open && !mine.young && !(mine.now && mine.plan) && tries < BODY_WAIT;
      if (free && !late) {
        // 결제 이야기가 있는 날 · '먼저 말 걸기'를 끈 사람 · 오늘 이미 셋이 떴으면 쉰다. 아직 못 읽은 것만 기다린다
        const no = ledgerNow('cheer');
        if (no && no !== 'unknown') return;
        if (!no) {
          // 보이는 순간 적는다. 몸을 그리다 앱이 멈춰도 켤 때마다 다시 뜨지 않는다
          markYear(uid, scene === 'bodies' ? { open: today } : { asked: today });
          // 축하가 아니라 시작이다 : 하루 셋에는 세고, 그날의 축하 한 자리는 첫 운동 몫으로 남긴다
          wroteNow('talk');
          setCur({ scene, now: mine.now, plan: mine.plan, young: mine.young, big: false, first: !st.logs.some((l) => l.userId === uid && l.totalSets > 0) });
          return;
        }
      }
      if (++tries < AGAIN) timer = setTimeout(look, AGAIN_MS);
    };
    look();
    return () => clearTimeout(timer);
  }, [cur, uid, onboarded, saved, path, joined, mine, wake, others, touring]);

  // 알림을 눌러 다른 화면으로 갔거나 계정이 바뀌면 거둔다
  useEffect(() => () => setCur(null), [uid, path]);

  if (!cur || !uid) return null;
  return <Stage key={uid} cur={cur} uid={uid} onScene={setCur} />;
}

function Stage({ cur, uid, onScene }: { cur: Shown; uid: string; onScene: (s: Shown | null) => void }) {
  useThemeMode();
  const size = useScreenSize();
  const height = useAppStore((s) => (s.analysis?.userId === uid ? s.analysis.input.heightCm : null));
  const today = localDate();
  const bodies = cur.scene === 'bodies' && cur.now && cur.plan;
  // 둘러보러 나간 사람에게는 다짐 화면도 띄우지 않는다. 적고 싶으면 오늘 탭에서 적는다
  const leave = () => { markYear(uid, { asked: today }); onScene(null); };
  useEffect(() => {
    if (!bodies) return;
    const b = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => b.remove();
  });
  return (
    <Animated.View entering={FadeIn.duration(DURATION.fast)} exiting={FadeOut.duration(DURATION.base)} style={s.root} accessibilityViewIsModal>
      <View style={[s.frame, { width: size.width, height: size.height }]}>
        {bodies ? (
          <BodiesScene now={cur.now!} plan={cur.plan!} size={size} onLeave={leave}
            onDone={() => { markYear(uid, { asked: today }); onScene({ ...cur, scene: 'vow', big: true }); }} />
        ) : (
          <VowScene today={today} young={cur.young} heightCm={height} first={cur.first} big={cur.big} size={size}
            onVow={(vow) => markYear(uid, { vow, skip: false })} onSkip={() => markYear(uid, { skip: true })} onDone={() => onScene(null)} />
        )}
      </View>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  frame: { overflow: 'hidden' },
}));
