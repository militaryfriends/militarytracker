/** 까닭을 글로 — 기록(utils/careLog.ts)과 화면의 오늘 운동을 견줘 맞는 말만 고른다. 순수 함수 */
import { WHY_LIGHT, WHY_MINS, WHY_PAIN, WHY_ROW, WHY_SAID } from '../data/careTalk';
import { exById } from '../data/exercises';
import { hurtsWhere, jointWords } from '../data/joints';
import { t, tr } from '../i18n';
import type { TodayWhy } from './careLog';
import { iGaOf } from './josa';
import type { FitResult } from './todayFit';

export const withGa = (k: string, w: string) => ({ [k]: w, v: iGaOf(w) });
export const nameOf = (id: string): string => tr(exById(id)?.n ?? '');

/** 오늘 운동 맨 위의 한 줄. 실제로 줄지 않았으면 줄였다고 하지 않는다 */
export function todayLine(w: TodayWhy, fit: Pick<FitResult, 'sec' | 'beforeSec' | 'swapped' | 'dropped' | 'items'>, mins: number | null): string | null {
  const cut = fit.sec < fit.beforeSec;
  if (w.light && cut) return t(WHY_LIGHT[w.light], { n: w.days ?? 0 });
  if (w.mins && cut && mins != null) return t(WHY_MINS[w.mins === 'busy' ? 'busy' : 'said'], { n: mins });
  if (!w.pain.length) return null;
  const hit = [...fit.swapped.map((x) => x.from), ...fit.dropped.filter((x) => x.why === 'pain').map((x) => x.id)].some((id) => hurtsWhere(id, w.pain).length);
  if (!hit) return null;
  // 종목 줄에 까닭이 적히면 위에서는 되풀이하지 않는다
  return fit.items.some((x) => x.from && hurtsWhere(x.from, w.pain).length) ? t(WHY_SAID) : t(WHY_PAIN, withGa('j', jointWords(w.pain)));
}
/** 바뀐 종목 줄의 까닭 — 이번에 말한 곳 때문일 때만 */
export function rowLine(w: TodayWhy | null, from: string): string | null {
  const js = w ? hurtsWhere(from, w.pain) : [];
  return js.length ? t(WHY_ROW, { ...withGa('j', jointWords(js)), ex: nameOf(from) }) : null;
}
