/**
 * 오늘의 팁 자동 연동 — 규칙과 순서(순수 코드). 인스타 · 저장소에 실제로 닿는 쪽은 guideSync.ts.
 *
 * 인스타에 올린 릴스는 따로 표시하지 않아도 앱 '오늘의 팁'에 실린다(2026-12-24 대표 "굳이 해시태그 안붙여도").
 *  · 여기서는 실을 편과 글만 정한다. 누구에게 언제 보일지는 앱이 그 사람의 오늘 운동을 보고 고른다(src/utils/guidePick.ts).
 *  · 저절로 빠지는 편은 whyNot 에 있다(광고 · 가많실 · 앱 홍보 · 남의 음원). 그 밖에 빼거나 넣고 싶은 편은 Firestore serverConfig/guideSync 의 skip · add 에 코드를 적는다.
 *  · 글은 캡션 그대로 쓴다. 자르기만 하고 지어내지 않는다.
 *  · 매번 최근 게시물에서 목록을 처음부터 다시 만든다 — 지운 게시물은 다음 번에 저절로 빠진다.
 *
 * 테스트: src/utils/__tests__/guideFeed1224.test.ts
 */

/** 이때부터 올린 릴스는 저절로 싣는다. 그 전 편은 PAST 에 적은 것만 */
export const SINCE = '2026-12-24T10:00:00.000Z';
/**
 * 연동이 생기기 전에 올린 편 중 싣는 것(릴스 코드) — 우리가 만든 VO 릴스만(2026-11-28 대표: 가많실 · 남의 음원 · 효과음이 섞인 편은 뺀다).
 * 소리는 편마다 제작 기록 · 게시한 파일로 확인했다. 앞으로 올리는 편은 여기 적지 않는다.
 */
export const PAST: readonly string[] = [
  // 운동 편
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
  // 정보 편(2026-12-24 대표 "크레아틴 먹으면 어떻게 될까 같은 정보형") — 오늘 운동에 맞는 편이 없을 때 보인다. 하는 다리 · 종아리 쥐 · 다리 떨기는 하체 날에도 보인다
  'DhNGyuthPLA', // 12-21 벤치 100kg 상위 몇 %
  'DhFZCcehneo', // 12-18 마른 비만
  'Dg1lOM5ghYt', // 12-12 하는 다리와 안 하는 다리
  'DgzWITyxKwT', // 12-11 찬물 vs 뜨거운 물
  'Dgw_bF5CghI', // 12-10 마른 사람 음식 4가지
  'Dgrhs2zMXbD', // 12-08 클라이머 vs 체조 vs 보디빌더
  'DgjPEN1pkeU', // 12-05 담배 피우며 운동 vs 안 피우고 운동 안 함
  'DgcPHdBOwcx', // 12-02 새벽 종아리 쥐
  'DgPUrHgqNOj', // 11-27 다리 떨기
  'DgMzy90KYvZ', // 11-26 지방 빼는 상식 4개
  'Df1p3rYKyq6', // 11-17 크레아틴 — 레퍼런스 효과음이 섞였지만 대표가 직접 고른 편
];
/** 토큰에 다른 계정이 섞여 있어도 이 계정만 읽는다 */
export const IG_USERNAME = 'militaryfriends_official';

/** 저장 자리 — storage.rules 가 exercise/ 아래를 공개 읽기로 열어 두었다(앱 사본: src/utils/guideFeed.ts) */
export const FEED_PATH = 'exercise/guide/feed.json';
export const coverPath = (code: string): string => `exercise/guide/${code}.jpg`;

// ─── 인스타 읽기 ──────────────────────────────────────────────────────────

const API = 'https://graph.facebook.com/v27.0';
const FIELDS = 'id,caption,media_type,media_product_type,media_url,permalink,shortcode,thumbnail_url,timestamp';
const PAGE = 50;
/** 최근 300개까지 본다 — 이보다 오래된 편은 목록에서 저절로 빠진다 */
const PAGES = 6;

