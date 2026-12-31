/**
 * 내 변화 프로젝트 — 진행 상황 + 4주 체크인.
 *
 *  · 시작 · 지금 · 예상 아바타를 나란히. 지금 몸은 체크인 · 주간 체중으로만 바뀐다.
 *  · 4주가 되면 체크인: 체중(추세값 미리 채움) · 허리 · 선택형 인바디 → 저장 → 서버(aiReport)가 다시 판정하고
 *    리포트를 쓴다. 예상보다 빠름/정상/느림(±10%p), 두 번 연속 느리면 완료 예상을 다시 계산해 몇 개월 늦어졌는지 알린다.
 *  · 허리는 체지방률로 환산하지 않는다 — 기록만 한다.
 *  · 구독이 끝나면 프로젝트는 멈춘다(데이터는 그대로, 다시 구독하면 지금 실측값에서 이어서).
 *  · 36개월을 넘긴 시점의 체크인(재계산으로 기간이 길어진 프로젝트)은 판정 · 예상 진행률 · 리포트를 보이지 않고 기록만 보인다
 *    (12/21 5차 · 통10 — 서버가 36개월 지점의 예상값과 견줘 판정이 틀릴 수 있다. progress.ts checkinOverCap).
 *  · 목표 몸에 닿으면(progress.ts goalReached) 그 체크인 결과가 '목표 몸에 도착했어요'로 바뀌고 실제 진행은 100% 로 보인다.
 *    기간이 끝나면 결과 요약 + 다음 몸(지금 몸으로 다시 계산)으로 이어진다 — 예전 '새 프로젝트 고르기'는 진행 중 카드 화면으로 가서
 *    카드는 안 눌리고 '진행 상황 보기'로 되돌아오는 막다른 길이었다(12/23 실사용 검수).
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Switch, TextInput, View,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, celebrate, haptic, TYPE } from '../../src/ui';
import { CoachHead } from '../../src/components/CoachHead';
import { arrivedTag, markOnce } from '../../src/services/onceNote';
import { dashDate } from '../../src/utils/dateInput';
import { Screen, TopBar, Body, SectionLabel, EmptyState, useSafeBack } from '../../src/components/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppStore } from '../../src/stores/appStore';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { webSwitch } from '../../src/ui/webSwitch';
import { AvatarView } from '../../src/components/body/AvatarView';
import { kg, pct1 } from '../../src/components/body/format';
import { ProgressChart } from '../../src/components/body/ProgressChart';
import { MAX_MONTH_INDEX, TOO_FAST_GUIDE, checkinOverCap, checkinTooFast, elapsedMonths, goalReached, paceAt, projectNow } from '../../src/components/body/progress';
import { NEXT_BODY_ROUTE, NextBody } from '../../src/components/body/NextBody';
import { useKeepBody } from '../../src/stores/keepBody';
import { coordOf } from '../../src/components/body/avatar3d/morph';
import { cellWithHysteresis, toCoord } from '../../src/utils/bodyComp';
import { STATUS_TEXT, TOO_FAST_TEXT, checkinStatus } from '../../src/utils/projection';
import { calcBodyStats, checkInbodyDate, parseNum, trendWeight, weighedOn, validateBodyFat, validateField, validateSmm, validateWaist, weightJump } from '../../src/utils/body';
import { stableDocId } from '../../src/utils/merge';
import { fetchActiveProject, fetchCheckins, fetchReport, saveCheckin } from '../../src/services/bodyService';
import { bodyPct, compVia, cutDone, nutritionPoint, planPct, turnKg } from '../../src/utils/reach';
import { localDate, saveWeight } from '../../src/services/workoutService';
import { requestCheckinReport, SubscriptionRequired } from '../../src/services/aiService';
import { claimReward, fetchReward, rewardLabel, type RewardStatus } from '../../src/services/reward';
import { showAlert } from '../../src/utils/alert';
import type { BodyProject, BodyReport, BodyReportBody, Checkin, CheckinResult, WeightRecord } from '../../src/types';
import { useScreenSize } from '../../src/ui/screenSize';
import { useFieldChain } from '../../src/hooks/useFieldChain';
import { t as tx } from '../../src/i18n';

export default function CheckinScreen() {
  useThemeMode();
  const chain = useFieldChain();
  const router = useRouter();
  const goBack = useSafeBack();
  const { width } = useScreenSize();
  const user = useAuthStore((st) => st.user);
  const project = useAppStore((st) => st.project);
  const checkins = useAppStore((st) => st.checkins);
  const weights = useAppStore((st) => st.weights);
  const profile = useAppStore((st) => st.profile);
  const setCheckins = useAppStore((st) => st.setCheckins);
  const setProject = useAppStore((st) => st.setProject);
  const addWeight = useAppStore((st) => st.addWeight);
  const { pro } = useEntitlement();

  const [report, setReport] = useState<BodyReport | null>(null);
  const [result, setResult] = useState<ResultView | null>(null);
  const keeping = useKeepBody(project ? arrivedTag(project) : null);
  const [w, setW] = useState('');
  const [waist, setWaist] = useState('');
  const [ib, setIb] = useState({ on: false, bf: '', smm: '', date: localDate() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 저장은 됐는데 리포트 요청이 실패한 체크인의 시각 — 다시 누르면 같은 문서로 판정만 다시 받는다(12/21 검수 S2-1: 새 문서가 쌓였다).
  // 화면을 나갔다 와도 이어 쓴다(7차 새7) — 아래 effect 가 서버 목록에서 판정 없는 이번 칸의 체크인을 찾아 채운다.
  // pendingKg: 그 체크인에 넣었던 체중 — 다시 시도할 때 숫자를 바꾸면 체중 기록도 새로 남긴다
  const [pendingAt, setPendingAt] = useState<string | null>(null);
  const [pendingKg, setPendingKg] = useState<number | null>(null);
  // 실패는 경고창 대신 버튼 위 한 줄 + 버튼이 '다시 시도'로(12/21 UX 4-2) — saved: 체크인 문서는 이미 저장됐는지
  const [fail, setFail] = useState<{ saved: boolean; msg: string } | null>(null);
  // 서버 체크인 목록을 받기 전엔 폼을 띄우지 않는다 — 다른 기기에서 이미 한 체크인을 또 할 수 있었다(12/21 검수 S2-5)
  const [loaded, setLoaded] = useState(false);
  // 완주 보상(12/23 대표) — 서버가 켜져 있을 때만 값이 온다. 꺼져 있으면 null 이라 아무것도 안 보인다
  const [reward, setReward] = useState<RewardStatus | null>(null);
  const [claiming, setClaiming] = useState(false);
  const patchUser = useAuthStore((st) => st.patchUser);
  const projectId = project?.id;
  useEffect(() => {
    if (!user || !projectId || !pro) return;
    let live = true;
    fetchReward(projectId).then((r) => { if (live) setReward(r); });
    return () => { live = false; };
  }, [user, projectId, pro, checkins.length]);
  async function claim() {
    if (!projectId || claiming) return;
    setClaiming(true);
    try {
      const out = await claimReward(projectId);
      setReward(out.status);
      if (out.sub) patchUser({ sub: out.sub });
      haptic.success();
    } catch {
      showAlert('오류', tx('보상을 받지 못했어요. 잠시 뒤 다시 해 주세요.'));
    } finally {
      setClaiming(false);
    }
  }

  // 체크인 목록 · 마지막 리포트 — 화면을 열 때 한 번
  useEffect(() => {
    if (!user || !project) return;
    fetchCheckins(user.uid, project.id).then(setCheckins).catch(() => {}).finally(() => setLoaded(true));
  }, [user, project, setCheckins]);

  const now = useMemo(() => (project ? projectNow(project, checkins, weights) : null), [project, checkins, weights]);
  // 목표 몸에 닿았고 식단이 '고정'으로 바뀌었으면 그 칼로리 — 홈 · 식단 탭과 같은 계산(calcBodyStats, 엔진 값).
  // 바뀌는 때: 계획이 고정 구간이거나, 서버가 이 체크인을 도착으로 판정했을 때(project.reachedAt, 12/24)
  const keepKcal = useMemo(() => {
    if (!project || project.status !== 'active' || !(now?.reached || now?.cutDone)) return null;
    if (now.reached && now.nextReady && !project.reachedAt) return null;
    const m = Math.floor((Date.now() - Date.parse(project.startedAt)) / (30.44 * 86_400_000));
    if (nutritionPoint(project, m).phase !== 'keep') return null;
    return calcBodyStats(profile, weights, project)?.kcal ?? null;
  }, [project, now, profile, weights]);
  // 끝났다는 말을 여기서 봤으면 오늘 탭의 코치가 같은 말을 또 하지 않는다(components/CoachMoment.tsx)
  const endTag = project && now?.ended ? arrivedTag(project) : null;
  useEffect(() => { if (user && endTag) void markOnce(user.uid, { finished: endTag }); }, [user, endTag]);
  const lastReportId = now?.latest?.reportId ?? null;
  useEffect(() => {
    if (!lastReportId) return;
    fetchReport(lastReportId).then((r) => r && setReport(r)).catch(() => {});
  }, [lastReportId]);

  // 판정을 못 받고 남은 체크인(리포트 요청 실패 뒤 화면을 나간 경우) — 마지막 판정 뒤에 저장된 것이 있으면 그 문서로 이어 쓴다(7차 새7).
  // 예전엔 다시 들어와 제출하면 새 문서가 하나 더 생겨, 판정 없는 체크인이 쌓이고 서버 코치가 읽는 최근 기록에 끼었다
  const orphan = useMemo(() => {
    if (!project || !loaded) return null;
    const since = now?.latest?.createdAt ?? project.startedAt;
    return checkins
      .filter((c) => c.projectId === project.id && !c.reportId && c.createdAt > since)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }, [project, checkins, loaded, now?.latest?.createdAt]);
  useEffect(() => {
    if (!orphan || pendingAt || result) return;
    setPendingAt(orphan.createdAt);
    setPendingKg(orphan.weightKg);
    setW(String(orphan.weightKg));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orphan]);

  // 체중은 추세값(없으면 직전 체크인 · 시작 체중)으로 미리 채운다
  useEffect(() => {
    if (!project || w) return;
    // 오늘 잰 값이 있으면 그 값 — 평균을 넣어 두니 재지 않은 숫자가 오늘 체중으로 하나 더 저장됐다(12/31)
    const t = weighedOn(weights, localDate()) ?? trendWeight(weights);
    setW(String(t ?? now?.loggedKg ?? now?.latest?.weightKg ?? project.input.weightKg));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  if (!project || !now) {
    return (
      <Screen>
        <TopBar title="내 변화 프로젝트" onBack={goBack} />
        <EmptyState text="진행 중인 프로젝트가 없어요." cta="내 몸 계산하기" onCta={() => router.replace('/project/new')} />
      </Screen>
    );
  }

  const sex = project.input.sex;
  const colW = Math.min(110, (Math.min(width, 480) - 32 - 24) / 3);
  const due = now.dueIn <= 0 && !now.ended;
  // 서버 판정을 받은 체크인만 — 리포트 요청이 실패해 남은 체크인은 기록 · 개수에 넣지 않는다
  const judgedList = checkins.filter((c) => !!c.reportId && c.createdAt >= project.startedAt);
  const totalWeeks = Math.max(1, Math.round((project.months * 30.44) / 7));
  const baseCell = project.track[0]?.cell ?? now.prevCell;
  const endCell = project.end.cell;
  const nowKg = now.nowComp.fmKg + now.nowComp.ffmKg;
  // 시작 → 지금, 실제 값 그대로(체중 · 체지방)
  const changeLine = tx('{kg}kg → {kg2}kg · 체지방 {a}% → {b}%', {
    kg: kg(project.input.weightKg), kg2: kg(nowKg), a: pct1(project.baseline.bfPct), b: pct1(now.nowComp.bfPct),
  });
  const innerW = Math.min(width, 480) - 32 - 34;

  async function submit(confirmed = false) {
    if (!user || !project || !now || busy) return;
    const wErr = validateField('weight', w);
    const waErr = waist.trim() ? validateWaist(waist, project.input.heightCm) : null;
    const bfErr = ib.on ? validateBodyFat(ib.bf) : null;
    const smErr = ib.on ? validateSmm(ib.smm, parseNum(w)) : null;
    const dtErr = ib.on ? checkInbodyDate(ib.date).error : null;
    const first = wErr ?? waErr ?? bfErr ?? smErr ?? dtErr;
    if (first) {
      setErr(first);
      haptic.error();
      return;
    }
    setErr(null);
    // 직전 기록과 너무 다르면 한 번 되묻는다(12/21 검수 S1-3 — 64→46kg 오타가 '계획대로'로 판정되고 고칠 길이 없었다)
    if (!confirmed) {
      const prevAt = now.latest?.createdAt ?? project.startedAt;
      // 날짜는 기기 달력으로 — 아침 체크인이 UTC 로는 전날이라 '직전 기록(전날)'로 보였다(7차 새8)
      const prevDate = Number.isFinite(Date.parse(prevAt)) ? localDate(new Date(prevAt)) : prevAt.slice(0, 10);
      const prevRec: WeightRecord = {
        userId: user.uid, kg: now.latest?.weightKg ?? project.input.weightKg, date: prevDate, createdAt: prevAt,
      };
      const jump = weightJump(parseNum(w), [...weights, prevRec]);
      // 오타 폭은 넘지 않아도 너무 빠른 감량(엔진 기준)이면 저장 전에 한 번 확인한다(12/21 대표 결정 · 몸3)
      const fast = !jump && paceAt(project, checkins, parseNum(w), new Date().toISOString())?.tooFast === true;
      if (jump || fast) {
        const body = jump
          ? tx('직전 기록({date})은 {kg}kg이에요.', { date: jump.lastDate.slice(5).replace('-', '/'), kg: kg(jump.lastKg) })
          : tx('직전 기록({date}) {kg}kg에서 짧은 기간에 많이 줄었어요. 숫자가 맞는지 확인해 주세요.', { date: prevDate.slice(5).replace('-', '/'), kg: kg(prevRec.kg) });
        showAlert(tx('{kg}kg이 맞나요?', { kg: kg(parseNum(w)) }), body, [
          { text: '다시 입력', style: 'cancel' },
          { text: '맞아요', onPress: () => { submit(true); } },
        ]);
        return;
      }
    }
    setBusy(true);
    setFail(null);
    let saved = !!pendingAt;
    try {
      const weightKg = parseNum(w);
      const inbody = ib.on ? { bfPct: parseNum(ib.bf), smmKg: parseNum(ib.smm), date: ib.date } : undefined;
      // 미리 보기 판정 — 서버(aiReport)가 같은 엔진으로 다시 판정해 덮어쓴다
      const via = turnKg(project, Date.parse(now.latest?.createdAt ?? project.startedAt), now.prevComp.fmKg + now.prevComp.ffmKg, weightKg, Date.now(),
        weights.map((x) => ({ t: Date.parse(x.createdAt ?? `${x.date}T23:59:59`), kg: x.kg })));
      const comp = compVia(now.prevComp, project.input.heightCm, weightKg, via, inbody?.bfPct);
      const cell = cellWithHysteresis(sex, comp.bfPct, comp.nffmi, now.prevCell);
      const month = (Date.now() - Date.parse(project.startedAt)) / (30.44 * 86_400_000);
      const exp = planPct(project, month, !!inbody);
      const meas = bodyPct(project, comp, !!inbody, now.nextMonthIndex);
      const createdAt = pendingAt ?? new Date().toISOString();
      const c: Checkin = {
        id: stableDocId(user.uid, createdAt),
        userId: user.uid,
        projectId: project.id,
        date: localDate(),
        createdAt,
        monthIndex: now.nextMonthIndex,
        weightKg,
        ...(waist.trim() ? { waistCm: parseNum(waist) } : {}),
        ...(inbody ? { inbody } : {}),
        comp,
        coord: toCoord(sex, comp.bfPct, comp.nffmi),
        cell,
        expectedProgressPct: exp,
        measuredProgressPct: meas,
        status: checkinStatus(meas, exp),
      };
      await saveCheckin(c);
      saved = true;
      // 체크인 체중은 체중 기록에도 남긴다(추세 · 칼로리 계산이 같이 따라온다) — 다시 시도할 땐 이미 남겼다(숫자를 고쳤으면 고친 값을 새로)
      if ((!pendingAt || pendingKg !== weightKg) && weighedOn(weights, localDate()) !== weightKg) saveWeight(user.uid, weightKg).then(({ record }) => addWeight(record)).catch(() => {});
      setPendingAt(createdAt);
      setPendingKg(weightKg);
      const r = await requestCheckinReport(c.id);
      setPendingAt(null);
      setPendingKg(null);
      const judged: Checkin = {
        ...c, status: r.status, expectedProgressPct: r.expectedProgressPct, measuredProgressPct: r.measuredProgressPct, reportId: r.reportId,
      };
      setCheckins([judged, ...checkins.filter((x) => x.id !== c.id)]);
      setReport(null);
      // 36개월을 넘긴 시점의 체크인은 서버 판정을 화면에 내지 않는다(통10 — 서버가 36개월 지점의 예상값과 견준다)
      // 너무 빠른 감량 — 서버 값(새 서버), 없으면 앱이 같은 엔진 식으로(12/21 대표 결정)
      const fast = checkinTooFast(project, checkins, judged, r.tooFast);
      // 이번 체크인으로 목표 몸에 닿았나 — 직전 판정 체크인(없으면 시작)에서는 아직이었고 지금은 닿았다
      const reached = goalReached(project, comp, !!inbody, judged.monthIndex);
      const arrived = reached && !goalReached(project, now.prevComp, !!now.latest?.inbody, now.latest?.monthIndex ?? 0);
      // 감량 → 고정 → 린매스업 계획 — 감량 목표에 처음 닿은 순간(도착은 아니다, 12/25)
      const cutNow = cutDone(project, comp, !!inbody, judged.monthIndex);
      setResult({
        ...r, cellChanged: cell !== now.prevCell, noVerdict: checkinOverCap(project.startedAt, createdAt), fast,
        reached, arrived, plan: project,
        cutArrived: cutNow && !cutDone(project, now.prevComp, !!now.latest?.inbody, now.latest?.monthIndex ?? 0),
      });
      if (reached) void markOnce(user.uid, { arrived: arrivedTag(project) });
      if (arrived) celebrate(); else haptic.success();
      // 서버가 판정하며 프로젝트를 바꿨을 수 있다(재계산한 트랙 · 도착 표시 reachedAt) — 판정을 받으면 다시 받는다(읽기 1건)
      fetchActiveProject(user.uid).then((p) => p && setProject(p)).catch(() => {});
    } catch (e) {
      if (e instanceof SubscriptionRequired) {
        router.push('/subscribe?f=body_project');
        return;
      }
      haptic.error();
      setFail({ saved, msg: e instanceof Error && e.message ? e.message : '잠시 후 다시 시도해주세요.' });
    } finally {
      setBusy(false);
    }
  }

  // 닿았거나 기간이 끝난 사람이 맨 먼저 볼 것은 그래프가 아니라 도착했다는 말이다(12/29). 방금 체크인한 화면은 자리가 움직이지 않게 그대로
  const chartLast = !result && (now.ended || now.reached);
  // 진행률 — 예상 vs 실제 체중, 단계 띠(10/31 피드백 5절 "진행률 보기")
  const chart = (
    <View style={s.chartBox}>
      <SectionLabel>진행 그래프</SectionLabel>
      <ProgressChart project={project} checkins={judgedList} weights={weights} />
    </View>
  );

  return (
    <Screen>
      <TopBar title="내 변화 프로젝트" meta={tx('{week}주차', { week: Math.min(now.week, totalWeeks) })} onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          <Text style={s.name}>{project.name}</Text>
          <Text style={s.meta}>{tx('{months}개월 프로젝트 · {days}일째', { months: project.months, days: now.days })}</Text>

          <View style={s.trio}>
            {[
              { cell: baseCell, badge: '시작' as const, txt: `${kg(project.input.weightKg)}kg`,
                coord: project.track[0] ? coordOf(sex, project.track[0].bfPct, project.track[0].nffmi) : undefined, bf: project.track[0]?.bfPct },
              { cell: now.nowCell, badge: '지금' as const, txt: `${kg(now.nowComp.fmKg + now.nowComp.ffmKg)}kg`,
                coord: coordOf(sex, now.nowComp.bfPct, now.nowComp.nffmi), bf: now.nowComp.bfPct },
              { cell: endCell, badge: '예상' as const, txt: `${kg(project.end.weightKg)}kg`,
                coord: coordOf(sex, project.end.bfPct, project.end.nffmi), bf: project.end.bfPct },
            ].map((x) => (
              <View key={x.badge} style={s.col}>
                <AvatarView sex={sex} cell={x.cell} coord={x.coord} own bfPct={x.bf} width={colW} badge={x.badge} />
                <Text style={s.colTxt}>{x.txt}</Text>
              </View>
            ))}
          </View>

          {chartLast ? null : chart}

          {!pro && !now.ended ? (
            <View style={s.paused}>
              <Text style={s.pausedTitle}>프로젝트가 멈춰 있어요</Text>
              <Text style={s.pausedTxt}>구독이 끝나 체크인 · 진행률 · AI 코치 · AI 식단이 멈췄어요. 지금 루틴과 기록은 그대로 쓸 수 있고, 다시 구독하면 여기서 이어 가요.</Text>
              <PressableScale style={s.cta} onPress={() => router.push('/subscribe?f=body_project')}>
                <Text style={s.ctaTxt}>이어서 하기</Text>
              </PressableScale>
            </View>
          ) : result ? (
            <Animated.View entering={FadeInDown.duration(300)}>
              <ResultCard r={result} ended={now.ended} changeLine={changeLine} pctNow={project !== result.plan ? now.pct : null} />
            </Animated.View>
          ) : due && !loaded ? (
            <ActivityIndicator style={{ marginTop: 24 }} color={colors.muted} />
          ) : due ? (
            <View style={s.form}>
              <SectionLabel>{tx('{v}번째 체크인', { v: judgedList.length + 1 })}</SectionLabel>
              {/* 36개월을 넘긴 구간 — 예상과 견주지 않는다는 것을 체크인 전에 알린다(통10) */}
              {now.overCap ? <Text style={s.nextTxt}>{tx(OVER_CAP_TXT, { n: MAX_MONTH_INDEX })}</Text> : null}
              <Text style={s.label}>체중 (kg)</Text>
              <TextInput {...chain(0)} style={s.input} keyboardType="decimal-pad" value={w} onChangeText={setW} accessibilityLabel={tx('체중 (kg)')} />
              <Text style={s.label}>허리둘레 (cm) · 선택</Text>
              <TextInput {...chain(1, !ib.on)} style={s.input} keyboardType="decimal-pad" value={waist} onChangeText={setWaist}
                placeholder={tx('그래프로만 기록해요')} placeholderTextColor={colors.placeholder} accessibilityLabel={tx('허리둘레 (cm)')} />
              <View style={s.toggle}>
                <Text style={s.toggleTxt}>인바디 결과가 있어요</Text>
                <Switch value={ib.on} onValueChange={(v) => setIb({ ...ib, on: v })}
                  trackColor={{ false: colors.line2, true: colors.ink }} thumbColor={ib.on ? colors.bg : colors.mid} {...webSwitch(colors.bg)} />
              </View>
              {ib.on ? (
                <View style={s.row2}>
                  <TextInput {...chain(2)} style={[s.input, s.flex]} keyboardType="decimal-pad" value={ib.bf} onChangeText={(v) => setIb({ ...ib, bf: v })}
                    placeholder={tx('체지방률 %')} placeholderTextColor={colors.placeholder} accessibilityLabel={tx('체지방률 (%)')} />
                  <TextInput {...chain(3)} style={[s.input, s.flex]} keyboardType="decimal-pad" value={ib.smm} onChangeText={(v) => setIb({ ...ib, smm: v })}
                    placeholder={tx('골격근량 kg')} placeholderTextColor={colors.placeholder} accessibilityLabel={tx('골격근량 (kg)')} />
                  <TextInput {...chain(4, true)} style={[s.input, s.flex]} value={ib.date} onChangeText={(v) => setIb({ ...ib, date: dashDate(v) })} maxLength={10} keyboardType="number-pad"
                    placeholder="YYYY-MM-DD" placeholderTextColor={colors.placeholder} accessibilityLabel={tx('측정일')} />
                </View>
              ) : null}
              {err ? <Text style={s.err} accessibilityRole="alert">{err}</Text> : null}
              {fail && !busy ? (
                <View accessibilityRole="alert">
                  <Text style={s.err}>{fail.saved ? '체크인은 저장했어요. 리포트를 받지 못했어요.' : '체크인을 저장하지 못했어요.'}</Text>
                  <Text style={s.failMsg}>{fail.msg}</Text>
                </View>
              ) : null}
              <PressableScale style={[s.cta, { marginTop: 16 }]} onPress={() => submit()} disabled={busy} accessibilityLabel={fail ? tx('다시 시도') : tx('체크인하기')}>
                {busy ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.ctaTxt}>{fail ? '다시 시도' : '체크인하기'}</Text>}
              </PressableScale>
              {busy ? <Text style={s.wait}>{now.overCap ? '기록을 저장하는 중이에요' : '예측과 비교하고 리포트를 쓰는 중이에요'}</Text> : null}
            </View>
          ) : now.ended ? null : (
            // 기간이 끝나면 체크인을 더 띄우지 않는다(12/21 검수 S1-2 · S3-7) — 끝난 뒤 안내는 바로 아래 카드
            <View style={s.next}>
              {/* 도착했으면 큰 제목은 도착 — 예전엔 작은 딱지뿐이고 큰 글자는 'D-27'이었다(12/24 재검수) */}
              <Text style={s.nextBig}>{now.reached ? '목표 몸에 도착했어요' : tx('다음 체크인까지 D-{dueIn}', { dueIn: now.dueIn })}</Text>
              <Text style={s.nextTxt}>{now.reached && !now.nextReady
                ? '남은 기간은 이 몸을 지키는 구간이에요. 주에 한 번 체중을 기록해 주세요.'
                : now.cutDone ? '감량 목표에 닿았어요. 고정 기간이 끝날 때까지 이 체중을 지키고, 그다음 린매스업으로 넘어가요.'
                : '그동안 주에 한 번 체중을 기록하면 "지금" 몸이 따라 바뀌어요.'}</Text>
              {/* 도착한 뒤 식단 숫자가 왜 올랐는지 한 줄 — 홈 · 식단 탭은 말없이 유지 칼로리로 바뀐다(12/24 검수) */}
              {now.reached ? <Text style={s.nextTxt}>{tx('다음 체크인까지 D-{dueIn}', { dueIn: now.dueIn })}</Text> : null}
              {keepKcal ? <Text style={s.nextTxt}>{tx('식단은 이 몸을 지키는 칼로리로 바뀌었어요 · 하루 {n}kcal', { n: keepKcal.toLocaleString() })}</Text> : null}
              {reward && !reward.given && reward.why === 'running' ? (
                <Text style={s.rewardHint}>{tx('체크인 {need}번을 채우고 끝까지 하면 구독 {v} 무료 · 지금 {have}번', { need: reward.need, v: rewardText(reward.days), have: Math.min(reward.have, reward.need) })}</Text>
              ) : null}
              <PressableScale style={s.weigh} onPress={() => router.push('/tabs/my?weigh=1')} accessibilityRole="button"
                accessibilityLabel={tx('오늘 체중 기록하기')}>
                <Text style={s.weighTxt}>오늘 체중 기록하기</Text>
              </PressableScale>
            </View>
          )}

          {/* 기간 끝 — 결과 한 줄 + 다음에 누를 것 하나. 닿았으면 다음 몸, 못 닿았으면 지금 몸으로 다시 계산(둘 다 같은 길: 지금 몸 다시 재기 → 목표 몸 4가지).
              구독이 끝난 사람에게도 보인다(계산은 무료).
              서버 상태는 바꾸지 않는다 — 새 프로젝트를 시작하면 서버가 이 프로젝트를 끝낸다 */}
          {now.ended ? (
            <View style={s.next}>
              <Text style={s.doneKicker}>{now.reached ? '프로젝트 완료' : '프로젝트 기간 끝'}</Text>
              {/* 방금 도착했으면 바로 위 결과가 같은 제목과 숫자를 이미 말했다(12/29) */}
              {result?.arrived && now.reached ? null : (
                <>
                  <Text style={s.nextBig}>{now.reached ? '목표 몸에 도착했어요' : tx('목표 몸까지 {pct}%에서 끝났어요', { pct: now.pct })}</Text>
                  <Text style={s.endNum}>{changeLine}</Text>
                </>
              )}
              {reward ? <RewardRow r={reward} busy={claiming} onClaim={claim} /> : null}
              {now.reached ? (
                // 유지하기로 한 사람에게는 지키는 중이라고만 : 큰 빨간 '다음 몸 시작하기'가 그대로 남아 있었다(12/30)
                <NextBody project={project} width={innerW} ready reached bare={!keeping} from={{ weightKg: nowKg, bfPct: now.nowComp.bfPct }} />
              ) : null}
              {now.reached && keeping ? null : (<>
              <PressableScale style={[s.cta, { marginTop: 14 }]} onPress={() => router.push(NEXT_BODY_ROUTE)} accessibilityRole="button"
                accessibilityLabel={now.reached ? tx('다음 몸 시작하기') : tx('지금 몸으로 다시 계산하기')}>
                <Text style={s.ctaTxt}>{now.reached ? '다음 몸 시작하기' : '지금 몸으로 다시 계산하기'}</Text>
              </PressableScale>
              {/* 바로 위 단추의 설명 : '이 몸 유지하기' 아래에 있으면 유지하기를 눌러도 다시 계산하는 줄 안다(12/30) */}
              <Text style={s.endHint}>지금 몸을 다시 확인하고, 갈 수 있는 목표 몸 4가지를 새로 계산해요.</Text>
              {/* 더 바꾸고 싶지 않은 사람의 길(12/29) */}
              {now.reached ? (
                <PressableScale style={s.weigh} onPress={() => router.push('/project/keep')} accessibilityRole="button">
                  <Text style={s.weighTxt}>이 몸 유지하기</Text>
                </PressableScale>
              ) : null}
              </>)}
            </View>
          ) : null}
          {pro && !now.ended && now.reached ? (
            // 도착했고 기간은 남았다 — 다음 몸을 미리 보인다(넘어갈 때면 버튼, 고정 구간이 남았으면 안내)
            <NextBody project={project} width={innerW} ready={now.nextReady} reached
              from={{ weightKg: nowKg, bfPct: now.nowComp.bfPct }} />
          ) : null}
          {chartLast ? chart : null}

          {judgedList.length > 1 ? (
            <View style={s.last}>
              <SectionLabel>체크인 기록</SectionLabel>
              {judgedList.map((c) => {
                // 36개월을 넘긴 시점의 체크인 — 저장된 개월은 36에서 멈춰 있어 실제 개월을 보이고, 판정 대신 '비교 없음'(통10)
                const over = checkinOverCap(project.startedAt, c.createdAt);
                const month = over ? elapsedMonths(project.startedAt, Date.parse(c.createdAt)) ?? c.monthIndex : c.monthIndex;
                return (
                  <View key={c.id} style={s.histRow}>
                    <Text style={s.histDate}>{tx('{monthIndex}개월 · {replace}', { monthIndex: month, replace: c.date.slice(5).replace('-', '/') })}</Text>
                    <Text style={s.histNum}>{tx('{kg}kg · 체지방 {pct1}%', { kg: kg(c.weightKg), pct1: pct1(c.comp.bfPct) })}</Text>
                    <Text style={s.histStatus}>{over ? '비교 없음' : checkinTooFast(project, judgedList, c) ? TOO_FAST_TEXT : STATUS_TEXT[c.status]}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {now.latest && !result && checkinOverCap(project.startedAt, now.latest.createdAt) ? (
            // 36개월을 넘긴 시점의 체크인 — 판정 · 예상 진행률 · 리포트 없이 기록만(통10)
            <View style={s.last}>
              <SectionLabel>지난 체크인</SectionLabel>
              <Text style={s.status}>기록했어요</Text>
              <Text style={s.lastNum}>{tx('{kg}kg · 체지방 {pct1}%', { kg: kg(now.latest.weightKg), pct1: pct1(now.latest.comp.bfPct) })}</Text>
              <Text style={s.nextTxt}>{tx(OVER_CAP_TXT, { n: MAX_MONTH_INDEX })}</Text>
            </View>
          // 기간이 끝났거나 구독이 끝나 멈췄으면 옛 리포트(칭찬 · '다음 체크인까지 지켜 주세요')를 아래에 남기지 않는다(12/24 검수) — 기록 줄은 위에 그대로
          ) : now.latest && !result && pro && !now.ended ? (() => {
            // 너무 빠른 감량이었으면 상태 문구 대신 '속도가 너무 빨라요', 그 판정이 없는 옛 리포트(칭찬일 수 있다)는 앱의 안내로(12/21)
            const rep = report && report.checkinId === now.latest.id ? report : null;
            const fast = checkinTooFast(project, judgedList, now.latest, rep?.judged?.tooFast);
            const statusText = fast ? TOO_FAST_TEXT : STATUS_TEXT[now.latest.status];
            const body = fast && rep?.judged?.tooFast !== true ? TOO_FAST_GUIDE : rep?.report ?? null;
            // 목표 몸에 닿은 체크인은 실제 진행을 100 으로(홈 · 내 몸과 같은 숫자)
            const measured = goalReached(project, now.latest.comp, !!now.latest.inbody, now.latest.monthIndex) ? 100 : Math.round(now.latest.measuredProgressPct);
            return (
              <View style={s.last}>
                <SectionLabel>지난 체크인</SectionLabel>
                <Text style={s.status}>{statusText}</Text>
                <Text style={s.lastNum}>{rep?.judged?.recalculated ? tx('체지방 {pct1}%', { pct1: pct1(now.latest.comp.bfPct) }) : tx('예상 진행 {expectedProgressPct}% · 실제 {measuredProgressPct}%  · 체지방 {pct1}%', { expectedProgressPct: Math.round(now.latest.expectedProgressPct), measuredProgressPct: measured, pct1: pct1(now.latest.comp.bfPct) })}</Text>
                {body ? <ReportBody r={body} statusText={statusText} noNext={now.ended} /> : null}
              </View>
            );
          })() : null}
        </Body>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** 36개월을 넘긴 구간의 체크인에 판정 대신 보이는 글(통10) — {n} = 서버가 판정할 수 있는 마지막 개월 */
const OVER_CAP_TXT = '{n}개월이 넘은 구간은 예상 진행과 비교하지 않아요. 기록은 그대로 남아요.';

/**
 * 체크인 결과 화면 값. reached: 이 체크인의 몸이 목표 몸에 닿았다(실제 진행 100), arrived: 이번에 처음 닿았다(도착 순간)
 */
type ResultView = CheckinResult & { /** 판정하던 때의 계획. 다시 계산한 새 계획이 오면 달라진다 */ plan: BodyProject; cellChanged: boolean; noVerdict: boolean; fast: boolean; reached: boolean; arrived: boolean;
  /** 감량 목표에 이번에 처음 닿았다(감량 → 고정 → 린매스업 계획) */
  cutArrived: boolean };

function ResultCard({ r, ended, changeLine, pctNow }: { r: ResultView; ended: boolean; changeLine: string; pctNow: number | null }) {
  useThemeMode();
  if (r.noVerdict) {
    // 판정 문구 · 예상 진행률 · 리포트(판정으로 쓴 글)를 내지 않는다. 재계산됐으면 그 사실만 — 개월 수는 36개월 기준으로 세어 틀릴 수 있다
    return (
      <View style={s.result}>
        <Text style={s.status}>기록했어요</Text>
        <Text style={s.nextTxt}>{tx(OVER_CAP_TXT, { n: MAX_MONTH_INDEX })}</Text>
        {r.recalculated ? <Text style={s.recalc}>완료 예상을 지금 몸 기준으로 다시 계산했어요</Text> : null}
      </View>
    );
  }
  const statusText = r.fast ? TOO_FAST_TEXT : STATUS_TEXT[r.status];
  // 도착 순간 — 판정 문구 자리에 '목표 몸에 도착했어요' + 시작 → 지금.
  // 너무 빠른 감량으로 닿았으면 경고를 가리지 않고 바로 아래 줄에 둔다(12/24: 딱지 '목표 몸 도착' 밑에 제목 '속도가 너무 빨라요'가 와서 엇갈렸다)
  const arrivedHead = r.arrived;
  const fastUnder = arrivedHead && r.fast;
  // 닿은 순간에는 코치가 상자 위에 선다(12/29) : 제목은 코치 옆 하나만
  const box = (
    <View style={[s.result, arrivedHead && { marginTop: 0 }]}>
      {r.arrived ? null : r.cutArrived ? <Text style={s.doneKicker}>감량 목표 도착</Text> : r.cellChanged && r.status !== 'behind' && !r.fast ? <Text style={s.changed}>한 단계 변했어요</Text> : null}
      {arrivedHead ? null : <Text style={s.status}>{statusText}</Text>}
      {arrivedHead ? <Text style={s.endNum}>{changeLine}</Text> : null}
      {/* 다시 계산했으면 % 도 새 계획 기준으로 하나만. 옛 계획의 38% 를 보고 홈에 가면 64% 였다(12/29) */}
      {r.recalculated ? (pctNow === null ? null : <Text style={s.lastNum}>{tx('새 계획으로 목표 몸까지 {pct}%', { pct: pctNow })}</Text>)
        : <Text style={s.lastNum}>{tx('예상 진행 {expectedProgressPct}% · 실제 {measuredProgressPct}%', { expectedProgressPct: Math.round(r.expectedProgressPct), measuredProgressPct: r.reached ? 100 : Math.round(r.measuredProgressPct) })}</Text>}
      {r.recalculated ? (
        <Text style={s.recalc}>
          {r.recalculated.delayMonths > 0
            ? tx('완료 예상이 {delayMonths}개월 늦어졌어요 (전체 {months}개월)', { delayMonths: r.recalculated.delayMonths, months: r.recalculated.months })
            : tx('완료 예상을 지금 몸 기준으로 다시 계산했어요 (전체 {months}개월)', { months: r.recalculated.months })}
        </Text>
      ) : null}
      {/* 너무 빠른 감량인데 서버가 그 판정을 모르면(예전 서버) 서버 글(칭찬일 수 있다) 대신 앱의 안내 */}
      <ReportBody r={r.fast && r.tooFast !== true ? TOO_FAST_GUIDE : r.report} statusText={fastUnder ? undefined : statusText} noNext={ended} />
    </View>
  );
  return arrivedHead ? <View><CoachHead title="목표 몸에 도착했어요" />{box}</View> : box;
}

/**
 * statusText: 바로 위에 이미 보인 상태 문구 — 리포트 헤드라인이 같으면(템플릿) 두 번 쓰지 않는다.
 * noNext: 기간이 끝난 프로젝트 — '다음 4주'는 보이지 않는다(다음 체크인이 없다)
 */
function ReportBody({ r, statusText, noNext }: { r: BodyReportBody; statusText?: string; noNext?: boolean }) {
  useThemeMode();
  return (
    <View style={s.report}>
      {r.headline && r.headline !== statusText ? <Text style={s.headline}>{r.headline}</Text> : null}
      {r.wins.length ? <Text style={s.repLabel}>잘한 점</Text> : null}
      {r.wins.map((t) => <Text key={t} style={s.repItem}>· {t}</Text>)}
      {r.adjust.length ? <Text style={s.repLabel}>바꿀 점</Text> : null}
      {r.adjust.map((t) => <Text key={t} style={s.repItem}>· {t}</Text>)}
      {r.nextFocus && !noNext ? (
        <>
          <Text style={s.repLabel}>다음 4주</Text>
          <Text style={s.repItem}>{r.nextFocus}</Text>
        </>
      ) : null}
    </View>
  );
}

/** 30일 → '1개월', 45일 → '45일' */
function rewardText(days: number): string {
  const v = rewardLabel(days);
  return v.unit === 'month' ? tx('{n}개월', { n: v.n }) : tx('{n}일', { n: v.n });
}

/**
 * 완주 보상 한 줄(기간이 끝난 카드 안) — 받을 수 있으면 '받기', 받았으면 받은 내용, 조건이 모자라면 이유 한 줄.
 * 큰 버튼(다음 몸)은 그대로 하나다 — 이쪽은 테두리 버튼으로 작게 둔다.
 */
function RewardRow({ r, busy, onClaim }: { r: RewardStatus; busy: boolean; onClaim: () => void }) {
  const what = tx('구독 {v} 무료', { v: rewardText(r.given?.days ?? r.days) });
  if (r.given) {
    const g = r.given;
    const sub = g.mode === 'store_pending' ? tx('스토어 결제일에 반영하는 중이에요.')
      : g.mode === 'extended' && g.expiresAt ? tx('구독이 {date}까지 늘었어요.', { date: dashDate(g.expiresAt.slice(0, 10)) })
        : tx('받았어요.');
    return (
      <View style={s.reward}>
        <View style={{ flex: 1 }}>
          <Text style={s.rewardKicker}>완주 보상</Text>
          <Text style={s.rewardBig}>{what}</Text>
          <Text style={s.rewardSub}>{sub}</Text>
        </View>
      </View>
    );
  }
  if (r.ok) {
    return (
      <View style={s.reward}>
        <View style={{ flex: 1 }}>
          <Text style={s.rewardKicker}>완주 보상</Text>
          <Text style={s.rewardBig}>{what}</Text>
          <Text style={s.rewardSub}>끝까지 하셨어요. 지금 쓰는 구독에 이어 붙여 드려요.</Text>
        </View>
        <PressableScale style={s.rewardBtn} onPress={onClaim} disabled={busy} accessibilityRole="button" accessibilityLabel={tx('완주 보상 받기')}>
          {busy ? <ActivityIndicator color={colors.ink} /> : <Text style={s.rewardBtnTxt}>받기</Text>}
        </PressableScale>
      </View>
    );
  }
  if (r.why === 'checkins' || r.why === 'left') {
    return (
      <View style={s.reward}>
        <Text style={[s.rewardSub, { flex: 1, marginTop: 0 }]}>{tx('완주 보상(구독 {v} 무료)은 체크인을 {need}번 이상 했을 때 드려요. 이번엔 {have}번이었어요.', { v: rewardText(r.days), need: r.need, have: r.have })}</Text>
      </View>
    );
  }
  return null;
}

const s = themed(() => StyleSheet.create({
  chartBox: { marginTop: 18 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  histDate: { fontSize: 12, color: colors.muted, width: 82 },
  histNum: { fontSize: 13, color: colors.ink, fontWeight: '700', flex: 1 },
  histStatus: { fontSize: 11.5, color: colors.mid, fontWeight: '700' },
  name: { fontSize: 21, fontWeight: '800', color: colors.ink, marginTop: 4 },
  meta: { fontSize: 12.5, color: colors.muted, marginTop: 4 },
  trio: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, marginBottom: 6 },
  col: { alignItems: 'center', flex: 1 },
  colTxt: { fontSize: 12.5, color: colors.mid, marginTop: 6, fontWeight: '700' },
  form: { marginTop: 14 },
  label: { fontSize: 12, color: colors.muted, marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.ink,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  toggleTxt: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  row2: { flexDirection: 'row', gap: 6, marginTop: 8 },
  flex: { flex: 1, fontSize: 13, paddingHorizontal: 10 },
  err: { fontSize: 12.5, color: colors.wrong, marginTop: 10 },
  wait: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 },
  failMsg: { fontSize: 12, color: colors.muted, marginTop: 4 },
  cta: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 15, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  ctaTxt: { color: colors.onRed, fontSize: 15, fontWeight: '800' },
  next: { marginTop: 14, backgroundColor: colors.panel, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line },
  nextBig: { fontSize: 18, fontWeight: '800', color: colors.ink },
  nextTxt: { fontSize: 12.5, color: colors.muted, marginTop: 6, lineHeight: 18 },
  doneKicker: { fontSize: 12, fontWeight: '800', color: colors.redText, marginBottom: 6 },
  endNum: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 8, fontVariant: ['tabular-nums'] },
  endHint: { fontSize: 12, color: colors.muted, marginTop: 10, lineHeight: 17, textAlign: 'center' },
  weigh: { marginTop: 12, alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel2 },
  weighTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  rewardHint: { fontSize: 12.5, color: colors.ink, marginTop: 8, fontWeight: '600' },
  reward: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rewardKicker: { fontSize: 12, fontWeight: '800', color: colors.redText },
  rewardBig: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 3 },
  rewardSub: { fontSize: 12, color: colors.muted, marginTop: 3, lineHeight: 17 },
  rewardBtn: { minHeight: 44, minWidth: 76, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  rewardBtnTxt: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  paused: { marginTop: 14, backgroundColor: colors.panel, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line2, gap: 8 },
  pausedTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  pausedTxt: { fontSize: 12.5, color: colors.muted, lineHeight: 19 },
  last: { marginTop: 18 },
  result: { marginTop: 14, backgroundColor: colors.panel, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line2 },
  changed: { fontSize: 12, fontWeight: '800', color: colors.good, marginBottom: 6 },
  status: { fontSize: 18, fontWeight: '800', color: colors.ink },
  lastNum: { fontSize: 12.5, color: colors.mid, marginTop: 4 },
  recalc: { fontSize: 13, color: colors.pr, fontWeight: '700', marginTop: 8, lineHeight: 19 },
  report: { marginTop: 12, gap: 3 },
  headline: { fontSize: 15, fontWeight: '800', color: colors.ink, lineHeight: 22 },
  repLabel: { ...TYPE.label, color: colors.muted, marginTop: 10 },
  repItem: { fontSize: 13, color: colors.mid, lineHeight: 20 },
}));
