/**
 * 대기자 명단 혜택 — 출시 전 신청자(Tally 폼: 이름 · 이메일 · 휴대폰)에게 무료 기간(3개월 · 1개월)을 준다.
 *
 * 2026-11-28 대표 결정: 무료 기간도 결제 수단을 등록해야 시작한다 — 스토어 결제창에서 등록하고,
 * 무료 기간이 끝나면 월 구독으로 자동 결제, 그 전에 언제든 해지. 그래서 명단 확인만으로는 프리미엄을 켜지 않고
 * sub.waitlist = 'eligible' + waitlistDays(무료 자격)만 적는다. 무료 기간 자체는 스토어가 준다:
 *  · iOS: 처음 3개월(1개월)이 무료인 전용 상품(mt_pro_monthly_wait3m · _wait1m) · Android: 개발자 지정 혜택(태그 waitlist-3m · waitlist-1m)
 *  코드는 쓰지 않는다 — 누가 받는지는 이메일 · 휴대폰 번호가 명단과 맞는지로만 정한다(12/25 대표)
 * 스토어 구독이 생기면 revenuecat.ts 가 'claimed' 로 바꾼다. (11/28 전에 바로 받은 계정은 'claimed' 그대로)
 *
 * 명단은 waitlist/{해시} 문서로만 둔다. 이메일 · 번호 원문은 저장하지 않는다(해시만 — 신청 목적인
 * "출시 알림" 밖으로 개인정보를 늘리지 않으려고). 문서 { kind, days, row, rows, claimedBy?, claimedAt?, spent? }.
 *  · 이메일: 인증된 가입 이메일이 명단에 있으면 subStatus({ claim: true }) 때 자동 확인
 *    지메일은 점 · +별칭 · googlemail 이 달라도 같은 사람이다. 넣을 때 대표 주소(gmailBox)의 항목(kind 'gmail')을 하나 더 두고,
 *    그 전에 넣은 명단은 대표 주소의 이메일 해시로 찾는다(emailDoc, 12/29)
 *  · 휴대폰: 구독 화면 '휴대폰 번호로 확인하기'(앱 · 웹)에 번호를 넣으면 subRedeemPromo 가 여기로 넘긴다(시도 횟수 제한 공유)
 * 한 신청자는 한 계정만, 한 계정은 한 번만 받는다. 이메일이나 번호가 하나라도 겹치는 신청은 모두 한 사람으로 본다(waitlistPure.ts, 12/29).
 * 현황(누가 가입 · 결제 등록했나): 관리자 subGrant({ memberTrack: true }) → memberTrack(아래) · 앱 관리자 › 회원 현황.
 * 명단 넣기: 관리자가 subGrant({ waitlist: [{ email?, phone?, days }] }) (앱 MY › 설정 › 관리자 · 대기자 명단).
 *
 * 혜택 기간 정하기(12/13 대표 요청 — 관리자가 앱에서 실시간으로): serverConfig/waitlist.mode
 *  · 'date'(기본) — 명단에 적힌 기간(기준일까지 신청 3개월 · 이후 1개월, 한 명 추가는 고른 기간)
 *  · 'm3' · 'm1' — 모두 3개월 · 모두 1개월
 * 바꾸면 아직 '무료 받기'를 안 누른 확인된 계정(sub.waitlist 'eligible')의 waitlistDays 를 바로 고쳐 쓴다 —
 * 앱은 users 문서를 실시간 구독하니 화면 · 결제창 혜택이 바로 바뀐다. 스토어 무료 기간을 이미 시작한 사람('claimed')은 못 바꾼다.
 */
