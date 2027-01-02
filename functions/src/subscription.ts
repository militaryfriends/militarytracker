/**
 * 구독·계정 콜러블.
 *
 * users/{uid}.sub 를 바꿀 수 있는 경로는 이 파일과 entitlement.ts 의 writeSub 뿐이다.
 * 보안 규칙이 클라이언트의 sub 수정·삭제를 막고, users 문서 삭제도 서버(accountDelete)만
 * 할 수 있으므로, 앱을 뜯어 고쳐도 스스로 PRO 가 되거나 체험을 다시 받을 수 없다.
 */
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import {
  db, loadAccount, writeSub, logGrant, addDays, hasAdminClaim, requireAuth,
  isProSub, isStoreSub, keepOf, normalizeSub, storeCheckDue, REPLACE_SUB, type Subscription,
} from './entitlement';
import { syncStore } from './revenuecat';
import { applyBonus, noteAppleBonus } from './eventBonus';
import { bonusWaiting, canDefer, eventFor, type EventNo } from './eventPure';
import { forgetSocialLinks } from './socialKr';
import { blockOf, claimByEmail, claimByPhone, eventCounts, noteEventStart, importWaitlist, isPhone, normPhone, leaveWaitlist, memberTrack, setWaitlistMode, waitlistInfo, waitlistTrack } from './waitlist';
import { codeBlock, codeNeedsCard, offerDays, type CodeBlock } from './offerPure';
import { deleteBioDevices, handleBio, type BioRequest } from './biometric';

/** index.ts 의 setGlobalOptions 가 먼저 돌지만, 순서에 기대지 않도록 명시한다 */
const REGION = 'asia-northeast3';
const MAX_INSTANCES = 10;
/** src/config/entitlements.ts 의 TRIAL_DAYS 와 같은 값이어야 한다 */
const TRIAL_DAYS = 14;
/**
 * 카드 없는 서버 체험(subStartTrial) — 2026-11-28 대표 결정으로 닫았다: 무료 기간도 결제 수단을 등록해야 시작한다.
 * 무료 체험은 앱의 스토어 결제창(등록 → 끝나면 자동 결제, 그 전에 언제든 해지)으로만 준다.
 * 다시 열려면 true + 앱 src/config/entitlements.ts 의 NO_CARD_TRIAL.
 */
const NO_CARD_TRIAL: boolean = false;
/** 프로모션 코드 1개가 줄 수 있는 최대 일수 — 실수로 365000 을 넣는 사고 방지 */
const MAX_PROMO_DAYS = 400;
/** 프로모 코드 규격. 콘솔에서 만들 때도 이 규격을 지킬 것 (짧은 코드는 추측된다) */
const PROMO_CODE = /^[A-Z0-9][A-Z0-9-]{5,39}$/;
/** 계정당 하루 코드 시도 횟수 — 무차별 대입 방지 */
const PROMO_ATTEMPTS_PER_DAY = 10;

const opts = { region: REGION, maxInstances: MAX_INSTANCES, timeoutSeconds: 20, memory: '256MiB' as const };

/** 남은 기간이 있으면 그 위에 더한다(이미 지난 날부터는 세지 않는다) */
function extend(sub: Subscription, days: number): string {
  const base = isProSub(sub) && sub.expiresAt ? Math.max(Date.now(), Date.parse(sub.expiresAt)) : Date.now();
  return addDays(days, Number.isFinite(base) ? base : Date.now());
}

const kstDay = (): string =>
  new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

// ─── 현재 상태 ─────────────────────────────────────────────────────────────
/** 기간이 끝난 지급분(코드 · 관리자)을 만료로 적는다. 묻고 기다리는 사이 바뀐 값(새 자격 · 새 지급)이 있으면 그 값을 둔다 */
async function closeEnded(uid: string): Promise<Subscription> {
  const ref = db.collection('users').doc(uid);
  return db.runTransaction(async (tx) => {
    const cur = normalizeSub((await tx.get(ref)).data()?.sub);
    if (cur.tier !== 'pro' || isStoreSub(cur) || isProSub(cur)) return cur;
    const sub: Subscription = { ...cur, tier: 'free', status: 'expired', updatedAt: new Date().toISOString() };
    tx.set(ref, { sub }, REPLACE_SUB);
    return sub;
  });
}

