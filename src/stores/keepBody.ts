/** '이 몸 유지하기'를 골랐나(12/29) : 어느 프로젝트에서 골랐는지만 이 기기에 적는다. 고르면 '다음 몸'을 권하던 자리가 지키는 중으로 바뀐다 */
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useAuthStore } from './authStore';

const key = (uid: string) => `mt-keep-body:${uid}`;
const useStore = create<{ uid: string | null; tag: string | null }>(() => ({ uid: null, tag: null }));
const load = async (uid: string): Promise<void> => {
  if (useStore.getState().uid === uid) return;
  useStore.setState({ uid, tag: null });
  const tag = await AsyncStorage.getItem(key(uid)).catch(() => null);
  if (useStore.getState().uid === uid && tag) useStore.setState({ tag });
};
/** tag = services/onceNote.ts arrivedTag */
export function useKeepBody(tag: string | null): boolean {
  const uid = useAuthStore((s) => s.user?.uid);
  useEffect(() => { if (uid) void load(uid); }, [uid]);
  return useStore((s) => !!tag && s.uid === uid && s.tag === tag);
}
export const keepingNow = (uid: string, tag: string): boolean => { const s = useStore.getState(); return s.uid === uid && s.tag === tag; };
export function setKeepBody(uid: string, tag: string | null): void {
  useStore.setState({ uid, tag });
  (tag ? AsyncStorage.setItem(key(uid), tag) : AsyncStorage.removeItem(key(uid))).catch(() => {});
}
