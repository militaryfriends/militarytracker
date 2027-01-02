import { daySets, prescription, rxText } from '../../src/utils/prescription';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { PlanRetry } from '../../src/components/PlanRetry';
import { hasHydrated } from '../../src/stores/appStore';
import { RemeasureNote } from '../../src/components/body/RemeasureNote';
import { WaitlistNote } from '../../src/components/WaitlistNote';
import { BackPlan } from '../../src/components/BackPlan';
import { CardioBack } from '../../src/components/CardioBack';
import { InviteCard, TesterCard } from '../../src/components/InviteCode';
import {
  View, ScrollView, StyleSheet, ActivityIndicator, type ScrollViewInstance,
} from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { ScreenTip } from '../../src/components/ScreenTip';
import { useGuideScroll, useGuideSpots, useGuideStore } from '../../src/stores/guideStore';
import { Text } from '../../src/components/Text';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { useAppStore } from '../../src/stores/appStore';
import { undockSession } from '../../src/stores/sessionDock';
import { TodayTune, useTodayFit } from '../../src/components/TodaySheet';
import { useDayIds, useDaySets, useNextPick, useTodayDay } from '../../src/hooks/useTodayDay';
import { eatenOn } from '../../src/utils/todayEaten';
import { focusFits } from '../../src/utils/todayFit';
import { useAuthStore } from '../../src/stores/authStore';
import { TodayTip, useTipInView } from '../../src/components/TodayTip';
import { ImportCard } from '../../src/components/import/ImportCard';
import { WidgetCard } from '../../src/components/WidgetCard';
import { doneIds } from '../../src/utils/guidePick';
import { CARDIO_DAY_IDX, cardioTitle } from '../../src/data/cardio';
import { PtToday } from '../../src/components/PtToday';
import { ptWhy } from '../../src/components/PtWords';
import { careDay } from '../../src/utils/todayFit';
import { isPt, ptDays, ptOf, weekGoalOf } from '../../src/utils/pt';
import { cardioStrategy } from '../../src/utils/cardioRec';
import { useCardioRec, useDayCardio } from '../../src/hooks/useCardio';
import { cardioMeta } from '../../src/components/CardioRow';
import { STRATEGY } from '../../src/utils/projection';
import { exById } from '../../src/data/exercises';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { mediaRank } from '../../src/data/mediaAlias';
import { useMediaItems } from '../../src/stores/mediaStore';
import { weekDates, weekStreak, currentStreakDays, lateFinish, totalSets } from '../../src/utils/stats';
import { HomeHero } from '../../src/components/body/HomeHero';
import { FONT, PressableScale, PRESS_SCALE } from '../../src/ui';
import { RestNote } from '../../src/components/RestSetting';
import { MonthRow } from '../../src/components/MonthCard';
import { calcBodyStats, weighedThisWeek } from '../../src/utils/body';
import { openWithShot } from '../../src/services/feedbackShot';
import { uploadLocalWeights } from '../../src/services/bodyService';
import { mergeByCreatedAt } from '../../src/utils/merge';
import { eunNeunOf } from '../../src/utils/josa';
import { localDate } from '../../src/services/workoutService';
import { useResting } from '../../src/hooks/useResting';
import { useScreenSize } from '../../src/ui/screenSize';
import { TabFade } from '../../src/components/TabBar';
import { canResume, setsLeft } from '../../src/utils/resumeDone';
import { fmtDate, t, tr } from '../../src/i18n';

const DOW = ['월', '화', '수', '목', '금', '토', '일'];

