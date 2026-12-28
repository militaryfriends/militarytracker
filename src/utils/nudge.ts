import { t as tx, tr } from '../i18n';
/**
 * 결석 알림 — 운동을 3일 넘게 빼먹으면 정해 둔 운동 시간에 부르고, 쉴수록 말이 세진다(2026-11-27 대표 지시).
 * 여기는 '언제 · 무슨 말'만 정한다(순수 함수 — 단위 테스트 대상). 실제 예약은 services/reminders.ts.
 *
 * 규칙
 *  · 마지막 운동 뒤 3 · 4 · 5 · 7 · 10 · 14일째, 사용자가 고른 시간에 한 번씩. 14일째가 마지막이다(그 뒤로는 부르지 않는다).
 *  · 세기: 끔 · 순한맛 · 매운맛. 매운맛은 헬스장 트레이너가 회원을 부르는 말투로 점점 세진다.
 *  · 문구 끝의 한마디는 밀리터리프렌즈가 쓴 말이다 — 실제 인물의 명언처럼 이름을 붙이지 않는다(출처를 확인 못 한 인용 금지).
 *  · 한국어는 본문을 한마디 모음에서 매번 다르게 고른다(12/26, utils/comebackLines.ts). 여기 본문은 다른 언어와 비상용이다.
 *  · 숫자 · 효과를 약속하는 말은 쓰지 않는다("3일이면 근손실" 같은 문구 금지).
 */

export type NudgeLevel = 'off' | 'mild' | 'hot';
/** 고를 수 있는 시간(시) — 밤 9시 이후 · 아침 7시 이전에는 부르지 않는다 */
export const NUDGE_HOURS = [7, 12, 18, 20] as const;
export type NudgeHour = (typeof NUDGE_HOURS)[number];
export const NUDGE_DAYS = [3, 4, 5, 7, 10, 14] as const;

export const NUDGE_DEFAULT: { level: NudgeLevel; hour: NudgeHour } = { level: 'mild', hour: 18 };

export const NUDGE_HOUR_LABEL: Record<NudgeHour, string> = { 7: '아침 7시', 12: '점심 12시', 18: '저녁 6시', 20: '저녁 8시' };
export const NUDGE_LEVEL_LABEL: Record<NudgeLevel, string> = { off: '끔', mild: '순한맛', hot: '매운맛' };

export interface Nudge {
  days: number;
  title: string;
  body: string;
}