/** 이벤트 1개월 더하기 — 실패해도 지금 상태를 그대로 돌려준다 */
async function bonusNow(uid: string, sub: Subscription): Promise<Subscription> {
  try { return (await applyBonus(uid)) ?? sub; } catch (e) { logger.warn('event bonus failed', { uid, e: String(e) }); return sub; }
}

export const subStatus = onCall(opts, async (req: CallableRequest<{ claim?: boolean; v?: number; bio?: BioRequest }>) => {
  // 생체 로그인 — 로그인 전에도 불러야 해서 인증 확인보다 앞에 둔다(biometric.ts. 콜러블을 새로 만들면 공개 호출 설정을 콘솔에서 따로 켜야 한다)
  if (req.data?.bio) return handleBio(req);
  const uid = requireAuth(req);
  const acc = await loadAccount(uid, hasAdminClaim(req));

  // 대기자 명단 — 로그인한 이메일이 명단에 있으면 무료 자격을 건다(인증 메일을 눌렀는지는 보지 않는다, 1/1 · 결제 수단을 등록하면 시작, 계정당 한 번 확인)
  // v 를 안 보내는 옛 앱에는 하루까지 미룬다(offerPure.ts OFFER_V)
  // 이미 다른 계정이 받은 신청이면 오류로 끝내지 않고 까닭만 얹어 보통 답을 준다(1/1). 오류로 끝내면 앱은 까닭을 모르고 세 번 더 물었다
  let waitlistBlock: 'other' | 'spent' | undefined;
  if (req.data?.claim === true) {
    const got = await claimByEmail(uid, req.auth?.token?.email, acc.sub, req.data.v).catch((e) => {
      if ((e as HttpsError).code !== 'already-exists') throw e;
      waitlistBlock = blockOf(e);
      return null;
    });
    if (got) return { sub: got, pro: acc.isAdmin || isProSub(got), waitlist: got.waitlist };
  }

  // RevenueCat 에 다시 묻는 때 —
  //  · 무료 자격자: 결제는 끝났는데 앱이 기록 전에 꺼졌을 수 있다. 스토어 구독이 생겼으면 여기서 적는다
  //  · 스토어 구독: 기간이 지났으면 갱신됐는지, 살아 있어도 하루 두 번쯤 해지 · 환불 · 이전을 본다(storeCheckDue)
  //  · 코드 · 관리자 지급이 끝난 사람: 그 사이 스토어 구독이 있었을 수 있어 닫기 전에 한 번 본다
  const ended = (s: Subscription): boolean => s.tier === 'pro' && !isStoreSub(s) && !isProSub(s) && s.status !== 'expired';
  let sub = acc.sub;
  let answered = true;
  if (sub.waitlist === 'eligible' || storeCheckDue(sub) || ended(sub)) {
    try {
      ({ sub } = await syncStore(uid));
    } catch (e) {
      // 결제를 아직 연결하지 않은 서버면 물을 것도 없다 — 그 밖에는 스토어 답을 못 들은 것
      answered = (e as HttpsError).code === 'failed-precondition';
      logger.warn('store sync failed', { uid, e: String(e) });
    }
  }

  // 만료됐는데 tier 가 pro 로 남아 있으면 정리한다 — RevenueCat 이 답했을 때만. 예전엔 묻지 못한 날에도 만료로 적어,
  // 돈을 낸 사람이 구매 복원을 누를 때까지 잠겼다(12/25). 못 들었으면 그대로 두고 다음에 다시 묻는다(지난 날짜라 열리지는 않는다)
  if (answered && ended(sub)) sub = await closeEnded(uid);
  // 이벤트로 더 받을 1개월이 남아 있으면 이어서 해 본다(eventBonus.ts)
  if (canDefer(sub)) sub = await bonusNow(uid, sub);
  return { sub, pro: acc.isAdmin || isProSub(sub), ...(waitlistBlock ? { waitlistBlock } : {}) };
});

