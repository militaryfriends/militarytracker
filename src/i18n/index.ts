/**
 * 다국어(2026-12-05) — 한국어 · 영어. 대상: 한국에 사는 영어 사용자(음식 · 기구 · 단위는 그대로, 글자만 바꾼다).
 * 중국어 간체(2026-12-23) — zh 사전(src/i18n/zh) · ZH_PATTERNS. 일본어와 같은 규칙(단복수 없음, 한국 전용 메뉴 추천 없음).
 * 일본어(2026-12-09) — ja 사전(src/i18n/ja) · JA_PATTERNS. 한국 편의점 · 한국 전용 메뉴 추천은 한국어에서만(isKoreaMarket) — 일본어 · 영어는 어디서나 구하는 음식.
 *
 * 원리 — 한국어 문장이 열쇠다(gettext 방식).
 *  · 화면 글자는 전부 `src/components/Text` 를 지난다 → Text 가 글자가 통째로 사전에 있으면 그 언어로 바꿔 그린다.
 *    그래서 `<Text>다시 시도</Text>` · `title="설정"`(결국 Text 로 그려짐) · 알림 창 글자는 코드를 안 고쳐도 바뀐다.
 *  · 값이 끼는 문장은 `t('하루 {kcal}kcal', { kcal })` — 사전에도 '{kcal}' 자리를 그대로 둔다.
 *  · Text 를 안 지나는 글자(입력칸 placeholder · accessibilityLabel · 네이티브 Alert · 공유 글)는 `t()` 로 감싼다.
 *  · 사전에 없으면 한국어 그대로 보인다(빈칸 · 열쇠 이름이 보이지 않게). 빠진 것은 `npm run i18n:check` 가 찾는다.
 *  · 한국어 문장을 고치면 영어 사전의 열쇠도 같이 고친다(안 고치면 그 자리만 한국어로 돌아간다 — 검사가 잡는다).
 *
 * 언어 정하기: 사용자가 고른 값(기기 저장) → 기기 언어(ko 로 시작하면 한국어, ja 면 일본어, 아니면 영어).
 * 언어를 바꾸면 루트가 화면을 다시 만들고(지금 화면으로 돌아온다) — app/_layout.tsx.
 * 서버(AI)에는 요청마다 `lang` 을 실어 보낸다(프로필에 저장하지 않는다 — 규칙 변경 없음).
 */
import { create } from 'zustand';
// react-native · AsyncStorage 는 맨 위에서 가져오지 않는다 — 엔진 · 유틸 단위 테스트(node)가 이 파일을 거쳐 간다
type Storage = { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
const storage = (): Storage | null => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@react-native-async-storage/async-storage') as { default: Storage }).default;
  } catch {
    return null;
  }
};
const isWeb = () => typeof document !== 'undefined' && typeof window !== 'undefined';
import { EN } from './en';
import { JA } from './ja';
import { ZH } from './zh';
import { EN_PATTERNS, JA_PATTERNS, ZH_PATTERNS } from './patterns';

export type Lang = 'ko' | 'en' | 'ja' | 'zh';
export type LangPref = 'system' | Lang;
export const LANGS: readonly Lang[] = ['ko', 'en', 'ja', 'zh'];
/** 언어 고르기 칸에 쓰는 이름 — 각 언어 그대로 적는다(번역하지 않는다) */
export const LANG_NAME: Record<Lang, string> = { ko: '한국어', en: 'English', ja: '日本語', zh: '简体中文' };

const STORAGE_KEY = 'mt-lang';

export const isLang = (v: unknown): v is Lang => v === 'ko' || v === 'en' || v === 'ja' || v === 'zh';

/** 한국 시장(한국어)인지 — 한국 편의점 · 한국 전용 메뉴 추천은 한국어에서만 보인다(일본어 · 영어는 어디서나 구하는 음식, 2026-12-09 대표) */
export const isKoreaMarket = (lang: Lang = getLang()): boolean => lang === 'ko';

