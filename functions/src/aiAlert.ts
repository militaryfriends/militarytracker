/**
 * AI 가 모두에게 멈췄을 때 관리자 폰에 알림(2027-01-01). 잔액이 떨어지거나 키가 막히면 코치 · 식단 · 사진 기록이 한꺼번에 멈추는데,
 * 앱은 '연결에 실패했어요'라고만 보여서 회원이 의견을 보내기 전에는 아무도 몰랐다.
 * 받을 폰은 '새 의견' 알림과 같다(feedbackPush.ts). 같은 까닭은 30분에 한 번만.
 */
import * as logger from 'firebase-functions/logger';
import { db } from './entitlement';
import { pushAdmins } from './feedbackPush';
import { AI_ALERT, AI_ALERT_GAP_MS, type AiAlertKind } from './aiRetryPure';

/** 이 서버 하나가 방금 알렸으면 문서를 읽지 않는다 */
const told: Partial<Record<AiAlertKind, number>> = {};

/** 답을 돌려준 서버는 곧 쉬기 때문에 보내기를 마칠 때까지 기다리되, 길어도 이만큼만 */
const WAIT_MS = 4_000;

/** 실패해도 던지지 않는다 — 부른 쪽은 하던 대로 회원에게 실패를 알린다 */
export async function aiAlert(kind: AiAlertKind): Promise<void> {
  const now = Date.now();
  if (now - (told[kind] ?? 0) < AI_ALERT_GAP_MS) return;
  told[kind] = now;
  const send = (async () => {
    const ref = db.collection('serverConfig').doc('aiAlert');
    const first = await db.runTransaction(async (tx) => {
      const at = Number((await tx.get(ref)).get(kind) ?? 0);
      if (now - at < AI_ALERT_GAP_MS) return false;
      tx.set(ref, { [kind]: now }, { merge: true });
      return true;
    });
    if (first) await pushAdmins(() => ({ ...AI_ALERT[kind], url: '/tabs/home', id: `ai-${kind}` }));
  })().catch((e) => logger.warn('aiAlert failed', { kind, e: String(e).slice(0, 200) }));
  await Promise.race([send, new Promise((r) => setTimeout(r, WAIT_MS))]);
}