/** 받침이 있으면 '이에요', 없으면 '예요' (영문 · 숫자로 끝나면 '예요') */
export function copula(word: string): string {
  const c = word.trim().charCodeAt(word.trim().length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? '이에요' : '예요';
  return '예요';
}

// 잠금화면은 본문을 4줄쯤에서 자른다 — 작은 폰(한 줄 18자)에서도 3줄 안에 들어가게 쓴다(테스트: fitsLockScreen).
// [제목, 본문, 오늘 할 운동 이름을 넣을 때의 본문(3일째만)]
const MILD: Record<number, [string, string, ((day: string) => string)?]> = {
  3: ['사흘 쉬었어요', '첫 종목만 해도 루틴이 다시 이어져요.', (d) => tx('오늘 차례는 {d}{copula}. 첫 종목만 해도 루틴이 이어져요.', { d, copula: copula(d) })],
  4: ['나흘째예요', '준비 운동 5분만 하고 나서 정해도 돼요.'],
  5: ['닷새째 비어 있어요', '계획은 그대로예요. 오늘 이어서 하면 돼요.'],
  7: ['일주일이 지났어요', '처음부터가 아니라 이어서예요. 가볍게 한 세션만 해요.'],
  10: ['열흘째예요', '루틴은 그대로 기다려요. 오늘은 10분만 해요.'],
  14: ['2주가 지났어요', '오늘이 마지막 알림이에요. 돌아오면 그 자리부터 다시 해요.'],
};

const HOT: Record<number, [string, string, ((day: string) => string)?]> = {
  3: ['회원님, 사흘째입니다', '운동하기로 한 시간입니다. 오늘은 나오십니까?', (d) => tx('오늘 차례는 {d}입니다. 나오십니까?', { d })],
  4: ['회원님, 나흘째입니다', '핑계는 접수하지 않습니다. 첫 종목만 하고 가십시오.'],
  5: ['닷새째 결석입니다', '기구는 그대로인데 회원님만 안 보입니다.'],
  7: ['일주일 무단결석', '목표 몸은 회원님이 정했습니다. 저는 기다리는 중입니다.'],
  10: ['열흘째. 슬슬 화가 납니다', '10분도 없다면 시간이 아니라 마음의 문제입니다.'],
  14: ['2주째. 마지막 호출입니다', '더는 부르지 않겠습니다. 돌아오면 말없이 다시 시작합니다.'],
};

/** 밀리터리프렌즈 한마디 — 날짜 단계마다 하나, 한 줄에 들어가게 */
const LINES: Record<number, string> = {
  3: '완벽한 날은 오지 않는다.',
  4: '오늘 한 세트가 내일의 기준.',
  5: '기록은 거짓말을 하지 않는다.',
  7: '지름길은 없다. 꾸준함이 길이다.',
  10: '의욕은 시작하면 따라온다.',
  14: '다시 서는 자리가 시작이다.',
};

/** 아픈 곳을 켜 둔 사람에게는 매운맛("핑계는 접수하지 않습니다")을 보내지 않는다 — 고른 설정은 그대로 두고 말만 순하게(12/25) */
export const nudgeLevelFor = (level: NudgeLevel, hurt: boolean): NudgeLevel => (hurt && level === 'hot' ? 'mild' : level);

/** 세기에 맞는 알림 6개(끔이면 빈 배열). dayName 을 주면 첫 알림에 오늘 할 운동 이름을 넣는다 */
export function nudgePlan(level: NudgeLevel, dayName?: string): Nudge[] {
  if (level === 'off') return [];
  const table = level === 'hot' ? HOT : MILD;
  return NUDGE_DAYS.map((days) => {
    const [title, text, withDay] = table[days];
    const line = dayName && withDay ? withDay(dayName) : text;
    // 알림 글은 앱의 Text 를 지나지 않는다 — 조각마다 고른 언어로(src/i18n)
    return { days, title: tr(title), body: `${tr(line)}\n“${tr(LINES[days])}”` };
  });
}

/**
 * 잠금화면 줄 수 어림 — 띄어쓰기에서만 줄을 바꾼다고 보고(keep-all), 한글 1칸 · 영문 · 숫자 · 기호 반 칸.
 * width = 한 줄에 들어가는 한글 글자 수.
 */
export function lockScreenLines(text: string, width = 18): number {
  const w = (s: string) => [...s].reduce((a, c) => a + (/[가-힣ㄱ-ㅎ“”]/.test(c) ? 1 : 0.55), 0);
  let lines = 0;
  for (const para of text.split('\n')) {
    let cur = 0;
    lines += 1;
    for (const word of para.split(' ')) {
      const ww = w(word);
      if (cur === 0) cur = ww;
      else if (cur + 0.55 + ww <= width) cur += 0.55 + ww;
      else { lines += 1; cur = ww; }
    }
  }
  return lines;
}

/**
 * 마지막 운동 시각 → 알림이 울릴 시각들. 이미 지난 시각은 뺀다(now 기준 1분 뒤부터).
 * 시각은 기기 현지 시간의 hour 시 정각.
 */
export function nudgeTimes(
  lastWorkoutIso: string, hour: number, now: number = Date.now(), week?: WeekHours | null,
): { days: number; at: Date }[] {
  const t = Date.parse(lastWorkoutIso);
  if (!Number.isFinite(t)) return [];
  const out: { days: number; at: Date }[] = [];
  for (const days of NUDGE_DAYS) {
    const d = new Date(t);
    d.setDate(d.getDate() + days);
    // 요일별 시간을 정했으면 그 요일의 시간에. 쉬는 요일은 "운동하기로 한 시간"이 아니니 부르지 않는다
    const h = week ? week[d.getDay()] : hour;
    if (h === null || h === undefined) continue;
    d.setHours(h, 0, 0, 0);
    if (d.getTime() > now + 60_000) out.push({ days, at: d });
  }
  return out;
}

// ─── 요일별 운동 시간 (2026-12-01 대표 지시: "월 00시 화 00시 이런 식으로") ─────────────
/** 일~토(Date.getDay 순서) 7칸 — 시(0~23) 또는 null(쉬는 날) */
export type WeekHours = readonly (number | null)[];
/** 화면 순서: 월 화 수 목 금 토 일 → getDay 값 */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEK_LABEL = ['일', '월', '화', '수', '목', '금', '토'] as const;
/** 고를 수 있는 시 — 새벽 5시 ~ 밤 10시 */
export const WEEK_HOUR_MIN = 5;
export const WEEK_HOUR_MAX = 22;

export const hourLabel = (h: number): string =>
  h === 0 ? '밤 12시' : h < 12 ? tx('오전 {h}시', { h }) : h === 12 ? '낮 12시' : tx('오후 {v}시', { v: h - 12 });

/** 주당 운동 일수 → 처음 채워 줄 요일(월요일부터 고르게) */
const DEFAULT_DAYS: Record<number, readonly number[]> = {
  1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6],
};
export function defaultWeek(daysPerWeek: number, hour: number): (number | null)[] {
  const on = DEFAULT_DAYS[Math.min(7, Math.max(1, Math.round(daysPerWeek) || 3))];
  return [0, 1, 2, 3, 4, 5, 6].map((d) => (on.includes(d) ? hour : null));
}

