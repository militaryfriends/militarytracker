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
 * "출시 알림" 밖으로 개인정보를 늘리지 않으려고). 문서 { kind, days, claimedBy?, claimedAt? }.
 *  · 이메일: 인증된 가입 이메일이 명단에 있으면 subStatus({ claim: true }) 때 자동 확인
 *    지메일은 점 · +별칭 · googlemail 이 달라도 같은 사람이다. 넣을 때 대표 주소(gmailBox)의 항목(kind 'gmail')을 하나 더 두고,
 *    그 전에 넣은 명단은 대표 주소의 이메일 해시로 찾는다(emailDoc, 12/29)
 *  · 휴대폰: 구독 화면 '휴대폰 번호로 확인하기'(앱 · 웹)에 번호를 넣으면 subRedeemPromo 가 여기로 넘긴다(시도 횟수 제한 공유)
 * 한 항목은 한 계정만, 한 계정은 한 번만 받는다.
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
import { HttpsError } from 'firebase-functions/v2/https';
import { db, normalizeSub, REPLACE_SUB, type Subscription, logGrant } from './entitlement';
import { gmailBox, holdOffer, saysPremium } from './offerPure';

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
 * 명단에는 있는데 대기자 무료를 '맥스'라고 말하는 옛 앱이 물었으면(v 가 없다, offerPure.ts OFFER_V) 자격을 걸지 않고 'held'.
 */
async function claim(uid: string, kind: 'email' | 'phone', id: string, v: unknown): Promise<Subscription | 'held' | null> {
  const ref = db.collection('waitlist').doc(id);
  const userRef = db.collection('users').doc(uid);
  const out = await db.runTransaction(async (tx) => {
    const [w, u, cfg, chk] = await Promise.all([tx.get(ref), tx.get(userRef), tx.get(cfgRef()), tx.get(checkRef(uid))]);
    if (!w.exists) return null;
    const d = w.data() as { days?: number; claimedBy?: string; row?: string };
    // 같은 신청 줄의 다른 항목(이메일 ↔ 번호) — 같이 묶어, 다른 계정이 나머지 항목으로 또 받지 못하게 한다
    // (row 는 11/28 이후 가져온 명단에만 있다 — 그 전 명단은 한 번 더 넣으면 생긴다)
    const sibs = d.row
      ? (await tx.get(db.collection('waitlist').where('row', '==', d.row).limit(6))).docs.filter((s) => s.id !== ref.id)
      : [];
    const { waitlistFrom, ...cur } = normalizeSub(u.data()?.sub);
    // 초대 코드로 받은 자격은 아직 시작 전이면 명단 자격으로 바꿔 준다 — 무료는 여전히 한 번, 기간은 둘 중 긴 쪽
    const byCode = cur.waitlist === 'eligible' && waitlistFrom === 'code';
    if (cur.waitlist === 'claimed' || (cur.waitlist === 'eligible' && !byCode)) {
      throw new HttpsError('already-exists', '대기자 혜택은 이미 확인된 계정입니다.');
    }
    const taken = [w, ...sibs].map((s) => (s.data() as { claimedBy?: string } | undefined)?.claimedBy).find((c) => c && c !== uid);
    if (taken) throw new HttpsError('already-exists', '이미 다른 계정에서 받은 혜택입니다.');
    const at = new Date().toISOString();
    const heldAt = chk.data()?.heldAt;
    if (holdOffer(v, heldAt)) {
      // sub 와 명단은 건드리지 않는다. 번호로 확인한 사람은 그 항목을 적어 두어, 새 코드로 켜면 번호를 또 넣지 않아도 되게 한다
      tx.set(checkRef(uid), { heldAt: heldAt ?? at, ...(kind === 'phone' ? { phone: id } : {}) }, { merge: true });
      return 'held' as const;
    }
    const days = Math.max(effectiveDays(modeIn(cfg.data()?.mode), d.days), byCode ? cur.waitlistDays ?? 0 : 0);
    const next: Subscription = { ...cur, updatedAt: at, waitlist: 'eligible', waitlistDays: days };
    tx.set(userRef, { sub: next }, REPLACE_SUB);
    for (const s of [w, ...sibs]) tx.set(s.ref, { claimedBy: uid, claimedAt: at }, { merge: true });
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
  const box = gmailBox(e);
  const ids = [key('email', e), ...(box ? [key('gmail', box), key('email', box), key('email', box.replace('@gmail.', '@googlemail.'))] : [])];
  const docs = await Promise.all([...new Set(ids)].map((id) => db.collection('waitlist').doc(id).get()));
  return docs.find((d) => d.exists)?.id ?? null;
}

/**
 * 인증된 이메일로 자동 확인 (subStatus).
 * '명단에 없음(none)'으로 확인된 계정도 그 뒤에 명단이 새로 들어왔으면 한 번 더 본다(12/13 — 출시 직전까지 대기자가
 * 늘어 명단을 여러 번 넣는데, 먼저 가입한 사람이 이메일로는 영영 못 받던 문제). 확인한 시각은 waitlistChecks/{uid}.
 * v: 앱이 보낸 표시(offerPure.ts OFFER_V). 옛 앱이 물었으면 '명단에 없음'도 적지 않는다 — 새 코드가 처음부터 다시 묻게(12/26)
 */
export async function claimByEmail(uid: string, email: unknown, verified: boolean, cur: Subscription, v?: unknown): Promise<Subscription | null> {
  // 초대 코드로 받은 자격은 시작 전이면 명단도 본다 — 명단에 적힌 기간이 더 길 수 있다(claim)
  if (cur.waitlist === 'claimed' || (cur.waitlist === 'eligible' && cur.waitlistFrom !== 'code')) return null;
  const chk = (await checkRef(uid).get()).data() as { at?: string; phone?: string } | undefined;
  // 옛 앱에서 번호로 확인해 둔 사람 — 이메일 인증과 상관없이 여기서 자격을 건다. 그새 다른 계정이 받았으면 이메일로 보고,
  // 잠깐 끊긴 것이면 적어 둔 번호를 지우지 않게 그대로 멈춘다(다음에 켤 때 다시)
  if (saysPremium(v) && chk?.phone) {
    const got = await claim(uid, 'phone', chk.phone, v).catch((e) => { if ((e as HttpsError).code === 'already-exists') return null; throw e; });
    if (got && got !== 'held') return got;
  }
  const e = normEmail(email);
  if (!verified || !isEmail(e)) return null;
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
    checkRef(uid).set({ at }),
  ]);
  return null;
}

/** 코드 칸에 넣은 휴대폰 번호 (subRedeemPromo). 'held' = 명단에 있는데 옛 앱이라 기다리게 했다 */
export async function claimByPhone(uid: string, phone: string, v?: unknown): Promise<Subscription | 'held' | null> {
  return claim(uid, 'phone', key('phone', phone), v);
}

/** 계정 삭제 — 무료를 시작하지 않은 사람의 명단 자리를 비운다(subscription.ts accountDelete) */
export async function releaseWaitlist(uid: string): Promise<void> {
  const mine = await db.collection('waitlist').where('claimedBy', '==', uid).get();
  if (mine.empty) return;
  const batch = db.batch();
  mine.docs.forEach((d) => batch.update(d.ref, { claimedBy: FieldValue.delete(), claimedAt: FieldValue.delete() }));
  await batch.commit();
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