export default function HomeScreen() {
  useThemeMode();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  useGuideScroll('home', scrollRef);
  const guideSpot = useGuideSpots();
  // 화면 둘러보기 중에는 손으로 내리지 않게 — 마지막 단계에서 밝힌 '오늘 할 일'은 누를 수 있어, 밀면 밝힌 자리와 어긋난다
  const touring = useGuideStore((s) => s.tour > 0);
  const tipView = useTipInView();
  const plan = useAppStore((s) => s.plan);
  const media = useMediaItems();
  const profile = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  const weights = useAppStore((s) => s.weights);
  const project = useAppStore((s) => s.project);
  const meals = useAppStore((s) => s.meals);
  // 훅은 아래의 이른 return 들보다 앞에(1/1) — 뒤에 두면 플랜이 도착하는 순간 · 로그아웃하는 순간 화면이 멈춘다
  const { width, height } = useScreenSize();
  // 키가 작은 폰(아이폰 SE 등)에서는 사전 신청 물음을 '오늘 할 일' 아래로. 위에 있으면 '시작'이 탭 바 뒤로 밀린다.
  // 처음 크기로 정해 둔다 : 번호를 적다 자판이 올라와 높이가 줄어도 열린 창이 닫히지 않게(12/30)
  const [low] = useState(height < 700);
  const resting = !!useResting();
  const startSession = useAppStore((s) => s.startSession);
  // 운동을 잠깐 접어 두고 온 동안(12/26) — 새로 시작하지 않고 하던 운동으로 돌아간다
  const going = useAppStore((s) => !!s.session);
  // 오늘 할 날을 홈에서 바로 바꾼다(12/24 테스터: "무조건 푸시데이부터 시작해야 함? 풀 하고 싶은데" — 운동 탭 위쪽 번호를 못 찾았다)
  const { idx: dayIdx, other: dayPicked } = useTodayDay();
  const pickDay = useAppStore((s) => s.pickDay);
  const [choosing, setChoosing] = useState(false);
  const logCount = useAppStore((s) => s.logs.length);
  const planDays = useAppStore((s) => s.plan?.days.length ?? 0);
  // 운동을 끝냈거나 플랜이 바뀌면 날 고르기를 접는다(고른 날이 풀리는 것은 utils/todayDay.ts)
  useEffect(() => { setChoosing(false); }, [logCount, planDays, going]);
  const hydrating = useAuthStore((s) => s.hydrating);
  const uid = useAuthStore((s) => s.user?.uid);
  // PT 받는 날(1/1) — 요일을 정한 사람에게만 나온다(utils/pt.ts)
  const ptWeek = useAppStore((s) => s.ptWeek);
  const ptSmart = useAppStore((s) => s.ptSmart);
  const lastDone = useAppStore((s) => s.lastDone);
  const nextPick = useNextPick(true);
  /** PT 날에 개인운동 칸을 폈나 */
  const [alsoMine, setAlsoMine] = useState(false);

  // 오프라인에서 저장하고 앱을 꺼 기기에만 남은 체중을 다시 올린다(12/21 검수 system S1 체중) — 앱을 켜면 처음 보는 탭이 홈이다
  const hasLocalWeight = weights.some((w) => w.id?.startsWith('local-'));
  useEffect(() => {
    if (!uid || !hasLocalWeight) return;
    uploadLocalWeights(uid, useAppStore.getState().weights).then((up) => {
      if (!up.length) return;
      const st = useAppStore.getState();
      st.setWeights(mergeByCreatedAt(up, st.weights, Math.max(30, st.weights.length)));
    }).catch(() => {});
  }, [uid, hasLocalWeight]);

  // 좁은 폰에서는 요일을 첫 글자만 — 영어 'Mon Tue Wed'는 칸보다 넓어 서로 붙는다
  const dowOne = width < 340;
  // 월 = 0 … 일 = 6 (이번 주 칸과 같은 순서)
  const todayDow = (new Date().getDay() + 6) % 7;

  // 종목 수 · 세트 · 분 — '운동 조절' 에서 고른 것(아픈 곳 · 시간 · 컨디션)까지 얹어, '시작'을 누르면 나오는 그대로(12/25)
  const dayIds = useDayIds(dayIdx);
  const fit = useTodayFit(dayIds, useDaySets(dayIdx));
  // 오늘 할 유산소(2027-01-01) — 그날 루틴에 들어 있는 것. 오늘 운동을 끝내면 다음 차례로 넘어가니, 그때는 방금 끝낸 날의 것
  const cRec = useCardioRec(fit.today.pain);
  const ranIdx = logs.find((l) => l.date === localDate(new Date()) && l.dayIdx >= 0 && l.totalSets > 0)?.dayIdx;
  const cardio = useDayCardio(ranIdx !== undefined && !dayPicked && ranIdx < planDays ? ranIdx : dayIdx, cRec, fit.today.pain);

  const planChecked = useAuthStore((st) => st.planChecked);
  const loading = !plan && (hydrating || !planChecked || !hasHydrated());
  // 서버에서 플랜을 못 읽었다(12/21) — 자리 표시만 끝없이 보이지 않게 알리고 다시 읽게 한다
  const planError = useAuthStore((st) => st.planError);
  if (loading && planError && !hydrating) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <PlanRetry uid={useAuthStore.getState().user?.uid} />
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
          <View ref={guideSpot('home-empty')} style={s.emptyBox} collapsable={false}>
            <Text style={s.emptyTxt}>아직 플랜이 없습니다.</Text>
            <PressableScale style={s.emptyBtn} onPress={() => router.push('/routine')}>
              <Text style={s.emptyBtnTxt}>루틴 선택하기</Text>
            </PressableScale>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const day = plan.days[dayIdx];
  const dayChip = (d: { name: string; ids: string[] }, i: number, fill: boolean) => (d.ids.length ? (
    <PressableScale key={`${d.name}-${i}`} haptic="select" style={[s.dayChip, fill && s.dayChipFill, i === dayIdx && s.dayChipOn]} onPress={() => pickDay(i)}
      accessibilityRole="button" accessibilityState={{ selected: i === dayIdx }} accessibilityLabel={t('{v}일차, {name}', { v: i + 1, name: d.name })}>
      <Text noTr style={[s.dayChipNum, i === dayIdx && s.dayChipOnTxt]} maxFontSizeMultiplier={1.2}>{String(i + 1)}</Text>
      <Text style={[s.dayChipTxt, fill && s.dayChipTxtFill, i === dayIdx && s.dayChipOnTxt]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.2}>{d.name}</Text>
    </PressableScale>
  ) : null);
  // 자정을 넘겨 끝낸 운동 — 몇 시간은 시작한 날의 카드와 그 주의 횟수를 그대로 보여 준다(12/31)
  const late = lateFinish(logs);
  const trainDate = late ? new Date(`${late.date}T12:00:00`) : new Date();
  const streak = weekStreak(logs, trainDate);
  const streakDays = currentStreakDays(logs);
  const weekSets = totalSets(logs, { weekOnly: true, at: trainDate });
  // 이번 주 운동 횟수를 목표 일수와 대비해 보여준다
  // PT 를 받는 사람은 PT 와 개인운동을 똑같이 한 번씩 센다 — 같은 날 둘 다 하면 두 번
  const ptN = ptDays(ptWeek);
  const inWeek = new Set(weekDates(trainDate));
  const daysOf = (on: (l: (typeof logs)[number]) => boolean) => new Set(logs.filter((l) => inWeek.has(l.date) && on(l)).map((l) => l.date)).size;
  const ptDone = daysOf(isPt);
  const mineDoneN = daysOf((l) => !isPt(l) && l.totalSets > 0);
  const weekDone = ptN ? ptDone + mineDoneN : streak.filter(Boolean).length;
  // 목표 일수는 플랜(루틴)의 데이 수 — 프로필의 주 N일과 프리셋 루틴이 다를 수 있다
  const weekGoal = weekGoalOf(plan.days.length, ptWeek);
  const todayStr = localDate(new Date());
  const trainDay = localDate(trainDate);
  const todaySets = logs.filter((l) => l.date === trainDay && !isPt(l)).reduce((a, l) => a + l.totalSets, 0);
  const ptToday = logs.map((l) => (l.date === todayStr ? ptOf(l) : undefined)).find((x) => !!x);
  const ptHour = ptWeek?.[new Date().getDay()] ?? null;

  // 오늘 할 일 — 운동 한 줄 + 식단 · 체중 (한 일은 흰 체크, 지금 할 것 하나만 빨강)
  const lv = (profile?.level ?? 2) as 1 | 2 | 3;
  const mineDone = todaySets > 0;
  const workoutDone = mineDone || !!ptToday;
  const ptShown = ptHour !== null || !!ptToday;
  /** PT 날에는 개인운동 칸을 접어 둔다 — 하던 중이거나, 이미 했거나, 펴 보겠다고 한 때만 보인다 */
  const mineShown = !ptShown || alsoMine || going || mineDone || dayPicked;
  const restTop = low && resting && !going;
  // 오늘 운동을 끝냈고 다른 날도 안 골랐다 — 카드는 '한 운동'을 보여 준다
  const finished = mineDone && !dayPicked;
  // 세트를 남기고 끝냈으면 '다음 운동' 대신 그 운동으로 돌아갈 길을 먼저 준다 — 실수로 끝내면 더 적을 수 없었다(2027-01-01)
  const resume = finished && !going && !!lastDone && setsLeft(lastDone) > 0 && canResume(lastDone, logs, Date.now());
  // 그림 자리 — 그날 종목 가운데 영상이나 사진이 있는 첫 종목. 첫 종목이 글로 안내하는 종목이면 '하체'라는 글자만 떠서 요일 이름과 어긋났다(12/26)
  const firstId = fit.items[0]?.id ?? dayIds[0];
  const picId = fit.items.find((x) => mediaRank(media, x.id) < 2)?.id ?? null;
  // 이름이 이미 부위를 말하면('하체' · '가슴 · 어깨') 부위 줄을 또 적지 않는다
  const parts = (x: string) => x.split(/\s*·\s*/);
  // 아픈 곳 때문에 종목이 바뀐 날은 루틴의 소개 줄('벤치 · 인클라인')이 목록과 달라 적지 않는다
  const focus = !focusFits(fit) || parts(day.name).some((p) => parts(day.focus).includes(p)) ? '' : day.focus;
  const doneName = logs.find((l) => l.date === trainDay && !isPt(l) && l.totalSets > 0)?.dayName;
  const lastW = weights.reduce<(typeof weights)[number] | null>((a, w) => (!a || w.date > a.date ? w : a), null);
  // 내 몸 카드와 같은 판정(12/21 검수 S3-1)
  const weighed = weighedThisWeek(weights);
  const doneCount = (workoutDone ? 1 : 0) + (weighed ? 1 : 0);
  const stats = calcBodyStats(profile, weights, project);
  const eaten = eatenOn(meals, uid, todayStr);
  const weekday = fmtDate(new Date(), { weekday: 'long' });
  // 오늘의 팁은 끝낸 날이면 방금 한 운동에 맞춘다 — day 는 이미 다음 차례다
  const tipIds = finished ? doneIds(logs, trainDay) : fit.items.map((x) => x.id);
  const strategy = profile ? cardioStrategy(profile, project) : undefined;
  // 목표를 '근육'으로만 고르고 방식은 안 고른 사람도 증량 중이다(calcBodyStats 와 같은 판정)
  const phase = strategy ? STRATEGY[strategy].phase : profile?.goal === 'muscle' ? 'gain' : undefined;
  // 첫 운동 전에만 — 첫 종목을 얼마나 무겁게 시작할지. 운동 화면에는 없는 말이라 여기서 알려 준다. 맨몸 종목은 고를 무게가 없어 비운다
  const firstEx = logs.length ? undefined : exById(firstId);
  const baseRx = firstEx?.eq.some((q) => q !== 'bw') ? prescription(firstEx, lv) : undefined;
  // 시간 · 컨디션에 맞춰 준 세트까지 — 운동 화면과 같은 수로 말한다
  const firstRx = baseRx && { ...baseRx, sets: fit.items[0]?.sets ?? baseRx.sets, rir: baseRx.rir + (fit.today.light ? 1 : 0) };
  const startNote = firstEx && firstRx
    ? t('첫 종목 {n}{eun} {rxText}. 세트마다 {rir}회쯤 여유가 남는 무게로 시작하세요.', { n: firstEx.n, eun: eunNeunOf(firstEx.n), rxText: rxText(firstRx), rir: firstRx.rir })
    : undefined;
  const dateLine = fmtDate(new Date(), { month: 'long', day: 'numeric' });
  // 감량 방식이면 유산소 한 줄(2026-12-05) — 체크 칸 수(2)는 그대로, 보러 가는 줄
  const cardioLogs = logs.filter((l) => l.date === todayStr && l.dayIdx === CARDIO_DAY_IDX);
  const cardioToday = cardioLogs.reduce((a, l) => a + l.durationSec, 0);
  // 아직 안 한 것. 추천은 무엇이든 하나 했으면 한 것으로 친다(천국의 계단 대신 걸었어도)
  const cardioNext = cardio.find((x) => (x.auto ? !cardioLogs.length : !cardioLogs.some((l) => l.exercises[0]?.id === x.id)));

  const whyPt = ptWhy(nextPick, careDay());

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <View style={s.titleBox}>
          <Text style={s.date}>{dateLine}</Text>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} accessibilityRole="header">
            {/* 개인운동만 끝내고 PT 가 남은 날은 '끝' 이 아니다 */}
            {workoutDone && !(ptHour !== null && !ptToday) ? t('{weekday}, 오늘 운동 끝', { weekday }) : t('{weekday}, {name}', { weekday, name: tr(ptHour !== null && (!alsoMine || mineDone) ? 'PT 받는 날' : day.name) })}
          </Text>
        </View>
        {/* 의견 · 오류 보내기. 출시 초기에는 의견 받기가 먼저다(2027-01-01 선웅). 12/29 에 스토어 리뷰로 바꿨던 자리로, 리뷰는 설정의 '스토어에 리뷰 쓰기'에 있다 */}
        <PressableScale hitSlop={8} style={s.fbBtn} onPress={() => { void openWithShot(() => router.push('/profile/feedback?from=home' as never)); }}
          accessibilityRole="button" accessibilityLabel={t('의견 · 오류 보내기')}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.mid} />
          <Text style={s.fbTxt}>의견</Text>
        </PressableScale>
      </View>

      <ScrollView ref={scrollRef} style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false} scrollEnabled={!touring} {...tipView.scroll}>
        <HomeHero avatarW={Math.round(Math.min(168, (Math.min(width, 480) - 40) * (height < 600 ? 0.36 : 0.44)))} />
        <BackPlan where="home" />
        <CardioBack />
        <RemeasureNote />
        {low ? null : <WaitlistNote />}
        <InviteCard />

        {logs.length === 0 && mineShown ? <ScreenTip k="firstWorkout" text="첫 운동을 시작해 볼까요? 아래 '시작'을 누르면 바로 시작해요." /> : null}

        {/* 오늘 할 일 — 둘러보기가 밝히는 자리. 오늘 운동을 마쳤으면 버튼이 '다음 운동'이라 둘러보기 글도 다르다 */}
        <View ref={guideSpot(workoutDone ? 'home-done' : 'home-today')} style={s.sheet} collapsable={false}>
          {/* 작은 폰에서 쉬는 동안에는 '0 / 2 완료' 대신 쉬는 줄이 머리에 온다 : 둘 다 두면 '시작'이 탭 막대에 가린다(12/30) */}
          {restTop ? <View style={s.restHead}><RestNote /></View> : <View style={s.sheetHead}>
            <Text style={s.sheetTitle} accessibilityRole="header">오늘 할 일</Text>
            <Text style={s.sheetMeta}><Text style={s.sheetNum}>{doneCount}</Text> / 2 완료</Text>
          </View>}
          {ptShown ? <PtToday hour={ptHour} done={ptToday} mine={mineShown ? undefined : () => setAlsoMine(true)} /> : null}
          {/* 운동 칸 — 썸네일 · 이름 · 버튼, 그 아래에 몇 일차 · 부위를 같은 칸 안에 둔다(칸 밖에 떠 있던 한 줄, 11/27 배치 점검) */}
          {mineShown ? <View style={s.mainBox}>
            {going || restTop ? null : <RestNote />}
            <View style={[s.mainRow, mineDone && s.mainRowDone]}>
              {/* 폭 320 폰에서는 그림을 빼고 글 자리를 넓힌다 : 글이 다섯 줄로 접히며 '시작'을 아래로 밀었다(일본어, 12/30). 자세는 운동 탭에 그대로 있다 */}
              {(picId && width >= 340) || mineDone ? <PressableScale onPress={() => router.push(`/exercise/${picId ?? firstId}`)} accessibilityLabel={picId === firstId ? t('첫 종목 자세 보기') : t('자세 보기')}>
                <ExerciseMedia exId={picId ?? firstId} rounded={13} style={s.mainThumb} dim={0.2} />
                {mineDone ? (
                  <View style={[s.tick, s.tickOn, s.thumbTick]}>
                    <Ionicons name="checkmark" size={13} color={colors.bg} />
                  </View>
                ) : null}
              </PressableScale> : null}
              <View style={mineDone ? s.mainTxtDone : s.mainTxt}>
                {/* 끝낸 날은 '오늘 한 운동'을 보여 준다 — 예전엔 다음 날 루틴 이름 아래에 '오늘 3세트 완료'가 붙어 무엇을 끝냈는지 헷갈렸다 */}
                <Text style={s.mainName} numberOfLines={2}>{finished && doneName ? doneName : day.name}</Text>
                {finished || !focus ? null : <Text style={s.mainSub} numberOfLines={2}>{focus}</Text>}
                <Text style={s.mainSub} numberOfLines={3}>
                  {finished ? t('오늘 {todaySets}세트 완료', { todaySets }) : t('{length}종목 {daySets}세트 · 약 {dayMin}분', { length: fit.items.length, daySets: fit.sets, dayMin: fit.minutes })}
                </Text>
              </View>
              <PressableScale
                style={[s.go, mineDone && s.goDone]}
                onPress={() => { if (going) undockSession(); else if (!resume || !useAppStore.getState().resumeDone()) startSession(dayIdx); }}
                accessibilityLabel={going ? t('운동으로 돌아가기') : resume ? t('이어서 하기') : mineDone ? t('다음 운동 {name} 미리 하기', { name: day.name }) : t('{name} 운동 시작', { name: day.name })}
              >
                {mineDone ? null : <Ionicons name="play" size={15} color={colors.onRed} />}
                <Text style={[s.goTxt, mineDone && s.goDoneTxt]}>{going ? '돌아가기' : resume ? '이어서 하기' : mineDone ? '다음 운동' : '시작'}</Text>
              </PressableScale>
            </View>
            <View style={s.focusRow}>
              {finished ? (
                <Text style={s.focus} numberOfLines={1}>{t('다음 운동 날 · {name} · {focus}', { name: day.name, focus: day.focus })}</Text>
              ) : (
                <View style={s.tune}><TodayTune ids={dayIds} own={daySets(plan.days[dayIdx])} days={plan.days} dayIdx={dayIdx} onOtherDay={pickDay} /></View>
              )}
              {/* 하던 운동을 접어 둔 동안에는 날을 바꿀 수 없다 */}
              {going ? null : plan.days.length > 1 ? (
                <PressableScale haptic="select" style={s.otherDay} hitSlop={6} onPress={() => setChoosing((v) => !v)}
                  accessibilityRole="button" accessibilityState={{ expanded: choosing }} accessibilityLabel={t('다른 날 하기')}>
                  <Text style={s.otherDayTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>다른 날 하기</Text>
                  <Ionicons name={choosing ? 'chevron-up' : 'chevron-down'} size={13} color={colors.ink} />
                </PressableScale>
              ) : null}
            </View>
            {choosing ? (
              <>
                {/* 하나가 하루치라는 말이 없어 오늘 네 개를 다 하는 것인지 물었다(1/2 회원 의견) */}
                <Text style={s.dayLead}>{finished ? '오늘 운동은 끝났어요. 하나가 하루 운동이라 다음 운동 날에 이어서 하면 돼요.' : '하나가 하루 운동이에요. 오늘은 하나만 하면 돼요.'}</Text>
                {/* 날 고르기 — 누르면 위 카드(이름 · 종목 수 · 시작)가 그 날로 바뀐다.
                    4일 이하는 한 줄에 나눠 담고(오른쪽 칩이 잘려 보이지 않게), 5일부터는 가로로 넘긴다 */}
                {plan.days.length <= 4 ? (
                  <View style={s.dayChipsRow}>{plan.days.map((d, i) => dayChip(d, i, true))}</View>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dayChips} keyboardShouldPersistTaps="handled">
                    {plan.days.map((d, i) => dayChip(d, i, false))}
                  </ScrollView>
                )}
                <Text style={s.dayHint}>고른 날을 하면 다음 차례는 그다음 날로 이어져요</Text>
              </>
            ) : null}
            {/* PT 에서 한 부위를 피해 고른 까닭 한 줄. 프리미엄이 아니면 루틴 순서 그대로이고, 맞춰 주는 길만 알린다 */}
            {finished || dayPicked || going || !whyPt ? null : ptSmart ? <Text style={s.ptWhy}>{whyPt}</Text> : (
              <PressableScale style={s.ptLock} onPress={() => router.push('/subscribe?f=routine_reco')} accessibilityRole="button">
                <Text style={s.ptWhy}>PT에서 운동한 부위를 피해 골라 드리는 것은 PREMIUM 기능이에요 ›</Text>
              </PressableScale>
            )}
          </View> : null}

          {/* PT 를 받는 사람이 정해 둔 날이 아닌데 받았을 때 — 시간은 자주 바뀐다 */}
          {ptN && !ptShown ? (
            <>
              <TodayRow icon="people-outline" title="PT 기록" sub="오늘 PT를 받으셨으면 눌러 주세요" onPress={() => router.push('/pt' as never)} />
              <View style={s.sep} />
            </>
          ) : null}
          {/* 체크되는 일(운동 · 체중)을 먼저, 식단은 체크가 아니라 보러 가는 줄이라 아이콘으로 구분한다 — '2 / 2 완료'인데 빈 동그라미가 남던 문제 */}
          <TodayRow done={weighed} title="체중 기록" onPress={() => router.push('/tabs/my?weigh=1')}
            sub={lastW ? t('최근 {kg}kg · {m}월 {d}일', { kg: lastW.kg, m: Number(lastW.date.slice(5, 7)), d: Number(lastW.date.slice(8, 10)) }) : '기록하면 지금 몸이 바로 바뀌어요'} />
          <View style={s.sep} />
          {cardio.length || cardioToday > 0 ? (
            <>
              <TodayRow icon={cardioToday > 0 && !cardioNext ? 'checkmark-circle' : 'walk-outline'} title="유산소"
                onPress={() => router.push((cardioNext ? `/routine/cardio/${cardioNext.id}` : '/history') as never)}
                sub={[cardioToday > 0 ? t('오늘 {v}분 완료', { v: Math.max(1, Math.round(cardioToday / 60)) }) : '',
                  cardioNext ? `${tr(cardioTitle(cardioNext.c))} · ${cardioMeta(cardioNext.fit.steps)}` : ''].filter(Boolean).join(' · ')} />
              <View style={s.sep} />
            </>
          ) : null}
          <TodayRow icon="restaurant-outline" title="오늘 식단" onPress={() => router.push('/tabs/diet')}
            sub={stats && eaten ? t('{a} / {n}kcal · 단백질 {p} / {protein}g', { a: eaten.kcal.toLocaleString(), n: stats.kcal.toLocaleString(), p: eaten.p, protein: stats.protein })
              : eaten ? t('먹은 것 약 {n}kcal', { n: eaten.kcal.toLocaleString() })
              : stats ? t('하루 {n}kcal · 단백질 {protein}g', { n: stats.kcal.toLocaleString(), protein: stats.protein }) : '끼니별 식단 보기'} />
        </View>

        {low ? <WaitlistNote /> : null}
        {/* 결제일이 다가온 달에만 한 줄(12/29) : 시작 버튼을 밀지 않게 '오늘 할 일' 아래 */}
        <MonthRow />
        {/* 테스터 카드는 '오늘 할 일' 아래 — 위에 있으면 360dp 폰에서 '시작' 버튼이 탭 바 뒤로 밀린다(12/24 에뮬레이터).
            의견 보내기는 위 머리줄의 '의견' 버튼과 설정으로도 늘 열린다 */}
        <TesterCard />

        {/* 이번 주 — 탭하면 운동 기록으로 */}
        <PressableScale scaleTo={PRESS_SCALE.card}
          style={s.card}
          onPress={() => router.push('/history')}
          accessibilityRole="button"
          accessibilityLabel={t('이번 주 운동 현황, 운동 기록 보기')}
        >
          <View style={s.weekRow}>
            <View style={s.weekBox}>
              <Text style={s.weekK}>이번 주</Text>
              <Text style={s.weekV} numberOfLines={1} maxFontSizeMultiplier={1.3}>{ptN ? t('{weekDone} / {weekGoal}번', { weekDone, weekGoal }) : t('{weekDone} / {weekGoal}일', { weekDone, weekGoal })}</Text>
            </View>
            <View style={s.streakRow}>
              {DOW.map((d, i) => (
                <View key={i} style={[s.streakCell, streak[i] && s.streakOn, !streak[i] && i === todayDow && s.streakToday]}>
                  <Text style={[s.streakDay, streak[i] && s.streakDayOn, !streak[i] && i === todayDow && s.streakDayToday]} maxFontSizeMultiplier={1.2}>{dowOne ? tr(d).slice(0, 1) : d}</Text>
                  {ptWeek?.[(i + 1) % 7] != null ? <Text noTr style={[s.streakPt, streak[i] && s.streakDayOn]} maxFontSizeMultiplier={1}>PT</Text> : null}
                </View>
              ))}
            </View>
          </View>
          {ptN ? <Text style={s.weekNote}>{t('{p}% 달성 · PT {a}/{b} · 개인 {c}/{d}', { p: Math.min(100, Math.round((weekDone / weekGoal) * 100)), a: ptDone, b: ptN, c: mineDoneN, d: plan.days.length })}</Text> : null}
          <Text style={[s.weekNote, ptN > 0 && { marginTop: 3 }]}>{t('{weekSets}세트{v}{v2} · 기록 보기 ›', { weekSets, v: streakDays > 1 ? t(' · {streakDays}일 연속', { streakDays }) : '', v2: weekDone >= weekGoal ? ' · 이번 주 목표 달성' : '' })}</Text>
          <PressableScale style={s.weekSet} hitSlop={6} onPress={() => router.push('/profile/week' as never)} accessibilityRole="button">
            <Text style={s.weekSetTxt}>{ptN ? '운동 요일 바꾸기 ›' : '운동 요일 · PT 정하기 ›'}</Text>
          </PressableScale>
        </PressableScale>

        <TodayTip ids={tipIds} done={finished} phase={phase} note={startNote} {...tipView.tip} />
        <ImportCard logs={logs.length}><WidgetCard worked={logs.length > 0} /></ImportCard>
      </ScrollView>
      <TabFade />
    </SafeAreaView>
  );
}