// ─── 무료 체험 ─────────────────────────────────────────────────────────────
export const subStartTrial = onCall(opts, async (req) => {
  const uid = requireAuth(req);
  if (TRIAL_DAYS <= 0 || !NO_CARD_TRIAL) {
    throw new HttpsError(
      'failed-precondition',
      '무료 체험은 앱에서 결제 수단을 등록한 뒤 시작할 수 있습니다. 무료 기간에 해지하면 결제되지 않습니다.',
      { reason: 'card_required' }
    );
  }

  // 일회용 메일로 계정을 찍어내 체험을 반복하는 것을 막는다.
  // 앱은 이 reason 을 보고 "인증 메일 다시 보내기" 를 띄운다.
  if (req.auth?.token?.email_verified !== true) {
    throw new HttpsError(
      'failed-precondition',
      '이메일 인증 후 무료 체험을 시작할 수 있습니다. 받은 메일함을 확인해주세요.',
      { reason: 'email_unverified' }
    );
  }

  const acc = await loadAccount(uid, hasAdminClaim(req));
  if (acc.sub.trialUsed) {
    throw new HttpsError('failed-precondition', '무료 체험은 계정당 한 번만 이용할 수 있습니다.');
  }
  if (isProSub(acc.sub)) {
    throw new HttpsError('failed-precondition', '이미 구독 중입니다.');
  }

  // sub 필드가 어떤 경로로든 초기화됐더라도 감사 로그는 남는다 — 같은 트랜잭션에서
  // 한 번 더 확인하고, 지급과 로그를 원자적으로 쓴다.
  // (subEvents 는 관리자 전용 컬렉션이라 클라이언트가 지울 수 없다)
  const sub: Subscription = {
    tier: 'pro',
    status: 'trial',
    expiresAt: addDays(TRIAL_DAYS),
    source: 'promo',
    productId: 'trial',
    trialUsed: true,
    updatedAt: new Date().toISOString(),
  };
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(
      db.collection('subEvents').where('uid', '==', uid).where('kind', '==', 'trial').limit(1)
    );
    if (!prior.empty) {
      logger.warn('trial re-request blocked by subEvents', { uid });
      throw new HttpsError('failed-precondition', '무료 체험은 계정당 한 번만 이용할 수 있습니다.');
    }
    tx.set(db.collection('users').doc(uid), { sub }, { merge: true });
    tx.set(db.collection('subEvents').doc(), {
      uid, kind: 'trial', detail: { days: TRIAL_DAYS }, at: FieldValue.serverTimestamp(),
    });
  });
  return { sub, pro: true };
});

// ─── 프로모션 코드 ─────────────────────────────────────────────────────────
/**
 * promoCodes/{CODE} 문서 형태 (콘솔에서 직접 만든다):
 *   { days: 30, maxUses: 100, uses: 0, active: true, note: '런칭 베타',
 *     validUntil: '2026-12-31T23:59:59.000Z' }   // validUntil 은 선택
 * CODE 는 PROMO_CODE 규격(대문자·숫자·하이픈, 6~40자). 짧고 뻔한 코드는 만들지 말 것.
 *
 * 실패 사유는 사용자에게 구분해 주지 않는다 — "존재하지 않음/비활성/만료/소진" 을
 * 나눠 알려주면 코드 존재 여부를 탐색하는 오라클이 된다.
 */
const PROMO_FAIL = '사용할 수 없는 코드입니다.';
/** 코드로 무료 자격을 받을 수 없는 까닭(offerPure.ts codeBlock) */
const CODE_BLOCK_MSG: Record<CodeBlock, string> = {
  used: '이미 무료 기간을 받으신 계정입니다. 무료 혜택은 계정마다 한 번입니다.',
  eligible: '이미 무료 혜택이 확인된 계정입니다. 구독 화면에서 결제 수단을 등록하시면 바로 시작됩니다.',
  using: '지금 이용 중인 기간이 있어 코드를 쓸 수 없습니다. 기간이 끝난 뒤 다시 넣어 주세요.',
};

