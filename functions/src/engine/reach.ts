// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/reach.ts. 고친 뒤 npm run engine:sync
/**
 * 목표 몸에 닿았나 · 닿은 뒤 무엇을 기준으로 먹나 — 앱(화면 · 식단 탭)과 서버(체크인 판정 · AI 식단)가 같은 파일을 쓴다.
 * scripts/engine-sync.mjs 가 functions/src/engine/ 로 복사한다(React Native · Firebase import 금지).
 */
import { updateComp, type BodyComp, type Sex } from './bodyComp';
import { STRATEGY, TAIL_OVER_BF, expectedPoint, progressPct, type MonthPoint, type Phase, type Strategy } from './projection';

// ─── 목표 몸 도착 (12/23 실사용 검수) ───────────────────────────────────────
/**
 * 엔진이 카드의 도착 달을 정할 때 '닿았다'고 보는 폭과 같은 값(projection.ts buildCards · simulateStrategyTo):
 * 감량은 목표 체지방 + 0.3%p 안, 증량은 목표 nFFMI − 0.05 이상. 엔진 파일은 그대로 두고 판정에만 쓴다.
 *
 * 왜 필요한가 — progressPct 는 목표 점까지의 '거리'라, 계획한 체중에 정확히 와도 추정 체지방이 소수점만큼 달라
 * 99% 에서 멈추고(9개월 계획대로 → 끝까지 99%), 목표보다 더 가면 거리가 다시 늘어 % 가 내려갔다(목표 초과 → 83%).
 * 화면은 100% 를 한 번도 못 보여 줬다.
 */
export const REACH_BF_PCT = 0.3;
export const REACH_NFFMI = 0.05;
/** 체중으로 볼 때의 폭 — 하루 출렁임보다 작게(체지방 0.3%p 와 비슷한 무게) */
export const REACH_KG = 0.3;

export type CompPoint = Pick<BodyComp, 'bfPct' | 'nffmi' | 'fmKg' | 'ffmKg'>;
/** 도착 판정에 쓰는 프로젝트 값 — 앱의 BodyProject · 서버의 BodyProjectDoc 둘 다 이 모양을 가진다 */
export interface ReachProject {
  baseline: Pick<BodyComp, 'bfPct' | 'nffmi'>;
  goal: { bfPct: number; nffmi: number };
  input: { weightKg: number; sex?: Sex };
  end: { weightKg: number };
  /** 전체 개월 — 있으면 끝 체중을 지금 쓰는 트랙에서 읽는다(planEndKg) */
  months?: number;
  /** 감량 뒤 린매스업이 붙은 계획(12개월 감량 카드)을 가려내는 값 — 없으면 한 방향 계획으로 본다 */
  track?: readonly MonthPoint[];
  trackOffset?: number;
  strategy?: Strategy;
}

// ─── 감량 → 고정 → 린매스업 계획 (12/23 대표 결정 · 도착 판정은 12/25) ──────
/**
 * 12개월 감량 카드는 끝에서 체중이 조금 다시 는다. 그래서 '끝 몸'은 감량 막바지에 이미 지나친 몸이다 —
 * 끝 체중 · 끝 체지방만 견주면 4개월째에 '목표 몸 도착'이 뜨고, 식단이 유지 칼로리에 묶여 린매스업이 시작되지 않는다.
 * 그래서 이런 계획은 둘로 나눠 본다: 감량 목표(고정할 몸)에 닿았나(cutDone) · 린매스업 달에 끝 몸에 닿았나(goalReached).
 */
export interface TailPlan {
  /** 고정할 몸 — 감량이 끝난 점(린매스업 중에 다시 계산한 계획이면 그 시작 점) */
  hold: MonthPoint;
  /** 린매스업이 시작되는 달 — 시작부터 지난 개월로 센다 */
  gainFrom: number;
}
export function tailOf(p: Pick<ReachProject, 'track' | 'trackOffset' | 'strategy'>): TailPlan | null {
  if (!p.track?.length || !p.strategy || STRATEGY[p.strategy]?.phase !== 'cut') return null;
  const g = p.track.findIndex((x) => x.phase === 'gain');
  return g < 0 ? null : { hold: p.track[g], gainFrom: g + (p.trackOffset ?? 0) };
}
/**
 * 계획의 끝 체중 — 재계산한 프로젝트는 트랙이 새것인데 end 는 처음 계획 그대로라, 새 계획을 다 따라가도 도착이 안 됐다(12/29 걸어 보기).
 * 지금 쓰는 트랙의 끝 달에서 읽고, 모르면 저장된 end.
 */
