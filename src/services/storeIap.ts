/**
 * 스토어 결제 — 웹 · 키 없음 자리. 앱(iOS · Android)은 storeIap.native.ts.
 */
import type { MaxWaitDeal, MaxWaitMonths } from '../utils/maxWait';

export interface StorePackage { id: string; productId: string; price: string; raw: unknown; trial?: string; amount?: number; currency?: string }

export const storeIapReady = (): boolean => false;
export async function loadPackages(_uid: string): Promise<StorePackage[]> { return []; }
export async function offeringNote(_uid: string): Promise<Record<string, unknown>> { return {}; }
export async function buyPackage(_uid: string, _pkg: StorePackage, _old?: string | null): Promise<'done' | 'cancelled'> {
  throw new Error('구독은 앱에서만 결제할 수 있습니다.');
}
export async function restoreStore(_uid: string): Promise<void> {}
export async function logOutStore(): Promise<void> {}
export async function buyWaitlistOffer(_uid: string, _productId: string, _tag: string): Promise<'done' | 'cancelled' | 'missing'> {
  return 'missing';
}
export async function inFreePeriod(_uid: string): Promise<boolean> { return false; }
export async function maxWaitDeal(_uid: string, _pkg: StorePackage, _months: MaxWaitMonths): Promise<MaxWaitDeal | null> { return null; }
export async function buyMaxWait(_uid: string, _pkg: StorePackage, _months: MaxWaitMonths, _old: string): Promise<'done' | 'cancelled' | 'missing'> { return 'missing'; }
export async function syncStorePurchases(_uid: string): Promise<void> {}
export async function buyWaitlistProduct(_uid: string, _productId: string): Promise<'done' | 'cancelled' | 'missing' | 'used'> { return 'missing'; }
export async function buyEventMonth(_uid: string, _productId: string): Promise<'done' | 'cancelled' | 'missing'> { return 'missing'; }
export async function waitlistTrialLeft(_uid: string, _productId: string): Promise<boolean | null> { return null; }
export async function openCodeSheet(_uid: string, _onOpen: () => void): Promise<() => void> { return () => {}; }
