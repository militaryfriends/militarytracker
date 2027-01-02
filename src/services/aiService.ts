/**
 * AI 기능은 전부 Cloud Functions(asia-northeast3) 프록시를 통해 호출한다.
 * 앱 번들에는 Anthropic API 키가 들어가지 않는다.
 * 함수가 아직 배포되지 않았거나 호출에 실패하면 로컬 폴백으로 조용히 전환된다.
 */
import { coachTone } from '../stores/coachTone';
import { useAppStore } from '../stores/appStore';
import { httpsCallable, FunctionsError } from 'firebase/functions';
import { auth, functions } from './firebase';
import { askAiConsent } from './aiConsent';
import { dietDays, loadDietPref } from './coachDiet';
import { editOf, type CoachEdit, type EditDone } from '../utils/coachEdit';
import type { WeekVolume } from '../utils/volume';
import { BodyProject, BodyReportBody, CheckinResult, DietPlan, Plan, UserProfile } from '../types';
import { buildLocalPlan, conformToTemplates, planFromAI, templateSlots } from '../utils/planner';
import { gearFor } from '../data/equipment';
import { MEAL_SPLIT } from '../data/basicMenus';
import { calcBodyStats, effectiveWeight, FOOD_LABEL, goalLabel } from '../utils/body';
import type { BodyStats } from '../types';
import { exById, PART_LABEL } from '../data/exercises';
import { dropFromMenu } from '../utils/allergy';
import { avoidOf } from '../utils/myPlan';
import { messDiet } from '../utils/messPlan';
import { localDate } from './workoutService';
import { t as tx, getLang, isKoreaMarket } from '../i18n';
import { askAgain, callText, callWhy, type CallWhy } from '../utils/callError';
import type { CoachToday } from '../utils/coachToday';
import type { CoachMoved, CoachChange, CoachWant } from '../utils/coachEx';

/** 못 먹는 음식이 없는 첫 후보 — 다 걸리면 첫 후보에서 걸리는 항목만 뺀다 */
function pickMenu(cands: string[], re: RegExp | null): string {
  const ok = cands.find((m) => !re || !re.test(m));
  if (ok) return ok;
  return dropFromMenu(cands[0], re) || '밥 + 채소 반찬 + 못 먹는 음식이 아닌 단백질 반찬';
}

/**
 * 연결 실패 때의 예시 식단 — 끼니별 숫자는 내 하루 목표(엔진 값)를 나눈 것(10/31 피드백 "숫자는 한 곳에서만":
 * 예전엔 목표와 상관없이 늘 1,950kcal 였다). 메뉴는 예시라 양은 목표에 맞춰 조절하라고 쓴다.
 * 숫자 앞말은 '목표'다(12/28): '약 700kcal'라고 적힌 끼니를 '이대로 먹었어요'로 담으면 적힌 양대로 510kcal 가 기록돼 앱이 틀린 것처럼 보였다.
 */
export function fallbackDiet(
  kcal?: number, protein?: number, why: 'offline' | 'noConsent' = 'offline',
  who?: { allergy?: string; food?: UserProfile['food'] },
): DietPlan {
  const re = avoidOf(who?.allergy);
  // 왜 예시 메뉴인지 사실대로 — AI 동의를 안 한 사람에게도 '연결에 실패해'라고 나왔다(11/27 화면 점검)
  const lead = why === 'noConsent'
    ? 'AI 데이터 전송에 동의하지 않아 기본 예시 메뉴를 보여 드려요.'
    : '연결에 실패해 예시 메뉴를 보여 드려요.';
  const tail = why === 'noConsent'
    ? '내 몸 › 설정에서 동의하면 조건에 맞게 새로 구성해요.'
    : '다시 시도하면 조건에 맞게 새로 구성합니다.';
  return {
    meals: MEAL_SPLIT.map(({ t, r, cv, m: list, g, gcv }) => ({
      t,
      m: isKoreaMarket()
        ? pickMenu(who?.food === 'convenience' ? [...cv, ...list] : [...list, ...cv], re)
        : pickMenu(who?.food === 'convenience' ? [...gcv, ...g] : [...g, ...gcv], re),
      k: kcal && protein ? tx('목표 {v}kcal · 단백질 {v2}g', { v: Math.round((kcal * r) / 10) * 10, v2: Math.round(protein * r) }) : '',
    })),
    tip: tx('{lead} 끼니별 숫자는 내 하루 목표를 나눈 값이라, 양을 그만큼 맞춰 드세요. {tail}', { lead, tail }),
    src: 'LOCAL',
  };
}
export const FALLBACK_DIET: DietPlan = fallbackDiet();

