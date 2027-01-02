import type { Part, Place } from '../data/exercises';
import type { CardioDone } from '../data/cardio';
import type { BodyComp, Coord, InbodyInput } from '../utils/bodyComp';
import type { CardProject, MonthPoint, Nutrition, NutritionCtx, Phase, PhaseSpan, Project, Strategy } from '../utils/projection';
import type { OwnKcal } from '../utils/ownKcal';
import type { AnalysisGap, AnalysisGoal, AnalysisInput } from '../utils/bodyAnalysis';

// ─── Auth / User ───────────────────────────────────────────────────────────
export type Role = 'user' | 'admin';

// ─── Subscription ──────────────────────────────────────────────────────────
export type PlanTier = 'free' | 'pro';
/** canceled = 해지했지만 기간은 남음, grace = 결제 실패 유예 */
export type SubStatus = 'none' | 'trial' | 'active' | 'grace' | 'expired' | 'canceled';
export type SubSource = 'none' | 'ios' | 'android' | 'promo' | 'admin';

/**
 * users/{uid}.sub — 서버(Cloud Functions)만 쓴다.
 * 보안 규칙이 클라이언트의 sub 수정을 막고 있으므로, 앱에서 이 값을 바꿔도
 * 저장되지 않는다. 실제 권한 판정도 서버가 다시 한다.
 */
export interface Subscription {
  tier: PlanTier;
  status: SubStatus;
  /** ISO. null 이면 만료 없음(관리자 지급) */
  expiresAt: string | null;
  source: SubSource;
  productId: string | null;
  /** 무료 체험을 이미 사용했는지 — 재발급 방지 */
  trialUsed: boolean;
  updatedAt: string;
  /**
   * 대기자 명단 확인 — 없음(확인 전) · eligible(무료 자격: 결제 수단을 등록하면 스토어 무료 기간 시작, 2026-11-28부터)
   * · claimed(그 무료 기간을 시작함, 또는 11/28 전 방식으로 바로 받음) · none(명단에 없음). 서버만 쓴다
   */
  waitlist?: 'eligible' | 'claimed' | 'none';
  /** 대기자 무료 일수(90 = 3개월, 30 = 1개월) */
  waitlistDays?: number;
  /** 무료 자격이 초대 코드에서 왔다(2027-01-01부터). 없으면 대기자 명단 — 화면 글만 갈린다 */
  waitlistFrom?: 'code';
  /** 요금제 — 'max' 면 맥스(₩19,900), 없으면 프리미엄(유료일 때). 서버만 쓴다(12/15) */
  plan?: 'max';
  /** 이 시각까지는 맥스(테스터 — 12월 코드 · 관리자 지급) */
  maxUntil?: string;
  /** 이벤트로 더 받을 일수(2027-01-01). bonusFrom 이 없으면 아직 안 더했다(utils/eventBonus.ts) */
  bonusDays?: number;
  /** 더했을 때의 끝나는 날 — 이날부터 더 받은 기간. expiresAt 은 더한 뒤의 날 */
  bonusFrom?: string;
}

/**
 * users/{uid}.stats — 개인 기록 요약. 클라이언트가 로그 저장 직후 갱신한다.
 * 앱은 최근 로그 일부만 불러오므로, 오래된 PR 과 누적치는 여기서 읽는다.
 */
export interface UserStats {
  /** exId → 역대 최고 세트 (맨몸/시간 종목은 w=0, r 최대) */
  pr: Record<string, { w: number; r: number; date: string }>;
  totalLogs: number;
  totalVolume: number;
}

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  authProvider: 'email' | 'google' | 'apple' | 'kakao' | 'naver';
  /** 'admin' 인 계정은 보안 규칙에서 전체 권한을 가진다 */
  role: Role;
  onboardingDone: boolean;
  /** 온보딩에서 저장된 신체·목표 정보 (콜드스타트 시 복원용) */
  profile?: UserProfile | null;
  /** 구독 상태 — 서버 전용 필드 */
  sub?: Subscription | null;
  /** 개인 기록 요약 — 클라이언트가 로그 저장 시 갱신 */
  stats?: UserStats;
  createdAt: string;
  lastLoginAt: string;
}