export function planEndKg(p: Pick<ReachProject, 'track' | 'trackOffset' | 'months' | 'end'>): number {
  const v = p.track?.length && p.months ? expectedPoint(p.track, p.trackOffset ?? 0, p.months)?.weightKg : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : p.end.weightKg;
}
/** 린매스업 달에 끝 몸으로 볼 수 있는 폭 — 감량을 못 끝낸 몸(더 무겁고 지방이 많다)을 도착으로 세지 않게(체지방 폭은 projection TAIL_OVER_BF) */
const TAIL_OVER_KG = 1.02;

/**
 * 감량 목표에 닿았나 — 린매스업이 붙은 계획에서 린매스업 전까지만 본다(그 밖의 계획은 언제나 false, 도착은 goalReached).
 * 재는 법은 goalReached 와 같다: 체지방이 고정할 몸의 폭 안이거나, 인바디가 아니면 체중이 고정할 체중 이하.
 */
export function cutDone(p: ReachProject, comp: CompPoint, measured: boolean, month: number, byBody = measured): boolean {
  const tail = tailOf(p);
  if (!tail || month >= tail.gainFrom) return false;
  if (byBody && comp.bfPct <= tail.hold.bfPct + REACH_BF_PCT) return true;
  return !measured && round1(comp.fmKg + comp.ffmKg) <= round1(tail.hold.weightKg + REACH_KG);
}
const round1 = (v: number) => Math.round(v * 10);
/** 시작과 끝 체중 차이가 이보다 작으면 체중으로 셀 길이 없다 — 몸(체지방 · 근육)으로 본다 */
const MIN_ROAD_KG = 1;

/**
 * 지금 몸이 목표 몸에 닿았나.
 *  · 몸으로: 빼야 하는 프로젝트는 체지방, 붙여야 하는 프로젝트는 근육(nFFMI), 둘 다면 둘 다 — 엔진의 도착 폭 안.
 *  · 체중으로: 계획한 끝 체중에 닿았다(0.1kg 단위). 체중만 넣는 체크인은 체지방 · 근육이 '체중에서 나눈 추정'(updateComp)인데,
 *    그 나누는 비율이 카드의 계획과 달라 근육 유지 감량 · 벌크업은 계획 체중에 정확히 와도 추정 몸이 목표 점에 못 간다
 *    (계획대로 → 엔진 진행률 80% · 40% 에서 끝남, 12/23 확인). 추정으로는 도착을 가릴 수 없어 잴 수 있는 값(체중)으로 본다.
 *    반대로 추정 몸이 먼저 목표 점을 지나기도 한다 — 81.7kg 까지 가는 벌크업이 78.2kg 에서 넉 달 일찍 '도착'이 됐다(12/29).
 *    그래서 체중만 아는 몸은 체중 하나로만 본다(시작과 끝이 1kg 도 안 다른 계획만 몸으로).
 *  · byBody: 마지막 체크인이 인바디라 몸으로도 볼 수 있다(그 뒤 체중만 적은 날). measured 면 언제나 참.
 *  · measured: 이 몸이 인바디로 잰 값이면 체중으로 보지 않는다 — 잰 체지방 · 근육이 답이다.
 *  · month: 시작부터 지난 개월. 감량 뒤 린매스업이 붙은 계획(tailOf)은 린매스업 달이 되기 전에는 도착이 아니다 — 모르면 아직으로 본다.
 */
