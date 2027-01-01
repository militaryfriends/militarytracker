// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/projection.ts. 고친 뒤 npm run engine:sync
/**
 * 체성분 계산 엔진 (2/2) — 매달 몸이 지도 위 어디로 움직일지, 그리고 프로젝트 2개.
 *
 * 매달 현재 상태를 보고 감량(cut) · 린매스업(gain) · 유지(keep) 중 하나를 고른다.
 * 속도는 근거 범위의 하단 × 보수계수 0.8 — 말한 것보다 빨리 좋아지는 건 괜찮지만, 느리면 신뢰를 잃는다.
 * 숫자는 표시할 때만 반올림한다(계산 중간에 반올림하면 검산 예시와 어긋난다).
 *
 * functions/src/engine/ 에 같은 내용으로 복사돼 있다 — bodyComp.ts 머리말 참고.
 */
import {
  GRID, MUSCLE_LABEL, cellCenter, cellName, nffmiOf, parseCell, targetBody, toCell, toCoord,
  type BodyComp, type Sex,
} from './bodyComp';

export type Level = 1 | 2 | 3;
export type Phase = 'cut' | 'gain' | 'keep';

/** 월 근육 증가 한도 기본값(kg) — 입문/중급/상급, 여성은 절반 */
const GAIN = { male: { 1: 0.9, 2: 0.45, 3: 0.2 }, female: { 1: 0.45, 2: 0.225, 3: 0.1 } } as const;
/** 감량 중 근육 증가 비율 */
const RECOMP = { 1: 0.5, 2: 0.25, 3: 0 } as const;
/** 보수계수 */
const K = 0.8;
/** 감량 속도 — 체중의 0.5%/주 (근거 범위 0.5~1% 의 하단) */
const CUT_RATE = 0.005;
const WEEKS = 4.345;

export interface MonthPoint {
  m: number;
  weightKg: number;
  bfPct: number;
  nffmi: number;
  cell: string;
  phase: Phase;
}

export interface Goal {
  bfPct: number;
  nffmi: number;
}

export interface SimResult {
  /** 0~months 개월, months+1 개 */
  track: MonthPoint[];
  /** 처음으로 도달 판정을 만족한 달 (못 가면 null) */
  reachedAt: number | null;
}

/** 도달 판정: 체지방률 ±1.5%p 이내 그리고 근육이 목표 −0.3 이상 */
export const isReached = (bf: number, nf: number, goal: Goal): boolean =>
  Math.abs(bf - goal.bfPct) <= 1.5 && nf >= goal.nffmi - 0.3;

export function simulate(sex: Sex, heightCm: number, level: Level, start: BodyComp, goal: Goal, months = 24): SimResult {
  const g = GRID[sex];
  let fm = start.fmKg;
  let ffm = start.ffmKg;
  let reachedAt: number | null = null;
  const track: MonthPoint[] = [];
  for (let m = 0; m <= months; m++) {
    const W = fm + ffm;
    const BF = (fm / W) * 100;
    const NF = nffmiOf(ffm, heightCm);
    if (reachedAt === null && isReached(BF, NF, goal)) reachedAt = m;
    // 근육이 많을수록 더 더디게 는다 (base 이하는 1, ceil 에서 0)
    const dim = NF <= g.base ? 1 : Math.max(0, (g.ceil - NF) / (g.ceil - g.base));
    const gain = GAIN[sex][level] * K * dim;
    let dF = 0;
    let dL = 0;
    let phase: Phase = 'keep';
    if (BF > goal.bfPct + 1.5 || (NF >= goal.nffmi - 0.3 && BF > goal.bfPct + 0.5)) {
      phase = 'cut';
      const dW = -W * CUT_RATE * WEEKS;
      dL = NF < goal.nffmi ? gain * RECOMP[level] : 0;
      dF = dW - dL;
      // 목표 체지방률 아래로는 내려가지 않는다
      const minF = ((goal.bfPct / 100) * (ffm + dL)) / (1 - goal.bfPct / 100);
      if (fm + dF < minF) dF = minF - fm;
    } else if (NF < goal.nffmi - 0.3) {
      phase = 'gain';
      dL = gain;
      dF = 0.4 * gain;
    }
    track.push({ m, weightKg: W, bfPct: BF, nffmi: NF, cell: toCell(sex, BF, NF), phase });
    fm += dF;
    ffm += dL;
  }
  return { track, reachedAt };
}

// ─── 진행률 ────────────────────────────────────────────────────────────────
/**
 * 목표까지 얼마나 왔는지 (0~100). 연속 좌표 기준 유클리드 거리:
 * 1 − (끝 ↔ 목표) ÷ (시작 ↔ 목표). 시작이 이미 목표면 100.
 */
export function progressPct(sex: Sex, from: Goal, to: Goal, goal: Goal): number {
  const a = toCoord(sex, from.bfPct, from.nffmi);
  const b = toCoord(sex, to.bfPct, to.nffmi);
  const t = toCoord(sex, goal.bfPct, goal.nffmi);
  const d0 = Math.hypot(a.f - t.f, a.m - t.m);
  if (d0 < 1e-9) return 100;
  const d1 = Math.hypot(b.f - t.f, b.m - t.m);
  return Math.max(0, Math.min(100, (1 - d1 / d0) * 100));
}

// ─── 단계별 칼로리 ─────────────────────────────────────────────────────────
/** 감량 하한 (src/utils/body.ts 의 KCAL_FLOOR 와 같은 값) */
export const KCAL_FLOOR = { male: 1500, female: 1200 } as const;

/** 주 운동 일수 → 활동계수 (src/utils/body.ts activityFactor 와 같은 값) */
export const activityFactorOf = (days: number): number => (days <= 2 ? 1.375 : days <= 4 ? 1.55 : 1.725);

export interface NutritionCtx {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  days: number;
  level: Level;
  /** 지금 몸의 근육 지수(NFFMI) — 주면 증량 잉여 칼로리를 이 몸에서 실제로 붙는 근육 속도로 계산한다(12/1) */
  nffmi?: number;
}

export interface Nutrition {
  phase: Phase;
  /** 10kcal 단위로 반올림 */
  kcal: number;
  proteinG: number;
  tdee: number;
}

/**
 * Mifflin-St Jeor × 활동계수 — 앱의 모든 하루 칼로리(식단 탭 · 내 정보 · 코치 · 프로젝트 카드)가 이 함수 하나에서 나온다.
 * strategy 를 주면 그 카드의 속도: 감량 주 체중의 1% · 0.5%, 증량은 gainSurplus(성별 · 경력에 따른 근육 속도에서 계산).
 * strategy 가 없으면 예전 값(감량 0.5%, 증량 +250/+150) — 명세 예시 A~E 와 기존 프로젝트가 그대로 나오게.
 */
export function phaseNutrition(phase: Phase, c: NutritionCtx, strategy?: Strategy): Nutrition {
  const bmr = 10 * c.weightKg + 6.25 * c.heightCm - 5 * c.age + (c.sex === 'male' ? 5 : -161);
  const tdee = Math.round(bmr * activityFactorOf(c.days));
  let kcal = tdee;
  // 단백질은 체중 × 1.8~2.0 — 단, BMI 27 을 넘는 몸무게는 지방이라 그 위로는 늘리지 않는다(11/27 전수 점검: 155kg → 311g)
  const proteinKg = Math.min(c.weightKg, 27 * (c.heightCm / 100) ** 2);
  let protein = proteinKg * 1.8;
  const st = strategy ? STRATEGY[strategy] : null;
  if (phase === 'cut') {
    kcal = tdee - (c.weightKg * (st?.cutRate ?? CUT_RATE) * 7700) / 7;
    kcal = Math.max(kcal, KCAL_FLOOR[c.sex], Math.round(bmr));
    protein = proteinKg * 2.0;
  } else if (phase === 'gain') {
    // 감량 카드의 뒤쪽 린매스업 단계(12/23)는 린매스업 카드와 같은 잉여 칼로리 — 트랙(cutCardTrack)과 같은 속도라 숫자와 몸이 맞는다
    const gs = strategy && st?.phase === 'cut' ? TAIL_STRATEGY : strategy;
    kcal = tdee + (gs && STRATEGY[gs].phase === 'gain' ? gainSurplus(c.sex, c.level as Level, gs, c.nffmi) : (c.level === 1 ? 250 : 150));
  }
  return { phase, kcal: Math.round(kcal / 10) * 10, proteinG: Math.round(protein), tdee };
}

/**
 * 칼로리 바닥(기초대사량 · 남 1,500 · 여 1,200)에 걸리면 낼 수 있는 감량 속도(주 체중 비율)는 원하는 속도보다 느리다.
 * 예: 남 30 · 175 · 95kg · 주 3일 — 최대 감량(주 1%)이면 하루 1,566kcal 인데 기초대사량 1,899 에서 막혀
 * 실제 적자는 하루 약 710kcal → 주 0.68%. 카드가 주 1%로 그리면 칼로리와 몸이 안 맞는다(11/27 점검).
 * 몸무게가 줄면 TDEE · 기초대사량이 같이 줄어 비율은 거의 그대로라, 시작 몸의 비율을 끝까지 쓴다.
 */
export function achievableCutRate(c: NutritionCtx, strategy: Strategy): number {
  const want = STRATEGY[strategy].cutRate ?? CUT_RATE;
  const bmr = 10 * c.weightKg + 6.25 * c.heightCm - 5 * c.age + (c.sex === 'male' ? 5 : -161);
  const tdee = Math.round(bmr * activityFactorOf(c.days));
  const floorKcal = Math.max(KCAL_FLOOR[c.sex], Math.round(bmr));
  const can = (Math.max(0, tdee - floorKcal) * 7) / 7700 / c.weightKg;
  return Math.min(want, can);
}

/** 트랙에서 단계가 바뀌는 구간 — "1~6개월 감량, 7~12개월 린매스업" (AI 플랜 입력 · 순서 문구) */
export interface PhaseSpan {
  phase: Phase;
  /** 시작 달(1부터) */
  from: number;
  to: number;
}