/**
 * 옛 앱에서 번호로 확인한 대기자에게(offerPure.ts OFFER_V) — 앱이 번호 칸 아래에 이 글을 그대로 보인다. 다시 켜면 새 코드가
 * 번호를 또 묻지 않고 혜택을 알려 준다(1.1.4 부터). 1.1.2 는 다시 켜도 새 코드가 없어 업데이트를 같이 말한다(12/28). 일반 무료를 먼저 시작하면 아이폰에서는 대기자 무료를 못 받아(그룹마다 한 번) 그것도 말한다.
 */
const PHONE_RESTART = '사전 신청이 확인됐어요! 앱을 완전히 껐다가 다시 켜시면 무료 혜택이 바로 떠요. 안 보이면 스토어에서 앱을 업데이트하고 한 번 더 껐다 켜 주세요. 14일 무료를 먼저 시작하시면 이 혜택을 못 받으실 수 있어요.';

/** 하루 시도 횟수 — 맞든 틀리든 확인하기 전에 따로 먼저 적는다. 코드 · 휴대폰 번호가 함께 쓴다 */
async function countAttempt(uid: string): Promise<void> {
  const ref = db.collection('promoAttempts').doc(uid);
  const today = kstDay();
  await db.runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data() as { day?: string; n?: number } | undefined;
    const n = a?.day === today ? Number(a.n) || 0 : 0;
    if (n >= PROMO_ATTEMPTS_PER_DAY) {
      throw new HttpsError('resource-exhausted', '오늘은 더 이상 코드를 입력할 수 없습니다. 내일 다시 시도해주세요.');
    }
    tx.set(ref, { day: today, n: n + 1, uid }, { merge: true });
  });
}