export function goalReached(p: ReachProject, comp: CompPoint, measured = false, month?: number, byBody = measured): boolean {
  const tail = tailOf(p);
  if (tail) {
    if (month === undefined || month < tail.gainFrom) return false;
    const kg = comp.fmKg + comp.ffmKg;
    // 감량을 못 끝낸 몸은 체중이 끝 체중과 비슷해도 도착이 아니다(12/29 — 반만 뺀 사람이 100% 가 됐다가 25% 로 떨어졌다)
    if (comp.bfPct > p.goal.bfPct + TAIL_OVER_BF) return false;
    if (byBody && comp.nffmi >= p.goal.nffmi - REACH_NFFMI) return true;
    const endKg = planEndKg(p);
    return !measured && round1(kg) >= round1(endKg - REACH_KG) && kg <= endKg * TAIL_OVER_KG;
  }
  const needFat = p.goal.bfPct < p.baseline.bfPct - REACH_BF_PCT;
  const needMuscle = p.goal.nffmi > p.baseline.nffmi + REACH_NFFMI;
  const inBody = (needFat || needMuscle)
    && (!needFat || comp.bfPct <= p.goal.bfPct + REACH_BF_PCT) && (!needMuscle || comp.nffmi >= p.goal.nffmi - REACH_NFFMI);
  const start = p.input.weightKg;
  const end = planEndKg(p);
  const noRoad = !(end > 0) || Math.abs(end - start) < MIN_ROAD_KG;
  if (measured || noRoad) return inBody;
  if (byBody && inBody) return true;
  const now = comp.fmKg + comp.ffmKg;
  return end < start ? round1(now) <= round1(end + REACH_KG) : round1(now) >= round1(end - REACH_KG);
}

// ─── 목표 몸까지 % (12/29 끝까지 걸어 보기) ─────────────────────────────────
/**
 * 계획의 '길'을 따라 얼마나 왔나(0~100). 앱 화면과 서버 체크인 판정이 이 둘(bodyPct · planPct)로 견준다.
 *
 * 예전엔 목표 점까지의 거리(progressPct)만 봤다. 계획과 똑같이 가는 사람을 28일마다 돌려 보니 두 가지가 틀렸다.
 *  · 체중만 적는 사람의 체지방은 '체중에서 나눈 추정'(updateComp)인데 나누는 비율이 카드의 계획과 달라, 벌크업은 30명 중 28명이
 *    계획 체중에 정확히 와도 '느려요'를 두 번 받고 기간이 늘어났다 → 잰 값(체중)으로 견준다. 인바디로 잰 체크인만 몸(체지방 · 근육)으로 본다.
 *  · 감량 뒤 린매스업이 붙은 계획은 감량 끝에서 목표 점을 지나쳤다가 돌아와, 잘하고 있는데 71% → 66% 로 내려갔다
 *    → 감량 구간과 린매스업 구간을 이어 붙인 길이로 센다. 계획대로면 내려가지 않는다.
 */
const part = (from: number, to: number, v: number): number =>
  (Math.abs(to - from) < 1e-9 ? 1 : Math.max(0, Math.min(1, (v - from) / (to - from))));

function roadPct(p: ReachProject, at: Pick<BodyComp, 'bfPct' | 'nffmi'> & { kg: number }, month: number, byBody: boolean): number {
  const sex: Sex = p.input.sex ?? 'male';
  const start = p.input.weightKg;
  const end = planEndKg(p);
  const tail = tailOf(p);
  if (!tail) {
    if (byBody || Math.abs(end - start) < MIN_ROAD_KG) return progressPct(sex, p.baseline, at, p.goal);
    return part(start, end, at.kg) * 100;
  }
  const hold = tail.hold;
  const a = Math.max(0, start - hold.weightKg);
  const b = Math.max(0, end - hold.weightKg);
  if (a + b < MIN_ROAD_KG) return progressPct(sex, p.baseline, at, p.goal);
  const cutShare = a / (a + b);
  const cut = byBody ? progressPct(sex, p.baseline, at, hold) / 100 : a < 1e-9 ? 1 : part(start, hold.weightKg, at.kg);
  const cutOver = at.bfPct <= hold.bfPct + REACH_BF_PCT;
  // 린매스업 달인데 감량을 못 끝낸 몸이면(무겁고 지방이 많다) 아직 감량 구간이다
  if (month < tail.gainFrom || at.bfPct > p.goal.bfPct + TAIL_OVER_BF) return cutShare * (cutOver ? 1 : cut) * 100;
  const gain = byBody ? part(hold.nffmi, p.goal.nffmi, at.nffmi) : part(hold.weightKg, end, at.kg);
  return (cutShare + (1 - cutShare) * gain) * 100;
}

