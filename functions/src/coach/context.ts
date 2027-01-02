/**
 * 코치 신호 입력을 서버가 직접 모은다 — 앱이 보낸 요약은 믿을 수도 없고 짧다.
 * 읽기: users(프로필) · plans · workoutLogs 40 · weights 60 · bodyProjects(진행 중) · checkins 4 · bodyAnalyses 1 (+ 코치 메모 1).
 * 먹은 것 기록(meals)은 회원이 '코치가 식단 기록 보기'를 켰고, 2027년 1월 1일이 되었고, 서버 스위치로 끄지 않았을 때만 읽는다(dietOn).
 * 인덱스는 앱이 쓰는 것과 같은 (userId, createdAt|startedAt desc).
 */
import * as logger from 'firebase-functions/logger';
import { db } from '../entitlement';
import { FieldValue } from 'firebase-admin/firestore';
import { BEST_Q, computeSignals, signalsText, type Phase, type SigLog, type SigProject, type SigWeight, type SignalKey, type SignalResult } from './signals';
import { validComp, validInbody, type BodyIn } from './body';
import { mergeNotes, validNotes, type Note } from './memory';
import { dietGate } from './dietGate';
import { seenMonth } from '../engine/reach';
import { DIET_WINDOW, type DietIn, type SigMeal } from './diet';
import { planDaysOf, setsFor, type RecIn } from './record';
import { askedExercises, LONG_Q } from './talk';
import { EX_META } from './catalog';
import { CARDIO_DAY_IDX, cardioDays, cardioOf } from './cardio';
import { lastOf, reqState, type LastReq, type ReqState } from './request';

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

/**
 * 코치가 식단 기록을 볼 수 있는가(회원 동의는 따로 — index.ts 의 diet === true). 때와 스위치의 판정은 coach/dietGate.ts.
 * 스위치를 켜고 끈 것은 5분 안에 반영된다. 기억해 두는 것은 스위치 값뿐이고 때는 부를 때마다 본다 — 1월 1일 0시가 늦지 않게.
 */
let dietSwitch: { at: number; v: unknown } | null = null;
export async function dietOn(now = Date.now()): Promise<boolean> {
  if (!dietSwitch || now < dietSwitch.at || now - dietSwitch.at >= 300_000) {
    try {
      const s = await db.collection('serverConfig').doc('coachDiet').get();
      dietSwitch = { at: now, v: s.get('enabled') };
    } catch (e) {
      logger.warn('serverConfig/coachDiet read failed', e);
      return false; // 못 읽으면 보지 않는다
    }
  }
  return dietGate(dietSwitch.v, now);
}

/** 앱이 보낸 하루 목표(엔진 값) — 범위 밖이면 식단 판정을 하지 않는다 */
export function dietTarget(kcal: unknown, protein: unknown): DietIn['target'] | null {
  const k = Math.round(Number(kcal)), p = Math.round(Number(protein));
  return k > 800 && k < 6000 && p >= 20 && p <= 400 ? { kcal: k, protein: p } : null;
}

/** 기록 문서 → 끼니 합계. 음식 이름은 여기서 버린다(외부 AI 로 가지 않게) */
export function mealOf(x: Record<string, unknown>): SigMeal {
  const items = Array.isArray(x.items) ? (x.items as { q?: unknown; kcal?: unknown; x?: { na?: unknown } }[]) : [];
  let na = 0, naKcal = 0;
  for (const i of items) {
    const v = i?.x?.na;
    if (typeof v !== 'number' || !(v >= 0) || !(num(i.q) > 0)) continue;
    na += v * num(i.q); naKcal += num(i.kcal) || 0;
  }
  return { date: String(x.date ?? ''), t: String(x.t ?? ''), kcal: num(x.kcal) || 0, p: num(x.p) || 0, na, naKcal };
}

const mealsOf = (uid: string, n: number) => db.collection('meals').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(n).get();

/** 지난 7일 안에 먹은 것 기록이 있는가 — '코치가 식단 기록도 볼까요?'를 물을지 정할 때만 */
export async function hasRecentMeals(uid: string, now = Date.now()): Promise<boolean> {
  try {
    const last = (await mealsOf(uid, 1)).docs[0]?.get('date');
    return typeof last === 'string' && Date.parse(`${last}T00:00:00+09:00`) > now - (DIET_WINDOW + 1) * 86_400_000;
  } catch {
    return false;
  }
}

