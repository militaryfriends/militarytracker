import { prescription, rxText, sessionMinutes } from '../../src/utils/prescription';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { PlanRetry } from '../../src/components/PlanRetry';
import { hasHydrated } from '../../src/stores/appStore';
import { RemeasureNote } from '../../src/components/body/RemeasureNote';
import { WaitlistNote } from '../../src/components/WaitlistNote';
import { InviteCard, TesterCard } from '../../src/components/InviteCode';
import {
  View, ScrollView, StyleSheet, ActivityIndicator, type ScrollViewInstance, type StyleProp, type ViewStyle,
} from 'react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CoachMarks, OnceTip } from '../../src/components/CoachMarks';
import { markGuide, remeasureGuide, skipGuides, useGuideDue, useGuideStore, useGuideTarget } from '../../src/stores/guideStore';
import { Text } from '../../src/components/Text';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ThemeToggle, colors, themed, useThemeMode } from '../../src/theme';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { secLabel } from '../../src/data/guides';
import { useGuides } from '../../src/stores/guideFeedStore';
import { pickGuide } from '../../src/utils/guidePick';
import { GuideCard } from '../../src/components/GuideCard';
import { CARDIO_DAY_IDX } from '../../src/data/cardio';
import { cardioRec } from '../../src/utils/cardioRec';
import { openGuide } from '../../src/utils/openGuide';
import { exById, exByIds } from '../../src/data/exercises';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { nextDayIdx, weekStreak, currentStreakDays, totalSets } from '../../src/utils/stats';
import { HomeHero } from '../../src/components/body/HomeHero';
import { FONT, PressableScale, PRESS_SCALE } from '../../src/ui';
import { calcBodyStats, weighedThisWeek } from '../../src/utils/body';
import { uploadLocalWeights } from '../../src/services/bodyService';
import { mergeByCreatedAt } from '../../src/utils/merge';
import { eunNeunOf } from '../../src/utils/josa';
import { localDate } from '../../src/services/workoutService';
import { useScreenSize } from '../../src/ui/screenSize';
import { TabFade } from '../../src/components/TabBar';
import { fmtDate, t, tr } from '../../src/i18n';

const DOW = ['월', '화', '수', '목', '금', '토', '일'];

