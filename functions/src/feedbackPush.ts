/**
 * 새 의견이 오면 관리자 폰에 알림(12/31 대표). feedback/{id} 문서가 생기는 순간 한 번 돈다. 어느 버전의 앱에서 보냈든 상관없다.
 * 받을 폰은 관리자가 앱에서 적어 둔 adminPush(앱 src/services/feedbackPush.ts). 그 계정이 지금도 관리자인지 다시 본다.
 * 아이폰은 Expo 푸시로(EAS 에 있는 애플 푸시 키), 안드로이드는 구글(FCM)로 바로 보낸다. 실패해도 의견은 이미 저장돼 있어 다시 하지 않는다.
 */
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import * as logger from 'firebase-functions/logger';
import { getMessaging } from 'firebase-admin/messaging';
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { db, loadAccount } from './entitlement';
import { FCM_DEAD, deadAt, fcmData, feedbackMsg, isFcmToken, isPushToken, noteMsg, type AdminNote, type PushMsg } from './feedbackPushPure';

const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';

export const feedbackPush = onDocumentCreated(
  { document: 'feedback/{id}', region: 'asia-northeast3', memory: '256MiB', timeoutSeconds: 30, retry: false },
  async (event) => {
    const f = event.data?.data();
    if (f) await toAdmins((token) => feedbackMsg(token, event.params.id, f));
  },
);

/** 정해진 글을 관리자 폰에 보낸다(aiAlert.ts) */
export const pushAdmins = (note: () => AdminNote): Promise<void> => toAdmins((token) => noteMsg(token, note()));

async function toAdmins(msg: (token: string) => PushMsg): Promise<void> {
  const snap = await db.collection('adminPush').limit(50).get();
  const phones = snap.docs.filter((d) => (isPushToken(d.get('token')) || isFcmToken(d.get('token'))) && typeof d.get('userId') === 'string');
  if (!phones.length) return;
  const uids = [...new Set(phones.map((d) => String(d.get('userId'))))];
  const admins = new Set((await Promise.all(uids.map(async (u) => ((await loadAccount(u)).isAdmin ? u : null)))).filter(Boolean));
  const to = phones.filter((d) => admins.has(String(d.get('userId'))));
  await Promise.all([
    viaExpo(to.filter((d) => isPushToken(d.get('token'))), msg),
    viaFcm(to.filter((d) => isFcmToken(d.get('token'))), msg),
  ]);
}

type Phones = QueryDocumentSnapshot[];

async function viaExpo(to: Phones, msg: (token: string) => PushMsg): Promise<void> {
  if (!to.length) return;
  try {
    const res = await fetch(EXPO_PUSH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(to.map((d) => msg(String(d.get('token'))))),
      signal: AbortSignal.timeout(15_000),
    });
    const out: unknown = await res.json().catch(() => null);
    const dead = deadAt(out);
    await Promise.all(dead.map((i) => to[i]?.ref.delete()));
    const errors = ((out as { data?: { status?: string; details?: { error?: string } }[] } | null)?.data ?? [])
      .filter((t) => t?.status === 'error').map((t) => t.details?.error ?? 'unknown');
    logger.info('feedbackPush ios', { status: res.status, phones: to.length, removed: dead.length, errors });
  } catch (e) {
    logger.warn('feedbackPush ios failed', { e: String(e).slice(0, 200) });
  }
}

async function viaFcm(to: Phones, msg: (token: string) => PushMsg): Promise<void> {
  if (!to.length) return;
  const errors: string[] = [];
  await Promise.all(to.map(async (d) => {
    try {
      const token = String(d.get('token'));
      await getMessaging().send({ token, data: fcmData(msg(token)), android: { priority: 'high' } });
    } catch (e) {
      const code = String((e as { code?: unknown }).code ?? 'unknown');
      errors.push(code);
      if (FCM_DEAD.includes(code)) await d.ref.delete().catch(() => {});
    }
  }));
  logger.info('feedbackPush android', { phones: to.length, errors });
}
