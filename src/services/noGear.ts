/**
 * '이 기구가 없어요' 를 묻고 저장한다(1/2) : 종목 화면 · 운동 탭의 빼기 창 · 운동 중 종목 교체가 같이 쓴다. 계산은 utils/noGear.ts.
 * 기구를 저장한 뒤에만 루틴을 만진다. 못 하게 된 종목만 바꾸고 루틴을 다시 짜지 않는다.
 */
import { exById } from '../data/exercises';
import { t, tr } from '../i18n';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { showAlert } from '../utils/alert';
import { applyKit, undoKit, type KitSwap } from '../utils/coachKit';
import { gearLabel, gearNow, gearUnits, swapLines, swapsOf, swapsTo, withoutGear, type GearUnit } from '../utils/noGear';
import { saySorry } from '../utils/sorry';
import { planKey } from '../utils/todayDay';
import { careDay, todayOf } from '../utils/todayFit';
import { savePlanEdit } from './coachMoves';
import { putProfile } from './coachDo';

export interface NoGearDone {
  /** 무엇을 했는지 한 줄 */
  text: string;
  swaps: KitSwap[];
  undo: () => void;
}
const nameOf = (id: string): string => tr(exById(id)?.n ?? '');
const inPlan = (id: string): boolean => !!useAppStore.getState().plan?.days.some((d) => d.ids.includes(id));
const painNow = () => { const s = useAppStore.getState(); return s.session?.fit?.pain ?? todayOf(s.care, careDay()).pain; };

/** 이 종목에 '이 기구가 없어요' 를 보일까 : 뺄 기구가 있거나, 루틴에 든 기구 종목이면 */
export function canSayNoGear(id: string): boolean {
  const p = useAppStore.getState().profile;
  const e = exById(id);
  if (!p || !e || !useAuthStore.getState().user || e.eq.every((k) => k === 'bw')) return false;
  return gearUnits(id, p).length > 0 || (inPlan(id) && !e.eq.includes('bw'));
}

export function askNoGear(id: string, done: (r: NoGearDone) => void): void {
  const p = useAppStore.getState().profile;
  if (!p) return;
  const units = gearUnits(id, p);
  if (units.length > 1) {
    showAlert('어떤 기구가 없나요?', undefined, [
      ...units.map((u) => ({ text: t(gearLabel(u)), even: true, onPress: () => confirm(id, u, done) })),
      { text: '취소', style: 'cancel' as const },
    ]);
    return;
  }
  confirm(id, units[0] ?? null, done);
}

function confirm(id: string, unit: GearUnit | null, done: (r: NoGearDone) => void): void {
  const { profile: p, plan } = useAppStore.getState();
  if (!p) return;
  const equip = unit ? withoutGear(p, unit) : p.equip;
  const swaps = unit ? swapsTo(plan, p, equip, painNow()) : swapsOf(plan, p, id, painNow());
  const lines = swapLines(swaps);
  const to = lines.filter((x) => x.to).map((x) => t('{a} → {b}', { a: nameOf(x.from), b: nameOf(x.to!) }));
  const stay = lines.filter((x) => !x.to).map((x) => nameOf(x.from));
  if (!unit && !to.length) {
    showAlert(t('{n} 대신할 운동이 없어요', { n: nameOf(id) }), '운동 탭의 편집에서 뺄 수 있어요.');
    return;
  }
  const body = [
    unit ? t('앞으로 이 기구가 필요한 운동은 루틴에 넣지 않아요.') : t('이 운동만 비슷한 것으로 바꿔요. 다른 운동은 그대로예요.'),
    to.length ? [t('지금 루틴에서 바뀌어요'), ...to].join('\n') : '',
    stay.length ? t('대신할 운동이 없어 그대로 둬요: {names}', { names: stay.join(', ') }) : '',
  ].filter(Boolean).join('\n\n');
  showAlert(unit ? t("'{gear}' 없이 맞출까요?", { gear: t(gearLabel(unit)) }) : t('{n} 대신 다른 운동을 할까요?', { n: nameOf(id) }), body, [
    { text: '취소', style: 'cancel' },
    { text: '맞추기', main: true, onPress: () => { void save(unit, equip, swaps, done); } },
  ]);
}

let busy = false;
async function save(unit: GearUnit | null, equip: string[] | undefined, swaps: KitSwap[], done: (r: NoGearDone) => void): Promise<void> {
  const uid = useAuthStore.getState().user?.uid;
  const p = useAppStore.getState().profile;
  if (!uid || !p || busy) return;
  busy = true;
  try {
    const seen = planKey(useAppStore.getState().plan);
    if (unit && !(await putProfile({ ...p, equip }))) return;
    const plan = useAppStore.getState().plan;
    // 저장하는 사이 루틴이 통째로 바뀌었으면 고른 것이 맞지 않는다
    const days = plan && planKey(plan) === seen ? applyKit(plan, swaps).days : [];
    if (days.length) savePlanEdit(uid, (q) => applyKit(q, swaps).plan);
    const n = swapLines(swaps.filter((x) => x.to)).length;
    done({
      swaps,
      text: [unit ? t("'{gear}' 없이 맞췄어요", { gear: t(gearLabel(unit)) }) : '', days.length ? t('운동 {n}개를 바꿨어요', { n }) : ''].filter(Boolean).join(' · '),
      undo: () => {
        const now = useAppStore.getState();
        if (unit && now.profile) void putProfile({ ...now.profile, equip: gearNow(p) }).catch(() => saySorry('profile'));
        if (days.length) savePlanEdit(uid, (q) => undoKit(q, days).plan);
      },
    });
  } catch {
    saySorry('profile');
  } finally { busy = false; }
}