export function phaseSpans(track: MonthPoint[], months: number): PhaseSpan[] {
  const spans: PhaseSpan[] = [];
  // track[m].phase = m 개월째 상태에서 다음 한 달 동안 할 일 → (m+1) 번째 달
  for (let m = 0; m < Math.min(months, track.length - 1); m++) {
    const ph = track[m].phase;
    const last = spans[spans.length - 1];
    if (last && last.phase === ph) last.to = m + 1;
    else spans.push({ phase: ph, from: m + 1, to: m + 1 });
  }
  return spans;
}

// ─── 프로젝트 ──────────────────────────────────────────────────────────────
export interface GoalSpec extends Goal {
  /** 'm_lean' 또는 'auto' */
  archetypeId: string;
  name: string;
  cell: string;
}

export interface ProjectEnd {
  weightKg: number;
  bfPct: number;
  nffmi: number;
  cell: string;
  /** 허리 입력한 경우만 — 참고치 */
  waistCm?: number;
}

export type ProjectKind = 'milestone' | 'complete' | 'next';

export interface Project {
  id: string;
  name: string;
  months: number;
  kind: ProjectKind;
  /** 이 프로젝트가 향하는 목표 (next 는 다음 목표) */
  goal: GoalSpec;
  end: ProjectEnd;
  /** 기간 안에 도달 판정을 만족하는지 */
  reachesGoal: boolean;
  /** 목표의 N% 지점 (0~100, 소수 그대로) */
  progressPct: number;
  recommended: boolean;
  /** 첫 달 단계의 하루 칼로리 · 단백질 */
  nutrition: Nutrition;
  phases: PhaseSpan[];
  /** 이 프로젝트 목표로 계산한 트랙(0~24개월) — next 는 따로 계산된다 */
  track: MonthPoint[];
  reachedAt: number | null;
}

export interface ProjectCtx {
  sex: Sex;
  age: number;
  heightCm: number;
  level: Level;
  days: number;
  start: BodyComp;
  waistCm?: number;
  /** '감량만' — 감량 카드 뒤에 린매스업을 붙이지 않는다(감량 + 고정, 12/29 대표). 없으면 지금처럼 12개월 */
  cutOnly?: boolean;
}

/** 기간은 3개월 단위로 올림 — 18개월을 넘으면 null */
export const bucketOf = (T: number): number | null => [3, 6, 9, 12, 15, 18].find((b) => b >= T) ?? null;

/** 허리 참고치: 최초 허리 + 0.8cm × 체지방량 변화(kg) */
const waistAt = (ctx: ProjectCtx, pt: MonthPoint): number | undefined =>
  ctx.waistCm ? ctx.waistCm + 0.8 * ((pt.weightKg * pt.bfPct) / 100 - ctx.start.fmKg) : undefined;

const endOf = (ctx: ProjectCtx, pt: MonthPoint): ProjectEnd => {
  const w = waistAt(ctx, pt);
  return { weightKg: pt.weightKg, bfPct: pt.bfPct, nffmi: pt.nffmi, cell: pt.cell, ...(w ? { waistCm: w } : {}) };
};

/** 목표 칸에서 체지방은 그대로, 근육 한 칸 위 — M5 면 없음 */
export function nextGoal(sex: Sex, goal: GoalSpec, nameFor: (cell: string) => string): GoalSpec | null {
  const { f, m } = parseCell(goal.cell);
  if (m >= 5) return null;
  const cell = cellName(f, m + 1);
  const c = cellCenter(sex, cell);
  return { archetypeId: `next:${cell}`, name: nameFor(cell), cell, bfPct: goal.bfPct, nffmi: c.nffmi };
}

export function buildProjects(ctx: ProjectCtx, goal: GoalSpec, nameFor: (cell: string) => string): {
  projects: [Project, Project];
  track: MonthPoint[];
  reachedAt: number | null;
} {
  const sim = simulate(ctx.sex, ctx.heightCm, ctx.level, ctx.start, goal);
  const T = sim.reachedAt;
  const b = T === null ? null : bucketOf(T);
  const startPt = { bfPct: ctx.start.bfPct, nffmi: ctx.start.nffmi };

  const make = (id: string, name: string, months: number, kind: ProjectKind, g: GoalSpec, s: SimResult, recommended: boolean): Project => {
    const pt = s.track[months];
    const first = s.track[0];
    return {
      id, name, months, kind, goal: g,
      end: endOf(ctx, pt),
      reachesGoal: s.reachedAt !== null && s.reachedAt <= months,
      progressPct: s.reachedAt !== null && s.reachedAt <= months ? 100 : progressPct(ctx.sex, startPt, pt, g),
      recommended,
      nutrition: phaseNutrition(first.phase, {
        sex: ctx.sex, age: ctx.age, heightCm: ctx.heightCm, weightKg: first.weightKg, days: ctx.days, level: ctx.level,
      }),
      phases: phaseSpans(s.track, months),
      track: s.track,
      reachedAt: s.reachedAt,
    };
  };

  let projects: [Project, Project];
  if (b === null) {
    // 18개월 안에 못 간다 — 솔직하게 "목표의 N% 지점"
    projects = [
      make('p1', `${goal.name} 1단계`, 6, 'milestone', goal, sim, false),
      make('p2', `${goal.name} 도전`, 18, 'complete', goal, sim, true),
    ];
  } else if (b >= 9) {
    projects = [
      make('p1', `${goal.name} 1단계`, 6, 'milestone', goal, sim, false),
      make('p2', `${goal.name} 완성`, b, 'complete', goal, sim, true),
    ];
  } else if (b === 6) {
    projects = [
      make('p1', `${goal.name} 1단계`, 3, 'milestone', goal, sim, false),
      make('p2', `${goal.name} 완성`, 6, 'complete', goal, sim, true),
    ];
  } else {
    // 3개월 안 또는 이미 도달 — 2번은 다음 목표(같은 체지방, 근육 +1칸)
    const p1 = make('p1', `${goal.name} 완성`, 3, 'complete', goal, sim, true);
    const ng = nextGoal(ctx.sex, goal, nameFor);
    if (ng) {
      const s2 = simulate(ctx.sex, ctx.heightCm, ctx.level, ctx.start, ng);
      const b2 = s2.reachedAt === null ? null : bucketOf(Math.max(s2.reachedAt, 3));
      projects = [p1, make('p2', `${ng.name} 도전`, b2 ?? 18, 'next', ng, s2, false)];
    } else {
      projects = [p1, make('p2', `${goal.name} 유지`, 6, 'next', goal, sim, false)];
    }
  }
  return { projects, track: sim.track, reachedAt: T };
}

// ─── 프로젝트 카드 4장 (2026-11-01, 대표 피드백 10/31 2절) ─────────────────────
// 지금 몸을 계산한 뒤 엔진이 갈 수 있는 몸 4개를 만든다. 카드마다 한 가지 방식(감량 1% · 0.5% · 린매스업 · 벌크업)으로
// 시뮬레이션해 "그 방식으로 몇 개월 뒤 실제로 도달하는 몸"을 보여 준다 — 도달할 수 없는 목표는 만들지 않는다.

export type Strategy = 'cut_fast' | 'cut' | 'leanmass' | 'bulk';
export const STRATEGIES: readonly Strategy[] = ['cut_fast', 'cut', 'leanmass', 'bulk'];

export interface StrategySpec {
  phase: Phase;
  name: string;
  /** 카드 아래 한 줄 — 속도 · 칼로리 */
  how: string;
  /** 감량: 주 체중의 비율 */
  cutRate?: number;
  /** 증량: 근육 1kg 이 붙을 때 같이 붙는 지방 kg — 잉여 칼로리는 여기서 거꾸로 계산한다(gainSurplus) */
  fatRatio?: number;
  /** 증량: 근육 증가 한도 중 실제로 붙는 비율 (잉여가 작을수록 덜 붙는다) */
  leanShare?: number;
  /** 감량 중 근육 증가(재구성) 계수 — 빠른 감량은 절반 */
  recompShare?: number;
}

export const STRATEGY: Record<Strategy, StrategySpec> = {
  cut_fast: { phase: 'cut', name: '최대 감량', how: '주 체중의 약 1% 감량', cutRate: 0.01, recompShare: 0.5 },
  cut: { phase: 'cut', name: '근육 유지 감량', how: '주 체중의 약 0.5% 감량', cutRate: CUT_RATE, recompShare: 1 },
  // 증량은 "현실적인 근육 증가 한도"에서 출발한다(11/7 대표 피드백 — 여성 45kg → 12개월 57.6kg 은 대부분 지방이라 목표 몸이 뱃살처럼 보였다).
  // 근육이 붙는 속도(GAIN: 성별 · 경력) × 지방 비율로 체중 증가를 정하고, 잉여 칼로리도 그 값에서 거꾸로 계산한다.
  leanmass: { phase: 'gain', name: '린매스업', how: '천천히 증량 · 지방 적게', fatRatio: 0.4, leanShare: 0.9 },
  bulk: { phase: 'gain', name: '벌크업', how: '빠르게 증량 · 지방도 붙음', fatRatio: 1.0, leanShare: 1 },
};

/** 증량 잉여 칼로리 중 몸에 저장되는 비율(나머지는 활동 · 열로 소모 — 보수적), 근육 1kg 을 만드는 데 드는 kcal */
export const SURPLUS_STORED = 0.5;
export const LEAN_KCAL = 4000;
const DAYS_PER_MONTH = 30.44;

/**
 * 증량 카드의 하루 잉여 칼로리 — 한 달에 붙는 근육(GAIN · 성별 · 경력) + 지방(fatRatio)을 만드는 데 드는 kcal 을
 * 저장 비율(SURPLUS_STORED)로 나눈 값. 150~600kcal, 10 단위. 시뮬레이션과 같은 근육 속도라 카드 숫자와 몸이 맞는다.
 */
