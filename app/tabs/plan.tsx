import { topSetOf } from '../../src/utils/stats';
import { careDay } from '../../src/utils/todayFit';
import { AimFields } from '../../src/components/AimFields';
import { BackPlan } from '../../src/components/BackPlan';
import { daySets as setsOf, prescription, repsText, sessionMinutes } from '../../src/utils/prescription';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { PlanRetry } from '../../src/components/PlanRetry';
import { hasHydrated } from '../../src/stores/appStore';
import { useEffect, useMemo, useState } from 'react';
import {
  View, ScrollView, StyleSheet, ActivityIndicator, Modal,
  useWindowDimensions,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { PlanLock, lockLabel } from '../../src/components/PlanMark';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { showAlert } from '../../src/utils/alert';
import { saySorry } from '../../src/utils/sorry';
import { PLAN_FAIL } from '../../src/data/sorry';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { TodayTune, useTodayFit } from '../../src/components/TodaySheet';
import { WhyLine } from '../../src/components/WhyLine';
import { useTodayWhy } from '../../src/hooks/useCareWhy';
import { fitCtx, focusFits } from '../../src/utils/todayFit';
import { useAuthStore } from '../../src/stores/authStore';
import { exById, exByIds, EQUIP_LABEL, PART_ALL, PART_LABEL, type Part } from '../../src/data/exercises';
import { addonSource, routineById } from '../../src/data/routines';
import { useDayIds, useDaySets, useTodayDay, useTodayOnly } from '../../src/hooks/useTodayDay';
import { planKey } from '../../src/utils/todayDay';
import { commitPlan } from '../../src/services/sync';
import { clearTodayOnly } from '../../src/services/coachDo';
import { useAppLocked } from '../../src/stores/lockStore';
import { useGuideSpots } from '../../src/stores/guideStore';
import { usePopup } from '../../src/stores/popupStore';
import { generatePlan, SubscriptionRequired, QuotaExceeded } from '../../src/services/aiService';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { buildLocalPlan } from '../../src/utils/planner';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { GhostBtn, Notice } from '../../src/components/ui';
import { WorkoutSwitch } from '../../src/components/WorkoutSwitch';
import { FADE_RISE, TabFade, useTabSpace } from '../../src/components/TabBar';
import { FONT, PressableScale, PRESS_SCALE, haptic, TYPE } from '../../src/ui';
import { Ionicons } from '@expo/vector-icons';
import { LibrarySection } from '../../src/components/LibrarySection';
import { addExercise, carryAddons, detachAddon, detachEmpties, removeExercise, MAX_DAY_EX } from '../../src/utils/planAddons';
import { addonSkip } from '../../src/utils/addonFilter';
import { t, tr } from '../../src/i18n';
import { ExercisePicker } from '../../src/components/SessionPlayer';
import { dayForPart, moveInDay, setDayAim, setDaySets } from '../../src/utils/planEdit';
import { checkPlan, checkWords, reachOf } from '../../src/utils/planCheck';
import { kitSummary } from '../../src/data/equipment';
import { isOwn, OWN_REASON } from '../../src/utils/ownRoutine';
import { MAX_DAY_CARDIO, addCardio, removeCardio } from '../../src/utils/cardioDay';
import { useCardioRec, useDayCardio } from '../../src/hooks/useCardio';
import { CardioRow } from '../../src/components/CardioRow';
import { SetStepper } from '../../src/components/SetStepper';
import { NoGearNote } from '../../src/components/InMyPlan';
import { GearCard } from '../../src/components/GearCard';
import { askNoGear, canSayNoGear, type NoGearDone } from '../../src/services/noGear';
import { cardioTitle } from '../../src/data/cardio';
import type { Plan } from '../../src/types';

const SRC_LABEL: Record<string, string> = { AI: 'AI 구성', LOCAL: '자동 구성', PRESET: '프리셋 루틴' };

/**
 * AI 구성 기다리는 동안의 한 줄 — 15초가 넘으면 한 줄을 더해 무엇이 일어날지 알린다(12/21 7회차 A · U6).
 * AI 가 답하지 않으면 generatePlan 이 정해진 시간 뒤 자동 구성으로 바꾼다(aiService CALL_TIMEOUT_MS) — 그 사실만 말한다(진행률 % 없음).
 */
function RegenNote() {
  useThemeMode();
  const [long, setLong] = useState(false);
  useEffect(() => {
    const tm = setTimeout(() => setLong(true), 15_000);
    return () => clearTimeout(tm);
  }, []);
  return (
    <Text style={s.regenNote} accessibilityLiveRegion="polite">
      {long ? t('조금 오래 걸리고 있어요. AI가 답하지 않으면 자동 구성으로 바꿔 드려요.') : t('AI가 내 정보에 맞춰 루틴을 짜는 중이에요')}
    </Text>
  );
}

export default function PlanScreen() {
  const logs = useAppStore((x) => x.logs);
  useThemeMode();
  const guideSpot = useGuideSpots();
  const tabSpace = useTabSpace();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const hydrating = useAuthStore((s) => s.hydrating);
  const plan = useAppStore((s) => s.plan);
  const profile = useAppStore((s) => s.profile);
  const lv = (profile?.level ?? 2) as 1 | 2 | 3;
  // '약 N분' — 운동 화면 휴식 타이머와 같은 휴식(내가 맞춰 둔 값)으로 센다
  const restPrefs = useRestPrefs();
  const session = useAppStore((s) => s.session);
  const startSession = useAppStore((s) => s.startSession);
  // 열면 오늘 할 날이 골라져 있다 — 오늘 탭 · 코치와 같은 날(12/28).
  // 위의 날 칸을 누르는 것은 그 날 루틴을 보고 고치는 것이라 오늘 할 날을 바꾸지 않는다. 그 날을 '시작'하면 그때 오늘 운동이 된다
  const { idx: todayIdx } = useTodayDay();
  const pickDay = useAppStore((s) => s.pickDay);
  const [viewDay, setViewDay] = useState<number | null>(null);
  const activeDay = viewDay ?? todayIdx;
  // 오늘 할 날 · 플랜이 바뀌었거나 다른 탭에 다녀오면 다시 오늘 할 날부터. 종목 자세를 보고 돌아올 때는 보던 날 그대로
  const pkey = planKey(plan);
  useEffect(() => { setViewDay(null); }, [todayIdx, pkey]);
  const pathname = usePathname();
  useEffect(() => { if (/^\/tabs\/(?!plan|form)/.test(pathname)) setViewDay(null); }, [pathname]);
  const [busy, setBusy] = useState<'ai' | 'local' | null>(null);
  // 다시 구성이 실패한 방식 — 경고창 대신 버튼 아래에 '다시 시도'(12/21 UX 4-2: 모달은 닫으면 재시도 길이 사라진다)
  const [regenFail, setRegenFail] = useState<'ai' | 'local' | null>(null);
  // 그날 루틴 직접 고치기(12/20) — 편집 = 순서 바꾸기 · 빼기, 종목 추가는 편집 밖에서도
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState<Part | 'all' | null>(null);
  // 종목 추가 화면(Modal)이 앱 잠금 가림막 위로 뜨지 않게 — 잠긴 동안 숨었다가 풀리면 다시(12/21 7회차 A · 시14)
  const locked = useAppLocked();
  usePopup(!!adding && !locked);
  useEffect(() => { setEditing(false); }, [activeDay]);
  // 다른 탭에서 온 길(12/28) — ?day=2 는 그 날을 펴 두고(코치 '하체 날에 넣었어요'), ?add=chest 는 가슴을 하는 날에 넣을 종목을 고르게 한다(내 몸)
  const { day: dayQ, add: addQ, tune: tuneQ } = useLocalSearchParams<{ day?: string; add?: string; tune?: string }>();
  // ?tune=1 은 운동 조절 시트를 펴 둔다('시간이 없어요' · '아파서 쉬어요'라고 고른 사람, 12/29)
  const [askTune, setAskTune] = useState(false);
  useEffect(() => {
    if (!tuneQ || !plan) return;
    setAskTune(true);
    router.setParams({ tune: undefined } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tuneQ, !plan]);
  useEffect(() => { if (askTune) setAskTune(false); }, [askTune]);
  useEffect(() => {
    if (!plan || (!dayQ && !addQ)) return;
    const part = PART_ALL.find((x) => x === addQ);
    const to = part ? dayForPart(plan, part, todayIdx) : Number(dayQ);
    if (plan.days[to]) {
      setViewDay(to);
      if (part) openAdd(part, to);
    }
    router.setParams({ day: undefined, add: undefined } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayQ, addQ, !plan]);
  // '자동 재구성'(결정형 알고리즘)은 무료다 — 구독 없이도 플랜을 새로 짤 수 있어야 한다
  const { can } = useEntitlement();
  const canAI = can('ai_plan');

  function regenerate(mode: 'ai' | 'local') {
    if (!profile || !user) {
      showAlert('알림', '신체 정보가 없습니다. 내 정보에서 신체 정보를 입력해주세요.', [
        { text: '취소', style: 'cancel' },
        { text: '내 정보로 이동', onPress: () => router.push('/profile/edit') },
      ]);
      return;
    }
    if (mode === 'ai' && !canAI) {
      router.push('/subscribe?f=ai_plan');
      return;
    }
    if (session) {
      showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 플랜을 바꿔주세요.');
      return;
    }
    // 재구성은 현재 플랜을 덮어쓰고 되돌릴 수 없다 — 확인을 받는다
    const label = plan?.routineId ? t('현재 루틴({v})', { v: routineById(plan.routineId)?.name ?? '프리셋' }) : '현재 플랜';
    const hasAddons = !!plan?.days.some((d) => (d.addons ?? []).length > 0);
    showAlert(
      mode === 'ai' ? 'AI로 다시 구성' : '자동 재구성',
      t('{label}을 새 구성으로 바꿉니다. 이전 플랜은 되돌릴 수 없습니다.{v} 진행할까요?', { label, v: hasAddons ? ' 붙여 둔 부위 집중 묶음은 새 플랜의 맞는 요일로 옮겨 드려요.' : '' }),
      [
        { text: '취소', style: 'cancel' },
        { text: '진행', onPress: () => doRegenerate(mode) },
      ]
    );
  }

  async function doRegenerate(mode: 'ai' | 'local') {
    if (!profile || !user) return;
    setBusy(mode);
    setRegenFail(null);
    try {
      // 로컬 생성은 매번 다른 시드를 사용해 같은 결과가 반복되지 않는다
      let next = buildLocalPlan(profile, Date.now());
      let fallbackReason: string | null = null;
      if (mode === 'ai') {
        // 진행 중인 프로젝트가 있으면 서버가 프로젝트 단계 타임라인으로 루틴을 짠다
        const proj = useAppStore.getState().project;
        const r = await generatePlan(profile, proj?.status === 'active' ? { projectId: proj.id } : undefined);
        next = r.plan;
        if (r.fallback) fallbackReason = r.reason ?? 'AI 서버에 연결하지 못했습니다.';
      }
      // 붙여 둔 부위 집중 묶음은 새 플랜으로 옮긴다(11/28) — AI 를 기다리는 사이 바뀌었을 수 있어 지금 플랜에서
      const carried = carryAddons(useAppStore.getState().plan, next, addonSource, addonSkip(profile));
      next = carried.plan;
      // 화면 먼저, 저장은 뒤에서(12/21) — 오프라인에서 저장을 기다리며 버튼이 끝없이 돌았다. 못 올린 건 기기에 표시해 두고 연결되면 올린다
      const fresh = next;
      void commitPlan(user.uid, () => fresh).then((r) => {
        if (r === 'rejected') saySorry('plan');
      });
      // 날 이름이 같은 구성이 나와도 새 플랜이다 — 고른 날을 푼다
      pickDay(null);
      setViewDay(null);
      if (carried.moved.length && !fallbackReason) showAlert('새 플랜으로 바꿨어요', t('붙여 둔 {join}도 맞는 요일로 옮겼어요.', { join: carried.moved.join(' · ') }));
      if (fallbackReason) {
        showAlert('자동 구성으로 대체', t('{fallbackReason} 자동 알고리즘으로 구성했습니다.', { fallbackReason }));
      }
    } catch (e) {
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=ai_plan');
      else if (e instanceof QuotaExceeded) showAlert('오늘 한도 초과', t('{message} 자동 재구성은 계속 이용할 수 있습니다.', { message: e.message }));
      else { haptic.error(); setRegenFail(mode); }
    } finally {
      setBusy(null);
    }
  }

  /**
   * 그날 루틴을 바꾼다 — 화면은 바로, 서버 저장은 뒤에서(commitPlan). 스토어의 지금 플랜에 적용하고,
   * 연결이 없으면 기기에 '아직 서버에 없음'을 남겨 다음 실행에 서버 옛 플랜으로 되돌아가지 않는다(12/21 검수 2 · 4)
   */
  const [noGear, setNoGear] = useState<NoGearDone | null>(null);
  // 좁은 폰(320 · 344)에서 세트 단추가 화살표와 겹치지 않게
  const tight = useWindowDimensions().width < 360;
  function editDay(fn: (p: Plan, idx: number) => Plan) {
    if (!plan || !user) return;
    void commitPlan(user.uid, (p) => fn(p, Math.min(activeDay, p.days.length - 1))).then((r) => {
      // 오프라인은 알리지 않는다(기기에 남고 연결되면 올라간다) — 서버가 거절했을 때만
      if (r === 'rejected') saySorry('plan');
    });
  }

  /** 종목 고르기를 연다 — 하루 상한(12/21): 서버가 운동 기록 한 건에 종목 30개까지만 받는다 */
  function openAdd(part: Part | 'all', at: number) {
    if ((plan?.days[at]?.ids.length ?? 0) >= MAX_DAY_EX) showAlert('종목 추가', t('하루 루틴에 종목은 {v}개까지 넣을 수 있어요.', { v: MAX_DAY_EX }));
    else setAdding(part);
  }

  /** 종목 빼기 — 확인 한 번(12/19 에 있던 확인 창이 12/20 편집 화면과 합치며 빠졌다, 12/21 검수 9) */
  function askRemove(id: string, name: string) {
    showAlert(t('{name} 빼기', { name: tr(name) }), '이 요일 루틴에서 뺍니다. 아래 \'+ 종목 추가\'로 다시 넣을 수 있어요.', [
      { text: '취소', style: 'cancel' },
      // 기구가 없어서 빼는 사람 — 이 종목만 빼면 다음에 다시 짤 때 또 들어온다(1/2 회원 의견)
      ...(canSayNoGear(id) ? [{ text: '이 기구가 없어요', onPress: () => askNoGear(id, setNoGear) }] : []),
      // 창이 떠 있는 사이 순서가 바뀌었을 수 있어 자리 대신 종목으로 찾는다
      { text: '빼기', style: 'destructive', onPress: () => { haptic.tap(); editDay((p, d) => removeExercise(p, d, p.days[d]?.ids.indexOf(id) ?? -1)); } },
    ]);
  }

  /** 붙인 묶음 떼기 — 보고 있는 요일에서 */
  async function detach(rid: string) {
    if (!plan || !user) return;
    if (session) {
      showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 바꿔주세요.');
      return;
    }
    // 떼면 그날이 비는 경우(7차 새2) — 빈 날을 만들지 않고 이유를 말한다
    if (detachEmpties(plan, Math.min(activeDay, plan.days.length - 1), rid)) {
      showAlert('그날 남는 종목이 없어서 뗄 수 없어요', '이 묶음 종목만 남아 있어요. 아래 \'+ 종목 추가\'로 다른 종목을 먼저 넣은 뒤 떼 주세요.');
      return;
    }
    // 화면 먼저, 저장은 뒤에서(12/21 검수 3 · 4) — 저장을 기다리면 오프라인에서 눌러도 반응이 없었고, 그 사이 편집이 사라졌다
    const r = await commitPlan(user.uid, (p) => detachAddon(p, Math.min(activeDay, p.days.length - 1), rid));
    if (r === 'rejected') saySorry('plan');
  }

  // 목록 · 숫자는 '운동 조절' 에서 고른 것까지 얹은 오늘 운동 — '시작'을 누르면 나오는 그대로(12/25). 편집은 저장된 루틴으로 한다
  // 코치 창에서 '오늘만' 바꾼 운동이 있으면 그것까지(12/29, utils/todayOnly.ts)
  const only = useTodayOnly();
  const seenDay = Math.min(activeDay, (plan?.days.length ?? 1) - 1);
  const dayIds = useDayIds(seenDay);
  const fit = useTodayFit(dayIds, useDaySets(seenDay));
  const why = useTodayWhy(Math.min(activeDay, (plan?.days.length ?? 1) - 1), dayIds, fit);
  const cRec = useCardioRec(fit.today.pain);
  const cardio = useDayCardio(Math.min(activeDay, (plan?.days.length ?? 1) - 1), cRec, fit.today.pain);

  // 언어를 바꾸면 글도 바뀌게 글은 그릴 때 만든다
  const reach = useMemo(() => reachOf(fitCtx(profile)), [profile]);
  const checked = useMemo(() => (plan?.days.length ? checkPlan(plan, lv, restPrefs, reach) : null), [plan, lv, restPrefs, reach]);
  const check = checked ? checkWords(checked) : null;

  const planChecked = useAuthStore((st) => st.planChecked);
  const loading = !plan && (hydrating || !planChecked || !hasHydrated());
  // 서버에서 플랜을 못 읽었다(12/21) — 자리 표시만 끝없이 보이지 않게 알리고 다시 읽게 한다
  const planError = useAuthStore((st) => st.planError);
  if (loading && planError && !hydrating) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <PlanRetry uid={user?.uid} />
      </SafeAreaView>
    );
  }
  if (loading) {
    // 로그인 직후 플랜이 오기 전에 "플랜 없음" 을 보이면 루틴을 골라 기존 플랜을 덮어쓰게 된다 — 빈 상태 대신 자리 표시(검수 2)
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <LoadingSkeleton />
      </SafeAreaView>
    );
  }

  if (!plan) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <View style={s.empty}>
          <View ref={guideSpot('plan-empty')} style={s.emptyBox} collapsable={false}>
            <Text style={s.emptyTxt}>{t('플랜이 없습니다.\n루틴을 선택해 시작하세요.')}</Text>
            <PressableScale style={s.emptyBtn} onPress={() => router.push('/routine')}>
              <Text style={s.emptyBtnTxt}>루틴 라이브러리</Text>
            </PressableScale>
            <PressableScale hitSlop={8} onPress={() => router.push('/routine/new')} accessibilityRole="button">
              <Text style={s.emptyLink}>직접 만들기</Text>
            </PressableScale>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const dayIdx = Math.min(activeDay, plan.days.length - 1);
  const day = plan.days[dayIdx];
  const routine = plan.routineId ? routineById(plan.routineId) : null;
  const daySets = day.ids.reduce((a, id) => { const e = exById(id); return a + (e ? prescription(e, lv, setsOf(day)).sets : 0); }, 0);
  // 예전 '세트 × 2.4분'은 루틴 카드 · 하루 화면과 달랐다(12/22) — 한 곳(sessionMinutes)에서 센다
  const dayMin = sessionMinutes(exByIds(day.ids), lv, restPrefs, setsOf(day));
  const rows: { id: string; sets: number; from?: string }[] = editing ? day.ids.map((id) => ({ id, sets: 0 })) : fit.items;

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <Text style={s.title} accessibilityRole="header">운동</Text>
        <PressableScale hitSlop={8} style={s.topLink}
          onPress={() => (routine ? router.push(`/routine/${routine.id}`) : router.push('/routine'))}
          accessibilityRole="button" accessibilityLabel={routine ? t('{name} 루틴 보기', { name: routine.name }) : t('루틴 둘러보기')}>
          <Text style={s.topLinkTxt} numberOfLines={1}>{routine ? routine.name : isOwn(plan) ? OWN_REASON : SRC_LABEL[plan.planSrc] ?? '맞춤 구성'} ›</Text>
        </PressableScale>
      </View>
      <WorkoutSwitch value="plan" />

      {/* Day 칸 — 한 줄에 다 보이게(가로 스크롤인 걸 몰라 Day5 를 못 찾던 문제, 10/31 피드백 7-9). 고른 날 하나만 빨강 */}
      <View ref={guideSpot('plan-days')} style={s.pillRow} collapsable={false}>
        {plan.days.map((d, i) => (
          <PressableScale
            key={`${d.id}-${i}`}
            style={[s.pill, activeDay === i && s.pillActive]}
            onPress={() => setViewDay(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeDay === i }}
            accessibilityLabel={t('{v}일차, {name}', { v: i + 1, name: d.name })}
          >
            <Text style={[s.pillNum, activeDay === i && s.pillNumActive]}>{i + 1}</Text>
            <Text style={[s.pillSub, activeDay === i && s.pillSubActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{plan.days.length >= 6 ? d.name.replace(/^홈 /, '') : d.name}</Text>
          </PressableScale>
        ))}
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={[s.scrollInner, { paddingBottom: tabSpace + 8 + 54 + FADE_RISE + 8 }]} showsVerticalScrollIndicator={false}>
        <View style={s.dayHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.dayKicker}>{t('{v}일차 / {length}일', { v: dayIdx + 1, length: plan.days.length })}</Text>
            <Text style={s.dayName}>{day.name}</Text>
            {/* 아픈 곳 때문에 종목이 바뀐 날은 루틴의 소개('벤치 · 인클라인')가 아래 목록과 달라 적지 않는다. 편집 중에는 원래 목록이라 그대로 */}
            <Text style={s.dayFocus}>{editing || focusFits(fit)
              ? t('{focus} · {length}종목 {daySets}세트 · 약 {dayMin}분', { focus: day.focus, length: rows.length, daySets: editing ? daySets : fit.sets, dayMin: editing ? dayMin : fit.minutes })
              : t('{length}종목 {daySets}세트 · 약 {dayMin}분', { length: rows.length, daySets: fit.sets, dayMin: fit.minutes })}</Text>
            {editing ? null : (
              <View style={s.tune}>
                <TodayTune ids={dayIds} own={setsOf(day)} days={plan.days} dayIdx={dayIdx} ask={askTune} onOtherDay={(i) => { pickDay(i); setViewDay(null); }} />
              </View>
            )}
          </View>
          <PressableScale haptic="select" hitSlop={4} style={[s.editBtn, editing && s.editBtnOn]} onPress={() => setEditing((v) => !v)}
            accessibilityRole="button" accessibilityState={{ selected: editing }} accessibilityLabel={editing ? t('편집 끝내기') : t('세트 수 · 순서 바꾸기 · 종목 빼기')}>
            <Ionicons name={editing ? 'checkmark' : 'swap-vertical'} size={15} color={editing ? colors.bg : colors.ink} />
            <Text style={[s.editTxt, editing && s.editTxtOn]}>{editing ? '완료' : '편집'}</Text>
          </PressableScale>
        </View>
        {noGear ? <NoGearNote done={noGear} onUndo={() => setNoGear(null)} /> : null}
        {editing ? null : <BackPlan where="plan" />}
        {editing ? null : <GearCard />}
        {/* 오늘만 바꾼 운동 — 저장된 루틴과 다른 까닭을 말하고, 여기서 되돌린다 */}
        {!editing && only?.idx === dayIdx ? (
          <WhyLine text={t('오늘만 바꾼 운동이에요')} undo={clearTodayOnly} />
        ) : null}
        {/* 코치가 묻고 회원이 눌러 바뀐 까닭 — 그날만(12/30, utils/careLog.ts) */}
        {editing ? null : why.lines.map((w) => <WhyLine key={w.text} {...w} />)}
        {editing ? <Text style={s.editHint}>세트 수는 − · + 로, 순서는 화살표로 바꿔요. 무게와 횟수를 적어 두면 운동할 때 미리 들어가 있어요.</Text> : null}

        {rows.map(({ id, sets, from }, i) => {
          const e = exById(id);
          if (!e) return null;
          const rx = prescription(e, lv, setsOf(day));
          const from2 = why.row(id, from);
          if (editing) {
            const first = i === 0;
            const lastOne = i === day.ids.length - 1;
            return (
              <View key={`${id}-${i}`} style={[s.exCard, s.editCard, tight && s.editTight]}>
                <Text style={[s.editNum, tight && { width: 16 }]}>{i + 1}</Text>
                <View style={s.exInfo}>
                  <Text style={s.exName} numberOfLines={2}>{e.n}</Text>
                  <View style={s.editSets}>
                    <SetStepper n={rx.sets} name={tr(e.n)} onChange={(n) => editDay((p, d) => setDaySets(p, d, id, n, prescription(e, lv, day.auto).sets))} />
                    <AimFields e={e} aim={day.aim?.[id]} last={topSetOf(logs, id)} reps={rx.reps} onChange={(v) => editDay((p, d) => setDayAim(p, d, id, v, careDay()))} />
                  </View>
                </View>
                <PressableScale haptic="select" hitSlop={2} style={[s.arrow, tight && s.arrowTight, first && s.arrowOff]} disabled={first} dimDisabled={false}
                  onPress={() => editDay((p, d) => moveInDay(p, d, i, -1))} accessibilityLabel={t('{n} 위로', { n: tr(e.n) })}>
                  <Ionicons name="chevron-up" size={18} color={first ? colors.line2 : colors.ink} />
                </PressableScale>
                <PressableScale haptic="select" hitSlop={2} style={[s.arrow, tight && s.arrowTight, lastOne && s.arrowOff]} disabled={lastOne} dimDisabled={false}
                  onPress={() => editDay((p, d) => moveInDay(p, d, i, 1))} accessibilityLabel={t('{n} 아래로', { n: tr(e.n) })}>
                  <Ionicons name="chevron-down" size={18} color={lastOne ? colors.line2 : colors.ink} />
                </PressableScale>
                <PressableScale style={[s.arrow, tight && s.arrowTight]} hitSlop={2} disabled={day.ids.length <= 1}
                  onPress={() => askRemove(id, e.n)} accessibilityLabel={t('{n} 빼기', { n: tr(e.n) })}>
                  <Ionicons name="remove-circle-outline" size={19} color={colors.mid} />
                </PressableScale>
              </View>
            );
          }
          return (
            <PressableScale scaleTo={PRESS_SCALE.card}
              key={`${id}-${i}`}
              style={s.exCard}
              onPress={() => router.push(`/exercise/${id}`)}
            >
              <ExerciseMedia exId={id} rounded={12} style={s.exThumb} dim={0.3} prefetch />
              <View style={s.exInfo}>
                <Text style={s.exName}>{e.n}</Text>
                {from2 ? <Text noTr style={s.exPart} numberOfLines={2}>{from2}</Text> : (
                  <Text style={s.exPart}>
                    {PART_LABEL[e.part]} · {e.eq.map((q) => EQUIP_LABEL[q]).join('/')}
                  </Text>
                )}
              </View>
              <Text style={s.exRx}>{sets} × {repsText(rx.reps)}</Text>
            </PressableScale>
          );
        })}
        {/* 운동 뒤 유산소(2027-01-01) — 감량 회원에게는 추천이 들어가 있고, 누구나 종목 추가에서 넣고 편집에서 뺀다 */}
        {cardio.map((x, i) => {
          const cName = tr(cardioTitle(x.c));
          const why = x.fit.why && x.fit.from !== 'mine' ? [t(x.fit.why), x.fit.diff ? t(x.fit.diff) : ''].filter(Boolean).join(' · ') : null;
          return (
            <CardioRow key={x.id} line c={x.c} steps={x.fit.steps} tag={cRec?.base.id === x.id ? '추천' : undefined}
              note={editing ? null : why ?? (x.auto && i === 0 ? t("감량 목표에 맞춰 넣었어요. '편집'에서 뺄 수 있어요") : null)}
              onPress={editing ? undefined : () => router.push(`/routine/cardio/${x.id}` as never)}
              right={editing ? (
                <PressableScale style={s.arrow} hitSlop={2} onPress={() => { haptic.tap(); editDay((p, d) => removeCardio(p, d, x.id, cRec)); }} accessibilityRole="button" accessibilityLabel={t('{n} 빼기', { n: cName })}>
                  <Ionicons name="remove-circle-outline" size={19} color={colors.mid} />
                </PressableScale>
              ) : <Text style={s.cardioTag}>유산소</Text>} />
          );
        })}
        {!editing && fit.dropped.length ? (
          <Text style={s.dropped}>{t('오늘은 빼요 · {names}', { names: fit.dropped.map((d) => tr(exById(d.id)?.n ?? '')).join(', ') })}</Text>
        ) : null}

        {/* 종목 직접 넣기 — 그날 루틴 맨 뒤에(운동 중 '종목 추가'와 같은 고르기 화면) */}
        <PressableScale style={s.addEx} accessibilityRole="button" onPress={() => openAdd('all', dayIdx)}>
          <Ionicons name="add" size={18} color={colors.ink} />
          <Text style={s.addExTxt}>종목 추가</Text>
        </PressableScale>

        {/* 붙인 부위 집중 묶음 — 루틴 둘러보기에서 붙인 것. 떼면 그 종목만 빠진다(11/28) */}
        {(day.addons ?? []).map((a) => (
          <View key={a.rid} style={s.addon}>
            <Ionicons name="add-circle-outline" size={18} color={colors.mid} />
            <Text style={s.addonTxt} numberOfLines={1}>{t('{name} · {length}동작 붙음', { name: a.name, length: a.ids.length })}</Text>
            <PressableScale onPress={() => detach(a.rid)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('{name} 떼기', { name: a.name })}>
              <Text style={s.addonOff}>떼기</Text>
            </PressableScale>
          </View>
        ))}
        <PressableScale style={s.addMore} onPress={() => router.push('/routine?focus=1')} accessibilityRole="button">
          <Text style={s.addMoreTxt}>+ 부위 집중 루틴 붙이기</Text>
        </PressableScale>

        {/* 내 루틴 점검(2027-01-01) : 여기에는 결론 한 줄만. 막대 · 시간 · 추천은 안에 있다 */}
        {check ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.check} onPress={() => router.push('/routine/check')} accessibilityRole="button" accessibilityLabel={[t('내 루틴 점검'), check.title].join(', ')}>
            <View style={{ flex: 1 }}>
              <Text style={s.checkTitle}>내 루틴 점검</Text>
              <Text noTr style={s.checkSub}>{check.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </PressableScale>
        ) : null}

        <Text style={s.regenLabel}>루틴 바꾸기</Text>
        {/* 기구를 잘못 고른 사람이 고칠 곳을 못 찾았다(2027-01-01 회원 의견). 내 몸 › 내 정보 안에만 있었다 */}
        {profile ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={[s.check, { marginTop: 10 }]} onPress={() => router.push('/profile/edit?at=equip')} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.checkTitle}>{profile.env === 'home' ? '집에 있는 기구' : '헬스장 기구'}</Text>
              <Text noTr style={s.checkSub}>{t(kitSummary(profile))}</Text>
            </View>
            <Text style={s.checkGo}>바꾸기 ›</Text>
          </PressableScale>
        ) : null}
        <View style={s.regenRow}>
          <GhostBtn
            label="AI로 다시 구성"
            mark={canAI ? undefined : <PlanLock />}
            markLabel={canAI ? undefined : lockLabel()}
            onPress={() => regenerate('ai')}
            loading={busy === 'ai'}
            disabled={busy !== null}
            style={{ flex: 1 }}
          />
          <GhostBtn
            label="자동 재구성"
            onPress={() => regenerate('local')}
            loading={busy === 'local'}
            disabled={busy !== null}
            style={{ flex: 1 }}
          />
        </View>
        {/* AI 구성은 수 초 걸린다 — 스피너만 돌지 않게 지금 하는 일을 한 줄로(진행률 % 는 없다) */}
        {busy === 'ai' ? <RegenNote /> : null}
        {regenFail && !busy ? (
          <View style={s.regenFail}>
            <Text style={[s.regenNote, { flex: 1, textAlign: 'left', marginTop: 0 }]} accessibilityRole="alert">{PLAN_FAIL}</Text>
            <PressableScale style={s.regenRetry} onPress={() => { void doRegenerate(regenFail); }} accessibilityRole="button" accessibilityLabel={t('다시 시도')}>
              <Text style={s.regenRetryTxt}>다시 시도</Text>
            </PressableScale>
          </View>
        ) : null}
        <View style={s.regenRow}>
          <GhostBtn label="다른 루틴 둘러보기" onPress={() => router.push('/routine')} style={{ flex: 1 }} />
          <GhostBtn label="직접 만들기" onPress={() => router.push('/routine/new')} style={{ flex: 1 }} />
        </View>

        {/* 부위별 운동 정리 — 오늘 탭에서 옮겨 왔다(11/28) */}
        <LibrarySection />

        <Notice>일반적인 운동 가이드입니다. 통증이나 질환이 있다면 전문가와 상담하세요.</Notice>
      </ScrollView>

      <Modal visible={!!adding && !locked} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setAdding(null)}>
        <ExercisePicker
          mode="add"
          currentId={day.ids[0] ?? ''}
          sub={t('{name}에 추가됩니다', { name: day.name })}
          usedKey={day.ids.join(',')}
          place={profile?.env ?? 'gym'}
          part={adding === 'all' ? undefined : adding ?? undefined}
          onClose={() => setAdding(null)}
          cardioUsed={cardio.map((x) => x.id).join(',')}
          onCardio={(id) => {
            if (cardio.length >= MAX_DAY_CARDIO) { showAlert('유산소 추가', t('하루에 유산소는 {v}개까지 넣을 수 있어요.', { v: MAX_DAY_CARDIO })); return; }
            editDay((p, d) => addCardio(p, d, id, cRec));
            haptic.success();
            setAdding(null);
          }}
          onPick={(id) => {
            editDay((p, d) => addExercise(p, d, id));
            haptic.success();
            setAdding(null);
          }}
        />
      </Modal>

      {/* 버튼 밑으로 지나가는 목록은 바탕색으로 서서히 가린다 — 버튼과 글자가 겹쳐 보이지 않게 */}
      <TabFade extra={session ? 0 : 8 + 54} />
      {/* 지금 할 한 가지 — 떠 있는 탭 바로 위. 운동을 접어 두고 온 동안에는 그 자리에 '운동 중' 한 줄(SessionMini)이 있어 내린다 */}
      {session ? null : <View style={[s.goWrap, { bottom: tabSpace + 8 }]} pointerEvents="box-none">
        <PressableScale style={s.go} onPress={() => startSession(dayIdx)} accessibilityLabel={t('{name} 운동 시작', { name: day.name })}>
          <Ionicons name="play" size={17} color={colors.onRed} />
          <Text style={s.goTxt}>{t('{name} 운동 시작', { name: day.name })}</Text>
        </PressableScale>
      </View>}
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  meta: { ...TYPE.meta, color: colors.muted },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyBox: { alignItems: 'center', gap: 16, padding: 20 },
  emptyTxt: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 22 },
  emptyBtn: { backgroundColor: colors.red, borderRadius: 26, paddingHorizontal: 22, paddingVertical: 12 },
  emptyLink: { color: colors.ink, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  emptyBtnTxt: { color: colors.onRed, fontSize: 14, fontWeight: '700' },

  topLink: { minHeight: 44, justifyContent: 'center', maxWidth: '60%' },
  topLinkTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },

  pillRow: { flexDirection: 'row', gap: 6, marginHorizontal: 16, marginBottom: 14 },
  pill: {
    flex: 1, minWidth: 0, height: 56, borderRadius: 18, paddingHorizontal: 4,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  pillActive: { backgroundColor: colors.panel3, borderColor: colors.ink, borderWidth: 1.5 },
  pillNum: { fontFamily: FONT.num, fontSize: 20, lineHeight: 22, color: colors.muted },
  pillNumActive: { color: colors.ink },
  pillSub: { fontSize: 12, fontWeight: '600', color: colors.muted },
  pillSubActive: { color: colors.ink },

  scroll: { flex: 1 },
  // 아래에 떠 있는 시작 버튼 + 탭만큼 비운다
  scrollInner: { paddingHorizontal: 16, paddingBottom: 200 },
  dayHeader: { marginBottom: 10, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  // 높이 36 + hitSlop 4 = 44pt(12/21 7회차 A · U4)
  editBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 13, borderRadius: 18,
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2, marginBottom: 2,
  },
  editBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  editTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  editTxtOn: { color: colors.bg },
  editCard: { paddingVertical: 12 },
  editTight: { gap: 6 },
  arrowTight: { width: 34, height: 34 },
  editSets: { marginTop: 7 },
  editHint: { fontSize: 12, color: colors.muted, lineHeight: 17, paddingHorizontal: 4, marginBottom: 8 },
  editNum: { fontFamily: FONT.num, fontSize: 20, color: colors.muted, width: 24, textAlign: 'center' },
  // 40 + hitSlop 2 = 44pt(12/21 7회차 A · U4) — 옆 버튼과 간격(gap 12) 안이라 겹치지 않는다
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2 },
  arrowOff: { backgroundColor: 'transparent' },
  addEx: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, marginTop: 6,
    borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line2,
  },
  addExTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  dayKicker: { fontFamily: FONT.num, fontSize: 15, color: colors.muted, letterSpacing: 0.3 },
  dayName: { fontSize: 34, fontWeight: '800', color: colors.ink, letterSpacing: -1.2, lineHeight: 40 },
  dayFocus: { fontSize: 13, color: colors.mid, marginTop: 4 },
  tune: { alignItems: 'flex-start', marginTop: 8 },
  dropped: { fontSize: 12.5, lineHeight: 18, color: colors.muted, paddingHorizontal: 4, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },

  exCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 4,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  exThumb: { width: 44, height: 44 },
  exInfo: { flex: 1, minWidth: 0 },
  exName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  exPart: { fontSize: 12, color: colors.mid, marginTop: 2 },
  cardioTag: { fontSize: 12, fontWeight: '700', color: colors.muted },
  exRx: { fontFamily: FONT.num, fontSize: 19, color: colors.mid },

  goWrap: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  go: {
    width: '100%', maxWidth: 440, height: 54, borderRadius: 27, backgroundColor: colors.red,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  goTxt: { fontSize: 16, fontWeight: '700', color: colors.onRed },

  regenLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 26, paddingHorizontal: 4 },
  addon: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.panel2, borderRadius: 14,
    paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, marginTop: 8,
  },
  addonTxt: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.mid },
  addonOff: { fontSize: 13, fontWeight: '700', color: colors.ink },
  check: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, marginTop: 14, paddingVertical: 12, paddingHorizontal: 16,
    borderRadius: 16, backgroundColor: colors.panel2,
  },
  checkTitle: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  checkSub: { fontSize: 13, color: colors.mid, marginTop: 3, lineHeight: 18 },
  checkGo: { fontSize: 13, fontWeight: '700', color: colors.ink },
  addMore: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 6 },
  addMoreTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  regenRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  regenNote: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 },
  regenFail: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, paddingHorizontal: 4 },
  regenRetry: {
    minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  regenRetryTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
}));