export const subRedeemPromo = onCall(
  { ...opts, timeoutSeconds: 30 },
  async (req: CallableRequest<{ code?: string; v?: number }>) => {
    const uid = requireAuth(req);
    const code = String(req.data?.code ?? '').trim().toUpperCase().slice(0, 40);
    if (!code) throw new HttpsError('invalid-argument', '코드를 입력해주세요.');

    // 휴대폰 번호 → 대기자 명단 확인 (코드와 같은 하루 시도 횟수를 쓴다)
    const phone = normPhone(code);
    if (/^[0-9+\-\s]+$/.test(code) && isPhone(phone)) {
      await countAttempt(uid);
      const sub = await claimByPhone(uid, phone, req.data?.v);
      if (!sub) throw new HttpsError('failed-precondition', '대기자 명단에서 이 번호를 찾지 못했습니다.');
      if (sub === 'held') throw new HttpsError('failed-precondition', PHONE_RESTART, { reason: 'restart' });
      // 무료 자격만 건다 — 무료 기간은 앱에서 결제 수단을 등록하면 시작된다(waitlist.ts)
      return { sub, pro: isProSub(sub), waitlist: sub.waitlist };
    }
    if (!PROMO_CODE.test(code)) throw new HttpsError('failed-precondition', PROMO_FAIL);

    await countAttempt(uid);

    const codeRef = db.collection('promoCodes').doc(code);
    const first = (await codeRef.get()).data();
    if (first?.event === true) return redeemEvent(req, uid, code, first);
    const useRef = db.collection('promoRedemptions').doc(`${uid}__${code}`);
    const userRef = db.collection('users').doc(uid);
    // 2027-01-01 부터 코드는 무료 자격까지만 — 결제 수단을 등록하면 스토어 무료 기간이 시작된다(대기자와 같은 길)
    const needsCard = codeNeedsCard();
    // 찾기(query)는 트랜잭션 밖에서 — 안에서 하면 범위까지 잠겨, 여러 명이 동시에 코드를 넣을 때 서로 막힌다(1/1, waitlist.ts applicant).
    // 같은 계정이 코드 두 개를 동시에 넣어도 안에서 읽는 계정 문서가 하나만 통과시킨다(codeBlock 'eligible')
    const usedAny = needsCard ? await db.collection('promoRedemptions').where('uid', '==', uid).limit(1).get() : null;

    const out = await db.runTransaction(async (tx) => {
      const [codeSnap, useSnap, userSnap] = await Promise.all([tx.get(codeRef), tx.get(useRef), tx.get(userRef)]);

      if (!codeSnap.exists) throw new HttpsError('failed-precondition', PROMO_FAIL);
      const c = codeSnap.data() as {
        days?: number; maxUses?: number; uses?: number; active?: boolean; validUntil?: string;
        /** 'max' 면 맥스 코드(12/15). 없으면 프리미엄 */
        plan?: string;
      };
      if (c.active === false) throw new HttpsError('failed-precondition', PROMO_FAIL);
      if (c.validUntil && Date.parse(c.validUntil) < Date.now()) {
        throw new HttpsError('failed-precondition', PROMO_FAIL);
      }
      const uses = Number(c.uses ?? 0);
      const maxUses = Number(c.maxUses ?? 0);
      if (maxUses > 0 && uses >= maxUses) throw new HttpsError('failed-precondition', PROMO_FAIL);
      if (!needsCard && useSnap.exists) throw new HttpsError('already-exists', '이미 사용한 코드입니다.');

      const days = Math.min(MAX_PROMO_DAYS, Math.max(1, Math.round(Number(c.days ?? 0))));
      if (!Number.isFinite(days) || !days) throw new HttpsError('failed-precondition', PROMO_FAIL);

      const current = normalizeSub(userSnap.data()?.sub);
      const at = new Date().toISOString();
      let next: Subscription;
      if (needsCard) {
        // 못 받는 계정이면 코드 사용 수를 건드리기 전에 까닭을 알려 준다
        const block = codeBlock({ pro: isProSub(current), waitlist: current.waitlist, usedCode: !!usedAny && !usedAny.empty });
        if (block) throw new HttpsError('failed-precondition', CODE_BLOCK_MSG[block], { reason: `code_${block}` });
        next = { ...current, updatedAt: at, waitlist: 'eligible', waitlistDays: offerDays(days), waitlistFrom: 'code' };
      } else {
        next = {
          tier: 'pro',
          status: 'active',
          expiresAt: extend(current, days),
          source: 'promo',
          productId: code,
          trialUsed: current.trialUsed,
          updatedAt: at,
          ...(c.plan === 'max' || current.plan === 'max' ? { plan: 'max' as const } : {}),
          ...keepOf(current),
        };
      }

      tx.set(userRef, { sub: next }, REPLACE_SUB);
      tx.set(useRef, { uid, code, days, at, ...(needsCard ? { card: true } : {}) });
      tx.update(codeRef, { uses: uses + 1 });
      return next;
    });

    await logGrant(uid, needsCard ? 'promo_eligible' : 'promo', { code });
    return { sub: out, pro: isProSub(out), waitlist: out.waitlist };
  }
);

/** 이벤트 코드를 쓸 수 없는 까닭(eventPure.ts) */
const EVENT_NO: Record<EventNo, string> = {
  three: '3개월 무료 혜택을 받으신 분은 이번 이벤트 대상이 아니에요. 받으신 혜택은 그대로예요.',
  given: '지금 무료로 쓰고 계신 기간이 있어 이번 이벤트 대상이 아니에요.',
  max: 'PREMIUM에만 적용되는 이벤트예요. MAX를 쓰시는 동안에는 이 코드를 쓸 수 없어요.',
  again: '이 이벤트 혜택은 이미 받으셨어요. 계정마다 한 번이에요.',
  ended: '이미 무료 기간을 쓰신 계정이에요. 무료 혜택은 계정마다 한 번이에요.',
  code: '이미 확인된 무료 혜택이 있어요. 구독 화면에서 결제 수단을 등록하시면 시작돼요.',
};

/**
 * 인스타 10만 이벤트 코드(2027-01-01, eventPure.ts) — promoCodes 문서에 event: true 가 있는 코드.
 *   { event: true, days: 30, active: true, validUntil: '…', note: '…' }
 * 공개 코드라 한꺼번에 몰린다. 모두가 같은 코드 문서를 고쳐 쓰면 서로 막히므로(1/1 대기자 확인에서 겪은 것) 쓴 횟수(uses)는 세지 않는다 —
 * 몇 명이 썼는지는 promoRedemptions 로 센다(waitlist.ts eventCounts).
 */
