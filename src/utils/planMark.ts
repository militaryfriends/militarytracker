/** 요금제 마크의 그림과 옆에 붙일 말(12/28) — 화면은 components/PlanMark.tsx */
import type { Subscription } from '../types';
import { daysLeft, subPhase } from './subscription';

/** 24×24 안의 갈매기줄 n 개 */
export function chevrons(n: 2 | 3): string {
  const [t, step] = n === 2 ? [5, 7.6] : [4.1, 6.1];
  const rise = 7;
  const y0 = (24 - (rise + t + step * (n - 1))) / 2;
  const f = (v: number) => String(Math.round(v * 100) / 100);
  let d = '';
  for (let k = 0; k < n; k++) {
    const y = y0 + k * step;
    d += `M12 ${f(y)}L22.5 ${f(y + rise)}V${f(y + rise + t)}L12 ${f(y + t)}L1.5 ${f(y + rise + t)}V${f(y + rise)}Z`;
  }
  return d;
}

/** 끝나는 날이 있는 사람에게만 남은 날 — 저절로 이어지는 구독이면 null(겁주지 않는다). 무료 체험 중에는 결제가 시작될 날이라 알려 준다 */
export function planNote(sub: Subscription, now = Date.now()): number | null {
  if (sub.status !== 'trial' && subPhase(sub, now) === 'renews') return null;
  return daysLeft(sub, now);
}
