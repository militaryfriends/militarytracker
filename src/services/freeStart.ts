/**
 * 결제하지 않고 무료로 시작 — 목표 몸 화면의 '무료로 시작하기'와 결제 화면의 같은 버튼이 함께 쓴다(12/29).
 * 분석은 그대로 저장하고, 고르던 카드의 방식만 프로필에 남긴다(프로젝트 없이도 식단 숫자가 그 카드와 같다).
 * 저장하지 못하면 던진다(오프라인은 SaveTimeout).
 */
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { guideForNew } from '../stores/guideStore';
import { useOnboardDraft } from '../stores/onboardDraft';
import { profileFromAnalysis } from '../components/body/format';
import { buildLocalPlan } from '../utils/planner';
import type { CardProject } from '../utils/projection';
import { saveOnboarding, saveProfile } from './authService';
import { saveAnalysis, setAnalysisDecision } from './bodyService';
import { recordProfileWeight } from './profileWeight';

type Analysis = NonNullable<ReturnType<typeof useAppStore.getState>['analysis']>;

/** card = 시작할 수 있는 카드만(막힌 카드는 부르는 쪽이 추천 카드로 바꾼다). redo = 홈에서 몸을 다시 분석한 사람 */
export async function startFree(a: Analysis, card: CardProject | undefined, redo: boolean): Promise<void> {
  const { user, patchUser } = useAuthStore.getState();
  if (!user) return;
  const st = useAppStore.getState();
  const d = useOnboardDraft.getState();
  const profile = profileFromAnalysis(a, d.seeded ? d.profile : st.profile, card?.strategy);
  // 처음 가입 · "온보딩 처음부터 다시 하기" → 루틴도 새 입력으로. 홈에서 다시 분석 → 프로필만
  if (!user.onboardingDone || d.restart) {
    const plan = d.localPlan ?? buildLocalPlan(profile);
    await saveOnboarding(user.uid, profile, plan);
    st.setPlan(plan);
    st.setProfile(profile);
    if (!user.onboardingDone) guideForNew();
    patchUser({ onboardingDone: true, profile });
    recordProfileWeight(user.uid, profile, a.createdAt);
  } else if (redo) {
    await saveProfile(user.uid, profile);
    st.setProfile(profile);
    patchUser({ profile });
    recordProfileWeight(user.uid, profile, a.createdAt);
  }
  const next = { ...a, decision: 'declined' as const };
  st.setAnalysis(next);
  if (a.pending) saveAnalysis(next).then((ok) => { if (ok) useAppStore.getState().setAnalysis({ ...next, pending: undefined }); }).catch(() => {});
  else setAnalysisDecision(a.id, 'declined').catch(() => {});
  useOnboardDraft.getState().reset();
}
