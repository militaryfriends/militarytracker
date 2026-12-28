/**
 * 내 변화 프로젝트 · 몸 계산을 서버와 맞출 때 어느 답을 쓰나(12/28). 읽기와 쓰기는 부르는 쪽(services/session.ts syncBody)이 준다.
 * 켜 둔 앱도 다른 기기의 체크인을 받게 되면서 읽는 일이 잦아졌다 — 늦게 온 옛 답이 방금 한 일을 지우지 않게 여기서 지킨다.
 *  · 읽는 사이 이 기기에서 프로젝트가 바뀌었으면(체크인 · 새 프로젝트) 아무것도 얹지 않는다. 다음에 다시 맞춘다
 *  · 이 기기의 몸 계산이 서버 것보다 새것이면 그대로 둔다
 *  · 로그아웃 · 계정 바뀜이면 아무것도 얹지 않는다
 */
import type { BodyAnalysis, BodyProject, Checkin } from '../types';

export interface BodyDoor {
  /** 읽기 시작한 그 계정으로 계속 쓰고 있나 */
  live: () => boolean;
  /** 지금 기기에 있는 것 */
  now: () => { project: BodyProject | null; analysis: BodyAnalysis | null };
  project: () => Promise<BodyProject | null>;
  analysis: () => Promise<BodyAnalysis | null>;
  checkins: (projectId: string) => Promise<Checkin[]>;
  /** 얹기 — analysis · checkins 는 있을 때만 */
  put: (x: { project: BodyProject | null; analysis?: BodyAnalysis; checkins?: Checkin[] }) => void;
}

/** 같은 프로젝트의 같은 모습인가 — 다른 기기에서 체크인했으면 마지막 체크인 · 기간이 다르다(12/21 내 몸 검수 S2-5) */
const same = (a: BodyProject | null, b: BodyProject | null): boolean =>
  (['id', 'status', 'lastCheckinId', 'months'] as const).every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));

/**
 * full 이 아니면 프로젝트만 먼저 읽고(최대 3건), 다를 때만 몸 계산 · 체크인까지 읽는다.
 * 다 맞췄으면 true — 얹지 않았거나 체크인을 못 읽었으면 false(다음에 다시).
 */
export async function pullBody(d: BodyDoor, full: boolean): Promise<boolean> {
  const mine = d.now().project;
  const still = () => d.live() && d.now().project === mine;
  const [p, early] = full ? await Promise.all([d.project(), d.analysis()]) : [await d.project(), null];
  if (!still()) return false;
  if (!full && same(p, mine)) return true;
  // 프로젝트가 바뀌었으면 그 프로젝트를 만든 계산도 옛것이다
  const [a, cs] = await Promise.all([
    full ? early : d.analysis(),
    // 전부 맞출 때는 체크인만 못 읽어도 프로젝트는 보여 준다. 아닐 때는 여기서 그만둔다 — 프로젝트만 얹으면 다음에는 같다고 보고 체크인을 안 읽는다
    p ? (full ? d.checkins(p.id).catch(() => null) : d.checkins(p.id)) : [],
  ]);
  if (!still()) return false;
  const old = d.now().analysis;
  d.put({
    project: p,
    ...(a && !(old && old.createdAt > a.createdAt) ? { analysis: a } : {}),
    ...(p && cs ? { checkins: cs } : {}),
  });
  return !!cs;
}
