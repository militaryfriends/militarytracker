/**
 * 프로젝트 완주 보상 콜러블(2026-12-23 대표 "프로젝트 완수하면 프로젝트 기간 단위 별로 보상주자 1개월 무료 구독권 등").
 *
 * 기본은 꺼짐 — Firestore serverConfig/reward { enabled: true, … } 문서가 있어야 켜진다(숫자도 그 문서에서, rewardPure.ts).
 * 꺼져 있으면 { enabled: false } 만 돌려주고 앱은 아무것도 보이지 않는다.
 *
 * 판정은 서버만 쓰는 문서로 한다: bodyProjects(시작일 · 개월 수)와 bodyReports(서버가 판정한 체크인 리포트의 createdAt).
 * 체크인 문서는 본인이 고칠 수 있어 보지 않는다. 한 프로젝트에 한 번만 준다(bodyProjects/{id}.reward).
 *
 * 주는 방법
 *  · 스토어 자동 결제 중이 아닌 사람(코드 · 대기자 · 만료 · 무료): 만료일을 그만큼 늘린다(프로모 코드와 같은 방식).
 *  · 스토어 자동 결제 중인 사람: 서버가 만료일만 늘려도 스토어는 다음 결제일에 돈을 걷는다 → 여기서는 주지 않고
 *    rewardQueue 에 적어 둔다(스토어 갱신일 연장 · 결제 미루기는 스토어 쪽 기능 — 대표 결정 뒤 자동화).
 *  · 만료일이 없는 사람(관리자 지급 무기한): 그대로 둔다.
 */
import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { db, requireAuth, normalizeSub, isProSub, addDays, logGrant, Subscription } from './entitlement';
import { docId, BodyProjectDoc } from './bodyProject';
import { rewardConfig, rewardCheck, RewardCheck } from './rewardPure';

const opts = { region: 'asia-northeast3', maxInstances: 10, timeoutSeconds: 20, memory: '256MiB' as const };

/** bodyProjects/{id}.reward — 준 기록 */
export interface RewardGiven {
  days: number;
  at: string;
  /** extended = 만료일을 늘림 · store_pending = 스토어 결제 중이라 대기열에 적음 · kept = 만료일 없는 구독이라 그대로 */
  mode: 'extended' | 'store_pending' | 'kept';
  expiresAt?: string;
}

export interface RewardAnswer extends Partial<RewardCheck> {
  enabled: boolean;
  given?: RewardGiven | null;
  /** 방금 기간을 늘렸으면 새 구독 값(앱이 바로 반영) */
  sub?: Subscription;
}

export const projectReward = onCall(
  opts,
  async (req: CallableRequest<{ projectId?: string; claim?: boolean }>): Promise<RewardAnswer> => {
    const uid = requireAuth(req);
    const cfg = rewardConfig((await db.collection('serverConfig').doc('reward').get()).data());
    if (!cfg.enabled) return { enabled: false };

    const projectId = docId(req.data?.projectId, '프로젝트');
    const pRef = db.collection('bodyProjects').doc(projectId);
    const userRef = db.collection('users').doc(uid);
    const reports = db.collection('bodyReports').where('userId', '==', uid).where('projectId', '==', projectId);

    const out = await db.runTransaction(async (tx): Promise<RewardAnswer & { fresh?: boolean }> => {
      const [pSnap, rSnap, uSnap] = await Promise.all([tx.get(pRef), tx.get(reports), tx.get(userRef)]);
      const pj = pSnap.data() as (BodyProjectDoc & { reward?: RewardGiven }) | undefined;
      // 남의 프로젝트 · 없는 프로젝트는 '꺼짐'과 같은 답(있는지 없는지 알려 주지 않는다)
      if (!pj || pj.userId !== uid) return { enabled: false };
      const times = rSnap.docs
        .filter((d) => !!d.get('judged'))
        .map((d) => String(d.get('createdAt') ?? ''));
      const check = rewardCheck({ months: pj.months, startedAt: pj.startedAt }, times, cfg);
      if (pj.reward) return { enabled: true, ...check, ok: false, given: pj.reward };
      if (!req.data?.claim || !check.ok) return { enabled: true, ...check, given: null };

      const at = new Date().toISOString();
      const cur = normalizeSub(uSnap.data()?.sub);
      const live = isProSub(cur);
      let given: RewardGiven;
      if (live && (cur.source === 'ios' || cur.source === 'android')) {
        given = { days: check.days, at, mode: 'store_pending' };
        tx.set(db.collection('rewardQueue').doc(`${uid}__${projectId}`), {
          uid, projectId, days: check.days, at, store: cur.source, productId: cur.productId, done: false,
        });
      } else if (live && !cur.expiresAt) {
        given = { days: check.days, at, mode: 'kept' };
      } else {
        const base = live && cur.expiresAt ? Date.parse(cur.expiresAt) : Date.now();
        const expiresAt = addDays(check.days, Number.isFinite(base) ? base : Date.now());
        const next: Subscription = {
          tier: 'pro',
          status: 'active',
          expiresAt,
          source: 'promo',
          productId: `reward:${projectId}`.slice(0, 80),
          trialUsed: cur.trialUsed,
          updatedAt: at,
          ...(cur.plan === 'max' ? { plan: 'max' as const } : {}),
          ...(cur.waitlist ? { waitlist: cur.waitlist } : {}),
          ...(cur.waitlistDays ? { waitlistDays: cur.waitlistDays } : {}),
          ...(cur.waitlistFrom ? { waitlistFrom: cur.waitlistFrom } : {}),
          ...(cur.maxUntil ? { maxUntil: cur.maxUntil } : {}),
        };
        tx.set(userRef, { sub: next }, { merge: true });
        given = { days: check.days, at, mode: 'extended', expiresAt };
        tx.update(pRef, { reward: given });
        return { enabled: true, ...check, ok: false, given, sub: next, fresh: true };
      }
      tx.update(pRef, { reward: given });
      return { enabled: true, ...check, ok: false, given, fresh: true };
    });

    if (out.fresh) {
      try {
        await logGrant(uid, 'reward', { projectId, days: out.given?.days, mode: out.given?.mode });
      } catch (e) {
        logger.warn('reward log failed', e);
      }
    }
    const { fresh: _fresh, ...answer } = out;
    return answer;
  },
);
