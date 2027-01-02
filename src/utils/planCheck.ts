/**
 * 내 루틴 점검(2027-01-01, 회원 의견 "내가 짠 루틴이 괜찮은지 봐 주면 좋겠다") : 지금 플랜을 한 바퀴 다 했을 때 부위마다 세트가 얼마나 되나.
 * 화면은 app/routine/check.tsx, 운동 탭에는 결론 한 줄만. AI 를 쓰지 않는다. 계산은 이 파일뿐이고 누구나 본다(추천 종목만 구독).
 *
 * 세는 법
 *  · 세트 수는 운동을 시작하면 나오는 수 그대로(prescription, 레벨별).
 *  · 다른 부위 운동에서 함께 쓰는 근육은 절반으로 더한다: 가슴 프레스 → 삼두 · 어깨, 어깨 프레스 → 삼두, 로우 · 풀다운 → 이두.
 *    (Pelland 등 2026 — 직접 1, 간접 0.5 로 센 것이 근육이 느는 것과 가장 잘 맞았다)
 *
 * 기준
 *  · '충분' 10세트부터: ACSM 2026 이 근육을 키울 때 권하는 양(부위마다 일주일 10세트쯤).
 *  · '적음' 5세트 아래: Schoenfeld 등 2017 이 나눈 세 묶음(5 아래 · 5~9 · 10 이상)의 맨 아래. 늘지 않는다는 뜻이 아니라 덜 는다는 뜻이다.
 *  · 입문은 동작을 익히는 때라 앱이 세트를 하나씩 줄여 준다 → 3세트 아래만 적다고 한다(우리 규칙).
 *  · '많음' 20세트 위: 더 해도 조금씩만 느는 때. 그 부위를 직접 하는 세트만 본다(어깨가 가슴 프레스 몫까지 더해져 많다고 나오던 것).
 *    등 · 하체 · 복근은 여러 근육이 한 부위에 묶여 있어 두 배(40)로 본다(우리 규칙).
 *  · 밀기 : 당기기는 정해진 숫자가 없다. 한쪽이 다른 쪽의 두 배를 넘고 4세트 넘게 차이 날 때만 말한다(우리 규칙).
 *  · 내 기구로 못 하는 부위(기구 없이 집에서 하는 사람의 등)는 적다고 하지 않고 기구가 필요하다고 말한다.
 *  · 주 1 · 2일은 부위를 콕 집지 않고 날이 적어서 그렇다고 말한다.
 * 팔 · 복근은 안 했다고 모자란 루틴이라고 하지 않는다. 큰 종목에서 함께 쓰인다. 앱이 짜 준 주 3일 이상 루틴에 '적다 · 많다'가 나오지 않게 시험이 지킨다.
 */
import { autoEx, exById, exByIds, PART_LABEL, PART_ORDER, type Exercise, type Part } from '../data/exercises';
import { hurts, isBig, loadSum, patternOf, type Joint, type Pattern } from '../data/joints';
import { allSlotIds } from '../data/planTemplates';
import { t, tr } from '../i18n';
import type { Plan } from '../types';
import type { MealsAsk } from './mealsAsk';
import { dayForPart } from './planEdit';
import { MAX_DAY_EX } from './planAddons';
import { daySets, prescription, sessionMinutes, type Lv } from './prescription';
import { clash, usable, type FitCtx } from './todayFit';

/** 적으면 먼저 말할 부위. 나머지(팔 · 복근)는 덧붙이는 말로만 */
export const MAIN_PARTS: readonly Part[] = ['chest', 'back', 'legs', 'shoulders'];
export const ENOUGH = 10;
const LOW: Record<Lv, number> = { 1: 3, 2: 5, 3: 5 };
const TOP = 20;
const TOP_WIDE = 40;
const topOf = (p: Part): number => (p === 'back' || p === 'legs' || p === 'abs' ? TOP_WIDE : TOP);
const SIDE_RATIO = 2;
const SIDE_GAP = 4;
/** 하루가 이보다 길면 나눠 보라고 말한다(분) */
export const LONG_DAY = 90;

