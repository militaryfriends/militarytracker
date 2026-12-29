/** 단계 응원에 쓰는 셈(12/29) : 몇 주 연속인가 · 만난 지 몇 달인가. 순수 함수 */
const DAY = 86_400_000;
const no = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
/** 1970-01-05 가 월요일이다 */
const weekNo = (d: string): number => Math.floor((no(d) - 4) / 7);

/** 쉬어 간 주를 이만큼까지만 봐준다 */
const REST_WEEKS = 2;
/** 말해 줄 주 수 */
export const RUN_WEEKS: readonly number[] = [2, 4, 8, 12];
/**
 * 이번 주까지 한 주도 거르지 않고 운동한 주 수. 이번 주에 아직 안 했으면 0.
 * rests = 쉬어 간다고 말한 날들(utils/restDays.ts) : 그 주는 세지도 끊지도 않는다. 이어서 두 주까지만
 * full = 기기가 기록을 다 들고 있나. 아니면 가장 오래된 주까지 이어진 사람의 진짜 수를 모른다 : 그때는 0(모르는 숫자를 말하지 않는다)
 */
export function weekRun(dates: readonly string[], today: string, full: boolean, rests: readonly { from: string; back: string }[] = []): number {
  const weeks = new Set(dates.map(weekNo));
  const off = (w: number) => rests.some((r) => weekNo(r.from) <= w && Math.floor((no(r.back) - 5) / 7) >= w);
  let n = 0; let skip = 0; let w = weekNo(today);
  for (; weeks.has(w) || (off(w) && skip < REST_WEEKS); w--) { if (weeks.has(w)) { n++; skip = 0; } else skip++; }
  return !full && n > 0 && ![...weeks].some((x) => x < w) ? 0 : n;
}

/** 오늘이 만난 지 꼭 몇 달 되는 날인가. 아니면 0. 31일에 온 사람은 짧은 달의 마지막 날 */
export function monthsToday(first: string, today: string): number {
  const [y, m, d] = first.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  if (![y, m, d, ty, tm, td].every(Number.isFinite)) return 0;
  const n = (ty - y) * 12 + tm - m;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return n > 0 && td === Math.min(d, last) ? n : 0;
}
