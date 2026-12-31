/**
 * 결제 후 프로젝트 시작 — O6 와 같은 체크리스트 로딩.
 *   1) 분석 결과가 서버에 올라가 있는지 (pending 이면 다시 올린다)
 *   2) projectStart: 서버가 구독을 확인하고, 저장된 입력으로 엔진을 다시 돌려 bodyProjects 를 만든다
 *   3) aiPlan(projectId): 프로젝트 단계 타임라인으로 루틴 — 실패하면 자동 구성으로 시작(운동 탭에서 다시 시도)
 *   4) aiDiet(projectId): 칼로리 · 단백질 · 끼니별 숫자는 서버(엔진)가 넣는다. AI 는 메뉴 글만.
 *   5) 프로필 · 플랜 저장, 온보딩 완료 → 홈("프로젝트가 시작되었습니다" + 첫 체크인 D-28)
 * 숫자를 AI 가 바꿀 수 없게: 앱이 보내는 건 id 뿐이고 서버가 숫자를 정한다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, haptic } from '../../src/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { guideForNew } from '../../src/stores/guideStore';
import { useAppStore } from '../../src/stores/appStore';
import { reviveDraft, useOnboardDraft } from '../../src/stores/onboardDraft';
import { saveAnalysis } from '../../src/services/bodyService';
import { generateDiet, generatePlan, startProject, SubscriptionRequired } from '../../src/services/aiService';
import { saveOnboarding } from '../../src/services/authService';
import { SaveTimeout } from '../../src/services/workoutService';
import { buildLocalPlan } from '../../src/utils/planner';
import { fitCtx, painChanges } from '../../src/utils/todayFit';
import { jointWords } from '../../src/data/joints';
import { profileFromAnalysis } from '../../src/components/body/format';
import { recordProfileWeight } from '../../src/services/profileWeight';
import type { BodyProject, DietPlan, Plan } from '../../src/types';
import { STRATEGIES, startRefOf, type Strategy } from '../../src/utils/projection';
import { unfinishedProject } from '../../src/utils/resumeStart';
import { t as tx } from '../../src/i18n';

const STEPS = [
  '계산 결과를 확인하는 중입니다',
  '프로젝트를 확정하는 중입니다',
  '프로젝트 루틴을 완성하는 중입니다',
  '단계별 식단을 완성하는 중입니다',
  '프로젝트를 저장하는 중입니다',
];
/** 단계마다 최소 표시 시간 — 너무 빨리 넘어가면 무엇이 됐는지 읽을 수 없다 */
const MIN_MS = 700;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 끝난 단계는 끝난 말로 — 체크가 붙었는데도 '…하는 중입니다'로 남아 있었다(11/27 화면 점검) */
const doneOf = (t: string) => t.replace('확인하는 중입니다', '확인했어요').replace('확정하는 중입니다', '확정했어요').replace('완성하는 중입니다', '완성했어요').replace('저장하는 중입니다', '저장했어요');

