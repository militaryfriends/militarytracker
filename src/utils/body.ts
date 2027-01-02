import { UserProfile, BodyStats, WeightRecord, BodyProject } from '../types';
import { STRATEGY, UNDERWEIGHT_BMI, bmiOf, phaseNutrition, strategyOfGoal, youngForFastCut, type NutritionCtx, type Phase, type Strategy } from './projection';
import { kcalRange, ownAt, ownKcalOf } from './ownKcal';
import { nutritionPoint } from './reach';
import { estimateBodyComp } from './bodyComp';
import { t as tx } from '../i18n';
import { eulReulOf, eunNeunOf } from './josa';

// ─── 추세 체중 ──────────────────────────────────────────────────────────────
/** 추세 계산에 사용할 기간과 표본 수 */
const TREND_WINDOW_DAYS = 14;
const TREND_SAMPLE = 7;
/** 기준 체중 갱신을 제안하는 차이 (kg) */
export const WEIGHT_DRIFT_THRESHOLD = 1.5;

/**
 * 최근 기록의 중앙값으로 계산한 추세 체중.
 *
 * 체중은 수분·식사·측정 시각에 따라 하루에도 1~2kg 움직인다.
 * 최신값을 그대로 쓰면 칼로리 목표가 매일 출렁이므로 평활화한다.
 * 평균 대신 중앙값을 쓰는 이유는 오타(예: 800) 한 건에 끌려가지 않기 위해서다.
 * now = 언제의 추세인가. 지난주의 추세를 셀 때 창까지 오늘 기준이면 지난주와 견준 값이 거꾸로 나온다(12/30 검수)
 */
export function trendWeight(weights: WeightRecord[], now = Date.now()): number | null {
  if (!weights?.length) return null;

  const cutoff = now - TREND_WINDOW_DAYS * 86_400_000;

  // 같은 날 여러 번 기록했으면 가장 최근 1건만 사용 (weights 는 createdAt desc 정렬)
  // 온보딩 · 내 정보에서 체중을 새로 넣었으면 그 앞의 기록은 버린다 — 예전엔 다시 넣은 체중이 기록에 안 들어가
  // 옛 기록 중앙값으로 계산됐다(12/1 클라이언트 검수: 98kg 로 다시 시작했는데 BMI 23.2). weights 는 최신순.
  const reset = weights.findIndex((w) => w.src === 'profile');
  if (reset >= 0) weights = weights.slice(0, reset + 1);

  const byDate = new Map<string, number>();
  for (const w of weights) {
    if (!byDate.has(w.date) && Number.isFinite(w.kg) && w.kg > 0) byDate.set(w.date, w.kg);
  }

  const recent = [...byDate.entries()]
    .filter(([date]) => new Date(`${date}T00:00:00`).getTime() >= cutoff)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, TREND_SAMPLE)
    .map(([, kg]) => kg);

  if (!recent.length) return null;

  const sorted = [...recent].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(median * 10) / 10;
}

/**
 * 마지막으로 아는 체중 — 최근 2주 기록이 있으면 추세, 없으면 남아 있는 마지막 기록.
 * 시작(마지막 체크인) 뒤의 기록만 넘긴다. 예전엔 2주 동안 안 재면 추세가 없다고 시작 체중으로 돌아가
 * 3kg 을 뺀 사람에게 '시작과 같음 0%' 가 나왔다(12/14 검수).
 */
export function lastKnownWeight(after: WeightRecord[], now = Date.now()): number | null {
  const tw = trendWeight(after, now);
  if (tw !== null) return tw;
  const last = after
    .filter((w) => Number.isFinite(w.kg) && w.kg > 0)
    .sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date))[0];
  return last ? Math.round(last.kg * 10) / 10 : null;
}

