/**
 * 세트 수 맞추기를 언제 하나(2027-01-03) — 계산은 utils/volume.ts.
 *  · 새 루틴을 넣을 때 바로(sync.replacePlan · commitPlan 의 통째로 바꾸기)
 *  · 앱을 켜거나 돌아왔을 때, 이번 주에 아직 안 맞췄거나 경력 · 목표 · 부위가 바뀌었으면
 *  · 운동하는 중 · 오프라인에서 고친 루틴이 아직 안 올라갔을 때는 건너뛴다(다음에 한다)
 */
import { useAppStore } from '../stores/appStore';
import { nutritionPoint } from '../utils/reach';
import { careDay, lightDaysOf } from '../utils/todayFit';
import { prefsOf } from '../utils/restPref';
import { fillAuto, tuneDue, tuneKey, tuneSets, volumeCtx, type VolumeCtx } from '../utils/volume';
import { isOwn } from '../utils/ownRoutine';
import type { Plan } from '../types';

/** 지금 회원의 조건 — 진행 중인 프로젝트가 있으면 지금 단계를 먼저 본다 */
export function volumeNow(): VolumeCtx {
  const s = useAppStore.getState();
  let phase: 'cut' | 'gain' | 'keep' | null = null;
  try {
    const p = s.project?.status === 'active' ? s.project : null;
    const ph = p ? nutritionPoint(p, Math.floor((Date.now() - Date.parse(p.startedAt)) / (30.44 * 86_400_000))).phase : null;
    phase = ph === 'cut' || ph === 'gain' || ph === 'keep' ? ph : null;
  } catch { /* 단계를 못 구하면 프로필의 목표로 */ }
  return volumeCtx(s.profile, phase, { restPrefs: prefsOf(s.restByUser, s.ownerUid), lightDays: lightDaysOf(s.care) });
}

/** 새로 넣는 루틴 — 세트를 맞추고 맞춘 때를 적는다. 직접 만든 루틴은 본 그대로 */
export function tunedPlan(plan: Plan): Plan {
  if (isOwn(plan) || !useAppStore.getState().profile) return plan;
  const c = volumeNow();
  const day = careDay();
  return tuneSets(plan, c, useAppStore.getState().logs, day, tuneKey(plan, c, day));
}
/** 고치는 중인 루틴 — 새로 들어온 종목만 채운다 */
export const filledPlan = (plan: Plan): Plan => (isOwn(plan) || !useAppStore.getState().profile ? plan : fillAuto(plan, volumeNow()));

/** 맞출 때가 됐으면 맞춘 루틴을, 아니면 null */
export function retuned(): Plan | null {
  const s = useAppStore.getState();
  if (!s.plan || !s.profile || s.session || s.planDirtyAt) return null;
  const c = volumeNow();
  const day = careDay();
  if (!tuneDue(s.plan, c, day)) return null;
  const next = tuneSets(s.plan, c, s.logs, day, tuneKey(s.plan, c, day));
  return next === s.plan ? null : next;
}
