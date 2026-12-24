/**
 * 오늘의 팁 자동 연동 — 앱 쪽 규칙(순수 코드): 서버가 저장한 목록을 읽어 앱에 묶인 편과 합친다.
 * 무엇을 싣는지는 서버가 정한다(functions/src/guideFeed.ts). 내려받기 · 기기 저장은 src/stores/guideFeedStore.ts.
 */

/** 옛 GCS 버킷의 exercise/ 아래 — 이미 공개 읽기라 규칙을 바꾸지 않고 쓴다(서버 FEED_PATH · coverPath 와 같은 자리) */
const BUCKET = 'https://firebasestorage.googleapis.com/v0/b/military-tracker-96bdd/o/';
const fileUrl = (path: string): string => `${BUCKET}${encodeURIComponent(path)}?alt=media`;

export const GUIDE_FEED_URL = fileUrl('exercise/guide/feed.json');
export const guideCoverUrl = (g: Pick<FeedGuide, 'ig' | 'cover'>): string =>
  `${fileUrl(`exercise/guide/${g.ig}.jpg`)}&v=${g.cover}`;

export interface FeedGuide {
  /** 릴스 코드 */
  ig: string;
  title: string;
  hook: string;
  tags: string[];
  /** 오늘 종목 이름과 맞출 말 */
  keys: string[];
  /** 올린 시각(ISO) */
  at: string;
  /** 표지 버전(숫자 글자) */
  cover: string;
}

export interface GuideFeed {
  v: 1;
  updatedAt: string;
  /** 최신 먼저 */
  items: FeedGuide[];
  /** 지금 인스타에 있는 영상 게시물. from 보다 오래된 게시물은 서버가 안 봤다 */
  posts: { from: string; codes: string[] };
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);
const isDate = (v: unknown): v is string => isStr(v) && Number.isFinite(Date.parse(v));

/** 받은 값이 깨져 있어도 화면이 죽지 않게 — 목록 모양이 아니면 null, 이상한 편은 그 편만 버린다 */
export function parseGuideFeed(raw: unknown): GuideFeed | null {
  const d = raw as Partial<GuideFeed> | null;
  if (!d || typeof d !== 'object' || d.v !== 1 || !isStr(d.updatedAt) || !Array.isArray(d.items)) return null;
  const items: FeedGuide[] = [];
  for (const x of d.items as (Partial<FeedGuide> | null)[]) {
    if (!x || !isStr(x.ig) || !/^[A-Za-z0-9_-]{5,40}$/.test(x.ig) || !isStr(x.title) || !x.title || !isDate(x.at)) continue;
    if (!isStr(x.cover) || !/^\d{1,24}$/.test(x.cover) || items.some((i) => i.ig === x.ig)) continue;
    items.push({
      ig: x.ig, title: x.title, hook: isStr(x.hook) ? x.hook : '', at: x.at, cover: x.cover,
      tags: strings(x.tags), keys: strings(x.keys),
    });
  }
  const p = d.posts;
  const posts = p && isDate(p.from) && Array.isArray(p.codes) ? { from: p.from, codes: p.codes.filter(isStr) } : { from: '', codes: [] };
  return { v: 1, updatedAt: d.updatedAt, items, posts };
}

const DAY = 86_400_000;

/**
 * 묶인 편 + 서버 목록 → 보여 줄 목록(최신 먼저, 같은 릴스는 한 번만).
 *  · 둘 다 있으면 묶인 편을 쓴다 — 표지가 앱에 있어 오프라인에서도 보이고 길이도 안다.
 *  · 묶인 편의 게시물이 인스타에서 지워졌으면 뺀다(남겨 두면 인스타 앱이 엉뚱한 릴스를 띄운다 — 12/20 'tri-oh').
 *    서버가 훑은 기간 안의 편만 판단한다. at 은 날짜뿐이라 하루 여유를 둔다.
 */
export function mergeGuides<G extends { ig: string; at: string }>(
  bundled: readonly G[], feed: GuideFeed | null, make: (item: FeedGuide) => G,
): G[] {
  const deleted = (g: G) => !!feed && Date.parse(g.at) - DAY > Date.parse(feed.posts.from) && !feed.posts.codes.includes(g.ig);
  const kept = bundled.filter((g) => !deleted(g));
  const added = (feed?.items ?? []).filter((i) => !bundled.some((g) => g.ig === i.ig)).map(make);
  return [...kept, ...added].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
