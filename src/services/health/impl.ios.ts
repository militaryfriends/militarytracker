/**
 * Apple 건강(HealthKit) — @kingstinct/react-native-healthkit.
 * 모듈은 nativeRev 4(1.1.2) 빌드부터 들어 있다 — 옛 빌드가 코드 푸시를 받아도 켜지다 죽지 않게 그때만 불러온다.
 */
import { nativeRev, NATIVE_REV_HEALTH } from '../../utils/nativeBuild';
import type { HealthImpl, WorkoutKind } from './types';

type HK = typeof import('@kingstinct/react-native-healthkit');
let HK: HK | null = null;
if (nativeRev() >= NATIVE_REV_HEALTH) {
  try {
    HK = require('@kingstinct/react-native-healthkit') as HK;
  } catch {
    HK = null;
  }
}

const WEIGHT = 'HKQuantityTypeIdentifierBodyMass' as const;
const STEPS = 'HKQuantityTypeIdentifierStepCount' as const;
const ACTIVE = 'HKQuantityTypeIdentifierActiveEnergyBurned' as const;
const HEART = 'HKQuantityTypeIdentifierHeartRate' as const;
const WORKOUT = 'HKWorkoutTypeIdentifier' as const;
/** HKWorkoutActivityType */
const TYPE: Record<WorkoutKind, number> = { strength: 50, walk: 52, stair: 44, run: 37 };

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export const impl: HealthImpl = {
  kind: HK ? 'apple' : null,

  async available() {
    if (!HK) return 'no';
    try {
      return (await HK.isHealthDataAvailableAsync()) ? 'ok' : 'no';
    } catch {
      return 'no';
    }
  },

  async connect() {
    if (!HK) return false;
    await HK.requestAuthorization({ toRead: [WEIGHT, STEPS, ACTIVE, HEART], toShare: [WORKOUT] });
    return true;
  },

  async weightsSince(since) {
    if (!HK) return [];
    const rows = await HK.queryQuantitySamples(WEIGHT, {
      limit: 200,
      ascending: true,
      unit: 'kg',
      filter: { date: { startDate: since, endDate: new Date() } },
    });
    return rows
      .map((r) => ({ kg: Number(r.quantity), at: new Date(r.startDate).toISOString() }))
      .filter((w) => Number.isFinite(w.kg) && w.kg > 0);
  },

  async today() {
    if (!HK) return { steps: null, activeKcal: null };
    const filter = { date: { startDate: startOfToday(), endDate: new Date() } };
    const [steps, kcal] = await Promise.all([
      HK.queryStatisticsForQuantity(STEPS, ['cumulativeSum'], { filter, unit: 'count' }).catch(() => null),
      HK.queryStatisticsForQuantity(ACTIVE, ['cumulativeSum'], { filter, unit: 'kcal' }).catch(() => null),
    ]);
    const n = (q?: { quantity: number }) => (q && Number.isFinite(q.quantity) ? Math.round(q.quantity) : null);
    return { steps: n(steps?.sumQuantity), activeKcal: n(kcal?.sumQuantity) };
  },

  async heartRate(start, end) {
    if (!HK) return null;
    const r = await HK.queryStatisticsForQuantity(HEART, ['discreteAverage', 'discreteMax'], {
      filter: { date: { startDate: start, endDate: end } },
      unit: 'count/min',
    });
    const avg = r.averageQuantity?.quantity;
    const max = r.maximumQuantity?.quantity;
    if (!avg || !max || !Number.isFinite(avg) || !Number.isFinite(max)) return null;
    return { avg: Math.round(avg), max: Math.round(max) };
  },

  async saveWorkout(kind, start, end, title) {
    if (!HK) return false;
    void title; // 건강 앱은 운동 이름 칸이 없다 — 앱 이름(출처)이 함께 보인다
    await HK.saveWorkoutSample(TYPE[kind], [], start, end);
    return true;
  },

  openSettings() {
    return false;
  },
};
