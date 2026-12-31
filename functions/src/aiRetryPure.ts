/**
 * AI 가 붐빌 때 다시 부르기(2027-01-01 대기자 1,800명이 한꺼번에 들어오는 날) — 순수 계산. 앱 시험(src/utils/__tests__/aiBusy0101.test.ts)이 직접 읽는다.
 *
 * 예전에는 AI 회사가 '지금 붐빈다'(429 · 529)고 하거나 잠깐 실패(500대 · 연결 끊김)하면 그 한 번으로 끝나 회원이 오류를 봤다.
 * 이제 남은 시간 안에서 조금 쉬었다 다시 부르고, 그래도 안 되면 부른 쪽이 다른 모델로 한 번 더 한다(한도는 모델마다 따로다).
 */

/** 잠깐 지나면 풀리는 답 — 붐빔(429) · 서버 과부하(529) · 서버 쪽 실패(5xx) · 시간 초과(408) */
const BUSY = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
/** 다시 부르기까지 포함해 부르는 횟수 */
export const AI_TRIES = 3;
/** 다시 불러도 답을 받을 만한 최소 시간 — 이보다 적게 남으면 다시 부르지 않는다 */
export const AI_MIN_MS = 4_000;

export type AiTrouble =
  /** 돈 · 키 · 설정 문제 — 사람이 고칠 때까지 모든 회원이 막힌다. 다시 불러도 소용없다 */
  | 'stopped'
  /** 붐빔 — 다시 부르면 풀린다 */
  | 'busy'
  /** 이 요청만의 문제 */
  | 'request';

/** 실패한 답이 어떤 문제인가. status 0 = 연결 자체가 안 됨. told = 기다리면 풀린다고 알려 줬나(retry-after) */
export function aiTrouble(status: number, body: string, told = false): AiTrouble {
  if (status === 429 && told) return 'busy';
  // 잔액 부족은 400 으로, 이번 달 쓰기로 한 돈을 다 쓴 것은 retry-after 없는 429(또는 400)로 온다
  if (/credit balance|billing|spend(ing)? limit|usage limits?/i.test(body)) return 'stopped';
  if (status === 401 || status === 403 || status === 404) return 'stopped';
  if (status === 0 || BUSY.has(status)) return 'busy';
  return 'request';
}

/**
 * 다시 부르기까지 기다릴 시간(ms). null 이면 다시 부르지 않는다.
 * AI 회사가 기다릴 시간(retry-after, 초)을 알려 주면 그만큼, 아니면 0.7초 · 1.4초에 흩어짐을 더한다(모두가 같은 순간에 다시 부르지 않게).
 */
export function retryWait(o: { tried: number; leftMs: number; retryAfter?: string | null; rand?: number }): number | null {
  if (o.tried >= AI_TRIES) return null;
  const told = Number(o.retryAfter);
  const base = o.retryAfter != null && o.retryAfter !== '' && Number.isFinite(told) && told >= 0 ? told * 1000 : 700 * 2 ** (o.tried - 1);
  const wait = Math.round(base + (o.rand ?? Math.random()) * 600);
  return o.leftMs - wait >= AI_MIN_MS ? wait : null;
}

/** 플랜 · 식단 한 번에 쓰는 시간 — 앱은 40초를 기다린다(aiService CALL_TIMEOUT_MS). 그 뒤에 온 답은 회원이 못 보고 횟수만 준다 */
export const PLAN_BUDGET_MS = 37_000;
/** 큰 모델로 한 번 더 부르려면 남아 있어야 하는 시간 */
export const PLAN_AGAIN_MS = 10_000;

/** 관리자 폰에 알릴 까닭 — money 잔액 · 쓰기로 한 돈을 다 씀 · setting 키나 모델 설정 · busy 요청이 몰림 */
export type AiAlertKind = 'money' | 'setting' | 'busy';
export const AI_ALERT_GAP_MS = 30 * 60_000;
export const AI_ALERT: Record<AiAlertKind, { title: string; body: string }> = {
  money: { title: 'AI 답이 멈췄어요 (잔액)', body: 'Claude 콘솔의 Billing에서 잔액과 이번 달 한도를 확인해 주세요. 채우면 바로 다시 됩니다.' },
  setting: { title: 'AI 답이 멈췄어요 (설정)', body: 'Claude 키나 모델 설정이 막혔어요. 개발자에게 알려 주세요.' },
  busy: { title: 'AI에 요청이 몰렸어요', body: '일부 회원이 답을 못 받고 있어요. Claude 콘솔의 Limits에서 한도를 올려 주세요.' },
};
