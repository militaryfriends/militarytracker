/**
 * 카카오 · 네이버 로그인(12/25) — 새 빌드 없이 코드 푸시로 붙일 수 있게 웹 창(OAuth 인가 코드 방식)으로 한다.
 * 설계 · 대표가 할 일: docs/social-kr.md. 판단 부분(주소 · 검사 · 계정 정하기)은 socialKrPure.ts 에 있고 여기는 네트워크와 저장만.
 *
 * 기본은 꺼짐 — Firestore serverConfig/socialKr { enabled: true, kakao: {...}, naver: {...} } 문서가 있어야 켜진다.
 * (Secret Manager 를 쓰면 값이 없을 때 배포 전체가 실패한다 — RevenueCat 키와 같은 자리, 규칙의 기본 거부로 앱은 못 읽는다)
 *
 * 주소(HTTP 함수 하나):
 *   POST /begin   { p, c, r, m }  → { url }           로그인 주소를 만든다(state 저장)
 *   GET  /cb/kakao · /cb/naver    카카오 · 네이버가 돌아오는 곳 → 표(ticket)를 앱 · 웹으로 돌려보낸다
 *   POST /token   { t, v }        → { token, fresh }  표 + 비밀값 → Firebase 로그인 토큰
 *   POST /links   (Authorization: Bearer <ID 토큰>) → { providers }  이 계정에 이어진 회사(탈퇴 화면용)
 * 저장: socialAuth/{해시}(state · 표, 몇 분) · socialLinks/{회사_회원번호}(어느 계정인지). 둘 다 서버만 읽는다.
 * 카카오 · 네이버의 접근 토큰은 저장하지 않는다 — 프로필을 한 번 읽고 버린다.
 */
import { randomBytes } from 'crypto';
import { onRequest, type Request } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import * as logger from 'firebase-functions/logger';
import type { Response } from 'express';
import { db } from './entitlement';
import {
  authorizeUrl, decideAccount, isHex64, isKrMode, isKrProvider, isKrReturn, kakaoUnlinkRequest, linkId, naverUnlinkRequest,
  parseProfile, profileUrl, readKrConfig, returnUrl, sha256hex, stateOk, ticketOk, tokenRequest, verifierOk,
  STATE_TTL_MS, TICKET_TTL_MS,
  type FormPost, type KrConfig, type KrError, type KrProvider, type KrReturn, type StateDoc, type TicketDoc,
} from './socialKrPure';

const REGION = 'asia-northeast3';
const PROJECT = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'military-tracker-96bdd';
/** 카카오 · 네이버 콘솔에 등록하는 주소의 앞부분 — 요청의 Host 를 믿지 않고 여기서 만든다(등록한 주소와 글자까지 같아야 한다) */
const BASE = `https://${REGION}-${PROJECT}.cloudfunctions.net/socialKr`;
const WEB_ORIGIN = `https://${PROJECT}.web.app`;
// 웹은 web.app 한 곳만 — 돌아가는 곳이 web.app 이라 다른 주소에서 시작하면 비밀값(그 주소의 저장소)을 못 찾는다
const WEB_ORIGINS = [WEB_ORIGIN];
const redirectUri = (p: KrProvider) => `${BASE}/cb/${p}`;

const authCol = () => db.collection('socialAuth');
const linkCol = () => db.collection('socialLinks');

let cfgCache: { at: number; raw: unknown } | null = null;
async function loadRaw(): Promise<unknown> {
  if (cfgCache && Date.now() - cfgCache.at < 5 * 60 * 1000) return cfgCache.raw;
  const snap = await db.collection('serverConfig').doc('socialKr').get();
  cfgCache = { at: Date.now(), raw: snap.data() };
  return cfgCache.raw;
}
const loadConfig = async (): Promise<KrConfig> => readKrConfig(await loadRaw());
/** 연결 끊기용 — 로그인을 꺼 둔(enabled 가 아닌) 뒤에도 값이 있으면 끊는다 */
const loadUnlinkConfig = async (): Promise<KrConfig> => readKrConfig(await loadRaw(), true);

/** 로그인한 우리 사용자 — Authorization: Bearer <ID 토큰>. 없거나 틀리면 null */
async function callerUid(req: Request): Promise<string | null> {
  const m = /^Bearer (.+)$/.exec(req.get('Authorization') ?? '');
  const who = m ? await getAuth().verifyIdToken(m[1]).catch(() => null) : null;
  return who?.uid ?? null;
}

