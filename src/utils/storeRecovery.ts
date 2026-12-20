/**
 * 기기 저장본 복원이 늦거나 실패했을 때 '기기에만 있는 것'을 지키는 순수 함수들(12/21 통합 검수 2 S2-1 · S2-2 · S3-8).
 * appStore.ts 가 쓴다. 테스트: __tests__/storeRecovery.test.ts
 *
 * 기기에만 있는 것 = 서버에 아직 못 올렸거나 서버에 없는 것:
 *   운동 대기열(pendingLogs) · 식사 대기열(pendingMeals) · 진행 중 운동(session) · 오프라인에서 고친 플랜(plan + planDirtyAt)
 *   · 오프라인에서 적은 체중(id 가 local-) · 아직 안 올라간 몸 계산(analysis.pending)
 */
import type { BodyAnalysis, MealRecord, Plan, WeightRecord, WorkoutLog } from '../types';
import { isLocalId } from './merge';

type PendingLog = Omit<WorkoutLog, 'id'>;
interface PendingMealOp { op: 'save' | 'del'; m: MealRecord }

/** 복원 · 합치기에 쓰는 칸만 — appStore 의 AppState 가 이 모양을 품는다 */
export interface RecoverableState {
  ownerUid: string | null;
  cachedUser: unknown;
  profile: unknown;
  plan: Plan | null;
  planDirtyAt: string | null;
  session: { startedAt: number } | null;
  pendingLogs: PendingLog[];
  pendingMeals: PendingMealOp[];
  logs: WorkoutLog[];
  weights: WeightRecord[];
  meals: MealRecord[];
  analysis: BodyAnalysis | null;
}

/** 두 목록을 열쇠로 합친다 — 같은 열쇠면 first 쪽이 이긴다(prefer 가 second 를 고르면 second). 순서: first, 그다음 second 에만 있는 것 */
export function unionBy<T>(first: readonly T[], second: readonly T[], key: (x: T) => string, prefer?: (a: T, b: T) => T): T[] {
  const out = new Map<string, T>();
  for (const x of first) out.set(key(x), x);
  for (const x of second) {
    const k = key(x);
    const had = out.get(k);
    if (had === undefined) out.set(k, x);
    else if (prefer) out.set(k, prefer(had, x));
  }
  return [...out.values()];
}

const newestFirst = <T extends { createdAt?: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => ((a.createdAt ?? '') < (b.createdAt ?? '') ? 1 : (a.createdAt ?? '') > (b.createdAt ?? '') ? -1 : 0));

/** 서버 id 를 가진 쪽이 기기 임시본(local-)을 이긴다 */
const serverWins = <T extends { id?: string }>(a: T, b: T): T => (isLocalId(a.id) && !isLocalId(b.id) ? b : a);

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';

/**
 * 복원이 늦게 끝났다(6초 포기 뒤) — 그 사이 앱이 만든 상태(current)와 저장본(persisted)을 합친다.
 * 예전엔 persist 기본 병합({...current, ...persisted})이라 그 사이 쌓인 대기열 · 플랜 표시 · 세션이 저장본으로 덮여 사라졌다.
 *  · 대기열(운동 · 식사)은 합친다 — 같은 기록이면 지금 것이 이긴다(더 새 내용)
 *  · 다른 계정 저장본이면 대기열만 합치고(기록마다 userId 가 있다) 나머지는 지금 것
 *  · 같은 계정(또는 아직 로그인 전)이면 기록 · 체중 · 식사 목록도 합치고, 플랜은 '아직 서버에 없음' 표시가 있는 쪽,
 *    세션은 지금 것(없으면 저장본), 사용자 · 프로필은 지금 받은 것(없으면 저장본)
 * 저장본에만 있던 세션이 지금 세션에 밀렸으면 droppedSession 으로 돌려준다(부르는 쪽이 기록으로 옮긴다).
 */