export default function ProjectStartScreen() {
  useThemeMode();
  const router = useRouter();
  const { project: projectRef, tkg, tm, resume } = useLocalSearchParams<{ project?: string; tkg?: string; tm?: string; resume?: string }>();
  const user = useAuthStore((st) => st.user);
  const patchUser = useAuthStore((st) => st.patchUser);
  const [step, setStep] = useState(0);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const running = useRef(false);
  /**
   * 5단계(저장)까지 만든 것 — 저장만 실패했으면 '다시 시도'는 저장만 다시 한다(12/21). 처음부터 다시 돌면
   * 루틴(AI) · 식단(AI)을 또 불러 사용량을 쓰고 시간이 걸렸다.
   */
  const ready = useRef<{ profile: ReturnType<typeof profileFromAnalysis>; plan: Plan; diet: DietPlan | null; createdAt: string } | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => !error);
    return () => sub.remove();
  }, [error]);

  const run = useCallback(async () => {
    if (running.current || !user) return;
    running.current = true;
    setError(null);
    if (!user.onboardingDone) reviveDraft();
    // 저장만 다시 할 때는 앞 단계 표시(체크 · 설명)를 그대로 둔다
    if (!ready.current) {
      setStep(0);
      setLines([]);
    }
    const st = useAppStore.getState();
    const a = st.analysis;
    // 준비하다 꺼진 앱이 다시 켜졌다(12/30 시뮬레이션) : 프로젝트는 이미 서버에 있으니 다시 만들지 않고, 그 프로젝트로 루틴부터 잇는다
    const kept = resume && !user.onboardingDone && a ? unfinishedProject(st.project, a.id) : null;
    const ref = kept?.strategy ?? ((STRATEGIES as readonly string[]).includes(projectRef ?? '') ? (projectRef as Strategy) : null);
    const note = (i: number, t: string) => setLines((l) => { const n = [...l]; n[i] = t; return n; });
    // 5) 저장 — 온보딩 중이었다면 여기서 끝난다
    const finish = async (r: NonNullable<typeof ready.current>) => {
      try {
        await timed(() => saveOnboarding(user.uid, r.profile, r.plan));
      } catch (e) {
        // 12/21 오프라인이면 여기서 끝없이 돌았다 — 이제 8초 뒤 SaveTimeout. 영어 오류문 대신 사실대로
        if (e instanceof SaveTimeout) throw new Error(tx('인터넷 연결이 끊겨 저장하지 못했어요. 연결되면 다시 시도해 주세요.'));
        throw new Error(tx('저장에 실패했습니다. 연결을 확인하고 다시 시도해주세요.'));
      }
      ready.current = null;
      st.setProfile(r.profile);
      st.setPlan(r.plan);
      if (r.diet) st.setDiet(r.diet);
      if (!user.onboardingDone) guideForNew();
      patchUser({ onboardingDone: true, profile: r.profile });
      recordProfileWeight(user.uid, r.profile, r.createdAt);
      useOnboardDraft.getState().reset();
      note(4, '첫 체크인은 4주 뒤예요');
      setStep(5);
      setDone(true);
      haptic.success();
      await wait(1100);
      router.replace('/tabs/home');
    };
    const timed = async <T,>(fn: () => Promise<T>): Promise<T> => {
      const t0 = Date.now();
      const r = await fn();
      await wait(Math.max(0, MIN_MS - (Date.now() - t0)));
      return r;
    };
    try {
      if (ready.current) {
        // 앞 단계는 끝났고 저장만 실패했다 — 저장만 다시
        setStep(4);
        await finish(ready.current);
        return;
      }
      if (!a || !ref) throw new Error('선택한 프로젝트를 찾지 못했습니다. 프로젝트 화면에서 다시 골라주세요.');

      // 1) 분석 문서가 서버에 있어야 서버가 다시 계산할 수 있다
      await timed(async () => {
        if (!a.pending) return;
        const ok = await saveAnalysis(a);
        if (!ok) throw new Error('네트워크 연결을 확인하고 다시 시도해주세요.');
        useAppStore.getState().setAnalysis({ ...a, pending: undefined });
      });
      haptic.tap();
      note(0, '확인 완료');
      setStep(1);

      // 2) 프로젝트 — 서버가 엔진으로 다시 계산한 값
      // 내 목표(무게 · 기간) — 서버가 같은 엔진(planTarget)으로 다시 계산한다
      const target = tkg || tm ? { ...(tkg ? { kg: Number(tkg) } : {}), ...(tm ? { months: Number(tm) } : {}) } : undefined;
      // 감량 카드에서 '감량만'을 골랐으면 그 이름으로 보낸다(12/29) — 구독 화면을 거쳐 와도 고른 기간은 분석에 남아 있다
      const proj: BodyProject = await timed(() => kept ? Promise.resolve(kept) : startProject(a.id, target ? ref : startRefOf(ref, a.input.cutOnly), target));
      st.setProject(proj);
      st.setAnalysis({ ...useAppStore.getState().analysis!, decision: 'started' });
      haptic.tap();
      note(1, tx('{name} · {months}개월', { name: proj.name, months: proj.months }));
      setStep(2);

      const d = useOnboardDraft.getState();
      // 고른 카드의 방식이 프로필 목표가 된다(감량 카드 → cut, 증량 카드 → muscle) — 식단 · 코치 · 루틴이 같은 방향
      const profile = profileFromAnalysis(a, d.seeded ? d.profile : st.profile, ref);

      // 3) 루틴 — 실패해도 자동 구성으로 시작한다
      let plan: Plan;
      let planNote: string;
      try {
        const r = await timed(() => generatePlan(profile, { projectId: proj.id }));
        plan = r.plan;
        planNote = r.fallback ? tx("자동 구성으로 시작했어요. 운동 탭 '루틴 바꾸기'에서 다시 시도할 수 있어요") : tx('{length}개 데이 구성 완료', { length: plan.days.length });
      } catch (e) {
        if (e instanceof SubscriptionRequired) throw e;
        plan = d.localPlan ?? buildLocalPlan(profile);
        planNote = tx("자동 구성으로 시작했어요. 운동 탭 '루틴 바꾸기'에서 다시 시도할 수 있어요");
      }
      haptic.tap();
      // 아픈 곳을 골라 둔 사람에게는 무엇이 달라졌는지 여기서 한 번 말한다(12/25) — 홈 · 운동 탭이 보여 줄 목록과 같은 계산
      const pain = useAppStore.getState().care.pain;
      const ch = painChanges(plan.days, fitCtx(profile), pain);
      const j = jointWords(pain);
      const painNote = ch.swapped && ch.dropped ? tx('{j}에 부담이 큰 종목 {a}개는 바꾸고 {b}개는 뺐어요', { j, a: ch.swapped, b: ch.dropped })
        : ch.swapped ? tx('{j}에 부담이 큰 종목 {n}개는 다른 종목으로 바꿨어요', { j, n: ch.swapped })
        : ch.dropped ? tx('{j}에 부담이 큰 종목 {n}개는 뺐어요', { j, n: ch.dropped }) : '';
      note(2, painNote ? `${planNote}\n${painNote}` : planNote);
      setStep(3);

      // 4) 식단 — 숫자는 서버가 정한다(target)
      let diet: DietPlan | null = null;
      try {
        diet = await timed(() => generateDiet(profile, undefined, { projectId: proj.id }));
      } catch (e) {
        if (e instanceof SubscriptionRequired) throw e;
      }
      haptic.tap();
      note(3, diet?.target
        ? tx('하루 {n}kcal · 단백질 {protein}g', { n: diet.target.kcal.toLocaleString('ko-KR'), protein: diet.target.protein })
        : tx('하루 {n}kcal · 단백질 {proteinG}g', { n: proj.nutrition.kcal.toLocaleString('ko-KR'), proteinG: proj.nutrition.proteinG }));
      setStep(4);

      ready.current = { profile, plan, diet, createdAt: a.createdAt };
      await finish(ready.current);
    } catch (e) {
      running.current = false;
      if (e instanceof SubscriptionRequired) {
        // 적은 목표(무게 · 기간)를 같이 돌려준다 — 빠뜨리면 구독하고 돌아왔을 때 내 목표가 아니라 카드 목표로 시작됐다(12/29)
        router.replace(`/subscribe?f=body_project&project=${ref ?? ''}${tkg ? `&tkg=${tkg}` : ''}${tm ? `&tm=${tm}` : ''}`);
        return;
      }
      haptic.error();
      setError(e instanceof Error && e.message ? e.message : '프로젝트를 시작하지 못했습니다. 잠시 후 다시 시도해주세요.');
    }
  }, [user, projectRef, tkg, tm, resume, router, patchUser]);

  useEffect(() => {
    run();
  }, [run]);

  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      <View style={s.inner}>
        {done ? (
          <Animated.View entering={FadeIn.duration(260)} style={s.doneHead}>
            <Ionicons name="checkmark-circle" size={30} color={colors.ink} />
            <Text style={s.title} accessibilityLiveRegion="polite">프로젝트가 시작되었습니다</Text>
          </Animated.View>
        ) : (
          <Text style={s.title} accessibilityRole="header">프로젝트를 준비하고 있어요</Text>
        )}
        <View style={s.list}>
          {STEPS.map((t, i) => {
            const state = i < step ? 'done' : i === step && !error ? 'now' : i === step && error ? 'fail' : 'wait';
            return (
              <View key={t} style={s.row}>
                <View style={s.icon}>
                  {state === 'done' ? <Ionicons name="checkmark-circle" size={22} color={colors.ink} />
                    : state === 'now' ? <ActivityIndicator size="small" color={colors.ink} />
                    : state === 'fail' ? <Ionicons name="alert-circle" size={22} color={colors.wrong} />
                    : <View style={s.ring} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.stepTxt, state === 'now' && s.stepNow, state === 'wait' && s.stepWait]}>{state === 'done' ? doneOf(t) : t}</Text>
                  {state === 'done' && lines[i] ? <Text style={s.sub}>{lines[i]}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>

        {error ? (
          <View style={s.err}>
            <Text style={s.errTxt} accessibilityRole="alert">{error}</Text>
            <PressableScale style={s.retry} onPress={run} accessibilityLabel={tx('다시 시도')}>
              <Text style={s.retryTxt}>다시 시도</Text>
            </PressableScale>
            <PressableScale haptic={false} style={s.later}
              onPress={() => router.replace(user?.onboardingDone ? '/tabs/home' : '/project')}>
              <Text style={s.laterTxt}>{user?.onboardingDone ? '홈으로' : '프로젝트 화면으로'}</Text>
            </PressableScale>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, paddingHorizontal: 24, paddingTop: 40 },
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 23, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, flexShrink: 1 },
  list: { marginTop: 30, gap: 22 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.line2 },
  stepTxt: { fontSize: 15, color: colors.mid, lineHeight: 22 },
  stepNow: { color: colors.ink, fontWeight: '800' },
  stepWait: { color: colors.placeholder },
  sub: { fontSize: 12.5, color: colors.muted, marginTop: 3, lineHeight: 18 },
  err: { marginTop: 30, gap: 10 },
  errTxt: { fontSize: 13.5, color: colors.wrong, lineHeight: 20 },
  retry: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 15, alignItems: 'center' },
  retryTxt: { color: colors.onRed, fontSize: 15, fontWeight: '800' },
  later: { alignItems: 'center', paddingVertical: 12 },
  laterTxt: { color: colors.mid, fontSize: 13.5, fontWeight: '600' },
}));