export function gainSurplus(sex: Sex, level: Level, strategy: Strategy, nffmi?: number): number {
  const st = STRATEGY[strategy];
  // 근육이 이미 많은 몸은 시뮬레이션처럼 근육이 더디게 붙는다(dim) — 칼로리도 같은 속도로.
  // 예전엔 칼로리만 dim 없이 계산해 "하루 +150kcal 인데 12개월 +0.4kg" 처럼 숫자끼리 안 맞았다(12/1 클라이언트 검수).
  const dim = nffmi === undefined ? 1 : muscleDim(sex, nffmi);
  const lean = GAIN[sex][level] * K * (st.leanShare ?? 1) * dim;
  const kcalPerMonth = lean * LEAN_KCAL + lean * (st.fatRatio ?? 0.5) * 7700;
  const perDay = kcalPerMonth / DAYS_PER_MONTH / SURPLUS_STORED;
  // 하한: 린매스업 150 · 벌크업 250 — 근육 속도가 느린 몸(여 중급 · 상급, 남 상급)은 둘 다 150 에 걸려
  // '천천히'와 '빠르게' 카드가 같은 칼로리로 보였다(11/27 밤 점검, 여 160/58 중급: 둘 다 2,160kcal).
  // 하한도 같은 dim 을 곱한다 — 근육이 거의 안 붙는 몸에 150kcal 를 더 먹으라고 하면 그만큼 지방이 된다.
  const floor = (strategy === 'bulk' ? 250 : 150) * dim;
  return Math.round(Math.min(600, Math.max(floor, perDay)) / 10) * 10;
}

/** 근육이 붙는 속도 배율 — 기준(base) 이하는 1, 상한(ceil)에서 0. simulate · simulateStrategy 와 같은 식 */
export function muscleDim(sex: Sex, nffmi: number): number {
  const g = GRID[sex];
  return nffmi <= g.base ? 1 : Math.max(0, (g.ceil - nffmi) / (g.ceil - g.base));
}

/** 한 달에 붙는 근육의 한도(kg) — 성별 · 경력 · 지금 근육. 카드(gainSurplus · simulateStrategy)와 같은 식 */
export const monthlyMuscle = (sex: Sex, level: Level, nffmi?: number): number => GAIN[sex][level] * K * (nffmi === undefined ? 1 : muscleDim(sex, nffmi));

/** 한 가지 방식으로만 months 개월 — 감량은 stopBf(기본: 체지방 하한 + 1)에 닿으면 멈추고 유지 */
/**
 * 감량 체중 하한 — BMI 20(12/2 검수 · 안전 하한선). 감량 카드 · 내 목표 모두 이 체중 아래로 계획하지 않는다.
 * 지금 BMI 가 이 근처(하한 + 0.5 미만)면 감량 카드는 막는다(흐림 + 시작 불가). 18.5 미만(저체중)은 이유 문구가 다르다.
 */
export const CUT_MIN_BMI = 20;
export const UNDERWEIGHT_BMI = 18.5;
export const cutMinKg = (heightCm: number): number => CUT_MIN_BMI * (heightCm / 100) ** 2;
export const bmiOf = (kg: number, heightCm: number): number => kg / (heightCm / 100) ** 2;

export function simulateStrategy(
  sex: Sex, heightCm: number, level: Level, start: BodyComp, strategy: Strategy, months = 18, stopBf?: number,
  /** 감량 속도(주 체중 비율) — 칼로리 바닥에 걸리면 achievableCutRate 로 낮춘 값. 없으면 방식 기본값 */
  cutRate?: number,
): MonthPoint[] {
  const g = GRID[sex];
  const st = STRATEGY[strategy];
  const floor = Math.max(g.bfMin + 1, stopBf ?? 0);
  let fm = start.fmKg;
  let ffm = start.ffmKg;
  const track: MonthPoint[] = [];
  for (let m = 0; m <= months; m++) {
    const W = fm + ffm;
    const BF = (fm / W) * 100;
    const NF = nffmiOf(ffm, heightCm);
    const dim = NF <= g.base ? 1 : Math.max(0, (g.ceil - NF) / (g.ceil - g.base));
    const gain = GAIN[sex][level] * K * dim;
    let dF = 0;
    let dL = 0;
    let phase: Phase = st.phase;
    if (st.phase === 'cut') {
      const minW = cutMinKg(heightCm);
      if (BF <= floor + 0.05 || W <= minW + 0.05) {
        phase = 'keep';
      } else {
        // 체중 하한(BMI CUT_MIN_BMI) 아래로는 빼지 않는다 — 정상 체중 여성이 BMI 18.7 까지 '추천' 감량이 나왔다(12/2 검수)
        const dW = -Math.min(W * (cutRate ?? st.cutRate ?? CUT_RATE) * WEEKS, W - minW);
        // 감량하면 제지방도 일부 빠진다 — Forbes: 줄어든 체중 중 제지방 몫 = 10.4 / (10.4 + 체지방kg).
        // 근력운동 + 고단백(2.0g/kg)이면 그 절반으로 본다(LEAN_LOSS_SHARE). 입문자의 근육 증가(recomp)와 상쇄된다.
        // 살이 많은 몸일수록 몫이 작고(비만한 몸의 체중은 대부분 지방), 마른 몸일수록 크다(11/27 대표 승인 — 근육 후하게 나오던 문제).
        const recomp = gain * RECOMP[level] * (st.recompShare ?? 1);
        const pLean = LEAN_LOSS_SHARE * (10.4 / (10.4 + fm));
        dL = recomp + pLean * dW;
        dF = dW - dL;
        const minF = ((floor / 100) * (ffm + dL)) / (1 - floor / 100);
        if (fm + dF < minF) {
          // 하한에 닿는 달 — 빠지는 양이 줄면 제지방 손실도 같은 비율로 준다
          const k = dF < 0 ? Math.min(1, Math.max(0, (fm - minF) / -dF)) : 0;
          dL = recomp + pLean * dW * k;
          dF = ((floor / 100) * (ffm + dL)) / (1 - floor / 100) - fm;
        }
      }
    } else {
      dL = gain * (st.leanShare ?? 1);
      dF = dL * (st.fatRatio ?? 0.5);
    }
    track.push({ m, weightKg: W, bfPct: BF, nffmi: NF, cell: toCell(sex, BF, NF), phase });
    fm += dF;
    ffm += dL;
  }
  return track;
}

/** 목표에 처음 닿는 달을 3개월 단위로 올림, 최소 3 · 최대 12 */
const cardMonths = (hit: number | null): number => (hit === null ? 12 : Math.min(12, Math.max(3, Math.ceil(hit / 3) * 3)));
/**
 * 감량이 끝난 뒤 '고정' 기간(2026-11-27 대표 결정) — 감량 직후가 요요가 가장 많이 오는 구간이라
 * 칼로리를 유지 수준으로 천천히 올리며 체중을 붙잡는다. 감량 카드 = 감량 n개월 + 고정 3개월(최소 6개월).
 */
export const KEEP_MONTHS = 3;
/** 감량 → 고정 → 린매스업 계획에서 '감량을 끝낸 몸'으로 보는 폭(체지방 %p) — 도착 판정(engine/reach)과 재계산이 같이 쓴다 */
export const TAIL_OVER_BF = 1.5;
/** 모든 카드의 최소 기간 — 증량도 근육 한 단계는 6개월 아래로는 안 보인다 */
export const MIN_CARD_MONTHS = 6;

/**
 * 감량 카드의 길이(2026-12-23 대표 결정 — "최대 감량이 왜 6개월밖에 안 걸림, 최대 1년은 해야지").
 * 감량 + 고정이 이보다 짧으면 남는 달을 린매스업(TAIL_STRATEGY)으로 채운다: 감량 3 → 고정 3 → 린매스업 6.
 * 목표 체지방을 더 낮추지 않는 이유: 주 1% 속도로는 건강 하한까지 내려도 9개월이면 끝나고, 보통 몸에 대회 직전 체지방을 권하게 된다.
 * 감량이 9개월 이상 걸리는 몸은 그대로다(감량 9 + 고정 3 = 12, 감량 12 + 고정 3 = 15).
 */
export const CUT_CARD_MONTHS = 12;
export const TAIL_STRATEGY: Strategy = 'leanmass';

const compOfPoint = (pt: MonthPoint): BodyComp => {
  const fmKg = (pt.weightKg * pt.bfPct) / 100;
  return { bfPct: pt.bfPct, fmKg, ffmKg: pt.weightKg - fmKg, nffmi: pt.nffmi, src: 'weight', accuracy: 'basic' };
};

/**
 * 감량 카드의 트랙 — raw(감량 시뮬레이션)의 cutM 개월째 몸에서 멈춰 keepM 개월 고정, 이어서 gainM 개월 린매스업, 그 뒤는 끝 몸 그대로.
 * track[m].phase = (m+1) 번째 달에 할 일(phaseSpans 와 같은 약속): 감량 0..cutM-1, 고정 cutM..cutM+keepM-1, 린매스업 그 뒤 gainM 칸.
 * 길이는 raw 와 같거나 더 길다(끝 달까지는 항상 들어간다).
 */
export function cutCardTrack(
  sex: Sex, heightCm: number, level: Level, raw: readonly MonthPoint[], cutM: number, keepM: number, gainM: number,
): MonthPoint[] {
  const c = Math.max(0, Math.min(raw.length - 1, cutM));
  const out: MonthPoint[] = raw.slice(0, c + 1).map((pt) => ({ ...pt }));
  out[c] = { ...out[c], phase: 'keep' };
  for (let k = 1; k <= keepM; k++) out.push({ ...out[c], m: c + k, phase: 'keep' });
  const at = c + keepM;
  if (gainM > 0) {
    const more = simulateStrategy(sex, heightCm, level, compOfPoint(out[at]), TAIL_STRATEGY, gainM);
    // 0번째(고정이 끝난 몸)는 다시 계산한 값이 아니라 원래 점 그대로 — 고정 구간의 숫자가 소수점 끝자리까지 같게
    out[at] = { ...out[at], phase: 'gain' };
    for (let k = 1; k <= gainM; k++) out[at + k] = { ...more[k], m: at + k, phase: k < gainM ? 'gain' : 'keep' };
  }
  const end = out[out.length - 1];
  while (out.length < raw.length) out.push({ ...end, m: out.length, phase: 'keep' });
  return out;
}