/** 기기 언어 — expo-localization 없이(네이티브 모듈 추가 없음) Hermes · 브라우저의 Intl 로 읽는다 */
export function deviceLang(): Lang {
  // 단위 테스트(scripts/test.mjs)는 한국어로 고정
  const forced = typeof process !== 'undefined' ? process.env?.MT_LANG : undefined;
  if (forced === 'ko' || forced === 'en' || forced === 'ja' || forced === 'zh') return forced;
  let tag = '';
  try {
    if (isWeb() && typeof navigator !== 'undefined') tag = navigator.language || '';
    if (!tag) tag = Intl.DateTimeFormat().resolvedOptions().locale || '';
  } catch {
    tag = '';
  }
  // 읽지 못하면 한국어(지금까지의 기본)
  if (!tag) return 'ko';
  const low = tag.toLowerCase();
  if (low.startsWith('ko')) return 'ko';
  if (low.startsWith('ja')) return 'ja';
  // 번체(zh-TW · zh-HK · zh-Hant)도 지금은 간체로 — 번체 사전이 생기면 여기서 나눈다. 언어 고르기에서 바꿀 수 있다
  if (low.startsWith('zh')) return 'zh';
  return 'en';
}

interface LangState {
  pref: LangPref;
  lang: Lang;
  /** 언어를 바꾼 뒤 돌아갈 화면(루트가 화면을 다시 만든 다음 연다) */
  returnTo: string | null;
  /** 이 기기에서 언어를 한 번이라도 골랐는지 — 아니면 로그인 · 온보딩 전에 언어 고르기 화면(/language, 12/9) */
  chosen: boolean;
}

export const useLangStore = create<LangState>(() => ({ pref: 'system', lang: deviceLang(), returnTo: null, chosen: false }));

/** 지금 언어 — 렌더 밖(서비스 · 알림 예약)에서 읽을 때 */
export const getLang = (): Lang => useLangStore.getState().lang;

/** 컴포넌트에서 — 언어가 바뀌면 다시 그린다 */
export const useLang = (): Lang => useLangStore((s) => s.lang);

export async function restoreLangPref(): Promise<Lang> {
  let v: string | null = null;
  // 저장소를 못 읽으면(없거나 실패) 언어 고르기 화면을 띄우지 않는다 — 매번 묻게 되지 않게
  let readable = false;
  try {
    const st = storage();
    if (st) {
      v = (await st.getItem(STORAGE_KEY)) ?? null;
      readable = true;
    }
  } catch {
    /* 저장소 실패 — 기기 언어 */
  }
  const pref: LangPref = isLang(v) ? v : 'system';
  const lang = pref === 'system' ? deviceLang() : pref;
  // 저장값이 있으면(기기 설정 'system' 포함) 고른 적이 있는 것
  const chosen = !readable || isLang(v) || v === 'system';
  useLangStore.setState({ pref, lang, chosen });
  syncHtmlLang(lang);
  return lang;
}

/** 언어 고르기 — returnTo: 다시 만든 뒤 열 화면(보통 지금 화면 경로) */
export function chooseLang(pref: LangPref, returnTo?: string | null): void {
  const lang = pref === 'system' ? deviceLang() : pref;
  const prev = useLangStore.getState().lang;
  useLangStore.setState({ pref, lang, returnTo: lang !== prev ? returnTo ?? null : null, chosen: true });
  storage()?.setItem(STORAGE_KEY, pref).catch(() => {});
  syncHtmlLang(lang);
}

export const clearReturnTo = () => useLangStore.setState({ returnTo: null });

function syncHtmlLang(lang: Lang) {
  if (isWeb()) document.documentElement.lang = lang;
}

// ─── 번역 ───────────────────────────────────────────────────────────────

export type Vars = Record<string, string | number | null | undefined>;

/** 회원이 직접 적은 말 : 사전에 같은 글자가 있어도 옮기지 않는다 */
const OWN = new Set(['said', 'vow']);
function fill(s: string, vars?: Vars): string {
  if (!vars) return s;
  // 끼는 값이 한국어 데이터(종목 이름 · 루틴 날 이름 …)면 그것도 사전에서 바꾼다
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars && vars[k] != null ? (OWN.has(k) ? String(vars[k]) : tr(String(vars[k]))) : m));
}

/** 지금 언어의 사전 · 패턴(한국어면 쓰지 않는다) */
const DICT: Record<Exclude<Lang, 'ko'>, Record<string, string>> = { en: EN, ja: JA, zh: ZH };
const PATTERNS: Record<Exclude<Lang, 'ko'>, readonly [RegExp, string][]> = { en: EN_PATTERNS, ja: JA_PATTERNS, zh: ZH_PATTERNS };
const curLang = (): Exclude<Lang, 'ko'> => { const l = useLangStore.getState().lang; return l === 'ko' ? 'en' : l; };

