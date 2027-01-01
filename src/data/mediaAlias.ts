/**
 * 영상을 같이 쓰는 종목(12/23) — 영상이 아직 없는 종목이 비슷한 종목의 영상 · 포스터를 빌려 쓴다.
 * 무릎 푸시업 → 푸시업(자세 안내 글이 '무릎을 바닥에 대고'를 말한다). 제 영상이 올라오면 이 줄을 지운다.
 * (React Native 를 끌어오지 않는 파일 — 플래너 · 테스트가 같이 쓴다)
 */
import { ALL_EX, type Exercise } from './exercises';

export const MEDIA_ALIAS: Record<string, string> = { kneepushup: 'pushup' };
/** 빌려 쓴 영상과 다른 점 한 줄 */
const ALIAS_NOTE: Record<string, string> = { kneepushup: '영상과 달리 무릎은 바닥에' };
export const aliasNote = (id: string, items: Record<string, { video?: string } | undefined>): string | null =>
  (MEDIA_ALIAS[id] && !items[id]?.video ? ALIAS_NOTE[id] ?? null : null);
export const mediaIdOf = (id: string): string => MEDIA_ALIAS[id] ?? id;

/**
 * 목록에서 영상이 있는 종목만(12/26) — 사진만 먼저 올린 종목('영상 준비 중입니다')이 생기면
 * 목록에 이름이 있다는 것만으로는 영상 있는 종목이 아니다.
 */
export const videoIdsOf = (items: Record<string, { video?: string } | undefined>): Set<string> =>
  new Set(Object.keys(items).filter((id) => !!items[id]?.video));

type MediaItems = Record<string, { video?: string; poster?: string } | undefined>;
/** 무엇이 있나 — 0 영상 · 1 사진만 · 2 둘 다 없음(글로 안내) */
export const mediaRank = (items: MediaItems, id: string): 0 | 1 | 2 => {
  const m = items[mediaIdOf(id)];
  return m?.video ? 0 : m?.poster ? 1 : 2;
};

/**
 * 사람이 고르는 목록 — 영상 있는 종목이 먼저, 그다음 사진만.
 * 영상도 사진도 없는 종목은 숨긴다(12/30 대표: "사진이 없으면 글설명도 숨김처리"). 버킷에 사진이 올라오면 앱을 고치지 않아도 그 종목만 다시 나온다.
 * 이미 루틴이나 기록에 있는 것은 지우지 않는다 : 이름 · 기록 · 상세는 exById 로 그대로 열린다.
 * 앱이 스스로 고르는 자리(자동 루틴 · AI 루틴 · 코치)는 이것이 아니라 영상이 있는 종목(exercises.ts autoEx)만 본다.
 */
export const pickList = (items: MediaItems): readonly Exercise[] => byMedia(items, ALL_EX.filter((e) => mediaRank(items, e.id) < 2));
/** 받은 순서를 지키면서 영상 → 사진 → 글 차례로 */
export const byMedia = (items: MediaItems, list: readonly Exercise[]): Exercise[] =>
  ([0, 1, 2] as const).flatMap((r) => list.filter((e) => mediaRank(items, e.id) === r));
