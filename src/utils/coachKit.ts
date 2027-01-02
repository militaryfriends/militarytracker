/* i18n-skip-file (화면 글 없음) */
/**
 * "스미스머신 없어" → 기구를 적으면서 루틴의 못 하는 종목만 같이 바꾼다(12/29). 루틴을 다시 짜지 않는다.
 * 대신할 종목은 '아픈 곳' 과 같은 규칙으로 고른다(utils/todayFit.substitute: 장소 · 가진 기구 · 난이도 · 아픈 곳 · 비슷한 종목 겹침). 못 찾으면 지어내지 않고 null.
 * 순수 함수. 저장은 services/coachDo.ts, 창은 components/coach/AskSheet.tsx.
 */
import { canDo, KIT_LABEL, kitOf, NO_RACK, type Kit } from '../data/equipment';
import type { Plan, PlanDay, UserProfile } from '../types';
import type { KitNote } from './coachBook';
import type { Joint } from '../data/joints';
import { swapInDay } from './planEdit';
import { fitCtx, substitute } from './todayFit';

/** 이 말대로 적은 뒤의 기구 */
export function equipWith(p: Pick<UserProfile, 'env' | 'equip'>, n: Pick<KitNote, 'add' | 'drop'>): Kit[] {
  const base = p.equip ?? [...kitOf(p)].filter((k) => k in KIT_LABEL && k !== 'rack');
  // 헬스장에서 '케이블 없음' 이면 낱개('cb.lat' …)도 같이 뺀다
  const next = [...base.filter((k) => !n.drop.some((d) => k === d || k.startsWith(`${d}.`))), ...n.add.filter((k) => !base.includes(k))];
  // 스쿼트랙은 '없다'고 적는다(equipment.NO_RACK)
  return (n.drop.includes('rack') && !next.includes(NO_RACK) ? [...next, NO_RACK] : next) as Kit[];
}

/** 어느 날의 무엇을 무엇으로. to 가 null 이면 대신할 종목을 못 찾았다(루틴에 그대로 둔다) */
export interface KitSwap { day: number; from: string; to: string | null }

/** 지금까지는 할 수 있었는데 그 기구가 없으면 못 하는 종목들. 전부터 못 하던 종목은 회원이 알고 넣은 것이라 건드리지 않는다 */
export function kitSwaps(plan: Plan | null, p: UserProfile, n: Pick<KitNote, 'add' | 'drop'>, pain: readonly Joint[]): KitSwap[] {
  if (!plan || !n.drop.length) return [];
  const was = kitOf(p);
  const ctx = fitCtx({ ...p, equip: equipWith(p, n) });
  return plan.days.flatMap((d, day) => {
    const out = d.ids.filter((id) => canDo(id, was) && !canDo(id, ctx.kit));
    const stay = d.ids.filter((id) => !out.includes(id));
    return out.map((from): KitSwap => {
      const to = substitute(from, ctx, pain, stay);
      if (to) stay.push(to);
      return { day, from, to };
    });
  });
}

/** 바꾼 날들 — 되돌릴 때 그날이 이대로일 때만(now) 앞의 것(was)으로 돌린다 */
export interface KitDay { idx: number; was: PlanDay; now: string[] }
const applyAll = (plan: Plan, list: readonly KitSwap[]): Plan => list.reduce((q, x) => (x.to ? swapInDay(q, x.day, x.from, x.to) : q), plan);
/** 창을 띄운 사이 손으로 바꾼 날에서는 맞는 것만 바뀐다(swapInDay). 바뀐 것이 없으면 days 가 비고 plan 은 그대로 */
export function applyKit(plan: Plan, list: readonly KitSwap[]): { plan: Plan; days: KitDay[] } {
  const next = applyAll(plan, list);
  const days = plan.days.flatMap((d, idx): KitDay[] => (next.days[idx].ids.join() === d.ids.join() ? [] : [{ idx, was: d, now: [...next.days[idx].ids] }]));
  return { plan: days.length ? next : plan, days };
}
const asPut = (plan: Plan, x: KitDay): boolean => plan.days[x.idx]?.name === x.was.name && plan.days[x.idx].ids.join() === x.now.join();
/** 되돌린 루틴과, 그 뒤 손으로 고쳐서 그대로 둔 날들의 이름 */
export function undoKit(plan: Plan, days: readonly KitDay[]): { plan: Plan; kept: string[] } {
  const back = days.filter((x) => asPut(plan, x));
  return {
    plan: back.length ? { ...plan, days: plan.days.map((d, i) => { const x = back.find((y) => y.idx === i); return x ? { ...d, ids: [...x.was.ids], ...(x.was.addons ? { addons: x.was.addons } : {}) } : d; }) } : plan,
    kept: days.filter((x) => !asPut(plan, x)).map((x) => plan.days[x.idx]?.name ?? '').filter(Boolean),
  };
}
