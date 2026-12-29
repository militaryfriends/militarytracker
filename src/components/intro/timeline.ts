/* i18n-skip-file — 이 화면 글자는 사전을 거치지 않는다: 강조 글자와 줄을 언어마다 직접 나눈다(noTr) */
/**
 * 첫 실행 인트로 v7 B '별이 모여 사람이 된다' — 시간표 · 글자 · 날짜(화면은 app/intro.tsx). (12/24 대표: "b로 ㄱㄱ". 그 전은 v5 '걸어 나온다')
 * 단위는 초. 영상(assets/intro/*.mp4, 3.93초 · 코드로 그린 모션그래픽)의 시각과 같다 — 여기 숫자만 바꾸면 글자 · 소리 · 진동이 같이 움직인다.
 * 영상 속 순간(한 컷): 0~0.46 별이 모인다(새해판: 2026 이 된다 · 기본판: 공이 된다) · 0.9 별이 뭉친 공이 친다(새해판: 6 → 7, 2027)
 *   · 1.32~1.72 부서져 별로 쏟아지고 공 둘이 우리 쪽으로 온다 · 1.73 공이 머리가 되고 물러나며 몸이 채워진다 · 2.6 발이 닿는다('딱')
 *   · 3.0 부터 마지막 장면(v5 와 같은 전신 사진) 그대로
 * 영상 · 소리는 기본판 · 새해판이 다르다(숫자가 있고 없고) — 끝 사진은 같다.
 */
import type { Lang } from '../../i18n';

export type IntroVersion = 'base' | 'ny';
export type SoundName = 'beats' | 'step' | 'pick';

export const T = {
  end: 3.9, // 영상 마지막 장면
  videoTimeout: 1.5, // 이 안에 영상이 안 뜨면 사진으로
  label: [0.15, 0.6], skipIn: [0.45, 0.7], skipOut: [3.05, 3.3],
  ask: 3.15, male: 3.2, female: 3.26, have: 3.33, ready: 3.4, // 두 사람이 서고(2.6) 그림이 멎은 뒤(3.0) 올라온다
  lineDur: 0.55, lineRise: 16,
  pickDim: 0.38, zoomDur: 1.5,
  hi: 0.2, say: [0.7, 0.92], go: 1.45, picked: 2.1, leave: 0.28, // 고른 뒤: 인사 → 약속 두 줄 → 누르는 단추. 단추를 눌러야 넘어간다(12/29 대표)
} as const;

/** 고른 뒤 다가가는 정도 — 끝 사진이 같아 두 판이 같다 */
export const ZOOM: Record<IntroVersion, number> = { base: 0.15, ny: 0.15 };
/** 소리 파일이 시작하는 시각 — beats 는 앞부분 한 파일(별이 모이는 바람 → 굳는 '탁' → 공이 치는 '딱' → 부서져 스쳐 가는 바람), step 은 빨려 드는 공기 → 발 닿는 '딱' → 가라앉는 공기.
 *  두 파일은 1.73~2.4초에 잠깐 겹쳐 난다. beats 는 0초부터라 영상이 몇 프레임 먼저 가 있으면 그만큼 건너뛰어 낸다(app/intro.tsx). */
export const SOUNDS: readonly (readonly [SoundName, number])[] = [['beats', 0], ['step', 1.73]];
/** 진동 — 공이 칠 때 똑, 발이 닿을 때 묵직하게(소리를 꺼도 두 순간이 손에 온다) */
export const HAPTICS: readonly (readonly [number, 'tap' | 'set' | 'select'])[] = [
  [0.9, 'tap'], [2.6, 'set'],
];
/** 소리 파일 길이 — 늦게 시작해도 아직 들을 것이 남았는지 본다 */
const SOUND_LEN: Record<SoundName, number> = { beats: 2.48, step: 2.17, pick: 1.7 };

/** 글자 시계가 멈추는 곳(글자가 다 앉은 뒤) */
export const REST = T.end + 1;

/**
 * 영상이 from 초에 있을 때 할 일마다 몇 초 뒤인가(0 = 지금 바로). 영상이 돌기 시작한 순간과 1.15초 뒤 다시 맞출 때, 둘 다 이것으로 건다.
 *  · shown = 화면의 글자 시계가 있는 곳. 영상이 멈칫해도 글자는 뒤로 튀지 않고 있던 자리에서 이어 가므로(REST 에 같이 닿는다) 단추가 보이는 때는 이 시계로 센다.
 *    영상 시계로 세면 단추가 다 보이는데 1초 넘게 눌리지 않는다(12/28 검수).
 *  · 고르기로 넘어가는 일(ready)은 지났어도 빠지지 않는다. 빠지면 단추가 보이는데 눌리지 않는다
 *    (12/28 빌드 26 을 가상 폰에서 처음 켜다 잡음: 첫 실행에 폰이 바빠 다시 맞추기가 3.4초 뒤에 왔고, 지난 일이라며 버렸다).
 *  · 소리는 늦은 만큼 건너뛰어 그림과 맞춰 낸다. 들을 것이 0.3초도 안 남았으면 내지 않는다.
 *  · 진동은 지났으면 하지 않는다.
 */
