/* i18n-skip-file — 이 화면 글자는 사전을 거치지 않는다: 강조 글자와 줄을 언어마다 직접 나눈다(noTr) */
/**
 * 첫 실행 인트로 v3 '한 발 앞으로' — 시간표 · 글자 · 날짜(화면은 app/intro.tsx).
 * 단위는 초. 영상(assets/intro/*.mp4, 5.57초)의 시각과 같다 — 여기 숫자만 바꾸면 글자 · 소리 · 진동이 같이 움직인다.
 * 영상 속 순간: 0.25 조명 · 0.7 지금 몸이 또렷 · 1.35~3.06 박자 12번(한 박에 한 달씩 몸이 바뀌고 불이 한 칸씩 켜짐)
 *   · 3.06~3.25 정지 · 3.25 한 발 · 3.62 앞발이 닿음('쿵') · 4.05 뒷발 붙임 · 4.2~5.5 뒤로 빠짐 · 5.55 전신
 * 영상은 기본판 · 새해판이 같다(숫자 없음) — 새해판은 글자만 다르다.
 */
import type { Lang } from '../../i18n';

export type IntroVersion = 'base' | 'ny';
export type SoundName = 'light' | 'beats' | 'step' | 'pick';

export const T = {
  end: 5.55, // 영상 마지막 장면
  videoTimeout: 1.5, // 이 안에 영상이 안 뜨면 사진으로
  label: [0.5, 1.0], skipIn: [0.9, 1.15], skipOut: [5.0, 5.25],
  ask: 5.05, male: 5.1, female: 5.16, have: 5.23, ready: 5.3, // 뒤로 빠지기가 끝나 갈 때 올라온다
  lineDur: 0.55, lineRise: 16,
  pickDim: 0.38, hello: 0.18, zoomDur: 1.5, fade: [1.05, 1.55],
} as const;

/** 고른 뒤 다가가는 정도 — v3 는 새해판도 같은 영상(숫자 없음)이라 같다 */
export const ZOOM: Record<IntroVersion, number> = { base: 0.15, ny: 0.15 };
/** 소리 파일이 시작하는 시각 — beats 는 박자 12번이 한 파일, step 은 앞발 '쿵' + 뒷발 '탁'이 한 파일 */
export const SOUNDS: readonly (readonly [SoundName, number])[] = [['light', 0.25], ['beats', 1.29], ['step', 3.557]];
/** 진동 — 박자마다 가볍게 똑(소리를 꺼도 손에 박자가 온다), 앞발이 닿을 때 한 번 묵직하게, 뒷발을 붙일 때 가볍게 */
const BEAT_AT = [1.375, 1.605, 1.82, 2.02, 2.205, 2.375, 2.53, 2.67, 2.795, 2.905, 3.0, 3.08];
export const HAPTICS: readonly (readonly [number, 'tap' | 'set' | 'select'])[] = [
  [0.25, 'tap'], ...BEAT_AT.map((s) => [s, 'select'] as const), [3.617, 'set'], [4.053, 'tap'],
];
/** '되셨나요?' 가 올라오는 시각 = 앞발이 닿는 순간 */
const ASK_AT = 3.57;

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
      lines: [[{ s: '회원님,', at: 0.7 }], [{ s: '몸', at: 1.1, red: true }, { s: ' 만드실 준비', at: 1.1 }, { s: ' 되셨나요?', at: ASK_AT }]],
      hello: ['환영합니다.'],
    },
    ny: {
      open: { s: '회원님,', at: 0.7, out: 2.0 },      // 12-18 검수: '2027년의 몸'이 3.055~3.25 정지 전에 다 올라와 있게(올라오는 데 0.55초)
      lines: [[{ s: '2027년의 ', at: 2.3 }, { s: '몸', at: 2.3, red: true }], [{ s: '만들 준비 되셨나요?', at: ASK_AT }]],
      hello: ['새해 복 많이 받으세요.'],
    },
  },
  en: {
    skip: 'Skip', ask: 'Select your sex', male: 'Male', female: 'Female', have: 'I already have an account',
    base: {
      lines: [[{ s: 'Ready to', at: 0.7 }], [{ s: 'build your ', at: 1.1 }, { s: 'body', at: ASK_AT, red: true }, { s: '?', at: ASK_AT }]],
      hello: ['Welcome.'],
    },
    ny: { lines: [[{ s: 'Ready to build', at: 0.7 }], [{ s: 'your 2027 ', at: ASK_AT }, { s: 'body', at: ASK_AT, red: true }, { s: '?', at: ASK_AT }]], hello: ['Happy New Year.'] },
  },
  ja: {
    skip: 'スキップ', ask: '性別を選んでください', male: '男性', female: '女性', have: 'アカウントをお持ちの方',
    base: {
      lines: [[{ s: '体', at: 0.7, red: true }, { s: 'づくりの準備は', at: 0.7 }], [{ s: 'できましたか？', at: ASK_AT }]],
      hello: ['ようこそ。'],
    },
    ny: {
      lines: [[{ s: '2027年の', at: 0.7 }, { s: '体', at: 0.7, red: true }, { s: 'づくり、', at: 0.7 }], [{ s: '準備はできましたか？', at: ASK_AT }]],   // v3 엔 숫자 장면이 없어 첫 줄을 기본판처럼 0.7초에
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