/** AI 데이터 전송에 동의하지 않음 — 코치는 이 경우 안내 문장을 보여 준다 */
export class AiConsentDeclined extends Error {}

/**
 * 답을 받지 못함. why 는 화면 문구를 고르는 데만 쓴다(12/21 코치 흐름 S3 — 늘 '서버에 연결하지 못했어요' 였다):
 *  offline = 기기가 서버에 닿지 못함 · timeout = 기다리다 끊음 · busy = 사람이 몰림(1/1) · server = 서버가 실패 · 빈 답을 돌려줌
 */
export type AiFailWhy = CallWhy;
export class AIUnavailable extends Error {
  readonly why: AiFailWhy;
  constructor(message?: string, why: AiFailWhy = 'server') {
    super(message);
    this.why = why;
  }
}

/** 실패한 콜러블이 어느 쪽인가 — SDK 는 fetch 자체가 실패하면 code 'internal' · message 'internal' 을 준다(서버가 던진 internal 은 서버 문구) */
function failWhy(e: unknown): AiFailWhy {
  const why = callWhy(e);
  if (why === 'timeout') return why;
  const offlineWeb = typeof navigator !== 'undefined' && (navigator as { onLine?: boolean }).onLine === false;
  if (offlineWeb) return 'offline';
  // 서버까지는 갔는데 AI 쪽이 붐벼 답을 못 받은 것도 '몰림'이다(서버 문구의 번호)
  return why === 'server' && /AI 응답 실패 \((429|529)\)/.test((e as FunctionsError)?.message ?? '') ? 'busy' : why;
}