export function cues(from: number, shown: number = from) {
  const wait = (sec: number) => Math.max(0, sec - from);
  const seen = (sec: number) => (shown >= sec ? 0 : ((sec - shown) / (REST - shown)) * Math.max(0, REST - from));
  const ready = seen(T.ready);
  return {
    sounds: SOUNDS.filter(([n, sec]) => from < sec + SOUND_LEN[n] - 0.3).map(([n, sec]) => ({ n, wait: wait(sec), skip: Math.max(0, from - sec) })),
    haptics: HAPTICS.filter(([sec]) => sec >= from).map(([sec, k]) => ({ sec, k, wait: sec - from })),
    skipOn: seen(T.skipIn[0]),
    ready,
    /** 고르기로 넘어간 뒤 영상이 끝 그림에 닿기까지. 그때 사진으로 덮는다 */
    videoLeft: Math.max(0.01, T.end + 0.1 - from - ready),
  };
}
/** 걸어 둔 소리가 late 초 늦게 불렸을 때 건너뛸 만큼. 들을 것이 0.3초도 안 남았으면 null(내지 않는다) */
export function lateSkip(n: SoundName, skip: number, late: number): number | null {
  const at = late < 0.05 ? skip : skip + late;
  return at < SOUND_LEN[n] - 0.3 ? at : null;
}
/** 첫 줄 · 둘째 줄이 올라오는 시각 — 별이 모이는 동안 */
const HELLO_AT = 0.22;
const LINE2_AT = 0.72;
/** 새해판 '2027' 글자가 올라오는 시각 — 가운데 숫자가 2027 로 바뀐(0.9) 뒤 */
const NY_AT = 1.24;
/** '되셨나요?' 가 올라오는 시각 = 두 사람이 선(2.6) 바로 뒤 */
const ASK_AT = 2.87;

/** 글자 조각 — at 에 나타난다. red = 강조(한 화면에 하나) */
export interface Seg { s: string; at: number; red?: boolean }
export interface Script {
  /** 먼저 나왔다가 질문에 자리를 내주는 한 줄 */
  open?: { s: string; at: number; out: number };
  lines: Seg[][];
}
/** 고른 뒤 하는 말(12/29 대표 "새해복 많이 만드세요 회원님의 2027년 몸은 제가 전부 책임질게요. ㄱㄱ 한 번 바뀌어봅시다") */
export interface After {
  /** 인사: 1월 내내 새해 인사, 그 밖에는 환영 */
  hi: string; hiNy: string;
  /** 약속 두 줄. y = 만들 해(없으면 해를 말하지 않는다) */
  say: (y: number | null) => [string, string];
  /** 넘어가는 단추 · 화면 읽기가 읽을 말 */
  go: string; goRead?: string;
}
export interface Copy { skip: string; ask: string; male: string; female: string; have: string; base: Script; ny: Script; after: After }

