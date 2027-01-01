/**
 * Health Connect — react-native-health-connect (Expo 모듈이 권한 창 연결을 맡는다).
 * 모듈은 nativeRev 4(1.1.2) 빌드부터 들어 있다 — 그때만 불러온다.
 * Health Connect 는 Android 14 부터 시스템에 들어 있고, 그 아래는 Play 스토어 앱을 깔아야 한다.
 */
import { hasNativePart, nativeRev, NATIVE_REV_HEALTH, NATIVE_REV_SOCIAL } from '../../utils/nativeBuild';
import { WATCH_KEEP, WATCH_MAX, kindFromHealthConnect, tidyWorkouts } from '../../utils/watchWorkouts';
import { OWN_APP, type ExternalWorkout, type HealthAvail, type HealthDays, type HealthImpl, type HealthProfile, type WorkoutKind } from './types';

type HC = typeof import('react-native-health-connect');
let HC: HC | null = null;
if (nativeRev() >= NATIVE_REV_HEALTH) {
  try {
    HC = require('react-native-health-connect') as HC;
  } catch {
    HC = null;
  }
}

/** ExerciseType */
const TYPE: Record<WorkoutKind, number> = { strength: 70, walk: 79, stair: 69, run: 57, bike: 9 };
const PERMS = [
  { accessType: 'read', recordType: 'Weight' },
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'write', recordType: 'ExerciseSession' },
] as const;
// 1.1.3(nativeRev 5)부터 — app.json 권한 · Play Console Health Connect 데이터 유형 신청과 함께
const MORE = [
  { accessType: 'read', recordType: 'Height' },
  { accessType: 'read', recordType: 'BodyFat' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
] as const;
const more = () => nativeRev() >= NATIVE_REV_SOCIAL;
// 워치 운동 읽기(12/25) — 그 권한이 든 빌드에서만(선언 안 된 권한을 물으면 실패한다)
const WATCH = [
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'Distance' },
] as const;
const watch = () => hasNativePart('healthWorkouts');

let ready: Promise<boolean> | null = null;
function init(): Promise<boolean> {
  if (!HC) return Promise.resolve(false);
  if (!ready) ready = HC.initialize().catch(() => false);
  return ready.then((ok) => {
    if (!ok) ready = null; // 설치 · 업데이트 뒤 다시 시도할 수 있게
    return ok;
  });
}