/** done = 체크되는 일, icon = 체크가 아니라 보러 가는 줄 */
function TodayRow({ done = false, icon, title, sub, onPress }: {
  done?: boolean; icon?: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void;
}) {
  useThemeMode();
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.todayRow} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={t('{title}, {sub}{v}', { title, sub, v: done ? ', 완료' : '' })}>
      {icon ? (
        <View style={s.rowIcon}><Ionicons name={icon} size={19} color={colors.mid} /></View>
      ) : (
        <View style={[s.tick, done && s.tickOn]}>
          {done ? <Ionicons name="checkmark" size={15} color={colors.bg} /> : null}
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.todayTitle}>{title}</Text>
        <Text style={s.todaySub} numberOfLines={2}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fbBtn: { minHeight: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  fbTxt: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingLeft: 20, paddingRight: 10, paddingTop: 8, paddingBottom: 6, gap: 8,
  },
  titleBox: { flex: 1, minWidth: 0 },
  date: { fontSize: 12, fontWeight: '600', color: colors.muted },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, marginTop: 2 },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 132 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyBox: { alignItems: 'center', gap: 16, padding: 20 },
  emptyTxt: { color: colors.muted, fontSize: 14 },
  emptyBtn: {
    backgroundColor: colors.red, borderRadius: 24, minHeight: 48, justifyContent: 'center',
    paddingHorizontal: 24, paddingVertical: 12,
  },
  emptyBtnTxt: { color: colors.onRed, fontSize: 14.5, fontWeight: '700' },

  // 아래에서 올라온 시트 모양
  sheet: {
    backgroundColor: colors.panel, borderRadius: 28, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6,
    marginBottom: 12, borderWidth: 1, borderColor: colors.line2,
  },
  restHead: { paddingHorizontal: 4 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginBottom: 10 },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sheetMeta: { fontSize: 13, color: colors.mid },
  sheetNum: { fontFamily: FONT.num, fontSize: 18, color: colors.ink },
  mainBox: {
    paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10, marginBottom: 4,
    // 시트 테두리 안에 테두리가 한 번 더 있었다 — 안쪽 칸은 바탕 밝기로만 구분한다(12/26)
    borderRadius: 20, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.tileLine,
  },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  thumbTick: { position: 'absolute', right: -6, bottom: -6, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.panel2 },
  mainThumb: { width: 52, height: 52 },
  mainTxt: { flex: 1, minWidth: 0 },
  // 끝낸 날의 버튼('다음 운동')은 길다 — 이름 자리가 84 보다 좁아지면 버튼을 아랫줄에 한 줄로 내린다(320 폭에서 이름이 한 글자씩 세로로 섰다)
  mainRowDone: { flexWrap: 'wrap' },
  mainTxtDone: { flexGrow: 1000, flexShrink: 1, flexBasis: 84, minWidth: 0 },
  mainName: { fontSize: 17, fontWeight: '700', color: colors.ink },
  mainSub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  go: {
    height: 48, paddingHorizontal: 18, borderRadius: 24, backgroundColor: colors.red,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  goTxt: { fontSize: 15, fontWeight: '700', color: colors.onRed },
  goDone: { flexGrow: 1, justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line2 },
  goDoneTxt: { color: colors.ink },
  // '운동 조절' + '다른 날 하기' — 버튼은 글자로 써 둔다(아이콘만 있으면 못 찾는다). 부위는 이름 아래로 옮기고 '몇 일차'는 뺐다(12/25)
  focusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 6, minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line },
  focus: { flex: 1, minWidth: 0, fontSize: 12, color: colors.mid },
  tune: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  otherDay: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.line2 },
  otherDayTxt: { fontSize: 12, fontWeight: '700', color: colors.ink },
  dayChips: { gap: 6, paddingTop: 6, paddingRight: 4 },
  dayChipsRow: { flexDirection: 'row', gap: 6, paddingTop: 6 },
  dayChipFill: { flex: 1, minWidth: 0, paddingHorizontal: 6, justifyContent: 'center' },
  dayChipTxtFill: { flexShrink: 1 },
  dayChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  dayChipOn: { backgroundColor: colors.panel3, borderColor: colors.ink, borderWidth: 1.5 },
  dayChipNum: { fontFamily: FONT.num, fontSize: 16, lineHeight: 18, color: colors.muted },
  dayChipTxt: { fontSize: 13, fontWeight: '600', color: colors.muted },
  dayChipOnTxt: { color: colors.ink },
  dayLead: { fontSize: 13, lineHeight: 19, color: colors.ink, marginTop: 12 },
  dayHint: { fontSize: 11, color: colors.muted, marginTop: 8 },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingLeft: 4, paddingRight: 2 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  rowIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  todayTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  todaySub: { fontSize: 12, color: colors.mid, marginTop: 1 },
  sep: { height: 1, marginLeft: 40, backgroundColor: colors.line },

  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 16,
    marginBottom: 12, borderWidth: 1, borderColor: colors.line,
  },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  weekBox: { minWidth: 62 },
  weekK: { fontSize: 12, fontWeight: '600', color: colors.muted },
  weekV: { fontFamily: FONT.num, fontSize: 20, color: colors.ink, marginTop: 1 },
  weekNote: { fontSize: 12, color: colors.mid, marginTop: 10 },
  weekSet: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', marginTop: 4, marginBottom: -6 },
  weekSetTxt: { fontSize: 12, fontWeight: '600', color: colors.mid },
  streakPt: { fontSize: 9, fontWeight: '800', color: colors.mid, marginTop: -1 },
  ptWhy: { fontSize: 12, lineHeight: 17, color: colors.mid, paddingHorizontal: 2, marginTop: 6 },
  ptLock: { minHeight: 40, justifyContent: 'center' },
  streakRow: { flex: 1, flexDirection: 'row', gap: 5 },
  streakCell: {
    flex: 1, height: 38, borderRadius: 10,
    backgroundColor: colors.panel3, alignItems: 'center', justifyContent: 'center',
  },
  streakOn: { backgroundColor: colors.ink },
  streakToday: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.ink },
  streakDay: { fontSize: 12, color: colors.mid, fontWeight: '600' },
  streakDayOn: { color: colors.bg, fontWeight: '700' },
  streakDayToday: { color: colors.ink, fontWeight: '700' },
}));
