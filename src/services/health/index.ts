/**
 * 건강 앱 연동 (12/14, nativeRev 4 = 1.1.2 빌드부터) — Apple 건강 · Health Connect.
 * 스마트워치 · 체중계는 각자 이 두 곳에 기록을 쌓는다 → 이 연동 하나로 Apple Watch · 갤럭시 워치 · 가민 · 핏빗 · 스마트 체중계를 함께 받는다.
 *
 *  가져오기  체중(→ weights, src 'health') · 오늘 걸음 · 활동 칼로리(화면 표시만, 저장 안 함) · 운동 중 심박(완료 화면 표시만)
 *            워치 · 다른 앱의 운동(최근 14일, 화면 표시만 — 12/25 빌드부터)
 *  보내기    끝낸 운동(근력 · 유산소) 한 번 — 워치 · 피트니스 앱의 활동 기록에 잡힌다
 *
 * 설정은 기기에만(AsyncStorage 'mt-health') — 연결한 계정(uid)이 다르면 꺼진 것으로 본다(한 기기 두 계정).
 * 체중은 같은 시각 = 같은 문서(stableDocId) — 몇 번을 다시 가져와도 중복이 없다.
 * firestore.rules validWeight 가 src 'health' 를 받아야 한다 — **규칙을 먼저 배포**.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { localDate, withTimeout } from '../workoutService';
import { useAppStore } from '../../stores/appStore';
import { mergeByCreatedAt, stableDocId } from '../../utils/merge';
import { CARDIO_DAY_IDX, cardioById } from '../../data/cardio';
import type { WeightRecord, WorkoutLog } from '../../types';
import { impl } from './impl';
import { useAuthStore } from '../../stores/authStore';
import { isProSub, normalizeSub } from '../../utils/subscription';
import { hasNativePart } from '../../utils/nativeBuild';
import { WATCH_KEEP, tidyWorkouts } from '../../utils/watchWorkouts';
import type { ExternalWorkout, HealthAvail, HealthDays, HealthHeart, HealthProfile, HealthToday, WorkoutKind } from './types';

export type { ExternalWorkout, HealthAvail, HealthDays, HealthHeart, HealthProfile, HealthToday } from './types';

const KEY = 'mt-health';
/** 처음 연결하면 지난 30일 체중을 가져온다 */
const FIRST_DAYS = 30;
/** 한 번에 올리는 체중 기록 최대 수(하루 한 건이라 30일 = 30건) */
const MAX_WRITES = 40;
/** 보낸 운동 기록 기억(재시도 · 대기 기록 올리기에서 두 번 보내지 않게) */
const SENT_KEEP = 30;

interface HealthState {
  /** 연결한 계정 — 지금 계정과 다르면 꺼진 것 */
  uid: string | null;
  on: boolean;
  /** 체중 가져오기 */
  weights: boolean;
  /** 끝낸 운동 보내기 */
  workouts: boolean;
  /** 마지막으로 가져온 체중의 잰 시각(ISO) */
  lastWeightAt: string | null;
  /** 보낸 운동의 createdAt */
  sent: string[];
  restored: boolean;
}

const INIT: HealthState = { uid: null, on: false, weights: true, workouts: true, lastWeightAt: null, sent: [], restored: false };
export const useHealthStore = create<HealthState>(() => INIT);

function save(): void {
  const { restored: _r, ...rest } = useHealthStore.getState();
  AsyncStorage.setItem(KEY, JSON.stringify(rest)).catch(() => {});
}
function patch(p: Partial<HealthState>): void {
  useHealthStore.setState(p);
  save();
}

export async function restoreHealth(): Promise<void> {
  if (!impl.kind) return void useHealthStore.setState({ restored: true });
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<HealthState>) : {};
    useHealthStore.setState({
      uid: typeof v.uid === 'string' ? v.uid : null,
      on: v.on === true,
      weights: v.weights !== false,
      workouts: v.workouts !== false,
      lastWeightAt: typeof v.lastWeightAt === 'string' ? v.lastWeightAt : null,
      sent: Array.isArray(v.sent) ? v.sent.filter((x): x is string => typeof x === 'string').slice(-SENT_KEEP) : [],
      restored: true,
    });
  } catch {
    useHealthStore.setState({ restored: true });
  }
}

/** 이 빌드 · 기기에서 연동 화면을 보여 줄지 */
export const healthKind = impl.kind;
export const healthAvailable = (): Promise<HealthAvail> => impl.available();
export const openHealthSettings = (): boolean => impl.openSettings();

