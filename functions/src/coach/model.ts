/**
 * 코치 모델별 요청 방식 — 서버(aiCoach)와 평가(scripts/coach-eval)가 같이 쓴다.
 *
 * Haiku 4.5: 답을 `{"next":"` 로 시작시킨다(assistant 프리필) — JSON 밖 글 · 울타리를 막는다.
 * Haiku 5.5 이후: 프리필을 400 으로 거절한다(마지막 턴이 assistant 면 안 됨). 대신 structured outputs(JSON 스키마)로
 *   형식을 강제하고, 기본으로 켜지는 adaptive thinking 은 끈다 — 생각 토큰이 max_tokens 를 다 먹으면 글 없이 끝나서(평가에서 확인).
 *   effort 는 'high' 이하에서만 thinking 을 끌 수 있다.
 */
import { PREFILL } from './prompt';

/** 회원이 바라는 것(12/28) — 앱은 'plan' 일 때만 루틴을 바꾸는 버튼을 띄운다(src/utils/coachEx.ts). 뜻은 prompt.ts <output> 의 want */
export const COACH_WANTS = ['body', 'today', 'plan', 'none'] as const;
export type CoachWant = (typeof COACH_WANTS)[number];

/**
 * 플랜에서 바꾸거나 넣을 종목(12/28) — 앱은 next 의 글을 풀어 읽는 대신 이 칸으로 버튼을 만든다. 글로만 보내던 때는 답을 조금만 다르게 써도,
 * 한국어가 아니면 더 자주 버튼이 안 떴다. 이름은 답의 언어와 상관없이 플랜 · 종목표에 적힌 한국어 그대로다
 */
export interface CoachChange { day: string | null; out: string | null; in: string }

/**
 * 말한 대로 루틴에 반영(2027-01-03, prompt.ts EDIT) — 앱이 이 칸으로 바뀌는 것을 보여 주고 [루틴에 반영하기]를 띄운다.
 * 이름 · 날짜 · 숫자는 앱이 다시 맞춰 보고(src/utils/coachEdit.ts), 맞지 않는 줄은 버린다.
 */
export const EDIT_OPS = ['set', 'add', 'drop', 'swap'] as const;
export interface EditRow { day: string | null; op: (typeof EDIT_OPS)[number]; ex: string; to: string | null; sets: number | null; kg: number | null; reps: number | null }
/** build 는 앱의 루틴 짜기(utils/planner)에 맡긴다 — days 만 준다 */
export interface CoachEdit { kind: 'change' | 'new' | 'build'; until: string | null; days: number | null; rows: EditRow[] }
/** 한 번에 고칠 수 있는 줄 수 — 새 루틴은 일곱 날까지 */
export const EDIT_ROWS = 50;
const EDIT_SCHEMA = {
  anyOf: [
    { type: 'null' },
    {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['change', 'new', 'build'] },
        until: { type: ['string', 'null'] },
        days: { type: ['integer', 'null'] },
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              day: { type: ['string', 'null'] }, op: { type: 'string', enum: EDIT_OPS }, ex: { type: 'string' }, to: { type: ['string', 'null'] },
              sets: { type: ['integer', 'null'] }, kg: { type: ['number', 'null'] }, reps: { type: ['integer', 'null'] },
            },
            required: ['day', 'op', 'ex', 'to', 'sets', 'kg', 'reps'],
            additionalProperties: false,
          },
        },
      },
      required: ['kind', 'until', 'days', 'rows'],
      additionalProperties: false,
    },
  ],
} as const;

