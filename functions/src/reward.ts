/**
 * 프로젝트 완주 보상 콜러블(2026-12-23 대표 "프로젝트 완수하면 프로젝트 기간 단위 별로 보상주자 1개월 무료 구독권 등",
 * 2026-12-25 대표 "100%완주하시면 업그레이드된 max 무료 이용권이 지급된다는 알림 ui도 간혹 발생시키면 좋을 듯").
 *
 * 기본은 꺼짐 — Firestore serverConfig/reward { enabled: true, … } 문서가 있어야 켜진다(숫자도 그 문서에서, rewardPure.ts).
 * 꺼져 있거나 맥스 이용권을 모르는 앱이면 { enabled: false } 만 돌려주고 앱은 아무것도 보이지 않는다.
 *
 * 판정은 서버만 쓰는 문서로 한다: bodyProjects(시작일 · 개월 수)와 bodyReports(서버가 판정한 체크인 리포트의 createdAt).
 * 체크인 문서는 본인이 고칠 수 있어 보지 않는다. 한 프로젝트에 한 번만 준다(bodyProjects/{id}.reward).
 *
 * 주는 것은 맥스 이용권 하나다 — 사람마다 구독 위에 어떻게 얹는지는 rewardPure.ts rewardSub.
 * 맥스를 스토어로 결제 중인 사람은 여기서 주지 않고 rewardQueue 에 적어 둔다: 서버 날짜만 늘려서는 스토어가 다음 결제일에 그대로 돈을 걷는다
 * (다음 결제일 미루기는 스토어 쪽 기능 — 대표 결정 뒤 자동화).
 */
import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { db, requireAuth, loadAccount, normalizeSub, storeCheckDue, logGrant, REPLACE_SUB, Subscription } from './entitlement';
import { docId, BodyProjectDoc } from './bodyProject';
import { syncStore } from './revenuecat';
import { afterMax, knowsMaxReward, mayHaveMovedOn, rewardConfig, rewardCheck, rewardSub, RewardCheck, RewardVoucher, REWARD_PLAN } from './rewardPure';

const opts = { region: 'asia-northeast3', maxInstances: 10, timeoutSeconds: 20, memory: '256MiB' as const };

/** bodyProjects/{id}.reward — 준 기록 */
export interface RewardGiven extends RewardVoucher {
  days: number;
  at: string;
}

export interface RewardAnswer extends Partial<RewardCheck> {
  enabled: boolean;
  /** 켜져 있을 때 늘 'max' — 앱은 이 값이 있어야 보여 준다 */
  plan?: typeof REWARD_PLAN;
  given?: RewardGiven | null;
  /** 받기 전 — 지금 받으면 어떻게 되는지(앱이 같은 계산을 또 하지 않게) */
  will?: RewardVoucher;
  /** 방금 구독 값이 바뀌었으면 새 값(앱이 바로 반영) */
  sub?: Subscription;
}

const voucher = ({ mode, until, after }: RewardVoucher): RewardVoucher => ({ mode, ...(until ? { until } : {}), ...(after ? { after } : {}) });

export const projectReward = onCall(
  opts,
  async (req: CallableRequest<{ projectId?: string; claim?: boolean; plan?: string }>): Promise<RewardAnswer> => {
    const uid = requireAuth(req);
    if (!knowsMaxReward(req.data)) return { enabled: false };
    const cfg = rewardConfig((await db.collection('serverConfig').doc('reward').get()).data());
    if (!cfg.enabled) return { enabled: false };

    const projectId = docId(req.data?.projectId, '프로젝트');
    const pRef = db.collection('bodyProjects').doc(projectId);
    const userRef = db.collection('users').doc(uid);
    const reports = db.collection('bodyReports').where('userId', '==', uid).where('projectId', '==', projectId);

    if (req.data?.claim) {
      // 갱신 · 해지 · 환불이 아직 안 적혀 있을 수 있다 — 무엇 위에 얹을지 정하기 전에 스토어에 확인한다. 못 들으면 적힌 값대로
      const { sub } = await loadAccount(uid);
      if (storeCheckDue(sub)) await syncStore(uid).catch((e) => logger.warn('reward store check failed', { uid, e: String(e) }));
    }

    const out = await db.runTransaction(async (tx): Promise<RewardAnswer & { fresh?: boolean }> => {
      const [pSnap, rSnap, uSnap] = await Promise.all([tx.get(pRef), tx.get(reports), tx.get(userRef)]);
      const pj = pSnap.data() as (BodyProjectDoc & { reward?: RewardGiven }) | undefined;
      // 남의 프로젝트 · 없는 프로젝트는 '꺼짐'과 같은 답(있는지 없는지 알려 주지 않는다)
      if (!pj || pj.userId !== uid) return { enabled: false };
      const times = rSnap.docs
        .filter((d) => !!d.get('judged'))
        .map((d) => String(d.get('createdAt') ?? ''));
      const p = { months: pj.months, startedAt: pj.startedAt, firstMonths: pj.firstMonths };
      let check = rewardCheck(p, times, cfg);
      const on = { enabled: true, plan: REWARD_PLAN };
      const cur = normalizeSub(uSnap.data()?.sub);
      if (pj.reward) {
        // 받은 뒤에 구독을 끊었거나 바꿨을 수 있다 — 돌아가는 요금제는 지금 구독으로 다시 본다
        const { days, at, mode, until } = pj.reward;
        return { ...on, ...check, ok: false, given: { days, at, ...voucher({ mode, until, after: until && afterMax(cur, until) || undefined }) } };
      }
      if (check.ok || mayHaveMovedOn(check)) {
        // 답이 달라질 수 있을 때만 다른 프로젝트를 읽는다 — 마지막 달 전에 갈아탄 프로젝트는 완주가 아니고, 기간이 겹친 프로젝트마다 받을 수도 없다
        const mine = await tx.get(db.collection('bodyProjects').where('userId', '==', uid));
        check = rewardCheck(p, times, cfg, Date.now(), mine.docs.filter((d) => d.id !== projectId).map((d) => String(d.get('startedAt') ?? '')));
      }
      if (!check.ok) return { ...on, ...check, given: null };

      const { sub: put, ...will } = rewardSub(cur, check.days, `reward:${projectId}`.slice(0, 80));
      if (!req.data?.claim) return { ...on, ...check, given: null, will: voucher(will) };

      const at = new Date().toISOString();
      const given: RewardGiven = { days: check.days, at, ...voucher(will) };
      const next: Subscription | undefined = put && { ...put, updatedAt: at };
      if (next) tx.set(userRef, { sub: next }, REPLACE_SUB);
      if (will.mode === 'queued') {
        tx.set(db.collection('rewardQueue').doc(`${uid}__${projectId}`), {
          uid, projectId, days: check.days, at, plan: REWARD_PLAN, store: cur.source, productId: cur.productId, done: false,
        });
      }
      tx.update(pRef, { reward: given });
      return { ...on, ...check, ok: false, given, ...(next ? { sub: next } : {}), fresh: true };
    });

    if (out.fresh) {
      try {
        await logGrant(uid, 'reward', { projectId, days: out.given?.days, mode: out.given?.mode, until: out.given?.until ?? null });
      } catch (e) {
        logger.warn('reward log failed', e);
      }
    }
    const { fresh: _fresh, ...answer } = out;
    return answer;
  },
);
