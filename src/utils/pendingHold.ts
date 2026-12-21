/**
 * 서버가 거절한 운동 기록 — '보류' 판단(12/21 7회차 A · 통9).
 *
 * 규칙 거부 · 잘못된 값(permission-denied · invalid-argument)은 다시 올려도 같다. 예전엔 그런 기록이 기기 대기열에
 * 영원히 남아 켤 때마다 다시 올렸고(읽기 1 + 쓰기 1), 사용자는 정리할 방법이 없었다.
 *  · 기록은 지우지 않는다. 거절 횟수만 기기에 따로 센다(기록 객체에 칸을 더하지 않는다 — 그 객체가 그대로 서버 문서가 된다).
 *  · 실행마다 한 번만 센다(sync.ts rejectedThisRun). HOLD_AFTER 번 거절되면 '보류' — 자동 재시도에서 뺀다.
 *    로그인 직후 토큰이 늦는 등 잠깐의 권한 오류로 보류되지 않게 한 번에 보류하지 않는다.
 *  · 일시 오류(네트워크 · 시간 초과)는 세지 않는다 — 지금처럼 계속 다시 올린다.
 *  · 보류된 기록은 설정에서 '다시 시도'(그 자리에서 한 번 더 올림) · '기기에서 지우기'(사용자가 확인한 경우만).
 * 옛 저장본에는 이 칸이 없다 — 없거나 모양이 틀리면 빈 표로 읽는다(normMarks).
 * 순수 함수 — 단위 테스트 대상.
 */

export interface RejectMark {
  /** 서버가 거절한 횟수(실행마다 최대 1) */
  n: number;
  /** 마지막으로 거절된 시각(ISO) */
  at: string;
}
/** 기록 createdAt → 거절 표시 */
export type RejectMarks = Record<string, RejectMark>;

/** 이만큼 거절되면 자동 재시도에서 뺀다 */
export const HOLD_AFTER = 3;

/** 저장본에서 읽은 값을 표로 — 옛 저장본(칸 없음) · 깨진 값은 빈 표 */
export function normMarks(x: unknown): RejectMarks {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  const out: RejectMarks = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    const n = Number((v as { n?: unknown } | null)?.n);
    const at = (v as { at?: unknown } | null)?.at;
    if (!k || !Number.isFinite(n) || n <= 0) continue;
    out[k] = { n: Math.floor(n), at: typeof at === 'string' ? at : '' };
  }
  return out;
}

/** 한 번 더 거절됨 */
export function markReject(marks: unknown, createdAt: string, nowIso: string): RejectMarks {
  const m = normMarks(marks);
  const prev = m[createdAt]?.n ?? 0;
  return { ...m, [createdAt]: { n: prev + 1, at: nowIso } };
}

/** 표시 지우기(올라감 · 기기에서 지움) */
export function unmark(marks: unknown, createdAts: readonly string[]): RejectMarks {
  const m = normMarks(marks);
  for (const c of createdAts) delete m[c];
  return m;
}

export function isHeld(marks: unknown, createdAt: string): boolean {
  const m = normMarks(marks);
  return (m[createdAt]?.n ?? 0) >= HOLD_AFTER;
}

/** 이 계정의 보류된 기록 */
export function heldOf<T extends { createdAt: string; userId: string }>(pending: readonly T[], marks: unknown, uid: string | null | undefined): T[] {
  if (!uid) return [];
  const m = normMarks(marks);
  return pending.filter((l) => l.userId === uid && (m[l.createdAt]?.n ?? 0) >= HOLD_AFTER);
}

/** 이 계정의, 자동으로 다시 올라갈(보류 아닌) 대기 기록 수 */
export function waitingCount(pending: readonly { createdAt: string; userId: string }[], marks: unknown, uid: string | null | undefined): number {
  if (!uid) return 0;
  const m = normMarks(marks);
  return pending.filter((l) => l.userId === uid && (m[l.createdAt]?.n ?? 0) < HOLD_AFTER).length;
}