export function isWeekHours(v: unknown): v is (number | null)[] {
  return Array.isArray(v) && v.length === 7
    && v.every((h) => h === null || (Number.isInteger(h) && h >= WEEK_HOUR_MIN && h <= WEEK_HOUR_MAX));
}

/** "월 · 수 · 금 오후 6시" / 시간이 다르면 "월 오전 7시 · 수 오후 6시" */
export function weekSummary(week: WeekHours): string {
  const on = WEEK_ORDER.filter((d) => week[d] !== null && week[d] !== undefined);
  if (!on.length) return '운동하는 요일이 없어요';
  const hours = new Set(on.map((d) => week[d]));
  if (hours.size === 1) return `${on.map((d) => WEEK_LABEL[d]).join(' · ')} ${hourLabel(week[on[0]] as number)}`;
  return on.map((d) => `${WEEK_LABEL[d]} ${hourLabel(week[d] as number)}`).join(' · ');
}

/**
 * 운동 시간 알림이 울릴 시각 — 오늘부터 7일, 정해 둔 요일 · 시간에 한 번씩.
 *  · 오늘 이미 운동했으면 오늘은 부르지 않는다.
 *  · 마지막 운동 뒤 3일째부터는 결석 알림이 같은 시각에 울린다 → 겹치지 않게 여기서는 뺀다.
 *  · 앱을 열거나 운동을 기록할 때마다 다시 예약한다(7일 넘게 안 열면 결석 알림만 남는다).
 */
export function workoutTimes(week: WeekHours, lastWorkoutIso: string | null, now: number = Date.now()): Date[] {
  const last = lastWorkoutIso ? Date.parse(lastWorkoutIso) : NaN;
  const lastDay = Number.isFinite(last) ? new Date(last) : null;
  lastDay?.setHours(0, 0, 0, 0);
  const out: Date[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    const h = week[d.getDay()];
    if (h === null || h === undefined) continue;
    d.setHours(h, 0, 0, 0);
    if (d.getTime() <= now + 60_000) continue;
    if (lastDay) {
      const day0 = new Date(d);
      day0.setHours(0, 0, 0, 0);
      const gap = Math.round((day0.getTime() - lastDay.getTime()) / 86_400_000);
      if (gap === 0 || gap >= NUDGE_DAYS[0]) continue;
    }
    out.push(d);
  }
  return out;
}

/** 첫 운동 시간 알림에 부를 날 이름 — 오늘 울리면 오늘 할 날(회원이 바꿔 둔 날일 수 있다), 아니면 다음 차례 */
export const firstName = (at: Date, next: string | undefined, today: string | undefined, now: number = Date.now()): string | undefined =>
  (at.toDateString() === new Date(now).toDateString() ? today : next);

/** 운동 시간 알림 문구 — 첫 알림에만 오늘 차례 이름을 넣는다(그 뒤 차례는 운동하면 바뀐다) */
export function workoutNotice(dayName?: string): { title: string; body: string } {
  return {
    title: '운동하기로 한 시간이에요',
    body: dayName ? tx('오늘 차례는 {dayName}{copula}. 첫 종목부터 시작해요.', { dayName, copula: copula(dayName) }) : '첫 종목부터 시작해요. 루틴은 준비돼 있어요.',
  };
}

export function isNudgeLevel(v: unknown): v is NudgeLevel {
  return v === 'off' || v === 'mild' || v === 'hot';
}
export function isNudgeHour(v: unknown): v is NudgeHour {
  return (NUDGE_HOURS as readonly number[]).includes(v as number);
}