export type Grade = 'none' | 'low' | 'ok' | 'good' | 'high';
export interface PartCheck { part: Part; /** 그 부위를 하는 세트 */ own: number; /** 함께 쓰는 몫까지(반 세트 단위) */ sets: number; grade: Grade }
export interface DayCheck { idx: number; name: string; minutes: number; sets: number; long: boolean }
export type Word = 'focus' | 'gear' | 'few' | 'low' | 'push' | 'pull' | 'high' | 'long' | 'extra' | 'even';
export interface PlanCheck {
  parts: PartCheck[];
  days: DayCheck[];
  push: number;
  pull: number;
  side: 'push' | 'pull' | null;
  /** 세트가 적은 큰 부위 : 모자란 순 */
  lacking: Part[];
  /** 아예 없거나 적은 팔 · 복근 */
  extra: Part[];
  high: Part[];
  /** 결론. 가장 먼저 볼 것 하나 */
  word: Word;
}

const PUSH: ReadonlySet<Pattern> = new Set<Pattern>(['hpush', 'ipush', 'dpush', 'fly', 'vpush']);
const PULL: ReadonlySet<Pattern> = new Set<Pattern>(['vpull', 'hrow', 'pullover', 'rear']);

/** 함께 쓰는 부위(절반) — 세트를 나누는 계산(utils/volume.ts)도 이것으로 센다 */
export function helpersOf(e: Exercise): readonly Part[] {
  const p = patternOf(e.id);
  if (e.part === 'chest' && (p === 'hpush' || p === 'ipush' || p === 'dpush')) return ['triceps', 'shoulders'];
  if (e.part === 'shoulders' && p === 'vpush') return ['triceps'];
  if (e.part === 'back' && (p === 'vpull' || p === 'hrow')) return ['biceps'];
  return [];
}

/** goal = 이 회원의 일주일 목표(utils/volume.ts weekTarget). 있으면 목표에 한 세트 안쪽까지를 충분으로 본다 */
const gradeOf = (part: Part, own: number, sets: number, lv: Lv, goal?: number): Grade =>
  (own > topOf(part) ? 'high' : sets <= 0 ? 'none' : sets < Math.min(LOW[lv], goal ?? LOW[lv]) ? 'low' : sets < (goal ? goal - 1 : ENOUGH) ? 'ok' : 'good');

/**
 * 내 기구로 이 부위를 할 수 있나. 맨몸으로 집에서만 하는 사람은 등을 채울 종목이 없다 →
 * '종목을 더해 보세요' 대신 기구가 있어야 한다고 말한다(2027-01-01)
 */
export function reachOf(ctx: FitCtx): (p: Part) => boolean {
  const ok = new Set(autoEx().filter((e) => usable(e.id, ctx, [])).map((e) => e.part));
  return (p) => ok.has(p);
}

export function checkPlan(plan: Pick<Plan, 'days'>, lv: Lv = 2, restPrefs?: unknown, reach: (p: Part) => boolean = () => true, goals?: Partial<Record<Part, number>>): PlanCheck {
  const own = {} as Record<Part, number>, sets = {} as Record<Part, number>;
  for (const p of PART_ORDER) { own[p] = 0; sets[p] = 0; }
  let push = 0, pull = 0;
  const days = plan.days.map((d, idx): DayCheck => {
    const exs = exByIds(d.ids);
    let total = 0;
    for (const e of exs) {
      const n = prescription(e, lv, daySets(d)).sets;
      total += n;
      const pat = patternOf(e.id);
      if (pat && e.part !== 'triceps' && PUSH.has(pat)) push += n;
      if (pat && PULL.has(pat)) pull += n;
      if (e.part in own) { own[e.part] += n; sets[e.part] += n; }
      for (const h of helpersOf(e)) sets[h] += n / 2;
    }
    const minutes = exs.length ? sessionMinutes(exs, lv, restPrefs, daySets(d)) : 0;
    return { idx, name: d.name, minutes, sets: total, long: minutes >= LONG_DAY };
  });
  const parts = PART_ORDER.map((part): PartCheck => ({ part, own: own[part], sets: sets[part], grade: gradeOf(part, own[part], sets[part], lv, goals?.[part]) }));
  const short = (r: PartCheck) => r.grade === 'none' || r.grade === 'low';
  const lacking = parts.filter((r) => MAIN_PARTS.includes(r.part) && short(r)).sort((a, b) => a.sets - b.sets).map((r) => r.part);
  const extra = parts.filter((r) => !MAIN_PARTS.includes(r.part) && short(r)).map((r) => r.part);
  const high = parts.filter((r) => r.grade === 'high').map((r) => r.part);
  const tilt = (a: number, b: number) => a > b * SIDE_RATIO && a - b > SIDE_GAP;
  const side = tilt(push, pull) ? 'push' : tilt(pull, push) ? 'pull' : null;
  // 한두 부위만 하려고 만든 루틴(코어만 · 팔만)에 '가슴이 없어요'라고 하지 않는다
  const focus = parts.filter((r) => MAIN_PARTS.includes(r.part) && r.own === 0).length >= 3;
  // 모자란 것이 모두 내 기구로는 못 하는 부위다(밀기만 많은 것도 등을 못 해서다)
  const stuck = lacking.length ? lacking.every((p) => !reach(p)) : side === 'push' && !reach('back');
  const word: Word = focus ? 'focus'
    : stuck ? 'gear'
    : lacking.length >= 3 || (lacking.length > 0 && plan.days.length <= 2) ? 'few'
    : lacking.length ? 'low'
    : side ?? (high.length ? 'high' : days.some((d) => d.long) ? 'long' : extra.length ? 'extra' : 'even');
  return { parts, days, push, pull, side, lacking: word === 'gear' && !lacking.length ? ['back'] : lacking, extra, high, word };
}

