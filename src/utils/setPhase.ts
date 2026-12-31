/**
 * 지금 쉬는 중인지 · 세트 차례인지 · 세트를 하는 중인지(12/26 대표: "실제 세트를 하고 있는 중이라는 표시가 없어서 헷갈려").
 *  · rest  쉬는 중 — 큰 버튼은 'N세트 시작'(누르면 쉬는 시간이 끝난다)
 *  · ready 세트 차례 — 쉬는 시간이 끝났거나 이 종목의 첫 세트. 큰 버튼은 빨간 'N세트 시작'
 *  · doing 세트 하는 중 — 흐른 시간이 보이고 큰 버튼은 '세트 완료'
 * **하는 중이 되는 길은 [시작]을 누르는 것 하나뿐이다**(12/31 대표: "아직 시작도 안 눌렀는데 '세트 완료'로 바뀌어버리네").
 * 예전에는 쉬는 시간이 끝나고 20초가 지나면 저절로 넘어갔고, 무게 · 횟수 칸을 열면 시작 전에도 '세트 완료'가 떴다(padAct).
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
export type SetPhase = 'rest' | 'ready' | 'doing';
/** 앱을 나갈 때 알림에 '휴식이 끝난 지 얼마'를 얹는 것은 이만큼까지만 — 더 지났으면 운동을 쉬는 것으로 본다 */
export const REST_PAST_MAX_MS = 10 * 60_000;
/** '힘내요!'를 보여 주는 시간 */
export const CHEER_SEC = 6;

export interface PhaseIn {
  /** 휴식이 끝나는(끝난) 시각. 건너뛰었거나 쉰 적이 없으면 null */
  restEndsAt: number | null;
  /** 지금 할 세트의 [시작]을 누른 시각. 안 눌렀으면 null */
  on: number | null;
  now: number;
}
export interface PhaseOut {
  phase: SetPhase;
  /** doing: 세트를 시작한 시각 */
  since: number | null;
  /** ready: 방금 쉬는 시간이 끝나서 온 것 */
  rested: boolean;
}

export function setPhase({ restEndsAt, on, now }: PhaseIn): PhaseOut {
  if (restEndsAt && restEndsAt > now) return { phase: 'rest', since: null, rested: false };
  if (on && on <= now + 1000) return { phase: 'doing', since: Math.min(on, now), rested: false };
  return { phase: 'ready', since: null, rested: !!restEndsAt };
}

/**
 * 무게 · 횟수를 맞추는 칸(굴림자 · 숫자판)의 빨간 버튼이 하는 일(12/31).
 *  · done  '세트 완료' — [시작]을 누르고 하는 중인 바로 그 세트를 맞출 때만
 *  · start 'N세트 시작' — 지금 할 차례인 세트. 맞추고 바로 시작한다
 *  · ok    '확인'(닫기만) — 쉬는 중(타이머는 그대로) · 다른 세트를 미리 맞출 때 · 이미 끝낸 세트를 고칠 때
 */
export type PadAct = 'done' | 'start' | 'ok';
export function padAct(o: { phase: SetPhase; setDone: boolean; /** 지금 할 세트인가 */ mine: boolean }): PadAct {
  if (o.setDone || !o.mine || o.phase === 'rest') return 'ok';
  return o.phase === 'doing' ? 'done' : 'start';
}

/**
 * 앱을 나갈 때 알림에 얹을 시간 — 화면과 같은 규칙(12/28 대표: "세트 들어가도 만약에 백그라운드 나가면 상단바에 띄워줘").
 *  · 세트 하는 중([시작]을 눌렀다): 시작한 때부터
 *  · 세트 차례인데 방금 쉬는 시간이 끝났으면: 휴식이 끝난 때부터(글자는 '세트 차례' 그대로)
 *  · 그 밖(첫 세트 앞, 10분 넘게 손대지 않음): 시간 없음
 */
export function noticeTime(p: PhaseIn): { doing: boolean; since: number | null } {
  const h = setPhase(p);
  if (h.phase === 'doing') return { doing: true, since: h.since };
  const late = p.restEndsAt ? p.now - p.restEndsAt : -1;
  return { doing: false, since: h.phase === 'ready' && h.rested && late >= 0 && late < REST_PAST_MAX_MS ? p.restEndsAt : null };
}

/** [시작]을 누른 세트 — 기기에 저장되는 운동(session)에 같이 담긴다 */
export interface SetOn { ex: string; si: number; at: number }

/** 지금 할 세트(ex 의 si 번째)의 시작을 눌렀으면 그 시각. 다른 세트 · 깨진 값이면 null */
export function onAt(setOn: unknown, ex: string, si: number): number | null {
  const o = setOn as Partial<SetOn> | null | undefined;
  return o && o.ex === ex && o.si === si && typeof o.at === 'number' && Number.isFinite(o.at) && o.at > 0 ? o.at : null;
}