// ─── 체중 입력 되묻기 (12/21 검수 S1-3 · S2-2) ─────────────────────────────
// 45 ↔ 54 같은 오타가 확인 없이 들어가 추세 · 체크인 판정이 틀렸다. 아래를 넘는 차이만 "맞나요?" 한 번 묻는다(막지는 않는다).
/** 하루 출렁임(수분 · 식사 · 측정 시각)은 1~2kg — 그 위로 여유를 둔 고정 폭 */
export const WEIGHT_CONFIRM_BASE_KG = 3;
/** 큰 몸은 하루 출렁임도 크다 — 직전 체중의 5% */
export const WEIGHT_CONFIRM_BASE_PCT = 0.05;
/** 시간이 지나면 진짜 변화가 쌓인다 — 빠른 감량 상한(주당 체중의 약 1%)만큼 주마다 넓힌다 */
export const WEIGHT_CONFIRM_WEEKLY_PCT = 0.01;

export interface WeightJump {
  /** 직전 기록 체중 */
  lastKg: number;
  /** 직전 기록 날짜 YYYY-MM-DD */
  lastDate: string;
}

/**
 * 새 체중이 직전 기록과 너무 다르면 그 기록을 돌려준다(되묻기용), 아니면 null.
 * 허용 폭 = max(3kg, 직전 × 5%) + 직전 × 1% × 지난 주 수.
 */
export function weightJump(input: number, weights: readonly WeightRecord[], now = Date.now()): WeightJump | null {
  if (!Number.isFinite(input) || input <= 0) return null;
  const last = weights
    .filter((w) => Number.isFinite(w.kg) && w.kg > 0)
    .sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date))[0];
  if (!last) return null;
  const at = Date.parse(last.createdAt ?? `${last.date}T12:00:00`);
  const weeks = Number.isFinite(at) ? Math.max(0, (now - at) / (7 * 86_400_000)) : 0;
  const allow = Math.max(WEIGHT_CONFIRM_BASE_KG, last.kg * WEIGHT_CONFIRM_BASE_PCT) + last.kg * WEIGHT_CONFIRM_WEEKLY_PCT * weeks;
  return Math.abs(input - last.kg) > allow ? { lastKg: Math.round(last.kg * 10) / 10, lastDate: last.date } : null;
}

/** 로컬 날짜 YYYY-MM-DD (workoutService.localDate 와 같은 식 — 여기선 firebase 를 끌어오지 않으려고 따로 둔다) */
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * 목표를 고르기 전에 새로 잰 체중 — 계산한 뒤에 체중을 적었고 0.3kg 넘게 다르면 그 값으로 다시 계산한다.
 * 1월 1일에 계산하고 15일에 시작한 사람의 시작 체중이 보름 전 값이었다(12/31, 10명 시뮬레이션). 같으면 null
 */
export function startWeight(a: { weightKg: number; createdAt: string }, weights: WeightRecord[], now = Date.now()): number | null {
  if (!weights.some((w) => w.src !== 'profile' && (w.createdAt ?? '') > a.createdAt)) return null;
  const t = trendWeight(weights, now);
  return t != null && Math.abs(t - a.weightKg) > 0.3 ? t : null;
}

/** 그날 직접 잰 마지막 체중 — 없으면 null */
export const weighedOn = (weights: readonly WeightRecord[], date: string): number | null =>
  [...weights].filter((w) => w.date === date && w.src !== 'profile').sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]?.kg ?? null;

/**
 * 이번 주(오늘 포함 최근 7일, 로컬 달력) 안에 체중 기록이 있나 — 홈 '오늘 할 일'과 내 몸 안내가 같은 판정을 쓴다.
 * 예전엔 홈은 로컬 6일 전, 내 몸은 UTC 7일 전으로 따로 세서 같은 기록에 한쪽만 '했음'이었다(12/21 검수 S3-1).
 */
export function weighedThisWeek(weights: readonly WeightRecord[], now = Date.now()): boolean {
  const from = ymd(new Date(now - 6 * 86_400_000));
  return weights.some((w) => w.date >= from);
}

