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
  /** 알림의 [세트 완료] 한 번으로 기록되는가 — 화면의 ✓ 와 같은 조건(무게나 횟수 중 하나는 있어야 한다) */
  oneTap: boolean;
}

/** 다음에 할 세트. 이 종목의 세트를 다 끝냈으면 null */
export function nextSet(
  sets: readonly PadSet[],
  refs: readonly { w: number; r: number }[] | null | undefined,
  showW: boolean,
): NextSet | null {
  const si = sets.findIndex((st) => !st.done);
  if (si < 0) return null;
  const st = sets[si];
  const w = padTidy(st.w) || (showW ? setHint(sets, refs, si, 'w').v : '');
  const r = padTidy(st.r) || setHint(sets, refs, si, 'r').v;
  return { si, w, r, oneTap: !!(w || r) };
}

/** '80kg × 10회' · '10회' · '80kg' · ''(값 없음). unit = '회' 또는 '초'(앱 언어로 바꾼 글자) */
export function setLine(w: string, r: string, unit: string): string {
  if (w && r) return `${w}kg × ${r}${unit}`;
  if (r) return `${r}${unit}`;
  return w ? `${w}kg` : '';
}

/** epoch ms → 그 기기 시각 'HH:MM:SS' — '휴식이 22:41:30 에 끝나요' */
export function clockAt(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 알림의 [+30초]: 쉬는 중이면 남은 시간에 더하고(left), 이미 끝났으면 30초를 새로 잰다 */
export function moreRest(restEndsAt: number | null | undefined, now: number): { left: number } | 'start' {
  const left = restEndsAt ? Math.round((restEndsAt - now) / 1000) : 0;
  return left > 0 ? { left } : 'start';
}
