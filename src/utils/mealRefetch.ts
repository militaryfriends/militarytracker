/**
 * 식사 기록을 서버에서 다시 읽을 때인가(12/21) — 식단 탭.
 *
 * 예전: 식단 탭에 들어올 때마다 서버에서 식사 기록을 최대 60건 다시 읽었다(탭을 오갈 때마다 60건).
 * 지금: 마지막으로 읽는 데 성공한 뒤 5분 안에는 다시 읽지 않는다.
 *
 * 건너뛰어도 되는 이유 — 이 기기에서 한 기록 · 지우기는 서버 답을 기다리지 않고 스토어에 바로 들어간다
 * (기록: app/eat.tsx · app/meal.tsx 의 addMeal, 지우기: mealSync.removeMealEverywhere 의 removeMeal).
 * 서버를 읽어야만 알 수 있는 것은 '다른 기기에서 한 기록 · 지우기'뿐이고, 그것은 아래 조건에서 다시 읽을 때 맞춰진다.
 *
 * 다시 읽는 때:
 *  · 읽은 적이 없다(처음 · 로그아웃 · 계정 전환 — 스토어가 기록과 함께 마지막 읽은 시각을 비운다)
 *  · 기기에 있는 기록이 지금 계정의 것이 아니다
 *  · 5분이 지났다(앱이 백그라운드에 오래 있다 돌아왔을 때도 이 조건으로 읽는다)
 *  · 날짜가 바뀌었다(자정을 넘겼다 — '오늘 먹은 것'이 새 날로 넘어간다)
 *  · 기기 시계가 뒤로 갔다
 *  · 사용자가 직접 새로고침했다(force) — 식단 탭을 당겨서 새로고침(12/21 5차)
 * 읽기에 실패하면 마지막 읽은 시각을 갱신하지 않는다(부르는 쪽 — app/tabs/diet.tsx). 다음에 탭을 열 때 다시 읽는다.
 *
 * 읽기는 한 번에 하나만(oneAtATime) — 탭 포커스 · 앱 복귀 · 당겨서 새로고침이 겹쳐도 서버를 두 번 겹쳐 읽지 않는다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** 다시 읽기까지의 간격 */
export const MEAL_REFETCH_MS = 5 * 60_000;

export interface RefetchOpts {
  /** 다시 읽기까지의 간격(ms) — 기본 5분 */
  ttlMs?: number;
  /** 기기에 있는 기록이 지금 계정의 것인가 — 아니면 언제나 읽는다. 기본 true */
  sameAccount?: boolean;
  /** 사용자가 직접 새로고침했다 — 언제나 읽는다 */
  force?: boolean;
}

/** 기기 현지 날짜 번호(YYYYMMDD) — workoutService.localDate 와 같은 기준(현지 달력) */
function dayNo(ms: number): number {
  const d = new Date(ms);
  return d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/**
 * 서버에서 다시 읽을 때인가.
 * lastAt = 마지막으로 읽는 데 성공한 시각(epoch ms) — 없거나 0 이면 읽은 적이 없는 것. now = 지금(epoch ms).
 */
export function shouldRefetch(lastAt: number | null | undefined, now: number, opts: RefetchOpts = {}): boolean {
  const { ttlMs = MEAL_REFETCH_MS, sameAccount = true, force = false } = opts;
  if (force || !sameAccount) return true;
  if (typeof lastAt !== 'number' || !Number.isFinite(lastAt) || lastAt <= 0) return true;
  if (!Number.isFinite(now)) return true;
  // 시계가 뒤로 갔다 — 저장된 시각을 믿을 수 없다
  if (now < lastAt) return true;
  if (now - lastAt >= ttlMs) return true;
  return dayNo(lastAt) !== dayNo(now);
}

/**
 * 한 번 읽기의 결과.
 *  · read = 서버를 읽어 화면에 넣었다
 *  · skipped = 읽을 때가 아니라 건너뛰었다(5분 안)
 *  · failed = 읽지 못했다(연결 등)
 *  · left = 답이 오기 전에 화면을 떠났다 — 답을 버렸다(그 사이 다른 화면에서 한 기록을 덮지 않게)
 */
export type RefetchResult = 'read' | 'skipped' | 'failed' | 'left';

/**
 * 읽기를 한 번에 하나만 돌린다 — 돌려받은 함수를 부르면:
 *  · 읽는 중이 아니면 run(force) 를 시작한다
 *  · 읽는 중이면 새로 시작하지 않고 그 읽기의 결과를 같이 받는다(겹쳐 읽지 않는다)
 *  · 직접 새로고침(force)인데 읽는 중이면: 그 읽기가 서버를 실제로 읽었으면(read) 그것으로 충분하다.
 *    건너뛰었거나(skipped) 실패했으면(failed) 이어서 딱 한 번 force 로 읽는다 — 새로고침이 여러 번 겹쳐도 한 번.
 *    이미 force 로 읽는 중이면 그 결과를 같이 받는다.
 * run 이 던져도 결과는 'failed' 로 온다 — 부르는 쪽의 표시(새로고침 표시)가 멈추지 않는 일이 없게, 돌려주는 약속은 거절되지 않는다.
 */
export function oneAtATime(run: (force: boolean) => Promise<RefetchResult>): (force?: boolean) => Promise<RefetchResult> {
  let flight: Promise<RefetchResult> | null = null;
  let flightForced = false;
  let queued: Promise<RefetchResult> | null = null;
  const start = (force: boolean): Promise<RefetchResult> => {
    const p: Promise<RefetchResult> = Promise.resolve().then(() => run(force)).catch((): RefetchResult => 'failed');
    flight = p;
    flightForced = force;
    void p.then(() => { if (flight === p) flight = null; });
    return p;
  };
  return (force = false) => {
    if (!flight) return start(force);
    if (!force || flightForced) return flight;
    if (!queued) {
      const next: Promise<RefetchResult> = flight.then((r) => (r === 'skipped' || r === 'failed' ? start(true) : r));
      queued = next;
      void next.then(() => { if (queued === next) queued = null; });
    }
    return queued;
  };
}
