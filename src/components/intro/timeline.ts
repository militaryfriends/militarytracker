/* i18n-skip-file — 이 화면 글자는 사전을 거치지 않는다: 강조 글자와 줄을 언어마다 직접 나눈다(noTr) */
/**
 * 첫 실행 인트로 v2 — 시간표 · 글자 · 날짜(화면은 app/intro.tsx).
 * 단위는 초. 영상(assets/intro/*.mp4, 5.07초)의 시각과 같다 — 여기 숫자만 바꾸면 글자 · 소리 · 진동이 같이 움직인다.
 * 영상 속 순간: 0.25 조명 · 0.7 지금 몸이 또렷 · 1.35 빛이 들어옴 · 2.0 남자 몸 바뀜 · 2.7 여자 몸 바뀜 · 3.45 뒤로 빠짐 · 5.0 전신
 */
import type { Lang } from '../../i18n';

export type IntroVersion = 'base' | 'ny';
export type SoundName = 'light' | 'air' | 'note' | 'pick';

export const T = {
  end: 5.05, // 영상 마지막 장면
  videoTimeout: 1.5, // 이 안에 영상이 안 뜨면 사진으로
  label: [0.5, 1.0], skipIn: [0.9, 1.15], skipOut: [4.3, 4.55],
  ask: 4.55, male: 4.6, female: 4.66, have: 4.73, ready: 4.8, // 발이 자리를 비운 뒤에 올라온다
  lineDur: 0.55, lineRise: 16,
  pickDim: 0.38, hello: 0.18, zoomDur: 1.5, fade: [1.05, 1.55],
} as const;

/** 고른 뒤 다가가는 정도 — 새해판은 숫자가 화면 밖으로 안 나가게 조금 덜 */
export const ZOOM: Record<IntroVersion, number> = { base: 0.15, ny: 0.11 };
export const SOUNDS: readonly (readonly [SoundName, number])[] = [['light', 0.25], ['air', 1.35], ['note', 3.3]];
export const HAPTICS: readonly (readonly [number, 'tap' | 'set'])[] = [[0.25, 'tap'], [2.0, 'tap'], [2.7, 'tap'], [3.35, 'set']];

/** 글자 조각 — at 에 나타난다. red = 강조(한 화면에 하나) */
export interface Seg { s: string; at: number; red?: boolean }
export interface Script {
  /** 먼저 나왔다가 질문에 자리를 내주는 한 줄 */
  open?: { s: string; at: number; out: number };
  lines: Seg[][];
  hello: string[];
}
export interface Copy { skip: string; ask: string; male: string; female: string; have: string; base: Script; ny: Script }

export const COPY: Record<Lang, Copy> = {
  ko: {
    skip: '건너뛰기', ask: '성별을 골라 주세요', male: '남성', female: '여성', have: '이미 계정이 있어요',
    base: {
      lines: [[{ s: '회원님,', at: 0.7 }], [{ s: '몸', at: 1.1, red: true }, { s: ' 만드실 준비', at: 1.1 }, { s: ' 되셨나요?', at: 3.3 }]],
      hello: ['환영합니다.'],
    },
    ny: {
      open: { s: '회원님,', at: 0.7, out: 2.7 },
      lines: [[{ s: '2027년의 몸', at: 2.95 }], [{ s: '만들 준비 되셨나요?', at: 3.4 }]],
      hello: ['새해 복 많이 받으세요.'],
    },
  },
  en: {
    skip: 'Skip', ask: 'Select your sex', male: 'Male', female: 'Female', have: 'I already have an account',
    base: {
      lines: [[{ s: 'Ready to', at: 0.7 }], [{ s: 'build your ', at: 1.1 }, { s: 'body', at: 3.3, red: true }, { s: '?', at: 3.3 }]],
      hello: ['Welcome.'],
    },
    ny: { lines: [[{ s: 'Ready to build', at: 0.7 }], [{ s: 'your 2027 body?', at: 3.3 }]], hello: ['Happy New Year.'] },
  },
  ja: {
    skip: 'スキップ', ask: '性別を選んでください', male: '男性', female: '女性', have: 'アカウントをお持ちの方',
    base: {
      lines: [[{ s: '体', at: 0.7, red: true }, { s: 'づくりの準備は', at: 0.7 }], [{ s: 'できましたか？', at: 3.3 }]],
      hello: ['ようこそ。'],
    },
    ny: {
      lines: [[{ s: '2027年の体づくり、', at: 2.95 }], [{ s: '準備はできましたか？', at: 3.4 }]],
      hello: ['あけまして', 'おめでとうございます'],
    },
  },
};

// 12/16 대표: 새해판을 지금부터 바로 — 지인 배포(12/17)부터 1/7 까지. '새해 복' 인사는 1/1 부터(greet)
const NEW_YEAR = { from: '2026-12-16', greet: '2027-01-01', to: '2027-01-07' } as const;

const dayOf = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** 폰 날짜가 새해판 기간이면 새해판, 그 밖(날짜를 못 읽을 때 포함)은 기본판 — 기간이 끝나면 업데이트 없이 돌아온다 */
export function introVersion(now: Date): IntroVersion {
  if (!Number.isFinite(now.getFullYear())) return 'base';
  const day = dayOf(now);
  return day >= NEW_YEAR.from && day <= NEW_YEAR.to ? 'ny' : 'base';
}

/** 마지막 인사 — 새해판이라도 1/1 전에는 '새해 복 많이 받으세요' 대신 기본 인사 */
export function introHello(copy: Copy, ver: IntroVersion, now: Date): string[] {
  if (ver === 'ny' && dayOf(now) < NEW_YEAR.greet) return copy.base.hello;
  return copy[ver].hello;
}