/** m 개월째 몸에서 멈춘다 — 그 뒤 달은 같은 몸 · 'keep'(고정). 감량 목표에 다 못 가도 정한 달에서 감량을 끝내고 붙잡는다 */
export function freezeAfter(track: MonthPoint[], m: number): MonthPoint[] {
  if (m < 0 || m >= track.length - 1) return track;
  const at = track[m];
  return track.map((pt, i) => (i <= m ? pt : { ...at, m: i, phase: 'keep' as Phase }));
}

export interface CardFit {
  /** 지금 몸에 맞는지 — 아니면 흐리게 + 이유 (숨기지 않는다) */
  ok: boolean;
  reason?: string;
  /** 맞는 카드여도 함께 말할 것 — 근육이 이미 많아 증량 카드의 변화가 작을 때(12/1) */
  note?: string;
  /** 안전 때문에 시작할 수 없다(흐림 + 시작 버튼 막음) — 저체중 · 체중 하한 근처의 감량(12/2) */
  block?: boolean;
}

// ─── 성장기(만 15~17세) — '최대 감량' 막기 (2026-12-21 대표 결정) ─────────────────
/**
 * 이 나이 아래는 '최대 감량'(주 체중의 약 1%) 카드를 추천하지도, 고르게 하지도 않는다. 카드는 숨기지 않고 흐림 + 이유 한 줄.
 * 나이는 앱이 원래 쓰는 값(입력한 만 나이, 정수) 그대로 — 18 이 되면(내 정보 · 다시 계산에서 나이를 고치면) 풀린다.
 * 이미 진행 중인 프로젝트는 건드리지 않는다(새로 고르거나 다시 계산할 때부터). 나이를 모르면(0 · 빈 값) 막지 않는다.
 */
export const FAST_CUT_MIN_AGE = 18;
export const youngForFastCut = (age: number): boolean => Number.isFinite(age) && age > 0 && age < FAST_CUT_MIN_AGE;
export const YOUTH_FAST_CUT_REASON = '성장기에는 빠른 감량을 권하지 않아요';
const youthBlock = (): CardFit => ({ ok: false, block: true, reason: YOUTH_FAST_CUT_REASON });
/**
 * 성장기 + 살이 붙기 쉬운 몸(F3 이상, 저체중 아님)의 '벌크업'도 같은 방식으로 막는다(12/22 실기기 S2 — 16세 체지방 33% 에게
 * 벌크업 시작 버튼이 열렸다). 최대 감량과 짝인 '빠른 증량' 쪽 끝 카드라, 성장기에 체지방을 더 올리는 길은 고르지 않게 한다.
 * 린매스업(천천히 증량)은 어른과 같은 규칙(흐림 + 이유, 시작은 열림) — 극단 카드 둘만 막는다.
 */
export const YOUTH_BULK_REASON = '성장기에 살이 더 붙기 쉬운 몸이라 벌크업은 권하지 않아요';
export function youthBulkBlocked(sex: Sex, start: BodyComp, age: number, heightCm?: number): boolean {
  if (!youngForFastCut(age)) return false;
  const { f } = parseCell(toCell(sex, start.bfPct, start.nffmi));
  const under = !!heightCm && bmiOf(start.fmKg + start.ffmKg, heightCm) < UNDERWEIGHT_BMI;
  return f >= 3 && !under;
}
const youthBulkBlock = (): CardFit => ({ ok: false, block: true, reason: YOUTH_BULK_REASON });

/** 지금 칸 → 추천 카드 (남녀 같은 칸 기준) — F4 · F5 최대 감량, F3 근육 유지 감량, F2 · (F1 + M4 이상) 린매스업, F1 + M1~3 벌크업 */
export function recommendedStrategy(sex: Sex, start: BodyComp): Strategy {
  const { f, m } = parseCell(toCell(sex, start.bfPct, start.nffmi));
  if (f >= 5) return 'cut_fast';
  // F4 인데 근육이 적은 몸(M1~M2, 이른바 마른 비만)은 주 1% 감량이면 근손실이 커서 마른 몸으로 끝난다 → 근육 유지 감량
  if (f === 4) return m <= 2 ? 'cut' : 'cut_fast';
  if (f === 3) return 'cut';
  if (f === 2 || m >= 4) return 'leanmass';
  return 'bulk';
}

/**
 * 뺄 수 있는 양(지금 체중 − 감량 하한 체중)이 이보다 적으면 '근육 유지 감량'을 추천하지 않는다(12/4).
 * F3(남 17% · 여 27%)는 정상 범위라, 정상 체중인 사람은 몇 kg 빼면 하한(BMI 20)에 닿아 감량이 금방 끝난다 —
 * 그 몸에 필요한 건 살을 더 빼는 게 아니라 근육을 채우는 쪽이다(BMI 21.8 여성에게 감량이 '추천'으로 뜨던 문제).
 * 감량 카드는 그대로 고를 수 있다. F4 이상은 체지방이 높아 여유가 작아도 감량 추천을 둔다.
 */
export const CUT_REC_MIN_ROOM_KG = 5;
export function lowCutRoom(sex: Sex, start: BodyComp, heightCm: number): boolean {
  const { f } = parseCell(toCell(sex, start.bfPct, start.nffmi));
  return f === 3 && start.fmKg + start.ffmKg - cutMinKg(heightCm) < CUT_REC_MIN_ROOM_KG;
}

/** 근육 속도 배율이 이보다 낮으면 벌크업 카드를 흐린다 */
const BULK_MIN_DIM = 0.25;

export function strategyFit(sex: Sex, start: BodyComp, s: Strategy, heightCm?: number): CardFit {
  const { f, m } = parseCell(toCell(sex, start.bfPct, start.nffmi));
  // 저체중(BMI 18.5 미만)에게 '감량을 권해요'는 틀린 말 — 체지방률만 보고 막던 것(12/22 실기기 S1, 150cm · 40kg 여성)
  const under = !!heightCm && bmiOf(start.fmKg + start.ffmKg, heightCm) < 18.5;
  if (s === 'cut_fast' && f <= 2) return { ok: false, reason: '체지방이 이미 낮아 빠른 감량은 근손실 위험이 커요' };
  // 마른 몸(F2 · 근육 M1~M2)이 더 빼면 더 마른 몸이 된다
  if (s === 'cut' && (f <= 1 || (f === 2 && m <= 2))) return { ok: false, reason: '지금 체지방이 충분히 낮아요. 근육을 채울 때예요' };
  if (s === 'leanmass' && f >= 4) return { ok: false, reason: '지금은 감량 먼저가 빠릅니다' };
  // F4 이상은 린매스업 카드도 '감량 먼저'라고 하므로, 여기서 린매스업을 권하면 같은 화면에서 서로 다른 말이 된다(12/22 실기기)
  if (s === 'bulk' && f >= 4 && !under) return { ok: false, reason: '지금은 살이 더 붙기 쉬워요. 감량을 먼저 권해요' };
  if (s === 'bulk' && f >= 3 && !under) return { ok: false, reason: '지금은 살이 더 붙기 쉬워요. 감량이나 린매스업을 권해요' };
  // 근육이 거의 더 안 붙는 몸(상한 근처) — 더 먹은 만큼 대부분 지방이 된다. '빠르게 증량'은 이 몸에 거짓말(12/1)
  if (s === 'bulk' && muscleDim(sex, start.nffmi) < BULK_MIN_DIM) return { ok: false, reason: '근육이 더 붙기 어려운 몸이라 더 먹으면 대부분 지방이 돼요' };
  return { ok: true };
}

export interface CardProject extends Project {
  strategy: Strategy;
  fit: CardFit;
  /** 카드 아래 한 줄 — 감량: "감량 3개월 → 고정 3개월 → 린매스업 6개월", 증량: "천천히 증량 · 지방 적게" */
  how: string;
  /** 감량 카드만 — 감량 · 고정 개월 수 (증량은 0 · 0) */
  cutMonths: number;
  keepMonths: number;
  /** 감량 카드만 — 고정 뒤 린매스업 개월 수(12개월을 채우는 만큼, 없으면 0). 예전에 저장된 카드에는 없다 */
  gainMonths?: number;
  /** 첫 달 체중 변화(kg, 감량은 음수) — "첫 달 −2.1kg" */
  firstMonthKg: number;
  /**
   * 처음부터 끝 달까지 체중 변화(kg, 감량은 음수) — 증량 카드에 보이는 숫자(12/29).
   * 증량은 한 달에 0.1~0.6kg 이라 '첫 달'로 적으면 린매스업 0.155 와 벌크업 0.246 이 둘 다 +0.2kg 으로 보였다. 예전에 저장된 카드에는 없다
   */
  totalKg?: number;
}

/**
 * 감량 카드의 기간 고르기(12/29 대표 "감량만 원하는 사람도 있을 거고 카드 내에서 조금 조정 못해?")
 * — '감량만'(감량 + 고정)과 '근육까지'(12개월). 고정 3개월은 어느 쪽에서도 빠지지 않는다.
 * 감량이 길어 두 길이 같은 카드(9개월 넘는 감량)와 시작할 수 없는 카드에는 고를 것이 없다 → null.
 */