/** 지금 몸의 진행률. byBody: 인바디로 잰 몸 — 체지방 · 근육으로 견준다. month: 시작부터 지난 개월 */
export const bodyPct = (p: ReachProject, comp: CompPoint, byBody: boolean, month: number): number =>
  roadPct(p, { ...comp, kg: comp.fmKg + comp.ffmKg }, month, byBody);

/**
 * 그때의 예상 진행률 — month 는 소수(1.6개월)도 받는다. 예전엔 정수 달로 끊어 27일째 예상이 0% 라 계획대로 가는 사람에게 '예상보다 앞'이라고 했다.
 */
export function planPct(p: ReachProject & { track: readonly MonthPoint[]; trackOffset: number; months: number }, month: number, byBody: boolean): number {
  const m = Math.max(p.trackOffset, Math.min(p.months, Number.isFinite(month) ? month : 0));
  const at = (k: number): number => {
    if (k >= p.months) return 100;
    const pt = expectedPoint(p.track, p.trackOffset, k);
    return roadPct(p, { bfPct: pt.bfPct, nffmi: pt.nffmi, kg: pt.weightKg }, k, byBody);
  };
  const lo = Math.floor(m);
  return lo === m ? at(lo) : at(lo) + (at(lo + 1) - at(lo)) * (m - lo);
}

/**
 * 오래 쉬었다 돌아온 사람(12/29) — 마지막 판정(없으면 시작)에서 8주가 넘었으면 체크인 한 번을 통째로 건너뛴 것이다.
 * 달력은 그동안에도 가서 돌아온 첫날부터 '예상보다 한참 뒤'였고, 두 번 연속 느려야 다시 계산해 한 달을 더 뒤처진 사람으로 지냈다.
 * 돌아온 첫 체크인에서 뒤처졌으면 바로 지금 몸에서 다시 계산한다(서버 judgeCheckin).
 */
export const AWAY_DAYS = 56;
export const wasAway = (lastAt: string, now: number): boolean => now - Date.parse(lastAt) >= AWAY_DAYS * 86_400_000;

// ─── 체크인을 건너뛴 사람의 지금 몸 (12/29) ─────────────────────────────────
const MONTH_MS = 30.44 * 86_400_000;
/**
 * 감량이 끝날 무렵의 체중 — 마지막 판정(since)은 감량 중이었는데 지금은 린매스업 달일 때만.
 * 78 → 68.6 → 72.1kg 을 78 → 72.1 한 번에 나누면 뺀 지방이 덜 빠진 것으로 나와, 체중은 계획대로인데 "예상보다 32%p 뒤"라고 했다.
 */
export function turnKg(
  p: Pick<ReachProject, 'track' | 'trackOffset' | 'strategy'> & { startedAt: string },
  since: number, prevKg: number, nowKg: number, now: number, weights: readonly { t: number; kg: number }[],
): number | null {
  const tail = tailOf(p);
  if (!tail) return null;
  const turn = Date.parse(p.startedAt) + tail.gainFrom * MONTH_MS;
  if (!(since < turn && now > turn)) return null;
  const list = weights.filter((w) => w.t > since && w.t <= turn && w.kg > 0).sort((x, y) => y.t - x.t);
  if (!list.length) return null;
  const near = list.filter((w) => w.t >= list[0].t - 14 * 86_400_000).map((w) => w.kg).sort((x, y) => x - y);
  const kg = near[Math.floor(near.length / 2)];
  return kg < prevKg && kg < nowKg ? kg : null;
}
/** 직전 체성분에서 지금 체중으로 — 감량 끝(turnKg)을 거쳐 왔으면 두 번에 나눠 */
export const compVia = (prev: BodyComp, heightCm: number, kg: number, viaKg: number | null, inbodyBf?: number): BodyComp =>
  updateComp(viaKg === null ? prev : updateComp(prev, heightCm, viaKg), heightCm, kg, inbodyBf);