export async function loadSignals(
  uid: string, exNames: Record<string, string>, now = Date.now(), diet: DietIn['target'] | null = null,
  /** 회원이 있는 곳의 오늘(coach/clock.ts) */
  today?: string,
  /** 먹은 것을 며칠까지 볼까 — 회원이 허락한 만큼(7 · 28) */
  mealDays = DIET_WINDOW,
  /** 이번 질문 — 짚은 종목 · 오래된 변화를 물으면 기록을 더 멀리까지 읽는다(talk.ts) */
  question = '',
): Promise<(SignalResult & { rec: RecIn }) | null> {
  const long = LONG_Q.test(question);
  const named = askedExercises(question, Object.keys(EX_META));
  try {
    const [userS, planS, logsS, weightsS, projS, chkS, anaS, mealsS] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('plans').doc(uid).get(),
      db.collection('workoutLogs').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(long || named.length || BEST_Q.test(question) ? 250 : 60).get(),
      // 건강 앱 것을 뺀 뒤 60건 — 스마트 체중계가 매일 쌓아도 손으로 넣은 체중이 밀려나지 않게 넉넉히 읽는다(12/21 S3-8)
      db.collection('weights').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(200).get(),
      db.collection('bodyProjects').where('userId', '==', uid).orderBy('startedAt', 'desc').limit(3).get(),
      db.collection('checkins').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(4).get(),
      db.collection('bodyAnalyses').where('userId', '==', uid).orderBy('createdAt', 'desc').limit(1).get(),
      // 하루 8건씩. 식단을 못 읽어도 나머지 현황은 그대로 준다
      diet ? mealsOf(uid, 8 * (mealDays + 1)).catch((e) => { logger.warn('coach meals failed', { uid, e: String(e) }); return null; }) : null,
    ]);
    const profile = (userS.get('profile') ?? {}) as {
      days?: number; goal?: string; strategy?: string; env?: string; equip?: unknown; focus?: unknown; age?: unknown; height?: unknown; weight?: unknown; level?: unknown;
    };
    const planDays = (planS.get('days') as unknown[] | undefined)?.length ?? 0;
    if (profile.goal === 'habit') delete profile.strategy;
    const fallbackPhase: Phase = profile.strategy === 'leanmass' || profile.strategy === 'bulk' ? 'gain'
      : profile.strategy === 'cut' || profile.strategy === 'cut_fast' ? 'cut'
        : profile.goal === 'cut' ? 'cut' : profile.goal === 'muscle' ? 'gain' : 'keep';

    const logs: SigLog[] = logsS.docs.map((d) => {
      const x = d.data();
      return {
        date: String(x.date ?? ''),
        createdAt: String(x.createdAt ?? ''),
        totalSets: num(x.totalSets) || 0,
        dayIdx: typeof x.dayIdx === 'number' ? x.dayIdx : 0,
        ...(typeof x.dayName === 'string' ? { dayName: x.dayName.replace(/[<>{}\n\r]/g, '').trim().slice(0, 20) } : {}),
        durationSec: num(x.durationSec) || 0,
        exercises: (Array.isArray(x.exercises) ? x.exercises : []).map((e: { id?: unknown; best?: { w?: unknown; r?: unknown }; detail?: unknown; cardio?: unknown }) => ({
          id: String(e?.id ?? ''),
          // 기구에 넣은 값 · 힘들었는지(2027-01-01) — 범위 안 숫자만
          ...(x.dayIdx === CARDIO_DAY_IDX && e?.cardio ? { cardio: cardioOf(e.cardio) } : {}),
          best: e?.best ? { w: num(e.best.w), r: num(e.best.r) } : undefined,
          // 세트별 기록(앱 1.0 부터 저장) — 종목별 추이 판정에 쓴다
          sets: Array.isArray(e?.detail)
            ? (e.detail as { w?: unknown; r?: unknown }[]).slice(0, 10).map((d) => ({ w: num(d?.w), r: num(d?.r) }))
            : undefined,
        })),
      };
    });
    // 건강 앱(Apple 건강 · Health Connect)에서 가져온 체중은 AI(외부 회사)에 보내지 않는다 — Apple 5.1.3 · Health Connect 정책(12/14)
    const weightsAll: SigWeight[] = weightsS.docs.filter((d) => d.get('src') !== 'health').map((d) => {
      const x = d.data();
      return { date: String(x.date ?? ''), kg: num(x.kg), createdAt: typeof x.createdAt === 'string' ? x.createdAt : undefined,
        ...(x.src === 'profile' ? { src: 'profile' } : {}) };
    });
    const weights = weightsAll.slice(0, 60);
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
          seen: seenMonth({ lastCheckinId: p.lastCheckinId, lastCheckMonth: p.lastCheckMonth }),
          done: p.reachedAt ? 'goal' : p.cutDoneAt ? 'cut' : null,
        };
      }
    }
    // 다음 체크인 날은 앱 홈 카드와 같은 체크인으로 센다(12/21) — 진행 중인 프로젝트의 것 · 서버 판정(reportId)을 받은 것 중 가장 최근.
    // 예전엔 가장 최근 체크인 문서를 그대로 썼다(지난 프로젝트의 것 · 리포트 요청이 실패해 남은 것도 셌다)
    const lastJudged = active
      ? chk.find((c) => c.projectId === active.id && typeof c.reportId === 'string' && !!c.reportId && typeof c.createdAt === 'string')
      : undefined;
    const str = (a: unknown): string[] | null => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 20) : null);

    const day = today ?? new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
    const level = (profile.level === 1 || profile.level === 3 ? profile.level : 2) as 1 | 2 | 3;
    const plan = planDaysOf(planS.get('days'));
    const meals = diet && mealsS ? mealsS.docs.map((d) => mealOf(d.data())) : null;
    const rec: RecIn = {
      today: day, level, plan, own: !planS.get('routineId') && planS.get('planReason') === '직접 만든 루틴', logs, weights: weightsAll,
      meals, mealDays, dayKcal: diet?.kcal ?? null, exNames, long,
      // 이 회원이 해 본 종목 가운데 질문이 짚은 것
      deep: askedExercises(question, [...new Set(logs.flatMap((l) => l.exercises.map((x) => x.id)))]),
    };
    return { rec, ...computeSignals({
      now,
      ...(today ? { today } : {}),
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
      cardio: { age: Number(profile.age) || null, height: Number(profile.height) || null, weight: Number(profile.weight) || null, days: cardioDays(planS.get('days')) },
      body,
      diet: diet && meals ? { target: diet, meals } : null,
      setsOf: (id) => setsFor(id, plan.find((d) => d.ids.includes(id)), level),
    }) };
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

