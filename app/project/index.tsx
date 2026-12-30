/**
 * 프로젝트 제안 — 지금 몸에서 엔진이 갈 수 있는 몸 4개(최대 감량 · 근육 유지 감량 · 린매스업 · 벌크업). 결제 화면.
 * 카드는 항상 4장, 추천은 1장. 지금 몸에 안 맞는 카드는 흐리게 + 이유(숨기지 않는다 — 골라도 된다).
 *
 * 블러 없음: 예상 몸 · 숫자는 결제 전에도 전부 보인다. 잠그는 건 그 몸을 만드는 실행(루틴 · 식단 · 체크인)뿐.
 * 결제 버튼 바로 위에 프로 혜택을 "이 몸을 만드는 도구"로 나열한다.
 * 거절해도 분석은 저장되고 오늘 탭의 [목표 몸 4가지 보기]로 이 화면에 다시 온다.
 */
import { SourcesLink } from '../../src/components/SourcesLink';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE, TYPE } from '../../src/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppStore } from '../../src/stores/appStore';
import { projectNow } from '../../src/components/body/progress';
import { reviveDraft, useOnboardDraft } from '../../src/stores/onboardDraft';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { PRODUCTS, TRIAL_DAYS, priceRiseOf, monthlyTrialOf } from '../../src/config/entitlements';
import { canPurchase, getOfferings } from '../../src/services/billingService';
import { OFFER_LABEL, byInviteCode, waitlistOffer } from '../../src/utils/waitlistOffer';
import { useFreeOffer } from '../../src/services/offerUsed';
import { proStartLine } from '../../src/utils/proStartLine';
import { SaveTimeout, localDate } from '../../src/services/workoutService';
import { startFree } from '../../src/services/freeStart';
import { cutOnlyNow, cutOnlyReady } from '../../src/services/aiService';
import { toAnalysis } from '../../src/services/bodyService';
import { splitLabel } from '../../src/data/planTemplates';
import { showAlert } from '../../src/utils/alert';
import { PlanLock } from '../../src/components/PlanMark';
import { NEXT_BODY_ROUTE } from '../../src/components/body/NextBody';
import { ProjectGridCard } from '../../src/components/body/ProjectCard';
import { ChangePreview } from '../../src/components/body/ChangePreview';
import { analyzeBody } from '../../src/utils/bodyAnalysis';
import { cutSpanOf, type CardProject, type TargetAsk, type TargetPlan } from '../../src/utils/projection';
import { TargetPanel } from '../../src/components/body/TargetPanel';
import { AccuracyMeter } from '../../src/components/onboard/StepBody';
import { practiceLine } from '../../src/components/body/format';
import { EmptyState, useSafeBack } from '../../src/components/ui';
import { useScreenSize } from '../../src/ui/screenSize';
import { startWeight } from '../../src/utils/body';
import { goalCardWidth } from '../../src/utils/screenFit';
import { fmtDate, t as tx } from '../../src/i18n';
import { resultFallback } from '../../src/utils/firstRunBack';

/** 이 몸을 만드는 도구 — 프리미엄 혜택 (서버 한도와 같은 값: 코치 하루 10회 = functions/src/quota.ts, 맥스는 30회) */
const TOOLS: { icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { icon: 'barbell-outline', label: '맞춤 루틴' },
  { icon: 'restaurant-outline', label: '단계별 식단' },
  { icon: 'calendar-outline', label: '4주 체크인' },
  { icon: 'chatbubble-ellipses-outline', label: 'AI 코치 하루 10회' },
];