export interface EffectiveWeight {
  /** 실제 계산에 쓰인 체중 */
  kg: number;
  /** trend = 최근 기록 기반, profile = 온보딩/프로필에 저장된 기준 체중 */
  src: 'trend' | 'profile';
  /** 추세 체중 (기록이 없으면 null) — 최근 2주 기록이 없으면 마지막 기록(fromLast) */
  trend: number | null;
  /** 최근 2주 기록이 없어 마지막 기록을 쓴 경우 true */
  fromLast: boolean;
  /** 프로필에 저장된 기준 체중 */
  baseline: number;
  /** 기준과 추세의 차이 — 양수면 추세가 더 무겁다 */
  drift: number;
  /** 기준 체중 갱신을 제안할 만큼 벌어졌는지 */
  shouldUpdate: boolean;
}

export function effectiveWeight(
  profile: UserProfile | null | undefined,
  weights: WeightRecord[] = []
): EffectiveWeight | null {
  if (!profile) return null;
  // '72,5'(쉼표 소수점 키보드)도 읽는다 — Number 는 NaN 이라 그 뒤 체중 기록이 계산에 영영 안 들어갔다(7차 새3)
  const baseline = parseNum(profile.weight ?? '');
  if (!baseline) return null;

  // 2주 안 재도 옛 프로필 체중으로 돌아가지 않게 마지막 기록을 쓴다 — 홈 · 내 몸 아바타(lastKnownWeight)와 같은 체중(12/21 검수 S1-4).
  // 프로필에서 체중을 다시 넣으면 그 기록(src 'profile')이 가장 최근이라 그대로 기준이 된다.
  const recent = trendWeight(weights);
  const trend = lastKnownWeight(weights);
  const kg = trend ?? baseline;
  const drift = trend !== null ? Math.round((trend - baseline) * 10) / 10 : 0;

  return {
    kg,
    src: trend !== null ? 'trend' : 'profile',
    trend,
    fromLast: recent === null && trend !== null,
    baseline,
    drift,
    shouldUpdate: trend !== null && Math.abs(drift) >= WEIGHT_DRIFT_THRESHOLD,
  };
}

// ─── 체형·칼로리 계산 ───────────────────────────────────────────────────────
/**
 * Mifflin-St Jeor + 활동계수 1.5.
 * weights 를 넘기면 추세 체중으로 계산하고, 없으면 프로필의 기준 체중을 쓴다.
 */
// ─── 입력 범위 ──────────────────────────────────────────────────────────────
/** 온보딩·내 정보·체중 입력이 공유하는 허용 범위. 화면마다 규칙이 달라지면 안 된다. */
export const PROFILE_RANGE = {
  // 15세 이상 — 키 · 체중 · 허리 공식(Deurenberg · RFM)은 성인 자료로 만든 식이라 그 아래는 체지방이 크게 틀린다(11/27 대표 결정)
  age: { min: 15, max: 100, label: '나이', unit: '세' },
  height: { min: 100, max: 250, label: '키', unit: 'cm' },
  weight: { min: 25, max: 300, label: '체중', unit: 'kg' },
} as const;

export type ProfileField = keyof typeof PROFILE_RANGE;

/** '62,5' → 62.5, '72kg' → NaN (단위는 붙이지 않게 한다) */
// 10진 숫자 표기만(부호 · 소수점 · 쉼표 소수점) — Number() 는 '0x48'(=72) · '1e2' · '0b11' 도 숫자로 읽어 칸 검사를 통과했다(12/21 전수 테스트)
const DECIMAL = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;
export const parseNum = (v: string | number): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v).trim();
  if (s !== '' && !DECIMAL.test(s)) return NaN; // 빈 칸은 예전처럼 0(Number('') = 0) — 부르는 곳들이 0 으로 '없음'을 가린다
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/**
 * 저장 직전 숫자 칸 정리(7차 새3) — '72,5' · ' 72.5 ' 를 '72.5' 로. 숫자가 아닌 칸은 그대로 둔다(검사가 막는다).
 * 서버(aiPlan 의 int() = Number) · 체중 기록 · 칼로리 계산이 모두 같은 숫자를 읽게 한다. 칸 모양(문자열)은 그대로.
 */