export function mergeLateHydration<T extends RecoverableState>(
  persisted: Partial<T> | null | undefined,
  current: T,
): { state: T; droppedSession: T['session'] } {
  if (!isObj(persisted)) return { state: current, droppedSession: null };
  const p = persisted as Partial<T>;
  const pendingLogs = unionBy(current.pendingLogs, Array.isArray(p.pendingLogs) ? p.pendingLogs : [], (l) => l.createdAt);
  const pendingMeals = unionBy(current.pendingMeals, Array.isArray(p.pendingMeals) ? p.pendingMeals : [], (x) => x.m.createdAt);
  const pOwner = isStr(p.ownerUid) ? p.ownerUid : null;
  if (current.ownerUid && pOwner && current.ownerUid !== pOwner) {
    // 앞 계정의 저장본 — 그 계정 데이터는 setOwner 가 어차피 버린다. 대기열만(userId 로 걸러 올라간다)
    return { state: { ...current, pendingLogs, pendingMeals }, droppedSession: null };
  }
  const dels = new Set(pendingMeals.filter((x) => x.op === 'del').map((x) => x.m.createdAt));
  const state: T = {
    ...current,
    ...p,
    ownerUid: current.ownerUid ?? pOwner,
    pendingLogs,
    pendingMeals,
    session: current.session ?? p.session ?? null,
    logs: newestFirst(unionBy(current.logs, Array.isArray(p.logs) ? p.logs : [], (l) => l.createdAt, serverWins)),
    weights: newestFirst(unionBy(current.weights, Array.isArray(p.weights) ? p.weights : [], (w) => w.createdAt ?? `id:${w.id ?? ''}`, serverWins)),
    meals: newestFirst(unionBy(current.meals, Array.isArray(p.meals) ? p.meals : [], (m) => m.createdAt)).filter((m) => !dels.has(m.createdAt)),
    cachedUser: current.cachedUser ?? p.cachedUser ?? null,
    profile: current.profile ?? p.profile ?? null,
  };
  if (current.planDirtyAt && current.plan) {
    state.plan = current.plan;
    state.planDirtyAt = current.planDirtyAt;
  } else if (isStr(p.planDirtyAt) && p.plan) {
    state.plan = p.plan;
    state.planDirtyAt = p.planDirtyAt;
  } else {
    state.plan = current.plan ?? p.plan ?? null;
    state.planDirtyAt = null;
  }
  // 안 올라간 몸 계산(pending)이 이긴다 — 둘 다면 지금 것
  const pa = p.analysis ?? null;
  state.analysis = current.analysis?.pending ? current.analysis : pa?.pending ? pa : (current.analysis ?? pa);
  const droppedSession = current.session && p.session && p.session.startedAt !== current.session.startedAt ? p.session : null;
  return { state, droppedSession: droppedSession as T['session'] };
}

/** 복원 오류 때 저장본(JSON 문자열)에서 꺼내 살릴 것 — 모양이 맞는 것만 */
export interface Salvaged {
  ownerUid: string | null;
  pendingLogs: PendingLog[];
  pendingMeals: PendingMealOp[];
  /** 진행 중 운동 — 모양 검사만 했다(옛 형식이면 부르는 쪽이 pruneSession 으로 걸러야 한다) */
  session: Record<string, unknown> | null;
  plan: Plan | null;
  planDirtyAt: string | null;
  localWeights: WeightRecord[];
  analysis: BodyAnalysis | null;
}

/**
 * 복원 중 오류(읽기 · migrate 코드 오류 · 콜백 예외)가 났을 때 저장본에서 '기기에만 있는 것'을 꺼낸다.
 * JSON 자체가 깨졌으면 null(원본은 부르는 쪽이 .broken 으로 옮겨 둔다).
 * 살리지 않는 것: 서버에 원본이 있는 캐시(기록 · 체중 · 식사 목록 · 프로필 · 프로젝트 · 체크인 — 다음 동기화가 다시 받는다),
 *   코치 대화(기기에만 있지만 모양이 버전마다 달라 옛 형식이 화면을 깨뜨릴 수 있다 — 원본은 .broken 에 남는다).
 */
