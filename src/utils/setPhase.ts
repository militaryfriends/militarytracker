/**
 * 지금 쉬는 중인지 · 세트 차례인지 · 세트를 하는 중인지(12/26 대표: "실제 세트를 하고 있는 중이라는 표시가 없어서 헷갈려").
 *  · rest  쉬는 중 — 큰 버튼은 'N세트 시작'(누르면 쉬는 시간이 끝난다)
 *  · ready 세트 차례 — 쉬는 시간이 끝났거나 이 종목의 첫 세트. 큰 버튼은 빨간 'N세트 시작'
 *  · doing 세트 하는 중 — 흐른 시간이 보이고 큰 버튼은 '세트 완료'
 * 시작을 누르지 않고 바로 운동한 사람이 버튼을 두 번 누르지 않게, 쉬는 시간이 끝나고 AUTO_SET_MS 가 지나면 하는 중으로 본다.
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
export type SetPhase = 'rest' | 'ready' | 'doing';
/** 쉬는 시간이 끝나고 이만큼 지나면 시작을 안 눌렀어도 세트를 하는 중으로 본다 */
export const AUTO_SET_MS = 20_000;
/** 저절로 넘어간 것은 이만큼까지만 — 10분 넘게 손대지 않았으면 다시 '세트 차례' */
export const AUTO_SET_MAX_MS = 10 * 60_000;
/** '힘내요!'를 보여 주는 시간 */
export const CHEER_SEC = 6;

export interface PhaseIn {
  /** 휴식이 끝나는(끝난) 시각. 건너뛰었거나 쉰 적이 없으면 null */
  restEndsAt: number | null;
  /** 지금 할 세트의 [시작]을 누른 시각. 안 눌렀으면 null */
  on: number | null;
  now: number;
  /** 운동 화면을 접어 두고 다른 탭을 보는 중 — 세트를 하고 있다고 보지 않는다 */
  away?: boolean;
  /** 접어 뒀다가 돌아온 시각 — 저절로 넘어가는 시간은 돌아온 뒤부터 센다 */
  backAt?: number;
}
export interface PhaseOut {
  phase: SetPhase;
  /** doing: 세트를 시작한 시각 */
  since: number | null;
  /** ready: 방금 쉬는 시간이 끝나서 온 것 */
  rested: boolean;
  /** 다음에 저절로 바뀌는 시각 — 이때 다시 그린다. 없으면 null */
  flipAt: number | null;
}

export function setPhase({ restEndsAt, on, now, away, backAt = 0 }: PhaseIn): PhaseOut {
  if (restEndsAt && restEndsAt > now) return { phase: 'rest', since: null, rested: false, flipAt: restEndsAt };
  if (on && on <= now + 1000) return { phase: 'doing', since: Math.min(on, now), rested: false, flipAt: null };
  if (!restEndsAt) return { phase: 'ready', since: null, rested: false, flipAt: null };
  if (away) return { phase: 'ready', since: null, rested: true, flipAt: null };
  const from = Math.max(restEndsAt, Math.min(backAt, now));
  const past = now - from;
  if (past < AUTO_SET_MS) return { phase: 'ready', since: null, rested: true, flipAt: from + AUTO_SET_MS };
  if (past < AUTO_SET_MAX_MS) return { phase: 'doing', since: from, rested: false, flipAt: from + AUTO_SET_MAX_MS };
  return { phase: 'ready', since: null, rested: true, flipAt: null };
}

/**
 * 앱을 나갈 때 알림에 얹을 시간 — 화면과 같은 규칙(12/28 대표: "세트 들어가도 만약에 백그라운드 나가면 상단바에 띄워줘").
 *  · 세트 하는 중: 시작한 때부터. [시작]을 안 눌러도 화면이 '하는 중'으로 넘어갔으면 같은 때부터 센다
 *  · 세트 차례인데 방금 쉬는 시간이 끝났으면: 휴식이 끝난 때부터 — 나가 있는 동안은 앱이 멈춰 '하는 중'으로 못 바꾸니 미리 센다
 *  · 그 밖(첫 세트 앞, 10분 넘게 손대지 않음): 시간 없음
 */
export function noticeTime(p: PhaseIn): { doing: boolean; since: number | null } {
  const h = setPhase(p);
  if (h.phase === 'doing') return { doing: true, since: h.since };
  const late = p.restEndsAt ? p.now - p.restEndsAt : -1;
  return { doing: false, since: h.phase === 'ready' && h.rested && late >= 0 && late < AUTO_SET_MAX_MS ? p.restEndsAt : null };
}

/** [시작]을 누른 세트 — 기기에 저장되는 운동(session)에 같이 담긴다 */
export interface SetOn { ex: string; si: number; at: number }

/** 지금 할 세트(ex 의 si 번째)의 시작을 눌렀으면 그 시각. 다른 세트 · 깨진 값이면 null */
export function onAt(setOn: unknown, ex: string, si: number): number | null {
  const o = setOn as Partial<SetOn> | null | undefined;
  return o && o.ex === ex && o.si === si && typeof o.at === 'number' && Number.isFinite(o.at) && o.at > 0 ? o.at : null;
}