/** 코치 요청 id(12/21) — 질문마다 새로, '다시 보내기'는 실패한 그 id 를 다시 쓴다. 서버가 같은 id 면 한도를 쓰지 않고 저장된 답을 준다 */
export const newCoachReqId = (): string =>
  `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/**
 * 서버가 구독을 요구했다. 화면 게이트를 우회했거나 대기 중에 구독이 끝난 경우.
 * 조용히 로컬 폴백으로 넘기지 않고 구독 안내를 띄우기 위해 따로 구분한다.
 */
export class SubscriptionRequired extends Error {
  readonly feature: string;
  constructor(message: string, feature: string) {
    super(message);
    this.feature = feature;
  }
}

function asSubRequired(e: unknown): SubscriptionRequired | null {
  const err = e as FunctionsError;
  if (err?.code !== 'functions/permission-denied') return null;
  const d = err.details as { reason?: string; feature?: string } | undefined;
  if (d?.reason !== 'subscription_required') return null;
  return new SubscriptionRequired(err.message || '구독이 필요합니다.', d.feature ?? '');
}

/** 한도 종류 — functions/src/quota.ts 의 QuotaKind 와 같은 값 */
export type QuotaKind = 'coach' | 'plan' | 'diet' | 'report' | 'photo';

/** AI 사용 한도를 다 썼다 — 코치·플랜·식단(하루), 체크인 리포트(월). kind 로 구분한다 */
export class QuotaExceeded extends Error {
  readonly limit: number;
  readonly kind: QuotaKind;
  constructor(message: string, limit: number, kind: QuotaKind) {
    super(message);
    this.limit = limit;
    this.kind = kind;
  }
}
/** 하위 호환 — 코치 화면이 이 이름으로 판별한다 */
export const CoachQuotaExceeded = QuotaExceeded;
export type CoachQuotaExceeded = QuotaExceeded;

function asQuotaExceeded(e: unknown): QuotaExceeded | null {
  const err = e as FunctionsError;
  if (err?.code !== 'functions/resource-exhausted') return null;
  const d = err.details as { reason?: string; limit?: number } | undefined;
  const kind: QuotaKind | null = d?.reason === 'coach_quota_exceeded' ? 'coach'
    : d?.reason === 'plan_quota_exceeded' ? 'plan'
    : d?.reason === 'diet_quota_exceeded' ? 'diet'
    : d?.reason === 'report_quota_exceeded' ? 'report'
    : d?.reason === 'photo_quota_exceeded' ? 'photo' : null;
  if (!kind) return null;
  return new QuotaExceeded(err.message || 'AI 사용 한도를 모두 사용했습니다.', Number(d?.limit) || 0, kind);
}

/** 콜러블 대기 상한 — 서버는 55초에 끊는다. 기본 70초를 기다리게 두면 화면이 그만큼 잠긴다 */
const CALL_TIMEOUT_MS = 40_000;
/**
 * 체크인 리포트는 형식이 틀리면 서버가 AI 를 한 번 더 부른다. 그 사이에 끊어도 서버는 결과를 저장하고,
 * 다시 요청하면 한도를 쓰지 않고 저장된 리포트를 돌려준다.
 */
const REPORT_TIMEOUT_MS = 90_000;
/**
 * 코치는 서버 함수 한도(60초)보다 오래 기다린다 — 40초에 포기하면 서버는 답을 만들고 횟수를 깎는데 앱은 실패로 보여
 * '다시 보내기'에서 또 깎였다(12/21 코치 검수 S1-1). 서버는 45초 마감 · 요청 id(reqId)로 같은 질문을 다시 깎지 않는다(aiCoach 배포 뒤).
 */
const COACH_TIMEOUT_MS = 65_000;

/**
 * 폴백이 없는 콜러블(프로젝트 시작 · 체크인 리포트)의 실패를 화면에 보여 줄 문장으로.
 * 서버가 직접 던진 사유(없음 · 권한 · 입력 · 상태)는 서버 문구가 한국어라 그대로 쓰고,
 * 연결 · 내부 오류는 SDK 문구(영어)라 대신 안내한다.
 */
function callFailure(e: unknown, fallback: string): Error {
  const err = e as FunctionsError;
  const own = [
    'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument',
    'functions/failed-precondition',
  ];
  if (own.includes(err?.code ?? '') && err.message) return new Error(err.message);
  if (!isUnavailable(e)) console.warn('[ai]', e);
  // 붐빔 · 인터넷 문제는 그렇다고 말한다(1/1). 서버 내부 오류의 글은 회원이 볼 말이 아니라 쓰지 않는다
  return new Error(callWhy(e) === 'server' ? fallback : callText(e, fallback));
}

function isUnavailable(e: unknown): boolean {
  const code = (e as FunctionsError)?.code ?? '';
  return (
    code === 'functions/not-found' ||
    code === 'functions/unavailable' ||
    code === 'functions/internal' ||
    code === 'functions/failed-precondition'
  );
}

/**
 * AI 가 선택할 수 있는 종목 — 지금 보내는 칸(templateSlots)의 후보 그대로. 서버는 이 목록에 없는 id 를 칸에서 지운다:
 * 예전에는 템플릿의 원래 종목만 적어, 작은 헬스장의 대신할 종목이 다 지워지고 AI 가 고를 것이 없었다(1/2).
 */
function buildCatalog(slots: ReturnType<typeof templateSlots>): string {
  return [...new Set(slots.flatMap((d) => d.slots.flat()))]
    .map((id) => exById(id))
    .filter((e): e is NonNullable<typeof e> => !!e)
    .map((e) => `${e.id}|${e.n}|${PART_LABEL[e.part]}|lv${e.lv}`)
    .join('\n');
}

// ─── 플랜 ──────────────────────────────────────────────────────────────────
export interface PlanResult {
  plan: Plan;
  /** AI 가 아니라 로컬 구성으로 대체됐는지 — 호출자가 사용자에게 알린다 */
  fallback: boolean;
  /** 폴백 사유(표시용) */
  reason?: string;
}

/**
 * AI 플랜. 실패하면 로컬 구성으로 대체하되 그 사실을 돌려준다 —
 * 온보딩·플랜 화면이 "AI 플랜" 이라고 잘못 안내하지 않도록.
 * 구독 없음(SubscriptionRequired)·한도 초과(QuotaExceeded)는 폴백하지 않고 던진다.
 */
export async function generatePlan(p: UserProfile, opts?: { projectId?: string }): Promise<PlanResult> {
  if (!(await askAiConsent())) {
    return { plan: buildLocalPlan(p), fallback: true, reason: 'AI 데이터 전송에 동의하지 않아 기본 구성으로 만들었습니다.' };
  }
  try {
    const call = httpsCallable(functions, 'aiPlan', { timeout: CALL_TIMEOUT_MS });
    // 데이 · 슬롯 구조(정석 템플릿, 가진 기구로 채운 것) — AI 는 슬롯 안에서만 고른다
    const slots = templateSlots(p);
    const gear = gearFor(p);
    // projectId 가 있으면 서버가 프로젝트에 저장된 입력 · 단계로 프롬프트를 만든다(프로필 숫자는 안 쓴다)
    const res = await askAgain(() => call({
      // 체중은 식단 · 내 몸과 같은 최근 체중으로(12/29). 프로필의 체중은 처음 적은 값에 머물 수 있다
      profile: { ...p, weight: String(effectiveWeight(p, useAppStore.getState().weights)?.kg ?? p.weight) },
      catalog: buildCatalog(slots),
      slots,
      focus: p.focus ?? [],
      // 있는 기구(작은 헬스장 · 홈트) — 고른 이유를 그 기구에 맞게 쓰게 한다
      ...(gear ? { gear } : {}),
      ...(opts?.projectId ? { projectId: opts.projectId } : {}),
      // 답 언어(2026-12-05 다국어) — 서버가 글만 그 언어로 쓴다
      lang: getLang(),
    }));
    const plan = planFromAI(res.data, p);
    if (plan) return { plan: conformToTemplates(plan, p), fallback: false };
    return { plan: buildLocalPlan(p), fallback: true, reason: 'AI 응답을 해석하지 못했습니다.' };
  } catch (e) {
    const need = asSubRequired(e);
    if (need) throw need;
    const over = asQuotaExceeded(e);
    if (over) throw over;
    if (!isUnavailable(e)) console.warn('[aiPlan]', e);
    return { plan: buildLocalPlan(p), fallback: true, reason: 'AI 연결에 실패했습니다.' };
  }
}

// ─── 식단 ──────────────────────────────────────────────────────────────────
/**
 * opts.projectId 가 있으면 내 변화 프로젝트 식단 — 칼로리 · 단백질 · 끼니별 표기는 서버가 지금 단계로 정하고
 * (클라이언트 수치는 보내지 않는다), 결과의 target 에 그 하루 목표가 실린다.
 */
export async function generateDiet(
  p: UserProfile, stats?: BodyStats, opts?: { projectId?: string },
): Promise<DietPlan> {
  const projectId = opts?.projectId;
  // 부대 급식 — 메뉴를 고를 수 없으니 AI 가 짤 것이 없다. 양과 PX 만 정한다(1/2, utils/messPlan.ts)
  if (p.food === 'mess') {
    const s = useAppStore.getState();
    const day = stats ?? calcBodyStats(p, s.weights, s.project);
    if (day) return { ...messDiet(day.kcal, day.protein, avoidOf(p.allergy)), createdAt: new Date().toISOString() };
  }
  // 호출 측에서 추세 체중이 반영된 stats 를 넘기면 그대로 쓴다
  const st = projectId ? null : stats ?? calcBodyStats(p);
  // 실패 때 보여 줄 예시도 같은 하루 목표로(프로젝트면 호출 측 stats 가 프로젝트 단계 값)
  const target = stats ?? st;
  const who = { allergy: p.allergy, food: p.food };
  // 무엇을 기준으로 짠 식단인지 — 프로젝트 식단도 지금의 취향으로 짠다(1/2: 전역하거나 입대하면 시작할 때의 취향이 맞지 않는다)
  const food = p.food;
  if (!projectId && !st) return fallbackDiet(undefined, undefined, 'offline', who);
  if (!(await askAiConsent())) return fallbackDiet(target?.kcal, target?.protein, 'noConsent', who);
  try {
    const call = httpsCallable(functions, 'aiDiet', { timeout: CALL_TIMEOUT_MS });
    const res = await askAgain(() => call(
      st
        ? {
            bodyType: st.bodyType,
            goal: goalLabel(p, useAppStore.getState().project),
            kcal: st.kcal,
            protein: st.protein,
            carb: st.carb,
            fat: st.fat,
            foodEnv: FOOD_LABEL[p.food],
            allergy: p.allergy || '없음',
            lang: getLang(),
          }
        : { projectId, allergy: p.allergy || '없음', lang: getLang(), food: p.food, ...(p.ownKcal ? { ownKcal: p.ownKcal } : {}) },
    ));
    const j = normalizeDiet(res.data);
    if (j) return { ...j, src: 'AI', food, createdAt: new Date().toISOString() };
  } catch (e) {
    const need = asSubRequired(e);
    if (need) throw need;
    const over = asQuotaExceeded(e);
    if (over) throw over;
    if (!isUnavailable(e)) console.warn('[aiDiet]', e);
  }
  return fallbackDiet(target?.kcal, target?.protein, 'offline', who);
}

/**
 * 서버 응답을 화면이 안전하게 렌더할 수 있는 형태로 정리한다.
 * diet 는 persist 되므로 여기서 걸러내지 않으면 잘못된 응답이 재시작마다 크래시를 일으킨다.
 */
function normalizeDiet(raw: unknown): DietPlan | null {
  const d = (raw ?? {}) as Partial<DietPlan>;
  const meals = (Array.isArray(d.meals) ? d.meals : [])
    .filter((m) => !!m && typeof m === 'object')
    .slice(0, 8)
    .map((m) => ({
      t: String((m as { t?: unknown }).t ?? '').slice(0, 20),
      m: String((m as { m?: unknown }).m ?? '').slice(0, 300),
      k: String((m as { k?: unknown }).k ?? '').slice(0, 60),
    }))
    .filter((m) => m.t && m.m);
  if (!meals.length) return null;
  const target = normalizeTarget(raw);
  return { meals, tip: typeof d.tip === 'string' ? d.tip.slice(0, 200) : '', ...(target ? { target } : {}) };
}

/** 프로젝트 식단의 하루 목표 — 숫자가 하나라도 이상하면 없는 것으로 본다 */
function normalizeTarget(raw: unknown): DietPlan['target'] | null {
  const d = (raw ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const kcal = n(d.kcal);
  const protein = n(d.protein);
  const carb = n(d.carb);
  const fat = n(d.fat);
  const phase = d.phase === 'cut' || d.phase === 'gain' || d.phase === 'keep' ? d.phase : null;
  if (kcal === null || protein === null || carb === null || fat === null || !phase) return null;
  return { kcal, protein, carb, fat, phase };
}

// ─── 코치 ──────────────────────────────────────────────────────────────────
/** 코치 식단 카드 — kcal · 단백질은 서버가 식품표로 다시 계산한 값 (functions/src/coachMeal.ts) */
export interface CoachMealItem { n: string; q: number; u: string; kcal: number; p: number; approx?: boolean }
export interface CoachMeal {
  t: string;
  pct: number;
  items: CoachMealItem[];
  kcal: number;
  p: number;
  dayKcal?: number;
}

export interface CoachMessage {
  role: 'user' | 'assistant';
  content: string;
  meal?: CoachMeal | null;
  warning?: string | null;
  /** 동기부여 한 줄 — 카드들 아래 마지막 */
  cheer?: string | null;
  /** 다음 행동 한 가지 (서버 코치 2026-11-11~) */
  next?: string | null;
  /** 회원이 바란 것(새 서버 12/28~) — '다음 행동' 을 버튼으로 바꿀지 볼 때 쓴다(utils/coachEx.ts) */
  want?: CoachWant | null;
  /** 그때 코치가 따로 적어 준 바꿀 종목(새 서버 12/28~) — 버튼은 글보다 이것을 먼저 본다 */
  change?: CoachChange | null;
  /** 루틴을 이렇게 고치자는 것(1/3) — 답 아래에 바뀌는 줄과 [루틴에 반영하기](components/CoachEdit.tsx) */
  edit?: CoachEdit | null;
  /** 반영했으면 되돌릴 것 — 기기에만 둔다 */
  edited?: EditDone;
  /** 이번 답에서 코치가 새로 기억한 것(12/14 코치 메모) — 답 아래 작게 보인다 */
  remembered?: string[] | null;
  /** 내 질문의 요청 id(12/21) — 기기에만 둔다(서버로는 reqId 로 따로). 앱을 껐다 켠 뒤 '다시 보내기'도 같은 id */
  reqId?: string;
  /** 앱이 붙인 안내(한도 소진 · 동의 거절, 12/21) — AI 답이 아니다: 신고 버튼 없음 · 서버로 보내지 않음 */
  notice?: boolean;
  /** 이 식단을 [식단에 담기]로 기록했으면 그 기록의 createdAt(12/28) — 기기에만 둔다. 두 번 담기지 않게 */
  logged?: string;
  /** '다음 행동'을 버튼으로 루틴 · 하는 중인 운동에 반영했으면 무엇을 했는지(12/28, utils/coachEx.ts) — 기기에만 둔다 */
  moved?: CoachMoved;
  /** 어느 운동 중에 묻고 받은 말인가(그 운동의 시작 시각, 12/28) — 기기에만 둔다. 운동이 끝난 뒤 "마지막에 푸시업 추가" 가 루틴이나 다음 번 운동을 바꾸는 버튼이 되지 않게 */
  during?: number;
  /** 말한 시각(12/25) — 기기에만 둔다. 며칠 전에 한 "40분밖에 없어요"로 오늘 운동을 바꾸자고 하지 않게 */
  at?: number;
}

/** 남은 코치 대화 횟수 — 서버가 계산해서 내려 준다 (앱은 표시만) */
export interface CoachQuota {
  used: number;
  limit: number;
  remaining: number;
  unlimited?: boolean;
}

export interface CoachReply {
  reply: string;
  meal?: CoachMeal | null;
  warning?: string | null;
  cheer?: string | null;
  next?: string | null;
  want?: CoachWant | null;
  change?: CoachChange | null;
  quota?: CoachQuota;
  remembered?: string[] | null;
  /** 이 답 아래에서 '식단 기록도 볼까요?'를 물어볼 때다(12/25, services/coachDiet) */
  dietAsk?: boolean;
  /** 루틴을 이렇게 고치자는 것(1/3) */
  edit?: CoachEdit | null;
}

const WANTS: readonly CoachWant[] = ['body', 'today', 'plan', 'none'];
const changeIn = (x: unknown): CoachChange | null => {
  const c = x as Partial<Record<'day' | 'out' | 'in', unknown>> | null | undefined;
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const into = s(c?.in);
  return into ? { day: s(c!.day), out: s(c!.out), in: into } : null;
};
const fmtQ = (i: CoachMealItem) => `${i.n} ${i.q}${i.u}`;

/** 서버로 보내는 대화 — 카드 내용은 글로 붙여 코치가 앞서 제안한 식단을 기억하게 한다 */
const toWire = (m: CoachMessage) => ({
  role: m.role,
  // 며칠에 걸친 대화다 — 서버가 날이 바뀐 말 앞에 날짜를 붙여 '오늘' 이 섞이지 않게 한다(1/3)
  ...(m.at ? { on: localDate(new Date(m.at)) } : {}),
  content: [
    m.content,
    m.meal ? tx('[제안한 {t}: {join} · {n}kcal]', { t: m.meal.t, join: m.meal.items.map(fmtQ).join(', '), n: m.meal.kcal }) : '',
    m.warning ? tx('[경고: {warning}]', { warning: m.warning }) : '',
    m.next ? tx('[다음 행동으로 제안: {next}]', { next: m.next }) : '',
    m.edit ? `[루틴에 반영하자고 한 것${m.edited ? '(회원이 눌러 반영함)' : '(아직 누르지 않음)'}: ${m.edit.kind === 'build' ? `${m.edit.days ?? ''}일 루틴으로 새로 짜기` : m.edit.rows.slice(0, 12).map((r) => [r.day, r.ex, r.to ? `→ ${r.to}` : '', r.sets ? `${r.sets}세트` : '', r.kg ? `${r.kg}kg` : '', r.op === 'drop' ? '빼기' : ''].filter(Boolean).join(' ')).join(', ')}]` : '', // i18n-skip — 서버로만 간다
  ].filter(Boolean).join('\n'),
});

/** 서버로 보내는 대화 수(1/3) — 방금까지의 것은 다, 그보다 앞은 서버가 이번 질문과 이어지는 것만 고른다(functions/src/coach/talk.ts). 화면에 남기는 수(appStore.CHAT_KEEP)와 같다 */
export const CHAT_SEND = 100;
export async function askCoach(
  messages: CoachMessage[],
  context: string,
  dayKcal?: number,
  /** 최근 운동 종목 id → 이름 — 서버의 기록 갱신 신호 이름표 */
  exNames?: Record<string, string>,
  /** 요청 id — 같은 id 를 다시 보내면 서버가 저장된 답을 준다(한도 안 씀). 옛 서버는 무시한다 */
  reqId?: string,
  /** 하루 단백질 목표(엔진 값) — 식단 기록을 견줄 때 쓴다 */
  dayProtein?: number,
  /** 오늘 할 종목 · 휴식 · 남은 시간(utils/coachToday.ts) — 코치 답이 앱과 어긋나지 않게. 옛 서버는 무시한다 */
  today?: CoachToday,
  /** 이 말에서 앱이 알아듣고 말풍선 아래 담기 버튼을 띄운 것의 종류(12/29, utils/coachBook) — 내용은 넣지 않는다. 옛 서버는 무시한다 */
  heard: readonly string[] = [],
  /** 부위별 일주일 세트와 이 회원의 목표(utils/volume.weekVolume, 1/3). 옛 서버는 무시한다 */
  volume: readonly WeekVolume[] = [],
): Promise<CoachReply> {
  if (!(await askAiConsent(true))) throw new AiConsentDeclined();
  const pref = await loadDietPref(auth.currentUser?.uid);
  try {
    const call = httpsCallable(functions, 'aiCoach', { timeout: COACH_TIMEOUT_MS });
    // 앱이 붙인 안내 말풍선은 코치가 한 말이 아니다 — 보내지 않는다
    const wire = messages.filter((m) => !m.notice).slice(-CHAT_SEND).map(toWire);
    // 지금 시각과 오늘 날짜(기기 달력) — "지금 뭐 먹어야 해?" 에 끼니를 맞추고, 해외에서도 '오늘' 기록이 하루 어긋나지 않게(12/25)
    const now = new Date();
    const clock = { d: localDate(now), h: now.getHours(), m: now.getMinutes() };
    const res = await askAgain(() => call({ messages: wire, clock, context, dayKcal, dayProtein, diet: pref === 'yes' ? true : pref === 'no' ? false : 'ask', exNames, lang: getLang(), tone: coachTone(), ...(reqId ? { reqId } : {}), ...(today ? { today } : {}), heard, edit: true, volume, ...(pref === 'yes' ? { mealDays: dietDays(auth.currentUser?.uid) } : {}) }));
    const d = res.data as CoachReply;
    const remembered = Array.isArray(d?.remembered) ? d.remembered.filter((x): x is string => typeof x === 'string').slice(0, 3) : null;
    if (d?.reply) return { reply: d.reply, meal: d.meal ?? null, warning: d.warning ?? null, cheer: d.cheer ?? null, next: d.next ?? null, want: WANTS.find((x) => x === d.want) ?? null, change: changeIn(d.change), edit: editOf(d.edit), quota: d.quota, remembered, dietAsk: d.dietAsk === true && pref === null };
    throw new AIUnavailable(undefined, 'server');
  } catch (e) {
    if (e instanceof AIUnavailable) throw e;
    const need = asSubRequired(e);
    if (need) throw need;
    const over = asQuotaExceeded(e);
    if (over) throw over;
    if (!isUnavailable(e)) console.warn('[aiCoach]', e);
    throw new AIUnavailable('코치 연결에 실패했습니다. 잠시 후 다시 시도해주세요.', failWhy(e));
  }
}

// ─── 내 변화 프로젝트 ──────────────────────────────────────────────────────
/**
 * 결제 후 프로젝트 시작. 서버가 분석 문서의 원본 입력으로 엔진을 다시 돌려 bodyProjects 를 만든다
 * (AI 호출 · 한도 없음). 같은 분석 · 같은 프로젝트로 다시 불러도 진행 중인 것 하나를 돌려준다.
 * 구독 없음은 SubscriptionRequired, 그 밖의 실패는 화면에 보여 줄 문장의 Error.
 */
export async function startProject(analysisId: string, projectId: string, target?: { kg?: number; months?: number }): Promise<BodyProject> {
  try {
    // 배포 이름 bodyProjectStart = 명세의 projectStart (functions/src/index.ts 주석)
    const call = httpsCallable(functions, 'bodyProjectStart', { timeout: CALL_TIMEOUT_MS });
    const res = await askAgain(() => call(target ? { analysisId, projectId, target } : { analysisId, projectId }));
    const d = res.data as BodyProject | null;
    if (!d || typeof d.id !== 'string' || !Array.isArray(d.track)) {
      throw new Error('프로젝트를 시작하지 못했습니다. 잠시 후 다시 시도해주세요.');
    }
    return d;
  } catch (e) {
    const need = asSubRequired(e);
    if (need) throw need;
    if (e instanceof Error && !(e as FunctionsError).code) throw e;
    throw callFailure(e, '프로젝트를 시작하지 못했습니다. 잠시 후 다시 시도해주세요.');
  }
}

/**
 * 서버가 '감량만'(감량 + 고정) 시작을 아는지(12/29) — 모르면 화면이 기간 고르기를 보이지 않는다.
 * 앱이 서버보다 먼저 나가도(테스터 채널이 늘 그렇다) 고른 기간과 다른 프로젝트가 만들어지지 않게. 옛 서버는 이 물음에 오류로 답한다.
 * 답을 받았으면 앱을 켜 둔 동안 다시 묻지 않고, 연결이 끊겨 못 받았으면 다음에 다시 묻는다.
 */
let cutOnlyKnown: boolean | null = null;
let cutOnlyAsk: Promise<boolean> | null = null;
export const cutOnlyNow = (): boolean => cutOnlyKnown === true;
export function cutOnlyReady(): Promise<boolean> {
  if (cutOnlyKnown !== null) return Promise.resolve(cutOnlyKnown);
  cutOnlyAsk ??= httpsCallable(functions, 'bodyProjectStart', { timeout: 15_000 })({ probe: true })
    .then((r) => { cutOnlyKnown = (r.data as { cutOnly?: unknown } | null)?.cutOnly === true; return cutOnlyKnown; })
    .catch((e) => {
      const code = String((e as FunctionsError)?.code ?? '');
      if (code.endsWith('invalid-argument') || code.endsWith('permission-denied')) cutOnlyKnown = false;
      return false;
    })
    .finally(() => { cutOnlyAsk = null; });
  return cutOnlyAsk;
}

/**
 * 체크인 판정 + 리포트. 체크인 문서를 먼저 저장한 뒤 그 id 로 부른다.
 * 상태 · 진행률 · 재계산은 서버가 다시 계산한 값이고, 한도 초과 · AI 실패면 템플릿 리포트(fallback)가 온다.
 * 같은 체크인으로 다시 부르면 저장된 결과를 돌려준다(템플릿이었으면 AI 를 다시 시도).
 */
export async function requestCheckinReport(checkinId: string): Promise<CheckinResult> {
  try {
    // 배포 이름 bodyCheckinReport = 명세의 aiReport
    // AI 전송에 동의하지 않으면 서버가 판정 · 재계산만 하고 템플릿 리포트를 준다(AI 호출 없음)
    const noAi = !(await askAiConsent());
    const call = httpsCallable(functions, 'bodyCheckinReport', { timeout: REPORT_TIMEOUT_MS });
    const res = await askAgain(() => call(noAi ? { checkinId, noAi: true, lang: getLang() } : { checkinId, lang: getLang() }));
    const r = normalizeCheckinResult(res.data);
    if (!r) throw new Error('리포트를 받지 못했습니다. 잠시 후 다시 시도해주세요.');
    return r;
  } catch (e) {
    const need = asSubRequired(e);
    if (need) throw need;
    const over = asQuotaExceeded(e);
    if (over) throw over;
    if (e instanceof Error && !(e as FunctionsError).code) throw e;
    throw callFailure(e, '리포트를 받지 못했습니다. 잠시 후 다시 시도해주세요.');
  }
}

function normalizeCheckinResult(raw: unknown): CheckinResult | null {
  const d = (raw ?? {}) as Partial<CheckinResult>;
  const r = (d.report ?? {}) as Partial<BodyReportBody>;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  if (d.status !== 'ahead' && d.status !== 'on' && d.status !== 'behind') return null;
  if (typeof d.reportId !== 'string' || typeof r.headline !== 'string') return null;
  const rc = d.recalculated;
  return {
    report: {
      headline: r.headline,
      wins: strs(r.wins),
      adjust: strs(r.adjust),
      nextFocus: typeof r.nextFocus === 'string' ? r.nextFocus : '',
      planChange: r.planChange === 'suggest' ? 'suggest' : 'none',
    },
    reportId: d.reportId,
    status: d.status,
    expectedProgressPct: Number(d.expectedProgressPct) || 0,
    measuredProgressPct: Number(d.measuredProgressPct) || 0,
    recalculated: rc && typeof rc.months === 'number' && typeof rc.delayMonths === 'number'
      ? { delayMonths: rc.delayMonths, months: rc.months }
      : null,
    fallback: d.fallback === true,
    ...(typeof d.tooFast === 'boolean' ? { tooFast: d.tooFast } : {}),
  };
}