/** 답 JSON 스키마 — prompt.ts <output> 과 같은 키 · 같은 순서 */
export const COACH_SCHEMA = {
  type: 'object',
  properties: {
    next: { type: 'string' },
    want: { type: 'string', enum: COACH_WANTS },
    change: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: { day: { type: ['string', 'null'] }, out: { type: ['string', 'null'] }, in: { type: 'string' } },
          required: ['day', 'out', 'in'],
          additionalProperties: false,
        },
      ],
    },
    text: { type: 'string' },
    meal: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            t: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: { n: { type: 'string' }, q: { type: 'number' }, u: { type: 'string' }, kcal: { type: 'number' }, p: { type: 'number' } },
                required: ['n', 'q', 'u', 'kcal', 'p'],
                additionalProperties: false,
              },
            },
          },
          required: ['t', 'items'],
          additionalProperties: false,
        },
      ],
    },
    warning: { type: ['string', 'null'] },
    cheer: { type: ['string', 'null'] },
    // 코치 메모(12/14, coach/memory.ts) — 회원이 말한 오래가는 사실 · 지울 메모 번호
    remember: { type: 'array', items: { type: 'string' } },
    forget: { type: 'array', items: { type: 'integer' } },
  },
  required: ['next', 'want', 'change', 'text', 'meal', 'warning', 'cheer', 'remember', 'forget'],
  additionalProperties: false,
} as const;

/** edit 칸이 있는 스키마 — 키 순서는 change 바로 뒤(prompt.ts EDIT) */
const { next, want, change, ...rest } = COACH_SCHEMA.properties;
export const COACH_SCHEMA_EDIT = {
  ...COACH_SCHEMA,
  properties: { next, want, change, edit: EDIT_SCHEMA, ...rest },
  required: ['next', 'want', 'change', 'edit', 'text', 'meal', 'warning', 'cheer', 'remember', 'forget'],
} as const;

export type Effort = 'low' | 'medium' | 'high';

export interface ModelRequest {
  /** 답 앞에 붙일 글(프리필). 없으면 '' */
  prefill: string;
  /** 요청 본문에 더할 것 */
  body: Record<string, unknown>;
  /** 답 길이 상한 — 생각을 못 끄는 모델은 생각 토큰까지 여기에 든다 */
  maxTokens: number;
}

/** 생각을 끌 수 없는 모델('disabled' 가 400) — Sonnet 5.5 이후 · Opus 5.5 이후 · Fable · Mythos */
const alwaysThinks = (model: string) => /claude-(sonnet|opus)-5-[5-9]|fable|mythos/.test(model);

/**
 * 더 정확한 코치 모델을 쓸까 — 이번 달 이 회원에게 든 AI 원가(원)가 정한 금액 아래일 때만. 0 이면 끔.
 * 58문항 비교(12/31, 심사 Sonnet 5.5): Haiku 5.5 19.9 → Sonnet 5.6 21.6 / 25, 사실이 어긋난 답 21개 → 6개. 답 1개 원가는 약 1원 → 17원
 */
export const pickCoachModel = (o: { spent: number; upTo: number; best: string; base: string }): string =>
  (o.upTo > 0 && Number.isFinite(o.spent) && o.spent < o.upTo ? o.best : o.base);

/** 프리필을 받지 않는 모델(Haiku 5.5 · Sonnet 5 · Opus 5 계열 이후) */
export const noPrefill = (model: string) => /claude-(haiku|sonnet|opus)-5|fable|mythos/.test(model);

/** edit: 앱이 루틴을 고치는 칸을 그릴 줄 안다 — 새 루틴은 줄이 많아 답이 길다 */
export function coachRequest(model: string, effort: Effort = 'low', edit = false): ModelRequest {
  const room = edit ? 2200 : 1200;
  if (!noPrefill(model)) return { prefill: PREFILL, body: {}, maxTokens: room };
  return {
    prefill: '',
    maxTokens: alwaysThinks(model) ? 4000 : room,
    body: {
      thinking: { type: alwaysThinks(model) ? 'adaptive' : 'disabled' },
      output_config: { effort, format: { type: 'json_schema', schema: edit ? COACH_SCHEMA_EDIT : COACH_SCHEMA } },
    },
  };
}
