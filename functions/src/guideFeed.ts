/**
 * 오늘의 가이드 자동 연동 — 규칙과 순서(순수 코드). 인스타 · 저장소에 실제로 닿는 쪽은 guideSync.ts.
 *
 * 인스타에 올린 릴스 중 캡션에 #밀터프가이드 가 있는 편만 앱 '오늘의 가이드'에 싣는다.
 *  · 넣는 기준(2026-11-28 대표): 우리가 만든 VO 운동 꿀팁 릴스만. 남의 음원 · 효과음이 섞인 편, 수면 · 보충제 · 다이어트 상식, 가많실은 아니다.
 *    기계가 판단할 수 없는 기준이라, 캡션을 쓰는 사람이 해시태그로 고른다.
 *  · 글은 캡션 그대로 쓴다. 자르기만 하고 지어내지 않는다.
 *  · 매번 최근 게시물에서 목록을 처음부터 다시 만든다 — 지운 게시물 · 해시태그를 뺀 게시물은 다음 번에 저절로 빠진다.
 *
 * 테스트: src/utils/__tests__/guideFeed1224.test.ts
 */

/** 이 해시태그가 캡션에 있는 릴스만 싣는다 */
export const MARK = '밀터프가이드';
/**
 * 연동이 생기기 전에 올린 편(릴스 코드) — 지난 캡션을 하나하나 고치지 않아도 되게 해시태그 없이 싣는다.
 * 2026-11-30 ~ 12-24 에 올린 릴스 28편에서 위 기준에 맞는 편만 골랐고, 음악 · 효과음은 편마다 제작 기록으로 확인했다.
 * 앞으로 올리는 편은 여기 적지 않고 캡션에 MARK 를 단다.
 */
export const PAST: readonly string[] = [
  'DhU5QQ6qAp9', // 12-24 로프 하나로 3부위
  'DhSReoWqfwB', // 12-23 손목 풀고 푸시업
  'DhQBU9oKoeu', // 12-22 멸치 팔
  'DhHUIjSBpQl', // 12-19 인클라인 컬 vs 프리처 컬
  'DhCudIXhzom', // 12-17 스미스 머신 무게
  'DhAIAbmgaYd', // 12-16 다이아몬드 푸시업 30일
  'Dg9jYIiBWl1', // 12-15 목 · 날개뼈 · 고양이 100개
  'Dg6-m_mBZRY', // 12-14 월요일 가슴날
  'Dg4S0crp7eC', // 12-13 같은 근육 매일
  'Dg1KC0FNRyr', // 12-12 벽에 다리 30일
  'Dgw34MziDjR', // 12-10 사이드 레터럴 레이즈
  'DgpJdhspAz6', // 12-07 불가리안 스플릿 스쿼트
  'Dgmdto6N_Du', // 12-06 의자 다리 버티기 30일
  'DgloJsooyF5', // 12-06 상완근
  'DghjUTSKXZ6', // 12-04 키와 스쿼트
  'DgZ8JAfhidh', // 12-01 페이스풀
  'DgZn2oONYNv', // 12-01 한쪽만 꽂은 레그프레스
  'DgW00LxguLj', // 11-30 후면 어깨
];
/** 토큰에 다른 계정이 섞여 있어도 이 계정만 읽는다 */
export const IG_USERNAME = 'militaryfriends_official';
/** 앱에 싣는 최대 편수(최신부터) — 표지를 한 화면에 다 그리므로 끝없이 늘리지 않는다 */
export const MAX_GUIDES = 30;

/** 저장 자리 — storage.rules 가 exercise/ 아래를 공개 읽기로 열어 두었다(앱 사본: src/utils/guideFeed.ts) */
export const FEED_PATH = 'exercise/guide/feed.json';
export const coverPath = (code: string): string => `exercise/guide/${code}.jpg`;

// ─── 인스타 읽기 ──────────────────────────────────────────────────────────

const API = 'https://graph.facebook.com/v27.0';
const FIELDS = 'id,caption,media_type,media_product_type,permalink,shortcode,thumbnail_url,timestamp';
const PAGE = 50;
/** 최근 300개까지 본다 — 이보다 오래된 편은 해시태그가 있어도 싣지 않는다 */
const PAGES = 6;

export interface IgMedia {
  id?: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  shortcode?: string;
  thumbnail_url?: string;
  timestamp?: string;
}