export function normalizeProfileNums<T extends { age?: string; height?: string; weight?: string }>(p: T): T {
  let out = p;
  for (const k of ['age', 'height', 'weight'] as const) {
    const v = p[k];
    if (typeof v !== 'string') continue;
    const n = parseNum(v);
    if (!Number.isFinite(n) || String(n) === v) continue;
    out = { ...out, [k]: String(n) };
  }
  return out;
}

/** 범위 안이면 null, 아니면 사용자에게 보여줄 메시지 */
export function validateField(field: ProfileField, v: string | number): string | null {
  const r = PROFILE_RANGE[field];
  const n = parseNum(v);
  if (!Number.isFinite(n)) return tx('{label}{eul} 숫자로 입력해주세요.', { label: r.label, eul: eulReulOf(r.label) });
  if (n < r.min || n > r.max) return tx('{label}{eun} {min}~{max}{unit} 사이로 입력해주세요.', { label: r.label, eun: eunNeunOf(r.label), min: r.min, max: r.max, unit: r.unit });
  return null;
}

/** 프로필 세 수치를 한 번에 검사. 첫 오류 메시지를 돌려준다 */
export function validateProfile(p: Pick<UserProfile, 'age' | 'height' | 'weight'>): string | null {
  return validateField('age', p.age) ?? validateField('height', p.height) ?? validateField('weight', p.weight);
}

// ─── 현재 체형 상세 (온보딩 O3 · 체크인) ─────────────────────────────────────
/**
 * 허리둘레 50~200cm, 그리고 키의 36~85%.
 *  · 인치를 그대로 넣은 경우(32 → 32cm)를 걸러낸다.
 *  · 바지 사이즈(골반 위 · 허리 가장 가는 곳)를 넣으면 배꼽 둘레보다 5~10cm 작게 들어가 체지방이 낮게 나온다(10/31 피드백 "허리 60cm").
 *    키 대비 36% 아래는 성인에게 거의 없는 값이라 다시 묻는다.
 */
export function validateWaist(v: string, heightCm: number): string | null {
  const n = parseNum(v);
  if (!Number.isFinite(n) || n < 50 || n > 200) return '허리둘레를 다시 확인해주세요 (cm 단위)';
  if (heightCm > 0 && n < heightCm * 0.36) {
    return tx('키 {heightCm}cm 에 비해 너무 작아요. 바지 사이즈가 아니라 배꼽 높이에서 줄자로 잰 둘레를 넣어주세요.', { heightCm: Math.round(heightCm) });
  }
  if (heightCm > 0 && n > heightCm * 0.85) return '허리둘레를 다시 확인해주세요 (cm 단위)';
  return null;
}

/**
 * 허리 · 체중이 서로 안 맞을 때 한 번 확인(막지는 않는다) — 11/27 밤 전수 점검: BMI 30 이상인데 허리가 가늘게 들어가
 * 체지방 10%대(F1~F2)로 계산되는 조합이 864건. 대개 바지 사이즈를 cm 로 바꿔 넣었거나 배꼽이 아닌 가장 가는 곳을 잰 경우다.
 * 허리 공식(RFM)과 키 · 체중 공식(Deurenberg)이 12%p 넘게 벌어지거나, 비만 BMI 가 저체지방으로 나오면 안내한다.
 */