/** 의욕 답에 이미 쓴 한마디 id 와 '그만 보내 달라' 고 했는지 — coachState/{uid}.lines · lineOff(coach/line.ts, 12/26). 못 읽으면 이번에는 붙이지 않는다 */
export async function loadLines(uid: string): Promise<{ seen: string[]; off: boolean }> {
  try {
    const d = await db.collection('coachState').doc(uid).get();
    const v = d.get('lines');
    return { seen: Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [], off: d.get('lineOff') === true };
  } catch {
    return { seen: [], off: true };
  }
}
export function saveLines(uid: string, patch: { lines?: string[]; lineOff?: boolean }): Promise<unknown> {
  return db.collection('coachState').doc(uid).set(patch, { merge: true })
    .catch((e) => logger.warn('coachState lines write failed', { uid, e: String(e) }));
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

/**
 * 이번 답의 remember · forget 을 반영해 저장한다. 실패해도 답은 나간다. 새로 적은 줄을 돌려준다.
 * 트랜잭션(12/21 코치 검수 S1-2): 요청 시작 때 읽은 사본(notes)으로 문서를 통째로 덮어쓰면, 답을 기다리는 사이
 * 회원이 '기억' 화면에서 지운 줄 · 다른 요청이 적은 줄이 사라지거나 되살아났다. 지금 문서를 다시 읽어
 * '이번에 더할 줄'과 '이번에 지울 줄(shown 의 내용으로 찾기)'만 얹는다. 문서가 없으면(모두 지운 뒤) 새 줄만.
 * notes 는 요청 시작 때 본 메모 — 거기 있던 말은 지금 문서에 없어도(그사이 지움) 다시 적지 않는다.
 */
export async function saveMemory(
  uid: string, notes: Note[], shown: Note[], remember: unknown, forget: unknown, today: string, known = '',
): Promise<string[]> {
  // 바뀔 것이 없으면 읽지도 않는다(시작 사본으로 null 이면 지금 문서로도 null — memory-check)
  if (!mergeNotes(notes, shown, remember, forget, today, known, notes)) return [];
  const ref = db.collection('coachMemory').doc(uid);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const latest = snap.exists ? validNotes(snap.get('notes')) : [];
      const m = mergeNotes(latest, shown, remember, forget, today, known, notes);
      if (!m) return [];
      // 지울 것만 있었는데 문서가 이미 없으면 빈 문서를 새로 만들지 않는다
      if (!snap.exists && !m.notes.length) return [];
      tx.set(ref, { notes: m.notes, updatedAt: new Date().toISOString() });
      return m.added;
    });
  } catch (e) {
    logger.warn('coachMemory write failed', { uid, e: String(e) });
    return [];
  }
}

