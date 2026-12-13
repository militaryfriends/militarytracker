/**
 * 대기자 명단 혜택 — 출시 전 신청자(Tally 폼: 이름 · 이메일 · 휴대폰)에게 무료 기간(3개월 · 1개월)을 준다.
 *
 * 2026-11-28 대표 결정: 무료 기간도 결제 수단을 등록해야 시작한다 — 스토어 결제창에서 등록하고,
 * 무료 기간이 끝나면 월 구독으로 자동 결제, 그 전에 언제든 해지. 그래서 명단 확인만으로는 프리미엄을 켜지 않고
 * sub.waitlist = 'eligible' + waitlistDays(무료 자격)만 적는다. 무료 기간 자체는 스토어가 준다:
 *  · iOS: App Store 일회용 오퍼 코드(offerCodes.ts) · Android: 개발자 지정 혜택(태그 waitlist-3m · waitlist-1m)
 * 스토어 구독이 생기면 revenuecat.ts 가 'claimed' 로 바꾼다. (11/28 전에 바로 받은 계정은 'claimed' 그대로)
 *
 * 명단은 waitlist/{해시} 문서로만 둔다. 이메일 · 번호 원문은 저장하지 않는다(해시만 — 신청 목적인
 * "출시 알림" 밖으로 개인정보를 늘리지 않으려고). 문서 { kind, days, claimedBy?, claimedAt? }.
 *  · 이메일: 인증된 가입 이메일이 명단에 있으면 subStatus({ claim: true }) 때 자동 확인
 *  · 휴대폰: 웹 "코드 입력" 칸에 번호를 넣으면 subRedeemPromo 가 여기로 넘긴다(시도 횟수 제한 공유)
 * 한 항목은 한 계정만, 한 계정은 한 번만 받는다.
 * 명단 넣기: 관리자가 subGrant({ waitlist: [{ email?, phone?, days }] }) (앱 MY › 설정 › 관리자 · 대기자 명단).
 */
import { createHash } from 'crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { db, normalizeSub, Subscription, logGrant } from './entitlement';

/** 명단 한 줄이 줄 수 있는 최대 일수 */
const MAX_WAITLIST_DAYS = 400;
const SALT = 'mt-waitlist-v1:';

