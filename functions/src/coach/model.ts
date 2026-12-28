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

export type Effort = 'low' | 'medium' | 'high';

export interface ModelRequest {
  /** 답 앞에 붙일 글(프리필). 없으면 '' */
  prefill: string;
  /** 요청 본문에 더할 것 */
  body: Record<string, unknown>;
}

/** 프리필을 받지 않는 모델(Haiku 5.5 · Sonnet 5 · Opus 5 계열 이후) */
export const noPrefill = (model: string) => /claude-(haiku|sonnet|opus)-5|fable|mythos/.test(model);

export function coachRequest(model: string, effort: Effort = 'low'): ModelRequest {
  if (!noPrefill(model)) return { prefill: PREFILL, body: {} };
  return {
    prefill: '',
    body: {
      thinking: { type: 'disabled' },
      output_config: { effort, format: { type: 'json_schema', schema: COACH_SCHEMA } },
    },
  };
}