export interface IgMedia {
  id?: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  /** 영상 주소 — 남의 음원 · 인스타 음악이 든 영상에는 안 온다(메타 문서, 2026-07-30 부터) */
  media_url?: string;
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
  /**
   * 토큰은 살아 있는데 메타가 그 토큰을 만든 앱을 막았다('API access blocked.', 2026-12-30 저녁부터).
   * 메타 개발자 화면에서 제한을 풀거나 새 앱으로 토큰을 다시 만들어야 풀린다 — 막힌 앱으로 10분마다 두드리지 않는다.
   */
  get appBlocked(): boolean {
    return this.code === 200 && /access blocked/i.test(this.message);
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
    .map((l) => l.trim().replace(TAGS_ONLY, '').replace(TAGS_TAIL, '').replace(/#(?=[\p{L}\p{N}_])/gu, '').trim())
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
 * 해시태그 → 부위. 앱이 오늘 운동 부위와 맞출 때 쓰는 말(src/data/guides.ts tags)과 같게 적는다.
 * 실제 캡션은 #가슴 보다 #가슴운동 · #하체루틴 처럼 쓴다. 종목 이름(#벤치프레스)은 부위로 치지 않는다 — 종목은 keysOf 로 따로 맞춘다.
 * '#홈트'는 맨몸이 아니다 — 덤벨 편(12/06 상완근)에도 붙었다.
 */
const PARTS: readonly (readonly [string, RegExp])[] = [
  ['가슴', /가슴|흉근/],
  ['등', /^등(?:$|운동|루틴|근육|두께|넓이|스트레칭)|광배|승모/],
  ['하체', /하체|허벅지|엉덩이|둔근|햄스트링|종아리|정강이/],
  ['어깨', /어깨(?!너비)|삼각근/],
  // 전완 종목(리버스컬)은 앱 운동 목록에서 이두 쪽, 당기는 날이다(src/data/exercises.ts)
  ['이두', /이두|전완/],
  ['삼두', /삼두/],
  ['코어', /^코어|복근/],
  ['맨몸', /맨몸/],
  ['전신', /^전신/],
  ['스트레칭', /스트레칭|^(?:자세교정|거북목)/],
];

/** 해시태그가 없거나 어느 편에나 붙는 말뿐이면 제목에서도 찾는다(제목에 나온 종목은 앱이 알아본다 — src/utils/guidePick.ts) */
export function partsOf(hashtags: readonly string[], title = ''): string[] {
  const words = hashtags.every((h) => COMMON.test(h)) ? [...hashtags, title.replace(/\s/g, '')] : hashtags;
  const out = PARTS.filter(([, re]) => words.some((h) => re.test(h))).map(([part]) => part);
  // '#팔운동'은 이두인지 삼두인지 모른다 — 둘 다 안 적혀 있을 때만 양쪽으로 본다
  if (!out.includes('이두') && !out.includes('삼두') && words.some((h) => /^팔(?:운동|루틴)/.test(h))) out.push('이두', '삼두');
  // 위아래를 다 적은 편('같은 근육 매일')은 한 부위 이야기가 아니다
  const both = out.includes('하체') && out.some((p) => UPPER.includes(p));
  const parts = both ? out.filter((p) => p !== '하체' && !UPPER.includes(p)) : out;
  return parts.length ? parts : ['상식'];
}
const UPPER = ['가슴', '등', '어깨', '이두', '삼두'];

/** 계정 · 앱 이름과 어느 편에나 붙는 말 — 앞의 세 자리를 차지하지 않게 먼저 뺀다('#밀리터리프레스'는 종목이다) */
const COMMON = /^(?:밀리터리(?:프렌즈|트래커)|밀터프|헬스|헬린|운동|근력운동|웨이트|맨몸운동|홈트|오운완|건강|\d+일)/;
/** 여러 종목에 두루 들어가는 말 — 어느 종목 이야기인지 가리키지 못한다. 클라이머(암벽 타는 사람)는 '마운틴클라이머'에 걸린다 */
const VAGUE = /^(?:덤벨|바벨|케이블|머신|밴드|맨몸|프레스|레이즈|플라이|로우|컬|인클라인|디클라인|그립|푸시|레그|힙|클라이머)$/;

/**
 * 무엇에 관한 편인지 — 앱이 오늘 종목 이름과 맞춰 본다('벤치프레스' ↔ '인클라인 벤치프레스').
 * 캡션에는 중요한 말부터 적으므로 앞의 세 개만 본다. 뒤쪽은 묻어 가는 말이 많다(클라이머 대결 편의 다섯 번째 '#벤치프레스').
 */
export const keysOf = (hashtags: readonly string[]): string[] =>
  hashtags.filter((h) => !COMMON.test(h)).slice(0, 3).filter((h) => h.length > 1 && !VAGUE.test(h));

// ─── 고르기 ───────────────────────────────────────────────────────────────

export interface FeedItem {
  /** 릴스 코드 — instagram.com/reel/{ig} */
  ig: string;
  title: string;
  hook: string;
  /** 부위(partsOf) */
  tags: string[];
  /** 무엇에 관한 편인지(keysOf) */
  keys: string[];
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

/** 릴스인가 — media_product_type 이 안 오면 영상은 릴스로 본다 */
const isReel = (m: IgMedia): boolean => m.media_type === 'VIDEO' && (m.media_product_type ?? 'REELS') === 'REELS';

/** 돈 · 물건을 받은 글에 붙는 표시 */
const AD = /#광고|[[(]\s*광고\s*[\])]|^\s*광고\s*[|ㅣ/:·\-–—]|유료\s?광고|협찬|#공구|(?:제품|상품|원고료|수수료)\S{0,3}\s*(?:무상으로\s*)?제공(?!하|되|합|됩)|파트너스|#(?:ad|sponsored)\b/im;
/** '#광고아님' · '협찬 아니고'는 그 표시가 아니다 */
const NOT_AD = /(?:광고|협찬)(?:이|가|은|는)?\s*(?:아님|아니|아닙|없)/g;
/** Twice 영상을 이어 붙인 시리즈 — 게시한 캡션이 늘 '헬스장에서 가장 많이 하는 실수들 입니다' 였다. 새 편의 '가장 많이 하는 실수, 팔꿈치예요'는 다르다 */
const MISTAKES = /가많실|많이\s*하는\s*실수들?\s*입니다/;
/** 제목 · 한 줄이 앱 이야기인 편 — 이미 앱을 쓰는 사람에게 앱 광고를 띄우지 않는다. 본문 끝의 출시 안내는 어느 편에나 있어 보지 않는다 */
const APP = /(?:^|[^가-힣])앱(?!도미널)|어플|밀리터리\s?트래커/;

/** 연동 뒤에 올린 릴스를 싣지 않는 까닭(실으면 빈 글자). noUrl = 다른 영상에는 오는 영상 주소가 이 편에만 없다 */
function whyNot(caption: string, title: string, hook: string, noUrl: boolean): string {
  if (!title) return '글 없음';
  if (AD.test(caption.replace(NOT_AD, ''))) return '광고';
  if (MISTAKES.test(caption)) return '가많실';
  if (APP.test(title) || APP.test(hook)) return '앱 홍보';
  if (noUrl) return '남의 음원';
  return '';
}

export type Candidate = Omit<FeedItem, 'cover'> & { thumb: string };

/**
 * 실을 편(최신 먼저, 같은 코드는 한 번만)과, 연동 뒤에 올렸는데 싣지 않은 편 — "왜 안 떠?"에 답할 수 있게 까닭을 남긴다.
 * skip = 빼기로 한 편, add = 넣기로 한 편(연동 전에 올렸거나 위 규칙에 걸린 편). 둘 다 적혀 있으면 뺀다.
 */
export function selectGuides(
  media: readonly IgMedia[], skip: readonly string[] = [], add: readonly string[] = [],
): { guides: Candidate[]; left: string[] } {
  // 토큰 권한에 따라 영상 주소가 하나도 안 올 수도 있다 — 그때는 음원으로 가르지 않는다
  const urls = media.some((m) => m.media_type === 'VIDEO' && m.media_url);
  const seen = new Set<string>();
  const guides: Candidate[] = [];
  const left: string[] = [];
  for (const m of media) {
    const ig = codeOf(m);
    const at = isoOf(m.timestamp);
    const chosen = PAST.includes(ig) || add.includes(ig);
    if (!ig || !at || seen.has(ig) || !isReel(m) || (at < SINCE && !chosen)) continue;
    seen.add(ig);
    const caption = m.caption ?? '';
    const { title, hook } = titleOf(caption);
    const why = skip.includes(ig) ? 'skip' : chosen && title ? '' : whyNot(caption, title, hook, urls && !m.media_url);
    if (why) {
      left.push(`${ig} ${why}`);
      continue;
    }
    const hashtags = hashtagsOf(caption);
    guides.push({ ig, title, hook, tags: partsOf(hashtags, title), keys: keysOf(hashtags), at, thumb: m.thumbnail_url ?? '' });
  }
  return { guides: guides.sort((a, b) => b.at.localeCompare(a.at)), left };
}

/**
 * from 은 맨 마지막에 읽은 게시물의 시각이다. 가장 이른 시각으로 잡으면, 옛 게시물을 위에 고정해 둔 것만으로 안 읽은 기간까지 읽은 셈이 된다.
 * skip 한 편은 여기서도 뺀다 — 앱에 묶인 편도 지워진 게시물처럼 앱에서 빠진다.
 */
export function postsOf(media: readonly IgMedia[], skip: readonly string[] = []): Feed['posts'] {
  const times = media.map((m) => isoOf(m.timestamp)).filter(Boolean);
  const codes = media.filter((m) => m.media_type === 'VIDEO').map(codeOf).filter((c) => c && !skip.includes(c));
  return { from: times[times.length - 1] ?? '', codes };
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
  /** 싣지 않은 편과 까닭 */
  left: string[];
  /** 이번에 목록에서 빠진 편 */
  removed: string[];
}

/** skip = 빼기로 한 편, add = 넣기로 한 편(릴스 코드) */
export async function runSync(io: SyncIo, skip: readonly string[] = [], add: readonly string[] = []): Promise<SyncResult> {
  const media = await io.media();
  // 이미 릴스가 올라가 있는 계정이다. 게시물이나 캡션이 하나도 안 오면 권한 · 응답 문제다 — 앱 목록을 비우지 않고 멈춘다
  if (!media.length) throw new Error('게시물이 하나도 오지 않았다 — 목록은 그대로 둔다');
  if (!media.some((m) => m.caption)) throw new Error('캡션이 하나도 오지 않았다 — 토큰 권한(instagram_basic) 확인, 목록은 그대로 둔다');

  const prev = await io.readFeed();
  const covers = new Map((prev?.items ?? []).map((i) => [i.ig, i.cover]));
  const items: FeedItem[] = [];
  const waiting: string[] = [];
  const { guides, left } = selectGuides(media, skip, add);
  for (const { thumb, ...g } of guides) {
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

  const posts = postsOf(media, skip);
  const changed = !prev || JSON.stringify([prev.items, prev.posts]) !== JSON.stringify([items, posts]);
  if (changed) await io.writeFeed({ v: 1, updatedAt: io.now().toISOString(), items, posts });

  // 목록을 먼저 바꾼 뒤에 빠진 편의 표지를 지운다(순서가 바뀌면 잠깐 표지 없는 편이 보인다). 못 지워도 목록은 맞다
  const live = new Set(items.map((i) => i.ig));
  const removed = [...covers.keys()].filter((code) => !live.has(code));
  for (const code of removed) await io.dropCover(code).catch(() => {});
  return { changed, posts: media.length, guides: items.length, waiting, left, removed };
}
