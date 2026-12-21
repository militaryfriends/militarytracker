import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, ScrollView, StyleSheet, ActivityIndicator, AppState, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale, PRESS_SCALE } from '../../src/ui';
import { showAlert } from '../../src/utils/alert';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { calcBodyStats, effectiveWeight, FOOD_LABEL, goalLabel } from '../../src/utils/body';
import { generateDiet, SubscriptionRequired, QuotaExceeded } from '../../src/services/aiService';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { ProLock, ProBadge } from '../../src/components/ProLock';
import { saveProfile } from '../../src/services/authService';
import { localDate } from '../../src/services/workoutService';
import { SourcesLink } from '../../src/components/SourcesLink';
import { TabFade } from '../../src/components/TabBar';
import { t, tr } from '../../src/i18n';
import { syncMeals } from '../../src/services/mealService';
import { flushPendingMeals, pendingMealMarks, removeMealEverywhere } from '../../src/services/mealSync';
import { hasAiConsent } from '../../src/services/aiConsent';
import { oneAtATime, shouldRefetch, type RefetchResult } from '../../src/utils/mealRefetch';
import { hasReusable } from '../../src/utils/mealReuse';
import type { MealRecord } from '../../src/types';

/** 이 일수가 지나면 식단을 다시 구성하도록 권유한다 */
const DIET_STALE_DAYS = 7;
/**
 * 당겨서 새로고침 표시가 도는 최대 시간 — 서버 읽기(getDocsFromServer)에는 제한 시간이 없어, 연결이 물려 답이 안 오면
 * 표시가 끝없이 돈다. 대기열 올리기(최대 8초) + 읽기를 넉넉히 덮는 값. 넘으면 표시를 멈추고 못 읽었다고 알린다(읽기는 뒤에서 이어진다).
 */
const REFRESH_MAX_MS = 12_000;

