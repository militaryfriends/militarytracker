/**
 * 생체 로그인(Face ID · 지문) — 로그아웃한 뒤 비밀번호 없이 다시 들어오기 (2026-12-04).
 *
 * 얼굴 · 지문 정보는 앱도 서버도 받지 않는다. 기기가 "맞다"고 할 때만 읽히는 보관함(iOS 키체인 · 안드로이드 키스토어)에
 * 임의 비밀값을 넣어 두고, 서버는 그 **해시만** 가진다(biometricDevices, 클라이언트는 못 읽는다 — 규칙의 기본 거부).
 *   register  로그인한 사용자 + 기기 id → 서버가 비밀값을 만들어 한 번만 돌려준다
 *   login     기기 id + 비밀값 → 맞으면 그 계정의 일회용 로그인 토큰(커스텀 토큰)
 *   revoke    로그인한 사용자가 이 기기 등록을 지운다
 *   health    커스텀 토큰을 만들 권한이 있는지(배포 확인용 — 토큰은 돌려주지 않는다)
 * 비밀값을 로그인 때마다 바꾸지 않는다: 바꾸려면 보관함에 다시 써야 하고 그때 생체 확인 창이 한 번 더 뜬다.
 * 얼굴 · 지문을 새로 등록하면 OS 가 보관함의 값을 못 읽게 만들어 등록이 저절로 무효가 된다.
 * 비밀번호를 바꾸면 그 전에 등록한 기기는 로그인 때 끊긴다(tokensValidAfterTime).
 *
 * 콜러블을 새로 만들지 않고 subStatus 의 bio 인자로 붙인다(새 콜러블은 공개 호출 설정을 콘솔에서 따로 켜야 한다 — CLAUDE.md).
 * login 은 로그인 전에 부르므로 인증 없이 받는다: 비밀값이 256비트라 맞히기는 불가능하고, 틀린 시도가 쌓이면 등록을 지운다.
 */
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { db } from './entitlement';

export interface BioRequest {
  action?: 'register' | 'login' | 'revoke' | 'health';
  deviceId?: string;
  secret?: string;
  /** 기기 표시 이름(설정 화면용) — 'iPhone' · 'Galaxy S24' */
  label?: string;
  platform?: string;
}

const COL = 'biometricDevices';
/** 계정당 기기 수 — 넘으면 가장 오래 안 쓴 기기를 지운다 */
const MAX_DEVICES = 5;
/** 틀린 비밀값이 이만큼 쌓이면 그 기기 등록을 지운다(비밀번호로 다시 로그인해 켜야 한다) */
const MAX_FAILS = 8;
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;
const SECRET = /^[a-f0-9]{64}$/;

const sha = (s: string) => createHash('sha256').update(s).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
/** 어떤 이유로 실패했는지 밖에서 가르지 못하게 한 가지 답 */
const denied = () => new HttpsError('permission-denied', 'BIO_INVALID');

