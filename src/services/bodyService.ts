/**
 * 내 변화 프로젝트 — Firestore 읽기 · 쓰기.
 *
 *  bodyAnalyses  본인이 쓴다(O6 결과, 재분석마다 새 문서). 서버는 여기 계산값을 믿지 않고 input 으로 다시 계산한다.
 *  bodyProjects  서버(projectStart · aiReport)만 쓴다. 앱은 읽기만.
 *  checkins      본인이 쓰고, 판정은 서버(aiReport)가 다시 해서 덮어쓴다.
 *
 * 문서 id 는 stableDocId(uid, createdAt) — 재시도해도 같은 문서를 덮어써 중복이 없다.
 * 쓰기는 withTimeout — 오프라인이면 8초 뒤 queued 로 돌려주고 SDK 큐가 연결되면 올린다.
 */
import {
  collection, doc, getDoc, getDocsFromServer, limit as fsLimit, orderBy, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase';
import { SaveTimeout, withTimeout } from './workoutService';
import { stableDocId } from '../utils/merge';
import { stripTracks, type AnalysisCore } from '../utils/bodyAnalysis';
import type { AnalysisDecision, BodyAnalysis, BodyProject, BodyReport, Checkin, WeightRecord } from '../types';

/** Firestore 는 undefined 값을 받지 않는다 — 선택 입력(허리 · 인바디)이 비어 있으면 키째 뺀다 */
const clean = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function toAnalysis(uid: string, core: AnalysisCore, createdAt = new Date().toISOString()): BodyAnalysis {
  return clean({
    id: stableDocId(uid, createdAt),
    userId: uid,
    createdAt,
    engineVersion: core.engineVersion,
    input: core.input,
    comp: core.comp,
    coord: core.coord,
    cell: core.cell,
    goal: core.goal,
    gap: core.gap,
    order: core.order,
    track: core.track,
    reachedAt: core.reachedAt,
    projects: stripTracks(core.projects),
    decision: 'pending' as AnalysisDecision,
  });
}

/** 저장 — 서버에 올라갔으면 true, 오프라인 등으로 큐에 남았으면 false (pending 으로 들고 있다가 다시 올린다) */
export async function saveAnalysis(a: BodyAnalysis): Promise<boolean> {
  const { id, pending: _p, ...data } = a;
  try {
    await withTimeout(setDoc(doc(db, 'bodyAnalyses', id), clean(data)));
    return true;
  } catch (e) {
    if (e instanceof SaveTimeout) return false;
    throw e;
  }
}

export async function setAnalysisDecision(id: string, decision: AnalysisDecision): Promise<void> {
  await withTimeout(updateDoc(doc(db, 'bodyAnalyses', id), { decision }));
}

/** 가장 최근 분석 1건 (새 기기 · 재설치) */
// 아래 세 조회는 서버 답만 믿는다(getDocsFromServer) — 오프라인에서 getDocs 는 실패 대신 '빈 결과'를 돌려줘,
// 앱을 켤 때마다 프로젝트를 서버와 맞춰 보는 syncBody 가 지하 · 비행기 모드에서 진행 중인 프로젝트를 기기에서 지울 수 있었다(12/4 재검토).
export async function fetchLatestAnalysis(uid: string): Promise<BodyAnalysis | null> {
  const snap = await getDocsFromServer(query(
    collection(db, 'bodyAnalyses'), where('userId', '==', uid), orderBy('createdAt', 'desc'), fsLimit(1),
  ));
  const d = snap.docs[0];
  return d ? ({ ...(d.data() as Omit<BodyAnalysis, 'id'>), id: d.id }) : null;
}

/** 진행 중(또는 멈춘) 프로젝트 — 가장 최근 시작한 것 */
export async function fetchActiveProject(uid: string): Promise<BodyProject | null> {
  const snap = await getDocsFromServer(query(
    collection(db, 'bodyProjects'), where('userId', '==', uid), orderBy('startedAt', 'desc'), fsLimit(3),
  ));
  const hit = snap.docs.find((d) => ['active', 'paused'].includes((d.data() as BodyProject).status));
  return hit ? ({ ...(hit.data() as Omit<BodyProject, 'id'>), id: hit.id }) : null;
}

export async function fetchCheckins(uid: string, projectId: string): Promise<Checkin[]> {
  const snap = await getDocsFromServer(query(
    collection(db, 'checkins'), where('userId', '==', uid), orderBy('createdAt', 'desc'), fsLimit(40),
  ));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<Checkin, 'id'>), id: d.id }))
    .filter((c) => c.projectId === projectId);
}

/**
 * 체크인 저장 — 판정(aiReport)은 서버에 올라간 문서로 하므로 큐에 남기지 않고 실패를 던진다.
 * merge: 같은 체크인을 다시 올려도 서버가 붙인 reportId 는 건드리지 않는다(규칙이 막는다).
 */
export async function saveCheckin(c: Checkin): Promise<void> {
  const { id, reportId: _r, ...data } = c;
  await withTimeout(setDoc(doc(db, 'checkins', id), clean(data), { merge: true }));
}

/** 체크인 리포트 1건 (서버가 쓴 문서 — 본인 읽기만) */
export async function fetchReport(reportId: string): Promise<BodyReport | null> {
  const snap = await getDoc(doc(db, 'bodyReports', reportId));
  return snap.exists() ? ({ ...(snap.data() as Omit<BodyReport, 'id'>), id: snap.id }) : null;
}

/**
 * 오프라인에서 저장해 기기에만 남은 체중(id 가 local-)을 다시 올린다 — 올라간 것(진짜 id)을 돌려준다.
 * 예전엔 SDK 큐(메모리)에만 있어 앱을 끄면 서버에 영영 안 올라갔다(12/21 검수 system S1). 기기 저장본(persist)에는 남아 있으므로
 * 다음 실행 때 여기서 올린다. 문서 id 는 처음 저장 때와 같은 stableDocId(uid, createdAt)라, 이미 올라갔어도 덮어쓸 뿐 중복이 없다.
 * 아직 오프라인이면(타임아웃) 거기서 멈추고 다음에 다시.
 */
export async function uploadLocalWeights(uid: string, weights: readonly WeightRecord[]): Promise<WeightRecord[]> {
  const done: WeightRecord[] = [];
  for (const w of weights) {
    if (!w.id?.startsWith('local-') || w.userId !== uid || !w.createdAt) continue;
    const { id: _local, ...data } = w;
    const id = stableDocId(uid, w.createdAt);
    try {
      await withTimeout(setDoc(doc(db, 'weights', id), clean(data)));
      done.push({ ...data, id });
    } catch (e) {
      // 12/21 통합 검수 2 S3-7 — 규칙이 거절한 한 건 때문에 뒤의 체중까지 매번 막혔다. 다시 해도 같은 거절은 건너뛴다
      // (그 한 건은 기기에 local- 로 남는다 — 지우지 않는다). 오프라인 · 그 밖의 오류는 거기서 멈추고 다음에 다시.
      const code = (e as { code?: unknown })?.code;
      if (!(e instanceof SaveTimeout) && (code === 'permission-denied' || code === 'invalid-argument')) {
        console.warn('[uploadLocalWeights] rejected', code);
        continue;
      }
      break;
    }
  }
  return done;
}