export const normEmail = (v: unknown): string => String(v ?? '').trim().toLowerCase();
/** 010-1234-5678 · +82 10 1234 5678 → 01012345678 */
export function normPhone(v: unknown): string {
  let d = String(v ?? '').replace(/[^0-9]/g, '');
  if (d.startsWith('82')) d = `0${d.slice(2)}`;
  return d;
}
export const isPhone = (v: string): boolean => /^01[016789][0-9]{7,8}$/.test(v);
const isEmail = (v: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 200;

const key = (kind: 'email' | 'phone', v: string) =>
  createHash('sha256').update(`${SALT}${kind}:${v}`).digest('hex');

export interface WaitlistRow { email?: unknown; phone?: unknown; days?: unknown }

/** 관리자 가져오기 — 같은 사람을 다시 넣어도 덮어쓰기만 한다(받은 기록은 유지) */
export async function importWaitlist(rows: unknown): Promise<{ added: number; skipped: number }> {
  const list = (Array.isArray(rows) ? rows : []).slice(0, 5000) as WaitlistRow[];
  let added = 0;
  let skipped = 0;
  let batch = db.batch();
  let n = 0;
  for (const r of list) {
    const days = Math.min(MAX_WAITLIST_DAYS, Math.max(1, Math.round(Number(r?.days ?? 90))));
    const email = normEmail(r?.email);
    const phone = normPhone(r?.phone);
    const targets: ['email' | 'phone', string][] = [];
    if (isEmail(email)) targets.push(['email', email]);
    if (isPhone(phone)) targets.push(['phone', phone]);
    if (!targets.length || !Number.isFinite(days)) { skipped++; continue; }
    // 같은 신청 줄의 이메일 · 번호 항목을 한 묶음(row)으로 — 한 사람이 두 계정으로 두 번 받지 않게(claim)
    const row = createHash('sha256').update(`${SALT}row:${isEmail(email) ? email : ''}|${isPhone(phone) ? phone : ''}`).digest('hex');
    for (const [kind, v] of targets) {
      batch.set(db.collection('waitlist').doc(key(kind, v)), { kind, days, row, at: new Date().toISOString() }, { merge: true });
      n++;
      if (n >= 400) { await batch.commit(); batch = db.batch(); n = 0; }
    }
    added++;
  }
  if (n) await batch.commit();
  // 명단을 넣은 시각 — 그 전에 가입해 '명단에 없음'으로 확인된 계정도 다음 접속 때 다시 본다(claimByEmail)
  if (added) await db.collection('serverConfig').doc('waitlist').set({ importedAt: new Date().toISOString() }, { merge: true });
  return { added, skipped };
}

/**
 * 명단 항목 하나로 무료 자격(eligible)을 건다. 없는 항목이면 null.
 * 프리미엄은 여기서 켜지 않는다 — 결제 수단을 등록하고 스토어 무료 기간을 시작해야 켜진다(위 머리말).
 * 같은 사람이 이메일 · 번호 두 항목을 갖고 있어도 계정의 sub.waitlist 가 이미 eligible · claimed 라 한 번만 받는다.
 */
async function claim(uid: string, kind: 'email' | 'phone', value: string): Promise<Subscription | null> {
  const ref = db.collection('waitlist').doc(key(kind, value));
  const userRef = db.collection('users').doc(uid);
  const out = await db.runTransaction(async (tx) => {
    const [w, u] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    if (!w.exists) return null;
    const d = w.data() as { days?: number; claimedBy?: string; row?: string };
    // 같은 신청 줄의 다른 항목(이메일 ↔ 번호) — 같이 묶어, 다른 계정이 나머지 항목으로 또 받지 못하게 한다
    // (row 는 11/28 이후 가져온 명단에만 있다 — 그 전 명단은 한 번 더 넣으면 생긴다)
    const sibs = d.row
      ? (await tx.get(db.collection('waitlist').where('row', '==', d.row).limit(4))).docs.filter((s) => s.id !== ref.id)
      : [];
    const cur = normalizeSub(u.data()?.sub);
    if (cur.waitlist === 'claimed' || cur.waitlist === 'eligible') {
      throw new HttpsError('already-exists', '대기자 혜택은 이미 확인된 계정입니다.');
    }
    const taken = [w, ...sibs].map((s) => (s.data() as { claimedBy?: string } | undefined)?.claimedBy).find((c) => c && c !== uid);
    if (taken) throw new HttpsError('already-exists', '이미 다른 계정에서 받은 혜택입니다.');
    const days = Math.min(MAX_WAITLIST_DAYS, Math.max(1, Math.round(Number(d.days ?? 90))));
    const at = new Date().toISOString();
    const next: Subscription = { ...cur, updatedAt: at, waitlist: 'eligible', waitlistDays: days };
    tx.set(userRef, { sub: next }, { merge: true });
    for (const s of [w, ...sibs]) tx.set(s.ref, { claimedBy: uid, claimedAt: at }, { merge: true });
    return { sub: next, days };
  });
  if (!out) return null;
  await logGrant(uid, 'waitlist_eligible', { kind, days: out.days });
  return out.sub;
}

/**
 * 인증된 이메일로 자동 확인 (subStatus).
 * '명단에 없음(none)'으로 확인된 계정도 그 뒤에 명단이 새로 들어왔으면 한 번 더 본다(12/13 — 출시 직전까지 대기자가
 * 늘어 명단을 여러 번 넣는데, 먼저 가입한 사람이 이메일로는 영영 못 받던 문제). 확인한 시각은 waitlistChecks/{uid}.
 */
export async function claimByEmail(uid: string, email: unknown, verified: boolean, cur: Subscription): Promise<Subscription | null> {
  if (cur.waitlist === 'eligible' || cur.waitlist === 'claimed') return null;
  const e = normEmail(email);
  if (!verified || !isEmail(e)) return null;
  const checkRef = db.collection('waitlistChecks').doc(uid);
  if (cur.waitlist === 'none') {
    const [cfg, chk] = await Promise.all([db.collection('serverConfig').doc('waitlist').get(), checkRef.get()]);
    const importedAt = String(cfg.data()?.importedAt ?? '');
    const checkedAt = String(chk.data()?.at ?? '');
    // 마지막 확인 뒤에 들어온 명단이 없으면 볼 것이 없다
    if (!importedAt || (checkedAt && importedAt <= checkedAt)) return null;
  }
  const sub = await claim(uid, 'email', e);
  if (sub) return sub;
  // 명단에 없음 — 표시만(번호로는 나중에 받을 수 있고, 새 명단이 들어오면 다시 본다).
  // sub.waitlist 한 칸만 쓴다 — 예전엔 읽어 둔 sub 전체를 다시 써서, 그 사이 바뀐 구독 값을 옛 값으로 덮을 수 있었다
  const at = new Date().toISOString();
  await Promise.all([
    cur.waitlist === 'none' ? Promise.resolve() : db.collection('users').doc(uid).set({ sub: { waitlist: 'none' } }, { merge: true }),
    checkRef.set({ at }),
  ]);
  return null;
}

/** 코드 칸에 넣은 휴대폰 번호 (subRedeemPromo) */
export async function claimByPhone(uid: string, phone: string): Promise<Subscription | null> {
  return claim(uid, 'phone', phone);
}