export const COPY: Record<Lang, Copy> = {
  ko: {
    skip: '건너뛰기', ask: '성별을 골라 주세요', male: '남성', female: '여성', have: '이미 계정이 있어요',
    after: { hi: '환영합니다.', hiNy: '새해 복 많이 만드세요.', say: (y) => [y ? `회원님의 ${y}년 몸은` : '회원님의 몸은', '제가 전부 책임질게요.'], go: 'ㄱㄱ, 한번 바뀌어 봅시다', goRead: '고고, 한번 바뀌어 봅시다' },
    base: {
      lines: [[{ s: '회원님,', at: HELLO_AT }], [{ s: '몸', at: LINE2_AT, red: true }, { s: ' 만드실 준비', at: LINE2_AT }, { s: ' 되셨나요?', at: ASK_AT }]],
    },
    ny: {
      open: { s: '회원님,', at: HELLO_AT, out: 1.0 },      // 가운데 숫자가 2027 이 되면 자리를 내주고 '2027년의 몸'이 올라온다
      lines: [[{ s: '2027년의 ', at: NY_AT }, { s: '몸', at: NY_AT, red: true }], [{ s: '만들 준비 되셨나요?', at: ASK_AT }]],
    },
  },
  en: {
    skip: 'Skip', ask: 'Select your sex', male: 'Male', female: 'Female', have: 'I already have an account',
    after: { hi: 'Welcome.', hiNy: 'Make it your best new year yet.', say: (y) => [y ? `Your ${y} body?` : 'Your new body?', 'I’ve got you.'], go: 'Let’s go, time to change' },
    base: {
      lines: [[{ s: 'Ready to', at: HELLO_AT }], [{ s: 'build your ', at: LINE2_AT }, { s: 'body', at: ASK_AT, red: true }, { s: '?', at: ASK_AT }]],
    },
    ny: { lines: [[{ s: 'Ready to build', at: HELLO_AT }], [{ s: 'your 2027 ', at: ASK_AT }, { s: 'body', at: ASK_AT, red: true }, { s: '?', at: ASK_AT }]] },
  },
  ja: {
    skip: 'スキップ', ask: '性別を選んでください', male: '男性', female: '女性', have: 'アカウントをお持ちの方',
    after: { hi: 'ようこそ。', hiNy: '今年は、いい年をつくりましょう。', say: (y) => [y ? `あなたの${y}年の体は` : 'あなたの体は', '全部引き受けます。'], go: 'さあ、変わりましょう' },
    base: {
      lines: [[{ s: '体', at: HELLO_AT, red: true }, { s: 'づくりの準備は', at: HELLO_AT }], [{ s: 'できましたか？', at: ASK_AT }]],
    },
    ny: {
      lines: [[{ s: '2027年の', at: NY_AT }, { s: '体', at: NY_AT, red: true }, { s: 'づくり、', at: NY_AT }], [{ s: '準備はできましたか？', at: ASK_AT }]],   // 가운데 숫자가 2027 로 바뀐 뒤에 올라온다(그 전엔 화면 숫자가 2026)
    },
  },
  // 중국어 간체(12/23) — 영어판과 같은 박자: 첫 줄은 별이 모이는 동안, 강조('身材')와 물음은 두 사람이 선 바로 뒤(12/24 인트로 v7 B 시각으로 맞춤)
  zh: {
    skip: '跳过', ask: '请选择性别', male: '男性', female: '女性', have: '我已有账号',
    after: { hi: '欢迎。', hiNy: '新的一年，好运自己创造。', say: (y) => [y ? `你的${y}年身材` : '你的身材', '全部交给我。'], go: '走起，一起改变吧' },
    base: {
      lines: [[{ s: '准备好打造', at: HELLO_AT }], [{ s: '你的', at: LINE2_AT }, { s: '身材', at: ASK_AT, red: true }, { s: '了吗？', at: ASK_AT }]],
    },
    ny: {
      lines: [[{ s: '准备好打造', at: HELLO_AT }], [{ s: '2027年的', at: ASK_AT }, { s: '身材', at: ASK_AT, red: true }, { s: '了吗？', at: ASK_AT }]],
    },
  },
};

// 12/16 대표: 새해판을 지금부터 바로 — 지인 배포(12/17)부터. 새해 인사는 1/1 부터(greet)
// 12/29 대표: 둘 다 1월 31일까지("1월까지는 계속 유지되는 로직으로"). 2월 1일부터 저절로 평소 판
const NEW_YEAR = { from: '2026-12-16', greet: '2027-01-01', to: '2027-01-31' } as const;

const dayOf = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** 폰 날짜가 새해판 기간이면 새해판, 그 밖(날짜를 못 읽을 때 포함)은 기본판 — 기간이 끝나면 업데이트 없이 돌아온다 */
export function introVersion(now: Date): IntroVersion {
  if (!Number.isFinite(now.getFullYear())) return 'base';
  const day = dayOf(now);
  return day >= NEW_YEAR.from && day <= NEW_YEAR.to ? 'ny' : 'base';
}

/**
 * 고른 뒤 하는 말. 새해 인사는 1/1~1/31 에만(12/31 까지와 2/1 부터는 '환영합니다.'), 약속과 단추는 늘 같다.
 * 해는 폰 날짜의 해, 12월이면 다음 해(지금 시작하는 몸은 내년 몸이다). 날짜를 못 읽으면 해를 빼고 말한다.
 */
export function introAfter(copy: Copy, ver: IntroVersion, now: Date): { hi: string; say: [string, string]; go: string; goRead: string } {
  const a = copy.after;
  const y = now.getFullYear();
  return {
    hi: ver === 'ny' && dayOf(now) >= NEW_YEAR.greet ? a.hiNy : a.hi,
    say: a.say(Number.isFinite(y) ? y + (now.getMonth() === 11 ? 1 : 0) : null),
    go: a.go, goRead: a.goRead ?? a.go,
  };
}