/**
 * 연동은 프리미엄부터(12/25 대표 '연동은 프리미엄부터 가자') — 화면은 useEntitlement().can('health_sync') 로 같은 판정을 한다.
 * 구독이 끝나면 읽고 쓰기만 멈춘다. 연결 설정은 남아서 다시 구독하면 그대로 이어진다.
 */
export function healthAllowed(): boolean {
  const u = useAuthStore.getState().user;
  return u?.role === 'admin' || isProSub(normalizeSub(u?.sub));
}

/** 지금 계정으로 켜져 있는지(구독이 없으면 꺼진 것으로 본다) */
export function healthOn(uid: string | null | undefined): boolean {
  const s = useHealthStore.getState();
  return !!impl.kind && !!uid && s.on && s.uid === uid && healthAllowed();
}

/**
 * 연결 — 권한 창을 띄우고 켠다. 처음이면 지난 30일 체중을 가져온다.
 * 반환: 'ok' | 쓸 수 없는 이유(설치 · 업데이트 · 못 씀) | 'denied'(아무것도 허락 안 함)
 */
export async function connectHealth(uid: string): Promise<HealthAvail | 'denied'> {
  const avail = await impl.available();
  if (avail !== 'ok') return avail;
  const granted = await impl.connect().catch(() => false);
  if (!granted) return 'denied';
  const s = useHealthStore.getState();
  patch({ uid, on: true, ...(s.uid !== uid ? { lastWeightAt: null, sent: [] } : {}) });
  syncHealthWeights(uid).catch(() => {});
  return 'ok';
}

/** 끄기 — 이 앱에서 더 읽고 쓰지 않는다. 권한 자체는 건강 앱 · Health Connect 에서 거둔다 */
export function disconnectHealth(): void {
  patch({ on: false });
}

