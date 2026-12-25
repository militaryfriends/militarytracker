/**
 * 워치 · 다른 앱이 건강 앱에 남긴 운동(12/25) — 종류 맞추기 · 글자 · 목록 정리. React Native 를 가져오지 않는다(시험용).
 * 읽는 쪽은 src/services/health, 보이는 곳은 app/profile/health.tsx.
 */
import { t } from '../i18n';

export type WatchKind =
  | 'run' | 'walk' | 'bike' | 'strength' | 'hiit' | 'swim' | 'hike' | 'stair' | 'elliptical' | 'row' | 'yoga' | 'other';

/** HealthKit WorkoutActivityType — @kingstinct/react-native-healthkit generated/healthkit.generated.d.ts */
const HK_KIND: Record<number, WatchKind> = {
  13: 'bike',
  16: 'elliptical',
  20: 'strength', // functionalStrengthTraining
  24: 'hike',
  35: 'row',
  37: 'run',
  44: 'stair', // stairClimbing
  46: 'swim',
  50: 'strength', // traditionalStrengthTraining
  52: 'walk',
  57: 'yoga',
  59: 'strength', // coreTraining
  63: 'hiit',
  68: 'stair', // stairs
};

/** Health Connect ExerciseType — react-native-health-connect constants.d.ts */
const HC_KIND: Record<number, WatchKind> = {
  8: 'bike', 9: 'bike', // 실외 · 실내
  25: 'elliptical',
  36: 'hiit',
  37: 'hike',
  53: 'row', 54: 'row', // 로잉 · 로잉 머신
  56: 'run', 57: 'run', // 러닝 · 트레드밀
  68: 'stair', 69: 'stair', // 계단 · 계단 기계
  73: 'swim', 74: 'swim', // 오픈 워터 · 수영장
  79: 'walk',
  83: 'yoga',
  // 근력 — 70 근력 · 81 웨이트 · 13 맨몸, 나머지는 종목 하나짜리
  70: 'strength', 81: 'strength', 13: 'strength',
  1: 'strength', 3: 'strength', 6: 'strength', 7: 'strength', 15: 'strength', 17: 'strength', 18: 'strength', 19: 'strength',
  20: 'strength', 21: 'strength', 22: 'strength', 23: 'strength', 24: 'strength', 42: 'strength', 43: 'strength', 49: 'strength', 67: 'strength',
};

export const kindFromHealthKit = (type: number): WatchKind => HK_KIND[type] ?? 'other';
export const kindFromHealthConnect = (type: number): WatchKind => HC_KIND[type] ?? 'other';

/** 한국어 이름 — Text 가 사전에서 바꿔 그린다 */
export const WATCH_KIND_NAME: Record<WatchKind, string> = {
  run: '러닝',
  walk: '걷기',
  bike: '자전거',
  strength: '근력 운동',
  hiit: '인터벌',
  swim: '수영',
  hike: '등산',
  stair: '계단 오르기',
  elliptical: '일립티컬',
  row: '로잉',
  yoga: '요가',
  other: '운동',
};

interface Span { start: string; end: string }
const spanMs = (w: Span): number => Date.parse(w.end) - Date.parse(w.start);

/** 분 → '32분' · '1시간 5분' */
export function minutesText(total: number): string {
  const min = Math.max(0, Math.round(total));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('{n}분', { n: m });
  return m ? t('{h}시간 {m}분', { h, m }) : t('{h}시간', { h });
}

/** 걸린 시간 — '32분' · '1시간 5분' */
export const durationText = (w: Span): string => minutesText(spanMs(w) / 60_000);

/** 거리 — '850m' · '5.2km'. 없으면 null */
export function distanceText(meters: number | null): string | null {
  if (meters == null || !Number.isFinite(meters)) return null;
  const m = Math.round(meters);
  if (m <= 0) return null;
  return m < 1000 ? `${m}m` : `${Math.round(m / 100) / 10}km`;
}

const PACE_KINDS: ReadonlySet<WatchKind> = new Set<WatchKind>(['run', 'walk', 'hike']);