/** 이 부위를 하는 날이 없으면 함께 쓰는 부위를 하는 날에(이두는 등 날, 가슴은 어깨 날). 그것도 없으면 종목이 가장 적은 날 */
const NEAR: Partial<Record<Part, readonly Part[]>> = {
  chest: ['shoulders', 'triceps'], back: ['biceps'], shoulders: ['chest', 'triceps'], biceps: ['back'], triceps: ['chest', 'shoulders'], abs: ['legs'], legs: ['abs'],
};

export function dayToAdd(plan: Plan, part: Part, today = 0): number {
  const has = (p: Part) => plan.days.some((d) => d.ids.some((id) => exById(id)?.part === p));
  return dayForPart(plan, [part, ...(NEAR[part] ?? [])].find(has) ?? part, today);
}

export interface AddPick { id: string; day: number; /** 넣으면 늘어나는 세트 */ sets: number }

/**
 * 모자란 부위에 넣을 종목(구독) : 내 장소 · 기구 · 레벨에서 할 수 있고 아픈 곳에 힘이 많이 실리지 않는 것만(todayFit 의 대체 종목과 같은 거르기).
 * 이 루틴에 아직 없는 움직임 · 큰 종목 · 자동 루틴에 쓰는 정석 종목이 앞. 움직임이 서로 다른 것으로 고른다.
 */
export function picksFor(plan: Plan, part: Part, ctx: FitCtx, pain: readonly Joint[], today = 0, max = 2): AddPick[] {
  const day = dayToAdd(plan, part, today);
  const at = plan.days[day];
  if (!at || at.ids.length >= MAX_DAY_EX) return [];
  const all = new Set(plan.days.flatMap((d) => d.ids));
  const done = new Set([...all].map(patternOf));
  const slots = allSlotIds(ctx.place);
  const bare = (e: Exercise) => e.eq.every((k) => k === 'bw');
  const score = (e: Exercise) => (done.has(patternOf(e.id)) ? 3 : 0) + (isBig(e.id) || !MAIN_PARTS.includes(part) ? 0 : 2) + (slots.has(e.id) ? 0 : 2)
    + loadSum(e.id, pain) * 2 + (ctx.place === 'gym' && bare(e) && part !== 'abs' ? 2 : 0);
  const out: AddPick[] = [];
  const used = new Set<Pattern | undefined>();
  const list = autoEx().filter((e) => e.part === part && !all.has(e.id) && usable(e.id, ctx, pain) && !hurts(e.id, pain) && !clash(e.id, at.ids))
    .map((e, i) => ({ e, v: score(e), i })).sort((a, b) => a.v - b.v || a.i - b.i);
  for (const { e } of list) {
    const p = patternOf(e.id);
    if (used.has(p)) continue;
    used.add(p);
    out.push({ id: e.id, day, sets: prescription(e, ctx.level).sets });
    if (out.length >= max) break;
  }
  return out;
}

// ─── 화면에 적을 말 ─────────────────────────────────────────────────────────

const names = (parts: readonly Part[]): string => parts.map((p) => t(PART_LABEL[p])).join(' · ');
/** 4.5세트는 그대로, 8세트는 8로 */
export const fmtSets = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const GRADE_LABEL: Record<Grade, string> = { none: '없음', low: '적음', ok: '보통', good: '충분', high: '많음' };

