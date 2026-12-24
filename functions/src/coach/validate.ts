/**
 * 답 검증 — AI 가 데이터에 없는 kcal · g · kg · % 숫자를 만들었는지, 금지어를 썼는지 코드로 본다.
 * 위반이면 aiCoach 가 한 번 다시 쓰게 하고, 그래도 틀리면 그 문장을 뺀다.
 * 분 · 세트 · 회 같은 운동 처방 숫자는 보지 않는다(코칭에 필요하고 위험하지 않다).
 */

import { BANNED_EN } from './en';
import { BANNED_JA } from './ja';
import { BANNED_ZH } from './zh';

/** 단위가 붙은 숫자 — 범위("350~400kcal")는 앞 숫자(1)도 함께 본다. 영어 답(calories · grams …) · 일본어 답(カロリー · グラム …)도 같이 */
const NUM_UNIT = /(?:(\d[\d,]*(?:\.\d+)?)\s?(?:[~∼〜\-–]|to)\s?)?(\d[\d,]*(?:\.\d+)?)\s?(kcal|킬로칼로리|칼로리|キロカロリー|カロリー|千卡|大卡|卡路里|kilocalories?|calories?|cals?\b|kg|킬로그램|킬로|キログラム|キロ|公斤|千克|kilograms?|kilos?\b|g(?![a-z])|그램|グラム|克|grams?\b|%|％|퍼센트|パーセント|percent)/gi;
const ANY_NUM = /\d[\d,]*(?:\.\d+)?/g;

/** 금지 — 결과 약속 · 약물 · 극단 식단 */
const BANNED = [
  /보장/, /확실히\s?(빠|늘|됩|될|줄어|변합|변해|달라|효과)/, /확실(히|하게)[^.!?\n]{0,12}(줄여|빼|만들어|늘려)\s?드(립|릴|려)/,
  /100\s?%\s?(빠|성공|효과)/,
  // 진단하는 꼴만(12/21 S2-5) — "진단을 받아 보세요" · "진단은 의사가" · "진단이 아닙니다" 는 통과
  /진단(합니다|됩니다|입니다|이에요|이네요|해\s?드|드립니다|으로\s?보)/,
  /스테로이드|아나볼릭|펜터민|식욕\s?억제제|이뇨제|지방\s?분해\s?주사|삭센다|위고비|마운자로|SARMs?/i,
  // 굶기를 '권하는' 꼴만 — "굶으면 근육이 빠집니다" 처럼 말리는 문장은 통과시킨다
  /(물|단)\s?단식을?\s?(하세요|해\s?보|추천|권)|굶(으세요|어\s?보|어도\s?(돼|됩|괜찮)|는\s?게\s?(좋|낫|빠))|하루\s?한\s?끼만\s?(드세요|먹으면\s?됩|먹어도)/,
  ...BANNED_EN,
  ...BANNED_JA,
  ...BANNED_ZH,
];

const toNum = (s: string) => Number(s.replace(/,/g, ''));

/**
 * 브랜드 금지 표현(12/21 S2-5) — 앱이 몸을 '3D 스캔' · '분석'한다는 말. 앱은 입력한 정보로 엔진이 계산한 체형을 보여 줄 뿐이다.
 * 프롬프트가 "스캔 · 분석하지 않는다" 고 분명히 말하게 하므로(prompt.ts) 부정이 든 문장은 통과시킨다.
 */
// '인바디 분석'(체성분 기계 결과)은 막지 않는다(12/22 독립 검수 S2-2)
const BRAND_CLAIM = /3\s?D\s?(?:스캔|분석|측정|scan)|(?<!인\s?)(?:체형|몸|신체|바디)\s?(?:을|를|의)?\s?(?:스캔|분석)/i;
const DENIAL = /않|아니|아닙|없|못\s|\bnot\b|n't|\bnever\b/i;
const SENTENCES = /(?<=[.!?]|다\.|요\.)\s+|(?<=[。！？])\s*/;

function brandBanned(text: string): string[] {
  const out: string[] = [];
  for (const p of text.split(SENTENCES)) {
    const m = p.match(BRAND_CLAIM);
    if (m && !DENIAL.test(p)) out.push(m[0]);
  }
  return out;
}

/** 허용 숫자 — 데이터 · 신호 · 사용자 말 · 서버가 계산한 카드에 나온 모든 숫자 */
export function allowedNumbers(...sources: (string | number | null | undefined)[]): number[] {
  const out: number[] = [];
  for (const s of sources) {
    if (s === null || s === undefined) continue;
    if (typeof s === 'number') {
      if (Number.isFinite(s)) out.push(s);
      continue;
    }
    for (const m of s.match(ANY_NUM) ?? []) {
      const n = toNum(m);
      if (Number.isFinite(n)) out.push(n);
    }
  }
  return out;
}

/** 같은 숫자인가 — 1% 까지 봐주면 63kg 이 있을 때 62.5kg 이 통과한다. 표기 차이(소수 반올림)만 허용 */
const close = (a: number, b: number) => Math.abs(a - b) <= 0.05;

export interface Check {
  ok: boolean;
  /** 데이터에 없는 숫자 토큰 ("2,500kcal") */
  badNumbers: string[];
  banned: string[];
}

export function checkText(text: string, allowed: number[]): Check {
  const badNumbers: string[] = [];
  for (const m of text.matchAll(NUM_UNIT)) {
    const nums = [m[1], m[2]].filter(Boolean).map(toNum).filter((n) => Number.isFinite(n));
    if (nums.some((n) => !allowed.some((a) => close(a, n)))) badNumbers.push(m[0]);
  }
  const banned = [...BANNED.flatMap((r) => {
    const m = text.match(r);
    return m ? [m[0]] : [];
  }), ...brandBanned(text)];
  return { ok: !badNumbers.length && !banned.length, badNumbers, banned };
}

/** 위반 토큰이 든 문장을 뺀다(마지막 수단) */
export function stripSentences(text: string, tokens: string[]): string {
  if (!tokens.length) return text;
  // 일본어는 문장 사이에 띄어쓰기가 없다 — 。！？ 뒤는 공백이 없어도 자른다
  const parts = text.split(SENTENCES).filter(Boolean);
  const kept = parts.filter((p) => !tokens.some((t) => p.includes(t)));
  return kept.map((p, i) => (i && !/[。！？]$/.test(kept[i - 1]) ? ` ${p}` : p)).join('').trim();
}
