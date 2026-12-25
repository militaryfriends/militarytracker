/** 웹 — 건강 앱 연동 없음 */
import type { HealthImpl } from './types';

export const impl: HealthImpl = {
  kind: null,
  available: async () => 'no',
  connect: async () => false,
  weightsSince: async () => [],
  today: async () => ({ steps: null, activeKcal: null }),
  heartRate: async () => null,
  profile: async () => ({ weight: null, heightCm: null, birthYear: null, sex: null, bodyFat: null }),
  days: async () => ({ stepsAvg: null, stepDays: 0, sleepMin: null }),
  workouts: async () => [],
  saveWorkout: async () => false,
  openSettings: () => false,
};
