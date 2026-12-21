/**
 * 코치가 기억하는 것(12/14) — 회원이 코치 대화에서 자기에 대해 말한 사실(아픈 곳 · 못 먹는 음식 · 운동할 수 있는 시간 …).
 * 서버(aiCoach)가 coachMemory/{uid} { notes: [{ t, at }], updatedAt } 에 더하고, 회원은 여기서 보고 지운다.
 * 규칙: 본인만 읽고, 고칠 때는 남는 메모가 원래 메모의 부분집합이어야 한다(더하거나 바꿀 수 없다). 계정 삭제가 함께 지운다.
 */
import { deleteDoc, doc, getDoc, runTransaction } from 'firebase/firestore';
import { auth, db } from './firebase';
import { withTimeout } from './workoutService';

export interface CoachNote {
  /** 회원이 말한 사실 한 줄 */
  t: string;
  /** 적은 날 YYYY-MM-DD */
  at: string;
}

const ref = (uid: string) => doc(db, 'coachMemory', uid);

/** 최신이 위 */
export async function loadCoachMemory(): Promise<CoachNote[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const s = await withTimeout(getDoc(ref(uid)), 15_000);
  const raw = s.exists() ? (s.get('notes') as unknown) : [];
  return (Array.isArray(raw) ? raw : [])
    .filter((n): n is CoachNote => !!n && typeof n.t === 'string' && typeof n.at === 'string');
}

/**
 * 메모 한 줄 지우기 — 서버 문서의 순서 그대로 남은 것만 다시 쓴다.
 * 트랜잭션(12/21 코치 검수 S1-2 짝): 읽고 쓰는 사이 코치 답(서버)이 새 줄을 적으면, 옛 사본으로 쓴 '남은 것'이
 * 그 줄을 지웠다(규칙의 '부분집합' 검사도 통과). 트랜잭션은 그사이 문서가 바뀌면 다시 읽고 다시 한다.
 */
export async function forgetCoachNote(note: CoachNote): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const r = ref(uid);
  await withTimeout(runTransaction(db, async (tx) => {
    const s = await tx.get(r);
    if (!s.exists()) return;
    const notes = (s.get('notes') as CoachNote[] | undefined) ?? [];
    const keep = notes.filter((n) => !(n.t === note.t && n.at === note.at));
    if (keep.length === notes.length) return;
    tx.update(r, { notes: keep, updatedAt: new Date().toISOString() });
  }), 15_000);
}

/** 전부 지우기 */
export async function clearCoachMemory(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await withTimeout(deleteDoc(ref(uid)), 15_000);
}
