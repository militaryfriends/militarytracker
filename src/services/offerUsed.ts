/**
 * 무료 자격(대기자 · 초대 코드)은 있는데 이 App Store 계정으로는 무료를 시작할 수 없는 사람.
 * 애플은 구독 그룹마다 한 사람에 한 번만 무료를 준다. 전에는 눌러 보고 안 뒤에도 구독 화면 안에만 남아서,
 * 나갔다 오면 "오늘은 0원" 상자가 다시 뜨고 일반 구독 버튼이 사라졌고, 홈 카드 · 목표 화면도 계속 무료라고 했다(12/25 검수).
 * 알게 되면 계정별로 기기에 적고, 무료를 말하는 화면은 모두 useFreeOffer 를 쓴다.
 * App Store 계정을 바꾸면 다시 받을 수 있으므로 구독 화면을 열 때 스토어에 다시 묻는다(billingService checkOfferUsed).
 */
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { auth } from './firebase';
import { waitlistOffer, type WaitlistOffer } from '../utils/waitlistOffer';
import type { Subscription } from '../types';

const key = (uid: string) => `mt-wl-used:${uid}`;
const useUsed = create<{ by: Record<string, boolean> }>(() => ({ by: {} }));
const put = (uid: string, used: boolean) => useUsed.setState((s) => (s.by[uid] === used ? s : { by: { ...s.by, [uid]: used } }));

/** 이 계정이 못 쓰는 것으로 적혀 있나 — 이번 실행에서 스토어에 물어 안 값이 있으면 그 값이 먼저다 */
export async function isOfferUsed(uid: string): Promise<boolean> {
  if (useUsed.getState().by[uid] === undefined) {
    const v = await AsyncStorage.getItem(key(uid)).catch(() => null);
    if (useUsed.getState().by[uid] === undefined) put(uid, v === '1');
  }
  return !!useUsed.getState().by[uid];
}

export function setOfferUsed(uid: string, used: boolean): void {
  put(uid, used);
  (used ? AsyncStorage.setItem(key(uid), '1') : AsyncStorage.removeItem(key(uid))).catch(() => {});
}

/** 지금 이 사람에게 말해도 되는 무료 자격 — 이미 이용 중이거나 이 App Store 계정으로 못 쓰면 null */
export function useFreeOffer(sub: Subscription | null | undefined, pro: boolean): WaitlistOffer | null {
  const offer = pro ? null : waitlistOffer(sub);
  const uid = auth.currentUser?.uid ?? '';
  const used = useUsed((s) => !!s.by[uid]);
  useEffect(() => { if (offer && uid) void isOfferUsed(uid); }, [offer, uid]);
  return used ? null : offer;
}
