import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, AppState, RefreshControl, type ScrollViewInstance,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale, PRESS_SCALE, TYPE } from '../../src/ui';
import { showAlert } from '../../src/utils/alert';
import { saySorry } from '../../src/utils/sorry';
import { DIET_FAIL, DIET_KEPT } from '../../src/data/sorry';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { calcBodyStats, effectiveWeight, FOOD_LABEL, goalLabel } from '../../src/utils/body';
import { leftAsk } from '../../src/utils/leftAsk';
import { mealsAsk } from '../../src/utils/mealsAsk';
import { putDraft } from '../../src/stores/coachDraftStore';
import { avoidOf, planToEat } from '../../src/utils/myPlan';
import { generateDiet, SubscriptionRequired, QuotaExceeded } from '../../src/services/aiService';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { useKeyboardInset } from '../../src/hooks/useKeyboardInset';
import { useToday } from '../../src/hooks/useToday';
import { PlanLock } from '../../src/components/PlanMark';
import { localDate } from '../../src/services/workoutService';
import { SourcesLink } from '../../src/components/SourcesLink';
import { TabFade } from '../../src/components/TabBar';
import { useGuideScroll } from '../../src/stores/guideStore';
import { t } from '../../src/i18n';
import { syncMeals } from '../../src/services/mealService';
import { sumNut } from '../../src/utils/mealNut';
import { flushPendingMeals, localMeals } from '../../src/services/mealSync';
import { hasAiConsent } from '../../src/services/aiConsent';
import { oneAtATime, shouldRefetch, type RefetchResult } from '../../src/utils/mealRefetch';
import { hasReusable } from '../../src/utils/mealReuse';
import { fmtDateKo } from '../../src/utils/stats';
import { GoalCard } from '../../src/components/meal/GoalCard';
import { MealLog } from '../../src/components/meal/MealLog';
import { MyPlan } from '../../src/components/meal/MyPlan';
import { WhyLine } from '../../src/components/WhyLine';
import { useFoodWhy } from '../../src/hooks/useCareWhy';

/**
 * 당겨서 새로고침 표시가 도는 최대 시간 — 서버 읽기(getDocsFromServer)에는 제한 시간이 없어, 연결이 물려 답이 안 오면
 * 표시가 끝없이 돈다. 대기열 올리기(최대 8초) + 읽기를 넉넉히 덮는 값. 넘으면 표시를 멈추고 못 읽었다고 알린다(읽기는 뒤에서 이어진다).
 */
const REFRESH_MAX_MS = 12_000;

/**
 * 식단 AI 를 기다리는 동안의 한 줄 — 10초가 넘으면 무엇이 일어날지 알린다(U6, 12/21 7회차 B2 — 운동 탭 RegenNote 와 같은 방식, 진행률 % 없음).
 * AI 가 답하지 않으면 generateDiet 는 자동 구성(LOCAL)을 돌려준다 — 식단이 있으면 그대로 두고, 없으면 자동 구성을 보인다(genDiet).
 */
function DietWaitNote({ hasDiet }: { hasDiet: boolean }) {
  useThemeMode();
  const [long, setLong] = useState(false);
  useEffect(() => {
    const tm = setTimeout(() => setLong(true), 10_000);
    return () => clearTimeout(tm);
  }, []);
  return (
    <Text style={s.dietNote} accessibilityLiveRegion="polite">
      {!long ? t('AI가 내 목표에 맞춰 식단을 짜는 중이에요')
        : hasDiet ? t('조금 오래 걸리고 있어요. AI가 답하지 않으면 지금 식단을 그대로 둬요.')
          : t('조금 오래 걸리고 있어요. AI가 답하지 않으면 자동 구성으로 보여 드려요.')}
    </Text>
  );
}

