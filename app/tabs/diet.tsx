import { useCallback, useState } from 'react';
import {
  View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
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
import { ProBadge } from '../../src/components/ProLock';
import { saveProfile } from '../../src/services/authService';
import { localDate } from '../../src/services/workoutService';
import { SourcesLink } from '../../src/components/SourcesLink';
import { TabFade } from '../../src/components/TabBar';
import { t } from '../../src/i18n';
import { syncMeals } from '../../src/services/mealService';
import { fmtDateKo } from '../../src/utils/stats';
import { GoalCard } from '../../src/components/meal/GoalCard';
import { MealLog } from '../../src/components/meal/MealLog';
import { MyPlan } from '../../src/components/meal/MyPlan';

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
  const today = localDate();
  // 보고 있는 날 — 식단 기록의 날짜를 넘기면 위 하루 목표 카드도 그날 먹은 양으로 바뀐다(12/23)
  const [date, setDate] = useState(today);
  const dayMeals = meals.filter((m) => m.date === date && m.userId === user?.uid);
  const eaten = dayMeals.reduce((a, m) => a + m.kcal, 0);
  const eatenP = dayMeals.reduce((a, m) => a + m.p, 0);

  useFocusEffect(useCallback(() => {
    const uid = user?.uid;
    if (!uid) return;
    let live = true;
    void syncMeals(uid, useAppStore.getState().meals).then((ms) => { if (live && ms) setMeals(ms); });
    return () => { live = false; };
  }, [user?.uid, setMeals]));

  const st = calcBodyStats(profile, weights, bodyProject);
  const eff = effectiveWeight(profile, weights);

  async function genDiet() {
    if (!profile || dietLoading) return;
    if (!canDiet) {
      router.push('/subscribe?f=ai_diet');
      return;
    }
    setDietLoading(true);
    try {
      // 진행 중인 프로젝트가 있으면 서버가 지금 단계의 칼로리 · 끼니별 숫자를 정한다
      const next = await generateDiet(profile, st ?? undefined, bodyProject?.status === 'active' ? { projectId: bodyProject.id } : undefined);
      if (next.src === 'AI' || !diet?.meals.some((m) => m.m.trim())) setDiet({ ...next, createdAt: new Date().toISOString() });
      else showAlert('연결 실패', '식단을 새로 채우지 못했습니다. 적어 둔 식단을 그대로 둡니다.');
    } catch (e) {
      // 화면을 띄워 둔 사이에 구독이 끝난 경우
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=ai_diet');
      else if (e instanceof QuotaExceeded) showAlert('오늘 한도 초과', e.message);
      else showAlert('오류', '식단을 구성하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setDietLoading(false);
    }
  }

  /** AI 로 채우기 — 적어 둔 식단이 있으면 덮어쓰기 전에 한 번 묻는다 */
  function askAi() {
    if (!canDiet) { router.push('/subscribe?f=ai_diet'); return; }
    if (diet?.meals.some((m) => m.m.trim())) {
      showAlert('AI로 다시 채울까요?', '지금 적어 둔 내 식단이 새 구성으로 바뀌어요. 채운 뒤에도 끼니마다 고칠 수 있어요.', [
        { text: '취소', style: 'cancel' },
        { text: '다시 채우기', onPress: () => void genDiet() },
      ]);
    } else void genDiet();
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

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* 하루 목표 — 고리 하나로(12/23). 계산식 · 계산 기준은 '계산 근거'를 눌러 펼친다 */}
        <GoalCard st={st} eaten={eaten} eatenP={eatenP} logged={dayMeals.length > 0} dayLabel={date === today ? t('오늘') : fmtDateKo(date)}>
          <Text style={s.tdeeTxt}>{t('유지 칼로리(TDEE) 약 {n}kcal · Mifflin-St Jeor × 활동계수 {activityFactor}(주 {days}일) · BMI {bmi} ({bodyType})', { n: Number(st.tdee).toLocaleString('ko-KR'), activityFactor: st.activityFactor, days: profile.days, bmi: st.bmi, bodyType: st.bodyType })}</Text>
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.basisCard} onPress={() => router.push('/profile/edit')}>
            <View style={{ flex: 1 }}>
              <Text style={s.basisLabel}>계산 기준 · 누르면 고쳐요</Text>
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
          <SourcesLink style={{ marginBottom: 4 }} />
        </GoalCard>

        {/* 기준 체중과 추세가 벌어졌을 때만 */}
        {eff?.shouldUpdate && (
          <View style={s.driftBox}>
            <Text style={s.driftTxt}>
              {t('최근 추세 {trend}kg 로 기준({baseline}kg)과 {drift}kg 차이가 납니다.', { trend: eff.trend, baseline: eff.baseline, drift: Math.abs(eff.drift) })}
            </Text>
            <PressableScale style={s.driftBtn} onPress={applyTrendWeight}>
              <Text style={s.driftBtnTxt}>기준 체중 갱신</Text>
            </PressableScale>
          </View>
        )}

        {/* 식단 기록 — 글 · 사진을 한 칸에서, 끼니 · 시각별로(12/23). 글로 적기는 누구나, 사진 읽기는 맥스 */}
        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>식단 기록</Text>
          <Text style={s.sectionSub}>글로 적거나 사진으로 · 누르면 고쳐요</Text>
        </View>
        {user ? <MealLog uid={user.uid} date={date} onDate={setDate} canPhoto={canPhoto} plan={diet} /> : null}

        {/* 내 식단 — 평소 먹을 끼니. 직접 적고 고친다. AI 로 채우기는 구독 */}
        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>내 식단</Text>
          {!canDiet && <ProBadge style={{ marginBottom: 12 }} />}
          <Text style={s.sectionSub}>{diet?.src === 'AI' ? t('{FOOD_LABEL} 기준 · AI가 채움 · 고칠 수 있어요', { FOOD_LABEL: FOOD_LABEL[profile.food] }) : '직접 적고 언제든 고쳐요'}</Text>
        </View>
        <MyPlan plan={diet} onChange={setDiet} onAi={askAi} aiBusy={dietLoading} canAi={canDiet} />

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

  tdeeTxt: { fontSize: 11, color: colors.muted, lineHeight: 17, marginBottom: 6 },

  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginTop: 12,
  },
  linkTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  linkSub: { fontSize: 11, color: colors.muted, marginTop: 3 },

  notice: { fontSize: 10.5, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 14 },
}));
