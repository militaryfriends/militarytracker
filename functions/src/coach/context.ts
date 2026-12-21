/**
 * 코치 신호 입력을 서버가 직접 모은다 — 앱이 보낸 요약은 믿을 수도 없고 짧다.
 * 읽기: users(프로필) · plans · workoutLogs 40 · weights 60 · bodyProjects(진행 중) · checkins 4 · bodyAnalyses 1 (+ 코치 메모 1).
 * 인덱스는 앱이 쓰는 것과 같은 (userId, createdAt|startedAt desc).
 */
import * as logger from 'firebase-functions/logger';
import { db } from '../entitlement';
import { FieldValue } from 'firebase-admin/firestore';
import { computeSignals, signalsText, type Phase, type SigLog, type SigProject, type SigWeight, type SignalKey, type SignalResult } from './signals';
import { validComp, validInbody, type BodyIn } from './body';
import { mergeNotes, validNotes, type Note } from './memory';

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : Number(x));

/** 앱이 보낸 종목 이름표 — 이름만 쓰고 길이 · 개수를 자른다 */
export function cleanExNames(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 80)) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(k) || typeof v !== 'string') continue;
    const name = v.replace(/[<>\n\r]/g, '').trim().slice(0, 30);
    if (name) out[k] = name;
  }
  return out;
}

export async function loadSignals(uid: string, exNames: Record<string, string>, now = Date.now()): Promise<SignalResult | null> {
  try {
    const [userS, planS, logsS, weightsS, projS, chkS, anaS] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('plans').doc(uid).get(),
      db.collection('workoutLogs').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(40).get(),
      db.collection('weights').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(60).get(),
      db.collection('bodyProjects').where('userId', '==', uid).orderBy('startedAt', 'desc').limit(3).get(),
      db.collection('checkins').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(4).get(),
      db.collection('bodyAnalyses').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(1).get(),
    ]);
    const profile = (userS.get('profile') ?? {}) as {
      days?: number; goal?: string; strategy?: string; env?: string; equip?: unknown; focus?: unknown;
    };
    const planDays = (planS.get('days') as unknown[] | undefined)?.length ?? 0;
    const fallbackPhase: Phase = profile.strategy === 'leanmass' || profile.strategy === 'bulk' ? 'gain'
      : profile.strategy === 'cut' || profile.strategy === 'cut_fast' ? 'cut'
        : profile.goal === 'cut' ? 'cut' : profile.goal === 'muscle' ? 'gain' : 'keep';

    const logs: SigLog[] = logsS.docs.map((d) => {
      const x = d.data();
      return {
        date: String(x.date ?? ''),
        createdAt: String(x.createdAt ?? ''),
        totalSets: num(x.totalSets) || 0,
        exercises: (Array.isArray(x.exercises) ? x.exercises : []).map((e: { id?: unknown; best?: { w?: unknown; r?: unknown }; detail?: unknown }) => ({
          id: String(e?.id ?? ''),
          best: e?.best ? { w: num(e.best.w), r: num(e.best.r) } : undefined,
          // 세트별 기록(앱 1.0 부터 저장) — 종목별 추이 판정에 쓴다
          sets: Array.isArray(e?.detail)
            ? (e.detail as { w?: unknown; r?: unknown }[]).slice(0, 10).map((d) => ({ w: num(d?.w), r: num(d?.r) }))
            : undefined,
        })),
      };
    });
    // 건강 앱(Apple 건강 · Health Connect)에서 가져온 체중은 AI(외부 회사)에 보내지 않는다 — Apple 5.1.3 · Health Connect 정책(12/14)
    const weights: SigWeight[] = weightsS.docs.filter((d) => d.get('src') !== 'health').map((d) => {
      const x = d.data();
      return { date: String(x.date ?? ''), kg: num(x.kg), createdAt: typeof x.createdAt === 'string' ? x.createdAt : undefined,
        ...(x.src === 'profile' ? { src: 'profile' } : {}) };
    });
    const active = projS.docs.find((d) => d.get('status') === 'active');
    const chk = chkS.docs.map((d) => d.data());
    const ana = anaS.docs[0]?.data();
    // 몸 구성(12/14) — 진행 중 프로젝트(없으면 마지막 내 몸 계산)와 체크인. 숫자 검사는 body.ts
    const pd = active?.data();
    const body: BodyIn = {
      analysis: ana && validComp(ana.comp) ? {
        createdAt: String(ana.createdAt ?? ''), heightCm: num(ana.input?.heightCm),
        waistCm: typeof ana.input?.waistCm === 'number' ? ana.input.waistCm : undefined,
        inbody: validInbody(ana.input?.inbody), comp: ana.comp,
      } : null,
      project: pd && validComp(pd.baseline) ? {
        id: active!.id, startedAt: String(pd.startedAt), heightCm: num(pd.input?.heightCm), baseline: pd.baseline,
        waistCm: typeof pd.input?.waistCm === 'number' ? pd.input.waistCm : undefined, inbody: validInbody(pd.input?.inbody),
      } : null,
      checkins: chk.map((c) => ({
        projectId: String(c.projectId ?? ''), createdAt: String(c.createdAt ?? ''), date: String(c.date ?? ''),
        monthIndex: num(c.monthIndex) || 0,
        waistCm: typeof c.waistCm === 'number' ? c.waistCm : undefined,
        inbody: validInbody(c.inbody), comp: validComp(c.comp) ? c.comp : undefined,
        // 판정은 서버(bodyCheckinReport)가 다시 한 것만 — reportId 가 그 표시
        status: c.reportId && ['ahead', 'on', 'behind'].includes(c.status) ? c.status : null,
        expectedProgressPct: typeof c.expectedProgressPct === 'number' ? c.expectedProgressPct : undefined,
        measuredProgressPct: typeof c.measuredProgressPct === 'number' ? c.measuredProgressPct : undefined,
      })),
    };
    let project: SigProject | null = null;
    if (active) {
      const p = active.data();
      if (Array.isArray(p.track) && p.track.length) {
        project = {
          startedAt: String(p.startedAt),
          months: num(p.months) || 0,
          phases: Array.isArray(p.phases) ? p.phases : [],
          track: p.track.map((t: { weightKg?: unknown }) => ({ weightKg: num(t?.weightKg) })),
          trackOffset: num(p.trackOffset) || 0,
          startWeightKg: num(p.input?.weightKg),
          strategy: typeof p.strategy === 'string' ? p.strategy : null,
        };
      }
    }
    // 다음 체크인 날은 앱 홈 카드와 같은 체크인으로 센다(12/21) — 진행 중인 프로젝트의 것 · 서버 판정(reportId)을 받은 것 중 가장 최근.
    // 예전엔 가장 최근 체크인 문서를 그대로 썼다(지난 프로젝트의 것 · 리포트 요청이 실패해 남은 것도 셌다)
    const lastJudged = active
      ? chk.find((c) => c.projectId === active.id && typeof c.reportId === 'string' && !!c.reportId && typeof c.createdAt === 'string')
      : undefined;
    const str = (a: unknown): string[] | null => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 12) : null);

    return computeSignals({
      now,
      targetDays: planDays || num(profile.days) || 3,
      fallbackPhase,
      fallbackStrategy: typeof profile.strategy === 'string' ? profile.strategy : null,
      logs,
      weights,
      project,
      lastCheckinAt: lastJudged ? String(lastJudged.createdAt) : null,
      lastCheckinMonth: lastJudged ? num(lastJudged.monthIndex) || 0 : 0,
      exNames,
      kit: { env: typeof profile.env === 'string' ? profile.env : null, equip: str(profile.equip) },
      focusParts: str(profile.focus),
      body,
    });
  } catch (e) {
    // 신호가 없어도 코치는 답한다(앱이 보낸 <data> 로)
    logger.warn('coach signals failed', { uid, e: String(e) });
    return null;
  }
}