const between = (start: Date, end: Date) => ({
  operator: 'between' as const,
  startTime: start.toISOString(),
  endTime: end.toISOString(),
});

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export const impl: HealthImpl = {
  kind: HC ? 'hc' : null,

  async available(): Promise<HealthAvail> {
    if (!HC) return 'no';
    try {
      const st = await HC.getSdkStatus();
      if (st === HC.SdkAvailabilityStatus.SDK_AVAILABLE) return 'ok';
      if (st === HC.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update';
      return 'install';
    } catch {
      return 'no';
    }
  },

  async connect() {
    if (!HC || !(await init())) return false;
    const got = await HC.requestPermission([...PERMS, ...(more() ? MORE : []), ...(watch() ? WATCH : [])]);
    return got.length > 0;
  },

  async weightsSince(since) {
    if (!HC || !(await init())) return [];
    const res = await HC.readRecords('Weight', {
      timeRangeFilter: between(since, new Date()),
      ascendingOrder: true,
      pageSize: 200,
    });
    return res.records
      .map((r) => ({ kg: r.weight.inKilograms, at: new Date(r.time).toISOString() }))
      .filter((w) => Number.isFinite(w.kg) && w.kg > 0);
  },

  async today() {
    if (!HC || !(await init())) return { steps: null, activeKcal: null };
    const range = between(startOfToday(), new Date());
    const [steps, kcal] = await Promise.all([
      HC.aggregateRecord({ recordType: 'Steps', timeRangeFilter: range }).catch(() => null),
      HC.aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: range }).catch(() => null),
    ]);
    const n = (v?: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
    return { steps: n(steps?.COUNT_TOTAL), activeKcal: n(kcal?.ACTIVE_CALORIES_TOTAL?.inKilocalories) };
  },

  async profile() {
    const out: HealthProfile = { weight: null, heightCm: null, birthYear: null, sex: null, bodyFat: null };
    if (!HC || !(await init())) return out;
    const last = async <T extends 'Weight' | 'Height' | 'BodyFat'>(type: T, years: number) => {
      const r = await HC!.readRecords(type, {
        timeRangeFilter: between(new Date(Date.now() - years * 365 * 86_400_000), new Date()),
        ascendingOrder: false,
        pageSize: 1,
      }).catch(() => null);
      return r?.records[0] ?? null;
    };
    const w = await last('Weight', 1);
    if (w && Number.isFinite(w.weight.inKilograms)) out.weight = { kg: w.weight.inKilograms, at: new Date(w.time).toISOString() };
    if (!more()) return out;
    const h = await last('Height', 5);
    const m = (h?.height as unknown as { inMeters?: number } | undefined)?.inMeters;
    if (m && m > 0.8) out.heightCm = m * 100;
    const f = await last('BodyFat', 1);
    if (f && Number.isFinite(f.percentage) && f.percentage > 0) out.bodyFat = { pct: f.percentage, at: new Date(f.time).toISOString() };
    return out;
  },

  async days() {
    const out: HealthDays = { stepsAvg: null, stepDays: 0, sleepMin: null };
    if (!HC || !(await init())) return out;
    const from = new Date(startOfToday().getTime() - 30 * 86_400_000);
    const rows = await HC.aggregateGroupByPeriod({
      recordType: 'Steps', timeRangeFilter: between(from, startOfToday()), timeRangeSlicer: { period: 'DAYS', length: 1 },
    }).catch(() => []);
    const vals = rows.map((r) => r.result.COUNT_TOTAL ?? 0).filter((v) => Number.isFinite(v) && v > 0);
    if (vals.length) {
      out.stepDays = vals.length;
      out.stepsAvg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    if (more()) {
      const s0 = new Date(startOfToday().getTime() - 6 * 3_600_000);
      const sl = await HC.readRecords('SleepSession', { timeRangeFilter: between(s0, new Date()), pageSize: 20 }).catch(() => null);
      // 단계가 있으면 깬 구간(1 깸 · 3 침대 밖 · 7 침대에서 깸)을 빼고, 없으면 세션 길이
      const ms = (sl?.records ?? []).reduce((a, r) => {
        const st = r.stages ?? [];
        if (st.length) {
          return a + st.filter((x) => x.stage !== 1 && x.stage !== 3 && x.stage !== 7)
            .reduce((b, x) => b + Math.max(0, Date.parse(x.endTime) - Date.parse(x.startTime)), 0);
        }
        return a + Math.max(0, Date.parse(r.endTime) - Date.parse(r.startTime));
      }, 0);
      if (ms > 30 * 60_000) out.sleepMin = Math.round(ms / 60_000);
    }
    return out;
  },

  async heartRate(start, end) {
    if (!HC || !(await init())) return null;
    const r = await HC.aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: between(start, end) });
    const avg = r.BPM_AVG;
    const max = r.BPM_MAX;
    if (!avg || !max) return null;
    return { avg: Math.round(avg), max: Math.round(max) };
  },

  async workouts(since, until) {
    try {
      if (!HC || !watch() || !(await init())) return [];
      const hc = HC;
      const res = await hc.readRecords('ExerciseSession', { timeRangeFilter: between(since, until), ascendingOrder: false, pageSize: 100 });
      const rows = res.records
        .filter((r) => r.metadata?.dataOrigin !== OWN_APP)
        .map((r) => ({
          id: r.metadata?.id || `${r.startTime}|${r.metadata?.dataOrigin ?? ''}`,
          kind: kindFromHealthConnect(r.exerciseType),
          start: new Date(r.startTime).toISOString(),
          end: new Date(r.endTime).toISOString(),
          source: r.metadata?.dataOrigin || null,
        }));
      const pos = (v?: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
      // 운동 기록에는 거리 · 칼로리 칸이 없다 — 목록에 보일 것(앞 WATCH_MAX 개)만, 같은 앱이 그 시간에 남긴 값을 더한다.
      // 그 뒤 것은 7일 막대 · 합계에만 쓰여 시각만 있으면 된다
      return await Promise.all(tidyWorkouts(rows, WATCH_KEEP).map(async (w, i): Promise<ExternalWorkout> => {
        if (i >= WATCH_MAX) return { ...w, distanceM: null, kcal: null };
        const range = {
          timeRangeFilter: between(new Date(w.start), new Date(w.end)),
          ...(w.source ? { dataOriginFilter: [w.source] } : {}),
        };
        const [dist, kcal] = await Promise.all([
          hc.aggregateRecord({ recordType: 'Distance', ...range }).catch(() => null),
          hc.aggregateRecord({ recordType: 'ActiveCaloriesBurned', ...range }).catch(() => null),
        ]);
        return { ...w, distanceM: pos(dist?.DISTANCE?.inMeters), kcal: pos(kcal?.ACTIVE_CALORIES_TOTAL?.inKilocalories) };
      }));
    } catch {
      return [];
    }
  },

  async saveWorkout(kind, start, end, title) {
    if (!HC || !(await init())) return false;
    await HC.insertRecords([
      { recordType: 'ExerciseSession', exerciseType: TYPE[kind], title, startTime: start.toISOString(), endTime: end.toISOString() },
    ]);
    return true;
  },

  openSettings() {
    if (!HC) return false;
    HC.openHealthConnectSettings();
    return true;
  },
};
