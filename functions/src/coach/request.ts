/**
 * 코치 요청 한 번의 시간 · 다시 받기(12/21 코치 검수 S1-1) — 순수 모듈(Firebase 를 가져오지 않는다).
 *
 * ① 마감: aiCoach 는 시작 뒤 COACH_DEADLINE_MS 안에 AI 호출을 끝낸다. 각 호출은 남은 시간만큼만 기다리고,
 *    남은 시간이 RETRY_MIN_MS 보다 적으면 다시 쓰기 호출을 하지 않고 지금 답을 다듬어 내보낸다.
 *    함수 timeout(60초)에 걸려 환불 줄까지 못 가던 길을 없앤다. 앱은 65초를 기다린다(aiService COACH_TIMEOUT_MS).
 * ② 요청 id: 앱이 질문마다 reqId 를 보내면 서버가 coachState/{uid}.last 에 { id, q, at, out | pending } 를 둔다.
 *    같은 id · 같은 질문이 REPLAY_MS 안에 다시 오면 한도를 쓰지 않고 저장된 답을 돌려준다('다시 보내기' 이중 차감).
 *    id 가 없는 옛 앱(1.1.2)은 예전과 똑같다. coachState 는 규칙에 없어 앱이 읽지 못한다(서버 Admin SDK 만).
 */
import { createHash } from 'crypto';

/** 이 시간 안에 마지막 AI 호출을 끝낸다(함수 timeout 60초 − 기록 · 저장 여유) */
export const COACH_DEADLINE_MS = 45_000;
/** 다시 쓰기 호출을 시작하려면 남아 있어야 하는 시간 — 평소 답은 몇 초, 느릴 때 끊기면 돈만 든다 */
export const RETRY_MIN_MS = 8_000;
/** 같은 요청 id 를 저장된 답으로 돌려주는 시간 */
export const REPLAY_MS = 10 * 60_000;
/** 이 시간 안의 '만드는 중' 표시는 살아 있는 요청으로 본다(함수 timeout 60초 + 여유). 넘으면 죽은 요청 */
export const IN_FLIGHT_MS = 70_000;

const REQ_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** 앱이 보낸 요청 id — 모양이 틀리면 없는 것으로(옛 앱과 같은 길) */
export function reqIdOf(raw: unknown): string | null {
  return typeof raw === 'string' && REQ_ID.test(raw) ? raw : null;
}

/** 질문 지문 — 같은 id 에 다른 질문이 오면(앱 버그 등) 저장된 답을 주지 않는다 */
export function questionKey(question: string): string {
  return createHash('sha256').update(question.trim()).digest('hex').slice(0, 24);
}

/** coachState/{uid}.last 의 모양 — out 은 응답 전체를 JSON 글로(undefined · 깊은 객체를 Firestore 가 거절하지 않게) */
export interface LastReq {
  id: string;
  q: string;
  at: number;
  pending?: boolean;
  out?: string;
}

export function lastOf(raw: unknown): LastReq | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>;
  if (typeof x.id !== 'string' || typeof x.q !== 'string' || typeof x.at !== 'number' || !Number.isFinite(x.at)) return null;
  return {
    id: x.id, q: x.q, at: x.at,
    ...(x.pending === true ? { pending: true } : {}),
    ...(typeof x.out === 'string' ? { out: x.out } : {}),
  };
}

export type ReqState =
  /** 저장된 답이 있다 — 한도를 쓰지 않고 이것을 돌려준다 */
  | { kind: 'replay'; out: Record<string, unknown> }
  /** 같은 요청이 아직 답을 만드는 중이다 — 기다렸다가 다시 본다 */
  | { kind: 'busy' }
  /** 처음 온 요청(또는 오래된 · 죽은 · 다른 질문) — 평소대로 */
  | { kind: 'new' };

/** 저장된 last 와 이번 요청을 견준다 */
export function reqState(last: LastReq | null, id: string, q: string, now: number): ReqState {
  if (!last || last.id !== id || last.q !== q) return { kind: 'new' };
  const age = now - last.at;
  if (last.out && age >= 0 && age < REPLAY_MS) {
    try {
      const out = JSON.parse(last.out) as unknown;
      if (out && typeof out === 'object' && typeof (out as { reply?: unknown }).reply === 'string') {
        return { kind: 'replay', out: out as Record<string, unknown> };
      }
    } catch {
      // 깨진 저장값은 없는 것으로
    }
    return { kind: 'new' };
  }
  if (last.pending && age >= 0 && age < IN_FLIGHT_MS) return { kind: 'busy' };
  return { kind: 'new' };
}

/** 요청 하나의 시간 예산 — t0 는 요청을 받은 시각 */
export function coachBudget(t0: number, now: () => number = Date.now, deadlineMs = COACH_DEADLINE_MS) {
  const left = () => deadlineMs - (now() - t0);
  return {
    /** 마감까지 남은 ms(음수면 지났다) */
    left,
    /** 다시 쓰기 호출을 해도 되나 */
    canRetry: () => left() >= RETRY_MIN_MS,
  };
}