async function redeemEvent(
  req: CallableRequest<{ code?: string; v?: number }>, uid: string, code: string, c: FirebaseFirestore.DocumentData,
): Promise<{ sub: Subscription; pro: boolean; waitlist?: string; event: 'start' | 'add' | 'keep' }> {
  if (c.active === false || (c.validUntil && !(Date.parse(String(c.validUntil)) >= Date.now()))) {
    throw new HttpsError('failed-precondition', PROMO_FAIL);
  }
  const days = offerDays(Number(c.days) || 30);
  const userRef = db.collection('users').doc(uid);
  const useRef = db.collection('promoRedemptions').doc(`${uid}__${code}`);

  // 누구인지부터 — 아직 확인 전인 대기자는 지금 확인하고, 스토어 구독은 지금 상태를 물어본다. 못 물었으면 적어 둔 값으로
  const acc = await loadAccount(uid, hasAdminClaim(req));
  if (acc.sub.waitlist !== 'eligible' && acc.sub.waitlist !== 'claimed' && !isProSub(acc.sub)) {
    await claimByEmail(uid, req.auth?.token?.email, acc.sub, req.data?.v).catch((e) => logger.warn('event waitlist check failed', { uid, e: String(e) }));
  }
  if (isStoreSub(acc.sub) || acc.sub.waitlist === 'eligible') {
    await syncStore(uid, 4_000).catch((e) => logger.warn('event store check failed', { uid, e: String(e) }));
  }
  const used = (await db.collection('promoRedemptions').where('uid', '==', uid).limit(20).get()).docs;

  const out = await db.runTransaction(async (tx) => {
    const [userSnap, useSnap] = await tx.getAll(userRef, useRef);
    const cur = normalizeSub(userSnap.data()?.sub);
    const plan = eventFor({ sub: cur, again: useSnap.exists, others: used.filter((d) => d.id !== useRef.id).map((d) => Number(d.data().days) || 0) });
    if (plan.do === 'no') throw new HttpsError('failed-precondition', EVENT_NO[plan.why], { reason: `event_${plan.why}` });
    if (plan.do === 'keep') return { sub: cur, event: 'keep' as const };
    const at = new Date().toISOString();
    const add: Partial<Subscription> = plan.do === 'start'
      ? { waitlist: 'eligible', waitlistDays: days, waitlistFrom: 'code' }
      : { bonusDays: days };
    const next: Subscription = { ...cur, ...add, updatedAt: at };
    tx.set(userRef, { sub: next }, REPLACE_SUB);
    tx.set(useRef, { uid, code, days, at, event: plan.do, card: true });
    return { sub: next, event: plan.do };
  });
  if (out.event === 'start') await noteEventStart(uid, days);
  if (out.event !== 'keep') await logGrant(uid, `event_${out.event}`, { code, days });
  const sub = canDefer(out.sub) ? await bonusNow(uid, out.sub) : out.sub;
  return { sub, pro: acc.isAdmin || isProSub(sub), waitlist: sub.waitlist, event: out.event };
}

