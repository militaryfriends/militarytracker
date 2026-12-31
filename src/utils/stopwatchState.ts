/**
 * 스톱워치 알림(services/stopwatch)에 맡길 내용과, 앱이 꺼져 있는 동안 눌린 버튼을 되살리는 순수 규칙. 시험: __tests__/stopwatch1228.test.ts
 */
export interface StopwatchState {
  /** rest 쉬는 중 · turn 세트 차례 · doing 세트 하는 중 · idle 시간 없음 */
  mode: 'rest' | 'turn' | 'doing' | 'idle';
  /** 휴식이 끝나는 때 · 시작한 때(epoch ms) — 쉬는 중일 때만 */
  endsAt: number;
  from: number;
  /** 올라가는 시간의 0초(epoch ms) — 세트 차례 · 하는 중 */
  since: number;
  /** 상태마다의 작은 글씨. turn 이 비면 다음에 할 것이 없다 → 휴식이 끝나면 알림을 지운다 */
  rest: string;
  turn: string;
  doing: string;
  idle: string;
  /** 어느 운동인가(session.startedAt) — 앱이 꺼져 있는 동안 눌린 버튼이 다른 운동에 기록되지 않게 */
  id: string;
  /** 앱이 꺼져 있을 때 늘린 휴식이 끝나면 부품이 직접 알린다 — '휴식 끝' 통로와 제목 */
  bell: string;
  bellTitle: string;
  /** 다음에 할 것 */
  name: string;
  detail: string;
  /** 버튼 */
  more: string;
  skip: string;
  done: string;
  /** 앱이 꺼져 있을 때 [세트 완료]를 누르면 대신 보이는 한 줄 */
  later: string;
  /** [세트 완료] 한 번으로 기록되는가 */
  oneTap: boolean;
  /** 바로 시작할 세트가 있는가 — 없으면 [휴식 끝내기] 뒤에 시간을 세지 않는다 */
  canStart: boolean;
}
type Labels = Pick<StopwatchState, 'id' | 'bell' | 'bellTitle' | 'rest' | 'turn' | 'doing' | 'idle' | 'name' | 'detail' | 'more' | 'skip' | 'done' | 'later' | 'oneTap' | 'canStart'>;

/**
 * 지금 상태를 고른다. at = utils/setPhase 의 noticeTime(없으면 바로 할 세트가 없다).
 * startedAt = 이번 휴식을 시작한 때(없으면 지금부터 센 것으로) — 줄어드는 선의 길이에만 쓴다
 */
export function stopwatchState(
  o: { restEndsAt: number | null; startedAt: number | null; at: { doing: boolean; since: number | null } | null },
  now: number, l: Labels,
): StopwatchState {
  const ends = o.restEndsAt && o.restEndsAt > now ? o.restEndsAt : 0;
  const since = ends ? 0 : o.at?.since ?? 0;
  const mode = ends ? 'rest' : !since ? 'idle' : o.at?.doing ? 'doing' : 'turn';
  const from = ends ? (o.startedAt && o.startedAt < now ? o.startedAt : now) : 0;
  return { ...l, mode, endsAt: ends, from, since };
}

export interface StopwatchTaken { taps?: { what: string; at: number; id?: string }[]; mode?: string; endsAt?: number }

/**
 * 앱이 꺼져 있는 동안 눌린 버튼 → 지금 할 일.
 *  · done: 세트를 기록한다(그 자리에서 휴식이 시작된다)
 *  · rest: 늘린 휴식이 아직 남았으면 그 끝나는 시각으로
 *  · skip: 휴식을 끝낸다
 *  · at: 그 버튼을 누른 때 — 세트 시간과 휴식을 앱을 연 때가 아니라 이때부터 센다
 * id 가 다른 운동에서 눌린 것은 버린다
 */
export function tapsToDo(t: StopwatchTaken | null, now: number, id: string): { done: boolean; restEndsAt: number | null; skip: boolean; at: number } {
  const mine = Array.isArray(t?.taps) ? t.taps.filter((x) => x?.id === id) : [];
  const taps = mine.map((x) => x.what);
  const done = taps.includes('done');
  const resting = t?.mode === 'rest' && typeof t.endsAt === 'number' && t.endsAt > now;
  const at = mine[mine.length - 1]?.at;
  return {
    done,
    at: typeof at === 'number' && at > 0 && at < now ? at : now,
    restEndsAt: !done && taps.includes('more') && resting ? (t?.endsAt as number) : null,
    skip: !done && taps.includes('skip') && t?.mode !== 'rest',
  };
}
