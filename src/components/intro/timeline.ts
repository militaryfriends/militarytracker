/* i18n-skip-file — 이 화면 글자는 사전을 거치지 않는다: 강조 글자와 줄을 언어마다 직접 나눈다(noTr) */
/**
 * 첫 실행 인트로 v5 '걸어 나온다' — 시간표 · 글자 · 날짜(화면은 app/intro.tsx).
 * 단위는 초. 영상(assets/intro/*.mp4, 6.83초)의 시각과 같다 — 여기 숫자만 바꾸면 글자 · 소리 · 진동이 같이 움직인다.
 * 영상 속 순간(한 컷): 0.25 조명 · 멀리서 '지금 몸' 두 사람이 정면으로 걸어온다(발맞춰 0.64초마다 한 걸음: 0.42 … 4.88)
 *   · 2.5~4.3 걸으며 '예상 몸'으로 바뀜 · 5.02 카메라 앞에서 멈춰 섬 · 5.45~6.75 뒤로 빠짐 · 6.8 전신
 * 영상은 기본판 · 새해판이 같다(숫자 없음) — 새해판은 글자만 다르다.
 */
import type { Lang } from '../../i18n';

export type IntroVersion = 'base' | 'ny';
export type SoundName = 'light' | 'beats' | 'step' | 'pick';

export const T = {
  end: 6.8, // 영상 마지막 장면
  videoTimeout: 1.5, // 이 안에 영상이 안 뜨면 사진으로
  label: [0.5, 1.0], skipIn: [0.9, 1.15], skipOut: [6.25, 6.5],
  ask: 6.3, male: 6.35, female: 6.41, have: 6.48, ready: 6.55, // 뒤로 빠지기가 끝나 갈 때 올라온다
  lineDur: 0.55, lineRise: 16,
  pickDim: 0.38, hello: 0.18, zoomDur: 1.5, fade: [1.05, 1.55],
} as const;

/** 고른 뒤 다가가는 정도 — 새해판도 같은 영상(숫자 없음)이라 같다 */
export const ZOOM: Record<IntroVersion, number> = { base: 0.15, ny: 0.15 };
/** 소리 파일이 시작하는 시각 — beats 는 걸음 한 파일(8걸음, 멀리서 작게 → 가까이 크게, 멈추기 직전 낮은 공기가 뚝 끊김), step 은 멈춰 섬 '쿵' + 물러날 때 바람 */
export const SOUNDS: readonly (readonly [SoundName, number])[] = [['light', 0.25], ['beats', 0.36], ['step', 4.96]];
/** 진동 — 불 켜질 때 똑, 가까워진 마지막 세 걸음에 똑(소리를 꺼도 다가오는 게 손에 온다), 멈춰 설 때 묵직하게 */
export const HAPTICS: readonly (readonly [number, 'tap' | 'set' | 'select'])[] = [
  [0.25, 'tap'], [3.6, 'select'], [4.24, 'select'], [4.88, 'tap'], [5.02, 'set'],
];
/** '되셨나요?' 가 올라오는 시각 = 멈춰 서는 순간 */
const ASK_AT = 4.97;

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
      open: { s: '회원님,', at: 0.7, out: 2.0 },      // '2027년의 몸'은 몸이 바뀌기 시작할 때(2.5) 다 올라와 있게(올라오는 데 0.55초)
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
      lines: [[{ s: '2027年の', at: 0.7 }, { s: '体', at: 0.7, red: true }, { s: 'づくり、', at: 0.7 }], [{ s: '準備はできましたか？', at: ASK_AT }]],   // 숫자 장면이 없어 첫 줄을 기본판처럼 0.7초에
      hello: ['あけまして', 'おめでとうございます'],
    },
  },
  // 중국어 간체(12/23) — 영어판과 같은 박자: 첫 줄 0.7, 강조('身材')와 물음은 멈춰 서는 순간
  zh: {
    skip: '跳过', ask: '请选择性别', male: '男性', female: '女性', have: '我已有账号',
    base: {
      lines: [[{ s: '准备好打造', at: 0.7 }], [{ s: '你的', at: 1.1 }, { s: '身材', at: ASK_AT, red: true }, { s: '了吗？', at: ASK_AT }]],
      hello: ['欢迎。'],
    },
    ny: {
      lines: [[{ s: '准备好打造', at: 0.7 }], [{ s: '2027年的', at: ASK_AT }, { s: '身材', at: ASK_AT, red: true }, { s: '了吗？', at: ASK_AT }]],
      hello: ['新年快乐。'],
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