// ─── Onboarding Profile ────────────────────────────────────────────────────
export type Goal = 'muscle' | 'cut' | 'habit';
export type Level = 1 | 2 | 3;
/** mess = 부대 급식(병영식, 2027-01-02) : 메뉴를 고를 수 없어 양과 PX 로만 맞춘다(utils/messPlan.ts) */
export type FoodEnv = 'convenience' | 'self' | 'family' | 'out' | 'mess';

export interface UserProfile {
  sex: 'male' | 'female';
  age: string;
  height: string;
  weight: string;
  goal: Goal;
  env: Place;
  days: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  level: Level;
  food: FoodEnv;
  allergy: string;
  /** 허리둘레(cm) — O3 권장 입력. 체성분 추정 정확도를 '좋음'으로 올린다 */
  waistCm?: number;
  /** O2 에서 고른 목표 체형 카드 id ('m_lean' 등). 습관 경로·추천받기면 없음 */
  goalArchetypeId?: string;
  /** 신경 쓰이는 부위(온보딩 10단계, 선택) — 루틴 보조 종목 가중치에만 쓴다 */
  focus?: FocusPart[];
  /**
   * 고른(또는 추천) 프로젝트 카드 방식 — 프로젝트를 시작하지 않았어도 식단 · 내 정보 · 코치의 하루 칼로리가
   * 카드에서 본 숫자와 같게(10/31 피드백 2절 "숫자는 한 곳에서만"). 없으면 goal 로 짐작(cut → 0.5% 감량, muscle → 린매스업).
   */
  strategy?: Strategy;
  /** 직접 정한 하루 목표 칼로리(2027-01-01) — 정할 때의 계획(at)이 지금과 같을 때만 쓴다. 없으면 앱 계산(utils/ownKcal.ts) */
  ownKcal?: OwnKcal;
  /** 보고 맞춘 체형(내 몸 맞추기) — 3D 그림에만 쓴다. 체지방 · 칼로리 · 기간 계산에는 들어가지 않는다 */
  bodyShape?: BodyShape;
  /**
   * 가진 기구(2026-11-25) — 헬스장: GYM_KIT 중 있는 것(없으면 일반 헬스장 = 전부), 집: HOME_KIT 중 있는 것(빈 배열 = 맨몸만).
   * 없는 기구가 필요한 종목은 자동 루틴에 넣지 않는다(src/data/equipment.ts). 없으면 예전 가정.
   * 헬스장에서 케이블 · 머신이 몇 가지만 있으면 'cb' · 'mc' 대신 낱개 이름('cb.lat' · 'mc.legpress' …)이 든다(12/25).
   * 낱개 이름은 이 기기에만 있고 서버에는 올리지 않는다(serverProfile).
   */
  equip?: string[];
}

/**
 * 체형 축 값(내 몸 맞추기에서 고른 것) — 0 = 보통. 범위는 avatar3d/morph.ts 의 Shape 와 같다.
 * 고도 체지방(xl)은 여기 없다 — 체지방률에서 바로 나온다(xlFor).
 */
export interface BodyShape {
  /** 배 집중 (-0.5 ~ 1) */
  belly?: number;
  /** 엉덩이 · 허벅지 집중 (-0.5 ~ 1) */
  lower?: number;
  /** 근육 분포: + 상체형 · - 하체형 (-1 ~ 1) */
  musBias?: number;
  /** 어깨 너비 (-1 ~ 1) */
  shoulder?: number;
  /** 골반 너비 (-1 ~ 1) */
  pelvis?: number;
}

export type FocusPart = 'chest' | 'back' | 'shoulders' | 'arms' | 'abs' | 'legs';