export function waistMismatch(sex: 'male' | 'female', age: number, heightCm: number, weightKg: number, waistCm: number): string | null {
  if (!(heightCm > 0 && weightKg > 0 && waistCm > 0 && age > 0)) return null;
  const bmi = weightKg / (heightCm / 100) ** 2;
  const rfm = (sex === 'male' ? 64 : 76) - (20 * heightCm) / waistCm;
  const deu = 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'male' ? 1 : 0) - 5.4;
  const lowCut = sex === 'male' ? 15 : 24.5;
  if (deu - rfm >= 12 || (bmi >= 30 && rfm <= lowCut)) {
    return '체중에 비해 허리가 많이 가늘게 계산돼요. 배꼽 높이에서 줄자로 잰 둘레가 맞는지 한 번만 확인해 주세요. 맞다면 그대로 진행해도 돼요.';
  }
  return null;
}

export function validateBodyFat(v: string): string | null {
  const n = parseNum(v);
  return Number.isFinite(n) && n >= 3 && n <= 60 ? null : '체지방률은 3~60% 사이로 입력해주세요';
}

/** 골격근량 10~70kg, 그리고 체중의 60% 이하 */
export function validateSmm(v: string, weightKg: number): string | null {
  const n = parseNum(v);
  return Number.isFinite(n) && n >= 10 && n <= 70 && (!weightKg || n <= weightKg * 0.6) ? null : '골격근량을 다시 확인해주세요';
}

/** 측정일: 오늘 이전만. 60일이 넘었으면 경고만(진행은 된다) */
export function checkInbodyDate(v: string, today = new Date()): { error: string | null; stale: boolean } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: '측정일을 YYYY-MM-DD 로 입력해주세요', stale: false };
  const t = new Date(`${v}T00:00:00`).getTime();
  if (!Number.isFinite(t)) return { error: '측정일을 다시 확인해주세요', stale: false };
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (t > now) return { error: '측정일은 오늘 이전이어야 해요', stale: false };
  return { error: null, stale: now - t > 60 * 86_400_000 };
}

/** 주 운동 일수 → 활동계수 (Mifflin-St Jeor 관행값) */
export function activityFactor(days: number): number {
  if (days <= 2) return 1.375;
  if (days <= 4) return 1.55;
  return 1.725;
}


/** 단계 이름 — 칼로리 줄에 붙인다 */
const PHASE_WORD = { cut: '감량', gain: '린매스업', keep: '고정' } as const;

/**
 * project: 진행 중인 내 변화 프로젝트가 있으면 목표 ± 고정값 대신 지금 단계(감량 · 린매스업 · 유지)의 칼로리 ·
 * 단백질을 엔진(phaseNutrition)으로 쓴다 — 같은 TDEE 에서 출발한다. 없으면 예전 그대로.
 */
