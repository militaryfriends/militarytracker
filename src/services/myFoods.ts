/**
 * 내 음식 · 내 레시피의 저장(12/25) — 계정마다 문서 하나 myFoods/{uid} { foods, updatedAt }.
 *
 * 기기에 먼저 저장하고(오프라인 · 규칙 배포 전에도 쓸 수 있게) 서버에는 합쳐서 올린다. 같은 음식은 나중에 고친 쪽이 이긴다(utils/myFoods mergeFoods).
 * 못 올렸으면 dirty 로 남겨 두고, 골라 담기 · 식단 탭을 열 때 다시 올린다. 계정 삭제는 서버(accountDelete)가 문서를 지운다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { doc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { withTimeout } from './workoutService';
import type { MealEntryItem } from '../types';
import { MY_FOOD_MAX, liveFoods, mergeFoods, sameFoods, type MyFood } from '../utils/myFoods';

const KEY = (uid: string) => `mt-my-foods-v1:${uid}`;
/** 서버를 다시 읽는 간격 — 다른 기기에서 고친 것은 이만큼 지나 맞춰진다 */
const FRESH_MS = 5 * 60_000;

/** 만들기 화면에 넘기는 재료(담은 것 · 기록한 끼니를 레시피로) — 주소로는 못 넘긴다. 화면이 한 번 읽고 비운다 */
export interface RecipeSeed { parts: MealEntryItem[]; name?: string }

interface State { uid: string | null; all: MyFood[]; dirty: boolean; syncedAt: number; seed: RecipeSeed | null }
const useStore = create<State>(() => ({ uid: null, all: [], dirty: false, syncedAt: 0, seed: null }));

const EMPTY: MyFood[] = [];
let memo: { all: MyFood[]; live: MyFood[] } = { all: EMPTY, live: EMPTY };
const liveOf = (all: MyFood[]) => (memo.all === all ? memo.live : (memo = { all, live: liveFoods(all) }).live);

/** 화면용 — 이 계정의 내 음식(최신 순) */
export const useMyFoods = (uid: string | undefined): MyFood[] => useStore((s) => (uid && s.uid === uid ? liveOf(s.all) : EMPTY));
export const myFoodsNow = (uid: string | undefined): MyFood[] => { const s = useStore.getState(); return uid && s.uid === uid ? liveOf(s.all) : EMPTY; };

export const setRecipeSeed = (seed: RecipeSeed | null) => useStore.setState({ seed });
export function takeRecipeSeed(): RecipeSeed | null {
  const { seed } = useStore.getState();
  if (seed) useStore.setState({ seed: null });
  return seed;
}

async function persist(uid: string) {
  const s = useStore.getState();
  if (s.uid !== uid) return;
  await AsyncStorage.setItem(KEY(uid), JSON.stringify({ foods: s.all, dirty: s.dirty })).catch(() => {});
}

async function loadLocal(uid: string): Promise<void> {
  if (useStore.getState().uid === uid) return;
  let foods: unknown[] = [];
  let dirty = false;
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(KEY(uid))) ?? '{}') as { foods?: unknown; dirty?: unknown };
    if (Array.isArray(raw.foods)) foods = raw.foods;
    dirty = raw.dirty === true;
  } catch { /* 깨진 사본 — 서버 것을 쓴다 */ }
  if (useStore.getState().uid === uid) return; // 읽는 사이 다른 곳에서 먼저 읽었다
  useStore.setState({ uid, all: mergeFoods(foods, []), dirty, syncedAt: 0 });
}

let running: Promise<boolean> | null = null;
/** 서버와 맞춘다 — 못 했으면 false(기기에는 그대로 남아 있다) */
async function sync(uid: string): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    const ref = doc(db, 'myFoods', uid);
    try {
      const merged = await withTimeout(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const remote = mergeFoods((snap.exists() ? (snap.get('foods') as unknown[]) : []) ?? [], []);
        const s = useStore.getState();
        const out = mergeFoods(remote, s.uid === uid ? s.all : []);
        if (!sameFoods(out, remote)) tx.set(ref, { foods: out, updatedAt: new Date().toISOString() });
        return out;
      }), 12_000);
      const s = useStore.getState();
      if (s.uid !== uid) return true;
      // 올리는 사이에 또 고쳤으면 그것까지 합치고 dirty 로 남긴다
      const all = mergeFoods(merged, s.all);
      useStore.setState({ all, dirty: !sameFoods(all, merged), syncedAt: Date.now() });
      await persist(uid);
      return true;
    } catch {
      return false;
    }
  })().finally(() => { running = null; });
  return running;
}

/** 화면을 열 때 — 기기 사본을 바로 보이고, 오래됐거나 못 올린 것이 있으면 뒤에서 맞춘다 */
export async function openMyFoods(uid: string | undefined): Promise<void> {
  if (!uid) return;
  await loadLocal(uid);
  const s = useStore.getState();
  if (s.dirty || Date.now() - s.syncedAt > FRESH_MS) await sync(uid);
}

export class MyFoodFull extends Error {}

/** 저장 · 고치기 — 기기에는 바로, 서버에는 뒤에서. 새 음식이 자리를 넘으면 MyFoodFull */
export async function putMyFood(uid: string, f: MyFood): Promise<void> {
  await loadLocal(uid);
  const s = useStore.getState();
  if (!s.all.some((x) => x.id === f.id && !x.del) && liveFoods(s.all).length >= MY_FOOD_MAX) throw new MyFoodFull();
  useStore.setState({ all: mergeFoods(s.all, [f]), dirty: true });
  await persist(uid);
  void sync(uid);
}

export async function removeMyFood(uid: string, id: string): Promise<void> {
  await loadLocal(uid);
  const s = useStore.getState();
  useStore.setState({ all: mergeFoods(s.all, [{ id, at: new Date().toISOString(), del: true }]), dirty: true });
  await persist(uid);
  void sync(uid);
}

/** 로그아웃 전에 — 올릴 것이 있으면 올리고, 다 올라갔으면 이 기기의 사본을 지운다(못 올렸으면 남겨 두어 다시 로그인하면 쓴다) */
export async function closeMyFoods(uid: string): Promise<void> {
  await loadLocal(uid);
  if (useStore.getState().dirty && !(await sync(uid))) return;
  if (!useStore.getState().dirty) await AsyncStorage.removeItem(KEY(uid)).catch(() => {});
}
/** 로그아웃 · 계정 삭제 뒤 — 화면에 남은 것을 비운다. wipe 면 기기 사본도 */
export async function forgetMyFoods(uid?: string, wipe = false): Promise<void> {
  useStore.setState({ uid: null, all: [], dirty: false, syncedAt: 0, seed: null });
  if (uid && wipe) await AsyncStorage.removeItem(KEY(uid)).catch(() => {});
}