// ─── Plan ──────────────────────────────────────────────────────────────────
export interface PlanDay {
  id: string;
  name: string;
  focus: string;
  ids: string[];
  /** 그날 운동 뒤에 할 유산소(src/data/cardio.ts id, 2027-01-01). 없으면(undefined) 감량 회원은 추천을 따르고, 빈 목록이면 회원이 뺀 것이다(utils/cardioDay.ts) */
  cardio?: string[];
  /** 붙인 부위 집중 루틴(루틴 둘러보기 › ○○데이에 붙이기) — ids 의 끝에 들어가 있고, 떼면 그 종목만 빠진다 */
  addons?: PlanAddon[];
  /** 회원이 정한 세트 수(종목 id → 세트, 2027-01-02). 없는 종목은 앱이 정한 수(utils/prescription.ts) */
  sets?: Record<string, number>;
  /** 앱이 이 회원에게 맞춘 세트 수(종목 id → 세트, 2027-01-03, utils/volume.ts). 회원이 정한 sets 가 먼저다 */
  auto?: Record<string, number>;
  /** 회원이 정해 둔(또는 코치 버튼으로 넣은) 무게 · 횟수(2027-01-03, utils/aim.ts). 정한 날(at) 뒤에 한 기록이 있으면 그 기록이 먼저다 */
  aim?: Record<string, SetAim>;
  /** 세트를 맞춘 주와 그때의 조건 — 첫 날에만 적는다(utils/volume.ts tuneKey) */
  tuned?: string;
  /** 코치에게 말해 통째로 바꾸기 전에 하던 루틴 — 첫 날에만 둔다(2027-01-03, utils/coachEdit.ts). until 이 지나면 돌아갈지 묻는다 */
  back?: PlanBack;
}

/** 간직해 둔 전 루틴. until = 지금 루틴으로 하기로 한 마지막 날(없으면 정하지 않음) */
export interface PlanBack { until: string | null; routineId: string | null; planSrc: 'AI' | 'LOCAL' | 'PRESET'; planReason: string; days: PlanDay[] }

/** 한 종목의 목표 무게(kg) · 횟수(버티는 종목은 초) */
export interface SetAim { w?: number; r?: number; at: string }

export interface PlanAddon {
  /** 부위 집중 루틴 id (src/data/routines.ts) */
  rid: string;
  name: string;
  /** 이 묶음이 실제로 더한 종목(원래 그날에 있던 종목은 빼고) */
  ids: string[];
}

export interface Plan {
  routineId?: string | null;
  days: PlanDay[];
  planSrc: 'AI' | 'LOCAL' | 'PRESET';
  planReason: string;
  updatedAt?: string;
}

// ─── Session / Workout Log ─────────────────────────────────────────────────
export interface SetRecord {
  w: string;
  r: string;
  done: boolean;
}

export interface ExerciseSession {
  id: string;
  sets: SetRecord[];
  /** '오늘만 바꾸기'로 이 자리에 들어온 종목이면 원래 종목 id(12/25) — 기기에만, 운동 기록에는 들어가지 않는다 */
  from?: string;
}

/** 완료된 한 세트의 실제 수치 */
export interface SetDetail {
  w: number;
  r: number;
}

/** PT 에서 한 부위(utils/pt.ts) */
export type PtPart = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'abs' | 'full';
export interface PtInfo {
  parts: PtPart[];
  /** 1 가벼웠어요 · 2 적당했어요 · 3 힘들었어요 */
  hard: 1 | 2 | 3;
  /** 선생님 말씀(선택) */
  memo?: string;
}

export interface LoggedExercise {
  id: string;
  /** 완료한 세트 수 */
  sets: number;
  /** Σ(무게 × 반복) — 맨몸/시간 종목은 0 */
  volume: number;
  /** 완료 세트별 수치 — 다음 세션에서 "지난 기록"으로 보여준다 */
  detail?: SetDetail[];
  /** 그날의 최고 세트 (추정 1RM 기준) */
  best?: SetDetail;
  /** 유산소 기록에만 — 기구에 넣은 값 · 힘들었는지(utils/cardioFit.ts) */
  cardio?: CardioDone;
  /** PT 기록의 첫 칸(id 'pt')에만 — 부위 · 세기 · 메모(utils/pt.ts) */
  pt?: PtInfo;
}

export interface WorkoutLog {
  id?: string;
  userId: string;
  /** YYYY-MM-DD (로컬 기준) */
  date: string;
  dayIdx: number;
  dayName: string;
  exercises: LoggedExercise[];
  totalSets: number;
  totalVolume: number;
  durationSec: number;
  createdAt: string;
  /** 우리 앱에서 운동하며 남긴 기록이 아닌 것(2027-01-02) — import: 다른 앱에서 가져옴 · manual: 지난 운동을 직접 적음. 이것만 고치고 지울 수 있다 */
  src?: 'import' | 'manual';
  /** 함께 가져온 묶음 — 통째로 되돌릴 때 쓴다 */
  imp?: string;
}

