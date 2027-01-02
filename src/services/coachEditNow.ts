/**
 * 코치가 적어 준 대로 루틴을 고치고 되돌리는 일(2027-01-03). 무엇이 바뀌는지는 utils/coachEdit.ts 가 계산하고, 여기는 누른 뒤의 일만.
 */
import { useAppStore } from '../stores/appStore';
import { careDay } from '../utils/todayFit';
import { backPlan, canUndo, doneOf, draftEdit, editOf, undoEdit, type EditDraft } from '../utils/coachEdit';
import { buildLocalPlan } from '../utils/planner';
import { carryAddons } from '../utils/planAddons';
import { addonSkip } from '../utils/addonFilter';
import { addonSource } from '../data/routines';
import { showAlert } from '../utils/alert';
import { saySorry } from '../utils/sorry';
import { haptic } from '../ui';
import { tr } from '../i18n';
import type { CoachMessage } from './aiService';
import type { Plan, UserProfile } from '../types';
import { filledPlan, tunedPlan } from './volumeNow';
import { putProfile } from './coachDo';
import { commitPlan, replacePlan } from './sync';

/** 이 답대로 바꾸면 무엇이 달라지나 — 지금 루틴 기준. 할 것이 없으면 null */
export function editDraft(msg: CoachMessage): EditDraft | null {
  const e = editOf(msg.edit);
  const { plan, profile } = useAppStore.getState();
  if (!e || !profile) return null;
  return draftEdit(e, {
    plan, level: profile.level, today: careDay(), fill: filledPlan, show: tr,
    build: (days) => tunedPlan(buildLocalPlan({ ...profile, ...(days ? { days: days as UserProfile['days'] } : {}) })),
  });
}

/** 반영한다. 통째로 바꾸는 것은 운동하는 중에는 하지 않는다 */
export async function applyEdit(uid: string, msg: CoachMessage, d: EditDraft): Promise<boolean> {
  const st = useAppStore.getState();
  if (d.kind !== 'change' && st.session) {
    showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 플랜을 바꿔주세요.');
    return false;
  }
  const old = st.plan;
  const e = editOf(msg.edit);
  if (!e) return false;
  let r: string;
  let put: Plan = d.plan;
  if (d.kind === 'change') {
    // 카드를 본 사이 루틴을 손으로 고쳤을 수 있다 — 지금 것에 다시 맞춘다
    const now = editDraft(msg);
    if (!now?.lines.length) return false;
    put = now.plan;
    r = await commitPlan(uid, () => put);
  } else {
    if (d.kind === 'build' && st.profile && old) put = carryAddons(old, d.plan, addonSource, addonSkip(st.profile)).plan;
    // 묶음을 옮겨도 간직해 둔 전 루틴은 첫 날에 남아 있어야 한다
    if (d.plan.days[0].back && !put.days[0].back) put = { ...put, days: put.days.map((x, i) => (i ? x : { ...x, back: d.plan.days[0].back })) };
    r = await replacePlan(uid, put);
    useAppStore.getState().pickDay(null);
    // 일주일 일수를 바꿔 짰으면 내 정보의 일수도 같이 — 이번 주 목표와 다음에 짤 루틴이 따라온다. 실패해도 루틴은 그대로 쓴다
    const p = useAppStore.getState().profile;
    if (d.kind === 'build' && e.days && p && p.days !== e.days) void putProfile({ ...p, days: e.days as UserProfile['days'] }).catch(() => {});
  }
  if (r === 'rejected') { saySorry('plan'); return false; }
  useAppStore.getState().markCoachEdit(msg, doneOf({ ...d, plan: useAppStore.getState().plan ?? put }, old, Date.now()));
  haptic.success();
  return true;
}

/** 아직 반영한 그대로라 되돌릴 수 있나 */
export const editUndoable = (msg: CoachMessage): boolean => !!msg.edited && canUndo(useAppStore.getState().plan, msg.edited);
export async function undoEditNow(uid: string, msg: CoachMessage): Promise<void> {
  const st = useAppStore.getState();
  if (!st.plan || !msg.edited || !canUndo(st.plan, msg.edited)) return;
  if (msg.edited.kind !== 'change' && st.session) { showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 플랜을 바꿔주세요.'); return; }
  const back = undoEdit(st.plan, msg.edited);
  const r = msg.edited.kind === 'change' ? await commitPlan(uid, () => back) : await replacePlan(uid, back);
  if (msg.edited.kind !== 'change') useAppStore.getState().pickDay(null);
  if (r === 'rejected') { saySorry('undo'); return; }
  useAppStore.getState().markCoachEdit(msg, null);
}

// ─── 기한을 정한 루틴 ──────────────────────────────────────────────────────

/** 지금 루틴이 잠깐 하기로 한 것인가. over = 그 마지막 날이 지났다 */
export function backNow(plan: Plan | null, today: string): { until: string; over: boolean } | null {
  const b = plan?.days[0]?.back;
  return b?.until && b.days.length ? { until: b.until, over: today > b.until } : null;
}
/** 전에 하던 루틴으로 돌아간다 */
export async function goBack(uid: string): Promise<boolean> {
  const st = useAppStore.getState();
  const old = backPlan(st.plan);
  if (!old) return false;
  if (st.session) { showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 플랜을 바꿔주세요.'); return false; }
  const r = await replacePlan(uid, old);
  useAppStore.getState().pickDay(null);
  if (r === 'rejected') { saySorry('plan'); return false; }
  haptic.success();
  return true;
}
/** 지금 루틴을 계속 한다 — 간직해 둔 것을 지운다 */
export async function stayHere(uid: string): Promise<void> {
  const r = await commitPlan(uid, (p) => ({ ...p, days: p.days.map((d, i) => { if (i || !d.back) return d; const { back: _b, ...rest } = d; return rest; }) }));
  if (r === 'rejected') saySorry('plan');
}
