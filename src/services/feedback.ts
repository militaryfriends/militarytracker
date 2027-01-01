/**
 * 의견 · 오류 보내기(12/14, 지인 테스트 대비) — 테스터가 글 + 사진(최대 4장)을 보내고, 관리자가 관리자 탭에서 한 번에 본다.
 *
 * 저장(Firestore, 관리자만 읽음 · 계정 삭제 때 함께 삭제):
 *   feedback/{id}        본문 — 종류 · 글 · 사진 수 · 보낸 화면 · 앱 정보(빌드 · 코드 푸시 · 기기) · 상태(new · seen · fixed) · 관리자 메모
 *   feedbackPhotos/{id}_{n}  사진 한 장(긴 변 1280px JPEG data URL, 700KB 이하) — 본문과 따로 두어 목록은 가볍게 읽는다
 * Storage 가 아니라 Firestore 에 두는 이유: RN 의 firebase JS SDK 는 Blob 업로드가 기기에 따라 깨진다 — 테스트 기간 몇십 건이라 비용 차이도 없다.
 * 사진을 먼저 쓰고 본문을 쓴다(본문이 보이면 사진도 다 있다). 문서 id 는 stableDocId — 다시 눌러도 중복이 안 생긴다.
 */
import {
  collection, doc, getDocs, limit as qLimit, orderBy, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { withTimeout } from './workoutService';
import { stableDocId } from '../utils/merge';
import { appInfo, type AppInfo } from './appInfo';
import { LEAVE_WHERE } from '../data/leaveWhy';

export const FEEDBACK_KINDS = ['bug', 'ux', 'idea', 'etc'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_STATUS = ['new', 'seen', 'fixed'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUS)[number];

export const FEEDBACK_MAX_PHOTOS = 4;
export const FEEDBACK_MAX_TEXT = 2000;
/** 사진 한 장(data URL 글자 수) — Firestore 문서 1MiB 아래로 */
export const FEEDBACK_PHOTO_MAX = 700_000;

export interface Feedback {
  id: string;
  userId: string;
  email: string;
  name: string;
  kind: FeedbackKind;
  text: string;
  photos: number;
  where: string;
  app: AppInfo;
  createdAt: string;
  status: FeedbackStatus;
  note?: string;
  updatedAt?: string;
  /** 운영자 답글(12/23) — 보낸 사람의 '내가 보낸 의견'에 보인다. note 는 관리자 메모(앱에서는 관리자 화면에만) */
  reply?: string;
  repliedAt?: string;
  /** 보낸 사람이 고친 시각 — 운영자가 확인하기 전(status 'new')에만 고칠 수 있다 */
  editedAt?: string;
}
export const FEEDBACK_MAX_REPLY = 3000;

export async function sendFeedback(input: {
  kind: FeedbackKind; text: string; photos: string[]; where?: string; name?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('로그인이 필요합니다.');
  const createdAt = new Date().toISOString();
  const id = stableDocId(user.uid, createdAt);
  const photos = input.photos.filter((p) => p.startsWith('data:image/') && p.length <= FEEDBACK_PHOTO_MAX).slice(0, FEEDBACK_MAX_PHOTOS);
  for (let n = 0; n < photos.length; n++) {
    await withTimeout(setDoc(doc(db, 'feedbackPhotos', `${id}_${n}`), {
      userId: user.uid, feedbackId: id, n, data: photos[n], createdAt,
    }), 30_000);
  }
  const body: Omit<Feedback, 'id'> = {
    userId: user.uid,
    email: (user.email ?? '').slice(0, 120),
    name: (input.name ?? '').slice(0, 60),
    kind: input.kind,
    text: input.text.trim().slice(0, FEEDBACK_MAX_TEXT),
    photos: photos.length,
    where: (input.where ?? '').slice(0, 80),
    app: appInfo(),
    createdAt,
    status: 'new',
  };
  await withTimeout(setDoc(doc(db, 'feedback', id), body));
}

// ── 내가 보낸 의견(12/23) ────────────────────────────────

/** 내가 보낸 의견 — 새 것부터. 색인 없이 되게 userId 로만 묻고 기기에서 정렬한다(규칙: 본인 것만 읽기) */
export async function listMyFeedback(max = 50): Promise<Feedback[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await withTimeout(getDocs(query(collection(db, 'feedback'), where('userId', '==', user.uid), qLimit(max))));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Feedback, 'id'>) }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** 내 의견 고치기 — 운영자가 확인하기 전(status 'new')에만(규칙도 같은 조건) */
export async function editMyFeedback(id: string, patch: { kind: FeedbackKind; text: string }): Promise<void> {
  await withTimeout(updateDoc(doc(db, 'feedback', id), {
    kind: patch.kind, text: patch.text.trim().slice(0, FEEDBACK_MAX_TEXT), editedAt: new Date().toISOString(),
  }));
}

// ── 관리자 ──────────────────────────────────────────────

/** 해지 이유(app/leave-why.tsx) — 회원마다 가장 나중에 보낸 것 하나. 대기자 현황이 그 사람 아래에 보인다 */
export async function listLeaveWhys(max = 300): Promise<Record<string, string>> {
  const snap = await withTimeout(getDocs(query(collection(db, 'feedback'), where('where', '==', LEAVE_WHERE), qLimit(max))), 15_000);
  const out: Record<string, { at: string; text: string }> = {};
  for (const d of snap.docs) {
    const f = d.data() as Omit<Feedback, 'id'>;
    if (!out[f.userId] || out[f.userId].at < f.createdAt) out[f.userId] = { at: f.createdAt, text: f.text };
  }
  return Object.fromEntries(Object.entries(out).map(([uid, v]) => [uid, v.text]));
}

export async function listFeedback(max = 200): Promise<Feedback[]> {
  const snap = await getDocs(query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), qLimit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Feedback, 'id'>) }));
}

export async function loadFeedbackPhotos(id: string): Promise<string[]> {
  const snap = await getDocs(query(collection(db, 'feedbackPhotos'), where('feedbackId', '==', id)));
  return snap.docs
    .map((d) => d.data() as { n: number; data: string })
    .sort((a, b) => a.n - b.n)
    .map((p) => p.data);
}

export async function updateFeedback(id: string, patch: { status?: FeedbackStatus; note?: string; reply?: string }): Promise<void> {
  const by = auth.currentUser?.email ?? '';
  const now = new Date().toISOString();
  await withTimeout(updateDoc(doc(db, 'feedback', id), {
    ...patch,
    ...(patch.note !== undefined ? { note: patch.note.slice(0, 1000) } : {}),
    ...(patch.reply !== undefined ? { reply: patch.reply.trim().slice(0, FEEDBACK_MAX_REPLY), repliedAt: now } : {}),
    updatedAt: now, updatedBy: by.slice(0, 120),
  }));
}