import { createHash } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import * as logger from 'firebase-functions/logger';
import { HttpsError } from 'firebase-functions/v2/https';
import { db, isProSub, isStoreSub, normalizeSub, REPLACE_SUB, type Subscription, logGrant, storeCheckDue } from './entitlement';
import { OFFER_V, gmailBox, holdOffer, offerOf, saysPremium } from './offerPure';
import { syncStore } from './revenuecat';
import { blockedBy, sameApplicant, type Entry } from './waitlistPure';
import { trackWaitlist, type Track, type TrackEntry, type TrackUser } from './waitlistTrackPure';
import { trackMembers, type CodeUse, type MemberTrack, type MemberUser } from './memberTrackPure';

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

export type WaitlistMode = 'date' | 'm3' | 'm1';
const MODE_DAYS: Record<'m3' | 'm1', number> = { m3: 90, m1: 30 };
const modeIn = (v: unknown): WaitlistMode => (v === 'm3' || v === 'm1' ? v : 'date');
const listDays = (v: unknown): number => Math.min(MAX_WAITLIST_DAYS, Math.max(1, Math.round(Number(v ?? 90)) || 90));
/** 지금 방식으로 이 사람이 받을 일수 — listed 는 명단에 적힌 일수 */
const effectiveDays = (mode: WaitlistMode, listed: unknown): number => (mode === 'date' ? listDays(listed) : MODE_DAYS[mode]);
const cfgRef = () => db.collection('serverConfig').doc('waitlist');
/** 계정마다 적어 두는 것 — at: '명단에 없음'으로 확인한 때 · heldAt: 옛 앱이 물어 처음 기다리게 한 때 · phone: 그때 번호로 확인된 명단 항목(offerPure.ts OFFER_V) */
const checkRef = (uid: string) => db.collection('waitlistChecks').doc(uid);