const daysSince = (iso?: string): number | null => {
  if (!iso) return null;
  const d = new Date(iso).getTime();
  if (!Number.isFinite(d)) return null;
  return Math.floor((Date.now() - d) / 86_400_000);
};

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
  const user = useAuthStore((s) => s.user);
  const patchUser = useAuthStore((s) => s.patchUser);
  const hydrating = useAuthStore((s) => s.hydrating);
  const profile = useAppStore((s) => s.profile);
  const weights = useAppStore((s) => s.weights);
  // 진행 중인 내 변화 프로젝트가 있으면 칼로리 · 단백질은 지금 단계 값(엔진)
  const bodyProject = useAppStore((s) => s.project);
  const diet = useAppStore((s) => s.diet);
  const dietLoading = useAppStore((s) => s.dietLoading);
  const setDiet = useAppStore((s) => s.setDiet);
  const setDietLoading = useAppStore((s) => s.setDietLoading);
  const setProfile = useAppStore((s) => s.setProfile);
  const { can } = useEntitlement();
  // 목표 칼로리·매크로는 계속 무료다. 구독으로 열리는 건 '하루 식단 구성'.
  const canDiet = can('ai_diet');
  // 사진으로 기록(맥스, 12/15) — 오늘 먹은 것
  const canPhoto = can('photo_meal');
  const meals = useAppStore((s) => s.meals);
  const setMeals = useAppStore((s) => s.setMeals);
  // 누르면 그 끼니의 음식별 양 · kcal · 단백질을 펼친다(12/21 — 누르자마자 삭제 확인창이 뜨던 것)
  const [open, setOpen] = useState<string | null>(null);
  const today = localDate();
  const todayMeals = meals.filter((m) => m.date === today && m.userId === user?.uid);
  const eaten = todayMeals.reduce((a, m) => a + m.kcal, 0);
  const eatenP = todayMeals.reduce((a, m) => a + m.p, 0);
  // 다시 담을 기록이 있을 때만 '최근 먹은 것 다시 담기'를 보인다 — 식사 가이드에 '최근' 탭이 생기는 조건과 같다
  const canReuse = useMemo(() => hasReusable(meals, user?.uid), [meals, user?.uid]);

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
      const ms = await syncMeals(uid, st.meals, 60, pendingMealMarks(uid));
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

  function askDelete(m: MealRecord) {
    showAlert('이 기록을 지울까요?', t('{t} · {n}kcal', { t: m.t, n: m.kcal }), [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기', style: 'destructive',
        onPress: () => {
          setOpen(null);
          removeMealEverywhere(m)
            .then((r) => { if (r === 'queued') showAlert('지웠어요', '연결이 돌아오면 서버에서도 지워요.'); })
            .catch(() => showAlert('지우지 못했어요', '잠시 후 다시 해 주세요.'));
        },
      },
    ]);
  }

  const st = calcBodyStats(profile, weights, bodyProject);
  const eff = effectiveWeight(profile, weights);
  const age = daysSince(diet?.createdAt);
  const stale = age !== null && age >= DIET_STALE_DAYS;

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
    try {
      // 진행 중인 프로젝트가 있으면 서버가 지금 단계의 칼로리 · 끼니별 숫자를 정한다
      const next = await generateDiet(profile, st ?? undefined, bodyProject?.status === 'active' ? { projectId: bodyProject.id } : undefined);
      if (next.src === 'AI' || !diet) setDiet({ ...next, createdAt: new Date().toISOString() });
      // AI 동의를 거절한 경우는 연결 문제가 아니다(12/21 검수 S3-10)
      else if (!(await hasAiConsent())) showAlert('AI 동의가 필요해요', '내 몸 › 설정에서 동의하면 조건에 맞게 새로 구성해요.');
      else { showAlert('연결 실패', '식단을 새로 구성하지 못했습니다. 기존 식단을 유지합니다.'); setDietFail(t('새로 구성하지 못해 지금 식단을 그대로 뒀어요. 연결을 확인하고 다시 구성을 눌러 주세요.')); }
    } catch (e) {
      // 화면을 띄워 둔 사이에 구독이 끝난 경우
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=ai_diet');
      else if (e instanceof QuotaExceeded) showAlert('오늘 한도 초과', e.message);
      else { showAlert('오류', '식단을 구성하지 못했습니다. 잠시 후 다시 시도해주세요.'); setDietFail(t('식단을 구성하지 못했어요. 잠시 후 위 버튼으로 다시 해 주세요.')); }
    } finally {
      setDietLoading(false);
    }
  }

  async function applyTrendWeight() {
    if (!user || !profile || !eff?.trend) return;
    const next = { ...profile, weight: String(eff.trend) };
    try {
      await saveProfile(user.uid, next);
      setProfile(next);
      patchUser({ profile: next });
      showAlert('기준 체중 갱신', t('{trend}kg으로 갱신했습니다. 목표 칼로리가 다시 계산됩니다.', { trend: eff.trend }));
    } catch {
      showAlert('오류', '저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
    }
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

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <Text style={s.title}>식단</Text>
        <Text style={s.meta} numberOfLines={1}>{st.tagline}</Text>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false}
        refreshControl={(
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mid}
            colors={[colors.mid]} progressBackgroundColor={colors.panel} />
        )}>
        {/* 계산 근거 — 숫자의 출처와 수정 경로 */}
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.basisCard} onPress={() => router.push('/profile/edit')}>
          <View style={{ flex: 1 }}>
            <Text style={s.basisLabel}>계산 기준</Text>
            <Text style={s.basisMain}>{t('{weightUsed}kg · {height}cm · {age}세 · {goalLabel}', { weightUsed: st.weightUsed, height: profile.height, age: profile.age, goalLabel: goalLabel(profile, bodyProject) })}</Text>
            <Text style={s.basisSub}>
              {st.weightSrc === 'project'
                ? '내 변화 프로젝트의 이번 달 예상 체중 기준 — 단계가 바뀌면 칼로리도 따라 바뀌어요'
                : st.weightSrc === 'trend'
                ? t('최근 체중 기록의 추세값 · 기준 {baseline}kg', { baseline: eff?.baseline })
                : '내 정보에 저장된 기준 체중'}
            </Text>
          </View>
          <Text style={s.basisChev}>›</Text>
        </PressableScale>
        <SourcesLink style={{ marginTop: -4, marginBottom: 8 }} />

        {/* 기준 체중과 추세가 벌어졌을 때만. 프로젝트 예상 체중으로 계산 중이면 갱신해도 칼로리가 안 바뀌어 숨긴다(몸16, 내 몸 탭과 같게) */}
        {eff?.shouldUpdate && st.weightSrc !== 'project' && (
          <View style={s.driftBox}>
            <Text style={s.driftTxt}>
              {t('최근 추세 {trend}kg 로 기준({baseline}kg)과 {drift}kg 차이가 납니다.', { trend: eff.trend, baseline: eff.baseline, drift: Math.abs(eff.drift) })}
            </Text>
            <PressableScale style={s.driftBtn} onPress={applyTrendWeight}>
              <Text style={s.driftBtnTxt}>기준 체중 갱신</Text>
            </PressableScale>
          </View>
        )}

        <Text style={s.sectionLabel}>하루 목표</Text>
        <View style={s.macroRow}>
          <MacroCard value={st.kcal.toLocaleString()} unit="" label="목표 kcal" />
          <MacroCard value={`${st.protein}`} unit="g" label="단백질" />
          <MacroCard value={`${st.carb}`} unit="g" label="탄수화물" />
          <MacroCard value={`${st.fat}`} unit="g" label="지방" />
        </View>
        {/* 계산 근거 — 감이 아니라 계산으로: 유지 칼로리 ± 목표 조정 = 하루 목표 */}
        <View style={s.calcRow} accessible accessibilityLabel={t('유지 칼로리 {tdee}, 조정 {v}, 하루 목표 {n}킬로칼로리', { tdee: st.tdee, v: st.kcal - st.tdee, n: st.kcal })}>
          <View style={s.calcCell}><Text style={s.calcNum}>{st.tdee.toLocaleString()}</Text><Text style={s.calcLabel}>유지 칼로리</Text></View>
          <Text style={s.calcOp}>{st.kcal - st.tdee >= 0 ? '+' : '−'}</Text>
          <View style={s.calcCell}><Text style={s.calcNum}>{Math.abs(st.kcal - st.tdee).toLocaleString()}</Text><Text style={s.calcLabel}>{st.kcal - st.tdee >= 0 ? '증량 조정' : '감량 조정'}</Text></View>
          <Text style={s.calcOp}>=</Text>
          <View style={s.calcCell}><Text style={[s.calcNum, s.calcHi]}>{st.kcal.toLocaleString()}</Text><Text style={s.calcLabel}>하루 목표</Text></View>
        </View>
        <Text style={s.tdeeTxt}>{t('유지 칼로리(TDEE) 약 {n}kcal · Mifflin-St Jeor × 활동계수 {activityFactor}(주 {days}일) · BMI {bmi} ({bodyType})', { n: Number(st.tdee).toLocaleString('ko-KR'), activityFactor: st.activityFactor, days: profile.days, bmi: st.bmi, bodyType: st.bodyType })}</Text>

        {/* 오늘 먹은 것 — 사진으로 기록(맥스). 숫자는 서버 표로 계산한 추정값 */}
        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>오늘 먹은 것</Text>
        </View>
        {todayMeals.length > 0 && (
          <View style={s.eatCard}>
            <View style={s.eatHead}>
              <Text style={[s.eatNum, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{eaten.toLocaleString()}<Text style={s.eatOf}>{t(' / {n}kcal', { n: st.kcal.toLocaleString() })}</Text></Text>
              <View style={s.estBadge}><Text style={s.estTxt}>추정</Text></View>
            </View>
            <Text style={s.eatSub}>
              {eaten <= st.kcal
                ? t('목표까지 약 {n}kcal 남았어요 · 단백질 {p}g / {pt}g', { n: (st.kcal - eaten).toLocaleString(), p: eatenP, pt: st.protein })
                : t('목표보다 약 {n}kcal 더 먹었어요 · 단백질 {p}g / {pt}g', { n: (eaten - st.kcal).toLocaleString(), p: eatenP, pt: st.protein })}
            </Text>
            <View style={s.eatBar}><View style={[s.eatFill, { width: `${Math.min(100, Math.round((eaten / Math.max(1, st.kcal)) * 100))}%` }]} /></View>
            {todayMeals.map((m) => {
              const on = open === m.createdAt;
              return (
                <View key={m.createdAt}>
                  <PressableScale scaleTo={PRESS_SCALE.card} style={s.eatRow} onPress={() => setOpen(on ? null : m.createdAt)}
                    accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityHint={t('누르면 음식별 양과 칼로리를 볼 수 있어요')}>
                    <Text style={s.eatT}>{m.t}</Text>
                    <Text style={s.eatItems} numberOfLines={2}>{m.items.map((i) => tr(i.n)).join(', ')}</Text>
                    <Text style={s.eatK}>{t('{n}kcal', { n: m.kcal.toLocaleString() })}</Text>
                    <Ionicons name={on ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
                  </PressableScale>
                  {on && (
                    <View style={s.eatDetail}>
                      {m.items.map((i, j) => (
                        <View key={j} style={s.eatItemRow}>
                          <Text style={s.eatItemName} numberOfLines={2}>{tr(i.n)}</Text>
                          <Text style={s.eatItemQty}>{`${Number.isInteger(i.q) ? i.q : i.q.toFixed(1)}${tr(i.u)}`}</Text>
                          <Text style={s.eatItemNum}>{t('{kcal}kcal · 단백질 {p}g', { kcal: i.kcal, p: i.p })}</Text>
                        </View>
                      ))}
                      <PressableScale style={s.eatDel} onPress={() => askDelete(m)} accessibilityRole="button" accessibilityLabel={t('이 기록 지우기')}>
                        <Ionicons name="trash-outline" size={14} color={colors.muted} />
                        <Text style={s.eatDelTxt}>이 기록 지우기</Text>
                      </PressableScale>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
        <PressableScale scaleTo={PRESS_SCALE.card} style={[s.photoBtn, { marginBottom: 10 }]} onPress={() => router.push(canPhoto ? '/meal' : '/subscribe?f=photo_meal')}
          accessibilityRole="button">
          <Ionicons name="camera-outline" size={20} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <Text style={s.linkTitle}>사진으로 기록</Text>
            <Text style={s.linkSub}>{canPhoto ? t('찍으면 음식 · 양을 어림해 칼로리를 추정해요') : t('맥스 요금제 — 찍으면 칼로리를 추정해 기록해요')}</Text>
          </View>
          <Text style={s.basisChev}>›</Text>
        </PressableScale>

        {/* 식사 가이드(12/21) — 집밥 · 자취 · 편의점 · 프랜차이즈 · 식당에서 이번 끼니에 뭘 얼마나. 고른 조합은 그대로 기록된다 */}
        <PressableScale scaleTo={PRESS_SCALE.card} style={[s.photoBtn, canReuse && s.photoBtnJoined]} onPress={() => router.push('/eat')} accessibilityRole="button">
          <Ionicons name="restaurant-outline" size={20} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <Text style={s.linkTitle}>어디서 먹어요?</Text>
            <Text style={s.linkSub}>{t('집밥 · 편의점 · 프랜차이즈에서 내 기준에 맞는 조합을 골라 기록해요')}</Text>
          </View>
          <Text style={s.basisChev}>›</Text>
        </PressableScale>
        {/* 지난 기록이 있을 때만 — 식사 가이드의 '최근' 탭으로 바로 간다(12/21). 기록이 없으면 줄 자체가 없다 */}
        {canReuse ? (
          <PressableScale haptic="select" style={s.reuseLink} onPress={() => router.push('/eat?tab=recent' as never)} accessibilityRole="button">
            <Ionicons name="time-outline" size={15} color={colors.muted} />
            <Text style={s.reuseTxt}>최근 먹은 것 다시 담기</Text>
            <Text style={s.reuseChev}>›</Text>
          </PressableScale>
        ) : null}

        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>하루 식단</Text>
          {!canDiet && <ProBadge style={{ marginBottom: 12 }} />}
          <Text style={s.sectionSub}>{t('{FOOD_LABEL} 기준 {v} {v2}', { FOOD_LABEL: FOOD_LABEL[profile.food], v: diet?.src === 'AI' ? ' · AI 구성' : '', v2: age !== null ? t(' · {v} 구성', { v: age === 0 ? '오늘' : t('{age}일 전', { age }) }) : '' })}</Text>
        </View>

        {stale && (
          <View style={s.staleBox}>
            <Text style={s.staleTxt}>{t('{age}일 전에 만든 식단입니다. 체중이나 목표가 바뀌었다면 다시 구성하세요.', { age })}</Text>
          </View>
        )}

        {diet ? (
          <>
            {diet.meals.map((m, i) => (
              <View key={i} style={s.mealCard}>
                <View style={s.mealTimeWrap}><Text style={s.mealTime}>{m.t}</Text></View>
                <View style={s.mealBody}>
                  <Text style={s.mealMenu}>{m.m}</Text>
                  <Text style={s.mealKcal}>{m.k}</Text>
                </View>
              </View>
            ))}
            {diet.tip ? (
              <View style={s.tipCard}><Text style={s.tipTxt}>{diet.tip}</Text></View>
            ) : null}
          </>
        ) : canDiet ? (
          <View style={s.emptyMeal}>
            <Text style={s.emptyMealTxt}>{t('체형 · 목표 · 식사 환경에 맞는\n하루 식단을 구성합니다.')}</Text>
          </View>
        ) : (
          <ProLock
            feature="ai_diet"
            desc={t('목표 {n}kcal · 단백질 {protein}g 에 맞춰 {FOOD_LABEL} 기준 하루 식단을 구성합니다.', { n: st.kcal, protein: st.protein, FOOD_LABEL: FOOD_LABEL[profile.food] })}
          />
        )}

        {(canDiet || diet) && (
          <PressableScale dimDisabled={false}
            style={[s.genBtn, diet && !stale && s.genGhost, dietLoading && s.genOff]}
            onPress={genDiet}
            disabled={dietLoading}
          >
            {dietLoading ? (
              <ActivityIndicator color={diet && !stale ? colors.mid : colors.bg} />
            ) : (
              <Text style={[s.genTxt, diet && !stale && s.genTxtGhost]}>
                {diet ? '다시 구성' : '식단 생성'}
              </Text>
            )}
          </PressableScale>
        )}
        {(canDiet || diet) && dietLoading ? <DietWaitNote hasDiet={!!diet} /> : null}
        {(canDiet || diet) && !dietLoading && dietFail ? <Text style={s.dietNote} accessibilityLiveRegion="polite">{dietFail}</Text> : null}

        {/* 막다른 길 방지 — 다음 행동 */}
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.linkRow} onPress={() => router.push('/tabs/coach')} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.linkTitle}>AI 코치에게 물어보기</Text>
            <Text style={s.linkSub}>대체 음식, 외식 메뉴, 보충제 등</Text>
          </View>
          <Text style={s.basisChev}>›</Text>
        </PressableScale>

        <Text style={s.notice}>일반적 영양 가이드이며 의학적 조언이 아닙니다.</Text>
      </ScrollView>
      <TabFade />
    </SafeAreaView>
  );
}

function MacroCard({ value, unit, label }: { value: string; unit: string; label: string }) {
  useThemeMode();
  return (
    <View style={s.mbox} accessible accessibilityLabel={`${tr(label)} ${value}${unit}`}>
      {/* 4열 타일에서 '2713kcal' 이 단어 중간에서 줄바꿈되던 것 — 한 줄로 고정하고 폭에 맞춰 줄인다 */}
      <Text style={s.mboxVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value}<Text style={s.mboxUnit}>{unit}</Text>
      </Text>
      <Text style={s.mboxLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  eatCard: { borderRadius: 22, padding: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  eatHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eatNum: { fontFamily: FONT.num, fontSize: 30, color: colors.ink },
  eatOf: { fontFamily: FONT.num, fontSize: 18, color: colors.muted },
  estBadge: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  estTxt: { fontSize: 10.5, fontWeight: '700', color: colors.mid },
  eatSub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  eatBar: { height: 6, borderRadius: 3, backgroundColor: colors.panel2, marginTop: 10, marginBottom: 6, overflow: 'hidden' },
  eatFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  eatRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  eatT: { fontSize: 12, fontWeight: '700', color: colors.muted, width: 34 },
  eatItems: { flex: 1, fontSize: 13.5, color: colors.ink },
  eatK: { fontFamily: FONT.num, fontSize: 15, color: colors.ink },
  eatDetail: { paddingLeft: 44, paddingBottom: 10, gap: 6 },
  eatItemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eatItemName: { flex: 1, fontSize: 12.5, color: colors.mid },
  eatItemQty: { fontFamily: FONT.num, fontSize: 13, color: colors.mid },
  eatItemNum: { fontSize: 11.5, color: colors.muted },
  eatDel: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 4, paddingVertical: 6 },
  eatDelTxt: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  photoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 22,
  },
  // '최근 먹은 것 다시 담기' 줄이 바로 아래 붙을 때 — 카드 아래 여백은 그 줄(44pt)이 대신한다
  photoBtnJoined: { marginBottom: 0 },
  reuseLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, marginBottom: 8 },
  reuseTxt: { fontSize: 12.5, color: colors.mid, fontWeight: '600' },
  reuseChev: { fontSize: 15, color: colors.muted },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  // 영어는 목표 이름이 길다 — 한 줄로 줄이고 제목과 겹치지 않게
  meta: { fontSize: 10, color: colors.muted, letterSpacing: 1, flexShrink: 1, marginLeft: 12, textAlign: 'right' },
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
  basisLabel: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 1.5 },
  basisMain: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 5 },
  basisSub: { fontSize: 11, color: colors.muted, marginTop: 4 },
  basisChev: { fontSize: 20, color: colors.muted },

  driftBox: {
    backgroundColor: colors.goodBg, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.goodLine, marginBottom: 10, gap: 10,
  },
  driftTxt: { fontSize: 12.5, color: colors.ink, lineHeight: 19 },
  driftHi: { fontWeight: '800', color: colors.good },
  driftBtn: {
    alignSelf: 'flex-start', backgroundColor: colors.ink,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8,
  },
  driftBtnTxt: { fontSize: 12, fontWeight: '700', color: colors.bg },

  sectionLabel: {
    fontSize: 10, fontWeight: '800', color: colors.muted,
    letterSpacing: 2, marginBottom: 12, marginTop: 8,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  sectionSub: { fontSize: 11, color: colors.muted },

  macroRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  mbox: {
    flex: 1, backgroundColor: colors.panel, borderRadius: 20, padding: 14,
    borderWidth: 1, borderColor: colors.line,
  },
  mboxVal: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  mboxUnit: { fontSize: 11, fontWeight: '600', color: colors.mid },
  mboxLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },
  calcRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 12,
    paddingVertical: 10, paddingHorizontal: 12, marginTop: 4, marginBottom: 8,
  },
  calcCell: { alignItems: 'center', flex: 1 },
  calcNum: { fontSize: 18, color: colors.mid, fontFamily: FONT.num },
  calcHi: { color: colors.ink, fontWeight: '700' },
  calcLabel: { fontSize: 10, color: colors.muted, marginTop: 2 },
  calcOp: { fontSize: 16, color: colors.muted, paddingHorizontal: 2 },
  tdeeTxt: { fontSize: 11, color: colors.muted, lineHeight: 17, marginBottom: 6 },

  staleBox: {
    backgroundColor: colors.panel2, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: colors.line2, marginBottom: 10,
  },
  staleTxt: { fontSize: 12, color: colors.mid, lineHeight: 18 },

  mealCard: {
    flexDirection: 'row', gap: 14,
    backgroundColor: colors.panel, borderRadius: 20, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 10,
  },
  mealTimeWrap: {
    backgroundColor: colors.panel3, borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 6, alignSelf: 'flex-start',
  },
  mealTime: { fontSize: 11, fontWeight: '700', color: colors.mid },
  mealBody: { flex: 1 },
  mealMenu: { fontSize: 14, fontWeight: '600', color: colors.ink, lineHeight: 20, marginBottom: 4 },
  mealKcal: { fontSize: 11.5, color: colors.muted },

  tipCard: {
    backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginBottom: 14,
  },
  tipTxt: { fontSize: 13, color: colors.mid, lineHeight: 20 },

  emptyMeal: {
    backgroundColor: colors.panel, borderRadius: 20, padding: 28,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center', marginBottom: 14,
  },
  emptyMealTxt: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 22 },

  dietNote: { fontSize: 12, color: colors.mid, textAlign: 'center', marginTop: 8, lineHeight: 18 },
  genBtn: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 15, alignItems: 'center' },
  genGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line2 },
  genOff: { opacity: 0.4 },
  genTxt: { color: colors.onRed, fontSize: 15, fontWeight: '700' },
  genTxtGhost: { color: colors.mid },

  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginTop: 12,
  },
  linkTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  linkSub: { fontSize: 11, color: colors.muted, marginTop: 3 },

  notice: { fontSize: 10.5, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 14 },
}));