export function salvagePersisted(raw: string): Salvaged | null {
  let st: unknown;
  try {
    st = (JSON.parse(raw) as { state?: unknown })?.state;
  } catch {
    return null;
  }
  if (!isObj(st)) return null;
  const pendingLogs = Array.isArray(st.pendingLogs)
    ? (st.pendingLogs.filter((l) => isObj(l) && isStr(l.userId) && isStr(l.createdAt) && Array.isArray(l.exercises)) as PendingLog[])
    : [];
  const pendingMeals = Array.isArray(st.pendingMeals)
    ? (st.pendingMeals.filter((x) => isObj(x) && (x.op === 'save' || x.op === 'del') && isObj(x.m) && isStr(x.m.createdAt) && isStr(x.m.userId)) as PendingMealOp[])
    : [];
  const s = st.session;
  const session = isObj(s) && Array.isArray(s.data) && typeof s.startedAt === 'number' && typeof s.dayIdx === 'number' && typeof s.exIdx === 'number'
    && s.data.length > 0 && s.data.every((x) => isObj(x) && isStr(x.id) && Array.isArray(x.sets))
    ? s
    : null;
  const pl = st.plan;
  const planOk = isObj(pl) && Array.isArray(pl.days) && isStr(st.planDirtyAt);
  const localWeights = Array.isArray(st.weights)
    ? (st.weights.filter((w) => isObj(w) && isStr(w.id) && w.id.startsWith('local-') && isStr(w.userId) && isStr(w.createdAt)
      && typeof w.kg === 'number' && Number.isFinite(w.kg)) as unknown as WeightRecord[])
    : [];
  const a = st.analysis;
  const analysis = isObj(a) && a.pending === true && isStr(a.id) && isStr(a.userId) && isStr(a.createdAt)
    ? (a as unknown as BodyAnalysis)
    : null;
  return {
    ownerUid: isStr(st.ownerUid) ? st.ownerUid : null,
    pendingLogs,
    pendingMeals,
    session,
    plan: planOk ? (pl as unknown as Plan) : null,
    planDirtyAt: planOk ? (st.planDirtyAt as string) : null,
    localWeights,
    analysis,
  };
}

/**
 * 살린 것을 지금 상태에 더할 조각. 이미 복원된(또는 그 사이 새로 생긴) 같은 기록은 지금 것을 남긴다 —
 * 예전엔 그대로 덧붙여 같은 운동이 대기열에 두 번 들어가 stats 가 두 번 더해졌다(S3-8).
 * 저장본이 다른 계정 것이면 대기열만 더한다(기록마다 userId — 그 계정이 로그인할 때만 올라간다).
 */
export function applySalvage<T extends RecoverableState>(current: T, s: Salvaged): Partial<T> {
  const patch: Partial<RecoverableState> = {
    pendingLogs: unionBy(current.pendingLogs, s.pendingLogs, (l) => l.createdAt),
    pendingMeals: unionBy(current.pendingMeals, s.pendingMeals, (x) => x.m.createdAt),
  };
  const otherOwner = !!current.ownerUid && !!s.ownerUid && current.ownerUid !== s.ownerUid;
  // 주인을 모르는 저장본의 세션 · 플랜 · 체중은 누구 것인지 몰라 붙이지 않는다(대기열은 기록마다 userId 가 있다)
  if (otherOwner || !s.ownerUid) return patch as Partial<T>;
  if (!current.ownerUid) patch.ownerUid = s.ownerUid;
  if (!current.session && s.session) patch.session = s.session as unknown as RecoverableState['session'];
  if (!current.planDirtyAt && s.plan && s.planDirtyAt) {
    patch.plan = s.plan;
    patch.planDirtyAt = s.planDirtyAt;
  }
  if (s.localWeights.length) {
    patch.weights = newestFirst(unionBy(current.weights, s.localWeights, (w) => w.createdAt ?? `id:${w.id ?? ''}`, serverWins));
  }
  if (s.analysis && !current.analysis?.pending) patch.analysis = s.analysis;
  return patch as Partial<T>;
}