export default function ProjectsScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack(resultFallback('cards', useAuthStore((st) => !!st.user?.onboardingDone)));
  const insets = useSafeAreaInsets();
  const { redo } = useLocalSearchParams<{ redo?: string }>();
  const user = useAuthStore((st) => st.user);
  const a = useAppStore((st) => st.analysis);
  const project = useAppStore((st) => st.project);
  const profile = useAppStore((st) => st.profile);
  const setAnalysis = useAppStore((st) => st.setAnalysis);
  const { pro, sub } = useEntitlement();
  // 사전 신청(대기자) 무료 자격 — 결제 수단을 등록하면 그 기간만큼 무료(2026-11-28)
  const wl = useFreeOffer(sub, pro);
  const isAdmin = user?.role === 'admin';
  const [picked, setPicked] = useState<string | null>(null);
  // 5번째 선택지 — 내 목표로 정하기(무게 · 기간)
  const [target, setTarget] = useState<{ plan: TargetPlan; ask: TargetAsk } | null>(null);
  const [busy, setBusy] = useState(false);
  const { width } = useScreenSize();
  // 무료 체험은 앱의 스토어 결제창에서만(결제 수단 등록 뒤) — 웹에는 체험이 없다(2026-11-28 카드 없는 체험 닫음)
  const mayTry = TRIAL_DAYS > 0 && !sub.trialUsed && !pro && Platform.OS !== 'web';
  // 기간은 스토어가 준 값으로 — 결제창과 다른 날짜를 약속하지 않는다. 받기 전에는 TRIAL_DAYS(12/25)
  const [storeTrial, setStoreTrial] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!mayTry || !canPurchase()) return;
    let alive = true;
    getOfferings().then((list) => { if (alive) setStoreTrial(monthlyTrialOf(list)); }).catch(() => {});
    return () => { alive = false; };
  }, [mayTry]);

  // 가입하던 사람이 계산까지 마치고 앱이 다시 켜지면 여기로 바로 온다 — 질문에 답한 것을 되살린다(12/26)
  const signingUp = !!user && !user.onboardingDone;
  useEffect(() => { if (signingUp) reviveDraft(); }, [signingUp]);

  // 감량 카드의 기간 고르기(감량만 · 근육까지) — 서버가 그 길을 알 때만 보인다(aiService cutOnlyReady)
  const [spanOk, setSpanOk] = useState(cutOnlyNow);
  useEffect(() => {
    let alive = true;
    cutOnlyReady().then((ok) => { if (alive) setSpanOk(ok); });
    return () => { alive = false; };
  }, []);

  // 계산한 뒤에 체중을 새로 적었으면 그 체중에서 시작한다 — 아직 시작한 프로젝트가 없을 때만
  const weights = useAppStore((st) => st.weights);
  const newKg = a && !project && !a.input.from ? startWeight({ weightKg: a.input.weightKg, createdAt: a.createdAt }, weights) : null;
  useEffect(() => {
    if (!a || newKg == null) return;
    try {
      setAnalysis({ ...toAnalysis(a.userId, analyzeBody({ ...a.input, weightKg: newKg }), a.createdAt), id: a.id, decision: a.decision, pending: true });
    } catch { /* 계산할 수 없는 값이면 처음 값 그대로 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newKg]);

  // 카드 4장은 저장된 값이 아니라 입력으로 다시 계산한다(결정론적) — 옛 엔진으로 저장된 분석도 지금 카드로 보인다.
  // 서버(bodyProjectStart)도 같은 입력으로 다시 계산해 고른 카드를 만든다.
  const cards = useMemo<CardProject[] | null>(() => {
    if (!a) return null;
    try {
      return analyzeBody(a.input).projects;
    } catch {
      return null;
    }
  }, [a]);

  if (!a || !cards) {
    return (
      <SafeAreaView style={s.root}>
        <EmptyState text="계산 결과가 없어요." cta="내 몸 계산하기" onCta={() => router.replace('/project/new')} />
      </SafeAreaView>
    );
  }

  // 무료로 시작하며 고른 목표를 먼저 — 늘 추천(최대 감량)이 골라져 있어 다른 계획을 시작할 뻔했다(12/31, 10명 시뮬레이션)
  const mine = user?.onboardingDone && !project ? cards.find((p) => p.strategy === profile?.strategy && !p.fit?.block)?.id : undefined;
  const sel = picked ?? mine ?? cards.find((p) => p.recommended)?.id ?? cards[0].id;
  const targetOn = sel === 'target' && !!target;
  const curCard: CardProject = targetOn ? target!.plan.card : (cards.find((p) => p.id === sel) ?? cards[0]);
  const selName = curCard.name;
  const splitName = splitLabel(a.input.env, a.input.days as 2 | 3 | 4 | 5 | 6, a.input.level as 1 | 2 | 3);
  // 폴드 펼침 · 태블릿은 4장을 한 줄에 — 두 칸으로 묶어 두면 오른쪽이 비고 뒤의 두 목표가 화면 아래로 내려갔다(12/24, screenFit.ts)
  const colW = goalCardWidth(width);
  const running = !!project && project.analysisId === a.id && project.status === 'active';
  // 무료 자격은 있는데 이 App Store 계정으로 못 쓰는 사람(offerUsed.ts)은 일반 체험도 못 받는다 — 스토어 답을 기다리는 동안에도 말하지 않는다
  const cantTry = !!waitlistOffer(sub) && !wl;
  const trial = mayTry && !cantTry && storeTrial !== null ? storeTrial ?? tx('{v}일', { v: TRIAL_DAYS }) : null;
  const monthly = PRODUCTS.find((p) => p.id === 'mt_pro_monthly') ?? PRODUCTS[0];
  const yearly = PRODUCTS.find((p) => p.id === 'mt_pro_yearly');
  // 관리자는 구독이 만료여도 권한이 열린다 — 그땐 '구독 중이라'가 아니라 관리자라서라고 말한다(표시만, 12/22 실기기)
  // 출시가 → 정한 날부터 오르는 가격을 미리 말한다(12/25 대표). 날짜가 없으면 아무 말도 하지 않는다
  const rise = pro ? null : priceRiseOf(monthly, localDate());
  const now = monthly.price.replace('₩', '');
  const priceLine = pro
    ? proStartLine(sub, isAdmin)
    : wl
    ? (byInviteCode(sub)
      ? tx('초대 코드 {OFFER_LABEL} 무료 후 월 {replace}원', { OFFER_LABEL: OFFER_LABEL[wl], replace: now })
      : tx('대기자 혜택 {OFFER_LABEL} 무료 후 월 {replace}원', { OFFER_LABEL: OFFER_LABEL[wl], replace: now }))
    : trial
    // 무료 체험은 프리미엄에만 있다(12/25 대표) — 이름이 없으면 맥스도 14일 무료로 읽힌다
    ? tx('PREMIUM {storeTrial} 무료 체험 후 월 {replace}원', { storeTrial: trial, replace: now })
    : tx('월 {replace}원{v}', { replace: now, v: yearly ? tx(' · 연 {replace}원', { replace: yearly.price.replace('₩', '') }) : '' });

  /**
   * 감량만 · 근육까지 — 고른 값을 분석 입력에 둔다. 카드를 다시 그리는 화면(구독 · 오늘 탭 · 내 몸)과 프로젝트 시작이 모두 이 입력을 읽는다.
   * 서버에는 시작하거나 나갈 때 한 번에 올린다(pending)
   */
  function pickSpan(only: boolean) {
    if (!a || !!a.input.cutOnly === only) return;
    const { cutOnly: _c, ...input } = a.input;
    const core = analyzeBody(only ? { ...input, cutOnly: true } : input);
    setAnalysis({ ...toAnalysis(a.userId, core, a.createdAt), id: a.id, decision: a.decision, pending: true });
  }

  // 허리둘레를 넣으러 O3 로 — 입력 흐름이 스택에 있으면 그 화면까지 닫고, 없으면 새로 연다
  function addWaist() {
    const d = useOnboardDraft.getState();
    d.patch({ resume: 'body' });
    const flow = !redo ? '/onboard' : d.restart ? '/project/new?restart=1' : '/project/new';
    if (d.seeded) router.dismissTo(flow);
    else router.push('/project/new');
  }

  function start() {
    if (!a) return;
    // 안전 하한 — 저체중 · 체중 하한 근처의 감량 카드는 시작하지 않는다(예전엔 흐린 카드도 경고만 보고 시작됐다, 12/2 검수)
    if (curCard.fit?.block) {
      showAlert('이 카드로는 시작할 수 없어요', tx('{v}. 다른 카드를 골라 주세요.', { v: curCard.fit.reason ?? '' }));
      return;
    }
    // 내 목표 — 방식(감량 · 증량 카드 방식) + 목표(무게 · 기간)를 함께 넘긴다
    const q = targetOn
      ? `project=${target!.plan.strategy}${target!.ask.kg ? `&tkg=${target!.ask.kg}` : ''}${target!.ask.months ? `&tm=${target!.ask.months}` : ''}`
      : `project=${sel}`;
    const go = () => {
      if (pro) router.push(`/project/start?${q}`);
      else router.push(`/subscribe?f=body_project&${q}${redo ? '&redo=1' : ''}`);
    };
    // 진행 중인 다른 프로젝트가 있으면 한 번 묻는다 — 서버는 새로 시작하면 이전 프로젝트를 '그만둠'으로 바꾼다(되돌릴 수 없다).
    // 예전엔 '바로 시작하기' 한 번에 진행 중이던 프로젝트가 말없이 끝났다(11/27 화면 점검)
    // 기간이 끝난 프로젝트면 묻지 않는다 — '지금 하던 프로젝트는 끝나고 되돌릴 수 없어요'는 이미 끝난 프로젝트엔 틀린 말이다(12/23 실사용 검수)
    const st = useAppStore.getState();
    const over = !!project && projectNow(project, st.checkins, st.weights).ended;
    if (project && (project.status === 'active' || project.status === 'paused') && project.analysisId !== a.id && !over) {
      showAlert(
        '진행 중인 프로젝트가 있어요',
        tx('새로 시작하면 지금 하던 \'{name} · {months}개월\'은 끝나고 되돌릴 수 없어요. 새 프로젝트는 처음부터 시작해요.', { name: project.name, months: project.months }),
        [
          { text: '돌아가기', style: 'cancel' },
          { text: '새로 시작하기', style: 'destructive', onPress: go },
        ],
      );
      return;
    }
    go();
  }

  // "무료로 시작할게요" — 시작 버튼 바로 아래라 잘못 눌리기 쉬워 한 번 확인한다(10/31 피드백 7-5).
  // 예전 글은 "운동 자세만 볼래요"에 도착도 자세 목록이라, 루틴 · 운동 · 식단 기록이 무료인 걸 모르고 나갔다(12/25). 구독 중이면 '나중에'
  function askDecline() {
    if (busy) return;
    const go = () => { void decline(); };
    if (pro) {
      showAlert('나중에 고를까요?', '목표 몸은 오늘 탭의 [목표 몸 4가지 보기]에서 언제든 고를 수 있어요.', [
        { text: '돌아가기', style: 'cancel' },
        { text: '나중에', onPress: go },
      ]);
      return;
    }
    showAlert('무료로 시작할까요?', '루틴과 운동 · 식단 기록은 무료예요. 목표 몸은 오늘 탭의 [목표 몸 4가지 보기]에서 언제든 고를 수 있어요.', [
      { text: '돌아가기', style: 'cancel' },
      { text: '무료로 시작', onPress: go },
    ]);
  }

  // 분석은 그대로 저장, 무료로 들어간다(착지는 오늘 탭 — 방금 만든 루틴이 거기 있다)
  async function decline() {
    if (!user || !a || busy) return;
    setBusy(true);
    try {
      // 고르고 있던 카드(없으면 추천)를 프로필에 — 프로젝트 없이도 식단 숫자가 그 카드와 같다
      const picked0 = targetOn ? target!.plan.card : (cards?.find((c) => c.id === sel) ?? cards?.[0]);
      // 시작할 수 없는 카드(저체중 감량 · 15~17세 최대 감량)는 프로필 방식으로도 남기지 않는다 — 추천 카드로
      await startFree(a, picked0?.fit?.block ? (cards?.find((c) => c.recommended) ?? cards?.[0]) : picked0, !!redo);
      router.replace('/tabs/home');
    } catch (e) {
      // 12/21 오프라인이면 저장이 끝나지 않아 화면이 멈췄다 — 이제 8초 뒤 SaveTimeout. 버튼을 풀고 다시 누르게 한다
      if (e instanceof SaveTimeout) showAlert('저장하지 못했어요', '인터넷 연결이 끊겨 저장하지 못했어요. 연결되면 다시 시도해 주세요.');
      else showAlert('오류', '저장에 실패했습니다. 연결을 확인하고 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={s.inner} showsVerticalScrollIndicator={false}>
        {/* 가입 중에도 보인다 — 아이폰은 밀어서 뒤로가 꺼져 있어 지금 몸 · 질문으로 돌아갈 길이 없었다(12/28) */}
        <PressableScale onPress={goBack} hitSlop={12} style={s.back} accessibilityRole="button" accessibilityLabel={tx('뒤로')}>
          <Text style={s.backTxt}>←</Text>
        </PressableScale>
        <Text style={s.title} accessibilityRole="header">목표 몸 4가지</Text>
        <Text style={s.sub}>지금 몸에서 실제로 갈 수 있는 몸이에요. 결제 전에도 숫자는 전부 보여 드려요</Text>

        {/* 고른 채로 여는 추천 카드가 맨 앞. 뺄 것을 다 뺀 사람의 첫 화면에 감량 카드 둘만 보이고 버튼은 린매스업이었다(12/29 검수) */}
        {/* 카드 4장을 첫 화면에 나란히(10/31 피드백 2절 — 예전엔 두 번째 카드가 스크롤 아래에 있었다) */}
        <View style={s.grid}>
          {[...cards].sort((x, y) => Number(!!y.recommended) - Number(!!x.recommended)).map((p) => (
            <ProjectGridCard
              key={p.id}
              sex={a.input.sex}
              project={p}
              selected={p.id === sel}
              onPress={running ? undefined : () => setPicked(p.id)}
              width={colW}
              span={p.id === sel && !running && (spanOk || a.input.cutOnly) ? cutSpanOf(p) : null}
              cutOnly={!!a.input.cutOnly}
              onSpan={pickSpan}
            />
          ))}
        </View>
        {/* '고정'이 무슨 뜻인지 어디에도 없었다 — 감량 카드에 전부 나오는 말이라 한 번 풀어 둔다(11/27 화면 점검) */}
        {cards.some((c) => c.keepMonths > 0) ? (
          <Text style={s.term}>고정 = 뺀 체중을 그대로 지키는 기간이에요.</Text>
        ) : null}
        {/* 감량 카드가 12개월보다 짧으면 남는 달은 린매스업(12/23) — 끝 체중이 감량 직후보다 높은 까닭을 한 줄로 */}
        {cards.some((c) => (c.gainMonths ?? 0) > 0) ? (
          <Text style={s.term}>린매스업 = 뺀 몸에 근육을 채우는 기간이에요. 체중이 조금 늘어요.</Text>
        ) : null}
        {!running ? (
          <TargetPanel analysis={a} selected={targetOn} width={Math.min(width, 520) - 36}
            onPick={(plan, ask) => { setTarget({ plan, ask }); setPicked('target'); }}
            onClear={() => { setTarget(null); setPicked(null); }} />
        ) : null}
        {/* 한 줄에 다 넣으면 좁은 화면에서 마지막 글자만 다음 줄로 떨어진다("첫 달 기\n준") — 뜻이 끊기는 자리에서 두 줄로 */}
        <Text style={s.practice}>{tx('{practiceLine}\n{splitName} · 첫 달 기준', { practiceLine: practiceLine(curCard.nutrition, a.input.days), splitName })}</Text>

        {/* 고른 카드의 달마다 몸 — 크게, 막대로 달을 바꿔 본다 */}
        {(() => {
          const cur = curCard;
          return (
            <View style={{ marginTop: 16 }}>
              <ChangePreview
                // 내 목표 카드는 id 가 방식(cut_fast 등)이라 위 카드와 같다 — 이름 · 기간까지 키에 넣어 달 막대가 새 기간으로 다시 잡히게
                key={`${cur.id}:${cur.name}:${cur.months}`}
                sex={a.input.sex}
                title={cur.name}
                months={cur.months}
                start={{ cell: a.cell, coord: a.coord, weightKg: a.input.weightKg, bfPct: a.comp.bfPct }}
                end={cur.end}
                track={cur.track}
                width={Math.min(width, 520) - 36}
              />
            </View>
          );
        })()}

        <View style={s.acc}>
          <AccuracyMeter accuracy={a.comp.accuracy} compact carried={!!a.input.from && a.comp.src === 'weight'} />
          {/* 11/23 체형 추정 오차 보완 2 — 키 · 체중만으로 낸 추정이면 오차가 크다는 것을 숨기지 않는다 */}
          {a.comp.accuracy === 'basic' ? (
            <PressableScale onPress={addWaist} hitSlop={8} accessibilityRole="button" style={{ marginTop: 8 }}>
              <Text style={s.accWarn}>{a.input.from ? '줄자가 생기면 허리를 넣어 숫자를 더 정확하게 ›' : '허리둘레가 없어서 오차가 커요. 허리를 넣으면 더 정확해져요 ›'}</Text>
            </PressableScale>
          ) : null}
        </View>

        {!running ? (
          <>
            <View style={s.toolsRow}>
              <Text style={s.toolsHead}>이 몸을 만드는 도구</Text>
              {pro ? null : <PlanLock />}
            </View>
            <View style={s.tools}>
              {TOOLS.map((t) => (
                <View key={t.label} style={s.tool}>
                  <Ionicons name={t.icon} size={15} color={colors.ink} />
                  <Text style={s.toolTxt} numberOfLines={1}>{t.label}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}
        <Text style={s.notice}>목표 몸은 입력값과 보수적인 변화 속도로 계산한 예상이에요. 결과는 개인마다 다르고, 운동 · 식단 실천에 따라 달라져요.</Text>
        <SourcesLink style={{ alignSelf: 'center' }} />

        {/* 진행 중에는 카드를 누를 수 없는데 바꾸는 길이 안 보였다(12/29). 지금 몸부터 다시 계산하고, 고르면 '하던 것은 끝나요'를 한 번 묻는다 */}
        <PressableScale onPress={() => router.push(running ? NEXT_BODY_ROUTE : redo ? '/project/compare?redo=1' : '/project/compare')} style={s.again} accessibilityRole="button">
          <Text style={s.againTxt}>{running ? '다른 목표 몸으로 바꾸기' : '지금 내 몸 다시 보기'}</Text>
        </PressableScale>
      </ScrollView>

      <View style={[s.foot, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        {running ? (
          <>
            <Text style={s.lead}>{signingUp ? '준비가 아직 안 끝났어요' : '진행 중인 프로젝트예요'}</Text>
            <PressableScale style={s.cta} onPress={() => router.replace((signingUp ? '/project/start?resume=1' : '/project/checkin') as never)} accessibilityLabel={tx(signingUp ? '이어서 준비하기' : '진행 상황 보기')}>
              <Text style={s.ctaTxt}>{signingUp ? '이어서 준비하기' : '진행 상황 보기'}</Text>
            </PressableScale>
          </>
        ) : (
          <>
            <PressableScale style={s.cta} onPress={start} disabled={busy || !!curCard.fit?.block}
              accessibilityLabel={curCard.fit?.block ? tx('{selName}, 시작할 수 없음, {v}', { selName, v: curCard.fit.reason ?? '' }) : tx('{selName}{v}', { selName, v: pro ? ' 프로젝트 바로 시작하기' : ' 프로젝트로 시작하기, 결제 후 바로 진행' })}>
              <Text style={s.ctaTxt}>{curCard.fit?.block ? '이 카드로는 시작할 수 없어요' : pro ? tx('{selName} 프로젝트 바로 시작하기', { selName }) : tx('{selName}으로 시작하기', { selName })}</Text>
            </PressableScale>
            <Text style={s.price}>{priceLine}</Text>
            {rise ? <Text style={s.price}>{!rise.from ? tx('출시가예요 · 구독하는 동안 계속 월 {now}원', { now }) : tx('출시가예요 · {date}부터 월 {price}원', { date: fmtDate(`${rise.from}T00:00:00`, { month: 'long', day: 'numeric' }), price: rise.price })}</Text> : null}
            <PressableScale scaleTo={PRESS_SCALE.card} dimDisabled={false} onPress={askDecline} disabled={busy} style={[s.decline, !pro && s.free]} accessibilityRole="button">
              {/* 저장하는 동안 눌린 걸 보인다(12/21 — 아무 반응이 없어 멈춘 것처럼 보였다) */}
              {busy ? <ActivityIndicator size="small" color={colors.mid} /> : <Text style={s.declineTxt}>{pro ? '나중에' : '무료로 시작하기'}</Text>}
            </PressableScale>
            {pro ? null : <Text style={s.price}>루틴과 운동 · 식단 기록은 무료예요</Text>}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 16 },
  back: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 4 },
  backTxt: { fontSize: 20, color: colors.ink, fontWeight: '600' },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  sub: { fontSize: 13.5, color: colors.muted, marginTop: 6, lineHeight: 20 },
  acc: { marginTop: 2, marginBottom: 14 },
  accWarn: { fontSize: 12.5, color: colors.ink, fontWeight: '700', lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  term: { fontSize: 11.5, color: colors.muted, marginTop: 8, lineHeight: 17 },
  practice: { fontSize: 12, color: colors.mid, textAlign: 'center', marginTop: 10, fontWeight: '600', lineHeight: 18 },
  again: { alignItems: 'center', paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  againTxt: { fontSize: 12.5, color: colors.mid, fontWeight: '600', textDecorationLine: 'underline' },
  foot: {
    paddingHorizontal: 18, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg,
  },
  toolsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  toolsHead: { ...TYPE.label, color: colors.muted, flexShrink: 1 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginBottom: 10 },
  tool: {
    flexDirection: 'row', alignItems: 'center', gap: 6, width: '48.8%',
    backgroundColor: colors.panel2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8,
    borderWidth: 1, borderColor: colors.line,
  },
  toolTxt: { fontSize: 12.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  lead: { fontSize: 13, fontWeight: '700', color: colors.ink, textAlign: 'center', marginBottom: 8 },
  cta: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 15, paddingHorizontal: 12, alignItems: 'center' },
  ctaTxt: { color: colors.onRed, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  price: { fontSize: 11.5, color: colors.muted, textAlign: 'center', marginTop: 6 },
  // 시작 버튼과 거리를 둔다 — 붙어 있어 시작하려다 거절이 눌렸다(10/31 녹화 0:56)
  decline: { alignItems: 'center', minHeight: 44, justifyContent: 'center', marginTop: 14 },
  declineTxt: { fontSize: 14.5, color: colors.ink, fontWeight: '700' },
  // 무료도 똑같은 선택지다(12/29 대표) — 작은 글자로 숨기지 않는다
  free: { minHeight: 48, borderRadius: 26, borderWidth: 1, borderColor: colors.line2 },
  notice: { fontSize: 11, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 12 },
}));