// ── 요청 id(coach/request.ts, 12/21 코치 검수 S1-1) — coachState/{uid}.last ──

const stateRef = (uid: string) => db.collection('coachState').doc(uid);

/**
 * 이번 요청 id 를 본다 — 저장된 답이 있으면 그것('replay'), 같은 요청이 만드는 중이면 'busy',
 * 아니면 '만드는 중' 표시를 남기고 'new'. 읽기 · 쓰기가 실패하면 'new'(옛 길로 — 답이 막히면 안 된다).
 */
export async function claimRequest(uid: string, id: string, q: string, now = Date.now()): Promise<ReqState> {
  const ref = stateRef(uid);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const st = reqState(lastOf(snap.get('last')), id, q, now);
      if (st.kind === 'new') {
        const last: LastReq = { id, q, at: now, pending: true };
        // mergeFields: last 를 통째로 바꾼다(merge 면 지난 요청의 out 이 남아 섞인다) · said 는 그대로
        tx.set(ref, { last, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: ['last', 'updatedAt'] });
      }
      return st;
    });
  } catch (e) {
    logger.warn('coachState claim failed', { uid, e: String(e) });
    return { kind: 'new' };
  }
}

/** 같은 요청이 만드는 중일 때 — 답이 저장될 때까지 기다린다(마감까지). 그 요청이 실패해 표시가 지워지면 'new' */
export async function waitRequest(uid: string, id: string, q: string, untilMs: number): Promise<ReqState> {
  const ref = stateRef(uid);
  while (Date.now() < untilMs) {
    await new Promise((r) => setTimeout(r, 1_500));
    try {
      const snap = await ref.get();
      const st = reqState(lastOf(snap.get('last')), id, q, Date.now());
      if (st.kind !== 'busy') return st;
    } catch {
      // 다음 번에 다시 본다
    }
  }
  return { kind: 'busy' };
}

/** 답을 저장한다 — 같은 id 가 다시 오면 이것을 돌려준다 */
export async function finishRequest(uid: string, id: string, q: string, out: Record<string, unknown>): Promise<void> {
  const last: LastReq = { id, q, at: Date.now(), out: JSON.stringify(out) };
  try {
    await stateRef(uid).set({ last, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: ['last', 'updatedAt'] });
  } catch (e) {
    logger.warn('coachState finish failed', { uid, e: String(e) });
  }
}

/** 요청이 실패했을 때 '만드는 중' 표시를 지운다(이 요청 것일 때만) — 다시 보내면 평소대로 처리되게 */
export async function dropRequest(uid: string, id: string): Promise<void> {
  const ref = stateRef(uid);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const last = lastOf(snap.get('last'));
      if (last && last.id === id && last.pending) tx.update(ref, { last: FieldValue.delete() });
    });
  } catch (e) {
    logger.warn('coachState drop failed', { uid, e: String(e) });
  }
}

export { signalsText };
