/**
 * 관리자 › 대기자 현황(2027-01-01) — 서버 subGrant({ waitlistTrack: true }) 를 부른다.
 * 모양 · 단계의 뜻은 functions/src/waitlistTrackPure.ts 와 같게(시험 waitTrack0101.test.ts 가 단계 이름을 맞춰 본다).
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

export const TRACK_STAGES = ['before', 'ready', 'free', 'stopping', 'paying', 'issue', 'ended', 'given'] as const;
export type TrackStage = (typeof TRACK_STAGES)[number];

export interface TrackPerson {
  uid: string; name: string | null; email: string | null; stage: TrackStage;
  joinedAt: string | null; cardAt: string | null; days: number;
  store: 'ios' | 'android' | null; until: string | null; using?: boolean;
}
export interface TrackTotals { applied: number; joined: number; card: number; paying: number }
export interface Track { at: string; total: TrackTotals; m3: TrackTotals; m1: TrackTotals; left: number; people: TrackPerson[];
  /** 이벤트 코드를 쓴 사람: 새로 시작 · 1개월 더하기 · 그중 이미 더한 사람 */
  event?: { start: number; add: number; done: number } | null }

export async function loadWaitlistTrack(): Promise<Track> {
  const call = httpsCallable(functions, 'subGrant', { timeout: 40_000 });
  const d = (await call({ waitlistTrack: true })).data as Partial<Track> | null;
  if (!d?.total || !Array.isArray(d.people)) throw new Error('waitlistTrack: bad response');
  return d as Track;
}
