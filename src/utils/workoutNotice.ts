/**
 * 상단바(알림)에서 운동 이어 가기(12/23 대표: "유튜브 보면서도 바로 알림 오거나 체크", "상단바에서 한 종목을 끝낼 수 있게").
 * 알림에 쓰는 글과 '버튼 한 번으로 기록되는가' 판정만 둔다 — 알림을 띄우는 곳은 services/reminders.ts, 붙이는 곳은 SessionPlayer.
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
import { padTidy, setHint, type PadSet } from './setPad';

export interface NextSet {
  /** 아직 완료하지 않은 첫 세트(0 부터) */
  si: number;
  /** 기록될 무게 · 횟수 — 칸에 적은 값, 없으면 화면에 흐리게 보이던 값(지난 기록 · 오늘 앞 세트) */
  w: string;
  r: string;
  /**
   * 알림의 [세트 완료] 한 번으로 기록되는가 — 무게나 횟수 중 하나는 있어야 한다.
   * 횟수가 계획에서 깔아 둔 값뿐(fromPlan)이면 무게를 적었어도 한 번에 기록하지 않는다 — 내가 적거나 해 본 숫자가 아니라,
   * 굴림자에서 그 숫자를 보고 눌러야 한다(src/utils/setPad.ts planGate).
   */
  oneTap: boolean;
  /** 횟수가 계획의 낮은 쪽 값에서 왔다(지난 기록 · 오늘 앞 세트 · 적은 값이 없다) */
  fromPlan: boolean;
}

/** 다음에 할 세트. 이 종목의 세트를 다 끝냈으면 null */
export function nextSet(
  sets: readonly PadSet[],
  refs: readonly { w: number; r: number }[] | null | undefined,
  showW: boolean,
  planR = 0,
): NextSet | null {
  const si = sets.findIndex((st) => !st.done);
  if (si < 0) return null;
  const st = sets[si];
  const w = padTidy(st.w) || (showW ? setHint(sets, refs, si, 'w').v : '');
  const typed = padTidy(st.r);
  const hint = typed ? null : setHint(sets, refs, si, 'r', planR);
  const r = typed || hint?.v || '';
  const fromPlan = !!hint?.plan;
  return { si, w, r, oneTap: !fromPlan && !!(w || r), fromPlan };
}

/**
 * 운동 화면 아래 큰 버튼이 하는 일(12/24 — 실제 운동 순서로 화면을 걸어 보니 세트마다 누르는 '완료'가 목록 안 작은 칸이라
 * 다음 줄이 아래 버튼 뒤에 가려졌고, 엄지 자리의 큰 버튼은 '다음 종목'이었다).
 *  · next  — 이 종목의 세트를 다 끝냈다(다음 종목 · 운동 완료 버튼을 보인다)
 *  · enter — 기록할 값이 비어 있다. 그 칸(f)의 굴림자를 연다. 무게를 쓰는 종목(needW)은 무게부터, 그다음 횟수.
 *            횟수가 계획에서 깔아 둔 값뿐(fromPlan)일 때도 횟수 굴림자를 연다 — 그 숫자에서 시작해 한 만큼 맞추고 기록한다
 *  · done  — 화면에 보이는 값 그대로 한 번에 기록한다(✓ 와 같은 길)
 * needW = 무게 칸이 보이고 맨몸 종목이 아닐 때. 맨몸 종목에 중량 칸을 열어 둔 경우엔 무게가 비어도 기록된다.
 */
export type MainStep = { kind: 'next' } | { kind: 'enter'; si: number; f: 'w' | 'r' } | { kind: 'done'; si: number };
export function mainStep(nxt: NextSet | null, needW: boolean): MainStep {
  if (!nxt) return { kind: 'next' };
  if (needW && !nxt.w) return { kind: 'enter', si: nxt.si, f: 'w' };
  if (!nxt.r || nxt.fromPlan) return { kind: 'enter', si: nxt.si, f: 'r' };
  return { kind: 'done', si: nxt.si };
}

/** 큰 버튼이 연달아 눌려 다음 세트까지 기록되는 것을 막는다 — 방금 기록한 뒤 gapMs 안의 누름은 받지 않는다 */
export const MAIN_TAP_GAP_MS = 1000;
export function tooSoon(lastAt: number, now: number, gapMs = MAIN_TAP_GAP_MS): boolean {
  return now - lastAt < gapMs;
}

/** '80kg × 10회' · '10회' · '80kg' · ''(값 없음). unit = '회' 또는 '초'(앱 언어로 바꾼 글자) */
export function setLine(w: string, r: string, unit: string): string {
  if (w && r) return `${w}kg × ${r}${unit}`;
  if (r) return `${r}${unit}`;
  return w ? `${w}kg` : '';
}

/**
 * epoch ms → 그 기기 시각. 12시간 표기 + 오전/오후 — '휴식 중 · 오후 10:41:30에 끝나요'.
 * 24시간 'HH:MM:SS' 로 쓰면 자정 뒤에 "00:10:08에 끝나요"가 10분 8초짜리 타이머처럼 읽혔다(12/25 에뮬레이터, 상태 표시줄은 12:10).
 */
export function clockAt(ms: number): { pm: boolean; t: string } {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  const h = d.getHours();
  return { pm: h >= 12, t: `${h % 12 === 0 ? 12 : h % 12}:${p(d.getMinutes())}:${p(d.getSeconds())}` };
}

/** 알림의 [+30초]: 쉬는 중이면 남은 시간에 더하고(left), 이미 끝났으면 30초를 새로 잰다 */
export function moreRest(restEndsAt: number | null | undefined, now: number): { left: number } | 'start' {
  const left = restEndsAt ? Math.round((restEndsAt - now) / 1000) : 0;
  return left > 0 ? { left } : 'start';
}

/**
 * 휴식 칸에 고리를 그릴 자리가 있는가(12/24 대표 폰 360dp — '건너뛰기'가 칸 밖으로 나갔다).
 * 칸 안쪽 폭 = 화면 폭 − 56(바깥 여백 16×2 + 칸 여백 12×2). 여기에 고리(52 + 간격 10)와 시간 · −15초 · +15초 · 건너뛰기(글자 배율 1 에서 약 264)가
 * 다 들어갈 때만 고리를 그린다. 남은 시간과 버튼이 먼저다 — 고리는 숫자가 이미 말하는 것을 한 번 더 그릴 뿐.
 */
export function restRingFits(screenW: number, fontScale = 1): boolean {
  const fs = Math.min(Math.max(fontScale || 1, 1), 1.2);
  return screenW - 56 >= 62 + 264 * fs;
}