/** '없는 계정'만 없는 것으로 본다 — 시간 초과 같은 다른 오류를 없는 계정으로 읽으면 멀쩡한 사람에게 빈 새 계정을 만들어 준다 */
async function findUser<T>(look: () => Promise<T>): Promise<T | null> {
  try {
    return await look();
  } catch (e) {
    if ((e as { code?: string })?.code === 'auth/user-not-found') return null;
    throw e;
  }
}

async function post(r: FormPost): Promise<{ ok: boolean; json: unknown }> {
  const res = await fetch(r.url, { method: 'POST', headers: r.headers, body: r.body, signal: AbortSignal.timeout(10_000) });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, json };
}

/** 한 번만 읽히는 문서 — 읽으면서 지운다(같은 state · 표를 두 번 쓰지 못하게) */
async function takeOnce(id: string): Promise<unknown> {
  const ref = authCol().doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    tx.delete(ref);
    return snap.data();
  });
}

/** 기한이 지난 state · 표 치우기 — 시작할 때마다 조금씩(따로 예약 작업을 두지 않는다) */
async function sweep(): Promise<void> {
  const old = await authCol().where('exp', '<', Date.now()).limit(20).get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * 앱으로 돌려보내는 화면. 302 로 바로 보내지 않는 까닭: 안드로이드 크롬 창은 사람이 아무것도 누르지 않은 채
 * 앱 주소(militarytracker://)로 넘어가는 것을 막을 때가 있다(이미 로그인돼 있어 창이 저절로 지나갈 때). 그래서 스스로 넘어가 보고,
 * 안 되면 누를 버튼을 남긴다.
 */
function bounce(res: Response, to: string): void {
  const u = esc(to);
  res.status(200).set('Content-Type', 'text/html; charset=utf-8').set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer')
    .send(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>밀리터리트래커</title>
<style>html,body{height:100%;margin:0;background:#09090A;color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;box-sizing:border-box;text-align:center}
p{margin:0;font-size:16px;font-weight:700}a{display:block;width:100%;max-width:320px;height:54px;line-height:54px;border-radius:27px;background:#F4F4F5;color:#09090A;font-size:16px;font-weight:700;text-decoration:none}</style>
</head><body><main><p>앱으로 돌아가는 중이에요</p><a id="go" href="${u}">앱으로 돌아가기</a></main>
<script>location.replace(document.getElementById('go').href)</script></body></html>`);
}

/** 돌아갈 곳을 모를 때(state 가 없거나 만료) — 보낼 데가 없어 글로 알린다 */
function expired(res: Response): void {
  res.status(400).set('Content-Type', 'text/html; charset=utf-8').set('Cache-Control', 'no-store')
    .send(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>밀리터리트래커</title>
<style>html,body{height:100%;margin:0;background:#09090A;color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}
main{min-height:100%;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center;font-size:16px;font-weight:700;line-height:1.5}</style>
</head><body><main>로그인 시간이 지났어요.<br>창을 닫고 앱에서 다시 눌러 주세요.</main></body></html>`);
}

function back(res: Response, r: KrReturn, params: { t?: string; e?: KrError; u?: '1' }): void {
  const to = returnUrl(r, WEB_ORIGIN, params);
  if (r === 'web') res.redirect(302, to);
  else bounce(res, to);
}

const bodyOf = (req: Request): Record<string, unknown> => {
  const b: unknown = req.body;
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
};

/** 브라우저(웹 앱)에서 부를 때만 필요하다 — 앱의 요청에는 Origin 이 없다 */
function cors(req: Request, res: Response): boolean {
  const origin = req.get('Origin');
  if (origin && WEB_ORIGINS.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin')
      .set('Access-Control-Allow-Methods', 'POST, OPTIONS').set('Access-Control-Allow-Headers', 'Content-Type, Authorization').set('Access-Control-Max-Age', '3600');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return true;
  }
  return false;
}

async function begin(req: Request, res: Response): Promise<void> {
  const b = bodyOf(req);
  const p = b.p;
  const m = b.m ?? 'login';
  const r = b.r ?? 'app';
  if (!isKrProvider(p) || !isKrMode(m) || !isKrReturn(r) || !isHex64(b.c)) {
    res.status(400).json({ e: 'failed' });
    return;
  }
  const cfg = m === 'unlink' ? await loadUnlinkConfig() : await loadConfig();
  const state = randomBytes(32).toString('hex');
  const url = authorizeUrl(p, cfg, state, redirectUri(p));
  // 연결 끊기 창은 네이버만 쓴다(카카오는 서버가 Admin 키로 끊는다)
  if (!url || (m === 'unlink' && p !== 'naver')) {
    res.status(400).json({ e: 'off' });
    return;
  }
  const doc: StateDoc = { kind: 'state', p, m, r, c: b.c, exp: Date.now() + STATE_TTL_MS };
  if (m === 'unlink') {
    // 연결 끊기는 로그인한 본인만 시작한다 — 주소만 받아 누른 남의 연결이 끊기지 않게
    const uid = await callerUid(req);
    if (!uid) {
      res.status(401).json({ e: 'failed' });
      return;
    }
    doc.u = uid;
  }
  await authCol().doc(sha256hex(state)).set(doc);
  void sweep().catch(() => {});
  res.status(200).set('Cache-Control', 'no-store').json({ url });
}

/** 이 카카오 · 네이버 회원이 들어갈 Firebase 계정 — 없으면 만든다. 'taken' 이면 이어 붙이지 않는다 */
async function resolveUid(p: KrProvider, profile: { id: string; email: string | null }): Promise<{ uid: string; fresh: boolean } | 'taken'> {
  const auth = getAuth();
  const ref = linkCol().doc(linkId(p, profile.id));
  const snap = await ref.get();
  let linkUid = snap.exists ? String(snap.get('uid') ?? '') || null : null;
  if (linkUid) {
    // 탈퇴한 계정을 가리키는 옛 기록이면 버린다
    const uid = linkUid;
    if (!(await findUser(() => auth.getUser(uid)))) linkUid = null;
  }
  const byEmail = async (): Promise<{ uid: string; emailVerified: boolean } | null> => {
    const email = profile.email;
    if (!email) return null;
    const u = await findUser(() => auth.getUserByEmail(email));
    return u ? { uid: u.uid, emailVerified: u.emailVerified } : null;
  };
  let d = decideAccount(p, profile, { linkUid, emailUser: linkUid ? null : await byEmail() });
  let fresh = false;
  if (d.kind === 'create') {
    try {
      await auth.createUser(d.email ? { uid: d.uid, email: d.email, emailVerified: true } : { uid: d.uid });
      fresh = true;
    } catch (e) {
      const code = (e as { code?: string })?.code;
      // 방금 사이에 같은 이메일로 누가 가입했다 — 그 계정을 놓고 다시 정한다(인증된 계정이면 이어 붙고, 아니면 거절)
      if (code === 'auth/email-already-exists') d = decideAccount(p, profile, { linkUid: null, emailUser: await byEmail() });
      // 연결 기록만 지워지고 계정은 남아 있던 경우 — 그 계정으로
      else if (code !== 'auth/uid-already-exists') throw e;
      if (d.kind === 'create' && code === 'auth/email-already-exists') throw e;
    }
  }
  if (d.kind === 'taken') return 'taken';
  await ref.set({ p, pid: profile.id, uid: d.uid, at: Date.now() });
  return { uid: d.uid, fresh };
}

async function callback(req: Request, res: Response, p: KrProvider): Promise<void> {
  const state = req.query.state;
  if (!isHex64(state)) {
    expired(res);
    return;
  }
  const doc = await takeOnce(sha256hex(state));
  if (!stateOk(doc, p, Date.now())) {
    expired(res);
    return;
  }
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  // 사용자가 동의 화면에서 취소했거나(error=access_denied) code 가 없다
  if (!code || code.length > 2000 || req.query.error) {
    back(res, doc.r, { e: 'cancel' });
    return;
  }
  try {
    const cfg = doc.m === 'unlink' ? await loadUnlinkConfig() : await loadConfig();
    const tr = tokenRequest(p, cfg, code, state, redirectUri(p));
    if (!tr) {
      back(res, doc.r, { e: 'off' });
      return;
    }
    const tok = await post(tr);
    const access = String((tok.json as { access_token?: unknown } | null)?.access_token ?? '');
    if (!tok.ok || !access) throw new Error(`token ${p}`);
    const me = await fetch(profileUrl(p), { headers: { Authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(10_000) });
    const profile = parseProfile(p, await me.json().catch(() => null));
    if (!me.ok || !profile) throw new Error(`profile ${p}`);

    if (doc.m === 'unlink') {
      // 계정 삭제 전 — 방금 받은 본인 토큰으로 네이버 쪽 연결을 끊는다. 우리 쪽 기록은 accountDelete 가 지운다.
      // 시작한 우리 계정에 이어진 네이버 계정일 때만(다른 네이버 계정으로 로그인했으면 그 계정의 연결을 끊지 않는다)
      const link = await linkCol().doc(linkId(p, profile.id)).get();
      const un = link.exists && link.get('uid') === doc.u ? naverUnlinkRequest(cfg, access) : null;
      const done = un ? await post(un).then((r) => r.ok).catch(() => false) : false;
      back(res, doc.r, done ? { u: '1' } : { e: 'failed' });
      return;
    }

    const got = await resolveUid(p, profile);
    if (got === 'taken') {
      back(res, doc.r, { e: 'taken' });
      return;
    }
    const ticket = randomBytes(32).toString('hex');
    const td: TicketDoc = { kind: 'ticket', p, uid: got.uid, c: doc.c, exp: Date.now() + TICKET_TTL_MS, fresh: got.fresh };
    await authCol().doc(sha256hex(ticket)).set(td);
    back(res, doc.r, { t: ticket });
  } catch (e) {
    logger.warn('socialKr callback', { p, e: String(e) });
    back(res, doc.r, { e: 'failed' });
  }
}

async function token(req: Request, res: Response): Promise<void> {
  const b = bodyOf(req);
  if (!isHex64(b.t) || !isHex64(b.v)) {
    res.status(400).json({ e: 'failed' });
    return;
  }
  const doc = await takeOnce(sha256hex(b.t));
  if (!ticketOk(doc, Date.now()) || !verifierOk(b.v, doc.c)) {
    res.status(400).json({ e: 'failed' });
    return;
  }
  // sp = 이번에 들어온 방법(앱이 표시에 쓴다). 권한과는 상관없다
  const custom = await getAuth().createCustomToken(doc.uid, { sp: doc.p });
  res.status(200).set('Cache-Control', 'no-store').json({ token: custom, fresh: doc.fresh, p: doc.p });
}

async function links(req: Request, res: Response): Promise<void> {
  const uid = await callerUid(req);
  if (!uid) {
    res.status(401).json({ e: 'failed' });
    return;
  }
  const snap = await linkCol().where('uid', '==', uid).get();
  const providers = [...new Set(snap.docs.map((d) => d.get('p')).filter(isKrProvider))];
  res.status(200).set('Cache-Control', 'no-store').json({ providers });
}

/**
 * 계정 삭제(accountDelete)가 부른다 — 카카오는 Admin 키로 연결을 끊고(정책: 탈퇴 때 연결 끊기 필수), 연결 기록을 지운다.
 * 네이버는 본인 토큰이 있어야 끊겨서 앱이 삭제 전에 창을 한 번 띄운다(/begin m=unlink). 실패해도 삭제를 막지 않는다.
 * 카카오를 못 끊었으면 그 기록은 unlinkPending 으로 남긴다(회원번호가 있어야 나중에라도 끊는다).
 */
export async function forgetSocialLinks(uid: string): Promise<void> {
  const snap = await linkCol().where('uid', '==', uid).get();
  if (snap.empty) return;
  const cfg = await loadUnlinkConfig().catch(() => ({} as KrConfig));
  for (const d of snap.docs) {
    if (d.get('p') === 'kakao') {
      const un = kakaoUnlinkRequest(cfg, String(d.get('pid') ?? ''));
      const done = un ? await post(un).then((r) => r.ok).catch(() => false) : false;
      if (!done) {
        // 못 끊었으면 회원번호를 남겨 둔다(나중에 손으로 끊을 수 있게). 계정이 사라졌으니 다시 로그인하면 옛 기록으로 보고 새로 잇는다
        logger.warn('kakao unlink not done', { uid, hasKey: !!un });
        await d.ref.set({ unlinkPending: true, leftAt: Date.now() }, { merge: true });
        continue;
      }
    }
    await d.ref.delete();
  }
}

export const socialKr = onRequest(
  // invoker 'public': 로그인 전에 부르는 주소다(카카오 · 네이버도 여기로 돌아온다). 본인 확인은 state · 표 · 비밀값으로 한다
  { region: REGION, maxInstances: 5, timeoutSeconds: 30, memory: '256MiB', invoker: 'public' },
  async (req, res) => {
    try {
      const path = req.path.replace(/\/+$/, '');
      if (req.method === 'GET' && (path === '/cb/kakao' || path === '/cb/naver')) {
        await callback(req, res, path === '/cb/kakao' ? 'kakao' : 'naver');
        return;
      }
      if (cors(req, res)) return;
      if (req.method !== 'POST') {
        res.status(404).json({ e: 'failed' });
        return;
      }
      if (path === '/begin') await begin(req, res);
      else if (path === '/token') await token(req, res);
      else if (path === '/links') await links(req, res);
      else res.status(404).json({ e: 'failed' });
    } catch (e) {
      logger.error('socialKr', { e: String(e) });
      if (!res.headersSent) res.status(500).json({ e: 'failed' });
    }
  }
);