// ─── 관리자 지급 ───────────────────────────────────────────────────────────
export const subGrant = onCall(
  // 회원 현황은 회원 모두를 읽어 센다 — 사람이 몰려도 넘치지 않게 넉넉히
  { ...opts, timeoutSeconds: 60, memory: '512MiB' },
  async (req: CallableRequest<{
    uid?: string; days?: number | null; note?: string; waitlist?: unknown;
    waitlistInfo?: boolean; waitlistTrack?: boolean; waitlistMode?: unknown;
    /** 회원 현황(memberTrackPure.ts). find 는 목록이 잘렸을 때 이름 · 이메일로 찾기 */
    memberTrack?: boolean; find?: unknown;
    /** 지급 요금제 — 'premium' 이 아니면 맥스(12/15: 관리자 지급은 대개 테스터 · 클라 계정이라 기본 맥스) */
    plan?: unknown;
  }>) => {
    const caller = requireAuth(req);
    const me = await loadAccount(caller, hasAdminClaim(req));
    if (!me.isAdmin) throw new HttpsError('permission-denied', '관리자만 사용할 수 있습니다.');

    // 대기자 명단 가져오기 — 콜러블을 새로 만들면 공개 호출 설정을 콘솔에서 따로 켜야 해서 여기에 붙였다
    if (req.data?.waitlist !== undefined) {
      const r = await importWaitlist(req.data.waitlist);
      logger.info('waitlist import', { by: caller, ...r });
      return r;
    }
    // 대기자 혜택 기간 방식(명단 기준 · 모두 3개월 · 모두 1개월) — 관리자 앱 화면에서 실시간으로
    if (req.data?.waitlistInfo === true) return waitlistInfo();
    if (req.data?.memberTrack === true) return memberTrack(req.data.find);
    if (req.data?.waitlistTrack === true) {
      const [track, event] = await Promise.all([waitlistTrack(), eventCounts().catch(() => null)]);
      return { ...track, event };
    }
    if (req.data?.waitlistMode !== undefined) {
      const r = await setWaitlistMode(req.data.waitlistMode, caller);
      logger.info('waitlist mode', { by: caller, ...r });
      return r;
    }

    const target = String(req.data?.uid ?? '').trim();
    if (!target || target.length > 128) throw new HttpsError('invalid-argument', '대상 uid 가 필요합니다.');
    const targetSnap = await db.collection('users').doc(target).get();
    if (!targetSnap.exists) throw new HttpsError('not-found', '대상 사용자가 없습니다.');

    const raw = req.data?.days;
    // days 가 null 이면 무기한
    let days: number | null;
    if (raw === null || raw === undefined) {
      days = null;
    } else {
      const n = Math.round(Number(raw));
      if (!Number.isFinite(n) || n < 1) throw new HttpsError('invalid-argument', 'days 는 1 이상이어야 합니다.');
      days = Math.min(MAX_PROMO_DAYS * 10, n);
    }

    // 지급으로 덮으면 결제일과 해지 자리가 사라진 채 스토어는 계속 돈을 받는다. 한동안 앱을 안 연 사람은
    // 갱신된 것이 아직 안 적혀 있을 수 있어, 스토어에서 산 적이 있으면 먼저 물어본다(답을 못 들으면 주지 않는다)
    let current = normalizeSub(targetSnap.data()?.sub);
    if (isStoreSub(current)) current = (await syncStore(target)).sub;
    if (isStoreSub(current) && isProSub(current)) {
      throw new HttpsError('failed-precondition', '스토어에서 구독 중인 계정이라 줄 수 없습니다. 구독이 끝난 뒤에 주세요.');
    }
    const plan = req.data?.plan === 'premium' ? 'premium' : 'max';
    await logGrant(target, 'admin_grant', { by: caller, days, plan, note: String(req.data?.note ?? '').slice(0, 200) });
    const sub = await writeSub(target, {
      tier: 'pro',
      status: 'active',
      expiresAt: days === null ? null : extend(current, days),
      source: 'admin',
      productId: null,
      trialUsed: current.trialUsed,
      ...(plan === 'max' ? { plan: 'max' as const } : {}),
      ...keepOf(current),
    });
    logger.info('subGrant', { by: caller, target, days, plan });
    return { sub, pro: true };
  }
);

// ─── 스토어 영수증 ─────────────────────────────────────────────────────────
/**
 * 앱이 구매 · 복원을 마친 뒤 부른다. 앱이 보낸 영수증은 쓰지 않고, 서버가 RevenueCat 에
 * 이 uid 의 구독을 직접 물어 기록한다(revenuecat.ts). 아무 값이나 보내 PRO 가 되는 길이 없다.
 */
export const subApplyReceipt = onCall({ ...opts, timeoutSeconds: 30 }, async (req) => {
  const uid = requireAuth(req);
  let { sub } = await syncStore(uid);
  // 이벤트 1개월 — 구글은 방금 시작한 구독의 결제일을 미루고, 아이폰은 앱이 App Store 에서 받았다고 알려 온 것을 적는다
  if (canDefer(sub)) sub = await bonusNow(uid, sub);
  else if (bonusWaiting(sub)) {
    const { bonus, from } = (req.data ?? {}) as { bonus?: unknown; from?: unknown };
    if (bonus === true) sub = (await noteAppleBonus(uid, typeof from === 'string' ? from : undefined)) ?? sub;
  }
  return { sub, pro: isProSub(sub) };
});

