import { CARDIO_DAY_IDX } from '../data/cardio';
import { EX, exForLog, Part, PART_ALL, PART_ORDER } from '../data/exercises';
import { Plan, WorkoutLog, PartVolume, SetDetail, UserStats } from '../types';
import { localDate } from '../services/workoutService';
import { t } from '../i18n';
import { isPt, trained } from './pt';

// ─── 주간 계산 (월요일 시작) ───────────────────────────────────────────────
export function mondayOf(d: Date = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}

export function weekDates(d: Date = new Date()): string[] {
  const mon = mondayOf(d);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(mon);
    day.setDate(mon.getDate() + i);
    return localDate(day);
  });
}

/** 이번 주 월~일 운동 여부 — 로그에서 계산하므로 앱을 껐다 켜도 유지된다 */
export function weekStreak(logs: WorkoutLog[], at?: Date): boolean[] {
  const dates = weekDates(at);
  const done = new Set(logs.map((l) => l.date));
  return dates.map((d) => done.has(d));
}

export function currentStreakDays(logs: WorkoutLog[]): number {
  if (!logs.length) return 0;
  const done = new Set(logs.map((l) => l.date));
  let streak = 0;
  const cursor = new Date();
  if (!done.has(localDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  for (;;) {
    if (!done.has(localDate(cursor))) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** 자정을 넘겨 끝낸 운동을 '오늘 끝냈다' 로 보는 시간 */
const LATE_MS = 4 * 3_600_000;
/**
 * 밤에 시작해 자정을 넘겨 끝낸 운동 — 기록은 시작한 날(어제)에 들어간다. 끝낸 지 네 시간 안이면 아직 그날로 본다(12/31:
 * 일요일 밤에 주 4번째를 채우고 월요일 0시 11분에 끝냈더니 홈이 '0 / 4일' 과 다음 운동 '시작' 이었다). 없으면 null
 */
export const lateFinish = (logs: readonly WorkoutLog[], now = Date.now()): WorkoutLog | null => {
  const today = localDate(new Date(now));
  return logs.find((l) => {
    const end = Date.parse(l.createdAt);
    return l.dayIdx !== CARDIO_DAY_IDX && l.totalSets > 0 && l.date < today && now >= end && now - end < LATE_MS && localDate(new Date(end)) === today && l.date === localDate(new Date(end - 86_400_000));
  }) ?? null;
};

/** 오늘 루틴 운동을 끝냈나 — 유산소만 한 날은 아니다(코치에게 '오늘은 끝냈다' 를 알릴 때 · 끝낸 날의 시간 · 컨디션 버튼을 숨길 때). 날짜는 기록에 적힌 날짜와 같은 기준이다 */
export const doneToday = (logs: readonly WorkoutLog[]): boolean => {
  const day = localDate();
  return logs.some((l) => l.date === day && l.dayIdx !== CARDIO_DAY_IDX && trained(l)) || !!lateFinish(logs);
};
/** 그때(ms) 이미 그날 루틴 운동을 끝낸 뒤였나 — 운동 전에 코치에게 한 "오늘은 …" 과 끝내고 돌아본 "오늘은 …" 을 가린다 */
export const doneBy = (logs: readonly WorkoutLog[], at: number): boolean => {
  const day = localDate(new Date(at));
  return logs.some((l) => l.date === day && l.dayIdx !== CARDIO_DAY_IDX && trained(l) && Date.parse(l.createdAt) <= at);
};

// ─── 다음 운동 데이 ────────────────────────────────────────────────────────
export function nextDayIdx(logs: WorkoutLog[], plan: Plan | null): number {
  if (!plan?.days.length) return 0;
  return skipEmptyDay(plan, nextDayRaw(logs, plan));
}

/**
 * 종목이 0개인 요일은 건너뛴다(7차 새2) — 예전 앱에서 묶음을 떼어 빈 날이 서버에 남은 사람도 홈 '시작'이 먹통이 되지 않게.
 * 모든 요일이 비었으면 그대로 둔다(화면이 '플랜 없음'처럼 다룬다).
 */
function skipEmptyDay(plan: Plan, idx: number): number {
  const len = plan.days.length;
  for (let k = 0; k < len; k++) {
    const i = (idx + k) % len;
    if ((plan.days[i]?.ids?.length ?? 0) > 0) return i;
  }
  return idx;
}

function nextDayRaw(logs: WorkoutLog[], plan: Plan): number {
  const len = plan.days.length;
  // 플랜 요일에 이어지는 가장 최근 기록 — '지금 한 번만 하기'(dayIdx −1, 플랜에 없는 이름) 기록은 건너뛴다(11/28)
  for (const last of logs) {
    if (last.dayIdx < 0) continue;
    // 이름 없는 옛 기록은 번호를 믿는다
    if (!last.dayName) return last.dayIdx < len ? (last.dayIdx + 1) % len : 0;
    // 번호 자리의 이름이 다르면 플랜이 바뀐 것 — 이름으로 찾고, 없으면 새 플랜이니 1일차부터(11/30 검수 M1)
    const idx = plan.days[last.dayIdx]?.name === last.dayName
      ? last.dayIdx : plan.days.findIndex((d) => d.name === last.dayName);
    return idx >= 0 ? (idx + 1) % len : 0;
  }
  return 0;
}

// ─── 볼륨 집계 ─────────────────────────────────────────────────────────────
const emptyVolume = (): PartVolume =>
  PART_ALL.reduce((acc, p) => ({ ...acc, [p]: 0 }), {} as PartVolume);

/** 화면에 늘어놓을 부위 — 늘 보이는 일곱에, 전완 · 전신은 한 적이 있을 때만 붙인다. 몸풀기는 균형과 상관없어 넣지 않는다 */
export const shownParts = (...vols: readonly PartVolume[]): Part[] =>
  PART_ALL.filter((p) => PART_ORDER.includes(p) || (p !== 'warm' && vols.some((v) => v[p] > 0)));

/** weekOnly = 이번 주 월~일, lastWeek = 지난주 월~일(주간 리포트의 "지난주 대비") */
type WeekOpts = { weekOnly?: boolean; lastWeek?: boolean; /** 어느 주의 — 안 주면 이번 주 */ at?: Date };
function weekFilter(opts: WeekOpts): ((date: string) => boolean) {
  if (opts.lastWeek) {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    const w = new Set(weekDates(d));
    return (date) => w.has(date);
  }
  if (opts.weekOnly) {
    const w = new Set(weekDates(opts.at));
    return (date) => w.has(date);
  }
  return () => true;
}

export function setsByPart(logs: WorkoutLog[], opts: WeekOpts = {}): PartVolume {
  const acc = emptyVolume();
  const inWeek = weekFilter(opts);
  logs.forEach((l) => {
    if (!inWeek(l.date)) return;
    l.exercises.forEach((x) => {
      const e = exForLog(x.id);
      if (!e) return;
      acc[e.part] += x.sets;
    });
  });
  return acc;
}

export function weakestPart(vol: PartVolume): Part | null {
  const entries = PART_ORDER.map((p) => [p, vol[p]] as const);
  if (entries.every(([, v]) => v === 0)) return null;
  return entries.reduce((a, b) => (a[1] <= b[1] ? a : b))[0];
}

/**
 * '다음 주 1종목 추가'를 말할 부위 — 이번 주 운동(플랜의 날 수)을 다 마친 뒤에만.
 * 그 전에는 아직 차례가 안 온 부위가 늘 '가장 적은 부위'다: 월요일에 가슴을 한 사람에게 "등을 더 하세요"가 떴다(12/25).
 */
export function partToAdd(logs: WorkoutLog[], planDays: number): Part | null {
  const week = new Set(weekDates());
  const done = new Set(logs.filter((l) => week.has(l.date) && l.totalSets > 0).map((l) => l.date)).size;
  return planDays > 0 && done >= planDays ? weakestPart(setsByPart(logs, { weekOnly: true })) : null;
}

export function totalSets(logs: WorkoutLog[], opts: WeekOpts = {}): number {
  const inWeek = weekFilter(opts);
  return logs.filter((l) => inWeek(l.date)).reduce((a, l) => a + l.totalSets, 0);
}

export function totalVolume(logs: WorkoutLog[], opts: WeekOpts = {}): number {
  const inWeek = weekFilter(opts);
  return logs.filter((l) => inWeek(l.date)).reduce((a, l) => a + l.totalVolume, 0);
}

// ─── 종목별 기록 ───────────────────────────────────────────────────────────
export function lastRecordOf(
  logs: WorkoutLog[],
  exId: string
): { sets: number; volume: number } | null {
  for (const l of logs) {
    if (isPt(l)) continue; // PT 는 무게를 안 적는다 — '지난번 0kg' 로 보이지 않게
    const hit = l.exercises.find((x) => x.id === exId);
    if (hit) return { sets: hit.sets, volume: hit.volume };
  }
  return null;
}

/** 가장 최근에 이 종목을 한 날의 세트별 수치 — 세션 중 "지난 기록" 표시용 */
export function lastSetsOf(
  logs: WorkoutLog[],
  exId: string,
  /** 가볍게 한 날들 — 그 전 기록이 있으면 건너뛴다. 하루 낮춰 든 무게가 다음 운동의 기본값이 되지 않게(12/25) */
  lightDays: readonly string[] = [],
): { date: string; detail: SetDetail[] } | null {
  let light: { date: string; detail: SetDetail[] } | null = null;
  for (const l of logs) {
    const hit = l.exercises.find((x) => x.id === exId);
    if (!hit?.detail?.length) continue;
    const one = { date: l.date, detail: hit.detail };
    if (!lightDays.includes(l.date)) return one;
    light ??= one;
  }
  return light;
}

/** 지난번 그 종목에서 가장 무거웠던 세트 — 루틴의 무게 · 횟수 칸에 흐리게 보여 준다 */
export function topSetOf(logs: WorkoutLog[], exId: string): SetDetail | null {
  const d = lastSetsOf(logs, exId)?.detail;
  return d ? d.reduce((a, b) => (b.w > a.w ? b : a)) : null;
}

/** 초로 재는 종목인가(플랭크 · 파머스 워크) — 이 종목의 기록 r 은 횟수가 아니라 초다 */
export const isTimed = (exId: string): boolean => !!exForLog(exId)?.r.includes('초'); // i18n-skip

const FIRST = new Set(EX.map((e) => e.id));
/**
 * 코치에게 보내는 종목 이름표의 열쇠. 12/26 에 늘린 종목 가운데 초로 재는 것(파머스 워크)만 '_sec' 를 붙인다 —
 * 아직 그 종목을 모르는 서버는 초를 횟수로 읽어 "28kg × 40회, 개인 기록" 이라고 말한다. 모르는 열쇠면 그 종목 이야기를 안 하고,
 * 새 서버(functions/src/coach/signals.ts nameOf)는 알아듣는다.
 */
export const coachKey = (exId: string): string => (isTimed(exId) && !FIRST.has(exId) ? `${exId}_sec` : exId);

/** Epley 추정 1RM */
export const e1rm = (w: number, r: number): number => (w > 0 && r > 0 ? w * (1 + r / 30) : 0);

/**
 * 세트 점수 — 개인 기록 비교의 단일 기준.
 * 무게가 있으면 추정 1RM, 맨몸·시간 종목(무게 0)은 반복/초 그 자체.
 * 무게를 들고 버티는 종목(timed)은 무게가 먼저, 같은 무게면 더 오래 — 초를 횟수로 보고 1RM 을 지어내지 않는다.
 * 두 종류를 섞어 비교할 일은 없다(같은 종목은 늘 같은 종류다).
 */
export const setScore = (d: SetDetail, timed = false): number => {
  if (timed && d.w > 0) return d.r > 0 ? d.w * 1e4 + Math.min(d.r, 9999) : 0;
  return d.w > 0 ? e1rm(d.w, d.r) : d.r > 0 ? d.r : 0;
};

/** 후보 중 최고 세트. 점수 0(빈 세트)은 후보에서 뺀다 */
export function bestSet(cands: SetDetail[], timed = false): SetDetail | undefined {
  let best: SetDetail | undefined;
  for (const d of cands) {
    if (setScore(d, timed) <= 0) continue;
    if (!best || setScore(d, timed) > setScore(best, timed)) best = d;
  }
  return best;
}

/**
 * 이 종목의 역대 최고 세트.
 * 앱은 최근 로그 일부만 들고 있으므로 users.stats.pr(서버 요약)이 있으면 그것과 합쳐 본다.
 */
export function personalBest(logs: WorkoutLog[], exId: string, stats?: UserStats | null): SetDetail | null {
  const cands: SetDetail[] = [];
  const stored = stats?.pr?.[exId];
  if (stored) cands.push({ w: stored.w, r: stored.r });
  logs.forEach((l) => {
    l.exercises
      .filter((x) => x.id === exId)
      .forEach((x) => cands.push(...(x.best ? [x.best] : x.detail ?? [])));
  });
  return bestSet(cands, isTimed(exId)) ?? null;
}

/** 이번 로그에서 개인 기록을 갱신한 종목 id 목록 */
export function prIdsIn(
  newLog: { exercises: WorkoutLog['exercises'] },
  past: WorkoutLog[],
  stats?: UserStats | null
): string[] {
  return newLog.exercises
    .filter((x) => {
      const timed = isTimed(x.id);
      if (!x.best || setScore(x.best, timed) <= 0) return false;
      const prev = personalBest(past, x.id, stats);
      return !prev || setScore(x.best, timed) > setScore(prev, timed);
    })
    .map((x) => x.id);
}

/** 로그 저장 후 users.stats 갱신값 — 오래된 PR 과 누적치를 최근 로그 밖에서도 유지한다 */
export function nextStats(
  prev: UserStats | null | undefined, log: WorkoutLog, past: WorkoutLog[],
  /** countLog false = 나눠 담은 기록의 이어진 조각(logSplit.isSplitPart) — 운동 횟수는 더하지 않는다(12/21 통합 검수 S3-2) */
  opts: { countLog?: boolean } = {},
): UserStats {
  const pr = { ...(prev?.pr ?? {}) };
  for (const x of log.exercises) {
    const timed = isTimed(x.id);
    if (!x.best || setScore(x.best, timed) <= 0) continue;
    const cur = personalBest(past, x.id, prev);
    if (!cur || setScore(x.best, timed) > setScore(cur, timed)) pr[x.id] = { w: x.best.w, r: x.best.r, date: log.date };
  }
  // 누적치는 서버 요약이 없던 계정이면 들고 있는 로그로 초기화한다
  const baseLogs = prev?.totalLogs ?? past.length;
  const baseVol = prev?.totalVolume ?? past.reduce((a, l) => a + l.totalVolume, 0);
  return {
    pr,
    totalLogs: baseLogs + (opts.countLog === false ? 0 : 1),
    totalVolume: baseVol + log.totalVolume,
  };
}

// ─── 포맷 ──────────────────────────────────────────────────────────────────
export const fmtDuration = (sec: number): string => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? t('{m}분 {s}초', { m, s }) : t('{s}초', { s });
};

export const fmtClock = (sec: number): string =>
  `${String(Math.floor(Math.max(0, sec) / 60)).padStart(2, '0')}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;

export const fmtVolume = (kg: number): string =>
  kg >= 1000 ? `${(kg / 1000).toFixed(1)}t` : `${Math.round(kg)}kg`;

/** 세트 하나 '60×8' · '12회' · 버티는 종목은 '45초' · '20×40초' */
export const fmtSetDetail = (d: SetDetail, timed = false): string => {
  const r = timed ? t('{s}초', { s: d.r }) : '';
  return d.w > 0 ? `${d.w}×${r || d.r}` : r || t('{r}회', { r: d.r });
};
/** 한 종목의 세트들 — '60×8  60×8' */
export const fmtSets = (exId: string, detail: readonly SetDetail[]): string => {
  const timed = isTimed(exId);
  return detail.map((d) => fmtSetDetail(d, timed)).join('  ');
};
/** 최고 기록 한 줄 — '60kg × 8' · '20kg × 40초' · '45초' */
export const fmtBest = (exId: string, d: SetDetail): string => {
  const timed = isTimed(exId);
  const r = timed ? t('{s}초', { s: d.r }) : String(d.r);
  return d.w > 0 ? `${d.w}kg × ${r}` : fmtSetDetail(d, timed);
};

/** 'YYYY-MM-DD' → '9월 19일 (토)' */
export function fmtDateKo(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (!date || Number.isNaN(d.getTime())) return '';
  const dow = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  return t('{v}월 {getDate}일 ({dow})', { v: d.getMonth() + 1, getDate: d.getDate(), dow });
}
