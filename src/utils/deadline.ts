/**
 * 기다림에 상한을 둔다(12/21 7회차 A · 운3). 오프라인에서 Firestore 읽기 · 쓰기는 끝나지 않을 수 있어
 * 화면 버튼이 그 약속을 그대로 기다리면 끝없이 돈다. 상한이 지나면 { ok: false } — 원래 작업은 뒤에서 계속될 수 있다
 * (취소하지 않는다). 순수 함수 — 단위 테스트 대상.
 */
export type Deadline<T> = { ok: true; value: T } | { ok: false; error?: unknown };

export function withDeadline<T>(p: Promise<T>, ms: number): Promise<Deadline<T>> {
  return new Promise((resolve) => {
    let done = false;
    const tm = setTimeout(() => { if (!done) { done = true; resolve({ ok: false }); } }, ms);
    p.then(
      (value) => { if (!done) { done = true; clearTimeout(tm); resolve({ ok: true, value }); } },
      (error) => { if (!done) { done = true; clearTimeout(tm); resolve({ ok: false, error }); } },
    );
  });
}
