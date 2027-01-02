/**
 * 이 기구가 없어요(1/2 회원 의견 "헬스장에 있는 기구만 골라 루틴이 만들어지면 좋겠다. 추천 루틴에 못 하는 것이 많다").
 * 고르는 화면은 전부터 있었는데(내 정보 · 운동 탭 아래) 못 하는 종목을 만난 그 자리에는 길이 없었다.
 * 종목에서 바로 '이 기구가 없어요'를 누르면 그 기구를 빼고, 루틴에서 못 하게 된 종목만 비슷한 것으로 바꾼다. 순수 함수만(저장은 services/noGear.ts).
 */
import {
  GYM_KIT, GYM_PIECES, HOME_LEGACY, NO_RACK, PIECE_KINDS, canDo, isPiece, isSmallGym, kitOf, piecesHeld, withPieces, withRack,
  KIT_LABEL, PIECE_LABEL, type GymPiece, type Kit, type PieceKind,
} from '../data/equipment';
import { exById } from '../data/exercises';
import type { Joint } from '../data/joints';
import type { Plan, PlanDay, UserProfile } from '../types';
import type { KitSwap } from './coachKit';
import { keepSets } from './planAddons';
import { swapInDay } from './planEdit';
import { fitCtx, substitute } from './todayFit';

export type GearUnit = 'rack' | 'bb' | 'db' | 'sm' | 'band' | 'bar' | 'bench' | GymPiece;
type Who = Pick<UserProfile, 'env' | 'equip'>;

export const gearLabel = (u: GearUnit): string => (isPiece(u) ? PIECE_LABEL[u] : u === 'sm' ? '스미스머신' : KIT_LABEL[u as Kit]);

/** 지금 가진 것으로 적혀 있는 기구. '그 밖의 머신'은 여러 기구를 한 이름으로 묶은 것이라 하나가 없다고 다 지우지 않는다 */
const unitsOf = (p: Who): GearUnit[] => {
  // 고른 적이 없는 사람의 목록에는 낱개 이름이 없다 — 지금 있다고 보는 것을 펼쳐서 본다
  const kit = kitOf({ env: p.env, equip: gearNow(p) });
  const all: GearUnit[] = p.env === 'gym' ? ['rack', 'bb', 'db', 'sm', ...GYM_PIECES.cb, ...GYM_PIECES.mc.filter((k) => k !== 'mc.etc')] : ['db', 'band', 'bar', 'bench'];
  return all.filter((u) => kit.has(u));
};

/** 이것이 없으면 이 종목을 못 하게 되는 기구들(바벨 스쿼트 = 스쿼트랙 · 바벨). 다른 기구로도 할 수 있는 종목은 빈 목록 */
export function gearUnits(id: string, p: Who): GearUnit[] {
  if (!exById(id) || !canDo(id, kitOf(p))) return [];
  return unitsOf(p).filter((u) => !canDo(id, kitOf({ env: p.env, equip: withoutGear(p, u) })));
}

/** 지금 적혀 있는 기구. 고른 적이 없으면 그동안 있다고 본 것(되돌릴 때도 이것 — 프로필은 합쳐 저장돼 비워지지 않는다) */
export const gearNow = (p: Who): string[] => [...(p.equip ?? (p.env === 'gym' ? GYM_KIT : HOME_LEGACY))];

/** 그 기구를 뺀 새 목록 */
export function withoutGear(p: Who, u: GearUnit): string[] {
  const base = gearNow(p);
  if (u === 'rack') return withRack(base, false);
  if (isPiece(u)) {
    const kind: PieceKind = PIECE_KINDS.find((k) => (GYM_PIECES[k] as string[]).includes(u))!;
    return withPieces(base, kind, piecesHeld(kind, base).filter((k) => k !== u));
  }
  // 바벨이 없으면 스쿼트랙 이야기는 뜻이 없다
  return base.filter((k) => k !== u && !(u === 'bb' && k === NO_RACK));
}

/** 새 기구 목록으로는 못 하게 되는 종목과 대신할 것. 전부터 못 하던 종목은 회원이 알고 넣은 것이라 그대로 둔다 */
export function swapsTo(plan: Pick<Plan, 'days'> | null, p: UserProfile, equip: string[] | undefined, pain: readonly Joint[]): KitSwap[] {
  if (!plan) return [];
  const was = kitOf(p);
  const ctx = fitCtx({ ...p, equip });
  return listSwaps(plan, ctx, pain, (id) => canDo(id, was) && !canDo(id, ctx.kit));
}
/** 기구로는 이름이 없는 것(핵스쿼트 머신 · 배틀로프 …) : 기구 목록은 두고 이 종목만 바꾼다 */
export const swapsOf = (plan: Pick<Plan, 'days'> | null, p: UserProfile, id: string, pain: readonly Joint[]): KitSwap[] =>
  (plan ? listSwaps(plan, fitCtx(p), pain, (x) => x === id) : []);

function listSwaps(plan: Pick<Plan, 'days'>, ctx: ReturnType<typeof fitCtx>, pain: readonly Joint[], isOut: (id: string) => boolean): KitSwap[] {
  return plan.days.flatMap((d, day) => {
    const out = d.ids.filter(isOut);
    const stay = d.ids.filter((id) => !out.includes(id));
    return out.map((from): KitSwap => {
      const to = substitute(from, ctx, pain, stay);
      if (to) stay.push(to);
      return { day, from, to };
    });
  });
}

/** 여러 날의 같은 바꾸기는 한 줄로 */
export function swapLines(list: readonly KitSwap[]): { from: string; to: string | null }[] {
  const seen = new Set<string>();
  return list.filter((x) => { const k = `${x.from}>${x.to}`; if (seen.has(k)) return false; seen.add(k); return true; }).map(({ from, to }) => ({ from, to }));
}

/** 하루에 이만큼은 남긴다 */
const MIN_DAY = 3;
/**
 * 미리 만든 루틴을 내 기구에 맞춘다(루틴 둘러보기 › 이 루틴으로 바꾸기) — 기구를 골라 둔 사람에게도 표에 있는 그대로 넣고 있었다.
 * 못 하는 종목은 비슷한 것으로, 대신할 것이 없으면 뺀다(하루 세 종목은 남긴다). 집에서 하는 사람이 헬스장 루틴을 고른 것은 알고 고른 것이라 그대로.
 */
export function fitRoutine(plan: Plan, p: UserProfile | null, place: readonly string[], pain: readonly Joint[] = []): { plan: Plan; swapped: number; dropped: number } {
  const same = { plan, swapped: 0, dropped: 0 };
  if (!p || !place.includes(p.env) || (p.env === 'gym' ? !isSmallGym(p) : !Array.isArray(p.equip))) return same;
  const ctx = fitCtx(p);
  const list = listSwaps(plan, ctx, pain, (id) => !canDo(id, ctx.kit));
  if (!list.length) return same;
  let next = plan;
  let dropped = 0;
  for (const x of list) {
    if (x.to) next = swapInDay(next, x.day, x.from, x.to);
    else if (next.days[x.day].ids.length > MIN_DAY) {
      next = { ...next, days: next.days.map((d, i): PlanDay => (i === x.day ? keepSets({ ...d, ids: d.ids.filter((id) => id !== x.from) }) : d)) };
      dropped++;
    }
  }
  return { plan: next, swapped: swapLines(list.filter((x) => x.to)).length, dropped };
}
