/**
 * 휴식 시간 기억(12/21) — 운동 중 ±15초로 바꾼 휴식을 종목별로 기억해, 다음 세트 · 다음 운동에서 그 값으로 시작한다.
 * 종목마다 권장 휴식(45~180초)이 달라 종목별로 기억한다. 권장값과 같아지면 기억을 지운다(되돌린 것).
 *
 * 기기에만 둔다 — appStore.restByUser(계정 uid → 종목 id → 초). 서버 문서에는 쓰지 않는다.
 * 계정별로 나눠 두어 로그아웃 · 다른 계정 로그인에도 남의 값이 섞이지 않는다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** ± 한 번에 바뀌는 초 */
export const REST_STEP = 15;
/** 기억하는 휴식의 범위 — 15초 ~ 10분 */
export const REST_MIN = 15;
export const REST_MAX = 600;
/** 종목 표에서 권장 휴식을 못 찾을 때 */
export const REST_FALLBACK = 75;

/** 종목 id → 초 */
export type RestPrefs = Record<string, number>;
/** 계정 uid → 종목별 휴식 */
export type RestByUser = Record<string, RestPrefs>;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** 기억해 둘 수 있는 값인가 — 저장본이 깨졌거나 옛 형식이어도 이상한 휴식으로 시작하지 않게 */
export const validRest = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= REST_MIN && v <= REST_MAX;

/** 이 계정이 기억해 둔 값들 — 로그인 전이거나 저장본에 없거나 모양이 깨졌으면 빈 것 */
export function prefsOf(all: unknown, uid: string | null | undefined): RestPrefs {
  if (!uid || !isObj(all)) return {};
  const mine = all[uid];
  return isObj(mine) ? (mine as RestPrefs) : {};
}

/** 이 종목의 휴식(초) — 기억한 값이 있으면 그 값, 없거나 이상하면 권장값 */
export function restFor(prefs: unknown, exId: string, base: number): number {
  const v = isObj(prefs) ? prefs[exId] : undefined;
  return validRest(v) ? v : base;
}

/** ±초를 더한 휴식 — 기억하는 범위(15초 ~ 10분) 안으로 */
export function nudgedRest(cur: number, delta: number): number {
  return Math.min(REST_MAX, Math.max(REST_MIN, Math.round(cur + delta)));
}

/**
 * 진행 중인 휴식에 ±초 — 남은 초(화면에 보이는 올림값)와 이번 휴식의 길이에서 다음 값을 정한다.
 * 남은 시간보다 많이 줄이면 null(건너뛰기와 같다 — 휴식을 끝내고, 기억은 바꾸지 않는다).
 */
export function nudgePlan(leftSec: number, plannedSec: number, delta: number): { left: number; planned: number } | null {
  if (!(leftSec + delta > 0)) return null;
  return { left: leftSec + delta, planned: nudgedRest(plannedSec, delta) };
}

/**
 * 기억해 둘 값(12/21 검수) — 이번 휴식은 마음대로 줄여도, 다음 휴식의 시작값으로 기억하는 것은 권장값의 절반(15초 단위 올림)까지만.
 * −15초를 '조금 건너뛰기'로 여러 번 눌러도 다음 세트가 15초 휴식으로 시작하지 않게 한다. 늘리는 쪽은 그대로.
 */
export function rememberedRest(plannedSec: number, baseSec: number): number {
  const floor = Math.max(REST_MIN, Math.ceil(baseSec / 2 / REST_STEP) * REST_STEP);
  return Math.max(plannedSec, floor);
}

/** 모양이 맞는 값만 남긴 사본(계정 하나) */
const cleanPrefs = (prefs: RestPrefs): RestPrefs => {
  const out: RestPrefs = {};
  for (const [k, v] of Object.entries(prefs)) if (validRest(v)) out[k] = v;
  return out;
};

/** 다른 계정 것은 그대로 두고 이 계정 것만 바꾼 사본 — 이 계정에 남은 값이 없으면 계정 칸도 지운다 */
function replaceMine(all: unknown, uid: string, mine: RestPrefs): RestByUser {
  const out: RestByUser = {};
  if (isObj(all)) for (const [k, v] of Object.entries(all)) if (k !== uid && isObj(v)) out[k] = v as RestPrefs;
  if (Object.keys(mine).length) out[uid] = mine;
  return out;
}

/** 이 종목의 휴식을 기억한다 — 권장값과 같으면 기억을 지운다(되돌린 것). 새 객체를 돌려준다 */
export function withRest(all: unknown, uid: string, exId: string, sec: number, base: number): RestByUser {
  const mine = cleanPrefs(prefsOf(all, uid));
  if (!validRest(sec) || sec === base) delete mine[exId];
  else mine[exId] = sec;
  return replaceMine(all, uid, mine);
}

/** 이 종목의 기억을 지운다(권장값으로 되돌리기) */
export function withoutRest(all: unknown, uid: string, exId: string): RestByUser {
  const mine = cleanPrefs(prefsOf(all, uid));
  delete mine[exId];
  return replaceMine(all, uid, mine);
}

/**
 * 이 계정의 기억을 통째로 지운 사본 — 계정 삭제가 끝났을 때만 쓴다(12/21 검수 S3-3).
 * 로그아웃 · 계정 전환에는 쓰지 않는다(다시 들어오면 그대로여야 한다). 다른 계정 칸은 그대로 둔다.
 */
export function withoutUser(all: unknown, uid: string | null | undefined): RestByUser {
  const out: RestByUser = {};
  if (isObj(all)) for (const [k, v] of Object.entries(all)) if (k !== uid && isObj(v)) out[k] = v as RestPrefs;
  return out;
}

/**
 * 두 저장본을 합친다 — 계정 · 종목마다 newer 가 이긴다(늦게 끝난 저장본 복원을 그 사이 바꾼 값과 합칠 때).
 * 모양이 깨진 칸은 버린다.
 */
export function mergeRest(older: unknown, newer: unknown): RestByUser {
  const out: RestByUser = {};
  for (const src of [older, newer]) {
    if (!isObj(src)) continue;
    for (const [uid, prefs] of Object.entries(src)) {
      if (!isObj(prefs)) continue;
      const mine = { ...(out[uid] ?? {}), ...cleanPrefs(prefs as RestPrefs) };
      if (Object.keys(mine).length) out[uid] = mine;
    }
  }
  return out;
}
