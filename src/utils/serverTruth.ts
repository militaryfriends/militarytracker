/**
 * '서버가 확인한 답인가' 판단(12/21 통합 검수 2 S1-1 · S1-2) — 순수 함수, 테스트: __tests__/serverTruth.test.ts
 *
 * Firestore 의 getDoc · getDocs 는 오프라인이면 실패 대신 기기 캐시로 답하고, 그 캐시에는 아직 서버에 안 올라간
 * 내 쓰기(pending write)가 얹혀 있다. 그 답을 '서버에 이미 있음'으로 믿으면
 *  · 오프라인에서 고친 플랜의 '아직 서버에 없음' 표시(planDirtyAt)를 지우고,
 *  · 오프라인에서 끝낸 운동 기록을 대기열에서 빼 버린다 — 그 뒤 앱이 꺼지면 SDK 큐(메모리)와 함께 사라진다.
 * 그래서 '있음'은 서버에서 온 답(fromCache = false)이고 내 대기 쓰기가 얹히지 않은(hasPendingWrites = false) 때만 믿는다.
 */

/** 스냅숏 metadata 중 판단에 쓰는 두 칸(firebase SnapshotMetadata 와 같은 이름) */
export interface SnapMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/** 서버가 확인한 답인가 — 캐시에서 왔거나 내 대기 쓰기가 얹혀 있으면 아니다 */
export function isServerConfirmed(m: SnapMeta | null | undefined): boolean {
  return !!m && m.fromCache === false && m.hasPendingWrites === false;
}

/**
 * 쿼리 결과의 문서 하나를 '서버에 있음'으로 볼 수 있는가.
 * 쿼리 전체가 서버 답이어도, 그 문서에 내 대기 쓰기가 얹혀 있으면 서버에 아직 없을 수 있다.
 */
export function isDocServerConfirmed(query: { fromCache: boolean }, docMeta: { hasPendingWrites: boolean }): boolean {
  return isServerConfirmed({ fromCache: query.fromCache, hasPendingWrites: docMeta.hasPendingWrites });
}

/**
 * 서버에서 읽은 플랜과 기기 플랜을 어떻게 맞출지(sync.ts reconcileServerPlan).
 *  · keepLocalAndUpload — 기기에서 고친 것이 아직 확인 안 됐다: 기기본을 지키고 다시 올린다(표시는 그대로)
 *  · keepLocal — 확인 안 된 '플랜 없음' 답: 기기 플랜을 지우지 않는다(표시 없음)
 *  · takeServer — 서버본을 받는다(표시가 있었으면 지운다)
 */
export type PlanReconcile = 'keepLocalAndUpload' | 'keepLocal' | 'takeServer';

export function decidePlanReconcile(i: {
  /** 기기에서 고친 시각(planDirtyAt) */
  dirtyAt: string | null;
  /** 기기에 플랜이 있다 */
  hasLocal: boolean;
  /** 읽은 답에 플랜 문서가 있다 */
  serverExists: boolean;
  serverUpdatedAt?: string | null;
  /** 서버가 확인한 답(isServerConfirmed) */
  confirmed: boolean;
}): PlanReconcile {
  if (i.dirtyAt && i.hasLocal) {
    // 서버가 확인한 답이 기기 수정보다 같거나 새것일 때만 서버본(다른 기기에서 고침 · 이미 올라감)
    const serverNewer = i.confirmed && i.serverExists && !!i.serverUpdatedAt && i.serverUpdatedAt >= i.dirtyAt;
    return serverNewer ? 'takeServer' : 'keepLocalAndUpload';
  }
  // 캐시가 '없음'이라고 해도 서버에 없다는 뜻이 아니다 — 기기 플랜을 지우지 않는다
  if (!i.confirmed && !i.serverExists && i.hasLocal) return 'keepLocal';
  return 'takeServer';
}