export function setHealthOpt(key: 'weights' | 'workouts', value: boolean): void {
  patch({ [key]: value });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 체중 가져오기 — 마지막으로 가져온 뒤의 기록, 하루에 가장 늦게 잰 한 건씩.
 * 앱을 켤 때 · 돌아올 때(session.refreshData) 부른다. 반환 = 새로 넣은 건수.
 */
let pulling = false;
export async function syncHealthWeights(uid: string): Promise<number> {
  if (pulling || !healthOn(uid) || !useHealthStore.getState().weights) return 0;
  pulling = true;
  try {
    const { lastWeightAt } = useHealthStore.getState();
    const floor = Date.now() - FIRST_DAYS * 86_400_000;
    const sinceMs = lastWeightAt ? Math.max(Date.parse(lastWeightAt) + 1, floor) : floor;
    const rows = await impl.weightsSince(new Date(sinceMs));
    if (!rows.length) return 0;

    // 하루 한 건 — 그날 가장 늦게 잰 것(체중계가 하루 여러 번 보내도 추세가 흔들리지 않게)
    const byDay = new Map<string, { kg: number; at: string }>();
    for (const r of rows) {
      if (r.kg < 20 || r.kg > 400) continue;
      const day = localDate(new Date(r.at));
      const had = byDay.get(day);
      if (!had || r.at > had.at) byDay.set(day, r);
    }
    const have = new Set(useAppStore.getState().weights.map((w) => w.createdAt));
    const picks = [...byDay.entries()]
      .filter(([, r]) => !have.has(r.at))
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .slice(0, MAX_WRITES);

    const saved: WeightRecord[] = [];
    for (const [day, r] of picks) {
      const data: Omit<WeightRecord, 'id'> = { userId: uid, date: day, kg: round1(r.kg), createdAt: r.at, src: 'health' };
      const id = stableDocId(uid, r.at);
      try {
        await withTimeout(setDoc(doc(db, 'weights', id), data));
        saved.push({ id, ...data });
      } catch {
        break; // 오프라인 · 규칙 거부 — 다음에 이어서(lastWeightAt 을 올리지 않는다)
      }
    }
    if (saved.length) {
      const st = useAppStore.getState();
      st.setWeights(mergeByCreatedAt(saved, st.weights, Math.max(30, st.weights.length)));
    }
    // 끝까지 다 올렸을 때만 기준을 옮긴다
    if (saved.length === picks.length) {
      const newest = rows.reduce((m, r) => (r.at > m ? r.at : m), lastWeightAt ?? '');
      if (newest) patch({ lastWeightAt: newest });
    }
    return saved.length;
  } finally {
    pulling = false;
  }
}

/** 오늘 걸음 · 활동 칼로리 — 화면 표시만(저장하지 않는다) */
export async function healthToday(uid: string | null | undefined): Promise<HealthToday | null> {
  if (!healthOn(uid)) return null;
  try {
    const t = await impl.today();
    return t.steps == null && t.activeKcal == null ? null : t;
  } catch {
    return null;
  }
}

/**
 * 온보딩 미리 채우기(12/16) — 연결돼 있을 때만. 화면에 보여 주고 사용자가 확인해야 프로필에 들어간다.
 * AI 에는 보내지 않는다(12/14 결정 — 프로필 칸으로 들어간 뒤에는 사용자가 확인한 값이다).
 */
export async function healthProfile(uid: string | null | undefined): Promise<HealthProfile | null> {
  if (!healthOn(uid)) return null;
  try {
    return await impl.profile();
  } catch {
    return null;
  }
}

/** 최근 30일 걸음 · 어젯밤 잠 — 화면 카드만(저장 · AI 전송 안 함) */
export async function healthDays(uid: string | null | undefined): Promise<HealthDays | null> {
  if (!healthOn(uid)) return null;
  try {
    const d = await impl.days();
    return d.stepsAvg == null && d.sleepMin == null ? null : d;
  } catch {
    return null;
  }
}

/** 이 빌드에 운동 읽기 권한이 들었는지 — 아니면 워치 운동 구역을 보이지 않는다 */
export const canReadWorkouts = (): boolean => !!impl.kind && hasNativePart('healthWorkouts');
/** 워치 운동을 며칠 전까지 읽을지 */
const WATCH_DAYS = 14;

/**
 * 워치 · 다른 앱의 최근 운동(최신순, 최대 WATCH_KEEP 개) — 화면 표시만(저장 · AI 전송 안 함). 못 읽으면 빈 목록.
 * 목록에는 앞의 10개만 보이고, 나머지는 7일 막대 · 합계를 세는 데만 쓴다.
 */
export async function healthWorkouts(uid: string | null | undefined): Promise<ExternalWorkout[]> {
  if (!healthOn(uid) || !canReadWorkouts()) return [];
  try {
    const now = new Date();
    return tidyWorkouts(await impl.workouts(new Date(now.getTime() - WATCH_DAYS * 86_400_000), now), WATCH_KEEP);
  } catch {
    return [];
  }
}

/** 운동하는 동안의 심박(평균 · 최고) — 워치를 차고 했을 때만 있다 */
export async function healthHeart(uid: string | null | undefined, start: Date, end: Date): Promise<HealthHeart | null> {
  if (!healthOn(uid)) return null;
  try {
    return await impl.heartRate(start, end);
  } catch {
    return null;
  }
}

function kindOf(log: Pick<WorkoutLog, 'dayIdx' | 'exercises'>): WorkoutKind {
  if (log.dayIdx !== CARDIO_DAY_IDX) return 'strength';
  const m = cardioById(log.exercises[0]?.id ?? '')?.machine;
  // 러닝머신에서 걸었으면 걷기로 — 넣은 속도가 모두 시속 7 아래일 때
  const at = log.exercises[0]?.cardio?.steps;
  if (m === 'treadmill' && at?.length && at.every((x) => (x.kmh ?? 0) < 7)) return 'walk';
  return m === 'stair' ? 'stair' : m === 'treadmill' ? 'run' : m === 'bike' ? 'bike' : 'walk';
}

/**
 * 끝낸 운동을 건강 앱에 보낸다 — 저장(persistLog)과 따로, 기다리지 않는다.
 * createdAt = 끝난 시각, 시작 = 끝 − durationSec.
 */
export async function exportWorkout(uid: string, log: Omit<WorkoutLog, 'id'>): Promise<void> {
  const s = useHealthStore.getState();
  if (!healthOn(uid) || !s.workouts || s.sent.includes(log.createdAt)) return;
  if (!(log.durationSec >= 60)) return;
  const end = new Date(log.createdAt);
  if (!Number.isFinite(end.getTime())) return;
  const start = new Date(end.getTime() - log.durationSec * 1000);
  patch({ sent: [...s.sent, log.createdAt].slice(-SENT_KEEP) });
  try {
    await impl.saveWorkout(kindOf(log), start, end, log.dayName);
  } catch {
    // 권한을 거둔 경우 등 — 조용히 넘긴다(운동 기록 자체는 앱에 저장돼 있다)
  }
}