/** 운동 완료 직후 보여줄 요약 */
export interface SessionSummary {
  dayName: string;
  totalSets: number;
  totalVolume: number;
  durationSec: number;
  exercises: LoggedExercise[];
  /** 개인 기록을 갱신한 종목 id 목록 */
  prIds: string[];
  saved: boolean;
  /** 끝난 시각(로그 createdAt) — 건강 앱에서 운동 중 심박을 찾을 때 */
  endedAt?: string;
  /** 이어서 하고 다시 끝낸 시각 — 심박을 찾을 때만(endedAt 은 기록의 이름표라 처음 끝낸 때다) */
  heartEnd?: string;
  /** 기록이 들어간 날(시작한 날) — 자정을 넘겨 끝내면 오늘과 다르다 */
  date?: string;
  /** 어느 날 루틴이었나 — 그날의 유산소를 이어서 권한다. 한 번만 하기(−1) · 옛 저장본에는 없을 수 있다 */
  dayIdx?: number;
  /** 계획에 남기고 끝낸 세트 수(12/26) : 별점을 부탁할 때를 고르는 데만 쓴다(utils/rateMoment.ts) */
  left?: number;
}

// ─── Weight ────────────────────────────────────────────────────────────────
/** 먹은 것 한 항목(사진으로 기록 — 숫자는 서버 표가 정한 것, functions/src/photoMeal.ts) */
export interface MealEntryItem {
  n: string;
  q: number;
  u: string;
  kcal: number;
  p: number;
  /** 단위 1 당 kcal · 단백질 — 양을 고치면 다시 곱한다 */
  k1: number;
  p1: number;
  /** 표에 없어 AI 어림값을 쓴 항목 */
  approx?: boolean;
  sure?: 'high' | 'mid' | 'low';
  /** 단위 1 당 나머지 성분(탄수화물 c · 지방 f · 당류 su · 나트륨 na …, 12/23) — 공식 자료에 있는 것만. 열쇠는 utils/mealNut NUT_KEYS */
  x?: Partial<Record<string, number>>;
  /** x 중 공식 값이 아니라 어림한 성분의 열쇠들(12/24) */
  xe?: string[];
  /** 이 음식을 셀 수 있는 단위마다의 무게(g · ml, 12/25) — 조각 ↔ 마리 ↔ g 로 바꿔 적는다(utils/mealUnit) */
  us?: Record<string, number>;
  /** 서버가 붙이는 표시 — 저장하지 않는다(mealService cleanItems 가 뗀다). miss: 표에 없어 0kcal 로 돌려준 줄 */
  miss?: boolean;
  /** kept: 이름을 고쳤는데 표에 없어 옛 값을 그대로 둔 줄 */
  kept?: boolean;
}

/** 먹은 것 기록(meals, 12/15) — 사진은 저장하지 않는다 */
export interface MealRecord {
  id?: string;
  userId: string;
  date: string;
  createdAt: string;
  /** 끼니 — 아침 · 점심 · 저녁 · 간식 */
  t: string;
  items: MealEntryItem[];
  kcal: number;
  p: number;
  /** 사진으로 양을 어림한 범위 */
  lo?: number;
  hi?: number;
  src: 'photo' | 'manual';
}

export interface WeightRecord {
  id?: string;
  userId: string;
  date: string;
  kg: number;
  createdAt?: string;
  /** 'profile' = 온보딩 · 내 정보에서 체중을 새로 넣은 기록 — 추세는 이 기록부터 다시 잰다(12/1)
   *  'health' = 건강 앱(Apple 건강 · Health Connect)에서 가져온 기록(12/14, createdAt = 잰 시각)
   *  'import' = 다른 앱에서 옮겨 온 기록(2027-01-02) */
  src?: 'profile' | 'health' | 'import';
  /** 함께 가져온 묶음 — 통째로 되돌릴 때 쓴다(WorkoutLog.imp 와 같은 표) */
  imp?: string;
}

// ─── Diet ──────────────────────────────────────────────────────────────────
export interface MealItem {
  t: string;
  m: string;
  k: string;
}

