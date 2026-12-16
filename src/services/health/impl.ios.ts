/**
 * Apple 건강(HealthKit) — @kingstinct/react-native-healthkit.
 * 모듈은 nativeRev 4(1.1.2) 빌드부터 들어 있다 — 옛 빌드가 코드 푸시를 받아도 켜지다 죽지 않게 그때만 불러온다.
 */
import { nativeRev, NATIVE_REV_HEALTH, NATIVE_REV_SOCIAL } from '../../utils/nativeBuild';
import type { HealthDays, HealthImpl, HealthProfile, WorkoutKind } from './types';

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
// 1.1.3(nativeRev 5)부터 더 묻는 것 — 권한 창 문구(app.json NSHealthShareUsageDescription)와 함께 바뀐다
const HEIGHT = 'HKQuantityTypeIdentifierHeight' as const;
const BODY_FAT = 'HKQuantityTypeIdentifierBodyFatPercentage' as const;
const RESTING = 'HKQuantityTypeIdentifierRestingHeartRate' as const;
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis' as const;
const DOB = 'HKCharacteristicTypeIdentifierDateOfBirth' as const;
const SEX = 'HKCharacteristicTypeIdentifierBiologicalSex' as const;
const more = () => nativeRev() >= NATIVE_REV_SOCIAL;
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
    const extra = more() ? [HEIGHT, BODY_FAT, RESTING, SLEEP, DOB, SEX, WORKOUT] as const : [];
    await HK.requestAuthorization({ toRead: [WEIGHT, STEPS, ACTIVE, HEART, ...extra], toShare: [WORKOUT] });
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

  async profile() {
    const out: HealthProfile = { weight: null, heightCm: null, birthYear: null, sex: null, bodyFat: null };
    if (!HK) return out;
    const w = await HK.getMostRecentQuantitySample(WEIGHT, 'kg').catch(() => undefined);
    if (w && Number.isFinite(w.quantity) && w.quantity > 0) out.weight = { kg: w.quantity, at: new Date(w.startDate).toISOString() };
    if (!more()) return out;
    const h = await HK.getMostRecentQuantitySample(HEIGHT, 'cm').catch(() => undefined);
    if (h && Number.isFinite(h.quantity) && h.quantity > 80) out.heightCm = h.quantity;
    const f = await HK.getMostRecentQuantitySample(BODY_FAT, '%').catch(() => undefined);
    // HealthKit 은 비율(0.213)로 준다
    if (f && Number.isFinite(f.quantity) && f.quantity > 0) out.bodyFat = { pct: f.quantity <= 1 ? f.quantity * 100 : f.quantity, at: new Date(f.startDate).toISOString() };
    const dob = await HK.getDateOfBirthAsync().catch(() => undefined);
    if (dob && Number.isFinite(new Date(dob).getTime())) out.birthYear = new Date(dob).getFullYear();
    const sex = await HK.getBiologicalSexAsync().catch(() => undefined);
    out.sex = sex === 2 ? 'male' : sex === 1 ? 'female' : null;
    return out;
  },

  async days() {
    const out: HealthDays = { stepsAvg: null, stepDays: 0, sleepMin: null };
    if (!HK) return out;
    const from = new Date(startOfToday().getTime() - 30 * 86_400_000);
    const rows = await HK.queryStatisticsCollectionForQuantity(STEPS, ['cumulativeSum'], from, { day: 1 }, {
      filter: { date: { startDate: from, endDate: startOfToday() } }, unit: 'count',
    }).catch(() => [] as const);
    const vals = rows.map((r) => r.sumQuantity?.quantity ?? 0).filter((v) => Number.isFinite(v) && v > 0);
    if (vals.length) {
      out.stepDays = vals.length;
      out.stepsAvg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    if (more()) {
      // 어제 저녁 6시부터 지금까지 — 잠든 구간만(누워 있기 · 깸 제외)
      const s0 = new Date(startOfToday().getTime() - 6 * 3_600_000);
      const sl = await HK.queryCategorySamples(SLEEP, { limit: 300, filter: { date: { startDate: s0, endDate: new Date() } } }).catch(() => [] as const);
      const ms = sl.filter((x) => x.value !== 0 && x.value !== 2)
        .reduce((a, x) => a + Math.max(0, new Date(x.endDate).getTime() - new Date(x.startDate).getTime()), 0);
      if (ms > 30 * 60_000) out.sleepMin = Math.round(ms / 60_000);
    }
    return out;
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
