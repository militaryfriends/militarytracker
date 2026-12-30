/**
 * 증량 제안(12/21) — 지난번 같은 종목에서 목표 횟수를 모든 세트에서 채웠으면, 오늘 무게를 한 걸음 올려 보자고 '제안'만 한다.
 * 사용자가 [적용]을 누르기 전에는 아무것도 바꾸지 않는다. 지난 기록은 기기에 있는 것(appStore.logs → stats.lastSetsOf)만 본다.
 *
 *  · 제안하는 때: 지난번 완료한 세트가 2개 이상 · 모두 같은 무게 · 모든 세트가 목표 횟수(범위면 위쪽 값) 이상
 *  · 제안하지 않는 때: 한 세트라도 못 채움 · 무게가 섞임(앞에서 가볍게 몸 푼 세트는 빼고 본다, 12/31) · 맨몸(무게 0) · 시간 종목(초)
 *  · 올리는 폭: 키패드 위 ± 줄과 같은 걸음(WEIGHT_STEP)
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
import type { SetDetail, SetRecord } from '../types';

/**
 * 무게 한 걸음(kg) — 키패드 위 ± 줄과 같은 값(원판 한 쌍 2.5kg). 기구마다 다른 걸음은 아직 없다.
 * 앱의 무게 단위는 kg 하나다. 다른 단위가 생기면 suggestNext 의 step 으로 그 단위의 걸음을 넘긴다.
 */
export const WEIGHT_STEP = 2.5;
/** 머신 · 케이블(무게 핀)은 한 칸이 보통 5kg — 2.5kg 를 권하면 기구에 없는 무게가 나온다(12/21 독립 검수) */
export const STACK_STEP = 5;
/** 한 번에 올리자고 하는 폭의 한도 — 지난 무게의 12.5%. 5kg 덤벨에 +2.5kg(50%) 같은 제안을 막는다 */
export const MAX_JUMP = 0.125;

/** 케틀벨은 보통 4kg 간격(8 · 12 · 16 · 20 · 24)이다 */
export const KB_STEP = 4;

/** 종목의 기구로 걸음을 고른다 — 머신 · 케이블로만 하는 종목은 5kg, 케틀벨만 쓰는 종목은 4kg, 바벨 · 덤벨 · 스미스 · 원판이 끼면 2.5kg */
export function stepFor(eq: readonly string[] | null | undefined): number {
  if (!Array.isArray(eq) || eq.length === 0) return WEIGHT_STEP;
  if (eq.every((x) => x === 'kb')) return KB_STEP;
  const stackOnly = eq.every((x) => x === 'mc' || x === 'cb');
  return stackOnly ? STACK_STEP : WEIGHT_STEP;
}
/** 증량을 제안할 걸음 — 전용 도구(메디신볼 · 악력기 · 슬레드)는 무게 간격이 제각각이라 제안하지 않는다(0) */
export const suggestStep = (eq: readonly string[] | null | undefined): number =>
  (Array.isArray(eq) && eq.length > 0 && eq.every((x) => x === 'etc') ? 0 : stepFor(eq));
/** 세트 칸 입력 상한(appStore 의 MAX_INPUT 과 같다) — 이 위로는 제안하지 않는다 */
const MAX_WEIGHT = 1000;
const EPS = 1e-6;

const round2 = (n: number): number => Math.round(n * 100) / 100;
/** 세트 칸 글자 → 숫자('62,5' 도 받음, 음수 · 이상값은 0) — 화면(SessionPlayer toNum) · 저장(appStore num)과 같은 읽기 */
const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export interface RepTarget {
  /** 채워야 하는 횟수 — 범위('6-10')면 위쪽 값, 값 하나('21')면 그 값 */
  top: number;
  /** 시간 종목('30-60초') */
  timed: boolean;
}

