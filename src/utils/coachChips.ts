/**
 * AI 코치 첫 화면의 빠른 질문(칩) 고르기(12/21) — 기기에 있는 상태만 보고 3~4개를 고른다. 서버를 읽지 않는다.
 *
 * 예전: 언제나 같은 4개(BASE). 지금: 오늘 운동을 끝냈는지 · 오늘 먹은 것 · 체크인 날에 맞춰 순서와 선택을 바꾼다.
 * 아무 조건에도 안 걸리면 예전 4개가 예전 순서 그대로 나온다.
 *
 * 칩은 누르면 그 글자가 그대로 코치에게 간다. 그래서 코치(서버 aiCoach)가 답할 재료를 가진 질문만 둔다:
 *  · 코치는 운동 기록 · 체중 · 플랜 · 프로젝트 · 체크인을 읽는다. 식사 기록은 회원이 '코치가 식단 기록 보기'를 켰을 때만 읽는다(12/25).
 *    켠 회원에게만 '이번 주 식단 어땠어?'를 낸다(기록한 날 3일부터 — 서버가 판정하는 최소와 같다).
 *    → 먹은 양에 따라 고르는 칩에도 숫자를 넣지 않는다(코치가 확인할 수 없는 '남은 kcal'를 말하게 하지 않는다).
 *  · '오늘 운동 기록 어땠어?' — '기록'이 들어가야 코치가 종목별 최근 3번 추이와 판정을 받는다(서버 signals.ts 의 LIFT_Q).
 *  · '오늘 많이 먹었는데 어떡하지?' — 서버 안내에 과식했다는 말에 답하는 규칙이 있다(비난하지 않고 다음 끼니를 평소대로).
 *  · '요즘 잘하고 있어?' — 진행 질문(체중 판정 + 운동 판정). 체크인이 가깝거나 지났을 때 고른다.
 *    체크인 날짜를 묻는 칩은 두지 않는다 — 서버는 '마지막 체크인 뒤 28일'로 세고 앱은 28일 칸으로 세서(progress.ts) 며칠이 어긋날 수 있다.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** 칩 문구 — 사용자의 말투. 앞의 4개는 예전부터 있던 것(문구 그대로) */
export const CHIP = {
  kcal: '내 하루 칼로리 얼마야?',
  eatNow: '지금 뭐 먹어야 해?',
  afterWorkout: '운동 후에 뭐 먹을까?',
  todayWorkout: '오늘 운동 뭐 하지?',
  /** 오늘 운동을 끝냈을 때 — 돌아보기 */
  review: '오늘 운동 기록 어땠어?',
  /** 오늘 먹은 양이 하루 기준을 많이 넘었을 때 */
  ate: '오늘 많이 먹었는데 어떡하지?',
  /** 체크인이 가깝거나 지났을 때 */
  progress: '요즘 잘하고 있어?',
  /** 식단 기록 보기를 켰고 지난 7일에 기록이 쌓였을 때 */
  diet: '이번 주 식단 어땠어?',
} as const;

/** 아무 조건에도 안 걸릴 때의 4개(예전 고정 질문, 순서 그대로) */
export const BASE: readonly string[] = [CHIP.kcal, CHIP.eatNow, CHIP.afterWorkout, CHIP.todayWorkout];

/** 한 번에 보이는 칩 수 */
export const CHIP_MAX = 4;
/** '많이 넘었다' — 오늘 먹은 양이 하루 기준의 110% 이상 */
export const OVER_RATIO = 1.1;
/** '많이 남았다' — 저녁 시간대(17시 이후)인데 하루 기준의 절반 이상이 남았다 */
export const LEFT_RATIO = 0.5;
export const EVENING_HOUR = 17;
/** 체크인이 가깝다 — 3일 안(D-3 ~ D-day) · 지났다 */
export const CHECKIN_NEAR_DAYS = 3;
/** 지난 7일 식단을 물어볼 만한 기록 — 서버 판정 기준(functions coach/diet.ts DIET_MIN_DAYS)과 같게 */
export const DIET_DAYS = 3;

export interface CoachChipState {
  /** 오늘 운동을 끝냈다 — 유산소만 한 날은 아직(utils/stats.ts doneToday, 오늘 탭과 같다) */
  workoutDone: boolean;
  /** 오늘 식사 기록 수(이 기기가 아는 것) */
  mealCount: number;
  /** 오늘 먹은 kcal — 식사 기록의 합 */
  eaten: number;
  /** 하루 기준 kcal — 신체 정보가 없어 모르면 null */
  target: number | null;
  /** 지금 시(0~23, 기기 현지) */
  hour: number;
  /** 다음 체크인까지 남은 날(0 이하 = 할 때가 됐다) — 진행 중인 프로젝트가 없거나 기간이 끝났으면 null */
  checkinDueIn: number | null;
  /** 지난 7일 가운데 식단을 기록한 날 — '코치가 식단 기록 보기'를 끈 회원은 0(없으면 0) */
  dietDays?: number;
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 지금 상태에 맞는 빠른 질문 — 3~4개, 앞에 있을수록 지금 상황에 가까운 질문 */
export function coachChips(st: CoachChipState): string[] {
  const done = st.workoutDone === true;
  const target = fin(st.target) && st.target > 0 ? st.target : null;
  const eaten = fin(st.eaten) && st.eaten > 0 ? st.eaten : 0;
  const hasMeal = fin(st.mealCount) && st.mealCount > 0;
  const hour = fin(st.hour) ? st.hour : 0;
  // 기준을 모르면 넘었는지 · 남았는지 말하지 않는다. 경계는 kcal 단위로 반올림(2,200 × 1.1 이 2,420.0000000000005 가 되지 않게)
  const over = target != null && hasMeal && eaten >= Math.round(target * OVER_RATIO);
  const muchLeft = target != null && hasMeal && !over && hour >= EVENING_HOUR && target - eaten >= Math.round(target * LEFT_RATIO);
  const checkin = fin(st.checkinDueIn) && st.checkinDueIn <= CHECKIN_NEAR_DAYS;

  // 앞에 세울 것(상황에 맞는 질문)과 뺄 것(지금은 맞지 않는 질문)
  const lead: string[] = [];
  const drop = new Set<string>();
  if (done) {
    lead.push(CHIP.review, CHIP.afterWorkout);
    // 오늘 운동은 이미 했다
    drop.add(CHIP.todayWorkout);
  }
  if (over) {
    lead.push(CHIP.ate);
    // 기준을 넘긴 날에 '뭐 먹을까'를 먼저 내밀지 않는다
    drop.add(CHIP.eatNow);
    drop.add(CHIP.afterWorkout);
  }
  if (checkin) lead.push(CHIP.progress);
  if (fin(st.dietDays) && st.dietDays >= DIET_DAYS) lead.push(CHIP.diet);
  // 오늘 기록이 없거나, 저녁인데 많이 남았다 — 지금 먹을 것부터
  if (!hasMeal || muchLeft) lead.push(CHIP.eatNow);

  const out = [...new Set([...lead, ...BASE])].filter((c) => !drop.has(c));
  // 넘치면 지금 상황과 가장 먼 것부터 뺀다 — 운동 전의 '운동 후 식사', 그다음 상황과 무관한 '하루 칼로리'
  const trim = [...(done ? [] : [CHIP.afterWorkout]), CHIP.kcal];
  for (const c of trim) {
    if (out.length <= CHIP_MAX) break;
    const i = out.indexOf(c);
    if (i >= 0) out.splice(i, 1);
  }
  return out.slice(0, CHIP_MAX);
}
