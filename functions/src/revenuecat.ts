/**
 * 스토어 구독 확인 — RevenueCat REST API 로 서버가 직접 묻는다. 앱이 보낸 결과는 믿지 않는다.
 *
 * 비밀 키(sk_…)는 Firestore serverConfig/revenuecat { secretKey } 에 둔다(규칙상 관리자 외 읽기 불가).
 * Secret Manager 를 쓰지 않는 이유: 비밀이 없으면 함수 배포 자체가 실패해, 키를 받기 전에는 다른 기능도 못 올린다.
 * 앱 사용자 id = Firebase uid (앱의 Purchases.configure appUserID).
 */
import * as logger from 'firebase-functions/logger';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { db, normalizeSub, isStoreSub, REPLACE_SUB, type Subscription } from './entitlement';
import { answeredLater, nextStoreSub, sameSub, type RcSubscriber } from './storePure';

const API = 'https://api.revenuecat.com/v1/subscribers/';
/** RevenueCat 이 늦어도 우리 함수 한도(20초) 안에서 끝낸다 */
const TIMEOUT_MS = 8_000;

let cachedKey: { v: string; at: number } | null = null;
async function secretKey(): Promise<string> {
  if (cachedKey && Date.now() - cachedKey.at < 10 * 60_000) return cachedKey.v;
  const snap = await db.collection('serverConfig').doc('revenuecat').get();
  const v = String(snap.data()?.secretKey ?? '').trim();
  cachedKey = { v, at: Date.now() };
  return v;
}

/** 붐비거나(429) 잠깐 실패하면(5xx) 두 번까지 더 — 결제 직후라면 이것이 '결제했는데 안 열려요'를 가른다(1/1) */
const AGAIN_MS = 700;

async function fetchSubscriber(uid: string, key: string, timeoutMs: number): Promise<RcSubscriber> {
  const end = Date.now() + timeoutMs;
  for (let tried = 1; ; tried++) {
    let res: Response | null = null;
    let why = '';
    try {
      res = await fetch(API + encodeURIComponent(uid), {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(Math.max(500, end - Date.now())),
      });
      if (res.ok) return ((await res.json()) as { subscriber?: RcSubscriber }).subscriber ?? {};
      why = (await res.text()).slice(0, 300);
    } catch (e) {
      why = String(e);
    }
    const again = tried < 3 && (!res || res.status === 429 || res.status >= 500) && end - Date.now() > AGAIN_MS * 3;
    if (!again) {
      logger.error(res ? 'revenuecat error' : 'revenuecat unreachable', { status: res?.status ?? 0, body: why });
      throw new HttpsError('unavailable', '구독 정보를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.');
    }
    await new Promise((r) => setTimeout(r, AGAIN_MS + Math.random() * 500));
  }
}

/**
 * 구글 구독의 다음 결제일을 그날까지 미룬다(eventBonus.ts). 일수가 아니라 날짜로 보내 같은 요청이 두 번 가도 한 번만 늘어난다.
 * 상품 이름은 요금제 이름(:) 앞까지만. https://www.revenuecat.com/docs/api-v1/transactions
 */
export async function deferGoogle(uid: string, productId: string, untilMs: number, timeoutMs = 7_000): Promise<void> {
  const key = await secretKey();
  if (!key) throw new Error('no store key');
  const res = await fetch(`${API}${encodeURIComponent(uid)}/subscriptions/${encodeURIComponent(productId.split(':')[0])}/defer`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiry_time_ms: Math.round(untilMs) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
}

/**
 * RevenueCat 의 지금 상태로 users/{uid}.sub 를 맞춘다(무엇으로 바꿀지는 storePure.ts).
 * 스토어 구독이 없으면 지금 sub 를 건드리지 않는다(체험 · 코드 · 대기자 혜택은 그대로).
 * 답을 받은 뒤에 문서를 읽고 한 트랜잭션으로 쓴다 — 기다리는 사이 바뀐 값(대기자 확인 등)을 옛 값으로 덮지 않게.
 * 더 나중에 물은 요청이 먼저 적었으면 그 값을 둔다. 돌려주는 sub 는 언제나 지금 저장된 값이다.
 */
export async function syncStore(uid: string, timeoutMs = TIMEOUT_MS): Promise<{ sub: Subscription; changed: boolean }> {
  const key = await secretKey();
  if (!key) throw new HttpsError('failed-precondition', '스토어 결제가 아직 연결되지 않았습니다.');
  const asked = new Date().toISOString();
  const subscriber = await fetchSubscriber(uid, key, timeoutMs);

  const userRef = db.collection('users').doc(uid);
  return db.runTransaction(async (tx) => {
    const cur = normalizeSub((await tx.get(userRef)).data()?.sub);
    if (answeredLater(cur, asked)) return { sub: cur, changed: false };
    const next = nextStoreSub(cur, subscriber);
    if (!next || sameSub(cur, next)) {
      // 바뀐 것이 없다 — 물어본 때만 적는다(storeCheckDue)
      if (isStoreSub(cur)) tx.set(userRef, { sub: { checkedAt: asked } }, { merge: true });
      return { sub: cur, changed: false };
    }
    const sub: Subscription = { ...next, checkedAt: asked, updatedAt: new Date().toISOString() };
    tx.set(userRef, { sub }, REPLACE_SUB);
    tx.set(db.collection('subEvents').doc(), {
      uid, kind: 'store', at: FieldValue.serverTimestamp(),
      detail: {
        status: sub.status, expires: sub.expiresAt, product: sub.productId, store: sub.source, plan: sub.plan ?? 'premium',
        ...(sub.waitlist !== cur.waitlist ? { waitlist: sub.waitlist } : {}),
      },
    });
    return { sub, changed: true };
  });
}