/** 결론 한 줄과 그다음에 할 일 한 줄 */
export function checkWords(c: PlanCheck): { title: string; sub: string } {
  switch (c.word) {
    case 'focus': return { title: t('한 부위에 집중한 루틴이에요'), sub: t('다른 부위도 하시려면 종목을 더하거나 다른 루틴을 골라 보세요.') };
    case 'gear': return { title: t('{parts} 세트를 채우려면 기구가 필요해요', { parts: names(c.lacking) }), sub: t('덤벨 · 밴드 · 턱걸이바 가운데 하나라도 있으면 내 정보에서 골라 주세요. 할 수 있는 종목이 늘어나요.') };
    case 'few': return {
      title: c.days.length <= 2 ? t('주 {n}일이라 세트가 적은 편이에요', { n: c.days.length }) : t('전체 세트가 적은 편이에요'),
      sub: c.days.length <= 2 ? t('꾸준히 하시면 충분히 좋아져요. 더 빨리 늘리시려면 하루를 더하거나 종목을 더해 보세요.') : t('종목을 하나씩 더하면 채워져요.'),
    };
    case 'low': return { title: t('{parts} 세트가 적어요', { parts: names(c.lacking) }), sub: t('일주일 {n}세트쯤이면 충분해요. 종목을 하나 더해 보세요.', { n: ENOUGH }) };
    case 'push': return { title: t('밀기가 당기기보다 많아요'), sub: t('로우나 풀다운을 하나 더하면 앞뒤 균형이 맞아요.') };
    case 'pull': return { title: t('당기기가 밀기보다 많아요'), sub: t('프레스를 하나 더하면 앞뒤 균형이 맞아요.') };
    case 'high': return { title: t('{parts} 세트가 많은 편이에요', { parts: names(c.high) }), sub: t('여기서 더 해도 조금씩만 늘어요. 한 종목 빼고 쉬는 쪽도 좋아요.') };
    case 'long': {
      const d = [...c.days].sort((a, b) => b.minutes - a.minutes)[0];
      return { title: t('{day} 하루가 {n}분쯤 걸려요', { day: tr(d.name), n: d.minutes }), sub: t('종목 몇 개를 다른 날로 옮기면 수월해요.') };
    }
    case 'extra': return { title: t('큰 부위는 골고루 들어 있어요'), sub: t('{parts} 종목도 하나 더하면 더 고르게 돼요.', { parts: names(c.extra) }) };
    default: return { title: t('골고루 들어 있어요'), sub: t('부위별 세트도, 밀기와 당기기도 잘 맞아요.') };
  }
}

/** 종목을 더하면 좋을 부위 : 결론과 같은 순서로. 집중 루틴에는 권하지 않는다 */
export function partsToAdd(c: PlanCheck): Part[] {
  if (c.word === 'focus') return [];
  const side: Part[] = c.side === 'push' ? ['back'] : c.side === 'pull' ? ['chest'] : [];
  return [...new Set([...c.lacking, ...side, ...c.extra])].slice(0, 4);
}

/**
 * 코치 입력칸에 적어 줄 글. 보내는 것은 회원이다(식단 탭의 mealsAsk 와 같은 길, stores/coachDraftStore.ts).
 * 코치는 플랜의 종목 이름을 이미 받지만 부위별 세트는 세지 않는다. 여기서 센 숫자를 같이 준다.
 */
export function planAsk(c: PlanCheck): MealsAsk {
  const mins = c.days.map((d) => d.minutes).filter((m) => m > 0);
  const lo = Math.min(...mins), hi = Math.max(...mins);
  const lines = [
    t('내 루틴을 봐 주세요.'),
    mins.length ? (lo === hi ? t('주 {n}일, 하루 약 {a}분', { n: c.days.length, a: lo }) : t('주 {n}일, 하루 약 {a}~{b}분', { n: c.days.length, a: lo, b: hi })) : t('주 {n}일', { n: c.days.length }),
    t('일주일 세트: {list}', { list: c.parts.map((r) => `${t(PART_LABEL[r.part])} ${fmtSets(r.sets)}`).join(', ') }),
    t('무엇을 더하거나 빼면 좋을까요?'),
  ];
  return { text: lines.join('\n'), lines, today: true };
}
