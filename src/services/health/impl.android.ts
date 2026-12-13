/**
 * Health Connect — react-native-health-connect (Expo 모듈이 권한 창 연결을 맡는다).
 * 모듈은 nativeRev 4(1.1.2) 빌드부터 들어 있다 — 그때만 불러온다.
 * Health Connect 는 Android 14 부터 시스템에 들어 있고, 그 아래는 Play 스토어 앱을 깔아야 한다.
 */
import { nativeRev, NATIVE_REV_HEALTH } from '../../utils/nativeBuild';
import type { HealthImpl, HealthAvail, WorkoutKind } from './types';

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
const TYPE: Record<WorkoutKind, number> = { strength: 70, walk: 79, stair: 69, run: 57 };
const PERMS = [
  { accessType: 'read', recordType: 'Weight' },
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'write', recordType: 'ExerciseSession' },
] as const;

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
    const got = await HC.requestPermission([...PERMS]);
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

  async heartRate(start, end) {
    if (!HC || !(await init())) return null;
    const r = await HC.aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: between(start, end) });
    const avg = r.BPM_AVG;
    const max = r.BPM_MAX;
    if (!avg || !max) return null;
    return { avg: Math.round(avg), max: Math.round(max) };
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