export interface DietPlan {
  meals: MealItem[];
  tip: string;
  src?: 'AI' | 'LOCAL';
  /** 생성 시점 — 오래된 식단인지 표시하는 데 사용 */
  createdAt?: string;
  /** 짤 때 고른 음식 취향 — 내 정보에서 취향을 바꿔도 '무엇을 기준으로 짠 식단인지'는 그대로다(12/28) */
  food?: UserProfile['food'];
  /** 내 변화 프로젝트 식단 — 서버가 지금 단계로 정한 하루 목표(엔진 값). 끼니별 k 도 서버가 쓴다 */
  target?: { kcal: number; protein: number; carb: number; fat: number; phase: Phase };
}

// ─── Body Stats (computed) ────────────────────────────────────────────────
export interface BodyStats {
  bmi: string;
  bodyType: string;
  tdee: number;
  /** TDEE 계산에 쓴 활동계수 (주 운동 일수 기준) */
  activityFactor: number;
  kcal: number;
  tagline: string;
  /** 저체중(BMI 18.5 미만)인데 감량을 골랐다 — 목표는 고른 대로 내고, 화면이 권하지 않는다는 말을 띄운다(12/25) */
  thinCut?: boolean;
  protein: number;
  fat: number;
  carb: number;
  /** 실제 계산에 사용한 체중 */
  weightUsed: number;
  /** trend = 최근 체중 기록의 추세값, profile = 저장된 기준 체중, project = 프로젝트 이번 달 예상 체중(서버 식단과 같은 값) */
  weightSrc: 'trend' | 'profile' | 'project';
  /**
   * 하루 목표를 직접 정하는 화면(app/kcal.tsx)이 쓰는 것 — auto 는 앱 계산, own 이면 kcal 이 회원이 정한 숫자,
   * min · max 는 정할 수 있는 폭, at 은 정할 때 같이 적는 '방식:단계'(utils/ownKcal.ts)
   */
  kcalSet: { auto: number; own: boolean; min: number; max: number; careful: boolean; at: string; ctx: NutritionCtx; phase: Phase };
}

// ─── Report ────────────────────────────────────────────────────────────────
export type PartVolume = Record<Part, number>;

// ─── 내 변화 프로젝트 (체형 예측) ─────────────────────────────────────────────
// 숫자는 전부 결정론적 엔진(src/utils/bodyComp.ts · projection.ts · bodyAnalysis.ts)이 계산한다.
// AI 는 이 숫자를 받아 루틴·식단·설명 글로 바꾸기만 한다.

/** 결제 전 분석 결과를 보고 고른 것 */
export type AnalysisDecision = 'pending' | 'started' | 'declined';

/** 저장용 프로젝트 — 트랙은 빼고(같은 입력으로 다시 계산된다) */
export type StoredProject = Omit<Project, 'track'> & Partial<Pick<CardProject, 'strategy' | 'fit' | 'how' | 'cutMonths' | 'keepMonths' | 'gainMonths' | 'firstMonthKg' | 'totalKg'>>;

/** bodyAnalyses/{id} — 온보딩 O6 결과. 재분석할 때마다 새 문서. 본인이 쓴다 */
export interface BodyAnalysis {
  id: string;
  userId: string;
  createdAt: string;
  engineVersion: string;
  input: AnalysisInput;
  comp: BodyComp;
  coord: Coord;
  cell: string;
  goal: AnalysisGoal;
  gap: AnalysisGap;
  order: string;
  /** 0~24개월 */
  track: MonthPoint[];
  reachedAt: number | null;
  projects: StoredProject[];
  decision: AnalysisDecision;
  /** 기기에만 — 서버 저장이 아직 안 됐다 (재시도 대상) */
  pending?: boolean;
}

export type ProjectStatus = 'active' | 'paused' | 'done' | 'abandoned';

