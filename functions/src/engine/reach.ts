// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/reach.ts. 고친 뒤 npm run engine:sync
/**
 * 목표 몸에 닿았나 · 닿은 뒤 무엇을 기준으로 먹나 — 앱(화면 · 식단 탭)과 서버(체크인 판정 · AI 식단)가 같은 파일을 쓴다.
 * scripts/engine-sync.mjs 가 functions/src/engine/ 로 복사한다(React Native · Firebase import 금지).
 */
import type { BodyComp } from './bodyComp';
import { expectedPoint, type MonthPoint } from './projection';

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

export type CompPoint = Pick<BodyComp, 'bfPct' | 'nffmi' | 'fmKg' | 'ffmKg'>;
/** 도착 판정에 쓰는 프로젝트 값 — 앱의 BodyProject · 서버의 BodyProjectDoc 둘 다 이 모양을 가진다 */
export interface ReachProject {
  baseline: Pick<BodyComp, 'bfPct' | 'nffmi'>;
  goal: { bfPct: number; nffmi: number };
  input: { weightKg: number };
  end: { weightKg: number };
}
const round1 = (v: number) => Math.round(v * 10);

/**
 * 지금 몸이 목표 몸에 닿았나.
 *  · 몸으로: 빼야 하는 프로젝트는 체지방, 붙여야 하는 프로젝트는 근육(nFFMI), 둘 다면 둘 다 — 엔진의 도착 폭 안.
 *  · 체중으로: 계획한 끝 체중에 닿았다(0.1kg 단위). 체중만 넣는 체크인은 체지방 · 근육이 '체중에서 나눈 추정'(updateComp)인데,
 *    그 나누는 비율이 카드의 계획과 달라 근육 유지 감량 · 벌크업은 계획 체중에 정확히 와도 추정 몸이 목표 점에 못 간다
 *    (계획대로 → 엔진 진행률 80% · 40% 에서 끝남, 12/23 확인). 추정으로는 도착을 가릴 수 없어 잴 수 있는 값(체중)으로 본다.
 *  · measured: 이 몸이 인바디로 잰 값이면 체중으로 보지 않는다 — 잰 체지방 · 근육이 답이다.
 */
export function goalReached(p: ReachProject, comp: CompPoint, measured = false): boolean {
  const needFat = p.goal.bfPct < p.baseline.bfPct - REACH_BF_PCT;
  const needMuscle = p.goal.nffmi > p.baseline.nffmi + REACH_NFFMI;
  const byBody = (needFat || needMuscle)
    && (!needFat || comp.bfPct <= p.goal.bfPct + REACH_BF_PCT) && (!needMuscle || comp.nffmi >= p.goal.nffmi - REACH_NFFMI);
  if (byBody || measured) return byBody;
  const now = round1(comp.fmKg + comp.ffmKg);
  const start = round1(p.input.weightKg);
  const end = round1(p.end.weightKg);
  if (!(end > 0) || end === start) return false;
  return end < start ? now <= end : now >= end;
}

// ─── 닿은 뒤의 식단 (12/24 대표 "고쳐") ─────────────────────────────────────
/** 식단 기준을 고르는 데 쓰는 프로젝트 값 */
export interface ReachTrack {
  track: readonly MonthPoint[];
  trackOffset: number;
  months: number;
  /** 체크인에서 목표 몸에 닿았다고 판정된 때 — 서버(judgeCheckin)만 적는다. 다음 체크인에서 못 미치면 다시 비운다 */
  reachedAt?: string | null;
}

/**
 * 식단 · '지금 단계' 표시가 따르는 지점.
 *  · 보통은 달력 달의 계획 지점(expectedPoint) 그대로.
 *  · 체크인에서 목표 몸에 닿은 프로젝트(reachedAt)는, 달력이 아직 감량 · 증량 달이어도 계획의 끝 지점(목표 체중)을 '고정'으로 먹는다.
 *    화면은 "이제 이 몸을 지켜요"인데 식단만 감량 칼로리(예: 1,350kcal)로 남던 것을 고친다(12/23 실사용 검수 — 가장 큰 미해결).
 *    계획대로 가서 고정 구간에 들어간 사람과 같은 숫자가 나온다.
 * 앱(calcBodyStats)과 서버(projectDiet · 플랜 머리말 · 체크인 리포트)가 이 함수 하나로 고른다 — "숫자는 한 곳에서만".
 * 체중 기록만으로는 바뀌지 않는다(하루 체중으로 식단이 오르내리지 않게) — 체크인 판정이 기준이다.
 */
export function nutritionPoint(p: ReachTrack, monthIndex: number): MonthPoint {
  const pt = expectedPoint(p.track, p.trackOffset, monthIndex);
  if (!p.reachedAt || pt.phase === 'keep') return pt;
  return { ...expectedPoint(p.track, p.trackOffset, p.months), phase: 'keep' };
}