export class IgError extends Error {
  constructor(message: string, readonly code: number) {
    super(message);
  }
  /** 토큰이 죽었다(만료 · 앱 연결 해제 · 계정이 다른 포트폴리오로 이동) — 새 토큰이 들어올 때까지 되풀이해 부르지 않는다 */
  get tokenDead(): boolean {
    return this.code === 190;
  }
}

/** 인스타 오류 글에는 보낸 토큰이 그대로 섞여 올 수 있다 — 로그 · 문서에 남기기 전에 지운다 */
export const redact = (text: string, token: string): string =>
  (token ? text.split(token).join('***') : text).replace(/\b(?:EAA|IGA)[A-Za-z0-9_-]{8,}/g, '***');

interface Page<T> {
  data?: T[];
  paging?: { next?: string; cursors?: { after?: string } };
  error?: { message?: string; code?: number };
}

/**
 * 계정의 최근 게시물(최신 먼저). 한 장이라도 못 읽으면 던진다 — 반쪽 목록으로 앱에서 멀쩡한 편을 빼지 않게.
 * 토큰은 헤더로만 보낸다. 응답의 paging.next 주소에는 토큰이 들어 있을 수 있어 따라가지 않고 커서로 직접 묻는다.
 */
export async function readMedia(token: string, fetchFn: typeof fetch = fetch): Promise<IgMedia[]> {
  const get = async <T>(path: string, params: Record<string, string>): Promise<Page<T>> => {
    const res = await fetchFn(`${API}/${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as Page<T> | null;
    if (!res.ok || !body || body.error || !Array.isArray(body.data)) {
      throw new IgError(redact(`인스타 응답 ${res.status}: ${body?.error?.message ?? '내용 없음'}`, token), body?.error?.code ?? 0);
    }
    return body;
  };

  const accounts = await get<{ id?: string; username?: string }>('me/assigned_instagram_accounts', { fields: 'id,username' });
  const me = accounts.data!.find((a) => a.username === IG_USERNAME)?.id;
  if (!me) throw new IgError(`토큰에 @${IG_USERNAME} 계정이 없다 — 토큰을 만들 때 이 계정을 골랐는지 확인`, 0);

  const out: IgMedia[] = [];
  let after = '';
  for (let i = 0; i < PAGES; i++) {
    const page = await get<IgMedia>(`${me}/media`, { fields: FIELDS, limit: String(PAGE), ...(after ? { after } : {}) });
    out.push(...page.data!);
    after = (page.paging?.next && page.paging.cursors?.after) || '';
    if (!after) break;
  }
  return out;
}

// ─── 캡션 읽기 ────────────────────────────────────────────────────────────

const TAG = '#[\\p{L}\\p{N}_]+';
const HASHTAG = /#([\p{L}\p{N}_]+)/gu;
/** 표시 해시태그는 어디에 적어도 글에서 뺀다 */
const MARK_TAG = new RegExp(`#${MARK}(?![\\p{L}\\p{N}_])`, 'gu');
/** 해시태그만 있는 줄, 줄 끝에 둘 이상 이어 붙은 해시태그 — 글이 아니다. 문장 안의 하나('오늘은 #벤치프레스')는 # 만 떼고 살린다 */
const TAGS_ONLY = new RegExp(`^(?:${TAG}\\s*)+$`, 'u');
const TAGS_TAIL = new RegExp(`(?:\\s+${TAG}){2,}$`, 'u');
const HAS_WORD = /[\p{L}\p{N}]/u;
/** 목록 줄('1. 티바 로우' · '1 무릎 당기기' · '1주 차 — 3분' · '✔ 광배: …') — 한 줄 설명으로 쓰면 앞뒤가 없다 */
const LIST_LINE = /^(?:\d+[.)]|\d\s|\d+주(?:\s*차)?\s*[:\-–—]|[①-⑳✔✓✅☑▪▫■□●○•·▶►→\-–—*])\s*/u;
/** 첫 줄이 두 문장이면 첫 문장만 제목으로. '1.5배' · '1. 목 들기' · 'vs.' 는 문장 끝이 아니다 */
const FIRST_SENTENCE = /^(.{5,}?(?:[가-힣)%]\.|[?!…]))\s+(.+)$/u;

/** 캡션의 해시태그(# 없이) */
export const hashtagsOf = (caption: string): string[] =>
  [...caption.normalize('NFC').matchAll(HASHTAG)].map((m) => m[1]);

/** 제목 · 한 줄 — 캡션 첫 줄과 둘째 줄 그대로. 첫 줄이 두 문장이면 나눠 쓴다(카드 제목은 두세 줄이라 긴 첫 줄이 잘린다) */
export function titleOf(caption: string): { title: string; hook: string } {
  const lines = caption.normalize('NFC').split(/\r?\n/)
    .map((l) => l.replace(MARK_TAG, '').trim().replace(TAGS_ONLY, '').replace(TAGS_TAIL, '').replace(/#(?=[\p{L}\p{N}_])/gu, '').trim())
    .filter((l) => HAS_WORD.test(l));
  const first = lines[0] ?? '';
  const two = FIRST_SENTENCE.exec(first);
  if (two) {
    // 남은 것이 이모지뿐이면('… 몇 %일까요? 🏋️') 둘째 줄을 쓴다
    if (HAS_WORD.test(two[2])) return { title: two[1], hook: two[2] };
    return { title: two[1], hook: secondLine(lines) };
  }
  return { title: first, hook: secondLine(lines) };
}
const secondLine = (lines: string[]): string => (lines[1] && !LIST_LINE.test(lines[1]) ? lines[1] : '');

/**
 * 해시태그 → 부위. 앱이 '오늘 운동 부위'와 맞출 때 쓰는 말(src/data/guides.ts tags)과 같게 적는다.
 * 실제 캡션은 #가슴 보다 #가슴운동 · #하체루틴 처럼 쓴다. 종목 이름(#벤치프레스)은 부위로 치지 않는다 —
 * '벤치 100kg 상위 몇 %' 같은 상식 편이 가슴 날 추천으로 뜨지 않게.
 */
const PARTS: readonly (readonly [string, RegExp])[] = [
  ['가슴', /가슴|흉근/],
  ['등', /^등(?:$|운동|루틴|근육|두께|넓이|스트레칭)|광배|승모/],
  ['하체', /하체|허벅지|엉덩이|둔근|햄스트링|종아리/],
  ['어깨', /어깨|삼각근/],
  ['이두', /이두/],
  ['삼두', /삼두/],
  ['코어', /^코어|복근/],
  ['맨몸', /맨몸|홈트/],
  ['전신', /^전신/],
  ['스트레칭', /스트레칭|^(?:자세교정|거북목)/],
];

export function partsOf(hashtags: readonly string[]): string[] {
  const out = PARTS.filter(([, re]) => hashtags.some((h) => re.test(h))).map(([part]) => part);
  // '#팔운동'은 이두인지 삼두인지 모른다 — 둘 다 안 적혀 있을 때만 양쪽으로 본다
  if (!out.includes('이두') && !out.includes('삼두') && hashtags.some((h) => /^팔(?:운동|루틴)/.test(h))) out.push('이두', '삼두');
  return out.length ? out : ['상식'];
}

// ─── 고르기 ───────────────────────────────────────────────────────────────

export interface FeedItem {
  /** 릴스 코드 — instagram.com/reel/{ig} */
  ig: string;
  title: string;
  hook: string;
  tags: string[];
  /** 올린 시각(ISO, UTC) */
  at: string;
  /** 표지 버전 — 표지를 옮긴 시각(숫자 글자). 주소 뒤에 붙여 기기 캐시를 가른다 */
  cover: string;
}

export interface Feed {
  v: 1;
  updatedAt: string;
  items: FeedItem[];
  /** 지금 인스타에 있는 영상 게시물 — 앱에 묶인 편의 게시물이 지워졌는지 앱이 견준다. from 보다 오래된 편은 모른다 */
  posts: { from: string; codes: string[] };
}

export const codeOf = (m: IgMedia): string => {
  const code = m.shortcode || /\/(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/.exec(m.permalink ?? '')?.[1] || '';
  return /^[A-Za-z0-9_-]{5,40}$/.test(code) ? code : '';
};

const isoOf = (t?: string): string => {
  const ms = Date.parse(t ?? '');
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
};

/** 릴스인가 — media_product_type 이 안 오면 영상은 릴스로 본다(표시 해시태그를 사람이 달았으니 여기서 까다롭게 굴지 않는다) */
const isReel = (m: IgMedia): boolean => m.media_type === 'VIDEO' && (m.media_product_type ?? 'REELS') === 'REELS';

export type Candidate = Omit<FeedItem, 'cover'> & { thumb: string };

/** 실을 편 — 최신 먼저, 같은 코드는 한 번만 */
export function selectGuides(media: readonly IgMedia[]): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const m of media) {
    const ig = codeOf(m);
    const at = isoOf(m.timestamp);
    if (!ig || !at || seen.has(ig) || !isReel(m)) continue;
    const caption = m.caption ?? '';
    const tags = hashtagsOf(caption);
    if (!tags.includes(MARK) && !PAST.includes(ig)) continue;
    const { title, hook } = titleOf(caption);
    if (!title) continue;
    seen.add(ig);
    out.push({ ig, title, hook, tags: partsOf(tags), at, thumb: m.thumbnail_url ?? '' });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_GUIDES);
}

/** from 은 맨 마지막에 읽은 게시물의 시각이다. 가장 이른 시각으로 잡으면, 옛 게시물을 위에 고정해 둔 것만으로 안 읽은 기간까지 읽은 셈이 된다 */
export function postsOf(media: readonly IgMedia[]): Feed['posts'] {
  const times = media.map((m) => isoOf(m.timestamp)).filter(Boolean);
  return { from: times[times.length - 1] ?? '', codes: media.filter((m) => m.media_type === 'VIDEO').map(codeOf).filter(Boolean) };
}

// ─── 한 번 돌기 ───────────────────────────────────────────────────────────

/** 바깥(인스타 · 저장소)에 닿는 일 — 테스트에서는 가짜를 넣는다 */
export interface SyncIo {
  media(): Promise<IgMedia[]>;
  /** 지난번에 쓴 목록. 아직 없으면 null, 못 읽었으면 던진다 */
  readFeed(): Promise<Feed | null>;
  writeFeed(feed: Feed): Promise<void>;
  saveCover(code: string, url: string): Promise<void>;
  dropCover(code: string): Promise<void>;
  now(): Date;
}

export interface SyncResult {
  changed: boolean;
  /** 읽은 게시물 수 */
  posts: number;
  /** 목록에 실은 편수 */
  guides: number;
  /** 표지를 아직 못 옮겨 다음 번으로 미룬 편 */
  waiting: string[];
  /** 이번에 목록에서 빠진 편 */
  removed: string[];
}

export async function runSync(io: SyncIo): Promise<SyncResult> {
  const media = await io.media();
  // 이미 릴스가 올라가 있는 계정이다. 게시물이나 캡션이 하나도 안 오면 권한 · 응답 문제다 — 앱 목록을 비우지 않고 멈춘다
  if (!media.length) throw new Error('게시물이 하나도 오지 않았다 — 목록은 그대로 둔다');
  if (!media.some((m) => m.caption)) throw new Error('캡션이 하나도 오지 않았다 — 토큰 권한(instagram_basic) 확인, 목록은 그대로 둔다');

  const prev = await io.readFeed();
  const covers = new Map((prev?.items ?? []).map((i) => [i.ig, i.cover]));
  const items: FeedItem[] = [];
  const waiting: string[] = [];
  for (const { thumb, ...g } of selectGuides(media)) {
    let cover = covers.get(g.ig);
    if (!cover) {
      // 인스타 그림 주소는 만료되므로 그림을 우리 저장소로 한 번 옮긴다. 표지 없이는 싣지 않는다
      try {
        if (!thumb) throw new Error('표지 주소 없음');
        await io.saveCover(g.ig, thumb);
        cover = String(io.now().getTime());
      } catch {
        waiting.push(g.ig);
        continue;
      }
    }
    items.push({ ...g, cover });
  }

  const posts = postsOf(media);
  const changed = !prev || JSON.stringify([prev.items, prev.posts]) !== JSON.stringify([items, posts]);
  if (changed) await io.writeFeed({ v: 1, updatedAt: io.now().toISOString(), items, posts });

  // 목록을 먼저 바꾼 뒤에 빠진 편의 표지를 지운다(순서가 바뀌면 잠깐 표지 없는 편이 보인다). 못 지워도 목록은 맞다
  const live = new Set(items.map((i) => i.ig));
  const removed = [...covers.keys()].filter((code) => !live.has(code));
  for (const code of removed) await io.dropCover(code).catch(() => {});
  return { changed, posts: media.length, guides: items.length, waiting, removed };
}