export function cutSpanOf(c: Pick<CardProject, 'fit'> & { strategy?: Strategy; cutMonths?: number; keepMonths?: number }): { only: number; full: number } | null {
  if (!c.strategy || STRATEGY[c.strategy].phase !== 'cut' || c.fit?.block) return null;
  const only = (c.cutMonths ?? 0) + (c.keepMonths ?? 0);
  return (c.cutMonths ?? 0) > 0 && (c.keepMonths ?? 0) > 0 && only < CUT_CARD_MONTHS ? { only, full: CUT_CARD_MONTHS } : null;
}

/**
 * 시작할 때 서버로 보내는 카드 이름. '감량만'은 방식 이름과 다른 이름으로 보낸다 —
 * 이 길을 모르는 옛 서버가 조용히 12개월 프로젝트를 만들지 않고 거절하게(12/29).
 */
const CUT_ONLY_TAG = '_only';
export const startRefOf = (s: Strategy, cutOnly?: boolean): string => (cutOnly && STRATEGY[s].phase === 'cut' ? `${s}${CUT_ONLY_TAG}` : s);
export function parseStartRef(raw: unknown): { strategy: Strategy; cutOnly: boolean } | null {
  if (typeof raw !== 'string') return null;
  const cutOnly = raw.endsWith(CUT_ONLY_TAG);
  const strategy = STRATEGIES.find((s) => s === (cutOnly ? raw.slice(0, -CUT_ONLY_TAG.length) : raw));
  if (!strategy || (cutOnly && STRATEGY[strategy].phase !== 'cut')) return null;
  return { strategy, cutOnly };
}

/**
 * 증량 카드의 체중 변화가 작을 때 — 목표를 부풀리지 않고 변화가 작다고 정직하게 말한다(12/1 클라이언트 검수 · 사용자 결정 "정직하게 말하기").
 * 이유는 엔진이 실제로 느리게 잡은 까닭만 말한다(12/22 실기기 S2 — 근육 '적은 편' 몸에 '이미 근육이 많은 편이라'가 붙었다):
 *  · 근육 칸 M3 이상(결과 화면 근육량 '많은 편' 이상, 같은 칸 판정) → 근육이 많아 더디게 붙는다(muscleDim)
 *  · 그 밖에 경력 중급 · 상급 → 경력이 쌓일수록 근육이 붙는 속도가 느리다(GAIN 표: 성별 × 경력)
 *  · 둘 다 아니면 이유 없이 숫자만
 */
export const SMALL_GAIN_KG = 1.5;
export type GainWhy = 'muscle' | 'level' | null;
export const gainWhyOf = (sex: Sex, start: BodyComp, level: Level): GainWhy =>
  parseCell(toCell(sex, start.bfPct, start.nffmi)).m >= 3 ? 'muscle' : level >= 2 ? 'level' : null;
function gainNote(isCut: boolean, dKg: number, months: number, fit: CardFit, why: GainWhy = 'muscle'): CardFit {
  if (isCut || !fit.ok || dKg >= SMALL_GAIN_KG) return fit;
  const k = Math.max(0, Math.round(dKg * 10) / 10).toFixed(1);
  const note = why === 'muscle' ? `이미 근육량이 많은 편이라 ${months}개월에 +${k}kg 정도예요. 체중 변화는 작아요`
    : why === 'level' ? `운동 경력이 쌓일수록 근육이 천천히 붙어서 ${months}개월에 +${k}kg 정도예요. 체중 변화는 작아요`
    : `${months}개월에 +${k}kg 정도예요. 체중 변화는 작아요`;
  return { ...fit, note };
}

const nutCtxOf = (ctx: ProjectCtx): NutritionCtx => ({
  sex: ctx.sex, age: ctx.age, heightCm: ctx.heightCm, weightKg: ctx.start.fmKg + ctx.start.ffmKg, days: ctx.days, level: ctx.level,
});

/**
 * 카드 4장. 감량 카드의 목표 = F2 칸 가운데(남 13% · 여 22%; 이미 F2 면 F1, F1 이면 하한 + 1) — 닿으면 거기서 멈춘다,
 * 증량 카드의 목표 = 근육 한 단계 위 칸 가운데(M5 면 +0.5). 그 목표에 처음 닿는 달(3개월 단위, 최대 12개월)의 몸이 카드의 예상 몸이다.
 * 감량 카드는 그 뒤에 고정 3개월이 붙고(체중 그대로), 12개월보다 짧으면 남는 달을 린매스업으로 채운다(12/23, CUT_CARD_MONTHS).
 * 그래서 감량 카드의 예상 몸은 '감량이 끝난 몸'이 아니라 '끝 달의 몸'(살을 빼고 근육을 채운 몸)이다. 증량 카드는 최소 6개월이다.
 * ctx.cutOnly('감량만', 12/29)면 남는 달을 채우지 않고 고정에서 끝난다 — 예상 몸은 감량이 끝난 몸.
 */
export function buildCards(ctx: ProjectCtx, nameFor?: (cell: string) => string): CardProject[] {
  const g = GRID[ctx.sex];
  const cur = parseCell(toCell(ctx.sex, ctx.start.bfPct, ctx.start.nffmi));
  const rec = recommendedStrategy(ctx.sex, ctx.start);
  const cutTarget = cur.f >= 3 ? g.fat[1] : cur.f === 2 ? g.fat[0] : g.bfMin + 1;
  const musTarget = cur.m < 5 ? g.mus[cur.m] : ctx.start.nffmi + 0.5;
  const nctx = nutCtxOf(ctx);
  const rateOf = (s: Strategy) => achievableCutRate(nctx, s);
  // 칼로리 바닥 때문에 최대 감량이 근육 유지 감량보다 빨리 못 빼면 두 카드는 같은 카드다 → 최대 감량을 흐리게, 추천은 근육 유지 감량으로
  // (10% 안쪽 차이는 칼로리 표시가 10kcal 단위라 같은 숫자로 보인다 → 같은 카드로 본다)
  const fastSame = rateOf('cut_fast') <= rateOf('cut') * 1.1 + 1e-9;
  // 칼로리를 더 줄일 여유가 거의 없는 몸(주 0.1% 미만) — 감량 카드 둘 다 의미가 없다
  const noRoom = rateOf('cut') < 0.001;
  // 지금 체중이 감량 하한 근처(또는 저체중)면 감량 카드는 막는다 — 경고만 보고 시작할 수 있었다(12/2 검수: BMI 17.7 이 최대 감량 시작)
  const startW = ctx.start.fmKg + ctx.start.ffmKg;
  const startBmi = bmiOf(startW, ctx.heightCm);
  const cutBlocked = startBmi < CUT_MIN_BMI + 0.5;
  const cutBlock: CardFit = {
    ok: false, block: true,
    reason: startBmi < UNDERWEIGHT_BMI ? '지금 저체중이라 감량은 권하지 않아요' : '지금 체중에서 더 빼면 저체중에 가까워져요',
  };
  const young = youngForFastCut(ctx.age);
  const youthBulk = youthBulkBlocked(ctx.sex, ctx.start, ctx.age, ctx.heightCm);
  const why = gainWhyOf(ctx.sex, ctx.start, ctx.level);
  const recEff: Strategy = (noRoom || cutBlocked || lowCutRoom(ctx.sex, ctx.start, ctx.heightCm)) && STRATEGY[rec].phase === 'cut' ? 'leanmass'
    // 성장기는 최대 감량을 절대 1순위로 내지 않는다 — 근육 유지 감량으로(12/21 대표 결정)
    : (fastSame || young) && rec === 'cut_fast' ? 'cut' : rec;
  return STRATEGIES.map((sId) => {
    const st = STRATEGY[sId];
    const raw = simulateStrategy(ctx.sex, ctx.heightCm, ctx.level, ctx.start, sId, 18, st.phase === 'cut' ? cutTarget : undefined,
      st.phase === 'cut' ? rateOf(sId) : undefined);
    // 감량은 체지방 목표 또는 체중 하한(그 뒤 'keep')에 닿는 달
    const hitIdx = raw.findIndex((pt, i) => (st.phase === 'cut'
      ? pt.bfPct <= Math.max(cutTarget, g.bfMin + 1) + 0.3 || (i > 0 && pt.phase === 'keep')
      : pt.nffmi >= musTarget - 0.05));
    const reach = cardMonths(hitIdx < 0 ? null : hitIdx);
    const isCut = st.phase === 'cut';
    // 감량 카드: 감량 n개월 뒤는 고정(체중 그대로) — 목표 근처에서 조금씩 더 빠지거나, 목표에 못 가 계속 빠지는 일이 없게
    // 그 뒤 12개월까지 남는 달은 린매스업(12/23)
    const gainMonths = isCut && !ctx.cutOnly ? Math.max(0, CUT_CARD_MONTHS - reach - KEEP_MONTHS) : 0;
    const track = isCut ? cutCardTrack(ctx.sex, ctx.heightCm, ctx.level, raw, reach, KEEP_MONTHS, gainMonths) : raw;
    const months = isCut ? reach + KEEP_MONTHS + gainMonths : Math.max(MIN_CARD_MONTHS, reach);
    // 글로 적는 개월 수는 트랙이 실제로 빼는 달까지 — 목표에 4개월에 닿는데 카드는 '감량 6개월', 진행 화면은 '1~4개월 감량' 이었다(12/31)
    const stop = isCut ? track.findIndex((x) => x.phase !== 'cut') : -1;
    const cutShown = stop > 0 && stop < reach ? stop : reach;
    const keepShown = reach + KEEP_MONTHS - cutShown;
    const pt = track[months];
    const first = track[0];
    const goal: GoalSpec = {
      archetypeId: `card:${sId}`,
      name: nameFor ? nameFor(pt.cell) : st.name,
      cell: pt.cell, bfPct: pt.bfPct, nffmi: pt.nffmi,
    };
    return {
      id: sId,
      strategy: sId,
      name: st.name,
      how: !isCut ? st.how : gainMonths > 0
        ? `감량 ${cutShown}개월 → 고정 ${keepShown}개월 → ${STRATEGY[TAIL_STRATEGY].name} ${gainMonths}개월`
        : `감량 ${cutShown}개월 → 고정 ${keepShown}개월`,
      cutMonths: isCut ? reach : 0,
      keepMonths: isCut ? KEEP_MONTHS : 0,
      gainMonths,
      firstMonthKg: Math.round((track[1].weightKg - first.weightKg) * 10) / 10,
      totalKg: Math.round((pt.weightKg - first.weightKg) * 10) / 10,
      months,
      kind: 'complete' as ProjectKind,
      goal,
      end: endOf(ctx, pt),
      reachesGoal: true,
      progressPct: 100,
      recommended: sId === recEff,
      fit: gainNote(isCut, pt.weightKg - first.weightKg, months, isCut && cutBlocked ? cutBlock
        : sId === 'cut_fast' && young ? youthBlock()
        : sId === 'bulk' && youthBulk ? youthBulkBlock()
        : isCut && noRoom
        ? { ok: false, reason: '하루 칼로리를 더 줄일 여유가 없어요(기초대사량 아래)' }
        // 뺄 여유가 없는 몸은 '감량 먼저'가 거짓이 된다 — 체중은 두고 근육을 채우는 린매스업이 맞는 카드
        : sId === 'leanmass' && (noRoom || cutBlocked)
          ? { ok: true }
        : sId === 'cut_fast' && fastSame && strategyFit(ctx.sex, ctx.start, sId, ctx.heightCm).ok
          ? { ok: false, reason: '하루 칼로리를 더 줄이면 기초대사량 아래라, 근육 유지 감량과 같은 속도예요' }
          : strategyFit(ctx.sex, ctx.start, sId, ctx.heightCm), why),
      nutrition: phaseNutrition(st.phase, {
        sex: ctx.sex, age: ctx.age, heightCm: ctx.heightCm, weightKg: first.weightKg, days: ctx.days, level: ctx.level,
        nffmi: first.nffmi,
      }, sId),
      phases: phaseSpans(track, months),
      track,
      reachedAt: hitIdx < 0 ? null : hitIdx,
    };
  });
}

