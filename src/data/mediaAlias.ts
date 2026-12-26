/**
 * 영상을 같이 쓰는 종목(12/23) — 영상이 아직 없는 종목이 비슷한 종목의 영상 · 포스터를 빌려 쓴다.
 * 무릎 푸시업 → 푸시업(자세 안내 글이 '무릎을 바닥에 대고'를 말한다). 제 영상이 올라오면 이 줄을 지운다.
 * (React Native 를 끌어오지 않는 파일 — 플래너 · 테스트가 같이 쓴다)
 */
import { EX, STILLS, type Exercise } from './exercises';

export const MEDIA_ALIAS: Record<string, string> = { kneepushup: 'pushup' };
export const mediaIdOf = (id: string): string => MEDIA_ALIAS[id] ?? id;

/**
 * 목록에서 영상이 있는 종목만(12/26) — 사진만 먼저 올린 종목('영상 준비 중입니다')이 생기면
 * 목록에 이름이 있다는 것만으로는 영상 있는 종목이 아니다.
 */
export const videoIdsOf = (items: Record<string, { video?: string } | undefined>): Set<string> =>
  new Set(Object.keys(items).filter((id) => !!items[id]?.video));

/**
 * 사람이 고르는 목록(12/26) — 영상이 있는 종목 뒤에, 버킷에 사진이 올라온 STILLS 를 붙인다.
 * 하나도 없으면 EX 그대로 — 사진을 올리기 전에는 이 코드가 나가도 아무것도 바뀌지 않는다.
 */
export const withStills = (items: Record<string, { video?: string; poster?: string } | undefined>): readonly Exercise[] => {
  const shown = STILLS.filter((e) => items[e.id]?.video || items[e.id]?.poster);
  return shown.length ? [...EX, ...shown] : EX;
};