export default function HomeScreen() {
  useThemeMode();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const todayY = useRef(0);
  const plan = useAppStore((s) => s.plan);
  const profile = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  // '약 N분' — 운동 화면 휴식 타이머와 같은 휴식(내가 맞춰 둔 값)으로 센다
  const restPrefs = useRestPrefs();
  const weights = useAppStore((s) => s.weights);
  const project = useAppStore((s) => s.project);
  const { width } = useScreenSize();
  const startSession = useAppStore((s) => s.startSession);
  // 오늘 할 날을 홈에서 바로 바꾼다(12/24 테스터: "무조건 푸시데이부터 시작해야 함? 풀 하고 싶은데" — 운동 탭 위쪽 번호를 못 찾았다)
  const [pick, setPick] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const logCount = useAppStore((s) => s.logs.length);
  const planDays = useAppStore((s) => s.plan?.days.length ?? 0);
  // 운동을 끝냈거나 플랜이 바뀌면 고른 날을 잊는다 — 다음 차례부터 다시
  useEffect(() => { setPick(null); setChoosing(false); }, [logCount, planDays]);
  const hydrating = useAuthStore((s) => s.hydrating);
  const uid = useAuthStore((s) => s.user?.uid);
  const guides = useGuides();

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

  // 월 = 0 … 일 = 6 (이번 주 칸과 같은 순서)
  const todayDow = (new Date().getDay() + 6) % 7;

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
          <Text style={s.emptyTxt}>아직 플랜이 없습니다.</Text>
          <PressableScale style={s.emptyBtn} onPress={() => router.push('/routine')}>
            <Text style={s.emptyBtnTxt}>루틴 선택하기</Text>
          </PressableScale>
        </View>
      </SafeAreaView>
    );
  }

  const nextIdx = nextDayIdx(logs, plan);
  const dayPicked = pick !== null && pick !== nextIdx && (plan.days[pick]?.ids.length ?? 0) > 0;
  const dayIdx = dayPicked ? (pick as number) : nextIdx;
  const day = plan.days[dayIdx];
  const dayChip = (d: { name: string; ids: string[] }, i: number, fill: boolean) => (d.ids.length ? (
    <PressableScale key={`${d.name}-${i}`} haptic="select" style={[s.dayChip, fill && s.dayChipFill, i === dayIdx && s.dayChipOn]} onPress={() => setPick(i)}
      accessibilityRole="button" accessibilityState={{ selected: i === dayIdx }} accessibilityLabel={t('{v}일차, {name}', { v: i + 1, name: d.name })}>
      <Text noTr style={[s.dayChipNum, i === dayIdx && s.dayChipOnTxt]} maxFontSizeMultiplier={1.2}>{String(i + 1)}</Text>
      <Text style={[s.dayChipTxt, fill && s.dayChipTxtFill, i === dayIdx && s.dayChipOnTxt]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.2}>{d.name}</Text>
    </PressableScale>
  ) : null);
  const streak = weekStreak(logs);
  const streakDays = currentStreakDays(logs);
  const weekSets = totalSets(logs, { weekOnly: true });
  // 이번 주 운동 횟수를 목표 일수와 대비해 보여준다
  const weekDone = streak.filter(Boolean).length;
  // 목표 일수는 플랜(루틴)의 데이 수 — 프로필의 주 N일과 프리셋 루틴이 다를 수 있다
  const weekGoal = Math.max(1, plan.days.length);
  const todayStr = localDate(new Date());
  const todaySets = logs.filter((l) => l.date === todayStr).reduce((a, l) => a + l.totalSets, 0);

  const lastLog = logs[0];
  const comment = lastLog && lastLog.totalSets > 0
    // '최근'이 언제인지 날짜를 붙인다 — 바로 위 이번 주 0세트와 어긋나 보이지 않게(검수 5)
    // 오늘 이미 운동했으면 '오늘은 ○○ 차례'라고 또 시키지 않는다 — 방금 끝냈는데 다음 날 루틴을 오늘 하라고 읽혔다(11/27 화면 점검)
    ? lastLog.date === todayStr
      ? t('오늘 {dayName}에서 {totalSets}세트를 했어요. 다음은 {name} 차례예요.', { dayName: lastLog.dayName, totalSets: lastLog.totalSets, name: day.name })
      : t('{n}/{n2} {dayName}에서 {totalSets}세트를 했어요. 오늘은 {name} 차례예요.', { n: Number(lastLog.date.slice(5, 7)), n2: Number(lastLog.date.slice(8, 10)), dayName: lastLog.dayName, totalSets: lastLog.totalSets, name: day.name })
    : (() => {
      const first = day.ids.map((id) => exById(id)).find(Boolean);
      const rx = first ? prescription(first, (profile?.level ?? 2) as 1 | 2 | 3) : null;
      return rx
        ? t('오늘은 {name}입니다. 첫 종목 {n}{eun} {rxText} — 세트마다 {rir}회쯤 여유가 남는 무게로 시작하세요.', { name: day.name, n: first!.n, eun: eunNeunOf(first!.n), rxText: rxText(rx), rir: rx.rir })
        : t('오늘은 {name}입니다.', { name: day.name });
    })();

  // 오늘 할 일 — 운동 한 줄 + 식단 · 체중 (한 일은 흰 체크, 지금 할 것 하나만 빨강)
  const lv = (profile?.level ?? 2) as 1 | 2 | 3;
  const daySets = day.ids.reduce((a, id) => { const e = exById(id); return a + (e ? prescription(e, lv).sets : 0); }, 0);
  // 예전 '세트 × 2.4분'은 루틴 카드 · 하루 화면 · 운동 탭과 달랐다(12/22) — 한 곳(sessionMinutes)에서 센다
  const dayMin = sessionMinutes(exByIds(day.ids), lv, restPrefs);
  const workoutDone = todaySets > 0;
  const doneName = logs.find((l) => l.date === todayStr && l.totalSets > 0)?.dayName;
  const lastW = weights.reduce<(typeof weights)[number] | null>((a, w) => (!a || w.date > a.date ? w : a), null);
  // 내 몸 카드와 같은 판정(12/21 검수 S3-1)
  const weighed = weighedThisWeek(weights);
  const doneCount = (workoutDone ? 1 : 0) + (weighed ? 1 : 0);
  const stats = calcBodyStats(profile, weights, project);
  const weekday = fmtDate(new Date(), { weekday: 'long' });
  const picked = pickGuide(guides, `${day.name} ${day.focus}`);
  const guide = picked?.guide;
  const dateLine = fmtDate(new Date(), { month: 'long', day: 'numeric' });
  // 감량 방식이면 유산소 한 줄(2026-12-05) — 체크 칸 수(2)는 그대로, 보러 가는 줄
  const cRec = cardioRec(profile, project);
  const cardioToday = logs.filter((l) => l.date === todayStr && l.dayIdx === CARDIO_DAY_IDX)
    .reduce((a, l) => a + l.durationSec, 0);

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <View style={s.titleBox}>
          <Text style={s.date}>{dateLine}</Text>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} accessibilityRole="header">
            {workoutDone ? t('{weekday}, 오늘 운동 끝', { weekday }) : `${weekday}, ${tr(day.name)}`}
          </Text>
        </View>
        {/* 의견 · 오류 보내기 — 누구나 홈에서 바로(12/23, 예전엔 '내 몸' 탭 위에 있었다) */}
        <PressableScale hitSlop={8} style={s.fbBtn} onPress={() => router.push('/profile/feedback?from=home' as never)}
          accessibilityRole="button" accessibilityLabel={t('의견 · 오류 보내기')}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.mid} />
          <Text style={s.fbTxt}>의견</Text>
        </PressableScale>
        <ThemeToggle />
      </View>

      <ScrollView ref={scrollRef} style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false}>
        <HomeHero avatarW={Math.round(Math.min(168, (Math.min(width, 480) - 40) * 0.44))} />
        <RemeasureNote />
        <WaitlistNote />
        <InviteCard />

        {logs.length === 0 ? <FirstWorkoutTip /> : null}

        {/* 오늘 할 일 */}
        <GuideBox id="home-today" style={s.sheet} onY={(y) => { todayY.current = y; }}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle} accessibilityRole="header">오늘 할 일</Text>
            <Text style={s.sheetMeta}><Text style={s.sheetNum}>{doneCount}</Text> / 2 완료</Text>
          </View>
          {/* 운동 칸 — 썸네일 · 이름 · 버튼, 그 아래에 몇 일차 · 부위를 같은 칸 안에 둔다(칸 밖에 떠 있던 한 줄, 11/27 배치 점검) */}
          <View style={s.mainBox}>
            <View style={s.mainRow}>
              <PressableScale onPress={() => router.push(`/exercise/${day.ids[0]}`)} accessibilityLabel={t('첫 종목 자세 보기')}>
                <ExerciseMedia exId={day.ids[0]} rounded={13} style={s.mainThumb} dim={0.2} />
                {workoutDone ? (
                  <View style={[s.tick, s.tickOn, s.thumbTick]}>
                    <Ionicons name="checkmark" size={13} color={colors.bg} />
                  </View>
                ) : null}
              </PressableScale>
              <View style={s.mainTxt}>
                {/* 끝낸 날은 '오늘 한 운동'을 보여 준다 — 예전엔 다음 날 루틴 이름 아래에 '오늘 3세트 완료'가 붙어 무엇을 끝냈는지 헷갈렸다 */}
                <Text style={s.mainName} numberOfLines={2}>{workoutDone && doneName && !dayPicked ? doneName : day.name}</Text>
                <Text style={s.mainSub} numberOfLines={3}>
                  {workoutDone && !dayPicked ? t('오늘 {todaySets}세트 완료', { todaySets }) : t('{length}종목 {daySets}세트 · 약 {dayMin}분', { length: day.ids.length, daySets, dayMin })}
                </Text>
              </View>
              <PressableScale
                style={[s.go, workoutDone && s.goDone]}
                onPress={() => startSession(dayIdx)}
                accessibilityLabel={workoutDone ? t('다음 운동 {name} 미리 하기', { name: day.name }) : t('{name} 운동 시작', { name: day.name })}
              >
                {workoutDone ? null : <Ionicons name="play" size={15} color={colors.onRed} />}
                <Text style={[s.goTxt, workoutDone && s.goDoneTxt]}>{workoutDone ? '다음 운동' : '시작'}</Text>
              </PressableScale>
            </View>
            <View style={s.focusRow}>
              <Text style={s.focus} numberOfLines={1}>
                {workoutDone && !dayPicked ? t('다음 차례 · {name} · {focus}', { name: day.name, focus: day.focus }) : t('{v}일차 / {length}일 · {focus}', { v: dayIdx + 1, length: plan.days.length, focus: day.focus })}
              </Text>
              {plan.days.length > 1 ? (
                <PressableScale haptic="select" style={s.otherDay} hitSlop={6} onPress={() => setChoosing((v) => !v)}
                  accessibilityRole="button" accessibilityState={{ expanded: choosing }} accessibilityLabel={t('다른 날 하기')}>
                  <Text style={s.otherDayTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>다른 날 하기</Text>
                  <Ionicons name={choosing ? 'chevron-up' : 'chevron-down'} size={13} color={colors.ink} />
                </PressableScale>
              ) : null}
            </View>
            {choosing ? (
              <>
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
          </View>

          {/* 체크되는 일(운동 · 체중)을 먼저, 식단은 체크가 아니라 보러 가는 줄이라 아이콘으로 구분한다 — '2 / 2 완료'인데 빈 동그라미가 남던 문제 */}
          <TodayRow done={weighed} title="체중 기록" onPress={() => router.push('/tabs/my?weigh=1')}
            sub={lastW ? t('최근 {kg}kg · {m}월 {d}일', { kg: lastW.kg, m: Number(lastW.date.slice(5, 7)), d: Number(lastW.date.slice(8, 10)) }) : '기록하면 지금 몸이 바로 바뀌어요'} />
          <View style={s.sep} />
          {cRec ? (
            <>
              <TodayRow icon={cardioToday > 0 ? 'checkmark-circle' : 'walk-outline'} title={t('유산소 · {name}', { name: cRec.routine.name })}
                onPress={() => router.push(`/routine/cardio/${cRec.routine.id}`)}
                sub={cardioToday > 0 ? t('오늘 {v}분 완료', { v: Math.max(1, Math.round(cardioToday / 60)) }) : t('내 감량 계획엔 {perWeek} · 근력 운동 뒤나 쉬는 날에', { perWeek: cRec.perWeek })} />
              <View style={s.sep} />
            </>
          ) : null}
          <TodayRow icon="restaurant-outline" title="오늘 식단" onPress={() => router.push('/tabs/diet')}
            sub={stats ? t('하루 {n}kcal · 단백질 {protein}g', { n: stats.kcal.toLocaleString(), protein: stats.protein }) : '끼니별 식단 보기'} />
        </GuideBox>

        {/* 테스터 카드는 '오늘 할 일' 아래 — 위에 있으면 360dp 폰에서 '시작' 버튼이 탭 바 뒤로 밀린다(12/24 에뮬레이터).
            의견 보내기는 위 머리줄의 '의견' 버튼으로도 늘 열린다 */}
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
              <Text style={s.weekV} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('{weekDone} / {weekGoal}일', { weekDone, weekGoal })}</Text>
            </View>
            <View style={s.streakRow}>
              {DOW.map((d, i) => (
                <View key={i} style={[s.streakCell, streak[i] && s.streakOn, !streak[i] && i === todayDow && s.streakToday]}>
                  <Text style={[s.streakDay, streak[i] && s.streakDayOn, !streak[i] && i === todayDow && s.streakDayToday]}>{d}</Text>
                </View>
              ))}
            </View>
          </View>
          <Text style={s.weekNote}>{t('{weekSets}세트{v}{v2} · 기록 보기 ›', { weekSets, v: streakDays > 1 ? t(' · {streakDays}일 연속', { streakDays }) : '', v2: weekDone >= weekGoal ? ' · 이번 주 목표 달성' : '' })}</Text>
        </PressableScale>

        {/* 오늘의 팁 — 유료 'AI 코치' 와 이름을 겹치지 않는다 */}
        <View style={s.card}>
          <Text style={s.sectionLabel}>오늘의 팁</Text>
          <Text style={s.commentTxt}>{comment}</Text>
        </View>

        {/* 오늘의 가이드 — 게시한 VO 운동 꿀팁 릴스 한 편, 오늘 부위에 맞춰 날마다 바뀐다(11/28 라이브러리 자리를 바꿈).
            부위별 운동 정리(옛 라이브러리)는 운동 탭 아래로 옮겼다 */}
        {guide ? (
          <>
            <View style={s.secRow}>
              <Text style={s.secTitle}>오늘의 가이드</Text>
              <PressableScale onPress={() => router.push('/library/guides')} accessibilityRole="button"
                accessibilityLabel={t('가이드 영상 전체 보기')} hitSlop={14}>
                <Text style={s.secMore}>전체 보기 ›</Text>
              </PressableScale>
            </View>
            <GuideCard guide={guide} onPress={() => openGuide(guide)}
              kicker={!picked?.part ? undefined
                : guide.sec ? t('{part} 날 추천 · {secLabel}', { part: picked.part, secLabel: secLabel(guide.sec) })
                  : t('{part} 날 추천', { part: picked.part })} />
          </>
        ) : null}
      </ScrollView>
      <TabFade />
      {/* 안내 전에 '오늘 할 일'이 위쪽에 오게 내린다 — 3D 몸 · 카드 아래라 작은 폰에선 화면 밖이었다(12/16) */}
      <HomeGuide reveal={() => scrollRef.current?.scrollTo({ y: Math.max(0, todayY.current - 110), animated: false })} />
    </SafeAreaView>
  );
}