// ─── 내 목표로 (2026-11-27) ─────────────────────────────────────────────────
/**
 * "10kg 빼고 싶어요" · "결혼식(날짜)까지" — 사용자가 도착점을 정하면 엔진이 현실적인 길을 낸다.
 * 무리한 목표는 깎아서 정직하게 말한다: 감량은 체지방 하한(남 9% · 여 17%) 밑으로, 증량은 24개월 안에 못 가는 무게는 잡지 않는다.
 * 감량은 무게 목표든 날짜 목표든 끝에 고정 3개월이 붙는다(요요 구간 — "결혼식 끝나고 요요"까지 막는다).
 * 증량은 최소 6개월(카드와 같은 규칙). → 어떤 목표도 6개월보다 짧은 프로젝트가 되지 않는다(날짜 칩은 3개월부터).
 */
export interface TargetAsk {
  /** 목표 체중(kg) — 무게 목표 */
  kg?: number;
  /** 남은 개월(1~24) — 날짜 목표. 둘 다 있으면 날짜 안에서 무게까지 */
  months?: number;
}

export interface TargetPlan {
  dir: 'cut' | 'gain' | 'same';
  /** 이 목표에 쓰는 방식(감량은 지금 몸에 맞는 감량 카드 방식, 증량은 린매스업) */
  strategy: Strategy;
  /** 사용자가 원한 체중 (날짜만 고르면 null) */
  askKg: number | null;
  /** 실제로 닿는 체중 */
  reachKg: number;
  /** 원한 만큼 못 가면 true — 이유는 capReason */
  capped: boolean;
  capReason?: string;
  /** 목표 체중에 닿는 달(1~24) — 못 닿으면 null */
  hitMonth: number | null;
  card: CardProject;
}

export const TARGET_MAX_MONTHS = 24;
/** 감량 중 제지방 손실 — Forbes 몫의 절반(근력운동 · 고단백 가정) */
export const LEAN_LOSS_SHARE = 0.5;
/** 감량 n개월 뒤 고정 기간 — 최소 3개월, 감량이 짧으면 합쳐서 6개월이 되게 늘린다("3kg 빼기" = 감량 1개월 → 고정 5개월) */
export const keepFor = (cutM: number): number => Math.max(KEEP_MONTHS, MIN_CARD_MONTHS - cutM);

export function planTarget(ctx: ProjectCtx, ask: TargetAsk): TargetPlan | null {
  const g = GRID[ctx.sex];
  const w0 = ctx.start.fmKg + ctx.start.ffmKg;
  const limitM = ask.months ? Math.max(1, Math.min(TARGET_MAX_MONTHS, Math.round(ask.months))) : TARGET_MAX_MONTHS;
  const askKg = typeof ask.kg === 'number' && ask.kg > 0 ? ask.kg : null;
  const rec = recommendedStrategy(ctx.sex, ctx.start);
  // 방향: 무게를 줬으면 무게로, 날짜만이면 지금 몸의 추천 방향
  const dir: 'cut' | 'gain' | 'same' = askKg !== null
    ? (Math.abs(askKg - w0) < 0.5 ? 'same' : askKg < w0 ? 'cut' : 'gain')
    : (STRATEGY[rec].phase === 'cut' && !lowCutRoom(ctx.sex, ctx.start, ctx.heightCm) ? 'cut' : 'gain');
  if (dir === 'same') return null;
  // 무게를 정했으면 체지방 하한까지 갈 수 있다. 날짜만 정했으면 '최대 감량' 카드와 같은 목표(F2 칸 가운데, 남 13% · 여 22%)에서 멈춘다
  // — 날짜만으로 하한(남 9%)까지 내려가면 비만 입문자가 6개월 만에 대회 직전 몸이 되는 숫자가 나왔다(11/27 밤 점검)
  const cur = parseCell(toCell(ctx.sex, ctx.start.bfPct, ctx.start.nffmi));
  const cardCut = cur.f >= 3 ? g.fat[1] : cur.f === 2 ? g.fat[0] : g.bfMin + 1;
  const floorBf = askKg !== null ? g.bfMin + 1 : Math.max(g.bfMin + 1, cardCut);
  const nctx = nutCtxOf(ctx);
  const sim = (s: Strategy, stop?: number) => simulateStrategy(ctx.sex, ctx.heightCm, ctx.level, ctx.start, s, TARGET_MAX_MONTHS, stop,
    STRATEGY[s].phase === 'cut' ? achievableCutRate(nctx, s) : undefined);
  let strategy: Strategy = dir === 'cut' ? (STRATEGY[rec].phase === 'cut' ? rec : 'cut') : (rec === 'bulk' ? 'bulk' : 'leanmass');
  // 성장기는 내 목표도 최대 감량 속도로 내지 않는다 — 근육 유지 감량 속도로(12/21 대표 결정)
  if (strategy === 'cut_fast' && youngForFastCut(ctx.age)) strategy = 'cut';
  // 날짜가 넉넉하면 천천히 — 근육 유지 감량으로도 그날까지 닿으면 그쪽(덜 배고프고 근육이 덜 빠진다, 기간도 날짜를 채운다).
  // 예전엔 '12개월 안에'가 최대 감량으로 8개월 만에 끝났다(11/27)
  if (dir === 'cut' && strategy === 'cut_fast' && ask.months) {
    const slow = sim('cut', floorBf).slice(0, limitM + 1);
    const slowHit = askKg !== null
      ? slow.some((pt, m) => m > 0 && pt.weightKg <= askKg + 0.25)
      : slow.some((pt) => pt.phase === 'keep' || pt.bfPct <= floorBf + 0.3);
    if (slowHit) strategy = 'cut';
  }
  const st = STRATEGY[strategy];
  // 1) 하한까지 가는 전체 트랙 — 무게에 처음 닿는 달을 찾는다
  const full = sim(strategy, dir === 'cut' ? floorBf : undefined);
  const within = full.slice(0, limitM + 1);
  let hit: number | null = null;
  if (askKg !== null) {
    const idx = within.findIndex((pt, m) => m > 0 && (dir === 'cut' ? pt.weightKg <= askKg + 0.25 : pt.weightKg >= askKg - 0.25));
    hit = idx < 0 ? null : idx;
  }
  // 2) 끝 달 · 끝 몸
  let track = full;
  let endM: number;
  let reachM: number;
  if (hit !== null) {
    reachM = hit;
    if (dir === 'cut') {
      // 목표 무게에서 멈추게 그 달 체지방에서 다시 돌린다 → 그 뒤는 고정(체중 그대로)
      // 멈출 체지방 = 그 달의 제지방으로 목표 무게가 되는 체지방 (달 단위로 넘어가 버리지 않게).
      // 감량 중 제지방도 빠지므로(Forbes) 한 번에 안 맞는다 — 멈춘 몸의 제지방으로 몇 번 다시 맞춘다
      let ref = full[hit];
      for (let i = 0; i < 6; i++) {
        const ffmAt = ref.weightKg * (1 - ref.bfPct / 100);
        const stopBf = ((askKg! - ffmAt) / askKg!) * 100;
        track = sim(strategy, Math.max(floorBf, stopBf));
        const k = track.findIndex((p, m) => m > 0 && p.phase === 'keep');
        const stopAt = k > 0 ? k - 1 : TARGET_MAX_MONTHS;
        ref = track[Math.min(stopAt + 1, TARGET_MAX_MONTHS)];
        if (Math.abs(ref.weightKg - askKg!) < 0.05) break;
      }
      // 멈춘 달(처음 고정이 되는 달)이 새 도달 달 — 날짜를 넘기면 날짜에서 자른다
      const k = track.findIndex((p, m) => m > 0 && p.phase === 'keep');
      hit = Math.min(k > 0 ? k : hit, limitM);
      reachM = hit;
    }
    endM = dir === 'cut' ? hit + keepFor(hit) : Math.max(MIN_CARD_MONTHS, ask.months ? limitM : hit);
    if (dir === 'cut') track = freezeAfter(track, hit);
  } else {
    // 못 닿는다 — 날짜 안(또는 24개월)의 가장 가까운 몸. 감량은 하한에 닿는 달 · 날짜 중 먼저 오는 달에서 멈추고 고정
    const kIdx = dir === 'cut' ? within.findIndex((p) => p.phase === 'keep') : -1;
    reachM = kIdx > 0 ? kIdx : limitM;
    if (dir === 'cut') track = freezeAfter(track, reachM);
    endM = dir === 'cut' ? reachM + keepFor(reachM) : Math.max(MIN_CARD_MONTHS, limitM);
  }
  endM = Math.max(1, Math.min(TARGET_MAX_MONTHS, endM));
  const pt = track[endM];
  const reachKg = Math.round(track[Math.min(reachM, endM)].weightKg * 10) / 10;
  const capped = askKg !== null && hit === null;
  let capReason: string | undefined;
  if (capped) {
    const atFloor = dir === 'cut' && within.some((p) => p.phase === 'keep');
    capReason = dir === 'cut'
      ? (atFloor
        ? (reachKg <= cutMinKg(ctx.heightCm) + 0.3
          ? `건강하게 뺄 수 있는 건 약 ${reachKg}kg(BMI ${CUT_MIN_BMI})까지예요`
          : `건강하게 뺄 수 있는 건 약 ${reachKg}kg(체지방 ${Math.round(floorBf)}%)까지예요`)
        : `${limitM}개월 안에 현실적으로 갈 수 있는 건 약 ${reachKg}kg이에요`)
      : `${limitM}개월 안에 근육 위주로 늘리면 약 ${reachKg}kg까지예요`;
  }
  const first = track[0];
  const kRound = (v: number) => Math.round(v * 10) / 10;
  const cutM = dir === 'cut' ? Math.min(endM, reachM) : 0;
  const name = askKg !== null ? `${kRound(capped ? reachKg : askKg)}kg 만들기` : `${limitM}개월 안에`;
  const card: CardProject = {
    id: strategy,
    strategy,
    name,
    how: dir === 'cut'
      ? (endM > cutM ? `감량 ${cutM}개월 → 고정 ${endM - cutM}개월` : `감량 ${cutM}개월`)
      : st.how,
    cutMonths: cutM,
    keepMonths: dir === 'cut' ? Math.max(0, endM - cutM) : 0,
    firstMonthKg: kRound(track[1].weightKg - first.weightKg),
    totalKg: kRound(pt.weightKg - first.weightKg),
    months: endM,
    kind: 'complete',
    goal: { archetypeId: `target:${strategy}`, name, cell: pt.cell, bfPct: pt.bfPct, nffmi: pt.nffmi },
    end: endOf(ctx, pt),
    reachesGoal: !capped,
    progressPct: 100,
    recommended: false,
    fit: dir === 'cut' && bmiOf(w0, ctx.heightCm) < CUT_MIN_BMI + 0.5
      ? { ok: false, block: true, reason: bmiOf(w0, ctx.heightCm) < UNDERWEIGHT_BMI ? '지금 저체중이라 감량은 권하지 않아요' : '지금 체중에서 더 빼면 저체중에 가까워져요' }
      : strategy === 'cut_fast' && youngForFastCut(ctx.age) ? youthBlock()
      : strategy === 'bulk' && youthBulkBlocked(ctx.sex, ctx.start, ctx.age, ctx.heightCm) ? youthBulkBlock()
      : strategyFit(ctx.sex, ctx.start, strategy, ctx.heightCm),
    nutrition: phaseNutrition(st.phase, {
      sex: ctx.sex, age: ctx.age, heightCm: ctx.heightCm, weightKg: first.weightKg, days: ctx.days, level: ctx.level,
      nffmi: first.nffmi,
    }, strategy),
    phases: phaseSpans(track, endM),
    track,
    reachedAt: hit,
  };
  return { dir, strategy, askKg, reachKg, capped, capReason, hitMonth: hit, card };
}