export async function handleBio(req: CallableRequest<{ bio?: BioRequest }>): Promise<Record<string, unknown>> {
  const b = req.data?.bio ?? {};
  const deviceId = typeof b.deviceId === 'string' && DEVICE_ID.test(b.deviceId) ? b.deviceId : null;

  if (b.action === 'health') {
    try {
      await getAuth().createCustomToken('bio-health-check');
      return { ok: true };
    } catch (e) {
      logger.error('bio health: 커스텀 토큰을 만들 수 없음', { error: String((e as Error)?.message ?? e).slice(0, 300) });
      return { ok: false };
    }
  }

  if (b.action === 'login') {
    if (!deviceId || typeof b.secret !== 'string' || !SECRET.test(b.secret)) throw denied();
    const ref = db.collection(COL).doc(deviceId);
    const snap = await ref.get();
    const d = snap.data() as { uid?: string; hash?: string; fails?: number; registeredAt?: number } | undefined;
    if (!d?.uid || !d.hash) throw denied();
    if (!same(sha(b.secret), Buffer.from(d.hash, 'hex'))) {
      const fails = (d.fails ?? 0) + 1;
      if (fails >= MAX_FAILS) await ref.delete(); else await ref.update({ fails });
      logger.warn('bio login: 비밀값 불일치', { deviceId, fails });
      throw denied();
    }
    // 비밀번호를 바꾸면(재설정 포함) Firebase 가 그 계정의 로그인 유효 시각을 새로 찍는다 — 그 전에 등록한 기기는 끊는다.
    // 비밀번호가 새서 남이 자기 기기를 등록해 뒀더라도, 주인이 비밀번호를 바꾸면 그 등록은 더 못 쓴다.
    try {
      const u = await getAuth().getUser(d.uid);
      const validAfter = Date.parse(u.tokensValidAfterTime ?? '');
      if (u.disabled || (Number.isFinite(validAfter) && validAfter > (d.registeredAt ?? 0) + 5000)) {
        await ref.delete();
        logger.info('bio login: 비밀번호가 바뀐 뒤라 등록을 지움', { deviceId });
        throw denied();
      }
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      // 계정이 없어졌다
      await ref.delete().catch(() => {});
      throw denied();
    }
    let token: string;
    try {
      token = await getAuth().createCustomToken(d.uid);
    } catch (e) {
      logger.error('bio login: 커스텀 토큰 실패', { error: String((e as Error)?.message ?? e).slice(0, 300) });
      throw new HttpsError('unavailable', 'BIO_SERVER');
    }
    await ref.update({ fails: 0, lastUsedAt: FieldValue.serverTimestamp() });
    return { token };
  }

  // 아래는 로그인한 사용자만
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  if (!deviceId) throw new HttpsError('invalid-argument', 'BIO_DEVICE');

  if (b.action === 'register') {
    // 켜 놓고 정작 로그인 때 실패하지 않게 — 토큰을 만들 수 있는 서버인지 먼저 본다
    try {
      await getAuth().createCustomToken(uid);
    } catch (e) {
      logger.error('bio register: 커스텀 토큰 실패', { error: String((e as Error)?.message ?? e).slice(0, 300) });
      throw new HttpsError('unavailable', 'BIO_SERVER');
    }
    const secret = randomBytes(32).toString('hex');
    await db.collection(COL).doc(deviceId).set({
      uid, hash: sha(secret).toString('hex'), fails: 0, registeredAt: Date.now(),
      label: typeof b.label === 'string' ? b.label.slice(0, 40) : '',
      platform: b.platform === 'ios' || b.platform === 'android' ? b.platform : '',
      createdAt: FieldValue.serverTimestamp(), lastUsedAt: FieldValue.serverTimestamp(),
    });
    // 기기 수 한도 — 오래 안 쓴 것부터
    const mine = await db.collection(COL).where('uid', '==', uid).get();
    if (mine.size > MAX_DEVICES) {
      const old = mine.docs
        .filter((x) => x.id !== deviceId)
        .sort((x, y) => (x.get('lastUsedAt')?.toMillis?.() ?? 0) - (y.get('lastUsedAt')?.toMillis?.() ?? 0))
        .slice(0, mine.size - MAX_DEVICES);
      await Promise.all(old.map((x) => x.ref.delete()));
    }
    return { secret };
  }

  if (b.action === 'revoke') {
    const ref = db.collection(COL).doc(deviceId);
    const snap = await ref.get();
    if (snap.exists && snap.get('uid') === uid) await ref.delete();
    return { ok: true };
  }

  throw new HttpsError('invalid-argument', 'BIO_ACTION');
}

/** 계정 삭제 때 — 그 계정의 기기 등록을 모두 지운다 */
export async function deleteBioDevices(uid: string): Promise<number> {
  const mine = await db.collection(COL).where('uid', '==', uid).get();
  await Promise.all(mine.docs.map((x) => x.ref.delete()));
  return mine.size;
}