/** 안내 대상 상자 — 첫 진입 가이드가 이 자리를 밝힌다 */
function GuideBox({ id, style, onY, children }: { id: string; style: StyleProp<ViewStyle>; onY?: (y: number) => void; children: ReactNode }) {
  const g = useGuideTarget(id);
  return (
    <View ref={g.ref} onLayout={(e) => { onY?.(e.nativeEvent.layout.y); g.onLayout(); }} style={style} collapsable={false}>
      {children}
    </View>
  );
}

/** 홈 첫 진입 — 3단계 겹 안내(오늘 할 일 · 식단 탭 · 코치 탭), 이 기기에서 한 번 */
function HomeGuide({ reveal }: { reveal: () => void }) {
  const due = useGuideDue('home');
  const ready = useGuideStore((st) => !!st.targets['home-today'] && !!st.targets['tab-diet'] && !!st.targets['tab-coach']);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!due || !ready) return;
    // 화면이 다 그려지고 3D 가 자리 잡은 뒤에 — 대상을 화면 위쪽으로 내리고, 자리를 다시 잰 다음 띄운다
    let tm2: ReturnType<typeof setTimeout> | undefined;
    const tm = setTimeout(() => {
      reveal();
      tm2 = setTimeout(() => {
        remeasureGuide('home-today');
        setShow(true);
      }, 250);
    }, 900);
    return () => {
      clearTimeout(tm);
      if (tm2) clearTimeout(tm2);
    };
    // reveal 은 렌더마다 새로 만들어진다 — 의존에 넣으면 타이머가 계속 다시 걸린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, ready]);
  if (!show || !due) return null;
  return (
    <CoachMarks
      steps={[
        // 카드 테두리에 딱 맞게 — s.sheet 의 모서리(28), 바깥 여백 0(12/21 실기기: 테두리가 카드 밖에 뜨고 모서리가 안 맞던 것)
        { target: 'home-today', title: '오늘 운동은 여기서 시작해요', body: "'시작'을 누르면 자세 영상과 함께 세트를 하나씩 안내해요.", radius: 28, pad: 0 },
        { target: 'tab-diet', title: '먹은 것을 남기면 남은 칼로리를 계산해요', body: '하루 목표와 끼니별 예시도 여기 있어요.' },
        { target: 'tab-coach', title: '내 기록을 읽고 답하는 코치예요', body: '무엇을 물어보면 좋은지 활용법도 있어요.' },
      ]}
      onDone={() => { setShow(false); markGuide('home'); }}
      onSkip={() => { setShow(false); skipGuides('home'); }}
    />
  );
}

