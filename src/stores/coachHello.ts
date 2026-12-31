/**
 * '코치가 먼저 말 걸기'(12/29) — 끄면 저절로 뜨는 인사 · 물음 · 창이 모두 멈춘다. 회원이 "반영해줘" 라고 하거나 말풍선 아래 버튼을 누르는 것은 그대로다.
 * 기기에 저장한다. 끄는 곳은 설정의 알림 자리와 코치 탭 ⋯.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'mt-coach-hello';
const useStore = create<{ on: boolean }>(() => ({ on: true }));
export const useCoachHello = (): boolean => useStore((s) => s.on);
export const coachHelloOn = (): boolean => useStore.getState().on;
export async function restoreCoachHello(): Promise<void> {
  try { useStore.setState({ on: (await AsyncStorage.getItem(KEY)) !== '0' }); } catch { /* 못 읽으면 켠 채 */ }
}
export function setCoachHello(on: boolean): void {
  useStore.setState({ on });
  AsyncStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
}