/** 1km 페이스 — `5'41"/km`. 러닝 · 걷기 · 등산만, 200m 는 넘어야(짧으면 값이 튄다) */
export function paceText(w: Span & { kind: WatchKind; distanceM: number | null }): string | null {
  if (!PACE_KINDS.has(w.kind) || w.distanceM == null || !(w.distanceM >= 200)) return null;
  const sec = Math.round(spanMs(w) / w.distanceM); // ms/m = 초/km
  if (!Number.isFinite(sec) || sec <= 0) return null;
  return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, '0')}"/km`;
}

/** 며칠 전인지(그 기기의 날짜로) — 0 오늘 · 1 어제 */
export function daysAgo(iso: string, now: Date = new Date()): number {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(now) - day(new Date(iso))) / 86_400_000);
}

/** 시작 시각 — '07:05' */
export function clockText(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 목록에 보이는 개수 */
export const WATCH_MAX = 10;
/**
 * 7일 막대와 합계를 세려고 들고 있는 개수. 목록에는 앞의 WATCH_MAX 개만 보인다.
 * 목록 개수(10)에서 자르면 7일에 10번 넘게 한 사람은 막대가 통째로 안 보였다(12/25). 14일에 40번은 하루 세 번꼴이다.
 */
export const WATCH_KEEP = 40;
const MIN_MS = 3 * 60_000;

/** 목록 정리 — 최신순 · 같은 id 하나만 · 3분 미만 제외 · 최대 10개 */
export function tidyWorkouts<T extends Span & { id: string }>(rows: readonly T[], max = WATCH_MAX): T[] {
  const seen = new Set<string>();
  return rows
    .filter((w) => spanMs(w) >= MIN_MS)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
    .filter((w) => !seen.has(w.id) && !!seen.add(w.id))
    .slice(0, max);
}

export interface DayBar {
  /** 며칠 전 — 0 오늘 */
  ago: number;
  /** 요일 — 0 월 … 6 일 */
  dow: number;
  /** 그날 운동한 분(여러 번이면 더한 값) */
  min: number;
}

/** 최근 7일 막대 — 오늘이 맨 뒤. 자정을 걸친 운동은 시작한 날로 친다 */
export function weekBars(rows: readonly Span[], now: Date = new Date()): { days: DayBar[]; count: number; min: number } {
  const ms = [0, 0, 0, 0, 0, 0, 0];
  let count = 0;
  for (const w of rows) {
    const ago = daysAgo(w.start, now);
    const len = spanMs(w);
    if (!(ago >= 0 && ago < 7) || !(len > 0)) continue;
    ms[ago] += len;
    count += 1;
  }
  const days = ms.map((v, ago) => ({
    ago,
    dow: (new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago).getDay() + 6) % 7,
    min: Math.round(v / 60_000),
  })).reverse();
  return { days, count, min: Math.round(ms.reduce((a, b) => a + b, 0) / 60_000) };
}

/**
 * 목록에 최근 7일이 빠짐없이 들었는지 — 목록은 최신 max 개까지만 온다.
 * 7일 안에 max 개를 넘게 했으면 앞쪽 날이 잘려 합계가 실제보다 적게 나오므로 막대 · 합계를 보이지 않는다.
 * 화면은 max 에 WATCH_KEEP 을 넣는다(읽어 온 개수와 같아야 한다).
 */
export function weekComplete(rows: readonly Span[], now: Date = new Date(), max = WATCH_MAX): boolean {
  return rows.length < max || rows.some((w) => daysAgo(w.start, now) >= 7);
}

/** 날짜로 묶기 — 들어온 순서(최신순) 그대로 */
export function groupByDay<T extends Span>(rows: readonly T[], now: Date = new Date()): { ago: number; rows: T[] }[] {
  const out: { ago: number; rows: T[] }[] = [];
  for (const w of rows) {
    const ago = daysAgo(w.start, now);
    const last = out[out.length - 1];
    if (last?.ago === ago) last.rows.push(w);
    else out.push({ ago, rows: [w] });
  }
  return out;
}