// ─── 닿은 뒤의 식단 (12/24 대표 "고쳐") ─────────────────────────────────────
/** 식단 기준을 고르는 데 쓰는 프로젝트 값 */
export interface ReachTrack {
  track: readonly MonthPoint[];
  trackOffset: number;
  months: number;
  /** 체크인에서 목표 몸에 닿았다고 판정된 때 — 서버(judgeCheckin)만 적는다. 다음 체크인에서 못 미치면 다시 비운다 */
  reachedAt?: string | null;
  /** 감량 뒤 린매스업이 붙은 계획에서 감량 목표에 닿은 때(cutDone) — 서버만 적는다 */
  cutDoneAt?: string | null;
  strategy?: Strategy;
  /** 마지막 체크인 — null 이면 아직 한 번도 안 했다. 없으면(옛 자료) 모른다 */
  lastCheckinId?: string | null;
  /** 마지막 체크인이 몇 개월째였나 — 서버만 적는다 */
  lastCheckMonth?: number | null;
}

/**
 * 체크인으로 확인하지 않은 달에는 더 먹는 단계로 넘어가지 않는다 — 감량 → 고정 · 고정 → 린매스업.
 * 체크인 없이 달력만 지나 하루 목표가 2,170 → 2,890kcal 로 말없이 올랐다(12/31, 체중은 0.5kg 만 줄었고 프로젝트는 멈춰 있었다).
 * seen = 마지막으로 확인한 달. 모르면(undefined) 달력 그대로.
 */
export function heldMonth(phaseAt: (m: number) => Phase | undefined, seen: number | undefined, month: number): number {
  if (seen === undefined) return month;
  for (let m = Math.max(0, seen); m < month; m++) {
    const a = phaseAt(m), b = phaseAt(m + 1);
    if ((a === 'cut' && b !== 'cut') || (a === 'keep' && b === 'gain')) return m;
  }
  return month;
}
/** 체크인으로 확인한 달 — 한 번도 안 했으면 0, 옛 자료라 모르면 undefined */
export const seenMonth = (p: Pick<ReachTrack, 'lastCheckinId' | 'lastCheckMonth'>): number | undefined =>
  (typeof p.lastCheckMonth === 'number' ? p.lastCheckMonth : p.lastCheckinId === null ? 0 : undefined);

/**
 * 식단 · '지금 단계' 표시가 따르는 지점.
 *  · 보통은 달력 달의 계획 지점(expectedPoint) 그대로.
 *  · 체크인에서 목표 몸에 닿은 프로젝트(reachedAt)는, 달력이 아직 감량 · 증량 달이어도 계획의 끝 지점(목표 체중)을 '고정'으로 먹는다.
 *    화면은 "이제 이 몸을 지켜요"인데 식단만 감량 칼로리(예: 1,350kcal)로 남던 것을 고친다(12/23 실사용 검수 — 가장 큰 미해결).
 *    계획대로 가서 고정 구간에 들어간 사람과 같은 숫자가 나온다.
 * 앱(calcBodyStats)과 서버(projectDiet · 플랜 머리말 · 체크인 리포트)가 이 함수 하나로 고른다 — "숫자는 한 곳에서만".
 * 체중 기록만으로는 바뀌지 않는다(하루 체중으로 식단이 오르내리지 않게) — 체크인 판정이 기준이다.
 */
export function nutritionPoint(p: ReachTrack, month: number): MonthPoint {
  const monthIndex = heldMonth((m) => expectedPoint(p.track, p.trackOffset, m)?.phase, seenMonth(p), month);
  const pt = expectedPoint(p.track, p.trackOffset, monthIndex);
  const tail = tailOf(p);
  // 감량 → 고정 → 린매스업: 감량을 일찍 끝냈으면 고정할 몸을 지키는 양으로, 린매스업은 달력대로 시작한다
  if (tail && pt.phase === 'cut') return p.cutDoneAt ? { ...tail.hold, phase: 'keep' } : pt;
  if (!p.reachedAt || pt.phase === 'keep') return pt;
  return { ...expectedPoint(p.track, p.trackOffset, p.months), phase: 'keep' };
}
