/**
 * AI 코치 — 전용 화면.
 *
 * MY 탭 안에 있던 채팅을 분리했다. 페이지 스크롤 안의 채팅은 대화가 길어질수록
 * 로그아웃 버튼을 밀어내고, iOS 에서는 맨 아래 입력창이 키보드 뒤로 숨었다.
 * 여기서는 inverted FlatList + KeyboardAvoidingView 로 메신저처럼 동작한다.
 * 안드로이드는 edge-to-edge 라 창이 줄지 않아, 키보드 높이만큼 직접 띄운다(useKeyboardInset).
 */
import { ScreenTip } from '../../src/components/ScreenTip';
import { useGuideSpots } from '../../src/stores/guideStore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions,
  View, TextInput, StyleSheet, FlatList,
  Keyboard, KeyboardAvoidingView, Platform, ActivityIndicator, AppState,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useToday } from '../../src/hooks/useToday';
import { dayIdsNow, daySetsNow, todayDayNow } from '../../src/hooks/useTodayDay';
import { doneToday } from '../../src/utils/stats';
import { phaseLabel } from '../../src/utils/phaseLabel';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar } from '../../src/components/ui';
import { ProLock } from '../../src/components/ProLock';
import { MealCard, WarningCard } from '../../src/components/CoachCards';
import { CoachMealLog } from '../../src/components/CoachMealLog';
import { CoachNext } from '../../src/components/CoachNext';
import { CoachHeard } from '../../src/components/CoachHeard';
import { CoachEdit } from '../../src/components/CoachEdit';
import { volumeNow } from '../../src/services/volumeNow';
import { weekVolume } from '../../src/utils/volume';
import { clearDraft, useCoachDraft } from '../../src/stores/coachDraftStore';
import { ownWords, type MealsAsk } from '../../src/utils/mealsAsk';
import { noteTalk } from '../../src/services/coachTalkNow';
import { answerHere } from '../../src/services/coachAnswer';
import { heardAt, hearReply } from '../../src/services/coachDo';
import { openAsk } from '../../src/stores/coachAskStore';
import { askedRoutine } from '../../src/utils/coachHearPlan';
import { CoachText } from '../../src/components/CoachText';
import { reportAiReply, REPORT_REASONS } from '../../src/services/aiReport';
import { openWithShot } from '../../src/services/feedbackShot';
import { showAlert } from '../../src/utils/alert';
import { CoachThinking } from '../../src/components/CoachThinking';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { CoachTune } from '../../src/components/CoachTune';
import { alarmFirst, saidBefore, saidUntil, tuneAsk } from '../../src/utils/coachAsk';
import { hasAiConsent } from '../../src/services/aiConsent';
import { coachToday } from '../../src/utils/coachToday';
import { careDay, fitCtx, todayOf } from '../../src/utils/todayFit';
import { useAuthStore } from '../../src/stores/authStore';
import { coachHelloOn, setCoachHello } from '../../src/stores/coachHello';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { useKeyboardInset, useKeyboardOpen } from '../../src/hooks/useKeyboardInset';
import { useTabSpace } from '../../src/components/TabBar';
import { LEVEL_LABEL, PART_LABEL, exById } from '../../src/data/exercises';
import { cardioById } from '../../src/data/cardio';
import { calcBodyStats, FOOD_LABEL, goalLabel } from '../../src/utils/body';
import { coachKey, setsByPart, shownParts } from '../../src/utils/stats';
import { PT_HARD, ptOf } from '../../src/utils/pt';
import {
  askCoach, AIUnavailable, AiConsentDeclined, SubscriptionRequired, QuotaExceeded, CoachQuota, CoachMessage, newCoachReqId,
} from '../../src/services/aiService';
import { PressableScale, haptic } from '../../src/ui';
import { getLang, t, tr } from '../../src/i18n';
import { careAfter, careKind, careReply, helpLine } from '../../src/utils/coachCare';
import { coachChips } from '../../src/utils/coachChips';
import { askLonger, keepShort, loadDietPref, setDietPref, useDietPref } from '../../src/services/coachDiet';
import { projectNow } from '../../src/components/body/progress';
import { localDate } from '../../src/services/workoutService';

/** 대화 한 줄 — pending 은 답을 기다리는 자리(저장하지 않는다) */
type Row = CoachMessage & { pending?: boolean };

const WELCOME: CoachMessage = {
  role: 'assistant',
  content: '안녕하세요, AI 코치예요.\n내 운동 · 체중 기록을 읽고 밀리터리프렌즈의 운동 기준으로 답해요.\n편하게 물어보세요.',
};

/** 머리말 글자 버튼(활용법 · 말투 · 기억 · 지우기) — 높이 18dp 글자라 위아래로 넓힌다. 옆은 간격(16)의 반까지만: 겹치면 '기억'을 누르다 '지우기'가 눌린다 */
const TOP_SLOP = { top: 15, bottom: 15, left: 8, right: 8 };