/** 첫 기록 전까지 — 무엇부터 할지 한 줄 */
function FirstWorkoutTip() {
  const due = useGuideDue('firstWorkout');
  if (!due) return null;
  return <OnceTip text="첫 운동을 시작해 볼까요? 아래 '시작'을 누르면 바로 시작해요." onClose={() => markGuide('firstWorkout')} />;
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
        <Text style={s.todaySub} numberOfLines={1}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fbBtn: { minHeight: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 5, marginRight: 8 },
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
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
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
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginBottom: 10 },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sheetMeta: { fontSize: 13, color: colors.mid },
  sheetNum: { fontFamily: FONT.num, fontSize: 18, color: colors.ink },
  mainBox: {
    paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10, marginBottom: 4,
    borderRadius: 20, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
  },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  thumbTick: { position: 'absolute', right: -6, bottom: -6, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.panel2 },
  mainThumb: { width: 52, height: 52 },
  mainTxt: { flex: 1, minWidth: 0 },
  mainName: { fontSize: 17, fontWeight: '700', color: colors.ink },
  mainSub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  go: {
    height: 48, paddingHorizontal: 18, borderRadius: 24, backgroundColor: colors.red,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  goTxt: { fontSize: 15, fontWeight: '700', color: colors.onRed },
  goDone: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line2 },
  goDoneTxt: { color: colors.ink },
  // 몇 일차 · 부위 줄 + '다른 날 하기' — 버튼은 글자로 써 둔다(아이콘만 있으면 못 찾는다)
  focusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 6, minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line },
  focus: { flex: 1, minWidth: 0, fontSize: 12, color: colors.mid },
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
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 8 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  weekBox: { minWidth: 62 },
  weekK: { fontSize: 12, fontWeight: '600', color: colors.muted },
  weekV: { fontFamily: FONT.num, fontSize: 20, color: colors.ink, marginTop: 1 },
  weekNote: { fontSize: 12, color: colors.mid, marginTop: 10 },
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
  commentTxt: { fontSize: 14, color: colors.mid, lineHeight: 22 },

  secRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'baseline', marginBottom: 12, marginTop: 6,
  },
  secTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  secMeta: { fontSize: 11, color: colors.muted },
  secMore: { fontSize: 13, fontWeight: '600', color: colors.mid },
}));