export function calcBodyStats(
  p: UserProfile | null | undefined,
  weights: WeightRecord[] = [],
  project?: BodyProject | null,
): BodyStats | null {
  if (!p) return null;
  // 범위 밖 프로필로는 계산하지 않는다 (키 1.75 → BMI 235102 같은 값이 화면에 나가면 안 된다)
  if (validateProfile(p)) return null;
  const eff = effectiveWeight(p, weights);
  const W = eff?.kg ?? parseNum(p.weight);
  const H = parseNum(p.height);
  const A = parseNum(p.age);
  if (!W || !H || !A) return null;

  let factor = activityFactor(p.days);
  let tdee: number;
  let heightUsed = H;

  // 하루 칼로리 · 단백질은 엔진 계산기 하나(phaseNutrition)에서 — 프로젝트가 없을 때도 같은 함수 · 같은 속도.
  // (예전엔 여기서 +300 / −400 을 따로 써서 프로젝트 · 식단 · 코치 숫자가 서로 달랐다)
  const ctx = { sex: p.sex, age: A, heightCm: H, weightKg: W, days: p.days, level: p.level };
  let kcal: number;
  let protein: number;
  let tagline: string;
  let thinCut = false;
  /** 목표를 계산한 몸과 계획 — 회원이 직접 정한 칼로리(ownKcal)를 이 계획에서 정했는지 본다 */
  let used: { ctx: NutritionCtx; strategy: Strategy | null; phase: Phase };
  let weightUsed = W;
  let weightSrc: BodyStats['weightSrc'] = eff?.src ?? 'profile';
  /** 체지방 — 허리둘레 · 인바디로 구한 값이 있을 때만(BMI 로 추정한 체지방으로는 근육형을 가려낼 수 없다) */
  let bfPct: number | null = p.waistCm
    ? estimateBodyComp({ sex: p.sex, age: A, heightCm: H, weightKg: W, waistCm: p.waistCm }).bfPct
    : null;
  if (project && project.status === 'active') {
    // 서버 식단(aiDiet projectDiet)과 같은 입력 — 프로젝트 입력값 + 이번 달 예상 체중. 식단 탭 목표 = AI 끼니 합(10/31 "숫자는 한 곳에서만")
    const monthIndex = Math.floor((Date.now() - Date.parse(project.startedAt)) / (30.44 * 86_400_000));
    // 체크인에서 목표 몸에 닿은 프로젝트는 달력이 감량 · 증량 달이어도 '고정'으로 먹는다 — 서버 식단과 같은 함수(reach.ts nutritionPoint, 12/24)
    const pt = nutritionPoint(project, monthIndex);
    const i = project.input;
    used = { ctx: { sex: i.sex, age: i.age, heightCm: i.heightCm, weightKg: pt.weightKg, days: i.days, level: i.level, nffmi: pt.nffmi }, strategy: project.strategy ?? null, phase: pt.phase };
    const n = phaseNutrition(pt.phase, used.ctx, project.strategy);
    weightUsed = pt.weightKg;
    heightUsed = i.heightCm;
    weightSrc = 'project';
    if (project.baseline?.src !== 'bmi') bfPct = pt.bfPct;
    factor = activityFactor(i.days);
    tdee = n.tdee;
    kcal = n.kcal;
    protein = n.proteinG;
    tagline = tx('{v} 단계 · 내 변화 프로젝트', { v: project.strategy && STRATEGY[project.strategy].phase === pt.phase ? STRATEGY[project.strategy].name : PHASE_WORD[pt.phase] });
  } else {
    // 습관 만들기로 바꾼 사람에게 옛 감량 방식이 남아 있을 수 있다(합쳐 저장이라 빠진 값이 안 지워졌다, 12/31)
    const st0: Strategy | null = (p.goal === 'habit' ? null : p.strategy) ?? strategyOfGoal(p.goal);
    // 만 15~17세는 '최대 감량' 속도로 계산하지 않는다 — 예전에 저장된 방식이어도 근육 유지 감량 숫자로(12/21 대표 결정, 저장값은 그대로 둔다)
    const st: Strategy | null = st0 === 'cut_fast' && youngForFastCut(A) ? 'cut' : st0;
    // 저체중(BMI 18.5 미만)인데 감량을 골랐다 — 숫자는 고른 대로 낸다(12/25 대표: "유저 바람대로 해야지"). 권하지 않는다는 말만 카드에 띄운다(GoalCard)
    thinCut = !!st && STRATEGY[st].phase === 'cut' && bmiOf(W, H) < UNDERWEIGHT_BMI;
    // 증량 카드는 근육이 이미 많은 몸일수록 잉여 칼로리가 작다 — 카드와 같은 숫자가 나오게 지금 몸의 근육 지수를 넣는다
    const nffmi = st && STRATEGY[st].phase === 'gain'
      ? estimateBodyComp({ sex: p.sex, age: A, heightCm: H, weightKg: W, ...(p.waistCm ? { waistCm: p.waistCm } : {}) }).nffmi
      : undefined;
    used = { ctx: { ...ctx, ...(nffmi !== undefined ? { nffmi } : {}) }, strategy: st, phase: st ? STRATEGY[st].phase : 'keep' };
    const n = phaseNutrition(used.phase, used.ctx, st ?? undefined);
    tdee = n.tdee;
    kcal = n.kcal;
    protein = n.proteinG;
    tagline = st ? `${STRATEGY[st].name} (${STRATEGY[st].how})` : '유지 칼로리';
  }

  // 회원이 직접 정한 칼로리(1/1 의견) — 이 계획에서 정한 것이면 그 숫자를 목표로. 단백질은 체중에서 나온 값 그대로다
  const at = ownAt(used.strategy, used.phase);
  const range = kcalRange(used.ctx, { kcal, tdee });
  const own = ownKcalOf(p.ownKcal, at, range);
  const kcalSet: BodyStats['kcalSet'] = { ...range, at, auto: kcal, own: own !== null, ctx: used.ctx, phase: used.phase };
  if (own !== null) kcal = own;

  // 유지 칼로리 · BMI 도 하루 목표와 같은 체중으로 — 예전엔 이 줄만 체중 기록 평균으로 계산해
  // 목표는 98kg 기준인데 "BMI 23.2", 56kg 마른 몸이 "과체중" 으로 나왔다(12/1 클라이언트 검수).
  // 분류와 표시가 어긋나지 않게 소수 1자리로 맞춘 값으로 판정한다
  const bmi = Math.round((weightUsed / (heightUsed / 100) ** 2) * 10) / 10;
  // BMI 는 근육과 지방을 가리지 않는다 — 체지방이 낮은데 BMI 만 높은 몸을 '과체중'이라 부르지 않는다(12/2 검수: 체지방 12% 에 "과체중")
  const lean = bfPct !== null && bfPct < (p.sex === 'male' ? 20 : 28);
  const bodyType =
    bmi < 18.5 ? '마른 체형' : bmi < 23 ? '표준 체형'
    : lean ? tx('근육형 · 체지방 {bfPct}%라 과체중은 아님', { bfPct: Math.round(bfPct!) })
    : bmi < 25 ? '과체중 경계' : '과체중';

  const fat = Math.round((kcal * 0.25) / 9);
  const carb = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));

  return {
    bmi: bmi.toFixed(1),
    bodyType,
    tdee,
    activityFactor: factor,
    kcal,
    tagline,
    ...(thinCut ? { thinCut } : {}),
    protein,
    fat,
    carb,
    weightUsed: Math.round(weightUsed * 10) / 10,
    weightSrc,
    kcalSet,
  };
}