export default function CoachScreen() {
  const mode = useThemeMode();
  const guideSpot = useGuideSpots();
  const router = useRouter();
  const tabSpace = useTabSpace();
  const kbOpen = useKeyboardOpen();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const uid = useAuthStore((s) => s.user?.uid);
  const profile = useAppStore((s) => s.profile);
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const weights = useAppStore((s) => s.weights);
  // 진행 중인 내 변화 프로젝트가 있으면 칼로리 · 단백질은 지금 단계 값(엔진)
  const bodyProject = useAppStore((s) => s.project);
  // 빠른 질문을 고를 때만 본다 — 코치에게 보내지 않는다(식단 기록 보기를 켰으면 서버가 직접 읽는다)
  const meals = useAppStore((s) => s.meals);
  const checkins = useAppStore((s) => s.checkins);
  const chat = useAppStore((s) => s.chat);
  const chatBusy = useAppStore((s) => s.chatBusy);
  const restPrefs = useRestPrefs();
  const addChat = useAppStore((s) => s.addChat);
  const setChatBusy = useAppStore((s) => s.setChatBusy);
  const clearChat = useAppStore((s) => s.clearChat);
  const { can, plan: subPlan } = useEntitlement();
  const canCoach = can('ai_coach');

  const [input, setInput] = useState('');
  // 활용법 화면의 예시 질문 — 입력칸에 채우기만 한다(보내는 건 사용자)
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  useEffect(() => {
    if (typeof ask === 'string' && ask.trim()) {
      setInput(t(ask).slice(0, 1000));
      router.setParams({ ask: undefined } as never);
    }
  }, [ask, router]);
  // 식단 탭이 적어 준 글 — 쓰던 말이 있으면 지우지 않고 그 위에 붙인다. 보내는 것은 회원이다
  const draft = useCoachDraft();
  const given = useRef<MealsAsk | null>(null);
  const inLines = input.split('\n').length;
  /** 웹에서만 쓴다 — 접히는 줄까지 어림한 줄 수(한글 · 한자는 두 칸으로) */
  const inRows = Platform.OS === 'web' ? input.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.replace(/[^\x00-\x7f]/g, '00').length / Math.max(16, (Dimensions.get('window').width - 128) / 8.8))), 0) : 0;
  useEffect(() => {
    if (!draft.ask) return;
    if (draft.uid === uid) {
      const { text } = draft.ask;
      const was = given.current?.text;
      given.current = draft.ask;
      setInput((cur) => { const mine = (was && cur.startsWith(was) ? cur.slice(was.length) : cur).trim(); return (mine ? `${text}\n${mine}` : text).slice(0, 1000); });
    }
    clearDraft();
  }, [draft, uid]);
  // 남은 코치 대화 횟수 — 서버가 응답에 실어 준다. 실제 차단도 서버가 한다.
  // 받은 날(한국 날짜)을 같이 둔다 — 밤에 다 쓰고 앱을 켜 둔 채 다음 날 돌아오면 잠긴 채였다(12/21 코치 검수 S2-1). 날이 바뀌면 서버 판단에 맡긴다
  // 기기에 남긴다(appStore.coachQuota, 12/21 코치 흐름 S3) — 앱을 다시 켜도 다 쓴 날이면 입력칸이 잠겨 보인다. 값은 늘 서버가 준 것
  const quotaState = useAppStore((s) => s.coachQuota);
  const setQuotaState = useAppStore((s) => s.setCoachQuota);
  const kstDay = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  // 받은 요금제도 같이 — 프리미엄 한도를 다 쓰고 맥스로 올리면 자정까지 잠겨 있던 것(12/22 독립 검수 S2-1)
  const setQuota = (q: CoachQuota | null) => setQuotaState(q ? { q, day: kstDay(), plan: subPlan } : null);
  const quota = quotaState && quotaState.day === kstDay() && (!quotaState.plan || quotaState.plan === subPlan) ? quotaState.q : null;
  const coachEmpty = !!quota && !quota.unlimited && quota.remaining <= 0;

  // 건강 앱에서 가져온 체중은 AI(외부 회사)에 보내는 계산에 넣지 않는다 — Apple 5.1.3 · Health Connect 정책(12/14)
  const aiWeights = useMemo(() => weights.filter((w) => w.src !== 'health'), [weights]);

  // 처음 화면의 빠른 질문 — 누르면 바로 보낸다. 기기에 있는 상태(오늘 운동 · 오늘 먹은 것 · 체크인 날)만 보고 고른다(12/21, utils/coachChips.ts).
  // 서버를 읽지 않는다. 시각 · 날짜가 바뀌는 것은 탭에 들어올 때 · 앱에 돌아올 때 · 자정에 다시 본다(seenAt)
  const dietPref = useDietPref(uid);
  useEffect(() => { void loadDietPref(uid); }, [uid]);
  const [seenAt, setSeenAt] = useState(() => Date.now());
  const day = useToday();
  useFocusEffect(useCallback(() => {
    setSeenAt(Date.now());
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setSeenAt(Date.now()); });
    return () => sub.remove();
  }, [day]));
  const quick = useMemo(() => {
    const now = new Date(seenAt);
    const today = localDate(now);
    const eatenToday = meals.filter((m) => m.date === today && m.userId === uid);
    const st = calcBodyStats(profile, aiWeights, bodyProject);
    // 체크인 날 — 홈 카드와 같은 계산(progress.ts). 멈춘 프로젝트 · 기간이 끝난 프로젝트는 보지 않는다
    const proj = bodyProject && bodyProject.status === 'active' ? projectNow(bodyProject, checkins, aiWeights, seenAt) : null;
    return coachChips({
      // 유산소만 한 날은 아직 끝낸 것이 아니다 — 오늘 탭은 '풀데이 시작'인데 코치는 '오늘 운동 기록 어땠어?'를 내밀었다(12/28)
      workoutDone: doneToday(logs),
      mealCount: eatenToday.length,
      eaten: eatenToday.reduce((a, m) => a + m.kcal, 0),
      target: st ? Number(st.kcal) : null,
      hour: now.getHours(),
      checkinDueIn: proj && !proj.ended ? proj.dueIn : null,
      // 식단 기록 보기를 켠 회원만 — 지난 7일 가운데 기록한 날
      dietDays: dietPref === 'yes' ? new Set(meals.filter((m) => m.userId === uid && m.date < today && m.date >= localDate(new Date(seenAt - 7 * 86_400_000))).map((m) => m.date)).size : 0,
    });
  }, [seenAt, meals, uid, profile, aiWeights, bodyProject, checkins, logs, dietPref]);
  const context = useCallback((): string => {
    const st = calcBodyStats(profile, aiWeights, bodyProject);
    const vol = setsByPart(logs, { weekOnly: true });
    const day = plan?.days[todayDayNow().idx];
    const planTxt = plan
      ? plan.days.map((d) => `${d.name}: ${d.ids.map((id) => exById(id)?.n ?? '').join(', ')}`).join(' / ')
      : '없음';
    const logTxt = logs.length
      ? logs.slice(0, 3).map((l) => (ptOf(l) ? `${l.date} ${l.dayName}(${t(PT_HARD.find((x) => x.value === ptOf(l)?.hard)?.label ?? '')})` : t('{date} {dayName} {totalSets}세트', { date: l.date, dayName: l.dayName, totalSets: l.totalSets }))).join('; ')
      : '기록 없음';
    const body = st
      ? t('BMI {bmi} ({bodyType}), 계산 체중 {weightUsed}kg, 유지 칼로리 {tdee}kcal, ', { bmi: st.bmi, bodyType: st.bodyType, weightUsed: st.weightUsed, tdee: st.tdee })
        + t('하루 목표 {n}kcal (유지 {v} {v2}), 단백질 {protein}g · 탄수 {carb}g · 지방 {fat}g', { n: st.kcal, v: st.kcal - st.tdee >= 0 ? '+' : '−', v2: Math.abs(st.kcal - st.tdee), protein: st.protein, carb: st.carb, fat: st.fat })
      + (st.kcalSet.own ? t(' · 이 하루 목표는 회원이 직접 정한 것(앱 계산 {n}kcal)', { n: st.kcalSet.auto }) : '')
      : '신체 정보 없음';
    return [
      t('사용자: {v} {v2}세, {v3}cm/{v4}kg, {body}', { v: profile?.sex === 'male' ? '남' : '여', v2: profile?.age ?? '-', v3: profile?.height ?? '-', v4: profile?.weight ?? '-', body }),
      t('목표: {v}', { v: profile ? goalLabel(profile, useAppStore.getState().project) : '-' }),
      ...(profile ? [t('환경: {v}, 주 {days}회, 경력 {LEVEL_LABEL}, ', { v: profile.env === 'home' ? '집(홈트)' : '헬스장', days: profile.days, LEVEL_LABEL: LEVEL_LABEL[profile.level] })
        + t('식사 {FOOD_LABEL}, 알레르기 · 못 먹는 음식 {v}', { FOOD_LABEL: FOOD_LABEL[profile.food], v: profile.allergy?.trim() || '없음' })] : []),
      t('현재 플랜: {planTxt}', { planTxt }),
      // 오늘 할 데이 — "어깨가 아픈데 오늘 가슴?" 에 오늘이 등 데이라는 걸 답에 쓰게(검수 4)
      ...(day ? [t('오늘 할 데이: {v} ({length}종목)', { v: day.name, length: dayIdsNow().length })] : []),
      t('최근 기록: {logTxt}', { logTxt }),
      t('이번 주 부위별 세트: {join}', { join: shownParts(vol).map((p) => `${PART_LABEL[p]} ${vol[p]}`).join(', ') }),
      // 내 변화 프로젝트 요약 한 단락 — 숫자는 엔진 값(서버 프롬프트 규칙: 바꾸거나 새로 만들지 않는다)
      ...(bodyProject && bodyProject.status === 'active'
        ? [t('내 변화 프로젝트: {name}({months}개월, {slice} 시작). ', { name: bodyProject.name, months: bodyProject.months, slice: bodyProject.startedAt.slice(0, 10) })
          + t('목표 {name} 체지방 {bfPct}%, 예상 끝 체중 {v}kg. ', { name: bodyProject.goal.name, bfPct: Math.round(bodyProject.goal.bfPct), v: Math.round(bodyProject.end.weightKg * 10) / 10 })
          + t('단계: {join}.', { join: bodyProject.phases.map((x) => t('{from}~{to}개월 {v}', { from: x.from, to: x.to, v: phaseLabel(x.phase, bodyProject.strategy, '유지') })).join(', ') })]
        : []),
    ].join('\n');
  }, [profile, aiWeights, logs, plan, bodyProject]);

  // 식단 기록 보기 — 서버가 물을 때라고 알려 준 답 뒤에만 카드가 뜬다. 앱을 다시 켜면 다음 답 때 다시 묻는다(고르기 전까지)
  const [askDiet, setAskDiet] = useState<'first' | 'longer' | null>(null);
  /** 카드가 떠 있어 아직 고르지 않았나 — 빠르게 두 번 누르면 같은 말이 두 줄 생겼다(12/29) */
  const dietOpen = useRef(false);
  function pickDiet(v: 'yes' | 'no') {
    if (!dietOpen.current) return;
    dietOpen.current = false;
    const longer = askDiet === 'longer';
    setAskDiet(null);
    if (longer && v === 'no') { void keepShort(uid); return; }
    void setDietPref(uid, v);
    addChat({
      role: 'assistant', notice: true,
      content: v === 'yes'
        ? longer ? '이제 지난 4주 식단까지 보고 답할게요. "한 달 동안 식단 어땠어?"처럼 물어보세요.' : '이제 식단 기록도 보고 답할게요. "이번 주 식단 어땠어?"처럼 물어보세요. 내 몸 › 설정에서 언제든 끌 수 있어요.'
        : '식단 기록은 보지 않을게요. 내 몸 › 설정에서 언제든 켤 수 있어요.',
    });
  }

  /** 오늘 할 종목 · 휴식 · 남은 시간 — 코치 답이 앱과 어긋나지 않게(12/25). 아픈 곳은 넣지 않는다(utils/coachToday.ts) */
  const todayState = (history: readonly CoachMessage[]) => {
    const q = history[history.length - 1];
    const now = useAppStore.getState();
    return coachToday({
      ids: dayIdsNow(),
      today: todayOf(now.care, careDay()), ctx: fitCtx(now.profile, restPrefs, daySetsNow()), session: now.session, now: Date.now(),
      name: (id) => tr(exById(id)?.n ?? ''),
      done: doneToday(now.logs),
      // 답 아래에 뜰 버튼의 결과도 같이 — 코치가 다른 종목 · 휴식을 말하지 않게(utils/tunePlan)
      ask: q?.role === 'user' ? tuneAsk(q.content, q.at ?? Date.now(), saidBefore(history)) : null,
    });
  };

  // 답을 못 받은 이유(이번 화면에서) — 다시 보내기 줄에 쓴다. 앱을 다시 켜면 없다(그때는 일반 문구)
  const [failWhy, setFailWhy] = useState<string | null>(null);

  /**
   * 보내기 잠금(12/21 코치 흐름 S1) — chatBusy 는 다시 그린 뒤에야 바뀌어, 같은 순간 두 번 누르면 둘 다 통과해
   * 같은 질문이 두 번 가고 2회 깎였다. ref 는 바로 바뀐다(9c1a108 '저장하고 끝내기' 잠금과 같은 방식).
   */
  const sendLock = useRef(false);
  /** 요청 id 가 없던 옛 질문(업데이트 전 대화)을 다시 보낼 때 쓴 id — 거듭 '다시 보내기' 해도 같은 id */
  const orphanReq = useRef<{ content: string; id: string } | null>(null);

  async function send(preset?: string) {
    const text = (preset ?? input).trim();
    if (!text || chatBusy || sendLock.current) return;
    // 위기 · 섭식 · 약 · 알레르기 반응 · 더위 — AI 없이 정해 둔 안내(12/25, utils/coachCare.ts). 서버도 같은 것을 보지만
    // 무료 회원 · 한도를 다 쓴 날 · 오프라인이면 서버까지 못 간다. 구독 화면을 띄우지 않고 여기서 바로 답한다
    const care = careKind(text);
    // 알레르기 반응은 서버가 그 음식을 기억해 둔다 — 보낼 수 있을 때는 서버로
    if (care && !(care === 'reaction' && canCoach && !coachEmpty)) {
      if (!preset) setInput('');
      const s = careReply(care, getLang());
      // 이 말은 answerHere 까지 가지 않는다 — 여기서 때를 적어야 대화를 지운 뒤에도 2D 코치가 먼저 말을 걸지 않는다(12/29)
      noteTalk(text, Date.now());
      addChat({ role: 'user', content: text });
      addChat({ role: 'assistant', content: s.text, meal: null, warning: s.warning, cheer: null, next: null });
      return;
    }
    if (!canCoach) {
      router.push('/subscribe?f=ai_coach');
      return;
    }
    if (coachEmpty) return;
    sendLock.current = true;
    try {
      if (!preset) setInput('');
      // 질문마다 새 요청 id — 질문 말풍선에 같이 두어 앱을 껐다 켠 뒤의 '다시 보내기'도 같은 id 를 쓴다(12/21 S2)
      const reqId = newCoachReqId();
      // 식단 · 운동 이야기는 수첩에 적어 둔다. "반영해줘" · "푸시업 추가해줘" 는 앱이 바로 받아 코치 창을 연다(services/coachAnswer.ts)
      const at = Date.now();
      // 식단 탭에서 옮겨 온 끼니는 이미 담은 것이다 — 회원이 덧붙인 말만 새로 듣는다
      const here = answerHere(text, at, chat, ownWords(text, given.current));
      if (here) {
        addChat({ role: 'user', content: text, at, notice: true });
        addChat({ role: 'assistant', content: here.say, notice: true });
        if (here.view) { Keyboard.dismiss(); openAsk(here.view); }
        return;
      }
      addChat({ role: 'user', content: text, reqId, at });
      await askNow(text, [...chat, { role: 'user', content: text, reqId, at }], preset, reqId);
    } finally {
      sendLock.current = false;
    }
  }

  /**
   * 답을 못 받은 마지막 질문을 다시 보낸다(12/21 7회차 A · U7) — 같은 질문 말풍선을 또 쌓지 않는다.
   * 예전엔 실패하면 '오류가 발생했습니다' 말풍선만 대화에 남고(다음 질문 때 AI 에게도 그 말이 갔다) 질문을 다시 쳐야 했다.
   */
  async function resend() {
    const last = chat[chat.length - 1];
    if (!last || last.role !== 'user' || chatBusy || coachEmpty || sendLock.current) return;
    if (!canCoach) {
      router.push('/subscribe?f=ai_coach');
      return;
    }
    sendLock.current = true;
    try {
      // 실패한 그 요청의 id 그대로 — 서버가 이미 답을 만들었으면 한도를 쓰지 않고 그 답을 준다
      let reqId = last.reqId;
      if (!reqId) {
        if (orphanReq.current?.content !== last.content) orphanReq.current = { content: last.content, id: newCoachReqId() };
        reqId = orphanReq.current.id;
      }
      await askNow(last.content, chat, last.content, reqId);
    } finally {
      sendLock.current = false;
    }
  }

  /** 대화 지우기 — 되돌릴 수 없으니 묻는다(12/21 코치 흐름 S2, 기억 화면 '모두 지우기'와 같은 꼴) */
  function confirmClear() {
    showAlert('대화를 지울까요?', '이 기기의 코치 대화가 모두 지워지고 되돌릴 수 없어요. 코치가 기억하는 것은 그대로예요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => clearChat() },
    ]);
  }

  /** 머리줄 ⋯ — 말투 · 기억(12/14, 대화에서 말한 아픈 곳 · 시간 · 못 먹는 음식) · 대화 지우기 */
  function openMenu() {
    showAlert('코치 설정', undefined, [
      { text: '코치 말투', onPress: () => router.push('/profile/coach-tone' as never) },
      { text: '코치가 기억하는 것', onPress: () => router.push('/profile/coach-memory') },
      { text: coachHelloOn() ? '먼저 말 걸지 않기' : '코치가 먼저 말 걸기', onPress: () => setCoachHello(!coachHelloOn()) },
      // 답을 기다리는 중에는 숨긴다 — 그때 지우면 질문은 사라지고 늦게 온 답만 홀로 남았다
      ...(chat.length && !chatBusy ? [{ text: '대화 지우기', style: 'destructive' as const, onPress: confirmClear }] : []),
      { text: '닫기', style: 'cancel' },
    ]);
  }

  async function askNow(text: string, history: CoachMessage[], preset?: string, reqId?: string) {
    // 보낸 계정 — 답을 기다리는 사이 로그아웃 · 계정 삭제 · 계정 바꾸기가 되면 늦게 온 답을 버린다(다음 계정 대화에 남던 것, 12/21 코치 검수 S1-3)
    const askedBy = useAuthStore.getState().user?.uid;
    const sameUser = () => !!askedBy && useAuthStore.getState().user?.uid === askedBy;
    setFailWhy(null);
    setChatBusy(true);
    try {
      // 가슴 · 숨 · 쓰러짐은 데이터 동의보다 먼저 답한다. 아무 데도 보내지 않고 앱이 적는 글이라 동의가 필요 없다
      if (alarmFirst(text) && !(await hasAiConsent())) {
        if (sameUser()) addChat({ role: 'assistant', content: t('말씀하신 증상은 운동 문제가 아니라 바로 확인이 필요한 증상일 수 있습니다. 지금 운동을 멈추고 앉아서 쉬세요. 증상이 계속되거나 심해지면 119에 전화하거나 가까운 응급실로 가세요. 혼자 있다면 주변 사람에게 먼저 알리세요.') });
        return;
      }
      const st = calcBodyStats(profile, aiWeights, bodyProject);
      // 최근 기록의 종목 이름표 — 서버가 "기록 갱신" 을 이름으로 말하게
      const exNames: Record<string, string> = {};
      for (const l of logs.slice(0, 12)) for (const e of l.exercises) {
        const n = exById(e.id)?.n ?? cardioById(e.id)?.name;
        if (n) exNames[coachKey(e.id)] = tr(n);
      }
      const { reply, meal, warning, cheer, next, want, change, edit, quota: q, remembered, dietAsk } = await askCoach(
        history, context(), st?.kcal, exNames, reqId, st?.protein, todayState(history), heardAt(history[history.length - 1]?.at),
        plan ? weekVolume(plan, volumeNow()) : [],
      );
      if (!sameUser()) return;
      if (dietAsk) { dietOpen.current = true; setAskDiet('first'); }
      // 7일로 켜 둔 회원에게는 4주로 넓힐지 한 번 묻는다 — 허락하기 전에는 7일 그대로(services/coachDiet.ts)
      else if (askLonger(askedBy) && meals.some((m) => m.userId === askedBy && m.date < localDate(new Date(Date.now() - 7 * 86_400_000)))) { dietOpen.current = true; setAskDiet('longer'); }
      // 루틴을 고치는 카드가 왔으면 앱이 먼저 들어 둔 같은 부탁은 거둔다 — 버튼이 둘이 되지 않게
      const asked = history[history.length - 1]?.at;
      if (edit && asked) useAppStore.getState().editBook((b) => ({ ...b, notes: b.notes.filter((n) => !(n.at === asked && n.state === 'open' && (n.kind === 'move' || n.kind === 'style'))) }));
      // 루틴을 짜 달라고 한 답이면 그 종목들을 적어 둔다 — 운동 탭에 들어가면 코치가 반영할지 묻는다
      const at = Date.now();
      if (!edit && askedRoutine(text) && !careKind(text) && !careAfter(saidBefore(history))) hearReply(reply, at, 3);
      addChat({ at, role: 'assistant', content: reply, meal, warning, cheer, next, ...(want ? { want } : {}), ...(change ? { change } : {}), ...(edit ? { edit } : {}), ...(remembered?.length ? { remembered } : {}) });
      if (q) setQuota(q);
    } catch (e) {
      if (!sameUser()) return;
      if (e instanceof SubscriptionRequired) {
        router.push('/subscribe?f=ai_coach');
        return;
      }
      if (e instanceof QuotaExceeded) {
        setQuota({ used: e.limit, limit: e.limit, remaining: 0 });
        // 쓰던 질문은 버리지 않는다 — 내일 그대로 보낼 수 있게 칸에 돌려 둔다(검수 4)
        if (!preset) setInput(text);
        addChat({
          role: 'assistant', notice: true,
          content: t('오늘 코치 대화 {limit}회를 모두 사용했습니다. 내일 다시 채워집니다.{v}', { limit: e.limit, v: preset ? '' : ' 입력한 질문은 칸에 남겨 뒀어요.' }),
        });
        return;
      }
      if (e instanceof AiConsentDeclined) {
        addChat({ role: 'assistant', notice: true, content: '동의해야 코치가 답할 수 있어요. 다시 보내면 동의 안내가 나와요.' });
        return;
      }
      // 실패 말풍선을 대화에 남기지 않는다 — 질문은 그대로 두고 그 아래 '다시 보내기' 줄(답이 없는 마지막 질문이면 늘 보인다)
      haptic.error();
      // 원인별 문구(12/21 코치 흐름 S3) — 예전엔 빈 답 · 서버 오류도 늘 '연결하지 못했어요'였다
      setFailWhy(!(e instanceof AIUnavailable)
        ? t('답을 받지 못했어요.')
        : e.why === 'offline'
        ? t('인터넷 연결을 확인하고 다시 보내 주세요.')
        : e.why === 'timeout'
        ? t('답이 너무 오래 걸려 기다리지 못했어요.')
        : e.why === 'busy'
        ? t('지금 질문이 많이 몰렸어요. 잠시 뒤 다시 보내 주세요. 횟수는 줄지 않았어요.')
        : t('코치가 답을 만들지 못했어요. 잠시 뒤 다시 보내 주세요.'));
    } finally {
      setChatBusy(false);
    }
  }

  // AI 답 신고 — 이유를 고르면 저장하고, 신고한 답은 '신고함' 으로 바뀐다
  const [reported, setReported] = useState<Set<string>>(() => new Set());
  function report(item: Row, index: number) {
    const key = `${index}:${item.content.slice(0, 40)}`;
    const question = data.slice(index + 1).find((r) => r.role === 'user')?.content ?? '';
    const send = (reason: string) => {
      reportAiReply(item.content, question, reason)
        .then(() => {
          setReported((prev) => new Set(prev).add(key));
          showAlert('신고했습니다', '검토 후 코치 답변을 고치는 데 반영합니다. 알려 주셔서 고맙습니다.');
        })
        .catch(() => showAlert('신고하지 못했습니다', '네트워크를 확인하고 다시 시도해주세요.'));
    };
    if (Platform.OS === 'web') {
      showAlert('이 답변을 신고할까요?', '부적절하거나 위험하거나 사실과 다른 답변을 알려 주세요.', [
        { text: '취소', style: 'cancel' },
        { text: '신고', onPress: () => send('웹 신고') },
      ]);
      return;
    }
    showAlert('이 답변을 신고할까요?', '어떤 문제인지 골라 주세요.', [
      ...REPORT_REASONS.map((r) => ({ text: r, onPress: () => send(r) })),
      { text: '취소', style: 'cancel' as const },
    ]);
  }

  // inverted 목록: 최신이 index 0
  const data = useMemo(() => {
    const list = chat.length ? chat : [WELCOME];
    // 답을 기다리는 동안의 자리(맨 아래) — 말풍선 대신 CoachThinking 을 그린다
    const withBusy: Row[] = chatBusy ? [...list, { role: 'assistant', content: '', pending: true }] : list;
    return [...withBusy].reverse();
  }, [chat, chatBusy]);

  const quotaLabel = !canCoach
    ? undefined
    : isAdmin || quota?.unlimited
    ? '제한 없음'
    : undefined;
  // 마지막이 내 질문인데 답이 없다(실패 · 기다리다 앱이 꺼짐) — 다시 보내기 줄
  const unanswered = canCoach && !chatBusy && chat.length > 0 && chat[chat.length - 1].role === 'user';
  // 남은 질문 수는 입력칸 바로 위에 — 갑자기 '다 썼어요'가 뜨지 않게(검수 4)
  const leftLabel = canCoach && quota && !quota.unlimited && !isAdmin ? t('남은 질문 {remaining}/{limit}', { remaining: quota.remaining, limit: quota.limit }) : null;

  return (
    <Screen>
      <TopBar
        title="코치"
        meta={quotaLabel}
        right={(
          <View style={s.topRight}>
            <PressableScale onPress={() => router.push('/profile/coach-guide')} hitSlop={TOP_SLOP} accessibilityRole="button"
              accessibilityLabel={t('AI 코치 활용법')}>
              <Text style={s.clearTxt}>활용법</Text>
            </PressableScale>
            {/* 말투 · 기억 · 지우기는 ⋯ 하나로(12/25) — 되돌릴 수 없는 '지우기'가 '활용법' 옆에 같은 모양으로 있었다 */}
            {canCoach ? (
              <PressableScale onPress={openMenu} hitSlop={TOP_SLOP} accessibilityRole="button" accessibilityLabel={t('코치 설정')}>
                <Ionicons name="ellipsis-horizontal" size={20} color={colors.mid} />
              </PressableScale>
            ) : null}
          </View>
        )}
      />
      {!canCoach ? (
        <View ref={guideSpot('coach-lock')} style={s.lockWrap} collapsable={false}><ProLock feature="ai_coach" /></View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1, paddingBottom: kb }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FlatList
            data={data}
            // 모드가 바뀌면 줄도 다시 그린다 (renderItem 안에서 색을 읽는다)
            extraData={`${mode}|${reported.size}`}
            inverted
            keyExtractor={(_, i) => String(data.length - i)}
            contentContainerStyle={s.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item, index }) =>
              item.pending ? (
                <CoachThinking />
              ) : item.role === 'user' ? (
                <View>
                  <View style={s.msgU}><Text style={s.msgUTxt}>{item.content}</Text></View>
                  <CoachHeard at={item.at} side="user" />
                </View>
              ) : (
                <View>
                  <View style={s.msgA}><CoachText style={s.msgATxt}>{item.content}</CoachText></View>
                  {item.meal ? <MealCard meal={item.meal}><CoachMealLog msg={item} /></MealCard> : null}
                  {item.warning ? <WarningCard text={item.warning} /> : null}
                  {item.edit ? <CoachEdit msg={item} /> : null}
                  <CoachNext msg={item} said={saidUntil(data, index)} />
                  <CoachHeard at={item.at} side="coach" />
                  {/* 방금 한 말에 아픈 곳 · 시간이 있었으면 그 자리에서 오늘 운동까지 바꾼다 — 마지막 답에만 */}
                  {index === 0 && item !== WELCOME && data[1]?.role === 'user' ? <CoachTune question={data[1].content} at={data[1].at} before={saidBefore(chat)} /> : null}
                  {item.cheer ? <Text style={s.cheer}>{item.cheer}</Text> : null}
                  {item.remembered?.length ? (
                    <PressableScale haptic={false} hitSlop={6} style={s.memRow} onPress={() => router.push('/profile/coach-memory')}
                      accessibilityRole="button" accessibilityLabel={t('코치가 기억함: {v}', { v: item.remembered.join(', ') })}>
                      <Ionicons name="bookmark-outline" size={12} color={colors.muted} />
                      <Text style={s.memTxt} numberOfLines={2}>{t('기억함 · {v}', { v: item.remembered.join(' · ') })}</Text>
                    </PressableScale>
                  ) : null}
                  {item !== WELCOME && !item.notice && chat.length ? (
                    <View style={s.replyFoot}>
                      {/* 틀린 답은 사과하고 한 줄을 받는다(12/30) — 글은 의견 보내기로 간다. 신고(불쾌 · 위험)는 그대로 둔다 */}
                      {item.at ? (
                        <PressableScale haptic={false} hitSlop={8} style={s.reportBtn} onPress={() => { void openWithShot(() => router.push(`/profile/feedback?from=coach&wrong=${item.at}` as never)); }} accessibilityRole="button">
                          <Text style={s.reportTxt}>이 답이 틀렸어요</Text>
                        </PressableScale>
                      ) : null}
                      {reported.has(`${index}:${item.content.slice(0, 40)}`) ? (
                        <Text style={s.reportTxt}>신고함</Text>
                      ) : (
                        <PressableScale haptic={false} hitSlop={8} style={s.reportBtn} onPress={() => report(item, index)}
                          accessibilityRole="button" accessibilityLabel={t('이 AI 답변 신고')}>
                          <Text style={s.reportTxt}>신고</Text>
                        </PressableScale>
                      )}
                    </View>
                  ) : null}
                </View>
              )
            }
          />
          {!chat.length && !coachEmpty ? (
            <View style={s.tipWrap}><ScreenTip k="coach" text="아래 질문을 누르면 바로 물어봐요. 내 운동 · 체중 기록을 읽고 답해요." /></View>
          ) : null}
          {/* 둘러보기가 밝히는 자리 — 추천 질문부터 입력칸까지 */}
          <View ref={guideSpot('coach-ask')} collapsable={false}>
          {/* 식단 탭이 적어 준 긴 글이 있으면 추천 질문은 접는다 — 낮은 폰에서 아래 안내가 탭에 가려졌다(12/29) */}
          {!chat.length && !coachEmpty && inLines <= 3 ? (
            <View style={s.quick}>
              {quick.map((q) => (
                <PressableScale haptic="select" dimDisabled={false} key={q} style={s.chip} onPress={() => send(q)}
                  disabled={chatBusy} accessibilityRole="button" accessibilityLabel={tr(q)}>
                  <Text style={s.chipTxt}>{q}</Text>
                </PressableScale>
              ))}
            </View>
          ) : null}
          {/* 답을 못 받은 마지막 질문 — 그 자리에서 다시 보내기(같은 질문을 다시 치지 않게, 12/21 7회차 A · U7) */}
          {unanswered ? (
            <View style={s.failRow}>
              <Text style={s.failTxt} accessibilityRole="alert">{failWhy ?? t('답을 받지 못했어요.')}</Text>
              <PressableScale style={s.failBtn} onPress={() => { void resend(); }} disabled={coachEmpty}
                accessibilityRole="button" accessibilityLabel={t('질문 다시 보내기')}>
                <Text style={s.failBtnTxt}>다시 보내기</Text>
              </PressableScale>
            </View>
          ) : null}
          {/* 식단 기록도 볼까요?(12/25) — 식단 · 진행을 물은 뒤 한 번. 고르면 다시 묻지 않고, 설정에서 바꾼다 */}
          {askDiet && !chatBusy ? (
            <View style={s.dietAsk}>
              <Text style={s.dietAskT} accessibilityRole="header">{askDiet === 'longer' ? '지난 4주 식단까지 볼까요?' : '코치가 식단 기록도 볼까요?'}</Text>
              <Text style={s.dietAskD}>{askDiet === 'longer'
                ? '지금은 오늘과 지난 7일만 봐요. 넓히면 지난 4주에 먹은 칼로리 · 단백질 · 나트륨 합계를 날마다 보고 답해요. 이 합계는 외부 AI 서비스(Anthropic, 미국)로 보내고, 음식 이름은 보내지 않아요.'
                : '켜면 오늘과 지난 4주에 먹은 칼로리 · 단백질 · 나트륨 합계를 목표와 견줘 답해요. 이 합계는 외부 AI 서비스(Anthropic, 미국)로 보내고, 음식 이름은 보내지 않아요.'}</Text>
              <View style={s.dietAskRow}>
                <PressableScale style={s.dietNo} onPress={() => pickDiet('no')} accessibilityRole="button">
                  <Text style={s.dietNoT}>{askDiet === 'longer' ? '지금처럼' : '괜찮아요'}</Text>
                </PressableScale>
                <PressableScale style={s.dietYes} onPress={() => pickDiet('yes')} accessibilityRole="button">
                  <Text style={s.dietYesT}>{askDiet === 'longer' ? '4주까지 보기' : '식단 기록도 보기'}</Text>
                </PressableScale>
              </View>
            </View>
          ) : null}
          {/* 연결이 끊겨 답을 못 받아도 오늘 운동은 바꿀 수 있다 */}
          {unanswered ? <View style={s.tuneRow}><CoachTune question={chat[chat.length - 1].content} at={chat[chat.length - 1].at} before={saidBefore(chat)} /></View> : null}
          {leftLabel ? <Text style={s.left}>{leftLabel}</Text> : null}
          <View style={[s.inRow, { paddingBottom: 8 }, leftLabel ? { paddingTop: 4 } : null]}>
            <TextInput
              style={[s.input, coachEmpty && s.inputOff, inLines > 3 && s.inputTall]}
              // 웹은 칸이 저절로 자라지 않는다 — 식단 탭이 적어 준 글을 보내기 전에 다 보이게(12/29)
              numberOfLines={inLines > 2 ? Math.min(inRows, 8) || undefined : undefined}
              placeholder={coachEmpty ? t('오늘 질문을 다 썼어요 · 내일 다시 채워집니다') : t('코치에게 질문하기')}
              placeholderTextColor={colors.placeholder}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => send()}
              // 웹: 엔터로 보내기(Shift+엔터는 줄바꿈) — 여러 줄 칸은 onSubmitEditing 이 웹에서 안 온다
              onKeyPress={Platform.OS === 'web' ? (e) => {
                const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean; preventDefault?: () => void };
                if (ne.key === 'Enter' && !ne.shiftKey && !ne.isComposing) {
                  (e as unknown as { preventDefault?: () => void }).preventDefault?.();
                  void send();
                }
              } : undefined}
              returnKeyType="send"
              blurOnSubmit={false}
              editable={!coachEmpty && !chatBusy}
              multiline
              maxLength={1000}
              accessibilityLabel={t('코치에게 질문')}
            />
            <PressableScale dimDisabled={false}
              style={[s.send, (coachEmpty || !input.trim() || chatBusy) && s.sendOff]}
              onPress={() => send()}
              disabled={coachEmpty || !input.trim() || chatBusy}
              accessibilityRole="button"
              accessibilityLabel={t('보내기')}
              accessibilityState={{ disabled: coachEmpty || !input.trim() || chatBusy }}
            >
              <Ionicons name="arrow-up" size={20} color={coachEmpty || !input.trim() || chatBusy ? colors.muted : colors.bg} />
            </PressableScale>
          </View>
          </View>
          {/* 키보드가 떠 있으면 안내 줄은 숨겨 입력칸을 키보드 바로 위에 둔다 */}
          {kb || kbOpen ? null : <Text style={s.notice}>{coachEmpty ? helpLine(getLang()) : t('통증·부상·질환 관련 판단은 의료 전문가와 상의하세요.')}</Text>}
          {/* 떠 있는 탭 자리 — 키보드가 뜨면 탭이 숨으므로 비운다 */}
          <View style={{ height: kb || kbOpen ? 0 : tabSpace }} />
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  replyFoot: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  reportBtn: { alignSelf: 'flex-start', paddingVertical: 2 },
  reportTxt: { fontSize: 12, color: colors.mid, marginTop: 6, marginLeft: 4 },
  tipWrap: { paddingHorizontal: 16 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  chip: {
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel,
    borderRadius: 22, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center',
  },
  chipTxt: { fontSize: 13, color: colors.mid, fontWeight: '600' },
  clearTxt: { fontSize: 12, color: colors.mid, fontWeight: '600' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  memRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6, marginLeft: 4, maxWidth: '88%' },
  memTxt: { fontSize: 11.5, color: colors.muted, flexShrink: 1 },
  lockWrap: { padding: 20 },
  list: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  msgU: {
    alignSelf: 'flex-end', maxWidth: '84%',
    backgroundColor: colors.panel3, borderRadius: 22, borderBottomRightRadius: 6,
    paddingHorizontal: 16, paddingVertical: 11,
  },
  msgUTxt: { color: colors.ink, fontSize: 15, fontWeight: '500', lineHeight: 21 },
  msgA: {
    alignSelf: 'flex-start', maxWidth: '88%',
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 22, borderBottomLeftRadius: 6,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  msgATxt: { color: colors.ink, fontSize: 15, lineHeight: 23 },
  cheer: { color: colors.mid, fontSize: 13, fontWeight: '700', marginTop: 8, marginLeft: 4, lineHeight: 19 },
  inRow: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-end',
    paddingHorizontal: 16, paddingTop: 10,
    backgroundColor: colors.bg,
  },
  inputTall: { maxHeight: 188, ...(Platform.OS === 'web' ? { lineHeight: 23 } : null) },
  input: {
    flex: 1, maxHeight: 120,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 26, paddingHorizontal: 18, paddingVertical: 12, minHeight: 52,
    fontSize: 16, color: colors.ink,
    // 웹 포커스 테두리(두꺼운 흰 선)를 끈다 — 테두리는 1px 회색 그대로
    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
  },
  dietAsk: {
    marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 18,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
  },
  dietAskT: { fontSize: 14, fontWeight: '800', color: colors.ink },
  dietAskD: { fontSize: 12.5, lineHeight: 19, color: colors.mid, marginTop: 5 },
  dietAskRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  dietNo: { flex: 1, minHeight: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2, paddingHorizontal: 8 },
  dietNoT: { fontSize: 13, fontWeight: '700', color: colors.mid, textAlign: 'center' },
  dietYes: { flex: 1.5, minHeight: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, paddingHorizontal: 8 },
  dietYesT: { fontSize: 13, fontWeight: '800', color: colors.bg, textAlign: 'center' },
  left: { fontSize: 11.5, color: colors.muted, paddingHorizontal: 22, paddingTop: 8 },
  // 줄이 모자라면 버튼이 다음 줄로(12/21 일본어 'もう一度送る' 가 375 폭에서 화면 밖으로 나가던 것)
  tuneRow: { paddingHorizontal: 16, paddingBottom: 6 },
  failRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 8 },
  failTxt: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0, fontSize: 12.5, color: colors.mid, lineHeight: 18 },
  failBtn: {
    flexShrink: 0, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  failBtnTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  inputOff: { opacity: 0.5 },
  send: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  // 글자가 없을 때는 회색 — 흰 버튼은 보낼 게 있을 때만
  sendOff: { backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2 },
  sendTxt: { color: colors.onRed, fontSize: 20, fontWeight: '700' },
  notice: { fontSize: 11, color: colors.muted, textAlign: 'center', paddingVertical: 8, paddingHorizontal: 20 },
}));