/** 사전 → 패턴 순으로 찾기(앞뒤 공백 없는 글자) */
function find(ko: string, depth = 0): string | undefined {
  const hit = DICT[curLang()][ko];
  if (hit !== undefined) return hit;
  if (depth > 2) return undefined;
  for (const [re, en] of PATTERNS[curLang()]) {
    const m = re.exec(ko);
    if (m) return en.replace(/\{(\d)\}/g, (_, i: string) => find(m[Number(i)], depth + 1) ?? m[Number(i)]);
  }
  // 이어 붙인 글자('가슴 · 등', '바벨/덤벨', '토요일, 하체', 메뉴 '밥 + 채소') — 조각마다 찾는다. 하나라도 바뀌면 그것으로
  if (/ · |\/|, | ↔ | \+ /.test(ko)) {
    let hit2 = false;
    const out = ko.split(/( · |\/|, | ↔ | \+ )/).map((seg) => {
      if (seg === ' · ' || seg === '/' || seg === ', ' || seg === ' ↔ ' || seg === ' + ' || !/[가-힣]/.test(seg)) return seg;
      const en = find(seg, depth + 1);
      if (en !== undefined) hit2 = true;
      return en ?? seg;
    });
    if (hit2) return out.join('');
  }
  return undefined;
}

/** 앞뒤 공백 · 줄바꿈은 살린 채 가운데 글자로 찾는다 */
function lookup(ko: string): string | undefined {
  const hit = find(ko);
  if (hit !== undefined) return hit;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(ko);
  if (m && (m[1] || m[3])) {
    const core = find(m[2]);
    if (core !== undefined) return m[1] + core + m[3];
  }
  return undefined;
}

/** 값이 끼는 문장 · Text 를 안 지나는 글자 */
export function t(ko: string, vars?: Vars): string {
  if (useLangStore.getState().lang === 'ko') return fill(ko, vars);
  const out = fill(lookup(ko) ?? ko, vars);
  // '1 days left' — 숫자가 1이면 단수로(12/31)
  return vars && useLangStore.getState().lang === 'en'
    ? out.replace(/(^|[^\d.,])1 (day|set|week|month|workout|minute|hour|check-in)s\b/g, '$11 $2').replace(/\b1 times\b/g, '1 time') : out;
}

/** Text 가 쓰는 것 — 통째로 사전에 있을 때만 바꾼다(없으면 그대로) */
export function tr(s: string): string {
  if (useLangStore.getState().lang === 'ko' || !s || !/[가-힣]/.test(s)) return s;
  return lookup(s) ?? s;
}

/** 영어 단수/복수 — en('{n} set', '{n} sets', n). 한국어에선 첫 문장(한국어) 그대로, 일본어 · 중국어는 한국어 문장을 사전에서(단복수 없음) */
export function plural(ko: string, one: string, many: string, n: number): string {
  const l = useLangStore.getState().lang;
  if (l === 'ko') return fill(ko, { n });
  if (l === 'ja' || l === 'zh') return t(ko, { n });
  return fill(n === 1 ? one : many, { n });
}

// ─── 날짜 · 숫자 ─────────────────────────────────────────────────────────

// 중국어는 'zh-CN' 이 아니라 'zh-Hans-CN' — 안드로이드의 언어 목록에는 글자 이름(Hans)까지 있어야 맞는 것으로 치고, 아니면 폰 언어로 적는다
// (12/25 에뮬레이터: 중국어로 바꿔도 오늘 화면 날짜가 'December 25 · Friday')
const LOCALE: Record<Lang, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-Hans-CN' };
export const locale = (): string => LOCALE[getLang()];

export function fmtNum(n: number, digits?: number): string {
  try {
    return n.toLocaleString(locale(), digits === undefined ? undefined : { maximumFractionDigits: digits });
  } catch {
    return String(n);
  }
}

export function fmtDate(d: Date | string | number, opts: Intl.DateTimeFormatOptions): string {
  const date = d instanceof Date ? d : new Date(d);
  try {
    return date.toLocaleDateString(locale(), opts);
  } catch {
    return date.toDateString();
  }
}