type Kind = 'email' | 'phone' | 'gmail';
const key = (kind: Kind, v: string) =>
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
    const targets: [Kind, string][] = [];
    if (isEmail(email)) targets.push(['email', email]);
    const box = isEmail(email) ? gmailBox(email) : null;
    if (box) targets.push(['gmail', box]);
    if (isPhone(phone)) targets.push(['phone', phone]);
    if (!targets.length || !Number.isFinite(days)) { skipped++; continue; }
    // 같은 신청 줄의 이메일 · 번호 항목을 한 묶음(row)으로 — 한 사람이 두 계정으로 두 번 받지 않게(claim)
    const row = createHash('sha256').update(`${SALT}row:${isEmail(email) ? email : ''}|${isPhone(phone) ? phone : ''}`).digest('hex');
    for (const [kind, v] of targets) {
      // rows 는 쌓는다 — row 만 두면 같은 번호의 두 번째 줄이 첫 줄을 덮어 첫 줄의 이메일이 떨어져 나간다(12/29)
      batch.set(db.collection('waitlist').doc(key(kind, v)), { kind, days, row, rows: FieldValue.arrayUnion(row), at: new Date().toISOString() }, { merge: true });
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

/** 못 받는 까닭. 앱이 이 글자로 다음 안내를 가른다(src/utils/waitlistOffer.ts phoneFail) */
const BLOCK_MSG = {
  other: '이미 다른 계정에서 받은 혜택입니다.',
  spent: '이 사전 신청으로 무료 혜택을 이미 시작하셨습니다. 쓰시던 구독은 구독 화면의 [구매 복원]으로 이어집니다.',
};

/** 위 까닭으로 막힌 오류면 그 까닭(subStatus 가 앱에 알려 준다). 이미 확인된 계정이라 막힌 것은 까닭이 아니다 */
export const blockOf = (e: unknown): 'other' | 'spent' | undefined => {
  const r = ((e as HttpsError)?.details as { reason?: string } | undefined)?.reason;
  return r === 'waitlist_other' ? 'other' : r === 'waitlist_spent' ? 'spent' : undefined;
};

type EntryDoc = Entry & { ref: FirebaseFirestore.DocumentReference; days?: number };
const entryOf = (s: FirebaseFirestore.DocumentSnapshot): EntryDoc => ({ ...(s.data() as Omit<EntryDoc, 'id' | 'ref'>), id: s.id, ref: s.ref });

/**
 * 이 항목과 같은 신청자의 항목 전부(자기 포함)가 어느 문서인가.
 * 찾기(query)는 트랜잭션 밖에서 한다(1/1). 안에서 찾으면 데이터베이스가 찾은 범위까지 잠가서, 여러 명이 같은 순간에 확인하면 서로 기다리다
 * 모두 실패할 수 있다(에뮬레이터에서 80명이 동시에 확인하니 73명이 실패했다). 어느 줄이 한 사람인지는 명단을 넣을 때만 바뀌고,
 * 누가 받았는지는 claim 이 트랜잭션 안에서 문서로 다시 읽으므로 두 기기가 동시에 물어도 하나만 받는다.
 */
async function applicant(w: FirebaseFirestore.DocumentSnapshot): Promise<EntryDoc[]> {
  const col = db.collection('waitlist');
  // 예전에 넣은 명단에는 rows 가 없어 row 로도 찾는다. 11/28 전 명단은 row 도 없다(한 번 더 넣으면 생긴다)
  return sameApplicant(entryOf(w), async (rows) => (await Promise.all([
    col.where('row', 'in', rows).get(),
    col.where('rows', 'array-contains-any', rows).get(),
  ])).flatMap((q) => q.docs.map(entryOf)));
}

/**
 * 명단 항목 하나로 무료 자격(eligible)을 건다. 없는 항목이면 null.
 * 프리미엄은 여기서 켜지 않는다 — 결제 수단을 등록하고 스토어 무료 기간을 시작해야 켜진다(위 머리말).
 * 같은 사람이 이메일 · 번호 두 항목을 갖고 있어도 계정의 sub.waitlist 가 이미 eligible · claimed 라 한 번만 받는다.
 * 명단에는 있는데 대기자 무료를 '맥스'라고 말하는 옛 앱이 물었으면(v 가 없다, offerPure.ts OFFER_V) 자격을 걸지 않고 'held'.
 */
async function claim(uid: string, kind: 'email' | 'phone', id: string, v: unknown): Promise<Subscription | 'held' | null> {
  const userRef = db.collection('users').doc(uid);
  const found = await db.collection('waitlist').doc(id).get();
  if (!found.exists) return null;
  // 같은 신청자의 항목을 모두 같이 묶어, 다른 계정이 나머지 이메일 · 번호로 또 받지 못하게 한다
  const refs = (await applicant(found)).map((e) => e.ref);
  const out = await db.runTransaction(async (tx) => {
    const [u, cfg, chk, ...docs] = await tx.getAll(userRef, cfgRef(), checkRef(uid), ...refs);
    const all = docs.filter((x) => x.exists).map(entryOf);
    const d = all.find((e) => e.id === id);
    if (!d) return null;
    const { waitlistFrom, ...cur } = normalizeSub(u.data()?.sub);
    // 초대 코드로 받은 자격은 아직 시작 전이면 명단 자격으로 바꿔 준다 — 무료는 여전히 한 번, 기간은 둘 중 긴 쪽
    const byCode = cur.waitlist === 'eligible' && waitlistFrom === 'code';
    if (cur.waitlist === 'claimed' || (cur.waitlist === 'eligible' && !byCode)) {
      throw new HttpsError('already-exists', '대기자 혜택은 이미 확인된 계정입니다.');
    }
    const block = blockedBy(all, uid);
    if (block) throw new HttpsError('already-exists', BLOCK_MSG[block], { reason: `waitlist_${block}` });
    const at = new Date().toISOString();
    const heldAt = chk.data()?.heldAt;
    if (holdOffer(v, heldAt)) {
      // sub 와 명단은 건드리지 않는다. 번호로 확인한 사람은 그 항목을 적어 두어, 새 코드로 켜면 번호를 또 넣지 않아도 되게 한다
      tx.set(checkRef(uid), { heldAt: heldAt ?? at, ...(kind === 'phone' ? { phone: id } : {}) }, { merge: true });
      return 'held' as const;
    }
    const listed = effectiveDays(modeIn(cfg.data()?.mode), d.days);
    const days = Math.max(listed, byCode ? cur.waitlistDays ?? 0 : 0);
    const next: Subscription = { ...cur, updatedAt: at, waitlist: 'eligible', waitlistDays: days };
    // 이벤트 코드로 먼저 들어온 1개월 대기자 — 나중에 번호로 확인됐으면 대기자 1개월에 이벤트 1개월을 더한다(eventPure.ts). 3개월 대기자는 이벤트 대상이 아니다
    const eventDays = Number(chk.data()?.event) || 0;
    if (byCode && eventDays && offerOf(listed) === 'm1') next.bonusDays = eventDays;
    tx.set(userRef, { sub: next }, REPLACE_SUB);
    for (const s of all) tx.set(s.ref, { claimedBy: uid, claimedAt: at }, { merge: true });
    return { sub: next, days };
  });
  if (!out || out === 'held') return out;
  await logGrant(uid, 'waitlist_eligible', { kind, days: out.days });
  return out.sub;
}

/**
 * 이 이메일의 명단 항목. 적힌 그대로를 먼저 보고, 지메일이면 같은 우편함(gmailBox)도 본다. 예전에 넣은 명단에는 'gmail' 항목이 없어
 * 대표 주소의 이메일 해시까지 본다. 어디에도 없으면 null.
 */
async function emailDoc(e: string): Promise<string | null> {
  const docs = await Promise.all(emailKeys(e).map((id) => db.collection('waitlist').doc(id).get()));
  return docs.find((d) => d.exists)?.id ?? null;
}

/** 이 이메일이 가리킬 수 있는 명단 항목의 문서 이름 — 앞에 있는 것부터 본다 */
function emailKeys(e: string): string[] {
  const box = gmailBox(e);
  const ids = [key('email', e), ...(box ? [key('gmail', box), key('email', box), key('email', box.replace('@gmail.', '@googlemail.'))] : [])];
  return [...new Set(ids)];
}

/**
 * 로그인한 이메일로 자동 확인 (subStatus).
 * 1/1: 인증 메일의 링크를 눌렀는지는 보지 않는다. 대표가 정한 규칙은 '신청한 이메일이나 번호와 맞으면'인데, 인증까지 기다리게 해서 출시 첫날
 * 가입한 대기자 62명이 혜택을 못 보고 멈춰 있었다. 남의 이메일로 가입해도 혜택은 그 이메일의 계정에 걸리고(한 신청에 한 번),
 * 주인은 비밀번호 재설정이나 구글 로그인으로 그 계정을 되찾는다. 이메일은 반드시 로그인 정보(토큰 · Auth)의 것을 넘긴다 —
 * users 문서의 email 은 본인이 고쳐 쓸 수 있다.
 * '명단에 없음(none)'으로 확인된 계정도 그 뒤에 명단이 새로 들어왔으면 한 번 더 본다(12/13 — 출시 직전까지 대기자가
 * 늘어 명단을 여러 번 넣는데, 먼저 가입한 사람이 이메일로는 영영 못 받던 문제). 확인한 시각은 waitlistChecks/{uid}.
 * v: 앱이 보낸 표시(offerPure.ts OFFER_V). 옛 앱이 물었으면 '명단에 없음'도 적지 않는다 — 새 코드가 처음부터 다시 묻게(12/26)
 */
export async function claimByEmail(uid: string, email: unknown, cur: Subscription, v?: unknown): Promise<Subscription | null> {
  // 초대 코드로 받은 자격은 시작 전이면 명단도 본다 — 명단에 적힌 기간이 더 길 수 있다(claim)
  if (cur.waitlist === 'claimed' || (cur.waitlist === 'eligible' && cur.waitlistFrom !== 'code')) return null;
  const chk = (await checkRef(uid).get()).data() as { at?: string; phone?: string; event?: number } | undefined;
  // 옛 앱에서 번호로 확인해 둔 사람 — 여기서 자격을 건다. 그새 다른 계정이 받았으면 이메일로 보고,
  // 잠깐 끊긴 것이면 적어 둔 번호를 지우지 않게 그대로 멈춘다(다음에 켤 때 다시)
  if (saysPremium(v) && chk?.phone) {
    const got = await claim(uid, 'phone', chk.phone, v).catch((e) => { if ((e as HttpsError).code === 'already-exists') return null; throw e; });
    if (got && got !== 'held') return got;
  }
  const e = normEmail(email);
  if (!isEmail(e)) return null;
  if (cur.waitlist) {
    const importedAt = String((await cfgRef().get()).data()?.importedAt ?? '');
    const checkedAt = String(chk?.at ?? '');
    // 마지막 확인 뒤에 들어온 명단이 없으면 볼 것이 없다
    if (!importedAt || (checkedAt && importedAt <= checkedAt)) return null;
  }
  const id = await emailDoc(e);
  const sub = id ? await claim(uid, 'email', id, v) : null;
  if (sub) return sub === 'held' ? null : sub;
  if (!saysPremium(v)) return null;
  // 명단에 없음 — 표시만(번호로는 나중에 받을 수 있고, 새 명단이 들어오면 다시 본다).
  // sub.waitlist 한 칸만 쓴다 — 예전엔 읽어 둔 sub 전체를 다시 써서, 그 사이 바뀐 구독 값을 옛 값으로 덮을 수 있었다.
  // 그 칸도 아직 비어 있을 때만 — 가입하며 넣은 코드 · 번호가 같은 순간에 자격을 걸었을 수 있다(12/25)
  const at = new Date().toISOString();
  const userRef = db.collection('users').doc(uid);
  await Promise.all([
    cur.waitlist ? Promise.resolve() : db.runTransaction(async (tx) => {
      const u = await tx.get(userRef);
      if (u.exists && !normalizeSub(u.data()?.sub).waitlist) tx.set(userRef, { sub: { waitlist: 'none' } }, { merge: true });
    }),
    checkRef(uid).set({ at, ...(chk?.event ? { event: chk.event } : {}) }),
  ]);
  return null;
}

/** 이벤트 코드로 1개월 자격을 받은 계정이라고 적어 둔다 — 나중에 대기자로 확인되면 claim 이 본다 */
export const noteEventStart = (uid: string, days: number): Promise<unknown> => checkRef(uid).set({ event: days }, { merge: true });

/** 이벤트 코드를 쓴 사람 수 — 새로 시작 · 1개월 더하기 · 그중 이미 더한 사람(옛 앱의 대기자 현황) */
export async function eventCounts(): Promise<{ start: number; add: number; done: number }> {
  const uses = db.collection('promoRedemptions');
  const n = async (q: FirebaseFirestore.Query) => (await q.count().get()).data().count;
  const [start, add, done] = await Promise.all([
    n(uses.where('event', '==', 'start')), n(uses.where('event', '==', 'add')), n(db.collection('users').where('sub.bonusFrom', '>', '')),
  ]);
  return { start, add, done };
}

/** 코드 칸에 넣은 휴대폰 번호 (subRedeemPromo). 'held' = 명단에 있는데 옛 앱이라 기다리게 했다 */
export async function claimByPhone(uid: string, phone: string, v?: unknown): Promise<Subscription | 'held' | null> {
  return claim(uid, 'phone', key('phone', phone), v);
}

/**
 * 계정 삭제(subscription.ts accountDelete) — 이 계정이 받아 둔 명단 자리를 정리한다.
 *  · 무료를 시작하지 않은 사람: 자리를 비운다. 다시 가입하면 또 받을 수 있다. 계정의 자격도 같이 지워, 삭제가 중간에 멈춰도 둘이 받지 못한다
 *  · 시작한 사람: 다 쓴 신청으로 남긴다. 카카오 · 네이버는 다시 가입해도 uid 가 같아 claimedBy 만으로는 못 막는다. 누구였는지는 지운다
 */
export async function leaveWaitlist(uid: string): Promise<void> {
  const userRef = db.collection('users').doc(uid);
  // 찾기는 트랜잭션 밖에서(applicant 와 같은 까닭), 아직 이 계정 것인지는 안에서 다시 본다
  const refs = (await db.collection('waitlist').where('claimedBy', '==', uid).get()).docs.map((d) => d.ref);
  if (!refs.length) return;
  await db.runTransaction(async (tx) => {
    const [u, ...docs] = await tx.getAll(userRef, ...refs);
    const mine = docs.filter((d) => d.data()?.claimedBy === uid);
    if (!mine.length) return;
    const { waitlist } = normalizeSub(u.data()?.sub);
    if (waitlist === 'claimed') {
      mine.forEach((d) => tx.update(d.ref, { spent: true, claimedBy: 'spent' }));
    } else if (waitlist === 'eligible') {
      mine.forEach((d) => tx.update(d.ref, { claimedBy: FieldValue.delete(), claimedAt: FieldValue.delete() }));
      tx.set(userRef, { sub: { waitlist: FieldValue.delete(), waitlistDays: FieldValue.delete() } }, { merge: true });
    }
  });
}

/** 관리자 화면 — 지금 방식과 사람 수(명단 항목 · 명단으로 확인됨(무료 받기 전, 초대 코드로 온 사람은 뺀다) · 스토어 무료 기간 시작) */
export async function waitlistInfo(): Promise<{ mode: WaitlistMode; listed: number; eligible: number; claimed: number }> {
  const users = db.collection('users');
  const [cfg, listed, boxes, eligible, byCode, claimed] = await Promise.all([
    cfgRef().get(),
    db.collection('waitlist').count().get(),
    // 지메일 대표 주소 항목은 같은 이메일을 한 번 더 적은 것이라 뺀다
    db.collection('waitlist').where('kind', '==', 'gmail').count().get(),
    users.where('sub.waitlist', '==', 'eligible').count().get(),
    users.where('sub.waitlist', '==', 'eligible').where('sub.waitlistFrom', '==', 'code').count().get(),
    users.where('sub.waitlist', '==', 'claimed').count().get(),
  ]);
  return {
    mode: modeIn(cfg.data()?.mode),
    listed: listed.data().count - boxes.data().count,
    eligible: eligible.data().count - byCode.data().count,
    claimed: claimed.data().count,
  };
}

/** 한 번에 스토어에 다시 묻는 사람 수 · 묻는 데 쓰는 시간. 넘치는 사람은 다음에 열 때 이어서 묻는다 */
const TRACK_SYNC_MAX = 40;
const TRACK_SYNC_MS = 12_000;

/**
 * 관리자 › 회원 현황(2027-01-01) — 누가 가입했고, 어디서 왔고, 누가 결제 수단을 등록했나. 계산은 memberTrackPure.ts.
 * 해지 · 갱신은 앱을 켤 때만 알게 되므로(subStatus), 오래 안 물어본 구독은 여기서 스토어에 다시 묻고 센다.
 * find 는 사람이 아주 많아 목록이 잘렸을 때만 쓴다(앱이 이름 · 이메일로 다시 묻는다).
 */
export async function memberTrack(find?: unknown): Promise<MemberTrack> {
  const src = await trackSource();
  await confirmFrom(src, trackWaitlist(src));
  return trackMembers({ ...src, find: typeof find === 'string' ? find.slice(0, 80) : undefined });
}

/** 옛 앱(1/1 밤 코드푸시 전)의 '대기자 현황' — 대기자만 */
export async function waitlistTrack(): Promise<Track> {
  const src = await trackSource();
  const out = trackWaitlist(src);
  return (await confirmFrom(src, out)) ? trackWaitlist(src) : out;
}

interface TrackSource { entries: TrackEntry[]; users: MemberUser[]; cardAt: Map<string, string>; codes: CodeUse[] }

async function trackSource(): Promise<TrackSource> {
  const [entries, users, starts, held, uses] = await Promise.all([
    db.collection('waitlist').select('days', 'row', 'rows', 'claimedBy', 'spent').get(),
    db.collection('users').select('email', 'displayName', 'createdAt', 'lastLoginAt', 'authProvider', 'role', 'sub').get(),
    // 그 사람의 첫 스토어 기록 = 결제 수단을 등록한 때(revenuecat.ts syncStore)
    db.collection('subEvents').where('kind', '==', 'store').select('uid', 'at').get(),
    // 옛 앱에서 번호로 확인해 두고 새 코드를 기다리는 사람(claim 의 'held')
    db.collection('waitlistChecks').where('phone', '>', '').select('phone').get(),
    db.collection('promoRedemptions').select('uid', 'days', 'event').get(),
  ]);
  const list = entries.docs.map((d) => ({ ...(d.data() as Omit<TrackEntry, 'id'>), id: d.id }));
  const ids = new Set(list.map((e) => e.id));
  const phoneOf = new Map(held.docs.map((d) => [d.id, String(d.data().phone)]));
  const cardAt = new Map<string, string>();
  for (const d of starts.docs) {
    const uid = String(d.data().uid ?? '');
    const at = (d.data().at as { toDate?: () => Date } | undefined)?.toDate?.().toISOString();
    if (uid && at && !(cardAt.get(uid)! <= at)) cardAt.set(uid, at);
  }

  const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const people: MemberUser[] = users.docs.map((u) => {
    const d = u.data();
    const e = normEmail(d.email);
    const phone = phoneOf.get(u.id);
    return {
      uid: u.id, sub: normalizeSub(d.sub),
      email: text(d.email), name: text(d.displayName), createdAt: text(d.createdAt),
      role: text(d.role), login: text(d.authProvider), seenAt: text(d.lastLoginAt),
      listed: [...(isEmail(e) ? emailKeys(e) : []), ...(phone ? [phone] : [])].filter((id) => ids.has(id)),
    };
  });

  const due = people
    .filter((p) => isStoreSub(p.sub) && p.sub.status !== 'expired' && storeCheckDue(p.sub))
    .sort((x, y) => (x.sub.checkedAt ?? '').localeCompare(y.sub.checkedAt ?? ''))
    .slice(0, TRACK_SYNC_MAX);
  const stop = Date.now() + TRACK_SYNC_MS;
  for (let i = 0; i < due.length && Date.now() < stop; i += 10) {
    await Promise.all(due.slice(i, i + 10).map(async (p) => {
      // 못 물은 사람은 저장된 값 그대로 보인다
      try { p.sub = (await syncStore(p.uid, 4_000)).sub; } catch (e) { logger.warn('track sync failed', { uid: p.uid, e: String(e) }); }
    }));
  }
  return { entries: list, users: people, cardAt, codes: uses.docs.map((d) => ({ uid: String(d.data().uid ?? ''), days: d.data().days, event: d.data().event })) };
}

/** 확인 전인 대기자를 확인하고, 바뀐 사람이 있으면 true(방금 확인된 사람은 '결제 등록 전'으로 세어 보인다) */
async function confirmFrom(src: TrackSource, out: Track): Promise<boolean> {
  const done = await confirmWaiting(out.people.filter((p) => p.stage === 'before').map((p) => p.uid), new Map(src.users.map((p) => [p.uid, p])));
  for (const e of src.entries) if (done.has(e.id)) e.claimedBy = done.get(e.id);
  return done.size > 0;
}

/**
 * 가입은 했는데 아직 확인 전인 대기자를 서버가 대신 확인한다(1/1). 앱은 켤 때만 묻기 때문에, 가입해 두고 앱을 다시 안 켠 사람은
 * 혜택이 있는 줄 모른다. 앱이 물을 때와 같은 길(claimByEmail)이라 한 신청에 한 번인 것도 그대로다.
 * 지금 프리미엄을 쓰는 사람(코드 · 관리자 지급)은 건너뛴다 — 지금 걸면 써 보지도 못하고 '사용함'이 될 수 있다(앱 session.ts 와 같은 규칙).
 * 돌려주는 값: 명단 항목 → 확인된 계정. 남은 사람은 다음에 열 때 이어서 한다.
 */
const CONFIRM_MS = 8_000;
async function confirmWaiting(uids: string[], of: Map<string, TrackUser>): Promise<Map<string, string>> {
  const done = new Map<string, string>();
  const todo = uids.filter((uid) => !isProSub(of.get(uid)!.sub));
  const stop = Date.now() + CONFIRM_MS;
  for (let i = 0; i < todo.length && Date.now() < stop; i += 20) {
    const part = todo.slice(i, i + 20);
    const got = await getAuth().getUsers(part.map((uid) => ({ uid }))).catch(() => null);
    await Promise.all((got?.users ?? []).map(async (u) => {
      const me = of.get(u.uid)!;
      try {
        const sub = await claimByEmail(u.uid, u.email, me.sub, OFFER_V);
        if (!sub) return;
        me.sub = sub;
        me.listed.forEach((id) => done.set(id, u.uid));
      } catch (e) { logger.warn('track confirm failed', { uid: u.uid, e: String(e) }); }
    }));
  }
  if (todo.length) logger.info('track confirmed', { waiting: todo.length, confirmed: new Set(done.values()).size });
  return done;
}

/**
 * 혜택 기간 방식 바꾸기 — 확인됨(무료 받기 전) 계정의 waitlistDays 를 새 방식으로 고쳐 쓴다.
 * '명단 기준'으로 돌아가면 그 사람이 받은 명단 항목(claimedBy)에 적힌 일수로 되돌린다.
 * 초대 코드로 온 사람(waitlistFrom 'code')은 코드에 적힌 기간 그대로 둔다.
 */
export async function setWaitlistMode(raw: unknown, by: string): Promise<{ mode: WaitlistMode; updated: number }> {
  if (raw !== 'date' && raw !== 'm3' && raw !== 'm1') throw new HttpsError('invalid-argument', '방식을 골라 주세요.');
  const mode: WaitlistMode = raw;
  await cfgRef().set({ mode, modeAt: new Date().toISOString(), modeBy: by }, { merge: true });
  const users = (await db.collection('users').where('sub.waitlist', '==', 'eligible').get()).docs
    .filter((u) => u.data()?.sub?.waitlistFrom !== 'code');
  let updated = 0;
  for (let i = 0; i < users.length; i += 50) {
    const part = users.slice(i, i + 50);
    const listed = mode === 'date'
      ? await Promise.all(part.map((u) => db.collection('waitlist').where('claimedBy', '==', u.id).limit(1).get()))
      : [];
    const batch = db.batch();
    part.forEach((u, k) => {
      const days = effectiveDays(mode, mode === 'date' ? listed[k].docs[0]?.data()?.days : undefined);
      const cur = Number(u.data()?.sub?.waitlistDays);
      if (cur === days) return;
      // sub 의 그 칸만 고친다 — 다른 칸(그새 바뀐 구독 값)을 옛 값으로 덮지 않게
      batch.set(u.ref, { sub: { waitlistDays: days, updatedAt: new Date().toISOString() } }, { merge: true });
      updated++;
    });
    await batch.commit();
  }
  return { mode, updated };
}