// ─── 계정 삭제 ─────────────────────────────────────────────────────────────
/**
 * 계정과 하위 데이터를 서버가 지운다.
 *
 * 왜 서버인가:
 *  - 클라이언트가 users 문서를 지울 수 있으면 sub/usage 를 초기화하는 우회로가 된다.
 *    그래서 보안 규칙에서 owner delete 를 뺐다.
 *  - deleteUser 는 "최근 로그인" 을 요구해 대부분의 사용자가 여기서 막혔다. Admin SDK 는 그 제약이 없다.
 *  - 데이터를 지우다 실패해도 auth 는 마지막에 지우므로 재시도가 가능하다.
 */
async function deleteByQuery(q: FirebaseFirestore.Query): Promise<number> {
  let total = 0;
  for (;;) {
    const snap = await q.limit(400).get();
    if (snap.empty) return total;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
    if (snap.size < 400) return total;
  }
}

export const accountDelete = onCall({ ...opts, timeoutSeconds: 120 }, async (req) => {
  const uid = requireAuth(req);

  // 무료를 시작하지 않은 대기자 — 명단 자리를 풀어, 같은 이메일 · 번호로 다시 가입해도 받을 수 있게.
  // 시작했는지는 스토어에 마지막으로 확인한다. 시작했으면 다 쓴 신청으로 남기고, 확인하지 못하면 묶인 채로 둔다
  const acc = await loadAccount(uid);
  if ((acc.sub.waitlist === 'eligible' && !acc.sub.waitlistFrom) || acc.sub.waitlist === 'claimed') {
    try {
      if (acc.sub.waitlist === 'eligible') await syncStore(uid);
      await leaveWaitlist(uid);
    } catch (e) {
      logger.warn('waitlist release skipped', { uid, e: String(e) });
    }
  }

  const logs = await deleteByQuery(db.collection('workoutLogs').where('userId', '==', uid));
  const weights = await deleteByQuery(db.collection('weights').where('userId', '==', uid));
  const meals = await deleteByQuery(db.collection('meals').where('userId', '==', uid));
  const promos = await deleteByQuery(db.collection('promoRedemptions').where('uid', '==', uid));
  // 내 변화 프로젝트 — 체형 수치가 들어 있는 개인정보라 전부 지운다
  const body = (await Promise.all(
    ['bodyAnalyses', 'bodyProjects', 'checkins', 'bodyReports', 'aiReports', 'feedback', 'feedbackPhotos', 'adminPush']
      .map((c) => deleteByQuery(db.collection(c).where('userId', '==', uid)))
  )).reduce((a, b) => a + b, 0);
  await deleteBioDevices(uid);
  // 카카오 · 네이버로 이어진 계정 — 카카오 쪽 연결을 끊고 연결 기록을 지운다(실패해도 삭제는 계속)
  await forgetSocialLinks(uid).catch((e) => logger.warn('social unlink skipped', { uid, e: String(e) }));
  await db.collection('promoAttempts').doc(uid).delete();
  await db.collection('aiCost').doc(uid).delete();
  await db.collection('quotaGrants').doc(uid).delete();
  await db.collection('coachState').doc(uid).delete();
  await db.collection('coachMemory').doc(uid).delete();
  await db.collection('myFoods').doc(uid).delete();
  await db.collection('waitlistChecks').doc(uid).delete();
  await db.collection('eventBonus').doc(uid).delete();
  await db.collection('plans').doc(uid).delete();
  await db.collection('users').doc(uid).delete();
  // subEvents 는 감사 로그라 남긴다 (uid 만 있고 개인정보는 없다)

  await getAuth().deleteUser(uid);
  logger.info('accountDelete', { uid, logs, weights, meals, promos, body });
  return { ok: true };
});
