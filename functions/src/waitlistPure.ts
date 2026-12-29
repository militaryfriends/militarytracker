/**
 * 대기자 명단 — 한 신청자 한 번(2026-12-29 대표 "같은 번호로 두 번 가입 절대 안됌 1인당 하나 계정").
 * 순수 계산(아무것도 불러오지 않는다). 앱 시험(src/utils/__tests__/waitOne1229.test.ts)이 이 파일을 직접 읽는다.
 *
 * 명단 항목(이메일 · 번호 · 지메일 대표 주소)에는 어느 신청 줄에서 왔는지가 적혀 있다.
 *  · row  마지막으로 넣은 줄 하나(11/28)
 *  · rows 그 항목이 나온 줄 전부(12/29). 같은 번호로 이메일만 바꿔 두 번 신청하면 번호 항목이 두 줄을 이어 준다
 */
export interface Entry { id: string; row?: unknown; rows?: unknown; claimedBy?: unknown; spent?: unknown }

/** 이 항목이 나온 신청 줄 전부 */
export const rowsOf = (e: Entry): string[] =>
  [...new Set([e.row, ...(Array.isArray(e.rows) ? e.rows : [])].filter((r): r is string => typeof r === 'string' && !!r))];

/** Firestore 의 in · array-contains-any 가 한 번에 받는 값의 수 */
const MAX_IN = 30;

/** 같은 신청자의 항목 전부 — 줄을 따라가며 새 항목이 더 나오지 않을 때까지 모은다. find 는 그 줄들에 든 항목을 돌려준다 */
export async function sameApplicant<T extends Entry>(first: T, find: (rows: string[]) => Promise<T[]>): Promise<T[]> {
  const all = new Map<string, T>([[first.id, first]]);
  const seen = new Set<string>();
  let todo = rowsOf(first);
  while (todo.length) {
    const part = todo.slice(0, MAX_IN);
    part.forEach((r) => seen.add(r));
    for (const e of await find(part)) if (!all.has(e.id)) all.set(e.id, e);
    todo = [...new Set([...all.values()].flatMap(rowsOf))].filter((r) => !seen.has(r));
  }
  return [...all.values()];
}

/**
 * 이 신청으로 uid 가 무료 자격을 받을 수 없는 까닭. 받을 수 있으면 null.
 *  spent = 무료를 이미 시작한 신청(그 계정은 지웠다) · other = 지금 다른 계정이 받아 둠
 */
export function blockedBy(entries: Entry[], uid: string): 'spent' | 'other' | null {
  if (entries.some((e) => e.spent === true)) return 'spent';
  return entries.some((e) => !!e.claimedBy && e.claimedBy !== uid) ? 'other' : null;
}