/** 계획의 반복 글자(종목 표의 r: '6-10' · '21' · '30-60초') → 목표. 숫자를 못 읽으면 null */
export function repTarget(r: string | number | null | undefined): RepTarget | null {
  if (typeof r === 'number') return Number.isFinite(r) && r > 0 ? { top: r, timed: false } : null;
  if (typeof r !== 'string') return null;
  const nums = (r.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  return { top: Math.max(...nums), timed: r.includes('초') };
}

/**
 * 계획 반복 글자의 낮은 쪽 숫자('12-20' → 12 · '8' → 8 · '30-60초' → 30). 못 읽으면 0.
 * 지난 기록이 없는 종목의 횟수 칸에 흐리게 깔아 두는 값(setPad.setHint 의 planR) — 낮은 쪽이라
 * 이 값만으로는 '목표를 다 채웠다'(무게 올리기 제안, top 기준)가 되지 않는다.
 */
export function repFloor(r: string | number | null | undefined): number {
  if (typeof r === 'number') return Number.isFinite(r) && r > 0 ? Math.round(r) : 0;
  if (typeof r !== 'string') return 0;
  const nums = (r.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.round(Math.min(...nums)) : 0;
}

export interface Suggestion {
  /** 지난번 무게 */
  from: number;
  /** 오늘 제안하는 무게 */
  to: number;
  /** 지난번 모든 세트가 실제로 채운 횟수(가장 적게 한 세트 — 목표 이상) */
  reps: number;
}

const validSet = (d: unknown): d is SetDetail =>
  !!d && typeof d === 'object'
  && typeof (d as SetDetail).w === 'number' && Number.isFinite((d as SetDetail).w)
  && typeof (d as SetDetail).r === 'number' && Number.isFinite((d as SetDetail).r);

/**
 * 지난번 완료한 세트(lastSets)와 계획의 반복(target)으로 오늘 무게를 제안한다. 조건이 하나라도 안 맞으면 null.
 * step — 올리는 폭. 안 주면 WEIGHT_STEP(kg).
 */
export function suggestNext(
  lastSets: readonly SetDetail[] | null | undefined,
  target: string | number | null | undefined,
  opts: { step?: number; minSets?: number; maxJump?: number } = {},
): Suggestion | null {
  const goal = repTarget(target);
  // 시간 종목(초)은 '횟수를 채웠다'고 말하기 애매해 제안하지 않는다
  if (!goal || goal.timed) return null;
  // 지난번에 계획한 세트 수(minSets)만큼은 해야 '모두 채웠다'고 말한다 — 4세트 계획에 2세트만 하고 끝낸 날은 제안하지 않는다
  const need = Math.max(2, Number.isFinite(opts.minSets) ? Math.floor(opts.minSets as number) : 2);
  if (!Array.isArray(lastSets) || lastSets.length < need || !lastSets.every(validSet)) return null;
  // Array.isArray 는 readonly 배열을 any[] 로 좁힌다 — 타입을 되돌려 둔다
  const all: readonly SetDetail[] = lastSets;
  // 앞쪽의 가벼운 세트(가장 무거운 무게의 80% 이하)는 몸풀기로 보고 뺀다 — 60kg 한 세트를 적으면 본세트를 다 채워도 제안이 없었다
  const top = Math.max(...all.map((d) => d.w));
  const lead = all.findIndex((d) => !(d.w <= top * 0.8 + EPS));
  const sets = all.slice(Math.max(0, lead));
  if (sets.length < 2 || sets.length < need - 2) return null;
  const from = sets[0].w;
  // 맨몸(무게 0)은 무게를 제안하지 않는다
  if (!(from > 0)) return null;
  if (!sets.every((d) => Math.abs(d.w - from) < EPS)) return null;
  if (!sets.every((d) => d.r >= goal.top)) return null;
  const step = opts.step ?? WEIGHT_STEP;
  if (!(Number.isFinite(step) && step > 0)) return null;
  // 가벼운 무게에 큰 걸음은 권하지 않는다(5kg → 7.5kg 는 +50%)
  if (step / from > (opts.maxJump ?? MAX_JUMP) + EPS) return null;
  const to = round2(from + step);
  if (to > MAX_WEIGHT) return null;
  // reps — 지난번 모든 세트가 실제로 채운 횟수(가장 적게 한 세트). 목표보다 많이 했으면 화면의 '지난 기록'과 같은 숫자가 나온다
  return { from, to, reps: Math.min(...sets.map((d) => d.r)) };
}

/**
 * 오늘 이 제안을 보일지 — 아직 안 한 세트가 있고, 오늘 무게가 이미 지난번보다 높게 들어가 있지 않을 때만.
 * 오늘 지난번보다 가볍게 끝낸 세트가 있으면(가볍게 가는 날) 올리자고 하지 않는다.
 */
export function offerToday(s: Suggestion, today: readonly SetRecord[]): boolean {
  if (!today.some((st) => !st.done)) return false;
  if (today.some((st) => num(st.w) > s.from + EPS)) return false;
  if (today.some((st) => st.done && num(st.w) > 0 && num(st.w) < s.from - EPS)) return false;
  return true;
}

/**
 * [적용] — 아직 완료하지 않은 세트의 무게만 바꾼다. 완료한 세트(무게 · 횟수 · 체크)와 안 한 세트의 횟수는 그대로.
 * 새 배열을 돌려준다(원본은 건드리지 않는다). 무게가 이상하면(0 이하 · 상한 초과 · 숫자 아님) 아무것도 바꾸지 않는다.
 */
export function withOpenWeight<T extends SetRecord>(sets: readonly T[], kg: number, from?: number): T[] {
  if (!(Number.isFinite(kg) && kg > 0 && kg <= MAX_WEIGHT)) return [...sets];
  const w = String(round2(kg));
  return sets.map((st) => {
    if (st.done) return st;
    // 손으로 다른 무게를 쳐 둔 칸은 그대로 둔다 — 비어 있거나 지난번 무게(from)와 같은 칸만 바꾼다(12/21 독립 검수)
    const cur = num(st.w);
    if (from != null && cur > 0 && Math.abs(cur - from) > EPS) return st;
    return { ...st, w };
  });
}

/** 이만큼(일) 넘게 안 한 종목에는 무게를 올리자고 하지 않는다 — 다치거나 여행으로 쉬었다 온 날은 지난 무게부터(12/25) */
export const LONG_GAP_DAYS = 21;
/** 이 종목을 오래 쉬었나. 날짜(YYYY-MM-DD)를 못 읽으면 아니라고 본다 */
export const longGap = (lastDate: string, today: string): boolean =>
  (Date.parse(today) - Date.parse(lastDate)) / 86_400_000 > LONG_GAP_DAYS;

/** 제안을 닫은(또는 적용한) 종목 목록에 더한다 — 저장본이 옛 형식 · 깨진 모양이어도 문자열 목록으로 */
export function withSuggestOff(list: unknown, exId: string): string[] {
  const cur = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  return cur.includes(exId) ? cur : [...cur, exId];
}

/** 이번 운동에서 이 종목의 제안을 닫았는가 */
export const isSuggestOff = (list: unknown, exId: string): boolean =>
  Array.isArray(list) && list.includes(exId);