/** 프로필 목표(카드를 고르기 전 · 습관 경로) → 같은 계산기의 방식 */
export const strategyOfGoal = (goal: 'cut' | 'muscle' | 'habit' | string): Strategy | null =>
  goal === 'cut' ? 'cut' : goal === 'muscle' ? 'leanmass' : null;

/** 카드 방식 → 기존 profile.goal(플래너 · 코치 문구) */
export const legacyGoalOf = (s: Strategy): 'cut' | 'muscle' => (STRATEGY[s].phase === 'cut' ? 'cut' : 'muscle');

// ─── 목표 ──────────────────────────────────────────────────────────────────
/** "잘 모르겠어요" — 현재 칸에서 체지방 한 칸↓, 근육 한 칸↑ */
export function autoGoalCell(sex: Sex, start: BodyComp): string {
  const { f, m } = parseCell(toCell(sex, start.bfPct, start.nffmi));
  return cellName(Math.max(1, f - 1), Math.min(5, m + 1));
}

/** 체지방 하한 아래로는 어떤 목표도 잡지 않는다 */
export const clampGoal = (sex: Sex, g: Goal): Goal => ({ bfPct: Math.max(GRID[sex].bfMin, g.bfPct), nffmi: g.nffmi });

/** 목표까지: 체지방량 · 제지방량 차이 (근육 목표는 최소치 — 지금이 더 많으면 0) */
export function goalGap(heightCm: number, start: BodyComp, goal: Goal): {
  fatKg: number; leanKg: number; targetWeightKg: number; muscleAhead: boolean;
} {
  const t = targetBody(heightCm, goal.bfPct, goal.nffmi, start.ffmKg);
  return {
    fatKg: t.fmKg - start.fmKg,
    leanKg: t.ffmKg - start.ffmKg,
    targetWeightKg: t.weightKg,
    muscleAhead: start.nffmi > goal.nffmi,
  };
}

/** 엔진이 정한 순서 한 줄 — 단계 배열에서 나온다 */
export function orderLine(spans: PhaseSpan[]): string {
  const seq = spans.map((s) => s.phase).filter((p) => p !== 'keep');
  const uniq = seq.filter((p, i) => p !== seq[i - 1]);
  if (!uniq.length) return '지금 몸을 유지하는 게 목표예요';
  if (uniq.length === 1) return uniq[0] === 'cut' ? '감량에 집중하는 게 가장 빠릅니다' : '근육 채우기에 집중하는 게 가장 빠릅니다';
  const word = (p: Phase) => (p === 'cut' ? '감량' : '근육 채우기');
  return `${word(uniq[0])} 먼저 → ${word(uniq[1])} 순서가 가장 빠릅니다`;
}

export const muscleLabel = (cell: string): string => MUSCLE_LABEL[parseCell(cell).m - 1];

/** 프로필 goal(기존 calcBodyStats·플래너용): 현재 체지방률 > 목표 + 1.5%p 면 cut, 아니면 muscle */
export const legacyGoal = (start: BodyComp, goal: Goal): 'cut' | 'muscle' =>
  start.bfPct > goal.bfPct + 1.5 ? 'cut' : 'muscle';

// ─── 체크인 (명세 6-3) ─────────────────────────────────────────────────────
export type CheckinStatus = 'ahead' | 'on' | 'behind';

/**
 * 실측 − 예측 진행률이 ±10%p 안이면 정상. 단, 아직 하나도 못 갔으면(0%) 계획대로가 아니다 —
 * 첫 체크인 예상은 9% 안팎이라, 4주 동안 운동 0번에 체중이 늘어도 '계획대로 가고 있어요' 라고 했다(12/31)
 */
export const checkinStatus = (measuredPct: number, expectedPct: number): CheckinStatus =>
  Math.round(measuredPct) <= 0 && Math.round(expectedPct) >= 5 ? 'behind' :
  measuredPct - expectedPct > 10 ? 'ahead' : measuredPct - expectedPct < -10 ? 'behind' : 'on';

export const STATUS_TEXT: Record<CheckinStatus, string> = {
  ahead: '예상보다 빨라요',
  on: '계획대로 가고 있어요',
  behind: '예상보다 조금 느려요',
};

// ─── 너무 빠른 감량 (2026-12-21 대표 결정) ─────────────────────────────────
/**
 * 체크인 사이 체중이 너무 빨리 빠졌으면 '계획대로 · 잘하고 있어요' 대신 '속도가 너무 빨라요 → 조금 늦추자'로 바꾼다.
 * 기준 = 엔진이 계획하는 가장 빠른 감량 속도(STRATEGY.cut_fast.cutRate, 주 체중의 1%) — 새 숫자를 만들지 않았다.
 * 서버 코치(functions/src/coach/signals.ts '너무 빠름')도 같은 기준(fastLossLimit)을 쓴다.
 * 최대 감량 계획은 계획 자체가 주 1% 라서, 1% 를 그대로 쓰면 계획대로 가는 사람도 걸린다 → 그 계획 속도(1%)에
 * 근육 유지 감량 속도(CUT_RATE 0.5%)만큼 더 넘을 때(주 1.5%) — '계획 속도를 뚜렷이 넘으면'.
 * 기간은 체크인 최소 간격(21일)보다 짧게 보지 않는다 — 며칠 사이 수분 출렁임을 속도로 읽지 않게.
 * 앱(체크인 화면)과 서버(bodyCheckinReport)가 이 함수 하나를 같이 쓴다(엔진 복사본).
 */
export const FAST_LOSS_WEEKLY = STRATEGY.cut_fast.cutRate ?? 0.01;
/** 최대 감량 계획의 '뚜렷이 넘음' — 계획 속도 + 근육 유지 감량 속도 */
export const FAST_LOSS_WEEKLY_FOR_FAST_PLAN = FAST_LOSS_WEEKLY + CUT_RATE;
/** 속도를 재는 최소 기간(일) — 체크인 최소 간격과 같은 값(progress.ts · coach/checkin.ts CHECKIN_MIN_GAP_DAYS) */
export const PACE_MIN_DAYS = 21;

