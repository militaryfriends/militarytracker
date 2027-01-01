/**
 * 이벤트 1개월을 실제로 더하기(eventPure.ts) — 구글 구독은 RevenueCat 을 거쳐 다음 결제일을 미룬다.
 *
 * 결제일을 두 번 미루면 안 되므로 eventBonus/{uid} 에 '어디서 어디까지'를 먼저 적고 보낸다. 답을 못 들었으면 같은 날짜로 다시 보낸다.
 * 못 미뤘으면 sub.bonusDays 가 그대로 남아, 앱을 켤 때(subStatus) · 결제를 마칠 때(subApplyReceipt) 다시 해 본다.
 * 애플 구독은 여기서 하지 않는다. 앱이 App Store 확인 창으로 받고 noteAppleBonus 가 적는다.
 */
import { FieldValue } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { db, logGrant, normalizeSub, type Subscription } from './entitlement';
import { appleBonus, bonusWaiting, canDefer, deferPlan, retryIn } from './eventPure';
import { deferGoogle, syncStore } from './revenuecat';

const bonusRef = (uid: string) => db.collection('eventBonus').doc(uid);
/** 보내는 중에 다른 요청이 또 보내지 않게 */
const BUSY_MS = 40_000;

interface BonusDoc { from?: string; target?: string; busyAt?: string; tries?: number; retryAt?: string; done?: string }
const later = (v: string | undefined, now: number): boolean => Date.parse(v ?? '') > now;

async function finish(uid: string, from: string, target: string): Promise<Subscription> {
  const userRef = db.collection('users').doc(uid);
  const at = new Date().toISOString();
  const sub = await db.runTransaction(async (tx) => {
    const cur = normalizeSub((await tx.get(userRef)).data()?.sub);
    if (!bonusWaiting(cur)) return cur;
    // RevenueCat 이 새 날짜를 아직 안 알려 줬을 수 있다
    const expiresAt = Date.parse(cur.expiresAt ?? '') >= Date.parse(target) ? cur.expiresAt : target;
    tx.set(userRef, { sub: { bonusFrom: from, expiresAt, updatedAt: at } }, { merge: true });
    tx.set(bonusRef(uid), { done: at, busyAt: FieldValue.delete(), retryAt: FieldValue.delete() }, { merge: true });
    return { ...cur, bonusFrom: from, expiresAt, updatedAt: at };
  });
  await logGrant(uid, 'event_bonus', { store: 'android', from, until: sub.expiresAt });
  return sub;
}

/** 구글 구독의 다음 결제일을 미룬다. 지금 할 수 없거나 못 했으면 null(다음에 다시) */
export async function applyBonus(uid: string): Promise<Subscription | null> {
  const userRef = db.collection('users').doc(uid);
  const now = Date.now();
  const plan = await db.runTransaction(async (tx) => {
    const [u, b] = await tx.getAll(userRef, bonusRef(uid));
    const sub = normalizeSub(u.data()?.sub);
    const doc = (b.data() ?? {}) as BonusDoc;
    if (!canDefer(sub, now) || later(doc.busyAt, now - BUSY_MS) || later(doc.retryAt, now)) return null;
    const p = deferPlan(sub.expiresAt!, sub.bonusDays!, doc);
    tx.set(bonusRef(uid), { uid, from: p.from, target: p.target, busyAt: new Date(now).toISOString(), tries: (doc.tries ?? 0) + 1 }, { merge: true });
    return { ...p, product: sub.productId ?? '', tries: (doc.tries ?? 0) + 1 };
  });
  if (!plan) return null;
  if (!plan.done) {
    try {
      await deferGoogle(uid, plan.product, Date.parse(plan.target));
    } catch (e) {
      logger.error('event bonus defer failed', { uid, tries: plan.tries, e: String(e) });
      await bonusRef(uid).set({ busyAt: FieldValue.delete(), retryAt: new Date(now + retryIn(plan.tries)).toISOString() }, { merge: true });
      return null;
    }
    await syncStore(uid, 4_000).catch((e) => logger.warn('event bonus sync failed', { uid, e: String(e) }));
  }
  return finish(uid, plan.from, plan.target);
}

/**
 * 아이폰 — 앱이 App Store 에서 1개월(0원)을 받은 뒤 부른다. 애플은 지금 기간이 끝나야 새 기간을 알려 주므로 서버가 바로 확인할 길이 없다.
 * 여기서 적는 것은 '받았다'는 표시와 화면에 보일 날짜뿐이고, 실제 기간은 스토어가 정한다(storePure.ts ahead).
 */
export async function noteAppleBonus(uid: string, from?: string): Promise<Subscription | null> {
  const userRef = db.collection('users').doc(uid);
  const at = new Date().toISOString();
  const sub = await db.runTransaction(async (tx) => {
    const cur = normalizeSub((await tx.get(userRef)).data()?.sub);
    const got = appleBonus(cur, from);
    if (!got) return null;
    const next = { ...got, updatedAt: at };
    tx.set(userRef, { sub: next }, { merge: true });
    return { ...cur, ...next };
  });
  if (sub) await logGrant(uid, 'event_bonus', { store: 'ios', from: sub.bonusFrom, until: sub.expiresAt });
  return sub;
}