/**
 * 코치가 최근에 꺼낸 신호 — coachState/{uid} { said: { plateau: ISO, … } } (서버만 읽고 쓴다, 규칙의 기본 거부).
 * 같은 문제를 답마다 되풀이하지 않게 pickFocus 가 본다. 계정 삭제가 함께 지운다.
 */
export async function loadSaid(uid: string): Promise<Partial<Record<SignalKey, string>>> {
  try {
    const s = await db.collection('coachState').doc(uid).get();
    return (s.get('said') ?? {}) as Partial<Record<SignalKey, string>>;
  } catch {
    return {};
  }
}

export function markSaid(uid: string, key: SignalKey): Promise<unknown> {
  return db.collection('coachState').doc(uid)
    .set({ said: { [key]: new Date().toISOString() }, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    .catch((e) => logger.warn('coachState write failed', { uid, e: String(e) }));
}

// ── 코치 메모(coach/memory.ts) ──

export async function loadMemory(uid: string): Promise<Note[]> {
  try {
    const s = await db.collection('coachMemory').doc(uid).get();
    return validNotes(s.get('notes'));
  } catch (e) {
    logger.warn('coachMemory read failed', { uid, e: String(e) });
    return [];
  }
}

/** 이번 답의 remember · forget 을 반영해 저장한다. 실패해도 답은 나간다. 새로 적은 줄을 돌려준다 */
export async function saveMemory(
  uid: string, notes: Note[], shown: Note[], remember: unknown, forget: unknown, today: string, known = '',
): Promise<string[]> {
  const m = mergeNotes(notes, shown, remember, forget, today, known);
  if (!m) return [];
  try {
    await db.collection('coachMemory').doc(uid).set({ notes: m.notes, updatedAt: new Date().toISOString() });
    return m.added;
  } catch (e) {
    logger.warn('coachMemory write failed', { uid, e: String(e) });
    return [];
  }
}

export { signalsText };