/**
 * '너무 빠른 감량' 기준(주당 체중 비율) — 계획 방식별. 앱 체크인 · 서버 리포트(lossPace)와 서버 코치 신호(coach/signals.ts)가
 * 이 함수 하나를 같이 쓴다(12/21 7회차 B2 — 예전엔 코치만 최대 감량에도 1% 를 썼다).
 */
export function fastLossLimit(strategy?: Strategy | string | null): number {
  return strategy === 'cut_fast' ? FAST_LOSS_WEEKLY_FOR_FAST_PLAN : FAST_LOSS_WEEKLY;
}

export interface LossPace {
  /** 주당 감량 비율(직전 체중 대비, 늘었으면 음수) */
  weeklyPct: number;
  /** 기준 주당 비율 */
  limitPct: number;
  tooFast: boolean;
}

/**
 * prevKg · prevAt = 직전 판정 체크인의 체중 · 시각(없으면 프로젝트 시작 체중 · 시각), kg · at = 이번 체중 · 시각(ISO).
 * 시각을 읽을 수 없거나 체중이 이상하면 null(판정하지 않는다).
 */
export function lossPace(prevKg: number, prevAt: string, kg: number, at: string, strategy?: Strategy | null): LossPace | null {
  const a = Date.parse(prevAt);
  const b = Date.parse(at);
  if (!(prevKg > 0) || !(kg > 0) || !Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  const days = Math.max(PACE_MIN_DAYS, (b - a) / 86_400_000);
  const weeklyPct = (prevKg - kg) / prevKg / (days / 7);
  const limitPct = fastLossLimit(strategy);
  // 증량 계획(린매스업 · 벌크업)에서 체중이 빠진 것은 '너무 빠른 감량'이 아니다 — 방향이 거꾸로일 뿐이라 원래 판정(느려요)을 그대로 둔다(12/21 독립 검수 7회차 S2-1).
  // 방식을 모르면 예전처럼 속도만 본다
  const losing = !strategy || STRATEGY[strategy]?.phase === 'cut';
  return { weeklyPct, limitPct, tooFast: losing && weeklyPct > limitPct + 1e-9 };
}

export const TOO_FAST_TEXT = '속도가 너무 빨라요';

/** 저장된 트랙에서 monthIndex 개월째 예측값 (트랙은 offset 개월째부터 시작) */
export function expectedPoint(track: readonly MonthPoint[], offset: number, monthIndex: number): MonthPoint {
  const i = Math.max(0, Math.min(track.length - 1, monthIndex - offset));
  return track[i];
}

/** 카드 방식으로 목표까지 — 감량은 목표 체지방에서 멈추고, 처음 닿는 달이 reachedAt(24개월까지) */
function simulateStrategyTo(sex: Sex, heightCm: number, level: Level, start: BodyComp, strategy: Strategy, goal: Goal): SimResult {
  const cut = STRATEGY[strategy].phase === 'cut';
  const track = simulateStrategy(sex, heightCm, level, start, strategy, 24, cut ? goal.bfPct : undefined);
  const hit = track.findIndex((pt) => (cut ? pt.bfPct <= goal.bfPct + 0.3 : pt.nffmi >= goal.nffmi - 0.05));
  return { track, reachedAt: hit < 0 ? null : hit };
}

/**
 * 고정이 있는 감량 카드(12/23)를 지금 실측에서 다시 — 지금이 어느 단계냐에 따라 남은 계획을 같은 순서로 잇는다.
 *  · 감량 중: 같은 감량 목표(고정할 때의 체지방)까지 다시 감량 → 고정 → 린매스업(개월 수는 처음 계획 그대로)
 *  · 고정 중: 남은 고정 → 린매스업
 *  · 린매스업 중: 끝 몸의 근육 지수까지 린매스업
 * '감량만'(plan.cutOnly, 12/29)도 고정을 지킨다 — 예전 방식은 목표 체지방에 닿는 달을 끝으로 봐서 고정 3개월이 빠지고, 뒤처진 사람의
 * 완료 예상이 오히려 당겨진다. 이 계획의 트랙은 끝난 뒤도 'keep' 이라 끝 달(total)은 부르는 쪽이 준다.
 * reachedAt = 지금부터 끝까지 개월. 그 밖에 린매스업이 없는 계획(예전 카드 · 감량이 긴 카드)이나 이미 끝난 '감량만'이면 null — 부르는 쪽이 예전 방식으로 계산한다.
 */
function recalcCutCard(
  sex: Sex, heightCm: number, level: Level, now: BodyComp, goal: Goal, monthIndex: number, strategy: Strategy,
  plan: { track: readonly MonthPoint[]; offset: number; cutOnly?: boolean },
  /** 이 트랙의 끝 달(트랙 첫 달부터 센 개월) */
  total: number,
): SimResult | null {
  const t = plan.track;
  const gainM = t.filter((pt) => pt.phase === 'gain').length;
  const k0 = t.findIndex((pt) => pt.phase === 'keep');
  // 고정이 끝나는 달 — 린매스업이 시작하는 달, 없으면 계획의 끝
  const g0 = gainM > 0 ? t.findIndex((pt) => pt.phase === 'gain') : total;
  const i = Math.max(0, Math.min(t.length - 1, monthIndex - plan.offset));
  if (gainM === 0 && (!plan.cutOnly || k0 < 0 || k0 >= total || monthIndex - plan.offset >= total)) return null;
  const cur = t[i].phase;
  const W = now.fmKg + now.ffmKg;
  const here: MonthPoint = { m: 0, weightKg: W, bfPct: now.bfPct, nffmi: now.nffmi, cell: toCell(sex, now.bfPct, now.nffmi), phase: 'keep' };
  // '감량만'은 뒤에 남은 단계가 없다 — 고정 달에 들어섰어도 목표 체지방에 못 닿았으면 감량을 잇고 고정을 다시 붙인다(체중 하한이면 그대로 고정)
  // 린매스업이 붙은 계획도 감량을 못 끝낸 몸이면 마저 뺀다(12/29) — 예전엔 달력대로 증량으로 넘어가, 반만 뺀 사람(17%)의 새 계획이
  // 78 → 73 → 76.6kg · 17.8% 로 끝나고 목표(13.8%)와 멀어져 다 지켜도 100% 가 안 됐다. 폭은 도착 판정(engine/reach)과 같다
  const over = !plan.cutOnly && now.bfPct > goal.bfPct + TAIL_OVER_BF;
  const more = W > cutMinKg(heightCm) + 0.05 && (over || (!!plan.cutOnly && k0 > 0 && i < g0 && now.bfPct > t[k0].bfPct + 0.3));
  if ((cur === 'cut' || more) && (over || (k0 >= 0 && k0 <= g0))) {
    const hasCut = k0 > 0 && k0 <= g0;
    const keepBf = hasCut ? t[k0].bfPct : goal.bfPct;
    // '감량만'은 처음 계획의 속도로 — 칼로리 바닥에 걸려 늦춘 몸을 기본 속도로 다시 짜면 못 지킬 만큼 빨라진다(마지막 달은 덜 빠지니 가장 빠른 달)
    const rate = plan.cutOnly ? Math.max(...t.slice(0, k0).map((pt, n) => (pt.weightKg - t[n + 1].weightKg) / pt.weightKg)) / WEEKS : undefined;
    const raw = simulateStrategy(sex, heightCm, level, now, strategy, 24, keepBf, rate);
    const hit = raw.findIndex((pt, n) => pt.bfPct <= keepBf + 0.3 || (n > 0 && pt.phase === 'keep'));
    if (hit < 0) return { track: raw, reachedAt: null };
    const keepM = hasCut ? g0 - k0 : KEEP_MONTHS;
    return { track: cutCardTrack(sex, heightCm, level, raw, hit, keepM, gainM), reachedAt: hit + keepM + gainM };
  }
  if (i < g0) {
    const keepM = g0 - i;
    return { track: cutCardTrack(sex, heightCm, level, [here], 0, keepM, gainM), reachedAt: keepM + gainM };
  }
  // 린매스업 중(또는 끝난 뒤) — 끝 몸의 근육까지
  return simulateStrategyTo(sex, heightCm, level, now, TAIL_STRATEGY, goal);
}

/**
 * 두 번 연속 뒤처지면 지금 실측값에서 다시 시뮬레이션 — 완료 예상이 몇 개월 늦어졌는지 알린다(몰래 바꾸지 않는다).
 * months: 시작부터 센 새 완료 예상(18개월 안에 못 가면 null).
 */
export function recalcFrom(
  sex: Sex, heightCm: number, level: Level, now: BodyComp, goal: Goal, monthIndex: number, oldMonths: number,
  /** 카드 방식(2.0) — 있으면 그 속도(감량 1% · 0.5%, 증량 +300 · +500)로 다시 계산한다. 없으면(옛 프로젝트) 옛 모델 */
  strategy?: Strategy,
  /** 지금 계획(트랙 · 시작 달) — 감량 카드에 린매스업 단계가 붙어 있으면 그 단계까지, '감량만'이면 고정까지 다시 잇는다. 없으면 예전 그대로 */
  plan?: { track: readonly MonthPoint[]; offset: number; cutOnly?: boolean },
): { sim: SimResult; months: number | null; delayMonths: number } {
  const tail = strategy && STRATEGY[strategy].phase === 'cut' && plan ? recalcCutCard(sex, heightCm, level, now, goal, monthIndex, strategy, plan, oldMonths - plan.offset) : null;
  if (tail && tail.reachedAt !== null) {
    const months = monthIndex + tail.reachedAt;
    return { sim: tail, months, delayMonths: months - oldMonths };
  }
  const sim = strategy ? simulateStrategyTo(sex, heightCm, level, now, strategy, goal) : simulate(sex, heightCm, level, now, goal);
  const months = sim.reachedAt === null ? null : monthIndex + sim.reachedAt;
  return { sim, months, delayMonths: months === null ? 24 + monthIndex - oldMonths : months - oldMonths };
}