/** bodyProjects/{id} — 결제 후 시작된 프로젝트. 서버(projectStart)만 만들고 바꾼다 */
export interface BodyProject {
  id: string;
  userId: string;
  analysisId: string;
  /** 분석의 p1 · p2 */
  projectRefId: string;
  status: ProjectStatus;
  startedAt: string;
  name: string;
  months: number;
  kind: Project['kind'];
  goal: AnalysisGoal;
  /** 시작 체성분 */
  baseline: BodyComp;
  input: AnalysisInput;
  /** 예측 트랙 — trackOffset 개월째부터의 값 (재계산하면 바뀐다) */
  track: MonthPoint[];
  trackOffset: number;
  trackHistory: { at: string; offset: number; track: MonthPoint[] }[];
  end: StoredProject['end'];
  phases: PhaseSpan[];
  nutrition: Nutrition;
  lastCheckinId?: string | null;
  /** 마지막 체크인이 몇 개월째였나 — 서버만 적는다(reach.ts heldMonth) */
  lastCheckMonth?: number | null;
  /** 체크인에서 목표 몸에 닿았다고 판정된 때 — 서버(judgeCheckin)만 적고, 다음 체크인에서 못 미치면 비운다. 식단이 '고정' 칼로리로 바뀌는 기준(reach.ts nutritionPoint, 12/24) */
  reachedAt?: string | null;
  /** 감량 → 고정 → 린매스업 계획에서 감량 목표에 닿은 때 — 서버만 적는다. 그날부터 고정할 몸을 지키는 칼로리(reach.ts cutDone, 12/25) */
  cutDoneAt?: string | null;
  engineVersion: string;
  /** 카드 방식(2.0) — 하루 칼로리의 속도(감량 1% · 0.5%, 증량 +300 · +500). 옛 프로젝트는 없다 */
  strategy?: Strategy;
}

export type CheckinStatus = 'ahead' | 'on' | 'behind';

/** checkins/{id} — 4주마다. 본인이 쓰고, 상태 판정은 서버(aiReport)가 다시 한다 */
export interface Checkin {
  id: string;
  userId: string;
  projectId: string;
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
  /** 프로젝트 시작 후 몇 개월째 체크인인지 (1, 2, …) */
  monthIndex: number;
  weightKg: number;
  waistCm?: number;
  inbody?: InbodyInput;
  comp: BodyComp;
  coord: Coord;
  cell: string;
  expectedProgressPct: number;
  measuredProgressPct: number;
  status: CheckinStatus;
  reportId?: string | null;
}

/** AI 월간 리포트 — functions 에서 형식 검증, 실패 시 1회 재시도 후 템플릿 */
export interface BodyReportBody {
  headline: string;
  wins: string[];
  adjust: string[];
  nextFocus: string;
  planChange: 'none' | 'suggest';
}

/**
 * 서버(aiReport)가 다시 판정한 값. 체크인 문서는 본인이 고칠 수 있으므로
 * 다음 체크인의 "직전 값"(체성분 · 연속 뒤처짐)은 이쪽을 읽는다.
 */
export interface CheckinJudgement {
  status: CheckinStatus;
  expectedProgressPct: number;
  measuredProgressPct: number;
  comp: BodyComp;
  coord: Coord;
  cell: string;
  weightKg: number;
  /** 직전 판정의 체중(첫 체크인이면 시작 체중) */
  prevWeightKg: number;
  monthIndex: number;
  /** 이 체크인에서 완료 예상을 다시 계산했다 */
  recalculated: { delayMonths: number; months: number } | null;
  /** 너무 빠른 감량이었다(12/21 — 이 판정이 든 서버부터. 예전 리포트에는 없다) */
  tooFast?: boolean;
}

/** bodyReports/{checkinId}_r — 서버만 쓴다 */
export interface BodyReport {
  id: string;
  userId: string;
  projectId: string;
  checkinId: string;
  createdAt: string;
  /** AI 모델명, 템플릿이면 'template' */
  model: string;
  report: BodyReportBody;
  /** AI 실패 · 한도 초과로 템플릿 문구 (다시 요청하면 AI 를 다시 시도한다) */
  fallback?: boolean;
  judged?: CheckinJudgement;
}

/** aiReport 응답 — 서버가 다시 판정한 상태와 재계산 결과 */
export interface CheckinResult {
  report: BodyReportBody;
  reportId: string;
  status: CheckinStatus;
  expectedProgressPct: number;
  measuredProgressPct: number;
  /** 두 번 연속 뒤처져 완료 예상을 다시 계산했다 — 몇 개월 늦어졌는지 */
  recalculated?: { delayMonths: number; months: number } | null;
  fallback?: boolean;
  /**
   * 서버가 '너무 빠른 감량'으로 봤다(12/21 대표 결정). undefined = 이 판정이 없는 예전 서버 —
   * 그때는 앱이 같은 엔진 함수(lossPace)로 직접 보고, 서버 리포트 글(칭찬일 수 있다) 대신 앱의 안내를 보인다.
   */
  tooFast?: boolean;
}