export default function DietScreen() {
  useThemeMode();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  useGuideScroll('diet', scrollRef);
  const user = useAuthStore((s) => s.user);
  const hydrating = useAuthStore((s) => s.hydrating);
  const profile = useAppStore((s) => s.profile);
  const weights = useAppStore((s) => s.weights);
  // 진행 중인 내 변화 프로젝트가 있으면 칼로리 · 단백질은 지금 단계 값(엔진)
  const bodyProject = useAppStore((s) => s.project);
  const diet = useAppStore((s) => s.diet);
  // 짜 둔 끼니도 지금의 못 먹는 음식에 맞춘다 — 적어 둔 글은 두고 권할 때만 뺀다(12/28)
  const avoid = useMemo(() => avoidOf(profile?.allergy), [profile?.allergy]);
  const planned = useMemo(() => planToEat(diet, avoid), [diet, avoid]);
  const foodWhy = useFoodWhy(diet);
  const dietLoading = useAppStore((s) => s.dietLoading);
  const setDiet = useAppStore((s) => s.setDiet);
  const setDietLoading = useAppStore((s) => s.setDietLoading);
  const { can } = useEntitlement();
  // 목표 칼로리·매크로는 계속 무료다. 구독으로 열리는 건 '하루 식단 구성'.
  const canDiet = can('ai_diet');
  // 사진으로 기록(맥스, 12/15) — 오늘 먹은 것
  const canPhoto = can('photo_meal');
  const meals = useAppStore((s) => s.meals);
  const setMeals = useAppStore((s) => s.setMeals);
  // 앱을 켜 둔 채 자정을 넘기거나 다음 날 돌아와도 새 오늘(다른 탭과 같은 한 곳에서 본다)
  const today = useToday();
  // 보고 있는 날 — 식단 기록의 날짜를 넘기면 위 하루 목표 카드도 그날 먹은 양으로 바뀐다(12/23).
  // 오늘을 보고 있으면 'null'로 둔다 — 자정을 넘겨 돌아오면 새 오늘이 보인다(전에는 어제에 머물러 아침이 어제 기록으로 들어갔다, 12/25)
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const date = pickedDate ?? today;
  const setDate = useCallback((d: string) => setPickedDate(d === localDate() ? null : d), []);
  // 내 기록 달력에서 '적기 · 식단 고치기'로 온 날(?d=)
  const { d: askedDay } = useLocalSearchParams<{ d?: string }>();
  useEffect(() => {
    if (!askedDay) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(askedDay) && askedDay <= localDate()) setDate(askedDay);
    router.setParams({ d: undefined });
  }, [askedDay, setDate]); // eslint-disable-line react-hooks/exhaustive-deps
  // 탭에 돌아올 때 한 번 다시 그린다 — 지금 시각으로 정하는 것(다음에 적을 끼니)이 옛 시각에 머물지 않게
  const [, setFocusTick] = useState(0);
  useFocusEffect(useCallback(() => { setFocusTick((n) => n + 1); }, []));
  const dayMeals = meals.filter((m) => m.date === date && m.userId === user?.uid);
  const eaten = dayMeals.reduce((a, m) => a + m.kcal, 0);
  const eatenP = dayMeals.reduce((a, m) => a + m.p, 0);
  const dayNut = sumNut(dayMeals.flatMap((m) => m.items));

  // 다시 담을 기록이 있을 때만 '최근 먹은 것 다시 담기'를 보인다 — 식사 가이드에 '최근' 탭이 생기는 조건과 같다
  const canReuse = useMemo(() => hasReusable(meals, user?.uid), [meals, user?.uid]);

  // '내 식단' 목록은 접어 둔다(12/27) — 짜 둔 끼니는 위 기록 칸에 이미 보여서 아래에 같은 글이 한 벌 더 있었다.
  // 직접 적거나 AI 로 채우는 동안은 펼친 채로 둔다(첫 끼니를 적자마자 접히면 이어서 못 적는다)
  const [planOpen, setPlanOpen] = useState(false);
  const hasPlan = !!diet?.meals.length;

  // 적는 칸이 펼친 끼니를 따라 아래로 내려간다 — 키보드가 뜨면 그 끼니 칸을 맨 위로 올린다.
  // 안드로이드는 창이 줄지 않아 키보드 높이만큼 스크롤 칸을 직접 줄인다(코치 탭과 같다)
  const kb = useKeyboardInset();
  const logY = useRef(0);
  const liftLog = useCallback((y: number) => { scrollRef.current?.scrollTo({ y: Math.max(0, logY.current + y - 8), animated: true }); }, []);

  // 당겨서 새로고침(12/21 5차) — 5분을 기다리지 않고 바로 서버를 읽는다(다른 기기에서 한 기록 · 지우기를 바로 보려고)
  const [refreshing, setRefreshing] = useState(false);
  /** 지금 화면(포커스 중)의 읽기 — 화면을 떠나면 비운다. 탭 포커스 · 앱 복귀 · 당겨서 새로고침이 이 하나를 같이 쓴다 */
  const syncRef = useRef<((force?: boolean) => Promise<RefetchResult>) | null>(null);

  useFocusEffect(useCallback(() => {
    const uid = user?.uid;
    if (!uid) return;
    let live = true;
    // 한 번에 하나만 읽는다(utils/mealRefetch.ts oneAtATime) — 읽는 중에 또 부르면 그 읽기의 결과를 같이 받는다
    const sync = oneAtATime(async (force) => {
      // 기기 대기열(오프라인 저장 · 지우기)은 탭을 열 때마다 올린다(12/21) — 서버를 읽는 일이 아니다
      await flushPendingMeals(uid).catch(() => {});
      const st = useAppStore.getState();
      // 마지막으로 읽은 지 5분이 안 됐으면 서버를 다시 읽지 않는다(예전엔 탭을 열 때마다 최대 60건).
      // 이 기기의 기록 · 지우기는 스토어에 바로 들어가 있다. 다른 기기의 것은 5분 뒤 · 날짜가 바뀐 뒤 읽을 때,
      // 또는 당겨서 새로고침(force)했을 때 맞춰진다(utils/mealRefetch.ts)
      if (!shouldRefetch(st.syncMarks.mealsAt, Date.now(), { sameAccount: st.ownerUid === uid, force })) return 'skipped';
      // 날짜는 30일 전까지 넘길 수 있다 — 하루 8건까지 그 범위가 다 들어오게 240건(MEAL_READ_MAX. 전에는 60건이라 기록이 많으면 지난 날이 '기록 없음'으로 보였다, 12/24)
      const ms = await syncMeals(uid, () => localMeals(uid));
      // 읽지 못했으면(null) 마지막 읽은 시각을 갱신하지 않는다 — 다음에 탭을 열 때 다시 읽는다
      if (!ms) return 'failed';
      // 답이 오기 전에 화면을 떠났으면 버린다(마지막 읽은 시각도 그대로 — 다음에 다시 읽는다)
      if (!live) return 'left';
      setMeals(ms);
      useAppStore.getState().setSyncMark('mealsAt', Date.now());
      return 'read';
    });
    syncRef.current = sync;
    void sync();
    // 식단 탭을 띄워 둔 채 앱을 나갔다 돌아오면 탭 포커스가 다시 오지 않는다 — 오래(5분 넘게) 있다 돌아왔으면 그때 읽는다
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void sync(); });
    return () => {
      live = false;
      sub.remove();
      if (syncRef.current === sync) syncRef.current = null;
      // 화면을 떠나면 새로고침 표시도 내린다 — 돌아왔을 때 돌고 있지 않게
      setRefreshing(false);
    };
  }, [user?.uid, setMeals]));

  const onRefresh = useCallback(() => {
    const sync = syncRef.current;
    if (!sync) return;
    setRefreshing(true);
    let done = false;
    // 표시는 성공 · 실패 · 시간 초과 어느 쪽이든 한 번은 반드시 멈춘다
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // 그 사이 화면을 떠났으면(다른 탭 · 로그아웃) 아무것도 띄우지 않는다 — 표시는 떠날 때 이미 내렸다
      if (syncRef.current !== sync) return;
      setRefreshing(false);
      if (!ok) showAlert('불러오지 못했어요', '연결을 확인하고 다시 해 주세요.');
    };
    const timer = setTimeout(() => finish(false), REFRESH_MAX_MS);
    // oneAtATime 이 주는 약속은 거절되지 않는다(실패는 'failed') — 읽는 중이었으면 겹쳐 읽지 않고 그 결과를 쓴다
    void sync(true).then((r) => finish(r === 'read'));
  }, []);

  const st = calcBodyStats(profile, weights, bodyProject);
  const eff = effectiveWeight(profile, weights);

  /** 식단 AI 실패 뒤 버튼 아래 한 줄 — 경고창을 닫아도 무엇이 일어났고 어떻게 다시 하는지 남긴다(U7, 12/21 7회차 B2) */
  const [dietFail, setDietFail] = useState<string | null>(null);
  async function genDiet() {
    if (!profile || dietLoading) return;
    if (!canDiet) {
      router.push('/subscribe?f=ai_diet');
      return;
    }
    setDietLoading(true);
    setDietFail(null);
    setPlanOpen(true);
    try {
      // 진행 중인 프로젝트가 있으면 서버가 지금 단계의 칼로리 · 끼니별 숫자를 정한다
      const next = await generateDiet(profile, st ?? undefined, bodyProject?.status === 'active' ? { projectId: bodyProject.id } : undefined);
      if (next.src === 'AI' || next.food === 'mess' || !diet?.meals.some((m) => m.m.trim())) setDiet({ ...next, createdAt: new Date().toISOString() });
      // AI 동의를 거절한 경우는 연결 문제가 아니다(12/21 검수 S3-10)
      else if (!(await hasAiConsent())) showAlert('AI 동의가 필요해요', '내 몸 › 설정에서 동의하면 조건에 맞게 새로 구성해요.');
      else { saySorry('dietKept'); setDietFail(t(DIET_KEPT)); }
    } catch (e) {
      // 화면을 띄워 둔 사이에 구독이 끝난 경우
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=ai_diet');
      else if (e instanceof QuotaExceeded) showAlert('오늘 한도 초과', e.message);
      else { saySorry('diet'); setDietFail(t(DIET_FAIL)); }
    } finally {
      setDietLoading(false);
    }
  }

  /** AI 로 채우기 — 적어 둔 식단이 있으면 덮어쓰기 전에 한 번 묻는다 */
  function askAi() {
    if (!canDiet) { router.push('/subscribe?f=ai_diet'); return; }
    if (diet?.meals.some((m) => m.m.trim())) {
      showAlert(profile?.food === 'mess' ? '부대 급식에 맞춰 다시 채울까요?' : 'AI로 다시 채울까요?', '지금 적어 둔 내 식단이 새 구성으로 바뀌어요. 채운 뒤에도 끼니마다 고칠 수 있어요.', [
        { text: '취소', style: 'cancel' },
        { text: '다시 채우기', onPress: () => void genDiet() },
      ]);
    } else void genDiet();
  }

  if (!profile && hydrating) {
    // 로그인 직후 프로필이 오기 전 — "신체 정보가 필요합니다" 플래시를 막는다
    return <SafeAreaView style={s.root} edges={['top']} />;
  }

  if (!st || !profile) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <View style={s.empty}>
          <Text style={s.emptyTxt}>{t('신체 정보가 필요합니다.\n내 정보를 입력하면 목표 칼로리를 계산합니다.')}</Text>
          <PressableScale style={s.emptyBtn} onPress={() => router.push('/profile/edit')}>
            <Text style={s.emptyBtnTxt}>내 정보 입력</Text>
          </PressableScale>
        </View>
      </SafeAreaView>
    );
  }

  // 보고 있는 날 먹은 것을 적은 질문(오늘이면 남은 양까지) — 누르면 코치 입력칸에 적히기만 한다. 보내는 것은 회원이다(12/28, 12/29)
  const ask = mealsAsk(dayMeals, date === today ? leftAsk(st, eaten, eatenP) : null, date === today ? null : fmtDateKo(date));

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <Text style={s.title}>식단</Text>
        <PressableScale hitSlop={8} style={s.book} onPress={() => router.push('/history')} accessibilityRole="button">
          <Ionicons name="calendar-outline" size={16} color={colors.mid} />
          <Text style={s.bookTxt}>내 기록</Text>
        </PressableScale>
      </View>

      <KeyboardAvoidingView style={{ flex: 1, paddingBottom: kb }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mid} />}>
        {/* 하루 목표 — 고리 하나로(12/23). 계산식 · 계산 기준은 '계산 근거'를 눌러 펼친다 */}
        <GoalCard st={st} eaten={eaten} eatenP={eatenP} nut={dayNut} logged={dayMeals.length > 0} dayLabel={date === today ? t('오늘') : fmtDateKo(date)}
          onDetail={() => router.push(`/nutrition?d=${date}` as never)} onSet={() => router.push('/kcal' as never)}>
          <Text style={s.tdeeTxt}>{t('유지 칼로리(TDEE) 약 {n}kcal · Mifflin-St Jeor × 활동계수 {activityFactor}(주 {days}일) · BMI {bmi} ({bodyType})', { n: Number(st.tdee).toLocaleString('ko-KR'), activityFactor: st.activityFactor, days: profile.days, bmi: st.bmi, bodyType: st.bodyType })}</Text>
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.basisCard} onPress={() => router.push('/profile/edit')}>
            <View style={{ flex: 1 }}>
              <Text style={s.basisLabel}>계산 기준 · 누르면 고쳐요</Text>
              <Text style={s.basisMain}>{t('{weightUsed}kg · {height}cm · {age}세 · {goalLabel}', { weightUsed: st.weightUsed, height: profile.height, age: profile.age, goalLabel: goalLabel(profile, bodyProject) })}</Text>
              <Text style={s.basisSub}>
                {st.weightSrc === 'project'
                  ? '내 변화 프로젝트의 이번 달 예상 체중 기준이에요. 단계가 바뀌면 칼로리도 따라 바뀌어요'
                  : st.weightSrc === 'trend'
                  ? t('최근 체중 기록의 추세값 · 기준 {baseline}kg', { baseline: eff?.baseline })
                  : '내 정보에 저장된 기준 체중'}
              </Text>
            </View>
            <Text style={s.basisChev}>›</Text>
          </PressableScale>
          <SourcesLink style={{ marginBottom: 4 }} />
        </GoalCard>

        {/* 식단 기록 — 하루 네 끼가 한 목록, 고른 끼니만 펼쳐서 글 · 사진을 한 칸에서(12/23, 12/27). 글로 적기는 누구나, 사진 읽기는 MAX */}
        {user ? (
          <View onLayout={(e) => { logY.current = e.nativeEvent.layout.y; }}>
            <MealLog uid={user.uid} date={date} onDate={setDate} canPhoto={canPhoto} plan={planned} canReuse={canReuse} onWrite={liftLog} />
          </View>
        ) : null}

        {/* 내 식단 — 평소 먹을 끼니. 직접 적고 고친다. AI 로 채우기는 구독. 아직 안 짠 사람에게는 접지 않고 바로 보인다 */}
        {hasPlan ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.linkRow} onPress={() => setPlanOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: planOpen }}>
            <Text style={[s.linkTitle, { flex: 1 }]}>내 식단 고치기</Text>
            <Ionicons name={planOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
          </PressableScale>
        ) : (
          <View style={s.sectionRow}>
            <Text style={s.sectionLabel}>내 식단</Text>
            {!canDiet && <PlanLock style={{ marginBottom: 12 }} />}
            <Text style={s.sectionSub}>직접 적고 언제든 고쳐요</Text>
          </View>
        )}
        {foodWhy ? <WhyLine {...foodWhy} /> : null}
        {planOpen || !hasPlan ? (
          <View style={hasPlan ? s.planBody : null}>
            {diet?.src === 'AI' ? <Text style={s.planSrc}>{diet.food ? t('{FOOD_LABEL} 기준 · AI가 채움 · 고칠 수 있어요', { FOOD_LABEL: FOOD_LABEL[diet.food] }) : t('AI가 채움 · 고칠 수 있어요')}</Text> : diet?.food === 'mess' ? <Text style={s.planSrc}>부대 급식에 맞춰 채움 · 고칠 수 있어요</Text> : null}
            <MyPlan plan={diet} avoid={avoid} onChange={(p) => { setPlanOpen(true); setDiet(p); }} onAi={askAi} aiBusy={dietLoading} canAi={canDiet} mess={profile.food === 'mess'} />
          </View>
        ) : null}
        {dietLoading ? <DietWaitNote hasDiet={!!diet} /> : null}
        {!dietLoading && dietFail ? <Text style={s.dietNote} accessibilityLiveRegion="polite">{dietFail}</Text> : null}

        {/* 막다른 길 방지 — 다음 행동 */}
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.linkRow} accessibilityRole="button"
          onPress={() => { if (ask && user) putDraft(user.uid, ask); router.navigate('/tabs/coach'); }}>
          <View style={{ flex: 1 }}>
            <Text style={s.linkTitle}>AI 코치에게 물어보기</Text>
            {can('ai_coach') ? null : <PlanLock style={{ marginTop: 5 }} />}
            <Text style={s.linkSub}>{ask ? '먹은 것을 적어서 물어봐요. 보내기 전에 고칠 수 있어요.' : '대체 음식, 외식 메뉴, 보충제 등'}</Text>
          </View>
          <Text style={s.basisChev}>›</Text>
        </PressableScale>

        <Text style={s.notice}>숫자는 추정값이에요. 일반적 영양 가이드이며 의학적 조언이 아닙니다.</Text>
      </ScrollView>
      </KeyboardAvoidingView>
      <TabFade />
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
  // 오늘 탭 '의견' · 내 몸 탭 '설정' 버튼과 같은 모양
  book: { minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  bookTxt: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 16, paddingBottom: 132 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  emptyTxt: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 22 },
  emptyBtn: { backgroundColor: colors.red, borderRadius: 26, paddingHorizontal: 22, paddingVertical: 12 },
  emptyBtnTxt: { color: colors.onRed, fontSize: 14, fontWeight: '700' },

  basisCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line2, marginTop: 8, marginBottom: 10,
  },
  basisLabel: { ...TYPE.label, color: colors.muted },
  basisMain: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 5 },
  basisSub: { fontSize: 11, color: colors.muted, marginTop: 4 },
  basisChev: { fontSize: 20, color: colors.muted },

  sectionLabel: { ...TYPE.label, color: colors.muted, marginBottom: 12, marginTop: 8 },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  sectionSub: { fontSize: 11, color: colors.muted },

  tdeeTxt: { fontSize: 11, color: colors.muted, lineHeight: 17, marginBottom: 6 },

  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginTop: 12,
  },
  planBody: { marginTop: 10 },
  planSrc: { fontSize: 11, color: colors.muted, marginBottom: 8, marginLeft: 4 },
  linkTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  dietNote: { fontSize: 12, color: colors.mid, textAlign: 'center', marginTop: 8, lineHeight: 18 },
  linkSub: { fontSize: 11, color: colors.muted, marginTop: 3 },

  notice: { fontSize: 11, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 14 },
}));
