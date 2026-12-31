/**
 * 코치 말투(12/16, 필라이즈 벤치마크 6절 — 대표 OK) — 존댓말 / 반말 × 짧게 / 자세히.
 *  · 앱이 요청마다 보낸다(tone, 기기에 저장 — 프로필에 안 넣는다: 규칙 배포 없이 열리게).
 *  · 고정부(캐시)는 그대로, 턴마다 가변부에 한 줄(toneBlock)만 붙인다 — 캐시가 깨지지 않는다.
 *  · 서버가 직접 붙이는 문장(신호 끝 문장 · 응원 줄 · 경고 문형)은 반말이면 casualKo 로 바꾼다.
 *    안전 안내(응급 · 부상, intent.SAFETY_REPLY)는 말투와 상관없이 존댓말 그대로 — 아픈 사람에게 반말은 가볍게 들린다.
 *  · 한국어만 반말이 있다. 영어 · 일본어는 길이만 따른다.
 */
import type { Lang } from './en';

export interface CoachTone {
  form: 'formal' | 'casual';
  len: 'short' | 'long';
}

export const DEFAULT_TONE: CoachTone = { form: 'formal', len: 'long' };

/** 앱이 보낸 값 → 말투(모르는 값은 기본) */
export function toneOf(v: unknown): CoachTone {
  const o = (v ?? {}) as { form?: unknown; len?: unknown };
  return {
    form: o.form === 'casual' ? 'casual' : 'formal',
    len: o.len === 'short' ? 'short' : 'long',
  };
}

/** 가변부에 붙는 한 줄. 존댓말도 말해 준다 — 안 말했더니 회원이 짧게 물으면 반말로 따라 답했다(12/31, 12번 중 3번) */
export function toneBlock(t: CoachTone, lang: Lang = 'ko'): string | null {
  const lines: string[] = [];
  if (t.form === 'casual' && lang === 'ko') {
    lines.push('반말로 답한다 — 친한 선임처럼 편하게. "회원님" 대신 부르지 않고, 욕 · 비하 · 명령조 막말은 쓰지 않는다. 경고 문형도 반말("불편해도 ○○은 무조건 피해.").');
  }
  if (t.form === 'formal' && lang === 'ko') lines.push('존댓말로 답한다 — 회원이 반말로 물어도 모든 문장을 "~해요", "~습니다"로 끝낸다. 반말을 섞지 않는다.');
  if (t.len === 'short') {
    lines.push(lang === 'ko'
      ? '짧게 — text 는 두 문장 이내, 꼭 필요한 숫자 하나만. 식단 카드 · next 는 평소대로.'
      : 'Keep it short — at most two sentences in text, only the one number that matters. Meal card and next as usual.');
  }
  return lines.length ? `<tone>\n${lines.join('\n')}\n</tone>` : null;
}

/**
 * 서버가 붙이는 존댓말 문장 → 반말. 신호 끝 문장(signals say) · 응원 줄(CHEERS) · 경고 문형에 나오는 끝맺음만 다룬다 —
 * 새 문장을 더하면 coach-eval/tone-check 로 바뀐 모양을 본다.
 */
const CASUAL: [RegExp, string][] = [
  [/회원님,\s*불편하시겠지만\s*/g, '불편해도 '],
  [/무조건 피하세요/g, '무조건 피해'],
  [/만드셔야죠/g, '만들어야지'],
  [/채우셨습니다/g, '채웠어'],
  [/이어집니다/g, '이어져'],
  [/안 됩니다/g, '안 돼'],
  [/계산됩니다/g, '계산돼'],
  [/봐야 합니다/g, '봐야 해'],
  [/무겁습니다/g, '무거워'],
  [/가볍습니다/g, '가벼워'],
  [/줄였습니다/g, '줄였어'],
  [/늘렸습니다/g, '늘렸어'],
  [/됐습니다/g, '됐어'],
  [/남았습니다/g, '남았어'],
  [/보입니다/g, '보여'],
  [/겁니다/g, '거야'],
  [/아닙니다/g, '아니야'],
  [/있습니다/g, '있어'],
  [/없습니다/g, '없어'],
  [/합니다/g, '해'],
  [/됩니다/g, '돼'],
  // 명사 + 입니다: 받침이 있으면 '이야', 없으면 '야'
  [/([가-힣])입니다/g, '$1\u0000'],
];

const hasBatchim = (ch: string) => {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0;
};

export function casualKo(s: string): string {
  let out = s;
  for (const [re, to] of CASUAL) out = out.replace(re, to);
  // 입니다 → 이야/야
  out = out.replace(/([가-힣])\u0000/g, (_m, ch: string) => `${ch}${hasBatchim(ch) ? '이야' : '야'}`);
  return out;
}

/** 말투에 맞춰 서버 문장을 바꾼다(한국어 · 반말일 때만) */
export function toneSay(s: string, t: CoachTone | undefined, lang: Lang = 'ko'): string {
  return t?.form === 'casual' && lang === 'ko' ? casualKo(s) : s;
}