/** 화면 · 코치에 쓰는 목표 이름 — 카드 방식이 있으면 그 이름(최대 감량 · 근육 유지 감량 · 린매스업 · 벌크업) */
/** 진행 중인 프로젝트가 있으면 그 프로젝트의 방식이 목표다(검수 1-1 — 프로젝트는 린매스업인데 식단은 '벌크업'이던 것) */
/** 만 15~17세가 예전에 고른 '최대 감량'(저장값)은 숫자처럼 이름도 '근육 유지 감량' — 코치 · AI 식단에 '최대 감량'이라고 보내지 않는다(12/21 코치 검수 S2-3) */
export const goalLabel = (p: Pick<UserProfile, 'goal' | 'strategy'> & { age?: string | number }, project?: BodyProject | null): string =>
  project && project.status === 'active' && project.strategy ? STRATEGY[project.strategy].name
    : p.goal !== 'habit' && p.strategy ? STRATEGY[p.strategy === 'cut_fast' && youngForFastCut(Number(p.age)) ? 'cut' : p.strategy].name : GOAL_LABEL[p.goal];

export const GOAL_LABEL: Record<UserProfile['goal'], string> = {
  muscle: '린매스업',
  cut: '근육 유지 감량',
  habit: '운동 습관 만들기',
};

export const FOOD_LABEL: Record<UserProfile['food'], string> = {
  convenience: '편의점',
  self: '자취 요리',
  family: '집밥',
  out: '외식',
  mess: '부대 급식',
};
